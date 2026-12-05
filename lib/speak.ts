'use client';

/** Reads Hebrew text aloud with the device's built-in voice (works offline, no API keys). */
export function speak(text: string, onEnd?: () => void) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
  const synth = window.speechSynthesis;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'he-IL';
  const voice = synth.getVoices().find((v) => v.lang.toLowerCase().startsWith('he'));
  if (voice) u.voice = voice;
  u.rate = 1;
  if (onEnd) {
    u.onend = onEnd;
    u.onerror = onEnd;
  }
  synth.speak(u);
  return true;
}

export function stopSpeaking() {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
}

export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window;
