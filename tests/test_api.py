"""Tests d'intégration de l'API FastAPI."""

from __future__ import annotations

from fastapi.testclient import TestClient

from src.main import app

client = TestClient(app)


def test_index_returns_html() -> None:
    response = client.get("/")
    assert response.status_code == 200
    assert "Rotations Basket U11" in response.text
    assert "./js/config_codec.js" in response.text
    assert "./manifest.webmanifest" in response.text


def test_static_assets_accessible_at_root() -> None:
    for path in (
        "/css/styles.css",
        "/js/storage.js",
        "/js/config_codec.js",
        "/js/solver.js",
        "/js/timer.js",
        "/js/export.js",
        "/js/app.js",
        "/manifest.webmanifest",
        "/sw.js",
        "/icon.svg",
    ):
        resp = client.get(path)
        assert resp.status_code == 200, f"Échec chargement {path}: {resp.status_code}"


def test_api_solve_success() -> None:
    payload = {
        "players": [
            {"id": "1", "name": "Lucas", "number": "4", "level": "Majeur"},
            {"id": "2", "name": "Noah", "number": "7", "level": "Majeur"},
            {"id": "3", "name": "Léo", "number": "5", "level": "Confirmé"},
            {"id": "4", "name": "Hugo", "number": "9", "level": "Confirmé"},
            {"id": "5", "name": "Adam", "number": "6", "level": "Débutant"},
            {"id": "6", "name": "Jules", "number": "8", "level": "Débutant"},
            {"id": "7", "name": "Tom", "number": "11", "level": "Débutant"},
        ],
        "mode": "hierarchise",
        "max_changements": 1,
        "seed": 123,
    }
    response = client.post("/api/solve", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert len(data["segments"]) == 8
    assert sum(p["units"] for p in data["summary"]) == 48
    assert [p["units"] for p in data["summary"]] == [8, 8, 7, 7, 6, 6, 6]


def test_api_solve_rejects_invalid_player_count() -> None:
    payload = {
        "players": [
            {"name": "Lucas", "level": "Majeur"},
            {"name": "Noah", "level": "Majeur"},
            {"name": "Léo", "level": "Confirmé"},
            {"name": "Hugo", "level": "Confirmé"},
        ],
        "mode": "equilibre",
        "max_changements": 1,
    }
    response = client.post("/api/solve", json=payload)
    assert response.status_code == 422


def test_api_solve_with_intra_level_hierarchy_and_ranks() -> None:
    payload = {
        "players": [
            {"id": "1", "name": "Lucas", "number": "4", "level": "Majeur", "rank": 1},
            {"id": "2", "name": "Noah", "number": "7", "level": "Majeur", "rank": 2},
            {"id": "3", "name": "Léo", "number": "5", "level": "Confirmé", "rank": 1},
            {"id": "4", "name": "Hugo", "number": "9", "level": "Confirmé", "rank": 2},
            {"id": "5", "name": "Adam", "number": "6", "level": "Débutant", "rank": 3},
            {"id": "6", "name": "Jules", "number": "8", "level": "Débutant", "rank": 1},
            {"id": "7", "name": "Tom", "number": "11", "level": "Débutant", "rank": 2},
        ],
        "mode": "equilibre",
        "max_changements": 1,
        "intra_level_hierarchy": True,
        "seed": 42,
    }
    response = client.post("/api/solve", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["meta"]["intra_level_hierarchy"] is True
    units_by_id = {p["id"]: p["units"] for p in data["summary"]}
    # Adam (Débutant rank=3) reçoit 6 unités, Jules (rank=1) et Tom (rank=2) reçoivent 7 unités
    assert units_by_id["5"] == 6
    assert units_by_id["6"] == 7
    assert units_by_id["7"] == 7

    # Mode désactivé
    payload["intra_level_hierarchy"] = False
    response_off = client.post("/api/solve", json=payload)
    assert response_off.status_code == 200
    assert response_off.json()["meta"]["intra_level_hierarchy"] is False
