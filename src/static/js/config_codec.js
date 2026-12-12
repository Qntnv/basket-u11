/**
 * Encodage/décodage portable des configurations d'équipes :
 * - Export / Import de fichiers JSON (équipe unique ou bibliothèque complète)
 * - Liens de partage stateless via fragment URL (#cfg=...) sans aucun serveur
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.BasketConfigCodec = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const APP_ID = "basket-u11-rotations";
  const SCHEMA_VERSION = 2;
  const HASH_PREFIX = "#cfg=";
  const LEVELS = ["Majeur", "Confirmé", "Débutant"];
  const LEVEL_TO_CODE = { Majeur: 0, Confirmé: 1, Débutant: 2 };
  const VALID_MODES = new Set(["equilibre", "hierarchise"]);

  function utf8ToBase64Url(str) {
    let bytes;
    if (typeof TextEncoder !== "undefined") {
      bytes = new TextEncoder().encode(str);
    } else if (typeof Buffer !== "undefined") {
      bytes = Buffer.from(str, "utf8");
    } else {
      throw new Error("Encodage UTF-8 indisponible dans cet environnement.");
    }

    let base64;
    if (typeof Buffer !== "undefined" && typeof btoa === "undefined") {
      base64 = Buffer.from(bytes).toString("base64");
    } else {
      let binary = "";
      for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      base64 = btoa(binary);
    }

    return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  function base64UrlToUtf8(token) {
    const clean = String(token || "").trim();
    if (!clean || !/^[A-Za-z0-9\-_]+$/.test(clean)) {
      throw new Error("Lien de configuration invalide ou incomplet.");
    }
    const padLength = (4 - (clean.length % 4)) % 4;
    const base64 = clean.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat(padLength);

    let bytes;
    if (typeof Buffer !== "undefined" && typeof atob === "undefined") {
      bytes = new Uint8Array(Buffer.from(base64, "base64"));
    } else {
      const binary = atob(base64);
      bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
    }

    if (typeof TextDecoder !== "undefined") {
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    }
    return Buffer.from(bytes).toString("utf8");
  }

  function sanitizeConfigInput(raw, fallbackName = "Équipe importée") {
    if (!raw || typeof raw !== "object") {
      throw new Error("Structure de configuration invalide.");
    }

    const name = String(raw.name || fallbackName).trim().slice(0, 60) || fallbackName;
    if (!Array.isArray(raw.roster) || raw.roster.length === 0) {
      throw new Error(`La configuration « ${name} » ne contient aucun joueur.`);
    }

    const seenIds = new Set();
    const roster = [];
    raw.roster.forEach((p, idx) => {
      if (!p || typeof p !== "object") return;
      const pName = String(p.name || "").trim().slice(0, 40);
      if (!pName) return;
      const level = LEVELS.includes(p.level) ? p.level : "Confirmé";
      const number = p.number != null ? String(p.number).trim().slice(0, 4) : "";
      const present = typeof p.present === "boolean" ? p.present : true;
      let id = String(p.id || `p-${idx + 1}`).slice(0, 60);
      while (seenIds.has(id)) {
        id = `p-${idx + 1}-${roster.length + 1}`;
      }
      seenIds.add(id);
      roster.push({ id, name: pName, number, level, present });
    });

    if (roster.length === 0) {
      throw new Error(`Aucun joueur valide trouvé dans « ${name} ».`);
    }

    const rawPrefs = raw.prefs && typeof raw.prefs === "object" ? raw.prefs : {};
    const prefs = {
      mode: VALID_MODES.has(rawPrefs.mode) ? rawPrefs.mode : "equilibre",
      maxChangements: Number(rawPrefs.maxChangements) === 2 ? 2 : 1,
      intraLevelHierarchy: rawPrefs.intraLevelHierarchy !== false,
      matchTitle:
        typeof rawPrefs.matchTitle === "string" && rawPrefs.matchTitle.trim()
          ? rawPrefs.matchTitle.trim().slice(0, 60)
          : name,
    };

    let savedPlanning = null;
    if (raw.savedPlanning && typeof raw.savedPlanning === "object" && raw.savedPlanning.include) {
      const rawSeed = raw.savedPlanning.seed;
      const seed =
        rawSeed != null && Number.isFinite(Number(rawSeed)) ? Math.trunc(Number(rawSeed)) : null;
      const plan =
        raw.savedPlanning.plan &&
        typeof raw.savedPlanning.plan === "object" &&
        Array.isArray(raw.savedPlanning.plan.segments) &&
        Array.isArray(raw.savedPlanning.plan.summary)
          ? raw.savedPlanning.plan
          : null;
      if (seed != null || plan) {
        savedPlanning = {
          include: true,
          seed: seed != null ? seed : plan && plan.meta && plan.meta.seed != null ? Number(plan.meta.seed) : null,
          plan,
        };
      }
    }

    return {
      schemaVersion: SCHEMA_VERSION,
      name,
      updatedAt:
        typeof raw.updatedAt === "string" && raw.updatedAt
          ? raw.updatedAt
          : new Date().toISOString(),
      roster,
      prefs,
      savedPlanning,
    };
  }

  function serializeSingleConfig(config) {
    const clean = sanitizeConfigInput(config);
    return JSON.stringify(
      {
        app: APP_ID,
        schemaVersion: SCHEMA_VERSION,
        kind: "config",
        exportedAt: new Date().toISOString(),
        config: clean,
      },
      null,
      2
    );
  }

  function serializeLibrary(configs) {
    if (!Array.isArray(configs) || configs.length === 0) {
      throw new Error("Aucune configuration enregistrée à exporter.");
    }
    const cleanList = configs.map((c, idx) => sanitizeConfigInput(c, `Équipe ${idx + 1}`));
    return JSON.stringify(
      {
        app: APP_ID,
        schemaVersion: SCHEMA_VERSION,
        kind: "library",
        exportedAt: new Date().toISOString(),
        configs: cleanList,
      },
      null,
      2
    );
  }

  function parseImportJson(rawText) {
    let parsed;
    try {
      parsed = JSON.parse(String(rawText || ""));
    } catch (_) {
      throw new Error("Fichier JSON illisible ou mal formé.");
    }

    if (!parsed || typeof parsed !== "object") {
      throw new Error("Format de sauvegarde non reconnu.");
    }

    if (parsed.kind === "library" && Array.isArray(parsed.configs)) {
      const configs = parsed.configs.map((c, idx) => sanitizeConfigInput(c, `Équipe ${idx + 1}`));
      if (configs.length === 0) {
        throw new Error("La bibliothèque importée ne contient aucune configuration.");
      }
      return { kind: "library", configs };
    }

    if (parsed.kind === "config" && parsed.config) {
      return { kind: "config", configs: [sanitizeConfigInput(parsed.config)] };
    }

    // Tolérance : objet configuration direct ou tableau de configurations
    if (Array.isArray(parsed)) {
      const configs = parsed.map((c, idx) => sanitizeConfigInput(c, `Équipe ${idx + 1}`));
      return { kind: "library", configs };
    }

    if (Array.isArray(parsed.roster)) {
      return { kind: "config", configs: [sanitizeConfigInput(parsed)] };
    }

    throw new Error("Ce fichier ne correspond pas à une sauvegarde Rotations Basket U11.");
  }

  function encodeConfigToHash(config, { includeSeed = true } = {}) {
    const clean = sanitizeConfigInput(config);
    const seed =
      includeSeed && clean.savedPlanning && clean.savedPlanning.seed != null
        ? clean.savedPlanning.seed
        : null;

    const compact = {
      v: SCHEMA_VERSION,
      n: clean.name,
      t: clean.prefs.matchTitle,
      m: clean.prefs.mode === "hierarchise" ? 1 : 0,
      c: clean.prefs.maxChangements,
      h: clean.prefs.intraLevelHierarchy ? 1 : 0,
      r: clean.roster.map((p) => [
        p.name,
        p.number || "",
        LEVEL_TO_CODE[p.level] ?? 1,
        p.present ? 1 : 0,
      ]),
    };

    if (seed != null) {
      compact.s = seed;
    }

    return HASH_PREFIX + utf8ToBase64Url(JSON.stringify(compact));
  }

  function buildShareUrl(baseHref, config, options = {}) {
    const hash = encodeConfigToHash(config, options);
    const cleanBase = String(baseHref || "").split("#")[0];
    return cleanBase + hash;
  }

  function decodeConfigFromHash(hashString) {
    const rawHash = String(hashString || "").trim();
    if (!rawHash || !rawHash.startsWith(HASH_PREFIX)) {
      return null;
    }

    const token = rawHash.slice(HASH_PREFIX.length);
    let compact;
    try {
      compact = JSON.parse(base64UrlToUtf8(token));
    } catch (_) {
      throw new Error("Le lien partagé est invalide ou tronqué.");
    }

    if (!compact || typeof compact !== "object" || !Array.isArray(compact.r)) {
      throw new Error("Le contenu du lien partagé est invalide.");
    }

    const roster = compact.r
      .map((entry, idx) => {
        if (!Array.isArray(entry)) return null;
        const name = String(entry[0] || "").trim().slice(0, 40);
        if (!name) return null;
        const number = entry[1] != null ? String(entry[1]).trim().slice(0, 4) : "";
        const levelIdx = Number(entry[2]);
        const level = LEVELS[levelIdx] || "Confirmé";
        const present = entry[3] === 0 ? false : true;
        return {
          id: `p-${idx + 1}`,
          name,
          number,
          level,
          present,
        };
      })
      .filter(Boolean);

    const seed =
      compact.s != null && Number.isFinite(Number(compact.s))
        ? Math.trunc(Number(compact.s))
        : null;

    return sanitizeConfigInput({
      name: typeof compact.n === "string" && compact.n.trim() ? compact.n : "Équipe partagée",
      roster,
      prefs: {
        mode: compact.m === 1 ? "hierarchise" : "equilibre",
        maxChangements: Number(compact.c) === 2 ? 2 : 1,
        intraLevelHierarchy: compact.h !== 0,
        matchTitle:
          typeof compact.t === "string" && compact.t.trim()
            ? compact.t
            : typeof compact.n === "string" && compact.n.trim()
            ? compact.n
            : "Match U11 (4c4)",
      },
      savedPlanning: seed != null ? { include: true, seed, plan: null } : null,
    });
  }

  function slugifyFilename(name, fallback = "equipe-u11") {
    const ascii = String(name || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48);
    return ascii || fallback;
  }

  return {
    APP_ID,
    SCHEMA_VERSION,
    HASH_PREFIX,
    sanitizeConfigInput,
    serializeSingleConfig,
    serializeLibrary,
    parseImportJson,
    encodeConfigToHash,
    buildShareUrl,
    decodeConfigFromHash,
    slugifyFilename,
  };
});
