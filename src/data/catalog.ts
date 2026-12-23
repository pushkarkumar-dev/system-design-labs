/* All labs in the order of the front page, with what is inside, one plain sentence, and where to read more.
   Copied from pushkar1005.github.io, system-design/src/data/catalog.ts, and changed for labs.
   Titles, languages and all counts come from the content. A lab that is missing here stops the build. */
import { getCollection } from 'astro:content';
import { categoryName, isLive, languageName } from '../lib/live/labs';
import { hidden } from '../lib/live/hidden.mjs';
import path from '../../docs/live-labs/PATH.md?raw';

/* AI first. On a laptop the long lists stand at the left and the short ones at the right */
export const CATEGORIES: { slug: string; label: string; about: string }[] = [
  { slug: 'ai-foundations', label: 'AI Foundations', about: 'What is inside a language model, and how it learns, remembers and answers.' },
  { slug: 'local-genai', label: 'Local GenAI', about: 'What it takes to run models on your own computer.' },
  { slug: 'storage', label: 'Storage', about: 'How a database keeps its promises, and finds one row among millions.' },
  { slug: 'distributed', label: 'Distributed', about: 'Many computers and one answer, even when some of them fail.' },
  { slug: 'platform', label: 'Platform', about: 'What runs your code after you press deploy.' },
  { slug: 'messaging', label: 'Messaging', about: 'How programs talk to each other, and what happens when one is slow.' },
  { slug: 'networking', label: 'Networking', about: 'Everything between a browser and the answer it gets.' },
  { slug: 'runtimes', label: 'Runtimes', about: 'How a program is read, run and cleaned up after.' },
  { slug: 'security', label: 'Security', about: 'How a system knows who you are, and what a thief can still do.' },
];

/* what is inside, most useful first */
export const KINDS: [kind: string, name: string][] = [
  ['model', 'Language model'], ['tensors', 'Tensors'], ['log', 'Log'], ['tree', 'Tree'], ['index', 'Index'], ['graph', 'Graph'], ['cache', 'Cache'], ['queue', 'Queue'],
  ['network', 'Network'], ['clock', 'Clock'], ['hash', 'Hash'], ['process', 'Process'],
];

/* the lab that plays when the page opens: its first story is the headline */
export const OPENING = 'wal';

/* name: for the columns. one: what you see or build, at most 90 characters. kinds: what is inside. words: what people call it when they search.
   design: its article on the System Design site. concept: its page on the concept site. Left out where there is none.
   start: the version that the front page begins with, when a later one is the better first picture (0 is the first). */
