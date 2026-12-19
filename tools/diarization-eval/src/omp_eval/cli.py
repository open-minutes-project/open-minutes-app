"""The `omp-eval` command."""

from __future__ import annotations

import datetime
import json
from pathlib import Path
from typing import Annotated

import typer

from omp_eval import audio, report, safety, systems
from omp_eval.formats import write_json
from omp_eval.labels import LabelError, parse_audacity, write_references
from omp_eval.manifest import Meeting, TestSet, load_testset
from omp_eval.paths import Paths
from omp_eval.run import merge_runs, run_system

app = typer.Typer(
    help="Compare speaker-label models on meeting recordings (issue #147).",
    no_args_is_help=True,
    add_completion=False,
)

MeetingsArg = Annotated[
    list[str] | None, typer.Argument(help="Meeting IDs from testset.json; default: all.")
]
ManifestOpt = Annotated[Path | None, typer.Option("--manifest", help="Another testset.json.")]


def _setup(manifest: Path | None) -> tuple[TestSet, Paths]:
    return load_testset(manifest), Paths.default()


def _meetings(testset: TestSet, ids: list[str] | None) -> list[Meeting]:
    return [testset.meeting(i) for i in ids] if ids else list(testset.meetings)


@app.command()
def check() -> None:
    """Shows whether the Mac is ready for a model run: lock, memory, worker."""
    paths = Paths.default()
    lock = paths.work / safety.LOCK_NAME
    holder = lock.read_text().strip() if lock.exists() else ""
    now = datetime.datetime.now()
    activity = safety.worker_activity(safety.worker_log(), now, now)
    typer.echo(f"Working directory: {paths.work}")
    typer.echo(f"Lock: {holder or 'free'}")
    typer.echo(f"Memory: {safety.memory_state()}")
    typer.echo(f"Worker mid-job: {'yes' if activity.busy_at_start else 'no'}")
    typer.echo(f"Machine: {safety.machine()}")


@app.command()
def prepare(meetings: MeetingsArg = None, manifest: ManifestOpt = None) -> None:
    """Fetches audio as the worker does, makes full-length WAVs and cuts excerpt WAVs."""
    testset, paths = _setup(manifest)
    for meeting in _meetings(testset, meetings):
        prepared = audio.prepare(meeting, testset.excerpts_for(meeting.id), paths)
        typer.echo(f"{meeting.id}: {prepared.seconds / 60:.1f} min, {prepared.full_wav}")


@app.command(name="systems")
def list_systems() -> None:
    """Lists the registered model adapters."""
    systems.load_adapters()
    for name in sorted(systems.REGISTRY):
        typer.echo(f"{name}\t{systems.REGISTRY[name]().kind}")


@app.command()
def run(
    system: Annotated[str, typer.Argument(help="A name from `omp-eval systems`.")],
    meetings: MeetingsArg = None,
    wait: Annotated[bool, typer.Option(help="Wait for the model lock instead of failing.")] = False,
    manifest: ManifestOpt = None,
) -> None:
    """Runs one system on whole recordings, under the lock, and records time and memory."""
    testset, paths = _setup(manifest)
    systems.load_adapters()
    adapter = systems.get(system)
    for meeting in _meetings(testset, meetings):
        prepared = audio.prepared(meeting, paths)
        record = run_system(
            adapter, prepared, paths.work, paths.run_dir(system, meeting.id), wait=wait
        )
        overlap = " (worker job overlapped: rerun for a clean timing)" if record["worker_overlap"] else ""
        typer.echo(
            f"{system} on {meeting.id}: {record['wall_seconds']:.1f} s, RTF {record['rtf']}{overlap}"
        )


@app.command()
def merge(
    words: Annotated[str, typer.Argument(help="The transcribing system, such as cohere.")],
    speakers: Annotated[str, typer.Argument(help="The diarizing system, such as pyannote.")],
    name: Annotated[str | None, typer.Option(help="Default: WORDS+SPEAKERS.")] = None,
    meetings: Annotated[list[str] | None, typer.Option("--meeting")] = None,
    manifest: ManifestOpt = None,
) -> None:
    """Gives each transcribed word a speaker and writes the combined system's lines."""
    testset, paths = _setup(manifest)
    name = name or f"{words}+{speakers}"
    done = 0
    for meeting in _meetings(testset, meetings):
        words_dir = paths.run_dir(words, meeting.id)
        speakers_dir = paths.run_dir(speakers, meeting.id)
        if not (words_dir / "run.json").exists() or not (speakers_dir / "run.json").exists():
            continue
        merge_runs(words_dir, speakers_dir, paths.run_dir(name, meeting.id), name, meeting.id)
        done += 1
    typer.echo(f"{name}: merged {done} meetings")


@app.command()
def labels(
    excerpts: Annotated[list[str] | None, typer.Argument(help="Excerpt IDs; default: all labeled.")] = None,
    manifest: ManifestOpt = None,
) -> None:
    """Checks Hunter's Audacity exports and writes RTTM, SegLST and reference text beside them."""
    testset, paths = _setup(manifest)
    chosen = [testset.excerpt(e) for e in excerpts] if excerpts else list(testset.excerpts)
    failed = False
    for excerpt in chosen:
        source = paths.labels(excerpt.id)
        if not source.exists():
            if excerpts:
                typer.echo(f"{excerpt.id}: no {source}", err=True)
                failed = True
            continue
        try:
            parsed = parse_audacity(source.read_text(), offset=excerpt.start, source=str(source))
        except LabelError as error:
            typer.echo(str(error), err=True)
            failed = True
            continue
        write_references(parsed, excerpt.id, paths.reference_dir)
        roles = sorted({label.role for label in parsed})
        typer.echo(f"{excerpt.id}: {len(parsed)} labels, roles {', '.join(roles)}")
    if failed:
        raise typer.Exit(1)


@app.command()
def score(
    baseline: Annotated[str | None, typer.Option(help="The system today's path runs as.")] = "cohere",
    system: Annotated[list[str] | None, typer.Option("--system", help="Default: every run.")] = None,
    manifest: ManifestOpt = None,
) -> None:
    """Scores every run against the references and writes results/summary.json."""
    testset, paths = _setup(manifest)
    summary = report.summarize(testset, paths, baseline, system)
    path = paths.results_dir / "summary.json"
    write_json(summary, path)
    typer.echo(f"Scored {len(summary['systems'])} systems on {len(summary['references'])} excerpts: {path}")


@app.command(name="report")
def write_markdown() -> None:
    """Writes results/report.md from results/summary.json."""
    paths = Paths.default()
    summary = json.loads((paths.results_dir / "summary.json").read_text())
    typer.echo(str(report.write_report(summary, paths.results_dir)))


def main() -> None:
    """Runs the CLI."""
    app()
