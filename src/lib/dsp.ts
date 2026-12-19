import type { CurveData, NormMode } from '../types';
import { FREE_FIELD_DB, ISO_226_2003 } from './iso226';
import { CANONICAL_FREQS, GRID_POINTS_PER_OCTAVE } from './parser';

interface IsoBinParams {
  a: number;
  k: number;
  cBase: number;
  ff: number;
}

/** Precomputed ISO 226:2003 loudness parameters aligned to CANONICAL_FREQS. */
const ISO_BIN_PARAMS: IsoBinParams[] = (() => {
  const p = ISO_226_2003;
  let i = 0;

  return CANONICAL_FREQS.map((f) => {
    while (i < p.f.length - 1 && f >= p.f[i]) i++;
    const i0 = Math.max(0, i - 1);
    const i1 = Math.min(i, p.f.length - 1);

    const interp = (arr: readonly number[]) => {
      if (i0 === i1) return arr[i0];
      const l0 = Math.log(p.f[i0]);
      const l1 = Math.log(p.f[i1]);
      const t = (Math.log(f) - l0) / (l1 - l0);
      return arr[i0] + t * (arr[i1] - arr[i0]);
    };

    const a = interp(p.a_f);
    const lU = interp(p.L_U);
    const tF = interp(p.T_f);
    const m = a * (Math.log10(4) - 10 + lU / 10);
    const k = 0.005076 / Math.pow(10, m) - Math.pow(10, (a * tF) / 10);
    const cBase = Math.pow(10, 9.4 + 4 * m);
    const ffi = Math.max(
      0,
      Math.min(
        FREE_FIELD_DB.length - 1,
        Math.floor(0.5 + 48 * Math.log2(f / 19.4806)),
      ),
    );
    return { a, k, cBase, ff: FREE_FIELD_DB[ffi] };
  });
})();

/**
 * Finds the dB shift so a curve's integrated ISO 226:2003 perceptual loudness
 * (with free-field compensation) matches `targetPhon`.
 */
export function getIso226Offset(curve: CurveData, targetPhon: number): number {
  const validIndices: number[] = [];
  for (let i = 0; i < curve.length; i++) {
    if (curve[i] !== null) validIndices.push(i);
  }
  if (validIndices.length === 0) return 0;

  const target = Math.max(0, Math.min(120, targetPhon));
  const l10 = Math.log(10) / 10;
  const invCount = 1 / validIndices.length;

  // Start near the midband average so Newton's method converges in a few steps
  const midStart = freqToIndex(300);
  const midEnd = freqToIndex(3000);
  let midSum = 0;
  let midCount = 0;
  for (let i = midStart; i <= midEnd; i++) {
    if (curve[i] !== null) {
      midSum += curve[i]!;
      midCount++;
    }
  }
  let x = midCount > 0 ? target - midSum / midCount : 0;

  for (let iter = 0; iter < 40; iter++) {
    let v = 0;
    let d = 0;

    for (let n = 0; n < validIndices.length; n++) {
      const idx = validIndices[n];
      const spl = curve[idx]!;
      const p = ISO_BIN_PARAMS[idx];
      const v0 = Math.exp(l10 * (spl + x - p.ff));
      const v0a = Math.pow(v0, p.a);
      const v1 = p.k + v0a;
      if (v1 <= 0) continue;

      const c = p.cBase * invCount;
      const v1p3 = Math.pow(v1, 3);
      v += c * v1p3 * v1;
      d += c * 4 * v1p3 * (p.a * Math.pow(v0, p.a - 1) * (l10 * v0));
    }

    if (v <= 0 || !Number.isFinite(v) || !Number.isFinite(d) || Math.abs(d) < 1e-12) {
      break;
    }

    let dx = (Math.log(v) - target * l10) * (v / d);
    if (!Number.isFinite(dx)) break;
    dx = Math.max(-20, Math.min(20, dx));
    x -= dx;
    if (Math.abs(dx) <= 0.01) break;
  }

  return Number.isFinite(x) ? x : 0;
}

/**
 * Returns the nearest canonical grid index for a given frequency in Hz.
 */
export function freqToIndex(freqHz: number): number {
  const clamped = Math.max(
    CANONICAL_FREQS[0],
    Math.min(CANONICAL_FREQS[CANONICAL_FREQS.length - 1], freqHz),
  );
  const idx = Math.round(
    Math.log2(clamped / CANONICAL_FREQS[0]) * GRID_POINTS_PER_OCTAVE,
  );
  return Math.max(0, Math.min(CANONICAL_FREQS.length - 1, idx));
}

/**
 * Fractional-octave triangular-weighted smoothing in log-frequency space.
 * `divisor = 0` disables smoothing. `divisor = 24` is 1/24-octave smoothing.
 */
