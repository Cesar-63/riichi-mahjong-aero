// Cinematics over the 3D table: a few camera shots with a film's grammar
// (close-ups, low angles, a crash zoom, cuts) for the dramatic moments of
// a hand, played by world.js (playShots) while the game itself goes on.
// For now the riichi declaration (#108), only the dramatic ones (#110,
// shared/drama.js: the player in last place, or anybody in all last): the
// player who declares raises the tile over the table and slams it down
// sideways.
//
//   1. their face, close, the camera pushing in (the 立直 card comes in);
//   2. from low on the felt, looking up at the tile held high;
//   3. down at the felt beside the pond, a crash zoom: the slam, the camera
//      trembles and the screen flashes;
//   4. a rival watching (or, without characters, the pond from above).
//
// Without characters at the table the same shots follow the tile. The server
// stops every clock meanwhile (TIMING.cinemaMs in server/handler.js), so it
// never costs anybody their time.
//
// And the blood drawing (#112): in a blood duel, when a hand's payment takes
// the player's blood, before the score sheet:
//
//   1. their face, pale, the camera pushing in (the 採血 card comes in) and
//      the screen beating with the heart;
//   2. along the tube, from the arm to the machine;
//   3. from low, up at the tank: the blood pours in;
//   4. a crash zoom onto the level where it stops: tremble, red flash and
//      the cc lost, big;
//   5. whoever took it, watching (or the table from above).
//
// The server gives the result sheet that much more time (handler.js).
//
// And the grapple (#136): a wrestler (a model with the clips for it) wins
// by ron and, before his hand is shown, gets up, grabs whoever dealt in and
// throws them down beside the table:
//
//   1. his face, as he gets up from his chair (the 投 card comes in);
//   2. the other one's face, still sitting;
//   3. from across the table: the grab and the lift, by the neck;
//   4. low on the floor, a crash zoom: the throw, tremble and flash;
//   5. from the floor, past the one lying there: he pounds his chest.
//
// When the model also has the clips for it (DIVE_CLIPS in characters.js),
// the long version instead of 5, a dive from the table like from the top
// rope:
//
//   5. from the floor: he jumps up onto the table (the tiles jump);
//   6. very low, up at him: both arms up to the crowd (¡DESDE LA MESA!);
//   7. behind him and above: crouched at the edge, the other one below;
//   8. alongside, in slow motion, speed lines: the flight, flat;
//   9. low, a crash zoom: the splash (¡PLANCHA!), dust, tremble and flash;
//  10. beside them on the floor: the count, 1, 2, 3, K.O.
//
// characters.js poses both bodies (grapple()); the server gives the result
// that much more time too (the long version's).
import { CHARACTERS, characterId } from '../shared/characters.js';

// what the card says under the name: why this riichi is a big one
const WHY = { last: 'RIICHI · VA ÚLTIMO', 'all-last': 'RIICHI · ÚLTIMA MANO' };
// the blood drawing's shots, in seconds: face, tube, pour, the level, after
export const BLOOD_SHOTS = { face: 1.4, tube: 1.15, pour: 1.25, level: 1.0, after: 1.1 };
// the grapple's shots, in seconds: getting up, the other's face, the lift,
// the throw and the chest pounding
export const GRAPPLE_SHOTS = { rise: 1.4, face: 0.9, lift: 2.35, slam: 1.15, pound: 1.9 };
// and the long one, with the dive from the table: the same first four, then
// up onto the table, to the crowd, crouched at the edge, the flight (in slow
// motion), the hit and the count
export const DIVE_SHOTS = { rise: 1.4, face: 0.8, lift: 2.1, slam: 1.15, hop: 1.25, cheer: 1.2, crouch: 0.9, fly: 1.6, hit: 0.9, count: 3.0 };
const FLOOR_Y = -20; // (world.js: the floor)
const TABLE_REACH = 22; // (every tile on the table, from its middle)

