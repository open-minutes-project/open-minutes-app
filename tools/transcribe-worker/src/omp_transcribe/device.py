"""RFC 8628 device authorization and enrollment for a transcription worker."""

from __future__ import annotations

import json
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

from omp_transcribe.config import CLIENT_ID, USER_AGENT, normalize_site, validate_worker_name

GRANT_TYPE = "urn:ietf:params:oauth:grant-type:device_code"
SLOW_DOWN_INCREMENT = 5.0
MAX_NETWORK_FAILURES = 5


class DeviceAuthorizationError(RuntimeError):
    """The browser authorization or enrollment could not be completed."""


class _NetworkError(RuntimeError):
    """A transient transport failure while talking to the auth server."""


class _OAuthHttpError(RuntimeError):
    """An OAuth-shaped error response from the auth server."""

    def __init__(self, code: str, description: str, status: int) -> None:
        super().__init__(code)
        self.code = code
        self.description = description
        self.status = status


@dataclass(frozen=True)
class DeviceAuthorization:
    """The one-time codes and timing information returned by /device/code."""

    device_code: str = field(repr=False)
    user_code: str
    verification_uri: str
    verification_uri_complete: str | None
    expires_in: int
    interval: int


@dataclass(frozen=True)
class Enrollment:
    """A newly enrolled worker and its dedicated long-lived token."""

    id: str
    token: str = field(repr=False)


def _oauth_error(error: urllib.error.HTTPError) -> _OAuthHttpError:
    try:
        raw = error.read().decode(errors="replace")[:1000]
        payload = json.loads(raw)
    except (OSError, json.JSONDecodeError):
        payload = {}
    if isinstance(payload, dict):
        code = str(payload.get("error") or "http_error")
        description = str(
            payload.get("error_description") or payload.get("message") or ""
        )[:300]
    else:
        code = "http_error"
        description = ""
    return _OAuthHttpError(code, description, int(error.code))


def _urlopen(request: urllib.request.Request, timeout: int) -> Any:
    return urllib.request.urlopen(request, timeout=timeout)


