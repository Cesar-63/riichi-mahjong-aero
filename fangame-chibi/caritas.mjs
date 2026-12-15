// Straight-on face renders with forced eye modes: node caritas.mjs open|closed|smile
import { readFileSync, writeFileSync } from 'node:fs';
const head = readFileSync('capturar.mjs', 'utf8').split('const [mode, ...rest]')[0];
writeFileSync('.car_run.mjs', head + `
const { writeFileSync } = await import('node:fs');
const modes = process.argv.slice(2);
for (const mode of modes) {
  const shots = await page.evaluate(([mode, DIST, FY]) => {
    const { THREE, people, scene, renderer, camera } = window.cine;
    window.cine.forceEyes({ kaika: mode, shizuka: mode });
    window.cine.frame(20); window.cine.renderOnly && 0;
    const out = {};
    for (const [id, p] of Object.entries(people)) {
      const headP = p.bones.Head.getWorldPosition(new THREE.Vector3());
      const front = p.bones.headfront.getWorldPosition(new THREE.Vector3());
      const fwd = front.clone().sub(headP); fwd.y = 0; fwd.normalize();
      const face = headP.clone().add(new THREE.Vector3(0, FY, 0));
      camera.position.copy(face).addScaledVector(fwd, DIST); camera.fov = 16; camera.updateProjectionMatrix(); camera.lookAt(face);
      renderer.render(scene, camera); out[id] = renderer.domElement.toDataURL();
    }
    return out;
  }, [mode, Number(process.env.DIST || 0.45), Number(process.env.FY || 0.085)]);
  for (const [id, d] of Object.entries(shots)) writeFileSync('caras/prev_' + id + '_' + mode + '.png', Buffer.from(d.split(',')[1], 'base64'));
}
await browser.close(); server.close();
`);
await import('./.car_run.mjs');
