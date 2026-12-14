// Close-ups of both hands of each character at time t: node manos.mjs <t> <out.jpg>  (Q="?..." for URL params)
import { readFileSync, writeFileSync } from 'node:fs';
const head = readFileSync('capturar.mjs', 'utf8').split('const [mode, ...rest]')[0];
writeFileSync('.man_run.mjs', head + `
const { writeFileSync } = await import('node:fs');
const [t, out] = process.argv.slice(2);
const shots = await page.evaluate((t) => {
  const { THREE, people, renderer, scene, camera } = window.cine;
  window.cine.frame(t);
  const res = [];
  for (const p of Object.values(people)) for (const side of ['Left', 'Right']) for (const ang of [-0.9, 0.9]) {
    const h = p.bones[side + 'Hand'].getWorldPosition(new THREE.Vector3());
    const f = p.bones[side + 'ForeArm'].getWorldPosition(new THREE.Vector3());
    const tgt = h.clone().add(h.clone().sub(f).normalize().multiplyScalar(0.04));
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(p.holder.quaternion);
    const dir = fwd.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), ang).add(new THREE.Vector3(0, 0.8, 0)).normalize();
    camera.position.copy(tgt).addScaledVector(dir, 0.3); camera.fov = 30; camera.updateProjectionMatrix(); camera.lookAt(tgt);
    window.cine.renderOnly(); res.push(renderer.domElement.toDataURL('image/jpeg', 0.85));
  }
  return res;
}, Number(t));
shots.forEach((d, i) => writeFileSync('salida/mano_' + i + '.jpg', Buffer.from(d.split(',')[1], 'base64')));
await browser.close(); server.close();
`);
await import('./.man_run.mjs');
