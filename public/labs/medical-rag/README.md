# Local medical RAG lab

Lesson 15.6 of the Delegate course: https://learnai.isuxtech.com/lesson/15-6

A teaching project. It drafts triage notes for a doctor and is not a medical device.
The guideline files are placeholders that no doctor has reviewed.

## Run

```
ollama pull nomic-embed-text
ollama pull qwen2.5:7b        # 8 GB RAM or less: ollama pull llama3.2:3b, then set CHAT_MODEL=llama3.2:3b
pip install sqlite-vec requests
python danger.py              # self-test of the danger rules
python rag.py "Since three days my body dey hot, cold dey catch me and my joints ache"
python eval.py                # rules + search only (fast)
python eval.py --llm          # full pipeline (a few minutes)
```

## Files

- `danger.py`: danger-sign rules, run before anything else
- `rag.py`: indexing, search, the draft note and the citation check
- `eval.py` and `cases.json`: 26 test cases and the scoring
- `guidelines/`: 12 placeholder guidelines, one per condition
