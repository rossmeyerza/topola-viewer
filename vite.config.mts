import {defineConfig, loadEnv, Plugin} from 'vite';
import {existsSync, readFileSync, statSync} from 'fs';
import {resolve} from 'path';
import type {IncomingMessage, ServerResponse} from 'http';
import react from '@vitejs/plugin-react';
import {execSync} from 'child_process';

let gitSha = '';
let gitTime = '';
try {
  gitSha = execSync('git rev-parse --short HEAD').toString().trim();
  gitTime = execSync('git log -1 --format=%ci').toString().trim();
} catch (e) {
  console.error('Failed to get git info', e);
}

const SAFE_MAP_FILE_RE = /^[a-zA-Z0-9_-]+\.svg$/;
const SAFE_EXPORT_FILE_RE = /^[a-zA-Z0-9._-]+\.(svg|pdf|html|ged)$/;

const MIME_BY_EXT: Readonly<Record<string, string>> = {
  svg: 'image/svg+xml; charset=utf-8',
  pdf: 'application/pdf',
  html: 'text/html; charset=utf-8',
  ged: 'text/plain; charset=utf-8',
};

interface LocalPaths {
  gedcom?: string;
  chronicle?: string;
  mapsDir?: string;
  exportsDir?: string;
  defaultIndi?: string;
  title?: string;
}

function readExportAllowlist(chroniclePath: string | undefined): Set<string> {
  const allow = new Set<string>();
  if (!chroniclePath || !existsSync(chroniclePath)) {
    return allow;
  }
  try {
    const data = JSON.parse(readFileSync(chroniclePath, 'utf-8')) as {
      exports?: Array<{filename?: string}>;
    };
    for (const item of data.exports || []) {
      if (item.filename && SAFE_EXPORT_FILE_RE.test(item.filename)) {
        allow.add(item.filename);
      }
    }
  } catch {
    // Ignore malformed chronicle JSON.
  }
  return allow;
}

