/**
 * Procedural Web Audio API sound synthesizer for tactile book interactions
 * and continuous ambient reading-room soundscapes.
 */

import type { AudioEnvironment } from '../types/library';
import { isAmbientAudioActive, resolveAudioEnvironment } from './bookHelpers';

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtor) return null;

  if (!sharedCtx) {
    sharedCtx = new AudioCtor();
  }
  if (sharedCtx.state === 'suspended') {
    sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

export function playPageFlipSound(muted = false): void {
  if (muted) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const duration = 0.22;
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * duration);
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    // Shaped white noise burst mimicking dry paper fibers sliding
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env = Math.sin(Math.PI * t) * Math.pow(1 - t, 0.7);
      data[i] = (Math.random() * 2 - 1) * env * 0.42;
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1100, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(2400, ctx.currentTime + duration * 0.55);
    filter.frequency.exponentialRampToValueAtTime(900, ctx.currentTime + duration);
    filter.Q.value = 1.4;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.01, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.24, ctx.currentTime + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.005, ctx.currentTime + duration);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    source.start();
    source.stop(ctx.currentTime + duration);
  } catch {
    // Ignore audio context restrictions
  }
}

export function playBookOpenSound(muted = false): void {
  if (muted) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    // Soft leather creak + page settle
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.14);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);

    setTimeout(() => playPageFlipSound(muted), 70);
  } catch {
    // Ignore
  }
}

export function playBookCloseSound(muted = false): void {
  if (muted) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    // Muffled hardcover thud onto walnut desk
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.12);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  } catch {
    // Ignore
  }
}

interface ActiveAmbientRig {
  environment: AudioEnvironment;
  masterGain: GainNode;
  stopables: Array<{ stop: () => void }>;
  nodes: AudioNode[];
  timers: number[];
}

let activeRig: ActiveAmbientRig | null = null;
let desiredEnvironment: AudioEnvironment = 'library-silence';
let desiredMuted = false;
let unlockListenerAttached = false;

function createSeamlessNoiseBuffer(
  ctx: AudioContext,
  kind: 'pink' | 'brown',
  seconds = 4
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * seconds);
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);

  if (kind === 'pink') {
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.05;
      b6 = white * 0.115926;
    }
  } else {
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.02 * white) / 1.02;
      data[i] = lastOut * 1.4;
    }
  }

  // Smooth loop boundary crossfade over first/last 5% of samples
  const fadeSamples = Math.floor(length * 0.05);
  for (let i = 0; i < fadeSamples; i++) {
    const fadeIn = i / fadeSamples;
    const endIdx = length - fadeSamples + i;
    const mixed = data[i] * fadeIn + data[endIdx] * (1 - fadeIn);
    data[i] = mixed;
    data[endIdx] = mixed;
  }

  return buffer;
}

