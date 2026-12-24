import { useEffect, useState } from "react";

/** Reads text aloud, using only voices stored on the device. */
export function useSpeech() {
  const [speaking, setSpeaking] = useState(false);
  const [available, setAvailable] = useState("speechSynthesis" in window);
  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  const stop = () => {
    window.speechSynthesis.cancel();
    setSpeaking(false);
  };
  const speak = (text: string) => {
    const voices = window.speechSynthesis.getVoices();
    // An online voice would send the trip to another company.
    const local = voices.filter((voice) => voice.localService);
    if (!local.length) {
      setAvailable(false);
      return;
    }
    const english = local.filter((voice) => voice.lang.startsWith("en"));
    const words = new SpeechSynthesisUtterance(text);
    words.voice = english.find((voice) => voice.lang === "en-IN") ?? english[0] ?? local[0]!;
    words.lang = words.voice.lang;
    words.rate = 0.85;
    words.onend = words.onerror = () => setSpeaking(false);
    window.speechSynthesis.cancel();
    setSpeaking(true);
    window.speechSynthesis.speak(words);
  };
  return { available, speaking, speak, stop };
}
