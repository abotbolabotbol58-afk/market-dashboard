'use client';
import { useEffect, useState } from 'react';

export type Platform = 'ios' | 'android' | 'desktop';

/** iPhone / iPad (iPadOS reports itself as a Mac, so touch support tells them apart), Android, or anything else. */
export function detectPlatform(): Platform {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent;
  if (/android/i.test(ua)) return 'android';
  if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  return 'desktop';
}

/*
 * "This browser is a car screen": set when car mode is opened on the car display (Android Auto via
 * Fermata keeps its own browser storage, separate from the phone's Chrome), so the app opens straight
 * into car mode there and never on the phone itself.
 */
const CAR_KEY = 'md-car-screen';
export function isCarScreen() {
  try {
    return localStorage.getItem(CAR_KEY) === '1';
  } catch {
    return false;
  }
}
export function setCarScreen(on: boolean) {
  try {
    if (on) localStorage.setItem(CAR_KEY, '1');
    else localStorage.removeItem(CAR_KEY);
  } catch {
    /* storage blocked */
  }
}

/** Detected after mount (null until then) so server and client render the same first frame. */
export function usePlatform(): Platform | null {
  const [p, setP] = useState<Platform | null>(null);
  useEffect(() => setP(detectPlatform()), []);
  return p;
}
