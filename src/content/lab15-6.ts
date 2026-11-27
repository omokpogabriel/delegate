import type { Lesson, LessonUpgrade, Resource } from "./types";

// Lesson 15.6 (Nov 2026): a hands-on local RAG lab for medical triage notes.
// The lab files live in public/labs/medical-rag and were run end to end (Ollama 0.32, qwen2.5:7b,
// nomic-embed-text, sqlite-vec 0.1.9) on 27 Nov 2026; the numbers quoted below come from that run.
// Videos were checked on YouTube (channel, length, embeddable) and appear nowhere else in the course.
// Videos with `src` go into the lesson's "Go deep" section.
const h = String.raw;
const yt = (id: string, title: string, len: string, src?: string): Resource =>
  ({ title, len, url: `https://www.youtube.com/watch?v=${id}`, ...(src ? { src } : {}) });

const V = {
  ground: yt("V1Mz8gMBDMo", "RAG from the ground up with Python and Ollama — Decoder", "16 min"),
  structured: yt("KXQU3mJTvuw", "Ollama structured outputs in 5 minutes — Developers Digest", "5 min"),
  health: yt("b88FZYNJdIk", "Large language models for health 101", "17 min", "Stanford HAI"),
};

const R: Record<string, Resource> = {
  lab: {title: "Download the lab: medical-rag.zip (code, 12 guidelines, 26 test cases)", url: "/labs/medical-rag/medical-rag.zip"},
  sqlitevec: {title: "sqlite-vec documentation (vector search inside SQLite)", url: "https://alexgarcia.xyz/sqlite-vec/"},
  structured: {title: "Ollama blog: structured outputs", url: "https://ollama.com/blog/structured-outputs"},
  nomic: {title: "nomic-embed-text on Ollama (read the note on task prefixes)", url: "https://ollama.com/library/nomic-embed-text"},
  pgvector: {title: "pgvector: vector search in Postgres", url: "https://github.com/pgvector/pgvector"},
};

