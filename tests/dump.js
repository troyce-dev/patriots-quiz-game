// Prints every play in a group in a compact form, for a coach to read. Usage: node tests/dump.js ground
const E = require('../js/engine.js'), g = process.argv[2], seen = new Set();
for (const x of E.all().filter(x => !g || x.group === g)) {
  const [play, b, o, v] = x.id.split('|'), k = [play, b, o, v].join('|'); if (seen.has(k)) continue; seen.add(k);
  const c = E.scenario(x.id).play;
  console.log(`\n## ${k}  (${E.basesText([...b].map(n => n === '1'))}, ${o} out${v === '-' ? '' : ', ' + v})  ball: ${c.legs.map(l => `${l.from}>${l.to}@${l.zone}`).join(' ') || 'catch only'}  outs: ${c.outs.map(q => q.who + '@' + q.leg).join(' ')}  runners: ${JSON.stringify(c.runTo)}`);
  for (const p of E.POS) { const j = c.jobs[p]; console.log(`${p}: ${j.zone}${Object.keys(j.ok).length ? ' ok:' + Object.keys(j.ok) : ''}${j.thr ? ` THROW ${j.thr.best}${Object.keys(j.thr.ok).length ? ' ok:' + Object.keys(j.thr.ok) : ''} [${j.thr.why}]` : ''} - ${j.why}`); }
  console.log('Lesson: ' + c.lesson);
}
