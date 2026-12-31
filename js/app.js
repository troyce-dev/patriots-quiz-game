{
const E = Engine, $ = id => document.getElementById(id), KEY = 'baseball-situations.v1';
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cap = s => s[0].toUpperCase() + s.slice(1);

/* ---------- saved progress ---------- */
const FKEYS = { pos: E.POS, bases: ['000', '100', '010', '001', '110', '101', '011', '111'], outs: [0, 1, 2], group: Object.keys(E.GROUPS), kind: Object.keys(E.KIND_NAME).filter(k => k !== 'throw') };
const cleanFilter = f => { const o = {}; for (const k in FKEYS) o[k] = Array.isArray(f?.[k]) ? FKEYS[k].filter(v => f[k].includes(v)) : []; if (f?.level === 'little') o.level = 'little'; return o; };
const noFilter = () => cleanFilter({ level: D.filter.level }); // clears the choices but stays in the same league
const num = (v, lo, hi, d) => Number.isFinite(+v) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, Math.round(+v))) : d;
const isObj = x => x && typeof x === 'object' && !Array.isArray(x);
function load() {
  let d = {}; try { d = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* start fresh */ }
  const n = { pts: num(d.pts, 0, 1e9, 0), plays: num(d.plays, 0, 1e9, 0), right: num(d.right, 0, 1e9, 0), streak: num(d.streak, 0, 1e9, 0), best: num(d.best, 0, 1e9, 0) };
  for (const k of ['pos', 'kind', 'group']) { n[k] = {}; if (isObj(d[k])) for (const x in d[k]) if (Array.isArray(d[k][x])) n[k][x] = [num(d[k][x][0], 0, 1e9, 0), num(d[k][x][1], 0, 1e9, 0)]; }
  n.tro = isObj(d.tro) ? d.tro : {}; n.done = isObj(d.done) ? d.done : {}; n.dp = num(d.dp, 0, 1e9, 0);
  n.missed = Array.isArray(d.missed) ? d.missed.filter(E.parseId).slice(-60) : [];
  n.recent = Array.isArray(d.recent) ? d.recent.filter(E.parseId).slice(-40) : [];
  n.custom = Array.isArray(d.custom) ? d.custom.map(cleanPack).filter(Boolean) : [];
  n.filter = cleanFilter(d.filter); n.weak = !!d.weak;
  n.set = { voice: d.set?.voice !== false, sound: d.set?.sound !== false, slow: !!d.set?.slow };
  n.cur = E.parseId(d.cur) ? d.cur : null;
  const r = d.run, okRun = isObj(r) && Array.isArray(r.ids) && r.ids.every(E.parseId) && Array.isArray(r.got) && r.got.length < r.ids.length && r.got.every(x => Array.isArray(x) && Number.isFinite(x[0]) && ['best', 'ok', 'wrong'].includes(x[1]));
  n.run = okRun ? { id: String(r.id), n: String(r.n || 'Assignment').slice(0, 60), g: num(r.g, 10, 100, 70), ids: r.ids, got: r.got } : null;
  return n;
}
let D = load();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(D)); } catch { /* private mode: progress lasts until the page closes */ } };

