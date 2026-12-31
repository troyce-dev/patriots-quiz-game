/* Baseball rules engine.
   Given a play, the runners, the outs and the game situation, works out what all nine
   defenders should do, where the ball goes, and why. No DOM code in here, so it can be tested in Node.
   Units are feet-ish: home plate is (0,0), +y runs toward center field. */
(function (root) {
'use strict';

const POS = ['P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
const POS_NAME = { P: 'pitcher', C: 'catcher', '1B': 'first baseman', '2B': 'second baseman', '3B': 'third baseman', SS: 'shortstop', LF: 'left fielder', CF: 'center fielder', RF: 'right fielder' };
const POS_FIELD = { P: 'pitcher', C: 'catcher', '1B': 'first base', '2B': 'second base', '3B': 'third base', SS: 'shortstop', LF: 'left field', CF: 'center field', RF: 'right field' };
const BASE = { B1: [63.6, 63.6], B2: [0, 127.3], B3: [-63.6, 63.6], BH: [0, 0] };
const BASE_NAME = { B1: 'first', B2: 'second', B3: 'third', BH: 'home' };
const START = { P: [0, 60], C: [0, -13], '1B': [60, 92], '2B': [38, 128], '3B': [-60, 92], SS: [-38, 128], LF: [-100, 182], CF: [0, 220], RF: [100, 182] };
const START_IN = Object.assign({}, START, { '1B': [52, 72], '2B': [32, 100], '3B': [-52, 72], SS: [-32, 100] });
const START_BUNT = Object.assign({}, START, { '1B': [50, 66], '3B': [-50, 66] });

/* ---------- small helpers ---------- */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k];
const len = a => Math.hypot(a[0], a[1]);
const unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };
const dist = (a, b) => len(sub(a, b));
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return (h ^ (h >>> 15)) >>> 0; }

