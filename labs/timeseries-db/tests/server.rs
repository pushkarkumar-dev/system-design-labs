//! The server, from the outside.

use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::process::{Child, Command};
use std::thread;
use std::time::Duration;

struct Server {
    child: Child,
    port: u16,
}

impl Server {
    fn start() -> Self {
        let port = TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
        let child = Command::new(env!("CARGO_BIN_EXE_tsdb-server"))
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

    /// Status and body of the answer.
    fn call(&self, method: &str, path: &str, body: &str) -> (u16, String) {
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
        let status = answer.split(' ').nth(1).unwrap().parse().unwrap();
        (status, answer.split_once("\r\n\r\n").unwrap().1.to_string())
    }

    fn get(&self, path: &str) -> String {
        let (status, body) = self.call("GET", path, "");
        assert_eq!(status, 200, "{body}");
        body
    }
}

impl Drop for Server {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

#[test]
fn points_come_back_and_so_do_their_bars() {
    let server = Server::start();
    let points = r#"[{"metric":"cpu","timestamp":60000,"value":1.0},
        {"metric":"cpu","timestamp":70000,"value":3.0},
        {"metric":"cpu","timestamp":65000,"value":9.0},
        {"metric":"jvm_memory_used{area=heap}","timestamp":60000,"value":5.0}]"#;
    assert_eq!(server.call("POST", "/insert", points), (200, r#"{"inserted":3,"late":1}"#.into()));
    assert_eq!(server.get("/metrics"), r#"["cpu","jvm_memory_used{area=heap}"]"#);
    assert_eq!(server.get("/health"), r#"{"status":"ok","metrics":2}"#);
    assert_eq!(
        server.get("/query?metric=cpu&start=0&end=100000"),
        r#"[{"timestamp":60000,"value":1.0},{"timestamp":70000,"value":3.0}]"#
    );
    assert_eq!(server.get("/query?metric=jvm_memory_used%7Barea%3Dheap%7D&start=0&end=60000").len(), 33);
    assert_eq!(
        server.get("/chart?metric=cpu&start=0&end=100000&step=60000"),
        r#"{"bars":[{"timestamp":60000,"count":2,"average":2.0,"min":1.0,"max":3.0}],"read":1}"#
    );
}

#[test]
fn a_request_that_makes_no_sense_is_refused() {
    let server = Server::start();
    assert_eq!(server.call("POST", "/insert", r#"[{"metric":"cpu","value":1.0}]"#).0, 422);
    for time in ["1700000000000000", "-1"] {
        let point = format!(r#"[{{"metric":"cpu","timestamp":{time},"value":1.0}}]"#);
        assert_eq!(server.call("POST", "/insert", &point).0, 400);
    }
    assert_eq!(server.call("GET", "/query?metric=cpu", "").0, 400);
    let whole = format!("/chart?metric=cpu&start={}&end={}&step=0", i64::MIN, i64::MAX);
    assert_eq!(server.get(&whole), r#"{"bars":[],"read":0}"#);
    assert_eq!(server.get("/query?metric=nothing&start=0&end=1"), "[]");
}
