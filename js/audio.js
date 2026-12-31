/* The coach's voice (recorded lines in audio/) and field sounds (made with Web Audio, no files).
   A line with no recording is read by the device's own voice, if it has one. */
const Sound = (() => {
  const synth = window.speechSynthesis || null, player = new Audio(), warmed = new Set();
  let ac = null, voiceOn = true, soundOn = true, token = 0, onStatus = () => {}, spare = null;
  player.preload = 'auto';
  /* on iPhones, play even when the side switch is set to silent, as videos do */
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* older phones */ }
  const url = line => 'audio/' + Engine.clip(line);
  /* some hosts limit the number of files, so tools/pack-voice.js can join the recordings into a few big ones */
  const pack = window.VOICE_PACK || null, loaded = {};
  const getPack = n => loaded[n] ??= fetch(pack.files[n]).then(r => { if (!r.ok) throw new Error(r.status); return r.blob(); }).then(b => (loaded[n].blob = b)).catch(e => { delete loaded[n]; throw e; });
  if (pack) (async () => { for (const n in pack.files) await getPack(n).catch(() => {}); })();
  let last = '';
  function source(line) {
    const at = pack?.at[Engine.clip(line)]; if (!at) return url(line);
    if (!loaded[at[0]]?.blob) return getPack(at[0]).then(() => source(line));
    if (last) URL.revokeObjectURL(last); return last = URL.createObjectURL(loaded[at[0]].blob.slice(at[1], at[2], 'audio/mpeg'));
  }

  function stop() { token++; player.pause(); if (synth && (synth.speaking || synth.pending)) synth.cancel(); onStatus('quiet'); }
  /* one file per sentence, played in order on one player: phones only trust a player that was started by a tap */
  function say(text, onLine) {
    stop();
    if (!voiceOn || !text) return;
    const mine = token, lines = Engine.sentences(text);
    const next = i => {
      if (mine !== token) return;
      if (i >= lines.length) { onStatus('quiet'); return; }
      let over = false; const once = f => () => { if (!over && mine === token) { over = true; f(); } };
      const missing = once(() => { onLine?.(i); device(lines[i], mine, () => next(i + 1)); });
      player.onplaying = () => { if (mine === token) { onStatus('talking'); onLine?.(i); } };
      player.onended = once(() => next(i + 1)); player.onerror = missing;
      const start = src => { if (mine !== token) return; player.src = src; player.play()?.catch(e => { if (e.name === 'NotAllowedError') once(() => onStatus('blocked'))(); else if (e.name !== 'AbortError') missing(); }); };
      const src = source(lines[i]); if (typeof src === 'string') start(src); else src.then(start, missing);
    };
    next(0);
  }
  function device(line, mine, then) {
    if (!synth) { onStatus('blocked'); return; }
    let started = false, over = false; const done = () => { if (!over && mine === token) { over = true; then(); } };
    const u = spare = new SpeechSynthesisUtterance(line.replace(/(\d)-(\d)-(\d)/g, '$1 $2 $3')); u.lang = 'en-US';
    u.onstart = () => { started = true; if (mine === token) onStatus('talking'); }; u.onend = u.onerror = done;
    synth.resume(); synth.speak(u);
    setTimeout(() => { if (!started && !over && mine === token) { over = true; synth.cancel(); onStatus('blocked'); } }, 3000);
  }
  /* fetch lines ahead of time so there is no gap between sentences */
  function preload(text) { if (voiceOn && !pack) for (const l of Engine.sentences(text)) { const u = url(l); if (!warmed.has(u)) { warmed.add(u); fetch(u).catch(() => warmed.delete(u)); } } }

  function ctx() {
    const A = window.AudioContext || window.webkitAudioContext;
    if (!ac && A) try { ac = new A(); } catch { /* no audio on this device */ }
    if (ac && ac.state === 'suspended') ac.resume().catch(() => {});
    return ac;
  }
  function noise(dur, freq, q, vol, delay = 0, attack = 0.002) {
    const a = ctx(); if (!a || !soundOn) return;
    const t = a.currentTime + delay, n = Math.ceil(a.sampleRate * dur), buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
    s.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(a.destination); s.start(t);
  }
  function tone(freq, dur, vol, delay = 0, type = 'triangle') {
    const a = ctx(); if (!a || !soundOn) return;
    const t = a.currentTime + delay, o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur);
  }
  return {
    say, stop, preload, unlock: ctx,
    onStatus(f) { onStatus = f; },
    set(o) { if ('voice' in o) { voiceOn = o.voice; if (!voiceOn) stop(); } if ('sound' in o) soundOn = o.sound; },
    bat() { noise(0.07, 1900, 1.2, 1); tone(950, 0.06, 0.35, 0, 'square'); },
    glove() { noise(0.09, 480, 1.1, 0.9); },
    drop() { tone(300, 0.08, 0.2); },
    cheer() { noise(1.5, 900, 0.5, 0.22, 0, 0.25); [523, 659, 784].forEach((f, i) => tone(f, 0.25, 0.14, i * 0.09)); },
    miss() { tone(220, 0.22, 0.16); tone(185, 0.3, 0.16, 0.16); },
    trophy() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.35, 0.18, i * 0.12)); noise(2, 1000, 0.5, 0.25, 0.1, 0.3); }
  };
})();