const smooth = (u) => u * u * (3 - 2 * u);
const easeOut = (u) => 1 - (1 - u) * (1 - u);
const lerp = (a, b, u) => a + (b - a) * u;

export function createCinema({ THREE, world, container }) {
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

  // ------------------------------------------------------------- the DOM
  // black bars, the title card and the flash, over the canvas (under the HUD)
  const root = document.createElement('div');
  root.className = 'cine';
  root.innerHTML = `
    <div class="cine-bar top"></div><div class="cine-bar bottom"></div>
    <div class="cine-card"><img alt=""><div class="cine-text"><b class="cine-kanji">立直</b><span class="cine-name"></span><span class="cine-sub">RIICHI</span></div></div>
    <div class="cine-pulse"></div>
    <div class="cine-drop"><b></b><span></span></div>
    <div class="cine-lines"></div><div class="cine-call"></div><div class="cine-count"></div>
    <div class="cine-flash"></div>`;
  container.appendChild(root);
  const card = root.querySelector('.cine-card');
  const img = card.querySelector('img');
  const drop = root.querySelector('.cine-drop');

  // what is playing: { t, cues, onStop }. Cues ({ at, f }, in seconds)
  // follow the table's clock (the lab's too: pause, slow motion, capture).
  let playing = null;
  const listeners = [];
  const announce = (on) => listeners.forEach((f) => f(on));
  const later = (ms, f) => playing.cues.push({ at: ms / 1000, f });
  world.onTick((dt) => {
    if (!playing) return;
    const p = playing;
    p.t += dt;
    if (p.tick) p.tick(p.t);
    for (const c of p.cues.filter((x) => x.at <= p.t)) {
      p.cues.splice(p.cues.indexOf(c), 1);
      c.f();
      if (playing !== p) return;
    }
  });

  function stop() {
    if (!playing) return;
    const { onStop } = playing;
    playing = null;
    world.stopShots();
    root.classList.remove('on', 'card', 'flash', 'blood', 'drop', 'settle', 'lines', 'call', 'count');
    if (onStop) onStop();
    announce(false);
  }
  // a click on the table skips it
  container.addEventListener('pointerdown', () => { if (playing) stop(); }, { capture: true, signal: world.signal });

  // ------------------------------------------------------------ shots
  // A close-up of a head (a world point) from the table's side: the camera
  // stands between the head and the middle of the table (never past it,
  // inside somebody across), pushing in: the picture goes from `far` to
  // `near` arm lengths high, the field of view making up for the distance.
  function faceShot(dur, getHead, arm, { far = 1.25, near = 1, roll = -0.1, side = 0.25 } = {}) {
    let head = null;
    let dir = null;
    let right = null;
    return {
      dur,
      frame(u) {
        if (!head) {
          head = getHead().clone();
          dir = V(-head.x, 0, -head.z).normalize(); // towards the middle
          right = V(0, 1, 0).cross(dir).normalize();
        }
        // it follows the head, gently (it moves; the player's own may still be loading)
        head.lerp(getHead(), 0.12);
        const high = lerp(far, near, smooth(u)) * arm;
        const d = Math.min(2.2 * arm, Math.hypot(head.x, head.z) * 0.8) * lerp(1, 0.9, smooth(u));
        const fov = THREE.MathUtils.radToDeg(2 * Math.atan(high / (2 * d)));
        // (the head bone starts at the neck: the face is a little above it)
        const pos = head.clone().addScaledVector(dir, d).addScaledVector(right, side * d * 0.4).add(V(0, 0.12 * arm, 0));
        return { pos, target: head.clone().add(V(0, 0.22 * arm, 0)), fov, roll: roll * (0.7 + 0.3 * u) };
      },
    };
  }

  // The riichi. P(x, y, z): a point in the declarer's own frame (x to their
  // right, y up, z towards them; table3d's place()). obj: the tile (on its
  // way: up, held, slammed); raise: where it is held up; landing: where it
  // lies in the pond; times (seconds from now): held (when the tile gets up
  // there), slam (when it comes down) and land; body / watcher: the
  // declarer's and a rival's { head, arm } (characters.body), or null.
  // name, character, drama ('last' or 'all-last'): for the card. onLand:
  // once the tile hits the table.
  // onStop: when it ends, however.
  function riichi({ P, obj, raise, landing, times, body, watcher, getHead, getWatcherHead, name, character, drama, onLand, onStop }) {
    stop();
    const { held, slam, land } = times;
    const shots = [];
    const tile = () => obj.position;
    // 1. the face (or the tile going up)
    if (body) shots.push(faceShot(held, getHead, body.arm));
    else {
      shots.push({
        dur: held,
        frame: (u) => ({ pos: P(lerp(-3.2, -2.4, smooth(u)), lerp(0.9, 1.4, u), lerp(5, 7.5, smooth(u))), target: tile().clone(), fov: 38, roll: 0.12 }),
      });
    }
    // 2. from low on the felt, looking up at the tile held high (and the face behind it)
    shots.push({
      dur: slam - held,
      frame(u) {
        const target = body ? raise.clone().lerp(getHead(), 0.35) : tile().clone();
        // (in front of the declarer's wall, not behind it)
        // (without characters, higher: the felt behind the tile, not the dark)
        const pos = body ? P(lerp(-4, -5.5, smooth(u)), lerp(3, 3.4, u), lerp(2.5, 2, smooth(u))) : P(lerp(-4.5, -6, smooth(u)), lerp(6.5, 7, u), lerp(1, 0, smooth(u)));
        return { pos, target, fov: lerp(50, 44, u), roll: lerp(0.18, 0.24, u) };
      },
    });
    // 3. the slam: low beside the pond, a crash zoom onto where it lands
    const after = 0.75;
    const lp = landing.clone();
    shots.push({
      dur: land - slam + after,
      frame(u) {
        const z = easeOut(Math.min(1, u * 4));
        const pos = P(lerp(7.5, 6.5, z), 2.2, lerp(3.6, 4, z)).add(lp);
        return { pos, target: lp.clone().add(V(0, 0.3, 0)), fov: lerp(52, 32, z), roll: 0.1 };
      },
    });
    // 4. somebody watching, or the pond from above
    if (watcher) shots.push(faceShot(1.0, getWatcherHead, watcher.arm, { far: 1.2, near: 1, roll: 0.07, side: -0.2 }));
    else {
      shots.push({
        dur: 1.0,
        frame: (u) => ({ pos: P(lerp(-2, 2, smooth(u)), lerp(15, 19, smooth(u)), lerp(10, 14, smooth(u))), target: lp.clone(), fov: 36, roll: lerp(0.08, 0, u) }),
      });
    }

    begin(shots, { kind: 'riichi', onStop, kanji: '立直', name, character, sub: WHY[drama] || 'RIICHI', cardOut: held });
    later(land * 1000, () => {
      world.shake(0.55);
      flashNow();
      if (onLand) onLand();
    });
  }

  // the shots play, the bars come in, then the card (out at cardOut s)
  function begin(shots, { kind, onStop, kanji, name, character, sub, cardOut }) {
    playing = { t: 0, cues: [], onStop, kind };
    world.playShots(shots, { onEnd: stop });
    announce(true);
    const id = character ? characterId(character) : null;
    const who = id && CHARACTERS.find((c) => c.id === id);
    img.src = id ? `img/personajes/${id}.png` : '';
    card.classList.toggle('no-face', !id);
    card.querySelector('.cine-kanji').textContent = kanji;
    card.querySelector('.cine-name').textContent = (who && who.name) || name || '';
    card.querySelector('.cine-sub').textContent = sub;
    root.classList.add('on');
    later(80, () => root.classList.add('card'));
    later(Math.max(200, cardOut * 1000 - 50), () => root.classList.remove('card'));
    // (the black bars leave a moment before the camera goes back)
    const total = shots.reduce((t, s) => t + s.dur, 0);
    later(total * 1000 - 250, () => root.classList.remove('on'));
  }
  function flashNow() {
    root.classList.add('flash');
    later(160, () => root.classList.remove('flash'));
  }

  // The blood drawing. parts: the player's machine (bloodmachine.js
  // parts()); body / watcher: the player's and the taker's { head, arm }
  // (characters.body), or null; getHead / getWatcherHead: where they are
  // now. lost: cc taken now; total: cc lost so far, with them; note: what
  // goes under the number (the coin zone, death). onPour(secs): the tank
  // may fill now, in that long. onStop: when it ends, however.
  function blood({ parts, body, getHead, watcher, getWatcherHead, name, character, lost, total, note, onPour, onStop }) {
    stop();
    const S = BLOOD_SHOTS;
    const shots = [];
    const up = V(0, 1, 0);
    // 1. the face (or, without one, the arm the tube goes into)
    if (body) shots.push(faceShot(S.face, getHead, body.arm, { far: 1.35, near: 0.95, roll: 0.09, side: -0.3 }));
    else {
      const a = parts.arm;
      const inward = V(-a.x, 0, -a.z).normalize();
      const right = up.clone().cross(inward).normalize();
      shots.push({
        dur: S.face,
        frame: (u) => ({
          pos: a.clone().addScaledVector(inward, lerp(6.5, 4.2, smooth(u))).addScaledVector(right, 1.6).add(V(0, lerp(2.4, 1.8, u), 0)),
          target: a.clone().add(V(0, 0.2, 0)),
          fov: 40,
          roll: lerp(0.06, 0.1, u),
        }),
      });
    }
    // 2. along the tube, from the arm (curve's end) to the machine (its start),
    // a little above it and to the table's side
    const c = parts.curve;
    const side = V(-parts.lid.x, 0, -parts.lid.z).normalize();
    shots.push({
      dur: S.tube,
      frame(u) {
        const k = lerp(0.95, 0.38, smooth(u));
        const pos = c.getPoint(k).add(V(0, 1.15, 0)).addScaledVector(side, 0.9);
        const target = c.getPoint(Math.max(0, k - 0.32)).add(V(0, 0.35, 0));
        return { pos, target, fov: 56, roll: lerp(0.16, 0.22, u) };
      },
    });
    // 3. from low, in front of the scale, up at the tank: the blood pours in
    const front = parts.front;
    const across = up.clone().cross(front).normalize();
    const mid = parts.bottom.clone().lerp(parts.top, 0.5);
    shots.push({
      dur: S.pour,
      frame(u) {
        const pos = parts.bottom.clone().addScaledVector(front, lerp(7.5, 6.2, smooth(u))).addScaledVector(across, lerp(1.6, 1.1, u)).add(V(0, -0.2, 0));
        return { pos, target: mid.clone().lerp(parts.level(), 0.35), fov: 50, roll: lerp(-0.12, -0.16, u) };
      },
    });
    // 4. the crash zoom onto the level where it stopped
    let at = null;
    shots.push({
      dur: S.level,
      frame(u) {
        if (!at) at = parts.goal();
        const z = easeOut(Math.min(1, u * 5));
        const pos = at.clone().addScaledVector(front, lerp(6, 3.4, z)).addScaledVector(across, 0.7).add(V(0, lerp(0.6, 0.25, z), 0));
        return { pos, target: at.clone(), fov: lerp(44, 26, z), roll: lerp(-0.05, 0.04, u) };
      },
    });
    // 5. whoever took it, or the table from above the machine
    if (watcher) shots.push(faceShot(S.after, getWatcherHead, watcher.arm, { far: 1.2, near: 1.02, roll: -0.06, side: 0.25 }));
    else {
      const b = parts.bottom;
      shots.push({
        dur: S.after,
        frame: (u) => ({ pos: V(b.x * 0.6, lerp(17, 20, smooth(u)), b.z * 0.9 + 4), target: V(b.x * 0.15, 0, 0), fov: 44, roll: lerp(0.05, 0, u) }),
      });
    }

    begin(shots, { kind: 'blood', onStop, kanji: '採血', name, character, sub: `SANGRE · −${lost.toLocaleString('es')} cc`, cardOut: S.face + S.tube * 0.6 });
    root.classList.add('blood');
    const pourAt = S.face + S.tube + 0.15;
    later(pourAt * 1000, () => onPour && onPour(S.pour - 0.15));
    later((S.face + S.tube + S.pour) * 1000, () => {
      world.shake(0.4);
      flashNow();
      drop.querySelector('b').textContent = `−${lost.toLocaleString('es')} cc`;
      drop.querySelector('span').textContent = note || `${total.toLocaleString('es')} cc perdidos`;
      root.classList.add('drop');
    });
    later((S.face + S.tube + S.pour + S.level) * 1000, () => root.classList.add('settle'));
  }

  // The grapple. stage: characters.grapple() (the two bodies, and where
  // things are); name, character: the wrestler's, for the card. thump(point,
  // radius, height): the tiles on the table around point jump (table3d).
  // onStop: when it ends, however.
  function grapple({ stage, name, character, thump = () => {}, onStop }) {
    stop();
    const long = stage.dives;
    const S = long ? DIVE_SHOTS : GRAPPLE_SHOTS;
    const m = stage.m;
    const up = V(0, 1, 0);
    // the shots' ends, in seconds from the start
    const ends = {};
    let at = 0;
    for (const [k, d] of Object.entries(S)) ends[k] = at += d;
    const from = (k) => ends[k] - S[k];
    // the clip's moments: the lift goes from 0.3 s to the start of the
    // throw (3.35 s), sped up; the throw at its own pace
    const LIFT = [0.3, 3.35];
    const shots = [];
    // 1. his face, getting up: from where it was, over the table, the
    // camera looks up as it rises
    let start = null;
    shots.push({
      dur: S.rise,
      frame(u) {
        const head = stage.head('w');
        if (!start) {
          const inward = V(-head.x, 0, -head.z).normalize();
          start = head.clone().addScaledVector(inward, 1.05 * m).addScaledVector(up.clone().cross(inward), 0.22 * m).add(V(0, -0.08 * m, 0));
        }
        return { pos: start.clone().add(V(0, lerp(0, 0.1, u) * m, 0)), target: head.clone().add(V(0, 0.1 * m, 0)), fov: lerp(40, 50, smooth(u)), roll: lerp(0.06, 0.12, u) };
      },
    });
    // 2. the other one's face
    shots.push(faceShot(S.face, () => stage.head('v'), stage.arm('v'), { far: 1.1, near: 0.95, roll: -0.12, side: -0.25 }));
    // 3. from across the table, a little low: the grab and the lift
    const mid = stage.spot.clone().lerp(stage.wAt, 0.5);
    shots.push({
      dur: S.lift,
      frame(u) {
        const pos = stage.out.clone().multiplyScalar(lerp(-13, -9, smooth(u))).addScaledVector(stage.along, 5).add(V(0, lerp(4, 6, u), 0));
        const target = mid.clone().addScaledVector(stage.along, 0.3 * m).add(V(0, lerp(1.2, 1.55, smooth(u)) * m, 0));
        return { pos, target, fov: lerp(70, 63, u), roll: lerp(-0.06, -0.1, u) };
      },
    });
    // 4. low on the floor, on the side where the head lands: the throw
    const land = stage.landing;
    shots.push({
      dur: S.slam,
      frame(u) {
        const z = easeOut(Math.min(1, Math.max(0, (u - 0.15) * 3)));
        const pos = land.clone().addScaledVector(stage.along, lerp(1.6, 1.25, z) * m).addScaledVector(stage.out, -0.25 * m).add(V(0, 0.22 * m, 0));
        const target = land.clone().addScaledVector(stage.along, -0.25 * m).add(V(0, lerp(0.7, 0.2, z) * m, 0));
        return { pos, target, fov: lerp(58, 36, z), roll: 0.12 };
      },
    });
    if (!long) {
      // 5. from the floor past the one lying there, up at him
      shots.push({
        dur: S.pound,
        frame(u) {
          const pos = land.clone().addScaledVector(stage.along, lerp(0.95, 0.85, smooth(u)) * m).addScaledVector(stage.out, -0.4 * m).add(V(0, 0.25 * m, 0));
          const target = stage.wAt.clone().add(V(0, lerp(1.15, 1.25, smooth(u)) * m, 0));
          return { pos, target, fov: lerp(52, 48, smooth(u)), roll: lerp(-0.1, -0.05, u) };
        },
      });
    } else {
      const { perch, chest, dir } = stage;
      const side = up.clone().cross(dir).normalize();
      const P = (base, f, s, h) => base.clone().addScaledVector(dir, f * m).addScaledVector(side, s * m).add(V(0, h * m, 0));
      // 5. from the floor past the one lying there: up onto the table
      shots.push({
        dur: S.hop,
        frame(u) {
          const target = stage.wAt.clone().lerp(perch, smooth(Math.min(1, u * 1.3))).add(V(0, lerp(1.0, 1.55, smooth(u)) * m, 0));
          return { pos: P(chest, 0.8, 0.7, 0.35), target, fov: 52, roll: -0.06 };
        },
      });
      // 6. very low, by the one on the floor: up at him on the table, the
      // lamp behind him
      shots.push({
        dur: S.cheer,
        frame: (u) => ({ pos: P(chest, lerp(0.5, 0.42, u), 0.32, 0.14), target: P(perch, 0, 0, lerp(1.6, 1.8, smooth(u))), fov: lerp(66, 60, smooth(u)), roll: -0.12 }),
      });
      // 7. behind him and above, down past him at the one on the floor
      shots.push({
        dur: S.crouch,
        frame: (u) => ({ pos: P(perch, lerp(-2.2, -1.9, u), 1.1, lerp(2.3, 2.1, smooth(u))), target: P(perch.clone().lerp(chest, 0.25), 0, 0, lerp(0.8, 1.1, smooth(u))), fov: lerp(62, 58, smooth(u)), roll: 0.05 }),
      });
      // 8. the flight, in slow motion: alongside him, low
      const half = perch.clone().lerp(chest, 0.5).setY(chest.y);
      shots.push({
        dur: S.fly,
        frame: (u) => ({ pos: P(half, lerp(-0.3, 0.15, u), 2.4, lerp(1.0, 0.5, u)), target: stage.hips(), fov: lerp(62, 52, u), roll: lerp(0.04, -0.04, u) }),
      });
      // 9. the hit: low on the floor, a crash zoom
      shots.push({
        dur: S.hit,
        frame(u) {
          const z = easeOut(Math.min(1, u * 4));
          return { pos: P(chest, -0.2, 0, 0.45).addScaledVector(stage.along, lerp(2.5, 2.0, z) * m), target: chest.clone().add(V(0, 0.25 * m, 0)), fov: lerp(60, 44, z), roll: 0.1 };
        },
      });
      // 10. the count, on the floor beside them
      shots.push({
        dur: S.count,
        frame: (u) => ({ pos: P(chest, 1.6, 0.3, 1.0).addScaledVector(stage.along, -2.0 * m), target: chest.clone().add(V(0, 0.15 * m, 0)), fov: lerp(52, 46, smooth(u)), roll: lerp(-0.05, -0.1, u) }),
      });
    }

    begin(shots, { kind: 'grapple', onStop, kanji: '投', name, character, sub: 'RON · ¡LLAVE!', cardOut: S.rise });
    const lift = (t) => lerp(LIFT[0], LIFT[1], (t - ends.face) / S.lift);
    playing.tick = (t) => {
      if (t < ends.rise) stage.rise(1.1 + t * 1.55);
      else if (t < ends.face) stage.ready(LIFT[0]);
      else if (t < ends.lift) stage.wrestle(lift(t));
      else if (t < ends.slam) stage.wrestle(LIFT[1] + (t - ends.lift));
      else if (!long) stage.pound(0.6 + (t - ends.slam) * 1.25);
      else if (t < ends.hop) stage.hop(0.3 + (t - from('hop')) * 1.05);
      else if (t < ends.cheer) stage.cheer(0.15 + (t - from('cheer')) * 1.1);
      else if (t < ends.crouch) stage.crouch(0.4 + (t - from('crouch')) * 1.28);
      else if (t < ends.fly) stage.fly((t - from('fly')) / S.fly);
      else stage.pin(t - ends.fly);
    };
    playing.tick(0);
    // the hand at the neck, and the throw hitting the floor
    later((ends.face + (0.65 - LIFT[0]) / ((LIFT[1] - LIFT[0]) / S.lift)) * 1000, () => world.shake(0.15));
    later((ends.lift + 0.25) * 1000, () => {
      world.shake(0.9);
      flashNow();
      dust(land, 1);
      if (long) call('¡AZOTE!');
    });
    if (!long) return;
    // up on the table: the tiles jump
    later((from('hop') + (1.1 - 0.3) / 1.05) * 1000, () => {
      world.shake(0.35);
      thump(stage.perch, 9, 1.4);
    });
    later((from('cheer') + 0.35) * 1000, () => call('¡DESDE LA MESA!'));
    later(from('fly') * 1000, () => {
      thump(stage.perch, 7, 0.9);
      root.classList.add('lines');
    });
    later(ends.fly * 1000, () => {
      root.classList.remove('lines');
      world.shake(1.3);
      flashNow();
      dust(stage.chest, 1.5);
      call('¡PLANCHA!');
    });
    // the count, the floor slapped: one, two, three
    ['1', '2', '3'].forEach((n, i) => later((ends.hit + 0.35 + i * 0.7) * 1000, () => {
      count(n);
      world.shake(0.3);
      thump(V(0, 0, 0), TABLE_REACH, 0.5);
    }));
    later((ends.hit + 0.35 + 3 * 0.7) * 1000, () => {
      count('K.O.', true);
      flashNow();
    });
  }
  // the name of a move, big, across the lower third
  function call(text) {
    const el = root.querySelector('.cine-call');
    el.textContent = text;
    root.classList.remove('call');
    void el.offsetWidth; // (again from the start)
    root.classList.add('call');
  }
  // the count in the middle: a number, or the end (ko)
  function count(text, ko = false) {
    const el = root.querySelector('.cine-count');
    el.textContent = text;
    el.classList.toggle('ko', ko);
    root.classList.remove('count');
    void el.offsetWidth;
    root.classList.add('count');
  }
  // a ring of dust on the floor where something hit it
  const dusts = [];
  const dustMat = new THREE.MeshBasicMaterial({ color: 0xcdb894, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  const dustGeo = new THREE.RingGeometry(0.55, 1, 40).rotateX(-Math.PI / 2);
  function dust(point, size) {
    const mesh = new THREE.Mesh(dustGeo, dustMat.clone());
    mesh.position.set(point.x, FLOOR_Y + 0.2, point.z);
    world.scene.add(mesh);
    dusts.push({ mesh, t: 0, size });
  }
  world.onTick((dt) => {
    for (const d of [...dusts]) {
      d.t += dt;
      const u = d.t / 0.8;
      d.mesh.scale.setScalar(lerp(3, 16, easeOut(Math.min(1, u))) * d.size);
      d.mesh.material.opacity = 0.55 * (1 - Math.min(1, u));
      if (u >= 1 || !playing) {
        d.mesh.removeFromParent();
        d.mesh.material.dispose();
        dusts.splice(dusts.indexOf(d), 1);
      }
    }
  });

  return {
    riichi,
    blood,
    grapple,
    stop,
    active: () => !!playing,
    // what is playing: 'riichi', 'blood', 'grapple' or null
    kind: () => (playing ? playing.kind : null),
    // listeners hear true when a cinematic starts and false when it ends
    onChange: (f) => listeners.push(f),
  };
}
