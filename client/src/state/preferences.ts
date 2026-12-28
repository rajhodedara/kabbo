import { useEffect, useState } from 'react';

const REDUCED_MOTION_KEY = 'kabbo:reduced-motion';

export function readReducedMotionPreference(): boolean {
  try {
    const saved = localStorage.getItem(REDUCED_MOTION_KEY);
    if (saved === 'true') return true;
    if (saved === 'false') return false;
  } catch {
    // Ignore storage access errors in restricted contexts
  }
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  return false;
}

export function writeReducedMotionPreference(enabled: boolean): void {
  try {
    localStorage.setItem(REDUCED_MOTION_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage access errors
  }
}

export function useReducedMotion(): [boolean, (next: boolean) => void] {
  const [reduced, setReduced] = useState<boolean>(() => readReducedMotionPreference());

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.reducedMotion = reduced ? 'true' : 'false';
    }
  }, [reduced]);

  const update = (next: boolean) => {
    writeReducedMotionPreference(next);
    setReduced(next);
  };

  return [reduced, update];
}
