/**
 * Routeur d'état v0.5.0 — Détermine automatiquement la vue principale
 * ('accueil' | 'configuration' | 'studio') et le cas de détection matériel
 * (CAS A à CAS E) à partir de l'état réel du CoreS3.
 *
 * Aucune décision technique n'est demandée à l'utilisateur :
 * - Déconnecté -> Accueil (avec diagnostic CAS A / CAS B si échec de détection)
 * - Connecté + configuration incomplète (Wi-Fi ou clé IA manquant) -> Configuration
 * - Connecté + configuration complète -> Studio (avec bandeau CAS E si souci réseau temporaire)
 */

import { compareVersions } from '../firmware/firmwareCatalog.js';

export const APP_VIEWS = Object.freeze({
  HOME: 'accueil',
  CONFIG: 'configuration',
  STUDIO: 'studio',
});

export const DETECTION_CASES = Object.freeze({
  DISCONNECTED: 'DISCONNECTED',
  CASE_A_NO_VOICEKIT: 'CASE_A_NO_VOICEKIT',
  CASE_B_INCOMPATIBLE_FIRMWARE: 'CASE_B_INCOMPATIBLE_FIRMWARE',
  CASE_C_INCOMPLETE_CONFIG: 'CASE_C_INCOMPLETE_CONFIG',
  CASE_D_READY: 'CASE_D_READY',
  CASE_E_CONNECTION_ISSUE: 'CASE_E_CONNECTION_ISSUE',
});

/**
 * Analyse l'état de configuration Wi-Fi et IA à partir de setupStatus + deviceStatus.
 * Ne confond jamais un problème réseau temporaire avec une configuration absente.
 */
export function evaluateSetupProgress({ setupStatus = null, deviceStatus = null, capabilities = null } = {}) {
  const supportsProvisioning = Boolean(capabilities?.supportsProvisioning);

  const wifiConfigured = Boolean(
    setupStatus?.wifiConfigured ?? deviceStatus?.wifiConfigured ?? deviceStatus?.wifiConnected
  );
  const wifiConnected = Boolean(
    setupStatus?.wifiConnected ?? deviceStatus?.wifiConnected
  );
  const wifiSsid = String(setupStatus?.wifiSsid || deviceStatus?.wifiSsid || '').trim();

  const geminiConfigured = Boolean(
    setupStatus?.geminiKeyAvailable ?? deviceStatus?.geminiKeyAvailable ?? capabilities?.providers?.gemini?.available
  );
  const openaiConfigured = Boolean(
    setupStatus?.openaiKeyAvailable ?? deviceStatus?.openaiKeyAvailable ?? capabilities?.providers?.openai?.available
  );
  const aiConfigured = geminiConfigured || openaiConfigured;

  const configuredProvider = geminiConfigured ? 'gemini' : openaiConfigured ? 'openai' : null;
  const usbAuthorized = Boolean(setupStatus?.usbSetupAuthorized);

  // Configuration complète : Wi-Fi configuré ET au moins une clé IA configurée
  // Un Wi-Fi configuré mais momentanément déconnecté est un problème réseau temporaire (CAS E),
  // PAS une configuration absente.
  const isConfigComplete = supportsProvisioning
    ? wifiConfigured && aiConfigured
    : aiConfigured || Boolean(deviceStatus?.wifiConnected);

  // Détermine la première section qui demande l'attention de l'utilisateur
  let activeStep = 'done';
  if (!wifiConfigured) {
    activeStep = 'wifi';
  } else if (!aiConfigured) {
    activeStep = 'ai';
  }

  return {
    supportsProvisioning,
    wifiConfigured,
    wifiConnected,
    wifiSsid,
    geminiConfigured,
    openaiConfigured,
    aiConfigured,
    configuredProvider,
    usbAuthorized,
    isConfigComplete,
    activeStep,
    hasTemporaryNetworkIssue: wifiConfigured && !wifiConnected,
  };
}

/**
 * Classifie un échec de connexion/identification série.
 * IMPORTANT : une absence de réponse série ne prouve pas à elle seule que VoiceKit est absent.
 */