interface Facts { name: string; one: string; kinds: string; words: string; design?: string; concept?: string; start?: number }
const LABS: Record<string, Facts> = {
  /* AI Foundations */
  'llm-inference': { name: 'LLM Inference', one: 'Many prompts share one GPU. Watch its memory fill up, block by block.', kinds: 'model tensors cache queue', words: 'chatgpt vllm serve gpu memory batching tokens', design: 'llm-serving', concept: 'llm-serving' },
  transformer: { name: 'Transformer', one: 'Each letter looks back at the ones before it, and the model guesses the next one.', kinds: 'model tensors', words: 'chatgpt gpt attention neural network train autocomplete' },
  tokenizer: { name: 'Tokenizer', one: 'The most common pair of letters sticks together, again and again, until words appear.', kinds: 'model', words: 'bpe gpt split words tokens tiktoken' },
  'speculative-decoding': { name: 'Speculative Decoding', one: 'A small model guesses ahead. The big model checks all the guesses in one go.', kinds: 'model tensors', words: 'faster chatgpt draft answers speed', design: 'llm-serving' },
  rag: { name: 'RAG System', one: 'Find the right paragraph first, then let the model answer from it.', kinds: 'model index', words: 'chat with my documents pdf notes questions answers knowledge', design: 'vector-database', concept: 'rag' },
  'embedding-pipeline': { name: 'Embedding Pipeline', one: 'Sentences become points on a map. Close together means close in meaning.', kinds: 'tensors cache queue', words: 'similar sentence vectors meaning bert recommend', design: 'ml-inference-pipeline' },
  'agent-framework': { name: 'Agent Framework', one: 'A model that calls tools: think, act, read the result, think again.', kinds: 'model process', words: 'ai assistant langchain tools does tasks' },
  'lora-finetune': { name: 'LoRA Fine-Tuning', one: 'Teach a big model something new by training two thin strips beside it.', kinds: 'model tensors', words: 'train own chatgpt adapt peft data' },
  'llm-eval': { name: 'LLM Evaluation', one: 'Two models, the same questions: is one better, or was it only lucky?', kinds: 'model', words: 'compare best model score test quality mmlu' },

  /* Local GenAI */
  'mcp-server': { name: 'MCP Server', one: 'How a model asks your program for help, one JSON message at a time.', kinds: 'model network', words: 'claude tools plugin connect files' },
  'voice-assistant': { name: 'Voice Assistant', one: 'You speak, it listens, thinks and answers. Where do the milliseconds go?', kinds: 'model queue', words: 'alexa siri speech talk microphone whisper' },
  'multimodal-server': { name: 'Multimodal Server', one: 'A picture is cut into small squares, and a language model reads them like words.', kinds: 'model tensors', words: 'image vision photo describe llava' },
  'model-quantizer': { name: 'Model Quantizer', one: 'Squeeze every weight of a model into 4 bits, and see what gets lost.', kinds: 'model tensors', words: 'smaller model laptop llama gguf memory compress', design: 'llm-serving', concept: 'llm-serving' },
  'comfyui-executor': { name: 'ComfyUI Executor', one: 'A graph of image steps. Change one setting, and only the steps behind it run again.', kinds: 'graph cache tensors hash', words: 'stable diffusion workflow nodes generate pictures' },
  controlnet: { name: 'ControlNet', one: 'Your drawing steers the picture while it comes out of the noise.', kinds: 'tensors', words: 'stable diffusion generate pictures pose sketch' },
  'sd-finetuner': { name: 'SD Fine-Tuner', one: 'Show an image model five photos of your dog, and it learns a word for it.', kinds: 'tensors', words: 'stable diffusion dreambooth train own face pictures' },
  'prompt-optimization': { name: 'Prompt Optimizer', one: 'Let the computer try the prompts, and keep the one that scores best.', kinds: 'model', words: 'better prompt dspy examples' },

  /* Storage: the first six stand in one column, the others beside them */
  wal: { name: 'Write-Ahead Log', one: 'A shop says OK, and then the power fails. Which payments come back?', kinds: 'log', words: 'database survives crash power failure lose data durable fsync journal payment', design: 'stock-trading-exchange', concept: 'wal', start: 1 },
  'kv-cache': { name: 'In-Memory Cache', one: 'A small Redis: keys with a clock on them, and the least used one drops out.', kinds: 'cache hash log clock', words: 'redis memcached fast lookup session expire', design: 'design-a-cache', concept: 'lru-lfu-arc' },
  'btree-kv': { name: 'B+Tree KV Store', one: 'A full page splits in two, and the tree grows. Most databases look like this inside.', kinds: 'tree log', words: 'database find fast sorted range sqlite mysql postgres', concept: 'b-tree-fundamentals' },
  'lsm-kv': { name: 'LSM-Tree KV Store', one: 'Writes pile up in sorted files. One merge, and reading is fast again.', kinds: 'tree log', words: 'database many writes rocksdb leveldb cassandra', design: 'distributed-kv-store', concept: 'lsm-trees' },
  'mini-sql-db': { name: 'Mini SQL Database', one: 'Your query becomes a tree, and the rows climb up through it one by one.', kinds: 'tree index log', words: 'sqlite postgres mysql select tables', concept: 'database-indexes' },
  'columnar-storage': { name: 'Columnar Storage', one: 'Store a table by column, and a query reads only the bytes it needs.', kinds: 'index', words: 'analytics report warehouse parquet duckdb sum', concept: 'oltp-vs-olap' },
  'document-db': { name: 'Document Database', one: 'JSON as bytes on a disk, and an index that jumps to the right document.', kinds: 'index', words: 'mongodb nosql json store', concept: 'database-indexes' },
  'property-graph-db': { name: 'Graph Database', one: 'Friends of friends: a query walks from person to person along the links.', kinds: 'graph index', words: 'neo4j social network relations friends', design: 'linkedin-connections' },
  'timeseries-db': { name: 'Time-Series Database', one: 'A measurement every second, squeezed into a few bits each.', kinds: 'tree', words: 'sensor temperature metrics prometheus influxdb history', design: 'metrics-monitoring' },
  'search-engine': { name: 'Search Engine', one: 'Two words, two sorted lists, one finger on each. That is how search works.', kinds: 'index', words: 'google elasticsearch lucene full text find pages', design: 'google-search' },
  'vector-index': { name: 'Vector Index', one: 'Hop from point to point to the nearest one, without looking at all of them.', kinds: 'graph index', words: 'similar pictures pinecone faiss nearest neighbor', design: 'vector-database', concept: 'vector-search-ann' },

  /* Distributed */
  raft: { name: 'Raft Consensus', one: 'Five servers elect a leader and keep one log, even when one of them dies.', kinds: 'log network clock', words: 'servers agree etcd zookeeper replication vote', design: 'distributed-locking-service', concept: 'raft-consensus' },
  'consistent-hashing': { name: 'Consistent Hashing', one: 'Add a server to the ring, and only a few of the keys have to move.', kinds: 'hash', words: 'shard partition spread keys dynamo cassandra', design: 'consistent-hashing', concept: 'load-balancing' },
  gossip: { name: 'Gossip Protocol', one: 'Tell three random neighbours. A few rounds later, everybody knows.', kinds: 'network clock', words: 'which servers are alive membership cassandra consul spread news', design: 'distributed-kv-store' },
  'logical-clocks': { name: 'Logical Clocks', one: 'Which came first? Three machines find out without looking at a clock.', kinds: 'clock network', words: 'order events time lamport conflict', design: 'distributed-kv-store', concept: 'vector-clocks' },
  crdt: { name: 'CRDT Library', one: 'Two phones edit one shopping list offline, and still end up with the same list.', kinds: 'network', words: 'google docs figma editor edit together offline sync merge notes', design: 'collaborative-editor', concept: 'crdt' },
  'dist-lock': { name: 'Distributed Lock', one: 'Two workers, one lock, and a pause at the worst moment. Who may write?', kinds: 'clock network', words: 'only one at a time double booking redis zookeeper lease', design: 'distributed-locking-service', concept: 'distributed-locks' },
  saga: { name: 'Saga Orchestrator', one: 'Stock, card, parcel. The last step fails, and the others are undone one by one.', kinds: 'log network', words: 'order checkout payment shipping cancel refund undo transaction', design: 'stripe-payment-gateway', concept: 'two-phase-commit' },
  'service-discovery': { name: 'Service Discovery', one: 'Servers send a heartbeat. When one goes quiet, the callers have to find out.', kinds: 'network clock', words: 'find server address consul eureka registry microservices', design: 'api-gateway' },

  /* Platform */
  'container-runtime': { name: 'Container Runtime', one: 'Build the walls around a process one by one, until it is a container.', kinds: 'process', words: 'docker linux isolate sandbox' },
  'container-orchestrator': { name: 'Container Orchestrator', one: 'You say three copies. A loop compares, and starts or stops until it is true.', kinds: 'process queue', words: 'kubernetes k8s docker scale deploy restart' },
  'cicd-engine': { name: 'CI/CD Engine', one: 'A build as a graph: run what changed, and take the rest from the cache.', kinds: 'graph cache hash', words: 'github actions jenkins test deploy pipeline', design: 'cicd-pipeline' },
  'distributed-cron': { name: 'Distributed Cron', one: 'One report every morning, not three and not none, even when a machine dies.', kinds: 'clock network', words: 'schedule job run daily nightly backup timer airflow', design: 'distributed-job-scheduler' },
  'faas-runtime': { name: 'FaaS Runtime', one: 'A function wakes up when it is called. Why is the first call so slow?', kinds: 'process clock', words: 'aws lambda serverless cloud function cold start' },
  'feature-flags': { name: 'Feature Flags', one: 'Switch a feature on for one visitor in ten, and always for the same ones.', kinds: 'hash network', words: 'a/b test experiment rollout turn on off launchdarkly', design: 'ab-testing-platform' },
  'rate-limiter': { name: 'Rate Limiter', one: 'A bot guesses passwords. How many tries get through in its best minute?', kinds: 'clock network', words: 'too many requests stop abuse bots guessing throttle api quota', design: 'distributed-rate-limiter', concept: 'load-shedding' },
  observability: { name: 'Observability', one: 'One slow request leaves a number, a log line and a trace. Follow all three.', kinds: 'log queue network', words: 'monitor why slow alert dashboard prometheus grafana', design: 'distributed-logging-system' },

  /* Messaging */
  'kafka-lite': { name: 'Kafka-lite', one: 'One long numbered strip that many readers share, each at its own place.', kinds: 'log index', words: 'kafka event stream topic replay', design: 'stream-processing', concept: 'stream-processing-kafka' },
  'message-queue': { name: 'Message Queue', one: 'Take a message, finish in time, or it comes back for somebody else.', kinds: 'queue clock', words: 'background jobs worker email sqs rabbitmq retry', design: 'notification-system', concept: 'idempotency' },
  pubsub: { name: 'Pub/Sub Broker', one: 'One message, many readers. And one of them is slow.', kinds: 'queue network', words: 'notify subscribers notifications broadcast sns', design: 'live-sports-scores' },
  'stream-processor': { name: 'Stream Processor', one: 'Count events by the time they happened, even when some arrive late.', kinds: 'clock', words: 'live counts per minute real time flink window', design: 'stream-processing', concept: 'stream-processing-kafka' },
  'rpc-framework': { name: 'RPC Framework', one: 'Call a function on another computer, and watch the bytes that make it happen.', kinds: 'network', words: 'grpc protobuf thrift microservices remote' },
  'websocket-gateway': { name: 'WebSocket Gateway', one: 'A chat room over open connections. A phone drops out and catches up later.', kinds: 'network queue', words: 'chat app messages live online discord slack whatsapp', design: 'discord' },

  /* Networking */
  'http-server': { name: 'HTTP/1.1 Server', one: 'Read a web request byte by byte, and answer it.', kinds: 'network', words: 'web server website browser nginx' },
  'load-balancer': { name: 'Load Balancer', one: 'Spread requests over servers, and blow a fuse when one of them fails.', kinds: 'network', words: 'traffic many servers nginx proxy', design: 'api-gateway', concept: 'load-balancing' },
  'dns-resolver': { name: 'DNS Resolver', one: 'From a name to an address: ask the root, then .com, then the site.', kinds: 'network cache', words: 'domain website address internet', concept: 'dns' },
  'cdn-edge': { name: 'CDN Edge Node', one: 'A copy close to the visitor. What happens when it goes out of date?', kinds: 'cache network clock', words: 'fast website images video worldwide cloudflare', design: 'cdn-design', concept: 'cdn-architecture' },
  'tcp-stack': { name: 'TCP Stack', one: 'Lost packets, a sliding window, and every byte still arrives in order.', kinds: 'network clock', words: 'packets connection reliable internet', concept: 'tcp-congestion-control' },
  'io-model': { name: 'Server I/O Model', one: 'Thousands of connections, one worker, and four ways to wait.', kinds: 'process network queue', words: 'threads epoll io_uring async nginx node many connections', concept: 'async-io-epoll-io-uring' },

  /* Runtimes */
  'bytecode-vm': { name: 'Bytecode VM', one: 'A tiny computer with a stack: see every value go on and come off.', kinds: 'process', words: 'programming language compiler interpreter python java jvm' },
  'garbage-collector': { name: 'Garbage Collector', one: 'Find the objects nobody points to any more, while the program keeps running.', kinds: 'graph process', words: 'memory leak free java go heap' },
  'regex-engine': { name: 'Regex Engine', one: 'One engine tries every way at once. The other goes back again and again.', kinds: 'graph tree', words: 'regular expression match text pattern grep find' },

  /* Security */
  'jwt-library': { name: 'JWT Library', one: 'Change one letter in a token, and the seal breaks. Unless the check is wrong.', kinds: 'hash', words: 'login token session signature', design: 'api-gateway' },
  'oauth-provider': { name: 'OAuth Provider', one: 'Log in with another account while a thief is watching. What can be stolen?', kinds: 'network hash', words: 'login with google sign in sso', design: 'api-gateway' },
  'password-hashing': { name: 'Password Hashing', one: 'A stolen list of passwords. A slow hash makes every guess expensive.', kinds: 'hash', words: 'store passwords login users bcrypt argon2 safe' },
};

