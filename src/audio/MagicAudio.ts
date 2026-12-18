export class MagicAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private padOscs: OscillatorNode[] = [];
  private enabled = false;
  private chimeTimer: number | null = null;

  // D-minor / F-major ethereal pentatonic crystal frequencies
  private readonly notes = [587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];

  public get isEnabled(): boolean {
    return this.enabled;
  }

  public toggle(): boolean {
    if (!this.enabled) {
      this.start();
    } else {
      this.stop();
    }
    return this.enabled;
  }

  private ensureContext(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.0;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private start(): void {
    this.ensureContext();
    if (!this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(0.18, now, 0.6);

    if (this.padOscs.length === 0) {
      const freqs = [146.83, 220.0, 293.66, 349.23];
      for (const f of freqs) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        const filter = this.ctx.createBiquadFilter();
        osc.type = 'sine';
        osc.frequency.value = f;
        filter.type = 'lowpass';
        filter.frequency.value = 520;
        g.gain.value = 0.08;
        osc.connect(filter);
        filter.connect(g);
        g.connect(this.masterGain);
        osc.start();
        this.padOscs.push(osc);
      }
    }

    this.enabled = true;
    this.scheduleRandomChime();
  }

  private stop(): void {
    this.enabled = false;
    if (this.chimeTimer !== null) {
      window.clearTimeout(this.chimeTimer);
      this.chimeTimer = null;
    }
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.0, now, 0.35);
    }
  }

  private scheduleRandomChime(): void {
    if (!this.enabled) return;
    const delay = 1900 + Math.random() * 2600;
    this.chimeTimer = window.setTimeout(() => {
      if (this.enabled) {
        const freq = this.notes[Math.floor(Math.random() * this.notes.length)];
        this.playChime(freq, 0.14, 2.2);
        this.scheduleRandomChime();
      }
    }, delay);
  }

  public playPulseChord(): void {
    if (!this.enabled) return;
    const chord = [587.33, 880.0, 1046.5, 1318.51];
    chord.forEach((f, idx) => {
      window.setTimeout(() => {
        if (this.enabled) this.playChime(f, 0.18, 2.6);
      }, idx * 75);
    });
  }

  public playGiftChime(): void {
    if (!this.enabled) return;
    const arp = [659.25, 880.0, 1174.66];
    arp.forEach((f, idx) => {
      window.setTimeout(() => {
        if (this.enabled) this.playChime(f, 0.16, 1.8);
      }, idx * 90);
    });
  }

  public setSuspended(suspended: boolean): void {
    if (!this.ctx || !this.enabled) return;
    if (suspended && this.ctx.state === 'running') {
      void this.ctx.suspend();
    } else if (!suspended && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private playChime(freq: number, peak: number, duration: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const oscHarm = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    oscHarm.type = 'triangle';
    oscHarm.frequency.setValueAtTime(freq * 2.0, now);

    const harmGain = this.ctx.createGain();
    harmGain.gain.setValueAtTime(0.18, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    oscHarm.connect(harmGain);
    harmGain.connect(gain);
    gain.connect(this.masterGain);

    osc.onended = () => {
      osc.disconnect();
      oscHarm.disconnect();
      harmGain.disconnect();
      gain.disconnect();
    };

    osc.start(now);
    oscHarm.start(now);
    osc.stop(now + duration + 0.05);
    oscHarm.stop(now + duration + 0.05);
  }
}