function createLocalDataPlugin(paths: LocalPaths): Plugin {
  const gedPath = paths.gedcom ? resolve(paths.gedcom) : undefined;
  const chronPath = paths.chronicle ? resolve(paths.chronicle) : undefined;
  const mapsPath = paths.mapsDir ? resolve(paths.mapsDir) : undefined;
  const exportsPath = paths.exportsDir ? resolve(paths.exportsDir) : undefined;
  const hasGed = Boolean(gedPath && existsSync(gedPath));
  const hasChron = Boolean(chronPath && existsSync(chronPath));

  const attachMiddleware = (middlewares: {
    use: (
      handler: (
        req: IncomingMessage,
        res: ServerResponse,
        next: () => void,
      ) => void,
    ) => void;
  }) => {
    if (!hasGed && !hasChron) {
      return;
    }
    middlewares.use((req, res, next) => {
      const urlPath = (req.url || '').split('?', 1)[0];

      if (urlPath === '/__local__/tree.ged' && hasGed && gedPath) {
        try {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(readFileSync(gedPath));
        } catch (err) {
          res.statusCode = 500;
          res.end(String(err));
        }
        return;
      }

      if (urlPath === '/__local__/meta.json' && hasGed && gedPath) {
        try {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(
            JSON.stringify({
              available: true,
              chronicleAvailable: hasChron,
              mtimeMs: statSync(gedPath).mtimeMs,
              defaultIndi: paths.defaultIndi || undefined,
              title: paths.title || undefined,
            }),
          );
        } catch (err) {
          res.statusCode = 500;
          res.end(String(err));
        }
        return;
      }

      if (urlPath === '/__local__/chronicle.json' && hasChron && chronPath) {
        try {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(readFileSync(chronPath));
        } catch (err) {
          res.statusCode = 500;
          res.end(String(err));
        }
        return;
      }

      if (urlPath.startsWith('/__local__/maps/') && mapsPath) {
        const filename = decodeURIComponent(
          urlPath.slice('/__local__/maps/'.length),
        );
        if (!SAFE_MAP_FILE_RE.test(filename)) {
          res.statusCode = 400;
          res.end('Invalid map filename');
          return;
        }
        const target = resolve(mapsPath, filename);
        if (!target.startsWith(mapsPath + '/') || !existsSync(target)) {
          res.statusCode = 404;
          res.end('Map not found');
          return;
        }
        res.statusCode = 200;
        res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.end(readFileSync(target));
        return;
      }

      if (urlPath.startsWith('/__local__/exports/') && exportsPath) {
        const filename = decodeURIComponent(
          urlPath.slice('/__local__/exports/'.length),
        );
        const allowlist = readExportAllowlist(chronPath);
        if (
          !SAFE_EXPORT_FILE_RE.test(filename) ||
          filename.includes('..') ||
          !allowlist.has(filename)
        ) {
          res.statusCode = 404;
          res.end('Export not found');
          return;
        }
        const target = resolve(exportsPath, filename);
        if (!target.startsWith(exportsPath + '/') || !existsSync(target)) {
          res.statusCode = 404;
          res.end('Export not found');
          return;
        }
        const ext = filename.split('.').pop()?.toLowerCase() || '';
        res.statusCode = 200;
        res.setHeader(
          'Content-Type',
          MIME_BY_EXT[ext] || 'application/octet-stream',
        );
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${filename}"`,
        );
        res.setHeader('Cache-Control', 'no-store');
        res.end(readFileSync(target));
        return;
      }

      next();
    });
  };

  return {
    name: 'local-data-plugin',
    configureServer(server) {
      if (!hasGed && !hasChron) {
        return;
      }
      attachMiddleware(server.middlewares);
      if (hasGed && gedPath) {
        server.watcher.add(gedPath);
      }
      if (hasChron && chronPath) {
        server.watcher.add(chronPath);
      }
      server.watcher.on('change', (changedPath) => {
        const resolved = resolve(changedPath);
        if (hasGed && gedPath && resolved === gedPath) {
          server.ws.send({
            type: 'custom',
            event: 'local-gedcom:changed',
            data: {mtimeMs: Date.now()},
          });
        }
        if (hasChron && chronPath && resolved === chronPath) {
          server.ws.send({
            type: 'custom',
            event: 'local-chronicle:changed',
            data: {mtimeMs: Date.now()},
          });
        }
      });
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}

export default defineConfig(({mode}) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const localGedcomPath = env.VITE_LOCAL_GEDCOM?.trim() || undefined;
  const localChroniclePath = env.VITE_LOCAL_CHRONICLE?.trim() || undefined;
  const localTreeAvailable = Boolean(
    localGedcomPath && existsSync(resolve(localGedcomPath)),
  );
  const localChronicleAvailable = Boolean(
    localChroniclePath && existsSync(resolve(localChroniclePath)),
  );
  const disableAnalytics =
    (process.env.VITE_GOOGLE_ANALYTICS ?? env.VITE_GOOGLE_ANALYTICS)?.trim() ===
    'false';

  return {
    base: '',
    define: {
      'import.meta.env.VITE_GIT_SHA': JSON.stringify(gitSha),
      'import.meta.env.VITE_GIT_TIME': JSON.stringify(gitTime),
      'import.meta.env.VITE_LOCAL_TREE_AVAILABLE': JSON.stringify(
        localTreeAvailable ? 'true' : 'false',
      ),
      'import.meta.env.VITE_LOCAL_CHRONICLE_AVAILABLE': JSON.stringify(
        localChronicleAvailable ? 'true' : 'false',
      ),
    },
    plugins: [
      react(),
      createLocalDataPlugin({
        gedcom: localGedcomPath,
        chronicle: localChroniclePath,
        mapsDir: env.VITE_LOCAL_MAPS_DIR?.trim() || undefined,
        exportsDir: env.VITE_LOCAL_EXPORTS_DIR?.trim() || undefined,
        defaultIndi: env.VITE_LOCAL_DEFAULT_INDI?.trim(),
        title: env.VITE_LOCAL_TITLE?.trim(),
      }),
      {
        name: 'strip-fontsource-woff',
        enforce: 'pre' as const,
        transform(code: string, id: string) {
          const cleanId = id.split('?', 1)[0].replace(/\\/g, '/');
          if (!cleanId.includes('/@fontsource/') || !cleanId.endsWith('.css')) {
            return null;
          }
          const stripped = code.replace(
            /,\s*url\([^)]+\.woff\)\s*format\(['"]woff['"]\)/g,
            '',
          );
          return stripped === code ? null : {code: stripped, map: null};
        },
      },
      {
        name: 'transform-index-plugin',
        transformIndexHtml(html: string) {
          if (disableAnalytics) {
            return html.replace(
              /<!-- GOOGLE_ANALYTICS_START -->[\s\S]*?<!-- GOOGLE_ANALYTICS_END -->/,
              '',
            );
          }
        },
      },
    ],
    build: {
      assetsInlineLimit(filePath: string) {
        if (/\.(woff2?|ttf)$/i.test(filePath)) {
          return false;
        }
        return undefined;
      },
    },
    resolve: {
      tsconfigPaths: true,
      alias: [
        {
          find: /\.?\.\/util\/analytics/,
          replacement: disableAnalytics
            ? resolve(import.meta.dirname, 'src/util/analytics_noop.ts')
            : resolve(import.meta.dirname, 'src/util/analytics.ts'),
        },
      ],
    },
    server: {
      open: false,
      port: 3000,
    },
  };
});
