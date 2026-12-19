import type { ActiveItem, NormMode, ZoomPreset } from '../types';

export interface UrlState {
  measurements: string[];
  targets: string[];
  normMode?: NormMode;
  normDb?: number;
  normHz?: number;
  smoothing?: number;
  baseline?: string | null;
  zoom?: ZoomPreset;
}

export function readUrlState(): UrlState | null {
  const params = new URLSearchParams(window.location.search);
  if ([...params.keys()].length === 0) return null;

  const measurements = params.getAll('m').filter(Boolean);
  const targets = params.getAll('t').filter(Boolean);
  const normRaw = params.get('norm');
  const normMode: NormMode | undefined =
    normRaw === 'dB' || normRaw === 'Hz' || normRaw === 'iso' || normRaw === 'raw'
      ? normRaw
      : undefined;
  const normDbRaw = params.get('db');
  const normHzRaw = params.get('hz');
  const smoothRaw = params.get('smooth');
  const zoomRaw = params.get('zoom');
  const zoom: ZoomPreset | undefined =
    zoomRaw === 'all' ||
    zoomRaw === 'bass' ||
    zoomRaw === 'mid' ||
    zoomRaw === 'treble'
      ? zoomRaw
      : undefined;

  return {
    measurements,
    targets,
    normMode,
    normDb: normDbRaw !== null && Number.isFinite(Number(normDbRaw)) ? Number(normDbRaw) : undefined,
    normHz: normHzRaw !== null && Number.isFinite(Number(normHzRaw)) ? Number(normHzRaw) : undefined,
    smoothing: smoothRaw !== null && Number.isFinite(Number(smoothRaw)) ? Number(smoothRaw) : undefined,
    baseline: params.get('base'),
    zoom,
  };
}

export function writeUrlState(opts: {
  activeItems: ActiveItem[];
  normMode: NormMode;
  normDb: number;
  normHz: number;
  smoothing: number;
  baselineId: string | null;
  zoom: ZoomPreset;
}): string {
  const params = new URLSearchParams();

  for (const item of opts.activeItems) {
    if (item.isLocal) continue;
    if (item.kind === 'measurement') {
      params.append('m', item.entryId);
    } else {
      params.append('t', item.entryId);
    }
  }

  params.set('norm', opts.normMode);
  if (opts.normMode !== 'raw') {
    params.set('db', String(opts.normDb));
  }
  if (opts.normMode === 'Hz') {
    params.set('hz', String(opts.normHz));
  }
  params.set('smooth', String(opts.smoothing));

  if (opts.zoom !== 'all') {
    params.set('zoom', opts.zoom);
  }

  const baseItem = opts.baselineId
    ? opts.activeItems.find((i) => i.id === opts.baselineId && !i.isLocal)
    : null;
  if (baseItem) {
    params.set('base', baseItem.entryId);
  }

  const qs = params.toString();
  const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}`;
  window.history.replaceState(null, '', nextUrl);
  return window.location.href;
}
