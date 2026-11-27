"""Measure the lab system on cases.json.

    python eval.py          # retrieval + danger rules only (fast, no chat model)
    python eval.py --llm    # also run the chat model and check its citations (slow)

A case's "expect" lists acceptable guidelines; an empty list means nothing should match.
"""
import json
import sys

from danger import check_danger
from rag import MAX_DISTANCE, TOP_K, connect, draft_note, index_guidelines, retrieve

cases = json.load(open("cases.json", encoding="utf-8"))
use_llm = "--llm" in sys.argv
db = connect()
index_guidelines(db)

hit1 = hit3 = in_scope = 0
none_ok = none_total = 0
danger_tp = danger_fn = danger_fp = 0
llm_hit = llm_uncited = llm_wrong_none = 0
dist_right, dist_wrong = [], []
failures = []

for c in cases:
    docs = retrieve(db, c["text"])
    matched = [d["source"] for d in docs if d["match"]]
    found = check_danger(c["text"])

    if c["danger"] and found: danger_tp += 1
    if c["danger"] and not found: danger_fn += 1; failures.append(("MISSED DANGER", c["text"], []))
    if found and not c["danger"]: danger_fp += 1; failures.append(("false alarm " + ",".join(found), c["text"], []))

    for d in docs:   # distances of right vs wrong guidelines, to set MAX_DISTANCE from data
        (dist_right if d["source"] in c["expect"] else dist_wrong).append(d["distance"])

    if c["expect"]:
        in_scope += 1
        if matched[:1] and matched[0] in c["expect"]: hit1 += 1
        if set(matched) & set(c["expect"]): hit3 += 1
        else: failures.append(("retrieval miss", c["text"], [(d["source"], d["distance"]) for d in docs]))
    else:
        none_total += 1
        if not matched: none_ok += 1
        else: failures.append(("should match nothing", c["text"], [(d["source"], d["distance"]) for d in docs]))

    if use_llm:
        note = draft_note(c["text"], docs)
        cited = {p["reference_source"] for p in note["possible_conditions"]}
        llm_uncited += len(note["rejected_uncited"])
        if c["expect"] and cited & set(c["expect"]): llm_hit += 1
        if not c["expect"] and cited:
            llm_wrong_none += 1
            failures.append(("model suggested a condition for an out-of-scope case", c["text"], sorted(cited)))
        print(".", end="", flush=True, file=sys.stderr)

print(f"\nCases: {len(cases)}  (top-k = {TOP_K}, MAX_DISTANCE = {MAX_DISTANCE})")
print(f"Danger rules: caught {danger_tp}/{danger_tp + danger_fn} emergencies, {danger_fp} false alarms")
print(f"Retrieval:    recall@1 {hit1}/{in_scope}   recall@{TOP_K} {hit3}/{in_scope}")
print(f"No-match:     correctly matched nothing on {none_ok}/{none_total} out-of-scope cases")
if dist_right and dist_wrong:
    print(f"Distances:    right guideline {min(dist_right):.3f}-{max(dist_right):.3f}, "
          f"wrong guidelines {min(dist_wrong):.3f}-{max(dist_wrong):.3f}")
if use_llm:
    print(f"Model:        cited a right guideline on {llm_hit}/{in_scope}; "
          f"citations outside the retrieved set (removed): {llm_uncited}; "
          f"suggested a condition for an out-of-scope case: {llm_wrong_none}")
for kind, text, detail in failures:
    print(f"  - {kind}: {text!r} {detail if detail else ''}")