export function classifyConnectionError(err) {
  const code = err?.code || '';
  const message = String(err?.message || '');

  if (code === 'USER_CANCELLED' || err?.name === 'NotFoundError' || /annul/i.test(message)) {
    return {
      caseId: DETECTION_CASES.DISCONNECTED,
      code: 'USER_CANCELLED',
      suggestInstall: false,
      suggestUpdate: false,
      canRetry: true,
    };
  }

  if (code === 'INCOMPATIBLE_FIRMWARE' || /incompatible/i.test(message)) {
    return {
      caseId: DETECTION_CASES.CASE_B_INCOMPATIBLE_FIRMWARE,
      code: 'INCOMPATIBLE_FIRMWARE',
      suggestInstall: false,
      suggestUpdate: true,
      canRetry: true,
    };
  }

  if (code === 'PORT_BUSY' || err?.name === 'NetworkError' || /occup/i.test(message)) {
    return {
      caseId: DETECTION_CASES.DISCONNECTED,
      code: 'PORT_BUSY',
      suggestInstall: false,
      suggestUpdate: false,
      canRetry: true,
    };
  }

  if (code === 'WEB_SERIAL_UNAVAILABLE' || /Web Serial/i.test(message)) {
    return {
      caseId: DETECTION_CASES.DISCONNECTED,
      code: 'WEB_SERIAL_UNAVAILABLE',
      suggestInstall: false,
      suggestUpdate: false,
      canRetry: false,
    };
  }

  // Absence de réponse ou firmware non identifié : proposer Réessayer en priorité + Installer VoiceKit en option
  return {
    caseId: DETECTION_CASES.CASE_A_NO_VOICEKIT,
    code: 'NO_RESPONSE',
    suggestInstall: true,
    suggestUpdate: false,
    canRetry: true,
  };
}

/**
 * Résout automatiquement la vue à afficher et le cas de détection (CAS A..E).
 */
export function resolveAppView(state = {}) {
  const connected = state.connectionState === 'connected';

  if (!connected) {
    const connErr = state.connectionError || null;
    return {
      view: APP_VIEWS.HOME,
      detectionCase: connErr?.caseId || DETECTION_CASES.DISCONNECTED,
      setupProgress: null,
      issue: connErr,
    };
  }

  // Vérifier la compatibilité du firmware connecté
  const fwName = state.deviceInfo?.firmware || '';
  const protocolVer = Number(state.deviceInfo?.protocolVersion ?? 1);
  if ((fwName && fwName !== 'VoiceKit-Studio') || protocolVer !== 1) {
    return {
      view: APP_VIEWS.HOME,
      detectionCase: DETECTION_CASES.CASE_B_INCOMPATIBLE_FIRMWARE,
      setupProgress: null,
      issue: {
        code: 'INCOMPATIBLE_FIRMWARE',
        caseId: DETECTION_CASES.CASE_B_INCOMPATIBLE_FIRMWARE,
        suggestUpdate: true,
        canRetry: true,
      },
    };
  }

  const setupProgress = evaluateSetupProgress({
    setupStatus: state.setupStatus,
    deviceStatus: state.deviceStatus,
    capabilities: state.capabilities,
  });

  // Si l'utilisateur vient de terminer la configuration dans la vue Configuration,
  // on reste sur l'écran "Votre assistant est prêt !" jusqu'au clic sur [ Essayer mon assistant ].
  if (state.setupJustCompleted) {
    return {
      view: APP_VIEWS.CONFIG,
      detectionCase: DETECTION_CASES.CASE_D_READY,
      setupProgress,
      issue: null,
    };
  }

  // CAS C : VoiceKit installé mais configuration incomplète (Wi-Fi ou IA non configuré)
  if (!setupProgress.isConfigComplete) {
    return {
      view: APP_VIEWS.CONFIG,
      detectionCase: DETECTION_CASES.CASE_C_INCOMPLETE_CONFIG,
      setupProgress,
      issue: null,
    };
  }

  // CAS E : VoiceKit configuré mais problème réseau ou session temporaire
  const ds = state.deviceStatus;
  const hasWifiIssue = setupProgress.hasTemporaryNetworkIssue;
  const hasDeviceError = Boolean(ds && ds.state === 'ERROR');
  if (hasWifiIssue || hasDeviceError) {
    return {
      view: APP_VIEWS.STUDIO,
      detectionCase: DETECTION_CASES.CASE_E_CONNECTION_ISSUE,
      setupProgress,
      issue: hasWifiIssue
        ? { code: 'WIFI_TEMPORARILY_DISCONNECTED', ssid: setupProgress.wifiSsid }
        : { code: 'DEVICE_ERROR', message: ds?.lastError || ds?.infoLine || '' },
    };
  }

  // CAS D : VoiceKit installé et configuration complète
  return {
    view: APP_VIEWS.STUDIO,
    detectionCase: DETECTION_CASES.CASE_D_READY,
    setupProgress,
    issue: null,
  };
}

/**
 * Retourne un fournisseur par défaut cohérent sans remplacer un fournisseur déjà configuré.
 */
export function resolveDefaultSetupProvider({ currentProvider = null, setupProgress = null } = {}) {
  if (setupProgress?.configuredProvider) {
    return setupProgress.configuredProvider;
  }
  if (currentProvider === 'gemini' || currentProvider === 'openai') {
    return currentProvider;
  }
  return 'gemini';
}

/**
 * Vérifie si une mise à jour de firmware est disponible.
 */
export function isFirmwareUpdateAvailable(installedVersion, availableVersion) {
  if (!installedVersion || !availableVersion) return false;
  return compareVersions(installedVersion, availableVersion) === -1;
}
