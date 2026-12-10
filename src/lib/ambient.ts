/**
 * Ambient soundscapes generated in the browser with the Web Audio API.
 * No audio files: works offline, nothing to license, no external links that can break.
 * One shared player, so the home screen and the bedtime corner control the same sound.
 */
export type SoundId = 'rain' | 'ocean' | 'stream' | 'forest';

type Listener = (playing: SoundId | null, sleepEndsAt: number | null) => void;

class AmbientPlayer {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private nodes: AudioNode[] = [];
  private timers: number[] = [];
  private sleepTimer: number | null = null;
  private listeners = new Set<Listener>();
  playing: SoundId | null = null;
  sleepEndsAt: number | null = null;

  subscribe(fn: Listener) {
    this.listeners.add(fn);
    fn(this.playing, this.sleepEndsAt);
    return () => { this.listeners.delete(fn); };
  }

  private emit() {
    this.listeners.forEach((fn) => fn(this.playing, this.sleepEndsAt));
  }

  private context() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctx();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  private noise(ctx: AudioContext, kind: 'white' | 'brown') {
    const length = ctx.sampleRate * 4;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      if (kind === 'white') {
        data[i] = white;
      } else {
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.5;
      }
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    return src;
  }

  private filter(ctx: AudioContext, type: BiquadFilterType, freq: number, q = 0.7) {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }

  /** Slow volume swell, used for waves and the stream. */
  private lfo(ctx: AudioContext, target: AudioParam, rate: number, depth: number) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = rate;
    gain.gain.value = depth;
    osc.connect(gain).connect(target);
    osc.start();
    this.nodes.push(osc, gain);
  }

  private birdChirp(ctx: AudioContext, out: AudioNode) {
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const base = 2200 + Math.random() * 1500;
    osc.type = 'sine';
    for (let i = 0; i < 3; i++) {
      osc.frequency.setValueAtTime(base, t + i * 0.12);
      osc.frequency.exponentialRampToValueAtTime(base * 1.4, t + i * 0.12 + 0.08);
    }
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.04, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + 0.45);
  }

  play(id: SoundId) {
    this.stop(false);
    const ctx = this.context();
    const master = ctx.createGain();
    master.gain.setValueAtTime(0, ctx.currentTime);
    master.gain.linearRampToValueAtTime(1, ctx.currentTime + 1.5); // gentle fade-in
    master.connect(ctx.destination);
    this.master = master;

    if (id === 'rain') {
      const src = this.noise(ctx, 'white');
      const level = ctx.createGain();
      level.gain.value = 0.18;
      src.connect(this.filter(ctx, 'highpass', 400)).connect(this.filter(ctx, 'lowpass', 1800)).connect(level).connect(master);
      src.start();
      this.nodes.push(src, level);
    } else if (id === 'ocean') {
      const src = this.noise(ctx, 'brown');
      const level = ctx.createGain();
      level.gain.value = 0.35;
      src.connect(this.filter(ctx, 'lowpass', 700)).connect(level).connect(master);
      this.lfo(ctx, level.gain, 0.09, 0.3); // a wave about every 11 seconds
      src.start();
      this.nodes.push(src, level);
    } else if (id === 'stream') {
      const src = this.noise(ctx, 'white');
      const level = ctx.createGain();
      level.gain.value = 0.1;
      src.connect(this.filter(ctx, 'bandpass', 2400, 0.6)).connect(level).connect(master);
      this.lfo(ctx, level.gain, 0.7, 0.03);
      src.start();
      this.nodes.push(src, level);
    } else {
      const src = this.noise(ctx, 'brown');
      const level = ctx.createGain();
      level.gain.value = 0.15;
      src.connect(this.filter(ctx, 'lowpass', 500)).connect(level).connect(master);
      src.start();
      this.nodes.push(src, level);
      const schedule = () => {
        this.birdChirp(ctx, master);
        this.timers.push(window.setTimeout(schedule, 3000 + Math.random() * 6000));
      };
      this.timers.push(window.setTimeout(schedule, 1500));
    }
    this.playing = id;
    this.emit();
  }

  stop(notify = true) {
    this.timers.forEach((t) => clearTimeout(t));
    this.timers = [];
    const ctx = this.ctx;
    const master = this.master;
    const nodes = this.nodes;
    this.nodes = [];
    this.master = null;
    if (ctx && master) {
      // Fade out, then release the nodes.
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setValueAtTime(master.gain.value, ctx.currentTime);
      master.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.8);
      window.setTimeout(() => {
        nodes.forEach((n) => {
          try { (n as AudioScheduledSourceNode).stop?.(); } catch { /* already stopped */ }
          n.disconnect();
        });
        master.disconnect();
      }, 900);
    }
    this.playing = null;
    if (notify) {
      this.clearSleepTimer();
      this.emit();
    }
  }

  toggle(id: SoundId) {
    if (this.playing === id) this.stop();
    else this.play(id);
  }

  /** Stops the sound after `minutes`; 0 cancels the timer. */
  setSleepTimer(minutes: number) {
    this.clearSleepTimer();
    if (minutes > 0) {
      this.sleepEndsAt = Date.now() + minutes * 60_000;
      this.sleepTimer = window.setTimeout(() => this.stop(), minutes * 60_000);
    }
    this.emit();
  }

  private clearSleepTimer() {
    if (this.sleepTimer) clearTimeout(this.sleepTimer);
    this.sleepTimer = null;
    this.sleepEndsAt = null;
  }
}

export const ambient = new AmbientPlayer();
