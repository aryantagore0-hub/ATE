/* ============================================================
   ATE — Attack To Enemy  |  audio.js
   सारी आवाज़ें Web Audio API से बनती हैं — कोई बाहरी फाइल नहीं।
   ============================================================ */
(function () {
  'use strict';
  const ATE = window.ATE;

  class AudioSys {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.noiseBuf = null;
      this.alarmNodes = null;
      this.ambientNodes = null;
      this.heliNodes = null;
    }

    init() {
      if (this.ctx) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
      } catch (e) {
        this.ctx = null;
        return;
      }
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.6;
      this.master.connect(this.ctx.destination);

      // 2 सेकंड का सफेद शोर (noise buffer)
      const len = Math.floor(this.ctx.sampleRate * 2);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
    }

    resume() {
      if (!this.ctx) this.init();
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    }

    _noise(dur, gain, type, f0, f1, q, attack) {
      if (!this.ctx || !this.noiseBuf) return;
      const t = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      src.playbackRate.value = 0.9 + Math.random() * 0.25;

      const filt = this.ctx.createBiquadFilter();
      filt.type = type || 'lowpass';
      filt.frequency.setValueAtTime(Math.max(20, f0), t);
      if (f1) filt.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      filt.Q.value = q || 0.8;

      const g = this.ctx.createGain();
      const a = Math.max(0.001, attack || 0.003);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + a);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      src.connect(filt);
      filt.connect(g);
      g.connect(this.master);
      src.start(t);
      src.stop(t + dur + 0.05);
    }

    _tone(type, f0, f1, dur, gain, delay, attack) {
      if (!this.ctx) return;
      const t = this.ctx.currentTime + (delay || 0);
      const osc = this.ctx.createOscillator();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(Math.max(20, f0), t);
      if (f1) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);

      const g = this.ctx.createGain();
      const a = Math.max(0.001, attack || 0.004);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + a);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      osc.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + dur + 0.05);
    }

    uiClick() {
      this._tone('square', 520, 760, 0.06, 0.07);
    }

    gunRifle() {
      this._noise(0.22, 0.55, 'lowpass', 2600, 260, 0.7, 0.002);
      this._tone('sine', 150, 42, 0.15, 0.5, 0, 0.002);
      this._noise(0.05, 0.16, 'highpass', 3200, 2200, 0.5, 0.001);
    }

    gunPistol() {
      this._noise(0.1, 0.3, 'bandpass', 1900, 700, 1.2, 0.002);
      this._tone('sine', 190, 70, 0.09, 0.26, 0, 0.002);
    }

    enemyGun(vol) {
      const v = vol == null ? 1 : Math.max(0.15, Math.min(1, vol));
      this._noise(0.2, 0.34 * v, 'lowpass', 1700, 240, 0.7, 0.003);
      this._tone('square', 210, 55, 0.11, 0.12 * v, 0, 0.003);
    }

    knife() {
      this._noise(0.16, 0.17, 'bandpass', 700, 2800, 1.4, 0.04);
    }

    dryFire() {
      this._tone('square', 820, 260, 0.045, 0.08);
      this._noise(0.03, 0.06, 'highpass', 2500, 0, 0.5, 0.001);
    }

    reload() {
      this._tone('square', 420, 300, 0.05, 0.08);
      this._noise(0.06, 0.08, 'bandpass', 1800, 900, 1.5, 0.002);
      this._tone('square', 300, 460, 0.05, 0.08, 0.45);
      this._noise(0.05, 0.08, 'bandpass', 1300, 2200, 1.5, 0.002);
    }

    reloadDone() {
      this._tone('square', 500, 760, 0.05, 0.09);
    }

    hit() {
      this._tone('square', 1150, 900, 0.045, 0.11);
    }

    kill() {
      this._tone('triangle', 640, 980, 0.09, 0.13);
      this._tone('triangle', 980, 1320, 0.1, 0.12, 0.08);
    }

    hurt() {
      this._tone('sawtooth', 190, 75, 0.2, 0.2);
      this._noise(0.12, 0.14, 'lowpass', 500, 180, 0.6, 0.004);
    }

    pickup() {
      this._tone('sine', 620, 960, 0.12, 0.15);
      this._tone('sine', 960, 1320, 0.11, 0.13, 0.09);
    }

    c4Beep() {
      this._tone('square', 980, 980, 0.06, 0.09);
    }

    step(vol) {
      const v = 0.1 * (vol == null ? 1 : vol);
      this._noise(0.075, v, 'lowpass', 380, 140, 0.8, 0.004);
    }

    gate() {
      this._noise(1.05, 0.24, 'lowpass', 260, 90, 1.2, 0.06);
      this._tone('sawtooth', 68, 42, 1.05, 0.14, 0, 0.06);
    }

    explosion() {
      // तगड़ा धमाका: गहरा थंप + लंबा शोर + रिसाव
      this._tone('sine', 95, 24, 2.4, 0.95, 0, 0.005);
      this._tone('triangle', 60, 20, 3.0, 0.55, 0.02, 0.01);
      this._noise(3.4, 1.0, 'lowpass', 1400, 45, 0.8, 0.006);
      this._noise(0.5, 0.5, 'lowpass', 4200, 500, 0.5, 0.002);
      this._noise(2.2, 0.35, 'bandpass', 420, 140, 0.9, 0.25);
    }

    /* चेन धमाके — मुख्य धमाके से थोड़ा अलग, छोटा */
    explosionSecondary() {
      this._tone('sine', 82, 22, 1.9, 0.72, 0, 0.006);
      this._tone('triangle', 54, 19, 2.4, 0.4, 0.02, 0.01);
      this._noise(2.8, 0.75, 'lowpass', 1100, 40, 0.8, 0.008);
      this._noise(0.45, 0.34, 'lowpass', 3600, 420, 0.5, 0.002);
      this._noise(1.7, 0.26, 'bandpass', 380, 120, 0.9, 0.22);
    }

    /* हेलीकॉप्टर की रोटर-आवाज़ (लूप) */
    heliStart() {
      if (!this.ctx || !this.noiseBuf || this.heliNodes) return;
      const t = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      src.playbackRate.value = 0.82;

      const filt = this.ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = 430;
      filt.Q.value = 0.8;

      // रोटर की धड़कन — gain को 17Hz पर ऊपर-नीचे करने वाला LFO
      const chop = this.ctx.createGain();
      chop.gain.value = 0.085;
      const lfo = this.ctx.createOscillator();
      lfo.type = 'sawtooth';
      lfo.frequency.value = 16.5;
      const lfoGain = this.ctx.createGain();
      lfoGain.gain.value = 0.075;
      lfo.connect(lfoGain);
      lfoGain.connect(chop.gain);

      // टर्बाइन की पतली सी आवाज़
      const whine = this.ctx.createOscillator();
      whine.type = 'sawtooth';
      whine.frequency.value = 330;
      const whineFilt = this.ctx.createBiquadFilter();
      whineFilt.type = 'bandpass';
      whineFilt.frequency.value = 880;
      whineFilt.Q.value = 2.4;
      const whineGain = this.ctx.createGain();
      whineGain.gain.value = 0.022;

      const master = this.ctx.createGain();
      master.gain.setValueAtTime(0.0001, t);
      master.gain.exponentialRampToValueAtTime(0.32, t + 0.9);

      src.connect(filt);
      filt.connect(chop);
      chop.connect(master);
      whine.connect(whineFilt);
      whineFilt.connect(whineGain);
      whineGain.connect(master);
      master.connect(this.master);

      src.start(t);
      lfo.start(t);
      whine.start(t);
      this.heliNodes = { src: src, lfo: lfo, whine: whine, master: master };
    }

    heliStop() {
      if (!this.heliNodes || !this.ctx) return;
      const n = this.heliNodes;
      this.heliNodes = null;
      const t = this.ctx.currentTime;
      try {
        n.master.gain.cancelScheduledValues(t);
        n.master.gain.setValueAtTime(Math.max(0.0001, n.master.gain.value), t);
        n.master.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
        n.src.stop(t + 0.65);
        n.lfo.stop(t + 0.65);
        n.whine.stop(t + 0.65);
      } catch (e) { /* ignore */ }
    }

    alarmStart() {
      if (!this.ctx || this.alarmNodes) return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 640;

      const lfo = this.ctx.createOscillator();
      lfo.type = 'square';
      lfo.frequency.value = 1.7;
      const lfoGain = this.ctx.createGain();
      lfoGain.gain.value = 170;
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);

      const filt = this.ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = 1300;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.075, t + 0.15);

      osc.connect(filt);
      filt.connect(g);
      g.connect(this.master);
      osc.start(t);
      lfo.start(t);
      this.alarmNodes = { osc: osc, lfo: lfo, gain: g };
    }

    alarmStop() {
      if (!this.alarmNodes || !this.ctx) return;
      const n = this.alarmNodes;
      this.alarmNodes = null;
      const t = this.ctx.currentTime;
      try {
        n.gain.gain.cancelScheduledValues(t);
        n.gain.gain.setValueAtTime(Math.max(0.0001, n.gain.gain.value), t);
        n.gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
        n.osc.stop(t + 0.3);
        n.lfo.stop(t + 0.3);
      } catch (e) { /* ignore */ }
    }

    /* ---------- जीप का इंजन (लूप) ---------- */
    jeepStart() {
      if (!this.ctx || !this.noiseBuf || this.jeepNodes) return;
      const t = this.ctx.currentTime;
      const o1 = this.ctx.createOscillator();
      o1.type = 'sawtooth'; o1.frequency.value = 38;
      const o2 = this.ctx.createOscillator();
      o2.type = 'square'; o2.frequency.value = 19;

      const filt = this.ctx.createBiquadFilter();
      filt.type = 'lowpass'; filt.frequency.value = 200; filt.Q.value = 1.1;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.05, t + 0.3);

      // टायरों की धीमी घरघराहट
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf; src.loop = true; src.playbackRate.value = 0.5;
      const nf = this.ctx.createBiquadFilter();
      nf.type = 'lowpass'; nf.frequency.value = 110;
      const ng = this.ctx.createGain();
      ng.gain.value = 0.04;

      o1.connect(filt); o2.connect(filt); filt.connect(g); g.connect(this.master);
      src.connect(nf); nf.connect(ng); ng.connect(this.master);
      o1.start(t); o2.start(t); src.start(t);
      this.jeepNodes = { o1: o1, o2: o2, filt: filt, g: g, src: src, ng: ng };
    }

    jeepSet(level) {
      if (!this.jeepNodes || !this.ctx) return;
      const n = this.jeepNodes;
      const l = Math.max(0, Math.min(1, level));
      try {
        const t = this.ctx.currentTime;
        n.o1.frequency.setTargetAtTime(36 + l * 44, t, 0.08);
        n.o2.frequency.setTargetAtTime(18 + l * 22, t, 0.08);
        n.filt.frequency.setTargetAtTime(170 + l * 400, t, 0.08);
        n.g.gain.setTargetAtTime(0.026 + l * 0.055, t, 0.08);
        n.ng.gain.setTargetAtTime(0.018 + l * 0.07, t, 0.08);
      } catch (e) { /* ignore */ }
    }

    jeepStop() {
      if (!this.jeepNodes || !this.ctx) return;
      const n = this.jeepNodes;
      this.jeepNodes = null;
      const t = this.ctx.currentTime;
      try {
        n.g.gain.cancelScheduledValues(t);
        n.g.gain.setValueAtTime(Math.max(0.0001, n.g.gain.value), t);
        n.g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
        n.ng.gain.setTargetAtTime(0.0001, t, 0.1);
        n.o1.stop(t + 0.45);
        n.o2.stop(t + 0.45);
        n.src.stop(t + 0.45);
      } catch (e) { /* ignore */ }
    }

    startAmbient() {
      if (!this.ctx || !this.noiseBuf || this.ambientNodes) return;
      const t = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;

      const filt = this.ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = 240;
      filt.Q.value = 0.6;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.075, t + 2.0);

      // हवा की आवाज़ में हल्का उतार-चढ़ाव
      const lfo = this.ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.13;
      const lfoGain = this.ctx.createGain();
      lfoGain.gain.value = 90;
      lfo.connect(lfoGain);
      lfoGain.connect(filt.frequency);

      src.connect(filt);
      filt.connect(g);
      g.connect(this.master);
      src.start(t);
      lfo.start(t);
      this.ambientNodes = { src: src, lfo: lfo, gain: g };
    }

    stopAmbient() {
      if (!this.ambientNodes || !this.ctx) return;
      const n = this.ambientNodes;
      this.ambientNodes = null;
      const t = this.ctx.currentTime;
      try {
        n.gain.gain.cancelScheduledValues(t);
        n.gain.gain.setValueAtTime(Math.max(0.0001, n.gain.gain.value), t);
        n.gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
        n.src.stop(t + 0.7);
        n.lfo.stop(t + 0.7);
      } catch (e) { /* ignore */ }
    }
  }

  ATE.AudioSys = AudioSys;
})();
