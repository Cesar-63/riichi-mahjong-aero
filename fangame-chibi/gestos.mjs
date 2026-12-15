// Contact sheet of a gesture: node gestos.mjs <who> <gesture> [n]
import { readFileSync, writeFileSync } from 'node:fs';
const head = readFileSync('capturar.mjs', 'utf8').split('const [mode, ...rest]')[0];
writeFileSync('.ges_run.mjs', head + `
const { writeFileSync } = await import('node:fs');
const [who, name, n = '8'] = process.argv.slice(2);
const info = await page.evaluate(([who, name]) => { const p = window.cine.people[who]; return { names: Object.keys(p.gestures), dur: p.gestures[name]?.duration, tracks: p.gestures[name]?.tracks.map(t=>t.bone) }; }, [who, name]);
console.log(JSON.stringify(info));
for (let i = 0; i < Number(n); i++) {
  const ct = info.dur * i / (Number(n) - 1);
  const d = await page.evaluate(([who, name, ct]) => {
    const { THREE, people, renderer, scene, camera } = window.cine;
    const f = {}; f[who] = [name, ct];
    window.cine.forceGesture(f); window.cine.frame(20);
    const p = people[who];
    const z = who === 'shizuka' ? -1 : 1;
    camera.position.set(0.0, 1.15, -0.3 * z); camera.fov = 40; camera.updateProjectionMatrix(); camera.lookAt(0, 0.95, 0.62 * z);
    window.cine.renderOnly();
    return renderer.domElement.toDataURL('image/jpeg', 0.8);
  }, [who, name, ct]);
  writeFileSync('salida/gestos/' + who + '_' + name + '_' + i + '.jpg', Buffer.from(d.split(',')[1], 'base64'));
  console.log(i, ct.toFixed(2));
}
await browser.close(); server.close();
`);
await import('./.ges_run.mjs');
