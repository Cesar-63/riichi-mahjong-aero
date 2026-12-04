// The reports' reading room (reportes.html, #121): the list of what the
// players sent with the red sign, and each report with its screenshot,
// the game's state, a replay of its last moments in the lab and a
// ready-made text for a GitHub issue. Needs the server's REPORTS_KEY
// (none with npm run dev).
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const when = (t) => new Date(t).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' });

let key = sessionStorage.getItem('mj.reportsKey') || '';
let current = null;

async function call(op, extra = {}) {
  const res = await fetch('/api/report', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ op, key, ...extra }),
  });
  const data = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
  if (data.error) throw new Error(data.error);
  return data;
}

const msg = (t) => { $('#rp-msg').textContent = t; };

async function loadList(select) {
  msg('Cargando…');
  try {
    const { reports } = await call('list');
    sessionStorage.setItem('mj.reportsKey', key);
    msg(reports.length ? `${reports.length} reporte${reports.length === 1 ? '' : 's'}` : '');
    $('#rp-list').innerHTML = reports.length ? reports.map((r) => `
      <li><button class="rp-card" type="button" data-id="${esc(r.id)}" aria-current="${r.id === select}">
        ${r.image ? '<span class="cam" title="Con pantallazo">pantallazo</span>' : ''}
        <span class="when">${esc(when(r.at))}</span>
        <div class="who">${esc(r.nick || 'Anónimo')}<small>${esc([r.screen, r.hand].filter(Boolean).join(' · '))}</small></div>
        <p>${esc(r.text)}</p>
      </button></li>`).join('') : '<li class="rp-empty">No hay reportes.</li>';
    if (select && reports.some((r) => r.id === select)) show(select);
  } catch (e) {
    msg(e.message);
    $('#rp-list').innerHTML = '';
  }
}

async function show(id) {
  for (const b of document.querySelectorAll('.rp-card')) b.setAttribute('aria-current', String(b.dataset.id === id));
  const box = $('#rp-detail');
  box.classList.remove('hidden');
  box.innerHTML = '<p>Cargando…</p>';
  try {
    const { report } = await call('get', { id });
    current = report;
    box.innerHTML = detailHTML(report);
    history.replaceState(null, '', `#${id}`);
  } catch (e) {
    box.innerHTML = `<p>${esc(e.message)}</p>`;
  }
}

function handOf(r) {
  const v = r.client && r.client.view;
  if (!v || typeof v.round !== 'number') return null;
  return `${['Este', 'Sur', 'Oeste', 'Norte'][v.round] || '?'} ${v.kyokuNum + 1}${v.honba ? ` · ${v.honba} honba` : ''} · quedan ${v.wallLeft} · fase ${v.phase}`;
}

function detailHTML(r) {
  const c = r.client || {};
  const page = c.page || {};
  const views = replaySteps(r);
  const rows = [
    ['Fecha', when(r.at)],
    ['Nick', r.nick || 'Anónimo'],
    ['Pantalla', r.screen],
    ['Sala', r.room],
    ['Mano', handOf(r)],
    ['Modo', c.mode],
    ['Navegador', page.userAgent],
    ['Pantalla del navegador', page.viewport ? `${page.viewport.join(' × ')} · densidad ${page.pixelRatio}` : null],
    ['Hora local', page.localTime],
    ['Página abierta hace', page.secondsOpen != null ? `${page.secondsOpen} s` : null],
    ['Navegador (etiqueta)', r.reporter],
    ['Pantallazo', c.shot ? `${c.shot.kind === 'pestaña' ? 'captura exacta de la pestaña' : 'la mesa (sin el HTML)'} · ${c.shot.width} × ${c.shot.height}` : 'no'],
  ].filter(([, v]) => v != null && v !== '');
  const json = (title, o) => (o ? `<details><summary>${title}</summary><pre>${esc(JSON.stringify(o, null, 2))}</pre></details>` : '');
  return `
    <h2>Reporte <span class="jp">${esc(r.id)}</span></h2>
    <div class="rp-tools">
      ${views.length ? '<button class="paper" type="button" data-act="lab" title="Repite en el laboratorio las últimas vistas que recibió el jugador">Ver en el laboratorio</button>' : ''}
      <button class="paper" type="button" data-act="issue" title="Copia un texto listo para un issue de GitHub">Copiar como issue</button>
      <button class="paper" type="button" data-act="json">Descargar JSON</button>
      <button class="paper danger" type="button" data-act="delete">Borrar</button>
    </div>
    <p class="obs">${esc(r.text)}</p>
    ${r.image ? `<a href="${esc(r.image)}" target="_blank" rel="noopener" title="Abrir en grande"><img class="shot" src="${esc(r.image)}" alt="Pantallazo del reporte"></a>` : ''}
    <dl>${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    ${c.playLog && c.playLog.length ? `<h3>Últimas jugadas</h3><ol>${c.playLog.map((l) => `<li>${esc(l)}</li>`).join('')}</ol>` : ''}
    ${c.errors && c.errors.length ? `<h3>Errores del navegador</h3><ul>${c.errors.map((e) => `<li><b>${esc(e.kind)}</b> (a los ${e.t} s): <code>${esc(e.msg)}</code></li>`).join('')}</ul>` : '<h3>Errores del navegador</h3><p>Ninguno.</p>'}
    ${[c.hudText, c.modalText, c.lobbyText, c.cityText].some(Boolean) ? `<h3>Lo que decía la pantalla</h3><pre>${esc([c.hudText, c.modalText, c.lobbyText, c.cityText].filter(Boolean).join('\n\n---\n\n'))}</pre>` : ''}
    <h3>Estado</h3>
    ${json('Vista del jugador (lo que le mandó el servidor)', c.view)}
    ${json('Sala del servidor (completa, sin tokens)', r.server)}
    ${json('Sala de espera', c.lobby)}
    ${json('Ciudad', c.city)}
    ${json('Opciones y configuración', { options: c.options, ui: c.ui, settings: c.settings })}
    ${json('Todo el reporte', { ...r, image: r.image ? '(imagen aparte)' : null })}`;
}

