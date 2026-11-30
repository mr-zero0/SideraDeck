"""SideraDeck FDE eval harness.

  python evals/run_evals.py --static                      # score the shipped overviews (no network)
  python evals/run_evals.py --live --base-url http://localhost:8788

Live mode needs the API running with EVAL_MODE=1 (see .dev.vars.example) for the failover check.
Writes evals/report.md and exits non-zero when the pass rate is below --min-pass.
"""

from __future__ import annotations

import argparse
import json
import statistics
import sys
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

from checks import AI_CONFIG, BODIES, ROOT, TIERS, Score, score

HERE = Path(__file__).resolve().parent
DISABLE_HEADER = "x-sideradeck-disable-providers"
BYPASS_CACHE_HEADER = "x-sideradeck-bypass-cache"
REQUEST_TIMEOUT_S = 60


def ask(
    base_url: str,
    case: dict,
    disable: str | None = None,
    no_cache: bool = False,
) -> tuple[str, float | None, str | None, str | None, dict | None]:
    """Returns (text, ttft_ms, provider, error, injected). TTFT is measured client-side to the first token event."""
    payload = {"question": case["question"], "selectedBodyId": case["body"], "activePov": "orbital", "ageTierId": case["tier"]}
    if "identify" in case:
        payload.update(activePov="vantage", identify=case["identify"])
    body = json.dumps(payload).encode()
    headers = {"content-type": "application/json", "accept": "text/event-stream"}
    if disable:
        headers[DISABLE_HEADER] = disable
    if no_cache:
        headers[BYPASS_CACHE_HEADER] = "1"
    req = urllib.request.Request(f"{base_url.rstrip('/')}/api/ask", data=body, headers=headers, method="POST")
    t0 = time.perf_counter()
    text, ttft, provider, error, injected, event = "", None, None, None, None, "message"
    try:
        with urllib.request.urlopen(req, timeout=REQUEST_TIMEOUT_S) as res:
            for raw in res:
                line = raw.decode("utf-8").rstrip("\r\n")
                if line.startswith("event:"):
                    event = line[6:].strip()
                elif line.startswith("data:"):
                    data = json.loads(line[5:].strip())
                    if event == "meta":
                        provider = data["provider"]
                        injected = data.get("injected")
                    elif event == "token":
                        if ttft is None:
                            ttft = (time.perf_counter() - t0) * 1000
                        text += data["t"]
                    elif event == "error":
                        error = data["message"]
                elif line == "":
                    event = "message"
    except Exception as e:  # network errors are recorded as case failures, not crashes
        error = str(e)
    return text, ttft, provider, error, injected


def run_live(base_url: str, no_cache: bool = False, delay: float = 0.0) -> tuple[list[Score], dict]:
    cases = json.loads((HERE / "dataset.json").read_text(encoding="utf-8"))["cases"]
    scores = []
    for i, c in enumerate(cases):
        if delay > 0 and i > 0:
            time.sleep(delay)
        text, ttft, provider, error, injected = ask(base_url, c, no_cache=no_cache)
        s = score(c["id"], c["body"], c["tier"], text, injected if "identify" in c else None)
        s.ttft_ms, s.provider, s.error = ttft, provider, error or (None if text else "empty answer")
        scores.append(s)
        print(f"{'PASS' if s.passed else 'FAIL'} {c['id']:<24} {provider or '-':<10} {ttft or 0:>7.0f} ms  {'; '.join(s.reasons)}")

    # Failover: switch the primary off and expect a different provider to answer.
    if delay > 0:
        time.sleep(delay)
    primary = scores[0].provider if scores and scores[0].provider else "groq"
    probe = dict(cases[0], question=cases[0]["question"] + " (failover probe)")
    _, _, fallback, err, _ = ask(base_url, probe, disable=primary, no_cache=no_cache)
    failover = {"disabled": primary, "answered_by": fallback, "ok": err is None and fallback not in (None, primary)}
    return scores, failover


