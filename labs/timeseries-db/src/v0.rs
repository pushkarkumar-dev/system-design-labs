//! v0: 16 bytes for every point, 8 for the time and 8 for the value.
//!
//! What is bad: the time is nearly always "10 seconds later", and it is written
//! down in full again and again.

use crate::Point;

pub fn pack(points: &[Point]) -> Vec<u8> {
    let mut bytes = Vec::new();
    for point in points {
        bytes.extend(point.time.to_le_bytes());
        bytes.extend(point.value.to_le_bytes());
    }
    bytes
}

pub fn unpack(bytes: &[u8]) -> Vec<Point> {
    let mut points = Vec::new();
    for both in bytes.chunks_exact(16) {
        let (time, value) = both.split_at(8);
        points.push(Point {
            time: i64::from_le_bytes(time.try_into().unwrap()),
            value: f64::from_le_bytes(value.try_into().unwrap()),
        });
    }
    points
}