/* ---------- assignments ---------- */
const PACKS = [
  { id: 'two', n: 'Turn two', d: 'Ground balls with a runner on first and less than two outs.', f: { bases: ['100', '110', '101', '111'], outs: [0, 1], group: ['ground'] }, c: 8, g: 70 },
  { id: 'third', n: 'Runner on third', d: 'Throw home or take the out at first? Know how much the run matters.', f: { bases: ['001', '011', '101'], outs: [0, 1], group: ['ground', 'bunt'] }, c: 8, g: 70 },
  { id: 'cut', n: 'Cutoffs and relays', d: 'Who goes out, who covers, and where the ball ends up.', f: { group: ['single', 'extra'] }, c: 10, g: 70 },
  { id: 'back', n: 'Everybody backs up', d: 'The ball is not hit to you. You still have somewhere to be.', f: { kind: ['backup'] }, c: 10, g: 70 },
  { id: 'bunt', n: 'Bunt defense', d: 'Who charges, who covers, and which base to throw to.', f: { group: ['bunt'] }, c: 8, g: 70 },
  { id: 'air', n: 'In the air', d: 'Fly balls, pop-ups and line drives with runners on.', f: { bases: ['100', '010', '001', '110', '101', '011', '111'], group: ['fly', 'pop', 'liner'] }, c: 10, g: 70 },
  { id: 'run', n: 'Stop the running game', d: 'Steals, rundowns and wild pitches.', f: { group: ['running'] }, c: 8, g: 70 },
  { id: 'nine', n: 'All nine positions', d: 'One play from every spot on the field.', f: {}, c: 9, g: 60, each: true }
];
function cleanPack(p) {
  if (!isObj(p) || typeof p.n !== 'string') return null;
  const f = cleanFilter(p.f), most = E.find(f).length, q = { id: '', n: p.n.trim().slice(0, 60) || 'Coach assignment', f, c: Math.min(most, num(p.c, 1, 30, 10)), g: num(p.g, 10, 100, 70) };
  if (!most) return null;
  q.id = 'c' + E.hash(JSON.stringify([q.n, q.f, q.c, q.g])).toString(36); return q;
}
const encode = p => 'PLAY-' + btoa(unescape(encodeURIComponent(JSON.stringify({ n: p.n, f: p.f, c: p.c, g: p.g })))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function decode(s) {
  /* first as pasted (words may follow the code), then with line breaks removed (a wrapped code) */
  for (const t of [String(s), String(s).replace(/\s+/g, '')]) {
    const m = /PLAY-([\w-]+)/.exec(t);
    if (m) try { const p = cleanPack(JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')))))); if (p) return p; } catch { /* try the next form */ }
  }
  return null;
}
/* the built-in assignments follow the league that is switched on, and keep a separate score for each */
const builtIn = level => level !== 'little' ? PACKS : PACKS.map(p => ({ ...p, id: p.id + '-little', f: { ...p.f, level } }));
const packs = () => [...builtIn(D.filter.level), ...D.custom];
/* same assignment, same try number = same plays, so a team can compare scores */
function drawSet(p, tries) {
  const rank = list => list.map(x => [E.hash(p.id + tries + x.id), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  if (p.each) return rank(E.POS.map(pos => rank(E.find({ ...p.f, pos: [pos] }))[0])).map(x => x.id);
  const all = rank(E.find(p.f)), out = [], seen = {};
  for (const lim of [1, 3, 99]) for (const x of all) { const k = x.id.split('|')[0]; if (out.length < p.c && !out.includes(x.id) && (seen[k] || 0) < lim) { seen[k] = (seen[k] || 0) + 1; out.push(x.id); } }
  return rank(out.map(id => ({ id }))).map(x => x.id);
}
function startRun(p) {
  const tries = D.done[p.id]?.tries || 0; D.run = { id: p.id, n: p.n, g: p.g, ids: drawSet(p, tries), got: [] };
  save(); location.hash = 'practice'; route(); next();
}
function leaveRun(quiet) {
  D.run = null; save(); const none = !E.find(D.filter).length; if (none) toast('No plays match your choices, so here is one from the full list.');
  next(none ? 'gb-2B|001|0|back|2B' + (D.filter.level === 'little' ? '|L' : '') : null, quiet); count();
}

/* ---------- trophies and levels ---------- */
const LEVELS = [[0, 'Tee ball'], [600, 'Little League'], [2000, 'Middle school'], [5000, 'JV'], [10000, 'Varsity'], [20000, 'All-State'], [40000, 'Pro']];
const posRight = p => D.pos[p]?.[0] || 0, kindRight = k => D.kind[k]?.[0] || 0, passed = () => Object.values(D.done).filter(x => x?.pass).length;
const TROPHIES = [
  ['first', 'First out', 'Get one play fully right', () => D.right, 1, 0],
  ['s5', 'Hot streak', '5 right in a row', () => D.best, 5, 0],
  ['s10', 'On fire', '10 right in a row', () => D.best, 10, 1],
  ['s20', 'Perfect game', '20 right in a row', () => D.best, 20, 2],
  ['p25', 'Everyday player', 'Play 25 situations', () => D.plays, 25, 0],
  ['p100', 'Iron man', 'Play 100 situations', () => D.plays, 100, 1],
  ['p500', 'Hall of Fame', 'Play 500 situations', () => D.plays, 500, 2],
  ['util', 'Utility player', 'Get one right at all 9 positions', () => E.POS.filter(p => posRight(p) > 0).length, 9, 1],
  ['dp', 'Turn two', 'Get 10 double plays right', () => D.dp, 10, 1],
  ['cut', 'Cutoff king', 'Get 10 cutoffs or relays right', () => kindRight('cutoff'), 10, 1],
  ['back', 'Always there', 'Get 15 back-ups right', () => kindRight('backup'), 15, 1],
  ['arm', 'Smart arm', 'Make 20 right throws', () => kindRight('throw'), 20, 1],
  ['bat', 'Battery mates', '10 right at pitcher and 10 at catcher', () => Math.min(10, posRight('P')) + Math.min(10, posRight('C')), 20, 1],
  ['inf', 'Gold glove infield', '10 right at each infield spot', () => ['1B', '2B', '3B', 'SS'].reduce((a, p) => a + Math.min(10, posRight(p)), 0), 40, 2],
  ['of', 'Gold glove outfield', '10 right at each outfield spot', () => ['LF', 'CF', 'RF'].reduce((a, p) => a + Math.min(10, posRight(p)), 0), 30, 2],
  ['a1', 'Homework done', 'Pass one assignment', passed, 1, 0],
  ['a5', 'Student of the game', 'Pass 5 assignments', passed, 5, 1],
  ['a100', 'Clean sheet', 'Score 100% on an assignment', () => Object.values(D.done).some(x => x?.best >= 100) ? 1 : 0, 1, 2]
];
const cup = tier => { const [a, b, c] = [['#d08a55', '#93552b', '#f1bd93'], ['#d3dbe2', '#8b98a3', '#fff'], ['#ffcf3f', '#c48a07', '#fff0b0']][tier]; return `<svg viewBox="0 0 74 84" aria-hidden="true"><path d="M16 14H5Q4 38 24 40M58 14H69Q70 38 50 40" fill="none" stroke="${b}" stroke-width="5"/><path d="M14 6H60Q61 46 41 52V62H33V52Q13 46 14 6Z" fill="${a}"/><path d="M41 6H60Q61 46 41 52V62H37V52Q52 40 50 6Z" fill="${b}" opacity=".6"/><path d="M20 10H26Q25 32 32 43Q20 34 20 10Z" fill="${c}"/><rect x="24" y="61" width="26" height="6" fill="${b}"/><rect x="17" y="67" width="40" height="13" fill="#2b1a10"/><rect x="27" y="70" width="20" height="7" fill="${a}"/></svg>`; };
let toastQ = [], toasting = false;
function toast(t) { toastQ.push(t); if (!toasting) popToast(); }
function popToast() { const t = toastQ.shift(); toasting = !!t; if (!t) return; $('toast').textContent = t; $('toast').classList.add('on'); setTimeout(() => { $('toast').classList.remove('on'); setTimeout(popToast, 350); }, 2600); }
function checkTrophies() { let n = 0; for (const [id, name, , val, goal] of TROPHIES) if (!D.tro[id] && val() >= goal) { D.tro[id] = Date.now(); toast('New trophy: ' + name); n++; } if (n) setTimeout(Sound.trophy, 500); return n; }

/* ---------- picking the next play ---------- */
const rate = (k, x) => { const a = D[k][x]; return a ? (a[0] + 1) / (a[1] + 2) : 0.5; };
function pickNext() {
  if (D.run && D.run.got.length < D.run.ids.length) return D.run.ids[D.run.got.length];
  const pool = E.find(D.filter); if (!pool.length) return null;
  const ids = new Set(pool.map(x => x.id)), old = D.missed.filter(id => ids.has(id) && id !== D.cur && !D.recent.slice(-4).includes(id));
  if (old.length && Math.random() < (D.weak ? 0.5 : 0.25)) return old[Math.floor(Math.random() * old.length)];
  const fresh = pool.filter(x => x.id !== D.cur && !D.recent.includes(x.id)), from = fresh.length ? fresh : pool.filter(x => x.id !== D.cur).length ? pool.filter(x => x.id !== D.cur) : pool;
  if (D.weak) { const w = from.map(x => (1.05 - rate('kind', x.kind)) ** 2 * (1.05 - rate('pos', x.pos)) ** 2 * (1.05 - rate('group', x.group)) ** 2); let r = Math.random() * w.reduce((a, b) => a + b, 0); for (let i = 0; i < from.length; i++) if ((r -= w[i]) <= 0) return from[i].id; }
  /* even chance for each kind of play, so big groups do not crowd out small ones */
  const by = {}; from.forEach(x => (by[x.id.split('|')[0]] ??= []).push(x)); const g = Object.values(by), h = g[Math.floor(Math.random() * g.length)];
  return h[Math.floor(Math.random() * h.length)].id;
}

/* ---------- playing ---------- */
let S = null, move = null, thr = null, phase = 'idle', spoken = false, rolling = false, cueAt = 0, keys = false, result = null, animating = false;
function next(id, quiet) {
  id = id || pickNext();
  if (!id) { toast('No plays match those choices. Turn some off.'); return; }
  S = E.scenario(id); D.cur = id; save(); move = thr = result = null; phase = S.job.has ? 'throw' : 'move'; animating = false; Sound.stop();
  Field.show(S, { moved, threw }, true); rolling = true; spoken = false; clearTimeout(cueAt); Sound.preload(S.setup.join(' '));
  if (!quiet) speakSetup(); else if ($('start').hidden) cueAt = setTimeout(cue, 400);
  draw();
}
/* the ball is hit when the coach gets to that line; then the choices light up */
async function cue() {
  clearTimeout(cueAt); if (!rolling || rolling === 'going') return; rolling = 'going'; const s = S;
  if (await Field.roll() && S === s) { rolling = false; draw(); if (keys && document.activeElement === document.body) $('field').querySelector('.zone')?.focus({ preventScroll: true }); }
}
$('field').addEventListener('pointerdown', () => { if (rolling === true) cue(); });
/* on a phone the buttons sit below the field, so bring the field back into view */
function seeField() { const w = document.querySelector('.fieldwrap'); if (w.getBoundingClientRect().top < 0) w.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
function speakSetup() {
  spoken = true; $('start').hidden = true;
  /* before anything is picked, hearing it again also shows the hit again */
  if (!move && !thr && (phase === 'move' || phase === 'throw')) { rolling = true; Field.setMode('wait'); draw(); }
  const hit = E.sentences(S.setup.slice(0, -2).join(' ')).length;
  clearTimeout(cueAt); if (rolling) cueAt = setTimeout(cue, D.set.voice ? 12000 : 400);
  Sound.say(S.setup.join(' '), i => { if (i === hit) cue(); });
}
/* fielding, covering a base or being a cutoff man may lead to a throw */
const mayThrow = z => S.job.thr && (S.job.ok[z] || ['field', 'cover', 'cutoff'].includes(E.KIND[z]));
function moved(z) {
  move = z; thr = null;
  if (mayThrow(z)) { phase = 'throw'; Field.setMode('throw'); if (S.job.thr.prompt && z !== 'BALL') Sound.say(S.job.thr.prompt); }
  else { phase = 'ready'; warm(); }
  draw();
}
function threw(z) { thr = z; phase = 'ready'; warm(); draw(); }
const verdictText = r => [VERDICT[r.grade], ...r.steps.map(s => s.text), r.lesson].join(' '), warm = () => Sound.preload(verdictText(E.grade(S, move, thr)));
function undo() { rolling = false; move = thr = null; phase = S.job.has ? 'throw' : 'move'; Field.show(S, { moved, threw }); draw(); }
async function submit() {
  if (phase !== 'ready') return;
  phase = 'done'; const g = E.grade(S, move, thr); result = { ...g, move, thr };
  const mult = 1 + Math.min(5, D.streak) * 0.1; result.pts = Math.round(100 * g.score * (g.grade === 'best' ? mult : 1));
  const good = g.grade === 'best', add = (k, x, ok) => { const a = D[k][x] ??= [0, 0]; a[1]++; if (ok) a[0]++; };
  D.pts += result.pts; D.plays++; if (good) { D.right++; D.streak++; D.best = Math.max(D.best, D.streak); if (S.play.outs.length > 1 && S.play.legs.some(l => l.from === S.pos || l.to === S.pos)) D.dp++; } else D.streak = 0;
  add('pos', S.pos, good); add('group', S.group, good); for (const s of g.steps) if (!(s.what === 'throw' && s.missed)) add('kind', s.kind, s.grade === 'best');
  D.recent = [...D.recent, S.id].slice(-40); D.missed = D.missed.filter(x => x !== S.id); if (g.grade !== 'best') D.missed = [...D.missed, S.id].slice(-60);
  if (D.run && D.run.ids[D.run.got.length] === S.id) { D.run.got.push([g.score, g.grade]); if (D.run.got.length === D.run.ids.length) finishRun(); }
  checkTrophies(); save(); draw(); seeField(); explain();
  setTimeout(() => { if (!$('v-practice').hidden) (good ? Sound.cheer : g.grade === 'wrong' ? Sound.miss : Sound.drop)(); }, 200);
  await watch();
}
const VERDICT = { best: 'Right play!', ok: 'Close.', wrong: 'Not this time.' };
function explain() { Sound.say(verdictText(result)); }
async function watch() { animating = true; draw(); const s = S; const ok = await Field.play(result); if (ok && S === s && phase === 'done') { animating = false; draw(); } }

function finishRun() {
  const r = D.run, score = Math.round(100 * r.got.reduce((a, x) => a + x[0], 0) / r.got.length), pass = score >= r.g, was = D.done[r.id] || {};
  const bonus = pass && !was.pass; if (bonus) D.pts += 500;
  D.done[r.id] = { tries: (was.tries || 0) + 1, best: Math.max(was.best || 0, score), pass: !!(was.pass || pass), at: Date.now() }; r.end = { score, pass, bonus };
}

/* ---------- drawing the page ---------- */
const diamond = (b, w = 38) => `<svg viewBox="0 0 38 30" width="${w}" aria-hidden="true">${[[29, 18], [19, 8], [9, 18]].map(([x, y], i) => `<rect x="${x - 5.5}" y="${y - 5.5}" width="11" height="11" transform="rotate(45 ${x} ${y})" fill="${+b[i] ? '#ffe04a' : 'none'}" stroke="currentColor" stroke-width="1.6"/>`).join('')}</svg>`;
const btn = (label, f, cls) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; if (cls) b.className = cls; b.onclick = f; return b; };
const zName = z => E.ZLABEL[z], tName = z => S.throws?.find(t => t.z === z)?.label || '';
function draw() {
  $('score').innerHTML = `<b>${D.pts.toLocaleString()}</b> points`;
  if (!S) return;
  $('outs').innerHTML = [0, 1].map(i => `<i class="dot ${i < S.o ? 'on' : ''}"></i>`).join('') + `<span hidden>${S.o}</span>`; $('outs').setAttribute('aria-label', E.OUTS[S.o]);
  $('bases').innerHTML = diamond(S.b.map(Number)); $('you').textContent = S.pos; $('league').hidden = !S.play.little; $('streak').textContent = D.streak;
  const t = S.setup; $('call').innerHTML = `${t.slice(0, -1).map(esc).join(' ')} <b>${esc(t[t.length - 1])}</b>`;
  /* steps */
  const st = [];
  if (rolling) st.push(['now', 'Watch the ball. Tap the field to skip ahead.']);
  else if (phase !== 'done') {
    if (!S.job.has) st.push(move ? ['done', `You go: ${zName(move)}`] : ['now', 'Drag the red player to a glowing zone, or tap the zone.']);
    if (move && mayThrow(move) || S.job.has) st.push(thr ? ['done', tName(thr)] : ['now', (!move || move === 'BALL' ? '' : (S.job.thr.prompt || 'If the ball comes to you there, where does it go?') + ' ') + 'Drag from your player to the base you want, or tap it.']);
  }
  $('steps').innerHTML = st.map(([c, x]) => `<li ${c === 'now' ? 'aria-current="step"' : 'class="done"'}>${esc(x)}</li>`).join('');
  /* result */
  $('result').innerHTML = phase !== 'done' ? '' : `<h3 class="${result.grade === 'ok' ? 'okay' : result.grade}">${VERDICT[result.grade]} <span class="pts">+${result.pts}</span></h3>${result.steps.map(s => `<p>${esc(s.text)}</p>`).join('')}<p class="lesson">${esc(result.lesson)}</p>`;
  /* buttons */
  const a = $('acts'); const hadFocus = a.contains(document.activeElement); a.replaceChildren();
  if (phase === 'done') {
    const over = D.run?.end; a.append(btn(over ? 'See your score' : 'Next play', () => { if (over) showEnd(); else next(); seeField(); }, 'go'));
    const w = btn(animating ? 'Playing...' : 'Watch it again', () => { seeField(); explain(); watch(); }); w.disabled = animating; a.append(w);
  } else {
    const g = btn('Make the play', submit, 'go'); g.disabled = phase !== 'ready'; a.append(g);
    a.append(btn('Hear it again', speakSetup)); if (move || thr) a.append(btn('Start over', () => { undo(); seeField(); })); else if (!D.run) a.append(btn('Skip', () => { next(); seeField(); }));
  }
  if (hadFocus) a.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
  /* everyone's job */
  $('everyone').hidden = phase !== 'done';
  if (phase === 'done') $('jobs').innerHTML = E.POS.map(p => { const j = S.play.jobs[p]; return `<dt>${p}</dt><dd><b>${j.has ? 'Has the ball' : zName(j.zone)}</b>${esc(j.has ? j.thr.why : j.why)}</dd>`; }).join('');
  drawRun();
}
function drawRun() {
  const r = D.run, box = $('run'); box.hidden = !r; if (!r) return; box.replaceChildren();
  const n = document.createElement('span'); n.textContent = `${r.n}: play ${Math.min(r.ids.length, r.got.length + (phase === 'done' ? 0 : 1))} of ${r.ids.length}`;
  const p = document.createElement('span'); p.className = 'pips'; p.innerHTML = r.ids.map((_, i) => `<i class="${['best', 'ok', 'wrong'].includes(r.got[i]?.[1]) ? r.got[i][1] : ''}"></i>`).join('');
  box.append(n, p, btn('Leave assignment', () => leaveRun()));
}
const sayEnd = () => { const e = D.run?.end; if (e) Sound.say(`${e.pass ? 'Assignment passed.' : 'Not passed yet.'} You scored ${e.score} percent.`); };
function showEnd() {
  const r = D.run, e = r.end; phase = 'end'; animating = false; Field.stop(); Field.setMode('off'); $('steps').innerHTML = ''; $('everyone').hidden = true; $('call').textContent = r.n;
  const right = r.got.filter(x => x[1] === 'best').length;
  $('result').innerHTML = `<h3 class="${e.pass ? 'best' : 'okay'}">${e.pass ? 'Assignment passed' : 'Not passed yet'}: ${e.score}%</h3><p>${right} of ${r.ids.length} fully right. Passing is ${r.g}%.${e.bonus ? ' You earned 500 bonus points.' : ''}</p>`;
  sayEnd();
  const text = `${r.n}: ${e.score}% (${right} of ${r.ids.length} fully right), ${e.pass ? 'passed' : 'not passed yet'}, ${new Date().toLocaleDateString()}`;
  const p = [...builtIn(), ...builtIn('little'), ...D.custom].find(x => x.id === r.id);
  $('acts').replaceChildren(btn(e.pass ? 'Back to practice' : 'Try again', () => { if (!e.pass && p) startRun(p); else leaveRun(); seeField(); }, 'go'), btn('Copy score for coach', ev => copy(text, ev.target)), btn('All assignments', () => { leaveRun(true); location.hash = 'assignments'; }));
}
async function copy(text, b) { const was = b.textContent; try { await navigator.clipboard.writeText(text); b.textContent = 'Copied'; } catch { const t = document.createElement('textarea'); t.value = text; document.body.append(t); t.select(); let ok = false; try { ok = document.execCommand('copy'); } catch { /* not allowed */ } t.remove(); b.textContent = ok ? 'Copied' : 'Could not copy'; } setTimeout(() => { b.textContent = was; }, 1800); }

/* ---------- filters ---------- */
const FUI = [['pos', 'Position', p => `<span title="${cap(E.POS_NAME[p])}">${p}</span>`, p => cap(E.POS_NAME[p])], ['bases', 'Runners on base', b => diamond(b, 34), b => cap(E.basesText([...b].map(x => x === '1')))], ['outs', 'Outs', o => E.OUTS[o], o => E.OUTS[o]], ['group', 'Kind of play', g => E.GROUPS[g], g => E.GROUPS[g]], ['kind', 'Your job', k => E.KIND_NAME[k], k => E.KIND_NAME[k]]];
function drawFilters() {
  $('filters').innerHTML = `<fieldset class="league"><legend>League</legend><div class="chips">${[['', 'Regular baseball', 'Runners take leads'], ['little', 'Little League', 'No leading off']].map(([v, n, d]) => `<button type="button" id="f-level-${v || 'regular'}" data-level="${v}" aria-pressed="${(D.filter.level || '') === v}"><b>${n}</b>${d}</button>`).join('')}</div></fieldset>` + FUI.map(([k, name, html, say]) => `<fieldset><legend>${name}</legend><div class="chips">${FKEYS[k].map(v => `<button type="button" data-k="${k}" data-v="${v}" id="f-${k}-${v}" class="${k === 'bases' ? 'dia' : ''}" aria-label="${say(v)}" title="${say(v)}" aria-pressed="${D.filter[k].includes(v)}">${html(v)}</button>`).join('')}</div></fieldset>`).join('') + `<fieldset><legend>Smart practice</legend><div class="chips"><button type="button" id="f-weak" aria-pressed="${D.weak}">Work on my weak spots</button><button type="button" id="f-clear" class="quiet">Clear all choices</button></div></fieldset>`;
  count();
}
function count() {
  const n = E.find(D.filter).length;
  $('count').innerHTML = n ? `<b>${n.toLocaleString()}</b> ${n === 1 ? 'situation' : 'situations'} to practice. ${D.run ? 'These start after your assignment.' : 'Pick as many as you like, or none for everything.'}` : 'Nothing matches all of those together. Turn one off.';
  $('nowfilter').textContent = filterText(D.filter);
}
const filterText = f => [f.level === 'little' ? 'Little League, no leading off' : '', ...FUI.map(([k, , , say]) => f[k]?.length ? f[k].map(say).join(', ') : '')].filter(Boolean).join('; ') || 'every situation';
$('filters').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  if ('level' in b.dataset) { D.filter = cleanFilter({ ...D.filter, level: b.dataset.level }); drawFilters(); $(b.id).focus(); }
  else if (b.id === 'f-weak') { D.weak = !D.weak; b.setAttribute('aria-pressed', D.weak); }
  else if (b.id === 'f-clear') { D.filter = noFilter(); D.weak = false; drawFilters(); $('f-clear').focus(); }
  else { const k = b.dataset.k, v = k === 'outs' ? +b.dataset.v : b.dataset.v, a = D.filter[k]; D.filter[k] = a.includes(v) ? a.filter(x => x !== v) : FKEYS[k].filter(x => x === v || a.includes(x)); b.setAttribute('aria-pressed', D.filter[k].includes(v)); count(); }
  save();
  /* an untouched play that no longer fits is swapped right away */
  if (!D.run && !move && !thr && phase !== 'done' && phase !== 'end' && E.find(D.filter).length && !E.find(D.filter).some(x => x.id === S.id)) next(null, true);
};

/* ---------- assignments page ---------- */
function drawPacks() {
  const box = $('packs'); box.replaceChildren();
  for (const p of packs()) {
    const d = D.done[p.id], row = document.createElement('div'); row.className = 'pack';
    const a = document.createElement('div'), h = document.createElement('h3'), t = document.createElement('p'); h.textContent = p.n; t.textContent = `${p.d || cap(filterText(p.f)) + '.'} ${p.c} plays, ${p.g}% to pass.`; a.append(h, t);
    const s = document.createElement('div'); s.className = 'st' + (d?.pass ? ' done' : ''); s.textContent = d ? `${d.pass ? 'Passed' : 'Not passed yet'}, best ${num(d.best, 0, 100, 0)}%` : 'Not started';
    const b = document.createElement('div'); b.append(btn(d ? 'Play again' : 'Start', () => startRun(p), d?.pass ? '' : 'go'));
    if (!p.d) b.append(btn('Remove', () => { D.custom = D.custom.filter(x => x.id !== p.id); save(); drawPacks(); }, 'quiet'));
    row.append(a, s, b); box.append(row);
  }
}
$('codeform').onsubmit = e => {
  e.preventDefault(); const p = decode($('codein').value), m = $('codemsg');
  if (!p) { m.textContent = 'That code did not work. Copy the whole thing, starting with PLAY-, and try again.'; return; }
  if (D.custom.some(x => x.id === p.id)) m.textContent = 'You already have that one. It is in the list above.'; else { D.custom.push(p); save(); drawPacks(); m.textContent = `Added “${p.n}” to the list above.`; }
  $('codein').value = '';
};
$('makeform').onsubmit = e => {
  e.preventDefault(); const p = cleanPack({ n: $('aname').value || 'Coach assignment', f: D.filter, c: $('acount').value, g: $('agoal').value });
  if (!p) { toast('Those choices match no plays. Change them on the Practice page.'); return; }
  $('acount').value = p.c; $('agoal').value = p.g; $('codeout').value = encode(p); $('madecode').hidden = false;
};
$('makeform').oninput = () => { $('madecode').hidden = true; };
$('copycode').onclick = e => copy($('codeout').value, e.target);

/* ---------- trophies page ---------- */
function drawTrophies() {
  let i = LEVELS.length - 1; while (D.pts < LEVELS[i][0]) i--; const n = LEVELS[i + 1];
  $('level').textContent = `Your level: ${LEVELS[i][1]}. ${n ? `${(n[0] - D.pts).toLocaleString()} points to ${n[1]}.` : 'That is the top.'}`;
  $('levelbar').firstChild.style.width = n ? `${100 * (D.pts - LEVELS[i][0]) / (n[0] - LEVELS[i][0])}%` : '100%';
  $('case').innerHTML = TROPHIES.map(([id, name, how, val, goal, tier]) => { const has = D.tro[id]; return `<div class="tro ${has ? '' : 'no'}">${cup(tier)}<b>${name}</b><span>${how}${has ? '' : goal > 1 ? ` (${Math.min(goal, val())} of ${goal})` : ''}</span></div>`; }).join('');
  const tab = (t, k, names) => `<div><h3>${t}</h3>${Object.keys(names).map(x => { const [a, b] = D[k][x] || [0, 0]; return `<div class="bar"><span>${names[x]}</span><div><i style="width:${b ? 100 * a / b : 0}%"></i></div><span>${b ? `${a} of ${b}` : 'Not yet'}</span></div>`; }).join('')}</div>`;
  $('stats').innerHTML = tab('By position', 'pos', Object.fromEntries(E.POS.map(p => [p, cap(E.POS_NAME[p])]))) + tab('By skill', 'kind', E.KIND_NAME) + tab('By kind of play', 'group', { ...E.GROUPS, running: 'Steals and more' });
}
$('weak2').onclick = () => { D.weak = true; D.run = null; D.filter = noFilter(); save(); drawFilters(); location.hash = 'practice'; next(); };
let armed = 0; $('reset').onclick = e => {
  if (Date.now() - armed > 4000) { armed = Date.now(); e.target.textContent = 'Tap again to erase everything'; setTimeout(() => { $('reset').textContent = 'Erase my progress'; }, 4000); return; }
  armed = 0; const set = D.set, custom = D.custom, level = D.filter.level; try { localStorage.removeItem(KEY); } catch { /* nothing saved */ } D = load(); D.set = set; D.custom = custom; D.filter = cleanFilter({ level }); save(); e.target.textContent = 'Erase my progress'; drawFilters(); next(null, true); drawTrophies();
};

/* ---------- sound settings ---------- */
const repeat = () => phase === 'end' ? sayEnd() : phase === 'done' ? explain() : speakSetup();
function applySet() { Sound.set(D.set); Field.slow = D.set.slow; for (const k of ['voice', 'sound', 'slow']) $('t-' + k).setAttribute('aria-pressed', D.set[k]); }
for (const k of ['voice', 'sound', 'slow']) $('t-' + k).onclick = () => { D.set[k] = !D.set[k]; save(); applySet(); if (k === 'voice' && D.set.voice) repeat(); };
Sound.onStatus(x => { $('talk').classList.toggle('on', x === 'talking'); if (x === 'blocked') cue(); if (x !== 'quiet') $('mute').hidden = x !== 'blocked'; });

/* ---------- pages ---------- */
function route() {
  const h = location.hash.slice(1), v = ['practice', 'assignments', 'trophies'].includes(h) ? h : 'practice';
  for (const x of ['practice', 'assignments', 'trophies']) $('v-' + x).hidden = x !== v;
  document.querySelectorAll('nav a').forEach(a => a.hash === '#' + v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (v !== 'practice') Sound.stop(); if (v === 'assignments') { drawPacks(); count(); } if (v === 'trophies') drawTrophies(); if (v === 'practice') count();
  scrollTo(0, 0);
}
addEventListener('hashchange', route);
/* browsers only allow sound after the first tap */
function firstTouch(e) {
  keys = e.type === 'keydown'; // only keyboard players need a zone focused for them
  if (e.type === 'keydown' && ['Escape', 'Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
  Sound.unlock(); if (!$('start').hidden) return; // Play ball starts everything
  if (!spoken && !rolling && phase !== 'done' && phase !== 'end' && S && !$('v-practice').hidden && !e.target.closest?.('nav,button,.filters')) { spoken = true; Sound.say(S.setup.join(' ')); }
}
addEventListener('pointerup', firstTouch, true); addEventListener('keydown', firstTouch, true);

applySet(); drawFilters();
if (D.run?.end) D.run = null;
$('start').hidden = !D.set.voice;
next(null, true); // a new shuffled play every time, or the next one in an unfinished assignment
if (!S) { D.filter = noFilter(); drawFilters(); next(null, true); }
$('start').onclick = () => { Sound.unlock(); speakSetup(); };
route();
}
