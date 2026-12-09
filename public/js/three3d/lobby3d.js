// The parlour behind the main menu (#138): the game's own table (world.js),
// empty under its lamp, with the chairs pulled out around it, and the room
// it stands in: wallpaper gone olive over a dark wainscot, cheap grey tiles
// on the floor, a second table closed for the night with the chairs upside
// down on it, the counter with the till and a desk lamp, a clock and a
// calendar on the real date and time, the police notice half covered by
// IOUs, the price board, the door with its "closed" sign under the green
// exit sign, and a high window with the street's cold light. Smoke and dust
// hang in the lamp's light, which stutters now and then. The menu is HTML
// in front of it.
import { createWorld, woodTexture, TABLE } from './world.js';

const FLOOR = -20; // the parlour's floor (world.js); the table top is at 0
const CEIL = 50;
const BACK = -74; // the back wall
const SIDE = 86; // the side walls, at -SIDE and +SIDE
const FRONT = 120;
const WAINSCOT = 8; // top of the dark boards along the walls
const LAMP_Y = 30; // the bulb over the table

// the camera at rest; the table is drawn where the menu leaves room for it
// (see relayout)
const REST = { pos: [4, 26, 112], target: [0, 4, -10], fov: 40 };
const MAX_FOV = 58; // how wide it opens for a narrow gap

// a bad contact (the same beat as the menu's lamp in style.css): the light
// over a 9 s cycle, [time, level]
const FLICKER = [[0, 1], [0.41, 1], [0.42, 0.45], [0.43, 0.95], [0.445, 0.55], [0.465, 1], [0.77, 1], [0.78, 0.8], [0.79, 1], [1, 1]];
function flicker(t) {
  const u = (t / 9) % 1;
  for (let i = 1; i < FLICKER.length; i++) {
    const [t1, v1] = FLICKER[i];
    if (u <= t1) {
      const [t0, v0] = FLICKER[i - 1];
      return v0 + ((v1 - v0) * (u - t0)) / (t1 - t0 || 1);
    }
  }
  return 1;
}

const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const INK = '#1d1a14';
const RED = '#b3261e';
const PAPER = '#ddd2b4';
const FONT = {
  mincho: '"Shippori Mincho B1", "Hiragino Mincho ProN", "Yu Mincho", serif',
  title: '"Kaushan Script", cursive',
  hand: '"Caveat Brush", cursive',
  body: '"Zen Kaku Gothic New", system-ui, sans-serif',
};

const loadImage = (src) => new Promise((ok, fail) => {
  const img = new Image();
  img.onload = () => ok(img);
  img.onerror = fail;
  img.src = src;
});
const tryImage = (src) => loadImage(src).catch(() => null);

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

// the page's fonts, for the writing on the walls (if they come in time)
function fontsReady() {
  if (!document.fonts) return Promise.resolve();
  const want = [
    `800 40px ${FONT.mincho}`, `40px ${FONT.title}`, `40px ${FONT.hand}`, `40px ${FONT.body}`,
  ].map((f) => document.fonts.load(f, '賭博禁止 Abc 123'));
  return Promise.race([Promise.all(want), new Promise((r) => setTimeout(r, 2500))]).catch(() => {});
}

// The big damp blotches of the menu's wall (--stains in style.css)
function stainsUrl() {
  const v = getComputedStyle(document.documentElement).getPropertyValue('--stains');
  const m = v && v.match(/url\(\s*["']?(data:[^"')]*)["']?\s*\)/);
  return m ? m[1] : null;
}

