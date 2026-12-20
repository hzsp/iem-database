import { useEffect, useMemo, useRef, useState } from 'react';
import { scaleLinear, scaleLog } from 'd3-scale';
import { line as d3Line } from 'd3-shape';
import { Upload } from 'lucide-react';
import { CONFIG, ZOOM_PRESETS } from '../config';
import { CANONICAL_FREQS } from '../lib/parser';
import { formatDb, formatFreq, freqToIndex } from '../lib/dsp';
import type { RenderCurve, ZoomPreset } from '../types';

interface GraphProps {
  svgRef: React.RefObject<SVGSVGElement | null>;
  curves: RenderCurve[];
  theme: 'dark' | 'light';
  zoom: ZoomPreset;
  yCenter: number;
  yRange: number;
  baselineActive: boolean;
  inspect: boolean;
  showLabels: boolean;
  hoveredItemId: string | null;
  onHoverItem: (itemId: string | null) => void;
  onYCenterChange: (nextCenter: number) => void;
  isDraggingFile: boolean;
}

const MAJOR_VERTICAL_LINES = new Set([20, 200, 2000, 20000]);
const PRIMARY_X_TICKS = new Set([
  20, 50, 100, 200, 500, 1000, 1500, 2000, 3000, 4000, 5000, 6000, 8000, 10000, 15000, 20000,
]);
const ALL_X_TICKS = [
  20, 30, 40, 50, 60, 80,
  100, 150, 200, 300, 400, 500, 600, 800,
  1000, 1500, 2000, 3000, 4000, 5000, 6000, 8000,
  10000, 15000, 20000,
];

function formatXAxisTick(hz: number): string {
  if (hz === 20) return '20Hz';
  if (hz === 20000) return '20kHz';
  if (hz >= 1000) return `${hz / 1000}k`;
  return String(hz);
}

