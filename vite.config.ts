import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { buildManifest } from './src/lib/manifest';

function listTxtFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isFile() && d.name.toLowerCase().endsWith('.txt'))
    .map((d) => d.name)
    .sort();
}

function measurementManifestPlugin(): Plugin {
  const measurementsDir = path.resolve(process.cwd(), 'public/measurements');
  const targetsDir = path.resolve(process.cwd(), 'public/targets');

  const createManifestJson = () => {
    const manifest = buildManifest(
      listTxtFiles(measurementsDir),
      listTxtFiles(targetsDir),
    );
    return JSON.stringify(manifest, null, 2);
  };

  return {
    name: 'iem-measurement-manifest',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const urlPath = req.url?.split('?')[0];
        if (urlPath === '/manifest.json' || urlPath?.endsWith('/manifest.json')) {
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-store');
          res.end(createManifestJson());
          return;
        }
        next();
      });

      const handleChange = (file: string) => {
        if (
          file.startsWith(measurementsDir) ||
          file.startsWith(targetsDir)
        ) {
          server.ws.send({ type: 'full-reload' });
        }
      };

      server.watcher.add([measurementsDir, targetsDir]);
      server.watcher.on('add', handleChange);
      server.watcher.on('unlink', handleChange);
      server.watcher.on('change', handleChange);
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'manifest.json',
        source: createManifestJson(),
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), measurementManifestPlugin()],
});
