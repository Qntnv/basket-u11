"""Moteur de calcul des rotations pour le basket U11 (format 4 contre 4)."""

from __future__ import annotations

import itertools
import random
import time
from typing import Any, Mapping, Sequence

# Définition officielle des segments du match :
# P1..P4 = 5 min (2 unités de 2 min 30), P5a..P6b = 2 min 30 (1 unité chacune)
SEGMENTS: list[tuple[str, str, int, int]] = [
    ("P1", "P1 (0' - 5')", 300, 2),
    ("P2", "P2 (5' - 10')", 300, 2),
    ("P3", "P3 (10' - 15')", 300, 2),
    ("P4", "P4 (15' - 20')", 300, 2),
    ("P5a", "P5a (20' - 22'30)", 150, 1),
    ("P5b", "P5b (22'30 - 25')", 150, 1),
    ("P6a", "P6a (25' - 27'30)", 150, 1),
    ("P6b", "P6b (27'30 - 30')", 150, 1),
]

TOTAL_UNITS = 48  # 12 créneaux de 2 min 30 * 4 joueurs = 120 minutes
UNIT_SECONDS = 150
LEVELS = ("Majeur", "Confirmé", "Débutant")
LEVEL_PRIORITY = {"Majeur": 0, "Confirmé": 1, "Débutant": 2}
MODES = ("equilibre", "hierarchise")


def format_units(units: int) -> str:
    """Formate un nombre d'unités de 2 min 30 en texte lisible (ex. '17 min 30')."""
    total_seconds = units * UNIT_SECONDS
    minutes, seconds = divmod(total_seconds, 60)
    if seconds == 0:
        return f"{minutes} min"
    return f"{minutes} min {seconds:02d}"


def _normalize_players(players: Sequence[Mapping[str, Any]]) -> list[dict[str, Any]]:
    if not 5 <= len(players) <= 8:
        raise ValueError("L'effectif présent doit contenir entre 5 et 8 joueurs.")
    normalized: list[dict[str, Any]] = []
    for idx, raw in enumerate(players):
        name = str(raw.get("name", "")).strip()
        if not name:
            raise ValueError(f"Le joueur #{idx + 1} doit avoir un prénom.")
        level = str(raw.get("level", ""))
        if level not in LEVEL_PRIORITY:
            raise ValueError(
                f"Niveau invalide pour {name}: {level}. Valeurs attendues: {', '.join(LEVELS)}."
            )
        number = raw.get("number")
        number_str = "" if number is None else str(number).strip()
        raw_rank = raw.get("rank")
        rank_val: int | None = None
        if raw_rank is not None:
            try:
                rank_val = int(raw_rank)
            except (TypeError, ValueError) as exc:
                raise ValueError(f"Rang invalide pour {name}: {raw_rank}.") from exc
        normalized.append(
            {
                "id": str(raw.get("id") or f"p-{idx + 1}"),
                "name": name,
                "number": number_str,
                "level": level,
                "rank": rank_val,
            }
        )

    # Calcule un rang 1..k cohérent au sein de chaque niveau
    for lvl in LEVELS:
        lvl_indices = [i for i, p in enumerate(normalized) if p["level"] == lvl]
        lvl_indices.sort(
            key=lambda i: (
                0 if normalized[i]["rank"] is not None else 1,
                normalized[i]["rank"] if normalized[i]["rank"] is not None else 0,
                i,
            )
        )
        for pos, i in enumerate(lvl_indices, start=1):
            normalized[i]["rank"] = pos

    return normalized


def _intra_level_ranks(players: Sequence[Mapping[str, Any]]) -> list[int]:
    """Retourne le rang 0-indexé de chaque joueur au sein de son niveau."""
    n = len(players)
    ranks = [0] * n
    for lvl in LEVELS:
        lvl_indices = [i for i, p in enumerate(players) if p["level"] == lvl]
        lvl_indices.sort(
            key=lambda i: (
                0 if players[i].get("rank") is not None else 1,
                int(players[i]["rank"]) if players[i].get("rank") is not None else 0,
                i,
            )
        )
        for pos, i in enumerate(lvl_indices):
            ranks[i] = pos
    return ranks


