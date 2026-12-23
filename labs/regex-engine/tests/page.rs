//! The page of this lab runs a small copy of the three engines in the browser.
//! `page_cases.txt` holds searches and what that copy said (made by
//! `node tools/labs_check.mjs regex-engine --write`). The real engines have to
//! say the same: the same answer, the same number of looks, and in v2 the same
//! number of cards and steps.

use regex_engine::{v0, v1, v2, Engine, GaveUp};

fn said(answer: Result<bool, GaveUp>) -> &'static str {
    match answer {
        Ok(true) => "yes",
        Ok(false) => "no",
        Err(_) => "gaveup",
    }
}

fn check(words: &[&str]) {
    let [pattern, text, looks, steps, in_v0, in_v1, in_v2, again] = words else {
        panic!("{words:?}");
    };

    let mut engine = v0::Engine::new(pattern).unwrap();
    engine.max_looks = looks.parse().unwrap();
    let answer = said(engine.is_match(text));
    assert_eq!(format!("{answer} {}", engine.looks()), *in_v0, "v0: {pattern} in {text}");

    let mut engine = v1::Engine::new(pattern).unwrap();
    let answer = said(engine.is_match(text));
    assert_eq!(format!("{answer} {}", engine.looks()), *in_v1, "v1: {pattern} in {text}");

    let mut engine = v2::Engine::new(pattern).unwrap();
    engine.max_steps = steps.parse().unwrap();
    for expected in [in_v2, again] {
        let answer = said(engine.is_match(text));
        let found = format!(
            "{answer} {} {} {}",
            engine.looks(),
            engine.lists(),
            engine.steps()
        );
        assert_eq!(found, **expected, "v2: {pattern} in {text}");
    }
}

#[test]
fn the_engines_do_what_the_page_shows() {
    let mut searches = 0;
    for line in include_str!("page_cases.txt").lines() {
        let words: Vec<&str> = line.split('\t').collect();
        match words[0] {
            "search" => {
                check(&words[1..]);
                searches += 1;
            }
            "bad" => assert!(v1::Engine::new(words[1]).is_err(), "{}", words[1]),
            "accepted" => panic!("the page accepts {}", words[1]),
            _ => {}
        }
    }
    assert!(searches > 900, "only {searches} searches");
}
