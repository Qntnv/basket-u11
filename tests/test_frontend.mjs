import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Solver = require("../src/static/js/solver.js");
const StorageMod = require("../src/static/js/storage.js");
const Codec = require("../src/static/js/config_codec.js");

function makeMemoryBackend() {
  const map = new Map();
  return {
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    },
    _raw: map,
  };
}

function makeRoster(maj, conf, deb) {
  const players = [];
  let idx = 1;
  for (let i = 0; i < maj; i++) {
    players.push({ id: `p-${idx}`, name: `Maj${idx}`, number: String(idx), level: "Majeur", present: true });
    idx++;
  }
  for (let i = 0; i < conf; i++) {
    players.push({ id: `p-${idx}`, name: `Conf${idx}`, number: String(idx), level: "Confirmé", present: true });
    idx++;
  }
  for (let i = 0; i < deb; i++) {
    players.push({ id: `p-${idx}`, name: `Deb${idx}`, number: String(idx), level: "Débutant", present: true });
    idx++;
  }
  return players;
}

function assertValidSolution(players, result) {
  assert.equal(result.segments.length, 8);
  assert.deepEqual(
    result.segments.map((s) => s.id),
    ["P1", "P2", "P3", "P4", "P5a", "P5b", "P6a", "P6b"]
  );

  const onCourtBySeg = {};
  for (const seg of result.segments) {
    const courtIds = seg.on_court.map((p) => p.id);
    const benchIds = seg.bench.map((p) => p.id);
    assert.equal(courtIds.length, 4);
    assert.equal(new Set(courtIds).size, 4);
    assert.equal(courtIds.length + benchIds.length, players.length);
    onCourtBySeg[seg.id] = new Set(courtIds);
  }

  const totalUnits = result.summary.reduce((acc, p) => acc + p.units, 0);
  assert.equal(totalUnits, 48);

  const allIds = new Set(players.map((p) => p.id));
  const union = (...sets) => new Set(sets.flatMap((s) => [...s]));
  assert.equal(union(onCourtBySeg.P1, onCourtBySeg.P2).size, allIds.size);
  assert.equal(union(onCourtBySeg.P2, onCourtBySeg.P3).size, allIds.size);
  assert.equal(union(onCourtBySeg.P3, onCourtBySeg.P4).size, allIds.size);
  assert.equal(union(onCourtBySeg.P4, onCourtBySeg.P5a, onCourtBySeg.P5b).size, allIds.size);
  assert.equal(
    union(onCourtBySeg.P5a, onCourtBySeg.P5b, onCourtBySeg.P6a, onCourtBySeg.P6b).size,
    allIds.size
  );
}

test("BasketSolver: résout toutes les tailles (5 à 8) et modes de façon déterministe", () => {
  const compositions = [
    [2, 1, 2],
    [2, 2, 2],
    [2, 2, 3],
    [2, 3, 2],
    [2, 2, 4],
    [2, 3, 3],
    [3, 2, 3],
  ];
  for (const [m, c, d] of compositions) {
    const players = makeRoster(m, c, d);
    for (const mode of ["equilibre", "hierarchise"]) {
      for (const maxChg of [1, 2]) {
        const res1 = Solver.solve(players, mode, maxChg, 42, true);
        const res2 = Solver.solve(players, mode, maxChg, 42, true);
        assertValidSolution(players, res1);
        assert.deepEqual(
          res1.segments.map((s) => s.on_court.map((p) => p.id)),
          res2.segments.map((s) => s.on_court.map((p) => p.id))
        );
      }
    }
  }
});

test("BasketSolver: rejette les effectifs invalides", () => {
  assert.throws(() => Solver.solve(makeRoster(2, 1, 1)), /5 et 8/);
  assert.throws(() => Solver.solve(makeRoster(3, 3, 3)), /5 et 8/);
  assert.throws(
    () =>
      Solver.solve([
        { name: "", level: "Majeur" },
        ...makeRoster(1, 2, 2),
      ]),
    /prénom/
  );
  assert.throws(
    () =>
      Solver.solve(makeRoster(2, 2, 2), "inconnu", 1),
    /Mode inconnu/
  );
});