class DeviceClient:
    """Talks to Better Auth's device endpoints and the enrollment endpoint."""

    def __init__(
        self,
        site: str,
        *,
        timeout: int = 30,
        open_url: Callable[..., Any] = _urlopen,
    ) -> None:
        self.site = normalize_site(site)
        self.timeout = timeout
        self.open_url = open_url

    def _post_form(self, path: str, fields: dict[str, str]) -> dict[str, Any]:
        encoded = urllib.parse.urlencode(fields).encode("utf-8")
        request = urllib.request.Request(
            f"{self.site}/api/auth{path}",
            data=encoded,
            method="POST",
            headers={
                "accept": "application/json",
                "content-type": "application/x-www-form-urlencoded",
                "user-agent": USER_AGENT,
            },
        )
        try:
            with self.open_url(request, timeout=self.timeout) as response:
                text = response.read().decode("utf-8")
                payload = json.loads(text) if text else {}
        except urllib.error.HTTPError as error:
            raise _oauth_error(error) from error
        except (urllib.error.URLError, TimeoutError, OSError) as error:
            raise _NetworkError(f"Couldn't reach {self.site}") from error
        except (json.JSONDecodeError, UnicodeDecodeError) as error:
            raise DeviceAuthorizationError(
                "The site returned an invalid response"
            ) from error
        if not isinstance(payload, dict):
            raise DeviceAuthorizationError("The site returned an invalid device response")
        return payload

    def request_device_code(self) -> DeviceAuthorization:
        """Starts the RFC 8628 device flow and returns the displayed user code."""
        try:
            payload = self._post_form("/device/code", {"client_id": CLIENT_ID})
        except _OAuthHttpError as error:
            if error.code == "invalid_client":
                raise DeviceAuthorizationError(
                    "This site doesn't accept the Open Minutes transcription worker client"
                ) from error
            detail = error.description or error.code
            raise DeviceAuthorizationError(
                f"Couldn't start device authorization: {detail}"
            ) from error
        except _NetworkError as error:
            raise DeviceAuthorizationError(str(error)) from error
        try:
            device_code = str(payload["device_code"])
            user_code = str(payload["user_code"])
            verification_uri = str(payload["verification_uri"])
            complete = payload.get("verification_uri_complete")
            expires_in = int(payload["expires_in"])
            interval = int(payload["interval"])
        except (KeyError, TypeError, ValueError) as error:
            raise DeviceAuthorizationError(
                "The site returned an incomplete device authorization response"
            ) from error
        if not device_code or not user_code or not verification_uri or expires_in <= 0 or interval <= 0:
            raise DeviceAuthorizationError(
                "The site returned an invalid device authorization response"
            )
        return DeviceAuthorization(
            device_code=device_code,
            user_code=user_code,
            verification_uri=verification_uri,
            verification_uri_complete=str(complete) if complete else None,
            expires_in=expires_in,
            interval=interval,
        )

    def _poll_once(self, device_code: str) -> str:
        payload = self._post_form(
            "/device/token",
            {
                "grant_type": GRANT_TYPE,
                "device_code": device_code,
                "client_id": CLIENT_ID,
            },
        )
        token = payload.get("access_token")
        if not isinstance(token, str) or not token:
            raise DeviceAuthorizationError(
                "The site returned an invalid authorization response"
            )
        return token

    def poll_for_token(
        self,
        authorization: DeviceAuthorization,
        *,
        sleep: Callable[[float], None] = time.sleep,
        clock: Callable[[], float] = time.monotonic,
        warn: Callable[[str], None] = lambda _message: None,
    ) -> str:
        """Polls at the server interval until authorization completes or expires."""
        deadline = clock() + authorization.expires_in
        interval = float(authorization.interval)
        network_failures = 0
        while True:
            sleep(interval)
            if clock() >= deadline:
                raise DeviceAuthorizationError(
                    "The code expired before it was approved. Run `omp-transcribe setup` again."
                )
            try:
                return self._poll_once(authorization.device_code)
            except _OAuthHttpError as error:
                if error.code == "authorization_pending":
                    network_failures = 0
                    continue
                if error.code == "slow_down":
                    interval += SLOW_DOWN_INCREMENT
                    network_failures = 0
                    continue
                if error.code == "access_denied":
                    raise DeviceAuthorizationError(
                        "The authorization was denied in the browser"
                    ) from error
                if error.code == "expired_token":
                    raise DeviceAuthorizationError(
                        "The code expired before it was approved. Run `omp-transcribe setup` again."
                    ) from error
                if error.code == "invalid_client":
                    raise DeviceAuthorizationError(
                        "This site doesn't accept the Open Minutes transcription worker client"
                    ) from error
                if error.code == "invalid_grant":
                    raise DeviceAuthorizationError(
                        "The authorization request is no longer valid. Run `omp-transcribe setup` again."
                    ) from error
                detail = error.description or error.code
                raise DeviceAuthorizationError(
                    f"Couldn't finish device authorization: {detail}"
                ) from error
            except _NetworkError as error:
                network_failures += 1
                if network_failures >= MAX_NETWORK_FAILURES:
                    raise DeviceAuthorizationError(
                        "Couldn't reach the site while waiting for approval"
                    ) from error
                warn(
                    f"Couldn't reach the site ({network_failures}/{MAX_NETWORK_FAILURES}); retrying…"
                )

    def enroll(self, access_token: str, name: str) -> Enrollment:
        """Exchanges the one-time Better Auth session for a dedicated worker token."""
        clean_name = validate_worker_name(name)
        request = urllib.request.Request(
            f"{self.site}/api/transcription-worker/enroll",
            data=json.dumps({"name": clean_name}).encode("utf-8"),
            method="POST",
            headers={
                "accept": "application/json",
                "authorization": f"Bearer {access_token}",
                "content-type": "application/json",
                "user-agent": USER_AGENT,
            },
        )
        try:
            with self.open_url(request, timeout=self.timeout) as response:
                payload = json.loads(response.read().decode("utf-8"))
        except urllib.error.HTTPError as error:
            detail = ""
            try:
                body = json.loads(error.read().decode(errors="replace"))
                if isinstance(body, dict):
                    issues = body.get("data", {}).get("issues")
                    if isinstance(issues, list) and issues:
                        detail = str(issues[0])[:200]
                    else:
                        detail = str(body.get("message") or body.get("error_description") or "")[:200]
            except (OSError, json.JSONDecodeError, AttributeError):
                pass
            if error.code in {401, 403}:
                raise DeviceAuthorizationError(
                    "The browser authorization is no longer valid. Run `omp-transcribe setup` again."
                ) from error
            raise DeviceAuthorizationError(
                f"Couldn't enroll this computer: {detail or f'HTTP {error.code}'}"
            ) from error
        except (urllib.error.URLError, TimeoutError, OSError) as error:
            raise DeviceAuthorizationError("Couldn't reach the site to enroll this computer") from error
        except (json.JSONDecodeError, UnicodeDecodeError) as error:
            raise DeviceAuthorizationError(
                "The site returned an invalid enrollment response"
            ) from error
        if not isinstance(payload, dict):
            raise DeviceAuthorizationError("The site returned an invalid enrollment response")
        worker_id = payload.get("id")
        token = payload.get("token")
        if (
            not isinstance(worker_id, str)
            or not worker_id
            or not isinstance(token, str)
            or not token.startswith("omtw_")
        ):
            raise DeviceAuthorizationError("The site returned an invalid worker credential")
        return Enrollment(id=worker_id, token=token)


def authorize_and_enroll(
    site: str,
    name: str,
    *,
    client: DeviceClient | None = None,
    open_browser: Callable[[str], bool] = webbrowser.open,
    emit: Callable[[str], None] = print,
) -> Enrollment:
    """Runs the browser approval flow and returns the new dedicated credential."""
    device = client or DeviceClient(site)
    authorization = device.request_device_code()
    emit("Open this URL in your browser to approve the transcription worker:")
    emit(f"  {authorization.verification_uri}")
    emit("")
    emit("Enter this code if the page asks for it:")
    emit(f"  {authorization.user_code}")
    emit("")
    try:
        opened = open_browser(
            authorization.verification_uri_complete or authorization.verification_uri
        )
    except Exception:  # Browser launch is only a convenience; the URL is printed.
        opened = False
    if not opened:
        emit("Couldn't open a browser automatically. Open the URL above yourself.")
    emit("Waiting for approval…")
    session_token = device.poll_for_token(authorization, warn=emit)
    try:
        return device.enroll(session_token, name)
    finally:
        # Best effort: drop the one-time Better Auth session token as soon as
        # enrollment has returned the dedicated worker credential.
        session_token = ""