def compute_targets(
    players: Sequence[Mapping[str, Any]],
    mode: str,
    intra_level_hierarchy: bool = True,
    rng: random.Random | None = None,
) -> list[int]:
    """Calcule les cibles d'unités (tranches de 2 min 30) pour chaque joueur."""
    if mode not in MODES:
        raise ValueError(f"Mode inconnu: {mode}. Valeurs attendues: {', '.join(MODES)}.")

    n = len(players)
    if not 5 <= n <= 8:
        raise ValueError("L'effectif présent doit contenir entre 5 et 8 joueurs.")

    base = TOTAL_UNITS // n
    remainder = TOTAL_UNITS % n

    targets = [base] * n

    if intra_level_hierarchy:
        tie_keys = _intra_level_ranks(players)
    else:
        tie_keys = list(range(n))
        if rng is not None:
            rng.shuffle(tie_keys)

    # Priorité pour le reste : Majeur > Confirmé > Débutant, puis rang intra-niveau (ou aléa)
    order = sorted(range(n), key=lambda i: (LEVEL_PRIORITY[players[i]["level"]], tie_keys[i], i))
    for idx in order[:remainder]:
        targets[idx] += 1

    if mode == "hierarchise":
        # Donne +1 tranche (+2 min 30) à chaque Majeur en la prenant sur les Débutants
        # les plus dotés, sans jamais descendre sous 5 unités (12 min 30) pour
        # garantir la règle des 2 périodes consécutives sur le banc.
        majeur_indices = sorted(
            [i for i, p in enumerate(players) if p["level"] == "Majeur"],
            key=lambda i: (tie_keys[i], i),
        )
        debutant_indices = [i for i, p in enumerate(players) if p["level"] == "Débutant"]
        for m_idx in majeur_indices:
            if targets[m_idx] >= 12:
                continue
            eligible_d = [d_idx for d_idx in debutant_indices if targets[d_idx] > 5]
            if not eligible_d:
                break
            # Débutant le plus doté (en cas d'égalité, le moins bien classé dans le niveau ou aléa)
            donor = max(eligible_d, key=lambda d_idx: (targets[d_idx], tie_keys[d_idx], d_idx))
            targets[m_idx] += 1
            targets[donor] -= 1

    return targets


def _lineup_constraints(
    players: Sequence[dict[str, Any]],
    bounds_mode: str,
) -> tuple[int, int, int]:
    """Retourne (min_majeurs, min_debutants, max_debutants) sur le terrain."""
    n = len(players)
    nb_majeurs = sum(1 for p in players if p["level"] == "Majeur")
    nb_debutants = sum(1 for p in players if p["level"] == "Débutant")

    if bounds_mode == "none":
        return 0, 0, 4

    min_majeurs = 1 if nb_majeurs >= 2 else 0

    if nb_debutants >= 3:
        non_deb = n - nb_debutants
        min_deb = 0 if bounds_mode == "relax_min_deb" else max(1, 4 - non_deb)
        # Si moins de 2 non-débutants dans l'effectif, 3 débutants peuvent être inévitables
        max_deb = max(2, 4 - non_deb)
    else:
        min_deb = 0
        max_deb = 4

    return min_majeurs, min_deb, max_deb