def run_static() -> list[Score]:
    overviews = json.loads((ROOT / "src" / "data" / "overviews.json").read_text(encoding="utf-8"))["entries"]
    scores = []
    for body_id in BODIES:
        for tier_id in TIERS:
            entry = overviews.get(body_id, {}).get(tier_id)
            s = score(f"{body_id}/{tier_id}", body_id, tier_id, entry["text"] if entry else "")
            if not entry:
                s.error = "missing overview"
            scores.append(s)
    return scores


def pct(n: int, d: int) -> str:
    return f"{(100 * n / d):.1f}%" if d else "n/a"


def report(scores: list[Score], mode: str, failover: dict | None, min_pass: float) -> tuple[str, float]:
    n = len(scores)
    passed = sum(s.passed for s in scores)
    ttfts = sorted(s.ttft_ms for s in scores if s.ttft_ms is not None)
    p = lambda q: f"{statistics.quantiles(ttfts, n=100)[q - 1]:.0f} ms" if len(ttfts) >= 2 else "n/a"  # noqa: E731
    rows = [
        ("Cases", str(n)),
        ("Pass rate", f"{pct(passed, n)} (gate {min_pass:.0%})"),
        ("Numeric hallucination rate", pct(sum(bool(s.ungrounded) for s in scores), n)),
        ("Reading-grade compliance", pct(sum(s.grade_ok for s in scores), n)),
        ("Slop / emoji hits", str(sum(len(s.slop) for s in scores))),
        ("Sentence-length violations", str(sum(s.long_sentences for s in scores))),
        ("TTFT p50 / p95", f"{p(50)} / {p(95)}" if mode == "live" else "n/a (static)"),
    ]
    if failover:
        rows.append(("Failover", f"{'PASS' if failover['ok'] else 'FAIL'}: {failover['disabled']} off -> {failover['answered_by']}"))
    by_tier = [
        (t["label"], pct(sum(s.passed for s in scores if s.tier == t["id"]), sum(1 for s in scores if s.tier == t["id"])),
         f"{statistics.mean([s.grade for s in scores if s.tier == t['id']] or [0]):.1f}", f"{t['readingGrade']['min']}-{t['readingGrade']['max']}")
        for t in AI_CONFIG["tiers"]
    ]
    lines = [
        "# SideraDeck eval report",
        "",
        f"Mode: **{mode}** · generated {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')} by `evals/run_evals.py`",
        "",
        "| Metric | Value |",
        "| --- | --- |",
        *[f"| {k} | {v} |" for k, v in rows],
        "",
        "| Tier | Pass rate | Mean FK grade | Target grade |",
        "| --- | --- | --- | --- |",
        *[f"| {a} | {b} | {c} | {d} |" for a, b, c, d in by_tier],
        "",
    ]
    failures = [s for s in scores if not s.passed]
    if failures:
        lines += ["## Failures", "", *[f"- `{s.case_id}`: {'; '.join(s.reasons)}" for s in failures], ""]
    return "\n".join(lines), passed / n if n else 0.0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    mode = ap.add_mutually_exclusive_group(required=True)
    mode.add_argument("--static", action="store_true", help="score src/data/overviews.json")
    mode.add_argument("--live", action="store_true", help="call /api/ask for every dataset case")
    ap.add_argument("--base-url", default="http://localhost:8788")
    ap.add_argument("--no-cache", action="store_true", help="bypass server answer cache (needs EVAL_MODE=1)")
    ap.add_argument("--delay", type=float, default=0.0, help="seconds to wait between live requests")
    ap.add_argument("--min-pass", type=float, default=0.95)
    ap.add_argument("--out", type=Path, default=HERE / "report.md")
    args = ap.parse_args()

    if args.live:
        scores, failover = run_live(args.base_url, args.no_cache, args.delay)
    else:
        scores, failover = run_static(), None
    md, rate = report(scores, "live" if args.live else "static", failover, args.min_pass)
    args.out.write_text(md, encoding="utf-8")
    print(md)
    ok = rate >= args.min_pass and (failover is None or failover["ok"])
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
