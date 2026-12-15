#pragma once

#include <stdint.h>

namespace vkstudio {

constexpr const char* kFirmwareName = "VoiceKit-Studio";
constexpr const char* kFirmwareVersion = "0.5.1";
constexpr const char* kVoiceKitExpectedVersion = "0.6.7.2";
constexpr const char* kBoardName = "M5Stack-CoreS3";
constexpr uint8_t kProtocolVersion = 1;
constexpr uint8_t kConfigSchemaVersion = 1;
constexpr uint8_t kCredentialsFormatVersion = 1;
constexpr uint8_t kApplicationEngineVersion = 1;
constexpr uint8_t kApplicationSchemaVersion = 1;

#ifdef VOICEKIT_GENERIC_FIRMWARE
constexpr bool kIsGenericFirmware = true;
constexpr const char* kFirmwareBuildVariant = "generic";
#else
constexpr bool kIsGenericFirmware = false;
constexpr const char* kFirmwareBuildVariant = "personal";
#endif

}  // namespace vkstudio