// The last views the player got, as a lab scene (lab.js reads it with ?reporte)
function replaySteps(r) {
  const c = r.client || {};
  const recent = (c.recentViews || []).filter((s) => s && s.view && s.view.players);
  if (recent.length) return recent.map((s) => ({ at: s.at - recent[0].at, view: s.view }));
  return c.view && c.view.players ? [{ at: 0, view: c.view }] : [];
}

function issueText(r) {
  const c = r.client || {};
  const page = c.page || {};
  const lines = [
    `Reporte enviado desde el juego (\`${r.id}\`).`,
    '',
    '## Qué pasó',
    '',
    r.text.split('\n').map((l) => `> ${l}`).join('\n'),
    '',
    '## Dónde',
    '',
    `- Fecha: ${when(r.at)}`,
    `- Jugador: ${r.nick || 'anónimo'}`,
    `- Pantalla: ${r.screen || '?'}${handOf(r) ? ` · ${handOf(r)}` : ''}`,
    `- Navegador: ${page.userAgent || '?'} · ${page.viewport ? page.viewport.join('×') : '?'}`,
  ];
  if (c.playLog && c.playLog.length) lines.push('', '## Últimas jugadas', '', ...c.playLog.slice(-12).map((l) => `- ${l}`));
  if (c.errors && c.errors.length) lines.push('', '## Errores del navegador', '', '```', ...c.errors.slice(-8).map((e) => `[${e.kind} ${e.t}s] ${e.msg}`), '```');
  lines.push('', `El estado completo y el pantallazo están en /reportes.html#${r.id}.`);
  return lines.join('\n');
}

$('#rp-detail').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]');
  if (!b || !current) return;
  const r = current;
  if (b.dataset.act === 'lab') {
    const steps = replaySteps(r);
    const length = steps[steps.length - 1].at + 5000;
    localStorage.setItem('lab.reportScene', JSON.stringify({ id: `reporte-${r.id}`, name: `Reporte ${r.id}`, note: r.text.slice(0, 200), steps, length }));
    window.open('lab.html?reporte', '_blank');
  } else if (b.dataset.act === 'issue') {
    await navigator.clipboard.writeText(issueText(r)).then(() => msg('Texto del issue copiado.'), () => msg('No se pudo copiar.'));
  } else if (b.dataset.act === 'json') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(r, null, 2)], { type: 'application/json' }));
    a.download = `reporte-${r.id}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  } else if (b.dataset.act === 'delete') {
    if (!confirm('¿Borrar este reporte?')) return;
    try {
      await call('delete', { id: r.id });
      current = null;
      $('#rp-detail').classList.add('hidden');
      history.replaceState(null, '', location.pathname);
      loadList();
    } catch (err) {
      msg(err.message);
    }
  }
});

$('#rp-list').addEventListener('click', (e) => {
  const b = e.target.closest('.rp-card');
  if (b) show(b.dataset.id);
});
$('#rp-key-form').addEventListener('submit', (e) => {
  e.preventDefault();
  key = $('#rp-key').value;
  loadList();
});
$('#rp-key').value = key;
// with no key the server answers only in local development: try anyway
loadList(location.hash.slice(1) || null);
