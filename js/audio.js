/* The coach's voice (browser speech) and field sounds (made with Web Audio, no files). */
const Sound = (() => {
  const synth = window.speechSynthesis || null;
  let voices = [], ac = null, voiceOn = true, soundOn = true, pick = '', token = 0, onVoices = () => {}, onStatus = () => {}, works = '', queue = []; // queue: browsers can drop speech nothing points to
  const MALE = /daniel|alex\b|fred|aaron|arthur|gordon|rishi|guy|davis|david|mark|james|ryan|andrew|brian|christopher|eric|roger|steffan|\bmale/i;

  function load() {
    if (!synth) return;
    voices = synth.getVoices().filter(v => /^en/i.test(v.lang));
    voices.sort((a, b) => MALE.test(b.name) - MALE.test(a.name) || /natural|online|google/i.test(b.name) - /natural|online|google/i.test(a.name));
    onVoices(voices);
  }
  if (synth) { load(); synth.addEventListener?.('voiceschanged', load); }

  function stop() { token++; const busy = !!synth && (synth.speaking || synth.pending); if (busy) synth.cancel(); return busy; }
  /* one sentence per utterance: long ones get cut off in some browsers */
  function say(text) {
    const busy = stop();
    if (!synth || !voiceOn || !text) return;
    const mine = token, parts = String(text).replace(/(\d)-(\d)-(\d)/g, '$1 $2 $3').match(/[^.!?]+[.!?]*"?/g) || [];
    /* If a voice never starts (online voices fail on some networks), try one stored on the device, then the browser's own choice. */
    const first = voices.find(x => x.voiceURI === (works || pick)) || voices[0], tries = [first, voices.find(x => x.localService && x !== first), null].filter((v, k, a) => v !== undefined && a.indexOf(v) === k);
    const go = n => {
      if (mine !== token) return;
      if (n >= tries.length) { onStatus('silent'); return; }
      const v = tries[n]; let started = false, moved = false;
      const fail = () => { if (mine !== token || started || moved) return; moved = true; synth.cancel(); setTimeout(() => go(n + 1), 80); };
      queue = parts.map(p => {
        const u = new SpeechSynthesisUtterance(p.trim());
        if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'en-US';
        u.rate = 1; u.pitch = 0.92;
        u.onstart = () => { if (mine !== token || moved) return; started = true; if (v) works = v.voiceURI; onStatus('ok'); };
        u.onerror = e => { if (e.error === 'not-allowed') { moved = true; if (mine === token) onStatus('silent'); } else fail(); };
        return u;
      });
      synth.resume(); queue.forEach(u => synth.speak(u)); setTimeout(fail, 3000);
    };
    /* right away inside the tap, which phones require; a short wait only after cutting off other speech */
    if (busy) setTimeout(() => go(0), 60); else go(0);
  }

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
    say, stop, unlock: ctx, hasVoice: !!synth,
    onStatus(f) { onStatus = f; },
    onVoices(f) { onVoices = f; f(voices); },
    set(o) { if ('voice' in o) { voiceOn = o.voice; if (!voiceOn) stop(); } if ('sound' in o) soundOn = o.sound; if ('pick' in o) { if (pick !== (o.pick || '')) works = ''; pick = o.pick || ''; } },
    bat() { noise(0.07, 1900, 1.2, 1); tone(950, 0.06, 0.35, 0, 'square'); },
    glove() { noise(0.09, 480, 1.1, 0.9); },
    drop() { tone(300, 0.08, 0.2); },
    cheer() { noise(1.5, 900, 0.5, 0.22, 0, 0.25); [523, 659, 784].forEach((f, i) => tone(f, 0.25, 0.14, i * 0.09)); },
    miss() { tone(220, 0.22, 0.16); tone(185, 0.3, 0.16, 0.16); },
    trophy() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.35, 0.18, i * 0.12)); noise(2, 1000, 0.5, 0.25, 0.1, 0.3); }
  };
})();
