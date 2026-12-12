/**
 * Export texte (WhatsApp / SMS), partage natif mobile, téléchargement JSON et impression A4.
 */
window.BasketExport = (function () {
  function formatPlayerShort(player) {
    return player.number ? `#${player.number} ${player.name}` : player.name;
  }

  function buildShareText(plan, matchTitle) {
    if (!plan) return "";
    const modeLabel = plan.meta.mode === "hierarchise" ? "Hiérarchisé" : "Équilibré";
    const lines = [
      `🏀 ${matchTitle || "Match U11 (4c4)"} — Mode ${modeLabel}`,
      "────────────────────────",
    ];

    plan.segments.forEach((seg) => {
      const court = seg.on_court.map(formatPlayerShort).join(", ");
      const bench = seg.bench.map(formatPlayerShort).join(", ");
      lines.push(`▪ ${seg.label}`);
      lines.push(`  Terrain : ${court}`);
      if (bench) {
        lines.push(`  Banc : ${bench}`);
      }
      if (seg.substitutions && seg.substitutions.in.length > 0) {
        const pairs = seg.substitutions.in.map((pIn, idx) => {
          const pOut = seg.substitutions.out[idx];
          return `${formatPlayerShort(pIn)} ⇄ ${pOut ? formatPlayerShort(pOut) : ""}`;
        });
        lines.push(`  ⚡ Changement 2'30 : ${pairs.join(" | ")}`);
      }
    });

    lines.push("────────────────────────");
    lines.push("⏱️ Temps de jeu :");
    plan.summary.forEach((p) => {
      lines.push(`• ${formatPlayerShort(p)} (${p.level}) : ${p.formatted_time}`);
    });

    return lines.join("\n");
  }

  async function copyToClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.left = "-9999px";
    document.body.appendChild(area);
    area.focus();
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  }

  /**
   * Utilise la feuille de partage native sur mobile si disponible, sinon copie dans le presse-papiers.
   * Retourne "shared" | "copied" | "cancelled".
   */
  async function shareOrCopy({ title, text, url }) {
    const isCoarsePointer =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(pointer: coarse)").matches;

    if (isCoarsePointer && typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        const shareData = {};
        if (title) shareData.title = title;
        if (text) shareData.text = text;
        if (url) shareData.url = url;
        await navigator.share(shareData);
        return "shared";
      } catch (err) {
        if (err && err.name === "AbortError") {
          return "cancelled";
        }
        // Repli silencieux sur le presse-papiers si le partage natif échoue
      }
    }

    const fallbackValue = url || text || "";
    await copyToClipboard(fallbackValue);
    return "copied";
  }

  function downloadJsonFile(filename, jsonString) {
    const blob = new Blob([jsonString], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return {
    buildShareText,
    copyToClipboard,
    shareOrCopy,
    downloadJsonFile,
    printSheet: () => window.print(),
  };
})();