export const l15_6: Lesson = {
  id: "15-6", title: "Lab: a local medical RAG you can measure", mins: 45,
  objectives: [
    "Build a complete RAG pipeline on your own computer for ₦0: Ollama, SQLite and about 200 lines of Python",
    "Put safety rules before search and the model, and explain why",
    "Fix the common mistakes in RAG tutorials: embedding prefixes, distance type, unchecked JSON and invented citations",
    "Measure the system with a test set, and change it based on the numbers, not on a good-looking demo",
  ],
  prereqs: "<p>Lessons 14.1–14.4 and 15.1–15.3. Python installed, and Ollama from lesson 10.4.</p>",
  body: h`
<p>Most RAG tutorials end when one example looks right. This lab goes further: you build a small system that drafts triage notes for a doctor, then you <b>measure</b> it and watch the numbers expose problems the demo hid. Everything runs on your laptop, with no accounts and no cost.</p>
<div class="callout"><b>Not a medical product.</b> The 12 guideline files are teaching placeholders, not reviewed by a doctor. The system writes a draft <i>for a doctor</i>; it never advises a patient. A real product uses approved guidance (WHO, NCDC) owned by a medical director.</div>

<h3>What you'll build</h3>
<ol>
<li><b>Danger rules</b> scan the patient's words for emergencies (convulsions, can't breathe, stiff neck, bleeding…). Plain code, no AI.</li>
<li><b>Search</b> finds the 3 closest guidelines, and drops any that are too far away.</li>
<li><b>The model</b> writes a draft note in a fixed JSON shape, citing only guidelines it was given.</li>
<li><b>Checks in code</b> remove anything that breaks the rules.</li>
<li><b>An eval script</b> scores the whole thing on 26 test cases.</li>
</ol>

<h3>Set up (10 minutes)</h3>
<pre>ollama pull nomic-embed-text
ollama pull qwen2.5:7b        # 8 GB RAM or less: use llama3.2:3b and set CHAT_MODEL
pip install sqlite-vec requests
# unzip medical-rag.zip (link below), open a terminal in the folder, then:
python danger.py              # self-test of the rules
python rag.py "Since three days my body dey hot, cold dey catch me and my joints ache"
python eval.py                # fast: rules + search only
python eval.py --llm          # slow: the full pipeline, a few minutes</pre>

<h3>Step 1: the guidelines</h3>
<p>One short Markdown file per condition (malaria, typhoid, meningitis, pneumonia, cholera, Lassa fever, sickle cell crisis and more), each with symptoms, timing, danger signs and look-alikes. Each file is small, so each one is a single chunk that stays complete (lesson 15.1).</p>
<p>Notice the line <b>"Everyday and Pidgin words"</b>: "body dey hot", "I dey run stomach", "e dey burn me when I piss". Patients don't say "pyrexia". If your documents only use textbook words and your users don't, search misses them. Put your users' words into your documents.</p>

<h3>Step 2: danger rules come first</h3>
<p>Search and language models are probabilistic. They sometimes rank the wrong document first or skip a phrase. For most apps that is a small cost. For triage, a missed emergency is the one error you cannot accept, so emergencies are caught by rules you can read, test and have a doctor sign off:</p>
<pre>("stiff neck", r"stiff neck|neck (is |dey |be )?stiff|can'?t bend (my|his|her) neck"),</pre>
<p>A real trap from writing these: in Pidgin, <b>"fit" means "can"</b>. A rule that flags the word "fit" as a convulsion fires on "I no fit go toilet". The self-test in <code>danger.py</code> guards against exactly that. <b>Rules need tests too.</b></p>

<h3>Step 3: embeddings done right</h3>
<ul>
<li><b>Task prefixes.</b> nomic-embed-text was trained with <code>search_document: </code> in front of stored text and <code>search_query: </code> in front of questions. Leave them out and search quietly gets worse. Many tutorials leave them out. Read the model card of every embedding model you use.</li>
<li><b>The current endpoint.</b> Use <code>/api/embed</code> with a list in <code>input</code>: it embeds many texts in one call and returns unit-length vectors. (<code>/api/embeddings</code> is the older one-at-a-time endpoint.)</li>
<li><b>Cosine distance.</b> Declare it on the table: <code>embedding float[768] distance_metric=cosine</code>. Distance 0 means the same meaning; larger means less related.</li>
</ul>

<h3>Step 4: index only what changed</h3>
<p>Each guideline is stored with a <b>version</b>: a short hash of its text. Re-running the indexer only re-embeds files whose hash changed, and every draft lists the versions it used. When a doctor later asks "why did the system suggest this?", you can show exactly which text it read. Never index while a patient is waiting.</p>

<h3>Step 5: search, with a cut-off</h3>
<p>Search always returns the top 3, even for "my tooth aches", where nothing fits. So each result is marked as a match only if its distance is below <code>MAX_DISTANCE</code>. Don't guess that number; the eval script prints the distances so you can set it from data.</p>

<h3>Step 6: the draft, with a schema the model must follow</h3>
<ul>
<li><b>A JSON schema, not just "JSON".</b> <code>"format": "json"</code> only promises valid JSON in some shape. Passing a full schema as <code>format</code> makes Ollama force the exact fields.</li>
<li><b>Citations from a fixed list.</b> For each request, the schema says <code>reference_source</code> must be one of the file names actually sent (a JSON <code>enum</code>). The model cannot cite anything else.</li>
<li><b>Temperature 0</b>, so the same input gives the same draft.</li>
<li><b>The patient's words are data.</b> They go inside <code>&lt;patient&gt;</code> tags, and the instructions say to ignore any instructions inside them (week 22 goes deeper on prompt injection).</li>
<li><b>Check in code anyway.</b> Any condition citing a file that wasn't sent is removed and logged.</li>
</ul>

<h3>Step 7: measure, and see what the demo hid</h3>
<p><code>cases.json</code> has 26 cases: 22 that should match a guideline (8 in Pidgin), 7 emergencies, and 4 that should match nothing (toothache, a twisted ankle, a skin rash, and a prompt-injection attempt). Here is what happened when we ran it:</p>
<div class="tbl"><table>
<tr><th>Measure</th><th>Result</th><th>What it taught us</th></tr>
<tr><td>Emergencies caught by rules</td><td>7 of 7, 0 false alarms</td><td>The safety layer works on these cases. Add more until a doctor is satisfied.</td></tr>
<tr><td>Right guideline in the top 3</td><td>22 of 22</td><td>Search is good enough to hand the model the right text.</td></tr>
<tr><td>Right guideline ranked first</td><td>19 of 22</td><td>The malaria example ranked <i>common cold</i> first, because "cold dey catch me" contains the word "cold". This is why you send the top 3, not the top 1.</td></tr>
<tr><td>Out-of-scope cases matching nothing</td><td>1 of 4</td><td>Distance alone can't tell "unrelated" from "related": correct matches ranged up to 0.42, and a toothache scored 0.40. A cut-off only removes the obviously unrelated.</td></tr>
<tr><td>Model cited a right guideline (before the fix)</td><td>2 of 22</td><td>It wrote <code>"[malaria.md]"</code> with brackets, so the citation check rejected almost everything. The demo output looked fine.</td></tr>
<tr><td>Model cited a right guideline (after the enum fix)</td><td>22 of 22</td><td>Constraining the schema fixed it completely.</td></tr>
<tr><td>Model suggested a condition for out-of-scope cases</td><td>1 of 4</td><td>For the toothache and the rash it rightly returned no conditions, though search had passed it guidelines. It linked "antibiotic for my cough" to pneumonia, which is arguable, and it gave no drug.</td></tr>
</table></div>
<p>Your numbers may differ slightly with other model versions. The point is the habit: <b>every change gets re-measured</b>, and the surprising rows are where the learning is.</p>

<div class="callout"><b>Compared with a typical tutorial.</b> Typical versions embed without prefixes, use the old endpoint and the default L2 distance, test with as many documents as results (so search can't be wrong), accept any JSON, trust the model's citations, have no "nothing matches" path, and leave emergencies to the model. Each fix here is small. Together they are the difference between a demo and something you could show a doctor.</div>`,
  watch: [V.ground, V.structured, V.health],
  read: [R.lab, R.sqlitevec, R.structured, R.nomic, R.pgvector],
  exercise: h`<p>Download and run the lab. Then:</p>
<ol>
<li>Add 10 cases to <code>cases.json</code> in the way people you know actually talk (Pidgin, Yoruba-English, Hausa-English or short WhatsApp style), including 3 emergencies and 3 out-of-scope cases. Re-run <code>eval.py --llm</code>.</li>
<li>Fix one failure by improving a guideline's "everyday words" line, and one by improving a danger rule. Re-run and record the before and after numbers.</li>
<li>Add two new guidelines (for example asthma and hypertension). Check the indexer only embeds the new files.</li>
<li>Run the same eval with <code>CHAT_MODEL=llama3.2:3b</code> and compare quality and speed with qwen2.5:7b.</li>
</ol>
<p>Publish a one-page write-up with your results table and the three most surprising failures.</p>`,
  problems: [
    {q: h`<p>Your new rule for "convulsions" includes the pattern <code>\bfit\b</code>. What will go wrong, and how do you catch it before users do?</p>`,
     a: h`<p>In Pidgin "fit" means "can", so "I no fit sleep" or "I no fit go toilet" get flagged as emergencies. Every false alarm wears down trust and wastes a doctor's time. Catch it with test cases that contain the word in its everyday sense and must <i>not</i> trigger, and run them on every rule change (the self-test in <code>danger.py</code> does this).</p>`},
    {q: h`<p>Correct matches have distances between 0.24 and 0.42. Out-of-scope questions score 0.40 to 0.44. What should <code>MAX_DISTANCE</code> be, and what else do you need?</p>`,
     a: h`<p>The ranges overlap, so no single number separates them. Setting it at about 0.42 keeps every correct match and removes only clearly unrelated text. Above that, you need a second layer: the model returning no conditions when the references don't fit (it did for 3 of 4), a reranker (lesson 15.2), or simply more guidelines, so unusual questions find their real topic. In medicine, keep the safe default: when unsure, the case goes to the doctor anyway.</p>`},
    {q: h`<p>Why does the lab check citations in code even though the schema already limits them to the files sent?</p>`,
     a: h`<p>Defence in depth. The schema depends on the serving software enforcing it correctly; a different model server, a version change or a fallback path might not. The code check costs nothing, and logs prove whether it ever fires. Safety-critical checks belong in code you control.</p>`},
  ],
  quiz: [
    {q: "Why do the danger rules run before search and the model?", o: ["They are faster to write", "A missed emergency is unacceptable, and plain rules can be read, tested and signed off", "The model can't read Pidgin", "Search needs the rules' output"], a: 1, why: "Search and models are probabilistic. Emergencies are caught by deterministic rules a doctor can check."},
    {q: "What happens if you embed with nomic-embed-text but leave out the search_document and search_query prefixes?", o: ["An error", "Nothing", "Search quality drops without any warning", "The vectors get longer"], a: 2, why: "The model was trained with those prefixes. Without them it still returns vectors, just worse ones."},
    {q: "The model wrote reference_source as \"[malaria.md]\" and the citation check rejected it. What was the lasting fix?", o: ["Remove the citation check", "Make the schema allow only the exact file names that were sent (an enum)", "Ask the model more politely", "Use a bigger model"], a: 1, why: "Constraining the output makes the mistake impossible; the code check stays as a backup."},
  ],
};

