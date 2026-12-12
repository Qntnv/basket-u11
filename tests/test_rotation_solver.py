"""Tests unitaires pour le moteur de calcul des rotations Basket U11."""

from __future__ import annotations

import pytest

from src.engine.rotation_solver import compute_targets, solve_rotations


def make_roster(majeurs: int, confirmes: int, debutants: int) -> list[dict]:
    players: list[dict] = []
    idx = 1
    for _ in range(majeurs):
        players.append({"id": f"p-{idx}", "name": f"Maj{idx}", "number": str(idx), "level": "Majeur"})
        idx += 1
    for _ in range(confirmes):
        players.append({"id": f"p-{idx}", "name": f"Conf{idx}", "number": str(idx), "level": "Confirmé"})
        idx += 1
    for _ in range(debutants):
        players.append({"id": f"p-{idx}", "name": f"Deb{idx}", "number": str(idx), "level": "Débutant"})
        idx += 1
    return players


def assert_valid_solution(players: list[dict], result: dict, mode: str) -> None:
    segments = result["segments"]
    summary = result["summary"]

    assert len(segments) == 8
    assert [s["id"] for s in segments] == ["P1", "P2", "P3", "P4", "P5a", "P5b", "P6a", "P6b"]

    # 1. Exactement 4 joueurs par segment et aucun doublon
    on_court_sets: dict[str, set[str]] = {}
    for seg in segments:
        court_ids = [p["id"] for p in seg["on_court"]]
        bench_ids = [p["id"] for p in seg["bench"]]
        assert len(court_ids) == 4
        assert len(set(court_ids)) == 4
        assert len(court_ids) + len(bench_ids) == len(players)
        assert set(court_ids).isdisjoint(set(bench_ids))
        on_court_sets[seg["id"]] = set(court_ids)

    # 2. Somme totale des temps = 120 minutes (48 unités)
    total_units = sum(p["units"] for p in summary)
    total_minutes = sum(p["minutes"] * 60 + p["seconds"] for p in summary) / 60
    assert total_units == 48
    assert total_minutes == 120.0

    # Cibles respectées
    expected_targets = compute_targets(players, mode)
    assert [p["units"] for p in summary] == expected_targets

    # 3. Règle stricte du banc : jamais 2 périodes complètes consécutives sur le banc
    all_ids = {p["id"] for p in players}
    assert (on_court_sets["P1"] | on_court_sets["P2"]) == all_ids
    assert (on_court_sets["P2"] | on_court_sets["P3"]) == all_ids
    assert (on_court_sets["P3"] | on_court_sets["P4"]) == all_ids
    assert (on_court_sets["P4"] | on_court_sets["P5a"] | on_court_sets["P5b"]) == all_ids
    assert (
        on_court_sets["P5a"]
        | on_court_sets["P5b"]
        | on_court_sets["P6a"]
        | on_court_sets["P6b"]
    ) == all_ids

    # 4. Équilibre Majeurs / Débutants sur le parquet
    nb_majeurs = sum(1 for p in players if p["level"] == "Majeur")
    nb_debutants = sum(1 for p in players if p["level"] == "Débutant")
    deb_units_after_p4 = sum(
        max(0, t - 4)
        for p, t in zip(players, expected_targets)
        if p["level"] == "Débutant"
    )
    for seg in segments:
        maj_on = sum(1 for p in seg["on_court"] if p["level"] == "Majeur")
        deb_on = sum(1 for p in seg["on_court"] if p["level"] == "Débutant")
        if nb_majeurs >= 2:
            assert maj_on >= 1
        if nb_debutants >= 3 and len(players) - nb_debutants >= 2:
            assert deb_on <= 2
            if deb_units_after_p4 >= 4:
                assert deb_on >= 1

    # 5. Changements en P5b et P6b cohérents et bornés par effective_max_changements
    eff_max = result["meta"]["effective_max_changements"]
    for prev_id, cur_id in [("P5a", "P5b"), ("P6a", "P6b")]:
        cur_seg = next(s for s in segments if s["id"] == cur_id)
        expected_in = on_court_sets[cur_id] - on_court_sets[prev_id]
        expected_out = on_court_sets[prev_id] - on_court_sets[cur_id]
        assert {p["id"] for p in cur_seg["substitutions"]["in"]} == expected_in
        assert {p["id"] for p in cur_seg["substitutions"]["out"]} == expected_out
        assert len(expected_in) <= eff_max

    # 6. Rapidité (< 50 ms)
    assert result["meta"]["solve_time_ms"] < 50.0


