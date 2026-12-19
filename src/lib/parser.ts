import type { CurveData } from '../types';

/**
 * Canonical 1/48-octave log-spaced frequency grid from 20 Hz to ~20 kHz.
 * 48 * log2(20000 / 20) ≈ 478.3 -> 480 points covers the full audible band cleanly.
 */
export const GRID_POINTS_PER_OCTAVE = 48;
export const CANONICAL_FREQS: number[] = (() => {
  const freqs: number[] = [];
  const start = 20;
  const end = 20000;
  let i = 0;
  while (true) {
    const f = start * Math.pow(2, i / GRID_POINTS_PER_OCTAVE);
    if (f > end * 1.001) break;
    freqs.push(f);
    i++;
  }
  return freqs;
})();

export interface RawPoint {
  freq: number;
  spl: number;
}

/**
 * Parses REW, AudioTools, Squiglink, TSV, CSV, or whitespace-delimited FR text files.
 * Skips headers, blank lines, and `*` / `#` / `;` comments automatically.
 */
export function parseFrText(text: string): RawPoint[] {
  const cleaned = text.replace(/^\uFEFF/, '');
  const lines = cleaned.split(/\r?\n/);
  const points: RawPoint[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const first = line[0];
    if (first === '*' || first === '#' || first === ';') continue;

    // Split by comma, semicolon, tab, or whitespace
    const parts = line.split(/[\s,;]+/);
    if (parts.length < 2) continue;

    const freq = Number(parts[0]);
    const spl = Number(parts[1]);

    if (!Number.isFinite(freq) || !Number.isFinite(spl) || freq <= 0) {
      continue;
    }

    points.push({ freq, spl });
  }

  if (points.length < 2) {
    throw new Error('No valid frequency/SPL data found in file.');
  }

  // Sort ascending by frequency
  points.sort((a, b) => a.freq - b.freq);

  // Deduplicate identical frequencies by averaging SPL
  const deduped: RawPoint[] = [];
  for (const pt of points) {
    const prev = deduped[deduped.length - 1];
    if (prev && Math.abs(pt.freq - prev.freq) < 1e-6) {
      prev.spl = (prev.spl + pt.spl) / 2;
    } else {
      deduped.push({ freq: pt.freq, spl: pt.spl });
    }
  }

  return deduped;
}

/**
 * Resamples raw FR points onto CANONICAL_FREQS using log-frequency linear interpolation.
 * Points outside the source curve's measured frequency bounds become `null`.
 */
export function resampleToCanonical(points: RawPoint[]): CurveData {
  const out: CurveData = new Array(CANONICAL_FREQS.length).fill(null);
  if (points.length === 0) return out;

  const logPoints = points.map((p) => ({
    logF: Math.log2(p.freq),
    spl: p.spl,
  }));
  const minF = points[0].freq;
  const maxF = points[points.length - 1].freq;

  let j = 0;
  for (let i = 0; i < CANONICAL_FREQS.length; i++) {
    const f = CANONICAL_FREQS[i];
    // Allow tiny floating-point tolerance at the endpoints (e.g., 20.00 Hz exports)
    if (f < minF * 0.995 || f > maxF * 1.005) {
      continue;
    }
    if (f <= minF) {
      out[i] = points[0].spl;
      continue;
    }
    if (f >= maxF) {
      out[i] = points[points.length - 1].spl;
      continue;
    }

    while (j < points.length - 2 && points[j + 1].freq < f) {
      j++;
    }

    const p0 = logPoints[j];
    const p1 = logPoints[j + 1];
    const span = p1.logF - p0.logF;
    const t = span > 0 ? (Math.log2(f) - p0.logF) / span : 0;
    out[i] = p0.spl + t * (p1.spl - p0.spl);
  }

  return out;
}

export function parseAndResample(text: string): CurveData {
  return resampleToCanonical(parseFrText(text));
}
