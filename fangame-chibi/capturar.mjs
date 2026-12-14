// Serves escena/ and takes stills (node capturar.mjs fotos 3 15 31) or the whole video frames (node capturar.mjs video [fps] [from] [to])
import http from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { createRequire } from 'node:module';
const root = new URL('./escena/', import.meta.url).pathname;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary', '.png': 'image/png' };
const server = http.createServer(async (req, res) => {
  const p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^\/+/, '');
  try { const b = await readFile(join(root, p || 'index.html')); res.writeHead(200, { 'Content-Type': types[extname(p)] || 'application/octet-stream' }); res.end(b); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.error('page error:', e.message));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning' || /outline/.test(m.text())) console.error('console:', m.text()); });
await page.goto(`http://127.0.0.1:${server.address().port}/index.html${process.env.Q || ''}`);
await page.waitForFunction(() => window.cine, null, { timeout: 120000 });
const [mode, ...rest] = process.argv.slice(2);
const clip = { x: 0, y: 0, width: 1280, height: 720 };
if (mode === 'fotos') {
  await mkdir('salida/fotos', { recursive: true });
  for (const t of rest) {
    await page.evaluate((t) => window.cine.frame(t), Number(t));
    await page.screenshot({ path: `salida/fotos/t${t}.png`, clip });
    console.log('foto', t);
  }
} else if (mode === 'eventos') {
  const ev = await page.evaluate(() => JSON.stringify({ events: window.cine.events, lines: window.cine.lines }));
  await (await import('node:fs/promises')).writeFile('salida/eventos.json', ev);
} else {
  const fps = Number(rest[0] || 24), from = Number(rest[1] || 0), to = Number(rest[2] || 60);
  await mkdir('salida/cuadros', { recursive: true });
  const n0 = Math.round(from * fps), n1 = Math.round(to * fps);
  const start = Date.now();
  for (let i = n0; i < n1; i++) {
    await page.evaluate((t) => window.cine.frame(t), i / fps);
    await page.screenshot({ path: `salida/cuadros/${String(i).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 93, clip });
    if (i % fps === 0) console.log(`cuadro ${i}/${n1} (${((Date.now() - start) / 1000).toFixed(0)} s)`);
  }
}
await browser.close();
server.close();
