/**
 * Gestionnaire de diagnostics temps réel et journal horodaté (sans données fictives).
 */

const MAX_LOG_ENTRIES = 250;

export function createDiagnosticsManager() {
  let latestMetrics = null;
  const logs = [];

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
        application: 'VoiceKit-Studio v0.2.0.1',
        usbConnection: connectionState || 'disconnected',
        deviceInfo: deviceInfo || null,
        activeConfigSummary: safeConfig,
        diagnostics: latestMetrics,
        recentLogs: logs.slice(0, 100),
      },
      null,
      2
    );
  }

  return {
    addLog,
    setMetrics,
    getMetrics,
    getLogs,
    clearLogs,
    buildExportReport,
  };
}
