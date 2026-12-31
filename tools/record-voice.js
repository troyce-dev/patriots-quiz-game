/* Records the coach's lines with Kokoro-82M (Apache 2.0) into audio/. Only new lines are recorded.
   Needs: npm i onnxruntime-node phonemizer (in MODEL_DIR), MODEL_DIR/model.onnx, MODEL_DIR/voice.bin, and ffmpeg.
   Usage: MODEL_DIR=/path node tools/record-voice.js [part of parts]   e.g. 0 4 */
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process'), { createRequire } = require('module');
const dir = process.env.MODEL_DIR, req = createRequire(path.join(dir, 'x.js')), out = path.join(__dirname, '../audio');
const E = require('../js/engine.js'), lines = require('./lines.js')();
const VOCAB = Object.fromEntries([...'$;:,.!?'].map((c, i) => [c, i]));
const more = '—9 …10 "11 (12 )13 “14 ”15 ʣ18 ʥ19 ʦ20 ʨ21 ᵝ22 A24 I25 O31 Q33 S35 T36 W39 Y41 ᵊ42 a43 b44 c45 d46 e47 f48 h50 i51 j52 k53 l54 m55 n56 o57 p58 q59 r60 s61 t62 u63 v64 w65 x66 y67 z68 ɑ69 ɐ70 ɒ71 æ72 β75 ɔ76 ɕ77 ç78 ɖ80 ð81 ʤ82 ə83 ɚ85 ɛ86 ɜ87 ɟ90 ɡ92 ɥ99 ɨ101 ɪ102 ʝ103 ɯ110 ɰ111 ŋ112 ɳ113 ɲ114 ɴ115 ø116 ɸ118 θ119 œ120 ɹ123 ɾ125 ɻ126 ʁ128 ɽ129 ʂ130 ʃ131 ʈ132 ʧ133 ʊ135 ʋ136 ʌ138 ɣ139 ɤ140 χ142 ʎ143 ʒ147 ʔ148 ˈ156 ˌ157 ː158 ʰ162 ʲ164 ᵻ177';
for (const t of more.split(' ')) { const m = /^(.)(\d+)$/u.exec(t); VOCAB[m[1]] = +m[2]; } VOCAB[' '] = 16;
const NUM = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
/* words that are spelled one way and said two ways */
const SAY = [[/\bClose\./, 'kloʊs'], [/it is close/, 'kloʊs'], [/\blive\b/, 'laɪv']];
async function phonemes(text) {
  const { phonemize } = req('phonemizer');
  text = text.replace(/(\d)-(\d)-(\d)/g, (_, a, b, c) => `${NUM[a]}, ${NUM[b]}, ${NUM[c]}`);
  let s = '', at = 0;
  for (const m of [...text.matchAll(/\s*[;:,.!?"]+\s*/g), null]) { const w = text.slice(at, m ? m.index : text.length); if (w) s += (await phonemize(w, 'en-us')).join(' '); if (m) { s += m[0]; at = m.index + m[0].length; } }
  s = s.replace(/ʲ/g, 'j').replace(/r/g, 'ɹ').replace(/x/g, 'k').replace(/ɬ/g, 'l').replace(/ z(?=[;:,.!?" ]|$)/g, 'z').replace(/(?<=nˈaɪn)ti(?!ː)/g, 'di').trim();
  if (SAY[0][0].test(text) || SAY[1][0].test(text)) s = s.replace(/kl(ˈ?)oʊz/g, 'kl$1oʊs');
  if (SAY[2][0].test(text)) s = s.replace(/l(ˈ?)ɪv(?!ɪ)/g, 'l$1aɪv');
  return s;
}
module.exports = { phonemes };
if (require.main === module) (async () => {
  const ort = req('onnxruntime-node'), [part, parts] = [+process.argv[2] || 0, +process.argv[3] || 1];
  const s = await ort.InferenceSession.create(path.join(dir, 'model.onnx'), { intraOpNumThreads: 1 });
  const b = fs.readFileSync(path.join(dir, 'voice.bin')), voice = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); fs.mkdirSync(out, { recursive: true });
  let n = 0;
  for (const [i, line] of lines.entries()) {
    const file = path.join(out, E.clip(line)); if (i % parts !== part || fs.existsSync(file)) continue;
    const ph = await phonemes(line), ids = [...ph].map(c => VOCAB[c]).filter(x => x !== undefined), lost = [...ph].filter(c => VOCAB[c] === undefined); if (lost.length) console.log('dropped', lost, line);
    const r = await s.run({ input_ids: new ort.Tensor('int64', BigInt64Array.from([0, ...ids, 0].map(BigInt)), [1, ids.length + 2]), style: new ort.Tensor('float32', voice.slice(ids.length * 256, ids.length * 256 + 256), [1, 256]), speed: new ort.Tensor('float32', [1], [1]) });
    const w = Object.values(r)[0].data;
    /* trim silence, even out the loudness, keep a short breath at the end */
    const f = 'silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,loudnorm=I=-15:TP=-1.5:LRA=7,aresample=24000,adelay=40,apad=pad_dur=0.16';
    const x = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', '24000', '-ac', '1', '-i', '-', '-af', f, '-c:a', 'libmp3lame', '-b:a', '40k', '-map_metadata', '-1', file], { input: Buffer.from(w.buffer, w.byteOffset, w.byteLength) });
    if (x.status) throw new Error(x.stderr.toString()); if (++n % 50 === 0) console.log(part, n);
  }
  console.log(part, 'done', n);
})();
