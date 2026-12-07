"""Profile, preferences (HU-14), account deletion (RNF-24) and authorization (RNF-22)."""

from sqlalchemy import text

from tests.conftest import register


async def test_requests_without_user_header_are_rejected(client) -> None:
    for path in ("/users/me", "/users/me/preferences", "/users/me/favorites", "/users/me/metrics"):
        assert (await client.get(path)).status_code == 401


async def test_invalid_user_header_is_rejected(client) -> None:
    assert (await client.get("/users/me", headers={"X-User-Id": "no-es-un-uuid"})).status_code == 401


async def test_profile(client, user) -> None:
    response = await client.get("/users/me", headers=user["headers"])
    assert response.json()["email"] == "ana@example.com"


async def test_default_preferences(client, user) -> None:
    response = await client.get("/users/me/preferences", headers=user["headers"])
    assert response.json() == {
        "velocidad_voz": 1.0,
        "volumen_defecto": 60,
        "alto_contraste": False,
        "tamano_texto": 20,
    }


async def test_update_preferences(client, user) -> None:
    prefs = {"velocidad_voz": 0.8, "volumen_defecto": 50, "alto_contraste": True, "tamano_texto": 28}
    assert (await client.put("/users/me/preferences", json=prefs, headers=user["headers"])).status_code == 200
    assert (await client.get("/users/me/preferences", headers=user["headers"])).json() == prefs


async def test_preferences_are_validated(client, user) -> None:
    prefs = {"velocidad_voz": 3.0, "volumen_defecto": 50, "alto_contraste": False, "tamano_texto": 20}
    assert (await client.put("/users/me/preferences", json=prefs, headers=user["headers"])).status_code == 422


async def test_rnf24_deleting_the_account_deletes_everything(client, user, engine) -> None:
    headers = user["headers"]
    await client.post(
        "/users/me/favorites", json={"tipo": "video", "referencia": "v1", "titulo": "Video"}, headers=headers
    )
    await client.post(
        "/users/me/commands",
        json={"texto_reconocido": "ayuda", "intencion": "ayuda", "exito": True, "duracion_ms": 300},
        headers=headers,
    )
    assert (await client.delete("/users/me", headers=headers)).status_code == 204

    async with engine.connect() as conn:
        for table in ("usuarios", "preferencias", "favoritos", "comandos", "tokens_renovacion"):
            assert (await conn.execute(text(f"SELECT count(*) FROM {table}"))).scalar_one() == 0


async def test_rnf22_users_only_see_their_own_data(client, user) -> None:
    other = await register(client, email="luis@example.com")
    other_headers = {"X-User-Id": other["usuario"]["id"]}
    created = await client.post(
        "/users/me/favorites", json={"tipo": "video", "referencia": "v1", "titulo": "De Ana"}, headers=user["headers"]
    )

    assert (await client.get("/users/me/favorites", headers=other_headers)).json() == []
    # Luis cannot delete Ana's favorite either.
    response = await client.delete(f"/users/me/favorites/{created.json()['id']}", headers=other_headers)
    assert response.status_code == 404
    assert len((await client.get("/users/me/favorites", headers=user["headers"])).json()) == 1
