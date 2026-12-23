//! The log as a small HTTP server, with group commit (v2 and `group.rs`).
//!
//! Routes:
//!   POST /append         body: raw bytes  → {"offset": 42}
//!   GET  /replay?from=0                   → [{"offset":0,"data":"base64..."}]
//!   GET  /health                          → {"status":"ok","next_offset":42}
//!
//! `/append` answers when the fsync that covers the record is done. Requests
//! that arrive together share one. An error means "unknown": the record may be
//! in the log or not, and the server takes no more writes until it restarts.
//!
//! Usage:
//!   cargo run --release -- --path wal.log --port 8080 --wait-ms 0
//!
//! It listens on this computer only: there is no login.

use std::path::PathBuf;
use std::str::FromStr;
use std::time::Duration;

use axum::{
    body::Bytes,
    extract::{Query, State},
    http::StatusCode,
    routing::{get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use tracing_subscriber::EnvFilter;

use wal::group::Group;
use wal::{v1, v2, LogRecord};

#[derive(Clone)]
struct App {
    path: PathBuf,
    log: Group,
}

#[derive(Serialize)]
struct AppendResponse { offset: u64 }

#[derive(Serialize)]
struct HealthResponse { status: &'static str, next_offset: u64 }

#[derive(Deserialize)]
struct ReplayQuery { from: Option<u64> }

/// The value after `--name`, or the default.
fn arg<T: FromStr>(name: &str, default: T) -> T {
    std::env::args().skip_while(|a| a != name).nth(1).and_then(|v| v.parse().ok()).unwrap_or(default)
}

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::from_default_env().add_directive("wal=info".parse().unwrap()))
        .init();

    let path = arg("--path", PathBuf::from("wal.log"));
    let port: u16 = arg("--port", 8080);
    let wait = Duration::from_millis(arg("--wait-ms", 0));

    let (log, records) = v2::Wal::open(&path).expect("failed to open the log");
    tracing::info!("opened {:?}: {} records came back", path, records.len());

    let app = Router::new()
        .route("/append", post(append))
        .route("/replay", get(replay))
        .route("/health", get(health))
        .with_state(App { path, log: Group::start(log, wait) });

    let listener = tokio::net::TcpListener::bind(("127.0.0.1", port)).await.expect("failed to listen");
    tracing::info!("listening on http://127.0.0.1:{port}");
    axum::serve(listener, app).await.unwrap();
}

/// File work blocks its thread, so it runs beside the threads that answer requests.
async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> std::io::Result<T> + Send + 'static,
) -> Result<T, StatusCode> {
    match tokio::task::spawn_blocking(work).await {
        Ok(Ok(value)) => Ok(value),
        Ok(Err(e)) => {
            tracing::error!("{e}");
            Err(StatusCode::INTERNAL_SERVER_ERROR)
        }
        Err(_) => Err(StatusCode::INTERNAL_SERVER_ERROR),
    }
}

async fn append(State(app): State<App>, body: Bytes) -> Result<Json<AppendResponse>, StatusCode> {
    let offset = blocking(move || app.log.write(&body)).await?;
    Ok(Json(AppendResponse { offset }))
}

async fn replay(State(app): State<App>, Query(q): Query<ReplayQuery>) -> Result<Json<Vec<LogRecord>>, StatusCode> {
    // Only what is on the disk: a record in the middle of its fsync is not a fact yet.
    let saved = app.log.saved();
    let mut records = blocking(move || v1::read_from(&app.path, q.from.unwrap_or(0))).await?;
    records.retain(|r| r.offset < saved);
    Ok(Json(records))
}

async fn health(State(app): State<App>) -> (StatusCode, Json<HealthResponse>) {
    let (code, status) = match app.log.has_failed() {
        false => (StatusCode::OK, "ok"),
        true => (StatusCode::SERVICE_UNAVAILABLE, "failed"),
    };
    (code, Json(HealthResponse { status, next_offset: app.log.saved() }))
}
