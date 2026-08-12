import keyring

_SERVICE = "finance-tracker"


def store(bank: str, username: str, password: str) -> None:
    """Save credentials to macOS Keychain — never written to disk."""
    keyring.set_password(f"{_SERVICE}/{bank}", "username", username)
    keyring.set_password(f"{_SERVICE}/{bank}", "password", password)


def get(bank: str) -> tuple[str, str] | None:
    """Retrieve credentials from macOS Keychain. Returns None if not stored."""
    username = keyring.get_password(f"{_SERVICE}/{bank}", "username")
    password = keyring.get_password(f"{_SERVICE}/{bank}", "password")
    if username and password:
        return username, password
    return None


def delete(bank: str) -> None:
    """Remove stored credentials for a bank."""
    try:
        keyring.delete_password(f"{_SERVICE}/{bank}", "username")
        keyring.delete_password(f"{_SERVICE}/{bank}", "password")
    except keyring.errors.PasswordDeleteError:
        pass
