//! The tree as a small HTTP server, with v3.
//!
//! Routes:
//!   POST   /put                {"key":"...","value":"..."}  → 200
//!   GET    /get?key=...        → {"key":"...","value":"..."}, or 404
//!   DELETE /delete?key=...     → 200, also when the key was not there
//!   GET    /range?start=&end=  → [{"key":"...","value":"..."}, ...]
//!   GET    /health             → {"status":"ok","engine":"v3"}
//!
//! `/put` and `/delete` answer when the change is safe on the disk. A record that
//! is too long is a 400. After a write error everything is a 500 until the server
//! is started again: that reads what is really on the disk.
//!
//! Usage:
//!   cargo run --release -- --path tree.db --port 8080
//!
//! It listens on this computer only: there is no login.

use std::io;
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

use btree_kv::tree::Tree;
use btree_kv::v3::BTree;

/// One request at a time. A database locks single pages instead.
type Shared = Arc<Mutex<BTree>>;
type Failure = (StatusCode, String);

const PAGE_SIZE: usize = 4096;

#[derive(Serialize, Deserialize)]
struct Record { key: String, value: String }

#[derive(Deserialize)]
struct KeyQuery { key: String }

#[derive(Deserialize)]
struct RangeQuery { start: String, end: String }

#[derive(Serialize)]
struct Health { status: &'static str, engine: &'static str }

/// The value after `--name`, or the default.
fn arg<T: FromStr>(name: &str, default: T) -> T {
    std::env::args().skip_while(|a| a != name).nth(1).and_then(|v| v.parse().ok()).unwrap_or(default)
}

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::from_default_env().add_directive("btree_server=info".parse().unwrap()))
        .init();

    let path = arg("--path", PathBuf::from("tree.db"));
    let port: u16 = arg("--port", 8080);

    let tree = BTree::open(&path, PAGE_SIZE).expect("failed to open the tree");
    tracing::info!("opened {path:?}: {} pages, {} of them free", tree.page_count(), tree.free_pages().len());

    let app = Router::new()
        .route("/put", post(put))
        .route("/get", get(get_one))
        .route("/delete", delete(delete_one))
        .route("/range", get(range))
        .route("/health", get(health))
        .with_state(Arc::new(Mutex::new(tree)));

    let listener = tokio::net::TcpListener::bind(("127.0.0.1", port)).await.expect("failed to listen");
    tracing::info!("listening on http://127.0.0.1:{port}");
    axum::serve(listener, app).await.unwrap();
}

/// File work blocks its thread, so it runs beside the threads that answer requests.
async fn on<T: Send + 'static>(
    tree: Shared,
    work: impl FnOnce(&mut BTree) -> io::Result<T> + Send + 'static,
) -> Result<T, Failure> {
    let work = move || work(&mut tree.lock().unwrap());
    match tokio::task::spawn_blocking(work).await {
        Ok(Ok(value)) => Ok(value),
        Ok(Err(e)) if e.kind() == io::ErrorKind::InvalidInput => Err((StatusCode::BAD_REQUEST, e.to_string())),
        Ok(Err(e)) => {
            tracing::error!("{e}");
            Err((StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))
        }
        Err(_) => Err((StatusCode::INTERNAL_SERVER_ERROR, "the server has a bug".into())),
    }
}

fn text(bytes: &[u8]) -> String {
    String::from_utf8_lossy(bytes).into_owned()
}

async fn put(State(tree): State<Shared>, Json(record): Json<Record>) -> Result<(), Failure> {
    on(tree, move |tree| tree.insert(record.key.as_bytes(), record.value.as_bytes())).await
}

async fn get_one(State(tree): State<Shared>, Query(q): Query<KeyQuery>) -> Result<Json<Record>, Failure> {
    let key = q.key.clone();
    match on(tree, move |tree| tree.get(key.as_bytes())).await? {
        Some(value) => Ok(Json(Record { key: q.key, value: text(&value) })),
        None => Err((StatusCode::NOT_FOUND, String::new())),
    }
}

async fn delete_one(State(tree): State<Shared>, Query(q): Query<KeyQuery>) -> Result<(), Failure> {
    on(tree, move |tree| tree.delete(q.key.as_bytes())).await.map(|_| ())
}

async fn range(State(tree): State<Shared>, Query(q): Query<RangeQuery>) -> Result<Json<Vec<Record>>, Failure> {
    let found = on(tree, move |tree| tree.range(q.start.as_bytes(), q.end.as_bytes())).await?;
    Ok(Json(found.iter().map(|(key, value)| Record { key: text(key), value: text(value) }).collect()))
}

/// Reads from the tree, so it notices when that has stopped after a write error.
async fn health(State(tree): State<Shared>) -> Result<Json<Health>, Failure> {
    on(tree, |tree| tree.get(b"")).await?;
    Ok(Json(Health { status: "ok", engine: "v3" }))
}
