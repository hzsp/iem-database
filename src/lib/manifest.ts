import type {
  ChannelKey,
  Manifest,
  MeasurementEntry,
  TargetEntry,
} from '../types';

export interface ParsedMeasurementFilename {
  brand: string;
  model: string;
  variant: string;
  channel: ChannelKey;
  rawFile: string;
}

/**
 * Parses measurement filenames using the convention:
 *   "Brand - Model L.txt"
 *   "Brand - Model R.txt"
 *   "Brand - Model (Foam) L.txt" / "Brand - Model [Wide Bore] R.txt"
 *   "Model L.txt" (falls back to brand "Unbranded")
 *   "Model.txt" (single-channel "M")
 */
export function parseMeasurementFilename(
  filename: string,
): ParsedMeasurementFilename | null {
  if (!filename.toLowerCase().endsWith('.txt')) return null;

  let base = filename.slice(0, -4).trim();
  if (!base) return null;

  let channel: ChannelKey = 'M';
  const chMatch = base.match(/[\s_-]+([lLrR])(?:[1-9]\d*)?$/);
  if (chMatch && chMatch.index !== undefined) {
    channel = chMatch[1].toUpperCase() as ChannelKey;
    base = base.slice(0, chMatch.index).trim();
  }

  let variant = 'Default';
  const varMatch = base.match(/\s*(?:\(([^)]+)\)|\[([^\]]+)\])$/);
  if (varMatch && varMatch.index !== undefined) {
    const candidate = (varMatch[1] ?? varMatch[2] ?? '').trim();
    if (candidate) {
      variant = candidate;
      base = base.slice(0, varMatch.index).trim();
    }
  }

  let brand = 'Unbranded';
  let model = base;
  const sepIdx = base.indexOf(' - ');
  if (sepIdx > 0) {
    brand = base.slice(0, sepIdx).trim();
    model = base.slice(sepIdx + 3).trim();
  }

  if (!model) {
    model = brand;
    brand = 'Unbranded';
  }

  return { brand, model, variant, channel, rawFile: filename };
}

export function buildMeasurementEntries(
  filenames: string[],
  isLocal = false,
): MeasurementEntry[] {
  const byModel = new Map<string, MeasurementEntry>();

  for (const filename of filenames) {
    const parsed = parseMeasurementFilename(filename);
    if (!parsed) continue;

    const modelKey =
      parsed.brand === 'Unbranded'
        ? parsed.model
        : `${parsed.brand} - ${parsed.model}`;

    let entry = byModel.get(modelKey);
    if (!entry) {
      entry = {
        id: isLocal ? `local:${modelKey}` : modelKey,
        brand: parsed.brand,
        model: parsed.model,
        displayName:
          parsed.brand === 'Unbranded'
            ? parsed.model
            : `${parsed.brand} ${parsed.model}`,
        variants: [],
        isLocal,
      };
      byModel.set(modelKey, entry);
    }

    let variantObj = entry.variants.find((v) => v.label === parsed.variant);
    if (!variantObj) {
      variantObj = {
        id: parsed.variant,
        label: parsed.variant,
        files: {},
      };
      entry.variants.push(variantObj);
    }

    variantObj.files[parsed.channel] = parsed.rawFile;
  }

  const collator = new Intl.Collator(undefined, {
    numeric: true,
    sensitivity: 'base',
  });

  const entries = Array.from(byModel.values());
  for (const entry of entries) {
    entry.variants.sort((a, b) => {
      if (a.label === 'Default') return -1;
      if (b.label === 'Default') return 1;
      return collator.compare(a.label, b.label);
    });
  }

  entries.sort((a, b) => {
    const brandCmp = collator.compare(a.brand, b.brand);
    if (brandCmp !== 0) return brandCmp;
    return collator.compare(a.model, b.model);
  });

  return entries;
}

export function buildTargetEntries(
  filenames: string[],
  isLocal = false,
): TargetEntry[] {
  const collator = new Intl.Collator(undefined, {
    numeric: true,
    sensitivity: 'base',
  });

  return filenames
    .filter((f) => f.toLowerCase().endsWith('.txt'))
    .map((file) => {
      const name = file
        .slice(0, -4)
        .replace(/\s+Target$/i, '')
        .trim();
      return {
        id: isLocal ? `local-target:${name}` : name,
        name: name || file.slice(0, -4),
        file,
        isLocal,
      };
    })
    .sort((a, b) => collator.compare(a.name, b.name));
}

export function buildManifest(
  measurementFiles: string[],
  targetFiles: string[],
): Manifest {
  return {
    generatedAt: new Date().toISOString(),
    measurements: buildMeasurementEntries(measurementFiles, false),
    targets: buildTargetEntries(targetFiles, false),
  };
}
