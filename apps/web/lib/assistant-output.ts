import { thaiSpeechText } from "./thai-speech";

type Voice = Pick<SpeechSynthesisVoice, "name" | "lang" | "localService">;

export function selectThaiVoice<T extends Voice>(voices: readonly T[]): T | undefined {
  const thai = voices.filter(voice => voice.localService && /^th(?:[-_]|$)/i.test(voice.lang));
  return thai.find(voice => /\b(?:niwat|krit|nattapong|sarawut|male)\b/i.test(voice.name)) ?? thai[0];
}

export function createThaiUtterance(text: string) {
  if (!window.speechSynthesis || typeof SpeechSynthesisUtterance !== "function") return;
  const voice = selectThaiVoice(window.speechSynthesis.getVoices());
  if (!voice) return;
  const utterance = new SpeechSynthesisUtterance(thaiSpeechText(text));
  utterance.voice = voice;
  utterance.lang = "th-TH";
  utterance.pitch = 1.25;
  utterance.rate = 1.02;
  return utterance;
}
