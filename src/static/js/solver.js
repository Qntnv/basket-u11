/**
 * Moteur de calcul des rotations U11 (4 contre 4) 100 % côté navigateur.
 * Fonctionne sans serveur et hors-ligne au gymnase (parité complète avec le moteur Python).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.BasketSolver = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const SEGMENTS = [
    ["P1", "P1 (0' - 5')", 300, 2],
    ["P2", "P2 (5' - 10')", 300, 2],
    ["P3", "P3 (10' - 15')", 300, 2],
    ["P4", "P4 (15' - 20')", 300, 2],
    ["P5a", "P5a (20' - 22'30)", 150, 1],
    ["P5b", "P5b (22'30 - 25')", 150, 1],
    ["P6a", "P6a (25' - 27'30)", 150, 1],
    ["P6b", "P6b (27'30 - 30')", 150, 1],
  ];

  const TOTAL_UNITS = 48;
  const UNIT_SECONDS = 150;
  const LEVELS = ["Majeur", "Confirmé", "Débutant"];
  const LEVEL_PRIORITY = { Majeur: 0, Confirmé: 1, Débutant: 2 };
  const MODES = ["equilibre", "hierarchise"];

  function normalizePlayers(players) {
    if (!Array.isArray(players) || players.length < 5 || players.length > 8) {
      throw new Error("L'effectif présent doit contenir entre 5 et 8 joueurs.");
    }
    const normalized = players.map((raw, idx) => {
      const name = String(raw && raw.name != null ? raw.name : "").trim();
      if (!name) {
        throw new Error(`Le joueur #${idx + 1} doit avoir un prénom.`);
      }
      const level = String(raw && raw.level != null ? raw.level : "");
      if (!(level in LEVEL_PRIORITY)) {
        throw new Error(
          `Niveau invalide pour ${name}: ${level}. Valeurs attendues: ${LEVELS.join(", ")}.`
        );
      }
      const number = raw && raw.number != null ? String(raw.number).trim() : "";
      let rankVal = null;
      if (raw && raw.rank != null && raw.rank !== "") {
        const parsedRank = Number(raw.rank);
        if (!Number.isInteger(parsedRank)) {
          throw new Error(`Rang invalide pour ${name}: ${raw.rank}.`);
        }
        rankVal = parsedRank;
      }
      return {
        id: String((raw && raw.id) || `p-${idx + 1}`),
        name,
        number,
        level,
        rank: rankVal,
      };
    });

    for (const lvl of LEVELS) {
      const lvlIndices = [];
      for (let i = 0; i < normalized.length; i++) {
        if (normalized[i].level === lvl) lvlIndices.push(i);
      }
      lvlIndices.sort((a, b) => {
        const aHas = normalized[a].rank != null;
        const bHas = normalized[b].rank != null;
        if (aHas !== bHas) return aHas ? -1 : 1;
        if (aHas && bHas && normalized[a].rank !== normalized[b].rank) {
          return normalized[a].rank - normalized[b].rank;
        }
        return a - b;
      });
      lvlIndices.forEach((idx, pos) => {
        normalized[idx].rank = pos + 1;
      });
    }

    return normalized;
  }

  function formatUnits(units) {
    const totalSec = units * UNIT_SECONDS;
    const min = Math.floor(totalSec / 60);
    const sec = totalSec % 60;
    return sec === 0 ? `${min} min` : `${min} min ${String(sec).padStart(2, "0")}`;
  }

  function createRng(seed) {
    let state = (seed >>> 0) || 1;
    return function () {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 4294967296;
    };
  }

  function shuffleArray(arr, rng) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  function popCount(n) {
    let c = 0;
    let x = n;
    while (x) {
      x &= x - 1;
      c++;
    }
    return c;
  }

  function computeIntraLevelRanks(players) {
    const n = players.length;
    const ranks = new Array(n).fill(0);
    for (const lvl of LEVELS) {
      const lvlIndices = [];
      for (let i = 0; i < n; i++) {
        if (players[i].level === lvl) lvlIndices.push(i);
      }
      lvlIndices.sort((a, b) => {
        const aHas = players[a].rank != null;
        const bHas = players[b].rank != null;
        if (aHas !== bHas) return aHas ? -1 : 1;
        if (aHas && bHas && Number(players[a].rank) !== Number(players[b].rank)) {
          return Number(players[a].rank) - Number(players[b].rank);
        }
        return a - b;
      });
      lvlIndices.forEach((idx, pos) => {
        ranks[idx] = pos;
      });
    }
    return ranks;
  }

  function computeTargets(players, mode, intraLevelHierarchy = true, rng = null) {
    if (!MODES.includes(mode)) {
      throw new Error(`Mode inconnu: ${mode}. Valeurs attendues: ${MODES.join(", ")}.`);
    }
    const n = players.length;
    if (n < 5 || n > 8) {
      throw new Error("L'effectif présent doit contenir entre 5 et 8 joueurs.");
    }
    const base = Math.floor(TOTAL_UNITS / n);
    const rem = TOTAL_UNITS % n;
    const targets = new Array(n).fill(base);

    let tieKeys;
    if (intraLevelHierarchy) {
      tieKeys = computeIntraLevelRanks(players);
    } else {
      tieKeys = Array.from({ length: n }, (_, i) => i);
      if (rng) {
        tieKeys = shuffleArray(tieKeys, rng);
      }
    }

    const order = players
      .map((_, i) => i)
      .sort((a, b) => {
        const diff = LEVEL_PRIORITY[players[a].level] - LEVEL_PRIORITY[players[b].level];
        if (diff !== 0) return diff;
        if (tieKeys[a] !== tieKeys[b]) return tieKeys[a] - tieKeys[b];
        return a - b;
      });

    for (let i = 0; i < rem; i++) {
      targets[order[i]] += 1;
    }

    if (mode === "hierarchise") {
      const majIndices = [];
      const debIndices = [];
      players.forEach((p, idx) => {
        if (p.level === "Majeur") majIndices.push(idx);
        if (p.level === "Débutant") debIndices.push(idx);
      });
      majIndices.sort((a, b) => (tieKeys[a] !== tieKeys[b] ? tieKeys[a] - tieKeys[b] : a - b));

      for (const mIdx of majIndices) {
        if (targets[mIdx] >= 12) continue;
        const eligible = debIndices.filter((dIdx) => targets[dIdx] > 5);
        if (eligible.length === 0) break;
        let donor = eligible[0];
        for (const dIdx of eligible) {
          if (
            targets[dIdx] > targets[donor] ||
            (targets[dIdx] === targets[donor] && tieKeys[dIdx] > tieKeys[donor]) ||
            (targets[dIdx] === targets[donor] && tieKeys[dIdx] === tieKeys[donor] && dIdx > donor)
          ) {
            donor = dIdx;
          }
        }
        targets[mIdx] += 1;
        targets[donor] -= 1;
      }
    }

    return targets;
  }

  function lineupConstraints(players, boundsMode) {
    if (boundsMode === "none") return [0, 0, 4];
    const n = players.length;
    const nbMaj = players.filter((p) => p.level === "Majeur").length;
    const nbDeb = players.filter((p) => p.level === "Débutant").length;
    const minMaj = nbMaj >= 2 ? 1 : 0;
    if (nbDeb >= 3) {
      const nonDeb = n - nbDeb;
      const minDeb = boundsMode === "relax_min_deb" ? 0 : Math.max(1, 4 - nonDeb);
      return [minMaj, minDeb, Math.max(2, 4 - nonDeb)];
    }
    return [minMaj, 0, 4];
  }

  function buildTiers(maxChangements, nbMaj) {
    const tiers = [];
    const seen = new Set();
    function addTier(subsLimit, distinctP1P4, twoMajEnds, boundsMode, note) {
      const effTwoM = twoMajEnds && nbMaj >= 2;
      const key = `${subsLimit}-${distinctP1P4}-${effTwoM}-${boundsMode}`;
      if (seen.has(key)) return;
      seen.add(key);
      tiers.push({
        maxSubs: subsLimit,
        distinctP1P4,
        twoMajeursEnds: effTwoM,
        boundsMode,
        note,
      });
    }

    addTier(1, true, true, "strict", null);
    if (maxChangements === 2) addTier(2, true, true, "strict", null);
    addTier(
      maxChangements,
      true,
      false,
      "strict",
      "Début ou fin de match ajusté pour respecter les temps de jeu."
    );
    addTier(
      maxChangements,
      false,
      false,
      "strict",
      "Certains quatuors reviennent en P1–P4 pour équilibrer parfaitement les rotations."
    );
    if (maxChangements === 1) {
      addTier(
        2,
        true,
        false,
        "strict",
        "2 changements nécessaires à la mi-période en P5/P6 pour atteindre les temps cibles."
      );
      addTier(
        2,
        false,
        false,
        "strict",
        "2 changements en P5/P6 et répétition de quatuors appliqués pour atteindre les temps cibles."
      );
    }
    addTier(
      2,
      false,
      false,
      "relax_min_deb",
      "Une demi-période sans Débutant est appliquée en fin de match pour respecter les temps cibles et la règle du banc."
    );
    addTier(
      2,
      false,
      false,
      "none",
      "Répartition par niveau assouplie en raison de la composition particulière de l'effectif."
    );
    return tiers;
  }

  function runTier(players, targets, tier, rng, nodeLimit, intraLevelHierarchy = true) {
    const n = players.length;
    const allMask = (1 << n) - 1;
    const [minMaj, minDeb, maxDeb] = lineupConstraints(players, tier.boundsMode);
    const isMaj = players.map((p) => (p.level === "Majeur" ? 1 : 0));
    const isDeb = players.map((p) => (p.level === "Débutant" ? 1 : 0));

    const priorityWeight = new Array(n).fill(0);
    if (intraLevelHierarchy) {
      const intraRanks = computeIntraLevelRanks(players);
      for (let p = 0; p < n; p++) {
        priorityWeight[p] = (3 - LEVEL_PRIORITY[players[p].level]) * 10 - intraRanks[p];
      }
    }

    const validMasks = [];
    const maskToIndices = new Map();
    const maskMajeurs = new Map();

    for (let a = 0; a < n - 3; a++) {
      for (let b = a + 1; b < n - 2; b++) {
        for (let c = b + 1; c < n - 1; c++) {
          for (let d = c + 1; d < n; d++) {
            const majC = isMaj[a] + isMaj[b] + isMaj[c] + isMaj[d];
            const debC = isDeb[a] + isDeb[b] + isDeb[c] + isDeb[d];
            if (majC < minMaj || debC < minDeb || debC > maxDeb) continue;
            const mask = (1 << a) | (1 << b) | (1 << c) | (1 << d);
            validMasks.push(mask);
            maskToIndices.set(mask, [a, b, c, d]);
            maskMajeurs.set(mask, majC);
          }
        }
      }
    }

    if (validMasks.length === 0) return null;
    const validMaskSet = new Set(validMasks);
    const shuffledMasks = shuffleArray(validMasks, rng);
    const maxSubs = tier.maxSubs;

    const validTransitions = new Map();
    for (const m1 of validMasks) {
      const choices = shuffledMasks.filter((m2) => popCount(m1 ^ m2) / 2 <= maxSubs);
      choices.sort((x, y) => popCount(m1 ^ x) - popCount(m1 ^ y));
      validTransitions.set(m1, choices);
    }

    const rem = targets.slice();
    const chosen = new Array(8).fill(0);
    let nodes = 0;
    const weights = SEGMENTS.map((s) => s[3]);
    const remTotalAfter = new Array(8).fill(0);
    let running = 12;
    for (let i = 0; i < 8; i++) {
      running -= weights[i];
      remTotalAfter[i] = running;
    }

    function backtrack(idx) {
      nodes++;
      if (nodes > nodeLimit) return false;

      if (idx === 7) {
        let mask = 0;
        let count = 0;
        for (let p = 0; p < n; p++) {
          if (rem[p] === 1) {
            mask |= 1 << p;
            count++;
          } else if (rem[p] !== 0) {
            return false;
          }
        }
        if (count !== 4 || !validMaskSet.has(mask)) return false;
        if (tier.twoMajeursEnds && maskMajeurs.get(mask) < 2) return false;
        if (popCount(chosen[6] ^ mask) / 2 > maxSubs) return false;
        if ((chosen[4] | chosen[5] | chosen[6] | mask) !== allMask) return false;
        chosen[7] = mask;
        return true;
      }

      const w = weights[idx];
      const maxFuture = remTotalAfter[idx];
      const candidates = idx === 5 ? validTransitions.get(chosen[idx - 1]) : shuffledMasks;
      const scored = [];

      for (const mask of candidates) {
        if (idx === 0 && tier.twoMajeursEnds && maskMajeurs.get(mask) < 2) continue;
        if (idx <= 3 && tier.distinctP1P4 && chosen.slice(0, idx).includes(mask)) continue;
        if (idx >= 1 && idx <= 3 && (chosen[idx - 1] | mask) !== allMask) continue;
        if (idx === 5 && (chosen[3] | chosen[4] | mask) !== allMask) continue;

        const pIdx = maskToIndices.get(mask);
        if (rem[pIdx[0]] < w || rem[pIdx[1]] < w || rem[pIdx[2]] < w || rem[pIdx[3]] < w) {
          continue;
        }

        let ok = true;
        let oddRem = 0;
        let p6bPriority = 0;
        for (let p = 0; p < n; p++) {
          const after = rem[p] - ((mask >> p) & 1 ? w : 0);
          if (after > maxFuture) {
            ok = false;
            break;
          }
          if (idx === 3 && after === 0) {
            ok = false;
            break;
          }
          if (idx === 3 && (after & 1)) {
            oddRem++;
          }
          if (idx === 6 && intraLevelHierarchy && after === 1) {
            p6bPriority += priorityWeight[p];
          }
        }
        if (!ok) continue;
        if (idx === 3 && oddRem > 4 * maxSubs) continue;

        let score = rem[pIdx[0]] + rem[pIdx[1]] + rem[pIdx[2]] + rem[pIdx[3]];
        if (idx === 0 && intraLevelHierarchy) {
          const p1Priority =
            priorityWeight[pIdx[0]] +
            priorityWeight[pIdx[1]] +
            priorityWeight[pIdx[2]] +
            priorityWeight[pIdx[3]];
          score = (score << 10) + p1Priority;
        } else if (idx === 6 && intraLevelHierarchy) {
          score = (p6bPriority << 10) + score;
        }
        scored.push([score, mask]);
      }

      scored.sort((a, b) => b[0] - a[0]);

      for (const [, mask] of scored) {
        const pIdx = maskToIndices.get(mask);
        rem[pIdx[0]] -= w;
        rem[pIdx[1]] -= w;
        rem[pIdx[2]] -= w;
        rem[pIdx[3]] -= w;
        chosen[idx] = mask;
        if (backtrack(idx + 1)) return true;
        rem[pIdx[0]] += w;
        rem[pIdx[1]] += w;
        rem[pIdx[2]] += w;
        rem[pIdx[3]] += w;
      }

      return false;
    }

    return backtrack(0) ? chosen : null;
  }

  function solve(
    rawPlayers,
    mode = "equilibre",
    maxChangements = 1,
    seed = null,
    intraLevelHierarchy = true
  ) {
    const nowFn =
      typeof performance !== "undefined" && typeof performance.now === "function"
        ? () => performance.now()
        : () => Date.now();
    const start = nowFn();

    if (maxChangements !== 1 && maxChangements !== 2) {
      throw new Error("max_changements doit valoir 1 ou 2.");
    }

    const players = normalizePlayers(rawPlayers);
    const actualSeed = seed != null ? Number(seed) : Math.floor(Math.random() * 999999) + 1;
    const targetRng = intraLevelHierarchy ? null : createRng(actualSeed);
    const targets = computeTargets(players, mode, intraLevelHierarchy, targetRng);
    const nbMaj = players.filter((p) => p.level === "Majeur").length;
    const tiers = buildTiers(maxChangements, nbMaj);

    let solution = null;
    let usedTier = null;
    let usedTierNum = 1;

    for (let tIdx = 0; tIdx < tiers.length; tIdx++) {
      const tier = tiers[tIdx];
      const rng = createRng(actualSeed + tIdx * 101);
      const limit = tIdx < 3 ? 12000 : 35000;
      const res = runTier(players, targets, tier, rng, limit, intraLevelHierarchy);
      if (res) {
        solution = res;
        usedTier = tier;
        usedTierNum = tIdx + 1;
        break;
      }
    }

    if (!solution || !usedTier) {
      throw new Error("Impossible de générer un planning avec cet effectif.");
    }

    const n = players.length;
    const playedUnits = new Array(n).fill(0);
    const segmentsOut = SEGMENTS.map(([segId, label, durationSec, weight], idx) => {
      const mask = solution[idx];
      const onCourt = [];
      const bench = [];
      for (let p = 0; p < n; p++) {
        if ((mask >> p) & 1) {
          onCourt.push(players[p]);
          playedUnits[p] += weight;
        } else {
          bench.push(players[p]);
        }
      }
      let substitutions = null;
      if (segId === "P5b" || segId === "P6b") {
        const prev = solution[idx - 1];
        substitutions = {
          in: players.filter((_, p) => ((mask >> p) & 1) && !((prev >> p) & 1)),
          out: players.filter((_, p) => ((prev >> p) & 1) && !((mask >> p) & 1)),
        };
      }
      return {
        id: segId,
        label,
        duration_sec: durationSec,
        weight,
        on_court: onCourt,
        bench,
        substitutions,
      };
    });

    const summaryOut = players.map((p, idx) => {
      const units = playedUnits[idx];
      const totalSec = units * UNIT_SECONDS;
      return {
        ...p,
        units,
        target_units: targets[idx],
        minutes: Math.floor(totalSec / 60),
        seconds: totalSec % 60,
        formatted_time: formatUnits(units),
      };
    });

    const notes = usedTier.note ? [usedTier.note] : [];
    return {
      segments: segmentsOut,
      summary: summaryOut,
      meta: {
        mode,
        max_changements: maxChangements,
        intra_level_hierarchy: intraLevelHierarchy,
        effective_max_changements: usedTier.maxSubs,
        tier_used: usedTierNum,
        seed: actualSeed,
        solve_time_ms: Math.round((nowFn() - start) * 100) / 100,
        notes,
      },
    };
  }

  return { solve, computeTargets, formatUnits, normalizePlayers };
});
