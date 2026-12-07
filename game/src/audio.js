// audio.js — every sound in the game, synthesised with WebAudio.
// One job: kicks, whistles and the crowd roar, built from oscillators and
// filtered noise so the game ships zero audio files and stays offline.
// The crowd is a looping noise bed whose gain follows the excitement the
// world reports; a goal opens it up into a roar for a few seconds.

export function createAudio() {
  let ctx = null;
  let crowdGain = null;
  let roarUntil = 0;

  const ensure = () => {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    // Crowd bed: two seconds of looped white noise through a low bandpass.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.03 * white) / 1.03; // brownish, like a distant stand
      data[i] = last * 3.2;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 640;
    filter.Q.value = 0.6;
    crowdGain = ctx.createGain();
    crowdGain.gain.value = 0.05;
    src.connect(filter).connect(crowdGain).connect(ctx.destination);
    src.start();
    return true;
  };

  const tone = (freq, dur, type, gain, slideTo) => {
    if (!ensure()) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  };

  return {
    unlock: () => ensure(),
    kick: (power = 0.5) => tone(140 - power * 40, 0.12, 'sine', 0.25 + power * 0.2, 45),
    bounce: () => tone(210, 0.06, 'sine', 0.08, 120),
    whistle: (long = false) => {
      if (!ensure()) return;
      const dur = long ? 0.9 : 0.28;
      const t = ctx.currentTime;
      for (let i = 0; i < (long ? 3 : 1); i++) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.value = 2350;
        lfo.frequency.value = 42;
        lfoGain.gain.value = 260;
        lfo.connect(lfoGain).connect(osc.frequency);
        g.gain.setValueAtTime(0.0001, t + i * 0.34);
        g.gain.exponentialRampToValueAtTime(0.055, t + i * 0.34 + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.34 + dur);
        osc.connect(g).connect(ctx.destination);
        osc.start(t + i * 0.34);
        osc.stop(t + i * 0.34 + dur + 0.02);
        lfo.start(t + i * 0.34);
        lfo.stop(t + i * 0.34 + dur + 0.02);
      }
    },
    roar: () => {
      if (!ensure()) return;
      roarUntil = performance.now() + 2600;
      tone(520, 0.5, 'sawtooth', 0.02, 880);
    },
    // Called every frame with 0..1 excitement from the world.
    setCrowd: (level) => {
      if (!ctx || !crowdGain) return;
      const roaring = performance.now() < roarUntil;
      const target = 0.04 + level * 0.05 + (roaring ? 0.16 : 0);
      crowdGain.gain.setTargetAtTime(target, ctx.currentTime, 0.18);
    },
  };
}