// container: an element over the whole screen. anchor(): the gap the table
// goes in, { x, width } across the screen in px, and y if it goes at some
// height (null: the middle, whatever covers it). still: draw a few
// frames and stop (reduced motion; software rendering stops by itself).
// onReady: once the room is on screen. onDip(d): the lamp stuttering, from 0
// (steady) to 1 (at its darkest), to dim the menu along with it.
export async function createLobby3D(container, { anchor = () => null, still = false, onReady = null, onDip = null } = {}) {
  const world = createWorld(container, { fps: 30 });
  const { THREE, scene, camera, renderer, parlour } = world;
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
  // without a graphics card every frame costs the whole page (#72): one
  // picture and nothing more
  const calm = still || /swiftshader|llvmpipe|software|basic render/i.test(gpu);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, calm ? 1 : 1.5));
  world.setActive(false);

  const [, svgs] = await Promise.all([fontsReady(), Promise.all([
    'img/plaster.svg', 'img/boards.svg', 'img/floor-tiles.svg', 'img/crumple.svg', 'img/smoke.svg', 'img/tack.svg', 'img/thumb.svg',
  ].map(tryImage))]);
  const [plaster, boards, floorTiles, crumple, smokeImg, tack, thumb] = svgs;
  const stains = stainsUrl() ? await tryImage(stainsUrl()) : null;

  const texture = (c, repeat) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  };
  // a tile: a base colour under SVG layers drawn over all of it
  function layered(w, h, base, layers) {
    const [c, g] = canvas(w, h);
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    for (const [img, alpha = 1, op = 'source-over'] of layers) {
      if (!img) continue;
      g.globalAlpha = alpha;
      g.globalCompositeOperation = op;
      g.drawImage(img, 0, 0, w, h);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    return [c, g];
  }

  // ------------------------------------------------------------ surfaces
  // the menu's wall: faded wallpaper over plaster, damp stains, light bands
  const [wallC, wallG] = layered(480, 480, '#6d6a3c', [[plaster], [stains, 0.9]]);
  for (let x = 0; x < 480; x += 96) {
    const band = wallG.createLinearGradient(x, 0, x + 96, 0);
    band.addColorStop(0, 'rgba(40, 36, 12, .10)');
    band.addColorStop(0.4, 'rgba(40, 36, 12, 0)');
    band.addColorStop(0.63, 'rgba(40, 36, 12, .16)');
    band.addColorStop(1, 'rgba(40, 36, 12, 0)');
    wallG.fillStyle = band;
    wallG.fillRect(x, 0, 96, 480);
  }
  const wallMat = new THREE.MeshStandardMaterial({ map: texture(wallC, true), roughness: 0.96, envMapIntensity: 0.2 });
  const [boardC] = layered(360, 160, '#2a271f', [[boards]]);
  const boardMat = new THREE.MeshStandardMaterial({ map: texture(boardC, true), roughness: 0.85, envMapIntensity: 0.15 });
  const [ceilC] = layered(480, 480, '#2a2720', [[plaster, 0.8], [stains, 0.6]]);
  const ceilMat = new THREE.MeshStandardMaterial({ map: texture(ceilC, true), roughness: 1 });
  // the floor: the back room's cheap grey tiles (the waiting room's floor)
  const [floorC] = layered(540, 540, '#4b4d4f', [[floorTiles], [stains, 0.5]]);
  const floorTex = texture(floorC, true);
  floorTex.repeat.set(400 / 40, 400 / 40);
  Object.assign(parlour.floor.material, { map: floorTex, roughness: 0.82, envMapIntensity: 0.25 });
  parlour.floor.material.color.set(0xb8b8b8);
  parlour.floor.material.needsUpdate = true;

  const wood = (base, dark, light, repeat = 1) => {
    const t = woodTexture(base, dark, light);
    t.repeat.set(repeat, 1);
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.8, envMapIntensity: 0.15 });
  };
  const chairWood = wood('#4a3f35', '#2a221b', '#5f5246');
  const darkWood = wood('#2e2924', '#171410', '#463f37');
  const counterWood = wood('#5a4632', '#33271b', '#73593f', 2);
  const vinyl = new THREE.MeshStandardMaterial({ color: 0x4e1b16, roughness: 0.45, envMapIntensity: 0.4 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x6d6a62, roughness: 0.4, metalness: 0.7 });
  const brass = new THREE.MeshStandardMaterial({ color: 0x6e5129, roughness: 0.35, metalness: 0.8 });
  const blackPlastic = new THREE.MeshStandardMaterial({ color: 0x141312, roughness: 0.35 });

  const room = new THREE.Group();
  scene.add(room);
  const box = (w, h, d, mat, x, y, z, parent = room) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  // a flat piece with its texture repeated every `tile` units (or stretched once)
  function plane(w, h, mat, tile = 0) {
    const geo = new THREE.PlaneGeometry(w, h);
    if (tile) {
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / tile, (uv.getY(i) * h) / tile);
    }
    return new THREE.Mesh(geo, mat);
  }

  // ---------------------------------------------------------------- walls
  // [centre x, centre z, length, facing angle]
  const walls = [[0, BACK, 2 * SIDE, 0], [-SIDE, (BACK + FRONT) / 2, FRONT - BACK, Math.PI / 2], [SIDE, (BACK + FRONT) / 2, FRONT - BACK, -Math.PI / 2]];
  for (const [x, z, len, a] of walls) {
    const upper = plane(len, CEIL - WAINSCOT, wallMat, 40);
    upper.position.set(x, (CEIL + WAINSCOT) / 2, z);
    upper.rotation.y = a;
    const lower = plane(len, WAINSCOT - FLOOR, boardMat, 32);
    lower.position.set(x, (WAINSCOT + FLOOR) / 2, z);
    lower.rotation.y = a;
    // the rail on top of the boards and the skirting at the floor
    const rail = box(len, 1.4, 1.2, darkWood, 0, WAINSCOT + 0.5, 0.6);
    const skirt = box(len, 2.4, 0.8, darkWood, 0, FLOOR + 1.2, 0.4);
    const holder = new THREE.Group();
    holder.position.set(x, 0, z);
    holder.rotation.y = a;
    holder.add(rail, skirt);
    room.add(upper, lower, holder);
  }
  const ceiling = plane(2 * SIDE, FRONT - BACK, ceilMat, 60);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, CEIL, (BACK + FRONT) / 2);
  room.add(ceiling);
  // an old beam across the ceiling
  box(2 * SIDE, 4, 6, darkWood, 0, CEIL - 2, -30);

  // --------------------------------------------------------------- chairs
  // A wooden chair with an oxblood vinyl seat, its feet on the floor at the
  // group's origin, sitting towards +z (the back at -z).
  function chair() {
    const c = new THREE.Group();
    const seatY = FLOOR + 13;
    for (const [x, z] of [[-5, -5], [5, -5], [-5, 5], [5, 5]]) box(1.1, 13, 1.1, chairWood, x, FLOOR + 6.5, z, c);
    box(12, 1, 12, chairWood, 0, seatY - 0.2, 0, c);
    box(11, 1.4, 11, vinyl, 0, seatY + 0.9, 0.3, c);
    // the back: two posts, three slats and a curved rail on top
    for (const x of [-5.3, 5.3]) box(1.3, 15, 1.3, chairWood, x, seatY + 7, -5.4, c);
    for (const x of [-2.6, 0, 2.6]) box(1.2, 10, 0.5, chairWood, x, seatY + 6.5, -5.5, c);
    box(12.2, 2.2, 1.2, chairWood, 0, seatY + 13.5, -5.4, c);
    box(10.5, 0.8, 0.8, chairWood, 0, FLOOR + 4, 0, c); // a stretcher between the legs
    c.traverse((m) => {
      if (m.isMesh) m.castShadow = m.receiveShadow = true;
    });
    return c;
  }
  world.chairs.forEach((c) => (c.visible = false)); // the game's chair backs
  // around the empty table, pulled out and left askew by the last players:
  // [angle around the table, distance, turn]
  for (const [a, d, turn] of [[-0.55, 31, 0.7], [Math.PI / 2, 25, 0.12], [Math.PI, 29, 0.3], [-Math.PI / 2, 24, -0.08]]) {
    const c = chair();
    c.position.set(Math.sin(a) * d, 0, Math.cos(a) * d);
    c.rotation.y = a + Math.PI + turn;
    room.add(c);
  }

  // ------------------------------------------------------- the back table
  // Closed for the night: the chairs upside down on it, its lamp off.
  const BT = { x: 54, z: -40 };
  const backTable = parlour.table.clone();
  backTable.position.set(BT.x, 0, BT.z);
  backTable.rotation.y = 0.12;
  room.add(backTable);
  for (const [a, turn] of [[0, -0.04], [Math.PI, 0.06]]) {
    // turned over: the seat on the frame, the back hanging over the edge
    // and the legs up (the seat's top is FLOOR + 14.6 standing)
    const c = chair();
    c.rotation.z = Math.PI;
    c.position.set(0, 1.35 + FLOOR + 14.6, -11.5);
    const holder = new THREE.Group();
    holder.add(c);
    holder.position.set(BT.x, 0, BT.z);
    holder.rotation.y = a + 0.12 + turn;
    room.add(holder);
  }
  for (const [a, d] of [[Math.PI / 2, 25], [-Math.PI / 2, 26]]) {
    const c = chair();
    c.position.set(BT.x + Math.sin(a + 0.12) * d, 0, BT.z + Math.cos(a + 0.12) * d);
    c.rotation.y = a + Math.PI + 0.12;
    room.add(c);
  }

  // ------------------------------------------------------------- the lamps
  // An enamel shade (img/lamp.svg) on a cord from the ceiling: green
  // outside, white inside, a brass cap. lit: the bulb is on.
  function lampShade(lit) {
    const g = new THREE.Group();
    // from the rim up, so the faces look outwards
    const profile = [[7.7, -2.1], [7.2, -1.7], [5.8, -0.8], [4, 0.3], [2.3, 1.5], [1.5, 2.6], [1.2, 3.4], [0.01, 3.4]]
      .map(([r, y]) => new THREE.Vector2(r, y));
    const geo = new THREE.LatheGeometry(profile, 48);
    const outside = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x2c4636, roughness: 0.35, metalness: 0.25 }));
    const inside = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      color: 0xefe6cf, roughness: 0.6, side: THREE.BackSide,
      emissive: lit ? 0xffd9a6 : 0x000000, emissiveIntensity: lit ? 0.9 : 0,
    }));
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 1.8, 16), brass);
    cap.position.y = 4.2;
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 1, 6), blackPlastic);
    g.add(outside, inside, cap, cord);
    let bulb = null;
    if (lit) {
      bulb = new THREE.Mesh(new THREE.SphereGeometry(1.5, 20, 12), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff0d0, emissiveIntensity: 4 }));
      bulb.position.y = -0.4;
      g.add(bulb);
    }
    // the cord runs up to the ceiling from wherever the shade hangs
    g.hang = (y) => {
      g.position.y = y;
      cord.scale.y = CEIL - y - 5;
      cord.position.y = 5 + cord.scale.y / 2;
    };
    g.bulb = bulb;
    g.inside = inside;
    return g;
  }
  const lamp = lampShade(true);
  lamp.hang(LAMP_Y + 0.4);
  room.add(lamp);
  const spot = parlour.lamp;
  spot.position.set(0, LAMP_Y, 0);
  spot.target.position.set(0, 0, 0);
  const deadLamp = lampShade(false);
  deadLamp.hang(LAMP_Y + 2);
  deadLamp.position.x = BT.x;
  deadLamp.position.z = BT.z;
  room.add(deadLamp);

  // The light falling from the shade: a cone that glows more where it is
  // seen through more air, fading towards the table.
  const coneUniforms = { color: { value: new THREE.Color(0xffd9a6) }, strength: { value: 0.3 } };
  const cone = new THREE.Mesh(
    new THREE.CylinderGeometry(6.8, 27, LAMP_Y - 2, 48, 1, true),
    new THREE.ShaderMaterial({
      uniforms: coneUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: `varying vec3 vN; varying vec3 vV; varying float vH;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vN = normalize(normalMatrix * normal);
          vV = normalize(-mv.xyz);
          vH = uv.y;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform vec3 color; uniform float strength;
        varying vec3 vN; varying vec3 vV; varying float vH;
        void main() {
          float facing = abs(dot(normalize(vN), normalize(vV)));
          float a = pow(facing, 2.5) * pow(vH, 1.4) * strength;
          gl_FragColor = vec4(color * a, 1.0);
        }`,
    }),
  );
  cone.position.y = 1 + (LAMP_Y - 2) / 2;
  room.add(cone);

  // the counter's desk lamp and the high window's cold light from the street
  // the lamp's light thrown back by the walls, so the room shows in the dark
  const bounce = new THREE.HemisphereLight(0xffe2b8, 0x1a140e, 0.6);
  room.add(bounce);
  const deskLight = new THREE.PointLight(0xffc98a, 260, 70, 1.5);
  const windowLight = new THREE.SpotLight(0xa9c2dc, 900, 180, Math.PI / 5, 0.9, 1.4);
  const exitLight = new THREE.PointLight(0x4fdc86, 40, 34, 1.6);
  room.add(deskLight, windowLight, windowLight.target, exitLight);

  // ------------------------------------------------------------ the counter
  // Along the back wall, left of the door: the till, the phone, the desk
  // lamp and, on the shelf above, the cases of the parlour's tile sets.
  const CT = { x0: 22, x1: 58, z: BACK + 7 };
  const cx = (CT.x0 + CT.x1) / 2;
  const counter = box(CT.x1 - CT.x0, 28, 12, counterWood, cx, FLOOR + 14, CT.z);
  counter.castShadow = counter.receiveShadow = true;
  box(CT.x1 - CT.x0 + 2, 1.4, 14, darkWood, cx, FLOOR + 28.7, CT.z);
  // the till: a cash register of the Showa years
  const till = new THREE.Group();
  box(9, 4, 7, metal, 0, 2, 0, till);
  const keys = box(8, 3, 4, blackPlastic, 0, 4.6, 1.2, till);
  keys.rotation.x = -0.5;
  box(6, 3, 1, metal, 0, 7.5, -2.5, till);
  till.position.set(CT.x0 + 8, FLOOR + 29.4, CT.z);
  till.rotation.y = 0.25;
  room.add(till);
  // a black phone with its cord
  const phone = new THREE.Group();
  box(4.2, 2, 4.6, blackPlastic, 0, 1, 0, phone);
  const handset = box(5.2, 1.1, 1.3, blackPlastic, 0, 2.6, 0, phone);
  handset.rotation.y = 0.1;
  phone.position.set(CT.x0 + 19, FLOOR + 29.4, CT.z + 1.5);
  phone.rotation.y = -0.3;
  room.add(phone);
  // the desk lamp
  const desk = new THREE.Group();
  box(3.5, 0.8, 3.5, brass, 0, 0.4, 0, desk);
  const arm = box(0.5, 9, 0.5, brass, 0, 4.8, 0, desk);
  arm.rotation.z = 0.25;
  const hood = new THREE.Mesh(new THREE.ConeGeometry(2.4, 3, 16, 1, true), new THREE.MeshStandardMaterial({ color: 0x1f3b2c, roughness: 0.4, metalness: 0.3, side: THREE.DoubleSide }));
  hood.position.set(-1.6, 9.2, 0);
  hood.rotation.z = 0.5;
  desk.add(hood);
  const deskBulb = new THREE.Mesh(new THREE.SphereGeometry(0.9, 12, 8), new THREE.MeshStandardMaterial({ emissive: 0xffd9a0, emissiveIntensity: 3 }));
  deskBulb.position.set(-2.1, 8.3, 0);
  desk.add(deskBulb);
  desk.position.set(CT.x1 - 6, FLOOR + 29.4, CT.z - 1);
  room.add(desk);
  deskLight.position.set(CT.x1 - 8, FLOOR + 37, CT.z + 1);
  // the shelf, and on it the cases of the tile sets, an urn and a radio
  box(CT.x1 - CT.x0, 1.2, 7, darkWood, cx, 21, BACK + 3.5);
  const cases = [0x5b2a1c, 0x2c3a2a, 0x6a4b2a, 0x1f2430, 0x5b2a1c];
  cases.forEach((c, i) => {
    const m = box(5.6, 3.2, 4.2, new THREE.MeshStandardMaterial({ color: c, roughness: 0.5 }), CT.x0 + 4 + i * 6.2, 23.2, BACK + 3.6);
    m.rotation.y = (i % 2 ? 1 : -1) * 0.05;
  });
  const urn = new THREE.Mesh(new THREE.CylinderGeometry(2, 2.3, 5, 16), metal);
  urn.position.set(CT.x1 - 7, 24.1, BACK + 3.5);
  room.add(urn);
  box(5, 3.4, 2.6, new THREE.MeshStandardMaterial({ color: 0x3b2c1e, roughness: 0.6 }), CT.x1 - 2.5, 23.3, BACK + 3);

  // ---------------------------------------------------------- the door
  const DOOR = { x: 72, w: 20, h: 56 };
  box(DOOR.w + 3, DOOR.h + 1.5, 1.6, darkWood, DOOR.x, FLOOR + DOOR.h / 2 + 0.75, BACK + 0.8);
  const door = box(DOOR.w, DOOR.h, 1.2, wood('#3c342b', '#221c16', '#4f453a'), DOOR.x, FLOOR + DOOR.h / 2, BACK + 1.6);
  door.receiveShadow = true;
  // its frosted window, dim with the corridor's light
  const frosted = plane(DOOR.w - 8, 16, new THREE.MeshStandardMaterial({ color: 0x1b2024, emissive: 0x3c4a56, emissiveIntensity: 0.55, roughness: 0.3 }));
  frosted.position.set(DOOR.x, FLOOR + DOOR.h - 13, BACK + 2.25);
  room.add(frosted);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), brass);
  knob.position.set(DOOR.x - DOOR.w / 2 + 3, FLOOR + 27, BACK + 3);
  room.add(knob);

  // ------------------------------------------------- what hangs on the walls
  // a painted piece: a canvas drawn once, on a plane of w x h units
  function sheet(w, h, px, draw, { emissive = false, alpha = false } = {}) {
    const [c, g] = canvas(px, Math.round((px * h) / w));
    draw(g, c.width, c.height);
    const map = texture(c);
    const mat = emissive
      ? new THREE.MeshBasicMaterial({ map, toneMapped: false })
      : new THREE.MeshStandardMaterial({ map, roughness: 0.9, transparent: alpha, alphaTest: alpha ? 0.05 : 0 });
    const m = plane(w, h, mat);
    m.receiveShadow = !emissive;
    return m;
  }
  const onWall = (m, x, y, depth = 0.2, tilt = 0) => {
    m.position.set(x, y, BACK + depth);
    m.rotation.z = tilt;
    room.add(m);
    return m;
  };
  // old paper: yellowed at the edges, creased
  function paper(g, w, h, base = PAPER) {
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    const age = g.createRadialGradient(w / 2, h * 0.45, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.75);
    age.addColorStop(0, 'rgba(140, 105, 45, 0)');
    age.addColorStop(1, 'rgba(140, 105, 45, .4)');
    g.fillStyle = age;
    g.fillRect(0, 0, w, h);
    if (crumple) {
      g.globalCompositeOperation = 'multiply';
      g.globalAlpha = 0.5;
      g.drawImage(crumple, 0, 0, w, h);
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
    }
  }
  const text = (g, s, font, color, x, y, align = 'center') => {
    g.font = font;
    g.fillStyle = color;
    g.textAlign = align;
    g.textBaseline = 'middle';
    g.fillText(s, x, y);
  };
  const pin = (g, x, y, s) => tack && g.drawImage(tack, x - s / 2, y - s / 2, s, s);

  // the police notice nobody took seriously, half covered by IOUs
  onWall(sheet(15, 21, 340, (g, w, h) => {
    paper(g, w, h, '#e2d9bf');
    g.strokeStyle = RED;
    g.lineWidth = 6;
    g.strokeRect(14, 14, w - 28, h - 28);
    text(g, '賭博禁止', `800 64px ${FONT.mincho}`, RED, w / 2, 92);
    text(g, 'Prohibido apostar', `34px ${FONT.title}`, INK, w / 2, 172);
    text(g, 'Por orden de la comisaría del barrio', `15px ${FONT.body}`, '#4f4737', w / 2, 214);
    g.fillStyle = 'rgba(79, 71, 55, .45)';
    for (let i = 0; i < 6; i++) g.fillRect(44, 248 + i * 20, w - 88 - (i % 3) * 30, 6);
    g.strokeStyle = 'rgba(179, 38, 30, .75)';
    g.lineWidth = 4;
    g.beginPath();
    g.arc(w - 74, h - 70, 34, 0, Math.PI * 2);
    g.stroke();
    text(g, '警察', `800 24px ${FONT.mincho}`, 'rgba(179, 38, 30, .75)', w - 74, h - 70);
    pin(g, w / 2, 26, 26);
  }), -19, 21, 0.2, 0.02);
  onWall(sheet(13, 9, 260, (g, w, h) => {
    paper(g, w, h);
    text(g, '借用書', `500 18px ${FONT.mincho}`, '#4f4737', 26, 30, 'left');
    text(g, 'Vale por 30.000', `38px ${FONT.hand}`, INK, 26, 82, 'left');
    text(g, 'Debe: Tanaka', `28px ${FONT.hand}`, INK, 26, 130, 'left');
    if (thumb) {
      g.globalAlpha = 0.8;
      g.drawImage(thumb, w - 62, h - 82, 44, 56);
      g.globalAlpha = 1;
    }
    pin(g, w - 40, 26, 24);
  }), -11, 13.7, 0.35, -0.1);
  onWall(sheet(11.5, 7.5, 240, (g, w, h) => {
    paper(g, w, h, '#d6cba8');
    text(g, 'Fiado 8.000', `38px ${FONT.hand}`, INK, 22, 56, 'left');
    text(g, '— el de la gorra', `26px ${FONT.hand}`, INK, 30, 106, 'left');
    pin(g, 30, 24, 22);
  }), -27, 13, 0.45, 0.09);

  // the price board, chalk on a dark plank
  onWall(sheet(20, 13, 400, (g, w, h) => {
    g.fillStyle = '#2b241c';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#4a3e30';
    g.lineWidth = 12;
    g.strokeRect(6, 6, w - 12, h - 12);
    const chalk = '#e6e0cf';
    text(g, 'Tarifas', `44px ${FONT.title}`, chalk, 34, 54, 'left');
    text(g, '料金', `800 30px ${FONT.mincho}`, 'rgba(230, 224, 207, .7)', w - 40, 54, 'right');
    const rows = [['Partida al Este', '500 円'], ['Hanchan', '800 円'], ['Té', 'gratis'], ['Fiado', 'nunca']];
    rows.forEach(([a, b], i) => {
      text(g, a, `32px ${FONT.hand}`, chalk, 40, 112 + i * 38, 'left');
      text(g, b, `32px ${FONT.hand}`, i === 3 ? '#e8a090' : chalk, w - 40, 112 + i * 38, 'right');
    });
  }), 27, 25, 0.3, -0.015);

  // the calendar, on this month, with today ringed in red
  const now = new Date();
  onWall(sheet(11, 15, 300, (g, w, h) => {
    paper(g, w, h, '#e6dfca');
    g.fillStyle = '#7a1712';
    g.fillRect(0, 0, w, 64);
    text(g, MONTHS[now.getMonth()], `34px ${FONT.title}`, '#f1ead6', w / 2, 34);
    text(g, `${now.getMonth() + 1}月`, `800 46px ${FONT.mincho}`, INK, w / 2, 106);
    const first = new Date(now.getFullYear(), now.getMonth(), 1).getDay();
    const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const cw = (w - 30) / 7;
    for (let d = 1; d <= days; d++) {
      const cell = first + d - 1;
      const x = 15 + cw * ((cell % 7) + 0.5);
      const y = 170 + Math.floor(cell / 7) * 40;
      text(g, String(d), `500 20px ${FONT.body}`, cell % 7 === 0 ? RED : '#3a342a', x, y);
      if (d === now.getDate()) {
        g.strokeStyle = 'rgba(179, 38, 30, .85)';
        g.lineWidth = 3;
        g.beginPath();
        g.ellipse(x, y, 17, 14, -0.2, 0, Math.PI * 2);
        g.stroke();
      }
    }
    pin(g, w / 2, 10, 18);
  }), 12, 20, 0.2, 0.03);

  // a framed brush character over the counter: 運, luck
  const frame = box(15, 15, 1, darkWood, cx, 37, BACK + 0.5);
  frame.castShadow = false;
  onWall(sheet(12, 12, 240, (g, w, h) => {
    paper(g, w, h, '#e9e1c8');
    text(g, '運', `800 170px ${FONT.mincho}`, '#1a1612', w / 2, h / 2 + 6);
    g.fillStyle = 'rgba(179, 38, 30, .8)';
    g.fillRect(w - 52, h - 58, 26, 30);
  }), cx, 37, 1.05);

  // the "closed" sign hanging on the door, and the exit sign over it
  const closed = sheet(12, 6.4, 260, (g, w, h) => {
    g.fillStyle = '#5c4320';
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(0, 0, 0, .25)';
    for (let x = 0; x < w; x += 7) g.fillRect(x, 0, 2, h);
    text(g, 'Cerrado', `46px ${FONT.title}`, '#f1ead6', w / 2, h * 0.42);
    text(g, '本日休業', `500 20px ${FONT.mincho}`, 'rgba(241, 234, 214, .75)', w / 2, h * 0.8);
  });
  closed.position.set(DOOR.x, FLOOR + DOOR.h - 30, BACK + 2.4);
  closed.rotation.z = -0.04;
  room.add(closed);
  const exit = sheet(12, 4.2, 300, (g, w, h) => {
    g.fillStyle = '#1f9d55';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#f4fff6';
    // a running figure towards a door
    g.fillRect(16, 18, 52, h - 36);
    g.fillStyle = '#1f9d55';
    g.fillRect(24, 26, 36, h - 44);
    g.fillStyle = '#f4fff6';
    g.beginPath();
    g.arc(86, 30, 9, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 8;
    g.strokeStyle = '#f4fff6';
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(92, 44); g.lineTo(80, 66); g.lineTo(96, 80); g.lineTo(90, 96);
    g.moveTo(80, 66); g.lineTo(68, 92);
    g.moveTo(88, 50); g.lineTo(104, 58);
    g.moveTo(86, 50); g.lineTo(72, 56);
    g.stroke();
    text(g, '非常口', `800 44px ${FONT.mincho}`, '#f4fff6', 200, h / 2);
  }, { emissive: true });
  exit.position.set(DOOR.x, FLOOR + DOOR.h + 6, BACK + 1);
  room.add(exit);
  exitLight.position.set(DOOR.x, FLOOR + DOOR.h + 4, BACK + 6);

  // the clock, on the real time
  const clock = new THREE.Group();
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 5.6, 1.4, 40), darkWood);
  rim.rotation.x = Math.PI / 2;
  clock.add(rim);
  const face = sheet(9.6, 9.6, 256, (g, w) => {
    g.fillStyle = '#e8e0c8';
    g.beginPath();
    g.arc(w / 2, w / 2, w / 2, 0, Math.PI * 2);
    g.fill();
    for (let i = 1; i <= 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      text(g, String(i), `500 26px ${FONT.body}`, INK, w / 2 + Math.sin(a) * 98, w / 2 - Math.cos(a) * 98);
    }
    text(g, 'SEIKOSHA', `9px ${FONT.body}`, '#4f4737', w / 2, w / 2 + 40);
  }, { alpha: true });
  face.position.z = 0.75;
  clock.add(face);
  const hand = (len, width, mat, z) => {
    const h = new THREE.Mesh(new THREE.BoxGeometry(width, len, 0.12), mat);
    h.geometry.translate(0, len / 2 - 0.6, 0);
    h.position.z = z;
    clock.add(h);
    return h;
  };
  const inkMat = new THREE.MeshStandardMaterial({ color: 0x1d1a14, roughness: 0.5 });
  const hourHand = hand(2.8, 0.5, inkMat, 0.9);
  const minuteHand = hand(4, 0.32, inkMat, 1);
  const secondHand = hand(4.2, 0.12, new THREE.MeshStandardMaterial({ color: 0x9a2a20, roughness: 0.5 }), 1.1);
  clock.position.set(15, 40, BACK + 0.7);
  room.add(clock);
  function setClock() {
    const d = new Date();
    const s = d.getSeconds();
    const m = d.getMinutes() + s / 60;
    const h = (d.getHours() % 12) + m / 60;
    hourHand.rotation.z = -(h / 12) * Math.PI * 2;
    minuteHand.rotation.z = -(m / 60) * Math.PI * 2;
    secondHand.rotation.z = -(s / 60) * Math.PI * 2;
  }
  setClock();

  // the high window, blinds half shut against the street's light
  const WIN = { x: -58, y: 37, w: 30, h: 12 };
  box(WIN.w + 2.4, WIN.h + 2.4, 1.6, darkWood, WIN.x, WIN.y, BACK + 0.4);
  onWall(sheet(WIN.w, WIN.h, 360, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#222b33');
    sky.addColorStop(1, '#3a4956');
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    // a neon sign across the street, blurred by the glass
    g.fillStyle = 'rgba(255, 90, 120, .22)';
    g.beginPath();
    g.ellipse(w * 0.72, h * 0.55, 60, 22, 0, 0, Math.PI * 2);
    g.fill();
    for (let y = 0; y < h; y += 12) {
      g.fillStyle = '#2b2f33';
      g.fillRect(0, y, w, 8);
      g.fillStyle = 'rgba(220, 230, 240, .12)';
      g.fillRect(0, y + 7, w, 1);
    }
    g.fillStyle = '#1a1c1e';
    g.fillRect(w / 2 - 2, 0, 4, h);
  }, { emissive: true }), WIN.x, WIN.y, 1.3);
  windowLight.position.set(WIN.x, WIN.y, BACK + 4);
  windowLight.target.position.set(WIN.x + 20, FLOOR, BACK + 60);

  // a standing ashtray by the table, full
  const tray = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 22, 10), metal);
  pole.position.y = FLOOR + 11;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(4, 4.4, 1, 20), metal);
  base.position.y = FLOOR + 0.5;
  const dish = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 2.4, 1.4, 20), metal);
  dish.position.y = FLOOR + 22.6;
  const ash = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 0.3, 20), new THREE.MeshStandardMaterial({ color: 0x777068, roughness: 1 }));
  ash.position.y = FLOOR + 23.3;
  tray.add(pole, base, dish, ash);
  tray.traverse((m) => {
    if (m.isMesh) m.castShadow = true;
  });
  tray.position.set(-26, 0, -14);
  room.add(tray);

  // --------------------------------------------------- smoke and dust
  // drifting smoke in the light (img/smoke.svg)
  const smoke = [];
  if (smokeImg) {
    const [c, g] = canvas(900, 520);
    g.drawImage(smokeImg, 0, 0, 900, 520);
    const map = texture(c);
    for (let i = 0; i < 5; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: 0xffe6c4, transparent: true, depthWrite: false, opacity: 0 }));
      s.userData = { phase: i / 5, speed: 0.025 + i * 0.004, x: (i - 2) * 6, y: 10 + (i % 3) * 7, z: ((i * 7) % 5) - 2, size: 34 + (i % 3) * 8 };
      s.scale.set(s.userData.size, (s.userData.size * 520) / 900, 1);
      room.add(s);
      smoke.push(s);
    }
  }
  // dust specks, bright only inside the cone of light
  const DUST = 160;
  const dustPos = new Float32Array(DUST * 3);
  const dustCol = new Float32Array(DUST * 3);
  const dustSeed = new Float32Array(DUST);
  const coneRadius = (y) => 6.8 + ((LAMP_Y - 1 - y) / (LAMP_Y - 2)) * (27 - 6.8);
  const spawn = (i) => {
    const y = 1 + Math.random() * (LAMP_Y - 4);
    const r = Math.sqrt(Math.random()) * coneRadius(y) * 0.95;
    const a = Math.random() * Math.PI * 2;
    dustPos.set([Math.cos(a) * r, y, Math.sin(a) * r], i * 3);
    dustSeed[i] = Math.random() * 100;
  };
  for (let i = 0; i < DUST; i++) spawn(i);
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  dustGeo.setAttribute('color', new THREE.BufferAttribute(dustCol, 3));
  const [dotC, dotG] = canvas(32, 32);
  const dot = dotG.createRadialGradient(16, 16, 0, 16, 16, 16);
  dot.addColorStop(0, 'rgba(255, 255, 255, 1)');
  dot.addColorStop(1, 'rgba(255, 255, 255, 0)');
  dotG.fillStyle = dot;
  dotG.fillRect(0, 0, 32, 32);
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
    size: 0.38, map: texture(dotC), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  room.add(dust);
  function moveDust(dt, t, light) {
    for (let i = 0; i < DUST; i++) {
      const k = i * 3;
      const s = dustSeed[i];
      dustPos[k] += Math.sin(t * 0.3 + s) * dt * 0.35;
      dustPos[k + 1] += (Math.sin(t * 0.21 + s * 1.7) * 0.25 + 0.05) * dt;
      dustPos[k + 2] += Math.cos(t * 0.27 + s * 0.6) * dt * 0.35;
      const y = dustPos[k + 1];
      const r = Math.hypot(dustPos[k], dustPos[k + 2]);
      if (y < 1 || y > LAMP_Y - 2 || r > coneRadius(y)) spawn(i);
      // twinkling as they turn in the light
      const b = light * (0.35 + 0.65 * Math.max(0, Math.sin(t * 1.3 + s * 3))) * (1 - r / coneRadius(y)) * 0.9;
      dustCol[k] = b;
      dustCol[k + 1] = b * 0.86;
      dustCol[k + 2] = b * 0.66;
    }
    dustGeo.attributes.position.needsUpdate = true;
    dustGeo.attributes.color.needsUpdate = true;
  }

  // ------------------------------------------------------------- camera
  scene.fog.near = 120;
  scene.fog.far = 340;
  const view = { pos: new THREE.Vector3(...REST.pos), target: new THREE.Vector3(...REST.target), fov: REST.fov };
  world.lockView(view);
  // The table goes in the gap anchor() gives: the camera's picture is slid
  // sideways (a view offset), so the room keeps its perspective, and opens
  // wider when the gap is narrower than the table, keeping the table at the
  // same height on screen.
  const toPx = (v, w, h) => {
    v.project(camera);
    return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h];
  };
  function relayout() {
    world.fit();
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (!w || !h) return;
    camera.clearViewOffset();
    camera.position.set(...REST.pos);
    camera.lookAt(...REST.target);
    camera.updateMatrixWorld();
    const aim = (fov) => {
      camera.fov = fov;
      camera.updateProjectionMatrix();
      const edge = TABLE / 2 + 1.3;
      const [left] = toPx(new THREE.Vector3(-edge, 0, 0), w, h);
      const [right] = toPx(new THREE.Vector3(edge, 0, 0), w, h);
      return { width: right - left, at: toPx(new THREE.Vector3(0, 0, 0), w, h) };
    };
    const rest = aim(REST.fov);
    const gap = anchor();
    let fov = REST.fov;
    if (gap && gap.width < rest.width) {
      const fit = Math.tan(THREE.MathUtils.degToRad(REST.fov / 2)) * (rest.width / gap.width);
      fov = Math.min(MAX_FOV, THREE.MathUtils.radToDeg(2 * Math.atan(fit)));
    }
    const { at } = aim(fov);
    view.fov = fov;
    const y = gap && gap.y != null ? gap.y : rest.at[1];
    camera.setViewOffset(w, h, gap ? at[0] - gap.x : 0, at[1] - y, w, h);
    camera.updateProjectionMatrix();
  }
  // a resized canvas comes out blank: a still room draws itself again
  const onResize = () => {
    relayout();
    if (calm && shown) {
      frames = 0;
      world.setActive(true);
    }
  };
  window.addEventListener('resize', onResize);

  // the mouse sways the camera a little, the way a head moves
  const sway = { x: 0, y: 0, tx: 0, ty: 0 };
  const onPointer = (e) => {
    sway.tx = (e.clientX / window.innerWidth) * 2 - 1;
    sway.ty = (e.clientY / window.innerHeight) * 2 - 1;
  };
  if (!calm) window.addEventListener('pointermove', onPointer, { passive: true });

  // ---------------------------------------------------------------- loop
  const bulbGlow = lamp.bulb.material.emissiveIntensity;
  const insideGlow = lamp.inside.material.emissiveIntensity;
  const coneGlow = coneUniforms.strength.value;
  let shown = false;
  let frames = 0;
  let ready = false;
  let lastDip = -1;
  world.onTick((dt, t) => {
    const f = calm ? 1 : flicker(t);
    spot.intensity *= f; // world.js sets its tuned intensity every frame
    lamp.bulb.material.emissiveIntensity = bulbGlow * f;
    lamp.inside.material.emissiveIntensity = insideGlow * f;
    coneUniforms.strength.value = coneGlow * f;
    const dip = Math.round(Math.min(1, (1 - f) / 0.55) * 100) / 100;
    if (onDip && dip !== lastDip) onDip((lastDip = dip));
    if (!calm) {
      sway.x += (sway.tx - sway.x) * Math.min(1, dt * 1.5);
      sway.y += (sway.ty - sway.y) * Math.min(1, dt * 1.5);
      view.pos.set(
        REST.pos[0] + Math.sin(t * 0.07) * 1.6 + sway.x * 3,
        REST.pos[1] + Math.sin(t * 0.05 + 1) * 0.6 - sway.y * 1.4,
        REST.pos[2],
      );
    }
    moveDust(calm ? 0 : dt, t, f);
    for (const s of smoke) {
      const u = s.userData;
      const life = (t * u.speed + u.phase) % 1;
      s.position.set(u.x + life * 14 - 7, u.y + life * 6, u.z);
      s.material.rotation = (life - 0.5) * 0.5 + u.phase;
      s.material.opacity = Math.sin(life * Math.PI) * 0.16 * (0.4 + 0.6 * f);
    }
    setClock();
    if (!ready) {
      ready = true;
      requestAnimationFrame(() => onReady && onReady());
    }
    // a still room: a few frames for everything to settle, then nothing
    if (calm && shown && ++frames > 3) world.setActive(false);
  });

  return {
    // on screen or not: the room draws only while it is seen
    show(on) {
      shown = !!on;
      frames = 0;
      if (shown) relayout();
      world.setActive(shown);
    },
    relayout,
    destroy() {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onPointer);
      world.destroy();
    },
  };
}
