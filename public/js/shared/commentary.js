// What the commentator (the town's black cat) says while a game is watched
// (#67): lines written by hand, filled with the numbers the server worked
// out (server/engine/analysis.js, and Mortal's opinion when there is one,
// server/engine/mortal/review.js). The lines only word the numbers; they
// never work anything out. Plain data, no DOM, so the tests can read it.
import { tileLabel } from './playlog.js';

const SHANTEN = (n) => (n < 0 ? 'con la mano hecha' : n === 0 ? 'en tenpai' : n === 1 ? 'a una ficha de tenpai' : `a ${n} fichas de tenpai`);
const DANGER = ['segura', 'casi segura', 'poco peligrosa', 'peligrosa', 'muy peligrosa'];
const SUITS = ['manzu', 'pinzu', 'souzu'];
const YAKU = {
  riichi: 'riichi',
  tanyao: 'tanyao',
  haku: 'haku',
  hatsu: 'hatsu',
  chun: 'chun',
  seatWind: 'su viento',
  roundWind: 'el viento de la ronda',
  honitsu: 'honitsu',
  chinitsu: 'chinitsu',
  toitoi: 'toitoi',
  chiitoitsu: 'chiitoitsu',
  ittsu: 'ittsu',
  sanshoku: 'sanshoku',
};
const CALLS = { chi: 'chi', pon: 'pon', minkan: 'kan' };

// a tile type (0..33) by name: 5筒, 中
export const typeLabel = (t) => tileLabel(t * 4 + 1);

// a mjai tile name (Mortal's): 5m, 5pr, E
const HONORS = ['E', 'S', 'W', 'N', 'P', 'F', 'C'];
export function paiLabel(pai) {
  const h = HONORS.indexOf(pai);
  if (h >= 0) return typeLabel(27 + h);
  const t = 'mps'.indexOf(pai[1]) * 9 + Number(pai[0]) - 1;
  return `${typeLabel(t)}${pai.endsWith('r') ? ' rojo' : ''}`;
}

export function yakuLabel(y) {
  const name = YAKU[y.key] || y.key;
  return y.suit !== undefined && ['honitsu', 'chinitsu', 'ittsu'].includes(y.key) ? `${name} de ${SUITS[y.suit]}` : name;
}

