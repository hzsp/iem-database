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

const MAJOR_X_TICKS = [20, 30, 50, 100, 200, 300, 500, 1000, 2000, 3000, 5000, 10000, 20000];
const MINOR_X_TICKS = [
  20, 30, 40, 50, 60, 70, 80, 90,
  100, 200, 300, 400, 500, 600, 700, 800, 900,
  1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000,
  10000, 20000,
];

function formatXAxisTick(hz: number): string {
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
            majorGrid: '#262d3c',
            minorGrid: '#1a202c',
            zeroLine: '#4a556e',
            axisText: '#8c96ab',
            watermark: 'rgba(148, 163, 184, 0.08)',
            crosshair: 'rgba(148, 163, 184, 0.45)',
            labelBg: 'rgba(18, 21, 28, 0.86)',
          }
        : {
            bg: '#ffffff',
            majorGrid: '#d5dce7',
            minorGrid: '#edf0f5',
            zeroLine: '#94a3b8',
            axisText: '#556074',
            watermark: 'rgba(15, 23, 42, 0.06)',
            crosshair: 'rgba(71, 85, 105, 0.4)',
            labelBg: 'rgba(255, 255, 255, 0.9)',
          },
    [theme],
  );

  const pad = { top: 28, right: 24, bottom: 36, left: 52 };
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

  // Compute non-overlapping inline curve labels positioned in the top-right/left area
  const labelEntries = useMemo(() => {
    if (!showLabels) return [];
    const primary = curves.filter((c) => !c.isSecondaryChannel && !c.isTarget);
    const targets = curves.filter((c) => c.isTarget);
    return [...primary, ...targets].slice(0, 6);
  }, [curves, showLabels]);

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

        {/* Minor vertical log gridlines */}
        {MINOR_X_TICKS.filter((t) => t >= xMin && t <= xMax).map((tick) => (
          <line
            key={`xminor-${tick}`}
            x1={xScale(tick)}
            x2={xScale(tick)}
            y1={pad.top}
            y2={pad.top + plotH}
            stroke={palette.minorGrid}
            strokeWidth={1}
          />
        ))}

        {/* Major vertical log gridlines */}
        {MAJOR_X_TICKS.filter((t) => t >= xMin && t <= xMax).map((tick) => (
          <g key={`xmajor-${tick}`}>
            <line
              x1={xScale(tick)}
              x2={xScale(tick)}
              y1={pad.top}
              y2={pad.top + plotH}
              stroke={palette.majorGrid}
              strokeWidth={1}
            />
            <text
              x={xScale(tick)}
              y={pad.top + plotH + 18}
              textAnchor="middle"
              fill={palette.axisText}
              fontSize={11}
              fontFamily="'JetBrains Mono', monospace"
            >
              {formatXAxisTick(tick)}
            </text>
          </g>
        ))}

        {/* Horizontal dB gridlines */}
        {yTicks.map((tick) => {
          const isZero = baselineActive && tick === 0;
          return (
            <g key={`y-${tick}`}>
              <line
                x1={pad.left}
                x2={pad.left + plotW}
                y1={yScale(tick)}
                y2={yScale(tick)}
                stroke={isZero ? palette.zeroLine : palette.majorGrid}
                strokeWidth={isZero ? 1.5 : 1}
              />
              <text
                x={pad.left - 8}
                y={yScale(tick) + 4}
                textAnchor="end"
                fill={palette.axisText}
                fontSize={11}
                fontFamily="'JetBrains Mono', monospace"
              >
                {baselineActive && tick > 0 ? `+${tick}` : tick}
              </text>
            </g>
          );
        })}

        {/* Axis units label */}
        <text
          x={pad.left - 8}
          y={pad.top - 10}
          textAnchor="end"
          fill={palette.axisText}
          fontSize={10}
          fontFamily="'JetBrains Mono', monospace"
        >
          {baselineActive ? 'ΔdB' : 'dB'}
        </text>
        <text
          x={pad.left + plotW}
          y={size.height - 4}
          textAnchor="end"
          fill={palette.axisText}
          fontSize={10}
          fontFamily="'JetBrains Mono', monospace"
        >
          Hz
        </text>

        {/* Optional subtle watermark */}
        {CONFIG.watermark && (
          <text
            x={pad.left + plotW / 2}
            y={pad.top + plotH / 2}
            textAnchor="middle"
            dominantBaseline="middle"
            fill={palette.watermark}
            fontSize={Math.max(24, Math.min(54, plotW * 0.055))}
            fontWeight={700}
            letterSpacing="0.08em"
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
          stroke={palette.majorGrid}
          strokeWidth={1}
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
              ? 3.2
              : curve.isTarget
                ? 1.75
                : curve.isSecondaryChannel
                  ? 1.4
                  : 2.25;
            const opacity = isDimmed
              ? Math.min(0.22, curve.opacity)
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
                  strokeWidth={14}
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
                  strokeDasharray={curve.dashed ? '6 5' : undefined}
                  opacity={opacity}
                  pointerEvents="none"
                  style={{ transition: 'opacity 120ms ease, stroke-width 120ms ease' }}
                />
              </g>
            );
          })}
        </g>

        {/* Inline curve labels (top-left inside plot) */}
        {labelEntries.length > 0 && (
          <g transform={`translate(${pad.left + 12}, ${pad.top + 12})`}>
            <rect
              x={-6}
              y={-4}
              width={Math.min(
                plotW - 24,
                Math.max(140, ...labelEntries.map((c) => c.label.length * 6.8 + 30)),
              )}
              height={labelEntries.length * 18 + 8}
              rx={6}
              fill={palette.labelBg}
            />
            {labelEntries.map((c, idx) => (
              <g
                key={`lbl-${c.id}`}
                transform={`translate(0, ${idx * 18 + 10})`}
                onPointerEnter={() => onHoverItem(c.itemId)}
                onPointerLeave={() => onHoverItem(null)}
                style={{ cursor: 'pointer' }}
              >
                <line
                  x1={0}
                  x2={14}
                  y1={-3}
                  y2={-3}
                  stroke={c.color}
                  strokeWidth={2.5}
                  strokeDasharray={c.dashed ? '4 3' : undefined}
                />
                <text
                  x={20}
                  y={0}
                  fill={theme === 'dark' ? '#e2e8f0' : '#1e293b'}
                  fontSize={11}
                  fontWeight={500}
                >
                  {c.label}
                </text>
              </g>
            ))}
          </g>
        )}

        {/* Drag Y-axis hit zone to pan vertically */}
        <rect
          x={0}
          y={pad.top}
          width={pad.left}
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