export function smoothCurve(curve: CurveData, divisor: number): CurveData {
  if (!divisor || divisor <= 0) return curve;

  const halfWidth = Math.max(
    1,
    Math.round(GRID_POINTS_PER_OCTAVE / (2 * divisor)),
  );
  const out: CurveData = new Array(curve.length).fill(null);

  for (let i = 0; i < curve.length; i++) {
    if (curve[i] === null) continue;
    let weightedSum = 0;
    let weightTotal = 0;

    const start = Math.max(0, i - halfWidth);
    const end = Math.min(curve.length - 1, i + halfWidth);

    for (let j = start; j <= end; j++) {
      const val = curve[j];
      if (val === null) continue;
      // Smooth triangular window peaking at center
      const w = halfWidth + 1 - Math.abs(j - i);
      weightedSum += val * w;
      weightTotal += w;
    }

    out[i] = weightTotal > 0 ? weightedSum / weightTotal : curve[i];
  }

  return out;
}

/**
 * Averages multiple channels in the linear pressure domain (matches CrinGraph / Squiglink).
 */
export function averageCurves(curves: CurveData[]): CurveData {
  if (curves.length === 0) return new Array(CANONICAL_FREQS.length).fill(null);
  if (curves.length === 1) return [...curves[0]];

  const out: CurveData = new Array(CANONICAL_FREQS.length).fill(null);
  for (let i = 0; i < CANONICAL_FREQS.length; i++) {
    let pressureSum = 0;
    let count = 0;
    for (const c of curves) {
      const v = c[i];
      if (v !== null) {
        pressureSum += Math.pow(10, v / 20);
        count++;
      }
    }
    if (count > 0) {
      out[i] = 20 * Math.log10(pressureSum / count);
    }
  }
  return out;
}

/**
 * Computes the dB offset required to normalize a curve under the given mode.
 */
export function getNormalizationShift(
  curve: CurveData,
  mode: NormMode,
  normDb: number,
  normHz: number,
): number {
  if (mode === 'raw') return 0;

  if (mode === 'iso') {
    return getIso226Offset(curve, normDb);
  }

  if (mode === 'Hz') {
    const idx = freqToIndex(normHz);
    const v = curve[idx];
    if (v !== null) return normDb - v;

    // Fallback: search nearest valid bin
    for (let d = 1; d < curve.length; d++) {
      if (idx - d >= 0 && curve[idx - d] !== null) {
        return normDb - curve[idx - d]!;
      }
      if (idx + d < curve.length && curve[idx + d] !== null) {
        return normDb - curve[idx + d]!;
      }
    }
    return 0;
  }

  // 'dB' mode: average level across the 300 Hz – 3 kHz midband
  const start = freqToIndex(300);
  const end = freqToIndex(3000);
  let sum = 0;
  let count = 0;
  for (let i = start; i <= end; i++) {
    const v = curve[i];
    if (v !== null) {
      sum += v;
      count++;
    }
  }
  return count > 0 ? normDb - sum / count : 0;
}

export function applyShift(curve: CurveData, shiftDb: number): CurveData {
  if (shiftDb === 0) return curve;
  return curve.map((v) => (v === null ? null : v + shiftDb));
}

export function subtractCurve(
  curve: CurveData,
  baseline: CurveData,
  baselineCenter = 0,
): CurveData {
  return curve.map((v, i) => {
    const b = baseline[i];
    if (v === null || b === null) return null;
    return v - b + baselineCenter;
  });
}

/**
 * Detects L/R channel imbalance across 100 Hz – 8 kHz (after smoothing to avoid narrow pinna noise).
 */
export function measureChannelImbalance(
  left?: CurveData,
  right?: CurveData,
): { maxDiffDb: number; avgDiffDb: number; peakFreqHz: number } | null {
  if (!left || !right) return null;

  const sL = smoothCurve(left, 6);
  const sR = smoothCurve(right, 6);
  const start = freqToIndex(100);
  const end = freqToIndex(8000);

  let maxDiffDb = 0;
  let peakFreqHz = 1000;
  let diffSum = 0;
  let count = 0;

  for (let i = start; i <= end; i++) {
    const l = sL[i];
    const r = sR[i];
    if (l === null || r === null) continue;
    const diff = Math.abs(l - r);
    diffSum += diff;
    count++;
    if (diff > maxDiffDb) {
      maxDiffDb = diff;
      peakFreqHz = CANONICAL_FREQS[i];
    }
  }

  if (count === 0) return null;
  return {
    maxDiffDb,
    avgDiffDb: diffSum / count,
    peakFreqHz,
  };
}

export function formatFreq(freqHz: number): string {
  if (freqHz >= 1000) {
    const khz = freqHz / 1000;
    return `${khz >= 10 ? khz.toFixed(1) : khz.toFixed(2).replace(/\.?0+$/, '')} kHz`;
  }
  return `${Math.round(freqHz)} Hz`;
}

export function formatDb(db: number, signed = false): string {
  const fixed = db.toFixed(1);
  if (signed && db > 0.05) return `+${fixed}`;
  if (fixed === '-0.0') return '0.0';
  return fixed;
}
