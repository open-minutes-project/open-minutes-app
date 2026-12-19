import datetime
from pathlib import Path

import pytest

from omp_eval import safety


def test_lock_allows_one_holder(tmp_path: Path) -> None:
    with safety.model_lock(tmp_path, "first run"):
        assert "first run" in (tmp_path / safety.LOCK_NAME).read_text()
        with pytest.raises(safety.Busy, match="first run"):
            with safety.model_lock(tmp_path, "second run"):
                pass
    with safety.model_lock(tmp_path, "after"):
        pass
    assert (tmp_path / safety.LOCK_NAME).read_text() == ""


LOG = """2026-12-17 16:00:00 Worker started: https://example.org, model m
2026-12-17 16:05:00 Job abc: 1.0 h of audio from https://archive.org/x
2026-12-17 16:06:00 Job abc: chunk 1/6 in 16 s
2026-12-17 16:10:00 Job abc: saved 100 lines to 1 meetings
2026-12-17 17:00:00 Job def: public YouTube video def
2026-12-17 17:01:00 Job def: chunk 1/2 in 16 s
Traceback (most recent call last):
2026-12-17 18:00:00 Worker started: https://example.org, model m
"""


def at(clock: str) -> datetime.datetime:
    return datetime.datetime.fromisoformat(f"2026-12-17 {clock}")


@pytest.mark.parametrize(
    "start, end, busy, lines",
    [
        ("15:00:00", "15:30:00", False, 0),  # Before any job.
        ("16:05:30", "16:07:00", True, 1),  # Mid-job, and it logs during the run.
        ("16:20:00", "16:40:00", False, 0),  # After a saved job.
        ("17:02:00", "17:05:00", True, 0),  # Mid-job, quiet for a few minutes.
        ("17:45:00", "17:50:00", False, 0),  # Quiet too long: the job ended (failed).
        ("16:50:00", "17:00:30", False, 1),  # A job starts during the run.
        ("18:30:00", "18:40:00", False, 0),  # The worker restarted since.
    ],
)
def test_worker_activity(tmp_path: Path, start: str, end: str, busy: bool, lines: int) -> None:
    log = tmp_path / "worker.log"
    log.write_text(LOG)
    activity = safety.worker_activity(log, at(start), at(end))
    assert activity.busy_at_start is busy
    assert len(activity.job_lines) == lines
    assert activity.overlapped is (busy or lines > 0)


def test_missing_log_means_no_overlap(tmp_path: Path) -> None:
    assert not safety.worker_activity(tmp_path / "none.log", at("10:00:00"), at("11:00:00")).overlapped


def test_peak_memory_and_machine_report_something() -> None:
    peak = safety.peak_memory()
    assert peak["max_rss_bytes"] and peak["max_rss_bytes"] > 0
    assert safety.machine()["memory_bytes"]
    assert "normal" in safety.memory_state()