export function Graph({
  svgRef,
  curves,
  theme,
  zoom,
  yCenter,
  yRange,
  baselineActive,
  inspect,
  showLabels,
  hoveredItemId,
  onHoverItem,
  onYCenterChange,
  isDraggingFile,
}: GraphProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 960, height: 420 });
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [pointerPos, setPointerPos] = useState<{ x: number; y: number } | null>(null);
  const dragStateRef = useRef<{ startY: number; startCenter: number } | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(320, Math.round(entry.contentRect.width));
      const h = Math.max(280, Math.round(entry.contentRect.height));
      setSize({ width: w, height: h });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const palette = useMemo(
    () =>
      theme === 'dark'
        ? {
            bg: '#12151c',
            majorGrid: '#3a4459',
            minorGrid: '#202634',
            horizontalGrid: '#262e3e',
            border: '#4a556e',
            zeroLine: '#64748b',
            axisPrimaryText: '#eef2f7',
            axisSecondaryText: '#8c96ab',
            yAxisText: '#e6ebf2',
            couplerText: 'rgba(226, 232, 240, 0.62)',
            resonanceFill: 'rgba(245, 158, 11, 0.055)',
            resonanceLine: 'rgba(245, 158, 11, 0.38)',
            watermark: 'rgba(148, 163, 184, 0.08)',
            crosshair: 'rgba(148, 163, 184, 0.5)',
          }
        : {
            bg: '#fffdf5',
            majorGrid: '#c2ae97',
            minorGrid: '#ede3d4',
            horizontalGrid: '#e7dccb',
            border: '#a68f76',
            zeroLine: '#7a6855',
            axisPrimaryText: '#1c1917',
            axisSecondaryText: '#6f655a',
            yAxisText: '#1c1917',
            couplerText: 'rgba(41, 37, 36, 0.58)',
            resonanceFill: 'rgba(217, 119, 6, 0.045)',
            resonanceLine: 'rgba(180, 83, 9, 0.35)',
            watermark: 'rgba(28, 25, 23, 0.14)',
            crosshair: 'rgba(68, 64, 60, 0.45)',
          },
    [theme],
  );

  const pad = { top: 14, right: 18, bottom: 30, left: 26 };
  const plotW = Math.max(100, size.width - pad.left - pad.right);
  const plotH = Math.max(100, size.height - pad.top - pad.bottom);

  const [xMin, xMax] = ZOOM_PRESETS[zoom].range;
  const yMin = yCenter - yRange;
  const yMax = yCenter + yRange;

  const xScale = useMemo(
    () => scaleLog().domain([xMin, xMax]).range([pad.left, pad.left + plotW]),
    [xMin, xMax, pad.left, plotW],
  );

  const yScale = useMemo(
    () => scaleLinear().domain([yMin, yMax]).range([pad.top + plotH, pad.top]),
    [yMin, yMax, pad.top, plotH],
  );

  const yTicks = useMemo(() => {
    const step = yRange <= 20 ? 5 : yRange <= 35 ? 5 : 10;
    const first = Math.ceil(yMin / step) * step;
    const ticks: number[] = [];
    for (let v = first; v <= yMax; v += step) {
      ticks.push(v);
    }
    return ticks;
  }, [yMin, yMax, yRange]);

  const pathGenerator = useMemo(
    () =>
      d3Line<[number, number]>()
        .x((d) => xScale(d[0]))
        .y((d) => yScale(d[1])),
    [xScale, yScale],
  );

  const curvePaths = useMemo(() => {
    return curves.map((curve) => {
      const segments: string[] = [];
      let current: [number, number][] = [];

      for (let i = 0; i < CANONICAL_FREQS.length; i++) {
        const val = curve.values[i];
        if (val === null) {
          if (current.length > 1) {
            const p = pathGenerator(current);
            if (p) segments.push(p);
          }
          current = [];
        } else {
          current.push([CANONICAL_FREQS[i], val]);
        }
      }
      if (current.length > 1) {
        const p = pathGenerator(current);
        if (p) segments.push(p);
      }

      return {
        curve,
        d: segments.join(' '),
      };
    });
  }, [curves, pathGenerator]);

  // Compute inline curve labels ordered like hangout.audio (targets first, then measurements)
  const labelEntries = useMemo(() => {
    if (!showLabels) return [];
    const targets = curves.filter((c) => c.isTarget);
    const measurements = curves.filter((c) => !c.isTarget);
    return [...targets, ...measurements].slice(0, 8);
  }, [curves, showLabels]);

  // Compute X ticks visible in current zoom domain, hiding secondary labels that would collide
  const visibleXTicks = useMemo(() => {
    const inRange = ALL_X_TICKS.filter((t) => t >= xMin && t <= xMax);
    const positions = inRange.map((tick) => {
      const label = formatXAxisTick(tick);
      const isPrimary = PRIMARY_X_TICKS.has(tick);
      const isMajorLine = MAJOR_VERTICAL_LINES.has(tick);
      const x = xScale(tick);
      const estHalfW = label.length * (isPrimary ? 3.8 : 3.2) + 4;
      return { tick, label, isPrimary, isMajorLine, x, estHalfW, showLabel: false };
    });

    // Always place primary labels first (greedy left-to-right), then fill gaps with secondary labels
    const occupied: [number, number][] = [];
    const fits = (start: number, end: number) =>
      occupied.every(([a, b]) => end <= a || start >= b);

    for (const item of positions) {
      if (!item.isPrimary) continue;
      const start =
        item.tick === xMin ? item.x : item.tick === xMax ? item.x - item.estHalfW * 2 : item.x - item.estHalfW;
      const end =
        item.tick === xMin ? item.x + item.estHalfW * 2 : item.tick === xMax ? item.x : item.x + item.estHalfW;
      if (fits(start, end)) {
        item.showLabel = true;
        occupied.push([start - 2, end + 2]);
      }
    }

    for (const item of positions) {
      if (item.isPrimary) continue;
      const start = item.x - item.estHalfW;
      const end = item.x + item.estHalfW;
      if (fits(start, end)) {
        item.showLabel = true;
        occupied.push([start - 2, end + 2]);
      }
    }

    return positions;
  }, [xMin, xMax, xScale]);

  const resonanceX = xMax > CONFIG.resonanceStartHz ? xScale(Math.max(xMin, CONFIG.resonanceStartHz)) : null;

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (dragStateRef.current) {
      const dy = e.clientY - dragStateRef.current.startY;
      const dbPerPx = (yRange * 2) / plotH;
      const nextCenter =
        Math.round((dragStateRef.current.startCenter + dy * dbPerPx) * 2) / 2;
      onYCenterChange(Math.max(-60, Math.min(140, nextCenter)));
      return;
    }

    if (!inspect) return;
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (x < pad.left || x > pad.left + plotW || y < pad.top || y > pad.top + plotH) {
      setHoverIdx(null);
      setPointerPos(null);
      return;
    }

    const freq = xScale.invert(x);
    setHoverIdx(freqToIndex(freq));
    setPointerPos({ x, y });
  };

  const handlePointerLeave = () => {
    setHoverIdx(null);
    setPointerPos(null);
    dragStateRef.current = null;
  };

  const handleAxisPointerDown = (e: React.PointerEvent<SVGRectElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = { startY: e.clientY, startCenter: yCenter };
  };

  const handleAxisPointerUp = (e: React.PointerEvent<SVGRectElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragStateRef.current = null;
  };

  const inspectFreq = hoverIdx !== null ? CANONICAL_FREQS[hoverIdx] : null;
  const inspectX = inspectFreq !== null ? xScale(inspectFreq) : null;
  const inspectRows =
    hoverIdx !== null
      ? curves
          .filter((c) => !c.isSecondaryChannel)
          .map((c) => ({
            id: c.id,
            label: c.label,
            color: c.color,
            val: c.values[hoverIdx],
            dashed: c.dashed,
          }))
          .filter((r) => r.val !== null)
      : [];

  const tooltipLeft =
    pointerPos && pointerPos.x > size.width * 0.65
      ? Math.max(pad.left + 8, pointerPos.x - 210)
      : (pointerPos?.x ?? 0) + 14;

  const clipId = 'fr-plot-clip';

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full overflow-hidden rounded-xl border transition-colors"
      style={{
        backgroundColor: palette.bg,
        borderColor: isDraggingFile ? 'var(--accent)' : 'var(--border)',
      }}
    >
      <svg
        ref={svgRef}
        width={size.width}
        height={size.height}
        viewBox={`0 0 ${size.width} ${size.height}`}
        className="block h-full w-full select-none"
        style={{ fontFamily: 'Inter, system-ui, sans-serif' }}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
      >
        <defs>
          <clipPath id={clipId}>
            <rect x={pad.left} y={pad.top} width={plotW} height={plotH} />
          </clipPath>
        </defs>

        {/* Explicit background rect for crisp standalone PNG exports */}
        <rect x={0} y={0} width={size.width} height={size.height} fill={palette.bg} />

        {/* Subtle shaded region above ~6 kHz for IEC 711 clone coupler resonance */}
        {resonanceX !== null && (
          <rect
            x={resonanceX}
            y={pad.top}
            width={Math.max(0, pad.left + plotW - resonanceX)}
            height={plotH}
            fill={palette.resonanceFill}
          />
        )}

        {/* Vertical log gridlines & X-axis labels */}
        {visibleXTicks.map(({ tick, label, isPrimary, isMajorLine, x, showLabel }) => {
          const anchor = tick === xMin ? 'start' : tick === xMax ? 'end' : 'middle';
          return (
            <g key={`x-${tick}`}>
              <line
                x1={x}
                x2={x}
                y1={pad.top}
                y2={pad.top + plotH}
                stroke={isMajorLine ? palette.majorGrid : palette.minorGrid}
                strokeWidth={isMajorLine ? 1.5 : 1}
              />
              {showLabel && (
                <text
                  x={x}
                  y={pad.top + plotH + 19}
                  textAnchor={anchor}
                  fill={isPrimary ? palette.axisPrimaryText : palette.axisSecondaryText}
                  fontSize={isPrimary ? 12.5 : 11}
                  fontWeight={isPrimary ? 600 : 400}
                  fontFamily="'JetBrains Mono', monospace"
                >
                  {label}
                </text>
              )}
            </g>
          );
        })}

        {/* Subtle dashed boundary at 6 kHz marking start of resonance caution zone */}
        {xMin < CONFIG.resonanceStartHz && xMax > CONFIG.resonanceStartHz && resonanceX !== null && (
          <line
            x1={resonanceX}
            x2={resonanceX}
            y1={pad.top}
            y2={pad.top + plotH}
            stroke={palette.resonanceLine}
            strokeWidth={1.2}
            strokeDasharray="4 4"
          />
        )}

        {/* Horizontal dB gridlines & obvious inside-left Y-axis labels */}
        {yTicks.map((tick) => {
          const isZero = baselineActive && tick === 0;
          const y = yScale(tick);
          const isTopEdge = y - pad.top < 14;
          const labelY = isTopEdge ? y + 13 : y - 4;
          return (
            <g key={`y-${tick}`}>
              <line
                x1={pad.left}
                x2={pad.left + plotW}
                y1={y}
                y2={y}
                stroke={isZero ? palette.zeroLine : palette.horizontalGrid}
                strokeWidth={isZero ? 1.75 : 1}
              />
              <text
                x={pad.left + 5}
                y={labelY}
                textAnchor="start"
                fill={palette.yAxisText}
                fontSize={12.5}
                fontWeight={600}
                fontFamily="'JetBrains Mono', monospace"
                stroke={palette.bg}
                strokeWidth={3.5}
                strokeLinejoin="round"
                paintOrder="stroke"
              >
                {baselineActive && tick > 0 ? `+${tick}` : tick}
              </text>
            </g>
          );
        })}

        {/* Vertical dB axis unit label at top-left outside frame */}
        <text
          x={pad.left - 8}
          y={pad.top + 4}
          textAnchor="end"
          fill={palette.yAxisText}
          fontSize={12}
          fontWeight={600}
          fontFamily="'JetBrains Mono', monospace"
          transform={`rotate(-90 ${pad.left - 8} ${pad.top + 4})`}
        >
          {baselineActive ? 'ΔdB' : 'dB'}
        </text>

        {/* Top-right coupler attribution (Squiglink / hangout.audio style) */}
        <g pointerEvents="none">
          {CONFIG.couplerNote.map((line, i) => (
            <text
              key={`coupler-${i}`}
              x={pad.left + plotW - 14}
              y={pad.top + 22 + i * 19}
              textAnchor="end"
              fill={palette.couplerText}
              fontSize={Math.max(11, Math.min(16, plotW * 0.017))}
              fontWeight={500}
              fontFamily="'JetBrains Mono', monospace"
              stroke={palette.bg}
              strokeWidth={3}
              strokeLinejoin="round"
              paintOrder="stroke"
            >
              {line}
            </text>
          ))}
        </g>

        {/* Optional subtle watermark */}
        {CONFIG.watermark && (
          <text
            x={pad.left + plotW / 2}
            y={pad.top + plotH - 22}
            textAnchor="middle"
            dominantBaseline="auto"
            fill={palette.watermark}
            fontSize={Math.max(20, Math.min(44, plotW * 0.045))}
            fontWeight={700}
            letterSpacing="0.03em"
            pointerEvents="none"
          >
            {CONFIG.watermark}
          </text>
        )}

        {/* Outer plot border */}
        <rect
          x={pad.left}
          y={pad.top}
          width={plotW}
          height={plotH}
          fill="none"
          stroke={palette.border}
          strokeWidth={1.5}
        />

        {/* Curves */}
        <g clipPath={`url(#${clipId})`}>
          {curvePaths.map(({ curve, d }) => {
            if (!d) return null;
            const isHighlighted =
              hoveredItemId !== null && hoveredItemId === curve.itemId;
            const isDimmed =
              hoveredItemId !== null && hoveredItemId !== curve.itemId;
            const strokeWidth = isHighlighted
              ? 4.25
              : curve.isTarget
                ? 2.75
                : curve.isSecondaryChannel
                  ? 2.4
                  : 3.25;
            const opacity = isDimmed
              ? Math.min(0.2, curve.opacity)
              : isHighlighted
                ? 1
                : curve.opacity;

            return (
              <g key={curve.id}>
                {/* Wider invisible hit path for effortless hovering */}
                <path
                  d={d}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={16}
                  data-export-ignore="true"
                  onPointerEnter={() => onHoverItem(curve.itemId)}
                  onPointerLeave={() => onHoverItem(null)}
                  style={{ cursor: 'crosshair' }}
                />
                <path
                  d={d}
                  fill="none"
                  stroke={curve.color}
                  strokeWidth={strokeWidth}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  strokeDasharray={curve.dashed ? '8 6' : undefined}
                  opacity={opacity}
                  pointerEvents="none"
                  style={{ transition: 'opacity 120ms ease, stroke-width 120ms ease' }}
                />
              </g>
            );
          })}
        </g>

        {/* Bottom-right inline colored curve labels (hangout.audio style) */}
        {labelEntries.length > 0 && (
          <g
            transform={`translate(${pad.left + plotW - 14}, ${
              pad.top + plotH - 12 - (labelEntries.length - 1) * 20
            })`}
          >
            {labelEntries.map((c, idx) => {
              const isDimmed = hoveredItemId !== null && hoveredItemId !== c.itemId;
              return (
                <g
                  key={`lbl-${c.id}`}
                  transform={`translate(0, ${idx * 20})`}
                  onPointerEnter={() => onHoverItem(c.itemId)}
                  onPointerLeave={() => onHoverItem(null)}
                  style={{ cursor: 'pointer', transition: 'opacity 120ms ease' }}
                  opacity={isDimmed ? 0.35 : 1}
                >
                  <text
                    x={0}
                    y={0}
                    textAnchor="end"
                    fill={c.color}
                    fontSize={13.5}
                    fontWeight={700}
                    fontFamily="Inter, system-ui, sans-serif"
                    stroke={palette.bg}
                    strokeWidth={4}
                    strokeLinejoin="round"
                    paintOrder="stroke"
                  >
                    {c.label}
                  </text>
                </g>
              );
            })}
          </g>
        )}

        {/* Drag Y-axis hit zone to pan vertically */}
        <rect
          x={0}
          y={pad.top}
          width={pad.left + 28}
          height={plotH}
          fill="transparent"
          data-export-ignore="true"
          onPointerDown={handleAxisPointerDown}
          onPointerUp={handleAxisPointerUp}
          onPointerCancel={handleAxisPointerUp}
          style={{ cursor: 'ns-resize' }}
        >
          <title>Drag vertically to shift the Y-axis</title>
        </rect>

        {/* Crosshair inspection vertical line + dots */}
        {inspect && inspectX !== null && hoverIdx !== null && (
          <g data-export-ignore="true" pointerEvents="none">
            <line
              x1={inspectX}
              x2={inspectX}
              y1={pad.top}
              y2={pad.top + plotH}
              stroke={palette.crosshair}
              strokeWidth={1}
              strokeDasharray="3 3"
            />
            {inspectRows.map((row) =>
              row.val !== null ? (
                <circle
                  key={`dot-${row.id}`}
                  cx={inspectX}
                  cy={yScale(row.val)}
                  r={3.5}
                  fill={row.color}
                  stroke={palette.bg}
                  strokeWidth={1.5}
                />
              ) : null,
            )}
          </g>
        )}
      </svg>

      {/* Empty state hint */}
      {curves.length === 0 && !isDraggingFile && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 text-center">
          <p className="text-sm font-medium text-[var(--text-muted)]">
            Select an IEM below or drop a REW <code className="font-mono text-xs">.txt</code> file anywhere
          </p>
        </div>
      )}

      {/* Inspect floating readout */}
      {inspect && hoverIdx !== null && inspectFreq !== null && inspectRows.length > 0 && (
        <div
          className="pointer-events-none absolute z-10 min-w-[175px] max-w-[240px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface)]/95 px-2.5 py-2 shadow-lg backdrop-blur-sm"
          style={{
            left: tooltipLeft,
            top: Math.max(12, Math.min(size.height - 130, (pointerPos?.y ?? 20) - 10)),
          }}
        >
          <div className="mb-1.5 border-b border-[var(--border)] pb-1 font-mono text-[11px] font-medium text-[var(--text-muted)] tabular-nums">
            {formatFreq(inspectFreq)}
          </div>
          <div className="space-y-1">
            {inspectRows.slice(0, 8).map((row) => (
              <div
                key={`tt-${row.id}`}
                className="flex items-center justify-between gap-3 text-[11px]"
              >
                <span className="flex min-w-0 items-center gap-1.5 truncate text-[var(--text)]">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: row.color }}
                  />
                  <span className="truncate">{row.label}</span>
                </span>
                <span className="shrink-0 font-mono text-[11px] text-[var(--text)] tabular-nums">
                  {row.val !== null ? formatDb(row.val, baselineActive) : '—'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Drag & drop overlay */}
      {isDraggingFile && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[var(--accent)] bg-[var(--surface)]/85 backdrop-blur-xs">
          <Upload className="h-7 w-7 text-[var(--accent)]" />
          <p className="text-sm font-semibold text-[var(--text)]">
            Drop .txt measurement or target files to overlay
          </p>
          <p className="text-xs text-[var(--text-muted)]">
            Processed locally in your browser — nothing is uploaded
          </p>
        </div>
      )}
    </div>
  );
}
