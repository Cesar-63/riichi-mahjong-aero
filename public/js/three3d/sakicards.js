// Saki cards (#137): each player's card lies on the felt, in the corner on
// their left (between their pond and the one of the player before them),
// facing its owner. It is a light copy of the printed card (img/saki/
// {id}-sm.webp); a click on it opens the card big and sharp on screen
// (onOpen: saki-ui.js's viewer in the game, the printed card in the replay).
// While the cards are being picked, a chosen card lies face down; when the
// four are chosen they turn over.
import * as THREE from '../../vendor/three/three.module.min.js';

const CW = 2.35; // card width in world units (a tile is 1 wide)
const CH = CW * (1107 / 790); // the printed card's proportions
const T = 0.035; // thickness
// where it lies in the seat's own frame (the seat at +z looking at the
// centre): left of the pond, clear of the walls, a little turned
const SPOT = { x: -6.35, z: 6.25, yaw: 0.1 };
const FLIP_SECS = 0.45;

function canvasTexture(w, h, paint) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// the back of a card: deep red, a gold frame and 咲 in the middle
const backTex = canvasTexture(128, 180, (g, w, h) => {
  g.fillStyle = '#6e1410';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#d9b25c';
  g.lineWidth = 5;
  g.strokeRect(8, 8, w - 16, h - 16);
  g.lineWidth = 1.5;
  g.strokeRect(15, 15, w - 30, h - 30);
  g.fillStyle = '#e8c878';
  g.font = 'bold 64px serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('咲', w / 2, h / 2 + 2);
});

// place(rel, x, y, z, pose) and qSeat come from table3d.js
export function createSakiCards({ scene, camera, renderer, onTick, qSeat, signal, onOpen }) {
  const loader = new THREE.TextureLoader();
  const faces = new Map();
  const faceOf = (id) => {
    if (!faces.has(id)) {
      const t = loader.load(`img/saki/${id}-sm.webp`);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      faces.set(id, new THREE.MeshStandardMaterial({ map: t, roughness: 0.75 }));
    }
    return faces.get(id);
  };
  const edge = new THREE.MeshStandardMaterial({ color: 0xe9dcc0, roughness: 0.8 });
  const back = new THREE.MeshStandardMaterial({ map: backTex, roughness: 0.7 });
  const geo = new THREE.BoxGeometry(CW, T, CH);

  // one per relative seat; abs: whose card it is now
  const cards = [0, 1, 2, 3].map((rel) => {
    // box faces: +x, -x, +y (the face), -y (the back), +z, -z
    const mesh = new THREE.Mesh(geo, [edge, edge, edge, back, edge, edge]);
    mesh.receiveShadow = true;
    mesh.visible = false;
    mesh.userData.sakiRel = rel;
    scene.add(mesh);
    const base = new THREE.Vector3(SPOT.x, 0, SPOT.z).applyQuaternion(qSeat[rel]);
    const q = qSeat[rel].clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), SPOT.yaw));
    return { mesh, base, q, abs: null, id: null, flip: 1, goal: 1 };
  });
  const along = new THREE.Vector3(0, 0, 1);
  const turn = new THREE.Quaternion();
  const lay = (c) => {
    // turning over about its long side, lifted so it never sinks in the felt
    turn.setFromAxisAngle(along, Math.PI * c.flip);
    c.mesh.quaternion.copy(c.q).multiply(turn);
    c.mesh.position.copy(c.base).setY(T / 2 + 0.01 + Math.sin(Math.PI * c.flip) * CW * 0.5);
  };
  onTick((dt) => {
    for (const c of cards) {
      if (!c.mesh.visible || c.flip === c.goal) continue;
      const step = dt / FLIP_SECS;
      c.flip = Math.abs(c.goal - c.flip) <= step ? c.goal : c.flip + Math.sign(c.goal - c.flip) * step;
      lay(c);
    }
  });

  // a click (not a drag) on a card opens it
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const hitAt = (ev) => {
    const rect = renderer.domElement.getBoundingClientRect();
    ndc.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const shown = cards.filter((c) => c.mesh.visible && c.id && c.goal === 0).map((c) => c.mesh);
    const hit = shown.length ? ray.intersectObjects(shown, false)[0] : null;
    return hit ? cards[hit.object.userData.sakiRel] : null;
  };
  let down = null;
  const el = renderer.domElement;
  el.addEventListener('pointerdown', (ev) => {
    down = ev.button === 0 ? { x: ev.clientX, y: ev.clientY } : null;
  }, { signal });
  el.addEventListener('pointerup', (ev) => {
    if (!down || Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 6) return;
    down = null;
    const c = hitAt(ev);
    if (c && onOpen) onOpen(c.abs, c.id);
  }, { signal });
  let hover = false;
  el.addEventListener('pointermove', (ev) => {
    if (ev.pointerType !== 'mouse') return;
    const over = !!hitAt(ev);
    if (over !== hover) {
      hover = over;
      // (only the cursor this module set is taken back)
      if (over) el.style.cursor = 'zoom-in';
      else if (el.style.cursor === 'zoom-in') el.style.cursor = '';
    }
  }, { signal });

  // (the first view of a game: the cards already lie as they are)
  let seen = false;
  const hide = (c) => {
    c.mesh.visible = false;
    c.id = null;
    c.flip = c.goal = 1;
  };
  return {
    // v.saki: who picked (a card face down) and, once revealed, which card
    // (face up; my own as soon as I pick it); relOf: absolute -> relative
    update(v, relOf) {
      const sk = v && v.saki;
      if (!sk || v.phase === 'end') {
        cards.forEach(hide);
        seen = !!sk;
        return;
      }
      sk.picks.forEach((p, abs) => {
        const c = cards[relOf(abs)];
        if (!p.picked && !p.card) {
          hide(c);
          return;
        }
        c.abs = abs;
        if (p.card && p.card !== c.id) c.mesh.material[2] = faceOf(p.card);
        c.id = p.card || null;
        c.goal = c.id ? 0 : 1;
        if (!seen) c.flip = c.goal;
        c.mesh.visible = true;
        // (a duelist's annulled card, dimmed)
        if (c.id) c.mesh.material[2].color.setScalar(p.off ? 0.55 : 1);
        lay(c);
      });
      seen = true;
    },
  };
}
