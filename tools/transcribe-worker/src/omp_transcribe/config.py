"""Constants, paths, and the non-secret worker configuration."""

from __future__ import annotations

import json
import os
import re
import tempfile
from dataclasses import asdict, dataclass
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

DEFAULT_SITE = "https://openminutesproject.org"
DEFAULT_MODEL = "mlx-community/cohere-transcribe-2.0-8bit"
CLIENT_ID = "open-minutes-transcription-worker"
LABEL = "org.openminutesproject.transcribe-worker"
KEYCHAIN_SERVICE = LABEL
KEYCHAIN_ACCOUNT = "worker-token"
USER_AGENT = "OpenMinutesTranscribeWorker/2.0 (+https://openminutesproject.org)"
MODEL_NAME = re.compile(r"^[\w.@/:-]+$")


class ConfigError(ValueError):
    """A site address or local configuration value isn't usable."""


@dataclass(frozen=True)
class LocalPaths:
    """Per-user locations for the worker's stable installation and logs."""

    home: Path

    @classmethod
    def for_user(cls, home: Path | None = None) -> LocalPaths:
        """Builds paths for the current user, or a supplied home in tests."""
        return cls(home=(home or Path.home()).resolve())

    @property
    def app_dir(self) -> Path:
        """Stable installation directory outside the checkout and uv caches."""
        return self.home / "Library" / "Application Support" / "OpenMinutes" / "transcribe-worker"

    @property
    def venv_dir(self) -> Path:
        """The persistent virtual environment used by launchd."""
        return self.app_dir / "venv"

    @property
    def executable(self) -> Path:
        """The installed console command."""
        return self.venv_dir / "bin" / "omp-transcribe"

    @property
    def python(self) -> Path:
        """The virtual environment's interpreter."""
        return self.venv_dir / "bin" / "python"

    @property
    def config_file(self) -> Path:
        """The user-only file holding site, name, and models (never a token)."""
        return self.app_dir / "config.json"

    @property
    def launch_agent(self) -> Path:
        """The per-user LaunchAgent property list."""
        return self.home / "Library" / "LaunchAgents" / f"{LABEL}.plist"

    @property
    def log_file(self) -> Path:
        """The persistent worker log."""
        return self.home / "Library" / "Logs" / "OpenMinutes" / "transcribe-worker.log"


@dataclass(frozen=True)
class WorkerConfig:
    """Non-secret settings needed by a worker run."""

    site: str
    name: str
    model: str
    # The speaker-label model, or None to transcribe without labels.
    diarizer: str | None = None


def normalize_site(site: str) -> str:
    """Validates a site URL; only HTTPS and local loopback HTTP are accepted."""
    value = site.strip()
    if not value:
        raise ConfigError("The site URL can't be empty")
    parsed = urlsplit(value)
    host = (parsed.hostname or "").lower()
    loopback = host in {"localhost", "127.0.0.1", "::1"}
    if parsed.scheme not in {"https", "http"} or (parsed.scheme == "http" and not loopback):
        raise ConfigError(
            "Use an HTTPS site URL (HTTP is allowed only for localhost)"
        )
    if parsed.username or parsed.password or parsed.query or parsed.fragment:
        raise ConfigError("The site URL must be an origin without credentials, query, or fragment")
    if parsed.path not in {"", "/"}:
        raise ConfigError("The site URL must be an origin such as https://openminutesproject.org")
    if not host:
        raise ConfigError("The site URL needs a host name")
    netloc = parsed.netloc
    return urlunsplit((parsed.scheme, netloc, "", "", "")).rstrip("/")


def validate_worker_name(name: str) -> str:
    """Trims and checks the display name enrolled for this computer."""
    value = name.strip()
    if not value:
        raise ConfigError("Name the computer, such as “Hunter's Mac”")
    if len(value) > 80:
        raise ConfigError("The computer name must be 80 characters or fewer")
    return value


def validate_model(model: str) -> str:
    """Checks the mlx-audio model name accepted by the site's result API."""
    value = model.strip()
    if not value or len(value) > 200 or not MODEL_NAME.fullmatch(value):
        raise ConfigError("Use an mlx-audio model name such as the default, or test-echo")
    return value


def load_config(path: Path) -> WorkerConfig | None:
    """Reads the non-secret config, returning None if it hasn't been written."""
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
        return WorkerConfig(
            site=normalize_site(str(raw["site"])),
            name=validate_worker_name(str(raw["name"])),
            model=validate_model(str(raw["model"])),
            diarizer=validate_model(str(raw["diarizer"])) if raw.get("diarizer") else None,
        )
    except FileNotFoundError:
        return None
    except (OSError, KeyError, TypeError, json.JSONDecodeError) as error:
        raise ConfigError(f"Couldn't read {path}: {error}") from error


def save_config(path: Path, config: WorkerConfig) -> None:
    """Atomically writes the user-only non-secret config file."""
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    os.chmod(path.parent, 0o700)
    payload = json.dumps(asdict(config), indent=2, sort_keys=True) + "\n"
    fd, temp_name = tempfile.mkstemp(prefix=".config-", dir=path.parent, text=True)
    temp = Path(temp_name)
    try:
        os.fchmod(fd, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(payload)
        temp.replace(path)
        os.chmod(path, 0o600)
    finally:
        temp.unlink(missing_ok=True)
