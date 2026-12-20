/**
 * High-contrast, distinguishable curve colors tuned to read cleanly
 * on both dark and light graph backgrounds.
 */
export const CURVE_PALETTE = [
  '#1d6ef2', // royal blue (Squiglink / hangout.audio signature)
  '#ea580c', // vivid orange
  '#059669', // emerald
  '#e11d48', // crimson rose
  '#8b5cf6', // violet
  '#ca8a04', // rich amber
  '#0891b2', // deep cyan
  '#c026d3', // magenta
  '#65a30d', // olive lime
  '#dc2626', // red
  '#2563eb', // cobalt
  '#d97706', // burnt amber
] as const;

export const TARGET_PALETTE = [
  '#8c9199', // neutral grey
  '#6b7280', // slate grey
  '#a1a1aa', // zinc
  '#78716c', // warm stone
] as const;

export function pickNextColor(
  usedColors: string[],
  isTarget = false,
): string {
  const palette = isTarget ? TARGET_PALETTE : CURVE_PALETTE;
  const used = new Set(usedColors.map((c) => c.toLowerCase()));
  for (const color of palette) {
    if (!used.has(color.toLowerCase())) return color;
  }
  return palette[usedColors.length % palette.length];
}

export function reassignColors(
  items: { id: string; kind: 'measurement' | 'target' }[],
  seed = 0,
): Map<string, string> {
  const result = new Map<string, string>();
  let mIdx = seed;
  let tIdx = seed;
  for (const item of items) {
    if (item.kind === 'target') {
      result.set(item.id, TARGET_PALETTE[tIdx % TARGET_PALETTE.length]);
      tIdx++;
    } else {
      result.set(item.id, CURVE_PALETTE[mIdx % CURVE_PALETTE.length]);
      mIdx++;
    }
  }
  return result;
}
