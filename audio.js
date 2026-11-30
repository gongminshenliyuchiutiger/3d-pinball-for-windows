/**
 * Windows 經典立體彈珠台 - Web Audio API 復古音效合成引擎
 * 無需外部音檔，純程式碼合成經典機械與太空電子音效
 */
class PinballAudio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }

  /** 初始化或喚醒 AudioContext（需在使用者互動後觸發） */
  ensureContext() {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /** 切換靜音狀態 */
  toggle() {
    this.enabled = !this.enabled;
    return this.enabled;
  }

  /** 通用單音合成 */
  tone(freqStart, freqEnd, duration, type = "triangle", volume = 0.16, delay = 0) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  /** 擋板機械彈起音效 */
  playFlipper() {
    this.tone(180, 75, 0.065, "square", 0.12);
    this.tone(420, 220, 0.04, "triangle", 0.09);
  }

  /** 反彈蘑菇撞擊音效 */
  playBumper(level = 0) {
    const base = 360 + Math.min(level, 6) * 55;
    this.tone(base, base * 1.7, 0.09, "sawtooth", 0.13);
    this.tone(base * 0.5, 110, 0.12, "sine", 0.18);
  }

  /** 三角彈跳墊音效 */
  playSlingshot() {
    this.tone(260, 540, 0.08, "square", 0.12);
    this.tone(140, 80, 0.09, "triangle", 0.15);
  }

  /** 目標靶擊中音效 */
  playTarget() {
    this.tone(620, 960, 0.09, "triangle", 0.14);
  }

  /** 滾過通道 A/B/C 音效 */
  playRollover(index = 0) {
    const notes = [523.25, 659.25, 783.99];
    const f = notes[index % notes.length];
    this.tone(f, f * 1.15, 0.12, "sine", 0.14);
  }

  /** 發射彈珠彈簧噴射音效 */
  playLaunch(power = 1) {
    const peak = 260 + power * 420;
    this.tone(110, peak, 0.24, "sawtooth", 0.15);
    this.tone(peak * 0.8, peak * 1.5, 0.18, "triangle", 0.1, 0.05);
  }

  /** 蟲洞傳送太空掃頻音 */
  playWormhole() {
    this.tone(880, 220, 0.25, "sine", 0.15);
    this.tone(240, 1040, 0.28, "triangle", 0.14, 0.22);
  }

  /** 獎勵 / 升級和弦 */
  playBonus() {
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((f, idx) => {
      this.tone(f, f, 0.22, "triangle", 0.12, idx * 0.055);
    });
  }

  /** 機台輕推悶響 */
  playNudge() {
    this.tone(95, 42, 0.11, "sine", 0.22);
  }

  /** TILT 鎖定警報 */
  playTilt() {
    this.tone(220, 180, 0.18, "sawtooth", 0.16, 0);
    this.tone(175, 130, 0.24, "sawtooth", 0.16, 0.18);
  }

  /** 掉球音效 */
  playDrain() {
    this.tone(340, 95, 0.38, "sawtooth", 0.14);
    this.tone(200, 65, 0.42, "triangle", 0.14, 0.08);
  }

  /** 經典太空啟動音效 */
  playStart() {
    const seq = [261.63, 329.63, 392.0, 523.25, 659.25];
    seq.forEach((f, idx) => {
      this.tone(f, f * 1.02, 0.18, "triangle", 0.13, idx * 0.06);
    });
  }
}

window.PinballAudio = PinballAudio;
