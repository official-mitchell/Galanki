import { build, context } from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';

await rm('dist', { recursive: true, force: true });
await mkdir('dist/demo', { recursive: true });
await cp('demo/index.html', 'dist/demo/index.html');
const common = { bundle: true, format: 'esm', target: 'es2020', legalComments: 'inline', logLevel: 'info' };
// Library: three stays external, so the host app supplies one copy.
await build({ ...common, entryPoints: ['src/index.js'], external: ['three'], outfile: 'dist/source-to-recall.js' });
const demo = { ...common, entryPoints: ['demo/demo.js'], minify: true, outfile: 'dist/demo/demo.js' };
await build(demo);
// One self-contained file that opens straight from disk.
const html = await readFile('demo/index.html', 'utf8');
const code = (await readFile('dist/demo/demo.js', 'utf8')).replace(/<\/script/gi, '<\\/script');
await writeFile('dist/source-to-recall-demo.html',
  html.replace('<script type="module" src="./demo.js"></script>', () => `<script type="module">${code}</script>`));
if (process.argv.includes('--serve')) {
  const ctx = await context(demo);
  const { port } = await ctx.serve({ servedir: 'dist/demo', host: '127.0.0.1', port: 4178 });
  console.log(`Demo: http://127.0.0.1:${port}`);
}
