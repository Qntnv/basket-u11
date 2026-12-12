/**
 * Chronomètre de bord de terrain (5:00 par période) avec alerte à 2:30 sur P5 et P6,
 * maintien de l'écran actif (Wake Lock) et alertes sonores/vibrations sur mobile.
 */
window.BasketTimer = (function () {
  const PERIOD_SECONDS = 300;
  const HALF_SECONDS = 150;

  let remainingSeconds = PERIOD_SECONDS;
  let isRunning = false;
  let intervalId = null;
  let lastTickMs = null;
  let halfAlertFired = false;
  let alertsEnabled = true;
  let wakeLockSentinel = null;
  let audioCtx = null;

  let onUpdateCb = null;
  let onHalfTimeCb = null;
  let onFinishCb = null;
  let onWakeLockChangeCb = null;

  function formatClock(totalSeconds) {
    const clamped = Math.max(0, Math.ceil(totalSeconds));
    const min = Math.floor(clamped / 60);
    const sec = clamped % 60;
    return `${min}:${String(sec).padStart(2, "0")}`;
  }

  function playAlert(kind) {
    if (!alertsEnabled) return;

    // Vibration tactile sur mobile
    try {
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        if (kind === "half") {
          navigator.vibrate([180, 100, 180]);
        } else {
          navigator.vibrate([300, 120, 300, 120, 450]);
        }
      }
    } catch (_) {
      // Ignore si non autorisé
    }

    // Bip léger Web Audio (sans fichier audio externe)
    try {
      const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextCtor) return;
      if (!audioCtx) {
        audioCtx = new AudioContextCtor();
      }
      if (audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
      }
      const notes = kind === "half" ? [880, 1046] : [784, 659, 523];
      const now = audioCtx.currentTime;
      notes.forEach((freq, idx) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + idx * 0.16);
        gain.gain.setValueAtTime(0.001, now + idx * 0.16);
        gain.gain.exponentialRampToValueAtTime(0.16, now + idx * 0.16 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.16 + 0.14);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + idx * 0.16);
        osc.stop(now + idx * 0.16 + 0.15);
      });
    } catch (_) {
      // Ignore si l'audio est bloqué par le navigateur
    }
  }

  async function requestWakeLock() {
    if (typeof navigator === "undefined" || !("wakeLock" in navigator)) return;
    if (wakeLockSentinel) return;
    try {
      wakeLockSentinel = await navigator.wakeLock.request("screen");
      if (onWakeLockChangeCb) onWakeLockChangeCb(true);
      wakeLockSentinel.addEventListener("release", () => {
        wakeLockSentinel = null;
        if (onWakeLockChangeCb) onWakeLockChangeCb(false);
      });
    } catch (_) {
      wakeLockSentinel = null;
      if (onWakeLockChangeCb) onWakeLockChangeCb(false);
    }
  }

  async function releaseWakeLock() {
    if (!wakeLockSentinel) return;
    try {
      await wakeLockSentinel.release();
    } catch (_) {
      // Ignore
    }
    wakeLockSentinel = null;
    if (onWakeLockChangeCb) onWakeLockChangeCb(false);
  }

  function notify() {
    if (onUpdateCb) {
      onUpdateCb({
        remainingSeconds,
        formatted: formatClock(remainingSeconds),
        isRunning,
        isHalfPassed: remainingSeconds <= HALF_SECONDS,
      });
    }
  }

  function tick() {
    if (!isRunning) return;
    const now = performance.now();
    const delta = (now - lastTickMs) / 1000;
    lastTickMs = now;

    const prev = remainingSeconds;
    remainingSeconds = Math.max(0, remainingSeconds - delta);

    if (prev > HALF_SECONDS && remainingSeconds <= HALF_SECONDS && !halfAlertFired) {
      halfAlertFired = true;
      if (onHalfTimeCb) onHalfTimeCb();
    }

    if (remainingSeconds <= 0) {
      pause();
      playAlert("end");
      if (onFinishCb) onFinishCb();
    } else {
      notify();
    }
  }

  function start() {
    if (isRunning) return;
    if (remainingSeconds <= 0) {
      remainingSeconds = PERIOD_SECONDS;
      halfAlertFired = false;
    }
    // Débloque l'AudioContext dès le geste utilisateur sur mobile
    try {
      const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
      if (AudioContextCtor && !audioCtx) {
        audioCtx = new AudioContextCtor();
      }
      if (audioCtx && audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
      }
    } catch (_) {
      // Ignore
    }

    isRunning = true;
    lastTickMs = performance.now();
    intervalId = setInterval(tick, 200);
    requestWakeLock();
    notify();
  }

  function pause() {
    isRunning = false;
    if (intervalId !== null) {
      clearInterval(intervalId);
      intervalId = null;
    }
    releaseWakeLock();
    notify();
  }

  function toggle() {
    if (isRunning) {
      pause();
    } else {
      start();
    }
  }

  function reset() {
    pause();
    remainingSeconds = PERIOD_SECONDS;
    halfAlertFired = false;
    notify();
  }

  function setAlertsEnabled(enabled) {
    alertsEnabled = Boolean(enabled);
    return alertsEnabled;
  }

  function init({ onUpdate, onHalfTime, onFinish, onWakeLockChange }) {
    onUpdateCb = onUpdate || null;
    onHalfTimeCb = onHalfTime || null;
    onFinishCb = onFinish || null;
    onWakeLockChangeCb = onWakeLockChange || null;

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible" && isRunning) {
          requestWakeLock();
        }
      });
    }

    notify();
  }

  return {
    init,
    start,
    pause,
    toggle,
    reset,
    playAlert,
    setAlertsEnabled,
    isAlertsEnabled: () => alertsEnabled,
    formatClock,
    getState: () => ({
      remainingSeconds,
      formatted: formatClock(remainingSeconds),
      isRunning,
    }),
  };
})();
