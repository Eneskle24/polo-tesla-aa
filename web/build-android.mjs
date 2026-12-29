import { copyFile, cp, mkdir } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const androidAssets = join(root, 'android/app/src/main/assets');
const targetWeb = join(androidAssets, 'web');
await mkdir(targetWeb, { recursive: true });
await build({
  absWorkingDir: root,
  entryPoints: ['web/app.js'],
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'es2020',
  outfile: join(targetWeb, 'bundle.js')
});
await Promise.all([
  ...['index.html', 'style.css'].map((file) => copyFile(join(root, 'web', file), join(targetWeb, file))),
  cp(join(root, 'assets'), join(androidAssets, 'assets'), {
    recursive: true,
    filter: (file) => basename(file) !== '.gitkeep'
  })
]);
