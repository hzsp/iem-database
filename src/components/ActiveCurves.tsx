import {
  AlertTriangle,
  Eye,
  EyeOff,
  Minus,
  Pin,
  Plus,
  Trash2,
} from 'lucide-react';
import { CONFIG } from '../config';
import { formatFreq } from '../lib/dsp';
import type {
  ActiveItem,
  ChannelDisplayMode,
  MeasurementEntry,
} from '../types';

export interface ActiveItemMeta {
  entry?: MeasurementEntry;
  availableChannels: ('L' | 'R' | 'M')[];
  imbalance?: { maxDiffDb: number; avgDiffDb: number; peakFreqHz: number } | null;
}

interface ActiveCurvesProps {
  items: ActiveItem[];
  metaById: Record<string, ActiveItemMeta>;
  baselineId: string | null;
  hoveredItemId: string | null;
  onHoverItem: (itemId: string | null) => void;
  onUpdateItem: (id: string, patch: Partial<ActiveItem>) => void;
  onRemoveItem: (id: string) => void;
  onToggleBaseline: (id: string) => void;
  onClearUnpinned: () => void;
}

export function ActiveCurves({
  items,
  metaById,
  baselineId,
  hoveredItemId,
  onHoverItem,
  onUpdateItem,
  onRemoveItem,
  onToggleBaseline,
  onClearUnpinned,
}: ActiveCurvesProps) {
  return (
    <div className="flex max-h-[360px] flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] lg:h-full lg:max-h-none">
      <div className="flex items-center justify-between border-b border-[var(--border)] px-3 py-2.5">
        <h2 className="text-xs font-semibold tracking-wide text-[var(--text-muted)] uppercase">
          Active Curves ({items.length})
        </h2>
        {items.some((i) => !i.pinned) && (
          <button
            type="button"
            onClick={onClearUnpinned}
            className="cursor-pointer text-[11px] font-medium text-[var(--text-dim)] transition-colors hover:text-[var(--danger)]"
          >
            Clear unpinned
          </button>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2.5">
        {items.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-4 text-center">
            <p className="text-xs text-[var(--text-dim)]">
              No active curves yet. Select models or targets on the left, or drop <code className="font-mono">.txt</code> files onto the page.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {items.map((item) => {
              const meta = metaById[item.id];
              const isBaseline = baselineId === item.id;
              const isHovered = hoveredItemId === item.id;
              const hasImbalance =
                meta?.imbalance &&
                meta.imbalance.maxDiffDb >= CONFIG.maxChannelImbalanceDb;
              const isStereo =
                item.kind === 'measurement' &&
                meta?.availableChannels.includes('L') &&
                meta?.availableChannels.includes('R');

              const channelModes: { mode: ChannelDisplayMode; label: string }[] =
                isStereo
                  ? [
                      { mode: 'avg', label: 'Avg' },
                      { mode: 'L', label: 'L' },
                      { mode: 'R', label: 'R' },
                      { mode: 'LR', label: 'L+R' },
                    ]
                  : [];

              return (
                <div
                  key={item.id}
                  onPointerEnter={() => onHoverItem(item.id)}
                  onPointerLeave={() => onHoverItem(null)}
                  className={`rounded-lg border p-2.5 transition-colors ${
                    isHovered
                      ? 'border-[var(--border-strong)] bg-[var(--surface-hover)]'
                      : 'border-[var(--border)] bg-[var(--surface-2)]'
                  } ${item.hidden ? 'opacity-60' : ''}`}
                >
                  {/* Top row: color swatch, name, quick actions */}
                  <div className="flex items-center gap-2">
                    <label
                      className="relative h-4 w-4 shrink-0 cursor-pointer overflow-hidden rounded-full border border-white/20"
                      style={{ backgroundColor: item.color }}
                      title="Change curve color"
                    >
                      <input
                        type="color"
                        value={item.color}
                        onChange={(e) =>
                          onUpdateItem(item.id, { color: e.target.value })
                        }
                        className="absolute inset-0 cursor-pointer opacity-0"
                      />
                    </label>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-medium text-[var(--text)]">
                          {item.displayName}
                        </span>
                        {item.kind === 'target' && (
                          <span className="rounded bg-[var(--surface)] px-1 py-0.5 font-mono text-[9px] text-[var(--text-dim)] uppercase">
                            Target
                          </span>
                        )}
                        {item.isLocal && (
                          <span className="rounded bg-[var(--accent-soft)] px-1 py-0.5 font-mono text-[9px] text-[var(--accent)] uppercase">
                            Local
                          </span>
                        )}
                        {hasImbalance && meta.imbalance && (
                          <span
                            title={`Channel imbalance: max ${meta.imbalance.maxDiffDb.toFixed(1)} dB around ${formatFreq(meta.imbalance.peakFreqHz)}`}
                            className="inline-flex items-center text-[var(--warning)]"
                          >
                            <AlertTriangle className="h-3.5 w-3.5" />
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => onUpdateItem(item.id, { hidden: !item.hidden })}
                        title={item.hidden ? 'Show curve' : 'Hide curve'}
                        className="cursor-pointer rounded p-1 text-[var(--text-dim)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)]"
                      >
                        {item.hidden ? (
                          <EyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => onUpdateItem(item.id, { pinned: !item.pinned })}
                        title={item.pinned ? 'Unpin curve' : 'Pin curve'}
                        className={`cursor-pointer rounded p-1 transition-colors hover:bg-[var(--surface)] ${
                          item.pinned
                            ? 'text-[var(--accent)]'
                            : 'text-[var(--text-dim)] hover:text-[var(--text)]'
                        }`}
                      >
                        <Pin className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onRemoveItem(item.id)}
                        title="Remove curve"
                        className="cursor-pointer rounded p-1 text-[var(--text-dim)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--danger)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Bottom row: channel selector, variant dropdown, offset, baseline */}
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                    {meta?.entry && meta.entry.variants.length > 1 && (
                      <select
                        value={item.variantId ?? meta.entry.variants[0].id}
                        onChange={(e) =>
                          onUpdateItem(item.id, { variantId: e.target.value })
                        }
                        className="cursor-pointer rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 text-[11px] text-[var(--text)] outline-none focus:border-[var(--accent)]"
                      >
                        {meta.entry.variants.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.label}
                          </option>
                        ))}
                      </select>
                    )}

                    {channelModes.length > 0 && (
                      <div className="flex items-center rounded border border-[var(--border)] bg-[var(--surface)] p-0.5">
                        {channelModes.map((cm) => (
                          <button
                            key={cm.mode}
                            type="button"
                            onClick={() =>
                              onUpdateItem(item.id, { channelMode: cm.mode })
                            }
                            className={`cursor-pointer rounded px-1.5 py-0.5 font-mono text-[10px] transition-colors ${
                              item.channelMode === cm.mode
                                ? 'bg-[var(--accent)] text-white'
                                : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                            }`}
                          >
                            {cm.label}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* dB offset stepper */}
                    <div className="flex items-center rounded border border-[var(--border)] bg-[var(--surface)]">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateItem(item.id, {
                            offsetDb: Math.round((item.offsetDb - 1) * 10) / 10,
                          })
                        }
                        className="cursor-pointer px-1 py-0.5 text-[var(--text-dim)] hover:text-[var(--text)]"
                        title="Shift down 1 dB"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span
                        className="min-w-[34px] text-center font-mono text-[10px] text-[var(--text)] tabular-nums"
                        title="Vertical offset (dB)"
                      >
                        {item.offsetDb > 0 ? `+${item.offsetDb}` : item.offsetDb}dB
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateItem(item.id, {
                            offsetDb: Math.round((item.offsetDb + 1) * 10) / 10,
                          })
                        }
                        className="cursor-pointer px-1 py-0.5 text-[var(--text-dim)] hover:text-[var(--text)]"
                        title="Shift up 1 dB"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onToggleBaseline(item.id)}
                      className={`ml-auto cursor-pointer rounded border px-2 py-0.5 font-medium transition-colors ${
                        isBaseline
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                          : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]'
                      }`}
                      title="Flatten this curve to 0 dB and compare others against it"
                    >
                      {isBaseline ? 'Baseline ✓' : 'Baseline'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