/* the coach's lines are recorded one sentence per file, named by a hash of the words */
const sentences = t => (String(t).match(/[^.!?]+[.!?]*"?/g) || []).map(x => x.trim()).filter(Boolean);
const clip = line => hash(line).toString(36) + '.mp3';

/* ---------- play catalogue ---------- */
const GROUPS = {
  ground: 'Ground balls', bunt: 'Bunts', single: 'Outfield singles', extra: 'Extra-base hits',
  fly: 'Fly balls', pop: 'Pop-ups', liner: 'Line drives', running: 'Steals, rundowns, wild pitches'
};
const PLAYS = {};
const def = (id, group, F, ball, call) => { PLAYS[id] = { id, group, F, ball, call }; };
def('gb-P', 'ground', 'P', [4, 40], 'Ground ball right back to the pitcher.');
def('gb-C', 'ground', 'C', [14, 22], 'Slow dribbler out in front of the plate. The catcher has it.');
def('gb-1B', 'ground', '1B', [38, 84], 'Ground ball to the first baseman.');
def('gb-2B', 'ground', '2B', [27, 106], 'Ground ball to the second baseman.');
def('gb-SS', 'ground', 'SS', [-27, 106], 'Ground ball to the shortstop.');
def('gb-3B', 'ground', '3B', [-38, 84], 'Ground ball hit sharply to the third baseman.');
def('bu-1B', 'bunt', '1B', [25, 27], 'Bunt down the first-base side. The first baseman has it.');
def('bu-P', 'bunt', 'P', [2, 32], 'Bunt back toward the mound. The pitcher has it.');
def('bu-3B', 'bunt', '3B', [-25, 27], 'Bunt pushed down the third-base line. The third baseman has it.');
def('si-LF', 'single', 'LF', [-92, 160], 'Base hit to left field.');
def('si-CF', 'single', 'CF', [0, 192], 'Base hit up the middle to center field.');
def('si-RF', 'single', 'RF', [92, 160], 'Base hit to right field.');
def('xb-LC', 'extra', 'CF', [-66, 226], 'Deep drive into the gap in left-center. It rolls toward the fence and the center fielder runs it down.');
def('xb-RC', 'extra', 'RF', [66, 226], 'Deep drive into the gap in right-center. It rolls toward the fence and the right fielder runs it down.');
def('xb-LL', 'extra', 'LF', [-140, 160], 'Fair ball down the left-field line, rolling into the corner.');
def('xb-RL', 'extra', 'RF', [140, 160], 'Fair ball down the right-field line, rolling into the corner.');
def('fl-LF', 'fly', 'LF', [-88, 192], 'Fly ball to left field, medium deep.');
def('fl-CF', 'fly', 'CF', [10, 232], 'Fly ball to center field, medium deep.');
def('fl-RF', 'fly', 'RF', [88, 192], 'Fly ball to right field, medium deep.');
def('po-M', 'pop', '3B', [-18, 62], 'High pop-up near the mound.');
def('po-SS', 'pop', 'SS', [-30, 112], 'High pop-up to the shortstop.');
def('po-F', 'pop', 'C', [24, -22], 'Foul pop-up behind the plate, first-base side.');
def('po-L', 'pop', 'LF', [-78, 132], 'Shallow fly to left, behind third base. Shortstop and left fielder both have a shot at it.');
def('po-CC', 'pop', 'CF', [-8, 172], 'Bloop to shallow center, behind second base. Shortstop and center fielder are both going for it.');
def('po-R', 'pop', 'RF', [78, 132], 'Shallow fly to right, behind first base. Second baseman and right fielder both have a shot at it.');
def('li-P', 'liner', 'P', [0, 56], 'Line drive snagged by the pitcher. The runners were leaning.');
def('li-1B', 'liner', '1B', [44, 92], 'Line drive caught by the first baseman. The runners were leaning.');
def('li-2B', 'liner', '2B', [32, 122], 'Line drive caught by the second baseman. The runners were leaning.');
def('li-SS', 'liner', 'SS', [-32, 122], 'Line drive caught by the shortstop. The runners were leaning.');
def('li-3B', 'liner', '3B', [-44, 92], 'Line drive caught by the third baseman. The runners were leaning.');
def('st-2', 'running', 'C', [0, -13], 'The runner on first is stealing second.');
def('st-3', 'running', 'C', [0, -13], 'The runner on second is stealing third.');
def('st-13', 'running', 'C', [0, -13], 'First-and-third play. The runner on first takes off for second.');
def('wp', 'running', 'C', [-14, -34], 'Wild pitch. It gets past the catcher and rolls toward the backstop.');
def('rd-12', 'running', '1B', [48, 78], 'The pitcher picks off the runner at first. The first baseman has the ball and the runner is caught between first and second.');
def('rd-3H', 'running', 'C', [-14, 12], 'The runner on third is caught between third and home. The catcher has the ball and is running at him.');

/* Little League: runners stay on the base until the pitch reaches the batter, so there are no leads and no pickoffs.
   Steals and wild pitches stay in, because the runner may go once the pitch gets there. */
const LITTLE_CALL = {
  'st-2': 'The pitch reaches the batter and the runner on first takes off for second.',
  'st-3': 'The pitch reaches the batter and the runner on second takes off for third.',
  'st-13': 'First-and-third play. The pitch reaches the batter and the runner on first takes off for second.'
};
const callText = (id, little) => !little ? PLAYS[id].call : LITTLE_CALL[id] || PLAYS[id].call.replace('The runners were leaning.', 'The runners took off on the hit.');

/* which base/out states each play makes sense in */
function applies(id, b, o, little) {
  if (little && id === 'rd-12') return false;
  const g = PLAYS[id].group, any = b[0] || b[1] || b[2];
  switch (g) {
    case 'bunt': return any && o < 2;
    case 'fly': return o < 2;
    case 'liner': return any && o < 2;
    case 'running':
      if (id === 'st-2') return b[0] && !b[1] && !b[2];
      if (id === 'st-3') return b[1] && !b[2];
      if (id === 'st-13') return b[0] && !b[1] && b[2];
      if (id === 'wp') return any;
      if (id === 'rd-12') return b[0] && !b[1] && !b[2];
      if (id === 'rd-3H') return b[2] && !b[0];
  }
  return true;
}
function variants(id, b, o) {
  const g = PLAYS[id].group;
  if (g === 'ground' && b[2] && o < 2) return ['back', 'in'];
  if (g === 'bunt' && b[2] && !(b[0] && b[1])) return ['back', 'in'];
  if (id === 'st-2') return ['R', 'L'];
  return ['-'];
}

/* ---------- words ---------- */
const OUTS = ['Nobody out', 'One out', 'Two outs'];
function basesText(b) {
  const k = b.map(x => x ? 1 : 0).join('');
  return { '000': 'nobody on', '100': 'runner on first', '010': 'runner on second', '001': 'runner on third', '110': 'runners on first and second', '101': 'runners on first and third', '011': 'runners on second and third', '111': 'bases loaded' }[k];
}
const cap = s => s[0].toUpperCase() + s.slice(1);

/* ---------- building a play ---------- */
function build(id, b, o, v, little) {
  const pl = PLAYS[id], g = pl.group, F = pl.F;
  const [r1, r2, r3] = b, any = r1 || r2 || r3, loaded = r1 && r2 && r3, tight = v === 'in';
  let ball = pl.ball.slice();
  if (g === 'ground' && tight && { '1B': 1, '2B': 1, '3B': 1, SS: 1 }[F]) {
    ball = { '1B': [38, 52], '3B': [-38, 52], '2B': [24, 84], SS: [-24, 84] }[F];
  }
  const ctx = { id, g, F, b, o, v, little: !!little, ball, tight, jobs: {}, legs: [], outs: [], runTo: {}, target: null, start: tight && g === 'ground' ? START_IN : g === 'bunt' ? START_BUNT : START };
  const J = (p, zone, why, extra) => { ctx.jobs[p] = Object.assign({ zone, why, ok: {} }, extra); };
  const nm = p => 'the ' + POS_NAME[p];

  if (g === 'ground' || g === 'liner') infield();
  else if (g === 'bunt') bunt();
  else if (g === 'single' || g === 'fly') outfield();
  else if (g === 'extra') extra();
  else if (g === 'pop') pop();
  else running();

  if (little && id.startsWith('st-')) ctx.lesson = 'In Little League the runner has to wait for the pitch to reach the batter, so a quick, accurate throw has a good chance. ' + ctx.lesson;
  zones(ctx);
  return ctx;

  /* ===== ground balls and line drives share the same coverage ===== */
  function infield() {
    const gb = g === 'ground';
    const d = gb ? groundDecision() : linerDecision();
    if (gb && o === 2) for (const [z, on] of [['B2', r1], ['B3', r1 && r2], ['BH', loaded]])
      if (on && z !== d.best && !d.ok[z]) d.ok[z] = `There is a force at ${BASE_NAME[z]}, so that ends the inning too. A shorter or easier throw is safer.`;
    if (gb && F === '1B' && d.best === 'B1') d.why += ' If you can beat the batter to the bag, wave the pitcher off and step on it yourself. If not, flip it to the pitcher.';
    ctx.target = d.best;
    const left = F === '3B' || F === 'SS';
    const at2 = left ? '2B' : 'SS', at1 = F === '1B' ? 'P' : '1B', atH = F === 'C' ? 'P' : 'C';
    const self3 = F === '3B' && d.best === 'B3', selfH = F === 'C' && d.best === 'BH' && loaded, self1 = F === '1B' && d.best === 'B1' && !gb;
    const at3 = F === '3B' ? (self3 ? '3B' : 'SS') : '3B';
    const cover = { B1: self1 ? '1B' : at1, B2: at2, B3: at3, BH: selfH ? 'C' : atH };
    const throwTo2 = d.seq.includes('B2');

    J(F, 'BALL', gb ? 'It is hit to you, so go get it. Field it out in front, then make the throw.' : 'Catch it first. That is one out already.', { thr: { best: d.best, ok: d.ok, why: d.why } });

    if (F !== '1B') J('1B', 'B1', gb ? 'Get to the bag early and give a big target. ' + (d.seq.includes('B1') ? 'The throw is coming to you.' : 'The next throw could be to you.') : 'Get back to the bag. ' + (r1 ? little ? 'If the runner on first took off, you can double him off.' : 'If the runner on first was leaning, you can double him off.' : 'Be a target.'));

    if (F !== 'P') {
      if (F === '1B') J('P', 'B1', gb ? 'Any ball hit to the right side, the pitcher breaks for first. The first baseman left the bag to field it, so first base is yours.' : r1 ? 'The ball is on the right side, so break for first. If the first baseman cannot beat the runner back to the bag, he needs you there.' : 'Break for first on every ball to the right side. It is a good habit, even though nobody is on first this time.');
      else if (F === 'C') (r2 || r3) ? J('P', 'BH', 'The catcher left home to field the ball. With a runner in scoring position, somebody has to cover the plate, and that is you.')
        : J('P', 'MID', 'Let the catcher take it and get out of the throwing lane. Stay in the middle, ready to help.', { ok: { BH: 'Covering home when the catcher leaves is a good habit. With nobody in scoring position, staying out of the throwing lane matters more.' } });
      else if (F === '2B' && !r2 && !r3) J('P', 'LANE1', 'Any ball hit to the right side, the pitcher breaks toward first. ' + (gb ? 'The first baseman should beat you to the bag, but if he went for the ball you are there.' : 'You broke that way when it was hit, which is right. Now that it is caught, stay ready for a bad throw.'), { ok: { B1: 'Right idea: break to first on every ball to the right side. The first baseman is already on the bag here, so pull up short and stay ready.' } });
      else if (r2 || r3) J('P', 'BUH', 'With a runner in scoring position, the next throw could go home. The catcher has the plate, so get behind him and back it up.', { ok: F === '2B' ? { LANE1: 'Breaking toward first on a ball to the right side is the right first step. The first baseman has the bag, so once you see that, get behind home.', B1: 'Right first step: break to first on every ball to the right side. The first baseman is on the bag, so once you see that, get behind home.' } : {} });
      else J('P', 'MID', 'The infielders have every base. Stay out of the throwing lanes and be ready in the middle for a bad throw or a rundown.');
    }
    if (F !== 'C') {
      if (gb && !any) J('C', 'BU1', 'Nobody is on, so you do not need to guard the plate. Run down the line behind the batter and back up the throw to first.');
      else J('C', 'BH', d.seq[0] === 'BH' ? 'The throw is coming to you. Get to the plate and give a target.' : 'With a runner on, home plate is yours. Stay there, call out the play, and be ready for a throw.',
        gb && !r2 && !r3 ? { ok: { BU1: 'Some coaches do send the catcher to back up first with only a runner on first. The safe rule is simple: runner on, stay home.' } } : {});
    }
    if (F !== '2B') {
      if (left) J('2B', 'B2', 'The ball is on the left side, so second base is yours. ' + (throwTo2 ? (gb && o < 2 ? 'Get there early, face the throw and be ready to turn it.' : 'The throw is coming to you, so get there early and give a target.') : 'Somebody has to be on the bag, even when the first throw goes somewhere else.'), gb && !any ? { ok: { BU1: 'Helping back up first is not wasted, but the catcher and right fielder have that. Second base would be empty.' } } : {});
      else if (F === '1B') J('2B', 'BUF', gb ? 'The ball is on your side but the first baseman has it. Get behind him in case it gets through.' : 'You broke in behind the first baseman when it was hit, which is right. Now that he caught it, stay ready for a bad throw.', { ok: { B1: 'Good hustle. If the pitcher is slow getting over, you may have to cover first. The pitcher has it here.' } });
      else if (throwTo2) J('2B', 'BU2', 'The shortstop is taking the throw at second. Get behind the bag in case the throw gets away.', { ok: { B2: 'Either middle infielder can take this one if you talk before the pitch. The usual call is shortstop covers, second baseman backs up.' } });
      else J('2B', d.best === 'B1' || gb ? 'BU1' : 'BU2', d.best === 'B1' || gb ? 'The shortstop has second and the first baseman has first. Slide over behind first and back up the throw.' : 'The shortstop has second. Get behind the bag and back it up.');
    }
    if (F !== 'SS') {
      if (F === '3B') {
        if ((r2 || r3) && !self3) J('SS', 'B3', gb ? 'The third baseman left the bag to field the ball. There is a runner who could use third, so cover it.' : 'The third baseman moved off the bag to catch the ball. Get to third in case there is a throw there.', { ok: { BUF: 'Backing up the third baseman is your first step. With a runner in scoring position, you still have to get to the open bag.' } });
        else J('SS', 'BUF', gb ? 'The third baseman has it. Get behind him in case it kicks off his glove. The second baseman has second.' : 'You moved behind the third baseman when it was hit, which is right. Now that he caught it, stay ready in case his throw or tag goes wrong.',
          gb && r1 && !r2 && !r3 ? { ok: { B3: 'Good thinking. Third is empty and the runner from first could try for it. Back up the ball first, then go to the bag.' } } : {});
      } else J('SS', 'B2', (F === 'P' || F === 'C' ? 'Ball in front of the infield: the shortstop covers second. ' : 'The ball is on the right side, so second base is yours. ') + (throwTo2 ? 'The throw is coming to you.' : 'Be there in case the runner keeps going or gets caught in between.'), F === 'P' && throwTo2 ? { ok: { BU2: 'Either middle infielder can take this one if you talk before the pitch. The usual call is shortstop covers, second baseman backs up.' } } : {});
    }
    if (F !== '3B') J('3B', 'B3', d.best === 'B3' ? 'Get back to the bag. The throw is coming to you.' : 'The ball is not yours, so third base is. ' + (any ? 'Get to the bag and find the runners.' : 'Get to the bag and keep an eye on the batter.'));
    const caught = p => `You broke in behind the ${POS_NAME[p]} when it was hit, which is right. Now that he caught it, stay ready for a bad throw.`;
    if (!gb && F === 'SS' && d.best === 'B3') J('LF', 'BU3', 'The ball is caught and the throw is going to third. Get behind the bag, because an overthrow scores the run.', { ok: { DEEP: 'Breaking in behind the shortstop is a good first step. Now that he caught it, back up the throw to third.' } });
    else if (left) J('LF', 'DEEP', gb ? 'Charge in behind the infielder. If the ball gets through, you keep it to one base.' : caught(F));
    else if (F === '2B' && throwTo2) J('LF', 'BU2', 'The throw is going from the right side to second. If it gets away, it is headed right at you.', r2 || r3 ? { ok: { BU3: 'Backing up third is your usual job, and it is not wasted here. The first throw is going to second though, and a miss comes right at you.' } } : {});
    else J('LF', 'BU3', 'Come in toward third. If a runner goes for third and the throw gets away, you are the only one behind it.');
    if (!gb && F === '2B' && throwTo2) J('CF', 'BU2', 'The ball is caught and the throw is going to second. Get in line behind the bag.', { ok: { DEEP: 'Breaking in behind the second baseman is a good first step. Now that he caught it, back up the throw to second.' } });
    else if (F === '2B') J('CF', 'DEEP', gb ? 'Charge in behind the second baseman. If the ball gets through, it is yours.' : caught(F), { ok: { BU2: 'Backing up second is usually your job on a ground ball. On this one the ball itself is closer to you if it gets through.' } });
    else J('CF', 'BU2', throwTo2 ? 'The throw is going to second. Be in line behind the bag so a bad throw does not roll to the fence.' : 'Any ball on the infield, the center fielder heads in behind second base. A throw could end up there at any time.');
    if (F === '1B') J('RF', 'DEEP', gb ? 'Charge in behind the first baseman. If it gets by him, you are the only one there.' : caught(F), gb ? { ok: { BU1: 'Backing up first is a good habit, and the pitcher may have to catch a throw on the run. Get behind the first baseman first, in case the ball gets through.' } } : {});
    else J('RF', 'BU1', 'On a ground ball to any other infielder, the right fielder runs in to back up first. An overthrow there is an extra base if you are standing still.');
    if (!gb && F !== '1B') ctx.jobs.RF.why = r1 ? 'Runners are scrambling back and a throw could go to first. Back it up.' : 'Come in toward first out of habit. Nobody is on first here, so this is just in case the ball gets loose.';

    /* the ball's trip */
    let n = o + (gb ? 0 : 1), at = F;
    if (!gb) ctx.outs.push({ leg: -1, who: 'B' });
    for (const base of d.seq) {
      if (n >= 3) break;
      const rec = cover[base];
      ctx.legs.push({ from: at, to: rec, zone: base });
      ctx.outs.push({ leg: ctx.legs.length - 1, who: gb ? { B1: 'B', B2: '1', B3: '2', BH: '3' }[base] : { B1: '1', B2: '2', B3: '3' }[base] });
      at = rec; n++;
    }
    if (ctx.legs.length > 1) {
      const p = ctx.legs[0].to, to = ctx.legs[1].zone, first = ctx.legs[0].zone;
      if (p !== F) ctx.jobs[p].thr = { best: to, ok: {}, why: `You got the out at ${BASE_NAME[first]}. Now throw to ${BASE_NAME[to]} to finish the double play.` };
    }
    /* runners */
    if (gb) {
      ctx.runTo.B = 'B1';
      if (r1) ctx.runTo[1] = 'B2';
      if (r2) ctx.runTo[2] = r1 || F === '1B' || F === '2B' || o === 2 ? 'B3' : 'B2';
      if (r3) ctx.runTo[3] = d.seq[0] === 'B2' || loaded || tight || o === 2 || !(F === 'P' || F === 'C') ? 'BH' : 'B3';
      if (r2 && r3 && !r1 && ctx.runTo[3] === 'B3') ctx.runTo[2] = 'B2';
    } else ctx.lean = true;
    ctx.lesson = d.lesson;
  }

  function groundDecision() {
    const sure = 'Two outs, so you only need one. ';
    if (o === 2) {
      const L = 'With two outs, get the easiest out. No run counts if the batter is out before he reaches first, or if the third out is a force.';
      if (F === '3B' && r1 && r2) return { seq: ['B3'], best: 'B3', ok: { B1: 'That works if the throw is good, but the force at third is only a few steps away and needs no throw.', B2: 'There is a force at second, but third is much closer.' }, why: sure + 'With runners on first and second there is a force at third, and it is only a few steps away. Step on the bag.', lesson: L };
      if (F === 'SS' && r1) return { seq: ['B2'], best: 'B2', ok: { B1: 'First base works too, but the flip to second is shorter and safer.' }, why: sure + 'The force at second is the shortest throw.', lesson: L };
      if (F === 'C' && loaded) return { seq: ['BH'], best: 'BH', ok: { B1: 'First base gets the out too, but stepping on the plate needs no throw.' }, why: sure + 'Bases loaded means there is a force at home. Step on the plate.', lesson: L };
      const ok = {};
      if (r1 && F !== 'C' && F !== '3B') ok.B2 = 'There is a force at second and it works. First is the simpler play here.';
      if (r1 && F === '3B') ok.B2 = 'There is a force at second and it works, as long as the second baseman is there in time.';
      if (loaded && F === 'P') ok.BH = 'There is a force at home and it works. First is the play your team practices the most.';
      return { seq: ['B1'], best: 'B1', ok, why: sure + 'Take the sure out at first and the inning is over.', lesson: L };
    }
    if (!any) return { seq: ['B1'], best: 'B1', ok: {}, why: 'Nobody is on, so the only out is at first.', lesson: 'Nobody on: field it, throw to first, and everyone else backs up.' };
    if (F === 'C') {
      if (loaded) return { seq: ['BH', 'B1'], best: 'BH', ok: { B1: 'You get an out, but the run scores. The plate is right there.' }, why: 'Bases loaded means there is a force at home. Step on the plate, then throw to first for two.', lesson: 'Bases loaded, the plate is a force. No tag needed.' };
      if (r3 && tight) return { seq: ['BH'], best: 'BH', ok: { B1: 'You get an out, but the run you had to stop scores.' }, why: 'The runner on third is coming and this run decides the game. Flip it to the pitcher covering home, low and firm. There is no force, so he needs to make the tag.', lesson: 'When one run decides the game, stop the runner at the plate.' };
      const ok = {};
      if (r1) ok.B2 = 'If it was hit hard enough you might get the lead runner. On a slow dribbler, the sure out is better.';
      if (r1 && r2) { ok.B3 = 'There is a force at third, and a great play gets it. On a slow dribbler, the sure out is better.'; }
      return { seq: ['B1'], best: 'B1', ok, why: (r3 ? 'Stare at the runner on third so he goes back. Then ' : 'This is a slow roller, so ') + 'take the sure out at first.', lesson: 'On slow rollers, get one sure out.' };
    }
    if (loaded) {
      const home = tight || F === 'P';
      if (home) return { seq: ['BH', 'B1'], best: 'BH', ok: tight ? (o === 1 ? { ...(F === '3B' ? { B3: 'Stepping on third is a force out and needs no throw. Then throw to first for two. If you do not get the second out, the big run scores.' } : {}), B2: 'Second to first also ends the inning if you turn it. If you do not turn it, the big run scores.' } : {}) : { B2: 'Second to first can work. Going home gets the lead runner and keeps the run off the board.' }, why: 'Bases loaded, so there is a force at home. Throw home to stop the run, and the catcher can go to first for two.', lesson: 'Bases loaded, the catcher only has to touch the plate. Home to first is a double play that also saves the run.' };
      return { seq: ['B2', 'B1'], best: 'B2', ok: { BH: 'That stops the run and is a good play too. With your infield back and a lead, two outs is worth more.', B1: 'You got one out, but there was a double play in front of you.', ...(F === '3B' ? { B3: 'Stepping on third is a force out and needs no throw. Then throw to first for two. That is a good play.' } : {}) }, why: o === 1 ? 'Second to first ends the inning, and the run does not count.' : 'You have a lead and the infield is back, so trade the run for two outs.', lesson: o === 1 ? 'One out: a double play ends the inning and no run scores.' : 'With a lead, two outs are worth more than one run.' };
    }
    if (r3 && r1) {
      if (tight && (o === 0 || F !== 'P')) return { seq: ['BH'], best: 'BH', ok: o === 1 ? { B2: 'Second to first ends the inning if you turn it. If you do not, the big run scores.' } : {}, why: 'This run matters most and the runner is going on contact. Throw home and get him. It is a tag play, so keep the throw low.', lesson: 'When one run decides the game, the infield plays in and cuts it off at the plate.' };
      return { seq: ['B2', 'B1'], best: 'B2', ok: Object.assign({ B1: 'You got one out, but there was a double play in front of you.' }, { BH: tight ? 'Home stops the big run and is a good choice too. On a ball hit right back to you, second to first can end the inning.' : 'If the runner breaks and you have him, home is a fine choice. The double play is the bigger one here.' }), why: o === 1 ? 'Second to first ends the inning before the run counts.' : 'You have a lead, so give up the run and take two outs.', lesson: o === 1 ? 'Turn two with one out and the runner on third does not score.' : 'With a lead, two outs are worth more than one run.' };
    }
    if (r3) {
      if (tight) return { seq: ['BH'], best: 'BH', ok: { B1: 'You get a sure out, but the run you had to stop scores. If the runner had stayed at third, first would be right.' }, why: 'The runner on third is breaking and this run is critical. Throw home. There is no force, so the catcher needs a low throw to make the tag.', lesson: 'If the runner on third is breaking and you must stop the run, throw home. If not, take the sure out at first.' };
      return { seq: ['B1'], best: 'B1', ok: { BH: 'If the runner is breaking and you have a clear shot, home can work. With a lead, the sure out is better than a close tag play.' }, why: 'You have a lead and the infield is back. Check the runner, then take the sure out at first.', lesson: 'If the runner on third is breaking and the run is critical, throw home. Otherwise, take the sure out at first.' };
    }
    if (r1) {
      const ok = { B1: 'You got one out, but there was a double play in front of you.' };
      if (F === '3B' && r2) ok.B3 = 'Stepping on third gets the lead runner and is a good play. If you can, 5-4-3 gets two.';
      else if (r2 && (F === 'P' || F === 'SS')) ok.B3 = 'There is a force at third and it gets the lead runner. Second to first is the better chance for two outs.';
      const code = { P: '1-6-3', '1B': '3-6-1', '2B': '4-6-3', SS: '6-4-3', '3B': '5-4-3' }[F];
      return { seq: ['B2', 'B1'], best: 'B2', ok, why: `Throw to second for the force, and the relay to first makes it a ${code} double play.`, lesson: 'Runner on first with less than two outs: think double play before the pitch.' };
    }
    /* runner on second only */
    const ok = {};
    if (F === 'SS' || F === '3B' || F === 'P') ok.B3 = 'Only if the runner runs right in front of you. It is a tag play, so most of the time first base is the smart throw.';
    return { seq: ['B1'], best: 'B1', ok, why: F === '2B' || F === '1B' ? 'The runner will move to third on a ball to the right side. Let him go and take the out at first.' : 'There is no force on the runner at second. Look at him so he stops, then throw to first.', lesson: F === '2B' || F === '1B' ? 'No runner on first means no force at second or third. On a ball to the right side, let the runner go and take the out at first.' : 'No runner on first means no force at second or third. Look at the runner so he stops, then take the out at first.' };
  }

  function linerDecision() {
    const prefer = { P: ['B1', 'B2', 'B3'], '1B': ['B1', 'B2', 'B3'], '2B': ['B2', 'B1', 'B3'], SS: ['B2', 'B1', 'B3'], '3B': ['B3', 'B2', 'B1'] }[F];
    const on = { B1: r1, B2: r2, B3: r3 }, best = prefer.find(x => on[x]), ok = {};
    for (const x of prefer) if (on[x] && x !== best) ok[x] = `That runner has to get back too, so ${BASE_NAME[x]} works if he is farther off the bag. ${cap(BASE_NAME[best])} is the easier play.`;
    const self = (F === '1B' && best === 'B1') || (F === '3B' && best === 'B3');
    return { seq: [best], best, ok, why: self ? 'The runner has to get back to the bag, and it is only a few steps from you. Step on it for two.' : `The runner on ${BASE_NAME[best]} has to go back and touch the bag. Get the ball there first and ${o === 1 ? 'the inning is over' : 'you have two outs'}.`, lesson: 'On a caught line drive every runner has to go back. Look for the runner who is farthest off the bag.' };
  }

  /* ===== bunts ===== */
  function bunt() {
    let best, ok = {}, why, lesson, seq;
    if (loaded) { best = 'BH'; seq = ['BH', 'B1']; ok.B1 = 'You get an out, but the run scores. Home is a force and it is close.'; why = 'Bases loaded, so there is a force at home. Get the lead runner, then the catcher looks to first.'; lesson = 'Bases loaded bunt: the force at home is the first look.'; }
    else if (r3) {
      if (tight) { best = 'BH'; ok.B1 = 'A sure out, but the run you had to stop scores.'; why = 'It is a squeeze: they bunt so the runner on third can score. This run matters most, so get it home quickly. It is a tag play.'; }
      else { best = 'B1'; ok.BH = 'If you have him by a lot, home is fine. With a lead, the sure out is the better play.'; why = 'You have a lead. Check the runner on third, then take the out they are giving you.'; if (r1 && F !== '3B') ok.B2 = 'If the bunt is hard you can get the force at second. If you are not sure, take the out at first.'; }
      seq = [best]; lesson = 'On a squeeze, know before the pitch how much the run matters.';
    } else if (r1 && r2 && F === 'P') { best = 'B3'; seq = ['B3']; ok.B1 = 'A sure out is never bad here. The bunt got to you quickly though, and the force at third was there.'; why = 'First and second is a force at third. The bunt came right to you, so get the lead runner.'; lesson = 'With runners on first and second, the third baseman stays home so there is a force at third.'; }
    else {
      best = 'B1'; seq = ['B1'];
      if (r1) ok[r2 ? 'B3' : 'B2'] = 'If the bunt is too hard you can get the lead runner. If you are not sure, take the out at first.';
      if (r2 && !r1 && F !== '3B') ok.B3 = 'It is a tag play at third, so you need to have him by a lot. First is the sure out.';
      why = 'They are giving you an out, so take it. Listen to the catcher and throw to first.'; lesson = 'On a bunt, get one sure out. The catcher sees everything and calls the base.';
    }
    ctx.target = best; ctx.lesson = lesson;
    J(F, 'BALL', 'Charge it. The bunt is on your side, so call it and field it with two hands.', { thr: { best, ok, why } });
    if (F !== '1B') J('1B', 'CHARGE', 'Crash in on the bunt. The second baseman is covering first behind you.', {});
    J('2B', 'B1', 'The first baseman is charging, so first base is yours. Get there early and give a target.');
    const ss3 = F === '3B' && (r3 || (r2 && !r1));
    if (ss3) J('SS', 'B3', 'The third baseman charged the bunt and there is a runner near third. Cover the bag behind him.');
    else J('SS', 'B2', 'Second base is yours on a bunt. The second baseman has gone to first.');
    if (F !== '3B') J('3B', 'B3', r1 && r2 ? 'With runners on first and second, stay at the bag. ' + (best === 'B3' ? 'The force is coming to you.' : 'There is a force at third if they can get it.') : 'You see the bunt is not yours, so get back to third.' + (r1 && !r2 && !r3 ? ' The runner from first will try to take it if it is empty.' : ''));
    if (F === '3B' && r1 && !r2 && !r3) {
      J('C', 'B3', 'The third baseman charged and left the bag open. Nobody is close to scoring, so run up the line and cover third.', { ok: { BH: 'Staying home is safe, but third base is wide open and the runner from first can see that.' } });
      J('P', 'BH', 'The catcher is running up to cover third, so home plate is yours.', { ok: { CHARGE: 'Going after the bunt is the right first step. Once the third baseman calls it, cover the empty plate.', B3: 'Some teams do it this way: the pitcher covers third and the catcher stays home. Here the catcher goes to third, so you take the plate. Talk about it before the pitch.' } });
    } else {
      J('C', 'BH', 'You see the whole field, so call out where to throw. ' + (r2 || r3 || F !== '3B' ? 'Then stay at the plate.' : ''));
      if (F === '3B' && r1 && r2 && !r3) J('P', 'B3', 'The third baseman had to come get the bunt and the shortstop has second. Third base is open, so go cover it.', { ok: { CHARGE: 'Going after the bunt is the right first step. Once the third baseman calls it, cover the open bag.' } });
      else if (F !== 'P') J('P', 'CHARGE', 'Come off the mound toward the bunt. If it dies or gets kicked, you are right there.');
    }
    outBackups();
    let at = F, n = o;
    const cov = { B1: '2B', B2: 'SS', B3: ss3 ? 'SS' : '3B', BH: 'C' };
    for (const base of seq) { if (n >= 3) break; ctx.legs.push({ from: at, to: cov[base], zone: base }); ctx.outs.push({ leg: ctx.legs.length - 1, who: { B1: 'B', B2: '1', B3: '2', BH: '3' }[base] }); at = cov[base]; n++; }
    if (ctx.legs.length > 1) ctx.jobs.C.thr = { best: 'B1', ok: { BH: null }, why: 'You got the force at home. The batter is still running, so throw to first for two.' }, delete ctx.jobs.C.thr.ok.BH;
    ctx.runTo.B = 'B1'; if (r1) ctx.runTo[1] = 'B2'; if (r2) ctx.runTo[2] = 'B3';
    if (r3) ctx.runTo[3] = loaded || tight ? 'BH' : r2 ? 'BH' : 'B3';
  }
  function outBackups() {
    J('LF', 'BU3', 'Come in toward third. Any throw to third that gets away is yours.');
    J('CF', 'BU2', 'Come in behind second base and back up any throw there.');
    J('RF', 'BU1', 'The throw to first is the most common one in baseball. Run in and back it up.');
  }

  /* ===== singles and medium fly balls share cutoff alignments ===== */
  function outfield() {
    const fly = g === 'fly';
    let T;
    if (fly) T = r3 ? 'BH' : r2 ? 'B3' : 'B2'; else T = r2 ? 'BH' : r1 ? 'B3' : 'B2';
    ctx.target = T;
    const side = F, cutH = side === 'LF' ? '3B' : '1B';
    const tn = BASE_NAME[T];
    const catchIt = fly ? 'Get behind the ball and catch it moving toward your target. ' : 'Charge the ball and field it cleanly. ';
    const ok = {}, lead = T === 'BH' ? (fly ? 'runner on third' : 'runner from second') : T === 'B3' ? (fly ? 'runner on second' : 'runner from first') : 'batter';
    if (T === 'BH' && (r1 || !fly)) ok.B2 = 'If you have no chance at the plate, second keeps the other runners from moving up. Here there is a play at home.';
    if (little && F === 'RF' && !fly && T === 'B2') ok.B1 = 'On a Little League field you can throw the batter out at first on a hard hit to right, if the first baseman is ready. Second is the usual throw.';
    if (T === 'B3') ok.B2 = 'That is the safe throw if the runner has already stopped. Throwing toward third keeps him from trying.';
    if (T === 'BH' && ((!fly && r1) || (fly && r2))) ok.B3 = 'If you have no chance at the plate, third keeps the next runner from getting there. Here the throw goes home through the cutoff man.';
    J(F, 'BALL', catchIt + (fly ? 'That is your out. Then get rid of it.' : 'Do not let it get by you.'), {
      thr: { best: T, ok, why: fly && !any ? 'Nobody is on, so the catch ends the play. Get the ball back to second the same way every time.' : T === 'B2' ? (r3 && !fly ? 'The runner on third scores easily, so forget him. ' : '') + 'Get the ball in to second right away' + (fly ? ' so nobody can move up.' : ' so the batter stays at first.') : `The ${lead} is ${fly ? 'tagging up' : 'trying for ' + tn}. Throw to ${tn}, low and through the cutoff man.` } });

    /* cutoff man and bases */
    if (T === 'B2') {
      const cut = side === 'RF' ? '2B' : 'SS', cov = cut === 'SS' ? '2B' : 'SS';
      J(cut, 'CUT2', `Go out toward the ball and line up between the ${POS_NAME[F]} and second base. Hands up so he can hit you with the throw.`);
      J(cov, 'B2', `The ${POS_NAME[cut]} went out as the cutoff man, so second base is yours.`);
      J('1B', 'B1', fly ? (r1 ? 'The runner has to get back to first. ' + (little ? 'Be on the bag in case he left too soon.' : 'Be on the bag in case he strayed too far.') : 'Go to your bag in case the ball is dropped.') : 'Watch the batter touch first, then stay at the bag. If he rounds it too far, you can get him.');
      J('3B', 'B3', 'Cover third. ' + (fly && !any ? 'If the ball is dropped, the batter could keep running.' : r3 ? 'The runner will score, but the batter could keep going if the ball gets kicked around.' : 'If the ball gets kicked around, the runner will head your way.'));
      J('P', 'BU2', 'The throw is going to second. Get in line behind the bag and back it up.', { ok: r3 ? { BUH: 'Good thought with a runner on third. The throw is going to second on this one, so back that up.' } : {} });
      J('C', 'BH', any ? 'Stay home and call out the play.' : fly ? 'Home plate is yours in case the ball is dropped.' : 'Home plate is yours. If the ball gets away, the runner could keep going.');
    } else if (T === 'B3') {
      J('SS', 'CUT3', `The throw is going to third. Line up between the ${POS_NAME[F]} and third base and be the cutoff man.`);
      J('3B', 'B3', 'Stay on the bag and give a target. The throw is coming to you. Tell the shortstop to cut it or let it go.');
      J('2B', 'B2', 'The shortstop is the cutoff man, so second base is yours. ' + (fly && !r1 ? 'If the runner starts for third and turns back, the play is here.' : 'Do not let the other runner sneak up a base.'));
      J('1B', 'B1', fly ? (r1 ? 'The runner has to get back to first. Be on the bag.' : 'Go to your bag in case the ball is dropped.') : 'Watch the batter touch first and stay at the bag.');
      J('P', 'BU3', 'The throw is going to third. Get behind the bag in foul ground so an overthrow does not score a run.');
      J('C', 'BH', 'Stay home. If the throw to third gets away, the next play is at the plate.');
    } else {
      J(cutH, 'CUTH', `The throw is going home. The ${cutH === '3B' ? 'third baseman is the cutoff man on balls to left' : 'first baseman is the cutoff man on balls to center and right'}. Line up between the ${POS_NAME[F]} and the plate.`);
      if (cutH === '3B') {
        J('SS', 'B3', 'The third baseman is the cutoff man, so third base is open. Cover it.');
        J('2B', 'B2', 'The ball is on the left side and the shortstop is covering third. Second base is yours.');
        J('1B', 'B1', 'Stay at first. The third baseman is the cutoff man on balls hit to left.');
      } else {
        J('2B', 'B1', fly && !r1 ? 'The first baseman left to be the cutoff man. Cover first in case the ball is dropped.' : 'The first baseman is the cutoff man, so first base is open. Cover it.');
        J('SS', 'B2', 'The second baseman went to cover first, so second base is yours.');
        J('3B', 'B3', 'Third base is yours. ' + (r1 || (fly && r2) ? 'Another runner may try to move up on the throw home.' : 'If the runner stops, he has to come back to you.'));
      }
      if (!fly && r1) J('P', 'HALF', 'There could be a play at third or at home. Go halfway between them in foul ground, read the throw, then back up that base.', { ok: { BUH: 'Backing up home is right if the throw goes there. With a runner coming from first too, start halfway so you can back up either base.', BU3: 'Backing up third is right if the throw goes there. Start halfway so you can back up either base.' } });
      else J('P', 'BUH', 'The throw is coming home. Get well behind the catcher and back it up.');
      J('C', 'BH', 'The throw is coming to you. Line up the cutoff man, then call "cut" or let it come through.');
    }
    /* other outfielders */
    const others = ['LF', 'CF', 'RF'].filter(p => p !== F);
    for (const p of others) {
      if (p === 'CF' || F === 'CF') J(p, 'BUF', `Run over behind the ${POS_NAME[F]}. If the ball gets by him, you stop it from going to the fence.`, F === 'CF' && p === 'LF' && r1 && !fly ? { ok: { BU3: 'Good spot for a throw to third. First make sure the ball does not get past the center fielder, then come in behind third.' } } : {});
      else if (p === 'RF' && fly && !r1 && T !== 'B2') J('RF', 'BU2', r2 ? 'Come in behind second. If the runner turns back or a throw goes there, you have it.' : 'Nobody is on first or second. Come in behind second in case the ball is dropped and a throw goes there.', { ok: { BU1: 'Nobody is on first, so there is no runner to throw behind. Second is the more useful spot.' } });
      else if (p === 'RF') J('RF', T === 'B2' ? 'BU2' : 'BU1', T === 'B2' ? 'The throw is coming from left field to second. If it gets away, it rolls to you.' : 'Come in behind first base. If somebody throws behind the runner, you back it up.', T === 'B2' ? {} : { ok: { BU2: 'Coming in behind second is useful too. Behind first is where a throw behind the runner would end up.' } });
      else J('LF', T === 'B2' ? 'BU2' : 'BU3', T === 'B2' ? 'The throw is coming from right field to second. If it gets away, it rolls to you.' : 'Come in behind third. If a throw to third gets away, you are there.');
    }
    /* ball trip */
    const cutter = POS.find(p => ctx.jobs[p].zone === (T === 'BH' ? 'CUTH' : T === 'B3' ? 'CUT3' : 'CUT2'));
    const rec = POS.find(p => ctx.jobs[p].zone === T);
    ctx.legs.push({ from: F, to: cutter, zone: ctx.jobs[cutter].zone });
    if (fly) ctx.outs.push({ leg: -1, who: 'B' });
    const cut2 = T === 'BH' && !fly && o < 2 && hash(id + b.join() + o) % 5 < 2;
    if (cut2) {
      const r = POS.find(p => ctx.jobs[p].zone === 'B2');
      ctx.legs.push({ from: cutter, to: r, zone: 'B2' });
      ctx.jobs[cutter].thr = { best: 'B2', ok: {}, prompt: 'The catcher yells "Cut two!" Where does the ball go?', why: 'The catcher said cut two. The run is going to score, and the batter is trying to take second. Cut the ball and get him.' };
      ctx.outs.push({ leg: 1, who: 'B' }); ctx.cut2 = true;
      ctx.jobs[F].thr.ok.B2 = 'Good idea, and that is where the ball ends up. Throw it home through the cutoff man so he can choose.';
    } else {
      ctx.legs.push({ from: cutter, to: rec, zone: T });
      ctx.jobs[cutter].thr = { best: T, ok: {}, prompt: T === 'B2' ? null : `No "cut" call. Where does the ball go?`, why: T === 'B2' ? 'Turn and get it to second. The ball belongs in the middle of the infield.' : `Nobody called "cut", so the play is still at ${tn}. Send it on.` };
      if (T !== 'B2') ctx.outs.push({ leg: 1, who: T === 'BH' ? (fly ? '3' : '2') : (fly ? '2' : '1') });
    }
    if (fly) {
      if (r3) ctx.runTo[3] = 'BH'; if (r2 && !r3) ctx.runTo[2] = 'B3';
      ctx.tag = true; ctx.runTo.B = 'B1';
    } else {
      ctx.runTo.B = cut2 ? 'B2' : 'B1';
      if (r1) ctx.runTo[1] = T === 'B3' ? 'B3' : cut2 ? 'B3' : 'B2';
      if (r2) ctx.runTo[2] = 'BH'; if (r3) ctx.runTo[3] = 'BH';
    }
    ctx.lesson = fly ? (T === 'BH' ? 'Runner on third, less than two outs: everybody plays for the tag-up and the throw home.' : any ? 'After the catch the play is not over. Get the ball in fast.' : 'Until the ball is caught, play it like a hit. Everyone goes to his spot in case it drops.')
      : T === 'B2' ? (r3 ? 'The runner on third will score. ' : '') + 'There is no runner to throw out ahead of the batter. Get the ball to second fast so he has to stay at first.' : 'Throw ahead of the lead runner, through the cutoff man, with somebody behind every base.';
  }

  /* ===== extra-base hits: double cut ===== */
  function extra() {
    const T = r1 ? 'BH' : 'B3', tn = BASE_NAME[T], leftSide = id === 'xb-LC' || id === 'xb-LL';
    const relay = leftSide ? 'SS' : '2B', trail = leftSide ? '2B' : 'SS';
    ctx.target = T;
    J(F, 'BALL', 'Go get it. Pick it up with your bare hand if it has stopped.', { thr: { best: 'RELAY', ok: {}, why: `It is too far to throw all the way. Hit the ${POS_NAME[relay]} in the chest with a quick throw and let him do the rest.` } });
    J(relay, 'RELAY', `The ball is on the ${leftSide ? 'left' : 'right'} side, so you are the relay man. Run out toward the ball, line up with ${tn}, and wave your arms.`, { thr: { best: T, ok: {}, prompt: 'If the throw comes to you, where does it go?', why: T === 'BH' ? 'The runner from first is trying to score. Turn to your glove side and throw home.' : (r2 && r3 ? 'Both runs are already in. ' : r2 || r3 ? 'The run is already in. ' : '') + 'The batter is trying for three. Turn to your glove side and throw to third.' } });
    J(trail, 'TRAIL', `The ${POS_NAME[relay]} is the relay man. Trail about ${little ? 20 : 30} feet behind him in case the throw is high or low, and tell him where to throw.`, { ok: { B2: id === 'xb-RL' ? 'Many teams have the shortstop cover second here and the first baseman trail. Here the first baseman covers second and you trail.' : 'It feels right to cover second, but the first baseman follows the batter there. The relay needs you more.' } });
    J('1B', 'B2', 'Watch the batter touch first, then follow him to second and cover the bag. Both middle infielders are out on the relay.', { ok: { B1: 'Nobody is coming back to first on a ball this deep. Second base is empty, so follow the batter there.', ...(id === 'xb-RL' ? { TRAIL: 'Many teams do it this way on a ball in the right-field corner, with the shortstop covering second. Here the shortstop trails and you cover second. Ask your coach which one your team uses.' } : {}) } });
    J('3B', 'B3', T === 'B3' ? 'The throw is coming to you. Line up the relay man and be ready to tag.' : 'Stay at third. If they stop the lead runner, the next play is at your bag.');
    J('C', 'BH', T === 'BH' ? 'The play is coming home. Line up the relay man and give him a target.' : 'Stay home. If the throw to third gets away, the batter will try to score.');
    if (T === 'B3') J('P', 'BU3', 'The play is at third. Get behind the bag in foul ground and back it up.', { ok: { HALF: 'Halfway is right when you are not sure which base. Here the only play is at third, so get behind it.' } });
    else J('P', 'HALF', 'The play could be at third or at home. Go halfway between them in foul ground, read the throw, then back up that base.', { ok: { BUH: 'If the throw goes home, that is where you end up. Start halfway so you can back up either base.', BU3: 'If the throw goes to third, that is where you end up. Start halfway so you can back up either base.' } });
    if (F === 'CF') { J('LF', 'BUF', 'Run with the center fielder and get behind the ball. Tell him where to throw.'); J('RF', 'BU2', 'You are a long way from the ball, so come in behind second base and back it up.'); }
    if (F === 'RF') { J('CF', 'BUF', 'Run with the right fielder and get behind the ball. Tell him where to throw.'); J('LF', 'BU3', 'You are a long way from the ball, so come in behind third. A bad throw there would score a run.'); }
    if (F === 'LF') { J('CF', 'BUF', 'Run over behind the left fielder and tell him where to throw.'); J('RF', 'BU2', 'You are a long way from the ball, so come in behind second base and back it up.'); }
    ctx.legs.push({ from: F, to: relay, zone: 'RELAY' }, { from: relay, to: T === 'BH' ? 'C' : '3B', zone: T });
    ctx.outs.push({ leg: 1, who: T === 'BH' ? '1' : 'B' });
    ctx.runTo.B = T === 'BH' ? 'B2' : 'B3'; if (r1) ctx.runTo[1] = 'BH'; if (r2) ctx.runTo[2] = 'BH'; if (r3) ctx.runTo[3] = 'BH';
    ctx.lesson = 'On a ball to the fence, two infielders go out: one takes the relay, one trails. The first baseman follows the batter to second.';
  }

  /* ===== pop-ups ===== */
  function pop() {
    const sc = r2 || r3, two = o === 2;
    ctx.target = null; ctx.outs.push({ leg: -1, who: 'B' });
    const ifr = r1 && r2 && o < 2 && (id === 'po-SS' || id === 'po-M');
    J('C', 'BH', 'Home plate is yours. Call out a name so two players do not run into each other.');
    const at1 = end => two ? ' in case the ball drops. The batter can still be thrown out here.' : r1 ? ' so the runner cannot wander off.' : end;
    J('1B', 'B1', 'Get to first base' + at1('.'));
    J('2B', 'B2', 'The shortstop is going for the ball, so second base is yours.');
    J('SS', 'B2', 'Second base is yours.');
    J('3B', 'B3', 'Cover third base.');
    if (sc) J('P', 'BUH', 'The infielders catch pop-ups, not the pitcher. ' + (two ? 'With two outs the runners are going, so get behind home in case the ball drops and there is a throw.' : 'With a runner in scoring position, get behind home in case there is a throw.'));
    else J('P', 'MID', 'The infielders catch pop-ups, not the pitcher. Point at the ball, call a name, and stay out of the way.');
    outBackups();
    const rf1 = r1 && !two ? 'Come in behind first. If they throw there to double off the runner, you back it up.' : 'Come in toward first in case the ball is dropped and there is a throw there.';
    ctx.jobs.RF.why = rf1;
    const own = 'You have the best angle. Call "I got it" loud, three times, and catch it.';
    if (id === 'po-M') {
      J('3B', 'BALL', 'Infielders take this ball from the pitcher. Come in, call it loud, and catch it.');
      J('P', 'CLEAR', 'Get off the mound and out of the way. The mound is uneven, and an infielder has an easier catch.', { ok: sc ? { BUH: 'Good: you got out of the way and gave the catcher help. Clear out first, though.' } : {} });
      J('SS', 'B3', 'The third baseman came in for the ball, so third base is open. Slide over and cover it.', { ok: { BALL: 'You can call the third baseman off if you are there first. This one is on his side of the mound, so let him take it and cover third.' } });
      J('2B', 'B2', 'The shortstop has gone to cover third, so second base is yours.');
    } else if (id === 'po-SS') {
      J('SS', 'BALL', own); J('LF', 'DEEP', 'Come in behind the shortstop. If he drops it or it drifts, you are there.');
    } else if (id === 'po-F') {
      J('C', 'BALL', 'Throw your mask away from the ball, turn your back to the infield, and let it drift back to you.');
      J('P', 'BH', 'The catcher left home to chase the pop-up. Cover the plate' + (two ? ' until the catch is made. The catch ends the inning.' : r3 ? '. The runner on third can tag up.' : ' so it is not empty.'));
      if (!r1 || two) ctx.jobs.RF.why = 'A foul ball that drops is dead, so this is just a good habit. Come in toward first and stay ready.';
      J('1B', 'BUF', 'The ball is on your side of the plate. Run in and help. If it drifts toward you, call it.', { ok: { B1: r1 ? 'With a runner on first, going back to the bag is safe. The second baseman can cover it, so you are free to help on the ball.' : 'The second baseman can cover first. You are closest to the ball, so go help the catcher.' } });
      J('2B', 'B1', r1 ? 'The first baseman went after the ball, so slide over and cover first.' : 'The first baseman went after the ball. Nobody is on first, but slide over and cover it as a habit.');
    } else {
      const inf = id === 'po-R' ? '2B' : 'SS';
      J(F, 'BALL', 'You are running in and can see everything. The outfielder has priority over the infielder, so call it loud and take it.');
      J(inf, 'PEEL', `Run out hard, but listen. When the ${POS_NAME[F]} calls it, get out of his way. It is easier to catch a ball coming in than going back.`, { ok: { BALL: `Going hard is right, and if nobody calls it the ball is yours. When the ${POS_NAME[F]} is there, he has priority.` } });
      if (id === 'po-CC') { J('LF', 'BUF', 'Come over behind the center fielder in case it drops.'); J('RF', 'BUF', 'Come over behind the center fielder in case it drops.'); }
      if (id === 'po-L') { J('CF', 'BUF', 'Come over behind the left fielder in case it drops.'); J('RF', 'BU1', rf1); }
      if (id === 'po-R') { J('CF', 'BUF', 'Come over behind the right fielder in case it drops.'); J('SS', 'B2', 'The second baseman went out for the ball, so second base is yours.'); }
      if (id !== 'po-R') J('2B', 'B2', 'The shortstop went out for the ball, so second base is yours.');
      ctx.jobs['1B'].why = 'The other fielders have the better angle. Go to first base' + at1('.');
      if (id !== 'po-R') ctx.jobs['1B'].why = 'Get to first base' + at1(' and be a target.');
    }
    ctx.runTo.B = 'B1'; ctx.half = !two; if (two) { if (r1) ctx.runTo[1] = 'B2'; if (r2) ctx.runTo[2] = 'B3'; if (r3) ctx.runTo[3] = 'BH'; }
    ctx.lesson = ifr ? 'Runners on first and second, or bases loaded, with less than two outs: that is the infield fly rule. On an easy fair pop-up the batter is out even if it drops. The ball is still live, so catch it and cover your base.'
      : F === 'LF' || F === 'CF' || F === 'RF' ? 'On balls in between, go hard until you hear a call. If the outfielder calls it, the infielder gets out of the way, even if he called it first.' : 'One player calls it and everyone else covers a base.';
    ctx.ifr = ifr;
  }

  /* ===== steals, wild pitches, rundowns ===== */
  function running() {
    outBackups();
    J('1B', 'B1', 'Stay at first. ' + (r1 ? 'If the runner stops and comes back, the throw will come to you.' : 'Be ready if the ball comes back your way.'));
    J('3B', 'B3', 'Cover third in case a runner keeps going.');
    J('P', 'MID', 'Get low and stay out of the way. The throw is coming right over the mound.');
    if (id === 'rd-12' || id === 'rd-3H') ctx.start = Object.assign({}, START, { [F]: ball });
    if (id === 'st-2') {
      const cov = v === 'R' ? '2B' : 'SS', bu = cov === 'SS' ? '2B' : 'SS';
      J('C', 'BALL', '', { has: true, thr: { best: 'B2', ok: {}, why: 'Quick feet, strong throw. Aim for the first-base side of the bag at the knees so the tag is easy.' } });
      J(cov, 'B2', `With a ${v === 'R' ? 'right' : 'left'}-handed batter the ball is more likely to be hit to the ${v === 'R' ? 'left' : 'right'} side. So the ${POS_NAME[cov]} covers second on a steal.`, { ok: { BU2: `Good spot if your partner has the bag. With a ${v === 'R' ? 'right' : 'left'}-handed batter, the bag is yours.` } });
      J(bu, 'BU2', `The ${POS_NAME[cov]} has the bag with a ${v === 'R' ? 'right' : 'left'}-handed batter. Break in behind second and back up the throw.`, { ok: { B2: `Somebody has to be there, but with a ${v === 'R' ? 'right' : 'left'}-handed batter the ${POS_NAME[cov]} covers. Talk before the pitch.` } });
      J('RF', 'BU2', 'A throw to second that gets away can roll to right-center. Come in and help back it up.', { ok: { BU1: 'Good if the throw goes to first. This throw is going to second, so that is the one to back up.' } });
      ctx.legs.push({ from: 'C', to: cov, zone: 'B2' }); ctx.outs.push({ leg: 0, who: '1' }); ctx.runTo[1] = 'B2';
      ctx.lesson = 'Before every pitch with a runner on first, the middle infielders decide who covers second.';
    } else if (id === 'st-3') {
      J('C', 'BALL', '', { has: true, thr: { best: 'B3', ok: r1 ? { B2: 'If the runner from first is slower or got a bad jump, second is a smart choice. Usually go after the lead runner.' } : {}, why: 'It is a short throw. Clear the batter, step toward third, and keep it low.' } });
      J('3B', 'B3', 'Get to the bag early, straddle it, and put the tag down.');
      J('SS', 'BU3', 'Do not go to the bag. The third baseman has it. Break in behind third in case the throw gets away.', { ok: { B2: 'If the runner stops, second matters. The second baseman can cover that. An overthrow at third is a run.' } });
      J('2B', 'B2', 'Cover second. ' + (r1 ? 'The other runner is probably going too.' : 'If the runner stops and goes back, you are there.'));
      J('P', 'MID', 'The throw is going from the catcher to third, not over the mound. Stay out of the way, watch the play, and be ready to cover home if the ball gets away.', { ok: { BH: 'Good thinking if the throw gets away. The catcher is still home, so stay in the middle first.' } });
      J('RF', 'BU2', 'The play is at third, but the next throw could go to second. Come in behind second and be ready.', { ok: { BU1: r1 ? 'Useful if somebody throws behind the runner at first. Second is the more likely throw.' : 'Nobody is on first. Second is the more useful spot.' } });
      J('LF', 'BU3', 'This is a big one. If the throw to third gets away and you are not there, a run scores.');
      ctx.legs.push({ from: 'C', to: '3B', zone: 'B3' }); ctx.outs.push({ leg: 0, who: '2' }); ctx.runTo[2] = 'B3'; if (r1) ctx.runTo[1] = 'B2';
      ctx.lesson = 'An overthrow at third is a run, so the left fielder moves on every steal of third.';
    } else if (id === 'st-13') {
      J('C', 'BALL', '', { has: true, thr: { best: 'B2', ok: { B3: 'Looking the runner back or throwing to third is a real play, and some teams call it. The usual one is through to second with a cut man in front.' }, why: 'Look at the runner on third, then throw through to second. The second baseman is in front of the bag and can cut it if the runner breaks for home.' } });
      J('2B', 'CUTM', 'Come in front of second base in line with the throw. If the runner on third breaks, cut it. If he stays, let it go.', { thr: { best: 'BH', ok: {}, prompt: 'The runner on third breaks for home! Where does the ball go?', why: 'The run is the only thing that matters now. Cut the throw and fire home.' }, ok: { B2: 'The shortstop has the bag. Your job is to be in front of it so you can cut the throw.' } });
      J('RF', 'BU2', 'The throw is going to second. If it gets away it can roll to right-center, so come in and help back it up.', { ok: { BU1: 'Good if the throw goes to first. This throw is going to second, so that is the one to back up.' } });
      J('SS', 'B2', 'The second baseman is the cut man, so the bag is yours. If the ball comes through, tag the runner.');
      J('3B', 'B3', 'Stay at third. Yell "going" if the runner breaks for home, and be ready for a throw if he stops.');
      ctx.legs.push({ from: 'C', to: '2B', zone: 'CUTM' }, { from: '2B', to: 'C', zone: 'BH' });
      ctx.jobs.C.recv = true;
      ctx.outs.push({ leg: 1, who: '3' }); ctx.runTo[1] = 'B2'; ctx.runTo[3] = 'BH';
      ctx.lesson = 'The other team wants you to forget about the runner on third. The cut man in front of second stops that.';
    } else if (id === 'wp') {
      const T = r3 ? 'BH' : r2 ? 'B3' : 'B2', who = r3 ? '3' : r2 ? '2' : '1';
      J('C', 'BALL', 'Turn, find it, and slide to it. ' + (r3 ? 'Listen to the pitcher pointing where it is.' : 'Then get up ready to throw.'), { thr: { best: T, ok: {}, why: r3 ? 'The runner on third is coming. Flip it to the pitcher covering home, low and firm.' : `The runner is going to ${BASE_NAME[T]}. Throw only if you have a real chance. A wild throw gives him another base.` } });
      ctx.jobs.RF.why = 'Come in behind first in case there is a wild throw.';
      J('P', 'BH', 'The catcher has gone to the backstop, so home plate is empty. Sprint in, point to the ball, and cover the plate.');
      J('SS', 'B2', r1 ? 'Cover second in case another runner moves up.' : r2 ? 'Cover second in case the runner turns back.' : 'Second base is yours. Nobody is headed there, but keep every base covered.');
      J('2B', 'BU2', 'The shortstop has second. Get behind the bag and back it up.', { ok: { B2: 'Somebody has to be on the bag. Talk before the pitch. Here the shortstop takes it and you back up.' } });
      if (r3) {
        J('1B', 'FRONT', 'The throw is coming from the backstop to the plate. If it gets by the pitcher it rolls toward the mound, so be there.', { ok: { B1: r1 ? 'You can stay with the runner on first. ' + (r2 ? 'But a throw that gets by the pitcher lets another run in.' : 'But a throw that gets by the pitcher lets that runner take extra bases.') : 'Nobody is on first. Go where the next mistake could happen, in front of the plate.' } });
        J('2B', 'B1', 'The first baseman went in to back up the plate, so cover first.', { ok: { B2: 'The shortstop has second. First base is the open one.' } });
      }
      if (T === 'B3') ctx.jobs['3B'].why = 'The runner is coming to you. Get to the bag and be ready for the throw.';
      if (T === 'B2') ctx.jobs.SS.why = 'The runner is coming to second. Get to the bag and be ready for the throw.';
      if (r3) ctx.jobs['3B'].why = 'Cover third. If the runner stops halfway, the throw comes back to you.';
      ctx.legs.push({ from: 'C', to: r3 ? 'P' : T === 'B3' ? '3B' : 'SS', zone: T }); ctx.outs.push({ leg: 0, who });
      if (r1) ctx.runTo[1] = 'B2'; if (r2) ctx.runTo[2] = 'B3'; if (r3) ctx.runTo[3] = 'BH';
      ctx.lesson = r3 ? 'Runner on third and a ball gets by the catcher: the pitcher covers home every time.' : 'When the catcher leaves the plate, the pitcher covers it.';
    } else if (id === 'rd-12') {
      J('1B', 'BALL', '', { has: true, thr: { best: 'B2', ok: {}, why: 'The runner is headed for second. Run hard at him with the ball up, then throw to the shortstop before he gets there. One or two throws should be enough.' } });
      J('SS', 'B2', 'You are the receiver at second. Stay on one side of the baseline and give a target.');
      J('2B', 'BU2', 'The shortstop has the bag. Get behind him so you can step in after the throw.', { ok: { B2: 'Somebody has to be at second. The shortstop is there, so line up behind him.' } });
      J('P', 'B1', 'The first baseman is chasing the runner, so first base is open. Follow your throw and cover it.');
      J('C', 'BU1', 'Nobody else is on base. Run up and help behind first.', { ok: { BH: 'Home is safe with nobody else on. You can help more behind first.' } });
      ctx.jobs.RF.why = 'If a throw back to first gets away, you are there.';
      ctx.legs.push({ from: '1B', to: 'SS', zone: 'B2' }); ctx.outs.push({ leg: 0, who: '1' }); ctx.runTo[1] = 'B2';
      ctx.rFrom = { 1: [36, 91] }; ctx.lesson = 'In a rundown, make as few throws as you can. After you throw, follow it and get in line behind the next player.';
    } else if (id === 'rd-3H') {
      J('C', 'BALL', '', { has: true, thr: { best: 'B3', ok: {}, why: 'Run him back toward third, the base he came from. Then a short throw to the third baseman for the tag.' } });
      J('3B', 'B3', 'You are the receiver at third. Give a target on the inside of the baseline and step up to meet the throw.');
      J('P', 'BH', 'The catcher is running at the runner, so home plate is open. Cover it.');
      J('1B', 'BUH', 'Nobody is on first. Run in and get behind the pitcher at home, so there are always two of you at that end.', { ok: { BH: 'You are going the right way. The pitcher gets there first, so line up behind him.' } });
      J('RF', 'BU1', 'The first baseman ran in to help, so come in toward first and be ready.', { ok: { BU2: 'Helping behind second is useful too. The center fielder is already there.' } });
      J('SS', 'BU3', 'Get behind the third baseman. After he throws, you are the next one in line at third.', { ok: { B3: 'You are going the right way. The third baseman has the bag, so line up behind him.' } });
      J('2B', 'B2', 'Second base is yours' + (r2 ? '. The runner there may try to move up.' : ' while everyone else is in the rundown.'));
      ctx.legs.push({ from: 'C', to: '3B', zone: 'B3' }); ctx.outs.push({ leg: 0, who: '3' }); ctx.runTo[3] = 'B3';
      ctx.rFrom = { 3: [-34, 34] }; ctx.lesson = 'Always run the runner back to the base he came from. If something goes wrong, he has not gained anything.';
    }
  }
}

/* ---------- where each named zone sits for this play ---------- */
function zones(ctx) {
  const { ball, target: T } = ctx, Z = {};
  const behind = (base, from, d) => add(BASE[base], unit(sub(BASE[base], from)), d);
  const origin = ball;
  Z.BALL = ball; Z.B1 = BASE.B1; Z.B2 = BASE.B2; Z.B3 = BASE.B3; Z.BH = [0, 1];
  Z.BU1 = behind('B1', dist(origin, BASE.B1) < 40 || ctx.id === 'rd-12' ? [0, 90] : origin[1] > 150 ? [-10, 90] : origin, 33);
  Z.BU2 = ctx.id === 'rd-12' ? [-26, 149] : behind('B2', origin, 34);
  Z.BU3 = behind('B3', dist(origin, BASE.B3) < 45 || ctx.id === 'rd-3H' ? [0, 75] : origin[0] < -60 && origin[1] > 120 ? [-40, 150] : origin, 33);
  Z.BUH = [0, -33];
  const away = unit(sub(ball, [0, -20])), inf = ball[1] < 125;
  Z.BUF = add(ball, away, inf ? 31 : 32);
  Z.DEEP = add(ball, away, 58);
  if (ctx.id === 'po-F') Z.BUF = [50, 2];
  if (ctx.id === 'xb-LL') Z.BUF = [-112, 180];
  if (ctx.id === 'xb-RL') Z.BUF = [112, 180];
  if (ctx.id === 'xb-LC') Z.BUF = [-98, 216];
  if (ctx.id === 'xb-RC') Z.BUF = [32, 236];
  if (T) {
    Z.CUT2 = lerp(BASE.B2, ball, 0.5); Z.CUT3 = lerp(BASE.B3, ball, 0.36);
    Z.CUTH = add([0, 0], unit(ball), 58);
    if (ctx.g === 'extra') { Z.RELAY = lerp(ball, BASE[T], T === 'BH' ? 0.27 : 0.33); Z.TRAIL = add(Z.RELAY, unit(sub(BASE[T], ball)), 30); }
  }
  Z.MID = [0, 60]; Z.LANE1 = [36, 58]; Z.HALF = [-50, 14]; Z.CLEAR = [18, 44]; Z.CUTM = [0, 96]; Z.FRONT = [6, 34];
  Z.PEEL = add(ball, unit(sub([0, 95], ball)), 31);
  Z.CHARGE = null; // depends on the player
  ctx.Z = Z;
}
function zonePos(ctx, z, pos) {
  if (z === 'CHARGE') return pos === '1B' ? [32, ctx.F === 'P' ? 42 : 38] : pos === '3B' ? [-32, 42] : [0, ctx.F === 'P' ? 60 : 45];
  return ctx.Z[z];
}
const KIND = { BALL: 'field', B1: 'cover', B2: 'cover', B3: 'cover', BH: 'cover', BU1: 'backup', BU2: 'backup', BU3: 'backup', BUH: 'backup', BUF: 'backup', DEEP: 'backup', HALF: 'backup', FRONT: 'backup', CUT2: 'cutoff', CUT3: 'cutoff', CUTH: 'cutoff', RELAY: 'cutoff', TRAIL: 'cutoff', CUTM: 'cutoff', MID: 'read', LANE1: 'read', CLEAR: 'read', PEEL: 'read', CHARGE: 'field' };
const KIND_NAME = { field: 'Fielding', cover: 'Covering bases', backup: 'Backing up', cutoff: 'Cutoffs and relays', read: 'Reading the play', throw: 'Throwing decisions' };
const ZLABEL = { BALL: 'Get the ball', B1: 'Cover 1st', B2: 'Cover 2nd', B3: 'Cover 3rd', BH: 'Cover home', BU1: 'Back up 1st', BU2: 'Back up 2nd', BU3: 'Back up 3rd', BUH: 'Back up home', BUF: 'Back up the ball', DEEP: 'Charge in behind', CUT2: 'Cutoff to 2nd', CUT3: 'Cutoff to 3rd', CUTH: 'Cutoff to home', RELAY: 'Relay man', TRAIL: 'Trail the relay', MID: 'Stay in the middle', LANE1: 'Break toward 1st', HALF: 'Halfway, 3rd to home', PEEL: 'Go out and listen', CLEAR: 'Clear out', CHARGE: 'Crash the bunt', CUTM: 'Cut in front of 2nd', FRONT: 'In front of home' };

/* ---------- a full scenario: a play seen from one position ---------- */
/* a sixth part, L, marks a Little League scenario */
function makeId(play, b, o, v, pos, little) { return [play, b.map(x => x ? 1 : 0).join(''), o, v, pos, ...(little ? ['L'] : [])].join('|'); }
function parseId(s) {
  const a = String(s).split('|');
  const little = a.length === 6 && a[5] === 'L';
  if (a.length !== 5 && !little || !Object.prototype.hasOwnProperty.call(PLAYS, a[0]) || !/^[01]{3}$/.test(a[1]) || !/^[012]$/.test(a[2]) || !POS.includes(a[4])) return null;
  const b = [...a[1]].map(x => x === '1'), o = +a[2];
  if (!applies(a[0], b, o, little) || !variants(a[0], b, o).includes(a[3])) return null;
  return { play: a[0], b, o, v: a[3], pos: a[4], little };
}
function scenario(id) {
  const q = parseId(id); if (!q) return null;
  const ctx = build(q.play, q.b, q.o, q.v, q.little), job = ctx.jobs[q.pos], start = ctx.start[q.pos];
  const s = { id, pos: q.pos, play: ctx, job, group: ctx.g, b: q.b, o: q.o, kind: KIND[job.zone] };

  /* movement choices: the right spot, any reasonable second choice, then tempting wrong ones */
  s.options = [];
  if (!job.has) {
    const put = z => {
      const p = zonePos(ctx, z, q.pos); if (!p || p[1] < -40 || Math.abs(p[0]) > 175) return false;
      if (s.options.some(x => x.z === z || dist(x.p, p) < 27)) return false;
      s.options.push({ z, p, label: ZLABEL[z] }); return true;
    };
    put(job.zone); Object.keys(job.ok).forEach(put);
    const same = { BUF: ['DEEP'], DEEP: ['BUF'], PEEL: ['CUT2', 'CUT3'], TRAIL: ['CUT3', 'CUTH', 'CUT2'], RELAY: ['CUT3', 'CUTH', 'CUT2'], BUH: ['HALF'], BU3: ['HALF'], MID: ['CLEAR', 'LANE1'], CUT2: ['CUT3'], CUT3: ['CUT2'] }[job.zone] || [];
    const pool = ['BALL', 'B1', 'B2', 'B3', 'BH', 'BU1', 'BU2', 'BU3', 'BUH', 'BUF', ...(ctx.g === 'single' || ctx.g === 'fly' ? ['CUTH', 'CUT3', 'CUT2'] : []), ...(ctx.g === 'extra' ? ['RELAY', 'TRAIL'] : [])]
      .filter(z => !same.includes(z) && !(ctx.g === 'running' && ctx.id !== 'wp' && (z === 'BALL' || z === 'BUF')));
    const near = z => dist(zonePos(ctx, z, q.pos), start) + hash(id + z) % 70 - (z === 'BALL' ? 60 : 0) - (Object.values(ctx.jobs).some(j => j.zone === z) ? 25 : 0);
    const rank = pool.map(z => [near(z), z]).sort((a, c) => a[0] - c[0]);
    for (const [, z] of rank) { if (s.options.length >= 5) break; put(z); }
    s.options.sort((a, c) => a.p[0] - c.p[0]);
  }
  /* throw choices */
  if (job.thr) {
    const standing = { B1: 'B1', B2: 'B2', B3: 'B3', BH: 'BH' }[job.zone];
    s.throws = ['B1', 'B2', 'B3', 'BH'].filter(z => z !== standing).map(z => ({ z, p: ctx.Z[z], label: 'Throw to ' + BASE_NAME[z] }));
    if (ctx.g === 'extra' && job.zone === 'BALL') s.throws.push({ z: 'RELAY', p: ctx.Z.RELAY, label: 'Hit the relay man' });
    if (ctx.g === 'ground' && ctx.F === '1B' && q.pos === '1B') s.throws.find(t => t.z === 'B1').label = 'Get the out at first';
    const recv = ctx.legs.find(l => l.from === q.pos);
    if (recv && recv.to === q.pos) s.throws.find(t => t.z === recv.zone).label = 'Step on ' + BASE_NAME[recv.zone];
  }
  s.setup = setupText(s);
  return s;
}
function setupText(s) {
  const c = s.play, parts = [`${OUTS[c.o]}, ${basesText(c.b)}.`];
  if (c.v === 'in') parts.push(c.g === 'bunt' ? 'Tie game, last inning. You cannot let this run score.' : 'Tie game, last inning, infield in. The runner on third goes on contact.');
  if (c.v === 'back') parts.push(c.g === 'bunt' ? 'You are up by three.' : 'You are up by three, infield back.');
  if (c.v === 'R') parts.push('Right-handed batter.');
  if (c.v === 'L') parts.push('Left-handed batter.');
  parts.push(callText(c.id, c.little));
  parts.push(`You are ${s.pos === 'P' || s.pos === 'C' ? 'the ' + POS_NAME[s.pos] : 'playing ' + POS_FIELD[s.pos]}. ${s.job.has ? 'You have the ball. Where does it go?' : 'What would you do on this play?'}`);
  return parts;
}

/* ---------- grading ---------- */
const GRADE = { best: 1, ok: 0.6, wrong: 0 };
function grade(s, moveZ, throwZ) {
  const c = s.play, j = s.job, out = { steps: [] };
  if (!j.has) {
    const g = moveZ === j.zone ? 'best' : j.ok[moveZ] ? 'ok' : 'wrong';
    out.steps.push({ what: 'move', kind: s.kind, grade: g, text: g === 'best' ? j.why : g === 'ok' ? j.ok[moveZ] : wrongMove(s, moveZ) + ' ' + j.why });
  }
  if (j.thr) {
    const moved = j.has || out.steps[0].grade !== 'wrong';
    const g = !moved || !throwZ ? 'wrong' : throwZ === j.thr.best ? 'best' : j.thr.ok[throwZ] ? 'ok' : 'wrong';
    out.steps.push({ what: 'throw', kind: 'throw', grade: g, missed: !moved || !throwZ, text: g === 'best' ? j.thr.why : g === 'ok' ? j.thr.ok[throwZ] + ' ' + j.thr.why : (moved && throwZ ? wrongThrow(s, throwZ) + ' ' : 'Then the ball: ') + j.thr.why });
  }
  out.score = out.steps.reduce((a, x) => a + GRADE[x.grade], 0) / out.steps.length;
  out.grade = out.steps.every(x => x.grade === 'best') ? 'best' : out.score >= 0.3 ? 'ok' : 'wrong';
  out.lesson = c.lesson;
  return out;
}
function wrongMove(s, z) {
  const c = s.play, who = POS.filter(p => p !== s.pos && c.jobs[p].zone === z);
  if (z === 'BALL') return `That ball belongs to the ${POS_NAME[c.F]}. If you both go, your spot is empty.`;
  if (who.length) return `The ${POS_NAME[who[0]]} has that job.`;
  if (c.cut2 && (z === 'BU2' || z === 'CUT2')) return 'The ball may end up at second, but you have a more important job first.';
  if (KIND[z] === 'cover') return `No play is coming to ${BASE_NAME[z]} that needs you.`;
  if (KIND[z] === 'cutoff') return 'The throw is not going that way.';
  if (s.pos === c.F) return 'You are the one with the ball on this play, not a backup.';
  if (z === 'BUF' || z === 'DEEP') return `The ${POS_NAME[c.F]} has that ball. You are needed somewhere else.`;
  const base = 'B' + z[2];
  if (c.legs.some(l => l.zone === base && l.from !== l.to)) return s.job.zone === base ? 'You are the one catching that throw, so be at the base, not behind it.' : `A throw is going to ${BASE_NAME[base]}, but your job is somewhere else.`;
  return 'No throw is likely to end up there on this play.';
}
function wrongThrow(s, z) {
  const c = s.play, n = BASE_NAME[z];
  const live = c.outs.filter(x => x.leg >= 0).map(x => x.who), headed = Object.keys(c.runTo).some(k => c.runTo[k] === z);
  if (c.g === 'extra' && s.job.zone === 'BALL') return `That is a very long throw to ${n}. It will bounce or sail.`;
  if (c.g === 'liner') return `There is no runner to double off at ${n}.`;
  if (c.id === 'rd-3H' && z === 'BH') return 'Throwing home early lets him turn back toward third. Run him back yourself, then make one short throw to third.';
  if (c.id === 'rd-12' && z === 'B1') return 'He is running away from first right now. The tag is at second.';
  if (c.target === 'BH' && z === 'B3' && (c.g === 'single' || c.g === 'extra')) return 'The lead runner is already going past third.';
  if (!headed) return `There is no play at ${n} right now.`;
  if (c.g === 'ground' && c.o === 2) return `There is no force at ${n}, so you would have to tag the runner. Take the easier out.`;
  return live.length ? `You will not get the most important out at ${n}.` : `That is not the play at ${n}.`;
}

/* ---------- listing and filtering ---------- */
const LISTS = {};
function all(little) {
  const key = little ? 'L' : 'std'; if (LISTS[key]) return LISTS[key];
  const ALL = LISTS[key] = [];
  for (const play of Object.keys(PLAYS)) for (let m = 0; m < 8; m++) for (let o = 0; o < 3; o++) {
    const b = [!!(m & 1), !!(m & 2), !!(m & 4)];
    if (!applies(play, b, o, little)) continue;
    for (const v of variants(play, b, o)) {
      const c = build(play, b, o, v, little);
      for (const pos of POS) ALL.push({ id: makeId(play, b, o, v, pos, little), pos, group: PLAYS[play].group, bases: b.map(x => x ? 1 : 0).join(''), outs: o, kind: KIND[c.jobs[pos].zone], thr: !!c.jobs[pos].thr });
    }
  }
  return ALL;
}
/* filter = {pos:[], bases:[], outs:[], group:[], kind:[]}; an empty list means any; level: 'little' for Little League */
function find(f) {
  const has = (k, v) => !f[k] || !f[k].length || f[k].includes(v);
  return all(f.level === 'little').filter(x => has('pos', x.pos) && has('bases', x.bases) && has('outs', x.outs) && has('group', x.group) && has('kind', x.kind));
}

const api = { POS, POS_NAME, POS_FIELD, BASE, BASE_NAME, START, GROUPS, PLAYS, KIND, KIND_NAME, ZLABEL, OUTS, basesText, zonePos, build, scenario, parseId, makeId, grade, all, find, sentences, clip, hash, dist, lerp, add, unit, sub };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Engine = api;
})(typeof self !== 'undefined' ? self : this);
