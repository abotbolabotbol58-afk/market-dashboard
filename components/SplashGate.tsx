'use client';
import { useEffect } from 'react';

const MIN_MS = 1200; // keep the loading screen at least this long after launch (avoids a flash)
const MAX_MS = 4500; // never block longer than this, even if data is slow

/**
 * Hides the #md-splash loading screen once the app has its first live data
 * ("md-ready" event from LiveQuotes), or on the login page, or after MAX_MS.
 * The element stays in the DOM (React owns it); it is only faded out and hidden.
 */
export function SplashGate() {
  useEffect(() => {
    const el = document.getElementById('md-splash');
    if (!el || getComputedStyle(el).display === 'none') return;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      setTimeout(() => {
        el.classList.add('md-splash-done');
        setTimeout(() => el.classList.add('md-splash-gone'), 650);
      }, Math.max(0, MIN_MS - performance.now()));
    };
    window.addEventListener('md-ready', finish);
    const cap = setTimeout(finish, Math.max(0, MAX_MS - performance.now()));
    if (location.pathname === '/login') finish();
    return () => {
      window.removeEventListener('md-ready', finish);
      clearTimeout(cap);
    };
  }, []);
  return null;
}