@pytest.mark.parametrize(
    "composition",
    [
        (2, 1, 2),  # 5 joueurs
        (2, 2, 2),  # 6 joueurs
        (2, 2, 3),  # 7 joueurs (défaut)
        (2, 3, 2),  # 7 joueurs
        (2, 2, 4),  # 8 joueurs
        (2, 3, 3),  # 8 joueurs
        (3, 2, 3),  # 8 joueurs
    ],
)
@pytest.mark.parametrize("mode", ["equilibre", "hierarchise"])
@pytest.mark.parametrize("max_changements", [1, 2])
def test_solver_all_sizes_and_modes(
    composition: tuple[int, int, int],
    mode: str,
    max_changements: int,
) -> None:
    players = make_roster(*composition)
    result = solve_rotations(
        players=players,
        mode=mode,
        max_changements=max_changements,
        seed=42,
    )
    assert_valid_solution(players, result, mode)


def test_targets_examples_from_spec() -> None:
    # 8 joueurs en mode équilibré -> 15 min pile chacun (6 unités)
    p8 = make_roster(2, 3, 3)
    assert compute_targets(p8, "equilibre") == [6] * 8

    # 8 joueurs en mode hiérarchisé -> Majeurs 17:30 (7), Confirmés 15:00 (6), Débutants 12:30-15:00 (5-6)
    t8_h = compute_targets(p8, "hierarchise")
    assert t8_h == [7, 7, 6, 6, 6, 5, 5, 6] or sorted(t8_h[:2]) == [7, 7]
    assert t8_h[0] == 7 and t8_h[1] == 7
    assert t8_h[2] == 6 and t8_h[3] == 6 and t8_h[4] == 6
    assert sorted(t8_h[5:]) == [5, 5, 6]

    # 7 joueurs (2M/2C/3D) en mode équilibré -> 6 à 7 unités (17:30), 1 à 6 unités (15:00)
    p7 = make_roster(2, 2, 3)
    assert compute_targets(p7, "equilibre") == [7, 7, 7, 7, 7, 7, 6]

    # 7 joueurs (2M/2C/3D) en mode hiérarchisé -> Majeurs 20:00 (8), Confirmés 17:30 (7), Débutants 15:00 (6)
    assert compute_targets(p7, "hierarchise") == [8, 8, 7, 7, 6, 6, 6]


def test_seed_generates_varied_valid_plans() -> None:
    players = make_roster(2, 2, 3)
    signatures = set()
    for seed in (1, 17, 99, 256, 777):
        res = solve_rotations(players, mode="equilibre", max_changements=2, seed=seed)
        assert_valid_solution(players, res, "equilibre")
        sig = tuple(tuple(p["id"] for p in seg["on_court"]) for seg in res["segments"])
        signatures.add(sig)
    assert len(signatures) >= 2


def test_invalid_roster_size_raises() -> None:
    with pytest.raises(ValueError):
        solve_rotations(make_roster(2, 1, 1))
    with pytest.raises(ValueError):
        solve_rotations(make_roster(3, 3, 3))


def test_intra_level_hierarchy_targets_and_explicit_rank() -> None:
    # 7 joueurs (2M/2C/3D) en mode équilibré : 6 joueurs à 7 unités, 1 Débutant à 6 unités
    # Le Débutant le moins bien classé (rank=3) doit recevoir 6 unités, même s'il est en premier dans la liste
    players = [
        {"id": "m1", "name": "Maj1", "level": "Majeur", "rank": 1},
        {"id": "m2", "name": "Maj2", "level": "Majeur", "rank": 2},
        {"id": "c1", "name": "Conf1", "level": "Confirmé", "rank": 1},
        {"id": "c2", "name": "Conf2", "level": "Confirmé", "rank": 2},
        {"id": "d3", "name": "Deb3", "level": "Débutant", "rank": 3},
        {"id": "d1", "name": "Deb1", "level": "Débutant", "rank": 1},
        {"id": "d2", "name": "Deb2", "level": "Débutant", "rank": 2},
    ]
    targets = compute_targets(players, "equilibre", intra_level_hierarchy=True)
    # d3 (index 4) a rank=3 -> 6 unités ; d1 (rank=1) et d2 (rank=2) -> 7 unités
    assert targets == [7, 7, 7, 7, 6, 7, 7]

    # 8 joueurs (2M/3C/3D) en mode hiérarchisé : le Débutant #1 garde 6 unités, #2 et #3 descendent à 5
    players8 = [
        {"id": "m1", "name": "Maj1", "level": "Majeur", "rank": 1},
        {"id": "m2", "name": "Maj2", "level": "Majeur", "rank": 2},
        {"id": "c1", "name": "Conf1", "level": "Confirmé", "rank": 1},
        {"id": "c2", "name": "Conf2", "level": "Confirmé", "rank": 2},
        {"id": "c3", "name": "Conf3", "level": "Confirmé", "rank": 3},
        {"id": "d3", "name": "Deb3", "level": "Débutant", "rank": 3},
        {"id": "d2", "name": "Deb2", "level": "Débutant", "rank": 2},
        {"id": "d1", "name": "Deb1", "level": "Débutant", "rank": 1},
    ]
    targets8 = compute_targets(players8, "hierarchise", intra_level_hierarchy=True)
    assert targets8 == [7, 7, 6, 6, 6, 5, 5, 6]


