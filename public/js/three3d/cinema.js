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
// characters.js poses both bodies (grapple()); the server gives the result
// that much more time too.
import { CHARACTERS, characterId } from '../shared/characters.js';

// what the card says under the name: why this riichi is a big one
const WHY = { last: 'RIICHI · VA ÚLTIMO', 'all-last': 'RIICHI · ÚLTIMA MANO' };
// the blood drawing's shots, in seconds: face, tube, pour, the level, after
export const BLOOD_SHOTS = { face: 1.4, tube: 1.15, pour: 1.25, level: 1.0, after: 1.1 };
// the grapple's shots, in seconds: getting up, the other's face, the lift,
// the throw and the chest pounding
export const GRAPPLE_SHOTS = { rise: 1.4, face: 0.9, lift: 2.35, slam: 1.15, pound: 1.9 };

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
    root.classList.remove('on', 'card', 'flash', 'blood', 'drop', 'settle');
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
  // things are); name, character: the wrestler's, for the card. onStop:
  // when it ends, however.
  function grapple({ stage, name, character, onStop }) {
    stop();
    const S = GRAPPLE_SHOTS;
    const m = stage.m;
    const T1 = S.rise;
    const T2 = T1 + S.face;
    const T3 = T2 + S.lift;
    const T4 = T3 + S.slam;
    // the clip's moments: the lift goes from 0.3 s to the start of the
    // throw (3.35 s), sped up; the throw at its own pace
    const LIFT = [0.3, 3.35];
    const lift = (t) => lerp(LIFT[0], LIFT[1], (t - T2) / S.lift);
    const shots = [];
    // 1. his face, getting up: from where it was, over the table, the
    // camera looks up as it rises
    let from = null;
    shots.push({
      dur: S.rise,
      frame(u) {
        const head = stage.head('w');
        if (!from) {
          const inward = V(-head.x, 0, -head.z).normalize();
          from = head.clone().addScaledVector(inward, 1.05 * m).addScaledVector(V(0, 1, 0).cross(inward), 0.22 * m).add(V(0, -0.08 * m, 0));
        }
        return { pos: from.clone().add(V(0, lerp(0, 0.1, u) * m, 0)), target: head.clone().add(V(0, 0.1 * m, 0)), fov: lerp(40, 50, smooth(u)), roll: lerp(0.06, 0.12, u) };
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
    // 5. from the floor past the one lying there, up at him
    shots.push({
      dur: S.pound,
      frame(u) {
        const pos = land.clone().addScaledVector(stage.along, lerp(0.95, 0.85, smooth(u)) * m).addScaledVector(stage.out, -0.4 * m).add(V(0, 0.25 * m, 0));
        const target = stage.wAt.clone().add(V(0, lerp(1.15, 1.25, smooth(u)) * m, 0));
        return { pos, target, fov: lerp(52, 48, smooth(u)), roll: lerp(-0.1, -0.05, u) };
      },
    });

    begin(shots, { kind: 'grapple', onStop, kanji: '投', name, character, sub: 'RON · ¡LLAVE!', cardOut: S.rise });
    playing.tick = (t) => {
      if (t < T1) stage.rise(1.1 + t * 1.55);
      else if (t < T2) stage.ready(LIFT[0]);
      else if (t < T3) stage.wrestle(lift(t));
      else if (t < T4) stage.wrestle(LIFT[1] + (t - T3));
      else stage.pound(0.6 + (t - T4) * 1.25);
    };
    playing.tick(0);
    // the hand at the neck, and the throw hitting the floor
    later((T2 + (0.65 - LIFT[0]) / ((LIFT[1] - LIFT[0]) / S.lift)) * 1000, () => world.shake(0.15));
    later((T3 + 0.25) * 1000, () => {
      world.shake(0.9);
      flashNow();
    });
  }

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
