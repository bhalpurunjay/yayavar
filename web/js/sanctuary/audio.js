// A synthesised soundscape: wind, water, the fire's crackle, an optional drone and a bell.
// Nothing is created until sound is first switched on, which happens from a click or key press.

const LEVEL = 0.72;

function normalise(data, peak) {
  let max = 0;
  for (let i = 0; i < data.length; i++) max = Math.max(max, Math.abs(data[i]));
  if (max > 0) for (let i = 0; i < data.length; i++) data[i] *= peak / max;
}

/** strings: drone pitches in plucking order (Hz), or null for a soundscape without a drone. */
export function createAudio(strings) {
  let ac = null;
  let nodes = null;
  let enabled = false;
  let active = true;
  let fire = 1;
  let timer = 0;
  let suspendTimer = 0;
  let nextCrackle = 0;
  let nextGurgle = 0;
  let nextPluck = 0;
  let stringIndex = 0;
  let solo = null;
  const pitches = [...new Set(strings || [])];
  const buffers = { crackles: [], plucks: new Map(), bell: null };

  const gain = (value, to) => {
    const node = ac.createGain();
    node.gain.value = value;
    if (to) node.connect(to);
    return node;
  };
  const filter = (type, frequency, q, to) => {
    const node = ac.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    node.Q.value = q;
    if (to) node.connect(to);
    return node;
  };
  const lfo = (frequency, depth, param) => {
    const osc = ac.createOscillator();
    osc.frequency.value = frequency;
    osc.connect(gain(depth, param));
    osc.start();
  };
  const play = (buffer, to, when = 0, rate = 1) => {
    const source = ac.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    source.connect(to);
    source.start(when);
  };

  // Pink noise with a crossfaded seam so it can loop for hours.
  function noiseBuffer(seconds) {
    const rate = ac.sampleRate;
    const fade = Math.floor(rate * 0.08);
    const length = Math.floor(rate * seconds) + fade;
    const buffer = ac.createBuffer(1, length, rate);
    const d = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      d[i] = (b0 + b1 + b2 + white * 0.1848) * 0.16;
    }
    for (let i = 0; i < fade; i++) {
      const k = i / fade;
      d[i] = d[i] * k + d[length - fade + i] * (1 - k);
    }
    return { buffer, loopEnd: (length - fade) / rate };
  }

  function loop(noise, rate, to) {
    const source = ac.createBufferSource();
    source.buffer = noise.buffer;
    source.loop = true;
    source.loopEnd = noise.loopEnd;
    source.playbackRate.value = rate;
    source.connect(to);
    source.start(0, Math.random() * noise.loopEnd);
  }

  function impulse(seconds) {
    const length = Math.floor(ac.sampleRate * seconds);
    const buffer = ac.createBuffer(2, length, ac.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buffer.getChannelData(c);
      let low = 0;
      for (let i = 0; i < length; i++) {
        low += (Math.random() * 2 - 1 - low) * 0.4;
        d[i] = low * (1 - i / length) ** 2.8;
      }
    }
    return buffer;
  }

  function makeCrackles() {
    for (let k = 0; k < 10; k++) {
      const length = Math.floor(ac.sampleRate * (0.003 + Math.random() * 0.022));
      const buffer = ac.createBuffer(1, length, ac.sampleRate);
      const d = buffer.getChannelData(0);
      const tau = length * (0.1 + Math.random() * 0.2);
      for (let i = 0; i < length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / tau);
      buffers.crackles.push(buffer);
    }
  }

  // Hum, prime, tierce, quint, nominal and the higher inharmonic partials of a cast bell, each with
  // a slightly detuned twin so it shimmers as it rings out.
  function makeBell() {
    const rate = ac.sampleRate;
    const length = Math.floor(rate * 7.5);
    const buffer = ac.createBuffer(1, length, rate);
    const d = buffer.getChannelData(0);
    const base = 392;
    const partials = [[0.5, 0.42, 7.2], [1, 0.9, 5.2], [1.19, 0.5, 3.8], [1.5, 0.22, 2.8], [2, 0.74, 3.2], [2.52, 0.28, 2.1],
      [2.67, 0.22, 1.9], [3.01, 0.24, 1.5], [4.17, 0.14, 0.95], [5.43, 0.1, 0.65], [6.8, 0.06, 0.45]];
    for (const [ratio, amp, decay] of partials) {
      for (let twin = 0; twin < 2; twin++) {
        const w = (2 * Math.PI * (base * ratio + twin * (0.5 + Math.random() * 1.4))) / rate;
        const fall = Math.exp(-3.4 / (decay * rate));
        let env = amp * (twin ? 0.42 : 0.6);
        for (let i = 0; i < length; i++) {
          d[i] += Math.sin(w * i) * env;
          env *= fall;
        }
      }
    }
    let previous = 0;
    for (let i = 0; i < rate * 0.05; i++) {
      const n = Math.random() * 2 - 1;
      d[i] += (n - previous) * 0.45 * Math.exp(-i / (rate * 0.007));
      previous = n;
    }
    normalise(d, 0.85);
    for (let i = 0; i < 96; i++) d[i] *= i / 96;
    return buffer;
  }

  // A plucked drone string: a curved bridge makes a resonance sweep down through the overtones.
  function makePluck(frequency) {
    const rate = 24000;
    const length = Math.floor(rate * 4.8);
    const buffer = ac.createBuffer(1, length, rate);
    const d = buffer.getChannelData(0);
    const partials = Math.min(36, Math.floor(9000 / frequency));
    const block = 240;
    for (let n = 1; n <= partials; n++) {
      const w = (2 * Math.PI * frequency * n * Math.sqrt(1 + 0.00003 * n * n)) / rate;
      const strength = 1 / n ** 0.8;
      let amp = 0;
      for (let i = 0; i < length; i += block) {
        const t = (i + block) / rate;
        const near = (n - (3 + 13 * Math.exp(-t / 1.5))) / 2.4;
        const next = strength * (0.28 + 1.6 * Math.exp(-near * near)) * Math.exp(-t * (0.45 + n * 0.018)) * Math.min(1, t / 0.035);
        const end = Math.min(block, length - i);
        for (let j = 0; j < end; j++) d[i + j] += Math.sin(w * (i + j)) * (amp + ((next - amp) * j) / block);
        amp = next;
      }
    }
    normalise(d, 0.9);
    const tail = Math.floor(rate * 0.5);
    for (let i = 0; i < tail; i++) d[length - 1 - i] *= i / tail;
    return buffer;
  }

  function build() {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    // iOS: play through the silent switch where the Audio Session API exists
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
    ac = new Context({ latencyHint: 'playback' });
    // a silent blip inside the user gesture unlocks audio on older iOS
    play(ac.createBuffer(1, 1, 22050), ac.destination);
    const master = gain(0);
    const squeeze = ac.createDynamicsCompressor();
    squeeze.threshold.value = -16;
    squeeze.ratio.value = 3;
    master.connect(squeeze);
    squeeze.connect(ac.destination);
    const reverb = ac.createConvolver();
    reverb.buffer = impulse(3.6);
    reverb.connect(gain(0.55, master));
    const noise = noiseBuffer(9);

    const windGain = gain(0.42, master);
    const ridge = filter('bandpass', 340, 0.7, windGain);
    loop(noise, 0.78, ridge);
    lfo(0.057, 150, ridge.frequency);
    lfo(0.041, 0.2, windGain.gain);
    const whistleGain = gain(0.03, master);
    const whistle = filter('bandpass', 860, 10, whistleGain);
    loop(noise, 1.12, whistle);
    lfo(0.083, 230, whistle.frequency);
    lfo(0.113, 0.028, whistleGain.gain);

    const riverGain = gain(0.2, master);
    const water = filter('highpass', 280, 0.5, filter('lowpass', 1800, 0.4, riverGain));
    loop(noise, 1.47, water);
    lfo(0.19, 0.04, riverGain.gain);
    const gurgleGain = gain(0, master);
    const gurgle = filter('bandpass', 520, 5, gurgleGain);
    loop(noise, 0.63, gurgle);

    const fireBus = gain(fire > 0.5 ? 1 : 0.2, master);
    const rumbleGain = gain(0.3, fireBus);
    loop(noise, 0.5, filter('lowpass', 150, 0.7, rumbleGain));
    lfo(3.1, 0.07, rumbleGain.gain);
    const crackleBus = filter('highpass', 1100, 0.7, fireBus);

    const drone = gain(0.075, master);
    drone.connect(gain(0.5, reverb));
    const bell = gain(0.5, master);
    bell.connect(gain(0.7, reverb));
    const fx = gain(0.6, master);
    fx.connect(gain(0.45, reverb));

    nodes = { master, fireBus, crackleBus, gurgle, gurgleGain, drone, bell, fx };
    makeCrackles();
    // Heavier buffers are rendered a moment later so switching sound on never stalls the picture.
    setTimeout(() => { buffers.bell = makeBell(); }, 40);
    pitches.forEach((f, i) => { setTimeout(() => buffers.plucks.set(f, makePluck(f)), 160 + i * 120); });
  }

  function schedule() {
    if (!ac || ac.state !== 'running') return;
    const now = ac.currentTime;
    const horizon = now + 0.45;
    nextCrackle = Math.max(nextCrackle, now);
    while (nextCrackle < horizon) {
      const level = gain(0.03 + Math.random() ** 3 * 0.42, nodes.crackleBus);
      play(buffers.crackles[Math.floor(Math.random() * buffers.crackles.length)], level, nextCrackle, 0.7 + Math.random() * 0.9);
      nextCrackle += -Math.log(1 - Math.random()) / (fire > 0.5 ? 6.5 : 0.7);
    }
    nextGurgle = Math.max(nextGurgle, now);
    while (nextGurgle < horizon) {
      nodes.gurgle.frequency.setTargetAtTime(340 + Math.random() * 420, nextGurgle, 0.06);
      nodes.gurgleGain.gain.setTargetAtTime(0.03 + Math.random() * 0.13, nextGurgle, 0.05);
      nextGurgle += 0.08 + Math.random() * 0.2;
    }
    nextPluck = Math.max(nextPluck, now + 0.05);
    while (pitches.length && nextPluck < horizon) {
      const slot = stringIndex % strings.length;
      const buffer = buffers.plucks.get(strings[slot]);
      if (buffer) play(buffer, nodes.drone, nextPluck);
      nextPluck += slot === strings.length - 1 ? 2.15 : 1.18;
      stringIndex++;
    }
  }

  function apply() {
    if (!ac) return;
    const t = ac.currentTime;
    const volume = nodes.master.gain;
    clearTimeout(suspendTimer);
    volume.cancelScheduledValues(t);
    volume.setValueAtTime(volume.value, t);
    if (enabled && active) {
      ac.resume()?.catch(() => {});
      volume.linearRampToValueAtTime(LEVEL, t + 2.5);
      timer ||= setInterval(schedule, 200);
    } else {
      volume.linearRampToValueAtTime(0, t + 0.8);
      suspendTimer = setTimeout(() => {
        clearInterval(timer);
        timer = 0;
        ac.suspend();
      }, 900);
    }
  }

  // While the soundscape is off, a clicked bell still rings once, on a path of its own.
  function soloBell(strength) {
    if (!ac) build();
    if (!ac) return;
    if (!buffers.bell) {
      setTimeout(() => soloBell(strength), 90);
      return;
    }
    clearTimeout(suspendTimer);
    ac.resume()?.catch(() => {});
    solo ??= gain(0.42, ac.destination);
    play(buffers.bell, gain(0.2 + 0.8 * strength, solo), 0, 1 + (Math.random() - 0.5) * 0.004);
    if (!enabled) suspendTimer = setTimeout(() => { if (!enabled) ac.suspend(); }, 8000);
  }

  return {
    setEnabled(on) {
      enabled = on;
      if (on && !ac) build();
      apply();
    },
    setActive(on) {
      if (on === active) return;
      active = on;
      apply();
    },
    /** Call from a tap or key press: iOS may have suspended or interrupted the context. */
    poke() {
      if (enabled && active && ac && ac.state !== 'running') ac.resume()?.catch(() => {});
    },
    setFire(level) {
      fire = level;
      nodes?.fireBus.gain.setTargetAtTime(level > 0.5 ? 1 : 0.2, ac.currentTime, 0.8);
    },
    ring(strength, explicit) {
      if (enabled && active && buffers.bell) {
        play(buffers.bell, gain(0.2 + 0.8 * strength, nodes.bell), 0, 1 + (Math.random() - 0.5) * 0.004);
      } else if (explicit && active && !enabled) soloBell(strength);
    },
    /** One deep, soft strike as a new view appears, only while sound is on. */
    toll() {
      if (!enabled || !active || !buffers.bell) return;
      play(buffers.bell, gain(0.3, nodes.bell), 0, 0.5);
    },
    plip(water = true) {
      if (!enabled || !active || !ac) return;
      const t = ac.currentTime;
      const tone = (from, to, peak, length) => {
        const osc = ac.createOscillator();
        const level = gain(0, nodes.fx);
        osc.frequency.setValueAtTime(from, t);
        osc.frequency.exponentialRampToValueAtTime(to, t + Math.min(length, 0.18));
        level.gain.setValueAtTime(0, t);
        level.gain.linearRampToValueAtTime(peak, t + 0.01);
        level.gain.exponentialRampToValueAtTime(0.0001, t + length);
        osc.connect(level);
        osc.start(t);
        osc.stop(t + length + 0.05);
      };
      // a splash on water; on stone only the soft chime
      if (water) tone(760, 330, 0.2, 0.3);
      tone(1244.5, 1244.5, 0.035, 2.2);
    },
  };
}
