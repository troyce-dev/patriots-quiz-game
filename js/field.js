/* Draws the ballpark, the players, the zones, and handles dragging and play animation. */
const Field = (() => {
  const E = Engine, NS = 'http://www.w3.org/2000/svg';
  const svg = document.getElementById('field'), readout = document.getElementById('readout');
  const el = (tag, at = {}, parent) => { const n = document.createElementNS(NS, tag); for (const k in at) n.setAttribute(k, at[k]); if (parent) parent.appendChild(n); return n; };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let L = {}, men = {}, runners = {}, ball, S = null, cb = {}, zonesNow = [], mode = 'off', scale = 2, drag = null, rows = null, run = 0, slow = false, pickMove = null, pickThrow = null;

  /* ---- ballpark ---- */
  function arc(k, n = 40) {
    const pts = [];
    for (let i = 0; i <= n; i++) { const a = Math.PI * (0.25 + 0.5 * i / n), r = (246 + 34 * Math.sin((a - Math.PI / 4) * 2)) * k; pts.push(`${(Math.cos(a) * r).toFixed(1)} ${(-Math.sin(a) * r).toFixed(1)}`); }
    return pts;
  }
  function park() {
    const wall = arc(1), foul = 'L-184 -150 Q-150 -40 -72 34 Q-40 48 0 48 Q40 48 72 34 Q150 -40 184 -150Z';
    const ground = `M${wall.join('L')}${foul}`, track = arc(0.945);
    let crowd = '';
    for (let i = 0; i < 520; i++) {
      const h = E.hash('fan' + i), x = -190 + h % 380, y = -312 + (h >>> 9) % 200, hue = ['#d7263d', '#f7f3e6', '#7fa7d9', '#e8b04a', '#c4d6c8', '#a9583a'][h % 6];
      crowd += `<circle cx="${x}" cy="${y}" r="1.7" fill="${hue}" opacity=".5"/>`;
    }
    svg.innerHTML = `<defs>
      <clipPath id="cg"><path d="${ground}"/></clipPath>
      <clipPath id="cf"><path d="M0 0L-190 -190V-312H190V-190Z"/></clipPath>
      <linearGradient id="gg" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#5aa845"/><stop offset="1" stop-color="#3b8a3c"/></linearGradient>
      <linearGradient id="gs" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#061d15"/><stop offset="1" stop-color="#123b2c"/></linearGradient>
    </defs>
    <rect x="-190" y="-312" width="380" height="362" fill="url(#gs)"/><g>${crowd}</g>
    <path d="${ground}" fill="url(#gg)"/>
    <g clip-path="url(#cg)">
      ${Array.from({ length: 9 }, (_, i) => `<circle r="${40 + i * 32}" fill="none" stroke="#fff" stroke-opacity=".055" stroke-width="16"/>`).join('')}
      <path d="M${wall.join('L')}L${track.slice().reverse().join('L')}Z" fill="#b9743f"/>
      <g clip-path="url(#cf)"><circle cy="-60.5" r="96" fill="#c5814f"/></g>
      <path d="M0 6L-73 -63.6L-60 -74L0 -14L60 -74L73 -63.6Z" fill="#c5814f"/>
      <circle r="19" fill="#c5814f"/>
      <path d="M0 -17Q5 -19 9 -15L52 -58Q57 -63.6 52 -69L6 -115Q0 -121 -6 -115L-52 -69Q-57 -63.6 -52 -58L-9 -15Q-5 -19 0 -17Z" fill="#55a343"/>
      <circle cy="-60.5" r="10" fill="#c5814f"/><circle cy="-61.5" r="6" fill="#d69560"/><rect x="-3" y="-61.6" width="6" height="1.6" fill="#fff"/>
      <path d="M-5 -5L-173 -173M5 -5L173 -173" stroke="#fff" stroke-width="1.5"/>
      <path d="M-11 5V-6H-4.500V5ZM4.500 5V-6H11V5Z" fill="none" stroke="#fff" stroke-width=".8"/>
    </g>
    <path d="M${wall.join('L')}" fill="none" stroke="#06251a" stroke-width="11"/>
    <path d="M${arc(1.02).join('L')}" fill="none" stroke="#ffe04a" stroke-width="1.6"/>
    <path d="M-174 -174V-206M174 -174V-206" stroke="#ffe04a" stroke-width="2.4"/>
    ${['B1', 'B2', 'B3'].map(b => { const p = E.BASE[b]; return `<rect x="${p[0] - 3.4}" y="${-p[1] - 3.4}" width="6.800" height="6.800" fill="#fff" stroke="#0004" stroke-width=".6" transform="rotate(45 ${p[0]} ${-p[1]})"/>`; }).join('')}
    <path d="M-3.400 -2.500H3.400V1L0 4.200L-3.400 1Z" fill="#fff"/>`;
    for (const k of ['trail', 'zones', 'marks', 'runners', 'men', 'labels', 'air']) L[k] = el('g', {}, svg);
    L.zones.setAttribute('id', 'zones'); L.air.setAttribute('pointer-events', 'none'); L.labels.setAttribute('pointer-events', 'none'); for (const k of ['trail', 'marks', 'runners', 'men']) L[k].setAttribute('pointer-events', 'none');
  }

  /* ---- people ---- */
  function body(shirt, capc, pants, mitt) {
    return `<ellipse cy="1" rx="7.500" ry="2.600" fill="#0005"/>
      <path d="M-4 -8L-4.600 0H-1L0 -6L1 0H4.600L4 -8Z" fill="${pants}"/>
      <path d="M-5.500 -17Q0 -20 5.500 -17L4.600 -7.500H-4.600Z" fill="${shirt}"/>
      <path d="M1.500 -18.600Q4 -18.500 5.500 -17L4.600 -7.500H1.500Z" fill="#0002"/>
      <path d="M-5.200 -16L-8.500 -10M5.200 -16L8.500 -10" stroke="${shirt}" stroke-width="2.800" stroke-linecap="round"/>
      ${mitt ? '<circle cx="-9" cy="-9" r="3" fill="#8a4b22"/><circle cx="8.800" cy="-9.200" r="1.500" fill="#d9a074"/>' : ''}
      <circle cy="-22" r="4.100" fill="#d9a074"/>
      <path d="M-4.400 -22.600Q-4.200 -27.500 0 -27.500Q4.200 -27.500 4.400 -22.600Z" fill="${capc}"/><path d="M-5.600 -22.400H5.600" stroke="${capc}" stroke-width="1.500" stroke-linecap="round"/>`;
  }
  const put = (g, p) => { g.at = p; g.setAttribute('transform', `translate(${p[0].toFixed(2)} ${(-p[1]).toFixed(2)})`); };
  const fs = px => px / scale;
  function person(id, me) {
    const g = el('g', me ? { class: 'me', 'pointer-events': 'auto' } : {}, L.men);
    g.innerHTML = (me ? '<circle class="halo" cy="-10" r="19" fill="#d7263d" opacity=".45"/>' : '') + body(me ? '#d7263d' : '#f7f3e6', me ? '#8f1022' : '#1c3f7a', me ? '#fff' : '#d5dae3', true) + (me ? '<circle cy="-10" r="24" fill="#fff" fill-opacity="0"/>' : '');
    const t = el('text', { class: 'tag', y: fs(12) + 1, 'font-size': fs(12.5), 'stroke-width': fs(3) }, g); t.textContent = id;
    g.tag = t; return g;
  }

  /* ---- scene ---- */
  /* with hold, the zones stay hidden and the ball waits on the mound until roll() */
  function show(s, handlers, hold) {
    run++; S = s; cb = handlers || {}; pickMove = pickThrow = null; drag = rows = null;
    for (const k in L) L[k].replaceChildren();
    men = {}; runners = {};
    for (const p of E.POS.slice().sort((a, b) => S.play.start[b][1] - S.play.start[a][1])) if (p !== s.pos) men[p] = person(p, false);
    men[s.pos] = person(s.pos, true);
    ball = el('g', {}, L.air); ball.innerHTML = '<circle r="3.600" fill="#fff" stroke="#333" stroke-width=".5"/><path d="M-2 -2.700Q-.3 0 -2 2.700M2 -2.700Q.3 0 2 2.700" fill="none" stroke="#d7263d" stroke-width=".7"/>';
    reset(); if (hold) setMode('wait'); else { trip(1); decide(); }
  }
  const decide = () => setMode(S.job.has ? 'throw' : 'move');
  /* the ball's trip before the decision: f runs from 0 (contact) to 1 (where the fielder has to deal with it) */
  function trip(f) {
    const c = S.play, batted = c.g !== 'running', high = { pop: 95, fly: 60, liner: 22 }[c.g] || 0, to = c.ball;
    const from = batted ? [0, 2] : c.id === 'rd-3H' ? to : [0, 58];
    /* balls in the air stop just before they come down, so it is clear nobody has caught them yet */
    const at = k => [E.lerp(from, to, high ? k : 1 - (1 - k) ** 1.6), high ? high * Math.sin(Math.PI * 0.975 * k) : 0], [p, h] = at(f);
    const hop = c.g === 'ground' || c.g === 'bunt' || c.id === 'wp' ? Math.abs(Math.sin(f * 14)) * 5 * (1 - f) : 0;
    placeBall(p, h + hop - (!batted && c.id !== 'wp' ? 0 : 7));
    L.trail.replaceChildren();
    if (E.dist(from, to) > 8) { const pts = []; for (let i = 0; i <= 30 * f; i++) { const [q, y] = at(i / 30); pts.push(`${q[0].toFixed(1)} ${(-q[1] - y - 2).toFixed(1)}`); } if (pts.length > 1) el('path', { d: 'M' + pts.join('L'), fill: 'none', stroke: '#fff', 'stroke-width': 2.6, 'stroke-linecap': 'round', 'stroke-dasharray': '0.1 6' }, L.trail); }
    if (high) el('ellipse', { cx: to[0], cy: -to[1], rx: 6 * f, ry: 2.4 * f, fill: '#0007' }, L.trail);
  }
  async function roll() {
    const id = ++run, c = S.play; setMode('wait');
    if (c.g !== 'running' && svg.getClientRects().length) Sound.bat();
    const ms = { ground: 1100, bunt: 1000, liner: 600, single: 1400, extra: 1900, fly: 1700, pop: 1800 }[c.g] || (c.id === 'wp' ? 900 : 450);
    if (await tween(ms, trip, id)) { decide(); return true; }
    return false;
  }
  const BASEOF = { 1: 'B1', 2: 'B2', 3: 'B3' };
  function reset() {
    const c = S.play; L.runners.replaceChildren(); L.marks.replaceChildren(); L.trail.replaceChildren(); runners = {};
    for (const p in men) put(men[p], c.start[p]);
    const mk = k => { const g = el('g', {}, L.runners); g.innerHTML = body('#8a8f98', '#23262b', '#e6e6e6', false); runners[k] = g; return g; };
    for (const k of [1, 2, 3]) if (c.b[k - 1]) put(mk(k), c.rFrom?.[k] || lead(k));
    if (c.g !== 'running') put(mk('B'), [-7, 1]);
    placeBall(c.g === 'running' && c.id !== 'wp' ? c.ball : [0, 60]);
    ball.style.display = '';
  }
  const lead = k => { const a = E.BASE[BASEOF[k]]; if (S.play.little) return a; const b = k === 3 ? E.BASE.BH : E.BASE[BASEOF[k + 1]]; return E.lerp(a, b, 0.09); };
  function placeBall(p, h = 0) { ball.at = p; ball.setAttribute('transform', `translate(${p[0].toFixed(2)} ${(-p[1] - 9 - h).toFixed(2)}) scale(${(1 + h / 90).toFixed(3)})`); }

  /* ---- zones ---- */
  function twoLines(t) { const w = t.split(' '); if (w.length < 2) return [t]; let best = 1, d = 99; for (let i = 1; i < w.length; i++) { const x = Math.abs(w.slice(0, i).join(' ').length - w.slice(i).join(' ').length); if (x < d) { d = x; best = i; } } return [w.slice(0, best).join(' '), w.slice(best).join(' ')]; }
  function drawZones(list) {
    L.zones.replaceChildren(); L.labels.replaceChildren(); zonesNow = [];
    const f = fs(14), lh = f * 1.02, taken = [], boxes = Object.values(men).map(m => ({ x: m.at[0], y: -m.at[1] - 10, w: 16, h: 32, k: 0.5 }));
    for (const p in men) boxes.push({ x: men[p].at[0], y: -men[p].at[1] + 1 + fs(7.6), w: fs(12.5) * 0.65 * p.length + fs(4), h: fs(14), k: 3 });
    list.forEach(o => boxes.push({ x: o.p[0], y: -o.p[1], w: 28, h: 28, k: 2 }));
    for (const o of list) {
      const g = el('g', { class: 'zone', tabindex: 0, role: 'button', 'aria-label': o.label, transform: `translate(${o.p[0]} ${-o.p[1]})` }, L.zones);
      el('circle', { class: 'in', r: 13 }, g); el('circle', { class: 'r', r: 13.5 }, g); el('circle', { r: 17, fill: '#fff', 'fill-opacity': 0 }, g);
      const lines = twoLines(o.label), w = Math.max(...lines.map(t => t.length)) * f * 0.52, h = lh * lines.length;
      let best = null;
      for (const [dx, dy, pen] of [[0, 16 + h / 2, 0], [0, -16 - h / 2, 1], [17 + w / 2, 0, 2], [-17 - w / 2, 0, 2], [w / 2 + 6, 15 + h / 2, 3], [-w / 2 - 6, 15 + h / 2, 3], [w / 2 + 6, -15 - h / 2, 3], [-w / 2 - 6, -15 - h / 2, 3], [w / 2 + 16, 8 + h / 2, 4], [-w / 2 - 16, 8 + h / 2, 4], [w / 2 + 16, -8 - h / 2, 4], [-w / 2 - 16, -8 - h / 2, 4]]) {
        const x = Math.max(-188 + w / 2, Math.min(188 - w / 2, o.p[0] + dx)), y = Math.max(-308 + h / 2, Math.min(48 - h / 2, -o.p[1] + dy));
        let c = pen; for (const b of boxes) { const ox = (w + b.w) / 2 - Math.abs(x - b.x), oy = (h + b.h) / 2 - Math.abs(y - b.y); if (ox > 0 && oy > 0) c += ox * oy * b.k; }
        if (!best || c < best.c) best = { x, y, c };
      }
      boxes.push({ x: best.x, y: best.y, w, h, k: 4 });
      const t = el('text', { class: 'zl', 'font-size': f, 'stroke-width': fs(4) }, L.labels);
      lines.forEach((s, i) => { const sp = el('tspan', { x: best.x, y: best.y - h / 2 + lh * (i + 0.8) }, t); sp.textContent = s; });
      g.addEventListener('click', () => choose(o.z));
      g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); const was = mode; choose(o.z); if (was === 'move' && mode === 'throw') zonesNow[0]?.g.focus({ preventScroll: true }); } });
      zonesNow.push({ ...o, g });
    }
  }
  const zoneOf = z => zonesNow.find(x => x.z === z);
  function setMode(m) {
    mode = m; L.marks.replaceChildren(); readout.textContent = '';
    if (m === 'wait') { L.zones.replaceChildren(); L.labels.replaceChildren(); zonesNow = []; L.trail.replaceChildren(); placeBall(S.play.id === 'rd-3H' ? S.play.ball : [0, 60]); }
    else if (m === 'move') { put(men[S.pos], S.play.start[S.pos]); drawZones(S.options); }
    else if (m === 'throw') {
      const p = S.job.has ? S.play.ball : S.options.find(o => o.z === pickMove).p;
      put(men[S.pos], p); drawZones(S.throws.filter(t => E.dist(t.p, p) > 12)); placeBall(E.add(p, [-9, 0]));
    } else if (m === 'off') { L.zones.replaceChildren(); L.labels.replaceChildren(); rows = null; }
    svg.classList.remove('dragging');
  }
  function choose(z) {
    if (mode === 'move') {
      pickMove = z; Sound.drop(); const o = S.options.find(x => x.z === z); put(men[S.pos], o.p); cb.moved?.(z); if (mode === 'move') mark(z);
    } else if (mode === 'throw') {
      pickThrow = z; Sound.drop(); mark(z); arrow(men[S.pos].at, zoneOf(z).p); cb.threw?.(z);
    }
  }
  const mark = z => zonesNow.forEach(x => { x.g.classList.toggle('pick', x.z === z); x.g.setAttribute('aria-pressed', x.z === z); });
  function arrow(a, b, dash = '') {
    L.marks.replaceChildren(); line(a, b, '#ffe04a', dash);
  }
  function line(a, b, color, dash) {
    const d = E.dist(a, b); if (d < 8) return; const u = E.unit(E.sub(b, a)), e = E.add(b, u, -6), n = [-u[1], u[0]], q = E.add(e, u, -7);
    el('path', { d: `M${a[0]} ${-a[1]}L${e[0]} ${-e[1]}`, stroke: color, 'stroke-width': 2.4, 'stroke-dasharray': dash, fill: 'none' }, L.marks);
    el('path', { d: `M${e[0]} ${-e[1]}L${q[0] + n[0] * 4} ${-(q[1] + n[1] * 4)}L${q[0] - n[0] * 4} ${-(q[1] - n[1] * 4)}Z`, fill: color }, L.marks);
  }

  /* ---- dragging ---- */
  const toField = e => { const m = svg.getScreenCTM().inverse(), p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m); return [p.x, -p.y]; };
  const nearest = (p, r = 30) => { let b = null; for (const z of zonesNow) { const d = E.dist(z.p, p); if (d < r && (!b || d < b.d)) b = { z, d }; } return b?.z; };
  /* a tap on or near your own player: the zone under the finger, or the one the player already stands on */
  const tapped = (p, at) => { const z = nearest(p, 17), body = E.add(at, [0, 10]); if (z && E.dist(z.p, p) <= E.dist(body, p)) return z; return mode === 'move' ? nearest(at, 5) : null; };
  const mine = e => e.target.closest && e.target.closest('.me');
  svg.addEventListener('touchstart', e => { if (mine(e) && (mode === 'move' || mode === 'throw')) e.preventDefault(); }, { passive: false });
  svg.addEventListener('pointerdown', e => {
    if (!mine(e) || (mode !== 'move' && mode !== 'throw') || drag) return;
    drag = { id: e.pointerId, from: men[S.pos].at, moved: false, x: e.clientX, y: e.clientY }; svg.setPointerCapture(e.pointerId); svg.classList.add('dragging');
  });
  svg.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
    drag.moved = true; const p = toField(e), z = nearest(p);
    if (mode === 'move') { put(men[S.pos], [p[0], p[1] - 6]); } else { placeBall([p[0], p[1] - 9]); arrow(drag.from, z ? z.p : p, '5 4'); }
    zonesNow.forEach(x => x.g.classList.toggle('hot', x === z)); readout.textContent = z ? z.label : '';
  });
  const end = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null; let z = null;
    if (e.type === 'pointerup') { const p = toField(e); z = d.moved ? nearest(p) : tapped(p, d.from); }
    svg.classList.remove('dragging'); zonesNow.forEach(x => x.g.classList.remove('hot')); readout.textContent = '';
    if (!d.moved && !z) return;
    if (z) return choose(z.z);
    if (mode === 'move') put(men[S.pos], d.from); else { placeBall(E.add(d.from, [-9, 0])); L.marks.replaceChildren(); if (pickThrow) arrow(d.from, zoneOf(pickThrow).p); }
  };
  svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);

  /* ---- animation ---- */
  const ease = t => t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;
  function tween(ms, f, id) {
    if (reduced.matches) { f(1); return Promise.resolve(id === run); }
    ms *= slow ? 2.1 : 1;
    return new Promise(res => { let t0 = null; const go = t => { if (id !== run) return res(false); t0 ??= t; const k = Math.min(1, (t - t0) / ms); f(k); k < 1 ? requestAnimationFrame(go) : res(true); }; requestAnimationFrame(go); });
  }
  const ORDER = ['BH', 'B1', 'B2', 'B3', 'BH'];
  function runPath(k, to) {
    const i = k === 'B' ? 0 : +k, j = to === 'BH' ? 4 : ORDER.indexOf(to), pts = [runners[k].at];
    if (j <= i) pts.push(E.BASE[ORDER[i]]); else for (let n = i + 1; n <= j; n++) pts.push(E.BASE[ORDER[n]]);
    return pts;
  }
  function along(pts, t) {
    let total = 0; const seg = []; for (let i = 1; i < pts.length; i++) { const d = E.dist(pts[i - 1], pts[i]); seg.push(d); total += d; }
    let d = total * t; for (let i = 0; i < seg.length; i++) { if (d <= seg[i] || i === seg.length - 1) return E.lerp(pts[i], pts[i + 1], seg[i] ? Math.min(1, d / seg[i]) : 1); d -= seg[i]; }
  }
  function stamp(p, text, color) {
    const t = el('text', { class: 'stamp', x: Math.max(-165, Math.min(165, p[0])), y: -p[1] - 34, 'font-size': fs(24), fill: color, stroke: '#0a2a1f', 'stroke-width': fs(6), 'paint-order': 'stroke' }, L.air);
    t.textContent = text;
  }
  async function play(result) {
    const id = ++run, c = S.play; setMode('off'); L.labels.replaceChildren(); [...L.air.children].forEach(n => n !== ball && n.remove());
    rows = null; reset(); const seen = () => svg.getClientRects().length > 0; men[S.pos].querySelector('.halo').style.animation = 'none';
    const spots = {}, used = {};
    for (const p of E.POS) { const j = c.jobs[p], z = E.zonePos(c, j.zone, p), n = used[j.zone] = (used[j.zone] || 0) + 1; spots[p] = n > 1 ? E.add(z, [(n - 1) * 15, 5]) : z; }
    const at = { ...c.start }, batted = c.g !== 'running', air = c.g === 'fly' || c.g === 'pop';
    /* timing: ball trip, then each throw */
    const hit = !batted ? (c.id === 'wp' ? 900 : 350) : c.g === 'ground' ? 1100 : c.g === 'liner' ? 500 : c.g === 'bunt' ? 1000 : c.g === 'extra' ? 2300 : c.g === 'pop' ? 2000 : c.g === 'fly' ? 1900 : 1500;
    const T = [hit]; const legZ = c.legs.map(l => l.zone === 'BH' && l.to === 'C' ? [0, 1] : c.Z[l.zone]);
    c.legs.forEach((l, i) => { const a = i ? legZ[i - 1] : c.ball; T.push(T[i] + 260 + Math.max(420, Math.min(1000, E.dist(a, legZ[i]) * 7.5))); });
    const total = Math.max(T[T.length - 1], hit + 700), outAt = {};
    c.outs.forEach(o => { outAt[o.who] = T[o.leg + 1]; });
    const paths = {};
    for (const k in runners) if (c.runTo[k]) paths[k] = runPath(k, c.runTo[k]);
    const home = {}; for (const k in runners) home[k] = runners[k].at;
    let leg = -1, struck = {}, popped = -1; if (batted && seen()) Sound.bat();
    const from = batted ? [0, 2] : c.id === 'wp' ? [0, 58] : c.ball;
    const okRun = await tween(total, k => {
      const t = k * total;
      for (const p of E.POS) { const far = E.dist(at[p], spots[p]), dur = Math.min(total, Math.max(500, p === c.F ? hit * 0.92 : far * 13)); put(men[p], E.lerp(at[p], spots[p], ease(Math.min(1, t / dur)))); }
      /* runners */
      for (const r in runners) {
        const g = runners[r], oa = outAt[r];
        if (oa != null && t >= oa) { g.style.opacity = 0.35; continue; }
        if (c.lean && r !== 'B') { const f = t < hit ? 0.28 * t / hit : 0.28 * Math.max(0, 1 - (t - hit) / 1100), a = E.BASE[BASEOF[r]], b = r === '3' ? E.BASE.BH : E.BASE[BASEOF[+r + 1]]; put(g, E.lerp(a, b, oa != null ? Math.max(f, 0.05) : f)); continue; }
        if (c.half && r !== 'B') { const a = home[r], b = r === '3' ? E.BASE.BH : E.BASE[BASEOF[+r + 1]], q = E.lerp(a, b, 0.22 * Math.min(1, t / 900)); put(g, t < hit ? q : E.lerp(q, E.BASE[BASEOF[r]], Math.min(1, (t - hit) / 550))); continue; }
        if (!paths[r]) { if (c.tag && r !== 'B') put(g, E.lerp(home[r], E.BASE[BASEOF[r]], Math.min(1, t / 700))); continue; }
        if (c.tag && r !== 'B') { const a = E.BASE[BASEOF[r]], end = oa ?? total; put(g, t < hit ? E.lerp(home[r], a, Math.min(1, t / 700)) : along([a, ...paths[r].slice(1)], Math.min(1, (t - hit) / (end - hit)) * (oa != null ? 0.93 : 1))); continue; }
        const end = oa ?? (((c.g === 'single' || c.g === 'extra') && c.runTo[r] === 'BH' ? T[1] * (r === '3' ? 0.6 : 1) : 0) || total * (r === 'B' || paths[r].length > 2 ? 1 : 0.85)); put(g, along(paths[r], Math.min(1, t / end) * (oa != null ? 0.93 : 1)));
      }
      /* ball */
      if (t < hit) { const f = t / hit; if (batted || c.id === 'wp') placeBall(E.lerp(from, c.ball, air ? f : 1 - (1 - f) ** 1.6), air ? Math.sin(Math.PI * f) * (c.g === 'pop' ? 95 : 60) : c.g === 'ground' || c.g === 'bunt' || c.id === 'wp' ? Math.abs(Math.sin(f * 14)) * 5 * (1 - f) - 7 : Math.sin(Math.PI * f) * 14); else placeBall(c.ball); }
      else {
        let i = 0; while (i < c.legs.length && t >= T[i + 1]) i++;
        if (i > popped) {
          popped = i; if (seen()) Sound.glove();
          c.outs.filter(o => o.leg < i && !struck[o.who]).forEach(o => { struck[o.who] = 1; stamp(o.leg < 0 ? c.ball : legZ[o.leg], 'Out', '#ffe04a'); });
        }
        /* draw every throw that has started, even if frames were skipped or motion is reduced */
        for (let n = leg + 1; n < c.legs.length && t > T[n] + 260; n++) { line(n ? legZ[n - 1] : c.ball, legZ[n], c.legs[n].from === c.legs[n].to ? '#fff' : '#ffe04a', '5 4'); leg = n; }
        if (i >= c.legs.length) placeBall(E.add(c.legs.length ? legZ[i - 1] : c.ball, [-6, 0]));
        else {
          const l = c.legs[i], a = i ? legZ[i - 1] : c.ball, b = legZ[i], f = Math.max(0, (t - T[i] - 260) / (T[i + 1] - T[i] - 260));
          if (l.from === l.to) { const q = E.lerp(a, b, f); put(men[l.from], q); placeBall(E.add(q, [-8, 0])); } else placeBall(E.lerp(a, b, f), Math.sin(Math.PI * f) * Math.min(16, E.dist(a, b) / 8));
        }
      }
      if (c.legs.some((l, i) => l.from === l.to && t >= T[i + 1])) { const l = c.legs.findIndex(x => x.from === x.to); put(men[c.legs[l].from], legZ[l]); }
    }, id);
    if (!okRun) return false;
    /* show the player's own choice against the right one */
    if (!S.job.has && result) {
      rows = [{ ...S.options.find(o => o.z === S.job.zone), cls: 'right' }];
      if (result.move !== S.job.zone) rows.push({ ...S.options.find(o => o.z === result.move), label: 'You went here', cls: S.job.ok[result.move] ? 'pick' : 'miss' });
      showRows();
    }
    return true;
  }

  function showRows() { drawZones(rows); rows.forEach(r => zoneOf(r.z)?.g.classList.add(r.cls)); zonesNow.forEach(z => { z.g.removeAttribute('tabindex'); z.g.setAttribute('role', 'img'); }); }

  function size() {
    const r = svg.getBoundingClientRect(); if (!r.width) return;
    const s = Math.min(r.width / 380, r.height / 362); if (Math.abs(s - scale) < 0.02) return; scale = s;
    if (!S) return;
    for (const p in men) { men[p].tag.setAttribute('font-size', fs(12.5)); men[p].tag.setAttribute('y', fs(12) + 1); men[p].tag.setAttribute('stroke-width', fs(3)); }
    L.air.querySelectorAll('.stamp').forEach(t => { t.setAttribute('font-size', fs(24)); t.setAttribute('stroke-width', fs(6)); });
    if (mode === 'off') { if (rows) showRows(); } else { const list = zonesNow.map(({ g, ...o }) => o), a = men[S.pos].at; drawZones(list); put(men[S.pos], a); if (pickThrow || pickMove) mark(mode === 'throw' ? pickThrow : pickMove); }
  }
  park(); const watch = new ResizeObserver(size); watch.observe(svg); size();
  return { show, setMode, roll, play, set slow(v) { slow = v; }, stop() { run++; } };
})();
