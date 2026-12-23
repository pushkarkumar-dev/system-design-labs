//! # v1 — The cache behind the network
//!
//! The map of v0 in a server of its own. Every program on every machine can ask
//! it, in the language of Redis (`resp`).
//!
//! The network does not know where a command ends. It delivers bytes in pieces,
//! and a piece can hold half a command, or ten. So the server keeps what it has
//! got, and runs a command as soon as it is complete.
//!
//! There is one lock for the whole cache, so one command runs at a time. Redis
//! does the same: a single thread runs all commands.
//!
//! The problem: everybody writes, and nobody cleans up. The map grows until the
//! memory is full.

use std::io;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};

use crate::command::run;
use crate::{now, resp, Store};

/// One cache for all connections. v2 and v3 run behind the same server.
pub type Shared = Arc<Mutex<Box<dyn Store>>>;

pub fn share(store: impl Store + 'static) -> Shared {
    Arc::new(Mutex::new(Box::new(store)))
}

/// Answers clients until the program ends.
pub async fn serve(listener: TcpListener, store: Shared) {
    loop {
        match listener.accept().await {
            Ok((socket, _)) => {
                tokio::spawn(talk(socket, store.clone()));
            }
            Err(e) => {
                // Too many open connections, for example. Some of them will end.
                tracing::warn!("{e}");
                tokio::time::sleep(Duration::from_millis(100)).await;
            }
        }
    }
}

/// One client, from its first byte to its last.
async fn talk(mut socket: TcpStream, store: Shared) -> io::Result<()> {
    let mut waiting = Vec::new();
    let mut piece = [0; 4096];
    loop {
        let n = socket.read(&mut piece).await?;
        if n == 0 {
            return Ok(()); // the client is gone
        }
        waiting.extend(&piece[..n]);
        let (answers, broken) = answer_all(&mut waiting, &store);
        socket.write_all(&answers).await?;
        if broken {
            return Ok(());
        }
    }
}

/// Runs every command that is complete. The rest stays in `waiting`.
fn answer_all(waiting: &mut Vec<u8>, store: &Shared) -> (Vec<u8>, bool) {
    let mut answers = Vec::new();
    loop {
        match resp::parse(waiting) {
            Ok(Some((command, len))) => {
                waiting.drain(..len);
                let mut store = store.lock().unwrap();
                answers.extend(run(&command, &mut **store, now()));
            }
            Ok(None) => return (answers, false),
            Err(message) => {
                // Nobody knows where the next command starts. Going on would run
                // the inside of a value as a command.
                answers.extend(resp::error(&format!("Protocol error: {message}")));
                return (answers, true);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::v0::Cache;

    fn text(bytes: &[u8]) -> String {
        String::from_utf8_lossy(bytes).replace("\r\n", " ")
    }

    #[test]
    fn it_does_not_matter_where_the_network_cuts() {
        let commands = [
            resp::encode(&[b"SET", b"a", b"1\r\n2"]),
            resp::encode(&[b"GET", b"a"]),
            b"PING\r\n".to_vec(),
        ]
        .concat();
        for size in 1..=commands.len() {
            let store = share(Cache::default());
            let mut waiting = Vec::new();
            let mut answers = Vec::new();
            for piece in commands.chunks(size) {
                waiting.extend(piece);
                let (more, broken) = answer_all(&mut waiting, &store);
                assert!(!broken);
                answers.extend(more);
            }
            assert_eq!(text(&answers), "+OK $4 1 2 +PONG ", "pieces of {size} bytes");
            assert!(waiting.is_empty());
        }
    }

    #[test]
    fn what_came_before_a_broken_command_is_answered() {
        let store = share(Cache::default());
        let mut waiting = b"PING\r\n*2\r\n$3\r\nGET\r\nno sign\r\nDEL a\r\n".to_vec();
        let (answers, broken) = answer_all(&mut waiting, &store);
        assert_eq!(text(&answers), "+PONG -ERR Protocol error: expected '$' ");
        assert!(broken, "and the server hangs up");
    }
}
