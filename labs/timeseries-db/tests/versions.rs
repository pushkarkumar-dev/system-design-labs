//! v0, v1 and v2 pack the same points. All of them have to give back exactly the
//! same points, and each one needs less space than the one before.

use timeseries_db::{v0, v1, v2, Point};

type Pack = fn(&[Point]) -> Vec<u8>;
type Unpack = fn(&[u8]) -> Vec<Point>;
const VERSIONS: [(&str, Pack, Unpack); 3] =
    [("v0", v0::pack, v0::unpack), ("v1", v1::pack, v1::unpack), ("v2", v2::pack, v2::unpack)];

const START: i64 = 1_700_000_000_000;

/// One point every 10 seconds, with the value from the function.
fn series(count: i64, value: fn(i64) -> f64) -> Vec<Point> {
    (0..count).map(|i| Point { time: START + i * 10_000, value: value(i) }).collect()
}

fn comes_back(points: &[Point]) {
    for (name, pack, unpack) in VERSIONS {
        let back = unpack(&pack(points));
        assert_eq!(back.len(), points.len(), "{name}");
        for (point, back) in points.iter().zip(&back) {
            assert_eq!((point.time, point.value.to_bits()), (back.time, back.value.to_bits()), "{name}");
        }
    }
}

fn sizes(points: &[Point]) -> [usize; 3] {
    VERSIONS.map(|(_, pack, _)| pack(points).len())
}

#[test]
fn regular_points_come_back() {
    comes_back(&series(128, |i| 42.0 + i as f64 * 0.1));
    comes_back(&series(1, |_| 3.14));
    comes_back(&[]);
}

/// The old version gave 108 of 128 wrong times here, and no error.
#[test]
fn a_missed_point_shifts_nothing() {
    let mut points = series(129, |i| i as f64);
    points.remove(20);
    comes_back(&points);
}

/// The same with a point that is 64 milliseconds late.
#[test]
fn a_late_point_shifts_nothing() {
    let mut points = series(128, |i| i as f64);
    points[20].time += 64;
    comes_back(&points);
}

#[test]
fn a_long_pause_comes_back() {
    let mut points = series(10, |i| i as f64);
    for (i, pause) in [1_000, 100_000, 30 * 86_400_000, 40_000 * 86_400_000].into_iter().enumerate() {
        points.push(Point { time: points.last().unwrap().time + pause, value: i as f64 });
    }
    comes_back(&points);
}

/// The old version gave 123 of 128 wrong values here: all 64 bits are different.
#[test]
fn values_with_changing_sign_come_back() {
    comes_back(&series(128, |i| if i % 2 == 0 { 0.1 } else { -0.3 }));
}

/// The old version gave 85 of 128 wrong values here: only the last bits are different.
#[test]
fn values_that_are_nearly_the_same_come_back() {
    comes_back(&series(128, |i| f64::from_bits(0.1f64.to_bits() + i as u64 * 3)));
}

#[test]
fn special_values_come_back() {
    let special = [0.0, -0.0, f64::NAN, f64::INFINITY, f64::NEG_INFINITY, f64::MIN_POSITIVE, 5e-324, f64::MAX];
    let points: Vec<Point> = special.iter().map(|&value| Point { time: 0, value }).collect();
    comes_back(&points);
}

#[test]
fn every_version_needs_less_space() {
    assert_eq!(sizes(&series(120, |_| 0.45)), [1920, 994, 57]);
}

/// The kind of value decides how much v2 saves.
#[test]
fn whole_numbers_need_less_space_than_decimals() {
    let whole = sizes(&series(120, |i| (45 + i * 7 % 10) as f64))[2];
    let decimals = sizes(&series(120, |i| (45 + i * 7 % 10) as f64 / 100.0))[2];
    assert!(whole * 2 < decimals, "{whole} and {decimals}");
}
