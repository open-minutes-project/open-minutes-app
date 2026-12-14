from __future__ import annotations

import urllib.error
import urllib.parse

import pytest

from omp_transcribe.device import (
    CLIENT_ID,
    DeviceAuthorization,
    DeviceAuthorizationError,
    DeviceClient,
    Enrollment,
    authorize_and_enroll,
)
from tests.support import FakeResponse, http_error


def form_fields(request: object) -> dict[str, str]:
    data = getattr(request, "data", b"").decode("utf-8")
    return dict(urllib.parse.parse_qsl(data))


def authorization() -> DeviceAuthorization:
    return DeviceAuthorization(
        device_code="device-secret",
        user_code="ABCD2345",
        verification_uri="https://openminutesproject.org/admin/device",
        verification_uri_complete=(
            "https://openminutesproject.org/admin/device?user_code=ABCD2345"
        ),
        expires_in=60,
        interval=5,
    )


def test_request_code_uses_fixed_client_and_parses_response() -> None:
    seen: list[object] = []

    def open_url(request: object, timeout: int = 30) -> FakeResponse:
        seen.append(request)
        assert request.get_header("Content-type") == "application/x-www-form-urlencoded"
        return FakeResponse(
            {
                "device_code": "device-secret",
                "user_code": "ABCD2345",
                "verification_uri": "https://openminutesproject.org/admin/device",
                "verification_uri_complete": "https://openminutesproject.org/admin/device?user_code=ABCD2345",
                "expires_in": 600,
                "interval": 5,
            }
        )

    client = DeviceClient("https://openminutesproject.org", open_url=open_url)
    result = client.request_device_code()
    assert result.user_code == "ABCD2345"
    assert result.interval == 5
    assert form_fields(seen[0]) == {"client_id": CLIENT_ID}
    assert "device-secret" not in repr(result)


def test_poll_honours_pending_slow_down_and_server_interval() -> None:
    outcomes = [
        http_error(400, "authorization_pending"),
        http_error(400, "slow_down"),
        FakeResponse({"access_token": "session-token"}),
    ]
    now = [0.0]
    sleeps: list[float] = []

    def sleep(seconds: float) -> None:
        sleeps.append(seconds)
        now[0] += seconds

    def open_url(_request: object, timeout: int = 30) -> FakeResponse:
        outcome = outcomes.pop(0)
        if isinstance(outcome, Exception):
            raise outcome
        return outcome

    token = DeviceClient("https://openminutesproject.org", open_url=open_url).poll_for_token(
        authorization(), sleep=sleep, clock=lambda: now[0]
    )
    assert token == "session-token"
    assert sleeps == [5.0, 5.0, 10.0]
    assert outcomes == []


@pytest.mark.parametrize(
    ("code", "message"),
    [
        ("access_denied", "denied"),
        ("expired_token", "expired"),
        ("invalid_grant", "no longer valid"),
        ("invalid_client", "doesn't accept"),
    ],
)
def test_poll_reports_terminal_errors(code: str, message: str) -> None:
    def open_url(_request: object, timeout: int = 30) -> FakeResponse:
        raise http_error(400, code)

    now = [0.0]

    def sleep(seconds: float) -> None:
        now[0] += seconds

    with pytest.raises(DeviceAuthorizationError, match=message):
        DeviceClient("https://openminutesproject.org", open_url=open_url).poll_for_token(
            authorization(), sleep=sleep, clock=lambda: now[0]
        )


def test_poll_retries_network_failures_then_succeeds_or_reports() -> None:
    outcomes: list[object] = [
        urllib.error.URLError("offline"),
        urllib.error.URLError("still offline"),
        FakeResponse({"access_token": "session-token"}),
    ]

    def open_url(_request: object, timeout: int = 30) -> FakeResponse:
        outcome = outcomes.pop(0)
        if isinstance(outcome, Exception):
            raise outcome
        return outcome

    now = [0.0]
    warnings: list[str] = []

    def sleep(seconds: float) -> None:
        now[0] += seconds

    token = DeviceClient("https://openminutesproject.org", open_url=open_url).poll_for_token(
        authorization(),
        sleep=sleep,
        clock=lambda: now[0],
        warn=warnings.append,
    )
    assert token == "session-token"
    assert len(warnings) == 2
    assert all("retrying" in warning for warning in warnings)

    def offline(_request: object, timeout: int = 30) -> FakeResponse:
        raise urllib.error.URLError("offline")

    now = [0.0]
    with pytest.raises(DeviceAuthorizationError, match="Couldn't reach"):
        DeviceClient("https://openminutesproject.org", open_url=offline).poll_for_token(
            authorization(), sleep=sleep, clock=lambda: now[0]
        )


def test_authorization_prints_fallback_without_tokens() -> None:
    class FakeDevice:
        def __init__(self) -> None:
            self.opened: list[str] = []

        def request_device_code(self) -> DeviceAuthorization:
            return authorization()

        def poll_for_token(self, *_args: object, **_kwargs: object) -> str:
            self.opened.append("polled")
            return "session-secret"

        def enroll(self, access_token: str, name: str) -> Enrollment:
            assert access_token == "session-secret"
            assert name == "Hunter's Mac"
            return Enrollment(id="worker_1", token="omtw_worker-secret")

    messages: list[str] = []
    opened: list[str] = []
    result = authorize_and_enroll(
        "https://openminutesproject.org",
        "Hunter's Mac",
        client=FakeDevice(),  # type: ignore[arg-type]
        open_browser=lambda url: opened.append(url) or False,
        emit=messages.append,
    )
    text = "\n".join(messages)
    assert result.token == "omtw_worker-secret"
    assert "device-secret" not in text
    assert "session-secret" not in text
    assert "omtw_worker-secret" not in text
    assert "https://openminutesproject.org/admin/device" in text
    assert "ABCD2345" in text
    assert "Couldn't open a browser" in text
    assert opened == [
        "https://openminutesproject.org/admin/device?user_code=ABCD2345"
    ]


def test_enrollment_rejects_bad_credentials_and_does_not_echo_tokens() -> None:
    def unauthorized(_request: object, timeout: int = 30) -> FakeResponse:
        raise http_error(401, "unauthorized", "unauthorized")

    with pytest.raises(DeviceAuthorizationError, match="no longer valid"):
        DeviceClient("https://openminutesproject.org", open_url=unauthorized).enroll(
            "session-secret", "Mac"
        )

    def invalid_token(_request: object, timeout: int = 30) -> FakeResponse:
        return FakeResponse({"id": "worker_1", "token": "not-a-worker-token"})

    with pytest.raises(DeviceAuthorizationError, match="invalid worker credential"):
        DeviceClient("https://openminutesproject.org", open_url=invalid_token).enroll(
            "session-secret", "Mac"
        )

