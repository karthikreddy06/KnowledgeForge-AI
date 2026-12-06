#!/usr/bin/env python3
"""Run the packaged benchmark against an already running KnowledgeForge API."""

import argparse
import json
import time
from pathlib import Path

import httpx


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:8000")
    parser.add_argument("--top-k", type=int, default=5)
    parser.add_argument("--generation-sample", type=int, default=8)
    parser.add_argument("--configuration", action="append", choices=["semantic", "keyword", "hybrid", "hybrid_reranked"])
    parser.add_argument("--output", default="evaluation/results/local")
    parser.add_argument("--timeout", type=int, default=1800, help="Maximum total time to monitor in seconds")
    args = parser.parse_args()
    options = {"top_k": args.top_k, "generation_sample": args.generation_sample}
    if args.configuration:
        options["configurations"] = args.configuration
    with httpx.Client(base_url=args.url, timeout=30, trust_env=False) as client:
        request = client.post("/evaluation/runs", json=options)
        if request.is_error:
            parser.error(request.text)
        run = request.json()
        endpoint = f"/evaluation/runs/{run['id']}"
        previous = None
        cutoff = time.monotonic() + args.timeout
        try:
            while run["status"] in {"queued", "preparing", "running", "cancelling"}:
                if time.monotonic() > cutoff:
                    raise TimeoutError("The benchmark is still active. Check the Evaluation Lab for progress.")
                key = (run["status"], run["completed"])
                if key != previous:
                    print(f"{run['id']}  {key[0]}  {key[1]}/{run['total']}", flush=True)
                previous = key
                time.sleep(2)
                run = client.get(endpoint).raise_for_status().json()
        except KeyboardInterrupt:
            client.post(f"{endpoint}/cancel")
            raise
        if run["status"] != "completed":
            raise SystemExit(f"Benchmark {run['status']}: {run.get('error') or 'see the Evaluation Lab'}")
        prefix = Path(args.output)
        prefix.parent.mkdir(parents=True, exist_ok=True)
        for format in ("json", "csv"):
            payload = client.get(f"{endpoint}/export", params={"format": format}).raise_for_status().content
            target = prefix.with_suffix(f".{format}")
            if format == "json":
                target.write_text(json.dumps(json.loads(payload), indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
            else:
                target.write_bytes(payload)
            print(target)


if __name__ == "__main__":
    main()
