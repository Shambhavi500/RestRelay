//! SQLite persistence: coherent snapshots, guarded review writes, local reset.

use crate::clock::random_token;
use crate::domain::fixture::{AREAS, Fixture, FixtureError, PHARMACY_ID, RawGraph, RawTrip};
use crate::domain::review::{
    Action, Decline, HostOffer, Records, ReviewRequest, cited_message, decide, host_records,
    records,
};
use crate::domain::types::*;
use chrono::{DateTime, SecondsFormat, Utc};
use rusqlite::{Connection, OptionalExtension, Row, TransactionBehavior, params};
use serde::Serialize;
use std::path::{Path as FilePath, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use thiserror::Error;

const MIGRATION_1: &str = include_str!("../migrations/001_init.sql");
const MIGRATION_2: &str = include_str!("../migrations/002_messages.sql");
/// Waiting messages the store will hold before it asks hosts to try later.
const MAX_OPEN_MESSAGES: u32 = 50;
pub const REVIEWER_ID: &str = "sim-coordinator";

#[derive(Debug, Error)]
pub enum StoreError {
    #[error("the graph changed")]
    Conflict { epoch: String, revision: u64 },
    #[error("review declined")]
    Declined {
        decline: Decline,
        epoch: String,
        revision: u64,
    },
    #[error("unknown graph")]
    UnknownGraph,
    #[error("unknown stop")]
    UnknownStop,
    #[error("unknown message")]
    UnknownMessage,
    #[error("too many messages are waiting")]
    InboxFull,
    #[error("the store is busy")]
    Busy,
    #[error("storage failure: {0}")]
    Sql(rusqlite::Error),
    #[error("{0}")]
    Corrupt(String),
    #[error("reset refused: {0}")]
    ResetRefused(String),
}

impl From<rusqlite::Error> for StoreError {
    fn from(error: rusqlite::Error) -> Self {
        match error.sqlite_error_code() {
            Some(rusqlite::ErrorCode::DatabaseBusy | rusqlite::ErrorCode::DatabaseLocked) => {
                StoreError::Busy
            }
            _ => StoreError::Sql(error),
        }
    }
}

impl From<FixtureError> for StoreError {
    fn from(error: FixtureError) -> Self {
        StoreError::Corrupt(error.to_string())
    }
}

type Result<T, E = StoreError> = std::result::Result<T, E>;

pub struct GraphView {
    pub snapshot: Snapshot,
    pub default_trip: RawTrip,
}

pub struct ReviewView {
    pub snapshot: Snapshot,
    pub records: Vec<(NodeId, Option<Records>)>,
    pub events: Vec<Event>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Event {
    pub revision: u64,
    pub stop_id: String,
    pub action: String,
    pub previous_state: String,
    pub next_state: String,
    pub reason_code: String,
    pub recorded_utc: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Accepted {
    pub graph_id: String,
    pub epoch: String,
    pub revision: u64,
    pub stop_id: String,
    pub action: Action,
    pub state: OfferState,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MessageKind {
    Offer(Window),
    Remove,
}

/// A message waiting for the coordinator. `place` is empty when the shop's
/// name matches no stop on a checked walk.
#[derive(Clone, Debug)]
pub struct Message {
    pub id: i64,
    pub shop: String,
    pub kind: MessageKind,
    pub place: Option<(String, NodeId)>,
    pub records: Option<Records>,
    pub recorded_utc: String,
}

#[derive(Clone)]
pub struct Store {
    connection: Arc<Mutex<Connection>>,
}

impl Store {
    /// Opens the store. The fixture is imported only into a new database, so
    /// restarting never undoes a decision.
    pub fn open(path: &FilePath) -> Result<Store> {
        let mut connection = connect(path)?;
        let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
        migrate(&tx)?;
        for (id, json) in AREAS {
            let stored: Option<String> = tx
                .query_row(
                    "SELECT fixture_version FROM graphs WHERE graph_id = ?1",
                    [id],
                    |row| row.get(0),
                )
                .optional()?;
            match stored {
                None => seed(&tx, id)?,
                Some(version) if version == fixture_version(id, json) => {}
                Some(_) => {
                    return Err(StoreError::Corrupt(
                        "a fixture changed since this store was created; run reset-demo".into(),
                    ));
                }
            }
        }
        tx.commit()?;
        Ok(Store {
            connection: Arc::new(Mutex::new(connection)),
        })
    }

    /// Runs one synchronous unit of work off the async threads. The lock is
    /// never held across an await.
    async fn run<T: Send + 'static>(
        &self,
        work: impl FnOnce(&mut Connection) -> Result<T> + Send + 'static,
    ) -> Result<T> {
        let connection = self.connection.clone();
        tokio::task::spawn_blocking(move || {
            let mut guard = connection
                .lock()
                .unwrap_or_else(|poison| poison.into_inner());
            work(&mut guard)
        })
        .await
        .map_err(|error| StoreError::Corrupt(error.to_string()))?
    }

    pub async fn graph(&self, graph_id: &str) -> Result<GraphView> {
        let graph_id = graph_id.to_string();
        self.run(move |connection| {
            let tx = connection.transaction()?;
            let view = read_graph(&tx, &graph_id)?;
            tx.commit()?;
            Ok(view)
        })
        .await
    }

    /// Every destination, read together.
    pub async fn graphs(&self) -> Result<Vec<GraphView>> {
        self.run(|connection| {
            let tx = connection.transaction()?;
            let views = AREAS
                .iter()
                .map(|(id, _)| read_graph(&tx, id))
                .collect::<Result<Vec<_>>>()?;
            tx.commit()?;
            Ok(views)
        })
        .await
    }

    /// One marker for the whole data set. A reset renews every destination.
    pub async fn epoch(&self) -> Result<String> {
        self.run(|connection| read_epoch(connection)).await
    }

    /// Keeps a host's message for the coordinator. It changes no public record.
    pub async fn add_message(
        &self,
        shop: String,
        kind: MessageKind,
        at: DateTime<Utc>,
    ) -> Result<()> {
        self.run(move |connection| {
            let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
            let epoch = read_epoch(&tx)?;
            let waiting: u32 = tx.query_row(
                "SELECT count(*) FROM messages WHERE epoch = ?1 AND state = 'open'",
                [&epoch],
                |row| row.get(0),
            )?;
            if waiting >= MAX_OPEN_MESSAGES {
                return Err(StoreError::InboxFull);
            }
            let (graph, stop) = find_shop(&shop)?.unzip();
            let (name, hours) = match kind {
                MessageKind::Offer(hours) => ("offer", Some(hours)),
                MessageKind::Remove => ("remove", None),
            };
            tx.execute(
                "INSERT INTO messages
                   (epoch, graph_id, stop_id, shop, kind, start_min, end_min, state, recorded_utc)
                 VALUES (?1,?2,?3,?4,?5,?6,?7,'open',?8)",
                params![
                    epoch,
                    graph,
                    stop,
                    shop,
                    name,
                    hours.map(|h| h.start.0),
                    hours.map(|h| h.end.0),
                    at.to_rfc3339_opts(SecondsFormat::Secs, true),
                ],
            )?;
            tx.commit()?;
            Ok(())
        })
        .await
    }

    pub async fn messages(&self) -> Result<Vec<Message>> {
        self.run(|connection| {
            let tx = connection.transaction()?;
            let epoch = read_epoch(&tx)?;
            let mut messages = tx
                .prepare(
                    "SELECT id, shop, kind, start_min, end_min, graph_id, stop_id, recorded_utc
                     FROM messages WHERE epoch = ?1 AND state = 'open' ORDER BY id",
                )?
                .query_map([epoch], read_message)?
                .collect::<Result<Vec<_>, _>>()?;
            for message in &mut messages {
                if let (Some((graph, stop)), MessageKind::Offer(hours)) =
                    (&message.place, message.kind)
                {
                    let topology = read_graph(&tx, graph)?.snapshot.topology;
                    let offer = HostOffer {
                        id: message.id,
                        hours,
                    };
                    message.records = Some(host_records(&topology, stop, offer));
                }
            }
            tx.commit()?;
            Ok(messages)
        })
        .await
    }

    pub async fn close_message(&self, id: i64) -> Result<()> {
        self.run(move |connection| {
            let epoch = read_epoch(connection)?;
            let changed = connection.execute(
                "UPDATE messages SET state = 'done' WHERE id = ?1 AND epoch = ?2",
                params![id, epoch],
            )?;
            if changed == 1 {
                Ok(())
            } else {
                Err(StoreError::UnknownMessage)
            }
        })
        .await
    }

    pub async fn review_view(&self, graph_id: &str) -> Result<ReviewView> {
        let graph_id = graph_id.to_string();
        self.run(move |connection| {
            let tx = connection.transaction()?;
            let snapshot = read_graph(&tx, &graph_id)?.snapshot;
            let mut available = Vec::new();
            for offer in &snapshot.offers {
                let generation = generation(&tx, &snapshot, &offer.stop)?;
                available.push((
                    offer.stop.clone(),
                    records(&snapshot.topology, &offer.stop, generation),
                ));
            }
            let events = tx
                .prepare(
                    "SELECT revision, stop_id, action, previous_state, next_state, reason_code,
                            recorded_utc
                     FROM review_events WHERE graph_id = ?1 AND epoch = ?2
                     ORDER BY revision DESC LIMIT 20",
                )?
                .query_map(params![graph_id, snapshot.epoch], |row| {
                    Ok(Event {
                        revision: row.get(0)?,
                        stop_id: row.get(1)?,
                        action: row.get(2)?,
                        previous_state: row.get(3)?,
                        next_state: row.get(4)?,
                        reason_code: row.get(5)?,
                        recorded_utc: row.get(6)?,
                    })
                })?
                .collect::<Result<Vec<_>, _>>()?;
            tx.commit()?;
            Ok(ReviewView {
                snapshot,
                records: available,
                events,
            })
        })
        .await
    }

    /// Commits a decision, its revision and its audit row together, or nothing.
    pub async fn review(&self, request: ReviewRequest, at: DateTime<Utc>) -> Result<Accepted> {
        self.run(move |connection| {
            let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
            let snapshot = read_graph(&tx, &request.graph_id)?.snapshot;
            let (epoch, revision) = (snapshot.epoch.clone(), snapshot.revision);
            if epoch != request.expected_epoch || revision != request.expected_revision {
                return Err(StoreError::Conflict { epoch, revision });
            }
            let offer = snapshot
                .offer(&request.stop_id)
                .ok_or(StoreError::UnknownStop)?;
            let cited = cited_message(request.evidence_ref.as_deref());
            let available = match cited {
                Some(id) => open_offer(&tx, id, &request.graph_id, &offer.stop)?
                    .map(|sent| host_records(&snapshot.topology, &offer.stop, sent)),
                None => {
                    let generation = generation(&tx, &snapshot, &offer.stop)?;
                    records(&snapshot.topology, &offer.stop, generation)
                }
            };
            let updated = decide(&request, offer, &snapshot.topology, snapshot.now, available)
                .map_err(|decline| StoreError::Declined {
                    decline,
                    epoch: epoch.clone(),
                    revision,
                })?;

            let changed = tx.execute(
                "UPDATE graphs SET revision = revision + 1
                 WHERE graph_id = ?1 AND epoch = ?2 AND revision = ?3",
                params![request.graph_id, epoch, revision],
            )?;
            if changed != 1 {
                return Err(StoreError::Conflict { epoch, revision });
            }
            let changed = tx.execute(
                "UPDATE offers SET state = ?4, start_min = ?5, end_min = ?6, expires_min = ?7,
                        permission = ?8, purchase = ?9, disputed = ?10, evidence_ref = ?11,
                        consent_ref = ?12
                 WHERE graph_id = ?1 AND stop_id = ?2 AND local_date = ?3",
                params![
                    request.graph_id,
                    updated.stop,
                    updated.date.to_string(),
                    updated.state.as_str(),
                    updated.start.map(|m| m.0),
                    updated.end.map(|m| m.0),
                    updated.expires.map(|m| m.0),
                    updated.permission,
                    updated.purchase,
                    updated.disputed,
                    updated.evidence_ref,
                    updated.consent_ref,
                ],
            )?;
            if changed != 1 {
                return Err(StoreError::Corrupt("expected to update one offer".into()));
            }
            tx.execute(
                "INSERT INTO review_events VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)",
                params![
                    request.graph_id,
                    epoch,
                    revision + 1,
                    updated.stop,
                    REVIEWER_ID,
                    request.action.as_str(),
                    offer.state.as_str(),
                    updated.state.as_str(),
                    request.reason_code,
                    request.evidence_ref,
                    at.to_rfc3339_opts(SecondsFormat::Secs, true),
                ],
            )?;
            // The decision answers the message, so it can't be cited again.
            if let (Action::Approve, Some(id)) = (request.action, cited) {
                tx.execute("UPDATE messages SET state = 'done' WHERE id = ?1", [id])?;
            }
            if request.action == Action::Withdraw {
                tx.execute(
                    "UPDATE messages SET state = 'done' WHERE graph_id = ?1 AND stop_id = ?2",
                    params![request.graph_id, updated.stop],
                )?;
            }
            tx.commit()?;
            Ok(Accepted {
                graph_id: request.graph_id,
                epoch,
                revision: revision + 1,
                stop_id: updated.stop,
                action: request.action,
                state: updated.state,
            })
        })
        .await
    }
}

fn connect(path: &FilePath) -> Result<Connection> {
    let connection = Connection::open(path)?;
    connection.busy_timeout(Duration::from_secs(2))?;
    connection.pragma_update(None, "foreign_keys", true)?;
    Ok(connection)
}

fn migrate(tx: &Connection) -> Result<()> {
    let version: u32 = tx.query_row("PRAGMA user_version", [], |row| row.get(0))?;
    match version {
        0 => {
            tx.execute_batch(MIGRATION_1)?;
            tx.execute_batch(MIGRATION_2)?;
        }
        1 => tx.execute_batch(MIGRATION_2)?,
        2 => return Ok(()),
        other => {
            return Err(StoreError::Corrupt(format!(
                "unknown schema version {other}"
            )));
        }
    }
    tx.pragma_update(None, "user_version", 2)?;
    Ok(())
}

/// FNV-1a over the canonical JSON, so whitespace and line endings don't count.
fn fixture_version(id: &str, json: &str) -> String {
    let canonical = serde_json::from_str::<serde_json::Value>(json)
        .map(|value| value.to_string())
        .unwrap_or_default();
    let hash = canonical
        .bytes()
        .fold(0xcbf2_9ce4_8422_2325u64, |hash, byte| {
            (hash ^ u64::from(byte)).wrapping_mul(0x0100_0000_01b3)
        });
    format!("{id}-{hash:016x}")
}

fn read_epoch(connection: &Connection) -> Result<String> {
    connection
        .query_row(
            "SELECT epoch FROM graphs WHERE graph_id = ?1",
            [PHARMACY_ID],
            |row| row.get(0),
        )
        .optional()?
        .ok_or(StoreError::UnknownGraph)
}

/// Matches a typed shop name to a stop: "the bakery" and "Bakery" are the same.
fn find_shop(name: &str) -> Result<Option<(String, NodeId)>> {
    let plain = |text: &str| {
        let text = text.trim().to_lowercase();
        text.strip_prefix("the ").unwrap_or(&text).to_string()
    };
    for (id, _) in AREAS {
        let fixture = Fixture::area(id)?;
        if let Some(offer) = fixture
            .offers
            .iter()
            .find(|offer| plain(&fixture.topology.label(&offer.stop)) == plain(name))
        {
            return Ok(Some((id.to_string(), offer.stop.clone())));
        }
    }
    Ok(None)
}

fn read_message(row: &Row) -> rusqlite::Result<Message> {
    let hours = match (row.get::<_, Option<u16>>(3)?, row.get::<_, Option<u16>>(4)?) {
        (Some(start), Some(end)) => Window::new(Minute(start), Minute(end)),
        _ => None,
    };
    Ok(Message {
        id: row.get(0)?,
        shop: row.get(1)?,
        kind: hours.map_or(MessageKind::Remove, MessageKind::Offer),
        place: row
            .get::<_, Option<String>>(5)?
            .zip(row.get::<_, Option<String>>(6)?),
        records: None,
        recorded_utc: row.get(7)?,
    })
}

/// A waiting offer for exactly this stop, or nothing.
fn open_offer(tx: &Connection, id: i64, graph: &str, stop: &str) -> Result<Option<HostOffer>> {
    let message = tx
        .query_row(
            "SELECT id, shop, kind, start_min, end_min, graph_id, stop_id, recorded_utc
             FROM messages
             WHERE id = ?1 AND graph_id = ?2 AND stop_id = ?3 AND state = 'open'",
            params![id, graph, stop],
            read_message,
        )
        .optional()?;
    Ok(message.and_then(|message| match message.kind {
        MessageKind::Offer(hours) => Some(HostOffer { id, hours }),
        MessageKind::Remove => None,
    }))
}

fn seed(tx: &Connection, id: &str) -> Result<()> {
    let fixture = Fixture::area(id)?;
    let (_, json) = AREAS
        .iter()
        .find(|(known, _)| *known == id)
        .ok_or(StoreError::UnknownGraph)?;
    let topology_json =
        serde_json::to_string(&fixture.raw).map_err(|e| StoreError::Corrupt(e.to_string()))?;
    tx.execute(
        "INSERT INTO graphs VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)",
        params![
            id,
            fixture.raw.mode(),
            random_token(),
            fixture.revision,
            fixture.topology.zone.name(),
            fixture.topology.date.to_string(),
            fixture.clock.0,
            fixture_version(id, json),
            topology_json,
        ],
    )?;
    for offer in &fixture.offers {
        tx.execute(
            "INSERT INTO offers VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)",
            params![
                id,
                offer.stop,
                offer.date.to_string(),
                offer.state.as_str(),
                offer.start.map(|m| m.0),
                offer.end.map(|m| m.0),
                offer.expires.map(|m| m.0),
                offer.permission,
                offer.purchase,
                offer.disputed,
                offer.evidence_ref,
                offer.consent_ref,
            ],
        )?;
    }
    Ok(())
}

fn read_graph(tx: &Connection, graph_id: &str) -> Result<GraphView> {
    let (epoch, revision, frozen, json): (String, u64, Option<u16>, String) = tx
        .query_row(
            "SELECT epoch, revision, frozen_minute, topology_json FROM graphs WHERE graph_id = ?1",
            [graph_id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
        )
        .optional()?
        .ok_or(StoreError::UnknownGraph)?;
    let raw: RawGraph =
        serde_json::from_str(&json).map_err(|e| StoreError::Corrupt(e.to_string()))?;
    let (topology, clock) = raw.build(graph_id)?;
    let offers = tx
        .prepare(
            "SELECT stop_id, local_date, state, start_min, end_min, expires_min, permission,
                    purchase, disputed, evidence_ref, consent_ref
             FROM offers WHERE graph_id = ?1 AND local_date = ?2 ORDER BY stop_id",
        )?
        .query_map(params![graph_id, topology.date.to_string()], read_offer)?
        .collect::<Result<Vec<_>, _>>()?
        .into_iter()
        .map(|offer| offer.ok_or_else(|| StoreError::Corrupt("unreadable offer".into())))
        .collect::<Result<Vec<_>>>()?;
    Ok(GraphView {
        snapshot: Snapshot {
            topology,
            epoch,
            revision,
            now: frozen.map_or(clock, Minute),
            offers,
        },
        default_trip: raw.trip,
    })
}

fn read_offer(row: &Row) -> rusqlite::Result<Option<Offer>> {
    let (date, state): (String, String) = (row.get(1)?, row.get(2)?);
    let (Some(date), Some(state)) = (parse_date(&date), OfferState::parse(&state)) else {
        return Ok(None);
    };
    Ok(Some(Offer {
        stop: row.get(0)?,
        date,
        state,
        start: row.get::<_, Option<u16>>(3)?.map(Minute),
        end: row.get::<_, Option<u16>>(4)?.map(Minute),
        expires: row.get::<_, Option<u16>>(5)?.map(Minute),
        permission: row.get(6)?,
        purchase: row.get(7)?,
        disputed: row.get(8)?,
        evidence_ref: row.get(9)?,
        consent_ref: row.get(10)?,
    }))
}

fn generation(tx: &Connection, snapshot: &Snapshot, stop: &str) -> Result<u32> {
    let reopened: u32 = tx.query_row(
        "SELECT count(*) FROM review_events
         WHERE graph_id = ?1 AND epoch = ?2 AND stop_id = ?3 AND action = 'reopen'",
        params![snapshot.topology.graph_id, snapshot.epoch, stop],
        |row| row.get(0),
    )?;
    Ok(reopened + 1)
}

/// Local, simulation-only reseed. Returns the new epoch.
pub fn reset_demo(path: &FilePath, root: &FilePath) -> Result<String> {
    let refuse = |why: &str| StoreError::ResetRefused(why.into());
    let root = root
        .canonicalize()
        .map_err(|_| refuse("the demo data folder is missing"))?;
    let parent: PathBuf = path
        .parent()
        .and_then(|parent| parent.canonicalize().ok())
        .ok_or_else(|| refuse("the database folder is missing"))?;
    if !parent.starts_with(&root) {
        return Err(refuse("the database is outside the demo data folder"));
    }
    if path.symlink_metadata().is_ok_and(|meta| !meta.is_file()) {
        return Err(refuse("the database path is not a regular file"));
    }

    if path.exists() {
        // Look before touching anything: only a pure simulation store qualifies.
        let connection = connect(path)?;
        let not_ours = || refuse("this file is not a RestRelay simulation store");
        let stored = connection
            .prepare("SELECT graph_id, mode FROM graphs")
            .map_err(|_| not_ours())?
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))
            .map_err(|_| not_ours())?
            .collect::<Result<Vec<(String, String)>, _>>()?;
        if stored
            .iter()
            .any(|(id, mode)| mode != "simulation" || !AREAS.iter().any(|(known, _)| known == id))
        {
            return Err(refuse("the store holds data other than the simulation"));
        }
    }
    let mut connection = connect(path)?;
    let tx = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    migrate(&tx)?;
    // Earlier review events stay, distinguishable by epoch. They reference the
    // graph row, so that check waits until the fresh row exists.
    tx.pragma_update(None, "defer_foreign_keys", true)?;
    tx.execute("DELETE FROM messages", [])?;
    for (id, _) in AREAS {
        tx.execute("DELETE FROM offers WHERE graph_id = ?1", [id])?;
        tx.execute("DELETE FROM graphs WHERE graph_id = ?1", [id])?;
        seed(&tx, id)?;
    }
    let epoch = read_epoch(&tx)?;
    tx.commit()?;
    Ok(epoch)
}
