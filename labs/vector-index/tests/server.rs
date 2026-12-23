//! The server, from the outside.

use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::process::{Child, Command};
use std::thread;
use std::time::Duration;

use serde_json::{json, Value};

struct Server {
    child: Child,
    port: u16,
}

impl Server {
    fn start() -> Self {
        let port = TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
        let child = Command::new(env!("CARGO_BIN_EXE_vector-server"))
            .args(["--port", &port.to_string()])
            .spawn()
            .unwrap();
        let server = Self { child, port };
        let up = (0..200).any(|_| {
            thread::sleep(Duration::from_millis(25));
            TcpStream::connect(("127.0.0.1", port)).is_ok()
        });
        assert!(up, "the server did not start");
        server
    }

    fn post(&self, path: &str, body: Value) -> (u16, String) {
        let body = body.to_string();
        let mut stream = TcpStream::connect(("127.0.0.1", self.port)).unwrap();
        write!(
            stream,
            "POST {path} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\
             Content-Type: application/json\r\nContent-Length: {}\r\n\r\n{body}",
            body.len()
        )
        .unwrap();
        let mut answer = String::new();
        stream.read_to_string(&mut answer).unwrap();
        let status = answer.split(' ').nth(1).unwrap().parse().unwrap();
        (status, answer.split_once("\r\n\r\n").unwrap().1.to_string())
    }

    fn add(&self, id: &str, vector: [f32; 2]) {
        let (status, body) = self.post("/add", json!({"id": id, "vector": vector}));
        assert_eq!(status, 200, "{body}");
    }
}

impl Drop for Server {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

/// A long vector is not "further away": only the direction counts.
#[test]
fn the_score_is_the_cosine() {
    let server = Server::start();
    server.add("A", [10.0, 0.0]);
    server.add("B", [0.6, 0.8]);
    let (status, body) = server.post("/search", json!({"query": [1, 0], "k": 2}));
    assert_eq!(status, 200);
    let answer: Value = serde_json::from_str(&body).unwrap();
    assert_eq!(answer["results"][0]["id"], "A");
    assert_eq!(answer["results"][0]["score"], 1.0);
    assert_eq!(answer["results"][1]["id"], "B");
    assert!((answer["results"][1]["score"].as_f64().unwrap() - 0.6).abs() < 1e-6);
}

#[test]
fn the_same_id_again_replaces_the_old_vector() {
    let server = Server::start();
    server.add("A", [1.0, 0.0]);
    server.add("B", [0.6, 0.8]);
    server.add("A", [0.0, 1.0]);
    let (_, body) = server.post("/search", json!({"query": [0, 1], "k": 5}));
    let answer: Value = serde_json::from_str(&body).unwrap();
    let ids: Vec<_> = answer["results"].as_array().unwrap().iter().map(|r| r["id"].clone()).collect();
    assert_eq!(ids, ["A", "B"]);
}

#[test]
fn a_deleted_id_is_gone() {
    let server = Server::start();
    server.add("A", [1.0, 0.0]);
    server.add("B", [0.6, 0.8]);
    let (_, body) = server.post("/delete", json!({"ids": ["A", "never there"]}));
    assert_eq!(body, r#"{"deleted":1,"index_size":1}"#);
    let (_, body) = server.post("/search", json!({"query": [1, 0], "k": 5}));
    assert!(!body.contains(r#""A""#), "{body}");
}

#[test]
fn vectors_that_do_not_fit_are_refused() {
    let server = Server::start();
    server.add("A", [1.0, 0.0]);
    assert_eq!(server.post("/add", json!({"id": "B", "vector": [1, 0, 0]})).0, 400);
    assert_eq!(server.post("/add", json!({"id": "B", "vector": [0, 0]})).0, 400);
    assert_eq!(server.post("/search", json!({"query": [1], "k": 1})).0, 400);
}
