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
        let child = Command::new(env!("CARGO_BIN_EXE_graph-server"))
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

    fn ok(&self, method: &str, path: &str, body: &str) -> String {
        let (status, answer) = self.call(method, path, body);
        assert_eq!(status, 200, "{answer}");
        answer
    }
}

impl Drop for Server {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

#[test]
fn a_small_graph_from_start_to_end() {
    let server = Server::start();
    for (id, name) in ["Oslo", "Berlin", "Rome"].iter().enumerate() {
        let city = format!(r#"{{"labels":["City"],"properties":{{"name":"{name}"}}}}"#);
        assert_eq!(server.ok("POST", "/nodes", &city), format!(r#"{{"id":{id}}}"#));
    }
    for (from, to, km) in [(0, 2, 10), (0, 1, 1), (1, 2, 1)] {
        let road = format!(r#"{{"from":{from},"to":{to},"type":"ROAD","properties":{{"km":{km}}}}}"#);
        server.ok("POST", "/edges", &road);
    }
    assert_eq!(server.ok("POST", "/indexes", r#"{"label":"City","property":"name"}"#), r#"{"ok":true}"#);
    assert_eq!(server.ok("GET", "/health", ""), r#"{"status":"ok","nodes":3,"edges":3}"#);

    let question = r#"{"query":"MATCH (a:City {name: $name})-[:ROAD]->(b) RETURN b.name, b.size","parameters":{"name":"Oslo"}}"#;
    assert_eq!(
        server.ok("POST", "/query", question),
        r#"{"columns":["b.name","b.size"],"rows":[["Rome",null],["Berlin",null]],"looked":{"nodes":1,"edges":2}}"#
    );
    assert_eq!(
        server.ok("GET", "/cheapest?from=0&to=2&type=ROAD&cost=km", ""),
        r#"{"way":{"cost":2.0,"nodes":[0,1,2],"edges":[1,2]},"looked":{"nodes":2,"edges":3}}"#
    );
    assert_eq!(server.ok("DELETE", "/edges/1", ""), r#"{"deleted":true}"#);
    assert!(server.ok("GET", "/cheapest?from=0&to=2&type=ROAD&cost=km", "").contains(r#""cost":10.0"#));
    assert!(server.ok("GET", "/cheapest?from=2&to=0&type=ROAD", "").starts_with(r#"{"way":null"#));
}

#[test]
fn a_mistake_is_an_answer_and_not_a_crash() {
    let server = Server::start();
    let question = r#"{"query":"MATCH (a RETURN a"}"#;
    assert_eq!(server.call("POST", "/query", question), (400, "expected ) but got RETURN".into()));
    let edge = r#"{"from":0,"to":1,"type":"ROAD"}"#;
    assert_eq!(server.call("POST", "/edges", edge), (400, "there is no node 0".into()));
    assert_eq!(server.call("GET", "/cheapest?from=0&to=0&type=ROAD", "").0, 400);
    assert_eq!(server.ok("DELETE", "/edges/7", ""), r#"{"deleted":false}"#);
}
