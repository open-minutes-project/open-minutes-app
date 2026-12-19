"""Shared-Mac safety: one model at a time, memory pressure, the worker's activity, peak memory."""

from __future__ import annotations

import ctypes
import datetime
import errno
import fcntl
import os
import platform
import re
import resource
import shutil
import subprocess
import sys
import time
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from omp_transcribe.config import LocalPaths

LOCK_NAME = "model.lock"
# A worker job that has logged nothing for this long is taken to have ended
# (it logs every 10-minute chunk, which takes well under a minute).
JOB_QUIET_SECONDS = 30 * 60
LOG_LINE = re.compile(r"^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d) (.*)$")
JOB_LINE = re.compile(r"^Job (\S+): (.*)$")
JOB_ENDS = ("saved ", "no longer ours")
NOT_JOB_STATES = ("Worker started", "Stopped.")


class Busy(RuntimeError):
    """Another model run holds the lock, or the Mac isn't ready for one."""


@contextmanager
def model_lock(folder: Path, what: str, *, wait: bool = False) -> Iterator[Path]:
    """Holds the one-heavy-model-at-a-time lock in the working directory.

    The lock is an advisory `flock`, so it is released if the holder dies.
    """
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / LOCK_NAME
    with path.open("a+") as handle:
        try:
            fcntl.flock(handle, fcntl.LOCK_EX | (0 if wait else fcntl.LOCK_NB))
        except OSError as error:
            if error.errno not in (errno.EWOULDBLOCK, errno.EAGAIN, errno.EACCES):
                raise
            handle.seek(0)
            holder = handle.read().strip() or "another process"
            raise Busy(f"Another model run holds {path}: {holder}") from error
        handle.seek(0)
        handle.truncate()
        handle.write(f"pid {os.getpid()} since {now_iso()}: {what}\n")
        handle.flush()
        try:
            yield path
        finally:
            handle.seek(0)
            handle.truncate()
            fcntl.flock(handle, fcntl.LOCK_UN)


def now_iso() -> str:
    """The local time, to the second, with its offset."""
    return datetime.datetime.now().astimezone().isoformat(timespec="seconds")


def memory_state() -> dict[str, Any]:
    """macOS memory pressure (1 normal, 2 warning, 4 critical) and free percentage."""
    if sys.platform != "darwin":
        return {"level": None, "normal": True, "note": "not macOS; not checked"}
    level = int(_sysctl("kern.memorystatus_vm_pressure_level") or 0)
    free = None
    if shutil.which("memory_pressure"):
        out = subprocess.run(
            ["memory_pressure", "-Q"], capture_output=True, text=True, check=False
        ).stdout
        match = re.search(r"free percentage: (\d+)%", out)
        free = int(match.group(1)) if match else None
    return {"level": level, "normal": level == 1, "free_percent": free}


def require_normal_memory() -> dict[str, Any]:
    """Refuses to start a model unless memory pressure is normal."""
    state = memory_state()
    if not state["normal"]:
        raise Busy(f"Memory pressure isn't normal ({state}); try again later")
    return state


def _sysctl(name: str) -> str | None:
    if not shutil.which("sysctl"):
        return None
    result = subprocess.run(["sysctl", "-n", name], capture_output=True, text=True, check=False)
    return result.stdout.strip() or None


def machine() -> dict[str, Any]:
    """The chip, memory and OS a run used."""
    info: dict[str, Any] = {
        "platform": platform.platform(),
        "python": platform.python_version(),
    }
    if sys.platform == "darwin":
        info["chip"] = _sysctl("machdep.cpu.brand_string")
        memory = _sysctl("hw.memsize")
        info["memory_bytes"] = int(memory) if memory else None
        info["macos"] = platform.mac_ver()[0]
    else:
        info["chip"] = platform.processor() or platform.machine()
        try:
            info["memory_bytes"] = os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES")
        except (ValueError, OSError):
            info["memory_bytes"] = None
    return info


