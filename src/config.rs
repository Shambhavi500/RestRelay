//! Environment configuration. Unsafe combinations stop the server.

use crate::draft::{Drafter, gemini, local};
use std::net::SocketAddr;
use std::path::PathBuf;

pub const DEMO_DATA_ROOT: &str = "var";
const MIN_SECRET: usize = 12;

pub struct Config {
    pub bind: SocketAddr,
    pub origin: String,
    pub db: PathBuf,
    pub web: PathBuf,
    pub reviewer_secret: Option<String>,
    pub drafter: Drafter,
}

fn read(name: &str, default: &str) -> String {
    std::env::var(name)
        .ok()
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| default.to_string())
}

impl Config {
    pub fn from_env() -> Result<Config, String> {
        let mode = read("RESTRELAY_MODE", "simulation");
        if mode != "simulation" {
            return Err("RESTRELAY_MODE must be simulation; no field dataset is supported".into());
        }
        let bind: SocketAddr = read("RESTRELAY_BIND", "127.0.0.1:8080")
            .parse()
            .map_err(|_| "RESTRELAY_BIND must be an address such as 127.0.0.1:8080")?;
        let origin = read("RESTRELAY_ORIGIN", &default_origin());
        check_origin(&origin, bind)?;
        let reviewer_secret = Some(read("RESTRELAY_REVIEWER_SECRET", "")).filter(|s| !s.is_empty());
        if reviewer_secret
            .as_ref()
            .is_some_and(|s| s.chars().count() < MIN_SECRET)
        {
            return Err(format!(
                "RESTRELAY_REVIEWER_SECRET must be empty or at least {MIN_SECRET} characters"
            ));
        }
        Ok(Config {
            bind,
            origin,
            db: read("RESTRELAY_DB", "var/simulation.sqlite3").into(),
            web: read("RESTRELAY_WEB", "web/dist").into(),
            reviewer_secret,
            drafter: drafter_from_env()?,
        })
    }
}

/// Vercel names the live site's address itself.
fn default_origin() -> String {
    match read("VERCEL_PROJECT_PRODUCTION_URL", "").as_str() {
        "" => "http://127.0.0.1:8080".to_string(),
        host => format!("https://{host}"),
    }
}

/// Plain HTTP is only acceptable for a loopback demo.
pub fn check_origin(origin: &str, bind: SocketAddr) -> Result<(), String> {
    let url = reqwest::Url::parse(origin).map_err(|_| "RESTRELAY_ORIGIN is not a valid origin")?;
    if url.origin().ascii_serialization() != origin {
        return Err("RESTRELAY_ORIGIN must be only a scheme, host and port".into());
    }
    let loopback_host = matches!(url.host_str(), Some("127.0.0.1" | "localhost" | "[::1]"));
    match url.scheme() {
        "https" => Ok(()),
        "http" if loopback_host && bind.ip().is_loopback() => Ok(()),
        _ => Err("plain HTTP is only allowed on a loopback address; use an https origin".into()),
    }
}

pub fn drafter_from_env() -> Result<Drafter, String> {
    match read("RESTRELAY_DRAFT_MODE", "manual").as_str() {
        "manual" => Ok(Drafter::Manual),
        "local" => Ok(Drafter::Local(local::Classifier::bundled())),
        "gemini" => {
            let (model, key) = (read("GEMINI_MODEL", ""), read("GEMINI_API_KEY", ""));
            if model.is_empty() || key.is_empty() {
                tracing::warn!("Gemini is not fully configured; drafting falls back to manual");
                return Ok(Drafter::Manual);
            }
            gemini::GeminiClient::new(gemini::ORIGIN, &model, &key)
                .map(Drafter::Gemini)
                .map_err(|_| "could not create the provider client".to_string())
        }
        _ => Err("RESTRELAY_DRAFT_MODE must be manual, local or gemini".into()),
    }
}
