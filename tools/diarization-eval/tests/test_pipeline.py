"""Every step with the fake adapters: prepare (cut), run, merge, labels, score, report."""

import json
import wave
from pathlib import Path

import pytest
from typer.testing import CliRunner

from omp_eval import audio, cli, report, systems
from omp_eval.manifest import parse_testset
from omp_eval.paths import Paths
from omp_eval.run import merge_runs, run_system

MANIFEST = {
    "meetings": [
        {
            "id": "m1",
            "site_meeting_id": "meeting_1",
            "body": "Board",
            "date": "2026-12-10",
            "audio": {"kind": "archive", "url": "https://archive.org/download/x/x.mp3"},
            "expected_speakers": 3,
            "speaker_count_source": "test",
        }
    ],
    "excerpts": [{"id": "m1-ex", "meeting": "m1", "start": 20, "end": 40, "purpose": "test"}],
}


def write_wav(path: Path, seconds: float, rate: int = 16000) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(rate)
        out.writeframes(bytes(range(256)) * int(seconds * rate * 2 / 256))


@pytest.fixture
def setup(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> tuple[Paths, Path]:
    paths = Paths(tmp_path / "work", tmp_path / "project")
    monkeypatch.setenv("OMP_EVAL_DIR", str(paths.work))
    monkeypatch.setattr(cli.Paths, "default", classmethod(lambda cls: paths))
    monkeypatch.setenv("OMP_WORKER_LOG", str(tmp_path / "no-worker.log"))
    manifest = tmp_path / "testset.json"
    manifest.write_text(json.dumps(MANIFEST))
    folder = paths.audio_dir("m1")
    (folder).mkdir(parents=True)
    (folder / "source").write_bytes(b"fetched")
    write_wav(paths.full_wav("m1"), 60)
    return paths, manifest


def test_cut_is_sample_exact(tmp_path: Path) -> None:
    write_wav(tmp_path / "full.wav", 5)
    audio.cut(tmp_path / "full.wav", tmp_path / "ex.wav", 1.5, 3.0)
    assert audio.wav_seconds(tmp_path / "ex.wav") == 1.5
    with pytest.raises(ValueError):
        audio.cut(tmp_path / "full.wav", tmp_path / "bad.wav", 9, 10)


def test_prepare_reuses_fetched_audio_and_cuts_excerpts(setup: tuple[Paths, Path]) -> None:
    paths, manifest = setup
    testset = parse_testset(json.loads(manifest.read_text()))
    prepared = audio.prepare(testset.meeting("m1"), testset.excerpts_for("m1"), paths)
    assert prepared.seconds == 60
    assert audio.wav_seconds(paths.excerpt_wav("m1-ex")) == 20


def test_whole_pipeline_with_fakes(setup: tuple[Paths, Path]) -> None:
    paths, manifest = setup
    runner = CliRunner()
    for system in ("fake-transcribe", "fake-diarize"):
        result = runner.invoke(cli.app, ["run", system, "--manifest", str(manifest)])
        assert result.exit_code == 0, result.output
    run = json.loads((paths.run_dir("fake-diarize", "m1") / "run.json").read_text())
    assert run["model"]["repo"] == "fake/diarize" and run["speakers"] == 2
    assert run["worker_overlap"] is False and run["machine"]["memory_bytes"]
    assert run["rtf"] is not None and run["peak_memory"]["max_rss_bytes"]

    result = runner.invoke(cli.app, ["merge", "fake-transcribe", "fake-diarize", "--manifest", str(manifest)])
    assert result.exit_code == 0, result.output
    merged = paths.run_dir("fake-transcribe+fake-diarize", "m1")
    trial = json.loads((merged / "trial.json").read_text())
    assert trial[0][1].startswith("Speaker 1: ")
    assert any(row[1].startswith("Speaker 2: ") for row in trial)

    # Hunter's labels for 20-40 s: the reference matches the fake output's turns.
    words = "order please the item is approved."
    labels = "".join(
        f"{start}\t{start + 10}\t{role}: {' '.join((words.split() * 3)[:10])}\n"
        for start, role in ((0, "chair"), (10, "clerk"))
    )
    paths.reference_dir.mkdir(parents=True)
    paths.labels("m1-ex").write_text(labels)
    result = runner.invoke(cli.app, ["labels", "--manifest", str(manifest)])
    assert result.exit_code == 0, result.output
    assert (paths.reference_dir / "m1-ex.rttm").exists()

    result = runner.invoke(
        cli.app, ["score", "--baseline", "fake-transcribe", "--manifest", str(manifest)]
    )
    assert result.exit_code == 0, result.output
    summary = json.loads((paths.results_dir / "summary.json").read_text())
    merged_totals = summary["systems"]["fake-transcribe+fake-diarize"]["totals"]
    assert merged_totals["der"] == 0
    assert merged_totals["speakers_off_by"] == 1
    bars = summary["systems"]["fake-transcribe+fake-diarize"]["bars"]
    assert bars["der"] is True and bars["speakers"] is True and bars["consistency"] is True
    assert summary["systems"]["fake-transcribe"]["bars"]["der"] is None

    result = runner.invoke(cli.app, ["report"])
    assert result.exit_code == 0, result.output
    text = (paths.results_dir / "report.md").read_text()
    assert "`fake-transcribe+fake-diarize`" in text and "m1-ex" in text


def test_bad_labels_fail_the_labels_command(setup: tuple[Paths, Path]) -> None:
    paths, manifest = setup
    paths.reference_dir.mkdir(parents=True)
    paths.labels("m1-ex").write_text("0\t5\tno role here\n")
    result = CliRunner().invoke(cli.app, ["labels", "--manifest", str(manifest)])
    assert result.exit_code == 1
    assert "role" in result.output


def test_run_refuses_when_locked(setup: tuple[Paths, Path]) -> None:
    from omp_eval import safety

    paths, manifest = setup
    testset = parse_testset(json.loads(manifest.read_text()))
    prepared = audio.prepared(testset.meeting("m1"), paths)
    with safety.model_lock(paths.work, "another agent"):
        with pytest.raises(safety.Busy):
            run_system(systems.get("fake-diarize"), prepared, paths.work, paths.run_dir("x", "m1"))


def test_merge_needs_both_parts(tmp_path: Path) -> None:
    with pytest.raises(FileNotFoundError):
        merge_runs(tmp_path / "a", tmp_path / "b", tmp_path / "c", "a+b", "m1")


def test_report_bars_against_baseline() -> None:
    totals = {
        "der": 0.1, "wer": 0.12, "cpwer": 0.2, "tcpwer": 0.16, "rtf": 0.05,
        "peak_footprint_bytes": 10 * 10**9, "memory_bytes": 48 * 2**30,
        "speakers_off_by": 3, "consistent": True,
    }
    bars = report.check_bars(totals, {"totals": {"wer": 0.10, "rtf": 0.03}})
    assert bars == {
        "der": True, "cpwer": False, "tcpwer": True, "wer": False,
        "speakers": False, "consistency": True, "rtf": False, "memory": True,
    }
