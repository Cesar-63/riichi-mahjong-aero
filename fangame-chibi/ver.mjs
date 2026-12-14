// node ver.mjs <glb relative to fangame-chibi> <out.png> [clip] [t] [bones]
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { createRequire } from 'node:module';
const root = new URL('./', import.meta.url).pathname;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.glb': 'model/gltf-binary', '.png': 'image/png' };
const server = http.createServer(async (req, res) => {
  const p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^\/+/, '');
  try { const b = await readFile(join(root, p)); res.writeHead(200, { 'Content-Type': types[extname(p)] || 'application/octet-stream' }); res.end(b); } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 600 } });
page.on('pageerror', (e) => console.error('page error:', e.message));
const [m, out, clip = '', t = '0', bones = ''] = process.argv.slice(2);
await page.goto(`http://127.0.0.1:${server.address().port}/escena/ver.html?m=/${m}&clip=${clip}&t=${t}&bones=${bones}`);
await page.waitForFunction(() => window.ready, null, { timeout: 120000 });
await page.evaluate(() => window.shots());
await page.screenshot({ path: out });
console.log(JSON.stringify(await page.evaluate(() => window.info)));
await browser.close(); server.close();