def _build_tiers(
    max_changements: int, nb_majeurs: int
) -> list[dict[str, Any]]:
    """Construit la liste ordonnée des paliers (du plus strict au plus souple)."""
    tiers: list[dict[str, Any]] = []
    seen_keys: set[tuple[int, bool, bool, str]] = set()

    def add_tier(
        subs_limit: int,
        distinct_p1_p4: bool,
        two_majeurs_ends: bool,
        bounds_mode: str,
        note: str | None,
    ) -> None:
        effective_two_m = two_majeurs_ends and nb_majeurs >= 2
        key = (subs_limit, distinct_p1_p4, effective_two_m, bounds_mode)
        if key in seen_keys:
            return
        seen_keys.add(key)
        tiers.append(
            {
                "max_subs": subs_limit,
                "distinct_p1_p4": distinct_p1_p4,
                "two_majeurs_ends": effective_two_m,
                "bounds_mode": bounds_mode,
                "note": note,
            }
        )

    # Palier 1 : idéal (1 changement max en P5/P6, quatuors variés, 2 Majeurs en P1 et P6b)
    add_tier(1, True, True, "strict", None)
    # Palier 2 : autorise le max_changements configuré (si 2)
    if max_changements == 2:
        add_tier(2, True, True, "strict", None)
    # Palier 3 : relâche la contrainte 2 Majeurs ensemble en P1 et P6b
    add_tier(
        max_changements,
        True,
        False,
        "strict",
        "Début ou fin de match ajusté pour respecter les temps de jeu.",
    )
    # Palier 4 : autorise la répétition d'un même quatuor sur P1-P4 (nécessaire à 8 joueurs)
    add_tier(
        max_changements,
        False,
        False,
        "strict",
        "Certains quatuors reviennent en P1–P4 pour équilibrer parfaitement les rotations.",
    )
    # Palier 5 : si max_changements == 1 est mathématiquement impossible (cibles impaires), autorise 2
    if max_changements == 1:
        add_tier(
            2,
            True,
            False,
            "strict",
            "2 changements nécessaires à la mi-période en P5/P6 pour atteindre les temps cibles.",
        )
        add_tier(
            2,
            False,
            False,
            "strict",
            "2 changements en P5/P6 et répétition de quatuors appliqués pour atteindre les temps cibles.",
        )
    # Palier 6 : relâche uniquement min_deb (garde >= 1 Majeur et <= 2 Débutants)
    add_tier(
        2,
        False,
        False,
        "relax_min_deb",
        "Une demi-période sans Débutant est appliquée en fin de match pour respecter les temps cibles et la règle du banc.",
    )
    # Palier 7 : filet de sécurité ultime
    add_tier(
        2,
        False,
        False,
        "none",
        "Répartition par niveau assouplie en raison de la composition particulière de l'effectif.",
    )
    return tiers


