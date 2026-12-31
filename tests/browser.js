// Browser checks. Serve the folder first (python3 -m http.server 8123), then: node tests/browser.js
const { chromium } = require('playwright'), assert = require('node:assert');
const URL = process.env.URL || 'http://localhost:8123/', KEY = 'baseball-situations.v1';
const E = require('../js/engine.js'), WORDS = Object.fromEntries(require('../tools/lines.js')().map(l => [E.clip(l), l]));
/* note each line instead of playing it, and move on right away */
const mock = () => { window.said = []; HTMLMediaElement.prototype.play = function () { window.said.push(this.src.split('/').pop()); setTimeout(() => { this.onplaying?.(); this.onended?.(); }, 1); return Promise.resolve(); }; };
const heard = async p => (await p.evaluate(() => said)).map(f => WORDS[f] || 'MISSING ' + f).join(' ');
let b; const errs = [];
async function open(state, opt = {}) {
  const c = await b.newContext({ viewport: { width: 1280, height: 800 }, ...opt }), p = await c.newPage();
  p.on('pageerror', e => errs.push(e.message)); if (!opt.real) await p.addInitScript(mock);
  if (state?.cur || !state) state = { ...state, run: { id: 't', n: 't', g: 70, ids: Array(9).fill(state?.cur || 'gb-2B|001|0|back|2B'), got: [] } };
  await p.addInitScript(([k, v]) => { if (v && !localStorage.getItem(k)) localStorage.setItem(k, v); }, [KEY, state && JSON.stringify(state)]);
  await p.goto(URL); await p.waitForSelector('.me'); if (!opt.cold) { if (await p.locator('#start').isVisible()) await p.click('#start'); await p.waitForSelector('.zone'); } return p;
}
const zone = (p, l) => p.locator(`.zone[aria-label="${l}"] circle.r`);
const mid = async l => { const r = await l.boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
const tap = async (p, l) => p.mouse.click(...await mid(zone(p, l)));
const phone = { viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true };
const T = {
  async 'the ball rolls out on the right line, then the choices appear'() {
    const p = await open(null, { cold: true }); await p.evaluate(() => { HTMLMediaElement.prototype.play = function () { window.said.push(this.src.split('/').pop()); window.el = this; return Promise.resolve(); }; window.step = f => { el.onplaying(); if (f) el.onended(); }; });
    const at = () => p.evaluate(() => { const m = [...document.querySelectorAll('#field g')].find(g => g.innerHTML.startsWith('<circle r="3.6')).at; return m.map(Math.round); });
    await p.click('#start'); for (let i = 0; i < 2; i++) await p.evaluate(() => step(true)); await p.waitForTimeout(150); assert.deepEqual(await at(), [0, 60]); assert.equal(await p.locator('.zone').count(), 0);
    await p.evaluate(() => step(false)); assert.match((await heard(p)), /Ground ball to the second baseman\.$/); await p.waitForTimeout(500); const mid = await at(); assert.ok(mid[1] > 5 && mid[1] < 106); assert.equal(await p.locator('.zone').count(), 0);
    await p.waitForSelector('.zone'); assert.deepEqual(await at(), [27, 106]);
    await p.click('text=Hear it again'); assert.equal(await p.locator('.zone').count(), 0); await p.click('#field', { position: { x: 30, y: 300 } }); await p.waitForSelector('.zone', { timeout: 2500 });
    await tap(p, 'Get the ball'); await p.click('text=Start over'); assert.deepEqual(await at(), [27, 106]); assert.ok(await p.locator('.zone').count());
  },
  async 'Little League: runners on the bag, own assignments and codes, kept after reload'() {
    const p = await open({ pts: 1 }); const n = await p.textContent('#count'); await p.click('#f-level-little'); assert.notEqual(await p.textContent('#count'), n); await p.waitForSelector('.zone');
    for (let i = 0; i < 5; i++) { assert.match(await p.evaluate(k => JSON.parse(localStorage.getItem(k)).cur, KEY), /\|L$/); assert.ok(await p.locator('#league').isVisible()); await p.click('button:text-is("Skip")'); }
    await p.click('#f-clear'); assert.equal(await p.getAttribute('#f-level-little', 'aria-pressed'), 'true');
    await p.goto(URL + '#assignments'); await p.click('text=Make the code'); const code = await p.inputValue('#codeout'); await p.fill('#codein', code); await p.click('text=Add assignment'); assert.match(await p.locator('.pack').last().textContent(), /Little League/);
    await p.locator('.pack button').first().click(); assert.ok(await p.evaluate(k => JSON.parse(localStorage.getItem(k)).run.ids.every(x => x.endsWith('|L')), KEY));
    const q = await open({ cur: 'gb-SS|111|0|back|P|L' }); const at = await q.evaluate(() => [...document.querySelectorAll('#field g')].filter(g => g.at && g.innerHTML.includes('#8a8f98')).map(g => g.at.map(Math.round).join())); for (const x of ['64,64', '0,127', '-64,64']) assert.ok(at.includes(x), at.join(' '));
  },
  async 'voice off: the ball still rolls by itself'() { const p = await open({ cur: 'xb-LC|100|1|-|SS', set: { voice: false } }); assert.ok(await p.locator('.zone').count() > 3); },
  async 'opens on a different play each time'() {
    const p = await open({ pts: 1 }, { cold: true }), ids = []; for (let i = 0; i < 8; i++) { await p.reload(); ids.push(await p.evaluate(k => JSON.parse(localStorage.getItem(k)).cur, KEY)); }
    assert.ok(new Set(ids).size >= 7, ids.join()); ids.forEach((x, i) => assert.notEqual(x, ids[i - 1]));
  },
  async 'recordings really play, in order, with no errors'() {
    const p = await open(null, { real: true, cold: true }), got = []; p.on('response', r => /audio/.test(r.url()) && got.push(r.status()));
    await p.evaluate(() => { window.ends = 0; const o = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { window.el = this; return o.call(this); }; });
    await p.click('#start'); await p.waitForSelector('#talk.on'); await p.waitForTimeout(700); const [a, s1] = await p.evaluate(() => [el.currentTime, el.src]); assert.ok(a > 0.2, 'time ' + a);
    await p.waitForFunction(s => el.src !== s, s1); assert.ok(await p.locator('#mute').isHidden()); assert.ok(got.every(x => x < 400));
  },
  async 'example 1 by dragging'() {
    const p = await open(); for (const l of ['Get the ball', 'Throw to first']) { const a = await mid(p.locator('.me')), z = await mid(zone(p, l)); await p.mouse.move(...a); await p.mouse.down(); await p.mouse.move(...z, { steps: 5 }); await p.mouse.up(); }
    await p.click('text=Make the play'); assert.match(await p.textContent('#result'), /Right play/); await p.waitForSelector('text=Watch it again'); assert.equal(await p.locator('.stamp').count(), 1);
    const s = await heard(p); assert.ok(!/MISSING/.test(s)); assert.match(s, /Nobody out, runner on third/); assert.match(s, /Right play/);
  },
  async 'zones work under teammates, on phone too'() {
    for (const o of [{}, phone]) for (const [id, l] of [['gb-C|010|0|-|P', 'Cover home'], ['rd-3H|001|0|-|P', 'Cover home'], ['li-P|100|0|-|1B', 'Cover 1st'], ['gb-1B|100|0|-|1B', 'Back up the ball']]) {
      const p = await open({ cur: id }, o); if (!await zone(p, l).count()) continue; await tap(p, l); assert.match(await p.textContent('#steps'), new RegExp('You go: ' + l), id); await p.context().close();
    }
  },
  async 'touching yourself does not pick a zone'() { const p = await open(); await p.mouse.click(...await mid(p.locator('.me'))); assert.ok(!/You go/.test(await p.textContent('#steps'))); },
  async 'throw step does not give the answer away'() {
    const seen = new Set(); for (const l of ['Cutoff to home', 'Cover 3rd', 'Cover 2nd']) { const p = await open({ cur: 'si-LF|010|0|-|3B' }); if (await zone(p, l).count()) { await tap(p, l); seen.add((await p.textContent('#steps')).replace(/You go: (Cutoff to home|Cover ...)/, '')); } } assert.equal(seen.size, 1);
  },
  async 'keyboard only, focus kept, first call read'() {
    const p = await open(null, { cold: true }); await p.locator('#start').focus(); await p.keyboard.press('Enter'); await p.waitForSelector('.zone'); await p.locator('.zone[aria-label="Get the ball"]').focus(); await p.keyboard.press('Enter'); assert.match(await p.evaluate(() => document.activeElement.getAttribute('aria-label')), /Throw/); assert.ok(await p.evaluate(() => said.length)); await p.keyboard.press('Enter'); assert.ok(await p.locator('text=Make the play').isEnabled());
  },
  async 'reduced motion still shows both outs and throws'() {
    const p = await open({ cur: 'gb-3B|110|1|-|2B' }, { reducedMotion: 'reduce' }); await tap(p, 'Cover 2nd'); await tap(p, 'Throw to first'); await p.click('text=Make the play'); await p.waitForTimeout(100); assert.equal(await p.locator('.stamp').count(), 2); assert.equal(await p.locator('#field path[stroke-dasharray="5 4"]').count(), 2);
  },
  async 'a whole assignment, score stays up, leaving works with no matches'() {
    const p = await open({ filter: { bases: ['000'], group: ['running'] } }); await p.goto(URL + '#assignments'); await p.locator('.pack button').first().click();
    for (let i = 0; i < 8; i++) {
      await p.waitForSelector('.zone');
      for (let k = 0; k < 2 && await p.locator('.zone').count() && !await p.locator('button:text-is("Make the play")').isEnabled(); k++) { await p.locator('.zone').first().focus(); await p.keyboard.press('Enter'); }
      await p.click('text=Make the play'); await p.click(i < 7 ? 'button:text-is("Next play")' : 'text=See your score');
    }
    await p.waitForTimeout(4500); assert.match(await p.textContent('#result'), /assed/); await p.click('text=All assignments'); await p.waitForTimeout(150); assert.match(await p.locator('.pack .st').first().textContent(), /best/);
    await p.click('nav a:has-text("Practice")'); assert.ok(await p.locator('#run').isHidden());
  },
  async 'coach codes'() {
    const p = await open(); await p.goto(URL + '#assignments'); await p.fill('#aname', '<img src=x onerror=alert(1)> Señor ⚾'); await p.click('text=Make the code'); const code = await p.inputValue('#codeout');
    for (const t of [code + ' due Friday', code.slice(0, 40) + '\n' + code.slice(40)]) { await p.fill('#codein', 'From coach: ' + t); await p.click('text=Add assignment'); assert.match(await p.textContent('#codemsg'), /Added|already/); }
    for (const t of ['', 'PLAY-abc', 'hello']) { await p.fill('#codein', t); await p.click('text=Add assignment'); assert.match(await p.textContent('#codemsg'), /did not work/); }
    assert.equal(await p.locator('.pack').count(), 9); assert.equal(await p.locator('.pack img').count(), 0);
  },
  async 'phone: field returns to view, no sideways scroll'() {
    const p = await open(null, phone); await tap(p, 'Get the ball'); await tap(p, 'Throw to first'); await p.tap('text=Make the play'); await p.waitForTimeout(700); await p.evaluate(() => scrollTo(0, 500)); await p.tap('button:text-is("Next play")'); await p.waitForTimeout(900);
    assert.ok((await p.locator('.fieldwrap').boundingBox()).y > -2); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  },
  async 'damaged saves do not break it'() {
    for (const s of [{ run: { ids: ['gb-2B|001|0|back|2B'], got: [null] } }, { run: 5, pos: [], filter: { pos: 'x' }, custom: [1, null], missed: [null], set: 3 }, { pts: 'abc', done: [], cur: 7 }]) { const p = await open(s); assert.ok(await p.locator('.zone').count()); await p.goto(URL + '#trophies'); await p.waitForTimeout(100); }
  },
  async 'every play animates, everyone ends on the field'() {
    const p = await open(null, { reducedMotion: 'reduce' });
    const bad = await p.evaluate(async () => { const out = [], seen = {}; for (const x of Engine.all()) { const k = x.id.split('|').slice(0, 4).join('|'); if (seen[k]) continue; seen[k] = 1; const s = Engine.scenario(x.id); Field.show(s); await Field.play({ move: s.job.zone }); const n = document.querySelectorAll('.stamp').length; if (n !== s.play.outs.length) out.push(k + ' stamps ' + n); for (const g of document.querySelectorAll('#field g')) if (g.at && (!g.at.every(Number.isFinite) || Math.abs(g.at[0]) > 185 || g.at[1] < -48 || g.at[1] > 300)) out.push(k + ' at ' + g.at); } return out; });
    assert.deepEqual(bad.slice(0, 10), []);
  }
};
(async () => {
  b = await chromium.launch(); let bad = 0;
  await Promise.all(Object.entries(T).map(async ([n, f]) => { try { await f(); console.log('ok   ' + n); } catch (e) { bad++; console.log('FAIL ' + n + ': ' + e.message.slice(0, 500)); } }));
  if (errs.length) { bad++; console.log('page errors', [...new Set(errs)]); }
  await b.close(); process.exit(bad ? 1 : 0);
})();