/* where these two sites live: at the same address as this one */
export const designUrl = (slug: string) => `/system-design/${slug}/`;
export const conceptUrl = (id: string) => `/ComputerConceptVisualization/card.html?id=${id}`;

export interface Item {
  slug: string; title: string; plain: string; name: string; one: string; category: string; label: string; language: string; languageName: string;
  kinds: string[]; words: string; versions: string[]; live: boolean; design?: string; concept?: string; start?: number;
}
export interface Group { slug: string; label: string; full: string; about: string; items: Item[] }

let all: Promise<Group[]> | null = null;
export const getCatalog = () => (all && !import.meta.env.DEV ? all : (all = read()));

async function read(): Promise<Group[]> {
  const labs = await getCollection('labs'), order = Object.keys(LABS), bad: string[] = [];
  for (const { data } of labs) if (!LABS[data.slug]) bad.push(`${data.slug} is not in it`);
  for (const [slug, f] of Object.entries(LABS)) {
    if (!labs.some((l) => l.data.slug === slug)) bad.push(`${slug} is not a lab any more`);
    if (!isLive.has(slug) && !hidden.has(slug)) bad.push(`${slug} has no running machine, so it has to stand in src/lib/live/hidden.mjs`);
    if (f.one.length > 90) bad.push(`the sentence of ${slug} has ${f.one.length} characters, not 90`);
    for (const k of f.kinds.split(' ')) if (!KINDS.some(([kind]) => kind === k)) bad.push(`${slug}: there is no kind "${k}"`);
  }
  if (bad.length) throw new Error(`src/data/catalog.ts: ${bad.join('; ')}`);
  return CATEGORIES.map((c) => ({
    ...c, full: categoryName[c.slug],
    items: labs.filter((l) => l.data.category === c.slug && !hidden.has(l.data.slug)).sort((a, b) => order.indexOf(a.data.slug) - order.indexOf(b.data.slug)).map(({ data }) => ({
      ...LABS[data.slug], slug: data.slug, title: data.title, plain: data.title.replace(/^Build Your Own /, '').replace(/ from Scratch$/i, ''), category: c.slug, label: c.label,
      /* one lab is written in Go and in Java: it counts as Go, like the others of its category */
      language: data.language === 'mixed' ? 'go' : data.language, languageName: languageName[data.language], kinds: LABS[data.slug].kinds.split(' '), versions: data.stages.map((s) => s.title), live: isLive.has(data.slug),
    })),
  }));
}

/* the lab after this one. When it is hidden, the path goes on to the next one that can be seen */
const PATH = Object.fromEntries([...path.matchAll(/^\| ([a-z0-9-]+) \| ([a-z0-9-]+) \|/gm)].map((m) => [m[1], m[2]]));
export function nextOf(next: { slug: string; name: string; say: string }) {
  let { slug } = next;
  while (hidden.has(slug)) slug = PATH[slug];
  return slug === next.slug ? next : { slug, name: LABS[slug].name, say: LABS[slug].one };
}

/* the filters, with how many labs each of them leaves */
export const kindsOf = (items: Item[]) => KINDS.map(([kind, name]) => ({ kind, name, n: items.filter((d) => d.kinds.includes(kind)).length })).filter((k) => k.n);
export const languagesOf = (items: Item[]) => [...new Set(items.map((d) => d.language))].map((language) => ({ language, name: languageName[language], n: items.filter((d) => d.language === language).length })).sort((a, b) => b.n - a.n);
