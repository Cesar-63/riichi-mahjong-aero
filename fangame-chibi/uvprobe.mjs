// Renders each face straight on: the normal look and two UV passes, to find the eyes in the texture.
import { readFileSync, writeFileSync } from 'node:fs';
const head = readFileSync('capturar.mjs', 'utf8').split('const [mode, ...rest]')[0];
writeFileSync('.uv_run.mjs', head + `
const shots = await page.evaluate(([FY, DIST, FOV]) => {
  const { THREE, people, scene, renderer, camera } = window.cine;
  window.cine.frame(20);
  const mk = (fine) => { const c = document.createElement('canvas'); c.width = c.height = 2048; const g = c.getContext('2d'); const img = g.createImageData(2048, 2048);
    for (let y = 0; y < 2048; y++) for (let x = 0; x < 2048; x++) { const u = (x + 0.5) / 2048, v = (y + 0.5) / 2048; const i = (y * 2048 + x) * 4;
      img.data[i] = fine ? ((u * 16) % 1) * 255 : u * 255; img.data[i + 1] = fine ? ((v * 16) % 1) * 255 : v * 255; img.data[i + 2] = 0; img.data[i + 3] = 255; }
    g.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; return t; };
  const coarse = mk(false), fine = mk(true);
  const out = {};
  for (const [id, p] of Object.entries(people)) {
    let mesh; p.root.traverse((o) => { if (o.isSkinnedMesh) mesh = o; });
    const headP = p.bones.Head.getWorldPosition(new THREE.Vector3());
    const front = p.bones.headfront.getWorldPosition(new THREE.Vector3());
    const fwd = front.clone().sub(headP); fwd.y = 0; fwd.normalize();
    const face = headP.clone().add(new THREE.Vector3(0, FY, 0));
    camera.position.copy(face).addScaledVector(fwd, DIST); camera.fov = Number(FOV); camera.updateProjectionMatrix(); camera.lookAt(face);
    const orig = mesh.material;
    const res = {};
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.render(scene, camera); res.look = renderer.domElement.toDataURL();
    for (const [k, t] of [['coarse', coarse], ['fine', fine]]) {
      mesh.material = new THREE.MeshBasicMaterial({ map: t, toneMapped: false });
      renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
      renderer.render(scene, camera); res[k] = renderer.domElement.toDataURL();
    }
    mesh.material = orig; renderer.outputColorSpace = THREE.SRGBColorSpace;
    out[id] = res;
  }
  return out;
}, [Number(process.env.FY || 0.085), Number(process.env.DIST || 0.45), process.env.FOV || 16]);
const { writeFileSync: wfs } = await import('node:fs');
for (const [id, r] of Object.entries(shots)) for (const [k, d] of Object.entries(r)) wfs('caras/' + id + '_' + k + '.png', Buffer.from(d.split(',')[1], 'base64'));
await browser.close(); server.close();
`);
await import('./.uv_run.mjs');
