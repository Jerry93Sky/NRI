import { execFileSync } from 'node:child_process';
import { build } from 'vite';
import fs from 'node:fs';
const sources = [
  '*.ts',
  '*.mjs',
  '*.css',
  '*.html',
  '*.png',
  'materials',
  'package-lock.json',
  'package.json',
];
const sha = execFileSync('git', ['log', '-1', '--format=%H', '--', ...sources], { encoding: 'utf8' }).trim();
const dirty = execFileSync('git', ['status', '--porcelain', '--', ...sources], { encoding: 'utf8' }).trim();
process.env.VITE_SPATIAL_SHA = sha + (dirty ? '-modified' : '');
await build();
const p = 'dist/assets/',
  files = fs.readdirSync(p),
  read = (ext) => fs.readFileSync(p + files.find((f) => f.endsWith(ext)), 'utf8');
const inline = (s) =>
  s.replace(
    /\/assets\/([\w-]+\.(png|jpg|json))/g,
    (_, name, ext) =>
      'data:' +
      { png: 'image/png', jpg: 'image/jpeg', json: 'application/json' }[ext] +
      ';base64,' +
      fs.readFileSync(p + name).toString('base64'),
  );
const html = fs
  .readFileSync('dist/index.html', 'utf8')
  .replace(
    '</body>',
    () =>
      '<script type="text/plain" id="licenses">' +
      ['meshoptimizer/LICENSE.md', 'three/LICENSE']
        .map((path) => fs.readFileSync('node_modules/' + path, 'utf8'))
        .join('\n') +
      '</script></body>',
  )
  .replace(
    /<script type="module" crossorigin.*?<\/script>/,
    () => '<script type="module">' + inline(read('.js')).replaceAll('</script>', '<\\/script>') + '</script>',
  )
  .replace(/<link rel="stylesheet".*?>/, () => '<style>' + inline(read('.css')) + '</style>');

if (html.includes('/assets/') || files.filter((f) => f.endsWith('.js')).length !== 1)
  throw Error('External assets in standalone build');
fs.writeFileSync(process.argv[2] ?? 'dist/EVERDOOR.html', html);
console.log(process.env.VITE_SPATIAL_SHA, html.length);