@dataclass(frozen=True)
class WorkerActivity:
    """What the transcription worker's log shows for a time window."""

    busy_at_start: bool
    job_lines: list[str]

    @property
    def overlapped(self) -> bool:
        """Whether a worker job ran during the window."""
        return self.busy_at_start or bool(self.job_lines)


def worker_log() -> Path:
    """The installed worker's log file (read only)."""
    return Path(os.environ.get("OMP_WORKER_LOG") or LocalPaths.for_user().log_file)


def worker_activity(
    log: Path, start: datetime.datetime, end: datetime.datetime
) -> WorkerActivity:
    """Reads the worker log for jobs that were running in [start, end] (naive local times)."""
    if not log.exists():
        return WorkerActivity(False, [])
    last_job: tuple[datetime.datetime, str] | None = None
    during: list[str] = []
    for line in log.read_text(errors="replace").splitlines():
        match = LOG_LINE.match(line)
        if not match:
            continue
        when = datetime.datetime.strptime(match.group(1), "%Y-%m-%d %H:%M:%S")
        message = match.group(2)
        if when < start:
            if JOB_LINE.match(message):
                last_job = (when, message)
            elif message.startswith(NOT_JOB_STATES):
                last_job = None
        elif when <= end and JOB_LINE.match(message):
            during.append(line)
    busy = False
    if last_job is not None:
        when, message = last_job
        status = JOB_LINE.match(message)
        ended = status is not None and status.group(2).startswith(JOB_ENDS)
        busy = not ended and (start - when).total_seconds() < JOB_QUIET_SECONDS
    return WorkerActivity(busy, during)


class _RusageInfoV4(ctypes.Structure):
    # struct rusage_info_v4 in <sys/resource.h>: a 16-byte UUID, then 35 64-bit
    # fields. Later versions only append, so spare room keeps a newer kernel safe.
    _fields_ = [("uuid", ctypes.c_uint8 * 16), ("fields", ctypes.c_uint64 * 64)]


# Index of ri_lifetime_max_phys_footprint among rusage_info_v4's 64-bit fields.
_LIFETIME_MAX_FOOTPRINT = 28


def peak_footprint_bytes() -> int | None:
    """This process's peak physical footprint on macOS (what `/usr/bin/time -l` reports)."""
    if sys.platform != "darwin":
        return None
    try:
        libproc = ctypes.CDLL("/usr/lib/libproc.dylib")
        libproc.proc_pid_rusage.argtypes = [ctypes.c_int, ctypes.c_int, ctypes.c_void_p]
        libproc.proc_pid_rusage.restype = ctypes.c_int
        info = _RusageInfoV4()
        if libproc.proc_pid_rusage(os.getpid(), 4, ctypes.byref(info)) != 0:
            return None
        return int(info.fields[_LIFETIME_MAX_FOOTPRINT])
    except OSError:
        return None


def peak_memory() -> dict[str, int | None]:
    """Peak memory by every measure available: footprint, max RSS, MLX and MPS."""
    rss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    out: dict[str, int | None] = {
        "footprint_bytes": peak_footprint_bytes(),
        "max_rss_bytes": rss if sys.platform == "darwin" else rss * 1024,
    }
    mx = sys.modules.get("mlx.core")
    if mx is not None:
        getter = getattr(mx, "get_peak_memory", None) or getattr(
            getattr(mx, "metal", None), "get_peak_memory", None
        )
        out["mlx_peak_bytes"] = int(getter()) if getter else None
    torch = sys.modules.get("torch")
    if torch is not None and getattr(getattr(torch, "backends", None), "mps", None):
        try:
            if torch.backends.mps.is_available():
                out["mps_driver_bytes"] = int(torch.mps.driver_allocated_memory())
        except (AttributeError, RuntimeError):
            pass
    return out


def wall_clock() -> float:
    """A monotonic clock for timings."""
    return time.monotonic()
