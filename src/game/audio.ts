// All sounds are made in code: engine, tyres, splashes, wind, birds, insects and signals.
import type { Theme } from '@/shared/tracks';
import { GEARS, type VehicleDef } from '@/shared/vehicles';
import type { Surface } from './vehicle';

/** How loud each part of the background is on each kind of map. */
const PLACES: Record<Theme, { wind: number; birds: number; insects: number; call: [number, number] }> = {
  mountain: { wind: 0.07, birds: 0.5, insects: 0, call: [2600, 4200] },
  forest: { wind: 0.04, birds: 0.9, insects: 0.012, call: [2100, 3800] },
  desert: { wind: 0.13, birds: 0, insects: 0.006, call: [0, 0] },
  rock: { wind: 0.12, birds: 0.18, insects: 0, call: [1300, 2100] },
  jungle: { wind: 0.025, birds: 1.4, insects: 0.03, call: [900, 3400] },
};
export interface Sounds { speed: number; gear: number; throttle: boolean; surface: Surface; grounded: boolean; slide: number; river: number; inside: boolean }

export class GameAudio {
  private readonly ctx = new AudioContext();
  private readonly master = this.ctx.createGain();
  private readonly engine: { low: OscillatorNode; high: OscillatorNode; body: OscillatorNode; filter: BiquadFilterNode; gain: GainNode };
  private readonly ground: { filter: BiquadFilterNode; gain: GainNode };
  private readonly skid: GainNode; private readonly river: GainNode; private readonly rush: GainNode;
  /** Everything outside, quieter when sitting in the cabin. */
  private readonly outside = this.ctx.createGain();
  private readonly place;
  private rpm = 0.2;
  private gear = 0;
  private shift = 0;
  private nextBird = 1.5;
  private readonly depth: number;
  private readonly top: number;

  constructor(volume: number, theme: Theme, vehicle: VehicleDef) {
    const { ctx, master } = this;
    this.place = PLACES[theme];
    this.depth = Math.min(1.15, Math.max(0.78, (1700 / vehicle.tuning.mass) ** 0.45)); // heavy vehicles sound lower
    this.top = vehicle.tuning.topSpeed;
    // The limiter keeps many sounds at once from crackling.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -12;
    master.connect(limiter).connect(ctx.destination);
    this.outside.connect(master);
    this.setVolume(volume);

    const filter = ctx.createBiquadFilter(), gain = ctx.createGain();
    filter.type = 'lowpass';
    filter.Q.value = 1.6;
    gain.gain.value = 0;
    const oscillator = (type: OscillatorType, level: number) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type;
      g.gain.value = level;
      o.connect(g).connect(filter);
      o.start();
      return o;
    };
    this.engine = { low: oscillator('sawtooth', 0.8), high: oscillator('square', 0.5), body: oscillator('triangle', 0.9), filter, gain };
    filter.connect(gain).connect(master);

