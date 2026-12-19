#include <cassert>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

#include "../../firmware/include/VoiceCommandMatcher.h"

using namespace vkstudio::voice_cmd;

namespace {

// Minimal deterministic harness simulating InteractiveDemoController::onTranscriptReceived
// to verify execution counts (0 on interim, 0 on rejection, exactly 1 on valid final).
struct SpyController {
  int executeCount = 0;
  std::string lastCommand;
  std::string lastParam;
  std::string lastTranscript;
  std::string lastError;
  bool lastRecognized = false;
  bool lastExecuted = false;

  void onTranscript(const std::string& text, bool isFinal, bool english = false) {
    if (!isFinal) {
      // Interim transcripts must NEVER trigger local command execution.
      return;
    }
    lastTranscript = text;
    const MatchResult m = matchVoiceCommand(text);
    if (!m.recognized) {
      lastRecognized = false;
      lastExecuted = false;
      lastCommand.clear();
      lastParam.clear();
      lastError = rejectionMessage(m.rejectionReason, english);
      return;
    }
    executeCount += 1;
    lastRecognized = true;
    lastExecuted = true;
    lastCommand = m.command;
    lastParam = m.param;
    lastError.clear();
  }
};

std::string reasonToString(RejectionReason r) {
  switch (r) {
    case RejectionReason::NONE:
      return "";
    case RejectionReason::EMPTY_TRANSCRIPT:
      return "EMPTY_TRANSCRIPT";
    case RejectionReason::COMPOUND_COMMAND:
      return "COMPOUND_COMMAND";
    case RejectionReason::UNKNOWN_COMMAND:
    default:
      return "UNKNOWN_COMMAND";
  }
}

std::vector<std::string> splitTabs(const std::string& line) {
  std::vector<std::string> parts;
  size_t start = 0;
  while (true) {
    const size_t pos = line.find('\t', start);
    if (pos == std::string::npos) {
      parts.push_back(line.substr(start));
      break;
    }
    parts.push_back(line.substr(start, pos - start));
    start = pos + 1;
  }
  return parts;
}

}  // namespace

int main() {
  // 1. Read shared corpus cases piped as TSV: id \t transcript \t recognized(0|1) \t cmd \t param \t expectedError
  int count = 0;
  std::string line;
  while (std::getline(std::cin, line)) {
    if (!line.empty() && line.back() == '\r') line.pop_back();
    if (line.empty()) continue;

    const auto cols = splitTabs(line);
    if (cols.size() < 6) {
      std::cerr << "Malformed corpus line: " << line << "\n";
      return 2;
    }

    const std::string& id = cols[0];
    const std::string& transcript = cols[1];
    const bool expectedRecognized = (cols[2] == "1");
    const std::string& expectedCmd = cols[3];
    const std::string& expectedParam = cols[4];
    const std::string& expectedError = cols[5];

    const std::string originalCopy = transcript;
    const MatchResult res = matchVoiceCommand(transcript);
    assert(transcript == originalCopy);

    if (res.recognized != expectedRecognized || res.command != expectedCmd ||
        res.param != expectedParam) {
      std::cerr << "MISMATCH [" << id << "] transcript=\"" << transcript
                << "\" got=(recognized=" << res.recognized << ", cmd=" << res.command
                << ", param=" << res.param << ", err=" << reasonToString(res.rejectionReason)
                << ") expected=(recognized=" << expectedRecognized << ", cmd=" << expectedCmd
                << ", param=" << expectedParam << ", err=" << expectedError << ")\n";
      return 1;
    }

    if (!expectedRecognized && !expectedError.empty()) {
      const std::string actualErr = reasonToString(res.rejectionReason);
      if (actualErr != expectedError) {
        std::cerr << "ERROR CODE MISMATCH [" << id << "] got=" << actualErr
                  << " expected=" << expectedError << "\n";
        return 1;
      }
    }

    // Verify spy execution count: 0 on reject, exactly 1 on accept
    SpyController spy;
    spy.onTranscript(transcript, true, false);
    const int expectedExec = expectedRecognized ? 1 : 0;
    if (spy.executeCount != expectedExec) {
      std::cerr << "EXEC COUNT MISMATCH [" << id << "] got=" << spy.executeCount
                << " expected=" << expectedExec << "\n";
      return 1;
    }
    if (spy.lastTranscript != originalCopy) {
      std::cerr << "TRANSCRIPT MUTATED [" << id << "]\n";
      return 1;
    }

    ++count;
  }

  assert(count >= 50);

  // 2. Interim valid transcript followed by compound final transcript -> ZERO execution at any moment
  {
    SpyController spy;
    spy.onTranscript("Affiche un cercle", false, false);
    assert(spy.executeCount == 0);
    spy.onTranscript("Affiche un cercle bleu.", true, false);
    assert(spy.executeCount == 0);
    assert(!spy.lastRecognized);
    assert(!spy.lastExecuted);
    assert(spy.lastCommand.empty());
    assert(spy.lastParam.empty());
    assert(spy.lastTranscript == "Affiche un cercle bleu.");
    assert(spy.lastError == "Une seule commande à la fois.");

    // Same in English
    spy.onTranscript("Show a circle", false, true);
    assert(spy.executeCount == 0);
    spy.onTranscript("Show a blue circle", true, true);
    assert(spy.executeCount == 0);
    assert(spy.lastError == "One command at a time.");
  }

  // 3. Strict allow-list validation (used by exec_local_command and matcher)
  assert(isAllowedLocalCommand("set_screen_color", "red"));
  assert(isAllowedLocalCommand("set_screen_color", "blue"));
  assert(isAllowedLocalCommand("set_screen_color", "green"));
  assert(!isAllowedLocalCommand("set_screen_color", "purple"));
  assert(!isAllowedLocalCommand("set_screen_color", ""));
  assert(isAllowedLocalCommand("draw_shape", "circle"));
  assert(isAllowedLocalCommand("draw_shape", "square"));
  assert(!isAllowedLocalCommand("draw_shape", "triangle"));
  assert(isAllowedLocalCommand("clear_screen", ""));
  assert(!isAllowedLocalCommand("clear_screen", "all"));
  assert(isAllowedLocalCommand("adjust_volume", "up"));
  assert(isAllowedLocalCommand("adjust_volume", "down"));
  assert(!isAllowedLocalCommand("adjust_volume", "max"));
  assert(!isAllowedLocalCommand("exec_shell", "ls"));

  std::cout << "ALL VOICE COMMAND C++ TESTS PASSED (" << count << " corpus cases)\n";
  return 0;
}