function teardownRig(rig: ActiveAmbientRig | null): void {
  if (!rig) return;
  for (const timerId of rig.timers) {
    window.clearTimeout(timerId);
    window.clearInterval(timerId);
  }
  rig.timers.length = 0;

  try {
    const ctx = rig.masterGain.context;
    const now = ctx.currentTime;
    rig.masterGain.gain.cancelScheduledValues(now);
    rig.masterGain.gain.setValueAtTime(rig.masterGain.gain.value, now);
    rig.masterGain.gain.linearRampToValueAtTime(0.0001, now + 0.15);
  } catch {
    // Ignore audio teardown timing errors
  }

  window.setTimeout(() => {
    for (const s of rig.stopables) {
      try {
        s.stop();
      } catch {
        // Ignore already stopped sources
      }
    }
    for (const n of rig.nodes) {
      try {
        n.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    }
  }, 180);
}

function attachUnlockListener(): void {
  if (unlockListenerAttached || typeof window === 'undefined') return;
  unlockListenerAttached = true;

  const onUserGesture = () => {
    unlockListenerAttached = false;
    window.removeEventListener('pointerdown', onUserGesture);
    window.removeEventListener('keydown', onUserGesture);
    syncAmbientAudio(desiredEnvironment, desiredMuted);
  };

  window.addEventListener('pointerdown', onUserGesture, { once: true, passive: true });
  window.addEventListener('keydown', onUserGesture, { once: true, passive: true });
}

function buildRainstormRig(ctx: AudioContext, masterGain: GainNode): ActiveAmbientRig {
  const stopables: Array<{ stop: () => void }> = [];
  const nodes: AudioNode[] = [masterGain];
  const timers: number[] = [];

  const pinkSource = ctx.createBufferSource();
  pinkSource.buffer = createSeamlessNoiseBuffer(ctx, 'pink', 5);
  pinkSource.loop = true;

  const lowpass = ctx.createBiquadFilter();
  lowpass.type = 'lowpass';
  lowpass.frequency.value = 1450;

  const gustFilter = ctx.createBiquadFilter();
  gustFilter.type = 'bandpass';
  gustFilter.frequency.value = 680;
  gustFilter.Q.value = 0.65;

  const gustLfo = ctx.createOscillator();
  gustLfo.type = 'sine';
  gustLfo.frequency.value = 0.08;
  const gustDepth = ctx.createGain();
  gustDepth.gain.value = 260;
  gustLfo.connect(gustDepth);
  gustDepth.connect(gustFilter.frequency);

  const bedGain = ctx.createGain();
  bedGain.gain.value = 0.22;

  pinkSource.connect(lowpass);
  lowpass.connect(bedGain);
  pinkSource.connect(gustFilter);
  gustFilter.connect(bedGain);
  bedGain.connect(masterGain);

  // Subtle low thunder rumble layer
  const brownSource = ctx.createBufferSource();
  brownSource.buffer = createSeamlessNoiseBuffer(ctx, 'brown', 6);
  brownSource.loop = true;
  const subFilter = ctx.createBiquadFilter();
  subFilter.type = 'lowpass';
  subFilter.frequency.value = 165;
  const subGain = ctx.createGain();
  subGain.gain.value = 0.14;
  brownSource.connect(subFilter);
  subFilter.connect(subGain);
  subGain.connect(masterGain);

  pinkSource.start();
  brownSource.start();
  gustLfo.start();
  stopables.push(pinkSource, brownSource, gustLfo);
  nodes.push(
    pinkSource,
    lowpass,
    gustFilter,
    gustLfo,
    gustDepth,
    bedGain,
    brownSource,
    subFilter,
    subGain
  );

  // Soft occasional raindrop plinks
  const scheduleDrop = () => {
    const delay = 350 + Math.random() * 950;
    const id = window.setTimeout(() => {
      if (activeRig?.masterGain !== masterGain) return;
      try {
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        const baseFreq = 1200 + Math.random() * 1400;
        osc.frequency.setValueAtTime(baseFreq, now);
        osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.45, now + 0.045);

        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.018, now + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);

        osc.connect(g);
        g.connect(masterGain);
        osc.start(now);
        osc.stop(now + 0.07);
      } catch {
        // Ignore
      }
      scheduleDrop();
    }, delay);
    timers.push(id);
  };
  scheduleDrop();

  return { environment: 'rainstorm', masterGain, stopables, nodes, timers };
}

