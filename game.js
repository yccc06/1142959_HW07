/* ==========================================================================
   1142959_HW07 - Othello 黑白棋大師對戰
   核心邏輯、內嵌 Blob Web Worker AI、Web Audio 音效/BGM、3D 動畫與粒子系統
   ========================================================================== */

(function () {
  "use strict";

  // --------------------------------------------------------------------------
  // 常數定義
  // --------------------------------------------------------------------------
  const EMPTY = 0;
  const BLACK = 1;  // 玩家（先手）
  const WHITE = -1; // 電腦 AI（後手）

  const COL_LABELS = ["A", "B", "C", "D", "E", "F", "G", "H"];
  const DIRECTIONS = [
    [-1, -1], [-1, 0], [-1, 1],
    [0, -1],           [0, 1],
    [1, -1],  [1, 0],  [1, 1]
  ];
  const FLIP_STEP_DELAY_MS = 55; // 骨牌波浪翻棋每格遞增延遲

  // --------------------------------------------------------------------------
  // DOM 元素參照（與 index.html 100% 對應）
  // --------------------------------------------------------------------------
  const dom = {
    body: document.body,
    difficultySelect: document.getElementById("difficulty-select"),
    themeSwitcher: document.getElementById("theme-switcher"),
    btnBgm: document.getElementById("btn-bgm"),
    btnSfx: document.getElementById("btn-sfx"),
    volumeSlider: document.getElementById("volume-slider"),
    volumeValue: document.getElementById("volume-value"),

    turnBanner: document.getElementById("turn-banner"),
    turnDisc: document.getElementById("turn-disc"),
    turnText: document.getElementById("turn-text"),
    cardBlack: document.getElementById("card-black"),
    scoreBlack: document.getElementById("score-black"),
    cardWhite: document.getElementById("card-white"),
    scoreWhite: document.getElementById("score-white"),
    tugBlackPct: document.getElementById("tug-black-pct"),
    tugWhitePct: document.getElementById("tug-white-pct"),
    tugBlack: document.getElementById("tug-black"),
    tugWhite: document.getElementById("tug-white"),

    aiThinkingBadge: document.getElementById("ai-thinking-badge"),
    aiStatusText: document.getElementById("ai-status-text"),
    aiDepth: document.getElementById("ai-depth"),
    aiNodes: document.getElementById("ai-nodes"),
    aiEval: document.getElementById("ai-eval"),
    aiTime: document.getElementById("ai-time"),
    winrateBlackLabel: document.getElementById("winrate-black-label"),
    winrateWhiteLabel: document.getElementById("winrate-white-label"),
    winrateBlackFill: document.getElementById("winrate-black-fill"),
    winrateWhiteFill: document.getElementById("winrate-white-fill"),
    aiModeNote: document.getElementById("ai-mode-note"),

    boardContainer: document.getElementById("board-container"),
    board: document.getElementById("board"),
    fxCanvas: document.getElementById("fx-canvas"),
    toastBanner: document.getElementById("toast-banner"),
    toastIcon: document.getElementById("toast-icon"),
    toastMessage: document.getElementById("toast-message"),

    btnUndo: document.getElementById("btn-undo"),
    btnHint: document.getElementById("btn-hint"),
    btnRestart: document.getElementById("btn-restart"),
    legalCount: document.getElementById("legal-count"),
    emptyCount: document.getElementById("empty-count"),
    moveCount: document.getElementById("move-count"),
    historyScroll: document.getElementById("history-scroll"),
    moveHistory: document.getElementById("move-history"),
    historyEmpty: document.getElementById("history-empty"),

    startOverlay: document.getElementById("start-overlay"),
    btnStartGame: document.getElementById("btn-start-game"),
    gameoverModal: document.getElementById("gameover-modal"),
    resultIcon: document.getElementById("result-icon"),
    resultTitle: document.getElementById("result-title"),
    resultComment: document.getElementById("result-comment"),
    finalBlack: document.getElementById("final-black"),
    finalWhite: document.getElementById("final-white"),
    finalMoves: document.getElementById("final-moves"),
    finalDifficulty: document.getElementById("final-difficulty"),
    btnPlayAgain: document.getElementById("btn-play-again"),
    btnViewBoard: document.getElementById("btn-view-board")
  };

  // ==========================================================================
  // 模組一：Web Audio API 程式合成音訊引擎（無外部音檔依賴）
  // ==========================================================================
  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.bgmGain = null;
      this.sfxGain = null;

      this.isInitialized = false;
      this.bgmEnabled = true;
      this.sfxEnabled = true;
      this.masterVolume = 0.65;

      this.bgmTimer = null;
      this.bgmStep = 0;

      /*
       * 【日後若想替換為本地 .mp3 音檔的修改位置】
       * 1. 在專案目錄新增 audio/ 資料夾並放入 place.mp3、flip.mp3、pass.mp3、win.mp3、lose.mp3、bgm.mp3。
       * 2. 於此處宣告：
       *    this.customBgm = new Audio("audio/bgm.mp3");
       *    this.customBgm.loop = true;
       *    this.customSfx = { place: new Audio("audio/place.mp3"), ... };
       * 3. 將下方 startBgm() / stopBgm() 改為控制 this.customBgm.play() / pause()，
       *    並在 playPlace() / playFlipTone() / playPass() / playVictory() / playDefeat()
       *    改為播放對應的 Audio 物件即可。
       */
    }

    init() {
      if (this.isInitialized) {
        if (this.ctx && this.ctx.state === "suspended") {
          this.ctx.resume();
        }
        return;
      }

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.bgmGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();

      this.masterGain.gain.setValueAtTime(this.masterVolume, this.ctx.currentTime);
      this.bgmGain.gain.setValueAtTime(this.bgmEnabled ? 0.32 : 0, this.ctx.currentTime);
      this.sfxGain.gain.setValueAtTime(this.sfxEnabled ? 0.9 : 0, this.ctx.currentTime);

      this.bgmGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.isInitialized = true;

      if (this.bgmEnabled) {
        this.startBgm();
      }
    }

    ensureActive() {
      if (!this.isInitialized) {
        this.init();
      } else if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume();
      }
    }

    setMasterVolume(vol) {
      this.masterVolume = Math.max(0, Math.min(1, vol));
      if (this.ctx && this.masterGain) {
        this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
        this.masterGain.gain.linearRampToValueAtTime(this.masterVolume, this.ctx.currentTime + 0.05);
      }
    }

    toggleBgm() {
      this.ensureActive();
      this.bgmEnabled = !this.bgmEnabled;
      if (this.ctx && this.bgmGain) {
        const now = this.ctx.currentTime;
        this.bgmGain.gain.cancelScheduledValues(now);
        this.bgmGain.gain.linearRampToValueAtTime(this.bgmEnabled ? 0.32 : 0.0001, now + 0.18);
      }
      if (this.bgmEnabled) {
        this.startBgm();
      } else {
        this.stopBgm();
      }
      return this.bgmEnabled;
    }

    toggleSfx() {
      this.ensureActive();
      this.sfxEnabled = !this.sfxEnabled;
      if (this.ctx && this.sfxGain) {
        const now = this.ctx.currentTime;
        this.sfxGain.gain.cancelScheduledValues(now);
        this.sfxGain.gain.linearRampToValueAtTime(this.sfxEnabled ? 0.9 : 0.0001, now + 0.05);
      }
      return this.sfxEnabled;
    }

    // 溫潤的木頭／棋子落子敲擊聲
    playPlace() {
      if (!this.sfxEnabled || !this.ctx) return;
      const now = this.ctx.currentTime;

      // 主木質共鳴體
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(92, now + 0.075);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.58, now + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);

      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.1);

      // 短促木紋敲擊高頻瞬態
      const bufferSize = Math.floor(this.ctx.sampleRate * 0.025);
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.28));
      }

      const noise = this.ctx.createBufferSource();
      noise.buffer = noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(1450, now);
      filter.Q.setValueAtTime(1.8, now);

      const noiseGain = this.ctx.createGain();
      noiseGain.gain.setValueAtTime(0.32, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.025);

      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(this.sfxGain);
      noise.start(now);
    }

    // 翻棋連鎖漸進音階（與 3D 波浪翻棋節奏同步）
    playFlipChain(delaysMs) {
      if (!this.sfxEnabled || !this.ctx || !delaysMs.length) return;
      // 明亮大調五聲音階（Do-Re-Mi-Sol-La 向上延伸）
      const scaleHz = [
        523.25, 587.33, 659.25, 783.99, 880.0,
        1046.5, 1174.66, 1318.51, 1567.98, 1760.0
      ];
      const sortedDelays = [...delaysMs].sort((a, b) => a - b);
      const baseTime = this.ctx.currentTime;

      sortedDelays.forEach((delayMs, idx) => {
        // 若多顆同距離，加上微幅錯開 22ms 營造清脆琶音質感
        const triggerTime = baseTime + (delayMs + idx * 18) / 1000 + 0.04;
        const freq = scaleHz[Math.min(idx, scaleHz.length - 1)];

        const osc = this.ctx.createOscillator();
        const overtone = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, triggerTime);

        overtone.type = "triangle";
        overtone.frequency.setValueAtTime(freq * 2, triggerTime);

        const overtoneGain = this.ctx.createGain();
        overtoneGain.gain.setValueAtTime(0.14, triggerTime);

        gain.gain.setValueAtTime(0.0001, triggerTime);
        gain.gain.linearRampToValueAtTime(0.22, triggerTime + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0008, triggerTime + 0.19);

        osc.connect(gain);
        overtone.connect(overtoneGain);
        overtoneGain.connect(gain);
        gain.connect(this.sfxGain);

        osc.start(triggerTime);
        overtone.start(triggerTime);
        osc.stop(triggerTime + 0.21);
        overtone.stop(triggerTime + 0.21);
      });
    }

    // 提示音（清亮雙音）
    playHint() {
      if (!this.sfxEnabled || !this.ctx) return;
      const now = this.ctx.currentTime;
      [880, 1318.51].forEach((freq, i) => {
        const t = now + i * 0.08;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(0.18, t + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.32);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(t);
        osc.stop(t + 0.35);
      });
    }

    // 介面按鈕輕點音
    playClick() {
      if (!this.sfxEnabled || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.exponentialRampToValueAtTime(990, now + 0.05);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.12, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.09);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.1);
    }

    // 無子可下（Pass）提示音
    playPass() {
      if (!this.sfxEnabled || !this.ctx) return;
      const now = this.ctx.currentTime;
      const notes = [440, 349.23];

      notes.forEach((freq, i) => {
        const t = now + i * 0.13;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, t);

        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.24, t + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);

        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(t);
        osc.stop(t + 0.26);
      });
    }

    // 勝利歡快和弦
    playVictory() {
      if (!this.sfxEnabled || !this.ctx) return;
      const now = this.ctx.currentTime;
      const chord = [523.25, 659.25, 783.99, 1046.5, 1318.51];

      chord.forEach((freq, i) => {
        const t = now + i * 0.09;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, t);

        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.24, t + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.85);

        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(t);
        osc.stop(t + 0.9);
      });
    }

    // 落敗低沉和弦
    playDefeat() {
      if (!this.sfxEnabled || !this.ctx) return;
      const now = this.ctx.currentTime;
      const notes = [329.63, 293.66, 261.63, 220.0];

      notes.forEach((freq, i) => {
        const t = now + i * 0.16;
        const osc = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();

        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(freq, t);

        filter.type = "lowpass";
        filter.frequency.setValueAtTime(850, t);

        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.16, t + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.65);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(t);
        osc.stop(t + 0.7);
      });
    }

    // 平手柔和和弦
    playDraw() {
      if (!this.sfxEnabled || !this.ctx) return;
      const now = this.ctx.currentTime;
      const notes = [392.0, 493.88, 587.33];

      notes.forEach((freq, i) => {
        const t = now + i * 0.11;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, t);

        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.22, t + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.6);

        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(t);
        osc.stop(t + 0.65);
      });
    }

    // 舒緩質感氛圍背景音樂（電鋼琴和弦進行 + 輕柔五聲旋律）
    startBgm() {
      if (!this.ctx || !this.bgmEnabled || this.bgmTimer) return;

      // 四組溫潤九和弦進行（Fmaj9 -> Em7 -> Dm9 -> Cmaj9）
      const progressions = [
        { bass: 174.61, chord: [261.63, 329.63, 392.0], melody: [523.25, 659.25, 587.33, 523.25] },
        { bass: 164.81, chord: [246.94, 293.66, 392.0], melody: [493.88, 587.33, 523.25, 440.0] },
        { bass: 146.83, chord: [220.0, 261.63, 329.63], melody: [440.0, 523.25, 587.33, 659.25] },
        { bass: 130.81, chord: [196.0, 246.94, 293.66], melody: [523.25, 440.0, 392.0, 523.25] }
      ];

      const playStep = () => {
        if (!this.ctx || !this.bgmEnabled || this.ctx.state !== "running") return;

        const now = this.ctx.currentTime + 0.04;
        const barIndex = Math.floor(this.bgmStep / 4) % progressions.length;
        const beatInBar = this.bgmStep % 4;
        const prog = progressions[barIndex];

        // 每小節第 1 拍鋪墊柔和電鋼琴和弦
        if (beatInBar === 0) {
          this.triggerWarmPadNote(prog.bass, now, 2.75, 0.16);
          prog.chord.forEach((freq, idx) => {
            this.triggerWarmPadNote(freq, now + idx * 0.04, 2.65, 0.1);
          });
        }

        // 每拍輕點五聲旋律音（柔和鐘琴音色）
        const melFreq = prog.melody[beatInBar];
        if (melFreq && (beatInBar !== 3 || barIndex % 2 === 1)) {
          this.triggerEpianoNote(melFreq, now, 0.95, 0.11);
        }

        this.bgmStep = (this.bgmStep + 1) % 16;
      };

      playStep();
      this.bgmTimer = window.setInterval(playStep, 720);
    }

    triggerWarmPadNote(freq, startTime, duration, peakGain) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, startTime);

      filter.type = "lowpass";
      filter.frequency.setValueAtTime(680, startTime);

      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.35);
      gain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.bgmGain);

      osc.start(startTime);
      osc.stop(startTime + duration + 0.05);
    }

    triggerEpianoNote(freq, startTime, duration, peakGain) {
      const osc = this.ctx.createOscillator();
      const harmonic = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      const harmGain = this.ctx.createGain();

      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, startTime);

      harmonic.type = "triangle";
      harmonic.frequency.setValueAtTime(freq * 2, startTime);
      harmGain.gain.setValueAtTime(0.12, startTime);

      filter.type = "lowpass";
      filter.frequency.setValueAtTime(1400, startTime);

      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

      osc.connect(filter);
      harmonic.connect(harmGain);
      harmGain.connect(filter);
      filter.connect(gain);
      gain.connect(this.bgmGain);

      osc.start(startTime);
      harmonic.start(startTime);
      osc.stop(startTime + duration + 0.05);
      harmonic.stop(startTime + duration + 0.05);
    }

    stopBgm() {
      if (this.bgmTimer) {
        window.clearInterval(this.bgmTimer);
        this.bgmTimer = null;
      }
    }
  }

  // ==========================================================================
  // 模組二：高連擊星光／金光粒子特效系統（覆蓋層 Canvas）
  // ==========================================================================
  class ParticleFX {
    constructor(canvas, container) {
      this.canvas = canvas;
      this.container = container;
      this.ctx = canvas.getContext("2d");
      this.particles = [];
      this.rafId = null;

      this.resize();
      window.addEventListener("resize", () => this.resize());
      if (typeof ResizeObserver !== "undefined") {
        const ro = new ResizeObserver(() => this.resize());
        ro.observe(this.container);
      }
    }

    resize() {
      const rect = this.container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.width = rect.width;
      this.height = rect.height;
      this.canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      this.canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    getThemePalette() {
      const theme = dom.body.getAttribute("data-theme") || "classic";
      if (theme === "babyblue") {
        return ["#4c9be8", "#8bd0ff", "#ffffff", "#ffe28a"];
      }
      if (theme === "japanese") {
        return ["#d9534f", "#f5cf7f", "#fff6e3", "#e69a5a"];
      }
      if (theme === "cyber") {
        return ["#00f0ff", "#ff3b9a", "#ffe66d", "#ffffff"];
      }
      return ["#ffd66b", "#ffae42", "#fff5cc", "#8be8b5"];
    }

    burstOnCells(cellIndices, isHighCombo) {
      if (!this.width || !this.height) this.resize();
      const cellW = this.width / 8;
      const cellH = this.height / 8;
      const palette = this.getThemePalette();
      const perCellCount = isHighCombo ? 14 : 8;

      cellIndices.forEach((idx, order) => {
        const row = Math.floor(idx / 8);
        const col = idx % 8;
        const cx = (col + 0.5) * cellW;
        const cy = (row + 0.5) * cellH;
        const delayFrames = Math.floor(order * 2);

        for (let i = 0; i < perCellCount; i++) {
          const angle = Math.random() * Math.PI * 2;
          const speed = 1.2 + Math.random() * (isHighCombo ? 3.8 : 2.6);
          this.particles.push({
            x: cx + (Math.random() - 0.5) * cellW * 0.25,
            y: cy + (Math.random() - 0.5) * cellH * 0.25,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - 0.7,
            size: 2.2 + Math.random() * 3.4,
            color: palette[Math.floor(Math.random() * palette.length)],
            alpha: 1,
            life: 0,
            maxLife: 34 + Math.floor(Math.random() * 24),
            delay: delayFrames,
            isStar: Math.random() > 0.45,
            rotation: Math.random() * Math.PI
          });
        }
      });

      if (!this.rafId) {
        this.loop();
      }
    }

    drawStar(x, y, radius, rotation, color, alpha) {
      const ctx = this.ctx;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rotation);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const outerAngle = (i * Math.PI) / 2;
        const innerAngle = outerAngle + Math.PI / 4;
        const ox = Math.cos(outerAngle) * radius * 1.45;
        const oy = Math.sin(outerAngle) * radius * 1.45;
        const ix = Math.cos(innerAngle) * radius * 0.42;
        const iy = Math.sin(innerAngle) * radius * 0.42;
        if (i === 0) ctx.moveTo(ox, oy);
        else ctx.lineTo(ox, oy);
        ctx.lineTo(ix, iy);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    loop() {
      const ctx = this.ctx;
      ctx.clearRect(0, 0, this.width, this.height);

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        if (p.delay > 0) {
          p.delay--;
          continue;
        }
        p.life++;
        if (p.life >= p.maxLife) {
          this.particles.splice(i, 1);
          continue;
        }

        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.96;
        p.vy = p.vy * 0.96 + 0.045;
        p.rotation += 0.08;
        p.alpha = 1 - p.life / p.maxLife;

        if (p.isStar) {
          this.drawStar(p.x, p.y, p.size, p.rotation, p.color, p.alpha);
        } else {
          ctx.save();
          ctx.globalAlpha = p.alpha;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 0.68, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      if (this.particles.length > 0) {
        this.rafId = window.requestAnimationFrame(() => this.loop());
      } else {
        this.rafId = null;
      }
    }
  }

  // ==========================================================================
  // 模組三：內嵌 Blob Web Worker 終極大師 AI 引擎
  //   - Minimax (Negamax) + Alpha-Beta 剪枝 + 迭代加深（Iterative Deepening）
  //   - Zobrist 置換表（Transposition Table）+ 動態著法排序（Move Ordering）
  //   - 動態角/X/C 權重 + 邊角穩定子（Stability）+ 行動力（Mobility）+ 外緣子（Frontier）
  //   - 殘局剩餘 <= 12 格自動切換完全求解（Endgame Exact Solver）
  // ==========================================================================
  const AI_WORKER_SOURCE = `
    "use strict";

    const EMPTY = 0;
    const BLACK = 1;
    const WHITE = -1;
    const INF = 10000000;

    const DIRS = [
      [-1, -1], [-1, 0], [-1, 1],
      [0, -1],           [0, 1],
      [1, -1],  [1, 0],  [1, 1]
    ];

    // 基礎靜態權重表（角落與關鍵格會在評估函數內依據佔領狀態動態改寫）
    const BASE_WEIGHTS = new Int16Array([
       140, -35,  22,  10,  10,  22, -35, 140,
       -35, -65,  -4,  -2,  -2,  -4, -65, -35,
        22,  -4,   9,   3,   3,   9,  -4,  22,
        10,  -2,   3,   2,   2,   3,  -2,  10,
        10,  -2,   3,   2,   2,   3,  -2,  10,
        22,  -4,   9,   3,   3,   9,  -4,  22,
       -35, -65,  -4,  -2,  -2,  -4, -65, -35,
       140, -35,  22,  10,  10,  22, -35, 140
    ]);

    // 著法排序優先分數表
    const ORDER_PRIORITY = new Int16Array([
      120,  10,  75,  65,  65,  75,  10, 120,
       10,   2,  45,  42,  42,  45,   2,  10,
       75,  45,  62,  52,  52,  62,  45,  75,
       65,  42,  52,  48,  48,  52,  42,  65,
       65,  42,  52,  48,  48,  52,  42,  65,
       75,  45,  62,  52,  52,  62,  45,  75,
       10,   2,  45,  42,  42,  45,   2,  10,
      120,  10,  75,  65,  65,  75,  10, 120
    ]);

    // 角落與對應 C-square / X-square 索引對照
    const CORNER_INFO = [
      { corner: 0,  x: 9,  c1: 1,  c2: 8  },
      { corner: 7,  x: 14, c1: 6,  c2: 15 },
      { corner: 56, x: 49, c1: 48, c2: 57 },
      { corner: 63, x: 54, c1: 55, c2: 62 }
    ];

    // 零垃圾回收預配置緩衝池（搜尋期間不額外配置物件）
    const MAX_PLY = 66;
    const boardPool = [];
    const movePool = [];
    const scorePool = [];
    for (let i = 0; i < MAX_PLY; i++) {
      boardPool.push(new Int8Array(64));
      movePool.push(new Int8Array(36));
      scorePool.push(new Int32Array(36));
    }

    // Zobrist 雜湊表與置換表（262,144 筆固定大小 TypedArray）
    const TT_SIZE = 1 << 18;
    const TT_MASK = TT_SIZE - 1;
    const TT_EXACT = 0;
    const TT_LOWER = 1;
    const TT_UPPER = 2;

    const ttKey1 = new Int32Array(TT_SIZE);
    const ttKey2 = new Int32Array(TT_SIZE);
    const ttScore = new Int32Array(TT_SIZE);
    const ttDepth = new Int8Array(TT_SIZE);
    const ttFlag = new Int8Array(TT_SIZE);
    const ttBestMove = new Int8Array(TT_SIZE);

    const zobristB1 = new Int32Array(64);
    const zobristB2 = new Int32Array(64);
    const zobristW1 = new Int32Array(64);
    const zobristW2 = new Int32Array(64);
    let zobristSide1 = 0;
    let zobristSide2 = 0;

    (function initZobrist() {
      let seed = 0x9e3779b9;
      function nextRand() {
        seed ^= seed << 13;
        seed ^= seed >>> 17;
        seed ^= seed << 5;
        return seed | 0;
      }
      for (let i = 0; i < 64; i++) {
        zobristB1[i] = nextRand();
        zobristB2[i] = nextRand();
        zobristW1[i] = nextRand();
        zobristW2[i] = nextRand();
      }
      zobristSide1 = nextRand();
      zobristSide2 = nextRand();
      ttDepth.fill(-1);
    })();

    function clearTT() {
      ttDepth.fill(-1);
      historyTable.fill(0);
    }

    function computeHash(board, color) {
      let h1 = 0;
      let h2 = 0;
      for (let i = 0; i < 64; i++) {
        const v = board[i];
        if (v === BLACK) {
          h1 ^= zobristB1[i];
          h2 ^= zobristB2[i];
        } else if (v === WHITE) {
          h1 ^= zobristW1[i];
          h2 ^= zobristW2[i];
        }
      }
      if (color === WHITE) {
        h1 ^= zobristSide1;
        h2 ^= zobristSide2;
      }
      return [h1, h2];
    }

    // 快速檢測單格是否為合法落子點
    function isLegalAt(board, idx, color) {
      if (board[idx] !== EMPTY) return false;
      const opp = -color;
      const r0 = idx >> 3;
      const c0 = idx & 7;

      for (let d = 0; d < 8; d++) {
        const dr = DIRS[d][0];
        const dc = DIRS[d][1];
        let r = r0 + dr;
        let c = c0 + dc;
        if (r < 0 || r >= 8 || c < 0 || c >= 8) continue;
        if (board[(r << 3) | c] !== opp) continue;

        r += dr;
        c += dc;
        while (r >= 0 && r < 8 && c >= 0 && c < 8) {
          const val = board[(r << 3) | c];
          if (val === color) return true;
          if (val === EMPTY) break;
          r += dr;
          c += dc;
        }
      }
      return false;
    }

    // 產生所有合法著法至目標陣列並回傳數量
    function generateMoves(board, color, outMoves) {
      let count = 0;
      for (let i = 0; i < 64; i++) {
        if (board[i] === EMPTY && isLegalAt(board, i, color)) {
          outMoves[count++] = i;
        }
      }
      return count;
    }

    // 快速計算某色合法步數（不寫入陣列）
    function countLegalMoves(board, color) {
      let count = 0;
      for (let i = 0; i < 64; i++) {
        if (board[i] === EMPTY && isLegalAt(board, i, color)) {
          count++;
        }
      }
      return count;
    }

    // 落子至目標棋盤並回傳翻轉數
    function applyMoveToBuffer(srcBoard, dstBoard, moveIdx, color) {
      dstBoard.set(srcBoard);
      dstBoard[moveIdx] = color;
      const opp = -color;
      const r0 = moveIdx >> 3;
      const c0 = moveIdx & 7;
      let totalFlips = 0;

      for (let d = 0; d < 8; d++) {
        const dr = DIRS[d][0];
        const dc = DIRS[d][1];
        let r = r0 + dr;
        let c = c0 + dc;
        let steps = 0;

        while (r >= 0 && r < 8 && c >= 0 && c < 8 && dstBoard[(r << 3) | c] === opp) {
          r += dr;
          c += dc;
          steps++;
        }

        if (steps > 0 && r >= 0 && r < 8 && c >= 0 && c < 8 && dstBoard[(r << 3) | c] === color) {
          let fr = r0 + dr;
          let fc = c0 + dc;
          for (let s = 0; s < steps; s++) {
            dstBoard[(fr << 3) | fc] = color;
            fr += dr;
            fc += dc;
          }
          totalFlips += steps;
        }
      }
      return totalFlips;
    }

    // 計算沿四角與四邊錨定的穩定子差（從 color 視角）
    const stableMask = new Uint8Array(64);
    function evaluateStability(board, color) {
      stableMask.fill(0);
      let myStable = 0;
      let oppStable = 0;

      // 四個角落向內擴散楔形穩定區
      const cornerScans = [
        { rStart: 0, rStep: 1, cStart: 0, cStep: 1 },
        { rStart: 0, rStep: 1, cStart: 7, cStep: -1 },
        { rStart: 7, rStep: -1, cStart: 0, cStep: 1 },
        { rStart: 7, rStep: -1, cStart: 7, cStep: -1 }
      ];

      for (let s = 0; s < 4; s++) {
        const sc = cornerScans[s];
        const cornerIdx = (sc.rStart << 3) | sc.cStart;
        const owner = board[cornerIdx];
        if (owner === EMPTY) continue;

        let maxCols = 8;
        for (let dr = 0; dr < 8 && maxCols > 0; dr++) {
          const r = sc.rStart + dr * sc.rStep;
          let run = 0;
          for (let dc = 0; dc < maxCols; dc++) {
            const c = sc.cStart + dc * sc.cStep;
            const idx = (r << 3) | c;
            if (board[idx] === owner) {
              if (stableMask[idx] === 0) {
                stableMask[idx] = 1;
                if (owner === color) myStable++;
                else oppStable++;
              }
              run++;
            } else {
              break;
            }
          }
          // 下一列穩定寬度不得大於前一列（角楔性質）
          if (run < maxCols) {
            maxCols = run;
          }
        }
      }

      // 額外檢查完全填滿的四條邊（整條邊無空格則邊上棋子皆不可沿該邊被翻）
      const edges = [
        [0, 1, 2, 3, 4, 5, 6, 7],
        [56, 57, 58, 59, 60, 61, 62, 63],
        [0, 8, 16, 24, 32, 40, 48, 56],
        [7, 15, 23, 31, 39, 47, 55, 63]
      ];
      for (let e = 0; e < 4; e++) {
        const line = edges[e];
        let full = true;
        for (let k = 0; k < 8; k++) {
          if (board[line[k]] === EMPTY) {
            full = false;
            break;
          }
        }
        if (full) {
          for (let k = 0; k < 8; k++) {
            const idx = line[k];
            if (stableMask[idx] === 0) {
              stableMask[idx] = 1;
              if (board[idx] === color) myStable++;
              else oppStable++;
            }
          }
        }
      }

      return myStable - oppStable;
    }

    // 動態啟發式評估函數（從當前輪到方 color 視角回傳分數）
    function evaluateMaster(board, color, emptyCount) {
      const opp = -color;
      let myDiscs = 0;
      let oppDiscs = 0;
      let myFrontier = 0;
      let oppFrontier = 0;
      let posScore = 0;

      for (let i = 0; i < 64; i++) {
        const v = board[i];
        if (v === EMPTY) continue;

        const r = i >> 3;
        const c = i & 7;
        let isFrontier = false;

        // 檢查是否鄰接空格（外緣子）
        for (let d = 0; d < 8; d++) {
          const nr = r + DIRS[d][0];
          const nc = c + DIRS[d][1];
          if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && board[(nr << 3) | nc] === EMPTY) {
            isFrontier = true;
            break;
          }
        }

        if (v === color) {
          myDiscs++;
          posScore += BASE_WEIGHTS[i];
          if (isFrontier) myFrontier++;
        } else {
          oppDiscs++;
          posScore -= BASE_WEIGHTS[i];
          if (isFrontier) oppFrontier++;
        }
      }

      // 動態修正角落與相鄰 X-square / C-square 權重
      let cornerDiff = 0;
      for (let k = 0; k < 4; k++) {
        const info = CORNER_INFO[k];
        const cornerVal = board[info.corner];
        const xVal = board[info.x];
        const c1Val = board[info.c1];
        const c2Val = board[info.c2];

        if (cornerVal === color) {
          cornerDiff++;
          // 角落已屬己方：取消相鄰 X/C 格扣分並轉為高額穩定加分
          if (xVal === color) posScore += 105;
          else if (xVal === opp) posScore -= 25;
          if (c1Val === color) posScore += 75;
          if (c2Val === color) posScore += 75;
        } else if (cornerVal === opp) {
          cornerDiff--;
          // 角落已屬敵方：對手佔據相鄰格不再扣分反為敵方優勢
          if (xVal === opp) posScore -= 105;
          else if (xVal === color) posScore += 25;
          if (c1Val === opp) posScore -= 75;
          if (c2Val === opp) posScore -= 75;
        } else {
          // 角落為空：X-square 與 C-square 額外重罰（避免送角）
          if (xVal === color) posScore -= 55;
          else if (xVal === opp) posScore += 55;
          if (c1Val === color) posScore -= 28;
          else if (c1Val === opp) posScore += 28;
          if (c2Val === color) posScore -= 28;
          else if (c2Val === opp) posScore += 28;
        }
      }

      // 行動力（Mobility）與逼迫對手 Pass 獎勵
      const myMob = countLegalMoves(board, color);
      const oppMob = countLegalMoves(board, opp);

      // 若雙方皆無步可走，直接以終局勝負計分
      if (myMob === 0 && oppMob === 0) {
        const diff = myDiscs - oppDiscs;
        if (diff > 0) return 500000 + diff * 1000;
        if (diff < 0) return -500000 + diff * 1000;
        return 0;
      }

      let mobScore = 0;
      if (myMob + oppMob > 0) {
        mobScore = ((myMob - oppMob) * 100) / (myMob + oppMob + 1);
      }
      // 積極壓迫對手至 0 步（Pass）或僅剩 1 步
      if (oppMob === 0) mobScore += 180;
      else if (oppMob === 1) mobScore += 55;
      if (myMob === 0) mobScore -= 180;

      // 穩定子差
      const stabilityDiff = evaluateStability(board, color);

      // 外緣子差（越少外緣子越好）
      const frontierDiff = oppFrontier - myFrontier;

      // 棋數比例差
      const discDiff = myDiscs - oppDiscs;

      // 階段動態權重（開局 -> 中局 -> 後盤）
      let wPos, wCorner, wMob, wStab, wFrontier, wDisc, wParity;
      if (emptyCount > 44) {
        // 開局：強調低外緣子、高行動力、避免送角，少吃子
        wPos = 1.2;
        wCorner = 220;
        wMob = 6.2;
        wStab = 55;
        wFrontier = 18;
        wDisc = -3.2;
        wParity = 0;
      } else if (emptyCount > 20) {
        // 中局：強奪邊角、穩定子與行動力壓制
        wPos = 1.35;
        wCorner = 260;
        wMob = 5.5;
        wStab = 85;
        wFrontier = 14;
        wDisc = 0.6;
        wParity = 12;
      } else {
        // 後盤過渡殘局：穩定子 + 子數差距 + 奇偶手權
        wPos = 1.0;
        wCorner = 210;
        wMob = 4.2;
        wStab = 115;
        wFrontier = 6;
        wDisc = 14.0;
        wParity = 32;
      }

      // 奇偶手權（最後一手優勢）
      const parityScore = (emptyCount & 1) === 1 ? wParity : -wParity;

      return Math.round(
        posScore * wPos +
        cornerDiff * wCorner +
        mobScore * wMob +
        stabilityDiff * wStab +
        frontierDiff * wFrontier +
        discDiff * wDisc +
        parityScore
      );
    }

    // 一般難度簡化評估函數
    function evaluateNormal(board, color) {
      let score = 0;
      for (let i = 0; i < 64; i++) {
        if (board[i] === color) score += BASE_WEIGHTS[i] + 4;
        else if (board[i] === -color) score -= BASE_WEIGHTS[i] + 4;
      }
      return score;
    }

    // 著法排序（優先嘗試置換表最佳著法 -> 角落 -> 動態安全格 -> 減少對手行動力）
    // 歷史啟發表（History Heuristic）：記錄曾造成剪枝的好著法，提升排序品質
    const historyTable = new Int32Array(128);
    function historyIndex(color, m) {
      return (color === BLACK ? 0 : 64) + m;
    }

    function orderMoves(board, moves, count, ttMove, scoresOut, color) {
      for (let i = 0; i < count; i++) {
        const m = moves[i];
        if (m === ttMove) {
          scoresOut[i] = 100000;
          continue;
        }
        let s = ORDER_PRIORITY[m];

        // 動態修正：若對應角落已有人佔領，則相鄰 X/C 格不再排在最後
        for (let k = 0; k < 4; k++) {
          const info = CORNER_INFO[k];
          if (board[info.corner] !== EMPTY) {
            if (m === info.c1 || m === info.c2) s = 88;
            else if (m === info.x) s = 72;
          }
        }
        if (color !== undefined) {
          s += Math.min(historyTable[historyIndex(color, m)], 400000) >> 6;
        }
        scoresOut[i] = s;
      }

      // 插入排序（步數最多約 25 步，插入排序極快且零額外記憶體）
      for (let i = 1; i < count; i++) {
        const keyMove = moves[i];
        const keyScore = scoresOut[i];
        let j = i - 1;
        while (j >= 0 && scoresOut[j] < keyScore) {
          moves[j + 1] = moves[j];
          scoresOut[j + 1] = scoresOut[j];
          j--;
        }
        moves[j + 1] = keyMove;
        scoresOut[j + 1] = keyScore;
      }
    }

    // 搜尋狀態控制
    let nodesSearched = 0;
    let deadline = 0;
    let aborted = false;

    // ------------------------------------------------------------------------
    // 終局完全求解器（Endgame Exact Solver）：精確計算最終子差 [-64, +64]
    // ------------------------------------------------------------------------
    function exactNegamax(board, color, alpha, beta, emptyCount, ply, prevPassed) {
      nodesSearched++;
      if ((nodesSearched & 2047) === 0 && performance.now() > deadline) {
        aborted = true;
        return 0;
      }

      if (emptyCount === 0) {
        let diff = 0;
        for (let i = 0; i < 64; i++) diff += board[i];
        return diff * color;
      }

      const [h1, h2] = computeHash(board, color);
      const ttIdx = h1 & TT_MASK;
      let ttMove = -1;

      if (ttDepth[ttIdx] >= emptyCount && ttKey1[ttIdx] === h1 && ttKey2[ttIdx] === h2) {
        ttMove = ttBestMove[ttIdx];
        const flag = ttFlag[ttIdx];
        const val = ttScore[ttIdx];
        if (flag === TT_EXACT) return val;
        if (flag === TT_LOWER && val > alpha) alpha = val;
        else if (flag === TT_UPPER && val < beta) beta = val;
        if (alpha >= beta) return val;
      }

      const moves = movePool[ply];
      const moveCount = generateMoves(board, color, moves);

      if (moveCount === 0) {
        if (prevPassed) {
          let diff = 0;
          for (let i = 0; i < 64; i++) diff += board[i];
          return diff * color;
        }
        return -exactNegamax(board, -color, -beta, -alpha, emptyCount, ply + 1, true);
      }

      // 殘局著法排序：剩餘較多格時採用最快優先（Fastest-First）壓縮剪枝樹
      const scores = scorePool[ply];
      const nextBoard = boardPool[ply];
      if (emptyCount >= 5 && moveCount > 1) {
        for (let i = 0; i < moveCount; i++) {
          const m = moves[i];
          if (m === ttMove) {
            scores[i] = 100000;
          } else {
            applyMoveToBuffer(board, nextBoard, m, color);
            const oppMob = countLegalMoves(nextBoard, -color);
            scores[i] = ORDER_PRIORITY[m] - oppMob * 18;
          }
        }
        for (let i = 1; i < moveCount; i++) {
          const km = moves[i];
          const ks = scores[i];
          let j = i - 1;
          while (j >= 0 && scores[j] < ks) {
            moves[j + 1] = moves[j];
            scores[j + 1] = scores[j];
            j--;
          }
          moves[j + 1] = km;
          scores[j + 1] = ks;
        }
      } else {
        orderMoves(board, moves, moveCount, ttMove, scores);
      }

      const origAlpha = alpha;
      let bestScore = -100;
      let bestMove = moves[0];

      for (let i = 0; i < moveCount; i++) {
        const m = moves[i];
        applyMoveToBuffer(board, nextBoard, m, color);
        const val = -exactNegamax(nextBoard, -color, -beta, -alpha, emptyCount - 1, ply + 1, false);
        if (aborted) return 0;

        if (val > bestScore) {
          bestScore = val;
          bestMove = m;
        }
        if (val > alpha) {
          alpha = val;
          if (alpha >= beta) break;
        }
      }

      // 寫入置換表
      ttKey1[ttIdx] = h1;
      ttKey2[ttIdx] = h2;
      ttScore[ttIdx] = bestScore;
      ttDepth[ttIdx] = emptyCount;
      ttBestMove[ttIdx] = bestMove;
      if (bestScore <= origAlpha) ttFlag[ttIdx] = TT_UPPER;
      else if (bestScore >= beta) ttFlag[ttIdx] = TT_LOWER;
      else ttFlag[ttIdx] = TT_EXACT;

      return bestScore;
    }

    // ------------------------------------------------------------------------
    // 中盤啟發式 Negamax + Alpha-Beta + 置換表
    // ------------------------------------------------------------------------
    function heuristicNegamax(board, color, depth, alpha, beta, emptyCount, ply, prevPassed, isMaster) {
      nodesSearched++;
      if ((nodesSearched & 2047) === 0 && performance.now() > deadline) {
        aborted = true;
        return 0;
      }

      if (emptyCount === 0) {
        let diff = 0;
        for (let i = 0; i < 64; i++) diff += board[i];
        const myDiff = diff * color;
        if (myDiff > 0) return 500000 + myDiff * 1000;
        if (myDiff < 0) return -500000 + myDiff * 1000;
        return 0;
      }

      if (depth <= 0) {
        return isMaster
          ? evaluateMaster(board, color, emptyCount)
          : evaluateNormal(board, color);
      }

      const [h1, h2] = computeHash(board, color);
      const ttIdx = h1 & TT_MASK;
      let ttMove = -1;

      if (isMaster && ttDepth[ttIdx] >= depth && ttKey1[ttIdx] === h1 && ttKey2[ttIdx] === h2) {
        ttMove = ttBestMove[ttIdx];
        const flag = ttFlag[ttIdx];
        const val = ttScore[ttIdx];
        if (flag === TT_EXACT) return val;
        if (flag === TT_LOWER && val > alpha) alpha = val;
        else if (flag === TT_UPPER && val < beta) beta = val;
        if (alpha >= beta) return val;
      }

      const moves = movePool[ply];
      const moveCount = generateMoves(board, color, moves);

      if (moveCount === 0) {
        if (prevPassed) {
          let diff = 0;
          for (let i = 0; i < 64; i++) diff += board[i];
          const myDiff = diff * color;
          if (myDiff > 0) return 500000 + myDiff * 1000;
          if (myDiff < 0) return -500000 + myDiff * 1000;
          return 0;
        }
        return -heuristicNegamax(board, -color, depth, -beta, -alpha, emptyCount, ply + 1, true, isMaster);
      }

      const scores = scorePool[ply];
      orderMoves(board, moves, moveCount, ttMove, scores, isMaster ? color : undefined);

      const nextBoard = boardPool[ply];
      const origAlpha = alpha;
      let bestScore = -INF;
      let bestMove = moves[0];

      for (let i = 0; i < moveCount; i++) {
        const m = moves[i];
        applyMoveToBuffer(board, nextBoard, m, color);
        let val;
        if (i === 0 || !isMaster) {
          val = -heuristicNegamax(
            nextBoard, -color, depth - 1, -beta, -alpha, emptyCount - 1, ply + 1, false, isMaster
          );
        } else {
          // PVS：先以零窗口快速驗證，僅在可能更好時才完整重搜
          val = -heuristicNegamax(
            nextBoard, -color, depth - 1, -alpha - 1, -alpha, emptyCount - 1, ply + 1, false, isMaster
          );
          if (!aborted && val > alpha && val < beta) {
            val = -heuristicNegamax(
              nextBoard, -color, depth - 1, -beta, -alpha, emptyCount - 1, ply + 1, false, isMaster
            );
          }
        }
        if (aborted) return 0;

        if (val > bestScore) {
          bestScore = val;
          bestMove = m;
        }
        if (val > alpha) {
          alpha = val;
          if (alpha >= beta) {
            if (isMaster) historyTable[historyIndex(color, m)] += depth * depth;
            break;
          }
        }
      }

      if (isMaster) {
        ttKey1[ttIdx] = h1;
        ttKey2[ttIdx] = h2;
        ttScore[ttIdx] = bestScore;
        ttDepth[ttIdx] = depth;
        ttBestMove[ttIdx] = bestMove;
        if (bestScore <= origAlpha) ttFlag[ttIdx] = TT_UPPER;
        else if (bestScore >= beta) ttFlag[ttIdx] = TT_LOWER;
        else ttFlag[ttIdx] = TT_EXACT;
      }

      return bestScore;
    }

    // ------------------------------------------------------------------------
    // 根節點決策入口（迭代加深 + 殘局自動切換完全求解）
    // ------------------------------------------------------------------------
    function chooseBestMove(boardInput, color, difficulty) {
      const startTime = performance.now();
      const board = new Int8Array(boardInput);
      let emptyCount = 0;
      for (let i = 0; i < 64; i++) {
        if (board[i] === EMPTY) emptyCount++;
      }

      const rootMoves = movePool[0];
      const moveCount = generateMoves(board, color, rootMoves);
      if (moveCount === 0) {
        return {
          move: -1, depth: 0, nodes: 1, score: 0,
          isExact: false, elapsedMs: Math.round(performance.now() - startTime)
        };
      }

      // 唯一合法步時仍快速評估局勢以更新面板數據
      if (moveCount === 1) {
        const onlyMove = rootMoves[0];
        const nextB = boardPool[0];
        applyMoveToBuffer(board, nextB, onlyMove, color);
        const evalScore = evaluateMaster(nextB, color, emptyCount - 1);
        return {
          move: onlyMove, depth: 1, nodes: 1, score: evalScore,
          isExact: false, elapsedMs: Math.round(performance.now() - startTime)
        };
      }

      clearTT();
      nodesSearched = 0;
      aborted = false;

      // 一般難度：深度 2~3 + 前二著法適度隨機，讓休閒玩家有機會獲勝
      if (difficulty === "normal") {
        deadline = startTime + 60000; // 一般難度淺層搜尋，不需中斷
        const depth = emptyCount <= 8 ? 4 : 3;
        const nextBoard = boardPool[0];
        const candidates = [];

        for (let i = 0; i < moveCount; i++) {
          const m = rootMoves[i];
          applyMoveToBuffer(board, nextBoard, m, color);
          const val = -heuristicNegamax(nextBoard, -color, depth - 1, -INF, INF, emptyCount - 1, 1, false, false);
          candidates.push({ move: m, score: val });
        }
        candidates.sort((a, b) => b.score - a.score);

        // 若次佳步差距不大，有 28% 機率選擇次佳步增添變化
        let chosen = candidates[0];
        if (candidates.length > 1 && Math.random() < 0.28 && (candidates[0].score - candidates[1].score) < 60) {
          chosen = candidates[1];
        }

        return {
          move: chosen.move,
          depth: depth,
          nodes: nodesSearched,
          score: chosen.score,
          isExact: false,
          elapsedMs: Math.round(performance.now() - startTime)
        };
      }

      // ----------------------------------------------------------------------
      // 終極大師模式（以「不輸棋」為最高原則）
      //   A. 剩餘 <= 16 格：完全求解，精確最大化最終子差
      //   B. 剩餘 17~20 格：勝/和/負（WLD）零窗口求解，找到必勝或保和著法
      //   C. 其餘：迭代加深啟發式搜尋（每次回退皆重新計時，不會沿用過期期限）
      // ----------------------------------------------------------------------
      const nextBoard = boardPool[0];
      const rootScores = scorePool[0];

      if (emptyCount <= 16) {
        deadline = performance.now() + (emptyCount <= 12 ? 6000 : 4500);
        aborted = false;
        orderMoves(board, rootMoves, moveCount, -1, rootScores);

        let alpha = -65;
        const beta = 65;
        let bestMove = rootMoves[0];
        let bestScore = -100;

        for (let i = 0; i < moveCount; i++) {
          const m = rootMoves[i];
          applyMoveToBuffer(board, nextBoard, m, color);
          const val = -exactNegamax(nextBoard, -color, -beta, -alpha, emptyCount - 1, 1, false);
          if (aborted) break;
          if (val > bestScore) {
            bestScore = val;
            bestMove = m;
          }
          if (val > alpha) alpha = val;
        }

        if (!aborted) {
          return {
            move: bestMove,
            depth: emptyCount,
            nodes: nodesSearched,
            score: bestScore,
            isExact: true,
            solveType: "exact",
            elapsedMs: Math.round(performance.now() - startTime)
          };
        }
        clearTT();
        aborted = false;
      } else if (emptyCount <= 20) {
        // 先以短時間啟發搜尋取得最佳候選，作為 WLD 根節點排序依據
        const pre = heuristicRoot(board, color, moveCount, emptyCount, 260, 420, 4);
        clearTT();
        deadline = performance.now() + 2600;
        aborted = false;
        orderMoves(board, rootMoves, moveCount, pre.move, rootScores);

        let alpha = -1;
        const beta = 1;
        let bestMove = rootMoves[0];
        let bestVal = -100;

        for (let i = 0; i < moveCount; i++) {
          const m = rootMoves[i];
          applyMoveToBuffer(board, nextBoard, m, color);
          const val = -exactNegamax(nextBoard, -color, -beta, -alpha, emptyCount - 1, 1, false);
          if (aborted) break;
          if (val > bestVal) {
            bestVal = val;
            bestMove = m;
          }
          if (val > alpha) {
            alpha = val;
            if (alpha >= beta) break; // 已找到必勝著法
          }
        }

        if (!aborted && bestVal >= 0) {
          return {
            move: bestMove,
            depth: emptyCount,
            nodes: nodesSearched,
            score: bestVal > 0 ? 1 : 0,
            isExact: true,
            solveType: "wld",
            elapsedMs: Math.round(performance.now() - startTime)
          };
        }
        // 全部著法理論上皆負，或逾時：改用啟發搜尋爭取對手失誤
        clearTT();
        aborted = false;
      }

      const res = heuristicRoot(board, color, moveCount, emptyCount, 1100, 2000, Math.min(6, emptyCount));
      return {
        move: res.move,
        depth: res.depth,
        nodes: nodesSearched,
        score: res.score,
        isExact: false,
        solveType: "heuristic",
        elapsedMs: Math.round(performance.now() - startTime)
      };
    }

    // 迭代加深根節點（softMs：達此時間不再加深；hardMs：硬性中斷；以呼叫當下重新計時）
    function heuristicRoot(board, color, moveCount, emptyCount, softMs, hardMs, minDepthWanted) {
      const t0 = performance.now();
      const rootMoves = movePool[0];
      const rootScores = scorePool[0];
      const nextBoard = boardPool[0];
      const minGuaranteedDepth = Math.min(minDepthWanted, emptyCount);
      const maxSearchDepth = Math.min(12, emptyCount);

      let bestMove = rootMoves[0];
      let bestScore = 0;
      let completedDepth = 0;

      for (let depth = 1; depth <= maxSearchDepth; depth++) {
        const elapsed = performance.now() - t0;
        if (depth > minGuaranteedDepth && elapsed >= softMs) break;

        deadline = depth <= minGuaranteedDepth ? t0 + hardMs + 1500 : t0 + hardMs;
        aborted = false;
        orderMoves(board, rootMoves, moveCount, bestMove, rootScores);

        let alpha = -INF;
        const beta = INF;
        let iterBestMove = rootMoves[0];
        let iterBestScore = -INF;

        for (let i = 0; i < moveCount; i++) {
          const m = rootMoves[i];
          applyMoveToBuffer(board, nextBoard, m, color);
          const val = -heuristicNegamax(
            nextBoard, -color, depth - 1, -beta, -alpha, emptyCount - 1, 1, false, true
          );
          if (aborted) break;
          if (val > iterBestScore) {
            iterBestScore = val;
            iterBestMove = m;
          }
          if (val > alpha) alpha = val;
        }

        if (aborted) break;
        bestMove = iterBestMove;
        bestScore = iterBestScore;
        completedDepth = depth;
      }
      aborted = false;
      return { move: bestMove, score: bestScore, depth: completedDepth };
    }

    self.onmessage = function (e) {
      const { searchId, purpose, board, color, difficulty } = e.data;
      const result = chooseBestMove(board, color, difficulty);
      self.postMessage({ searchId, purpose, ...result });
    };
  `;

  // ==========================================================================
  // 模組四：主程式狀態管理、棋盤規則與互動控制器
  // ==========================================================================
  const audio = new AudioEngine();
  const fx = new ParticleFX(dom.fxCanvas, dom.boardContainer);

  let aiWorker = null;
  let aiWorkerUrl = null;
  let currentSearchId = 0;
  let turnToken = 0; // 用於在重新開始／悔棋時取消過期計時器與異步流程

  const state = {
    started: false,
    board: new Int8Array(64),
    currentTurn: BLACK,
    difficulty: "master",
    isBusy: false, // 翻棋動畫中或 AI 運算中鎖定輸入
    isAiThinking: false,
    gameOver: false,
    lastMove: -1,
    legalMovesMap: new Map(), // Map<cellIndex, number[] (flipped indices)>
    history: [], // { step, color, move, flipsCount, isPass }
    undoStack: [], // 儲存每次玩家落子前的完整快照
    lastAiTelemetry: {
      depth: "--",
      nodes: "--",
      evalText: "0.0",
      timeText: "--",
      aiWinPct: 50
    }
  };

  const cellElements = new Array(64);
  let toastTimer = null;

  // --------------------------------------------------------------------------
  // 建立與重建內嵌 Blob Web Worker
  // --------------------------------------------------------------------------
  // 備援：瀏覽器不支援／封鎖 Worker（例如部分瀏覽器以 file:// 開啟）時，改在主執行緒運算
  let syncChooser = null;
  let useSyncAi = false;

  function getSyncChooser() {
    if (!syncChooser) {
      const fakeSelf = { postMessage: function () {} };
      syncChooser = new Function("self", AI_WORKER_SOURCE + "\n;return chooseBestMove;")(fakeSelf);
    }
    return syncChooser;
  }

  function initWorker() {
    if (aiWorker) {
      aiWorker.terminate();
      aiWorker = null;
    }
    if (useSyncAi) return;
    try {
      if (!aiWorkerUrl) {
        const blob = new Blob([AI_WORKER_SOURCE], { type: "application/javascript" });
        aiWorkerUrl = URL.createObjectURL(blob);
      }
      aiWorker = new Worker(aiWorkerUrl);
      aiWorker.onmessage = handleWorkerResult;
      aiWorker.onerror = function (err) {
        console.warn("AI Worker 無法使用，改用主執行緒備援引擎：", err && err.message);
        if (err && err.preventDefault) err.preventDefault();
        switchToSyncAi();
      };
    } catch (err) {
      console.warn("無法建立 Web Worker，改用主執行緒備援引擎：", err);
      aiWorker = null;
      useSyncAi = true;
    }
  }

  function switchToSyncAi() {
    if (aiWorker) {
      aiWorker.terminate();
      aiWorker = null;
    }
    useSyncAi = true;
    // 若正輪到 AI，立即以備援引擎重新思考，避免卡住
    if (state.started && !state.gameOver && state.currentTurn === WHITE) {
      requestAiMove(turnToken);
    } else {
      setAiThinkingUI(false, "備援引擎");
      updateHintButton();
    }
  }

  function postToAi(message) {
    if (!useSyncAi && aiWorker) {
      aiWorker.postMessage(message);
      return;
    }
    // 讓「思考中」UI 先完成繪製後再同步運算
    window.setTimeout(() => {
      const result = getSyncChooser()(Array.from(message.board), message.color, message.difficulty);
      handleWorkerResult({
        data: Object.assign({ searchId: message.searchId, purpose: message.purpose }, result)
      });
    }, 40);
  }

  // --------------------------------------------------------------------------
  // 標準 8x8 Othello 規則純函式
  // --------------------------------------------------------------------------
  function indexToCoord(idx) {
    const r = Math.floor(idx / 8);
    const c = idx % 8;
    return `${COL_LABELS[c]}${r + 1}`;
  }

  function getFlipsForMove(board, idx, color) {
    if (board[idx] !== EMPTY) return [];
    const opp = -color;
    const r0 = Math.floor(idx / 8);
    const c0 = idx % 8;
    const flipped = [];

    for (let d = 0; d < DIRECTIONS.length; d++) {
      const dr = DIRECTIONS[d][0];
      const dc = DIRECTIONS[d][1];
      let r = r0 + dr;
      let c = c0 + dc;
      const line = [];

      while (r >= 0 && r < 8 && c >= 0 && c < 8 && board[r * 8 + c] === opp) {
        line.push(r * 8 + c);
        r += dr;
        c += dc;
      }

      if (line.length > 0 && r >= 0 && r < 8 && c >= 0 && c < 8 && board[r * 8 + c] === color) {
        for (let i = 0; i < line.length; i++) {
          flipped.push(line[i]);
        }
      }
    }
    return flipped;
  }

  function computeLegalMovesMap(board, color) {
    const map = new Map();
    for (let i = 0; i < 64; i++) {
      if (board[i] === EMPTY) {
        const flips = getFlipsForMove(board, i, color);
        if (flips.length > 0) {
          map.set(i, flips);
        }
      }
    }
    return map;
  }

  function countPieces(board) {
    let black = 0;
    let white = 0;
    let empty = 0;
    for (let i = 0; i < 64; i++) {
      if (board[i] === BLACK) black++;
      else if (board[i] === WHITE) white++;
      else empty++;
    }
    return { black, white, empty };
  }

  // --------------------------------------------------------------------------
  // 棋盤 DOM 建立與渲染
  // --------------------------------------------------------------------------
  function buildBoardDOM() {
    dom.board.innerHTML = "";
    const fragment = document.createDocumentFragment();

    for (let i = 0; i < 64; i++) {
      const r = Math.floor(i / 8);
      const c = i % 8;
      const cell = document.createElement("div");
      cell.className = "cell";
      cell.dataset.index = String(i);
      cell.dataset.row = String(r);
      cell.dataset.col = String(c);
      cell.setAttribute("role", "gridcell");
      cell.setAttribute("aria-label", indexToCoord(i));

      cell.addEventListener("mouseenter", () => handleCellHover(i));
      cell.addEventListener("mouseleave", clearPreviewHighlights);
      cell.addEventListener("click", () => handleCellClick(i));

      cellElements[i] = cell;
      fragment.appendChild(cell);
    }

    dom.board.appendChild(fragment);
    dom.board.addEventListener("mouseleave", clearPreviewHighlights);
  }

  function createDiscElement(color, justPlaced) {
    const wrapper = document.createElement("div");
    wrapper.className = justPlaced ? "disc-wrapper just-placed" : "disc-wrapper";

    const disc = document.createElement("div");
    disc.className = color === BLACK ? "disc is-black" : "disc is-white";
    disc.style.setProperty("--flip-delay", "0ms");

    const blackFace = document.createElement("div");
    blackFace.className = "disc-face black-face";

    const whiteFace = document.createElement("div");
    whiteFace.className = "disc-face white-face";

    disc.appendChild(blackFace);
    disc.appendChild(whiteFace);
    wrapper.appendChild(disc);

    if (justPlaced) {
      window.setTimeout(() => {
        wrapper.classList.remove("just-placed");
      }, 360);
    }
    return wrapper;
  }

  // 完整重繪整個棋盤（開局／悔棋用，不觸發舊翻轉動畫）
  function renderBoardFull() {
    clearPreviewHighlights();
    for (let i = 0; i < 64; i++) {
      const cell = cellElements[i];
      cell.innerHTML = "";
      cell.classList.remove("is-legal", "is-will-flip", "is-preview-origin", "is-last-move");

      const piece = state.board[i];
      if (piece !== EMPTY) {
        cell.appendChild(createDiscElement(piece, false));
      }
      if (i === state.lastMove && piece !== EMPTY) {
        cell.classList.add("is-last-move");
        const dot = document.createElement("span");
        dot.className = "last-move-dot";
        cell.appendChild(dot);
      }
    }
    renderLegalMarkers();
  }

  // 僅更新合法提示點、半透明預覽棋與翻轉數量徽章
  function renderLegalMarkers() {
    clearPreviewHighlights();
    updateHintButton();

    for (let i = 0; i < 64; i++) {
      const cell = cellElements[i];
      cell.classList.remove("is-legal");
      const oldDot = cell.querySelector(".legal-dot");
      const oldGhost = cell.querySelector(".ghost-disc");
      const oldBadge = cell.querySelector(".flip-count-badge");
      if (oldDot) oldDot.remove();
      if (oldGhost) oldGhost.remove();
      if (oldBadge) oldBadge.remove();
    }

    // 僅在輪到玩家且非忙碌／非終局時顯示合法落子提示
    if (state.gameOver || state.isBusy || state.currentTurn !== BLACK) {
      return;
    }

    state.legalMovesMap.forEach((flips, idx) => {
      const cell = cellElements[idx];
      cell.classList.add("is-legal");

      const dot = document.createElement("span");
      dot.className = "legal-dot";
      cell.appendChild(dot);

      const ghost = document.createElement("span");
      ghost.className = "ghost-disc ghost-black";
      cell.appendChild(ghost);

      const badge = document.createElement("span");
      badge.className = "flip-count-badge";
      badge.textContent = `+${flips.length}`;
      cell.appendChild(badge);
    });
  }

  function handleCellHover(idx) {
    clearPreviewHighlights();
    if (state.gameOver || state.isBusy || state.currentTurn !== BLACK) return;
    const flips = state.legalMovesMap.get(idx);
    if (!flips || flips.length === 0) return;

    cellElements[idx].classList.add("is-preview-origin");
    for (let i = 0; i < flips.length; i++) {
      cellElements[flips[i]].classList.add("is-will-flip");
    }
  }

  function clearPreviewHighlights() {
    for (let i = 0; i < 64; i++) {
      cellElements[i].classList.remove("is-will-flip", "is-preview-origin");
    }
  }

  function spawnRippleOnCell(idx) {
    const cell = cellElements[idx];
    const ripple = document.createElement("span");
    ripple.className = "ripple-ring";
    cell.appendChild(ripple);
    window.setTimeout(() => {
      ripple.remove();
    }, 720);
  }

  function updateLastMoveMarker(newIdx) {
    for (let i = 0; i < 64; i++) {
      cellElements[i].classList.remove("is-last-move");
      const oldDot = cellElements[i].querySelector(".last-move-dot");
      if (oldDot) oldDot.remove();
    }
    if (newIdx >= 0 && newIdx < 64) {
      const cell = cellElements[newIdx];
      cell.classList.add("is-last-move");
      const dot = document.createElement("span");
      dot.className = "last-move-dot";
      cell.appendChild(dot);
    }
  }

  // --------------------------------------------------------------------------
  // HUD 資訊面板、拔河條、AI 分析與棋譜更新
  // --------------------------------------------------------------------------
  function updateHudUI() {
    const { black, white, empty } = countPieces(state.board);
    const total = black + white;
    const blackPct = total > 0 ? Math.round((black / total) * 100) : 50;
    const whitePct = 100 - blackPct;

    setScoreText(dom.scoreBlack, black);
    setScoreText(dom.scoreWhite, white);

    dom.tugBlack.style.width = `${blackPct}%`;
    dom.tugWhite.style.width = `${whitePct}%`;
    dom.tugBlackPct.textContent = `黑 ${blackPct}%`;
    dom.tugWhitePct.textContent = `白 ${whitePct}%`;

    dom.emptyCount.textContent = String(empty);
    dom.legalCount.textContent = state.gameOver ? "0" : String(state.legalMovesMap.size);
    const placedMoves = state.history.filter((h) => !h.isPass).length;
    dom.moveCount.textContent = String(placedMoves);

    if (state.gameOver) {
      dom.cardBlack.classList.remove("is-active");
      dom.cardWhite.classList.remove("is-active");
      dom.turnText.textContent = "對局已結束";
    } else if (state.currentTurn === BLACK) {
      dom.cardBlack.classList.add("is-active");
      dom.cardWhite.classList.remove("is-active");
      dom.turnDisc.className = "turn-disc is-black";
      dom.turnText.textContent = "輪到黑棋（玩家）";
    } else {
      dom.cardBlack.classList.remove("is-active");
      dom.cardWhite.classList.add("is-active");
      dom.turnDisc.className = "turn-disc is-white";
      dom.turnText.textContent = "輪到白棋（電腦 AI）";
    }

    dom.btnUndo.disabled = state.undoStack.length === 0;
    updateHintButton();
  }

  function setScoreText(el, value) {
    const text = String(value);
    if (el.textContent === text) return;
    el.textContent = text;
    el.classList.remove("bump");
    void el.offsetWidth;
    el.classList.add("bump");
  }

  function updateAiTelemetryUI(telemetry) {
    state.lastAiTelemetry = { ...telemetry };
    dom.aiDepth.textContent = telemetry.depth;
    dom.aiNodes.textContent = telemetry.nodes;
    dom.aiEval.textContent = telemetry.evalText;
    dom.aiTime.textContent = telemetry.timeText;

    const aiPct = Math.max(1, Math.min(99, Math.round(telemetry.aiWinPct)));
    const playerPct = 100 - aiPct;
    dom.winrateBlackFill.style.width = `${playerPct}%`;
    dom.winrateWhiteFill.style.width = `${aiPct}%`;
    dom.winrateBlackLabel.textContent = `玩家 ${playerPct}%`;
    dom.winrateWhiteLabel.textContent = `AI ${aiPct}%`;
  }

  function setAiThinkingUI(isThinking, customText) {
    state.isAiThinking = isThinking;
    dom.body.classList.toggle("ai-thinking", isThinking);
    if (isThinking) {
      dom.aiThinkingBadge.classList.add("is-thinking");
      dom.aiStatusText.textContent = customText || "AI 深度思考中...";
    } else {
      dom.aiThinkingBadge.classList.remove("is-thinking");
      dom.aiStatusText.textContent = customText || "待命中";
    }
  }

  function updateDifficultyNote() {
    if (state.difficulty === "master") {
      dom.aiModeNote.textContent = "模式：Alpha-Beta 剪枝 + 迭代加深 + 動態穩定子 + 殘局完全求解";
    } else {
      dom.aiModeNote.textContent = "模式：一般難度（淺層搜尋與適度變化，適合輕鬆練習）";
    }
  }

  function renderHistory() {
    dom.moveHistory.innerHTML = "";
    if (state.history.length === 0) {
      dom.historyEmpty.classList.remove("is-hidden");
      return;
    }
    dom.historyEmpty.classList.add("is-hidden");

    const fragment = document.createDocumentFragment();
    state.history.forEach((entry, index) => {
      const li = document.createElement("li");
      li.className = "history-item";
      if (index === state.history.length - 1) li.classList.add("is-latest");
      if (entry.isPass) li.classList.add("is-pass");

      const left = document.createElement("span");
      left.className = "history-left";

      const num = document.createElement("span");
      num.className = "history-num";
      num.textContent = `#${entry.step}`;

      const disc = document.createElement("span");
      disc.className = entry.color === BLACK ? "mini-disc mini-black" : "mini-disc mini-white";

      const coord = document.createElement("span");
      coord.className = "history-coord";
      const sideName = entry.color === BLACK ? "黑" : "白";
      coord.textContent = entry.isPass
        ? `${sideName} PASS`
        : `${sideName} ${indexToCoord(entry.move)}`;

      left.appendChild(num);
      left.appendChild(disc);
      left.appendChild(coord);

      const gain = document.createElement("span");
      gain.className = "history-gain";
      gain.textContent = entry.isPass ? "跳過" : `+${entry.flipsCount}`;

      li.appendChild(left);
      li.appendChild(gain);
      fragment.appendChild(li);
    });

    dom.moveHistory.appendChild(fragment);
    dom.historyScroll.scrollTop = dom.historyScroll.scrollHeight;
  }

  function showToast(message, icon = "✦", durationMs = 1900) {
    if (toastTimer) {
      window.clearTimeout(toastTimer);
    }
    dom.toastIcon.textContent = icon;
    dom.toastMessage.textContent = message;
    dom.toastBanner.classList.add("is-visible");

    toastTimer = window.setTimeout(() => {
      dom.toastBanner.classList.remove("is-visible");
      toastTimer = null;
    }, durationMs);
  }

  // --------------------------------------------------------------------------
  // 核心對局流程：落子 -> 3D 骨牌波浪翻棋 -> 粒子特效 -> 回合交接 / Pass / 終局
  // --------------------------------------------------------------------------
  function savePlayerSnapshot() {
    state.undoStack.push({
      board: new Int8Array(state.board),
      currentTurn: state.currentTurn,
      lastMove: state.lastMove,
      history: state.history.map((h) => ({ ...h })),
      telemetry: { ...state.lastAiTelemetry }
    });
  }

  function handleCellClick(idx) {
    if (!state.started) {
      startGameFromOverlay();
    }
    if (state.gameOver || state.isBusy || state.currentTurn !== BLACK) return;
    if (!state.legalMovesMap.has(idx)) return;

    audio.ensureActive();
    clearHintMarker();
    savePlayerSnapshot();
    executeMove(idx, BLACK);
  }

  function executeMove(moveIdx, color) {
    const flips = getFlipsForMove(state.board, moveIdx, color);
    if (flips.length === 0) return;

    const localToken = turnToken;
    state.isBusy = true;
    clearPreviewHighlights();
    renderLegalMarkers();

    // 1. 更新內部棋盤陣列
    state.board[moveIdx] = color;
    for (let i = 0; i < flips.length; i++) {
      state.board[flips[i]] = color;
    }
    state.lastMove = moveIdx;

    // 2. 放置新棋子、漣漪特效與木質落子音效
    const targetCell = cellElements[moveIdx];
    targetCell.innerHTML = "";
    targetCell.appendChild(createDiscElement(color, true));
    spawnRippleOnCell(moveIdx);
    updateLastMoveMarker(moveIdx);
    audio.playPlace();

    // 3. 依據切比雪夫距離計算骨牌波浪延遲並觸發 3D 雙面翻棋
    const mr = Math.floor(moveIdx / 8);
    const mc = moveIdx % 8;
    const flipDelays = [];
    let maxDelay = 0;

    for (let i = 0; i < flips.length; i++) {
      const fIdx = flips[i];
      const fr = Math.floor(fIdx / 8);
      const fc = fIdx % 8;
      const dist = Math.max(Math.abs(fr - mr), Math.abs(fc - mc));
      const delayMs = dist * FLIP_STEP_DELAY_MS;
      flipDelays.push(delayMs);
      if (delayMs > maxDelay) maxDelay = delayMs;

      const discEl = cellElements[fIdx].querySelector(".disc");
      if (discEl) {
        discEl.style.setProperty("--flip-delay", `${delayMs}ms`);
        const wrap = discEl.parentElement;
        wrap.style.setProperty("--flip-delay", `${delayMs}ms`);
        wrap.classList.remove("is-flipping");
        void wrap.offsetWidth; // 重新觸發動畫
        wrap.classList.add("is-flipping");
        window.setTimeout(() => wrap.classList.remove("is-flipping"), delayMs + 620);
        if (color === BLACK) {
          discEl.classList.remove("is-white");
          discEl.classList.add("is-black");
        } else {
          discEl.classList.remove("is-black");
          discEl.classList.add("is-white");
        }
      } else {
        cellElements[fIdx].innerHTML = "";
        cellElements[fIdx].appendChild(createDiscElement(color, false));
      }
    }

    // 翻棋漸進連鎖音階
    audio.playFlipChain(flipDelays);

    // 4. 單步翻轉 >= 3 顆觸發星光／金光粒子爆發特效
    if (flips.length >= 3) {
      fx.burstOnCells([moveIdx, ...flips], flips.length >= 5);
    }

    // 5. 寫入棋譜紀錄與即時更新比分拔河條
    state.history.push({
      step: state.history.length + 1,
      color,
      move: moveIdx,
      flipsCount: flips.length,
      isPass: false
    });
    renderHistory();
    updateHudUI();

    // 6. 等待波浪翻轉動畫完成後推進下一回合
    const animWait = Math.min(820, maxDelay + 360);
    window.setTimeout(() => {
      if (localToken !== turnToken) return;
      advanceTurnAfterMove(color, localToken);
    }, animWait);
  }

  function advanceTurnAfterMove(justMovedColor, localToken) {
    const { empty } = countPieces(state.board);
    if (empty === 0) {
      finishGame();
      return;
    }

    const nextColor = -justMovedColor;
    const nextMoves = computeLegalMovesMap(state.board, nextColor);

    if (nextMoves.size > 0) {
      state.currentTurn = nextColor;
      state.legalMovesMap = nextMoves;
      state.isBusy = false;
      updateHudUI();
      renderLegalMarkers();

      if (nextColor === WHITE) {
        requestAiMove(localToken);
      }
      return;
    }

    // 下一輪無合法步：檢查原方是否還有步可走
    const sameMoves = computeLegalMovesMap(state.board, justMovedColor);
    if (sameMoves.size === 0) {
      // 雙方皆無步可走 -> 終局
      finishGame();
      return;
    }

    // 觸發自動 Pass 提示橫幅與音效
    const passedLabel = nextColor === BLACK ? "玩家（黑棋）" : "電腦（白棋）";
    const continueLabel = justMovedColor === BLACK ? "黑棋繼續落子" : "白棋繼續落子";

    audio.playPass();
    showToast(`${passedLabel}無合法步數・自動 Pass（${continueLabel}）`, "⚡", 2100);

    state.history.push({
      step: state.history.length + 1,
      color: nextColor,
      move: -1,
      flipsCount: 0,
      isPass: true
    });
    renderHistory();

    state.currentTurn = justMovedColor;
    state.legalMovesMap = sameMoves;
    updateHudUI();

    window.setTimeout(() => {
      if (localToken !== turnToken) return;
      state.isBusy = false;
      renderLegalMarkers();
      if (justMovedColor === WHITE) {
        requestAiMove(localToken);
      }
    }, 950);
  }

  // --------------------------------------------------------------------------
  // AI 請求與結果回傳處理
  // --------------------------------------------------------------------------
  function requestAiMove(localToken) {
    if (state.gameOver || localToken !== turnToken) return;

    state.isBusy = true;
    setAiThinkingUI(true, "AI 深度思考中...");
    renderLegalMarkers();

    currentSearchId++;
    const searchId = currentSearchId;

    // 稍微等待 120ms 讓回合指示與動畫視覺自然銜接
    window.setTimeout(() => {
      if (localToken !== turnToken || searchId !== currentSearchId) return;
      postToAi({
        searchId,
        purpose: "move",
        board: new Int8Array(state.board),
        color: WHITE,
        difficulty: state.difficulty
      });
    }, 120);
  }

  function handleWorkerResult(e) {
    const { searchId, purpose, move, depth, nodes, score, isExact, solveType, elapsedMs } = e.data;
    if (purpose === "hint") {
      handleHintResult(searchId, move);
      return;
    }
    if (searchId !== currentSearchId || state.gameOver) return;

    // 計算動態 AI 勝率與評分文字
    let evalText;
    let aiWinPct;

    if (solveType === "wld") {
      evalText = score > 0 ? "必勝（WLD）" : "保和（WLD）";
      aiWinPct = score > 0 ? 95 : 60;
    } else if (isExact) {
      if (score > 0) {
        evalText = `必勝 +${score}子`;
        aiWinPct = Math.min(99, 86 + Math.round(score * 0.6));
      } else if (score < 0) {
        evalText = `精算 ${score}子`;
        aiWinPct = Math.max(1, 14 + Math.round(score * 0.6));
      } else {
        evalText = "精算 平手";
        aiWinPct = 50;
      }
    } else {
      const scaled = score / 100;
      evalText = `${scaled >= 0 ? "+" : ""}${scaled.toFixed(1)}`;
      // Logistic Sigmoid 映射 AI 勝率百分比
      aiWinPct = (1 / (1 + Math.exp(-score / 420))) * 100;
    }

    const formattedNodes = nodes >= 10000
      ? `${(nodes / 1000).toFixed(1)}k`
      : nodes.toLocaleString("en-US");

    updateAiTelemetryUI({
      depth: solveType === "wld" ? `勝負 ${depth} 層` : (isExact ? `殘局 ${depth} 層` : `${depth} 層`),
      nodes: formattedNodes,
      evalText,
      timeText: `${elapsedMs} ms`,
      aiWinPct
    });

    setAiThinkingUI(false, solveType === "wld" ? "勝負已算穿" : (isExact ? "殘局完全求解" : "分析完成"));

    if (move >= 0) {
      executeMove(move, WHITE);
    } else {
      // 防禦性處理：若回傳無步可走直接進入交接判定
      advanceTurnAfterMove(BLACK, turnToken);
    }
  }

  // --------------------------------------------------------------------------
  // 玩家提示（由大師引擎計算黑棋最佳落點）
  // --------------------------------------------------------------------------
  let hintSearchId = 0;
  let hintPending = false;
  let hintTimer = null;

  function canRequestHint() {
    return state.started && !state.gameOver && !state.isBusy &&
      state.currentTurn === BLACK && state.legalMovesMap.size > 0 && !hintPending;
  }

  function updateHintButton() {
    if (!dom.btnHint) return;
    dom.btnHint.disabled = !canRequestHint();
    dom.btnHint.classList.toggle("is-loading", hintPending);
  }

  function clearHintMarker() {
    if (hintTimer) {
      window.clearTimeout(hintTimer);
      hintTimer = null;
    }
    for (let i = 0; i < 64; i++) {
      cellElements[i].classList.remove("is-hint");
    }
  }

  function requestHint() {
    if (!canRequestHint()) return;
    audio.ensureActive();
    clearHintMarker();
    hintSearchId++;
    hintPending = true;
    updateHintButton();
    dom.aiStatusText.textContent = "計算提示中...";
    hintRequestToken = turnToken;
    hintRequestMoves = state.history.length;
    postToAi({
      searchId: hintSearchId,
      purpose: "hint",
      board: new Int8Array(state.board),
      color: BLACK,
      difficulty: "master",
    });
  }

  let hintRequestToken = -1;
  let hintRequestMoves = -1;

  function handleHintResult(searchId, move) {
    hintPending = false;
    const stale = searchId !== hintSearchId || hintRequestToken !== turnToken ||
      hintRequestMoves !== state.history.length || state.currentTurn !== BLACK || state.gameOver;
    if (!state.isAiThinking) dom.aiStatusText.textContent = "待命中";
    updateHintButton();
    if (stale || move < 0 || !state.legalMovesMap.has(move)) return;

    cellElements[move].classList.add("is-hint");
    audio.playHint();
    showToast(`建議落子：${indexToCoord(move)}（翻 ${state.legalMovesMap.get(move).length} 子）`, "💡", 1800);
    hintTimer = window.setTimeout(clearHintMarker, 3200);
  }

  // --------------------------------------------------------------------------
  // 終局結算視窗
  // --------------------------------------------------------------------------
  function finishGame() {
    state.gameOver = true;
    state.isBusy = false;
    setAiThinkingUI(false, "對局結束");
    renderLegalMarkers();
    updateHudUI();

    const { black, white } = countPieces(state.board);
    const placedMoves = state.history.filter((h) => !h.isPass).length;
    const diff = Math.abs(black - white);

    dom.finalBlack.textContent = String(black);
    dom.finalWhite.textContent = String(white);
    dom.finalMoves.textContent = String(placedMoves);
    dom.finalDifficulty.textContent = state.difficulty === "master" ? "終極大師" : "一般難度";

    if (black > white) {
      dom.resultIcon.textContent = "🏆";
      dom.resultTitle.textContent = "恭喜玩家獲勝！";
      dom.resultComment.textContent = state.difficulty === "master"
        ? `不可思議！你以 ${diff} 子之差擊敗了終極大師 AI，展現了頂尖棋藝！`
        : `漂亮的一局！黑棋以 ${diff} 子優勢拿下勝利，要不要挑戰終極大師模式？`;
      audio.playVictory();
      fx.burstOnCells([18, 21, 27, 28, 35, 36, 42, 45], true);
    } else if (white > black) {
      dom.resultIcon.textContent = "♛";
      dom.resultTitle.textContent = "電腦 AI 獲得勝利";
      const aiName = state.difficulty === "master" ? "終極大師 AI" : "電腦 AI";
      dom.resultComment.textContent = diff >= 20
        ? `${aiName}牢牢掌控邊角與行動力，以 ${diff} 子差距完美收官。`
        : `非常接近的激戰！白棋在關鍵收官階段以 ${diff} 子險勝，再戰一局吧！`;
      audio.playDefeat();
    } else {
      dom.resultIcon.textContent = "⚖";
      dom.resultTitle.textContent = "雙方握手言和";
      dom.resultComment.textContent = "32 比 32 勢均力敵！攻防毫無破綻的精彩對局。";
      audio.playDraw();
    }

    window.setTimeout(() => {
      dom.gameoverModal.classList.add("is-visible");
      dom.gameoverModal.setAttribute("aria-hidden", "false");
    }, 320);
  }

  function hideGameoverModal() {
    dom.gameoverModal.classList.remove("is-visible");
    dom.gameoverModal.setAttribute("aria-hidden", "true");
  }

  // --------------------------------------------------------------------------
  // 悔棋（Undo）與重新開始（Restart）
  // --------------------------------------------------------------------------
  function undoLastTurn() {
    if (state.undoStack.length === 0) return;

    // 取消任何進行中的 AI 運算或動畫計時
    turnToken++;
    currentSearchId++;
    if (state.isAiThinking) {
      initWorker();
    }

    clearHintMarker();
    hintPending = false;
    const snap = state.undoStack.pop();
    state.board = new Int8Array(snap.board);
    state.currentTurn = snap.currentTurn;
    state.lastMove = snap.lastMove;
    state.history = snap.history.map((h) => ({ ...h }));
    state.gameOver = false;
    state.isBusy = false;
    state.legalMovesMap = computeLegalMovesMap(state.board, state.currentTurn);

    hideGameoverModal();
    setAiThinkingUI(false, "已悔棋");
    updateAiTelemetryUI(snap.telemetry);
    renderBoardFull();
    renderHistory();
    updateHudUI();
    showToast("已回退至上一個玩家回合", "↶", 1400);
  }

  function resetGame(showResetToast = false) {
    turnToken++;
    currentSearchId++;
    if (state.isAiThinking) {
      initWorker();
    }

    clearHintMarker();
    hintPending = false;
    state.board = new Int8Array(64);
    // 標準 Othello 初始中央四子交錯：D4白(27)、E4黑(28)、D5黑(35)、E5白(36)
    state.board[27] = WHITE;
    state.board[28] = BLACK;
    state.board[35] = BLACK;
    state.board[36] = WHITE;

    state.currentTurn = BLACK;
    state.isBusy = false;
    state.gameOver = false;
    state.lastMove = -1;
    state.history = [];
    state.undoStack = [];
    state.legalMovesMap = computeLegalMovesMap(state.board, BLACK);

    hideGameoverModal();
    setAiThinkingUI(false, "待命中");
    updateAiTelemetryUI({
      depth: "--",
      nodes: "--",
      evalText: "0.0",
      timeText: "--",
      aiWinPct: 50
    });

    renderBoardFull();
    renderHistory();
    updateHudUI();

    if (showResetToast) {
      showToast("新的一局開始，請黑棋先手落子", "✦", 1500);
    }
  }

  function startGameFromOverlay() {
    if (state.started) return;
    state.started = true;
    audio.init();
    dom.startOverlay.classList.remove("is-visible");
    dom.startOverlay.setAttribute("aria-hidden", "true");
    updateHintButton();
    showToast("對局開始！黑棋先手", "✦", 1600);
  }

  // --------------------------------------------------------------------------
  // 工具列事件綁定（主題、難度、音訊、按鈕）
  // --------------------------------------------------------------------------
  function bindEvents() {
    // 啟動遮罩按鈕（合規啟動 Web Audio AudioContext）
    dom.btnStartGame.addEventListener("click", () => {
      startGameFromOverlay();
    });

    // 提示
    if (dom.btnHint) {
      dom.btnHint.addEventListener("click", requestHint);
    }

    // 難度切換
    dom.difficultySelect.addEventListener("change", (e) => {
      state.difficulty = e.target.value;
      saveSetting("difficulty", state.difficulty);
      updateDifficultyNote();
      const label = state.difficulty === "master" ? "終極大師（預設）" : "一般難度";
      showToast(`已切換 AI 難度：${label}`, "⚙", 1600);
    });

    // 四款主題一鍵切換
    dom.themeSwitcher.addEventListener("click", (e) => {
      const btn = e.target.closest(".theme-btn");
      if (!btn) return;
      applyTheme(btn.dataset.theme);
      saveSetting("theme", btn.dataset.theme);
      audio.playClick();
    });

    // BGM 開關
    dom.btnBgm.addEventListener("click", () => {
      const enabled = audio.toggleBgm();
      dom.btnBgm.classList.toggle("is-on", enabled);
      dom.btnBgm.setAttribute("aria-pressed", String(enabled));
      saveSetting("bgm", enabled ? "1" : "0");
    });

    // SFX 開關
    dom.btnSfx.addEventListener("click", () => {
      const enabled = audio.toggleSfx();
      dom.btnSfx.classList.toggle("is-on", enabled);
      dom.btnSfx.setAttribute("aria-pressed", String(enabled));
      dom.btnSfx.querySelector(".audio-icon").textContent = enabled ? "🔊" : "🔇";
      saveSetting("sfx", enabled ? "1" : "0");
      audio.playClick();
    });

    // 主音量滑桿
    dom.volumeSlider.addEventListener("input", (e) => {
      const val = Number(e.target.value);
      dom.volumeValue.textContent = `${val}%`;
      audio.setMasterVolume(val / 100);
      saveSetting("volume", String(val));
    });

    // 悔棋與重新開始
    dom.btnUndo.addEventListener("click", () => {
      audio.ensureActive();
      undoLastTurn();
    });

    dom.btnRestart.addEventListener("click", () => {
      audio.ensureActive();
      resetGame(true);
    });

    // 結算視窗按鈕
    dom.btnPlayAgain.addEventListener("click", () => {
      audio.ensureActive();
      resetGame(true);
    });

    dom.btnViewBoard.addEventListener("click", () => {
      hideGameoverModal();
    });

    // 鍵盤快捷鍵（Ctrl+Z 悔棋、H 提示、Enter 開始）
    window.addEventListener("keydown", (e) => {
      const key = e.key.toLowerCase();
      if (!state.started && key === "enter") {
        e.preventDefault();
        startGameFromOverlay();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && key === "z") {
        if (!dom.btnUndo.disabled && state.started) {
          e.preventDefault();
          undoLastTurn();
        }
        return;
      }
      if (key === "h" && !e.ctrlKey && !e.metaKey && e.target.tagName !== "SELECT") {
        requestHint();
      }
    });

    // 分頁切回時恢復 AudioContext
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && state.started) audio.ensureActive();
    });
  }

  // --------------------------------------------------------------------------
  // 系統初始化入口
  // --------------------------------------------------------------------------
  // 偏好設定保存（localStorage 可能被封鎖，一律 try/catch）
  function saveSetting(key, value) {
    try {
      window.localStorage.setItem("hw07-othello-" + key, value);
    } catch (err) { /* 忽略 */ }
  }

  function loadSetting(key) {
    try {
      return window.localStorage.getItem("hw07-othello-" + key);
    } catch (err) {
      return null;
    }
  }

  function applyTheme(theme) {
    const valid = ["classic", "babyblue", "japanese", "cyber"];
    if (valid.indexOf(theme) === -1) theme = "classic";
    dom.body.setAttribute("data-theme", theme);
    dom.themeSwitcher.querySelectorAll(".theme-btn").forEach((b) => {
      b.classList.toggle("is-active", b.dataset.theme === theme);
    });
  }

  function restoreSettings() {
    const theme = loadSetting("theme");
    if (theme) applyTheme(theme);

    const difficulty = loadSetting("difficulty");
    if (difficulty === "master" || difficulty === "normal") {
      state.difficulty = difficulty;
      dom.difficultySelect.value = difficulty;
    }

    const volume = loadSetting("volume");
    if (volume !== null && !isNaN(Number(volume))) {
      const v = Math.max(0, Math.min(100, Number(volume)));
      dom.volumeSlider.value = String(v);
      dom.volumeValue.textContent = `${v}%`;
      audio.masterVolume = v / 100;
    }

    if (loadSetting("bgm") === "0") {
      audio.bgmEnabled = false;
      dom.btnBgm.classList.remove("is-on");
      dom.btnBgm.setAttribute("aria-pressed", "false");
    }
    if (loadSetting("sfx") === "0") {
      audio.sfxEnabled = false;
      dom.btnSfx.classList.remove("is-on");
      dom.btnSfx.setAttribute("aria-pressed", "false");
      dom.btnSfx.querySelector(".audio-icon").textContent = "🔇";
    }
  }

  function bootstrap() {
    buildBoardDOM();
    restoreSettings();
    initWorker();
    bindEvents();
    updateDifficultyNote();
    resetGame(false);
  }

  bootstrap();
})();