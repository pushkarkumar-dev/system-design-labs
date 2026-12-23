//! A time series database in four versions. The points are the same for all of
//! them: a time and a value, again and again.
//!
//! - [`v0`]: 16 bytes for every point.
//! - [`v1`]: the time as "how much did the step change". On time costs 1 bit.
//! - [`v2`]: also the value as "which bits changed" (both from the Gorilla paper).
//! - [`v3`]: points in packed pieces, and a summary for every minute and hour, so
//!   that old points can be deleted.
//!
//! v0, v1 and v2 are the same two functions: `pack` turns points into bytes,
//! `unpack` turns the bytes into exactly the same points again.

pub mod bits;
pub mod v0;
pub mod v1;
pub mod v2;
pub mod v3;

/// One measurement.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Point {
    /// Milliseconds since 1970.
    pub time: i64,
    pub value: f64,
}