const list = (items) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`);

// Mortal's move, worded: "5筒", "riichi", "pasar"
export function mortalMove(d) {
  if (d.kind === 'discard') return paiLabel(d.pai);
  return { riichi: 'riichi', chi: 'chi', pon: 'pon', kan: 'kan', hora: 'ganar', ryukyoku: 'cortar la mano (kyuushu)', pass: 'dejarla pasar' }[d.kind] || d.kind;
}

// How big a loss in Mortal's values is, in words.
export function lossWord(loss) {
  if (loss < 0.05) return null;
  if (loss < 0.5) return 'por muy poco';
  if (loss < 2) return 'por algo';
  if (loss < 5) return 'por bastante';
  return 'por mucho';
}

const missing = (n) => (n === 1 ? 'le falta 1' : `le faltan ${n}`);

// The yaku a hand has made and the ones it can still go for (riichi apart:
// it is said by the shanten)
function yakuLines(yaku = []) {
  const out = [];
  const made = yaku.filter((y) => y.key !== 'riichi' && y.need === 0);
  const near = yaku.filter((y) => y.key !== 'riichi' && y.need > 0).slice(0, 3);
  if (made.length) out.push({ kind: 'yaku', text: `Ya tiene ${list(made.map(yakuLabel))}.` });
  if (near.length) out.push({ kind: 'yaku', text: `Puede ir a ${list(near.map((y) => `${yakuLabel(y)} (${missing(y.need)})`))}.` });
  return out;
}

// The lines of one move's comment: [{ kind, text }]. names: the four names.
// mortal (optional): Mortal's opinion of that decision, its moves described
// ({ actual, best, loss, options: [{ move, loss }] }).
export function moveLines(c, names, mortal = null) {
  const out = [];
  if (c) {
    const who = names[c.seat];
    if (c.forced) {
      out.push({ kind: 'move', text: `${who} está en riichi: tira ${tileLabel(c.tile)}, la que robó.` });
    } else if (c.kind === 'discard' || c.kind === 'riichi') {
      const tile = tileLabel(c.tile);
      const verb = c.kind === 'riichi' ? 'declara riichi con' : 'descarta';
      out.push({ kind: 'move', text: `${who} ${verb} ${tile} y queda ${SHANTEN(c.chosen.shanten)}${c.useful && c.chosen.shanten >= 0 ? `, con ${c.useful.total} fichas útiles vivas` : ''}.` });
      const best = c.best;
      if (best && (best.shanten < c.chosen.shanten || best.useful - c.chosen.useful >= 4)) {
        out.push({ kind: 'efficiency', text: `Lo más eficiente era ${typeLabel(best.t)}: ${SHANTEN(best.shanten)} y ${best.useful} útiles.` });
      }
      if (c.threats.length) {
        const rivals = list(c.threats.map((x) => names[x.seat]));
        out.push({ kind: c.chosen.danger >= 3 ? 'danger' : 'safe', text: `Contra ${rivals}, ${tile} era ${DANGER[c.chosen.danger]}.` });
        if (c.chosen.danger >= 3 && c.safest && c.safest.danger < c.chosen.danger) {
          out.push({ kind: 'danger', text: `Tenía ${typeLabel(c.safest.t)}, ${DANGER[c.safest.danger]}.` });
        }
      }
      out.push(...yakuLines(c.yaku));
    } else if (c.kind === 'call') {
      out.push({ kind: 'move', text: `${who} hace ${CALLS[c.call] || c.call}${c.yaku && c.yaku.length ? `, pensando en ${yakuLabel(c.yaku[0])}` : ''}.` });
    } else if (c.kind === 'pass' && c.missedRon) {
      out.push({ kind: 'danger', text: `¡${who} podía ganar con ${tileLabel(c.tile)} y la dejó pasar!` });
    }
  }
  if (mortal) {
    const word = lossWord(mortal.loss);
    if (!word) out.push({ kind: 'mortal', text: `Mortal habría hecho lo mismo: ${mortalMove(mortal.best)}.` });
    else out.push({ kind: 'mortal', text: `Mortal prefería ${mortalMove(mortal.best)}; ${mortalMove(mortal.actual)} pierde ${word} (${mortal.loss.toFixed(2)}).` });
  }
  return out;
}

// The facts of a hand, for its summary: per seat, the discards made, the
// less efficient ones, the dangerous ones against a threat, the wins let
// go and (with Mortal) the moves that lost a lot; and how it ended.
export function handFacts(steps, names, result, mortal = {}) {
  const seats = names.map((name) => ({ name, discards: 0, slow: 0, risky: 0, missed: 0, mortalBig: 0, mortalSame: 0, mortalDecisions: 0 }));
  for (const s of steps) {
    const c = s.comment;
    if (!c) continue;
    const p = seats[c.seat];
    if ((c.kind === 'discard' || c.kind === 'riichi') && !c.forced) {
      p.discards++;
      if (c.best && (c.best.shanten < c.chosen.shanten || c.best.useful - c.chosen.useful >= 4)) p.slow++;
      if (c.threats.length && c.chosen.danger >= 3) p.risky++;
    }
    if (c.kind === 'pass' && c.missedRon) p.missed++;
  }
  for (const [seat, decisions] of Object.entries(mortal)) {
    const p = seats[seat];
    for (const d of decisions) {
      p.mortalDecisions++;
      if (d.loss < 0.05) p.mortalSame++;
      if (d.loss >= 2) p.mortalBig++;
    }
  }
  const end = !result ? null : result.type === 'agari'
    ? { type: 'agari', wins: result.wins.map((w) => ({ winner: names[w.seat], from: w.tsumo ? null : names[w.from], points: w.points, han: w.han, fu: w.fu, label: w.label || null })) }
    : { type: 'draw', reason: result.reason, tenpai: (result.tenpai || []).map((x) => names[x]) };
  return { seats, end };
}

// The hand's summary in written lines (the version without a language model).
export function summaryLines(facts) {
  const out = [];
  const e = facts.end;
  if (e && e.type === 'agari') {
    for (const w of e.wins) out.push(`${w.winner} gana ${w.from ? `por ron a ${w.from}` : 'por tsumo'}: ${w.points} puntos${w.label ? ` (${w.label})` : ''}, ${w.han} han${w.fu ? ` y ${w.fu} fu` : ''}.`);
  } else if (e) {
    out.push(e.tenpai.length ? `Empate: en tenpai ${list(e.tenpai)}.` : 'Empate, nadie en tenpai.');
  }
  const slow = facts.seats.filter((p) => p.slow);
  if (slow.length) out.push(`Descartes poco eficientes: ${list(slow.map((p) => `${p.name} (${p.slow})`))}.`);
  const risky = facts.seats.filter((p) => p.risky);
  if (risky.length) out.push(`Descartes peligrosos contra un riichi o una mano abierta: ${list(risky.map((p) => `${p.name} (${p.risky})`))}.`);
  for (const p of facts.seats.filter((x) => x.missed)) out.push(`${p.name} dejó pasar un ron.`);
  for (const p of facts.seats.filter((x) => x.mortalDecisions)) {
    out.push(`${p.name} jugó como Mortal en ${p.mortalSame} de ${p.mortalDecisions} decisiones${p.mortalBig ? `, con ${p.mortalBig} errores grandes` : ''}.`);
  }
  if (out.length === 1) out.push('Una mano sin errores claros.');
  return out;
}
