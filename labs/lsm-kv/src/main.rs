//! The store as a small HTTP server (v3).
//!
//! Routes:
//!   POST   /put             body: {"key":"...","value":"..."}  → 200
//!   GET    /get?key=...     → {"key":"...","value":"..."} or 404
//!   DELETE /delete?key=...  → 200, also for a key that is not there
//!   GET    /health          → {"status":"ok","files":["5-5.sst","1-4.sst"]}
//!
//! A put and a delete answer when their record is on the disk.
//!
//! Usage:
//!   cargo run --release -- --dir lsm-data --port 8080
//!
//! It listens on this computer only: there is no login.

use std::path::PathBuf;
use std::str::FromStr;
use std::sync::{Arc, Mutex};

use axum::{
    extract::{Query, State},
    http::StatusCode,
    routing::{delete, get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use tracing_subscriber::EnvFilter;

use lsm_kv::v3::Lsm;
use lsm_kv::{Options, Store};

type App = Arc<Mutex<Lsm>>;

#[derive(Serialize, Deserialize)]
struct Pair { key: String, value: String }

#[derive(Deserialize)]
struct KeyQuery { key: String }

#[derive(Serialize)]
struct HealthResponse { status: &'static str, files: Vec<String> }

/// The value after `--name`, or the default.
fn arg<T: FromStr>(name: &str, default: T) -> T {
    std::env::args().skip_while(|a| a != name).nth(1).and_then(|v| v.parse().ok()).unwrap_or(default)
}

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::from_default_env().add_directive("lsm_server=info".parse().unwrap()))
        .init();

    let dir = arg("--dir", PathBuf::from("lsm-data"));
    let port: u16 = arg("--port", 8080);

    let lsm = Lsm::open(&dir, Options::default()).expect("failed to open the store");
    tracing::info!("opened {:?}: {} sorted files", dir, lsm.files().len());

    let app = Router::new()
        .route("/put", post(handle_put))
        .route("/get", get(handle_get))
        .route("/delete", delete(handle_delete))
        .route("/health", get(handle_health))
        .with_state(Arc::new(Mutex::new(lsm)));

    let listener = tokio::net::TcpListener::bind(("127.0.0.1", port)).await.expect("failed to listen");
    // With port 0 the system takes a free one.
    tracing::info!("listening on http://{}", listener.local_addr().unwrap());
    axum::serve(listener, app).await.unwrap();
}

/// File work blocks its thread, so it runs beside the threads that answer
/// requests. One request at a time: a merge makes all the others wait.
async fn with_store<T: Send + 'static>(
    app: App,
    work: impl FnOnce(&mut Lsm) -> std::io::Result<T> + Send + 'static,
) -> Result<T, StatusCode> {
    let result = tokio::task::spawn_blocking(move || work(&mut app.lock().unwrap())).await;
    match result {
        Ok(Ok(value)) => Ok(value),
        Ok(Err(e)) => {
            tracing::error!("{e}");
            Err(StatusCode::INTERNAL_SERVER_ERROR)
        }
        Err(_) => Err(StatusCode::INTERNAL_SERVER_ERROR),
    }
}

async fn handle_put(State(app): State<App>, Json(pair): Json<Pair>) -> Result<StatusCode, StatusCode> {
    with_store(app, move |lsm| lsm.put(pair.key.as_bytes(), pair.value.as_bytes())).await?;
    Ok(StatusCode::OK)
}

async fn handle_get(State(app): State<App>, Query(q): Query<KeyQuery>) -> Result<Json<Pair>, StatusCode> {
    let key = q.key.clone();
    let value = with_store(app, move |lsm| lsm.get(key.as_bytes())).await?.ok_or(StatusCode::NOT_FOUND)?;
    Ok(Json(Pair { key: q.key, value: String::from_utf8_lossy(&value).into_owned() }))
}

async fn handle_delete(State(app): State<App>, Query(q): Query<KeyQuery>) -> Result<StatusCode, StatusCode> {
    with_store(app, move |lsm| lsm.delete(q.key.as_bytes())).await?;
    Ok(StatusCode::OK)
}

async fn handle_health(State(app): State<App>) -> Result<(StatusCode, Json<HealthResponse>), StatusCode> {
    let (files, failed) = with_store(app, |lsm| Ok((lsm.files(), lsm.has_failed()))).await?;
    let (code, status) = match failed {
        false => (StatusCode::OK, "ok"),
        true => (StatusCode::SERVICE_UNAVAILABLE, "failed"),
    };
    Ok((code, Json(HealthResponse { status, files })))
}
