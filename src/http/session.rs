//! One local coordinator role with in-memory sessions.
//!
//! Sessions end on sign-out, restart, reset, 30 idle minutes or two hours.

use super::{AppState, error::ApiError, parse};
use crate::clock::random_token;
use axum::{
    Json,
    body::Bytes,
    extract::{State, rejection::BytesRejection},
    http::{HeaderMap, HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
};
use chrono::{DateTime, Duration, SecondsFormat, Utc};
use serde::Deserialize;
use serde_json::{Value, json};
use std::collections::HashMap;
use std::sync::Mutex;
use subtle::ConstantTimeEq;

const COOKIE: &str = "restrelay_session";
const IDLE: Duration = Duration::minutes(30);
const ABSOLUTE: Duration = Duration::hours(2);
const MAX_FAILURES: usize = 5;
const FAILURE_WINDOW: Duration = Duration::minutes(1);

#[derive(Clone)]
struct Session {
    csrf: String,
    epoch: String,
    created: DateTime<Utc>,
    seen: DateTime<Utc>,
}

impl Session {
    fn expires(&self) -> DateTime<Utc> {
        (self.seen + IDLE).min(self.created + ABSOLUTE)
    }
}

#[derive(Default)]
pub struct Sessions {
    active: Mutex<HashMap<String, Session>>,
    failures: Mutex<Vec<DateTime<Utc>>>,
}

impl Sessions {
    fn active(&self) -> std::sync::MutexGuard<'_, HashMap<String, Session>> {
        self.active
            .lock()
            .unwrap_or_else(|poison| poison.into_inner())
    }
    fn failures(&self) -> std::sync::MutexGuard<'_, Vec<DateTime<Utc>>> {
        self.failures
            .lock()
            .unwrap_or_else(|poison| poison.into_inner())
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct SignIn {
    secret: String,
}

pub fn check_origin(state: &AppState, headers: &HeaderMap) -> Result<(), ApiError> {
    let origin = headers
        .get(header::ORIGIN)
        .and_then(|value| value.to_str().ok());
    if origin == Some(state.origin.as_str()) {
        Ok(())
    } else {
        Err(ApiError::forbidden())
    }
}

fn session_id(headers: &HeaderMap) -> Option<String> {
    headers
        .get_all(header::COOKIE)
        .iter()
        .filter_map(|value| value.to_str().ok())
        .flat_map(|value| value.split(';'))
        .find_map(|pair| pair.trim().strip_prefix(COOKIE)?.strip_prefix('='))
        .map(String::from)
}

/// Returns the live session and extends its idle time.
async fn authenticate(state: &AppState, headers: &HeaderMap) -> Result<Session, ApiError> {
    let id = session_id(headers).ok_or_else(ApiError::signed_out)?;
    let epoch = state.store.epoch().await?;
    let now = state.clock.now();
    let mut active = state.sessions.active();
    let valid = active
        .get(&id)
        .is_some_and(|s| now < s.expires() && s.epoch == epoch);
    if !valid {
        active.remove(&id);
        return Err(ApiError::signed_out());
    }
    let session = active.get_mut(&id).ok_or_else(ApiError::signed_out)?;
    session.seen = now;
    Ok(session.clone())
}

pub async fn require_reader(state: &AppState, headers: &HeaderMap) -> Result<(), ApiError> {
    authenticate(state, headers).await.map(|_| ())
}

/// Every privileged change needs the session, the exact origin and its token.
pub async fn require_writer(state: &AppState, headers: &HeaderMap) -> Result<(), ApiError> {
    let session = authenticate(state, headers).await?;
    check_origin(state, headers)?;
    let token = headers
        .get("x-csrf-token")
        .map(HeaderValue::as_bytes)
        .unwrap_or_default();
    if bool::from(token.ct_eq(session.csrf.as_bytes())) {
        Ok(())
    } else {
        Err(ApiError::forbidden())
    }
}

fn describe(state: &AppState, session: &Session) -> Value {
    json!({
        "role": "coordinator",
        "csrf_token": session.csrf,
        "expires_at": session.expires().to_rfc3339_opts(SecondsFormat::Secs, true),
        "draft_mode": state.drafter.mode(),
        "model_id": state.drafter.model_id(),
    })
}

fn cookie(state: &AppState, id: &str, max_age: i64) -> Result<HeaderValue, ApiError> {
    let secure = if state.origin.starts_with("https://") {
        "; Secure"
    } else {
        ""
    };
    HeaderValue::from_str(&format!(
        "{COOKIE}={id}; Path=/; HttpOnly; SameSite=Strict; Max-Age={max_age}{secure}"
    ))
    .map_err(|_| ApiError::forbidden())
}

pub async fn sign_in(
    State(state): State<AppState>,
    headers: HeaderMap,
    body: Result<Bytes, BytesRejection>,
) -> Result<Response, ApiError> {
    check_origin(&state, &headers)?;
    let request: SignIn = parse(&headers, body)?;
    let now = state.clock.now();
    {
        let mut failures = state.sessions.failures();
        failures.retain(|at| now - *at < FAILURE_WINDOW);
        if failures.len() >= MAX_FAILURES {
            return Err(ApiError::too_many(FAILURE_WINDOW.num_seconds() as u64));
        }
    }
    let accepted = state
        .secret
        .as_ref()
        .is_some_and(|secret| secret.as_bytes().ct_eq(request.secret.as_bytes()).into());
    if !accepted {
        state.sessions.failures().push(now);
        // The same answer whether sign-in is disabled or the secret is wrong.
        return Err(ApiError::new(
            StatusCode::UNAUTHORIZED,
            "sign_in_failed",
            "Sign-in didn’t work. Check the reviewer secret and try again.",
        ));
    }

    let session = Session {
        csrf: random_token(),
        epoch: state.store.epoch().await?,
        created: now,
        seen: now,
    };
    let id = random_token();
    {
        let mut active = state.sessions.active();
        if let Some(old) = session_id(&headers) {
            active.remove(&old);
        }
        active.retain(|_, existing| now < existing.expires());
        active.insert(id.clone(), session.clone());
    }
    let mut response = Json(describe(&state, &session)).into_response();
    response.headers_mut().insert(
        header::SET_COOKIE,
        cookie(&state, &id, ABSOLUTE.num_seconds())?,
    );
    Ok(response)
}

pub async fn current(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Value>, ApiError> {
    let session = authenticate(&state, &headers).await?;
    Ok(Json(describe(&state, &session)))
}

pub async fn sign_out(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Response, ApiError> {
    require_writer(&state, &headers).await?;
    if let Some(id) = session_id(&headers) {
        state.sessions.active().remove(&id);
    }
    let mut response = StatusCode::NO_CONTENT.into_response();
    response
        .headers_mut()
        .insert(header::SET_COOKIE, cookie(&state, "", 0)?);
    Ok(response)
}
