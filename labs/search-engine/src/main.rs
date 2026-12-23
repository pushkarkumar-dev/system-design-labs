//! The search engine as a small HTTP server, with the packed lists (v3).
//!
//! Routes:
//!   POST   /index  {"doc_id":1,"text":"red apple"}  → {"ok":true}
//!   GET    /search?q=apple&limit=10                  → {"results":[{"doc_id":1,"score":0.13}]}
//!   DELETE /doc?id=1                                 → {"ok":true}
//!   POST   /commit                                   → {"documents":1,"file_bytes":27}
//!   GET    /health                                   → {"status":"ok","documents":1,"words":2}
//!
//! A new document is found at once, but it is safe only after the next /commit.
//! What came after the last one is lost when the server dies.
//!
//! Usage:
//!   cargo run --release -- --path search.index --port 8080
//!
//! It listens on this computer only: there is no login.

use std::path::PathBuf;
use std::str::FromStr;
use std::sync::{Arc, RwLock};

use axum::{
    extract::{Query, State},
    http::StatusCode,
    routing::{delete, get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};

use search_engine::v3;

#[derive(Clone)]
struct App {
    path: PathBuf,
    /// Many searches at the same time, or one change.
    index: Arc<RwLock<v3::Index>>,
}

#[derive(Deserialize)]
struct IndexRequest { doc_id: u32, text: String }

#[derive(Deserialize)]
struct SearchQuery { q: String, limit: Option<usize> }

#[derive(Deserialize)]
struct DeleteQuery { id: u32 }

#[derive(Serialize)]
struct Done { ok: bool }

#[derive(Serialize)]
struct Found { doc_id: u32, score: f64 }

#[derive(Serialize)]
struct SearchResponse { results: Vec<Found> }

#[derive(Serialize)]
struct CommitResponse { documents: usize, file_bytes: u64 }

#[derive(Serialize)]
struct HealthResponse { status: &'static str, documents: usize, words: usize }

/// The value after `--name`, or the default.
fn arg<T: FromStr>(name: &str, default: T) -> T {
    std::env::args().skip_while(|a| a != name).nth(1).and_then(|v| v.parse().ok()).unwrap_or(default)
}

#[tokio::main]
async fn main() {
    let path = arg("--path", PathBuf::from("search.index"));
    let port: u16 = arg("--port", 8080);

    let index = v3::Index::open(&path).expect("failed to open the index");
    println!("opened {path:?}: {} documents", index.documents());

    let app = Router::new()
        .route("/index", post(add))
        .route("/search", get(search))
        .route("/doc", delete(remove))
        .route("/commit", post(commit))
        .route("/health", get(health))
        .with_state(App { path, index: Arc::new(RwLock::new(index)) });

    let listener = tokio::net::TcpListener::bind(("127.0.0.1", port)).await.expect("failed to listen");
    println!("listening on http://127.0.0.1:{port}");
    axum::serve(listener, app).await.unwrap();
}

async fn add(State(app): State<App>, Json(new): Json<IndexRequest>) -> Json<Done> {
    app.index.write().unwrap().add(new.doc_id, &new.text);
    Json(Done { ok: true })
}

async fn search(State(app): State<App>, Query(ask): Query<SearchQuery>) -> Json<SearchResponse> {
    let hits = app.index.read().unwrap().search(&ask.q, ask.limit.unwrap_or(10));
    let results = hits.iter().map(|hit| Found { doc_id: hit.doc, score: hit.score }).collect();
    Json(SearchResponse { results })
}

async fn remove(State(app): State<App>, Query(ask): Query<DeleteQuery>) -> Json<Done> {
    app.index.write().unwrap().remove(ask.id);
    Json(Done { ok: true })
}

/// Writing a file blocks the thread, so it runs beside the ones that answer requests.
async fn commit(State(app): State<App>) -> Result<Json<CommitResponse>, StatusCode> {
    let work = tokio::task::spawn_blocking(move || {
        // Locked for writing, so that two commits don't write the file at the same time.
        let index = app.index.write().unwrap();
        index.save(&app.path).map(|file_bytes| CommitResponse { documents: index.documents(), file_bytes })
    });
    match work.await {
        Ok(Ok(done)) => Ok(Json(done)),
        _ => Err(StatusCode::INTERNAL_SERVER_ERROR),
    }
}

async fn health(State(app): State<App>) -> Json<HealthResponse> {
    let index = app.index.read().unwrap();
    Json(HealthResponse { status: "ok", documents: index.documents(), words: index.words() })
}
