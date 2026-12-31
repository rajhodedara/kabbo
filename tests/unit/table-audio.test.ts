import { afterEach, expect, it, vi } from 'vitest';
import { TableAudio } from '../../client/src/motion/audio.js';

afterEach(() => { vi.unstubAllGlobals(); });

it('starts no idle audio, coalesces rapid contacts and cancels pending taps on mute', async () => {
  const start = vi.fn(), stop = vi.fn();
  const param = { setValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {} };
  class Context {
    state = 'running';
    currentTime = 0;
    createGain() { return { gain: param, connect() {} }; }
    createBufferSource() { return { playbackRate: {}, connect(node: unknown) { return node; }, start, stop }; }
    async decodeAudioData() { return {duration: .82}; }
  }
  vi.stubGlobal('window', { AudioContext: Context });
  vi.stubGlobal('AudioContext', Context);
  vi.stubGlobal('document', { hidden: false });
  vi.stubGlobal('fetch', async () => new Response(new Uint8Array(1)));
  const audio = new TableAudio();
  audio.unlock();
  await vi.waitFor(() => expect(audio['foley']).toBeDefined());
  expect(start).not.toHaveBeenCalled();
  for (let i = 0; i < 4; i++) audio.card('deal', i * .18);
  audio.card('swap', .2);
  expect(start).toHaveBeenCalledTimes(4);
  audio.muted = true;
  audio.silence();
  expect(stop).toHaveBeenCalledTimes(4);
  audio.card('draw');
  expect(start).toHaveBeenCalledTimes(4);
});
