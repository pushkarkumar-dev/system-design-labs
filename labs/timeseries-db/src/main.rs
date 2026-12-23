//! The store (v3) as a small HTTP server.
//!
//! Routes:
//!   POST /insert   body: [{"metric":"cpu","timestamp":1700000000000,"value":0.5}, …]
//!                  → {"inserted":1,"late":0}
//!   GET  /query?metric=cpu&start=…&end=…            → [{"timestamp":1700000000000,"value":0.5}]
//!   GET  /chart?metric=cpu&start=…&end=…&step=60000
//!                  → {"bars":[{"timestamp":…,"count":6,"average":0.5,"min":0.4,"max":0.6}],"read":1}
//!   GET  /metrics  → ["cpu"]
//!   GET  /health   → {"status":"ok","metrics":1}
//!
//! All times are milliseconds since 1970. `late` counts the points that were
//! refused because their metric has a newer one. Points older than a day are
//! deleted, once a minute. A time after the year 9999 is answered with status 400.
//!
//! Usage:
//!   cargo run --release -- --port 8080
//!
//! Everything is in memory: after a restart the store is empty. The server
//! listens on this computer only: there is no login.

use std::str::FromStr;
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use axum::{
    extract::{Query, State},
    http::StatusCode,
    routing::{get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};

use timeseries_db::{v3::Store, Point};

type Shared = Arc<Mutex<Store>>;

/// The end of the year 9999. A time after that is a mistake, often microseconds.
const LATEST: i64 = 253_402_300_799_999;

#[derive(Deserialize)]
struct NewPoint { metric: String, timestamp: i64, value: f64 }
#[derive(Serialize)]
struct Inserted { inserted: usize, late: usize }

#[derive(Deserialize)]
struct Range { metric: String, start: i64, end: i64 }
#[derive(Serialize)]
struct Found { timestamp: i64, value: f64 }

#[derive(Deserialize)]
struct ChartOf { metric: String, start: i64, end: i64, step: i64 }
#[derive(Serialize)]
struct Chart { bars: Vec<ChartBar>, read: usize }
#[derive(Serialize)]
struct ChartBar { timestamp: i64, count: u64, average: f64, min: f64, max: f64 }

#[derive(Serialize)]
struct Health { status: &'static str, metrics: usize }

/// The value after `--name`, or the default.
fn arg<T: FromStr>(name: &str, default: T) -> T {
    std::env::args().skip_while(|a| a != name).nth(1).and_then(|v| v.parse().ok()).unwrap_or(default)
}

#[tokio::main]
async fn main() {
    let port: u16 = arg("--port", 8080);
    let store = Shared::default();
    tokio::spawn(expire_every_minute(store.clone()));
    let app = Router::new()
        .route("/insert", post(insert))
        .route("/query", get(query))
        .route("/chart", get(chart))
        .route("/metrics", get(metrics))
        .route("/health", get(health))
        .with_state(store);

    let listener = tokio::net::TcpListener::bind(("127.0.0.1", port)).await.expect("failed to listen");
    println!("listening on http://127.0.0.1:{port}");
    axum::serve(listener, app).await.unwrap();
}

async fn expire_every_minute(store: Shared) {
    loop {
        tokio::time::sleep(Duration::from_secs(60)).await;
        let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_millis() as i64;
        store.lock().unwrap().expire(now);
    }
}

async fn insert(State(store): State<Shared>, Json(points): Json<Vec<NewPoint>>) -> Result<Json<Inserted>, StatusCode> {
    if points.iter().any(|point| !(0..=LATEST).contains(&point.timestamp)) {
        return Err(StatusCode::BAD_REQUEST);
    }
    let mut store = store.lock().unwrap();
    let mut done = Inserted { inserted: 0, late: 0 };
    for NewPoint { metric, timestamp: time, value } in points {
        match store.insert(&metric, Point { time, value }) {
            Ok(()) => done.inserted += 1,
            Err(_) => done.late += 1,
        }
    }
    Ok(Json(done))
}

async fn query(State(store): State<Shared>, Query(range): Query<Range>) -> Json<Vec<Found>> {
    let points = store.lock().unwrap().points(&range.metric, range.start, range.end);
    Json(points.iter().map(|point| Found { timestamp: point.time, value: point.value }).collect())
}

async fn chart(State(store): State<Shared>, Query(of): Query<ChartOf>) -> Json<Chart> {
    let (bars, read) = store.lock().unwrap().chart(&of.metric, of.start.max(0), of.end, of.step);
    let bars = bars.iter().map(|bar| ChartBar {
        timestamp: bar.time,
        count: bar.summary.count,
        average: bar.summary.average(),
        min: bar.summary.min,
        max: bar.summary.max,
    });
    Json(Chart { bars: bars.collect(), read })
}

async fn metrics(State(store): State<Shared>) -> Json<Vec<String>> {
    Json(store.lock().unwrap().names())
}

async fn health(State(store): State<Shared>) -> Json<Health> {
    Json(Health { status: "ok", metrics: store.lock().unwrap().names().len() })
}
