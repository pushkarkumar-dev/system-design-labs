# One path through all labs

Every lab ends with a question that it leaves open, and the next lab answers it (`next` in its `lab.js`). Whoever keeps pressing "Next lab" sees all 62, and comes back to the first one.
The question may be put better when the lab shows something better. The order stays: `node tools/labs_check.mjs` fails when two labs lead to the same one.

| Lab | Next lab | The open question |
|---|---|---|
| wal | lsm-kv | A log is safe, but slow to search. How does a database find one record? |
| lsm-kv | btree-kv | One read here may ask several files. Can a database always know where to look? |
| btree-kv | mini-sql-db | A tree finds one key. Who turns a whole question into such steps? |
| mini-sql-db | columnar-storage | This database reads whole rows. What if you only need one column? |
| columnar-storage | timeseries-db | Similar values pack well. How small does a value get when the next one is almost the same? |
| timeseries-db | document-db | Every point had the same shape. What if every record looks different? |
| document-db | search-engine | An index finds a field. How do you find a word somewhere in a text? |
| search-engine | vector-index | This search needs the same word. What if somebody uses another one? |
| vector-index | property-graph-db | Here the links only helped to search. What if the links are the question? |
| property-graph-db | kv-cache | Every hop costs time. What if the answer is in memory already? |
| kv-cache | consistent-hashing | The memory of one machine is full. Which of ten machines has the key? |
| consistent-hashing | gossip | The ring has to know which servers are alive. Who tells everybody? |
| gossip | raft | Gossip spreads news, but it decides nothing. How do five servers agree on one order? |
| raft | dist-lock | A group can agree. Can it also make sure that only one worker writes? |
| dist-lock | logical-clocks | A pause fooled the clock. How do you put events in order without one? |
| logical-clocks | crdt | Two changes happened at the same time. How do you keep both? |
| crdt | saga | Lists can be merged, money can't. How do you undo half an order? |
| saga | service-discovery | Every step called another service. How does it know where that one runs today? |
| service-discovery | load-balancer | You have a list of healthy servers. Which one gets the next request? |
| load-balancer | http-server | The request arrives in pieces. What does a server do with half a request? |
| http-server | io-model | One connection is easy. What if ten thousand are open, and most of them say nothing? |
| io-model | tcp-stack | The bytes came in the right order. Who takes care of that when packets get lost? |
| tcp-stack | dns-resolver | You can talk to an address. Where does the address come from? |
| dns-resolver | cdn-edge | The name leads to a server close to you. How can it have the page already? |
| cdn-edge | rate-limiter | A cache answers most requests. What about a visitor who sends thousands that it can't answer? |
| rate-limiter | websocket-gateway | You can say no to a client. How do you tell it something it did not ask for? |
| websocket-gateway | pubsub | A message reached everybody in the room. What if one of the readers is slow? |
| pubsub | message-queue | Everybody got a copy. What if one worker, and only one, should do the job? |
| message-queue | kafka-lite | A finished message is gone. What if somebody wants to read it again? |
| kafka-lite | stream-processor | The events are stored in the order they came. How do you count them when some came late? |
| stream-processor | rpc-framework | Events go one way. How do you call a function on another computer, and get an answer? |
| rpc-framework | observability | One call starts five others, and one of them is slow. Which one? |
| observability | feature-flags | You can see what goes wrong. Can you switch it off without a new version? |
| feature-flags | cicd-engine | And when a new version is needed: who builds it, and only the part that changed? |
| cicd-engine | container-runtime | The build is done. How does it run without touching anything else on the machine? |
| container-runtime | container-orchestrator | One container is easy. Who keeps three of them running while machines die? |
| container-orchestrator | faas-runtime | These copies run all day. What if nobody calls them for an hour? |
| faas-runtime | distributed-cron | A call wakes the function up. What if it has to run every night, and only once? |
| distributed-cron | bytecode-vm | You know when and where code runs. What does the machine do with one line of it? |
| bytecode-vm | garbage-collector | A program makes new objects all the time. Who cleans up, and when? |
| garbage-collector | regex-engine | A short pattern can keep a program busy for years. How? |
| regex-engine | password-hashing | Here slow was a mistake. When is slow exactly what you want? |
| password-hashing | jwt-library | The password was right. How does the next request prove it without asking again? |
| jwt-library | oauth-provider | You can trust a token. How does an app get one without seeing your password? |
| oauth-provider | mcp-server | An app may act for you now. What if that app is a language model? |
| mcp-server | agent-framework | The model can call one tool. What if it needs ten, and has to decide when it is done? |
| agent-framework | rag | The agent only knows what it was trained on. How does it read your documents? |
| rag | embedding-pipeline | Two texts were close in meaning. Who turned them into numbers? |
| embedding-pipeline | tokenizer | The model read sentences. Or did it read something smaller? |
| tokenizer | transformer | The text is a row of numbers now. How does a model guess the next one? |
| transformer | llm-inference | One answer works. What if a hundred people ask at the same time? |
| llm-inference | speculative-decoding | A big model writes one token at a time. Can a small one write ahead? |
| speculative-decoding | model-quantizer | The big model still needs all its memory. Does every weight need so many bits? |
| model-quantizer | lora-finetune | The model fits on your computer now. How do you teach it something new there? |
| lora-finetune | llm-eval | You changed the model. Is it better, or were you lucky? |
| llm-eval | prompt-optimization | You can measure a model. Can the computer find a better prompt by itself? |
| prompt-optimization | voice-assistant | The answer is good. What if you want to hear it, and right away? |
| voice-assistant | multimodal-server | It hears and it speaks. How does it see? |
| multimodal-server | comfyui-executor | A model can read a picture. What does it take to make one? |
| comfyui-executor | controlnet | The picture is good, but the shape is wrong. How do you steer it? |
| controlnet | sd-finetuner | You can steer the shape. How does the model learn what your own dog looks like? |
| sd-finetuner | wal | That was the last one. The first lab was about a promise: a shop says OK, and then the power fails. |