def test_intra_level_hierarchy_favors_top_ranked_in_p1_and_p6b() -> None:
    # 7 joueurs (2M/2C/3D) en équilibré : les 2 Majeurs + Conf #1 (p-3) + Deb #1 (p-5) peuvent démarrer P1
    players7 = make_roster(2, 2, 3)
    res7 = solve_rotations(
        players7,
        mode="equilibre",
        max_changements=2,
        seed=42,
        intra_level_hierarchy=True,
    )
    assert_valid_solution(players7, res7, "equilibre")
    assert res7["meta"]["intra_level_hierarchy"] is True

    p1_ids7 = {p["id"] for p in res7["segments"][0]["on_court"]}
    p6b_ids7 = {p["id"] for p in res7["segments"][-1]["on_court"]}
    assert p1_ids7 == {"p-1", "p-2", "p-3", "p-5"}
    assert "p-1" in p6b_ids7 and "p-5" in p6b_ids7

    # 7 joueurs (2M/2C/3D) en hiérarchisé : les 2 Majeurs (8 unités) débutent P1 et finissent P6b
    res7_h = solve_rotations(
        players7,
        mode="hierarchise",
        max_changements=2,
        seed=42,
        intra_level_hierarchy=True,
    )
    assert_valid_solution(players7, res7_h, "hierarchise")
    p1_ids7_h = {p["id"] for p in res7_h["segments"][0]["on_court"]}
    p6b_ids7_h = {p["id"] for p in res7_h["segments"][-1]["on_court"]}
    assert p1_ids7_h == {"p-1", "p-2", "p-3", "p-5"}
    assert "p-1" in p6b_ids7_h and "p-2" in p6b_ids7_h

    # 8 joueurs (2M/3C/3D) en équilibré : P1 et P2 sont disjoints (donc 1 Majeur par période)
    # Le quatuor optimal de départ est Maj #1 (p-1), Conf #1 (p-3), Conf #2 (p-4), Deb #1 (p-6)
    players8 = make_roster(2, 3, 3)
    res8 = solve_rotations(
        players8,
        mode="equilibre",
        max_changements=2,
        seed=42,
        intra_level_hierarchy=True,
    )
    assert_valid_solution(players8, res8, "equilibre")
    p1_ids8 = {p["id"] for p in res8["segments"][0]["on_court"]}
    assert p1_ids8 == {"p-1", "p-3", "p-4", "p-6"}


def test_intra_level_hierarchy_disabled_randomizes_within_level() -> None:
    players = make_roster(2, 2, 3)  # 7 joueurs, 1 Débutant aura 6 unités en équilibré
    six_unit_players = set()
    for seed in range(1, 25):
        res = solve_rotations(
            players,
            mode="equilibre",
            max_changements=1,
            seed=seed,
            intra_level_hierarchy=False,
        )
        assert res["meta"]["intra_level_hierarchy"] is False
        assert sum(p["units"] for p in res["summary"]) == 48
        assert res["meta"]["solve_time_ms"] < 50.0
        for p in res["summary"]:
            if p["units"] == 6:
                six_unit_players.add(p["id"])
    # Sur plusieurs seeds, différents Débutants reçoivent les 6 unités (pas toujours le dernier)
    assert len(six_unit_players) >= 2
