//! How many bytes a point takes, and what is left of a week.
//!
//! cargo run --release --example demo

use timeseries_db::v3::{Store, DAY, HOUR, MINUTE};
use timeseries_db::{v0, v1, v2, Point};

const START: i64 = 1_699_999_200_000;

fn main() {
    println!("120 points, one every 10 seconds: bytes per point");
    println!("{:>34} {:>7} {:>7}", "v0", "v1", "v2");
    let shapes: [(&str, fn(i64) -> f64); 4] = [
        ("always 0.45", |_| 0.45),
        ("whole numbers, 45 to 54", |i| (45 + i * 7 % 10) as f64),
        ("two decimals, 0.45 to 0.54", |i| (45 + i * 7 % 10) as f64 / 100.0),
        ("a sine curve", |i| (i as f64 / 10.0).sin()),
    ];
    for (name, value) in shapes {
        show(name, &points(120, value));
    }
    let mut missed = points(121, |_| 0.45);
    missed.remove(60);
    show("always 0.45, one missed", &missed);

    let mut store = Store::default();
    for point in points(7 * DAY / 10_000, |i| (45 + i * 7 % 10) as f64) {
        store.insert("cpu", point).unwrap();
    }
    let end = START + 7 * DAY;
    println!("\na week of points, as a chart with one bar per hour or minute:");
    for (name, step) in [("hour", HOUR), ("minute", MINUTE), ("10 seconds", 10_000)] {
        let (bars, read) = store.chart("cpu", START, end - 1, step);
        println!("  one bar per {name:10}  {:>6} bars, {read:>6} read", bars.len());
    }
    println!("\nwhat a week takes, in KB:   points  minutes  hours");
    for (name, now) in [("all of it", START), ("points older than a day gone", end)] {
        store.expire(now);
        let size = store.size("cpu");
        let points = size.packed + size.fresh;
        println!("  {name:28} {:>5} {:>8} {:>6}", points / 1000, size.minutes / 1000, size.hours / 1000);
    }
}

fn points(count: i64, value: fn(i64) -> f64) -> Vec<Point> {
    (0..count).map(|i| Point { time: START + i * 10_000, value: value(i) }).collect()
}

fn show(name: &str, points: &[Point]) {
    let size = [v0::pack, v1::pack, v2::pack].map(|pack| pack(points).len() as f64 / points.len() as f64);
    println!("  {name:26} {:>7.2} {:>7.2} {:>7.2}", size[0], size[1], size[2]);
}
