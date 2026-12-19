/**
 * High-contrast, distinguishable curve colors tuned to read cleanly
 * on both dark and light graph backgrounds.
 */
export const CURVE_PALETTE = [
  '#38bdf8', // sky
  '#f97316', // orange
  '#a78bfa', // violet
  '#34d399', // emerald
  '#f43f5e', // rose
  '#facc15', // amber/yellow
  '#22d3ee', // cyan
  '#e879f9', // fuchsia
  '#84cc16', // lime
  '#fb7185', // coral
  '#60a5fa', // blue
  '#fb923c', // peach
] as const;

export const TARGET_PALETTE = [
  '#94a3b8', // slate
  '#64748b', // steel
  '#a1a1aa', // zinc
  '#9ca3af', // gray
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
