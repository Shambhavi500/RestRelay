//! One origin serves the API and the static build.

pub mod error;
mod messages;
mod plan;
mod review;
mod session;

use crate::clock::{Clock, random_token};
use crate::draft::Drafter;
use crate::store::Store;
use axum::{
    Router,
    body::Bytes,
    extract::{DefaultBodyLimit, MatchedPath, Request, State, rejection::BytesRejection},
    http::{HeaderMap, HeaderName, HeaderValue, StatusCode, Uri, header},
    middleware::{self, Next},
    response::{Html, IntoResponse, Redirect, Response},
    routing::{get, post},
};
use error::ApiError;
use serde::de::DeserializeOwned;
use session::Sessions;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Instant;
use tower_http::services::ServeDir;

pub const MAX_BODY: usize = 16 * 1024;

/// Addresses that open the site. The client shows the matching page.
const PAGES: [&str; 9] = [
    "/",
    "/trip",
    "/trip/{step}",
    "/places",
    "/offer",
    "/help",
    "/settings",
    "/coordinator",
    "/coordinator/{*rest}",
];

#[derive(Clone)]
pub struct AppState(Arc<Inner>);

pub struct Inner {
    store: Store,
    clock: Clock,
    origin: String,
    secret: Option<String>,
    drafter: Drafter,
    web: PathBuf,
    sessions: Sessions,
    limiter: messages::Limiter,
}

impl std::ops::Deref for AppState {
    type Target = Inner;
    fn deref(&self) -> &Inner {
        &self.0
    }
}

impl AppState {
    pub fn new(
        store: Store,
        clock: Clock,
        origin: String,
        secret: Option<String>,
        drafter: Drafter,
        web: PathBuf,
    ) -> AppState {
        AppState(Arc::new(Inner {
            store,
            clock,
            origin,
            secret,
            drafter,
            web,
            sessions: Sessions::default(),
            limiter: messages::Limiter::default(),
        }))
    }
}

pub fn router(state: AppState) -> Router {
    let assets = ServeDir::new(state.web.join("assets"));
    let mut api = Router::new()
        .route("/health", get(plan::health))
        .route("/scenario", get(plan::scenario))
        .route("/destinations", get(plan::destinations))
        .route("/plan", post(plan::plan))
        .route("/suggest", post(plan::suggest))
        .route("/messages", post(messages::send))
        .route("/review/messages", get(messages::list))
        .route("/review/messages/done", post(messages::done))
        .route(
            "/session",
            get(session::current)
                .post(session::sign_in)
                .delete(session::sign_out),
        )
        .route("/review/offers", get(review::offers))
        .route("/draft", post(review::draft))
        .route("/review", post(review::review));
    for path in PAGES {
        api = api.route(path, get(page));
    }
    let api = api.layer(middleware::map_response(no_store));
    Router::new()
        .merge(api)
        .nest_service("/assets", assets)
        .fallback(|| async { ApiError::not_found("There’s nothing at this address.") })
        .method_not_allowed_fallback(|| async { ApiError::method_not_allowed() })
        .layer(DefaultBodyLimit::max(MAX_BODY))
        .layer(middleware::from_fn(observe))
        .with_state(state)
}

/// Sign-in checks one exact origin, so a loopback alias such as localhost is
/// sent to the configured address.
async fn page(State(state): State<AppState>, uri: Uri, headers: HeaderMap) -> Response {
    let host = headers
        .get(header::HOST)
        .and_then(|h| h.to_str().ok())
        .unwrap_or_default();
    let port = state.origin.rsplit(':').next().unwrap_or_default();
    if state.origin.starts_with("http://127.0.0.1:") && host == format!("localhost:{port}") {
        return Redirect::temporary(&format!("{}{}", state.origin, uri.path())).into_response();
    }
    match tokio::fs::read_to_string(state.web.join("index.html")).await {
        Ok(html) => Html(html).into_response(),
        Err(_) => (
            StatusCode::SERVICE_UNAVAILABLE,
            "The web build is missing. Run: npm --prefix web run build",
        )
            .into_response(),
    }
}

async fn no_store(mut response: Response) -> Response {
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response
}

/// Logs the route template only: never a path value, query, body or header.
async fn observe(request: Request, next: Next) -> Response {
    let started = Instant::now();
    let method = request.method().clone();
    let route = request
        .extensions()
        .get::<MatchedPath>()
        .map_or("unmatched", |path| path.as_str())
        .to_string();
    let id = random_token();
    let mut response = next.run(request).await;
    tracing::info!(
        request = &id[..12],
        %method,
        route,
        status = response.status().as_u16(),
        ms = started.elapsed().as_millis() as u64,
    );
    let headers = response.headers_mut();
    for (name, value) in [
        (
            "content-security-policy",
            "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
        ),
        ("x-content-type-options", "nosniff"),
        ("referrer-policy", "no-referrer"),
    ] {
        headers.insert(
            HeaderName::from_static(name),
            HeaderValue::from_static(value),
        );
    }
    response
}

/// Parses a JSON body with distinct errors for type, size, syntax and shape.
fn parse<T: DeserializeOwned>(
    headers: &HeaderMap,
    body: Result<Bytes, BytesRejection>,
) -> Result<T, ApiError> {
    let json = headers
        .get(header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.split(';').next())
        .is_some_and(|kind| kind.trim().eq_ignore_ascii_case("application/json"));
    if !json {
        return Err(ApiError::new(
            StatusCode::UNSUPPORTED_MEDIA_TYPE,
            "unsupported_type",
            "Send this request as JSON.",
        ));
    }
    let bytes = body.map_err(|rejection| match rejection.status() {
        StatusCode::PAYLOAD_TOO_LARGE => ApiError::new(
            StatusCode::PAYLOAD_TOO_LARGE,
            "too_large",
            "This request is too large.",
        ),
        _ => ApiError::bad_json(),
    })?;
    serde_json::from_slice(&bytes).map_err(|error| {
        if error.is_data() {
            ApiError::new(
                StatusCode::UNPROCESSABLE_ENTITY,
                "invalid_fields",
                "Some fields are missing, unknown or of the wrong type.",
            )
        } else {
            ApiError::bad_json()
        }
    })
}
