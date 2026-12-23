//! The server, from the outside: documents are found, and after a kill and a
//! restart everything up to the last commit is there again.

use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::Path;
use std::process::{Child, Command};
use std::thread;
use std::time::Duration;

use serde_json::{json, Value};

struct Server {
    child: Child,
    port: u16,
}

impl Server {
    fn start(path: &Path) -> Self {
        let port = TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
        let child = Command::new(env!("CARGO_BIN_EXE_search-server"))
            .arg("--path")
            .arg(path)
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

    /// Kills the server without a warning. It gets no chance to write anything.
    fn kill(self) {
        drop(self);
    }

    fn request(&self, method: &str, path: &str, body: &str) -> Value {
        let mut stream = TcpStream::connect(("127.0.0.1", self.port)).unwrap();
        write!(
            stream,
            "{method} {path} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\
             Content-Type: application/json\r\nContent-Length: {}\r\n\r\n{body}",
            body.len()
        )
        .unwrap();
        let mut answer = String::new();
        stream.read_to_string(&mut answer).unwrap();
        assert!(answer.starts_with("HTTP/1.1 200"), "{answer}");
        serde_json::from_str(answer.split_once("\r\n\r\n").unwrap().1).unwrap()
    }

    fn add(&self, doc: u32, text: &str) {
        self.request("POST", "/index", &json!({"doc_id": doc, "text": text}).to_string());
    }

    fn search(&self, query: &str) -> Vec<u64> {
        let answer = self.request("GET", &format!("/search?q={query}"), "");
        answer["results"].as_array().unwrap().iter().map(|r| r["doc_id"].as_u64().unwrap()).collect()
    }
}

impl Drop for Server {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

#[test]
fn what_was_committed_survives_a_kill() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("index");

    let server = Server::start(&path);
    server.add(1, "red apple");
    server.add(2, "red pear");
    assert_eq!(server.search("red"), [1, 2]);
    assert_eq!(server.request("POST", "/commit", "")["documents"], 2);
    server.add(3, "red cherry");
    assert_eq!(server.search("red+cherry"), [3]);
    server.kill();

    let server = Server::start(&path);
    assert_eq!(server.search("red"), [1, 2]);
    assert!(server.search("cherry").is_empty());
}

#[test]
fn a_changed_or_deleted_document_is_not_found_by_its_old_words() {
    let dir = tempfile::tempdir().unwrap();
    let server = Server::start(&dir.path().join("index"));
    server.add(1, "red apple");
    server.add(2, "red pear");
    server.add(1, "green apple");
    assert_eq!(server.search("red"), [2]);
    server.request("DELETE", "/doc?id=2", "");
    assert!(server.search("red").is_empty());
    assert_eq!(server.request("GET", "/health", ""), json!({"status": "ok", "documents": 1, "words": 2}));
}
