/**
 * Gestionnaire de diagnostics temps réel, métriques de durée de commandes USB
 * et journal horodaté (sans données fictives ni secrets).
 */

const MAX_LOG_ENTRIES = 250;
const MAX_COMMAND_METRICS = 40;

export function createDiagnosticsManager() {
  let latestMetrics = null;
  const logs = [];
  const commandMetrics = [];

  function formatTime(date = new Date()) {
    return date.toTimeString().slice(0, 8);
  }

  function addLog(level, source, message) {
    const entry = {
      id: Date.now() + Math.random(),
      time: formatTime(),
      level, // 'info' | 'warn' | 'error'
      source,
      message: String(message || ''),
    };
    logs.unshift(entry);
    if (logs.length > MAX_LOG_ENTRIES) {
      logs.length = MAX_LOG_ENTRIES;
    }
    return entry;
  }

  function recordCommandMetric({ cmd, durationMs, ok, timedOut = false, late = false, error = '' }) {
    const entry = {
      time: formatTime(),
      cmd: String(cmd || ''),
      durationMs: Math.max(0, Math.round(Number(durationMs) || 0)),
      ok: Boolean(ok),
      timedOut: Boolean(timedOut),
      late: Boolean(late),
      error: String(error || ''),
    };
    commandMetrics.unshift(entry);
    if (commandMetrics.length > MAX_COMMAND_METRICS) {
      commandMetrics.length = MAX_COMMAND_METRICS;
    }
    return entry;
  }

  function getCommandMetrics() {
    return commandMetrics.slice();
  }

  function getCommandSummary() {
    if (commandMetrics.length === 0) {
      return { count: 0, avgMs: 0, maxMs: 0, timeouts: 0, lastApplyMs: null };
    }
    let sum = 0;
    let maxMs = 0;
    let timeouts = 0;
    let lastApplyMs = null;
    for (const m of commandMetrics) {
      sum += m.durationMs;
      if (m.durationMs > maxMs) maxMs = m.durationMs;
      if (m.timedOut) timeouts += 1;
      if (lastApplyMs === null && m.cmd === 'apply_config') {
        lastApplyMs = m.durationMs;
      }
    }
    return {
      count: commandMetrics.length,
      avgMs: Math.round(sum / commandMetrics.length),
      maxMs,
      timeouts,
      lastApplyMs,
    };
  }

  function setMetrics(metrics) {
    latestMetrics = metrics ? { ...metrics, receivedAt: new Date().toISOString() } : null;
  }

  function getMetrics() {
    return latestMetrics;
  }

  function getLogs(filter = 'all') {
    if (filter === 'all') return logs.slice();
    return logs.filter((entry) => entry.level === filter);
  }

  function clearLogs() {
    logs.length = 0;
  }

  function buildExportReport({ connectionState, deviceInfo, activeConfig } = {}) {
    const safeConfig = activeConfig
      ? {
          profileName: activeConfig.profileName,
          assistantName: activeConfig.assistantName,
          provider: activeConfig.provider,
          language: activeConfig.language,
          voice: activeConfig.voice,
          volume: activeConfig.volume,
          interaction: activeConfig.interaction,
        }
      : null;

    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        application: 'VoiceKit-Studio v0.3.0',
        usbConnection: connectionState || 'disconnected',
        deviceInfo: deviceInfo || null,
        activeConfigSummary: safeConfig,
        diagnostics: latestMetrics,
        commandMetricsSummary: getCommandSummary(),
        recentCommandMetrics: commandMetrics.slice(0, 20),
        recentLogs: logs.slice(0, 100),
      },
      null,
      2
    );
  }

  return {
    addLog,
    recordCommandMetric,
    getCommandMetrics,
    getCommandSummary,
    setMetrics,
    getMetrics,
    getLogs,
    clearLogs,
    buildExportReport,
  };
}