def _run_tier(
    players: Sequence[dict[str, Any]],
    targets: list[int],
    tier: dict[str, Any],
    rng: random.Random,
    node_limit: int = 35000,
    intra_level_hierarchy: bool = True,
) -> list[int] | None:
    """Recherche une solution par backtracking pour un palier donné."""
    n = len(players)
    all_mask = (1 << n) - 1
    min_maj, min_deb, max_deb = _lineup_constraints(players, tier["bounds_mode"])

    is_majeur = [1 if p["level"] == "Majeur" else 0 for p in players]
    is_debutant = [1 if p["level"] == "Débutant" else 0 for p in players]

    # Poids de priorité (niveau + rang intra-niveau) pour début (P1) et fin (P6b)
    priority_weight = [0] * n
    if intra_level_hierarchy:
        intra_ranks = _intra_level_ranks(players)
        for p in range(n):
            lvl = players[p]["level"]
            priority_weight[p] = (3 - LEVEL_PRIORITY[lvl]) * 10 - intra_ranks[p]

    # Précalcul des quatuors valides sous forme de bitmasks et tuples d'indices
    valid_masks: list[int] = []
    mask_to_indices: dict[int, tuple[int, int, int, int]] = {}
    mask_majeurs: dict[int, int] = {}

    for combo in itertools.combinations(range(n), 4):
        maj_count = sum(is_majeur[i] for i in combo)
        deb_count = sum(is_debutant[i] for i in combo)
        if maj_count < min_maj:
            continue
        if not (min_deb <= deb_count <= max_deb):
            continue
        mask = (1 << combo[0]) | (1 << combo[1]) | (1 << combo[2]) | (1 << combo[3])
        valid_masks.append(mask)
        mask_to_indices[mask] = combo
        mask_majeurs[mask] = maj_count

    if not valid_masks:
        return None

    valid_mask_set = set(valid_masks)

    # Précalcul d'un ordre mélangé pour varier les solutions via seed
    shuffled_masks = list(valid_masks)
    rng.shuffle(shuffled_masks)

    # Précalcul des transitions autorisées à 1 ou 2 changements pour P5a->P5b et P6a->P6b
    max_subs = tier["max_subs"]
    valid_transitions: dict[int, list[int]] = {}
    for m1 in valid_masks:
        choices: list[int] = []
        for m2 in shuffled_masks:
            diff = (m1 ^ m2).bit_count() // 2
            if diff <= max_subs:
                choices.append(m2)
        # Préférer d'abord les transitions avec le moins de changements (et un peu d'aléa)
        choices.sort(key=lambda m2: (m1 ^ m2).bit_count())
        valid_transitions[m1] = choices

    rem = list(targets)
    chosen = [0] * 8
    nodes = 0
    two_majeurs_ends = tier["two_majeurs_ends"]
    distinct_p1_p4 = tier["distinct_p1_p4"]

    # Poids restants après chaque segment
    weights = [seg[3] for seg in SEGMENTS]
    rem_total_after = [0] * 8
    running = 12
    for idx, w in enumerate(weights):
        running -= w
        rem_total_after[idx] = running

    def backtrack(idx: int) -> bool:
        nonlocal nodes
        nodes += 1
        if nodes > node_limit:
            return False

        # Segment 7 (P6b) : déduit directement des unités restantes
        if idx == 7:
            mask = 0
            count = 0
            for p in range(n):
                if rem[p] == 1:
                    mask |= 1 << p
                    count += 1
                elif rem[p] != 0:
                    return False
            if count != 4 or mask not in valid_mask_set:
                return False
            if two_majeurs_ends and mask_majeurs[mask] < 2:
                return False
            if ((chosen[6] ^ mask).bit_count() // 2) > max_subs:
                return False
            # Vérification banc P5 + P6
            if (chosen[4] | chosen[5] | chosen[6] | mask) != all_mask:
                return False
            chosen[7] = mask
            return True

        w = weights[idx]
        max_future_for_player = rem_total_after[idx]

        # Sélection des candidats pour le segment idx
        if idx in (5, 7):
            candidates = valid_transitions[chosen[idx - 1]]
        elif idx == 6:
            candidates = shuffled_masks
        else:
            candidates = shuffled_masks

        # Filtrage rapide et tri heuristique
        # En P1..P4, privilégier les joueurs qui ont le plus d'unités restantes
        scored_candidates: list[tuple[int, int]] = []
        for mask in candidates:
            if idx == 0 and two_majeurs_ends and mask_majeurs[mask] < 2:
                continue
            if idx <= 3 and distinct_p1_p4 and mask in chosen[:idx]:
                continue

            # Vérification banc immédiate selon le segment
            if idx in (1, 2, 3) and (chosen[idx - 1] | mask) != all_mask:
                continue
            if idx == 5 and (chosen[3] | chosen[4] | mask) != all_mask:
                continue

            # Vérification faisabilité des cibles restantes
            p_indices = mask_to_indices[mask]
            if (
                rem[p_indices[0]] < w
                or rem[p_indices[1]] < w
                or rem[p_indices[2]] < w
                or rem[p_indices[3]] < w
            ):
                continue

            # Vérification bornes pour chaque joueur après application
            ok = True
            odd_rem = 0
            p6b_priority = 0
            for p in range(n):
                after = rem[p] - (w if (mask >> p) & 1 else 0)
                if after > max_future_for_player:
                    ok = False
                    break
                # Après P4 (idx == 3), chaque joueur doit jouer au moins 1 unité en P5-P6
                # sinon il reste sur le banc en P5 ET P6.
                if idx == 3 and after == 0:
                    ok = False
                    break
                if idx == 3 and (after & 1):
                    odd_rem += 1
                if idx == 6 and intra_level_hierarchy and after == 1:
                    p6b_priority += priority_weight[p]
            if not ok:
                continue

            # En fin de P4, le nombre de joueurs ayant un reste impair ne peut pas dépasser
            # le nombre maximal de joueurs impliqués dans les changements de P5 et P6.
            if idx == 3 and odd_rem > 4 * max_subs:
                continue

            # Score : somme des restes des joueurs choisis (pour équilibrer naturellement)
            score = (
                rem[p_indices[0]]
                + rem[p_indices[1]]
                + rem[p_indices[2]]
                + rem[p_indices[3]]
            )
            if idx == 0 and intra_level_hierarchy:
                p1_priority = (
                    priority_weight[p_indices[0]]
                    + priority_weight[p_indices[1]]
                    + priority_weight[p_indices[2]]
                    + priority_weight[p_indices[3]]
                )
                score = (score << 10) + p1_priority
            elif idx == 6 and intra_level_hierarchy:
                score = (p6b_priority << 10) + score
            scored_candidates.append((score, mask))

        # Tri décroissant par score (les égalités gardent le mélange rng)
        scored_candidates.sort(key=lambda item: item[0], reverse=True)

        for _, mask in scored_candidates:
            p_indices = mask_to_indices[mask]
            rem[p_indices[0]] -= w
            rem[p_indices[1]] -= w
            rem[p_indices[2]] -= w
            rem[p_indices[3]] -= w
            chosen[idx] = mask

            if backtrack(idx + 1):
                return True

            rem[p_indices[0]] += w
            rem[p_indices[1]] += w
            rem[p_indices[2]] += w
            rem[p_indices[3]] += w

        return False

    if backtrack(0):
        return chosen
    return None


def solve_rotations(
    players: Sequence[Mapping[str, Any]],
    mode: str = "equilibre",
    max_changements: int = 1,
    seed: int | None = None,
    intra_level_hierarchy: bool = True,
) -> dict[str, Any]:
    """Calcule un planning complet de rotations U11 (4 contre 4) en moins de 50 ms."""
    start_ns = time.perf_counter_ns()

    if max_changements not in (1, 2):
        raise ValueError("max_changements doit valoir 1 ou 2.")

    normalized_players = _normalize_players(players)
    actual_seed = seed if seed is not None else random.SystemRandom().randint(1, 999_999)
    target_rng = random.Random(actual_seed) if not intra_level_hierarchy else None
    targets = compute_targets(
        normalized_players,
        mode,
        intra_level_hierarchy=intra_level_hierarchy,
        rng=target_rng,
    )
    nb_majeurs = sum(1 for p in normalized_players if p["level"] == "Majeur")

    tiers = _build_tiers(max_changements, nb_majeurs)

    solution_masks: list[int] | None = None
    used_tier: dict[str, Any] | None = None
    used_tier_num = 1

    for tier_idx, tier in enumerate(tiers):
        rng = random.Random(actual_seed + tier_idx * 101)
        # Budget de nœuds plus serré sur les paliers stricts afin de garantir < 50 ms
        limit = 12000 if tier_idx < 3 else 35000
        res = _run_tier(
            normalized_players,
            targets,
            tier,
            rng,
            node_limit=limit,
            intra_level_hierarchy=intra_level_hierarchy,
        )
        if res is not None:
            solution_masks = res
            used_tier = tier
            used_tier_num = tier_idx + 1
            break

    if solution_masks is None or used_tier is None:
        raise RuntimeError(
            "Impossible de trouver un planning respectant les contraintes avec cet effectif."
        )

    elapsed_ms = round((time.perf_counter_ns() - start_ns) / 1_000_000, 2)

    # Construction de la réponse lisible
    n = len(normalized_players)
    segments_out: list[dict[str, Any]] = []
    played_units = [0] * n

    for idx, (seg_id, label, duration_sec, weight) in enumerate(SEGMENTS):
        mask = solution_masks[idx]
        on_court = []
        bench = []
        for p_idx in range(n):
            player = normalized_players[p_idx]
            if (mask >> p_idx) & 1:
                on_court.append(player)
                played_units[p_idx] += weight
            else:
                bench.append(player)

        substitutions: dict[str, list[dict[str, Any]]] | None = None
        if seg_id in ("P5b", "P6b"):
            prev_mask = solution_masks[idx - 1]
            in_players = [
                normalized_players[p_idx]
                for p_idx in range(n)
                if ((mask >> p_idx) & 1) and not ((prev_mask >> p_idx) & 1)
            ]
            out_players = [
                normalized_players[p_idx]
                for p_idx in range(n)
                if ((prev_mask >> p_idx) & 1) and not ((mask >> p_idx) & 1)
            ]
            substitutions = {"in": in_players, "out": out_players}

        segments_out.append(
            {
                "id": seg_id,
                "label": label,
                "duration_sec": duration_sec,
                "weight": weight,
                "on_court": on_court,
                "bench": bench,
                "substitutions": substitutions,
            }
        )

    summary_out: list[dict[str, Any]] = []
    for p_idx, player in enumerate(normalized_players):
        units = played_units[p_idx]
        total_sec = units * UNIT_SECONDS
        minutes, seconds = divmod(total_sec, 60)
        summary_out.append(
            {
                **player,
                "units": units,
                "target_units": targets[p_idx],
                "minutes": minutes,
                "seconds": seconds,
                "formatted_time": format_units(units),
            }
        )

    notes: list[str] = []
    if used_tier["note"]:
        notes.append(used_tier["note"])

    return {
        "segments": segments_out,
        "summary": summary_out,
        "meta": {
            "mode": mode,
            "max_changements": max_changements,
            "intra_level_hierarchy": intra_level_hierarchy,
            "effective_max_changements": used_tier["max_subs"],
            "tier_used": used_tier_num,
            "seed": actual_seed,
            "solve_time_ms": elapsed_ms,
            "notes": notes,
        },
    }
