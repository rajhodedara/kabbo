import { useEffect, useState } from 'react';

const preference = 'kabbo:muted';

export class TableAudio {
  private context: AudioContext | undefined;
  private bus?: GainNode;
  private noise?: AudioBuffer;
  muted = false;

  constructor() {
    try { this.muted = localStorage.getItem(preference) === 'true'; } catch { /* Session only */ }
  }

  // Browsers require audio to start inside a user gesture.
  unlock = () => {
    if (this.muted || document.hidden || !window.AudioContext) return;
    try {
      if (!this.context) {
        const ctx = this.context = new AudioContext();
        this.bus = ctx.createGain();
        this.bus.gain.value = .48;
        this.bus.connect(ctx.destination);
        this.noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * .2), ctx.sampleRate);
        const data = this.noise.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      }
      if (this.context.state !== 'running') void this.context.resume().catch(() => {});
    } catch { /* Gameplay continues without audio */ }
  };

  silence = () => {
    if (!this.context || !this.bus) return;
    this.bus.gain.setTargetAtTime(this.muted || document.hidden ? 0 : .48, this.context.currentTime, .008);
  };

  close() {
    void this.context?.close().catch(() => {});
    this.context = undefined;
  }

  private strike(hz: number, length: number, level: number, delay: number, paper = false) {
    const c = this.context;
    if (!c || !this.bus || c.state !== 'running' || this.muted || document.hidden) return;
    const start = c.currentTime + delay;
    const gain = c.createGain();
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(level, start + length * .08);
    gain.gain.exponentialRampToValueAtTime(.0001, start + length);
    gain.connect(this.bus);
    if (paper && this.noise) {
      const sample = c.createBufferSource();
      sample.buffer = this.noise;
      const filter = c.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = .7;
      filter.frequency.setValueAtTime(hz, start);
      filter.frequency.exponentialRampToValueAtTime(hz * .32, start + length);
      sample.connect(filter).connect(gain);
      sample.start(start, Math.random() * .03, length);
    } else {
      const tone = c.createOscillator();
      tone.frequency.value = hz;
      tone.connect(gain);
      tone.start(start);
      tone.stop(start + length);
    }
  }

  card(delay = 0) {
    this.strike(3100 + Math.random() * 1200, .14, .19, delay, true);
    this.strike(800, .055, .32, delay + .095, true);
    this.strike(145, .065, .095, delay + .096);
  }

  chip() {
    this.strike(2350, .04, .065, 0);
    this.strike(1430, .06, .09, .023);
    this.strike(4000, .036, .12, .022, true);
  }

  chime(notes: number[]) {
    notes.forEach((hz, i) => {
      this.strike(hz, .43, .1, i * .088);
      this.strike(hz * 2.01, .21, .027, i * .088);
    });
  }
}

export function useTableAudio() {
  const [audio] = useState(() => new TableAudio());
  const [muted, setMuted] = useState(audio.muted);
  useEffect(() => {
    document.addEventListener('pointerdown', audio.unlock);
    document.addEventListener('keydown', audio.unlock);
    document.addEventListener('visibilitychange', audio.silence);
    return () => {
      document.removeEventListener('pointerdown', audio.unlock);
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
    audio.chip();
  };
  return { audio, muted, toggleSound };
}

