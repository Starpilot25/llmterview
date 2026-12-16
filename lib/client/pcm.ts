// Turns a WAV that is still arriving into gapless samples at the device's own rate. Pure, unit-tested.

export const WAV_HEADER = 44;

/**
 * Feed it bytes as they arrive (any sizes, even half a sample); it returns the samples that are ready.
 * Carrying the position between chunks is what keeps the joins inaudible.
 */
export function wavReader(outRate: number): (chunk: Uint8Array) => Float32Array {
  let held = new Uint8Array(0); // bytes not used yet
  let inRate = 0; // known once the header has arrived
  let prev = 0; // last input sample
  let pos = 1; // position of the next output sample, in input samples after `prev`
  return (chunk) => {
    const all = new Uint8Array(held.length + chunk.length);
    all.set(held);
    all.set(chunk, held.length);
    let start = 0;
    if (!inRate) {
      if (all.length < WAV_HEADER) {
        held = all;
        return new Float32Array(0);
      }
      inRate = new DataView(all.buffer).getUint32(24, true);
      start = WAV_HEADER;
    }
    const n = (all.length - start) >> 1;
    const view = new DataView(all.buffer, start, n * 2);
    held = all.slice(start + n * 2);
    const at = (i: number) => (i === 0 ? prev : view.getInt16((i - 1) * 2, true) / 0x8000);
    const step = inRate / outRate;
    const out: number[] = [];
    while (pos <= n) {
      const i = Math.floor(pos);
      const f = pos - i;
      if (f > 0 && i + 1 > n) break; // needs the next chunk
      out.push(f > 0 ? at(i) * (1 - f) + at(i + 1) * f : at(i));
      pos += step;
    }
    if (n) {
      prev = at(n);
      pos -= n;
    }
    return Float32Array.from(out);
  };
}

/** A streamed WAV says it's as long as can be. Once it's complete, the real length goes in, so any player can replay it. */
export function closeWav(parts: Uint8Array[]): ArrayBuffer {
  const total = parts.reduce((s, p) => s + p.length, 0);
  const all = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    all.set(p, o);
    o += p.length;
  }
  const v = new DataView(all.buffer);
  v.setUint32(4, total - 8, true);
  v.setUint32(40, total - WAV_HEADER, true);
  return all.buffer;
}
