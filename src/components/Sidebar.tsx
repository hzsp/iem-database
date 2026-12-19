import { useMemo, useRef, useState } from 'react';
import { Check, Search, Target, Upload, X } from 'lucide-react';
import type { MeasurementEntry, TargetEntry } from '../types';

interface SidebarProps {
  measurements: MeasurementEntry[];
  targets: TargetEntry[];
  activeMeasurementIds: Set<string>;
  activeTargetIds: Set<string>;
  onSelectMeasurement: (entry: MeasurementEntry, multi: boolean) => void;
  onSelectTarget: (target: TargetEntry) => void;
  onFilesSelected: (files: FileList | File[]) => void;
}

export function Sidebar({
  measurements,
  targets,
  activeMeasurementIds,
  activeTargetIds,
  onSelectMeasurement,
  onSelectTarget,
  onFilesSelected,
}: SidebarProps) {
  const [tab, setTab] = useState<'models' | 'targets'>('models');
  const [query, setQuery] = useState('');
  const [selectedBrand, setSelectedBrand] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const brands = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of measurements) {
      counts.set(m.brand, (counts.get(m.brand) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [measurements]);

  const filteredMeasurements = useMemo(() => {
    const q = query.trim().toLowerCase();
    return measurements.filter((m) => {
      if (!q && selectedBrand && m.brand !== selectedBrand) return false;
      if (!q) return true;
      return (
        m.displayName.toLowerCase().includes(q) ||
        m.brand.toLowerCase().includes(q) ||
        m.model.toLowerCase().includes(q)
      );
    });
  }, [measurements, query, selectedBrand]);

  const filteredTargets = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return targets;
    return targets.filter((t) => t.name.toLowerCase().includes(q));
  }, [targets, query]);

  return (
    <div className="flex h-[420px] w-full flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] lg:h-full">
      {/* Header tabs */}
      <div className="flex items-center justify-between border-b border-[var(--border)] px-3 py-2">
        <div className="flex items-center gap-1 rounded-lg bg-[var(--surface-2)] p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setTab('models')}
            className={`cursor-pointer rounded-md px-3 py-1 font-medium transition-colors ${
              tab === 'models'
                ? 'bg-[var(--surface)] text-[var(--text)] shadow-xs'
                : 'text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            Models ({measurements.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('targets')}
            className={`flex cursor-pointer items-center gap-1 rounded-md px-3 py-1 font-medium transition-colors ${
              tab === 'targets'
                ? 'bg-[var(--surface)] text-[var(--text)] shadow-xs'
                : 'text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            <Target className="h-3 w-3" />
            Targets ({targets.length})
          </button>
        </div>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1 text-xs font-medium text-[var(--text)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
          title="Load local .txt measurement files for instant comparison"
        >
          <Upload className="h-3.5 w-3.5" />
          Load .txt
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".txt,text/plain"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              onFilesSelected(e.target.files);
              e.target.value = '';
            }
          }}
        />
      </div>

      {/* Search bar */}
      <div className="border-b border-[var(--border)] px-3 py-2">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-dim)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tab === 'models' ? 'Search brands or models…' : 'Search targets…'}
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] py-1.5 pr-7 pl-8 text-xs text-[var(--text)] placeholder-[var(--text-dim)] outline-none focus:border-[var(--accent)]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer text-[var(--text-dim)] hover:text-[var(--text)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Content */}
      {tab === 'models' ? (
        <div className="grid min-h-0 flex-1 grid-cols-[128px_1fr] divide-x divide-[var(--border)] sm:grid-cols-[150px_1fr]">
          {/* Brands column */}
          <div className="overflow-y-auto p-1.5">
            <button
              type="button"
              onClick={() => setSelectedBrand(null)}
              className={`mb-0.5 flex w-full cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-left text-xs transition-colors ${
                selectedBrand === null
                  ? 'bg-[var(--accent-soft)] font-medium text-[var(--accent)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]'
              }`}
            >
              <span className="truncate">All</span>
              <span className="font-mono text-[10px] opacity-75">
                {measurements.length}
              </span>
            </button>
            {brands.map(([brand, count]) => (
              <button
                key={brand}
                type="button"
                onClick={() =>
                  setSelectedBrand((prev) => (prev === brand ? null : brand))
                }
                className={`mb-0.5 flex w-full cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-left text-xs transition-colors ${
                  selectedBrand === brand
                    ? 'bg-[var(--accent-soft)] font-medium text-[var(--accent)]'
                    : 'text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]'
                }`}
              >
                <span className="truncate">{brand}</span>
                <span className="font-mono text-[10px] opacity-75">{count}</span>
              </button>
            ))}
          </div>

          {/* Models column */}
          <div className="overflow-y-auto p-1.5">
            {filteredMeasurements.length === 0 ? (
              <p className="px-2 py-6 text-center text-xs text-[var(--text-dim)]">
                No matching models
              </p>
            ) : (
              filteredMeasurements.map((entry) => {
                const isActive = activeMeasurementIds.has(entry.id);
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={(e) =>
                      onSelectMeasurement(entry, e.metaKey || e.ctrlKey || e.shiftKey)
                    }
                    className={`mb-0.5 flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors ${
                      isActive
                        ? 'bg-[var(--accent-soft)] font-medium text-[var(--accent)]'
                        : 'text-[var(--text)] hover:bg-[var(--surface-hover)]'
                    }`}
                  >
                    <span className="min-w-0 flex-1 truncate">
                      {query || selectedBrand === null
                        ? entry.displayName
                        : entry.model}
                    </span>
                    <span className="flex shrink-0 items-center gap-1">
                      {entry.isLocal && (
                        <span className="rounded bg-[var(--surface-2)] px-1 py-0.5 font-mono text-[9px] text-[var(--text-muted)]">
                          LOCAL
                        </span>
                      )}
                      {entry.variants.length > 1 && (
                        <span className="font-mono text-[10px] text-[var(--text-dim)]">
                          {entry.variants.length}v
                        </span>
                      )}
                      {isActive && <Check className="h-3.5 w-3.5 shrink-0" />}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {filteredTargets.length === 0 ? (
            <p className="px-2 py-6 text-center text-xs text-[var(--text-dim)]">
              No targets found in <code className="font-mono">public/targets/</code>
            </p>
          ) : (
            <div className="space-y-0.5">
              {filteredTargets.map((target) => {
                const isActive = activeTargetIds.has(target.id);
                return (
                  <button
                    key={target.id}
                    type="button"
                    onClick={() => onSelectTarget(target)}
                    className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-xs transition-colors ${
                      isActive
                        ? 'bg-[var(--accent-soft)] font-medium text-[var(--accent)]'
                        : 'text-[var(--text)] hover:bg-[var(--surface-hover)]'
                    }`}
                  >
                    <span className="truncate">{target.name}</span>
                    {isActive && <Check className="h-3.5 w-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Subtle footer tip */}
      <div className="border-t border-[var(--border)] bg-[var(--surface-2)]/60 px-3 py-1.5 text-[11px] text-[var(--text-dim)]">
        Click to toggle curves · Drag &amp; drop <code className="font-mono">.txt</code> files anywhere to preview locally
      </div>
    </div>
  );
}
