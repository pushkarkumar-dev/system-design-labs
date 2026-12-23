//! The page of this lab runs a small copy of the four versions in the browser.
//! `page_cases.txt` says what that copy answered while pages came, changed and went
//! (made by `node tools/labs_check.mjs search-engine --write`). The real engine has to
//! give the same pages, the same points and the same number of bytes.

use search_engine::{v0, v1, v2, v3, Hit};

#[derive(Default)]
struct Engine {
    v0: v0::Index,
    v1: v1::Index,
    v2: v2::Index,
    v3: v3::Index,
}

/// The answer as the page writes it down.
fn show(hits: &[Hit]) -> String {
    hits.iter().map(|hit| format!("{} {:.9}", hit.doc, hit.score)).collect::<Vec<_>>().join(" ")
}

fn numbers(text: &str) -> Vec<u32> {
    text.split_whitespace().map(|word| word.parse().unwrap()).collect()
}

#[test]
fn the_page_and_the_real_engine_give_the_same_answers() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("index");
    let (mut engine, mut version, mut asked) = (Engine::default(), 0, 0);
    for line in include_str!("page_cases.txt").lines().filter(|l| !l.is_empty() && !l.starts_with('#')) {
        let (word, rest) = line.split_once(' ').unwrap_or((line, ""));
        match word {
            "packed" => {
                let (list, bytes) = rest.split_once(" | ").unwrap();
                let list: Vec<_> = numbers(list).chunks(2).map(|e| v1::Entry { doc: e[0], count: e[1] }).collect();
                let real: Vec<u32> = v3::pack(&list).into_iter().map(u32::from).collect();
                assert_eq!(real, numbers(bytes));
            }
            "version" => (engine, version) = (Engine::default(), rest.parse().unwrap()),
            "add" => {
                let (doc, text) = rest.split_once(' ').unwrap();
                let doc = doc.parse().unwrap();
                match version {
                    0 => engine.v0.add(doc, text),
                    1 => engine.v1.add(doc, text),
                    2 => engine.v2.add(doc, text),
                    _ => engine.v3.add(doc, text),
                }
            }
            "remove" => {
                let doc = rest.parse().unwrap();
                match version {
                    0 => engine.v0.remove(doc),
                    1 => engine.v1.remove(doc),
                    2 => engine.v2.remove(doc),
                    _ => engine.v3.remove(doc),
                }
            }
            "restart" => {
                engine.v3.save(&path).unwrap();
                engine.v3 = v3::Index::open(&path).unwrap();
            }
            "ask" => {
                let (query, page) = rest.split_once(" |").unwrap();
                let real = match version {
                    0 => {
                        let found = engine.v0.search(query);
                        let docs = found.docs.iter().map(|doc| format!(" {doc}")).collect::<String>();
                        format!("{}{docs}", found.read)
                    }
                    1 => show(&engine.v1.search(query, 100)),
                    2 => show(&engine.v2.search(query, 100)),
                    _ => show(&engine.v3.search(query, 100)),
                };
                assert_eq!(real, page.trim(), "v{version}, {query:?}");
                asked += 1;
            }
            "bytes" => {
                let real = match version {
                    0 => engine.v0.bytes(),
                    1 => engine.v1.bytes(),
                    2 => engine.v2.bytes(),
                    _ => engine.v3.bytes(),
                };
                assert_eq!(real.to_string(), rest, "v{version}");
            }
            other => panic!("unknown word {other}"),
        }
    }
    assert!(asked > 150, "only {asked} questions");
}
