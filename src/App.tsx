import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { ActiveCurves, type ActiveItemMeta } from './components/ActiveCurves';
import { Graph } from './components/Graph';
import { Sidebar } from './components/Sidebar';
import { Toolbar } from './components/Toolbar';
import { CONFIG } from './config';
import { pickNextColor, reassignColors } from './lib/colors';
import {
  applyShift,
  averageCurves,
  getNormalizationShift,
  measureChannelImbalance,
  smoothCurve,
  subtractCurve,
} from './lib/dsp';
import { exportGraphToPng } from './lib/exportPng';
import {
  buildMeasurementEntries,
  buildTargetEntries,
} from './lib/manifest';
import { parseAndResample } from './lib/parser';
import { readUrlState, writeUrlState } from './lib/urlState';
import type {
  ActiveItem,
  CurveData,
  LoadedMeasurementCurves,
  Manifest,
  MeasurementEntry,
  NormMode,
  RenderCurve,
  TargetEntry,
  ZoomPreset,
} from './types';

function encodeFilePath(dir: string, filename: string): string {
  // encodeURIComponent escapes "+" as "%2B", which some static file servers
  // (notably the Vite dev server) fail to decode back to a literal "+",
  // falling through to the SPA fallback (index.html served with status 200).
  // "+" is a valid literal character in a URL path (RFC 3986 sub-delim), so
  // restore it after encoding. Safe because a literal "%" in the filename is
  // always encoded as "%25", so "%2B" can only originate from "+".
  return `${dir}${encodeURIComponent(filename).replaceAll('%2B', '+')}`;
}

