// Collects the artifact version of the game in dist/artifact: the same files, without a server.
// Artifact pages load their own files by relative path and take no import map, so imports are made relative.
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)), out = join(root, 'dist/artifact');
rmSync(out, { recursive: true, force: true });
const put = (to, text) => { mkdirSync(dirname(join(out, to)), { recursive: true }); writeFileSync(join(out, to), text); };
const read = (p) => readFileSync(join(root, p), 'utf8');

const once = (text, from, to) => { if (text.split(from).length !== 2) throw new Error(`expected once: ${from}`); return text.replace(from, () => to); };
let html = read('public/index.html');
html = once(html, '<html lang="en">', '<html lang="en" data-net="artifact">');
html = html.replace(/<script type="importmap">.*?<\/script>\n/, '').replace(/<(meta name="(apple-)?mobile[^"]*"|link rel="(manifest|apple-touch-icon|icon)")[^>]*>\n/g, '');
html = once(html, '</title>', `</title>
<meta name="claude:search" content="A first-person, multiplayer labyrinth game for kids inspired by the Backrooms: explore humming yellow halls together, fill in the map, find keys, parchments and secret doors, and meet silly monsters that startle but never hurt. 3D maze, touch controls for tablets, in English and French.">`);
put('index.html', html);
put('style.css', read('public/style.css'));
for (const f of readdirSync(join(root, 'public/js'))) {
  put(`js/${f}`, read(`public/js/${f}`).replaceAll("from 'three'", "from '../vendor/three.module.js'").replaceAll("'three/addons/loaders/", "'../vendor/"));
}
for (const f of readdirSync(join(root, 'shared'))) put(`shared/${f}`, read(`shared/${f}`));
// Models travel inside modules, because a page may be refused .glb files.
for (const f of readdirSync(join(root, 'public/models')).filter((n) => n.endsWith('.glb'))) {
  put(`models/${f.replace('.glb', '.js')}`, `export default '${readFileSync(join(root, 'public/models', f)).toString('base64')}';\n`);
}
put('js/view.js', once(readFileSync(join(out, 'js/view.js'), 'utf8'), '(await fetch(`models/${name}.glb`)).arrayBuffer()',
  'Uint8Array.from(atob((await import(`../models/${name}.js`)).default), (c) => c.charCodeAt(0)).buffer'));
const three = 'node_modules/three/';
for (const f of ['three.module.js', 'three.core.js']) put(`vendor/${f}`, read(`${three}build/${f}`));
for (const f of ['loaders/GLTFLoader', 'utils/BufferGeometryUtils', 'utils/SkeletonUtils']) {
  put(`vendor/${f.split('/')[1]}.js`, read(`${three}examples/jsm/${f}.js`).replaceAll("from 'three'", "from './three.module.js'").replaceAll("'../utils/", "'./"));
}
put('vendor/LICENSE.txt', read(`${three}LICENSE`));
const files = readdirSync(out, { recursive: true }).filter((f) => statSync(join(out, f)).isFile());
console.log(files.join('\n'));
