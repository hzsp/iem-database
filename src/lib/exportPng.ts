import { CONFIG } from '../config';
import type { RenderCurve } from '../types';

export async function exportGraphToPng(opts: {
  svgElement: SVGSVGElement;
  curves: RenderCurve[];
  theme: 'dark' | 'light';
  title: string;
  subtitle: string;
}): Promise<void> {
  const { svgElement, curves, theme, title, subtitle } = opts;
  const rect = svgElement.getBoundingClientRect();
  const width = Math.max(800, Math.round(rect.width));
  const graphHeight = Math.max(360, Math.round(rect.height));

  // Add footer height for legend + coupler resonance warning
  const visibleCurves = curves.filter((c) => !c.isSecondaryChannel);
  const cols = Math.max(1, Math.min(4, Math.floor((width - 48) / 220)));
  const rows = Math.ceil(visibleCurves.length / cols);
  const footerHeight = (visibleCurves.length > 0 ? 52 + rows * 22 : 44) + 20;
  const totalHeight = graphHeight + footerHeight;

  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = totalHeight * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.scale(scale, scale);

  const bg = theme === 'dark' ? '#12151c' : '#fffdf5';
  const text = theme === 'dark' ? '#e8ecf4' : '#1c1917';
  const muted = theme === 'dark' ? '#939db2' : '#57534e';
  const border = theme === 'dark' ? '#252b38' : '#d6c7b2';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, totalHeight);

  // Clone SVG and inline resolved CSS variables so standalone serialization looks identical
  const clone = svgElement.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(graphHeight));
  clone.setAttribute('viewBox', `0 0 ${rect.width} ${rect.height}`);

  // Remove interactive overlay crosshair before rasterizing
  clone.querySelectorAll('[data-export-ignore="true"]').forEach((el) => el.remove());

  const serializer = new XMLSerializer();
  const svgString = serializer.serializeToString(clone);
  const svgBlob = new Blob([svgString], {
    type: 'image/svg+xml;charset=utf-8',
  });
  const blobUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = blobUrl;
    });

    ctx.drawImage(img, 0, 0, width, graphHeight);

    // Footer divider
    ctx.strokeStyle = border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(20, graphHeight + 4);
    ctx.lineTo(width - 20, graphHeight + 4);
    ctx.stroke();

    // Title & subtitle
    ctx.font = '600 12px Inter, system-ui, sans-serif';
    ctx.fillStyle = text;
    ctx.textAlign = 'left';
    ctx.fillText(title, 24, graphHeight + 24);

    ctx.font = '400 11px "JetBrains Mono", monospace';
    ctx.fillStyle = muted;
    ctx.textAlign = 'right';
    ctx.fillText(subtitle, width - 24, graphHeight + 24);

    // Legend swatches
    const colWidth = (width - 48) / cols;
    visibleCurves.forEach((curve, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = 24 + col * colWidth;
      const y = graphHeight + 44 + row * 22;

      ctx.strokeStyle = curve.color;
      ctx.lineWidth = 3;
      ctx.setLineDash(curve.dashed ? [6, 4] : []);
      ctx.beginPath();
      ctx.moveTo(x, y - 4);
      ctx.lineTo(x + 18, y - 4);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.font = '600 11.5px Inter, system-ui, sans-serif';
      ctx.fillStyle = text;
      ctx.textAlign = 'left';
      const maxLabelChars = Math.floor((colWidth - 32) / 6.8);
      const label =
        curve.label.length > maxLabelChars
          ? `${curve.label.slice(0, Math.max(4, maxLabelChars - 1))}…`
          : curve.label;
      ctx.fillText(label, x + 26, y);
    });

    // Coupler warning line
    ctx.font = '400 10.5px Inter, system-ui, sans-serif';
    ctx.fillStyle = theme === 'dark' ? '#fbbf24' : '#92400e';
    ctx.textAlign = 'left';
    ctx.fillText(`⚠ ${CONFIG.couplerWarning}`, 24, totalHeight - 10);

    const pngUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = pngUrl;
    const safeName =
      visibleCurves
        .slice(0, 2)
        .map((c) => c.label.replace(/[^a-z0-9]+/gi, '_'))
        .join('_vs_') || 'iem_graph';
    a.download = `${safeName}.png`;
    a.click();
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}
