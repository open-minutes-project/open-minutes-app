"""macOS Keychain storage for the worker's dedicated credential."""

from __future__ import annotations

import subprocess
from collections.abc import Callable

from omp_transcribe.config import KEYCHAIN_ACCOUNT, KEYCHAIN_SERVICE


class KeychainError(RuntimeError):
    """The macOS Keychain couldn't be read or updated."""


Runner = Callable[..., subprocess.CompletedProcess[str]]


class Keychain:
    """Stores one credential item, passing the secret only over stdin."""

    def __init__(
        self,
        *,
        service: str = KEYCHAIN_SERVICE,
        account: str = KEYCHAIN_ACCOUNT,
        runner: Runner = subprocess.run,
    ) -> None:
        self.service = service
        self.account = account
        self.runner = runner

    def get(self) -> str | None:
        """Returns the stored token, or None when the Keychain item is absent."""
        result = self.runner(
            [
                "security",
                "find-generic-password",
                "-a",
                self.account,
                "-s",
                self.service,
                "-w",
            ],
            capture_output=True,
            text=True,
            check=False,
        )
        if result.returncode == 0:
            token = result.stdout.strip()
            return token or None
        message = (result.stderr or "").lower()
        if result.returncode == 44 or "could not be found" in message:
            return None
        raise KeychainError("Couldn't read the worker credential from the macOS Keychain")

    def set(self, token: str) -> None:
        """Adds or replaces the credential without placing it in process arguments."""
        if not token or "\n" in token or "\r" in token:
            raise KeychainError("The worker credential is not a valid token")
        # `security -w` prompts twice through readpassphrase(3) (password and
        # confirmation). A new session has no controlling terminal, so macOS
        # reads both responses from stdin. The token therefore never appears in
        # argv or the process list.
        result = self.runner(
            [
                "security",
                "add-generic-password",
                "-a",
                self.account,
                "-s",
                self.service,
                "-U",
                "-w",
            ],
            input=f"{token}\n{token}\n",
            capture_output=True,
            text=True,
            check=False,
            start_new_session=True,
        )
        if result.returncode != 0:
            raise KeychainError("Couldn't save the worker credential in the macOS Keychain")

    def delete(self) -> bool:
        """Removes the item, returning whether one existed."""
        result = self.runner(
            [
                "security",
                "delete-generic-password",
                "-a",
                self.account,
                "-s",
                self.service,
            ],
            capture_output=True,
            text=True,
            check=False,
        )
        if result.returncode == 0:
            return True
        message = (result.stderr or "").lower()
        if result.returncode == 44 or "could not be found" in message:
            return False
        raise KeychainError("Couldn't remove the worker credential from the macOS Keychain")
