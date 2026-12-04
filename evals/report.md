# SideraDeck eval report

Mode: **live** · generated 2026-12-04 06:13 UTC by `evals/run_evals.py`

| Metric | Value |
| --- | --- |
| Cases | 37 |
| Pass rate | 97.3% (gate 95%) |
| Numeric hallucination rate | 0.0% |
| Reading-grade compliance | 97.3% |
| Slop / emoji hits | 0 |
| Sentence-length violations | 0 |
| TTFT p50 / p95 | 3103 ms / 8396 ms |
| Failover | PASS: groq off -> workers-ai |

| Tier | Pass rate | Mean FK grade | Target grade |
| --- | --- | --- | --- |
| Explorer | 88.9% | 1.1 | 0-3.5 |
| Cadet | 100.0% | 4.8 | 3-7.5 |
| Scholar | 100.0% | 9.0 | 7-12.5 |
| Astrophysicist | 100.0% | 13.9 | 11-20 |

## Failures

- `id-sun-from-trappist-1e`: FK grade -0.8 outside tier bounds
