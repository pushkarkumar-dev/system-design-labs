//! v3: summaries, so that old points can go.
//!
//! Nobody looks at single points of last month. For every minute and every hour
//! the store keeps four numbers: how many points, their sum, the lowest and the
//! highest. From these a chart of any size can be made, without the points.
//!
//! Points are deleted after a day, minutes after a week, hours after 90 days.
//!
//! The points themselves are packed as in v2, in pieces of 120. A new point has to be
//! newer than the last one: a late one is refused. Everything is in memory.

use std::collections::BTreeMap;

use crate::{v2, Point};

pub const MINUTE: i64 = 60_000;
pub const HOUR: i64 = 60 * MINUTE;
pub const DAY: i64 = 24 * HOUR;

/// Points in one piece.
const PIECE: usize = 120;

/// What is left of many points.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Summary {
    pub count: u64,
    pub sum: f64,
    pub min: f64,
    pub max: f64,
}

impl Summary {
    pub fn of(value: f64) -> Self {
        Self { count: 1, sum: value, min: value, max: value }
    }

    pub fn add(&mut self, other: Summary) {
        self.count += other.count;
        self.sum += other.sum;
        self.min = self.min.min(other.min);
        self.max = self.max.max(other.max);
    }

    pub fn average(&self) -> f64 {
        self.sum / self.count as f64
    }
}

#[derive(Debug, Default)]
pub struct Store {
    /// name → everything about this series
    series: BTreeMap<String, Series>,
}

#[derive(Debug, Default)]
struct Series {
    pieces: Vec<Piece>,
    /// The newest points. They are packed when there are enough of them.
    fresh: Vec<Point>,
    minutes: Summaries,
    hours: Summaries,
    last: Option<i64>,
}

/// start of the minute or hour → its summary
type Summaries = BTreeMap<i64, Summary>;

#[derive(Debug)]
struct Piece {
    first: i64,
    last: i64,
    bytes: Vec<u8>,
}

/// The time is not after the last point of the series.
#[derive(Debug, PartialEq)]
pub struct TooLate;

/// One bar of a chart: it starts at `time`.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Bar {
    pub time: i64,
    pub summary: Summary,
}

impl Store {
    pub fn insert(&mut self, name: &str, point: Point) -> Result<(), TooLate> {
        let series = self.series.entry(name.to_string()).or_default();
        if series.last.is_some_and(|last| point.time <= last) {
            return Err(TooLate);
        }
        series.last = Some(point.time);
        series.fresh.push(point);
        if series.fresh.len() == PIECE {
            series.pack();
        }
        let one = Summary::of(point.value);
        let minute = start(point.time, MINUTE);
        let hour = start(point.time, HOUR);
        add_to(&mut series.minutes, minute, one);
        add_to(&mut series.hours, hour, one);
        Ok(())
    }

    /// The points from `from` up to and including `to`.
    pub fn points(&self, name: &str, from: i64, to: i64) -> Vec<Point> {
        let Some(series) = self.series.get(name) else { return Vec::new() };
        let mut points = Vec::new();
        for piece in &series.pieces {
            // A piece that lies outside is not unpacked.
            if piece.last >= from && piece.first <= to {
                points.extend(v2::unpack(&piece.bytes));
            }
        }
        points.extend(&series.fresh);
        points.retain(|point| (from..=to).contains(&point.time));
        points
    }

    /// One bar for every `step` milliseconds in which there was a point. It is made
    /// from hours or minutes when they fit into a step. Also returns how many
    /// points or summaries were read for it.
    pub fn chart(&self, name: &str, from: i64, to: i64, step: i64) -> (Vec<Bar>, usize) {
        let Some(series) = self.series.get(name) else { return (Vec::new(), 0) };
        let step = step.max(1);
        let from = start(from, step);
        if to < from {
            return (Vec::new(), 0);
        }
        let parts = if step % HOUR == 0 {
            between(&series.hours, from, to)
        } else if step % MINUTE == 0 {
            between(&series.minutes, from, to)
        } else {
            one_by_one(&self.points(name, from, to))
        };
        let read = parts.len();
        let mut bars = Summaries::new();
        for (time, part) in parts {
            let bar = start(time, step);
            add_to(&mut bars, bar, part);
        }
        let bars = bars.into_iter().map(|(time, summary)| Bar { time, summary });
        (bars.collect(), read)
    }

