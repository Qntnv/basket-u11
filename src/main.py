"""Serveur FastAPI pour l'application de rotations Basket U11 (4 contre 4)."""

from __future__ import annotations

from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from src.engine.rotation_solver import solve_rotations

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"


class PlayerInput(BaseModel):
    """Données d'un joueur présent sur la feuille de match."""

    id: str | None = None
    name: str = Field(..., min_length=1, max_length=40)
    number: str | None = Field(default="", max_length=4)
    level: Literal["Majeur", "Confirmé", "Débutant"]
    rank: int | None = Field(default=None, ge=1, le=20)


class SolveRequest(BaseModel):
    """Requête de calcul du planning de rotations."""

    players: list[PlayerInput] = Field(..., min_length=5, max_length=8)
    mode: Literal["equilibre", "hierarchise"] = "equilibre"
    max_changements: Literal[1, 2] = 1
    intra_level_hierarchy: bool = True
    seed: int | None = None


app = FastAPI(
    title="Rotations Basket U11",
    description="Générateur et suivi de rotations de match U11 (4 contre 4)",
    version="2.0.0",
)


@app.post("/api/solve")
def api_solve(payload: SolveRequest) -> dict:
    """Calcule les rotations pour l'effectif présent (optionnel, calcul local par défaut)."""
    try:
        players_data = [player.model_dump() for player in payload.players]
        return solve_rotations(
            players=players_data,
            mode=payload.mode,
            max_changements=payload.max_changements,
            seed=payload.seed,
            intra_level_hierarchy=payload.intra_level_hierarchy,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


# Compatibilité /static + racine statique identique au déploiement GitHub Pages
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")
app.mount("/", StaticFiles(directory=str(STATIC_DIR), html=True), name="root")