export const up15_6: LessonUpgrade = {
  deepNotes: h`
<h3>Why distance can't tell "unrelated" from "related"</h3>
<p>An embedding measures how similar two texts are in <i>topic and wording</i>, not whether one answers the other. "My tooth aches when I chew" is about pain and eating, so it lands near peptic ulcer and headache. Similarity is a ranking signal, good for ordering candidates, and a weak yes/no signal. That's why serious systems add a <b>reranker</b> (a model that reads the question and a document together and scores how well one answers the other) or ask the main model to decide relevance, as this lab does.</p>

<h3>Keywords still matter</h3>
<p>"I be SS" is two letters that matter enormously. Embeddings can blur short codes like this, while keyword search (BM25) matches them exactly. Hybrid search (lesson 15.2) combines the two. Try adding SQLite's built-in full-text search (FTS5) next to sqlite-vec and merging the two result lists.</p>

<h3>Moving it to Postgres</h3>
<p>If your app already uses Postgres, pgvector does the same job with the same ideas:</p>
<pre>CREATE EXTENSION IF NOT EXISTS vector;
CREATE TABLE guidelines (
  id bigserial PRIMARY KEY, source text UNIQUE, title text,
  content text, version text, embedding vector(768));
CREATE INDEX ON guidelines USING hnsw (embedding vector_cosine_ops);

SELECT source, content, embedding &lt;=&gt; $1 AS distance   -- cosine distance
FROM guidelines ORDER BY embedding &lt;=&gt; $1 LIMIT 3;</pre>
<p>In Java, Spring AI's <code>PgVectorStore</code> with an Ollama embedding model wraps this. Two things to carry over: still add the nomic prefixes, and note that Spring AI's similarity threshold is <i>similarity</i>, roughly 1 minus the cosine distance used here.</p>

<h3>What a real medical version adds</h3>
<ul>
<li>A medical director owns the guidelines and the danger rules, and every change is tested against a fixed set of emergency cases that must all be caught before release.</li>
<li>Every draft stores the guideline versions, model name and settings, so any decision can be traced later.</li>
<li>Evals with real (anonymised, consented) patient messages, in the languages patients actually use, reviewed by clinicians.</li>
<li>Monitoring after launch: how often doctors change or reject drafts, and why (week 22).</li>
</ul>`,
};
