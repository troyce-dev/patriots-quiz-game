// Run with: node --test tests/engine.test.js
const test = require('node:test'), assert = require('node:assert');
const E = require('../js/engine.js');

test('there are thousands of scenarios and ids are unique', () => {
  const a = E.all();
  assert.ok(a.length > 4000, 'only ' + a.length);
  assert.equal(new Set(a.map(x => x.id)).size, a.length);
});

test('every scenario is complete and playable', () => {
  for (const { id } of [...E.all(), ...E.all(true)]) {
    const s = E.scenario(id), c = s.play;
    for (const p of E.POS) {
      const j = c.jobs[p]; assert.ok(j, id + ' no job for ' + p);
      if (!j.has) assert.ok(j.why && !/undefined|null/.test(j.why), id + ' why ' + p);
      const z = E.zonePos(c, j.zone, p); assert.ok(z && z.every(Number.isFinite), id + ' zone ' + p + j.zone);
    }
    if (!s.job.has) {
      assert.ok(s.options.length >= 4, id + ' options ' + s.options.length);
      assert.ok(s.options.some(o => o.z === s.job.zone), id);
      for (const o of s.options) {
        assert.ok(Math.abs(o.p[0]) < 178 && o.p[1] > -42 && o.p[1] < 285, id + ' off the field ' + o.z + o.p);
        for (const q of s.options) if (q !== o) assert.ok(E.dist(o.p, q.p) >= 26, id + ' overlap');
      }
    }
    if (s.job.thr) {
      assert.ok(s.throws.some(t => t.z === s.job.thr.best), id + ' throw missing');
      for (const z in s.job.thr.ok) assert.ok(s.throws.some(t => t.z === z), id + ' ok throw missing ' + z);
    }
    assert.ok(!/undefined|null/.test(s.setup.join(' ') + c.lesson), id);
    assert.equal(E.grade(s, s.job.zone, s.job.thr && s.job.thr.best).grade, 'best', id);
    for (const o of s.options) for (const t of s.throws || [null]) {
      const g = E.grade(s, o.z, t && t.z); assert.ok(!/undefined|null/.test(JSON.stringify(g.steps.map(x => x.text))), id);
    }
  }
});

test('each throw goes to a player who is actually there', () => {
  for (const { id } of [...E.all(), ...E.all(true)]) {
    const c = E.scenario(id).play;
    let at = null;
    for (const l of c.legs) {
      if (at) assert.equal(l.from, at, id);
      if (l.from !== l.to && !c.jobs[l.to].recv) assert.equal(c.jobs[l.to].zone, l.zone, `${id}: ${l.to} is not at ${l.zone}`);
      at = l.to;
    }
    assert.ok(c.o + c.outs.length <= 3, id + ' too many outs');
    for (const x of c.outs) if (x.who !== 'B') assert.ok(c.b[x.who - 1], id + ' phantom runner ' + x.who);
  }
});

test('nobody shares a base, and nobody else goes for the ball', () => {
  for (const { id } of [...E.all(), ...E.all(true)]) {
    const c = E.scenario(id).play, seen = {};
    for (const p of E.POS) { const z = c.jobs[p].zone; if (['B1', 'B2', 'B3', 'BH', 'BALL'].includes(z)) { assert.ok(!seen[z], `${id}: ${p} and ${seen[z]} at ${z}`); seen[z] = p; } }
    assert.equal(c.jobs[c.F].zone, 'BALL');
  }
});

test('example 1: nobody out, runner on third, ground ball to second', () => {
  const back = E.scenario('gb-2B|001|0|back|2B'), inn = E.scenario('gb-2B|001|0|in|2B');
  assert.equal(back.job.thr.best, 'B1'); assert.ok(back.job.thr.ok.BH);
  assert.equal(inn.job.thr.best, 'BH'); assert.ok(inn.job.thr.ok.B1);
});
test('example 2: 5-4-3 from second base', () => {
  const s = E.scenario('gb-3B|110|1|-|2B');
  assert.equal(s.job.zone, 'B2'); assert.equal(s.job.thr.best, 'B1');
  assert.deepEqual(s.play.legs.map(l => l.to), ['2B', '1B']);
});
test('bad ids are rejected', () => {
  for (const x of ['', 'constructor|000|0|-|P', 'gb-2B|000|3|-|P', 'bu-P|000|0|-|P', 'gb-2B|000|0|in|2B', null]) assert.equal(E.scenario(x), null);
});
test('every line the coach can say is recorded', () => {
  const fs = require('node:fs'), lines = require('../tools/lines.js')(), have = new Set(fs.readdirSync(__dirname + '/../audio'));
  assert.deepEqual(lines.filter(l => !have.has(E.clip(l))), []);
  assert.equal(new Set(lines.map(E.clip)).size, lines.length);
});
test('Little League: no leads, no pickoffs, its own list', () => {
  const l = E.find({ level: 'little' }), r = E.find({});
  assert.ok(l.length > 6000); assert.ok(!l.some(x => x.id.startsWith('rd-12')) && r.some(x => x.id.startsWith('rd-12')));
  assert.ok(l.every(x => x.id.endsWith('|L')) && !r.some(x => x.id.endsWith('|L')));
  for (const { id } of l) { const s = E.scenario(id); for (const m of s.options.length ? s.options.map(o => o.z) : [null]) for (const t of s.throws || [null]) assert.ok(!/\blean|\bpick(s|ed)? off|pickoff|leadoff|\blead(s|ing)? off|(take|takes|taking|big|his) (a )?lead\b(?! runner)|strayed|secondary lead/i.test(s.setup.join(' ') + E.grade(s, m, t && t.z).steps.map(x => x.text).join(' ') + s.play.lesson), id); }
  assert.equal(E.scenario('rd-12|100|0|-|SS|L'), null); assert.equal(E.scenario('gb-2B|000|0|-|P|X'), null);
});