    /// Deletes what is old enough at the time `now`.
    pub fn expire(&mut self, now: i64) {
        let day_ago = now - DAY;
        let week_ago = now - 7 * DAY;
        let quarter_ago = now - 90 * DAY;
        for series in self.series.values_mut() {
            series.pieces.retain(|p| p.last >= day_ago);
            series.fresh.retain(|p| p.time >= day_ago);
            series.minutes.retain(|&t, _| t >= week_ago);
            series.hours.retain(|&t, _| t >= quarter_ago);
        }
        self.series.retain(|_, series| !series.hours.is_empty());
    }

    pub fn names(&self) -> Vec<String> {
        self.series.keys().cloned().collect()
    }

    pub fn size(&self, name: &str) -> Size {
        let Some(series) = self.series.get(name) else { return Size::default() };
        Size {
            packed: series.pieces.iter().map(|piece| piece.bytes.len()).sum(),
            fresh: series.fresh.len() * 16,
            minutes: series.minutes.len() * SUMMARY,
            hours: series.hours.len() * SUMMARY,
        }
    }
}

/// Bytes of a summary: the start and four numbers of 8 bytes.
const SUMMARY: usize = 40;

/// How many bytes a series takes.
#[derive(Debug, Default, Clone, Copy, PartialEq)]
pub struct Size {
    pub packed: usize,
    pub fresh: usize,
    pub minutes: usize,
    pub hours: usize,
}

impl Series {
    fn pack(&mut self) {
        let (first, last) = (self.fresh[0].time, self.fresh[PIECE - 1].time);
        self.pieces.push(Piece { first, last, bytes: v2::pack(&self.fresh) });
        self.fresh.clear();
    }
}

fn add_to(summaries: &mut Summaries, time: i64, part: Summary) {
    summaries.entry(time).and_modify(|summary| summary.add(part)).or_insert(part);
}

fn between(summaries: &Summaries, from: i64, to: i64) -> Vec<(i64, Summary)> {
    summaries.range(from..=to).map(|(&time, &summary)| (time, summary)).collect()
}

/// Every point as a summary of its own.
fn one_by_one(points: &[Point]) -> Vec<(i64, Summary)> {
    points.iter().map(|point| (point.time, Summary::of(point.value))).collect()
}

