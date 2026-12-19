// Vite: the dev server (npm run dev) and the build (npm run build → dist/). AAA-ROADMAP.md Phase 2.
// The Python servers (serve.py, .claude/devserver.py) still work on the same files until Vite is proven:
// index.html keeps an import map for them, which Vite drops (it resolves 'three' itself).
import { defineConfig } from 'vite';
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { execFile, execFileSync } from 'node:child_process';

const root = import.meta.dirname;

// The sculpt modules (handmesh, headmesh, sdfmesh, sculptpack) import three by its file path, because they
// also run in a worker, and workers have no import map. Under Vite that path is the same 'three' as
// everywhere else, so the page never holds two copies of three.js.
const THREE_BY_PATH = /^(?:\.\.?\/)+(?:node_modules|vendor)\/three\/build\/three\.module\.js$/;

/** The import map is for the Python servers only. */
function dropImportMap() {
  return {
    name: 'rooftop:drop-import-map',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => html.replace(/<script type="importmap">[\s\S]*?<\/script>\s*/, ''),
    },
  };
}

/** POST /__shot?name=x with PNG bytes → .claude/shots/x.png: the screenshot hook (?bench=shots, tests). */
function shotEndpoint() {
  return {
    name: 'rooftop:shot-endpoint',
    configureServer(server) {
      server.middlewares.use('/__shot', (req, res) => {
        if (req.method !== 'POST') { res.statusCode = 404; res.end(); return; }
        const q = new URL(req.originalUrl ?? req.url, 'http://local').searchParams;
        const name = (q.get('name') ?? 'shot').replace(/[^A-Za-z0-9_-]/g, '') || 'shot';
        const parts = [];
        req.on('data', (c) => parts.push(c));
        req.on('end', () => {
          const dir = join(root, '.claude', 'shots');
          mkdirSync(dir, { recursive: true });
          writeFileSync(join(dir, `${name}.png`), Buffer.concat(parts));
          res.end('ok');
        });
      });
    },
  };
}

/**
 * The baked sculpts (tools/bake-sculpts.mjs) are made fresh before the dev server and the build start, and
 * again while the dev server runs whenever a sculptor's source changes (then the page reloads). The tool
 * does nothing when its sources haven't changed. It runs in its own process: its imports stay out of Vite.
 */
// The bakes (tools/bake-*.mjs): run before the dev server and the build (each skips itself when its sources
// haven't changed), and again in the dev server when a source changes, then reload the page.
const BAKES = [
  { name: 'sculpts', tool: 'bake-sculpts.mjs', sources: /[\\/]src[\\/](handmesh|headmesh|sdfmesh|utils|sculptpack|quality)\.js$/ },
  { name: 'textures', tool: 'bake-textures.mjs', sources: /[\\/]src[\\/](textures|utils|quality|data[\\/]palette)\.js$/ },
];
function bakes() {
  const tool = (b) => join(root, 'tools', b.tool);
  return {
    name: 'rooftop:bakes',
    buildStart() { for (const b of BAKES) execFileSync(process.execPath, [tool(b)], { stdio: 'inherit' }); },
    configureServer(server) {
      const running = new Set();
      server.watcher.on('change', (file) => {
        for (const b of BAKES) {
          if (!b.sources.test(file) || running.has(b.name)) continue;
          running.add(b.name);
          server.config.logger.info(`${b.name}: a source changed, baking...`);
          execFile(process.execPath, [tool(b)], { maxBuffer: 16 << 20 }, (err, out) => {
            running.delete(b.name);
            if (err) { server.config.logger.error(`bake-${b.name} failed: ${err.message}`); return; }
            server.config.logger.info(out.trim());
            server.ws.send({ type: 'full-reload' });
          });
        }
      });
    },
  };
}

/**
 * Files fetched at run time by path go into the build as they are: the models (assets/_download stays out)
 * the baked sculpts, and the Basis transcoder the KTX2 loader fetches (src/assets/manager.js BASIS_PATH).
 */
function copyGameAssets() {
  return {
    name: 'rooftop:copy-game-assets',
    apply: 'build',
    closeBundle() {
      for (const d of ['models', 'baked']) cpSync(join(root, 'assets', d), join(root, 'dist', 'assets', d), { recursive: true });
      const basis = join(root, 'node_modules', 'three', 'examples', 'jsm', 'libs', 'basis');
      mkdirSync(join(root, 'dist', 'app', 'basis'), { recursive: true });
      for (const f of ['basis_transcoder.js', 'basis_transcoder.wasm']) cpSync(join(basis, f), join(root, 'dist', 'app', 'basis', f));
    },
  };
}

export default defineConfig({
  base: './', // the build runs from any folder or sub-path
  resolve: { alias: [{ find: THREE_BY_PATH, replacement: 'three' }] },
  server: { host: '127.0.0.1', port: 8170 },
  preview: { host: '127.0.0.1', port: 8171 },
  worker: { format: 'es' },
  build: {
    outDir: 'dist',
    assetsDir: 'app', // code and its files; 'assets/' is the game's own folder
    target: 'es2022',
    sourcemap: true,
    chunkSizeWarningLimit: 1200, // kB: three.js alone is about 700
    rolldownOptions: { input: { main: resolve(root, 'index.html') } },
  },
  plugins: [dropImportMap(), shotEndpoint(), bakes(), copyGameAssets()],
});
