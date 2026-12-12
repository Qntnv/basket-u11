/**
 * Contrôleur principal de l'application Rotations Basket U11 (4 contre 4).
 * 100 % stateless côté serveur : calcul local, bibliothèque de configurations,
 * export/import JSON, partage par lien URL (#cfg=...) et ergonomie mobile bord de terrain.
 */
(function () {
  const LEVELS = ["Majeur", "Confirmé", "Débutant"];

  const LEVEL_BADGE_CLASSES = {
    Majeur: "bg-blue-100 text-blue-800 border-blue-200",
    Confirmé: "bg-emerald-100 text-emerald-800 border-emerald-200",
    Débutant: "bg-amber-100 text-amber-800 border-amber-200",
  };

  const LEVEL_DOT_CLASSES = {
    Majeur: "bg-blue-600",
    Confirmé: "bg-emerald-600",
    Débutant: "bg-amber-500",
  };

  const Storage = window.BasketStorage;
  const Codec = window.BasketConfigCodec;

  let store = Storage.loadStore();
  let editingPlayerId = null;
  let draggingPlayerId = null;
  let draggingPlayerLevel = null;
  let activeCourtTransitionIdx = 0;
  let focusedTimelinePlayerId = null;
  let halfAlertVisible = false;
  let toastTimeout = null;
  let configFormMode = null; // "save-as" | "rename" | null
  let pendingSharedConfig = null;

  function workspace() {
    return store.workspace;
  }

  // Éléments DOM
  const els = {
    sharedLinkBanner: document.getElementById("shared-link-banner"),
    sharedLinkText: document.getElementById("shared-link-text"),
    btnSaveSharedLink: document.getElementById("btn-save-shared-link"),
    btnDismissSharedLink: document.getElementById("btn-dismiss-shared-link"),

    tabRoster: document.getElementById("tab-roster"),
    tabPlanning: document.getElementById("tab-planning"),
    rosterPanel: document.getElementById("roster-panel"),
    planningPanel: document.getElementById("planning-panel"),

    configStatusBadge: document.getElementById("config-status-badge"),
    configSelect: document.getElementById("config-select"),
    btnConfigSave: document.getElementById("btn-config-save"),
    btnConfigSaveAs: document.getElementById("btn-config-save-as"),
    configNameForm: document.getElementById("config-name-form"),
    configNameFormTitle: document.getElementById("config-name-form-title"),
    configNameInput: document.getElementById("config-name-input"),
    configIncludePlanRow: document.getElementById("config-include-plan-row"),
    configIncludePlan: document.getElementById("config-include-plan"),
    btnConfigNameSubmit: document.getElementById("btn-config-name-submit"),
    btnConfigNameCancel: document.getElementById("btn-config-name-cancel"),
    btnConfigNew: document.getElementById("btn-config-new"),
    btnConfigRename: document.getElementById("btn-config-rename"),
    btnConfigDuplicate: document.getElementById("btn-config-duplicate"),
    btnConfigDelete: document.getElementById("btn-config-delete"),
    btnConfigShareUrl: document.getElementById("btn-config-share-url"),
    btnConfigExportJson: document.getElementById("btn-config-export-json"),
    btnConfigExportAll: document.getElementById("btn-config-export-all"),
    btnConfigImportJson: document.getElementById("btn-config-import-json"),
    configImportFile: document.getElementById("config-import-file"),

    playerForm: document.getElementById("player-form"),
    formTitle: document.getElementById("form-title"),
    playerName: document.getElementById("player-name"),
    playerNumber: document.getElementById("player-number"),
    playerLevel: document.getElementById("player-level"),
    btnSubmitPlayer: document.getElementById("btn-submit-player"),
    btnCancelEdit: document.getElementById("btn-cancel-edit"),

    presentCountBadge: document.getElementById("present-count-badge"),
    presentAlert: document.getElementById("present-alert"),
    rosterList: document.getElementById("roster-list"),
    btnRotateOrder: document.getElementById("btn-rotate-order"),
    btnResetDemo: document.getElementById("btn-reset-demo"),

    matchTitleInput: document.getElementById("match-title-input"),
    modeButtons: document.querySelectorAll("[data-mode]"),
    modeDesc: document.getElementById("mode-description"),
    intraHierarchyButtons: document.querySelectorAll("[data-intra-hierarchy]"),
    intraHierarchyDesc: document.getElementById("intra-hierarchy-description"),
    maxSubsButtons: document.querySelectorAll("[data-max-subs]"),
    btnGenerate: document.getElementById("btn-generate"),
    btnVariant: document.getElementById("btn-variant"),

    printMatchTitle: document.getElementById("print-match-title"),
    printMatchMeta: document.getElementById("print-match-meta"),

    wakelockBadge: document.getElementById("wakelock-badge"),
    btnTimerSound: document.getElementById("btn-timer-sound"),
    timerDisplay: document.getElementById("timer-display"),
    timerActivePeriod: document.getElementById("timer-active-period"),
    btnTimerToggle: document.getElementById("btn-timer-toggle"),
    btnTimerReset: document.getElementById("btn-timer-reset"),
    btnNextPeriod: document.getElementById("btn-next-period"),
    halfAlertBanner: document.getElementById("half-alert-banner"),
    halfAlertDetails: document.getElementById("half-alert-details"),
    btnDismissHalfAlert: document.getElementById("btn-dismiss-half-alert"),

    notesBanner: document.getElementById("notes-banner"),
    planningEmpty: document.getElementById("planning-empty"),
    planningContent: document.getElementById("planning-content"),
    planningViewButtons: document.querySelectorAll("[data-planning-view]"),
    viewTable: document.getElementById("view-table"),
    viewCourt: document.getElementById("view-court"),
    viewTimeline: document.getElementById("view-timeline"),

    btnCourtPrev: document.getElementById("btn-court-prev"),
    btnCourtNext: document.getElementById("btn-court-next"),
    courtTransitionSteps: document.getElementById("court-transition-steps"),
    courtTransitionBadge: document.getElementById("court-transition-badge"),
    courtCoachPhrase: document.getElementById("court-coach-phrase"),
    courtTransitionCount: document.getElementById("court-transition-count"),
    courtSwapsTitle: document.getElementById("court-swaps-title"),
    courtSwapsSubtitle: document.getElementById("court-swaps-subtitle"),
    courtSwapPairs: document.getElementById("court-swap-pairs"),
    courtStayCourtCount: document.getElementById("court-stay-court-count"),
    courtStayCourtList: document.getElementById("court-stay-court-list"),
    courtStayBenchTitle: document.getElementById("court-stay-bench-title"),
    courtStayBenchCount: document.getElementById("court-stay-bench-count"),
    courtStayBenchList: document.getElementById("court-stay-bench-list"),
    courtPeriodLabel: document.getElementById("court-period-label"),
    courtSvgContainer: document.getElementById("court-svg-container"),

    timelineTbody: document.getElementById("timeline-tbody"),
    btnClearTimelineFocus: document.getElementById("btn-clear-timeline-focus"),

    segmentsTbody: document.getElementById("segments-tbody"),
    segmentsCards: document.getElementById("segments-cards"),
    summaryContainer: document.getElementById("summary-container"),
    summaryTotalTime: document.getElementById("summary-total-time"),

    btnPrint: document.getElementById("btn-print"),
    btnCopyText: document.getElementById("btn-copy-text"),
    toast: document.getElementById("toast"),
  };

  function showToast(message, isError = false) {
    els.toast.textContent = message;
    els.toast.className =
      "fixed bottom-5 left-1/2 -translate-x-1/2 z-50 max-w-[92vw] text-center px-4 py-2.5 rounded-xl shadow-lg text-sm font-semibold transition-opacity duration-200 " +
      (isError ? "bg-red-700 text-white" : "bg-slate-900 text-white");
    els.toast.classList.remove("hidden");
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
      els.toast.classList.add("hidden");
    }, 2800);
  }

  function persist() {
    Storage.saveWorkspace(store, workspace());
    renderConfigsPanel();
  }

  function getPresentPlayers() {
    return workspace().roster.filter((p) => p.present);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderPlayerChip(player, compact = false) {
    const badgeClass = LEVEL_BADGE_CLASSES[player.level] || "bg-slate-100 text-slate-800 border-slate-200";
    const numPrefix = player.number ? `<span class="font-bold opacity-75 mr-1">#${escapeHtml(player.number)}</span>` : "";
    const padding = compact ? "px-2 py-0.5 text-xs" : "px-2.5 py-1 text-xs sm:text-sm";
    return `<span class="print-badge inline-flex items-center rounded-lg border font-medium ${badgeClass} ${padding}">${numPrefix}${escapeHtml(player.name)}</span>`;
  }

  // --- Panneau Mes équipes / Configurations ---

  function openConfigNameForm(mode) {
    configFormMode = mode;
    const active = Storage.getActiveConfig(store);

    if (mode === "rename" && active) {
      els.configNameFormTitle.textContent = `Renommer « ${active.name} »`;
      els.configNameInput.value = active.name;
      els.configIncludePlanRow.classList.add("hidden");
      els.btnConfigNameSubmit.textContent = "Renommer";
    } else {
      els.configNameFormTitle.textContent = "Enregistrer la configuration";
      const suggested = active
        ? `${active.name} (copie)`
        : workspace().prefs.matchTitle && workspace().prefs.matchTitle !== Storage.DEFAULT_PREFS.matchTitle
        ? workspace().prefs.matchTitle
        : "Mon équipe U11";
      els.configNameInput.value = suggested;
      els.configIncludePlanRow.classList.remove("hidden");
      els.configIncludePlan.checked = Boolean(workspace().plan);
      els.btnConfigNameSubmit.textContent = "Confirmer l'enregistrement";
    }

    els.configNameForm.classList.remove("hidden");
    els.configNameInput.focus();
    els.configNameInput.select();
  }

  function closeConfigNameForm() {
    configFormMode = null;
    els.configNameForm.classList.add("hidden");
  }

  function renderConfigsPanel() {
    const active = Storage.getActiveConfig(store);
    const dirty = Storage.hasUnsavedChanges(store);
    const configs = store.configs || [];

    // Remplit le sélecteur
    const options = [
      `<option value="">— Brouillon libre (${configs.length} équipe${configs.length > 1 ? "s" : ""} enregistrée${configs.length > 1 ? "s" : ""}) —</option>`,
    ];
    configs.forEach((cfg) => {
      const presentCount = cfg.roster.filter((p) => p.present).length;
      const selectedAttr = cfg.id === store.activeConfigId ? "selected" : "";
      options.push(
        `<option value="${escapeHtml(cfg.id)}" ${selectedAttr}>${escapeHtml(cfg.name)} (${presentCount}/${cfg.roster.length} j.)</option>`
      );
    });
    els.configSelect.innerHTML = options.join("");

    // Badge d'état
    if (active && !dirty) {
      els.configStatusBadge.textContent = "Enregistrée";
      els.configStatusBadge.className =
        "px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 whitespace-nowrap";
      els.btnConfigSave.textContent = "Enregistrer";
      els.btnConfigSave.className =
        "min-h-[42px] px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-bold transition";
    } else if (active && dirty) {
      els.configStatusBadge.textContent = "Modifiée";
      els.configStatusBadge.className =
        "px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 whitespace-nowrap";
      els.btnConfigSave.textContent = "Enregistrer •";
      els.btnConfigSave.className =
        "min-h-[42px] px-3 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs sm:text-sm font-bold transition";
    } else {
      els.configStatusBadge.textContent = dirty ? "Non enregistrée" : "Brouillon";
      els.configStatusBadge.className = dirty
        ? "px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 whitespace-nowrap"
        : "px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-600 whitespace-nowrap";
      els.btnConfigSave.textContent = "Enregistrer";
      els.btnConfigSave.className = dirty
        ? "min-h-[42px] px-3 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs sm:text-sm font-bold transition"
        : "min-h-[42px] px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-bold transition";
    }

    const hasActive = Boolean(active);
    els.btnConfigRename.disabled = !hasActive;
    els.btnConfigDuplicate.disabled = !hasActive;
    els.btnConfigDelete.disabled = !hasActive;
    els.btnConfigExportAll.disabled = configs.length === 0;
  }

  function buildCurrentConfigSnapshot() {
    const active = Storage.getActiveConfig(store);
    const ws = workspace();
    const fallbackName =
      ws.prefs.matchTitle && ws.prefs.matchTitle !== Storage.DEFAULT_PREFS.matchTitle
        ? ws.prefs.matchTitle
        : "Mon équipe U11";
    const seed = ws.plan && ws.plan.meta && ws.plan.meta.seed != null ? Number(ws.plan.meta.seed) : null;
    return {
      name: active ? active.name : fallbackName,
      roster: ws.roster,
      prefs: ws.prefs,
      savedPlanning: ws.plan
        ? { include: true, seed, plan: ws.plan }
        : null,
    };
  }

  function confirmDiscardIfDirty(actionLabel) {
    if (!Storage.hasUnsavedChanges(store)) return true;
    return window.confirm(
      `Vous avez des modifications non enregistrées. Continuer (${actionLabel}) ?`
    );
  }

  // --- Rendu Effectif ---

  function renderRoster() {
    const ws = workspace();
    const presentCount = getPresentPlayers().length;
    const isValidCount = presentCount >= 5 && presentCount <= 8;

    els.presentCountBadge.textContent = `${presentCount} présent${presentCount > 1 ? "s" : ""}`;
    els.presentCountBadge.className =
      "px-3 py-1 rounded-full text-sm font-bold whitespace-nowrap " +
      (isValidCount ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800");

    if (!isValidCount) {
      els.presentAlert.classList.remove("hidden");
      els.presentAlert.textContent =
        presentCount < 5
          ? `Il faut au moins 5 joueurs présents pour lancer le calcul (actuellement ${presentCount}).`
          : `Maximum 8 joueurs présents gérés sur la feuille (actuellement ${presentCount}).`;
    } else {
      els.presentAlert.classList.add("hidden");
    }

    els.btnGenerate.disabled = !isValidCount;
    els.btnVariant.disabled = !isValidCount;

    if (ws.roster.length === 0) {
      els.rosterList.innerHTML =
        '<p class="text-sm text-slate-500 text-center py-6">Aucun joueur enregistré. Ajoutez vos premiers joueurs ci-dessus.</p>';
      return;
    }

    const hierarchyActive = ws.prefs.intraLevelHierarchy !== false;

    els.rosterList.innerHTML = LEVELS.map((level) => {
      const group = ws.roster.filter((p) => p.level === level);
      if (group.length === 0) return "";
      const badgeClass = LEVEL_BADGE_CLASSES[level] || "";
      const groupPresentCount = group.filter((p) => p.present).length;
      const hintLabel = hierarchyActive
        ? `<span class="text-[11px] font-semibold text-slate-400">Priorité 1 → ${group.length}</span>`
        : `<span class="text-[11px] font-medium text-slate-400">Ordre aléatoire</span>`;

      const rowsHtml = group
        .map((player, lvlIdx) => {
          const checkedAttr = player.present ? "checked" : "";
          const rowStyle = player.present
            ? "bg-white border-slate-200"
            : "bg-slate-50 border-slate-200/70 opacity-70";
          const numLabel = player.number ? `#${escapeHtml(player.number)}` : "";
          const rankBadgeClass = hierarchyActive
            ? "bg-slate-900 text-white"
            : "bg-slate-100 text-slate-400";
          const isFirst = lvlIdx === 0;
          const isLast = lvlIdx === group.length - 1;

          return `
            <div
              draggable="true"
              data-player-id="${escapeHtml(player.id)}"
              data-player-level="${escapeHtml(player.level)}"
              class="roster-row flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 p-2.5 rounded-xl border ${rowStyle} transition"
            >
              <div class="flex items-center gap-2.5 min-w-0">
                <span class="hidden sm:inline drag-handle text-slate-300 hover:text-slate-500 px-0.5 text-sm leading-none shrink-0" title="Glisser pour réordonner dans ce niveau" aria-hidden="true">⋮⋮</span>
                <span class="w-6 h-6 sm:w-5 sm:h-5 rounded-md text-xs sm:text-[11px] font-extrabold inline-flex items-center justify-center shrink-0 ${rankBadgeClass}" title="Rang dans le niveau ${escapeHtml(level)}">${lvlIdx + 1}</span>
                <label class="relative inline-flex items-center cursor-pointer shrink-0" title="Présent au match">
                  <input type="checkbox" class="sr-only peer" data-toggle-present="${escapeHtml(player.id)}" ${checkedAttr}>
                  <div class="w-11 h-6 sm:w-10 sm:h-5 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 sm:after:h-4 sm:after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
                </label>
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    ${numLabel ? `<span class="text-xs font-bold text-slate-400">${numLabel}</span>` : ""}
                    <span class="font-semibold text-slate-900 text-sm truncate">${escapeHtml(player.name)}</span>
                  </div>
                </div>
              </div>
              <div class="flex items-center justify-end gap-1 shrink-0 pt-1 sm:pt-0 border-t border-slate-100 sm:border-0">
                <button type="button" data-move-up="${escapeHtml(player.id)}" ${isFirst ? "disabled" : ""}
                  class="min-w-[38px] min-h-[36px] sm:min-w-[28px] sm:min-h-[28px] inline-flex items-center justify-center rounded-lg bg-slate-100 sm:bg-transparent text-slate-700 sm:text-slate-500 hover:text-slate-900 hover:bg-slate-200 sm:hover:bg-slate-100 disabled:opacity-25 disabled:pointer-events-none text-sm sm:text-xs font-bold" title="Monter dans ce niveau" aria-label="Monter ${escapeHtml(player.name)}">
                  ↑
                </button>
                <button type="button" data-move-down="${escapeHtml(player.id)}" ${isLast ? "disabled" : ""}
                  class="min-w-[38px] min-h-[36px] sm:min-w-[28px] sm:min-h-[28px] inline-flex items-center justify-center rounded-lg bg-slate-100 sm:bg-transparent text-slate-700 sm:text-slate-500 hover:text-slate-900 hover:bg-slate-200 sm:hover:bg-slate-100 disabled:opacity-25 disabled:pointer-events-none text-sm sm:text-xs font-bold" title="Descendre dans ce niveau" aria-label="Descendre ${escapeHtml(player.name)}">
                  ↓
                </button>
                <button type="button" data-edit-player="${escapeHtml(player.id)}"
                  class="min-h-[36px] sm:min-h-[28px] px-2.5 sm:px-2 py-1 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 text-xs font-semibold" title="Modifier">
                  Édit.
                </button>
                <button type="button" data-delete-player="${escapeHtml(player.id)}"
                  class="min-h-[36px] sm:min-h-[28px] px-2.5 sm:px-2 py-1 rounded-lg text-red-600 hover:bg-red-50 text-xs font-semibold" title="Supprimer">
                  Suppr.
                </button>
              </div>
            </div>
          `;
        })
        .join("");

      return `
        <div class="space-y-1.5 pt-1 first:pt-0">
          <div class="flex items-center justify-between px-1">
            <div class="flex items-center gap-2">
              <span class="text-[11px] font-bold px-2 py-0.5 rounded-md border ${badgeClass}">${escapeHtml(level)}</span>
              <span class="text-[11px] font-medium text-slate-500">${groupPresentCount}/${group.length} présent${groupPresentCount > 1 ? "s" : ""}</span>
            </div>
            ${hintLabel}
          </div>
          <div class="space-y-1.5">
            ${rowsHtml}
          </div>
        </div>
      `;
    }).join("");
  }

  // --- Rendu Configuration du match ---

  function renderConfig() {
    const ws = workspace();
    els.matchTitleInput.value = ws.prefs.matchTitle || "Match U11 (4c4)";

    els.modeButtons.forEach((btn) => {
      const active = btn.dataset.mode === ws.prefs.mode;
      btn.className = active
        ? "flex-1 min-h-[44px] py-2.5 px-3 rounded-xl text-sm font-bold bg-slate-900 text-white shadow-sm transition"
        : "flex-1 min-h-[44px] py-2.5 px-3 rounded-xl text-sm font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 transition";
    });

    els.modeDesc.textContent =
      ws.prefs.mode === "equilibre"
        ? "Temps de jeu le plus égal possible pour chaque joueur présent."
        : "Donne +2 min 30 aux Majeurs en ajustant sur les Débutants les plus dotés.";

    const hierarchyActive = ws.prefs.intraLevelHierarchy !== false;
    els.intraHierarchyButtons.forEach((btn) => {
      const btnVal = btn.dataset.intraHierarchy === "true";
      const active = btnVal === hierarchyActive;
      btn.className = active
        ? "flex-1 min-h-[44px] py-2.5 px-3 rounded-xl text-sm font-bold bg-slate-900 text-white shadow-sm transition"
        : "flex-1 min-h-[44px] py-2.5 px-3 rounded-xl text-sm font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 transition";
    });

    els.intraHierarchyDesc.textContent = hierarchyActive
      ? "L'ordre (1, 2, 3…) dans chaque niveau décide qui reçoit +2 min 30 (ou cède 2 min 30) et joue le début/fin de match."
      : "Les joueurs d'un même niveau sont départagés aléatoirement pour les écarts de temps et le début/fin de match.";

    els.maxSubsButtons.forEach((btn) => {
      const val = Number(btn.dataset.maxSubs);
      const active = val === Number(ws.prefs.maxChangements);
      btn.className = active
        ? "flex-1 min-h-[44px] py-2.5 px-3 rounded-xl text-sm font-bold bg-slate-900 text-white shadow-sm transition"
        : "flex-1 min-h-[44px] py-2.5 px-3 rounded-xl text-sm font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 transition";
    });
  }

  // --- Rendu Bord de terrain & Planning ---

  function getHalfAlertSummaryForSegment(segIndex) {
    const plan = workspace().plan;
    if (!plan) return "";
    let targetSubSeg = null;
    if (segIndex === 4 || segIndex === 5) targetSubSeg = plan.segments[5];
    if (segIndex === 6 || segIndex === 7) targetSubSeg = plan.segments[7];
    if (!targetSubSeg || !targetSubSeg.substitutions || targetSubSeg.substitutions.in.length === 0) {
      return "Aucun changement prévu sur cette demi-période.";
    }
    return targetSubSeg.substitutions.in
      .map((pIn, idx) => {
        const pOut = targetSubSeg.substitutions.out[idx];
        const inTxt = pIn.number ? `#${pIn.number} ${pIn.name}` : pIn.name;
        const outTxt = pOut ? (pOut.number ? `#${pOut.number} ${pOut.name}` : pOut.name) : "";
        return `${inTxt} ⇄ ${outTxt}`;
      })
      .join("  •  ");
  }

  function renderLiveHeader() {
    const ws = workspace();
    if (!ws.plan) {
      els.timerActivePeriod.textContent = "Aucune période sélectionnée";
      els.halfAlertBanner.classList.add("hidden");
      return;
    }

    const activeIdx = Math.min(
      Math.max(0, ws.liveState.activeSegmentIndex || 0),
      ws.plan.segments.length - 1
    );
    const seg = ws.plan.segments[activeIdx];
    els.timerActivePeriod.textContent = `Période en cours : ${seg.label}`;

    const isP5OrP6 = activeIdx >= 4;
    if (halfAlertVisible && isP5OrP6) {
      els.halfAlertDetails.textContent = getHalfAlertSummaryForSegment(activeIdx);
      els.halfAlertBanner.classList.remove("hidden");
    } else {
      els.halfAlertBanner.classList.add("hidden");
    }
  }

  function renderSubstitutionsHtml(seg) {
    if (!seg.substitutions) return '<span class="text-xs text-slate-400">—</span>';
    if (seg.substitutions.in.length === 0) {
      return '<span class="text-xs font-medium text-slate-500">Aucun changement</span>';
    }
    return seg.substitutions.in
      .map((pIn, subIdx) => {
        const pOut = seg.substitutions.out[subIdx];
        return `
          <div class="inline-flex items-center gap-1.5 bg-orange-100 border border-orange-300 text-orange-950 rounded-lg px-2 py-1 text-xs font-bold mb-1 mr-1">
            <span class="text-emerald-700">+ ${escapeHtml(pIn.name)}</span>
            <span class="text-orange-600">⇄</span>
            <span class="text-red-700">− ${pOut ? escapeHtml(pOut.name) : ""}</span>
          </div>
        `;
      })
      .join("");
  }

  function renderPlanning() {
    const ws = workspace();
    const plan = ws.plan;
    if (!plan) {
      els.planningEmpty.classList.remove("hidden");
      els.planningContent.classList.add("hidden");
      els.btnPrint.disabled = true;
      els.btnCopyText.disabled = true;
      renderLiveHeader();
      return;
    }

    els.planningEmpty.classList.add("hidden");
    els.planningContent.classList.remove("hidden");
    els.btnPrint.disabled = false;
    els.btnCopyText.disabled = false;

    const modeLabel = plan.meta.mode === "hierarchise" ? "Hiérarchisé" : "Équilibré";
    els.printMatchTitle.textContent = ws.prefs.matchTitle || "Match U11 (4 contre 4)";
    els.printMatchMeta.textContent = `${plan.summary.length} joueurs présents • Mode ${modeLabel} • 6 périodes de 5 min`;

    if (plan.meta.notes && plan.meta.notes.length > 0) {
      els.notesBanner.textContent = plan.meta.notes.join(" ");
      els.notesBanner.classList.remove("hidden");
    } else {
      els.notesBanner.classList.add("hidden");
    }

    const activeIdx = ws.liveState.activeSegmentIndex || 0;
    const completedSet = new Set(ws.liveState.completedSegments || []);

    // 1. Vue tableau desktop + impression A4
    els.segmentsTbody.innerHTML = plan.segments
      .map((seg, idx) => {
        const isActive = idx === activeIdx;
        const isDone = completedSet.has(idx);
        const rowClass = isActive
          ? "bg-orange-50/80 ring-2 ring-inset ring-orange-400"
          : isDone
          ? "bg-slate-50/90 opacity-65"
          : "bg-white hover:bg-slate-50/70";

        const statusBadge = isActive
          ? '<span class="no-print inline-block mt-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-orange-600 text-white">En cours</span>'
          : isDone
          ? '<span class="no-print inline-block mt-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">Terminée</span>'
          : "";

        const subsHtml = renderSubstitutionsHtml(seg);
        const courtHtml = seg.on_court.map((p) => renderPlayerChip(p, false)).join(" ");
        const benchHtml =
          seg.bench.length > 0
            ? seg.bench.map((p) => renderPlayerChip(p, true)).join(" ")
            : '<span class="text-xs text-slate-400">Personne</span>';

        return `
          <tr data-segment-row="${idx}" class="border-b border-slate-200 cursor-pointer transition ${rowClass}">
            <td class="py-3 px-3 align-top whitespace-nowrap">
              <div class="font-bold text-slate-900 text-sm">${escapeHtml(seg.id)}</div>
              <div class="text-xs text-slate-500">${escapeHtml(seg.label.replace(seg.id + " ", ""))}</div>
              ${statusBadge}
            </td>
            <td class="py-3 px-3 align-top">
              <div class="flex flex-wrap gap-1.5">${courtHtml}</div>
            </td>
            <td class="py-3 px-3 align-top">
              <div class="flex flex-wrap gap-1">${benchHtml}</div>
            </td>
            <td class="py-3 px-3 align-top">
              ${subsHtml}
            </td>
          </tr>
        `;
      })
      .join("");

    // 2. Vue cartes mobiles sans scroll horizontal
    els.segmentsCards.innerHTML = plan.segments
      .map((seg, idx) => {
        const isActive = idx === activeIdx;
        const isDone = completedSet.has(idx);
        const cardClass = isActive
          ? "bg-orange-50/80 ring-2 ring-inset ring-orange-400"
          : isDone
          ? "bg-slate-50 opacity-70"
          : "bg-white active:bg-slate-50";

        const statusBadge = isActive
          ? '<span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-orange-600 text-white">En cours</span>'
          : isDone
          ? '<span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">Terminée</span>'
          : '<span class="text-[11px] font-medium text-slate-400">Toucher pour sélectionner</span>';

        const courtHtml = seg.on_court.map((p) => renderPlayerChip(p, false)).join("");
        const benchHtml =
          seg.bench.length > 0
            ? seg.bench.map((p) => renderPlayerChip(p, true)).join("")
            : '<span class="text-xs text-slate-400">Personne</span>';
        const subsBlock = seg.substitutions
          ? `
            <div class="pt-2 border-t border-orange-200/70">
              <div class="text-[11px] font-bold uppercase tracking-wider text-orange-700 mb-1">⚡ Changements 2 min 30</div>
              <div class="flex flex-wrap gap-1">${renderSubstitutionsHtml(seg)}</div>
            </div>
          `
          : "";

        return `
          <div data-segment-row="${idx}" class="p-3.5 space-y-2.5 cursor-pointer transition ${cardClass}">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-baseline gap-2">
                <span class="font-extrabold text-slate-900 text-base">${escapeHtml(seg.id)}</span>
                <span class="text-xs font-medium text-slate-500">${escapeHtml(seg.label.replace(seg.id + " ", ""))}</span>
              </div>
              ${statusBadge}
            </div>
            <div>
              <div class="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Terrain (4)</div>
              <div class="flex flex-wrap gap-1.5">${courtHtml}</div>
            </div>
            <div>
              <div class="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Banc</div>
              <div class="flex flex-wrap gap-1">${benchHtml}</div>
            </div>
            ${subsBlock}
          </div>
        `;
      })
      .join("");

    // 3. Récapitulatif des temps de jeu
    const maxUnits = Math.max(...plan.summary.map((p) => p.units), 1);
    const totalMinutes = plan.summary.reduce((acc, p) => acc + p.units * 2.5, 0);
    els.summaryTotalTime.textContent = `Total réparti : ${totalMinutes} min`;

    els.summaryContainer.innerHTML = plan.summary
      .map((p) => {
        const pct = Math.round((p.units / 12) * 100);
        const barColor = LEVEL_DOT_CLASSES[p.level] || "bg-slate-700";
        const badgeClass = LEVEL_BADGE_CLASSES[p.level] || "";
        const numTxt = p.number ? `#${escapeHtml(p.number)} ` : "";
        return `
          <div class="p-2.5 rounded-xl border border-slate-200 bg-slate-50/70">
            <div class="flex items-center justify-between gap-2 mb-1.5">
              <div class="flex items-center gap-2 min-w-0">
                <span class="font-bold text-slate-900 text-sm truncate">${numTxt}${escapeHtml(p.name)}</span>
                <span class="text-[11px] font-semibold px-1.5 py-0.5 rounded border ${badgeClass}">${escapeHtml(p.level)}</span>
              </div>
              <span class="font-extrabold text-slate-900 text-sm whitespace-nowrap">${escapeHtml(p.formatted_time)}</span>
            </div>
            <div class="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
              <div class="h-full ${barColor} rounded-full transition-all duration-300" style="width: ${Math.max(pct, Math.round((p.units / maxUnits) * 85))}%"></div>
            </div>
          </div>
        `;
      })
      .join("");

    renderPlanningViewTabs();
    renderCourtView(plan);
    renderTimelineView(plan);
    renderLiveHeader();
  }

  function renderPlanningViewTabs() {
    const currentView = workspace().prefs.planningView || "table";
    els.planningViewButtons.forEach((btn) => {
      const active = btn.dataset.planningView === currentView;
      btn.setAttribute("aria-selected", active ? "true" : "false");
      btn.className = active
        ? "flex-1 min-h-[42px] whitespace-nowrap py-2 px-3 rounded-xl text-xs sm:text-sm font-bold bg-slate-900 text-white shadow-sm transition"
        : "flex-1 min-h-[42px] whitespace-nowrap py-2 px-3 rounded-xl text-xs sm:text-sm font-semibold text-slate-600 hover:bg-slate-100 transition";
    });
    els.viewTable.classList.toggle("hidden", currentView !== "table");
    els.viewCourt.classList.toggle("hidden", currentView !== "court");
    els.viewTimeline.classList.toggle("hidden", currentView !== "timeline");
  }

  function buildCourtSvg(toSeg, enteringIds, leavingIds, isKickoff = false) {
    const courtPlayers = toSeg.on_court;
    const benchPlayers = toSeg.bench;

    const courtPositions = [
      { x: 95, y: 74 },
      { x: 245, y: 74 },
      { x: 95, y: 154 },
      { x: 245, y: 154 },
    ];

    const courtNodes = courtPlayers
      .map((p, i) => {
        const pos = courtPositions[i] || { x: 170, y: 114 };
        const isNew = enteringIds.has(p.id);
        const fill = isNew ? "#059669" : "#1e293b";
        const badge = isKickoff ? "DÉBUTE ↗" : isNew ? "ENTRE ↗" : "RESTE";
        const shortNum = p.number ? `#${escapeHtml(p.number)}` : escapeHtml(p.name.slice(0, 2).toUpperCase());
        const shortName = escapeHtml(p.name.length > 9 ? `${p.name.slice(0, 8)}…` : p.name);
        return `
          <g transform="translate(${pos.x}, ${pos.y})">
            <rect x="-56" y="-26" width="112" height="52" rx="12"
                  fill="#ffffff" stroke="${fill}" stroke-width="${isNew ? 2.5 : 1.5}" />
            <circle cx="-35" cy="0" r="14" fill="${fill}" />
            <text x="-35" y="4" text-anchor="middle" font-size="11" font-weight="800" fill="#ffffff">${shortNum}</text>
            <text x="-15" y="-3" text-anchor="start" font-size="12" font-weight="800" fill="#0f172a">${shortName}</text>
            <text x="-15" y="13" text-anchor="start" font-size="10.5" font-weight="700" fill="${fill}">${badge}</text>
          </g>
        `;
      })
      .join("");

    const benchCount = benchPlayers.length;
    const benchWidth = benchCount >= 4 ? 78 : 96;
    const benchNodes = benchPlayers
      .map((p, i) => {
        const x = benchCount >= 4
          ? (340 / benchCount) * (i + 0.5)
          : (340 / (benchCount + 1)) * (i + 1);
        const isLeaving = leavingIds.has(p.id);
        const stroke = isLeaving ? "#dc2626" : "#cbd5e1";
        const statusTxt = isLeaving ? "SORT ↘" : "BANC";
        const statusCol = isLeaving ? "#dc2626" : "#64748b";
        const numPrefix = p.number ? `#${escapeHtml(p.number)} ` : "";
        const maxLen = benchCount >= 4 ? 7 : 9;
        const shortName = escapeHtml(p.name.length > maxLen ? `${p.name.slice(0, maxLen - 1)}…` : p.name);
        return `
          <g transform="translate(${x}, 250)">
            <rect x="${-benchWidth / 2}" y="-22" width="${benchWidth}" height="44" rx="10"
                  fill="#ffffff" stroke="${stroke}" stroke-width="${isLeaving ? 2 : 1}" />
            <text x="0" y="-3" text-anchor="middle" font-size="11" font-weight="800" fill="#0f172a">${numPrefix}${shortName}</text>
            <text x="0" y="13" text-anchor="middle" font-size="10.5" font-weight="700" fill="${statusCol}">${statusTxt}</text>
          </g>
        `;
      })
      .join("");

    return `
      <svg viewBox="0 0 340 292" class="w-full h-auto block" role="img" aria-label="Schéma terrain et banc">
        <rect x="8" y="8" width="324" height="196" rx="16" fill="#fff7ed" stroke="#fed7aa" stroke-width="1.5" />
        <path d="M 110 8 L 110 66 Q 170 96 230 66 L 230 8" fill="none" stroke="#fdba74" stroke-width="1.2" stroke-dasharray="4 3" />
        <circle cx="170" cy="204" r="28" fill="none" stroke="#fdba74" stroke-width="1.2" />
        <text x="170" y="26" text-anchor="middle" font-size="11" font-weight="800" fill="#9a3412">TERRAIN (4 JOUEURS)</text>
        ${courtNodes}
        <text x="170" y="220" text-anchor="middle" font-size="11" font-weight="800" fill="#64748b">BANC (${benchCount})</text>
        ${benchNodes}
      </svg>
    `;
  }

  function renderCourtView(plan) {
    if (!plan || !plan.segments || plan.segments.length < 2) return;
    const maxIdx = plan.segments.length - 1;
    activeCourtTransitionIdx = Math.min(Math.max(0, activeCourtTransitionIdx), maxIdx);

    els.courtTransitionSteps.innerHTML = plan.segments
      .map((seg, idx) => {
        const isCurrent = idx === activeCourtTransitionIdx;
        const btnClass = isCurrent
          ? "bg-slate-900 text-white border-slate-900 shadow-sm"
          : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100";
        if (idx === 0) {
          return `
            <button type="button" data-court-step="0"
              class="whitespace-nowrap px-3 py-1.5 rounded-xl text-xs font-bold border transition ${btnClass}">
              🏀 P1 (Départ)
            </button>
          `;
        }
        const prev = plan.segments[idx - 1];
        const isMid = seg.id === "P5b" || seg.id === "P6b";
        const zap = isMid ? "⚡ " : "";
        return `
          <button type="button" data-court-step="${idx}"
            class="whitespace-nowrap px-3 py-1.5 rounded-xl text-xs font-bold border transition ${btnClass}">
            ${zap}${escapeHtml(prev.id)} → ${escapeHtml(seg.id)}
          </button>
        `;
      })
      .join("");

    const isKickoff = activeCourtTransitionIdx === 0;
    const toSeg = plan.segments[activeCourtTransitionIdx];
    els.courtPeriodLabel.textContent = toSeg.label;

    if (isKickoff) {
      const starters = toSeg.on_court;
      const benchStart = toSeg.bench;

      els.courtTransitionBadge.textContent = "Coup d'envoi — 4 de départ";
      els.courtTransitionCount.textContent = `${starters.length} entrées • ${benchStart.length} au banc`;
      const namesTxt = starters
        .map((p) => (p.number ? `${p.name} (#${p.number})` : p.name))
        .join(", ");
      els.courtCoachPhrase.textContent = `« Coup d'envoi (P1) : sur le terrain ${namesTxt} ! »`;

      els.courtSwapsTitle.textContent = "Entrées au coup d'envoi (P1)";
      els.courtSwapsSubtitle.textContent = "4 titulaires";
      els.courtSwapPairs.innerHTML = `
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
          ${starters
            .map((p) => {
              const num = p.number ? `#${escapeHtml(p.number)}` : "IN";
              return `
                <div class="flex items-center gap-2.5 p-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70">
                  <span class="w-8 h-8 rounded-lg bg-emerald-600 text-white text-xs font-extrabold inline-flex items-center justify-center shrink-0">${num}</span>
                  <div class="min-w-0">
                    <div class="text-xs sm:text-sm font-extrabold text-slate-900 truncate">${escapeHtml(p.name)}</div>
                    <div class="text-[11px] font-bold text-emerald-700">↗ ENTRE (${escapeHtml(p.level)})</div>
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>
      `;

      els.courtStayCourtCount.textContent = "0";
      els.courtStayCourtList.innerHTML =
        '<span class="text-xs text-slate-400">Début du match</span>';

      els.courtStayBenchTitle.textContent = "Restent au banc (P1)";
      els.courtStayBenchCount.textContent = `${benchStart.length}`;
      els.courtStayBenchList.innerHTML =
        benchStart.length > 0
          ? benchStart.map((p) => renderPlayerChip(p, true)).join(" ")
          : '<span class="text-xs text-slate-400">Personne</span>';

      els.courtSvgContainer.innerHTML = buildCourtSvg(
        toSeg,
        new Set(starters.map((p) => p.id)),
        new Set(),
        true
      );
    } else {
      const fromSeg = plan.segments[activeCourtTransitionIdx - 1];
      const fromIds = new Set(fromSeg.on_court.map((p) => p.id));
      const toIds = new Set(toSeg.on_court.map((p) => p.id));

      const entering = toSeg.on_court.filter((p) => !fromIds.has(p.id));
      const leaving = fromSeg.on_court.filter((p) => !toIds.has(p.id));
      const stayCourt = toSeg.on_court.filter((p) => fromIds.has(p.id));
      const stayBench = toSeg.bench.filter((p) => !fromIds.has(p.id));

      const isMidPeriod = toSeg.id === "P5b" || toSeg.id === "P6b";
      els.courtTransitionBadge.textContent = isMidPeriod
        ? "Changement à la mi-période (2 min 30)"
        : "Changement entre deux périodes";
      els.courtTransitionCount.textContent =
        entering.length === 0
          ? "Aucun changement"
          : `${entering.length} changement${entering.length > 1 ? "s" : ""}`;

      if (entering.length === 0) {
        els.courtCoachPhrase.textContent = "« On garde exactement le même quatuor sur le terrain ! »";
      } else {
        const pairsTxt = entering.map((pIn, idx) => {
          const pOut = leaving[idx];
          const inTxt = pIn.number ? `${pIn.name} (#${pIn.number})` : pIn.name;
          const outTxt = pOut ? (pOut.number ? `${pOut.name} (#${pOut.number})` : pOut.name) : "";
          return `${inTxt} à la place de ${outTxt}`;
        });
        const prefix = isMidPeriod ? "À 2'30, changement à la table : " : `Pour ${toSeg.id}, on change : `;
        els.courtCoachPhrase.textContent = `« ${prefix}${pairsTxt.join(" ; ")} ! »`;
      }

      els.courtSwapsTitle.textContent = "Changements à effectuer";
      els.courtSwapsSubtitle.textContent = "Paires directes";
      if (entering.length === 0) {
        els.courtSwapPairs.innerHTML =
          '<p class="text-xs text-slate-500 py-1">Aucun remplacement sur cette transition.</p>';
      } else {
        els.courtSwapPairs.innerHTML = entering
          .map((pIn, idx) => {
            const pOut = leaving[idx];
            const inNum = pIn.number ? `#${escapeHtml(pIn.number)}` : "IN";
            const outNum = pOut && pOut.number ? `#${escapeHtml(pOut.number)}` : "OUT";
            return `
              <div class="grid grid-cols-11 items-center gap-1.5 p-2 rounded-xl border border-slate-200 bg-slate-50/70">
                <div class="col-span-5 flex items-center gap-2 min-w-0 p-2 rounded-lg border border-emerald-200 bg-emerald-50/70">
                  <span class="w-7 h-7 rounded-lg bg-emerald-600 text-white text-xs font-extrabold inline-flex items-center justify-center shrink-0">${inNum}</span>
                  <div class="min-w-0">
                    <div class="text-xs font-extrabold text-slate-900 truncate">${escapeHtml(pIn.name)}</div>
                    <div class="text-[11px] font-bold text-emerald-700">↗ ENTRE</div>
                  </div>
                </div>
                <div class="col-span-1 text-center font-extrabold text-slate-400">⇄</div>
                <div class="col-span-5 flex items-center gap-2 min-w-0 p-2 rounded-lg border border-red-200 bg-red-50/70">
                  <span class="w-7 h-7 rounded-lg bg-red-600 text-white text-xs font-extrabold inline-flex items-center justify-center shrink-0">${outNum}</span>
                  <div class="min-w-0">
                    <div class="text-xs font-extrabold text-slate-900 truncate">${pOut ? escapeHtml(pOut.name) : ""}</div>
                    <div class="text-[11px] font-bold text-red-700">↘ SORT</div>
                  </div>
                </div>
              </div>
            `;
          })
          .join("");
      }

      els.courtStayCourtCount.textContent = `${stayCourt.length}`;
      els.courtStayCourtList.innerHTML =
        stayCourt.length > 0
          ? stayCourt.map((p) => renderPlayerChip(p, true)).join(" ")
          : '<span class="text-xs text-slate-400">Aucun</span>';

      els.courtStayBenchTitle.textContent = "Restent au banc";
      els.courtStayBenchCount.textContent = `${stayBench.length}`;
      els.courtStayBenchList.innerHTML =
        stayBench.length > 0
          ? stayBench.map((p) => renderPlayerChip(p, true)).join(" ")
          : '<span class="text-xs text-slate-400">Personne</span>';

      els.courtSvgContainer.innerHTML = buildCourtSvg(
        toSeg,
        new Set(entering.map((p) => p.id)),
        new Set(leaving.map((p) => p.id)),
        false
      );
    }

    els.btnCourtPrev.disabled = activeCourtTransitionIdx === 0;
    els.btnCourtNext.disabled = activeCourtTransitionIdx >= maxIdx;
  }

  function renderTimelineView(plan) {
    if (!plan || !plan.summary) return;
    const activeSegIdx = workspace().liveState.activeSegmentIndex || 0;

    els.timelineTbody.innerHTML = plan.summary
      .map((player) => {
        const isDimmed = focusedTimelinePlayerId && focusedTimelinePlayerId !== player.id;
        const barColor = LEVEL_DOT_CLASSES[player.level] || "bg-slate-700";
        const numTxt = player.number ? `#${escapeHtml(player.number)} ` : "";
        const playsAt = (segIdx) =>
          plan.segments[segIdx].on_court.some((p) => p.id === player.id);

        const cellsParts = [];
        for (let idx = 0; idx < plan.segments.length; idx++) {
          const seg = plan.segments[idx];
          const playing = playsAt(idx);
          const prevPlaying = idx > 0 ? playsAt(idx - 1) : false;

          // Fusionne P5a+P5b (idx 4+5) ou P6a+P6b (idx 6+7) en un seul bloc si le joueur joue toute la période
          if ((idx === 4 || idx === 6) && playing && playsAt(idx + 1)) {
            const nextSeg = plan.segments[idx + 1];
            const periodName = idx === 4 ? "P5 (20' - 25')" : "P6 (25' - 30')";
            const isActiveMerged = activeSegIdx === idx || activeSegIdx === idx + 1;
            const activeRing = isActiveMerged ? "ring-2 ring-orange-400 ring-offset-1" : "";
            const periodBorder = nextSeg.id === "P5b" ? "border-r border-slate-200" : "";
            const justEntered = !prevPlaying;
            cellsParts.push(`
              <td colspan="2" class="py-1.5 px-1 ${periodBorder}">
                <div class="h-8 rounded-lg ${barColor} ${activeRing} flex items-center justify-center text-xs font-extrabold text-white"
                     title="${escapeHtml(player.name)} joue tout ${periodName}">
                  ${justEntered ? "▸" : "●"}
                </div>
              </td>
            `);
            idx++;
            continue;
          }

          const isActiveCol = idx === activeSegIdx;
          const activeRing = isActiveCol ? "ring-2 ring-orange-400 ring-offset-1" : "";
          const isHalfSeg = seg.weight === 1;
          const cellPad = isHalfSeg ? "px-0.5" : "px-1";
          const periodBorder = seg.id === "P4" || seg.id === "P5b" ? "border-r border-slate-200" : "";

          if (playing) {
            const justEntered = idx > 0 && !prevPlaying;
            cellsParts.push(`
              <td class="py-1.5 ${cellPad} ${periodBorder}">
                <div class="h-8 rounded-lg ${barColor} ${activeRing} flex items-center justify-center text-xs font-extrabold text-white"
                     title="${escapeHtml(player.name)} joue en ${escapeHtml(seg.label)}">
                  ${justEntered ? "▸" : "●"}
                </div>
              </td>
            `);
          } else {
            cellsParts.push(`
              <td class="py-1.5 ${cellPad} ${periodBorder}">
                <div class="h-8 rounded-lg border border-slate-200 bench-pattern ${activeRing} flex items-center justify-center text-xs text-slate-400"
                     title="${escapeHtml(player.name)} au banc en ${escapeHtml(seg.label)}">
                  —
                </div>
              </td>
            `);
          }
        }

        return `
          <tr data-timeline-player="${escapeHtml(player.id)}"
              class="border-b border-slate-200 cursor-pointer hover:bg-slate-50 transition ${isDimmed ? "opacity-30" : ""}">
            <td class="py-2 pr-2 overflow-hidden">
              <div class="flex items-center gap-1.5 min-w-0">
                <span class="w-2.5 h-2.5 rounded-full shrink-0 ${barColor}"></span>
                <span class="text-xs sm:text-sm font-bold text-slate-900 truncate">${numTxt}${escapeHtml(player.name)}</span>
              </div>
            </td>
            ${cellsParts.join("")}
            <td class="py-2 pl-2 text-right whitespace-nowrap text-xs sm:text-sm font-extrabold text-slate-900">
              ${escapeHtml(player.formatted_time)}
            </td>
          </tr>
        `;
      })
      .join("");

    els.btnClearTimelineFocus.classList.toggle("hidden", !focusedTimelinePlayerId);
  }

  function generatePlan(useNewVariant = false, { explicitSeed = null, silent = false, switchTab = true } = {}) {
    const present = getPresentPlayers();
    if (present.length < 5 || present.length > 8) {
      if (!silent) showToast("Sélectionnez entre 5 et 8 joueurs présents.", true);
      return false;
    }

    const ws = workspace();
    const intraLevelHierarchy = ws.prefs.intraLevelHierarchy !== false;
    const rankCounters = { Majeur: 0, Confirmé: 0, Débutant: 0 };
    const orderedPresent = LEVELS.flatMap((lvl) => present.filter((p) => p.level === lvl));

    const playersPayload = orderedPresent.map(({ id, name, number, level }) => ({
      id,
      name,
      number,
      level,
      rank: ++rankCounters[level],
    }));

    const seed =
      explicitSeed != null
        ? Number(explicitSeed)
        : useNewVariant
        ? Math.floor(Math.random() * 999999) + 1
        : null;

    try {
      const result = window.BasketSolver.solve(
        playersPayload,
        ws.prefs.mode,
        Number(ws.prefs.maxChangements),
        seed,
        intraLevelHierarchy
      );

      ws.plan = result;
      ws.liveState = { activeSegmentIndex: 0, completedSegments: [] };
      activeCourtTransitionIdx = 0;
      focusedTimelinePlayerId = null;
      halfAlertVisible = false;
      persist();
      renderPlanning();
      if (switchTab) switchMobileTab("planning");
      if (!silent) {
        showToast(useNewVariant ? "Nouvelle variante générée !" : "Planning prêt !");
      }
      return true;
    } catch (err) {
      if (!silent) showToast(err.message || "Impossible de calculer les rotations.", true);
      return false;
    }
  }

  function handleSegmentInteraction(e) {
    const row = e.target.closest("[data-segment-row]");
    const ws = workspace();
    if (!row || !ws.plan) return;
    const idx = Number(row.dataset.segmentRow);
    const prevIdx = ws.liveState.activeSegmentIndex || 0;
    const completed = new Set(ws.liveState.completedSegments || []);

    if (idx === prevIdx) {
      if (completed.has(idx)) {
        completed.delete(idx);
      } else {
        completed.add(idx);
      }
    } else {
      for (let i = 0; i < idx; i++) completed.add(i);
      completed.delete(idx);
      ws.liveState.activeSegmentIndex = idx;
      activeCourtTransitionIdx = idx;
      halfAlertVisible = false;
    }

    ws.liveState.completedSegments = Array.from(completed);
    persist();
    renderPlanning();
  }

  function switchMobileTab(tabName) {
    if (tabName === "roster") {
      els.rosterPanel.classList.remove("hidden");
      els.planningPanel.classList.add("hidden");
      els.planningPanel.classList.add("lg:block");
      els.tabRoster.className = "flex-1 min-h-[44px] py-2.5 text-sm font-bold rounded-xl bg-slate-900 text-white";
      els.tabPlanning.className = "flex-1 min-h-[44px] py-2.5 text-sm font-semibold rounded-xl text-slate-600";
    } else {
      els.rosterPanel.classList.add("hidden");
      els.rosterPanel.classList.add("lg:block");
      els.planningPanel.classList.remove("hidden");
      els.tabPlanning.className = "flex-1 min-h-[44px] py-2.5 text-sm font-bold rounded-xl bg-slate-900 text-white";
      els.tabRoster.className = "flex-1 min-h-[44px] py-2.5 text-sm font-semibold rounded-xl text-slate-600";
    }
  }

  function movePlayerInLevel(playerId, delta) {
    const ws = workspace();
    const player = ws.roster.find((p) => p.id === playerId);
    if (!player) return;
    const levelIndices = [];
    ws.roster.forEach((p, idx) => {
      if (p.level === player.level) levelIndices.push(idx);
    });
    const pos = levelIndices.findIndex((idx) => ws.roster[idx].id === playerId);
    const targetPos = pos + delta;
    if (pos === -1 || targetPos < 0 || targetPos >= levelIndices.length) return;

    const iA = levelIndices[pos];
    const iB = levelIndices[targetPos];
    const tmp = ws.roster[iA];
    ws.roster[iA] = ws.roster[iB];
    ws.roster[iB] = tmp;

    persist();
    renderRoster();
  }

  function reorderPlayerInLevel(draggedId, targetId, insertAfter) {
    if (!draggedId || !targetId || draggedId === targetId) return;
    const ws = workspace();
    const dragged = ws.roster.find((p) => p.id === draggedId);
    const target = ws.roster.find((p) => p.id === targetId);
    if (!dragged || !target || dragged.level !== target.level) return;

    const level = dragged.level;
    const group = ws.roster.filter((p) => p.level === level && p.id !== draggedId);
    const targetIdx = group.findIndex((p) => p.id === targetId);
    if (targetIdx === -1) return;
    group.splice(insertAfter ? targetIdx + 1 : targetIdx, 0, dragged);

    let cursor = 0;
    ws.roster = ws.roster.map((p) => (p.level === level ? group[cursor++] : p));
    persist();
    renderRoster();
  }

  function clearDragIndicators() {
    els.rosterList.querySelectorAll(".roster-row").forEach((row) => {
      row.classList.remove("dragging", "drag-over-top", "drag-over-bottom");
    });
  }

  function rotateOrderByLevel() {
    const ws = workspace();
    const nextSlots = {};

    LEVELS.forEach((lvl) => {
      const group = ws.roster.filter((p) => p.level === lvl);
      if (group.length > 1) {
        nextSlots[lvl] = group.slice(1).concat(group[0]);
      } else {
        nextSlots[lvl] = group;
      }
    });

    const cursors = { Majeur: 0, Confirmé: 0, Débutant: 0 };
    ws.roster = ws.roster.map((p) => {
      const idx = cursors[p.level]++;
      return nextSlots[p.level][idx];
    });

    persist();
    renderRoster();
    showToast("Ordre des joueurs tourné par niveau !");
  }

  function resetForm() {
    editingPlayerId = null;
    els.formTitle.textContent = "Ajouter un joueur";
    els.playerName.value = "";
    els.playerNumber.value = "";
    els.playerLevel.value = "Confirmé";
    els.btnSubmitPlayer.textContent = "Ajouter";
    els.btnCancelEdit.classList.add("hidden");
  }

  function renderAll() {
    renderConfigsPanel();
    renderRoster();
    renderConfig();
    renderPlanning();
  }

  // --- Chargement depuis un lien URL (#cfg=...) ---

  function clearUrlHash() {
    if (window.location.hash && window.location.hash.startsWith(Codec.HASH_PREFIX)) {
      const cleanUrl = window.location.pathname + window.location.search;
      window.history.replaceState(null, "", cleanUrl);
    }
  }

  function tryLoadFromUrlHash() {
    if (!window.location.hash || !window.location.hash.startsWith(Codec.HASH_PREFIX)) {
      return false;
    }
    try {
      const shared = Codec.decodeConfigFromHash(window.location.hash);
      if (!shared) return false;

      pendingSharedConfig = shared;
      store.activeConfigId = null;
      store.workspace = {
        roster: shared.roster.map((p) => ({ ...p })),
        prefs: Storage.normalizePrefs({ ...workspace().prefs, ...shared.prefs }),
        plan: null,
        liveState: { activeSegmentIndex: 0, completedSegments: [] },
      };
      Storage.saveWorkspace(store, store.workspace);

      const presentCount = getPresentPlayers().length;
      const seed = shared.savedPlanning ? shared.savedPlanning.seed : null;
      if (presentCount >= 5 && presentCount <= 8) {
        generatePlan(false, { explicitSeed: seed, silent: true, switchTab: false });
      }

      els.sharedLinkText.textContent = `« ${shared.name} » (${shared.roster.length} joueurs) chargée depuis le lien partagé.`;
      els.sharedLinkBanner.classList.remove("hidden");
      renderAll();
      return true;
    } catch (err) {
      showToast(err.message || "Impossible de lire ce lien partagé.", true);
      return false;
    }
  }

  // --- Événements Bandeau lien partagé ---

  els.btnSaveSharedLink.addEventListener("click", () => {
    if (!pendingSharedConfig) return;
    try {
      const ws = workspace();
      const saved = Storage.saveConfig(store, {
        name: pendingSharedConfig.name,
        roster: ws.roster,
        prefs: ws.prefs,
        includePlan: Boolean(ws.plan),
        plan: ws.plan,
      });
      pendingSharedConfig = null;
      els.sharedLinkBanner.classList.add("hidden");
      clearUrlHash();
      renderConfigsPanel();
      showToast(`« ${saved.name} » enregistrée sur cet appareil !`);
    } catch (err) {
      showToast(err.message, true);
    }
  });

  els.btnDismissSharedLink.addEventListener("click", () => {
    pendingSharedConfig = null;
    els.sharedLinkBanner.classList.add("hidden");
    clearUrlHash();
  });

  // --- Événements Mes équipes / Configurations ---

  els.configSelect.addEventListener("change", () => {
    const selectedId = els.configSelect.value;
    if (!selectedId) {
      store.activeConfigId = null;
      Storage.saveStore(store);
      renderConfigsPanel();
      return;
    }

    if (selectedId === store.activeConfigId) return;

    if (!confirmDiscardIfDirty("charger cette équipe")) {
      renderConfigsPanel();
      return;
    }

    const loaded = Storage.loadConfigIntoWorkspace(store, selectedId);
    if (!loaded) return;

    closeConfigNameForm();
    resetForm();
    halfAlertVisible = false;
    window.BasketTimer.reset();

    if (!workspace().plan && getPresentPlayers().length >= 5 && getPresentPlayers().length <= 8) {
      const seed = loaded.savedPlanning ? loaded.savedPlanning.seed : null;
      generatePlan(false, { explicitSeed: seed, silent: true, switchTab: false });
    }

    renderAll();
    showToast(`Équipe « ${loaded.name} » chargée.`);
  });

  els.btnConfigSave.addEventListener("click", () => {
    const active = Storage.getActiveConfig(store);
    if (!active) {
      openConfigNameForm("save-as");
      return;
    }
    try {
      const ws = workspace();
      const keepOrIncludePlan = Boolean(ws.plan);
      const saved = Storage.saveConfig(store, {
        id: active.id,
        name: active.name,
        roster: ws.roster,
        prefs: ws.prefs,
        includePlan: keepOrIncludePlan,
        plan: keepOrIncludePlan ? ws.plan : null,
      });
      renderConfigsPanel();
      showToast(`« ${saved.name} » enregistrée !`);
    } catch (err) {
      showToast(err.message, true);
    }
  });

  els.btnConfigSaveAs.addEventListener("click", () => {
    openConfigNameForm("save-as");
  });

  els.btnConfigRename.addEventListener("click", () => {
    if (!Storage.getActiveConfig(store)) return;
    openConfigNameForm("rename");
  });

  els.btnConfigNameCancel.addEventListener("click", closeConfigNameForm);

  els.configNameForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const name = els.configNameInput.value.trim();
    if (!name) {
      showToast("Indiquez un nom d'équipe.", true);
      return;
    }

    try {
      if (configFormMode === "rename") {
        const active = Storage.getActiveConfig(store);
        if (!active) return;
        const renamed = Storage.renameConfig(store, active.id, name);
        closeConfigNameForm();
        renderConfigsPanel();
        showToast(`Renommée en « ${renamed.name} ».`);
      } else {
        const ws = workspace();
        const includePlan = els.configIncludePlan.checked && Boolean(ws.plan);
        const saved = Storage.saveConfig(store, {
          name,
          roster: ws.roster,
          prefs: ws.prefs,
          includePlan,
          plan: includePlan ? ws.plan : null,
        });
        closeConfigNameForm();
        renderConfigsPanel();
        showToast(`Configuration « ${saved.name} » enregistrée !`);
      }
    } catch (err) {
      showToast(err.message, true);
    }
  });

  els.btnConfigNew.addEventListener("click", () => {
    if (!confirmDiscardIfDirty("créer une nouvelle équipe vide")) return;
    Storage.startNewBlankWorkspace(store);
    closeConfigNameForm();
    resetForm();
    halfAlertVisible = false;
    window.BasketTimer.reset();
    renderAll();
    els.playerName.focus();
    showToast("Nouvelle équipe vierge prête. Ajoutez vos joueurs !");
  });

  els.btnConfigDuplicate.addEventListener("click", () => {
    const active = Storage.getActiveConfig(store);
    if (!active) return;
    const copy = Storage.duplicateConfig(store, active.id);
    if (!copy) return;
    renderAll();
    showToast(`Copie « ${copy.name} » créée.`);
  });

  els.btnConfigDelete.addEventListener("click", () => {
    const active = Storage.getActiveConfig(store);
    if (!active) return;
    if (!window.confirm(`Supprimer définitivement la configuration « ${active.name} » ?`)) {
      return;
    }
    Storage.deleteConfig(store, active.id);
    closeConfigNameForm();
    renderConfigsPanel();
    showToast(`« ${active.name} » supprimée.`);
  });

  els.btnConfigShareUrl.addEventListener("click", async () => {
    const ws = workspace();
    if (ws.roster.length === 0) {
      showToast("Ajoutez des joueurs avant de partager un lien.", true);
      return;
    }
    try {
      const snapshot = buildCurrentConfigSnapshot();
      const shareUrl = Codec.buildShareUrl(window.location.href, snapshot, { includeSeed: true });
      const result = await window.BasketExport.shareOrCopy({
        title: `Équipe U11 — ${snapshot.name}`,
        text: `Ouvre la configuration « ${snapshot.name} » dans Rotations Basket U11 :`,
        url: shareUrl,
      });
      if (result === "shared") {
        showToast("Lien de configuration partagé !");
      } else if (result === "copied") {
        showToast("Lien de configuration copié ! Envoyez-le sur WhatsApp ou SMS.");
      }
    } catch (err) {
      showToast(err.message || "Impossible de générer le lien de partage.", true);
    }
  });

  els.btnConfigExportJson.addEventListener("click", () => {
    const ws = workspace();
    if (ws.roster.length === 0) {
      showToast("Aucun joueur à exporter.", true);
      return;
    }
    try {
      const snapshot = buildCurrentConfigSnapshot();
      const json = Codec.serializeSingleConfig(snapshot);
      const filename = `${Codec.slugifyFilename(snapshot.name)}.json`;
      window.BasketExport.downloadJsonFile(filename, json);
      showToast(`Fichier ${filename} téléchargé.`);
    } catch (err) {
      showToast(err.message || "Impossible d'exporter cette équipe.", true);
    }
  });

  els.btnConfigExportAll.addEventListener("click", () => {
    try {
      const json = Codec.serializeLibrary(store.configs);
      const dateStr = new Date().toISOString().slice(0, 10);
      const filename = `basket-u11-equipes-${dateStr}.json`;
      window.BasketExport.downloadJsonFile(filename, json);
      showToast(`Sauvegarde complète (${store.configs.length} équipes) téléchargée.`);
    } catch (err) {
      showToast(err.message || "Aucune équipe enregistrée à sauvegarder.", true);
    }
  });

  els.btnConfigImportJson.addEventListener("click", () => {
    els.configImportFile.value = "";
    els.configImportFile.click();
  });

  els.configImportFile.addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = Codec.parseImportJson(text);
      const { added, updated } = Storage.importConfigs(store, parsed.configs, {
        replaceByName: false,
      });
      const firstImported = added[0] || updated[0];
      if (firstImported) {
        Storage.loadConfigIntoWorkspace(store, firstImported.id);
        if (!workspace().plan && getPresentPlayers().length >= 5 && getPresentPlayers().length <= 8) {
          const seed = firstImported.savedPlanning ? firstImported.savedPlanning.seed : null;
          generatePlan(false, { explicitSeed: seed, silent: true, switchTab: false });
        }
      }
      renderAll();
      const count = added.length + updated.length;
      showToast(
        count === 1
          ? `Configuration « ${firstImported.name} » importée !`
          : `${count} configurations importées avec succès !`
      );
    } catch (err) {
      showToast(err.message || "Fichier JSON invalide.", true);
    }
  });

  // --- Événements onglets mobile ---
  els.tabRoster.addEventListener("click", () => switchMobileTab("roster"));
  els.tabPlanning.addEventListener("click", () => switchMobileTab("planning"));

  // --- Formulaire ajout / édition joueur ---
  els.playerForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const name = els.playerName.value.trim();
    const number = els.playerNumber.value.trim();
    const level = els.playerLevel.value;

    if (!name) {
      showToast("Entrez un prénom.", true);
      return;
    }

    const ws = workspace();
    if (editingPlayerId) {
      ws.roster = ws.roster.map((p) =>
        p.id === editingPlayerId ? { ...p, name, number, level } : p
      );
      showToast(`${name} mis à jour.`);
    } else {
      const id = `p-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      ws.roster.push({
        id,
        name,
        number,
        level,
        present: getPresentPlayers().length < 8,
      });
      showToast(`${name} ajouté à l'effectif.`);
    }

    resetForm();
    persist();
    renderRoster();
  });

  els.btnCancelEdit.addEventListener("click", resetForm);

  // --- Actions sur la liste des joueurs ---
  els.rosterList.addEventListener("change", (e) => {
    const id = e.target.dataset.togglePresent;
    if (!id) return;
    const ws = workspace();
    ws.roster = ws.roster.map((p) =>
      p.id === id ? { ...p, present: e.target.checked } : p
    );
    persist();
    renderRoster();
  });

  els.rosterList.addEventListener("click", (e) => {
    const moveUpId = e.target.closest("[data-move-up]")?.dataset.moveUp;
    if (moveUpId) {
      movePlayerInLevel(moveUpId, -1);
      return;
    }

    const moveDownId = e.target.closest("[data-move-down]")?.dataset.moveDown;
    if (moveDownId) {
      movePlayerInLevel(moveDownId, 1);
      return;
    }

    const editId = e.target.closest("[data-edit-player]")?.dataset.editPlayer;
    if (editId) {
      const player = workspace().roster.find((p) => p.id === editId);
      if (!player) return;
      editingPlayerId = editId;
      els.formTitle.textContent = `Modifier ${player.name}`;
      els.playerName.value = player.name;
      els.playerNumber.value = player.number || "";
      els.playerLevel.value = player.level;
      els.btnSubmitPlayer.textContent = "Enregistrer";
      els.btnCancelEdit.classList.remove("hidden");
      els.playerName.focus();
      return;
    }

    const delId = e.target.closest("[data-delete-player]")?.dataset.deletePlayer;
    if (delId) {
      const ws = workspace();
      ws.roster = ws.roster.filter((p) => p.id !== delId);
      if (editingPlayerId === delId) resetForm();
      persist();
      renderRoster();
      showToast("Joueur supprimé.");
    }
  });

  // Glisser-déposer (desktop) au sein de chaque niveau
  els.rosterList.addEventListener("dragstart", (e) => {
    const row = e.target.closest(".roster-row");
    if (!row) return;
    draggingPlayerId = row.dataset.playerId;
    draggingPlayerLevel = row.dataset.playerLevel;
    row.classList.add("dragging");
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", draggingPlayerId);
    }
  });

  els.rosterList.addEventListener("dragover", (e) => {
    const row = e.target.closest(".roster-row");
    if (!row || !draggingPlayerId) return;
    if (row.dataset.playerLevel !== draggingPlayerLevel) return;
    if (row.dataset.playerId === draggingPlayerId) return;

    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "move";

    els.rosterList.querySelectorAll(".drag-over-top, .drag-over-bottom").forEach((el) => {
      if (el !== row) el.classList.remove("drag-over-top", "drag-over-bottom");
    });

    const rect = row.getBoundingClientRect();
    const isBottom = e.clientY > rect.top + rect.height / 2;
    row.classList.toggle("drag-over-top", !isBottom);
    row.classList.toggle("drag-over-bottom", isBottom);
  });

  els.rosterList.addEventListener("dragleave", (e) => {
    const row = e.target.closest(".roster-row");
    if (!row) return;
    if (!row.contains(e.relatedTarget)) {
      row.classList.remove("drag-over-top", "drag-over-bottom");
    }
  });

  els.rosterList.addEventListener("drop", (e) => {
    const row = e.target.closest(".roster-row");
    if (!row || !draggingPlayerId) return;
    if (row.dataset.playerLevel !== draggingPlayerLevel) return;
    e.preventDefault();

    const targetId = row.dataset.playerId;
    const rect = row.getBoundingClientRect();
    const insertAfter = e.clientY > rect.top + rect.height / 2;
    const draggedId = draggingPlayerId;

    draggingPlayerId = null;
    draggingPlayerLevel = null;
    clearDragIndicators();
    reorderPlayerInLevel(draggedId, targetId, insertAfter);
  });

  els.rosterList.addEventListener("dragend", () => {
    draggingPlayerId = null;
    draggingPlayerLevel = null;
    clearDragIndicators();
  });

  els.btnRotateOrder.addEventListener("click", rotateOrderByLevel);

  els.btnResetDemo.addEventListener("click", () => {
    if (!confirmDiscardIfDirty("charger l'effectif démo (vos équipes enregistrées restent intactes)")) {
      return;
    }
    Storage.resetWorkspaceToDemo(store);
    closeConfigNameForm();
    resetForm();
    halfAlertVisible = false;
    window.BasketTimer.reset();
    generatePlan(false, { silent: true, switchTab: false });
    renderAll();
    showToast("Effectif démo chargé (vos équipes enregistrées sont intactes).");
  });

  // --- Configuration du match ---
  els.matchTitleInput.addEventListener("input", (e) => {
    workspace().prefs.matchTitle = e.target.value;
    persist();
    if (workspace().plan) renderPlanning();
  });

  els.modeButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      workspace().prefs.mode = btn.dataset.mode;
      persist();
      renderConfig();
    });
  });

  els.intraHierarchyButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      workspace().prefs.intraLevelHierarchy = btn.dataset.intraHierarchy === "true";
      persist();
      renderConfig();
      renderRoster();
    });
  });

  els.maxSubsButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      workspace().prefs.maxChangements = Number(btn.dataset.maxSubs);
      persist();
      renderConfig();
    });
  });

  els.btnGenerate.addEventListener("click", () => generatePlan(false));
  els.btnVariant.addEventListener("click", () => generatePlan(true));

  // Sélecteur de visualisation (Tableau / Aperçu terrain / Frise par joueur)
  els.planningViewButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      workspace().prefs.planningView = btn.dataset.planningView;
      persist();
      renderPlanningViewTabs();
    });
  });

  // Navigation dans la vue Aperçu terrain
  els.courtTransitionSteps.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-court-step]");
    const plan = workspace().plan;
    if (!btn || !plan) return;
    activeCourtTransitionIdx = Number(btn.dataset.courtStep);
    renderCourtView(plan);
  });

  els.btnCourtPrev.addEventListener("click", () => {
    const plan = workspace().plan;
    if (!plan || activeCourtTransitionIdx <= 0) return;
    activeCourtTransitionIdx--;
    renderCourtView(plan);
  });

  els.btnCourtNext.addEventListener("click", () => {
    const plan = workspace().plan;
    if (!plan || activeCourtTransitionIdx >= plan.segments.length - 1) return;
    activeCourtTransitionIdx++;
    renderCourtView(plan);
  });

  // Focus joueur dans la vue Frise par joueur
  els.timelineTbody.addEventListener("click", (e) => {
    const row = e.target.closest("[data-timeline-player]");
    const plan = workspace().plan;
    if (!row || !plan) return;
    const id = row.dataset.timelinePlayer;
    focusedTimelinePlayerId = focusedTimelinePlayerId === id ? null : id;
    renderTimelineView(plan);
  });

  els.btnClearTimelineFocus.addEventListener("click", () => {
    focusedTimelinePlayerId = null;
    const plan = workspace().plan;
    if (plan) renderTimelineView(plan);
  });

  // Interaction Bord de terrain : tableau desktop + cartes mobiles
  els.segmentsTbody.addEventListener("click", handleSegmentInteraction);
  els.segmentsCards.addEventListener("click", handleSegmentInteraction);

  // --- Chronomètre 5:00 ---
  window.BasketTimer.init({
    onUpdate: ({ formatted, isRunning }) => {
      els.timerDisplay.textContent = formatted;
      els.btnTimerToggle.textContent = isRunning ? "Pause" : "Démarrer";
      els.btnTimerToggle.className = isRunning
        ? "min-h-[44px] px-4 py-2 rounded-xl font-bold text-sm bg-amber-500 hover:bg-amber-600 text-white transition"
        : "min-h-[44px] px-4 py-2 rounded-xl font-bold text-sm bg-emerald-600 hover:bg-emerald-700 text-white transition";
    },
    onHalfTime: () => {
      const ws = workspace();
      if (!ws.plan) return;
      const activeIdx = ws.liveState.activeSegmentIndex || 0;
      if (activeIdx >= 4) {
        halfAlertVisible = true;
        window.BasketTimer.playAlert("half");
        renderLiveHeader();
      }
    },
    onFinish: () => {
      showToast("Fin de période (0:00) !");
    },
    onWakeLockChange: (active) => {
      els.wakelockBadge.classList.toggle("hidden", !active);
    },
  });

  els.btnTimerSound.addEventListener("click", () => {
    const next = !window.BasketTimer.isAlertsEnabled();
    window.BasketTimer.setAlertsEnabled(next);
    els.btnTimerSound.textContent = next ? "🔔 Alertes" : "🔕 Muet";
    showToast(next ? "Alertes sonores et vibrations activées." : "Alertes coupées.");
  });

  els.btnTimerToggle.addEventListener("click", () => window.BasketTimer.toggle());
  els.btnTimerReset.addEventListener("click", () => {
    halfAlertVisible = false;
    window.BasketTimer.reset();
    renderLiveHeader();
  });

  els.btnNextPeriod.addEventListener("click", () => {
    const ws = workspace();
    if (!ws.plan) return;
    const current = ws.liveState.activeSegmentIndex || 0;
    const completed = new Set(ws.liveState.completedSegments || []);
    completed.add(current);
    const next = Math.min(current + 1, ws.plan.segments.length - 1);
    completed.delete(next);
    ws.liveState.activeSegmentIndex = next;
    ws.liveState.completedSegments = Array.from(completed);
    activeCourtTransitionIdx = next;
    halfAlertVisible = false;
    window.BasketTimer.reset();
    persist();
    renderPlanning();
  });

  els.btnDismissHalfAlert.addEventListener("click", () => {
    halfAlertVisible = false;
    renderLiveHeader();
  });

  // --- Export et impression ---
  els.btnPrint.addEventListener("click", () => window.BasketExport.printSheet());
  els.btnCopyText.addEventListener("click", async () => {
    const ws = workspace();
    if (!ws.plan) return;
    const text = window.BasketExport.buildShareText(ws.plan, ws.prefs.matchTitle);
    try {
      const outcome = await window.BasketExport.shareOrCopy({
        title: ws.prefs.matchTitle || "Match U11 (4c4)",
        text,
      });
      if (outcome === "shared") {
        showToast("Planning partagé !");
      } else if (outcome === "copied") {
        showToast("Planning copié ! Prêt à coller dans WhatsApp / SMS.");
      }
    } catch (_) {
      showToast("Impossible de partager ou copier automatiquement.", true);
    }
  });

  // --- Changement de hash (#cfg=...) en cours de session ---
  window.addEventListener("hashchange", () => {
    tryLoadFromUrlHash();
  });

  // --- Enregistrement du Service Worker (PWA hors-ligne) ---
  if ("serviceWorker" in navigator && (window.location.protocol === "https:" || window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")) {
    let swRefreshing = false;
    const hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadController || swRefreshing) return;
      swRefreshing = true;
      window.location.reload();
    });
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).catch(() => {
        // Repli silencieux si non disponible
      });
    });
  }

  // --- Initialisation au chargement ---
  const loadedFromHash = tryLoadFromUrlHash();
  if (!loadedFromHash) {
    renderAll();
    if (!workspace().plan && getPresentPlayers().length >= 5 && getPresentPlayers().length <= 8) {
      generatePlan(false, { silent: true, switchTab: false });
    }
  }
})();
