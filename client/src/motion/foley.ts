// Short isolated contacts with silence between them. No continuous sources.
const contacts = {
  deal:    [.64, .21, 1.02],
  peek:    [.44, .19, 1.08],
  draw:    [.24, .27, .98],
  swap:    [.44, .29, .90],
  discard: [.04, .34, .94],
} as const;
export type CardAction = keyof typeof contacts;

export async function loadFoley(ctx: AudioContext, bus: GainNode) {
  const response = await fetch('/salon.mp3');
  if (!response.ok) throw new Error('Card audio unavailable');
  const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
  if (buffer.duration < .8) throw new Error('Incomplete card audio');

  return (action: CardAction, start: number) => {
    const [offset, level, pitch] = contacts[action];
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const rate = pitch * (.97 + Math.random() * .06);
    source.playbackRate.value = rate;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(level, start + .008);
    gain.gain.setValueAtTime(level, start + .08 / rate);
    gain.gain.linearRampToValueAtTime(0, start + .15 / rate);
    source.connect(gain).connect(bus);
    source.start(start, offset, .16);
    return source;
  };
}
