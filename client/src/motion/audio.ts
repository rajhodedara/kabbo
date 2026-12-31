import { useEffect, useState } from 'react';
import type { CardAction, loadFoley } from './foley';

const preference = 'kabbo:muted';

export class TableAudio {
  private context: AudioContext | undefined;
  private bus?: GainNode;
  private foley: Awaited<ReturnType<typeof loadFoley>> | undefined;
  private voices = new Set<{ start: number; source: AudioScheduledSourceNode }>();
  muted = false;

  constructor() {
    try { this.muted = localStorage.getItem(preference) === 'true'; } catch { /* Session only */ }
  }

  // Browsers require audio to start inside a user gesture.
  unlock = (event?: Event) => {
    if (event && event.target instanceof Element && event.target.closest('[data-audio-toggle]')) return;
    if (this.muted || document.hidden || !window.AudioContext) return;
    try {
      if (!this.context) {
        const ctx = this.context = new AudioContext();
        const bus = this.bus = ctx.createGain();
        bus.gain.value = .28;
        bus.connect(ctx.destination);
        ctx.onstatechange = this.silence;
        if (typeof ctx.decodeAudioData === 'function') {
          void import('./foley').then(m => m.loadFoley(ctx, bus)).then(foley => {
            if (this.context !== ctx) return;
            this.foley = foley;
            this.silence();
          }).catch(() => { /* Stay silent if the clip is unavailable. */ });
        }
      }
      if (this.context.state !== 'running') void this.context.resume().catch(() => {});
    } catch { /* Gameplay continues without audio */ }
  };

  silence = () => {
    if (!this.context || !this.bus) return;
    const enabled = !this.muted && !document.hidden && this.context.state === 'running';
    const now = this.context.currentTime;
    this.bus.gain.setTargetAtTime(enabled ? .28 : 0, now, enabled ? .08 : .008);
    if (!enabled) {
      for (const voice of this.voices) voice.source.stop(now + (this.context.state === 'running' ? .05 : 0));
      this.voices.clear();
    }
  };

  close() {
    if (this.context) this.context.onstatechange = null;
    this.foley = undefined;
    void this.context?.close().catch(() => {});
    this.context = undefined;
    this.voices.clear();
  }

  card(action: CardAction, delay = 0) {
    const ctx = this.context;
    if (this.muted || document.hidden || ctx?.state !== 'running' || !this.foley) return;
    const start = ctx.currentTime + delay;
    // Coalesce events arriving together, including rapid online updates.
    for (const voice of this.voices) {
      if (Math.abs(voice.start - start) < .135) return;
    }
    const source = this.foley(action, start);
    const voice = { start, source };
    this.voices.add(voice);
    source.onended = () => this.voices.delete(voice);
  }
}

export function useTableAudio() {
  const [audio] = useState(() => new TableAudio());
  const [muted, setMuted] = useState(audio.muted);
  useEffect(() => {
    document.addEventListener('pointerdown', audio.unlock);
    document.addEventListener('pointerup', audio.unlock);
    document.addEventListener('keydown', audio.unlock);
    document.addEventListener('visibilitychange', audio.silence);
    return () => {
      document.removeEventListener('pointerdown', audio.unlock);
      document.removeEventListener('pointerup', audio.unlock);
      document.removeEventListener('keydown', audio.unlock);
      document.removeEventListener('visibilitychange', audio.silence);
      audio.close();
    };
  }, [audio]);

  const toggleSound = () => {
    audio.muted = !audio.muted;
    setMuted(audio.muted);
    try { localStorage.setItem(preference, String(audio.muted)); } catch { /* Session only */ }
    audio.unlock();
    audio.silence();
  };
  return { audio, muted, toggleSound };
}

