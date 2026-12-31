// Joins audio/*.mp3 into a few files for hosts that limit file counts. Usage: node tools/pack-voice.js <copy of the site>
const fs = require('fs'), path = require('path'), to = process.argv[2], src = path.join(__dirname, '../audio');
const files = [], at = {}; let buf = [], size = 0; fs.mkdirSync(path.join(to, 'audio'), { recursive: true });
const flush = () => { if (!size) return; const f = `audio/voice-${files.length + 1}.mp3`; fs.writeFileSync(path.join(to, f), Buffer.concat(buf)); files.push(f); buf = []; size = 0; };
for (const f of fs.readdirSync(src).filter(f => f.endsWith('.mp3')).sort()) { const b = fs.readFileSync(path.join(src, f)); at[f] = [files.length, size, size + b.length]; buf.push(b); size += b.length; if (size > 1.5e6) flush(); }
flush(); fs.writeFileSync(path.join(to, 'js/voice-pack.js'), 'window.VOICE_PACK = ' + JSON.stringify({ files, at }) + ';\n');
const h = path.join(to, 'index.html'); fs.writeFileSync(h, fs.readFileSync(h, 'utf8').replace('<script src="js/audio.js">', '<script src="js/voice-pack.js"></script>\n<script src="js/audio.js">')); console.log(files.length, 'files');
