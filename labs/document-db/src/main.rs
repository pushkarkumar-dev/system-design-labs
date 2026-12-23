//! The database as a small HTTP server (v3).
//!
//! Routes:
//!   POST   /collections/users/docs      body: {"name":"ana"}         → {"id":1}
//!   GET    /collections/users/docs/1    → {"_id":1,"name":"ana"} or 404
//!   PUT    /collections/users/docs/1    body: {"name":"ben"}         → 200 or 404
//!   POST   /collections/users/find      body: {"filter":{"name":"ana"}}
//!                                       → {"documents":[…],"read":1,"index":"name"}
//!   POST   /collections/users/indexes   body: {"field":"name"}       → 200
//!   GET    /health                      → {"status":"ok"}
//!
//! `read` says how many documents had to be read for the answer.
//!
//! Usage:
//!   cargo run --release -- --dir docdb-data --port 8080
//!
//! It listens on this computer only: there is no login.

use std::io;
use std::path::PathBuf;
use std::str::FromStr;
use std::sync::{Arc, Mutex};

use axum::{
    extract::{Path, State},
    http::StatusCode,
    routing::{get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use tracing_subscriber::EnvFilter;

use document_db::v3::Db;
use document_db::{DocId, Document, Filter, Found, Store};

type App = Arc<Mutex<Db>>;

/// An HTTP status, and a sentence that says why.
type Failure = (StatusCode, String);

#[derive(Serialize)]
struct Inserted { id: DocId }

#[derive(Deserialize)]
struct FindRequest { #[serde(default)] filter: Filter }

#[derive(Deserialize)]
struct IndexRequest { field: String }

#[derive(Serialize)]
struct HealthResponse { status: &'static str }

/// The value after `--name`, or the default.
fn arg<T: FromStr>(name: &str, default: T) -> T {
    std::env::args().skip_while(|a| a != name).nth(1).and_then(|v| v.parse().ok()).unwrap_or(default)
}

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::from_default_env().add_directive("docdb_server=info".parse().unwrap()))
        .init();

    let dir = arg("--dir", PathBuf::from("docdb-data"));
    let port: u16 = arg("--port", 8080);

    let db = Db::open(&dir).expect("failed to open the database");
    tracing::info!("opened {dir:?}");

    let app = Router::new()
        .route("/collections/:collection/docs", post(handle_insert))
        .route("/collections/:collection/docs/:id", get(handle_get).put(handle_replace))
        .route("/collections/:collection/find", post(handle_find))
        .route("/collections/:collection/indexes", post(handle_index))
        .route("/health", get(|| async { Json(HealthResponse { status: "ok" }) }))
        .with_state(Arc::new(Mutex::new(db)));

    let listener = tokio::net::TcpListener::bind(("127.0.0.1", port)).await.expect("failed to listen");
    // With port 0 the system takes a free one.
    tracing::info!("listening on http://{}", listener.local_addr().unwrap());
    axum::serve(listener, app).await.unwrap();
}

/// File work blocks its thread, so it runs beside the threads that answer
/// requests. One request at a time.
async fn with_db<T: Send + 'static>(
    app: App,
    work: impl FnOnce(&mut Db) -> io::Result<T> + Send + 'static,
) -> Result<T, Failure> {
    let result = tokio::task::spawn_blocking(move || work(&mut app.lock().unwrap())).await;
    match result.map_err(io::Error::other).and_then(|result| result) {
        Ok(value) => Ok(value),
        Err(e) if e.kind() == io::ErrorKind::InvalidInput => Err((StatusCode::BAD_REQUEST, e.to_string())),
        Err(e) => {
            tracing::error!("{e}");
            Err((StatusCode::INTERNAL_SERVER_ERROR, "the database has a problem".into()))
        }
    }
}

fn not_found() -> Failure {
    (StatusCode::NOT_FOUND, "there is no such document".into())
}

async fn handle_insert(
    State(app): State<App>,
    Path(collection): Path<String>,
    Json(document): Json<Document>,
) -> Result<Json<Inserted>, Failure> {
    let id = with_db(app, move |db| db.insert(&collection, document)).await?;
    Ok(Json(Inserted { id }))
}

async fn handle_get(
    State(app): State<App>,
    Path((collection, id)): Path<(String, DocId)>,
) -> Result<Json<Document>, Failure> {
    let document = with_db(app, move |db| db.get(&collection, id)).await?;
    document.map(Json).ok_or_else(not_found)
}

async fn handle_replace(
    State(app): State<App>,
    Path((collection, id)): Path<(String, DocId)>,
    Json(document): Json<Document>,
) -> Result<StatusCode, Failure> {
    match with_db(app, move |db| db.replace(&collection, id, document)).await? {
        true => Ok(StatusCode::OK),
        false => Err(not_found()),
    }
}

async fn handle_find(
    State(app): State<App>,
    Path(collection): Path<String>,
    Json(request): Json<FindRequest>,
) -> Result<Json<Found>, Failure> {
    Ok(Json(with_db(app, move |db| db.find(&collection, &request.filter)).await?))
}

async fn handle_index(
    State(app): State<App>,
    Path(collection): Path<String>,
    Json(request): Json<IndexRequest>,
) -> Result<StatusCode, Failure> {
    with_db(app, move |db| db.create_index(&collection, &request.field)).await?;
    Ok(StatusCode::OK)
}
