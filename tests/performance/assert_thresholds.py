#!/usr/bin/env python3
"""
assert_thresholds.py — JMeter SLA Enforcement
─────────────────────────────────────────────
Parses JMeter JTL results and fails the pipeline if SLAs are breached.
Used as the performance quality gate in Azure DevOps.

Usage:
    python assert_thresholds.py results/results.jtl
    python assert_thresholds.py results/results.jtl --p95 1500 --error-rate 0.5

Exit codes:
    0 — All SLAs passed
    1 — One or more SLAs breached (pipeline fails)
"""

import sys
import csv
import json
import argparse
import statistics
from pathlib import Path
from datetime import datetime
from collections import defaultdict

# ─── CONFIGURABLE SLA THRESHOLDS ─────────────────────────────────────
DEFAULTS = {
    "p95_ms":           2000,   # 95th percentile response time (ms)
    "p99_ms":           5000,   # 99th percentile response time (ms)
    "avg_ms":           800,    # Average response time (ms)
    "error_rate_pct":   1.0,    # Max acceptable error rate (%)
    "min_throughput":   10.0,   # Min requests/sec throughput
}

ANSI = {
    "green":  "\033[92m",
    "red":    "\033[91m",
    "yellow": "\033[93m",
    "bold":   "\033[1m",
    "reset":  "\033[0m",
}

def ok(msg):    print(f"  {ANSI['green']}✔{ANSI['reset']} {msg}")
def fail(msg):  print(f"  {ANSI['red']}✘{ANSI['reset']} {msg}")
def warn(msg):  print(f"  {ANSI['yellow']}⚠{ANSI['reset']} {msg}")


def parse_jtl(filepath: str) -> dict:
    """Parse JMeter JTL CSV file into structured metrics per endpoint."""
    path = Path(filepath)
    if not path.exists():
        print(f"{ANSI['red']}ERROR: Results file not found: {filepath}{ANSI['reset']}")
        sys.exit(1)

    samples_by_label = defaultdict(list)
    total_samples = []

    with open(path, newline='', encoding='utf-8') as f:
        reader = csv.DictReader(f)
        for row in reader:
            try:
                sample = {
                    "elapsed":  int(row.get("elapsed", row.get("Latency", 0))),
                    "success":  row.get("success", row.get("Success", "true")).lower() == "true",
                    "label":    row.get("label", row.get("Label", "unknown")),
                    "bytes":    int(row.get("bytes", 0)),
                    "timestamp": int(row.get("timeStamp", 0)),
                }
                samples_by_label[sample["label"]].append(sample)
                total_samples.append(sample)
            except (ValueError, KeyError):
                continue

    return {
        "by_label": samples_by_label,
        "all":      total_samples,
    }


def compute_metrics(samples: list) -> dict:
    """Compute key performance metrics from a list of samples."""
    if not samples:
        return {}

    elapsed_times = [s["elapsed"] for s in samples]
    error_count   = sum(1 for s in samples if not s["success"])
    elapsed_times.sort()

    def percentile(data, pct):
        if not data:
            return 0
        idx = max(0, int(len(data) * pct / 100) - 1)
        return data[idx]

    # Throughput: requests per second
    timestamps = [s["timestamp"] for s in samples if s["timestamp"] > 0]
    duration_sec = (max(timestamps) - min(timestamps)) / 1000 if len(timestamps) > 1 else 1
    throughput = len(samples) / duration_sec if duration_sec > 0 else 0

    return {
        "count":        len(samples),
        "errors":       error_count,
        "error_rate":   (error_count / len(samples)) * 100,
        "min_ms":       min(elapsed_times),
        "max_ms":       max(elapsed_times),
        "avg_ms":       statistics.mean(elapsed_times),
        "median_ms":    statistics.median(elapsed_times),
        "p90_ms":       percentile(elapsed_times, 90),
        "p95_ms":       percentile(elapsed_times, 95),
        "p99_ms":       percentile(elapsed_times, 99),
        "throughput":   throughput,
    }


