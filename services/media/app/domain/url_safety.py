"""SSRF protection for page reading (spec 003, RNF-14).

Only public http/https URLs on the standard ports are allowed, and every address the host name resolves to
must be a global unicast IP. See specs/003-busqueda-web/plan.md, section 2, for the residual risk.
"""

import asyncio
import ipaddress
import socket
from collections.abc import Awaitable, Callable
from urllib.parse import urlsplit

from app.domain.web_models import UnreadablePageError, UnsafeUrlError

Resolver = Callable[[str, int], Awaitable[list[str]]]

_ALLOWED_PORTS = {"http": 80, "https": 443}
_BLOCKED_SUFFIXES = (".localhost", ".local", ".internal", ".localdomain", ".home.arpa")


async def system_resolver(host: str, port: int) -> list[str]:
    infos = await asyncio.get_running_loop().getaddrinfo(host, port, type=socket.SOCK_STREAM)
    return [str(info[4][0]) for info in infos]


def is_public_ip(address: str) -> bool:
    try:
        ip = ipaddress.ip_address(address.split("%", 1)[0])
    except ValueError:
        return False
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped:
        ip = ip.ipv4_mapped
    # is_global is False for private, loopback, link-local (169.254.169.254), shared (100.64/10),
    # reserved and unspecified ranges; multicast is rejected explicitly.
    return ip.is_global and not ip.is_multicast


async def validate_url(url: str, resolver: Resolver = system_resolver) -> str:
    """Return the URL if it is safe to fetch; raise UnsafeUrlError otherwise."""
    try:
        parts = urlsplit(url.strip())
        port = parts.port
    except ValueError as error:
        raise UnsafeUrlError("URL mal formada") from error

    scheme = parts.scheme.lower()
    if scheme not in _ALLOWED_PORTS:
        raise UnsafeUrlError("Solo se permiten direcciones http o https")
    if parts.username is not None or parts.password is not None:
        raise UnsafeUrlError("La URL no puede llevar usuario ni contraseña")
    if port is not None and port != _ALLOWED_PORTS[scheme]:
        raise UnsafeUrlError("Puerto no permitido")

    host = (parts.hostname or "").rstrip(".").lower()
    if not host or host == "localhost" or host.endswith(_BLOCKED_SUFFIXES):
        raise UnsafeUrlError("Dirección interna")

    try:
        ipaddress.ip_address(host.split("%", 1)[0])
        addresses = [host]
    except ValueError:
        try:
            addresses = await resolver(host, _ALLOWED_PORTS[scheme])
        except OSError as error:
            raise UnreadablePageError("No se encontró el sitio") from error

    if not addresses or not all(is_public_ip(a) for a in addresses):
        raise UnsafeUrlError("La dirección apunta a una red privada")
    return url.strip()
