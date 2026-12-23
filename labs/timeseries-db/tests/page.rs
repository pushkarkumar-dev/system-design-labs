//! The page of this lab runs a small copy of the database in the browser.
//! `page_cases.txt` holds points, the bytes that copy packs them into and the
//! answers of its store (made by `node tools/labs_check.mjs timeseries-db --write`).
//! The real code has to give the same bytes and the same answers.

use timeseries_db::v3::Store;
use timeseries_db::{v0, v1, v2, Point};

fn number(word: &str) -> f64 {
    f64::from_bits(u64::from_str_radix(word, 16).unwrap())
}

#[test]
fn the_page_packs_and_answers_like_the_code() {
    let (mut name, mut points, mut store) = (String::new(), Vec::new(), Store::default());
    let mut bars = Vec::new().into_iter();
    let (mut packed, mut answered) = (0, 0);
    for line in include_str!("page_cases.txt").lines().filter(|l| !l.is_empty() && !l.starts_with('#')) {
        let words: Vec<&str> = line.split(' ').collect();
        match words[0] {
            "case" => {
                assert!(bars.next().is_none(), "{name}: more bars than on the page");
                (name, points, store) = (line.to_string(), Vec::new(), Store::default());
            }
            "point" => points.push(Point { time: words[1].parse().unwrap(), value: number(words[2]) }),
            "bytes" => {
                let pack = match name.chars().last() {
                    Some('0') => v0::pack(&points),
                    Some('1') => v1::pack(&points),
                    _ => v2::pack(&points),
                };
                let hex: String = pack.iter().map(|byte| format!("{byte:02x}")).collect();
                assert_eq!(hex, words[1], "{name}");
                packed += 1;
            }
            "expire" => {
                for &point in &points {
                    store.insert("cpu", point).unwrap();
                }
                if words[1] != "0" {
                    store.expire(words[1].parse().unwrap());
                }
            }
            "size" => {
                let size = store.size("cpu");
                let real = [size.packed, size.fresh, size.minutes, size.hours];
                assert_eq!(real.map(|n| n.to_string()), [words[1], words[2], words[3], words[4]], "{name}");
            }
            "chart" => {
                assert!(bars.next().is_none(), "{name}: more bars than on the page");
                let from = points[0].time;
                let to = from + points.len() as i64 * 10_000;
                let (found, read) = store.chart("cpu", from, to, words[1].parse().unwrap());
                assert_eq!(read.to_string(), words[2], "{name}: {line}");
                bars = found.into_iter();
                answered += 1;
            }
            "bar" => {
                let bar = bars.next().unwrap_or_else(|| panic!("{name}: a bar is missing"));
                assert_eq!(bar.time.to_string(), words[1], "{name}");
                assert_eq!(bar.summary.count.to_string(), words[2], "{name}");
                assert_eq!(bar.summary.sum, number(words[3]), "{name}");
                assert_eq!((bar.summary.min, bar.summary.max), (number(words[4]), number(words[5])), "{name}");
            }
            other => panic!("unknown word {other}"),
        }
    }
    assert_eq!((packed, answered), (12, 20));
}
