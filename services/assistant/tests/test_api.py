"""Integration tests for the HTTP API (RF-03)."""

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health() -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "service": "assistant"}


def test_interpret_known_command() -> None:
    response = client.post("/interpret", json={"texto": "Raddan, habla más despacio por favor"})
    assert response.status_code == 200
    assert response.json() == {
        "intencion": "velocidad_voz",
        "parametros": {"direccion": "bajar"},
        "confianza": 1.0,
    }


def test_interpret_unknown_command() -> None:
    response = client.post("/interpret", json={"texto": "hola qué tal"})
    assert response.status_code == 200
    assert response.json()["intencion"] == "desconocido"


def test_interpret_rejects_empty_text() -> None:
    assert client.post("/interpret", json={"texto": ""}).status_code == 422


def test_interpret_rejects_too_long_text() -> None:
    assert client.post("/interpret", json={"texto": "a" * 501}).status_code == 422


def test_interpret_requires_texto_field() -> None:
    assert client.post("/interpret", json={}).status_code == 422


def test_cors_allows_local_frontend() -> None:
    response = client.options(
        "/interpret",
        headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "POST"},
    )
    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"


def test_cors_rejects_unknown_origin() -> None:
    response = client.options(
        "/interpret",
        headers={"Origin": "https://sitio-malicioso.com", "Access-Control-Request-Method": "POST"},
    )
    assert "access-control-allow-origin" not in response.headers
