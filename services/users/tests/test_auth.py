"""HU-13 and RF-17: registration, login, refresh rotation, logout and login rate limiting."""

import jwt

from tests.conftest import register

SECRET = "test-secret-with-at-least-32-bytes!!"


async def test_register_returns_tokens_and_user(client) -> None:
    body = await register(client)
    assert body["usuario"]["email"] == "ana@example.com"
    assert body["expires_in"] == 900
    claims = jwt.decode(body["access_token"], SECRET, algorithms=["HS256"])
    assert claims["sub"] == body["usuario"]["id"]


async def test_email_is_case_insensitive_and_unique(client) -> None:
    await register(client, email="Ana@Example.com")
    response = await client.post(
        "/auth/register", json={"nombre": "Otra", "email": "ana@example.com", "password": "clave-segura"}
    )
    assert response.status_code == 409


async def test_password_must_have_8_characters(client) -> None:
    response = await client.post(
        "/auth/register", json={"nombre": "Ana", "email": "ana@example.com", "password": "corta"}
    )
    assert response.status_code == 422


async def test_password_is_not_stored_in_plain_text(client, engine) -> None:
    from sqlalchemy import text

    await register(client, password="clave-segura")
    async with engine.connect() as conn:
        stored = (await conn.execute(text("SELECT password_hash FROM usuarios"))).scalar_one()
    assert "clave-segura" not in stored
    assert stored.startswith("$argon2id$")


async def test_login(client) -> None:
    await register(client)
    response = await client.post("/auth/login", json={"email": "ANA@example.com", "password": "clave-segura"})
    assert response.status_code == 200
    assert response.json()["usuario"]["nombre"] == "Ana"


async def test_login_with_wrong_password(client) -> None:
    await register(client)
    response = await client.post("/auth/login", json={"email": "ana@example.com", "password": "incorrecta"})
    assert response.status_code == 401


async def test_login_with_unknown_email_gives_the_same_error(client) -> None:
    response = await client.post("/auth/login", json={"email": "nadie@example.com", "password": "clave-segura"})
    assert response.status_code == 401
    assert response.json()["detail"] == "Correo o contraseña incorrectos"


async def test_rnf23_login_is_blocked_after_5_failures(client) -> None:
    await register(client)
    for _ in range(5):
        await client.post("/auth/login", json={"email": "ana@example.com", "password": "incorrecta"})
    # Even the right password is refused during the block.
    response = await client.post("/auth/login", json={"email": "ana@example.com", "password": "clave-segura"})
    assert response.status_code == 429


async def test_refresh_rotates_the_token(client) -> None:
    first = await register(client)
    second = await client.post("/auth/refresh", json={"refresh_token": first["refresh_token"]})
    assert second.status_code == 200
    assert second.json()["refresh_token"] != first["refresh_token"]

    reused = await client.post("/auth/refresh", json={"refresh_token": first["refresh_token"]})
    assert reused.status_code == 401


async def test_logout_invalidates_the_refresh_token(client) -> None:
    tokens = await register(client)
    assert (await client.post("/auth/logout", json={"refresh_token": tokens["refresh_token"]})).status_code == 204
    response = await client.post("/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
    assert response.status_code == 401