export default function App() {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragDepthRef = useRef(0);
  const initializedRef = useRef(false);

  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = window.localStorage.getItem('iem-graph-theme');
    return saved === 'light' ? 'light' : 'dark';
  });

  const [manifest, setManifest] = useState<Manifest>({
    generatedAt: '',
    measurements: [],
    targets: [],
  });
  const [localMeasurements, setLocalMeasurements] = useState<MeasurementEntry[]>([]);
  const [localTargets, setLocalTargets] = useState<TargetEntry[]>([]);
  const [loadingManifest, setLoadingManifest] = useState(true);
  const [notice, setNotice] = useState<{ kind: 'error' | 'info'; text: string } | null>(null);

  // Parsed curve caches
  const [measurementCache, setMeasurementCache] = useState<
    Record<string, LoadedMeasurementCurves>
  >({});
  const [targetCache, setTargetCache] = useState<Record<string, CurveData>>({});

  // Graph settings
  const [zoom, setZoom] = useState<ZoomPreset>('all');
  const [normMode, setNormMode] = useState<NormMode>(CONFIG.defaultNormMode);
  const [normDb, setNormDb] = useState<number>(CONFIG.defaultNormDb);
  const [normHz, setNormHz] = useState<number>(CONFIG.defaultNormHz);
  const [smoothing, setSmoothing] = useState<number>(CONFIG.defaultSmoothing);
  const [yRange, setYRange] = useState<number>(CONFIG.defaultYRange);
  const [yCenter, setYCenter] = useState<number>(CONFIG.defaultNormDb);
  const [inspect, setInspect] = useState<boolean>(CONFIG.defaultInspect);
  const [showLabels, setShowLabels] = useState<boolean>(CONFIG.defaultShowLabels);
  const [colorSeed, setColorSeed] = useState<number>(0);

  const [activeItems, setActiveItems] = useState<ActiveItem[]>([]);
  const [baselineId, setBaselineId] = useState<string | null>(null);
  const [hoveredItemId, setHoveredItemId] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  // Apply theme attribute & persist
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    window.localStorage.setItem('iem-graph-theme', theme);
  }, [theme]);

  useEffect(() => {
    document.title = CONFIG.title;
  }, []);

  const showNotice = useCallback((kind: 'error' | 'info', text: string) => {
    setNotice({ kind, text });
    window.setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const allMeasurements = useMemo(
    () => [...localMeasurements, ...manifest.measurements],
    [localMeasurements, manifest.measurements],
  );

  const allTargets = useMemo(
    () => [...localTargets, ...manifest.targets],
    [localTargets, manifest.targets],
  );

  // Fetch a measurement variant's L/R/M files if not cached
  const ensureMeasurementLoaded = useCallback(
    async (entry: MeasurementEntry, variantId: string) => {
      const cacheKey = `${entry.id}::${variantId}`;
      if (measurementCache[cacheKey] || entry.isLocal) return;

      const variant =
        entry.variants.find((v) => v.id === variantId) ?? entry.variants[0];
      if (!variant) return;

      const loaded: LoadedMeasurementCurves = {};
      const channels = Object.entries(variant.files) as ['L' | 'R' | 'M', string][];

      await Promise.all(
        channels.map(async ([ch, file]) => {
          let text: string | null = null;
          try {
            const res = await fetch(encodeFilePath(CONFIG.measurementsDir, file));
            if (res.ok) text = await res.text();
            else console.error(`HTTP ${res.status} fetching ${file}`);
          } catch (err) {
            console.error(`Failed to fetch ${file}:`, err);
          }
          if (text === null) {
            showNotice('error', `Could not load "${file}" (not found on server?)`);
            return;
          }
          try {
            loaded[ch] = parseAndResample(text);
          } catch (err) {
            console.error(`Failed to parse ${file}:`, err);
            showNotice('error', `Could not parse "${file}"`);
          }
        }),
      );

      setMeasurementCache((prev) => ({ ...prev, [cacheKey]: loaded }));
    },
    [measurementCache, showNotice],
  );

  const ensureTargetLoaded = useCallback(
    async (target: TargetEntry) => {
      if (targetCache[target.id] || target.isLocal) return;
      let text: string | null = null;
      try {
        const res = await fetch(encodeFilePath(CONFIG.targetsDir, target.file));
        if (res.ok) text = await res.text();
        else console.error(`HTTP ${res.status} fetching target ${target.file}`);
      } catch (err) {
        console.error(`Failed to fetch target ${target.file}:`, err);
      }
      if (text === null) {
        showNotice('error', `Could not load target "${target.file}" (not found on server?)`);
        return;
      }
      try {
        const curve = parseAndResample(text);
        setTargetCache((prev) => ({ ...prev, [target.id]: curve }));
      } catch (err) {
        console.error(`Failed to parse target ${target.file}:`, err);
        showNotice('error', `Could not parse target "${target.file}"`);
      }
    },
    [targetCache, showNotice],
  );

  // Load manifest.json on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${CONFIG.manifestUrl}?t=${Date.now()}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as Manifest;
        if (!cancelled) {
          setManifest({
            generatedAt: data.generatedAt ?? '',
            measurements: Array.isArray(data.measurements) ? data.measurements : [],
            targets: Array.isArray(data.targets) ? data.targets : [],
          });
        }
      } catch (err) {
        console.error('Manifest load failed:', err);
        if (!cancelled) {
          showNotice('error', 'Failed to load manifest.json.');
        }
      } finally {
        if (!cancelled) setLoadingManifest(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [showNotice]);

  // Initialize active items from URL state or show up to first 2 demo measurements
  useEffect(() => {
    if (loadingManifest || initializedRef.current) return;
    initializedRef.current = true;

    const urlState = readUrlState();
    const initialItems: ActiveItem[] = [];
    const usedColors: string[] = [];

    if (urlState) {
      if (urlState.normMode) setNormMode(urlState.normMode);
      if (urlState.normDb !== undefined) {
        setNormDb(urlState.normDb);
        setYCenter(urlState.normDb);
      }
      if (urlState.normHz !== undefined) setNormHz(urlState.normHz);
      if (urlState.smoothing !== undefined) setSmoothing(urlState.smoothing);
      if (urlState.zoom) setZoom(urlState.zoom);

      for (const mId of urlState.measurements) {
        const entry = manifest.measurements.find((m) => m.id === mId);
        if (!entry) continue;
        const variant = entry.variants[0];
        const color = pickNextColor(usedColors, false);
        usedColors.push(color);
        initialItems.push({
          id: `m:${entry.id}`,
          entryId: entry.id,
          kind: 'measurement',
          variantId: variant.id,
          displayName: entry.displayName,
          brand: entry.brand,
          color,
          channelMode: variant.files.L && variant.files.R ? 'avg' : variant.files.M ? 'M' : variant.files.L ? 'L' : 'R',
          offsetDb: 0,
          hidden: false,
          pinned: false,
        });
      }

      for (const tId of urlState.targets) {
        const target = manifest.targets.find((t) => t.id === tId);
        if (!target) continue;
        const color = pickNextColor(
          initialItems.filter((i) => i.kind === 'target').map((i) => i.color),
          true,
        );
        initialItems.push({
          id: `t:${target.id}`,
          entryId: target.id,
          kind: 'target',
          displayName: target.name,
          brand: 'Target',
          color,
          channelMode: 'M',
          offsetDb: 0,
          hidden: false,
          pinned: false,
        });
      }

      if (urlState.baseline) {
        const baseMatch = initialItems.find((i) => i.entryId === urlState.baseline);
        if (baseMatch) {
          setBaselineId(baseMatch.id);
          setYCenter(0);
        }
      }
    } else if (manifest.measurements.length > 0) {
      const defaults = manifest.measurements.slice(0, 2);
      for (const entry of defaults) {
        const variant = entry.variants[0];
        const color = pickNextColor(usedColors, false);
        usedColors.push(color);
        initialItems.push({
          id: `m:${entry.id}`,
          entryId: entry.id,
          kind: 'measurement',
          variantId: variant.id,
          displayName: entry.displayName,
          brand: entry.brand,
          color,
          channelMode: variant.files.L && variant.files.R ? 'avg' : variant.files.M ? 'M' : variant.files.L ? 'L' : 'R',
          offsetDb: 0,
          hidden: false,
          pinned: false,
        });
      }
    }

    if (initialItems.length > 0) {
      setActiveItems(initialItems);
    }
  }, [loadingManifest, manifest]);

  // Lazy-load curve data whenever activeItems change
  useEffect(() => {
    for (const item of activeItems) {
      if (item.isLocal) continue;
      if (item.kind === 'measurement') {
        const entry = manifest.measurements.find((m) => m.id === item.entryId);
        if (entry) {
          ensureMeasurementLoaded(entry, item.variantId ?? entry.variants[0].id);
        }
      } else {
        const target = manifest.targets.find((t) => t.id === item.entryId);
        if (target) ensureTargetLoaded(target);
      }
    }
  }, [
    activeItems,
    manifest,
    ensureMeasurementLoaded,
    ensureTargetLoaded,
  ]);

  // Keep Y center intuitive when baseline toggles or normDb changes
  const prevBaselineActiveRef = useRef(false);
  useEffect(() => {
    const isNowBaseline = baselineId !== null;
    if (isNowBaseline && !prevBaselineActiveRef.current) {
      setYCenter(0);
    } else if (!isNowBaseline && prevBaselineActiveRef.current) {
      setYCenter(normMode === 'raw' ? 75 : normDb);
    }
    prevBaselineActiveRef.current = isNowBaseline;
  }, [baselineId, normDb, normMode]);

  const handleToggleMeasurement = useCallback(
    (entry: MeasurementEntry) => {
      const itemId = `m:${entry.id}`;
      setActiveItems((prev) => {
        if (prev.some((i) => i.id === itemId)) {
          if (baselineId === itemId) setBaselineId(null);
          return prev.filter((i) => i.id !== itemId);
        }
        const variant = entry.variants[0];
        const color = pickNextColor(
          prev.filter((i) => i.kind === 'measurement').map((i) => i.color),
          false,
        );
        return [
          ...prev,
          {
            id: itemId,
            entryId: entry.id,
            kind: 'measurement',
            variantId: variant.id,
            displayName: entry.displayName,
            brand: entry.brand,
            color,
            channelMode:
              variant.files.L && variant.files.R
                ? 'avg'
                : variant.files.M
                  ? 'M'
                  : variant.files.L
                    ? 'L'
                    : 'R',
            offsetDb: 0,
            hidden: false,
            pinned: false,
            isLocal: entry.isLocal,
          },
        ];
      });
    },
    [baselineId],
  );

  const handleToggleTarget = useCallback(
    (target: TargetEntry) => {
      const itemId = `t:${target.id}`;
      setActiveItems((prev) => {
        if (prev.some((i) => i.id === itemId)) {
          if (baselineId === itemId) setBaselineId(null);
          return prev.filter((i) => i.id !== itemId);
        }
        const color = pickNextColor(
          prev.filter((i) => i.kind === 'target').map((i) => i.color),
          true,
        );
        return [
          ...prev,
          {
            id: itemId,
            entryId: target.id,
            kind: 'target',
            displayName: target.name,
            brand: 'Target',
            color,
            channelMode: 'M',
            offsetDb: 0,
            hidden: false,
            pinned: false,
            isLocal: target.isLocal,
          },
        ];
      });
    },
    [baselineId],
  );

  // Local drag-and-drop / file picker handler
  const handleLocalFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList).filter((f) =>
        f.name.toLowerCase().endsWith('.txt'),
      );
      if (files.length === 0) {
        showNotice('error', 'Please drop .txt frequency response files.');
        return;
      }

      const measurementFileNames: string[] = [];
      const targetFileNames: string[] = [];
      const parsedByName = new Map<string, CurveData>();

      for (const file of files) {
        try {
          const text = await file.text();
          const curve = parseAndResample(text);
          parsedByName.set(file.name, curve);
          if (/\btarget\.txt$/i.test(file.name)) {
            targetFileNames.push(file.name);
          } else {
            measurementFileNames.push(file.name);
          }
        } catch (err) {
          console.error(`Failed to parse dropped file ${file.name}:`, err);
          showNotice('error', `Could not parse "${file.name}".`);
        }
      }

      if (parsedByName.size === 0) return;

      const addedMeasurementEntries = buildMeasurementEntries(
        measurementFileNames,
        true,
      );
      const addedTargetEntries = buildTargetEntries(targetFileNames, true);

      // Store parsed local measurement curves in cache (merging with existing local L/R if dropped separately)
      if (addedMeasurementEntries.length > 0) {
        setLocalMeasurements((prev) => {
          const byId = new Map(prev.map((e) => [e.id, e]));
          for (const entry of addedMeasurementEntries) {
            const existing = byId.get(entry.id);
            if (!existing) {
              byId.set(entry.id, entry);
            } else {
              const mergedVariants = [...existing.variants];
              for (const v of entry.variants) {
                const ev = mergedVariants.find((x) => x.id === v.id);
                if (ev) {
                  ev.files = { ...ev.files, ...v.files };
                } else {
                  mergedVariants.push(v);
                }
              }
              byId.set(entry.id, { ...existing, variants: mergedVariants });
            }
          }
          return Array.from(byId.values());
        });

        setMeasurementCache((prev) => {
          const next = { ...prev };
          for (const entry of addedMeasurementEntries) {
            for (const v of entry.variants) {
              const key = `${entry.id}::${v.id}`;
              const existing = next[key] ? { ...next[key] } : {};
              for (const [ch, filename] of Object.entries(v.files) as [
                'L' | 'R' | 'M',
                string,
              ][]) {
                const data = parsedByName.get(filename);
                if (data) existing[ch] = data;
              }
              next[key] = existing;
            }
          }
          return next;
        });

        setActiveItems((prev) => {
          const next = [...prev];
          for (const entry of addedMeasurementEntries) {
            const itemId = `m:${entry.id}`;
            if (next.some((i) => i.id === itemId)) continue;
            const variant = entry.variants[0];
            const color = pickNextColor(
              next.filter((i) => i.kind === 'measurement').map((i) => i.color),
              false,
            );
            next.push({
              id: itemId,
              entryId: entry.id,
              kind: 'measurement',
              variantId: variant.id,
              displayName: entry.displayName,
              brand: entry.brand,
              color,
              channelMode:
                variant.files.L && variant.files.R
                  ? 'avg'
                  : variant.files.M
                    ? 'M'
                    : variant.files.L
                      ? 'L'
                      : 'R',
              offsetDb: 0,
              hidden: false,
              pinned: false,
              isLocal: true,
            });
          }
          return next;
        });
      }

      if (addedTargetEntries.length > 0) {
        setLocalTargets((prev) => {
          const byId = new Map(prev.map((t) => [t.id, t]));
          for (const t of addedTargetEntries) byId.set(t.id, t);
          return Array.from(byId.values());
        });

        setTargetCache((prev) => {
          const next = { ...prev };
          for (const t of addedTargetEntries) {
            const data = parsedByName.get(t.file);
            if (data) next[t.id] = data;
          }
          return next;
        });

        setActiveItems((prev) => {
          const next = [...prev];
          for (const t of addedTargetEntries) {
            const itemId = `t:${t.id}`;
            if (next.some((i) => i.id === itemId)) continue;
            const color = pickNextColor(
              next.filter((i) => i.kind === 'target').map((i) => i.color),
              true,
            );
            next.push({
              id: itemId,
              entryId: t.id,
              kind: 'target',
              displayName: t.name,
              brand: 'Target',
              color,
              channelMode: 'M',
              offsetDb: 0,
              hidden: false,
              pinned: false,
              isLocal: true,
            });
          }
          return next;
        });
      }

      showNotice(
        'info',
        `Loaded ${parsedByName.size} local file${parsedByName.size === 1 ? '' : 's'} for preview.`,
      );
    },
    [showNotice],
  );

  // Global drag-and-drop listeners
  useEffect(() => {
    const hasFiles = (e: DragEvent) =>
      Array.from(e.dataTransfer?.types ?? []).includes('Files');

    const onDragEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepthRef.current += 1;
      setIsDraggingFile(true);
    };
    const onDragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
    };
    const onDragLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) setIsDraggingFile(false);
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepthRef.current = 0;
      setIsDraggingFile(false);
      if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
        void handleLocalFiles(e.dataTransfer.files);
      }
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [handleLocalFiles]);

  // Compute metadata for active curves (variants, available channels, imbalance)
  const metaById = useMemo(() => {
    const map: Record<string, ActiveItemMeta> = {};
    for (const item of activeItems) {
      if (item.kind === 'measurement') {
        const entry = allMeasurements.find((m) => m.id === item.entryId);
        const variantId = item.variantId ?? entry?.variants[0]?.id ?? 'Default';
        const loaded = measurementCache[`${item.entryId}::${variantId}`];
        const availableChannels: ('L' | 'R' | 'M')[] = [];
        if (loaded?.L) availableChannels.push('L');
        if (loaded?.R) availableChannels.push('R');
        if (loaded?.M) availableChannels.push('M');
        const imbalance = measureChannelImbalance(loaded?.L, loaded?.R);
        map[item.id] = { entry, availableChannels, imbalance };
      } else {
        map[item.id] = { availableChannels: ['M'] };
      }
    }
    return map;
  }, [activeItems, allMeasurements, measurementCache]);

  // Compute processed curves (smooth -> normalize -> offset -> subtract baseline)
  const renderCurves: RenderCurve[] = useMemo(() => {
    const getBaseCurveForItem = (item: ActiveItem): CurveData | null => {
      if (item.kind === 'target') {
        const raw = targetCache[item.entryId];
        if (!raw) return null;
        const smoothed = smoothCurve(raw, smoothing);
        const shift = getNormalizationShift(smoothed, normMode, normDb, normHz);
        return applyShift(smoothed, shift + item.offsetDb);
      }

      const entry = allMeasurements.find((m) => m.id === item.entryId);
      const variantId = item.variantId ?? entry?.variants[0]?.id ?? 'Default';
      const loaded = measurementCache[`${item.entryId}::${variantId}`];
      if (!loaded) return null;

      const available = [loaded.L, loaded.R, loaded.M].filter(
        (c): c is CurveData => Boolean(c),
      );
      if (available.length === 0) return null;

      const primaryRaw =
        item.channelMode === 'L' && loaded.L
          ? loaded.L
          : item.channelMode === 'R' && loaded.R
            ? loaded.R
            : loaded.L && loaded.R
              ? averageCurves([loaded.L, loaded.R])
              : available[0];

      const smoothed = smoothCurve(primaryRaw, smoothing);
      const shift = getNormalizationShift(smoothed, normMode, normDb, normHz);
      return applyShift(smoothed, shift + item.offsetDb);
    };

    const baselineItem = baselineId
      ? activeItems.find((i) => i.id === baselineId)
      : null;
    const baselineCurve = baselineItem ? getBaseCurveForItem(baselineItem) : null;

    const out: RenderCurve[] = [];

    for (const item of activeItems) {
      if (item.hidden) continue;

      if (item.kind === 'target') {
        const base = getBaseCurveForItem(item);
        if (!base) continue;
        const values = baselineCurve ? subtractCurve(base, baselineCurve, 0) : base;
        out.push({
          id: `${item.id}:target`,
          itemId: item.id,
          label: item.displayName,
          color: item.color,
          dashed: CONFIG.dashedTargets,
          isTarget: true,
          values,
          opacity: 0.9,
        });
        continue;
      }

      const entry = allMeasurements.find((m) => m.id === item.entryId);
      const variantId = item.variantId ?? entry?.variants[0]?.id ?? 'Default';
      const loaded = measurementCache[`${item.entryId}::${variantId}`];
      if (!loaded) continue;

      const variantSuffix =
        entry && entry.variants.length > 1 && variantId !== 'Default'
          ? ` (${variantId})`
          : '';

      if (item.channelMode === 'LR' && loaded.L && loaded.R) {
        const avgRaw = averageCurves([loaded.L, loaded.R]);
        const avgSmoothed = smoothCurve(avgRaw, smoothing);
        const shift = getNormalizationShift(avgSmoothed, normMode, normDb, normHz);

        const lProc = applyShift(smoothCurve(loaded.L, smoothing), shift + item.offsetDb);
        const rProc = applyShift(smoothCurve(loaded.R, smoothing), shift + item.offsetDb);

        out.push({
          id: `${item.id}:L`,
          itemId: item.id,
          label: `${item.displayName}${variantSuffix} (L)`,
          color: item.color,
          dashed: false,
          isTarget: false,
          values: baselineCurve ? subtractCurve(lProc, baselineCurve, 0) : lProc,
          opacity: 0.95,
        });
        out.push({
          id: `${item.id}:R`,
          itemId: item.id,
          label: `${item.displayName}${variantSuffix} (R)`,
          color: item.color,
          dashed: true,
          isTarget: false,
          isSecondaryChannel: true,
          values: baselineCurve ? subtractCurve(rProc, baselineCurve, 0) : rProc,
          opacity: 0.72,
        });
      } else {
        const curve = getBaseCurveForItem(item);
        if (!curve) continue;
        const chLabel =
          loaded.L && loaded.R && (item.channelMode === 'L' || item.channelMode === 'R')
            ? ` (${item.channelMode})`
            : '';
        out.push({
          id: `${item.id}:${item.channelMode}`,
          itemId: item.id,
          label: `${item.displayName}${variantSuffix}${chLabel}`,
          color: item.color,
          dashed: false,
          isTarget: false,
          values: baselineCurve ? subtractCurve(curve, baselineCurve, 0) : curve,
          opacity: 0.95,
        });
      }
    }

    return out;
  }, [
    activeItems,
    allMeasurements,
    baselineId,
    measurementCache,
    targetCache,
    smoothing,
    normMode,
    normDb,
    normHz,
  ]);

  const activeMeasurementIds = useMemo(
    () =>
      new Set(
        activeItems.filter((i) => i.kind === 'measurement').map((i) => i.entryId),
      ),
    [activeItems],
  );
  const activeTargetIds = useMemo(
    () =>
      new Set(
        activeItems.filter((i) => i.kind === 'target').map((i) => i.entryId),
      ),
    [activeItems],
  );

  const handleUpdateItem = useCallback((id: string, patch: Partial<ActiveItem>) => {
    setActiveItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  }, []);

  const handleRemoveItem = useCallback(
    (id: string) => {
      if (baselineId === id) setBaselineId(null);
      setActiveItems((prev) => prev.filter((item) => item.id !== id));
    },
    [baselineId],
  );

  const handleToggleBaseline = useCallback((id: string) => {
    setBaselineId((prev) => (prev === id ? null : id));
  }, []);

  const handleClearUnpinned = useCallback(() => {
    setActiveItems((prev) => {
      const kept = prev.filter((i) => i.pinned);
      if (baselineId && !kept.some((i) => i.id === baselineId)) {
        setBaselineId(null);
      }
      return kept;
    });
  }, [baselineId]);

  const handleRecolor = useCallback(() => {
    const nextSeed = colorSeed + 1;
    setColorSeed(nextSeed);
    setActiveItems((prev) => {
      const assigned = reassignColors(prev, nextSeed);
      return prev.map((item) => ({
        ...item,
        color: assigned.get(item.id) ?? item.color,
      }));
    });
  }, [colorSeed]);

  const handleShare = useCallback(async () => {
    const url = writeUrlState({
      activeItems,
      normMode,
      normDb,
      normHz,
      smoothing,
      baselineId,
      zoom,
    });
    try {
      await navigator.clipboard.writeText(url);
      if (activeItems.some((i) => i.isLocal)) {
        showNotice('info', 'Link copied (local dropped files are excluded).');
      }
      return true;
    } catch {
      showNotice('info', 'URL updated — copy it from your address bar.');
      return true;
    }
  }, [activeItems, normMode, normDb, normHz, smoothing, baselineId, zoom, showNotice]);

  const handleExportPng = useCallback(async () => {
    if (!svgRef.current) return;
    const normLabel =
      normMode === 'raw'
        ? 'Raw SPL'
        : normMode === 'Hz'
          ? `Norm ${normHz} Hz @ ${normDb} dB`
          : normMode === 'iso'
            ? `Norm ISO 226 @ ${normDb} phon`
            : `Norm Avg @ ${normDb} dB`;
    const smoothLabel = smoothing > 0 ? `1/${smoothing} oct` : 'No smoothing';
    const baseLabel = baselineId ? ' · Diff vs Baseline' : '';
    await exportGraphToPng({
      svgElement: svgRef.current,
      curves: renderCurves,
      theme,
      title: CONFIG.title,
      subtitle: `${normLabel} · ${smoothLabel}${baseLabel}`,
    });
  }, [renderCurves, theme, normMode, normHz, normDb, smoothing, baselineId]);

  const handleNormModeChange = (nextMode: NormMode) => {
    setNormMode(nextMode);
    if (!baselineId) {
      if (nextMode === 'raw') {
        setYCenter(75);
      } else {
        setYCenter(normDb);
      }
    }
  };

  const handleNormDbChange = (nextDb: number) => {
    setNormDb(nextDb);
    if (!baselineId && normMode !== 'raw') {
      setYCenter(nextDb);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)] lg:h-screen lg:overflow-hidden">
      <main className="flex w-full flex-col gap-3 p-3 sm:p-4 lg:h-full lg:flex-row">
        {/* Minimal notice toast */}
        {notice && (
          <div
            className={`fixed right-4 bottom-4 z-50 rounded-lg border px-3.5 py-2 text-xs font-medium shadow-lg ${
              notice.kind === 'error'
                ? 'border-[var(--danger)]/40 bg-[var(--surface)] text-[var(--danger)]'
                : 'border-[var(--accent)]/40 bg-[var(--surface)] text-[var(--text)]'
            }`}
          >
            {notice.text}
          </div>
        )}

        {/* Left selector sidebar on desktop (stacks below graph on mobile) */}
        <div className="order-3 lg:order-1 lg:flex lg:h-full lg:w-[340px] lg:shrink-0 xl:w-[380px] 2xl:w-[420px]">
          <Sidebar
            measurements={allMeasurements}
            targets={allTargets}
            activeMeasurementIds={activeMeasurementIds}
            activeTargetIds={activeTargetIds}
            onSelectMeasurement={(entry) => handleToggleMeasurement(entry)}
            onSelectTarget={handleToggleTarget}
            onFilesSelected={(files) => void handleLocalFiles(files)}
          />
        </div>

        {/* Main right column: hero graph, coupler warning, toolbar, active curves grid */}
        <div className="order-1 flex min-w-0 flex-1 flex-col gap-2.5 lg:order-2 lg:h-full lg:min-h-0">
          <div className="h-[360px] sm:h-[420px] lg:h-auto lg:min-h-0 lg:flex-1">
            <Graph
              svgRef={svgRef}
              curves={renderCurves}
              theme={theme}
              zoom={zoom}
              yCenter={yCenter}
              yRange={yRange}
              baselineActive={baselineId !== null}
              inspect={inspect}
              showLabels={showLabels}
              hoveredItemId={hoveredItemId}
              onHoverItem={setHoveredItemId}
              onYCenterChange={setYCenter}
              isDraggingFile={isDraggingFile}
            />
          </div>

          {/* IEC 711 clone coupler & high-frequency resonance disclaimer */}
          <div className="flex items-start gap-2 rounded-lg border border-[var(--warning)]/35 bg-[var(--warning)]/10 px-3 py-1.5 text-[11.5px] leading-snug text-[var(--text)]">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--warning)]" />
            <span>
              <strong className="font-semibold">Coupler note:</strong>{' '}
              {CONFIG.couplerWarning}
            </span>
          </div>

          <Toolbar
            zoom={zoom}
            onZoomChange={setZoom}
            smoothing={smoothing}
            onSmoothingChange={setSmoothing}
            normMode={normMode}
            onNormModeChange={handleNormModeChange}
            normDb={normDb}
            onNormDbChange={handleNormDbChange}
            normHz={normHz}
            onNormHzChange={setNormHz}
            yRange={yRange}
            onYRangeChange={setYRange}
            inspect={inspect}
            onToggleInspect={() => setInspect((v) => !v)}
            showLabels={showLabels}
            onToggleLabels={() => setShowLabels((v) => !v)}
            onRecolor={handleRecolor}
            onExportPng={handleExportPng}
            onShare={handleShare}
            theme={theme}
            onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            hasLocalCurves={activeItems.some((i) => i.isLocal)}
          />

          <div className="lg:h-[190px] lg:shrink-0 xl:h-[210px]">
            <ActiveCurves
              items={activeItems}
              metaById={metaById}
              baselineId={baselineId}
              hoveredItemId={hoveredItemId}
              onHoverItem={setHoveredItemId}
              onUpdateItem={handleUpdateItem}
              onRemoveItem={handleRemoveItem}
              onToggleBaseline={handleToggleBaseline}
              onClearUnpinned={handleClearUnpinned}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
