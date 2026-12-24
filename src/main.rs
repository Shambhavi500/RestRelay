use clap::{Parser, Subcommand};
use restrelay::{
    clock::Clock,
    config::{Config, DEMO_DATA_ROOT, drafter_from_env},
    domain::fixture::Fixture,
    draft::NoteContext,
    evaluate::evaluate,
    http::{AppState, router},
    store::{Store, reset_demo},
};
use std::path::{Path, PathBuf};
use std::process::ExitCode;

#[derive(Parser)]
#[command(about = "Plan the walk home, too.")]
struct Cli {
    #[command(subcommand)]
    command: Command,
}

#[derive(Subcommand)]
enum Command {
    /// Serve the site and API from one origin.
    Serve,
    /// Restore the fictional example. Stop the server first.
    ResetDemo {
        /// Must be the word "simulation".
        #[arg(long)]
        confirm: String,
    },
    /// Run labelled notes through the configured drafting mode.
    Evaluate {
        #[arg(long)]
        input: PathBuf,
        #[arg(long)]
        output: PathBuf,
    },
}

#[tokio::main]
async fn main() -> ExitCode {
    dotenvy::dotenv().ok();
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "restrelay=info,warn".into()),
        )
        .init();
    match run(Cli::parse().command).await {
        Ok(()) => ExitCode::SUCCESS,
        Err(message) => {
            eprintln!("error: {message}");
            ExitCode::FAILURE
        }
    }
}

async fn run(command: Command) -> Result<(), String> {
    match command {
        Command::Serve => serve(Config::from_env()?).await,
        Command::ResetDemo { confirm } => {
            if confirm != "simulation" {
                return Err("pass --confirm simulation to reset the fictional example".into());
            }
            let config = Config::from_env()?;
            create_parent(&config.db)?;
            reset_demo(&config.db, Path::new(DEMO_DATA_ROOT)).map_err(|e| e.to_string())?;
            println!("Simulation restored at revision 1 with a new epoch.");
            Ok(())
        }
        Command::Evaluate { input, output } => {
            let drafter = drafter_from_env()?;
            let topology = Fixture::pharmacy().map_err(|e| e.to_string())?.topology;
            let context = NoteContext {
                date: topology.date,
                zone: topology.zone.name().to_string(),
            };
            let text = std::fs::read_to_string(&input).map_err(|e| e.to_string())?;
            let report = evaluate(&text, &drafter, &context).await?;
            create_parent(&output)?;
            let text = serde_json::to_string_pretty(&report).map_err(|e| e.to_string())?;
            std::fs::write(&output, text).map_err(|e| e.to_string())?;
            println!(
                "mode {}, intent matches {}, missed restrictions {}",
                report["mode"], report["intent_matches"], report["missed_restrictions"]
            );
            Ok(())
        }
    }
}

fn create_parent(path: &Path) -> Result<(), String> {
    match path.parent() {
        Some(parent) => std::fs::create_dir_all(parent).map_err(|e| e.to_string()),
        None => Ok(()),
    }
}

async fn serve(config: Config) -> Result<(), String> {
    create_parent(&config.db)?;
    let store = Store::open(&config.db).map_err(|e| e.to_string())?;
    if config.reviewer_secret.is_none() {
        tracing::warn!("no reviewer secret is set; coordinator sign-in is disabled");
    }
    if !config.web.join("index.html").is_file() {
        tracing::warn!("the web build is missing; run npm --prefix web run build");
    }
    let bind = config.bind;
    let origin = config.origin.clone();
    let state = AppState::new(
        store,
        Clock::System,
        config.origin,
        config.reviewer_secret,
        config.drafter,
        config.web,
    );
    let listener = tokio::net::TcpListener::bind(bind)
        .await
        .map_err(|e| e.to_string())?;
    tracing::info!("listening on {origin}");
    axum::serve(listener, router(state))
        .with_graceful_shutdown(async {
            tokio::signal::ctrl_c().await.ok();
        })
        .await
        .map_err(|e| e.to_string())
}
