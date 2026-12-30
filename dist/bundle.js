(() => {
  var __create = Object.create;
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __getProtoOf = Object.getPrototypeOf;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __commonJS = (cb, mod) => function __require() {
    try {
      return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
    } catch (e) {
      throw mod = 0, e;
    }
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
    // If the importer is in node compatibility mode or this is not an ESM
    // file that has been converted to a CommonJS file using a Babel-
    // compatible transform (i.e. "__esModule" has not been set), then set
    // "default" to the CommonJS "module.exports" for node compatibility.
    isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
    mod
  ));

  // ../tmp/pf-build-phaser-shim-qyqv1w/phaser-global-shim.cjs
  var require_phaser_global_shim = __commonJS({
    "../tmp/pf-build-phaser-shim-qyqv1w/phaser-global-shim.cjs"(exports, module) {
      module.exports = globalThis.Phaser;
    }
  });

  // src/main.ts
  var import_phaser5 = __toESM(require_phaser_global_shim());

  // ../opt/pillowfort/web-kit/platform.ts
  var HOST_STORAGE_TIMEOUT_MS = 2e3;
  var timedOutStorages = /* @__PURE__ */ new WeakSet();
  function getPillowfort() {
    return globalThis.pillowfort;
  }
  function callHostStorage(storage, fn) {
    if (timedOutStorages.has(storage)) {
      return Promise.reject(new Error("Host storage timed out"));
    }
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        timedOutStorages.add(storage);
        console.warn(
          "[web-kit] host storage timed out; falling back to localStorage for this session."
        );
        reject(new Error("Host storage timed out"));
      }, HOST_STORAGE_TIMEOUT_MS);
      Promise.resolve().then(fn).then(
        (value) => {
          clearTimeout(timer);
          if (!settled) {
            settled = true;
            resolve(value);
          }
        },
        (err) => {
          clearTimeout(timer);
          if (!settled) {
            settled = true;
            reject(err);
          }
        }
      );
    });
  }
  function readLocalStorage(key, defaultValue) {
    try {
      const raw = globalThis.localStorage?.getItem(key);
      if (raw === null || raw === void 0) return defaultValue;
      return JSON.parse(raw);
    } catch {
      return defaultValue;
    }
  }
  function writeLocalStorage(key, value) {
    try {
      if (value === void 0) {
        globalThis.localStorage?.removeItem(key);
        return;
      }
      const serialized = JSON.stringify(value);
      if (serialized !== void 0) {
        globalThis.localStorage?.setItem(key, serialized);
      }
    } catch {
    }
  }
  async function loadState(key, defaultValue) {
    const storage = getPillowfort()?.storage;
    if (storage?.get) {
      try {
        const value = await callHostStorage(
          storage,
          () => storage.get(key, defaultValue)
        );
        return value === null || value === void 0 ? defaultValue : value;
      } catch {
      }
    }
    return readLocalStorage(key, defaultValue);
  }
  async function saveState(key, value) {
    const storage = getPillowfort()?.storage;
    if (storage?.set) {
      try {
        return await callHostStorage(storage, () => storage.set(key, value));
      } catch {
      }
    }
    writeLocalStorage(key, value);
    return value;
  }

  // ../opt/pillowfort/web-kit/audio.ts
  function clamp01(v) {
    return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
  }
  async function readSavedMute(key) {
    const val = await loadState(key, null);
    return typeof val === "boolean" ? val : null;
  }
  function writeSavedMute(key, muted) {
    void saveState(key, muted);
  }
  function createAudio(options = {}) {
    let bgmVolume = clamp01(options.bgmVolume ?? 0.5);
    let sfxVolume = clamp01(options.sfxVolume ?? 0.8);
    let muted = Boolean(options.muted ?? false);
    const muteStorageKey = options.muteStorageKey;
    const defaultSfxMinGapMs = Math.max(0, options.defaultSfxMinGapMs ?? 40);
    const now = options.now ?? (() => performance.now());
    let ctx = null;
    let masterGain = null;
    let bgmGain = null;
    let sfxGain = null;
    let disposed = false;
    let muteExplicitlySet = false;
    const rawBytes = /* @__PURE__ */ new Map();
    const decoded = /* @__PURE__ */ new Map();
    const pendingLoads = /* @__PURE__ */ new Map();
    const registeredKeys = /* @__PURE__ */ new Set();
    const pendingDecodes = /* @__PURE__ */ new Map();
    const lastSfxAt = /* @__PURE__ */ new Map();
    let currentBgm = null;
    let pendingBgm = null;
    let loadingBgmKey = null;
    let bgmGeneration = 0;
    if (muteStorageKey) {
      void readSavedMute(muteStorageKey).then((saved) => {
        if (!disposed && !muteExplicitlySet && saved !== null) {
          muted = saved;
          syncGains();
        }
      });
    }
    function syncGains() {
      if (masterGain) masterGain.gain.value = muted ? 0 : 1;
      if (bgmGain) bgmGain.gain.value = bgmVolume;
      if (sfxGain) sfxGain.gain.value = sfxVolume;
    }
    function ensureContext() {
      if (disposed) return null;
      if (ctx) return ctx;
      const ctor = options.createContext ?? (() => {
        const AudioCtx = globalThis.AudioContext ?? globalThis.webkitAudioContext;
        if (!AudioCtx) throw new Error("AudioContext unavailable");
        return new AudioCtx();
      });
      try {
        ctx = ctor();
        masterGain = ctx.createGain();
        bgmGain = ctx.createGain();
        sfxGain = ctx.createGain();
        bgmGain.connect(masterGain);
        sfxGain.connect(masterGain);
        masterGain.connect(ctx.destination);
        syncGains();
        return ctx;
      } catch {
        ctx = null;
        return null;
      }
    }
    async function fetchBytes(url) {
      try {
        const res = await fetch(String(url));
        if (!res.ok) return null;
        return await res.arrayBuffer();
      } catch {
        return null;
      }
    }
    async function resolveBuffer(keyOrUrl) {
      if (disposed) return null;
      const cached = decoded.get(keyOrUrl);
      if (cached) return cached;
      const inflight = pendingDecodes.get(keyOrUrl);
      if (inflight) return inflight;
      const task = (async () => {
        try {
          const pendingLoad = pendingLoads.get(keyOrUrl);
          if (pendingLoad) {
            await pendingLoad;
            if (disposed) return null;
            const afterLoad = decoded.get(keyOrUrl);
            if (afterLoad) return afterLoad;
          }
          const audioCtx = ensureContext();
          if (!audioCtx) return null;
          let bytes = rawBytes.get(keyOrUrl);
          if (!bytes) {
            if (registeredKeys.has(keyOrUrl)) return null;
            const fetched = await fetchBytes(keyOrUrl);
            if (!fetched || disposed) return null;
            bytes = fetched;
          }
          const buf = await audioCtx.decodeAudioData(bytes.slice(0));
          if (disposed) return null;
          rawBytes.delete(keyOrUrl);
          decoded.set(keyOrUrl, buf);
          return buf;
        } catch {
          rawBytes.delete(keyOrUrl);
          return null;
        } finally {
          pendingDecodes.delete(keyOrUrl);
        }
      })();
      pendingDecodes.set(keyOrUrl, task);
      return task;
    }
    function stopBgm(fadeMs = 0) {
      bgmGeneration++;
      pendingBgm = null;
      loadingBgmKey = null;
      if (!currentBgm) return;
      const active = currentBgm;
      currentBgm = null;
      try {
        if (fadeMs > 0 && ctx && active.gain.gain.linearRampToValueAtTime) {
          const t = ctx.currentTime;
          active.gain.gain.cancelScheduledValues?.(t);
          active.gain.gain.setValueAtTime?.(active.gain.gain.value, t);
          active.gain.gain.linearRampToValueAtTime(0, t + fadeMs / 1e3);
          active.source.stop(t + fadeMs / 1e3);
        } else {
          active.source.stop();
        }
      } catch {
      }
    }
    function startBgmNow(key, opts, gen) {
      loadingBgmKey = key;
      void resolveBuffer(key).then((buffer) => {
        if (gen === bgmGeneration && loadingBgmKey === key) {
          loadingBgmKey = null;
        }
        if (disposed || gen !== bgmGeneration || !buffer || !ctx || !bgmGain) {
          return;
        }
        if (ctx.state === "suspended") {
          pendingBgm = { key, opts };
          return;
        }
        const source = ctx.createBufferSource();
        const gain = ctx.createGain();
        const targetVol = clamp01(opts.volume ?? 1);
        source.buffer = buffer;
        source.loop = opts.loop ?? true;
        source.connect(gain);
        gain.connect(bgmGain);
        const fadeMs = Math.max(0, opts.fadeMs ?? 0);
        if (fadeMs > 0 && gain.gain.linearRampToValueAtTime) {
          const t = ctx.currentTime;
          gain.gain.setValueAtTime?.(0, t);
          gain.gain.linearRampToValueAtTime(targetVol, t + fadeMs / 1e3);
        } else {
          gain.gain.value = targetVol;
        }
        source.onended = () => {
          if (currentBgm?.source === source) {
            currentBgm = null;
          }
        };
        source.start();
        currentBgm = { key, source, gain };
      });
    }
    function playBgm(keyOrUrl, opts = {}) {
      if (disposed) return;
      if (currentBgm?.key === keyOrUrl || loadingBgmKey === keyOrUrl) return;
      stopBgm(opts.fadeMs ?? 0);
      const gen = ++bgmGeneration;
      const audioCtx = ensureContext();
      if (!audioCtx || audioCtx.state === "suspended") {
        pendingBgm = { key: keyOrUrl, opts };
        return;
      }
      startBgmNow(keyOrUrl, opts, gen);
    }
    async function unlock() {
      if (disposed) return;
      const audioCtx = ensureContext();
      if (!audioCtx) return;
      if (audioCtx.state === "suspended") {
        try {
          await audioCtx.resume();
        } catch {
          return;
        }
      }
      if (audioCtx.state === "running") {
        abort.abort();
        if (pendingBgm && !disposed) {
          const { key, opts } = pendingBgm;
          pendingBgm = null;
          startBgmNow(key, opts, bgmGeneration);
        }
      }
    }
    const abort = new AbortController();
    const win = globalThis.window;
    if (win?.addEventListener) {
      const onGesture = () => {
        void unlock();
      };
      win.addEventListener("pointerdown", onGesture, { signal: abort.signal });
      win.addEventListener("keydown", onGesture, { signal: abort.signal });
    }
    return {
      get context() {
        return ctx;
      },
      get bgmGain() {
        return bgmGain;
      },
      get sfxGain() {
        return sfxGain;
      },
      unlock,
      async load(tracks) {
        if (disposed) return { loaded: [], failed: Object.keys(tracks) };
        const loaded = [];
        const failed = [];
        await Promise.all(
          Object.entries(tracks).map(([key, url]) => {
            registeredKeys.add(key);
            const task = (async () => {
              const bytes = await fetchBytes(url);
              if (!bytes || disposed) {
                failed.push(key);
                return;
              }
              if (ctx) {
                try {
                  const buf = await ctx.decodeAudioData(bytes.slice(0));
                  if (disposed) {
                    failed.push(key);
                    return;
                  }
                  decoded.set(key, buf);
                  loaded.push(key);
                  return;
                } catch {
                  failed.push(key);
                  return;
                }
              }
              rawBytes.set(key, bytes);
              loaded.push(key);
            })();
            const tracked = task.finally(() => {
              if (pendingLoads.get(key) === tracked) {
                pendingLoads.delete(key);
              }
            });
            pendingLoads.set(key, tracked);
            return tracked;
          })
        );
        return { loaded, failed };
      },
      playBgm,
      stopBgm,
      playSfx(keyOrUrl, opts = {}) {
        if (disposed || muted) return;
        const audioCtx = ensureContext();
        if (!audioCtx || audioCtx.state === "suspended" || !sfxGain) return;
        const minGap = opts.minGapMs ?? defaultSfxMinGapMs;
        const t = now();
        const prev = lastSfxAt.get(keyOrUrl);
        if (minGap > 0 && prev !== void 0 && t - prev < minGap) return;
        lastSfxAt.set(keyOrUrl, t);
        void resolveBuffer(keyOrUrl).then((buffer) => {
          if (disposed || muted || !buffer || !ctx || !sfxGain) return;
          const source = ctx.createBufferSource();
          const gain = ctx.createGain();
          source.buffer = buffer;
          const baseRate = opts.rate ?? 1;
          const jitter = opts.jitter ?? 0;
          if (source.playbackRate) {
            source.playbackRate.value = jitter > 0 ? Math.max(0.25, baseRate + (Math.random() * 2 - 1) * jitter) : baseRate;
          }
          gain.gain.value = clamp01(opts.volume ?? 1);
          source.connect(gain);
          gain.connect(sfxGain);
          source.start();
        });
      },
      setMuted(next) {
        muteExplicitlySet = true;
        muted = Boolean(next);
        syncGains();
        if (muteStorageKey) writeSavedMute(muteStorageKey, muted);
      },
      toggleMute() {
        muteExplicitlySet = true;
        muted = !muted;
        syncGains();
        if (muteStorageKey) writeSavedMute(muteStorageKey, muted);
        return muted;
      },
      isMuted: () => muted,
      setBgmVolume(volume) {
        bgmVolume = clamp01(volume);
        syncGains();
      },
      setSfxVolume(volume) {
        sfxVolume = clamp01(volume);
        syncGains();
      },
      dispose() {
        disposed = true;
        stopBgm();
        abort.abort();
        const toClose = ctx;
        ctx = null;
        masterGain = null;
        bgmGain = null;
        sfxGain = null;
        void toClose?.close?.().catch(() => {
        });
      }
    };
  }

  // src/gameAudio.ts
  var GameAudio = class {
    mgr;
    loaded = false;
    bgmWanted = false;
    constructor() {
      this.mgr = createAudio({
        bgmVolume: 0.42,
        sfxVolume: 0.85,
        muteStorageKey: "hanetsuki_muted",
        defaultSfxMinGapMs: 40
      });
    }
    async preload() {
      if (this.loaded) return;
      this.loaded = true;
      await this.mgr.load({
        bgm: "assets/audio/bgm_newyear.mp3",
        hit_good: "assets/audio/sfx_hit_good.wav",
        hit_perfect: "assets/audio/sfx_hit_perfect.wav",
        swing: "assets/audio/sfx_swing.wav",
        miss: "assets/audio/sfx_miss.wav",
        ink_brush: "assets/audio/sfx_ink_brush.wav",
        round_start: "assets/audio/sfx_round_start.wav",
        victory: "assets/audio/sfx_victory.wav",
        defeat: "assets/audio/sfx_defeat.wav",
        ui_click: "assets/audio/sfx_ui_click.wav"
      });
      if (this.bgmWanted) {
        this.mgr.playBgm("bgm", { loop: true, volume: 0.42, fadeMs: 400 });
      }
    }
    unlock() {
      this.mgr.unlock();
      if (this.bgmWanted) {
        this.mgr.playBgm("bgm", { loop: true, volume: 0.42, fadeMs: 300 });
      }
    }
    startBgm() {
      this.bgmWanted = true;
      this.mgr.playBgm("bgm", { loop: true, volume: 0.42, fadeMs: 400 });
    }
    stopBgm() {
      this.bgmWanted = false;
      this.mgr.stopBgm();
    }
    playHit(quality, chargeRatio = 0) {
      if (chargeRatio >= 0.9) {
        this.mgr.playSfx("hit_perfect", { volume: 1, rate: 1.18, jitter: 0.02 });
        this.mgr.playSfx("swing", { volume: 0.72, rate: 1.48, minGapMs: 60 });
        this.mgr.playSfx("ink_brush", { volume: 0.45, rate: 1.42, minGapMs: 80 });
        this.playPowerImpactSynth(1);
      } else if (quality === "perfect" || chargeRatio >= 0.25) {
        this.mgr.playSfx("hit_perfect", {
          volume: 0.95,
          rate: 1.02 + chargeRatio * 0.14,
          jitter: 0.04
        });
        if (chargeRatio >= 0.25) {
          this.mgr.playSfx("swing", { volume: 0.45 + chargeRatio * 0.22, rate: 1.32, minGapMs: 60 });
          this.playPowerImpactSynth(chargeRatio);
        }
      } else {
        this.mgr.playSfx("hit_good", { volume: 0.85, jitter: 0.06 });
      }
    }
    /** Layered low-end thump + crisp air-cut sweep routed into the shared sfxGain bus */
    playPowerImpactSynth(intensity) {
      const ctx = this.mgr.context;
      const bus = this.mgr.sfxGain;
      if (!ctx || !bus || this.mgr.isMuted()) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(165 + intensity * 45, now);
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.16);
      oscGain.gain.setValueAtTime(0.32 * intensity, now);
      oscGain.gain.exponentialRampToValueAtTime(1e-3, now + 0.18);
      osc.connect(oscGain);
      oscGain.connect(bus);
      osc.start(now);
      osc.stop(now + 0.19);
      const len = Math.floor(ctx.sampleRate * 0.22);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.Q.setValueAtTime(2.2, now);
      filter.frequency.setValueAtTime(1800 + intensity * 900, now);
      filter.frequency.exponentialRampToValueAtTime(520, now + 0.21);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.28 * intensity, now);
      nGain.gain.exponentialRampToValueAtTime(1e-3, now + 0.22);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(bus);
      noise.start(now);
      noise.stop(now + 0.23);
    }
    playSwing(type = "normal", chargeRatio = 0) {
      const baseRate = type === "upper" ? 1.24 : 1;
      this.mgr.playSfx("swing", {
        volume: 0.65 + chargeRatio * 0.22,
        rate: baseRate - chargeRatio * 0.12,
        jitter: 0.06
      });
    }
    playChargeMax() {
      this.mgr.playSfx("ui_click", { volume: 0.5, rate: 1.55, minGapMs: 120 });
    }
    playMiss() {
      this.mgr.playSfx("miss", { volume: 0.85 });
    }
    playInkBrush() {
      this.mgr.playSfx("ink_brush", { volume: 0.9 });
    }
    playRoundStart() {
      this.mgr.playSfx("round_start", { volume: 0.85 });
    }
    playVictory() {
      this.mgr.playSfx("victory", { volume: 0.92 });
    }
    playDefeat() {
      this.mgr.playSfx("defeat", { volume: 0.88 });
    }
    playUiClick() {
      this.mgr.playSfx("ui_click", { volume: 0.7 });
    }
    toggleMute() {
      return this.mgr.toggleMute();
    }
    isMuted() {
      return this.mgr.isMuted();
    }
    dispose() {
      this.mgr.dispose();
    }
  };

  // src/scenes/BootScene.ts
  var import_phaser = __toESM(require_phaser_global_shim());
  var BootScene = class extends import_phaser.default.Scene {
    audio;
    constructor() {
      super({ key: "BootScene" });
    }
    init(data) {
      if (data?.audio) {
        this.audio = data.audio;
      } else {
        const regAudio = this.registry.get("audio");
        if (regAudio) {
          this.audio = regAudio;
        }
      }
    }
    preload() {
      const w = this.scale.width;
      const h = this.scale.height;
      const bg = this.add.rectangle(w / 2, h / 2, w, h, 2824724);
      bg.setDepth(0);
      const loadingText = this.add.text(w / 2, h / 2 - 18, "\u65B0\u6625\uFF01\u58A8\u5857\u308A\u7FBD\u5B50\u677F\n\u8AAD\u307F\u8FBC\u307F\u4E2D\u2026", {
        fontFamily: '"Hiragino Kaku Gothic ProN", "Yu Gothic", "IPAPGothic", sans-serif',
        fontSize: "22px",
        color: "#fff4e0",
        align: "center"
      }).setOrigin(0.5);
      const barBg = this.add.rectangle(w / 2, h / 2 + 34, 240, 12, 4927268);
      const barFill = this.add.rectangle(w / 2 - 118, h / 2 + 34, 4, 8, 15224125).setOrigin(0, 0.5);
      this.load.on("progress", (val) => {
        barFill.width = Math.max(4, 236 * val);
      });
      this.load.image("bg_far_sky", "assets/backgrounds/bg_far_sky.png");
      this.load.image("bg_mid_shrine", "assets/backgrounds/bg_mid_shrine.png");
      this.load.image("bg_ground_court", "assets/backgrounds/bg_ground_court.png");
      this.load.image("bg_fg_silhouettes", "assets/backgrounds/bg_fg_silhouettes.png");
      this.load.spritesheet("player_akane", "assets/sprites/player_akane_sheet_4x1.png", {
        frameWidth: 512,
        frameHeight: 512
      });
      this.load.spritesheet("player_akane_scoop", "assets/sprites/player_akane_scoop_2x1.png", {
        frameWidth: 512,
        frameHeight: 512
      });
      this.load.spritesheet("cpu_sumire", "assets/sprites/cpu_sumire_sheet_4x1.png", {
        frameWidth: 512,
        frameHeight: 512
      });
      this.load.spritesheet("cpu_sumire_scoop", "assets/sprites/cpu_sumire_scoop_2x1.png", {
        frameWidth: 512,
        frameHeight: 512
      });
      this.load.image("player_portrait", "assets/sprites/player_portrait.png");
      this.load.image("cpu_portrait", "assets/sprites/cpu_portrait.png");
      this.load.image("hane", "assets/sprites/hane.png");
      this.load.image("ink_brush", "assets/sprites/ink_brush.png");
      this.load.once("complete", () => {
        loadingText.destroy();
        barBg.destroy();
        barFill.destroy();
      });
    }
    create() {
      this.ensureUtilityTextures();
      if (this.audio) {
        void this.audio.preload();
      }
      this.scene.start("HanetsukiScene", { audio: this.audio });
    }
    /**
     * Pre-bake all particle, shadow, ring, trail, and swing-arc textures into GPU memory once
     * so gameplay renders via pure batched WebGL sprites with zero per-frame Graphics tessellation.
     */
    ensureUtilityTextures() {
      if (!this.textures.exists("petal_tex")) {
        const g = this.add.graphics();
        g.fillStyle(16761556, 1);
        g.fillEllipse(16, 16, 20, 12);
        g.fillStyle(16770798, 0.85);
        g.fillEllipse(13, 14, 10, 6);
        g.generateTexture("petal_tex", 32, 32);
        g.destroy();
      }
      if (!this.textures.exists("ink_drop_tex")) {
        const g = this.add.graphics();
        g.fillStyle(1446420, 1);
        g.fillCircle(16, 16, 11);
        g.fillStyle(3023912, 0.7);
        g.fillCircle(13, 13, 4);
        g.generateTexture("ink_drop_tex", 32, 32);
        g.destroy();
      }
      if (!this.textures.exists("spark_tex")) {
        const g = this.add.graphics();
        g.fillStyle(16769405, 0.45);
        g.fillCircle(16, 16, 13);
        g.fillStyle(16769405, 1);
        g.fillCircle(16, 16, 8);
        g.fillStyle(16777215, 0.95);
        g.fillCircle(16, 16, 4);
        g.generateTexture("spark_tex", 32, 32);
        g.destroy();
      }
      if (!this.textures.exists("shadow_tex")) {
        const g = this.add.graphics();
        g.fillStyle(2824722, 0.35);
        g.fillEllipse(64, 16, 120, 26);
        g.fillStyle(1904908, 0.45);
        g.fillEllipse(64, 16, 84, 16);
        g.generateTexture("shadow_tex", 128, 32);
        g.destroy();
      }
      if (!this.textures.exists("timing_ring_tex")) {
        const g = this.add.graphics();
        g.lineStyle(6, 16777215, 1);
        g.strokeCircle(64, 64, 52);
        g.lineStyle(2, 16777215, 0.5);
        g.strokeCircle(64, 64, 44);
        g.generateTexture("timing_ring_tex", 128, 128);
        g.destroy();
      }
      if (!this.textures.exists("trail_dot_tex")) {
        const g = this.add.graphics();
        g.fillStyle(16777215, 0.35);
        g.fillCircle(16, 16, 14);
        g.fillStyle(16777215, 0.9);
        g.fillCircle(16, 16, 8);
        g.generateTexture("trail_dot_tex", 32, 32);
        g.destroy();
      }
      if (!this.textures.exists("wind_streak_tex")) {
        const g = this.add.graphics();
        g.fillStyle(16777215, 0.32);
        g.fillEllipse(64, 12, 122, 14);
        g.fillStyle(16777215, 0.85);
        g.fillEllipse(76, 12, 86, 6);
        g.fillStyle(16777215, 1);
        g.fillEllipse(94, 12, 42, 3);
        g.generateTexture("wind_streak_tex", 128, 24);
        g.destroy();
      }
      if (!this.textures.exists("impact_ring_tex")) {
        const g = this.add.graphics();
        g.lineStyle(12, 16777215, 0.35);
        g.strokeCircle(64, 64, 50);
        g.lineStyle(6, 16777215, 0.95);
        g.strokeCircle(64, 64, 50);
        g.generateTexture("impact_ring_tex", 128, 128);
        g.destroy();
      }
      if (!this.textures.exists("swing_arc_side_tex")) {
        const g = this.add.graphics();
        g.lineStyle(14, 16777215, 0.35);
        g.beginPath();
        g.arc(48, 80, 62, -Math.PI * 0.52, Math.PI * 0.28, false);
        g.strokePath();
        g.lineStyle(7, 16777215, 0.95);
        g.beginPath();
        g.arc(48, 80, 62, -Math.PI * 0.52, Math.PI * 0.28, false);
        g.strokePath();
        g.generateTexture("swing_arc_side_tex", 128, 160);
        g.destroy();
      }
      if (!this.textures.exists("swing_arc_upper_tex")) {
        const g = this.add.graphics();
        const cx = 86;
        const cy = 136;
        const rOuter = 112;
        const rInner = 88;
        const startA = Math.PI * 0.64;
        const endA = -Math.PI * 0.42;
        const steps = 28;
        for (let i = 0; i < steps; i++) {
          const t0 = i / steps;
          const t1 = (i + 1) / steps;
          const a0 = import_phaser.default.Math.Linear(startA, endA, t0);
          const a1 = import_phaser.default.Math.Linear(startA, endA, t1);
          const tMid = (t0 + t1) * 0.5;
          const env = Math.sin(Math.pow(tMid, 0.78) * Math.PI);
          const x0 = cx + Math.cos(a0) * rOuter;
          const y0 = cy + Math.sin(a0) * rOuter;
          const x1 = cx + Math.cos(a1) * rOuter;
          const y1 = cy + Math.sin(a1) * rOuter;
          g.lineStyle(Math.max(2, 34 * env), 16777215, 0.24 * env);
          g.lineBetween(x0, y0, x1, y1);
          g.lineStyle(Math.max(1.5, 18 * env), 16777215, 0.58 * env);
          g.lineBetween(x0, y0, x1, y1);
          g.lineStyle(Math.max(1, 8 * env), 16777215, 0.96 * Math.min(1, env * 1.25));
          g.lineBetween(x0, y0, x1, y1);
        }
        for (let i = 4; i < steps - 1; i++) {
          const t0 = i / steps;
          const t1 = (i + 1) / steps;
          const a0 = import_phaser.default.Math.Linear(startA - 0.08, endA + 0.06, t0);
          const a1 = import_phaser.default.Math.Linear(startA - 0.08, endA + 0.06, t1);
          const tMid = (t0 + t1) * 0.5;
          const env = Math.sin(tMid * Math.PI);
          const x0 = cx + Math.cos(a0) * rInner;
          const y0 = cy + Math.sin(a0) * rInner;
          const x1 = cx + Math.cos(a1) * rInner;
          const y1 = cy + Math.sin(a1) * rInner;
          g.lineStyle(Math.max(1, 5.5 * env), 16777215, 0.65 * env);
          g.lineBetween(x0, y0, x1, y1);
        }
        const tipX = cx + Math.cos(endA) * rOuter;
        const tipY = cy + Math.sin(endA) * rOuter;
        g.fillStyle(16777215, 0.95);
        g.fillCircle(tipX + 6, tipY - 8, 5);
        g.fillStyle(16777215, 0.72);
        g.fillCircle(tipX - 14, tipY - 14, 3.2);
        g.fillCircle(tipX + 18, tipY + 6, 2.8);
        g.generateTexture("swing_arc_upper_tex", 256, 256);
        g.destroy();
      }
    }
  };

  // src/scenes/HanetsukiScene.ts
  var import_phaser4 = __toESM(require_phaser_global_shim());

  // src/inputManager.ts
  var import_phaser2 = __toESM(require_phaser_global_shim());
  var MultiInputManager = class {
    scene;
    keys;
    mode = "mouse";
    targetWorldX = null;
    // Hold/release tracking across all input modalities
    mouseNormalDown = false;
    mouseUpperDown = false;
    kbNormalDown = false;
    kbUpperDown = false;
    touchNormalDown = false;
    touchUpperDown = false;
    padNormalDown = false;
    padUpperDown = false;
    activeHoldType = null;
    queuedReleaseType = null;
    confirmQueued = false;
    menuDirQueued = 0;
    // Gamepad previous button state for edge detection
    prevPadConfirm = false;
    prevPadMenuDir = 0;
    // Touch drag / swipe tracking
    activeTouchId = null;
    touchStartX = 0;
    touchStartY = 0;
    touchMoved = false;
    touchSwipedUp = false;
    touchRightZoneId = null;
    // Callbacks
    onGesture;
    isHudPoint;
    screenToWorldX;
    constructor(scene, onGesture, isHudPoint, screenToWorldX) {
      this.scene = scene;
      this.onGesture = onGesture;
      this.isHudPoint = isHudPoint;
      this.screenToWorldX = screenToWorldX;
      if (window.matchMedia?.("(pointer: coarse)").matches) {
        this.mode = "touch";
      }
      this.scene.input.mouse?.disableContextMenu();
      this.bindKeyboard();
      this.bindPointer();
    }
    bindKeyboard() {
      const kb = this.scene.input.keyboard;
      if (!kb) return;
      this.keys = {
        left: kb.addKey(import_phaser2.default.Input.Keyboard.KeyCodes.LEFT),
        right: kb.addKey(import_phaser2.default.Input.Keyboard.KeyCodes.RIGHT),
        a: kb.addKey(import_phaser2.default.Input.Keyboard.KeyCodes.A),
        d: kb.addKey(import_phaser2.default.Input.Keyboard.KeyCodes.D),
        space: kb.addKey(import_phaser2.default.Input.Keyboard.KeyCodes.SPACE),
        enter: kb.addKey(import_phaser2.default.Input.Keyboard.KeyCodes.ENTER),
        z: kb.addKey(import_phaser2.default.Input.Keyboard.KeyCodes.Z),
        x: kb.addKey(import_phaser2.default.Input.Keyboard.KeyCodes.X),
        shift: kb.addKey(import_phaser2.default.Input.Keyboard.KeyCodes.SHIFT),
        up: kb.addKey(import_phaser2.default.Input.Keyboard.KeyCodes.UP),
        w: kb.addKey(import_phaser2.default.Input.Keyboard.KeyCodes.W)
      };
      kb.on("keydown", (ev) => {
        if (ev.repeat) return;
        this.onGesture();
        const code = ev.code;
        if (code === "ArrowLeft" || code === "KeyA") {
          this.mode = "keyboard";
          this.targetWorldX = null;
          this.menuDirQueued = -1;
        } else if (code === "ArrowRight" || code === "KeyD") {
          this.mode = "keyboard";
          this.targetWorldX = null;
          this.menuDirQueued = 1;
        }
        if (code === "Space" || code === "Enter" || code === "KeyZ") {
          this.mode = "keyboard";
          this.kbNormalDown = true;
          this.activeHoldType = "normal";
          this.confirmQueued = true;
        } else if (code === "KeyX" || code === "ShiftLeft" || code === "ShiftRight" || code === "ArrowUp" || code === "KeyW") {
          this.mode = "keyboard";
          this.kbUpperDown = true;
          this.activeHoldType = "upper";
        }
      });
      kb.on("keyup", (ev) => {
        const code = ev.code;
        if (code === "Space" || code === "Enter" || code === "KeyZ") {
          if (this.kbNormalDown) {
            this.kbNormalDown = false;
            this.releaseHold("normal");
          }
        } else if (code === "KeyX" || code === "ShiftLeft" || code === "ShiftRight" || code === "ArrowUp" || code === "KeyW") {
          if (this.kbUpperDown) {
            this.kbUpperDown = false;
            this.releaseHold("upper");
          }
        }
      });
    }
    bindPointer() {
      this.scene.input.on("pointermove", (p) => {
        if (p.wasTouch) {
          if (this.activeTouchId === p.id && p.isDown) {
            this.mode = "touch";
            const dx = p.x - this.touchStartX;
            const dy = p.y - this.touchStartY;
            if (Math.hypot(dx, dy) > 14) {
              this.touchMoved = true;
            }
            if (!this.touchSwipedUp && dy < -44 && Math.abs(dy) > Math.abs(dx) * 1.15) {
              this.touchSwipedUp = true;
              this.queuedReleaseType = "upper";
            }
            this.targetWorldX = this.screenToWorldX(p.x);
          }
        } else {
          this.mode = "mouse";
          this.targetWorldX = this.screenToWorldX(p.x);
        }
      });
      this.scene.input.on("pointerdown", (p) => {
        this.onGesture();
        if (this.isHudPoint(p.x, p.y)) return;
        if (p.wasTouch) {
          this.mode = "touch";
          if (p.x < this.scene.scale.width * 0.65) {
            this.activeTouchId = p.id;
            this.touchStartX = p.x;
            this.touchStartY = p.y;
            this.touchMoved = false;
            this.touchSwipedUp = false;
            this.targetWorldX = this.screenToWorldX(p.x);
          } else {
            this.touchRightZoneId = p.id;
            this.touchNormalDown = true;
            this.activeHoldType = "normal";
          }
        } else {
          this.mode = "mouse";
          this.targetWorldX = this.screenToWorldX(p.x);
          if (p.rightButtonDown()) {
            this.mouseUpperDown = true;
            this.activeHoldType = "upper";
          } else if (p.leftButtonDown()) {
            this.mouseNormalDown = true;
            this.activeHoldType = "normal";
          }
        }
      });
      this.scene.input.on("pointerup", (p) => {
        if (p.wasTouch) {
          if (this.activeTouchId === p.id) {
            if (!this.touchMoved && !this.touchSwipedUp && !this.isHudPoint(p.x, p.y)) {
              this.queuedReleaseType = "normal";
            }
            this.activeTouchId = null;
          }
          if (this.touchRightZoneId === p.id) {
            this.touchRightZoneId = null;
            if (this.touchNormalDown) {
              this.touchNormalDown = false;
              this.releaseHold("normal");
            }
          }
        } else {
          if (p.button === 2 && this.mouseUpperDown) {
            this.mouseUpperDown = false;
            this.releaseHold("upper");
          } else if (p.button === 0 && this.mouseNormalDown) {
            this.mouseNormalDown = false;
            this.releaseHold("normal");
          } else {
            if (this.mouseUpperDown && !p.rightButtonDown()) {
              this.mouseUpperDown = false;
              this.releaseHold("upper");
            }
            if (this.mouseNormalDown && !p.leftButtonDown()) {
              this.mouseNormalDown = false;
              this.releaseHold("normal");
            }
          }
        }
      });
    }
    releaseHold(type) {
      this.queuedReleaseType = type;
      if (this.activeHoldType === type) {
        const other = type === "normal" ? "upper" : "normal";
        this.activeHoldType = this.isTypeHeld(other) ? other : null;
      }
    }
    isTypeHeld(type) {
      if (type === "normal") {
        return this.mouseNormalDown || this.kbNormalDown || this.touchNormalDown || this.padNormalDown;
      }
      return this.mouseUpperDown || this.kbUpperDown || this.touchUpperDown || this.padUpperDown;
    }
    /** Called by dedicated mobile Swing / Upper buttons (supports hold-to-charge & release) */
    startTouchButtonHold(type) {
      this.onGesture();
      this.mode = "touch";
      if (type === "normal") {
        this.touchNormalDown = true;
      } else {
        this.touchUpperDown = true;
      }
      this.activeHoldType = type;
    }
    endTouchButtonHold(type) {
      if (type === "normal" && this.touchNormalDown) {
        this.touchNormalDown = false;
        this.releaseHold("normal");
      } else if (type === "upper" && this.touchUpperDown) {
        this.touchUpperDown = false;
        this.releaseHold("upper");
      }
    }
    clearHolds() {
      this.mouseNormalDown = false;
      this.mouseUpperDown = false;
      this.kbNormalDown = false;
      this.kbUpperDown = false;
      this.touchNormalDown = false;
      this.touchUpperDown = false;
      this.padNormalDown = false;
      this.padUpperDown = false;
      this.activeHoldType = null;
      this.queuedReleaseType = null;
    }
    poll() {
      let moveAxis = 0;
      if (this.keys) {
        if (this.keys.left.isDown || this.keys.a.isDown) moveAxis -= 1;
        if (this.keys.right.isDown || this.keys.d.isDown) moveAxis += 1;
        if (moveAxis !== 0) {
          this.mode = "keyboard";
          this.targetWorldX = null;
        }
      }
      let padNormalNow = false;
      let padUpperNow = false;
      let padConfirmNow = false;
      let padMenuDir = 0;
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      for (const pad of pads) {
        if (!pad) continue;
        const axisX = pad.axes[0] ?? 0;
        const dLeft = pad.buttons[14]?.pressed ?? false;
        const dRight = pad.buttons[15]?.pressed ?? false;
        let padAxis = 0;
        if (Math.abs(axisX) > 0.18) padAxis = axisX;
        if (dLeft) padAxis = -1;
        if (dRight) padAxis = 1;
        if (padAxis < -0.5) padMenuDir = -1;
        else if (padAxis > 0.5) padMenuDir = 1;
        if (Math.abs(padAxis) > 0.01) {
          moveAxis = padAxis;
          this.mode = "gamepad";
          this.targetWorldX = null;
          this.onGesture();
        }
        if (pad.buttons[0]?.pressed || pad.buttons[2]?.pressed || pad.buttons[5]?.pressed || pad.buttons[7]?.pressed) {
          padNormalNow = true;
          this.mode = "gamepad";
          this.onGesture();
        }
        if (pad.buttons[1]?.pressed || pad.buttons[3]?.pressed || pad.buttons[4]?.pressed || pad.buttons[6]?.pressed) {
          padUpperNow = true;
          this.mode = "gamepad";
          this.onGesture();
        }
        if (pad.buttons[0]?.pressed || pad.buttons[9]?.pressed) {
          padConfirmNow = true;
          this.mode = "gamepad";
          this.onGesture();
        }
      }
      if (padNormalNow && !this.padNormalDown) {
        this.padNormalDown = true;
        this.activeHoldType = "normal";
      } else if (!padNormalNow && this.padNormalDown) {
        this.padNormalDown = false;
        this.releaseHold("normal");
      }
      if (padUpperNow && !this.padUpperDown) {
        this.padUpperDown = true;
        this.activeHoldType = "upper";
      } else if (!padUpperNow && this.padUpperDown) {
        this.padUpperDown = false;
        this.releaseHold("upper");
      }
      if (padConfirmNow && !this.prevPadConfirm) {
        this.confirmQueued = true;
      }
      if (padMenuDir !== 0 && this.prevPadMenuDir === 0) {
        this.menuDirQueued = padMenuDir;
      }
      this.prevPadConfirm = padConfirmNow;
      this.prevPadMenuDir = padMenuDir;
      if (this.activeHoldType && !this.isTypeHeld(this.activeHoldType)) {
        this.activeHoldType = null;
      }
      const frame = {
        moveAxis: import_phaser2.default.Math.Clamp(moveAxis, -1, 1),
        targetWorldX: this.mode === "mouse" || this.mode === "touch" ? this.targetWorldX : null,
        chargeHoldType: this.activeHoldType,
        swingReleaseType: this.queuedReleaseType,
        confirmPressed: this.confirmQueued,
        menuDir: this.menuDirQueued,
        mode: this.mode
      };
      this.queuedReleaseType = null;
      this.confirmQueued = false;
      this.menuDirQueued = 0;
      return frame;
    }
    getMode() {
      return this.mode;
    }
    resetPointerTarget() {
      this.targetWorldX = null;
    }
  };

  // src/inkRenderer.ts
  var import_phaser3 = __toESM(require_phaser_global_shim());
  function buildScribblePaths(type) {
    const paths = [];
    if (type === "cheeks") {
      const centers = [
        { x: -0.44, y: 0.24 },
        { x: 0.44, y: 0.24 }
      ];
      for (const c of centers) {
        const pts = [];
        const steps = 28;
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const angle = t * Math.PI * 4.4;
          const r = 0.03 + t * 0.16;
          pts.push({
            x: c.x + Math.cos(angle) * r,
            y: c.y + Math.sin(angle) * r
          });
        }
        paths.push({ points: pts, widthRatio: 0.065 });
      }
    } else if (type === "mustache") {
      const leftPts = [];
      const rightPts = [];
      const steps = 20;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = -0.02 - t * 0.44;
        const curl = t > 0.72 ? Math.sin((t - 0.72) / 0.28 * Math.PI) * -0.14 : 0;
        const y = 0.34 + Math.sin(t * Math.PI * 0.85) * 0.07 + curl;
        leftPts.push({ x, y });
      }
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = 0.02 + t * 0.44;
        const curl = t > 0.72 ? Math.sin((t - 0.72) / 0.28 * Math.PI) * -0.14 : 0;
        const y = 0.34 + Math.sin(t * Math.PI * 0.85) * 0.07 + curl;
        rightPts.push({ x, y });
      }
      paths.push({ points: leftPts, widthRatio: 0.095 });
      paths.push({ points: rightPts, widthRatio: 0.095 });
    } else if (type === "glasses") {
      const eyeY = -0.03;
      const eyeOffsetX = 0.31;
      const r = 0.23;
      for (const dir of [-1, 1]) {
        const pts = [];
        const steps = 26;
        for (let i = 0; i <= steps; i++) {
          const a = i / steps * Math.PI * 2;
          pts.push({
            x: dir * eyeOffsetX + Math.cos(a) * r,
            y: eyeY + Math.sin(a) * r * 0.92
          });
        }
        paths.push({ points: pts, widthRatio: 0.07 });
      }
      paths.push({
        points: [
          { x: -0.09, y: eyeY - 0.01 },
          { x: 0, y: eyeY - 0.04 },
          { x: 0.09, y: eyeY - 0.01 }
        ],
        widthRatio: 0.07
      });
    } else if (type === "eyebrows") {
      paths.push({
        points: [
          { x: -0.52, y: -0.27 },
          { x: -0.32, y: -0.35 },
          { x: -0.11, y: -0.25 }
        ],
        widthRatio: 0.13
      });
      paths.push({
        points: [
          { x: 0.11, y: -0.25 },
          { x: 0.32, y: -0.35 },
          { x: 0.52, y: -0.27 }
        ],
        widthRatio: 0.13
      });
    } else if (type === "x_mark") {
      paths.push({
        points: [
          { x: -0.2, y: -0.66 },
          { x: 0, y: -0.52 },
          { x: 0.2, y: -0.38 }
        ],
        widthRatio: 0.11
      });
      paths.push({
        points: [
          { x: 0.2, y: -0.66 },
          { x: 0, y: -0.52 },
          { x: -0.2, y: -0.38 }
        ],
        widthRatio: 0.11
      });
      paths.push({
        points: [
          { x: -0.03, y: 0.65 },
          { x: 0.03, y: 0.65 }
        ],
        widthRatio: 0.11
      });
    }
    return paths;
  }
  var PATH_CACHE = /* @__PURE__ */ new Map();
  function getCachedPaths(type) {
    let cached = PATH_CACHE.get(type);
    if (!cached) {
      cached = buildScribblePaths(type);
      PATH_CACHE.set(type, cached);
    }
    return cached;
  }
  function drawScribble(g, type, centerX, centerY, faceRadius, progress = 1, strokeScale = 1) {
    const paths = getCachedPaths(type);
    const clamped = import_phaser3.default.Math.Clamp(progress, 0, 1);
    let totalSegs = 0;
    for (const p of paths) {
      totalSegs += Math.max(1, p.points.length - 1);
    }
    const targetSeg = clamped * totalSegs;
    let segAccum = 0;
    let tip = { x: centerX, y: centerY };
    for (const stroke of paths) {
      const segCount = Math.max(1, stroke.points.length - 1);
      const localProgress = import_phaser3.default.Math.Clamp((targetSeg - segAccum) / segCount, 0, 1);
      segAccum += segCount;
      if (localProgress <= 0) continue;
      const lineWidth = Math.max(1.2, stroke.widthRatio * faceRadius * strokeScale);
      g.lineStyle(lineWidth, 1446420, 0.94);
      const exactIdx = localProgress * segCount;
      const fullCount = Math.floor(exactIdx);
      const frac = exactIdx - fullCount;
      g.beginPath();
      const p0 = stroke.points[0];
      const startX = centerX + p0.x * faceRadius;
      const startY = centerY + p0.y * faceRadius;
      g.moveTo(startX, startY);
      tip = { x: startX, y: startY };
      for (let i = 1; i <= fullCount && i < stroke.points.length; i++) {
        const px = centerX + stroke.points[i].x * faceRadius;
        const py = centerY + stroke.points[i].y * faceRadius;
        g.lineTo(px, py);
        tip = { x: px, y: py };
      }
      if (frac > 0 && fullCount + 1 < stroke.points.length) {
        const a = stroke.points[fullCount];
        const b = stroke.points[fullCount + 1];
        const ix = centerX + import_phaser3.default.Math.Linear(a.x, b.x, frac) * faceRadius;
        const iy = centerY + import_phaser3.default.Math.Linear(a.y, b.y, frac) * faceRadius;
        g.lineTo(ix, iy);
        tip = { x: ix, y: iy };
      }
      g.strokePath();
      g.fillStyle(1446420, 0.94);
      g.fillCircle(startX, startY, lineWidth * 0.5);
      g.fillCircle(tip.x, tip.y, lineWidth * 0.48);
    }
    return tip;
  }
  function drawAllScribbles(g, scribbles, centerX, centerY, faceRadius, strokeScale = 1) {
    for (const s of scribbles) {
      drawScribble(g, s, centerX, centerY, faceRadius, 1, strokeScale);
    }
  }

  // src/types.ts
  var DIFFICULTY_CONFIGS = {
    easy: {
      id: "easy",
      label: "\u304B\u3093\u305F\u3093",
      desc: "\u306E\u3093\u3073\u308A\u30E9\u30EA\u30FC\u5411\u3051",
      cpuBaseSpeed: 360,
      cpuRoundSpeedStep: 20,
      reactionMin: 0.16,
      reactionMax: 0.3,
      baseMissChance: 0.22,
      smashMissBonus: 0.32,
      lobMissBonus: 0.18,
      aimJitter: 46,
      smashRate: 0.12,
      returnFlightMult: 1.12
    },
    normal: {
      id: "normal",
      label: "\u3075\u3064\u3046",
      desc: "\u307B\u3069\u3088\u3044\u771F\u5263\u52DD\u8CA0",
      cpuBaseSpeed: 490,
      cpuRoundSpeedStep: 32,
      reactionMin: 0.08,
      reactionMax: 0.19,
      baseMissChance: 0.09,
      smashMissBonus: 0.24,
      lobMissBonus: 0.15,
      aimJitter: 28,
      smashRate: 0.34,
      returnFlightMult: 1
    },
    hard: {
      id: "hard",
      label: "\u3080\u305A\u304B\u3057\u3044",
      desc: "\u624B\u3054\u308F\u3044\u9054\u4EBA\u3059\u307F\u308C",
      cpuBaseSpeed: 640,
      cpuRoundSpeedStep: 42,
      reactionMin: 0.02,
      reactionMax: 0.09,
      baseMissChance: 0.03,
      smashMissBonus: 0.16,
      lobMissBonus: 0.12,
      aimJitter: 14,
      smashRate: 0.6,
      returnFlightMult: 0.89
    }
  };
  var DIFFICULTY_ORDER = ["easy", "normal", "hard"];
  var SCRIBBLE_CATALOG = [
    { type: "cheeks", label: "\u307B\u3063\u307A\u3050\u308B\u3050\u308B" },
    { type: "mustache", label: "\u304F\u308B\u308A\u3093\u30D2\u30B2" },
    { type: "glasses", label: "\u307E\u308B\u30E1\u30AC\u30CD" },
    { type: "eyebrows", label: "\u3052\u3058\u3052\u3058\u592A\u307E\u3086" },
    { type: "x_mark", label: "\u304A\u3067\u3053\u306B\u300C\xD7\u300D\u5370" }
  ];

  // src/scenes/HanetsukiScene.ts
  var WORLD_W = 2240;
  var WORLD_H = 720;
  var GROUND_Y = 616;
  var CENTER_X = 1120;
  var PLAYER_MIN_X = 180;
  var PLAYER_MAX_X = 1020;
  var CPU_MIN_X = 1220;
  var CPU_MAX_X = 2060;
  var PLAYER_HOME_X = 640;
  var CPU_HOME_X = 1600;
  var PARALLAX_FAR = 0.18;
  var PARALLAX_MID = 0.52;
  var PARALLAX_FG = 1.32;
  var MAX_ROUNDS = 5;
  var HANE_GRAVITY = 540;
  var HANE_AIR_DRAG_X = 0.22;
  var MAX_CHARGE_TIME = 0.72;
  var QUICK_TAP_THRESHOLD = 0.14;
  var TRAIL_POOL_SIZE = 22;
  var GHOST_POOL_SIZE = 4;
  var WIND_POOL_SIZE = 16;
  var BURST_POOL_SIZE = 56;
  var CALLOUT_POOL_SIZE = 6;
  var FONT_DISPLAY = '"Hiragino Mincho ProN", "Yu Mincho", "Hiragino Kaku Gothic ProN", "Yu Gothic", "IPAPGothic", "WenQuanYi Zen Hei", serif';
  var FONT_UI = '"Hiragino Kaku Gothic ProN", "Yu Gothic", "IPAPGothic", "WenQuanYi Zen Hei", sans-serif';
  var CHAR_FRAME_SIZE = 512;
  var CHAR_INK_BASE_RADIUS = 28;
  var AKANE_FACE_ANCHORS = [
    { x: 266, y: 253, rx: 20, ry: 30 },
    // 0: idle
    { x: 286, y: 258, rx: 20, ry: 30 },
    // 1: run
    { x: 253, y: 255, rx: 24, ry: 31 },
    // 2: swing
    { x: 257, y: 250, rx: 24, ry: 31 }
    // 3: flinch
  ];
  var SUMIRE_FACE_ANCHORS = [
    { x: 256, y: 244, rx: 22, ry: 29 },
    // 0: idle
    { x: 232, y: 248, rx: 22, ry: 29 },
    // 1: run
    { x: 267, y: 240, rx: 24, ry: 30 },
    // 2: swing
    { x: 268, y: 238, rx: 24, ry: 30 }
    // 3: flinch
  ];
  var AKANE_SCOOP_FACE_ANCHORS = [
    { x: 305, y: 263, rx: 19, ry: 30 },
    // 0: scoop prep (low crouch)
    { x: 299, y: 235, rx: 19, ry: 30 }
    // 1: scoop follow-through (upward lift)
  ];
  var SUMIRE_SCOOP_FACE_ANCHORS = [
    { x: 220, y: 259, rx: 18, ry: 29 },
    // 0: scoop prep (low crouch)
    { x: 231, y: 226, rx: 20, ry: 30 }
    // 1: scoop follow-through (upward lift)
  ];
  var HanetsukiScene = class extends import_phaser4.default.Scene {
    audio;
    inputMgr;
    // Single-camera GPU architecture: worldRoot is scaled/positioned inside cameras.main,
    // uiRoot renders 1:1 on the same camera with zero dual-camera overhead.
    worldRoot;
    uiRoot;
    worldZoom = 1;
    worldOffsetX = 0;
    worldOffsetY = 0;
    // Dynamic camera pan & parallax layers (zero extra cameras — pure Container X transforms)
    camX = CENTER_X;
    camMinX = CENTER_X;
    camMaxX = CENTER_X;
    farLayer;
    farSkyImage;
    midLayer;
    midShrineImages = [];
    groundImages = [];
    fgLayer;
    fgSilhouetteImages = [];
    // World entities (pure GPU sprites — zero per-frame Graphics tessellation)
    courtMarkings;
    playerSprite;
    cpuSprite;
    playerFaceInkGfx;
    cpuFaceInkGfx;
    playerShadow;
    cpuShadow;
    haneSprite;
    haneShadow;
    timingRingSprite;
    impactRingSprite;
    impactRingTimer = 0;
    impactRingMaxTimer = 0.28;
    impactRingMaxScale = 2.4;
    playerSwingArcSprite;
    cpuSwingArcSprite;
    playerArcTimer = 0;
    playerArcMaxTimer = 0.22;
    playerArcType = "normal";
    playerArcBaseScale = 1;
    playerArcStartX = 0;
    playerArcStartY = 0;
    cpuArcTimer = 0;
    cpuArcMaxTimer = 0.18;
    cpuArcType = "normal";
    cpuArcBaseScale = 1;
    cpuArcStartX = 0;
    cpuArcStartY = 0;
    // Charge gauge (GPU rectangles + label at player's feet)
    chargeContainer;
    chargeBarBg;
    chargeBarFill;
    chargeBarFrame;
    chargeMaxLabel;
    // Pooled GPU sprites (zero runtime allocation / GC spikes)
    haneTrailSprites = [];
    haneGhostSprites = [];
    haneTrailPoints = [];
    windPool = [];
    haneWindEmitTimer = 0;
    petals = [];
    fgPetals = [];
    calloutPool = [];
    burstPool = [];
    // Off-screen indicators (CPU & high-lob shuttlecock)
    cpuOffscreenContainer;
    cpuOffscreenBg;
    cpuOffscreenPortrait;
    cpuOffscreenArrow;
    cpuOffscreenLabel;
    haneOffscreenContainer;
    haneOffscreenBg;
    haneOffscreenIcon;
    // Match state
    screen = "title";
    difficulty = "normal";
    paused = false;
    round = 1;
    playerScore = 0;
    cpuScore = 0;
    rally = 0;
    nextServer = "player";
    playerScribbles = [];
    cpuScribbles = [];
    // Character kinematics
    playerX = PLAYER_HOME_X;
    playerVx = 0;
    playerSwingTimer = 0;
    playerSwingDuration = 0.26;
    playerSwingActive = 0;
    playerSwingCooldown = 0;
    playerSwingHitUsed = false;
    playerSwingType = "normal";
    playerSwingPower = 0;
    // 0..1 charge power of current swing
    playerFlinchTimer = 0;
    // Charge state
    isCharging = false;
    chargeType = "normal";
    chargeTime = 0;
    chargeMaxNotified = false;
    chargeSparkTimer = 0;
    cpuX = CPU_HOME_X;
    cpuVx = 0;
    cpuSwingTimer = 0;
    cpuSwingDuration = 0.26;
    cpuSwingType = "normal";
    cpuSwingActive = 0;
    cpuSwingCooldown = 0;
    cpuSwingHitUsed = false;
    cpuFlinchTimer = 0;
    cpuTargetX = CPU_HOME_X;
    cpuReactionDelay = 0;
    cpuMissBias = 0;
    // Shuttlecock kinematics
    haneX = PLAYER_HOME_X + 58;
    haneY = 420;
    haneVx = 0;
    haneVy = 0;
    haneGravityMult = 1;
    haneDragMult = 1;
    haneActive = false;
    haneLastHitter = "player";
    haneIsSmash = false;
    haneIsPower = false;
    haneIsLob = false;
    // Round phase & timing
    serveTimer = 0;
    hitStopTimer = 0;
    shakeTimer = 0;
    shakeMaxTimer = 0.16;
    shakeIntensity = 0;
    elapsedTime = 0;
    // Penalty animation state
    penaltyLoser = "player";
    penaltyScribble;
    penaltyTimer = 0;
    penaltyBrushPlayed = false;
    penaltyDone = false;
    penaltyOldInkDirty = true;
    penaltyNewInkFinished = false;
    // UI Containers
    hudContainer;
    hudBg;
    hudRoundText;
    hudRallyText;
    hudPlayerScoreText;
    hudCpuScoreText;
    hudPlayerName;
    hudCpuName;
    hudPlayerPortrait;
    hudCpuPortrait;
    hudPlayerInkGfx;
    hudCpuInkGfx;
    hudHintBg;
    hudHintText;
    // Mute button (top-right)
    muteBtnContainer;
    muteBtnBg;
    muteBtnText;
    muteBtnRect = new import_phaser4.default.Geom.Rectangle(0, 0, 48, 48);
    // Touch buttons (bottom-right: normal swing + upper lob swing, both support hold-to-charge)
    touchSwingContainer;
    touchSwingBg;
    touchSwingText;
    touchSwingRect = new import_phaser4.default.Geom.Rectangle(0, 0, 84, 84);
    touchSwingPointerId = null;
    touchUpperContainer;
    touchUpperBg;
    touchUpperText;
    touchUpperRect = new import_phaser4.default.Geom.Rectangle(0, 0, 76, 76);
    touchUpperPointerId = null;
    // Center banner (round start / point scored)
    bannerContainer;
    bannerBg;
    bannerText;
    bannerTimer = 0;
    // Title overlay
    titleContainer;
    lastTitleLayoutKey = "";
    titleStartBtnRect = new import_phaser4.default.Geom.Rectangle(0, 0, 260, 64);
    titleDiffBtnRects = {
      easy: new import_phaser4.default.Geom.Rectangle(0, 0, 100, 44),
      normal: new import_phaser4.default.Geom.Rectangle(0, 0, 100, 44),
      hard: new import_phaser4.default.Geom.Rectangle(0, 0, 100, 44)
    };
    // Penalty overlay
    penaltyContainer;
    penaltyPortrait;
    penaltyOldInkGfx;
    penaltyNewInkGfx;
    penaltyBrush;
    penaltyTitleText;
    penaltyDescText;
    penaltyContinueText;
    penaltyPortraitSize = 230;
    penaltyPortraitY = 12;
    // Result overlay
    resultContainer;
    resultReplayBtnRect = new import_phaser4.default.Geom.Rectangle(0, 0, 260, 62);
    resultTitleBtnRect = new import_phaser4.default.Geom.Rectangle(0, 0, 140, 44);
    constructor() {
      super({ key: "HanetsukiScene" });
    }
    init(data) {
      if (data?.audio) {
        this.audio = data.audio;
      } else if (!this.audio) {
        this.audio = new GameAudio();
        void this.audio.preload();
      }
      this.screen = "title";
      this.difficulty = "normal";
      this.paused = false;
      this.round = 1;
      this.playerScore = 0;
      this.cpuScore = 0;
      this.rally = 0;
      this.playerScribbles = [];
      this.cpuScribbles = [];
      this.midShrineImages = [];
      this.groundImages = [];
      this.fgSilhouetteImages = [];
      this.petals = [];
      this.fgPetals = [];
      this.calloutPool = [];
      this.burstPool = [];
      this.windPool = [];
      this.haneTrailSprites = [];
      this.haneGhostSprites = [];
      this.haneTrailPoints = [];
      this.elapsedTime = 0;
      this.camX = CENTER_X;
      this.playerX = PLAYER_HOME_X;
      this.cpuX = CPU_HOME_X;
      this.cpuTargetX = CPU_HOME_X;
      this.cpuMissBias = 0;
      this.haneGravityMult = 1;
      this.haneDragMult = 1;
      this.isCharging = false;
      this.chargeTime = 0;
      this.chargeMaxNotified = false;
      this.playerArcTimer = 0;
      this.playerArcType = "normal";
      this.cpuArcTimer = 0;
      this.cpuArcType = "normal";
      this.cpuSwingType = "normal";
      this.cpuSwingDuration = 0.26;
      this.impactRingTimer = 0;
      this.haneWindEmitTimer = 0;
      this.touchSwingPointerId = null;
      this.touchUpperPointerId = null;
      this.lastTitleLayoutKey = "";
    }
    create() {
      this.worldRoot = this.add.container(0, 0);
      this.uiRoot = this.add.container(0, 0);
      this.cameras.main.setScroll(0, 0);
      this.cameras.main.setZoom(1);
      this.buildWorld();
      this.buildHud();
      this.buildBanner();
      this.buildTitleOverlay();
      this.buildPenaltyOverlay();
      this.buildResultOverlay();
      this.uiRoot.bringToTop(this.muteBtnContainer);
      this.inputMgr = new MultiInputManager(
        this,
        () => {
          this.audio.unlock();
        },
        (sx, sy) => this.isPointOnHudControl(sx, sy),
        (sx) => (sx - this.worldOffsetX) / Math.max(this.worldZoom, 1e-3)
      );
      this.layoutAll(this.scale.width, this.scale.height);
      const onResize = (gameSize) => {
        this.layoutAll(gameSize.width, gameSize.height);
      };
      this.scale.on("resize", onResize);
      const onVisibility = () => {
        if (document.hidden) {
          this.inputMgr?.clearHolds();
          this.cancelCharge();
        }
      };
      document.addEventListener("visibilitychange", onVisibility);
      this.events.once("shutdown", () => {
        this.scale.off("resize", onResize);
        document.removeEventListener("visibilitychange", onVisibility);
      });
      this.setScreen("title");
      this.registerWindowHandle();
    }
    buildWorld() {
      this.farLayer = this.add.container(0, 0);
      this.farSkyImage = this.add.image(CENTER_X, 195, "bg_far_sky");
      this.farSkyImage.setDisplaySize(1920, 960);
      this.farLayer.add(this.farSkyImage);
      this.worldRoot.add(this.farLayer);
      this.midLayer = this.add.container(0, 0);
      const midTileW = 1280;
      const midTileH = 640;
      for (let i = 0; i < 3; i++) {
        const mx = CENTER_X + (i - 1) * midTileW;
        const midImg = this.add.image(mx, 228, "bg_mid_shrine");
        midImg.setDisplaySize(midTileW, midTileH);
        this.midLayer.add(midImg);
        this.midShrineImages.push(midImg);
      }
      this.worldRoot.add(this.midLayer);
      const groundTileW = 1560;
      const groundTileH = 780;
      for (let i = 0; i < 2; i++) {
        const gx = CENTER_X + (i === 0 ? -groundTileW / 2 : groundTileW / 2);
        const gImg = this.add.image(gx, 344, "bg_ground_court");
        gImg.setDisplaySize(groundTileW, groundTileH);
        this.worldRoot.add(gImg);
        this.groundImages.push(gImg);
      }
      this.courtMarkings = this.add.graphics();
      this.drawCourtMarkings();
      this.worldRoot.add(this.courtMarkings);
      this.playerShadow = this.add.image(this.playerX, GROUND_Y + 4, "shadow_tex");
      this.playerShadow.setDisplaySize(96, 24);
      this.cpuShadow = this.add.image(this.cpuX, GROUND_Y + 4, "shadow_tex");
      this.cpuShadow.setDisplaySize(96, 24);
      this.haneShadow = this.add.image(this.haneX, GROUND_Y + 4, "shadow_tex");
      this.haneShadow.setDisplaySize(38, 12);
      this.haneShadow.setVisible(false);
      this.worldRoot.add([this.playerShadow, this.cpuShadow, this.haneShadow]);
      this.timingRingSprite = this.add.image(this.haneX, this.haneY, "timing_ring_tex");
      this.timingRingSprite.setVisible(false);
      this.impactRingSprite = this.add.image(0, 0, "impact_ring_tex");
      this.impactRingSprite.setVisible(false);
      this.worldRoot.add([this.timingRingSprite, this.impactRingSprite]);
      for (let i = 0; i < TRAIL_POOL_SIZE; i++) {
        const dot = this.add.image(0, 0, "trail_dot_tex");
        dot.setVisible(false);
        this.worldRoot.add(dot);
        this.haneTrailSprites.push(dot);
      }
      for (let i = 0; i < GHOST_POOL_SIZE; i++) {
        const ghost = this.add.image(0, 0, "hane");
        ghost.setScale(0.24);
        ghost.setVisible(false);
        this.worldRoot.add(ghost);
        this.haneGhostSprites.push(ghost);
      }
      for (let i = 0; i < WIND_POOL_SIZE; i++) {
        const sp = this.add.image(0, 0, "wind_streak_tex");
        sp.setVisible(false);
        this.worldRoot.add(sp);
        this.windPool.push({
          sprite: sp,
          active: false,
          vx: 0,
          vy: 0,
          life: 0,
          maxLife: 0.25,
          startScaleX: 1,
          startScaleY: 1
        });
      }
      this.playerSprite = this.add.sprite(this.playerX, GROUND_Y, "player_akane", 0);
      this.playerSprite.setOrigin(0.45, 0.99);
      this.playerSprite.setScale(0.66);
      this.playerFaceInkGfx = this.add.graphics();
      this.playerFaceInkGfx.setVisible(false);
      this.cpuSprite = this.add.sprite(this.cpuX, GROUND_Y, "cpu_sumire", 0);
      this.cpuSprite.setOrigin(0.55, 0.99);
      this.cpuSprite.setScale(0.66);
      this.cpuFaceInkGfx = this.add.graphics();
      this.cpuFaceInkGfx.setVisible(false);
      this.playerSwingArcSprite = this.add.image(this.playerX + 52, GROUND_Y - 118, "swing_arc_side_tex");
      this.playerSwingArcSprite.setVisible(false);
      this.cpuSwingArcSprite = this.add.image(this.cpuX - 52, GROUND_Y - 118, "swing_arc_side_tex");
      this.cpuSwingArcSprite.setFlipX(true);
      this.cpuSwingArcSprite.setVisible(false);
      this.haneSprite = this.add.image(this.haneX, this.haneY, "hane");
      this.haneSprite.setScale(0.24);
      this.haneSprite.setVisible(false);
      this.worldRoot.add([
        this.playerSprite,
        this.playerFaceInkGfx,
        this.cpuSprite,
        this.cpuFaceInkGfx,
        this.playerSwingArcSprite,
        this.cpuSwingArcSprite,
        this.haneSprite
      ]);
      this.chargeContainer = this.add.container(this.playerX, GROUND_Y + 28);
      const barW = 104;
      const barH = 12;
      this.chargeBarBg = this.add.rectangle(0, 0, barW + 4, barH + 4, 2494477, 0.88);
      this.chargeBarFill = this.add.rectangle(-barW / 2, 0, barW, barH, 16769126, 1).setOrigin(0, 0.5);
      this.chargeBarFrame = this.add.rectangle(0, 0, barW + 4, barH + 4).setStrokeStyle(2, 16768901, 0.95);
      this.chargeMaxLabel = this.add.text(0, -16, "MAX\uFF01", {
        fontFamily: FONT_DISPLAY,
        fontSize: "15px",
        fontStyle: "bold",
        color: "#ffe86b",
        stroke: "#5a120a",
        strokeThickness: 4
      }).setOrigin(0.5);
      this.chargeMaxLabel.setVisible(false);
      this.chargeContainer.add([
        this.chargeBarBg,
        this.chargeBarFill,
        this.chargeBarFrame,
        this.chargeMaxLabel
      ]);
      this.chargeContainer.setVisible(false);
      this.worldRoot.add(this.chargeContainer);
      for (let i = 0; i < BURST_POOL_SIZE; i++) {
        const sp = this.add.image(0, 0, "spark_tex");
        sp.setVisible(false);
        this.worldRoot.add(sp);
        this.burstPool.push({
          sprite: sp,
          active: false,
          vx: 0,
          vy: 0,
          gravity: 340,
          life: 0,
          maxLife: 0.4,
          startScale: 1
        });
      }
      for (let i = 0; i < CALLOUT_POOL_SIZE; i++) {
        const txt = this.add.text(0, 0, "\u30AB\u30FC\u30F3\uFF01", {
          fontFamily: FONT_DISPLAY,
          fontSize: "26px",
          fontStyle: "bold",
          color: "#fff5dc",
          stroke: "#3a120d",
          strokeThickness: 5
        }).setOrigin(0.5).setVisible(false);
        this.worldRoot.add(txt);
        this.calloutPool.push({
          text: txt,
          active: false,
          vy: -65,
          life: 0,
          maxLife: 0.65
        });
      }
      for (let i = 0; i < 12; i++) {
        const sp = this.add.image(
          import_phaser4.default.Math.Between(0, WORLD_W),
          import_phaser4.default.Math.Between(0, WORLD_H),
          "petal_tex"
        );
        sp.setScale(import_phaser4.default.Math.FloatBetween(0.45, 0.8));
        sp.setAlpha(import_phaser4.default.Math.FloatBetween(0.45, 0.78));
        this.worldRoot.add(sp);
        this.petals.push({
          sprite: sp,
          vx: import_phaser4.default.Math.FloatBetween(-26, -10),
          vy: import_phaser4.default.Math.FloatBetween(18, 40),
          rotSpeed: import_phaser4.default.Math.FloatBetween(-1.3, 1.3),
          swayPhase: import_phaser4.default.Math.FloatBetween(0, Math.PI * 2)
        });
      }
      this.fgLayer = this.add.container(0, 0);
      const fgTileW = 1600;
      const fgTileH = 800;
      for (let i = 0; i < 3; i++) {
        const fx = CENTER_X + (i - 1) * fgTileW;
        const fgImg = this.add.image(fx, 365, "bg_fg_silhouettes");
        fgImg.setDisplaySize(fgTileW, fgTileH);
        fgImg.setAlpha(0.92);
        this.fgLayer.add(fgImg);
        this.fgSilhouetteImages.push(fgImg);
      }
      for (let i = 0; i < 6; i++) {
        const sp = this.add.image(
          import_phaser4.default.Math.Between(-200, WORLD_W + 200),
          import_phaser4.default.Math.Between(0, WORLD_H),
          "petal_tex"
        );
        sp.setScale(import_phaser4.default.Math.FloatBetween(1, 1.45));
        sp.setAlpha(import_phaser4.default.Math.FloatBetween(0.55, 0.85));
        this.fgLayer.add(sp);
        this.fgPetals.push({
          sprite: sp,
          vx: import_phaser4.default.Math.FloatBetween(-42, -22),
          vy: import_phaser4.default.Math.FloatBetween(30, 56),
          rotSpeed: import_phaser4.default.Math.FloatBetween(-2, 2),
          swayPhase: import_phaser4.default.Math.FloatBetween(0, Math.PI * 2)
        });
      }
      this.worldRoot.add(this.fgLayer);
    }
    drawCourtMarkings() {
      const g = this.courtMarkings;
      g.clear();
      const leftEdge = PLAYER_MIN_X - 45;
      const rightEdge = CPU_MAX_X + 45;
      g.lineStyle(3, 16774108, 0.6);
      g.lineBetween(leftEdge, GROUND_Y + 6, rightEdge, GROUND_Y + 6);
      g.lineStyle(2.5, 16774108, 0.48);
      g.lineBetween(leftEdge, GROUND_Y - 2, leftEdge, GROUND_Y + 14);
      g.lineBetween(rightEdge, GROUND_Y - 2, rightEdge, GROUND_Y + 14);
      for (let dx = 280; dx <= 840; dx += 280) {
        g.lineStyle(2, 16771266, 0.35);
        g.lineBetween(CENTER_X - dx, GROUND_Y + 1, CENTER_X - dx, GROUND_Y + 11);
        g.lineBetween(CENTER_X + dx, GROUND_Y + 1, CENTER_X + dx, GROUND_Y + 11);
      }
      g.fillStyle(14235689, 0.88);
      g.fillRoundedRect(CENTER_X - 6, GROUND_Y - 14, 12, 28, 4);
      g.fillStyle(16775404, 0.95);
      g.fillRect(CENTER_X - 6, GROUND_Y - 4, 12, 8);
    }
    buildHud() {
      this.hudContainer = this.add.container(0, 0);
      this.uiRoot.add(this.hudContainer);
      this.hudBg = this.add.graphics();
      this.hudContainer.add(this.hudBg);
      this.hudPlayerPortrait = this.add.image(0, 0, "player_portrait");
      this.hudCpuPortrait = this.add.image(0, 0, "cpu_portrait");
      this.hudPlayerInkGfx = this.add.graphics();
      this.hudCpuInkGfx = this.add.graphics();
      this.hudPlayerName = this.add.text(0, 0, "\u3042\u304B\u306D", {
        fontFamily: FONT_UI,
        fontSize: "15px",
        fontStyle: "bold",
        color: "#ffe8d6"
      }).setOrigin(0, 0.5);
      this.hudCpuName = this.add.text(0, 0, "\u3059\u307F\u308C", {
        fontFamily: FONT_UI,
        fontSize: "15px",
        fontStyle: "bold",
        color: "#e5dcff"
      }).setOrigin(1, 0.5);
      this.hudPlayerScoreText = this.add.text(0, 0, "0", {
        fontFamily: FONT_DISPLAY,
        fontSize: "30px",
        fontStyle: "bold",
        color: "#ffdf85",
        stroke: "#3c1410",
        strokeThickness: 4
      }).setOrigin(0.5);
      this.hudCpuScoreText = this.add.text(0, 0, "0", {
        fontFamily: FONT_DISPLAY,
        fontSize: "30px",
        fontStyle: "bold",
        color: "#ffdf85",
        stroke: "#1e163a",
        strokeThickness: 4
      }).setOrigin(0.5);
      this.hudRoundText = this.add.text(0, 0, "\u7B2C1\u6226 / \u51685\u6226", {
        fontFamily: FONT_UI,
        fontSize: "15px",
        fontStyle: "bold",
        color: "#fff6e3"
      }).setOrigin(0.5);
      this.hudRallyText = this.add.text(0, 0, "\u30E9\u30EA\u30FC 0", {
        fontFamily: FONT_UI,
        fontSize: "13px",
        color: "#ffd996"
      }).setOrigin(0.5);
      this.hudHintBg = this.add.graphics();
      this.hudHintText = this.add.text(0, 0, "", {
        fontFamily: FONT_UI,
        fontSize: "14px",
        color: "#fff6e8",
        align: "center"
      }).setOrigin(0.5);
      this.hudContainer.add([
        this.hudPlayerPortrait,
        this.hudPlayerInkGfx,
        this.hudCpuPortrait,
        this.hudCpuInkGfx,
        this.hudPlayerName,
        this.hudCpuName,
        this.hudPlayerScoreText,
        this.hudCpuScoreText,
        this.hudRoundText,
        this.hudRallyText,
        this.hudHintBg,
        this.hudHintText
      ]);
      this.cpuOffscreenContainer = this.add.container(0, 0);
      this.cpuOffscreenBg = this.add.graphics();
      this.cpuOffscreenBg.fillStyle(2955332, 0.9);
      this.cpuOffscreenBg.fillCircle(0, 0, 26);
      this.cpuOffscreenBg.lineStyle(3, 16767357, 1);
      this.cpuOffscreenBg.strokeCircle(0, 0, 26);
      this.cpuOffscreenPortrait = this.add.image(0, 0, "cpu_portrait");
      this.cpuOffscreenPortrait.setDisplaySize(44, 44);
      this.cpuOffscreenArrow = this.add.text(30, 0, "\u25B6", {
        fontFamily: FONT_UI,
        fontSize: "18px",
        fontStyle: "bold",
        color: "#ffe47a",
        stroke: "#2d1844",
        strokeThickness: 4
      }).setOrigin(0.5);
      this.cpuOffscreenLabel = this.add.text(0, 34, "\u3059\u307F\u308C", {
        fontFamily: FONT_UI,
        fontSize: "12px",
        fontStyle: "bold",
        color: "#efe5ff",
        stroke: "#241236",
        strokeThickness: 4
      }).setOrigin(0.5);
      this.cpuOffscreenContainer.add([
        this.cpuOffscreenBg,
        this.cpuOffscreenPortrait,
        this.cpuOffscreenArrow,
        this.cpuOffscreenLabel
      ]);
      this.cpuOffscreenContainer.setVisible(false);
      this.uiRoot.add(this.cpuOffscreenContainer);
      this.haneOffscreenContainer = this.add.container(0, 0);
      this.haneOffscreenBg = this.add.graphics();
      this.haneOffscreenBg.fillStyle(3807252, 0.86);
      this.haneOffscreenBg.fillCircle(0, 0, 18);
      this.haneOffscreenBg.lineStyle(2.5, 9367807, 1);
      this.haneOffscreenBg.strokeCircle(0, 0, 18);
      this.haneOffscreenIcon = this.add.image(0, 0, "hane");
      this.haneOffscreenIcon.setScale(0.11);
      this.haneOffscreenContainer.add([this.haneOffscreenBg, this.haneOffscreenIcon]);
      this.haneOffscreenContainer.setVisible(false);
      this.uiRoot.add(this.haneOffscreenContainer);
      this.muteBtnContainer = this.add.container(0, 0);
      this.muteBtnBg = this.add.graphics();
      this.muteBtnText = this.add.text(0, 0, "\u97F3ON", {
        fontFamily: FONT_UI,
        fontSize: "13px",
        fontStyle: "bold",
        color: "#ffe8b8"
      }).setOrigin(0.5);
      this.muteBtnContainer.add([this.muteBtnBg, this.muteBtnText]);
      this.uiRoot.add(this.muteBtnContainer);
      this.touchSwingContainer = this.add.container(0, 0);
      this.touchSwingBg = this.add.graphics();
      this.touchSwingText = this.add.text(0, 0, "\u6253\u3064\uFF01\n(\u9577\u62BC\u3057)", {
        fontFamily: FONT_DISPLAY,
        fontSize: "16px",
        fontStyle: "bold",
        color: "#fff9ee",
        stroke: "#5a1610",
        strokeThickness: 4,
        align: "center"
      }).setOrigin(0.5);
      this.touchSwingContainer.add([this.touchSwingBg, this.touchSwingText]);
      this.uiRoot.add(this.touchSwingContainer);
      this.touchUpperContainer = this.add.container(0, 0);
      this.touchUpperBg = this.add.graphics();
      this.touchUpperText = this.add.text(0, 0, "\u3059\u304F\u3044\n\u4E0A\u3052", {
        fontFamily: FONT_DISPLAY,
        fontSize: "15px",
        fontStyle: "bold",
        color: "#eef9ff",
        stroke: "#16344a",
        strokeThickness: 4,
        align: "center"
      }).setOrigin(0.5);
      this.touchUpperContainer.add([this.touchUpperBg, this.touchUpperText]);
      this.uiRoot.add(this.touchUpperContainer);
      this.input.on("pointerdown", (p) => {
        if (this.muteBtnRect.contains(p.x, p.y)) {
          this.audio.unlock();
          const muted = this.audio.toggleMute();
          this.muteBtnText.setText(muted ? "\u97F3OFF" : "\u97F3ON");
          return;
        }
        if (this.screen === "playing" && this.touchSwingContainer.visible) {
          if (this.touchSwingRect.contains(p.x, p.y)) {
            this.touchSwingPointerId = p.id;
            this.inputMgr.startTouchButtonHold("normal");
            return;
          }
          if (this.touchUpperRect.contains(p.x, p.y)) {
            this.touchUpperPointerId = p.id;
            this.inputMgr.startTouchButtonHold("upper");
            return;
          }
        }
        if (this.screen === "title") {
          for (const diff of DIFFICULTY_ORDER) {
            if (this.titleDiffBtnRects[diff].contains(p.x, p.y)) {
              this.audio.unlock();
              this.setDifficulty(diff);
              this.audio.playUiClick();
              return;
            }
          }
          if (this.titleStartBtnRect.contains(p.x, p.y)) {
            this.audio.unlock();
            this.audio.playUiClick();
            this.startMatch();
            return;
          }
        }
        if (this.screen === "gameover") {
          if (this.resultReplayBtnRect.contains(p.x, p.y)) {
            this.audio.unlock();
            this.audio.playUiClick();
            this.startMatch();
            return;
          }
          if (this.resultTitleBtnRect.contains(p.x, p.y)) {
            this.audio.unlock();
            this.audio.playUiClick();
            this.setScreen("title");
            return;
          }
        }
        if (this.screen === "penalty" && this.penaltyDone) {
          this.audio.playUiClick();
          this.advanceAfterPenalty();
        }
      });
      this.input.on("pointerup", (p) => {
        if (this.touchSwingPointerId === p.id) {
          this.touchSwingPointerId = null;
          this.inputMgr.endTouchButtonHold("normal");
        }
        if (this.touchUpperPointerId === p.id) {
          this.touchUpperPointerId = null;
          this.inputMgr.endTouchButtonHold("upper");
        }
      });
    }
    buildBanner() {
      this.bannerContainer = this.add.container(0, 0);
      this.bannerBg = this.add.graphics();
      this.bannerText = this.add.text(0, 0, "", {
        fontFamily: FONT_DISPLAY,
        fontSize: "36px",
        fontStyle: "bold",
        color: "#fff9ed",
        stroke: "#5e1410",
        strokeThickness: 6,
        align: "center"
      }).setOrigin(0.5);
      this.bannerContainer.add([this.bannerBg, this.bannerText]);
      this.bannerContainer.setVisible(false);
      this.uiRoot.add(this.bannerContainer);
    }
    buildTitleOverlay() {
      this.titleContainer = this.add.container(0, 0);
      this.uiRoot.add(this.titleContainer);
    }
    setDifficulty(diff) {
      if (this.difficulty === diff) return;
      this.difficulty = diff;
      if (this.screen === "title") {
        this.rebuildTitleOverlay(this.scale.width, this.scale.height);
      }
      this.updateHudTexts();
    }
    rebuildTitleOverlay(w, h) {
      const rw = Math.round(w);
      const rh = Math.round(h);
      const layoutKey = `${rw}x${rh}:${this.difficulty}`;
      if (this.lastTitleLayoutKey === layoutKey && this.titleContainer.length > 0) {
        return;
      }
      this.lastTitleLayoutKey = layoutKey;
      this.titleContainer.removeAll(true);
      const isNarrow = rw < 560;
      const isShort = rh < 480;
      const backdrop = this.add.graphics();
      backdrop.fillStyle(2035210, 0.36);
      backdrop.fillRect(0, 0, rw, rh);
      this.titleContainer.add(backdrop);
      const cardW = Math.round(Math.min(rw - 28, isNarrow ? 364 : 590));
      const cardH = Math.round(isShort ? Math.min(rh - 18, 360) : isNarrow ? 470 : 448);
      const cx = Math.round(rw / 2);
      const cy = Math.round(rh / 2);
      const topY = Math.round(cy - cardH / 2);
      const card = this.add.graphics();
      card.fillStyle(3806225, 0.93);
      card.fillRoundedRect(cx - cardW / 2, topY, cardW, cardH, 20);
      card.lineStyle(4, 15251796, 1);
      card.strokeRoundedRect(cx - cardW / 2, topY, cardW, cardH, 20);
      card.lineStyle(1.5, 16773320, 0.45);
      card.strokeRoundedRect(cx - cardW / 2 + 8, topY + 8, cardW - 16, cardH - 16, 14);
      this.titleContainer.add(card);
      const badgeY = topY + (isShort ? 22 : 30);
      const badge = this.add.text(cx, badgeY, "\u{1F38D} \u304A\u6B63\u6708 \u4E94\u672C\u52DD\u8CA0 \u{1F38D}", {
        fontFamily: FONT_UI,
        fontSize: isShort ? "13px" : "15px",
        fontStyle: "bold",
        color: "#ffd97d"
      }).setOrigin(0.5);
      const titleSize = isNarrow ? "30px" : isShort ? "32px" : "42px";
      const titleText = this.add.text(cx, badgeY + (isShort ? 32 : 44), "\u65B0\u6625\uFF01\u58A8\u5857\u308A\u7FBD\u5B50\u677F", {
        fontFamily: FONT_DISPLAY,
        fontSize: titleSize,
        fontStyle: "bold",
        color: "#fff9ed",
        stroke: "#8a1c14",
        strokeThickness: 6
      }).setOrigin(0.5);
      const subText = this.add.text(
        cx,
        badgeY + (isShort ? 64 : 88),
        "\u7FBD\u3092\u6253\u3061\u8FD4\u3057\u3066\uFF15\u672C\u52DD\u8CA0\uFF01\u8CA0\u3051\u308B\u3068\u9854\u306B\u58A8\u3067\u843D\u66F8\u304D\uFF01\uFF1F",
        {
          fontFamily: FONT_UI,
          fontSize: isNarrow ? "13px" : "15px",
          color: "#ffe9cc",
          align: "center"
        }
      ).setOrigin(0.5);
      this.titleContainer.add([badge, titleText, subText]);
      const diffLabelY = badgeY + (isShort ? 92 : 124);
      const diffHeader = this.add.text(cx, diffLabelY, `\u96E3\u6613\u5EA6\uFF1A${DIFFICULTY_CONFIGS[this.difficulty].desc}`, {
        fontFamily: FONT_UI,
        fontSize: isShort ? "12px" : "14px",
        fontStyle: "bold",
        color: "#ffdf8a"
      }).setOrigin(0.5);
      this.titleContainer.add(diffHeader);
      const diffBtnGap = isNarrow ? 8 : 14;
      const diffTotalW = Math.min(cardW - 44, isNarrow ? 320 : 420);
      const diffBtnW = (diffTotalW - diffBtnGap * 2) / 3;
      const diffBtnH = isShort ? 38 : 44;
      const diffBtnY = diffLabelY + (isShort ? 32 : 38);
      const diffGfx = this.add.graphics();
      this.titleContainer.add(diffGfx);
      DIFFICULTY_ORDER.forEach((diff, idx) => {
        const cfg = DIFFICULTY_CONFIGS[diff];
        const bx = cx - diffTotalW / 2 + idx * (diffBtnW + diffBtnGap) + diffBtnW / 2;
        const selected = this.difficulty === diff;
        this.titleDiffBtnRects[diff].setTo(bx - diffBtnW / 2, diffBtnY - diffBtnH / 2, diffBtnW, diffBtnH);
        if (selected) {
          const fillCol = diff === "easy" ? 3050327 : diff === "normal" ? 14248735 : 12066084;
          diffGfx.fillStyle(fillCol, 1);
          diffGfx.fillRoundedRect(bx - diffBtnW / 2, diffBtnY - diffBtnH / 2, diffBtnW, diffBtnH, 10);
          diffGfx.lineStyle(3, 16770180, 1);
          diffGfx.strokeRoundedRect(bx - diffBtnW / 2, diffBtnY - diffBtnH / 2, diffBtnW, diffBtnH, 10);
        } else {
          diffGfx.fillStyle(2493707, 0.85);
          diffGfx.fillRoundedRect(bx - diffBtnW / 2, diffBtnY - diffBtnH / 2, diffBtnW, diffBtnH, 10);
          diffGfx.lineStyle(1.5, 11043398, 0.7);
          diffGfx.strokeRoundedRect(bx - diffBtnW / 2, diffBtnY - diffBtnH / 2, diffBtnW, diffBtnH, 10);
        }
        const lbl = this.add.text(bx, diffBtnY, cfg.label, {
          fontFamily: FONT_UI,
          fontSize: isNarrow ? "14px" : "16px",
          fontStyle: "bold",
          color: selected ? "#fffdf5" : "#ccb296"
        }).setOrigin(0.5);
        this.titleContainer.add(lbl);
      });
      const btnW = Math.min(cardW - 56, 260);
      const btnH = isShort ? 48 : 58;
      const btnY = diffBtnY + (isShort ? 56 : 68);
      this.titleStartBtnRect.setTo(cx - btnW / 2, btnY - btnH / 2, btnW, btnH);
      const btnGfx = this.add.graphics();
      btnGfx.fillStyle(14235689, 1);
      btnGfx.fillRoundedRect(cx - btnW / 2, btnY - btnH / 2, btnW, btnH, 14);
      btnGfx.lineStyle(3, 16769162, 1);
      btnGfx.strokeRoundedRect(cx - btnW / 2, btnY - btnH / 2, btnW, btnH, 14);
      const btnLabel = this.add.text(cx, btnY, "\u52DD\u8CA0\u958B\u59CB\uFF01", {
        fontFamily: FONT_DISPLAY,
        fontSize: isShort ? "23px" : "27px",
        fontStyle: "bold",
        color: "#fffdf7",
        stroke: "#5e120d",
        strokeThickness: 4
      }).setOrigin(0.5);
      const guideY = topY + cardH - (isShort ? 34 : 46);
      const guideText = this.add.text(
        cx,
        guideY,
        isNarrow ? "\u9577\u62BC\u3057\u3067\u529B\u30C1\u30E3\u30FC\u30B8\uFF01 \u5DE6\uFF1A\u6A2A\u632F\u308A \uFF0F \u53F3\u30FB\u4E0A\u30B9\u30EF\u30A4\u30D7\uFF1A\u3059\u304F\u3044\u4E0A\u3052\n\u30BF\u30C3\u30C1\u30FB\u30DE\u30A6\u30B9\u30FB\u30AD\u30FC\u30DC\u30FC\u30C9\u30FB\u30B3\u30F3\u30C8\u30ED\u30FC\u30E9\u30FC\u5BFE\u5FDC" : "\u5DE6\u30AF\u30EA\u30C3\u30AF / Space\uFF1A\u6A2A\u632F\u308A\u3000\uFF5C\u3000\u53F3\u30AF\u30EA\u30C3\u30AF / X\u30FBShift\uFF1A\u4E0B\u304B\u3089\u3059\u304F\u3044\u4E0A\u3052\n\u30DC\u30BF\u30F3\u9577\u62BC\u3057\u3067\u30D1\u30EF\u30FC\u30C1\u30E3\u30FC\u30B8\uFF01\u3000\u79FB\u52D5\uFF1A\u30DE\u30A6\u30B9 / \u2190\u2192\u30FBAD / \u30BF\u30C3\u30C1 / \u30D1\u30C3\u30C9",
        {
          fontFamily: FONT_UI,
          fontSize: isNarrow ? "11px" : "12.5px",
          color: "#f5d9b5",
          align: "center",
          lineSpacing: 5
        }
      ).setOrigin(0.5);
      this.titleContainer.add([btnGfx, btnLabel, guideText]);
    }
    buildPenaltyOverlay() {
      this.penaltyContainer = this.add.container(0, 0);
      this.penaltyContainer.setVisible(false);
      this.uiRoot.add(this.penaltyContainer);
    }
    rebuildPenaltyOverlay(w, h) {
      this.penaltyContainer.removeAll(true);
      const isShort = h < 440;
      const isNarrow = w < 520;
      const dim = this.add.graphics();
      dim.fillStyle(1444360, 0.62);
      dim.fillRect(0, 0, w, h);
      this.penaltyContainer.add(dim);
      const cardW = Math.min(w - 32, isNarrow ? 344 : 460);
      const cardH = Math.min(h - 24, isShort ? 330 : 420);
      const cx = w / 2;
      const cy = h / 2;
      const card = this.add.graphics();
      card.fillStyle(16511713, 0.98);
      card.fillRoundedRect(cx - cardW / 2, cy - cardH / 2, cardW, cardH, 20);
      card.lineStyle(5, 13184032, 1);
      card.strokeRoundedRect(cx - cardW / 2, cy - cardH / 2, cardW, cardH, 20);
      card.lineStyle(2, 13935160, 0.9);
      card.strokeRoundedRect(cx - cardW / 2 + 8, cy - cardH / 2 + 8, cardW - 16, cardH - 16, 14);
      this.penaltyContainer.add(card);
      this.penaltyTitleText = this.add.text(cx, cy - cardH / 2 + (isShort ? 28 : 36), "\u7F70\u30B2\u30FC\u30E0\uFF01\u58A8\u5857\u308A\u843D\u66F8\u304D", {
        fontFamily: FONT_DISPLAY,
        fontSize: isNarrow ? "22px" : "26px",
        fontStyle: "bold",
        color: "#a81c14"
      }).setOrigin(0.5);
      this.penaltyPortraitSize = isShort ? 172 : 228;
      this.penaltyPortraitY = cy - (isShort ? 2 : 6);
      const plate = this.add.graphics();
      plate.fillStyle(16775920, 1);
      plate.fillCircle(cx, this.penaltyPortraitY, this.penaltyPortraitSize * 0.48);
      plate.lineStyle(4, 14264382, 1);
      plate.strokeCircle(cx, this.penaltyPortraitY, this.penaltyPortraitSize * 0.48);
      const portraitKey = this.penaltyLoser === "player" ? "player_portrait" : "cpu_portrait";
      this.penaltyPortrait = this.add.image(cx, this.penaltyPortraitY, portraitKey);
      this.penaltyPortrait.setDisplaySize(this.penaltyPortraitSize, this.penaltyPortraitSize);
      this.penaltyOldInkGfx = this.add.graphics();
      this.penaltyNewInkGfx = this.add.graphics();
      this.penaltyOldInkDirty = true;
      this.penaltyNewInkFinished = false;
      this.penaltyBrush = this.add.image(cx, this.penaltyPortraitY, "ink_brush");
      this.penaltyBrush.setOrigin(0.84, 0.87);
      this.penaltyBrush.setScale(isShort ? 0.44 : 0.56);
      this.penaltyDescText = this.add.text(cx, cy + cardH / 2 - (isShort ? 50 : 62), "", {
        fontFamily: FONT_UI,
        fontSize: isNarrow ? "16px" : "19px",
        fontStyle: "bold",
        color: "#2d1c15",
        align: "center"
      }).setOrigin(0.5);
      this.penaltyContinueText = this.add.text(cx, cy + cardH / 2 - (isShort ? 22 : 26), "\u30BF\u30C3\u30D7\u30FB\u30AF\u30EA\u30C3\u30AF\u30FB\u30AD\u30FC\u3067\u6B21\u3078", {
        fontFamily: FONT_UI,
        fontSize: "13px",
        color: "#7a5a48"
      }).setOrigin(0.5);
      this.penaltyContinueText.setVisible(false);
      this.penaltyContainer.add([
        this.penaltyTitleText,
        plate,
        this.penaltyPortrait,
        this.penaltyOldInkGfx,
        this.penaltyNewInkGfx,
        this.penaltyBrush,
        this.penaltyDescText,
        this.penaltyContinueText
      ]);
    }
    buildResultOverlay() {
      this.resultContainer = this.add.container(0, 0);
      this.resultContainer.setVisible(false);
      this.uiRoot.add(this.resultContainer);
    }
    rebuildResultOverlay(w, h) {
      this.resultContainer.removeAll(true);
      const isShort = h < 450;
      const isNarrow = w < 560;
      const dim = this.add.graphics();
      dim.fillStyle(1772296, 0.72);
      dim.fillRect(0, 0, w, h);
      this.resultContainer.add(dim);
      const cardW = Math.min(w - 28, isNarrow ? 360 : 620);
      const cardH = Math.min(h - 20, isShort ? 356 : 478);
      const cx = w / 2;
      const cy = h / 2;
      const card = this.add.graphics();
      card.fillStyle(16643300, 0.98);
      card.fillRoundedRect(cx - cardW / 2, cy - cardH / 2, cardW, cardH, 22);
      card.lineStyle(5, 14262580, 1);
      card.strokeRoundedRect(cx - cardW / 2, cy - cardH / 2, cardW, cardH, 22);
      card.lineStyle(2, 13184032, 0.85);
      card.strokeRoundedRect(cx - cardW / 2 + 9, cy - cardH / 2 + 9, cardW - 18, cardH - 18, 15);
      this.resultContainer.add(card);
      const playerWon = this.playerScore > this.cpuScore;
      const headerMsg = playerWon ? "\u{1F38A} \u52DD\u5229\uFF01\u3042\u304B\u306D\u306E\u52DD\u3061\uFF01 \u{1F38A}" : "\u{1F58C}\uFE0F \u60DC\u6557\u2026\u3059\u307F\u308C\u306E\u52DD\u3061\uFF01 \u{1F58C}\uFE0F";
      const title = this.add.text(cx, cy - cardH / 2 + (isShort ? 26 : 36), headerMsg, {
        fontFamily: FONT_DISPLAY,
        fontSize: isNarrow ? "22px" : isShort ? "26px" : "32px",
        fontStyle: "bold",
        color: playerWon ? "#b81f16" : "#3a2b70"
      }).setOrigin(0.5);
      const diffLabel = DIFFICULTY_CONFIGS[this.difficulty].label;
      const scoreLine = this.add.text(
        cx,
        cy - cardH / 2 + (isShort ? 56 : 72),
        `\u6700\u7D42\u7D50\u679C\uFF08${diffLabel}\uFF09\u3000\u3042\u304B\u306D ${this.playerScore} \uFF0D ${this.cpuScore} \u3059\u307F\u308C`,
        {
          fontFamily: FONT_UI,
          fontSize: isNarrow ? "14px" : "17px",
          fontStyle: "bold",
          color: "#3c2419"
        }
      ).setOrigin(0.5);
      this.resultContainer.add([title, scoreLine]);
      const pSize = isShort ? 130 : isNarrow ? 138 : 180;
      const offsetX = isNarrow ? cardW * 0.25 : 148;
      const pY = cy + (isShort ? 2 : 6);
      const entries = [
        {
          side: "player",
          x: cx - offsetX,
          key: "player_portrait",
          name: "\u3042\u304B\u306D",
          scribbles: this.playerScribbles,
          isWinner: playerWon
        },
        {
          side: "cpu",
          x: cx + offsetX,
          key: "cpu_portrait",
          name: "\u3059\u307F\u308C",
          scribbles: this.cpuScribbles,
          isWinner: !playerWon
        }
      ];
      for (const e of entries) {
        const frame = this.add.graphics();
        frame.fillStyle(e.isWinner ? 16775388 : 16051169, 1);
        frame.fillCircle(e.x, pY, pSize * 0.49);
        frame.lineStyle(4, e.isWinner ? 15051048 : 8088160, 1);
        frame.strokeCircle(e.x, pY, pSize * 0.49);
        const img = this.add.image(e.x, pY, e.key);
        img.setDisplaySize(pSize, pSize);
        const inkGfx = this.add.graphics();
        const faceCenterY = pY + pSize * 0.02;
        const faceRad = pSize * 0.205;
        drawAllScribbles(inkGfx, e.scribbles, e.x, faceCenterY, faceRad);
        const badgeText = e.isWinner ? `\u{1F451} \u52DD\u8005\uFF08\u843D\u66F8\u304D ${e.scribbles.length}\u500B\uFF09` : e.scribbles.length >= 3 ? `\u{1F58C}\uFE0F \u58A8\u307E\u307F\u308C\uFF01\uFF08${e.scribbles.length}\u500B\uFF09` : `\u{1F58C}\uFE0F \u6557\u8005\uFF08\u843D\u66F8\u304D ${e.scribbles.length}\u500B\uFF09`;
        const lbl = this.add.text(e.x, pY + pSize * 0.54, `${e.name}
${badgeText}`, {
          fontFamily: FONT_UI,
          fontSize: isNarrow ? "13px" : "15px",
          fontStyle: "bold",
          color: e.isWinner ? "#9c5f00" : "#3a2720",
          align: "center",
          lineSpacing: 3
        }).setOrigin(0.5, 0);
        this.resultContainer.add([frame, img, inkGfx, lbl]);
      }
      const btnY = cy + cardH / 2 - (isShort ? 34 : 42);
      const replayW = isNarrow ? 174 : 210;
      const titleW = isNarrow ? 124 : 150;
      const gap = 14;
      const totalBtnsW = replayW + titleW + gap;
      const replayX = cx - totalBtnsW / 2 + replayW / 2;
      const titleBtnX = cx + totalBtnsW / 2 - titleW / 2;
      const btnH = isShort ? 44 : 52;
      this.resultReplayBtnRect.setTo(replayX - replayW / 2, btnY - btnH / 2, replayW, btnH);
      this.resultTitleBtnRect.setTo(titleBtnX - titleW / 2, btnY - btnH / 2, titleW, btnH);
      const btnGfx = this.add.graphics();
      btnGfx.fillStyle(14235689, 1);
      btnGfx.fillRoundedRect(replayX - replayW / 2, btnY - btnH / 2, replayW, btnH, 13);
      btnGfx.lineStyle(3, 16769162, 1);
      btnGfx.strokeRoundedRect(replayX - replayW / 2, btnY - btnH / 2, replayW, btnH, 13);
      btnGfx.fillStyle(4925986, 1);
      btnGfx.fillRoundedRect(titleBtnX - titleW / 2, btnY - btnH / 2, titleW, btnH, 13);
      btnGfx.lineStyle(2.5, 14264398, 1);
      btnGfx.strokeRoundedRect(titleBtnX - titleW / 2, btnY - btnH / 2, titleW, btnH, 13);
      const replayLabel = this.add.text(replayX, btnY, "\u3082\u3046\u4E00\u5EA6\u904A\u3076", {
        fontFamily: FONT_DISPLAY,
        fontSize: isNarrow ? "19px" : "22px",
        fontStyle: "bold",
        color: "#fffdf7",
        stroke: "#5e120d",
        strokeThickness: 4
      }).setOrigin(0.5);
      const titleBtnLabel = this.add.text(titleBtnX, btnY, "\u30BF\u30A4\u30C8\u30EB\u3078", {
        fontFamily: FONT_UI,
        fontSize: isNarrow ? "15px" : "17px",
        fontStyle: "bold",
        color: "#ffecc8"
      }).setOrigin(0.5);
      this.resultContainer.add([btnGfx, replayLabel, titleBtnLabel]);
    }
    isPointOnHudControl(sx, sy) {
      if (this.muteBtnRect.contains(sx, sy)) return true;
      if (this.screen === "playing" && this.touchSwingContainer.visible) {
        if (this.touchSwingRect.contains(sx, sy) || this.touchUpperRect.contains(sx, sy)) {
          return true;
        }
      }
      if (this.screen !== "playing") return true;
      return false;
    }
    layoutAll(w, h) {
      this.cameras.main.setViewport(0, 0, w, h);
      const isPortrait = h > w;
      const zoomX = isPortrait ? w / 780 : w / 1220;
      const zoomY = isPortrait ? h / 700 : h / 670;
      this.worldZoom = Math.min(zoomX, zoomY);
      const visibleW = w / this.worldZoom;
      const visibleH = h / this.worldZoom;
      if (visibleW >= WORLD_W) {
        this.camMinX = CENTER_X;
        this.camMaxX = CENTER_X;
      } else {
        this.camMinX = visibleW * 0.5;
        this.camMaxX = WORLD_W - visibleW * 0.5;
      }
      this.camX = import_phaser4.default.Math.Clamp(this.camX, this.camMinX, this.camMaxX);
      const centerY = isPortrait ? 355 : 365;
      this.worldOffsetY = h / 2 - centerY * this.worldZoom;
      this.worldRoot.setScale(this.worldZoom);
      const skyScale = Math.max((visibleW + 520) / 2048, (visibleH + 180) / 1024);
      this.farSkyImage.setScale(skyScale);
      this.farSkyImage.setPosition(CENTER_X, isPortrait ? 215 : 195);
      this.applyCameraTransform(0, 0);
      const muteSize = 46;
      const muteX = w - 16 - muteSize / 2;
      const muteY = 16 + muteSize / 2;
      this.muteBtnContainer.setPosition(muteX, muteY);
      this.muteBtnRect.setTo(muteX - muteSize / 2, muteY - muteSize / 2, muteSize, muteSize);
      this.muteBtnBg.clear();
      this.muteBtnBg.fillStyle(3807252, 0.85);
      this.muteBtnBg.fillRoundedRect(-muteSize / 2, -muteSize / 2, muteSize, muteSize, 12);
      this.muteBtnBg.lineStyle(2, 15251796, 0.95);
      this.muteBtnBg.strokeRoundedRect(-muteSize / 2, -muteSize / 2, muteSize, muteSize, 12);
      const isNarrow = w < 540;
      const hudW = Math.min(w - 140, isNarrow ? 310 : 480);
      const hudH = isNarrow ? 64 : 74;
      const hudX = w / 2;
      const hudY = 14 + hudH / 2;
      this.hudBg.clear();
      this.hudBg.fillStyle(3347472, 0.88);
      this.hudBg.fillRoundedRect(hudX - hudW / 2, hudY - hudH / 2, hudW, hudH, 16);
      this.hudBg.lineStyle(2.5, 15251796, 0.95);
      this.hudBg.strokeRoundedRect(hudX - hudW / 2, hudY - hudH / 2, hudW, hudH, 16);
      const miniSize = isNarrow ? 44 : 54;
      const leftPortraitX = hudX - hudW / 2 + miniSize * 0.62;
      const rightPortraitX = hudX + hudW / 2 - miniSize * 0.62;
      this.hudPlayerPortrait.setPosition(leftPortraitX, hudY);
      this.hudPlayerPortrait.setDisplaySize(miniSize, miniSize);
      this.hudCpuPortrait.setPosition(rightPortraitX, hudY);
      this.hudCpuPortrait.setDisplaySize(miniSize, miniSize);
      this.hudPlayerName.setVisible(!isNarrow);
      this.hudCpuName.setVisible(!isNarrow);
      this.hudPlayerName.setPosition(leftPortraitX + miniSize * 0.56, hudY - 14);
      this.hudCpuName.setPosition(rightPortraitX - miniSize * 0.56, hudY - 14);
      this.hudPlayerScoreText.setFontSize(isNarrow ? "24px" : "30px");
      this.hudCpuScoreText.setFontSize(isNarrow ? "24px" : "30px");
      this.hudPlayerScoreText.setPosition(
        isNarrow ? leftPortraitX + miniSize * 0.72 : leftPortraitX + miniSize * 0.95,
        isNarrow ? hudY : hudY + 12
      );
      this.hudCpuScoreText.setPosition(
        isNarrow ? rightPortraitX - miniSize * 0.72 : rightPortraitX - miniSize * 0.95,
        isNarrow ? hudY : hudY + 12
      );
      this.hudRoundText.setFontSize(isNarrow ? "12px" : "15px");
      this.hudRoundText.setPosition(hudX, hudY - 11);
      this.hudRallyText.setFontSize(isNarrow ? "11px" : "13px");
      this.hudRallyText.setPosition(hudX, hudY + 13);
      this.refreshHudInk();
      this.updateHintBar(w, h);
      const showTouchBtn = this.screen === "playing" && (this.inputMgr?.getMode() === "touch" || window.matchMedia?.("(pointer: coarse)").matches);
      this.touchSwingContainer.setVisible(showTouchBtn);
      this.touchUpperContainer.setVisible(showTouchBtn);
      const swingR = 42;
      const swingX = w - 20 - swingR;
      const swingY = h - 54 - swingR;
      this.touchSwingContainer.setPosition(swingX, swingY);
      this.touchSwingRect.setTo(swingX - swingR, swingY - swingR, swingR * 2, swingR * 2);
      this.touchSwingBg.clear();
      this.touchSwingBg.fillStyle(14235689, 0.88);
      this.touchSwingBg.fillCircle(0, 0, swingR);
      this.touchSwingBg.lineStyle(3.5, 16769162, 1);
      this.touchSwingBg.strokeCircle(0, 0, swingR);
      const upperR = 38;
      const upperX = swingX - swingR - upperR - 14;
      const upperY = swingY + 8;
      this.touchUpperContainer.setPosition(upperX, upperY);
      this.touchUpperRect.setTo(upperX - upperR, upperY - upperR, upperR * 2, upperR * 2);
      this.touchUpperBg.clear();
      this.touchUpperBg.fillStyle(2320539, 0.9);
      this.touchUpperBg.fillCircle(0, 0, upperR);
      this.touchUpperBg.lineStyle(3, 10283263, 1);
      this.touchUpperBg.strokeCircle(0, 0, upperR);
      this.bannerContainer.setPosition(w / 2, h * 0.36);
      if (this.screen === "title") {
        this.rebuildTitleOverlay(w, h);
      }
      if (this.screen === "penalty") {
        this.rebuildPenaltyOverlay(w, h);
        this.renderPenaltyInkState();
      }
      if (this.screen === "gameover") {
        this.rebuildResultOverlay(w, h);
      }
    }
    applyCameraTransform(shakeX, shakeY) {
      const w = this.scale.width;
      this.worldOffsetX = w / 2 - this.camX * this.worldZoom;
      this.worldRoot.setPosition(this.worldOffsetX + shakeX, this.worldOffsetY + shakeY);
      const camDelta = this.camX - CENTER_X;
      this.farLayer.x = (1 - PARALLAX_FAR) * camDelta;
      this.midLayer.x = (1 - PARALLAX_MID) * camDelta;
      this.fgLayer.x = (1 - PARALLAX_FG) * camDelta;
    }
    updateCameraPan(dt) {
      let desiredX = CENTER_X;
      let panSpeed = 6.2;
      if (this.screen === "title" || this.screen === "gameover") {
        desiredX = CENTER_X + Math.sin(this.elapsedTime * 0.38) * 180;
        panSpeed = 3;
      } else if (this.screen === "playing") {
        if (this.haneActive) {
          if (this.haneLastHitter === "player") {
            desiredX = import_phaser4.default.Math.Linear(this.playerX + 180, this.haneX, 0.72);
            panSpeed = this.haneIsPower ? 11.5 : 7.5;
          } else {
            desiredX = import_phaser4.default.Math.Linear(this.playerX + 150, this.haneX, 0.44);
            panSpeed = 7.2;
          }
        } else {
          desiredX = this.nextServer === "player" ? this.playerX + 220 : this.cpuX - 240;
          panSpeed = 5;
        }
      }
      desiredX = import_phaser4.default.Math.Clamp(desiredX, this.camMinX, this.camMaxX);
      const alpha = 1 - Math.exp(-dt * panSpeed);
      this.camX = import_phaser4.default.Math.Linear(this.camX, desiredX, alpha);
    }
    updateOffscreenIndicators() {
      if (this.screen !== "playing") {
        this.cpuOffscreenContainer.setVisible(false);
        this.haneOffscreenContainer.setVisible(false);
        return;
      }
      const w = this.scale.width;
      const h = this.scale.height;
      const cpuScreenX = this.worldOffsetX + this.cpuX * this.worldZoom;
      const maxBadgeY = this.touchSwingContainer.visible ? Math.min(h - 95, this.touchSwingRect.y - 46) : h - 95;
      const cpuScreenY = import_phaser4.default.Math.Clamp(
        this.worldOffsetY + (GROUND_Y - 125) * this.worldZoom,
        108,
        Math.max(108, maxBadgeY)
      );
      const margin = 38;
      if (cpuScreenX > w - 18) {
        const pulse = Math.sin(this.elapsedTime * 10) * 3;
        this.cpuOffscreenContainer.setVisible(true);
        this.cpuOffscreenContainer.setPosition(w - margin, cpuScreenY);
        this.cpuOffscreenArrow.setText("\u25B6");
        this.cpuOffscreenArrow.setPosition(28 + pulse, 0);
      } else if (cpuScreenX < 18) {
        const pulse = Math.sin(this.elapsedTime * 10) * 3;
        this.cpuOffscreenContainer.setVisible(true);
        this.cpuOffscreenContainer.setPosition(margin, cpuScreenY);
        this.cpuOffscreenArrow.setText("\u25C0");
        this.cpuOffscreenArrow.setPosition(-28 - pulse, 0);
      } else {
        this.cpuOffscreenContainer.setVisible(false);
      }
      if (this.haneActive) {
        const haneScreenX = this.worldOffsetX + this.haneX * this.worldZoom;
        const haneScreenY = this.worldOffsetY + this.haneY * this.worldZoom;
        if (haneScreenY < 20) {
          this.haneOffscreenContainer.setVisible(true);
          this.haneOffscreenContainer.setPosition(
            import_phaser4.default.Math.Clamp(haneScreenX, 34, w - 34),
            104
          );
        } else {
          this.haneOffscreenContainer.setVisible(false);
        }
      } else {
        this.haneOffscreenContainer.setVisible(false);
      }
    }
    updateHintBar(w, h) {
      const mode = this.inputMgr ? this.inputMgr.getMode() : "mouse";
      let msg = "\u5DE6\u30AF\u30EA\u30C3\u30AF\uFF1A\u6A2A\u632F\u308A \uFF0F \u53F3\u30AF\u30EA\u30C3\u30AF\uFF1A\u4E0B\u304B\u3089\u3059\u304F\u3044\u4E0A\u3052 \uFF0F \u9577\u62BC\u3057\uFF1A\u529B\u30C1\u30E3\u30FC\u30B8";
      if (mode === "keyboard") {
        msg = "\u2190\u2192\u30FBAD\uFF1A\u79FB\u52D5 \uFF0F Space\u30FBZ\uFF1A\u6A2A\u632F\u308A \uFF0F X\u30FBShift\uFF1A\u3059\u304F\u3044\u4E0A\u3052\uFF08\u9577\u62BC\u3057\u30C1\u30E3\u30FC\u30B8\uFF09";
      } else if (mode === "touch") {
        msg = "\u306A\u305E\u3063\u3066\u79FB\u52D5 \uFF0F \u30DC\u30BF\u30F3\u9577\u62BC\u3057\u3067\u30C1\u30E3\u30FC\u30B8 \uFF0F \u4E0A\u30B9\u30EF\u30A4\u30D7\u3067\u3059\u304F\u3044\u4E0A\u3052";
      } else if (mode === "gamepad") {
        msg = "\u30B9\u30C6\u30A3\u30C3\u30AF\uFF1A\u79FB\u52D5 \uFF0F A\u30FBX\uFF1A\u6A2A\u632F\u308A \uFF0F B\u30FBY\uFF1A\u3059\u304F\u3044\u4E0A\u3052\uFF08\u9577\u62BC\u3057\u30C1\u30E3\u30FC\u30B8\uFF09";
      }
      this.hudHintText.setText(msg);
      this.hudHintText.setFontSize(w < 540 ? "11px" : "13px");
      const padX = 14;
      const bw = Math.min(w - 20, this.hudHintText.width + padX * 2);
      const bh = 28;
      const bx = w / 2;
      const by = h - 14 - bh / 2;
      this.hudHintText.setPosition(bx, by);
      this.hudHintBg.clear();
      this.hudHintBg.fillStyle(2626318, 0.72);
      this.hudHintBg.fillRoundedRect(bx - bw / 2, by - bh / 2, bw, bh, 12);
      this.hudHintBg.lineStyle(1.5, 15251796, 0.5);
      this.hudHintBg.strokeRoundedRect(bx - bw / 2, by - bh / 2, bw, bh, 12);
    }
    refreshHudInk() {
      const pSize = this.hudPlayerPortrait.displayWidth;
      this.hudPlayerInkGfx.clear();
      drawAllScribbles(
        this.hudPlayerInkGfx,
        this.playerScribbles,
        this.hudPlayerPortrait.x,
        this.hudPlayerPortrait.y - pSize * 0.015,
        pSize * 0.21
      );
      const cSize = this.hudCpuPortrait.displayWidth;
      this.hudCpuInkGfx.clear();
      drawAllScribbles(
        this.hudCpuInkGfx,
        this.cpuScribbles,
        this.hudCpuPortrait.x,
        this.hudCpuPortrait.y + cSize * 0.02,
        cSize * 0.205
      );
    }
    /**
     * Re-renders the sumi-ink scribble Graphics for both playable sprites in local face space.
     * Called only when scribbles change (match reset or penalty completion) so per-frame updates
     * use pure GPU matrix transforms with zero Graphics tessellation overhead.
     */
    refreshCharacterFaceInk() {
      if (this.playerFaceInkGfx) {
        this.playerFaceInkGfx.clear();
        if (this.playerScribbles.length > 0) {
          drawAllScribbles(
            this.playerFaceInkGfx,
            this.playerScribbles,
            0,
            0,
            CHAR_INK_BASE_RADIUS,
            0.72
          );
        }
      }
      if (this.cpuFaceInkGfx) {
        this.cpuFaceInkGfx.clear();
        if (this.cpuScribbles.length > 0) {
          drawAllScribbles(
            this.cpuFaceInkGfx,
            this.cpuScribbles,
            0,
            0,
            CHAR_INK_BASE_RADIUS,
            0.72
          );
        }
      }
      this.syncCharacterFaceInk();
    }
    setCharacterPose(sprite, textureKey, frame) {
      if (sprite.texture.key !== textureKey) {
        sprite.setTexture(textureKey, frame);
      } else if (Number(sprite.frame?.name ?? -1) !== frame) {
        sprite.setFrame(frame);
      }
    }
    syncCharacterFaceInk() {
      const playerAnchors = this.playerSprite?.texture?.key === "player_akane_scoop" ? AKANE_SCOOP_FACE_ANCHORS : AKANE_FACE_ANCHORS;
      const cpuAnchors = this.cpuSprite?.texture?.key === "cpu_sumire_scoop" ? SUMIRE_SCOOP_FACE_ANCHORS : SUMIRE_FACE_ANCHORS;
      this.syncOneCharacterFaceInk(
        this.playerSprite,
        this.playerFaceInkGfx,
        playerAnchors,
        this.playerScribbles
      );
      this.syncOneCharacterFaceInk(
        this.cpuSprite,
        this.cpuFaceInkGfx,
        cpuAnchors,
        this.cpuScribbles
      );
    }
    syncOneCharacterFaceInk(sprite, inkGfx, anchors, scribbles) {
      if (!sprite || !inkGfx) return;
      if (scribbles.length === 0 || !sprite.visible) {
        inkGfx.setVisible(false);
        return;
      }
      const frameIdx = Number(sprite.frame?.name ?? 0);
      const anchor = anchors[frameIdx] ?? anchors[0];
      const signX = sprite.flipX ? -1 : 1;
      const localX = (anchor.x - sprite.originX * CHAR_FRAME_SIZE) * sprite.scaleX * signX;
      const localY = (anchor.y - sprite.originY * CHAR_FRAME_SIZE) * sprite.scaleY;
      const cos = Math.cos(sprite.rotation);
      const sin = Math.sin(sprite.rotation);
      inkGfx.setVisible(true);
      inkGfx.setPosition(
        sprite.x + localX * cos - localY * sin,
        sprite.y + localX * sin + localY * cos
      );
      inkGfx.setScale(
        anchor.rx / CHAR_INK_BASE_RADIUS * sprite.scaleX * signX,
        anchor.ry / CHAR_INK_BASE_RADIUS * sprite.scaleY
      );
      inkGfx.setRotation(sprite.rotation);
    }
    setScreen(next) {
      this.screen = next;
      this.titleContainer.setVisible(next === "title");
      this.hudContainer.setVisible(next === "playing" || next === "penalty");
      this.penaltyContainer.setVisible(next === "penalty");
      this.resultContainer.setVisible(next === "gameover");
      const showTouch = next === "playing" && (this.inputMgr?.getMode() === "touch" || window.matchMedia?.("(pointer: coarse)").matches);
      this.touchSwingContainer.setVisible(showTouch);
      this.touchUpperContainer.setVisible(showTouch);
      if (next !== "playing") {
        this.cancelCharge();
        this.inputMgr?.clearHolds();
        this.cpuOffscreenContainer.setVisible(false);
        this.haneOffscreenContainer.setVisible(false);
        this.shakeTimer = 0;
        this.bannerTimer = 0;
        this.bannerContainer.setVisible(false);
        this.playerArcTimer = 0;
        this.cpuArcTimer = 0;
        this.impactRingTimer = 0;
        this.playerSwingArcSprite.setVisible(false);
        this.cpuSwingArcSprite.setVisible(false);
        this.impactRingSprite.setVisible(false);
      }
      if (next === "title") {
        this.rebuildTitleOverlay(this.scale.width, this.scale.height);
      } else if (next === "gameover") {
        this.rebuildResultOverlay(this.scale.width, this.scale.height);
      }
    }
    startMatch() {
      this.audio.unlock();
      this.audio.startBgm();
      this.round = 1;
      this.playerScore = 0;
      this.cpuScore = 0;
      this.rally = 0;
      this.nextServer = "player";
      this.playerScribbles = [];
      this.cpuScribbles = [];
      this.playerX = PLAYER_HOME_X;
      this.cpuX = CPU_HOME_X;
      this.camX = import_phaser4.default.Math.Clamp(PLAYER_HOME_X + 220, this.camMinX, this.camMaxX);
      this.applyCameraTransform(0, 0);
      this.setCharacterPose(this.playerSprite, "player_akane", 0);
      this.playerSprite.setRotation(0);
      this.playerSprite.clearTint();
      this.setCharacterPose(this.cpuSprite, "cpu_sumire", 0);
      this.cpuSprite.setRotation(0);
      this.inputMgr.resetPointerTarget();
      this.inputMgr.clearHolds();
      this.cancelCharge();
      this.setScreen("playing");
      this.updateHudTexts();
      this.refreshHudInk();
      this.refreshCharacterFaceInk();
      this.beginRound();
    }
    beginRound() {
      this.rally = 0;
      this.playerSwingTimer = 0;
      this.playerSwingActive = 0;
      this.playerSwingCooldown = 0;
      this.playerFlinchTimer = 0;
      this.cpuSwingTimer = 0;
      this.cpuSwingActive = 0;
      this.cpuSwingCooldown = 0;
      this.cpuFlinchTimer = 0;
      this.cancelCharge();
      this.haneActive = false;
      this.haneIsSmash = false;
      this.haneIsPower = false;
      this.haneIsLob = false;
      this.haneGravityMult = 1;
      this.haneDragMult = 1;
      this.haneSprite.setVisible(false);
      this.haneShadow.setVisible(false);
      this.timingRingSprite.setVisible(false);
      this.clearHaneTrail();
      this.serveTimer = 0.85;
      this.audio.playRoundStart();
      this.showBanner(`\u7B2C ${this.round} \u6226\uFF01`, 0.95);
      this.updateHudTexts();
    }
    clearHaneTrail() {
      this.haneTrailPoints.length = 0;
      for (let i = 0; i < this.haneTrailSprites.length; i++) {
        this.haneTrailSprites[i].setVisible(false);
      }
      for (let i = 0; i < this.haneGhostSprites.length; i++) {
        this.haneGhostSprites[i].setVisible(false);
      }
    }
    cancelCharge() {
      this.isCharging = false;
      this.chargeTime = 0;
      this.chargeMaxNotified = false;
      this.chargeSparkTimer = 0;
      if (this.chargeContainer) {
        this.chargeContainer.setVisible(false);
      }
      if (this.playerSprite) {
        this.playerSprite.clearTint();
      }
    }
    /** Computes exact initial (vx, vy) to arrive at (targetX, targetY) in flightTime under exponential air drag */
    solveBallisticVelocity(startX, startY, targetX, targetY, flightTime, gravityMult, dragMult) {
      const g = HANE_GRAVITY * gravityMult;
      const d = HANE_AIR_DRAG_X * dragMult;
      const effectiveTimeX = d > 1e-3 ? (1 - Math.exp(-d * flightTime)) / d : flightTime;
      const vx = (targetX - startX) / Math.max(0.05, effectiveTimeX);
      const vy = (targetY - startY - 0.5 * g * flightTime * flightTime) / flightTime;
      return { vx, vy };
    }
    /** Picks a target X within front (ネット寄り/手前), mid (中央), or deep (奥) of the specified court half */
    pickCourtZoneX(targetSide, zone) {
      if (targetSide === "player") {
        if (zone === "front") return import_phaser4.default.Math.Between(835, 1015);
        if (zone === "mid") return import_phaser4.default.Math.Between(545, 825);
        return import_phaser4.default.Math.Between(270, 535);
      }
      if (zone === "front") return import_phaser4.default.Math.Between(1225, 1405);
      if (zone === "mid") return import_phaser4.default.Math.Between(1415, 1695);
      return import_phaser4.default.Math.Between(1705, 1955);
    }
    launchServe() {
      this.haneActive = true;
      this.haneIsSmash = false;
      this.haneIsPower = false;
      this.haneIsLob = false;
      this.haneGravityMult = 1;
      this.haneDragMult = 1.05;
      this.clearHaneTrail();
      this.haneSprite.setVisible(true);
      this.haneShadow.setVisible(true);
      if (this.nextServer === "player") {
        this.haneLastHitter = "player";
        this.haneX = this.playerX + 58;
        this.haneY = GROUND_Y - 145;
        const targetX = import_phaser4.default.Math.Clamp(this.cpuX - 110, 1340, 1680);
        const vel = this.solveBallisticVelocity(
          this.haneX,
          this.haneY,
          targetX,
          GROUND_Y - 76,
          1.18,
          this.haneGravityMult,
          this.haneDragMult
        );
        this.haneVx = vel.vx;
        this.haneVy = vel.vy;
        this.playerSwingType = "normal";
        this.playerSwingDuration = 0.22;
        this.playerSwingTimer = 0.22;
        this.setCharacterPose(this.playerSprite, "player_akane", 2);
        this.audio.playHit("good");
        this.spawnHitBurst(this.haneX, this.haneY, false, false);
      } else {
        this.haneLastHitter = "cpu";
        this.haneX = this.cpuX - 58;
        this.haneY = GROUND_Y - 145;
        const targetX = import_phaser4.default.Math.Clamp(this.playerX + 110, 560, 900);
        const vel = this.solveBallisticVelocity(
          this.haneX,
          this.haneY,
          targetX,
          GROUND_Y - 76,
          1.22,
          this.haneGravityMult,
          this.haneDragMult
        );
        this.haneVx = vel.vx;
        this.haneVy = vel.vy;
        this.cpuSwingType = "normal";
        this.cpuSwingDuration = 0.22;
        this.cpuSwingTimer = 0.22;
        this.setCharacterPose(this.cpuSprite, "cpu_sumire", 2);
        this.audio.playHit("good");
        this.spawnHitBurst(this.haneX, this.haneY, false, false);
      }
      this.syncCharacterFaceInk();
      this.planCpuReturn();
    }
    showBanner(text, duration = 1) {
      this.bannerText.setText(text);
      const bw = Math.max(220, this.bannerText.width + 64);
      const bh = 68;
      this.bannerBg.clear();
      this.bannerBg.fillStyle(4592913, 0.9);
      this.bannerBg.fillRoundedRect(-bw / 2, -bh / 2, bw, bh, 16);
      this.bannerBg.lineStyle(3, 16767357, 1);
      this.bannerBg.strokeRoundedRect(-bw / 2, -bh / 2, bw, bh, 16);
      this.bannerContainer.setVisible(true);
      this.bannerContainer.setScale(0.85);
      this.bannerTimer = duration;
    }
    updateHudTexts() {
      const diffLabel = DIFFICULTY_CONFIGS[this.difficulty].label;
      this.hudRoundText.setText(`\u7B2C${Math.min(this.round, MAX_ROUNDS)}\u6226 / \u5168${MAX_ROUNDS}\u6226\uFF08${diffLabel}\uFF09`);
      this.hudRallyText.setText(`\u30E9\u30EA\u30FC ${this.rally}`);
      this.hudPlayerScoreText.setText(String(this.playerScore));
      this.hudCpuScoreText.setText(String(this.cpuScore));
    }
    update(_time, deltaMs) {
      if (this.paused) return;
      const dt = Math.min(deltaMs / 1e3, 0.05);
      this.stepSimulation(dt);
    }
    stepSimulation(dt) {
      this.elapsedTime += dt;
      this.updatePetals(dt);
      this.updateCallouts(dt);
      this.updateBursts(dt);
      this.updateWindStreaks(dt);
      this.updateImpactRing(dt);
      this.updateSwingArcs(dt);
      const prevMode = this.inputMgr.getMode();
      const input = this.inputMgr.poll();
      if (input.mode !== prevMode) {
        this.updateHintBar(this.scale.width, this.scale.height);
        const showTouch = this.screen === "playing" && (input.mode === "touch" || window.matchMedia?.("(pointer: coarse)").matches);
        this.touchSwingContainer.setVisible(showTouch);
        this.touchUpperContainer.setVisible(showTouch);
      }
      if (this.bannerTimer > 0) {
        this.bannerTimer -= dt;
        this.bannerContainer.setScale(
          import_phaser4.default.Math.Linear(this.bannerContainer.scaleX, 1, Math.min(1, dt * 14))
        );
        if (this.bannerTimer <= 0) {
          this.bannerContainer.setVisible(false);
        }
      }
      this.updateCameraPan(dt);
      let shakeX = 0;
      let shakeY = 0;
      if (this.shakeTimer > 0) {
        this.shakeTimer = Math.max(0, this.shakeTimer - dt);
        const ratio = this.shakeTimer / Math.max(this.shakeMaxTimer, 0.01);
        const mag = this.shakeIntensity * ratio * this.worldZoom;
        shakeX = (Math.random() - 0.5) * mag * 2;
        shakeY = (Math.random() - 0.5) * mag * 2;
      }
      this.applyCameraTransform(shakeX, shakeY);
      this.updateOffscreenIndicators();
      if (this.screen === "title") {
        this.animateIdlePose();
        if (input.menuDir !== 0) {
          const idx = DIFFICULTY_ORDER.indexOf(this.difficulty);
          const nextIdx = import_phaser4.default.Math.Clamp(idx + input.menuDir, 0, DIFFICULTY_ORDER.length - 1);
          if (nextIdx !== idx) {
            this.setDifficulty(DIFFICULTY_ORDER[nextIdx]);
            this.audio.playUiClick();
          }
        }
        if (input.confirmPressed) {
          this.audio.unlock();
          this.audio.playUiClick();
          this.startMatch();
        }
        return;
      }
      if (this.screen === "gameover") {
        this.animateIdlePose();
        if (input.confirmPressed) {
          this.audio.playUiClick();
          this.startMatch();
        }
        return;
      }
      if (this.screen === "penalty") {
        this.updatePenaltyAnimation(dt, input.confirmPressed || input.swingReleaseType !== null);
        return;
      }
      if (this.hitStopTimer > 0) {
        this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
        return;
      }
      if (this.serveTimer > 0) {
        this.serveTimer -= dt;
        this.updatePlayerMovement(dt, input);
        this.updateCpuAI(dt);
        this.syncCharacterSprites();
        if (this.serveTimer <= 0) {
          this.launchServe();
        }
        return;
      }
      this.updatePlayerMovement(dt, input);
      this.updatePlayerChargeAndSwing(dt, input.chargeHoldType, input.swingReleaseType);
      this.updateCpuAI(dt);
      this.updateCpuSwing(dt);
      this.updateHane(dt);
      this.syncCharacterSprites();
    }
    animateIdlePose() {
      const bob = Math.sin(this.elapsedTime * 3.2) * 0.012;
      this.setCharacterPose(this.playerSprite, "player_akane", 0);
      this.playerSprite.setPosition(this.playerX, GROUND_Y);
      this.playerSprite.setScale(0.66 - bob, 0.66 + bob);
      this.playerSprite.setRotation(0);
      this.setCharacterPose(this.cpuSprite, "cpu_sumire", 0);
      this.cpuSprite.setPosition(this.cpuX, GROUND_Y);
      this.cpuSprite.setScale(0.66 + bob, 0.66 - bob);
      this.cpuSprite.setRotation(0);
      this.syncCharacterFaceInk();
    }
    updatePlayerMovement(dt, input) {
      const baseSpeed = 680;
      const maxSpeed = this.isCharging ? baseSpeed * 0.76 : baseSpeed;
      const prevX = this.playerX;
      if (Math.abs(input.moveAxis) > 0.01) {
        this.playerX += input.moveAxis * maxSpeed * dt;
      } else if (input.targetWorldX !== null) {
        const desired = import_phaser4.default.Math.Clamp(input.targetWorldX, PLAYER_MIN_X, PLAYER_MAX_X);
        const diff = desired - this.playerX;
        const step = Math.sign(diff) * Math.min(Math.abs(diff), maxSpeed * 1.45 * dt);
        this.playerX += step;
      }
      this.playerX = import_phaser4.default.Math.Clamp(this.playerX, PLAYER_MIN_X, PLAYER_MAX_X);
      this.playerVx = (this.playerX - prevX) / Math.max(dt, 1e-3);
    }
    updatePlayerChargeAndSwing(dt, chargeHoldType, swingReleaseType) {
      if (swingReleaseType !== null) {
        const rawRatio = this.isCharging ? import_phaser4.default.Math.Clamp(this.chargeTime / MAX_CHARGE_TIME, 0, 1) : 0;
        const effectivePower = this.chargeTime >= QUICK_TAP_THRESHOLD ? rawRatio : 0;
        this.cancelCharge();
        this.tryStartPlayerSwing(swingReleaseType, effectivePower);
      } else if (chargeHoldType !== null && this.playerSwingCooldown <= 0) {
        if (!this.isCharging || this.chargeType !== chargeHoldType) {
          this.isCharging = true;
          this.chargeType = chargeHoldType;
          this.chargeTime = 0;
          this.chargeMaxNotified = false;
        }
        this.chargeTime = Math.min(MAX_CHARGE_TIME, this.chargeTime + dt);
        const ratio = this.chargeTime / MAX_CHARGE_TIME;
        if (ratio >= 0.98 && !this.chargeMaxNotified) {
          this.chargeMaxNotified = true;
          this.audio.playChargeMax();
        }
        if (this.chargeTime >= 0.09) {
          this.chargeContainer.setVisible(true);
          this.chargeContainer.setPosition(this.playerX, GROUND_Y + 28);
          this.chargeBarFill.setScale(Math.max(0.02, ratio), 1);
          if (ratio >= 0.92) {
            const pulse = Math.sin(this.elapsedTime * 28) > 0;
            this.chargeBarFill.setFillStyle(pulse ? 16774300 : 16758830, 1);
            this.chargeMaxLabel.setVisible(true);
            this.chargeMaxLabel.setText(this.chargeType === "upper" ? "MAX \u30ED\u30D6\uFF01" : "MAX\uFF01");
            this.chargeMaxLabel.setColor(this.chargeType === "upper" ? "#8ef0ff" : "#ffe86b");
            this.chargeSparkTimer -= dt;
            if (this.chargeSparkTimer <= 0) {
              this.chargeSparkTimer = 0.08;
              this.spawnChargeSpark(
                this.playerX + import_phaser4.default.Math.Between(-36, 36),
                GROUND_Y - import_phaser4.default.Math.Between(20, 110),
                this.chargeType === "upper" ? 8317183 : 16769638
              );
            }
          } else {
            this.chargeMaxLabel.setVisible(false);
            const col = this.chargeType === "upper" ? ratio > 0.5 ? 4577023 : 9169407 : ratio > 0.5 ? 16743209 : 16769126;
            this.chargeBarFill.setFillStyle(col, 1);
          }
        }
      } else if (this.isCharging) {
        this.cancelCharge();
      }
      if (this.playerSwingTimer > 0) {
        this.playerSwingTimer = Math.max(0, this.playerSwingTimer - dt);
      }
      if (this.playerSwingActive > 0) {
        this.playerSwingActive = Math.max(0, this.playerSwingActive - dt);
        if (!this.playerSwingHitUsed && this.haneActive && this.haneLastHitter === "cpu") {
          this.checkPlayerHit();
        }
      }
      if (this.playerSwingCooldown > 0) {
        this.playerSwingCooldown = Math.max(0, this.playerSwingCooldown - dt);
      }
      if (this.playerFlinchTimer > 0) {
        this.playerFlinchTimer = Math.max(0, this.playerFlinchTimer - dt);
      }
    }
    tryStartPlayerSwing(type, power) {
      if (this.playerSwingCooldown > 0) return;
      this.playerSwingType = type;
      this.playerSwingPower = power;
      this.playerSwingDuration = type === "upper" ? 0.34 : 0.26;
      this.playerSwingTimer = this.playerSwingDuration;
      this.playerSwingActive = type === "upper" ? 0.24 : 0.21;
      this.playerSwingCooldown = type === "upper" ? 0.36 : 0.32;
      this.playerSwingHitUsed = false;
      this.audio.playSwing(type, power);
      this.showSwingArc("player", type, power);
      if (this.haneActive && this.haneLastHitter === "cpu") {
        this.checkPlayerHit();
      }
    }
    showSwingArc(side, type, power) {
      const isUpper = type === "upper";
      if (side === "player") {
        const sp = this.playerSwingArcSprite;
        sp.setTexture(isUpper ? "swing_arc_upper_tex" : "swing_arc_side_tex");
        sp.setFlipX(false);
        this.playerArcType = type;
        this.playerArcMaxTimer = isUpper ? 0.28 : 0.22;
        this.playerArcTimer = this.playerArcMaxTimer;
        this.playerArcBaseScale = (isUpper ? 0.86 : 1) + power * 0.32;
        this.playerArcStartX = this.playerX + (isUpper ? 54 : 52);
        this.playerArcStartY = GROUND_Y - (isUpper ? 102 : 118);
        sp.setPosition(this.playerArcStartX, this.playerArcStartY);
        sp.setScale(isUpper ? this.playerArcBaseScale * 0.78 : this.playerArcBaseScale);
        sp.setRotation(isUpper ? 0.34 : 0);
        const tint = power >= 0.92 ? isUpper ? 8320767 : 16762939 : isUpper ? 8186111 : 16769405;
        sp.setTint(tint);
        sp.setAlpha(0.96);
        sp.setVisible(true);
        if (isUpper) {
          this.spawnScoopArcSparks(this.playerX + 34, GROUND_Y - 72, 1, tint, power);
        }
      } else {
        const sp = this.cpuSwingArcSprite;
        sp.setTexture(isUpper ? "swing_arc_upper_tex" : "swing_arc_side_tex");
        sp.setFlipX(true);
        this.cpuArcType = type;
        this.cpuArcMaxTimer = isUpper ? 0.28 : 0.18;
        this.cpuArcTimer = this.cpuArcMaxTimer;
        this.cpuArcBaseScale = isUpper ? 0.84 : 1;
        this.cpuArcStartX = this.cpuX - (isUpper ? 54 : 52);
        this.cpuArcStartY = GROUND_Y - (isUpper ? 102 : 118);
        sp.setPosition(this.cpuArcStartX, this.cpuArcStartY);
        sp.setScale(isUpper ? this.cpuArcBaseScale * 0.78 : this.cpuArcBaseScale);
        sp.setRotation(isUpper ? -0.34 : 0);
        const tint = isUpper ? 11853055 : 13678847;
        sp.setTint(tint);
        sp.setAlpha(0.92);
        sp.setVisible(true);
        if (isUpper) {
          this.spawnScoopArcSparks(this.cpuX - 34, GROUND_Y - 72, -1, tint, 0.2);
        }
      }
    }
    spawnScoopArcSparks(originX, originY, dir, tint, power) {
      const count = power >= 0.5 ? 5 : 3;
      for (let i = 0; i < count; i++) {
        const b = this.acquireBurst();
        if (!b) break;
        const frac = i / Math.max(1, count - 1);
        const angle = import_phaser4.default.Math.Linear(Math.PI * 0.48, -Math.PI * 0.34, frac);
        const r = 56 + frac * 34;
        const sx = originX + Math.cos(angle) * r * dir;
        const sy = originY + Math.sin(angle) * r;
        b.active = true;
        b.vx = dir * import_phaser4.default.Math.FloatBetween(55, 130);
        b.vy = import_phaser4.default.Math.FloatBetween(-260, -150) - power * 70;
        b.gravity = 120;
        b.life = 0;
        b.maxLife = 0.28 + frac * 0.1;
        b.startScale = 0.55 + power * 0.35;
        b.sprite.setTexture("spark_tex");
        b.sprite.setTint(tint);
        b.sprite.setPosition(sx, sy);
        b.sprite.setScale(b.startScale);
        b.sprite.setAlpha(0.92);
        b.sprite.setVisible(true);
      }
    }
    updateSwingArcs(dt) {
      if (this.playerArcTimer > 0) {
        this.playerArcTimer = Math.max(0, this.playerArcTimer - dt);
        const p = 1 - this.playerArcTimer / Math.max(this.playerArcMaxTimer, 0.01);
        if (this.playerArcType === "upper") {
          const easeOut = 1 - (1 - p) * (1 - p);
          this.playerSwingArcSprite.setPosition(
            this.playerArcStartX + easeOut * 16,
            this.playerArcStartY - easeOut * 46
          );
          this.playerSwingArcSprite.setRotation(import_phaser4.default.Math.Linear(0.34, -0.22, easeOut));
          this.playerSwingArcSprite.setScale(
            this.playerArcBaseScale * import_phaser4.default.Math.Linear(0.78, 1.12, easeOut)
          );
          const alpha = p < 0.2 ? import_phaser4.default.Math.Linear(0.45, 0.98, p / 0.2) : (1 - (p - 0.2) / 0.8) * 0.98;
          this.playerSwingArcSprite.setAlpha(Math.max(0, alpha));
        } else {
          this.playerSwingArcSprite.setAlpha(1 - p);
        }
        if (this.playerArcTimer <= 0) {
          this.playerSwingArcSprite.setVisible(false);
        }
      }
      if (this.cpuArcTimer > 0) {
        this.cpuArcTimer = Math.max(0, this.cpuArcTimer - dt);
        const p = 1 - this.cpuArcTimer / Math.max(this.cpuArcMaxTimer, 0.01);
        if (this.cpuArcType === "upper") {
          const easeOut = 1 - (1 - p) * (1 - p);
          this.cpuSwingArcSprite.setPosition(
            this.cpuArcStartX - easeOut * 16,
            this.cpuArcStartY - easeOut * 46
          );
          this.cpuSwingArcSprite.setRotation(import_phaser4.default.Math.Linear(-0.34, 0.22, easeOut));
          this.cpuSwingArcSprite.setScale(
            this.cpuArcBaseScale * import_phaser4.default.Math.Linear(0.78, 1.12, easeOut)
          );
          const alpha = p < 0.2 ? import_phaser4.default.Math.Linear(0.45, 0.94, p / 0.2) : (1 - (p - 0.2) / 0.8) * 0.94;
          this.cpuSwingArcSprite.setAlpha(Math.max(0, alpha));
        } else {
          this.cpuSwingArcSprite.setAlpha(1 - p);
        }
        if (this.cpuArcTimer <= 0) {
          this.cpuSwingArcSprite.setVisible(false);
        }
      }
    }
    checkPlayerHit() {
      const isUpper = this.playerSwingType === "upper";
      const strikeX = this.playerX + (isUpper ? 54 : 60);
      const strikeY = GROUND_Y - (isUpper ? 84 : 116);
      const maxRange = isUpper ? 148 : 132;
      const dx = this.haneX - strikeX;
      const dy = this.haneY - strikeY;
      const dist = Math.hypot(dx, dy);
      if (dist > maxRange) return;
      this.playerSwingHitUsed = true;
      const power = this.playerSwingPower;
      const isMaxCharge = power >= 0.92;
      const isCharged = power >= 0.25;
      const isPerfect = isUpper ? dist < 74 : dist < 62 && this.haneY < GROUND_Y - 56;
      const quality = isPerfect || isMaxCharge ? "perfect" : "good";
      this.rally += 1;
      this.haneLastHitter = "player";
      this.haneIsPower = isMaxCharge || isCharged && isPerfect;
      this.haneIsSmash = !isUpper && (isPerfect || isCharged);
      this.haneIsLob = isUpper;
      const rallyBoost = Math.min(this.rally * 14, 160);
      const cpuFrontThreshold = CPU_HOME_X - 40;
      const dropTargetY = GROUND_Y - 56;
      const driveTargetY = GROUND_Y - 76;
      if (isUpper) {
        const lobZone = isCharged ? this.cpuX >= cpuFrontThreshold ? "front" : "deep" : Math.random() < 0.55 ? "front" : Math.random() < 0.72 ? "mid" : "deep";
        const targetCpuX = this.pickCourtZoneX("cpu", lobZone);
        this.haneGravityMult = isMaxCharge ? 1.56 : import_phaser4.default.Math.Linear(1.44, 1.54, power);
        this.haneDragMult = lobZone === "front" ? import_phaser4.default.Math.Linear(1.55, 1.15, power) : lobZone === "mid" ? import_phaser4.default.Math.Linear(1.25, 0.88, power) : import_phaser4.default.Math.Linear(0.85, 0.52, power);
        const baseFlight = lobZone === "front" ? import_phaser4.default.Math.Linear(1.46, 1.32, power) : isMaxCharge ? 1.34 : import_phaser4.default.Math.Linear(1.5, 1.36, power);
        const flightTime = import_phaser4.default.Math.Clamp(baseFlight - rallyBoost * 6e-4, 1.18, 1.54);
        const vel = this.solveBallisticVelocity(
          this.haneX,
          this.haneY,
          targetCpuX,
          dropTargetY,
          flightTime,
          this.haneGravityMult,
          this.haneDragMult
        );
        this.haneVx = vel.vx;
        this.haneVy = vel.vy;
        if (isMaxCharge) {
          this.hitStopTimer = 0.06;
          this.shakeMaxTimer = 0.18;
          this.shakeTimer = 0.18;
          this.shakeIntensity = 9.5;
          this.triggerImpactRing(this.haneX, this.haneY, 8320767, 2.2);
          this.spawnWindStreaks(this.haneX, this.haneY, this.haneVx, this.haneVy, 9368831, 7);
          this.spawnCallout(this.haneX, this.haneY - 52, "\u5929\u7A7A\u30D1\u30EF\u30FC\u30ED\u30D6\uFF01", "#8ef4ff", 32);
        } else if (isCharged) {
          this.hitStopTimer = 0.035;
          this.shakeMaxTimer = 0.12;
          this.shakeTimer = 0.12;
          this.shakeIntensity = 5.5;
          this.spawnWindStreaks(this.haneX, this.haneY, this.haneVx, this.haneVy, 11071743, 4);
          this.spawnCallout(this.haneX, this.haneY - 46, "\u9AD8\u30ED\u30D6\uFF01", "#a8f0ff", 27);
        } else {
          this.spawnCallout(this.haneX, this.haneY - 40, "\u3059\u304F\u3044\u4E0A\u3052\uFF01", "#d6f7ff", 24);
        }
      } else if (isMaxCharge) {
        const targetCpuX = this.cpuX >= cpuFrontThreshold ? import_phaser4.default.Math.Between(CPU_MIN_X + 60, CPU_MIN_X + 260) : import_phaser4.default.Math.Between(CPU_MAX_X - 240, CPU_MAX_X - 30);
        this.haneGravityMult = 0.24;
        this.haneDragMult = 0.16;
        const flightTime = import_phaser4.default.Math.Clamp(0.49 - rallyBoost * 5e-4, 0.39, 0.51);
        const vel = this.solveBallisticVelocity(
          this.haneX,
          this.haneY,
          targetCpuX,
          GROUND_Y - 110,
          flightTime,
          this.haneGravityMult,
          this.haneDragMult
        );
        this.haneVx = Math.max(vel.vx, 1750);
        this.haneVy = import_phaser4.default.Math.Clamp(vel.vy, -110, 45);
        this.hitStopTimer = 0.085;
        this.shakeMaxTimer = 0.24;
        this.shakeTimer = 0.24;
        this.shakeIntensity = 15;
        this.triggerImpactRing(this.haneX, this.haneY, 16765517, 2.7);
        this.spawnWindStreaks(this.haneX, this.haneY, this.haneVx, this.haneVy, 16770155, 9);
        this.spawnCallout(this.haneX, this.haneY - 54, "\u6E3E\u8EAB\u306E\u4E00\u6483\uFF01", "#ffdf4d", 36);
      } else if (isPerfect || isCharged) {
        const driveZone = this.cpuX >= cpuFrontThreshold ? Math.random() < 0.72 ? "front" : "deep" : Math.random() < 0.32 ? "front" : "deep";
        const targetCpuX = this.pickCourtZoneX("cpu", driveZone);
        this.haneGravityMult = driveZone === "front" ? import_phaser4.default.Math.Linear(1.02, 0.72, power) : isCharged ? import_phaser4.default.Math.Linear(0.84, 0.44, power) : 0.88;
        this.haneDragMult = driveZone === "front" ? import_phaser4.default.Math.Linear(1.48, 0.95, power) : isCharged ? import_phaser4.default.Math.Linear(0.88, 0.44, power) : 0.86;
        const baseFlight = driveZone === "front" ? import_phaser4.default.Math.Linear(0.94, 0.68, power) : isCharged ? import_phaser4.default.Math.Linear(0.92, 0.62, power) : 0.9;
        const flightTime = import_phaser4.default.Math.Clamp(baseFlight - rallyBoost * 8e-4, 0.54, 0.96);
        const vel = this.solveBallisticVelocity(
          this.haneX,
          this.haneY,
          targetCpuX,
          driveZone === "front" ? dropTargetY : driveTargetY,
          flightTime,
          this.haneGravityMult,
          this.haneDragMult
        );
        this.haneVx = vel.vx;
        this.haneVy = vel.vy;
        this.hitStopTimer = 0.045 + power * 0.025;
        this.shakeMaxTimer = 0.16;
        this.shakeTimer = 0.16;
        this.shakeIntensity = 7.5 + power * 5;
        if (isCharged) {
          this.triggerImpactRing(this.haneX, this.haneY, 16767334, 1.85 + power * 0.5);
          this.spawnWindStreaks(this.haneX, this.haneY, this.haneVx, this.haneVy, 16771205, 5);
        }
        this.spawnCallout(
          this.haneX,
          this.haneY - 48,
          isCharged ? "\u5F37\u6253\uFF01" : "\u4F1A\u5FC3\uFF01",
          "#ffe45e",
          30
        );
      } else {
        const frontChance = this.playerX > PLAYER_HOME_X + 80 || this.cpuX > CPU_HOME_X + 40 ? 0.52 : 0.4;
        const roll = Math.random();
        const zone = roll < frontChance ? "front" : roll < frontChance + 0.35 ? "mid" : "deep";
        const targetCpuX = this.pickCourtZoneX("cpu", zone);
        this.haneGravityMult = zone === "front" ? 1.08 : zone === "mid" ? 1.02 : 0.96;
        this.haneDragMult = zone === "front" ? 1.55 : zone === "mid" ? 1.15 : 0.85;
        const baseFlight = zone === "front" ? 1.12 : zone === "mid" ? 1.14 : 1.16;
        const flightTime = import_phaser4.default.Math.Clamp(baseFlight - rallyBoost * 9e-4, 0.88, 1.2);
        const vel = this.solveBallisticVelocity(
          this.haneX,
          this.haneY,
          targetCpuX,
          dropTargetY,
          flightTime,
          this.haneGravityMult,
          this.haneDragMult
        );
        this.haneVx = vel.vx;
        this.haneVy = vel.vy;
        this.spawnCallout(this.haneX, this.haneY - 38, "\u30AB\u30FC\u30F3\uFF01", "#fff5dc", 24);
      }
      this.haneWindEmitTimer = 0;
      this.audio.playHit(quality, power);
      this.spawnHitBurst(this.haneX, this.haneY, quality === "perfect", isMaxCharge);
      this.updateHudTexts();
      this.planCpuReturn();
      if (navigator.vibrate) {
        navigator.vibrate(isMaxCharge ? 35 : quality === "perfect" ? 20 : 10);
      }
    }
    planCpuReturn() {
      if (this.haneVx <= 10) {
        this.cpuTargetX = CPU_HOME_X;
        return;
      }
      const cfg = DIFFICULTY_CONFIGS[this.difficulty];
      const g = HANE_GRAVITY * this.haneGravityMult;
      const d = HANE_AIR_DRAG_X * this.haneDragMult;
      let simX = this.haneX;
      let simY = this.haneY;
      let simVx = this.haneVx;
      let simVy = this.haneVy;
      const step = 1 / 60;
      for (let i = 0; i < 240; i++) {
        simVx *= Math.max(0, 1 - d * step);
        simVy += g * step;
        simX += simVx * step;
        simY += simVy * step;
        if (simVy > 0 && simY >= GROUND_Y - 96) {
          break;
        }
        if (simX >= CPU_MAX_X - 40 && simY >= GROUND_Y - 180) {
          break;
        }
      }
      const roundScale = (this.round - 1) * 0.015;
      const powerBonus = this.haneIsPower ? 0.16 : 0;
      const smashBonus = this.haneIsSmash ? cfg.smashMissBonus : 0;
      const lobBonus = this.haneIsLob ? cfg.lobMissBonus : 0;
      const rallyFatigue = this.rally * 0.022;
      const missChance = import_phaser4.default.Math.Clamp(
        cfg.baseMissChance + smashBonus + lobBonus + powerBonus + rallyFatigue - roundScale,
        0.02,
        0.78
      );
      const missOffset = this.difficulty === "hard" ? 92 : 110;
      this.cpuMissBias = Math.random() < missChance ? Math.random() < 0.5 ? -missOffset : missOffset : import_phaser4.default.Math.Between(-cfg.aimJitter, cfg.aimJitter);
      const extraDelay = (this.haneIsPower ? 0.08 : 0) + (this.haneIsLob ? 0.05 : 0);
      this.cpuReactionDelay = import_phaser4.default.Math.FloatBetween(cfg.reactionMin, cfg.reactionMax) + extraDelay + Math.min(this.rally * 3e-3, 0.03);
      this.cpuTargetX = import_phaser4.default.Math.Clamp(simX + 54 + this.cpuMissBias, CPU_MIN_X, CPU_MAX_X);
    }
    updateCpuAI(dt) {
      const cfg = DIFFICULTY_CONFIGS[this.difficulty];
      if (this.cpuReactionDelay > 0) {
        this.cpuReactionDelay = Math.max(0, this.cpuReactionDelay - dt);
      }
      const desiredX = this.haneActive && this.haneLastHitter === "player" && this.cpuReactionDelay <= 0 ? this.cpuTargetX : CPU_HOME_X;
      const cpuSpeed = cfg.cpuBaseSpeed + (this.round - 1) * cfg.cpuRoundSpeedStep;
      const prevX = this.cpuX;
      const diff = desiredX - this.cpuX;
      if (Math.abs(diff) > 6) {
        this.cpuX += Math.sign(diff) * Math.min(Math.abs(diff), cpuSpeed * dt);
      }
      this.cpuX = import_phaser4.default.Math.Clamp(this.cpuX, CPU_MIN_X, CPU_MAX_X);
      this.cpuVx = (this.cpuX - prevX) / Math.max(dt, 1e-3);
      if (this.haneActive && this.haneLastHitter === "player" && this.cpuSwingCooldown <= 0) {
        const strikeX = this.cpuX - 60;
        const strikeY = GROUND_Y - 116;
        const dist = Math.hypot(this.haneX - strikeX, this.haneY - strikeY);
        if (dist < 108 && this.haneVy > -160) {
          const useUpper = this.haneY > GROUND_Y - 96 || this.haneX > CPU_HOME_X + 120 && Math.random() < 0.25;
          this.cpuSwingType = useUpper ? "upper" : "normal";
          this.cpuSwingDuration = useUpper ? 0.34 : 0.26;
          this.cpuSwingTimer = this.cpuSwingDuration;
          this.cpuSwingActive = useUpper ? 0.22 : 0.18;
          this.cpuSwingCooldown = this.difficulty === "hard" ? 0.34 : 0.4;
          this.cpuSwingHitUsed = false;
          this.audio.playSwing(this.cpuSwingType, 0);
          this.showSwingArc("cpu", this.cpuSwingType, 0);
        }
      }
    }
    updateCpuSwing(dt) {
      const cfg = DIFFICULTY_CONFIGS[this.difficulty];
      if (this.cpuSwingTimer > 0) {
        this.cpuSwingTimer = Math.max(0, this.cpuSwingTimer - dt);
      }
      if (this.cpuSwingActive > 0) {
        this.cpuSwingActive = Math.max(0, this.cpuSwingActive - dt);
        if (!this.cpuSwingHitUsed && this.haneActive && this.haneLastHitter === "player") {
          const isUpper = this.cpuSwingType === "upper";
          const strikeX = this.cpuX - (isUpper ? 54 : 60);
          const strikeY = GROUND_Y - (isUpper ? 88 : 116);
          const dist = Math.hypot(this.haneX - strikeX, this.haneY - strikeY);
          if (dist < (isUpper ? 124 : 114)) {
            this.cpuSwingHitUsed = true;
            const isPerfect = !isUpper && dist < 54 && Math.random() < cfg.smashRate;
            this.rally += 1;
            this.haneLastHitter = "cpu";
            this.haneIsSmash = isPerfect;
            this.haneIsPower = false;
            this.haneIsLob = isUpper;
            const playerMidX = PLAYER_HOME_X + 20;
            let zone;
            if (this.difficulty === "hard" && isPerfect) {
              zone = this.playerX < playerMidX ? "front" : "deep";
            } else if (this.difficulty === "easy") {
              const roll = Math.random();
              zone = roll < 0.38 ? "front" : roll < 0.78 ? "mid" : "deep";
            } else {
              const frontWeight = this.playerX < PLAYER_HOME_X - 40 ? 0.52 : 0.38;
              const roll = Math.random();
              zone = roll < frontWeight ? "front" : roll < frontWeight + 0.32 ? "mid" : "deep";
            }
            const targetPlayerX = this.pickCourtZoneX("player", zone);
            const dropTargetY = GROUND_Y - 56;
            const driveTargetY = GROUND_Y - 74;
            if (isUpper) {
              this.haneGravityMult = zone === "front" ? 1.5 : 1.44;
              this.haneDragMult = zone === "front" ? 1.55 : zone === "mid" ? 1.22 : 0.88;
              const rallyBoost = Math.min(this.rally * 8, 90);
              const flightTime = import_phaser4.default.Math.Clamp(
                (zone === "front" ? 1.42 : 1.46) * cfg.returnFlightMult - rallyBoost * 7e-4,
                1.18,
                1.6
              );
              const vel = this.solveBallisticVelocity(
                this.haneX,
                this.haneY,
                targetPlayerX,
                dropTargetY,
                flightTime,
                this.haneGravityMult,
                this.haneDragMult
              );
              this.haneVx = vel.vx;
              this.haneVy = vel.vy;
              this.audio.playHit("good");
              this.spawnHitBurst(this.haneX, this.haneY, false, false);
              this.spawnCallout(this.haneX, this.haneY - 40, "\u3059\u304F\u3044\u4E0A\u3052\uFF01", "#c8e8ff", 23);
            } else {
              this.haneGravityMult = isPerfect ? zone === "front" ? 0.96 : 0.78 : zone === "front" ? 1.08 : zone === "mid" ? 1.02 : 0.96;
              this.haneDragMult = isPerfect ? zone === "front" ? 1.38 : 0.78 : zone === "front" ? 1.58 : zone === "mid" ? 1.16 : 0.85;
              const rallyBoost = Math.min(this.rally * 10, 110);
              const baseFlight = (isPerfect ? zone === "front" ? 0.94 : 0.9 : zone === "front" ? 1.14 : 1.18) * cfg.returnFlightMult;
              const flightTime = import_phaser4.default.Math.Clamp(baseFlight - rallyBoost * 9e-4, 0.76, 1.38);
              const vel = this.solveBallisticVelocity(
                this.haneX,
                this.haneY,
                targetPlayerX,
                isPerfect && zone !== "front" ? driveTargetY : dropTargetY,
                flightTime,
                this.haneGravityMult,
                this.haneDragMult
              );
              this.haneVx = vel.vx;
              this.haneVy = vel.vy;
              this.audio.playHit(isPerfect ? "perfect" : "good");
              this.spawnHitBurst(this.haneX, this.haneY, isPerfect, false);
              this.spawnCallout(
                this.haneX,
                this.haneY - 40,
                isPerfect ? "\u92ED\u3044\uFF01" : "\u30DD\u30F3\uFF01",
                isPerfect ? "#d4b8ff" : "#fff5dc",
                isPerfect ? 26 : 22
              );
            }
            this.updateHudTexts();
          }
        }
      }
      if (this.cpuSwingCooldown > 0) {
        this.cpuSwingCooldown = Math.max(0, this.cpuSwingCooldown - dt);
      }
      if (this.cpuFlinchTimer > 0) {
        this.cpuFlinchTimer = Math.max(0, this.cpuFlinchTimer - dt);
      }
    }
    updateHane(dt) {
      if (!this.haneActive) return;
      const drag = HANE_AIR_DRAG_X * this.haneDragMult;
      const gravity = HANE_GRAVITY * this.haneGravityMult;
      this.haneVx *= Math.max(0, 1 - drag * dt);
      this.haneVy += gravity * dt;
      this.haneX += this.haneVx * dt;
      this.haneY += this.haneVy * dt;
      if (this.haneX < 75) {
        this.haneX = 75;
        this.haneVx = Math.abs(this.haneVx) * 0.48;
      } else if (this.haneX > WORLD_W - 75) {
        this.haneX = WORLD_W - 75;
        this.haneVx = -Math.abs(this.haneVx) * 0.48;
      }
      const angle = Math.atan2(this.haneVy, this.haneVx) - Math.PI / 2;
      this.haneSprite.setPosition(this.haneX, this.haneY);
      this.haneSprite.setRotation(angle);
      const speed = Math.hypot(this.haneVx, this.haneVy);
      if (this.haneIsPower && !this.haneIsLob && speed > 1100) {
        this.haneSprite.setScale(0.21, 0.29);
      } else {
        this.haneSprite.setScale(0.24, 0.24);
      }
      const heightRatio = import_phaser4.default.Math.Clamp((GROUND_Y - this.haneY) / 480, 0, 1);
      this.haneShadow.setPosition(this.haneX, GROUND_Y + 4);
      this.haneShadow.setScale(1 - heightRatio * 0.52);
      this.haneShadow.setAlpha(0.42 - heightRatio * 0.24);
      if (this.haneIsPower || this.haneIsSmash && speed > 1e3) {
        this.haneWindEmitTimer -= dt;
        if (this.haneWindEmitTimer <= 0) {
          this.haneWindEmitTimer = this.haneIsPower ? 0.032 : 0.06;
          this.spawnWindStreaks(
            this.haneX,
            this.haneY,
            this.haneVx,
            this.haneVy,
            this.haneIsLob ? 9368831 : 16770155,
            1
          );
        }
      }
      const maxTrail = this.haneIsPower ? TRAIL_POOL_SIZE : this.haneIsSmash ? 14 : 8;
      this.haneTrailPoints.push({ x: this.haneX, y: this.haneY, rot: angle });
      while (this.haneTrailPoints.length > maxTrail) {
        this.haneTrailPoints.shift();
      }
      const trailTint = this.haneIsPower ? this.haneIsLob ? 7139071 : 16754724 : this.haneIsLob ? 8186111 : this.haneIsSmash ? 16769642 : 16774624;
      const len = this.haneTrailPoints.length;
      for (let i = 0; i < TRAIL_POOL_SIZE; i++) {
        const dot = this.haneTrailSprites[i];
        if (i < len - 1) {
          const pt = this.haneTrailPoints[i];
          const t = (i + 1) / len;
          dot.setVisible(true);
          dot.setPosition(pt.x, pt.y);
          dot.setTint(trailTint);
          dot.setScale((this.haneIsPower ? 0.88 : this.haneIsSmash ? 0.58 : 0.36) * t);
          dot.setAlpha(t * (this.haneIsPower ? 0.86 : this.haneIsSmash ? 0.62 : 0.36));
        } else {
          dot.setVisible(false);
        }
      }
      const showGhosts = (this.haneIsPower || this.haneIsSmash) && len >= 4;
      for (let g = 0; g < GHOST_POOL_SIZE; g++) {
        const ghost = this.haneGhostSprites[g];
        if (showGhosts) {
          const idx = len - 1 - (g + 1) * (this.haneIsPower ? 2 : 3);
          if (idx >= 0) {
            const pt = this.haneTrailPoints[idx];
            const fade = 1 - (g + 1) / (GHOST_POOL_SIZE + 1);
            ghost.setVisible(true);
            ghost.setPosition(pt.x, pt.y);
            ghost.setRotation(pt.rot);
            ghost.setScale(0.24 * (0.92 - g * 0.06));
            ghost.setTint(this.haneIsLob ? 8187647 : 16763972);
            ghost.setAlpha(fade * (this.haneIsPower ? 0.62 : 0.36));
          } else {
            ghost.setVisible(false);
          }
        } else {
          ghost.setVisible(false);
        }
      }
      if (this.haneLastHitter === "cpu" && this.haneX < CENTER_X + 80) {
        const dist = Math.hypot(this.haneX - (this.playerX + 60), this.haneY - (GROUND_Y - 116));
        if (dist < 155) {
          const inSweet = dist < 60 && this.haneY < GROUND_Y - 56;
          this.timingRingSprite.setVisible(true);
          this.timingRingSprite.setPosition(this.haneX, this.haneY);
          this.timingRingSprite.setScale(inSweet ? 0.64 : 0.52);
          this.timingRingSprite.setTint(inSweet ? 16769357 : 16777215);
          this.timingRingSprite.setAlpha(inSweet ? 0.92 : 0.55);
        } else {
          this.timingRingSprite.setVisible(false);
        }
      } else {
        this.timingRingSprite.setVisible(false);
      }
      if (this.haneY >= GROUND_Y - 12) {
        this.haneY = GROUND_Y - 12;
        this.haneSprite.setPosition(this.haneX, this.haneY);
        const loser = this.haneX < CENTER_X ? "player" : "cpu";
        this.finishRound(loser);
      }
    }
    syncCharacterSprites() {
      let py = GROUND_Y;
      let sx = 0.66;
      let sy = 0.66;
      let rot = 0;
      if (this.playerFlinchTimer > 0) {
        this.setCharacterPose(this.playerSprite, "player_akane", 3);
        this.playerSprite.clearTint();
      } else if (this.playerSwingTimer > 0) {
        this.playerSprite.clearTint();
        const t = 1 - this.playerSwingTimer / Math.max(this.playerSwingDuration, 0.01);
        if (this.playerSwingType === "upper") {
          if (t < 0.24) {
            const p = t / 0.24;
            this.setCharacterPose(this.playerSprite, "player_akane_scoop", 0);
            py = GROUND_Y + (1 - p) * 5;
            rot = 0.05 * (1 - p);
            sx = 0.66 + (1 - p) * 0.02;
            sy = 0.66 - (1 - p) * 0.03;
          } else {
            const f = (t - 0.24) / 0.76;
            this.setCharacterPose(this.playerSprite, "player_akane_scoop", 1);
            const lift = Math.sin(Math.min(1, f * 1.15) * Math.PI);
            py = GROUND_Y - lift * (12 + this.playerSwingPower * 8);
            rot = import_phaser4.default.Math.Linear(0.06, -0.07, Math.min(1, f * 1.5)) * (1 - f * 0.45);
            sx = 0.66 - lift * 0.02;
            sy = 0.66 + lift * (0.045 + this.playerSwingPower * 0.025);
          }
        } else {
          this.setCharacterPose(this.playerSprite, "player_akane", 2);
          const punch = Math.sin(t * Math.PI);
          rot = punch * (0.07 + this.playerSwingPower * 0.08);
          sx = 0.66 + punch * 0.04;
          sy = 0.66 - punch * 0.02;
        }
      } else if (this.isCharging && this.chargeTime >= 0.06) {
        const ratio = this.chargeTime / MAX_CHARGE_TIME;
        const isUpper = this.chargeType === "upper";
        if (isUpper) {
          this.setCharacterPose(this.playerSprite, "player_akane_scoop", 0);
          py = GROUND_Y + 6 * ratio;
          sx = 0.66 + ratio * 0.03;
          sy = 0.66 - ratio * 0.045;
          rot = 0.06 * ratio;
        } else {
          this.setCharacterPose(this.playerSprite, "player_akane", 0);
          py = GROUND_Y + 4 * ratio;
          sx = 0.66 + ratio * 0.045;
          sy = 0.66 - ratio * 0.055;
          rot = -0.09 * ratio;
        }
        const jitterX = ratio >= 0.92 ? Math.sin(this.elapsedTime * 55) * 2.5 : 0;
        this.playerSprite.setPosition(this.playerX + jitterX, py);
        if (ratio >= 0.92) {
          const flash = Math.sin(this.elapsedTime * 26) > 0;
          this.playerSprite.setTint(flash ? isUpper ? 12121343 : 16773288 : 16777215);
        } else {
          this.playerSprite.clearTint();
        }
        this.playerSprite.setScale(sx, sy);
        this.playerSprite.setRotation(rot);
        this.playerShadow.setPosition(this.playerX, GROUND_Y + 4);
        this.syncCpuSprite();
        return;
      } else if (Math.abs(this.playerVx) > 45) {
        this.setCharacterPose(this.playerSprite, "player_akane", 1);
        this.playerSprite.clearTint();
      } else {
        this.setCharacterPose(this.playerSprite, "player_akane", 0);
        this.playerSprite.clearTint();
      }
      this.playerSprite.setPosition(this.playerX, py);
      this.playerSprite.setScale(sx, sy);
      this.playerSprite.setRotation(rot);
      this.playerShadow.setPosition(this.playerX, GROUND_Y + 4);
      this.syncCpuSprite();
    }
    syncCpuSprite() {
      let cy = GROUND_Y;
      let sx = 0.66;
      let sy = 0.66;
      let rot = 0;
      if (this.cpuFlinchTimer > 0) {
        this.setCharacterPose(this.cpuSprite, "cpu_sumire", 3);
      } else if (this.cpuSwingTimer > 0) {
        if (this.cpuSwingType === "upper") {
          const t = 1 - this.cpuSwingTimer / Math.max(this.cpuSwingDuration, 0.01);
          if (t < 0.24) {
            const p = t / 0.24;
            this.setCharacterPose(this.cpuSprite, "cpu_sumire_scoop", 0);
            cy = GROUND_Y + (1 - p) * 5;
            rot = -0.05 * (1 - p);
            sx = 0.66 + (1 - p) * 0.02;
            sy = 0.66 - (1 - p) * 0.03;
          } else {
            const f = (t - 0.24) / 0.76;
            this.setCharacterPose(this.cpuSprite, "cpu_sumire_scoop", 1);
            const lift = Math.sin(Math.min(1, f * 1.15) * Math.PI);
            cy = GROUND_Y - lift * 12;
            rot = import_phaser4.default.Math.Linear(-0.06, 0.07, Math.min(1, f * 1.5)) * (1 - f * 0.45);
            sx = 0.66 - lift * 0.02;
            sy = 0.66 + lift * 0.045;
          }
        } else {
          this.setCharacterPose(this.cpuSprite, "cpu_sumire", 2);
        }
      } else if (Math.abs(this.cpuVx) > 45) {
        this.setCharacterPose(this.cpuSprite, "cpu_sumire", 1);
      } else {
        this.setCharacterPose(this.cpuSprite, "cpu_sumire", 0);
      }
      this.cpuSprite.setPosition(this.cpuX, cy);
      this.cpuSprite.setScale(sx, sy);
      this.cpuSprite.setRotation(rot);
      this.cpuShadow.setPosition(this.cpuX, GROUND_Y + 4);
      this.syncCharacterFaceInk();
    }
    finishRound(loser) {
      if (this.screen !== "playing") return;
      this.haneActive = false;
      this.timingRingSprite.setVisible(false);
      this.clearHaneTrail();
      this.cancelCharge();
      this.audio.playMiss();
      if (loser === "player") {
        this.cpuScore += 1;
        this.playerFlinchTimer = 1.5;
        this.setCharacterPose(this.playerSprite, "player_akane", 3);
        this.playerSprite.setRotation(0);
        this.playerSprite.setScale(0.66);
        this.nextServer = "player";
      } else {
        this.playerScore += 1;
        this.cpuFlinchTimer = 1.5;
        this.setCharacterPose(this.cpuSprite, "cpu_sumire", 3);
        this.cpuSprite.setRotation(0);
        this.cpuSprite.setScale(0.66);
        this.nextServer = "cpu";
      }
      this.syncCharacterFaceInk();
      const list = loser === "player" ? this.playerScribbles : this.cpuScribbles;
      const scribbleInfo = SCRIBBLE_CATALOG[list.length % SCRIBBLE_CATALOG.length];
      this.penaltyLoser = loser;
      this.penaltyScribble = scribbleInfo;
      this.penaltyTimer = 0;
      this.penaltyBrushPlayed = false;
      this.penaltyDone = false;
      this.penaltyOldInkDirty = true;
      this.penaltyNewInkFinished = false;
      this.updateHudTexts();
      this.setScreen("penalty");
      this.rebuildPenaltyOverlay(this.scale.width, this.scale.height);
      const loserName = loser === "player" ? "\u3042\u304B\u306D" : "\u3059\u307F\u308C";
      this.penaltyDescText.setText(`${loserName}\u306E\u9854\u306B\u300C${scribbleInfo.label}\u300D\uFF01`);
      this.renderPenaltyInkState();
    }
    renderPenaltyInkState() {
      const cx = this.scale.width / 2;
      const cy = this.penaltyPortraitY;
      const faceCenterY = cy + this.penaltyPortraitSize * 0.02;
      const faceRad = this.penaltyPortraitSize * 0.21;
      if (this.penaltyOldInkDirty) {
        this.penaltyOldInkDirty = false;
        const existing = this.penaltyLoser === "player" ? this.playerScribbles : this.cpuScribbles;
        this.penaltyOldInkGfx.clear();
        drawAllScribbles(this.penaltyOldInkGfx, existing, cx, faceCenterY, faceRad);
      }
      if (this.penaltyNewInkFinished) return;
      const drawProgress = import_phaser4.default.Math.Clamp((this.penaltyTimer - 0.25) / 1.1, 0, 1);
      this.penaltyNewInkGfx.clear();
      if (drawProgress > 0) {
        const tip = drawScribble(
          this.penaltyNewInkGfx,
          this.penaltyScribble.type,
          cx,
          faceCenterY,
          faceRad,
          drawProgress
        );
        this.penaltyBrush.setVisible(drawProgress < 1);
        this.penaltyBrush.setPosition(tip.x, tip.y);
        this.penaltyBrush.setRotation(Math.sin(this.penaltyTimer * 28) * 0.14);
        if (drawProgress >= 1) {
          this.penaltyNewInkFinished = true;
        }
      } else {
        const intro = import_phaser4.default.Math.Clamp(this.penaltyTimer / 0.25, 0, 1);
        this.penaltyBrush.setVisible(true);
        this.penaltyBrush.setPosition(
          import_phaser4.default.Math.Linear(cx + 150, cx + 10, intro),
          import_phaser4.default.Math.Linear(cy - 120, faceCenterY, intro)
        );
        this.penaltyBrush.setRotation(-0.2);
      }
    }
    updatePenaltyAnimation(dt, skipPressed) {
      this.penaltyTimer += dt;
      if (!this.penaltyBrushPlayed && this.penaltyTimer >= 0.25) {
        this.penaltyBrushPlayed = true;
        this.audio.playInkBrush();
      }
      this.renderPenaltyInkState();
      if (!this.penaltyDone && this.penaltyTimer >= 1.4) {
        this.penaltyDone = true;
        const list = this.penaltyLoser === "player" ? this.playerScribbles : this.cpuScribbles;
        list.push(this.penaltyScribble.type);
        this.refreshHudInk();
        this.refreshCharacterFaceInk();
        this.penaltyContinueText.setVisible(true);
      }
      if (this.penaltyDone && (this.penaltyTimer >= 2.65 || skipPressed)) {
        this.advanceAfterPenalty();
      }
    }
    advanceAfterPenalty() {
      if (this.round >= MAX_ROUNDS) {
        this.setScreen("gameover");
        if (this.playerScore > this.cpuScore) {
          this.audio.playVictory();
        } else {
          this.audio.playDefeat();
        }
        return;
      }
      this.round += 1;
      this.setScreen("playing");
      this.beginRound();
    }
    acquireBurst() {
      for (let i = 0; i < this.burstPool.length; i++) {
        if (!this.burstPool[i].active) return this.burstPool[i];
      }
      return null;
    }
    spawnChargeSpark(x, y, tint) {
      const b = this.acquireBurst();
      if (!b) return;
      b.active = true;
      b.vx = import_phaser4.default.Math.FloatBetween(-30, 30);
      b.vy = import_phaser4.default.Math.FloatBetween(-130, -70);
      b.gravity = -40;
      b.life = 0;
      b.maxLife = 0.32;
      b.startScale = 0.65;
      b.sprite.setTexture("spark_tex");
      b.sprite.setTint(tint);
      b.sprite.setPosition(x, y);
      b.sprite.setScale(b.startScale);
      b.sprite.setAlpha(0.95);
      b.sprite.setVisible(true);
    }
    spawnHitBurst(x, y, isPerfect, isMaxPower) {
      const count = isMaxPower ? 18 : isPerfect ? 12 : 6;
      for (let i = 0; i < count; i++) {
        const b = this.acquireBurst();
        if (!b) break;
        const a = i / count * Math.PI * 2 + import_phaser4.default.Math.FloatBetween(-0.2, 0.2);
        const spd = import_phaser4.default.Math.FloatBetween(
          isMaxPower ? 180 : isPerfect ? 140 : 80,
          isMaxPower ? 390 : isPerfect ? 300 : 185
        );
        const useInk = isMaxPower && i % 3 === 0;
        const key = useInk ? "ink_drop_tex" : isPerfect || isMaxPower ? "spark_tex" : "petal_tex";
        b.active = true;
        b.vx = Math.cos(a) * spd;
        b.vy = Math.sin(a) * spd - 45;
        b.gravity = 340;
        b.life = 0;
        b.maxLife = isMaxPower ? 0.5 : isPerfect ? 0.42 : 0.34;
        b.startScale = isMaxPower ? 1.2 : isPerfect ? 0.95 : 0.72;
        b.sprite.setTexture(key);
        if (useInk) {
          b.sprite.clearTint();
        } else if (isMaxPower && this.haneIsLob) {
          b.sprite.setTint(8318719);
        } else {
          b.sprite.clearTint();
        }
        b.sprite.setPosition(x, y);
        b.sprite.setScale(b.startScale);
        b.sprite.setAlpha(1);
        b.sprite.setVisible(true);
      }
    }
    spawnCallout(x, y, label, color, size) {
      let slot = null;
      for (let i = 0; i < this.calloutPool.length; i++) {
        if (!this.calloutPool[i].active) {
          slot = this.calloutPool[i];
          break;
        }
      }
      if (!slot) {
        slot = this.calloutPool[0];
      }
      slot.active = true;
      slot.vy = -65;
      slot.life = 0;
      slot.maxLife = 0.65;
      slot.text.setText(label);
      slot.text.setFontSize(`${size}px`);
      slot.text.setColor(color);
      slot.text.setPosition(x, y);
      slot.text.setAlpha(1);
      slot.text.setVisible(true);
    }
    triggerImpactRing(x, y, tint, maxScale) {
      this.impactRingMaxTimer = 0.28;
      this.impactRingTimer = this.impactRingMaxTimer;
      this.impactRingMaxScale = maxScale;
      this.impactRingSprite.setPosition(x, y);
      this.impactRingSprite.setTint(tint);
      this.impactRingSprite.setScale(0.35);
      this.impactRingSprite.setAlpha(0.95);
      this.impactRingSprite.setVisible(true);
    }
    updateImpactRing(dt) {
      if (this.impactRingTimer <= 0) return;
      this.impactRingTimer = Math.max(0, this.impactRingTimer - dt);
      const t = 1 - this.impactRingTimer / Math.max(this.impactRingMaxTimer, 0.01);
      const ease = 1 - (1 - t) * (1 - t);
      this.impactRingSprite.setScale(import_phaser4.default.Math.Linear(0.35, this.impactRingMaxScale, ease));
      this.impactRingSprite.setAlpha(1 - t);
      if (this.impactRingTimer <= 0) {
        this.impactRingSprite.setVisible(false);
      }
    }
    acquireWindStreak() {
      for (let i = 0; i < this.windPool.length; i++) {
        if (!this.windPool[i].active) return this.windPool[i];
      }
      return null;
    }
    spawnWindStreaks(x, y, vx, vy, tint, count) {
      const baseAngle = Math.atan2(vy, vx);
      const cos = Math.cos(baseAngle);
      const sin = Math.sin(baseAngle);
      for (let i = 0; i < count; i++) {
        const w = this.acquireWindStreak();
        if (!w) break;
        const spread = (Math.random() - 0.5) * 0.22;
        const ang = baseAngle + spread;
        const perp = (Math.random() - 0.5) * (count > 1 ? 66 : 36);
        const back = import_phaser4.default.Math.FloatBetween(8, count > 1 ? 52 : 28);
        const spd = import_phaser4.default.Math.FloatBetween(260, 620);
        w.active = true;
        w.vx = -Math.cos(ang) * spd;
        w.vy = -Math.sin(ang) * spd;
        w.life = 0;
        w.maxLife = import_phaser4.default.Math.FloatBetween(0.16, 0.28);
        w.startScaleX = import_phaser4.default.Math.FloatBetween(0.75, 1.55);
        w.startScaleY = import_phaser4.default.Math.FloatBetween(0.45, 0.95);
        w.sprite.setPosition(x - cos * back - sin * perp, y - sin * back + cos * perp);
        w.sprite.setRotation(ang);
        w.sprite.setTint(tint);
        w.sprite.setScale(w.startScaleX, w.startScaleY);
        w.sprite.setAlpha(0.88);
        w.sprite.setVisible(true);
      }
    }
    updateWindStreaks(dt) {
      for (let i = 0; i < this.windPool.length; i++) {
        const w = this.windPool[i];
        if (!w.active) continue;
        w.life += dt;
        w.sprite.x += w.vx * dt;
        w.sprite.y += w.vy * dt;
        const t = w.life / w.maxLife;
        w.sprite.setScale(w.startScaleX * (1 + t * 0.45), w.startScaleY * (1 - t * 0.75));
        w.sprite.setAlpha((1 - t) * 0.88);
        if (w.life >= w.maxLife) {
          w.active = false;
          w.sprite.setVisible(false);
        }
      }
    }
    updatePetals(dt) {
      for (let i = 0; i < this.petals.length; i++) {
        const p = this.petals[i];
        p.swayPhase += dt * 2.1;
        p.sprite.x += (p.vx + Math.sin(p.swayPhase) * 18) * dt;
        p.sprite.y += p.vy * dt;
        p.sprite.rotation += p.rotSpeed * dt;
        if (p.sprite.y > WORLD_H + 20) {
          p.sprite.y = -20;
          p.sprite.x = import_phaser4.default.Math.Between(0, WORLD_W + 120);
        }
        if (p.sprite.x < -30) {
          p.sprite.x = WORLD_W + 25;
        }
      }
      for (let i = 0; i < this.fgPetals.length; i++) {
        const p = this.fgPetals[i];
        p.swayPhase += dt * 2.6;
        p.sprite.x += (p.vx + Math.sin(p.swayPhase) * 28) * dt;
        p.sprite.y += p.vy * dt;
        p.sprite.rotation += p.rotSpeed * dt;
        if (p.sprite.y > WORLD_H + 40) {
          p.sprite.y = -30;
          p.sprite.x = import_phaser4.default.Math.Between(-200, WORLD_W + 240);
        }
        if (p.sprite.x < -260) {
          p.sprite.x = WORLD_W + 240;
        }
      }
    }
    updateCallouts(dt) {
      for (let i = 0; i < this.calloutPool.length; i++) {
        const c = this.calloutPool[i];
        if (!c.active) continue;
        c.life += dt;
        c.text.y += c.vy * dt;
        const t = c.life / c.maxLife;
        c.text.setAlpha(1 - t * t);
        if (c.life >= c.maxLife) {
          c.active = false;
          c.text.setVisible(false);
        }
      }
    }
    updateBursts(dt) {
      for (let i = 0; i < this.burstPool.length; i++) {
        const b = this.burstPool[i];
        if (!b.active) continue;
        b.life += dt;
        b.vy += b.gravity * dt;
        b.sprite.x += b.vx * dt;
        b.sprite.y += b.vy * dt;
        const t = b.life / b.maxLife;
        b.sprite.setScale(b.startScale * (1 - t * 0.8));
        b.sprite.setAlpha(1 - t);
        if (b.life >= b.maxLife) {
          b.active = false;
          b.sprite.setVisible(false);
        }
      }
    }
    getStateSnapshot() {
      return {
        screen: this.screen,
        difficulty: this.difficulty,
        score: this.playerScore,
        cpuScore: this.cpuScore,
        round: this.round,
        maxRounds: MAX_ROUNDS,
        rally: this.rally,
        lives: Math.max(0, MAX_ROUNDS - this.cpuScore),
        cameraX: Math.round(this.camX),
        inputMode: this.inputMgr ? this.inputMgr.getMode() : "mouse",
        playerScribbles: [...this.playerScribbles],
        cpuScribbles: [...this.cpuScribbles],
        player: {
          x: Math.round(this.playerX),
          y: GROUND_Y,
          swinging: this.playerSwingTimer > 0,
          swingType: this.playerSwingType,
          charging: this.isCharging,
          chargeRatio: this.isCharging ? Number(import_phaser4.default.Math.Clamp(this.chargeTime / MAX_CHARGE_TIME, 0, 1).toFixed(2)) : 0
        },
        cpu: {
          x: Math.round(this.cpuX),
          y: GROUND_Y,
          swinging: this.cpuSwingTimer > 0
        },
        hane: {
          x: Math.round(this.haneX),
          y: Math.round(this.haneY),
          vx: Math.round(this.haneVx),
          vy: Math.round(this.haneVy),
          active: this.haneActive
        }
      };
    }
    registerWindowHandle() {
      const self = this;
      window.game = {
        get state() {
          return self.getStateSnapshot();
        },
        sim(seconds) {
          const steps = Math.max(1, Math.round(seconds * 60));
          const dt = seconds / steps;
          for (let i = 0; i < steps; i++) {
            self.stepSimulation(dt);
          }
        },
        pause() {
          self.paused = true;
        },
        resume() {
          self.paused = false;
        },
        startMatch() {
          self.startMatch();
        },
        setDifficulty(diff) {
          self.setDifficulty(diff);
        },
        forceRoundEnd(loser) {
          self.finishRound(loser);
        }
      };
    }
  };

  // src/main.ts
  var audio = new GameAudio();
  var config = {
    type: import_phaser5.default.AUTO,
    parent: "game-container",
    width: window.innerWidth,
    height: window.innerHeight,
    backgroundColor: "#2b1a14",
    scale: {
      mode: import_phaser5.default.Scale.RESIZE,
      autoCenter: import_phaser5.default.Scale.NO_CENTER
    },
    render: {
      antialias: true,
      antialiasGL: false,
      mipmapFilter: "LINEAR_MIPMAP_LINEAR",
      powerPreference: "high-performance",
      batchSize: 4096,
      transparent: false,
      desynchronized: false
    },
    input: {
      activePointers: 3
    },
    scene: [BootScene, HanetsukiScene]
  };
  var game = new import_phaser5.default.Game(config);
  game.registry.set("audio", audio);
  game.canvas?.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
  });
  game.canvas?.addEventListener("contextmenu", (e) => {
    e.preventDefault();
  });
})();
//# sourceMappingURL=data:application/json;base64,ewogICJ2ZXJzaW9uIjogMywKICAic291cmNlcyI6IFsiLi4vLi4vdG1wL3BmLWJ1aWxkLXBoYXNlci1zaGltLXF5cXYxdy9waGFzZXItZ2xvYmFsLXNoaW0uY2pzIiwgIi4uL3NyYy9tYWluLnRzIiwgIi4uLy4uL29wdC9waWxsb3dmb3J0L3dlYi1raXQvcGxhdGZvcm0udHMiLCAiLi4vLi4vb3B0L3BpbGxvd2ZvcnQvd2ViLWtpdC9hdWRpby50cyIsICIuLi9zcmMvZ2FtZUF1ZGlvLnRzIiwgIi4uL3NyYy9zY2VuZXMvQm9vdFNjZW5lLnRzIiwgIi4uL3NyYy9zY2VuZXMvSGFuZXRzdWtpU2NlbmUudHMiLCAiLi4vc3JjL2lucHV0TWFuYWdlci50cyIsICIuLi9zcmMvaW5rUmVuZGVyZXIudHMiLCAiLi4vc3JjL3R5cGVzLnRzIl0sCiAgInNvdXJjZXNDb250ZW50IjogWyJtb2R1bGUuZXhwb3J0cyA9IGdsb2JhbFRoaXMuUGhhc2VyO1xuIiwgImltcG9ydCBQaGFzZXIgZnJvbSAncGhhc2VyJztcbmltcG9ydCB7IEdhbWVBdWRpbyB9IGZyb20gJy4vZ2FtZUF1ZGlvJztcbmltcG9ydCB7IEJvb3RTY2VuZSB9IGZyb20gJy4vc2NlbmVzL0Jvb3RTY2VuZSc7XG5pbXBvcnQgeyBIYW5ldHN1a2lTY2VuZSB9IGZyb20gJy4vc2NlbmVzL0hhbmV0c3VraVNjZW5lJztcblxuY29uc3QgYXVkaW8gPSBuZXcgR2FtZUF1ZGlvKCk7XG5cbi8vIEdQVS1hY2NlbGVyYXRlZCBXZWJHTCBjb25maWd1cmF0aW9uIHR1bmVkIGZvciBsb3cgZnJhbWUtdGltZSBhbmQgY3Jpc3AgNjBmcHNcbmNvbnN0IGNvbmZpZzogUGhhc2VyLlR5cGVzLkNvcmUuR2FtZUNvbmZpZyA9IHtcbiAgdHlwZTogUGhhc2VyLkFVVE8sXG4gIHBhcmVudDogJ2dhbWUtY29udGFpbmVyJyxcbiAgd2lkdGg6IHdpbmRvdy5pbm5lcldpZHRoLFxuICBoZWlnaHQ6IHdpbmRvdy5pbm5lckhlaWdodCxcbiAgYmFja2dyb3VuZENvbG9yOiAnIzJiMWExNCcsXG4gIHNjYWxlOiB7XG4gICAgbW9kZTogUGhhc2VyLlNjYWxlLlJFU0laRSxcbiAgICBhdXRvQ2VudGVyOiBQaGFzZXIuU2NhbGUuTk9fQ0VOVEVSLFxuICB9LFxuICByZW5kZXI6IHtcbiAgICBhbnRpYWxpYXM6IHRydWUsXG4gICAgYW50aWFsaWFzR0w6IGZhbHNlLFxuICAgIG1pcG1hcEZpbHRlcjogJ0xJTkVBUl9NSVBNQVBfTElORUFSJyxcbiAgICBwb3dlclByZWZlcmVuY2U6ICdoaWdoLXBlcmZvcm1hbmNlJyxcbiAgICBiYXRjaFNpemU6IDQwOTYsXG4gICAgdHJhbnNwYXJlbnQ6IGZhbHNlLFxuICAgIGRlc3luY2hyb25pemVkOiBmYWxzZSxcbiAgfSxcbiAgaW5wdXQ6IHtcbiAgICBhY3RpdmVQb2ludGVyczogMyxcbiAgfSxcbiAgc2NlbmU6IFtCb290U2NlbmUsIEhhbmV0c3VraVNjZW5lXSxcbn07XG5cbmNvbnN0IGdhbWUgPSBuZXcgUGhhc2VyLkdhbWUoY29uZmlnKTtcbmdhbWUucmVnaXN0cnkuc2V0KCdhdWRpbycsIGF1ZGlvKTtcblxuLy8gR3VhcmQgYWdhaW5zdCBXZWJHTCBjb250ZXh0IGxvc3MgZ3JhY2VmdWxseVxuZ2FtZS5jYW52YXM/LmFkZEV2ZW50TGlzdGVuZXIoJ3dlYmdsY29udGV4dGxvc3QnLCAoZSkgPT4ge1xuICBlLnByZXZlbnREZWZhdWx0KCk7XG59KTtcblxuLy8gUHJldmVudCBicm93c2VyIHJpZ2h0LWNsaWNrIG1lbnUgb24gdGhlIGdhbWUgY2FudmFzIHNvIHJpZ2h0LWNsaWNrIGNhbiBiZSB1c2VkIGZvciB1cHBlcmN1dCBsb2JcbmdhbWUuY2FudmFzPy5hZGRFdmVudExpc3RlbmVyKCdjb250ZXh0bWVudScsIChlKSA9PiB7XG4gIGUucHJldmVudERlZmF1bHQoKTtcbn0pO1xuIiwgIi8qKlxuICogQGZpbGVvdmVydmlldyBQbGF0Zm9ybSBzdG9yYWdlLCBhdXRvLXNhdmUsIGFuZCB0b3VjaC1nYW1lcGFkIGhlbHBlcnMgZm9yXG4gKiBQaWxsb3dmb3J0IFdlYiBnYW1lcy5cbiAqXG4gKiBXcmFwcyBgd2luZG93LnBpbGxvd2ZvcnQ/LnN0b3JhZ2VgICh3aXRoIGEgc2FmZSBgbG9jYWxTdG9yYWdlYCBmYWxsYmFjayBmb3JcbiAqIGxvY2FsIHBsYXl0ZXN0cyBhbmQgc3RhbmRhbG9uZSBwcmV2aWV3cykgYW5kIGB3aW5kb3cucGlsbG93Zm9ydD8uZ2FtZXBhZGBcbiAqIHNvIGdhbWVzIGRvIG5vdCBuZWVkIHRvIHJlLWltcGxlbWVudCBwZXJzaXN0ZW5jZSBwbHVtYmluZyBvciByZWFkIFNESyBgLmQudHNgXG4gKiBmaWxlcyBvbiBldmVyeSBidWlsZC5cbiAqL1xuXG4vKiogQSB0b3VjaC1nYW1lcGFkIGJ1dHRvbiBzcGVjIG1hdGNoaW5nIGBwaWxsb3dmb3J0L2dhbWVwYWQuZC50c2AuICovXG5leHBvcnQgdHlwZSBHYW1lcGFkQnV0dG9uID0gdHJ1ZSB8IHN0cmluZyB8IHtsYWJlbDogc3RyaW5nOyBrZXk6IHN0cmluZ307XG5cbi8qKiBUb3VjaC1nYW1lcGFkIGNvbnRyb2wgbGF5b3V0IG1hdGNoaW5nIGBwaWxsb3dmb3J0L2dhbWVwYWQuZC50c2AuICovXG5leHBvcnQgaW50ZXJmYWNlIEdhbWVwYWRDb250cm9scyB7XG4gIGRwYWQ/OiB0cnVlIHwgJ2Fycm93cycgfCAnd2FzZCc7XG4gIGE/OiBHYW1lcGFkQnV0dG9uO1xuICBiPzogR2FtZXBhZEJ1dHRvbjtcbiAgeD86IEdhbWVwYWRCdXR0b247XG4gIHk/OiBHYW1lcGFkQnV0dG9uO1xuICBsb29rPzogKGR4OiBudW1iZXIsIGR5OiBudW1iZXIpID0+IHZvaWQ7XG4gIHpvb20/OiB0cnVlO1xufVxuXG4vKiogT3B0aW9ucyBmb3IgcmVnaXN0ZXJBdXRvU2F2ZSgpLCBtYXRjaGluZyBgcGlsbG93Zm9ydC9zdG9yYWdlLmQudHNgLiAqL1xuZXhwb3J0IGludGVyZmFjZSBBdXRvU2F2ZU9wdGlvbnMge1xuICAvKiogUGVyaW9kaWMgc2F2ZSBpbnRlcnZhbCBpbiBtcyAoZGVmYXVsdCAxMDAwMCwgbWluIDEwMDA7IDAgZGlzYWJsZXMpLiAqL1xuICBpbnRlcnZhbE1zPzogbnVtYmVyO1xuICAvKiogV2hlbiBzZXQsIHBlcnNpc3RzIHRoZSBjYWxsYmFjaydzIHJldHVybiB2YWx1ZSB1bmRlciB0aGlzIHNpbmdsZSBrZXkuICovXG4gIGtleT86IHN0cmluZztcbn1cblxuLyoqIENhbGxiYWNrIHBhc3NlZCB0byByZWdpc3RlckF1dG9TYXZlKCkuICovXG5leHBvcnQgdHlwZSBBdXRvU2F2ZUNhbGxiYWNrID0gKFxuICByZWFzb246IHN0cmluZyxcbikgPT5cbiAgfCBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPlxuICB8IHVua25vd25cbiAgfCB2b2lkXG4gIHwgUHJvbWlzZTxSZWNvcmQ8c3RyaW5nLCB1bmtub3duPiB8IHVua25vd24gfCB2b2lkPjtcblxuaW50ZXJmYWNlIFBpbGxvd2ZvcnRTdG9yYWdlIHtcbiAgZ2V0PFQgPSB1bmtub3duPihrZXk6IHN0cmluZywgZGVmYXVsdFZhbHVlPzogVCk6IFByb21pc2U8VCB8IG51bGw+O1xuICBzZXQ8VD4oa2V5OiBzdHJpbmcsIHZhbHVlOiBUKTogUHJvbWlzZTxUPjtcbiAgZGVsZXRlKGtleTogc3RyaW5nKTogUHJvbWlzZTx2b2lkPjtcbiAgb25BdXRvU2F2ZShjYWxsYmFjazogQXV0b1NhdmVDYWxsYmFjaywgb3B0aW9ucz86IEF1dG9TYXZlT3B0aW9ucyk6ICgpID0+IHZvaWQ7XG59XG5cbmludGVyZmFjZSBQaWxsb3dmb3J0R2xvYmFsIHtcbiAgc3RvcmFnZT86IFBpbGxvd2ZvcnRTdG9yYWdlO1xuICBnYW1lcGFkPzoge1xuICAgIHNldENvbnRyb2xzKGNvbnRyb2xzOiBHYW1lcGFkQ29udHJvbHMgfCBudWxsKTogdm9pZDtcbiAgfTtcbn1cblxuLyoqXG4gKiBNYXggdGltZSAobXMpIHRvIHdhaXQgZm9yIHRoZSBwYXJlbnQtZnJhbWUgc3RvcmFnZSBicmlkZ2UgYmVmb3JlIGZhbGxpbmcgYmFja1xuICogdG8gYGxvY2FsU3RvcmFnZWAuIFByZXZlbnRzIDE1cyBmcmVlemVzIHdoZW4gYSBnYW1lIGlzIGVtYmVkZGVkIGluIGFuIGlmcmFtZVxuICogd2l0aG91dCBQaWxsb3dmb3J0J3Mgc3RvcmFnZSBob3N0IChlLmcuIFppcGxpbmUgU3hTIG9yIENyb3dkUGl4KS5cbiAqL1xuY29uc3QgSE9TVF9TVE9SQUdFX1RJTUVPVVRfTVMgPSAyMDAwO1xuXG4vKiogU3RvcmFnZSBpbnN0YW5jZXMgdGhhdCB0aW1lZCBvdXQgd2l0aCBubyBob3N0IHJlc3BvbmRlciAoY2lyY3VpdCBicmVha2VyKS4gKi9cbmNvbnN0IHRpbWVkT3V0U3RvcmFnZXMgPSBuZXcgV2Vha1NldDxQaWxsb3dmb3J0U3RvcmFnZT4oKTtcblxuZnVuY3Rpb24gZ2V0UGlsbG93Zm9ydCgpOiBQaWxsb3dmb3J0R2xvYmFsIHwgdW5kZWZpbmVkIHtcbiAgcmV0dXJuIChnbG9iYWxUaGlzIGFzIHtwaWxsb3dmb3J0PzogUGlsbG93Zm9ydEdsb2JhbH0pLnBpbGxvd2ZvcnQ7XG59XG5cbmZ1bmN0aW9uIGNhbGxIb3N0U3RvcmFnZTxUPihcbiAgc3RvcmFnZTogUGlsbG93Zm9ydFN0b3JhZ2UsXG4gIGZuOiAoKSA9PiBQcm9taXNlPFQ+LFxuKTogUHJvbWlzZTxUPiB7XG4gIGlmICh0aW1lZE91dFN0b3JhZ2VzLmhhcyhzdG9yYWdlKSkge1xuICAgIHJldHVybiBQcm9taXNlLnJlamVjdChuZXcgRXJyb3IoJ0hvc3Qgc3RvcmFnZSB0aW1lZCBvdXQnKSk7XG4gIH1cbiAgcmV0dXJuIG5ldyBQcm9taXNlPFQ+KChyZXNvbHZlLCByZWplY3QpID0+IHtcbiAgICBsZXQgc2V0dGxlZCA9IGZhbHNlO1xuICAgIGNvbnN0IHRpbWVyID0gc2V0VGltZW91dCgoKSA9PiB7XG4gICAgICBpZiAoc2V0dGxlZCkgcmV0dXJuO1xuICAgICAgc2V0dGxlZCA9IHRydWU7XG4gICAgICB0aW1lZE91dFN0b3JhZ2VzLmFkZChzdG9yYWdlKTtcbiAgICAgIGNvbnNvbGUud2FybihcbiAgICAgICAgJ1t3ZWIta2l0XSBob3N0IHN0b3JhZ2UgdGltZWQgb3V0OyBmYWxsaW5nIGJhY2sgdG8gbG9jYWxTdG9yYWdlIGZvciB0aGlzIHNlc3Npb24uJyxcbiAgICAgICk7XG4gICAgICByZWplY3QobmV3IEVycm9yKCdIb3N0IHN0b3JhZ2UgdGltZWQgb3V0JykpO1xuICAgIH0sIEhPU1RfU1RPUkFHRV9USU1FT1VUX01TKTtcblxuICAgIFByb21pc2UucmVzb2x2ZSgpXG4gICAgICAudGhlbihmbilcbiAgICAgIC50aGVuKFxuICAgICAgICAodmFsdWUpID0+IHtcbiAgICAgICAgICBjbGVhclRpbWVvdXQodGltZXIpO1xuICAgICAgICAgIGlmICghc2V0dGxlZCkge1xuICAgICAgICAgICAgc2V0dGxlZCA9IHRydWU7XG4gICAgICAgICAgICByZXNvbHZlKHZhbHVlKTtcbiAgICAgICAgICB9XG4gICAgICAgIH0sXG4gICAgICAgIChlcnIpID0+IHtcbiAgICAgICAgICBjbGVhclRpbWVvdXQodGltZXIpO1xuICAgICAgICAgIGlmICghc2V0dGxlZCkge1xuICAgICAgICAgICAgc2V0dGxlZCA9IHRydWU7XG4gICAgICAgICAgICByZWplY3QoZXJyKTtcbiAgICAgICAgICB9XG4gICAgICAgIH0sXG4gICAgICApO1xuICB9KTtcbn1cblxuZnVuY3Rpb24gcmVhZExvY2FsU3RvcmFnZTxUPihrZXk6IHN0cmluZywgZGVmYXVsdFZhbHVlOiBUKTogVCB7XG4gIHRyeSB7XG4gICAgY29uc3QgcmF3ID0gZ2xvYmFsVGhpcy5sb2NhbFN0b3JhZ2U/LmdldEl0ZW0oa2V5KTtcbiAgICBpZiAocmF3ID09PSBudWxsIHx8IHJhdyA9PT0gdW5kZWZpbmVkKSByZXR1cm4gZGVmYXVsdFZhbHVlO1xuICAgIHJldHVybiBKU09OLnBhcnNlKHJhdykgYXMgVDtcbiAgfSBjYXRjaCB7XG4gICAgcmV0dXJuIGRlZmF1bHRWYWx1ZTtcbiAgfVxufVxuXG5mdW5jdGlvbiB3cml0ZUxvY2FsU3RvcmFnZShrZXk6IHN0cmluZywgdmFsdWU6IHVua25vd24pOiB2b2lkIHtcbiAgdHJ5IHtcbiAgICBpZiAodmFsdWUgPT09IHVuZGVmaW5lZCkge1xuICAgICAgZ2xvYmFsVGhpcy5sb2NhbFN0b3JhZ2U/LnJlbW92ZUl0ZW0oa2V5KTtcbiAgICAgIHJldHVybjtcbiAgICB9XG4gICAgY29uc3Qgc2VyaWFsaXplZCA9IEpTT04uc3RyaW5naWZ5KHZhbHVlKTtcbiAgICBpZiAoc2VyaWFsaXplZCAhPT0gdW5kZWZpbmVkKSB7XG4gICAgICBnbG9iYWxUaGlzLmxvY2FsU3RvcmFnZT8uc2V0SXRlbShrZXksIHNlcmlhbGl6ZWQpO1xuICAgIH1cbiAgfSBjYXRjaCB7XG4gICAgLy8gT3BhcXVlIGJsb2I6IGlmcmFtZXMgYW5kIHF1b3RhIGVycm9ycyB0aHJvdzsgaWdub3JlIHNhZmVseS5cbiAgfVxufVxuXG4vKipcbiAqIFJlYWRzIHBlcnNpc3RlZCBKU09OIGZvciBga2V5YCwgZmFsbGluZyBiYWNrIHRvIGBsb2NhbFN0b3JhZ2VgIGFuZCB0aGVuXG4gKiBgZGVmYXVsdFZhbHVlYCB3aGVuIG1pc3Npbmcgb3IgdW5yZWFkYWJsZS5cbiAqL1xuZXhwb3J0IGFzeW5jIGZ1bmN0aW9uIGxvYWRTdGF0ZTxUPihrZXk6IHN0cmluZywgZGVmYXVsdFZhbHVlOiBUKTogUHJvbWlzZTxUPiB7XG4gIGNvbnN0IHN0b3JhZ2UgPSBnZXRQaWxsb3dmb3J0KCk/LnN0b3JhZ2U7XG4gIGlmIChzdG9yYWdlPy5nZXQpIHtcbiAgICB0cnkge1xuICAgICAgY29uc3QgdmFsdWUgPSBhd2FpdCBjYWxsSG9zdFN0b3JhZ2Uoc3RvcmFnZSwgKCkgPT5cbiAgICAgICAgc3RvcmFnZS5nZXQ8VD4oa2V5LCBkZWZhdWx0VmFsdWUpLFxuICAgICAgKTtcbiAgICAgIHJldHVybiB2YWx1ZSA9PT0gbnVsbCB8fCB2YWx1ZSA9PT0gdW5kZWZpbmVkID8gZGVmYXVsdFZhbHVlIDogdmFsdWU7XG4gICAgfSBjYXRjaCB7XG4gICAgICAvLyBGYWxsIHRocm91Z2ggdG8gbG9jYWxTdG9yYWdlIGZhbGxiYWNrLlxuICAgIH1cbiAgfVxuICByZXR1cm4gcmVhZExvY2FsU3RvcmFnZShrZXksIGRlZmF1bHRWYWx1ZSk7XG59XG5cbi8qKlxuICogUGVyc2lzdHMgSlNPTi1zZXJpYWxpemFibGUgYHZhbHVlYCB1bmRlciBga2V5YCB2aWEgcGxhdGZvcm0gc3RvcmFnZSwgZmFsbGluZ1xuICogYmFjayB0byBgbG9jYWxTdG9yYWdlYC4gTmV2ZXIgdGhyb3dzIG9uIHN0b3JhZ2UgdW5hdmFpbGFiaWxpdHkuXG4gKi9cbmV4cG9ydCBhc3luYyBmdW5jdGlvbiBzYXZlU3RhdGU8VD4oa2V5OiBzdHJpbmcsIHZhbHVlOiBUKTogUHJvbWlzZTxUPiB7XG4gIGNvbnN0IHN0b3JhZ2UgPSBnZXRQaWxsb3dmb3J0KCk/LnN0b3JhZ2U7XG4gIGlmIChzdG9yYWdlPy5zZXQpIHtcbiAgICB0cnkge1xuICAgICAgcmV0dXJuIGF3YWl0IGNhbGxIb3N0U3RvcmFnZShzdG9yYWdlLCAoKSA9PiBzdG9yYWdlLnNldChrZXksIHZhbHVlKSk7XG4gICAgfSBjYXRjaCB7XG4gICAgICAvLyBGYWxsIHRocm91Z2ggdG8gbG9jYWxTdG9yYWdlIGZhbGxiYWNrLlxuICAgIH1cbiAgfVxuICB3cml0ZUxvY2FsU3RvcmFnZShrZXksIHZhbHVlKTtcbiAgcmV0dXJuIHZhbHVlO1xufVxuXG4vKiogRGVsZXRlcyBga2V5YCBmcm9tIHBsYXRmb3JtIHN0b3JhZ2UgKG9yIGBsb2NhbFN0b3JhZ2VgIGZhbGxiYWNrKS4gKi9cbmV4cG9ydCBhc3luYyBmdW5jdGlvbiBkZWxldGVTdGF0ZShrZXk6IHN0cmluZyk6IFByb21pc2U8dm9pZD4ge1xuICBjb25zdCBzdG9yYWdlID0gZ2V0UGlsbG93Zm9ydCgpPy5zdG9yYWdlO1xuICBpZiAoc3RvcmFnZT8uZGVsZXRlKSB7XG4gICAgdHJ5IHtcbiAgICAgIGF3YWl0IGNhbGxIb3N0U3RvcmFnZShzdG9yYWdlLCAoKSA9PiBzdG9yYWdlLmRlbGV0ZShrZXkpKTtcbiAgICAgIHJldHVybjtcbiAgICB9IGNhdGNoIHtcbiAgICAgIC8vIEZhbGwgdGhyb3VnaCB0byBsb2NhbFN0b3JhZ2UgZmFsbGJhY2suXG4gICAgfVxuICB9XG4gIHRyeSB7XG4gICAgZ2xvYmFsVGhpcy5sb2NhbFN0b3JhZ2U/LnJlbW92ZUl0ZW0oa2V5KTtcbiAgfSBjYXRjaCB7XG4gICAgLy8gSWdub3JlIGluIG9wYXF1ZSBpZnJhbWVzLlxuICB9XG59XG5cbmZ1bmN0aW9uIG1pcnJvckF1dG9TYXZlVG9Mb2NhbFN0b3JhZ2UoXG4gIGRhdGE6IHVua25vd24sXG4gIG9wdGlvbnM6IEF1dG9TYXZlT3B0aW9ucyxcbik6IHZvaWQge1xuICBpZiAoZGF0YSA9PT0gdW5kZWZpbmVkIHx8IGRhdGEgPT09IG51bGwpIHJldHVybjtcbiAgaWYgKG9wdGlvbnMua2V5KSB7XG4gICAgd3JpdGVMb2NhbFN0b3JhZ2Uob3B0aW9ucy5rZXksIGRhdGEpO1xuICB9IGVsc2UgaWYgKHR5cGVvZiBkYXRhID09PSAnb2JqZWN0JyAmJiAhQXJyYXkuaXNBcnJheShkYXRhKSkge1xuICAgIGZvciAoY29uc3QgW2ssIHZdIG9mIE9iamVjdC5lbnRyaWVzKGRhdGEgYXMgUmVjb3JkPHN0cmluZywgdW5rbm93bj4pKSB7XG4gICAgICBpZiAodiAhPT0gdW5kZWZpbmVkKSB3cml0ZUxvY2FsU3RvcmFnZShrLCB2KTtcbiAgICB9XG4gIH1cbn1cblxuYXN5bmMgZnVuY3Rpb24gcGVyc2lzdEF1dG9TYXZlUmVzdWx0KFxuICBkYXRhOiB1bmtub3duLFxuICBvcHRpb25zOiBBdXRvU2F2ZU9wdGlvbnMsXG4pOiBQcm9taXNlPHZvaWQ+IHtcbiAgaWYgKGRhdGEgPT09IHVuZGVmaW5lZCB8fCBkYXRhID09PSBudWxsKSByZXR1cm47XG4gIGlmIChvcHRpb25zLmtleSkge1xuICAgIGF3YWl0IHNhdmVTdGF0ZShvcHRpb25zLmtleSwgZGF0YSk7XG4gIH0gZWxzZSBpZiAodHlwZW9mIGRhdGEgPT09ICdvYmplY3QnICYmICFBcnJheS5pc0FycmF5KGRhdGEpKSB7XG4gICAgYXdhaXQgUHJvbWlzZS5hbGwoXG4gICAgICBPYmplY3QuZW50cmllcyhkYXRhIGFzIFJlY29yZDxzdHJpbmcsIHVua25vd24+KVxuICAgICAgICAuZmlsdGVyKChbLCB2XSkgPT4gdiAhPT0gdW5kZWZpbmVkKVxuICAgICAgICAubWFwKChbaywgdl0pID0+IHNhdmVTdGF0ZShrLCB2KSksXG4gICAgKTtcbiAgfVxufVxuXG4vKipcbiAqIFJlZ2lzdGVycyBhbiBhdXRvLXNhdmUgY2FsbGJhY2sgdXNpbmcgYHBpbGxvd2ZvcnQuc3RvcmFnZS5vbkF1dG9TYXZlYCB3aGVuXG4gKiBhdmFpbGFibGUsIG9yIGZhbGxzIGJhY2sgdG8gYHZpc2liaWxpdHljaGFuZ2VgLCBgcGFnZWhpZGVgLCBhbmQgYSBwZXJpb2RpY1xuICogdGltZXIgd3JpdGluZyB0aHJvdWdoIGBzYXZlU3RhdGVgLiBSZXR1cm5zIGB1bnN1YnNjcmliZSgpYC5cbiAqL1xuZXhwb3J0IGZ1bmN0aW9uIHJlZ2lzdGVyQXV0b1NhdmUoXG4gIGNhbGxiYWNrOiBBdXRvU2F2ZUNhbGxiYWNrLFxuICBvcHRpb25zOiBBdXRvU2F2ZU9wdGlvbnMgPSB7fSxcbik6ICgpID0+IHZvaWQge1xuICBjb25zdCBzdG9yYWdlID0gZ2V0UGlsbG93Zm9ydCgpPy5zdG9yYWdlO1xuICBpZiAoc3RvcmFnZT8ub25BdXRvU2F2ZSAmJiAhdGltZWRPdXRTdG9yYWdlcy5oYXMoc3RvcmFnZSkpIHtcbiAgICByZXR1cm4gc3RvcmFnZS5vbkF1dG9TYXZlKGFzeW5jIChyZWFzb24pID0+IHtcbiAgICAgIGNvbnN0IGRhdGEgPSBhd2FpdCBjYWxsYmFjayhyZWFzb24pO1xuICAgICAgaWYgKHRpbWVkT3V0U3RvcmFnZXMuaGFzKHN0b3JhZ2UpKSB7XG4gICAgICAgIGF3YWl0IHBlcnNpc3RBdXRvU2F2ZVJlc3VsdChkYXRhLCBvcHRpb25zKTtcbiAgICAgICAgcmV0dXJuIHVuZGVmaW5lZDtcbiAgICAgIH1cbiAgICAgIC8vIE1pcnJvciB0byBsb2NhbFN0b3JhZ2UgKGNhdWdodCBuby1vcCBpbiByZWFsIFBpbGxvd2ZvcnQgZ2FtZSBpZnJhbWVzKVxuICAgICAgLy8gc28gaG9zdGxlc3MgaWZyYW1lcyBzdGlsbCBwZXJzaXN0IGlmIG5vIGVhcmxpZXIgcmVhZCB0aW1lZCBvdXQsIHdoaWxlXG4gICAgICAvLyByZXR1cm5pbmcgYGRhdGFgIHByZXNlcnZlcyBzdG9yYWdlLmpzJ3Mgc2V0QmF0Y2ggKyBmbHVzaEltbWVkaWF0ZS5cbiAgICAgIG1pcnJvckF1dG9TYXZlVG9Mb2NhbFN0b3JhZ2UoZGF0YSwgb3B0aW9ucyk7XG4gICAgICByZXR1cm4gZGF0YTtcbiAgICB9LCBvcHRpb25zKTtcbiAgfVxuXG4gIGxldCBkaXNwb3NlZCA9IGZhbHNlO1xuICBjb25zdCBydW4gPSBhc3luYyAocmVhc29uOiBzdHJpbmcpID0+IHtcbiAgICBpZiAoZGlzcG9zZWQpIHJldHVybjtcbiAgICB0cnkge1xuICAgICAgY29uc3QgZGF0YSA9IGF3YWl0IGNhbGxiYWNrKHJlYXNvbik7XG4gICAgICBhd2FpdCBwZXJzaXN0QXV0b1NhdmVSZXN1bHQoZGF0YSwgb3B0aW9ucyk7XG4gICAgfSBjYXRjaCAoZXJyb3IpIHtcbiAgICAgIGNvbnNvbGUuZXJyb3IoJ1t3ZWIta2l0XSBhdXRvLXNhdmU6JywgZXJyb3IpO1xuICAgIH1cbiAgfTtcblxuICBjb25zdCBhYm9ydCA9IG5ldyBBYm9ydENvbnRyb2xsZXIoKTtcbiAgY29uc3QgbGlzdGVuZXJPcHRzID0ge3NpZ25hbDogYWJvcnQuc2lnbmFsfTtcbiAgY29uc3QgZG9jID0gKGdsb2JhbFRoaXMgYXMge2RvY3VtZW50PzogRG9jdW1lbnR9KS5kb2N1bWVudDtcbiAgY29uc3Qgd2luID0gKGdsb2JhbFRoaXMgYXMge3dpbmRvdz86IFdpbmRvd30pLndpbmRvdztcbiAgZG9jPy5hZGRFdmVudExpc3RlbmVyKFxuICAgICd2aXNpYmlsaXR5Y2hhbmdlJyxcbiAgICAoKSA9PiB7XG4gICAgICBpZiAoZG9jPy52aXNpYmlsaXR5U3RhdGUgPT09ICdoaWRkZW4nKSB2b2lkIHJ1bigndmlzaWJpbGl0eWNoYW5nZScpO1xuICAgIH0sXG4gICAgbGlzdGVuZXJPcHRzLFxuICApO1xuICB3aW4/LmFkZEV2ZW50TGlzdGVuZXIoJ3BhZ2VoaWRlJywgKCkgPT4gdm9pZCBydW4oJ3BhZ2VoaWRlJyksIGxpc3RlbmVyT3B0cyk7XG5cbiAgY29uc3QgcmF3SW50ZXJ2YWwgPSBvcHRpb25zLmludGVydmFsTXMgPz8gMTAwMDA7XG4gIGxldCB0aW1lcjogUmV0dXJuVHlwZTx0eXBlb2Ygc2V0SW50ZXJ2YWw+IHwgbnVsbCA9IG51bGw7XG4gIGlmIChOdW1iZXIuaXNGaW5pdGUocmF3SW50ZXJ2YWwpICYmIHJhd0ludGVydmFsID4gMCkge1xuICAgIGNvbnN0IGNsYW1wZWRNcyA9IE1hdGgubWF4KDEwMDAsIHJhd0ludGVydmFsKTtcbiAgICB0aW1lciA9IHNldEludGVydmFsKCgpID0+IHZvaWQgcnVuKCdpbnRlcnZhbCcpLCBjbGFtcGVkTXMpO1xuICB9XG5cbiAgcmV0dXJuICgpID0+IHtcbiAgICBkaXNwb3NlZCA9IHRydWU7XG4gICAgYWJvcnQuYWJvcnQoKTtcbiAgICBpZiAodGltZXIgIT09IG51bGwpIGNsZWFySW50ZXJ2YWwodGltZXIpO1xuICB9O1xufVxuXG4vKipcbiAqIFNob3dzIG9yIHVwZGF0ZXMgdG91Y2ggY29udHJvbHMgb24gcGhvbmVzLCBvciBoaWRlcyB0aGVtIHdoZW4gYG51bGxgLlxuICogU2FmZSBuby1vcCB3aGVuIHRoZSB0b3VjaC1nYW1lcGFkIHNjcmlwdCBpcyBub3QgbG9hZGVkLlxuICovXG5leHBvcnQgZnVuY3Rpb24gc2V0VG91Y2hDb250cm9scyhjb250cm9sczogR2FtZXBhZENvbnRyb2xzIHwgbnVsbCk6IHZvaWQge1xuICB0cnkge1xuICAgIChcbiAgICAgIGdsb2JhbFRoaXMgYXMge3BpbGxvd2ZvcnQ/OiBQaWxsb3dmb3J0R2xvYmFsfVxuICAgICkucGlsbG93Zm9ydD8uZ2FtZXBhZD8uc2V0Q29udHJvbHMoY29udHJvbHMpO1xuICB9IGNhdGNoIHtcbiAgICAvLyBJZ25vcmUgaWYgdG91Y2gtZ2FtZXBhZCBob3N0IHNjcmlwdCBpcyB1bmF2YWlsYWJsZS5cbiAgfVxufVxuIiwgIi8qKlxuICogQGZpbGVvdmVydmlldyBFbmdpbmUtYWdub3N0aWMgV2ViIEF1ZGlvIHBsdW1iaW5nIGZvciBQaWxsb3dmb3J0IFdlYiBnYW1lcy5cbiAqXG4gKiBIYW5kbGVzIGZpcnN0LWdlc3R1cmUgQXVkaW9Db250ZXh0IHVubG9jaywgaWZyYW1lLXNhZmUgYGZldGNoKHN0cmluZylgIGF1ZGlvXG4gKiBsb2FkaW5nLCBsb29waW5nIEJHTSB3aXRoIGNyb3NzZmFkZS9zdG9wLCByYXRlLWxpbWl0ZWQgb25lLXNob3QgU0ZYLCB2b2x1bWVcbiAqIGJ1c2VzLCBhbmQgb3B0aW9uYWwgbXV0ZSBwZXJzaXN0ZW5jZS4gQ29udGFpbnMgbm8gcHJlc2V0IHNvdW5kczsgZXhwb3Nlc1xuICogYGNvbnRleHRgIGFuZCBgc2Z4R2FpbmAvYGJnbUdhaW5gIHNvIGdhbWVzIHdpdGggY3VzdG9tIFdlYiBBdWRpbyBzeW50aHMgY2FuXG4gKiBjb25uZWN0IGludG8gdGhlIHNhbWUgdW5sb2NrZWQsIG11dGUtYXdhcmUgYnVzLlxuICovXG5cbmltcG9ydCB7bG9hZFN0YXRlLCBzYXZlU3RhdGV9IGZyb20gJ0BwaWxsb3dmb3J0L3dlYi1raXQvcGxhdGZvcm0nO1xuXG4vKiogT3B0aW9ucyBmb3IgY3JlYXRlQXVkaW8oKS4gKi9cbmV4cG9ydCBpbnRlcmZhY2UgQXVkaW9PcHRpb25zIHtcbiAgLyoqIEluaXRpYWwgQkdNIGJ1cyBnYWluIGluIFswLCAxXS4gRGVmYXVsdCAwLjUuICovXG4gIGJnbVZvbHVtZT86IG51bWJlcjtcbiAgLyoqIEluaXRpYWwgU0ZYIGJ1cyBnYWluIGluIFswLCAxXS4gRGVmYXVsdCAwLjguICovXG4gIHNmeFZvbHVtZT86IG51bWJlcjtcbiAgLyoqIEluaXRpYWwgbXV0ZSBzdGF0ZSAob3ZlcnJpZGRlbiBpZiBgbXV0ZVN0b3JhZ2VLZXlgIGhhcyBhIHNhdmVkIHZhbHVlKS4gKi9cbiAgbXV0ZWQ/OiBib29sZWFuO1xuICAvKiogV2hlbiBzZXQsIGxvYWRzIGFuZCBwZXJzaXN0cyB0aGUgbXV0ZSBib29sZWFuIHVuZGVyIHRoaXMgc3RvcmFnZSBrZXkuICovXG4gIG11dGVTdG9yYWdlS2V5Pzogc3RyaW5nO1xuICAvKiogRGVmYXVsdCBtaW5pbXVtIG1zIGJldHdlZW4gaWRlbnRpY2FsIFNGWCBwbGF5cy4gRGVmYXVsdCA0MC4gKi9cbiAgZGVmYXVsdFNmeE1pbkdhcE1zPzogbnVtYmVyO1xuICAvKiogVGVzdCBob29rIGZvciBzdXBwbHlpbmcgYSBmYWtlIEF1ZGlvQ29udGV4dC4gKi9cbiAgY3JlYXRlQ29udGV4dD86ICgpID0+IEF1ZGlvQ29udGV4dDtcbiAgLyoqIFRlc3QgaG9vayBmb3IgdGhlIG1vbm90b25pYyBjbG9jayAobXMpLiBEZWZhdWx0cyB0byBgcGVyZm9ybWFuY2Uubm93YC4gKi9cbiAgbm93PzogKCkgPT4gbnVtYmVyO1xufVxuXG4vKiogT3B0aW9ucyBmb3IgcGxheUJnbSgpLiAqL1xuZXhwb3J0IGludGVyZmFjZSBCZ21QbGF5T3B0aW9ucyB7XG4gIGxvb3A/OiBib29sZWFuO1xuICAvKiogUGVyLXRyYWNrIGdhaW4gbXVsdGlwbGllciBpbiBbMCwgMV0uIERlZmF1bHQgMS4gKi9cbiAgdm9sdW1lPzogbnVtYmVyO1xuICAvKiogT3B0aW9uYWwgZmFkZS1pbi9vdXQgZHVyYXRpb24gaW4gbXMuIERlZmF1bHQgMC4gKi9cbiAgZmFkZU1zPzogbnVtYmVyO1xufVxuXG4vKiogT3B0aW9ucyBmb3IgcGxheVNmeCgpLiAqL1xuZXhwb3J0IGludGVyZmFjZSBTZnhQbGF5T3B0aW9ucyB7XG4gIC8qKiBQZXItcGxheSBnYWluIG11bHRpcGxpZXIgaW4gWzAsIDFdLiBEZWZhdWx0IDEuICovXG4gIHZvbHVtZT86IG51bWJlcjtcbiAgLyoqIEJhc2UgcGxheWJhY2sgcmF0ZS4gRGVmYXVsdCAxLiAqL1xuICByYXRlPzogbnVtYmVyO1xuICAvKiogUmFuZG9tIFx1MDBCMSBwbGF5YmFjayByYXRlIHNwcmVhZCAoZS5nLiAwLjA4IFx1MjE5MiBbcmF0ZS0wLjA4LCByYXRlKzAuMDhdKS4gKi9cbiAgaml0dGVyPzogbnVtYmVyO1xuICAvKiogTWluaW11bSBtcyBiZXR3ZWVuIHBsYXlzIG9mIHRoZSBzYW1lIGtleS4gRGVmYXVsdHMgdG8gYGRlZmF1bHRTZnhNaW5HYXBNc2AuICovXG4gIG1pbkdhcE1zPzogbnVtYmVyO1xufVxuXG4vKiogSGFuZGxlIHJldHVybmVkIGJ5IGNyZWF0ZUF1ZGlvKCkuICovXG5leHBvcnQgaW50ZXJmYWNlIEF1ZGlvTWFuYWdlciB7XG4gIC8qKiBVbmxvY2tlZCBBdWRpb0NvbnRleHQgKG51bGwgYmVmb3JlIGZpcnN0IHVubG9jayBvciB3aGVuIHVuc3VwcG9ydGVkKS4gKi9cbiAgcmVhZG9ubHkgY29udGV4dDogQXVkaW9Db250ZXh0IHwgbnVsbDtcbiAgLyoqIEJHTSBnYWluIGJ1cyBmb3IgY3VzdG9tIHJvdXRpbmcuICovXG4gIHJlYWRvbmx5IGJnbUdhaW46IEdhaW5Ob2RlIHwgbnVsbDtcbiAgLyoqIFNGWCBnYWluIGJ1cyBmb3IgY3VzdG9tIFdlYiBBdWRpbyBzeW50aHMuICovXG4gIHJlYWRvbmx5IHNmeEdhaW46IEdhaW5Ob2RlIHwgbnVsbDtcbiAgLyoqIExhemlseSBjcmVhdGVzIGFuZCByZXN1bWVzIHRoZSBBdWRpb0NvbnRleHQ7IHNhZmUgdG8gY2FsbCByZXBlYXRlZGx5LiAqL1xuICB1bmxvY2soKTogUHJvbWlzZTx2b2lkPjtcbiAgLyoqIFByZWxvYWRzIG5hbWVkIGF1ZGlvIFVSTHMgaW4gcGFyYWxsZWw7IG5ldmVyIHJlamVjdHMgb24gbWlzc2luZyBmaWxlcy4gKi9cbiAgbG9hZChcbiAgICB0cmFja3M6IFJlY29yZDxzdHJpbmcsIHN0cmluZyB8IFVSTD4sXG4gICk6IFByb21pc2U8e2xvYWRlZDogc3RyaW5nW107IGZhaWxlZDogc3RyaW5nW119PjtcbiAgLyoqIFBsYXlzIGEgcHJlbG9hZGVkIGtleSBvciBVUkwgYXMgbG9vcGluZyBCR00uICovXG4gIHBsYXlCZ20oa2V5T3JVcmw6IHN0cmluZywgb3B0aW9ucz86IEJnbVBsYXlPcHRpb25zKTogdm9pZDtcbiAgLyoqIFN0b3BzIGFjdGl2ZSBCR00gKHdpdGggb3B0aW9uYWwgZmFkZS1vdXQgaW4gbXMpLiAqL1xuICBzdG9wQmdtKGZhZGVNcz86IG51bWJlcik6IHZvaWQ7XG4gIC8qKiBQbGF5cyBhIHByZWxvYWRlZCBrZXkgb3IgVVJMIGFzIGEgb25lLXNob3QgU0ZYLiAqL1xuICBwbGF5U2Z4KGtleU9yVXJsOiBzdHJpbmcsIG9wdGlvbnM/OiBTZnhQbGF5T3B0aW9ucyk6IHZvaWQ7XG4gIHNldE11dGVkKG11dGVkOiBib29sZWFuKTogdm9pZDtcbiAgdG9nZ2xlTXV0ZSgpOiBib29sZWFuO1xuICBpc011dGVkKCk6IGJvb2xlYW47XG4gIHNldEJnbVZvbHVtZSh2b2x1bWU6IG51bWJlcik6IHZvaWQ7XG4gIHNldFNmeFZvbHVtZSh2b2x1bWU6IG51bWJlcik6IHZvaWQ7XG4gIC8qKiBTdG9wcyBhdWRpbywgcmVtb3ZlcyBnZXN0dXJlIGxpc3RlbmVycywgYW5kIGNsb3NlcyB0aGUgQXVkaW9Db250ZXh0LiAqL1xuICBkaXNwb3NlKCk6IHZvaWQ7XG59XG5cbmZ1bmN0aW9uIGNsYW1wMDEodjogbnVtYmVyKTogbnVtYmVyIHtcbiAgcmV0dXJuIE51bWJlci5pc0Zpbml0ZSh2KSA/IE1hdGgubWluKDEsIE1hdGgubWF4KDAsIHYpKSA6IDA7XG59XG5cbmFzeW5jIGZ1bmN0aW9uIHJlYWRTYXZlZE11dGUoa2V5OiBzdHJpbmcpOiBQcm9taXNlPGJvb2xlYW4gfCBudWxsPiB7XG4gIGNvbnN0IHZhbCA9IGF3YWl0IGxvYWRTdGF0ZTxib29sZWFuIHwgbnVsbD4oa2V5LCBudWxsKTtcbiAgcmV0dXJuIHR5cGVvZiB2YWwgPT09ICdib29sZWFuJyA/IHZhbCA6IG51bGw7XG59XG5cbmZ1bmN0aW9uIHdyaXRlU2F2ZWRNdXRlKGtleTogc3RyaW5nLCBtdXRlZDogYm9vbGVhbik6IHZvaWQge1xuICB2b2lkIHNhdmVTdGF0ZShrZXksIG11dGVkKTtcbn1cblxuLyoqIENyZWF0ZXMgYW4gZW5naW5lLWFnbm9zdGljIFdlYiBBdWRpbyBtYW5hZ2VyIHdpdGggYXV0b21hdGljIGdlc3R1cmUgdW5sb2NrLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIGNyZWF0ZUF1ZGlvKG9wdGlvbnM6IEF1ZGlvT3B0aW9ucyA9IHt9KTogQXVkaW9NYW5hZ2VyIHtcbiAgbGV0IGJnbVZvbHVtZSA9IGNsYW1wMDEob3B0aW9ucy5iZ21Wb2x1bWUgPz8gMC41KTtcbiAgbGV0IHNmeFZvbHVtZSA9IGNsYW1wMDEob3B0aW9ucy5zZnhWb2x1bWUgPz8gMC44KTtcbiAgbGV0IG11dGVkID0gQm9vbGVhbihvcHRpb25zLm11dGVkID8/IGZhbHNlKTtcbiAgY29uc3QgbXV0ZVN0b3JhZ2VLZXkgPSBvcHRpb25zLm11dGVTdG9yYWdlS2V5O1xuICBjb25zdCBkZWZhdWx0U2Z4TWluR2FwTXMgPSBNYXRoLm1heCgwLCBvcHRpb25zLmRlZmF1bHRTZnhNaW5HYXBNcyA/PyA0MCk7XG4gIGNvbnN0IG5vdyA9IG9wdGlvbnMubm93ID8/ICgoKSA9PiBwZXJmb3JtYW5jZS5ub3coKSk7XG5cbiAgbGV0IGN0eDogQXVkaW9Db250ZXh0IHwgbnVsbCA9IG51bGw7XG4gIGxldCBtYXN0ZXJHYWluOiBHYWluTm9kZSB8IG51bGwgPSBudWxsO1xuICBsZXQgYmdtR2FpbjogR2Fpbk5vZGUgfCBudWxsID0gbnVsbDtcbiAgbGV0IHNmeEdhaW46IEdhaW5Ob2RlIHwgbnVsbCA9IG51bGw7XG4gIGxldCBkaXNwb3NlZCA9IGZhbHNlO1xuICBsZXQgbXV0ZUV4cGxpY2l0bHlTZXQgPSBmYWxzZTtcblxuICBjb25zdCByYXdCeXRlcyA9IG5ldyBNYXA8c3RyaW5nLCBBcnJheUJ1ZmZlcj4oKTtcbiAgY29uc3QgZGVjb2RlZCA9IG5ldyBNYXA8c3RyaW5nLCBBdWRpb0J1ZmZlcj4oKTtcbiAgY29uc3QgcGVuZGluZ0xvYWRzID0gbmV3IE1hcDxzdHJpbmcsIFByb21pc2U8dm9pZD4+KCk7XG4gIGNvbnN0IHJlZ2lzdGVyZWRLZXlzID0gbmV3IFNldDxzdHJpbmc+KCk7XG4gIGNvbnN0IHBlbmRpbmdEZWNvZGVzID0gbmV3IE1hcDxzdHJpbmcsIFByb21pc2U8QXVkaW9CdWZmZXIgfCBudWxsPj4oKTtcbiAgY29uc3QgbGFzdFNmeEF0ID0gbmV3IE1hcDxzdHJpbmcsIG51bWJlcj4oKTtcblxuICBsZXQgY3VycmVudEJnbToge1xuICAgIGtleTogc3RyaW5nO1xuICAgIHNvdXJjZTogQXVkaW9CdWZmZXJTb3VyY2VOb2RlO1xuICAgIGdhaW46IEdhaW5Ob2RlO1xuICB9IHwgbnVsbCA9IG51bGw7XG4gIGxldCBwZW5kaW5nQmdtOiB7a2V5OiBzdHJpbmc7IG9wdHM6IEJnbVBsYXlPcHRpb25zfSB8IG51bGwgPSBudWxsO1xuICBsZXQgbG9hZGluZ0JnbUtleTogc3RyaW5nIHwgbnVsbCA9IG51bGw7XG4gIGxldCBiZ21HZW5lcmF0aW9uID0gMDtcblxuICBpZiAobXV0ZVN0b3JhZ2VLZXkpIHtcbiAgICB2b2lkIHJlYWRTYXZlZE11dGUobXV0ZVN0b3JhZ2VLZXkpLnRoZW4oKHNhdmVkKSA9PiB7XG4gICAgICBpZiAoIWRpc3Bvc2VkICYmICFtdXRlRXhwbGljaXRseVNldCAmJiBzYXZlZCAhPT0gbnVsbCkge1xuICAgICAgICBtdXRlZCA9IHNhdmVkO1xuICAgICAgICBzeW5jR2FpbnMoKTtcbiAgICAgIH1cbiAgICB9KTtcbiAgfVxuXG4gIGZ1bmN0aW9uIHN5bmNHYWlucygpOiB2b2lkIHtcbiAgICBpZiAobWFzdGVyR2FpbikgbWFzdGVyR2Fpbi5nYWluLnZhbHVlID0gbXV0ZWQgPyAwIDogMTtcbiAgICBpZiAoYmdtR2FpbikgYmdtR2Fpbi5nYWluLnZhbHVlID0gYmdtVm9sdW1lO1xuICAgIGlmIChzZnhHYWluKSBzZnhHYWluLmdhaW4udmFsdWUgPSBzZnhWb2x1bWU7XG4gIH1cblxuICBmdW5jdGlvbiBlbnN1cmVDb250ZXh0KCk6IEF1ZGlvQ29udGV4dCB8IG51bGwge1xuICAgIGlmIChkaXNwb3NlZCkgcmV0dXJuIG51bGw7XG4gICAgaWYgKGN0eCkgcmV0dXJuIGN0eDtcbiAgICBjb25zdCBjdG9yID1cbiAgICAgIG9wdGlvbnMuY3JlYXRlQ29udGV4dCA/P1xuICAgICAgKCgpID0+IHtcbiAgICAgICAgY29uc3QgQXVkaW9DdHggPVxuICAgICAgICAgIGdsb2JhbFRoaXMuQXVkaW9Db250ZXh0ID8/XG4gICAgICAgICAgKGdsb2JhbFRoaXMgYXMge3dlYmtpdEF1ZGlvQ29udGV4dD86IHR5cGVvZiBBdWRpb0NvbnRleHR9KVxuICAgICAgICAgICAgLndlYmtpdEF1ZGlvQ29udGV4dDtcbiAgICAgICAgaWYgKCFBdWRpb0N0eCkgdGhyb3cgbmV3IEVycm9yKCdBdWRpb0NvbnRleHQgdW5hdmFpbGFibGUnKTtcbiAgICAgICAgcmV0dXJuIG5ldyBBdWRpb0N0eCgpO1xuICAgICAgfSk7XG4gICAgdHJ5IHtcbiAgICAgIGN0eCA9IGN0b3IoKTtcbiAgICAgIG1hc3RlckdhaW4gPSBjdHguY3JlYXRlR2FpbigpO1xuICAgICAgYmdtR2FpbiA9IGN0eC5jcmVhdGVHYWluKCk7XG4gICAgICBzZnhHYWluID0gY3R4LmNyZWF0ZUdhaW4oKTtcbiAgICAgIGJnbUdhaW4uY29ubmVjdChtYXN0ZXJHYWluKTtcbiAgICAgIHNmeEdhaW4uY29ubmVjdChtYXN0ZXJHYWluKTtcbiAgICAgIG1hc3RlckdhaW4uY29ubmVjdChjdHguZGVzdGluYXRpb24pO1xuICAgICAgc3luY0dhaW5zKCk7XG4gICAgICByZXR1cm4gY3R4O1xuICAgIH0gY2F0Y2gge1xuICAgICAgY3R4ID0gbnVsbDtcbiAgICAgIHJldHVybiBudWxsO1xuICAgIH1cbiAgfVxuXG4gIGFzeW5jIGZ1bmN0aW9uIGZldGNoQnl0ZXModXJsOiBzdHJpbmcgfCBVUkwpOiBQcm9taXNlPEFycmF5QnVmZmVyIHwgbnVsbD4ge1xuICAgIHRyeSB7XG4gICAgICAvLyBQbGFpbiBzdHJpbmcgZmV0Y2goKSB3b3JrcyBpbnNpZGUgdGhlIGJsb2I6IHByZXZpZXcgaWZyYW1lIGJyaWRnZS5cbiAgICAgIGNvbnN0IHJlcyA9IGF3YWl0IGZldGNoKFN0cmluZyh1cmwpKTtcbiAgICAgIGlmICghcmVzLm9rKSByZXR1cm4gbnVsbDtcbiAgICAgIHJldHVybiBhd2FpdCByZXMuYXJyYXlCdWZmZXIoKTtcbiAgICB9IGNhdGNoIHtcbiAgICAgIHJldHVybiBudWxsO1xuICAgIH1cbiAgfVxuXG4gIGFzeW5jIGZ1bmN0aW9uIHJlc29sdmVCdWZmZXIoa2V5T3JVcmw6IHN0cmluZyk6IFByb21pc2U8QXVkaW9CdWZmZXIgfCBudWxsPiB7XG4gICAgaWYgKGRpc3Bvc2VkKSByZXR1cm4gbnVsbDtcbiAgICBjb25zdCBjYWNoZWQgPSBkZWNvZGVkLmdldChrZXlPclVybCk7XG4gICAgaWYgKGNhY2hlZCkgcmV0dXJuIGNhY2hlZDtcbiAgICBjb25zdCBpbmZsaWdodCA9IHBlbmRpbmdEZWNvZGVzLmdldChrZXlPclVybCk7XG4gICAgaWYgKGluZmxpZ2h0KSByZXR1cm4gaW5mbGlnaHQ7XG5cbiAgICBjb25zdCB0YXNrID0gKGFzeW5jICgpID0+IHtcbiAgICAgIHRyeSB7XG4gICAgICAgIGNvbnN0IHBlbmRpbmdMb2FkID0gcGVuZGluZ0xvYWRzLmdldChrZXlPclVybCk7XG4gICAgICAgIGlmIChwZW5kaW5nTG9hZCkge1xuICAgICAgICAgIGF3YWl0IHBlbmRpbmdMb2FkO1xuICAgICAgICAgIGlmIChkaXNwb3NlZCkgcmV0dXJuIG51bGw7XG4gICAgICAgICAgY29uc3QgYWZ0ZXJMb2FkID0gZGVjb2RlZC5nZXQoa2V5T3JVcmwpO1xuICAgICAgICAgIGlmIChhZnRlckxvYWQpIHJldHVybiBhZnRlckxvYWQ7XG4gICAgICAgIH1cbiAgICAgICAgY29uc3QgYXVkaW9DdHggPSBlbnN1cmVDb250ZXh0KCk7XG4gICAgICAgIGlmICghYXVkaW9DdHgpIHJldHVybiBudWxsO1xuICAgICAgICBsZXQgYnl0ZXMgPSByYXdCeXRlcy5nZXQoa2V5T3JVcmwpO1xuICAgICAgICBpZiAoIWJ5dGVzKSB7XG4gICAgICAgICAgaWYgKHJlZ2lzdGVyZWRLZXlzLmhhcyhrZXlPclVybCkpIHJldHVybiBudWxsO1xuICAgICAgICAgIGNvbnN0IGZldGNoZWQgPSBhd2FpdCBmZXRjaEJ5dGVzKGtleU9yVXJsKTtcbiAgICAgICAgICBpZiAoIWZldGNoZWQgfHwgZGlzcG9zZWQpIHJldHVybiBudWxsO1xuICAgICAgICAgIGJ5dGVzID0gZmV0Y2hlZDtcbiAgICAgICAgfVxuICAgICAgICAvLyBTbGljZSBzbyBkZWNvZGVBdWRpb0RhdGEgZGV0YWNoaW5nIHRoZSBidWZmZXIgZG9lcyBub3QgY29ycnVwdCBjYWNoZS5cbiAgICAgICAgY29uc3QgYnVmID0gYXdhaXQgYXVkaW9DdHguZGVjb2RlQXVkaW9EYXRhKGJ5dGVzLnNsaWNlKDApKTtcbiAgICAgICAgaWYgKGRpc3Bvc2VkKSByZXR1cm4gbnVsbDtcbiAgICAgICAgcmF3Qnl0ZXMuZGVsZXRlKGtleU9yVXJsKTtcbiAgICAgICAgZGVjb2RlZC5zZXQoa2V5T3JVcmwsIGJ1Zik7XG4gICAgICAgIHJldHVybiBidWY7XG4gICAgICB9IGNhdGNoIHtcbiAgICAgICAgcmF3Qnl0ZXMuZGVsZXRlKGtleU9yVXJsKTtcbiAgICAgICAgcmV0dXJuIG51bGw7XG4gICAgICB9IGZpbmFsbHkge1xuICAgICAgICBwZW5kaW5nRGVjb2Rlcy5kZWxldGUoa2V5T3JVcmwpO1xuICAgICAgfVxuICAgIH0pKCk7XG4gICAgcGVuZGluZ0RlY29kZXMuc2V0KGtleU9yVXJsLCB0YXNrKTtcbiAgICByZXR1cm4gdGFzaztcbiAgfVxuXG4gIGZ1bmN0aW9uIHN0b3BCZ20oZmFkZU1zID0gMCk6IHZvaWQge1xuICAgIGJnbUdlbmVyYXRpb24rKztcbiAgICBwZW5kaW5nQmdtID0gbnVsbDtcbiAgICBsb2FkaW5nQmdtS2V5ID0gbnVsbDtcbiAgICBpZiAoIWN1cnJlbnRCZ20pIHJldHVybjtcbiAgICBjb25zdCBhY3RpdmUgPSBjdXJyZW50QmdtO1xuICAgIGN1cnJlbnRCZ20gPSBudWxsO1xuICAgIHRyeSB7XG4gICAgICBpZiAoZmFkZU1zID4gMCAmJiBjdHggJiYgYWN0aXZlLmdhaW4uZ2Fpbi5saW5lYXJSYW1wVG9WYWx1ZUF0VGltZSkge1xuICAgICAgICBjb25zdCB0ID0gY3R4LmN1cnJlbnRUaW1lO1xuICAgICAgICBhY3RpdmUuZ2Fpbi5nYWluLmNhbmNlbFNjaGVkdWxlZFZhbHVlcz8uKHQpO1xuICAgICAgICBhY3RpdmUuZ2Fpbi5nYWluLnNldFZhbHVlQXRUaW1lPy4oYWN0aXZlLmdhaW4uZ2Fpbi52YWx1ZSwgdCk7XG4gICAgICAgIGFjdGl2ZS5nYWluLmdhaW4ubGluZWFyUmFtcFRvVmFsdWVBdFRpbWUoMCwgdCArIGZhZGVNcyAvIDEwMDApO1xuICAgICAgICBhY3RpdmUuc291cmNlLnN0b3AodCArIGZhZGVNcyAvIDEwMDApO1xuICAgICAgfSBlbHNlIHtcbiAgICAgICAgYWN0aXZlLnNvdXJjZS5zdG9wKCk7XG4gICAgICB9XG4gICAgfSBjYXRjaCB7XG4gICAgICAvLyBTb3VyY2UgbWF5IGFscmVhZHkgaGF2ZSBlbmRlZC5cbiAgICB9XG4gIH1cblxuICBmdW5jdGlvbiBzdGFydEJnbU5vdyhrZXk6IHN0cmluZywgb3B0czogQmdtUGxheU9wdGlvbnMsIGdlbjogbnVtYmVyKTogdm9pZCB7XG4gICAgbG9hZGluZ0JnbUtleSA9IGtleTtcbiAgICB2b2lkIHJlc29sdmVCdWZmZXIoa2V5KS50aGVuKChidWZmZXIpID0+IHtcbiAgICAgIGlmIChnZW4gPT09IGJnbUdlbmVyYXRpb24gJiYgbG9hZGluZ0JnbUtleSA9PT0ga2V5KSB7XG4gICAgICAgIGxvYWRpbmdCZ21LZXkgPSBudWxsO1xuICAgICAgfVxuICAgICAgaWYgKGRpc3Bvc2VkIHx8IGdlbiAhPT0gYmdtR2VuZXJhdGlvbiB8fCAhYnVmZmVyIHx8ICFjdHggfHwgIWJnbUdhaW4pIHtcbiAgICAgICAgcmV0dXJuO1xuICAgICAgfVxuICAgICAgaWYgKGN0eC5zdGF0ZSA9PT0gJ3N1c3BlbmRlZCcpIHtcbiAgICAgICAgcGVuZGluZ0JnbSA9IHtrZXksIG9wdHN9O1xuICAgICAgICByZXR1cm47XG4gICAgICB9XG4gICAgICBjb25zdCBzb3VyY2UgPSBjdHguY3JlYXRlQnVmZmVyU291cmNlKCk7XG4gICAgICBjb25zdCBnYWluID0gY3R4LmNyZWF0ZUdhaW4oKTtcbiAgICAgIGNvbnN0IHRhcmdldFZvbCA9IGNsYW1wMDEob3B0cy52b2x1bWUgPz8gMSk7XG4gICAgICBzb3VyY2UuYnVmZmVyID0gYnVmZmVyO1xuICAgICAgc291cmNlLmxvb3AgPSBvcHRzLmxvb3AgPz8gdHJ1ZTtcbiAgICAgIHNvdXJjZS5jb25uZWN0KGdhaW4pO1xuICAgICAgZ2Fpbi5jb25uZWN0KGJnbUdhaW4pO1xuICAgICAgY29uc3QgZmFkZU1zID0gTWF0aC5tYXgoMCwgb3B0cy5mYWRlTXMgPz8gMCk7XG4gICAgICBpZiAoZmFkZU1zID4gMCAmJiBnYWluLmdhaW4ubGluZWFyUmFtcFRvVmFsdWVBdFRpbWUpIHtcbiAgICAgICAgY29uc3QgdCA9IGN0eC5jdXJyZW50VGltZTtcbiAgICAgICAgZ2Fpbi5nYWluLnNldFZhbHVlQXRUaW1lPy4oMCwgdCk7XG4gICAgICAgIGdhaW4uZ2Fpbi5saW5lYXJSYW1wVG9WYWx1ZUF0VGltZSh0YXJnZXRWb2wsIHQgKyBmYWRlTXMgLyAxMDAwKTtcbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIGdhaW4uZ2Fpbi52YWx1ZSA9IHRhcmdldFZvbDtcbiAgICAgIH1cbiAgICAgIHNvdXJjZS5vbmVuZGVkID0gKCkgPT4ge1xuICAgICAgICBpZiAoY3VycmVudEJnbT8uc291cmNlID09PSBzb3VyY2UpIHtcbiAgICAgICAgICBjdXJyZW50QmdtID0gbnVsbDtcbiAgICAgICAgfVxuICAgICAgfTtcbiAgICAgIHNvdXJjZS5zdGFydCgpO1xuICAgICAgY3VycmVudEJnbSA9IHtrZXksIHNvdXJjZSwgZ2Fpbn07XG4gICAgfSk7XG4gIH1cblxuICBmdW5jdGlvbiBwbGF5QmdtKGtleU9yVXJsOiBzdHJpbmcsIG9wdHM6IEJnbVBsYXlPcHRpb25zID0ge30pOiB2b2lkIHtcbiAgICBpZiAoZGlzcG9zZWQpIHJldHVybjtcbiAgICBpZiAoY3VycmVudEJnbT8ua2V5ID09PSBrZXlPclVybCB8fCBsb2FkaW5nQmdtS2V5ID09PSBrZXlPclVybCkgcmV0dXJuO1xuICAgIHN0b3BCZ20ob3B0cy5mYWRlTXMgPz8gMCk7XG4gICAgY29uc3QgZ2VuID0gKytiZ21HZW5lcmF0aW9uO1xuICAgIGNvbnN0IGF1ZGlvQ3R4ID0gZW5zdXJlQ29udGV4dCgpO1xuICAgIGlmICghYXVkaW9DdHggfHwgYXVkaW9DdHguc3RhdGUgPT09ICdzdXNwZW5kZWQnKSB7XG4gICAgICBwZW5kaW5nQmdtID0ge2tleToga2V5T3JVcmwsIG9wdHN9O1xuICAgICAgcmV0dXJuO1xuICAgIH1cbiAgICBzdGFydEJnbU5vdyhrZXlPclVybCwgb3B0cywgZ2VuKTtcbiAgfVxuXG4gIGFzeW5jIGZ1bmN0aW9uIHVubG9jaygpOiBQcm9taXNlPHZvaWQ+IHtcbiAgICBpZiAoZGlzcG9zZWQpIHJldHVybjtcbiAgICBjb25zdCBhdWRpb0N0eCA9IGVuc3VyZUNvbnRleHQoKTtcbiAgICBpZiAoIWF1ZGlvQ3R4KSByZXR1cm47XG4gICAgaWYgKGF1ZGlvQ3R4LnN0YXRlID09PSAnc3VzcGVuZGVkJykge1xuICAgICAgdHJ5IHtcbiAgICAgICAgYXdhaXQgYXVkaW9DdHgucmVzdW1lKCk7XG4gICAgICB9IGNhdGNoIHtcbiAgICAgICAgcmV0dXJuO1xuICAgICAgfVxuICAgIH1cbiAgICBpZiAoYXVkaW9DdHguc3RhdGUgPT09ICdydW5uaW5nJykge1xuICAgICAgYWJvcnQuYWJvcnQoKTtcbiAgICAgIGlmIChwZW5kaW5nQmdtICYmICFkaXNwb3NlZCkge1xuICAgICAgICBjb25zdCB7a2V5LCBvcHRzfSA9IHBlbmRpbmdCZ207XG4gICAgICAgIHBlbmRpbmdCZ20gPSBudWxsO1xuICAgICAgICBzdGFydEJnbU5vdyhrZXksIG9wdHMsIGJnbUdlbmVyYXRpb24pO1xuICAgICAgfVxuICAgIH1cbiAgfVxuXG4gIGNvbnN0IGFib3J0ID0gbmV3IEFib3J0Q29udHJvbGxlcigpO1xuICBjb25zdCB3aW4gPSAoZ2xvYmFsVGhpcyBhcyB7d2luZG93PzogV2luZG93fSkud2luZG93O1xuICBpZiAod2luPy5hZGRFdmVudExpc3RlbmVyKSB7XG4gICAgY29uc3Qgb25HZXN0dXJlID0gKCkgPT4ge1xuICAgICAgdm9pZCB1bmxvY2soKTtcbiAgICB9O1xuICAgIHdpbi5hZGRFdmVudExpc3RlbmVyKCdwb2ludGVyZG93bicsIG9uR2VzdHVyZSwge3NpZ25hbDogYWJvcnQuc2lnbmFsfSk7XG4gICAgd2luLmFkZEV2ZW50TGlzdGVuZXIoJ2tleWRvd24nLCBvbkdlc3R1cmUsIHtzaWduYWw6IGFib3J0LnNpZ25hbH0pO1xuICB9XG5cbiAgcmV0dXJuIHtcbiAgICBnZXQgY29udGV4dCgpIHtcbiAgICAgIHJldHVybiBjdHg7XG4gICAgfSxcbiAgICBnZXQgYmdtR2FpbigpIHtcbiAgICAgIHJldHVybiBiZ21HYWluO1xuICAgIH0sXG4gICAgZ2V0IHNmeEdhaW4oKSB7XG4gICAgICByZXR1cm4gc2Z4R2FpbjtcbiAgICB9LFxuICAgIHVubG9jayxcbiAgICBhc3luYyBsb2FkKHRyYWNrcykge1xuICAgICAgaWYgKGRpc3Bvc2VkKSByZXR1cm4ge2xvYWRlZDogW10sIGZhaWxlZDogT2JqZWN0LmtleXModHJhY2tzKX07XG4gICAgICBjb25zdCBsb2FkZWQ6IHN0cmluZ1tdID0gW107XG4gICAgICBjb25zdCBmYWlsZWQ6IHN0cmluZ1tdID0gW107XG4gICAgICBhd2FpdCBQcm9taXNlLmFsbChcbiAgICAgICAgT2JqZWN0LmVudHJpZXModHJhY2tzKS5tYXAoKFtrZXksIHVybF0pID0+IHtcbiAgICAgICAgICByZWdpc3RlcmVkS2V5cy5hZGQoa2V5KTtcbiAgICAgICAgICBjb25zdCB0YXNrID0gKGFzeW5jICgpID0+IHtcbiAgICAgICAgICAgIGNvbnN0IGJ5dGVzID0gYXdhaXQgZmV0Y2hCeXRlcyh1cmwpO1xuICAgICAgICAgICAgaWYgKCFieXRlcyB8fCBkaXNwb3NlZCkge1xuICAgICAgICAgICAgICBmYWlsZWQucHVzaChrZXkpO1xuICAgICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICBpZiAoY3R4KSB7XG4gICAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgICAgY29uc3QgYnVmID0gYXdhaXQgY3R4LmRlY29kZUF1ZGlvRGF0YShieXRlcy5zbGljZSgwKSk7XG4gICAgICAgICAgICAgICAgaWYgKGRpc3Bvc2VkKSB7XG4gICAgICAgICAgICAgICAgICBmYWlsZWQucHVzaChrZXkpO1xuICAgICAgICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICBkZWNvZGVkLnNldChrZXksIGJ1Zik7XG4gICAgICAgICAgICAgICAgbG9hZGVkLnB1c2goa2V5KTtcbiAgICAgICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgICAgIH0gY2F0Y2gge1xuICAgICAgICAgICAgICAgIGZhaWxlZC5wdXNoKGtleSk7XG4gICAgICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByYXdCeXRlcy5zZXQoa2V5LCBieXRlcyk7XG4gICAgICAgICAgICBsb2FkZWQucHVzaChrZXkpO1xuICAgICAgICAgIH0pKCk7XG4gICAgICAgICAgY29uc3QgdHJhY2tlZCA9IHRhc2suZmluYWxseSgoKSA9PiB7XG4gICAgICAgICAgICBpZiAocGVuZGluZ0xvYWRzLmdldChrZXkpID09PSB0cmFja2VkKSB7XG4gICAgICAgICAgICAgIHBlbmRpbmdMb2Fkcy5kZWxldGUoa2V5KTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICB9KTtcbiAgICAgICAgICBwZW5kaW5nTG9hZHMuc2V0KGtleSwgdHJhY2tlZCk7XG4gICAgICAgICAgcmV0dXJuIHRyYWNrZWQ7XG4gICAgICAgIH0pLFxuICAgICAgKTtcbiAgICAgIHJldHVybiB7bG9hZGVkLCBmYWlsZWR9O1xuICAgIH0sXG4gICAgcGxheUJnbSxcbiAgICBzdG9wQmdtLFxuICAgIHBsYXlTZngoa2V5T3JVcmwsIG9wdHMgPSB7fSkge1xuICAgICAgaWYgKGRpc3Bvc2VkIHx8IG11dGVkKSByZXR1cm47XG4gICAgICBjb25zdCBhdWRpb0N0eCA9IGVuc3VyZUNvbnRleHQoKTtcbiAgICAgIGlmICghYXVkaW9DdHggfHwgYXVkaW9DdHguc3RhdGUgPT09ICdzdXNwZW5kZWQnIHx8ICFzZnhHYWluKSByZXR1cm47XG4gICAgICBjb25zdCBtaW5HYXAgPSBvcHRzLm1pbkdhcE1zID8/IGRlZmF1bHRTZnhNaW5HYXBNcztcbiAgICAgIGNvbnN0IHQgPSBub3coKTtcbiAgICAgIGNvbnN0IHByZXYgPSBsYXN0U2Z4QXQuZ2V0KGtleU9yVXJsKTtcbiAgICAgIGlmIChtaW5HYXAgPiAwICYmIHByZXYgIT09IHVuZGVmaW5lZCAmJiB0IC0gcHJldiA8IG1pbkdhcCkgcmV0dXJuO1xuICAgICAgbGFzdFNmeEF0LnNldChrZXlPclVybCwgdCk7XG5cbiAgICAgIHZvaWQgcmVzb2x2ZUJ1ZmZlcihrZXlPclVybCkudGhlbigoYnVmZmVyKSA9PiB7XG4gICAgICAgIGlmIChkaXNwb3NlZCB8fCBtdXRlZCB8fCAhYnVmZmVyIHx8ICFjdHggfHwgIXNmeEdhaW4pIHJldHVybjtcbiAgICAgICAgY29uc3Qgc291cmNlID0gY3R4LmNyZWF0ZUJ1ZmZlclNvdXJjZSgpO1xuICAgICAgICBjb25zdCBnYWluID0gY3R4LmNyZWF0ZUdhaW4oKTtcbiAgICAgICAgc291cmNlLmJ1ZmZlciA9IGJ1ZmZlcjtcbiAgICAgICAgY29uc3QgYmFzZVJhdGUgPSBvcHRzLnJhdGUgPz8gMTtcbiAgICAgICAgY29uc3Qgaml0dGVyID0gb3B0cy5qaXR0ZXIgPz8gMDtcbiAgICAgICAgaWYgKHNvdXJjZS5wbGF5YmFja1JhdGUpIHtcbiAgICAgICAgICBzb3VyY2UucGxheWJhY2tSYXRlLnZhbHVlID1cbiAgICAgICAgICAgIGppdHRlciA+IDBcbiAgICAgICAgICAgICAgPyBNYXRoLm1heCgwLjI1LCBiYXNlUmF0ZSArIChNYXRoLnJhbmRvbSgpICogMiAtIDEpICogaml0dGVyKVxuICAgICAgICAgICAgICA6IGJhc2VSYXRlO1xuICAgICAgICB9XG4gICAgICAgIGdhaW4uZ2Fpbi52YWx1ZSA9IGNsYW1wMDEob3B0cy52b2x1bWUgPz8gMSk7XG4gICAgICAgIHNvdXJjZS5jb25uZWN0KGdhaW4pO1xuICAgICAgICBnYWluLmNvbm5lY3Qoc2Z4R2Fpbik7XG4gICAgICAgIHNvdXJjZS5zdGFydCgpO1xuICAgICAgfSk7XG4gICAgfSxcbiAgICBzZXRNdXRlZChuZXh0KSB7XG4gICAgICBtdXRlRXhwbGljaXRseVNldCA9IHRydWU7XG4gICAgICBtdXRlZCA9IEJvb2xlYW4obmV4dCk7XG4gICAgICBzeW5jR2FpbnMoKTtcbiAgICAgIGlmIChtdXRlU3RvcmFnZUtleSkgd3JpdGVTYXZlZE11dGUobXV0ZVN0b3JhZ2VLZXksIG11dGVkKTtcbiAgICB9LFxuICAgIHRvZ2dsZU11dGUoKSB7XG4gICAgICBtdXRlRXhwbGljaXRseVNldCA9IHRydWU7XG4gICAgICBtdXRlZCA9ICFtdXRlZDtcbiAgICAgIHN5bmNHYWlucygpO1xuICAgICAgaWYgKG11dGVTdG9yYWdlS2V5KSB3cml0ZVNhdmVkTXV0ZShtdXRlU3RvcmFnZUtleSwgbXV0ZWQpO1xuICAgICAgcmV0dXJuIG11dGVkO1xuICAgIH0sXG4gICAgaXNNdXRlZDogKCkgPT4gbXV0ZWQsXG4gICAgc2V0QmdtVm9sdW1lKHZvbHVtZSkge1xuICAgICAgYmdtVm9sdW1lID0gY2xhbXAwMSh2b2x1bWUpO1xuICAgICAgc3luY0dhaW5zKCk7XG4gICAgfSxcbiAgICBzZXRTZnhWb2x1bWUodm9sdW1lKSB7XG4gICAgICBzZnhWb2x1bWUgPSBjbGFtcDAxKHZvbHVtZSk7XG4gICAgICBzeW5jR2FpbnMoKTtcbiAgICB9LFxuICAgIGRpc3Bvc2UoKSB7XG4gICAgICBkaXNwb3NlZCA9IHRydWU7XG4gICAgICBzdG9wQmdtKCk7XG4gICAgICBhYm9ydC5hYm9ydCgpO1xuICAgICAgY29uc3QgdG9DbG9zZSA9IGN0eDtcbiAgICAgIGN0eCA9IG51bGw7XG4gICAgICBtYXN0ZXJHYWluID0gbnVsbDtcbiAgICAgIGJnbUdhaW4gPSBudWxsO1xuICAgICAgc2Z4R2FpbiA9IG51bGw7XG4gICAgICB2b2lkIHRvQ2xvc2U/LmNsb3NlPy4oKS5jYXRjaCgoKSA9PiB7fSk7XG4gICAgfSxcbiAgfTtcbn1cbiIsICJpbXBvcnQgeyBjcmVhdGVBdWRpbywgdHlwZSBBdWRpb01hbmFnZXIgfSBmcm9tICdAcGlsbG93Zm9ydC93ZWIta2l0L2F1ZGlvJztcbmltcG9ydCB7IEhpdFF1YWxpdHksIFN3aW5nVHlwZSB9IGZyb20gJy4vdHlwZXMnO1xuXG5leHBvcnQgY2xhc3MgR2FtZUF1ZGlvIHtcbiAgcHJpdmF0ZSBtZ3I6IEF1ZGlvTWFuYWdlcjtcbiAgcHJpdmF0ZSBsb2FkZWQgPSBmYWxzZTtcbiAgcHJpdmF0ZSBiZ21XYW50ZWQgPSBmYWxzZTtcblxuICBjb25zdHJ1Y3RvcigpIHtcbiAgICB0aGlzLm1nciA9IGNyZWF0ZUF1ZGlvKHtcbiAgICAgIGJnbVZvbHVtZTogMC40MixcbiAgICAgIHNmeFZvbHVtZTogMC44NSxcbiAgICAgIG11dGVTdG9yYWdlS2V5OiAnaGFuZXRzdWtpX211dGVkJyxcbiAgICAgIGRlZmF1bHRTZnhNaW5HYXBNczogNDAsXG4gICAgfSk7XG4gIH1cblxuICBhc3luYyBwcmVsb2FkKCk6IFByb21pc2U8dm9pZD4ge1xuICAgIGlmICh0aGlzLmxvYWRlZCkgcmV0dXJuO1xuICAgIHRoaXMubG9hZGVkID0gdHJ1ZTtcbiAgICBhd2FpdCB0aGlzLm1nci5sb2FkKHtcbiAgICAgIGJnbTogJ2Fzc2V0cy9hdWRpby9iZ21fbmV3eWVhci5tcDMnLFxuICAgICAgaGl0X2dvb2Q6ICdhc3NldHMvYXVkaW8vc2Z4X2hpdF9nb29kLndhdicsXG4gICAgICBoaXRfcGVyZmVjdDogJ2Fzc2V0cy9hdWRpby9zZnhfaGl0X3BlcmZlY3Qud2F2JyxcbiAgICAgIHN3aW5nOiAnYXNzZXRzL2F1ZGlvL3NmeF9zd2luZy53YXYnLFxuICAgICAgbWlzczogJ2Fzc2V0cy9hdWRpby9zZnhfbWlzcy53YXYnLFxuICAgICAgaW5rX2JydXNoOiAnYXNzZXRzL2F1ZGlvL3NmeF9pbmtfYnJ1c2gud2F2JyxcbiAgICAgIHJvdW5kX3N0YXJ0OiAnYXNzZXRzL2F1ZGlvL3NmeF9yb3VuZF9zdGFydC53YXYnLFxuICAgICAgdmljdG9yeTogJ2Fzc2V0cy9hdWRpby9zZnhfdmljdG9yeS53YXYnLFxuICAgICAgZGVmZWF0OiAnYXNzZXRzL2F1ZGlvL3NmeF9kZWZlYXQud2F2JyxcbiAgICAgIHVpX2NsaWNrOiAnYXNzZXRzL2F1ZGlvL3NmeF91aV9jbGljay53YXYnLFxuICAgIH0pO1xuICAgIGlmICh0aGlzLmJnbVdhbnRlZCkge1xuICAgICAgdGhpcy5tZ3IucGxheUJnbSgnYmdtJywgeyBsb29wOiB0cnVlLCB2b2x1bWU6IDAuNDIsIGZhZGVNczogNDAwIH0pO1xuICAgIH1cbiAgfVxuXG4gIHVubG9jaygpOiB2b2lkIHtcbiAgICB0aGlzLm1nci51bmxvY2soKTtcbiAgICBpZiAodGhpcy5iZ21XYW50ZWQpIHtcbiAgICAgIHRoaXMubWdyLnBsYXlCZ20oJ2JnbScsIHsgbG9vcDogdHJ1ZSwgdm9sdW1lOiAwLjQyLCBmYWRlTXM6IDMwMCB9KTtcbiAgICB9XG4gIH1cblxuICBzdGFydEJnbSgpOiB2b2lkIHtcbiAgICB0aGlzLmJnbVdhbnRlZCA9IHRydWU7XG4gICAgdGhpcy5tZ3IucGxheUJnbSgnYmdtJywgeyBsb29wOiB0cnVlLCB2b2x1bWU6IDAuNDIsIGZhZGVNczogNDAwIH0pO1xuICB9XG5cbiAgc3RvcEJnbSgpOiB2b2lkIHtcbiAgICB0aGlzLmJnbVdhbnRlZCA9IGZhbHNlO1xuICAgIHRoaXMubWdyLnN0b3BCZ20oKTtcbiAgfVxuXG4gIHBsYXlIaXQocXVhbGl0eTogSGl0UXVhbGl0eSwgY2hhcmdlUmF0aW8gPSAwKTogdm9pZCB7XG4gICAgaWYgKGNoYXJnZVJhdGlvID49IDAuOSkge1xuICAgICAgdGhpcy5tZ3IucGxheVNmeCgnaGl0X3BlcmZlY3QnLCB7IHZvbHVtZTogMS4wLCByYXRlOiAxLjE4LCBqaXR0ZXI6IDAuMDIgfSk7XG4gICAgICB0aGlzLm1nci5wbGF5U2Z4KCdzd2luZycsIHsgdm9sdW1lOiAwLjcyLCByYXRlOiAxLjQ4LCBtaW5HYXBNczogNjAgfSk7XG4gICAgICB0aGlzLm1nci5wbGF5U2Z4KCdpbmtfYnJ1c2gnLCB7IHZvbHVtZTogMC40NSwgcmF0ZTogMS40MiwgbWluR2FwTXM6IDgwIH0pO1xuICAgICAgdGhpcy5wbGF5UG93ZXJJbXBhY3RTeW50aCgxLjApO1xuICAgIH0gZWxzZSBpZiAocXVhbGl0eSA9PT0gJ3BlcmZlY3QnIHx8IGNoYXJnZVJhdGlvID49IDAuMjUpIHtcbiAgICAgIHRoaXMubWdyLnBsYXlTZngoJ2hpdF9wZXJmZWN0Jywge1xuICAgICAgICB2b2x1bWU6IDAuOTUsXG4gICAgICAgIHJhdGU6IDEuMDIgKyBjaGFyZ2VSYXRpbyAqIDAuMTQsXG4gICAgICAgIGppdHRlcjogMC4wNCxcbiAgICAgIH0pO1xuICAgICAgaWYgKGNoYXJnZVJhdGlvID49IDAuMjUpIHtcbiAgICAgICAgdGhpcy5tZ3IucGxheVNmeCgnc3dpbmcnLCB7IHZvbHVtZTogMC40NSArIGNoYXJnZVJhdGlvICogMC4yMiwgcmF0ZTogMS4zMiwgbWluR2FwTXM6IDYwIH0pO1xuICAgICAgICB0aGlzLnBsYXlQb3dlckltcGFjdFN5bnRoKGNoYXJnZVJhdGlvKTtcbiAgICAgIH1cbiAgICB9IGVsc2Uge1xuICAgICAgdGhpcy5tZ3IucGxheVNmeCgnaGl0X2dvb2QnLCB7IHZvbHVtZTogMC44NSwgaml0dGVyOiAwLjA2IH0pO1xuICAgIH1cbiAgfVxuXG4gIC8qKiBMYXllcmVkIGxvdy1lbmQgdGh1bXAgKyBjcmlzcCBhaXItY3V0IHN3ZWVwIHJvdXRlZCBpbnRvIHRoZSBzaGFyZWQgc2Z4R2FpbiBidXMgKi9cbiAgcHJpdmF0ZSBwbGF5UG93ZXJJbXBhY3RTeW50aChpbnRlbnNpdHk6IG51bWJlcik6IHZvaWQge1xuICAgIGNvbnN0IGN0eCA9IHRoaXMubWdyLmNvbnRleHQ7XG4gICAgY29uc3QgYnVzID0gdGhpcy5tZ3Iuc2Z4R2FpbjtcbiAgICBpZiAoIWN0eCB8fCAhYnVzIHx8IHRoaXMubWdyLmlzTXV0ZWQoKSkgcmV0dXJuO1xuXG4gICAgY29uc3Qgbm93ID0gY3R4LmN1cnJlbnRUaW1lO1xuICAgIC8vIDEuIFB1bmNoeSBzdWItdGh1bXAgKHRhaWtvLWxpa2UgaW1wYWN0KVxuICAgIGNvbnN0IG9zYyA9IGN0eC5jcmVhdGVPc2NpbGxhdG9yKCk7XG4gICAgY29uc3Qgb3NjR2FpbiA9IGN0eC5jcmVhdGVHYWluKCk7XG4gICAgb3NjLnR5cGUgPSAndHJpYW5nbGUnO1xuICAgIG9zYy5mcmVxdWVuY3kuc2V0VmFsdWVBdFRpbWUoMTY1ICsgaW50ZW5zaXR5ICogNDUsIG5vdyk7XG4gICAgb3NjLmZyZXF1ZW5jeS5leHBvbmVudGlhbFJhbXBUb1ZhbHVlQXRUaW1lKDQ4LCBub3cgKyAwLjE2KTtcbiAgICBvc2NHYWluLmdhaW4uc2V0VmFsdWVBdFRpbWUoMC4zMiAqIGludGVuc2l0eSwgbm93KTtcbiAgICBvc2NHYWluLmdhaW4uZXhwb25lbnRpYWxSYW1wVG9WYWx1ZUF0VGltZSgwLjAwMSwgbm93ICsgMC4xOCk7XG4gICAgb3NjLmNvbm5lY3Qob3NjR2Fpbik7XG4gICAgb3NjR2Fpbi5jb25uZWN0KGJ1cyk7XG4gICAgb3NjLnN0YXJ0KG5vdyk7XG4gICAgb3NjLnN0b3Aobm93ICsgMC4xOSk7XG5cbiAgICAvLyAyLiBIaWdoLXZlbG9jaXR5IGFpci1zbGljZSB3aG9vc2ggKHNob3J0IGJhbmRwYXNzLWZpbHRlcmVkIG5vaXNlIGJ1cnN0KVxuICAgIGNvbnN0IGxlbiA9IE1hdGguZmxvb3IoY3R4LnNhbXBsZVJhdGUgKiAwLjIyKTtcbiAgICBjb25zdCBidWYgPSBjdHguY3JlYXRlQnVmZmVyKDEsIGxlbiwgY3R4LnNhbXBsZVJhdGUpO1xuICAgIGNvbnN0IGRhdGEgPSBidWYuZ2V0Q2hhbm5lbERhdGEoMCk7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCBsZW47IGkrKykge1xuICAgICAgZGF0YVtpXSA9IChNYXRoLnJhbmRvbSgpICogMiAtIDEpICogKDEgLSBpIC8gbGVuKTtcbiAgICB9XG4gICAgY29uc3Qgbm9pc2UgPSBjdHguY3JlYXRlQnVmZmVyU291cmNlKCk7XG4gICAgbm9pc2UuYnVmZmVyID0gYnVmO1xuICAgIGNvbnN0IGZpbHRlciA9IGN0eC5jcmVhdGVCaXF1YWRGaWx0ZXIoKTtcbiAgICBmaWx0ZXIudHlwZSA9ICdiYW5kcGFzcyc7XG4gICAgZmlsdGVyLlEuc2V0VmFsdWVBdFRpbWUoMi4yLCBub3cpO1xuICAgIGZpbHRlci5mcmVxdWVuY3kuc2V0VmFsdWVBdFRpbWUoMTgwMCArIGludGVuc2l0eSAqIDkwMCwgbm93KTtcbiAgICBmaWx0ZXIuZnJlcXVlbmN5LmV4cG9uZW50aWFsUmFtcFRvVmFsdWVBdFRpbWUoNTIwLCBub3cgKyAwLjIxKTtcbiAgICBjb25zdCBuR2FpbiA9IGN0eC5jcmVhdGVHYWluKCk7XG4gICAgbkdhaW4uZ2Fpbi5zZXRWYWx1ZUF0VGltZSgwLjI4ICogaW50ZW5zaXR5LCBub3cpO1xuICAgIG5HYWluLmdhaW4uZXhwb25lbnRpYWxSYW1wVG9WYWx1ZUF0VGltZSgwLjAwMSwgbm93ICsgMC4yMik7XG4gICAgbm9pc2UuY29ubmVjdChmaWx0ZXIpO1xuICAgIGZpbHRlci5jb25uZWN0KG5HYWluKTtcbiAgICBuR2Fpbi5jb25uZWN0KGJ1cyk7XG4gICAgbm9pc2Uuc3RhcnQobm93KTtcbiAgICBub2lzZS5zdG9wKG5vdyArIDAuMjMpO1xuICB9XG5cbiAgcGxheVN3aW5nKHR5cGU6IFN3aW5nVHlwZSA9ICdub3JtYWwnLCBjaGFyZ2VSYXRpbyA9IDApOiB2b2lkIHtcbiAgICBjb25zdCBiYXNlUmF0ZSA9IHR5cGUgPT09ICd1cHBlcicgPyAxLjI0IDogMS4wO1xuICAgIHRoaXMubWdyLnBsYXlTZngoJ3N3aW5nJywge1xuICAgICAgdm9sdW1lOiAwLjY1ICsgY2hhcmdlUmF0aW8gKiAwLjIyLFxuICAgICAgcmF0ZTogYmFzZVJhdGUgLSBjaGFyZ2VSYXRpbyAqIDAuMTIsXG4gICAgICBqaXR0ZXI6IDAuMDYsXG4gICAgfSk7XG4gIH1cblxuICBwbGF5Q2hhcmdlTWF4KCk6IHZvaWQge1xuICAgIHRoaXMubWdyLnBsYXlTZngoJ3VpX2NsaWNrJywgeyB2b2x1bWU6IDAuNSwgcmF0ZTogMS41NSwgbWluR2FwTXM6IDEyMCB9KTtcbiAgfVxuXG4gIHBsYXlNaXNzKCk6IHZvaWQge1xuICAgIHRoaXMubWdyLnBsYXlTZngoJ21pc3MnLCB7IHZvbHVtZTogMC44NSB9KTtcbiAgfVxuXG4gIHBsYXlJbmtCcnVzaCgpOiB2b2lkIHtcbiAgICB0aGlzLm1nci5wbGF5U2Z4KCdpbmtfYnJ1c2gnLCB7IHZvbHVtZTogMC45IH0pO1xuICB9XG5cbiAgcGxheVJvdW5kU3RhcnQoKTogdm9pZCB7XG4gICAgdGhpcy5tZ3IucGxheVNmeCgncm91bmRfc3RhcnQnLCB7IHZvbHVtZTogMC44NSB9KTtcbiAgfVxuXG4gIHBsYXlWaWN0b3J5KCk6IHZvaWQge1xuICAgIHRoaXMubWdyLnBsYXlTZngoJ3ZpY3RvcnknLCB7IHZvbHVtZTogMC45MiB9KTtcbiAgfVxuXG4gIHBsYXlEZWZlYXQoKTogdm9pZCB7XG4gICAgdGhpcy5tZ3IucGxheVNmeCgnZGVmZWF0JywgeyB2b2x1bWU6IDAuODggfSk7XG4gIH1cblxuICBwbGF5VWlDbGljaygpOiB2b2lkIHtcbiAgICB0aGlzLm1nci5wbGF5U2Z4KCd1aV9jbGljaycsIHsgdm9sdW1lOiAwLjcgfSk7XG4gIH1cblxuICB0b2dnbGVNdXRlKCk6IGJvb2xlYW4ge1xuICAgIHJldHVybiB0aGlzLm1nci50b2dnbGVNdXRlKCk7XG4gIH1cblxuICBpc011dGVkKCk6IGJvb2xlYW4ge1xuICAgIHJldHVybiB0aGlzLm1nci5pc011dGVkKCk7XG4gIH1cblxuICBkaXNwb3NlKCk6IHZvaWQge1xuICAgIHRoaXMubWdyLmRpc3Bvc2UoKTtcbiAgfVxufVxuIiwgImltcG9ydCBQaGFzZXIgZnJvbSAncGhhc2VyJztcbmltcG9ydCB7IEdhbWVBdWRpbyB9IGZyb20gJy4uL2dhbWVBdWRpbyc7XG5cbmV4cG9ydCBjbGFzcyBCb290U2NlbmUgZXh0ZW5kcyBQaGFzZXIuU2NlbmUge1xuICBwcml2YXRlIGF1ZGlvITogR2FtZUF1ZGlvO1xuXG4gIGNvbnN0cnVjdG9yKCkge1xuICAgIHN1cGVyKHsga2V5OiAnQm9vdFNjZW5lJyB9KTtcbiAgfVxuXG4gIGluaXQoZGF0YT86IHsgYXVkaW8/OiBHYW1lQXVkaW8gfSk6IHZvaWQge1xuICAgIGlmIChkYXRhPy5hdWRpbykge1xuICAgICAgdGhpcy5hdWRpbyA9IGRhdGEuYXVkaW87XG4gICAgfSBlbHNlIHtcbiAgICAgIGNvbnN0IHJlZ0F1ZGlvID0gdGhpcy5yZWdpc3RyeS5nZXQoJ2F1ZGlvJykgYXMgR2FtZUF1ZGlvIHwgdW5kZWZpbmVkO1xuICAgICAgaWYgKHJlZ0F1ZGlvKSB7XG4gICAgICAgIHRoaXMuYXVkaW8gPSByZWdBdWRpbztcbiAgICAgIH1cbiAgICB9XG4gIH1cblxuICBwcmVsb2FkKCk6IHZvaWQge1xuICAgIGNvbnN0IHcgPSB0aGlzLnNjYWxlLndpZHRoO1xuICAgIGNvbnN0IGggPSB0aGlzLnNjYWxlLmhlaWdodDtcblxuICAgIGNvbnN0IGJnID0gdGhpcy5hZGQucmVjdGFuZ2xlKHcgLyAyLCBoIC8gMiwgdywgaCwgMHgyYjFhMTQpO1xuICAgIGJnLnNldERlcHRoKDApO1xuXG4gICAgY29uc3QgbG9hZGluZ1RleHQgPSB0aGlzLmFkZFxuICAgICAgLnRleHQodyAvIDIsIGggLyAyIC0gMTgsICdcdTY1QjBcdTY2MjVcdUZGMDFcdTU4QThcdTU4NTdcdTMwOEFcdTdGQkRcdTVCNTBcdTY3N0ZcXG5cdThBQURcdTMwN0ZcdThGQkNcdTMwN0ZcdTRFMkRcdTIwMjYnLCB7XG4gICAgICAgIGZvbnRGYW1pbHk6ICdcIkhpcmFnaW5vIEtha3UgR290aGljIFByb05cIiwgXCJZdSBHb3RoaWNcIiwgXCJJUEFQR290aGljXCIsIHNhbnMtc2VyaWYnLFxuICAgICAgICBmb250U2l6ZTogJzIycHgnLFxuICAgICAgICBjb2xvcjogJyNmZmY0ZTAnLFxuICAgICAgICBhbGlnbjogJ2NlbnRlcicsXG4gICAgICB9KVxuICAgICAgLnNldE9yaWdpbigwLjUpO1xuXG4gICAgY29uc3QgYmFyQmcgPSB0aGlzLmFkZC5yZWN0YW5nbGUodyAvIDIsIGggLyAyICsgMzQsIDI0MCwgMTIsIDB4NGIyZjI0KTtcbiAgICBjb25zdCBiYXJGaWxsID0gdGhpcy5hZGQucmVjdGFuZ2xlKHcgLyAyIC0gMTE4LCBoIC8gMiArIDM0LCA0LCA4LCAweGU4NGQzZCkuc2V0T3JpZ2luKDAsIDAuNSk7XG5cbiAgICB0aGlzLmxvYWQub24oJ3Byb2dyZXNzJywgKHZhbDogbnVtYmVyKSA9PiB7XG4gICAgICBiYXJGaWxsLndpZHRoID0gTWF0aC5tYXgoNCwgMjM2ICogdmFsKTtcbiAgICB9KTtcblxuICAgIHRoaXMubG9hZC5pbWFnZSgnYmdfZmFyX3NreScsICdhc3NldHMvYmFja2dyb3VuZHMvYmdfZmFyX3NreS5wbmcnKTtcbiAgICB0aGlzLmxvYWQuaW1hZ2UoJ2JnX21pZF9zaHJpbmUnLCAnYXNzZXRzL2JhY2tncm91bmRzL2JnX21pZF9zaHJpbmUucG5nJyk7XG4gICAgdGhpcy5sb2FkLmltYWdlKCdiZ19ncm91bmRfY291cnQnLCAnYXNzZXRzL2JhY2tncm91bmRzL2JnX2dyb3VuZF9jb3VydC5wbmcnKTtcbiAgICB0aGlzLmxvYWQuaW1hZ2UoJ2JnX2ZnX3NpbGhvdWV0dGVzJywgJ2Fzc2V0cy9iYWNrZ3JvdW5kcy9iZ19mZ19zaWxob3VldHRlcy5wbmcnKTtcbiAgICB0aGlzLmxvYWQuc3ByaXRlc2hlZXQoJ3BsYXllcl9ha2FuZScsICdhc3NldHMvc3ByaXRlcy9wbGF5ZXJfYWthbmVfc2hlZXRfNHgxLnBuZycsIHtcbiAgICAgIGZyYW1lV2lkdGg6IDUxMixcbiAgICAgIGZyYW1lSGVpZ2h0OiA1MTIsXG4gICAgfSk7XG4gICAgdGhpcy5sb2FkLnNwcml0ZXNoZWV0KCdwbGF5ZXJfYWthbmVfc2Nvb3AnLCAnYXNzZXRzL3Nwcml0ZXMvcGxheWVyX2FrYW5lX3Njb29wXzJ4MS5wbmcnLCB7XG4gICAgICBmcmFtZVdpZHRoOiA1MTIsXG4gICAgICBmcmFtZUhlaWdodDogNTEyLFxuICAgIH0pO1xuICAgIHRoaXMubG9hZC5zcHJpdGVzaGVldCgnY3B1X3N1bWlyZScsICdhc3NldHMvc3ByaXRlcy9jcHVfc3VtaXJlX3NoZWV0XzR4MS5wbmcnLCB7XG4gICAgICBmcmFtZVdpZHRoOiA1MTIsXG4gICAgICBmcmFtZUhlaWdodDogNTEyLFxuICAgIH0pO1xuICAgIHRoaXMubG9hZC5zcHJpdGVzaGVldCgnY3B1X3N1bWlyZV9zY29vcCcsICdhc3NldHMvc3ByaXRlcy9jcHVfc3VtaXJlX3Njb29wXzJ4MS5wbmcnLCB7XG4gICAgICBmcmFtZVdpZHRoOiA1MTIsXG4gICAgICBmcmFtZUhlaWdodDogNTEyLFxuICAgIH0pO1xuICAgIHRoaXMubG9hZC5pbWFnZSgncGxheWVyX3BvcnRyYWl0JywgJ2Fzc2V0cy9zcHJpdGVzL3BsYXllcl9wb3J0cmFpdC5wbmcnKTtcbiAgICB0aGlzLmxvYWQuaW1hZ2UoJ2NwdV9wb3J0cmFpdCcsICdhc3NldHMvc3ByaXRlcy9jcHVfcG9ydHJhaXQucG5nJyk7XG4gICAgdGhpcy5sb2FkLmltYWdlKCdoYW5lJywgJ2Fzc2V0cy9zcHJpdGVzL2hhbmUucG5nJyk7XG4gICAgdGhpcy5sb2FkLmltYWdlKCdpbmtfYnJ1c2gnLCAnYXNzZXRzL3Nwcml0ZXMvaW5rX2JydXNoLnBuZycpO1xuXG4gICAgdGhpcy5sb2FkLm9uY2UoJ2NvbXBsZXRlJywgKCkgPT4ge1xuICAgICAgbG9hZGluZ1RleHQuZGVzdHJveSgpO1xuICAgICAgYmFyQmcuZGVzdHJveSgpO1xuICAgICAgYmFyRmlsbC5kZXN0cm95KCk7XG4gICAgfSk7XG4gIH1cblxuICBjcmVhdGUoKTogdm9pZCB7XG4gICAgdGhpcy5lbnN1cmVVdGlsaXR5VGV4dHVyZXMoKTtcbiAgICBpZiAodGhpcy5hdWRpbykge1xuICAgICAgdm9pZCB0aGlzLmF1ZGlvLnByZWxvYWQoKTtcbiAgICB9XG4gICAgdGhpcy5zY2VuZS5zdGFydCgnSGFuZXRzdWtpU2NlbmUnLCB7IGF1ZGlvOiB0aGlzLmF1ZGlvIH0pO1xuICB9XG5cbiAgLyoqXG4gICAqIFByZS1iYWtlIGFsbCBwYXJ0aWNsZSwgc2hhZG93LCByaW5nLCB0cmFpbCwgYW5kIHN3aW5nLWFyYyB0ZXh0dXJlcyBpbnRvIEdQVSBtZW1vcnkgb25jZVxuICAgKiBzbyBnYW1lcGxheSByZW5kZXJzIHZpYSBwdXJlIGJhdGNoZWQgV2ViR0wgc3ByaXRlcyB3aXRoIHplcm8gcGVyLWZyYW1lIEdyYXBoaWNzIHRlc3NlbGxhdGlvbi5cbiAgICovXG4gIHByaXZhdGUgZW5zdXJlVXRpbGl0eVRleHR1cmVzKCk6IHZvaWQge1xuICAgIGlmICghdGhpcy50ZXh0dXJlcy5leGlzdHMoJ3BldGFsX3RleCcpKSB7XG4gICAgICBjb25zdCBnID0gdGhpcy5hZGQuZ3JhcGhpY3MoKTtcbiAgICAgIGcuZmlsbFN0eWxlKDB4ZmZjMmQ0LCAxKTtcbiAgICAgIGcuZmlsbEVsbGlwc2UoMTYsIDE2LCAyMCwgMTIpO1xuICAgICAgZy5maWxsU3R5bGUoMHhmZmU2ZWUsIDAuODUpO1xuICAgICAgZy5maWxsRWxsaXBzZSgxMywgMTQsIDEwLCA2KTtcbiAgICAgIGcuZ2VuZXJhdGVUZXh0dXJlKCdwZXRhbF90ZXgnLCAzMiwgMzIpO1xuICAgICAgZy5kZXN0cm95KCk7XG4gICAgfVxuICAgIGlmICghdGhpcy50ZXh0dXJlcy5leGlzdHMoJ2lua19kcm9wX3RleCcpKSB7XG4gICAgICBjb25zdCBnID0gdGhpcy5hZGQuZ3JhcGhpY3MoKTtcbiAgICAgIGcuZmlsbFN0eWxlKDB4MTYxMjE0LCAxKTtcbiAgICAgIGcuZmlsbENpcmNsZSgxNiwgMTYsIDExKTtcbiAgICAgIGcuZmlsbFN0eWxlKDB4MmUyNDI4LCAwLjcpO1xuICAgICAgZy5maWxsQ2lyY2xlKDEzLCAxMywgNCk7XG4gICAgICBnLmdlbmVyYXRlVGV4dHVyZSgnaW5rX2Ryb3BfdGV4JywgMzIsIDMyKTtcbiAgICAgIGcuZGVzdHJveSgpO1xuICAgIH1cbiAgICBpZiAoIXRoaXMudGV4dHVyZXMuZXhpc3RzKCdzcGFya190ZXgnKSkge1xuICAgICAgY29uc3QgZyA9IHRoaXMuYWRkLmdyYXBoaWNzKCk7XG4gICAgICBnLmZpbGxTdHlsZSgweGZmZTE3ZCwgMC40NSk7XG4gICAgICBnLmZpbGxDaXJjbGUoMTYsIDE2LCAxMyk7XG4gICAgICBnLmZpbGxTdHlsZSgweGZmZTE3ZCwgMSk7XG4gICAgICBnLmZpbGxDaXJjbGUoMTYsIDE2LCA4KTtcbiAgICAgIGcuZmlsbFN0eWxlKDB4ZmZmZmZmLCAwLjk1KTtcbiAgICAgIGcuZmlsbENpcmNsZSgxNiwgMTYsIDQpO1xuICAgICAgZy5nZW5lcmF0ZVRleHR1cmUoJ3NwYXJrX3RleCcsIDMyLCAzMik7XG4gICAgICBnLmRlc3Ryb3koKTtcbiAgICB9XG4gICAgaWYgKCF0aGlzLnRleHR1cmVzLmV4aXN0cygnc2hhZG93X3RleCcpKSB7XG4gICAgICBjb25zdCBnID0gdGhpcy5hZGQuZ3JhcGhpY3MoKTtcbiAgICAgIGcuZmlsbFN0eWxlKDB4MmIxYTEyLCAwLjM1KTtcbiAgICAgIGcuZmlsbEVsbGlwc2UoNjQsIDE2LCAxMjAsIDI2KTtcbiAgICAgIGcuZmlsbFN0eWxlKDB4MWQxMTBjLCAwLjQ1KTtcbiAgICAgIGcuZmlsbEVsbGlwc2UoNjQsIDE2LCA4NCwgMTYpO1xuICAgICAgZy5nZW5lcmF0ZVRleHR1cmUoJ3NoYWRvd190ZXgnLCAxMjgsIDMyKTtcbiAgICAgIGcuZGVzdHJveSgpO1xuICAgIH1cbiAgICBpZiAoIXRoaXMudGV4dHVyZXMuZXhpc3RzKCd0aW1pbmdfcmluZ190ZXgnKSkge1xuICAgICAgY29uc3QgZyA9IHRoaXMuYWRkLmdyYXBoaWNzKCk7XG4gICAgICBnLmxpbmVTdHlsZSg2LCAweGZmZmZmZiwgMSk7XG4gICAgICBnLnN0cm9rZUNpcmNsZSg2NCwgNjQsIDUyKTtcbiAgICAgIGcubGluZVN0eWxlKDIsIDB4ZmZmZmZmLCAwLjUpO1xuICAgICAgZy5zdHJva2VDaXJjbGUoNjQsIDY0LCA0NCk7XG4gICAgICBnLmdlbmVyYXRlVGV4dHVyZSgndGltaW5nX3JpbmdfdGV4JywgMTI4LCAxMjgpO1xuICAgICAgZy5kZXN0cm95KCk7XG4gICAgfVxuICAgIGlmICghdGhpcy50ZXh0dXJlcy5leGlzdHMoJ3RyYWlsX2RvdF90ZXgnKSkge1xuICAgICAgY29uc3QgZyA9IHRoaXMuYWRkLmdyYXBoaWNzKCk7XG4gICAgICBnLmZpbGxTdHlsZSgweGZmZmZmZiwgMC4zNSk7XG4gICAgICBnLmZpbGxDaXJjbGUoMTYsIDE2LCAxNCk7XG4gICAgICBnLmZpbGxTdHlsZSgweGZmZmZmZiwgMC45KTtcbiAgICAgIGcuZmlsbENpcmNsZSgxNiwgMTYsIDgpO1xuICAgICAgZy5nZW5lcmF0ZVRleHR1cmUoJ3RyYWlsX2RvdF90ZXgnLCAzMiwgMzIpO1xuICAgICAgZy5kZXN0cm95KCk7XG4gICAgfVxuICAgIGlmICghdGhpcy50ZXh0dXJlcy5leGlzdHMoJ3dpbmRfc3RyZWFrX3RleCcpKSB7XG4gICAgICAvLyBUYXBlcmVkIGFlcm9keW5hbWljIHdpbmQtY3V0IC8gc3BlZWQtbGluZSBzdHJlYWsgKG9yaWVudGVkIGhvcml6b250YWxseSlcbiAgICAgIGNvbnN0IGcgPSB0aGlzLmFkZC5ncmFwaGljcygpO1xuICAgICAgZy5maWxsU3R5bGUoMHhmZmZmZmYsIDAuMzIpO1xuICAgICAgZy5maWxsRWxsaXBzZSg2NCwgMTIsIDEyMiwgMTQpO1xuICAgICAgZy5maWxsU3R5bGUoMHhmZmZmZmYsIDAuODUpO1xuICAgICAgZy5maWxsRWxsaXBzZSg3NiwgMTIsIDg2LCA2KTtcbiAgICAgIGcuZmlsbFN0eWxlKDB4ZmZmZmZmLCAxKTtcbiAgICAgIGcuZmlsbEVsbGlwc2UoOTQsIDEyLCA0MiwgMyk7XG4gICAgICBnLmdlbmVyYXRlVGV4dHVyZSgnd2luZF9zdHJlYWtfdGV4JywgMTI4LCAyNCk7XG4gICAgICBnLmRlc3Ryb3koKTtcbiAgICB9XG4gICAgaWYgKCF0aGlzLnRleHR1cmVzLmV4aXN0cygnaW1wYWN0X3JpbmdfdGV4JykpIHtcbiAgICAgIC8vIEJvbGQgZXhwYW5kaW5nIHNob2Nrd2F2ZSByaW5nIGZvciBjaGFyZ2VkIHNob3RzXG4gICAgICBjb25zdCBnID0gdGhpcy5hZGQuZ3JhcGhpY3MoKTtcbiAgICAgIGcubGluZVN0eWxlKDEyLCAweGZmZmZmZiwgMC4zNSk7XG4gICAgICBnLnN0cm9rZUNpcmNsZSg2NCwgNjQsIDUwKTtcbiAgICAgIGcubGluZVN0eWxlKDYsIDB4ZmZmZmZmLCAwLjk1KTtcbiAgICAgIGcuc3Ryb2tlQ2lyY2xlKDY0LCA2NCwgNTApO1xuICAgICAgZy5nZW5lcmF0ZVRleHR1cmUoJ2ltcGFjdF9yaW5nX3RleCcsIDEyOCwgMTI4KTtcbiAgICAgIGcuZGVzdHJveSgpO1xuICAgIH1cbiAgICBpZiAoIXRoaXMudGV4dHVyZXMuZXhpc3RzKCdzd2luZ19hcmNfc2lkZV90ZXgnKSkge1xuICAgICAgLy8gSG9yaXpvbnRhbC9mb3J3YXJkIHN3aW5nIGFyYyBmYWNpbmcgcmlnaHQgKGNhbiBiZSBmbGlwWCBmb3IgQ1BVKVxuICAgICAgY29uc3QgZyA9IHRoaXMuYWRkLmdyYXBoaWNzKCk7XG4gICAgICBnLmxpbmVTdHlsZSgxNCwgMHhmZmZmZmYsIDAuMzUpO1xuICAgICAgZy5iZWdpblBhdGgoKTtcbiAgICAgIGcuYXJjKDQ4LCA4MCwgNjIsIC1NYXRoLlBJICogMC41MiwgTWF0aC5QSSAqIDAuMjgsIGZhbHNlKTtcbiAgICAgIGcuc3Ryb2tlUGF0aCgpO1xuICAgICAgZy5saW5lU3R5bGUoNywgMHhmZmZmZmYsIDAuOTUpO1xuICAgICAgZy5iZWdpblBhdGgoKTtcbiAgICAgIGcuYXJjKDQ4LCA4MCwgNjIsIC1NYXRoLlBJICogMC41MiwgTWF0aC5QSSAqIDAuMjgsIGZhbHNlKTtcbiAgICAgIGcuc3Ryb2tlUGF0aCgpO1xuICAgICAgZy5nZW5lcmF0ZVRleHR1cmUoJ3N3aW5nX2FyY19zaWRlX3RleCcsIDEyOCwgMTYwKTtcbiAgICAgIGcuZGVzdHJveSgpO1xuICAgIH1cbiAgICBpZiAoIXRoaXMudGV4dHVyZXMuZXhpc3RzKCdzd2luZ19hcmNfdXBwZXJfdGV4JykpIHtcbiAgICAgIC8vIEV4cHJlc3NpdmUgdW5kZXJoYW5kIHNjb29wL3VwcGVyY3V0IGNyZXNjZW50IHN3ZWVwaW5nIGZyb20gbG93LWJvdHRvbSB0byBoaWdoLXVwd2FyZCAoMjU2eDI1NiBQT1QpXG4gICAgICBjb25zdCBnID0gdGhpcy5hZGQuZ3JhcGhpY3MoKTtcbiAgICAgIGNvbnN0IGN4ID0gODY7XG4gICAgICBjb25zdCBjeSA9IDEzNjtcbiAgICAgIGNvbnN0IHJPdXRlciA9IDExMjtcbiAgICAgIGNvbnN0IHJJbm5lciA9IDg4O1xuICAgICAgY29uc3Qgc3RhcnRBID0gTWF0aC5QSSAqIDAuNjQ7IC8vIGxvdyBiZWxvdy9iZWhpbmRcbiAgICAgIGNvbnN0IGVuZEEgPSAtTWF0aC5QSSAqIDAuNDI7IC8vIGhpZ2ggdXB3YXJkLWZvcndhcmRcbiAgICAgIGNvbnN0IHN0ZXBzID0gMjg7XG5cbiAgICAgIC8vIFNvZnQgb3V0ZXIgZ2xvdyBzd2VlcCAodGFwZXJlZCB0aGlja25lc3MgcGVha2luZyBpbiB0aGUgdXB3YXJkIHN3ZWVwKVxuICAgICAgZm9yIChsZXQgaSA9IDA7IGkgPCBzdGVwczsgaSsrKSB7XG4gICAgICAgIGNvbnN0IHQwID0gaSAvIHN0ZXBzO1xuICAgICAgICBjb25zdCB0MSA9IChpICsgMSkgLyBzdGVwcztcbiAgICAgICAgY29uc3QgYTAgPSBQaGFzZXIuTWF0aC5MaW5lYXIoc3RhcnRBLCBlbmRBLCB0MCk7XG4gICAgICAgIGNvbnN0IGExID0gUGhhc2VyLk1hdGguTGluZWFyKHN0YXJ0QSwgZW5kQSwgdDEpO1xuICAgICAgICBjb25zdCB0TWlkID0gKHQwICsgdDEpICogMC41O1xuICAgICAgICAvLyBUYXBlcjogdGhpbiBhdCBib3R0b20gc3RhcnQsIGJvbGRlc3QgYWxvbmcgdGhlIHVwd2FyZCBsaWZ0LCBjcmlzcCB0YXBlcmVkIHRpcCBhdCB0b3BcbiAgICAgICAgY29uc3QgZW52ID0gTWF0aC5zaW4oTWF0aC5wb3codE1pZCwgMC43OCkgKiBNYXRoLlBJKTtcbiAgICAgICAgY29uc3QgeDAgPSBjeCArIE1hdGguY29zKGEwKSAqIHJPdXRlcjtcbiAgICAgICAgY29uc3QgeTAgPSBjeSArIE1hdGguc2luKGEwKSAqIHJPdXRlcjtcbiAgICAgICAgY29uc3QgeDEgPSBjeCArIE1hdGguY29zKGExKSAqIHJPdXRlcjtcbiAgICAgICAgY29uc3QgeTEgPSBjeSArIE1hdGguc2luKGExKSAqIHJPdXRlcjtcblxuICAgICAgICBnLmxpbmVTdHlsZShNYXRoLm1heCgyLCAzNCAqIGVudiksIDB4ZmZmZmZmLCAwLjI0ICogZW52KTtcbiAgICAgICAgZy5saW5lQmV0d2Vlbih4MCwgeTAsIHgxLCB5MSk7XG4gICAgICAgIGcubGluZVN0eWxlKE1hdGgubWF4KDEuNSwgMTggKiBlbnYpLCAweGZmZmZmZiwgMC41OCAqIGVudik7XG4gICAgICAgIGcubGluZUJldHdlZW4oeDAsIHkwLCB4MSwgeTEpO1xuICAgICAgICBnLmxpbmVTdHlsZShNYXRoLm1heCgxLCA4ICogZW52KSwgMHhmZmZmZmYsIDAuOTYgKiBNYXRoLm1pbigxLCBlbnYgKiAxLjI1KSk7XG4gICAgICAgIGcubGluZUJldHdlZW4oeDAsIHkwLCB4MSwgeTEpO1xuICAgICAgfVxuXG4gICAgICAvLyBTZWNvbmRhcnkgaW5uZXIgd2luZC1yaWJib24gY3VydmUgZm9yIHVubWlzdGFrYWJsZSB1cHdhcmQgc2Nvb3AgbW90aW9uXG4gICAgICBmb3IgKGxldCBpID0gNDsgaSA8IHN0ZXBzIC0gMTsgaSsrKSB7XG4gICAgICAgIGNvbnN0IHQwID0gaSAvIHN0ZXBzO1xuICAgICAgICBjb25zdCB0MSA9IChpICsgMSkgLyBzdGVwcztcbiAgICAgICAgY29uc3QgYTAgPSBQaGFzZXIuTWF0aC5MaW5lYXIoc3RhcnRBIC0gMC4wOCwgZW5kQSArIDAuMDYsIHQwKTtcbiAgICAgICAgY29uc3QgYTEgPSBQaGFzZXIuTWF0aC5MaW5lYXIoc3RhcnRBIC0gMC4wOCwgZW5kQSArIDAuMDYsIHQxKTtcbiAgICAgICAgY29uc3QgdE1pZCA9ICh0MCArIHQxKSAqIDAuNTtcbiAgICAgICAgY29uc3QgZW52ID0gTWF0aC5zaW4odE1pZCAqIE1hdGguUEkpO1xuICAgICAgICBjb25zdCB4MCA9IGN4ICsgTWF0aC5jb3MoYTApICogcklubmVyO1xuICAgICAgICBjb25zdCB5MCA9IGN5ICsgTWF0aC5zaW4oYTApICogcklubmVyO1xuICAgICAgICBjb25zdCB4MSA9IGN4ICsgTWF0aC5jb3MoYTEpICogcklubmVyO1xuICAgICAgICBjb25zdCB5MSA9IGN5ICsgTWF0aC5zaW4oYTEpICogcklubmVyO1xuXG4gICAgICAgIGcubGluZVN0eWxlKE1hdGgubWF4KDEsIDUuNSAqIGVudiksIDB4ZmZmZmZmLCAwLjY1ICogZW52KTtcbiAgICAgICAgZy5saW5lQmV0d2Vlbih4MCwgeTAsIHgxLCB5MSk7XG4gICAgICB9XG5cbiAgICAgIC8vIENyaXNwIHVwd2FyZCBzcGFya2xlIHN0cmVha3MgbmVhciB0aGUgaGlnaCB0aXBcbiAgICAgIGNvbnN0IHRpcFggPSBjeCArIE1hdGguY29zKGVuZEEpICogck91dGVyO1xuICAgICAgY29uc3QgdGlwWSA9IGN5ICsgTWF0aC5zaW4oZW5kQSkgKiByT3V0ZXI7XG4gICAgICBnLmZpbGxTdHlsZSgweGZmZmZmZiwgMC45NSk7XG4gICAgICBnLmZpbGxDaXJjbGUodGlwWCArIDYsIHRpcFkgLSA4LCA1KTtcbiAgICAgIGcuZmlsbFN0eWxlKDB4ZmZmZmZmLCAwLjcyKTtcbiAgICAgIGcuZmlsbENpcmNsZSh0aXBYIC0gMTQsIHRpcFkgLSAxNCwgMy4yKTtcbiAgICAgIGcuZmlsbENpcmNsZSh0aXBYICsgMTgsIHRpcFkgKyA2LCAyLjgpO1xuXG4gICAgICBnLmdlbmVyYXRlVGV4dHVyZSgnc3dpbmdfYXJjX3VwcGVyX3RleCcsIDI1NiwgMjU2KTtcbiAgICAgIGcuZGVzdHJveSgpO1xuICAgIH1cbiAgfVxufVxuIiwgImltcG9ydCBQaGFzZXIgZnJvbSAncGhhc2VyJztcbmltcG9ydCB7IEdhbWVBdWRpbyB9IGZyb20gJy4uL2dhbWVBdWRpbyc7XG5pbXBvcnQgeyBNdWx0aUlucHV0TWFuYWdlciB9IGZyb20gJy4uL2lucHV0TWFuYWdlcic7XG5pbXBvcnQgeyBkcmF3QWxsU2NyaWJibGVzLCBkcmF3U2NyaWJibGUgfSBmcm9tICcuLi9pbmtSZW5kZXJlcic7XG5pbXBvcnQge1xuICBESUZGSUNVTFRZX0NPTkZJR1MsXG4gIERJRkZJQ1VMVFlfT1JERVIsXG4gIERpZmZpY3VsdHksXG4gIEdhbWVTY3JlZW4sXG4gIEdhbWVTdGF0ZVNuYXBzaG90LFxuICBIaXRRdWFsaXR5LFxuICBTQ1JJQkJMRV9DQVRBTE9HLFxuICBTY3JpYmJsZUluZm8sXG4gIFNjcmliYmxlVHlwZSxcbiAgU2lkZSxcbiAgU3dpbmdUeXBlLFxufSBmcm9tICcuLi90eXBlcyc7XG5cbmNvbnN0IFdPUkxEX1cgPSAyMjQwO1xuY29uc3QgV09STERfSCA9IDcyMDtcbmNvbnN0IEdST1VORF9ZID0gNjE2O1xuY29uc3QgQ0VOVEVSX1ggPSAxMTIwO1xuXG5jb25zdCBQTEFZRVJfTUlOX1ggPSAxODA7XG5jb25zdCBQTEFZRVJfTUFYX1ggPSAxMDIwO1xuY29uc3QgQ1BVX01JTl9YID0gMTIyMDtcbmNvbnN0IENQVV9NQVhfWCA9IDIwNjA7XG5jb25zdCBQTEFZRVJfSE9NRV9YID0gNjQwO1xuY29uc3QgQ1BVX0hPTUVfWCA9IDE2MDA7XG5cbmNvbnN0IFBBUkFMTEFYX0ZBUiA9IDAuMTg7XG5jb25zdCBQQVJBTExBWF9NSUQgPSAwLjUyO1xuY29uc3QgUEFSQUxMQVhfRkcgPSAxLjMyO1xuXG5jb25zdCBNQVhfUk9VTkRTID0gNTtcbmNvbnN0IEhBTkVfR1JBVklUWSA9IDU0MDtcbmNvbnN0IEhBTkVfQUlSX0RSQUdfWCA9IDAuMjI7XG5cbmNvbnN0IE1BWF9DSEFSR0VfVElNRSA9IDAuNzI7XG5jb25zdCBRVUlDS19UQVBfVEhSRVNIT0xEID0gMC4xNDtcblxuY29uc3QgVFJBSUxfUE9PTF9TSVpFID0gMjI7XG5jb25zdCBHSE9TVF9QT09MX1NJWkUgPSA0O1xuY29uc3QgV0lORF9QT09MX1NJWkUgPSAxNjtcbmNvbnN0IEJVUlNUX1BPT0xfU0laRSA9IDU2O1xuY29uc3QgQ0FMTE9VVF9QT09MX1NJWkUgPSA2O1xuXG5jb25zdCBGT05UX0RJU1BMQVkgPVxuICAnXCJIaXJhZ2lubyBNaW5jaG8gUHJvTlwiLCBcIll1IE1pbmNob1wiLCBcIkhpcmFnaW5vIEtha3UgR290aGljIFByb05cIiwgXCJZdSBHb3RoaWNcIiwgXCJJUEFQR290aGljXCIsIFwiV2VuUXVhbllpIFplbiBIZWlcIiwgc2VyaWYnO1xuY29uc3QgRk9OVF9VSSA9XG4gICdcIkhpcmFnaW5vIEtha3UgR290aGljIFByb05cIiwgXCJZdSBHb3RoaWNcIiwgXCJJUEFQR290aGljXCIsIFwiV2VuUXVhbllpIFplbiBIZWlcIiwgc2Fucy1zZXJpZic7XG5cbmludGVyZmFjZSBQZXRhbCB7XG4gIHNwcml0ZTogUGhhc2VyLkdhbWVPYmplY3RzLkltYWdlO1xuICB2eDogbnVtYmVyO1xuICB2eTogbnVtYmVyO1xuICByb3RTcGVlZDogbnVtYmVyO1xuICBzd2F5UGhhc2U6IG51bWJlcjtcbn1cblxuaW50ZXJmYWNlIEZsb2F0aW5nQ2FsbG91dCB7XG4gIHRleHQ6IFBoYXNlci5HYW1lT2JqZWN0cy5UZXh0O1xuICBhY3RpdmU6IGJvb2xlYW47XG4gIHZ5OiBudW1iZXI7XG4gIGxpZmU6IG51bWJlcjtcbiAgbWF4TGlmZTogbnVtYmVyO1xufVxuXG5pbnRlcmZhY2UgQnVyc3RQYXJ0aWNsZSB7XG4gIHNwcml0ZTogUGhhc2VyLkdhbWVPYmplY3RzLkltYWdlO1xuICBhY3RpdmU6IGJvb2xlYW47XG4gIHZ4OiBudW1iZXI7XG4gIHZ5OiBudW1iZXI7XG4gIGdyYXZpdHk6IG51bWJlcjtcbiAgbGlmZTogbnVtYmVyO1xuICBtYXhMaWZlOiBudW1iZXI7XG4gIHN0YXJ0U2NhbGU6IG51bWJlcjtcbn1cblxuaW50ZXJmYWNlIFdpbmRTdHJlYWsge1xuICBzcHJpdGU6IFBoYXNlci5HYW1lT2JqZWN0cy5JbWFnZTtcbiAgYWN0aXZlOiBib29sZWFuO1xuICB2eDogbnVtYmVyO1xuICB2eTogbnVtYmVyO1xuICBsaWZlOiBudW1iZXI7XG4gIG1heExpZmU6IG51bWJlcjtcbiAgc3RhcnRTY2FsZVg6IG51bWJlcjtcbiAgc3RhcnRTY2FsZVk6IG51bWJlcjtcbn1cblxuaW50ZXJmYWNlIEZhY2VBbmNob3Ige1xuICB4OiBudW1iZXI7IC8vIHNvdXJjZS1mcmFtZSBwaXhlbCBYICgwLi41MTIpIG9mIGZhY2UgY2VudGVyXG4gIHk6IG51bWJlcjsgLy8gc291cmNlLWZyYW1lIHBpeGVsIFkgKDAuLjUxMikgb2YgZmFjZSBjZW50ZXJcbiAgcng6IG51bWJlcjsgLy8gaG9yaXpvbnRhbCBmYWNlIHJhZGl1cyBpbiBzb3VyY2UgcGl4ZWxzIChmb3Jlc2hvcnRlbmVkIGZvciAzLzQgdmlldylcbiAgcnk6IG51bWJlcjsgLy8gdmVydGljYWwgZmFjZSByYWRpdXMgaW4gc291cmNlIHBpeGVsc1xufVxuXG5jb25zdCBDSEFSX0ZSQU1FX1NJWkUgPSA1MTI7XG5jb25zdCBDSEFSX0lOS19CQVNFX1JBRElVUyA9IDI4O1xuXG4vLyBNZWFzdXJlZCBwZXItZnJhbWUgZmFjZSBjZW50ZXJzICYgcmFkaWkgb24gcGxheWVyX2FrYW5lX3NoZWV0XzR4MS5wbmcgKGZyYW1lcyAwLi4zKVxuY29uc3QgQUtBTkVfRkFDRV9BTkNIT1JTOiByZWFkb25seSBGYWNlQW5jaG9yW10gPSBbXG4gIHsgeDogMjY2LCB5OiAyNTMsIHJ4OiAyMCwgcnk6IDMwIH0sIC8vIDA6IGlkbGVcbiAgeyB4OiAyODYsIHk6IDI1OCwgcng6IDIwLCByeTogMzAgfSwgLy8gMTogcnVuXG4gIHsgeDogMjUzLCB5OiAyNTUsIHJ4OiAyNCwgcnk6IDMxIH0sIC8vIDI6IHN3aW5nXG4gIHsgeDogMjU3LCB5OiAyNTAsIHJ4OiAyNCwgcnk6IDMxIH0sIC8vIDM6IGZsaW5jaFxuXTtcblxuLy8gTWVhc3VyZWQgcGVyLWZyYW1lIGZhY2UgY2VudGVycyAmIHJhZGlpIG9uIGNwdV9zdW1pcmVfc2hlZXRfNHgxLnBuZyAoZnJhbWVzIDAuLjMpXG5jb25zdCBTVU1JUkVfRkFDRV9BTkNIT1JTOiByZWFkb25seSBGYWNlQW5jaG9yW10gPSBbXG4gIHsgeDogMjU2LCB5OiAyNDQsIHJ4OiAyMiwgcnk6IDI5IH0sIC8vIDA6IGlkbGVcbiAgeyB4OiAyMzIsIHk6IDI0OCwgcng6IDIyLCByeTogMjkgfSwgLy8gMTogcnVuXG4gIHsgeDogMjY3LCB5OiAyNDAsIHJ4OiAyNCwgcnk6IDMwIH0sIC8vIDI6IHN3aW5nXG4gIHsgeDogMjY4LCB5OiAyMzgsIHJ4OiAyNCwgcnk6IDMwIH0sIC8vIDM6IGZsaW5jaFxuXTtcblxuLy8gTWVhc3VyZWQgcGVyLWZyYW1lIGZhY2UgY2VudGVycyAmIHJhZGlpIG9uIHBsYXllcl9ha2FuZV9zY29vcF8yeDEucG5nIChmcmFtZXMgMDogcHJlcCwgMTogZm9sbG93KVxuY29uc3QgQUtBTkVfU0NPT1BfRkFDRV9BTkNIT1JTOiByZWFkb25seSBGYWNlQW5jaG9yW10gPSBbXG4gIHsgeDogMzA1LCB5OiAyNjMsIHJ4OiAxOSwgcnk6IDMwIH0sIC8vIDA6IHNjb29wIHByZXAgKGxvdyBjcm91Y2gpXG4gIHsgeDogMjk5LCB5OiAyMzUsIHJ4OiAxOSwgcnk6IDMwIH0sIC8vIDE6IHNjb29wIGZvbGxvdy10aHJvdWdoICh1cHdhcmQgbGlmdClcbl07XG5cbi8vIE1lYXN1cmVkIHBlci1mcmFtZSBmYWNlIGNlbnRlcnMgJiByYWRpaSBvbiBjcHVfc3VtaXJlX3Njb29wXzJ4MS5wbmcgKGZyYW1lcyAwOiBwcmVwLCAxOiBmb2xsb3cpXG5jb25zdCBTVU1JUkVfU0NPT1BfRkFDRV9BTkNIT1JTOiByZWFkb25seSBGYWNlQW5jaG9yW10gPSBbXG4gIHsgeDogMjIwLCB5OiAyNTksIHJ4OiAxOCwgcnk6IDI5IH0sIC8vIDA6IHNjb29wIHByZXAgKGxvdyBjcm91Y2gpXG4gIHsgeDogMjMxLCB5OiAyMjYsIHJ4OiAyMCwgcnk6IDMwIH0sIC8vIDE6IHNjb29wIGZvbGxvdy10aHJvdWdoICh1cHdhcmQgbGlmdClcbl07XG5cbmV4cG9ydCBjbGFzcyBIYW5ldHN1a2lTY2VuZSBleHRlbmRzIFBoYXNlci5TY2VuZSB7XG4gIHByaXZhdGUgYXVkaW8hOiBHYW1lQXVkaW87XG4gIHByaXZhdGUgaW5wdXRNZ3IhOiBNdWx0aUlucHV0TWFuYWdlcjtcblxuICAvLyBTaW5nbGUtY2FtZXJhIEdQVSBhcmNoaXRlY3R1cmU6IHdvcmxkUm9vdCBpcyBzY2FsZWQvcG9zaXRpb25lZCBpbnNpZGUgY2FtZXJhcy5tYWluLFxuICAvLyB1aVJvb3QgcmVuZGVycyAxOjEgb24gdGhlIHNhbWUgY2FtZXJhIHdpdGggemVybyBkdWFsLWNhbWVyYSBvdmVyaGVhZC5cbiAgcHJpdmF0ZSB3b3JsZFJvb3QhOiBQaGFzZXIuR2FtZU9iamVjdHMuQ29udGFpbmVyO1xuICBwcml2YXRlIHVpUm9vdCE6IFBoYXNlci5HYW1lT2JqZWN0cy5Db250YWluZXI7XG4gIHByaXZhdGUgd29ybGRab29tID0gMTtcbiAgcHJpdmF0ZSB3b3JsZE9mZnNldFggPSAwO1xuICBwcml2YXRlIHdvcmxkT2Zmc2V0WSA9IDA7XG5cbiAgLy8gRHluYW1pYyBjYW1lcmEgcGFuICYgcGFyYWxsYXggbGF5ZXJzICh6ZXJvIGV4dHJhIGNhbWVyYXMgXHUyMDE0IHB1cmUgQ29udGFpbmVyIFggdHJhbnNmb3JtcylcbiAgcHJpdmF0ZSBjYW1YID0gQ0VOVEVSX1g7XG4gIHByaXZhdGUgY2FtTWluWCA9IENFTlRFUl9YO1xuICBwcml2YXRlIGNhbU1heFggPSBDRU5URVJfWDtcbiAgcHJpdmF0ZSBmYXJMYXllciE6IFBoYXNlci5HYW1lT2JqZWN0cy5Db250YWluZXI7XG4gIHByaXZhdGUgZmFyU2t5SW1hZ2UhOiBQaGFzZXIuR2FtZU9iamVjdHMuSW1hZ2U7XG4gIHByaXZhdGUgbWlkTGF5ZXIhOiBQaGFzZXIuR2FtZU9iamVjdHMuQ29udGFpbmVyO1xuICBwcml2YXRlIG1pZFNocmluZUltYWdlczogUGhhc2VyLkdhbWVPYmplY3RzLkltYWdlW10gPSBbXTtcbiAgcHJpdmF0ZSBncm91bmRJbWFnZXM6IFBoYXNlci5HYW1lT2JqZWN0cy5JbWFnZVtdID0gW107XG4gIHByaXZhdGUgZmdMYXllciE6IFBoYXNlci5HYW1lT2JqZWN0cy5Db250YWluZXI7XG4gIHByaXZhdGUgZmdTaWxob3VldHRlSW1hZ2VzOiBQaGFzZXIuR2FtZU9iamVjdHMuSW1hZ2VbXSA9IFtdO1xuXG4gIC8vIFdvcmxkIGVudGl0aWVzIChwdXJlIEdQVSBzcHJpdGVzIFx1MjAxNCB6ZXJvIHBlci1mcmFtZSBHcmFwaGljcyB0ZXNzZWxsYXRpb24pXG4gIHByaXZhdGUgY291cnRNYXJraW5ncyE6IFBoYXNlci5HYW1lT2JqZWN0cy5HcmFwaGljcztcbiAgcHJpdmF0ZSBwbGF5ZXJTcHJpdGUhOiBQaGFzZXIuR2FtZU9iamVjdHMuU3ByaXRlO1xuICBwcml2YXRlIGNwdVNwcml0ZSE6IFBoYXNlci5HYW1lT2JqZWN0cy5TcHJpdGU7XG4gIHByaXZhdGUgcGxheWVyRmFjZUlua0dmeCE6IFBoYXNlci5HYW1lT2JqZWN0cy5HcmFwaGljcztcbiAgcHJpdmF0ZSBjcHVGYWNlSW5rR2Z4ITogUGhhc2VyLkdhbWVPYmplY3RzLkdyYXBoaWNzO1xuICBwcml2YXRlIHBsYXllclNoYWRvdyE6IFBoYXNlci5HYW1lT2JqZWN0cy5JbWFnZTtcbiAgcHJpdmF0ZSBjcHVTaGFkb3chOiBQaGFzZXIuR2FtZU9iamVjdHMuSW1hZ2U7XG4gIHByaXZhdGUgaGFuZVNwcml0ZSE6IFBoYXNlci5HYW1lT2JqZWN0cy5JbWFnZTtcbiAgcHJpdmF0ZSBoYW5lU2hhZG93ITogUGhhc2VyLkdhbWVPYmplY3RzLkltYWdlO1xuICBwcml2YXRlIHRpbWluZ1JpbmdTcHJpdGUhOiBQaGFzZXIuR2FtZU9iamVjdHMuSW1hZ2U7XG4gIHByaXZhdGUgaW1wYWN0UmluZ1Nwcml0ZSE6IFBoYXNlci5HYW1lT2JqZWN0cy5JbWFnZTtcbiAgcHJpdmF0ZSBpbXBhY3RSaW5nVGltZXIgPSAwO1xuICBwcml2YXRlIGltcGFjdFJpbmdNYXhUaW1lciA9IDAuMjg7XG4gIHByaXZhdGUgaW1wYWN0UmluZ01heFNjYWxlID0gMi40O1xuICBwcml2YXRlIHBsYXllclN3aW5nQXJjU3ByaXRlITogUGhhc2VyLkdhbWVPYmplY3RzLkltYWdlO1xuICBwcml2YXRlIGNwdVN3aW5nQXJjU3ByaXRlITogUGhhc2VyLkdhbWVPYmplY3RzLkltYWdlO1xuICBwcml2YXRlIHBsYXllckFyY1RpbWVyID0gMDtcbiAgcHJpdmF0ZSBwbGF5ZXJBcmNNYXhUaW1lciA9IDAuMjI7XG4gIHByaXZhdGUgcGxheWVyQXJjVHlwZTogU3dpbmdUeXBlID0gJ25vcm1hbCc7XG4gIHByaXZhdGUgcGxheWVyQXJjQmFzZVNjYWxlID0gMTtcbiAgcHJpdmF0ZSBwbGF5ZXJBcmNTdGFydFggPSAwO1xuICBwcml2YXRlIHBsYXllckFyY1N0YXJ0WSA9IDA7XG4gIHByaXZhdGUgY3B1QXJjVGltZXIgPSAwO1xuICBwcml2YXRlIGNwdUFyY01heFRpbWVyID0gMC4xODtcbiAgcHJpdmF0ZSBjcHVBcmNUeXBlOiBTd2luZ1R5cGUgPSAnbm9ybWFsJztcbiAgcHJpdmF0ZSBjcHVBcmNCYXNlU2NhbGUgPSAxO1xuICBwcml2YXRlIGNwdUFyY1N0YXJ0WCA9IDA7XG4gIHByaXZhdGUgY3B1QXJjU3RhcnRZID0gMDtcblxuICAvLyBDaGFyZ2UgZ2F1Z2UgKEdQVSByZWN0YW5nbGVzICsgbGFiZWwgYXQgcGxheWVyJ3MgZmVldClcbiAgcHJpdmF0ZSBjaGFyZ2VDb250YWluZXIhOiBQaGFzZXIuR2FtZU9iamVjdHMuQ29udGFpbmVyO1xuICBwcml2YXRlIGNoYXJnZUJhckJnITogUGhhc2VyLkdhbWVPYmplY3RzLlJlY3RhbmdsZTtcbiAgcHJpdmF0ZSBjaGFyZ2VCYXJGaWxsITogUGhhc2VyLkdhbWVPYmplY3RzLlJlY3RhbmdsZTtcbiAgcHJpdmF0ZSBjaGFyZ2VCYXJGcmFtZSE6IFBoYXNlci5HYW1lT2JqZWN0cy5SZWN0YW5nbGU7XG4gIHByaXZhdGUgY2hhcmdlTWF4TGFiZWwhOiBQaGFzZXIuR2FtZU9iamVjdHMuVGV4dDtcblxuICAvLyBQb29sZWQgR1BVIHNwcml0ZXMgKHplcm8gcnVudGltZSBhbGxvY2F0aW9uIC8gR0Mgc3Bpa2VzKVxuICBwcml2YXRlIGhhbmVUcmFpbFNwcml0ZXM6IFBoYXNlci5HYW1lT2JqZWN0cy5JbWFnZVtdID0gW107XG4gIHByaXZhdGUgaGFuZUdob3N0U3ByaXRlczogUGhhc2VyLkdhbWVPYmplY3RzLkltYWdlW10gPSBbXTtcbiAgcHJpdmF0ZSBoYW5lVHJhaWxQb2ludHM6IHsgeDogbnVtYmVyOyB5OiBudW1iZXI7IHJvdDogbnVtYmVyIH1bXSA9IFtdO1xuICBwcml2YXRlIHdpbmRQb29sOiBXaW5kU3RyZWFrW10gPSBbXTtcbiAgcHJpdmF0ZSBoYW5lV2luZEVtaXRUaW1lciA9IDA7XG4gIHByaXZhdGUgcGV0YWxzOiBQZXRhbFtdID0gW107XG4gIHByaXZhdGUgZmdQZXRhbHM6IFBldGFsW10gPSBbXTtcbiAgcHJpdmF0ZSBjYWxsb3V0UG9vbDogRmxvYXRpbmdDYWxsb3V0W10gPSBbXTtcbiAgcHJpdmF0ZSBidXJzdFBvb2w6IEJ1cnN0UGFydGljbGVbXSA9IFtdO1xuXG4gIC8vIE9mZi1zY3JlZW4gaW5kaWNhdG9ycyAoQ1BVICYgaGlnaC1sb2Igc2h1dHRsZWNvY2spXG4gIHByaXZhdGUgY3B1T2Zmc2NyZWVuQ29udGFpbmVyITogUGhhc2VyLkdhbWVPYmplY3RzLkNvbnRhaW5lcjtcbiAgcHJpdmF0ZSBjcHVPZmZzY3JlZW5CZyE6IFBoYXNlci5HYW1lT2JqZWN0cy5HcmFwaGljcztcbiAgcHJpdmF0ZSBjcHVPZmZzY3JlZW5Qb3J0cmFpdCE6IFBoYXNlci5HYW1lT2JqZWN0cy5JbWFnZTtcbiAgcHJpdmF0ZSBjcHVPZmZzY3JlZW5BcnJvdyE6IFBoYXNlci5HYW1lT2JqZWN0cy5UZXh0O1xuICBwcml2YXRlIGNwdU9mZnNjcmVlbkxhYmVsITogUGhhc2VyLkdhbWVPYmplY3RzLlRleHQ7XG4gIHByaXZhdGUgaGFuZU9mZnNjcmVlbkNvbnRhaW5lciE6IFBoYXNlci5HYW1lT2JqZWN0cy5Db250YWluZXI7XG4gIHByaXZhdGUgaGFuZU9mZnNjcmVlbkJnITogUGhhc2VyLkdhbWVPYmplY3RzLkdyYXBoaWNzO1xuICBwcml2YXRlIGhhbmVPZmZzY3JlZW5JY29uITogUGhhc2VyLkdhbWVPYmplY3RzLkltYWdlO1xuXG4gIC8vIE1hdGNoIHN0YXRlXG4gIHByaXZhdGUgc2NyZWVuOiBHYW1lU2NyZWVuID0gJ3RpdGxlJztcbiAgcHJpdmF0ZSBkaWZmaWN1bHR5OiBEaWZmaWN1bHR5ID0gJ25vcm1hbCc7XG4gIHByaXZhdGUgcGF1c2VkID0gZmFsc2U7XG4gIHByaXZhdGUgcm91bmQgPSAxO1xuICBwcml2YXRlIHBsYXllclNjb3JlID0gMDtcbiAgcHJpdmF0ZSBjcHVTY29yZSA9IDA7XG4gIHByaXZhdGUgcmFsbHkgPSAwO1xuICBwcml2YXRlIG5leHRTZXJ2ZXI6IFNpZGUgPSAncGxheWVyJztcbiAgcHJpdmF0ZSBwbGF5ZXJTY3JpYmJsZXM6IFNjcmliYmxlVHlwZVtdID0gW107XG4gIHByaXZhdGUgY3B1U2NyaWJibGVzOiBTY3JpYmJsZVR5cGVbXSA9IFtdO1xuXG4gIC8vIENoYXJhY3RlciBraW5lbWF0aWNzXG4gIHByaXZhdGUgcGxheWVyWCA9IFBMQVlFUl9IT01FX1g7XG4gIHByaXZhdGUgcGxheWVyVnggPSAwO1xuICBwcml2YXRlIHBsYXllclN3aW5nVGltZXIgPSAwO1xuICBwcml2YXRlIHBsYXllclN3aW5nRHVyYXRpb24gPSAwLjI2O1xuICBwcml2YXRlIHBsYXllclN3aW5nQWN0aXZlID0gMDtcbiAgcHJpdmF0ZSBwbGF5ZXJTd2luZ0Nvb2xkb3duID0gMDtcbiAgcHJpdmF0ZSBwbGF5ZXJTd2luZ0hpdFVzZWQgPSBmYWxzZTtcbiAgcHJpdmF0ZSBwbGF5ZXJTd2luZ1R5cGU6IFN3aW5nVHlwZSA9ICdub3JtYWwnO1xuICBwcml2YXRlIHBsYXllclN3aW5nUG93ZXIgPSAwOyAvLyAwLi4xIGNoYXJnZSBwb3dlciBvZiBjdXJyZW50IHN3aW5nXG4gIHByaXZhdGUgcGxheWVyRmxpbmNoVGltZXIgPSAwO1xuXG4gIC8vIENoYXJnZSBzdGF0ZVxuICBwcml2YXRlIGlzQ2hhcmdpbmcgPSBmYWxzZTtcbiAgcHJpdmF0ZSBjaGFyZ2VUeXBlOiBTd2luZ1R5cGUgPSAnbm9ybWFsJztcbiAgcHJpdmF0ZSBjaGFyZ2VUaW1lID0gMDtcbiAgcHJpdmF0ZSBjaGFyZ2VNYXhOb3RpZmllZCA9IGZhbHNlO1xuICBwcml2YXRlIGNoYXJnZVNwYXJrVGltZXIgPSAwO1xuXG4gIHByaXZhdGUgY3B1WCA9IENQVV9IT01FX1g7XG4gIHByaXZhdGUgY3B1VnggPSAwO1xuICBwcml2YXRlIGNwdVN3aW5nVGltZXIgPSAwO1xuICBwcml2YXRlIGNwdVN3aW5nRHVyYXRpb24gPSAwLjI2O1xuICBwcml2YXRlIGNwdVN3aW5nVHlwZTogU3dpbmdUeXBlID0gJ25vcm1hbCc7XG4gIHByaXZhdGUgY3B1U3dpbmdBY3RpdmUgPSAwO1xuICBwcml2YXRlIGNwdVN3aW5nQ29vbGRvd24gPSAwO1xuICBwcml2YXRlIGNwdVN3aW5nSGl0VXNlZCA9IGZhbHNlO1xuICBwcml2YXRlIGNwdUZsaW5jaFRpbWVyID0gMDtcbiAgcHJpdmF0ZSBjcHVUYXJnZXRYID0gQ1BVX0hPTUVfWDtcbiAgcHJpdmF0ZSBjcHVSZWFjdGlvbkRlbGF5ID0gMDtcbiAgcHJpdmF0ZSBjcHVNaXNzQmlhcyA9IDA7XG5cbiAgLy8gU2h1dHRsZWNvY2sga2luZW1hdGljc1xuICBwcml2YXRlIGhhbmVYID0gUExBWUVSX0hPTUVfWCArIDU4O1xuICBwcml2YXRlIGhhbmVZID0gNDIwO1xuICBwcml2YXRlIGhhbmVWeCA9IDA7XG4gIHByaXZhdGUgaGFuZVZ5ID0gMDtcbiAgcHJpdmF0ZSBoYW5lR3Jhdml0eU11bHQgPSAxO1xuICBwcml2YXRlIGhhbmVEcmFnTXVsdCA9IDE7XG4gIHByaXZhdGUgaGFuZUFjdGl2ZSA9IGZhbHNlO1xuICBwcml2YXRlIGhhbmVMYXN0SGl0dGVyOiBTaWRlID0gJ3BsYXllcic7XG4gIHByaXZhdGUgaGFuZUlzU21hc2ggPSBmYWxzZTtcbiAgcHJpdmF0ZSBoYW5lSXNQb3dlciA9IGZhbHNlO1xuICBwcml2YXRlIGhhbmVJc0xvYiA9IGZhbHNlO1xuXG4gIC8vIFJvdW5kIHBoYXNlICYgdGltaW5nXG4gIHByaXZhdGUgc2VydmVUaW1lciA9IDA7XG4gIHByaXZhdGUgaGl0U3RvcFRpbWVyID0gMDtcbiAgcHJpdmF0ZSBzaGFrZVRpbWVyID0gMDtcbiAgcHJpdmF0ZSBzaGFrZU1heFRpbWVyID0gMC4xNjtcbiAgcHJpdmF0ZSBzaGFrZUludGVuc2l0eSA9IDA7XG4gIHByaXZhdGUgZWxhcHNlZFRpbWUgPSAwO1xuXG4gIC8vIFBlbmFsdHkgYW5pbWF0aW9uIHN0YXRlXG4gIHByaXZhdGUgcGVuYWx0eUxvc2VyOiBTaWRlID0gJ3BsYXllcic7XG4gIHByaXZhdGUgcGVuYWx0eVNjcmliYmxlITogU2NyaWJibGVJbmZvO1xuICBwcml2YXRlIHBlbmFsdHlUaW1lciA9IDA7XG4gIHByaXZhdGUgcGVuYWx0eUJydXNoUGxheWVkID0gZmFsc2U7XG4gIHByaXZhdGUgcGVuYWx0eURvbmUgPSBmYWxzZTtcbiAgcHJpdmF0ZSBwZW5hbHR5T2xkSW5rRGlydHkgPSB0cnVlO1xuICBwcml2YXRlIHBlbmFsdHlOZXdJbmtGaW5pc2hlZCA9IGZhbHNlO1xuXG4gIC8vIFVJIENvbnRhaW5lcnNcbiAgcHJpdmF0ZSBodWRDb250YWluZXIhOiBQaGFzZXIuR2FtZU9iamVjdHMuQ29udGFpbmVyO1xuICBwcml2YXRlIGh1ZEJnITogUGhhc2VyLkdhbWVPYmplY3RzLkdyYXBoaWNzO1xuICBwcml2YXRlIGh1ZFJvdW5kVGV4dCE6IFBoYXNlci5HYW1lT2JqZWN0cy5UZXh0O1xuICBwcml2YXRlIGh1ZFJhbGx5VGV4dCE6IFBoYXNlci5HYW1lT2JqZWN0cy5UZXh0O1xuICBwcml2YXRlIGh1ZFBsYXllclNjb3JlVGV4dCE6IFBoYXNlci5HYW1lT2JqZWN0cy5UZXh0O1xuICBwcml2YXRlIGh1ZENwdVNjb3JlVGV4dCE6IFBoYXNlci5HYW1lT2JqZWN0cy5UZXh0O1xuICBwcml2YXRlIGh1ZFBsYXllck5hbWUhOiBQaGFzZXIuR2FtZU9iamVjdHMuVGV4dDtcbiAgcHJpdmF0ZSBodWRDcHVOYW1lITogUGhhc2VyLkdhbWVPYmplY3RzLlRleHQ7XG4gIHByaXZhdGUgaHVkUGxheWVyUG9ydHJhaXQhOiBQaGFzZXIuR2FtZU9iamVjdHMuSW1hZ2U7XG4gIHByaXZhdGUgaHVkQ3B1UG9ydHJhaXQhOiBQaGFzZXIuR2FtZU9iamVjdHMuSW1hZ2U7XG4gIHByaXZhdGUgaHVkUGxheWVySW5rR2Z4ITogUGhhc2VyLkdhbWVPYmplY3RzLkdyYXBoaWNzO1xuICBwcml2YXRlIGh1ZENwdUlua0dmeCE6IFBoYXNlci5HYW1lT2JqZWN0cy5HcmFwaGljcztcbiAgcHJpdmF0ZSBodWRIaW50QmchOiBQaGFzZXIuR2FtZU9iamVjdHMuR3JhcGhpY3M7XG4gIHByaXZhdGUgaHVkSGludFRleHQhOiBQaGFzZXIuR2FtZU9iamVjdHMuVGV4dDtcblxuICAvLyBNdXRlIGJ1dHRvbiAodG9wLXJpZ2h0KVxuICBwcml2YXRlIG11dGVCdG5Db250YWluZXIhOiBQaGFzZXIuR2FtZU9iamVjdHMuQ29udGFpbmVyO1xuICBwcml2YXRlIG11dGVCdG5CZyE6IFBoYXNlci5HYW1lT2JqZWN0cy5HcmFwaGljcztcbiAgcHJpdmF0ZSBtdXRlQnRuVGV4dCE6IFBoYXNlci5HYW1lT2JqZWN0cy5UZXh0O1xuICBwcml2YXRlIG11dGVCdG5SZWN0ID0gbmV3IFBoYXNlci5HZW9tLlJlY3RhbmdsZSgwLCAwLCA0OCwgNDgpO1xuXG4gIC8vIFRvdWNoIGJ1dHRvbnMgKGJvdHRvbS1yaWdodDogbm9ybWFsIHN3aW5nICsgdXBwZXIgbG9iIHN3aW5nLCBib3RoIHN1cHBvcnQgaG9sZC10by1jaGFyZ2UpXG4gIHByaXZhdGUgdG91Y2hTd2luZ0NvbnRhaW5lciE6IFBoYXNlci5HYW1lT2JqZWN0cy5Db250YWluZXI7XG4gIHByaXZhdGUgdG91Y2hTd2luZ0JnITogUGhhc2VyLkdhbWVPYmplY3RzLkdyYXBoaWNzO1xuICBwcml2YXRlIHRvdWNoU3dpbmdUZXh0ITogUGhhc2VyLkdhbWVPYmplY3RzLlRleHQ7XG4gIHByaXZhdGUgdG91Y2hTd2luZ1JlY3QgPSBuZXcgUGhhc2VyLkdlb20uUmVjdGFuZ2xlKDAsIDAsIDg0LCA4NCk7XG4gIHByaXZhdGUgdG91Y2hTd2luZ1BvaW50ZXJJZDogbnVtYmVyIHwgbnVsbCA9IG51bGw7XG5cbiAgcHJpdmF0ZSB0b3VjaFVwcGVyQ29udGFpbmVyITogUGhhc2VyLkdhbWVPYmplY3RzLkNvbnRhaW5lcjtcbiAgcHJpdmF0ZSB0b3VjaFVwcGVyQmchOiBQaGFzZXIuR2FtZU9iamVjdHMuR3JhcGhpY3M7XG4gIHByaXZhdGUgdG91Y2hVcHBlclRleHQhOiBQaGFzZXIuR2FtZU9iamVjdHMuVGV4dDtcbiAgcHJpdmF0ZSB0b3VjaFVwcGVyUmVjdCA9IG5ldyBQaGFzZXIuR2VvbS5SZWN0YW5nbGUoMCwgMCwgNzYsIDc2KTtcbiAgcHJpdmF0ZSB0b3VjaFVwcGVyUG9pbnRlcklkOiBudW1iZXIgfCBudWxsID0gbnVsbDtcblxuICAvLyBDZW50ZXIgYmFubmVyIChyb3VuZCBzdGFydCAvIHBvaW50IHNjb3JlZClcbiAgcHJpdmF0ZSBiYW5uZXJDb250YWluZXIhOiBQaGFzZXIuR2FtZU9iamVjdHMuQ29udGFpbmVyO1xuICBwcml2YXRlIGJhbm5lckJnITogUGhhc2VyLkdhbWVPYmplY3RzLkdyYXBoaWNzO1xuICBwcml2YXRlIGJhbm5lclRleHQhOiBQaGFzZXIuR2FtZU9iamVjdHMuVGV4dDtcbiAgcHJpdmF0ZSBiYW5uZXJUaW1lciA9IDA7XG5cbiAgLy8gVGl0bGUgb3ZlcmxheVxuICBwcml2YXRlIHRpdGxlQ29udGFpbmVyITogUGhhc2VyLkdhbWVPYmplY3RzLkNvbnRhaW5lcjtcbiAgcHJpdmF0ZSBsYXN0VGl0bGVMYXlvdXRLZXkgPSAnJztcbiAgcHJpdmF0ZSB0aXRsZVN0YXJ0QnRuUmVjdCA9IG5ldyBQaGFzZXIuR2VvbS5SZWN0YW5nbGUoMCwgMCwgMjYwLCA2NCk7XG4gIHByaXZhdGUgdGl0bGVEaWZmQnRuUmVjdHM6IFJlY29yZDxEaWZmaWN1bHR5LCBQaGFzZXIuR2VvbS5SZWN0YW5nbGU+ID0ge1xuICAgIGVhc3k6IG5ldyBQaGFzZXIuR2VvbS5SZWN0YW5nbGUoMCwgMCwgMTAwLCA0NCksXG4gICAgbm9ybWFsOiBuZXcgUGhhc2VyLkdlb20uUmVjdGFuZ2xlKDAsIDAsIDEwMCwgNDQpLFxuICAgIGhhcmQ6IG5ldyBQaGFzZXIuR2VvbS5SZWN0YW5nbGUoMCwgMCwgMTAwLCA0NCksXG4gIH07XG5cbiAgLy8gUGVuYWx0eSBvdmVybGF5XG4gIHByaXZhdGUgcGVuYWx0eUNvbnRhaW5lciE6IFBoYXNlci5HYW1lT2JqZWN0cy5Db250YWluZXI7XG4gIHByaXZhdGUgcGVuYWx0eVBvcnRyYWl0ITogUGhhc2VyLkdhbWVPYmplY3RzLkltYWdlO1xuICBwcml2YXRlIHBlbmFsdHlPbGRJbmtHZnghOiBQaGFzZXIuR2FtZU9iamVjdHMuR3JhcGhpY3M7XG4gIHByaXZhdGUgcGVuYWx0eU5ld0lua0dmeCE6IFBoYXNlci5HYW1lT2JqZWN0cy5HcmFwaGljcztcbiAgcHJpdmF0ZSBwZW5hbHR5QnJ1c2ghOiBQaGFzZXIuR2FtZU9iamVjdHMuSW1hZ2U7XG4gIHByaXZhdGUgcGVuYWx0eVRpdGxlVGV4dCE6IFBoYXNlci5HYW1lT2JqZWN0cy5UZXh0O1xuICBwcml2YXRlIHBlbmFsdHlEZXNjVGV4dCE6IFBoYXNlci5HYW1lT2JqZWN0cy5UZXh0O1xuICBwcml2YXRlIHBlbmFsdHlDb250aW51ZVRleHQhOiBQaGFzZXIuR2FtZU9iamVjdHMuVGV4dDtcbiAgcHJpdmF0ZSBwZW5hbHR5UG9ydHJhaXRTaXplID0gMjMwO1xuICBwcml2YXRlIHBlbmFsdHlQb3J0cmFpdFkgPSAxMjtcblxuICAvLyBSZXN1bHQgb3ZlcmxheVxuICBwcml2YXRlIHJlc3VsdENvbnRhaW5lciE6IFBoYXNlci5HYW1lT2JqZWN0cy5Db250YWluZXI7XG4gIHByaXZhdGUgcmVzdWx0UmVwbGF5QnRuUmVjdCA9IG5ldyBQaGFzZXIuR2VvbS5SZWN0YW5nbGUoMCwgMCwgMjYwLCA2Mik7XG4gIHByaXZhdGUgcmVzdWx0VGl0bGVCdG5SZWN0ID0gbmV3IFBoYXNlci5HZW9tLlJlY3RhbmdsZSgwLCAwLCAxNDAsIDQ0KTtcblxuICBjb25zdHJ1Y3RvcigpIHtcbiAgICBzdXBlcih7IGtleTogJ0hhbmV0c3VraVNjZW5lJyB9KTtcbiAgfVxuXG4gIGluaXQoZGF0YT86IHsgYXVkaW8/OiBHYW1lQXVkaW8gfSk6IHZvaWQge1xuICAgIGlmIChkYXRhPy5hdWRpbykge1xuICAgICAgdGhpcy5hdWRpbyA9IGRhdGEuYXVkaW87XG4gICAgfSBlbHNlIGlmICghdGhpcy5hdWRpbykge1xuICAgICAgdGhpcy5hdWRpbyA9IG5ldyBHYW1lQXVkaW8oKTtcbiAgICAgIHZvaWQgdGhpcy5hdWRpby5wcmVsb2FkKCk7XG4gICAgfVxuICAgIHRoaXMuc2NyZWVuID0gJ3RpdGxlJztcbiAgICB0aGlzLmRpZmZpY3VsdHkgPSAnbm9ybWFsJztcbiAgICB0aGlzLnBhdXNlZCA9IGZhbHNlO1xuICAgIHRoaXMucm91bmQgPSAxO1xuICAgIHRoaXMucGxheWVyU2NvcmUgPSAwO1xuICAgIHRoaXMuY3B1U2NvcmUgPSAwO1xuICAgIHRoaXMucmFsbHkgPSAwO1xuICAgIHRoaXMucGxheWVyU2NyaWJibGVzID0gW107XG4gICAgdGhpcy5jcHVTY3JpYmJsZXMgPSBbXTtcbiAgICB0aGlzLm1pZFNocmluZUltYWdlcyA9IFtdO1xuICAgIHRoaXMuZ3JvdW5kSW1hZ2VzID0gW107XG4gICAgdGhpcy5mZ1NpbGhvdWV0dGVJbWFnZXMgPSBbXTtcbiAgICB0aGlzLnBldGFscyA9IFtdO1xuICAgIHRoaXMuZmdQZXRhbHMgPSBbXTtcbiAgICB0aGlzLmNhbGxvdXRQb29sID0gW107XG4gICAgdGhpcy5idXJzdFBvb2wgPSBbXTtcbiAgICB0aGlzLndpbmRQb29sID0gW107XG4gICAgdGhpcy5oYW5lVHJhaWxTcHJpdGVzID0gW107XG4gICAgdGhpcy5oYW5lR2hvc3RTcHJpdGVzID0gW107XG4gICAgdGhpcy5oYW5lVHJhaWxQb2ludHMgPSBbXTtcbiAgICB0aGlzLmVsYXBzZWRUaW1lID0gMDtcbiAgICB0aGlzLmNhbVggPSBDRU5URVJfWDtcbiAgICB0aGlzLnBsYXllclggPSBQTEFZRVJfSE9NRV9YO1xuICAgIHRoaXMuY3B1WCA9IENQVV9IT01FX1g7XG4gICAgdGhpcy5jcHVUYXJnZXRYID0gQ1BVX0hPTUVfWDtcbiAgICB0aGlzLmNwdU1pc3NCaWFzID0gMDtcbiAgICB0aGlzLmhhbmVHcmF2aXR5TXVsdCA9IDE7XG4gICAgdGhpcy5oYW5lRHJhZ011bHQgPSAxO1xuICAgIHRoaXMuaXNDaGFyZ2luZyA9IGZhbHNlO1xuICAgIHRoaXMuY2hhcmdlVGltZSA9IDA7XG4gICAgdGhpcy5jaGFyZ2VNYXhOb3RpZmllZCA9IGZhbHNlO1xuICAgIHRoaXMucGxheWVyQXJjVGltZXIgPSAwO1xuICAgIHRoaXMucGxheWVyQXJjVHlwZSA9ICdub3JtYWwnO1xuICAgIHRoaXMuY3B1QXJjVGltZXIgPSAwO1xuICAgIHRoaXMuY3B1QXJjVHlwZSA9ICdub3JtYWwnO1xuICAgIHRoaXMuY3B1U3dpbmdUeXBlID0gJ25vcm1hbCc7XG4gICAgdGhpcy5jcHVTd2luZ0R1cmF0aW9uID0gMC4yNjtcbiAgICB0aGlzLmltcGFjdFJpbmdUaW1lciA9IDA7XG4gICAgdGhpcy5oYW5lV2luZEVtaXRUaW1lciA9IDA7XG4gICAgdGhpcy50b3VjaFN3aW5nUG9pbnRlcklkID0gbnVsbDtcbiAgICB0aGlzLnRvdWNoVXBwZXJQb2ludGVySWQgPSBudWxsO1xuICAgIHRoaXMubGFzdFRpdGxlTGF5b3V0S2V5ID0gJyc7XG4gIH1cblxuICBjcmVhdGUoKTogdm9pZCB7XG4gICAgLy8gU2luZ2xlLWNhbWVyYSB3b3JsZCArIFVJIGNvbnRhaW5lcnNcbiAgICB0aGlzLndvcmxkUm9vdCA9IHRoaXMuYWRkLmNvbnRhaW5lcigwLCAwKTtcbiAgICB0aGlzLnVpUm9vdCA9IHRoaXMuYWRkLmNvbnRhaW5lcigwLCAwKTtcblxuICAgIHRoaXMuY2FtZXJhcy5tYWluLnNldFNjcm9sbCgwLCAwKTtcbiAgICB0aGlzLmNhbWVyYXMubWFpbi5zZXRab29tKDEpO1xuXG4gICAgdGhpcy5idWlsZFdvcmxkKCk7XG4gICAgdGhpcy5idWlsZEh1ZCgpO1xuICAgIHRoaXMuYnVpbGRCYW5uZXIoKTtcbiAgICB0aGlzLmJ1aWxkVGl0bGVPdmVybGF5KCk7XG4gICAgdGhpcy5idWlsZFBlbmFsdHlPdmVybGF5KCk7XG4gICAgdGhpcy5idWlsZFJlc3VsdE92ZXJsYXkoKTtcbiAgICB0aGlzLnVpUm9vdC5icmluZ1RvVG9wKHRoaXMubXV0ZUJ0bkNvbnRhaW5lcik7XG5cbiAgICAvLyBNdWx0aS1pbnB1dCBtYW5hZ2VyIHdpdGggZmFzdCBsaW5lYXIgc2NyZWVuLT53b3JsZCBYIHByb2plY3Rpb25cbiAgICB0aGlzLmlucHV0TWdyID0gbmV3IE11bHRpSW5wdXRNYW5hZ2VyKFxuICAgICAgdGhpcyxcbiAgICAgICgpID0+IHtcbiAgICAgICAgdGhpcy5hdWRpby51bmxvY2soKTtcbiAgICAgIH0sXG4gICAgICAoc3gsIHN5KSA9PiB0aGlzLmlzUG9pbnRPbkh1ZENvbnRyb2woc3gsIHN5KSxcbiAgICAgIChzeCkgPT4gKHN4IC0gdGhpcy53b3JsZE9mZnNldFgpIC8gTWF0aC5tYXgodGhpcy53b3JsZFpvb20sIDAuMDAxKVxuICAgICk7XG5cbiAgICAvLyBMYXlvdXQgJiByZXNpemUgbGlzdGVuZXJcbiAgICB0aGlzLmxheW91dEFsbCh0aGlzLnNjYWxlLndpZHRoLCB0aGlzLnNjYWxlLmhlaWdodCk7XG4gICAgY29uc3Qgb25SZXNpemUgPSAoZ2FtZVNpemU6IFBoYXNlci5TdHJ1Y3RzLlNpemUpID0+IHtcbiAgICAgIHRoaXMubGF5b3V0QWxsKGdhbWVTaXplLndpZHRoLCBnYW1lU2l6ZS5oZWlnaHQpO1xuICAgIH07XG4gICAgdGhpcy5zY2FsZS5vbigncmVzaXplJywgb25SZXNpemUpO1xuXG4gICAgLy8gUGF1c2UgY2xlYW5seSB3aGVuIGJhY2tncm91bmRlZCB0byBzYXZlIGJhdHRlcnkgJiBDUFVcbiAgICBjb25zdCBvblZpc2liaWxpdHkgPSAoKSA9PiB7XG4gICAgICBpZiAoZG9jdW1lbnQuaGlkZGVuKSB7XG4gICAgICAgIHRoaXMuaW5wdXRNZ3I/LmNsZWFySG9sZHMoKTtcbiAgICAgICAgdGhpcy5jYW5jZWxDaGFyZ2UoKTtcbiAgICAgIH1cbiAgICB9O1xuICAgIGRvY3VtZW50LmFkZEV2ZW50TGlzdGVuZXIoJ3Zpc2liaWxpdHljaGFuZ2UnLCBvblZpc2liaWxpdHkpO1xuXG4gICAgdGhpcy5ldmVudHMub25jZSgnc2h1dGRvd24nLCAoKSA9PiB7XG4gICAgICB0aGlzLnNjYWxlLm9mZigncmVzaXplJywgb25SZXNpemUpO1xuICAgICAgZG9jdW1lbnQucmVtb3ZlRXZlbnRMaXN0ZW5lcigndmlzaWJpbGl0eWNoYW5nZScsIG9uVmlzaWJpbGl0eSk7XG4gICAgfSk7XG5cbiAgICB0aGlzLnNldFNjcmVlbigndGl0bGUnKTtcbiAgICB0aGlzLnJlZ2lzdGVyV2luZG93SGFuZGxlKCk7XG4gIH1cblxuICBwcml2YXRlIGJ1aWxkV29ybGQoKTogdm9pZCB7XG4gICAgLy8gMS4gRmFyIEJhY2tncm91bmQgTGF5ZXIgKFx1OTA2MFx1NjY2RjogXHU2NzFEXHU3MTNDXHUzMDUxXHUzMDZFXHU3QTdBXHUzMEZCXHU1QkNDXHU1OEVCXHU1QzcxXHUzMEZCXHU5MDYwXHUzMDRGXHUzMDZFXHU1QzcxXHU0RTI2XHUzMDdGLCBwYXJhbGxheCA9IDAuMTgpXG4gICAgdGhpcy5mYXJMYXllciA9IHRoaXMuYWRkLmNvbnRhaW5lcigwLCAwKTtcbiAgICB0aGlzLmZhclNreUltYWdlID0gdGhpcy5hZGQuaW1hZ2UoQ0VOVEVSX1gsIDE5NSwgJ2JnX2Zhcl9za3knKTtcbiAgICB0aGlzLmZhclNreUltYWdlLnNldERpc3BsYXlTaXplKDE5MjAsIDk2MCk7XG4gICAgdGhpcy5mYXJMYXllci5hZGQodGhpcy5mYXJTa3lJbWFnZSk7XG4gICAgdGhpcy53b3JsZFJvb3QuYWRkKHRoaXMuZmFyTGF5ZXIpO1xuXG4gICAgLy8gMi4gTWlkZ3JvdW5kIExheWVyIChcdTRFMkRcdTY2NkY6IFx1OUNFNVx1NUM0NVx1MzBGQlx1NzkzRVx1NkJCRlx1MzBGQlx1NEU5NFx1OTFDRFx1NTg1NFx1MzBGQlx1Njg4NVx1MzA2RVx1NjcyOCwgcGFyYWxsYXggPSAwLjUyLCBzZWFtbGVzcyAzLXRpbGUgbG9vcClcbiAgICAvLyBQb3NpdGlvbmVkIHNvIGJ1aWxkaW5nIGZvdW5kYXRpb25zLCBrYWRvbWF0c3UsIHRvcmlpIGZlZXQsIGFuZCBzaHJpbmUgY291cnR5YXJkIGdyb3VuZFxuICAgIC8vIHNpdCBjbGVhbmx5IGFib3ZlIHRoZSBmb3JlZ3JvdW5kIHN0b25lIGN1cmIgKH55PTUyNikgd2hpbGUga2VlcGluZyBkZWVwIHBhcmFsbGF4LlxuICAgIHRoaXMubWlkTGF5ZXIgPSB0aGlzLmFkZC5jb250YWluZXIoMCwgMCk7XG4gICAgY29uc3QgbWlkVGlsZVcgPSAxMjgwO1xuICAgIGNvbnN0IG1pZFRpbGVIID0gNjQwO1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgMzsgaSsrKSB7XG4gICAgICBjb25zdCBteCA9IENFTlRFUl9YICsgKGkgLSAxKSAqIG1pZFRpbGVXO1xuICAgICAgY29uc3QgbWlkSW1nID0gdGhpcy5hZGQuaW1hZ2UobXgsIDIyOCwgJ2JnX21pZF9zaHJpbmUnKTtcbiAgICAgIG1pZEltZy5zZXREaXNwbGF5U2l6ZShtaWRUaWxlVywgbWlkVGlsZUgpO1xuICAgICAgdGhpcy5taWRMYXllci5hZGQobWlkSW1nKTtcbiAgICAgIHRoaXMubWlkU2hyaW5lSW1hZ2VzLnB1c2gobWlkSW1nKTtcbiAgICB9XG4gICAgdGhpcy53b3JsZFJvb3QuYWRkKHRoaXMubWlkTGF5ZXIpO1xuXG4gICAgLy8gMy4gR3JvdW5kIC8gQ291cnR5YXJkIExheWVyIChcdTU3MzBcdTk3NjJcdTMwRkJcdTMwQjNcdTMwRkNcdTMwQzgsIHBhcmFsbGF4ID0gMS4wLCB3b3JsZC1sb2NrZWQgc28gZmVldCBuZXZlciBzbGlwKVxuICAgIGNvbnN0IGdyb3VuZFRpbGVXID0gMTU2MDtcbiAgICBjb25zdCBncm91bmRUaWxlSCA9IDc4MDtcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IDI7IGkrKykge1xuICAgICAgY29uc3QgZ3ggPSBDRU5URVJfWCArIChpID09PSAwID8gLWdyb3VuZFRpbGVXIC8gMiA6IGdyb3VuZFRpbGVXIC8gMik7XG4gICAgICBjb25zdCBnSW1nID0gdGhpcy5hZGQuaW1hZ2UoZ3gsIDM0NCwgJ2JnX2dyb3VuZF9jb3VydCcpO1xuICAgICAgZ0ltZy5zZXREaXNwbGF5U2l6ZShncm91bmRUaWxlVywgZ3JvdW5kVGlsZUgpO1xuICAgICAgdGhpcy53b3JsZFJvb3QuYWRkKGdJbWcpO1xuICAgICAgdGhpcy5ncm91bmRJbWFnZXMucHVzaChnSW1nKTtcbiAgICB9XG5cbiAgICAvLyBTdGF0aWMgY291cnQgbWFya2luZ3MgKGRyYXduIG9uY2UsIG5ldmVyIHJlYnVpbHQgcGVyIGZyYW1lKVxuICAgIHRoaXMuY291cnRNYXJraW5ncyA9IHRoaXMuYWRkLmdyYXBoaWNzKCk7XG4gICAgdGhpcy5kcmF3Q291cnRNYXJraW5ncygpO1xuICAgIHRoaXMud29ybGRSb290LmFkZCh0aGlzLmNvdXJ0TWFya2luZ3MpO1xuXG4gICAgLy8gUHJlLWJha2VkIEdQVSBncm91bmQgc2hhZG93cyAoSW1hZ2Ugc3ByaXRlcyBrZWVwIGV2ZXJ5dGhpbmcgaW4gb25lIFdlYkdMIGJhdGNoKVxuICAgIHRoaXMucGxheWVyU2hhZG93ID0gdGhpcy5hZGQuaW1hZ2UodGhpcy5wbGF5ZXJYLCBHUk9VTkRfWSArIDQsICdzaGFkb3dfdGV4Jyk7XG4gICAgdGhpcy5wbGF5ZXJTaGFkb3cuc2V0RGlzcGxheVNpemUoOTYsIDI0KTtcbiAgICB0aGlzLmNwdVNoYWRvdyA9IHRoaXMuYWRkLmltYWdlKHRoaXMuY3B1WCwgR1JPVU5EX1kgKyA0LCAnc2hhZG93X3RleCcpO1xuICAgIHRoaXMuY3B1U2hhZG93LnNldERpc3BsYXlTaXplKDk2LCAyNCk7XG4gICAgdGhpcy5oYW5lU2hhZG93ID0gdGhpcy5hZGQuaW1hZ2UodGhpcy5oYW5lWCwgR1JPVU5EX1kgKyA0LCAnc2hhZG93X3RleCcpO1xuICAgIHRoaXMuaGFuZVNoYWRvdy5zZXREaXNwbGF5U2l6ZSgzOCwgMTIpO1xuICAgIHRoaXMuaGFuZVNoYWRvdy5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICB0aGlzLndvcmxkUm9vdC5hZGQoW3RoaXMucGxheWVyU2hhZG93LCB0aGlzLmNwdVNoYWRvdywgdGhpcy5oYW5lU2hhZG93XSk7XG5cbiAgICAvLyBQcmUtYmFrZWQgdGltaW5nIHJpbmcgJiBjaGFyZ2VkIGltcGFjdCBzaG9ja3dhdmUgcmluZ1xuICAgIHRoaXMudGltaW5nUmluZ1Nwcml0ZSA9IHRoaXMuYWRkLmltYWdlKHRoaXMuaGFuZVgsIHRoaXMuaGFuZVksICd0aW1pbmdfcmluZ190ZXgnKTtcbiAgICB0aGlzLnRpbWluZ1JpbmdTcHJpdGUuc2V0VmlzaWJsZShmYWxzZSk7XG4gICAgdGhpcy5pbXBhY3RSaW5nU3ByaXRlID0gdGhpcy5hZGQuaW1hZ2UoMCwgMCwgJ2ltcGFjdF9yaW5nX3RleCcpO1xuICAgIHRoaXMuaW1wYWN0UmluZ1Nwcml0ZS5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICB0aGlzLndvcmxkUm9vdC5hZGQoW3RoaXMudGltaW5nUmluZ1Nwcml0ZSwgdGhpcy5pbXBhY3RSaW5nU3ByaXRlXSk7XG5cbiAgICAvLyBQb29sZWQgdHJhaWwgZG90cyAoMjIgc3ByaXRlcyBmb3IgYmxhemluZyBsb25nIHRyYWlscylcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IFRSQUlMX1BPT0xfU0laRTsgaSsrKSB7XG4gICAgICBjb25zdCBkb3QgPSB0aGlzLmFkZC5pbWFnZSgwLCAwLCAndHJhaWxfZG90X3RleCcpO1xuICAgICAgZG90LnNldFZpc2libGUoZmFsc2UpO1xuICAgICAgdGhpcy53b3JsZFJvb3QuYWRkKGRvdCk7XG4gICAgICB0aGlzLmhhbmVUcmFpbFNwcml0ZXMucHVzaChkb3QpO1xuICAgIH1cblxuICAgIC8vIFBvb2xlZCBzaHV0dGxlY29jayBhZnRlcmltYWdlIGdob3N0cyBmb3IgY2hhcmdlZCBwb3dlciBzaG90c1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgR0hPU1RfUE9PTF9TSVpFOyBpKyspIHtcbiAgICAgIGNvbnN0IGdob3N0ID0gdGhpcy5hZGQuaW1hZ2UoMCwgMCwgJ2hhbmUnKTtcbiAgICAgIGdob3N0LnNldFNjYWxlKDAuMjQpO1xuICAgICAgZ2hvc3Quc2V0VmlzaWJsZShmYWxzZSk7XG4gICAgICB0aGlzLndvcmxkUm9vdC5hZGQoZ2hvc3QpO1xuICAgICAgdGhpcy5oYW5lR2hvc3RTcHJpdGVzLnB1c2goZ2hvc3QpO1xuICAgIH1cblxuICAgIC8vIFBvb2xlZCB3aW5kLWN1dCAvIHNwZWVkLWxpbmUgc3RyZWFrc1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgV0lORF9QT09MX1NJWkU7IGkrKykge1xuICAgICAgY29uc3Qgc3AgPSB0aGlzLmFkZC5pbWFnZSgwLCAwLCAnd2luZF9zdHJlYWtfdGV4Jyk7XG4gICAgICBzcC5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICAgIHRoaXMud29ybGRSb290LmFkZChzcCk7XG4gICAgICB0aGlzLndpbmRQb29sLnB1c2goe1xuICAgICAgICBzcHJpdGU6IHNwLFxuICAgICAgICBhY3RpdmU6IGZhbHNlLFxuICAgICAgICB2eDogMCxcbiAgICAgICAgdnk6IDAsXG4gICAgICAgIGxpZmU6IDAsXG4gICAgICAgIG1heExpZmU6IDAuMjUsXG4gICAgICAgIHN0YXJ0U2NhbGVYOiAxLFxuICAgICAgICBzdGFydFNjYWxlWTogMSxcbiAgICAgIH0pO1xuICAgIH1cblxuICAgIC8vIFBsYXllciBjaGFyYWN0ZXIgKEFrYW5lIC0gcmVkL3BpbmsgZmxvcmFsIGtpbW9ubywgZmFjaW5nIHJpZ2h0KVxuICAgIHRoaXMucGxheWVyU3ByaXRlID0gdGhpcy5hZGQuc3ByaXRlKHRoaXMucGxheWVyWCwgR1JPVU5EX1ksICdwbGF5ZXJfYWthbmUnLCAwKTtcbiAgICB0aGlzLnBsYXllclNwcml0ZS5zZXRPcmlnaW4oMC40NSwgMC45OSk7XG4gICAgdGhpcy5wbGF5ZXJTcHJpdGUuc2V0U2NhbGUoMC42Nik7XG5cbiAgICAvLyBTdW1pLWluayBzY3JpYmJsZSBsYXllciBhbmNob3JlZCB0byBBa2FuZSdzIGZhY2UgKHJlZHJhd24gb25seSB3aGVuIHNjcmliYmxlcyBjaGFuZ2UpXG4gICAgdGhpcy5wbGF5ZXJGYWNlSW5rR2Z4ID0gdGhpcy5hZGQuZ3JhcGhpY3MoKTtcbiAgICB0aGlzLnBsYXllckZhY2VJbmtHZnguc2V0VmlzaWJsZShmYWxzZSk7XG5cbiAgICAvLyBDUFUgY2hhcmFjdGVyIChTdW1pcmUgLSBpbmRpZ28vcHVycGxlIGtpbW9ubywgZmFjaW5nIGxlZnQpXG4gICAgdGhpcy5jcHVTcHJpdGUgPSB0aGlzLmFkZC5zcHJpdGUodGhpcy5jcHVYLCBHUk9VTkRfWSwgJ2NwdV9zdW1pcmUnLCAwKTtcbiAgICB0aGlzLmNwdVNwcml0ZS5zZXRPcmlnaW4oMC41NSwgMC45OSk7XG4gICAgdGhpcy5jcHVTcHJpdGUuc2V0U2NhbGUoMC42Nik7XG5cbiAgICAvLyBTdW1pLWluayBzY3JpYmJsZSBsYXllciBhbmNob3JlZCB0byBTdW1pcmUncyBmYWNlIChyZWRyYXduIG9ubHkgd2hlbiBzY3JpYmJsZXMgY2hhbmdlKVxuICAgIHRoaXMuY3B1RmFjZUlua0dmeCA9IHRoaXMuYWRkLmdyYXBoaWNzKCk7XG4gICAgdGhpcy5jcHVGYWNlSW5rR2Z4LnNldFZpc2libGUoZmFsc2UpO1xuXG4gICAgLy8gUmV1c2FibGUgcHJlLWJha2VkIHN3aW5nIGFyYyBzcHJpdGVzIChub3JtYWwgJiB1cHBlcilcbiAgICB0aGlzLnBsYXllclN3aW5nQXJjU3ByaXRlID0gdGhpcy5hZGQuaW1hZ2UodGhpcy5wbGF5ZXJYICsgNTIsIEdST1VORF9ZIC0gMTE4LCAnc3dpbmdfYXJjX3NpZGVfdGV4Jyk7XG4gICAgdGhpcy5wbGF5ZXJTd2luZ0FyY1Nwcml0ZS5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICB0aGlzLmNwdVN3aW5nQXJjU3ByaXRlID0gdGhpcy5hZGQuaW1hZ2UodGhpcy5jcHVYIC0gNTIsIEdST1VORF9ZIC0gMTE4LCAnc3dpbmdfYXJjX3NpZGVfdGV4Jyk7XG4gICAgdGhpcy5jcHVTd2luZ0FyY1Nwcml0ZS5zZXRGbGlwWCh0cnVlKTtcbiAgICB0aGlzLmNwdVN3aW5nQXJjU3ByaXRlLnNldFZpc2libGUoZmFsc2UpO1xuXG4gICAgLy8gU2h1dHRsZWNvY2sgKGhhbmUpXG4gICAgdGhpcy5oYW5lU3ByaXRlID0gdGhpcy5hZGQuaW1hZ2UodGhpcy5oYW5lWCwgdGhpcy5oYW5lWSwgJ2hhbmUnKTtcbiAgICB0aGlzLmhhbmVTcHJpdGUuc2V0U2NhbGUoMC4yNCk7XG4gICAgdGhpcy5oYW5lU3ByaXRlLnNldFZpc2libGUoZmFsc2UpO1xuXG4gICAgdGhpcy53b3JsZFJvb3QuYWRkKFtcbiAgICAgIHRoaXMucGxheWVyU3ByaXRlLFxuICAgICAgdGhpcy5wbGF5ZXJGYWNlSW5rR2Z4LFxuICAgICAgdGhpcy5jcHVTcHJpdGUsXG4gICAgICB0aGlzLmNwdUZhY2VJbmtHZngsXG4gICAgICB0aGlzLnBsYXllclN3aW5nQXJjU3ByaXRlLFxuICAgICAgdGhpcy5jcHVTd2luZ0FyY1Nwcml0ZSxcbiAgICAgIHRoaXMuaGFuZVNwcml0ZSxcbiAgICBdKTtcblxuICAgIC8vIENoYXJnZSBnYXVnZSBuZWFyIHBsYXllcidzIGZlZXQgKHB1cmUgR1BVIHJlY3RhbmdsZXMgKyBsYWJlbClcbiAgICB0aGlzLmNoYXJnZUNvbnRhaW5lciA9IHRoaXMuYWRkLmNvbnRhaW5lcih0aGlzLnBsYXllclgsIEdST1VORF9ZICsgMjgpO1xuICAgIGNvbnN0IGJhclcgPSAxMDQ7XG4gICAgY29uc3QgYmFySCA9IDEyO1xuICAgIHRoaXMuY2hhcmdlQmFyQmcgPSB0aGlzLmFkZC5yZWN0YW5nbGUoMCwgMCwgYmFyVyArIDQsIGJhckggKyA0LCAweDI2MTAwZCwgMC44OCk7XG4gICAgdGhpcy5jaGFyZ2VCYXJGaWxsID0gdGhpcy5hZGQucmVjdGFuZ2xlKC1iYXJXIC8gMiwgMCwgYmFyVywgYmFySCwgMHhmZmUwNjYsIDEpLnNldE9yaWdpbigwLCAwLjUpO1xuICAgIHRoaXMuY2hhcmdlQmFyRnJhbWUgPSB0aGlzLmFkZFxuICAgICAgLnJlY3RhbmdsZSgwLCAwLCBiYXJXICsgNCwgYmFySCArIDQpXG4gICAgICAuc2V0U3Ryb2tlU3R5bGUoMiwgMHhmZmRmODUsIDAuOTUpO1xuICAgIHRoaXMuY2hhcmdlTWF4TGFiZWwgPSB0aGlzLmFkZFxuICAgICAgLnRleHQoMCwgLTE2LCAnTUFYXHVGRjAxJywge1xuICAgICAgICBmb250RmFtaWx5OiBGT05UX0RJU1BMQVksXG4gICAgICAgIGZvbnRTaXplOiAnMTVweCcsXG4gICAgICAgIGZvbnRTdHlsZTogJ2JvbGQnLFxuICAgICAgICBjb2xvcjogJyNmZmU4NmInLFxuICAgICAgICBzdHJva2U6ICcjNWExMjBhJyxcbiAgICAgICAgc3Ryb2tlVGhpY2tuZXNzOiA0LFxuICAgICAgfSlcbiAgICAgIC5zZXRPcmlnaW4oMC41KTtcbiAgICB0aGlzLmNoYXJnZU1heExhYmVsLnNldFZpc2libGUoZmFsc2UpO1xuICAgIHRoaXMuY2hhcmdlQ29udGFpbmVyLmFkZChbXG4gICAgICB0aGlzLmNoYXJnZUJhckJnLFxuICAgICAgdGhpcy5jaGFyZ2VCYXJGaWxsLFxuICAgICAgdGhpcy5jaGFyZ2VCYXJGcmFtZSxcbiAgICAgIHRoaXMuY2hhcmdlTWF4TGFiZWwsXG4gICAgXSk7XG4gICAgdGhpcy5jaGFyZ2VDb250YWluZXIuc2V0VmlzaWJsZShmYWxzZSk7XG4gICAgdGhpcy53b3JsZFJvb3QuYWRkKHRoaXMuY2hhcmdlQ29udGFpbmVyKTtcblxuICAgIC8vIFByZS1hbGxvY2F0ZSBidXJzdCBwYXJ0aWNsZSBwb29sICh6ZXJvIEdDIGR1cmluZyBnYW1lcGxheSlcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IEJVUlNUX1BPT0xfU0laRTsgaSsrKSB7XG4gICAgICBjb25zdCBzcCA9IHRoaXMuYWRkLmltYWdlKDAsIDAsICdzcGFya190ZXgnKTtcbiAgICAgIHNwLnNldFZpc2libGUoZmFsc2UpO1xuICAgICAgdGhpcy53b3JsZFJvb3QuYWRkKHNwKTtcbiAgICAgIHRoaXMuYnVyc3RQb29sLnB1c2goe1xuICAgICAgICBzcHJpdGU6IHNwLFxuICAgICAgICBhY3RpdmU6IGZhbHNlLFxuICAgICAgICB2eDogMCxcbiAgICAgICAgdnk6IDAsXG4gICAgICAgIGdyYXZpdHk6IDM0MCxcbiAgICAgICAgbGlmZTogMCxcbiAgICAgICAgbWF4TGlmZTogMC40LFxuICAgICAgICBzdGFydFNjYWxlOiAxLFxuICAgICAgfSk7XG4gICAgfVxuXG4gICAgLy8gUHJlLWFsbG9jYXRlIGZsb2F0aW5nIGNhbGxvdXQgcG9vbCAoemVybyBIVE1MNSBjYW52YXMgY3JlYXRpb24gZHVyaW5nIGdhbWVwbGF5KVxuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgQ0FMTE9VVF9QT09MX1NJWkU7IGkrKykge1xuICAgICAgY29uc3QgdHh0ID0gdGhpcy5hZGRcbiAgICAgICAgLnRleHQoMCwgMCwgJ1x1MzBBQlx1MzBGQ1x1MzBGM1x1RkYwMScsIHtcbiAgICAgICAgICBmb250RmFtaWx5OiBGT05UX0RJU1BMQVksXG4gICAgICAgICAgZm9udFNpemU6ICcyNnB4JyxcbiAgICAgICAgICBmb250U3R5bGU6ICdib2xkJyxcbiAgICAgICAgICBjb2xvcjogJyNmZmY1ZGMnLFxuICAgICAgICAgIHN0cm9rZTogJyMzYTEyMGQnLFxuICAgICAgICAgIHN0cm9rZVRoaWNrbmVzczogNSxcbiAgICAgICAgfSlcbiAgICAgICAgLnNldE9yaWdpbigwLjUpXG4gICAgICAgIC5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICAgIHRoaXMud29ybGRSb290LmFkZCh0eHQpO1xuICAgICAgdGhpcy5jYWxsb3V0UG9vbC5wdXNoKHtcbiAgICAgICAgdGV4dDogdHh0LFxuICAgICAgICBhY3RpdmU6IGZhbHNlLFxuICAgICAgICB2eTogLTY1LFxuICAgICAgICBsaWZlOiAwLFxuICAgICAgICBtYXhMaWZlOiAwLjY1LFxuICAgICAgfSk7XG4gICAgfVxuXG4gICAgLy8gR2VudGxlIGRyaWZ0aW5nIE5ldyBZZWFyIHBsdW0gcGV0YWxzIGluIG1pZGdyb3VuZCBwbGFuZVxuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgMTI7IGkrKykge1xuICAgICAgY29uc3Qgc3AgPSB0aGlzLmFkZC5pbWFnZShcbiAgICAgICAgUGhhc2VyLk1hdGguQmV0d2VlbigwLCBXT1JMRF9XKSxcbiAgICAgICAgUGhhc2VyLk1hdGguQmV0d2VlbigwLCBXT1JMRF9IKSxcbiAgICAgICAgJ3BldGFsX3RleCdcbiAgICAgICk7XG4gICAgICBzcC5zZXRTY2FsZShQaGFzZXIuTWF0aC5GbG9hdEJldHdlZW4oMC40NSwgMC44KSk7XG4gICAgICBzcC5zZXRBbHBoYShQaGFzZXIuTWF0aC5GbG9hdEJldHdlZW4oMC40NSwgMC43OCkpO1xuICAgICAgdGhpcy53b3JsZFJvb3QuYWRkKHNwKTtcbiAgICAgIHRoaXMucGV0YWxzLnB1c2goe1xuICAgICAgICBzcHJpdGU6IHNwLFxuICAgICAgICB2eDogUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKC0yNiwgLTEwKSxcbiAgICAgICAgdnk6IFBoYXNlci5NYXRoLkZsb2F0QmV0d2VlbigxOCwgNDApLFxuICAgICAgICByb3RTcGVlZDogUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKC0xLjMsIDEuMyksXG4gICAgICAgIHN3YXlQaGFzZTogUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKDAsIE1hdGguUEkgKiAyKSxcbiAgICAgIH0pO1xuICAgIH1cblxuICAgIC8vIDQuIEZvcmVncm91bmQgUGFyYWxsYXggTGF5ZXIgKFx1OEZEMVx1NjY2RjogXHU2MjRCXHU1MjREXHUzMDZFXHU2ODg1XHUzMDZFXHU2NzlEXHUzMEZCXHU2M0QwXHU3MDZGXHUzMEZCXHU2N0Y1L1x1NzdGM1x1NzA2Rlx1N0M2MFx1MzBCN1x1MzBFQlx1MzBBOFx1MzBDM1x1MzBDOCArIFx1NTkyN1x1MzA0RFx1MzA4MVx1ODJCMVx1MzA3M1x1MzA4OSwgcGFyYWxsYXggPSAxLjMyKVxuICAgIHRoaXMuZmdMYXllciA9IHRoaXMuYWRkLmNvbnRhaW5lcigwLCAwKTtcbiAgICBjb25zdCBmZ1RpbGVXID0gMTYwMDtcbiAgICBjb25zdCBmZ1RpbGVIID0gODAwO1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgMzsgaSsrKSB7XG4gICAgICBjb25zdCBmeCA9IENFTlRFUl9YICsgKGkgLSAxKSAqIGZnVGlsZVc7XG4gICAgICBjb25zdCBmZ0ltZyA9IHRoaXMuYWRkLmltYWdlKGZ4LCAzNjUsICdiZ19mZ19zaWxob3VldHRlcycpO1xuICAgICAgZmdJbWcuc2V0RGlzcGxheVNpemUoZmdUaWxlVywgZmdUaWxlSCk7XG4gICAgICBmZ0ltZy5zZXRBbHBoYSgwLjkyKTtcbiAgICAgIHRoaXMuZmdMYXllci5hZGQoZmdJbWcpO1xuICAgICAgdGhpcy5mZ1NpbGhvdWV0dGVJbWFnZXMucHVzaChmZ0ltZyk7XG4gICAgfVxuXG4gICAgLy8gTGFyZ2VyIGZvcmVncm91bmQgcGV0YWxzIHN3ZWVwaW5nIHBhc3QgYXQgMS4zMnggcGFyYWxsYXggZm9yIHZpdmlkIDNEIGRlcHRoXG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCA2OyBpKyspIHtcbiAgICAgIGNvbnN0IHNwID0gdGhpcy5hZGQuaW1hZ2UoXG4gICAgICAgIFBoYXNlci5NYXRoLkJldHdlZW4oLTIwMCwgV09STERfVyArIDIwMCksXG4gICAgICAgIFBoYXNlci5NYXRoLkJldHdlZW4oMCwgV09STERfSCksXG4gICAgICAgICdwZXRhbF90ZXgnXG4gICAgICApO1xuICAgICAgc3Auc2V0U2NhbGUoUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKDEuMCwgMS40NSkpO1xuICAgICAgc3Auc2V0QWxwaGEoUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKDAuNTUsIDAuODUpKTtcbiAgICAgIHRoaXMuZmdMYXllci5hZGQoc3ApO1xuICAgICAgdGhpcy5mZ1BldGFscy5wdXNoKHtcbiAgICAgICAgc3ByaXRlOiBzcCxcbiAgICAgICAgdng6IFBoYXNlci5NYXRoLkZsb2F0QmV0d2VlbigtNDIsIC0yMiksXG4gICAgICAgIHZ5OiBQaGFzZXIuTWF0aC5GbG9hdEJldHdlZW4oMzAsIDU2KSxcbiAgICAgICAgcm90U3BlZWQ6IFBoYXNlci5NYXRoLkZsb2F0QmV0d2VlbigtMi4wLCAyLjApLFxuICAgICAgICBzd2F5UGhhc2U6IFBoYXNlci5NYXRoLkZsb2F0QmV0d2VlbigwLCBNYXRoLlBJICogMiksXG4gICAgICB9KTtcbiAgICB9XG4gICAgdGhpcy53b3JsZFJvb3QuYWRkKHRoaXMuZmdMYXllcik7XG4gIH1cblxuICBwcml2YXRlIGRyYXdDb3VydE1hcmtpbmdzKCk6IHZvaWQge1xuICAgIGNvbnN0IGcgPSB0aGlzLmNvdXJ0TWFya2luZ3M7XG4gICAgZy5jbGVhcigpO1xuICAgIGNvbnN0IGxlZnRFZGdlID0gUExBWUVSX01JTl9YIC0gNDU7XG4gICAgY29uc3QgcmlnaHRFZGdlID0gQ1BVX01BWF9YICsgNDU7XG5cbiAgICAvLyBDb3VydCBiYXNlbGluZSBhY3Jvc3MgZXhwYW5kZWQgY291cnR5YXJkXG4gICAgZy5saW5lU3R5bGUoMywgMHhmZmYzZGMsIDAuNik7XG4gICAgZy5saW5lQmV0d2VlbihsZWZ0RWRnZSwgR1JPVU5EX1kgKyA2LCByaWdodEVkZ2UsIEdST1VORF9ZICsgNik7XG5cbiAgICAvLyBTdWJ0bGUgYmFzZWxpbmUgZW5kLXRpY2tzIGFuZCBkaXN0YW5jZSBtYXJrZXJzIHNvIGhvcml6b250YWwgcGFuIHJlYWRzIGNyaXNwbHlcbiAgICBnLmxpbmVTdHlsZSgyLjUsIDB4ZmZmM2RjLCAwLjQ4KTtcbiAgICBnLmxpbmVCZXR3ZWVuKGxlZnRFZGdlLCBHUk9VTkRfWSAtIDIsIGxlZnRFZGdlLCBHUk9VTkRfWSArIDE0KTtcbiAgICBnLmxpbmVCZXR3ZWVuKHJpZ2h0RWRnZSwgR1JPVU5EX1kgLSAyLCByaWdodEVkZ2UsIEdST1VORF9ZICsgMTQpO1xuICAgIGZvciAobGV0IGR4ID0gMjgwOyBkeCA8PSA4NDA7IGR4ICs9IDI4MCkge1xuICAgICAgZy5saW5lU3R5bGUoMiwgMHhmZmU4YzIsIDAuMzUpO1xuICAgICAgZy5saW5lQmV0d2VlbihDRU5URVJfWCAtIGR4LCBHUk9VTkRfWSArIDEsIENFTlRFUl9YIC0gZHgsIEdST1VORF9ZICsgMTEpO1xuICAgICAgZy5saW5lQmV0d2VlbihDRU5URVJfWCArIGR4LCBHUk9VTkRfWSArIDEsIENFTlRFUl9YICsgZHgsIEdST1VORF9ZICsgMTEpO1xuICAgIH1cblxuICAgIC8vIEZlc3RpdmUgcmVkLWFuZC13aGl0ZSBjZW50ZXIgbWFya2VyIHBvc3RcbiAgICBnLmZpbGxTdHlsZSgweGQ5MzgyOSwgMC44OCk7XG4gICAgZy5maWxsUm91bmRlZFJlY3QoQ0VOVEVSX1ggLSA2LCBHUk9VTkRfWSAtIDE0LCAxMiwgMjgsIDQpO1xuICAgIGcuZmlsbFN0eWxlKDB4ZmZmOGVjLCAwLjk1KTtcbiAgICBnLmZpbGxSZWN0KENFTlRFUl9YIC0gNiwgR1JPVU5EX1kgLSA0LCAxMiwgOCk7XG4gIH1cblxuICBwcml2YXRlIGJ1aWxkSHVkKCk6IHZvaWQge1xuICAgIHRoaXMuaHVkQ29udGFpbmVyID0gdGhpcy5hZGQuY29udGFpbmVyKDAsIDApO1xuICAgIHRoaXMudWlSb290LmFkZCh0aGlzLmh1ZENvbnRhaW5lcik7XG5cbiAgICB0aGlzLmh1ZEJnID0gdGhpcy5hZGQuZ3JhcGhpY3MoKTtcbiAgICB0aGlzLmh1ZENvbnRhaW5lci5hZGQodGhpcy5odWRCZyk7XG5cbiAgICB0aGlzLmh1ZFBsYXllclBvcnRyYWl0ID0gdGhpcy5hZGQuaW1hZ2UoMCwgMCwgJ3BsYXllcl9wb3J0cmFpdCcpO1xuICAgIHRoaXMuaHVkQ3B1UG9ydHJhaXQgPSB0aGlzLmFkZC5pbWFnZSgwLCAwLCAnY3B1X3BvcnRyYWl0Jyk7XG4gICAgdGhpcy5odWRQbGF5ZXJJbmtHZnggPSB0aGlzLmFkZC5ncmFwaGljcygpO1xuICAgIHRoaXMuaHVkQ3B1SW5rR2Z4ID0gdGhpcy5hZGQuZ3JhcGhpY3MoKTtcblxuICAgIHRoaXMuaHVkUGxheWVyTmFtZSA9IHRoaXMuYWRkXG4gICAgICAudGV4dCgwLCAwLCAnXHUzMDQyXHUzMDRCXHUzMDZEJywge1xuICAgICAgICBmb250RmFtaWx5OiBGT05UX1VJLFxuICAgICAgICBmb250U2l6ZTogJzE1cHgnLFxuICAgICAgICBmb250U3R5bGU6ICdib2xkJyxcbiAgICAgICAgY29sb3I6ICcjZmZlOGQ2JyxcbiAgICAgIH0pXG4gICAgICAuc2V0T3JpZ2luKDAsIDAuNSk7XG5cbiAgICB0aGlzLmh1ZENwdU5hbWUgPSB0aGlzLmFkZFxuICAgICAgLnRleHQoMCwgMCwgJ1x1MzA1OVx1MzA3Rlx1MzA4QycsIHtcbiAgICAgICAgZm9udEZhbWlseTogRk9OVF9VSSxcbiAgICAgICAgZm9udFNpemU6ICcxNXB4JyxcbiAgICAgICAgZm9udFN0eWxlOiAnYm9sZCcsXG4gICAgICAgIGNvbG9yOiAnI2U1ZGNmZicsXG4gICAgICB9KVxuICAgICAgLnNldE9yaWdpbigxLCAwLjUpO1xuXG4gICAgdGhpcy5odWRQbGF5ZXJTY29yZVRleHQgPSB0aGlzLmFkZFxuICAgICAgLnRleHQoMCwgMCwgJzAnLCB7XG4gICAgICAgIGZvbnRGYW1pbHk6IEZPTlRfRElTUExBWSxcbiAgICAgICAgZm9udFNpemU6ICczMHB4JyxcbiAgICAgICAgZm9udFN0eWxlOiAnYm9sZCcsXG4gICAgICAgIGNvbG9yOiAnI2ZmZGY4NScsXG4gICAgICAgIHN0cm9rZTogJyMzYzE0MTAnLFxuICAgICAgICBzdHJva2VUaGlja25lc3M6IDQsXG4gICAgICB9KVxuICAgICAgLnNldE9yaWdpbigwLjUpO1xuXG4gICAgdGhpcy5odWRDcHVTY29yZVRleHQgPSB0aGlzLmFkZFxuICAgICAgLnRleHQoMCwgMCwgJzAnLCB7XG4gICAgICAgIGZvbnRGYW1pbHk6IEZPTlRfRElTUExBWSxcbiAgICAgICAgZm9udFNpemU6ICczMHB4JyxcbiAgICAgICAgZm9udFN0eWxlOiAnYm9sZCcsXG4gICAgICAgIGNvbG9yOiAnI2ZmZGY4NScsXG4gICAgICAgIHN0cm9rZTogJyMxZTE2M2EnLFxuICAgICAgICBzdHJva2VUaGlja25lc3M6IDQsXG4gICAgICB9KVxuICAgICAgLnNldE9yaWdpbigwLjUpO1xuXG4gICAgdGhpcy5odWRSb3VuZFRleHQgPSB0aGlzLmFkZFxuICAgICAgLnRleHQoMCwgMCwgJ1x1N0IyQzFcdTYyMjYgLyBcdTUxNjg1XHU2MjI2Jywge1xuICAgICAgICBmb250RmFtaWx5OiBGT05UX1VJLFxuICAgICAgICBmb250U2l6ZTogJzE1cHgnLFxuICAgICAgICBmb250U3R5bGU6ICdib2xkJyxcbiAgICAgICAgY29sb3I6ICcjZmZmNmUzJyxcbiAgICAgIH0pXG4gICAgICAuc2V0T3JpZ2luKDAuNSk7XG5cbiAgICB0aGlzLmh1ZFJhbGx5VGV4dCA9IHRoaXMuYWRkXG4gICAgICAudGV4dCgwLCAwLCAnXHUzMEU5XHUzMEVBXHUzMEZDIDAnLCB7XG4gICAgICAgIGZvbnRGYW1pbHk6IEZPTlRfVUksXG4gICAgICAgIGZvbnRTaXplOiAnMTNweCcsXG4gICAgICAgIGNvbG9yOiAnI2ZmZDk5NicsXG4gICAgICB9KVxuICAgICAgLnNldE9yaWdpbigwLjUpO1xuXG4gICAgdGhpcy5odWRIaW50QmcgPSB0aGlzLmFkZC5ncmFwaGljcygpO1xuICAgIHRoaXMuaHVkSGludFRleHQgPSB0aGlzLmFkZFxuICAgICAgLnRleHQoMCwgMCwgJycsIHtcbiAgICAgICAgZm9udEZhbWlseTogRk9OVF9VSSxcbiAgICAgICAgZm9udFNpemU6ICcxNHB4JyxcbiAgICAgICAgY29sb3I6ICcjZmZmNmU4JyxcbiAgICAgICAgYWxpZ246ICdjZW50ZXInLFxuICAgICAgfSlcbiAgICAgIC5zZXRPcmlnaW4oMC41KTtcblxuICAgIHRoaXMuaHVkQ29udGFpbmVyLmFkZChbXG4gICAgICB0aGlzLmh1ZFBsYXllclBvcnRyYWl0LFxuICAgICAgdGhpcy5odWRQbGF5ZXJJbmtHZngsXG4gICAgICB0aGlzLmh1ZENwdVBvcnRyYWl0LFxuICAgICAgdGhpcy5odWRDcHVJbmtHZngsXG4gICAgICB0aGlzLmh1ZFBsYXllck5hbWUsXG4gICAgICB0aGlzLmh1ZENwdU5hbWUsXG4gICAgICB0aGlzLmh1ZFBsYXllclNjb3JlVGV4dCxcbiAgICAgIHRoaXMuaHVkQ3B1U2NvcmVUZXh0LFxuICAgICAgdGhpcy5odWRSb3VuZFRleHQsXG4gICAgICB0aGlzLmh1ZFJhbGx5VGV4dCxcbiAgICAgIHRoaXMuaHVkSGludEJnLFxuICAgICAgdGhpcy5odWRIaW50VGV4dCxcbiAgICBdKTtcblxuICAgIC8vIE9mZi1zY3JlZW4gQ1BVIGluZGljYXRvciBiYWRnZSAoc2hvd24gYXQgc2NyZWVuIGVkZ2Ugd2hlbiBTdW1pcmUgaXMgb3V0c2lkZSBjYW1lcmEgdmlldylcbiAgICB0aGlzLmNwdU9mZnNjcmVlbkNvbnRhaW5lciA9IHRoaXMuYWRkLmNvbnRhaW5lcigwLCAwKTtcbiAgICB0aGlzLmNwdU9mZnNjcmVlbkJnID0gdGhpcy5hZGQuZ3JhcGhpY3MoKTtcbiAgICB0aGlzLmNwdU9mZnNjcmVlbkJnLmZpbGxTdHlsZSgweDJkMTg0NCwgMC45KTtcbiAgICB0aGlzLmNwdU9mZnNjcmVlbkJnLmZpbGxDaXJjbGUoMCwgMCwgMjYpO1xuICAgIHRoaXMuY3B1T2Zmc2NyZWVuQmcubGluZVN0eWxlKDMsIDB4ZmZkOTdkLCAxKTtcbiAgICB0aGlzLmNwdU9mZnNjcmVlbkJnLnN0cm9rZUNpcmNsZSgwLCAwLCAyNik7XG4gICAgdGhpcy5jcHVPZmZzY3JlZW5Qb3J0cmFpdCA9IHRoaXMuYWRkLmltYWdlKDAsIDAsICdjcHVfcG9ydHJhaXQnKTtcbiAgICB0aGlzLmNwdU9mZnNjcmVlblBvcnRyYWl0LnNldERpc3BsYXlTaXplKDQ0LCA0NCk7XG4gICAgdGhpcy5jcHVPZmZzY3JlZW5BcnJvdyA9IHRoaXMuYWRkXG4gICAgICAudGV4dCgzMCwgMCwgJ1x1MjVCNicsIHtcbiAgICAgICAgZm9udEZhbWlseTogRk9OVF9VSSxcbiAgICAgICAgZm9udFNpemU6ICcxOHB4JyxcbiAgICAgICAgZm9udFN0eWxlOiAnYm9sZCcsXG4gICAgICAgIGNvbG9yOiAnI2ZmZTQ3YScsXG4gICAgICAgIHN0cm9rZTogJyMyZDE4NDQnLFxuICAgICAgICBzdHJva2VUaGlja25lc3M6IDQsXG4gICAgICB9KVxuICAgICAgLnNldE9yaWdpbigwLjUpO1xuICAgIHRoaXMuY3B1T2Zmc2NyZWVuTGFiZWwgPSB0aGlzLmFkZFxuICAgICAgLnRleHQoMCwgMzQsICdcdTMwNTlcdTMwN0ZcdTMwOEMnLCB7XG4gICAgICAgIGZvbnRGYW1pbHk6IEZPTlRfVUksXG4gICAgICAgIGZvbnRTaXplOiAnMTJweCcsXG4gICAgICAgIGZvbnRTdHlsZTogJ2JvbGQnLFxuICAgICAgICBjb2xvcjogJyNlZmU1ZmYnLFxuICAgICAgICBzdHJva2U6ICcjMjQxMjM2JyxcbiAgICAgICAgc3Ryb2tlVGhpY2tuZXNzOiA0LFxuICAgICAgfSlcbiAgICAgIC5zZXRPcmlnaW4oMC41KTtcbiAgICB0aGlzLmNwdU9mZnNjcmVlbkNvbnRhaW5lci5hZGQoW1xuICAgICAgdGhpcy5jcHVPZmZzY3JlZW5CZyxcbiAgICAgIHRoaXMuY3B1T2Zmc2NyZWVuUG9ydHJhaXQsXG4gICAgICB0aGlzLmNwdU9mZnNjcmVlbkFycm93LFxuICAgICAgdGhpcy5jcHVPZmZzY3JlZW5MYWJlbCxcbiAgICBdKTtcbiAgICB0aGlzLmNwdU9mZnNjcmVlbkNvbnRhaW5lci5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICB0aGlzLnVpUm9vdC5hZGQodGhpcy5jcHVPZmZzY3JlZW5Db250YWluZXIpO1xuXG4gICAgLy8gT2ZmLXNjcmVlbiBoaWdoLWxvYiBzaHV0dGxlY29jayBpbmRpY2F0b3IgKHRvcCBlZGdlKVxuICAgIHRoaXMuaGFuZU9mZnNjcmVlbkNvbnRhaW5lciA9IHRoaXMuYWRkLmNvbnRhaW5lcigwLCAwKTtcbiAgICB0aGlzLmhhbmVPZmZzY3JlZW5CZyA9IHRoaXMuYWRkLmdyYXBoaWNzKCk7XG4gICAgdGhpcy5oYW5lT2Zmc2NyZWVuQmcuZmlsbFN0eWxlKDB4M2ExODE0LCAwLjg2KTtcbiAgICB0aGlzLmhhbmVPZmZzY3JlZW5CZy5maWxsQ2lyY2xlKDAsIDAsIDE4KTtcbiAgICB0aGlzLmhhbmVPZmZzY3JlZW5CZy5saW5lU3R5bGUoMi41LCAweDhlZjBmZiwgMSk7XG4gICAgdGhpcy5oYW5lT2Zmc2NyZWVuQmcuc3Ryb2tlQ2lyY2xlKDAsIDAsIDE4KTtcbiAgICB0aGlzLmhhbmVPZmZzY3JlZW5JY29uID0gdGhpcy5hZGQuaW1hZ2UoMCwgMCwgJ2hhbmUnKTtcbiAgICB0aGlzLmhhbmVPZmZzY3JlZW5JY29uLnNldFNjYWxlKDAuMTEpO1xuICAgIHRoaXMuaGFuZU9mZnNjcmVlbkNvbnRhaW5lci5hZGQoW3RoaXMuaGFuZU9mZnNjcmVlbkJnLCB0aGlzLmhhbmVPZmZzY3JlZW5JY29uXSk7XG4gICAgdGhpcy5oYW5lT2Zmc2NyZWVuQ29udGFpbmVyLnNldFZpc2libGUoZmFsc2UpO1xuICAgIHRoaXMudWlSb290LmFkZCh0aGlzLmhhbmVPZmZzY3JlZW5Db250YWluZXIpO1xuXG4gICAgLy8gTXV0ZSB0b2dnbGUgYnV0dG9uICh0b3AtcmlnaHQpXG4gICAgdGhpcy5tdXRlQnRuQ29udGFpbmVyID0gdGhpcy5hZGQuY29udGFpbmVyKDAsIDApO1xuICAgIHRoaXMubXV0ZUJ0bkJnID0gdGhpcy5hZGQuZ3JhcGhpY3MoKTtcbiAgICB0aGlzLm11dGVCdG5UZXh0ID0gdGhpcy5hZGRcbiAgICAgIC50ZXh0KDAsIDAsICdcdTk3RjNPTicsIHtcbiAgICAgICAgZm9udEZhbWlseTogRk9OVF9VSSxcbiAgICAgICAgZm9udFNpemU6ICcxM3B4JyxcbiAgICAgICAgZm9udFN0eWxlOiAnYm9sZCcsXG4gICAgICAgIGNvbG9yOiAnI2ZmZThiOCcsXG4gICAgICB9KVxuICAgICAgLnNldE9yaWdpbigwLjUpO1xuICAgIHRoaXMubXV0ZUJ0bkNvbnRhaW5lci5hZGQoW3RoaXMubXV0ZUJ0bkJnLCB0aGlzLm11dGVCdG5UZXh0XSk7XG4gICAgdGhpcy51aVJvb3QuYWRkKHRoaXMubXV0ZUJ0bkNvbnRhaW5lcik7XG5cbiAgICAvLyBUb3VjaCBOb3JtYWwgU3dpbmcgQnV0dG9uIChib3R0b20tcmlnaHQpXG4gICAgdGhpcy50b3VjaFN3aW5nQ29udGFpbmVyID0gdGhpcy5hZGQuY29udGFpbmVyKDAsIDApO1xuICAgIHRoaXMudG91Y2hTd2luZ0JnID0gdGhpcy5hZGQuZ3JhcGhpY3MoKTtcbiAgICB0aGlzLnRvdWNoU3dpbmdUZXh0ID0gdGhpcy5hZGRcbiAgICAgIC50ZXh0KDAsIDAsICdcdTYyNTNcdTMwNjRcdUZGMDFcXG4oXHU5NTc3XHU2MkJDXHUzMDU3KScsIHtcbiAgICAgICAgZm9udEZhbWlseTogRk9OVF9ESVNQTEFZLFxuICAgICAgICBmb250U2l6ZTogJzE2cHgnLFxuICAgICAgICBmb250U3R5bGU6ICdib2xkJyxcbiAgICAgICAgY29sb3I6ICcjZmZmOWVlJyxcbiAgICAgICAgc3Ryb2tlOiAnIzVhMTYxMCcsXG4gICAgICAgIHN0cm9rZVRoaWNrbmVzczogNCxcbiAgICAgICAgYWxpZ246ICdjZW50ZXInLFxuICAgICAgfSlcbiAgICAgIC5zZXRPcmlnaW4oMC41KTtcbiAgICB0aGlzLnRvdWNoU3dpbmdDb250YWluZXIuYWRkKFt0aGlzLnRvdWNoU3dpbmdCZywgdGhpcy50b3VjaFN3aW5nVGV4dF0pO1xuICAgIHRoaXMudWlSb290LmFkZCh0aGlzLnRvdWNoU3dpbmdDb250YWluZXIpO1xuXG4gICAgLy8gVG91Y2ggVXBwZXIgTG9iIEJ1dHRvbiAobGVmdCBvZiBub3JtYWwgc3dpbmcgYnV0dG9uKVxuICAgIHRoaXMudG91Y2hVcHBlckNvbnRhaW5lciA9IHRoaXMuYWRkLmNvbnRhaW5lcigwLCAwKTtcbiAgICB0aGlzLnRvdWNoVXBwZXJCZyA9IHRoaXMuYWRkLmdyYXBoaWNzKCk7XG4gICAgdGhpcy50b3VjaFVwcGVyVGV4dCA9IHRoaXMuYWRkXG4gICAgICAudGV4dCgwLCAwLCAnXHUzMDU5XHUzMDRGXHUzMDQ0XFxuXHU0RTBBXHUzMDUyJywge1xuICAgICAgICBmb250RmFtaWx5OiBGT05UX0RJU1BMQVksXG4gICAgICAgIGZvbnRTaXplOiAnMTVweCcsXG4gICAgICAgIGZvbnRTdHlsZTogJ2JvbGQnLFxuICAgICAgICBjb2xvcjogJyNlZWY5ZmYnLFxuICAgICAgICBzdHJva2U6ICcjMTYzNDRhJyxcbiAgICAgICAgc3Ryb2tlVGhpY2tuZXNzOiA0LFxuICAgICAgICBhbGlnbjogJ2NlbnRlcicsXG4gICAgICB9KVxuICAgICAgLnNldE9yaWdpbigwLjUpO1xuICAgIHRoaXMudG91Y2hVcHBlckNvbnRhaW5lci5hZGQoW3RoaXMudG91Y2hVcHBlckJnLCB0aGlzLnRvdWNoVXBwZXJUZXh0XSk7XG4gICAgdGhpcy51aVJvb3QuYWRkKHRoaXMudG91Y2hVcHBlckNvbnRhaW5lcik7XG5cbiAgICAvLyBQb2ludGVyIGNsaWNrcyBvbiBIVUQgJiBvdmVybGF5IGJ1dHRvbnNcbiAgICB0aGlzLmlucHV0Lm9uKCdwb2ludGVyZG93bicsIChwOiBQaGFzZXIuSW5wdXQuUG9pbnRlcikgPT4ge1xuICAgICAgaWYgKHRoaXMubXV0ZUJ0blJlY3QuY29udGFpbnMocC54LCBwLnkpKSB7XG4gICAgICAgIHRoaXMuYXVkaW8udW5sb2NrKCk7XG4gICAgICAgIGNvbnN0IG11dGVkID0gdGhpcy5hdWRpby50b2dnbGVNdXRlKCk7XG4gICAgICAgIHRoaXMubXV0ZUJ0blRleHQuc2V0VGV4dChtdXRlZCA/ICdcdTk3RjNPRkYnIDogJ1x1OTdGM09OJyk7XG4gICAgICAgIHJldHVybjtcbiAgICAgIH1cblxuICAgICAgaWYgKHRoaXMuc2NyZWVuID09PSAncGxheWluZycgJiYgdGhpcy50b3VjaFN3aW5nQ29udGFpbmVyLnZpc2libGUpIHtcbiAgICAgICAgaWYgKHRoaXMudG91Y2hTd2luZ1JlY3QuY29udGFpbnMocC54LCBwLnkpKSB7XG4gICAgICAgICAgdGhpcy50b3VjaFN3aW5nUG9pbnRlcklkID0gcC5pZDtcbiAgICAgICAgICB0aGlzLmlucHV0TWdyLnN0YXJ0VG91Y2hCdXR0b25Ib2xkKCdub3JtYWwnKTtcbiAgICAgICAgICByZXR1cm47XG4gICAgICAgIH1cbiAgICAgICAgaWYgKHRoaXMudG91Y2hVcHBlclJlY3QuY29udGFpbnMocC54LCBwLnkpKSB7XG4gICAgICAgICAgdGhpcy50b3VjaFVwcGVyUG9pbnRlcklkID0gcC5pZDtcbiAgICAgICAgICB0aGlzLmlucHV0TWdyLnN0YXJ0VG91Y2hCdXR0b25Ib2xkKCd1cHBlcicpO1xuICAgICAgICAgIHJldHVybjtcbiAgICAgICAgfVxuICAgICAgfVxuXG4gICAgICBpZiAodGhpcy5zY3JlZW4gPT09ICd0aXRsZScpIHtcbiAgICAgICAgZm9yIChjb25zdCBkaWZmIG9mIERJRkZJQ1VMVFlfT1JERVIpIHtcbiAgICAgICAgICBpZiAodGhpcy50aXRsZURpZmZCdG5SZWN0c1tkaWZmXS5jb250YWlucyhwLngsIHAueSkpIHtcbiAgICAgICAgICAgIHRoaXMuYXVkaW8udW5sb2NrKCk7XG4gICAgICAgICAgICB0aGlzLnNldERpZmZpY3VsdHkoZGlmZik7XG4gICAgICAgICAgICB0aGlzLmF1ZGlvLnBsYXlVaUNsaWNrKCk7XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuICAgICAgICB9XG4gICAgICAgIGlmICh0aGlzLnRpdGxlU3RhcnRCdG5SZWN0LmNvbnRhaW5zKHAueCwgcC55KSkge1xuICAgICAgICAgIHRoaXMuYXVkaW8udW5sb2NrKCk7XG4gICAgICAgICAgdGhpcy5hdWRpby5wbGF5VWlDbGljaygpO1xuICAgICAgICAgIHRoaXMuc3RhcnRNYXRjaCgpO1xuICAgICAgICAgIHJldHVybjtcbiAgICAgICAgfVxuICAgICAgfVxuXG4gICAgICBpZiAodGhpcy5zY3JlZW4gPT09ICdnYW1lb3ZlcicpIHtcbiAgICAgICAgaWYgKHRoaXMucmVzdWx0UmVwbGF5QnRuUmVjdC5jb250YWlucyhwLngsIHAueSkpIHtcbiAgICAgICAgICB0aGlzLmF1ZGlvLnVubG9jaygpO1xuICAgICAgICAgIHRoaXMuYXVkaW8ucGxheVVpQ2xpY2soKTtcbiAgICAgICAgICB0aGlzLnN0YXJ0TWF0Y2goKTtcbiAgICAgICAgICByZXR1cm47XG4gICAgICAgIH1cbiAgICAgICAgaWYgKHRoaXMucmVzdWx0VGl0bGVCdG5SZWN0LmNvbnRhaW5zKHAueCwgcC55KSkge1xuICAgICAgICAgIHRoaXMuYXVkaW8udW5sb2NrKCk7XG4gICAgICAgICAgdGhpcy5hdWRpby5wbGF5VWlDbGljaygpO1xuICAgICAgICAgIHRoaXMuc2V0U2NyZWVuKCd0aXRsZScpO1xuICAgICAgICAgIHJldHVybjtcbiAgICAgICAgfVxuICAgICAgfVxuXG4gICAgICBpZiAodGhpcy5zY3JlZW4gPT09ICdwZW5hbHR5JyAmJiB0aGlzLnBlbmFsdHlEb25lKSB7XG4gICAgICAgIHRoaXMuYXVkaW8ucGxheVVpQ2xpY2soKTtcbiAgICAgICAgdGhpcy5hZHZhbmNlQWZ0ZXJQZW5hbHR5KCk7XG4gICAgICB9XG4gICAgfSk7XG5cbiAgICB0aGlzLmlucHV0Lm9uKCdwb2ludGVydXAnLCAocDogUGhhc2VyLklucHV0LlBvaW50ZXIpID0+IHtcbiAgICAgIGlmICh0aGlzLnRvdWNoU3dpbmdQb2ludGVySWQgPT09IHAuaWQpIHtcbiAgICAgICAgdGhpcy50b3VjaFN3aW5nUG9pbnRlcklkID0gbnVsbDtcbiAgICAgICAgdGhpcy5pbnB1dE1nci5lbmRUb3VjaEJ1dHRvbkhvbGQoJ25vcm1hbCcpO1xuICAgICAgfVxuICAgICAgaWYgKHRoaXMudG91Y2hVcHBlclBvaW50ZXJJZCA9PT0gcC5pZCkge1xuICAgICAgICB0aGlzLnRvdWNoVXBwZXJQb2ludGVySWQgPSBudWxsO1xuICAgICAgICB0aGlzLmlucHV0TWdyLmVuZFRvdWNoQnV0dG9uSG9sZCgndXBwZXInKTtcbiAgICAgIH1cbiAgICB9KTtcbiAgfVxuXG4gIHByaXZhdGUgYnVpbGRCYW5uZXIoKTogdm9pZCB7XG4gICAgdGhpcy5iYW5uZXJDb250YWluZXIgPSB0aGlzLmFkZC5jb250YWluZXIoMCwgMCk7XG4gICAgdGhpcy5iYW5uZXJCZyA9IHRoaXMuYWRkLmdyYXBoaWNzKCk7XG4gICAgdGhpcy5iYW5uZXJUZXh0ID0gdGhpcy5hZGRcbiAgICAgIC50ZXh0KDAsIDAsICcnLCB7XG4gICAgICAgIGZvbnRGYW1pbHk6IEZPTlRfRElTUExBWSxcbiAgICAgICAgZm9udFNpemU6ICczNnB4JyxcbiAgICAgICAgZm9udFN0eWxlOiAnYm9sZCcsXG4gICAgICAgIGNvbG9yOiAnI2ZmZjllZCcsXG4gICAgICAgIHN0cm9rZTogJyM1ZTE0MTAnLFxuICAgICAgICBzdHJva2VUaGlja25lc3M6IDYsXG4gICAgICAgIGFsaWduOiAnY2VudGVyJyxcbiAgICAgIH0pXG4gICAgICAuc2V0T3JpZ2luKDAuNSk7XG4gICAgdGhpcy5iYW5uZXJDb250YWluZXIuYWRkKFt0aGlzLmJhbm5lckJnLCB0aGlzLmJhbm5lclRleHRdKTtcbiAgICB0aGlzLmJhbm5lckNvbnRhaW5lci5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICB0aGlzLnVpUm9vdC5hZGQodGhpcy5iYW5uZXJDb250YWluZXIpO1xuICB9XG5cbiAgcHJpdmF0ZSBidWlsZFRpdGxlT3ZlcmxheSgpOiB2b2lkIHtcbiAgICB0aGlzLnRpdGxlQ29udGFpbmVyID0gdGhpcy5hZGQuY29udGFpbmVyKDAsIDApO1xuICAgIHRoaXMudWlSb290LmFkZCh0aGlzLnRpdGxlQ29udGFpbmVyKTtcbiAgfVxuXG4gIHB1YmxpYyBzZXREaWZmaWN1bHR5KGRpZmY6IERpZmZpY3VsdHkpOiB2b2lkIHtcbiAgICBpZiAodGhpcy5kaWZmaWN1bHR5ID09PSBkaWZmKSByZXR1cm47XG4gICAgdGhpcy5kaWZmaWN1bHR5ID0gZGlmZjtcbiAgICBpZiAodGhpcy5zY3JlZW4gPT09ICd0aXRsZScpIHtcbiAgICAgIHRoaXMucmVidWlsZFRpdGxlT3ZlcmxheSh0aGlzLnNjYWxlLndpZHRoLCB0aGlzLnNjYWxlLmhlaWdodCk7XG4gICAgfVxuICAgIHRoaXMudXBkYXRlSHVkVGV4dHMoKTtcbiAgfVxuXG4gIHByaXZhdGUgcmVidWlsZFRpdGxlT3ZlcmxheSh3OiBudW1iZXIsIGg6IG51bWJlcik6IHZvaWQge1xuICAgIGNvbnN0IHJ3ID0gTWF0aC5yb3VuZCh3KTtcbiAgICBjb25zdCByaCA9IE1hdGgucm91bmQoaCk7XG4gICAgY29uc3QgbGF5b3V0S2V5ID0gYCR7cnd9eCR7cmh9OiR7dGhpcy5kaWZmaWN1bHR5fWA7XG4gICAgaWYgKHRoaXMubGFzdFRpdGxlTGF5b3V0S2V5ID09PSBsYXlvdXRLZXkgJiYgdGhpcy50aXRsZUNvbnRhaW5lci5sZW5ndGggPiAwKSB7XG4gICAgICByZXR1cm47XG4gICAgfVxuICAgIHRoaXMubGFzdFRpdGxlTGF5b3V0S2V5ID0gbGF5b3V0S2V5O1xuICAgIHRoaXMudGl0bGVDb250YWluZXIucmVtb3ZlQWxsKHRydWUpO1xuICAgIGNvbnN0IGlzTmFycm93ID0gcncgPCA1NjA7XG4gICAgY29uc3QgaXNTaG9ydCA9IHJoIDwgNDgwO1xuXG4gICAgY29uc3QgYmFja2Ryb3AgPSB0aGlzLmFkZC5ncmFwaGljcygpO1xuICAgIGJhY2tkcm9wLmZpbGxTdHlsZSgweDFmMGUwYSwgMC4zNik7XG4gICAgYmFja2Ryb3AuZmlsbFJlY3QoMCwgMCwgcncsIHJoKTtcbiAgICB0aGlzLnRpdGxlQ29udGFpbmVyLmFkZChiYWNrZHJvcCk7XG5cbiAgICBjb25zdCBjYXJkVyA9IE1hdGgucm91bmQoTWF0aC5taW4ocncgLSAyOCwgaXNOYXJyb3cgPyAzNjQgOiA1OTApKTtcbiAgICBjb25zdCBjYXJkSCA9IE1hdGgucm91bmQoaXNTaG9ydCA/IE1hdGgubWluKHJoIC0gMTgsIDM2MCkgOiBpc05hcnJvdyA/IDQ3MCA6IDQ0OCk7XG4gICAgY29uc3QgY3ggPSBNYXRoLnJvdW5kKHJ3IC8gMik7XG4gICAgY29uc3QgY3kgPSBNYXRoLnJvdW5kKHJoIC8gMik7XG4gICAgY29uc3QgdG9wWSA9IE1hdGgucm91bmQoY3kgLSBjYXJkSCAvIDIpO1xuXG4gICAgY29uc3QgY2FyZCA9IHRoaXMuYWRkLmdyYXBoaWNzKCk7XG4gICAgY2FyZC5maWxsU3R5bGUoMHgzYTE0MTEsIDAuOTMpO1xuICAgIGNhcmQuZmlsbFJvdW5kZWRSZWN0KGN4IC0gY2FyZFcgLyAyLCB0b3BZLCBjYXJkVywgY2FyZEgsIDIwKTtcbiAgICBjYXJkLmxpbmVTdHlsZSg0LCAweGU4Yjk1NCwgMSk7XG4gICAgY2FyZC5zdHJva2VSb3VuZGVkUmVjdChjeCAtIGNhcmRXIC8gMiwgdG9wWSwgY2FyZFcsIGNhcmRILCAyMCk7XG4gICAgY2FyZC5saW5lU3R5bGUoMS41LCAweGZmZjBjOCwgMC40NSk7XG4gICAgY2FyZC5zdHJva2VSb3VuZGVkUmVjdChjeCAtIGNhcmRXIC8gMiArIDgsIHRvcFkgKyA4LCBjYXJkVyAtIDE2LCBjYXJkSCAtIDE2LCAxNCk7XG4gICAgdGhpcy50aXRsZUNvbnRhaW5lci5hZGQoY2FyZCk7XG5cbiAgICBjb25zdCBiYWRnZVkgPSB0b3BZICsgKGlzU2hvcnQgPyAyMiA6IDMwKTtcbiAgICBjb25zdCBiYWRnZSA9IHRoaXMuYWRkXG4gICAgICAudGV4dChjeCwgYmFkZ2VZLCAnXHVEODNDXHVERjhEIFx1MzA0QVx1NkI2M1x1NjcwOCBcdTRFOTRcdTY3MkNcdTUyRERcdThDQTAgXHVEODNDXHVERjhEJywge1xuICAgICAgICBmb250RmFtaWx5OiBGT05UX1VJLFxuICAgICAgICBmb250U2l6ZTogaXNTaG9ydCA/ICcxM3B4JyA6ICcxNXB4JyxcbiAgICAgICAgZm9udFN0eWxlOiAnYm9sZCcsXG4gICAgICAgIGNvbG9yOiAnI2ZmZDk3ZCcsXG4gICAgICB9KVxuICAgICAgLnNldE9yaWdpbigwLjUpO1xuXG4gICAgY29uc3QgdGl0bGVTaXplID0gaXNOYXJyb3cgPyAnMzBweCcgOiBpc1Nob3J0ID8gJzMycHgnIDogJzQycHgnO1xuICAgIGNvbnN0IHRpdGxlVGV4dCA9IHRoaXMuYWRkXG4gICAgICAudGV4dChjeCwgYmFkZ2VZICsgKGlzU2hvcnQgPyAzMiA6IDQ0KSwgJ1x1NjVCMFx1NjYyNVx1RkYwMVx1NThBOFx1NTg1N1x1MzA4QVx1N0ZCRFx1NUI1MFx1Njc3RicsIHtcbiAgICAgICAgZm9udEZhbWlseTogRk9OVF9ESVNQTEFZLFxuICAgICAgICBmb250U2l6ZTogdGl0bGVTaXplLFxuICAgICAgICBmb250U3R5bGU6ICdib2xkJyxcbiAgICAgICAgY29sb3I6ICcjZmZmOWVkJyxcbiAgICAgICAgc3Ryb2tlOiAnIzhhMWMxNCcsXG4gICAgICAgIHN0cm9rZVRoaWNrbmVzczogNixcbiAgICAgIH0pXG4gICAgICAuc2V0T3JpZ2luKDAuNSk7XG5cbiAgICBjb25zdCBzdWJUZXh0ID0gdGhpcy5hZGRcbiAgICAgIC50ZXh0KFxuICAgICAgICBjeCxcbiAgICAgICAgYmFkZ2VZICsgKGlzU2hvcnQgPyA2NCA6IDg4KSxcbiAgICAgICAgJ1x1N0ZCRFx1MzA5Mlx1NjI1M1x1MzA2MVx1OEZENFx1MzA1N1x1MzA2Nlx1RkYxNVx1NjcyQ1x1NTJERFx1OENBMFx1RkYwMVx1OENBMFx1MzA1MVx1MzA4Qlx1MzA2OFx1OTg1NFx1MzA2Qlx1NThBOFx1MzA2N1x1ODQzRFx1NjZGOFx1MzA0RFx1RkYwMVx1RkYxRicsXG4gICAgICAgIHtcbiAgICAgICAgICBmb250RmFtaWx5OiBGT05UX1VJLFxuICAgICAgICAgIGZvbnRTaXplOiBpc05hcnJvdyA/ICcxM3B4JyA6ICcxNXB4JyxcbiAgICAgICAgICBjb2xvcjogJyNmZmU5Y2MnLFxuICAgICAgICAgIGFsaWduOiAnY2VudGVyJyxcbiAgICAgICAgfVxuICAgICAgKVxuICAgICAgLnNldE9yaWdpbigwLjUpO1xuXG4gICAgdGhpcy50aXRsZUNvbnRhaW5lci5hZGQoW2JhZGdlLCB0aXRsZVRleHQsIHN1YlRleHRdKTtcblxuICAgIC8vIDMtdGllciBEaWZmaWN1bHR5IFNlbGVjdG9yIGFib3ZlIFN0YXJ0IENUQVxuICAgIGNvbnN0IGRpZmZMYWJlbFkgPSBiYWRnZVkgKyAoaXNTaG9ydCA/IDkyIDogMTI0KTtcbiAgICBjb25zdCBkaWZmSGVhZGVyID0gdGhpcy5hZGRcbiAgICAgIC50ZXh0KGN4LCBkaWZmTGFiZWxZLCBgXHU5NkUzXHU2NjEzXHU1RUE2XHVGRjFBJHtESUZGSUNVTFRZX0NPTkZJR1NbdGhpcy5kaWZmaWN1bHR5XS5kZXNjfWAsIHtcbiAgICAgICAgZm9udEZhbWlseTogRk9OVF9VSSxcbiAgICAgICAgZm9udFNpemU6IGlzU2hvcnQgPyAnMTJweCcgOiAnMTRweCcsXG4gICAgICAgIGZvbnRTdHlsZTogJ2JvbGQnLFxuICAgICAgICBjb2xvcjogJyNmZmRmOGEnLFxuICAgICAgfSlcbiAgICAgIC5zZXRPcmlnaW4oMC41KTtcbiAgICB0aGlzLnRpdGxlQ29udGFpbmVyLmFkZChkaWZmSGVhZGVyKTtcblxuICAgIGNvbnN0IGRpZmZCdG5HYXAgPSBpc05hcnJvdyA/IDggOiAxNDtcbiAgICBjb25zdCBkaWZmVG90YWxXID0gTWF0aC5taW4oY2FyZFcgLSA0NCwgaXNOYXJyb3cgPyAzMjAgOiA0MjApO1xuICAgIGNvbnN0IGRpZmZCdG5XID0gKGRpZmZUb3RhbFcgLSBkaWZmQnRuR2FwICogMikgLyAzO1xuICAgIGNvbnN0IGRpZmZCdG5IID0gaXNTaG9ydCA/IDM4IDogNDQ7XG4gICAgY29uc3QgZGlmZkJ0blkgPSBkaWZmTGFiZWxZICsgKGlzU2hvcnQgPyAzMiA6IDM4KTtcblxuICAgIGNvbnN0IGRpZmZHZnggPSB0aGlzLmFkZC5ncmFwaGljcygpO1xuICAgIHRoaXMudGl0bGVDb250YWluZXIuYWRkKGRpZmZHZngpO1xuXG4gICAgRElGRklDVUxUWV9PUkRFUi5mb3JFYWNoKChkaWZmLCBpZHgpID0+IHtcbiAgICAgIGNvbnN0IGNmZyA9IERJRkZJQ1VMVFlfQ09ORklHU1tkaWZmXTtcbiAgICAgIGNvbnN0IGJ4ID0gY3ggLSBkaWZmVG90YWxXIC8gMiArIGlkeCAqIChkaWZmQnRuVyArIGRpZmZCdG5HYXApICsgZGlmZkJ0blcgLyAyO1xuICAgICAgY29uc3Qgc2VsZWN0ZWQgPSB0aGlzLmRpZmZpY3VsdHkgPT09IGRpZmY7XG5cbiAgICAgIHRoaXMudGl0bGVEaWZmQnRuUmVjdHNbZGlmZl0uc2V0VG8oYnggLSBkaWZmQnRuVyAvIDIsIGRpZmZCdG5ZIC0gZGlmZkJ0bkggLyAyLCBkaWZmQnRuVywgZGlmZkJ0bkgpO1xuXG4gICAgICBpZiAoc2VsZWN0ZWQpIHtcbiAgICAgICAgY29uc3QgZmlsbENvbCA9IGRpZmYgPT09ICdlYXN5JyA/IDB4MmU4YjU3IDogZGlmZiA9PT0gJ25vcm1hbCcgPyAweGQ5NmIxZiA6IDB4YjgxZDI0O1xuICAgICAgICBkaWZmR2Z4LmZpbGxTdHlsZShmaWxsQ29sLCAxKTtcbiAgICAgICAgZGlmZkdmeC5maWxsUm91bmRlZFJlY3QoYnggLSBkaWZmQnRuVyAvIDIsIGRpZmZCdG5ZIC0gZGlmZkJ0bkggLyAyLCBkaWZmQnRuVywgZGlmZkJ0bkgsIDEwKTtcbiAgICAgICAgZGlmZkdmeC5saW5lU3R5bGUoMywgMHhmZmU0ODQsIDEpO1xuICAgICAgICBkaWZmR2Z4LnN0cm9rZVJvdW5kZWRSZWN0KGJ4IC0gZGlmZkJ0blcgLyAyLCBkaWZmQnRuWSAtIGRpZmZCdG5IIC8gMiwgZGlmZkJ0blcsIGRpZmZCdG5ILCAxMCk7XG4gICAgICB9IGVsc2Uge1xuICAgICAgICBkaWZmR2Z4LmZpbGxTdHlsZSgweDI2MGQwYiwgMC44NSk7XG4gICAgICAgIGRpZmZHZnguZmlsbFJvdW5kZWRSZWN0KGJ4IC0gZGlmZkJ0blcgLyAyLCBkaWZmQnRuWSAtIGRpZmZCdG5IIC8gMiwgZGlmZkJ0blcsIGRpZmZCdG5ILCAxMCk7XG4gICAgICAgIGRpZmZHZngubGluZVN0eWxlKDEuNSwgMHhhODgyNDYsIDAuNyk7XG4gICAgICAgIGRpZmZHZnguc3Ryb2tlUm91bmRlZFJlY3QoYnggLSBkaWZmQnRuVyAvIDIsIGRpZmZCdG5ZIC0gZGlmZkJ0bkggLyAyLCBkaWZmQnRuVywgZGlmZkJ0bkgsIDEwKTtcbiAgICAgIH1cblxuICAgICAgY29uc3QgbGJsID0gdGhpcy5hZGRcbiAgICAgICAgLnRleHQoYngsIGRpZmZCdG5ZLCBjZmcubGFiZWwsIHtcbiAgICAgICAgICBmb250RmFtaWx5OiBGT05UX1VJLFxuICAgICAgICAgIGZvbnRTaXplOiBpc05hcnJvdyA/ICcxNHB4JyA6ICcxNnB4JyxcbiAgICAgICAgICBmb250U3R5bGU6ICdib2xkJyxcbiAgICAgICAgICBjb2xvcjogc2VsZWN0ZWQgPyAnI2ZmZmRmNScgOiAnI2NjYjI5NicsXG4gICAgICAgIH0pXG4gICAgICAgIC5zZXRPcmlnaW4oMC41KTtcbiAgICAgIHRoaXMudGl0bGVDb250YWluZXIuYWRkKGxibCk7XG4gICAgfSk7XG5cbiAgICAvLyBTdGFydCBDVEEgYnV0dG9uXG4gICAgY29uc3QgYnRuVyA9IE1hdGgubWluKGNhcmRXIC0gNTYsIDI2MCk7XG4gICAgY29uc3QgYnRuSCA9IGlzU2hvcnQgPyA0OCA6IDU4O1xuICAgIGNvbnN0IGJ0blkgPSBkaWZmQnRuWSArIChpc1Nob3J0ID8gNTYgOiA2OCk7XG4gICAgdGhpcy50aXRsZVN0YXJ0QnRuUmVjdC5zZXRUbyhjeCAtIGJ0blcgLyAyLCBidG5ZIC0gYnRuSCAvIDIsIGJ0blcsIGJ0bkgpO1xuXG4gICAgY29uc3QgYnRuR2Z4ID0gdGhpcy5hZGQuZ3JhcGhpY3MoKTtcbiAgICBidG5HZnguZmlsbFN0eWxlKDB4ZDkzODI5LCAxKTtcbiAgICBidG5HZnguZmlsbFJvdW5kZWRSZWN0KGN4IC0gYnRuVyAvIDIsIGJ0blkgLSBidG5IIC8gMiwgYnRuVywgYnRuSCwgMTQpO1xuICAgIGJ0bkdmeC5saW5lU3R5bGUoMywgMHhmZmUwOGEsIDEpO1xuICAgIGJ0bkdmeC5zdHJva2VSb3VuZGVkUmVjdChjeCAtIGJ0blcgLyAyLCBidG5ZIC0gYnRuSCAvIDIsIGJ0blcsIGJ0bkgsIDE0KTtcblxuICAgIGNvbnN0IGJ0bkxhYmVsID0gdGhpcy5hZGRcbiAgICAgIC50ZXh0KGN4LCBidG5ZLCAnXHU1MkREXHU4Q0EwXHU5NThCXHU1OUNCXHVGRjAxJywge1xuICAgICAgICBmb250RmFtaWx5OiBGT05UX0RJU1BMQVksXG4gICAgICAgIGZvbnRTaXplOiBpc1Nob3J0ID8gJzIzcHgnIDogJzI3cHgnLFxuICAgICAgICBmb250U3R5bGU6ICdib2xkJyxcbiAgICAgICAgY29sb3I6ICcjZmZmZGY3JyxcbiAgICAgICAgc3Ryb2tlOiAnIzVlMTIwZCcsXG4gICAgICAgIHN0cm9rZVRoaWNrbmVzczogNCxcbiAgICAgIH0pXG4gICAgICAuc2V0T3JpZ2luKDAuNSk7XG5cbiAgICAvLyBNdWx0aS1pbnB1dCBjb250cm9sIGd1aWRlIGluY2x1ZGluZyByaWdodC1jbGljayB1cHBlciAmIGNoYXJnZVxuICAgIGNvbnN0IGd1aWRlWSA9IHRvcFkgKyBjYXJkSCAtIChpc1Nob3J0ID8gMzQgOiA0Nik7XG4gICAgY29uc3QgZ3VpZGVUZXh0ID0gdGhpcy5hZGRcbiAgICAgIC50ZXh0KFxuICAgICAgICBjeCxcbiAgICAgICAgZ3VpZGVZLFxuICAgICAgICBpc05hcnJvd1xuICAgICAgICAgID8gJ1x1OTU3N1x1NjJCQ1x1MzA1N1x1MzA2N1x1NTI5Qlx1MzBDMVx1MzBFM1x1MzBGQ1x1MzBCOFx1RkYwMSBcdTVERTZcdUZGMUFcdTZBMkFcdTYzMkZcdTMwOEEgXHVGRjBGIFx1NTNGM1x1MzBGQlx1NEUwQVx1MzBCOVx1MzBFRlx1MzBBNFx1MzBEN1x1RkYxQVx1MzA1OVx1MzA0Rlx1MzA0NFx1NEUwQVx1MzA1Mlxcblx1MzBCRlx1MzBDM1x1MzBDMVx1MzBGQlx1MzBERVx1MzBBNlx1MzBCOVx1MzBGQlx1MzBBRFx1MzBGQ1x1MzBEQ1x1MzBGQ1x1MzBDOVx1MzBGQlx1MzBCM1x1MzBGM1x1MzBDOFx1MzBFRFx1MzBGQ1x1MzBFOVx1MzBGQ1x1NUJGRVx1NUZEQydcbiAgICAgICAgICA6ICdcdTVERTZcdTMwQUZcdTMwRUFcdTMwQzNcdTMwQUYgLyBTcGFjZVx1RkYxQVx1NkEyQVx1NjMyRlx1MzA4QVx1MzAwMFx1RkY1Q1x1MzAwMFx1NTNGM1x1MzBBRlx1MzBFQVx1MzBDM1x1MzBBRiAvIFhcdTMwRkJTaGlmdFx1RkYxQVx1NEUwQlx1MzA0Qlx1MzA4OVx1MzA1OVx1MzA0Rlx1MzA0NFx1NEUwQVx1MzA1Mlxcblx1MzBEQ1x1MzBCRlx1MzBGM1x1OTU3N1x1NjJCQ1x1MzA1N1x1MzA2N1x1MzBEMVx1MzBFRlx1MzBGQ1x1MzBDMVx1MzBFM1x1MzBGQ1x1MzBCOFx1RkYwMVx1MzAwMFx1NzlGQlx1NTJENVx1RkYxQVx1MzBERVx1MzBBNlx1MzBCOSAvIFx1MjE5MFx1MjE5Mlx1MzBGQkFEIC8gXHUzMEJGXHUzMEMzXHUzMEMxIC8gXHUzMEQxXHUzMEMzXHUzMEM5JyxcbiAgICAgICAge1xuICAgICAgICAgIGZvbnRGYW1pbHk6IEZPTlRfVUksXG4gICAgICAgICAgZm9udFNpemU6IGlzTmFycm93ID8gJzExcHgnIDogJzEyLjVweCcsXG4gICAgICAgICAgY29sb3I6ICcjZjVkOWI1JyxcbiAgICAgICAgICBhbGlnbjogJ2NlbnRlcicsXG4gICAgICAgICAgbGluZVNwYWNpbmc6IDUsXG4gICAgICAgIH1cbiAgICAgIClcbiAgICAgIC5zZXRPcmlnaW4oMC41KTtcblxuICAgIHRoaXMudGl0bGVDb250YWluZXIuYWRkKFtidG5HZngsIGJ0bkxhYmVsLCBndWlkZVRleHRdKTtcbiAgfVxuXG4gIHByaXZhdGUgYnVpbGRQZW5hbHR5T3ZlcmxheSgpOiB2b2lkIHtcbiAgICB0aGlzLnBlbmFsdHlDb250YWluZXIgPSB0aGlzLmFkZC5jb250YWluZXIoMCwgMCk7XG4gICAgdGhpcy5wZW5hbHR5Q29udGFpbmVyLnNldFZpc2libGUoZmFsc2UpO1xuICAgIHRoaXMudWlSb290LmFkZCh0aGlzLnBlbmFsdHlDb250YWluZXIpO1xuICB9XG5cbiAgcHJpdmF0ZSByZWJ1aWxkUGVuYWx0eU92ZXJsYXkodzogbnVtYmVyLCBoOiBudW1iZXIpOiB2b2lkIHtcbiAgICB0aGlzLnBlbmFsdHlDb250YWluZXIucmVtb3ZlQWxsKHRydWUpO1xuICAgIGNvbnN0IGlzU2hvcnQgPSBoIDwgNDQwO1xuICAgIGNvbnN0IGlzTmFycm93ID0gdyA8IDUyMDtcblxuICAgIGNvbnN0IGRpbSA9IHRoaXMuYWRkLmdyYXBoaWNzKCk7XG4gICAgZGltLmZpbGxTdHlsZSgweDE2MGEwOCwgMC42Mik7XG4gICAgZGltLmZpbGxSZWN0KDAsIDAsIHcsIGgpO1xuICAgIHRoaXMucGVuYWx0eUNvbnRhaW5lci5hZGQoZGltKTtcblxuICAgIGNvbnN0IGNhcmRXID0gTWF0aC5taW4odyAtIDMyLCBpc05hcnJvdyA/IDM0NCA6IDQ2MCk7XG4gICAgY29uc3QgY2FyZEggPSBNYXRoLm1pbihoIC0gMjQsIGlzU2hvcnQgPyAzMzAgOiA0MjApO1xuICAgIGNvbnN0IGN4ID0gdyAvIDI7XG4gICAgY29uc3QgY3kgPSBoIC8gMjtcblxuICAgIGNvbnN0IGNhcmQgPSB0aGlzLmFkZC5ncmFwaGljcygpO1xuICAgIGNhcmQuZmlsbFN0eWxlKDB4ZmJmMmUxLCAwLjk4KTtcbiAgICBjYXJkLmZpbGxSb3VuZGVkUmVjdChjeCAtIGNhcmRXIC8gMiwgY3kgLSBjYXJkSCAvIDIsIGNhcmRXLCBjYXJkSCwgMjApO1xuICAgIGNhcmQubGluZVN0eWxlKDUsIDB4YzkyYzIwLCAxKTtcbiAgICBjYXJkLnN0cm9rZVJvdW5kZWRSZWN0KGN4IC0gY2FyZFcgLyAyLCBjeSAtIGNhcmRIIC8gMiwgY2FyZFcsIGNhcmRILCAyMCk7XG4gICAgY2FyZC5saW5lU3R5bGUoMiwgMHhkNGEyMzgsIDAuOSk7XG4gICAgY2FyZC5zdHJva2VSb3VuZGVkUmVjdChjeCAtIGNhcmRXIC8gMiArIDgsIGN5IC0gY2FyZEggLyAyICsgOCwgY2FyZFcgLSAxNiwgY2FyZEggLSAxNiwgMTQpO1xuICAgIHRoaXMucGVuYWx0eUNvbnRhaW5lci5hZGQoY2FyZCk7XG5cbiAgICB0aGlzLnBlbmFsdHlUaXRsZVRleHQgPSB0aGlzLmFkZFxuICAgICAgLnRleHQoY3gsIGN5IC0gY2FyZEggLyAyICsgKGlzU2hvcnQgPyAyOCA6IDM2KSwgJ1x1N0Y3MFx1MzBCMlx1MzBGQ1x1MzBFMFx1RkYwMVx1NThBOFx1NTg1N1x1MzA4QVx1ODQzRFx1NjZGOFx1MzA0RCcsIHtcbiAgICAgICAgZm9udEZhbWlseTogRk9OVF9ESVNQTEFZLFxuICAgICAgICBmb250U2l6ZTogaXNOYXJyb3cgPyAnMjJweCcgOiAnMjZweCcsXG4gICAgICAgIGZvbnRTdHlsZTogJ2JvbGQnLFxuICAgICAgICBjb2xvcjogJyNhODFjMTQnLFxuICAgICAgfSlcbiAgICAgIC5zZXRPcmlnaW4oMC41KTtcblxuICAgIHRoaXMucGVuYWx0eVBvcnRyYWl0U2l6ZSA9IGlzU2hvcnQgPyAxNzIgOiAyMjg7XG4gICAgdGhpcy5wZW5hbHR5UG9ydHJhaXRZID0gY3kgLSAoaXNTaG9ydCA/IDIgOiA2KTtcblxuICAgIGNvbnN0IHBsYXRlID0gdGhpcy5hZGQuZ3JhcGhpY3MoKTtcbiAgICBwbGF0ZS5maWxsU3R5bGUoMHhmZmZhZjAsIDEpO1xuICAgIHBsYXRlLmZpbGxDaXJjbGUoY3gsIHRoaXMucGVuYWx0eVBvcnRyYWl0WSwgdGhpcy5wZW5hbHR5UG9ydHJhaXRTaXplICogMC40OCk7XG4gICAgcGxhdGUubGluZVN0eWxlKDQsIDB4ZDlhODNlLCAxKTtcbiAgICBwbGF0ZS5zdHJva2VDaXJjbGUoY3gsIHRoaXMucGVuYWx0eVBvcnRyYWl0WSwgdGhpcy5wZW5hbHR5UG9ydHJhaXRTaXplICogMC40OCk7XG5cbiAgICBjb25zdCBwb3J0cmFpdEtleSA9IHRoaXMucGVuYWx0eUxvc2VyID09PSAncGxheWVyJyA/ICdwbGF5ZXJfcG9ydHJhaXQnIDogJ2NwdV9wb3J0cmFpdCc7XG4gICAgdGhpcy5wZW5hbHR5UG9ydHJhaXQgPSB0aGlzLmFkZC5pbWFnZShjeCwgdGhpcy5wZW5hbHR5UG9ydHJhaXRZLCBwb3J0cmFpdEtleSk7XG4gICAgdGhpcy5wZW5hbHR5UG9ydHJhaXQuc2V0RGlzcGxheVNpemUodGhpcy5wZW5hbHR5UG9ydHJhaXRTaXplLCB0aGlzLnBlbmFsdHlQb3J0cmFpdFNpemUpO1xuXG4gICAgdGhpcy5wZW5hbHR5T2xkSW5rR2Z4ID0gdGhpcy5hZGQuZ3JhcGhpY3MoKTtcbiAgICB0aGlzLnBlbmFsdHlOZXdJbmtHZnggPSB0aGlzLmFkZC5ncmFwaGljcygpO1xuICAgIHRoaXMucGVuYWx0eU9sZElua0RpcnR5ID0gdHJ1ZTtcbiAgICB0aGlzLnBlbmFsdHlOZXdJbmtGaW5pc2hlZCA9IGZhbHNlO1xuXG4gICAgdGhpcy5wZW5hbHR5QnJ1c2ggPSB0aGlzLmFkZC5pbWFnZShjeCwgdGhpcy5wZW5hbHR5UG9ydHJhaXRZLCAnaW5rX2JydXNoJyk7XG4gICAgdGhpcy5wZW5hbHR5QnJ1c2guc2V0T3JpZ2luKDAuODQsIDAuODcpO1xuICAgIHRoaXMucGVuYWx0eUJydXNoLnNldFNjYWxlKGlzU2hvcnQgPyAwLjQ0IDogMC41Nik7XG5cbiAgICB0aGlzLnBlbmFsdHlEZXNjVGV4dCA9IHRoaXMuYWRkXG4gICAgICAudGV4dChjeCwgY3kgKyBjYXJkSCAvIDIgLSAoaXNTaG9ydCA/IDUwIDogNjIpLCAnJywge1xuICAgICAgICBmb250RmFtaWx5OiBGT05UX1VJLFxuICAgICAgICBmb250U2l6ZTogaXNOYXJyb3cgPyAnMTZweCcgOiAnMTlweCcsXG4gICAgICAgIGZvbnRTdHlsZTogJ2JvbGQnLFxuICAgICAgICBjb2xvcjogJyMyZDFjMTUnLFxuICAgICAgICBhbGlnbjogJ2NlbnRlcicsXG4gICAgICB9KVxuICAgICAgLnNldE9yaWdpbigwLjUpO1xuXG4gICAgdGhpcy5wZW5hbHR5Q29udGludWVUZXh0ID0gdGhpcy5hZGRcbiAgICAgIC50ZXh0KGN4LCBjeSArIGNhcmRIIC8gMiAtIChpc1Nob3J0ID8gMjIgOiAyNiksICdcdTMwQkZcdTMwQzNcdTMwRDdcdTMwRkJcdTMwQUZcdTMwRUFcdTMwQzNcdTMwQUZcdTMwRkJcdTMwQURcdTMwRkNcdTMwNjdcdTZCMjFcdTMwNzgnLCB7XG4gICAgICAgIGZvbnRGYW1pbHk6IEZPTlRfVUksXG4gICAgICAgIGZvbnRTaXplOiAnMTNweCcsXG4gICAgICAgIGNvbG9yOiAnIzdhNWE0OCcsXG4gICAgICB9KVxuICAgICAgLnNldE9yaWdpbigwLjUpO1xuICAgIHRoaXMucGVuYWx0eUNvbnRpbnVlVGV4dC5zZXRWaXNpYmxlKGZhbHNlKTtcblxuICAgIHRoaXMucGVuYWx0eUNvbnRhaW5lci5hZGQoW1xuICAgICAgdGhpcy5wZW5hbHR5VGl0bGVUZXh0LFxuICAgICAgcGxhdGUsXG4gICAgICB0aGlzLnBlbmFsdHlQb3J0cmFpdCxcbiAgICAgIHRoaXMucGVuYWx0eU9sZElua0dmeCxcbiAgICAgIHRoaXMucGVuYWx0eU5ld0lua0dmeCxcbiAgICAgIHRoaXMucGVuYWx0eUJydXNoLFxuICAgICAgdGhpcy5wZW5hbHR5RGVzY1RleHQsXG4gICAgICB0aGlzLnBlbmFsdHlDb250aW51ZVRleHQsXG4gICAgXSk7XG4gIH1cblxuICBwcml2YXRlIGJ1aWxkUmVzdWx0T3ZlcmxheSgpOiB2b2lkIHtcbiAgICB0aGlzLnJlc3VsdENvbnRhaW5lciA9IHRoaXMuYWRkLmNvbnRhaW5lcigwLCAwKTtcbiAgICB0aGlzLnJlc3VsdENvbnRhaW5lci5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICB0aGlzLnVpUm9vdC5hZGQodGhpcy5yZXN1bHRDb250YWluZXIpO1xuICB9XG5cbiAgcHJpdmF0ZSByZWJ1aWxkUmVzdWx0T3ZlcmxheSh3OiBudW1iZXIsIGg6IG51bWJlcik6IHZvaWQge1xuICAgIHRoaXMucmVzdWx0Q29udGFpbmVyLnJlbW92ZUFsbCh0cnVlKTtcbiAgICBjb25zdCBpc1Nob3J0ID0gaCA8IDQ1MDtcbiAgICBjb25zdCBpc05hcnJvdyA9IHcgPCA1NjA7XG5cbiAgICBjb25zdCBkaW0gPSB0aGlzLmFkZC5ncmFwaGljcygpO1xuICAgIGRpbS5maWxsU3R5bGUoMHgxYjBiMDgsIDAuNzIpO1xuICAgIGRpbS5maWxsUmVjdCgwLCAwLCB3LCBoKTtcbiAgICB0aGlzLnJlc3VsdENvbnRhaW5lci5hZGQoZGltKTtcblxuICAgIGNvbnN0IGNhcmRXID0gTWF0aC5taW4odyAtIDI4LCBpc05hcnJvdyA/IDM2MCA6IDYyMCk7XG4gICAgY29uc3QgY2FyZEggPSBNYXRoLm1pbihoIC0gMjAsIGlzU2hvcnQgPyAzNTYgOiA0NzgpO1xuICAgIGNvbnN0IGN4ID0gdyAvIDI7XG4gICAgY29uc3QgY3kgPSBoIC8gMjtcblxuICAgIGNvbnN0IGNhcmQgPSB0aGlzLmFkZC5ncmFwaGljcygpO1xuICAgIGNhcmQuZmlsbFN0eWxlKDB4ZmRmNGU0LCAwLjk4KTtcbiAgICBjYXJkLmZpbGxSb3VuZGVkUmVjdChjeCAtIGNhcmRXIC8gMiwgY3kgLSBjYXJkSCAvIDIsIGNhcmRXLCBjYXJkSCwgMjIpO1xuICAgIGNhcmQubGluZVN0eWxlKDUsIDB4ZDlhMTM0LCAxKTtcbiAgICBjYXJkLnN0cm9rZVJvdW5kZWRSZWN0KGN4IC0gY2FyZFcgLyAyLCBjeSAtIGNhcmRIIC8gMiwgY2FyZFcsIGNhcmRILCAyMik7XG4gICAgY2FyZC5saW5lU3R5bGUoMiwgMHhjOTJjMjAsIDAuODUpO1xuICAgIGNhcmQuc3Ryb2tlUm91bmRlZFJlY3QoY3ggLSBjYXJkVyAvIDIgKyA5LCBjeSAtIGNhcmRIIC8gMiArIDksIGNhcmRXIC0gMTgsIGNhcmRIIC0gMTgsIDE1KTtcbiAgICB0aGlzLnJlc3VsdENvbnRhaW5lci5hZGQoY2FyZCk7XG5cbiAgICBjb25zdCBwbGF5ZXJXb24gPSB0aGlzLnBsYXllclNjb3JlID4gdGhpcy5jcHVTY29yZTtcbiAgICBjb25zdCBoZWFkZXJNc2cgPSBwbGF5ZXJXb24gPyAnXHVEODNDXHVERjhBIFx1NTJERFx1NTIyOVx1RkYwMVx1MzA0Mlx1MzA0Qlx1MzA2RFx1MzA2RVx1NTJERFx1MzA2MVx1RkYwMSBcdUQ4M0NcdURGOEEnIDogJ1x1RDgzRFx1REQ4Q1x1RkUwRiBcdTYwRENcdTY1NTdcdTIwMjZcdTMwNTlcdTMwN0ZcdTMwOENcdTMwNkVcdTUyRERcdTMwNjFcdUZGMDEgXHVEODNEXHVERDhDXHVGRTBGJztcblxuICAgIGNvbnN0IHRpdGxlID0gdGhpcy5hZGRcbiAgICAgIC50ZXh0KGN4LCBjeSAtIGNhcmRIIC8gMiArIChpc1Nob3J0ID8gMjYgOiAzNiksIGhlYWRlck1zZywge1xuICAgICAgICBmb250RmFtaWx5OiBGT05UX0RJU1BMQVksXG4gICAgICAgIGZvbnRTaXplOiBpc05hcnJvdyA/ICcyMnB4JyA6IGlzU2hvcnQgPyAnMjZweCcgOiAnMzJweCcsXG4gICAgICAgIGZvbnRTdHlsZTogJ2JvbGQnLFxuICAgICAgICBjb2xvcjogcGxheWVyV29uID8gJyNiODFmMTYnIDogJyMzYTJiNzAnLFxuICAgICAgfSlcbiAgICAgIC5zZXRPcmlnaW4oMC41KTtcblxuICAgIGNvbnN0IGRpZmZMYWJlbCA9IERJRkZJQ1VMVFlfQ09ORklHU1t0aGlzLmRpZmZpY3VsdHldLmxhYmVsO1xuICAgIGNvbnN0IHNjb3JlTGluZSA9IHRoaXMuYWRkXG4gICAgICAudGV4dChcbiAgICAgICAgY3gsXG4gICAgICAgIGN5IC0gY2FyZEggLyAyICsgKGlzU2hvcnQgPyA1NiA6IDcyKSxcbiAgICAgICAgYFx1NjcwMFx1N0Q0Mlx1N0Q1MFx1Njc5Q1x1RkYwOCR7ZGlmZkxhYmVsfVx1RkYwOVx1MzAwMFx1MzA0Mlx1MzA0Qlx1MzA2RCAke3RoaXMucGxheWVyU2NvcmV9IFx1RkYwRCAke3RoaXMuY3B1U2NvcmV9IFx1MzA1OVx1MzA3Rlx1MzA4Q2AsXG4gICAgICAgIHtcbiAgICAgICAgICBmb250RmFtaWx5OiBGT05UX1VJLFxuICAgICAgICAgIGZvbnRTaXplOiBpc05hcnJvdyA/ICcxNHB4JyA6ICcxN3B4JyxcbiAgICAgICAgICBmb250U3R5bGU6ICdib2xkJyxcbiAgICAgICAgICBjb2xvcjogJyMzYzI0MTknLFxuICAgICAgICB9XG4gICAgICApXG4gICAgICAuc2V0T3JpZ2luKDAuNSk7XG5cbiAgICB0aGlzLnJlc3VsdENvbnRhaW5lci5hZGQoW3RpdGxlLCBzY29yZUxpbmVdKTtcblxuICAgIGNvbnN0IHBTaXplID0gaXNTaG9ydCA/IDEzMCA6IGlzTmFycm93ID8gMTM4IDogMTgwO1xuICAgIGNvbnN0IG9mZnNldFggPSBpc05hcnJvdyA/IGNhcmRXICogMC4yNSA6IDE0ODtcbiAgICBjb25zdCBwWSA9IGN5ICsgKGlzU2hvcnQgPyAyIDogNik7XG5cbiAgICBjb25zdCBlbnRyaWVzOiB7XG4gICAgICBzaWRlOiBTaWRlO1xuICAgICAgeDogbnVtYmVyO1xuICAgICAga2V5OiBzdHJpbmc7XG4gICAgICBuYW1lOiBzdHJpbmc7XG4gICAgICBzY3JpYmJsZXM6IFNjcmliYmxlVHlwZVtdO1xuICAgICAgaXNXaW5uZXI6IGJvb2xlYW47XG4gICAgfVtdID0gW1xuICAgICAge1xuICAgICAgICBzaWRlOiAncGxheWVyJyxcbiAgICAgICAgeDogY3ggLSBvZmZzZXRYLFxuICAgICAgICBrZXk6ICdwbGF5ZXJfcG9ydHJhaXQnLFxuICAgICAgICBuYW1lOiAnXHUzMDQyXHUzMDRCXHUzMDZEJyxcbiAgICAgICAgc2NyaWJibGVzOiB0aGlzLnBsYXllclNjcmliYmxlcyxcbiAgICAgICAgaXNXaW5uZXI6IHBsYXllcldvbixcbiAgICAgIH0sXG4gICAgICB7XG4gICAgICAgIHNpZGU6ICdjcHUnLFxuICAgICAgICB4OiBjeCArIG9mZnNldFgsXG4gICAgICAgIGtleTogJ2NwdV9wb3J0cmFpdCcsXG4gICAgICAgIG5hbWU6ICdcdTMwNTlcdTMwN0ZcdTMwOEMnLFxuICAgICAgICBzY3JpYmJsZXM6IHRoaXMuY3B1U2NyaWJibGVzLFxuICAgICAgICBpc1dpbm5lcjogIXBsYXllcldvbixcbiAgICAgIH0sXG4gICAgXTtcblxuICAgIGZvciAoY29uc3QgZSBvZiBlbnRyaWVzKSB7XG4gICAgICBjb25zdCBmcmFtZSA9IHRoaXMuYWRkLmdyYXBoaWNzKCk7XG4gICAgICBmcmFtZS5maWxsU3R5bGUoZS5pc1dpbm5lciA/IDB4ZmZmOGRjIDogMHhmNGViZTEsIDEpO1xuICAgICAgZnJhbWUuZmlsbENpcmNsZShlLngsIHBZLCBwU2l6ZSAqIDAuNDkpO1xuICAgICAgZnJhbWUubGluZVN0eWxlKDQsIGUuaXNXaW5uZXIgPyAweGU1YTkyOCA6IDB4N2I2YTYwLCAxKTtcbiAgICAgIGZyYW1lLnN0cm9rZUNpcmNsZShlLngsIHBZLCBwU2l6ZSAqIDAuNDkpO1xuXG4gICAgICBjb25zdCBpbWcgPSB0aGlzLmFkZC5pbWFnZShlLngsIHBZLCBlLmtleSk7XG4gICAgICBpbWcuc2V0RGlzcGxheVNpemUocFNpemUsIHBTaXplKTtcblxuICAgICAgY29uc3QgaW5rR2Z4ID0gdGhpcy5hZGQuZ3JhcGhpY3MoKTtcbiAgICAgIGNvbnN0IGZhY2VDZW50ZXJZID0gcFkgKyBwU2l6ZSAqIDAuMDI7XG4gICAgICBjb25zdCBmYWNlUmFkID0gcFNpemUgKiAwLjIwNTtcbiAgICAgIGRyYXdBbGxTY3JpYmJsZXMoaW5rR2Z4LCBlLnNjcmliYmxlcywgZS54LCBmYWNlQ2VudGVyWSwgZmFjZVJhZCk7XG5cbiAgICAgIGNvbnN0IGJhZGdlVGV4dCA9IGUuaXNXaW5uZXJcbiAgICAgICAgPyBgXHVEODNEXHVEQzUxIFx1NTJERFx1ODAwNVx1RkYwOFx1ODQzRFx1NjZGOFx1MzA0RCAke2Uuc2NyaWJibGVzLmxlbmd0aH1cdTUwMEJcdUZGMDlgXG4gICAgICAgIDogZS5zY3JpYmJsZXMubGVuZ3RoID49IDNcbiAgICAgICAgICA/IGBcdUQ4M0RcdUREOENcdUZFMEYgXHU1OEE4XHUzMDdFXHUzMDdGXHUzMDhDXHVGRjAxXHVGRjA4JHtlLnNjcmliYmxlcy5sZW5ndGh9XHU1MDBCXHVGRjA5YFxuICAgICAgICAgIDogYFx1RDgzRFx1REQ4Q1x1RkUwRiBcdTY1NTdcdTgwMDVcdUZGMDhcdTg0M0RcdTY2RjhcdTMwNEQgJHtlLnNjcmliYmxlcy5sZW5ndGh9XHU1MDBCXHVGRjA5YDtcblxuICAgICAgY29uc3QgbGJsID0gdGhpcy5hZGRcbiAgICAgICAgLnRleHQoZS54LCBwWSArIHBTaXplICogMC41NCwgYCR7ZS5uYW1lfVxcbiR7YmFkZ2VUZXh0fWAsIHtcbiAgICAgICAgICBmb250RmFtaWx5OiBGT05UX1VJLFxuICAgICAgICAgIGZvbnRTaXplOiBpc05hcnJvdyA/ICcxM3B4JyA6ICcxNXB4JyxcbiAgICAgICAgICBmb250U3R5bGU6ICdib2xkJyxcbiAgICAgICAgICBjb2xvcjogZS5pc1dpbm5lciA/ICcjOWM1ZjAwJyA6ICcjM2EyNzIwJyxcbiAgICAgICAgICBhbGlnbjogJ2NlbnRlcicsXG4gICAgICAgICAgbGluZVNwYWNpbmc6IDMsXG4gICAgICAgIH0pXG4gICAgICAgIC5zZXRPcmlnaW4oMC41LCAwKTtcblxuICAgICAgdGhpcy5yZXN1bHRDb250YWluZXIuYWRkKFtmcmFtZSwgaW1nLCBpbmtHZngsIGxibF0pO1xuICAgIH1cblxuICAgIC8vIFBsYXkgYWdhaW4gJiBUaXRsZSBidXR0b25zIHNpZGUgYnkgc2lkZVxuICAgIGNvbnN0IGJ0blkgPSBjeSArIGNhcmRIIC8gMiAtIChpc1Nob3J0ID8gMzQgOiA0Mik7XG4gICAgY29uc3QgcmVwbGF5VyA9IGlzTmFycm93ID8gMTc0IDogMjEwO1xuICAgIGNvbnN0IHRpdGxlVyA9IGlzTmFycm93ID8gMTI0IDogMTUwO1xuICAgIGNvbnN0IGdhcCA9IDE0O1xuICAgIGNvbnN0IHRvdGFsQnRuc1cgPSByZXBsYXlXICsgdGl0bGVXICsgZ2FwO1xuICAgIGNvbnN0IHJlcGxheVggPSBjeCAtIHRvdGFsQnRuc1cgLyAyICsgcmVwbGF5VyAvIDI7XG4gICAgY29uc3QgdGl0bGVCdG5YID0gY3ggKyB0b3RhbEJ0bnNXIC8gMiAtIHRpdGxlVyAvIDI7XG4gICAgY29uc3QgYnRuSCA9IGlzU2hvcnQgPyA0NCA6IDUyO1xuXG4gICAgdGhpcy5yZXN1bHRSZXBsYXlCdG5SZWN0LnNldFRvKHJlcGxheVggLSByZXBsYXlXIC8gMiwgYnRuWSAtIGJ0bkggLyAyLCByZXBsYXlXLCBidG5IKTtcbiAgICB0aGlzLnJlc3VsdFRpdGxlQnRuUmVjdC5zZXRUbyh0aXRsZUJ0blggLSB0aXRsZVcgLyAyLCBidG5ZIC0gYnRuSCAvIDIsIHRpdGxlVywgYnRuSCk7XG5cbiAgICBjb25zdCBidG5HZnggPSB0aGlzLmFkZC5ncmFwaGljcygpO1xuICAgIGJ0bkdmeC5maWxsU3R5bGUoMHhkOTM4MjksIDEpO1xuICAgIGJ0bkdmeC5maWxsUm91bmRlZFJlY3QocmVwbGF5WCAtIHJlcGxheVcgLyAyLCBidG5ZIC0gYnRuSCAvIDIsIHJlcGxheVcsIGJ0bkgsIDEzKTtcbiAgICBidG5HZngubGluZVN0eWxlKDMsIDB4ZmZlMDhhLCAxKTtcbiAgICBidG5HZnguc3Ryb2tlUm91bmRlZFJlY3QocmVwbGF5WCAtIHJlcGxheVcgLyAyLCBidG5ZIC0gYnRuSCAvIDIsIHJlcGxheVcsIGJ0bkgsIDEzKTtcblxuICAgIGJ0bkdmeC5maWxsU3R5bGUoMHg0YjJhMjIsIDEpO1xuICAgIGJ0bkdmeC5maWxsUm91bmRlZFJlY3QodGl0bGVCdG5YIC0gdGl0bGVXIC8gMiwgYnRuWSAtIGJ0bkggLyAyLCB0aXRsZVcsIGJ0bkgsIDEzKTtcbiAgICBidG5HZngubGluZVN0eWxlKDIuNSwgMHhkOWE4NGUsIDEpO1xuICAgIGJ0bkdmeC5zdHJva2VSb3VuZGVkUmVjdCh0aXRsZUJ0blggLSB0aXRsZVcgLyAyLCBidG5ZIC0gYnRuSCAvIDIsIHRpdGxlVywgYnRuSCwgMTMpO1xuXG4gICAgY29uc3QgcmVwbGF5TGFiZWwgPSB0aGlzLmFkZFxuICAgICAgLnRleHQocmVwbGF5WCwgYnRuWSwgJ1x1MzA4Mlx1MzA0Nlx1NEUwMFx1NUVBNlx1OTA0QVx1MzA3NicsIHtcbiAgICAgICAgZm9udEZhbWlseTogRk9OVF9ESVNQTEFZLFxuICAgICAgICBmb250U2l6ZTogaXNOYXJyb3cgPyAnMTlweCcgOiAnMjJweCcsXG4gICAgICAgIGZvbnRTdHlsZTogJ2JvbGQnLFxuICAgICAgICBjb2xvcjogJyNmZmZkZjcnLFxuICAgICAgICBzdHJva2U6ICcjNWUxMjBkJyxcbiAgICAgICAgc3Ryb2tlVGhpY2tuZXNzOiA0LFxuICAgICAgfSlcbiAgICAgIC5zZXRPcmlnaW4oMC41KTtcblxuICAgIGNvbnN0IHRpdGxlQnRuTGFiZWwgPSB0aGlzLmFkZFxuICAgICAgLnRleHQodGl0bGVCdG5YLCBidG5ZLCAnXHUzMEJGXHUzMEE0XHUzMEM4XHUzMEVCXHUzMDc4Jywge1xuICAgICAgICBmb250RmFtaWx5OiBGT05UX1VJLFxuICAgICAgICBmb250U2l6ZTogaXNOYXJyb3cgPyAnMTVweCcgOiAnMTdweCcsXG4gICAgICAgIGZvbnRTdHlsZTogJ2JvbGQnLFxuICAgICAgICBjb2xvcjogJyNmZmVjYzgnLFxuICAgICAgfSlcbiAgICAgIC5zZXRPcmlnaW4oMC41KTtcblxuICAgIHRoaXMucmVzdWx0Q29udGFpbmVyLmFkZChbYnRuR2Z4LCByZXBsYXlMYWJlbCwgdGl0bGVCdG5MYWJlbF0pO1xuICB9XG5cbiAgcHJpdmF0ZSBpc1BvaW50T25IdWRDb250cm9sKHN4OiBudW1iZXIsIHN5OiBudW1iZXIpOiBib29sZWFuIHtcbiAgICBpZiAodGhpcy5tdXRlQnRuUmVjdC5jb250YWlucyhzeCwgc3kpKSByZXR1cm4gdHJ1ZTtcbiAgICBpZiAodGhpcy5zY3JlZW4gPT09ICdwbGF5aW5nJyAmJiB0aGlzLnRvdWNoU3dpbmdDb250YWluZXIudmlzaWJsZSkge1xuICAgICAgaWYgKHRoaXMudG91Y2hTd2luZ1JlY3QuY29udGFpbnMoc3gsIHN5KSB8fCB0aGlzLnRvdWNoVXBwZXJSZWN0LmNvbnRhaW5zKHN4LCBzeSkpIHtcbiAgICAgICAgcmV0dXJuIHRydWU7XG4gICAgICB9XG4gICAgfVxuICAgIGlmICh0aGlzLnNjcmVlbiAhPT0gJ3BsYXlpbmcnKSByZXR1cm4gdHJ1ZTtcbiAgICByZXR1cm4gZmFsc2U7XG4gIH1cblxuICBwcml2YXRlIGxheW91dEFsbCh3OiBudW1iZXIsIGg6IG51bWJlcik6IHZvaWQge1xuICAgIHRoaXMuY2FtZXJhcy5tYWluLnNldFZpZXdwb3J0KDAsIDAsIHcsIGgpO1xuXG4gICAgLy8gUmVzcG9uc2l2ZSB3b3JsZCB0cmFuc2Zvcm0gdmlhIHdvcmxkUm9vdCAoc2luZ2xlIGNhbWVyYSwgMTAwJSBHUFUgbWF0cml4IHRyYW5zZm9ybSlcbiAgICBjb25zdCBpc1BvcnRyYWl0ID0gaCA+IHc7XG4gICAgY29uc3Qgem9vbVggPSBpc1BvcnRyYWl0ID8gdyAvIDc4MCA6IHcgLyAxMjIwO1xuICAgIGNvbnN0IHpvb21ZID0gaXNQb3J0cmFpdCA/IGggLyA3MDAgOiBoIC8gNjcwO1xuICAgIHRoaXMud29ybGRab29tID0gTWF0aC5taW4oem9vbVgsIHpvb21ZKTtcblxuICAgIGNvbnN0IHZpc2libGVXID0gdyAvIHRoaXMud29ybGRab29tO1xuICAgIGNvbnN0IHZpc2libGVIID0gaCAvIHRoaXMud29ybGRab29tO1xuICAgIGlmICh2aXNpYmxlVyA+PSBXT1JMRF9XKSB7XG4gICAgICB0aGlzLmNhbU1pblggPSBDRU5URVJfWDtcbiAgICAgIHRoaXMuY2FtTWF4WCA9IENFTlRFUl9YO1xuICAgIH0gZWxzZSB7XG4gICAgICB0aGlzLmNhbU1pblggPSB2aXNpYmxlVyAqIDAuNTtcbiAgICAgIHRoaXMuY2FtTWF4WCA9IFdPUkxEX1cgLSB2aXNpYmxlVyAqIDAuNTtcbiAgICB9XG4gICAgdGhpcy5jYW1YID0gUGhhc2VyLk1hdGguQ2xhbXAodGhpcy5jYW1YLCB0aGlzLmNhbU1pblgsIHRoaXMuY2FtTWF4WCk7XG5cbiAgICBjb25zdCBjZW50ZXJZID0gaXNQb3J0cmFpdCA/IDM1NSA6IDM2NTtcbiAgICB0aGlzLndvcmxkT2Zmc2V0WSA9IGggLyAyIC0gY2VudGVyWSAqIHRoaXMud29ybGRab29tO1xuICAgIHRoaXMud29ybGRSb290LnNldFNjYWxlKHRoaXMud29ybGRab29tKTtcblxuICAgIC8vIEVuc3VyZSBmYXIgc2t5IGNvdmVycyBmdWxsIHZpZXdwb3J0IGhlaWdodC93aWR0aCBhY3Jvc3MgYWxsIGFzcGVjdCByYXRpb3MgKGluY2x1ZGluZyB0YWxsIHBvcnRyYWl0KVxuICAgIGNvbnN0IHNreVNjYWxlID0gTWF0aC5tYXgoKHZpc2libGVXICsgNTIwKSAvIDIwNDgsICh2aXNpYmxlSCArIDE4MCkgLyAxMDI0KTtcbiAgICB0aGlzLmZhclNreUltYWdlLnNldFNjYWxlKHNreVNjYWxlKTtcbiAgICB0aGlzLmZhclNreUltYWdlLnNldFBvc2l0aW9uKENFTlRFUl9YLCBpc1BvcnRyYWl0ID8gMjE1IDogMTk1KTtcblxuICAgIHRoaXMuYXBwbHlDYW1lcmFUcmFuc2Zvcm0oMCwgMCk7XG5cbiAgICAvLyBUb3AtcmlnaHQgbXV0ZSBidXR0b25cbiAgICBjb25zdCBtdXRlU2l6ZSA9IDQ2O1xuICAgIGNvbnN0IG11dGVYID0gdyAtIDE2IC0gbXV0ZVNpemUgLyAyO1xuICAgIGNvbnN0IG11dGVZID0gMTYgKyBtdXRlU2l6ZSAvIDI7XG4gICAgdGhpcy5tdXRlQnRuQ29udGFpbmVyLnNldFBvc2l0aW9uKG11dGVYLCBtdXRlWSk7XG4gICAgdGhpcy5tdXRlQnRuUmVjdC5zZXRUbyhtdXRlWCAtIG11dGVTaXplIC8gMiwgbXV0ZVkgLSBtdXRlU2l6ZSAvIDIsIG11dGVTaXplLCBtdXRlU2l6ZSk7XG4gICAgdGhpcy5tdXRlQnRuQmcuY2xlYXIoKTtcbiAgICB0aGlzLm11dGVCdG5CZy5maWxsU3R5bGUoMHgzYTE4MTQsIDAuODUpO1xuICAgIHRoaXMubXV0ZUJ0bkJnLmZpbGxSb3VuZGVkUmVjdCgtbXV0ZVNpemUgLyAyLCAtbXV0ZVNpemUgLyAyLCBtdXRlU2l6ZSwgbXV0ZVNpemUsIDEyKTtcbiAgICB0aGlzLm11dGVCdG5CZy5saW5lU3R5bGUoMiwgMHhlOGI5NTQsIDAuOTUpO1xuICAgIHRoaXMubXV0ZUJ0bkJnLnN0cm9rZVJvdW5kZWRSZWN0KC1tdXRlU2l6ZSAvIDIsIC1tdXRlU2l6ZSAvIDIsIG11dGVTaXplLCBtdXRlU2l6ZSwgMTIpO1xuXG4gICAgLy8gVG9wLWNlbnRlciBTY29yZWJvYXJkIEhVRFxuICAgIGNvbnN0IGlzTmFycm93ID0gdyA8IDU0MDtcbiAgICBjb25zdCBodWRXID0gTWF0aC5taW4odyAtIDE0MCwgaXNOYXJyb3cgPyAzMTAgOiA0ODApO1xuICAgIGNvbnN0IGh1ZEggPSBpc05hcnJvdyA/IDY0IDogNzQ7XG4gICAgY29uc3QgaHVkWCA9IHcgLyAyO1xuICAgIGNvbnN0IGh1ZFkgPSAxNCArIGh1ZEggLyAyO1xuXG4gICAgdGhpcy5odWRCZy5jbGVhcigpO1xuICAgIHRoaXMuaHVkQmcuZmlsbFN0eWxlKDB4MzMxNDEwLCAwLjg4KTtcbiAgICB0aGlzLmh1ZEJnLmZpbGxSb3VuZGVkUmVjdChodWRYIC0gaHVkVyAvIDIsIGh1ZFkgLSBodWRIIC8gMiwgaHVkVywgaHVkSCwgMTYpO1xuICAgIHRoaXMuaHVkQmcubGluZVN0eWxlKDIuNSwgMHhlOGI5NTQsIDAuOTUpO1xuICAgIHRoaXMuaHVkQmcuc3Ryb2tlUm91bmRlZFJlY3QoaHVkWCAtIGh1ZFcgLyAyLCBodWRZIC0gaHVkSCAvIDIsIGh1ZFcsIGh1ZEgsIDE2KTtcblxuICAgIGNvbnN0IG1pbmlTaXplID0gaXNOYXJyb3cgPyA0NCA6IDU0O1xuICAgIGNvbnN0IGxlZnRQb3J0cmFpdFggPSBodWRYIC0gaHVkVyAvIDIgKyBtaW5pU2l6ZSAqIDAuNjI7XG4gICAgY29uc3QgcmlnaHRQb3J0cmFpdFggPSBodWRYICsgaHVkVyAvIDIgLSBtaW5pU2l6ZSAqIDAuNjI7XG5cbiAgICB0aGlzLmh1ZFBsYXllclBvcnRyYWl0LnNldFBvc2l0aW9uKGxlZnRQb3J0cmFpdFgsIGh1ZFkpO1xuICAgIHRoaXMuaHVkUGxheWVyUG9ydHJhaXQuc2V0RGlzcGxheVNpemUobWluaVNpemUsIG1pbmlTaXplKTtcblxuICAgIHRoaXMuaHVkQ3B1UG9ydHJhaXQuc2V0UG9zaXRpb24ocmlnaHRQb3J0cmFpdFgsIGh1ZFkpO1xuICAgIHRoaXMuaHVkQ3B1UG9ydHJhaXQuc2V0RGlzcGxheVNpemUobWluaVNpemUsIG1pbmlTaXplKTtcblxuICAgIHRoaXMuaHVkUGxheWVyTmFtZS5zZXRWaXNpYmxlKCFpc05hcnJvdyk7XG4gICAgdGhpcy5odWRDcHVOYW1lLnNldFZpc2libGUoIWlzTmFycm93KTtcbiAgICB0aGlzLmh1ZFBsYXllck5hbWUuc2V0UG9zaXRpb24obGVmdFBvcnRyYWl0WCArIG1pbmlTaXplICogMC41NiwgaHVkWSAtIDE0KTtcbiAgICB0aGlzLmh1ZENwdU5hbWUuc2V0UG9zaXRpb24ocmlnaHRQb3J0cmFpdFggLSBtaW5pU2l6ZSAqIDAuNTYsIGh1ZFkgLSAxNCk7XG5cbiAgICB0aGlzLmh1ZFBsYXllclNjb3JlVGV4dC5zZXRGb250U2l6ZShpc05hcnJvdyA/ICcyNHB4JyA6ICczMHB4Jyk7XG4gICAgdGhpcy5odWRDcHVTY29yZVRleHQuc2V0Rm9udFNpemUoaXNOYXJyb3cgPyAnMjRweCcgOiAnMzBweCcpO1xuICAgIHRoaXMuaHVkUGxheWVyU2NvcmVUZXh0LnNldFBvc2l0aW9uKFxuICAgICAgaXNOYXJyb3cgPyBsZWZ0UG9ydHJhaXRYICsgbWluaVNpemUgKiAwLjcyIDogbGVmdFBvcnRyYWl0WCArIG1pbmlTaXplICogMC45NSxcbiAgICAgIGlzTmFycm93ID8gaHVkWSA6IGh1ZFkgKyAxMlxuICAgICk7XG4gICAgdGhpcy5odWRDcHVTY29yZVRleHQuc2V0UG9zaXRpb24oXG4gICAgICBpc05hcnJvdyA/IHJpZ2h0UG9ydHJhaXRYIC0gbWluaVNpemUgKiAwLjcyIDogcmlnaHRQb3J0cmFpdFggLSBtaW5pU2l6ZSAqIDAuOTUsXG4gICAgICBpc05hcnJvdyA/IGh1ZFkgOiBodWRZICsgMTJcbiAgICApO1xuXG4gICAgdGhpcy5odWRSb3VuZFRleHQuc2V0Rm9udFNpemUoaXNOYXJyb3cgPyAnMTJweCcgOiAnMTVweCcpO1xuICAgIHRoaXMuaHVkUm91bmRUZXh0LnNldFBvc2l0aW9uKGh1ZFgsIGh1ZFkgLSAxMSk7XG4gICAgdGhpcy5odWRSYWxseVRleHQuc2V0Rm9udFNpemUoaXNOYXJyb3cgPyAnMTFweCcgOiAnMTNweCcpO1xuICAgIHRoaXMuaHVkUmFsbHlUZXh0LnNldFBvc2l0aW9uKGh1ZFgsIGh1ZFkgKyAxMyk7XG5cbiAgICB0aGlzLnJlZnJlc2hIdWRJbmsoKTtcbiAgICB0aGlzLnVwZGF0ZUhpbnRCYXIodywgaCk7XG5cbiAgICAvLyBUb3VjaCBidXR0b25zIChib3R0b20tcmlnaHQ6IG5vcm1hbCBzd2luZyArIHVwcGVyIGxvYilcbiAgICBjb25zdCBzaG93VG91Y2hCdG4gPVxuICAgICAgdGhpcy5zY3JlZW4gPT09ICdwbGF5aW5nJyAmJlxuICAgICAgKHRoaXMuaW5wdXRNZ3I/LmdldE1vZGUoKSA9PT0gJ3RvdWNoJyB8fCB3aW5kb3cubWF0Y2hNZWRpYT8uKCcocG9pbnRlcjogY29hcnNlKScpLm1hdGNoZXMpO1xuICAgIHRoaXMudG91Y2hTd2luZ0NvbnRhaW5lci5zZXRWaXNpYmxlKHNob3dUb3VjaEJ0bik7XG4gICAgdGhpcy50b3VjaFVwcGVyQ29udGFpbmVyLnNldFZpc2libGUoc2hvd1RvdWNoQnRuKTtcblxuICAgIGNvbnN0IHN3aW5nUiA9IDQyO1xuICAgIGNvbnN0IHN3aW5nWCA9IHcgLSAyMCAtIHN3aW5nUjtcbiAgICBjb25zdCBzd2luZ1kgPSBoIC0gNTQgLSBzd2luZ1I7XG4gICAgdGhpcy50b3VjaFN3aW5nQ29udGFpbmVyLnNldFBvc2l0aW9uKHN3aW5nWCwgc3dpbmdZKTtcbiAgICB0aGlzLnRvdWNoU3dpbmdSZWN0LnNldFRvKHN3aW5nWCAtIHN3aW5nUiwgc3dpbmdZIC0gc3dpbmdSLCBzd2luZ1IgKiAyLCBzd2luZ1IgKiAyKTtcbiAgICB0aGlzLnRvdWNoU3dpbmdCZy5jbGVhcigpO1xuICAgIHRoaXMudG91Y2hTd2luZ0JnLmZpbGxTdHlsZSgweGQ5MzgyOSwgMC44OCk7XG4gICAgdGhpcy50b3VjaFN3aW5nQmcuZmlsbENpcmNsZSgwLCAwLCBzd2luZ1IpO1xuICAgIHRoaXMudG91Y2hTd2luZ0JnLmxpbmVTdHlsZSgzLjUsIDB4ZmZlMDhhLCAxKTtcbiAgICB0aGlzLnRvdWNoU3dpbmdCZy5zdHJva2VDaXJjbGUoMCwgMCwgc3dpbmdSKTtcblxuICAgIGNvbnN0IHVwcGVyUiA9IDM4O1xuICAgIGNvbnN0IHVwcGVyWCA9IHN3aW5nWCAtIHN3aW5nUiAtIHVwcGVyUiAtIDE0O1xuICAgIGNvbnN0IHVwcGVyWSA9IHN3aW5nWSArIDg7XG4gICAgdGhpcy50b3VjaFVwcGVyQ29udGFpbmVyLnNldFBvc2l0aW9uKHVwcGVyWCwgdXBwZXJZKTtcbiAgICB0aGlzLnRvdWNoVXBwZXJSZWN0LnNldFRvKHVwcGVyWCAtIHVwcGVyUiwgdXBwZXJZIC0gdXBwZXJSLCB1cHBlclIgKiAyLCB1cHBlclIgKiAyKTtcbiAgICB0aGlzLnRvdWNoVXBwZXJCZy5jbGVhcigpO1xuICAgIHRoaXMudG91Y2hVcHBlckJnLmZpbGxTdHlsZSgweDIzNjg5YiwgMC45KTtcbiAgICB0aGlzLnRvdWNoVXBwZXJCZy5maWxsQ2lyY2xlKDAsIDAsIHVwcGVyUik7XG4gICAgdGhpcy50b3VjaFVwcGVyQmcubGluZVN0eWxlKDMsIDB4OWNlOGZmLCAxKTtcbiAgICB0aGlzLnRvdWNoVXBwZXJCZy5zdHJva2VDaXJjbGUoMCwgMCwgdXBwZXJSKTtcblxuICAgIHRoaXMuYmFubmVyQ29udGFpbmVyLnNldFBvc2l0aW9uKHcgLyAyLCBoICogMC4zNik7XG5cbiAgICBpZiAodGhpcy5zY3JlZW4gPT09ICd0aXRsZScpIHtcbiAgICAgIHRoaXMucmVidWlsZFRpdGxlT3ZlcmxheSh3LCBoKTtcbiAgICB9XG4gICAgaWYgKHRoaXMuc2NyZWVuID09PSAncGVuYWx0eScpIHtcbiAgICAgIHRoaXMucmVidWlsZFBlbmFsdHlPdmVybGF5KHcsIGgpO1xuICAgICAgdGhpcy5yZW5kZXJQZW5hbHR5SW5rU3RhdGUoKTtcbiAgICB9XG4gICAgaWYgKHRoaXMuc2NyZWVuID09PSAnZ2FtZW92ZXInKSB7XG4gICAgICB0aGlzLnJlYnVpbGRSZXN1bHRPdmVybGF5KHcsIGgpO1xuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgYXBwbHlDYW1lcmFUcmFuc2Zvcm0oc2hha2VYOiBudW1iZXIsIHNoYWtlWTogbnVtYmVyKTogdm9pZCB7XG4gICAgY29uc3QgdyA9IHRoaXMuc2NhbGUud2lkdGg7XG4gICAgdGhpcy53b3JsZE9mZnNldFggPSB3IC8gMiAtIHRoaXMuY2FtWCAqIHRoaXMud29ybGRab29tO1xuICAgIHRoaXMud29ybGRSb290LnNldFBvc2l0aW9uKHRoaXMud29ybGRPZmZzZXRYICsgc2hha2VYLCB0aGlzLndvcmxkT2Zmc2V0WSArIHNoYWtlWSk7XG5cbiAgICAvLyBQdXJlIENvbnRhaW5lciBYIHBhcmFsbGF4IG9mZnNldHMgKHplcm8gZXh0cmEgY2FtZXJhcywgemVybyBwZXItZnJhbWUgdGV4dHVyZSB3b3JrKVxuICAgIGNvbnN0IGNhbURlbHRhID0gdGhpcy5jYW1YIC0gQ0VOVEVSX1g7XG4gICAgdGhpcy5mYXJMYXllci54ID0gKDEgLSBQQVJBTExBWF9GQVIpICogY2FtRGVsdGE7XG4gICAgdGhpcy5taWRMYXllci54ID0gKDEgLSBQQVJBTExBWF9NSUQpICogY2FtRGVsdGE7XG4gICAgdGhpcy5mZ0xheWVyLnggPSAoMSAtIFBBUkFMTEFYX0ZHKSAqIGNhbURlbHRhO1xuICB9XG5cbiAgcHJpdmF0ZSB1cGRhdGVDYW1lcmFQYW4oZHQ6IG51bWJlcik6IHZvaWQge1xuICAgIGxldCBkZXNpcmVkWCA9IENFTlRFUl9YO1xuICAgIGxldCBwYW5TcGVlZCA9IDYuMjtcblxuICAgIGlmICh0aGlzLnNjcmVlbiA9PT0gJ3RpdGxlJyB8fCB0aGlzLnNjcmVlbiA9PT0gJ2dhbWVvdmVyJykge1xuICAgICAgLy8gR2VudGxlIHNjZW5pYyBkcmlmdCBhY3Jvc3MgdGhlIHNocmluZSBjb3VydHlhcmQgdG8gc2hvd2Nhc2UgcGFyYWxsYXggZGVwdGhcbiAgICAgIGRlc2lyZWRYID0gQ0VOVEVSX1ggKyBNYXRoLnNpbih0aGlzLmVsYXBzZWRUaW1lICogMC4zOCkgKiAxODA7XG4gICAgICBwYW5TcGVlZCA9IDMuMDtcbiAgICB9IGVsc2UgaWYgKHRoaXMuc2NyZWVuID09PSAncGxheWluZycpIHtcbiAgICAgIGlmICh0aGlzLmhhbmVBY3RpdmUpIHtcbiAgICAgICAgaWYgKHRoaXMuaGFuZUxhc3RIaXR0ZXIgPT09ICdwbGF5ZXInKSB7XG4gICAgICAgICAgLy8gVHJhY2sgdGhlIHBsYXllcidzIHNob3QgZHJhbWF0aWNhbGx5IGFjcm9zcyB0aGUgd2lkZSBjb3VydHlhcmQgdG93YXJkIFN1bWlyZVxuICAgICAgICAgIGRlc2lyZWRYID0gUGhhc2VyLk1hdGguTGluZWFyKHRoaXMucGxheWVyWCArIDE4MCwgdGhpcy5oYW5lWCwgMC43Mik7XG4gICAgICAgICAgcGFuU3BlZWQgPSB0aGlzLmhhbmVJc1Bvd2VyID8gMTEuNSA6IDcuNTtcbiAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAvLyBLZWVwIEFrYW5lIGFuZCB0aGUgaW5jb21pbmcgc2h1dHRsZWNvY2sgY29tZm9ydGFibHkgZnJhbWVkIGZvciBzaGFycCB0aW1pbmdcbiAgICAgICAgICBkZXNpcmVkWCA9IFBoYXNlci5NYXRoLkxpbmVhcih0aGlzLnBsYXllclggKyAxNTAsIHRoaXMuaGFuZVgsIDAuNDQpO1xuICAgICAgICAgIHBhblNwZWVkID0gNy4yO1xuICAgICAgICB9XG4gICAgICB9IGVsc2Uge1xuICAgICAgICBkZXNpcmVkWCA9XG4gICAgICAgICAgdGhpcy5uZXh0U2VydmVyID09PSAncGxheWVyJyA/IHRoaXMucGxheWVyWCArIDIyMCA6IHRoaXMuY3B1WCAtIDI0MDtcbiAgICAgICAgcGFuU3BlZWQgPSA1LjA7XG4gICAgICB9XG4gICAgfVxuXG4gICAgZGVzaXJlZFggPSBQaGFzZXIuTWF0aC5DbGFtcChkZXNpcmVkWCwgdGhpcy5jYW1NaW5YLCB0aGlzLmNhbU1heFgpO1xuICAgIGNvbnN0IGFscGhhID0gMSAtIE1hdGguZXhwKC1kdCAqIHBhblNwZWVkKTtcbiAgICB0aGlzLmNhbVggPSBQaGFzZXIuTWF0aC5MaW5lYXIodGhpcy5jYW1YLCBkZXNpcmVkWCwgYWxwaGEpO1xuICB9XG5cbiAgcHJpdmF0ZSB1cGRhdGVPZmZzY3JlZW5JbmRpY2F0b3JzKCk6IHZvaWQge1xuICAgIGlmICh0aGlzLnNjcmVlbiAhPT0gJ3BsYXlpbmcnKSB7XG4gICAgICB0aGlzLmNwdU9mZnNjcmVlbkNvbnRhaW5lci5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICAgIHRoaXMuaGFuZU9mZnNjcmVlbkNvbnRhaW5lci5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICAgIHJldHVybjtcbiAgICB9XG5cbiAgICBjb25zdCB3ID0gdGhpcy5zY2FsZS53aWR0aDtcbiAgICBjb25zdCBoID0gdGhpcy5zY2FsZS5oZWlnaHQ7XG5cbiAgICAvLyAxLiBDUFUgb2ZmLXNjcmVlbiBiYWRnZSAobGVmdC9yaWdodCBlZGdlIHdpdGggcG9ydHJhaXQgKyBwdWxzaW5nIGFycm93KVxuICAgIGNvbnN0IGNwdVNjcmVlblggPSB0aGlzLndvcmxkT2Zmc2V0WCArIHRoaXMuY3B1WCAqIHRoaXMud29ybGRab29tO1xuICAgIGNvbnN0IG1heEJhZGdlWSA9IHRoaXMudG91Y2hTd2luZ0NvbnRhaW5lci52aXNpYmxlXG4gICAgICA/IE1hdGgubWluKGggLSA5NSwgdGhpcy50b3VjaFN3aW5nUmVjdC55IC0gNDYpXG4gICAgICA6IGggLSA5NTtcbiAgICBjb25zdCBjcHVTY3JlZW5ZID0gUGhhc2VyLk1hdGguQ2xhbXAoXG4gICAgICB0aGlzLndvcmxkT2Zmc2V0WSArIChHUk9VTkRfWSAtIDEyNSkgKiB0aGlzLndvcmxkWm9vbSxcbiAgICAgIDEwOCxcbiAgICAgIE1hdGgubWF4KDEwOCwgbWF4QmFkZ2VZKVxuICAgICk7XG4gICAgY29uc3QgbWFyZ2luID0gMzg7XG4gICAgaWYgKGNwdVNjcmVlblggPiB3IC0gMTgpIHtcbiAgICAgIGNvbnN0IHB1bHNlID0gTWF0aC5zaW4odGhpcy5lbGFwc2VkVGltZSAqIDEwKSAqIDM7XG4gICAgICB0aGlzLmNwdU9mZnNjcmVlbkNvbnRhaW5lci5zZXRWaXNpYmxlKHRydWUpO1xuICAgICAgdGhpcy5jcHVPZmZzY3JlZW5Db250YWluZXIuc2V0UG9zaXRpb24odyAtIG1hcmdpbiwgY3B1U2NyZWVuWSk7XG4gICAgICB0aGlzLmNwdU9mZnNjcmVlbkFycm93LnNldFRleHQoJ1x1MjVCNicpO1xuICAgICAgdGhpcy5jcHVPZmZzY3JlZW5BcnJvdy5zZXRQb3NpdGlvbigyOCArIHB1bHNlLCAwKTtcbiAgICB9IGVsc2UgaWYgKGNwdVNjcmVlblggPCAxOCkge1xuICAgICAgY29uc3QgcHVsc2UgPSBNYXRoLnNpbih0aGlzLmVsYXBzZWRUaW1lICogMTApICogMztcbiAgICAgIHRoaXMuY3B1T2Zmc2NyZWVuQ29udGFpbmVyLnNldFZpc2libGUodHJ1ZSk7XG4gICAgICB0aGlzLmNwdU9mZnNjcmVlbkNvbnRhaW5lci5zZXRQb3NpdGlvbihtYXJnaW4sIGNwdVNjcmVlblkpO1xuICAgICAgdGhpcy5jcHVPZmZzY3JlZW5BcnJvdy5zZXRUZXh0KCdcdTI1QzAnKTtcbiAgICAgIHRoaXMuY3B1T2Zmc2NyZWVuQXJyb3cuc2V0UG9zaXRpb24oLTI4IC0gcHVsc2UsIDApO1xuICAgIH0gZWxzZSB7XG4gICAgICB0aGlzLmNwdU9mZnNjcmVlbkNvbnRhaW5lci5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICB9XG5cbiAgICAvLyAyLiBIaWdoLWxvYiBzaHV0dGxlY29jayB0b3AtZWRnZSBpbmRpY2F0b3IgaWYgaGFuZSByaXNlcyBhYm92ZSB0b3Agb2Ygc2NyZWVuXG4gICAgaWYgKHRoaXMuaGFuZUFjdGl2ZSkge1xuICAgICAgY29uc3QgaGFuZVNjcmVlblggPSB0aGlzLndvcmxkT2Zmc2V0WCArIHRoaXMuaGFuZVggKiB0aGlzLndvcmxkWm9vbTtcbiAgICAgIGNvbnN0IGhhbmVTY3JlZW5ZID0gdGhpcy53b3JsZE9mZnNldFkgKyB0aGlzLmhhbmVZICogdGhpcy53b3JsZFpvb207XG4gICAgICBpZiAoaGFuZVNjcmVlblkgPCAyMCkge1xuICAgICAgICB0aGlzLmhhbmVPZmZzY3JlZW5Db250YWluZXIuc2V0VmlzaWJsZSh0cnVlKTtcbiAgICAgICAgdGhpcy5oYW5lT2Zmc2NyZWVuQ29udGFpbmVyLnNldFBvc2l0aW9uKFxuICAgICAgICAgIFBoYXNlci5NYXRoLkNsYW1wKGhhbmVTY3JlZW5YLCAzNCwgdyAtIDM0KSxcbiAgICAgICAgICAxMDRcbiAgICAgICAgKTtcbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIHRoaXMuaGFuZU9mZnNjcmVlbkNvbnRhaW5lci5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICAgIH1cbiAgICB9IGVsc2Uge1xuICAgICAgdGhpcy5oYW5lT2Zmc2NyZWVuQ29udGFpbmVyLnNldFZpc2libGUoZmFsc2UpO1xuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgdXBkYXRlSGludEJhcih3OiBudW1iZXIsIGg6IG51bWJlcik6IHZvaWQge1xuICAgIGNvbnN0IG1vZGUgPSB0aGlzLmlucHV0TWdyID8gdGhpcy5pbnB1dE1nci5nZXRNb2RlKCkgOiAnbW91c2UnO1xuICAgIGxldCBtc2cgPSAnXHU1REU2XHUzMEFGXHUzMEVBXHUzMEMzXHUzMEFGXHVGRjFBXHU2QTJBXHU2MzJGXHUzMDhBIFx1RkYwRiBcdTUzRjNcdTMwQUZcdTMwRUFcdTMwQzNcdTMwQUZcdUZGMUFcdTRFMEJcdTMwNEJcdTMwODlcdTMwNTlcdTMwNEZcdTMwNDRcdTRFMEFcdTMwNTIgXHVGRjBGIFx1OTU3N1x1NjJCQ1x1MzA1N1x1RkYxQVx1NTI5Qlx1MzBDMVx1MzBFM1x1MzBGQ1x1MzBCOCc7XG4gICAgaWYgKG1vZGUgPT09ICdrZXlib2FyZCcpIHtcbiAgICAgIG1zZyA9ICdcdTIxOTBcdTIxOTJcdTMwRkJBRFx1RkYxQVx1NzlGQlx1NTJENSBcdUZGMEYgU3BhY2VcdTMwRkJaXHVGRjFBXHU2QTJBXHU2MzJGXHUzMDhBIFx1RkYwRiBYXHUzMEZCU2hpZnRcdUZGMUFcdTMwNTlcdTMwNEZcdTMwNDRcdTRFMEFcdTMwNTJcdUZGMDhcdTk1NzdcdTYyQkNcdTMwNTdcdTMwQzFcdTMwRTNcdTMwRkNcdTMwQjhcdUZGMDknO1xuICAgIH0gZWxzZSBpZiAobW9kZSA9PT0gJ3RvdWNoJykge1xuICAgICAgbXNnID0gJ1x1MzA2QVx1MzA1RVx1MzA2M1x1MzA2Nlx1NzlGQlx1NTJENSBcdUZGMEYgXHUzMERDXHUzMEJGXHUzMEYzXHU5NTc3XHU2MkJDXHUzMDU3XHUzMDY3XHUzMEMxXHUzMEUzXHUzMEZDXHUzMEI4IFx1RkYwRiBcdTRFMEFcdTMwQjlcdTMwRUZcdTMwQTRcdTMwRDdcdTMwNjdcdTMwNTlcdTMwNEZcdTMwNDRcdTRFMEFcdTMwNTInO1xuICAgIH0gZWxzZSBpZiAobW9kZSA9PT0gJ2dhbWVwYWQnKSB7XG4gICAgICBtc2cgPSAnXHUzMEI5XHUzMEM2XHUzMEEzXHUzMEMzXHUzMEFGXHVGRjFBXHU3OUZCXHU1MkQ1IFx1RkYwRiBBXHUzMEZCWFx1RkYxQVx1NkEyQVx1NjMyRlx1MzA4QSBcdUZGMEYgQlx1MzBGQllcdUZGMUFcdTMwNTlcdTMwNEZcdTMwNDRcdTRFMEFcdTMwNTJcdUZGMDhcdTk1NzdcdTYyQkNcdTMwNTdcdTMwQzFcdTMwRTNcdTMwRkNcdTMwQjhcdUZGMDknO1xuICAgIH1cbiAgICB0aGlzLmh1ZEhpbnRUZXh0LnNldFRleHQobXNnKTtcbiAgICB0aGlzLmh1ZEhpbnRUZXh0LnNldEZvbnRTaXplKHcgPCA1NDAgPyAnMTFweCcgOiAnMTNweCcpO1xuXG4gICAgY29uc3QgcGFkWCA9IDE0O1xuICAgIGNvbnN0IGJ3ID0gTWF0aC5taW4odyAtIDIwLCB0aGlzLmh1ZEhpbnRUZXh0LndpZHRoICsgcGFkWCAqIDIpO1xuICAgIGNvbnN0IGJoID0gMjg7XG4gICAgY29uc3QgYnggPSB3IC8gMjtcbiAgICBjb25zdCBieSA9IGggLSAxNCAtIGJoIC8gMjtcbiAgICB0aGlzLmh1ZEhpbnRUZXh0LnNldFBvc2l0aW9uKGJ4LCBieSk7XG4gICAgdGhpcy5odWRIaW50QmcuY2xlYXIoKTtcbiAgICB0aGlzLmh1ZEhpbnRCZy5maWxsU3R5bGUoMHgyODEzMGUsIDAuNzIpO1xuICAgIHRoaXMuaHVkSGludEJnLmZpbGxSb3VuZGVkUmVjdChieCAtIGJ3IC8gMiwgYnkgLSBiaCAvIDIsIGJ3LCBiaCwgMTIpO1xuICAgIHRoaXMuaHVkSGludEJnLmxpbmVTdHlsZSgxLjUsIDB4ZThiOTU0LCAwLjUpO1xuICAgIHRoaXMuaHVkSGludEJnLnN0cm9rZVJvdW5kZWRSZWN0KGJ4IC0gYncgLyAyLCBieSAtIGJoIC8gMiwgYncsIGJoLCAxMik7XG4gIH1cblxuICBwcml2YXRlIHJlZnJlc2hIdWRJbmsoKTogdm9pZCB7XG4gICAgY29uc3QgcFNpemUgPSB0aGlzLmh1ZFBsYXllclBvcnRyYWl0LmRpc3BsYXlXaWR0aDtcbiAgICB0aGlzLmh1ZFBsYXllcklua0dmeC5jbGVhcigpO1xuICAgIGRyYXdBbGxTY3JpYmJsZXMoXG4gICAgICB0aGlzLmh1ZFBsYXllcklua0dmeCxcbiAgICAgIHRoaXMucGxheWVyU2NyaWJibGVzLFxuICAgICAgdGhpcy5odWRQbGF5ZXJQb3J0cmFpdC54LFxuICAgICAgdGhpcy5odWRQbGF5ZXJQb3J0cmFpdC55IC0gcFNpemUgKiAwLjAxNSxcbiAgICAgIHBTaXplICogMC4yMVxuICAgICk7XG5cbiAgICBjb25zdCBjU2l6ZSA9IHRoaXMuaHVkQ3B1UG9ydHJhaXQuZGlzcGxheVdpZHRoO1xuICAgIHRoaXMuaHVkQ3B1SW5rR2Z4LmNsZWFyKCk7XG4gICAgZHJhd0FsbFNjcmliYmxlcyhcbiAgICAgIHRoaXMuaHVkQ3B1SW5rR2Z4LFxuICAgICAgdGhpcy5jcHVTY3JpYmJsZXMsXG4gICAgICB0aGlzLmh1ZENwdVBvcnRyYWl0LngsXG4gICAgICB0aGlzLmh1ZENwdVBvcnRyYWl0LnkgKyBjU2l6ZSAqIDAuMDIsXG4gICAgICBjU2l6ZSAqIDAuMjA1XG4gICAgKTtcbiAgfVxuXG4gIC8qKlxuICAgKiBSZS1yZW5kZXJzIHRoZSBzdW1pLWluayBzY3JpYmJsZSBHcmFwaGljcyBmb3IgYm90aCBwbGF5YWJsZSBzcHJpdGVzIGluIGxvY2FsIGZhY2Ugc3BhY2UuXG4gICAqIENhbGxlZCBvbmx5IHdoZW4gc2NyaWJibGVzIGNoYW5nZSAobWF0Y2ggcmVzZXQgb3IgcGVuYWx0eSBjb21wbGV0aW9uKSBzbyBwZXItZnJhbWUgdXBkYXRlc1xuICAgKiB1c2UgcHVyZSBHUFUgbWF0cml4IHRyYW5zZm9ybXMgd2l0aCB6ZXJvIEdyYXBoaWNzIHRlc3NlbGxhdGlvbiBvdmVyaGVhZC5cbiAgICovXG4gIHByaXZhdGUgcmVmcmVzaENoYXJhY3RlckZhY2VJbmsoKTogdm9pZCB7XG4gICAgaWYgKHRoaXMucGxheWVyRmFjZUlua0dmeCkge1xuICAgICAgdGhpcy5wbGF5ZXJGYWNlSW5rR2Z4LmNsZWFyKCk7XG4gICAgICBpZiAodGhpcy5wbGF5ZXJTY3JpYmJsZXMubGVuZ3RoID4gMCkge1xuICAgICAgICBkcmF3QWxsU2NyaWJibGVzKFxuICAgICAgICAgIHRoaXMucGxheWVyRmFjZUlua0dmeCxcbiAgICAgICAgICB0aGlzLnBsYXllclNjcmliYmxlcyxcbiAgICAgICAgICAwLFxuICAgICAgICAgIDAsXG4gICAgICAgICAgQ0hBUl9JTktfQkFTRV9SQURJVVMsXG4gICAgICAgICAgMC43MlxuICAgICAgICApO1xuICAgICAgfVxuICAgIH1cbiAgICBpZiAodGhpcy5jcHVGYWNlSW5rR2Z4KSB7XG4gICAgICB0aGlzLmNwdUZhY2VJbmtHZnguY2xlYXIoKTtcbiAgICAgIGlmICh0aGlzLmNwdVNjcmliYmxlcy5sZW5ndGggPiAwKSB7XG4gICAgICAgIGRyYXdBbGxTY3JpYmJsZXMoXG4gICAgICAgICAgdGhpcy5jcHVGYWNlSW5rR2Z4LFxuICAgICAgICAgIHRoaXMuY3B1U2NyaWJibGVzLFxuICAgICAgICAgIDAsXG4gICAgICAgICAgMCxcbiAgICAgICAgICBDSEFSX0lOS19CQVNFX1JBRElVUyxcbiAgICAgICAgICAwLjcyXG4gICAgICAgICk7XG4gICAgICB9XG4gICAgfVxuICAgIHRoaXMuc3luY0NoYXJhY3RlckZhY2VJbmsoKTtcbiAgfVxuXG4gIHByaXZhdGUgc2V0Q2hhcmFjdGVyUG9zZShcbiAgICBzcHJpdGU6IFBoYXNlci5HYW1lT2JqZWN0cy5TcHJpdGUsXG4gICAgdGV4dHVyZUtleTogc3RyaW5nLFxuICAgIGZyYW1lOiBudW1iZXJcbiAgKTogdm9pZCB7XG4gICAgaWYgKHNwcml0ZS50ZXh0dXJlLmtleSAhPT0gdGV4dHVyZUtleSkge1xuICAgICAgc3ByaXRlLnNldFRleHR1cmUodGV4dHVyZUtleSwgZnJhbWUpO1xuICAgIH0gZWxzZSBpZiAoTnVtYmVyKHNwcml0ZS5mcmFtZT8ubmFtZSA/PyAtMSkgIT09IGZyYW1lKSB7XG4gICAgICBzcHJpdGUuc2V0RnJhbWUoZnJhbWUpO1xuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgc3luY0NoYXJhY3RlckZhY2VJbmsoKTogdm9pZCB7XG4gICAgY29uc3QgcGxheWVyQW5jaG9ycyA9XG4gICAgICB0aGlzLnBsYXllclNwcml0ZT8udGV4dHVyZT8ua2V5ID09PSAncGxheWVyX2FrYW5lX3Njb29wJ1xuICAgICAgICA/IEFLQU5FX1NDT09QX0ZBQ0VfQU5DSE9SU1xuICAgICAgICA6IEFLQU5FX0ZBQ0VfQU5DSE9SUztcbiAgICBjb25zdCBjcHVBbmNob3JzID1cbiAgICAgIHRoaXMuY3B1U3ByaXRlPy50ZXh0dXJlPy5rZXkgPT09ICdjcHVfc3VtaXJlX3Njb29wJ1xuICAgICAgICA/IFNVTUlSRV9TQ09PUF9GQUNFX0FOQ0hPUlNcbiAgICAgICAgOiBTVU1JUkVfRkFDRV9BTkNIT1JTO1xuXG4gICAgdGhpcy5zeW5jT25lQ2hhcmFjdGVyRmFjZUluayhcbiAgICAgIHRoaXMucGxheWVyU3ByaXRlLFxuICAgICAgdGhpcy5wbGF5ZXJGYWNlSW5rR2Z4LFxuICAgICAgcGxheWVyQW5jaG9ycyxcbiAgICAgIHRoaXMucGxheWVyU2NyaWJibGVzXG4gICAgKTtcbiAgICB0aGlzLnN5bmNPbmVDaGFyYWN0ZXJGYWNlSW5rKFxuICAgICAgdGhpcy5jcHVTcHJpdGUsXG4gICAgICB0aGlzLmNwdUZhY2VJbmtHZngsXG4gICAgICBjcHVBbmNob3JzLFxuICAgICAgdGhpcy5jcHVTY3JpYmJsZXNcbiAgICApO1xuICB9XG5cbiAgcHJpdmF0ZSBzeW5jT25lQ2hhcmFjdGVyRmFjZUluayhcbiAgICBzcHJpdGU6IFBoYXNlci5HYW1lT2JqZWN0cy5TcHJpdGUgfCB1bmRlZmluZWQsXG4gICAgaW5rR2Z4OiBQaGFzZXIuR2FtZU9iamVjdHMuR3JhcGhpY3MgfCB1bmRlZmluZWQsXG4gICAgYW5jaG9yczogcmVhZG9ubHkgRmFjZUFuY2hvcltdLFxuICAgIHNjcmliYmxlczogcmVhZG9ubHkgU2NyaWJibGVUeXBlW11cbiAgKTogdm9pZCB7XG4gICAgaWYgKCFzcHJpdGUgfHwgIWlua0dmeCkgcmV0dXJuO1xuICAgIGlmIChzY3JpYmJsZXMubGVuZ3RoID09PSAwIHx8ICFzcHJpdGUudmlzaWJsZSkge1xuICAgICAgaW5rR2Z4LnNldFZpc2libGUoZmFsc2UpO1xuICAgICAgcmV0dXJuO1xuICAgIH1cblxuICAgIGNvbnN0IGZyYW1lSWR4ID0gTnVtYmVyKHNwcml0ZS5mcmFtZT8ubmFtZSA/PyAwKTtcbiAgICBjb25zdCBhbmNob3IgPSBhbmNob3JzW2ZyYW1lSWR4XSA/PyBhbmNob3JzWzBdO1xuICAgIGNvbnN0IHNpZ25YID0gc3ByaXRlLmZsaXBYID8gLTEgOiAxO1xuXG4gICAgY29uc3QgbG9jYWxYID0gKGFuY2hvci54IC0gc3ByaXRlLm9yaWdpblggKiBDSEFSX0ZSQU1FX1NJWkUpICogc3ByaXRlLnNjYWxlWCAqIHNpZ25YO1xuICAgIGNvbnN0IGxvY2FsWSA9IChhbmNob3IueSAtIHNwcml0ZS5vcmlnaW5ZICogQ0hBUl9GUkFNRV9TSVpFKSAqIHNwcml0ZS5zY2FsZVk7XG4gICAgY29uc3QgY29zID0gTWF0aC5jb3Moc3ByaXRlLnJvdGF0aW9uKTtcbiAgICBjb25zdCBzaW4gPSBNYXRoLnNpbihzcHJpdGUucm90YXRpb24pO1xuXG4gICAgaW5rR2Z4LnNldFZpc2libGUodHJ1ZSk7XG4gICAgaW5rR2Z4LnNldFBvc2l0aW9uKFxuICAgICAgc3ByaXRlLnggKyBsb2NhbFggKiBjb3MgLSBsb2NhbFkgKiBzaW4sXG4gICAgICBzcHJpdGUueSArIGxvY2FsWCAqIHNpbiArIGxvY2FsWSAqIGNvc1xuICAgICk7XG4gICAgaW5rR2Z4LnNldFNjYWxlKFxuICAgICAgKGFuY2hvci5yeCAvIENIQVJfSU5LX0JBU0VfUkFESVVTKSAqIHNwcml0ZS5zY2FsZVggKiBzaWduWCxcbiAgICAgIChhbmNob3IucnkgLyBDSEFSX0lOS19CQVNFX1JBRElVUykgKiBzcHJpdGUuc2NhbGVZXG4gICAgKTtcbiAgICBpbmtHZnguc2V0Um90YXRpb24oc3ByaXRlLnJvdGF0aW9uKTtcbiAgfVxuXG4gIHByaXZhdGUgc2V0U2NyZWVuKG5leHQ6IEdhbWVTY3JlZW4pOiB2b2lkIHtcbiAgICB0aGlzLnNjcmVlbiA9IG5leHQ7XG4gICAgdGhpcy50aXRsZUNvbnRhaW5lci5zZXRWaXNpYmxlKG5leHQgPT09ICd0aXRsZScpO1xuICAgIHRoaXMuaHVkQ29udGFpbmVyLnNldFZpc2libGUobmV4dCA9PT0gJ3BsYXlpbmcnIHx8IG5leHQgPT09ICdwZW5hbHR5Jyk7XG4gICAgdGhpcy5wZW5hbHR5Q29udGFpbmVyLnNldFZpc2libGUobmV4dCA9PT0gJ3BlbmFsdHknKTtcbiAgICB0aGlzLnJlc3VsdENvbnRhaW5lci5zZXRWaXNpYmxlKG5leHQgPT09ICdnYW1lb3ZlcicpO1xuXG4gICAgY29uc3Qgc2hvd1RvdWNoID1cbiAgICAgIG5leHQgPT09ICdwbGF5aW5nJyAmJlxuICAgICAgKHRoaXMuaW5wdXRNZ3I/LmdldE1vZGUoKSA9PT0gJ3RvdWNoJyB8fCB3aW5kb3cubWF0Y2hNZWRpYT8uKCcocG9pbnRlcjogY29hcnNlKScpLm1hdGNoZXMpO1xuICAgIHRoaXMudG91Y2hTd2luZ0NvbnRhaW5lci5zZXRWaXNpYmxlKHNob3dUb3VjaCk7XG4gICAgdGhpcy50b3VjaFVwcGVyQ29udGFpbmVyLnNldFZpc2libGUoc2hvd1RvdWNoKTtcblxuICAgIGlmIChuZXh0ICE9PSAncGxheWluZycpIHtcbiAgICAgIHRoaXMuY2FuY2VsQ2hhcmdlKCk7XG4gICAgICB0aGlzLmlucHV0TWdyPy5jbGVhckhvbGRzKCk7XG4gICAgICB0aGlzLmNwdU9mZnNjcmVlbkNvbnRhaW5lci5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICAgIHRoaXMuaGFuZU9mZnNjcmVlbkNvbnRhaW5lci5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICAgIHRoaXMuc2hha2VUaW1lciA9IDA7XG4gICAgICB0aGlzLmJhbm5lclRpbWVyID0gMDtcbiAgICAgIHRoaXMuYmFubmVyQ29udGFpbmVyLnNldFZpc2libGUoZmFsc2UpO1xuICAgICAgdGhpcy5wbGF5ZXJBcmNUaW1lciA9IDA7XG4gICAgICB0aGlzLmNwdUFyY1RpbWVyID0gMDtcbiAgICAgIHRoaXMuaW1wYWN0UmluZ1RpbWVyID0gMDtcbiAgICAgIHRoaXMucGxheWVyU3dpbmdBcmNTcHJpdGUuc2V0VmlzaWJsZShmYWxzZSk7XG4gICAgICB0aGlzLmNwdVN3aW5nQXJjU3ByaXRlLnNldFZpc2libGUoZmFsc2UpO1xuICAgICAgdGhpcy5pbXBhY3RSaW5nU3ByaXRlLnNldFZpc2libGUoZmFsc2UpO1xuICAgIH1cblxuICAgIGlmIChuZXh0ID09PSAndGl0bGUnKSB7XG4gICAgICB0aGlzLnJlYnVpbGRUaXRsZU92ZXJsYXkodGhpcy5zY2FsZS53aWR0aCwgdGhpcy5zY2FsZS5oZWlnaHQpO1xuICAgIH0gZWxzZSBpZiAobmV4dCA9PT0gJ2dhbWVvdmVyJykge1xuICAgICAgdGhpcy5yZWJ1aWxkUmVzdWx0T3ZlcmxheSh0aGlzLnNjYWxlLndpZHRoLCB0aGlzLnNjYWxlLmhlaWdodCk7XG4gICAgfVxuICB9XG5cbiAgcHVibGljIHN0YXJ0TWF0Y2goKTogdm9pZCB7XG4gICAgdGhpcy5hdWRpby51bmxvY2soKTtcbiAgICB0aGlzLmF1ZGlvLnN0YXJ0QmdtKCk7XG5cbiAgICB0aGlzLnJvdW5kID0gMTtcbiAgICB0aGlzLnBsYXllclNjb3JlID0gMDtcbiAgICB0aGlzLmNwdVNjb3JlID0gMDtcbiAgICB0aGlzLnJhbGx5ID0gMDtcbiAgICB0aGlzLm5leHRTZXJ2ZXIgPSAncGxheWVyJztcbiAgICB0aGlzLnBsYXllclNjcmliYmxlcyA9IFtdO1xuICAgIHRoaXMuY3B1U2NyaWJibGVzID0gW107XG4gICAgdGhpcy5wbGF5ZXJYID0gUExBWUVSX0hPTUVfWDtcbiAgICB0aGlzLmNwdVggPSBDUFVfSE9NRV9YO1xuICAgIHRoaXMuY2FtWCA9IFBoYXNlci5NYXRoLkNsYW1wKFBMQVlFUl9IT01FX1ggKyAyMjAsIHRoaXMuY2FtTWluWCwgdGhpcy5jYW1NYXhYKTtcbiAgICB0aGlzLmFwcGx5Q2FtZXJhVHJhbnNmb3JtKDAsIDApO1xuICAgIHRoaXMuc2V0Q2hhcmFjdGVyUG9zZSh0aGlzLnBsYXllclNwcml0ZSwgJ3BsYXllcl9ha2FuZScsIDApO1xuICAgIHRoaXMucGxheWVyU3ByaXRlLnNldFJvdGF0aW9uKDApO1xuICAgIHRoaXMucGxheWVyU3ByaXRlLmNsZWFyVGludCgpO1xuICAgIHRoaXMuc2V0Q2hhcmFjdGVyUG9zZSh0aGlzLmNwdVNwcml0ZSwgJ2NwdV9zdW1pcmUnLCAwKTtcbiAgICB0aGlzLmNwdVNwcml0ZS5zZXRSb3RhdGlvbigwKTtcbiAgICB0aGlzLmlucHV0TWdyLnJlc2V0UG9pbnRlclRhcmdldCgpO1xuICAgIHRoaXMuaW5wdXRNZ3IuY2xlYXJIb2xkcygpO1xuICAgIHRoaXMuY2FuY2VsQ2hhcmdlKCk7XG5cbiAgICB0aGlzLnNldFNjcmVlbigncGxheWluZycpO1xuICAgIHRoaXMudXBkYXRlSHVkVGV4dHMoKTtcbiAgICB0aGlzLnJlZnJlc2hIdWRJbmsoKTtcbiAgICB0aGlzLnJlZnJlc2hDaGFyYWN0ZXJGYWNlSW5rKCk7XG4gICAgdGhpcy5iZWdpblJvdW5kKCk7XG4gIH1cblxuICBwcml2YXRlIGJlZ2luUm91bmQoKTogdm9pZCB7XG4gICAgdGhpcy5yYWxseSA9IDA7XG4gICAgdGhpcy5wbGF5ZXJTd2luZ1RpbWVyID0gMDtcbiAgICB0aGlzLnBsYXllclN3aW5nQWN0aXZlID0gMDtcbiAgICB0aGlzLnBsYXllclN3aW5nQ29vbGRvd24gPSAwO1xuICAgIHRoaXMucGxheWVyRmxpbmNoVGltZXIgPSAwO1xuICAgIHRoaXMuY3B1U3dpbmdUaW1lciA9IDA7XG4gICAgdGhpcy5jcHVTd2luZ0FjdGl2ZSA9IDA7XG4gICAgdGhpcy5jcHVTd2luZ0Nvb2xkb3duID0gMDtcbiAgICB0aGlzLmNwdUZsaW5jaFRpbWVyID0gMDtcbiAgICB0aGlzLmNhbmNlbENoYXJnZSgpO1xuXG4gICAgdGhpcy5oYW5lQWN0aXZlID0gZmFsc2U7XG4gICAgdGhpcy5oYW5lSXNTbWFzaCA9IGZhbHNlO1xuICAgIHRoaXMuaGFuZUlzUG93ZXIgPSBmYWxzZTtcbiAgICB0aGlzLmhhbmVJc0xvYiA9IGZhbHNlO1xuICAgIHRoaXMuaGFuZUdyYXZpdHlNdWx0ID0gMTtcbiAgICB0aGlzLmhhbmVEcmFnTXVsdCA9IDE7XG4gICAgdGhpcy5oYW5lU3ByaXRlLnNldFZpc2libGUoZmFsc2UpO1xuICAgIHRoaXMuaGFuZVNoYWRvdy5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICB0aGlzLnRpbWluZ1JpbmdTcHJpdGUuc2V0VmlzaWJsZShmYWxzZSk7XG4gICAgdGhpcy5jbGVhckhhbmVUcmFpbCgpO1xuXG4gICAgdGhpcy5zZXJ2ZVRpbWVyID0gMC44NTtcbiAgICB0aGlzLmF1ZGlvLnBsYXlSb3VuZFN0YXJ0KCk7XG4gICAgdGhpcy5zaG93QmFubmVyKGBcdTdCMkMgJHt0aGlzLnJvdW5kfSBcdTYyMjZcdUZGMDFgLCAwLjk1KTtcbiAgICB0aGlzLnVwZGF0ZUh1ZFRleHRzKCk7XG4gIH1cblxuICBwcml2YXRlIGNsZWFySGFuZVRyYWlsKCk6IHZvaWQge1xuICAgIHRoaXMuaGFuZVRyYWlsUG9pbnRzLmxlbmd0aCA9IDA7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCB0aGlzLmhhbmVUcmFpbFNwcml0ZXMubGVuZ3RoOyBpKyspIHtcbiAgICAgIHRoaXMuaGFuZVRyYWlsU3ByaXRlc1tpXS5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICB9XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCB0aGlzLmhhbmVHaG9zdFNwcml0ZXMubGVuZ3RoOyBpKyspIHtcbiAgICAgIHRoaXMuaGFuZUdob3N0U3ByaXRlc1tpXS5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIGNhbmNlbENoYXJnZSgpOiB2b2lkIHtcbiAgICB0aGlzLmlzQ2hhcmdpbmcgPSBmYWxzZTtcbiAgICB0aGlzLmNoYXJnZVRpbWUgPSAwO1xuICAgIHRoaXMuY2hhcmdlTWF4Tm90aWZpZWQgPSBmYWxzZTtcbiAgICB0aGlzLmNoYXJnZVNwYXJrVGltZXIgPSAwO1xuICAgIGlmICh0aGlzLmNoYXJnZUNvbnRhaW5lcikge1xuICAgICAgdGhpcy5jaGFyZ2VDb250YWluZXIuc2V0VmlzaWJsZShmYWxzZSk7XG4gICAgfVxuICAgIGlmICh0aGlzLnBsYXllclNwcml0ZSkge1xuICAgICAgdGhpcy5wbGF5ZXJTcHJpdGUuY2xlYXJUaW50KCk7XG4gICAgfVxuICB9XG5cbiAgLyoqIENvbXB1dGVzIGV4YWN0IGluaXRpYWwgKHZ4LCB2eSkgdG8gYXJyaXZlIGF0ICh0YXJnZXRYLCB0YXJnZXRZKSBpbiBmbGlnaHRUaW1lIHVuZGVyIGV4cG9uZW50aWFsIGFpciBkcmFnICovXG4gIHByaXZhdGUgc29sdmVCYWxsaXN0aWNWZWxvY2l0eShcbiAgICBzdGFydFg6IG51bWJlcixcbiAgICBzdGFydFk6IG51bWJlcixcbiAgICB0YXJnZXRYOiBudW1iZXIsXG4gICAgdGFyZ2V0WTogbnVtYmVyLFxuICAgIGZsaWdodFRpbWU6IG51bWJlcixcbiAgICBncmF2aXR5TXVsdDogbnVtYmVyLFxuICAgIGRyYWdNdWx0OiBudW1iZXJcbiAgKTogeyB2eDogbnVtYmVyOyB2eTogbnVtYmVyIH0ge1xuICAgIGNvbnN0IGcgPSBIQU5FX0dSQVZJVFkgKiBncmF2aXR5TXVsdDtcbiAgICBjb25zdCBkID0gSEFORV9BSVJfRFJBR19YICogZHJhZ011bHQ7XG4gICAgY29uc3QgZWZmZWN0aXZlVGltZVggPSBkID4gMC4wMDEgPyAoMSAtIE1hdGguZXhwKC1kICogZmxpZ2h0VGltZSkpIC8gZCA6IGZsaWdodFRpbWU7XG4gICAgY29uc3QgdnggPSAodGFyZ2V0WCAtIHN0YXJ0WCkgLyBNYXRoLm1heCgwLjA1LCBlZmZlY3RpdmVUaW1lWCk7XG4gICAgY29uc3QgdnkgPSAodGFyZ2V0WSAtIHN0YXJ0WSAtIDAuNSAqIGcgKiBmbGlnaHRUaW1lICogZmxpZ2h0VGltZSkgLyBmbGlnaHRUaW1lO1xuICAgIHJldHVybiB7IHZ4LCB2eSB9O1xuICB9XG5cbiAgLyoqIFBpY2tzIGEgdGFyZ2V0IFggd2l0aGluIGZyb250IChcdTMwQ0RcdTMwQzNcdTMwQzhcdTVCQzRcdTMwOEEvXHU2MjRCXHU1MjREKSwgbWlkIChcdTRFMkRcdTU5MkUpLCBvciBkZWVwIChcdTU5NjUpIG9mIHRoZSBzcGVjaWZpZWQgY291cnQgaGFsZiAqL1xuICBwcml2YXRlIHBpY2tDb3VydFpvbmVYKHRhcmdldFNpZGU6IFNpZGUsIHpvbmU6ICdmcm9udCcgfCAnbWlkJyB8ICdkZWVwJyk6IG51bWJlciB7XG4gICAgaWYgKHRhcmdldFNpZGUgPT09ICdwbGF5ZXInKSB7XG4gICAgICBpZiAoem9uZSA9PT0gJ2Zyb250JykgcmV0dXJuIFBoYXNlci5NYXRoLkJldHdlZW4oODM1LCAxMDE1KTtcbiAgICAgIGlmICh6b25lID09PSAnbWlkJykgcmV0dXJuIFBoYXNlci5NYXRoLkJldHdlZW4oNTQ1LCA4MjUpO1xuICAgICAgcmV0dXJuIFBoYXNlci5NYXRoLkJldHdlZW4oMjcwLCA1MzUpO1xuICAgIH1cbiAgICBpZiAoem9uZSA9PT0gJ2Zyb250JykgcmV0dXJuIFBoYXNlci5NYXRoLkJldHdlZW4oMTIyNSwgMTQwNSk7XG4gICAgaWYgKHpvbmUgPT09ICdtaWQnKSByZXR1cm4gUGhhc2VyLk1hdGguQmV0d2VlbigxNDE1LCAxNjk1KTtcbiAgICByZXR1cm4gUGhhc2VyLk1hdGguQmV0d2VlbigxNzA1LCAxOTU1KTtcbiAgfVxuXG4gIHByaXZhdGUgbGF1bmNoU2VydmUoKTogdm9pZCB7XG4gICAgdGhpcy5oYW5lQWN0aXZlID0gdHJ1ZTtcbiAgICB0aGlzLmhhbmVJc1NtYXNoID0gZmFsc2U7XG4gICAgdGhpcy5oYW5lSXNQb3dlciA9IGZhbHNlO1xuICAgIHRoaXMuaGFuZUlzTG9iID0gZmFsc2U7XG4gICAgdGhpcy5oYW5lR3Jhdml0eU11bHQgPSAxLjA7XG4gICAgdGhpcy5oYW5lRHJhZ011bHQgPSAxLjA1O1xuICAgIHRoaXMuY2xlYXJIYW5lVHJhaWwoKTtcbiAgICB0aGlzLmhhbmVTcHJpdGUuc2V0VmlzaWJsZSh0cnVlKTtcbiAgICB0aGlzLmhhbmVTaGFkb3cuc2V0VmlzaWJsZSh0cnVlKTtcblxuICAgIGlmICh0aGlzLm5leHRTZXJ2ZXIgPT09ICdwbGF5ZXInKSB7XG4gICAgICB0aGlzLmhhbmVMYXN0SGl0dGVyID0gJ3BsYXllcic7XG4gICAgICB0aGlzLmhhbmVYID0gdGhpcy5wbGF5ZXJYICsgNTg7XG4gICAgICB0aGlzLmhhbmVZID0gR1JPVU5EX1kgLSAxNDU7XG4gICAgICBjb25zdCB0YXJnZXRYID0gUGhhc2VyLk1hdGguQ2xhbXAodGhpcy5jcHVYIC0gMTEwLCAxMzQwLCAxNjgwKTtcbiAgICAgIGNvbnN0IHZlbCA9IHRoaXMuc29sdmVCYWxsaXN0aWNWZWxvY2l0eShcbiAgICAgICAgdGhpcy5oYW5lWCxcbiAgICAgICAgdGhpcy5oYW5lWSxcbiAgICAgICAgdGFyZ2V0WCxcbiAgICAgICAgR1JPVU5EX1kgLSA3NixcbiAgICAgICAgMS4xOCxcbiAgICAgICAgdGhpcy5oYW5lR3Jhdml0eU11bHQsXG4gICAgICAgIHRoaXMuaGFuZURyYWdNdWx0XG4gICAgICApO1xuICAgICAgdGhpcy5oYW5lVnggPSB2ZWwudng7XG4gICAgICB0aGlzLmhhbmVWeSA9IHZlbC52eTtcbiAgICAgIHRoaXMucGxheWVyU3dpbmdUeXBlID0gJ25vcm1hbCc7XG4gICAgICB0aGlzLnBsYXllclN3aW5nRHVyYXRpb24gPSAwLjIyO1xuICAgICAgdGhpcy5wbGF5ZXJTd2luZ1RpbWVyID0gMC4yMjtcbiAgICAgIHRoaXMuc2V0Q2hhcmFjdGVyUG9zZSh0aGlzLnBsYXllclNwcml0ZSwgJ3BsYXllcl9ha2FuZScsIDIpO1xuICAgICAgdGhpcy5hdWRpby5wbGF5SGl0KCdnb29kJyk7XG4gICAgICB0aGlzLnNwYXduSGl0QnVyc3QodGhpcy5oYW5lWCwgdGhpcy5oYW5lWSwgZmFsc2UsIGZhbHNlKTtcbiAgICB9IGVsc2Uge1xuICAgICAgdGhpcy5oYW5lTGFzdEhpdHRlciA9ICdjcHUnO1xuICAgICAgdGhpcy5oYW5lWCA9IHRoaXMuY3B1WCAtIDU4O1xuICAgICAgdGhpcy5oYW5lWSA9IEdST1VORF9ZIC0gMTQ1O1xuICAgICAgY29uc3QgdGFyZ2V0WCA9IFBoYXNlci5NYXRoLkNsYW1wKHRoaXMucGxheWVyWCArIDExMCwgNTYwLCA5MDApO1xuICAgICAgY29uc3QgdmVsID0gdGhpcy5zb2x2ZUJhbGxpc3RpY1ZlbG9jaXR5KFxuICAgICAgICB0aGlzLmhhbmVYLFxuICAgICAgICB0aGlzLmhhbmVZLFxuICAgICAgICB0YXJnZXRYLFxuICAgICAgICBHUk9VTkRfWSAtIDc2LFxuICAgICAgICAxLjIyLFxuICAgICAgICB0aGlzLmhhbmVHcmF2aXR5TXVsdCxcbiAgICAgICAgdGhpcy5oYW5lRHJhZ011bHRcbiAgICAgICk7XG4gICAgICB0aGlzLmhhbmVWeCA9IHZlbC52eDtcbiAgICAgIHRoaXMuaGFuZVZ5ID0gdmVsLnZ5O1xuICAgICAgdGhpcy5jcHVTd2luZ1R5cGUgPSAnbm9ybWFsJztcbiAgICAgIHRoaXMuY3B1U3dpbmdEdXJhdGlvbiA9IDAuMjI7XG4gICAgICB0aGlzLmNwdVN3aW5nVGltZXIgPSAwLjIyO1xuICAgICAgdGhpcy5zZXRDaGFyYWN0ZXJQb3NlKHRoaXMuY3B1U3ByaXRlLCAnY3B1X3N1bWlyZScsIDIpO1xuICAgICAgdGhpcy5hdWRpby5wbGF5SGl0KCdnb29kJyk7XG4gICAgICB0aGlzLnNwYXduSGl0QnVyc3QodGhpcy5oYW5lWCwgdGhpcy5oYW5lWSwgZmFsc2UsIGZhbHNlKTtcbiAgICB9XG4gICAgdGhpcy5zeW5jQ2hhcmFjdGVyRmFjZUluaygpO1xuICAgIHRoaXMucGxhbkNwdVJldHVybigpO1xuICB9XG5cbiAgcHJpdmF0ZSBzaG93QmFubmVyKHRleHQ6IHN0cmluZywgZHVyYXRpb24gPSAxLjApOiB2b2lkIHtcbiAgICB0aGlzLmJhbm5lclRleHQuc2V0VGV4dCh0ZXh0KTtcbiAgICBjb25zdCBidyA9IE1hdGgubWF4KDIyMCwgdGhpcy5iYW5uZXJUZXh0LndpZHRoICsgNjQpO1xuICAgIGNvbnN0IGJoID0gNjg7XG4gICAgdGhpcy5iYW5uZXJCZy5jbGVhcigpO1xuICAgIHRoaXMuYmFubmVyQmcuZmlsbFN0eWxlKDB4NDYxNTExLCAwLjkpO1xuICAgIHRoaXMuYmFubmVyQmcuZmlsbFJvdW5kZWRSZWN0KC1idyAvIDIsIC1iaCAvIDIsIGJ3LCBiaCwgMTYpO1xuICAgIHRoaXMuYmFubmVyQmcubGluZVN0eWxlKDMsIDB4ZmZkOTdkLCAxKTtcbiAgICB0aGlzLmJhbm5lckJnLnN0cm9rZVJvdW5kZWRSZWN0KC1idyAvIDIsIC1iaCAvIDIsIGJ3LCBiaCwgMTYpO1xuXG4gICAgdGhpcy5iYW5uZXJDb250YWluZXIuc2V0VmlzaWJsZSh0cnVlKTtcbiAgICB0aGlzLmJhbm5lckNvbnRhaW5lci5zZXRTY2FsZSgwLjg1KTtcbiAgICB0aGlzLmJhbm5lclRpbWVyID0gZHVyYXRpb247XG4gIH1cblxuICBwcml2YXRlIHVwZGF0ZUh1ZFRleHRzKCk6IHZvaWQge1xuICAgIGNvbnN0IGRpZmZMYWJlbCA9IERJRkZJQ1VMVFlfQ09ORklHU1t0aGlzLmRpZmZpY3VsdHldLmxhYmVsO1xuICAgIHRoaXMuaHVkUm91bmRUZXh0LnNldFRleHQoYFx1N0IyQyR7TWF0aC5taW4odGhpcy5yb3VuZCwgTUFYX1JPVU5EUyl9XHU2MjI2IC8gXHU1MTY4JHtNQVhfUk9VTkRTfVx1NjIyNlx1RkYwOCR7ZGlmZkxhYmVsfVx1RkYwOWApO1xuICAgIHRoaXMuaHVkUmFsbHlUZXh0LnNldFRleHQoYFx1MzBFOVx1MzBFQVx1MzBGQyAke3RoaXMucmFsbHl9YCk7XG4gICAgdGhpcy5odWRQbGF5ZXJTY29yZVRleHQuc2V0VGV4dChTdHJpbmcodGhpcy5wbGF5ZXJTY29yZSkpO1xuICAgIHRoaXMuaHVkQ3B1U2NvcmVUZXh0LnNldFRleHQoU3RyaW5nKHRoaXMuY3B1U2NvcmUpKTtcbiAgfVxuXG4gIHVwZGF0ZShfdGltZTogbnVtYmVyLCBkZWx0YU1zOiBudW1iZXIpOiB2b2lkIHtcbiAgICBpZiAodGhpcy5wYXVzZWQpIHJldHVybjtcbiAgICBjb25zdCBkdCA9IE1hdGgubWluKGRlbHRhTXMgLyAxMDAwLCAwLjA1KTtcbiAgICB0aGlzLnN0ZXBTaW11bGF0aW9uKGR0KTtcbiAgfVxuXG4gIHB1YmxpYyBzdGVwU2ltdWxhdGlvbihkdDogbnVtYmVyKTogdm9pZCB7XG4gICAgdGhpcy5lbGFwc2VkVGltZSArPSBkdDtcbiAgICB0aGlzLnVwZGF0ZVBldGFscyhkdCk7XG4gICAgdGhpcy51cGRhdGVDYWxsb3V0cyhkdCk7XG4gICAgdGhpcy51cGRhdGVCdXJzdHMoZHQpO1xuICAgIHRoaXMudXBkYXRlV2luZFN0cmVha3MoZHQpO1xuICAgIHRoaXMudXBkYXRlSW1wYWN0UmluZyhkdCk7XG4gICAgdGhpcy51cGRhdGVTd2luZ0FyY3MoZHQpO1xuXG4gICAgY29uc3QgcHJldk1vZGUgPSB0aGlzLmlucHV0TWdyLmdldE1vZGUoKTtcbiAgICBjb25zdCBpbnB1dCA9IHRoaXMuaW5wdXRNZ3IucG9sbCgpO1xuICAgIGlmIChpbnB1dC5tb2RlICE9PSBwcmV2TW9kZSkge1xuICAgICAgdGhpcy51cGRhdGVIaW50QmFyKHRoaXMuc2NhbGUud2lkdGgsIHRoaXMuc2NhbGUuaGVpZ2h0KTtcbiAgICAgIGNvbnN0IHNob3dUb3VjaCA9XG4gICAgICAgIHRoaXMuc2NyZWVuID09PSAncGxheWluZycgJiZcbiAgICAgICAgKGlucHV0Lm1vZGUgPT09ICd0b3VjaCcgfHwgd2luZG93Lm1hdGNoTWVkaWE/LignKHBvaW50ZXI6IGNvYXJzZSknKS5tYXRjaGVzKTtcbiAgICAgIHRoaXMudG91Y2hTd2luZ0NvbnRhaW5lci5zZXRWaXNpYmxlKHNob3dUb3VjaCk7XG4gICAgICB0aGlzLnRvdWNoVXBwZXJDb250YWluZXIuc2V0VmlzaWJsZShzaG93VG91Y2gpO1xuICAgIH1cblxuICAgIGlmICh0aGlzLmJhbm5lclRpbWVyID4gMCkge1xuICAgICAgdGhpcy5iYW5uZXJUaW1lciAtPSBkdDtcbiAgICAgIHRoaXMuYmFubmVyQ29udGFpbmVyLnNldFNjYWxlKFxuICAgICAgICBQaGFzZXIuTWF0aC5MaW5lYXIodGhpcy5iYW5uZXJDb250YWluZXIuc2NhbGVYLCAxLCBNYXRoLm1pbigxLCBkdCAqIDE0KSlcbiAgICAgICk7XG4gICAgICBpZiAodGhpcy5iYW5uZXJUaW1lciA8PSAwKSB7XG4gICAgICAgIHRoaXMuYmFubmVyQ29udGFpbmVyLnNldFZpc2libGUoZmFsc2UpO1xuICAgICAgfVxuICAgIH1cblxuICAgIC8vIFNtb290aCBjYW1lcmEgcGFuICsgc2NyZWVuIHNoYWtlIG9uIHdvcmxkUm9vdCAoc2luZ2xlIGNhbWVyYSwgemVybyBtYXRyaXggb3ZlcmhlYWQpXG4gICAgdGhpcy51cGRhdGVDYW1lcmFQYW4oZHQpO1xuICAgIGxldCBzaGFrZVggPSAwO1xuICAgIGxldCBzaGFrZVkgPSAwO1xuICAgIGlmICh0aGlzLnNoYWtlVGltZXIgPiAwKSB7XG4gICAgICB0aGlzLnNoYWtlVGltZXIgPSBNYXRoLm1heCgwLCB0aGlzLnNoYWtlVGltZXIgLSBkdCk7XG4gICAgICBjb25zdCByYXRpbyA9IHRoaXMuc2hha2VUaW1lciAvIE1hdGgubWF4KHRoaXMuc2hha2VNYXhUaW1lciwgMC4wMSk7XG4gICAgICBjb25zdCBtYWcgPSB0aGlzLnNoYWtlSW50ZW5zaXR5ICogcmF0aW8gKiB0aGlzLndvcmxkWm9vbTtcbiAgICAgIHNoYWtlWCA9IChNYXRoLnJhbmRvbSgpIC0gMC41KSAqIG1hZyAqIDI7XG4gICAgICBzaGFrZVkgPSAoTWF0aC5yYW5kb20oKSAtIDAuNSkgKiBtYWcgKiAyO1xuICAgIH1cbiAgICB0aGlzLmFwcGx5Q2FtZXJhVHJhbnNmb3JtKHNoYWtlWCwgc2hha2VZKTtcbiAgICB0aGlzLnVwZGF0ZU9mZnNjcmVlbkluZGljYXRvcnMoKTtcblxuICAgIGlmICh0aGlzLnNjcmVlbiA9PT0gJ3RpdGxlJykge1xuICAgICAgdGhpcy5hbmltYXRlSWRsZVBvc2UoKTtcbiAgICAgIGlmIChpbnB1dC5tZW51RGlyICE9PSAwKSB7XG4gICAgICAgIGNvbnN0IGlkeCA9IERJRkZJQ1VMVFlfT1JERVIuaW5kZXhPZih0aGlzLmRpZmZpY3VsdHkpO1xuICAgICAgICBjb25zdCBuZXh0SWR4ID0gUGhhc2VyLk1hdGguQ2xhbXAoaWR4ICsgaW5wdXQubWVudURpciwgMCwgRElGRklDVUxUWV9PUkRFUi5sZW5ndGggLSAxKTtcbiAgICAgICAgaWYgKG5leHRJZHggIT09IGlkeCkge1xuICAgICAgICAgIHRoaXMuc2V0RGlmZmljdWx0eShESUZGSUNVTFRZX09SREVSW25leHRJZHhdKTtcbiAgICAgICAgICB0aGlzLmF1ZGlvLnBsYXlVaUNsaWNrKCk7XG4gICAgICAgIH1cbiAgICAgIH1cbiAgICAgIGlmIChpbnB1dC5jb25maXJtUHJlc3NlZCkge1xuICAgICAgICB0aGlzLmF1ZGlvLnVubG9jaygpO1xuICAgICAgICB0aGlzLmF1ZGlvLnBsYXlVaUNsaWNrKCk7XG4gICAgICAgIHRoaXMuc3RhcnRNYXRjaCgpO1xuICAgICAgfVxuICAgICAgcmV0dXJuO1xuICAgIH1cblxuICAgIGlmICh0aGlzLnNjcmVlbiA9PT0gJ2dhbWVvdmVyJykge1xuICAgICAgdGhpcy5hbmltYXRlSWRsZVBvc2UoKTtcbiAgICAgIGlmIChpbnB1dC5jb25maXJtUHJlc3NlZCkge1xuICAgICAgICB0aGlzLmF1ZGlvLnBsYXlVaUNsaWNrKCk7XG4gICAgICAgIHRoaXMuc3RhcnRNYXRjaCgpO1xuICAgICAgfVxuICAgICAgcmV0dXJuO1xuICAgIH1cblxuICAgIGlmICh0aGlzLnNjcmVlbiA9PT0gJ3BlbmFsdHknKSB7XG4gICAgICB0aGlzLnVwZGF0ZVBlbmFsdHlBbmltYXRpb24oZHQsIGlucHV0LmNvbmZpcm1QcmVzc2VkIHx8IGlucHV0LnN3aW5nUmVsZWFzZVR5cGUgIT09IG51bGwpO1xuICAgICAgcmV0dXJuO1xuICAgIH1cblxuICAgIC8vIFBsYXlpbmcgc3RhdGVcbiAgICBpZiAodGhpcy5oaXRTdG9wVGltZXIgPiAwKSB7XG4gICAgICB0aGlzLmhpdFN0b3BUaW1lciA9IE1hdGgubWF4KDAsIHRoaXMuaGl0U3RvcFRpbWVyIC0gZHQpO1xuICAgICAgcmV0dXJuO1xuICAgIH1cblxuICAgIGlmICh0aGlzLnNlcnZlVGltZXIgPiAwKSB7XG4gICAgICB0aGlzLnNlcnZlVGltZXIgLT0gZHQ7XG4gICAgICB0aGlzLnVwZGF0ZVBsYXllck1vdmVtZW50KGR0LCBpbnB1dCk7XG4gICAgICB0aGlzLnVwZGF0ZUNwdUFJKGR0KTtcbiAgICAgIHRoaXMuc3luY0NoYXJhY3RlclNwcml0ZXMoKTtcbiAgICAgIGlmICh0aGlzLnNlcnZlVGltZXIgPD0gMCkge1xuICAgICAgICB0aGlzLmxhdW5jaFNlcnZlKCk7XG4gICAgICB9XG4gICAgICByZXR1cm47XG4gICAgfVxuXG4gICAgdGhpcy51cGRhdGVQbGF5ZXJNb3ZlbWVudChkdCwgaW5wdXQpO1xuICAgIHRoaXMudXBkYXRlUGxheWVyQ2hhcmdlQW5kU3dpbmcoZHQsIGlucHV0LmNoYXJnZUhvbGRUeXBlLCBpbnB1dC5zd2luZ1JlbGVhc2VUeXBlKTtcbiAgICB0aGlzLnVwZGF0ZUNwdUFJKGR0KTtcbiAgICB0aGlzLnVwZGF0ZUNwdVN3aW5nKGR0KTtcbiAgICB0aGlzLnVwZGF0ZUhhbmUoZHQpO1xuICAgIHRoaXMuc3luY0NoYXJhY3RlclNwcml0ZXMoKTtcbiAgfVxuXG4gIHByaXZhdGUgYW5pbWF0ZUlkbGVQb3NlKCk6IHZvaWQge1xuICAgIGNvbnN0IGJvYiA9IE1hdGguc2luKHRoaXMuZWxhcHNlZFRpbWUgKiAzLjIpICogMC4wMTI7XG4gICAgdGhpcy5zZXRDaGFyYWN0ZXJQb3NlKHRoaXMucGxheWVyU3ByaXRlLCAncGxheWVyX2FrYW5lJywgMCk7XG4gICAgdGhpcy5wbGF5ZXJTcHJpdGUuc2V0UG9zaXRpb24odGhpcy5wbGF5ZXJYLCBHUk9VTkRfWSk7XG4gICAgdGhpcy5wbGF5ZXJTcHJpdGUuc2V0U2NhbGUoMC42NiAtIGJvYiwgMC42NiArIGJvYik7XG4gICAgdGhpcy5wbGF5ZXJTcHJpdGUuc2V0Um90YXRpb24oMCk7XG4gICAgdGhpcy5zZXRDaGFyYWN0ZXJQb3NlKHRoaXMuY3B1U3ByaXRlLCAnY3B1X3N1bWlyZScsIDApO1xuICAgIHRoaXMuY3B1U3ByaXRlLnNldFBvc2l0aW9uKHRoaXMuY3B1WCwgR1JPVU5EX1kpO1xuICAgIHRoaXMuY3B1U3ByaXRlLnNldFNjYWxlKDAuNjYgKyBib2IsIDAuNjYgLSBib2IpO1xuICAgIHRoaXMuY3B1U3ByaXRlLnNldFJvdGF0aW9uKDApO1xuICAgIHRoaXMuc3luY0NoYXJhY3RlckZhY2VJbmsoKTtcbiAgfVxuXG4gIHByaXZhdGUgdXBkYXRlUGxheWVyTW92ZW1lbnQoXG4gICAgZHQ6IG51bWJlcixcbiAgICBpbnB1dDogeyBtb3ZlQXhpczogbnVtYmVyOyB0YXJnZXRXb3JsZFg6IG51bWJlciB8IG51bGwgfVxuICApOiB2b2lkIHtcbiAgICBjb25zdCBiYXNlU3BlZWQgPSA2ODA7XG4gICAgY29uc3QgbWF4U3BlZWQgPSB0aGlzLmlzQ2hhcmdpbmcgPyBiYXNlU3BlZWQgKiAwLjc2IDogYmFzZVNwZWVkO1xuICAgIGNvbnN0IHByZXZYID0gdGhpcy5wbGF5ZXJYO1xuXG4gICAgaWYgKE1hdGguYWJzKGlucHV0Lm1vdmVBeGlzKSA+IDAuMDEpIHtcbiAgICAgIHRoaXMucGxheWVyWCArPSBpbnB1dC5tb3ZlQXhpcyAqIG1heFNwZWVkICogZHQ7XG4gICAgfSBlbHNlIGlmIChpbnB1dC50YXJnZXRXb3JsZFggIT09IG51bGwpIHtcbiAgICAgIGNvbnN0IGRlc2lyZWQgPSBQaGFzZXIuTWF0aC5DbGFtcChpbnB1dC50YXJnZXRXb3JsZFgsIFBMQVlFUl9NSU5fWCwgUExBWUVSX01BWF9YKTtcbiAgICAgIGNvbnN0IGRpZmYgPSBkZXNpcmVkIC0gdGhpcy5wbGF5ZXJYO1xuICAgICAgY29uc3Qgc3RlcCA9IE1hdGguc2lnbihkaWZmKSAqIE1hdGgubWluKE1hdGguYWJzKGRpZmYpLCBtYXhTcGVlZCAqIDEuNDUgKiBkdCk7XG4gICAgICB0aGlzLnBsYXllclggKz0gc3RlcDtcbiAgICB9XG5cbiAgICB0aGlzLnBsYXllclggPSBQaGFzZXIuTWF0aC5DbGFtcCh0aGlzLnBsYXllclgsIFBMQVlFUl9NSU5fWCwgUExBWUVSX01BWF9YKTtcbiAgICB0aGlzLnBsYXllclZ4ID0gKHRoaXMucGxheWVyWCAtIHByZXZYKSAvIE1hdGgubWF4KGR0LCAwLjAwMSk7XG4gIH1cblxuICBwcml2YXRlIHVwZGF0ZVBsYXllckNoYXJnZUFuZFN3aW5nKFxuICAgIGR0OiBudW1iZXIsXG4gICAgY2hhcmdlSG9sZFR5cGU6IFN3aW5nVHlwZSB8IG51bGwsXG4gICAgc3dpbmdSZWxlYXNlVHlwZTogU3dpbmdUeXBlIHwgbnVsbFxuICApOiB2b2lkIHtcbiAgICAvLyAxLiBUcmlnZ2VyIHN3aW5nIG9uIHJlbGVhc2UgKG9yIHF1aWNrIHRhcC9zd2lwZSlcbiAgICBpZiAoc3dpbmdSZWxlYXNlVHlwZSAhPT0gbnVsbCkge1xuICAgICAgY29uc3QgcmF3UmF0aW8gPSB0aGlzLmlzQ2hhcmdpbmdcbiAgICAgICAgPyBQaGFzZXIuTWF0aC5DbGFtcCh0aGlzLmNoYXJnZVRpbWUgLyBNQVhfQ0hBUkdFX1RJTUUsIDAsIDEpXG4gICAgICAgIDogMDtcbiAgICAgIGNvbnN0IGVmZmVjdGl2ZVBvd2VyID0gdGhpcy5jaGFyZ2VUaW1lID49IFFVSUNLX1RBUF9USFJFU0hPTEQgPyByYXdSYXRpbyA6IDA7XG4gICAgICB0aGlzLmNhbmNlbENoYXJnZSgpO1xuICAgICAgdGhpcy50cnlTdGFydFBsYXllclN3aW5nKHN3aW5nUmVsZWFzZVR5cGUsIGVmZmVjdGl2ZVBvd2VyKTtcbiAgICB9IGVsc2UgaWYgKGNoYXJnZUhvbGRUeXBlICE9PSBudWxsICYmIHRoaXMucGxheWVyU3dpbmdDb29sZG93biA8PSAwKSB7XG4gICAgICAvLyAyLiBBY2N1bXVsYXRlIGNoYXJnZSB3aGlsZSBob2xkaW5nXG4gICAgICBpZiAoIXRoaXMuaXNDaGFyZ2luZyB8fCB0aGlzLmNoYXJnZVR5cGUgIT09IGNoYXJnZUhvbGRUeXBlKSB7XG4gICAgICAgIHRoaXMuaXNDaGFyZ2luZyA9IHRydWU7XG4gICAgICAgIHRoaXMuY2hhcmdlVHlwZSA9IGNoYXJnZUhvbGRUeXBlO1xuICAgICAgICB0aGlzLmNoYXJnZVRpbWUgPSAwO1xuICAgICAgICB0aGlzLmNoYXJnZU1heE5vdGlmaWVkID0gZmFsc2U7XG4gICAgICB9XG4gICAgICB0aGlzLmNoYXJnZVRpbWUgPSBNYXRoLm1pbihNQVhfQ0hBUkdFX1RJTUUsIHRoaXMuY2hhcmdlVGltZSArIGR0KTtcbiAgICAgIGNvbnN0IHJhdGlvID0gdGhpcy5jaGFyZ2VUaW1lIC8gTUFYX0NIQVJHRV9USU1FO1xuXG4gICAgICBpZiAocmF0aW8gPj0gMC45OCAmJiAhdGhpcy5jaGFyZ2VNYXhOb3RpZmllZCkge1xuICAgICAgICB0aGlzLmNoYXJnZU1heE5vdGlmaWVkID0gdHJ1ZTtcbiAgICAgICAgdGhpcy5hdWRpby5wbGF5Q2hhcmdlTWF4KCk7XG4gICAgICB9XG5cbiAgICAgIC8vIFNob3cgY2hhcmdlIGdhdWdlIG9uY2UgaGVsZCBwYXN0IHF1aWNrLXRhcCB0aHJlc2hvbGRcbiAgICAgIGlmICh0aGlzLmNoYXJnZVRpbWUgPj0gMC4wOSkge1xuICAgICAgICB0aGlzLmNoYXJnZUNvbnRhaW5lci5zZXRWaXNpYmxlKHRydWUpO1xuICAgICAgICB0aGlzLmNoYXJnZUNvbnRhaW5lci5zZXRQb3NpdGlvbih0aGlzLnBsYXllclgsIEdST1VORF9ZICsgMjgpO1xuICAgICAgICB0aGlzLmNoYXJnZUJhckZpbGwuc2V0U2NhbGUoTWF0aC5tYXgoMC4wMiwgcmF0aW8pLCAxKTtcblxuICAgICAgICBpZiAocmF0aW8gPj0gMC45Mikge1xuICAgICAgICAgIGNvbnN0IHB1bHNlID0gTWF0aC5zaW4odGhpcy5lbGFwc2VkVGltZSAqIDI4KSA+IDA7XG4gICAgICAgICAgdGhpcy5jaGFyZ2VCYXJGaWxsLnNldEZpbGxTdHlsZShwdWxzZSA/IDB4ZmZmNDljIDogMHhmZmI4MmUsIDEpO1xuICAgICAgICAgIHRoaXMuY2hhcmdlTWF4TGFiZWwuc2V0VmlzaWJsZSh0cnVlKTtcbiAgICAgICAgICB0aGlzLmNoYXJnZU1heExhYmVsLnNldFRleHQodGhpcy5jaGFyZ2VUeXBlID09PSAndXBwZXInID8gJ01BWCBcdTMwRURcdTMwRDZcdUZGMDEnIDogJ01BWFx1RkYwMScpO1xuICAgICAgICAgIHRoaXMuY2hhcmdlTWF4TGFiZWwuc2V0Q29sb3IodGhpcy5jaGFyZ2VUeXBlID09PSAndXBwZXInID8gJyM4ZWYwZmYnIDogJyNmZmU4NmInKTtcblxuICAgICAgICAgIC8vIEVtaXQgc3VidGxlIHJpc2luZyBzcGFya3MgYXQgTUFYIGNoYXJnZVxuICAgICAgICAgIHRoaXMuY2hhcmdlU3BhcmtUaW1lciAtPSBkdDtcbiAgICAgICAgICBpZiAodGhpcy5jaGFyZ2VTcGFya1RpbWVyIDw9IDApIHtcbiAgICAgICAgICAgIHRoaXMuY2hhcmdlU3BhcmtUaW1lciA9IDAuMDg7XG4gICAgICAgICAgICB0aGlzLnNwYXduQ2hhcmdlU3BhcmsoXG4gICAgICAgICAgICAgIHRoaXMucGxheWVyWCArIFBoYXNlci5NYXRoLkJldHdlZW4oLTM2LCAzNiksXG4gICAgICAgICAgICAgIEdST1VORF9ZIC0gUGhhc2VyLk1hdGguQmV0d2VlbigyMCwgMTEwKSxcbiAgICAgICAgICAgICAgdGhpcy5jaGFyZ2VUeXBlID09PSAndXBwZXInID8gMHg3ZWU4ZmYgOiAweGZmZTI2NlxuICAgICAgICAgICAgKTtcbiAgICAgICAgICB9XG4gICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgdGhpcy5jaGFyZ2VNYXhMYWJlbC5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICAgICAgICBjb25zdCBjb2wgPVxuICAgICAgICAgICAgdGhpcy5jaGFyZ2VUeXBlID09PSAndXBwZXInXG4gICAgICAgICAgICAgID8gcmF0aW8gPiAwLjVcbiAgICAgICAgICAgICAgICA/IDB4NDVkNmZmXG4gICAgICAgICAgICAgICAgOiAweDhiZTlmZlxuICAgICAgICAgICAgICA6IHJhdGlvID4gMC41XG4gICAgICAgICAgICAgICAgPyAweGZmN2IyOVxuICAgICAgICAgICAgICAgIDogMHhmZmUwNjY7XG4gICAgICAgICAgdGhpcy5jaGFyZ2VCYXJGaWxsLnNldEZpbGxTdHlsZShjb2wsIDEpO1xuICAgICAgICB9XG4gICAgICB9XG4gICAgfSBlbHNlIGlmICh0aGlzLmlzQ2hhcmdpbmcpIHtcbiAgICAgIHRoaXMuY2FuY2VsQ2hhcmdlKCk7XG4gICAgfVxuXG4gICAgLy8gMy4gQWR2YW5jZSBhY3RpdmUgc3dpbmcgdGltZXJzXG4gICAgaWYgKHRoaXMucGxheWVyU3dpbmdUaW1lciA+IDApIHtcbiAgICAgIHRoaXMucGxheWVyU3dpbmdUaW1lciA9IE1hdGgubWF4KDAsIHRoaXMucGxheWVyU3dpbmdUaW1lciAtIGR0KTtcbiAgICB9XG4gICAgaWYgKHRoaXMucGxheWVyU3dpbmdBY3RpdmUgPiAwKSB7XG4gICAgICB0aGlzLnBsYXllclN3aW5nQWN0aXZlID0gTWF0aC5tYXgoMCwgdGhpcy5wbGF5ZXJTd2luZ0FjdGl2ZSAtIGR0KTtcbiAgICAgIGlmICghdGhpcy5wbGF5ZXJTd2luZ0hpdFVzZWQgJiYgdGhpcy5oYW5lQWN0aXZlICYmIHRoaXMuaGFuZUxhc3RIaXR0ZXIgPT09ICdjcHUnKSB7XG4gICAgICAgIHRoaXMuY2hlY2tQbGF5ZXJIaXQoKTtcbiAgICAgIH1cbiAgICB9XG4gICAgaWYgKHRoaXMucGxheWVyU3dpbmdDb29sZG93biA+IDApIHtcbiAgICAgIHRoaXMucGxheWVyU3dpbmdDb29sZG93biA9IE1hdGgubWF4KDAsIHRoaXMucGxheWVyU3dpbmdDb29sZG93biAtIGR0KTtcbiAgICB9XG4gICAgaWYgKHRoaXMucGxheWVyRmxpbmNoVGltZXIgPiAwKSB7XG4gICAgICB0aGlzLnBsYXllckZsaW5jaFRpbWVyID0gTWF0aC5tYXgoMCwgdGhpcy5wbGF5ZXJGbGluY2hUaW1lciAtIGR0KTtcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIHRyeVN0YXJ0UGxheWVyU3dpbmcodHlwZTogU3dpbmdUeXBlLCBwb3dlcjogbnVtYmVyKTogdm9pZCB7XG4gICAgaWYgKHRoaXMucGxheWVyU3dpbmdDb29sZG93biA+IDApIHJldHVybjtcbiAgICB0aGlzLnBsYXllclN3aW5nVHlwZSA9IHR5cGU7XG4gICAgdGhpcy5wbGF5ZXJTd2luZ1Bvd2VyID0gcG93ZXI7XG4gICAgdGhpcy5wbGF5ZXJTd2luZ0R1cmF0aW9uID0gdHlwZSA9PT0gJ3VwcGVyJyA/IDAuMzQgOiAwLjI2O1xuICAgIHRoaXMucGxheWVyU3dpbmdUaW1lciA9IHRoaXMucGxheWVyU3dpbmdEdXJhdGlvbjtcbiAgICB0aGlzLnBsYXllclN3aW5nQWN0aXZlID0gdHlwZSA9PT0gJ3VwcGVyJyA/IDAuMjQgOiAwLjIxO1xuICAgIHRoaXMucGxheWVyU3dpbmdDb29sZG93biA9IHR5cGUgPT09ICd1cHBlcicgPyAwLjM2IDogMC4zMjtcbiAgICB0aGlzLnBsYXllclN3aW5nSGl0VXNlZCA9IGZhbHNlO1xuXG4gICAgdGhpcy5hdWRpby5wbGF5U3dpbmcodHlwZSwgcG93ZXIpO1xuICAgIHRoaXMuc2hvd1N3aW5nQXJjKCdwbGF5ZXInLCB0eXBlLCBwb3dlcik7XG5cbiAgICAvLyBDaGVjayBpbW1lZGlhdGUgaGl0IG9uIHRoZSBmaXJzdCBmcmFtZSBzbyB0aWdodCB0aW1pbmcgZmVlbHMgcmF6b3Itc2hhcnBcbiAgICBpZiAodGhpcy5oYW5lQWN0aXZlICYmIHRoaXMuaGFuZUxhc3RIaXR0ZXIgPT09ICdjcHUnKSB7XG4gICAgICB0aGlzLmNoZWNrUGxheWVySGl0KCk7XG4gICAgfVxuICB9XG5cbiAgcHJpdmF0ZSBzaG93U3dpbmdBcmMoc2lkZTogU2lkZSwgdHlwZTogU3dpbmdUeXBlLCBwb3dlcjogbnVtYmVyKTogdm9pZCB7XG4gICAgY29uc3QgaXNVcHBlciA9IHR5cGUgPT09ICd1cHBlcic7XG4gICAgaWYgKHNpZGUgPT09ICdwbGF5ZXInKSB7XG4gICAgICBjb25zdCBzcCA9IHRoaXMucGxheWVyU3dpbmdBcmNTcHJpdGU7XG4gICAgICBzcC5zZXRUZXh0dXJlKGlzVXBwZXIgPyAnc3dpbmdfYXJjX3VwcGVyX3RleCcgOiAnc3dpbmdfYXJjX3NpZGVfdGV4Jyk7XG4gICAgICBzcC5zZXRGbGlwWChmYWxzZSk7XG4gICAgICB0aGlzLnBsYXllckFyY1R5cGUgPSB0eXBlO1xuICAgICAgdGhpcy5wbGF5ZXJBcmNNYXhUaW1lciA9IGlzVXBwZXIgPyAwLjI4IDogMC4yMjtcbiAgICAgIHRoaXMucGxheWVyQXJjVGltZXIgPSB0aGlzLnBsYXllckFyY01heFRpbWVyO1xuICAgICAgdGhpcy5wbGF5ZXJBcmNCYXNlU2NhbGUgPSAoaXNVcHBlciA/IDAuODYgOiAxLjApICsgcG93ZXIgKiAwLjMyO1xuICAgICAgdGhpcy5wbGF5ZXJBcmNTdGFydFggPSB0aGlzLnBsYXllclggKyAoaXNVcHBlciA/IDU0IDogNTIpO1xuICAgICAgdGhpcy5wbGF5ZXJBcmNTdGFydFkgPSBHUk9VTkRfWSAtIChpc1VwcGVyID8gMTAyIDogMTE4KTtcblxuICAgICAgc3Auc2V0UG9zaXRpb24odGhpcy5wbGF5ZXJBcmNTdGFydFgsIHRoaXMucGxheWVyQXJjU3RhcnRZKTtcbiAgICAgIHNwLnNldFNjYWxlKGlzVXBwZXIgPyB0aGlzLnBsYXllckFyY0Jhc2VTY2FsZSAqIDAuNzggOiB0aGlzLnBsYXllckFyY0Jhc2VTY2FsZSk7XG4gICAgICBzcC5zZXRSb3RhdGlvbihpc1VwcGVyID8gMC4zNCA6IDApO1xuICAgICAgY29uc3QgdGludCA9XG4gICAgICAgIHBvd2VyID49IDAuOTJcbiAgICAgICAgICA/IGlzVXBwZXJcbiAgICAgICAgICAgID8gMHg3ZWY2ZmZcbiAgICAgICAgICAgIDogMHhmZmM4M2JcbiAgICAgICAgICA6IGlzVXBwZXJcbiAgICAgICAgICAgID8gMHg3Y2U4ZmZcbiAgICAgICAgICAgIDogMHhmZmUxN2Q7XG4gICAgICBzcC5zZXRUaW50KHRpbnQpO1xuICAgICAgc3Auc2V0QWxwaGEoMC45Nik7XG4gICAgICBzcC5zZXRWaXNpYmxlKHRydWUpO1xuXG4gICAgICBpZiAoaXNVcHBlcikge1xuICAgICAgICB0aGlzLnNwYXduU2Nvb3BBcmNTcGFya3ModGhpcy5wbGF5ZXJYICsgMzQsIEdST1VORF9ZIC0gNzIsIDEsIHRpbnQsIHBvd2VyKTtcbiAgICAgIH1cbiAgICB9IGVsc2Uge1xuICAgICAgY29uc3Qgc3AgPSB0aGlzLmNwdVN3aW5nQXJjU3ByaXRlO1xuICAgICAgc3Auc2V0VGV4dHVyZShpc1VwcGVyID8gJ3N3aW5nX2FyY191cHBlcl90ZXgnIDogJ3N3aW5nX2FyY19zaWRlX3RleCcpO1xuICAgICAgc3Auc2V0RmxpcFgodHJ1ZSk7XG4gICAgICB0aGlzLmNwdUFyY1R5cGUgPSB0eXBlO1xuICAgICAgdGhpcy5jcHVBcmNNYXhUaW1lciA9IGlzVXBwZXIgPyAwLjI4IDogMC4xODtcbiAgICAgIHRoaXMuY3B1QXJjVGltZXIgPSB0aGlzLmNwdUFyY01heFRpbWVyO1xuICAgICAgdGhpcy5jcHVBcmNCYXNlU2NhbGUgPSBpc1VwcGVyID8gMC44NCA6IDEuMDtcbiAgICAgIHRoaXMuY3B1QXJjU3RhcnRYID0gdGhpcy5jcHVYIC0gKGlzVXBwZXIgPyA1NCA6IDUyKTtcbiAgICAgIHRoaXMuY3B1QXJjU3RhcnRZID0gR1JPVU5EX1kgLSAoaXNVcHBlciA/IDEwMiA6IDExOCk7XG5cbiAgICAgIHNwLnNldFBvc2l0aW9uKHRoaXMuY3B1QXJjU3RhcnRYLCB0aGlzLmNwdUFyY1N0YXJ0WSk7XG4gICAgICBzcC5zZXRTY2FsZShpc1VwcGVyID8gdGhpcy5jcHVBcmNCYXNlU2NhbGUgKiAwLjc4IDogdGhpcy5jcHVBcmNCYXNlU2NhbGUpO1xuICAgICAgc3Auc2V0Um90YXRpb24oaXNVcHBlciA/IC0wLjM0IDogMCk7XG4gICAgICBjb25zdCB0aW50ID0gaXNVcHBlciA/IDB4YjRkY2ZmIDogMHhkMGI4ZmY7XG4gICAgICBzcC5zZXRUaW50KHRpbnQpO1xuICAgICAgc3Auc2V0QWxwaGEoMC45Mik7XG4gICAgICBzcC5zZXRWaXNpYmxlKHRydWUpO1xuXG4gICAgICBpZiAoaXNVcHBlcikge1xuICAgICAgICB0aGlzLnNwYXduU2Nvb3BBcmNTcGFya3ModGhpcy5jcHVYIC0gMzQsIEdST1VORF9ZIC0gNzIsIC0xLCB0aW50LCAwLjIpO1xuICAgICAgfVxuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgc3Bhd25TY29vcEFyY1NwYXJrcyhcbiAgICBvcmlnaW5YOiBudW1iZXIsXG4gICAgb3JpZ2luWTogbnVtYmVyLFxuICAgIGRpcjogMSB8IC0xLFxuICAgIHRpbnQ6IG51bWJlcixcbiAgICBwb3dlcjogbnVtYmVyXG4gICk6IHZvaWQge1xuICAgIGNvbnN0IGNvdW50ID0gcG93ZXIgPj0gMC41ID8gNSA6IDM7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCBjb3VudDsgaSsrKSB7XG4gICAgICBjb25zdCBiID0gdGhpcy5hY3F1aXJlQnVyc3QoKTtcbiAgICAgIGlmICghYikgYnJlYWs7XG4gICAgICBjb25zdCBmcmFjID0gaSAvIE1hdGgubWF4KDEsIGNvdW50IC0gMSk7XG4gICAgICAvLyBTYW1wbGUgYWxvbmcgYSBsb3ctdG8taGlnaCBzY29vcGluZyBjdXJ2ZSBpbiBmcm9udCBvZiB0aGUgY2hhcmFjdGVyXG4gICAgICBjb25zdCBhbmdsZSA9IFBoYXNlci5NYXRoLkxpbmVhcihNYXRoLlBJICogMC40OCwgLU1hdGguUEkgKiAwLjM0LCBmcmFjKTtcbiAgICAgIGNvbnN0IHIgPSA1NiArIGZyYWMgKiAzNDtcbiAgICAgIGNvbnN0IHN4ID0gb3JpZ2luWCArIE1hdGguY29zKGFuZ2xlKSAqIHIgKiBkaXI7XG4gICAgICBjb25zdCBzeSA9IG9yaWdpblkgKyBNYXRoLnNpbihhbmdsZSkgKiByO1xuXG4gICAgICBiLmFjdGl2ZSA9IHRydWU7XG4gICAgICBiLnZ4ID0gZGlyICogUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKDU1LCAxMzApO1xuICAgICAgYi52eSA9IFBoYXNlci5NYXRoLkZsb2F0QmV0d2VlbigtMjYwLCAtMTUwKSAtIHBvd2VyICogNzA7XG4gICAgICBiLmdyYXZpdHkgPSAxMjA7XG4gICAgICBiLmxpZmUgPSAwO1xuICAgICAgYi5tYXhMaWZlID0gMC4yOCArIGZyYWMgKiAwLjE7XG4gICAgICBiLnN0YXJ0U2NhbGUgPSAwLjU1ICsgcG93ZXIgKiAwLjM1O1xuICAgICAgYi5zcHJpdGUuc2V0VGV4dHVyZSgnc3BhcmtfdGV4Jyk7XG4gICAgICBiLnNwcml0ZS5zZXRUaW50KHRpbnQpO1xuICAgICAgYi5zcHJpdGUuc2V0UG9zaXRpb24oc3gsIHN5KTtcbiAgICAgIGIuc3ByaXRlLnNldFNjYWxlKGIuc3RhcnRTY2FsZSk7XG4gICAgICBiLnNwcml0ZS5zZXRBbHBoYSgwLjkyKTtcbiAgICAgIGIuc3ByaXRlLnNldFZpc2libGUodHJ1ZSk7XG4gICAgfVxuICB9XG5cbiAgcHJpdmF0ZSB1cGRhdGVTd2luZ0FyY3MoZHQ6IG51bWJlcik6IHZvaWQge1xuICAgIGlmICh0aGlzLnBsYXllckFyY1RpbWVyID4gMCkge1xuICAgICAgdGhpcy5wbGF5ZXJBcmNUaW1lciA9IE1hdGgubWF4KDAsIHRoaXMucGxheWVyQXJjVGltZXIgLSBkdCk7XG4gICAgICBjb25zdCBwID0gMSAtIHRoaXMucGxheWVyQXJjVGltZXIgLyBNYXRoLm1heCh0aGlzLnBsYXllckFyY01heFRpbWVyLCAwLjAxKTtcbiAgICAgIGlmICh0aGlzLnBsYXllckFyY1R5cGUgPT09ICd1cHBlcicpIHtcbiAgICAgICAgY29uc3QgZWFzZU91dCA9IDEgLSAoMSAtIHApICogKDEgLSBwKTtcbiAgICAgICAgdGhpcy5wbGF5ZXJTd2luZ0FyY1Nwcml0ZS5zZXRQb3NpdGlvbihcbiAgICAgICAgICB0aGlzLnBsYXllckFyY1N0YXJ0WCArIGVhc2VPdXQgKiAxNixcbiAgICAgICAgICB0aGlzLnBsYXllckFyY1N0YXJ0WSAtIGVhc2VPdXQgKiA0NlxuICAgICAgICApO1xuICAgICAgICB0aGlzLnBsYXllclN3aW5nQXJjU3ByaXRlLnNldFJvdGF0aW9uKFBoYXNlci5NYXRoLkxpbmVhcigwLjM0LCAtMC4yMiwgZWFzZU91dCkpO1xuICAgICAgICB0aGlzLnBsYXllclN3aW5nQXJjU3ByaXRlLnNldFNjYWxlKFxuICAgICAgICAgIHRoaXMucGxheWVyQXJjQmFzZVNjYWxlICogUGhhc2VyLk1hdGguTGluZWFyKDAuNzgsIDEuMTIsIGVhc2VPdXQpXG4gICAgICAgICk7XG4gICAgICAgIGNvbnN0IGFscGhhID0gcCA8IDAuMiA/IFBoYXNlci5NYXRoLkxpbmVhcigwLjQ1LCAwLjk4LCBwIC8gMC4yKSA6ICgxIC0gKHAgLSAwLjIpIC8gMC44KSAqIDAuOTg7XG4gICAgICAgIHRoaXMucGxheWVyU3dpbmdBcmNTcHJpdGUuc2V0QWxwaGEoTWF0aC5tYXgoMCwgYWxwaGEpKTtcbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIHRoaXMucGxheWVyU3dpbmdBcmNTcHJpdGUuc2V0QWxwaGEoMSAtIHApO1xuICAgICAgfVxuICAgICAgaWYgKHRoaXMucGxheWVyQXJjVGltZXIgPD0gMCkge1xuICAgICAgICB0aGlzLnBsYXllclN3aW5nQXJjU3ByaXRlLnNldFZpc2libGUoZmFsc2UpO1xuICAgICAgfVxuICAgIH1cbiAgICBpZiAodGhpcy5jcHVBcmNUaW1lciA+IDApIHtcbiAgICAgIHRoaXMuY3B1QXJjVGltZXIgPSBNYXRoLm1heCgwLCB0aGlzLmNwdUFyY1RpbWVyIC0gZHQpO1xuICAgICAgY29uc3QgcCA9IDEgLSB0aGlzLmNwdUFyY1RpbWVyIC8gTWF0aC5tYXgodGhpcy5jcHVBcmNNYXhUaW1lciwgMC4wMSk7XG4gICAgICBpZiAodGhpcy5jcHVBcmNUeXBlID09PSAndXBwZXInKSB7XG4gICAgICAgIGNvbnN0IGVhc2VPdXQgPSAxIC0gKDEgLSBwKSAqICgxIC0gcCk7XG4gICAgICAgIHRoaXMuY3B1U3dpbmdBcmNTcHJpdGUuc2V0UG9zaXRpb24oXG4gICAgICAgICAgdGhpcy5jcHVBcmNTdGFydFggLSBlYXNlT3V0ICogMTYsXG4gICAgICAgICAgdGhpcy5jcHVBcmNTdGFydFkgLSBlYXNlT3V0ICogNDZcbiAgICAgICAgKTtcbiAgICAgICAgdGhpcy5jcHVTd2luZ0FyY1Nwcml0ZS5zZXRSb3RhdGlvbihQaGFzZXIuTWF0aC5MaW5lYXIoLTAuMzQsIDAuMjIsIGVhc2VPdXQpKTtcbiAgICAgICAgdGhpcy5jcHVTd2luZ0FyY1Nwcml0ZS5zZXRTY2FsZShcbiAgICAgICAgICB0aGlzLmNwdUFyY0Jhc2VTY2FsZSAqIFBoYXNlci5NYXRoLkxpbmVhcigwLjc4LCAxLjEyLCBlYXNlT3V0KVxuICAgICAgICApO1xuICAgICAgICBjb25zdCBhbHBoYSA9IHAgPCAwLjIgPyBQaGFzZXIuTWF0aC5MaW5lYXIoMC40NSwgMC45NCwgcCAvIDAuMikgOiAoMSAtIChwIC0gMC4yKSAvIDAuOCkgKiAwLjk0O1xuICAgICAgICB0aGlzLmNwdVN3aW5nQXJjU3ByaXRlLnNldEFscGhhKE1hdGgubWF4KDAsIGFscGhhKSk7XG4gICAgICB9IGVsc2Uge1xuICAgICAgICB0aGlzLmNwdVN3aW5nQXJjU3ByaXRlLnNldEFscGhhKDEgLSBwKTtcbiAgICAgIH1cbiAgICAgIGlmICh0aGlzLmNwdUFyY1RpbWVyIDw9IDApIHtcbiAgICAgICAgdGhpcy5jcHVTd2luZ0FyY1Nwcml0ZS5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICAgIH1cbiAgICB9XG4gIH1cblxuICBwcml2YXRlIGNoZWNrUGxheWVySGl0KCk6IHZvaWQge1xuICAgIGNvbnN0IGlzVXBwZXIgPSB0aGlzLnBsYXllclN3aW5nVHlwZSA9PT0gJ3VwcGVyJztcbiAgICAvLyBVcHBlciBzY29vcCBoYXMgYSBsb3dlciwgbW9yZSBnZW5lcm91cyBwaWNrdXAgem9uZSBmb3IgbG93IHNodXR0bGVzXG4gICAgY29uc3Qgc3RyaWtlWCA9IHRoaXMucGxheWVyWCArIChpc1VwcGVyID8gNTQgOiA2MCk7XG4gICAgY29uc3Qgc3RyaWtlWSA9IEdST1VORF9ZIC0gKGlzVXBwZXIgPyA4NCA6IDExNik7XG4gICAgY29uc3QgbWF4UmFuZ2UgPSBpc1VwcGVyID8gMTQ4IDogMTMyO1xuICAgIGNvbnN0IGR4ID0gdGhpcy5oYW5lWCAtIHN0cmlrZVg7XG4gICAgY29uc3QgZHkgPSB0aGlzLmhhbmVZIC0gc3RyaWtlWTtcbiAgICBjb25zdCBkaXN0ID0gTWF0aC5oeXBvdChkeCwgZHkpO1xuXG4gICAgaWYgKGRpc3QgPiBtYXhSYW5nZSkgcmV0dXJuO1xuXG4gICAgdGhpcy5wbGF5ZXJTd2luZ0hpdFVzZWQgPSB0cnVlO1xuICAgIGNvbnN0IHBvd2VyID0gdGhpcy5wbGF5ZXJTd2luZ1Bvd2VyO1xuICAgIGNvbnN0IGlzTWF4Q2hhcmdlID0gcG93ZXIgPj0gMC45MjtcbiAgICBjb25zdCBpc0NoYXJnZWQgPSBwb3dlciA+PSAwLjI1O1xuICAgIGNvbnN0IGlzUGVyZmVjdCA9IGlzVXBwZXJcbiAgICAgID8gZGlzdCA8IDc0XG4gICAgICA6IGRpc3QgPCA2MiAmJiB0aGlzLmhhbmVZIDwgR1JPVU5EX1kgLSA1NjtcbiAgICBjb25zdCBxdWFsaXR5OiBIaXRRdWFsaXR5ID0gaXNQZXJmZWN0IHx8IGlzTWF4Q2hhcmdlID8gJ3BlcmZlY3QnIDogJ2dvb2QnO1xuXG4gICAgdGhpcy5yYWxseSArPSAxO1xuICAgIHRoaXMuaGFuZUxhc3RIaXR0ZXIgPSAncGxheWVyJztcbiAgICB0aGlzLmhhbmVJc1Bvd2VyID0gaXNNYXhDaGFyZ2UgfHwgKGlzQ2hhcmdlZCAmJiBpc1BlcmZlY3QpO1xuICAgIHRoaXMuaGFuZUlzU21hc2ggPSAhaXNVcHBlciAmJiAoaXNQZXJmZWN0IHx8IGlzQ2hhcmdlZCk7XG4gICAgdGhpcy5oYW5lSXNMb2IgPSBpc1VwcGVyO1xuXG4gICAgY29uc3QgcmFsbHlCb29zdCA9IE1hdGgubWluKHRoaXMucmFsbHkgKiAxNCwgMTYwKTtcbiAgICBjb25zdCBjcHVGcm9udFRocmVzaG9sZCA9IENQVV9IT01FX1ggLSA0MDtcbiAgICBjb25zdCBkcm9wVGFyZ2V0WSA9IEdST1VORF9ZIC0gNTY7XG4gICAgY29uc3QgZHJpdmVUYXJnZXRZID0gR1JPVU5EX1kgLSA3NjtcblxuICAgIGlmIChpc1VwcGVyKSB7XG4gICAgICAvLyBVbmRlcmhhbmQgc2Nvb3AgbG9iOiBzb2FyaW5nIGhpZ2ggYXJjIHRoYXQgZHJvcHMgc3RlZXBseSBpbnRvIGZyb250LCBtaWQsIG9yIGRlZXAgY291cnRcbiAgICAgIGNvbnN0IGxvYlpvbmU6ICdmcm9udCcgfCAnbWlkJyB8ICdkZWVwJyA9IGlzQ2hhcmdlZFxuICAgICAgICA/IHRoaXMuY3B1WCA+PSBjcHVGcm9udFRocmVzaG9sZFxuICAgICAgICAgID8gJ2Zyb250J1xuICAgICAgICAgIDogJ2RlZXAnXG4gICAgICAgIDogTWF0aC5yYW5kb20oKSA8IDAuNTVcbiAgICAgICAgICA/ICdmcm9udCdcbiAgICAgICAgICA6IE1hdGgucmFuZG9tKCkgPCAwLjcyXG4gICAgICAgICAgICA/ICdtaWQnXG4gICAgICAgICAgICA6ICdkZWVwJztcbiAgICAgIGNvbnN0IHRhcmdldENwdVggPSB0aGlzLnBpY2tDb3VydFpvbmVYKCdjcHUnLCBsb2Jab25lKTtcbiAgICAgIC8vIEhpZ2hlciBncmF2aXR5ICsgcmVhbGlzdGljIHNodXR0bGVjb2NrIGRyYWcgY3JlYXRlcyBhIHRvd2VyaW5nIGFyYyB0aGF0IGRyb3BzIHN0ZWVwbHkgYXQgdGFyZ2V0Q3B1WFxuICAgICAgdGhpcy5oYW5lR3Jhdml0eU11bHQgPSBpc01heENoYXJnZVxuICAgICAgICA/IDEuNTZcbiAgICAgICAgOiBQaGFzZXIuTWF0aC5MaW5lYXIoMS40NCwgMS41NCwgcG93ZXIpO1xuICAgICAgdGhpcy5oYW5lRHJhZ011bHQgPVxuICAgICAgICBsb2Jab25lID09PSAnZnJvbnQnXG4gICAgICAgICAgPyBQaGFzZXIuTWF0aC5MaW5lYXIoMS41NSwgMS4xNSwgcG93ZXIpXG4gICAgICAgICAgOiBsb2Jab25lID09PSAnbWlkJ1xuICAgICAgICAgICAgPyBQaGFzZXIuTWF0aC5MaW5lYXIoMS4yNSwgMC44OCwgcG93ZXIpXG4gICAgICAgICAgICA6IFBoYXNlci5NYXRoLkxpbmVhcigwLjg1LCAwLjUyLCBwb3dlcik7XG4gICAgICBjb25zdCBiYXNlRmxpZ2h0ID1cbiAgICAgICAgbG9iWm9uZSA9PT0gJ2Zyb250J1xuICAgICAgICAgID8gUGhhc2VyLk1hdGguTGluZWFyKDEuNDYsIDEuMzIsIHBvd2VyKVxuICAgICAgICAgIDogaXNNYXhDaGFyZ2VcbiAgICAgICAgICAgID8gMS4zNFxuICAgICAgICAgICAgOiBQaGFzZXIuTWF0aC5MaW5lYXIoMS41MCwgMS4zNiwgcG93ZXIpO1xuICAgICAgY29uc3QgZmxpZ2h0VGltZSA9IFBoYXNlci5NYXRoLkNsYW1wKGJhc2VGbGlnaHQgLSByYWxseUJvb3N0ICogMC4wMDA2LCAxLjE4LCAxLjU0KTtcbiAgICAgIGNvbnN0IHZlbCA9IHRoaXMuc29sdmVCYWxsaXN0aWNWZWxvY2l0eShcbiAgICAgICAgdGhpcy5oYW5lWCxcbiAgICAgICAgdGhpcy5oYW5lWSxcbiAgICAgICAgdGFyZ2V0Q3B1WCxcbiAgICAgICAgZHJvcFRhcmdldFksXG4gICAgICAgIGZsaWdodFRpbWUsXG4gICAgICAgIHRoaXMuaGFuZUdyYXZpdHlNdWx0LFxuICAgICAgICB0aGlzLmhhbmVEcmFnTXVsdFxuICAgICAgKTtcbiAgICAgIC8vIEtlZXAgdnggYW5kIHZ5IHN0cmljdGx5IGNvdXBsZWQgc28gdGhlIGxvYiBsYW5kcyBhY2N1cmF0ZWx5IGluIHRoZSBjaG9zZW4gZnJvbnQvbWlkL2RlZXAgem9uZVxuICAgICAgdGhpcy5oYW5lVnggPSB2ZWwudng7XG4gICAgICB0aGlzLmhhbmVWeSA9IHZlbC52eTtcblxuICAgICAgaWYgKGlzTWF4Q2hhcmdlKSB7XG4gICAgICAgIHRoaXMuaGl0U3RvcFRpbWVyID0gMC4wNjtcbiAgICAgICAgdGhpcy5zaGFrZU1heFRpbWVyID0gMC4xODtcbiAgICAgICAgdGhpcy5zaGFrZVRpbWVyID0gMC4xODtcbiAgICAgICAgdGhpcy5zaGFrZUludGVuc2l0eSA9IDkuNTtcbiAgICAgICAgdGhpcy50cmlnZ2VySW1wYWN0UmluZyh0aGlzLmhhbmVYLCB0aGlzLmhhbmVZLCAweDdlZjZmZiwgMi4yKTtcbiAgICAgICAgdGhpcy5zcGF3bldpbmRTdHJlYWtzKHRoaXMuaGFuZVgsIHRoaXMuaGFuZVksIHRoaXMuaGFuZVZ4LCB0aGlzLmhhbmVWeSwgMHg4ZWY0ZmYsIDcpO1xuICAgICAgICB0aGlzLnNwYXduQ2FsbG91dCh0aGlzLmhhbmVYLCB0aGlzLmhhbmVZIC0gNTIsICdcdTU5MjlcdTdBN0FcdTMwRDFcdTMwRUZcdTMwRkNcdTMwRURcdTMwRDZcdUZGMDEnLCAnIzhlZjRmZicsIDMyKTtcbiAgICAgIH0gZWxzZSBpZiAoaXNDaGFyZ2VkKSB7XG4gICAgICAgIHRoaXMuaGl0U3RvcFRpbWVyID0gMC4wMzU7XG4gICAgICAgIHRoaXMuc2hha2VNYXhUaW1lciA9IDAuMTI7XG4gICAgICAgIHRoaXMuc2hha2VUaW1lciA9IDAuMTI7XG4gICAgICAgIHRoaXMuc2hha2VJbnRlbnNpdHkgPSA1LjU7XG4gICAgICAgIHRoaXMuc3Bhd25XaW5kU3RyZWFrcyh0aGlzLmhhbmVYLCB0aGlzLmhhbmVZLCB0aGlzLmhhbmVWeCwgdGhpcy5oYW5lVnksIDB4YThmMGZmLCA0KTtcbiAgICAgICAgdGhpcy5zcGF3bkNhbGxvdXQodGhpcy5oYW5lWCwgdGhpcy5oYW5lWSAtIDQ2LCAnXHU5QUQ4XHUzMEVEXHUzMEQ2XHVGRjAxJywgJyNhOGYwZmYnLCAyNyk7XG4gICAgICB9IGVsc2Uge1xuICAgICAgICB0aGlzLnNwYXduQ2FsbG91dCh0aGlzLmhhbmVYLCB0aGlzLmhhbmVZIC0gNDAsICdcdTMwNTlcdTMwNEZcdTMwNDRcdTRFMEFcdTMwNTJcdUZGMDEnLCAnI2Q2ZjdmZicsIDI0KTtcbiAgICAgIH1cbiAgICB9IGVsc2UgaWYgKGlzTWF4Q2hhcmdlKSB7XG4gICAgICAvLyBCbGF6aW5nIE1BWC1jaGFyZ2UgbGFzZXIgc21hc2g6IHVsdHJhLWhpZ2ggaW5pdGlhbCBzcGVlZCAmIGxvdywgcmF6b3Itc3RyYWlnaHQgdHJhamVjdG9yeSFcbiAgICAgIGNvbnN0IHRhcmdldENwdVggPVxuICAgICAgICB0aGlzLmNwdVggPj0gY3B1RnJvbnRUaHJlc2hvbGRcbiAgICAgICAgICA/IFBoYXNlci5NYXRoLkJldHdlZW4oQ1BVX01JTl9YICsgNjAsIENQVV9NSU5fWCArIDI2MClcbiAgICAgICAgICA6IFBoYXNlci5NYXRoLkJldHdlZW4oQ1BVX01BWF9YIC0gMjQwLCBDUFVfTUFYX1ggLSAzMCk7XG4gICAgICB0aGlzLmhhbmVHcmF2aXR5TXVsdCA9IDAuMjQ7XG4gICAgICB0aGlzLmhhbmVEcmFnTXVsdCA9IDAuMTY7XG4gICAgICBjb25zdCBmbGlnaHRUaW1lID0gUGhhc2VyLk1hdGguQ2xhbXAoMC40OSAtIHJhbGx5Qm9vc3QgKiAwLjAwMDUsIDAuMzksIDAuNTEpO1xuICAgICAgY29uc3QgdmVsID0gdGhpcy5zb2x2ZUJhbGxpc3RpY1ZlbG9jaXR5KFxuICAgICAgICB0aGlzLmhhbmVYLFxuICAgICAgICB0aGlzLmhhbmVZLFxuICAgICAgICB0YXJnZXRDcHVYLFxuICAgICAgICBHUk9VTkRfWSAtIDExMCxcbiAgICAgICAgZmxpZ2h0VGltZSxcbiAgICAgICAgdGhpcy5oYW5lR3Jhdml0eU11bHQsXG4gICAgICAgIHRoaXMuaGFuZURyYWdNdWx0XG4gICAgICApO1xuICAgICAgdGhpcy5oYW5lVnggPSBNYXRoLm1heCh2ZWwudngsIDE3NTApO1xuICAgICAgdGhpcy5oYW5lVnkgPSBQaGFzZXIuTWF0aC5DbGFtcCh2ZWwudnksIC0xMTAsIDQ1KTtcbiAgICAgIHRoaXMuaGl0U3RvcFRpbWVyID0gMC4wODU7XG4gICAgICB0aGlzLnNoYWtlTWF4VGltZXIgPSAwLjI0O1xuICAgICAgdGhpcy5zaGFrZVRpbWVyID0gMC4yNDtcbiAgICAgIHRoaXMuc2hha2VJbnRlbnNpdHkgPSAxNTtcbiAgICAgIHRoaXMudHJpZ2dlckltcGFjdFJpbmcodGhpcy5oYW5lWCwgdGhpcy5oYW5lWSwgMHhmZmQyNGQsIDIuNyk7XG4gICAgICB0aGlzLnNwYXduV2luZFN0cmVha3ModGhpcy5oYW5lWCwgdGhpcy5oYW5lWSwgdGhpcy5oYW5lVngsIHRoaXMuaGFuZVZ5LCAweGZmZTQ2YiwgOSk7XG4gICAgICB0aGlzLnNwYXduQ2FsbG91dCh0aGlzLmhhbmVYLCB0aGlzLmhhbmVZIC0gNTQsICdcdTZFM0VcdThFQUJcdTMwNkVcdTRFMDBcdTY0ODNcdUZGMDEnLCAnI2ZmZGY0ZCcsIDM2KTtcbiAgICB9IGVsc2UgaWYgKGlzUGVyZmVjdCB8fCBpc0NoYXJnZWQpIHtcbiAgICAgIC8vIEZhc3QsIHNoYXJwIGRyaXZlIHRhcmdldGluZyBvcGVuIGZyb250IG9yIGRlZXAgY291cnQgb3Bwb3NpdGUgU3VtaXJlXG4gICAgICBjb25zdCBkcml2ZVpvbmU6ICdmcm9udCcgfCAnZGVlcCcgPVxuICAgICAgICB0aGlzLmNwdVggPj0gY3B1RnJvbnRUaHJlc2hvbGRcbiAgICAgICAgICA/IE1hdGgucmFuZG9tKCkgPCAwLjcyXG4gICAgICAgICAgICA/ICdmcm9udCdcbiAgICAgICAgICAgIDogJ2RlZXAnXG4gICAgICAgICAgOiBNYXRoLnJhbmRvbSgpIDwgMC4zMlxuICAgICAgICAgICAgPyAnZnJvbnQnXG4gICAgICAgICAgICA6ICdkZWVwJztcbiAgICAgIGNvbnN0IHRhcmdldENwdVggPSB0aGlzLnBpY2tDb3VydFpvbmVYKCdjcHUnLCBkcml2ZVpvbmUpO1xuICAgICAgdGhpcy5oYW5lR3Jhdml0eU11bHQgPVxuICAgICAgICBkcml2ZVpvbmUgPT09ICdmcm9udCdcbiAgICAgICAgICA/IFBoYXNlci5NYXRoLkxpbmVhcigxLjAyLCAwLjcyLCBwb3dlcilcbiAgICAgICAgICA6IGlzQ2hhcmdlZFxuICAgICAgICAgICAgPyBQaGFzZXIuTWF0aC5MaW5lYXIoMC44NCwgMC40NCwgcG93ZXIpXG4gICAgICAgICAgICA6IDAuODg7XG4gICAgICB0aGlzLmhhbmVEcmFnTXVsdCA9XG4gICAgICAgIGRyaXZlWm9uZSA9PT0gJ2Zyb250J1xuICAgICAgICAgID8gUGhhc2VyLk1hdGguTGluZWFyKDEuNDgsIDAuOTUsIHBvd2VyKVxuICAgICAgICAgIDogaXNDaGFyZ2VkXG4gICAgICAgICAgICA/IFBoYXNlci5NYXRoLkxpbmVhcigwLjg4LCAwLjQ0LCBwb3dlcilcbiAgICAgICAgICAgIDogMC44NjtcbiAgICAgIGNvbnN0IGJhc2VGbGlnaHQgPVxuICAgICAgICBkcml2ZVpvbmUgPT09ICdmcm9udCdcbiAgICAgICAgICA/IFBoYXNlci5NYXRoLkxpbmVhcigwLjk0LCAwLjY4LCBwb3dlcilcbiAgICAgICAgICA6IGlzQ2hhcmdlZFxuICAgICAgICAgICAgPyBQaGFzZXIuTWF0aC5MaW5lYXIoMC45MiwgMC42MiwgcG93ZXIpXG4gICAgICAgICAgICA6IDAuOTA7XG4gICAgICBjb25zdCBmbGlnaHRUaW1lID0gUGhhc2VyLk1hdGguQ2xhbXAoYmFzZUZsaWdodCAtIHJhbGx5Qm9vc3QgKiAwLjAwMDgsIDAuNTQsIDAuOTYpO1xuICAgICAgY29uc3QgdmVsID0gdGhpcy5zb2x2ZUJhbGxpc3RpY1ZlbG9jaXR5KFxuICAgICAgICB0aGlzLmhhbmVYLFxuICAgICAgICB0aGlzLmhhbmVZLFxuICAgICAgICB0YXJnZXRDcHVYLFxuICAgICAgICBkcml2ZVpvbmUgPT09ICdmcm9udCcgPyBkcm9wVGFyZ2V0WSA6IGRyaXZlVGFyZ2V0WSxcbiAgICAgICAgZmxpZ2h0VGltZSxcbiAgICAgICAgdGhpcy5oYW5lR3Jhdml0eU11bHQsXG4gICAgICAgIHRoaXMuaGFuZURyYWdNdWx0XG4gICAgICApO1xuICAgICAgdGhpcy5oYW5lVnggPSB2ZWwudng7XG4gICAgICB0aGlzLmhhbmVWeSA9IHZlbC52eTtcbiAgICAgIHRoaXMuaGl0U3RvcFRpbWVyID0gMC4wNDUgKyBwb3dlciAqIDAuMDI1O1xuICAgICAgdGhpcy5zaGFrZU1heFRpbWVyID0gMC4xNjtcbiAgICAgIHRoaXMuc2hha2VUaW1lciA9IDAuMTY7XG4gICAgICB0aGlzLnNoYWtlSW50ZW5zaXR5ID0gNy41ICsgcG93ZXIgKiA1O1xuICAgICAgaWYgKGlzQ2hhcmdlZCkge1xuICAgICAgICB0aGlzLnRyaWdnZXJJbXBhY3RSaW5nKHRoaXMuaGFuZVgsIHRoaXMuaGFuZVksIDB4ZmZkOTY2LCAxLjg1ICsgcG93ZXIgKiAwLjUpO1xuICAgICAgICB0aGlzLnNwYXduV2luZFN0cmVha3ModGhpcy5oYW5lWCwgdGhpcy5oYW5lWSwgdGhpcy5oYW5lVngsIHRoaXMuaGFuZVZ5LCAweGZmZTg4NSwgNSk7XG4gICAgICB9XG4gICAgICB0aGlzLnNwYXduQ2FsbG91dChcbiAgICAgICAgdGhpcy5oYW5lWCxcbiAgICAgICAgdGhpcy5oYW5lWSAtIDQ4LFxuICAgICAgICBpc0NoYXJnZWQgPyAnXHU1RjM3XHU2MjUzXHVGRjAxJyA6ICdcdTRGMUFcdTVGQzNcdUZGMDEnLFxuICAgICAgICAnI2ZmZTQ1ZScsXG4gICAgICAgIDMwXG4gICAgICApO1xuICAgIH0gZWxzZSB7XG4gICAgICAvLyBTdGVhZHkgY3Jpc3AgcmV0dXJuIHdpdGggcmljaCBmcm9udCAvIG1pZCAvIGRlZXAgY291cnQgZGlzdHJpYnV0aW9uXG4gICAgICBjb25zdCBmcm9udENoYW5jZSA9IHRoaXMucGxheWVyWCA+IFBMQVlFUl9IT01FX1ggKyA4MCB8fCB0aGlzLmNwdVggPiBDUFVfSE9NRV9YICsgNDAgPyAwLjUyIDogMC40MDtcbiAgICAgIGNvbnN0IHJvbGwgPSBNYXRoLnJhbmRvbSgpO1xuICAgICAgY29uc3Qgem9uZTogJ2Zyb250JyB8ICdtaWQnIHwgJ2RlZXAnID1cbiAgICAgICAgcm9sbCA8IGZyb250Q2hhbmNlID8gJ2Zyb250JyA6IHJvbGwgPCBmcm9udENoYW5jZSArIDAuMzUgPyAnbWlkJyA6ICdkZWVwJztcbiAgICAgIGNvbnN0IHRhcmdldENwdVggPSB0aGlzLnBpY2tDb3VydFpvbmVYKCdjcHUnLCB6b25lKTtcbiAgICAgIHRoaXMuaGFuZUdyYXZpdHlNdWx0ID0gem9uZSA9PT0gJ2Zyb250JyA/IDEuMDggOiB6b25lID09PSAnbWlkJyA/IDEuMDIgOiAwLjk2O1xuICAgICAgdGhpcy5oYW5lRHJhZ011bHQgPSB6b25lID09PSAnZnJvbnQnID8gMS41NSA6IHpvbmUgPT09ICdtaWQnID8gMS4xNSA6IDAuODU7XG4gICAgICBjb25zdCBiYXNlRmxpZ2h0ID0gem9uZSA9PT0gJ2Zyb250JyA/IDEuMTIgOiB6b25lID09PSAnbWlkJyA/IDEuMTQgOiAxLjE2O1xuICAgICAgY29uc3QgZmxpZ2h0VGltZSA9IFBoYXNlci5NYXRoLkNsYW1wKGJhc2VGbGlnaHQgLSByYWxseUJvb3N0ICogMC4wMDA5LCAwLjg4LCAxLjIwKTtcbiAgICAgIGNvbnN0IHZlbCA9IHRoaXMuc29sdmVCYWxsaXN0aWNWZWxvY2l0eShcbiAgICAgICAgdGhpcy5oYW5lWCxcbiAgICAgICAgdGhpcy5oYW5lWSxcbiAgICAgICAgdGFyZ2V0Q3B1WCxcbiAgICAgICAgZHJvcFRhcmdldFksXG4gICAgICAgIGZsaWdodFRpbWUsXG4gICAgICAgIHRoaXMuaGFuZUdyYXZpdHlNdWx0LFxuICAgICAgICB0aGlzLmhhbmVEcmFnTXVsdFxuICAgICAgKTtcbiAgICAgIHRoaXMuaGFuZVZ4ID0gdmVsLnZ4O1xuICAgICAgdGhpcy5oYW5lVnkgPSB2ZWwudnk7XG4gICAgICB0aGlzLnNwYXduQ2FsbG91dCh0aGlzLmhhbmVYLCB0aGlzLmhhbmVZIC0gMzgsICdcdTMwQUJcdTMwRkNcdTMwRjNcdUZGMDEnLCAnI2ZmZjVkYycsIDI0KTtcbiAgICB9XG5cbiAgICB0aGlzLmhhbmVXaW5kRW1pdFRpbWVyID0gMDtcbiAgICB0aGlzLmF1ZGlvLnBsYXlIaXQocXVhbGl0eSwgcG93ZXIpO1xuICAgIHRoaXMuc3Bhd25IaXRCdXJzdCh0aGlzLmhhbmVYLCB0aGlzLmhhbmVZLCBxdWFsaXR5ID09PSAncGVyZmVjdCcsIGlzTWF4Q2hhcmdlKTtcbiAgICB0aGlzLnVwZGF0ZUh1ZFRleHRzKCk7XG4gICAgdGhpcy5wbGFuQ3B1UmV0dXJuKCk7XG5cbiAgICBpZiAobmF2aWdhdG9yLnZpYnJhdGUpIHtcbiAgICAgIG5hdmlnYXRvci52aWJyYXRlKGlzTWF4Q2hhcmdlID8gMzUgOiBxdWFsaXR5ID09PSAncGVyZmVjdCcgPyAyMCA6IDEwKTtcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIHBsYW5DcHVSZXR1cm4oKTogdm9pZCB7XG4gICAgaWYgKHRoaXMuaGFuZVZ4IDw9IDEwKSB7XG4gICAgICB0aGlzLmNwdVRhcmdldFggPSBDUFVfSE9NRV9YO1xuICAgICAgcmV0dXJuO1xuICAgIH1cblxuICAgIGNvbnN0IGNmZyA9IERJRkZJQ1VMVFlfQ09ORklHU1t0aGlzLmRpZmZpY3VsdHldO1xuICAgIGNvbnN0IGcgPSBIQU5FX0dSQVZJVFkgKiB0aGlzLmhhbmVHcmF2aXR5TXVsdDtcbiAgICBjb25zdCBkID0gSEFORV9BSVJfRFJBR19YICogdGhpcy5oYW5lRHJhZ011bHQ7XG5cbiAgICAvLyBGb3J3YXJkIGludGVncmF0aW9uIHVzaW5nIHRoZSBzaG90J3MgZXhhY3QgZ3Jhdml0eSAmIGRyYWcgbXVsdGlwbGllcnNcbiAgICBsZXQgc2ltWCA9IHRoaXMuaGFuZVg7XG4gICAgbGV0IHNpbVkgPSB0aGlzLmhhbmVZO1xuICAgIGxldCBzaW1WeCA9IHRoaXMuaGFuZVZ4O1xuICAgIGxldCBzaW1WeSA9IHRoaXMuaGFuZVZ5O1xuICAgIGNvbnN0IHN0ZXAgPSAxIC8gNjA7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCAyNDA7IGkrKykge1xuICAgICAgc2ltVnggKj0gTWF0aC5tYXgoMCwgMSAtIGQgKiBzdGVwKTtcbiAgICAgIHNpbVZ5ICs9IGcgKiBzdGVwO1xuICAgICAgc2ltWCArPSBzaW1WeCAqIHN0ZXA7XG4gICAgICBzaW1ZICs9IHNpbVZ5ICogc3RlcDtcbiAgICAgIGlmIChzaW1WeSA+IDAgJiYgc2ltWSA+PSBHUk9VTkRfWSAtIDk2KSB7XG4gICAgICAgIGJyZWFrO1xuICAgICAgfVxuICAgICAgaWYgKHNpbVggPj0gQ1BVX01BWF9YIC0gNDAgJiYgc2ltWSA+PSBHUk9VTkRfWSAtIDE4MCkge1xuICAgICAgICBicmVhaztcbiAgICAgIH1cbiAgICB9XG5cbiAgICBjb25zdCByb3VuZFNjYWxlID0gKHRoaXMucm91bmQgLSAxKSAqIDAuMDE1O1xuICAgIGNvbnN0IHBvd2VyQm9udXMgPSB0aGlzLmhhbmVJc1Bvd2VyID8gMC4xNiA6IDA7XG4gICAgY29uc3Qgc21hc2hCb251cyA9IHRoaXMuaGFuZUlzU21hc2ggPyBjZmcuc21hc2hNaXNzQm9udXMgOiAwO1xuICAgIGNvbnN0IGxvYkJvbnVzID0gdGhpcy5oYW5lSXNMb2IgPyBjZmcubG9iTWlzc0JvbnVzIDogMDtcbiAgICBjb25zdCByYWxseUZhdGlndWUgPSB0aGlzLnJhbGx5ICogMC4wMjI7XG5cbiAgICBjb25zdCBtaXNzQ2hhbmNlID0gUGhhc2VyLk1hdGguQ2xhbXAoXG4gICAgICBjZmcuYmFzZU1pc3NDaGFuY2UgKyBzbWFzaEJvbnVzICsgbG9iQm9udXMgKyBwb3dlckJvbnVzICsgcmFsbHlGYXRpZ3VlIC0gcm91bmRTY2FsZSxcbiAgICAgIDAuMDIsXG4gICAgICAwLjc4XG4gICAgKTtcblxuICAgIGNvbnN0IG1pc3NPZmZzZXQgPSB0aGlzLmRpZmZpY3VsdHkgPT09ICdoYXJkJyA/IDkyIDogMTEwO1xuICAgIHRoaXMuY3B1TWlzc0JpYXMgPVxuICAgICAgTWF0aC5yYW5kb20oKSA8IG1pc3NDaGFuY2VcbiAgICAgICAgPyBNYXRoLnJhbmRvbSgpIDwgMC41XG4gICAgICAgICAgPyAtbWlzc09mZnNldFxuICAgICAgICAgIDogbWlzc09mZnNldFxuICAgICAgICA6IFBoYXNlci5NYXRoLkJldHdlZW4oLWNmZy5haW1KaXR0ZXIsIGNmZy5haW1KaXR0ZXIpO1xuXG4gICAgY29uc3QgZXh0cmFEZWxheSA9ICh0aGlzLmhhbmVJc1Bvd2VyID8gMC4wOCA6IDApICsgKHRoaXMuaGFuZUlzTG9iID8gMC4wNSA6IDApO1xuICAgIHRoaXMuY3B1UmVhY3Rpb25EZWxheSA9XG4gICAgICBQaGFzZXIuTWF0aC5GbG9hdEJldHdlZW4oY2ZnLnJlYWN0aW9uTWluLCBjZmcucmVhY3Rpb25NYXgpICtcbiAgICAgIGV4dHJhRGVsYXkgK1xuICAgICAgTWF0aC5taW4odGhpcy5yYWxseSAqIDAuMDAzLCAwLjAzKTtcblxuICAgIHRoaXMuY3B1VGFyZ2V0WCA9IFBoYXNlci5NYXRoLkNsYW1wKHNpbVggKyA1NCArIHRoaXMuY3B1TWlzc0JpYXMsIENQVV9NSU5fWCwgQ1BVX01BWF9YKTtcbiAgfVxuXG4gIHByaXZhdGUgdXBkYXRlQ3B1QUkoZHQ6IG51bWJlcik6IHZvaWQge1xuICAgIGNvbnN0IGNmZyA9IERJRkZJQ1VMVFlfQ09ORklHU1t0aGlzLmRpZmZpY3VsdHldO1xuICAgIGlmICh0aGlzLmNwdVJlYWN0aW9uRGVsYXkgPiAwKSB7XG4gICAgICB0aGlzLmNwdVJlYWN0aW9uRGVsYXkgPSBNYXRoLm1heCgwLCB0aGlzLmNwdVJlYWN0aW9uRGVsYXkgLSBkdCk7XG4gICAgfVxuXG4gICAgY29uc3QgZGVzaXJlZFggPVxuICAgICAgdGhpcy5oYW5lQWN0aXZlICYmIHRoaXMuaGFuZUxhc3RIaXR0ZXIgPT09ICdwbGF5ZXInICYmIHRoaXMuY3B1UmVhY3Rpb25EZWxheSA8PSAwXG4gICAgICAgID8gdGhpcy5jcHVUYXJnZXRYXG4gICAgICAgIDogQ1BVX0hPTUVfWDtcblxuICAgIGNvbnN0IGNwdVNwZWVkID0gY2ZnLmNwdUJhc2VTcGVlZCArICh0aGlzLnJvdW5kIC0gMSkgKiBjZmcuY3B1Um91bmRTcGVlZFN0ZXA7XG4gICAgY29uc3QgcHJldlggPSB0aGlzLmNwdVg7XG4gICAgY29uc3QgZGlmZiA9IGRlc2lyZWRYIC0gdGhpcy5jcHVYO1xuICAgIGlmIChNYXRoLmFicyhkaWZmKSA+IDYpIHtcbiAgICAgIHRoaXMuY3B1WCArPSBNYXRoLnNpZ24oZGlmZikgKiBNYXRoLm1pbihNYXRoLmFicyhkaWZmKSwgY3B1U3BlZWQgKiBkdCk7XG4gICAgfVxuICAgIHRoaXMuY3B1WCA9IFBoYXNlci5NYXRoLkNsYW1wKHRoaXMuY3B1WCwgQ1BVX01JTl9YLCBDUFVfTUFYX1gpO1xuICAgIHRoaXMuY3B1VnggPSAodGhpcy5jcHVYIC0gcHJldlgpIC8gTWF0aC5tYXgoZHQsIDAuMDAxKTtcblxuICAgIGlmICh0aGlzLmhhbmVBY3RpdmUgJiYgdGhpcy5oYW5lTGFzdEhpdHRlciA9PT0gJ3BsYXllcicgJiYgdGhpcy5jcHVTd2luZ0Nvb2xkb3duIDw9IDApIHtcbiAgICAgIGNvbnN0IHN0cmlrZVggPSB0aGlzLmNwdVggLSA2MDtcbiAgICAgIGNvbnN0IHN0cmlrZVkgPSBHUk9VTkRfWSAtIDExNjtcbiAgICAgIGNvbnN0IGRpc3QgPSBNYXRoLmh5cG90KHRoaXMuaGFuZVggLSBzdHJpa2VYLCB0aGlzLmhhbmVZIC0gc3RyaWtlWSk7XG4gICAgICAvLyBBbGxvdyBDUFUgdG8gc3dpbmcgYXQgZmxhdCBoaWdoLXNwZWVkIGRyaXZlcyB0b28gKGhhbmVWeSBtYXkgYmUgbmVhciAwKVxuICAgICAgaWYgKGRpc3QgPCAxMDggJiYgdGhpcy5oYW5lVnkgPiAtMTYwKSB7XG4gICAgICAgIGNvbnN0IHVzZVVwcGVyID1cbiAgICAgICAgICB0aGlzLmhhbmVZID4gR1JPVU5EX1kgLSA5NiB8fFxuICAgICAgICAgICh0aGlzLmhhbmVYID4gQ1BVX0hPTUVfWCArIDEyMCAmJiBNYXRoLnJhbmRvbSgpIDwgMC4yNSk7XG4gICAgICAgIHRoaXMuY3B1U3dpbmdUeXBlID0gdXNlVXBwZXIgPyAndXBwZXInIDogJ25vcm1hbCc7XG4gICAgICAgIHRoaXMuY3B1U3dpbmdEdXJhdGlvbiA9IHVzZVVwcGVyID8gMC4zNCA6IDAuMjY7XG4gICAgICAgIHRoaXMuY3B1U3dpbmdUaW1lciA9IHRoaXMuY3B1U3dpbmdEdXJhdGlvbjtcbiAgICAgICAgdGhpcy5jcHVTd2luZ0FjdGl2ZSA9IHVzZVVwcGVyID8gMC4yMiA6IDAuMTg7XG4gICAgICAgIHRoaXMuY3B1U3dpbmdDb29sZG93biA9IHRoaXMuZGlmZmljdWx0eSA9PT0gJ2hhcmQnID8gMC4zNCA6IDAuNDtcbiAgICAgICAgdGhpcy5jcHVTd2luZ0hpdFVzZWQgPSBmYWxzZTtcbiAgICAgICAgdGhpcy5hdWRpby5wbGF5U3dpbmcodGhpcy5jcHVTd2luZ1R5cGUsIDApO1xuICAgICAgICB0aGlzLnNob3dTd2luZ0FyYygnY3B1JywgdGhpcy5jcHVTd2luZ1R5cGUsIDApO1xuICAgICAgfVxuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgdXBkYXRlQ3B1U3dpbmcoZHQ6IG51bWJlcik6IHZvaWQge1xuICAgIGNvbnN0IGNmZyA9IERJRkZJQ1VMVFlfQ09ORklHU1t0aGlzLmRpZmZpY3VsdHldO1xuICAgIGlmICh0aGlzLmNwdVN3aW5nVGltZXIgPiAwKSB7XG4gICAgICB0aGlzLmNwdVN3aW5nVGltZXIgPSBNYXRoLm1heCgwLCB0aGlzLmNwdVN3aW5nVGltZXIgLSBkdCk7XG4gICAgfVxuICAgIGlmICh0aGlzLmNwdVN3aW5nQWN0aXZlID4gMCkge1xuICAgICAgdGhpcy5jcHVTd2luZ0FjdGl2ZSA9IE1hdGgubWF4KDAsIHRoaXMuY3B1U3dpbmdBY3RpdmUgLSBkdCk7XG4gICAgICBpZiAoIXRoaXMuY3B1U3dpbmdIaXRVc2VkICYmIHRoaXMuaGFuZUFjdGl2ZSAmJiB0aGlzLmhhbmVMYXN0SGl0dGVyID09PSAncGxheWVyJykge1xuICAgICAgICBjb25zdCBpc1VwcGVyID0gdGhpcy5jcHVTd2luZ1R5cGUgPT09ICd1cHBlcic7XG4gICAgICAgIGNvbnN0IHN0cmlrZVggPSB0aGlzLmNwdVggLSAoaXNVcHBlciA/IDU0IDogNjApO1xuICAgICAgICBjb25zdCBzdHJpa2VZID0gR1JPVU5EX1kgLSAoaXNVcHBlciA/IDg4IDogMTE2KTtcbiAgICAgICAgY29uc3QgZGlzdCA9IE1hdGguaHlwb3QodGhpcy5oYW5lWCAtIHN0cmlrZVgsIHRoaXMuaGFuZVkgLSBzdHJpa2VZKTtcbiAgICAgICAgaWYgKGRpc3QgPCAoaXNVcHBlciA/IDEyNCA6IDExNCkpIHtcbiAgICAgICAgICB0aGlzLmNwdVN3aW5nSGl0VXNlZCA9IHRydWU7XG4gICAgICAgICAgY29uc3QgaXNQZXJmZWN0ID0gIWlzVXBwZXIgJiYgZGlzdCA8IDU0ICYmIE1hdGgucmFuZG9tKCkgPCBjZmcuc21hc2hSYXRlO1xuICAgICAgICAgIHRoaXMucmFsbHkgKz0gMTtcbiAgICAgICAgICB0aGlzLmhhbmVMYXN0SGl0dGVyID0gJ2NwdSc7XG4gICAgICAgICAgdGhpcy5oYW5lSXNTbWFzaCA9IGlzUGVyZmVjdDtcbiAgICAgICAgICB0aGlzLmhhbmVJc1Bvd2VyID0gZmFsc2U7XG4gICAgICAgICAgdGhpcy5oYW5lSXNMb2IgPSBpc1VwcGVyO1xuXG4gICAgICAgICAgY29uc3QgcGxheWVyTWlkWCA9IFBMQVlFUl9IT01FX1ggKyAyMDtcbiAgICAgICAgICBsZXQgem9uZTogJ2Zyb250JyB8ICdtaWQnIHwgJ2RlZXAnO1xuICAgICAgICAgIGlmICh0aGlzLmRpZmZpY3VsdHkgPT09ICdoYXJkJyAmJiBpc1BlcmZlY3QpIHtcbiAgICAgICAgICAgIHpvbmUgPSB0aGlzLnBsYXllclggPCBwbGF5ZXJNaWRYID8gJ2Zyb250JyA6ICdkZWVwJztcbiAgICAgICAgICB9IGVsc2UgaWYgKHRoaXMuZGlmZmljdWx0eSA9PT0gJ2Vhc3knKSB7XG4gICAgICAgICAgICBjb25zdCByb2xsID0gTWF0aC5yYW5kb20oKTtcbiAgICAgICAgICAgIHpvbmUgPSByb2xsIDwgMC4zOCA/ICdmcm9udCcgOiByb2xsIDwgMC43OCA/ICdtaWQnIDogJ2RlZXAnO1xuICAgICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICAvLyBCaWFzIHRvd2FyZCBmcm9udCBkcm9wcyB3aGVuIHRoZSBwbGF5ZXIgY2FtcHMgZGVlcCwgY3JlYXRpbmcgZ2VudWluZSBmcm9udC1iYWNrIGNvdXJ0IHBsYXlcbiAgICAgICAgICAgIGNvbnN0IGZyb250V2VpZ2h0ID0gdGhpcy5wbGF5ZXJYIDwgUExBWUVSX0hPTUVfWCAtIDQwID8gMC41MiA6IDAuMzg7XG4gICAgICAgICAgICBjb25zdCByb2xsID0gTWF0aC5yYW5kb20oKTtcbiAgICAgICAgICAgIHpvbmUgPSByb2xsIDwgZnJvbnRXZWlnaHQgPyAnZnJvbnQnIDogcm9sbCA8IGZyb250V2VpZ2h0ICsgMC4zMiA/ICdtaWQnIDogJ2RlZXAnO1xuICAgICAgICAgIH1cblxuICAgICAgICAgIGNvbnN0IHRhcmdldFBsYXllclggPSB0aGlzLnBpY2tDb3VydFpvbmVYKCdwbGF5ZXInLCB6b25lKTtcbiAgICAgICAgICBjb25zdCBkcm9wVGFyZ2V0WSA9IEdST1VORF9ZIC0gNTY7XG4gICAgICAgICAgY29uc3QgZHJpdmVUYXJnZXRZID0gR1JPVU5EX1kgLSA3NDtcblxuICAgICAgICAgIGlmIChpc1VwcGVyKSB7XG4gICAgICAgICAgICAvLyBIaWdoIGFyYyB0aGF0IHNsb3dzIGhvcml6b250YWxseSBhbmQgZHJvcHMgY2xlYW5seSBpbnRvIGZyb250LCBtaWQsIG9yIGRlZXAgcGxheWVyIGNvdXJ0XG4gICAgICAgICAgICB0aGlzLmhhbmVHcmF2aXR5TXVsdCA9IHpvbmUgPT09ICdmcm9udCcgPyAxLjUwIDogMS40NDtcbiAgICAgICAgICAgIHRoaXMuaGFuZURyYWdNdWx0ID0gem9uZSA9PT0gJ2Zyb250JyA/IDEuNTUgOiB6b25lID09PSAnbWlkJyA/IDEuMjIgOiAwLjg4O1xuICAgICAgICAgICAgY29uc3QgcmFsbHlCb29zdCA9IE1hdGgubWluKHRoaXMucmFsbHkgKiA4LCA5MCk7XG4gICAgICAgICAgICBjb25zdCBmbGlnaHRUaW1lID0gUGhhc2VyLk1hdGguQ2xhbXAoXG4gICAgICAgICAgICAgICh6b25lID09PSAnZnJvbnQnID8gMS40MiA6IDEuNDYpICogY2ZnLnJldHVybkZsaWdodE11bHQgLSByYWxseUJvb3N0ICogMC4wMDA3LFxuICAgICAgICAgICAgICAxLjE4LFxuICAgICAgICAgICAgICAxLjYwXG4gICAgICAgICAgICApO1xuICAgICAgICAgICAgY29uc3QgdmVsID0gdGhpcy5zb2x2ZUJhbGxpc3RpY1ZlbG9jaXR5KFxuICAgICAgICAgICAgICB0aGlzLmhhbmVYLFxuICAgICAgICAgICAgICB0aGlzLmhhbmVZLFxuICAgICAgICAgICAgICB0YXJnZXRQbGF5ZXJYLFxuICAgICAgICAgICAgICBkcm9wVGFyZ2V0WSxcbiAgICAgICAgICAgICAgZmxpZ2h0VGltZSxcbiAgICAgICAgICAgICAgdGhpcy5oYW5lR3Jhdml0eU11bHQsXG4gICAgICAgICAgICAgIHRoaXMuaGFuZURyYWdNdWx0XG4gICAgICAgICAgICApO1xuICAgICAgICAgICAgdGhpcy5oYW5lVnggPSB2ZWwudng7XG4gICAgICAgICAgICB0aGlzLmhhbmVWeSA9IHZlbC52eTtcblxuICAgICAgICAgICAgdGhpcy5hdWRpby5wbGF5SGl0KCdnb29kJyk7XG4gICAgICAgICAgICB0aGlzLnNwYXduSGl0QnVyc3QodGhpcy5oYW5lWCwgdGhpcy5oYW5lWSwgZmFsc2UsIGZhbHNlKTtcbiAgICAgICAgICAgIHRoaXMuc3Bhd25DYWxsb3V0KHRoaXMuaGFuZVgsIHRoaXMuaGFuZVkgLSA0MCwgJ1x1MzA1OVx1MzA0Rlx1MzA0NFx1NEUwQVx1MzA1Mlx1RkYwMScsICcjYzhlOGZmJywgMjMpO1xuICAgICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICB0aGlzLmhhbmVHcmF2aXR5TXVsdCA9IGlzUGVyZmVjdFxuICAgICAgICAgICAgICA/IHpvbmUgPT09ICdmcm9udCdcbiAgICAgICAgICAgICAgICA/IDAuOTZcbiAgICAgICAgICAgICAgICA6IDAuNzhcbiAgICAgICAgICAgICAgOiB6b25lID09PSAnZnJvbnQnXG4gICAgICAgICAgICAgICAgPyAxLjA4XG4gICAgICAgICAgICAgICAgOiB6b25lID09PSAnbWlkJ1xuICAgICAgICAgICAgICAgICAgPyAxLjAyXG4gICAgICAgICAgICAgICAgICA6IDAuOTY7XG4gICAgICAgICAgICB0aGlzLmhhbmVEcmFnTXVsdCA9IGlzUGVyZmVjdFxuICAgICAgICAgICAgICA/IHpvbmUgPT09ICdmcm9udCdcbiAgICAgICAgICAgICAgICA/IDEuMzhcbiAgICAgICAgICAgICAgICA6IDAuNzhcbiAgICAgICAgICAgICAgOiB6b25lID09PSAnZnJvbnQnXG4gICAgICAgICAgICAgICAgPyAxLjU4XG4gICAgICAgICAgICAgICAgOiB6b25lID09PSAnbWlkJ1xuICAgICAgICAgICAgICAgICAgPyAxLjE2XG4gICAgICAgICAgICAgICAgICA6IDAuODU7XG4gICAgICAgICAgICBjb25zdCByYWxseUJvb3N0ID0gTWF0aC5taW4odGhpcy5yYWxseSAqIDEwLCAxMTApO1xuICAgICAgICAgICAgY29uc3QgYmFzZUZsaWdodCA9XG4gICAgICAgICAgICAgIChpc1BlcmZlY3RcbiAgICAgICAgICAgICAgICA/IHpvbmUgPT09ICdmcm9udCdcbiAgICAgICAgICAgICAgICAgID8gMC45NFxuICAgICAgICAgICAgICAgICAgOiAwLjkwXG4gICAgICAgICAgICAgICAgOiB6b25lID09PSAnZnJvbnQnXG4gICAgICAgICAgICAgICAgICA/IDEuMTRcbiAgICAgICAgICAgICAgICAgIDogMS4xOCkgKiBjZmcucmV0dXJuRmxpZ2h0TXVsdDtcbiAgICAgICAgICAgIGNvbnN0IGZsaWdodFRpbWUgPSBQaGFzZXIuTWF0aC5DbGFtcChiYXNlRmxpZ2h0IC0gcmFsbHlCb29zdCAqIDAuMDAwOSwgMC43NiwgMS4zOCk7XG4gICAgICAgICAgICBjb25zdCB2ZWwgPSB0aGlzLnNvbHZlQmFsbGlzdGljVmVsb2NpdHkoXG4gICAgICAgICAgICAgIHRoaXMuaGFuZVgsXG4gICAgICAgICAgICAgIHRoaXMuaGFuZVksXG4gICAgICAgICAgICAgIHRhcmdldFBsYXllclgsXG4gICAgICAgICAgICAgIGlzUGVyZmVjdCAmJiB6b25lICE9PSAnZnJvbnQnID8gZHJpdmVUYXJnZXRZIDogZHJvcFRhcmdldFksXG4gICAgICAgICAgICAgIGZsaWdodFRpbWUsXG4gICAgICAgICAgICAgIHRoaXMuaGFuZUdyYXZpdHlNdWx0LFxuICAgICAgICAgICAgICB0aGlzLmhhbmVEcmFnTXVsdFxuICAgICAgICAgICAgKTtcbiAgICAgICAgICAgIHRoaXMuaGFuZVZ4ID0gdmVsLnZ4O1xuICAgICAgICAgICAgdGhpcy5oYW5lVnkgPSB2ZWwudnk7XG5cbiAgICAgICAgICAgIHRoaXMuYXVkaW8ucGxheUhpdChpc1BlcmZlY3QgPyAncGVyZmVjdCcgOiAnZ29vZCcpO1xuICAgICAgICAgICAgdGhpcy5zcGF3bkhpdEJ1cnN0KHRoaXMuaGFuZVgsIHRoaXMuaGFuZVksIGlzUGVyZmVjdCwgZmFsc2UpO1xuICAgICAgICAgICAgdGhpcy5zcGF3bkNhbGxvdXQoXG4gICAgICAgICAgICAgIHRoaXMuaGFuZVgsXG4gICAgICAgICAgICAgIHRoaXMuaGFuZVkgLSA0MCxcbiAgICAgICAgICAgICAgaXNQZXJmZWN0ID8gJ1x1OTJFRFx1MzA0NFx1RkYwMScgOiAnXHUzMEREXHUzMEYzXHVGRjAxJyxcbiAgICAgICAgICAgICAgaXNQZXJmZWN0ID8gJyNkNGI4ZmYnIDogJyNmZmY1ZGMnLFxuICAgICAgICAgICAgICBpc1BlcmZlY3QgPyAyNiA6IDIyXG4gICAgICAgICAgICApO1xuICAgICAgICAgIH1cbiAgICAgICAgICB0aGlzLnVwZGF0ZUh1ZFRleHRzKCk7XG4gICAgICAgIH1cbiAgICAgIH1cbiAgICB9XG4gICAgaWYgKHRoaXMuY3B1U3dpbmdDb29sZG93biA+IDApIHtcbiAgICAgIHRoaXMuY3B1U3dpbmdDb29sZG93biA9IE1hdGgubWF4KDAsIHRoaXMuY3B1U3dpbmdDb29sZG93biAtIGR0KTtcbiAgICB9XG4gICAgaWYgKHRoaXMuY3B1RmxpbmNoVGltZXIgPiAwKSB7XG4gICAgICB0aGlzLmNwdUZsaW5jaFRpbWVyID0gTWF0aC5tYXgoMCwgdGhpcy5jcHVGbGluY2hUaW1lciAtIGR0KTtcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIHVwZGF0ZUhhbmUoZHQ6IG51bWJlcik6IHZvaWQge1xuICAgIGlmICghdGhpcy5oYW5lQWN0aXZlKSByZXR1cm47XG5cbiAgICBjb25zdCBkcmFnID0gSEFORV9BSVJfRFJBR19YICogdGhpcy5oYW5lRHJhZ011bHQ7XG4gICAgY29uc3QgZ3Jhdml0eSA9IEhBTkVfR1JBVklUWSAqIHRoaXMuaGFuZUdyYXZpdHlNdWx0O1xuICAgIHRoaXMuaGFuZVZ4ICo9IE1hdGgubWF4KDAsIDEgLSBkcmFnICogZHQpO1xuICAgIHRoaXMuaGFuZVZ5ICs9IGdyYXZpdHkgKiBkdDtcbiAgICB0aGlzLmhhbmVYICs9IHRoaXMuaGFuZVZ4ICogZHQ7XG4gICAgdGhpcy5oYW5lWSArPSB0aGlzLmhhbmVWeSAqIGR0O1xuXG4gICAgaWYgKHRoaXMuaGFuZVggPCA3NSkge1xuICAgICAgdGhpcy5oYW5lWCA9IDc1O1xuICAgICAgdGhpcy5oYW5lVnggPSBNYXRoLmFicyh0aGlzLmhhbmVWeCkgKiAwLjQ4O1xuICAgIH0gZWxzZSBpZiAodGhpcy5oYW5lWCA+IFdPUkxEX1cgLSA3NSkge1xuICAgICAgdGhpcy5oYW5lWCA9IFdPUkxEX1cgLSA3NTtcbiAgICAgIHRoaXMuaGFuZVZ4ID0gLU1hdGguYWJzKHRoaXMuaGFuZVZ4KSAqIDAuNDg7XG4gICAgfVxuXG4gICAgY29uc3QgYW5nbGUgPSBNYXRoLmF0YW4yKHRoaXMuaGFuZVZ5LCB0aGlzLmhhbmVWeCkgLSBNYXRoLlBJIC8gMjtcbiAgICB0aGlzLmhhbmVTcHJpdGUuc2V0UG9zaXRpb24odGhpcy5oYW5lWCwgdGhpcy5oYW5lWSk7XG4gICAgdGhpcy5oYW5lU3ByaXRlLnNldFJvdGF0aW9uKGFuZ2xlKTtcblxuICAgIC8vIFN1YnRsZSBzcGVlZCBzdHJldGNoIG9uIGJsYXppbmcgcG93ZXIgZHJpdmVzXG4gICAgY29uc3Qgc3BlZWQgPSBNYXRoLmh5cG90KHRoaXMuaGFuZVZ4LCB0aGlzLmhhbmVWeSk7XG4gICAgaWYgKHRoaXMuaGFuZUlzUG93ZXIgJiYgIXRoaXMuaGFuZUlzTG9iICYmIHNwZWVkID4gMTEwMCkge1xuICAgICAgdGhpcy5oYW5lU3ByaXRlLnNldFNjYWxlKDAuMjEsIDAuMjkpO1xuICAgIH0gZWxzZSB7XG4gICAgICB0aGlzLmhhbmVTcHJpdGUuc2V0U2NhbGUoMC4yNCwgMC4yNCk7XG4gICAgfVxuXG4gICAgY29uc3QgaGVpZ2h0UmF0aW8gPSBQaGFzZXIuTWF0aC5DbGFtcCgoR1JPVU5EX1kgLSB0aGlzLmhhbmVZKSAvIDQ4MCwgMCwgMSk7XG4gICAgdGhpcy5oYW5lU2hhZG93LnNldFBvc2l0aW9uKHRoaXMuaGFuZVgsIEdST1VORF9ZICsgNCk7XG4gICAgdGhpcy5oYW5lU2hhZG93LnNldFNjYWxlKDEgLSBoZWlnaHRSYXRpbyAqIDAuNTIpO1xuICAgIHRoaXMuaGFuZVNoYWRvdy5zZXRBbHBoYSgwLjQyIC0gaGVpZ2h0UmF0aW8gKiAwLjI0KTtcblxuICAgIC8vIEVtaXQgcGVyaW9kaWMgd2luZC1jdXQgc3RyZWFrcyB3aGlsZSBhIGJsYXppbmcgY2hhcmdlZCBzaG90IHNsaWNlcyB0aHJvdWdoIHRoZSBhaXJcbiAgICBpZiAodGhpcy5oYW5lSXNQb3dlciB8fCAodGhpcy5oYW5lSXNTbWFzaCAmJiBzcGVlZCA+IDEwMDApKSB7XG4gICAgICB0aGlzLmhhbmVXaW5kRW1pdFRpbWVyIC09IGR0O1xuICAgICAgaWYgKHRoaXMuaGFuZVdpbmRFbWl0VGltZXIgPD0gMCkge1xuICAgICAgICB0aGlzLmhhbmVXaW5kRW1pdFRpbWVyID0gdGhpcy5oYW5lSXNQb3dlciA/IDAuMDMyIDogMC4wNjtcbiAgICAgICAgdGhpcy5zcGF3bldpbmRTdHJlYWtzKFxuICAgICAgICAgIHRoaXMuaGFuZVgsXG4gICAgICAgICAgdGhpcy5oYW5lWSxcbiAgICAgICAgICB0aGlzLmhhbmVWeCxcbiAgICAgICAgICB0aGlzLmhhbmVWeSxcbiAgICAgICAgICB0aGlzLmhhbmVJc0xvYiA/IDB4OGVmNGZmIDogMHhmZmU0NmIsXG4gICAgICAgICAgMVxuICAgICAgICApO1xuICAgICAgfVxuICAgIH1cblxuICAgIC8vIFB1cmUgR1BVIHNwcml0ZSB0cmFpbCArIHNodXR0bGVjb2NrIGFmdGVyaW1hZ2VzICh6ZXJvIHBlci1mcmFtZSBHcmFwaGljcyB0ZXNzZWxsYXRpb24pXG4gICAgY29uc3QgbWF4VHJhaWwgPSB0aGlzLmhhbmVJc1Bvd2VyID8gVFJBSUxfUE9PTF9TSVpFIDogdGhpcy5oYW5lSXNTbWFzaCA/IDE0IDogODtcbiAgICB0aGlzLmhhbmVUcmFpbFBvaW50cy5wdXNoKHsgeDogdGhpcy5oYW5lWCwgeTogdGhpcy5oYW5lWSwgcm90OiBhbmdsZSB9KTtcbiAgICB3aGlsZSAodGhpcy5oYW5lVHJhaWxQb2ludHMubGVuZ3RoID4gbWF4VHJhaWwpIHtcbiAgICAgIHRoaXMuaGFuZVRyYWlsUG9pbnRzLnNoaWZ0KCk7XG4gICAgfVxuXG4gICAgY29uc3QgdHJhaWxUaW50ID0gdGhpcy5oYW5lSXNQb3dlclxuICAgICAgPyB0aGlzLmhhbmVJc0xvYlxuICAgICAgICA/IDB4NmNlZWZmXG4gICAgICAgIDogMHhmZmE4MjRcbiAgICAgIDogdGhpcy5oYW5lSXNMb2JcbiAgICAgICAgPyAweDdjZThmZlxuICAgICAgICA6IHRoaXMuaGFuZUlzU21hc2hcbiAgICAgICAgICA/IDB4ZmZlMjZhXG4gICAgICAgICAgOiAweGZmZjVlMDtcbiAgICBjb25zdCBsZW4gPSB0aGlzLmhhbmVUcmFpbFBvaW50cy5sZW5ndGg7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCBUUkFJTF9QT09MX1NJWkU7IGkrKykge1xuICAgICAgY29uc3QgZG90ID0gdGhpcy5oYW5lVHJhaWxTcHJpdGVzW2ldO1xuICAgICAgaWYgKGkgPCBsZW4gLSAxKSB7XG4gICAgICAgIGNvbnN0IHB0ID0gdGhpcy5oYW5lVHJhaWxQb2ludHNbaV07XG4gICAgICAgIGNvbnN0IHQgPSAoaSArIDEpIC8gbGVuO1xuICAgICAgICBkb3Quc2V0VmlzaWJsZSh0cnVlKTtcbiAgICAgICAgZG90LnNldFBvc2l0aW9uKHB0LngsIHB0LnkpO1xuICAgICAgICBkb3Quc2V0VGludCh0cmFpbFRpbnQpO1xuICAgICAgICBkb3Quc2V0U2NhbGUoKHRoaXMuaGFuZUlzUG93ZXIgPyAwLjg4IDogdGhpcy5oYW5lSXNTbWFzaCA/IDAuNTggOiAwLjM2KSAqIHQpO1xuICAgICAgICBkb3Quc2V0QWxwaGEodCAqICh0aGlzLmhhbmVJc1Bvd2VyID8gMC44NiA6IHRoaXMuaGFuZUlzU21hc2ggPyAwLjYyIDogMC4zNikpO1xuICAgICAgfSBlbHNlIHtcbiAgICAgICAgZG90LnNldFZpc2libGUoZmFsc2UpO1xuICAgICAgfVxuICAgIH1cblxuICAgIC8vIFNodXR0bGVjb2NrIGFmdGVyaW1hZ2UgZ2hvc3RzIG9uIGNoYXJnZWQgJiBzbWFzaCBzaG90c1xuICAgIGNvbnN0IHNob3dHaG9zdHMgPSAodGhpcy5oYW5lSXNQb3dlciB8fCB0aGlzLmhhbmVJc1NtYXNoKSAmJiBsZW4gPj0gNDtcbiAgICBmb3IgKGxldCBnID0gMDsgZyA8IEdIT1NUX1BPT0xfU0laRTsgZysrKSB7XG4gICAgICBjb25zdCBnaG9zdCA9IHRoaXMuaGFuZUdob3N0U3ByaXRlc1tnXTtcbiAgICAgIGlmIChzaG93R2hvc3RzKSB7XG4gICAgICAgIGNvbnN0IGlkeCA9IGxlbiAtIDEgLSAoZyArIDEpICogKHRoaXMuaGFuZUlzUG93ZXIgPyAyIDogMyk7XG4gICAgICAgIGlmIChpZHggPj0gMCkge1xuICAgICAgICAgIGNvbnN0IHB0ID0gdGhpcy5oYW5lVHJhaWxQb2ludHNbaWR4XTtcbiAgICAgICAgICBjb25zdCBmYWRlID0gMSAtIChnICsgMSkgLyAoR0hPU1RfUE9PTF9TSVpFICsgMSk7XG4gICAgICAgICAgZ2hvc3Quc2V0VmlzaWJsZSh0cnVlKTtcbiAgICAgICAgICBnaG9zdC5zZXRQb3NpdGlvbihwdC54LCBwdC55KTtcbiAgICAgICAgICBnaG9zdC5zZXRSb3RhdGlvbihwdC5yb3QpO1xuICAgICAgICAgIGdob3N0LnNldFNjYWxlKDAuMjQgKiAoMC45MiAtIGcgKiAwLjA2KSk7XG4gICAgICAgICAgZ2hvc3Quc2V0VGludCh0aGlzLmhhbmVJc0xvYiA/IDB4N2NlZWZmIDogMHhmZmNjNDQpO1xuICAgICAgICAgIGdob3N0LnNldEFscGhhKGZhZGUgKiAodGhpcy5oYW5lSXNQb3dlciA/IDAuNjIgOiAwLjM2KSk7XG4gICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgZ2hvc3Quc2V0VmlzaWJsZShmYWxzZSk7XG4gICAgICAgIH1cbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIGdob3N0LnNldFZpc2libGUoZmFsc2UpO1xuICAgICAgfVxuICAgIH1cblxuICAgIC8vIFByZS1iYWtlZCBHUFUgdGltaW5nIHJpbmcgc3ByaXRlXG4gICAgaWYgKHRoaXMuaGFuZUxhc3RIaXR0ZXIgPT09ICdjcHUnICYmIHRoaXMuaGFuZVggPCBDRU5URVJfWCArIDgwKSB7XG4gICAgICBjb25zdCBkaXN0ID0gTWF0aC5oeXBvdCh0aGlzLmhhbmVYIC0gKHRoaXMucGxheWVyWCArIDYwKSwgdGhpcy5oYW5lWSAtIChHUk9VTkRfWSAtIDExNikpO1xuICAgICAgaWYgKGRpc3QgPCAxNTUpIHtcbiAgICAgICAgY29uc3QgaW5Td2VldCA9IGRpc3QgPCA2MCAmJiB0aGlzLmhhbmVZIDwgR1JPVU5EX1kgLSA1NjtcbiAgICAgICAgdGhpcy50aW1pbmdSaW5nU3ByaXRlLnNldFZpc2libGUodHJ1ZSk7XG4gICAgICAgIHRoaXMudGltaW5nUmluZ1Nwcml0ZS5zZXRQb3NpdGlvbih0aGlzLmhhbmVYLCB0aGlzLmhhbmVZKTtcbiAgICAgICAgdGhpcy50aW1pbmdSaW5nU3ByaXRlLnNldFNjYWxlKGluU3dlZXQgPyAwLjY0IDogMC41Mik7XG4gICAgICAgIHRoaXMudGltaW5nUmluZ1Nwcml0ZS5zZXRUaW50KGluU3dlZXQgPyAweGZmZTE0ZCA6IDB4ZmZmZmZmKTtcbiAgICAgICAgdGhpcy50aW1pbmdSaW5nU3ByaXRlLnNldEFscGhhKGluU3dlZXQgPyAwLjkyIDogMC41NSk7XG4gICAgICB9IGVsc2Uge1xuICAgICAgICB0aGlzLnRpbWluZ1JpbmdTcHJpdGUuc2V0VmlzaWJsZShmYWxzZSk7XG4gICAgICB9XG4gICAgfSBlbHNlIHtcbiAgICAgIHRoaXMudGltaW5nUmluZ1Nwcml0ZS5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICB9XG5cbiAgICAvLyBHcm91bmQgaW1wYWN0IC0+IHBvaW50IHNjb3JlZFxuICAgIGlmICh0aGlzLmhhbmVZID49IEdST1VORF9ZIC0gMTIpIHtcbiAgICAgIHRoaXMuaGFuZVkgPSBHUk9VTkRfWSAtIDEyO1xuICAgICAgdGhpcy5oYW5lU3ByaXRlLnNldFBvc2l0aW9uKHRoaXMuaGFuZVgsIHRoaXMuaGFuZVkpO1xuICAgICAgY29uc3QgbG9zZXI6IFNpZGUgPSB0aGlzLmhhbmVYIDwgQ0VOVEVSX1ggPyAncGxheWVyJyA6ICdjcHUnO1xuICAgICAgdGhpcy5maW5pc2hSb3VuZChsb3Nlcik7XG4gICAgfVxuICB9XG5cbiAgcHJpdmF0ZSBzeW5jQ2hhcmFjdGVyU3ByaXRlcygpOiB2b2lkIHtcbiAgICBsZXQgcHkgPSBHUk9VTkRfWTtcbiAgICBsZXQgc3ggPSAwLjY2O1xuICAgIGxldCBzeSA9IDAuNjY7XG4gICAgbGV0IHJvdCA9IDA7XG5cbiAgICBpZiAodGhpcy5wbGF5ZXJGbGluY2hUaW1lciA+IDApIHtcbiAgICAgIHRoaXMuc2V0Q2hhcmFjdGVyUG9zZSh0aGlzLnBsYXllclNwcml0ZSwgJ3BsYXllcl9ha2FuZScsIDMpO1xuICAgICAgdGhpcy5wbGF5ZXJTcHJpdGUuY2xlYXJUaW50KCk7XG4gICAgfSBlbHNlIGlmICh0aGlzLnBsYXllclN3aW5nVGltZXIgPiAwKSB7XG4gICAgICB0aGlzLnBsYXllclNwcml0ZS5jbGVhclRpbnQoKTtcbiAgICAgIGNvbnN0IHQgPSAxIC0gdGhpcy5wbGF5ZXJTd2luZ1RpbWVyIC8gTWF0aC5tYXgodGhpcy5wbGF5ZXJTd2luZ0R1cmF0aW9uLCAwLjAxKTtcbiAgICAgIGlmICh0aGlzLnBsYXllclN3aW5nVHlwZSA9PT0gJ3VwcGVyJykge1xuICAgICAgICAvLyBEZWRpY2F0ZWQgMi1zdGFnZSB1bmRlcmhhbmQgc2Nvb3AtdXAgbW90aW9uOlxuICAgICAgICAvLyBQaGFzZSAxICh0IDwgMC4yNCk6IGxvdyBjcm91Y2ggcHJlcGFyYXRvcnkgcG9zZSB3aXRoIHBhZGRsZSBkcm9wcGVkIGxvdyBiZWhpbmRcbiAgICAgICAgLy8gUGhhc2UgMiAodCA+PSAwLjI0KTogc3dlZXBpbmcgdXB3YXJkIGZvbGxvdy10aHJvdWdoIHdpdGggYXJtL2hhZ29pdGEgcmFpc2VkIGhpZ2ggJiBzbGVldmUgYmlsbG93aW5nXG4gICAgICAgIGlmICh0IDwgMC4yNCkge1xuICAgICAgICAgIGNvbnN0IHAgPSB0IC8gMC4yNDtcbiAgICAgICAgICB0aGlzLnNldENoYXJhY3RlclBvc2UodGhpcy5wbGF5ZXJTcHJpdGUsICdwbGF5ZXJfYWthbmVfc2Nvb3AnLCAwKTtcbiAgICAgICAgICBweSA9IEdST1VORF9ZICsgKDEgLSBwKSAqIDU7XG4gICAgICAgICAgcm90ID0gMC4wNSAqICgxIC0gcCk7XG4gICAgICAgICAgc3ggPSAwLjY2ICsgKDEgLSBwKSAqIDAuMDI7XG4gICAgICAgICAgc3kgPSAwLjY2IC0gKDEgLSBwKSAqIDAuMDM7XG4gICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgY29uc3QgZiA9ICh0IC0gMC4yNCkgLyAwLjc2O1xuICAgICAgICAgIHRoaXMuc2V0Q2hhcmFjdGVyUG9zZSh0aGlzLnBsYXllclNwcml0ZSwgJ3BsYXllcl9ha2FuZV9zY29vcCcsIDEpO1xuICAgICAgICAgIGNvbnN0IGxpZnQgPSBNYXRoLnNpbihNYXRoLm1pbigxLCBmICogMS4xNSkgKiBNYXRoLlBJKTtcbiAgICAgICAgICBweSA9IEdST1VORF9ZIC0gbGlmdCAqICgxMiArIHRoaXMucGxheWVyU3dpbmdQb3dlciAqIDgpO1xuICAgICAgICAgIHJvdCA9IFBoYXNlci5NYXRoLkxpbmVhcigwLjA2LCAtMC4wNywgTWF0aC5taW4oMSwgZiAqIDEuNSkpICogKDEgLSBmICogMC40NSk7XG4gICAgICAgICAgc3ggPSAwLjY2IC0gbGlmdCAqIDAuMDI7XG4gICAgICAgICAgc3kgPSAwLjY2ICsgbGlmdCAqICgwLjA0NSArIHRoaXMucGxheWVyU3dpbmdQb3dlciAqIDAuMDI1KTtcbiAgICAgICAgfVxuICAgICAgfSBlbHNlIHtcbiAgICAgICAgLy8gQ3Jpc3AgaG9yaXpvbnRhbCBmb3J3YXJkIHN3aW5nIHdpdGggcG93ZXIgbGVhblxuICAgICAgICB0aGlzLnNldENoYXJhY3RlclBvc2UodGhpcy5wbGF5ZXJTcHJpdGUsICdwbGF5ZXJfYWthbmUnLCAyKTtcbiAgICAgICAgY29uc3QgcHVuY2ggPSBNYXRoLnNpbih0ICogTWF0aC5QSSk7XG4gICAgICAgIHJvdCA9IHB1bmNoICogKDAuMDcgKyB0aGlzLnBsYXllclN3aW5nUG93ZXIgKiAwLjA4KTtcbiAgICAgICAgc3ggPSAwLjY2ICsgcHVuY2ggKiAwLjA0O1xuICAgICAgICBzeSA9IDAuNjYgLSBwdW5jaCAqIDAuMDI7XG4gICAgICB9XG4gICAgfSBlbHNlIGlmICh0aGlzLmlzQ2hhcmdpbmcgJiYgdGhpcy5jaGFyZ2VUaW1lID49IDAuMDYpIHtcbiAgICAgIC8vIENvaWxlZCB3aW5kLXVwIHN0YW5jZSB3aGlsZSBjaGFyZ2luZ1xuICAgICAgY29uc3QgcmF0aW8gPSB0aGlzLmNoYXJnZVRpbWUgLyBNQVhfQ0hBUkdFX1RJTUU7XG4gICAgICBjb25zdCBpc1VwcGVyID0gdGhpcy5jaGFyZ2VUeXBlID09PSAndXBwZXInO1xuICAgICAgaWYgKGlzVXBwZXIpIHtcbiAgICAgICAgLy8gSG9sZCB0aGUgZGVkaWNhdGVkIGxvdy1jcm91Y2ggc2Nvb3AgcHJlcGFyYXRvcnkgcG9zZSB3aGlsZSBjaGFyZ2luZyBhbiB1cHdhcmQgbG9iXG4gICAgICAgIHRoaXMuc2V0Q2hhcmFjdGVyUG9zZSh0aGlzLnBsYXllclNwcml0ZSwgJ3BsYXllcl9ha2FuZV9zY29vcCcsIDApO1xuICAgICAgICBweSA9IEdST1VORF9ZICsgNiAqIHJhdGlvO1xuICAgICAgICBzeCA9IDAuNjYgKyByYXRpbyAqIDAuMDM7XG4gICAgICAgIHN5ID0gMC42NiAtIHJhdGlvICogMC4wNDU7XG4gICAgICAgIHJvdCA9IDAuMDYgKiByYXRpbztcbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIHRoaXMuc2V0Q2hhcmFjdGVyUG9zZSh0aGlzLnBsYXllclNwcml0ZSwgJ3BsYXllcl9ha2FuZScsIDApO1xuICAgICAgICBweSA9IEdST1VORF9ZICsgNCAqIHJhdGlvO1xuICAgICAgICBzeCA9IDAuNjYgKyByYXRpbyAqIDAuMDQ1O1xuICAgICAgICBzeSA9IDAuNjYgLSByYXRpbyAqIDAuMDU1O1xuICAgICAgICByb3QgPSAtMC4wOSAqIHJhdGlvO1xuICAgICAgfVxuICAgICAgY29uc3Qgaml0dGVyWCA9IHJhdGlvID49IDAuOTIgPyBNYXRoLnNpbih0aGlzLmVsYXBzZWRUaW1lICogNTUpICogMi41IDogMDtcbiAgICAgIHRoaXMucGxheWVyU3ByaXRlLnNldFBvc2l0aW9uKHRoaXMucGxheWVyWCArIGppdHRlclgsIHB5KTtcbiAgICAgIGlmIChyYXRpbyA+PSAwLjkyKSB7XG4gICAgICAgIGNvbnN0IGZsYXNoID0gTWF0aC5zaW4odGhpcy5lbGFwc2VkVGltZSAqIDI2KSA+IDA7XG4gICAgICAgIHRoaXMucGxheWVyU3ByaXRlLnNldFRpbnQoZmxhc2ggPyAoaXNVcHBlciA/IDB4YjhmNGZmIDogMHhmZmYwYTgpIDogMHhmZmZmZmYpO1xuICAgICAgfSBlbHNlIHtcbiAgICAgICAgdGhpcy5wbGF5ZXJTcHJpdGUuY2xlYXJUaW50KCk7XG4gICAgICB9XG4gICAgICB0aGlzLnBsYXllclNwcml0ZS5zZXRTY2FsZShzeCwgc3kpO1xuICAgICAgdGhpcy5wbGF5ZXJTcHJpdGUuc2V0Um90YXRpb24ocm90KTtcbiAgICAgIHRoaXMucGxheWVyU2hhZG93LnNldFBvc2l0aW9uKHRoaXMucGxheWVyWCwgR1JPVU5EX1kgKyA0KTtcbiAgICAgIHRoaXMuc3luY0NwdVNwcml0ZSgpO1xuICAgICAgcmV0dXJuO1xuICAgIH0gZWxzZSBpZiAoTWF0aC5hYnModGhpcy5wbGF5ZXJWeCkgPiA0NSkge1xuICAgICAgdGhpcy5zZXRDaGFyYWN0ZXJQb3NlKHRoaXMucGxheWVyU3ByaXRlLCAncGxheWVyX2FrYW5lJywgMSk7XG4gICAgICB0aGlzLnBsYXllclNwcml0ZS5jbGVhclRpbnQoKTtcbiAgICB9IGVsc2Uge1xuICAgICAgdGhpcy5zZXRDaGFyYWN0ZXJQb3NlKHRoaXMucGxheWVyU3ByaXRlLCAncGxheWVyX2FrYW5lJywgMCk7XG4gICAgICB0aGlzLnBsYXllclNwcml0ZS5jbGVhclRpbnQoKTtcbiAgICB9XG5cbiAgICB0aGlzLnBsYXllclNwcml0ZS5zZXRQb3NpdGlvbih0aGlzLnBsYXllclgsIHB5KTtcbiAgICB0aGlzLnBsYXllclNwcml0ZS5zZXRTY2FsZShzeCwgc3kpO1xuICAgIHRoaXMucGxheWVyU3ByaXRlLnNldFJvdGF0aW9uKHJvdCk7XG4gICAgdGhpcy5wbGF5ZXJTaGFkb3cuc2V0UG9zaXRpb24odGhpcy5wbGF5ZXJYLCBHUk9VTkRfWSArIDQpO1xuXG4gICAgdGhpcy5zeW5jQ3B1U3ByaXRlKCk7XG4gIH1cblxuICBwcml2YXRlIHN5bmNDcHVTcHJpdGUoKTogdm9pZCB7XG4gICAgbGV0IGN5ID0gR1JPVU5EX1k7XG4gICAgbGV0IHN4ID0gMC42NjtcbiAgICBsZXQgc3kgPSAwLjY2O1xuICAgIGxldCByb3QgPSAwO1xuXG4gICAgaWYgKHRoaXMuY3B1RmxpbmNoVGltZXIgPiAwKSB7XG4gICAgICB0aGlzLnNldENoYXJhY3RlclBvc2UodGhpcy5jcHVTcHJpdGUsICdjcHVfc3VtaXJlJywgMyk7XG4gICAgfSBlbHNlIGlmICh0aGlzLmNwdVN3aW5nVGltZXIgPiAwKSB7XG4gICAgICBpZiAodGhpcy5jcHVTd2luZ1R5cGUgPT09ICd1cHBlcicpIHtcbiAgICAgICAgY29uc3QgdCA9IDEgLSB0aGlzLmNwdVN3aW5nVGltZXIgLyBNYXRoLm1heCh0aGlzLmNwdVN3aW5nRHVyYXRpb24sIDAuMDEpO1xuICAgICAgICBpZiAodCA8IDAuMjQpIHtcbiAgICAgICAgICBjb25zdCBwID0gdCAvIDAuMjQ7XG4gICAgICAgICAgdGhpcy5zZXRDaGFyYWN0ZXJQb3NlKHRoaXMuY3B1U3ByaXRlLCAnY3B1X3N1bWlyZV9zY29vcCcsIDApO1xuICAgICAgICAgIGN5ID0gR1JPVU5EX1kgKyAoMSAtIHApICogNTtcbiAgICAgICAgICByb3QgPSAtMC4wNSAqICgxIC0gcCk7XG4gICAgICAgICAgc3ggPSAwLjY2ICsgKDEgLSBwKSAqIDAuMDI7XG4gICAgICAgICAgc3kgPSAwLjY2IC0gKDEgLSBwKSAqIDAuMDM7XG4gICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgY29uc3QgZiA9ICh0IC0gMC4yNCkgLyAwLjc2O1xuICAgICAgICAgIHRoaXMuc2V0Q2hhcmFjdGVyUG9zZSh0aGlzLmNwdVNwcml0ZSwgJ2NwdV9zdW1pcmVfc2Nvb3AnLCAxKTtcbiAgICAgICAgICBjb25zdCBsaWZ0ID0gTWF0aC5zaW4oTWF0aC5taW4oMSwgZiAqIDEuMTUpICogTWF0aC5QSSk7XG4gICAgICAgICAgY3kgPSBHUk9VTkRfWSAtIGxpZnQgKiAxMjtcbiAgICAgICAgICByb3QgPSBQaGFzZXIuTWF0aC5MaW5lYXIoLTAuMDYsIDAuMDcsIE1hdGgubWluKDEsIGYgKiAxLjUpKSAqICgxIC0gZiAqIDAuNDUpO1xuICAgICAgICAgIHN4ID0gMC42NiAtIGxpZnQgKiAwLjAyO1xuICAgICAgICAgIHN5ID0gMC42NiArIGxpZnQgKiAwLjA0NTtcbiAgICAgICAgfVxuICAgICAgfSBlbHNlIHtcbiAgICAgICAgdGhpcy5zZXRDaGFyYWN0ZXJQb3NlKHRoaXMuY3B1U3ByaXRlLCAnY3B1X3N1bWlyZScsIDIpO1xuICAgICAgfVxuICAgIH0gZWxzZSBpZiAoTWF0aC5hYnModGhpcy5jcHVWeCkgPiA0NSkge1xuICAgICAgdGhpcy5zZXRDaGFyYWN0ZXJQb3NlKHRoaXMuY3B1U3ByaXRlLCAnY3B1X3N1bWlyZScsIDEpO1xuICAgIH0gZWxzZSB7XG4gICAgICB0aGlzLnNldENoYXJhY3RlclBvc2UodGhpcy5jcHVTcHJpdGUsICdjcHVfc3VtaXJlJywgMCk7XG4gICAgfVxuXG4gICAgdGhpcy5jcHVTcHJpdGUuc2V0UG9zaXRpb24odGhpcy5jcHVYLCBjeSk7XG4gICAgdGhpcy5jcHVTcHJpdGUuc2V0U2NhbGUoc3gsIHN5KTtcbiAgICB0aGlzLmNwdVNwcml0ZS5zZXRSb3RhdGlvbihyb3QpO1xuICAgIHRoaXMuY3B1U2hhZG93LnNldFBvc2l0aW9uKHRoaXMuY3B1WCwgR1JPVU5EX1kgKyA0KTtcbiAgICB0aGlzLnN5bmNDaGFyYWN0ZXJGYWNlSW5rKCk7XG4gIH1cblxuICBwdWJsaWMgZmluaXNoUm91bmQobG9zZXI6IFNpZGUpOiB2b2lkIHtcbiAgICBpZiAodGhpcy5zY3JlZW4gIT09ICdwbGF5aW5nJykgcmV0dXJuO1xuXG4gICAgdGhpcy5oYW5lQWN0aXZlID0gZmFsc2U7XG4gICAgdGhpcy50aW1pbmdSaW5nU3ByaXRlLnNldFZpc2libGUoZmFsc2UpO1xuICAgIHRoaXMuY2xlYXJIYW5lVHJhaWwoKTtcbiAgICB0aGlzLmNhbmNlbENoYXJnZSgpO1xuICAgIHRoaXMuYXVkaW8ucGxheU1pc3MoKTtcblxuICAgIGlmIChsb3NlciA9PT0gJ3BsYXllcicpIHtcbiAgICAgIHRoaXMuY3B1U2NvcmUgKz0gMTtcbiAgICAgIHRoaXMucGxheWVyRmxpbmNoVGltZXIgPSAxLjU7XG4gICAgICB0aGlzLnNldENoYXJhY3RlclBvc2UodGhpcy5wbGF5ZXJTcHJpdGUsICdwbGF5ZXJfYWthbmUnLCAzKTtcbiAgICAgIHRoaXMucGxheWVyU3ByaXRlLnNldFJvdGF0aW9uKDApO1xuICAgICAgdGhpcy5wbGF5ZXJTcHJpdGUuc2V0U2NhbGUoMC42Nik7XG4gICAgICB0aGlzLm5leHRTZXJ2ZXIgPSAncGxheWVyJztcbiAgICB9IGVsc2Uge1xuICAgICAgdGhpcy5wbGF5ZXJTY29yZSArPSAxO1xuICAgICAgdGhpcy5jcHVGbGluY2hUaW1lciA9IDEuNTtcbiAgICAgIHRoaXMuc2V0Q2hhcmFjdGVyUG9zZSh0aGlzLmNwdVNwcml0ZSwgJ2NwdV9zdW1pcmUnLCAzKTtcbiAgICAgIHRoaXMuY3B1U3ByaXRlLnNldFJvdGF0aW9uKDApO1xuICAgICAgdGhpcy5jcHVTcHJpdGUuc2V0U2NhbGUoMC42Nik7XG4gICAgICB0aGlzLm5leHRTZXJ2ZXIgPSAnY3B1JztcbiAgICB9XG4gICAgdGhpcy5zeW5jQ2hhcmFjdGVyRmFjZUluaygpO1xuXG4gICAgY29uc3QgbGlzdCA9IGxvc2VyID09PSAncGxheWVyJyA/IHRoaXMucGxheWVyU2NyaWJibGVzIDogdGhpcy5jcHVTY3JpYmJsZXM7XG4gICAgY29uc3Qgc2NyaWJibGVJbmZvID0gU0NSSUJCTEVfQ0FUQUxPR1tsaXN0Lmxlbmd0aCAlIFNDUklCQkxFX0NBVEFMT0cubGVuZ3RoXTtcblxuICAgIHRoaXMucGVuYWx0eUxvc2VyID0gbG9zZXI7XG4gICAgdGhpcy5wZW5hbHR5U2NyaWJibGUgPSBzY3JpYmJsZUluZm87XG4gICAgdGhpcy5wZW5hbHR5VGltZXIgPSAwO1xuICAgIHRoaXMucGVuYWx0eUJydXNoUGxheWVkID0gZmFsc2U7XG4gICAgdGhpcy5wZW5hbHR5RG9uZSA9IGZhbHNlO1xuICAgIHRoaXMucGVuYWx0eU9sZElua0RpcnR5ID0gdHJ1ZTtcbiAgICB0aGlzLnBlbmFsdHlOZXdJbmtGaW5pc2hlZCA9IGZhbHNlO1xuXG4gICAgdGhpcy51cGRhdGVIdWRUZXh0cygpO1xuICAgIHRoaXMuc2V0U2NyZWVuKCdwZW5hbHR5Jyk7XG4gICAgdGhpcy5yZWJ1aWxkUGVuYWx0eU92ZXJsYXkodGhpcy5zY2FsZS53aWR0aCwgdGhpcy5zY2FsZS5oZWlnaHQpO1xuXG4gICAgY29uc3QgbG9zZXJOYW1lID0gbG9zZXIgPT09ICdwbGF5ZXInID8gJ1x1MzA0Mlx1MzA0Qlx1MzA2RCcgOiAnXHUzMDU5XHUzMDdGXHUzMDhDJztcbiAgICB0aGlzLnBlbmFsdHlEZXNjVGV4dC5zZXRUZXh0KGAke2xvc2VyTmFtZX1cdTMwNkVcdTk4NTRcdTMwNkJcdTMwMEMke3NjcmliYmxlSW5mby5sYWJlbH1cdTMwMERcdUZGMDFgKTtcbiAgICB0aGlzLnJlbmRlclBlbmFsdHlJbmtTdGF0ZSgpO1xuICB9XG5cbiAgcHJpdmF0ZSByZW5kZXJQZW5hbHR5SW5rU3RhdGUoKTogdm9pZCB7XG4gICAgY29uc3QgY3ggPSB0aGlzLnNjYWxlLndpZHRoIC8gMjtcbiAgICBjb25zdCBjeSA9IHRoaXMucGVuYWx0eVBvcnRyYWl0WTtcbiAgICBjb25zdCBmYWNlQ2VudGVyWSA9IGN5ICsgdGhpcy5wZW5hbHR5UG9ydHJhaXRTaXplICogMC4wMjtcbiAgICBjb25zdCBmYWNlUmFkID0gdGhpcy5wZW5hbHR5UG9ydHJhaXRTaXplICogMC4yMTtcblxuICAgIC8vIE9ubHkgZHJhdyBleGlzdGluZyBzY3JpYmJsZXMgb25jZSB3aGVuIGVudGVyaW5nIHBlbmFsdHkgb3Igb24gcmVzaXplIVxuICAgIGlmICh0aGlzLnBlbmFsdHlPbGRJbmtEaXJ0eSkge1xuICAgICAgdGhpcy5wZW5hbHR5T2xkSW5rRGlydHkgPSBmYWxzZTtcbiAgICAgIGNvbnN0IGV4aXN0aW5nID0gdGhpcy5wZW5hbHR5TG9zZXIgPT09ICdwbGF5ZXInID8gdGhpcy5wbGF5ZXJTY3JpYmJsZXMgOiB0aGlzLmNwdVNjcmliYmxlcztcbiAgICAgIHRoaXMucGVuYWx0eU9sZElua0dmeC5jbGVhcigpO1xuICAgICAgZHJhd0FsbFNjcmliYmxlcyh0aGlzLnBlbmFsdHlPbGRJbmtHZngsIGV4aXN0aW5nLCBjeCwgZmFjZUNlbnRlclksIGZhY2VSYWQpO1xuICAgIH1cblxuICAgIGlmICh0aGlzLnBlbmFsdHlOZXdJbmtGaW5pc2hlZCkgcmV0dXJuO1xuXG4gICAgY29uc3QgZHJhd1Byb2dyZXNzID0gUGhhc2VyLk1hdGguQ2xhbXAoKHRoaXMucGVuYWx0eVRpbWVyIC0gMC4yNSkgLyAxLjEsIDAsIDEpO1xuICAgIHRoaXMucGVuYWx0eU5ld0lua0dmeC5jbGVhcigpO1xuICAgIGlmIChkcmF3UHJvZ3Jlc3MgPiAwKSB7XG4gICAgICBjb25zdCB0aXAgPSBkcmF3U2NyaWJibGUoXG4gICAgICAgIHRoaXMucGVuYWx0eU5ld0lua0dmeCxcbiAgICAgICAgdGhpcy5wZW5hbHR5U2NyaWJibGUudHlwZSxcbiAgICAgICAgY3gsXG4gICAgICAgIGZhY2VDZW50ZXJZLFxuICAgICAgICBmYWNlUmFkLFxuICAgICAgICBkcmF3UHJvZ3Jlc3NcbiAgICAgICk7XG4gICAgICB0aGlzLnBlbmFsdHlCcnVzaC5zZXRWaXNpYmxlKGRyYXdQcm9ncmVzcyA8IDEpO1xuICAgICAgdGhpcy5wZW5hbHR5QnJ1c2guc2V0UG9zaXRpb24odGlwLngsIHRpcC55KTtcbiAgICAgIHRoaXMucGVuYWx0eUJydXNoLnNldFJvdGF0aW9uKE1hdGguc2luKHRoaXMucGVuYWx0eVRpbWVyICogMjgpICogMC4xNCk7XG4gICAgICBpZiAoZHJhd1Byb2dyZXNzID49IDEpIHtcbiAgICAgICAgdGhpcy5wZW5hbHR5TmV3SW5rRmluaXNoZWQgPSB0cnVlO1xuICAgICAgfVxuICAgIH0gZWxzZSB7XG4gICAgICBjb25zdCBpbnRybyA9IFBoYXNlci5NYXRoLkNsYW1wKHRoaXMucGVuYWx0eVRpbWVyIC8gMC4yNSwgMCwgMSk7XG4gICAgICB0aGlzLnBlbmFsdHlCcnVzaC5zZXRWaXNpYmxlKHRydWUpO1xuICAgICAgdGhpcy5wZW5hbHR5QnJ1c2guc2V0UG9zaXRpb24oXG4gICAgICAgIFBoYXNlci5NYXRoLkxpbmVhcihjeCArIDE1MCwgY3ggKyAxMCwgaW50cm8pLFxuICAgICAgICBQaGFzZXIuTWF0aC5MaW5lYXIoY3kgLSAxMjAsIGZhY2VDZW50ZXJZLCBpbnRybylcbiAgICAgICk7XG4gICAgICB0aGlzLnBlbmFsdHlCcnVzaC5zZXRSb3RhdGlvbigtMC4yKTtcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIHVwZGF0ZVBlbmFsdHlBbmltYXRpb24oZHQ6IG51bWJlciwgc2tpcFByZXNzZWQ6IGJvb2xlYW4pOiB2b2lkIHtcbiAgICB0aGlzLnBlbmFsdHlUaW1lciArPSBkdDtcblxuICAgIGlmICghdGhpcy5wZW5hbHR5QnJ1c2hQbGF5ZWQgJiYgdGhpcy5wZW5hbHR5VGltZXIgPj0gMC4yNSkge1xuICAgICAgdGhpcy5wZW5hbHR5QnJ1c2hQbGF5ZWQgPSB0cnVlO1xuICAgICAgdGhpcy5hdWRpby5wbGF5SW5rQnJ1c2goKTtcbiAgICB9XG5cbiAgICB0aGlzLnJlbmRlclBlbmFsdHlJbmtTdGF0ZSgpO1xuXG4gICAgaWYgKCF0aGlzLnBlbmFsdHlEb25lICYmIHRoaXMucGVuYWx0eVRpbWVyID49IDEuNCkge1xuICAgICAgdGhpcy5wZW5hbHR5RG9uZSA9IHRydWU7XG4gICAgICBjb25zdCBsaXN0ID0gdGhpcy5wZW5hbHR5TG9zZXIgPT09ICdwbGF5ZXInID8gdGhpcy5wbGF5ZXJTY3JpYmJsZXMgOiB0aGlzLmNwdVNjcmliYmxlcztcbiAgICAgIGxpc3QucHVzaCh0aGlzLnBlbmFsdHlTY3JpYmJsZS50eXBlKTtcbiAgICAgIHRoaXMucmVmcmVzaEh1ZEluaygpO1xuICAgICAgdGhpcy5yZWZyZXNoQ2hhcmFjdGVyRmFjZUluaygpO1xuICAgICAgdGhpcy5wZW5hbHR5Q29udGludWVUZXh0LnNldFZpc2libGUodHJ1ZSk7XG4gICAgfVxuXG4gICAgaWYgKHRoaXMucGVuYWx0eURvbmUgJiYgKHRoaXMucGVuYWx0eVRpbWVyID49IDIuNjUgfHwgc2tpcFByZXNzZWQpKSB7XG4gICAgICB0aGlzLmFkdmFuY2VBZnRlclBlbmFsdHkoKTtcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIGFkdmFuY2VBZnRlclBlbmFsdHkoKTogdm9pZCB7XG4gICAgaWYgKHRoaXMucm91bmQgPj0gTUFYX1JPVU5EUykge1xuICAgICAgdGhpcy5zZXRTY3JlZW4oJ2dhbWVvdmVyJyk7XG4gICAgICBpZiAodGhpcy5wbGF5ZXJTY29yZSA+IHRoaXMuY3B1U2NvcmUpIHtcbiAgICAgICAgdGhpcy5hdWRpby5wbGF5VmljdG9yeSgpO1xuICAgICAgfSBlbHNlIHtcbiAgICAgICAgdGhpcy5hdWRpby5wbGF5RGVmZWF0KCk7XG4gICAgICB9XG4gICAgICByZXR1cm47XG4gICAgfVxuXG4gICAgdGhpcy5yb3VuZCArPSAxO1xuICAgIHRoaXMuc2V0U2NyZWVuKCdwbGF5aW5nJyk7XG4gICAgdGhpcy5iZWdpblJvdW5kKCk7XG4gIH1cblxuICBwcml2YXRlIGFjcXVpcmVCdXJzdCgpOiBCdXJzdFBhcnRpY2xlIHwgbnVsbCB7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCB0aGlzLmJ1cnN0UG9vbC5sZW5ndGg7IGkrKykge1xuICAgICAgaWYgKCF0aGlzLmJ1cnN0UG9vbFtpXS5hY3RpdmUpIHJldHVybiB0aGlzLmJ1cnN0UG9vbFtpXTtcbiAgICB9XG4gICAgcmV0dXJuIG51bGw7XG4gIH1cblxuICBwcml2YXRlIHNwYXduQ2hhcmdlU3BhcmsoeDogbnVtYmVyLCB5OiBudW1iZXIsIHRpbnQ6IG51bWJlcik6IHZvaWQge1xuICAgIGNvbnN0IGIgPSB0aGlzLmFjcXVpcmVCdXJzdCgpO1xuICAgIGlmICghYikgcmV0dXJuO1xuICAgIGIuYWN0aXZlID0gdHJ1ZTtcbiAgICBiLnZ4ID0gUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKC0zMCwgMzApO1xuICAgIGIudnkgPSBQaGFzZXIuTWF0aC5GbG9hdEJldHdlZW4oLTEzMCwgLTcwKTtcbiAgICBiLmdyYXZpdHkgPSAtNDA7XG4gICAgYi5saWZlID0gMDtcbiAgICBiLm1heExpZmUgPSAwLjMyO1xuICAgIGIuc3RhcnRTY2FsZSA9IDAuNjU7XG4gICAgYi5zcHJpdGUuc2V0VGV4dHVyZSgnc3BhcmtfdGV4Jyk7XG4gICAgYi5zcHJpdGUuc2V0VGludCh0aW50KTtcbiAgICBiLnNwcml0ZS5zZXRQb3NpdGlvbih4LCB5KTtcbiAgICBiLnNwcml0ZS5zZXRTY2FsZShiLnN0YXJ0U2NhbGUpO1xuICAgIGIuc3ByaXRlLnNldEFscGhhKDAuOTUpO1xuICAgIGIuc3ByaXRlLnNldFZpc2libGUodHJ1ZSk7XG4gIH1cblxuICBwcml2YXRlIHNwYXduSGl0QnVyc3QoeDogbnVtYmVyLCB5OiBudW1iZXIsIGlzUGVyZmVjdDogYm9vbGVhbiwgaXNNYXhQb3dlcjogYm9vbGVhbik6IHZvaWQge1xuICAgIGNvbnN0IGNvdW50ID0gaXNNYXhQb3dlciA/IDE4IDogaXNQZXJmZWN0ID8gMTIgOiA2O1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgY291bnQ7IGkrKykge1xuICAgICAgY29uc3QgYiA9IHRoaXMuYWNxdWlyZUJ1cnN0KCk7XG4gICAgICBpZiAoIWIpIGJyZWFrO1xuICAgICAgY29uc3QgYSA9IChpIC8gY291bnQpICogTWF0aC5QSSAqIDIgKyBQaGFzZXIuTWF0aC5GbG9hdEJldHdlZW4oLTAuMiwgMC4yKTtcbiAgICAgIGNvbnN0IHNwZCA9IFBoYXNlci5NYXRoLkZsb2F0QmV0d2VlbihcbiAgICAgICAgaXNNYXhQb3dlciA/IDE4MCA6IGlzUGVyZmVjdCA/IDE0MCA6IDgwLFxuICAgICAgICBpc01heFBvd2VyID8gMzkwIDogaXNQZXJmZWN0ID8gMzAwIDogMTg1XG4gICAgICApO1xuICAgICAgY29uc3QgdXNlSW5rID0gaXNNYXhQb3dlciAmJiBpICUgMyA9PT0gMDtcbiAgICAgIGNvbnN0IGtleSA9IHVzZUluayA/ICdpbmtfZHJvcF90ZXgnIDogaXNQZXJmZWN0IHx8IGlzTWF4UG93ZXIgPyAnc3BhcmtfdGV4JyA6ICdwZXRhbF90ZXgnO1xuICAgICAgYi5hY3RpdmUgPSB0cnVlO1xuICAgICAgYi52eCA9IE1hdGguY29zKGEpICogc3BkO1xuICAgICAgYi52eSA9IE1hdGguc2luKGEpICogc3BkIC0gNDU7XG4gICAgICBiLmdyYXZpdHkgPSAzNDA7XG4gICAgICBiLmxpZmUgPSAwO1xuICAgICAgYi5tYXhMaWZlID0gaXNNYXhQb3dlciA/IDAuNSA6IGlzUGVyZmVjdCA/IDAuNDIgOiAwLjM0O1xuICAgICAgYi5zdGFydFNjYWxlID0gaXNNYXhQb3dlciA/IDEuMiA6IGlzUGVyZmVjdCA/IDAuOTUgOiAwLjcyO1xuICAgICAgYi5zcHJpdGUuc2V0VGV4dHVyZShrZXkpO1xuICAgICAgaWYgKHVzZUluaykge1xuICAgICAgICBiLnNwcml0ZS5jbGVhclRpbnQoKTtcbiAgICAgIH0gZWxzZSBpZiAoaXNNYXhQb3dlciAmJiB0aGlzLmhhbmVJc0xvYikge1xuICAgICAgICBiLnNwcml0ZS5zZXRUaW50KDB4N2VlZWZmKTtcbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIGIuc3ByaXRlLmNsZWFyVGludCgpO1xuICAgICAgfVxuICAgICAgYi5zcHJpdGUuc2V0UG9zaXRpb24oeCwgeSk7XG4gICAgICBiLnNwcml0ZS5zZXRTY2FsZShiLnN0YXJ0U2NhbGUpO1xuICAgICAgYi5zcHJpdGUuc2V0QWxwaGEoMSk7XG4gICAgICBiLnNwcml0ZS5zZXRWaXNpYmxlKHRydWUpO1xuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgc3Bhd25DYWxsb3V0KHg6IG51bWJlciwgeTogbnVtYmVyLCBsYWJlbDogc3RyaW5nLCBjb2xvcjogc3RyaW5nLCBzaXplOiBudW1iZXIpOiB2b2lkIHtcbiAgICBsZXQgc2xvdDogRmxvYXRpbmdDYWxsb3V0IHwgbnVsbCA9IG51bGw7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCB0aGlzLmNhbGxvdXRQb29sLmxlbmd0aDsgaSsrKSB7XG4gICAgICBpZiAoIXRoaXMuY2FsbG91dFBvb2xbaV0uYWN0aXZlKSB7XG4gICAgICAgIHNsb3QgPSB0aGlzLmNhbGxvdXRQb29sW2ldO1xuICAgICAgICBicmVhaztcbiAgICAgIH1cbiAgICB9XG4gICAgaWYgKCFzbG90KSB7XG4gICAgICBzbG90ID0gdGhpcy5jYWxsb3V0UG9vbFswXTtcbiAgICB9XG4gICAgc2xvdC5hY3RpdmUgPSB0cnVlO1xuICAgIHNsb3QudnkgPSAtNjU7XG4gICAgc2xvdC5saWZlID0gMDtcbiAgICBzbG90Lm1heExpZmUgPSAwLjY1O1xuICAgIHNsb3QudGV4dC5zZXRUZXh0KGxhYmVsKTtcbiAgICBzbG90LnRleHQuc2V0Rm9udFNpemUoYCR7c2l6ZX1weGApO1xuICAgIHNsb3QudGV4dC5zZXRDb2xvcihjb2xvcik7XG4gICAgc2xvdC50ZXh0LnNldFBvc2l0aW9uKHgsIHkpO1xuICAgIHNsb3QudGV4dC5zZXRBbHBoYSgxKTtcbiAgICBzbG90LnRleHQuc2V0VmlzaWJsZSh0cnVlKTtcbiAgfVxuXG4gIHByaXZhdGUgdHJpZ2dlckltcGFjdFJpbmcoeDogbnVtYmVyLCB5OiBudW1iZXIsIHRpbnQ6IG51bWJlciwgbWF4U2NhbGU6IG51bWJlcik6IHZvaWQge1xuICAgIHRoaXMuaW1wYWN0UmluZ01heFRpbWVyID0gMC4yODtcbiAgICB0aGlzLmltcGFjdFJpbmdUaW1lciA9IHRoaXMuaW1wYWN0UmluZ01heFRpbWVyO1xuICAgIHRoaXMuaW1wYWN0UmluZ01heFNjYWxlID0gbWF4U2NhbGU7XG4gICAgdGhpcy5pbXBhY3RSaW5nU3ByaXRlLnNldFBvc2l0aW9uKHgsIHkpO1xuICAgIHRoaXMuaW1wYWN0UmluZ1Nwcml0ZS5zZXRUaW50KHRpbnQpO1xuICAgIHRoaXMuaW1wYWN0UmluZ1Nwcml0ZS5zZXRTY2FsZSgwLjM1KTtcbiAgICB0aGlzLmltcGFjdFJpbmdTcHJpdGUuc2V0QWxwaGEoMC45NSk7XG4gICAgdGhpcy5pbXBhY3RSaW5nU3ByaXRlLnNldFZpc2libGUodHJ1ZSk7XG4gIH1cblxuICBwcml2YXRlIHVwZGF0ZUltcGFjdFJpbmcoZHQ6IG51bWJlcik6IHZvaWQge1xuICAgIGlmICh0aGlzLmltcGFjdFJpbmdUaW1lciA8PSAwKSByZXR1cm47XG4gICAgdGhpcy5pbXBhY3RSaW5nVGltZXIgPSBNYXRoLm1heCgwLCB0aGlzLmltcGFjdFJpbmdUaW1lciAtIGR0KTtcbiAgICBjb25zdCB0ID0gMSAtIHRoaXMuaW1wYWN0UmluZ1RpbWVyIC8gTWF0aC5tYXgodGhpcy5pbXBhY3RSaW5nTWF4VGltZXIsIDAuMDEpO1xuICAgIGNvbnN0IGVhc2UgPSAxIC0gKDEgLSB0KSAqICgxIC0gdCk7XG4gICAgdGhpcy5pbXBhY3RSaW5nU3ByaXRlLnNldFNjYWxlKFBoYXNlci5NYXRoLkxpbmVhcigwLjM1LCB0aGlzLmltcGFjdFJpbmdNYXhTY2FsZSwgZWFzZSkpO1xuICAgIHRoaXMuaW1wYWN0UmluZ1Nwcml0ZS5zZXRBbHBoYSgxIC0gdCk7XG4gICAgaWYgKHRoaXMuaW1wYWN0UmluZ1RpbWVyIDw9IDApIHtcbiAgICAgIHRoaXMuaW1wYWN0UmluZ1Nwcml0ZS5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIGFjcXVpcmVXaW5kU3RyZWFrKCk6IFdpbmRTdHJlYWsgfCBudWxsIHtcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IHRoaXMud2luZFBvb2wubGVuZ3RoOyBpKyspIHtcbiAgICAgIGlmICghdGhpcy53aW5kUG9vbFtpXS5hY3RpdmUpIHJldHVybiB0aGlzLndpbmRQb29sW2ldO1xuICAgIH1cbiAgICByZXR1cm4gbnVsbDtcbiAgfVxuXG4gIHByaXZhdGUgc3Bhd25XaW5kU3RyZWFrcyhcbiAgICB4OiBudW1iZXIsXG4gICAgeTogbnVtYmVyLFxuICAgIHZ4OiBudW1iZXIsXG4gICAgdnk6IG51bWJlcixcbiAgICB0aW50OiBudW1iZXIsXG4gICAgY291bnQ6IG51bWJlclxuICApOiB2b2lkIHtcbiAgICBjb25zdCBiYXNlQW5nbGUgPSBNYXRoLmF0YW4yKHZ5LCB2eCk7XG4gICAgY29uc3QgY29zID0gTWF0aC5jb3MoYmFzZUFuZ2xlKTtcbiAgICBjb25zdCBzaW4gPSBNYXRoLnNpbihiYXNlQW5nbGUpO1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgY291bnQ7IGkrKykge1xuICAgICAgY29uc3QgdyA9IHRoaXMuYWNxdWlyZVdpbmRTdHJlYWsoKTtcbiAgICAgIGlmICghdykgYnJlYWs7XG4gICAgICBjb25zdCBzcHJlYWQgPSAoTWF0aC5yYW5kb20oKSAtIDAuNSkgKiAwLjIyO1xuICAgICAgY29uc3QgYW5nID0gYmFzZUFuZ2xlICsgc3ByZWFkO1xuICAgICAgY29uc3QgcGVycCA9IChNYXRoLnJhbmRvbSgpIC0gMC41KSAqIChjb3VudCA+IDEgPyA2NiA6IDM2KTtcbiAgICAgIGNvbnN0IGJhY2sgPSBQaGFzZXIuTWF0aC5GbG9hdEJldHdlZW4oOCwgY291bnQgPiAxID8gNTIgOiAyOCk7XG4gICAgICBjb25zdCBzcGQgPSBQaGFzZXIuTWF0aC5GbG9hdEJldHdlZW4oMjYwLCA2MjApO1xuXG4gICAgICB3LmFjdGl2ZSA9IHRydWU7XG4gICAgICB3LnZ4ID0gLU1hdGguY29zKGFuZykgKiBzcGQ7XG4gICAgICB3LnZ5ID0gLU1hdGguc2luKGFuZykgKiBzcGQ7XG4gICAgICB3LmxpZmUgPSAwO1xuICAgICAgdy5tYXhMaWZlID0gUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKDAuMTYsIDAuMjgpO1xuICAgICAgdy5zdGFydFNjYWxlWCA9IFBoYXNlci5NYXRoLkZsb2F0QmV0d2VlbigwLjc1LCAxLjU1KTtcbiAgICAgIHcuc3RhcnRTY2FsZVkgPSBQaGFzZXIuTWF0aC5GbG9hdEJldHdlZW4oMC40NSwgMC45NSk7XG5cbiAgICAgIHcuc3ByaXRlLnNldFBvc2l0aW9uKHggLSBjb3MgKiBiYWNrIC0gc2luICogcGVycCwgeSAtIHNpbiAqIGJhY2sgKyBjb3MgKiBwZXJwKTtcbiAgICAgIHcuc3ByaXRlLnNldFJvdGF0aW9uKGFuZyk7XG4gICAgICB3LnNwcml0ZS5zZXRUaW50KHRpbnQpO1xuICAgICAgdy5zcHJpdGUuc2V0U2NhbGUody5zdGFydFNjYWxlWCwgdy5zdGFydFNjYWxlWSk7XG4gICAgICB3LnNwcml0ZS5zZXRBbHBoYSgwLjg4KTtcbiAgICAgIHcuc3ByaXRlLnNldFZpc2libGUodHJ1ZSk7XG4gICAgfVxuICB9XG5cbiAgcHJpdmF0ZSB1cGRhdGVXaW5kU3RyZWFrcyhkdDogbnVtYmVyKTogdm9pZCB7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCB0aGlzLndpbmRQb29sLmxlbmd0aDsgaSsrKSB7XG4gICAgICBjb25zdCB3ID0gdGhpcy53aW5kUG9vbFtpXTtcbiAgICAgIGlmICghdy5hY3RpdmUpIGNvbnRpbnVlO1xuICAgICAgdy5saWZlICs9IGR0O1xuICAgICAgdy5zcHJpdGUueCArPSB3LnZ4ICogZHQ7XG4gICAgICB3LnNwcml0ZS55ICs9IHcudnkgKiBkdDtcbiAgICAgIGNvbnN0IHQgPSB3LmxpZmUgLyB3Lm1heExpZmU7XG4gICAgICB3LnNwcml0ZS5zZXRTY2FsZSh3LnN0YXJ0U2NhbGVYICogKDEgKyB0ICogMC40NSksIHcuc3RhcnRTY2FsZVkgKiAoMSAtIHQgKiAwLjc1KSk7XG4gICAgICB3LnNwcml0ZS5zZXRBbHBoYSgoMSAtIHQpICogMC44OCk7XG4gICAgICBpZiAody5saWZlID49IHcubWF4TGlmZSkge1xuICAgICAgICB3LmFjdGl2ZSA9IGZhbHNlO1xuICAgICAgICB3LnNwcml0ZS5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICAgIH1cbiAgICB9XG4gIH1cblxuICBwcml2YXRlIHVwZGF0ZVBldGFscyhkdDogbnVtYmVyKTogdm9pZCB7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCB0aGlzLnBldGFscy5sZW5ndGg7IGkrKykge1xuICAgICAgY29uc3QgcCA9IHRoaXMucGV0YWxzW2ldO1xuICAgICAgcC5zd2F5UGhhc2UgKz0gZHQgKiAyLjE7XG4gICAgICBwLnNwcml0ZS54ICs9IChwLnZ4ICsgTWF0aC5zaW4ocC5zd2F5UGhhc2UpICogMTgpICogZHQ7XG4gICAgICBwLnNwcml0ZS55ICs9IHAudnkgKiBkdDtcbiAgICAgIHAuc3ByaXRlLnJvdGF0aW9uICs9IHAucm90U3BlZWQgKiBkdDtcbiAgICAgIGlmIChwLnNwcml0ZS55ID4gV09STERfSCArIDIwKSB7XG4gICAgICAgIHAuc3ByaXRlLnkgPSAtMjA7XG4gICAgICAgIHAuc3ByaXRlLnggPSBQaGFzZXIuTWF0aC5CZXR3ZWVuKDAsIFdPUkxEX1cgKyAxMjApO1xuICAgICAgfVxuICAgICAgaWYgKHAuc3ByaXRlLnggPCAtMzApIHtcbiAgICAgICAgcC5zcHJpdGUueCA9IFdPUkxEX1cgKyAyNTtcbiAgICAgIH1cbiAgICB9XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCB0aGlzLmZnUGV0YWxzLmxlbmd0aDsgaSsrKSB7XG4gICAgICBjb25zdCBwID0gdGhpcy5mZ1BldGFsc1tpXTtcbiAgICAgIHAuc3dheVBoYXNlICs9IGR0ICogMi42O1xuICAgICAgcC5zcHJpdGUueCArPSAocC52eCArIE1hdGguc2luKHAuc3dheVBoYXNlKSAqIDI4KSAqIGR0O1xuICAgICAgcC5zcHJpdGUueSArPSBwLnZ5ICogZHQ7XG4gICAgICBwLnNwcml0ZS5yb3RhdGlvbiArPSBwLnJvdFNwZWVkICogZHQ7XG4gICAgICBpZiAocC5zcHJpdGUueSA+IFdPUkxEX0ggKyA0MCkge1xuICAgICAgICBwLnNwcml0ZS55ID0gLTMwO1xuICAgICAgICBwLnNwcml0ZS54ID0gUGhhc2VyLk1hdGguQmV0d2VlbigtMjAwLCBXT1JMRF9XICsgMjQwKTtcbiAgICAgIH1cbiAgICAgIGlmIChwLnNwcml0ZS54IDwgLTI2MCkge1xuICAgICAgICBwLnNwcml0ZS54ID0gV09STERfVyArIDI0MDtcbiAgICAgIH1cbiAgICB9XG4gIH1cblxuICBwcml2YXRlIHVwZGF0ZUNhbGxvdXRzKGR0OiBudW1iZXIpOiB2b2lkIHtcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IHRoaXMuY2FsbG91dFBvb2wubGVuZ3RoOyBpKyspIHtcbiAgICAgIGNvbnN0IGMgPSB0aGlzLmNhbGxvdXRQb29sW2ldO1xuICAgICAgaWYgKCFjLmFjdGl2ZSkgY29udGludWU7XG4gICAgICBjLmxpZmUgKz0gZHQ7XG4gICAgICBjLnRleHQueSArPSBjLnZ5ICogZHQ7XG4gICAgICBjb25zdCB0ID0gYy5saWZlIC8gYy5tYXhMaWZlO1xuICAgICAgYy50ZXh0LnNldEFscGhhKDEgLSB0ICogdCk7XG4gICAgICBpZiAoYy5saWZlID49IGMubWF4TGlmZSkge1xuICAgICAgICBjLmFjdGl2ZSA9IGZhbHNlO1xuICAgICAgICBjLnRleHQuc2V0VmlzaWJsZShmYWxzZSk7XG4gICAgICB9XG4gICAgfVxuICB9XG5cbiAgcHJpdmF0ZSB1cGRhdGVCdXJzdHMoZHQ6IG51bWJlcik6IHZvaWQge1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgdGhpcy5idXJzdFBvb2wubGVuZ3RoOyBpKyspIHtcbiAgICAgIGNvbnN0IGIgPSB0aGlzLmJ1cnN0UG9vbFtpXTtcbiAgICAgIGlmICghYi5hY3RpdmUpIGNvbnRpbnVlO1xuICAgICAgYi5saWZlICs9IGR0O1xuICAgICAgYi52eSArPSBiLmdyYXZpdHkgKiBkdDtcbiAgICAgIGIuc3ByaXRlLnggKz0gYi52eCAqIGR0O1xuICAgICAgYi5zcHJpdGUueSArPSBiLnZ5ICogZHQ7XG4gICAgICBjb25zdCB0ID0gYi5saWZlIC8gYi5tYXhMaWZlO1xuICAgICAgYi5zcHJpdGUuc2V0U2NhbGUoYi5zdGFydFNjYWxlICogKDEgLSB0ICogMC44KSk7XG4gICAgICBiLnNwcml0ZS5zZXRBbHBoYSgxIC0gdCk7XG4gICAgICBpZiAoYi5saWZlID49IGIubWF4TGlmZSkge1xuICAgICAgICBiLmFjdGl2ZSA9IGZhbHNlO1xuICAgICAgICBiLnNwcml0ZS5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICAgIH1cbiAgICB9XG4gIH1cblxuICBwcml2YXRlIGdldFN0YXRlU25hcHNob3QoKTogR2FtZVN0YXRlU25hcHNob3Qge1xuICAgIHJldHVybiB7XG4gICAgICBzY3JlZW46IHRoaXMuc2NyZWVuLFxuICAgICAgZGlmZmljdWx0eTogdGhpcy5kaWZmaWN1bHR5LFxuICAgICAgc2NvcmU6IHRoaXMucGxheWVyU2NvcmUsXG4gICAgICBjcHVTY29yZTogdGhpcy5jcHVTY29yZSxcbiAgICAgIHJvdW5kOiB0aGlzLnJvdW5kLFxuICAgICAgbWF4Um91bmRzOiBNQVhfUk9VTkRTLFxuICAgICAgcmFsbHk6IHRoaXMucmFsbHksXG4gICAgICBsaXZlczogTWF0aC5tYXgoMCwgTUFYX1JPVU5EUyAtIHRoaXMuY3B1U2NvcmUpLFxuICAgICAgY2FtZXJhWDogTWF0aC5yb3VuZCh0aGlzLmNhbVgpLFxuICAgICAgaW5wdXRNb2RlOiB0aGlzLmlucHV0TWdyID8gdGhpcy5pbnB1dE1nci5nZXRNb2RlKCkgOiAnbW91c2UnLFxuICAgICAgcGxheWVyU2NyaWJibGVzOiBbLi4udGhpcy5wbGF5ZXJTY3JpYmJsZXNdLFxuICAgICAgY3B1U2NyaWJibGVzOiBbLi4udGhpcy5jcHVTY3JpYmJsZXNdLFxuICAgICAgcGxheWVyOiB7XG4gICAgICAgIHg6IE1hdGgucm91bmQodGhpcy5wbGF5ZXJYKSxcbiAgICAgICAgeTogR1JPVU5EX1ksXG4gICAgICAgIHN3aW5naW5nOiB0aGlzLnBsYXllclN3aW5nVGltZXIgPiAwLFxuICAgICAgICBzd2luZ1R5cGU6IHRoaXMucGxheWVyU3dpbmdUeXBlLFxuICAgICAgICBjaGFyZ2luZzogdGhpcy5pc0NoYXJnaW5nLFxuICAgICAgICBjaGFyZ2VSYXRpbzogdGhpcy5pc0NoYXJnaW5nXG4gICAgICAgICAgPyBOdW1iZXIoUGhhc2VyLk1hdGguQ2xhbXAodGhpcy5jaGFyZ2VUaW1lIC8gTUFYX0NIQVJHRV9USU1FLCAwLCAxKS50b0ZpeGVkKDIpKVxuICAgICAgICAgIDogMCxcbiAgICAgIH0sXG4gICAgICBjcHU6IHtcbiAgICAgICAgeDogTWF0aC5yb3VuZCh0aGlzLmNwdVgpLFxuICAgICAgICB5OiBHUk9VTkRfWSxcbiAgICAgICAgc3dpbmdpbmc6IHRoaXMuY3B1U3dpbmdUaW1lciA+IDAsXG4gICAgICB9LFxuICAgICAgaGFuZToge1xuICAgICAgICB4OiBNYXRoLnJvdW5kKHRoaXMuaGFuZVgpLFxuICAgICAgICB5OiBNYXRoLnJvdW5kKHRoaXMuaGFuZVkpLFxuICAgICAgICB2eDogTWF0aC5yb3VuZCh0aGlzLmhhbmVWeCksXG4gICAgICAgIHZ5OiBNYXRoLnJvdW5kKHRoaXMuaGFuZVZ5KSxcbiAgICAgICAgYWN0aXZlOiB0aGlzLmhhbmVBY3RpdmUsXG4gICAgICB9LFxuICAgIH07XG4gIH1cblxuICBwcml2YXRlIHJlZ2lzdGVyV2luZG93SGFuZGxlKCk6IHZvaWQge1xuICAgIGNvbnN0IHNlbGYgPSB0aGlzO1xuICAgIHdpbmRvdy5nYW1lID0ge1xuICAgICAgZ2V0IHN0YXRlKCk6IEdhbWVTdGF0ZVNuYXBzaG90IHtcbiAgICAgICAgcmV0dXJuIHNlbGYuZ2V0U3RhdGVTbmFwc2hvdCgpO1xuICAgICAgfSxcbiAgICAgIHNpbShzZWNvbmRzOiBudW1iZXIpOiB2b2lkIHtcbiAgICAgICAgY29uc3Qgc3RlcHMgPSBNYXRoLm1heCgxLCBNYXRoLnJvdW5kKHNlY29uZHMgKiA2MCkpO1xuICAgICAgICBjb25zdCBkdCA9IHNlY29uZHMgLyBzdGVwcztcbiAgICAgICAgZm9yIChsZXQgaSA9IDA7IGkgPCBzdGVwczsgaSsrKSB7XG4gICAgICAgICAgc2VsZi5zdGVwU2ltdWxhdGlvbihkdCk7XG4gICAgICAgIH1cbiAgICAgIH0sXG4gICAgICBwYXVzZSgpOiB2b2lkIHtcbiAgICAgICAgc2VsZi5wYXVzZWQgPSB0cnVlO1xuICAgICAgfSxcbiAgICAgIHJlc3VtZSgpOiB2b2lkIHtcbiAgICAgICAgc2VsZi5wYXVzZWQgPSBmYWxzZTtcbiAgICAgIH0sXG4gICAgICBzdGFydE1hdGNoKCk6IHZvaWQge1xuICAgICAgICBzZWxmLnN0YXJ0TWF0Y2goKTtcbiAgICAgIH0sXG4gICAgICBzZXREaWZmaWN1bHR5KGRpZmY6IERpZmZpY3VsdHkpOiB2b2lkIHtcbiAgICAgICAgc2VsZi5zZXREaWZmaWN1bHR5KGRpZmYpO1xuICAgICAgfSxcbiAgICAgIGZvcmNlUm91bmRFbmQobG9zZXI6IFNpZGUpOiB2b2lkIHtcbiAgICAgICAgc2VsZi5maW5pc2hSb3VuZChsb3Nlcik7XG4gICAgICB9LFxuICAgIH07XG4gIH1cbn1cbiIsICJpbXBvcnQgUGhhc2VyIGZyb20gJ3BoYXNlcic7XG5pbXBvcnQgeyBJbnB1dE1vZGUsIFN3aW5nVHlwZSB9IGZyb20gJy4vdHlwZXMnO1xuXG5leHBvcnQgaW50ZXJmYWNlIFBsYXllcklucHV0RnJhbWUge1xuICAvKiogSG9yaXpvbnRhbCBtb3ZlbWVudCBheGlzIGluIFstMSwgMV0gZnJvbSBrZXlib2FyZCBvciBnYW1lcGFkICovXG4gIG1vdmVBeGlzOiBudW1iZXI7XG4gIC8qKiBPcHRpb25hbCB0YXJnZXQgd29ybGQgWCBmcm9tIG1vdXNlIG9yIHRvdWNoIGRyYWcgKi9cbiAgdGFyZ2V0V29ybGRYOiBudW1iZXIgfCBudWxsO1xuICAvKiogV2hpY2ggc3dpbmcgdHlwZSBpcyBjdXJyZW50bHkgYmVpbmcgaGVsZCB0byBjaGFyZ2UgKG51bGwgaWYgbm90IGhvbGRpbmcpICovXG4gIGNoYXJnZUhvbGRUeXBlOiBTd2luZ1R5cGUgfCBudWxsO1xuICAvKiogTm9uLW51bGwgb24gdGhlIGZyYW1lIGEgc3dpbmcgd2FzIHJlbGVhc2VkL3RyaWdnZXJlZCAqL1xuICBzd2luZ1JlbGVhc2VUeXBlOiBTd2luZ1R5cGUgfCBudWxsO1xuICAvKiogVHJ1ZSBvbiB0aGUgZnJhbWUgYSBjb25maXJtL3N0YXJ0IGFjdGlvbiB3YXMgdHJpZ2dlcmVkICovXG4gIGNvbmZpcm1QcmVzc2VkOiBib29sZWFuO1xuICAvKiogTGVmdC9yaWdodCBtZW51IG5hdmlnYXRpb24gcHVsc2UgKC0xLCAwLCAxKSAqL1xuICBtZW51RGlyOiAtMSB8IDAgfCAxO1xuICAvKiogQ3VycmVudGx5IGFjdGl2ZSBpbnB1dCBtb2RhbGl0eSAqL1xuICBtb2RlOiBJbnB1dE1vZGU7XG59XG5cbmV4cG9ydCBjbGFzcyBNdWx0aUlucHV0TWFuYWdlciB7XG4gIHByaXZhdGUgc2NlbmU6IFBoYXNlci5TY2VuZTtcbiAgcHJpdmF0ZSBrZXlzIToge1xuICAgIGxlZnQ6IFBoYXNlci5JbnB1dC5LZXlib2FyZC5LZXk7XG4gICAgcmlnaHQ6IFBoYXNlci5JbnB1dC5LZXlib2FyZC5LZXk7XG4gICAgYTogUGhhc2VyLklucHV0LktleWJvYXJkLktleTtcbiAgICBkOiBQaGFzZXIuSW5wdXQuS2V5Ym9hcmQuS2V5O1xuICAgIHNwYWNlOiBQaGFzZXIuSW5wdXQuS2V5Ym9hcmQuS2V5O1xuICAgIGVudGVyOiBQaGFzZXIuSW5wdXQuS2V5Ym9hcmQuS2V5O1xuICAgIHo6IFBoYXNlci5JbnB1dC5LZXlib2FyZC5LZXk7XG4gICAgeDogUGhhc2VyLklucHV0LktleWJvYXJkLktleTtcbiAgICBzaGlmdDogUGhhc2VyLklucHV0LktleWJvYXJkLktleTtcbiAgICB1cDogUGhhc2VyLklucHV0LktleWJvYXJkLktleTtcbiAgICB3OiBQaGFzZXIuSW5wdXQuS2V5Ym9hcmQuS2V5O1xuICB9O1xuXG4gIHByaXZhdGUgbW9kZTogSW5wdXRNb2RlID0gJ21vdXNlJztcbiAgcHJpdmF0ZSB0YXJnZXRXb3JsZFg6IG51bWJlciB8IG51bGwgPSBudWxsO1xuXG4gIC8vIEhvbGQvcmVsZWFzZSB0cmFja2luZyBhY3Jvc3MgYWxsIGlucHV0IG1vZGFsaXRpZXNcbiAgcHJpdmF0ZSBtb3VzZU5vcm1hbERvd24gPSBmYWxzZTtcbiAgcHJpdmF0ZSBtb3VzZVVwcGVyRG93biA9IGZhbHNlO1xuICBwcml2YXRlIGtiTm9ybWFsRG93biA9IGZhbHNlO1xuICBwcml2YXRlIGtiVXBwZXJEb3duID0gZmFsc2U7XG4gIHByaXZhdGUgdG91Y2hOb3JtYWxEb3duID0gZmFsc2U7XG4gIHByaXZhdGUgdG91Y2hVcHBlckRvd24gPSBmYWxzZTtcbiAgcHJpdmF0ZSBwYWROb3JtYWxEb3duID0gZmFsc2U7XG4gIHByaXZhdGUgcGFkVXBwZXJEb3duID0gZmFsc2U7XG5cbiAgcHJpdmF0ZSBhY3RpdmVIb2xkVHlwZTogU3dpbmdUeXBlIHwgbnVsbCA9IG51bGw7XG4gIHByaXZhdGUgcXVldWVkUmVsZWFzZVR5cGU6IFN3aW5nVHlwZSB8IG51bGwgPSBudWxsO1xuICBwcml2YXRlIGNvbmZpcm1RdWV1ZWQgPSBmYWxzZTtcbiAgcHJpdmF0ZSBtZW51RGlyUXVldWVkOiAtMSB8IDAgfCAxID0gMDtcblxuICAvLyBHYW1lcGFkIHByZXZpb3VzIGJ1dHRvbiBzdGF0ZSBmb3IgZWRnZSBkZXRlY3Rpb25cbiAgcHJpdmF0ZSBwcmV2UGFkQ29uZmlybSA9IGZhbHNlO1xuICBwcml2YXRlIHByZXZQYWRNZW51RGlyOiAtMSB8IDAgfCAxID0gMDtcblxuICAvLyBUb3VjaCBkcmFnIC8gc3dpcGUgdHJhY2tpbmdcbiAgcHJpdmF0ZSBhY3RpdmVUb3VjaElkOiBudW1iZXIgfCBudWxsID0gbnVsbDtcbiAgcHJpdmF0ZSB0b3VjaFN0YXJ0WCA9IDA7XG4gIHByaXZhdGUgdG91Y2hTdGFydFkgPSAwO1xuICBwcml2YXRlIHRvdWNoTW92ZWQgPSBmYWxzZTtcbiAgcHJpdmF0ZSB0b3VjaFN3aXBlZFVwID0gZmFsc2U7XG4gIHByaXZhdGUgdG91Y2hSaWdodFpvbmVJZDogbnVtYmVyIHwgbnVsbCA9IG51bGw7XG5cbiAgLy8gQ2FsbGJhY2tzXG4gIHByaXZhdGUgb25HZXN0dXJlOiAoKSA9PiB2b2lkO1xuICBwcml2YXRlIGlzSHVkUG9pbnQ6IChzY3JlZW5YOiBudW1iZXIsIHNjcmVlblk6IG51bWJlcikgPT4gYm9vbGVhbjtcbiAgcHJpdmF0ZSBzY3JlZW5Ub1dvcmxkWDogKHNjcmVlblg6IG51bWJlcikgPT4gbnVtYmVyO1xuXG4gIGNvbnN0cnVjdG9yKFxuICAgIHNjZW5lOiBQaGFzZXIuU2NlbmUsXG4gICAgb25HZXN0dXJlOiAoKSA9PiB2b2lkLFxuICAgIGlzSHVkUG9pbnQ6IChzY3JlZW5YOiBudW1iZXIsIHNjcmVlblk6IG51bWJlcikgPT4gYm9vbGVhbixcbiAgICBzY3JlZW5Ub1dvcmxkWDogKHNjcmVlblg6IG51bWJlcikgPT4gbnVtYmVyXG4gICkge1xuICAgIHRoaXMuc2NlbmUgPSBzY2VuZTtcbiAgICB0aGlzLm9uR2VzdHVyZSA9IG9uR2VzdHVyZTtcbiAgICB0aGlzLmlzSHVkUG9pbnQgPSBpc0h1ZFBvaW50O1xuICAgIHRoaXMuc2NyZWVuVG9Xb3JsZFggPSBzY3JlZW5Ub1dvcmxkWDtcblxuICAgIGlmICh3aW5kb3cubWF0Y2hNZWRpYT8uKCcocG9pbnRlcjogY29hcnNlKScpLm1hdGNoZXMpIHtcbiAgICAgIHRoaXMubW9kZSA9ICd0b3VjaCc7XG4gICAgfVxuXG4gICAgLy8gRGlzYWJsZSBicm93c2VyIGNvbnRleHQgbWVudSB2aWEgUGhhc2VyIGFzIHdlbGxcbiAgICB0aGlzLnNjZW5lLmlucHV0Lm1vdXNlPy5kaXNhYmxlQ29udGV4dE1lbnUoKTtcblxuICAgIHRoaXMuYmluZEtleWJvYXJkKCk7XG4gICAgdGhpcy5iaW5kUG9pbnRlcigpO1xuICB9XG5cbiAgcHJpdmF0ZSBiaW5kS2V5Ym9hcmQoKTogdm9pZCB7XG4gICAgY29uc3Qga2IgPSB0aGlzLnNjZW5lLmlucHV0LmtleWJvYXJkO1xuICAgIGlmICgha2IpIHJldHVybjtcbiAgICB0aGlzLmtleXMgPSB7XG4gICAgICBsZWZ0OiBrYi5hZGRLZXkoUGhhc2VyLklucHV0LktleWJvYXJkLktleUNvZGVzLkxFRlQpLFxuICAgICAgcmlnaHQ6IGtiLmFkZEtleShQaGFzZXIuSW5wdXQuS2V5Ym9hcmQuS2V5Q29kZXMuUklHSFQpLFxuICAgICAgYToga2IuYWRkS2V5KFBoYXNlci5JbnB1dC5LZXlib2FyZC5LZXlDb2Rlcy5BKSxcbiAgICAgIGQ6IGtiLmFkZEtleShQaGFzZXIuSW5wdXQuS2V5Ym9hcmQuS2V5Q29kZXMuRCksXG4gICAgICBzcGFjZToga2IuYWRkS2V5KFBoYXNlci5JbnB1dC5LZXlib2FyZC5LZXlDb2Rlcy5TUEFDRSksXG4gICAgICBlbnRlcjoga2IuYWRkS2V5KFBoYXNlci5JbnB1dC5LZXlib2FyZC5LZXlDb2Rlcy5FTlRFUiksXG4gICAgICB6OiBrYi5hZGRLZXkoUGhhc2VyLklucHV0LktleWJvYXJkLktleUNvZGVzLlopLFxuICAgICAgeDoga2IuYWRkS2V5KFBoYXNlci5JbnB1dC5LZXlib2FyZC5LZXlDb2Rlcy5YKSxcbiAgICAgIHNoaWZ0OiBrYi5hZGRLZXkoUGhhc2VyLklucHV0LktleWJvYXJkLktleUNvZGVzLlNISUZUKSxcbiAgICAgIHVwOiBrYi5hZGRLZXkoUGhhc2VyLklucHV0LktleWJvYXJkLktleUNvZGVzLlVQKSxcbiAgICAgIHc6IGtiLmFkZEtleShQaGFzZXIuSW5wdXQuS2V5Ym9hcmQuS2V5Q29kZXMuVyksXG4gICAgfTtcblxuICAgIGtiLm9uKCdrZXlkb3duJywgKGV2OiBLZXlib2FyZEV2ZW50KSA9PiB7XG4gICAgICBpZiAoZXYucmVwZWF0KSByZXR1cm47XG4gICAgICB0aGlzLm9uR2VzdHVyZSgpO1xuICAgICAgY29uc3QgY29kZSA9IGV2LmNvZGU7XG4gICAgICBpZiAoY29kZSA9PT0gJ0Fycm93TGVmdCcgfHwgY29kZSA9PT0gJ0tleUEnKSB7XG4gICAgICAgIHRoaXMubW9kZSA9ICdrZXlib2FyZCc7XG4gICAgICAgIHRoaXMudGFyZ2V0V29ybGRYID0gbnVsbDtcbiAgICAgICAgdGhpcy5tZW51RGlyUXVldWVkID0gLTE7XG4gICAgICB9IGVsc2UgaWYgKGNvZGUgPT09ICdBcnJvd1JpZ2h0JyB8fCBjb2RlID09PSAnS2V5RCcpIHtcbiAgICAgICAgdGhpcy5tb2RlID0gJ2tleWJvYXJkJztcbiAgICAgICAgdGhpcy50YXJnZXRXb3JsZFggPSBudWxsO1xuICAgICAgICB0aGlzLm1lbnVEaXJRdWV1ZWQgPSAxO1xuICAgICAgfVxuXG4gICAgICBpZiAoY29kZSA9PT0gJ1NwYWNlJyB8fCBjb2RlID09PSAnRW50ZXInIHx8IGNvZGUgPT09ICdLZXlaJykge1xuICAgICAgICB0aGlzLm1vZGUgPSAna2V5Ym9hcmQnO1xuICAgICAgICB0aGlzLmtiTm9ybWFsRG93biA9IHRydWU7XG4gICAgICAgIHRoaXMuYWN0aXZlSG9sZFR5cGUgPSAnbm9ybWFsJztcbiAgICAgICAgdGhpcy5jb25maXJtUXVldWVkID0gdHJ1ZTtcbiAgICAgIH0gZWxzZSBpZiAoXG4gICAgICAgIGNvZGUgPT09ICdLZXlYJyB8fFxuICAgICAgICBjb2RlID09PSAnU2hpZnRMZWZ0JyB8fFxuICAgICAgICBjb2RlID09PSAnU2hpZnRSaWdodCcgfHxcbiAgICAgICAgY29kZSA9PT0gJ0Fycm93VXAnIHx8XG4gICAgICAgIGNvZGUgPT09ICdLZXlXJ1xuICAgICAgKSB7XG4gICAgICAgIHRoaXMubW9kZSA9ICdrZXlib2FyZCc7XG4gICAgICAgIHRoaXMua2JVcHBlckRvd24gPSB0cnVlO1xuICAgICAgICB0aGlzLmFjdGl2ZUhvbGRUeXBlID0gJ3VwcGVyJztcbiAgICAgIH1cbiAgICB9KTtcblxuICAgIGtiLm9uKCdrZXl1cCcsIChldjogS2V5Ym9hcmRFdmVudCkgPT4ge1xuICAgICAgY29uc3QgY29kZSA9IGV2LmNvZGU7XG4gICAgICBpZiAoY29kZSA9PT0gJ1NwYWNlJyB8fCBjb2RlID09PSAnRW50ZXInIHx8IGNvZGUgPT09ICdLZXlaJykge1xuICAgICAgICBpZiAodGhpcy5rYk5vcm1hbERvd24pIHtcbiAgICAgICAgICB0aGlzLmtiTm9ybWFsRG93biA9IGZhbHNlO1xuICAgICAgICAgIHRoaXMucmVsZWFzZUhvbGQoJ25vcm1hbCcpO1xuICAgICAgICB9XG4gICAgICB9IGVsc2UgaWYgKFxuICAgICAgICBjb2RlID09PSAnS2V5WCcgfHxcbiAgICAgICAgY29kZSA9PT0gJ1NoaWZ0TGVmdCcgfHxcbiAgICAgICAgY29kZSA9PT0gJ1NoaWZ0UmlnaHQnIHx8XG4gICAgICAgIGNvZGUgPT09ICdBcnJvd1VwJyB8fFxuICAgICAgICBjb2RlID09PSAnS2V5VydcbiAgICAgICkge1xuICAgICAgICBpZiAodGhpcy5rYlVwcGVyRG93bikge1xuICAgICAgICAgIHRoaXMua2JVcHBlckRvd24gPSBmYWxzZTtcbiAgICAgICAgICB0aGlzLnJlbGVhc2VIb2xkKCd1cHBlcicpO1xuICAgICAgICB9XG4gICAgICB9XG4gICAgfSk7XG4gIH1cblxuICBwcml2YXRlIGJpbmRQb2ludGVyKCk6IHZvaWQge1xuICAgIHRoaXMuc2NlbmUuaW5wdXQub24oJ3BvaW50ZXJtb3ZlJywgKHA6IFBoYXNlci5JbnB1dC5Qb2ludGVyKSA9PiB7XG4gICAgICBpZiAocC53YXNUb3VjaCkge1xuICAgICAgICBpZiAodGhpcy5hY3RpdmVUb3VjaElkID09PSBwLmlkICYmIHAuaXNEb3duKSB7XG4gICAgICAgICAgdGhpcy5tb2RlID0gJ3RvdWNoJztcbiAgICAgICAgICBjb25zdCBkeCA9IHAueCAtIHRoaXMudG91Y2hTdGFydFg7XG4gICAgICAgICAgY29uc3QgZHkgPSBwLnkgLSB0aGlzLnRvdWNoU3RhcnRZO1xuICAgICAgICAgIGlmIChNYXRoLmh5cG90KGR4LCBkeSkgPiAxNCkge1xuICAgICAgICAgICAgdGhpcy50b3VjaE1vdmVkID0gdHJ1ZTtcbiAgICAgICAgICB9XG4gICAgICAgICAgLy8gVXB3YXJkIHN3aXBlIHRyaWdnZXJzIGFuIHVwcGVyY3V0IGxvYiFcbiAgICAgICAgICBpZiAoIXRoaXMudG91Y2hTd2lwZWRVcCAmJiBkeSA8IC00NCAmJiBNYXRoLmFicyhkeSkgPiBNYXRoLmFicyhkeCkgKiAxLjE1KSB7XG4gICAgICAgICAgICB0aGlzLnRvdWNoU3dpcGVkVXAgPSB0cnVlO1xuICAgICAgICAgICAgdGhpcy5xdWV1ZWRSZWxlYXNlVHlwZSA9ICd1cHBlcic7XG4gICAgICAgICAgfVxuICAgICAgICAgIHRoaXMudGFyZ2V0V29ybGRYID0gdGhpcy5zY3JlZW5Ub1dvcmxkWChwLngpO1xuICAgICAgICB9XG4gICAgICB9IGVsc2Uge1xuICAgICAgICB0aGlzLm1vZGUgPSAnbW91c2UnO1xuICAgICAgICB0aGlzLnRhcmdldFdvcmxkWCA9IHRoaXMuc2NyZWVuVG9Xb3JsZFgocC54KTtcbiAgICAgIH1cbiAgICB9KTtcblxuICAgIHRoaXMuc2NlbmUuaW5wdXQub24oJ3BvaW50ZXJkb3duJywgKHA6IFBoYXNlci5JbnB1dC5Qb2ludGVyKSA9PiB7XG4gICAgICB0aGlzLm9uR2VzdHVyZSgpO1xuICAgICAgaWYgKHRoaXMuaXNIdWRQb2ludChwLngsIHAueSkpIHJldHVybjtcblxuICAgICAgaWYgKHAud2FzVG91Y2gpIHtcbiAgICAgICAgdGhpcy5tb2RlID0gJ3RvdWNoJztcbiAgICAgICAgaWYgKHAueCA8IHRoaXMuc2NlbmUuc2NhbGUud2lkdGggKiAwLjY1KSB7XG4gICAgICAgICAgdGhpcy5hY3RpdmVUb3VjaElkID0gcC5pZDtcbiAgICAgICAgICB0aGlzLnRvdWNoU3RhcnRYID0gcC54O1xuICAgICAgICAgIHRoaXMudG91Y2hTdGFydFkgPSBwLnk7XG4gICAgICAgICAgdGhpcy50b3VjaE1vdmVkID0gZmFsc2U7XG4gICAgICAgICAgdGhpcy50b3VjaFN3aXBlZFVwID0gZmFsc2U7XG4gICAgICAgICAgdGhpcy50YXJnZXRXb3JsZFggPSB0aGlzLnNjcmVlblRvV29ybGRYKHAueCk7XG4gICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgLy8gUmlnaHQgem9uZSBob2xkLXRvLWNoYXJnZSBub3JtYWwgc3dpbmdcbiAgICAgICAgICB0aGlzLnRvdWNoUmlnaHRab25lSWQgPSBwLmlkO1xuICAgICAgICAgIHRoaXMudG91Y2hOb3JtYWxEb3duID0gdHJ1ZTtcbiAgICAgICAgICB0aGlzLmFjdGl2ZUhvbGRUeXBlID0gJ25vcm1hbCc7XG4gICAgICAgIH1cbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIHRoaXMubW9kZSA9ICdtb3VzZSc7XG4gICAgICAgIHRoaXMudGFyZ2V0V29ybGRYID0gdGhpcy5zY3JlZW5Ub1dvcmxkWChwLngpO1xuICAgICAgICBpZiAocC5yaWdodEJ1dHRvbkRvd24oKSkge1xuICAgICAgICAgIHRoaXMubW91c2VVcHBlckRvd24gPSB0cnVlO1xuICAgICAgICAgIHRoaXMuYWN0aXZlSG9sZFR5cGUgPSAndXBwZXInO1xuICAgICAgICB9IGVsc2UgaWYgKHAubGVmdEJ1dHRvbkRvd24oKSkge1xuICAgICAgICAgIHRoaXMubW91c2VOb3JtYWxEb3duID0gdHJ1ZTtcbiAgICAgICAgICB0aGlzLmFjdGl2ZUhvbGRUeXBlID0gJ25vcm1hbCc7XG4gICAgICAgIH1cbiAgICAgIH1cbiAgICB9KTtcblxuICAgIHRoaXMuc2NlbmUuaW5wdXQub24oJ3BvaW50ZXJ1cCcsIChwOiBQaGFzZXIuSW5wdXQuUG9pbnRlcikgPT4ge1xuICAgICAgaWYgKHAud2FzVG91Y2gpIHtcbiAgICAgICAgaWYgKHRoaXMuYWN0aXZlVG91Y2hJZCA9PT0gcC5pZCkge1xuICAgICAgICAgIGlmICghdGhpcy50b3VjaE1vdmVkICYmICF0aGlzLnRvdWNoU3dpcGVkVXAgJiYgIXRoaXMuaXNIdWRQb2ludChwLngsIHAueSkpIHtcbiAgICAgICAgICAgIHRoaXMucXVldWVkUmVsZWFzZVR5cGUgPSAnbm9ybWFsJztcbiAgICAgICAgICB9XG4gICAgICAgICAgdGhpcy5hY3RpdmVUb3VjaElkID0gbnVsbDtcbiAgICAgICAgfVxuICAgICAgICBpZiAodGhpcy50b3VjaFJpZ2h0Wm9uZUlkID09PSBwLmlkKSB7XG4gICAgICAgICAgdGhpcy50b3VjaFJpZ2h0Wm9uZUlkID0gbnVsbDtcbiAgICAgICAgICBpZiAodGhpcy50b3VjaE5vcm1hbERvd24pIHtcbiAgICAgICAgICAgIHRoaXMudG91Y2hOb3JtYWxEb3duID0gZmFsc2U7XG4gICAgICAgICAgICB0aGlzLnJlbGVhc2VIb2xkKCdub3JtYWwnKTtcbiAgICAgICAgICB9XG4gICAgICAgIH1cbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIC8vIEJ1dHRvbiAyID0gcmlnaHQgYnV0dG9uLCBidXR0b24gMCA9IGxlZnQgYnV0dG9uXG4gICAgICAgIGlmIChwLmJ1dHRvbiA9PT0gMiAmJiB0aGlzLm1vdXNlVXBwZXJEb3duKSB7XG4gICAgICAgICAgdGhpcy5tb3VzZVVwcGVyRG93biA9IGZhbHNlO1xuICAgICAgICAgIHRoaXMucmVsZWFzZUhvbGQoJ3VwcGVyJyk7XG4gICAgICAgIH0gZWxzZSBpZiAocC5idXR0b24gPT09IDAgJiYgdGhpcy5tb3VzZU5vcm1hbERvd24pIHtcbiAgICAgICAgICB0aGlzLm1vdXNlTm9ybWFsRG93biA9IGZhbHNlO1xuICAgICAgICAgIHRoaXMucmVsZWFzZUhvbGQoJ25vcm1hbCcpO1xuICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgIC8vIEZhbGxiYWNrIGlmIGJ1dHRvbiBjb2RlIHdhc24ndCBwcmVzZXJ2ZWRcbiAgICAgICAgICBpZiAodGhpcy5tb3VzZVVwcGVyRG93biAmJiAhcC5yaWdodEJ1dHRvbkRvd24oKSkge1xuICAgICAgICAgICAgdGhpcy5tb3VzZVVwcGVyRG93biA9IGZhbHNlO1xuICAgICAgICAgICAgdGhpcy5yZWxlYXNlSG9sZCgndXBwZXInKTtcbiAgICAgICAgICB9XG4gICAgICAgICAgaWYgKHRoaXMubW91c2VOb3JtYWxEb3duICYmICFwLmxlZnRCdXR0b25Eb3duKCkpIHtcbiAgICAgICAgICAgIHRoaXMubW91c2VOb3JtYWxEb3duID0gZmFsc2U7XG4gICAgICAgICAgICB0aGlzLnJlbGVhc2VIb2xkKCdub3JtYWwnKTtcbiAgICAgICAgICB9XG4gICAgICAgIH1cbiAgICAgIH1cbiAgICB9KTtcbiAgfVxuXG4gIHByaXZhdGUgcmVsZWFzZUhvbGQodHlwZTogU3dpbmdUeXBlKTogdm9pZCB7XG4gICAgdGhpcy5xdWV1ZWRSZWxlYXNlVHlwZSA9IHR5cGU7XG4gICAgaWYgKHRoaXMuYWN0aXZlSG9sZFR5cGUgPT09IHR5cGUpIHtcbiAgICAgIC8vIENoZWNrIGlmIHRoZSBvdGhlciB0eXBlIGlzIHN0aWxsIGhlbGRcbiAgICAgIGNvbnN0IG90aGVyOiBTd2luZ1R5cGUgPSB0eXBlID09PSAnbm9ybWFsJyA/ICd1cHBlcicgOiAnbm9ybWFsJztcbiAgICAgIHRoaXMuYWN0aXZlSG9sZFR5cGUgPSB0aGlzLmlzVHlwZUhlbGQob3RoZXIpID8gb3RoZXIgOiBudWxsO1xuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgaXNUeXBlSGVsZCh0eXBlOiBTd2luZ1R5cGUpOiBib29sZWFuIHtcbiAgICBpZiAodHlwZSA9PT0gJ25vcm1hbCcpIHtcbiAgICAgIHJldHVybiB0aGlzLm1vdXNlTm9ybWFsRG93biB8fCB0aGlzLmtiTm9ybWFsRG93biB8fCB0aGlzLnRvdWNoTm9ybWFsRG93biB8fCB0aGlzLnBhZE5vcm1hbERvd247XG4gICAgfVxuICAgIHJldHVybiB0aGlzLm1vdXNlVXBwZXJEb3duIHx8IHRoaXMua2JVcHBlckRvd24gfHwgdGhpcy50b3VjaFVwcGVyRG93biB8fCB0aGlzLnBhZFVwcGVyRG93bjtcbiAgfVxuXG4gIC8qKiBDYWxsZWQgYnkgZGVkaWNhdGVkIG1vYmlsZSBTd2luZyAvIFVwcGVyIGJ1dHRvbnMgKHN1cHBvcnRzIGhvbGQtdG8tY2hhcmdlICYgcmVsZWFzZSkgKi9cbiAgc3RhcnRUb3VjaEJ1dHRvbkhvbGQodHlwZTogU3dpbmdUeXBlKTogdm9pZCB7XG4gICAgdGhpcy5vbkdlc3R1cmUoKTtcbiAgICB0aGlzLm1vZGUgPSAndG91Y2gnO1xuICAgIGlmICh0eXBlID09PSAnbm9ybWFsJykge1xuICAgICAgdGhpcy50b3VjaE5vcm1hbERvd24gPSB0cnVlO1xuICAgIH0gZWxzZSB7XG4gICAgICB0aGlzLnRvdWNoVXBwZXJEb3duID0gdHJ1ZTtcbiAgICB9XG4gICAgdGhpcy5hY3RpdmVIb2xkVHlwZSA9IHR5cGU7XG4gIH1cblxuICBlbmRUb3VjaEJ1dHRvbkhvbGQodHlwZTogU3dpbmdUeXBlKTogdm9pZCB7XG4gICAgaWYgKHR5cGUgPT09ICdub3JtYWwnICYmIHRoaXMudG91Y2hOb3JtYWxEb3duKSB7XG4gICAgICB0aGlzLnRvdWNoTm9ybWFsRG93biA9IGZhbHNlO1xuICAgICAgdGhpcy5yZWxlYXNlSG9sZCgnbm9ybWFsJyk7XG4gICAgfSBlbHNlIGlmICh0eXBlID09PSAndXBwZXInICYmIHRoaXMudG91Y2hVcHBlckRvd24pIHtcbiAgICAgIHRoaXMudG91Y2hVcHBlckRvd24gPSBmYWxzZTtcbiAgICAgIHRoaXMucmVsZWFzZUhvbGQoJ3VwcGVyJyk7XG4gICAgfVxuICB9XG5cbiAgY2xlYXJIb2xkcygpOiB2b2lkIHtcbiAgICB0aGlzLm1vdXNlTm9ybWFsRG93biA9IGZhbHNlO1xuICAgIHRoaXMubW91c2VVcHBlckRvd24gPSBmYWxzZTtcbiAgICB0aGlzLmtiTm9ybWFsRG93biA9IGZhbHNlO1xuICAgIHRoaXMua2JVcHBlckRvd24gPSBmYWxzZTtcbiAgICB0aGlzLnRvdWNoTm9ybWFsRG93biA9IGZhbHNlO1xuICAgIHRoaXMudG91Y2hVcHBlckRvd24gPSBmYWxzZTtcbiAgICB0aGlzLnBhZE5vcm1hbERvd24gPSBmYWxzZTtcbiAgICB0aGlzLnBhZFVwcGVyRG93biA9IGZhbHNlO1xuICAgIHRoaXMuYWN0aXZlSG9sZFR5cGUgPSBudWxsO1xuICAgIHRoaXMucXVldWVkUmVsZWFzZVR5cGUgPSBudWxsO1xuICB9XG5cbiAgcG9sbCgpOiBQbGF5ZXJJbnB1dEZyYW1lIHtcbiAgICBsZXQgbW92ZUF4aXMgPSAwO1xuXG4gICAgLy8gMS4gS2V5Ym9hcmQgbW92ZW1lbnRcbiAgICBpZiAodGhpcy5rZXlzKSB7XG4gICAgICBpZiAodGhpcy5rZXlzLmxlZnQuaXNEb3duIHx8IHRoaXMua2V5cy5hLmlzRG93bikgbW92ZUF4aXMgLT0gMTtcbiAgICAgIGlmICh0aGlzLmtleXMucmlnaHQuaXNEb3duIHx8IHRoaXMua2V5cy5kLmlzRG93bikgbW92ZUF4aXMgKz0gMTtcbiAgICAgIGlmIChtb3ZlQXhpcyAhPT0gMCkge1xuICAgICAgICB0aGlzLm1vZGUgPSAna2V5Ym9hcmQnO1xuICAgICAgICB0aGlzLnRhcmdldFdvcmxkWCA9IG51bGw7XG4gICAgICB9XG4gICAgfVxuXG4gICAgLy8gMi4gR2FtZXBhZCBBUEkgcG9sbGluZ1xuICAgIGxldCBwYWROb3JtYWxOb3cgPSBmYWxzZTtcbiAgICBsZXQgcGFkVXBwZXJOb3cgPSBmYWxzZTtcbiAgICBsZXQgcGFkQ29uZmlybU5vdyA9IGZhbHNlO1xuICAgIGxldCBwYWRNZW51RGlyOiAtMSB8IDAgfCAxID0gMDtcblxuICAgIGNvbnN0IHBhZHMgPSBuYXZpZ2F0b3IuZ2V0R2FtZXBhZHMgPyBuYXZpZ2F0b3IuZ2V0R2FtZXBhZHMoKSA6IFtdO1xuICAgIGZvciAoY29uc3QgcGFkIG9mIHBhZHMpIHtcbiAgICAgIGlmICghcGFkKSBjb250aW51ZTtcbiAgICAgIGNvbnN0IGF4aXNYID0gcGFkLmF4ZXNbMF0gPz8gMDtcbiAgICAgIGNvbnN0IGRMZWZ0ID0gcGFkLmJ1dHRvbnNbMTRdPy5wcmVzc2VkID8/IGZhbHNlO1xuICAgICAgY29uc3QgZFJpZ2h0ID0gcGFkLmJ1dHRvbnNbMTVdPy5wcmVzc2VkID8/IGZhbHNlO1xuICAgICAgbGV0IHBhZEF4aXMgPSAwO1xuICAgICAgaWYgKE1hdGguYWJzKGF4aXNYKSA+IDAuMTgpIHBhZEF4aXMgPSBheGlzWDtcbiAgICAgIGlmIChkTGVmdCkgcGFkQXhpcyA9IC0xO1xuICAgICAgaWYgKGRSaWdodCkgcGFkQXhpcyA9IDE7XG5cbiAgICAgIGlmIChwYWRBeGlzIDwgLTAuNSkgcGFkTWVudURpciA9IC0xO1xuICAgICAgZWxzZSBpZiAocGFkQXhpcyA+IDAuNSkgcGFkTWVudURpciA9IDE7XG5cbiAgICAgIGlmIChNYXRoLmFicyhwYWRBeGlzKSA+IDAuMDEpIHtcbiAgICAgICAgbW92ZUF4aXMgPSBwYWRBeGlzO1xuICAgICAgICB0aGlzLm1vZGUgPSAnZ2FtZXBhZCc7XG4gICAgICAgIHRoaXMudGFyZ2V0V29ybGRYID0gbnVsbDtcbiAgICAgICAgdGhpcy5vbkdlc3R1cmUoKTtcbiAgICAgIH1cblxuICAgICAgLy8gTm9ybWFsIHN3aW5nOiBBICgwKSwgWCAoMiksIFJCICg1KSwgUlQgKDcpXG4gICAgICBpZiAoXG4gICAgICAgIHBhZC5idXR0b25zWzBdPy5wcmVzc2VkIHx8XG4gICAgICAgIHBhZC5idXR0b25zWzJdPy5wcmVzc2VkIHx8XG4gICAgICAgIHBhZC5idXR0b25zWzVdPy5wcmVzc2VkIHx8XG4gICAgICAgIHBhZC5idXR0b25zWzddPy5wcmVzc2VkXG4gICAgICApIHtcbiAgICAgICAgcGFkTm9ybWFsTm93ID0gdHJ1ZTtcbiAgICAgICAgdGhpcy5tb2RlID0gJ2dhbWVwYWQnO1xuICAgICAgICB0aGlzLm9uR2VzdHVyZSgpO1xuICAgICAgfVxuICAgICAgLy8gVXBwZXIgbG9iIHN3aW5nOiBCICgxKSwgWSAoMyksIExCICg0KSwgTFQgKDYpXG4gICAgICBpZiAoXG4gICAgICAgIHBhZC5idXR0b25zWzFdPy5wcmVzc2VkIHx8XG4gICAgICAgIHBhZC5idXR0b25zWzNdPy5wcmVzc2VkIHx8XG4gICAgICAgIHBhZC5idXR0b25zWzRdPy5wcmVzc2VkIHx8XG4gICAgICAgIHBhZC5idXR0b25zWzZdPy5wcmVzc2VkXG4gICAgICApIHtcbiAgICAgICAgcGFkVXBwZXJOb3cgPSB0cnVlO1xuICAgICAgICB0aGlzLm1vZGUgPSAnZ2FtZXBhZCc7XG4gICAgICAgIHRoaXMub25HZXN0dXJlKCk7XG4gICAgICB9XG4gICAgICBpZiAocGFkLmJ1dHRvbnNbMF0/LnByZXNzZWQgfHwgcGFkLmJ1dHRvbnNbOV0/LnByZXNzZWQpIHtcbiAgICAgICAgcGFkQ29uZmlybU5vdyA9IHRydWU7XG4gICAgICAgIHRoaXMubW9kZSA9ICdnYW1lcGFkJztcbiAgICAgICAgdGhpcy5vbkdlc3R1cmUoKTtcbiAgICAgIH1cbiAgICB9XG5cbiAgICAvLyBHYW1lcGFkIHByZXNzL3JlbGVhc2UgZWRnZSBkZXRlY3Rpb24gZm9yIGNoYXJnZSAmIHJlbGVhc2VcbiAgICBpZiAocGFkTm9ybWFsTm93ICYmICF0aGlzLnBhZE5vcm1hbERvd24pIHtcbiAgICAgIHRoaXMucGFkTm9ybWFsRG93biA9IHRydWU7XG4gICAgICB0aGlzLmFjdGl2ZUhvbGRUeXBlID0gJ25vcm1hbCc7XG4gICAgfSBlbHNlIGlmICghcGFkTm9ybWFsTm93ICYmIHRoaXMucGFkTm9ybWFsRG93bikge1xuICAgICAgdGhpcy5wYWROb3JtYWxEb3duID0gZmFsc2U7XG4gICAgICB0aGlzLnJlbGVhc2VIb2xkKCdub3JtYWwnKTtcbiAgICB9XG5cbiAgICBpZiAocGFkVXBwZXJOb3cgJiYgIXRoaXMucGFkVXBwZXJEb3duKSB7XG4gICAgICB0aGlzLnBhZFVwcGVyRG93biA9IHRydWU7XG4gICAgICB0aGlzLmFjdGl2ZUhvbGRUeXBlID0gJ3VwcGVyJztcbiAgICB9IGVsc2UgaWYgKCFwYWRVcHBlck5vdyAmJiB0aGlzLnBhZFVwcGVyRG93bikge1xuICAgICAgdGhpcy5wYWRVcHBlckRvd24gPSBmYWxzZTtcbiAgICAgIHRoaXMucmVsZWFzZUhvbGQoJ3VwcGVyJyk7XG4gICAgfVxuXG4gICAgaWYgKHBhZENvbmZpcm1Ob3cgJiYgIXRoaXMucHJldlBhZENvbmZpcm0pIHtcbiAgICAgIHRoaXMuY29uZmlybVF1ZXVlZCA9IHRydWU7XG4gICAgfVxuICAgIGlmIChwYWRNZW51RGlyICE9PSAwICYmIHRoaXMucHJldlBhZE1lbnVEaXIgPT09IDApIHtcbiAgICAgIHRoaXMubWVudURpclF1ZXVlZCA9IHBhZE1lbnVEaXI7XG4gICAgfVxuICAgIHRoaXMucHJldlBhZENvbmZpcm0gPSBwYWRDb25maXJtTm93O1xuICAgIHRoaXMucHJldlBhZE1lbnVEaXIgPSBwYWRNZW51RGlyO1xuXG4gICAgLy8gRW5zdXJlIGFjdGl2ZUhvbGRUeXBlIHJlZmxlY3RzIGFjdHVhbCBoZWxkIHN0YXRlXG4gICAgaWYgKHRoaXMuYWN0aXZlSG9sZFR5cGUgJiYgIXRoaXMuaXNUeXBlSGVsZCh0aGlzLmFjdGl2ZUhvbGRUeXBlKSkge1xuICAgICAgdGhpcy5hY3RpdmVIb2xkVHlwZSA9IG51bGw7XG4gICAgfVxuXG4gICAgY29uc3QgZnJhbWU6IFBsYXllcklucHV0RnJhbWUgPSB7XG4gICAgICBtb3ZlQXhpczogUGhhc2VyLk1hdGguQ2xhbXAobW92ZUF4aXMsIC0xLCAxKSxcbiAgICAgIHRhcmdldFdvcmxkWDogdGhpcy5tb2RlID09PSAnbW91c2UnIHx8IHRoaXMubW9kZSA9PT0gJ3RvdWNoJyA/IHRoaXMudGFyZ2V0V29ybGRYIDogbnVsbCxcbiAgICAgIGNoYXJnZUhvbGRUeXBlOiB0aGlzLmFjdGl2ZUhvbGRUeXBlLFxuICAgICAgc3dpbmdSZWxlYXNlVHlwZTogdGhpcy5xdWV1ZWRSZWxlYXNlVHlwZSxcbiAgICAgIGNvbmZpcm1QcmVzc2VkOiB0aGlzLmNvbmZpcm1RdWV1ZWQsXG4gICAgICBtZW51RGlyOiB0aGlzLm1lbnVEaXJRdWV1ZWQsXG4gICAgICBtb2RlOiB0aGlzLm1vZGUsXG4gICAgfTtcblxuICAgIHRoaXMucXVldWVkUmVsZWFzZVR5cGUgPSBudWxsO1xuICAgIHRoaXMuY29uZmlybVF1ZXVlZCA9IGZhbHNlO1xuICAgIHRoaXMubWVudURpclF1ZXVlZCA9IDA7XG4gICAgcmV0dXJuIGZyYW1lO1xuICB9XG5cbiAgZ2V0TW9kZSgpOiBJbnB1dE1vZGUge1xuICAgIHJldHVybiB0aGlzLm1vZGU7XG4gIH1cblxuICByZXNldFBvaW50ZXJUYXJnZXQoKTogdm9pZCB7XG4gICAgdGhpcy50YXJnZXRXb3JsZFggPSBudWxsO1xuICB9XG59XG4iLCAiaW1wb3J0IFBoYXNlciBmcm9tICdwaGFzZXInO1xuaW1wb3J0IHsgU2NyaWJibGVUeXBlIH0gZnJvbSAnLi90eXBlcyc7XG5cbmV4cG9ydCBpbnRlcmZhY2UgUG9pbnQyRCB7XG4gIHg6IG51bWJlcjtcbiAgeTogbnVtYmVyO1xufVxuXG5leHBvcnQgaW50ZXJmYWNlIFN0cm9rZVBhdGgge1xuICBwb2ludHM6IFBvaW50MkRbXTtcbiAgd2lkdGhSYXRpbzogbnVtYmVyOyAvLyByZWxhdGl2ZSB0byBmYWNlUmFkaXVzXG59XG5cbi8qKlxuICogR2VuZXJhdGVzIG5vcm1hbGl6ZWQgc3Ryb2tlIHBhdGhzIGluIFstMSwgMV0gZmFjZSBzcGFjZVxuICogd2hlcmUgKDAsIDApIGlzIHRoZSBjZW50ZXIgb2YgdGhlIGNoYXJhY3RlcidzIGZhY2UgKGJyaWRnZSBvZiBub3NlIC8gYmV0d2VlbiBleWVzKVxuICogYW5kIDEuMCBpcyB0aGUgYXBwcm94aW1hdGUgaGFsZi13aWR0aCBvZiB0aGUgZmFjZS5cbiAqL1xuZnVuY3Rpb24gYnVpbGRTY3JpYmJsZVBhdGhzKHR5cGU6IFNjcmliYmxlVHlwZSk6IFN0cm9rZVBhdGhbXSB7XG4gIGNvbnN0IHBhdGhzOiBTdHJva2VQYXRoW10gPSBbXTtcblxuICBpZiAodHlwZSA9PT0gJ2NoZWVrcycpIHtcbiAgICAvLyBMZWZ0IGFuZCByaWdodCBzcGlyYWwgc3dpcmxzIG9uIGNoZWVrc1xuICAgIGNvbnN0IGNlbnRlcnM6IFBvaW50MkRbXSA9IFtcbiAgICAgIHsgeDogLTAuNDQsIHk6IDAuMjQgfSxcbiAgICAgIHsgeDogMC40NCwgeTogMC4yNCB9LFxuICAgIF07XG4gICAgZm9yIChjb25zdCBjIG9mIGNlbnRlcnMpIHtcbiAgICAgIGNvbnN0IHB0czogUG9pbnQyRFtdID0gW107XG4gICAgICBjb25zdCBzdGVwcyA9IDI4O1xuICAgICAgZm9yIChsZXQgaSA9IDA7IGkgPD0gc3RlcHM7IGkrKykge1xuICAgICAgICBjb25zdCB0ID0gaSAvIHN0ZXBzO1xuICAgICAgICBjb25zdCBhbmdsZSA9IHQgKiBNYXRoLlBJICogNC40O1xuICAgICAgICBjb25zdCByID0gMC4wMyArIHQgKiAwLjE2O1xuICAgICAgICBwdHMucHVzaCh7XG4gICAgICAgICAgeDogYy54ICsgTWF0aC5jb3MoYW5nbGUpICogcixcbiAgICAgICAgICB5OiBjLnkgKyBNYXRoLnNpbihhbmdsZSkgKiByLFxuICAgICAgICB9KTtcbiAgICAgIH1cbiAgICAgIHBhdGhzLnB1c2goeyBwb2ludHM6IHB0cywgd2lkdGhSYXRpbzogMC4wNjUgfSk7XG4gICAgfVxuICB9IGVsc2UgaWYgKHR5cGUgPT09ICdtdXN0YWNoZScpIHtcbiAgICAvLyBDbGFzc2ljIGN1cmxlZCBoYW5kbGViYXIgbXVzdGFjaGUgdW5kZXIgbm9zZVxuICAgIGNvbnN0IGxlZnRQdHM6IFBvaW50MkRbXSA9IFtdO1xuICAgIGNvbnN0IHJpZ2h0UHRzOiBQb2ludDJEW10gPSBbXTtcbiAgICBjb25zdCBzdGVwcyA9IDIwO1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDw9IHN0ZXBzOyBpKyspIHtcbiAgICAgIGNvbnN0IHQgPSBpIC8gc3RlcHM7XG4gICAgICBjb25zdCB4ID0gLTAuMDIgLSB0ICogMC40NDtcbiAgICAgIGNvbnN0IGN1cmwgPSB0ID4gMC43MiA/IE1hdGguc2luKCgodCAtIDAuNzIpIC8gMC4yOCkgKiBNYXRoLlBJKSAqIC0wLjE0IDogMDtcbiAgICAgIGNvbnN0IHkgPSAwLjM0ICsgTWF0aC5zaW4odCAqIE1hdGguUEkgKiAwLjg1KSAqIDAuMDcgKyBjdXJsO1xuICAgICAgbGVmdFB0cy5wdXNoKHsgeCwgeSB9KTtcbiAgICB9XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPD0gc3RlcHM7IGkrKykge1xuICAgICAgY29uc3QgdCA9IGkgLyBzdGVwcztcbiAgICAgIGNvbnN0IHggPSAwLjAyICsgdCAqIDAuNDQ7XG4gICAgICBjb25zdCBjdXJsID0gdCA+IDAuNzIgPyBNYXRoLnNpbigoKHQgLSAwLjcyKSAvIDAuMjgpICogTWF0aC5QSSkgKiAtMC4xNCA6IDA7XG4gICAgICBjb25zdCB5ID0gMC4zNCArIE1hdGguc2luKHQgKiBNYXRoLlBJICogMC44NSkgKiAwLjA3ICsgY3VybDtcbiAgICAgIHJpZ2h0UHRzLnB1c2goeyB4LCB5IH0pO1xuICAgIH1cbiAgICBwYXRocy5wdXNoKHsgcG9pbnRzOiBsZWZ0UHRzLCB3aWR0aFJhdGlvOiAwLjA5NSB9KTtcbiAgICBwYXRocy5wdXNoKHsgcG9pbnRzOiByaWdodFB0cywgd2lkdGhSYXRpbzogMC4wOTUgfSk7XG4gIH0gZWxzZSBpZiAodHlwZSA9PT0gJ2dsYXNzZXMnKSB7XG4gICAgLy8gTGVmdCBsZW5zIGNpcmNsZSwgcmlnaHQgbGVucyBjaXJjbGUsIGFuZCBicmlkZ2VcbiAgICBjb25zdCBleWVZID0gLTAuMDM7XG4gICAgY29uc3QgZXllT2Zmc2V0WCA9IDAuMzE7XG4gICAgY29uc3QgciA9IDAuMjM7XG4gICAgZm9yIChjb25zdCBkaXIgb2YgWy0xLCAxXSkge1xuICAgICAgY29uc3QgcHRzOiBQb2ludDJEW10gPSBbXTtcbiAgICAgIGNvbnN0IHN0ZXBzID0gMjY7XG4gICAgICBmb3IgKGxldCBpID0gMDsgaSA8PSBzdGVwczsgaSsrKSB7XG4gICAgICAgIGNvbnN0IGEgPSAoaSAvIHN0ZXBzKSAqIE1hdGguUEkgKiAyO1xuICAgICAgICBwdHMucHVzaCh7XG4gICAgICAgICAgeDogZGlyICogZXllT2Zmc2V0WCArIE1hdGguY29zKGEpICogcixcbiAgICAgICAgICB5OiBleWVZICsgTWF0aC5zaW4oYSkgKiByICogMC45MixcbiAgICAgICAgfSk7XG4gICAgICB9XG4gICAgICBwYXRocy5wdXNoKHsgcG9pbnRzOiBwdHMsIHdpZHRoUmF0aW86IDAuMDcgfSk7XG4gICAgfVxuICAgIC8vIEJyaWRnZVxuICAgIHBhdGhzLnB1c2goe1xuICAgICAgcG9pbnRzOiBbXG4gICAgICAgIHsgeDogLTAuMDksIHk6IGV5ZVkgLSAwLjAxIH0sXG4gICAgICAgIHsgeDogMC4wLCB5OiBleWVZIC0gMC4wNCB9LFxuICAgICAgICB7IHg6IDAuMDksIHk6IGV5ZVkgLSAwLjAxIH0sXG4gICAgICBdLFxuICAgICAgd2lkdGhSYXRpbzogMC4wNyxcbiAgICB9KTtcbiAgfSBlbHNlIGlmICh0eXBlID09PSAnZXllYnJvd3MnKSB7XG4gICAgLy8gU3VwZXIgdGhpY2sgaHVtb3JvdXMgY2FsbGlncmFwaHkgZXllYnJvd3NcbiAgICBwYXRocy5wdXNoKHtcbiAgICAgIHBvaW50czogW1xuICAgICAgICB7IHg6IC0wLjUyLCB5OiAtMC4yNyB9LFxuICAgICAgICB7IHg6IC0wLjMyLCB5OiAtMC4zNSB9LFxuICAgICAgICB7IHg6IC0wLjExLCB5OiAtMC4yNSB9LFxuICAgICAgXSxcbiAgICAgIHdpZHRoUmF0aW86IDAuMTMsXG4gICAgfSk7XG4gICAgcGF0aHMucHVzaCh7XG4gICAgICBwb2ludHM6IFtcbiAgICAgICAgeyB4OiAwLjExLCB5OiAtMC4yNSB9LFxuICAgICAgICB7IHg6IDAuMzIsIHk6IC0wLjM1IH0sXG4gICAgICAgIHsgeDogMC41MiwgeTogLTAuMjcgfSxcbiAgICAgIF0sXG4gICAgICB3aWR0aFJhdGlvOiAwLjEzLFxuICAgIH0pO1xuICB9IGVsc2UgaWYgKHR5cGUgPT09ICd4X21hcmsnKSB7XG4gICAgLy8gQm9sZCBYIG1hcmsgb24gZm9yZWhlYWQgKyBwbGF5ZnVsIGluayBkb3Qgb24gY2hpblxuICAgIHBhdGhzLnB1c2goe1xuICAgICAgcG9pbnRzOiBbXG4gICAgICAgIHsgeDogLTAuMiwgeTogLTAuNjYgfSxcbiAgICAgICAgeyB4OiAwLjAsIHk6IC0wLjUyIH0sXG4gICAgICAgIHsgeDogMC4yLCB5OiAtMC4zOCB9LFxuICAgICAgXSxcbiAgICAgIHdpZHRoUmF0aW86IDAuMTEsXG4gICAgfSk7XG4gICAgcGF0aHMucHVzaCh7XG4gICAgICBwb2ludHM6IFtcbiAgICAgICAgeyB4OiAwLjIsIHk6IC0wLjY2IH0sXG4gICAgICAgIHsgeDogMC4wLCB5OiAtMC41MiB9LFxuICAgICAgICB7IHg6IC0wLjIsIHk6IC0wLjM4IH0sXG4gICAgICBdLFxuICAgICAgd2lkdGhSYXRpbzogMC4xMSxcbiAgICB9KTtcbiAgICAvLyBDb21lZGljIGNoaW4gaW5rIHNwb3RcbiAgICBwYXRocy5wdXNoKHtcbiAgICAgIHBvaW50czogW1xuICAgICAgICB7IHg6IC0wLjAzLCB5OiAwLjY1IH0sXG4gICAgICAgIHsgeDogMC4wMywgeTogMC42NSB9LFxuICAgICAgXSxcbiAgICAgIHdpZHRoUmF0aW86IDAuMTEsXG4gICAgfSk7XG4gIH1cblxuICByZXR1cm4gcGF0aHM7XG59XG5cbmNvbnN0IFBBVEhfQ0FDSEUgPSBuZXcgTWFwPFNjcmliYmxlVHlwZSwgU3Ryb2tlUGF0aFtdPigpO1xuXG5mdW5jdGlvbiBnZXRDYWNoZWRQYXRocyh0eXBlOiBTY3JpYmJsZVR5cGUpOiBTdHJva2VQYXRoW10ge1xuICBsZXQgY2FjaGVkID0gUEFUSF9DQUNIRS5nZXQodHlwZSk7XG4gIGlmICghY2FjaGVkKSB7XG4gICAgY2FjaGVkID0gYnVpbGRTY3JpYmJsZVBhdGhzKHR5cGUpO1xuICAgIFBBVEhfQ0FDSEUuc2V0KHR5cGUsIGNhY2hlZCk7XG4gIH1cbiAgcmV0dXJuIGNhY2hlZDtcbn1cblxuLyoqXG4gKiBEcmF3cyBhIHNpbmdsZSBzdW1pLWluayBzY3JpYmJsZSBvbnRvIGEgUGhhc2VyIEdyYXBoaWNzIG9iamVjdCB3aXRoIHByb2dyZXNzIGluIFswLCAxXS5cbiAqIFJldHVybnMgdGhlIHdvcmxkL2xvY2FsIGNvb3JkaW5hdGVzIG9mIHRoZSBhY3RpdmUgYnJ1c2ggdGlwIChmb3IgYnJ1c2ggYW5pbWF0aW9uKS5cbiAqL1xuZXhwb3J0IGZ1bmN0aW9uIGRyYXdTY3JpYmJsZShcbiAgZzogUGhhc2VyLkdhbWVPYmplY3RzLkdyYXBoaWNzLFxuICB0eXBlOiBTY3JpYmJsZVR5cGUsXG4gIGNlbnRlclg6IG51bWJlcixcbiAgY2VudGVyWTogbnVtYmVyLFxuICBmYWNlUmFkaXVzOiBudW1iZXIsXG4gIHByb2dyZXNzID0gMSxcbiAgc3Ryb2tlU2NhbGUgPSAxXG4pOiBQb2ludDJEIHtcbiAgY29uc3QgcGF0aHMgPSBnZXRDYWNoZWRQYXRocyh0eXBlKTtcbiAgY29uc3QgY2xhbXBlZCA9IFBoYXNlci5NYXRoLkNsYW1wKHByb2dyZXNzLCAwLCAxKTtcblxuICAvLyBNZWFzdXJlIHRvdGFsIHNlZ21lbnQgY291bnQgZm9yIHNtb290aCBtdWx0aS1zdHJva2UgcHJvZ3Jlc3Npb25cbiAgbGV0IHRvdGFsU2VncyA9IDA7XG4gIGZvciAoY29uc3QgcCBvZiBwYXRocykge1xuICAgIHRvdGFsU2VncyArPSBNYXRoLm1heCgxLCBwLnBvaW50cy5sZW5ndGggLSAxKTtcbiAgfVxuXG4gIGNvbnN0IHRhcmdldFNlZyA9IGNsYW1wZWQgKiB0b3RhbFNlZ3M7XG4gIGxldCBzZWdBY2N1bSA9IDA7XG4gIGxldCB0aXA6IFBvaW50MkQgPSB7IHg6IGNlbnRlclgsIHk6IGNlbnRlclkgfTtcblxuICBmb3IgKGNvbnN0IHN0cm9rZSBvZiBwYXRocykge1xuICAgIGNvbnN0IHNlZ0NvdW50ID0gTWF0aC5tYXgoMSwgc3Ryb2tlLnBvaW50cy5sZW5ndGggLSAxKTtcbiAgICBjb25zdCBsb2NhbFByb2dyZXNzID0gUGhhc2VyLk1hdGguQ2xhbXAoKHRhcmdldFNlZyAtIHNlZ0FjY3VtKSAvIHNlZ0NvdW50LCAwLCAxKTtcbiAgICBzZWdBY2N1bSArPSBzZWdDb3VudDtcblxuICAgIGlmIChsb2NhbFByb2dyZXNzIDw9IDApIGNvbnRpbnVlO1xuXG4gICAgY29uc3QgbGluZVdpZHRoID0gTWF0aC5tYXgoMS4yLCBzdHJva2Uud2lkdGhSYXRpbyAqIGZhY2VSYWRpdXMgKiBzdHJva2VTY2FsZSk7XG4gICAgLy8gUmljaCBqZXQtYmxhY2sgc3VtaSBpbmsgd2l0aCBzdWJ0bGUgd2FybSBjaGFyY29hbCBkZXB0aFxuICAgIGcubGluZVN0eWxlKGxpbmVXaWR0aCwgMHgxNjEyMTQsIDAuOTQpO1xuXG4gICAgY29uc3QgZXhhY3RJZHggPSBsb2NhbFByb2dyZXNzICogc2VnQ291bnQ7XG4gICAgY29uc3QgZnVsbENvdW50ID0gTWF0aC5mbG9vcihleGFjdElkeCk7XG4gICAgY29uc3QgZnJhYyA9IGV4YWN0SWR4IC0gZnVsbENvdW50O1xuXG4gICAgZy5iZWdpblBhdGgoKTtcbiAgICBjb25zdCBwMCA9IHN0cm9rZS5wb2ludHNbMF07XG4gICAgY29uc3Qgc3RhcnRYID0gY2VudGVyWCArIHAwLnggKiBmYWNlUmFkaXVzO1xuICAgIGNvbnN0IHN0YXJ0WSA9IGNlbnRlclkgKyBwMC55ICogZmFjZVJhZGl1cztcbiAgICBnLm1vdmVUbyhzdGFydFgsIHN0YXJ0WSk7XG4gICAgdGlwID0geyB4OiBzdGFydFgsIHk6IHN0YXJ0WSB9O1xuXG4gICAgZm9yIChsZXQgaSA9IDE7IGkgPD0gZnVsbENvdW50ICYmIGkgPCBzdHJva2UucG9pbnRzLmxlbmd0aDsgaSsrKSB7XG4gICAgICBjb25zdCBweCA9IGNlbnRlclggKyBzdHJva2UucG9pbnRzW2ldLnggKiBmYWNlUmFkaXVzO1xuICAgICAgY29uc3QgcHkgPSBjZW50ZXJZICsgc3Ryb2tlLnBvaW50c1tpXS55ICogZmFjZVJhZGl1cztcbiAgICAgIGcubGluZVRvKHB4LCBweSk7XG4gICAgICB0aXAgPSB7IHg6IHB4LCB5OiBweSB9O1xuICAgIH1cblxuICAgIGlmIChmcmFjID4gMCAmJiBmdWxsQ291bnQgKyAxIDwgc3Ryb2tlLnBvaW50cy5sZW5ndGgpIHtcbiAgICAgIGNvbnN0IGEgPSBzdHJva2UucG9pbnRzW2Z1bGxDb3VudF07XG4gICAgICBjb25zdCBiID0gc3Ryb2tlLnBvaW50c1tmdWxsQ291bnQgKyAxXTtcbiAgICAgIGNvbnN0IGl4ID0gY2VudGVyWCArIFBoYXNlci5NYXRoLkxpbmVhcihhLngsIGIueCwgZnJhYykgKiBmYWNlUmFkaXVzO1xuICAgICAgY29uc3QgaXkgPSBjZW50ZXJZICsgUGhhc2VyLk1hdGguTGluZWFyKGEueSwgYi55LCBmcmFjKSAqIGZhY2VSYWRpdXM7XG4gICAgICBnLmxpbmVUbyhpeCwgaXkpO1xuICAgICAgdGlwID0geyB4OiBpeCwgeTogaXkgfTtcbiAgICB9XG5cbiAgICBnLnN0cm9rZVBhdGgoKTtcblxuICAgIC8vIFJvdW5kIGJydXNoIGNhcHMgYXQgc3RhcnQgYW5kIGFjdGl2ZSB0aXAgc28gc3Ryb2tlcyBmZWVsIHBhaW50ZWRcbiAgICBnLmZpbGxTdHlsZSgweDE2MTIxNCwgMC45NCk7XG4gICAgZy5maWxsQ2lyY2xlKHN0YXJ0WCwgc3RhcnRZLCBsaW5lV2lkdGggKiAwLjUpO1xuICAgIGcuZmlsbENpcmNsZSh0aXAueCwgdGlwLnksIGxpbmVXaWR0aCAqIDAuNDgpO1xuICB9XG5cbiAgcmV0dXJuIHRpcDtcbn1cblxuLyoqXG4gKiBEcmF3cyBhIGxpc3Qgb2YgY29tcGxldGVkIHNjcmliYmxlcyBvbnRvIGEgUGhhc2VyIEdyYXBoaWNzIG9iamVjdC5cbiAqL1xuZXhwb3J0IGZ1bmN0aW9uIGRyYXdBbGxTY3JpYmJsZXMoXG4gIGc6IFBoYXNlci5HYW1lT2JqZWN0cy5HcmFwaGljcyxcbiAgc2NyaWJibGVzOiByZWFkb25seSBTY3JpYmJsZVR5cGVbXSxcbiAgY2VudGVyWDogbnVtYmVyLFxuICBjZW50ZXJZOiBudW1iZXIsXG4gIGZhY2VSYWRpdXM6IG51bWJlcixcbiAgc3Ryb2tlU2NhbGUgPSAxXG4pOiB2b2lkIHtcbiAgZm9yIChjb25zdCBzIG9mIHNjcmliYmxlcykge1xuICAgIGRyYXdTY3JpYmJsZShnLCBzLCBjZW50ZXJYLCBjZW50ZXJZLCBmYWNlUmFkaXVzLCAxLCBzdHJva2VTY2FsZSk7XG4gIH1cbn1cbiIsICJleHBvcnQgdHlwZSBHYW1lU2NyZWVuID0gJ3RpdGxlJyB8ICdwbGF5aW5nJyB8ICdwZW5hbHR5JyB8ICdnYW1lb3Zlcic7XG5leHBvcnQgdHlwZSBTaWRlID0gJ3BsYXllcicgfCAnY3B1JztcbmV4cG9ydCB0eXBlIElucHV0TW9kZSA9ICdtb3VzZScgfCAna2V5Ym9hcmQnIHwgJ3RvdWNoJyB8ICdnYW1lcGFkJztcbmV4cG9ydCB0eXBlIEhpdFF1YWxpdHkgPSAncGVyZmVjdCcgfCAnZ29vZCc7XG5leHBvcnQgdHlwZSBEaWZmaWN1bHR5ID0gJ2Vhc3knIHwgJ25vcm1hbCcgfCAnaGFyZCc7XG5leHBvcnQgdHlwZSBTd2luZ1R5cGUgPSAnbm9ybWFsJyB8ICd1cHBlcic7XG5cbmV4cG9ydCBpbnRlcmZhY2UgRGlmZmljdWx0eUNvbmZpZyB7XG4gIGlkOiBEaWZmaWN1bHR5O1xuICBsYWJlbDogc3RyaW5nO1xuICBkZXNjOiBzdHJpbmc7XG4gIGNwdUJhc2VTcGVlZDogbnVtYmVyO1xuICBjcHVSb3VuZFNwZWVkU3RlcDogbnVtYmVyO1xuICByZWFjdGlvbk1pbjogbnVtYmVyO1xuICByZWFjdGlvbk1heDogbnVtYmVyO1xuICBiYXNlTWlzc0NoYW5jZTogbnVtYmVyO1xuICBzbWFzaE1pc3NCb251czogbnVtYmVyO1xuICBsb2JNaXNzQm9udXM6IG51bWJlcjtcbiAgYWltSml0dGVyOiBudW1iZXI7XG4gIHNtYXNoUmF0ZTogbnVtYmVyO1xuICByZXR1cm5GbGlnaHRNdWx0OiBudW1iZXI7XG59XG5cbmV4cG9ydCBjb25zdCBESUZGSUNVTFRZX0NPTkZJR1M6IFJlY29yZDxEaWZmaWN1bHR5LCBEaWZmaWN1bHR5Q29uZmlnPiA9IHtcbiAgZWFzeToge1xuICAgIGlkOiAnZWFzeScsXG4gICAgbGFiZWw6ICdcdTMwNEJcdTMwOTNcdTMwNUZcdTMwOTMnLFxuICAgIGRlc2M6ICdcdTMwNkVcdTMwOTNcdTMwNzNcdTMwOEFcdTMwRTlcdTMwRUFcdTMwRkNcdTU0MTFcdTMwNTEnLFxuICAgIGNwdUJhc2VTcGVlZDogMzYwLFxuICAgIGNwdVJvdW5kU3BlZWRTdGVwOiAyMCxcbiAgICByZWFjdGlvbk1pbjogMC4xNixcbiAgICByZWFjdGlvbk1heDogMC4zMCxcbiAgICBiYXNlTWlzc0NoYW5jZTogMC4yMixcbiAgICBzbWFzaE1pc3NCb251czogMC4zMixcbiAgICBsb2JNaXNzQm9udXM6IDAuMTgsXG4gICAgYWltSml0dGVyOiA0NixcbiAgICBzbWFzaFJhdGU6IDAuMTIsXG4gICAgcmV0dXJuRmxpZ2h0TXVsdDogMS4xMixcbiAgfSxcbiAgbm9ybWFsOiB7XG4gICAgaWQ6ICdub3JtYWwnLFxuICAgIGxhYmVsOiAnXHUzMDc1XHUzMDY0XHUzMDQ2JyxcbiAgICBkZXNjOiAnXHUzMDdCXHUzMDY5XHUzMDg4XHUzMDQ0XHU3NzFGXHU1MjYzXHU1MkREXHU4Q0EwJyxcbiAgICBjcHVCYXNlU3BlZWQ6IDQ5MCxcbiAgICBjcHVSb3VuZFNwZWVkU3RlcDogMzIsXG4gICAgcmVhY3Rpb25NaW46IDAuMDgsXG4gICAgcmVhY3Rpb25NYXg6IDAuMTksXG4gICAgYmFzZU1pc3NDaGFuY2U6IDAuMDksXG4gICAgc21hc2hNaXNzQm9udXM6IDAuMjQsXG4gICAgbG9iTWlzc0JvbnVzOiAwLjE1LFxuICAgIGFpbUppdHRlcjogMjgsXG4gICAgc21hc2hSYXRlOiAwLjM0LFxuICAgIHJldHVybkZsaWdodE11bHQ6IDEuMCxcbiAgfSxcbiAgaGFyZDoge1xuICAgIGlkOiAnaGFyZCcsXG4gICAgbGFiZWw6ICdcdTMwODBcdTMwNUFcdTMwNEJcdTMwNTdcdTMwNDQnLFxuICAgIGRlc2M6ICdcdTYyNEJcdTMwNTRcdTMwOEZcdTMwNDRcdTkwNTRcdTRFQkFcdTMwNTlcdTMwN0ZcdTMwOEMnLFxuICAgIGNwdUJhc2VTcGVlZDogNjQwLFxuICAgIGNwdVJvdW5kU3BlZWRTdGVwOiA0MixcbiAgICByZWFjdGlvbk1pbjogMC4wMixcbiAgICByZWFjdGlvbk1heDogMC4wOSxcbiAgICBiYXNlTWlzc0NoYW5jZTogMC4wMyxcbiAgICBzbWFzaE1pc3NCb251czogMC4xNixcbiAgICBsb2JNaXNzQm9udXM6IDAuMTIsXG4gICAgYWltSml0dGVyOiAxNCxcbiAgICBzbWFzaFJhdGU6IDAuNjAsXG4gICAgcmV0dXJuRmxpZ2h0TXVsdDogMC44OSxcbiAgfSxcbn07XG5cbmV4cG9ydCBjb25zdCBESUZGSUNVTFRZX09SREVSOiByZWFkb25seSBEaWZmaWN1bHR5W10gPSBbJ2Vhc3knLCAnbm9ybWFsJywgJ2hhcmQnXSBhcyBjb25zdDtcblxuZXhwb3J0IHR5cGUgU2NyaWJibGVUeXBlID1cbiAgfCAnY2hlZWtzJ1xuICB8ICdtdXN0YWNoZSdcbiAgfCAnZ2xhc3NlcydcbiAgfCAnZXllYnJvd3MnXG4gIHwgJ3hfbWFyayc7XG5cbmV4cG9ydCBpbnRlcmZhY2UgU2NyaWJibGVJbmZvIHtcbiAgdHlwZTogU2NyaWJibGVUeXBlO1xuICBsYWJlbDogc3RyaW5nO1xufVxuXG5leHBvcnQgY29uc3QgU0NSSUJCTEVfQ0FUQUxPRzogcmVhZG9ubHkgU2NyaWJibGVJbmZvW10gPSBbXG4gIHsgdHlwZTogJ2NoZWVrcycsIGxhYmVsOiAnXHUzMDdCXHUzMDYzXHUzMDdBXHUzMDUwXHUzMDhCXHUzMDUwXHUzMDhCJyB9LFxuICB7IHR5cGU6ICdtdXN0YWNoZScsIGxhYmVsOiAnXHUzMDRGXHUzMDhCXHUzMDhBXHUzMDkzXHUzMEQyXHUzMEIyJyB9LFxuICB7IHR5cGU6ICdnbGFzc2VzJywgbGFiZWw6ICdcdTMwN0VcdTMwOEJcdTMwRTFcdTMwQUNcdTMwQ0QnIH0sXG4gIHsgdHlwZTogJ2V5ZWJyb3dzJywgbGFiZWw6ICdcdTMwNTJcdTMwNThcdTMwNTJcdTMwNThcdTU5MkFcdTMwN0VcdTMwODYnIH0sXG4gIHsgdHlwZTogJ3hfbWFyaycsIGxhYmVsOiAnXHUzMDRBXHUzMDY3XHUzMDUzXHUzMDZCXHUzMDBDXHUwMEQ3XHUzMDBEXHU1MzcwJyB9LFxuXSBhcyBjb25zdDtcblxuZXhwb3J0IGludGVyZmFjZSBHYW1lU3RhdGVTbmFwc2hvdCB7XG4gIHNjcmVlbjogR2FtZVNjcmVlbjtcbiAgZGlmZmljdWx0eTogRGlmZmljdWx0eTtcbiAgc2NvcmU6IG51bWJlcjtcbiAgY3B1U2NvcmU6IG51bWJlcjtcbiAgcm91bmQ6IG51bWJlcjtcbiAgbWF4Um91bmRzOiBudW1iZXI7XG4gIHJhbGx5OiBudW1iZXI7XG4gIGxpdmVzOiBudW1iZXI7XG4gIGNhbWVyYVg6IG51bWJlcjtcbiAgaW5wdXRNb2RlOiBJbnB1dE1vZGU7XG4gIHBsYXllclNjcmliYmxlczogU2NyaWJibGVUeXBlW107XG4gIGNwdVNjcmliYmxlczogU2NyaWJibGVUeXBlW107XG4gIHBsYXllcjoge1xuICAgIHg6IG51bWJlcjtcbiAgICB5OiBudW1iZXI7XG4gICAgc3dpbmdpbmc6IGJvb2xlYW47XG4gICAgc3dpbmdUeXBlOiBTd2luZ1R5cGU7XG4gICAgY2hhcmdpbmc6IGJvb2xlYW47XG4gICAgY2hhcmdlUmF0aW86IG51bWJlcjtcbiAgfTtcbiAgY3B1OiB7IHg6IG51bWJlcjsgeTogbnVtYmVyOyBzd2luZ2luZzogYm9vbGVhbiB9O1xuICBoYW5lOiB7IHg6IG51bWJlcjsgeTogbnVtYmVyOyB2eDogbnVtYmVyOyB2eTogbnVtYmVyOyBhY3RpdmU6IGJvb2xlYW4gfTtcbn1cblxuZXhwb3J0IGludGVyZmFjZSBHYW1lSGFuZGxlIHtcbiAgc3RhdGU6IEdhbWVTdGF0ZVNuYXBzaG90O1xuICBzaW0oc2Vjb25kczogbnVtYmVyKTogdm9pZDtcbiAgcGF1c2UoKTogdm9pZDtcbiAgcmVzdW1lKCk6IHZvaWQ7XG4gIHN0YXJ0TWF0Y2goKTogdm9pZDtcbiAgc2V0RGlmZmljdWx0eT8oZGlmZjogRGlmZmljdWx0eSk6IHZvaWQ7XG4gIGZvcmNlUm91bmRFbmQ/KGxvc2VyOiBTaWRlKTogdm9pZDtcbn1cblxuZGVjbGFyZSBnbG9iYWwge1xuICBpbnRlcmZhY2UgV2luZG93IHtcbiAgICBnYW1lPzogR2FtZUhhbmRsZTtcbiAgfVxufVxuIl0sCiAgIm1hcHBpbmdzIjogIjs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7QUFBQTtBQUFBO0FBQUEsYUFBTyxVQUFVLFdBQVc7QUFBQTtBQUFBOzs7QUNBNUIsTUFBQUEsaUJBQW1COzs7QUM0RG5CLE1BQU0sMEJBQTBCO0FBR2hDLE1BQU0sbUJBQW1CLG9CQUFJLFFBQTJCO0FBRXhELFdBQVMsZ0JBQThDO0FBQ3JELFdBQVEsV0FBK0M7QUFBQSxFQUN6RDtBQUVBLFdBQVMsZ0JBQ1AsU0FDQSxJQUNZO0FBQ1osUUFBSSxpQkFBaUIsSUFBSSxPQUFPLEdBQUc7QUFDakMsYUFBTyxRQUFRLE9BQU8sSUFBSSxNQUFNLHdCQUF3QixDQUFDO0FBQUEsSUFDM0Q7QUFDQSxXQUFPLElBQUksUUFBVyxDQUFDLFNBQVMsV0FBVztBQUN6QyxVQUFJLFVBQVU7QUFDZCxZQUFNLFFBQVEsV0FBVyxNQUFNO0FBQzdCLFlBQUksUUFBUztBQUNiLGtCQUFVO0FBQ1YseUJBQWlCLElBQUksT0FBTztBQUM1QixnQkFBUTtBQUFBLFVBQ047QUFBQSxRQUNGO0FBQ0EsZUFBTyxJQUFJLE1BQU0sd0JBQXdCLENBQUM7QUFBQSxNQUM1QyxHQUFHLHVCQUF1QjtBQUUxQixjQUFRLFFBQVEsRUFDYixLQUFLLEVBQUUsRUFDUDtBQUFBLFFBQ0MsQ0FBQyxVQUFVO0FBQ1QsdUJBQWEsS0FBSztBQUNsQixjQUFJLENBQUMsU0FBUztBQUNaLHNCQUFVO0FBQ1Ysb0JBQVEsS0FBSztBQUFBLFVBQ2Y7QUFBQSxRQUNGO0FBQUEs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QkFBNkI7QUFDbkMsWUFBTSxPQUFPO0FBQ2IsYUFBTyxPQUFPO0FBQUEsUUFDWixJQUFJLFFBQTJCO0FBQzdCLGlCQUFPLEtBQUssaUJBQWlCO0FBQUEsUUFDL0I7QUFBQSxRQUNBLElBQUksU0FBdUI7QUFDekIsZ0JBQU0sUUFBUSxLQUFLLElBQUksR0FBRyxLQUFLLE1BQU0sVUFBVSxFQUFFLENBQUM7QUFDbEQsZ0JBQU0sS0FBSyxVQUFVO0FBQ3JCLG1CQUFTLElBQUksR0FBRyxJQUFJLE9BQU8sS0FBSztBQUM5QixpQkFBSyxlQUFlLEVBQUU7QUFBQSxVQUN4QjtBQUFBLFFBQ0Y7QUFBQSxRQUNBLFFBQWM7QUFDWixlQUFLLFNBQVM7QUFBQSxRQUNoQjtBQUFBLFFBQ0EsU0FBZTtBQUNiLGVBQUssU0FBUztBQUFBLFFBQ2hCO0FBQUEsUUFDQSxhQUFtQjtBQUNqQixlQUFLLFdBQVc7QUFBQSxRQUNsQjtBQUFBLFFBQ0EsY0FBYyxNQUF3QjtBQUNwQyxlQUFLLGNBQWMsSUFBSTtBQUFBLFFBQ3pCO0FBQUEsUUFDQSxjQUFjLE9BQW1CO0FBQy9CLGVBQUssWUFBWSxLQUFLO0FBQUEsUUFDeEI7QUFBQSxNQUNGO0FBQUEsSUFDRjtBQUFBLEVBQ0Y7OztBTDlnSEEsTUFBTSxRQUFRLElBQUksVUFBVTtBQUc1QixNQUFNLFNBQXVDO0FBQUEsSUFDM0MsTUFBTSxlQUFBQyxRQUFPO0FBQUEsSUFDYixRQUFRO0FBQUEsSUFDUixPQUFPLE9BQU87QUFBQSxJQUNkLFFBQVEsT0FBTztBQUFBLElBQ2YsaUJBQWlCO0FBQUEsSUFDakIsT0FBTztBQUFBLE1BQ0wsTUFBTSxlQUFBQSxRQUFPLE1BQU07QUFBQSxNQUNuQixZQUFZLGVBQUFBLFFBQU8sTUFBTTtBQUFBLElBQzNCO0FBQUEsSUFDQSxRQUFRO0FBQUEsTUFDTixXQUFXO0FBQUEsTUFDWCxhQUFhO0FBQUEsTUFDYixjQUFjO0FBQUEsTUFDZCxpQkFBaUI7QUFBQSxNQUNqQixXQUFXO0FBQUEsTUFDWCxhQUFhO0FBQUEsTUFDYixnQkFBZ0I7QUFBQSxJQUNsQjtBQUFBLElBQ0EsT0FBTztBQUFBLE1BQ0wsZ0JBQWdCO0FBQUEsSUFDbEI7QUFBQSxJQUNBLE9BQU8sQ0FBQyxXQUFXLGNBQWM7QUFBQSxFQUNuQztBQUVBLE1BQU0sT0FBTyxJQUFJLGVBQUFBLFFBQU8sS0FBSyxNQUFNO0FBQ25DLE9BQUssU0FBUyxJQUFJLFNBQVMsS0FBSztBQUdoQyxPQUFLLFFBQVEsaUJBQWlCLG9CQUFvQixDQUFDLE1BQU07QUFDdkQsTUFBRSxlQUFlO0FBQUEsRUFDbkIsQ0FBQztBQUdELE9BQUssUUFBUSxpQkFBaUIsZUFBZSxDQUFDLE1BQU07QUFDbEQsTUFBRSxlQUFlO0FBQUEsRUFDbkIsQ0FBQzsiLAogICJuYW1lcyI6IFsiaW1wb3J0X3BoYXNlciIsICJQaGFzZXIiLCAiaW1wb3J0X3BoYXNlciIsICJpbXBvcnRfcGhhc2VyIiwgIlBoYXNlciIsICJpbXBvcnRfcGhhc2VyIiwgIlBoYXNlciIsICJQaGFzZXIiLCAiUGhhc2VyIl0KfQo=
