// Tōzai (東西戦, #74): what the table shows of the relief. Every seat is
// shared by a pair; one plays and the other waits on the bench watching the
// pair's hand, and they swap every few discards of the seat (view.relay,
// built in server/handler.js). Used by the game (main.js) and the lab.

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const RELAY_OPTIONS = [3, 6, 10];
export const SIDE_NAME = { E: 'Este', W: 'Oeste' };
export const SIDE_JP = { E: '東', W: '西' };
// the four pairs of the waiting room: side and number
export const PAIR_NAME = {
  E1: ['Este', 'pareja 1'], E2: ['Este', 'pareja 2'], W1: ['Oeste', 'pareja 1'], W2: ['Oeste', 'pareja 2'],
};

const discards = (n) => (n === 1 ? '1 descarte' : `${n} descartes`);

export const relayButtons = (current) => RELAY_OPTIONS.map((n) =>
  `<button type="button" class="chalk-opt" data-relay="${n}" aria-pressed="${n === current}">Cada ${n}${n === 10 ? ' <small>como en el manga</small>' : ''}</button>`).join('');

// On a rival's plaque: in how many discards the relief comes in (who, on
// hover: the plaque is narrow and the name of who plays comes first).
export function relayTag(v, abs) {
  const r = v.relay;
  if (!r) return '';
  const s = r.seats[abs];
  return `<i class="tag relay" title="Relevo: entra ${esc(s.bench)} en ${discards(s.left)}">⇄ ${s.left}</i>`;
}

// On the round chit: my side, and my turn at the seat or on the bench.
export function relayInfoHTML(v) {
  const r = v.relay;
  if (!r) return '';
  const s = r.seats[v.seat];
  const side = SIDE_NAME[v.players[v.seat].team] || '';
  const turn = v.bench
    ? `juega ${esc(v.players[v.seat].name)}, entras en ${discards(s.left)}`
    : `tu relevo, ${esc(s.bench)}, entra en ${discards(s.left)}`;
  return `<span class="relay-info${v.bench ? ' bench' : ''}">Tōzai · ${side ? `bando ${side} · ` : ''}${turn}</span>`;
}

// Over my hand while I wait on the bench (in the slot of the teammate's asks).
export function benchNoteHTML(v) {
  if (!v.relay || !v.bench) return '';
  const s = v.relay.seats[v.seat];
  return `<span class="bench-note">En la banca <i class="jp">控え</i></span><span>Juega ${esc(v.players[v.seat].name)} · entras en ${discards(s.left)}</span>`;
}

// The notice when a seat changes hands: "¡Te toca!" for me, "Entra X" for
// the others. ui.relayN is the last one told (null: a game being entered
// catches up without telling the old ones).
export function showRelayFlash(root, v, ui) {
  const r = v.relay;
  const el = root.querySelector('.relay-flash');
  if (!r || !el) return;
  const last = r.last;
  const n = last ? last.n : 0;
  if (ui.relayN === null || ui.relayN === undefined || n < ui.relayN) {
    ui.relayN = n;
    return;
  }
  if (n === ui.relayN) return;
  ui.relayN = n;
  const mine = last.seat === v.seat;
  let html;
  if (mine && !v.bench) html = `<b>¡Te toca!</b><span>Entras por ${esc(last.out)}</span><i class="jp">出番</i>`;
  else if (mine) html = `<b>Relevo</b><span>Entra ${esc(last.in)}; ahora miras desde la banca</span><i class="jp">交代</i>`;
  else html = `<b>Entra ${esc(last.in)}</b><span>por ${esc(last.out)} · ${SIDE_NAME[v.players[last.seat].team] || ''}</span><i class="jp">交代</i>`;
  el.innerHTML = html;
  el.className = `relay-flash${mine ? ' mine' : ''}`;
  void el.offsetWidth;
  el.classList.add('show');
}
