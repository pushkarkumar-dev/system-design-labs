//! The graph (v3) as a small HTTP server.
//!
//! Routes:
//!   POST   /nodes    {"labels":["Person"],"properties":{"name":"Alice"}}  → {"id":0}
//!   POST   /edges    {"from":0,"to":1,"type":"KNOWS","properties":{}}     → {"id":0}
//!   DELETE /edges/0                                                       → {"deleted":true}
//!   POST   /indexes  {"label":"Person","property":"name"}                 → {"ok":true}
//!   POST   /query    {"query":"MATCH (a {name: $name})-->(b) RETURN b.name","parameters":{"name":"Alice"}}
//!                    → {"columns":["b.name"],"rows":[["Bob"]],"looked":{"nodes":2,"edges":1}}
//!   GET    /cheapest?from=0&to=1&type=KNOWS&cost=km
//!                    → {"way":{"cost":2.0,"nodes":[0,1],"edges":[0]},"looked":{"nodes":1,"edges":1}}
//!   GET    /health   → {"status":"ok","nodes":2,"edges":1}
//!
//! Without `cost` every edge costs 1. `"way":null` means that there is none. A
//! mistake is answered with status 400 and the reason as text.
//!
//! Usage:
//!   cargo run --release -- --port 7878
//!
//! Everything is in memory: after a restart the graph is empty. The server
//! listens on this computer only: there is no login.

use std::str::FromStr;
use std::sync::{Arc, Mutex};

use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    routing::{delete, get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};

use property_graph_db::{query::parse, v3, Answer, Graph, Looked, Properties, Trip, Way};

/// One request at a time.
type Shared = Arc<Mutex<Graph>>;
type Reply<T> = Result<Json<T>, (StatusCode, String)>;

#[derive(Deserialize)]
struct NewNode { labels: Vec<String>, #[serde(default)] properties: Properties }
#[derive(Deserialize)]
struct NewEdge { from: usize, to: usize, r#type: String, #[serde(default)] properties: Properties }
#[derive(Serialize)]
struct Added { id: usize }
#[derive(Serialize)]
struct Deleted { deleted: bool }

#[derive(Deserialize)]
struct NewIndex { label: String, property: String }
#[derive(Serialize)]
struct Done { ok: bool }

#[derive(Deserialize)]
struct Question { query: String, #[serde(default)] parameters: Properties }
#[derive(Deserialize)]
struct FromTo { from: usize, to: usize, r#type: String, cost: Option<String> }
#[derive(Serialize)]
struct Found { way: Option<Way>, looked: Looked }

#[derive(Serialize)]
struct Health { status: &'static str, nodes: usize, edges: usize }

/// The value after `--name`, or the default.
fn arg<T: FromStr>(name: &str, default: T) -> T {
    std::env::args().skip_while(|a| a != name).nth(1).and_then(|v| v.parse().ok()).unwrap_or(default)
}

#[tokio::main]
async fn main() {
    let port: u16 = arg("--port", 7878);
    let app = Router::new()
        .route("/nodes", post(add_node))
        .route("/edges", post(add_edge))
        .route("/edges/:id", delete(remove_edge))
        .route("/indexes", post(create_index))
        .route("/query", post(query))
        .route("/cheapest", get(cheapest))
        .route("/health", get(health))
        .with_state(Shared::default());

    let listener = tokio::net::TcpListener::bind(("127.0.0.1", port)).await.expect("failed to listen");
    println!("listening on http://127.0.0.1:{port}");
    axum::serve(listener, app).await.unwrap();
}

async fn add_node(State(graph): State<Shared>, Json(node): Json<NewNode>) -> Json<Added> {
    let labels: Vec<&str> = node.labels.iter().map(String::as_str).collect();
    Json(Added { id: graph.lock().unwrap().add_node(&labels, node.properties) })
}

async fn add_edge(State(graph): State<Shared>, Json(edge): Json<NewEdge>) -> Reply<Added> {
    let id = graph.lock().unwrap().add_edge(edge.from, edge.to, &edge.r#type, edge.properties);
    Ok(Json(Added { id: id.map_err(mistake)? }))
}

async fn remove_edge(State(graph): State<Shared>, Path(id): Path<usize>) -> Json<Deleted> {
    Json(Deleted { deleted: graph.lock().unwrap().remove_edge(id) })
}

async fn create_index(State(graph): State<Shared>, Json(index): Json<NewIndex>) -> Json<Done> {
    graph.lock().unwrap().create_index(&index.label, &index.property);
    Json(Done { ok: true })
}

async fn query(State(graph): State<Shared>, Json(question): Json<Question>) -> Reply<Answer> {
    let query = parse(&question.query, &question.parameters).map_err(mistake)?;
    Ok(Json(v3::run(&graph.lock().unwrap(), &query)))
}

async fn cheapest(State(graph): State<Shared>, Query(q): Query<FromTo>) -> Reply<Found> {
    let trip = Trip { from: q.from, to: q.to, kind: &q.r#type, cost: q.cost.as_deref() };
    let (way, looked) = v3::cheapest(&graph.lock().unwrap(), &trip).map_err(mistake)?;
    Ok(Json(Found { way, looked }))
}

async fn health(State(graph): State<Shared>) -> Json<Health> {
    let graph = graph.lock().unwrap();
    Json(Health { status: "ok", nodes: graph.nodes.len(), edges: graph.edges.len() })
}

fn mistake(error: String) -> (StatusCode, String) {
    (StatusCode::BAD_REQUEST, error)
}
