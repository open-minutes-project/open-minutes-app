"""Scores every system run against the references and reports them against #147's bars."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from omp_eval.kit import reference_labels
from omp_eval.manifest import TestSet
from omp_eval.paths import Paths
from omp_eval.run import read_outputs, read_run
from omp_eval.scoring import consistency, score_excerpt

GIB = 1024**3

# The starting bars from #147, to adjust once the baseline is in.
BARS = {
    "der": "DER under 15% on the excerpts",
    "cpwer": "cpWER within 5 points of plain WER",
    "tcpwer": "tcpWER within 5 points of plain WER",
    "wer": "WER no more than 1 point worse than the baseline",
    "speakers": "Speaker count off by 2 or fewer",
    "consistency": "Each person keeps one ID across a meeting",
    "rtf": "Whole pipeline no more than 25% slower than the baseline",
    "memory": "Leaves at least 4 GB free",
}
DER_BAR = 0.15
GAP_BAR = 0.05
WER_SLACK = 0.01
SPEAKER_SLACK = 2
RTF_SLACK = 1.25
FREE_BYTES = 4 * 10**9


def _rate(parts: list[dict[str, float]], errors: str, total: str) -> float | None:
    length = sum(p[total] for p in parts)
    return sum(p[errors] for p in parts) / length if length else None


def _der_errors(part: dict[str, float]) -> float:
    return part["missed"] + part["false_alarm"] + part["confusion"]


def score_system(system: str, testset: TestSet, paths: Paths) -> dict[str, Any] | None:
    """Scores one system on every excerpt that has hand labels."""
    excerpts: list[dict[str, Any]] = []
    meetings: dict[str, Any] = {}
    for meeting in testset.meetings:
        folder = paths.run_dir(system, meeting.id)
        if not (folder / "run.json").exists():
            continue
        run = read_run(folder)
        words, turns = read_outputs(folder, meeting.id)
        mappings = []
        for excerpt in testset.excerpts_for(meeting.id):
            label_file = paths.labels(excerpt.id)
            if not label_file.exists():
                continue
            labels = reference_labels(excerpt, paths)
            scored = score_excerpt(labels, words, turns, excerpt.start, excerpt.end, excerpt.id)
            scored["meeting"] = meeting.id
            if "role_map" in scored:
                mappings.append(scored["role_map"])
            excerpts.append(scored)
        entry: dict[str, Any] = {
            "wall_seconds": run.get("wall_seconds"),
            "audio_seconds": run.get("audio_seconds"),
            "rtf": run.get("rtf"),
            "peak_footprint_bytes": (run.get("peak_memory") or {}).get("footprint_bytes"),
            "memory_bytes": (run.get("machine") or {}).get("memory_bytes"),
            "worker_overlap": run.get("worker_overlap", False),
        }
        if turns is not None:
            found = len({t.speaker for t in turns})
            entry["speakers"] = {
                "found": found,
                "expected": meeting.expected_speakers,
                "off_by": abs(found - meeting.expected_speakers),
            }
            if mappings:
                entry["consistency"] = consistency(mappings).as_dict()
        meetings[meeting.id] = entry
    if not meetings:
        return None

    diarized = [e["diarization"] for e in excerpts if "diarization" in e]
    wer = [e["wer"] for e in excerpts if "wer" in e]
    cp = [e["cpwer"] for e in excerpts if "cpwer" in e]
    tcp = [e["tcpwer"] for e in excerpts if "tcpwer" in e]
    der_total = sum(p["total"] for p in diarized)
    timed = [m for m in meetings.values() if m["wall_seconds"] and m["audio_seconds"]]
    audio = sum(m["audio_seconds"] for m in timed)
    peaks = [m["peak_footprint_bytes"] for m in meetings.values() if m["peak_footprint_bytes"]]
    totals: dict[str, Any] = {
        "der": sum(_der_errors(p) for p in diarized) / der_total if der_total else None,
        "wer": _rate(wer, "errors", "length"),
        "cpwer": _rate(cp, "errors", "length"),
        "tcpwer": _rate(tcp, "errors", "length"),
        "rtf": sum(m["wall_seconds"] for m in timed) / audio if audio else None,
        "peak_footprint_bytes": max(peaks) if peaks else None,
        "memory_bytes": next((m["memory_bytes"] for m in meetings.values() if m["memory_bytes"]), None),
        "speakers_off_by": max(
            (m["speakers"]["off_by"] for m in meetings.values() if "speakers" in m), default=None
        ),
        "consistent": None
        if not any("consistency" in m for m in meetings.values())
        else all(m["consistency"]["consistent"] for m in meetings.values() if "consistency" in m),
        "worker_overlap": any(m["worker_overlap"] for m in meetings.values()),
        "excerpts_scored": len(excerpts),
    }
    return {"system": system, "totals": totals, "meetings": meetings, "excerpts": excerpts}


def check_bars(totals: dict[str, Any], baseline: dict[str, Any] | None) -> dict[str, bool | None]:
    """Each bar: True if met, False if missed, None if this system can't be measured on it."""

    def gap(name: str) -> bool | None:
        if totals[name] is None or totals["wer"] is None:
            return None
        return totals[name] - totals["wer"] <= GAP_BAR

    base = (baseline or {}).get("totals", {})
    peak, memory = totals["peak_footprint_bytes"], totals["memory_bytes"]
    return {
        "der": None if totals["der"] is None else totals["der"] < DER_BAR,
        "cpwer": gap("cpwer"),
        "tcpwer": gap("tcpwer"),
        "wer": None
        if totals["wer"] is None or base.get("wer") is None
        else totals["wer"] <= base["wer"] + WER_SLACK,
        "speakers": None
        if totals["speakers_off_by"] is None
        else totals["speakers_off_by"] <= SPEAKER_SLACK,
        "consistency": totals["consistent"],
        "rtf": None
        if totals["rtf"] is None or not base.get("rtf")
        else totals["rtf"] <= base["rtf"] * RTF_SLACK,
        "memory": None if not peak or not memory else memory - peak >= FREE_BYTES,
    }


