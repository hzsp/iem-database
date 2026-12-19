export type ChannelKey = 'L' | 'R' | 'M';

export type ChannelDisplayMode = 'avg' | 'L' | 'R' | 'LR' | 'M';

export type NormMode = 'dB' | 'Hz' | 'iso' | 'raw';

export type ZoomPreset = 'all' | 'bass' | 'mid' | 'treble';

export interface MeasurementVariant {
  id: string;
  label: string;
  files: Partial<Record<ChannelKey, string>>;
}

export interface MeasurementEntry {
  id: string;
  brand: string;
  model: string;
  displayName: string;
  variants: MeasurementVariant[];
  isLocal?: boolean;
}

export interface TargetEntry {
  id: string;
  name: string;
  file: string;
  isLocal?: boolean;
}

export interface Manifest {
  generatedAt: string;
  measurements: MeasurementEntry[];
  targets: TargetEntry[];
}

/**
 * Processed SPL curve aligned to CANONICAL_FREQS.
 * Values are in dB or null where outside the source measurement's frequency range.
 */
export type CurveData = (number | null)[];

export interface LoadedMeasurementCurves {
  L?: CurveData;
  R?: CurveData;
  M?: CurveData;
}

export interface ActiveItem {
  id: string;
  entryId: string;
  kind: 'measurement' | 'target';
  variantId?: string;
  displayName: string;
  brand: string;
  color: string;
  channelMode: ChannelDisplayMode;
  offsetDb: number;
  hidden: boolean;
  pinned: boolean;
  isLocal?: boolean;
}

export interface RenderCurve {
  id: string;
  itemId: string;
  label: string;
  color: string;
  dashed: boolean;
  isTarget: boolean;
  isSecondaryChannel?: boolean;
  values: CurveData;
  opacity: number;
}
