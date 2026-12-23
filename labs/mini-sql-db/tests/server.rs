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
        let child = Command::new(env!("CARGO_BIN_EXE_sql-server"))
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
    fn query(&self, sql: &str) -> (u16, String) {
        let mut stream = TcpStream::connect(("127.0.0.1", self.port)).unwrap();
        write!(
            stream,
            "POST /query HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{sql}",
            sql.len()
        )
        .unwrap();
        let mut answer = String::new();
        stream.read_to_string(&mut answer).unwrap();
        let status = answer.split(' ').nth(1).unwrap().parse().unwrap();
        (status, answer.split_once("\r\n\r\n").unwrap().1.to_string())
    }
}

impl Drop for Server {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

#[test]
fn rows_come_back_as_json() {
    let server = Server::start();
    assert_eq!(server.query("CREATE TABLE t (id INT, name TEXT, ok BOOL)").0, 200);
    server.query("INSERT INTO t VALUES (1, 'it''s', true), (2, NULL, false)");
    let (status, body) = server.query("SELECT * FROM t WHERE id < 3");
    assert_eq!(status, 200);
    assert_eq!(
        body,
        r#"{"columns":["id","name","ok"],"rows":[[1,"it's",true],[2,null,false]],"message":"2 rows","#.to_owned()
            + r#""steps":[{"name":"Limit","rows":2},{"name":"Filter","rows":2},{"name":"Scan t","rows":2}],"read":2}"#
    );
}

#[test]
fn a_mistake_is_an_answer_and_not_a_crash() {
    let server = Server::start();
    assert_eq!(server.query("SELECT * FROM nowhere"), (400, "there is no table nowhere".into()));
    assert_eq!(server.query("SELEC 1").0, 400);
    assert_eq!(server.query("CREATE TABLE t (id INT)").0, 200);
}

#[test]
fn a_transaction_ends_with_its_request() {
    let server = Server::start();
    server.query("CREATE TABLE t (id INT)");
    assert_eq!(server.query("BEGIN; INSERT INTO t VALUES (1)").0, 400);
    assert!(server.query("SELECT * FROM t").1.contains(r#""rows":[]"#));
    assert_eq!(server.query("BEGIN; INSERT INTO t VALUES (1); COMMIT").0, 200);
    assert!(server.query("SELECT * FROM t").1.contains(r#""rows":[[1]]"#));
}
