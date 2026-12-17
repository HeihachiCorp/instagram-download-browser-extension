// Bundles tests/**/*.test.ts with esbuild into .test-out/ and runs them with node:test.
import { spawnSync } from 'node:child_process';
import { readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import * as esbuild from 'esbuild';

const OUT = '.test-out';

async function findTests(dir) {
   const found = [];
   for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) found.push(...(await findTests(full)));
      else if (entry.name.endsWith('.test.ts')) found.push(full);
   }
   return found;
}

await rm(OUT, { recursive: true, force: true });
const tests = await findTests('tests').catch(() => []);
if (tests.length === 0) {
   console.log('no tests found');
   process.exit(0);
}

await esbuild.build({
   entryPoints: tests,
   outdir: OUT,
   outbase: 'tests',
   bundle: true,
   platform: 'node',
   format: 'esm',
   outExtension: { '.js': '.mjs' },
   banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
   logLevel: 'warning',
});

const files = tests.map((t) => path.join(OUT, path.relative('tests', t).replace(/\.ts$/, '.mjs')));
const result = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' });
process.exit(result.status ?? 1);
