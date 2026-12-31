// Every sentence the coach can say. Used to record the voice files and to test that none are missing.
const E = require('../js/engine.js');
module.exports = function lines() {
  const all = new Set(), add = t => { if (t) for (const x of E.sentences(t)) all.add(x); };
  for (const { id } of [...E.all(), ...E.all(true)]) {
    const s = E.scenario(id); s.setup.forEach(add); add(s.play.lesson); add(s.job.thr?.prompt);
    for (const m of s.job.has ? [null] : s.options.map(o => o.z)) for (const t of s.throws ? s.throws.map(x => x.z) : [null]) E.grade(s, m, t).steps.forEach(q => add(q.text));
  }
  ['Right play!', 'Close.', 'Not this time.', 'Assignment passed.', 'Not passed yet.'].forEach(add);
  for (let i = 0; i <= 100; i++) add(`You scored ${i} percent.`);
  return [...all];
};
