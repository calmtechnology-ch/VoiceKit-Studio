#pragma once

#include <Arduino.h>
#include <ArduinoJson.h>
#include <VoiceInteractionController.h>
#include <VoxCoreVoice.h>
#include <functional>
#include "AppConfig.h"
#include "Diagnostics.h"
#include "DisplayUI.h"

namespace vkstudio {

struct VoiceControllerEvents {
  std::function<void(const char* eventName, std::function<void(JsonObject)> fillData)> onEmitEvent;
  std::function<void(const String& errMsg)> onErrorRecorded;
  std::function<void(int32_t latencyMs)> onLatencyRecorded;
  std::function<void(const StudioConfig& syncedConfig)> onConfigSynced;
  std::function<void(const String& text, bool isFinal)> onTranscript;
  std::function<void(const String& reason)> onSilence;
  std::function<void()> onCaptureProcessing;
  std::function<bool()> shouldSuppressSpeech;
};

class VoiceController {
 public:
  VoiceController();

  bool begin(const StudioConfig& initialConfig,
             const String& wifiSsid,
             const String& wifiPassword,
             const String& geminiApiKey,
             const String& openAiApiKey,
             VoiceControllerEvents events);

  void update(Diagnostics& diagnostics);

  // Mise à jour dynamique des identifiants sans redémarrage (v0.4.0)
  void updateCredentials(bool wifiConfigured,
                         const String& wifiSsid,
                         const String& geminiApiKey,
                         const String& openAiApiKey);
  void suspendSessionForSetup();
  void resumeSessionAfterSetup();

  // Application d'une configuration validée en RAM (sans écriture NVS)
  bool applyConfig(const StudioConfig& prevConfig,
                   const StudioConfig& nextConfig,
                   bool& outAsyncReconnect,
                   bool& outPromptNeedsReboot,
                   String& outErrorCode,
                   String& outErrorMessage);

  // Actions vocales réelles
  bool testVoice(const String& text, String& outErrorCode, String& outErrorMessage);
  bool speakText(const String& text);
  bool isTtsAvailable() const;
  bool testTone(String& outErrorCode, String& outErrorMessage);
  bool startCapture(String& outErrorCode, String& outErrorMessage);
  bool finishCapture(String& outErrorCode, String& outErrorMessage);
  void cancelCapture();
  void setTemporaryMicTimeoutMs(uint32_t ms);
  void restoreMicTimeoutMs();
  uint8_t adjustVolumeStep(int8_t deltaPercent);
  void triggerStop();
  void onDisplayMainButton();

  // État & capacités
  const StudioConfig& getActiveConfig() const { return currentConfig_; }
  String getEffectiveProvider() const;
  bool isReconnecting() const;
  bool isWifiConfigured() const { return wifiConfigured_; }
  bool isWifiConnected() const;
  int32_t getWifiRssi() const;
  bool hasGeminiKey() const { return hasGeminiKey_; }
  bool hasOpenAiKey() const { return hasOpenAiKey_; }
  bool hasKeyForProvider(const String& provider) const;
  bool isBusy() const;
  bool isSpeaking() const { return voice_.isSpeaking(); }
  bool isListening() const { return interaction_.isListening(); }
  uint32_t getMicAudioLevel() const { return lastAudioRms_; }
  bool isMicClipping() const { return lastAudioRms_ >= 24000; }
  String getActiveModel() const;
  String getSessionStateString() const;
  const char* getInteractionStateString() const;
  DisplayState getDisplayState() const;
  DisplayViewModel buildDisplayViewModel(const StudioConfig& cfg) const;
  VoiceRuntimeSnapshot buildRuntimeSnapshot() const;

  void writeCapabilitiesJson(JsonObject obj) const;
  void writeStatusJson(JsonObject obj, const StudioConfig& cfg) const;
  void writeVoicesJson(JsonObject obj, const String& providerFilter) const;

 private:
  static bool isRealSecret(const String& value, const char* placeholderPrefix);
  static bool toProviderType(const String& provider, VoiceProviderType& outType);
  static String providerTypeToCanonical(VoiceProviderType type);
  static VoiceProfile buildVoiceProfile(const StudioConfig& cfg);
  static VoiceInteractionConfig buildInteractionConfig(const StudioConfig& cfg);

  void emitEvent(const char* name, std::function<void(JsonObject)> fillData);
  void emitStatusChanged();
  void notifyConfigSynced();
  void logDiagnosticState(const char* context) const;

  VoxCoreVoice voice_;
  VoiceInteractionConfig interactionCfg_;
  VoiceInteractionController interaction_;
  VoiceControllerEvents events_;

  bool initialized_ = false;
  bool wifiConfigured_ = false;
  String wifiSsid_ = "";
  bool hasGeminiKey_ = false;
  bool hasOpenAiKey_ = false;
  bool lastWifiConnected_ = false;

  StudioConfig currentConfig_;
  String bootConversationPrompt_;
  String lastInfoLine_ = "Initialisation...";
  String lastError_ = "";
  volatile uint32_t lastAudioRms_ = 0;

  bool reconnectPending_ = false;
  uint32_t reconnectStartedMs_ = 0;
  StudioConfig rollbackConfig_;
  bool hasRollbackConfig_ = false;

  bool toneVolumeRestorePending_ = false;
  uint8_t toneRestoreVolume_ = 0;
  uint32_t toneEndMs_ = 0;
};

}  // namespace vkstudio
