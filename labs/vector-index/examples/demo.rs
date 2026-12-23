//! The same 5,000 points and the same 100 questions for all four versions.
//!
//! cargo run --release --example demo

use vector_index::{clouds, recall, v0, v1, v2, v3, Answer};

const K: usize = 10;

fn main() -> std::io::Result<()> {
    let mut points = clouds(5100, 64, 40, 1);
    let queries = points.split_off(5000);
    let file = std::env::temp_dir().join(format!("vector-demo-{}", std::process::id()));

    let exact = v0::Index::new(points.clone());
    let cells = v1::Index::build(points.clone(), 70);
    let codes = v3::Index::build(&points, 70, 8, 64, &file)?;
    let mut graph = v2::Index::new(12, 80, 1);
    for point in &points {
        graph.add(point.clone());
    }

    println!("5,000 points of 64 numbers, 100 questions for the {K} closest\n");
    println!("{:32} {:>6} {:>9} {:>6} {:>10}", "", "found", "measured", "codes", "in memory");
    let row = |name: &str, bytes: usize, search: &dyn Fn(&[f32]) -> Answer| {
        let (mut found, mut measured, mut read) = (0.0, 0, 0);
        for query in &queries {
            let answer = search(query);
            found += recall(&answer.hits, &exact.search(query, K).hits);
            measured += answer.measured;
            read += answer.codes;
        }
        let n = queries.len();
        println!(
            "{name:32} {:>5.1}% {:>9} {:>6} {:>7} KB",
            100.0 * found / n as f64,
            measured / n,
            read / n,
            bytes / 1000
        );
    };
    row("v0  every point", exact.bytes(), &|q| exact.search(q, K));
    row("v1  cells, 1 of 70 open", cells.bytes(), &|q| cells.search(q, K, 1));
    row("v1  cells, 4 of 70 open", cells.bytes(), &|q| cells.search(q, K, 4));
    row("v2  graph, ef 10", graph.bytes(), &|q| graph.search(q, K, 10));
    row("v2  graph, ef 50", graph.bytes(), &|q| graph.search(q, K, 50));
    row("v3  codes, no second look", codes.bytes(), &|q| codes.search(q, K, 4, 0).unwrap());
    row("v3  codes, 50 measured again", codes.bytes(), &|q| codes.search(q, K, 4, 50).unwrap());
    println!("\npoints on each layer of the graph: {:?}", graph.layer_sizes());
    std::fs::remove_file(file)
}
