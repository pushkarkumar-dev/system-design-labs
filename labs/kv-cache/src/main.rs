//! The cache as a server that Redis clients can use.
//!
//! Usage:
//!   cargo run --release -- --version 3 --port 6380 --max-keys 1000 --log cache.log
//!
//! `--version 1` is the plain map, 2 has a limit, 3 has a log file, too. Port
//! 6380 and not 6379, so it does not get in the way of a real Redis.
//!
//! It listens on this computer only: there is no login.

use std::path::PathBuf;
use std::str::FromStr;
use std::time::Duration;

use tokio::net::TcpListener;
use tracing_subscriber::EnvFilter;

use kv_cache::v1::{serve, share, Shared};
use kv_cache::{now, v0, v2, v3, Store};

/// The value after `--name`, or the default.
fn arg<T: FromStr>(name: &str, default: T) -> T {
    std::env::args().skip_while(|a| a != name).nth(1).and_then(|v| v.parse().ok()).unwrap_or(default)
}

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::from_default_env().add_directive("info".parse().unwrap()))
        .init();

    let version: u32 = arg("--version", 3);
    let port: u16 = arg("--port", 6380);
    let max_keys: usize = arg("--max-keys", 1000);
    let log = arg("--log", PathBuf::from("cache.log"));

    let store = match version {
        1 => share(v0::Cache::default()),
        2 => share(v2::Cache::new(max_keys)),
        3 => {
            let cache = v3::Cache::open(&log, max_keys, now()).expect("failed to open the log");
            tracing::info!("{} keys came back from {:?}", cache.len(), log);
            share(cache)
        }
        _ => panic!("--version can be 1, 2 or 3"),
    };
    tokio::task::spawn_blocking({
        let store = store.clone();
        move || sync_every_second(store)
    });

    let listener = TcpListener::bind(("127.0.0.1", port)).await.expect("failed to listen");
    // With port 0 the system takes a free one.
    tracing::info!("v{version} listens on {}", listener.local_addr().unwrap());
    serve(listener, store).await;
}

fn sync_every_second(store: Shared) {
    loop {
        std::thread::sleep(Duration::from_secs(1));
        if let Err(e) = store.lock().unwrap().sync() {
            tracing::error!("the log can not be written: {e}");
        }
    }
}
