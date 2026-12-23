//! The database (v3) as a small HTTP server.
//!
//! Routes:
//!   POST /query   body: SQL text  → {"columns":["id"],"rows":[[1]],"message":"1 rows","steps":[…],"read":1}
//!   GET  /health                  → {"status":"ok","tables":1}
//!
//! A mistake in the SQL is answered with status 400 and the reason as text.
//! Several statements in one request are separated by `;`. A transaction has to
//! end in the request it began in: requests of others could get in between.
//!
//! Usage:
//!   cargo run --release -- --port 7070
//!   curl localhost:7070/query -d "SELECT * FROM products LIMIT 5"
//!
//! Nothing is saved: after a restart the database is empty. The server listens
//! on this computer only: there is no login.

use std::str::FromStr;
use std::sync::{Arc, Mutex};

use axum::{
    extract::State,
    http::StatusCode,
    routing::{get, post},
    Json, Router,
};
use serde::Serialize;

use mini_sql_db::{v3::Database, Answer};

/// One request at a time.
type Shared = Arc<Mutex<Database>>;

#[derive(Serialize)]
struct Health { status: &'static str, tables: usize }

/// The value after `--name`, or the default.
fn arg<T: FromStr>(name: &str, default: T) -> T {
    std::env::args().skip_while(|a| a != name).nth(1).and_then(|v| v.parse().ok()).unwrap_or(default)
}

#[tokio::main]
async fn main() {
    let port: u16 = arg("--port", 7070);
    let app = Router::new()
        .route("/query", post(query))
        .route("/health", get(health))
        .with_state(Shared::default());

    let listener = tokio::net::TcpListener::bind(("127.0.0.1", port)).await.expect("failed to listen");
    println!("listening on http://127.0.0.1:{port}");
    axum::serve(listener, app).await.unwrap();
}

async fn query(State(db): State<Shared>, sql: String) -> Result<Json<Answer>, (StatusCode, String)> {
    let mut db = db.lock().unwrap();
    let answer = db.execute(&sql).map_err(|error| (StatusCode::BAD_REQUEST, error.to_string()))?;
    if db.in_transaction() {
        db.rollback();
        let why = "the transaction was not committed, everything is taken back";
        return Err((StatusCode::BAD_REQUEST, why.into()));
    }
    Ok(Json(answer))
}

async fn health(State(db): State<Shared>) -> Json<Health> {
    Json(Health { status: "ok", tables: db.lock().unwrap().tables.len() })
}