function buildCafeRig(ctx: AudioContext, masterGain: GainNode): ActiveAmbientRig {
  const stopables: Array<{ stop: () => void }> = [];
  const nodes: AudioNode[] = [masterGain];
  const timers: number[] = [];

  // Warm ambient room murmur sculpted by dual LFO-modulated formant bands
  const murmurSource = ctx.createBufferSource();
  murmurSource.buffer = createSeamlessNoiseBuffer(ctx, 'pink', 5);
  murmurSource.loop = true;

  const bandA = ctx.createBiquadFilter();
  bandA.type = 'bandpass';
  bandA.frequency.value = 340;
  bandA.Q.value = 1.1;

  const bandB = ctx.createBiquadFilter();
  bandB.type = 'bandpass';
  bandB.frequency.value = 780;
  bandB.Q.value = 1.4;

  const lfoA = ctx.createOscillator();
  lfoA.frequency.value = 0.14;
  const lfoAGain = ctx.createGain();
  lfoAGain.gain.value = 75;
  lfoA.connect(lfoAGain);
  lfoAGain.connect(bandA.frequency);

  const lfoB = ctx.createOscillator();
  lfoB.frequency.value = 0.19;
  const lfoBGain = ctx.createGain();
  lfoBGain.gain.value = 140;
  lfoB.connect(lfoBGain);
  lfoBGain.connect(bandB.frequency);

  const murmurGain = ctx.createGain();
  murmurGain.gain.value = 0.24;

  murmurSource.connect(bandA);
  murmurSource.connect(bandB);
  bandA.connect(murmurGain);
  bandB.connect(murmurGain);
  murmurGain.connect(masterGain);

  // Subtle espresso bar room warmth
  const roomBed = ctx.createBufferSource();
  roomBed.buffer = createSeamlessNoiseBuffer(ctx, 'brown', 5);
  roomBed.loop = true;
  const roomLp = ctx.createBiquadFilter();
  roomLp.type = 'lowpass';
  roomLp.frequency.value = 260;
  const roomGain = ctx.createGain();
  roomGain.gain.value = 0.1;
  roomBed.connect(roomLp);
  roomLp.connect(roomGain);
  roomGain.connect(masterGain);

  murmurSource.start();
  roomBed.start();
  lfoA.start();
  lfoB.start();
  stopables.push(murmurSource, roomBed, lfoA, lfoB);
  nodes.push(
    murmurSource,
    bandA,
    bandB,
    lfoA,
    lfoAGain,
    lfoB,
    lfoBGain,
    murmurGain,
    roomBed,
    roomLp,
    roomGain
  );

  // Gentle porcelain cup & saucer clinks
  const scheduleClink = () => {
    const delay = 1400 + Math.random() * 2600;
    const id = window.setTimeout(() => {
      if (activeRig?.masterGain !== masterGain) return;
      try {
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(2400 + Math.random() * 900, now);

        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.015, now + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);

        osc.connect(g);
        g.connect(masterGain);
        osc.start(now);
        osc.stop(now + 0.2);
      } catch {
        // Ignore
      }
      scheduleClink();
    }, delay);
    timers.push(id);
  };
  scheduleClink();

  return { environment: 'cafe', masterGain, stopables, nodes, timers };
}

function buildFireplaceRig(ctx: AudioContext, masterGain: GainNode): ActiveAmbientRig {
  const stopables: Array<{ stop: () => void }> = [];
  const nodes: AudioNode[] = [masterGain];
  const timers: number[] = [];

  const hearthSource = ctx.createBufferSource();
  hearthSource.buffer = createSeamlessNoiseBuffer(ctx, 'brown', 5);
  hearthSource.loop = true;

  const hearthLp = ctx.createBiquadFilter();
  hearthLp.type = 'lowpass';
  hearthLp.frequency.value = 310;

  const flickerLfo = ctx.createOscillator();
  flickerLfo.frequency.value = 0.22;
  const flickerDepth = ctx.createGain();
  flickerDepth.gain.value = 90;
  flickerLfo.connect(flickerDepth);
  flickerDepth.connect(hearthLp.frequency);

  const hearthGain = ctx.createGain();
  hearthGain.gain.value = 0.26;

  hearthSource.connect(hearthLp);
  hearthLp.connect(hearthGain);
  hearthGain.connect(masterGain);

  hearthSource.start();
  flickerLfo.start();
  stopables.push(hearthSource, flickerLfo);
  nodes.push(hearthSource, hearthLp, flickerLfo, flickerDepth, hearthGain);

  // Cedar ember pops and crackles
  const crackleBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.035), ctx.sampleRate);
  const cData = crackleBuf.getChannelData(0);
  for (let i = 0; i < cData.length; i++) {
    cData[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / cData.length, 2.4);
  }

  const scheduleCrackle = () => {
    const delay = 180 + Math.random() * 760;
    const id = window.setTimeout(() => {
      if (activeRig?.masterGain !== masterGain) return;
      try {
        const now = ctx.currentTime;
        const src = ctx.createBufferSource();
        src.buffer = crackleBuf;

        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1600 + Math.random() * 2400;
        bp.Q.value = 1.6;

        const g = ctx.createGain();
        g.gain.setValueAtTime(0.06 + Math.random() * 0.08, now);
        g.gain.exponentialRampToValueAtTime(0.0005, now + 0.035);

        src.connect(bp);
        bp.connect(g);
        g.connect(masterGain);
        src.start(now);
      } catch {
        // Ignore
      }
      scheduleCrackle();
    }, delay);
    timers.push(id);
  };
  scheduleCrackle();

  return { environment: 'fireplace', masterGain, stopables, nodes, timers };
}

