"""Favorites (HU-15), history (HU-16), metrics (HU-17) and partitioning (RNF-21)."""

from sqlalchemy import text


async def test_favorites_crud(client, user) -> None:
    headers = user["headers"]
    created = await client.post(
        "/users/me/favorites", json={"tipo": "video", "referencia": "abc", "titulo": "Ceviche"}, headers=headers
    )
    assert created.status_code == 201
    await client.post(
        "/users/me/favorites", json={"tipo": "pagina", "referencia": "https://x.pe", "titulo": "X"}, headers=headers
    )

    listed = (await client.get("/users/me/favorites", headers=headers)).json()
    assert [f["titulo"] for f in listed] == ["X", "Ceviche"]  # most recent first

    assert (await client.delete(f"/users/me/favorites/{created.json()['id']}", headers=headers)).status_code == 204
    assert len((await client.get("/users/me/favorites", headers=headers)).json()) == 1


async def test_saving_the_same_favorite_twice_does_not_duplicate(client, user) -> None:
    for title in ("Título viejo", "Título nuevo"):
        await client.post(
            "/users/me/favorites", json={"tipo": "video", "referencia": "abc", "titulo": title}, headers=user["headers"]
        )
    listed = (await client.get("/users/me/favorites", headers=user["headers"])).json()
    assert [f["titulo"] for f in listed] == ["Título nuevo"]


async def test_invalid_favorite_type(client, user) -> None:
    response = await client.post(
        "/users/me/favorites", json={"tipo": "cancion", "referencia": "a", "titulo": "b"}, headers=user["headers"]
    )
    assert response.status_code == 422


async def _log(client, headers, intent: str, ok: bool, ms: int, text_: str = "frase") -> None:
    response = await client.post(
        "/users/me/commands",
        json={"texto_reconocido": text_, "intencion": intent, "exito": ok, "duracion_ms": ms},
        headers=headers,
    )
    assert response.status_code == 202


async def test_ca16_1_history_lists_the_last_successful_commands(client, user) -> None:
    headers = user["headers"]
    for i in range(7):
        await _log(client, headers, "ayuda", True, 100, f"comando {i}")
    await _log(client, headers, "desconocido", False, 100, "fallido")

    history = (await client.get("/users/me/commands", headers=headers)).json()
    assert len(history) == 5
    assert history[0]["texto_reconocido"] == "comando 6"
    assert all(c["exito"] for c in history)


async def test_ca16_2_delete_history(client, user) -> None:
    await _log(client, user["headers"], "ayuda", True, 100)
    assert (await client.delete("/users/me/commands", headers=user["headers"])).status_code == 204
    assert (await client.get("/users/me/commands", headers=user["headers"])).json() == []


async def test_ca17_1_metrics(client, user) -> None:
    headers = user["headers"]
    for ms in (100, 200, 300):
        await _log(client, headers, "youtube_buscar", True, ms)
    await _log(client, headers, "desconocido", False, 1000)

    metrics = (await client.get("/users/me/metrics", headers=headers)).json()
    assert metrics["total_comandos"] == 4
    assert metrics["tasa_exito"] == 0.75
    assert metrics["mediana_duracion_ms"] == 250
    assert metrics["intenciones_frecuentes"][0] == {"intencion": "youtube_buscar", "total": 3}


async def test_metrics_without_commands(client, user) -> None:
    metrics = (await client.get("/users/me/metrics", headers=user["headers"])).json()
    assert metrics["total_comandos"] == 0
    assert metrics["mediana_duracion_ms"] is None


async def test_ca17_2_metrics_csv(client, user) -> None:
    await _log(client, user["headers"], "ayuda", True, 120, "Raddan, ayuda")
    response = await client.get("/users/me/metrics.csv", headers=user["headers"])
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/csv")
    lines = response.text.strip().splitlines()
    assert lines[0] == "fecha,intencion,exito,duracion_ms,texto"
    assert lines[1].endswith(",ayuda,1,120,\"Raddan, ayuda\"")


async def test_rnf21_commands_are_stored_in_monthly_partitions(client, user, engine) -> None:
    await _log(client, user["headers"], "ayuda", True, 100)
    async with engine.connect() as conn:
        partition = (await conn.execute(text("SELECT tableoid::regclass::text FROM comandos"))).scalar_one()
        partitions = (
            await conn.execute(text("SELECT count(*) FROM pg_inherits WHERE inhparent = 'comandos'::regclass"))
        ).scalar_one()
    assert partition.startswith("comandos_20")  # e.g. comandos_2026_12, not the default partition
    assert partitions >= 12
