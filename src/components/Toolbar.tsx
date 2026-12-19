import {
  Check,
  Crosshair,
  Download,
  Moon,
  Palette,
  Share2,
  Sun,
  Tag,
} from 'lucide-react';
import { useState } from 'react';
import { SMOOTHING_OPTIONS, Y_RANGE_OPTIONS, ZOOM_PRESETS } from '../config';
import type { NormMode, ZoomPreset } from '../types';

interface ToolbarProps {
  zoom: ZoomPreset;
  onZoomChange: (zoom: ZoomPreset) => void;
  smoothing: number;
  onSmoothingChange: (value: number) => void;
  normMode: NormMode;
  onNormModeChange: (mode: NormMode) => void;
  normDb: number;
  onNormDbChange: (db: number) => void;
  normHz: number;
  onNormHzChange: (hz: number) => void;
  yRange: number;
  onYRangeChange: (range: number) => void;
  inspect: boolean;
  onToggleInspect: () => void;
  showLabels: boolean;
  onToggleLabels: () => void;
  onRecolor: () => void;
  onExportPng: () => void;
  onShare: () => Promise<boolean>;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  hasLocalCurves: boolean;
}

export function Toolbar({
  zoom,
  onZoomChange,
  smoothing,
  onSmoothingChange,
  normMode,
  onNormModeChange,
  normDb,
  onNormDbChange,
  normHz,
  onNormHzChange,
  yRange,
  onYRangeChange,
  inspect,
  onToggleInspect,
  showLabels,
  onToggleLabels,
  onRecolor,
  onExportPng,
  onShare,
  theme,
  onToggleTheme,
  hasLocalCurves,
}: ToolbarProps) {
  const [copied, setCopied] = useState(false);

  const handleShare = async () => {
    const ok = await onShare();
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs">
      {/* Zoom presets */}
      <div className="flex items-center rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-0.5">
        {(Object.keys(ZOOM_PRESETS) as ZoomPreset[]).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => onZoomChange(key)}
            className={`cursor-pointer rounded-md px-2.5 py-1 font-medium transition-colors ${
              zoom === key
                ? 'bg-[var(--accent)] text-white'
                : 'text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            {ZOOM_PRESETS[key].label}
          </button>
        ))}
      </div>

      {/* Normalization */}
      <div className="flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1">
        <span className="text-[var(--text-dim)]">Norm</span>
        <select
          value={normMode}
          onChange={(e) => onNormModeChange(e.target.value as NormMode)}
          className="cursor-pointer bg-transparent font-medium text-[var(--text)] outline-none"
        >
          <option value="Hz" className="bg-[var(--surface)]">Hz</option>
          <option value="iso" className="bg-[var(--surface)]">ISO 226</option>
          <option value="dB" className="bg-[var(--surface)]">Avg dB</option>
          <option value="raw" className="bg-[var(--surface)]">Raw</option>
        </select>

        {normMode === 'Hz' && (
          <input
            type="number"
            min={20}
            max={20000}
            step={50}
            value={normHz}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (Number.isFinite(v) && v >= 20 && v <= 20000) onNormHzChange(v);
            }}
            className="w-16 rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 text-right font-mono text-[11px] text-[var(--text)] tabular-nums outline-none focus:border-[var(--accent)]"
            title="Normalization frequency (Hz)"
          />
        )}
        {normMode !== 'raw' && (
          <div className="flex items-center gap-0.5">
            <input
              type="number"
              min={0}
              max={120}
              step={1}
              value={normDb}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v)) onNormDbChange(v);
              }}
              className="w-14 rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 text-right font-mono text-[11px] text-[var(--text)] tabular-nums outline-none focus:border-[var(--accent)]"
              title={
                normMode === 'iso'
                  ? 'Target perceived loudness level (ISO 226:2003 phons)'
                  : 'Normalization reference level (dB)'
              }
            />
            <span className="text-[11px] text-[var(--text-dim)]">
              {normMode === 'iso' ? 'phon' : 'dB'}
            </span>
          </div>
        )}
      </div>

      {/* Smoothing */}
      <label className="flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1">
        <span className="text-[var(--text-dim)]">Smooth</span>
        <select
          value={smoothing}
          onChange={(e) => onSmoothingChange(Number(e.target.value))}
          className="cursor-pointer bg-transparent font-mono text-[11px] font-medium text-[var(--text)] outline-none"
        >
          {SMOOTHING_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value} className="bg-[var(--surface)]">
              {opt.label}
            </option>
          ))}
        </select>
      </label>

      {/* Y Scale */}
      <label className="flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1">
        <span className="text-[var(--text-dim)]">Scale</span>
        <select
          value={yRange}
          onChange={(e) => onYRangeChange(Number(e.target.value))}
          className="cursor-pointer bg-transparent font-mono text-[11px] font-medium text-[var(--text)] outline-none"
        >
          {Y_RANGE_OPTIONS.map((r) => (
            <option key={r} value={r} className="bg-[var(--surface)]">
              ±{r} dB
            </option>
          ))}
        </select>
      </label>

      <div className="flex-1" />

      {/* Toggle & action buttons */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={onToggleInspect}
          title="Toggle crosshair readout"
          className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium transition-colors ${
            inspect
              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)] hover:text-[var(--text)]'
          }`}
        >
          <Crosshair className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Inspect</span>
        </button>

        <button
          type="button"
          onClick={onToggleLabels}
          title="Toggle curve labels"
          className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium transition-colors ${
            showLabels
              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)] hover:text-[var(--text)]'
          }`}
        >
          <Tag className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Labels</span>
        </button>

        <button
          type="button"
          onClick={onRecolor}
          title="Cycle curve colors"
          className="flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
        >
          <Palette className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={handleShare}
          title={
            hasLocalCurves
              ? 'Copy shareable link (local dropped files are excluded)'
              : 'Copy shareable link'
          }
          className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1 font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              <span className="text-emerald-400">Copied</span>
            </>
          ) : (
            <>
              <Share2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Share</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onExportPng}
          title="Download PNG screenshot"
          className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1 font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
        >
          <Download className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">PNG</span>
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          className="flex cursor-pointer items-center rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
        >
          {theme === 'dark' ? (
            <Sun className="h-3.5 w-3.5" />
          ) : (
            <Moon className="h-3.5 w-3.5" />
          )}
        </button>
      </div>
    </div>
  );
}