/// The start of the minute, hour or other step that the time is in.
fn start(time: i64, step: i64) -> i64 {
    time - time.rem_euclid(step)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The start of an hour.
    const T: i64 = 472_222 * HOUR;

    fn store(points: impl IntoIterator<Item = (i64, f64)>) -> Store {
        let mut store = Store::default();
        for (time, value) in points {
            store.insert("cpu", Point { time, value }).unwrap();
        }
        store
    }

    /// One point every 10 seconds, with the values 0 to 9 in turn.
    fn every_10_seconds(length: i64) -> Store {
        store((0..length / 10_000).map(|i| (T + i * 10_000, (i % 10) as f64)))
    }

    #[test]
    fn points_are_found_by_time() {
        let store = store([(T, 0.45), (T + 1000, 0.67), (T + 2000, 0.89)]);
        let found = store.points("cpu", T, T + 1000);
        assert_eq!(found, [Point { time: T, value: 0.45 }, Point { time: T + 1000, value: 0.67 }]);
        assert!(store.points("memory", T, T + 1000).is_empty());
    }

    #[test]
    fn packed_and_fresh_points_are_found_together() {
        let store = every_10_seconds(HOUR);
        let found = store.points("cpu", T + 10 * MINUTE, T + HOUR);
        assert_eq!(found.len(), 300);
        assert!(found.windows(2).all(|two| two[1].time == two[0].time + 10_000));
    }

    /// The old version guessed the end of a piece from its first step.
    #[test]
    fn points_after_a_pause_are_found() {
        let before = (0..60).map(|i| (T + i * 1000, 1.0));
        let after = (0..60).map(|i| (T + HOUR + i * 1000, 2.0));
        let store = store(before.chain(after));
        assert_eq!(store.series["cpu"].pieces.len(), 1);
        assert_eq!(store.points("cpu", T + HOUR, T + 2 * HOUR).len(), 60);
    }

    #[test]
    fn a_late_point_is_refused_and_counted_nowhere() {
        let mut store = store([(T, 1.0), (T + 2000, 3.0)]);
        for time in [T + 1000, T + 2000] {
            assert_eq!(store.insert("cpu", Point { time, value: 100.0 }), Err(TooLate));
        }
        let (bars, _) = store.chart("cpu", T, T + HOUR, HOUR);
        assert_eq!(bars, [Bar { time: T, summary: Summary { count: 2, sum: 4.0, min: 1.0, max: 3.0 } }]);
        assert_eq!(store.insert("memory", Point { time: T, value: 1.0 }), Ok(()));
    }

    /// Minute 0 has six points of 10, minute 1 has one point of 80.
    #[test]
    fn an_hour_is_not_the_average_of_its_minutes() {
        let calm = (0..6).map(|i| (T + i * 10_000, 10.0));
        let store = store(calm.chain([(T + MINUTE, 80.0)]));
        let averages = |step: i64| -> Vec<f64> {
            store.chart("cpu", T, T + HOUR, step).0.iter().map(|bar| bar.summary.average()).collect()
        };
        assert_eq!(averages(MINUTE), [10.0, 80.0]);
        assert_eq!(averages(HOUR), [20.0]);
        assert_eq!(averages(10 * MINUTE), [20.0]);
    }

    /// Whatever a bar is made from, it is the same bar.
    #[test]
    fn bars_from_points_minutes_and_hours_agree() {
        let store = every_10_seconds(6 * HOUR);
        let points = store.points("cpu", T, T + 6 * HOUR);
        for step in [30_000, MINUTE, 10 * MINUTE, HOUR, 2 * HOUR] {
            let mut expected: BTreeMap<i64, Summary> = BTreeMap::new();
            for point in &points {
                add_to(&mut expected, start(point.time, step), Summary::of(point.value));
            }
            let (bars, _) = store.chart("cpu", T, T + 6 * HOUR, step);
            let bars: BTreeMap<i64, Summary> = bars.iter().map(|bar| (bar.time, bar.summary)).collect();
            assert_eq!(bars, expected, "{step}");
        }
    }

    #[test]
    fn a_day_in_hours_reads_24_summaries() {
        let store = every_10_seconds(DAY);
        let read = |step: i64| store.chart("cpu", T, T + DAY - 1, step).1;
        assert_eq!([read(10_000), read(MINUTE), read(HOUR)], [8640, 1440, 24]);
    }

    #[test]
    fn a_range_that_ends_before_it_starts_is_empty() {
        let store = every_10_seconds(HOUR);
        for step in [1000, MINUTE, HOUR] {
            assert!(store.chart("cpu", T + 2 * HOUR, T, step).0.is_empty());
        }
        assert!(store.points("cpu", T + HOUR, T).is_empty());
    }

    #[test]
    fn a_short_peak_is_still_in_the_maximum() {
        let store = store((0..360).map(|i| (T + i * 10_000, if i == 200 { 100.0 } else { 1.0 })));
        let (bars, _) = store.chart("cpu", T, T + HOUR, HOUR);
        assert_eq!(bars[0].summary.max, 100.0);
        assert!(bars[0].summary.average() < 1.3);
    }

    #[test]
    fn points_go_after_a_day_minutes_after_a_week_hours_after_90_days() {
        let mut store = every_10_seconds(HOUR);
        let mut left = |days: i64| {
            store.expire(T + HOUR + days * DAY);
            let bars = |step: i64| store.chart("cpu", T, T + HOUR - 1, step).0.len();
            (store.points("cpu", T, T + HOUR).len(), bars(MINUTE), bars(HOUR), store.names().len())
        };
        assert_eq!(left(0), (360, 60, 1, 1));
        assert_eq!(left(1), (0, 60, 1, 1));
        assert_eq!(left(7), (0, 0, 1, 1));
        assert_eq!(left(90), (0, 0, 0, 0));
    }

    #[test]
    fn after_a_week_only_the_last_day_of_points_is_left() {
        let mut store = every_10_seconds(7 * DAY);
        let before = store.size("cpu");
        store.expire(T + 7 * DAY);
        let after = store.size("cpu");
        assert_eq!((before.minutes, before.hours), (7 * 1440 * 40, 7 * 24 * 40));
        assert_eq!((after.minutes, after.hours), (before.minutes, before.hours));
        assert!(after.packed * 6 < before.packed);
        assert_eq!(store.size("memory"), Size::default());
    }
}
