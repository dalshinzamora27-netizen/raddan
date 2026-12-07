"""RNF-14: reader mode must never fetch internal addresses (SSRF)."""

import pytest

from app.domain.url_safety import is_public_ip, validate_url
from app.domain.web_models import UnreadablePageError, UnsafeUrlError

DNS = {
    "es.wikipedia.org": ["208.80.154.224"],
    "evil.example": ["10.0.0.7"],
    "mixed.example": ["93.184.216.34", "127.0.0.1"],
    "2130706433": ["127.0.0.1"],  # decimal form of 127.0.0.1
    "rebind.example": ["169.254.169.254"],
}


async def fake_resolver(host: str, port: int) -> list[str]:
    if host not in DNS:
        raise OSError("not found")
    return DNS[host]


@pytest.mark.parametrize(
    "url",
    [
        "file:///etc/passwd",
        "ftp://es.wikipedia.org/",
        "gopher://es.wikipedia.org/",
        "javascript:alert(1)",
        "http://localhost/",
        "http://LOCALHOST./admin",
        "http://app.localhost/",
        "http://127.0.0.1/",
        "http://0.0.0.0/",
        "http://[::1]/",
        "http://[::ffff:127.0.0.1]/",
        "http://10.1.2.3/",
        "http://172.16.0.1/",
        "http://192.168.1.1/",
        "http://100.64.0.1/",
        "http://169.254.169.254/latest/meta-data/",
        "http://224.0.0.1/",
        "http://metadata.google.internal/computeMetadata/v1/",
        "http://printer.local/",
        "http://redis:6379/",
        "http://es.wikipedia.org:6379/",
        "https://es.wikipedia.org:8443/",
        "http://user:secret@es.wikipedia.org/",
        "http://evil.example/",
        "http://mixed.example/",
        "http://2130706433/",
        "http://rebind.example/",
        "http://[::1",
    ],
)
async def test_rejects_internal_or_dangerous_urls(url: str) -> None:
    with pytest.raises(UnsafeUrlError):
        await validate_url(url, fake_resolver)


@pytest.mark.parametrize(
    "url",
    ["https://es.wikipedia.org/wiki/Fotos%C3%ADntesis", "http://es.wikipedia.org:80/", "https://93.184.216.34/"],
)
async def test_accepts_public_urls(url: str) -> None:
    assert await validate_url(url, fake_resolver) == url


async def test_unknown_host_is_unreadable_not_unsafe() -> None:
    with pytest.raises(UnreadablePageError):
        await validate_url("https://no-existe.example/", fake_resolver)


@pytest.mark.parametrize(
    ("address", "public"),
    [("8.8.8.8", True), ("2606:4700::1111", True), ("127.0.0.1", False), ("fe80::1%eth0", False), ("x", False)],
)
def test_is_public_ip(address: str, public: bool) -> None:
    assert is_public_ip(address) is public
