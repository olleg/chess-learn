import { defineConfig } from 'vite';
import { createHash } from 'crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'fs';
import { join, relative, resolve } from 'path';

// Writes dist/sw.js from src/shared/sw.js once the build is complete,
// with the list of every emitted file to precache and a cache name derived
// from their contents — so any change to the build installs a fresh cache and
// the old one is deleted. Hand-rolled to avoid a PWA plugin dependency.
function serviceWorker() {
  let outDir;
  return {
    name: 'service-worker',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const files = [];
      const walk = (dir) => {
        for (const name of readdirSync(dir)) {
          const p = join(dir, name);
          if (statSync(p).isDirectory()) walk(p);
          else if (name !== 'sw.js' && !name.endsWith('.svg')) files.push(relative(outDir, p).split('\\').join('/'));
        }
      };
      walk(outDir);
      files.sort();
      const hash = createHash('sha256');
      for (const f of files) hash.update(f).update(readFileSync(join(outDir, f)));
      const precache = ['./', ...files];
      const source = readFileSync(resolve(import.meta.dirname, 'src/shared/sw.js'), 'utf8')
        .replace('__CACHE__', `chess-trainer-${hash.digest('hex').slice(0, 12)}`)
        .replace('__PRECACHE__', JSON.stringify(precache, null, 2));
      writeFileSync(join(outDir, 'sw.js'), source);
    },
  };
}

export default defineConfig({
  base: process.env.VITE_BASE || '/',
  plugins: [serviceWorker()],
  build: {
    rollupOptions: {
      // Six pages: home, the two trainers, the coach's quiz, the diary, and stats.
      input: {
        home: resolve(import.meta.dirname, 'index.html'),
        stats: resolve(import.meta.dirname, 'stats.html'),
        openings: resolve(import.meta.dirname, 'openings.html'),
        threatScan: resolve(import.meta.dirname, 'threat-scan.html'),
        quiz: resolve(import.meta.dirname, 'quiz.html'),
        diary: resolve(import.meta.dirname, 'diary.html'),
      },
    },
  },
});