test("BasketStorage: migration automatique v1 -> v2 sans perte de l'équipe personnalisée", () => {
  const backend = makeMemoryBackend();
  const v1Data = {
    roster: [
      { id: "a1", name: "Mathéo", number: "10", level: "Majeur", present: true },
      { id: "a2", name: "Enzo", number: "12", level: "Majeur", present: true },
      { id: "a3", name: "Léo", number: "5", level: "Confirmé", present: true },
      { id: "a4", name: "Gabin", number: "9", level: "Confirmé", present: true },
      { id: "a5", name: "Maël", number: "14", level: "Débutant", present: true },
    ],
    prefs: {
      mode: "hierarchise",
      maxChangements: 2,
      intraLevelHierarchy: true,
      matchTitle: "U11 Équipe A",
    },
    plan: null,
    liveState: { activeSegmentIndex: 2, completedSegments: [0, 1] },
  };
  backend.setItem(StorageMod.LEGACY_STORAGE_KEY, JSON.stringify(v1Data));

  const storage = StorageMod.createStorage(backend);
  const store = storage.loadStore();

  assert.equal(store.schemaVersion, 2);
  assert.equal(store.configs.length, 1);
  assert.equal(store.configs[0].name, "U11 Équipe A");
  assert.equal(store.activeConfigId, store.configs[0].id);
  assert.equal(store.workspace.roster[0].name, "Mathéo");
  assert.equal(storage.hasUnsavedChanges(store), false);
});

test("BasketStorage: CRUD complet, détection de modifications et préservation au reset démo", () => {
  const backend = makeMemoryBackend();
  const storage = StorageMod.createStorage(backend);
  const store = storage.loadStore();

  assert.equal(store.configs.length, 0);
  assert.equal(storage.hasUnsavedChanges(store), false);

  // Sauvegarde d'une 1ère équipe avec planning
  const customRoster = makeRoster(2, 2, 2);
  const plan = Solver.solve(customRoster, "equilibre", 1, 777, true);
  store.workspace.roster = customRoster;
  store.workspace.prefs.matchTitle = "Plateau Samedi";
  store.workspace.plan = plan;

  const cfg1 = storage.saveConfig(store, {
    name: "U11 Samedi",
    roster: store.workspace.roster,
    prefs: store.workspace.prefs,
    includePlan: true,
    plan,
  });

  assert.equal(store.configs.length, 1);
  assert.equal(store.activeConfigId, cfg1.id);
  assert.equal(cfg1.savedPlanning.seed, 777);
  assert.equal(storage.hasUnsavedChanges(store), false);

  // Modification -> détectée comme non enregistrée
  store.workspace.roster[0].present = false;
  assert.equal(storage.hasUnsavedChanges(store), true);

  // Duplication + renommage
  const cfg2 = storage.duplicateConfig(store, cfg1.id, "U11 Dimanche");
  assert.equal(store.configs.length, 2);
  storage.renameConfig(store, cfg2.id, "U11 Tournoi");
  assert.equal(store.configs.find((c) => c.id === cfg2.id).name, "U11 Tournoi");

  // Reset vers démo NE supprime PAS les configurations enregistrées
  storage.resetWorkspaceToDemo(store);
  assert.equal(store.activeConfigId, null);
  assert.equal(store.configs.length, 2);
  assert.equal(store.workspace.roster.length, 7);

  // Rechargement de cfg1 restaure bien l'effectif et le planning sauvegardé
  storage.loadConfigIntoWorkspace(store, cfg1.id);
  assert.equal(store.workspace.roster.length, 6);
  assert.equal(store.workspace.plan.meta.seed, 777);

  // Suppression
  assert.equal(storage.deleteConfig(store, cfg1.id), true);
  assert.equal(store.configs.length, 1);
  assert.equal(store.activeConfigId, null);
});

