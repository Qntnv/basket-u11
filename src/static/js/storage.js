/**
 * Gestion de la persistance locale multi-configurations (localStorage v2)
 * avec migration automatique depuis v1 et espace de travail auto-sauvegardé.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.BasketStorage = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const LEGACY_STORAGE_KEY = "basket_u11_rotations_v1";
  const STORAGE_KEY = "basket_u11_rotations_v2";
  const SCHEMA_VERSION = 2;
  const VALID_LEVELS = new Set(["Majeur", "Confirmé", "Débutant"]);
  const VALID_MODES = new Set(["equilibre", "hierarchise"]);

  const DEFAULT_ROSTER = [
    { id: "p-1", name: "Lucas", number: "4", level: "Majeur", present: true },
    { id: "p-2", name: "Noah", number: "7", level: "Majeur", present: true },
    { id: "p-3", name: "Léo", number: "5", level: "Confirmé", present: true },
    { id: "p-4", name: "Hugo", number: "9", level: "Confirmé", present: true },
    { id: "p-5", name: "Adam", number: "6", level: "Débutant", present: true },
    { id: "p-6", name: "Jules", number: "8", level: "Débutant", present: true },
    { id: "p-7", name: "Tom", number: "11", level: "Débutant", present: true },
  ];

  const DEFAULT_PREFS = {
    mode: "equilibre",
    maxChangements: 1,
    intraLevelHierarchy: true,
    planningView: "table",
    matchTitle: "Match U11 (4c4)",
  };

  function generateId(prefix) {
    const rand = Math.random().toString(36).slice(2, 7);
    return `${prefix}-${Date.now()}-${rand}`;
  }

  function cloneDeep(obj) {
    if (obj == null) return obj;
    return JSON.parse(JSON.stringify(obj));
  }

  function normalizePlayer(raw, idx) {
    const name = String(raw && raw.name != null ? raw.name : "").trim().slice(0, 40);
    const number = raw && raw.number != null ? String(raw.number).trim().slice(0, 4) : "";
    const level = VALID_LEVELS.has(raw && raw.level) ? raw.level : "Confirmé";
    const id = String((raw && raw.id) || `p-${idx + 1}`).slice(0, 60);
    const present = raw && typeof raw.present === "boolean" ? raw.present : true;
    return { id, name, number, level, present };
  }

  function normalizeRoster(roster, fallbackToDefault = true) {
    if (!Array.isArray(roster)) {
      return fallbackToDefault ? DEFAULT_ROSTER.map((p) => ({ ...p })) : [];
    }
    const seenIds = new Set();
    const cleaned = [];
    roster.forEach((raw, idx) => {
      const p = normalizePlayer(raw, idx);
      if (!p.name) return;
      let uniqueId = p.id;
      while (seenIds.has(uniqueId)) {
        uniqueId = `${p.id}-${cleaned.length + 1}`;
      }
      seenIds.add(uniqueId);
      cleaned.push({ ...p, id: uniqueId });
    });
    if (cleaned.length === 0 && fallbackToDefault) {
      return DEFAULT_ROSTER.map((p) => ({ ...p }));
    }
    return cleaned;
  }

  function normalizePrefs(prefs) {
    const src = prefs && typeof prefs === "object" ? prefs : {};
    return {
      mode: VALID_MODES.has(src.mode) ? src.mode : DEFAULT_PREFS.mode,
      maxChangements: Number(src.maxChangements) === 2 ? 2 : 1,
      intraLevelHierarchy: src.intraLevelHierarchy !== false,
      planningView: typeof src.planningView === "string" ? src.planningView : DEFAULT_PREFS.planningView,
      matchTitle:
        typeof src.matchTitle === "string" && src.matchTitle.trim()
          ? src.matchTitle.trim().slice(0, 60)
          : DEFAULT_PREFS.matchTitle,
    };
  }

  function normalizeSavedPlanning(savedPlanning) {
    if (!savedPlanning || typeof savedPlanning !== "object") return null;
    const include = Boolean(savedPlanning.include);
    const rawSeed = savedPlanning.seed;
    const seed =
      rawSeed != null && Number.isFinite(Number(rawSeed)) ? Math.trunc(Number(rawSeed)) : null;
    const plan =
      savedPlanning.plan &&
      typeof savedPlanning.plan === "object" &&
      Array.isArray(savedPlanning.plan.segments) &&
      Array.isArray(savedPlanning.plan.summary)
        ? cloneDeep(savedPlanning.plan)
        : null;
    if (!include || (seed == null && !plan)) return null;
    return {
      include: true,
      seed: seed != null ? seed : plan && plan.meta && plan.meta.seed != null ? Number(plan.meta.seed) : null,
      plan,
    };
  }

  function normalizeConfig(raw) {
    if (!raw || typeof raw !== "object") return null;
    const name = String(raw.name || "").trim().slice(0, 60);
    const roster = normalizeRoster(raw.roster, false);
    if (!name || roster.length === 0) return null;
    const prefs = normalizePrefs(raw.prefs);
    return {
      schemaVersion: SCHEMA_VERSION,
      id: String(raw.id || generateId("cfg")).slice(0, 80),
      name,
      updatedAt:
        typeof raw.updatedAt === "string" && raw.updatedAt
          ? raw.updatedAt
          : new Date().toISOString(),
      roster,
      prefs: {
        mode: prefs.mode,
        maxChangements: prefs.maxChangements,
        intraLevelHierarchy: prefs.intraLevelHierarchy,
        matchTitle: prefs.matchTitle,
      },
      savedPlanning: normalizeSavedPlanning(raw.savedPlanning),
    };
  }

  function cloneDefaultWorkspace() {
    return {
      roster: DEFAULT_ROSTER.map((p) => ({ ...p })),
      prefs: { ...DEFAULT_PREFS },
      plan: null,
      liveState: {
        activeSegmentIndex: 0,
        completedSegments: [],
      },
    };
  }

  function cloneDefaultStore() {
    return {
      schemaVersion: SCHEMA_VERSION,
      activeConfigId: null,
      configs: [],
      workspace: cloneDefaultWorkspace(),
    };
  }

  function fingerprintConfigContent(roster, prefs) {
    const cleanRoster = normalizeRoster(roster, false).map((p) => ({
      name: p.name,
      number: p.number,
      level: p.level,
      present: Boolean(p.present),
    }));
    const cleanPrefs = normalizePrefs(prefs);
    return JSON.stringify({
      roster: cleanRoster,
      prefs: {
        mode: cleanPrefs.mode,
        maxChangements: cleanPrefs.maxChangements,
        intraLevelHierarchy: cleanPrefs.intraLevelHierarchy,
        matchTitle: cleanPrefs.matchTitle,
      },
    });
  }

  function isDifferentFromDemo(roster, prefs) {
    return (
      fingerprintConfigContent(roster, prefs) !==
      fingerprintConfigContent(DEFAULT_ROSTER, DEFAULT_PREFS)
    );
  }

  function createStorage(backend) {
    function getBackend() {
      if (backend) return backend;
      try {
        return typeof localStorage !== "undefined" ? localStorage : null;
      } catch (_) {
        return null;
      }
    }

    function saveStore(store) {
      const storage = getBackend();
      if (!storage) return false;
      try {
        storage.setItem(STORAGE_KEY, JSON.stringify(store));
        return true;
      } catch (_) {
        return false;
      }
    }

    function migrateFromLegacy(rawLegacy) {
      const parsed = JSON.parse(rawLegacy);
      const roster = normalizeRoster(parsed.roster, true);
      const prefs = normalizePrefs(parsed.prefs);
      const plan =
        parsed.plan && Array.isArray(parsed.plan.segments) && Array.isArray(parsed.plan.summary)
          ? parsed.plan
          : null;
      const liveState =
        parsed.liveState && typeof parsed.liveState === "object"
          ? {
              activeSegmentIndex: Number(parsed.liveState.activeSegmentIndex) || 0,
              completedSegments: Array.isArray(parsed.liveState.completedSegments)
                ? parsed.liveState.completedSegments
                : [],
            }
          : { activeSegmentIndex: 0, completedSegments: [] };

      const store = {
        schemaVersion: SCHEMA_VERSION,
        activeConfigId: null,
        configs: [],
        workspace: { roster, prefs, plan, liveState },
      };

      // Si l'utilisateur avait déjà sa propre équipe en v1, on la sauvegarde automatiquement
      if (isDifferentFromDemo(roster, prefs)) {
        const autoName =
          prefs.matchTitle && prefs.matchTitle !== DEFAULT_PREFS.matchTitle
            ? prefs.matchTitle
            : "Mon équipe";
        const migratedConfig = normalizeConfig({
          id: generateId("cfg"),
          name: autoName,
          roster,
          prefs,
          savedPlanning: plan
            ? { include: true, seed: plan.meta && plan.meta.seed != null ? plan.meta.seed : null, plan }
            : null,
        });
        if (migratedConfig) {
          store.configs.push(migratedConfig);
          store.activeConfigId = migratedConfig.id;
        }
      }

      saveStore(store);
      return store;
    }

    function loadStore() {
      const storage = getBackend();
      if (!storage) return cloneDefaultStore();

      try {
        const rawV2 = storage.getItem(STORAGE_KEY);
        if (rawV2) {
          const parsed = JSON.parse(rawV2);
          const configs = Array.isArray(parsed.configs)
            ? parsed.configs.map(normalizeConfig).filter(Boolean)
            : [];
          const ws = parsed.workspace && typeof parsed.workspace === "object" ? parsed.workspace : {};
          const workspace = {
            roster: normalizeRoster(ws.roster, true),
            prefs: normalizePrefs(ws.prefs),
            plan:
              ws.plan && Array.isArray(ws.plan.segments) && Array.isArray(ws.plan.summary)
                ? ws.plan
                : null,
            liveState:
              ws.liveState && typeof ws.liveState === "object"
                ? {
                    activeSegmentIndex: Number(ws.liveState.activeSegmentIndex) || 0,
                    completedSegments: Array.isArray(ws.liveState.completedSegments)
                      ? ws.liveState.completedSegments
                      : [],
                  }
                : { activeSegmentIndex: 0, completedSegments: [] },
          };
          const activeExists = configs.some((c) => c.id === parsed.activeConfigId);
          return {
            schemaVersion: SCHEMA_VERSION,
            activeConfigId: activeExists ? parsed.activeConfigId : null,
            configs,
            workspace,
          };
        }

        const rawLegacy = storage.getItem(LEGACY_STORAGE_KEY);
        if (rawLegacy) {
          return migrateFromLegacy(rawLegacy);
        }

        const initial = cloneDefaultStore();
        saveStore(initial);
        return initial;
      } catch (_) {
        return cloneDefaultStore();
      }
    }

    function saveWorkspace(store, workspace) {
      store.workspace = workspace;
      saveStore(store);
      return store;
    }

    function getActiveConfig(store) {
      if (!store || !store.activeConfigId) return null;
      return store.configs.find((c) => c.id === store.activeConfigId) || null;
    }

    function hasUnsavedChanges(store) {
      if (!store || !store.workspace) return false;
      const active = getActiveConfig(store);
      if (!active) {
        return isDifferentFromDemo(store.workspace.roster, store.workspace.prefs);
      }
      const baseChanged =
        fingerprintConfigContent(store.workspace.roster, store.workspace.prefs) !==
        fingerprintConfigContent(active.roster, active.prefs);
      if (baseChanged) return true;

      const savedSeed = active.savedPlanning ? active.savedPlanning.seed : null;
      const currentSeed =
        store.workspace.plan && store.workspace.plan.meta
          ? Number(store.workspace.plan.meta.seed)
          : null;
      if (active.savedPlanning && active.savedPlanning.include && currentSeed != null && savedSeed != null) {
        return savedSeed !== currentSeed;
      }
      return false;
    }

    function saveConfig(store, { id = null, name, roster, prefs, includePlan = true, plan = null }) {
      const trimmedName = String(name || "").trim().slice(0, 60);
      if (!trimmedName) {
        throw new Error("Donnez un nom à cette configuration.");
      }
      const cleanRoster = normalizeRoster(roster, false);
      if (cleanRoster.length === 0) {
        throw new Error("Ajoutez au moins un joueur avant d'enregistrer la configuration.");
      }
      const cleanPrefs = normalizePrefs(prefs);
      const savedPlanning =
        includePlan && plan
          ? normalizeSavedPlanning({
              include: true,
              seed: plan.meta && plan.meta.seed != null ? plan.meta.seed : null,
              plan,
            })
          : null;

      const nowIso = new Date().toISOString();
      const existingIdx = id ? store.configs.findIndex((c) => c.id === id) : -1;

      const entry = {
        schemaVersion: SCHEMA_VERSION,
        id: existingIdx >= 0 ? store.configs[existingIdx].id : generateId("cfg"),
        name: trimmedName,
        updatedAt: nowIso,
        roster: cloneDeep(cleanRoster),
        prefs: {
          mode: cleanPrefs.mode,
          maxChangements: cleanPrefs.maxChangements,
          intraLevelHierarchy: cleanPrefs.intraLevelHierarchy,
          matchTitle: cleanPrefs.matchTitle,
        },
        savedPlanning,
      };

      if (existingIdx >= 0) {
        store.configs[existingIdx] = entry;
      } else {
        store.configs.unshift(entry);
      }

      store.activeConfigId = entry.id;
      saveStore(store);
      return entry;
    }

    function loadConfigIntoWorkspace(store, configId) {
      const cfg = store.configs.find((c) => c.id === configId);
      if (!cfg) return null;

      store.activeConfigId = cfg.id;
      store.workspace = {
        roster: cloneDeep(cfg.roster),
        prefs: normalizePrefs({
          ...store.workspace.prefs,
          ...cfg.prefs,
        }),
        plan: cfg.savedPlanning && cfg.savedPlanning.plan ? cloneDeep(cfg.savedPlanning.plan) : null,
        liveState: { activeSegmentIndex: 0, completedSegments: [] },
      };
      saveStore(store);
      return cfg;
    }

    function renameConfig(store, configId, newName) {
      const trimmed = String(newName || "").trim().slice(0, 60);
      if (!trimmed) throw new Error("Le nom ne peut pas être vide.");
      const cfg = store.configs.find((c) => c.id === configId);
      if (!cfg) return null;
      cfg.name = trimmed;
      cfg.updatedAt = new Date().toISOString();
      saveStore(store);
      return cfg;
    }

    function duplicateConfig(store, configId, customName = null) {
      const cfg = store.configs.find((c) => c.id === configId);
      if (!cfg) return null;
      const copyName = (customName || `${cfg.name} (copie)`).trim().slice(0, 60);
      const copy = {
        ...cloneDeep(cfg),
        id: generateId("cfg"),
        name: copyName,
        updatedAt: new Date().toISOString(),
      };
      store.configs.unshift(copy);
      store.activeConfigId = copy.id;
      store.workspace = {
        roster: cloneDeep(copy.roster),
        prefs: normalizePrefs({ ...store.workspace.prefs, ...copy.prefs }),
        plan: copy.savedPlanning && copy.savedPlanning.plan ? cloneDeep(copy.savedPlanning.plan) : null,
        liveState: { activeSegmentIndex: 0, completedSegments: [] },
      };
      saveStore(store);
      return copy;
    }

    function deleteConfig(store, configId) {
      const before = store.configs.length;
      store.configs = store.configs.filter((c) => c.id !== configId);
      if (store.activeConfigId === configId) {
        store.activeConfigId = null;
      }
      if (store.configs.length !== before) {
        saveStore(store);
        return true;
      }
      return false;
    }

    function uniqueName(existingNames, baseName) {
      const taken = new Set(existingNames.map((n) => n.toLowerCase()));
      if (!taken.has(baseName.toLowerCase())) return baseName;
      let idx = 2;
      while (taken.has(`${baseName} (${idx})`.toLowerCase())) {
        idx++;
      }
      return `${baseName} (${idx})`.slice(0, 60);
    }

    function importConfigs(store, importedList, { replaceByName = false } = {}) {
      const added = [];
      const updated = [];

      importedList.forEach((raw) => {
        const normalized = normalizeConfig(raw);
        if (!normalized) return;

        const sameNameIdx = store.configs.findIndex(
          (c) => c.name.toLowerCase() === normalized.name.toLowerCase()
        );

        if (replaceByName && sameNameIdx >= 0) {
          const updatedCfg = {
            ...normalized,
            id: store.configs[sameNameIdx].id,
            updatedAt: new Date().toISOString(),
          };
          store.configs[sameNameIdx] = updatedCfg;
          updated.push(updatedCfg);
        } else {
          const finalName = uniqueName(
            store.configs.map((c) => c.name),
            normalized.name
          );
          const createdCfg = {
            ...normalized,
            id: generateId("cfg"),
            name: finalName,
            updatedAt: new Date().toISOString(),
          };
          store.configs.unshift(createdCfg);
          added.push(createdCfg);
        }
      });

      saveStore(store);
      return { added, updated };
    }

    function resetWorkspaceToDemo(store) {
      store.activeConfigId = null;
      store.workspace = cloneDefaultWorkspace();
      saveStore(store);
      return store.workspace;
    }

    function startNewBlankWorkspace(store) {
      store.activeConfigId = null;
      store.workspace = {
        roster: [],
        prefs: { ...DEFAULT_PREFS, matchTitle: "Nouvelle équipe U11" },
        plan: null,
        liveState: { activeSegmentIndex: 0, completedSegments: [] },
      };
      saveStore(store);
      return store.workspace;
    }

    // Compatibilité douce avec l'ancien API (load/save/resetToDefault)
    function load() {
      return loadStore().workspace;
    }

    function save(workspace) {
      const store = loadStore();
      saveWorkspace(store, workspace);
    }

    function resetToDefault() {
      const store = loadStore();
      return resetWorkspaceToDemo(store);
    }

    return {
      SCHEMA_VERSION,
      STORAGE_KEY,
      LEGACY_STORAGE_KEY,
      DEFAULT_ROSTER,
      DEFAULT_PREFS,
      normalizeRoster,
      normalizePrefs,
      normalizeConfig,
      normalizeSavedPlanning,
      loadStore,
      saveStore,
      saveWorkspace,
      getActiveConfig,
      hasUnsavedChanges,
      saveConfig,
      loadConfigIntoWorkspace,
      renameConfig,
      duplicateConfig,
      deleteConfig,
      importConfigs,
      resetWorkspaceToDemo,
      startNewBlankWorkspace,
      load,
      save,
      resetToDefault,
    };
  }

  const defaultInstance = createStorage(null);
  return {
    ...defaultInstance,
    createStorage,
  };
});