    const noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate), data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const hiss = (type: BiquadFilterType, frequency: number, q: number, level = 0, to: AudioNode = this.outside) => {
      const source = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      source.buffer = noise;
      source.loop = true;
      f.type = type;
      f.frequency.value = frequency;
      f.Q.value = q;
      g.gain.value = level;
      source.connect(f).connect(g).connect(to);
      source.start(0, Math.random() * 3);
      return { filter: f, gain: g };
    };
    /** Makes a value rise and fall slowly. */
    const sway = (target: AudioParam, rate: number, amount: number) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = rate;
      g.gain.value = amount;
      o.connect(g).connect(target);
      o.start();
    };
    this.ground = hiss('lowpass', 300, 0.7, 0, master);
    this.skid = hiss('bandpass', 850, 3.2, 0, master).gain;
    this.river = hiss('bandpass', 700, 0.5).gain;
    this.rush = hiss('bandpass', 1400, 0.4).gain; // air at speed
    const wind = hiss('bandpass', 420, 0.8, this.place.wind);
    sway(wind.gain.gain, 0.11, this.place.wind * 0.6);
    sway(wind.filter.frequency, 0.07, 160);
    if (this.place.insects) {
      const insects = hiss('bandpass', 5200, 14, this.place.insects);
      sway(insects.gain.gain, 17, this.place.insects * 0.7);
      sway(insects.gain.gain, 0.23, this.place.insects * 0.5);
    }
    // Browsers only allow sound after the first tap or key.
    if (ctx.state === 'suspended') for (const type of ['pointerdown', 'keydown'] as const) addEventListener(type, this.wake);
  }
  private readonly wake = () => { void this.ctx.resume(); this.forgetWake(); };
  private forgetWake() { for (const type of ['pointerdown', 'keydown'] as const) removeEventListener(type, this.wake); }

  setVolume(v: number) { this.master.gain.value = v * v * 1.3; }

  update({ speed, gear, throttle, surface, grounded, slide, river, inside }: Sounds, dt: number) {
    const t = this.ctx.currentTime, abs = Math.abs(speed);
    if (gear !== this.gear) {
      if (gear > 1 && gear > this.gear) this.shift = 0.16; // the driver lifts off to change up
      this.gear = gear;
    }
    this.shift = Math.max(0, this.shift - dt);
    // The note climbs within a gear and drops at each change. `within` follows the same curve as gearAt.
    const along = (Math.min(abs / this.top, 1.1) ** 0.85) * GEARS, within = gear > 0 ? Math.min(1, Math.max(0, along - (gear - 1))) : Math.min(1, abs / 8);
    const pull = throttle && !this.shift, spin = grounded ? 0 : pull ? 0.25 : 0;
    const target = 0.16 + within * 0.52 + Math.max(0, gear - 1) * 0.045 + (pull ? 0.13 : 0) + spin + Math.min(0.12, slide * 0.02);
    this.rpm += (target - this.rpm) * Math.min(1, dt * (this.shift ? 12 : 6));
    const pitch = (32 + this.rpm * 96) * this.depth;
    this.engine.low.frequency.setTargetAtTime(pitch, t, 0.03);
    this.engine.high.frequency.setTargetAtTime(pitch * 0.502, t, 0.03);
    this.engine.body.frequency.setTargetAtTime(pitch * 1.497, t, 0.03);
    this.engine.filter.frequency.setTargetAtTime((160 + this.rpm * (pull ? 1250 : 520)) * (inside ? 0.7 : 1), t, 0.05);
    this.engine.gain.gain.setTargetAtTime(pull ? 0.24 : 0.13, t, 0.07);
    const wet = surface === 'water' || surface === 'bog', loose = surface === 'rock' ? 1.5 : surface === 'sand' ? 0.8 : 1;
    this.ground.filter.type = wet ? 'bandpass' : 'lowpass';
    this.ground.filter.frequency.setTargetAtTime(wet ? 1100 : (240 + abs * 20) * loose, t, 0.1);
    this.ground.gain.gain.setTargetAtTime(grounded ? Math.min(abs / 26, 1) * (wet ? 0.6 : 0.4) : 0, t, 0.08);
    this.skid.gain.setTargetAtTime(grounded && !wet ? Math.min(0.5, Math.max(0, slide - 2.4) * 0.1) : 0, t, 0.08);
    this.river.gain.setTargetAtTime(0.22 * Math.max(0, 1 - Math.max(0, river) / 45) ** 2, t, 0.3);
    this.rush.gain.setTargetAtTime(Math.min(0.16, (abs / 31) ** 2 * 0.16), t, 0.2);
    this.outside.gain.setTargetAtTime(inside ? 0.45 : 1, t, 0.2);
    if (this.place.birds && (this.nextBird -= dt * this.place.birds) < 0) { this.nextBird = 1.2 + Math.random() * 4; this.bird(); }
  }

  /** A short phrase of chirps from somewhere to the left or right. */
  private bird() {
    const { ctx } = this, [low, high] = this.place.call, pan = ctx.createStereoPanner(), base = low + Math.random() * (high - low), notes = 2 + Math.floor(Math.random() * 4);
    pan.pan.value = Math.random() * 1.6 - 0.8;
    pan.connect(this.outside);
    const step = 0.09 + Math.random() * 0.13, level = 0.02 + Math.random() * 0.035, rising = Math.random() < 0.5 ? 1.25 : 0.78;
    for (let i = 0; i < notes; i++) {
      const o = ctx.createOscillator(), g = ctx.createGain(), at = ctx.currentTime + 0.05 + i * step, f = base * (1 + (Math.random() - 0.5) * 0.16);
      o.frequency.setValueAtTime(f, at);
      o.frequency.exponentialRampToValueAtTime(f * rising, at + step * 0.7);
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(level, at + step * 0.2);
      g.gain.exponentialRampToValueAtTime(0.0001, at + step * 0.8);
      o.connect(g).connect(pan);
      o.start(at);
      o.stop(at + step);
      if (i === notes - 1) o.onended = () => pan.disconnect();
    }
  }

  /** A knock, louder the harder it is. */
  hit(strength: number) {
    const { ctx } = this, t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.18);
    g.gain.setValueAtTime(Math.min(0.9, strength * 0.09), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.25);
  }

  beep(frequency: number, seconds = 0.16) {
    const { ctx } = this, o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
    o.type = 'triangle';
    o.frequency.value = frequency;
    g.gain.setValueAtTime(0.35, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + seconds);
  }
  dispose() { this.forgetWake(); void this.ctx.close(); }
}
