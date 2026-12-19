"""Zoom cloud recording share links: the recording and Zoom's own speaker-labeled transcript.

Same public JSON the ingest Worker reads (`workers/ingest/src/zoom.ts`):
`share-info` gives a play ID, `play/info` gives the media and transcript URLs.
The worker doesn't fetch Zoom, so this exists only for the Happy Valley
reference meeting; the media stays in the working directory.
"""

from __future__ import annotations

import http.cookiejar
import json
import shutil
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

from omp_transcribe.config import USER_AGENT


class ZoomError(RuntimeError):
    """Zoom refused or the recording is gone."""


def _opener() -> urllib.request.OpenerDirector:
    # The media URL wants the cookies the API calls set.
    return urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))


def _api(opener: urllib.request.OpenerDirector, url: str) -> dict[str, Any]:
    request = urllib.request.Request(url, headers={"user-agent": USER_AGENT, "accept": "application/json"})
    with opener.open(request, timeout=60) as response:
        body = json.load(response)
    if not body.get("status") or body.get("result") is None:
        raise ZoomError(body.get("errorMessage") or f"Zoom error {body.get('errorCode')}")
    return body["result"]


def play_info(opener: urllib.request.OpenerDirector, share_url: str) -> tuple[str, dict[str, Any]]:
    """The account origin and Zoom's play info for a share link."""
    origin, _, share_id = share_url.partition("/rec/share/")
    share = _api(opener, f"{origin}/nws/recording/1.0/play/share-info/{share_id}")
    redirect = str(share.get("redirectUrl") or "")
    if not redirect.startswith("/rec/play/"):
        raise ZoomError("Zoom didn't give a play link (passcode required?)")
    query = urllib.parse.urlencode(
        {
            "canPlayFromShare": "true",
            "from": "share_recording_detail",
            "continueMode": "true",
            "componentName": "rec-play",
            "originRequestUrl": share_url,
        }
    )
    play_id = redirect.removeprefix("/rec/play/")
    info = _api(opener, f"{origin}/nws/recording/1.0/play/info/{play_id}?{query}")
    if str(info.get("totalClips", "1")) != "1":
        raise ZoomError("This recording has several clips; only one-clip recordings are supported")
    return origin, info


def _download(opener: urllib.request.OpenerDirector, url: str, origin: str, path: Path) -> None:
    request = urllib.request.Request(url, headers={"user-agent": USER_AGENT, "referer": origin + "/"})
    partial = path.with_name(path.name + ".part")
    with opener.open(request, timeout=300) as response, partial.open("wb") as out:
        shutil.copyfileobj(response, out, 1024 * 1024)
    partial.rename(path)


def fetch_recording(share_url: str, folder: Path) -> Path:
    """Downloads the recording as `zoom.mp4` and Zoom's transcript as `zoom.vtt` (if any)."""
    opener = _opener()
    origin, info = play_info(opener, share_url)
    media = info.get("mp4Url") or info.get("viewMp4Url")
    if not media:
        raise ZoomError("Zoom gave no media URL")
    transcript = info.get("transcriptUrl")
    if transcript:
        _download(opener, urllib.parse.urljoin(origin, transcript), origin, folder / "zoom.vtt")
    target = folder / "zoom.mp4"
    _download(opener, str(media), origin, target)
    return target
