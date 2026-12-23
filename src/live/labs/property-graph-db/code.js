/* Which lines of the lab the page shows. The lines themselves are read from the Rust files when the site is built. */
export const CODE = {
  'v0-leaving': { file: 'src/v0.rs', after: 'fn leaving<', lines: ['for edge in graph.edges.values() {', 'looked.edges += 1;', 'if edge.from == node {', 'found.push(edge);', '}', '}'] },
  'v0-starts': { file: 'src/v0.rs', after: 'impl Access for OneList', lines: ['fn starts(&self, graph: &Graph', 'looked.nodes += graph.nodes.len();', '(0..graph.nodes.len()).collect()', '}'] },
  follow: { file: 'src/paths.rs', after: 'fn follow(', lines: ['while let Some((node, path)) = open.pop() {', 'if path.len() >= hops.min', 'ends.push(node);', 'if path.len() == hops.max', 'access.leaving(graph, node, looked)', 'for edge in edges.iter().rev() {', 'if hops.fit(edge) && !path.contains(', 'longer.push(edge.id);', 'open.push((edge.to, longer));'] },
  'v1-add': { file: 'src/v1.rs', after: 'impl OwnEdges {', lines: ['pub fn add(&mut self', 'self.of[node].push(edge);', 'pub fn remove(&mut self', 'self.of[node].retain'] },
  'v1-leaving': { file: 'src/v1.rs', after: 'fn leaving<', lines: ['for edge in &graph.own_edges.of[node] {', 'looked.edges += 1;', 'found.push(&graph.edges[edge]);', '}'] },
  'v1-remove': { file: 'src/lib.rs', after: 'pub fn remove_edge', lines: ['let Some(edge) = self.edges.remove(&id)', 'self.own_edges.remove(edge.from, id);', 'true'] },
  'v2-find': { file: 'src/v2.rs', after: 'fn find(&self', lines: ['let label = pattern.label.as_ref()?;', 'for (property, value) in &pattern.wanted {', 'if let Some(values) = self.properties.get(&index) {', 'let nodes = values.get(&value.key());', 'return Some(nodes.map_or('] },
  'v2-tries': { file: 'src/paths.rs', after: 'fn go_on', lines: ['if here == self.trip.to {', 'if old.is_none_or(', 'self.best = Some(way);', 'for edge in edges {', 'if kind_fits && !way.nodes.contains(', 'longer.cost += edge.cost(', 'self.go_on(longer)?;'] },
  'v3-cheapest': { file: 'src/v3.rs', after: 'pub fn cheapest', lines: ['while let Some((cost, node)) = known.pop() {', 'if node == trip.to {', 'return Ok((Some(known.way_to(node, graph)), looked));', '}', 'for edge in edges {', 'let new = cost + edge.cost(trip)?;', 'known.offer(edge.to, new, Some(edge.id));'] },
  'v3-offer': { file: 'src/v3.rs', after: 'fn offer(', lines: ['if let Some(old) = self.best.get(&node) {', 'if old.cost <= cost {', 'return;', '}', 'self.open.remove(', '}', 'self.best.insert(', 'self.open.insert('] },
};
export const PIECES = [
  [['v0-leaving', 'Read every friendship in the list'], ['follow', 'Follow each path to its end']],
  [['v1-leaving', 'Read only the edges of one person'], ['v1-add', 'Everybody keeps a list of their own'], ['v1-remove', 'A friendship ends'], ['v0-starts', 'Where does the search start?'], ['follow', 'Follow each path to its end']],
  [['v2-find', 'A card leads straight to the person'], ['v2-tries', 'The cheapest way: try them all']],
  [['v3-cheapest', 'Always go on from the closest city'], ['v3-offer', 'Keep the cheapest way to each city']],
];
