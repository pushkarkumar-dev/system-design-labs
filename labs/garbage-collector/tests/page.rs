//! The page of this lab runs a copy of the three collectors in the browser.
//! `page_cases.txt` holds random programs, and what that copy did with them
//! (made by `node tools/labs_check.mjs garbage-collector --write`). The real
//! collectors run the same programs here. They have to use the same slots,
//! take the same number of looks and leave the same objects.

use garbage_collector::{v0, v1, v2, Memory};

enum Heap {
    V0(v0::Heap),
    V1(v1::Heap),
    V2(v2::Heap),
}

impl Heap {
    fn memory(&mut self) -> &mut dyn Memory {
        match self {
            Heap::V0(heap) => heap,
            Heap::V1(heap) => heap,
            Heap::V2(heap) => heap,
        }
    }

    fn collect(&mut self, words: &[&str]) {
        match (self, words) {
            (Heap::V0(heap), ["all"]) => heap.collect(),
            (Heap::V1(heap), ["small"]) => heap.collect_young(),
            (Heap::V1(heap), ["full"]) => heap.collect_all(),
            (Heap::V2(heap), ["step", n]) => {
                heap.step(number(n));
            }
            _ => panic!("this version has no {words:?}"),
        }
    }
}

fn number(word: &str) -> usize {
    word.parse().unwrap()
}

#[test]
fn the_page_and_the_real_collectors_do_the_same() {
    let mut heap = Heap::V0(v0::Heap::new());
    let (mut name, mut slots, mut cases, mut stops) = ("", 0, 0, 0);
    for line in include_str!("page_cases.txt").lines() {
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let words: Vec<&str> = line.split(' ').collect();
        match words[..] {
            ["case", version, _] => {
                heap = match version {
                    "v0" => Heap::V0(v0::Heap::new()),
                    "v1" => Heap::V1(v1::Heap::new()),
                    _ => Heap::V2(v2::Heap::new()),
                };
                (name, slots, cases) = (line, 0, cases + 1);
            }
            ["alloc", h] => {
                assert_eq!(heap.memory().alloc("x"), number(h), "{name}: another slot");
                slots = slots.max(number(h) + 1);
            }
            ["root", h] => heap.memory().add_root(number(h)),
            ["drop", h] => heap.memory().remove_root(number(h)),
            ["link", a, b] => heap.memory().link(number(a), number(b)),
            ["unlink", a, b] => heap.memory().unlink(number(a), number(b)),
            _ => {
                let took = words.iter().position(|&w| w == "took").unwrap();
                heap.collect(&words[..took]);
                let memory = heap.memory();
                let looks = memory.pauses().last().copied();
                assert_eq!(looks, Some(number(words[took + 1])), "{name}: looks, {line}");
                let left: Vec<usize> = (0..slots).filter(|&h| memory.name(h).is_some()).collect();
                let page: Vec<usize> = words[took + 3..].iter().map(|w| number(w)).collect();
                assert_eq!(left, page, "{name}: what is left, {line}");
                stops += 1;
            }
        }
    }
    assert!(cases == 24 && stops > 300, "only {cases} programs with {stops} stops");
}
