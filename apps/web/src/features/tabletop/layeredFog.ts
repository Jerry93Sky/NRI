import { layeredFogPacketSchema, type LayeredFogPacket } from '@nri/contracts/private-fog';

const fog = [22, 24, 26] as const;
function bytes(encoded: string) {
  return Uint8Array.from(atob(encoded), character => character.charCodeAt(0));
}
function bit(mask: Uint8Array, cell: number) {
  return (mask[cell >> 3]! & 1 << (cell & 7)) !== 0;
}
function canvas(width: number, height: number) {
  const result = document.createElement('canvas');
  result.width = width; result.height = height;
  const context = result.getContext('2d', { willReadFrequently: true });
  if (!context) throw Error('Layer compositor unavailable');
  return context;
}

export class LayeredFogComposite {
  private remembered?: CanvasRenderingContext2D;
  private display?: CanvasRenderingContext2D;
  private options?: LayeredFogPacket['layout'];
  private cellIndices?: Int16Array;
  receipt: string | null = null;

  async apply(raw: unknown, current: () => boolean) {
    const packet = layeredFogPacketSchema.parse(raw);
    const { width, height, layout, base } = packet;
    const known = bytes(packet.known), visible = bytes(packet.visible);
    if (known.length !== layout.bytes || visible.length !== layout.bytes ||
      visible.some((value, i) => (value & known[i]!) !== value)) throw Error('Incompatible layer masks');
    const changed = !this.display || this.display.canvas.width !== width || this.display.canvas.height !== height ||
      JSON.stringify(this.options) !== JSON.stringify(layout);
    if (base && (base !== this.receipt || changed)) throw Error('Missing layer base');

    const patch = packet.discovery ? await createImageBitmap(new Blob([bytes(packet.discovery)], { type: 'image/webp' })) : null;
    try {
      if (!current()) return undefined;
      if (patch && (patch.width !== width || patch.height !== height)) throw Error('Incompatible discovery dimensions');
      if (changed) {
        this.remembered = canvas(width, height);
        this.display = canvas(width, height);
        this.options = layout;
        this.cellIndices = Int16Array.from({ length: width * height }, (_, i) =>
          Math.floor((Math.floor(i / width) + 0.5) * layout.height / height / layout.cellSize) * layout.columns +
          Math.floor((i % width + 0.5) * layout.width / width / layout.cellSize));
      }
      const remembered = this.remembered!, display = this.display!, cells = this.cellIndices!;
      if (!base) remembered.clearRect(0, 0, width, height);
      if (patch) remembered.drawImage(patch, 0, 0);
      const old = remembered.getImageData(0, 0, width, height).data;
      const frame = display.createImageData(width, height);
      const { data } = frame;
      const tones = new Map(packet.tones.map(([cell, r, g, b, mono]) => [cell, { factors: [r, g, b], mono }]));
      for (let i = 0; i < cells.length; i++) {
        const offset = i * 4, cell = cells[i]!;
        data[offset + 3] = 255;
        if (!bit(known, cell) || !old[offset + 3]) {
          data[offset] = fog[0]; data[offset + 1] = fog[1]; data[offset + 2] = fog[2]; continue;
        }
        const lit = bit(visible, cell);
        const tone = lit ? tones.get(cell) : undefined;
        const gray = tone?.mono ? 0.2126 * old[offset]! + 0.7152 * old[offset + 1]! + 0.0722 * old[offset + 2]! : undefined;
        for (let channel = 0; channel < 3; channel++) {
          const original = old[offset + channel]!;
          data[offset + channel] = Math.round(lit ? (gray ?? original) * (tone?.factors[tone.mono ? 1 : channel] ?? 1)
            : fog[channel]! + (original - fog[channel]!) * 0.4);
        }
      }
      display.putImageData(frame, 0, 0);
      this.receipt = packet.receipt;
      return display.canvas;
    } finally { patch?.close(); }
  }
}