function buildNightStudyRig(ctx: AudioContext, masterGain: GainNode): ActiveAmbientRig {
  const stopables: Array<{ stop: () => void }> = [];
  const nodes: AudioNode[] = [masterGain];
  const timers: number[] = [];

  const breezeSource = ctx.createBufferSource();
  breezeSource.buffer = createSeamlessNoiseBuffer(ctx, 'brown', 5);
  breezeSource.loop = true;

  const breezeLp = ctx.createBiquadFilter();
  breezeLp.type = 'lowpass';
  breezeLp.frequency.value = 260;

  const breezeGain = ctx.createGain();
  breezeGain.gain.value = 0.14;

  breezeSource.connect(breezeLp);
  breezeLp.connect(breezeGain);
  breezeGain.connect(masterGain);
  breezeSource.start();
  stopables.push(breezeSource);
  nodes.push(breezeSource, breezeLp, breezeGain);

  // Soft distant courtyard cricket pulse groups
  const scheduleChirp = () => {
    const delay = 1100 + Math.random() * 1900;
    const id = window.setTimeout(() => {
      if (activeRig?.masterGain !== masterGain) return;
      try {
        const now = ctx.currentTime;
        const pulses = 3;
        for (let p = 0; p < pulses; p++) {
          const start = now + p * 0.055;
          const osc = ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.value = 3950 + Math.random() * 120;

          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, start);
          g.gain.linearRampToValueAtTime(0.011, start + 0.012);
          g.gain.exponentialRampToValueAtTime(0.0001, start + 0.04);

          osc.connect(g);
          g.connect(masterGain);
          osc.start(start);
          osc.stop(start + 0.045);
        }
      } catch {
        // Ignore
      }
      scheduleChirp();
    }, delay);
    timers.push(id);
  };
  scheduleChirp();

  return { environment: 'night-study', masterGain, stopables, nodes, timers };
}

export function syncAmbientAudio(
  environment: AudioEnvironment | undefined,
  muted: boolean
): void {
  const nextEnv = resolveAudioEnvironment(environment);
  desiredEnvironment = nextEnv;
  desiredMuted = Boolean(muted);

  if (!isAmbientAudioActive(nextEnv, desiredMuted)) {
    if (activeRig) {
      teardownRig(activeRig);
      activeRig = null;
    }
    return;
  }

  if (activeRig && activeRig.environment === nextEnv) {
    return;
  }

  const ctx = getAudioContext();
  if (!ctx) return;

  if (ctx.state === 'suspended') {
    attachUnlockListener();
  }

  if (activeRig) {
    teardownRig(activeRig);
    activeRig = null;
  }

  try {
    const masterGain = ctx.createGain();
    const now = ctx.currentTime;
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.linearRampToValueAtTime(0.45, now + 0.45);
    masterGain.connect(ctx.destination);

    switch (nextEnv) {
      case 'rainstorm':
        activeRig = buildRainstormRig(ctx, masterGain);
        break;
      case 'cafe':
        activeRig = buildCafeRig(ctx, masterGain);
        break;
      case 'fireplace':
        activeRig = buildFireplaceRig(ctx, masterGain);
        break;
      case 'night-study':
        activeRig = buildNightStudyRig(ctx, masterGain);
        break;
      default:
        activeRig = null;
        break;
    }
  } catch {
    activeRig = null;
  }
}

export function stopAmbientAudio(): void {
  desiredEnvironment = 'library-silence';
  if (activeRig) {
    teardownRig(activeRig);
    activeRig = null;
  }
}

export function getAmbientAudioSnapshot(): {
  environment: AudioEnvironment;
  isPlaying: boolean;
  muted: boolean;
} {
  return {
    environment: desiredEnvironment,
    isPlaying: Boolean(activeRig) && !desiredMuted && desiredEnvironment !== 'library-silence',
    muted: desiredMuted,
  };
}

