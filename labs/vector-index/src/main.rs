//! The graph (v2) as a small HTTP server that searches by direction (cosine).
//!
//! Routes:
//!   POST /add     {"id":"a","vector":[1,0]}  → {"id":"a","index_size":1}
//!   POST /search  {"query":[1,0],"k":3}      → {"results":[{"id":"a","score":1.0}],"measured":1}
//!   POST /delete  {"ids":["a"]}              → {"deleted":1,"index_size":0}
//!   GET  /health                             → {"status":"ok","index_size":0}
//!
//! Every vector is scaled to length 1 first. Then the closest point is also the
//! one with the most similar direction, and 1 − distance / 2 is the cosine: the
//! score. An id that is there already is replaced.
//!
//! Usage:
//!   cargo run --release -- --port 8088
//!
//! Nothing is saved: after a restart the index is empty. The server listens on
//! this computer only: there is no login.

use std::collections::HashMap;
use std::str::FromStr;
use std::sync::{Arc, RwLock};

use axum::{
    extract::State,
    http::StatusCode,
    routing::{get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};

use vector_index::{unit, v2};

/// The graph knows points by number, the outside world knows them by name.
struct Shelf {
    graph: v2::Index,
    names: Vec<String>,
    numbers: HashMap<String, usize>,
    /// How many numbers a vector has. The first one decides.
    dim: Option<usize>,
}

type Shared = Arc<RwLock<Shelf>>;
type Refused = (StatusCode, String);

#[derive(Deserialize)]
struct AddRequest { id: String, vector: Vec<f32> }

#[derive(Serialize)]
struct AddResponse { id: String, index_size: usize }

#[derive(Deserialize)]
struct SearchRequest {
    query: Vec<f32>,
    k: usize,
    #[serde(default = "default_ef")]
    ef: usize,
}

/// How many of the closest points a walk keeps in view.
fn default_ef() -> usize {
    50
}

#[derive(Serialize)]
struct Found { id: String, score: f32 }

#[derive(Serialize)]
struct SearchResponse { results: Vec<Found>, measured: usize }

#[derive(Deserialize)]
struct DeleteRequest { ids: Vec<String> }

#[derive(Serialize)]
struct DeleteResponse { deleted: usize, index_size: usize }

#[derive(Serialize)]
struct HealthResponse { status: &'static str, index_size: usize }

/// The value after `--name`, or the default.
fn arg<T: FromStr>(name: &str, default: T) -> T {
    std::env::args().skip_while(|a| a != name).nth(1).and_then(|v| v.parse().ok()).unwrap_or(default)
}

#[tokio::main]
async fn main() {
    let port: u16 = arg("--port", 8088);
    let shelf = Shelf {
        graph: v2::Index::new(16, 200, 1),
        names: Vec::new(),
        numbers: HashMap::new(),
        dim: None,
    };
    let app = Router::new()
        .route("/add", post(add))
        .route("/search", post(search))
        .route("/delete", post(delete))
        .route("/health", get(health))
        .with_state(Arc::new(RwLock::new(shelf)));

    let listener = tokio::net::TcpListener::bind(("127.0.0.1", port)).await.expect("failed to listen");
    println!("listening on http://127.0.0.1:{port}");
    axum::serve(listener, app).await.unwrap();
}

impl Shelf {
    /// Scales a vector to length 1, or says why that can't be done.
    fn check(&self, vector: &[f32]) -> Result<Vec<f32>, Refused> {
        let bad = |why: String| (StatusCode::BAD_REQUEST, why);
        if let Some(dim) = self.dim.filter(|&dim| dim != vector.len()) {
            return Err(bad(format!("this index holds vectors of {dim} numbers, got {}", vector.len())));
        }
        unit(vector).ok_or_else(|| bad("a vector of zeros has no direction".into()))
    }

    fn remove(&mut self, id: &str) -> bool {
        let Some(number) = self.numbers.remove(id) else { return false };
        self.graph.remove(number);
        true
    }
}

async fn add(State(shelf): State<Shared>, Json(new): Json<AddRequest>) -> Result<Json<AddResponse>, Refused> {
    let mut shelf = shelf.write().unwrap();
    let vector = shelf.check(&new.vector)?;
    shelf.dim = Some(vector.len());
    shelf.remove(&new.id);
    let number = shelf.graph.add(vector);
    shelf.names.push(new.id.clone());
    shelf.numbers.insert(new.id.clone(), number);
    Ok(Json(AddResponse { id: new.id, index_size: shelf.graph.len() }))
}

async fn search(State(shelf): State<Shared>, Json(ask): Json<SearchRequest>) -> Result<Json<SearchResponse>, Refused> {
    let shelf = shelf.read().unwrap();
    let query = shelf.check(&ask.query)?;
    let answer = shelf.graph.search(&query, ask.k, ask.ef);
    let results = answer
        .hits
        .iter()
        .map(|hit| Found { id: shelf.names[hit.id].clone(), score: 1.0 - hit.dist / 2.0 })
        .collect();
    Ok(Json(SearchResponse { results, measured: answer.measured }))
}

async fn delete(State(shelf): State<Shared>, Json(ask): Json<DeleteRequest>) -> Json<DeleteResponse> {
    let mut shelf = shelf.write().unwrap();
    let deleted = ask.ids.iter().filter(|id| shelf.remove(id)).count();
    Json(DeleteResponse { deleted, index_size: shelf.graph.len() })
}

async fn health(State(shelf): State<Shared>) -> Json<HealthResponse> {
    Json(HealthResponse { status: "ok", index_size: shelf.read().unwrap().graph.len() })
}