def assert_thresholds(metrics: dict, thresholds: dict, label: str = "Overall") -> list:
    """Assert metrics against thresholds. Returns list of failures."""
    failures = []

    checks = [
        ("p95 response time",
         metrics["p95_ms"], thresholds["p95_ms"],
         lambda a, t: a <= t,
         f"{metrics['p95_ms']:.0f}ms (limit: {thresholds['p95_ms']}ms)"),

        ("p99 response time",
         metrics["p99_ms"], thresholds["p99_ms"],
         lambda a, t: a <= t,
         f"{metrics['p99_ms']:.0f}ms (limit: {thresholds['p99_ms']}ms)"),

        ("Average response time",
         metrics["avg_ms"], thresholds["avg_ms"],
         lambda a, t: a <= t,
         f"{metrics['avg_ms']:.0f}ms (limit: {thresholds['avg_ms']}ms)"),

        ("Error rate",
         metrics["error_rate"], thresholds["error_rate_pct"],
         lambda a, t: a <= t,
         f"{metrics['error_rate']:.2f}% (limit: {thresholds['error_rate_pct']}%)"),

        ("Throughput",
         metrics["throughput"], thresholds["min_throughput"],
         lambda a, t: a >= t,
         f"{metrics['throughput']:.1f} req/s (minimum: {thresholds['min_throughput']} req/s)"),
    ]

    for name, actual, threshold, check_fn, display in checks:
        if check_fn(actual, threshold):
            ok(f"[{label}] {name}: {display}")
        else:
            fail(f"[{label}] {name} BREACHED: {display}")
            failures.append(f"{label} — {name}: {display}")

    return failures


def generate_report(data: dict, thresholds: dict) -> tuple[bool, dict]:
    """Run all assertions and generate structured report."""
    all_failures = []
    report = {
        "timestamp":  datetime.utcnow().isoformat() + "Z",
        "thresholds": thresholds,
        "results":    {},
    }

    print(f"\n{ANSI['bold']}{'═' * 60}{ANSI['reset']}")
    print(f"{ANSI['bold']}  BankAPI Performance SLA Report{ANSI['reset']}")
    print(f"  Generated: {report['timestamp']}")
    print(f"{ANSI['bold']}{'═' * 60}{ANSI['reset']}\n")

    # Overall metrics
    overall = compute_metrics(data["all"])
    if overall:
        print(f"{ANSI['bold']}▶ OVERALL ({overall['count']} samples){ANSI['reset']}")
        failures = assert_thresholds(overall, thresholds, "Overall")
        all_failures.extend(failures)
        report["results"]["overall"] = {**overall, "passed": len(failures) == 0}

    # Per-endpoint metrics
    print(f"\n{ANSI['bold']}▶ PER ENDPOINT{ANSI['reset']}")
    for label, samples in sorted(data["by_label"].items()):
        metrics = compute_metrics(samples)
        if not metrics:
            continue
        print(f"\n  Endpoint: {label} ({metrics['count']} samples)")
        failures = assert_thresholds(metrics, thresholds, label)
        all_failures.extend(failures)
        report["results"][label] = {**metrics, "passed": len(failures) == 0}

    return len(all_failures) == 0, report, all_failures


def main():
    parser = argparse.ArgumentParser(description="Assert JMeter SLA thresholds")
    parser.add_argument("jtl_file",       help="Path to JMeter JTL results file")
    parser.add_argument("--p95",          type=int,   default=DEFAULTS["p95_ms"],          help="p95 threshold (ms)")
    parser.add_argument("--p99",          type=int,   default=DEFAULTS["p99_ms"],          help="p99 threshold (ms)")
    parser.add_argument("--avg",          type=int,   default=DEFAULTS["avg_ms"],          help="Average threshold (ms)")
    parser.add_argument("--error-rate",   type=float, default=DEFAULTS["error_rate_pct"],  help="Max error rate (%%)")
    parser.add_argument("--throughput",   type=float, default=DEFAULTS["min_throughput"],  help="Min throughput (req/s)")
    parser.add_argument("--output-json",  type=str,   default=None,                        help="Save report as JSON")
    args = parser.parse_args()

    thresholds = {
        "p95_ms":           args.p95,
        "p99_ms":           args.p99,
        "avg_ms":           args.avg,
        "error_rate_pct":   args.error_rate,
        "min_throughput":   args.throughput,
    }

    data = parse_jtl(args.jtl_file)
    passed, report, failures = generate_report(data, thresholds)

    # Summary
    print(f"\n{ANSI['bold']}{'═' * 60}{ANSI['reset']}")
    if passed:
        print(f"  {ANSI['green']}{ANSI['bold']}ALL SLA CHECKS PASSED ✔{ANSI['reset']}")
    else:
        print(f"  {ANSI['red']}{ANSI['bold']}SLA BREACHES DETECTED ✘{ANSI['reset']}")
        print(f"\n  {ANSI['red']}Failed checks:{ANSI['reset']}")
        for f in failures:
            print(f"    • {f}")
    print(f"{ANSI['bold']}{'═' * 60}{ANSI['reset']}\n")

    # Save JSON report
    if args.output_json:
        report["passed"] = passed
        report["failures"] = failures
        Path(args.output_json).parent.mkdir(parents=True, exist_ok=True)
        with open(args.output_json, "w") as f:
            json.dump(report, f, indent=2, default=str)
        print(f"Report saved: {args.output_json}")

    # Exit 1 to fail the pipeline if any SLA breached
    sys.exit(0 if passed else 1)


if __name__ == "__main__":
    main()