test("BasketConfigCodec: export/import JSON (équipe unique + bibliothèque) et validation", () => {
  const roster = [
    { id: "p-1", name: "Léo", number: "4", level: "Majeur", present: true },
    { id: "p-2", name: "Noé", number: "7", level: "Majeur", present: true },
    { id: "p-3", name: "Chloé", number: "5", level: "Confirmé", present: true },
    { id: "p-4", name: "Zoé", number: "9", level: "Confirmé", present: true },
    { id: "p-5", name: "Maël", number: "11", level: "Débutant", present: false },
    { id: "p-6", name: "Théo", number: "12", level: "Débutant", present: true },
  ];
  const cfg = {
    name: "Équipe U11 Étoiles",
    roster,
    prefs: {
      mode: "hierarchise",
      maxChangements: 2,
      intraLevelHierarchy: false,
      matchTitle: "Match Étoiles",
    },
    savedPlanning: { include: true, seed: 12345, plan: null },
  };

  const singleJson = Codec.serializeSingleConfig(cfg);
  const parsedSingle = Codec.parseImportJson(singleJson);
  assert.equal(parsedSingle.kind, "config");
  assert.equal(parsedSingle.configs.length, 1);
  assert.equal(parsedSingle.configs[0].name, "Équipe U11 Étoiles");
  assert.equal(parsedSingle.configs[0].roster[4].present, false);
  assert.equal(parsedSingle.configs[0].savedPlanning.seed, 12345);

  const libJson = Codec.serializeLibrary([cfg, { ...cfg, name: "Équipe 2" }]);
  const parsedLib = Codec.parseImportJson(libJson);
  assert.equal(parsedLib.kind, "library");
  assert.equal(parsedLib.configs.length, 2);

  assert.throws(() => Codec.parseImportJson("{invalide"), /illisible/);
  assert.throws(() => Codec.parseImportJson('{"foo": 1}'), /ne correspond pas/);
  assert.equal(Codec.slugifyFilename("Équipe U11 — Samedi #1!"), "equipe-u11-samedi-1");
});

test("BasketConfigCodec: partage par lien URL (#cfg=...) compact et déterministe", () => {
  const roster = [
    { id: "p-1", name: "Léo", number: "4", level: "Majeur", present: true },
    { id: "p-2", name: "Noé", number: "7", level: "Majeur", present: true },
    { id: "p-3", name: "Chloé", number: "5", level: "Confirmé", present: true },
    { id: "p-4", name: "Zoé", number: "9", level: "Confirmé", present: true },
    { id: "p-5", name: "Maël", number: "6", level: "Débutant", present: true },
    { id: "p-6", name: "Théo", number: "8", level: "Débutant", present: true },
    { id: "p-7", name: "Éden", number: "11", level: "Débutant", present: true },
    { id: "p-8", name: "Raphaël", number: "15", level: "Confirmé", present: false },
  ];

  const presentBefore = roster.filter((p) => p.present);
  const planBefore = Solver.solve(presentBefore, "hierarchise", 1, 98765, true);

  const shareUrl = Codec.buildShareUrl(
    "https://coach.github.io/basket-u11-rotations/",
    {
      name: "U11 Équipe 1",
      roster,
      prefs: {
        mode: "hierarchise",
        maxChangements: 1,
        intraLevelHierarchy: true,
        matchTitle: "U11 vs ASVEL",
      },
      savedPlanning: { include: true, seed: planBefore.meta.seed, plan: planBefore },
    },
    { includeSeed: true }
  );

  // URL compacte même avec 8 joueurs accentués
  assert.ok(shareUrl.length < 550, `URL trop longue: ${shareUrl.length} caractères`);
  const hash = shareUrl.slice(shareUrl.indexOf("#"));
  const decoded = Codec.decodeConfigFromHash(hash);

  assert.equal(decoded.name, "U11 Équipe 1");
  assert.equal(decoded.prefs.matchTitle, "U11 vs ASVEL");
  assert.equal(decoded.prefs.mode, "hierarchise");
  assert.equal(decoded.roster.length, 8);
  assert.equal(decoded.roster[7].name, "Raphaël");
  assert.equal(decoded.roster[7].present, false);
  assert.equal(decoded.savedPlanning.seed, 98765);

  // Recalcul depuis la seed décodée -> planning strictement identique !
  const presentAfter = decoded.roster.filter((p) => p.present);
  const planAfter = Solver.solve(
    presentAfter,
    decoded.prefs.mode,
    decoded.prefs.maxChangements,
    decoded.savedPlanning.seed,
    decoded.prefs.intraLevelHierarchy
  );
  assert.deepEqual(
    planAfter.segments.map((s) => s.on_court.map((p) => p.name)),
    planBefore.segments.map((s) => s.on_court.map((p) => p.name))
  );

  // Hash vide ou non-#cfg renvoie null ; hash corrompu rejette proprement
  assert.equal(Codec.decodeConfigFromHash(""), null);
  assert.equal(Codec.decodeConfigFromHash("#section"), null);
  assert.throws(() => Codec.decodeConfigFromHash("#cfg=!!!corrompu!!!"), /invalide/);
});
