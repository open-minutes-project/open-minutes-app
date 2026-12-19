"""The site's transcription-worker API."""

from __future__ import annotations

import json
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Any

from omp_transcribe.config import USER_AGENT


class SiteError(RuntimeError):
    """The site answered unexpectedly or couldn't be reached."""


class WorkerRevoked(SiteError):
    """The site no longer accepts this worker's stored credential."""


class LostJob(SiteError):
    """The worker no longer holds the job it was trying to finish."""


@dataclass(frozen=True)
class WorkerIdentity:
    """Who the site says owns a worker credential."""

    id: str
    name: str


def _error_detail(error: urllib.error.HTTPError) -> str:
    try:
        body = error.read().decode(errors="replace")[:1000]
    except OSError:
        return error.reason if isinstance(error.reason, str) else "request failed"
    try:
        parsed = json.loads(body)
        if isinstance(parsed, dict):
            for key in ("message", "error_description", "error"):
                value = parsed.get(key)
                if isinstance(value, str) and value:
                    return value[:300]
    except json.JSONDecodeError:
        pass
    return body.strip()[:300] or "request failed"


class SiteClient:
    """Calls ``/api/transcription-worker/*`` with a dedicated worker token."""

    def __init__(self, base: str, token: str, *, timeout: int = 120) -> None:
        self.base = base.rstrip("/")
        self.token = token
        self.timeout = timeout

    def _request(
        self,
        method: str,
        path: str,
        body: dict[str, Any] | None = None,
    ) -> tuple[int, Any]:
        data = None if body is None else json.dumps(body).encode("utf-8")
        headers = {
            "authorization": f"Bearer {self.token}",
            "accept": "application/json",
            "user-agent": USER_AGENT,
        }
        if data is not None:
            headers["content-type"] = "application/json"
        request = urllib.request.Request(
            f"{self.base}/api/transcription-worker{path}",
            data=data,
            method=method,
            headers=headers,
        )
        try:
            with urllib.request.urlopen(request, timeout=self.timeout) as response:
                text = response.read().decode("utf-8")
                payload = json.loads(text) if text else None
                return int(response.status), payload
        except urllib.error.HTTPError as error:
            detail = _error_detail(error)
            if error.code in {401, 403}:
                raise WorkerRevoked(
                    "The site no longer accepts this worker credential"
                ) from error
            if error.code == 409:
                raise LostJob(detail) from error
            raise SiteError(f"{path} answered {error.code}: {detail}") from error
        except (urllib.error.URLError, TimeoutError, OSError) as error:
            reason = getattr(error, "reason", error)
            raise SiteError(f"Couldn't reach {self.base}: {reason}") from error
        except (json.JSONDecodeError, UnicodeDecodeError) as error:
            raise SiteError("The site returned an invalid response") from error

    def status(self) -> WorkerIdentity:
        """Checks the credential without taking a job."""
        _, payload = self._request("GET", "/status")
        if not isinstance(payload, dict):
            raise SiteError("The site returned an invalid worker status")
        worker_id = payload.get("id")
        name = payload.get("name")
        if not isinstance(worker_id, str) or not isinstance(name, str):
            raise SiteError("The site returned an invalid worker status")
        return WorkerIdentity(id=worker_id, name=name)

    def claim(self) -> dict[str, Any] | None:
        """Takes the oldest waiting job, or returns None when none is waiting."""
        status, job = self._request(
            "POST",
            "/jobs/claim",
            {"capabilities": {"audioSources": ["archive", "youtube"]}},
        )
        if status == 204:
            return None
        if not isinstance(job, dict):
            raise SiteError("The site returned an invalid job")
        return job

    def heartbeat(self, job_id: str) -> None:
        """Extends the lease on a job this worker still holds."""
        self._request("POST", f"/jobs/{job_id}/heartbeat", {})

    def result(
        self,
        job_id: str,
        model: str,
        lines: list[dict[str, Any]],
        *,
        diarizer: str | None = None,
    ) -> Any:
        """Saves the machine transcript for every meeting with the recording.

        Lines may carry a `speaker` number; `diarizer` names the model that
        found the speakers.
        """
        body: dict[str, Any] = {"model": model, "segments": lines}
        if diarizer:
            body["diarizer"] = diarizer
        return self._request("POST", f"/jobs/{job_id}/result", body)[1]

    def fail(self, job_id: str, error: str) -> None:
        """Returns a job after a failure, or marks it failed after its retries."""
        self._request(
            "POST",
            f"/jobs/{job_id}/fail",
            {"error": error[:1000]},
        )
