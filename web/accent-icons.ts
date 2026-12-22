import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { ACCENTS, accentIcon, accentManifest, DEFAULT_ACCENT } from './src/lib/accents.ts';

/**
 * One icon and one web manifest per accent besides the default: public/icon.svg repainted, and
 * the app manifest pointing at it. Served in dev and emitted in the build.
 */
export function accentIcons(manifest: object): Plugin {
  let publicDir = '';

  const files = () => {
    const icon = readFileSync(join(publicDir, 'icon.svg'), 'utf8');
    const base = ACCENTS.find((accent) => accent.id === DEFAULT_ACCENT)!.color;
    if (!icon.includes(base)) throw new Error(`public/icon.svg no longer contains ${base}`);

    return ACCENTS.filter((accent) => accent.id !== DEFAULT_ACCENT).flatMap(({ id, color }) => {
      const src = accentIcon(id).slice(1);
      const svg = { src, sizes: 'any', type: 'image/svg+xml' };
      return [
        { fileName: src, type: 'image/svg+xml', source: icon.replaceAll(base, color) },
        {
          fileName: accentManifest(id).slice(1),
          type: 'application/manifest+json',
          source: JSON.stringify({
            ...manifest,
            start_url: '/',
            scope: '/',
            icons: [
              { ...svg, purpose: 'any' },
              { ...svg, purpose: 'maskable' },
            ],
          }),
        },
      ];
    });
  };

  return {
    name: 'accent-icons',
    configResolved(config) {
      publicDir = config.publicDir;
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const path = request.url?.split('?')[0];
        const file = files().find(({ fileName }) => path === `/${fileName}`);
        if (!file) return next();
        response.setHeader('Content-Type', file.type);
        response.end(file.source);
      });
    },
    generateBundle() {
      for (const { fileName, source } of files()) this.emitFile({ type: 'asset', fileName, source });
    },
  };
}
