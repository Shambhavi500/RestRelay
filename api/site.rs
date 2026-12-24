//! The same server as `restrelay serve`, as a Vercel Function.
//!
//! Vercel serves the pages and this answers the API. Each instance has its own
//! short-lived disk, so the live site has no coordinator: a decision made on
//! one instance would be missing on the others.

use restrelay::{
    clock::Clock,
    config::Config,
    http::{AppState, router},
    store::Store,
};
use tower::ServiceBuilder;
use vercel_runtime::{Error, axum::VercelLayer};

#[tokio::main]
async fn main() -> Result<(), Error> {
    tracing_subscriber::fmt()
        .with_env_filter("restrelay=info,warn")
        .init();
    let config = Config::from_env()?;
    let state = AppState::new(
        // Only /tmp can be written to.
        Store::open("/tmp/simulation.sqlite3".as_ref())?,
        Clock::System,
        config.origin,
        None,
        config.drafter,
        config.web,
    );
    let app = ServiceBuilder::new()
        .layer(VercelLayer::new())
        .service(router(state));
    vercel_runtime::run(app).await
}