def summarize(
    testset: TestSet, paths: Paths, baseline: str | None, systems: list[str] | None = None
) -> dict[str, Any]:
    """Scores every system that has runs; the baseline's WER and RTF anchor two bars."""
    names = systems or sorted(p.name for p in paths.runs().glob("*") if p.is_dir())
    scored = {name: s for name in names if (s := score_system(name, testset, paths))}
    base = scored.get(baseline) if baseline else None
    for entry in scored.values():
        entry["bars"] = check_bars(entry["totals"], base)
    return {
        "baseline": baseline,
        "bars": BARS,
        "references": sorted(
            e.id for e in testset.excerpts if paths.labels(e.id).exists()
        ),
        "systems": scored,
    }


def _pct(value: float | None) -> str:
    return "–" if value is None else f"{value * 100:.1f}%"


def _mark(ok: bool | None) -> str:
    return "" if ok is None else (" ✓" if ok else " ✗")


def markdown(summary: dict[str, Any]) -> str:
    """The summary as markdown tables: systems against the bars, then each excerpt."""
    out = [
        "# Speaker-label results",
        "",
        f"Baseline: `{summary['baseline'] or 'none'}`. "
        f"Excerpts with references: {len(summary['references'])}. "
        "✓ meets the bar, ✗ misses it; – can't be measured for that system.",
        "",
        "| System | DER | WER | cpWER | tcpWER | Speakers off by | One ID per person | RTF | Peak memory | Worker overlap |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ]
    for name, entry in summary["systems"].items():
        t, b = entry["totals"], entry["bars"]
        peak = t["peak_footprint_bytes"]
        speakers = "–" if t["speakers_off_by"] is None else str(t["speakers_off_by"])
        consistent = "–" if t["consistent"] is None else ("yes" if t["consistent"] else "no")
        rtf = "–" if t["rtf"] is None else f"{t['rtf']:.4f}"
        memory = "–" if not peak else f"{peak / GIB:.1f} GiB"
        cells = [
            f"`{name}`",
            _pct(t["der"]) + _mark(b["der"]),
            _pct(t["wer"]) + _mark(b["wer"]),
            _pct(t["cpwer"]) + _mark(b["cpwer"]),
            _pct(t["tcpwer"]) + _mark(b["tcpwer"]),
            speakers + _mark(b["speakers"]),
            consistent + _mark(b["consistency"]),
            rtf + _mark(b["rtf"]),
            memory + _mark(b["memory"]),
            "yes, rerun" if t["worker_overlap"] else "no",
        ]
        out.append("| " + " | ".join(cells) + " |")
    out += ["", "Bars (#147):", ""]
    out += [f"- {text}" for text in summary["bars"].values()]
    rows = [
        (name, e)
        for name, entry in summary["systems"].items()
        for e in entry["excerpts"]
    ]
    if rows:
        out += [
            "",
            "## By excerpt",
            "",
            "| System | Excerpt | DER | Missed | False alarm | Confusion | Purity | Coverage | WER | cpWER | tcpWER |",
            "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
        ]
        for name, e in rows:
            d = e.get("diarization")

            def part(key: str, d: dict[str, float] | None = d) -> str:
                return "–" if d is None else _pct(d[key] / d["total"] if d["total"] else None)

            out.append(
                f"| `{name}` | {e['excerpt']} | {_pct(d['der']) if d else '–'} | {part('missed')}"
                f" | {part('false_alarm')} | {part('confusion')}"
                f" | {_pct(d['purity']) if d else '–'} | {_pct(d['coverage']) if d else '–'}"
                f" | {_pct(e['wer']['wer']) if 'wer' in e else '–'}"
                f" | {_pct(e['cpwer']['cpwer']) if 'cpwer' in e else '–'}"
                f" | {_pct(e['tcpwer']['tcpwer']) if 'tcpwer' in e else '–'} |"
            )
    return "\n".join(out) + "\n"


def write_report(summary: dict[str, Any], folder: Path) -> Path:
    """Writes report.md beside summary.json."""
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / "report.md"
    path.write_text(markdown(summary))
    return path


def cost_summary(testset: TestSet, paths: Paths, system: str) -> dict[str, Any]:
    """Time, RTF and peak memory per meeting for one system, from each run.json."""
    rows: list[dict[str, Any]] = []
    for meeting in testset.meetings:
        folder = paths.run_dir(system, meeting.id)
        if not (folder / "run.json").exists():
            continue
        run = read_run(folder)
        peak = run.get("peak_memory") or {}
        rows.append(
            {
                "meeting": meeting.id,
                "audio_seconds": run["audio_seconds"],
                "wall_seconds": run["wall_seconds"],
                "rtf": run["rtf"],
                "peak_footprint_bytes": peak.get("footprint_bytes"),
                "mlx_peak_bytes": peak.get("mlx_peak_bytes"),
                "worker_overlap": run.get("worker_overlap", False),
                "started_at": run.get("started_at"),
            }
        )
    first = read_run(paths.run_dir(system, rows[0]["meeting"])) if rows else {}
    audio = sum(r["audio_seconds"] for r in rows)
    wall = sum(r["wall_seconds"] for r in rows)
    return {
        "system": system,
        "model": first.get("model"),
        "settings": first.get("settings"),
        "machine": first.get("machine"),
        "meetings": rows,
        "total": {
            "audio_seconds": round(audio, 3),
            "wall_seconds": round(wall, 3),
            "rtf": round(wall / audio, 5) if audio else None,
            "peak_footprint_bytes": max((r["peak_footprint_bytes"] or 0 for r in rows), default=None),
        },
    }


def cost_markdown(summary: dict[str, Any]) -> str:
    """A cost summary as a markdown table."""
    out = [
        "| Meeting | Audio | Wall time | RTF | Peak footprint | MLX peak | Worker overlap |",
        "| --- | --- | --- | --- | --- | --- | --- |",
    ]
    for r in summary["meetings"]:
        mlx = r["mlx_peak_bytes"]
        out.append(
            f"| {r['meeting']} | {r['audio_seconds'] / 60:.1f} min | {r['wall_seconds']:.1f} s"
            f" | {r['rtf']:.4f} | {(r['peak_footprint_bytes'] or 0) / GIB:.1f} GiB"
            f" | {'–' if not mlx else f'{mlx / GIB:.1f} GiB'} | {'yes' if r['worker_overlap'] else 'no'} |"
        )
    t = summary["total"]
    if summary["meetings"]:
        out.append(
            f"| **All** | {t['audio_seconds'] / 60:.1f} min | {t['wall_seconds']:.1f} s"
            f" | {t['rtf']:.4f} | {(t['peak_footprint_bytes'] or 0) / GIB:.1f} GiB | | |"
        )
    return "\n".join(out) + "\n"
