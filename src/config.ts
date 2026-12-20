import type { NormMode } from './types';

export const CONFIG = {
  /** Generic page title (change anytime) */
  title: "hzsp's IEM Measurement Database",
  /** Optional subtle watermark text inside the graph SVG (empty string disables it) */
  watermark: '',
  /** Coupler attribution shown inside the graph and exported PNG */
  couplerNote: ['Measurements made on:', 'IEC 711 Clone'],
  /** Frequency (Hz) above which coupler resonance reduces measurement accuracy */
  resonanceStartHz: 6000,
  /** Warning shown beneath the graph about high-frequency coupler resonance */
  couplerWarning:
    'Measurements were made on IEC 711 clone coupler. Readings above ~6 kHz may not be accurate',
  /** Default normalization settings */
  defaultNormMode: 'dB' as NormMode,
  defaultNormDb: 60,
  defaultNormHz: 500,
  /** Fractional-octave smoothing divisor: 0 = off, 48 = 1/48, 24 = 1/24, 12 = 1/12, 6 = 1/6, 3 = 1/3 */
  defaultSmoothing: 24,
  /** Channel imbalance warning threshold (dB max divergence across 100 Hz – 8 kHz after alignment) */
  maxChannelImbalanceDb: 5,
  /** Default half-range of the Y axis (total span = 2 * defaultYRange) */
  defaultYRange: 25,
  /** Show curve labels inside the graph by default */
  defaultShowLabels: true,
  /** Show crosshair readout on hover by default */
  defaultInspect: true,
  /** Draw target curves dashed */
  dashedTargets: true,
  /** Directories served from public/ */
  measurementsDir: './measurements/',
  targetsDir: './targets/',
  manifestUrl: './manifest.json',
} as const;

export const SMOOTHING_OPTIONS = [
  { value: 0, label: 'Off' },
  { value: 48, label: '1/48' },
  { value: 24, label: '1/24' },
  { value: 12, label: '1/12' },
  { value: 6, label: '1/6' },
  { value: 3, label: '1/3' },
] as const;

export const Y_RANGE_OPTIONS = [15, 20, 25, 30, 40] as const;

export const ZOOM_PRESETS = {
  all: { label: 'All', range: [20, 20000] as [number, number] },
  bass: { label: 'Bass', range: [20, 300] as [number, number] },
  mid: { label: 'Mid', range: [200, 4000] as [number, number] },
  treble: { label: 'Treble', range: [2000, 20000] as [number, number] },
} as const;
