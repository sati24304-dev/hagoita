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

  // ../tmp/pf-build-phaser-shim-HZvh0K/phaser-global-shim.cjs
  var require_phaser_global_shim = __commonJS({
    "../tmp/pf-build-phaser-shim-HZvh0K/phaser-global-shim.cjs"(exports, module) {
      module.exports = globalThis.Phaser;
    }
  });

  // src/main.ts
  var import_phaser6 = __toESM(require_phaser_global_shim());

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
    /** Dramatic taiko stamp + Japanese pentatonic koto chime (or comical low shamisen for 大凶) */
    playFortuneStamp(wins) {
      const ctx = this.mgr.context;
      const bus = this.mgr.sfxGain;
      if (!ctx || !bus || this.mgr.isMuted()) return;
      const now = ctx.currentTime;
      const boom = ctx.createOscillator();
      const boomGain = ctx.createGain();
      boom.type = "sine";
      boom.frequency.setValueAtTime(150, now);
      boom.frequency.exponentialRampToValueAtTime(44, now + 0.28);
      boomGain.gain.setValueAtTime(0.38, now);
      boomGain.gain.exponentialRampToValueAtTime(1e-3, now + 0.32);
      boom.connect(boomGain);
      boomGain.connect(bus);
      boom.start(now);
      boom.stop(now + 0.34);
      if (wins >= 3) {
        const notes = wins === 5 ? [587.3, 659.3, 784, 880, 1174.7] : [587.3, 784, 880];
        notes.forEach((freq, i) => {
          const t = now + 0.04 + i * 0.055;
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = "triangle";
          osc.frequency.setValueAtTime(freq, t);
          g.gain.setValueAtTime(0.18, t);
          g.gain.exponentialRampToValueAtTime(1e-3, t + 0.42);
          osc.connect(g);
          g.connect(bus);
          osc.start(t);
          osc.stop(t + 0.45);
        });
      } else if (wins === 0) {
        const notes = [293.7, 261.6, 207.7];
        notes.forEach((freq, i) => {
          const t = now + 0.05 + i * 0.09;
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = "sawtooth";
          osc.frequency.setValueAtTime(freq, t);
          osc.frequency.exponentialRampToValueAtTime(freq * 0.88, t + 0.25);
          const lp = ctx.createBiquadFilter();
          lp.type = "lowpass";
          lp.frequency.setValueAtTime(900, t);
          g.gain.setValueAtTime(0.12, t);
          g.gain.exponentialRampToValueAtTime(1e-3, t + 0.28);
          osc.connect(lp);
          lp.connect(g);
          g.connect(bus);
          osc.start(t);
          osc.stop(t + 0.3);
        });
      } else {
        [440, 587.3].forEach((freq, i) => {
          const t = now + 0.05 + i * 0.07;
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = "triangle";
          osc.frequency.setValueAtTime(freq, t);
          g.gain.setValueAtTime(0.15, t);
          g.gain.exponentialRampToValueAtTime(1e-3, t + 0.3);
          osc.connect(g);
          g.connect(bus);
          osc.start(t);
          osc.stop(t + 0.32);
        });
      }
    }
    /** Crisp ink-brush splash stamp accent on round end / penalty finish */
    playInkSplash() {
      const ctx = this.mgr.context;
      const bus = this.mgr.sfxGain;
      if (!ctx || !bus || this.mgr.isMuted()) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(68, now + 0.14);
      g.gain.setValueAtTime(0.24, now);
      g.gain.exponentialRampToValueAtTime(1e-3, now + 0.16);
      osc.connect(g);
      g.connect(bus);
      osc.start(now);
      osc.stop(now + 0.17);
    }
    /** Light celebratory hop chime when winner jumps for joy */
    playJumpCheer() {
      const ctx = this.mgr.context;
      const bus = this.mgr.sfxGain;
      if (!ctx || !bus || this.mgr.isMuted()) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.11);
      g.gain.setValueAtTime(0.12, now);
      g.gain.exponentialRampToValueAtTime(1e-3, now + 0.14);
      osc.connect(g);
      g.connect(bus);
      osc.start(now);
      osc.stop(now + 0.15);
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
      this.load.spritesheet("player_akane_result", "assets/sprites/player_akane_result_2x1.png", {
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
      this.load.spritesheet("cpu_sumire_result", "assets/sprites/cpu_sumire_result_2x1.png", {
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
     * Pre-bake all particle, shadow, ring, trail, aura, gloom, dust, confetti, and swing-arc
     * textures into GPU memory once so gameplay renders via pure batched WebGL sprites.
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
      if (!this.textures.exists("confetti_tex")) {
        const g = this.add.graphics();
        g.fillStyle(16777215, 1);
        g.fillRoundedRect(6, 10, 20, 12, 3);
        g.fillStyle(16777215, 0.55);
        g.fillRect(8, 12, 16, 4);
        g.generateTexture("confetti_tex", 32, 32);
        g.destroy();
      }
      if (!this.textures.exists("dust_puff_tex")) {
        const g = this.add.graphics();
        g.fillStyle(16114372, 0.28);
        g.fillCircle(32, 32, 26);
        g.fillStyle(16378836, 0.45);
        g.fillCircle(28, 30, 18);
        g.fillStyle(16774628, 0.6);
        g.fillCircle(36, 34, 13);
        g.generateTexture("dust_puff_tex", 64, 64);
        g.destroy();
      }
      if (!this.textures.exists("lantern_glow_tex")) {
        const canvasTex = this.textures.createCanvas("lantern_glow_tex", 256, 256);
        if (canvasTex) {
          const ctx = canvasTex.getContext();
          const grad = ctx.createRadialGradient(128, 128, 6, 128, 128, 124);
          grad.addColorStop(0, "rgba(255, 240, 190, 0.72)");
          grad.addColorStop(0.35, "rgba(255, 192, 92, 0.32)");
          grad.addColorStop(0.7, "rgba(255, 126, 62, 0.1)");
          grad.addColorStop(1, "rgba(255, 120, 50, 0)");
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, 256, 256);
          canvasTex.refresh();
        }
      }
      if (!this.textures.exists("aura_glow_tex")) {
        const canvasTex = this.textures.createCanvas("aura_glow_tex", 256, 256);
        if (canvasTex) {
          const ctx = canvasTex.getContext();
          const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 124);
          grad.addColorStop(0, "rgba(255, 248, 196, 0.85)");
          grad.addColorStop(0.45, "rgba(255, 206, 82, 0.38)");
          grad.addColorStop(1, "rgba(255, 180, 48, 0)");
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, 256, 256);
          ctx.save();
          ctx.translate(128, 128);
          for (let i = 0; i < 12; i++) {
            ctx.rotate(Math.PI * 2 / 12);
            ctx.fillStyle = "rgba(255, 236, 150, 0.16)";
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(-10, -120);
            ctx.lineTo(10, -120);
            ctx.closePath();
            ctx.fill();
          }
          ctx.restore();
          canvasTex.refresh();
        }
      }
      if (!this.textures.exists("gloom_lines_tex")) {
        const canvasTex = this.textures.createCanvas("gloom_lines_tex", 128, 128);
        if (canvasTex) {
          const ctx = canvasTex.getContext();
          const xs = [26, 46, 66, 86, 102];
          const lens = [76, 98, 86, 94, 68];
          xs.forEach((x, idx) => {
            const len = lens[idx];
            const grad = ctx.createLinearGradient(x, 12, x, 12 + len);
            grad.addColorStop(0, "rgba(58, 72, 138, 0.85)");
            grad.addColorStop(0.65, "rgba(92, 114, 184, 0.45)");
            grad.addColorStop(1, "rgba(110, 132, 200, 0)");
            ctx.strokeStyle = grad;
            ctx.lineWidth = idx % 2 === 0 ? 5 : 3.5;
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(x, 12 + idx % 2 * 8);
            ctx.lineTo(x, 12 + len);
            ctx.stroke();
          });
          canvasTex.refresh();
        }
      }
      if (!this.textures.exists("sweat_drop_tex")) {
        const canvasTex = this.textures.createCanvas("sweat_drop_tex", 64, 64);
        if (canvasTex) {
          const ctx = canvasTex.getContext();
          ctx.beginPath();
          ctx.moveTo(32, 8);
          ctx.bezierCurveTo(48, 28, 52, 46, 32, 56);
          ctx.bezierCurveTo(12, 46, 16, 28, 32, 8);
          ctx.closePath();
          const grad = ctx.createLinearGradient(20, 10, 40, 56);
          grad.addColorStop(0, "#e8fbff");
          grad.addColorStop(0.55, "#86dcff");
          grad.addColorStop(1, "#3d9ae8");
          ctx.fillStyle = grad;
          ctx.fill();
          ctx.lineWidth = 3.5;
          ctx.strokeStyle = "#1e4a7a";
          ctx.stroke();
          ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
          ctx.beginPath();
          ctx.ellipse(25, 34, 4, 8, -0.25, 0, Math.PI * 2);
          ctx.fill();
          canvasTex.refresh();
        }
      }
      if (!this.textures.exists("ink_splash_tex")) {
        const g = this.add.graphics();
        g.fillStyle(1446420, 0.92);
        g.fillCircle(64, 64, 24);
        const blobs = [
          [36, 44, 11],
          [94, 46, 9],
          [32, 82, 8],
          [92, 84, 12],
          [64, 28, 8],
          [66, 98, 7],
          [20, 62, 5],
          [108, 66, 5],
          [48, 26, 4],
          [82, 24, 4]
        ];
        for (const [bx, by, br] of blobs) {
          g.fillCircle(bx, by, br);
          g.lineStyle(Math.max(2, br * 0.55), 1446420, 0.88);
          g.lineBetween(64, 64, bx, by);
        }
        g.generateTexture("ink_splash_tex", 128, 128);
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
  var import_phaser5 = __toESM(require_phaser_global_shim());

  // src/calligraphyRenderer.ts
  var import_phaser2 = __toESM(require_phaser_global_shim());
  var FORTUNE_TABLE = [
    {
      wins: 0,
      rank: "\u5927\u51F6",
      subtitle: "\u58A8\u307E\u307F\u308C\uFF01\u3053\u3053\u304B\u3089\u904B\u6C17\u5927\u9006\u8EE2\uFF01",
      sealChar: "\u58A8",
      gradTop: "#2c222a",
      gradMid: "#6e1626",
      gradBot: "#c92a3e",
      strokeColor: "#120b0e",
      outlineGlow: "#ff6b7a",
      bannerTint: "#2b1822",
      accentColor: 14235720,
      isLucky: false
    },
    {
      wins: 1,
      rank: "\u672B\u5409",
      subtitle: "\u58A8\u3082\u307E\u305F\u4E00\u8208\uFF01\u4F38\u3073\u3057\u308D\u5341\u5206\uFF01",
      sealChar: "\u904B",
      gradTop: "#6c34a8",
      gradMid: "#b056d1",
      gradBot: "#ff96c5",
      strokeColor: "#2d1047",
      outlineGlow: "#ffe0f0",
      bannerTint: "#f7ecff",
      accentColor: 12741862,
      isLucky: false
    },
    {
      wins: 2,
      rank: "\u5409",
      subtitle: "\u3042\u3068\u4E00\u6B69\uFF01\u6B21\u306E\u4E00\u6253\u3067\u904B\u6C17\u4E0A\u6607\uFF01",
      sealChar: "\u904B",
      gradTop: "#1f49a6",
      gradMid: "#4888e8",
      gradBot: "#ffd266",
      strokeColor: "#102454",
      outlineGlow: "#e8f4ff",
      bannerTint: "#eef5ff",
      accentColor: 6070015,
      isLucky: false
    },
    {
      wins: 3,
      rank: "\u5C0F\u5409",
      subtitle: "\u63A5\u6226\u3092\u5236\u3059\uFF01\u5805\u5B9F\u306A\u958B\u904B\u306E\u5146\u3057\uFF01",
      sealChar: "\u798F",
      gradTop: "#127a52",
      gradMid: "#3bbf7f",
      gradBot: "#ffe278",
      strokeColor: "#0c3b28",
      outlineGlow: "#e6fff0",
      bannerTint: "#edfff5",
      accentColor: 4904588,
      isLucky: true
    },
    {
      wins: 4,
      rank: "\u4E2D\u5409",
      subtitle: "\u898B\u4E8B\u306A\u8155\u524D\uFF01\u798F\u304C\u821E\u3044\u8FBC\u3080\u4E00\u5E74\uFF01",
      sealChar: "\u798F",
      gradTop: "#d41e45",
      gradMid: "#ff6685",
      gradBot: "#ffe070",
      strokeColor: "#5c0c1f",
      outlineGlow: "#fff4d6",
      bannerTint: "#fff0f2",
      accentColor: 16739211,
      isLucky: true
    },
    {
      wins: 5,
      rank: "\u5927\u5409",
      subtitle: "\u4E94\u6226\u5168\u52DD\uFF01\u4ECA\u5E74\u4E00\u756A\u306E\u6700\u5F37\u904B\uFF01",
      sealChar: "\u798F",
      gradTop: "#ff2414",
      gradMid: "#ff9614",
      gradBot: "#fff078",
      strokeColor: "#660e06",
      outlineGlow: "#fff9d1",
      bannerTint: "#fff7e0",
      accentColor: 16765517,
      isLucky: true
    }
  ];
  function getFortuneForWins(wins) {
    const idx = import_phaser2.default.Math.Clamp(Math.round(wins), 0, 5);
    return FORTUNE_TABLE[idx];
  }
  function ensureFortuneCalligraphyTexture(scene, wins) {
    const info = getFortuneForWins(wins);
    const key = `fortune_calligraphy_${info.wins}`;
    if (scene.textures.exists(key)) return key;
    const W = 384;
    const H = 192;
    const canvasTex = scene.textures.createCanvas(key, W, H);
    if (!canvasTex) return key;
    const ctx = canvasTex.getContext();
    ctx.clearRect(0, 0, W, H);
    let seed = (info.wins + 1) * 7919 + 1337;
    const rand = () => {
      seed = seed * 16807 % 2147483647;
      return (seed - 1) / 2147483646;
    };
    ctx.save();
    const isDaikyo = info.wins === 0;
    const padX = 24;
    const padY = 18;
    const rw = W - padX * 2;
    const rh = H - padY * 2;
    const auraGrad = ctx.createRadialGradient(W / 2, H / 2, 16, W / 2, H / 2, W * 0.48);
    auraGrad.addColorStop(0, isDaikyo ? "rgba(217, 43, 58, 0.35)" : "rgba(255, 215, 102, 0.42)");
    auraGrad.addColorStop(1, "rgba(255, 215, 102, 0)");
    ctx.fillStyle = auraGrad;
    ctx.fillRect(0, 0, W, H);
    const drawRoundedRect = (x, y, w, h, r) => {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    };
    drawRoundedRect(padX, padY, rw, rh, 18);
    const bgGrad = ctx.createLinearGradient(padX, padY, padX, padY + rh);
    if (isDaikyo) {
      bgGrad.addColorStop(0, "#2a161c");
      bgGrad.addColorStop(0.5, "#3b1b24");
      bgGrad.addColorStop(1, "#1e0e14");
    } else {
      bgGrad.addColorStop(0, "#fffcf2");
      bgGrad.addColorStop(0.55, info.bannerTint);
      bgGrad.addColorStop(1, "#fae8c8");
    }
    ctx.fillStyle = bgGrad;
    ctx.fill();
    ctx.save();
    ctx.clip();
    for (let i = 0; i < 6; i++) {
      const sy = padY + 26 + i * 24 + (rand() - 0.5) * 10;
      ctx.strokeStyle = isDaikyo ? `rgba(217, 43, 58, ${0.09 + rand() * 0.08})` : `rgba(235, 178, 62, ${0.14 + rand() * 0.12})`;
      ctx.lineWidth = 4 + rand() * 10;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(padX - 10, sy);
      ctx.bezierCurveTo(W * 0.35, sy - 8, W * 0.65, sy + 8, W - padX + 10, sy - 3);
      ctx.stroke();
    }
    const fleckCount = info.wins >= 4 ? 32 : 20;
    for (let i = 0; i < fleckCount; i++) {
      const fx = padX + 14 + rand() * (rw - 28);
      const fy = padY + 12 + rand() * (rh - 24);
      const fw = 3 + rand() * 7;
      const fh = 2 + rand() * 5;
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(rand() * Math.PI);
      ctx.fillStyle = isDaikyo ? i % 3 === 0 ? "rgba(220, 50, 70, 0.45)" : "rgba(15, 10, 14, 0.6)" : i % 4 === 0 ? "rgba(220, 56, 46, 0.28)" : `rgba(232, 178, 52, ${0.42 + rand() * 0.38})`;
      ctx.fillRect(-fw / 2, -fh / 2, fw, fh);
      ctx.restore();
    }
    ctx.fillStyle = isDaikyo ? "rgba(200, 36, 54, 0.16)" : "rgba(232, 68, 48, 0.11)";
    ctx.beginPath();
    ctx.arc(W / 2, H / 2 + 4, 58, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    drawRoundedRect(padX, padY, rw, rh, 18);
    ctx.lineWidth = 5;
    ctx.strokeStyle = isDaikyo ? "#a82032" : "#d99e2e";
    ctx.stroke();
    drawRoundedRect(padX + 6, padY + 6, rw - 12, rh - 12, 13);
    ctx.lineWidth = 2;
    ctx.strokeStyle = isDaikyo ? "#ff6b7a" : "#d93829";
    ctx.stroke();
    ctx.fillStyle = isDaikyo ? "#ff9ea8" : "#a82419";
    ctx.font = 'bold 14px "Hiragino Mincho ProN", "Yu Mincho", "IPAPGothic", serif';
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("\u65B0\u6625\u304A\u307F\u304F\u3058", padX + 16, padY + 11);
    const chars = [...info.rank];
    const isSingle = chars.length === 1;
    const fontSize = isSingle ? 114 : 104;
    const fontSpec = `900 ${fontSize}px "Hiragino Mincho ProN", "Yu Mincho", "BIZ UDMincho", "IPAPGothic", "WenQuanYi Zen Hei", serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = fontSpec;
    const charPositions = isSingle ? [{ x: W / 2 - 4, y: H / 2 + 6, rot: -0.04, sx: 1.06, sy: 1.04 }] : [
      { x: W / 2 - 58, y: H / 2 + 4, rot: -0.07, sx: 1.04, sy: 1.06 },
      { x: W / 2 + 44, y: H / 2 + 9, rot: 0.05, sx: 1.02, sy: 1.02 }
    ];
    for (let i = 0; i < 12; i++) {
      const ang = i / 12 * Math.PI * 2 + rand() * 0.4;
      const dist = 58 + rand() * 52;
      const sx = W / 2 + Math.cos(ang) * dist * 1.45;
      const sy = H / 2 + Math.sin(ang) * dist * 0.62;
      const sr = 1.8 + rand() * 4.2;
      ctx.fillStyle = isDaikyo ? "rgba(18, 10, 14, 0.85)" : info.gradTop;
      ctx.globalAlpha = 0.45 + rand() * 0.4;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    chars.forEach((ch, idx) => {
      const pos = charPositions[idx];
      ctx.save();
      ctx.translate(pos.x, pos.y);
      ctx.rotate(pos.rot);
      ctx.scale(pos.sx, pos.sy);
      ctx.fillStyle = "rgba(22, 12, 10, 0.42)";
      ctx.fillText(ch, 5, 6);
      ctx.lineJoin = "round";
      ctx.lineWidth = 11;
      ctx.strokeStyle = info.outlineGlow;
      ctx.strokeText(ch, 0, 0);
      ctx.lineWidth = 5.5;
      ctx.strokeStyle = info.strokeColor;
      ctx.strokeText(ch, 0, 0);
      const txtGrad = ctx.createLinearGradient(0, -fontSize * 0.52, 0, fontSize * 0.52);
      txtGrad.addColorStop(0, info.gradTop);
      txtGrad.addColorStop(0.52, info.gradMid);
      txtGrad.addColorStop(1, info.gradBot);
      ctx.fillStyle = txtGrad;
      ctx.fillText(ch, 0, 0);
      ctx.globalCompositeOperation = "source-atop";
      ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
      ctx.lineWidth = 2;
      for (let b = 0; b < 5; b++) {
        const by = -42 + b * 20 + (rand() - 0.5) * 6;
        ctx.beginPath();
        ctx.moveTo(-54, by);
        ctx.lineTo(54, by - 5);
        ctx.stroke();
      }
      ctx.restore();
    });
    const sealX = W - padX - 36;
    const sealY = H - padY - 34;
    const sealSize = 40;
    ctx.save();
    ctx.translate(sealX, sealY);
    ctx.rotate(0.11);
    ctx.fillStyle = "#c9231b";
    ctx.beginPath();
    ctx.roundRect(-sealSize / 2, -sealSize / 2, sealSize, sealSize, 5);
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = "#ffdf9e";
    ctx.strokeRect(-sealSize / 2 + 3.5, -sealSize / 2 + 3.5, sealSize - 7, sealSize - 7);
    ctx.fillStyle = "#fff9eb";
    ctx.font = 'bold 22px "Hiragino Mincho ProN", "Yu Mincho", "IPAPGothic", serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(info.sealChar, 0, 1);
    ctx.restore();
    ctx.restore();
    canvasTex.refresh();
    return key;
  }

  // src/inputManager.ts
  var import_phaser3 = __toESM(require_phaser_global_shim());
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
        left: kb.addKey(import_phaser3.default.Input.Keyboard.KeyCodes.LEFT),
        right: kb.addKey(import_phaser3.default.Input.Keyboard.KeyCodes.RIGHT),
        a: kb.addKey(import_phaser3.default.Input.Keyboard.KeyCodes.A),
        d: kb.addKey(import_phaser3.default.Input.Keyboard.KeyCodes.D),
        space: kb.addKey(import_phaser3.default.Input.Keyboard.KeyCodes.SPACE),
        enter: kb.addKey(import_phaser3.default.Input.Keyboard.KeyCodes.ENTER),
        z: kb.addKey(import_phaser3.default.Input.Keyboard.KeyCodes.Z),
        x: kb.addKey(import_phaser3.default.Input.Keyboard.KeyCodes.X),
        shift: kb.addKey(import_phaser3.default.Input.Keyboard.KeyCodes.SHIFT),
        up: kb.addKey(import_phaser3.default.Input.Keyboard.KeyCodes.UP),
        w: kb.addKey(import_phaser3.default.Input.Keyboard.KeyCodes.W)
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
        moveAxis: import_phaser3.default.Math.Clamp(moveAxis, -1, 1),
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
  var import_phaser4 = __toESM(require_phaser_global_shim());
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
    const clamped = import_phaser4.default.Math.Clamp(progress, 0, 1);
    let totalSegs = 0;
    for (const p of paths) {
      totalSegs += Math.max(1, p.points.length - 1);
    }
    const targetSeg = clamped * totalSegs;
    let segAccum = 0;
    let tip = { x: centerX, y: centerY };
    for (const stroke of paths) {
      const segCount = Math.max(1, stroke.points.length - 1);
      const localProgress = import_phaser4.default.Math.Clamp((targetSeg - segAccum) / segCount, 0, 1);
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
        const ix = centerX + import_phaser4.default.Math.Linear(a.x, b.x, frac) * faceRadius;
        const iy = centerY + import_phaser4.default.Math.Linear(a.y, b.y, frac) * faceRadius;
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
  var PLAYER_RESULT_X = CENTER_X - 185;
  var CPU_RESULT_X = CENTER_X + 185;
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
  var BURST_POOL_SIZE = 84;
  var CONFETTI_POOL_SIZE = 32;
  var CALLOUT_POOL_SIZE = 6;
  var CONFETTI_COLORS = [16730942, 16765517, 16775142, 16749752, 5691542, 7395071];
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
  var AKANE_RESULT_FACE_ANCHORS = [
    { x: 261, y: 235, rx: 22, ry: 28 },
    // 0: victory jump
    { x: 269, y: 244, rx: 21, ry: 28 }
    // 1: defeat slump
  ];
  var SUMIRE_RESULT_FACE_ANCHORS = [
    { x: 270, y: 232, rx: 22, ry: 28 },
    // 0: victory jump
    { x: 255, y: 244, rx: 21, ry: 28 }
    // 1: defeat slump
  ];
  var HanetsukiScene = class extends import_phaser5.default.Scene {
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
    impactRing2Sprite;
    impactFlashSprite;
    inkSplashSprite;
    impactRingTimer = 0;
    impactRingMaxTimer = 0.28;
    impactRingMaxScale = 2.4;
    impactRing2Timer = 0;
    impactRing2MaxTimer = 0.36;
    impactRing2MaxScale = 3.1;
    impactFlashTimer = 0;
    inkSplashTimer = 0;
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
    // Ambient lantern glows & post-match character celebration VFX
    lanternGlows = [];
    winnerAuraSprite;
    loserGloomSprite;
    loserSweatSprite;
    confettiContainer;
    confettiPool = [];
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
    playerPrevVx = 0;
    playerDustTimer = 0;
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
    cpuPrevVx = 0;
    cpuDustTimer = 0;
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
    // Post-match celebration & result stamp animation state
    celebrationTimer = 0;
    celebrationJumpCount = 0;
    celebrationSparkTimer = 0;
    resultRevealTimer = 0;
    resultStampPlayed = false;
    resultFortuneSprite;
    resultFortuneAura;
    resultFortuneBaseScale = 1;
    resultFortuneX = 0;
    resultFortuneY = 0;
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
    penaltyStampSplash;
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
    muteBtnRect = new import_phaser5.default.Geom.Rectangle(0, 0, 48, 48);
    // Touch buttons (bottom-right: normal swing + upper lob swing, both support hold-to-charge)
    touchSwingContainer;
    touchSwingBg;
    touchSwingText;
    touchSwingRect = new import_phaser5.default.Geom.Rectangle(0, 0, 84, 84);
    touchSwingPointerId = null;
    touchUpperContainer;
    touchUpperBg;
    touchUpperText;
    touchUpperRect = new import_phaser5.default.Geom.Rectangle(0, 0, 76, 76);
    touchUpperPointerId = null;
    // Center banner (round start / point scored / match result)
    bannerContainer;
    bannerBg;
    bannerText;
    bannerTimer = 0;
    // Title overlay
    titleContainer;
    lastTitleLayoutKey = "";
    titleStartBtnRect = new import_phaser5.default.Geom.Rectangle(0, 0, 260, 64);
    titleDiffBtnRects = {
      easy: new import_phaser5.default.Geom.Rectangle(0, 0, 100, 44),
      normal: new import_phaser5.default.Geom.Rectangle(0, 0, 100, 44),
      hard: new import_phaser5.default.Geom.Rectangle(0, 0, 100, 44)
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
    resultReplayBtnRect = new import_phaser5.default.Geom.Rectangle(0, 0, 260, 62);
    resultTitleBtnRect = new import_phaser5.default.Geom.Rectangle(0, 0, 140, 44);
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
      this.lanternGlows = [];
      this.confettiPool = [];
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
      this.playerVx = 0;
      this.playerPrevVx = 0;
      this.playerDustTimer = 0;
      this.cpuX = CPU_HOME_X;
      this.cpuVx = 0;
      this.cpuPrevVx = 0;
      this.cpuDustTimer = 0;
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
      this.impactRing2Timer = 0;
      this.impactFlashTimer = 0;
      this.inkSplashTimer = 0;
      this.haneWindEmitTimer = 0;
      this.touchSwingPointerId = null;
      this.touchUpperPointerId = null;
      this.lastTitleLayoutKey = "";
      this.celebrationTimer = 0;
      this.celebrationJumpCount = 0;
      this.celebrationSparkTimer = 0;
      this.resultRevealTimer = 0;
      this.resultStampPlayed = false;
      this.resultFortuneSprite = void 0;
      this.resultFortuneAura = void 0;
      this.penaltyStampSplash = void 0;
    }
    create() {
      this.worldRoot = this.add.container(0, 0);
      this.uiRoot = this.add.container(0, 0);
      this.cameras.main.setScroll(0, 0);
      this.cameras.main.setZoom(1);
      this.buildWorld();
      this.buildHud();
      this.buildConfettiOverlay();
      this.buildBanner();
      this.buildTitleOverlay();
      this.buildPenaltyOverlay();
      this.buildResultOverlay();
      this.uiRoot.bringToTop(this.confettiContainer);
      this.uiRoot.bringToTop(this.resultContainer);
      this.uiRoot.bringToTop(this.bannerContainer);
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
      const glowSpots = [
        { x: CENTER_X - 540, y: 210, scale: 1.5, alpha: 0.24, phase: 0.2 },
        { x: CENTER_X - 110, y: 170, scale: 1.85, alpha: 0.28, phase: 1.7 },
        { x: CENTER_X + 260, y: 195, scale: 1.6, alpha: 0.24, phase: 3.1 },
        { x: CENTER_X + 610, y: 220, scale: 1.45, alpha: 0.22, phase: 4.6 }
      ];
      for (const gSpot of glowSpots) {
        const glow = this.add.image(gSpot.x, gSpot.y, "lantern_glow_tex");
        glow.setScale(gSpot.scale);
        glow.setAlpha(gSpot.alpha);
        glow.setBlendMode(import_phaser5.default.BlendModes.ADD);
        this.midLayer.add(glow);
        this.lanternGlows.push({ sprite: glow, baseAlpha: gSpot.alpha, phase: gSpot.phase });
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
      this.winnerAuraSprite = this.add.image(CENTER_X, GROUND_Y - 115, "aura_glow_tex");
      this.winnerAuraSprite.setBlendMode(import_phaser5.default.BlendModes.ADD);
      this.winnerAuraSprite.setScale(1.35);
      this.winnerAuraSprite.setVisible(false);
      this.worldRoot.add(this.winnerAuraSprite);
      this.timingRingSprite = this.add.image(this.haneX, this.haneY, "timing_ring_tex");
      this.timingRingSprite.setVisible(false);
      this.impactRingSprite = this.add.image(0, 0, "impact_ring_tex");
      this.impactRingSprite.setVisible(false);
      this.impactRing2Sprite = this.add.image(0, 0, "impact_ring_tex");
      this.impactRing2Sprite.setVisible(false);
      this.impactFlashSprite = this.add.image(0, 0, "aura_glow_tex");
      this.impactFlashSprite.setBlendMode(import_phaser5.default.BlendModes.ADD);
      this.impactFlashSprite.setVisible(false);
      this.inkSplashSprite = this.add.image(0, 0, "ink_splash_tex");
      this.inkSplashSprite.setVisible(false);
      this.worldRoot.add([
        this.timingRingSprite,
        this.impactRingSprite,
        this.impactRing2Sprite,
        this.impactFlashSprite,
        this.inkSplashSprite
      ]);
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
      this.loserGloomSprite = this.add.image(0, 0, "gloom_lines_tex");
      this.loserGloomSprite.setScale(0.85);
      this.loserGloomSprite.setVisible(false);
      this.loserSweatSprite = this.add.image(0, 0, "sweat_drop_tex");
      this.loserSweatSprite.setScale(0.46);
      this.loserSweatSprite.setVisible(false);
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
        this.loserGloomSprite,
        this.loserSweatSprite,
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
          startScale: 1,
          rotSpeed: 0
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
      for (let i = 0; i < 16; i++) {
        const sp = this.add.image(
          import_phaser5.default.Math.Between(0, WORLD_W),
          import_phaser5.default.Math.Between(0, WORLD_H),
          "petal_tex"
        );
        sp.setScale(import_phaser5.default.Math.FloatBetween(0.45, 0.85));
        sp.setAlpha(import_phaser5.default.Math.FloatBetween(0.45, 0.8));
        if (i % 3 === 0) sp.setTint(16773365);
        this.worldRoot.add(sp);
        this.petals.push({
          sprite: sp,
          vx: import_phaser5.default.Math.FloatBetween(-28, -10),
          vy: import_phaser5.default.Math.FloatBetween(18, 42),
          rotSpeed: import_phaser5.default.Math.FloatBetween(-1.4, 1.4),
          swayPhase: import_phaser5.default.Math.FloatBetween(0, Math.PI * 2)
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
      for (let i = 0; i < 7; i++) {
        const sp = this.add.image(
          import_phaser5.default.Math.Between(-200, WORLD_W + 200),
          import_phaser5.default.Math.Between(0, WORLD_H),
          "petal_tex"
        );
        sp.setScale(import_phaser5.default.Math.FloatBetween(1, 1.45));
        sp.setAlpha(import_phaser5.default.Math.FloatBetween(0.55, 0.85));
        this.fgLayer.add(sp);
        this.fgPetals.push({
          sprite: sp,
          vx: import_phaser5.default.Math.FloatBetween(-42, -22),
          vy: import_phaser5.default.Math.FloatBetween(30, 56),
          rotSpeed: import_phaser5.default.Math.FloatBetween(-2, 2),
          swayPhase: import_phaser5.default.Math.FloatBetween(0, Math.PI * 2)
        });
      }
      this.worldRoot.add(this.fgLayer);
    }
    buildConfettiOverlay() {
      this.confettiContainer = this.add.container(0, 0);
      this.confettiContainer.setVisible(false);
      this.uiRoot.add(this.confettiContainer);
      const w = Math.max(800, this.scale.width);
      const h = Math.max(600, this.scale.height);
      for (let i = 0; i < CONFETTI_POOL_SIZE; i++) {
        const isPetal = i % 3 === 0;
        const sp = this.add.image(
          import_phaser5.default.Math.Between(0, w),
          import_phaser5.default.Math.Between(-h, h),
          isPetal ? "petal_tex" : "confetti_tex"
        );
        if (!isPetal) {
          sp.setTint(CONFETTI_COLORS[i % CONFETTI_COLORS.length]);
        } else {
          sp.setTint(i % 6 === 0 ? 16766694 : 16757708);
        }
        const baseScale = isPetal ? import_phaser5.default.Math.FloatBetween(0.65, 1.15) : import_phaser5.default.Math.FloatBetween(0.45, 0.85);
        sp.setScale(baseScale);
        sp.setAlpha(import_phaser5.default.Math.FloatBetween(0.75, 0.96));
        this.confettiContainer.add(sp);
        this.confettiPool.push({
          sprite: sp,
          vx: import_phaser5.default.Math.FloatBetween(-36, 36),
          vy: import_phaser5.default.Math.FloatBetween(68, 150),
          rotSpeed: import_phaser5.default.Math.FloatBetween(-4.2, 4.2),
          swayPhase: import_phaser5.default.Math.FloatBetween(0, Math.PI * 2),
          flutterSpeed: import_phaser5.default.Math.FloatBetween(4, 9),
          baseScale
        });
      }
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
        if (this.screen === "celebration" && this.celebrationTimer >= 0.75) {
          this.audio.playUiClick();
          this.enterGameOverScreen();
          return;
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
      this.penaltyStampSplash = this.add.image(cx, this.penaltyPortraitY, "ink_splash_tex");
      this.penaltyStampSplash.setScale(isShort ? 1 : 1.35);
      this.penaltyStampSplash.setAlpha(0);
      this.penaltyStampSplash.setVisible(false);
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
        this.penaltyStampSplash,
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
      this.resultFortuneSprite = void 0;
      this.resultFortuneAura = void 0;
      const isShort = h < 450;
      const isNarrow = w < 640;
      const dim = this.add.graphics();
      dim.fillStyle(1772296, 0.52);
      dim.fillRect(0, 0, w, h);
      this.resultContainer.add(dim);
      const cardW = Math.min(w - 24, isNarrow ? 368 : 690);
      const cardH = Math.min(h - 16, isShort ? 368 : isNarrow ? 560 : 492);
      const cx = w / 2;
      const cy = h / 2;
      const card = this.add.graphics();
      card.fillStyle(16643300, 0.96);
      card.fillRoundedRect(cx - cardW / 2, cy - cardH / 2, cardW, cardH, 22);
      card.lineStyle(5, 14262580, 1);
      card.strokeRoundedRect(cx - cardW / 2, cy - cardH / 2, cardW, cardH, 22);
      card.lineStyle(2, 13184032, 0.85);
      card.strokeRoundedRect(cx - cardW / 2 + 9, cy - cardH / 2 + 9, cardW - 18, cardH - 18, 15);
      this.resultContainer.add(card);
      const playerWon = this.playerScore > this.cpuScore;
      const fortune = getFortuneForWins(this.playerScore);
      const fortuneTexKey = ensureFortuneCalligraphyTexture(this, this.playerScore);
      const headerMsg = playerWon ? "\u{1F38A} \u52DD\u5229\uFF01\u3042\u304B\u306D\u306E\u52DD\u3061\uFF01 \u{1F38A}" : "\u{1F58C}\uFE0F \u60DC\u6557\u2026\u3059\u307F\u308C\u306E\u52DD\u3061\uFF01 \u{1F58C}\uFE0F";
      const title = this.add.text(cx, cy - cardH / 2 + (isShort ? 24 : 34), headerMsg, {
        fontFamily: FONT_DISPLAY,
        fontSize: isNarrow ? "21px" : isShort ? "24px" : "30px",
        fontStyle: "bold",
        color: playerWon ? "#b81f16" : "#3a2b70"
      }).setOrigin(0.5);
      const diffLabel = DIFFICULTY_CONFIGS[this.difficulty].label;
      const scoreLine = this.add.text(
        cx,
        cy - cardH / 2 + (isShort ? 50 : 66),
        `\u6700\u7D42\u7D50\u679C\uFF08${diffLabel}\uFF09\u3000\u3042\u304B\u306D ${this.playerScore} \uFF0D ${this.cpuScore} \u3059\u307F\u308C`,
        {
          fontFamily: FONT_UI,
          fontSize: isNarrow ? "13px" : "16px",
          fontStyle: "bold",
          color: "#3c2419"
        }
      ).setOrigin(0.5);
      this.resultContainer.add([title, scoreLine]);
      const pSize = isShort ? 108 : isNarrow ? 108 : 148;
      const offsetX = isNarrow ? cardW * 0.25 : cardW * 0.345;
      const pY = isNarrow ? cy + (isShort ? 42 : 76) : cy + (isShort ? 4 : 6);
      this.resultFortuneX = cx;
      this.resultFortuneY = isNarrow ? cy - cardH / 2 + (isShort ? 116 : 148) : cy - (isShort ? 4 : 6);
      this.resultFortuneBaseScale = isShort ? 0.56 : isNarrow ? 0.68 : 0.66;
      if (fortune.isLucky) {
        const aura = this.add.image(this.resultFortuneX, this.resultFortuneY, "aura_glow_tex");
        aura.setScale(this.resultFortuneBaseScale * 1.45);
        aura.setAlpha(0.75);
        this.resultContainer.add(aura);
        this.resultFortuneAura = aura;
      }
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
        const badgeText = e.isWinner ? `\u{1F451} \u52DD\u8005\uFF08\u843D\u66F8\u304D ${e.scribbles.length}\uFF09` : e.scribbles.length >= 3 ? `\u{1F58C}\uFE0F \u58A8\u307E\u307F\u308C\uFF01\uFF08${e.scribbles.length}\uFF09` : `\u{1F58C}\uFE0F \u6557\u8005\uFF08\u843D\u66F8\u304D ${e.scribbles.length}\uFF09`;
        const lbl = this.add.text(e.x, pY + pSize * 0.53, `${e.name}
${badgeText}`, {
          fontFamily: FONT_UI,
          fontSize: isNarrow ? "12px" : "14px",
          fontStyle: "bold",
          color: e.isWinner ? "#9c5f00" : "#3a2720",
          align: "center",
          lineSpacing: 2
        }).setOrigin(0.5, 0);
        this.resultContainer.add([frame, img, inkGfx, lbl]);
      }
      const fortuneSprite = this.add.image(this.resultFortuneX, this.resultFortuneY, fortuneTexKey);
      const alreadyRevealed = this.resultRevealTimer >= 0.45;
      fortuneSprite.setScale(
        alreadyRevealed ? this.resultFortuneBaseScale : this.resultFortuneBaseScale * 2.15
      );
      fortuneSprite.setAlpha(alreadyRevealed ? 1 : 0);
      this.resultFortuneSprite = fortuneSprite;
      this.resultContainer.add(fortuneSprite);
      const fortuneSubY = this.resultFortuneY + 192 * this.resultFortuneBaseScale * 0.5 + (isShort ? 8 : 13);
      const fortuneSub = this.add.text(cx, fortuneSubY, fortune.subtitle, {
        fontFamily: FONT_DISPLAY,
        fontSize: isNarrow ? "13px" : isShort ? "13px" : "15px",
        fontStyle: "bold",
        color: fortune.wins === 0 ? "#7a1622" : "#7a2b14",
        align: "center"
      }).setOrigin(0.5);
      this.resultContainer.add(fortuneSub);
      const btnY = cy + cardH / 2 - (isShort ? 30 : 40);
      const replayW = isNarrow ? 174 : 210;
      const titleW = isNarrow ? 124 : 150;
      const gap = 14;
      const totalBtnsW = replayW + titleW + gap;
      const replayX = cx - totalBtnsW / 2 + replayW / 2;
      const titleBtnX = cx + totalBtnsW / 2 - titleW / 2;
      const btnH = isShort ? 42 : 50;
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
        fontSize: isNarrow ? "18px" : "22px",
        fontStyle: "bold",
        color: "#fffdf7",
        stroke: "#5e120d",
        strokeThickness: 4
      }).setOrigin(0.5);
      const titleBtnLabel = this.add.text(titleBtnX, btnY, "\u30BF\u30A4\u30C8\u30EB\u3078", {
        fontFamily: FONT_UI,
        fontSize: isNarrow ? "14px" : "17px",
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
      this.camX = import_phaser5.default.Math.Clamp(this.camX, this.camMinX, this.camMaxX);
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
      if (this.screen === "title") {
        desiredX = CENTER_X + Math.sin(this.elapsedTime * 0.38) * 180;
        panSpeed = 3;
      } else if (this.screen === "celebration" || this.screen === "gameover") {
        desiredX = CENTER_X;
        panSpeed = 8;
      } else if (this.screen === "playing") {
        if (this.haneActive) {
          if (this.haneLastHitter === "player") {
            desiredX = import_phaser5.default.Math.Linear(this.playerX + 180, this.haneX, 0.72);
            panSpeed = this.haneIsPower ? 11.5 : 7.5;
          } else {
            desiredX = import_phaser5.default.Math.Linear(this.playerX + 150, this.haneX, 0.44);
            panSpeed = 7.2;
          }
        } else {
          desiredX = this.nextServer === "player" ? this.playerX + 220 : this.cpuX - 240;
          panSpeed = 5;
        }
      }
      desiredX = import_phaser5.default.Math.Clamp(desiredX, this.camMinX, this.camMaxX);
      const alpha = 1 - Math.exp(-dt * panSpeed);
      this.camX = import_phaser5.default.Math.Linear(this.camX, desiredX, alpha);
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
      const cpuScreenY = import_phaser5.default.Math.Clamp(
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
            import_phaser5.default.Math.Clamp(haneScreenX, 34, w - 34),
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
      const pKey = this.playerSprite?.texture?.key;
      const playerAnchors = pKey === "player_akane_result" ? AKANE_RESULT_FACE_ANCHORS : pKey === "player_akane_scoop" ? AKANE_SCOOP_FACE_ANCHORS : AKANE_FACE_ANCHORS;
      const cKey = this.cpuSprite?.texture?.key;
      const cpuAnchors = cKey === "cpu_sumire_result" ? SUMIRE_RESULT_FACE_ANCHORS : cKey === "cpu_sumire_scoop" ? SUMIRE_SCOOP_FACE_ANCHORS : SUMIRE_FACE_ANCHORS;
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
      this.hudContainer.setVisible(next === "playing" || next === "penalty" || next === "celebration");
      this.penaltyContainer.setVisible(next === "penalty");
      this.resultContainer.setVisible(next === "gameover");
      this.confettiContainer.setVisible(next === "celebration" || next === "gameover");
      const isPostMatch = next === "celebration" || next === "gameover";
      if (!isPostMatch) {
        this.winnerAuraSprite.setVisible(false);
        this.loserGloomSprite.setVisible(false);
        this.loserSweatSprite.setVisible(false);
      }
      const showTouch = next === "playing" && (this.inputMgr?.getMode() === "touch" || window.matchMedia?.("(pointer: coarse)").matches);
      this.touchSwingContainer.setVisible(showTouch);
      this.touchUpperContainer.setVisible(showTouch);
      if (next !== "playing") {
        this.cancelCharge();
        this.inputMgr?.clearHolds();
        this.cpuOffscreenContainer.setVisible(false);
        this.haneOffscreenContainer.setVisible(false);
        if (next !== "celebration" && next !== "gameover") {
          this.shakeTimer = 0;
          this.bannerTimer = 0;
          this.bannerContainer.setVisible(false);
        }
        this.playerArcTimer = 0;
        this.cpuArcTimer = 0;
        this.impactRingTimer = 0;
        this.impactRing2Timer = 0;
        this.impactFlashTimer = 0;
        this.playerSwingArcSprite.setVisible(false);
        this.cpuSwingArcSprite.setVisible(false);
        this.impactRingSprite.setVisible(false);
        this.impactRing2Sprite.setVisible(false);
        this.impactFlashSprite.setVisible(false);
      }
      if (next === "title") {
        this.playerX = PLAYER_HOME_X;
        this.cpuX = CPU_HOME_X;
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
      this.playerVx = 0;
      this.playerPrevVx = 0;
      this.cpuVx = 0;
      this.cpuPrevVx = 0;
      this.camX = import_phaser5.default.Math.Clamp(PLAYER_HOME_X + 220, this.camMinX, this.camMaxX);
      this.applyCameraTransform(0, 0);
      this.setCharacterPose(this.playerSprite, "player_akane", 0);
      this.playerSprite.setRotation(0);
      this.playerSprite.clearTint();
      this.setCharacterPose(this.cpuSprite, "cpu_sumire", 0);
      this.cpuSprite.setRotation(0);
      this.cpuSprite.clearTint();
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
      this.serveTimer = 0.88;
      this.audio.playRoundStart();
      const bannerLabel = this.round === 1 ? "\u52DD\u8CA0\u958B\u59CB\uFF01 \u7B2C1\u6226" : `\u7B2C ${this.round} \u6226\uFF01`;
      this.showBanner(bannerLabel, 0.98);
      this.spawnCelebrationBurst(this.camX, GROUND_Y - 190, 10, true);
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
        if (zone === "front") return import_phaser5.default.Math.Between(835, 1015);
        if (zone === "mid") return import_phaser5.default.Math.Between(545, 825);
        return import_phaser5.default.Math.Between(270, 535);
      }
      if (zone === "front") return import_phaser5.default.Math.Between(1225, 1405);
      if (zone === "mid") return import_phaser5.default.Math.Between(1415, 1695);
      return import_phaser5.default.Math.Between(1705, 1955);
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
        const targetX = import_phaser5.default.Math.Clamp(this.cpuX - 110, 1340, 1680);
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
        const targetX = import_phaser5.default.Math.Clamp(this.playerX + 110, 560, 900);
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
      const viewW = this.scale.width;
      const isNarrow = viewW < 520;
      this.bannerText.setFontSize(isNarrow ? "23px" : "36px");
      this.bannerText.setText(text);
      const padX = isNarrow ? 44 : 86;
      const bw = Math.min(viewW - 44, Math.max(isNarrow ? 210 : 250, this.bannerText.width + padX));
      const bh = isNarrow ? 58 : 74;
      const tail = isNarrow ? 12 : 22;
      this.bannerBg.clear();
      this.bannerBg.fillStyle(1444360, 0.72);
      this.bannerBg.fillRoundedRect(-bw / 2 - tail, -bh / 2 + 7, bw + tail * 2, bh - 14, 10);
      this.bannerBg.fillStyle(5379345, 0.94);
      this.bannerBg.fillRoundedRect(-bw / 2, -bh / 2, bw, bh, 16);
      this.bannerBg.lineStyle(3.5, 16767357, 1);
      this.bannerBg.strokeRoundedRect(-bw / 2, -bh / 2, bw, bh, 16);
      this.bannerBg.lineStyle(1.5, 16774614, 0.55);
      this.bannerBg.strokeRoundedRect(-bw / 2 + 6, -bh / 2 + 6, bw - 12, bh - 12, 11);
      this.bannerBg.fillStyle(16767357, 0.95);
      this.bannerBg.fillCircle(-bw / 2 + 14, 0, isNarrow ? 4 : 5);
      this.bannerBg.fillCircle(bw / 2 - 14, 0, isNarrow ? 4 : 5);
      this.bannerContainer.setVisible(true);
      this.bannerContainer.setScale(1.22, 0.72);
      this.bannerContainer.setAlpha(1);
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
      this.updateLanternGlows();
      this.updatePetals(dt);
      this.updateCallouts(dt);
      this.updateBursts(dt);
      this.updateWindStreaks(dt);
      this.updateImpactRing(dt);
      this.updateInkSplash(dt);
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
          import_phaser5.default.Math.Linear(this.bannerContainer.scaleX, 1, Math.min(1, dt * 16)),
          import_phaser5.default.Math.Linear(this.bannerContainer.scaleY, 1, Math.min(1, dt * 16))
        );
        if (this.bannerTimer < 0.18) {
          this.bannerContainer.setAlpha(Math.max(0, this.bannerTimer / 0.18));
        }
        if (this.bannerTimer <= 0) {
          this.bannerContainer.setVisible(false);
          this.bannerContainer.setAlpha(1);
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
          const nextIdx = import_phaser5.default.Math.Clamp(idx + input.menuDir, 0, DIFFICULTY_ORDER.length - 1);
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
      if (this.screen === "celebration") {
        this.celebrationTimer += dt;
        this.updateConfetti(dt);
        this.updateCelebrationCharacters(dt);
        if (this.celebrationTimer >= 2.45 || this.celebrationTimer >= 0.75 && (input.confirmPressed || input.swingReleaseType !== null)) {
          this.enterGameOverScreen();
        }
        return;
      }
      if (this.screen === "gameover") {
        this.updateConfetti(dt);
        this.updateCelebrationCharacters(dt);
        this.updateResultStampAnimation(dt);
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
    updateLanternGlows() {
      for (let i = 0; i < this.lanternGlows.length; i++) {
        const g = this.lanternGlows[i];
        const wave = 0.86 + Math.sin(this.elapsedTime * 2.2 + g.phase) * 0.14;
        g.sprite.setAlpha(g.baseAlpha * wave);
      }
    }
    updateConfetti(dt) {
      const w = this.scale.width;
      const h = this.scale.height;
      for (let i = 0; i < this.confettiPool.length; i++) {
        const c = this.confettiPool[i];
        c.swayPhase += dt * 2.8;
        c.sprite.x += (c.vx + Math.sin(c.swayPhase) * 42) * dt;
        c.sprite.y += c.vy * dt;
        c.sprite.rotation += c.rotSpeed * dt;
        const flutter = 0.35 + Math.abs(Math.sin(this.elapsedTime * c.flutterSpeed + c.swayPhase)) * 0.65;
        c.sprite.setScale(c.baseScale, c.baseScale * flutter);
        if (c.sprite.y > h + 28) {
          c.sprite.y = -24;
          c.sprite.x = import_phaser5.default.Math.Between(0, w);
        }
        if (c.sprite.x < -30) c.sprite.x = w + 24;
        if (c.sprite.x > w + 30) c.sprite.x = -24;
      }
    }
    beginMatchCelebration() {
      this.celebrationTimer = 0;
      this.celebrationJumpCount = 0;
      this.celebrationSparkTimer = 0;
      this.playerX = PLAYER_RESULT_X;
      this.cpuX = CPU_RESULT_X;
      this.haneActive = false;
      this.haneSprite.setVisible(false);
      this.haneShadow.setVisible(false);
      this.timingRingSprite.setVisible(false);
      this.clearHaneTrail();
      const w = this.scale.width;
      const h = this.scale.height;
      for (let i = 0; i < this.confettiPool.length; i++) {
        this.confettiPool[i].sprite.setPosition(
          import_phaser5.default.Math.Between(0, w),
          import_phaser5.default.Math.Between(-h * 0.4, h * 0.6)
        );
      }
      this.setScreen("celebration");
      const playerWon = this.playerScore > this.cpuScore;
      if (playerWon) {
        this.audio.playVictory();
        this.showBanner("\u{1F38A} \u6C7A\u7740\uFF01\u3042\u304B\u306D\u306E\u52DD\u5229\uFF01 \u{1F38A}", 2.2);
        this.spawnCelebrationBurst(this.playerX, GROUND_Y - 140, 22, true);
      } else {
        this.audio.playDefeat();
        this.showBanner("\u{1F58C}\uFE0F \u6C7A\u7740\uFF01\u3059\u307F\u308C\u306E\u52DD\u5229\uFF01 \u{1F58C}\uFE0F", 2.2);
        this.spawnCelebrationBurst(this.cpuX, GROUND_Y - 140, 20, true);
      }
      this.updateCelebrationCharacters(0);
    }
    enterGameOverScreen() {
      this.resultRevealTimer = 0;
      this.resultStampPlayed = false;
      this.bannerTimer = 0;
      this.bannerContainer.setVisible(false);
      this.setScreen("gameover");
      this.updateCelebrationCharacters(0);
    }
    /**
     * Animates the post-match Winner (joyful repeated jumps with squash-and-stretch,
     * golden aura, and celebratory bursts) and Loser (dejected slumped sighing with
     * comic gloom lines, dripping sweat drop, and ink-covered face clearly visible).
     */
    updateCelebrationCharacters(dt) {
      const playerWon = this.playerScore > this.cpuScore;
      const winnerSprite = playerWon ? this.playerSprite : this.cpuSprite;
      const winnerShadow = playerWon ? this.playerShadow : this.cpuShadow;
      const winnerTex = playerWon ? "player_akane_result" : "cpu_sumire_result";
      const winnerX = playerWon ? this.playerX : this.cpuX;
      const loserSprite = playerWon ? this.cpuSprite : this.playerSprite;
      const loserShadow = playerWon ? this.cpuShadow : this.playerShadow;
      const loserTex = playerWon ? "cpu_sumire_result" : "player_akane_result";
      const loserX = playerWon ? this.cpuX : this.playerX;
      const jumpPeriod = 0.62;
      const jumpIdx = Math.floor(this.elapsedTime / jumpPeriod);
      const phase = this.elapsedTime % jumpPeriod / jumpPeriod;
      let wy = GROUND_Y;
      let wsx = 0.66;
      let wsy = 0.66;
      let wrot = 0;
      let heightNorm = 0;
      if (phase < 0.16) {
        const c = Math.sin(phase / 0.16 * Math.PI);
        wy = GROUND_Y + c * 5;
        wsx = 0.66 + c * 0.055;
        wsy = 0.66 - c * 0.055;
        wrot = 0;
      } else if (phase < 0.84) {
        const airT = (phase - 0.16) / 0.68;
        heightNorm = Math.sin(airT * Math.PI);
        wy = GROUND_Y - heightNorm * 76;
        const stretch = Math.sin(airT * Math.PI) * 0.04;
        wsx = 0.66 - stretch * 0.6;
        wsy = 0.66 + stretch;
        wrot = Math.sin(airT * Math.PI) * (jumpIdx % 2 === 0 ? -0.055 : 0.055);
      } else {
        const l = Math.sin((phase - 0.84) / 0.16 * Math.PI);
        wy = GROUND_Y + l * 4;
        wsx = 0.66 + l * 0.05;
        wsy = 0.66 - l * 0.045;
        wrot = 0;
      }
      if (this.screen === "celebration" && phase >= 0.16 && phase < 0.24 && this.celebrationJumpCount <= jumpIdx) {
        this.celebrationJumpCount = jumpIdx + 1;
        this.spawnDustPuff(winnerX, GROUND_Y + 2, 0);
        this.spawnCelebrationBurst(winnerX, GROUND_Y - 150, 12, false);
        if (this.celebrationTimer < 2.1) {
          this.audio.playJumpCheer();
        }
      }
      this.setCharacterPose(winnerSprite, winnerTex, 0);
      winnerSprite.clearTint();
      winnerSprite.setPosition(winnerX, wy);
      winnerSprite.setScale(wsx, wsy);
      winnerSprite.setRotation(wrot);
      winnerShadow.setPosition(winnerX, GROUND_Y + 4);
      winnerShadow.setDisplaySize(96 * (1 - heightNorm * 0.36), 24 * (1 - heightNorm * 0.36));
      winnerShadow.setAlpha(0.95 - heightNorm * 0.45);
      this.winnerAuraSprite.setVisible(true);
      this.winnerAuraSprite.setPosition(winnerX, wy - 115);
      this.winnerAuraSprite.setRotation(this.elapsedTime * 0.7);
      const auraPulse = 1.28 + Math.sin(this.elapsedTime * 5.2) * 0.14;
      this.winnerAuraSprite.setScale(auraPulse);
      this.winnerAuraSprite.setAlpha(0.62);
      this.celebrationSparkTimer -= dt;
      if (this.celebrationSparkTimer <= 0) {
        this.celebrationSparkTimer = 0.22;
        this.spawnChargeSpark(
          winnerX + import_phaser5.default.Math.Between(-58, 58),
          wy - import_phaser5.default.Math.Between(50, 210),
          Math.random() < 0.5 ? 16770155 : 16757708
        );
      }
      const sigh = 0.5 + 0.5 * Math.sin(this.elapsedTime * 3.4);
      const tremble = Math.sin(this.elapsedTime * 22) * 0.6;
      const leanSign = playerWon ? -1 : 1;
      this.setCharacterPose(loserSprite, loserTex, 1);
      loserSprite.clearTint();
      loserSprite.setPosition(loserX + tremble, GROUND_Y + sigh * 3);
      loserSprite.setScale(0.66 + sigh * 0.018, 0.66 - sigh * 0.024);
      loserSprite.setRotation(leanSign * (0.02 + sigh * 0.028));
      loserShadow.setPosition(loserX, GROUND_Y + 4);
      loserShadow.setDisplaySize(98, 24);
      loserShadow.setAlpha(0.95);
      this.loserGloomSprite.setVisible(true);
      this.loserGloomSprite.setPosition(loserX + (playerWon ? 16 : -16), GROUND_Y - 216 + sigh * 6);
      this.loserGloomSprite.setAlpha(0.76 + sigh * 0.2);
      const sweatCycle = this.elapsedTime * 0.85 % 1;
      const sweatAlpha = sweatCycle < 0.15 ? sweatCycle / 0.15 : sweatCycle > 0.78 ? (1 - sweatCycle) / 0.22 : 1;
      this.loserSweatSprite.setVisible(true);
      this.loserSweatSprite.setPosition(
        loserX + (playerWon ? 36 : -36),
        GROUND_Y - 196 + sweatCycle * 34
      );
      this.loserSweatSprite.setAlpha(Math.max(0, sweatAlpha * 0.92));
      this.syncCharacterFaceInk();
    }
    /** Dramatic slam-in calligraphy fortune stamp animation on the Result Screen */
    updateResultStampAnimation(dt) {
      this.resultRevealTimer += dt;
      if (this.resultFortuneAura) {
        this.resultFortuneAura.setRotation(this.elapsedTime * 0.65);
        this.resultFortuneAura.setScale(
          this.resultFortuneBaseScale * (1.38 + Math.sin(this.elapsedTime * 4.5) * 0.1)
        );
      }
      const sp = this.resultFortuneSprite;
      if (!sp) return;
      const stampStart = 0.14;
      const stampDur = 0.26;
      if (this.resultRevealTimer < stampStart) {
        sp.setAlpha(0);
        sp.setScale(this.resultFortuneBaseScale * 2.15);
        return;
      }
      const p = import_phaser5.default.Math.Clamp((this.resultRevealTimer - stampStart) / stampDur, 0, 1);
      const c1 = 1.70158;
      const c3 = c1 + 1;
      const eased = 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
      const scaleMult = import_phaser5.default.Math.Linear(2.15, 1, eased);
      sp.setScale(this.resultFortuneBaseScale * Math.max(0.88, scaleMult));
      sp.setAlpha(Math.min(1, p * 3.5));
      if (!this.resultStampPlayed && p >= 0.78) {
        this.resultStampPlayed = true;
        this.audio.playFortuneStamp(this.playerScore);
        this.shakeMaxTimer = 0.18;
        this.shakeTimer = 0.18;
        this.shakeIntensity = this.playerScore >= 4 ? 9 : 6;
        const worldX = (this.resultFortuneX - this.worldOffsetX) / Math.max(this.worldZoom, 1e-3);
        const worldY = (this.resultFortuneY - this.worldOffsetY) / Math.max(this.worldZoom, 1e-3);
        this.spawnCelebrationBurst(worldX, worldY, this.playerScore === 0 ? 12 : 18, this.playerScore > 0);
      }
    }
    animateIdlePose() {
      const bob = Math.sin(this.elapsedTime * 3.2) * 0.012;
      this.setCharacterPose(this.playerSprite, "player_akane", 0);
      this.playerSprite.setPosition(this.playerX, GROUND_Y);
      this.playerSprite.setScale(0.66 - bob, 0.66 + bob);
      this.playerSprite.setRotation(0);
      this.playerShadow.setPosition(this.playerX, GROUND_Y + 4);
      this.playerShadow.setDisplaySize(96, 24);
      this.playerShadow.setAlpha(1);
      this.setCharacterPose(this.cpuSprite, "cpu_sumire", 0);
      this.cpuSprite.setPosition(this.cpuX, GROUND_Y);
      this.cpuSprite.setScale(0.66 + bob, 0.66 - bob);
      this.cpuSprite.setRotation(0);
      this.cpuShadow.setPosition(this.cpuX, GROUND_Y + 4);
      this.cpuShadow.setDisplaySize(96, 24);
      this.cpuShadow.setAlpha(1);
      this.syncCharacterFaceInk();
    }
    updatePlayerMovement(dt, input) {
      const baseSpeed = 680;
      const maxSpeed = this.isCharging ? baseSpeed * 0.76 : baseSpeed;
      const prevX = this.playerX;
      if (Math.abs(input.moveAxis) > 0.01) {
        this.playerX += input.moveAxis * maxSpeed * dt;
      } else if (input.targetWorldX !== null) {
        const desired = import_phaser5.default.Math.Clamp(input.targetWorldX, PLAYER_MIN_X, PLAYER_MAX_X);
        const diff = desired - this.playerX;
        const step = Math.sign(diff) * Math.min(Math.abs(diff), maxSpeed * 1.45 * dt);
        this.playerX += step;
      }
      this.playerX = import_phaser5.default.Math.Clamp(this.playerX, PLAYER_MIN_X, PLAYER_MAX_X);
      this.playerPrevVx = this.playerVx;
      this.playerVx = (this.playerX - prevX) / Math.max(dt, 1e-3);
      this.playerDustTimer = Math.max(0, this.playerDustTimer - dt);
      const speed = Math.abs(this.playerVx);
      const reversed = this.playerPrevVx * this.playerVx < -25e3;
      if ((reversed || speed > 290) && this.playerDustTimer <= 0) {
        this.playerDustTimer = reversed ? 0.1 : 0.16;
        this.spawnDustPuff(this.playerX, GROUND_Y + 2, -Math.sign(this.playerVx));
      }
    }
    updatePlayerChargeAndSwing(dt, chargeHoldType, swingReleaseType) {
      if (swingReleaseType !== null) {
        const rawRatio = this.isCharging ? import_phaser5.default.Math.Clamp(this.chargeTime / MAX_CHARGE_TIME, 0, 1) : 0;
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
                this.playerX + import_phaser5.default.Math.Between(-36, 36),
                GROUND_Y - import_phaser5.default.Math.Between(20, 110),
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
        const angle = import_phaser5.default.Math.Linear(Math.PI * 0.48, -Math.PI * 0.34, frac);
        const r = 56 + frac * 34;
        const sx = originX + Math.cos(angle) * r * dir;
        const sy = originY + Math.sin(angle) * r;
        b.active = true;
        b.vx = dir * import_phaser5.default.Math.FloatBetween(55, 130);
        b.vy = import_phaser5.default.Math.FloatBetween(-260, -150) - power * 70;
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
          this.playerSwingArcSprite.setRotation(import_phaser5.default.Math.Linear(0.34, -0.22, easeOut));
          this.playerSwingArcSprite.setScale(
            this.playerArcBaseScale * import_phaser5.default.Math.Linear(0.78, 1.12, easeOut)
          );
          const alpha = p < 0.2 ? import_phaser5.default.Math.Linear(0.45, 0.98, p / 0.2) : (1 - (p - 0.2) / 0.8) * 0.98;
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
          this.cpuSwingArcSprite.setRotation(import_phaser5.default.Math.Linear(-0.34, 0.22, easeOut));
          this.cpuSwingArcSprite.setScale(
            this.cpuArcBaseScale * import_phaser5.default.Math.Linear(0.78, 1.12, easeOut)
          );
          const alpha = p < 0.2 ? import_phaser5.default.Math.Linear(0.45, 0.94, p / 0.2) : (1 - (p - 0.2) / 0.8) * 0.94;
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
        this.haneGravityMult = isMaxCharge ? 1.56 : import_phaser5.default.Math.Linear(1.44, 1.54, power);
        this.haneDragMult = lobZone === "front" ? import_phaser5.default.Math.Linear(1.55, 1.15, power) : lobZone === "mid" ? import_phaser5.default.Math.Linear(1.25, 0.88, power) : import_phaser5.default.Math.Linear(0.85, 0.52, power);
        const baseFlight = lobZone === "front" ? import_phaser5.default.Math.Linear(1.46, 1.32, power) : isMaxCharge ? 1.34 : import_phaser5.default.Math.Linear(1.5, 1.36, power);
        const flightTime = import_phaser5.default.Math.Clamp(baseFlight - rallyBoost * 6e-4, 1.18, 1.54);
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
          this.hitStopTimer = 0.068;
          this.shakeMaxTimer = 0.2;
          this.shakeTimer = 0.2;
          this.shakeIntensity = 10.5;
          this.triggerImpactRing(this.haneX, this.haneY, 8320767, 2.3, true);
          this.spawnWindStreaks(this.haneX, this.haneY, this.haneVx, this.haneVy, 9368831, 8);
          this.spawnCallout(this.haneX, this.haneY - 52, "\u5929\u7A7A\u30D1\u30EF\u30FC\u30ED\u30D6\uFF01", "#8ef4ff", 32);
        } else if (isCharged) {
          this.hitStopTimer = 0.04;
          this.shakeMaxTimer = 0.13;
          this.shakeTimer = 0.13;
          this.shakeIntensity = 6;
          this.triggerImpactRing(this.haneX, this.haneY, 11071743, 1.65, false);
          this.spawnWindStreaks(this.haneX, this.haneY, this.haneVx, this.haneVy, 11071743, 4);
          this.spawnCallout(this.haneX, this.haneY - 46, "\u9AD8\u30ED\u30D6\uFF01", "#a8f0ff", 27);
        } else {
          this.spawnCallout(this.haneX, this.haneY - 40, "\u3059\u304F\u3044\u4E0A\u3052\uFF01", "#d6f7ff", 24);
        }
      } else if (isMaxCharge) {
        const targetCpuX = this.cpuX >= cpuFrontThreshold ? import_phaser5.default.Math.Between(CPU_MIN_X + 60, CPU_MIN_X + 260) : import_phaser5.default.Math.Between(CPU_MAX_X - 240, CPU_MAX_X - 30);
        this.haneGravityMult = 0.24;
        this.haneDragMult = 0.16;
        const flightTime = import_phaser5.default.Math.Clamp(0.49 - rallyBoost * 5e-4, 0.39, 0.51);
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
        this.haneVy = import_phaser5.default.Math.Clamp(vel.vy, -110, 45);
        this.hitStopTimer = 0.09;
        this.shakeMaxTimer = 0.26;
        this.shakeTimer = 0.26;
        this.shakeIntensity = 16;
        this.triggerImpactRing(this.haneX, this.haneY, 16765517, 2.8, true);
        this.spawnWindStreaks(this.haneX, this.haneY, this.haneVx, this.haneVy, 16770155, 10);
        this.spawnCallout(this.haneX, this.haneY - 54, "\u6E3E\u8EAB\u306E\u4E00\u6483\uFF01", "#ffdf4d", 36);
      } else if (isPerfect || isCharged) {
        const driveZone = this.cpuX >= cpuFrontThreshold ? Math.random() < 0.72 ? "front" : "deep" : Math.random() < 0.32 ? "front" : "deep";
        const targetCpuX = this.pickCourtZoneX("cpu", driveZone);
        this.haneGravityMult = driveZone === "front" ? import_phaser5.default.Math.Linear(1.02, 0.72, power) : isCharged ? import_phaser5.default.Math.Linear(0.84, 0.44, power) : 0.88;
        this.haneDragMult = driveZone === "front" ? import_phaser5.default.Math.Linear(1.48, 0.95, power) : isCharged ? import_phaser5.default.Math.Linear(0.88, 0.44, power) : 0.86;
        const baseFlight = driveZone === "front" ? import_phaser5.default.Math.Linear(0.94, 0.68, power) : isCharged ? import_phaser5.default.Math.Linear(0.92, 0.62, power) : 0.9;
        const flightTime = import_phaser5.default.Math.Clamp(baseFlight - rallyBoost * 8e-4, 0.54, 0.96);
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
        this.hitStopTimer = 0.05 + power * 0.025;
        this.shakeMaxTimer = 0.17;
        this.shakeTimer = 0.17;
        this.shakeIntensity = 8.5 + power * 5;
        this.triggerImpactRing(this.haneX, this.haneY, 16767334, 1.75 + power * 0.55, isCharged);
        this.spawnWindStreaks(this.haneX, this.haneY, this.haneVx, this.haneVy, 16771205, isCharged ? 6 : 3);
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
        const flightTime = import_phaser5.default.Math.Clamp(baseFlight - rallyBoost * 9e-4, 0.88, 1.2);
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
      const missChance = import_phaser5.default.Math.Clamp(
        cfg.baseMissChance + smashBonus + lobBonus + powerBonus + rallyFatigue - roundScale,
        0.02,
        0.78
      );
      const missOffset = this.difficulty === "hard" ? 92 : 110;
      this.cpuMissBias = Math.random() < missChance ? Math.random() < 0.5 ? -missOffset : missOffset : import_phaser5.default.Math.Between(-cfg.aimJitter, cfg.aimJitter);
      const extraDelay = (this.haneIsPower ? 0.08 : 0) + (this.haneIsLob ? 0.05 : 0);
      this.cpuReactionDelay = import_phaser5.default.Math.FloatBetween(cfg.reactionMin, cfg.reactionMax) + extraDelay + Math.min(this.rally * 3e-3, 0.03);
      this.cpuTargetX = import_phaser5.default.Math.Clamp(simX + 54 + this.cpuMissBias, CPU_MIN_X, CPU_MAX_X);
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
      this.cpuX = import_phaser5.default.Math.Clamp(this.cpuX, CPU_MIN_X, CPU_MAX_X);
      this.cpuPrevVx = this.cpuVx;
      this.cpuVx = (this.cpuX - prevX) / Math.max(dt, 1e-3);
      this.cpuDustTimer = Math.max(0, this.cpuDustTimer - dt);
      const cpuSpeedAbs = Math.abs(this.cpuVx);
      const cpuReversed = this.cpuPrevVx * this.cpuVx < -25e3;
      if ((cpuReversed || cpuSpeedAbs > 310) && this.cpuDustTimer <= 0) {
        this.cpuDustTimer = cpuReversed ? 0.12 : 0.2;
        this.spawnDustPuff(this.cpuX, GROUND_Y + 2, -Math.sign(this.cpuVx));
      }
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
              const flightTime = import_phaser5.default.Math.Clamp(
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
              const flightTime = import_phaser5.default.Math.Clamp(baseFlight - rallyBoost * 9e-4, 0.76, 1.38);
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
      const heightRatio = import_phaser5.default.Math.Clamp((GROUND_Y - this.haneY) / 480, 0, 1);
      this.haneShadow.setPosition(this.haneX, GROUND_Y + 4);
      this.haneShadow.setScale(1 - heightRatio * 0.52);
      this.haneShadow.setAlpha(0.42 - heightRatio * 0.24);
      if (this.haneIsPower || this.haneIsSmash && speed > 1e3 || this.rally >= 6) {
        this.haneWindEmitTimer -= dt;
        if (this.haneWindEmitTimer <= 0) {
          this.haneWindEmitTimer = this.haneIsPower ? 0.032 : 0.065;
          this.spawnWindStreaks(
            this.haneX,
            this.haneY,
            this.haneVx,
            this.haneVy,
            this.haneIsLob ? 9368831 : this.rally >= 8 ? 16740440 : 16770155,
            1
          );
          if (this.haneIsPower || this.rally >= 6) {
            const b = this.acquireBurst();
            if (b) {
              const usePetal = this.rally >= 6 && Math.random() < 0.45;
              b.active = true;
              b.vx = -this.haneVx * 0.08 + import_phaser5.default.Math.FloatBetween(-40, 40);
              b.vy = -this.haneVy * 0.08 + import_phaser5.default.Math.FloatBetween(-40, 40);
              b.gravity = usePetal ? 60 : 0;
              b.life = 0;
              b.maxLife = 0.28;
              b.startScale = usePetal ? 0.55 : 0.48;
              b.rotSpeed = usePetal ? 5 : 0;
              b.sprite.setTexture(usePetal ? "petal_tex" : "spark_tex");
              b.sprite.setTint(
                usePetal ? 16758992 : this.haneIsLob ? 8320767 : 16765517
              );
              b.sprite.setPosition(this.haneX, this.haneY);
              b.sprite.setScale(b.startScale);
              b.sprite.setAlpha(0.85);
              b.sprite.setVisible(true);
            }
          }
        }
      }
      const maxTrail = this.haneIsPower ? TRAIL_POOL_SIZE : this.haneIsSmash || this.rally >= 6 ? 15 : 9;
      this.haneTrailPoints.push({ x: this.haneX, y: this.haneY, rot: angle });
      while (this.haneTrailPoints.length > maxTrail) {
        this.haneTrailPoints.shift();
      }
      const trailTint = this.haneIsPower ? this.haneIsLob ? 7139071 : 16739108 : this.haneIsLob ? 8186111 : this.haneIsSmash ? 16769642 : this.rally >= 6 ? 16752324 : 16774624;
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
            rot = import_phaser5.default.Math.Linear(0.06, -0.07, Math.min(1, f * 1.5)) * (1 - f * 0.45);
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
            rot = import_phaser5.default.Math.Linear(-0.06, 0.07, Math.min(1, f * 1.5)) * (1 - f * 0.45);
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
      this.audio.playInkSplash();
      this.triggerInkSplash(this.haneX, GROUND_Y - 10);
      this.shakeMaxTimer = 0.16;
      this.shakeTimer = 0.16;
      this.shakeIntensity = 7.5;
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
      const drawProgress = import_phaser5.default.Math.Clamp((this.penaltyTimer - 0.25) / 1.1, 0, 1);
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
        const intro = import_phaser5.default.Math.Clamp(this.penaltyTimer / 0.25, 0, 1);
        this.penaltyBrush.setVisible(true);
        this.penaltyBrush.setPosition(
          import_phaser5.default.Math.Linear(cx + 150, cx + 10, intro),
          import_phaser5.default.Math.Linear(cy - 120, faceCenterY, intro)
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
      if (this.penaltyStampSplash && this.penaltyStampSplash.visible) {
        const elapsed = Math.max(0, this.penaltyTimer - 1.4);
        const t = import_phaser5.default.Math.Clamp(elapsed / 0.35, 0, 1);
        this.penaltyStampSplash.setScale(import_phaser5.default.Math.Linear(0.7, 1.55, t));
        this.penaltyStampSplash.setAlpha(Math.max(0, (1 - t) * 0.52));
        if (t >= 1) this.penaltyStampSplash.setVisible(false);
      }
      if (!this.penaltyDone && this.penaltyTimer >= 1.4) {
        this.penaltyDone = true;
        const list = this.penaltyLoser === "player" ? this.playerScribbles : this.cpuScribbles;
        list.push(this.penaltyScribble.type);
        this.refreshHudInk();
        this.refreshCharacterFaceInk();
        this.penaltyContinueText.setVisible(true);
        this.audio.playInkSplash();
        if (this.penaltyStampSplash) {
          this.penaltyStampSplash.setVisible(true);
          this.penaltyStampSplash.setScale(0.7);
          this.penaltyStampSplash.setAlpha(0.55);
        }
        this.shakeMaxTimer = 0.14;
        this.shakeTimer = 0.14;
        this.shakeIntensity = 6;
      }
      if (this.penaltyDone && (this.penaltyTimer >= 2.65 || skipPressed)) {
        this.advanceAfterPenalty();
      }
    }
    advanceAfterPenalty() {
      if (this.round >= MAX_ROUNDS) {
        this.beginMatchCelebration();
        return;
      }
      this.round += 1;
      this.setScreen("playing");
      this.beginRound();
    }
    /** Helper for deterministic verification of any 0..5 win outcome & fortune calligraphy */
    forceMatchEnd(playerWins) {
      const wins = import_phaser5.default.Math.Clamp(Math.round(playerWins), 0, MAX_ROUNDS);
      const losses = MAX_ROUNDS - wins;
      this.round = MAX_ROUNDS;
      this.playerScore = wins;
      this.cpuScore = losses;
      this.playerScribbles = [];
      for (let i = 0; i < losses; i++) {
        this.playerScribbles.push(SCRIBBLE_CATALOG[i % SCRIBBLE_CATALOG.length].type);
      }
      this.cpuScribbles = [];
      for (let i = 0; i < wins; i++) {
        this.cpuScribbles.push(SCRIBBLE_CATALOG[i % SCRIBBLE_CATALOG.length].type);
      }
      this.updateHudTexts();
      this.refreshHudInk();
      this.refreshCharacterFaceInk();
      this.beginMatchCelebration();
    }
    acquireBurst() {
      for (let i = 0; i < this.burstPool.length; i++) {
        if (!this.burstPool[i].active) return this.burstPool[i];
      }
      return null;
    }
    spawnDustPuff(x, y, dirX) {
      const count = dirX === 0 ? 3 : 2;
      for (let i = 0; i < count; i++) {
        const b = this.acquireBurst();
        if (!b) break;
        const spreadX = dirX === 0 ? import_phaser5.default.Math.FloatBetween(-90, 90) : dirX * import_phaser5.default.Math.FloatBetween(35, 95);
        b.active = true;
        b.vx = spreadX + import_phaser5.default.Math.FloatBetween(-18, 18);
        b.vy = import_phaser5.default.Math.FloatBetween(-58, -22);
        b.gravity = 90;
        b.life = 0;
        b.maxLife = import_phaser5.default.Math.FloatBetween(0.28, 0.42);
        b.startScale = import_phaser5.default.Math.FloatBetween(0.45, 0.72);
        b.rotSpeed = import_phaser5.default.Math.FloatBetween(-2.2, 2.2);
        b.sprite.setTexture("dust_puff_tex");
        b.sprite.setTint(16312268);
        b.sprite.setPosition(x + import_phaser5.default.Math.FloatBetween(-14, 14), y);
        b.sprite.setScale(b.startScale);
        b.sprite.setAlpha(0.68);
        b.sprite.setVisible(true);
      }
    }
    spawnCelebrationBurst(x, y, count, festive) {
      for (let i = 0; i < count; i++) {
        const b = this.acquireBurst();
        if (!b) break;
        const a = i / Math.max(1, count) * Math.PI * 2 + import_phaser5.default.Math.FloatBetween(-0.25, 0.25);
        const spd = import_phaser5.default.Math.FloatBetween(110, 320);
        b.active = true;
        b.vx = Math.cos(a) * spd;
        b.vy = Math.sin(a) * spd - 110;
        b.gravity = festive ? 260 : 380;
        b.life = 0;
        b.maxLife = import_phaser5.default.Math.FloatBetween(0.55, 0.95);
        b.startScale = import_phaser5.default.Math.FloatBetween(0.65, 1.15);
        b.rotSpeed = import_phaser5.default.Math.FloatBetween(-5, 5);
        if (festive) {
          const roll = i % 3;
          if (roll === 0) {
            b.sprite.setTexture("confetti_tex");
            b.sprite.setTint(CONFETTI_COLORS[i % CONFETTI_COLORS.length]);
          } else if (roll === 1) {
            b.sprite.setTexture("petal_tex");
            b.sprite.setTint(16760788);
          } else {
            b.sprite.setTexture("spark_tex");
            b.sprite.setTint(16770155);
          }
        } else {
          b.sprite.setTexture(i % 2 === 0 ? "ink_drop_tex" : "spark_tex");
          b.sprite.setTint(i % 2 === 0 ? 1446420 : 14235720);
        }
        b.sprite.setPosition(x, y);
        b.sprite.setScale(b.startScale);
        b.sprite.setAlpha(0.95);
        b.sprite.setVisible(true);
      }
    }
    spawnChargeSpark(x, y, tint) {
      const b = this.acquireBurst();
      if (!b) return;
      b.active = true;
      b.vx = import_phaser5.default.Math.FloatBetween(-30, 30);
      b.vy = import_phaser5.default.Math.FloatBetween(-130, -70);
      b.gravity = -40;
      b.life = 0;
      b.maxLife = 0.32;
      b.startScale = 0.65;
      b.rotSpeed = 0;
      b.sprite.setTexture("spark_tex");
      b.sprite.setTint(tint);
      b.sprite.setPosition(x, y);
      b.sprite.setScale(b.startScale);
      b.sprite.setAlpha(0.95);
      b.sprite.setVisible(true);
    }
    spawnHitBurst(x, y, isPerfect, isMaxPower) {
      const count = isMaxPower ? 22 : isPerfect ? 14 : 7;
      for (let i = 0; i < count; i++) {
        const b = this.acquireBurst();
        if (!b) break;
        const a = i / count * Math.PI * 2 + import_phaser5.default.Math.FloatBetween(-0.2, 0.2);
        const spd = import_phaser5.default.Math.FloatBetween(
          isMaxPower ? 185 : isPerfect ? 145 : 85,
          isMaxPower ? 410 : isPerfect ? 315 : 195
        );
        const useInk = isMaxPower && i % 4 === 0;
        const usePetal = !useInk && i % 3 === 1;
        const key = useInk ? "ink_drop_tex" : usePetal ? "petal_tex" : "spark_tex";
        b.active = true;
        b.vx = Math.cos(a) * spd;
        b.vy = Math.sin(a) * spd - 45;
        b.gravity = usePetal ? 160 : 340;
        b.life = 0;
        b.maxLife = isMaxPower ? 0.54 : isPerfect ? 0.44 : 0.35;
        b.startScale = isMaxPower ? 1.2 : isPerfect ? 0.96 : 0.72;
        b.rotSpeed = usePetal ? import_phaser5.default.Math.FloatBetween(-6, 6) : 0;
        b.sprite.setTexture(key);
        if (useInk) {
          b.sprite.clearTint();
        } else if (isMaxPower && this.haneIsLob) {
          b.sprite.setTint(8318719);
        } else if (isMaxPower && !usePetal) {
          b.sprite.setTint(i % 2 === 0 ? 16765517 : 16734774);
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
      slot.vy = -68;
      slot.life = 0;
      slot.maxLife = 0.68;
      slot.text.setText(label);
      slot.text.setFontSize(`${size}px`);
      slot.text.setColor(color);
      slot.text.setPosition(x, y);
      slot.text.setAlpha(1);
      slot.text.setVisible(true);
    }
    triggerImpactRing(x, y, tint, maxScale, doubleRing = false) {
      this.impactRingMaxTimer = 0.28;
      this.impactRingTimer = this.impactRingMaxTimer;
      this.impactRingMaxScale = maxScale;
      this.impactRingSprite.setPosition(x, y);
      this.impactRingSprite.setTint(tint);
      this.impactRingSprite.setScale(0.35);
      this.impactRingSprite.setAlpha(0.95);
      this.impactRingSprite.setVisible(true);
      if (doubleRing) {
        this.impactRing2MaxTimer = 0.38;
        this.impactRing2Timer = this.impactRing2MaxTimer;
        this.impactRing2MaxScale = maxScale * 1.32;
        this.impactRing2Sprite.setPosition(x, y);
        this.impactRing2Sprite.setTint(16774614);
        this.impactRing2Sprite.setScale(0.2);
        this.impactRing2Sprite.setAlpha(0.82);
        this.impactRing2Sprite.setVisible(true);
        this.impactFlashTimer = 0.14;
        this.impactFlashSprite.setPosition(x, y);
        this.impactFlashSprite.setTint(tint);
        this.impactFlashSprite.setScale(1.1);
        this.impactFlashSprite.setAlpha(0.85);
        this.impactFlashSprite.setVisible(true);
      }
    }
    updateImpactRing(dt) {
      if (this.impactRingTimer > 0) {
        this.impactRingTimer = Math.max(0, this.impactRingTimer - dt);
        const t = 1 - this.impactRingTimer / Math.max(this.impactRingMaxTimer, 0.01);
        const ease = 1 - (1 - t) * (1 - t);
        this.impactRingSprite.setScale(import_phaser5.default.Math.Linear(0.35, this.impactRingMaxScale, ease));
        this.impactRingSprite.setAlpha(1 - t);
        if (this.impactRingTimer <= 0) {
          this.impactRingSprite.setVisible(false);
        }
      }
      if (this.impactRing2Timer > 0) {
        this.impactRing2Timer = Math.max(0, this.impactRing2Timer - dt);
        const t = 1 - this.impactRing2Timer / Math.max(this.impactRing2MaxTimer, 0.01);
        const ease = 1 - (1 - t) * (1 - t);
        this.impactRing2Sprite.setScale(import_phaser5.default.Math.Linear(0.2, this.impactRing2MaxScale, ease));
        this.impactRing2Sprite.setAlpha((1 - t) * 0.8);
        if (this.impactRing2Timer <= 0) {
          this.impactRing2Sprite.setVisible(false);
        }
      }
      if (this.impactFlashTimer > 0) {
        this.impactFlashTimer = Math.max(0, this.impactFlashTimer - dt);
        const ratio = this.impactFlashTimer / 0.14;
        this.impactFlashSprite.setScale(0.75 + (1 - ratio) * 0.75);
        this.impactFlashSprite.setAlpha(ratio * 0.85);
        if (this.impactFlashTimer <= 0) {
          this.impactFlashSprite.setVisible(false);
        }
      }
    }
    triggerInkSplash(x, y) {
      this.inkSplashTimer = 0.42;
      this.inkSplashSprite.setPosition(x, y);
      this.inkSplashSprite.setRotation(import_phaser5.default.Math.FloatBetween(0, Math.PI * 2));
      this.inkSplashSprite.setScale(0.5);
      this.inkSplashSprite.setAlpha(0.92);
      this.inkSplashSprite.setVisible(true);
      for (let i = 0; i < 8; i++) {
        const b = this.acquireBurst();
        if (!b) break;
        const ang = import_phaser5.default.Math.FloatBetween(-Math.PI * 0.92, -Math.PI * 0.08);
        const spd = import_phaser5.default.Math.FloatBetween(90, 240);
        b.active = true;
        b.vx = Math.cos(ang) * spd;
        b.vy = Math.sin(ang) * spd;
        b.gravity = 420;
        b.life = 0;
        b.maxLife = 0.42;
        b.startScale = import_phaser5.default.Math.FloatBetween(0.55, 0.95);
        b.rotSpeed = 0;
        b.sprite.setTexture("ink_drop_tex");
        b.sprite.clearTint();
        b.sprite.setPosition(x, y);
        b.sprite.setScale(b.startScale);
        b.sprite.setAlpha(0.92);
        b.sprite.setVisible(true);
      }
    }
    updateInkSplash(dt) {
      if (this.inkSplashTimer <= 0) return;
      this.inkSplashTimer = Math.max(0, this.inkSplashTimer - dt);
      const t = 1 - this.inkSplashTimer / 0.42;
      this.inkSplashSprite.setScale(import_phaser5.default.Math.Linear(0.5, 1.35, 1 - (1 - t) * (1 - t)));
      this.inkSplashSprite.setAlpha((1 - t) * 0.85);
      if (this.inkSplashTimer <= 0) {
        this.inkSplashSprite.setVisible(false);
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
        const back = import_phaser5.default.Math.FloatBetween(8, count > 1 ? 52 : 28);
        const spd = import_phaser5.default.Math.FloatBetween(260, 620);
        w.active = true;
        w.vx = -Math.cos(ang) * spd;
        w.vy = -Math.sin(ang) * spd;
        w.life = 0;
        w.maxLife = import_phaser5.default.Math.FloatBetween(0.16, 0.28);
        w.startScaleX = import_phaser5.default.Math.FloatBetween(0.75, 1.55);
        w.startScaleY = import_phaser5.default.Math.FloatBetween(0.45, 0.95);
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
          p.sprite.x = import_phaser5.default.Math.Between(0, WORLD_W + 120);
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
          p.sprite.x = import_phaser5.default.Math.Between(-200, WORLD_W + 240);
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
        if (b.rotSpeed !== 0) {
          b.sprite.rotation += b.rotSpeed * dt;
        }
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
        fortuneRank: getFortuneForWins(this.playerScore).rank,
        playerScribbles: [...this.playerScribbles],
        cpuScribbles: [...this.cpuScribbles],
        player: {
          x: Math.round(this.playerX),
          y: GROUND_Y,
          swinging: this.playerSwingTimer > 0,
          swingType: this.playerSwingType,
          charging: this.isCharging,
          chargeRatio: this.isCharging ? Number(import_phaser5.default.Math.Clamp(this.chargeTime / MAX_CHARGE_TIME, 0, 1).toFixed(2)) : 0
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
        },
        forceMatchEnd(playerWins) {
          self.forceMatchEnd(playerWins);
        }
      };
    }
  };

  // src/main.ts
  var audio = new GameAudio();
  var config = {
    type: import_phaser6.default.AUTO,
    parent: "game-container",
    width: window.innerWidth,
    height: window.innerHeight,
    backgroundColor: "#2b1a14",
    scale: {
      mode: import_phaser6.default.Scale.RESIZE,
      autoCenter: import_phaser6.default.Scale.NO_CENTER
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
  var game = new import_phaser6.default.Game(config);
  game.registry.set("audio", audio);
  game.canvas?.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
  });
  game.canvas?.addEventListener("contextmenu", (e) => {
    e.preventDefault();
  });
})();
//# sourceMappingURL=data:application/json;base64,ewogICJ2ZXJzaW9uIjogMywKICAic291cmNlcyI6IFsiLi4vLi4vdG1wL3BmLWJ1aWxkLXBoYXNlci1zaGltLUhadmgwSy9waGFzZXItZ2xvYmFsLXNoaW0uY2pzIiwgIi4uL3NyYy9tYWluLnRzIiwgIi4uLy4uL29wdC9waWxsb3dmb3J0L3dlYi1raXQvcGxhdGZvcm0udHMiLCAiLi4vLi4vb3B0L3BpbGxvd2ZvcnQvd2ViLWtpdC9hdWRpby50cyIsICIuLi9zcmMvZ2FtZUF1ZGlvLnRzIiwgIi4uL3NyYy9zY2VuZXMvQm9vdFNjZW5lLnRzIiwgIi4uL3NyYy9zY2VuZXMvSGFuZXRzdWtpU2NlbmUudHMiLCAiLi4vc3JjL2NhbGxpZ3JhcGh5UmVuZGVyZXIudHMiLCAiLi4vc3JjL2lucHV0TWFuYWdlci50cyIsICIuLi9zcmMvaW5rUmVuZGVyZXIudHMiLCAiLi4vc3JjL3R5cGVzLnRzIl0sCiAgInNvdXJjZXNDb250ZW50IjogWyJtb2R1bGUuZXhwb3J0cyA9IGdsb2JhbFRoaXMuUGhhc2VyO1xuIiwgImltcG9ydCBQaGFzZXIgZnJvbSAncGhhc2VyJztcbmltcG9ydCB7IEdhbWVBdWRpbyB9IGZyb20gJy4vZ2FtZUF1ZGlvJztcbmltcG9ydCB7IEJvb3RTY2VuZSB9IGZyb20gJy4vc2NlbmVzL0Jvb3RTY2VuZSc7XG5pbXBvcnQgeyBIYW5ldHN1a2lTY2VuZSB9IGZyb20gJy4vc2NlbmVzL0hhbmV0c3VraVNjZW5lJztcblxuY29uc3QgYXVkaW8gPSBuZXcgR2FtZUF1ZGlvKCk7XG5cbi8vIEdQVS1hY2NlbGVyYXRlZCBXZWJHTCBjb25maWd1cmF0aW9uIHR1bmVkIGZvciBsb3cgZnJhbWUtdGltZSBhbmQgY3Jpc3AgNjBmcHNcbmNvbnN0IGNvbmZpZzogUGhhc2VyLlR5cGVzLkNvcmUuR2FtZUNvbmZpZyA9IHtcbiAgdHlwZTogUGhhc2VyLkFVVE8sXG4gIHBhcmVudDogJ2dhbWUtY29udGFpbmVyJyxcbiAgd2lkdGg6IHdpbmRvdy5pbm5lcldpZHRoLFxuICBoZWlnaHQ6IHdpbmRvdy5pbm5lckhlaWdodCxcbiAgYmFja2dyb3VuZENvbG9yOiAnIzJiMWExNCcsXG4gIHNjYWxlOiB7XG4gICAgbW9kZTogUGhhc2VyLlNjYWxlLlJFU0laRSxcbiAgICBhdXRvQ2VudGVyOiBQaGFzZXIuU2NhbGUuTk9fQ0VOVEVSLFxuICB9LFxuICByZW5kZXI6IHtcbiAgICBhbnRpYWxpYXM6IHRydWUsXG4gICAgYW50aWFsaWFzR0w6IGZhbHNlLFxuICAgIG1pcG1hcEZpbHRlcjogJ0xJTkVBUl9NSVBNQVBfTElORUFSJyxcbiAgICBwb3dlclByZWZlcmVuY2U6ICdoaWdoLXBlcmZvcm1hbmNlJyxcbiAgICBiYXRjaFNpemU6IDQwOTYsXG4gICAgdHJhbnNwYXJlbnQ6IGZhbHNlLFxuICAgIGRlc3luY2hyb25pemVkOiBmYWxzZSxcbiAgfSxcbiAgaW5wdXQ6IHtcbiAgICBhY3RpdmVQb2ludGVyczogMyxcbiAgfSxcbiAgc2NlbmU6IFtCb290U2NlbmUsIEhhbmV0c3VraVNjZW5lXSxcbn07XG5cbmNvbnN0IGdhbWUgPSBuZXcgUGhhc2VyLkdhbWUoY29uZmlnKTtcbmdhbWUucmVnaXN0cnkuc2V0KCdhdWRpbycsIGF1ZGlvKTtcblxuLy8gR3VhcmQgYWdhaW5zdCBXZWJHTCBjb250ZXh0IGxvc3MgZ3JhY2VmdWxseVxuZ2FtZS5jYW52YXM/LmFkZEV2ZW50TGlzdGVuZXIoJ3dlYmdsY29udGV4dGxvc3QnLCAoZSkgPT4ge1xuICBlLnByZXZlbnREZWZhdWx0KCk7XG59KTtcblxuLy8gUHJldmVudCBicm93c2VyIHJpZ2h0LWNsaWNrIG1lbnUgb24gdGhlIGdhbWUgY2FudmFzIHNvIHJpZ2h0LWNsaWNrIGNhbiBiZSB1c2VkIGZvciB1cHBlcmN1dCBsb2JcbmdhbWUuY2FudmFzPy5hZGRFdmVudExpc3RlbmVyKCdjb250ZXh0bWVudScsIChlKSA9PiB7XG4gIGUucHJldmVudERlZmF1bHQoKTtcbn0pO1xuIiwgIi8qKlxuICogQGZpbGVvdmVydmlldyBQbGF0Zm9ybSBzdG9yYWdlLCBhdXRvLXNhdmUsIGFuZCB0b3VjaC1nYW1lcGFkIGhlbHBlcnMgZm9yXG4gKiBQaWxsb3dmb3J0IFdlYiBnYW1lcy5cbiAqXG4gKiBXcmFwcyBgd2luZG93LnBpbGxvd2ZvcnQ/LnN0b3JhZ2VgICh3aXRoIGEgc2FmZSBgbG9jYWxTdG9yYWdlYCBmYWxsYmFjayBmb3JcbiAqIGxvY2FsIHBsYXl0ZXN0cyBhbmQgc3RhbmRhbG9uZSBwcmV2aWV3cykgYW5kIGB3aW5kb3cucGlsbG93Zm9ydD8uZ2FtZXBhZGBcbiAqIHNvIGdhbWVzIGRvIG5vdCBuZWVkIHRvIHJlLWltcGxlbWVudCBwZXJzaXN0ZW5jZSBwbHVtYmluZyBvciByZWFkIFNESyBgLmQudHNgXG4gKiBmaWxlcyBvbiBldmVyeSBidWlsZC5cbiAqL1xuXG4vKiogQSB0b3VjaC1nYW1lcGFkIGJ1dHRvbiBzcGVjIG1hdGNoaW5nIGBwaWxsb3dmb3J0L2dhbWVwYWQuZC50c2AuICovXG5leHBvcnQgdHlwZSBHYW1lcGFkQnV0dG9uID0gdHJ1ZSB8IHN0cmluZyB8IHtsYWJlbDogc3RyaW5nOyBrZXk6IHN0cmluZ307XG5cbi8qKiBUb3VjaC1nYW1lcGFkIGNvbnRyb2wgbGF5b3V0IG1hdGNoaW5nIGBwaWxsb3dmb3J0L2dhbWVwYWQuZC50c2AuICovXG5leHBvcnQgaW50ZXJmYWNlIEdhbWVwYWRDb250cm9scyB7XG4gIGRwYWQ/OiB0cnVlIHwgJ2Fycm93cycgfCAnd2FzZCc7XG4gIGE/OiBHYW1lcGFkQnV0dG9uO1xuICBiPzogR2FtZXBhZEJ1dHRvbjtcbiAgeD86IEdhbWVwYWRCdXR0b247XG4gIHk/OiBHYW1lcGFkQnV0dG9uO1xuICBsb29rPzogKGR4OiBudW1iZXIsIGR5OiBudW1iZXIpID0+IHZvaWQ7XG4gIHpvb20/OiB0cnVlO1xufVxuXG4vKiogT3B0aW9ucyBmb3IgcmVnaXN0ZXJBdXRvU2F2ZSgpLCBtYXRjaGluZyBgcGlsbG93Zm9ydC9zdG9yYWdlLmQudHNgLiAqL1xuZXhwb3J0IGludGVyZmFjZSBBdXRvU2F2ZU9wdGlvbnMge1xuICAvKiogUGVyaW9kaWMgc2F2ZSBpbnRlcnZhbCBpbiBtcyAoZGVmYXVsdCAxMDAwMCwgbWluIDEwMDA7IDAgZGlzYWJsZXMpLiAqL1xuICBpbnRlcnZhbE1zPzogbnVtYmVyO1xuICAvKiogV2hlbiBzZXQsIHBlcnNpc3RzIHRoZSBjYWxsYmFjaydzIHJldHVybiB2YWx1ZSB1bmRlciB0aGlzIHNpbmdsZSBrZXkuICovXG4gIGtleT86IHN0cmluZztcbn1cblxuLyoqIENhbGxiYWNrIHBhc3NlZCB0byByZWdpc3RlckF1dG9TYXZlKCkuICovXG5leHBvcnQgdHlwZSBBdXRvU2F2ZUNhbGxiYWNrID0gKFxuICByZWFzb246IHN0cmluZyxcbikgPT5cbiAgfCBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPlxuICB8IHVua25vd25cbiAgfCB2b2lkXG4gIHwgUHJvbWlzZTxSZWNvcmQ8c3RyaW5nLCB1bmtub3duPiB8IHVua25vd24gfCB2b2lkPjtcblxuaW50ZXJmYWNlIFBpbGxvd2ZvcnRTdG9yYWdlIHtcbiAgZ2V0PFQgPSB1bmtub3duPihrZXk6IHN0cmluZywgZGVmYXVsdFZhbHVlPzogVCk6IFByb21pc2U8VCB8IG51bGw+O1xuICBzZXQ8VD4oa2V5OiBzdHJpbmcsIHZhbHVlOiBUKTogUHJvbWlzZTxUPjtcbiAgZGVsZXRlKGtleTogc3RyaW5nKTogUHJvbWlzZTx2b2lkPjtcbiAgb25BdXRvU2F2ZShjYWxsYmFjazogQXV0b1NhdmVDYWxsYmFjaywgb3B0aW9ucz86IEF1dG9TYXZlT3B0aW9ucyk6ICgpID0+IHZvaWQ7XG59XG5cbmludGVyZmFjZSBQaWxsb3dmb3J0R2xvYmFsIHtcbiAgc3RvcmFnZT86IFBpbGxvd2ZvcnRTdG9yYWdlO1xuICBnYW1lcGFkPzoge1xuICAgIHNldENvbnRyb2xzKGNvbnRyb2xzOiBHYW1lcGFkQ29udHJvbHMgfCBudWxsKTogdm9pZDtcbiAgfTtcbn1cblxuLyoqXG4gKiBNYXggdGltZSAobXMpIHRvIHdhaXQgZm9yIHRoZSBwYXJlbnQtZnJhbWUgc3RvcmFnZSBicmlkZ2UgYmVmb3JlIGZhbGxpbmcgYmFja1xuICogdG8gYGxvY2FsU3RvcmFnZWAuIFByZXZlbnRzIDE1cyBmcmVlemVzIHdoZW4gYSBnYW1lIGlzIGVtYmVkZGVkIGluIGFuIGlmcmFtZVxuICogd2l0aG91dCBQaWxsb3dmb3J0J3Mgc3RvcmFnZSBob3N0IChlLmcuIFppcGxpbmUgU3hTIG9yIENyb3dkUGl4KS5cbiAqL1xuY29uc3QgSE9TVF9TVE9SQUdFX1RJTUVPVVRfTVMgPSAyMDAwO1xuXG4vKiogU3RvcmFnZSBpbnN0YW5jZXMgdGhhdCB0aW1lZCBvdXQgd2l0aCBubyBob3N0IHJlc3BvbmRlciAoY2lyY3VpdCBicmVha2VyKS4gKi9cbmNvbnN0IHRpbWVkT3V0U3RvcmFnZXMgPSBuZXcgV2Vha1NldDxQaWxsb3dmb3J0U3RvcmFnZT4oKTtcblxuZnVuY3Rpb24gZ2V0UGlsbG93Zm9ydCgpOiBQaWxsb3dmb3J0R2xvYmFsIHwgdW5kZWZpbmVkIHtcbiAgcmV0dXJuIChnbG9iYWxUaGlzIGFzIHtwaWxsb3dmb3J0PzogUGlsbG93Zm9ydEdsb2JhbH0pLnBpbGxvd2ZvcnQ7XG59XG5cbmZ1bmN0aW9uIGNhbGxIb3N0U3RvcmFnZTxUPihcbiAgc3RvcmFnZTogUGlsbG93Zm9ydFN0b3JhZ2UsXG4gIGZuOiAoKSA9PiBQcm9taXNlPFQ+LFxuKTogUHJvbWlzZTxUPiB7XG4gIGlmICh0aW1lZE91dFN0b3JhZ2VzLmhhcyhzdG9yYWdlKSkge1xuICAgIHJldHVybiBQcm9taXNlLnJlamVjdChuZXcgRXJyb3IoJ0hvc3Qgc3RvcmFnZSB0aW1lZCBvdXQnKSk7XG4gIH1cbiAgcmV0dXJuIG5ldyBQcm9taXNlPFQ+KChyZXNvbHZlLCByZWplY3QpID0+IHtcbiAgICBsZXQgc2V0dGxlZCA9IGZhbHNlO1xuICAgIGNvbnN0IHRpbWVyID0gc2V0VGltZW91dCgoKSA9PiB7XG4gICAgICBpZiAoc2V0dGxlZCkgcmV0dXJuO1xuICAgICAgc2V0dGxlZCA9IHRydWU7XG4gICAgICB0aW1lZE91dFN0b3JhZ2VzLmFkZChzdG9yYWdlKTtcbiAgICAgIGNvbnNvbGUud2FybihcbiAgICAgICAgJ1t3ZWIta2l0XSBob3N0IHN0b3JhZ2UgdGltZWQgb3V0OyBmYWxsaW5nIGJhY2sgdG8gbG9jYWxTdG9yYWdlIGZvciB0aGlzIHNlc3Npb24uJyxcbiAgICAgICk7XG4gICAgICByZWplY3QobmV3IEVycm9yKCdIb3N0IHN0b3JhZ2UgdGltZWQgb3V0JykpO1xuICAgIH0sIEhPU1RfU1RPUkFHRV9USU1FT1VUX01TKTtcblxuICAgIFByb21pc2UucmVzb2x2ZSgpXG4gICAgICAudGhlbihmbilcbiAgICAgIC50aGVuKFxuICAgICAgICAodmFsdWUpID0+IHtcbiAgICAgICAgICBjbGVhclRpbWVvdXQodGltZXIpO1xuICAgICAgICAgIGlmICghc2V0dGxlZCkge1xuICAgICAgICAgICAgc2V0dGxlZCA9IHRydWU7XG4gICAgICAgICAgICByZXNvbHZlKHZhbHVlKTtcbiAgICAgICAgICB9XG4gICAgICAgIH0sXG4gICAgICAgIChlcnIpID0+IHtcbiAgICAgICAgICBjbGVhclRpbWVvdXQodGltZXIpO1xuICAgICAgICAgIGlmICghc2V0dGxlZCkge1xuICAgICAgICAgICAgc2V0dGxlZCA9IHRydWU7XG4gICAgICAgICAgICByZWplY3QoZXJyKTtcbiAgICAgICAgICB9XG4gICAgICAgIH0sXG4gICAgICApO1xuICB9KTtcbn1cblxuZnVuY3Rpb24gcmVhZExvY2FsU3RvcmFnZTxUPihrZXk6IHN0cmluZywgZGVmYXVsdFZhbHVlOiBUKTogVCB7XG4gIHRyeSB7XG4gICAgY29uc3QgcmF3ID0gZ2xvYmFsVGhpcy5sb2NhbFN0b3JhZ2U/LmdldEl0ZW0oa2V5KTtcbiAgICBpZiAocmF3ID09PSBudWxsIHx8IHJhdyA9PT0gdW5kZWZpbmVkKSByZXR1cm4gZGVmYXVsdFZhbHVlO1xuICAgIHJldHVybiBKU09OLnBhcnNlKHJhdykgYXMgVDtcbiAgfSBjYXRjaCB7XG4gICAgcmV0dXJuIGRlZmF1bHRWYWx1ZTtcbiAgfVxufVxuXG5mdW5jdGlvbiB3cml0ZUxvY2FsU3RvcmFnZShrZXk6IHN0cmluZywgdmFsdWU6IHVua25vd24pOiB2b2lkIHtcbiAgdHJ5IHtcbiAgICBpZiAodmFsdWUgPT09IHVuZGVmaW5lZCkge1xuICAgICAgZ2xvYmFsVGhpcy5sb2NhbFN0b3JhZ2U/LnJlbW92ZUl0ZW0oa2V5KTtcbiAgICAgIHJldHVybjtcbiAgICB9XG4gICAgY29uc3Qgc2VyaWFsaXplZCA9IEpTT04uc3RyaW5naWZ5KHZhbHVlKTtcbiAgICBpZiAoc2VyaWFsaXplZCAhPT0gdW5kZWZpbmVkKSB7XG4gICAgICBnbG9iYWxUaGlzLmxvY2FsU3RvcmFnZT8uc2V0SXRlbShrZXksIHNlcmlhbGl6ZWQpO1xuICAgIH1cbiAgfSBjYXRjaCB7XG4gICAgLy8gT3BhcXVlIGJsb2I6IGlmcmFtZXMgYW5kIHF1b3RhIGVycm9ycyB0aHJvdzsgaWdub3JlIHNhZmVseS5cbiAgfVxufVxuXG4vKipcbiAqIFJlYWRzIHBlcnNpc3RlZCBKU09OIGZvciBga2V5YCwgZmFsbGluZyBiYWNrIHRvIGBsb2NhbFN0b3JhZ2VgIGFuZCB0aGVuXG4gKiBgZGVmYXVsdFZhbHVlYCB3aGVuIG1pc3Npbmcgb3IgdW5yZWFkYWJsZS5cbiAqL1xuZXhwb3J0IGFzeW5jIGZ1bmN0aW9uIGxvYWRTdGF0ZTxUPihrZXk6IHN0cmluZywgZGVmYXVsdFZhbHVlOiBUKTogUHJvbWlzZTxUPiB7XG4gIGNvbnN0IHN0b3JhZ2UgPSBnZXRQaWxsb3dmb3J0KCk/LnN0b3JhZ2U7XG4gIGlmIChzdG9yYWdlPy5nZXQpIHtcbiAgICB0cnkge1xuICAgICAgY29uc3QgdmFsdWUgPSBhd2FpdCBjYWxsSG9zdFN0b3JhZ2Uoc3RvcmFnZSwgKCkgPT5cbiAgICAgICAgc3RvcmFnZS5nZXQ8VD4oa2V5LCBkZWZhdWx0VmFsdWUpLFxuICAgICAgKTtcbiAgICAgIHJldHVybiB2YWx1ZSA9PT0gbnVsbCB8fCB2YWx1ZSA9PT0gdW5kZWZpbmVkID8gZGVmYXVsdFZhbHVlIDogdmFsdWU7XG4gICAgfSBjYXRjaCB7XG4gICAgICAvLyBGYWxsIHRocm91Z2ggdG8gbG9jYWxTdG9yYWdlIGZhbGxiYWNrLlxuICAgIH1cbiAgfVxuICByZXR1cm4gcmVhZExvY2FsU3RvcmFnZShrZXksIGRlZmF1bHRWYWx1ZSk7XG59XG5cbi8qKlxuICogUGVyc2lzdHMgSlNPTi1zZXJpYWxpemFibGUgYHZhbHVlYCB1bmRlciBga2V5YCB2aWEgcGxhdGZvcm0gc3RvcmFnZSwgZmFsbGluZ1xuICogYmFjayB0byBgbG9jYWxTdG9yYWdlYC4gTmV2ZXIgdGhyb3dzIG9uIHN0b3JhZ2UgdW5hdmFpbGFiaWxpdHkuXG4gKi9cbmV4cG9ydCBhc3luYyBmdW5jdGlvbiBzYXZlU3RhdGU8VD4oa2V5OiBzdHJpbmcsIHZhbHVlOiBUKTogUHJvbWlzZTxUPiB7XG4gIGNvbnN0IHN0b3JhZ2UgPSBnZXRQaWxsb3dmb3J0KCk/LnN0b3JhZ2U7XG4gIGlmIChzdG9yYWdlPy5zZXQpIHtcbiAgICB0cnkge1xuICAgICAgcmV0dXJuIGF3YWl0IGNhbGxIb3N0U3RvcmFnZShzdG9yYWdlLCAoKSA9PiBzdG9yYWdlLnNldChrZXksIHZhbHVlKSk7XG4gICAgfSBjYXRjaCB7XG4gICAgICAvLyBGYWxsIHRocm91Z2ggdG8gbG9jYWxTdG9yYWdlIGZhbGxiYWNrLlxuICAgIH1cbiAgfVxuICB3cml0ZUxvY2FsU3RvcmFnZShrZXksIHZhbHVlKTtcbiAgcmV0dXJuIHZhbHVlO1xufVxuXG4vKiogRGVsZXRlcyBga2V5YCBmcm9tIHBsYXRmb3JtIHN0b3JhZ2UgKG9yIGBsb2NhbFN0b3JhZ2VgIGZhbGxiYWNrKS4gKi9cbmV4cG9ydCBhc3luYyBmdW5jdGlvbiBkZWxldGVTdGF0ZShrZXk6IHN0cmluZyk6IFByb21pc2U8dm9pZD4ge1xuICBjb25zdCBzdG9yYWdlID0gZ2V0UGlsbG93Zm9ydCgpPy5zdG9yYWdlO1xuICBpZiAoc3RvcmFnZT8uZGVsZXRlKSB7XG4gICAgdHJ5IHtcbiAgICAgIGF3YWl0IGNhbGxIb3N0U3RvcmFnZShzdG9yYWdlLCAoKSA9PiBzdG9yYWdlLmRlbGV0ZShrZXkpKTtcbiAgICAgIHJldHVybjtcbiAgICB9IGNhdGNoIHtcbiAgICAgIC8vIEZhbGwgdGhyb3VnaCB0byBsb2NhbFN0b3JhZ2UgZmFsbGJhY2suXG4gICAgfVxuICB9XG4gIHRyeSB7XG4gICAgZ2xvYmFsVGhpcy5sb2NhbFN0b3JhZ2U/LnJlbW92ZUl0ZW0oa2V5KTtcbiAgfSBjYXRjaCB7XG4gICAgLy8gSWdub3JlIGluIG9wYXF1ZSBpZnJhbWVzLlxuICB9XG59XG5cbmZ1bmN0aW9uIG1pcnJvckF1dG9TYXZlVG9Mb2NhbFN0b3JhZ2UoXG4gIGRhdGE6IHVua25vd24sXG4gIG9wdGlvbnM6IEF1dG9TYXZlT3B0aW9ucyxcbik6IHZvaWQge1xuICBpZiAoZGF0YSA9PT0gdW5kZWZpbmVkIHx8IGRhdGEgPT09IG51bGwpIHJldHVybjtcbiAgaWYgKG9wdGlvbnMua2V5KSB7XG4gICAgd3JpdGVMb2NhbFN0b3JhZ2Uob3B0aW9ucy5rZXksIGRhdGEpO1xuICB9IGVsc2UgaWYgKHR5cGVvZiBkYXRhID09PSAnb2JqZWN0JyAmJiAhQXJyYXkuaXNBcnJheShkYXRhKSkge1xuICAgIGZvciAoY29uc3QgW2ssIHZdIG9mIE9iamVjdC5lbnRyaWVzKGRhdGEgYXMgUmVjb3JkPHN0cmluZywgdW5rbm93bj4pKSB7XG4gICAgICBpZiAodiAhPT0gdW5kZWZpbmVkKSB3cml0ZUxvY2FsU3RvcmFnZShrLCB2KTtcbiAgICB9XG4gIH1cbn1cblxuYXN5bmMgZnVuY3Rpb24gcGVyc2lzdEF1dG9TYXZlUmVzdWx0KFxuICBkYXRhOiB1bmtub3duLFxuICBvcHRpb25zOiBBdXRvU2F2ZU9wdGlvbnMsXG4pOiBQcm9taXNlPHZvaWQ+IHtcbiAgaWYgKGRhdGEgPT09IHVuZGVmaW5lZCB8fCBkYXRhID09PSBudWxsKSByZXR1cm47XG4gIGlmIChvcHRpb25zLmtleSkge1xuICAgIGF3YWl0IHNhdmVTdGF0ZShvcHRpb25zLmtleSwgZGF0YSk7XG4gIH0gZWxzZSBpZiAodHlwZW9mIGRhdGEgPT09ICdvYmplY3QnICYmICFBcnJheS5pc0FycmF5KGRhdGEpKSB7XG4gICAgYXdhaXQgUHJvbWlzZS5hbGwoXG4gICAgICBPYmplY3QuZW50cmllcyhkYXRhIGFzIFJlY29yZDxzdHJpbmcsIHVua25vd24+KVxuICAgICAgICAuZmlsdGVyKChbLCB2XSkgPT4gdiAhPT0gdW5kZWZpbmVkKVxuICAgICAgICAubWFwKChbaywgdl0pID0+IHNhdmVTdGF0ZShrLCB2KSksXG4gICAgKTtcbiAgfVxufVxuXG4vKipcbiAqIFJlZ2lzdGVycyBhbiBhdXRvLXNhdmUgY2FsbGJhY2sgdXNpbmcgYHBpbGxvd2ZvcnQuc3RvcmFnZS5vbkF1dG9TYXZlYCB3aGVuXG4gKiBhdmFpbGFibGUsIG9yIGZhbGxzIGJhY2sgdG8gYHZpc2liaWxpdHljaGFuZ2VgLCBgcGFnZWhpZGVgLCBhbmQgYSBwZXJpb2RpY1xuICogdGltZXIgd3JpdGluZyB0aHJvdWdoIGBzYXZlU3RhdGVgLiBSZXR1cm5zIGB1bnN1YnNjcmliZSgpYC5cbiAqL1xuZXhwb3J0IGZ1bmN0aW9uIHJlZ2lzdGVyQXV0b1NhdmUoXG4gIGNhbGxiYWNrOiBBdXRvU2F2ZUNhbGxiYWNrLFxuICBvcHRpb25zOiBBdXRvU2F2ZU9wdGlvbnMgPSB7fSxcbik6ICgpID0+IHZvaWQge1xuICBjb25zdCBzdG9yYWdlID0gZ2V0UGlsbG93Zm9ydCgpPy5zdG9yYWdlO1xuICBpZiAoc3RvcmFnZT8ub25BdXRvU2F2ZSAmJiAhdGltZWRPdXRTdG9yYWdlcy5oYXMoc3RvcmFnZSkpIHtcbiAgICByZXR1cm4gc3RvcmFnZS5vbkF1dG9TYXZlKGFzeW5jIChyZWFzb24pID0+IHtcbiAgICAgIGNvbnN0IGRhdGEgPSBhd2FpdCBjYWxsYmFjayhyZWFzb24pO1xuICAgICAgaWYgKHRpbWVkT3V0U3RvcmFnZXMuaGFzKHN0b3JhZ2UpKSB7XG4gICAgICAgIGF3YWl0IHBlcnNpc3RBdXRvU2F2ZVJlc3VsdChkYXRhLCBvcHRpb25zKTtcbiAgICAgICAgcmV0dXJuIHVuZGVmaW5lZDtcbiAgICAgIH1cbiAgICAgIC8vIE1pcnJvciB0byBsb2NhbFN0b3JhZ2UgKGNhdWdodCBuby1vcCBpbiByZWFsIFBpbGxvd2ZvcnQgZ2FtZSBpZnJhbWVzKVxuICAgICAgLy8gc28gaG9zdGxlc3MgaWZyYW1lcyBzdGlsbCBwZXJzaXN0IGlmIG5vIGVhcmxpZXIgcmVhZCB0aW1lZCBvdXQsIHdoaWxlXG4gICAgICAvLyByZXR1cm5pbmcgYGRhdGFgIHByZXNlcnZlcyBzdG9yYWdlLmpzJ3Mgc2V0QmF0Y2ggKyBmbHVzaEltbWVkaWF0ZS5cbiAgICAgIG1pcnJvckF1dG9TYXZlVG9Mb2NhbFN0b3JhZ2UoZGF0YSwgb3B0aW9ucyk7XG4gICAgICByZXR1cm4gZGF0YTtcbiAgICB9LCBvcHRpb25zKTtcbiAgfVxuXG4gIGxldCBkaXNwb3NlZCA9IGZhbHNlO1xuICBjb25zdCBydW4gPSBhc3luYyAocmVhc29uOiBzdHJpbmcpID0+IHtcbiAgICBpZiAoZGlzcG9zZWQpIHJldHVybjtcbiAgICB0cnkge1xuICAgICAgY29uc3QgZGF0YSA9IGF3YWl0IGNhbGxiYWNrKHJlYXNvbik7XG4gICAgICBhd2FpdCBwZXJzaXN0QXV0b1NhdmVSZXN1bHQoZGF0YSwgb3B0aW9ucyk7XG4gICAgfSBjYXRjaCAoZXJyb3IpIHtcbiAgICAgIGNvbnNvbGUuZXJyb3IoJ1t3ZWIta2l0XSBhdXRvLXNhdmU6JywgZXJyb3IpO1xuICAgIH1cbiAgfTtcblxuICBjb25zdCBhYm9ydCA9IG5ldyBBYm9ydENvbnRyb2xsZXIoKTtcbiAgY29uc3QgbGlzdGVuZXJPcHRzID0ge3NpZ25hbDogYWJvcnQuc2lnbmFsfTtcbiAgY29uc3QgZG9jID0gKGdsb2JhbFRoaXMgYXMge2RvY3VtZW50PzogRG9jdW1lbnR9KS5kb2N1bWVudDtcbiAgY29uc3Qgd2luID0gKGdsb2JhbFRoaXMgYXMge3dpbmRvdz86IFdpbmRvd30pLndpbmRvdztcbiAgZG9jPy5hZGRFdmVudExpc3RlbmVyKFxuICAgICd2aXNpYmlsaXR5Y2hhbmdlJyxcbiAgICAoKSA9PiB7XG4gICAgICBpZiAoZG9jPy52aXNpYmlsaXR5U3RhdGUgPT09ICdoaWRkZW4nKSB2b2lkIHJ1bigndmlzaWJpbGl0eWNoYW5nZScpO1xuICAgIH0sXG4gICAgbGlzdGVuZXJPcHRzLFxuICApO1xuICB3aW4/LmFkZEV2ZW50TGlzdGVuZXIoJ3BhZ2VoaWRlJywgKCkgPT4gdm9pZCBydW4oJ3BhZ2VoaWRlJyksIGxpc3RlbmVyT3B0cyk7XG5cbiAgY29uc3QgcmF3SW50ZXJ2YWwgPSBvcHRpb25zLmludGVydmFsTXMgPz8gMTAwMDA7XG4gIGxldCB0aW1lcjogUmV0dXJuVHlwZTx0eXBlb2Ygc2V0SW50ZXJ2YWw+IHwgbnVsbCA9IG51bGw7XG4gIGlmIChOdW1iZXIuaXNGaW5pdGUocmF3SW50ZXJ2YWwpICYmIHJhd0ludGVydmFsID4gMCkge1xuICAgIGNvbnN0IGNsYW1wZWRNcyA9IE1hdGgubWF4KDEwMDAsIHJhd0ludGVydmFsKTtcbiAgICB0aW1lciA9IHNldEludGVydmFsKCgpID0+IHZvaWQgcnVuKCdpbnRlcnZhbCcpLCBjbGFtcGVkTXMpO1xuICB9XG5cbiAgcmV0dXJuICgpID0+IHtcbiAgICBkaXNwb3NlZCA9IHRydWU7XG4gICAgYWJvcnQuYWJvcnQoKTtcbiAgICBpZiAodGltZXIgIT09IG51bGwpIGNsZWFySW50ZXJ2YWwodGltZXIpO1xuICB9O1xufVxuXG4vKipcbiAqIFNob3dzIG9yIHVwZGF0ZXMgdG91Y2ggY29udHJvbHMgb24gcGhvbmVzLCBvciBoaWRlcyB0aGVtIHdoZW4gYG51bGxgLlxuICogU2FmZSBuby1vcCB3aGVuIHRoZSB0b3VjaC1nYW1lcGFkIHNjcmlwdCBpcyBub3QgbG9hZGVkLlxuICovXG5leHBvcnQgZnVuY3Rpb24gc2V0VG91Y2hDb250cm9scyhjb250cm9sczogR2FtZXBhZENvbnRyb2xzIHwgbnVsbCk6IHZvaWQge1xuICB0cnkge1xuICAgIChcbiAgICAgIGdsb2JhbFRoaXMgYXMge3BpbGxvd2ZvcnQ/OiBQaWxsb3dmb3J0R2xvYmFsfVxuICAgICkucGlsbG93Zm9ydD8uZ2FtZXBhZD8uc2V0Q29udHJvbHMoY29udHJvbHMpO1xuICB9IGNhdGNoIHtcbiAgICAvLyBJZ25vcmUgaWYgdG91Y2gtZ2FtZXBhZCBob3N0IHNjcmlwdCBpcyB1bmF2YWlsYWJsZS5cbiAgfVxufVxuIiwgIi8qKlxuICogQGZpbGVvdmVydmlldyBFbmdpbmUtYWdub3N0aWMgV2ViIEF1ZGlvIHBsdW1iaW5nIGZvciBQaWxsb3dmb3J0IFdlYiBnYW1lcy5cbiAqXG4gKiBIYW5kbGVzIGZpcnN0LWdlc3R1cmUgQXVkaW9Db250ZXh0IHVubG9jaywgaWZyYW1lLXNhZmUgYGZldGNoKHN0cmluZylgIGF1ZGlvXG4gKiBsb2FkaW5nLCBsb29waW5nIEJHTSB3aXRoIGNyb3NzZmFkZS9zdG9wLCByYXRlLWxpbWl0ZWQgb25lLXNob3QgU0ZYLCB2b2x1bWVcbiAqIGJ1c2VzLCBhbmQgb3B0aW9uYWwgbXV0ZSBwZXJzaXN0ZW5jZS4gQ29udGFpbnMgbm8gcHJlc2V0IHNvdW5kczsgZXhwb3Nlc1xuICogYGNvbnRleHRgIGFuZCBgc2Z4R2FpbmAvYGJnbUdhaW5gIHNvIGdhbWVzIHdpdGggY3VzdG9tIFdlYiBBdWRpbyBzeW50aHMgY2FuXG4gKiBjb25uZWN0IGludG8gdGhlIHNhbWUgdW5sb2NrZWQsIG11dGUtYXdhcmUgYnVzLlxuICovXG5cbmltcG9ydCB7bG9hZFN0YXRlLCBzYXZlU3RhdGV9IGZyb20gJ0BwaWxsb3dmb3J0L3dlYi1raXQvcGxhdGZvcm0nO1xuXG4vKiogT3B0aW9ucyBmb3IgY3JlYXRlQXVkaW8oKS4gKi9cbmV4cG9ydCBpbnRlcmZhY2UgQXVkaW9PcHRpb25zIHtcbiAgLyoqIEluaXRpYWwgQkdNIGJ1cyBnYWluIGluIFswLCAxXS4gRGVmYXVsdCAwLjUuICovXG4gIGJnbVZvbHVtZT86IG51bWJlcjtcbiAgLyoqIEluaXRpYWwgU0ZYIGJ1cyBnYWluIGluIFswLCAxXS4gRGVmYXVsdCAwLjguICovXG4gIHNmeFZvbHVtZT86IG51bWJlcjtcbiAgLyoqIEluaXRpYWwgbXV0ZSBzdGF0ZSAob3ZlcnJpZGRlbiBpZiBgbXV0ZVN0b3JhZ2VLZXlgIGhhcyBhIHNhdmVkIHZhbHVlKS4gKi9cbiAgbXV0ZWQ/OiBib29sZWFuO1xuICAvKiogV2hlbiBzZXQsIGxvYWRzIGFuZCBwZXJzaXN0cyB0aGUgbXV0ZSBib29sZWFuIHVuZGVyIHRoaXMgc3RvcmFnZSBrZXkuICovXG4gIG11dGVTdG9yYWdlS2V5Pzogc3RyaW5nO1xuICAvKiogRGVmYXVsdCBtaW5pbXVtIG1zIGJldHdlZW4gaWRlbnRpY2FsIFNGWCBwbGF5cy4gRGVmYXVsdCA0MC4gKi9cbiAgZGVmYXVsdFNmeE1pbkdhcE1zPzogbnVtYmVyO1xuICAvKiogVGVzdCBob29rIGZvciBzdXBwbHlpbmcgYSBmYWtlIEF1ZGlvQ29udGV4dC4gKi9cbiAgY3JlYXRlQ29udGV4dD86ICgpID0+IEF1ZGlvQ29udGV4dDtcbiAgLyoqIFRlc3QgaG9vayBmb3IgdGhlIG1vbm90b25pYyBjbG9jayAobXMpLiBEZWZhdWx0cyB0byBgcGVyZm9ybWFuY2Uubm93YC4gKi9cbiAgbm93PzogKCkgPT4gbnVtYmVyO1xufVxuXG4vKiogT3B0aW9ucyBmb3IgcGxheUJnbSgpLiAqL1xuZXhwb3J0IGludGVyZmFjZSBCZ21QbGF5T3B0aW9ucyB7XG4gIGxvb3A/OiBib29sZWFuO1xuICAvKiogUGVyLXRyYWNrIGdhaW4gbXVsdGlwbGllciBpbiBbMCwgMV0uIERlZmF1bHQgMS4gKi9cbiAgdm9sdW1lPzogbnVtYmVyO1xuICAvKiogT3B0aW9uYWwgZmFkZS1pbi9vdXQgZHVyYXRpb24gaW4gbXMuIERlZmF1bHQgMC4gKi9cbiAgZmFkZU1zPzogbnVtYmVyO1xufVxuXG4vKiogT3B0aW9ucyBmb3IgcGxheVNmeCgpLiAqL1xuZXhwb3J0IGludGVyZmFjZSBTZnhQbGF5T3B0aW9ucyB7XG4gIC8qKiBQZXItcGxheSBnYWluIG11bHRpcGxpZXIgaW4gWzAsIDFdLiBEZWZhdWx0IDEuICovXG4gIHZvbHVtZT86IG51bWJlcjtcbiAgLyoqIEJhc2UgcGxheWJhY2sgcmF0ZS4gRGVmYXVsdCAxLiAqL1xuICByYXRlPzogbnVtYmVyO1xuICAvKiogUmFuZG9tIFx1MDBCMSBwbGF5YmFjayByYXRlIHNwcmVhZCAoZS5nLiAwLjA4IFx1MjE5MiBbcmF0ZS0wLjA4LCByYXRlKzAuMDhdKS4gKi9cbiAgaml0dGVyPzogbnVtYmVyO1xuICAvKiogTWluaW11bSBtcyBiZXR3ZWVuIHBsYXlzIG9mIHRoZSBzYW1lIGtleS4gRGVmYXVsdHMgdG8gYGRlZmF1bHRTZnhNaW5HYXBNc2AuICovXG4gIG1pbkdhcE1zPzogbnVtYmVyO1xufVxuXG4vKiogSGFuZGxlIHJldHVybmVkIGJ5IGNyZWF0ZUF1ZGlvKCkuICovXG5leHBvcnQgaW50ZXJmYWNlIEF1ZGlvTWFuYWdlciB7XG4gIC8qKiBVbmxvY2tlZCBBdWRpb0NvbnRleHQgKG51bGwgYmVmb3JlIGZpcnN0IHVubG9jayBvciB3aGVuIHVuc3VwcG9ydGVkKS4gKi9cbiAgcmVhZG9ubHkgY29udGV4dDogQXVkaW9Db250ZXh0IHwgbnVsbDtcbiAgLyoqIEJHTSBnYWluIGJ1cyBmb3IgY3VzdG9tIHJvdXRpbmcuICovXG4gIHJlYWRvbmx5IGJnbUdhaW46IEdhaW5Ob2RlIHwgbnVsbDtcbiAgLyoqIFNGWCBnYWluIGJ1cyBmb3IgY3VzdG9tIFdlYiBBdWRpbyBzeW50aHMuICovXG4gIHJlYWRvbmx5IHNmeEdhaW46IEdhaW5Ob2RlIHwgbnVsbDtcbiAgLyoqIExhemlseSBjcmVhdGVzIGFuZCByZXN1bWVzIHRoZSBBdWRpb0NvbnRleHQ7IHNhZmUgdG8gY2FsbCByZXBlYXRlZGx5LiAqL1xuICB1bmxvY2soKTogUHJvbWlzZTx2b2lkPjtcbiAgLyoqIFByZWxvYWRzIG5hbWVkIGF1ZGlvIFVSTHMgaW4gcGFyYWxsZWw7IG5ldmVyIHJlamVjdHMgb24gbWlzc2luZyBmaWxlcy4gKi9cbiAgbG9hZChcbiAgICB0cmFja3M6IFJlY29yZDxzdHJpbmcsIHN0cmluZyB8IFVSTD4sXG4gICk6IFByb21pc2U8e2xvYWRlZDogc3RyaW5nW107IGZhaWxlZDogc3RyaW5nW119PjtcbiAgLyoqIFBsYXlzIGEgcHJlbG9hZGVkIGtleSBvciBVUkwgYXMgbG9vcGluZyBCR00uICovXG4gIHBsYXlCZ20oa2V5T3JVcmw6IHN0cmluZywgb3B0aW9ucz86IEJnbVBsYXlPcHRpb25zKTogdm9pZDtcbiAgLyoqIFN0b3BzIGFjdGl2ZSBCR00gKHdpdGggb3B0aW9uYWwgZmFkZS1vdXQgaW4gbXMpLiAqL1xuICBzdG9wQmdtKGZhZGVNcz86IG51bWJlcik6IHZvaWQ7XG4gIC8qKiBQbGF5cyBhIHByZWxvYWRlZCBrZXkgb3IgVVJMIGFzIGEgb25lLXNob3QgU0ZYLiAqL1xuICBwbGF5U2Z4KGtleU9yVXJsOiBzdHJpbmcsIG9wdGlvbnM/OiBTZnhQbGF5T3B0aW9ucyk6IHZvaWQ7XG4gIHNldE11dGVkKG11dGVkOiBib29sZWFuKTogdm9pZDtcbiAgdG9nZ2xlTXV0ZSgpOiBib29sZWFuO1xuICBpc011dGVkKCk6IGJvb2xlYW47XG4gIHNldEJnbVZvbHVtZSh2b2x1bWU6IG51bWJlcik6IHZvaWQ7XG4gIHNldFNmeFZvbHVtZSh2b2x1bWU6IG51bWJlcik6IHZvaWQ7XG4gIC8qKiBTdG9wcyBhdWRpbywgcmVtb3ZlcyBnZXN0dXJlIGxpc3RlbmVycywgYW5kIGNsb3NlcyB0aGUgQXVkaW9Db250ZXh0LiAqL1xuICBkaXNwb3NlKCk6IHZvaWQ7XG59XG5cbmZ1bmN0aW9uIGNsYW1wMDEodjogbnVtYmVyKTogbnVtYmVyIHtcbiAgcmV0dXJuIE51bWJlci5pc0Zpbml0ZSh2KSA/IE1hdGgubWluKDEsIE1hdGgubWF4KDAsIHYpKSA6IDA7XG59XG5cbmFzeW5jIGZ1bmN0aW9uIHJlYWRTYXZlZE11dGUoa2V5OiBzdHJpbmcpOiBQcm9taXNlPGJvb2xlYW4gfCBudWxsPiB7XG4gIGNvbnN0IHZhbCA9IGF3YWl0IGxvYWRTdGF0ZTxib29sZWFuIHwgbnVsbD4oa2V5LCBudWxsKTtcbiAgcmV0dXJuIHR5cGVvZiB2YWwgPT09ICdib29sZWFuJyA/IHZhbCA6IG51bGw7XG59XG5cbmZ1bmN0aW9uIHdyaXRlU2F2ZWRNdXRlKGtleTogc3RyaW5nLCBtdXRlZDogYm9vbGVhbik6IHZvaWQge1xuICB2b2lkIHNhdmVTdGF0ZShrZXksIG11dGVkKTtcbn1cblxuLyoqIENyZWF0ZXMgYW4gZW5naW5lLWFnbm9zdGljIFdlYiBBdWRpbyBtYW5hZ2VyIHdpdGggYXV0b21hdGljIGdlc3R1cmUgdW5sb2NrLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIGNyZWF0ZUF1ZGlvKG9wdGlvbnM6IEF1ZGlvT3B0aW9ucyA9IHt9KTogQXVkaW9NYW5hZ2VyIHtcbiAgbGV0IGJnbVZvbHVtZSA9IGNsYW1wMDEob3B0aW9ucy5iZ21Wb2x1bWUgPz8gMC41KTtcbiAgbGV0IHNmeFZvbHVtZSA9IGNsYW1wMDEob3B0aW9ucy5zZnhWb2x1bWUgPz8gMC44KTtcbiAgbGV0IG11dGVkID0gQm9vbGVhbihvcHRpb25zLm11dGVkID8/IGZhbHNlKTtcbiAgY29uc3QgbXV0ZVN0b3JhZ2VLZXkgPSBvcHRpb25zLm11dGVTdG9yYWdlS2V5O1xuICBjb25zdCBkZWZhdWx0U2Z4TWluR2FwTXMgPSBNYXRoLm1heCgwLCBvcHRpb25zLmRlZmF1bHRTZnhNaW5HYXBNcyA/PyA0MCk7XG4gIGNvbnN0IG5vdyA9IG9wdGlvbnMubm93ID8/ICgoKSA9PiBwZXJmb3JtYW5jZS5ub3coKSk7XG5cbiAgbGV0IGN0eDogQXVkaW9Db250ZXh0IHwgbnVsbCA9IG51bGw7XG4gIGxldCBtYXN0ZXJHYWluOiBHYWluTm9kZSB8IG51bGwgPSBudWxsO1xuICBsZXQgYmdtR2FpbjogR2Fpbk5vZGUgfCBudWxsID0gbnVsbDtcbiAgbGV0IHNmeEdhaW46IEdhaW5Ob2RlIHwgbnVsbCA9IG51bGw7XG4gIGxldCBkaXNwb3NlZCA9IGZhbHNlO1xuICBsZXQgbXV0ZUV4cGxpY2l0bHlTZXQgPSBmYWxzZTtcblxuICBjb25zdCByYXdCeXRlcyA9IG5ldyBNYXA8c3RyaW5nLCBBcnJheUJ1ZmZlcj4oKTtcbiAgY29uc3QgZGVjb2RlZCA9IG5ldyBNYXA8c3RyaW5nLCBBdWRpb0J1ZmZlcj4oKTtcbiAgY29uc3QgcGVuZGluZ0xvYWRzID0gbmV3IE1hcDxzdHJpbmcsIFByb21pc2U8dm9pZD4+KCk7XG4gIGNvbnN0IHJlZ2lzdGVyZWRLZXlzID0gbmV3IFNldDxzdHJpbmc+KCk7XG4gIGNvbnN0IHBlbmRpbmdEZWNvZGVzID0gbmV3IE1hcDxzdHJpbmcsIFByb21pc2U8QXVkaW9CdWZmZXIgfCBudWxsPj4oKTtcbiAgY29uc3QgbGFzdFNmeEF0ID0gbmV3IE1hcDxzdHJpbmcsIG51bWJlcj4oKTtcblxuICBsZXQgY3VycmVudEJnbToge1xuICAgIGtleTogc3RyaW5nO1xuICAgIHNvdXJjZTogQXVkaW9CdWZmZXJTb3VyY2VOb2RlO1xuICAgIGdhaW46IEdhaW5Ob2RlO1xuICB9IHwgbnVsbCA9IG51bGw7XG4gIGxldCBwZW5kaW5nQmdtOiB7a2V5OiBzdHJpbmc7IG9wdHM6IEJnbVBsYXlPcHRpb25zfSB8IG51bGwgPSBudWxsO1xuICBsZXQgbG9hZGluZ0JnbUtleTogc3RyaW5nIHwgbnVsbCA9IG51bGw7XG4gIGxldCBiZ21HZW5lcmF0aW9uID0gMDtcblxuICBpZiAobXV0ZVN0b3JhZ2VLZXkpIHtcbiAgICB2b2lkIHJlYWRTYXZlZE11dGUobXV0ZVN0b3JhZ2VLZXkpLnRoZW4oKHNhdmVkKSA9PiB7XG4gICAgICBpZiAoIWRpc3Bvc2VkICYmICFtdXRlRXhwbGljaXRseVNldCAmJiBzYXZlZCAhPT0gbnVsbCkge1xuICAgICAgICBtdXRlZCA9IHNhdmVkO1xuICAgICAgICBzeW5jR2FpbnMoKTtcbiAgICAgIH1cbiAgICB9KTtcbiAgfVxuXG4gIGZ1bmN0aW9uIHN5bmNHYWlucygpOiB2b2lkIHtcbiAgICBpZiAobWFzdGVyR2FpbikgbWFzdGVyR2Fpbi5nYWluLnZhbHVlID0gbXV0ZWQgPyAwIDogMTtcbiAgICBpZiAoYmdtR2FpbikgYmdtR2Fpbi5nYWluLnZhbHVlID0gYmdtVm9sdW1lO1xuICAgIGlmIChzZnhHYWluKSBzZnhHYWluLmdhaW4udmFsdWUgPSBzZnhWb2x1bWU7XG4gIH1cblxuICBmdW5jdGlvbiBlbnN1cmVDb250ZXh0KCk6IEF1ZGlvQ29udGV4dCB8IG51bGwge1xuICAgIGlmIChkaXNwb3NlZCkgcmV0dXJuIG51bGw7XG4gICAgaWYgKGN0eCkgcmV0dXJuIGN0eDtcbiAgICBjb25zdCBjdG9yID1cbiAgICAgIG9wdGlvbnMuY3JlYXRlQ29udGV4dCA/P1xuICAgICAgKCgpID0+IHtcbiAgICAgICAgY29uc3QgQXVkaW9DdHggPVxuICAgICAgICAgIGdsb2JhbFRoaXMuQXVkaW9Db250ZXh0ID8/XG4gICAgICAgICAgKGdsb2JhbFRoaXMgYXMge3dlYmtpdEF1ZGlvQ29udGV4dD86IHR5cGVvZiBBdWRpb0NvbnRleHR9KVxuICAgICAgICAgICAgLndlYmtpdEF1ZGlvQ29udGV4dDtcbiAgICAgICAgaWYgKCFBdWRpb0N0eCkgdGhyb3cgbmV3IEVycm9yKCdBdWRpb0NvbnRleHQgdW5hdmFpbGFibGUnKTtcbiAgICAgICAgcmV0dXJuIG5ldyBBdWRpb0N0eCgpO1xuICAgICAgfSk7XG4gICAgdHJ5IHtcbiAgICAgIGN0eCA9IGN0b3IoKTtcbiAgICAgIG1hc3RlckdhaW4gPSBjdHguY3JlYXRlR2FpbigpO1xuICAgICAgYmdtR2FpbiA9IGN0eC5jcmVhdGVHYWluKCk7XG4gICAgICBzZnhHYWluID0gY3R4LmNyZWF0ZUdhaW4oKTtcbiAgICAgIGJnbUdhaW4uY29ubmVjdChtYXN0ZXJHYWluKTtcbiAgICAgIHNmeEdhaW4uY29ubmVjdChtYXN0ZXJHYWluKTtcbiAgICAgIG1hc3RlckdhaW4uY29ubmVjdChjdHguZGVzdGluYXRpb24pO1xuICAgICAgc3luY0dhaW5zKCk7XG4gICAgICByZXR1cm4gY3R4O1xuICAgIH0gY2F0Y2gge1xuICAgICAgY3R4ID0gbnVsbDtcbiAgICAgIHJldHVybiBudWxsO1xuICAgIH1cbiAgfVxuXG4gIGFzeW5jIGZ1bmN0aW9uIGZldGNoQnl0ZXModXJsOiBzdHJpbmcgfCBVUkwpOiBQcm9taXNlPEFycmF5QnVmZmVyIHwgbnVsbD4ge1xuICAgIHRyeSB7XG4gICAgICAvLyBQbGFpbiBzdHJpbmcgZmV0Y2goKSB3b3JrcyBpbnNpZGUgdGhlIGJsb2I6IHByZXZpZXcgaWZyYW1lIGJyaWRnZS5cbiAgICAgIGNvbnN0IHJlcyA9IGF3YWl0IGZldGNoKFN0cmluZyh1cmwpKTtcbiAgICAgIGlmICghcmVzLm9rKSByZXR1cm4gbnVsbDtcbiAgICAgIHJldHVybiBhd2FpdCByZXMuYXJyYXlCdWZmZXIoKTtcbiAgICB9IGNhdGNoIHtcbiAgICAgIHJldHVybiBudWxsO1xuICAgIH1cbiAgfVxuXG4gIGFzeW5jIGZ1bmN0aW9uIHJlc29sdmVCdWZmZXIoa2V5T3JVcmw6IHN0cmluZyk6IFByb21pc2U8QXVkaW9CdWZmZXIgfCBudWxsPiB7XG4gICAgaWYgKGRpc3Bvc2VkKSByZXR1cm4gbnVsbDtcbiAgICBjb25zdCBjYWNoZWQgPSBkZWNvZGVkLmdldChrZXlPclVybCk7XG4gICAgaWYgKGNhY2hlZCkgcmV0dXJuIGNhY2hlZDtcbiAgICBjb25zdCBpbmZsaWdodCA9IHBlbmRpbmdEZWNvZGVzLmdldChrZXlPclVybCk7XG4gICAgaWYgKGluZmxpZ2h0KSByZXR1cm4gaW5mbGlnaHQ7XG5cbiAgICBjb25zdCB0YXNrID0gKGFzeW5jICgpID0+IHtcbiAgICAgIHRyeSB7XG4gICAgICAgIGNvbnN0IHBlbmRpbmdMb2FkID0gcGVuZGluZ0xvYWRzLmdldChrZXlPclVybCk7XG4gICAgICAgIGlmIChwZW5kaW5nTG9hZCkge1xuICAgICAgICAgIGF3YWl0IHBlbmRpbmdMb2FkO1xuICAgICAgICAgIGlmIChkaXNwb3NlZCkgcmV0dXJuIG51bGw7XG4gICAgICAgICAgY29uc3QgYWZ0ZXJMb2FkID0gZGVjb2RlZC5nZXQoa2V5T3JVcmwpO1xuICAgICAgICAgIGlmIChhZnRlckxvYWQpIHJldHVybiBhZnRlckxvYWQ7XG4gICAgICAgIH1cbiAgICAgICAgY29uc3QgYXVkaW9DdHggPSBlbnN1cmVDb250ZXh0KCk7XG4gICAgICAgIGlmICghYXVkaW9DdHgpIHJldHVybiBudWxsO1xuICAgICAgICBsZXQgYnl0ZXMgPSByYXdCeXRlcy5nZXQoa2V5T3JVcmwpO1xuICAgICAgICBpZiAoIWJ5dGVzKSB7XG4gICAgICAgICAgaWYgKHJlZ2lzdGVyZWRLZXlzLmhhcyhrZXlPclVybCkpIHJldHVybiBudWxsO1xuICAgICAgICAgIGNvbnN0IGZldGNoZWQgPSBhd2FpdCBmZXRjaEJ5dGVzKGtleU9yVXJsKTtcbiAgICAgICAgICBpZiAoIWZldGNoZWQgfHwgZGlzcG9zZWQpIHJldHVybiBudWxsO1xuICAgICAgICAgIGJ5dGVzID0gZmV0Y2hlZDtcbiAgICAgICAgfVxuICAgICAgICAvLyBTbGljZSBzbyBkZWNvZGVBdWRpb0RhdGEgZGV0YWNoaW5nIHRoZSBidWZmZXIgZG9lcyBub3QgY29ycnVwdCBjYWNoZS5cbiAgICAgICAgY29uc3QgYnVmID0gYXdhaXQgYXVkaW9DdHguZGVjb2RlQXVkaW9EYXRhKGJ5dGVzLnNsaWNlKDApKTtcbiAgICAgICAgaWYgKGRpc3Bvc2VkKSByZXR1cm4gbnVsbDtcbiAgICAgICAgcmF3Qnl0ZXMuZGVsZXRlKGtleU9yVXJsKTtcbiAgICAgICAgZGVjb2RlZC5zZXQoa2V5T3JVcmwsIGJ1Zik7XG4gICAgICAgIHJldHVybiBidWY7XG4gICAgICB9IGNhdGNoIHtcbiAgICAgICAgcmF3Qnl0ZXMuZGVsZXRlKGtleU9yVXJsKTtcbiAgICAgICAgcmV0dXJuIG51bGw7XG4gICAgICB9IGZpbmFsbHkge1xuICAgICAgICBwZW5kaW5nRGVjb2Rlcy5kZWxldGUoa2V5T3JVcmwpO1xuICAgICAgfVxuICAgIH0pKCk7XG4gICAgcGVuZGluZ0RlY29kZXMuc2V0KGtleU9yVXJsLCB0YXNrKTtcbiAgICByZXR1cm4gdGFzaztcbiAgfVxuXG4gIGZ1bmN0aW9uIHN0b3BCZ20oZmFkZU1zID0gMCk6IHZvaWQge1xuICAgIGJnbUdlbmVyYXRpb24rKztcbiAgICBwZW5kaW5nQmdtID0gbnVsbDtcbiAgICBsb2FkaW5nQmdtS2V5ID0gbnVsbDtcbiAgICBpZiAoIWN1cnJlbnRCZ20pIHJldHVybjtcbiAgICBjb25zdCBhY3RpdmUgPSBjdXJyZW50QmdtO1xuICAgIGN1cnJlbnRCZ20gPSBudWxsO1xuICAgIHRyeSB7XG4gICAgICBpZiAoZmFkZU1zID4gMCAmJiBjdHggJiYgYWN0aXZlLmdhaW4uZ2Fpbi5saW5lYXJSYW1wVG9WYWx1ZUF0VGltZSkge1xuICAgICAgICBjb25zdCB0ID0gY3R4LmN1cnJlbnRUaW1lO1xuICAgICAgICBhY3RpdmUuZ2Fpbi5nYWluLmNhbmNlbFNjaGVkdWxlZFZhbHVlcz8uKHQpO1xuICAgICAgICBhY3RpdmUuZ2Fpbi5nYWluLnNldFZhbHVlQXRUaW1lPy4oYWN0aXZlLmdhaW4uZ2Fpbi52YWx1ZSwgdCk7XG4gICAgICAgIGFjdGl2ZS5nYWluLmdhaW4ubGluZWFyUmFtcFRvVmFsdWVBdFRpbWUoMCwgdCArIGZhZGVNcyAvIDEwMDApO1xuICAgICAgICBhY3RpdmUuc291cmNlLnN0b3AodCArIGZhZGVNcyAvIDEwMDApO1xuICAgICAgfSBlbHNlIHtcbiAgICAgICAgYWN0aXZlLnNvdXJjZS5zdG9wKCk7XG4gICAgICB9XG4gICAgfSBjYXRjaCB7XG4gICAgICAvLyBTb3VyY2UgbWF5IGFscmVhZHkgaGF2ZSBlbmRlZC5cbiAgICB9XG4gIH1cblxuICBmdW5jdGlvbiBzdGFydEJnbU5vdyhrZXk6IHN0cmluZywgb3B0czogQmdtUGxheU9wdGlvbnMsIGdlbjogbnVtYmVyKTogdm9pZCB7XG4gICAgbG9hZGluZ0JnbUtleSA9IGtleTtcbiAgICB2b2lkIHJlc29sdmVCdWZmZXIoa2V5KS50aGVuKChidWZmZXIpID0+IHtcbiAgICAgIGlmIChnZW4gPT09IGJnbUdlbmVyYXRpb24gJiYgbG9hZGluZ0JnbUtleSA9PT0ga2V5KSB7XG4gICAgICAgIGxvYWRpbmdCZ21LZXkgPSBudWxsO1xuICAgICAgfVxuICAgICAgaWYgKGRpc3Bvc2VkIHx8IGdlbiAhPT0gYmdtR2VuZXJhdGlvbiB8fCAhYnVmZmVyIHx8ICFjdHggfHwgIWJnbUdhaW4pIHtcbiAgICAgICAgcmV0dXJuO1xuICAgICAgfVxuICAgICAgaWYgKGN0eC5zdGF0ZSA9PT0gJ3N1c3BlbmRlZCcpIHtcbiAgICAgICAgcGVuZGluZ0JnbSA9IHtrZXksIG9wdHN9O1xuICAgICAgICByZXR1cm47XG4gICAgICB9XG4gICAgICBjb25zdCBzb3VyY2UgPSBjdHguY3JlYXRlQnVmZmVyU291cmNlKCk7XG4gICAgICBjb25zdCBnYWluID0gY3R4LmNyZWF0ZUdhaW4oKTtcbiAgICAgIGNvbnN0IHRhcmdldFZvbCA9IGNsYW1wMDEob3B0cy52b2x1bWUgPz8gMSk7XG4gICAgICBzb3VyY2UuYnVmZmVyID0gYnVmZmVyO1xuICAgICAgc291cmNlLmxvb3AgPSBvcHRzLmxvb3AgPz8gdHJ1ZTtcbiAgICAgIHNvdXJjZS5jb25uZWN0KGdhaW4pO1xuICAgICAgZ2Fpbi5jb25uZWN0KGJnbUdhaW4pO1xuICAgICAgY29uc3QgZmFkZU1zID0gTWF0aC5tYXgoMCwgb3B0cy5mYWRlTXMgPz8gMCk7XG4gICAgICBpZiAoZmFkZU1zID4gMCAmJiBnYWluLmdhaW4ubGluZWFyUmFtcFRvVmFsdWVBdFRpbWUpIHtcbiAgICAgICAgY29uc3QgdCA9IGN0eC5jdXJyZW50VGltZTtcbiAgICAgICAgZ2Fpbi5nYWluLnNldFZhbHVlQXRUaW1lPy4oMCwgdCk7XG4gICAgICAgIGdhaW4uZ2Fpbi5saW5lYXJSYW1wVG9WYWx1ZUF0VGltZSh0YXJnZXRWb2wsIHQgKyBmYWRlTXMgLyAxMDAwKTtcbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIGdhaW4uZ2Fpbi52YWx1ZSA9IHRhcmdldFZvbDtcbiAgICAgIH1cbiAgICAgIHNvdXJjZS5vbmVuZGVkID0gKCkgPT4ge1xuICAgICAgICBpZiAoY3VycmVudEJnbT8uc291cmNlID09PSBzb3VyY2UpIHtcbiAgICAgICAgICBjdXJyZW50QmdtID0gbnVsbDtcbiAgICAgICAgfVxuICAgICAgfTtcbiAgICAgIHNvdXJjZS5zdGFydCgpO1xuICAgICAgY3VycmVudEJnbSA9IHtrZXksIHNvdXJjZSwgZ2Fpbn07XG4gICAgfSk7XG4gIH1cblxuICBmdW5jdGlvbiBwbGF5QmdtKGtleU9yVXJsOiBzdHJpbmcsIG9wdHM6IEJnbVBsYXlPcHRpb25zID0ge30pOiB2b2lkIHtcbiAgICBpZiAoZGlzcG9zZWQpIHJldHVybjtcbiAgICBpZiAoY3VycmVudEJnbT8ua2V5ID09PSBrZXlPclVybCB8fCBsb2FkaW5nQmdtS2V5ID09PSBrZXlPclVybCkgcmV0dXJuO1xuICAgIHN0b3BCZ20ob3B0cy5mYWRlTXMgPz8gMCk7XG4gICAgY29uc3QgZ2VuID0gKytiZ21HZW5lcmF0aW9uO1xuICAgIGNvbnN0IGF1ZGlvQ3R4ID0gZW5zdXJlQ29udGV4dCgpO1xuICAgIGlmICghYXVkaW9DdHggfHwgYXVkaW9DdHguc3RhdGUgPT09ICdzdXNwZW5kZWQnKSB7XG4gICAgICBwZW5kaW5nQmdtID0ge2tleToga2V5T3JVcmwsIG9wdHN9O1xuICAgICAgcmV0dXJuO1xuICAgIH1cbiAgICBzdGFydEJnbU5vdyhrZXlPclVybCwgb3B0cywgZ2VuKTtcbiAgfVxuXG4gIGFzeW5jIGZ1bmN0aW9uIHVubG9jaygpOiBQcm9taXNlPHZvaWQ+IHtcbiAgICBpZiAoZGlzcG9zZWQpIHJldHVybjtcbiAgICBjb25zdCBhdWRpb0N0eCA9IGVuc3VyZUNvbnRleHQoKTtcbiAgICBpZiAoIWF1ZGlvQ3R4KSByZXR1cm47XG4gICAgaWYgKGF1ZGlvQ3R4LnN0YXRlID09PSAnc3VzcGVuZGVkJykge1xuICAgICAgdHJ5IHtcbiAgICAgICAgYXdhaXQgYXVkaW9DdHgucmVzdW1lKCk7XG4gICAgICB9IGNhdGNoIHtcbiAgICAgICAgcmV0dXJuO1xuICAgICAgfVxuICAgIH1cbiAgICBpZiAoYXVkaW9DdHguc3RhdGUgPT09ICdydW5uaW5nJykge1xuICAgICAgYWJvcnQuYWJvcnQoKTtcbiAgICAgIGlmIChwZW5kaW5nQmdtICYmICFkaXNwb3NlZCkge1xuICAgICAgICBjb25zdCB7a2V5LCBvcHRzfSA9IHBlbmRpbmdCZ207XG4gICAgICAgIHBlbmRpbmdCZ20gPSBudWxsO1xuICAgICAgICBzdGFydEJnbU5vdyhrZXksIG9wdHMsIGJnbUdlbmVyYXRpb24pO1xuICAgICAgfVxuICAgIH1cbiAgfVxuXG4gIGNvbnN0IGFib3J0ID0gbmV3IEFib3J0Q29udHJvbGxlcigpO1xuICBjb25zdCB3aW4gPSAoZ2xvYmFsVGhpcyBhcyB7d2luZG93PzogV2luZG93fSkud2luZG93O1xuICBpZiAod2luPy5hZGRFdmVudExpc3RlbmVyKSB7XG4gICAgY29uc3Qgb25HZXN0dXJlID0gKCkgPT4ge1xuICAgICAgdm9pZCB1bmxvY2soKTtcbiAgICB9O1xuICAgIHdpbi5hZGRFdmVudExpc3RlbmVyKCdwb2ludGVyZG93bicsIG9uR2VzdHVyZSwge3NpZ25hbDogYWJvcnQuc2lnbmFsfSk7XG4gICAgd2luLmFkZEV2ZW50TGlzdGVuZXIoJ2tleWRvd24nLCBvbkdlc3R1cmUsIHtzaWduYWw6IGFib3J0LnNpZ25hbH0pO1xuICB9XG5cbiAgcmV0dXJuIHtcbiAgICBnZXQgY29udGV4dCgpIHtcbiAgICAgIHJldHVybiBjdHg7XG4gICAgfSxcbiAgICBnZXQgYmdtR2FpbigpIHtcbiAgICAgIHJldHVybiBiZ21HYWluO1xuICAgIH0sXG4gICAgZ2V0IHNmeEdhaW4oKSB7XG4gICAgICByZXR1cm4gc2Z4R2FpbjtcbiAgICB9LFxuICAgIHVubG9jayxcbiAgICBhc3luYyBsb2FkKHRyYWNrcykge1xuICAgICAgaWYgKGRpc3Bvc2VkKSByZXR1cm4ge2xvYWRlZDogW10sIGZhaWxlZDogT2JqZWN0LmtleXModHJhY2tzKX07XG4gICAgICBjb25zdCBsb2FkZWQ6IHN0cmluZ1tdID0gW107XG4gICAgICBjb25zdCBmYWlsZWQ6IHN0cmluZ1tdID0gW107XG4gICAgICBhd2FpdCBQcm9taXNlLmFsbChcbiAgICAgICAgT2JqZWN0LmVudHJpZXModHJhY2tzKS5tYXAoKFtrZXksIHVybF0pID0+IHtcbiAgICAgICAgICByZWdpc3RlcmVkS2V5cy5hZGQoa2V5KTtcbiAgICAgICAgICBjb25zdCB0YXNrID0gKGFzeW5jICgpID0+IHtcbiAgICAgICAgICAgIGNvbnN0IGJ5dGVzID0gYXdhaXQgZmV0Y2hCeXRlcyh1cmwpO1xuICAgICAgICAgICAgaWYgKCFieXRlcyB8fCBkaXNwb3NlZCkge1xuICAgICAgICAgICAgICBmYWlsZWQucHVzaChrZXkpO1xuICAgICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICBpZiAoY3R4KSB7XG4gICAgICAgICAgICAgIHRyeSB7XG4gICAgICAgICAgICAgICAgY29uc3QgYnVmID0gYXdhaXQgY3R4LmRlY29kZUF1ZGlvRGF0YShieXRlcy5zbGljZSgwKSk7XG4gICAgICAgICAgICAgICAgaWYgKGRpc3Bvc2VkKSB7XG4gICAgICAgICAgICAgICAgICBmYWlsZWQucHVzaChrZXkpO1xuICAgICAgICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgICAgICAgIH1cbiAgICAgICAgICAgICAgICBkZWNvZGVkLnNldChrZXksIGJ1Zik7XG4gICAgICAgICAgICAgICAgbG9hZGVkLnB1c2goa2V5KTtcbiAgICAgICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgICAgIH0gY2F0Y2gge1xuICAgICAgICAgICAgICAgIGZhaWxlZC5wdXNoKGtleSk7XG4gICAgICAgICAgICAgICAgcmV0dXJuO1xuICAgICAgICAgICAgICB9XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICByYXdCeXRlcy5zZXQoa2V5LCBieXRlcyk7XG4gICAgICAgICAgICBsb2FkZWQucHVzaChrZXkpO1xuICAgICAgICAgIH0pKCk7XG4gICAgICAgICAgY29uc3QgdHJhY2tlZCA9IHRhc2suZmluYWxseSgoKSA9PiB7XG4gICAgICAgICAgICBpZiAocGVuZGluZ0xvYWRzLmdldChrZXkpID09PSB0cmFja2VkKSB7XG4gICAgICAgICAgICAgIHBlbmRpbmdMb2Fkcy5kZWxldGUoa2V5KTtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICB9KTtcbiAgICAgICAgICBwZW5kaW5nTG9hZHMuc2V0KGtleSwgdHJhY2tlZCk7XG4gICAgICAgICAgcmV0dXJuIHRyYWNrZWQ7XG4gICAgICAgIH0pLFxuICAgICAgKTtcbiAgICAgIHJldHVybiB7bG9hZGVkLCBmYWlsZWR9O1xuICAgIH0sXG4gICAgcGxheUJnbSxcbiAgICBzdG9wQmdtLFxuICAgIHBsYXlTZngoa2V5T3JVcmwsIG9wdHMgPSB7fSkge1xuICAgICAgaWYgKGRpc3Bvc2VkIHx8IG11dGVkKSByZXR1cm47XG4gICAgICBjb25zdCBhdWRpb0N0eCA9IGVuc3VyZUNvbnRleHQoKTtcbiAgICAgIGlmICghYXVkaW9DdHggfHwgYXVkaW9DdHguc3RhdGUgPT09ICdzdXNwZW5kZWQnIHx8ICFzZnhHYWluKSByZXR1cm47XG4gICAgICBjb25zdCBtaW5HYXAgPSBvcHRzLm1pbkdhcE1zID8/IGRlZmF1bHRTZnhNaW5HYXBNcztcbiAgICAgIGNvbnN0IHQgPSBub3coKTtcbiAgICAgIGNvbnN0IHByZXYgPSBsYXN0U2Z4QXQuZ2V0KGtleU9yVXJsKTtcbiAgICAgIGlmIChtaW5HYXAgPiAwICYmIHByZXYgIT09IHVuZGVmaW5lZCAmJiB0IC0gcHJldiA8IG1pbkdhcCkgcmV0dXJuO1xuICAgICAgbGFzdFNmeEF0LnNldChrZXlPclVybCwgdCk7XG5cbiAgICAgIHZvaWQgcmVzb2x2ZUJ1ZmZlcihrZXlPclVybCkudGhlbigoYnVmZmVyKSA9PiB7XG4gICAgICAgIGlmIChkaXNwb3NlZCB8fCBtdXRlZCB8fCAhYnVmZmVyIHx8ICFjdHggfHwgIXNmeEdhaW4pIHJldHVybjtcbiAgICAgICAgY29uc3Qgc291cmNlID0gY3R4LmNyZWF0ZUJ1ZmZlclNvdXJjZSgpO1xuICAgICAgICBjb25zdCBnYWluID0gY3R4LmNyZWF0ZUdhaW4oKTtcbiAgICAgICAgc291cmNlLmJ1ZmZlciA9IGJ1ZmZlcjtcbiAgICAgICAgY29uc3QgYmFzZVJhdGUgPSBvcHRzLnJhdGUgPz8gMTtcbiAgICAgICAgY29uc3Qgaml0dGVyID0gb3B0cy5qaXR0ZXIgPz8gMDtcbiAgICAgICAgaWYgKHNvdXJjZS5wbGF5YmFja1JhdGUpIHtcbiAgICAgICAgICBzb3VyY2UucGxheWJhY2tSYXRlLnZhbHVlID1cbiAgICAgICAgICAgIGppdHRlciA+IDBcbiAgICAgICAgICAgICAgPyBNYXRoLm1heCgwLjI1LCBiYXNlUmF0ZSArIChNYXRoLnJhbmRvbSgpICogMiAtIDEpICogaml0dGVyKVxuICAgICAgICAgICAgICA6IGJhc2VSYXRlO1xuICAgICAgICB9XG4gICAgICAgIGdhaW4uZ2Fpbi52YWx1ZSA9IGNsYW1wMDEob3B0cy52b2x1bWUgPz8gMSk7XG4gICAgICAgIHNvdXJjZS5jb25uZWN0KGdhaW4pO1xuICAgICAgICBnYWluLmNvbm5lY3Qoc2Z4R2Fpbik7XG4gICAgICAgIHNvdXJjZS5zdGFydCgpO1xuICAgICAgfSk7XG4gICAgfSxcbiAgICBzZXRNdXRlZChuZXh0KSB7XG4gICAgICBtdXRlRXhwbGljaXRseVNldCA9IHRydWU7XG4gICAgICBtdXRlZCA9IEJvb2xlYW4obmV4dCk7XG4gICAgICBzeW5jR2FpbnMoKTtcbiAgICAgIGlmIChtdXRlU3RvcmFnZUtleSkgd3JpdGVTYXZlZE11dGUobXV0ZVN0b3JhZ2VLZXksIG11dGVkKTtcbiAgICB9LFxuICAgIHRvZ2dsZU11dGUoKSB7XG4gICAgICBtdXRlRXhwbGljaXRseVNldCA9IHRydWU7XG4gICAgICBtdXRlZCA9ICFtdXRlZDtcbiAgICAgIHN5bmNHYWlucygpO1xuICAgICAgaWYgKG11dGVTdG9yYWdlS2V5KSB3cml0ZVNhdmVkTXV0ZShtdXRlU3RvcmFnZUtleSwgbXV0ZWQpO1xuICAgICAgcmV0dXJuIG11dGVkO1xuICAgIH0sXG4gICAgaXNNdXRlZDogKCkgPT4gbXV0ZWQsXG4gICAgc2V0QmdtVm9sdW1lKHZvbHVtZSkge1xuICAgICAgYmdtVm9sdW1lID0gY2xhbXAwMSh2b2x1bWUpO1xuICAgICAgc3luY0dhaW5zKCk7XG4gICAgfSxcbiAgICBzZXRTZnhWb2x1bWUodm9sdW1lKSB7XG4gICAgICBzZnhWb2x1bWUgPSBjbGFtcDAxKHZvbHVtZSk7XG4gICAgICBzeW5jR2FpbnMoKTtcbiAgICB9LFxuICAgIGRpc3Bvc2UoKSB7XG4gICAgICBkaXNwb3NlZCA9IHRydWU7XG4gICAgICBzdG9wQmdtKCk7XG4gICAgICBhYm9ydC5hYm9ydCgpO1xuICAgICAgY29uc3QgdG9DbG9zZSA9IGN0eDtcbiAgICAgIGN0eCA9IG51bGw7XG4gICAgICBtYXN0ZXJHYWluID0gbnVsbDtcbiAgICAgIGJnbUdhaW4gPSBudWxsO1xuICAgICAgc2Z4R2FpbiA9IG51bGw7XG4gICAgICB2b2lkIHRvQ2xvc2U/LmNsb3NlPy4oKS5jYXRjaCgoKSA9PiB7fSk7XG4gICAgfSxcbiAgfTtcbn1cbiIsICJpbXBvcnQgeyBjcmVhdGVBdWRpbywgdHlwZSBBdWRpb01hbmFnZXIgfSBmcm9tICdAcGlsbG93Zm9ydC93ZWIta2l0L2F1ZGlvJztcbmltcG9ydCB7IEhpdFF1YWxpdHksIFN3aW5nVHlwZSB9IGZyb20gJy4vdHlwZXMnO1xuXG5leHBvcnQgY2xhc3MgR2FtZUF1ZGlvIHtcbiAgcHJpdmF0ZSBtZ3I6IEF1ZGlvTWFuYWdlcjtcbiAgcHJpdmF0ZSBsb2FkZWQgPSBmYWxzZTtcbiAgcHJpdmF0ZSBiZ21XYW50ZWQgPSBmYWxzZTtcblxuICBjb25zdHJ1Y3RvcigpIHtcbiAgICB0aGlzLm1nciA9IGNyZWF0ZUF1ZGlvKHtcbiAgICAgIGJnbVZvbHVtZTogMC40MixcbiAgICAgIHNmeFZvbHVtZTogMC44NSxcbiAgICAgIG11dGVTdG9yYWdlS2V5OiAnaGFuZXRzdWtpX211dGVkJyxcbiAgICAgIGRlZmF1bHRTZnhNaW5HYXBNczogNDAsXG4gICAgfSk7XG4gIH1cblxuICBhc3luYyBwcmVsb2FkKCk6IFByb21pc2U8dm9pZD4ge1xuICAgIGlmICh0aGlzLmxvYWRlZCkgcmV0dXJuO1xuICAgIHRoaXMubG9hZGVkID0gdHJ1ZTtcbiAgICBhd2FpdCB0aGlzLm1nci5sb2FkKHtcbiAgICAgIGJnbTogJ2Fzc2V0cy9hdWRpby9iZ21fbmV3eWVhci5tcDMnLFxuICAgICAgaGl0X2dvb2Q6ICdhc3NldHMvYXVkaW8vc2Z4X2hpdF9nb29kLndhdicsXG4gICAgICBoaXRfcGVyZmVjdDogJ2Fzc2V0cy9hdWRpby9zZnhfaGl0X3BlcmZlY3Qud2F2JyxcbiAgICAgIHN3aW5nOiAnYXNzZXRzL2F1ZGlvL3NmeF9zd2luZy53YXYnLFxuICAgICAgbWlzczogJ2Fzc2V0cy9hdWRpby9zZnhfbWlzcy53YXYnLFxuICAgICAgaW5rX2JydXNoOiAnYXNzZXRzL2F1ZGlvL3NmeF9pbmtfYnJ1c2gud2F2JyxcbiAgICAgIHJvdW5kX3N0YXJ0OiAnYXNzZXRzL2F1ZGlvL3NmeF9yb3VuZF9zdGFydC53YXYnLFxuICAgICAgdmljdG9yeTogJ2Fzc2V0cy9hdWRpby9zZnhfdmljdG9yeS53YXYnLFxuICAgICAgZGVmZWF0OiAnYXNzZXRzL2F1ZGlvL3NmeF9kZWZlYXQud2F2JyxcbiAgICAgIHVpX2NsaWNrOiAnYXNzZXRzL2F1ZGlvL3NmeF91aV9jbGljay53YXYnLFxuICAgIH0pO1xuICAgIGlmICh0aGlzLmJnbVdhbnRlZCkge1xuICAgICAgdGhpcy5tZ3IucGxheUJnbSgnYmdtJywgeyBsb29wOiB0cnVlLCB2b2x1bWU6IDAuNDIsIGZhZGVNczogNDAwIH0pO1xuICAgIH1cbiAgfVxuXG4gIHVubG9jaygpOiB2b2lkIHtcbiAgICB0aGlzLm1nci51bmxvY2soKTtcbiAgICBpZiAodGhpcy5iZ21XYW50ZWQpIHtcbiAgICAgIHRoaXMubWdyLnBsYXlCZ20oJ2JnbScsIHsgbG9vcDogdHJ1ZSwgdm9sdW1lOiAwLjQyLCBmYWRlTXM6IDMwMCB9KTtcbiAgICB9XG4gIH1cblxuICBzdGFydEJnbSgpOiB2b2lkIHtcbiAgICB0aGlzLmJnbVdhbnRlZCA9IHRydWU7XG4gICAgdGhpcy5tZ3IucGxheUJnbSgnYmdtJywgeyBsb29wOiB0cnVlLCB2b2x1bWU6IDAuNDIsIGZhZGVNczogNDAwIH0pO1xuICB9XG5cbiAgc3RvcEJnbSgpOiB2b2lkIHtcbiAgICB0aGlzLmJnbVdhbnRlZCA9IGZhbHNlO1xuICAgIHRoaXMubWdyLnN0b3BCZ20oKTtcbiAgfVxuXG4gIHBsYXlIaXQocXVhbGl0eTogSGl0UXVhbGl0eSwgY2hhcmdlUmF0aW8gPSAwKTogdm9pZCB7XG4gICAgaWYgKGNoYXJnZVJhdGlvID49IDAuOSkge1xuICAgICAgdGhpcy5tZ3IucGxheVNmeCgnaGl0X3BlcmZlY3QnLCB7IHZvbHVtZTogMS4wLCByYXRlOiAxLjE4LCBqaXR0ZXI6IDAuMDIgfSk7XG4gICAgICB0aGlzLm1nci5wbGF5U2Z4KCdzd2luZycsIHsgdm9sdW1lOiAwLjcyLCByYXRlOiAxLjQ4LCBtaW5HYXBNczogNjAgfSk7XG4gICAgICB0aGlzLm1nci5wbGF5U2Z4KCdpbmtfYnJ1c2gnLCB7IHZvbHVtZTogMC40NSwgcmF0ZTogMS40MiwgbWluR2FwTXM6IDgwIH0pO1xuICAgICAgdGhpcy5wbGF5UG93ZXJJbXBhY3RTeW50aCgxLjApO1xuICAgIH0gZWxzZSBpZiAocXVhbGl0eSA9PT0gJ3BlcmZlY3QnIHx8IGNoYXJnZVJhdGlvID49IDAuMjUpIHtcbiAgICAgIHRoaXMubWdyLnBsYXlTZngoJ2hpdF9wZXJmZWN0Jywge1xuICAgICAgICB2b2x1bWU6IDAuOTUsXG4gICAgICAgIHJhdGU6IDEuMDIgKyBjaGFyZ2VSYXRpbyAqIDAuMTQsXG4gICAgICAgIGppdHRlcjogMC4wNCxcbiAgICAgIH0pO1xuICAgICAgaWYgKGNoYXJnZVJhdGlvID49IDAuMjUpIHtcbiAgICAgICAgdGhpcy5tZ3IucGxheVNmeCgnc3dpbmcnLCB7IHZvbHVtZTogMC40NSArIGNoYXJnZVJhdGlvICogMC4yMiwgcmF0ZTogMS4zMiwgbWluR2FwTXM6IDYwIH0pO1xuICAgICAgICB0aGlzLnBsYXlQb3dlckltcGFjdFN5bnRoKGNoYXJnZVJhdGlvKTtcbiAgICAgIH1cbiAgICB9IGVsc2Uge1xuICAgICAgdGhpcy5tZ3IucGxheVNmeCgnaGl0X2dvb2QnLCB7IHZvbHVtZTogMC44NSwgaml0dGVyOiAwLjA2IH0pO1xuICAgIH1cbiAgfVxuXG4gIC8qKiBMYXllcmVkIGxvdy1lbmQgdGh1bXAgKyBjcmlzcCBhaXItY3V0IHN3ZWVwIHJvdXRlZCBpbnRvIHRoZSBzaGFyZWQgc2Z4R2FpbiBidXMgKi9cbiAgcHJpdmF0ZSBwbGF5UG93ZXJJbXBhY3RTeW50aChpbnRlbnNpdHk6IG51bWJlcik6IHZvaWQge1xuICAgIGNvbnN0IGN0eCA9IHRoaXMubWdyLmNvbnRleHQ7XG4gICAgY29uc3QgYnVzID0gdGhpcy5tZ3Iuc2Z4R2FpbjtcbiAgICBpZiAoIWN0eCB8fCAhYnVzIHx8IHRoaXMubWdyLmlzTXV0ZWQoKSkgcmV0dXJuO1xuXG4gICAgY29uc3Qgbm93ID0gY3R4LmN1cnJlbnRUaW1lO1xuICAgIC8vIDEuIFB1bmNoeSBzdWItdGh1bXAgKHRhaWtvLWxpa2UgaW1wYWN0KVxuICAgIGNvbnN0IG9zYyA9IGN0eC5jcmVhdGVPc2NpbGxhdG9yKCk7XG4gICAgY29uc3Qgb3NjR2FpbiA9IGN0eC5jcmVhdGVHYWluKCk7XG4gICAgb3NjLnR5cGUgPSAndHJpYW5nbGUnO1xuICAgIG9zYy5mcmVxdWVuY3kuc2V0VmFsdWVBdFRpbWUoMTY1ICsgaW50ZW5zaXR5ICogNDUsIG5vdyk7XG4gICAgb3NjLmZyZXF1ZW5jeS5leHBvbmVudGlhbFJhbXBUb1ZhbHVlQXRUaW1lKDQ4LCBub3cgKyAwLjE2KTtcbiAgICBvc2NHYWluLmdhaW4uc2V0VmFsdWVBdFRpbWUoMC4zMiAqIGludGVuc2l0eSwgbm93KTtcbiAgICBvc2NHYWluLmdhaW4uZXhwb25lbnRpYWxSYW1wVG9WYWx1ZUF0VGltZSgwLjAwMSwgbm93ICsgMC4xOCk7XG4gICAgb3NjLmNvbm5lY3Qob3NjR2Fpbik7XG4gICAgb3NjR2Fpbi5jb25uZWN0KGJ1cyk7XG4gICAgb3NjLnN0YXJ0KG5vdyk7XG4gICAgb3NjLnN0b3Aobm93ICsgMC4xOSk7XG5cbiAgICAvLyAyLiBIaWdoLXZlbG9jaXR5IGFpci1zbGljZSB3aG9vc2ggKHNob3J0IGJhbmRwYXNzLWZpbHRlcmVkIG5vaXNlIGJ1cnN0KVxuICAgIGNvbnN0IGxlbiA9IE1hdGguZmxvb3IoY3R4LnNhbXBsZVJhdGUgKiAwLjIyKTtcbiAgICBjb25zdCBidWYgPSBjdHguY3JlYXRlQnVmZmVyKDEsIGxlbiwgY3R4LnNhbXBsZVJhdGUpO1xuICAgIGNvbnN0IGRhdGEgPSBidWYuZ2V0Q2hhbm5lbERhdGEoMCk7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCBsZW47IGkrKykge1xuICAgICAgZGF0YVtpXSA9IChNYXRoLnJhbmRvbSgpICogMiAtIDEpICogKDEgLSBpIC8gbGVuKTtcbiAgICB9XG4gICAgY29uc3Qgbm9pc2UgPSBjdHguY3JlYXRlQnVmZmVyU291cmNlKCk7XG4gICAgbm9pc2UuYnVmZmVyID0gYnVmO1xuICAgIGNvbnN0IGZpbHRlciA9IGN0eC5jcmVhdGVCaXF1YWRGaWx0ZXIoKTtcbiAgICBmaWx0ZXIudHlwZSA9ICdiYW5kcGFzcyc7XG4gICAgZmlsdGVyLlEuc2V0VmFsdWVBdFRpbWUoMi4yLCBub3cpO1xuICAgIGZpbHRlci5mcmVxdWVuY3kuc2V0VmFsdWVBdFRpbWUoMTgwMCArIGludGVuc2l0eSAqIDkwMCwgbm93KTtcbiAgICBmaWx0ZXIuZnJlcXVlbmN5LmV4cG9uZW50aWFsUmFtcFRvVmFsdWVBdFRpbWUoNTIwLCBub3cgKyAwLjIxKTtcbiAgICBjb25zdCBuR2FpbiA9IGN0eC5jcmVhdGVHYWluKCk7XG4gICAgbkdhaW4uZ2Fpbi5zZXRWYWx1ZUF0VGltZSgwLjI4ICogaW50ZW5zaXR5LCBub3cpO1xuICAgIG5HYWluLmdhaW4uZXhwb25lbnRpYWxSYW1wVG9WYWx1ZUF0VGltZSgwLjAwMSwgbm93ICsgMC4yMik7XG4gICAgbm9pc2UuY29ubmVjdChmaWx0ZXIpO1xuICAgIGZpbHRlci5jb25uZWN0KG5HYWluKTtcbiAgICBuR2Fpbi5jb25uZWN0KGJ1cyk7XG4gICAgbm9pc2Uuc3RhcnQobm93KTtcbiAgICBub2lzZS5zdG9wKG5vdyArIDAuMjMpO1xuICB9XG5cbiAgLyoqIERyYW1hdGljIHRhaWtvIHN0YW1wICsgSmFwYW5lc2UgcGVudGF0b25pYyBrb3RvIGNoaW1lIChvciBjb21pY2FsIGxvdyBzaGFtaXNlbiBmb3IgXHU1OTI3XHU1MUY2KSAqL1xuICBwbGF5Rm9ydHVuZVN0YW1wKHdpbnM6IG51bWJlcik6IHZvaWQge1xuICAgIGNvbnN0IGN0eCA9IHRoaXMubWdyLmNvbnRleHQ7XG4gICAgY29uc3QgYnVzID0gdGhpcy5tZ3Iuc2Z4R2FpbjtcbiAgICBpZiAoIWN0eCB8fCAhYnVzIHx8IHRoaXMubWdyLmlzTXV0ZWQoKSkgcmV0dXJuO1xuXG4gICAgY29uc3Qgbm93ID0gY3R4LmN1cnJlbnRUaW1lO1xuICAgIC8vIFJlc29uYW50IHRhaWtvIHN0YW1wIGJvb21cbiAgICBjb25zdCBib29tID0gY3R4LmNyZWF0ZU9zY2lsbGF0b3IoKTtcbiAgICBjb25zdCBib29tR2FpbiA9IGN0eC5jcmVhdGVHYWluKCk7XG4gICAgYm9vbS50eXBlID0gJ3NpbmUnO1xuICAgIGJvb20uZnJlcXVlbmN5LnNldFZhbHVlQXRUaW1lKDE1MCwgbm93KTtcbiAgICBib29tLmZyZXF1ZW5jeS5leHBvbmVudGlhbFJhbXBUb1ZhbHVlQXRUaW1lKDQ0LCBub3cgKyAwLjI4KTtcbiAgICBib29tR2Fpbi5nYWluLnNldFZhbHVlQXRUaW1lKDAuMzgsIG5vdyk7XG4gICAgYm9vbUdhaW4uZ2Fpbi5leHBvbmVudGlhbFJhbXBUb1ZhbHVlQXRUaW1lKDAuMDAxLCBub3cgKyAwLjMyKTtcbiAgICBib29tLmNvbm5lY3QoYm9vbUdhaW4pO1xuICAgIGJvb21HYWluLmNvbm5lY3QoYnVzKTtcbiAgICBib29tLnN0YXJ0KG5vdyk7XG4gICAgYm9vbS5zdG9wKG5vdyArIDAuMzQpO1xuXG4gICAgaWYgKHdpbnMgPj0gMykge1xuICAgICAgLy8gQnJpZ2h0IEphcGFuZXNlIHBlbnRhdG9uaWMga290byBhcnBlZ2dpbyAoRDUsIEU1LCBHNSwgQTUsIEQ2KVxuICAgICAgY29uc3Qgbm90ZXMgPSB3aW5zID09PSA1ID8gWzU4Ny4zLCA2NTkuMywgNzg0LjAsIDg4MC4wLCAxMTc0LjddIDogWzU4Ny4zLCA3ODQuMCwgODgwLjBdO1xuICAgICAgbm90ZXMuZm9yRWFjaCgoZnJlcSwgaSkgPT4ge1xuICAgICAgICBjb25zdCB0ID0gbm93ICsgMC4wNCArIGkgKiAwLjA1NTtcbiAgICAgICAgY29uc3Qgb3NjID0gY3R4LmNyZWF0ZU9zY2lsbGF0b3IoKTtcbiAgICAgICAgY29uc3QgZyA9IGN0eC5jcmVhdGVHYWluKCk7XG4gICAgICAgIG9zYy50eXBlID0gJ3RyaWFuZ2xlJztcbiAgICAgICAgb3NjLmZyZXF1ZW5jeS5zZXRWYWx1ZUF0VGltZShmcmVxLCB0KTtcbiAgICAgICAgZy5nYWluLnNldFZhbHVlQXRUaW1lKDAuMTgsIHQpO1xuICAgICAgICBnLmdhaW4uZXhwb25lbnRpYWxSYW1wVG9WYWx1ZUF0VGltZSgwLjAwMSwgdCArIDAuNDIpO1xuICAgICAgICBvc2MuY29ubmVjdChnKTtcbiAgICAgICAgZy5jb25uZWN0KGJ1cyk7XG4gICAgICAgIG9zYy5zdGFydCh0KTtcbiAgICAgICAgb3NjLnN0b3AodCArIDAuNDUpO1xuICAgICAgfSk7XG4gICAgfSBlbHNlIGlmICh3aW5zID09PSAwKSB7XG4gICAgICAvLyBDb21pY2FsIGRlc2NlbmRpbmcgc2hhbWlzZW4vZ29uZyBwbHVjayBmb3IgXHU1OTI3XHU1MUY2XG4gICAgICBjb25zdCBub3RlcyA9IFsyOTMuNywgMjYxLjYsIDIwNy43XTtcbiAgICAgIG5vdGVzLmZvckVhY2goKGZyZXEsIGkpID0+IHtcbiAgICAgICAgY29uc3QgdCA9IG5vdyArIDAuMDUgKyBpICogMC4wOTtcbiAgICAgICAgY29uc3Qgb3NjID0gY3R4LmNyZWF0ZU9zY2lsbGF0b3IoKTtcbiAgICAgICAgY29uc3QgZyA9IGN0eC5jcmVhdGVHYWluKCk7XG4gICAgICAgIG9zYy50eXBlID0gJ3Nhd3Rvb3RoJztcbiAgICAgICAgb3NjLmZyZXF1ZW5jeS5zZXRWYWx1ZUF0VGltZShmcmVxLCB0KTtcbiAgICAgICAgb3NjLmZyZXF1ZW5jeS5leHBvbmVudGlhbFJhbXBUb1ZhbHVlQXRUaW1lKGZyZXEgKiAwLjg4LCB0ICsgMC4yNSk7XG4gICAgICAgIGNvbnN0IGxwID0gY3R4LmNyZWF0ZUJpcXVhZEZpbHRlcigpO1xuICAgICAgICBscC50eXBlID0gJ2xvd3Bhc3MnO1xuICAgICAgICBscC5mcmVxdWVuY3kuc2V0VmFsdWVBdFRpbWUoOTAwLCB0KTtcbiAgICAgICAgZy5nYWluLnNldFZhbHVlQXRUaW1lKDAuMTIsIHQpO1xuICAgICAgICBnLmdhaW4uZXhwb25lbnRpYWxSYW1wVG9WYWx1ZUF0VGltZSgwLjAwMSwgdCArIDAuMjgpO1xuICAgICAgICBvc2MuY29ubmVjdChscCk7XG4gICAgICAgIGxwLmNvbm5lY3QoZyk7XG4gICAgICAgIGcuY29ubmVjdChidXMpO1xuICAgICAgICBvc2Muc3RhcnQodCk7XG4gICAgICAgIG9zYy5zdG9wKHQgKyAwLjMpO1xuICAgICAgfSk7XG4gICAgfSBlbHNlIHtcbiAgICAgIC8vIEdlbnRsZSB3YXJtIDItbm90ZSB3b29kZW4gaHlvc2hpZ2kva290byBhY2NlbnQgZm9yIFx1NTQwOSAvIFx1NjcyQlx1NTQwOVxuICAgICAgWzQ0MCwgNTg3LjNdLmZvckVhY2goKGZyZXEsIGkpID0+IHtcbiAgICAgICAgY29uc3QgdCA9IG5vdyArIDAuMDUgKyBpICogMC4wNztcbiAgICAgICAgY29uc3Qgb3NjID0gY3R4LmNyZWF0ZU9zY2lsbGF0b3IoKTtcbiAgICAgICAgY29uc3QgZyA9IGN0eC5jcmVhdGVHYWluKCk7XG4gICAgICAgIG9zYy50eXBlID0gJ3RyaWFuZ2xlJztcbiAgICAgICAgb3NjLmZyZXF1ZW5jeS5zZXRWYWx1ZUF0VGltZShmcmVxLCB0KTtcbiAgICAgICAgZy5nYWluLnNldFZhbHVlQXRUaW1lKDAuMTUsIHQpO1xuICAgICAgICBnLmdhaW4uZXhwb25lbnRpYWxSYW1wVG9WYWx1ZUF0VGltZSgwLjAwMSwgdCArIDAuMyk7XG4gICAgICAgIG9zYy5jb25uZWN0KGcpO1xuICAgICAgICBnLmNvbm5lY3QoYnVzKTtcbiAgICAgICAgb3NjLnN0YXJ0KHQpO1xuICAgICAgICBvc2Muc3RvcCh0ICsgMC4zMik7XG4gICAgICB9KTtcbiAgICB9XG4gIH1cblxuICAvKiogQ3Jpc3AgaW5rLWJydXNoIHNwbGFzaCBzdGFtcCBhY2NlbnQgb24gcm91bmQgZW5kIC8gcGVuYWx0eSBmaW5pc2ggKi9cbiAgcGxheUlua1NwbGFzaCgpOiB2b2lkIHtcbiAgICBjb25zdCBjdHggPSB0aGlzLm1nci5jb250ZXh0O1xuICAgIGNvbnN0IGJ1cyA9IHRoaXMubWdyLnNmeEdhaW47XG4gICAgaWYgKCFjdHggfHwgIWJ1cyB8fCB0aGlzLm1nci5pc011dGVkKCkpIHJldHVybjtcblxuICAgIGNvbnN0IG5vdyA9IGN0eC5jdXJyZW50VGltZTtcbiAgICBjb25zdCBvc2MgPSBjdHguY3JlYXRlT3NjaWxsYXRvcigpO1xuICAgIGNvbnN0IGcgPSBjdHguY3JlYXRlR2FpbigpO1xuICAgIG9zYy50eXBlID0gJ3NpbmUnO1xuICAgIG9zYy5mcmVxdWVuY3kuc2V0VmFsdWVBdFRpbWUoMjIwLCBub3cpO1xuICAgIG9zYy5mcmVxdWVuY3kuZXhwb25lbnRpYWxSYW1wVG9WYWx1ZUF0VGltZSg2OCwgbm93ICsgMC4xNCk7XG4gICAgZy5nYWluLnNldFZhbHVlQXRUaW1lKDAuMjQsIG5vdyk7XG4gICAgZy5nYWluLmV4cG9uZW50aWFsUmFtcFRvVmFsdWVBdFRpbWUoMC4wMDEsIG5vdyArIDAuMTYpO1xuICAgIG9zYy5jb25uZWN0KGcpO1xuICAgIGcuY29ubmVjdChidXMpO1xuICAgIG9zYy5zdGFydChub3cpO1xuICAgIG9zYy5zdG9wKG5vdyArIDAuMTcpO1xuICB9XG5cbiAgLyoqIExpZ2h0IGNlbGVicmF0b3J5IGhvcCBjaGltZSB3aGVuIHdpbm5lciBqdW1wcyBmb3Igam95ICovXG4gIHBsYXlKdW1wQ2hlZXIoKTogdm9pZCB7XG4gICAgY29uc3QgY3R4ID0gdGhpcy5tZ3IuY29udGV4dDtcbiAgICBjb25zdCBidXMgPSB0aGlzLm1nci5zZnhHYWluO1xuICAgIGlmICghY3R4IHx8ICFidXMgfHwgdGhpcy5tZ3IuaXNNdXRlZCgpKSByZXR1cm47XG5cbiAgICBjb25zdCBub3cgPSBjdHguY3VycmVudFRpbWU7XG4gICAgY29uc3Qgb3NjID0gY3R4LmNyZWF0ZU9zY2lsbGF0b3IoKTtcbiAgICBjb25zdCBnID0gY3R4LmNyZWF0ZUdhaW4oKTtcbiAgICBvc2MudHlwZSA9ICdzaW5lJztcbiAgICBvc2MuZnJlcXVlbmN5LnNldFZhbHVlQXRUaW1lKDUyMCwgbm93KTtcbiAgICBvc2MuZnJlcXVlbmN5LmV4cG9uZW50aWFsUmFtcFRvVmFsdWVBdFRpbWUoODgwLCBub3cgKyAwLjExKTtcbiAgICBnLmdhaW4uc2V0VmFsdWVBdFRpbWUoMC4xMiwgbm93KTtcbiAgICBnLmdhaW4uZXhwb25lbnRpYWxSYW1wVG9WYWx1ZUF0VGltZSgwLjAwMSwgbm93ICsgMC4xNCk7XG4gICAgb3NjLmNvbm5lY3QoZyk7XG4gICAgZy5jb25uZWN0KGJ1cyk7XG4gICAgb3NjLnN0YXJ0KG5vdyk7XG4gICAgb3NjLnN0b3Aobm93ICsgMC4xNSk7XG4gIH1cblxuICBwbGF5U3dpbmcodHlwZTogU3dpbmdUeXBlID0gJ25vcm1hbCcsIGNoYXJnZVJhdGlvID0gMCk6IHZvaWQge1xuICAgIGNvbnN0IGJhc2VSYXRlID0gdHlwZSA9PT0gJ3VwcGVyJyA/IDEuMjQgOiAxLjA7XG4gICAgdGhpcy5tZ3IucGxheVNmeCgnc3dpbmcnLCB7XG4gICAgICB2b2x1bWU6IDAuNjUgKyBjaGFyZ2VSYXRpbyAqIDAuMjIsXG4gICAgICByYXRlOiBiYXNlUmF0ZSAtIGNoYXJnZVJhdGlvICogMC4xMixcbiAgICAgIGppdHRlcjogMC4wNixcbiAgICB9KTtcbiAgfVxuXG4gIHBsYXlDaGFyZ2VNYXgoKTogdm9pZCB7XG4gICAgdGhpcy5tZ3IucGxheVNmeCgndWlfY2xpY2snLCB7IHZvbHVtZTogMC41LCByYXRlOiAxLjU1LCBtaW5HYXBNczogMTIwIH0pO1xuICB9XG5cbiAgcGxheU1pc3MoKTogdm9pZCB7XG4gICAgdGhpcy5tZ3IucGxheVNmeCgnbWlzcycsIHsgdm9sdW1lOiAwLjg1IH0pO1xuICB9XG5cbiAgcGxheUlua0JydXNoKCk6IHZvaWQge1xuICAgIHRoaXMubWdyLnBsYXlTZngoJ2lua19icnVzaCcsIHsgdm9sdW1lOiAwLjkgfSk7XG4gIH1cblxuICBwbGF5Um91bmRTdGFydCgpOiB2b2lkIHtcbiAgICB0aGlzLm1nci5wbGF5U2Z4KCdyb3VuZF9zdGFydCcsIHsgdm9sdW1lOiAwLjg1IH0pO1xuICB9XG5cbiAgcGxheVZpY3RvcnkoKTogdm9pZCB7XG4gICAgdGhpcy5tZ3IucGxheVNmeCgndmljdG9yeScsIHsgdm9sdW1lOiAwLjkyIH0pO1xuICB9XG5cbiAgcGxheURlZmVhdCgpOiB2b2lkIHtcbiAgICB0aGlzLm1nci5wbGF5U2Z4KCdkZWZlYXQnLCB7IHZvbHVtZTogMC44OCB9KTtcbiAgfVxuXG4gIHBsYXlVaUNsaWNrKCk6IHZvaWQge1xuICAgIHRoaXMubWdyLnBsYXlTZngoJ3VpX2NsaWNrJywgeyB2b2x1bWU6IDAuNyB9KTtcbiAgfVxuXG4gIHRvZ2dsZU11dGUoKTogYm9vbGVhbiB7XG4gICAgcmV0dXJuIHRoaXMubWdyLnRvZ2dsZU11dGUoKTtcbiAgfVxuXG4gIGlzTXV0ZWQoKTogYm9vbGVhbiB7XG4gICAgcmV0dXJuIHRoaXMubWdyLmlzTXV0ZWQoKTtcbiAgfVxuXG4gIGRpc3Bvc2UoKTogdm9pZCB7XG4gICAgdGhpcy5tZ3IuZGlzcG9zZSgpO1xuICB9XG59XG4iLCAiaW1wb3J0IFBoYXNlciBmcm9tICdwaGFzZXInO1xuaW1wb3J0IHsgR2FtZUF1ZGlvIH0gZnJvbSAnLi4vZ2FtZUF1ZGlvJztcblxuZXhwb3J0IGNsYXNzIEJvb3RTY2VuZSBleHRlbmRzIFBoYXNlci5TY2VuZSB7XG4gIHByaXZhdGUgYXVkaW8hOiBHYW1lQXVkaW87XG5cbiAgY29uc3RydWN0b3IoKSB7XG4gICAgc3VwZXIoeyBrZXk6ICdCb290U2NlbmUnIH0pO1xuICB9XG5cbiAgaW5pdChkYXRhPzogeyBhdWRpbz86IEdhbWVBdWRpbyB9KTogdm9pZCB7XG4gICAgaWYgKGRhdGE/LmF1ZGlvKSB7XG4gICAgICB0aGlzLmF1ZGlvID0gZGF0YS5hdWRpbztcbiAgICB9IGVsc2Uge1xuICAgICAgY29uc3QgcmVnQXVkaW8gPSB0aGlzLnJlZ2lzdHJ5LmdldCgnYXVkaW8nKSBhcyBHYW1lQXVkaW8gfCB1bmRlZmluZWQ7XG4gICAgICBpZiAocmVnQXVkaW8pIHtcbiAgICAgICAgdGhpcy5hdWRpbyA9IHJlZ0F1ZGlvO1xuICAgICAgfVxuICAgIH1cbiAgfVxuXG4gIHByZWxvYWQoKTogdm9pZCB7XG4gICAgY29uc3QgdyA9IHRoaXMuc2NhbGUud2lkdGg7XG4gICAgY29uc3QgaCA9IHRoaXMuc2NhbGUuaGVpZ2h0O1xuXG4gICAgY29uc3QgYmcgPSB0aGlzLmFkZC5yZWN0YW5nbGUodyAvIDIsIGggLyAyLCB3LCBoLCAweDJiMWExNCk7XG4gICAgYmcuc2V0RGVwdGgoMCk7XG5cbiAgICBjb25zdCBsb2FkaW5nVGV4dCA9IHRoaXMuYWRkXG4gICAgICAudGV4dCh3IC8gMiwgaCAvIDIgLSAxOCwgJ1x1NjVCMFx1NjYyNVx1RkYwMVx1NThBOFx1NTg1N1x1MzA4QVx1N0ZCRFx1NUI1MFx1Njc3Rlxcblx1OEFBRFx1MzA3Rlx1OEZCQ1x1MzA3Rlx1NEUyRFx1MjAyNicsIHtcbiAgICAgICAgZm9udEZhbWlseTogJ1wiSGlyYWdpbm8gS2FrdSBHb3RoaWMgUHJvTlwiLCBcIll1IEdvdGhpY1wiLCBcIklQQVBHb3RoaWNcIiwgc2Fucy1zZXJpZicsXG4gICAgICAgIGZvbnRTaXplOiAnMjJweCcsXG4gICAgICAgIGNvbG9yOiAnI2ZmZjRlMCcsXG4gICAgICAgIGFsaWduOiAnY2VudGVyJyxcbiAgICAgIH0pXG4gICAgICAuc2V0T3JpZ2luKDAuNSk7XG5cbiAgICBjb25zdCBiYXJCZyA9IHRoaXMuYWRkLnJlY3RhbmdsZSh3IC8gMiwgaCAvIDIgKyAzNCwgMjQwLCAxMiwgMHg0YjJmMjQpO1xuICAgIGNvbnN0IGJhckZpbGwgPSB0aGlzLmFkZC5yZWN0YW5nbGUodyAvIDIgLSAxMTgsIGggLyAyICsgMzQsIDQsIDgsIDB4ZTg0ZDNkKS5zZXRPcmlnaW4oMCwgMC41KTtcblxuICAgIHRoaXMubG9hZC5vbigncHJvZ3Jlc3MnLCAodmFsOiBudW1iZXIpID0+IHtcbiAgICAgIGJhckZpbGwud2lkdGggPSBNYXRoLm1heCg0LCAyMzYgKiB2YWwpO1xuICAgIH0pO1xuXG4gICAgdGhpcy5sb2FkLmltYWdlKCdiZ19mYXJfc2t5JywgJ2Fzc2V0cy9iYWNrZ3JvdW5kcy9iZ19mYXJfc2t5LnBuZycpO1xuICAgIHRoaXMubG9hZC5pbWFnZSgnYmdfbWlkX3NocmluZScsICdhc3NldHMvYmFja2dyb3VuZHMvYmdfbWlkX3NocmluZS5wbmcnKTtcbiAgICB0aGlzLmxvYWQuaW1hZ2UoJ2JnX2dyb3VuZF9jb3VydCcsICdhc3NldHMvYmFja2dyb3VuZHMvYmdfZ3JvdW5kX2NvdXJ0LnBuZycpO1xuICAgIHRoaXMubG9hZC5pbWFnZSgnYmdfZmdfc2lsaG91ZXR0ZXMnLCAnYXNzZXRzL2JhY2tncm91bmRzL2JnX2ZnX3NpbGhvdWV0dGVzLnBuZycpO1xuICAgIHRoaXMubG9hZC5zcHJpdGVzaGVldCgncGxheWVyX2FrYW5lJywgJ2Fzc2V0cy9zcHJpdGVzL3BsYXllcl9ha2FuZV9zaGVldF80eDEucG5nJywge1xuICAgICAgZnJhbWVXaWR0aDogNTEyLFxuICAgICAgZnJhbWVIZWlnaHQ6IDUxMixcbiAgICB9KTtcbiAgICB0aGlzLmxvYWQuc3ByaXRlc2hlZXQoJ3BsYXllcl9ha2FuZV9zY29vcCcsICdhc3NldHMvc3ByaXRlcy9wbGF5ZXJfYWthbmVfc2Nvb3BfMngxLnBuZycsIHtcbiAgICAgIGZyYW1lV2lkdGg6IDUxMixcbiAgICAgIGZyYW1lSGVpZ2h0OiA1MTIsXG4gICAgfSk7XG4gICAgdGhpcy5sb2FkLnNwcml0ZXNoZWV0KCdwbGF5ZXJfYWthbmVfcmVzdWx0JywgJ2Fzc2V0cy9zcHJpdGVzL3BsYXllcl9ha2FuZV9yZXN1bHRfMngxLnBuZycsIHtcbiAgICAgIGZyYW1lV2lkdGg6IDUxMixcbiAgICAgIGZyYW1lSGVpZ2h0OiA1MTIsXG4gICAgfSk7XG4gICAgdGhpcy5sb2FkLnNwcml0ZXNoZWV0KCdjcHVfc3VtaXJlJywgJ2Fzc2V0cy9zcHJpdGVzL2NwdV9zdW1pcmVfc2hlZXRfNHgxLnBuZycsIHtcbiAgICAgIGZyYW1lV2lkdGg6IDUxMixcbiAgICAgIGZyYW1lSGVpZ2h0OiA1MTIsXG4gICAgfSk7XG4gICAgdGhpcy5sb2FkLnNwcml0ZXNoZWV0KCdjcHVfc3VtaXJlX3Njb29wJywgJ2Fzc2V0cy9zcHJpdGVzL2NwdV9zdW1pcmVfc2Nvb3BfMngxLnBuZycsIHtcbiAgICAgIGZyYW1lV2lkdGg6IDUxMixcbiAgICAgIGZyYW1lSGVpZ2h0OiA1MTIsXG4gICAgfSk7XG4gICAgdGhpcy5sb2FkLnNwcml0ZXNoZWV0KCdjcHVfc3VtaXJlX3Jlc3VsdCcsICdhc3NldHMvc3ByaXRlcy9jcHVfc3VtaXJlX3Jlc3VsdF8yeDEucG5nJywge1xuICAgICAgZnJhbWVXaWR0aDogNTEyLFxuICAgICAgZnJhbWVIZWlnaHQ6IDUxMixcbiAgICB9KTtcbiAgICB0aGlzLmxvYWQuaW1hZ2UoJ3BsYXllcl9wb3J0cmFpdCcsICdhc3NldHMvc3ByaXRlcy9wbGF5ZXJfcG9ydHJhaXQucG5nJyk7XG4gICAgdGhpcy5sb2FkLmltYWdlKCdjcHVfcG9ydHJhaXQnLCAnYXNzZXRzL3Nwcml0ZXMvY3B1X3BvcnRyYWl0LnBuZycpO1xuICAgIHRoaXMubG9hZC5pbWFnZSgnaGFuZScsICdhc3NldHMvc3ByaXRlcy9oYW5lLnBuZycpO1xuICAgIHRoaXMubG9hZC5pbWFnZSgnaW5rX2JydXNoJywgJ2Fzc2V0cy9zcHJpdGVzL2lua19icnVzaC5wbmcnKTtcblxuICAgIHRoaXMubG9hZC5vbmNlKCdjb21wbGV0ZScsICgpID0+IHtcbiAgICAgIGxvYWRpbmdUZXh0LmRlc3Ryb3koKTtcbiAgICAgIGJhckJnLmRlc3Ryb3koKTtcbiAgICAgIGJhckZpbGwuZGVzdHJveSgpO1xuICAgIH0pO1xuICB9XG5cbiAgY3JlYXRlKCk6IHZvaWQge1xuICAgIHRoaXMuZW5zdXJlVXRpbGl0eVRleHR1cmVzKCk7XG4gICAgaWYgKHRoaXMuYXVkaW8pIHtcbiAgICAgIHZvaWQgdGhpcy5hdWRpby5wcmVsb2FkKCk7XG4gICAgfVxuICAgIHRoaXMuc2NlbmUuc3RhcnQoJ0hhbmV0c3VraVNjZW5lJywgeyBhdWRpbzogdGhpcy5hdWRpbyB9KTtcbiAgfVxuXG4gIC8qKlxuICAgKiBQcmUtYmFrZSBhbGwgcGFydGljbGUsIHNoYWRvdywgcmluZywgdHJhaWwsIGF1cmEsIGdsb29tLCBkdXN0LCBjb25mZXR0aSwgYW5kIHN3aW5nLWFyY1xuICAgKiB0ZXh0dXJlcyBpbnRvIEdQVSBtZW1vcnkgb25jZSBzbyBnYW1lcGxheSByZW5kZXJzIHZpYSBwdXJlIGJhdGNoZWQgV2ViR0wgc3ByaXRlcy5cbiAgICovXG4gIHByaXZhdGUgZW5zdXJlVXRpbGl0eVRleHR1cmVzKCk6IHZvaWQge1xuICAgIGlmICghdGhpcy50ZXh0dXJlcy5leGlzdHMoJ3BldGFsX3RleCcpKSB7XG4gICAgICBjb25zdCBnID0gdGhpcy5hZGQuZ3JhcGhpY3MoKTtcbiAgICAgIGcuZmlsbFN0eWxlKDB4ZmZjMmQ0LCAxKTtcbiAgICAgIGcuZmlsbEVsbGlwc2UoMTYsIDE2LCAyMCwgMTIpO1xuICAgICAgZy5maWxsU3R5bGUoMHhmZmU2ZWUsIDAuODUpO1xuICAgICAgZy5maWxsRWxsaXBzZSgxMywgMTQsIDEwLCA2KTtcbiAgICAgIGcuZ2VuZXJhdGVUZXh0dXJlKCdwZXRhbF90ZXgnLCAzMiwgMzIpO1xuICAgICAgZy5kZXN0cm95KCk7XG4gICAgfVxuICAgIGlmICghdGhpcy50ZXh0dXJlcy5leGlzdHMoJ2lua19kcm9wX3RleCcpKSB7XG4gICAgICBjb25zdCBnID0gdGhpcy5hZGQuZ3JhcGhpY3MoKTtcbiAgICAgIGcuZmlsbFN0eWxlKDB4MTYxMjE0LCAxKTtcbiAgICAgIGcuZmlsbENpcmNsZSgxNiwgMTYsIDExKTtcbiAgICAgIGcuZmlsbFN0eWxlKDB4MmUyNDI4LCAwLjcpO1xuICAgICAgZy5maWxsQ2lyY2xlKDEzLCAxMywgNCk7XG4gICAgICBnLmdlbmVyYXRlVGV4dHVyZSgnaW5rX2Ryb3BfdGV4JywgMzIsIDMyKTtcbiAgICAgIGcuZGVzdHJveSgpO1xuICAgIH1cbiAgICBpZiAoIXRoaXMudGV4dHVyZXMuZXhpc3RzKCdzcGFya190ZXgnKSkge1xuICAgICAgY29uc3QgZyA9IHRoaXMuYWRkLmdyYXBoaWNzKCk7XG4gICAgICBnLmZpbGxTdHlsZSgweGZmZTE3ZCwgMC40NSk7XG4gICAgICBnLmZpbGxDaXJjbGUoMTYsIDE2LCAxMyk7XG4gICAgICBnLmZpbGxTdHlsZSgweGZmZTE3ZCwgMSk7XG4gICAgICBnLmZpbGxDaXJjbGUoMTYsIDE2LCA4KTtcbiAgICAgIGcuZmlsbFN0eWxlKDB4ZmZmZmZmLCAwLjk1KTtcbiAgICAgIGcuZmlsbENpcmNsZSgxNiwgMTYsIDQpO1xuICAgICAgZy5nZW5lcmF0ZVRleHR1cmUoJ3NwYXJrX3RleCcsIDMyLCAzMik7XG4gICAgICBnLmRlc3Ryb3koKTtcbiAgICB9XG4gICAgaWYgKCF0aGlzLnRleHR1cmVzLmV4aXN0cygnY29uZmV0dGlfdGV4JykpIHtcbiAgICAgIC8vIENyaXNwIHdoaXRlIHBhcGVyIGNvbmZldHRpIHJpYmJvbiAodGludGVkIGR5bmFtaWNhbGx5IHBlciBwYXJ0aWNsZSBpbiBmZXN0aXZlIGNvbG9ycylcbiAgICAgIGNvbnN0IGcgPSB0aGlzLmFkZC5ncmFwaGljcygpO1xuICAgICAgZy5maWxsU3R5bGUoMHhmZmZmZmYsIDEpO1xuICAgICAgZy5maWxsUm91bmRlZFJlY3QoNiwgMTAsIDIwLCAxMiwgMyk7XG4gICAgICBnLmZpbGxTdHlsZSgweGZmZmZmZiwgMC41NSk7XG4gICAgICBnLmZpbGxSZWN0KDgsIDEyLCAxNiwgNCk7XG4gICAgICBnLmdlbmVyYXRlVGV4dHVyZSgnY29uZmV0dGlfdGV4JywgMzIsIDMyKTtcbiAgICAgIGcuZGVzdHJveSgpO1xuICAgIH1cbiAgICBpZiAoIXRoaXMudGV4dHVyZXMuZXhpc3RzKCdkdXN0X3B1ZmZfdGV4JykpIHtcbiAgICAgIC8vIFNvZnQgY291cnR5YXJkIHNhbmQvZHVzdCBwdWZmIGZvciBmb290d29yayAmIGxhbmRpbmdzXG4gICAgICBjb25zdCBnID0gdGhpcy5hZGQuZ3JhcGhpY3MoKTtcbiAgICAgIGcuZmlsbFN0eWxlKDB4ZjVlMmM0LCAwLjI4KTtcbiAgICAgIGcuZmlsbENpcmNsZSgzMiwgMzIsIDI2KTtcbiAgICAgIGcuZmlsbFN0eWxlKDB4ZjllYmQ0LCAwLjQ1KTtcbiAgICAgIGcuZmlsbENpcmNsZSgyOCwgMzAsIDE4KTtcbiAgICAgIGcuZmlsbFN0eWxlKDB4ZmZmNWU0LCAwLjYpO1xuICAgICAgZy5maWxsQ2lyY2xlKDM2LCAzNCwgMTMpO1xuICAgICAgZy5nZW5lcmF0ZVRleHR1cmUoJ2R1c3RfcHVmZl90ZXgnLCA2NCwgNjQpO1xuICAgICAgZy5kZXN0cm95KCk7XG4gICAgfVxuICAgIGlmICghdGhpcy50ZXh0dXJlcy5leGlzdHMoJ2xhbnRlcm5fZ2xvd190ZXgnKSkge1xuICAgICAgLy8gU29mdCB3YXJtIHJhZGlhbCBsYW50ZXJuIC8gbW9ybmluZyBzdW5iZWFtIGdsb3cgKDI1NngyNTYgUE9UKVxuICAgICAgY29uc3QgY2FudmFzVGV4ID0gdGhpcy50ZXh0dXJlcy5jcmVhdGVDYW52YXMoJ2xhbnRlcm5fZ2xvd190ZXgnLCAyNTYsIDI1Nik7XG4gICAgICBpZiAoY2FudmFzVGV4KSB7XG4gICAgICAgIGNvbnN0IGN0eCA9IGNhbnZhc1RleC5nZXRDb250ZXh0KCk7XG4gICAgICAgIGNvbnN0IGdyYWQgPSBjdHguY3JlYXRlUmFkaWFsR3JhZGllbnQoMTI4LCAxMjgsIDYsIDEyOCwgMTI4LCAxMjQpO1xuICAgICAgICBncmFkLmFkZENvbG9yU3RvcCgwLCAncmdiYSgyNTUsIDI0MCwgMTkwLCAwLjcyKScpO1xuICAgICAgICBncmFkLmFkZENvbG9yU3RvcCgwLjM1LCAncmdiYSgyNTUsIDE5MiwgOTIsIDAuMzIpJyk7XG4gICAgICAgIGdyYWQuYWRkQ29sb3JTdG9wKDAuNywgJ3JnYmEoMjU1LCAxMjYsIDYyLCAwLjEpJyk7XG4gICAgICAgIGdyYWQuYWRkQ29sb3JTdG9wKDEsICdyZ2JhKDI1NSwgMTIwLCA1MCwgMCknKTtcbiAgICAgICAgY3R4LmZpbGxTdHlsZSA9IGdyYWQ7XG4gICAgICAgIGN0eC5maWxsUmVjdCgwLCAwLCAyNTYsIDI1Nik7XG4gICAgICAgIGNhbnZhc1RleC5yZWZyZXNoKCk7XG4gICAgICB9XG4gICAgfVxuICAgIGlmICghdGhpcy50ZXh0dXJlcy5leGlzdHMoJ2F1cmFfZ2xvd190ZXgnKSkge1xuICAgICAgLy8gR29sZGVuIGZlc3RpdmUgc3VuYnVyc3QgYXVyYSBmb3IgdmljdG9yeSBjZWxlYnJhdGlvbiAmIGZvcnR1bmUgc2hvd2Nhc2UgKDI1NngyNTYgUE9UKVxuICAgICAgY29uc3QgY2FudmFzVGV4ID0gdGhpcy50ZXh0dXJlcy5jcmVhdGVDYW52YXMoJ2F1cmFfZ2xvd190ZXgnLCAyNTYsIDI1Nik7XG4gICAgICBpZiAoY2FudmFzVGV4KSB7XG4gICAgICAgIGNvbnN0IGN0eCA9IGNhbnZhc1RleC5nZXRDb250ZXh0KCk7XG4gICAgICAgIGNvbnN0IGdyYWQgPSBjdHguY3JlYXRlUmFkaWFsR3JhZGllbnQoMTI4LCAxMjgsIDEyLCAxMjgsIDEyOCwgMTI0KTtcbiAgICAgICAgZ3JhZC5hZGRDb2xvclN0b3AoMCwgJ3JnYmEoMjU1LCAyNDgsIDE5NiwgMC44NSknKTtcbiAgICAgICAgZ3JhZC5hZGRDb2xvclN0b3AoMC40NSwgJ3JnYmEoMjU1LCAyMDYsIDgyLCAwLjM4KScpO1xuICAgICAgICBncmFkLmFkZENvbG9yU3RvcCgxLCAncmdiYSgyNTUsIDE4MCwgNDgsIDApJyk7XG4gICAgICAgIGN0eC5maWxsU3R5bGUgPSBncmFkO1xuICAgICAgICBjdHguZmlsbFJlY3QoMCwgMCwgMjU2LCAyNTYpO1xuICAgICAgICAvLyBTdWJ0bGUgZ29sZGVuIHN1bi1yYXlzXG4gICAgICAgIGN0eC5zYXZlKCk7XG4gICAgICAgIGN0eC50cmFuc2xhdGUoMTI4LCAxMjgpO1xuICAgICAgICBmb3IgKGxldCBpID0gMDsgaSA8IDEyOyBpKyspIHtcbiAgICAgICAgICBjdHgucm90YXRlKChNYXRoLlBJICogMikgLyAxMik7XG4gICAgICAgICAgY3R4LmZpbGxTdHlsZSA9ICdyZ2JhKDI1NSwgMjM2LCAxNTAsIDAuMTYpJztcbiAgICAgICAgICBjdHguYmVnaW5QYXRoKCk7XG4gICAgICAgICAgY3R4Lm1vdmVUbygwLCAwKTtcbiAgICAgICAgICBjdHgubGluZVRvKC0xMCwgLTEyMCk7XG4gICAgICAgICAgY3R4LmxpbmVUbygxMCwgLTEyMCk7XG4gICAgICAgICAgY3R4LmNsb3NlUGF0aCgpO1xuICAgICAgICAgIGN0eC5maWxsKCk7XG4gICAgICAgIH1cbiAgICAgICAgY3R4LnJlc3RvcmUoKTtcbiAgICAgICAgY2FudmFzVGV4LnJlZnJlc2goKTtcbiAgICAgIH1cbiAgICB9XG4gICAgaWYgKCF0aGlzLnRleHR1cmVzLmV4aXN0cygnZ2xvb21fbGluZXNfdGV4JykpIHtcbiAgICAgIC8vIENvbWljIGFuaW1lIHZlcnRpY2FsIGJsdWUtaW5kaWdvIGdsb29tIHN0cmVha3MgKDEyOHgxMjggUE9UKVxuICAgICAgY29uc3QgY2FudmFzVGV4ID0gdGhpcy50ZXh0dXJlcy5jcmVhdGVDYW52YXMoJ2dsb29tX2xpbmVzX3RleCcsIDEyOCwgMTI4KTtcbiAgICAgIGlmIChjYW52YXNUZXgpIHtcbiAgICAgICAgY29uc3QgY3R4ID0gY2FudmFzVGV4LmdldENvbnRleHQoKTtcbiAgICAgICAgY29uc3QgeHMgPSBbMjYsIDQ2LCA2NiwgODYsIDEwMl07XG4gICAgICAgIGNvbnN0IGxlbnMgPSBbNzYsIDk4LCA4NiwgOTQsIDY4XTtcbiAgICAgICAgeHMuZm9yRWFjaCgoeCwgaWR4KSA9PiB7XG4gICAgICAgICAgY29uc3QgbGVuID0gbGVuc1tpZHhdO1xuICAgICAgICAgIGNvbnN0IGdyYWQgPSBjdHguY3JlYXRlTGluZWFyR3JhZGllbnQoeCwgMTIsIHgsIDEyICsgbGVuKTtcbiAgICAgICAgICBncmFkLmFkZENvbG9yU3RvcCgwLCAncmdiYSg1OCwgNzIsIDEzOCwgMC44NSknKTtcbiAgICAgICAgICBncmFkLmFkZENvbG9yU3RvcCgwLjY1LCAncmdiYSg5MiwgMTE0LCAxODQsIDAuNDUpJyk7XG4gICAgICAgICAgZ3JhZC5hZGRDb2xvclN0b3AoMSwgJ3JnYmEoMTEwLCAxMzIsIDIwMCwgMCknKTtcbiAgICAgICAgICBjdHguc3Ryb2tlU3R5bGUgPSBncmFkO1xuICAgICAgICAgIGN0eC5saW5lV2lkdGggPSBpZHggJSAyID09PSAwID8gNSA6IDMuNTtcbiAgICAgICAgICBjdHgubGluZUNhcCA9ICdyb3VuZCc7XG4gICAgICAgICAgY3R4LmJlZ2luUGF0aCgpO1xuICAgICAgICAgIGN0eC5tb3ZlVG8oeCwgMTIgKyAoaWR4ICUgMikgKiA4KTtcbiAgICAgICAgICBjdHgubGluZVRvKHgsIDEyICsgbGVuKTtcbiAgICAgICAgICBjdHguc3Ryb2tlKCk7XG4gICAgICAgIH0pO1xuICAgICAgICBjYW52YXNUZXgucmVmcmVzaCgpO1xuICAgICAgfVxuICAgIH1cbiAgICBpZiAoIXRoaXMudGV4dHVyZXMuZXhpc3RzKCdzd2VhdF9kcm9wX3RleCcpKSB7XG4gICAgICAvLyBDb21pYyBhbmltZSB0ZWFyZHJvcCBzd2VhdCBkcm9wICg2NHg2NCBQT1QpXG4gICAgICBjb25zdCBjYW52YXNUZXggPSB0aGlzLnRleHR1cmVzLmNyZWF0ZUNhbnZhcygnc3dlYXRfZHJvcF90ZXgnLCA2NCwgNjQpO1xuICAgICAgaWYgKGNhbnZhc1RleCkge1xuICAgICAgICBjb25zdCBjdHggPSBjYW52YXNUZXguZ2V0Q29udGV4dCgpO1xuICAgICAgICBjdHguYmVnaW5QYXRoKCk7XG4gICAgICAgIGN0eC5tb3ZlVG8oMzIsIDgpO1xuICAgICAgICBjdHguYmV6aWVyQ3VydmVUbyg0OCwgMjgsIDUyLCA0NiwgMzIsIDU2KTtcbiAgICAgICAgY3R4LmJlemllckN1cnZlVG8oMTIsIDQ2LCAxNiwgMjgsIDMyLCA4KTtcbiAgICAgICAgY3R4LmNsb3NlUGF0aCgpO1xuICAgICAgICBjb25zdCBncmFkID0gY3R4LmNyZWF0ZUxpbmVhckdyYWRpZW50KDIwLCAxMCwgNDAsIDU2KTtcbiAgICAgICAgZ3JhZC5hZGRDb2xvclN0b3AoMCwgJyNlOGZiZmYnKTtcbiAgICAgICAgZ3JhZC5hZGRDb2xvclN0b3AoMC41NSwgJyM4NmRjZmYnKTtcbiAgICAgICAgZ3JhZC5hZGRDb2xvclN0b3AoMSwgJyMzZDlhZTgnKTtcbiAgICAgICAgY3R4LmZpbGxTdHlsZSA9IGdyYWQ7XG4gICAgICAgIGN0eC5maWxsKCk7XG4gICAgICAgIGN0eC5saW5lV2lkdGggPSAzLjU7XG4gICAgICAgIGN0eC5zdHJva2VTdHlsZSA9ICcjMWU0YTdhJztcbiAgICAgICAgY3R4LnN0cm9rZSgpO1xuICAgICAgICAvLyBHbG9zc3kgc3BlY3VsYXIgaGlnaGxpZ2h0XG4gICAgICAgIGN0eC5maWxsU3R5bGUgPSAncmdiYSgyNTUsIDI1NSwgMjU1LCAwLjkpJztcbiAgICAgICAgY3R4LmJlZ2luUGF0aCgpO1xuICAgICAgICBjdHguZWxsaXBzZSgyNSwgMzQsIDQsIDgsIC0wLjI1LCAwLCBNYXRoLlBJICogMik7XG4gICAgICAgIGN0eC5maWxsKCk7XG4gICAgICAgIGNhbnZhc1RleC5yZWZyZXNoKCk7XG4gICAgICB9XG4gICAgfVxuICAgIGlmICghdGhpcy50ZXh0dXJlcy5leGlzdHMoJ2lua19zcGxhc2hfdGV4JykpIHtcbiAgICAgIC8vIEV4cHJlc3NpdmUgc3VtaS1pbmsgc3BsYXNoIGJsb3QgZm9yIHBvaW50IHNjb3JlZCAmIHBlbmFsdHkgc3RhbXAgKDEyOHgxMjggUE9UKVxuICAgICAgY29uc3QgZyA9IHRoaXMuYWRkLmdyYXBoaWNzKCk7XG4gICAgICBnLmZpbGxTdHlsZSgweDE2MTIxNCwgMC45Mik7XG4gICAgICBnLmZpbGxDaXJjbGUoNjQsIDY0LCAyNCk7XG4gICAgICBjb25zdCBibG9icyA9IFtcbiAgICAgICAgWzM2LCA0NCwgMTFdLFxuICAgICAgICBbOTQsIDQ2LCA5XSxcbiAgICAgICAgWzMyLCA4MiwgOF0sXG4gICAgICAgIFs5MiwgODQsIDEyXSxcbiAgICAgICAgWzY0LCAyOCwgOF0sXG4gICAgICAgIFs2NiwgOTgsIDddLFxuICAgICAgICBbMjAsIDYyLCA1XSxcbiAgICAgICAgWzEwOCwgNjYsIDVdLFxuICAgICAgICBbNDgsIDI2LCA0XSxcbiAgICAgICAgWzgyLCAyNCwgNF0sXG4gICAgICBdO1xuICAgICAgZm9yIChjb25zdCBbYngsIGJ5LCBicl0gb2YgYmxvYnMpIHtcbiAgICAgICAgZy5maWxsQ2lyY2xlKGJ4LCBieSwgYnIpO1xuICAgICAgICBnLmxpbmVTdHlsZShNYXRoLm1heCgyLCBiciAqIDAuNTUpLCAweDE2MTIxNCwgMC44OCk7XG4gICAgICAgIGcubGluZUJldHdlZW4oNjQsIDY0LCBieCwgYnkpO1xuICAgICAgfVxuICAgICAgZy5nZW5lcmF0ZVRleHR1cmUoJ2lua19zcGxhc2hfdGV4JywgMTI4LCAxMjgpO1xuICAgICAgZy5kZXN0cm95KCk7XG4gICAgfVxuICAgIGlmICghdGhpcy50ZXh0dXJlcy5leGlzdHMoJ3NoYWRvd190ZXgnKSkge1xuICAgICAgY29uc3QgZyA9IHRoaXMuYWRkLmdyYXBoaWNzKCk7XG4gICAgICBnLmZpbGxTdHlsZSgweDJiMWExMiwgMC4zNSk7XG4gICAgICBnLmZpbGxFbGxpcHNlKDY0LCAxNiwgMTIwLCAyNik7XG4gICAgICBnLmZpbGxTdHlsZSgweDFkMTEwYywgMC40NSk7XG4gICAgICBnLmZpbGxFbGxpcHNlKDY0LCAxNiwgODQsIDE2KTtcbiAgICAgIGcuZ2VuZXJhdGVUZXh0dXJlKCdzaGFkb3dfdGV4JywgMTI4LCAzMik7XG4gICAgICBnLmRlc3Ryb3koKTtcbiAgICB9XG4gICAgaWYgKCF0aGlzLnRleHR1cmVzLmV4aXN0cygndGltaW5nX3JpbmdfdGV4JykpIHtcbiAgICAgIGNvbnN0IGcgPSB0aGlzLmFkZC5ncmFwaGljcygpO1xuICAgICAgZy5saW5lU3R5bGUoNiwgMHhmZmZmZmYsIDEpO1xuICAgICAgZy5zdHJva2VDaXJjbGUoNjQsIDY0LCA1Mik7XG4gICAgICBnLmxpbmVTdHlsZSgyLCAweGZmZmZmZiwgMC41KTtcbiAgICAgIGcuc3Ryb2tlQ2lyY2xlKDY0LCA2NCwgNDQpO1xuICAgICAgZy5nZW5lcmF0ZVRleHR1cmUoJ3RpbWluZ19yaW5nX3RleCcsIDEyOCwgMTI4KTtcbiAgICAgIGcuZGVzdHJveSgpO1xuICAgIH1cbiAgICBpZiAoIXRoaXMudGV4dHVyZXMuZXhpc3RzKCd0cmFpbF9kb3RfdGV4JykpIHtcbiAgICAgIGNvbnN0IGcgPSB0aGlzLmFkZC5ncmFwaGljcygpO1xuICAgICAgZy5maWxsU3R5bGUoMHhmZmZmZmYsIDAuMzUpO1xuICAgICAgZy5maWxsQ2lyY2xlKDE2LCAxNiwgMTQpO1xuICAgICAgZy5maWxsU3R5bGUoMHhmZmZmZmYsIDAuOSk7XG4gICAgICBnLmZpbGxDaXJjbGUoMTYsIDE2LCA4KTtcbiAgICAgIGcuZ2VuZXJhdGVUZXh0dXJlKCd0cmFpbF9kb3RfdGV4JywgMzIsIDMyKTtcbiAgICAgIGcuZGVzdHJveSgpO1xuICAgIH1cbiAgICBpZiAoIXRoaXMudGV4dHVyZXMuZXhpc3RzKCd3aW5kX3N0cmVha190ZXgnKSkge1xuICAgICAgLy8gVGFwZXJlZCBhZXJvZHluYW1pYyB3aW5kLWN1dCAvIHNwZWVkLWxpbmUgc3RyZWFrIChvcmllbnRlZCBob3Jpem9udGFsbHkpXG4gICAgICBjb25zdCBnID0gdGhpcy5hZGQuZ3JhcGhpY3MoKTtcbiAgICAgIGcuZmlsbFN0eWxlKDB4ZmZmZmZmLCAwLjMyKTtcbiAgICAgIGcuZmlsbEVsbGlwc2UoNjQsIDEyLCAxMjIsIDE0KTtcbiAgICAgIGcuZmlsbFN0eWxlKDB4ZmZmZmZmLCAwLjg1KTtcbiAgICAgIGcuZmlsbEVsbGlwc2UoNzYsIDEyLCA4NiwgNik7XG4gICAgICBnLmZpbGxTdHlsZSgweGZmZmZmZiwgMSk7XG4gICAgICBnLmZpbGxFbGxpcHNlKDk0LCAxMiwgNDIsIDMpO1xuICAgICAgZy5nZW5lcmF0ZVRleHR1cmUoJ3dpbmRfc3RyZWFrX3RleCcsIDEyOCwgMjQpO1xuICAgICAgZy5kZXN0cm95KCk7XG4gICAgfVxuICAgIGlmICghdGhpcy50ZXh0dXJlcy5leGlzdHMoJ2ltcGFjdF9yaW5nX3RleCcpKSB7XG4gICAgICAvLyBCb2xkIGV4cGFuZGluZyBzaG9ja3dhdmUgcmluZyBmb3IgY2hhcmdlZCBzaG90c1xuICAgICAgY29uc3QgZyA9IHRoaXMuYWRkLmdyYXBoaWNzKCk7XG4gICAgICBnLmxpbmVTdHlsZSgxMiwgMHhmZmZmZmYsIDAuMzUpO1xuICAgICAgZy5zdHJva2VDaXJjbGUoNjQsIDY0LCA1MCk7XG4gICAgICBnLmxpbmVTdHlsZSg2LCAweGZmZmZmZiwgMC45NSk7XG4gICAgICBnLnN0cm9rZUNpcmNsZSg2NCwgNjQsIDUwKTtcbiAgICAgIGcuZ2VuZXJhdGVUZXh0dXJlKCdpbXBhY3RfcmluZ190ZXgnLCAxMjgsIDEyOCk7XG4gICAgICBnLmRlc3Ryb3koKTtcbiAgICB9XG4gICAgaWYgKCF0aGlzLnRleHR1cmVzLmV4aXN0cygnc3dpbmdfYXJjX3NpZGVfdGV4JykpIHtcbiAgICAgIC8vIEhvcml6b250YWwvZm9yd2FyZCBzd2luZyBhcmMgZmFjaW5nIHJpZ2h0IChjYW4gYmUgZmxpcFggZm9yIENQVSlcbiAgICAgIGNvbnN0IGcgPSB0aGlzLmFkZC5ncmFwaGljcygpO1xuICAgICAgZy5saW5lU3R5bGUoMTQsIDB4ZmZmZmZmLCAwLjM1KTtcbiAgICAgIGcuYmVnaW5QYXRoKCk7XG4gICAgICBnLmFyYyg0OCwgODAsIDYyLCAtTWF0aC5QSSAqIDAuNTIsIE1hdGguUEkgKiAwLjI4LCBmYWxzZSk7XG4gICAgICBnLnN0cm9rZVBhdGgoKTtcbiAgICAgIGcubGluZVN0eWxlKDcsIDB4ZmZmZmZmLCAwLjk1KTtcbiAgICAgIGcuYmVnaW5QYXRoKCk7XG4gICAgICBnLmFyYyg0OCwgODAsIDYyLCAtTWF0aC5QSSAqIDAuNTIsIE1hdGguUEkgKiAwLjI4LCBmYWxzZSk7XG4gICAgICBnLnN0cm9rZVBhdGgoKTtcbiAgICAgIGcuZ2VuZXJhdGVUZXh0dXJlKCdzd2luZ19hcmNfc2lkZV90ZXgnLCAxMjgsIDE2MCk7XG4gICAgICBnLmRlc3Ryb3koKTtcbiAgICB9XG4gICAgaWYgKCF0aGlzLnRleHR1cmVzLmV4aXN0cygnc3dpbmdfYXJjX3VwcGVyX3RleCcpKSB7XG4gICAgICAvLyBFeHByZXNzaXZlIHVuZGVyaGFuZCBzY29vcC91cHBlcmN1dCBjcmVzY2VudCBzd2VlcGluZyBmcm9tIGxvdy1ib3R0b20gdG8gaGlnaC11cHdhcmQgKDI1NngyNTYgUE9UKVxuICAgICAgY29uc3QgZyA9IHRoaXMuYWRkLmdyYXBoaWNzKCk7XG4gICAgICBjb25zdCBjeCA9IDg2O1xuICAgICAgY29uc3QgY3kgPSAxMzY7XG4gICAgICBjb25zdCByT3V0ZXIgPSAxMTI7XG4gICAgICBjb25zdCBySW5uZXIgPSA4ODtcbiAgICAgIGNvbnN0IHN0YXJ0QSA9IE1hdGguUEkgKiAwLjY0O1xuICAgICAgY29uc3QgZW5kQSA9IC1NYXRoLlBJICogMC40MjtcbiAgICAgIGNvbnN0IHN0ZXBzID0gMjg7XG5cbiAgICAgIGZvciAobGV0IGkgPSAwOyBpIDwgc3RlcHM7IGkrKykge1xuICAgICAgICBjb25zdCB0MCA9IGkgLyBzdGVwcztcbiAgICAgICAgY29uc3QgdDEgPSAoaSArIDEpIC8gc3RlcHM7XG4gICAgICAgIGNvbnN0IGEwID0gUGhhc2VyLk1hdGguTGluZWFyKHN0YXJ0QSwgZW5kQSwgdDApO1xuICAgICAgICBjb25zdCBhMSA9IFBoYXNlci5NYXRoLkxpbmVhcihzdGFydEEsIGVuZEEsIHQxKTtcbiAgICAgICAgY29uc3QgdE1pZCA9ICh0MCArIHQxKSAqIDAuNTtcbiAgICAgICAgY29uc3QgZW52ID0gTWF0aC5zaW4oTWF0aC5wb3codE1pZCwgMC43OCkgKiBNYXRoLlBJKTtcbiAgICAgICAgY29uc3QgeDAgPSBjeCArIE1hdGguY29zKGEwKSAqIHJPdXRlcjtcbiAgICAgICAgY29uc3QgeTAgPSBjeSArIE1hdGguc2luKGEwKSAqIHJPdXRlcjtcbiAgICAgICAgY29uc3QgeDEgPSBjeCArIE1hdGguY29zKGExKSAqIHJPdXRlcjtcbiAgICAgICAgY29uc3QgeTEgPSBjeSArIE1hdGguc2luKGExKSAqIHJPdXRlcjtcblxuICAgICAgICBnLmxpbmVTdHlsZShNYXRoLm1heCgyLCAzNCAqIGVudiksIDB4ZmZmZmZmLCAwLjI0ICogZW52KTtcbiAgICAgICAgZy5saW5lQmV0d2Vlbih4MCwgeTAsIHgxLCB5MSk7XG4gICAgICAgIGcubGluZVN0eWxlKE1hdGgubWF4KDEuNSwgMTggKiBlbnYpLCAweGZmZmZmZiwgMC41OCAqIGVudik7XG4gICAgICAgIGcubGluZUJldHdlZW4oeDAsIHkwLCB4MSwgeTEpO1xuICAgICAgICBnLmxpbmVTdHlsZShNYXRoLm1heCgxLCA4ICogZW52KSwgMHhmZmZmZmYsIDAuOTYgKiBNYXRoLm1pbigxLCBlbnYgKiAxLjI1KSk7XG4gICAgICAgIGcubGluZUJldHdlZW4oeDAsIHkwLCB4MSwgeTEpO1xuICAgICAgfVxuXG4gICAgICBmb3IgKGxldCBpID0gNDsgaSA8IHN0ZXBzIC0gMTsgaSsrKSB7XG4gICAgICAgIGNvbnN0IHQwID0gaSAvIHN0ZXBzO1xuICAgICAgICBjb25zdCB0MSA9IChpICsgMSkgLyBzdGVwcztcbiAgICAgICAgY29uc3QgYTAgPSBQaGFzZXIuTWF0aC5MaW5lYXIoc3RhcnRBIC0gMC4wOCwgZW5kQSArIDAuMDYsIHQwKTtcbiAgICAgICAgY29uc3QgYTEgPSBQaGFzZXIuTWF0aC5MaW5lYXIoc3RhcnRBIC0gMC4wOCwgZW5kQSArIDAuMDYsIHQxKTtcbiAgICAgICAgY29uc3QgdE1pZCA9ICh0MCArIHQxKSAqIDAuNTtcbiAgICAgICAgY29uc3QgZW52ID0gTWF0aC5zaW4odE1pZCAqIE1hdGguUEkpO1xuICAgICAgICBjb25zdCB4MCA9IGN4ICsgTWF0aC5jb3MoYTApICogcklubmVyO1xuICAgICAgICBjb25zdCB5MCA9IGN5ICsgTWF0aC5zaW4oYTApICogcklubmVyO1xuICAgICAgICBjb25zdCB4MSA9IGN4ICsgTWF0aC5jb3MoYTEpICogcklubmVyO1xuICAgICAgICBjb25zdCB5MSA9IGN5ICsgTWF0aC5zaW4oYTEpICogcklubmVyO1xuXG4gICAgICAgIGcubGluZVN0eWxlKE1hdGgubWF4KDEsIDUuNSAqIGVudiksIDB4ZmZmZmZmLCAwLjY1ICogZW52KTtcbiAgICAgICAgZy5saW5lQmV0d2Vlbih4MCwgeTAsIHgxLCB5MSk7XG4gICAgICB9XG5cbiAgICAgIGNvbnN0IHRpcFggPSBjeCArIE1hdGguY29zKGVuZEEpICogck91dGVyO1xuICAgICAgY29uc3QgdGlwWSA9IGN5ICsgTWF0aC5zaW4oZW5kQSkgKiByT3V0ZXI7XG4gICAgICBnLmZpbGxTdHlsZSgweGZmZmZmZiwgMC45NSk7XG4gICAgICBnLmZpbGxDaXJjbGUodGlwWCArIDYsIHRpcFkgLSA4LCA1KTtcbiAgICAgIGcuZmlsbFN0eWxlKDB4ZmZmZmZmLCAwLjcyKTtcbiAgICAgIGcuZmlsbENpcmNsZSh0aXBYIC0gMTQsIHRpcFkgLSAxNCwgMy4yKTtcbiAgICAgIGcuZmlsbENpcmNsZSh0aXBYICsgMTgsIHRpcFkgKyA2LCAyLjgpO1xuXG4gICAgICBnLmdlbmVyYXRlVGV4dHVyZSgnc3dpbmdfYXJjX3VwcGVyX3RleCcsIDI1NiwgMjU2KTtcbiAgICAgIGcuZGVzdHJveSgpO1xuICAgIH1cbiAgfVxufVxuIiwgImltcG9ydCBQaGFzZXIgZnJvbSAncGhhc2VyJztcbmltcG9ydCB7XG4gIGVuc3VyZUZvcnR1bmVDYWxsaWdyYXBoeVRleHR1cmUsXG4gIGdldEZvcnR1bmVGb3JXaW5zLFxufSBmcm9tICcuLi9jYWxsaWdyYXBoeVJlbmRlcmVyJztcbmltcG9ydCB7IEdhbWVBdWRpbyB9IGZyb20gJy4uL2dhbWVBdWRpbyc7XG5pbXBvcnQgeyBNdWx0aUlucHV0TWFuYWdlciB9IGZyb20gJy4uL2lucHV0TWFuYWdlcic7XG5pbXBvcnQgeyBkcmF3QWxsU2NyaWJibGVzLCBkcmF3U2NyaWJibGUgfSBmcm9tICcuLi9pbmtSZW5kZXJlcic7XG5pbXBvcnQge1xuICBESUZGSUNVTFRZX0NPTkZJR1MsXG4gIERJRkZJQ1VMVFlfT1JERVIsXG4gIERpZmZpY3VsdHksXG4gIEdhbWVTY3JlZW4sXG4gIEdhbWVTdGF0ZVNuYXBzaG90LFxuICBIaXRRdWFsaXR5LFxuICBTQ1JJQkJMRV9DQVRBTE9HLFxuICBTY3JpYmJsZUluZm8sXG4gIFNjcmliYmxlVHlwZSxcbiAgU2lkZSxcbiAgU3dpbmdUeXBlLFxufSBmcm9tICcuLi90eXBlcyc7XG5cbmNvbnN0IFdPUkxEX1cgPSAyMjQwO1xuY29uc3QgV09STERfSCA9IDcyMDtcbmNvbnN0IEdST1VORF9ZID0gNjE2O1xuY29uc3QgQ0VOVEVSX1ggPSAxMTIwO1xuXG5jb25zdCBQTEFZRVJfTUlOX1ggPSAxODA7XG5jb25zdCBQTEFZRVJfTUFYX1ggPSAxMDIwO1xuY29uc3QgQ1BVX01JTl9YID0gMTIyMDtcbmNvbnN0IENQVV9NQVhfWCA9IDIwNjA7XG5jb25zdCBQTEFZRVJfSE9NRV9YID0gNjQwO1xuY29uc3QgQ1BVX0hPTUVfWCA9IDE2MDA7XG5jb25zdCBQTEFZRVJfUkVTVUxUX1ggPSBDRU5URVJfWCAtIDE4NTtcbmNvbnN0IENQVV9SRVNVTFRfWCA9IENFTlRFUl9YICsgMTg1O1xuXG5jb25zdCBQQVJBTExBWF9GQVIgPSAwLjE4O1xuY29uc3QgUEFSQUxMQVhfTUlEID0gMC41MjtcbmNvbnN0IFBBUkFMTEFYX0ZHID0gMS4zMjtcblxuY29uc3QgTUFYX1JPVU5EUyA9IDU7XG5jb25zdCBIQU5FX0dSQVZJVFkgPSA1NDA7XG5jb25zdCBIQU5FX0FJUl9EUkFHX1ggPSAwLjIyO1xuXG5jb25zdCBNQVhfQ0hBUkdFX1RJTUUgPSAwLjcyO1xuY29uc3QgUVVJQ0tfVEFQX1RIUkVTSE9MRCA9IDAuMTQ7XG5cbmNvbnN0IFRSQUlMX1BPT0xfU0laRSA9IDIyO1xuY29uc3QgR0hPU1RfUE9PTF9TSVpFID0gNDtcbmNvbnN0IFdJTkRfUE9PTF9TSVpFID0gMTY7XG5jb25zdCBCVVJTVF9QT09MX1NJWkUgPSA4NDtcbmNvbnN0IENPTkZFVFRJX1BPT0xfU0laRSA9IDMyO1xuY29uc3QgQ0FMTE9VVF9QT09MX1NJWkUgPSA2O1xuXG5jb25zdCBDT05GRVRUSV9DT0xPUlMgPSBbMHhmZjRiM2UsIDB4ZmZkMjRkLCAweGZmZjdlNiwgMHhmZjk0YjgsIDB4NTZkODk2LCAweDcwZDZmZl07XG5cbmNvbnN0IEZPTlRfRElTUExBWSA9XG4gICdcIkhpcmFnaW5vIE1pbmNobyBQcm9OXCIsIFwiWXUgTWluY2hvXCIsIFwiSGlyYWdpbm8gS2FrdSBHb3RoaWMgUHJvTlwiLCBcIll1IEdvdGhpY1wiLCBcIklQQVBHb3RoaWNcIiwgXCJXZW5RdWFuWWkgWmVuIEhlaVwiLCBzZXJpZic7XG5jb25zdCBGT05UX1VJID1cbiAgJ1wiSGlyYWdpbm8gS2FrdSBHb3RoaWMgUHJvTlwiLCBcIll1IEdvdGhpY1wiLCBcIklQQVBHb3RoaWNcIiwgXCJXZW5RdWFuWWkgWmVuIEhlaVwiLCBzYW5zLXNlcmlmJztcblxuaW50ZXJmYWNlIFBldGFsIHtcbiAgc3ByaXRlOiBQaGFzZXIuR2FtZU9iamVjdHMuSW1hZ2U7XG4gIHZ4OiBudW1iZXI7XG4gIHZ5OiBudW1iZXI7XG4gIHJvdFNwZWVkOiBudW1iZXI7XG4gIHN3YXlQaGFzZTogbnVtYmVyO1xufVxuXG5pbnRlcmZhY2UgQ29uZmV0dGlQaWVjZSB7XG4gIHNwcml0ZTogUGhhc2VyLkdhbWVPYmplY3RzLkltYWdlO1xuICB2eDogbnVtYmVyO1xuICB2eTogbnVtYmVyO1xuICByb3RTcGVlZDogbnVtYmVyO1xuICBzd2F5UGhhc2U6IG51bWJlcjtcbiAgZmx1dHRlclNwZWVkOiBudW1iZXI7XG4gIGJhc2VTY2FsZTogbnVtYmVyO1xufVxuXG5pbnRlcmZhY2UgRmxvYXRpbmdDYWxsb3V0IHtcbiAgdGV4dDogUGhhc2VyLkdhbWVPYmplY3RzLlRleHQ7XG4gIGFjdGl2ZTogYm9vbGVhbjtcbiAgdnk6IG51bWJlcjtcbiAgbGlmZTogbnVtYmVyO1xuICBtYXhMaWZlOiBudW1iZXI7XG59XG5cbmludGVyZmFjZSBCdXJzdFBhcnRpY2xlIHtcbiAgc3ByaXRlOiBQaGFzZXIuR2FtZU9iamVjdHMuSW1hZ2U7XG4gIGFjdGl2ZTogYm9vbGVhbjtcbiAgdng6IG51bWJlcjtcbiAgdnk6IG51bWJlcjtcbiAgZ3Jhdml0eTogbnVtYmVyO1xuICBsaWZlOiBudW1iZXI7XG4gIG1heExpZmU6IG51bWJlcjtcbiAgc3RhcnRTY2FsZTogbnVtYmVyO1xuICByb3RTcGVlZDogbnVtYmVyO1xufVxuXG5pbnRlcmZhY2UgV2luZFN0cmVhayB7XG4gIHNwcml0ZTogUGhhc2VyLkdhbWVPYmplY3RzLkltYWdlO1xuICBhY3RpdmU6IGJvb2xlYW47XG4gIHZ4OiBudW1iZXI7XG4gIHZ5OiBudW1iZXI7XG4gIGxpZmU6IG51bWJlcjtcbiAgbWF4TGlmZTogbnVtYmVyO1xuICBzdGFydFNjYWxlWDogbnVtYmVyO1xuICBzdGFydFNjYWxlWTogbnVtYmVyO1xufVxuXG5pbnRlcmZhY2UgRmFjZUFuY2hvciB7XG4gIHg6IG51bWJlcjsgLy8gc291cmNlLWZyYW1lIHBpeGVsIFggKDAuLjUxMikgb2YgZmFjZSBjZW50ZXJcbiAgeTogbnVtYmVyOyAvLyBzb3VyY2UtZnJhbWUgcGl4ZWwgWSAoMC4uNTEyKSBvZiBmYWNlIGNlbnRlclxuICByeDogbnVtYmVyOyAvLyBob3Jpem9udGFsIGZhY2UgcmFkaXVzIGluIHNvdXJjZSBwaXhlbHMgKGZvcmVzaG9ydGVuZWQgZm9yIDMvNCB2aWV3KVxuICByeTogbnVtYmVyOyAvLyB2ZXJ0aWNhbCBmYWNlIHJhZGl1cyBpbiBzb3VyY2UgcGl4ZWxzXG59XG5cbmNvbnN0IENIQVJfRlJBTUVfU0laRSA9IDUxMjtcbmNvbnN0IENIQVJfSU5LX0JBU0VfUkFESVVTID0gMjg7XG5cbi8vIE1lYXN1cmVkIHBlci1mcmFtZSBmYWNlIGNlbnRlcnMgJiByYWRpaSBvbiBwbGF5ZXJfYWthbmVfc2hlZXRfNHgxLnBuZyAoZnJhbWVzIDAuLjMpXG5jb25zdCBBS0FORV9GQUNFX0FOQ0hPUlM6IHJlYWRvbmx5IEZhY2VBbmNob3JbXSA9IFtcbiAgeyB4OiAyNjYsIHk6IDI1Mywgcng6IDIwLCByeTogMzAgfSwgLy8gMDogaWRsZVxuICB7IHg6IDI4NiwgeTogMjU4LCByeDogMjAsIHJ5OiAzMCB9LCAvLyAxOiBydW5cbiAgeyB4OiAyNTMsIHk6IDI1NSwgcng6IDI0LCByeTogMzEgfSwgLy8gMjogc3dpbmdcbiAgeyB4OiAyNTcsIHk6IDI1MCwgcng6IDI0LCByeTogMzEgfSwgLy8gMzogZmxpbmNoXG5dO1xuXG4vLyBNZWFzdXJlZCBwZXItZnJhbWUgZmFjZSBjZW50ZXJzICYgcmFkaWkgb24gY3B1X3N1bWlyZV9zaGVldF80eDEucG5nIChmcmFtZXMgMC4uMylcbmNvbnN0IFNVTUlSRV9GQUNFX0FOQ0hPUlM6IHJlYWRvbmx5IEZhY2VBbmNob3JbXSA9IFtcbiAgeyB4OiAyNTYsIHk6IDI0NCwgcng6IDIyLCByeTogMjkgfSwgLy8gMDogaWRsZVxuICB7IHg6IDIzMiwgeTogMjQ4LCByeDogMjIsIHJ5OiAyOSB9LCAvLyAxOiBydW5cbiAgeyB4OiAyNjcsIHk6IDI0MCwgcng6IDI0LCByeTogMzAgfSwgLy8gMjogc3dpbmdcbiAgeyB4OiAyNjgsIHk6IDIzOCwgcng6IDI0LCByeTogMzAgfSwgLy8gMzogZmxpbmNoXG5dO1xuXG4vLyBNZWFzdXJlZCBwZXItZnJhbWUgZmFjZSBjZW50ZXJzICYgcmFkaWkgb24gcGxheWVyX2FrYW5lX3Njb29wXzJ4MS5wbmcgKGZyYW1lcyAwOiBwcmVwLCAxOiBmb2xsb3cpXG5jb25zdCBBS0FORV9TQ09PUF9GQUNFX0FOQ0hPUlM6IHJlYWRvbmx5IEZhY2VBbmNob3JbXSA9IFtcbiAgeyB4OiAzMDUsIHk6IDI2Mywgcng6IDE5LCByeTogMzAgfSwgLy8gMDogc2Nvb3AgcHJlcCAobG93IGNyb3VjaClcbiAgeyB4OiAyOTksIHk6IDIzNSwgcng6IDE5LCByeTogMzAgfSwgLy8gMTogc2Nvb3AgZm9sbG93LXRocm91Z2ggKHVwd2FyZCBsaWZ0KVxuXTtcblxuLy8gTWVhc3VyZWQgcGVyLWZyYW1lIGZhY2UgY2VudGVycyAmIHJhZGlpIG9uIGNwdV9zdW1pcmVfc2Nvb3BfMngxLnBuZyAoZnJhbWVzIDA6IHByZXAsIDE6IGZvbGxvdylcbmNvbnN0IFNVTUlSRV9TQ09PUF9GQUNFX0FOQ0hPUlM6IHJlYWRvbmx5IEZhY2VBbmNob3JbXSA9IFtcbiAgeyB4OiAyMjAsIHk6IDI1OSwgcng6IDE4LCByeTogMjkgfSwgLy8gMDogc2Nvb3AgcHJlcCAobG93IGNyb3VjaClcbiAgeyB4OiAyMzEsIHk6IDIyNiwgcng6IDIwLCByeTogMzAgfSwgLy8gMTogc2Nvb3AgZm9sbG93LXRocm91Z2ggKHVwd2FyZCBsaWZ0KVxuXTtcblxuLy8gTWVhc3VyZWQgcGVyLWZyYW1lIGZhY2UgY2VudGVycyAmIHJhZGlpIG9uIHBsYXllcl9ha2FuZV9yZXN1bHRfMngxLnBuZyAoZnJhbWVzIDA6IHZpY3RvcnksIDE6IGRlZmVhdClcbmNvbnN0IEFLQU5FX1JFU1VMVF9GQUNFX0FOQ0hPUlM6IHJlYWRvbmx5IEZhY2VBbmNob3JbXSA9IFtcbiAgeyB4OiAyNjEsIHk6IDIzNSwgcng6IDIyLCByeTogMjggfSwgLy8gMDogdmljdG9yeSBqdW1wXG4gIHsgeDogMjY5LCB5OiAyNDQsIHJ4OiAyMSwgcnk6IDI4IH0sIC8vIDE6IGRlZmVhdCBzbHVtcFxuXTtcblxuLy8gTWVhc3VyZWQgcGVyLWZyYW1lIGZhY2UgY2VudGVycyAmIHJhZGlpIG9uIGNwdV9zdW1pcmVfcmVzdWx0XzJ4MS5wbmcgKGZyYW1lcyAwOiB2aWN0b3J5LCAxOiBkZWZlYXQpXG5jb25zdCBTVU1JUkVfUkVTVUxUX0ZBQ0VfQU5DSE9SUzogcmVhZG9ubHkgRmFjZUFuY2hvcltdID0gW1xuICB7IHg6IDI3MCwgeTogMjMyLCByeDogMjIsIHJ5OiAyOCB9LCAvLyAwOiB2aWN0b3J5IGp1bXBcbiAgeyB4OiAyNTUsIHk6IDI0NCwgcng6IDIxLCByeTogMjggfSwgLy8gMTogZGVmZWF0IHNsdW1wXG5dO1xuXG5leHBvcnQgY2xhc3MgSGFuZXRzdWtpU2NlbmUgZXh0ZW5kcyBQaGFzZXIuU2NlbmUge1xuICBwcml2YXRlIGF1ZGlvITogR2FtZUF1ZGlvO1xuICBwcml2YXRlIGlucHV0TWdyITogTXVsdGlJbnB1dE1hbmFnZXI7XG5cbiAgLy8gU2luZ2xlLWNhbWVyYSBHUFUgYXJjaGl0ZWN0dXJlOiB3b3JsZFJvb3QgaXMgc2NhbGVkL3Bvc2l0aW9uZWQgaW5zaWRlIGNhbWVyYXMubWFpbixcbiAgLy8gdWlSb290IHJlbmRlcnMgMToxIG9uIHRoZSBzYW1lIGNhbWVyYSB3aXRoIHplcm8gZHVhbC1jYW1lcmEgb3ZlcmhlYWQuXG4gIHByaXZhdGUgd29ybGRSb290ITogUGhhc2VyLkdhbWVPYmplY3RzLkNvbnRhaW5lcjtcbiAgcHJpdmF0ZSB1aVJvb3QhOiBQaGFzZXIuR2FtZU9iamVjdHMuQ29udGFpbmVyO1xuICBwcml2YXRlIHdvcmxkWm9vbSA9IDE7XG4gIHByaXZhdGUgd29ybGRPZmZzZXRYID0gMDtcbiAgcHJpdmF0ZSB3b3JsZE9mZnNldFkgPSAwO1xuXG4gIC8vIER5bmFtaWMgY2FtZXJhIHBhbiAmIHBhcmFsbGF4IGxheWVycyAoemVybyBleHRyYSBjYW1lcmFzIFx1MjAxNCBwdXJlIENvbnRhaW5lciBYIHRyYW5zZm9ybXMpXG4gIHByaXZhdGUgY2FtWCA9IENFTlRFUl9YO1xuICBwcml2YXRlIGNhbU1pblggPSBDRU5URVJfWDtcbiAgcHJpdmF0ZSBjYW1NYXhYID0gQ0VOVEVSX1g7XG4gIHByaXZhdGUgZmFyTGF5ZXIhOiBQaGFzZXIuR2FtZU9iamVjdHMuQ29udGFpbmVyO1xuICBwcml2YXRlIGZhclNreUltYWdlITogUGhhc2VyLkdhbWVPYmplY3RzLkltYWdlO1xuICBwcml2YXRlIG1pZExheWVyITogUGhhc2VyLkdhbWVPYmplY3RzLkNvbnRhaW5lcjtcbiAgcHJpdmF0ZSBtaWRTaHJpbmVJbWFnZXM6IFBoYXNlci5HYW1lT2JqZWN0cy5JbWFnZVtdID0gW107XG4gIHByaXZhdGUgZ3JvdW5kSW1hZ2VzOiBQaGFzZXIuR2FtZU9iamVjdHMuSW1hZ2VbXSA9IFtdO1xuICBwcml2YXRlIGZnTGF5ZXIhOiBQaGFzZXIuR2FtZU9iamVjdHMuQ29udGFpbmVyO1xuICBwcml2YXRlIGZnU2lsaG91ZXR0ZUltYWdlczogUGhhc2VyLkdhbWVPYmplY3RzLkltYWdlW10gPSBbXTtcblxuICAvLyBXb3JsZCBlbnRpdGllcyAocHVyZSBHUFUgc3ByaXRlcyBcdTIwMTQgemVybyBwZXItZnJhbWUgR3JhcGhpY3MgdGVzc2VsbGF0aW9uKVxuICBwcml2YXRlIGNvdXJ0TWFya2luZ3MhOiBQaGFzZXIuR2FtZU9iamVjdHMuR3JhcGhpY3M7XG4gIHByaXZhdGUgcGxheWVyU3ByaXRlITogUGhhc2VyLkdhbWVPYmplY3RzLlNwcml0ZTtcbiAgcHJpdmF0ZSBjcHVTcHJpdGUhOiBQaGFzZXIuR2FtZU9iamVjdHMuU3ByaXRlO1xuICBwcml2YXRlIHBsYXllckZhY2VJbmtHZnghOiBQaGFzZXIuR2FtZU9iamVjdHMuR3JhcGhpY3M7XG4gIHByaXZhdGUgY3B1RmFjZUlua0dmeCE6IFBoYXNlci5HYW1lT2JqZWN0cy5HcmFwaGljcztcbiAgcHJpdmF0ZSBwbGF5ZXJTaGFkb3chOiBQaGFzZXIuR2FtZU9iamVjdHMuSW1hZ2U7XG4gIHByaXZhdGUgY3B1U2hhZG93ITogUGhhc2VyLkdhbWVPYmplY3RzLkltYWdlO1xuICBwcml2YXRlIGhhbmVTcHJpdGUhOiBQaGFzZXIuR2FtZU9iamVjdHMuSW1hZ2U7XG4gIHByaXZhdGUgaGFuZVNoYWRvdyE6IFBoYXNlci5HYW1lT2JqZWN0cy5JbWFnZTtcbiAgcHJpdmF0ZSB0aW1pbmdSaW5nU3ByaXRlITogUGhhc2VyLkdhbWVPYmplY3RzLkltYWdlO1xuICBwcml2YXRlIGltcGFjdFJpbmdTcHJpdGUhOiBQaGFzZXIuR2FtZU9iamVjdHMuSW1hZ2U7XG4gIHByaXZhdGUgaW1wYWN0UmluZzJTcHJpdGUhOiBQaGFzZXIuR2FtZU9iamVjdHMuSW1hZ2U7XG4gIHByaXZhdGUgaW1wYWN0Rmxhc2hTcHJpdGUhOiBQaGFzZXIuR2FtZU9iamVjdHMuSW1hZ2U7XG4gIHByaXZhdGUgaW5rU3BsYXNoU3ByaXRlITogUGhhc2VyLkdhbWVPYmplY3RzLkltYWdlO1xuICBwcml2YXRlIGltcGFjdFJpbmdUaW1lciA9IDA7XG4gIHByaXZhdGUgaW1wYWN0UmluZ01heFRpbWVyID0gMC4yODtcbiAgcHJpdmF0ZSBpbXBhY3RSaW5nTWF4U2NhbGUgPSAyLjQ7XG4gIHByaXZhdGUgaW1wYWN0UmluZzJUaW1lciA9IDA7XG4gIHByaXZhdGUgaW1wYWN0UmluZzJNYXhUaW1lciA9IDAuMzY7XG4gIHByaXZhdGUgaW1wYWN0UmluZzJNYXhTY2FsZSA9IDMuMTtcbiAgcHJpdmF0ZSBpbXBhY3RGbGFzaFRpbWVyID0gMDtcbiAgcHJpdmF0ZSBpbmtTcGxhc2hUaW1lciA9IDA7XG4gIHByaXZhdGUgcGxheWVyU3dpbmdBcmNTcHJpdGUhOiBQaGFzZXIuR2FtZU9iamVjdHMuSW1hZ2U7XG4gIHByaXZhdGUgY3B1U3dpbmdBcmNTcHJpdGUhOiBQaGFzZXIuR2FtZU9iamVjdHMuSW1hZ2U7XG4gIHByaXZhdGUgcGxheWVyQXJjVGltZXIgPSAwO1xuICBwcml2YXRlIHBsYXllckFyY01heFRpbWVyID0gMC4yMjtcbiAgcHJpdmF0ZSBwbGF5ZXJBcmNUeXBlOiBTd2luZ1R5cGUgPSAnbm9ybWFsJztcbiAgcHJpdmF0ZSBwbGF5ZXJBcmNCYXNlU2NhbGUgPSAxO1xuICBwcml2YXRlIHBsYXllckFyY1N0YXJ0WCA9IDA7XG4gIHByaXZhdGUgcGxheWVyQXJjU3RhcnRZID0gMDtcbiAgcHJpdmF0ZSBjcHVBcmNUaW1lciA9IDA7XG4gIHByaXZhdGUgY3B1QXJjTWF4VGltZXIgPSAwLjE4O1xuICBwcml2YXRlIGNwdUFyY1R5cGU6IFN3aW5nVHlwZSA9ICdub3JtYWwnO1xuICBwcml2YXRlIGNwdUFyY0Jhc2VTY2FsZSA9IDE7XG4gIHByaXZhdGUgY3B1QXJjU3RhcnRYID0gMDtcbiAgcHJpdmF0ZSBjcHVBcmNTdGFydFkgPSAwO1xuXG4gIC8vIEFtYmllbnQgbGFudGVybiBnbG93cyAmIHBvc3QtbWF0Y2ggY2hhcmFjdGVyIGNlbGVicmF0aW9uIFZGWFxuICBwcml2YXRlIGxhbnRlcm5HbG93czogeyBzcHJpdGU6IFBoYXNlci5HYW1lT2JqZWN0cy5JbWFnZTsgYmFzZUFscGhhOiBudW1iZXI7IHBoYXNlOiBudW1iZXIgfVtdID0gW107XG4gIHByaXZhdGUgd2lubmVyQXVyYVNwcml0ZSE6IFBoYXNlci5HYW1lT2JqZWN0cy5JbWFnZTtcbiAgcHJpdmF0ZSBsb3Nlckdsb29tU3ByaXRlITogUGhhc2VyLkdhbWVPYmplY3RzLkltYWdlO1xuICBwcml2YXRlIGxvc2VyU3dlYXRTcHJpdGUhOiBQaGFzZXIuR2FtZU9iamVjdHMuSW1hZ2U7XG4gIHByaXZhdGUgY29uZmV0dGlDb250YWluZXIhOiBQaGFzZXIuR2FtZU9iamVjdHMuQ29udGFpbmVyO1xuICBwcml2YXRlIGNvbmZldHRpUG9vbDogQ29uZmV0dGlQaWVjZVtdID0gW107XG5cbiAgLy8gQ2hhcmdlIGdhdWdlIChHUFUgcmVjdGFuZ2xlcyArIGxhYmVsIGF0IHBsYXllcidzIGZlZXQpXG4gIHByaXZhdGUgY2hhcmdlQ29udGFpbmVyITogUGhhc2VyLkdhbWVPYmplY3RzLkNvbnRhaW5lcjtcbiAgcHJpdmF0ZSBjaGFyZ2VCYXJCZyE6IFBoYXNlci5HYW1lT2JqZWN0cy5SZWN0YW5nbGU7XG4gIHByaXZhdGUgY2hhcmdlQmFyRmlsbCE6IFBoYXNlci5HYW1lT2JqZWN0cy5SZWN0YW5nbGU7XG4gIHByaXZhdGUgY2hhcmdlQmFyRnJhbWUhOiBQaGFzZXIuR2FtZU9iamVjdHMuUmVjdGFuZ2xlO1xuICBwcml2YXRlIGNoYXJnZU1heExhYmVsITogUGhhc2VyLkdhbWVPYmplY3RzLlRleHQ7XG5cbiAgLy8gUG9vbGVkIEdQVSBzcHJpdGVzICh6ZXJvIHJ1bnRpbWUgYWxsb2NhdGlvbiAvIEdDIHNwaWtlcylcbiAgcHJpdmF0ZSBoYW5lVHJhaWxTcHJpdGVzOiBQaGFzZXIuR2FtZU9iamVjdHMuSW1hZ2VbXSA9IFtdO1xuICBwcml2YXRlIGhhbmVHaG9zdFNwcml0ZXM6IFBoYXNlci5HYW1lT2JqZWN0cy5JbWFnZVtdID0gW107XG4gIHByaXZhdGUgaGFuZVRyYWlsUG9pbnRzOiB7IHg6IG51bWJlcjsgeTogbnVtYmVyOyByb3Q6IG51bWJlciB9W10gPSBbXTtcbiAgcHJpdmF0ZSB3aW5kUG9vbDogV2luZFN0cmVha1tdID0gW107XG4gIHByaXZhdGUgaGFuZVdpbmRFbWl0VGltZXIgPSAwO1xuICBwcml2YXRlIHBldGFsczogUGV0YWxbXSA9IFtdO1xuICBwcml2YXRlIGZnUGV0YWxzOiBQZXRhbFtdID0gW107XG4gIHByaXZhdGUgY2FsbG91dFBvb2w6IEZsb2F0aW5nQ2FsbG91dFtdID0gW107XG4gIHByaXZhdGUgYnVyc3RQb29sOiBCdXJzdFBhcnRpY2xlW10gPSBbXTtcblxuICAvLyBPZmYtc2NyZWVuIGluZGljYXRvcnMgKENQVSAmIGhpZ2gtbG9iIHNodXR0bGVjb2NrKVxuICBwcml2YXRlIGNwdU9mZnNjcmVlbkNvbnRhaW5lciE6IFBoYXNlci5HYW1lT2JqZWN0cy5Db250YWluZXI7XG4gIHByaXZhdGUgY3B1T2Zmc2NyZWVuQmchOiBQaGFzZXIuR2FtZU9iamVjdHMuR3JhcGhpY3M7XG4gIHByaXZhdGUgY3B1T2Zmc2NyZWVuUG9ydHJhaXQhOiBQaGFzZXIuR2FtZU9iamVjdHMuSW1hZ2U7XG4gIHByaXZhdGUgY3B1T2Zmc2NyZWVuQXJyb3chOiBQaGFzZXIuR2FtZU9iamVjdHMuVGV4dDtcbiAgcHJpdmF0ZSBjcHVPZmZzY3JlZW5MYWJlbCE6IFBoYXNlci5HYW1lT2JqZWN0cy5UZXh0O1xuICBwcml2YXRlIGhhbmVPZmZzY3JlZW5Db250YWluZXIhOiBQaGFzZXIuR2FtZU9iamVjdHMuQ29udGFpbmVyO1xuICBwcml2YXRlIGhhbmVPZmZzY3JlZW5CZyE6IFBoYXNlci5HYW1lT2JqZWN0cy5HcmFwaGljcztcbiAgcHJpdmF0ZSBoYW5lT2Zmc2NyZWVuSWNvbiE6IFBoYXNlci5HYW1lT2JqZWN0cy5JbWFnZTtcblxuICAvLyBNYXRjaCBzdGF0ZVxuICBwcml2YXRlIHNjcmVlbjogR2FtZVNjcmVlbiA9ICd0aXRsZSc7XG4gIHByaXZhdGUgZGlmZmljdWx0eTogRGlmZmljdWx0eSA9ICdub3JtYWwnO1xuICBwcml2YXRlIHBhdXNlZCA9IGZhbHNlO1xuICBwcml2YXRlIHJvdW5kID0gMTtcbiAgcHJpdmF0ZSBwbGF5ZXJTY29yZSA9IDA7XG4gIHByaXZhdGUgY3B1U2NvcmUgPSAwO1xuICBwcml2YXRlIHJhbGx5ID0gMDtcbiAgcHJpdmF0ZSBuZXh0U2VydmVyOiBTaWRlID0gJ3BsYXllcic7XG4gIHByaXZhdGUgcGxheWVyU2NyaWJibGVzOiBTY3JpYmJsZVR5cGVbXSA9IFtdO1xuICBwcml2YXRlIGNwdVNjcmliYmxlczogU2NyaWJibGVUeXBlW10gPSBbXTtcblxuICAvLyBDaGFyYWN0ZXIga2luZW1hdGljc1xuICBwcml2YXRlIHBsYXllclggPSBQTEFZRVJfSE9NRV9YO1xuICBwcml2YXRlIHBsYXllclZ4ID0gMDtcbiAgcHJpdmF0ZSBwbGF5ZXJQcmV2VnggPSAwO1xuICBwcml2YXRlIHBsYXllckR1c3RUaW1lciA9IDA7XG4gIHByaXZhdGUgcGxheWVyU3dpbmdUaW1lciA9IDA7XG4gIHByaXZhdGUgcGxheWVyU3dpbmdEdXJhdGlvbiA9IDAuMjY7XG4gIHByaXZhdGUgcGxheWVyU3dpbmdBY3RpdmUgPSAwO1xuICBwcml2YXRlIHBsYXllclN3aW5nQ29vbGRvd24gPSAwO1xuICBwcml2YXRlIHBsYXllclN3aW5nSGl0VXNlZCA9IGZhbHNlO1xuICBwcml2YXRlIHBsYXllclN3aW5nVHlwZTogU3dpbmdUeXBlID0gJ25vcm1hbCc7XG4gIHByaXZhdGUgcGxheWVyU3dpbmdQb3dlciA9IDA7IC8vIDAuLjEgY2hhcmdlIHBvd2VyIG9mIGN1cnJlbnQgc3dpbmdcbiAgcHJpdmF0ZSBwbGF5ZXJGbGluY2hUaW1lciA9IDA7XG5cbiAgLy8gQ2hhcmdlIHN0YXRlXG4gIHByaXZhdGUgaXNDaGFyZ2luZyA9IGZhbHNlO1xuICBwcml2YXRlIGNoYXJnZVR5cGU6IFN3aW5nVHlwZSA9ICdub3JtYWwnO1xuICBwcml2YXRlIGNoYXJnZVRpbWUgPSAwO1xuICBwcml2YXRlIGNoYXJnZU1heE5vdGlmaWVkID0gZmFsc2U7XG4gIHByaXZhdGUgY2hhcmdlU3BhcmtUaW1lciA9IDA7XG5cbiAgcHJpdmF0ZSBjcHVYID0gQ1BVX0hPTUVfWDtcbiAgcHJpdmF0ZSBjcHVWeCA9IDA7XG4gIHByaXZhdGUgY3B1UHJldlZ4ID0gMDtcbiAgcHJpdmF0ZSBjcHVEdXN0VGltZXIgPSAwO1xuICBwcml2YXRlIGNwdVN3aW5nVGltZXIgPSAwO1xuICBwcml2YXRlIGNwdVN3aW5nRHVyYXRpb24gPSAwLjI2O1xuICBwcml2YXRlIGNwdVN3aW5nVHlwZTogU3dpbmdUeXBlID0gJ25vcm1hbCc7XG4gIHByaXZhdGUgY3B1U3dpbmdBY3RpdmUgPSAwO1xuICBwcml2YXRlIGNwdVN3aW5nQ29vbGRvd24gPSAwO1xuICBwcml2YXRlIGNwdVN3aW5nSGl0VXNlZCA9IGZhbHNlO1xuICBwcml2YXRlIGNwdUZsaW5jaFRpbWVyID0gMDtcbiAgcHJpdmF0ZSBjcHVUYXJnZXRYID0gQ1BVX0hPTUVfWDtcbiAgcHJpdmF0ZSBjcHVSZWFjdGlvbkRlbGF5ID0gMDtcbiAgcHJpdmF0ZSBjcHVNaXNzQmlhcyA9IDA7XG5cbiAgLy8gUG9zdC1tYXRjaCBjZWxlYnJhdGlvbiAmIHJlc3VsdCBzdGFtcCBhbmltYXRpb24gc3RhdGVcbiAgcHJpdmF0ZSBjZWxlYnJhdGlvblRpbWVyID0gMDtcbiAgcHJpdmF0ZSBjZWxlYnJhdGlvbkp1bXBDb3VudCA9IDA7XG4gIHByaXZhdGUgY2VsZWJyYXRpb25TcGFya1RpbWVyID0gMDtcbiAgcHJpdmF0ZSByZXN1bHRSZXZlYWxUaW1lciA9IDA7XG4gIHByaXZhdGUgcmVzdWx0U3RhbXBQbGF5ZWQgPSBmYWxzZTtcbiAgcHJpdmF0ZSByZXN1bHRGb3J0dW5lU3ByaXRlPzogUGhhc2VyLkdhbWVPYmplY3RzLkltYWdlO1xuICBwcml2YXRlIHJlc3VsdEZvcnR1bmVBdXJhPzogUGhhc2VyLkdhbWVPYmplY3RzLkltYWdlO1xuICBwcml2YXRlIHJlc3VsdEZvcnR1bmVCYXNlU2NhbGUgPSAxO1xuICBwcml2YXRlIHJlc3VsdEZvcnR1bmVYID0gMDtcbiAgcHJpdmF0ZSByZXN1bHRGb3J0dW5lWSA9IDA7XG5cbiAgLy8gU2h1dHRsZWNvY2sga2luZW1hdGljc1xuICBwcml2YXRlIGhhbmVYID0gUExBWUVSX0hPTUVfWCArIDU4O1xuICBwcml2YXRlIGhhbmVZID0gNDIwO1xuICBwcml2YXRlIGhhbmVWeCA9IDA7XG4gIHByaXZhdGUgaGFuZVZ5ID0gMDtcbiAgcHJpdmF0ZSBoYW5lR3Jhdml0eU11bHQgPSAxO1xuICBwcml2YXRlIGhhbmVEcmFnTXVsdCA9IDE7XG4gIHByaXZhdGUgaGFuZUFjdGl2ZSA9IGZhbHNlO1xuICBwcml2YXRlIGhhbmVMYXN0SGl0dGVyOiBTaWRlID0gJ3BsYXllcic7XG4gIHByaXZhdGUgaGFuZUlzU21hc2ggPSBmYWxzZTtcbiAgcHJpdmF0ZSBoYW5lSXNQb3dlciA9IGZhbHNlO1xuICBwcml2YXRlIGhhbmVJc0xvYiA9IGZhbHNlO1xuXG4gIC8vIFJvdW5kIHBoYXNlICYgdGltaW5nXG4gIHByaXZhdGUgc2VydmVUaW1lciA9IDA7XG4gIHByaXZhdGUgaGl0U3RvcFRpbWVyID0gMDtcbiAgcHJpdmF0ZSBzaGFrZVRpbWVyID0gMDtcbiAgcHJpdmF0ZSBzaGFrZU1heFRpbWVyID0gMC4xNjtcbiAgcHJpdmF0ZSBzaGFrZUludGVuc2l0eSA9IDA7XG4gIHByaXZhdGUgZWxhcHNlZFRpbWUgPSAwO1xuXG4gIC8vIFBlbmFsdHkgYW5pbWF0aW9uIHN0YXRlXG4gIHByaXZhdGUgcGVuYWx0eUxvc2VyOiBTaWRlID0gJ3BsYXllcic7XG4gIHByaXZhdGUgcGVuYWx0eVNjcmliYmxlITogU2NyaWJibGVJbmZvO1xuICBwcml2YXRlIHBlbmFsdHlUaW1lciA9IDA7XG4gIHByaXZhdGUgcGVuYWx0eUJydXNoUGxheWVkID0gZmFsc2U7XG4gIHByaXZhdGUgcGVuYWx0eURvbmUgPSBmYWxzZTtcbiAgcHJpdmF0ZSBwZW5hbHR5T2xkSW5rRGlydHkgPSB0cnVlO1xuICBwcml2YXRlIHBlbmFsdHlOZXdJbmtGaW5pc2hlZCA9IGZhbHNlO1xuICBwcml2YXRlIHBlbmFsdHlTdGFtcFNwbGFzaD86IFBoYXNlci5HYW1lT2JqZWN0cy5JbWFnZTtcblxuICAvLyBVSSBDb250YWluZXJzXG4gIHByaXZhdGUgaHVkQ29udGFpbmVyITogUGhhc2VyLkdhbWVPYmplY3RzLkNvbnRhaW5lcjtcbiAgcHJpdmF0ZSBodWRCZyE6IFBoYXNlci5HYW1lT2JqZWN0cy5HcmFwaGljcztcbiAgcHJpdmF0ZSBodWRSb3VuZFRleHQhOiBQaGFzZXIuR2FtZU9iamVjdHMuVGV4dDtcbiAgcHJpdmF0ZSBodWRSYWxseVRleHQhOiBQaGFzZXIuR2FtZU9iamVjdHMuVGV4dDtcbiAgcHJpdmF0ZSBodWRQbGF5ZXJTY29yZVRleHQhOiBQaGFzZXIuR2FtZU9iamVjdHMuVGV4dDtcbiAgcHJpdmF0ZSBodWRDcHVTY29yZVRleHQhOiBQaGFzZXIuR2FtZU9iamVjdHMuVGV4dDtcbiAgcHJpdmF0ZSBodWRQbGF5ZXJOYW1lITogUGhhc2VyLkdhbWVPYmplY3RzLlRleHQ7XG4gIHByaXZhdGUgaHVkQ3B1TmFtZSE6IFBoYXNlci5HYW1lT2JqZWN0cy5UZXh0O1xuICBwcml2YXRlIGh1ZFBsYXllclBvcnRyYWl0ITogUGhhc2VyLkdhbWVPYmplY3RzLkltYWdlO1xuICBwcml2YXRlIGh1ZENwdVBvcnRyYWl0ITogUGhhc2VyLkdhbWVPYmplY3RzLkltYWdlO1xuICBwcml2YXRlIGh1ZFBsYXllcklua0dmeCE6IFBoYXNlci5HYW1lT2JqZWN0cy5HcmFwaGljcztcbiAgcHJpdmF0ZSBodWRDcHVJbmtHZnghOiBQaGFzZXIuR2FtZU9iamVjdHMuR3JhcGhpY3M7XG4gIHByaXZhdGUgaHVkSGludEJnITogUGhhc2VyLkdhbWVPYmplY3RzLkdyYXBoaWNzO1xuICBwcml2YXRlIGh1ZEhpbnRUZXh0ITogUGhhc2VyLkdhbWVPYmplY3RzLlRleHQ7XG5cbiAgLy8gTXV0ZSBidXR0b24gKHRvcC1yaWdodClcbiAgcHJpdmF0ZSBtdXRlQnRuQ29udGFpbmVyITogUGhhc2VyLkdhbWVPYmplY3RzLkNvbnRhaW5lcjtcbiAgcHJpdmF0ZSBtdXRlQnRuQmchOiBQaGFzZXIuR2FtZU9iamVjdHMuR3JhcGhpY3M7XG4gIHByaXZhdGUgbXV0ZUJ0blRleHQhOiBQaGFzZXIuR2FtZU9iamVjdHMuVGV4dDtcbiAgcHJpdmF0ZSBtdXRlQnRuUmVjdCA9IG5ldyBQaGFzZXIuR2VvbS5SZWN0YW5nbGUoMCwgMCwgNDgsIDQ4KTtcblxuICAvLyBUb3VjaCBidXR0b25zIChib3R0b20tcmlnaHQ6IG5vcm1hbCBzd2luZyArIHVwcGVyIGxvYiBzd2luZywgYm90aCBzdXBwb3J0IGhvbGQtdG8tY2hhcmdlKVxuICBwcml2YXRlIHRvdWNoU3dpbmdDb250YWluZXIhOiBQaGFzZXIuR2FtZU9iamVjdHMuQ29udGFpbmVyO1xuICBwcml2YXRlIHRvdWNoU3dpbmdCZyE6IFBoYXNlci5HYW1lT2JqZWN0cy5HcmFwaGljcztcbiAgcHJpdmF0ZSB0b3VjaFN3aW5nVGV4dCE6IFBoYXNlci5HYW1lT2JqZWN0cy5UZXh0O1xuICBwcml2YXRlIHRvdWNoU3dpbmdSZWN0ID0gbmV3IFBoYXNlci5HZW9tLlJlY3RhbmdsZSgwLCAwLCA4NCwgODQpO1xuICBwcml2YXRlIHRvdWNoU3dpbmdQb2ludGVySWQ6IG51bWJlciB8IG51bGwgPSBudWxsO1xuXG4gIHByaXZhdGUgdG91Y2hVcHBlckNvbnRhaW5lciE6IFBoYXNlci5HYW1lT2JqZWN0cy5Db250YWluZXI7XG4gIHByaXZhdGUgdG91Y2hVcHBlckJnITogUGhhc2VyLkdhbWVPYmplY3RzLkdyYXBoaWNzO1xuICBwcml2YXRlIHRvdWNoVXBwZXJUZXh0ITogUGhhc2VyLkdhbWVPYmplY3RzLlRleHQ7XG4gIHByaXZhdGUgdG91Y2hVcHBlclJlY3QgPSBuZXcgUGhhc2VyLkdlb20uUmVjdGFuZ2xlKDAsIDAsIDc2LCA3Nik7XG4gIHByaXZhdGUgdG91Y2hVcHBlclBvaW50ZXJJZDogbnVtYmVyIHwgbnVsbCA9IG51bGw7XG5cbiAgLy8gQ2VudGVyIGJhbm5lciAocm91bmQgc3RhcnQgLyBwb2ludCBzY29yZWQgLyBtYXRjaCByZXN1bHQpXG4gIHByaXZhdGUgYmFubmVyQ29udGFpbmVyITogUGhhc2VyLkdhbWVPYmplY3RzLkNvbnRhaW5lcjtcbiAgcHJpdmF0ZSBiYW5uZXJCZyE6IFBoYXNlci5HYW1lT2JqZWN0cy5HcmFwaGljcztcbiAgcHJpdmF0ZSBiYW5uZXJUZXh0ITogUGhhc2VyLkdhbWVPYmplY3RzLlRleHQ7XG4gIHByaXZhdGUgYmFubmVyVGltZXIgPSAwO1xuXG4gIC8vIFRpdGxlIG92ZXJsYXlcbiAgcHJpdmF0ZSB0aXRsZUNvbnRhaW5lciE6IFBoYXNlci5HYW1lT2JqZWN0cy5Db250YWluZXI7XG4gIHByaXZhdGUgbGFzdFRpdGxlTGF5b3V0S2V5ID0gJyc7XG4gIHByaXZhdGUgdGl0bGVTdGFydEJ0blJlY3QgPSBuZXcgUGhhc2VyLkdlb20uUmVjdGFuZ2xlKDAsIDAsIDI2MCwgNjQpO1xuICBwcml2YXRlIHRpdGxlRGlmZkJ0blJlY3RzOiBSZWNvcmQ8RGlmZmljdWx0eSwgUGhhc2VyLkdlb20uUmVjdGFuZ2xlPiA9IHtcbiAgICBlYXN5OiBuZXcgUGhhc2VyLkdlb20uUmVjdGFuZ2xlKDAsIDAsIDEwMCwgNDQpLFxuICAgIG5vcm1hbDogbmV3IFBoYXNlci5HZW9tLlJlY3RhbmdsZSgwLCAwLCAxMDAsIDQ0KSxcbiAgICBoYXJkOiBuZXcgUGhhc2VyLkdlb20uUmVjdGFuZ2xlKDAsIDAsIDEwMCwgNDQpLFxuICB9O1xuXG4gIC8vIFBlbmFsdHkgb3ZlcmxheVxuICBwcml2YXRlIHBlbmFsdHlDb250YWluZXIhOiBQaGFzZXIuR2FtZU9iamVjdHMuQ29udGFpbmVyO1xuICBwcml2YXRlIHBlbmFsdHlQb3J0cmFpdCE6IFBoYXNlci5HYW1lT2JqZWN0cy5JbWFnZTtcbiAgcHJpdmF0ZSBwZW5hbHR5T2xkSW5rR2Z4ITogUGhhc2VyLkdhbWVPYmplY3RzLkdyYXBoaWNzO1xuICBwcml2YXRlIHBlbmFsdHlOZXdJbmtHZnghOiBQaGFzZXIuR2FtZU9iamVjdHMuR3JhcGhpY3M7XG4gIHByaXZhdGUgcGVuYWx0eUJydXNoITogUGhhc2VyLkdhbWVPYmplY3RzLkltYWdlO1xuICBwcml2YXRlIHBlbmFsdHlUaXRsZVRleHQhOiBQaGFzZXIuR2FtZU9iamVjdHMuVGV4dDtcbiAgcHJpdmF0ZSBwZW5hbHR5RGVzY1RleHQhOiBQaGFzZXIuR2FtZU9iamVjdHMuVGV4dDtcbiAgcHJpdmF0ZSBwZW5hbHR5Q29udGludWVUZXh0ITogUGhhc2VyLkdhbWVPYmplY3RzLlRleHQ7XG4gIHByaXZhdGUgcGVuYWx0eVBvcnRyYWl0U2l6ZSA9IDIzMDtcbiAgcHJpdmF0ZSBwZW5hbHR5UG9ydHJhaXRZID0gMTI7XG5cbiAgLy8gUmVzdWx0IG92ZXJsYXlcbiAgcHJpdmF0ZSByZXN1bHRDb250YWluZXIhOiBQaGFzZXIuR2FtZU9iamVjdHMuQ29udGFpbmVyO1xuICBwcml2YXRlIHJlc3VsdFJlcGxheUJ0blJlY3QgPSBuZXcgUGhhc2VyLkdlb20uUmVjdGFuZ2xlKDAsIDAsIDI2MCwgNjIpO1xuICBwcml2YXRlIHJlc3VsdFRpdGxlQnRuUmVjdCA9IG5ldyBQaGFzZXIuR2VvbS5SZWN0YW5nbGUoMCwgMCwgMTQwLCA0NCk7XG5cbiAgY29uc3RydWN0b3IoKSB7XG4gICAgc3VwZXIoeyBrZXk6ICdIYW5ldHN1a2lTY2VuZScgfSk7XG4gIH1cblxuICBpbml0KGRhdGE/OiB7IGF1ZGlvPzogR2FtZUF1ZGlvIH0pOiB2b2lkIHtcbiAgICBpZiAoZGF0YT8uYXVkaW8pIHtcbiAgICAgIHRoaXMuYXVkaW8gPSBkYXRhLmF1ZGlvO1xuICAgIH0gZWxzZSBpZiAoIXRoaXMuYXVkaW8pIHtcbiAgICAgIHRoaXMuYXVkaW8gPSBuZXcgR2FtZUF1ZGlvKCk7XG4gICAgICB2b2lkIHRoaXMuYXVkaW8ucHJlbG9hZCgpO1xuICAgIH1cbiAgICB0aGlzLnNjcmVlbiA9ICd0aXRsZSc7XG4gICAgdGhpcy5kaWZmaWN1bHR5ID0gJ25vcm1hbCc7XG4gICAgdGhpcy5wYXVzZWQgPSBmYWxzZTtcbiAgICB0aGlzLnJvdW5kID0gMTtcbiAgICB0aGlzLnBsYXllclNjb3JlID0gMDtcbiAgICB0aGlzLmNwdVNjb3JlID0gMDtcbiAgICB0aGlzLnJhbGx5ID0gMDtcbiAgICB0aGlzLnBsYXllclNjcmliYmxlcyA9IFtdO1xuICAgIHRoaXMuY3B1U2NyaWJibGVzID0gW107XG4gICAgdGhpcy5taWRTaHJpbmVJbWFnZXMgPSBbXTtcbiAgICB0aGlzLmdyb3VuZEltYWdlcyA9IFtdO1xuICAgIHRoaXMuZmdTaWxob3VldHRlSW1hZ2VzID0gW107XG4gICAgdGhpcy5sYW50ZXJuR2xvd3MgPSBbXTtcbiAgICB0aGlzLmNvbmZldHRpUG9vbCA9IFtdO1xuICAgIHRoaXMucGV0YWxzID0gW107XG4gICAgdGhpcy5mZ1BldGFscyA9IFtdO1xuICAgIHRoaXMuY2FsbG91dFBvb2wgPSBbXTtcbiAgICB0aGlzLmJ1cnN0UG9vbCA9IFtdO1xuICAgIHRoaXMud2luZFBvb2wgPSBbXTtcbiAgICB0aGlzLmhhbmVUcmFpbFNwcml0ZXMgPSBbXTtcbiAgICB0aGlzLmhhbmVHaG9zdFNwcml0ZXMgPSBbXTtcbiAgICB0aGlzLmhhbmVUcmFpbFBvaW50cyA9IFtdO1xuICAgIHRoaXMuZWxhcHNlZFRpbWUgPSAwO1xuICAgIHRoaXMuY2FtWCA9IENFTlRFUl9YO1xuICAgIHRoaXMucGxheWVyWCA9IFBMQVlFUl9IT01FX1g7XG4gICAgdGhpcy5wbGF5ZXJWeCA9IDA7XG4gICAgdGhpcy5wbGF5ZXJQcmV2VnggPSAwO1xuICAgIHRoaXMucGxheWVyRHVzdFRpbWVyID0gMDtcbiAgICB0aGlzLmNwdVggPSBDUFVfSE9NRV9YO1xuICAgIHRoaXMuY3B1VnggPSAwO1xuICAgIHRoaXMuY3B1UHJldlZ4ID0gMDtcbiAgICB0aGlzLmNwdUR1c3RUaW1lciA9IDA7XG4gICAgdGhpcy5jcHVUYXJnZXRYID0gQ1BVX0hPTUVfWDtcbiAgICB0aGlzLmNwdU1pc3NCaWFzID0gMDtcbiAgICB0aGlzLmhhbmVHcmF2aXR5TXVsdCA9IDE7XG4gICAgdGhpcy5oYW5lRHJhZ011bHQgPSAxO1xuICAgIHRoaXMuaXNDaGFyZ2luZyA9IGZhbHNlO1xuICAgIHRoaXMuY2hhcmdlVGltZSA9IDA7XG4gICAgdGhpcy5jaGFyZ2VNYXhOb3RpZmllZCA9IGZhbHNlO1xuICAgIHRoaXMucGxheWVyQXJjVGltZXIgPSAwO1xuICAgIHRoaXMucGxheWVyQXJjVHlwZSA9ICdub3JtYWwnO1xuICAgIHRoaXMuY3B1QXJjVGltZXIgPSAwO1xuICAgIHRoaXMuY3B1QXJjVHlwZSA9ICdub3JtYWwnO1xuICAgIHRoaXMuY3B1U3dpbmdUeXBlID0gJ25vcm1hbCc7XG4gICAgdGhpcy5jcHVTd2luZ0R1cmF0aW9uID0gMC4yNjtcbiAgICB0aGlzLmltcGFjdFJpbmdUaW1lciA9IDA7XG4gICAgdGhpcy5pbXBhY3RSaW5nMlRpbWVyID0gMDtcbiAgICB0aGlzLmltcGFjdEZsYXNoVGltZXIgPSAwO1xuICAgIHRoaXMuaW5rU3BsYXNoVGltZXIgPSAwO1xuICAgIHRoaXMuaGFuZVdpbmRFbWl0VGltZXIgPSAwO1xuICAgIHRoaXMudG91Y2hTd2luZ1BvaW50ZXJJZCA9IG51bGw7XG4gICAgdGhpcy50b3VjaFVwcGVyUG9pbnRlcklkID0gbnVsbDtcbiAgICB0aGlzLmxhc3RUaXRsZUxheW91dEtleSA9ICcnO1xuICAgIHRoaXMuY2VsZWJyYXRpb25UaW1lciA9IDA7XG4gICAgdGhpcy5jZWxlYnJhdGlvbkp1bXBDb3VudCA9IDA7XG4gICAgdGhpcy5jZWxlYnJhdGlvblNwYXJrVGltZXIgPSAwO1xuICAgIHRoaXMucmVzdWx0UmV2ZWFsVGltZXIgPSAwO1xuICAgIHRoaXMucmVzdWx0U3RhbXBQbGF5ZWQgPSBmYWxzZTtcbiAgICB0aGlzLnJlc3VsdEZvcnR1bmVTcHJpdGUgPSB1bmRlZmluZWQ7XG4gICAgdGhpcy5yZXN1bHRGb3J0dW5lQXVyYSA9IHVuZGVmaW5lZDtcbiAgICB0aGlzLnBlbmFsdHlTdGFtcFNwbGFzaCA9IHVuZGVmaW5lZDtcbiAgfVxuXG4gIGNyZWF0ZSgpOiB2b2lkIHtcbiAgICAvLyBTaW5nbGUtY2FtZXJhIHdvcmxkICsgVUkgY29udGFpbmVyc1xuICAgIHRoaXMud29ybGRSb290ID0gdGhpcy5hZGQuY29udGFpbmVyKDAsIDApO1xuICAgIHRoaXMudWlSb290ID0gdGhpcy5hZGQuY29udGFpbmVyKDAsIDApO1xuXG4gICAgdGhpcy5jYW1lcmFzLm1haW4uc2V0U2Nyb2xsKDAsIDApO1xuICAgIHRoaXMuY2FtZXJhcy5tYWluLnNldFpvb20oMSk7XG5cbiAgICB0aGlzLmJ1aWxkV29ybGQoKTtcbiAgICB0aGlzLmJ1aWxkSHVkKCk7XG4gICAgdGhpcy5idWlsZENvbmZldHRpT3ZlcmxheSgpO1xuICAgIHRoaXMuYnVpbGRCYW5uZXIoKTtcbiAgICB0aGlzLmJ1aWxkVGl0bGVPdmVybGF5KCk7XG4gICAgdGhpcy5idWlsZFBlbmFsdHlPdmVybGF5KCk7XG4gICAgdGhpcy5idWlsZFJlc3VsdE92ZXJsYXkoKTtcbiAgICB0aGlzLnVpUm9vdC5icmluZ1RvVG9wKHRoaXMuY29uZmV0dGlDb250YWluZXIpO1xuICAgIHRoaXMudWlSb290LmJyaW5nVG9Ub3AodGhpcy5yZXN1bHRDb250YWluZXIpO1xuICAgIHRoaXMudWlSb290LmJyaW5nVG9Ub3AodGhpcy5iYW5uZXJDb250YWluZXIpO1xuICAgIHRoaXMudWlSb290LmJyaW5nVG9Ub3AodGhpcy5tdXRlQnRuQ29udGFpbmVyKTtcblxuICAgIC8vIE11bHRpLWlucHV0IG1hbmFnZXIgd2l0aCBmYXN0IGxpbmVhciBzY3JlZW4tPndvcmxkIFggcHJvamVjdGlvblxuICAgIHRoaXMuaW5wdXRNZ3IgPSBuZXcgTXVsdGlJbnB1dE1hbmFnZXIoXG4gICAgICB0aGlzLFxuICAgICAgKCkgPT4ge1xuICAgICAgICB0aGlzLmF1ZGlvLnVubG9jaygpO1xuICAgICAgfSxcbiAgICAgIChzeCwgc3kpID0+IHRoaXMuaXNQb2ludE9uSHVkQ29udHJvbChzeCwgc3kpLFxuICAgICAgKHN4KSA9PiAoc3ggLSB0aGlzLndvcmxkT2Zmc2V0WCkgLyBNYXRoLm1heCh0aGlzLndvcmxkWm9vbSwgMC4wMDEpXG4gICAgKTtcblxuICAgIC8vIExheW91dCAmIHJlc2l6ZSBsaXN0ZW5lclxuICAgIHRoaXMubGF5b3V0QWxsKHRoaXMuc2NhbGUud2lkdGgsIHRoaXMuc2NhbGUuaGVpZ2h0KTtcbiAgICBjb25zdCBvblJlc2l6ZSA9IChnYW1lU2l6ZTogUGhhc2VyLlN0cnVjdHMuU2l6ZSkgPT4ge1xuICAgICAgdGhpcy5sYXlvdXRBbGwoZ2FtZVNpemUud2lkdGgsIGdhbWVTaXplLmhlaWdodCk7XG4gICAgfTtcbiAgICB0aGlzLnNjYWxlLm9uKCdyZXNpemUnLCBvblJlc2l6ZSk7XG5cbiAgICAvLyBQYXVzZSBjbGVhbmx5IHdoZW4gYmFja2dyb3VuZGVkIHRvIHNhdmUgYmF0dGVyeSAmIENQVVxuICAgIGNvbnN0IG9uVmlzaWJpbGl0eSA9ICgpID0+IHtcbiAgICAgIGlmIChkb2N1bWVudC5oaWRkZW4pIHtcbiAgICAgICAgdGhpcy5pbnB1dE1ncj8uY2xlYXJIb2xkcygpO1xuICAgICAgICB0aGlzLmNhbmNlbENoYXJnZSgpO1xuICAgICAgfVxuICAgIH07XG4gICAgZG9jdW1lbnQuYWRkRXZlbnRMaXN0ZW5lcigndmlzaWJpbGl0eWNoYW5nZScsIG9uVmlzaWJpbGl0eSk7XG5cbiAgICB0aGlzLmV2ZW50cy5vbmNlKCdzaHV0ZG93bicsICgpID0+IHtcbiAgICAgIHRoaXMuc2NhbGUub2ZmKCdyZXNpemUnLCBvblJlc2l6ZSk7XG4gICAgICBkb2N1bWVudC5yZW1vdmVFdmVudExpc3RlbmVyKCd2aXNpYmlsaXR5Y2hhbmdlJywgb25WaXNpYmlsaXR5KTtcbiAgICB9KTtcblxuICAgIHRoaXMuc2V0U2NyZWVuKCd0aXRsZScpO1xuICAgIHRoaXMucmVnaXN0ZXJXaW5kb3dIYW5kbGUoKTtcbiAgfVxuXG4gIHByaXZhdGUgYnVpbGRXb3JsZCgpOiB2b2lkIHtcbiAgICAvLyAxLiBGYXIgQmFja2dyb3VuZCBMYXllciAoXHU5MDYwXHU2NjZGOiBcdTY3MURcdTcxM0NcdTMwNTFcdTMwNkVcdTdBN0FcdTMwRkJcdTVCQ0NcdTU4RUJcdTVDNzFcdTMwRkJcdTkwNjBcdTMwNEZcdTMwNkVcdTVDNzFcdTRFMjZcdTMwN0YsIHBhcmFsbGF4ID0gMC4xOClcbiAgICB0aGlzLmZhckxheWVyID0gdGhpcy5hZGQuY29udGFpbmVyKDAsIDApO1xuICAgIHRoaXMuZmFyU2t5SW1hZ2UgPSB0aGlzLmFkZC5pbWFnZShDRU5URVJfWCwgMTk1LCAnYmdfZmFyX3NreScpO1xuICAgIHRoaXMuZmFyU2t5SW1hZ2Uuc2V0RGlzcGxheVNpemUoMTkyMCwgOTYwKTtcbiAgICB0aGlzLmZhckxheWVyLmFkZCh0aGlzLmZhclNreUltYWdlKTtcbiAgICB0aGlzLndvcmxkUm9vdC5hZGQodGhpcy5mYXJMYXllcik7XG5cbiAgICAvLyAyLiBNaWRncm91bmQgTGF5ZXIgKFx1NEUyRFx1NjY2RjogXHU5Q0U1XHU1QzQ1XHUzMEZCXHU3OTNFXHU2QkJGXHUzMEZCXHU0RTk0XHU5MUNEXHU1ODU0XHUzMEZCXHU2ODg1XHUzMDZFXHU2NzI4LCBwYXJhbGxheCA9IDAuNTIsIHNlYW1sZXNzIDMtdGlsZSBsb29wKVxuICAgIHRoaXMubWlkTGF5ZXIgPSB0aGlzLmFkZC5jb250YWluZXIoMCwgMCk7XG4gICAgY29uc3QgbWlkVGlsZVcgPSAxMjgwO1xuICAgIGNvbnN0IG1pZFRpbGVIID0gNjQwO1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgMzsgaSsrKSB7XG4gICAgICBjb25zdCBteCA9IENFTlRFUl9YICsgKGkgLSAxKSAqIG1pZFRpbGVXO1xuICAgICAgY29uc3QgbWlkSW1nID0gdGhpcy5hZGQuaW1hZ2UobXgsIDIyOCwgJ2JnX21pZF9zaHJpbmUnKTtcbiAgICAgIG1pZEltZy5zZXREaXNwbGF5U2l6ZShtaWRUaWxlVywgbWlkVGlsZUgpO1xuICAgICAgdGhpcy5taWRMYXllci5hZGQobWlkSW1nKTtcbiAgICAgIHRoaXMubWlkU2hyaW5lSW1hZ2VzLnB1c2gobWlkSW1nKTtcbiAgICB9XG5cbiAgICAvLyBXYXJtIHN3YXlpbmcgTmV3IFllYXIgbGFudGVybiAmIG1vcm5pbmcgc3VuYmVhbSBnbG93cyBpbiBtaWRncm91bmQgKGFkZGl0aXZlIEdQVSBzcHJpdGVzKVxuICAgIGNvbnN0IGdsb3dTcG90cyA9IFtcbiAgICAgIHsgeDogQ0VOVEVSX1ggLSA1NDAsIHk6IDIxMCwgc2NhbGU6IDEuNSwgYWxwaGE6IDAuMjQsIHBoYXNlOiAwLjIgfSxcbiAgICAgIHsgeDogQ0VOVEVSX1ggLSAxMTAsIHk6IDE3MCwgc2NhbGU6IDEuODUsIGFscGhhOiAwLjI4LCBwaGFzZTogMS43IH0sXG4gICAgICB7IHg6IENFTlRFUl9YICsgMjYwLCB5OiAxOTUsIHNjYWxlOiAxLjYsIGFscGhhOiAwLjI0LCBwaGFzZTogMy4xIH0sXG4gICAgICB7IHg6IENFTlRFUl9YICsgNjEwLCB5OiAyMjAsIHNjYWxlOiAxLjQ1LCBhbHBoYTogMC4yMiwgcGhhc2U6IDQuNiB9LFxuICAgIF07XG4gICAgZm9yIChjb25zdCBnU3BvdCBvZiBnbG93U3BvdHMpIHtcbiAgICAgIGNvbnN0IGdsb3cgPSB0aGlzLmFkZC5pbWFnZShnU3BvdC54LCBnU3BvdC55LCAnbGFudGVybl9nbG93X3RleCcpO1xuICAgICAgZ2xvdy5zZXRTY2FsZShnU3BvdC5zY2FsZSk7XG4gICAgICBnbG93LnNldEFscGhhKGdTcG90LmFscGhhKTtcbiAgICAgIGdsb3cuc2V0QmxlbmRNb2RlKFBoYXNlci5CbGVuZE1vZGVzLkFERCk7XG4gICAgICB0aGlzLm1pZExheWVyLmFkZChnbG93KTtcbiAgICAgIHRoaXMubGFudGVybkdsb3dzLnB1c2goeyBzcHJpdGU6IGdsb3csIGJhc2VBbHBoYTogZ1Nwb3QuYWxwaGEsIHBoYXNlOiBnU3BvdC5waGFzZSB9KTtcbiAgICB9XG4gICAgdGhpcy53b3JsZFJvb3QuYWRkKHRoaXMubWlkTGF5ZXIpO1xuXG4gICAgLy8gMy4gR3JvdW5kIC8gQ291cnR5YXJkIExheWVyIChcdTU3MzBcdTk3NjJcdTMwRkJcdTMwQjNcdTMwRkNcdTMwQzgsIHBhcmFsbGF4ID0gMS4wLCB3b3JsZC1sb2NrZWQgc28gZmVldCBuZXZlciBzbGlwKVxuICAgIGNvbnN0IGdyb3VuZFRpbGVXID0gMTU2MDtcbiAgICBjb25zdCBncm91bmRUaWxlSCA9IDc4MDtcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IDI7IGkrKykge1xuICAgICAgY29uc3QgZ3ggPSBDRU5URVJfWCArIChpID09PSAwID8gLWdyb3VuZFRpbGVXIC8gMiA6IGdyb3VuZFRpbGVXIC8gMik7XG4gICAgICBjb25zdCBnSW1nID0gdGhpcy5hZGQuaW1hZ2UoZ3gsIDM0NCwgJ2JnX2dyb3VuZF9jb3VydCcpO1xuICAgICAgZ0ltZy5zZXREaXNwbGF5U2l6ZShncm91bmRUaWxlVywgZ3JvdW5kVGlsZUgpO1xuICAgICAgdGhpcy53b3JsZFJvb3QuYWRkKGdJbWcpO1xuICAgICAgdGhpcy5ncm91bmRJbWFnZXMucHVzaChnSW1nKTtcbiAgICB9XG5cbiAgICAvLyBTdGF0aWMgY291cnQgbWFya2luZ3MgKGRyYXduIG9uY2UsIG5ldmVyIHJlYnVpbHQgcGVyIGZyYW1lKVxuICAgIHRoaXMuY291cnRNYXJraW5ncyA9IHRoaXMuYWRkLmdyYXBoaWNzKCk7XG4gICAgdGhpcy5kcmF3Q291cnRNYXJraW5ncygpO1xuICAgIHRoaXMud29ybGRSb290LmFkZCh0aGlzLmNvdXJ0TWFya2luZ3MpO1xuXG4gICAgLy8gUHJlLWJha2VkIEdQVSBncm91bmQgc2hhZG93cyAoSW1hZ2Ugc3ByaXRlcyBrZWVwIGV2ZXJ5dGhpbmcgaW4gb25lIFdlYkdMIGJhdGNoKVxuICAgIHRoaXMucGxheWVyU2hhZG93ID0gdGhpcy5hZGQuaW1hZ2UodGhpcy5wbGF5ZXJYLCBHUk9VTkRfWSArIDQsICdzaGFkb3dfdGV4Jyk7XG4gICAgdGhpcy5wbGF5ZXJTaGFkb3cuc2V0RGlzcGxheVNpemUoOTYsIDI0KTtcbiAgICB0aGlzLmNwdVNoYWRvdyA9IHRoaXMuYWRkLmltYWdlKHRoaXMuY3B1WCwgR1JPVU5EX1kgKyA0LCAnc2hhZG93X3RleCcpO1xuICAgIHRoaXMuY3B1U2hhZG93LnNldERpc3BsYXlTaXplKDk2LCAyNCk7XG4gICAgdGhpcy5oYW5lU2hhZG93ID0gdGhpcy5hZGQuaW1hZ2UodGhpcy5oYW5lWCwgR1JPVU5EX1kgKyA0LCAnc2hhZG93X3RleCcpO1xuICAgIHRoaXMuaGFuZVNoYWRvdy5zZXREaXNwbGF5U2l6ZSgzOCwgMTIpO1xuICAgIHRoaXMuaGFuZVNoYWRvdy5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICB0aGlzLndvcmxkUm9vdC5hZGQoW3RoaXMucGxheWVyU2hhZG93LCB0aGlzLmNwdVNoYWRvdywgdGhpcy5oYW5lU2hhZG93XSk7XG5cbiAgICAvLyBXaW5uZXIgcmFkaWFudCBnb2xkZW4gYXVyYSBiZWhpbmQgY2hhcmFjdGVycyBkdXJpbmcgcG9zdC1tYXRjaCBjZWxlYnJhdGlvblxuICAgIHRoaXMud2lubmVyQXVyYVNwcml0ZSA9IHRoaXMuYWRkLmltYWdlKENFTlRFUl9YLCBHUk9VTkRfWSAtIDExNSwgJ2F1cmFfZ2xvd190ZXgnKTtcbiAgICB0aGlzLndpbm5lckF1cmFTcHJpdGUuc2V0QmxlbmRNb2RlKFBoYXNlci5CbGVuZE1vZGVzLkFERCk7XG4gICAgdGhpcy53aW5uZXJBdXJhU3ByaXRlLnNldFNjYWxlKDEuMzUpO1xuICAgIHRoaXMud2lubmVyQXVyYVNwcml0ZS5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICB0aGlzLndvcmxkUm9vdC5hZGQodGhpcy53aW5uZXJBdXJhU3ByaXRlKTtcblxuICAgIC8vIFByZS1iYWtlZCB0aW1pbmcgcmluZywgZG91YmxlIHNob2Nrd2F2ZSByaW5ncywgcmFkaWFsIGltcGFjdCBmbGFzaCwgJiBncm91bmQgaW5rIHNwbGFzaFxuICAgIHRoaXMudGltaW5nUmluZ1Nwcml0ZSA9IHRoaXMuYWRkLmltYWdlKHRoaXMuaGFuZVgsIHRoaXMuaGFuZVksICd0aW1pbmdfcmluZ190ZXgnKTtcbiAgICB0aGlzLnRpbWluZ1JpbmdTcHJpdGUuc2V0VmlzaWJsZShmYWxzZSk7XG4gICAgdGhpcy5pbXBhY3RSaW5nU3ByaXRlID0gdGhpcy5hZGQuaW1hZ2UoMCwgMCwgJ2ltcGFjdF9yaW5nX3RleCcpO1xuICAgIHRoaXMuaW1wYWN0UmluZ1Nwcml0ZS5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICB0aGlzLmltcGFjdFJpbmcyU3ByaXRlID0gdGhpcy5hZGQuaW1hZ2UoMCwgMCwgJ2ltcGFjdF9yaW5nX3RleCcpO1xuICAgIHRoaXMuaW1wYWN0UmluZzJTcHJpdGUuc2V0VmlzaWJsZShmYWxzZSk7XG4gICAgdGhpcy5pbXBhY3RGbGFzaFNwcml0ZSA9IHRoaXMuYWRkLmltYWdlKDAsIDAsICdhdXJhX2dsb3dfdGV4Jyk7XG4gICAgdGhpcy5pbXBhY3RGbGFzaFNwcml0ZS5zZXRCbGVuZE1vZGUoUGhhc2VyLkJsZW5kTW9kZXMuQUREKTtcbiAgICB0aGlzLmltcGFjdEZsYXNoU3ByaXRlLnNldFZpc2libGUoZmFsc2UpO1xuICAgIHRoaXMuaW5rU3BsYXNoU3ByaXRlID0gdGhpcy5hZGQuaW1hZ2UoMCwgMCwgJ2lua19zcGxhc2hfdGV4Jyk7XG4gICAgdGhpcy5pbmtTcGxhc2hTcHJpdGUuc2V0VmlzaWJsZShmYWxzZSk7XG4gICAgdGhpcy53b3JsZFJvb3QuYWRkKFtcbiAgICAgIHRoaXMudGltaW5nUmluZ1Nwcml0ZSxcbiAgICAgIHRoaXMuaW1wYWN0UmluZ1Nwcml0ZSxcbiAgICAgIHRoaXMuaW1wYWN0UmluZzJTcHJpdGUsXG4gICAgICB0aGlzLmltcGFjdEZsYXNoU3ByaXRlLFxuICAgICAgdGhpcy5pbmtTcGxhc2hTcHJpdGUsXG4gICAgXSk7XG5cbiAgICAvLyBQb29sZWQgdHJhaWwgZG90cyAoMjIgc3ByaXRlcyBmb3IgYmxhemluZyBsb25nIHRyYWlscylcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IFRSQUlMX1BPT0xfU0laRTsgaSsrKSB7XG4gICAgICBjb25zdCBkb3QgPSB0aGlzLmFkZC5pbWFnZSgwLCAwLCAndHJhaWxfZG90X3RleCcpO1xuICAgICAgZG90LnNldFZpc2libGUoZmFsc2UpO1xuICAgICAgdGhpcy53b3JsZFJvb3QuYWRkKGRvdCk7XG4gICAgICB0aGlzLmhhbmVUcmFpbFNwcml0ZXMucHVzaChkb3QpO1xuICAgIH1cblxuICAgIC8vIFBvb2xlZCBzaHV0dGxlY29jayBhZnRlcmltYWdlIGdob3N0cyBmb3IgY2hhcmdlZCBwb3dlciBzaG90c1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgR0hPU1RfUE9PTF9TSVpFOyBpKyspIHtcbiAgICAgIGNvbnN0IGdob3N0ID0gdGhpcy5hZGQuaW1hZ2UoMCwgMCwgJ2hhbmUnKTtcbiAgICAgIGdob3N0LnNldFNjYWxlKDAuMjQpO1xuICAgICAgZ2hvc3Quc2V0VmlzaWJsZShmYWxzZSk7XG4gICAgICB0aGlzLndvcmxkUm9vdC5hZGQoZ2hvc3QpO1xuICAgICAgdGhpcy5oYW5lR2hvc3RTcHJpdGVzLnB1c2goZ2hvc3QpO1xuICAgIH1cblxuICAgIC8vIFBvb2xlZCB3aW5kLWN1dCAvIHNwZWVkLWxpbmUgc3RyZWFrc1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgV0lORF9QT09MX1NJWkU7IGkrKykge1xuICAgICAgY29uc3Qgc3AgPSB0aGlzLmFkZC5pbWFnZSgwLCAwLCAnd2luZF9zdHJlYWtfdGV4Jyk7XG4gICAgICBzcC5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICAgIHRoaXMud29ybGRSb290LmFkZChzcCk7XG4gICAgICB0aGlzLndpbmRQb29sLnB1c2goe1xuICAgICAgICBzcHJpdGU6IHNwLFxuICAgICAgICBhY3RpdmU6IGZhbHNlLFxuICAgICAgICB2eDogMCxcbiAgICAgICAgdnk6IDAsXG4gICAgICAgIGxpZmU6IDAsXG4gICAgICAgIG1heExpZmU6IDAuMjUsXG4gICAgICAgIHN0YXJ0U2NhbGVYOiAxLFxuICAgICAgICBzdGFydFNjYWxlWTogMSxcbiAgICAgIH0pO1xuICAgIH1cblxuICAgIC8vIFBsYXllciBjaGFyYWN0ZXIgKEFrYW5lIC0gcmVkL3BpbmsgZmxvcmFsIGtpbW9ubywgZmFjaW5nIHJpZ2h0KVxuICAgIHRoaXMucGxheWVyU3ByaXRlID0gdGhpcy5hZGQuc3ByaXRlKHRoaXMucGxheWVyWCwgR1JPVU5EX1ksICdwbGF5ZXJfYWthbmUnLCAwKTtcbiAgICB0aGlzLnBsYXllclNwcml0ZS5zZXRPcmlnaW4oMC40NSwgMC45OSk7XG4gICAgdGhpcy5wbGF5ZXJTcHJpdGUuc2V0U2NhbGUoMC42Nik7XG5cbiAgICAvLyBTdW1pLWluayBzY3JpYmJsZSBsYXllciBhbmNob3JlZCB0byBBa2FuZSdzIGZhY2UgKHJlZHJhd24gb25seSB3aGVuIHNjcmliYmxlcyBjaGFuZ2UpXG4gICAgdGhpcy5wbGF5ZXJGYWNlSW5rR2Z4ID0gdGhpcy5hZGQuZ3JhcGhpY3MoKTtcbiAgICB0aGlzLnBsYXllckZhY2VJbmtHZnguc2V0VmlzaWJsZShmYWxzZSk7XG5cbiAgICAvLyBDUFUgY2hhcmFjdGVyIChTdW1pcmUgLSBpbmRpZ28vcHVycGxlIGtpbW9ubywgZmFjaW5nIGxlZnQpXG4gICAgdGhpcy5jcHVTcHJpdGUgPSB0aGlzLmFkZC5zcHJpdGUodGhpcy5jcHVYLCBHUk9VTkRfWSwgJ2NwdV9zdW1pcmUnLCAwKTtcbiAgICB0aGlzLmNwdVNwcml0ZS5zZXRPcmlnaW4oMC41NSwgMC45OSk7XG4gICAgdGhpcy5jcHVTcHJpdGUuc2V0U2NhbGUoMC42Nik7XG5cbiAgICAvLyBTdW1pLWluayBzY3JpYmJsZSBsYXllciBhbmNob3JlZCB0byBTdW1pcmUncyBmYWNlIChyZWRyYXduIG9ubHkgd2hlbiBzY3JpYmJsZXMgY2hhbmdlKVxuICAgIHRoaXMuY3B1RmFjZUlua0dmeCA9IHRoaXMuYWRkLmdyYXBoaWNzKCk7XG4gICAgdGhpcy5jcHVGYWNlSW5rR2Z4LnNldFZpc2libGUoZmFsc2UpO1xuXG4gICAgLy8gQ29taWMgZ2xvb20gbGluZXMgJiBzd2VhdCBkcm9wIGZvciB0aGUgZGVmZWF0ZWQgY2hhcmFjdGVyXG4gICAgdGhpcy5sb3Nlckdsb29tU3ByaXRlID0gdGhpcy5hZGQuaW1hZ2UoMCwgMCwgJ2dsb29tX2xpbmVzX3RleCcpO1xuICAgIHRoaXMubG9zZXJHbG9vbVNwcml0ZS5zZXRTY2FsZSgwLjg1KTtcbiAgICB0aGlzLmxvc2VyR2xvb21TcHJpdGUuc2V0VmlzaWJsZShmYWxzZSk7XG4gICAgdGhpcy5sb3NlclN3ZWF0U3ByaXRlID0gdGhpcy5hZGQuaW1hZ2UoMCwgMCwgJ3N3ZWF0X2Ryb3BfdGV4Jyk7XG4gICAgdGhpcy5sb3NlclN3ZWF0U3ByaXRlLnNldFNjYWxlKDAuNDYpO1xuICAgIHRoaXMubG9zZXJTd2VhdFNwcml0ZS5zZXRWaXNpYmxlKGZhbHNlKTtcblxuICAgIC8vIFJldXNhYmxlIHByZS1iYWtlZCBzd2luZyBhcmMgc3ByaXRlcyAobm9ybWFsICYgdXBwZXIpXG4gICAgdGhpcy5wbGF5ZXJTd2luZ0FyY1Nwcml0ZSA9IHRoaXMuYWRkLmltYWdlKHRoaXMucGxheWVyWCArIDUyLCBHUk9VTkRfWSAtIDExOCwgJ3N3aW5nX2FyY19zaWRlX3RleCcpO1xuICAgIHRoaXMucGxheWVyU3dpbmdBcmNTcHJpdGUuc2V0VmlzaWJsZShmYWxzZSk7XG4gICAgdGhpcy5jcHVTd2luZ0FyY1Nwcml0ZSA9IHRoaXMuYWRkLmltYWdlKHRoaXMuY3B1WCAtIDUyLCBHUk9VTkRfWSAtIDExOCwgJ3N3aW5nX2FyY19zaWRlX3RleCcpO1xuICAgIHRoaXMuY3B1U3dpbmdBcmNTcHJpdGUuc2V0RmxpcFgodHJ1ZSk7XG4gICAgdGhpcy5jcHVTd2luZ0FyY1Nwcml0ZS5zZXRWaXNpYmxlKGZhbHNlKTtcblxuICAgIC8vIFNodXR0bGVjb2NrIChoYW5lKVxuICAgIHRoaXMuaGFuZVNwcml0ZSA9IHRoaXMuYWRkLmltYWdlKHRoaXMuaGFuZVgsIHRoaXMuaGFuZVksICdoYW5lJyk7XG4gICAgdGhpcy5oYW5lU3ByaXRlLnNldFNjYWxlKDAuMjQpO1xuICAgIHRoaXMuaGFuZVNwcml0ZS5zZXRWaXNpYmxlKGZhbHNlKTtcblxuICAgIHRoaXMud29ybGRSb290LmFkZChbXG4gICAgICB0aGlzLnBsYXllclNwcml0ZSxcbiAgICAgIHRoaXMucGxheWVyRmFjZUlua0dmeCxcbiAgICAgIHRoaXMuY3B1U3ByaXRlLFxuICAgICAgdGhpcy5jcHVGYWNlSW5rR2Z4LFxuICAgICAgdGhpcy5sb3Nlckdsb29tU3ByaXRlLFxuICAgICAgdGhpcy5sb3NlclN3ZWF0U3ByaXRlLFxuICAgICAgdGhpcy5wbGF5ZXJTd2luZ0FyY1Nwcml0ZSxcbiAgICAgIHRoaXMuY3B1U3dpbmdBcmNTcHJpdGUsXG4gICAgICB0aGlzLmhhbmVTcHJpdGUsXG4gICAgXSk7XG5cbiAgICAvLyBDaGFyZ2UgZ2F1Z2UgbmVhciBwbGF5ZXIncyBmZWV0IChwdXJlIEdQVSByZWN0YW5nbGVzICsgbGFiZWwpXG4gICAgdGhpcy5jaGFyZ2VDb250YWluZXIgPSB0aGlzLmFkZC5jb250YWluZXIodGhpcy5wbGF5ZXJYLCBHUk9VTkRfWSArIDI4KTtcbiAgICBjb25zdCBiYXJXID0gMTA0O1xuICAgIGNvbnN0IGJhckggPSAxMjtcbiAgICB0aGlzLmNoYXJnZUJhckJnID0gdGhpcy5hZGQucmVjdGFuZ2xlKDAsIDAsIGJhclcgKyA0LCBiYXJIICsgNCwgMHgyNjEwMGQsIDAuODgpO1xuICAgIHRoaXMuY2hhcmdlQmFyRmlsbCA9IHRoaXMuYWRkLnJlY3RhbmdsZSgtYmFyVyAvIDIsIDAsIGJhclcsIGJhckgsIDB4ZmZlMDY2LCAxKS5zZXRPcmlnaW4oMCwgMC41KTtcbiAgICB0aGlzLmNoYXJnZUJhckZyYW1lID0gdGhpcy5hZGRcbiAgICAgIC5yZWN0YW5nbGUoMCwgMCwgYmFyVyArIDQsIGJhckggKyA0KVxuICAgICAgLnNldFN0cm9rZVN0eWxlKDIsIDB4ZmZkZjg1LCAwLjk1KTtcbiAgICB0aGlzLmNoYXJnZU1heExhYmVsID0gdGhpcy5hZGRcbiAgICAgIC50ZXh0KDAsIC0xNiwgJ01BWFx1RkYwMScsIHtcbiAgICAgICAgZm9udEZhbWlseTogRk9OVF9ESVNQTEFZLFxuICAgICAgICBmb250U2l6ZTogJzE1cHgnLFxuICAgICAgICBmb250U3R5bGU6ICdib2xkJyxcbiAgICAgICAgY29sb3I6ICcjZmZlODZiJyxcbiAgICAgICAgc3Ryb2tlOiAnIzVhMTIwYScsXG4gICAgICAgIHN0cm9rZVRoaWNrbmVzczogNCxcbiAgICAgIH0pXG4gICAgICAuc2V0T3JpZ2luKDAuNSk7XG4gICAgdGhpcy5jaGFyZ2VNYXhMYWJlbC5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICB0aGlzLmNoYXJnZUNvbnRhaW5lci5hZGQoW1xuICAgICAgdGhpcy5jaGFyZ2VCYXJCZyxcbiAgICAgIHRoaXMuY2hhcmdlQmFyRmlsbCxcbiAgICAgIHRoaXMuY2hhcmdlQmFyRnJhbWUsXG4gICAgICB0aGlzLmNoYXJnZU1heExhYmVsLFxuICAgIF0pO1xuICAgIHRoaXMuY2hhcmdlQ29udGFpbmVyLnNldFZpc2libGUoZmFsc2UpO1xuICAgIHRoaXMud29ybGRSb290LmFkZCh0aGlzLmNoYXJnZUNvbnRhaW5lcik7XG5cbiAgICAvLyBQcmUtYWxsb2NhdGUgYnVyc3QgcGFydGljbGUgcG9vbCAoemVybyBHQyBkdXJpbmcgZ2FtZXBsYXkpXG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCBCVVJTVF9QT09MX1NJWkU7IGkrKykge1xuICAgICAgY29uc3Qgc3AgPSB0aGlzLmFkZC5pbWFnZSgwLCAwLCAnc3BhcmtfdGV4Jyk7XG4gICAgICBzcC5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICAgIHRoaXMud29ybGRSb290LmFkZChzcCk7XG4gICAgICB0aGlzLmJ1cnN0UG9vbC5wdXNoKHtcbiAgICAgICAgc3ByaXRlOiBzcCxcbiAgICAgICAgYWN0aXZlOiBmYWxzZSxcbiAgICAgICAgdng6IDAsXG4gICAgICAgIHZ5OiAwLFxuICAgICAgICBncmF2aXR5OiAzNDAsXG4gICAgICAgIGxpZmU6IDAsXG4gICAgICAgIG1heExpZmU6IDAuNCxcbiAgICAgICAgc3RhcnRTY2FsZTogMSxcbiAgICAgICAgcm90U3BlZWQ6IDAsXG4gICAgICB9KTtcbiAgICB9XG5cbiAgICAvLyBQcmUtYWxsb2NhdGUgZmxvYXRpbmcgY2FsbG91dCBwb29sICh6ZXJvIEhUTUw1IGNhbnZhcyBjcmVhdGlvbiBkdXJpbmcgZ2FtZXBsYXkpXG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCBDQUxMT1VUX1BPT0xfU0laRTsgaSsrKSB7XG4gICAgICBjb25zdCB0eHQgPSB0aGlzLmFkZFxuICAgICAgICAudGV4dCgwLCAwLCAnXHUzMEFCXHUzMEZDXHUzMEYzXHVGRjAxJywge1xuICAgICAgICAgIGZvbnRGYW1pbHk6IEZPTlRfRElTUExBWSxcbiAgICAgICAgICBmb250U2l6ZTogJzI2cHgnLFxuICAgICAgICAgIGZvbnRTdHlsZTogJ2JvbGQnLFxuICAgICAgICAgIGNvbG9yOiAnI2ZmZjVkYycsXG4gICAgICAgICAgc3Ryb2tlOiAnIzNhMTIwZCcsXG4gICAgICAgICAgc3Ryb2tlVGhpY2tuZXNzOiA1LFxuICAgICAgICB9KVxuICAgICAgICAuc2V0T3JpZ2luKDAuNSlcbiAgICAgICAgLnNldFZpc2libGUoZmFsc2UpO1xuICAgICAgdGhpcy53b3JsZFJvb3QuYWRkKHR4dCk7XG4gICAgICB0aGlzLmNhbGxvdXRQb29sLnB1c2goe1xuICAgICAgICB0ZXh0OiB0eHQsXG4gICAgICAgIGFjdGl2ZTogZmFsc2UsXG4gICAgICAgIHZ5OiAtNjUsXG4gICAgICAgIGxpZmU6IDAsXG4gICAgICAgIG1heExpZmU6IDAuNjUsXG4gICAgICB9KTtcbiAgICB9XG5cbiAgICAvLyBHZW50bGUgZHJpZnRpbmcgTmV3IFllYXIgc2FrdXJhICYgcGx1bSBwZXRhbHMgaW4gbWlkZ3JvdW5kIHBsYW5lXG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCAxNjsgaSsrKSB7XG4gICAgICBjb25zdCBzcCA9IHRoaXMuYWRkLmltYWdlKFxuICAgICAgICBQaGFzZXIuTWF0aC5CZXR3ZWVuKDAsIFdPUkxEX1cpLFxuICAgICAgICBQaGFzZXIuTWF0aC5CZXR3ZWVuKDAsIFdPUkxEX0gpLFxuICAgICAgICAncGV0YWxfdGV4J1xuICAgICAgKTtcbiAgICAgIHNwLnNldFNjYWxlKFBoYXNlci5NYXRoLkZsb2F0QmV0d2VlbigwLjQ1LCAwLjg1KSk7XG4gICAgICBzcC5zZXRBbHBoYShQaGFzZXIuTWF0aC5GbG9hdEJldHdlZW4oMC40NSwgMC44KSk7XG4gICAgICBpZiAoaSAlIDMgPT09IDApIHNwLnNldFRpbnQoMHhmZmYwZjUpO1xuICAgICAgdGhpcy53b3JsZFJvb3QuYWRkKHNwKTtcbiAgICAgIHRoaXMucGV0YWxzLnB1c2goe1xuICAgICAgICBzcHJpdGU6IHNwLFxuICAgICAgICB2eDogUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKC0yOCwgLTEwKSxcbiAgICAgICAgdnk6IFBoYXNlci5NYXRoLkZsb2F0QmV0d2VlbigxOCwgNDIpLFxuICAgICAgICByb3RTcGVlZDogUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKC0xLjQsIDEuNCksXG4gICAgICAgIHN3YXlQaGFzZTogUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKDAsIE1hdGguUEkgKiAyKSxcbiAgICAgIH0pO1xuICAgIH1cblxuICAgIC8vIDQuIEZvcmVncm91bmQgUGFyYWxsYXggTGF5ZXIgKFx1OEZEMVx1NjY2RjogXHU2MjRCXHU1MjREXHUzMDZFXHU2ODg1XHUzMDZFXHU2NzlEXHUzMEZCXHU2M0QwXHU3MDZGXHUzMEZCXHU2N0Y1L1x1NzdGM1x1NzA2Rlx1N0M2MFx1MzBCN1x1MzBFQlx1MzBBOFx1MzBDM1x1MzBDOCArIFx1NTkyN1x1MzA0RFx1MzA4MVx1ODJCMVx1MzA3M1x1MzA4OSwgcGFyYWxsYXggPSAxLjMyKVxuICAgIHRoaXMuZmdMYXllciA9IHRoaXMuYWRkLmNvbnRhaW5lcigwLCAwKTtcbiAgICBjb25zdCBmZ1RpbGVXID0gMTYwMDtcbiAgICBjb25zdCBmZ1RpbGVIID0gODAwO1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgMzsgaSsrKSB7XG4gICAgICBjb25zdCBmeCA9IENFTlRFUl9YICsgKGkgLSAxKSAqIGZnVGlsZVc7XG4gICAgICBjb25zdCBmZ0ltZyA9IHRoaXMuYWRkLmltYWdlKGZ4LCAzNjUsICdiZ19mZ19zaWxob3VldHRlcycpO1xuICAgICAgZmdJbWcuc2V0RGlzcGxheVNpemUoZmdUaWxlVywgZmdUaWxlSCk7XG4gICAgICBmZ0ltZy5zZXRBbHBoYSgwLjkyKTtcbiAgICAgIHRoaXMuZmdMYXllci5hZGQoZmdJbWcpO1xuICAgICAgdGhpcy5mZ1NpbGhvdWV0dGVJbWFnZXMucHVzaChmZ0ltZyk7XG4gICAgfVxuXG4gICAgLy8gTGFyZ2VyIGZvcmVncm91bmQgcGV0YWxzIHN3ZWVwaW5nIHBhc3QgYXQgMS4zMnggcGFyYWxsYXggZm9yIHZpdmlkIDNEIGRlcHRoXG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCA3OyBpKyspIHtcbiAgICAgIGNvbnN0IHNwID0gdGhpcy5hZGQuaW1hZ2UoXG4gICAgICAgIFBoYXNlci5NYXRoLkJldHdlZW4oLTIwMCwgV09STERfVyArIDIwMCksXG4gICAgICAgIFBoYXNlci5NYXRoLkJldHdlZW4oMCwgV09STERfSCksXG4gICAgICAgICdwZXRhbF90ZXgnXG4gICAgICApO1xuICAgICAgc3Auc2V0U2NhbGUoUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKDEuMCwgMS40NSkpO1xuICAgICAgc3Auc2V0QWxwaGEoUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKDAuNTUsIDAuODUpKTtcbiAgICAgIHRoaXMuZmdMYXllci5hZGQoc3ApO1xuICAgICAgdGhpcy5mZ1BldGFscy5wdXNoKHtcbiAgICAgICAgc3ByaXRlOiBzcCxcbiAgICAgICAgdng6IFBoYXNlci5NYXRoLkZsb2F0QmV0d2VlbigtNDIsIC0yMiksXG4gICAgICAgIHZ5OiBQaGFzZXIuTWF0aC5GbG9hdEJldHdlZW4oMzAsIDU2KSxcbiAgICAgICAgcm90U3BlZWQ6IFBoYXNlci5NYXRoLkZsb2F0QmV0d2VlbigtMi4wLCAyLjApLFxuICAgICAgICBzd2F5UGhhc2U6IFBoYXNlci5NYXRoLkZsb2F0QmV0d2VlbigwLCBNYXRoLlBJICogMiksXG4gICAgICB9KTtcbiAgICB9XG4gICAgdGhpcy53b3JsZFJvb3QuYWRkKHRoaXMuZmdMYXllcik7XG4gIH1cblxuICBwcml2YXRlIGJ1aWxkQ29uZmV0dGlPdmVybGF5KCk6IHZvaWQge1xuICAgIHRoaXMuY29uZmV0dGlDb250YWluZXIgPSB0aGlzLmFkZC5jb250YWluZXIoMCwgMCk7XG4gICAgdGhpcy5jb25mZXR0aUNvbnRhaW5lci5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICB0aGlzLnVpUm9vdC5hZGQodGhpcy5jb25mZXR0aUNvbnRhaW5lcik7XG5cbiAgICBjb25zdCB3ID0gTWF0aC5tYXgoODAwLCB0aGlzLnNjYWxlLndpZHRoKTtcbiAgICBjb25zdCBoID0gTWF0aC5tYXgoNjAwLCB0aGlzLnNjYWxlLmhlaWdodCk7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCBDT05GRVRUSV9QT09MX1NJWkU7IGkrKykge1xuICAgICAgY29uc3QgaXNQZXRhbCA9IGkgJSAzID09PSAwO1xuICAgICAgY29uc3Qgc3AgPSB0aGlzLmFkZC5pbWFnZShcbiAgICAgICAgUGhhc2VyLk1hdGguQmV0d2VlbigwLCB3KSxcbiAgICAgICAgUGhhc2VyLk1hdGguQmV0d2VlbigtaCwgaCksXG4gICAgICAgIGlzUGV0YWwgPyAncGV0YWxfdGV4JyA6ICdjb25mZXR0aV90ZXgnXG4gICAgICApO1xuICAgICAgaWYgKCFpc1BldGFsKSB7XG4gICAgICAgIHNwLnNldFRpbnQoQ09ORkVUVElfQ09MT1JTW2kgJSBDT05GRVRUSV9DT0xPUlMubGVuZ3RoXSk7XG4gICAgICB9IGVsc2Uge1xuICAgICAgICBzcC5zZXRUaW50KGkgJSA2ID09PSAwID8gMHhmZmQ2ZTYgOiAweGZmYjNjYyk7XG4gICAgICB9XG4gICAgICBjb25zdCBiYXNlU2NhbGUgPSBpc1BldGFsXG4gICAgICAgID8gUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKDAuNjUsIDEuMTUpXG4gICAgICAgIDogUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKDAuNDUsIDAuODUpO1xuICAgICAgc3Auc2V0U2NhbGUoYmFzZVNjYWxlKTtcbiAgICAgIHNwLnNldEFscGhhKFBoYXNlci5NYXRoLkZsb2F0QmV0d2VlbigwLjc1LCAwLjk2KSk7XG4gICAgICB0aGlzLmNvbmZldHRpQ29udGFpbmVyLmFkZChzcCk7XG4gICAgICB0aGlzLmNvbmZldHRpUG9vbC5wdXNoKHtcbiAgICAgICAgc3ByaXRlOiBzcCxcbiAgICAgICAgdng6IFBoYXNlci5NYXRoLkZsb2F0QmV0d2VlbigtMzYsIDM2KSxcbiAgICAgICAgdnk6IFBoYXNlci5NYXRoLkZsb2F0QmV0d2Vlbig2OCwgMTUwKSxcbiAgICAgICAgcm90U3BlZWQ6IFBoYXNlci5NYXRoLkZsb2F0QmV0d2VlbigtNC4yLCA0LjIpLFxuICAgICAgICBzd2F5UGhhc2U6IFBoYXNlci5NYXRoLkZsb2F0QmV0d2VlbigwLCBNYXRoLlBJICogMiksXG4gICAgICAgIGZsdXR0ZXJTcGVlZDogUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKDQsIDkpLFxuICAgICAgICBiYXNlU2NhbGUsXG4gICAgICB9KTtcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIGRyYXdDb3VydE1hcmtpbmdzKCk6IHZvaWQge1xuICAgIGNvbnN0IGcgPSB0aGlzLmNvdXJ0TWFya2luZ3M7XG4gICAgZy5jbGVhcigpO1xuICAgIGNvbnN0IGxlZnRFZGdlID0gUExBWUVSX01JTl9YIC0gNDU7XG4gICAgY29uc3QgcmlnaHRFZGdlID0gQ1BVX01BWF9YICsgNDU7XG5cbiAgICAvLyBDb3VydCBiYXNlbGluZSBhY3Jvc3MgZXhwYW5kZWQgY291cnR5YXJkXG4gICAgZy5saW5lU3R5bGUoMywgMHhmZmYzZGMsIDAuNik7XG4gICAgZy5saW5lQmV0d2VlbihsZWZ0RWRnZSwgR1JPVU5EX1kgKyA2LCByaWdodEVkZ2UsIEdST1VORF9ZICsgNik7XG5cbiAgICAvLyBTdWJ0bGUgYmFzZWxpbmUgZW5kLXRpY2tzIGFuZCBkaXN0YW5jZSBtYXJrZXJzIHNvIGhvcml6b250YWwgcGFuIHJlYWRzIGNyaXNwbHlcbiAgICBnLmxpbmVTdHlsZSgyLjUsIDB4ZmZmM2RjLCAwLjQ4KTtcbiAgICBnLmxpbmVCZXR3ZWVuKGxlZnRFZGdlLCBHUk9VTkRfWSAtIDIsIGxlZnRFZGdlLCBHUk9VTkRfWSArIDE0KTtcbiAgICBnLmxpbmVCZXR3ZWVuKHJpZ2h0RWRnZSwgR1JPVU5EX1kgLSAyLCByaWdodEVkZ2UsIEdST1VORF9ZICsgMTQpO1xuICAgIGZvciAobGV0IGR4ID0gMjgwOyBkeCA8PSA4NDA7IGR4ICs9IDI4MCkge1xuICAgICAgZy5saW5lU3R5bGUoMiwgMHhmZmU4YzIsIDAuMzUpO1xuICAgICAgZy5saW5lQmV0d2VlbihDRU5URVJfWCAtIGR4LCBHUk9VTkRfWSArIDEsIENFTlRFUl9YIC0gZHgsIEdST1VORF9ZICsgMTEpO1xuICAgICAgZy5saW5lQmV0d2VlbihDRU5URVJfWCArIGR4LCBHUk9VTkRfWSArIDEsIENFTlRFUl9YICsgZHgsIEdST1VORF9ZICsgMTEpO1xuICAgIH1cblxuICAgIC8vIEZlc3RpdmUgcmVkLWFuZC13aGl0ZSBjZW50ZXIgbWFya2VyIHBvc3RcbiAgICBnLmZpbGxTdHlsZSgweGQ5MzgyOSwgMC44OCk7XG4gICAgZy5maWxsUm91bmRlZFJlY3QoQ0VOVEVSX1ggLSA2LCBHUk9VTkRfWSAtIDE0LCAxMiwgMjgsIDQpO1xuICAgIGcuZmlsbFN0eWxlKDB4ZmZmOGVjLCAwLjk1KTtcbiAgICBnLmZpbGxSZWN0KENFTlRFUl9YIC0gNiwgR1JPVU5EX1kgLSA0LCAxMiwgOCk7XG4gIH1cblxuICBwcml2YXRlIGJ1aWxkSHVkKCk6IHZvaWQge1xuICAgIHRoaXMuaHVkQ29udGFpbmVyID0gdGhpcy5hZGQuY29udGFpbmVyKDAsIDApO1xuICAgIHRoaXMudWlSb290LmFkZCh0aGlzLmh1ZENvbnRhaW5lcik7XG5cbiAgICB0aGlzLmh1ZEJnID0gdGhpcy5hZGQuZ3JhcGhpY3MoKTtcbiAgICB0aGlzLmh1ZENvbnRhaW5lci5hZGQodGhpcy5odWRCZyk7XG5cbiAgICB0aGlzLmh1ZFBsYXllclBvcnRyYWl0ID0gdGhpcy5hZGQuaW1hZ2UoMCwgMCwgJ3BsYXllcl9wb3J0cmFpdCcpO1xuICAgIHRoaXMuaHVkQ3B1UG9ydHJhaXQgPSB0aGlzLmFkZC5pbWFnZSgwLCAwLCAnY3B1X3BvcnRyYWl0Jyk7XG4gICAgdGhpcy5odWRQbGF5ZXJJbmtHZnggPSB0aGlzLmFkZC5ncmFwaGljcygpO1xuICAgIHRoaXMuaHVkQ3B1SW5rR2Z4ID0gdGhpcy5hZGQuZ3JhcGhpY3MoKTtcblxuICAgIHRoaXMuaHVkUGxheWVyTmFtZSA9IHRoaXMuYWRkXG4gICAgICAudGV4dCgwLCAwLCAnXHUzMDQyXHUzMDRCXHUzMDZEJywge1xuICAgICAgICBmb250RmFtaWx5OiBGT05UX1VJLFxuICAgICAgICBmb250U2l6ZTogJzE1cHgnLFxuICAgICAgICBmb250U3R5bGU6ICdib2xkJyxcbiAgICAgICAgY29sb3I6ICcjZmZlOGQ2JyxcbiAgICAgIH0pXG4gICAgICAuc2V0T3JpZ2luKDAsIDAuNSk7XG5cbiAgICB0aGlzLmh1ZENwdU5hbWUgPSB0aGlzLmFkZFxuICAgICAgLnRleHQoMCwgMCwgJ1x1MzA1OVx1MzA3Rlx1MzA4QycsIHtcbiAgICAgICAgZm9udEZhbWlseTogRk9OVF9VSSxcbiAgICAgICAgZm9udFNpemU6ICcxNXB4JyxcbiAgICAgICAgZm9udFN0eWxlOiAnYm9sZCcsXG4gICAgICAgIGNvbG9yOiAnI2U1ZGNmZicsXG4gICAgICB9KVxuICAgICAgLnNldE9yaWdpbigxLCAwLjUpO1xuXG4gICAgdGhpcy5odWRQbGF5ZXJTY29yZVRleHQgPSB0aGlzLmFkZFxuICAgICAgLnRleHQoMCwgMCwgJzAnLCB7XG4gICAgICAgIGZvbnRGYW1pbHk6IEZPTlRfRElTUExBWSxcbiAgICAgICAgZm9udFNpemU6ICczMHB4JyxcbiAgICAgICAgZm9udFN0eWxlOiAnYm9sZCcsXG4gICAgICAgIGNvbG9yOiAnI2ZmZGY4NScsXG4gICAgICAgIHN0cm9rZTogJyMzYzE0MTAnLFxuICAgICAgICBzdHJva2VUaGlja25lc3M6IDQsXG4gICAgICB9KVxuICAgICAgLnNldE9yaWdpbigwLjUpO1xuXG4gICAgdGhpcy5odWRDcHVTY29yZVRleHQgPSB0aGlzLmFkZFxuICAgICAgLnRleHQoMCwgMCwgJzAnLCB7XG4gICAgICAgIGZvbnRGYW1pbHk6IEZPTlRfRElTUExBWSxcbiAgICAgICAgZm9udFNpemU6ICczMHB4JyxcbiAgICAgICAgZm9udFN0eWxlOiAnYm9sZCcsXG4gICAgICAgIGNvbG9yOiAnI2ZmZGY4NScsXG4gICAgICAgIHN0cm9rZTogJyMxZTE2M2EnLFxuICAgICAgICBzdHJva2VUaGlja25lc3M6IDQsXG4gICAgICB9KVxuICAgICAgLnNldE9yaWdpbigwLjUpO1xuXG4gICAgdGhpcy5odWRSb3VuZFRleHQgPSB0aGlzLmFkZFxuICAgICAgLnRleHQoMCwgMCwgJ1x1N0IyQzFcdTYyMjYgLyBcdTUxNjg1XHU2MjI2Jywge1xuICAgICAgICBmb250RmFtaWx5OiBGT05UX1VJLFxuICAgICAgICBmb250U2l6ZTogJzE1cHgnLFxuICAgICAgICBmb250U3R5bGU6ICdib2xkJyxcbiAgICAgICAgY29sb3I6ICcjZmZmNmUzJyxcbiAgICAgIH0pXG4gICAgICAuc2V0T3JpZ2luKDAuNSk7XG5cbiAgICB0aGlzLmh1ZFJhbGx5VGV4dCA9IHRoaXMuYWRkXG4gICAgICAudGV4dCgwLCAwLCAnXHUzMEU5XHUzMEVBXHUzMEZDIDAnLCB7XG4gICAgICAgIGZvbnRGYW1pbHk6IEZPTlRfVUksXG4gICAgICAgIGZvbnRTaXplOiAnMTNweCcsXG4gICAgICAgIGNvbG9yOiAnI2ZmZDk5NicsXG4gICAgICB9KVxuICAgICAgLnNldE9yaWdpbigwLjUpO1xuXG4gICAgdGhpcy5odWRIaW50QmcgPSB0aGlzLmFkZC5ncmFwaGljcygpO1xuICAgIHRoaXMuaHVkSGludFRleHQgPSB0aGlzLmFkZFxuICAgICAgLnRleHQoMCwgMCwgJycsIHtcbiAgICAgICAgZm9udEZhbWlseTogRk9OVF9VSSxcbiAgICAgICAgZm9udFNpemU6ICcxNHB4JyxcbiAgICAgICAgY29sb3I6ICcjZmZmNmU4JyxcbiAgICAgICAgYWxpZ246ICdjZW50ZXInLFxuICAgICAgfSlcbiAgICAgIC5zZXRPcmlnaW4oMC41KTtcblxuICAgIHRoaXMuaHVkQ29udGFpbmVyLmFkZChbXG4gICAgICB0aGlzLmh1ZFBsYXllclBvcnRyYWl0LFxuICAgICAgdGhpcy5odWRQbGF5ZXJJbmtHZngsXG4gICAgICB0aGlzLmh1ZENwdVBvcnRyYWl0LFxuICAgICAgdGhpcy5odWRDcHVJbmtHZngsXG4gICAgICB0aGlzLmh1ZFBsYXllck5hbWUsXG4gICAgICB0aGlzLmh1ZENwdU5hbWUsXG4gICAgICB0aGlzLmh1ZFBsYXllclNjb3JlVGV4dCxcbiAgICAgIHRoaXMuaHVkQ3B1U2NvcmVUZXh0LFxuICAgICAgdGhpcy5odWRSb3VuZFRleHQsXG4gICAgICB0aGlzLmh1ZFJhbGx5VGV4dCxcbiAgICAgIHRoaXMuaHVkSGludEJnLFxuICAgICAgdGhpcy5odWRIaW50VGV4dCxcbiAgICBdKTtcblxuICAgIC8vIE9mZi1zY3JlZW4gQ1BVIGluZGljYXRvciBiYWRnZSAoc2hvd24gYXQgc2NyZWVuIGVkZ2Ugd2hlbiBTdW1pcmUgaXMgb3V0c2lkZSBjYW1lcmEgdmlldylcbiAgICB0aGlzLmNwdU9mZnNjcmVlbkNvbnRhaW5lciA9IHRoaXMuYWRkLmNvbnRhaW5lcigwLCAwKTtcbiAgICB0aGlzLmNwdU9mZnNjcmVlbkJnID0gdGhpcy5hZGQuZ3JhcGhpY3MoKTtcbiAgICB0aGlzLmNwdU9mZnNjcmVlbkJnLmZpbGxTdHlsZSgweDJkMTg0NCwgMC45KTtcbiAgICB0aGlzLmNwdU9mZnNjcmVlbkJnLmZpbGxDaXJjbGUoMCwgMCwgMjYpO1xuICAgIHRoaXMuY3B1T2Zmc2NyZWVuQmcubGluZVN0eWxlKDMsIDB4ZmZkOTdkLCAxKTtcbiAgICB0aGlzLmNwdU9mZnNjcmVlbkJnLnN0cm9rZUNpcmNsZSgwLCAwLCAyNik7XG4gICAgdGhpcy5jcHVPZmZzY3JlZW5Qb3J0cmFpdCA9IHRoaXMuYWRkLmltYWdlKDAsIDAsICdjcHVfcG9ydHJhaXQnKTtcbiAgICB0aGlzLmNwdU9mZnNjcmVlblBvcnRyYWl0LnNldERpc3BsYXlTaXplKDQ0LCA0NCk7XG4gICAgdGhpcy5jcHVPZmZzY3JlZW5BcnJvdyA9IHRoaXMuYWRkXG4gICAgICAudGV4dCgzMCwgMCwgJ1x1MjVCNicsIHtcbiAgICAgICAgZm9udEZhbWlseTogRk9OVF9VSSxcbiAgICAgICAgZm9udFNpemU6ICcxOHB4JyxcbiAgICAgICAgZm9udFN0eWxlOiAnYm9sZCcsXG4gICAgICAgIGNvbG9yOiAnI2ZmZTQ3YScsXG4gICAgICAgIHN0cm9rZTogJyMyZDE4NDQnLFxuICAgICAgICBzdHJva2VUaGlja25lc3M6IDQsXG4gICAgICB9KVxuICAgICAgLnNldE9yaWdpbigwLjUpO1xuICAgIHRoaXMuY3B1T2Zmc2NyZWVuTGFiZWwgPSB0aGlzLmFkZFxuICAgICAgLnRleHQoMCwgMzQsICdcdTMwNTlcdTMwN0ZcdTMwOEMnLCB7XG4gICAgICAgIGZvbnRGYW1pbHk6IEZPTlRfVUksXG4gICAgICAgIGZvbnRTaXplOiAnMTJweCcsXG4gICAgICAgIGZvbnRTdHlsZTogJ2JvbGQnLFxuICAgICAgICBjb2xvcjogJyNlZmU1ZmYnLFxuICAgICAgICBzdHJva2U6ICcjMjQxMjM2JyxcbiAgICAgICAgc3Ryb2tlVGhpY2tuZXNzOiA0LFxuICAgICAgfSlcbiAgICAgIC5zZXRPcmlnaW4oMC41KTtcbiAgICB0aGlzLmNwdU9mZnNjcmVlbkNvbnRhaW5lci5hZGQoW1xuICAgICAgdGhpcy5jcHVPZmZzY3JlZW5CZyxcbiAgICAgIHRoaXMuY3B1T2Zmc2NyZWVuUG9ydHJhaXQsXG4gICAgICB0aGlzLmNwdU9mZnNjcmVlbkFycm93LFxuICAgICAgdGhpcy5jcHVPZmZzY3JlZW5MYWJlbCxcbiAgICBdKTtcbiAgICB0aGlzLmNwdU9mZnNjcmVlbkNvbnRhaW5lci5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICB0aGlzLnVpUm9vdC5hZGQodGhpcy5jcHVPZmZzY3JlZW5Db250YWluZXIpO1xuXG4gICAgLy8gT2ZmLXNjcmVlbiBoaWdoLWxvYiBzaHV0dGxlY29jayBpbmRpY2F0b3IgKHRvcCBlZGdlKVxuICAgIHRoaXMuaGFuZU9mZnNjcmVlbkNvbnRhaW5lciA9IHRoaXMuYWRkLmNvbnRhaW5lcigwLCAwKTtcbiAgICB0aGlzLmhhbmVPZmZzY3JlZW5CZyA9IHRoaXMuYWRkLmdyYXBoaWNzKCk7XG4gICAgdGhpcy5oYW5lT2Zmc2NyZWVuQmcuZmlsbFN0eWxlKDB4M2ExODE0LCAwLjg2KTtcbiAgICB0aGlzLmhhbmVPZmZzY3JlZW5CZy5maWxsQ2lyY2xlKDAsIDAsIDE4KTtcbiAgICB0aGlzLmhhbmVPZmZzY3JlZW5CZy5saW5lU3R5bGUoMi41LCAweDhlZjBmZiwgMSk7XG4gICAgdGhpcy5oYW5lT2Zmc2NyZWVuQmcuc3Ryb2tlQ2lyY2xlKDAsIDAsIDE4KTtcbiAgICB0aGlzLmhhbmVPZmZzY3JlZW5JY29uID0gdGhpcy5hZGQuaW1hZ2UoMCwgMCwgJ2hhbmUnKTtcbiAgICB0aGlzLmhhbmVPZmZzY3JlZW5JY29uLnNldFNjYWxlKDAuMTEpO1xuICAgIHRoaXMuaGFuZU9mZnNjcmVlbkNvbnRhaW5lci5hZGQoW3RoaXMuaGFuZU9mZnNjcmVlbkJnLCB0aGlzLmhhbmVPZmZzY3JlZW5JY29uXSk7XG4gICAgdGhpcy5oYW5lT2Zmc2NyZWVuQ29udGFpbmVyLnNldFZpc2libGUoZmFsc2UpO1xuICAgIHRoaXMudWlSb290LmFkZCh0aGlzLmhhbmVPZmZzY3JlZW5Db250YWluZXIpO1xuXG4gICAgLy8gTXV0ZSB0b2dnbGUgYnV0dG9uICh0b3AtcmlnaHQpXG4gICAgdGhpcy5tdXRlQnRuQ29udGFpbmVyID0gdGhpcy5hZGQuY29udGFpbmVyKDAsIDApO1xuICAgIHRoaXMubXV0ZUJ0bkJnID0gdGhpcy5hZGQuZ3JhcGhpY3MoKTtcbiAgICB0aGlzLm11dGVCdG5UZXh0ID0gdGhpcy5hZGRcbiAgICAgIC50ZXh0KDAsIDAsICdcdTk3RjNPTicsIHtcbiAgICAgICAgZm9udEZhbWlseTogRk9OVF9VSSxcbiAgICAgICAgZm9udFNpemU6ICcxM3B4JyxcbiAgICAgICAgZm9udFN0eWxlOiAnYm9sZCcsXG4gICAgICAgIGNvbG9yOiAnI2ZmZThiOCcsXG4gICAgICB9KVxuICAgICAgLnNldE9yaWdpbigwLjUpO1xuICAgIHRoaXMubXV0ZUJ0bkNvbnRhaW5lci5hZGQoW3RoaXMubXV0ZUJ0bkJnLCB0aGlzLm11dGVCdG5UZXh0XSk7XG4gICAgdGhpcy51aVJvb3QuYWRkKHRoaXMubXV0ZUJ0bkNvbnRhaW5lcik7XG5cbiAgICAvLyBUb3VjaCBOb3JtYWwgU3dpbmcgQnV0dG9uIChib3R0b20tcmlnaHQpXG4gICAgdGhpcy50b3VjaFN3aW5nQ29udGFpbmVyID0gdGhpcy5hZGQuY29udGFpbmVyKDAsIDApO1xuICAgIHRoaXMudG91Y2hTd2luZ0JnID0gdGhpcy5hZGQuZ3JhcGhpY3MoKTtcbiAgICB0aGlzLnRvdWNoU3dpbmdUZXh0ID0gdGhpcy5hZGRcbiAgICAgIC50ZXh0KDAsIDAsICdcdTYyNTNcdTMwNjRcdUZGMDFcXG4oXHU5NTc3XHU2MkJDXHUzMDU3KScsIHtcbiAgICAgICAgZm9udEZhbWlseTogRk9OVF9ESVNQTEFZLFxuICAgICAgICBmb250U2l6ZTogJzE2cHgnLFxuICAgICAgICBmb250U3R5bGU6ICdib2xkJyxcbiAgICAgICAgY29sb3I6ICcjZmZmOWVlJyxcbiAgICAgICAgc3Ryb2tlOiAnIzVhMTYxMCcsXG4gICAgICAgIHN0cm9rZVRoaWNrbmVzczogNCxcbiAgICAgICAgYWxpZ246ICdjZW50ZXInLFxuICAgICAgfSlcbiAgICAgIC5zZXRPcmlnaW4oMC41KTtcbiAgICB0aGlzLnRvdWNoU3dpbmdDb250YWluZXIuYWRkKFt0aGlzLnRvdWNoU3dpbmdCZywgdGhpcy50b3VjaFN3aW5nVGV4dF0pO1xuICAgIHRoaXMudWlSb290LmFkZCh0aGlzLnRvdWNoU3dpbmdDb250YWluZXIpO1xuXG4gICAgLy8gVG91Y2ggVXBwZXIgTG9iIEJ1dHRvbiAobGVmdCBvZiBub3JtYWwgc3dpbmcgYnV0dG9uKVxuICAgIHRoaXMudG91Y2hVcHBlckNvbnRhaW5lciA9IHRoaXMuYWRkLmNvbnRhaW5lcigwLCAwKTtcbiAgICB0aGlzLnRvdWNoVXBwZXJCZyA9IHRoaXMuYWRkLmdyYXBoaWNzKCk7XG4gICAgdGhpcy50b3VjaFVwcGVyVGV4dCA9IHRoaXMuYWRkXG4gICAgICAudGV4dCgwLCAwLCAnXHUzMDU5XHUzMDRGXHUzMDQ0XFxuXHU0RTBBXHUzMDUyJywge1xuICAgICAgICBmb250RmFtaWx5OiBGT05UX0RJU1BMQVksXG4gICAgICAgIGZvbnRTaXplOiAnMTVweCcsXG4gICAgICAgIGZvbnRTdHlsZTogJ2JvbGQnLFxuICAgICAgICBjb2xvcjogJyNlZWY5ZmYnLFxuICAgICAgICBzdHJva2U6ICcjMTYzNDRhJyxcbiAgICAgICAgc3Ryb2tlVGhpY2tuZXNzOiA0LFxuICAgICAgICBhbGlnbjogJ2NlbnRlcicsXG4gICAgICB9KVxuICAgICAgLnNldE9yaWdpbigwLjUpO1xuICAgIHRoaXMudG91Y2hVcHBlckNvbnRhaW5lci5hZGQoW3RoaXMudG91Y2hVcHBlckJnLCB0aGlzLnRvdWNoVXBwZXJUZXh0XSk7XG4gICAgdGhpcy51aVJvb3QuYWRkKHRoaXMudG91Y2hVcHBlckNvbnRhaW5lcik7XG5cbiAgICAvLyBQb2ludGVyIGNsaWNrcyBvbiBIVUQgJiBvdmVybGF5IGJ1dHRvbnNcbiAgICB0aGlzLmlucHV0Lm9uKCdwb2ludGVyZG93bicsIChwOiBQaGFzZXIuSW5wdXQuUG9pbnRlcikgPT4ge1xuICAgICAgaWYgKHRoaXMubXV0ZUJ0blJlY3QuY29udGFpbnMocC54LCBwLnkpKSB7XG4gICAgICAgIHRoaXMuYXVkaW8udW5sb2NrKCk7XG4gICAgICAgIGNvbnN0IG11dGVkID0gdGhpcy5hdWRpby50b2dnbGVNdXRlKCk7XG4gICAgICAgIHRoaXMubXV0ZUJ0blRleHQuc2V0VGV4dChtdXRlZCA/ICdcdTk3RjNPRkYnIDogJ1x1OTdGM09OJyk7XG4gICAgICAgIHJldHVybjtcbiAgICAgIH1cblxuICAgICAgaWYgKHRoaXMuc2NyZWVuID09PSAncGxheWluZycgJiYgdGhpcy50b3VjaFN3aW5nQ29udGFpbmVyLnZpc2libGUpIHtcbiAgICAgICAgaWYgKHRoaXMudG91Y2hTd2luZ1JlY3QuY29udGFpbnMocC54LCBwLnkpKSB7XG4gICAgICAgICAgdGhpcy50b3VjaFN3aW5nUG9pbnRlcklkID0gcC5pZDtcbiAgICAgICAgICB0aGlzLmlucHV0TWdyLnN0YXJ0VG91Y2hCdXR0b25Ib2xkKCdub3JtYWwnKTtcbiAgICAgICAgICByZXR1cm47XG4gICAgICAgIH1cbiAgICAgICAgaWYgKHRoaXMudG91Y2hVcHBlclJlY3QuY29udGFpbnMocC54LCBwLnkpKSB7XG4gICAgICAgICAgdGhpcy50b3VjaFVwcGVyUG9pbnRlcklkID0gcC5pZDtcbiAgICAgICAgICB0aGlzLmlucHV0TWdyLnN0YXJ0VG91Y2hCdXR0b25Ib2xkKCd1cHBlcicpO1xuICAgICAgICAgIHJldHVybjtcbiAgICAgICAgfVxuICAgICAgfVxuXG4gICAgICBpZiAodGhpcy5zY3JlZW4gPT09ICd0aXRsZScpIHtcbiAgICAgICAgZm9yIChjb25zdCBkaWZmIG9mIERJRkZJQ1VMVFlfT1JERVIpIHtcbiAgICAgICAgICBpZiAodGhpcy50aXRsZURpZmZCdG5SZWN0c1tkaWZmXS5jb250YWlucyhwLngsIHAueSkpIHtcbiAgICAgICAgICAgIHRoaXMuYXVkaW8udW5sb2NrKCk7XG4gICAgICAgICAgICB0aGlzLnNldERpZmZpY3VsdHkoZGlmZik7XG4gICAgICAgICAgICB0aGlzLmF1ZGlvLnBsYXlVaUNsaWNrKCk7XG4gICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgfVxuICAgICAgICB9XG4gICAgICAgIGlmICh0aGlzLnRpdGxlU3RhcnRCdG5SZWN0LmNvbnRhaW5zKHAueCwgcC55KSkge1xuICAgICAgICAgIHRoaXMuYXVkaW8udW5sb2NrKCk7XG4gICAgICAgICAgdGhpcy5hdWRpby5wbGF5VWlDbGljaygpO1xuICAgICAgICAgIHRoaXMuc3RhcnRNYXRjaCgpO1xuICAgICAgICAgIHJldHVybjtcbiAgICAgICAgfVxuICAgICAgfVxuXG4gICAgICBpZiAodGhpcy5zY3JlZW4gPT09ICdnYW1lb3ZlcicpIHtcbiAgICAgICAgaWYgKHRoaXMucmVzdWx0UmVwbGF5QnRuUmVjdC5jb250YWlucyhwLngsIHAueSkpIHtcbiAgICAgICAgICB0aGlzLmF1ZGlvLnVubG9jaygpO1xuICAgICAgICAgIHRoaXMuYXVkaW8ucGxheVVpQ2xpY2soKTtcbiAgICAgICAgICB0aGlzLnN0YXJ0TWF0Y2goKTtcbiAgICAgICAgICByZXR1cm47XG4gICAgICAgIH1cbiAgICAgICAgaWYgKHRoaXMucmVzdWx0VGl0bGVCdG5SZWN0LmNvbnRhaW5zKHAueCwgcC55KSkge1xuICAgICAgICAgIHRoaXMuYXVkaW8udW5sb2NrKCk7XG4gICAgICAgICAgdGhpcy5hdWRpby5wbGF5VWlDbGljaygpO1xuICAgICAgICAgIHRoaXMuc2V0U2NyZWVuKCd0aXRsZScpO1xuICAgICAgICAgIHJldHVybjtcbiAgICAgICAgfVxuICAgICAgfVxuXG4gICAgICBpZiAodGhpcy5zY3JlZW4gPT09ICdjZWxlYnJhdGlvbicgJiYgdGhpcy5jZWxlYnJhdGlvblRpbWVyID49IDAuNzUpIHtcbiAgICAgICAgdGhpcy5hdWRpby5wbGF5VWlDbGljaygpO1xuICAgICAgICB0aGlzLmVudGVyR2FtZU92ZXJTY3JlZW4oKTtcbiAgICAgICAgcmV0dXJuO1xuICAgICAgfVxuXG4gICAgICBpZiAodGhpcy5zY3JlZW4gPT09ICdwZW5hbHR5JyAmJiB0aGlzLnBlbmFsdHlEb25lKSB7XG4gICAgICAgIHRoaXMuYXVkaW8ucGxheVVpQ2xpY2soKTtcbiAgICAgICAgdGhpcy5hZHZhbmNlQWZ0ZXJQZW5hbHR5KCk7XG4gICAgICB9XG4gICAgfSk7XG5cbiAgICB0aGlzLmlucHV0Lm9uKCdwb2ludGVydXAnLCAocDogUGhhc2VyLklucHV0LlBvaW50ZXIpID0+IHtcbiAgICAgIGlmICh0aGlzLnRvdWNoU3dpbmdQb2ludGVySWQgPT09IHAuaWQpIHtcbiAgICAgICAgdGhpcy50b3VjaFN3aW5nUG9pbnRlcklkID0gbnVsbDtcbiAgICAgICAgdGhpcy5pbnB1dE1nci5lbmRUb3VjaEJ1dHRvbkhvbGQoJ25vcm1hbCcpO1xuICAgICAgfVxuICAgICAgaWYgKHRoaXMudG91Y2hVcHBlclBvaW50ZXJJZCA9PT0gcC5pZCkge1xuICAgICAgICB0aGlzLnRvdWNoVXBwZXJQb2ludGVySWQgPSBudWxsO1xuICAgICAgICB0aGlzLmlucHV0TWdyLmVuZFRvdWNoQnV0dG9uSG9sZCgndXBwZXInKTtcbiAgICAgIH1cbiAgICB9KTtcbiAgfVxuXG4gIHByaXZhdGUgYnVpbGRCYW5uZXIoKTogdm9pZCB7XG4gICAgdGhpcy5iYW5uZXJDb250YWluZXIgPSB0aGlzLmFkZC5jb250YWluZXIoMCwgMCk7XG4gICAgdGhpcy5iYW5uZXJCZyA9IHRoaXMuYWRkLmdyYXBoaWNzKCk7XG4gICAgdGhpcy5iYW5uZXJUZXh0ID0gdGhpcy5hZGRcbiAgICAgIC50ZXh0KDAsIDAsICcnLCB7XG4gICAgICAgIGZvbnRGYW1pbHk6IEZPTlRfRElTUExBWSxcbiAgICAgICAgZm9udFNpemU6ICczNnB4JyxcbiAgICAgICAgZm9udFN0eWxlOiAnYm9sZCcsXG4gICAgICAgIGNvbG9yOiAnI2ZmZjllZCcsXG4gICAgICAgIHN0cm9rZTogJyM1ZTE0MTAnLFxuICAgICAgICBzdHJva2VUaGlja25lc3M6IDYsXG4gICAgICAgIGFsaWduOiAnY2VudGVyJyxcbiAgICAgIH0pXG4gICAgICAuc2V0T3JpZ2luKDAuNSk7XG4gICAgdGhpcy5iYW5uZXJDb250YWluZXIuYWRkKFt0aGlzLmJhbm5lckJnLCB0aGlzLmJhbm5lclRleHRdKTtcbiAgICB0aGlzLmJhbm5lckNvbnRhaW5lci5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICB0aGlzLnVpUm9vdC5hZGQodGhpcy5iYW5uZXJDb250YWluZXIpO1xuICB9XG5cbiAgcHJpdmF0ZSBidWlsZFRpdGxlT3ZlcmxheSgpOiB2b2lkIHtcbiAgICB0aGlzLnRpdGxlQ29udGFpbmVyID0gdGhpcy5hZGQuY29udGFpbmVyKDAsIDApO1xuICAgIHRoaXMudWlSb290LmFkZCh0aGlzLnRpdGxlQ29udGFpbmVyKTtcbiAgfVxuXG4gIHB1YmxpYyBzZXREaWZmaWN1bHR5KGRpZmY6IERpZmZpY3VsdHkpOiB2b2lkIHtcbiAgICBpZiAodGhpcy5kaWZmaWN1bHR5ID09PSBkaWZmKSByZXR1cm47XG4gICAgdGhpcy5kaWZmaWN1bHR5ID0gZGlmZjtcbiAgICBpZiAodGhpcy5zY3JlZW4gPT09ICd0aXRsZScpIHtcbiAgICAgIHRoaXMucmVidWlsZFRpdGxlT3ZlcmxheSh0aGlzLnNjYWxlLndpZHRoLCB0aGlzLnNjYWxlLmhlaWdodCk7XG4gICAgfVxuICAgIHRoaXMudXBkYXRlSHVkVGV4dHMoKTtcbiAgfVxuXG4gIHByaXZhdGUgcmVidWlsZFRpdGxlT3ZlcmxheSh3OiBudW1iZXIsIGg6IG51bWJlcik6IHZvaWQge1xuICAgIGNvbnN0IHJ3ID0gTWF0aC5yb3VuZCh3KTtcbiAgICBjb25zdCByaCA9IE1hdGgucm91bmQoaCk7XG4gICAgY29uc3QgbGF5b3V0S2V5ID0gYCR7cnd9eCR7cmh9OiR7dGhpcy5kaWZmaWN1bHR5fWA7XG4gICAgaWYgKHRoaXMubGFzdFRpdGxlTGF5b3V0S2V5ID09PSBsYXlvdXRLZXkgJiYgdGhpcy50aXRsZUNvbnRhaW5lci5sZW5ndGggPiAwKSB7XG4gICAgICByZXR1cm47XG4gICAgfVxuICAgIHRoaXMubGFzdFRpdGxlTGF5b3V0S2V5ID0gbGF5b3V0S2V5O1xuICAgIHRoaXMudGl0bGVDb250YWluZXIucmVtb3ZlQWxsKHRydWUpO1xuICAgIGNvbnN0IGlzTmFycm93ID0gcncgPCA1NjA7XG4gICAgY29uc3QgaXNTaG9ydCA9IHJoIDwgNDgwO1xuXG4gICAgY29uc3QgYmFja2Ryb3AgPSB0aGlzLmFkZC5ncmFwaGljcygpO1xuICAgIGJhY2tkcm9wLmZpbGxTdHlsZSgweDFmMGUwYSwgMC4zNik7XG4gICAgYmFja2Ryb3AuZmlsbFJlY3QoMCwgMCwgcncsIHJoKTtcbiAgICB0aGlzLnRpdGxlQ29udGFpbmVyLmFkZChiYWNrZHJvcCk7XG5cbiAgICBjb25zdCBjYXJkVyA9IE1hdGgucm91bmQoTWF0aC5taW4ocncgLSAyOCwgaXNOYXJyb3cgPyAzNjQgOiA1OTApKTtcbiAgICBjb25zdCBjYXJkSCA9IE1hdGgucm91bmQoaXNTaG9ydCA/IE1hdGgubWluKHJoIC0gMTgsIDM2MCkgOiBpc05hcnJvdyA/IDQ3MCA6IDQ0OCk7XG4gICAgY29uc3QgY3ggPSBNYXRoLnJvdW5kKHJ3IC8gMik7XG4gICAgY29uc3QgY3kgPSBNYXRoLnJvdW5kKHJoIC8gMik7XG4gICAgY29uc3QgdG9wWSA9IE1hdGgucm91bmQoY3kgLSBjYXJkSCAvIDIpO1xuXG4gICAgY29uc3QgY2FyZCA9IHRoaXMuYWRkLmdyYXBoaWNzKCk7XG4gICAgY2FyZC5maWxsU3R5bGUoMHgzYTE0MTEsIDAuOTMpO1xuICAgIGNhcmQuZmlsbFJvdW5kZWRSZWN0KGN4IC0gY2FyZFcgLyAyLCB0b3BZLCBjYXJkVywgY2FyZEgsIDIwKTtcbiAgICBjYXJkLmxpbmVTdHlsZSg0LCAweGU4Yjk1NCwgMSk7XG4gICAgY2FyZC5zdHJva2VSb3VuZGVkUmVjdChjeCAtIGNhcmRXIC8gMiwgdG9wWSwgY2FyZFcsIGNhcmRILCAyMCk7XG4gICAgY2FyZC5saW5lU3R5bGUoMS41LCAweGZmZjBjOCwgMC40NSk7XG4gICAgY2FyZC5zdHJva2VSb3VuZGVkUmVjdChjeCAtIGNhcmRXIC8gMiArIDgsIHRvcFkgKyA4LCBjYXJkVyAtIDE2LCBjYXJkSCAtIDE2LCAxNCk7XG4gICAgdGhpcy50aXRsZUNvbnRhaW5lci5hZGQoY2FyZCk7XG5cbiAgICBjb25zdCBiYWRnZVkgPSB0b3BZICsgKGlzU2hvcnQgPyAyMiA6IDMwKTtcbiAgICBjb25zdCBiYWRnZSA9IHRoaXMuYWRkXG4gICAgICAudGV4dChjeCwgYmFkZ2VZLCAnXHVEODNDXHVERjhEIFx1MzA0QVx1NkI2M1x1NjcwOCBcdTRFOTRcdTY3MkNcdTUyRERcdThDQTAgXHVEODNDXHVERjhEJywge1xuICAgICAgICBmb250RmFtaWx5OiBGT05UX1VJLFxuICAgICAgICBmb250U2l6ZTogaXNTaG9ydCA/ICcxM3B4JyA6ICcxNXB4JyxcbiAgICAgICAgZm9udFN0eWxlOiAnYm9sZCcsXG4gICAgICAgIGNvbG9yOiAnI2ZmZDk3ZCcsXG4gICAgICB9KVxuICAgICAgLnNldE9yaWdpbigwLjUpO1xuXG4gICAgY29uc3QgdGl0bGVTaXplID0gaXNOYXJyb3cgPyAnMzBweCcgOiBpc1Nob3J0ID8gJzMycHgnIDogJzQycHgnO1xuICAgIGNvbnN0IHRpdGxlVGV4dCA9IHRoaXMuYWRkXG4gICAgICAudGV4dChjeCwgYmFkZ2VZICsgKGlzU2hvcnQgPyAzMiA6IDQ0KSwgJ1x1NjVCMFx1NjYyNVx1RkYwMVx1NThBOFx1NTg1N1x1MzA4QVx1N0ZCRFx1NUI1MFx1Njc3RicsIHtcbiAgICAgICAgZm9udEZhbWlseTogRk9OVF9ESVNQTEFZLFxuICAgICAgICBmb250U2l6ZTogdGl0bGVTaXplLFxuICAgICAgICBmb250U3R5bGU6ICdib2xkJyxcbiAgICAgICAgY29sb3I6ICcjZmZmOWVkJyxcbiAgICAgICAgc3Ryb2tlOiAnIzhhMWMxNCcsXG4gICAgICAgIHN0cm9rZVRoaWNrbmVzczogNixcbiAgICAgIH0pXG4gICAgICAuc2V0T3JpZ2luKDAuNSk7XG5cbiAgICBjb25zdCBzdWJUZXh0ID0gdGhpcy5hZGRcbiAgICAgIC50ZXh0KFxuICAgICAgICBjeCxcbiAgICAgICAgYmFkZ2VZICsgKGlzU2hvcnQgPyA2NCA6IDg4KSxcbiAgICAgICAgJ1x1N0ZCRFx1MzA5Mlx1NjI1M1x1MzA2MVx1OEZENFx1MzA1N1x1MzA2Nlx1RkYxNVx1NjcyQ1x1NTJERFx1OENBMFx1RkYwMVx1OENBMFx1MzA1MVx1MzA4Qlx1MzA2OFx1OTg1NFx1MzA2Qlx1NThBOFx1MzA2N1x1ODQzRFx1NjZGOFx1MzA0RFx1RkYwMVx1RkYxRicsXG4gICAgICAgIHtcbiAgICAgICAgICBmb250RmFtaWx5OiBGT05UX1VJLFxuICAgICAgICAgIGZvbnRTaXplOiBpc05hcnJvdyA/ICcxM3B4JyA6ICcxNXB4JyxcbiAgICAgICAgICBjb2xvcjogJyNmZmU5Y2MnLFxuICAgICAgICAgIGFsaWduOiAnY2VudGVyJyxcbiAgICAgICAgfVxuICAgICAgKVxuICAgICAgLnNldE9yaWdpbigwLjUpO1xuXG4gICAgdGhpcy50aXRsZUNvbnRhaW5lci5hZGQoW2JhZGdlLCB0aXRsZVRleHQsIHN1YlRleHRdKTtcblxuICAgIC8vIDMtdGllciBEaWZmaWN1bHR5IFNlbGVjdG9yIGFib3ZlIFN0YXJ0IENUQVxuICAgIGNvbnN0IGRpZmZMYWJlbFkgPSBiYWRnZVkgKyAoaXNTaG9ydCA/IDkyIDogMTI0KTtcbiAgICBjb25zdCBkaWZmSGVhZGVyID0gdGhpcy5hZGRcbiAgICAgIC50ZXh0KGN4LCBkaWZmTGFiZWxZLCBgXHU5NkUzXHU2NjEzXHU1RUE2XHVGRjFBJHtESUZGSUNVTFRZX0NPTkZJR1NbdGhpcy5kaWZmaWN1bHR5XS5kZXNjfWAsIHtcbiAgICAgICAgZm9udEZhbWlseTogRk9OVF9VSSxcbiAgICAgICAgZm9udFNpemU6IGlzU2hvcnQgPyAnMTJweCcgOiAnMTRweCcsXG4gICAgICAgIGZvbnRTdHlsZTogJ2JvbGQnLFxuICAgICAgICBjb2xvcjogJyNmZmRmOGEnLFxuICAgICAgfSlcbiAgICAgIC5zZXRPcmlnaW4oMC41KTtcbiAgICB0aGlzLnRpdGxlQ29udGFpbmVyLmFkZChkaWZmSGVhZGVyKTtcblxuICAgIGNvbnN0IGRpZmZCdG5HYXAgPSBpc05hcnJvdyA/IDggOiAxNDtcbiAgICBjb25zdCBkaWZmVG90YWxXID0gTWF0aC5taW4oY2FyZFcgLSA0NCwgaXNOYXJyb3cgPyAzMjAgOiA0MjApO1xuICAgIGNvbnN0IGRpZmZCdG5XID0gKGRpZmZUb3RhbFcgLSBkaWZmQnRuR2FwICogMikgLyAzO1xuICAgIGNvbnN0IGRpZmZCdG5IID0gaXNTaG9ydCA/IDM4IDogNDQ7XG4gICAgY29uc3QgZGlmZkJ0blkgPSBkaWZmTGFiZWxZICsgKGlzU2hvcnQgPyAzMiA6IDM4KTtcblxuICAgIGNvbnN0IGRpZmZHZnggPSB0aGlzLmFkZC5ncmFwaGljcygpO1xuICAgIHRoaXMudGl0bGVDb250YWluZXIuYWRkKGRpZmZHZngpO1xuXG4gICAgRElGRklDVUxUWV9PUkRFUi5mb3JFYWNoKChkaWZmLCBpZHgpID0+IHtcbiAgICAgIGNvbnN0IGNmZyA9IERJRkZJQ1VMVFlfQ09ORklHU1tkaWZmXTtcbiAgICAgIGNvbnN0IGJ4ID0gY3ggLSBkaWZmVG90YWxXIC8gMiArIGlkeCAqIChkaWZmQnRuVyArIGRpZmZCdG5HYXApICsgZGlmZkJ0blcgLyAyO1xuICAgICAgY29uc3Qgc2VsZWN0ZWQgPSB0aGlzLmRpZmZpY3VsdHkgPT09IGRpZmY7XG5cbiAgICAgIHRoaXMudGl0bGVEaWZmQnRuUmVjdHNbZGlmZl0uc2V0VG8oYnggLSBkaWZmQnRuVyAvIDIsIGRpZmZCdG5ZIC0gZGlmZkJ0bkggLyAyLCBkaWZmQnRuVywgZGlmZkJ0bkgpO1xuXG4gICAgICBpZiAoc2VsZWN0ZWQpIHtcbiAgICAgICAgY29uc3QgZmlsbENvbCA9IGRpZmYgPT09ICdlYXN5JyA/IDB4MmU4YjU3IDogZGlmZiA9PT0gJ25vcm1hbCcgPyAweGQ5NmIxZiA6IDB4YjgxZDI0O1xuICAgICAgICBkaWZmR2Z4LmZpbGxTdHlsZShmaWxsQ29sLCAxKTtcbiAgICAgICAgZGlmZkdmeC5maWxsUm91bmRlZFJlY3QoYnggLSBkaWZmQnRuVyAvIDIsIGRpZmZCdG5ZIC0gZGlmZkJ0bkggLyAyLCBkaWZmQnRuVywgZGlmZkJ0bkgsIDEwKTtcbiAgICAgICAgZGlmZkdmeC5saW5lU3R5bGUoMywgMHhmZmU0ODQsIDEpO1xuICAgICAgICBkaWZmR2Z4LnN0cm9rZVJvdW5kZWRSZWN0KGJ4IC0gZGlmZkJ0blcgLyAyLCBkaWZmQnRuWSAtIGRpZmZCdG5IIC8gMiwgZGlmZkJ0blcsIGRpZmZCdG5ILCAxMCk7XG4gICAgICB9IGVsc2Uge1xuICAgICAgICBkaWZmR2Z4LmZpbGxTdHlsZSgweDI2MGQwYiwgMC44NSk7XG4gICAgICAgIGRpZmZHZnguZmlsbFJvdW5kZWRSZWN0KGJ4IC0gZGlmZkJ0blcgLyAyLCBkaWZmQnRuWSAtIGRpZmZCdG5IIC8gMiwgZGlmZkJ0blcsIGRpZmZCdG5ILCAxMCk7XG4gICAgICAgIGRpZmZHZngubGluZVN0eWxlKDEuNSwgMHhhODgyNDYsIDAuNyk7XG4gICAgICAgIGRpZmZHZnguc3Ryb2tlUm91bmRlZFJlY3QoYnggLSBkaWZmQnRuVyAvIDIsIGRpZmZCdG5ZIC0gZGlmZkJ0bkggLyAyLCBkaWZmQnRuVywgZGlmZkJ0bkgsIDEwKTtcbiAgICAgIH1cblxuICAgICAgY29uc3QgbGJsID0gdGhpcy5hZGRcbiAgICAgICAgLnRleHQoYngsIGRpZmZCdG5ZLCBjZmcubGFiZWwsIHtcbiAgICAgICAgICBmb250RmFtaWx5OiBGT05UX1VJLFxuICAgICAgICAgIGZvbnRTaXplOiBpc05hcnJvdyA/ICcxNHB4JyA6ICcxNnB4JyxcbiAgICAgICAgICBmb250U3R5bGU6ICdib2xkJyxcbiAgICAgICAgICBjb2xvcjogc2VsZWN0ZWQgPyAnI2ZmZmRmNScgOiAnI2NjYjI5NicsXG4gICAgICAgIH0pXG4gICAgICAgIC5zZXRPcmlnaW4oMC41KTtcbiAgICAgIHRoaXMudGl0bGVDb250YWluZXIuYWRkKGxibCk7XG4gICAgfSk7XG5cbiAgICAvLyBTdGFydCBDVEEgYnV0dG9uXG4gICAgY29uc3QgYnRuVyA9IE1hdGgubWluKGNhcmRXIC0gNTYsIDI2MCk7XG4gICAgY29uc3QgYnRuSCA9IGlzU2hvcnQgPyA0OCA6IDU4O1xuICAgIGNvbnN0IGJ0blkgPSBkaWZmQnRuWSArIChpc1Nob3J0ID8gNTYgOiA2OCk7XG4gICAgdGhpcy50aXRsZVN0YXJ0QnRuUmVjdC5zZXRUbyhjeCAtIGJ0blcgLyAyLCBidG5ZIC0gYnRuSCAvIDIsIGJ0blcsIGJ0bkgpO1xuXG4gICAgY29uc3QgYnRuR2Z4ID0gdGhpcy5hZGQuZ3JhcGhpY3MoKTtcbiAgICBidG5HZnguZmlsbFN0eWxlKDB4ZDkzODI5LCAxKTtcbiAgICBidG5HZnguZmlsbFJvdW5kZWRSZWN0KGN4IC0gYnRuVyAvIDIsIGJ0blkgLSBidG5IIC8gMiwgYnRuVywgYnRuSCwgMTQpO1xuICAgIGJ0bkdmeC5saW5lU3R5bGUoMywgMHhmZmUwOGEsIDEpO1xuICAgIGJ0bkdmeC5zdHJva2VSb3VuZGVkUmVjdChjeCAtIGJ0blcgLyAyLCBidG5ZIC0gYnRuSCAvIDIsIGJ0blcsIGJ0bkgsIDE0KTtcblxuICAgIGNvbnN0IGJ0bkxhYmVsID0gdGhpcy5hZGRcbiAgICAgIC50ZXh0KGN4LCBidG5ZLCAnXHU1MkREXHU4Q0EwXHU5NThCXHU1OUNCXHVGRjAxJywge1xuICAgICAgICBmb250RmFtaWx5OiBGT05UX0RJU1BMQVksXG4gICAgICAgIGZvbnRTaXplOiBpc1Nob3J0ID8gJzIzcHgnIDogJzI3cHgnLFxuICAgICAgICBmb250U3R5bGU6ICdib2xkJyxcbiAgICAgICAgY29sb3I6ICcjZmZmZGY3JyxcbiAgICAgICAgc3Ryb2tlOiAnIzVlMTIwZCcsXG4gICAgICAgIHN0cm9rZVRoaWNrbmVzczogNCxcbiAgICAgIH0pXG4gICAgICAuc2V0T3JpZ2luKDAuNSk7XG5cbiAgICAvLyBNdWx0aS1pbnB1dCBjb250cm9sIGd1aWRlIGluY2x1ZGluZyByaWdodC1jbGljayB1cHBlciAmIGNoYXJnZVxuICAgIGNvbnN0IGd1aWRlWSA9IHRvcFkgKyBjYXJkSCAtIChpc1Nob3J0ID8gMzQgOiA0Nik7XG4gICAgY29uc3QgZ3VpZGVUZXh0ID0gdGhpcy5hZGRcbiAgICAgIC50ZXh0KFxuICAgICAgICBjeCxcbiAgICAgICAgZ3VpZGVZLFxuICAgICAgICBpc05hcnJvd1xuICAgICAgICAgID8gJ1x1OTU3N1x1NjJCQ1x1MzA1N1x1MzA2N1x1NTI5Qlx1MzBDMVx1MzBFM1x1MzBGQ1x1MzBCOFx1RkYwMSBcdTVERTZcdUZGMUFcdTZBMkFcdTYzMkZcdTMwOEEgXHVGRjBGIFx1NTNGM1x1MzBGQlx1NEUwQVx1MzBCOVx1MzBFRlx1MzBBNFx1MzBEN1x1RkYxQVx1MzA1OVx1MzA0Rlx1MzA0NFx1NEUwQVx1MzA1Mlxcblx1MzBCRlx1MzBDM1x1MzBDMVx1MzBGQlx1MzBERVx1MzBBNlx1MzBCOVx1MzBGQlx1MzBBRFx1MzBGQ1x1MzBEQ1x1MzBGQ1x1MzBDOVx1MzBGQlx1MzBCM1x1MzBGM1x1MzBDOFx1MzBFRFx1MzBGQ1x1MzBFOVx1MzBGQ1x1NUJGRVx1NUZEQydcbiAgICAgICAgICA6ICdcdTVERTZcdTMwQUZcdTMwRUFcdTMwQzNcdTMwQUYgLyBTcGFjZVx1RkYxQVx1NkEyQVx1NjMyRlx1MzA4QVx1MzAwMFx1RkY1Q1x1MzAwMFx1NTNGM1x1MzBBRlx1MzBFQVx1MzBDM1x1MzBBRiAvIFhcdTMwRkJTaGlmdFx1RkYxQVx1NEUwQlx1MzA0Qlx1MzA4OVx1MzA1OVx1MzA0Rlx1MzA0NFx1NEUwQVx1MzA1Mlxcblx1MzBEQ1x1MzBCRlx1MzBGM1x1OTU3N1x1NjJCQ1x1MzA1N1x1MzA2N1x1MzBEMVx1MzBFRlx1MzBGQ1x1MzBDMVx1MzBFM1x1MzBGQ1x1MzBCOFx1RkYwMVx1MzAwMFx1NzlGQlx1NTJENVx1RkYxQVx1MzBERVx1MzBBNlx1MzBCOSAvIFx1MjE5MFx1MjE5Mlx1MzBGQkFEIC8gXHUzMEJGXHUzMEMzXHUzMEMxIC8gXHUzMEQxXHUzMEMzXHUzMEM5JyxcbiAgICAgICAge1xuICAgICAgICAgIGZvbnRGYW1pbHk6IEZPTlRfVUksXG4gICAgICAgICAgZm9udFNpemU6IGlzTmFycm93ID8gJzExcHgnIDogJzEyLjVweCcsXG4gICAgICAgICAgY29sb3I6ICcjZjVkOWI1JyxcbiAgICAgICAgICBhbGlnbjogJ2NlbnRlcicsXG4gICAgICAgICAgbGluZVNwYWNpbmc6IDUsXG4gICAgICAgIH1cbiAgICAgIClcbiAgICAgIC5zZXRPcmlnaW4oMC41KTtcblxuICAgIHRoaXMudGl0bGVDb250YWluZXIuYWRkKFtidG5HZngsIGJ0bkxhYmVsLCBndWlkZVRleHRdKTtcbiAgfVxuXG4gIHByaXZhdGUgYnVpbGRQZW5hbHR5T3ZlcmxheSgpOiB2b2lkIHtcbiAgICB0aGlzLnBlbmFsdHlDb250YWluZXIgPSB0aGlzLmFkZC5jb250YWluZXIoMCwgMCk7XG4gICAgdGhpcy5wZW5hbHR5Q29udGFpbmVyLnNldFZpc2libGUoZmFsc2UpO1xuICAgIHRoaXMudWlSb290LmFkZCh0aGlzLnBlbmFsdHlDb250YWluZXIpO1xuICB9XG5cbiAgcHJpdmF0ZSByZWJ1aWxkUGVuYWx0eU92ZXJsYXkodzogbnVtYmVyLCBoOiBudW1iZXIpOiB2b2lkIHtcbiAgICB0aGlzLnBlbmFsdHlDb250YWluZXIucmVtb3ZlQWxsKHRydWUpO1xuICAgIGNvbnN0IGlzU2hvcnQgPSBoIDwgNDQwO1xuICAgIGNvbnN0IGlzTmFycm93ID0gdyA8IDUyMDtcblxuICAgIGNvbnN0IGRpbSA9IHRoaXMuYWRkLmdyYXBoaWNzKCk7XG4gICAgZGltLmZpbGxTdHlsZSgweDE2MGEwOCwgMC42Mik7XG4gICAgZGltLmZpbGxSZWN0KDAsIDAsIHcsIGgpO1xuICAgIHRoaXMucGVuYWx0eUNvbnRhaW5lci5hZGQoZGltKTtcblxuICAgIGNvbnN0IGNhcmRXID0gTWF0aC5taW4odyAtIDMyLCBpc05hcnJvdyA/IDM0NCA6IDQ2MCk7XG4gICAgY29uc3QgY2FyZEggPSBNYXRoLm1pbihoIC0gMjQsIGlzU2hvcnQgPyAzMzAgOiA0MjApO1xuICAgIGNvbnN0IGN4ID0gdyAvIDI7XG4gICAgY29uc3QgY3kgPSBoIC8gMjtcblxuICAgIGNvbnN0IGNhcmQgPSB0aGlzLmFkZC5ncmFwaGljcygpO1xuICAgIGNhcmQuZmlsbFN0eWxlKDB4ZmJmMmUxLCAwLjk4KTtcbiAgICBjYXJkLmZpbGxSb3VuZGVkUmVjdChjeCAtIGNhcmRXIC8gMiwgY3kgLSBjYXJkSCAvIDIsIGNhcmRXLCBjYXJkSCwgMjApO1xuICAgIGNhcmQubGluZVN0eWxlKDUsIDB4YzkyYzIwLCAxKTtcbiAgICBjYXJkLnN0cm9rZVJvdW5kZWRSZWN0KGN4IC0gY2FyZFcgLyAyLCBjeSAtIGNhcmRIIC8gMiwgY2FyZFcsIGNhcmRILCAyMCk7XG4gICAgY2FyZC5saW5lU3R5bGUoMiwgMHhkNGEyMzgsIDAuOSk7XG4gICAgY2FyZC5zdHJva2VSb3VuZGVkUmVjdChjeCAtIGNhcmRXIC8gMiArIDgsIGN5IC0gY2FyZEggLyAyICsgOCwgY2FyZFcgLSAxNiwgY2FyZEggLSAxNiwgMTQpO1xuICAgIHRoaXMucGVuYWx0eUNvbnRhaW5lci5hZGQoY2FyZCk7XG5cbiAgICB0aGlzLnBlbmFsdHlUaXRsZVRleHQgPSB0aGlzLmFkZFxuICAgICAgLnRleHQoY3gsIGN5IC0gY2FyZEggLyAyICsgKGlzU2hvcnQgPyAyOCA6IDM2KSwgJ1x1N0Y3MFx1MzBCMlx1MzBGQ1x1MzBFMFx1RkYwMVx1NThBOFx1NTg1N1x1MzA4QVx1ODQzRFx1NjZGOFx1MzA0RCcsIHtcbiAgICAgICAgZm9udEZhbWlseTogRk9OVF9ESVNQTEFZLFxuICAgICAgICBmb250U2l6ZTogaXNOYXJyb3cgPyAnMjJweCcgOiAnMjZweCcsXG4gICAgICAgIGZvbnRTdHlsZTogJ2JvbGQnLFxuICAgICAgICBjb2xvcjogJyNhODFjMTQnLFxuICAgICAgfSlcbiAgICAgIC5zZXRPcmlnaW4oMC41KTtcblxuICAgIHRoaXMucGVuYWx0eVBvcnRyYWl0U2l6ZSA9IGlzU2hvcnQgPyAxNzIgOiAyMjg7XG4gICAgdGhpcy5wZW5hbHR5UG9ydHJhaXRZID0gY3kgLSAoaXNTaG9ydCA/IDIgOiA2KTtcblxuICAgIGNvbnN0IHBsYXRlID0gdGhpcy5hZGQuZ3JhcGhpY3MoKTtcbiAgICBwbGF0ZS5maWxsU3R5bGUoMHhmZmZhZjAsIDEpO1xuICAgIHBsYXRlLmZpbGxDaXJjbGUoY3gsIHRoaXMucGVuYWx0eVBvcnRyYWl0WSwgdGhpcy5wZW5hbHR5UG9ydHJhaXRTaXplICogMC40OCk7XG4gICAgcGxhdGUubGluZVN0eWxlKDQsIDB4ZDlhODNlLCAxKTtcbiAgICBwbGF0ZS5zdHJva2VDaXJjbGUoY3gsIHRoaXMucGVuYWx0eVBvcnRyYWl0WSwgdGhpcy5wZW5hbHR5UG9ydHJhaXRTaXplICogMC40OCk7XG5cbiAgICBjb25zdCBwb3J0cmFpdEtleSA9IHRoaXMucGVuYWx0eUxvc2VyID09PSAncGxheWVyJyA/ICdwbGF5ZXJfcG9ydHJhaXQnIDogJ2NwdV9wb3J0cmFpdCc7XG4gICAgdGhpcy5wZW5hbHR5UG9ydHJhaXQgPSB0aGlzLmFkZC5pbWFnZShjeCwgdGhpcy5wZW5hbHR5UG9ydHJhaXRZLCBwb3J0cmFpdEtleSk7XG4gICAgdGhpcy5wZW5hbHR5UG9ydHJhaXQuc2V0RGlzcGxheVNpemUodGhpcy5wZW5hbHR5UG9ydHJhaXRTaXplLCB0aGlzLnBlbmFsdHlQb3J0cmFpdFNpemUpO1xuXG4gICAgdGhpcy5wZW5hbHR5T2xkSW5rR2Z4ID0gdGhpcy5hZGQuZ3JhcGhpY3MoKTtcbiAgICB0aGlzLnBlbmFsdHlOZXdJbmtHZnggPSB0aGlzLmFkZC5ncmFwaGljcygpO1xuICAgIHRoaXMucGVuYWx0eU9sZElua0RpcnR5ID0gdHJ1ZTtcbiAgICB0aGlzLnBlbmFsdHlOZXdJbmtGaW5pc2hlZCA9IGZhbHNlO1xuXG4gICAgdGhpcy5wZW5hbHR5QnJ1c2ggPSB0aGlzLmFkZC5pbWFnZShjeCwgdGhpcy5wZW5hbHR5UG9ydHJhaXRZLCAnaW5rX2JydXNoJyk7XG4gICAgdGhpcy5wZW5hbHR5QnJ1c2guc2V0T3JpZ2luKDAuODQsIDAuODcpO1xuICAgIHRoaXMucGVuYWx0eUJydXNoLnNldFNjYWxlKGlzU2hvcnQgPyAwLjQ0IDogMC41Nik7XG5cbiAgICB0aGlzLnBlbmFsdHlTdGFtcFNwbGFzaCA9IHRoaXMuYWRkLmltYWdlKGN4LCB0aGlzLnBlbmFsdHlQb3J0cmFpdFksICdpbmtfc3BsYXNoX3RleCcpO1xuICAgIHRoaXMucGVuYWx0eVN0YW1wU3BsYXNoLnNldFNjYWxlKGlzU2hvcnQgPyAxLjAgOiAxLjM1KTtcbiAgICB0aGlzLnBlbmFsdHlTdGFtcFNwbGFzaC5zZXRBbHBoYSgwKTtcbiAgICB0aGlzLnBlbmFsdHlTdGFtcFNwbGFzaC5zZXRWaXNpYmxlKGZhbHNlKTtcblxuICAgIHRoaXMucGVuYWx0eURlc2NUZXh0ID0gdGhpcy5hZGRcbiAgICAgIC50ZXh0KGN4LCBjeSArIGNhcmRIIC8gMiAtIChpc1Nob3J0ID8gNTAgOiA2MiksICcnLCB7XG4gICAgICAgIGZvbnRGYW1pbHk6IEZPTlRfVUksXG4gICAgICAgIGZvbnRTaXplOiBpc05hcnJvdyA/ICcxNnB4JyA6ICcxOXB4JyxcbiAgICAgICAgZm9udFN0eWxlOiAnYm9sZCcsXG4gICAgICAgIGNvbG9yOiAnIzJkMWMxNScsXG4gICAgICAgIGFsaWduOiAnY2VudGVyJyxcbiAgICAgIH0pXG4gICAgICAuc2V0T3JpZ2luKDAuNSk7XG5cbiAgICB0aGlzLnBlbmFsdHlDb250aW51ZVRleHQgPSB0aGlzLmFkZFxuICAgICAgLnRleHQoY3gsIGN5ICsgY2FyZEggLyAyIC0gKGlzU2hvcnQgPyAyMiA6IDI2KSwgJ1x1MzBCRlx1MzBDM1x1MzBEN1x1MzBGQlx1MzBBRlx1MzBFQVx1MzBDM1x1MzBBRlx1MzBGQlx1MzBBRFx1MzBGQ1x1MzA2N1x1NkIyMVx1MzA3OCcsIHtcbiAgICAgICAgZm9udEZhbWlseTogRk9OVF9VSSxcbiAgICAgICAgZm9udFNpemU6ICcxM3B4JyxcbiAgICAgICAgY29sb3I6ICcjN2E1YTQ4JyxcbiAgICAgIH0pXG4gICAgICAuc2V0T3JpZ2luKDAuNSk7XG4gICAgdGhpcy5wZW5hbHR5Q29udGludWVUZXh0LnNldFZpc2libGUoZmFsc2UpO1xuXG4gICAgdGhpcy5wZW5hbHR5Q29udGFpbmVyLmFkZChbXG4gICAgICB0aGlzLnBlbmFsdHlUaXRsZVRleHQsXG4gICAgICBwbGF0ZSxcbiAgICAgIHRoaXMucGVuYWx0eVBvcnRyYWl0LFxuICAgICAgdGhpcy5wZW5hbHR5T2xkSW5rR2Z4LFxuICAgICAgdGhpcy5wZW5hbHR5TmV3SW5rR2Z4LFxuICAgICAgdGhpcy5wZW5hbHR5U3RhbXBTcGxhc2gsXG4gICAgICB0aGlzLnBlbmFsdHlCcnVzaCxcbiAgICAgIHRoaXMucGVuYWx0eURlc2NUZXh0LFxuICAgICAgdGhpcy5wZW5hbHR5Q29udGludWVUZXh0LFxuICAgIF0pO1xuICB9XG5cbiAgcHJpdmF0ZSBidWlsZFJlc3VsdE92ZXJsYXkoKTogdm9pZCB7XG4gICAgdGhpcy5yZXN1bHRDb250YWluZXIgPSB0aGlzLmFkZC5jb250YWluZXIoMCwgMCk7XG4gICAgdGhpcy5yZXN1bHRDb250YWluZXIuc2V0VmlzaWJsZShmYWxzZSk7XG4gICAgdGhpcy51aVJvb3QuYWRkKHRoaXMucmVzdWx0Q29udGFpbmVyKTtcbiAgfVxuXG4gIHByaXZhdGUgcmVidWlsZFJlc3VsdE92ZXJsYXkodzogbnVtYmVyLCBoOiBudW1iZXIpOiB2b2lkIHtcbiAgICB0aGlzLnJlc3VsdENvbnRhaW5lci5yZW1vdmVBbGwodHJ1ZSk7XG4gICAgdGhpcy5yZXN1bHRGb3J0dW5lU3ByaXRlID0gdW5kZWZpbmVkO1xuICAgIHRoaXMucmVzdWx0Rm9ydHVuZUF1cmEgPSB1bmRlZmluZWQ7XG5cbiAgICBjb25zdCBpc1Nob3J0ID0gaCA8IDQ1MDtcbiAgICBjb25zdCBpc05hcnJvdyA9IHcgPCA2NDA7XG5cbiAgICAvLyBMaWdodGVyIGRpbSBzbyB0aGUgam95ZnVsbHkganVtcGluZyB3aW5uZXIgJiBzbHVtcGVkIGxvc2VyIHJlbWFpbiBzdWJ0bHkgdmlzaWJsZSBiZWhpbmQhXG4gICAgY29uc3QgZGltID0gdGhpcy5hZGQuZ3JhcGhpY3MoKTtcbiAgICBkaW0uZmlsbFN0eWxlKDB4MWIwYjA4LCAwLjUyKTtcbiAgICBkaW0uZmlsbFJlY3QoMCwgMCwgdywgaCk7XG4gICAgdGhpcy5yZXN1bHRDb250YWluZXIuYWRkKGRpbSk7XG5cbiAgICBjb25zdCBjYXJkVyA9IE1hdGgubWluKHcgLSAyNCwgaXNOYXJyb3cgPyAzNjggOiA2OTApO1xuICAgIGNvbnN0IGNhcmRIID0gTWF0aC5taW4oaCAtIDE2LCBpc1Nob3J0ID8gMzY4IDogaXNOYXJyb3cgPyA1NjAgOiA0OTIpO1xuICAgIGNvbnN0IGN4ID0gdyAvIDI7XG4gICAgY29uc3QgY3kgPSBoIC8gMjtcblxuICAgIGNvbnN0IGNhcmQgPSB0aGlzLmFkZC5ncmFwaGljcygpO1xuICAgIGNhcmQuZmlsbFN0eWxlKDB4ZmRmNGU0LCAwLjk2KTtcbiAgICBjYXJkLmZpbGxSb3VuZGVkUmVjdChjeCAtIGNhcmRXIC8gMiwgY3kgLSBjYXJkSCAvIDIsIGNhcmRXLCBjYXJkSCwgMjIpO1xuICAgIGNhcmQubGluZVN0eWxlKDUsIDB4ZDlhMTM0LCAxKTtcbiAgICBjYXJkLnN0cm9rZVJvdW5kZWRSZWN0KGN4IC0gY2FyZFcgLyAyLCBjeSAtIGNhcmRIIC8gMiwgY2FyZFcsIGNhcmRILCAyMik7XG4gICAgY2FyZC5saW5lU3R5bGUoMiwgMHhjOTJjMjAsIDAuODUpO1xuICAgIGNhcmQuc3Ryb2tlUm91bmRlZFJlY3QoY3ggLSBjYXJkVyAvIDIgKyA5LCBjeSAtIGNhcmRIIC8gMiArIDksIGNhcmRXIC0gMTgsIGNhcmRIIC0gMTgsIDE1KTtcbiAgICB0aGlzLnJlc3VsdENvbnRhaW5lci5hZGQoY2FyZCk7XG5cbiAgICBjb25zdCBwbGF5ZXJXb24gPSB0aGlzLnBsYXllclNjb3JlID4gdGhpcy5jcHVTY29yZTtcbiAgICBjb25zdCBmb3J0dW5lID0gZ2V0Rm9ydHVuZUZvcldpbnModGhpcy5wbGF5ZXJTY29yZSk7XG4gICAgY29uc3QgZm9ydHVuZVRleEtleSA9IGVuc3VyZUZvcnR1bmVDYWxsaWdyYXBoeVRleHR1cmUodGhpcywgdGhpcy5wbGF5ZXJTY29yZSk7XG5cbiAgICBjb25zdCBoZWFkZXJNc2cgPSBwbGF5ZXJXb24gPyAnXHVEODNDXHVERjhBIFx1NTJERFx1NTIyOVx1RkYwMVx1MzA0Mlx1MzA0Qlx1MzA2RFx1MzA2RVx1NTJERFx1MzA2MVx1RkYwMSBcdUQ4M0NcdURGOEEnIDogJ1x1RDgzRFx1REQ4Q1x1RkUwRiBcdTYwRENcdTY1NTdcdTIwMjZcdTMwNTlcdTMwN0ZcdTMwOENcdTMwNkVcdTUyRERcdTMwNjFcdUZGMDEgXHVEODNEXHVERDhDXHVGRTBGJztcblxuICAgIGNvbnN0IHRpdGxlID0gdGhpcy5hZGRcbiAgICAgIC50ZXh0KGN4LCBjeSAtIGNhcmRIIC8gMiArIChpc1Nob3J0ID8gMjQgOiAzNCksIGhlYWRlck1zZywge1xuICAgICAgICBmb250RmFtaWx5OiBGT05UX0RJU1BMQVksXG4gICAgICAgIGZvbnRTaXplOiBpc05hcnJvdyA/ICcyMXB4JyA6IGlzU2hvcnQgPyAnMjRweCcgOiAnMzBweCcsXG4gICAgICAgIGZvbnRTdHlsZTogJ2JvbGQnLFxuICAgICAgICBjb2xvcjogcGxheWVyV29uID8gJyNiODFmMTYnIDogJyMzYTJiNzAnLFxuICAgICAgfSlcbiAgICAgIC5zZXRPcmlnaW4oMC41KTtcblxuICAgIGNvbnN0IGRpZmZMYWJlbCA9IERJRkZJQ1VMVFlfQ09ORklHU1t0aGlzLmRpZmZpY3VsdHldLmxhYmVsO1xuICAgIGNvbnN0IHNjb3JlTGluZSA9IHRoaXMuYWRkXG4gICAgICAudGV4dChcbiAgICAgICAgY3gsXG4gICAgICAgIGN5IC0gY2FyZEggLyAyICsgKGlzU2hvcnQgPyA1MCA6IDY2KSxcbiAgICAgICAgYFx1NjcwMFx1N0Q0Mlx1N0Q1MFx1Njc5Q1x1RkYwOCR7ZGlmZkxhYmVsfVx1RkYwOVx1MzAwMFx1MzA0Mlx1MzA0Qlx1MzA2RCAke3RoaXMucGxheWVyU2NvcmV9IFx1RkYwRCAke3RoaXMuY3B1U2NvcmV9IFx1MzA1OVx1MzA3Rlx1MzA4Q2AsXG4gICAgICAgIHtcbiAgICAgICAgICBmb250RmFtaWx5OiBGT05UX1VJLFxuICAgICAgICAgIGZvbnRTaXplOiBpc05hcnJvdyA/ICcxM3B4JyA6ICcxNnB4JyxcbiAgICAgICAgICBmb250U3R5bGU6ICdib2xkJyxcbiAgICAgICAgICBjb2xvcjogJyMzYzI0MTknLFxuICAgICAgICB9XG4gICAgICApXG4gICAgICAuc2V0T3JpZ2luKDAuNSk7XG5cbiAgICB0aGlzLnJlc3VsdENvbnRhaW5lci5hZGQoW3RpdGxlLCBzY29yZUxpbmVdKTtcblxuICAgIC8vIFJlc3BvbnNpdmUgcGxhY2VtZW50IGZvciBDb2xvcmZ1bCBOZXcgWWVhciBDYWxsaWdyYXBoeSBGb3J0dW5lICsgUG9ydHJhaXRzXG4gICAgY29uc3QgcFNpemUgPSBpc1Nob3J0ID8gMTA4IDogaXNOYXJyb3cgPyAxMDggOiAxNDg7XG4gICAgY29uc3Qgb2Zmc2V0WCA9IGlzTmFycm93ID8gY2FyZFcgKiAwLjI1IDogY2FyZFcgKiAwLjM0NTtcbiAgICBjb25zdCBwWSA9IGlzTmFycm93XG4gICAgICA/IGN5ICsgKGlzU2hvcnQgPyA0MiA6IDc2KVxuICAgICAgOiBjeSArIChpc1Nob3J0ID8gNCA6IDYpO1xuXG4gICAgdGhpcy5yZXN1bHRGb3J0dW5lWCA9IGN4O1xuICAgIHRoaXMucmVzdWx0Rm9ydHVuZVkgPSBpc05hcnJvd1xuICAgICAgPyBjeSAtIGNhcmRIIC8gMiArIChpc1Nob3J0ID8gMTE2IDogMTQ4KVxuICAgICAgOiBjeSAtIChpc1Nob3J0ID8gNCA6IDYpO1xuICAgIHRoaXMucmVzdWx0Rm9ydHVuZUJhc2VTY2FsZSA9IGlzU2hvcnQgPyAwLjU2IDogaXNOYXJyb3cgPyAwLjY4IDogMC42NjtcblxuICAgIC8vIEdvbGRlbiByb3RhdGluZyBhdXJhIGJlaGluZCBsdWNreSBjYWxsaWdyYXBoeSBmb3J0dW5lXG4gICAgaWYgKGZvcnR1bmUuaXNMdWNreSkge1xuICAgICAgY29uc3QgYXVyYSA9IHRoaXMuYWRkLmltYWdlKHRoaXMucmVzdWx0Rm9ydHVuZVgsIHRoaXMucmVzdWx0Rm9ydHVuZVksICdhdXJhX2dsb3dfdGV4Jyk7XG4gICAgICBhdXJhLnNldFNjYWxlKHRoaXMucmVzdWx0Rm9ydHVuZUJhc2VTY2FsZSAqIDEuNDUpO1xuICAgICAgYXVyYS5zZXRBbHBoYSgwLjc1KTtcbiAgICAgIHRoaXMucmVzdWx0Q29udGFpbmVyLmFkZChhdXJhKTtcbiAgICAgIHRoaXMucmVzdWx0Rm9ydHVuZUF1cmEgPSBhdXJhO1xuICAgIH1cblxuICAgIC8vIFBvcnRyYWl0cyB3aXRoIGFjY3VtdWxhdGVkIHN1bWktaW5rIHNjcmliYmxlc1xuICAgIGNvbnN0IGVudHJpZXM6IHtcbiAgICAgIHNpZGU6IFNpZGU7XG4gICAgICB4OiBudW1iZXI7XG4gICAgICBrZXk6IHN0cmluZztcbiAgICAgIG5hbWU6IHN0cmluZztcbiAgICAgIHNjcmliYmxlczogU2NyaWJibGVUeXBlW107XG4gICAgICBpc1dpbm5lcjogYm9vbGVhbjtcbiAgICB9W10gPSBbXG4gICAgICB7XG4gICAgICAgIHNpZGU6ICdwbGF5ZXInLFxuICAgICAgICB4OiBjeCAtIG9mZnNldFgsXG4gICAgICAgIGtleTogJ3BsYXllcl9wb3J0cmFpdCcsXG4gICAgICAgIG5hbWU6ICdcdTMwNDJcdTMwNEJcdTMwNkQnLFxuICAgICAgICBzY3JpYmJsZXM6IHRoaXMucGxheWVyU2NyaWJibGVzLFxuICAgICAgICBpc1dpbm5lcjogcGxheWVyV29uLFxuICAgICAgfSxcbiAgICAgIHtcbiAgICAgICAgc2lkZTogJ2NwdScsXG4gICAgICAgIHg6IGN4ICsgb2Zmc2V0WCxcbiAgICAgICAga2V5OiAnY3B1X3BvcnRyYWl0JyxcbiAgICAgICAgbmFtZTogJ1x1MzA1OVx1MzA3Rlx1MzA4QycsXG4gICAgICAgIHNjcmliYmxlczogdGhpcy5jcHVTY3JpYmJsZXMsXG4gICAgICAgIGlzV2lubmVyOiAhcGxheWVyV29uLFxuICAgICAgfSxcbiAgICBdO1xuXG4gICAgZm9yIChjb25zdCBlIG9mIGVudHJpZXMpIHtcbiAgICAgIGNvbnN0IGZyYW1lID0gdGhpcy5hZGQuZ3JhcGhpY3MoKTtcbiAgICAgIGZyYW1lLmZpbGxTdHlsZShlLmlzV2lubmVyID8gMHhmZmY4ZGMgOiAweGY0ZWJlMSwgMSk7XG4gICAgICBmcmFtZS5maWxsQ2lyY2xlKGUueCwgcFksIHBTaXplICogMC40OSk7XG4gICAgICBmcmFtZS5saW5lU3R5bGUoNCwgZS5pc1dpbm5lciA/IDB4ZTVhOTI4IDogMHg3YjZhNjAsIDEpO1xuICAgICAgZnJhbWUuc3Ryb2tlQ2lyY2xlKGUueCwgcFksIHBTaXplICogMC40OSk7XG5cbiAgICAgIGNvbnN0IGltZyA9IHRoaXMuYWRkLmltYWdlKGUueCwgcFksIGUua2V5KTtcbiAgICAgIGltZy5zZXREaXNwbGF5U2l6ZShwU2l6ZSwgcFNpemUpO1xuXG4gICAgICBjb25zdCBpbmtHZnggPSB0aGlzLmFkZC5ncmFwaGljcygpO1xuICAgICAgY29uc3QgZmFjZUNlbnRlclkgPSBwWSArIHBTaXplICogMC4wMjtcbiAgICAgIGNvbnN0IGZhY2VSYWQgPSBwU2l6ZSAqIDAuMjA1O1xuICAgICAgZHJhd0FsbFNjcmliYmxlcyhpbmtHZngsIGUuc2NyaWJibGVzLCBlLngsIGZhY2VDZW50ZXJZLCBmYWNlUmFkKTtcblxuICAgICAgY29uc3QgYmFkZ2VUZXh0ID0gZS5pc1dpbm5lclxuICAgICAgICA/IGBcdUQ4M0RcdURDNTEgXHU1MkREXHU4MDA1XHVGRjA4XHU4NDNEXHU2NkY4XHUzMDREICR7ZS5zY3JpYmJsZXMubGVuZ3RofVx1RkYwOWBcbiAgICAgICAgOiBlLnNjcmliYmxlcy5sZW5ndGggPj0gM1xuICAgICAgICAgID8gYFx1RDgzRFx1REQ4Q1x1RkUwRiBcdTU4QThcdTMwN0VcdTMwN0ZcdTMwOENcdUZGMDFcdUZGMDgke2Uuc2NyaWJibGVzLmxlbmd0aH1cdUZGMDlgXG4gICAgICAgICAgOiBgXHVEODNEXHVERDhDXHVGRTBGIFx1NjU1N1x1ODAwNVx1RkYwOFx1ODQzRFx1NjZGOFx1MzA0RCAke2Uuc2NyaWJibGVzLmxlbmd0aH1cdUZGMDlgO1xuXG4gICAgICBjb25zdCBsYmwgPSB0aGlzLmFkZFxuICAgICAgICAudGV4dChlLngsIHBZICsgcFNpemUgKiAwLjUzLCBgJHtlLm5hbWV9XFxuJHtiYWRnZVRleHR9YCwge1xuICAgICAgICAgIGZvbnRGYW1pbHk6IEZPTlRfVUksXG4gICAgICAgICAgZm9udFNpemU6IGlzTmFycm93ID8gJzEycHgnIDogJzE0cHgnLFxuICAgICAgICAgIGZvbnRTdHlsZTogJ2JvbGQnLFxuICAgICAgICAgIGNvbG9yOiBlLmlzV2lubmVyID8gJyM5YzVmMDAnIDogJyMzYTI3MjAnLFxuICAgICAgICAgIGFsaWduOiAnY2VudGVyJyxcbiAgICAgICAgICBsaW5lU3BhY2luZzogMixcbiAgICAgICAgfSlcbiAgICAgICAgLnNldE9yaWdpbigwLjUsIDApO1xuXG4gICAgICB0aGlzLnJlc3VsdENvbnRhaW5lci5hZGQoW2ZyYW1lLCBpbWcsIGlua0dmeCwgbGJsXSk7XG4gICAgfVxuXG4gICAgLy8gQ29sb3JmdWwgTmV3IFllYXIgQ2FsbGlncmFwaHkgRm9ydHVuZSBQbGFxdWUgKFx1N0ZEMlx1NUI1N1x1MzBGQlx1MzA0QVx1MzA3Rlx1MzA0Rlx1MzA1OClcbiAgICBjb25zdCBmb3J0dW5lU3ByaXRlID0gdGhpcy5hZGQuaW1hZ2UodGhpcy5yZXN1bHRGb3J0dW5lWCwgdGhpcy5yZXN1bHRGb3J0dW5lWSwgZm9ydHVuZVRleEtleSk7XG4gICAgY29uc3QgYWxyZWFkeVJldmVhbGVkID0gdGhpcy5yZXN1bHRSZXZlYWxUaW1lciA+PSAwLjQ1O1xuICAgIGZvcnR1bmVTcHJpdGUuc2V0U2NhbGUoXG4gICAgICBhbHJlYWR5UmV2ZWFsZWQgPyB0aGlzLnJlc3VsdEZvcnR1bmVCYXNlU2NhbGUgOiB0aGlzLnJlc3VsdEZvcnR1bmVCYXNlU2NhbGUgKiAyLjE1XG4gICAgKTtcbiAgICBmb3J0dW5lU3ByaXRlLnNldEFscGhhKGFscmVhZHlSZXZlYWxlZCA/IDEgOiAwKTtcbiAgICB0aGlzLnJlc3VsdEZvcnR1bmVTcHJpdGUgPSBmb3J0dW5lU3ByaXRlO1xuICAgIHRoaXMucmVzdWx0Q29udGFpbmVyLmFkZChmb3J0dW5lU3ByaXRlKTtcblxuICAgIGNvbnN0IGZvcnR1bmVTdWJZID0gdGhpcy5yZXN1bHRGb3J0dW5lWSArIDE5MiAqIHRoaXMucmVzdWx0Rm9ydHVuZUJhc2VTY2FsZSAqIDAuNSArIChpc1Nob3J0ID8gOCA6IDEzKTtcbiAgICBjb25zdCBmb3J0dW5lU3ViID0gdGhpcy5hZGRcbiAgICAgIC50ZXh0KGN4LCBmb3J0dW5lU3ViWSwgZm9ydHVuZS5zdWJ0aXRsZSwge1xuICAgICAgICBmb250RmFtaWx5OiBGT05UX0RJU1BMQVksXG4gICAgICAgIGZvbnRTaXplOiBpc05hcnJvdyA/ICcxM3B4JyA6IGlzU2hvcnQgPyAnMTNweCcgOiAnMTVweCcsXG4gICAgICAgIGZvbnRTdHlsZTogJ2JvbGQnLFxuICAgICAgICBjb2xvcjogZm9ydHVuZS53aW5zID09PSAwID8gJyM3YTE2MjInIDogJyM3YTJiMTQnLFxuICAgICAgICBhbGlnbjogJ2NlbnRlcicsXG4gICAgICB9KVxuICAgICAgLnNldE9yaWdpbigwLjUpO1xuICAgIHRoaXMucmVzdWx0Q29udGFpbmVyLmFkZChmb3J0dW5lU3ViKTtcblxuICAgIC8vIFBsYXkgYWdhaW4gJiBUaXRsZSBidXR0b25zIHNpZGUgYnkgc2lkZVxuICAgIGNvbnN0IGJ0blkgPSBjeSArIGNhcmRIIC8gMiAtIChpc1Nob3J0ID8gMzAgOiA0MCk7XG4gICAgY29uc3QgcmVwbGF5VyA9IGlzTmFycm93ID8gMTc0IDogMjEwO1xuICAgIGNvbnN0IHRpdGxlVyA9IGlzTmFycm93ID8gMTI0IDogMTUwO1xuICAgIGNvbnN0IGdhcCA9IDE0O1xuICAgIGNvbnN0IHRvdGFsQnRuc1cgPSByZXBsYXlXICsgdGl0bGVXICsgZ2FwO1xuICAgIGNvbnN0IHJlcGxheVggPSBjeCAtIHRvdGFsQnRuc1cgLyAyICsgcmVwbGF5VyAvIDI7XG4gICAgY29uc3QgdGl0bGVCdG5YID0gY3ggKyB0b3RhbEJ0bnNXIC8gMiAtIHRpdGxlVyAvIDI7XG4gICAgY29uc3QgYnRuSCA9IGlzU2hvcnQgPyA0MiA6IDUwO1xuXG4gICAgdGhpcy5yZXN1bHRSZXBsYXlCdG5SZWN0LnNldFRvKHJlcGxheVggLSByZXBsYXlXIC8gMiwgYnRuWSAtIGJ0bkggLyAyLCByZXBsYXlXLCBidG5IKTtcbiAgICB0aGlzLnJlc3VsdFRpdGxlQnRuUmVjdC5zZXRUbyh0aXRsZUJ0blggLSB0aXRsZVcgLyAyLCBidG5ZIC0gYnRuSCAvIDIsIHRpdGxlVywgYnRuSCk7XG5cbiAgICBjb25zdCBidG5HZnggPSB0aGlzLmFkZC5ncmFwaGljcygpO1xuICAgIGJ0bkdmeC5maWxsU3R5bGUoMHhkOTM4MjksIDEpO1xuICAgIGJ0bkdmeC5maWxsUm91bmRlZFJlY3QocmVwbGF5WCAtIHJlcGxheVcgLyAyLCBidG5ZIC0gYnRuSCAvIDIsIHJlcGxheVcsIGJ0bkgsIDEzKTtcbiAgICBidG5HZngubGluZVN0eWxlKDMsIDB4ZmZlMDhhLCAxKTtcbiAgICBidG5HZnguc3Ryb2tlUm91bmRlZFJlY3QocmVwbGF5WCAtIHJlcGxheVcgLyAyLCBidG5ZIC0gYnRuSCAvIDIsIHJlcGxheVcsIGJ0bkgsIDEzKTtcblxuICAgIGJ0bkdmeC5maWxsU3R5bGUoMHg0YjJhMjIsIDEpO1xuICAgIGJ0bkdmeC5maWxsUm91bmRlZFJlY3QodGl0bGVCdG5YIC0gdGl0bGVXIC8gMiwgYnRuWSAtIGJ0bkggLyAyLCB0aXRsZVcsIGJ0bkgsIDEzKTtcbiAgICBidG5HZngubGluZVN0eWxlKDIuNSwgMHhkOWE4NGUsIDEpO1xuICAgIGJ0bkdmeC5zdHJva2VSb3VuZGVkUmVjdCh0aXRsZUJ0blggLSB0aXRsZVcgLyAyLCBidG5ZIC0gYnRuSCAvIDIsIHRpdGxlVywgYnRuSCwgMTMpO1xuXG4gICAgY29uc3QgcmVwbGF5TGFiZWwgPSB0aGlzLmFkZFxuICAgICAgLnRleHQocmVwbGF5WCwgYnRuWSwgJ1x1MzA4Mlx1MzA0Nlx1NEUwMFx1NUVBNlx1OTA0QVx1MzA3NicsIHtcbiAgICAgICAgZm9udEZhbWlseTogRk9OVF9ESVNQTEFZLFxuICAgICAgICBmb250U2l6ZTogaXNOYXJyb3cgPyAnMThweCcgOiAnMjJweCcsXG4gICAgICAgIGZvbnRTdHlsZTogJ2JvbGQnLFxuICAgICAgICBjb2xvcjogJyNmZmZkZjcnLFxuICAgICAgICBzdHJva2U6ICcjNWUxMjBkJyxcbiAgICAgICAgc3Ryb2tlVGhpY2tuZXNzOiA0LFxuICAgICAgfSlcbiAgICAgIC5zZXRPcmlnaW4oMC41KTtcblxuICAgIGNvbnN0IHRpdGxlQnRuTGFiZWwgPSB0aGlzLmFkZFxuICAgICAgLnRleHQodGl0bGVCdG5YLCBidG5ZLCAnXHUzMEJGXHUzMEE0XHUzMEM4XHUzMEVCXHUzMDc4Jywge1xuICAgICAgICBmb250RmFtaWx5OiBGT05UX1VJLFxuICAgICAgICBmb250U2l6ZTogaXNOYXJyb3cgPyAnMTRweCcgOiAnMTdweCcsXG4gICAgICAgIGZvbnRTdHlsZTogJ2JvbGQnLFxuICAgICAgICBjb2xvcjogJyNmZmVjYzgnLFxuICAgICAgfSlcbiAgICAgIC5zZXRPcmlnaW4oMC41KTtcblxuICAgIHRoaXMucmVzdWx0Q29udGFpbmVyLmFkZChbYnRuR2Z4LCByZXBsYXlMYWJlbCwgdGl0bGVCdG5MYWJlbF0pO1xuICB9XG5cbiAgcHJpdmF0ZSBpc1BvaW50T25IdWRDb250cm9sKHN4OiBudW1iZXIsIHN5OiBudW1iZXIpOiBib29sZWFuIHtcbiAgICBpZiAodGhpcy5tdXRlQnRuUmVjdC5jb250YWlucyhzeCwgc3kpKSByZXR1cm4gdHJ1ZTtcbiAgICBpZiAodGhpcy5zY3JlZW4gPT09ICdwbGF5aW5nJyAmJiB0aGlzLnRvdWNoU3dpbmdDb250YWluZXIudmlzaWJsZSkge1xuICAgICAgaWYgKHRoaXMudG91Y2hTd2luZ1JlY3QuY29udGFpbnMoc3gsIHN5KSB8fCB0aGlzLnRvdWNoVXBwZXJSZWN0LmNvbnRhaW5zKHN4LCBzeSkpIHtcbiAgICAgICAgcmV0dXJuIHRydWU7XG4gICAgICB9XG4gICAgfVxuICAgIGlmICh0aGlzLnNjcmVlbiAhPT0gJ3BsYXlpbmcnKSByZXR1cm4gdHJ1ZTtcbiAgICByZXR1cm4gZmFsc2U7XG4gIH1cblxuICBwcml2YXRlIGxheW91dEFsbCh3OiBudW1iZXIsIGg6IG51bWJlcik6IHZvaWQge1xuICAgIHRoaXMuY2FtZXJhcy5tYWluLnNldFZpZXdwb3J0KDAsIDAsIHcsIGgpO1xuXG4gICAgLy8gUmVzcG9uc2l2ZSB3b3JsZCB0cmFuc2Zvcm0gdmlhIHdvcmxkUm9vdCAoc2luZ2xlIGNhbWVyYSwgMTAwJSBHUFUgbWF0cml4IHRyYW5zZm9ybSlcbiAgICBjb25zdCBpc1BvcnRyYWl0ID0gaCA+IHc7XG4gICAgY29uc3Qgem9vbVggPSBpc1BvcnRyYWl0ID8gdyAvIDc4MCA6IHcgLyAxMjIwO1xuICAgIGNvbnN0IHpvb21ZID0gaXNQb3J0cmFpdCA/IGggLyA3MDAgOiBoIC8gNjcwO1xuICAgIHRoaXMud29ybGRab29tID0gTWF0aC5taW4oem9vbVgsIHpvb21ZKTtcblxuICAgIGNvbnN0IHZpc2libGVXID0gdyAvIHRoaXMud29ybGRab29tO1xuICAgIGNvbnN0IHZpc2libGVIID0gaCAvIHRoaXMud29ybGRab29tO1xuICAgIGlmICh2aXNpYmxlVyA+PSBXT1JMRF9XKSB7XG4gICAgICB0aGlzLmNhbU1pblggPSBDRU5URVJfWDtcbiAgICAgIHRoaXMuY2FtTWF4WCA9IENFTlRFUl9YO1xuICAgIH0gZWxzZSB7XG4gICAgICB0aGlzLmNhbU1pblggPSB2aXNpYmxlVyAqIDAuNTtcbiAgICAgIHRoaXMuY2FtTWF4WCA9IFdPUkxEX1cgLSB2aXNpYmxlVyAqIDAuNTtcbiAgICB9XG4gICAgdGhpcy5jYW1YID0gUGhhc2VyLk1hdGguQ2xhbXAodGhpcy5jYW1YLCB0aGlzLmNhbU1pblgsIHRoaXMuY2FtTWF4WCk7XG5cbiAgICBjb25zdCBjZW50ZXJZID0gaXNQb3J0cmFpdCA/IDM1NSA6IDM2NTtcbiAgICB0aGlzLndvcmxkT2Zmc2V0WSA9IGggLyAyIC0gY2VudGVyWSAqIHRoaXMud29ybGRab29tO1xuICAgIHRoaXMud29ybGRSb290LnNldFNjYWxlKHRoaXMud29ybGRab29tKTtcblxuICAgIC8vIEVuc3VyZSBmYXIgc2t5IGNvdmVycyBmdWxsIHZpZXdwb3J0IGhlaWdodC93aWR0aCBhY3Jvc3MgYWxsIGFzcGVjdCByYXRpb3MgKGluY2x1ZGluZyB0YWxsIHBvcnRyYWl0KVxuICAgIGNvbnN0IHNreVNjYWxlID0gTWF0aC5tYXgoKHZpc2libGVXICsgNTIwKSAvIDIwNDgsICh2aXNpYmxlSCArIDE4MCkgLyAxMDI0KTtcbiAgICB0aGlzLmZhclNreUltYWdlLnNldFNjYWxlKHNreVNjYWxlKTtcbiAgICB0aGlzLmZhclNreUltYWdlLnNldFBvc2l0aW9uKENFTlRFUl9YLCBpc1BvcnRyYWl0ID8gMjE1IDogMTk1KTtcblxuICAgIHRoaXMuYXBwbHlDYW1lcmFUcmFuc2Zvcm0oMCwgMCk7XG5cbiAgICAvLyBUb3AtcmlnaHQgbXV0ZSBidXR0b25cbiAgICBjb25zdCBtdXRlU2l6ZSA9IDQ2O1xuICAgIGNvbnN0IG11dGVYID0gdyAtIDE2IC0gbXV0ZVNpemUgLyAyO1xuICAgIGNvbnN0IG11dGVZID0gMTYgKyBtdXRlU2l6ZSAvIDI7XG4gICAgdGhpcy5tdXRlQnRuQ29udGFpbmVyLnNldFBvc2l0aW9uKG11dGVYLCBtdXRlWSk7XG4gICAgdGhpcy5tdXRlQnRuUmVjdC5zZXRUbyhtdXRlWCAtIG11dGVTaXplIC8gMiwgbXV0ZVkgLSBtdXRlU2l6ZSAvIDIsIG11dGVTaXplLCBtdXRlU2l6ZSk7XG4gICAgdGhpcy5tdXRlQnRuQmcuY2xlYXIoKTtcbiAgICB0aGlzLm11dGVCdG5CZy5maWxsU3R5bGUoMHgzYTE4MTQsIDAuODUpO1xuICAgIHRoaXMubXV0ZUJ0bkJnLmZpbGxSb3VuZGVkUmVjdCgtbXV0ZVNpemUgLyAyLCAtbXV0ZVNpemUgLyAyLCBtdXRlU2l6ZSwgbXV0ZVNpemUsIDEyKTtcbiAgICB0aGlzLm11dGVCdG5CZy5saW5lU3R5bGUoMiwgMHhlOGI5NTQsIDAuOTUpO1xuICAgIHRoaXMubXV0ZUJ0bkJnLnN0cm9rZVJvdW5kZWRSZWN0KC1tdXRlU2l6ZSAvIDIsIC1tdXRlU2l6ZSAvIDIsIG11dGVTaXplLCBtdXRlU2l6ZSwgMTIpO1xuXG4gICAgLy8gVG9wLWNlbnRlciBTY29yZWJvYXJkIEhVRFxuICAgIGNvbnN0IGlzTmFycm93ID0gdyA8IDU0MDtcbiAgICBjb25zdCBodWRXID0gTWF0aC5taW4odyAtIDE0MCwgaXNOYXJyb3cgPyAzMTAgOiA0ODApO1xuICAgIGNvbnN0IGh1ZEggPSBpc05hcnJvdyA/IDY0IDogNzQ7XG4gICAgY29uc3QgaHVkWCA9IHcgLyAyO1xuICAgIGNvbnN0IGh1ZFkgPSAxNCArIGh1ZEggLyAyO1xuXG4gICAgdGhpcy5odWRCZy5jbGVhcigpO1xuICAgIHRoaXMuaHVkQmcuZmlsbFN0eWxlKDB4MzMxNDEwLCAwLjg4KTtcbiAgICB0aGlzLmh1ZEJnLmZpbGxSb3VuZGVkUmVjdChodWRYIC0gaHVkVyAvIDIsIGh1ZFkgLSBodWRIIC8gMiwgaHVkVywgaHVkSCwgMTYpO1xuICAgIHRoaXMuaHVkQmcubGluZVN0eWxlKDIuNSwgMHhlOGI5NTQsIDAuOTUpO1xuICAgIHRoaXMuaHVkQmcuc3Ryb2tlUm91bmRlZFJlY3QoaHVkWCAtIGh1ZFcgLyAyLCBodWRZIC0gaHVkSCAvIDIsIGh1ZFcsIGh1ZEgsIDE2KTtcblxuICAgIGNvbnN0IG1pbmlTaXplID0gaXNOYXJyb3cgPyA0NCA6IDU0O1xuICAgIGNvbnN0IGxlZnRQb3J0cmFpdFggPSBodWRYIC0gaHVkVyAvIDIgKyBtaW5pU2l6ZSAqIDAuNjI7XG4gICAgY29uc3QgcmlnaHRQb3J0cmFpdFggPSBodWRYICsgaHVkVyAvIDIgLSBtaW5pU2l6ZSAqIDAuNjI7XG5cbiAgICB0aGlzLmh1ZFBsYXllclBvcnRyYWl0LnNldFBvc2l0aW9uKGxlZnRQb3J0cmFpdFgsIGh1ZFkpO1xuICAgIHRoaXMuaHVkUGxheWVyUG9ydHJhaXQuc2V0RGlzcGxheVNpemUobWluaVNpemUsIG1pbmlTaXplKTtcblxuICAgIHRoaXMuaHVkQ3B1UG9ydHJhaXQuc2V0UG9zaXRpb24ocmlnaHRQb3J0cmFpdFgsIGh1ZFkpO1xuICAgIHRoaXMuaHVkQ3B1UG9ydHJhaXQuc2V0RGlzcGxheVNpemUobWluaVNpemUsIG1pbmlTaXplKTtcblxuICAgIHRoaXMuaHVkUGxheWVyTmFtZS5zZXRWaXNpYmxlKCFpc05hcnJvdyk7XG4gICAgdGhpcy5odWRDcHVOYW1lLnNldFZpc2libGUoIWlzTmFycm93KTtcbiAgICB0aGlzLmh1ZFBsYXllck5hbWUuc2V0UG9zaXRpb24obGVmdFBvcnRyYWl0WCArIG1pbmlTaXplICogMC41NiwgaHVkWSAtIDE0KTtcbiAgICB0aGlzLmh1ZENwdU5hbWUuc2V0UG9zaXRpb24ocmlnaHRQb3J0cmFpdFggLSBtaW5pU2l6ZSAqIDAuNTYsIGh1ZFkgLSAxNCk7XG5cbiAgICB0aGlzLmh1ZFBsYXllclNjb3JlVGV4dC5zZXRGb250U2l6ZShpc05hcnJvdyA/ICcyNHB4JyA6ICczMHB4Jyk7XG4gICAgdGhpcy5odWRDcHVTY29yZVRleHQuc2V0Rm9udFNpemUoaXNOYXJyb3cgPyAnMjRweCcgOiAnMzBweCcpO1xuICAgIHRoaXMuaHVkUGxheWVyU2NvcmVUZXh0LnNldFBvc2l0aW9uKFxuICAgICAgaXNOYXJyb3cgPyBsZWZ0UG9ydHJhaXRYICsgbWluaVNpemUgKiAwLjcyIDogbGVmdFBvcnRyYWl0WCArIG1pbmlTaXplICogMC45NSxcbiAgICAgIGlzTmFycm93ID8gaHVkWSA6IGh1ZFkgKyAxMlxuICAgICk7XG4gICAgdGhpcy5odWRDcHVTY29yZVRleHQuc2V0UG9zaXRpb24oXG4gICAgICBpc05hcnJvdyA/IHJpZ2h0UG9ydHJhaXRYIC0gbWluaVNpemUgKiAwLjcyIDogcmlnaHRQb3J0cmFpdFggLSBtaW5pU2l6ZSAqIDAuOTUsXG4gICAgICBpc05hcnJvdyA/IGh1ZFkgOiBodWRZICsgMTJcbiAgICApO1xuXG4gICAgdGhpcy5odWRSb3VuZFRleHQuc2V0Rm9udFNpemUoaXNOYXJyb3cgPyAnMTJweCcgOiAnMTVweCcpO1xuICAgIHRoaXMuaHVkUm91bmRUZXh0LnNldFBvc2l0aW9uKGh1ZFgsIGh1ZFkgLSAxMSk7XG4gICAgdGhpcy5odWRSYWxseVRleHQuc2V0Rm9udFNpemUoaXNOYXJyb3cgPyAnMTFweCcgOiAnMTNweCcpO1xuICAgIHRoaXMuaHVkUmFsbHlUZXh0LnNldFBvc2l0aW9uKGh1ZFgsIGh1ZFkgKyAxMyk7XG5cbiAgICB0aGlzLnJlZnJlc2hIdWRJbmsoKTtcbiAgICB0aGlzLnVwZGF0ZUhpbnRCYXIodywgaCk7XG5cbiAgICAvLyBUb3VjaCBidXR0b25zIChib3R0b20tcmlnaHQ6IG5vcm1hbCBzd2luZyArIHVwcGVyIGxvYilcbiAgICBjb25zdCBzaG93VG91Y2hCdG4gPVxuICAgICAgdGhpcy5zY3JlZW4gPT09ICdwbGF5aW5nJyAmJlxuICAgICAgKHRoaXMuaW5wdXRNZ3I/LmdldE1vZGUoKSA9PT0gJ3RvdWNoJyB8fCB3aW5kb3cubWF0Y2hNZWRpYT8uKCcocG9pbnRlcjogY29hcnNlKScpLm1hdGNoZXMpO1xuICAgIHRoaXMudG91Y2hTd2luZ0NvbnRhaW5lci5zZXRWaXNpYmxlKHNob3dUb3VjaEJ0bik7XG4gICAgdGhpcy50b3VjaFVwcGVyQ29udGFpbmVyLnNldFZpc2libGUoc2hvd1RvdWNoQnRuKTtcblxuICAgIGNvbnN0IHN3aW5nUiA9IDQyO1xuICAgIGNvbnN0IHN3aW5nWCA9IHcgLSAyMCAtIHN3aW5nUjtcbiAgICBjb25zdCBzd2luZ1kgPSBoIC0gNTQgLSBzd2luZ1I7XG4gICAgdGhpcy50b3VjaFN3aW5nQ29udGFpbmVyLnNldFBvc2l0aW9uKHN3aW5nWCwgc3dpbmdZKTtcbiAgICB0aGlzLnRvdWNoU3dpbmdSZWN0LnNldFRvKHN3aW5nWCAtIHN3aW5nUiwgc3dpbmdZIC0gc3dpbmdSLCBzd2luZ1IgKiAyLCBzd2luZ1IgKiAyKTtcbiAgICB0aGlzLnRvdWNoU3dpbmdCZy5jbGVhcigpO1xuICAgIHRoaXMudG91Y2hTd2luZ0JnLmZpbGxTdHlsZSgweGQ5MzgyOSwgMC44OCk7XG4gICAgdGhpcy50b3VjaFN3aW5nQmcuZmlsbENpcmNsZSgwLCAwLCBzd2luZ1IpO1xuICAgIHRoaXMudG91Y2hTd2luZ0JnLmxpbmVTdHlsZSgzLjUsIDB4ZmZlMDhhLCAxKTtcbiAgICB0aGlzLnRvdWNoU3dpbmdCZy5zdHJva2VDaXJjbGUoMCwgMCwgc3dpbmdSKTtcblxuICAgIGNvbnN0IHVwcGVyUiA9IDM4O1xuICAgIGNvbnN0IHVwcGVyWCA9IHN3aW5nWCAtIHN3aW5nUiAtIHVwcGVyUiAtIDE0O1xuICAgIGNvbnN0IHVwcGVyWSA9IHN3aW5nWSArIDg7XG4gICAgdGhpcy50b3VjaFVwcGVyQ29udGFpbmVyLnNldFBvc2l0aW9uKHVwcGVyWCwgdXBwZXJZKTtcbiAgICB0aGlzLnRvdWNoVXBwZXJSZWN0LnNldFRvKHVwcGVyWCAtIHVwcGVyUiwgdXBwZXJZIC0gdXBwZXJSLCB1cHBlclIgKiAyLCB1cHBlclIgKiAyKTtcbiAgICB0aGlzLnRvdWNoVXBwZXJCZy5jbGVhcigpO1xuICAgIHRoaXMudG91Y2hVcHBlckJnLmZpbGxTdHlsZSgweDIzNjg5YiwgMC45KTtcbiAgICB0aGlzLnRvdWNoVXBwZXJCZy5maWxsQ2lyY2xlKDAsIDAsIHVwcGVyUik7XG4gICAgdGhpcy50b3VjaFVwcGVyQmcubGluZVN0eWxlKDMsIDB4OWNlOGZmLCAxKTtcbiAgICB0aGlzLnRvdWNoVXBwZXJCZy5zdHJva2VDaXJjbGUoMCwgMCwgdXBwZXJSKTtcblxuICAgIHRoaXMuYmFubmVyQ29udGFpbmVyLnNldFBvc2l0aW9uKHcgLyAyLCBoICogMC4zNik7XG5cbiAgICBpZiAodGhpcy5zY3JlZW4gPT09ICd0aXRsZScpIHtcbiAgICAgIHRoaXMucmVidWlsZFRpdGxlT3ZlcmxheSh3LCBoKTtcbiAgICB9XG4gICAgaWYgKHRoaXMuc2NyZWVuID09PSAncGVuYWx0eScpIHtcbiAgICAgIHRoaXMucmVidWlsZFBlbmFsdHlPdmVybGF5KHcsIGgpO1xuICAgICAgdGhpcy5yZW5kZXJQZW5hbHR5SW5rU3RhdGUoKTtcbiAgICB9XG4gICAgaWYgKHRoaXMuc2NyZWVuID09PSAnZ2FtZW92ZXInKSB7XG4gICAgICB0aGlzLnJlYnVpbGRSZXN1bHRPdmVybGF5KHcsIGgpO1xuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgYXBwbHlDYW1lcmFUcmFuc2Zvcm0oc2hha2VYOiBudW1iZXIsIHNoYWtlWTogbnVtYmVyKTogdm9pZCB7XG4gICAgY29uc3QgdyA9IHRoaXMuc2NhbGUud2lkdGg7XG4gICAgdGhpcy53b3JsZE9mZnNldFggPSB3IC8gMiAtIHRoaXMuY2FtWCAqIHRoaXMud29ybGRab29tO1xuICAgIHRoaXMud29ybGRSb290LnNldFBvc2l0aW9uKHRoaXMud29ybGRPZmZzZXRYICsgc2hha2VYLCB0aGlzLndvcmxkT2Zmc2V0WSArIHNoYWtlWSk7XG5cbiAgICAvLyBQdXJlIENvbnRhaW5lciBYIHBhcmFsbGF4IG9mZnNldHMgKHplcm8gZXh0cmEgY2FtZXJhcywgemVybyBwZXItZnJhbWUgdGV4dHVyZSB3b3JrKVxuICAgIGNvbnN0IGNhbURlbHRhID0gdGhpcy5jYW1YIC0gQ0VOVEVSX1g7XG4gICAgdGhpcy5mYXJMYXllci54ID0gKDEgLSBQQVJBTExBWF9GQVIpICogY2FtRGVsdGE7XG4gICAgdGhpcy5taWRMYXllci54ID0gKDEgLSBQQVJBTExBWF9NSUQpICogY2FtRGVsdGE7XG4gICAgdGhpcy5mZ0xheWVyLnggPSAoMSAtIFBBUkFMTEFYX0ZHKSAqIGNhbURlbHRhO1xuICB9XG5cbiAgcHJpdmF0ZSB1cGRhdGVDYW1lcmFQYW4oZHQ6IG51bWJlcik6IHZvaWQge1xuICAgIGxldCBkZXNpcmVkWCA9IENFTlRFUl9YO1xuICAgIGxldCBwYW5TcGVlZCA9IDYuMjtcblxuICAgIGlmICh0aGlzLnNjcmVlbiA9PT0gJ3RpdGxlJykge1xuICAgICAgLy8gR2VudGxlIHNjZW5pYyBkcmlmdCBhY3Jvc3MgdGhlIHNocmluZSBjb3VydHlhcmQgdG8gc2hvd2Nhc2UgcGFyYWxsYXggZGVwdGhcbiAgICAgIGRlc2lyZWRYID0gQ0VOVEVSX1ggKyBNYXRoLnNpbih0aGlzLmVsYXBzZWRUaW1lICogMC4zOCkgKiAxODA7XG4gICAgICBwYW5TcGVlZCA9IDMuMDtcbiAgICB9IGVsc2UgaWYgKHRoaXMuc2NyZWVuID09PSAnY2VsZWJyYXRpb24nIHx8IHRoaXMuc2NyZWVuID09PSAnZ2FtZW92ZXInKSB7XG4gICAgICAvLyBGcmFtZSBib3RoIEFrYW5lIGFuZCBTdW1pcmUgY2xlYW5seSBzaWRlLWJ5LXNpZGUgaW4gdGhlIGNvdXJ0eWFyZCBjZW50ZXJcbiAgICAgIGRlc2lyZWRYID0gQ0VOVEVSX1g7XG4gICAgICBwYW5TcGVlZCA9IDguMDtcbiAgICB9IGVsc2UgaWYgKHRoaXMuc2NyZWVuID09PSAncGxheWluZycpIHtcbiAgICAgIGlmICh0aGlzLmhhbmVBY3RpdmUpIHtcbiAgICAgICAgaWYgKHRoaXMuaGFuZUxhc3RIaXR0ZXIgPT09ICdwbGF5ZXInKSB7XG4gICAgICAgICAgLy8gVHJhY2sgdGhlIHBsYXllcidzIHNob3QgZHJhbWF0aWNhbGx5IGFjcm9zcyB0aGUgd2lkZSBjb3VydHlhcmQgdG93YXJkIFN1bWlyZVxuICAgICAgICAgIGRlc2lyZWRYID0gUGhhc2VyLk1hdGguTGluZWFyKHRoaXMucGxheWVyWCArIDE4MCwgdGhpcy5oYW5lWCwgMC43Mik7XG4gICAgICAgICAgcGFuU3BlZWQgPSB0aGlzLmhhbmVJc1Bvd2VyID8gMTEuNSA6IDcuNTtcbiAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAvLyBLZWVwIEFrYW5lIGFuZCB0aGUgaW5jb21pbmcgc2h1dHRsZWNvY2sgY29tZm9ydGFibHkgZnJhbWVkIGZvciBzaGFycCB0aW1pbmdcbiAgICAgICAgICBkZXNpcmVkWCA9IFBoYXNlci5NYXRoLkxpbmVhcih0aGlzLnBsYXllclggKyAxNTAsIHRoaXMuaGFuZVgsIDAuNDQpO1xuICAgICAgICAgIHBhblNwZWVkID0gNy4yO1xuICAgICAgICB9XG4gICAgICB9IGVsc2Uge1xuICAgICAgICBkZXNpcmVkWCA9XG4gICAgICAgICAgdGhpcy5uZXh0U2VydmVyID09PSAncGxheWVyJyA/IHRoaXMucGxheWVyWCArIDIyMCA6IHRoaXMuY3B1WCAtIDI0MDtcbiAgICAgICAgcGFuU3BlZWQgPSA1LjA7XG4gICAgICB9XG4gICAgfVxuXG4gICAgZGVzaXJlZFggPSBQaGFzZXIuTWF0aC5DbGFtcChkZXNpcmVkWCwgdGhpcy5jYW1NaW5YLCB0aGlzLmNhbU1heFgpO1xuICAgIGNvbnN0IGFscGhhID0gMSAtIE1hdGguZXhwKC1kdCAqIHBhblNwZWVkKTtcbiAgICB0aGlzLmNhbVggPSBQaGFzZXIuTWF0aC5MaW5lYXIodGhpcy5jYW1YLCBkZXNpcmVkWCwgYWxwaGEpO1xuICB9XG5cbiAgcHJpdmF0ZSB1cGRhdGVPZmZzY3JlZW5JbmRpY2F0b3JzKCk6IHZvaWQge1xuICAgIGlmICh0aGlzLnNjcmVlbiAhPT0gJ3BsYXlpbmcnKSB7XG4gICAgICB0aGlzLmNwdU9mZnNjcmVlbkNvbnRhaW5lci5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICAgIHRoaXMuaGFuZU9mZnNjcmVlbkNvbnRhaW5lci5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICAgIHJldHVybjtcbiAgICB9XG5cbiAgICBjb25zdCB3ID0gdGhpcy5zY2FsZS53aWR0aDtcbiAgICBjb25zdCBoID0gdGhpcy5zY2FsZS5oZWlnaHQ7XG5cbiAgICAvLyAxLiBDUFUgb2ZmLXNjcmVlbiBiYWRnZSAobGVmdC9yaWdodCBlZGdlIHdpdGggcG9ydHJhaXQgKyBwdWxzaW5nIGFycm93KVxuICAgIGNvbnN0IGNwdVNjcmVlblggPSB0aGlzLndvcmxkT2Zmc2V0WCArIHRoaXMuY3B1WCAqIHRoaXMud29ybGRab29tO1xuICAgIGNvbnN0IG1heEJhZGdlWSA9IHRoaXMudG91Y2hTd2luZ0NvbnRhaW5lci52aXNpYmxlXG4gICAgICA/IE1hdGgubWluKGggLSA5NSwgdGhpcy50b3VjaFN3aW5nUmVjdC55IC0gNDYpXG4gICAgICA6IGggLSA5NTtcbiAgICBjb25zdCBjcHVTY3JlZW5ZID0gUGhhc2VyLk1hdGguQ2xhbXAoXG4gICAgICB0aGlzLndvcmxkT2Zmc2V0WSArIChHUk9VTkRfWSAtIDEyNSkgKiB0aGlzLndvcmxkWm9vbSxcbiAgICAgIDEwOCxcbiAgICAgIE1hdGgubWF4KDEwOCwgbWF4QmFkZ2VZKVxuICAgICk7XG4gICAgY29uc3QgbWFyZ2luID0gMzg7XG4gICAgaWYgKGNwdVNjcmVlblggPiB3IC0gMTgpIHtcbiAgICAgIGNvbnN0IHB1bHNlID0gTWF0aC5zaW4odGhpcy5lbGFwc2VkVGltZSAqIDEwKSAqIDM7XG4gICAgICB0aGlzLmNwdU9mZnNjcmVlbkNvbnRhaW5lci5zZXRWaXNpYmxlKHRydWUpO1xuICAgICAgdGhpcy5jcHVPZmZzY3JlZW5Db250YWluZXIuc2V0UG9zaXRpb24odyAtIG1hcmdpbiwgY3B1U2NyZWVuWSk7XG4gICAgICB0aGlzLmNwdU9mZnNjcmVlbkFycm93LnNldFRleHQoJ1x1MjVCNicpO1xuICAgICAgdGhpcy5jcHVPZmZzY3JlZW5BcnJvdy5zZXRQb3NpdGlvbigyOCArIHB1bHNlLCAwKTtcbiAgICB9IGVsc2UgaWYgKGNwdVNjcmVlblggPCAxOCkge1xuICAgICAgY29uc3QgcHVsc2UgPSBNYXRoLnNpbih0aGlzLmVsYXBzZWRUaW1lICogMTApICogMztcbiAgICAgIHRoaXMuY3B1T2Zmc2NyZWVuQ29udGFpbmVyLnNldFZpc2libGUodHJ1ZSk7XG4gICAgICB0aGlzLmNwdU9mZnNjcmVlbkNvbnRhaW5lci5zZXRQb3NpdGlvbihtYXJnaW4sIGNwdVNjcmVlblkpO1xuICAgICAgdGhpcy5jcHVPZmZzY3JlZW5BcnJvdy5zZXRUZXh0KCdcdTI1QzAnKTtcbiAgICAgIHRoaXMuY3B1T2Zmc2NyZWVuQXJyb3cuc2V0UG9zaXRpb24oLTI4IC0gcHVsc2UsIDApO1xuICAgIH0gZWxzZSB7XG4gICAgICB0aGlzLmNwdU9mZnNjcmVlbkNvbnRhaW5lci5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICB9XG5cbiAgICAvLyAyLiBIaWdoLWxvYiBzaHV0dGxlY29jayB0b3AtZWRnZSBpbmRpY2F0b3IgaWYgaGFuZSByaXNlcyBhYm92ZSB0b3Agb2Ygc2NyZWVuXG4gICAgaWYgKHRoaXMuaGFuZUFjdGl2ZSkge1xuICAgICAgY29uc3QgaGFuZVNjcmVlblggPSB0aGlzLndvcmxkT2Zmc2V0WCArIHRoaXMuaGFuZVggKiB0aGlzLndvcmxkWm9vbTtcbiAgICAgIGNvbnN0IGhhbmVTY3JlZW5ZID0gdGhpcy53b3JsZE9mZnNldFkgKyB0aGlzLmhhbmVZICogdGhpcy53b3JsZFpvb207XG4gICAgICBpZiAoaGFuZVNjcmVlblkgPCAyMCkge1xuICAgICAgICB0aGlzLmhhbmVPZmZzY3JlZW5Db250YWluZXIuc2V0VmlzaWJsZSh0cnVlKTtcbiAgICAgICAgdGhpcy5oYW5lT2Zmc2NyZWVuQ29udGFpbmVyLnNldFBvc2l0aW9uKFxuICAgICAgICAgIFBoYXNlci5NYXRoLkNsYW1wKGhhbmVTY3JlZW5YLCAzNCwgdyAtIDM0KSxcbiAgICAgICAgICAxMDRcbiAgICAgICAgKTtcbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIHRoaXMuaGFuZU9mZnNjcmVlbkNvbnRhaW5lci5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICAgIH1cbiAgICB9IGVsc2Uge1xuICAgICAgdGhpcy5oYW5lT2Zmc2NyZWVuQ29udGFpbmVyLnNldFZpc2libGUoZmFsc2UpO1xuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgdXBkYXRlSGludEJhcih3OiBudW1iZXIsIGg6IG51bWJlcik6IHZvaWQge1xuICAgIGNvbnN0IG1vZGUgPSB0aGlzLmlucHV0TWdyID8gdGhpcy5pbnB1dE1nci5nZXRNb2RlKCkgOiAnbW91c2UnO1xuICAgIGxldCBtc2cgPSAnXHU1REU2XHUzMEFGXHUzMEVBXHUzMEMzXHUzMEFGXHVGRjFBXHU2QTJBXHU2MzJGXHUzMDhBIFx1RkYwRiBcdTUzRjNcdTMwQUZcdTMwRUFcdTMwQzNcdTMwQUZcdUZGMUFcdTRFMEJcdTMwNEJcdTMwODlcdTMwNTlcdTMwNEZcdTMwNDRcdTRFMEFcdTMwNTIgXHVGRjBGIFx1OTU3N1x1NjJCQ1x1MzA1N1x1RkYxQVx1NTI5Qlx1MzBDMVx1MzBFM1x1MzBGQ1x1MzBCOCc7XG4gICAgaWYgKG1vZGUgPT09ICdrZXlib2FyZCcpIHtcbiAgICAgIG1zZyA9ICdcdTIxOTBcdTIxOTJcdTMwRkJBRFx1RkYxQVx1NzlGQlx1NTJENSBcdUZGMEYgU3BhY2VcdTMwRkJaXHVGRjFBXHU2QTJBXHU2MzJGXHUzMDhBIFx1RkYwRiBYXHUzMEZCU2hpZnRcdUZGMUFcdTMwNTlcdTMwNEZcdTMwNDRcdTRFMEFcdTMwNTJcdUZGMDhcdTk1NzdcdTYyQkNcdTMwNTdcdTMwQzFcdTMwRTNcdTMwRkNcdTMwQjhcdUZGMDknO1xuICAgIH0gZWxzZSBpZiAobW9kZSA9PT0gJ3RvdWNoJykge1xuICAgICAgbXNnID0gJ1x1MzA2QVx1MzA1RVx1MzA2M1x1MzA2Nlx1NzlGQlx1NTJENSBcdUZGMEYgXHUzMERDXHUzMEJGXHUzMEYzXHU5NTc3XHU2MkJDXHUzMDU3XHUzMDY3XHUzMEMxXHUzMEUzXHUzMEZDXHUzMEI4IFx1RkYwRiBcdTRFMEFcdTMwQjlcdTMwRUZcdTMwQTRcdTMwRDdcdTMwNjdcdTMwNTlcdTMwNEZcdTMwNDRcdTRFMEFcdTMwNTInO1xuICAgIH0gZWxzZSBpZiAobW9kZSA9PT0gJ2dhbWVwYWQnKSB7XG4gICAgICBtc2cgPSAnXHUzMEI5XHUzMEM2XHUzMEEzXHUzMEMzXHUzMEFGXHVGRjFBXHU3OUZCXHU1MkQ1IFx1RkYwRiBBXHUzMEZCWFx1RkYxQVx1NkEyQVx1NjMyRlx1MzA4QSBcdUZGMEYgQlx1MzBGQllcdUZGMUFcdTMwNTlcdTMwNEZcdTMwNDRcdTRFMEFcdTMwNTJcdUZGMDhcdTk1NzdcdTYyQkNcdTMwNTdcdTMwQzFcdTMwRTNcdTMwRkNcdTMwQjhcdUZGMDknO1xuICAgIH1cbiAgICB0aGlzLmh1ZEhpbnRUZXh0LnNldFRleHQobXNnKTtcbiAgICB0aGlzLmh1ZEhpbnRUZXh0LnNldEZvbnRTaXplKHcgPCA1NDAgPyAnMTFweCcgOiAnMTNweCcpO1xuXG4gICAgY29uc3QgcGFkWCA9IDE0O1xuICAgIGNvbnN0IGJ3ID0gTWF0aC5taW4odyAtIDIwLCB0aGlzLmh1ZEhpbnRUZXh0LndpZHRoICsgcGFkWCAqIDIpO1xuICAgIGNvbnN0IGJoID0gMjg7XG4gICAgY29uc3QgYnggPSB3IC8gMjtcbiAgICBjb25zdCBieSA9IGggLSAxNCAtIGJoIC8gMjtcbiAgICB0aGlzLmh1ZEhpbnRUZXh0LnNldFBvc2l0aW9uKGJ4LCBieSk7XG4gICAgdGhpcy5odWRIaW50QmcuY2xlYXIoKTtcbiAgICB0aGlzLmh1ZEhpbnRCZy5maWxsU3R5bGUoMHgyODEzMGUsIDAuNzIpO1xuICAgIHRoaXMuaHVkSGludEJnLmZpbGxSb3VuZGVkUmVjdChieCAtIGJ3IC8gMiwgYnkgLSBiaCAvIDIsIGJ3LCBiaCwgMTIpO1xuICAgIHRoaXMuaHVkSGludEJnLmxpbmVTdHlsZSgxLjUsIDB4ZThiOTU0LCAwLjUpO1xuICAgIHRoaXMuaHVkSGludEJnLnN0cm9rZVJvdW5kZWRSZWN0KGJ4IC0gYncgLyAyLCBieSAtIGJoIC8gMiwgYncsIGJoLCAxMik7XG4gIH1cblxuICBwcml2YXRlIHJlZnJlc2hIdWRJbmsoKTogdm9pZCB7XG4gICAgY29uc3QgcFNpemUgPSB0aGlzLmh1ZFBsYXllclBvcnRyYWl0LmRpc3BsYXlXaWR0aDtcbiAgICB0aGlzLmh1ZFBsYXllcklua0dmeC5jbGVhcigpO1xuICAgIGRyYXdBbGxTY3JpYmJsZXMoXG4gICAgICB0aGlzLmh1ZFBsYXllcklua0dmeCxcbiAgICAgIHRoaXMucGxheWVyU2NyaWJibGVzLFxuICAgICAgdGhpcy5odWRQbGF5ZXJQb3J0cmFpdC54LFxuICAgICAgdGhpcy5odWRQbGF5ZXJQb3J0cmFpdC55IC0gcFNpemUgKiAwLjAxNSxcbiAgICAgIHBTaXplICogMC4yMVxuICAgICk7XG5cbiAgICBjb25zdCBjU2l6ZSA9IHRoaXMuaHVkQ3B1UG9ydHJhaXQuZGlzcGxheVdpZHRoO1xuICAgIHRoaXMuaHVkQ3B1SW5rR2Z4LmNsZWFyKCk7XG4gICAgZHJhd0FsbFNjcmliYmxlcyhcbiAgICAgIHRoaXMuaHVkQ3B1SW5rR2Z4LFxuICAgICAgdGhpcy5jcHVTY3JpYmJsZXMsXG4gICAgICB0aGlzLmh1ZENwdVBvcnRyYWl0LngsXG4gICAgICB0aGlzLmh1ZENwdVBvcnRyYWl0LnkgKyBjU2l6ZSAqIDAuMDIsXG4gICAgICBjU2l6ZSAqIDAuMjA1XG4gICAgKTtcbiAgfVxuXG4gIC8qKlxuICAgKiBSZS1yZW5kZXJzIHRoZSBzdW1pLWluayBzY3JpYmJsZSBHcmFwaGljcyBmb3IgYm90aCBwbGF5YWJsZSBzcHJpdGVzIGluIGxvY2FsIGZhY2Ugc3BhY2UuXG4gICAqIENhbGxlZCBvbmx5IHdoZW4gc2NyaWJibGVzIGNoYW5nZSAobWF0Y2ggcmVzZXQgb3IgcGVuYWx0eSBjb21wbGV0aW9uKSBzbyBwZXItZnJhbWUgdXBkYXRlc1xuICAgKiB1c2UgcHVyZSBHUFUgbWF0cml4IHRyYW5zZm9ybXMgd2l0aCB6ZXJvIEdyYXBoaWNzIHRlc3NlbGxhdGlvbiBvdmVyaGVhZC5cbiAgICovXG4gIHByaXZhdGUgcmVmcmVzaENoYXJhY3RlckZhY2VJbmsoKTogdm9pZCB7XG4gICAgaWYgKHRoaXMucGxheWVyRmFjZUlua0dmeCkge1xuICAgICAgdGhpcy5wbGF5ZXJGYWNlSW5rR2Z4LmNsZWFyKCk7XG4gICAgICBpZiAodGhpcy5wbGF5ZXJTY3JpYmJsZXMubGVuZ3RoID4gMCkge1xuICAgICAgICBkcmF3QWxsU2NyaWJibGVzKFxuICAgICAgICAgIHRoaXMucGxheWVyRmFjZUlua0dmeCxcbiAgICAgICAgICB0aGlzLnBsYXllclNjcmliYmxlcyxcbiAgICAgICAgICAwLFxuICAgICAgICAgIDAsXG4gICAgICAgICAgQ0hBUl9JTktfQkFTRV9SQURJVVMsXG4gICAgICAgICAgMC43MlxuICAgICAgICApO1xuICAgICAgfVxuICAgIH1cbiAgICBpZiAodGhpcy5jcHVGYWNlSW5rR2Z4KSB7XG4gICAgICB0aGlzLmNwdUZhY2VJbmtHZnguY2xlYXIoKTtcbiAgICAgIGlmICh0aGlzLmNwdVNjcmliYmxlcy5sZW5ndGggPiAwKSB7XG4gICAgICAgIGRyYXdBbGxTY3JpYmJsZXMoXG4gICAgICAgICAgdGhpcy5jcHVGYWNlSW5rR2Z4LFxuICAgICAgICAgIHRoaXMuY3B1U2NyaWJibGVzLFxuICAgICAgICAgIDAsXG4gICAgICAgICAgMCxcbiAgICAgICAgICBDSEFSX0lOS19CQVNFX1JBRElVUyxcbiAgICAgICAgICAwLjcyXG4gICAgICAgICk7XG4gICAgICB9XG4gICAgfVxuICAgIHRoaXMuc3luY0NoYXJhY3RlckZhY2VJbmsoKTtcbiAgfVxuXG4gIHByaXZhdGUgc2V0Q2hhcmFjdGVyUG9zZShcbiAgICBzcHJpdGU6IFBoYXNlci5HYW1lT2JqZWN0cy5TcHJpdGUsXG4gICAgdGV4dHVyZUtleTogc3RyaW5nLFxuICAgIGZyYW1lOiBudW1iZXJcbiAgKTogdm9pZCB7XG4gICAgaWYgKHNwcml0ZS50ZXh0dXJlLmtleSAhPT0gdGV4dHVyZUtleSkge1xuICAgICAgc3ByaXRlLnNldFRleHR1cmUodGV4dHVyZUtleSwgZnJhbWUpO1xuICAgIH0gZWxzZSBpZiAoTnVtYmVyKHNwcml0ZS5mcmFtZT8ubmFtZSA/PyAtMSkgIT09IGZyYW1lKSB7XG4gICAgICBzcHJpdGUuc2V0RnJhbWUoZnJhbWUpO1xuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgc3luY0NoYXJhY3RlckZhY2VJbmsoKTogdm9pZCB7XG4gICAgY29uc3QgcEtleSA9IHRoaXMucGxheWVyU3ByaXRlPy50ZXh0dXJlPy5rZXk7XG4gICAgY29uc3QgcGxheWVyQW5jaG9ycyA9XG4gICAgICBwS2V5ID09PSAncGxheWVyX2FrYW5lX3Jlc3VsdCdcbiAgICAgICAgPyBBS0FORV9SRVNVTFRfRkFDRV9BTkNIT1JTXG4gICAgICAgIDogcEtleSA9PT0gJ3BsYXllcl9ha2FuZV9zY29vcCdcbiAgICAgICAgICA/IEFLQU5FX1NDT09QX0ZBQ0VfQU5DSE9SU1xuICAgICAgICAgIDogQUtBTkVfRkFDRV9BTkNIT1JTO1xuICAgIGNvbnN0IGNLZXkgPSB0aGlzLmNwdVNwcml0ZT8udGV4dHVyZT8ua2V5O1xuICAgIGNvbnN0IGNwdUFuY2hvcnMgPVxuICAgICAgY0tleSA9PT0gJ2NwdV9zdW1pcmVfcmVzdWx0J1xuICAgICAgICA/IFNVTUlSRV9SRVNVTFRfRkFDRV9BTkNIT1JTXG4gICAgICAgIDogY0tleSA9PT0gJ2NwdV9zdW1pcmVfc2Nvb3AnXG4gICAgICAgICAgPyBTVU1JUkVfU0NPT1BfRkFDRV9BTkNIT1JTXG4gICAgICAgICAgOiBTVU1JUkVfRkFDRV9BTkNIT1JTO1xuXG4gICAgdGhpcy5zeW5jT25lQ2hhcmFjdGVyRmFjZUluayhcbiAgICAgIHRoaXMucGxheWVyU3ByaXRlLFxuICAgICAgdGhpcy5wbGF5ZXJGYWNlSW5rR2Z4LFxuICAgICAgcGxheWVyQW5jaG9ycyxcbiAgICAgIHRoaXMucGxheWVyU2NyaWJibGVzXG4gICAgKTtcbiAgICB0aGlzLnN5bmNPbmVDaGFyYWN0ZXJGYWNlSW5rKFxuICAgICAgdGhpcy5jcHVTcHJpdGUsXG4gICAgICB0aGlzLmNwdUZhY2VJbmtHZngsXG4gICAgICBjcHVBbmNob3JzLFxuICAgICAgdGhpcy5jcHVTY3JpYmJsZXNcbiAgICApO1xuICB9XG5cbiAgcHJpdmF0ZSBzeW5jT25lQ2hhcmFjdGVyRmFjZUluayhcbiAgICBzcHJpdGU6IFBoYXNlci5HYW1lT2JqZWN0cy5TcHJpdGUgfCB1bmRlZmluZWQsXG4gICAgaW5rR2Z4OiBQaGFzZXIuR2FtZU9iamVjdHMuR3JhcGhpY3MgfCB1bmRlZmluZWQsXG4gICAgYW5jaG9yczogcmVhZG9ubHkgRmFjZUFuY2hvcltdLFxuICAgIHNjcmliYmxlczogcmVhZG9ubHkgU2NyaWJibGVUeXBlW11cbiAgKTogdm9pZCB7XG4gICAgaWYgKCFzcHJpdGUgfHwgIWlua0dmeCkgcmV0dXJuO1xuICAgIGlmIChzY3JpYmJsZXMubGVuZ3RoID09PSAwIHx8ICFzcHJpdGUudmlzaWJsZSkge1xuICAgICAgaW5rR2Z4LnNldFZpc2libGUoZmFsc2UpO1xuICAgICAgcmV0dXJuO1xuICAgIH1cblxuICAgIGNvbnN0IGZyYW1lSWR4ID0gTnVtYmVyKHNwcml0ZS5mcmFtZT8ubmFtZSA/PyAwKTtcbiAgICBjb25zdCBhbmNob3IgPSBhbmNob3JzW2ZyYW1lSWR4XSA/PyBhbmNob3JzWzBdO1xuICAgIGNvbnN0IHNpZ25YID0gc3ByaXRlLmZsaXBYID8gLTEgOiAxO1xuXG4gICAgY29uc3QgbG9jYWxYID0gKGFuY2hvci54IC0gc3ByaXRlLm9yaWdpblggKiBDSEFSX0ZSQU1FX1NJWkUpICogc3ByaXRlLnNjYWxlWCAqIHNpZ25YO1xuICAgIGNvbnN0IGxvY2FsWSA9IChhbmNob3IueSAtIHNwcml0ZS5vcmlnaW5ZICogQ0hBUl9GUkFNRV9TSVpFKSAqIHNwcml0ZS5zY2FsZVk7XG4gICAgY29uc3QgY29zID0gTWF0aC5jb3Moc3ByaXRlLnJvdGF0aW9uKTtcbiAgICBjb25zdCBzaW4gPSBNYXRoLnNpbihzcHJpdGUucm90YXRpb24pO1xuXG4gICAgaW5rR2Z4LnNldFZpc2libGUodHJ1ZSk7XG4gICAgaW5rR2Z4LnNldFBvc2l0aW9uKFxuICAgICAgc3ByaXRlLnggKyBsb2NhbFggKiBjb3MgLSBsb2NhbFkgKiBzaW4sXG4gICAgICBzcHJpdGUueSArIGxvY2FsWCAqIHNpbiArIGxvY2FsWSAqIGNvc1xuICAgICk7XG4gICAgaW5rR2Z4LnNldFNjYWxlKFxuICAgICAgKGFuY2hvci5yeCAvIENIQVJfSU5LX0JBU0VfUkFESVVTKSAqIHNwcml0ZS5zY2FsZVggKiBzaWduWCxcbiAgICAgIChhbmNob3IucnkgLyBDSEFSX0lOS19CQVNFX1JBRElVUykgKiBzcHJpdGUuc2NhbGVZXG4gICAgKTtcbiAgICBpbmtHZnguc2V0Um90YXRpb24oc3ByaXRlLnJvdGF0aW9uKTtcbiAgfVxuXG4gIHByaXZhdGUgc2V0U2NyZWVuKG5leHQ6IEdhbWVTY3JlZW4pOiB2b2lkIHtcbiAgICB0aGlzLnNjcmVlbiA9IG5leHQ7XG4gICAgdGhpcy50aXRsZUNvbnRhaW5lci5zZXRWaXNpYmxlKG5leHQgPT09ICd0aXRsZScpO1xuICAgIHRoaXMuaHVkQ29udGFpbmVyLnNldFZpc2libGUobmV4dCA9PT0gJ3BsYXlpbmcnIHx8IG5leHQgPT09ICdwZW5hbHR5JyB8fCBuZXh0ID09PSAnY2VsZWJyYXRpb24nKTtcbiAgICB0aGlzLnBlbmFsdHlDb250YWluZXIuc2V0VmlzaWJsZShuZXh0ID09PSAncGVuYWx0eScpO1xuICAgIHRoaXMucmVzdWx0Q29udGFpbmVyLnNldFZpc2libGUobmV4dCA9PT0gJ2dhbWVvdmVyJyk7XG4gICAgdGhpcy5jb25mZXR0aUNvbnRhaW5lci5zZXRWaXNpYmxlKG5leHQgPT09ICdjZWxlYnJhdGlvbicgfHwgbmV4dCA9PT0gJ2dhbWVvdmVyJyk7XG5cbiAgICBjb25zdCBpc1Bvc3RNYXRjaCA9IG5leHQgPT09ICdjZWxlYnJhdGlvbicgfHwgbmV4dCA9PT0gJ2dhbWVvdmVyJztcbiAgICBpZiAoIWlzUG9zdE1hdGNoKSB7XG4gICAgICB0aGlzLndpbm5lckF1cmFTcHJpdGUuc2V0VmlzaWJsZShmYWxzZSk7XG4gICAgICB0aGlzLmxvc2VyR2xvb21TcHJpdGUuc2V0VmlzaWJsZShmYWxzZSk7XG4gICAgICB0aGlzLmxvc2VyU3dlYXRTcHJpdGUuc2V0VmlzaWJsZShmYWxzZSk7XG4gICAgfVxuXG4gICAgY29uc3Qgc2hvd1RvdWNoID1cbiAgICAgIG5leHQgPT09ICdwbGF5aW5nJyAmJlxuICAgICAgKHRoaXMuaW5wdXRNZ3I/LmdldE1vZGUoKSA9PT0gJ3RvdWNoJyB8fCB3aW5kb3cubWF0Y2hNZWRpYT8uKCcocG9pbnRlcjogY29hcnNlKScpLm1hdGNoZXMpO1xuICAgIHRoaXMudG91Y2hTd2luZ0NvbnRhaW5lci5zZXRWaXNpYmxlKHNob3dUb3VjaCk7XG4gICAgdGhpcy50b3VjaFVwcGVyQ29udGFpbmVyLnNldFZpc2libGUoc2hvd1RvdWNoKTtcblxuICAgIGlmIChuZXh0ICE9PSAncGxheWluZycpIHtcbiAgICAgIHRoaXMuY2FuY2VsQ2hhcmdlKCk7XG4gICAgICB0aGlzLmlucHV0TWdyPy5jbGVhckhvbGRzKCk7XG4gICAgICB0aGlzLmNwdU9mZnNjcmVlbkNvbnRhaW5lci5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICAgIHRoaXMuaGFuZU9mZnNjcmVlbkNvbnRhaW5lci5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICAgIGlmIChuZXh0ICE9PSAnY2VsZWJyYXRpb24nICYmIG5leHQgIT09ICdnYW1lb3ZlcicpIHtcbiAgICAgICAgdGhpcy5zaGFrZVRpbWVyID0gMDtcbiAgICAgICAgdGhpcy5iYW5uZXJUaW1lciA9IDA7XG4gICAgICAgIHRoaXMuYmFubmVyQ29udGFpbmVyLnNldFZpc2libGUoZmFsc2UpO1xuICAgICAgfVxuICAgICAgdGhpcy5wbGF5ZXJBcmNUaW1lciA9IDA7XG4gICAgICB0aGlzLmNwdUFyY1RpbWVyID0gMDtcbiAgICAgIHRoaXMuaW1wYWN0UmluZ1RpbWVyID0gMDtcbiAgICAgIHRoaXMuaW1wYWN0UmluZzJUaW1lciA9IDA7XG4gICAgICB0aGlzLmltcGFjdEZsYXNoVGltZXIgPSAwO1xuICAgICAgdGhpcy5wbGF5ZXJTd2luZ0FyY1Nwcml0ZS5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICAgIHRoaXMuY3B1U3dpbmdBcmNTcHJpdGUuc2V0VmlzaWJsZShmYWxzZSk7XG4gICAgICB0aGlzLmltcGFjdFJpbmdTcHJpdGUuc2V0VmlzaWJsZShmYWxzZSk7XG4gICAgICB0aGlzLmltcGFjdFJpbmcyU3ByaXRlLnNldFZpc2libGUoZmFsc2UpO1xuICAgICAgdGhpcy5pbXBhY3RGbGFzaFNwcml0ZS5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICB9XG5cbiAgICBpZiAobmV4dCA9PT0gJ3RpdGxlJykge1xuICAgICAgdGhpcy5wbGF5ZXJYID0gUExBWUVSX0hPTUVfWDtcbiAgICAgIHRoaXMuY3B1WCA9IENQVV9IT01FX1g7XG4gICAgICB0aGlzLnJlYnVpbGRUaXRsZU92ZXJsYXkodGhpcy5zY2FsZS53aWR0aCwgdGhpcy5zY2FsZS5oZWlnaHQpO1xuICAgIH0gZWxzZSBpZiAobmV4dCA9PT0gJ2dhbWVvdmVyJykge1xuICAgICAgdGhpcy5yZWJ1aWxkUmVzdWx0T3ZlcmxheSh0aGlzLnNjYWxlLndpZHRoLCB0aGlzLnNjYWxlLmhlaWdodCk7XG4gICAgfVxuICB9XG5cbiAgcHVibGljIHN0YXJ0TWF0Y2goKTogdm9pZCB7XG4gICAgdGhpcy5hdWRpby51bmxvY2soKTtcbiAgICB0aGlzLmF1ZGlvLnN0YXJ0QmdtKCk7XG5cbiAgICB0aGlzLnJvdW5kID0gMTtcbiAgICB0aGlzLnBsYXllclNjb3JlID0gMDtcbiAgICB0aGlzLmNwdVNjb3JlID0gMDtcbiAgICB0aGlzLnJhbGx5ID0gMDtcbiAgICB0aGlzLm5leHRTZXJ2ZXIgPSAncGxheWVyJztcbiAgICB0aGlzLnBsYXllclNjcmliYmxlcyA9IFtdO1xuICAgIHRoaXMuY3B1U2NyaWJibGVzID0gW107XG4gICAgdGhpcy5wbGF5ZXJYID0gUExBWUVSX0hPTUVfWDtcbiAgICB0aGlzLmNwdVggPSBDUFVfSE9NRV9YO1xuICAgIHRoaXMucGxheWVyVnggPSAwO1xuICAgIHRoaXMucGxheWVyUHJldlZ4ID0gMDtcbiAgICB0aGlzLmNwdVZ4ID0gMDtcbiAgICB0aGlzLmNwdVByZXZWeCA9IDA7XG4gICAgdGhpcy5jYW1YID0gUGhhc2VyLk1hdGguQ2xhbXAoUExBWUVSX0hPTUVfWCArIDIyMCwgdGhpcy5jYW1NaW5YLCB0aGlzLmNhbU1heFgpO1xuICAgIHRoaXMuYXBwbHlDYW1lcmFUcmFuc2Zvcm0oMCwgMCk7XG4gICAgdGhpcy5zZXRDaGFyYWN0ZXJQb3NlKHRoaXMucGxheWVyU3ByaXRlLCAncGxheWVyX2FrYW5lJywgMCk7XG4gICAgdGhpcy5wbGF5ZXJTcHJpdGUuc2V0Um90YXRpb24oMCk7XG4gICAgdGhpcy5wbGF5ZXJTcHJpdGUuY2xlYXJUaW50KCk7XG4gICAgdGhpcy5zZXRDaGFyYWN0ZXJQb3NlKHRoaXMuY3B1U3ByaXRlLCAnY3B1X3N1bWlyZScsIDApO1xuICAgIHRoaXMuY3B1U3ByaXRlLnNldFJvdGF0aW9uKDApO1xuICAgIHRoaXMuY3B1U3ByaXRlLmNsZWFyVGludCgpO1xuICAgIHRoaXMuaW5wdXRNZ3IucmVzZXRQb2ludGVyVGFyZ2V0KCk7XG4gICAgdGhpcy5pbnB1dE1nci5jbGVhckhvbGRzKCk7XG4gICAgdGhpcy5jYW5jZWxDaGFyZ2UoKTtcblxuICAgIHRoaXMuc2V0U2NyZWVuKCdwbGF5aW5nJyk7XG4gICAgdGhpcy51cGRhdGVIdWRUZXh0cygpO1xuICAgIHRoaXMucmVmcmVzaEh1ZEluaygpO1xuICAgIHRoaXMucmVmcmVzaENoYXJhY3RlckZhY2VJbmsoKTtcbiAgICB0aGlzLmJlZ2luUm91bmQoKTtcbiAgfVxuXG4gIHByaXZhdGUgYmVnaW5Sb3VuZCgpOiB2b2lkIHtcbiAgICB0aGlzLnJhbGx5ID0gMDtcbiAgICB0aGlzLnBsYXllclN3aW5nVGltZXIgPSAwO1xuICAgIHRoaXMucGxheWVyU3dpbmdBY3RpdmUgPSAwO1xuICAgIHRoaXMucGxheWVyU3dpbmdDb29sZG93biA9IDA7XG4gICAgdGhpcy5wbGF5ZXJGbGluY2hUaW1lciA9IDA7XG4gICAgdGhpcy5jcHVTd2luZ1RpbWVyID0gMDtcbiAgICB0aGlzLmNwdVN3aW5nQWN0aXZlID0gMDtcbiAgICB0aGlzLmNwdVN3aW5nQ29vbGRvd24gPSAwO1xuICAgIHRoaXMuY3B1RmxpbmNoVGltZXIgPSAwO1xuICAgIHRoaXMuY2FuY2VsQ2hhcmdlKCk7XG5cbiAgICB0aGlzLmhhbmVBY3RpdmUgPSBmYWxzZTtcbiAgICB0aGlzLmhhbmVJc1NtYXNoID0gZmFsc2U7XG4gICAgdGhpcy5oYW5lSXNQb3dlciA9IGZhbHNlO1xuICAgIHRoaXMuaGFuZUlzTG9iID0gZmFsc2U7XG4gICAgdGhpcy5oYW5lR3Jhdml0eU11bHQgPSAxO1xuICAgIHRoaXMuaGFuZURyYWdNdWx0ID0gMTtcbiAgICB0aGlzLmhhbmVTcHJpdGUuc2V0VmlzaWJsZShmYWxzZSk7XG4gICAgdGhpcy5oYW5lU2hhZG93LnNldFZpc2libGUoZmFsc2UpO1xuICAgIHRoaXMudGltaW5nUmluZ1Nwcml0ZS5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICB0aGlzLmNsZWFySGFuZVRyYWlsKCk7XG5cbiAgICB0aGlzLnNlcnZlVGltZXIgPSAwLjg4O1xuICAgIHRoaXMuYXVkaW8ucGxheVJvdW5kU3RhcnQoKTtcbiAgICBjb25zdCBiYW5uZXJMYWJlbCA9IHRoaXMucm91bmQgPT09IDEgPyAnXHU1MkREXHU4Q0EwXHU5NThCXHU1OUNCXHVGRjAxIFx1N0IyQzFcdTYyMjYnIDogYFx1N0IyQyAke3RoaXMucm91bmR9IFx1NjIyNlx1RkYwMWA7XG4gICAgdGhpcy5zaG93QmFubmVyKGJhbm5lckxhYmVsLCAwLjk4KTtcbiAgICAvLyBDZWxlYnJhdG9yeSBzYWt1cmEgcGV0YWwgc3dpcmwgaW4gdGhlIGNvdXJ0eWFyZCBhdCByb3VuZCBzdGFydFxuICAgIHRoaXMuc3Bhd25DZWxlYnJhdGlvbkJ1cnN0KHRoaXMuY2FtWCwgR1JPVU5EX1kgLSAxOTAsIDEwLCB0cnVlKTtcbiAgICB0aGlzLnVwZGF0ZUh1ZFRleHRzKCk7XG4gIH1cblxuICBwcml2YXRlIGNsZWFySGFuZVRyYWlsKCk6IHZvaWQge1xuICAgIHRoaXMuaGFuZVRyYWlsUG9pbnRzLmxlbmd0aCA9IDA7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCB0aGlzLmhhbmVUcmFpbFNwcml0ZXMubGVuZ3RoOyBpKyspIHtcbiAgICAgIHRoaXMuaGFuZVRyYWlsU3ByaXRlc1tpXS5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICB9XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCB0aGlzLmhhbmVHaG9zdFNwcml0ZXMubGVuZ3RoOyBpKyspIHtcbiAgICAgIHRoaXMuaGFuZUdob3N0U3ByaXRlc1tpXS5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIGNhbmNlbENoYXJnZSgpOiB2b2lkIHtcbiAgICB0aGlzLmlzQ2hhcmdpbmcgPSBmYWxzZTtcbiAgICB0aGlzLmNoYXJnZVRpbWUgPSAwO1xuICAgIHRoaXMuY2hhcmdlTWF4Tm90aWZpZWQgPSBmYWxzZTtcbiAgICB0aGlzLmNoYXJnZVNwYXJrVGltZXIgPSAwO1xuICAgIGlmICh0aGlzLmNoYXJnZUNvbnRhaW5lcikge1xuICAgICAgdGhpcy5jaGFyZ2VDb250YWluZXIuc2V0VmlzaWJsZShmYWxzZSk7XG4gICAgfVxuICAgIGlmICh0aGlzLnBsYXllclNwcml0ZSkge1xuICAgICAgdGhpcy5wbGF5ZXJTcHJpdGUuY2xlYXJUaW50KCk7XG4gICAgfVxuICB9XG5cbiAgLyoqIENvbXB1dGVzIGV4YWN0IGluaXRpYWwgKHZ4LCB2eSkgdG8gYXJyaXZlIGF0ICh0YXJnZXRYLCB0YXJnZXRZKSBpbiBmbGlnaHRUaW1lIHVuZGVyIGV4cG9uZW50aWFsIGFpciBkcmFnICovXG4gIHByaXZhdGUgc29sdmVCYWxsaXN0aWNWZWxvY2l0eShcbiAgICBzdGFydFg6IG51bWJlcixcbiAgICBzdGFydFk6IG51bWJlcixcbiAgICB0YXJnZXRYOiBudW1iZXIsXG4gICAgdGFyZ2V0WTogbnVtYmVyLFxuICAgIGZsaWdodFRpbWU6IG51bWJlcixcbiAgICBncmF2aXR5TXVsdDogbnVtYmVyLFxuICAgIGRyYWdNdWx0OiBudW1iZXJcbiAgKTogeyB2eDogbnVtYmVyOyB2eTogbnVtYmVyIH0ge1xuICAgIGNvbnN0IGcgPSBIQU5FX0dSQVZJVFkgKiBncmF2aXR5TXVsdDtcbiAgICBjb25zdCBkID0gSEFORV9BSVJfRFJBR19YICogZHJhZ011bHQ7XG4gICAgY29uc3QgZWZmZWN0aXZlVGltZVggPSBkID4gMC4wMDEgPyAoMSAtIE1hdGguZXhwKC1kICogZmxpZ2h0VGltZSkpIC8gZCA6IGZsaWdodFRpbWU7XG4gICAgY29uc3QgdnggPSAodGFyZ2V0WCAtIHN0YXJ0WCkgLyBNYXRoLm1heCgwLjA1LCBlZmZlY3RpdmVUaW1lWCk7XG4gICAgY29uc3QgdnkgPSAodGFyZ2V0WSAtIHN0YXJ0WSAtIDAuNSAqIGcgKiBmbGlnaHRUaW1lICogZmxpZ2h0VGltZSkgLyBmbGlnaHRUaW1lO1xuICAgIHJldHVybiB7IHZ4LCB2eSB9O1xuICB9XG5cbiAgLyoqIFBpY2tzIGEgdGFyZ2V0IFggd2l0aGluIGZyb250IChcdTMwQ0RcdTMwQzNcdTMwQzhcdTVCQzRcdTMwOEEvXHU2MjRCXHU1MjREKSwgbWlkIChcdTRFMkRcdTU5MkUpLCBvciBkZWVwIChcdTU5NjUpIG9mIHRoZSBzcGVjaWZpZWQgY291cnQgaGFsZiAqL1xuICBwcml2YXRlIHBpY2tDb3VydFpvbmVYKHRhcmdldFNpZGU6IFNpZGUsIHpvbmU6ICdmcm9udCcgfCAnbWlkJyB8ICdkZWVwJyk6IG51bWJlciB7XG4gICAgaWYgKHRhcmdldFNpZGUgPT09ICdwbGF5ZXInKSB7XG4gICAgICBpZiAoem9uZSA9PT0gJ2Zyb250JykgcmV0dXJuIFBoYXNlci5NYXRoLkJldHdlZW4oODM1LCAxMDE1KTtcbiAgICAgIGlmICh6b25lID09PSAnbWlkJykgcmV0dXJuIFBoYXNlci5NYXRoLkJldHdlZW4oNTQ1LCA4MjUpO1xuICAgICAgcmV0dXJuIFBoYXNlci5NYXRoLkJldHdlZW4oMjcwLCA1MzUpO1xuICAgIH1cbiAgICBpZiAoem9uZSA9PT0gJ2Zyb250JykgcmV0dXJuIFBoYXNlci5NYXRoLkJldHdlZW4oMTIyNSwgMTQwNSk7XG4gICAgaWYgKHpvbmUgPT09ICdtaWQnKSByZXR1cm4gUGhhc2VyLk1hdGguQmV0d2VlbigxNDE1LCAxNjk1KTtcbiAgICByZXR1cm4gUGhhc2VyLk1hdGguQmV0d2VlbigxNzA1LCAxOTU1KTtcbiAgfVxuXG4gIHByaXZhdGUgbGF1bmNoU2VydmUoKTogdm9pZCB7XG4gICAgdGhpcy5oYW5lQWN0aXZlID0gdHJ1ZTtcbiAgICB0aGlzLmhhbmVJc1NtYXNoID0gZmFsc2U7XG4gICAgdGhpcy5oYW5lSXNQb3dlciA9IGZhbHNlO1xuICAgIHRoaXMuaGFuZUlzTG9iID0gZmFsc2U7XG4gICAgdGhpcy5oYW5lR3Jhdml0eU11bHQgPSAxLjA7XG4gICAgdGhpcy5oYW5lRHJhZ011bHQgPSAxLjA1O1xuICAgIHRoaXMuY2xlYXJIYW5lVHJhaWwoKTtcbiAgICB0aGlzLmhhbmVTcHJpdGUuc2V0VmlzaWJsZSh0cnVlKTtcbiAgICB0aGlzLmhhbmVTaGFkb3cuc2V0VmlzaWJsZSh0cnVlKTtcblxuICAgIGlmICh0aGlzLm5leHRTZXJ2ZXIgPT09ICdwbGF5ZXInKSB7XG4gICAgICB0aGlzLmhhbmVMYXN0SGl0dGVyID0gJ3BsYXllcic7XG4gICAgICB0aGlzLmhhbmVYID0gdGhpcy5wbGF5ZXJYICsgNTg7XG4gICAgICB0aGlzLmhhbmVZID0gR1JPVU5EX1kgLSAxNDU7XG4gICAgICBjb25zdCB0YXJnZXRYID0gUGhhc2VyLk1hdGguQ2xhbXAodGhpcy5jcHVYIC0gMTEwLCAxMzQwLCAxNjgwKTtcbiAgICAgIGNvbnN0IHZlbCA9IHRoaXMuc29sdmVCYWxsaXN0aWNWZWxvY2l0eShcbiAgICAgICAgdGhpcy5oYW5lWCxcbiAgICAgICAgdGhpcy5oYW5lWSxcbiAgICAgICAgdGFyZ2V0WCxcbiAgICAgICAgR1JPVU5EX1kgLSA3NixcbiAgICAgICAgMS4xOCxcbiAgICAgICAgdGhpcy5oYW5lR3Jhdml0eU11bHQsXG4gICAgICAgIHRoaXMuaGFuZURyYWdNdWx0XG4gICAgICApO1xuICAgICAgdGhpcy5oYW5lVnggPSB2ZWwudng7XG4gICAgICB0aGlzLmhhbmVWeSA9IHZlbC52eTtcbiAgICAgIHRoaXMucGxheWVyU3dpbmdUeXBlID0gJ25vcm1hbCc7XG4gICAgICB0aGlzLnBsYXllclN3aW5nRHVyYXRpb24gPSAwLjIyO1xuICAgICAgdGhpcy5wbGF5ZXJTd2luZ1RpbWVyID0gMC4yMjtcbiAgICAgIHRoaXMuc2V0Q2hhcmFjdGVyUG9zZSh0aGlzLnBsYXllclNwcml0ZSwgJ3BsYXllcl9ha2FuZScsIDIpO1xuICAgICAgdGhpcy5hdWRpby5wbGF5SGl0KCdnb29kJyk7XG4gICAgICB0aGlzLnNwYXduSGl0QnVyc3QodGhpcy5oYW5lWCwgdGhpcy5oYW5lWSwgZmFsc2UsIGZhbHNlKTtcbiAgICB9IGVsc2Uge1xuICAgICAgdGhpcy5oYW5lTGFzdEhpdHRlciA9ICdjcHUnO1xuICAgICAgdGhpcy5oYW5lWCA9IHRoaXMuY3B1WCAtIDU4O1xuICAgICAgdGhpcy5oYW5lWSA9IEdST1VORF9ZIC0gMTQ1O1xuICAgICAgY29uc3QgdGFyZ2V0WCA9IFBoYXNlci5NYXRoLkNsYW1wKHRoaXMucGxheWVyWCArIDExMCwgNTYwLCA5MDApO1xuICAgICAgY29uc3QgdmVsID0gdGhpcy5zb2x2ZUJhbGxpc3RpY1ZlbG9jaXR5KFxuICAgICAgICB0aGlzLmhhbmVYLFxuICAgICAgICB0aGlzLmhhbmVZLFxuICAgICAgICB0YXJnZXRYLFxuICAgICAgICBHUk9VTkRfWSAtIDc2LFxuICAgICAgICAxLjIyLFxuICAgICAgICB0aGlzLmhhbmVHcmF2aXR5TXVsdCxcbiAgICAgICAgdGhpcy5oYW5lRHJhZ011bHRcbiAgICAgICk7XG4gICAgICB0aGlzLmhhbmVWeCA9IHZlbC52eDtcbiAgICAgIHRoaXMuaGFuZVZ5ID0gdmVsLnZ5O1xuICAgICAgdGhpcy5jcHVTd2luZ1R5cGUgPSAnbm9ybWFsJztcbiAgICAgIHRoaXMuY3B1U3dpbmdEdXJhdGlvbiA9IDAuMjI7XG4gICAgICB0aGlzLmNwdVN3aW5nVGltZXIgPSAwLjIyO1xuICAgICAgdGhpcy5zZXRDaGFyYWN0ZXJQb3NlKHRoaXMuY3B1U3ByaXRlLCAnY3B1X3N1bWlyZScsIDIpO1xuICAgICAgdGhpcy5hdWRpby5wbGF5SGl0KCdnb29kJyk7XG4gICAgICB0aGlzLnNwYXduSGl0QnVyc3QodGhpcy5oYW5lWCwgdGhpcy5oYW5lWSwgZmFsc2UsIGZhbHNlKTtcbiAgICB9XG4gICAgdGhpcy5zeW5jQ2hhcmFjdGVyRmFjZUluaygpO1xuICAgIHRoaXMucGxhbkNwdVJldHVybigpO1xuICB9XG5cbiAgcHJpdmF0ZSBzaG93QmFubmVyKHRleHQ6IHN0cmluZywgZHVyYXRpb24gPSAxLjApOiB2b2lkIHtcbiAgICBjb25zdCB2aWV3VyA9IHRoaXMuc2NhbGUud2lkdGg7XG4gICAgY29uc3QgaXNOYXJyb3cgPSB2aWV3VyA8IDUyMDtcbiAgICB0aGlzLmJhbm5lclRleHQuc2V0Rm9udFNpemUoaXNOYXJyb3cgPyAnMjNweCcgOiAnMzZweCcpO1xuICAgIHRoaXMuYmFubmVyVGV4dC5zZXRUZXh0KHRleHQpO1xuICAgIGNvbnN0IHBhZFggPSBpc05hcnJvdyA/IDQ0IDogODY7XG4gICAgY29uc3QgYncgPSBNYXRoLm1pbih2aWV3VyAtIDQ0LCBNYXRoLm1heChpc05hcnJvdyA/IDIxMCA6IDI1MCwgdGhpcy5iYW5uZXJUZXh0LndpZHRoICsgcGFkWCkpO1xuICAgIGNvbnN0IGJoID0gaXNOYXJyb3cgPyA1OCA6IDc0O1xuICAgIGNvbnN0IHRhaWwgPSBpc05hcnJvdyA/IDEyIDogMjI7XG4gICAgdGhpcy5iYW5uZXJCZy5jbGVhcigpO1xuICAgIC8vIEV4cHJlc3NpdmUgSmFwYW5lc2UgaW5rLWJydXNoIHJpYmJvbiBiYWNraW5nIHdpdGggdGFwZXJlZCBicnVzaCB0YWlsc1xuICAgIHRoaXMuYmFubmVyQmcuZmlsbFN0eWxlKDB4MTYwYTA4LCAwLjcyKTtcbiAgICB0aGlzLmJhbm5lckJnLmZpbGxSb3VuZGVkUmVjdCgtYncgLyAyIC0gdGFpbCwgLWJoIC8gMiArIDcsIGJ3ICsgdGFpbCAqIDIsIGJoIC0gMTQsIDEwKTtcbiAgICB0aGlzLmJhbm5lckJnLmZpbGxTdHlsZSgweDUyMTUxMSwgMC45NCk7XG4gICAgdGhpcy5iYW5uZXJCZy5maWxsUm91bmRlZFJlY3QoLWJ3IC8gMiwgLWJoIC8gMiwgYncsIGJoLCAxNik7XG4gICAgLy8gR29sZCBkb3VibGUgZnJhbWUgKyBmZXN0aXZlIGNvcm5lciBkaWFtb25kIGFjY2VudHNcbiAgICB0aGlzLmJhbm5lckJnLmxpbmVTdHlsZSgzLjUsIDB4ZmZkOTdkLCAxKTtcbiAgICB0aGlzLmJhbm5lckJnLnN0cm9rZVJvdW5kZWRSZWN0KC1idyAvIDIsIC1iaCAvIDIsIGJ3LCBiaCwgMTYpO1xuICAgIHRoaXMuYmFubmVyQmcubGluZVN0eWxlKDEuNSwgMHhmZmY1ZDYsIDAuNTUpO1xuICAgIHRoaXMuYmFubmVyQmcuc3Ryb2tlUm91bmRlZFJlY3QoLWJ3IC8gMiArIDYsIC1iaCAvIDIgKyA2LCBidyAtIDEyLCBiaCAtIDEyLCAxMSk7XG4gICAgdGhpcy5iYW5uZXJCZy5maWxsU3R5bGUoMHhmZmQ5N2QsIDAuOTUpO1xuICAgIHRoaXMuYmFubmVyQmcuZmlsbENpcmNsZSgtYncgLyAyICsgMTQsIDAsIGlzTmFycm93ID8gNCA6IDUpO1xuICAgIHRoaXMuYmFubmVyQmcuZmlsbENpcmNsZShidyAvIDIgLSAxNCwgMCwgaXNOYXJyb3cgPyA0IDogNSk7XG5cbiAgICB0aGlzLmJhbm5lckNvbnRhaW5lci5zZXRWaXNpYmxlKHRydWUpO1xuICAgIHRoaXMuYmFubmVyQ29udGFpbmVyLnNldFNjYWxlKDEuMjIsIDAuNzIpO1xuICAgIHRoaXMuYmFubmVyQ29udGFpbmVyLnNldEFscGhhKDEpO1xuICAgIHRoaXMuYmFubmVyVGltZXIgPSBkdXJhdGlvbjtcbiAgfVxuXG4gIHByaXZhdGUgdXBkYXRlSHVkVGV4dHMoKTogdm9pZCB7XG4gICAgY29uc3QgZGlmZkxhYmVsID0gRElGRklDVUxUWV9DT05GSUdTW3RoaXMuZGlmZmljdWx0eV0ubGFiZWw7XG4gICAgdGhpcy5odWRSb3VuZFRleHQuc2V0VGV4dChgXHU3QjJDJHtNYXRoLm1pbih0aGlzLnJvdW5kLCBNQVhfUk9VTkRTKX1cdTYyMjYgLyBcdTUxNjgke01BWF9ST1VORFN9XHU2MjI2XHVGRjA4JHtkaWZmTGFiZWx9XHVGRjA5YCk7XG4gICAgdGhpcy5odWRSYWxseVRleHQuc2V0VGV4dChgXHUzMEU5XHUzMEVBXHUzMEZDICR7dGhpcy5yYWxseX1gKTtcbiAgICB0aGlzLmh1ZFBsYXllclNjb3JlVGV4dC5zZXRUZXh0KFN0cmluZyh0aGlzLnBsYXllclNjb3JlKSk7XG4gICAgdGhpcy5odWRDcHVTY29yZVRleHQuc2V0VGV4dChTdHJpbmcodGhpcy5jcHVTY29yZSkpO1xuICB9XG5cbiAgdXBkYXRlKF90aW1lOiBudW1iZXIsIGRlbHRhTXM6IG51bWJlcik6IHZvaWQge1xuICAgIGlmICh0aGlzLnBhdXNlZCkgcmV0dXJuO1xuICAgIGNvbnN0IGR0ID0gTWF0aC5taW4oZGVsdGFNcyAvIDEwMDAsIDAuMDUpO1xuICAgIHRoaXMuc3RlcFNpbXVsYXRpb24oZHQpO1xuICB9XG5cbiAgcHVibGljIHN0ZXBTaW11bGF0aW9uKGR0OiBudW1iZXIpOiB2b2lkIHtcbiAgICB0aGlzLmVsYXBzZWRUaW1lICs9IGR0O1xuICAgIHRoaXMudXBkYXRlTGFudGVybkdsb3dzKCk7XG4gICAgdGhpcy51cGRhdGVQZXRhbHMoZHQpO1xuICAgIHRoaXMudXBkYXRlQ2FsbG91dHMoZHQpO1xuICAgIHRoaXMudXBkYXRlQnVyc3RzKGR0KTtcbiAgICB0aGlzLnVwZGF0ZVdpbmRTdHJlYWtzKGR0KTtcbiAgICB0aGlzLnVwZGF0ZUltcGFjdFJpbmcoZHQpO1xuICAgIHRoaXMudXBkYXRlSW5rU3BsYXNoKGR0KTtcbiAgICB0aGlzLnVwZGF0ZVN3aW5nQXJjcyhkdCk7XG5cbiAgICBjb25zdCBwcmV2TW9kZSA9IHRoaXMuaW5wdXRNZ3IuZ2V0TW9kZSgpO1xuICAgIGNvbnN0IGlucHV0ID0gdGhpcy5pbnB1dE1nci5wb2xsKCk7XG4gICAgaWYgKGlucHV0Lm1vZGUgIT09IHByZXZNb2RlKSB7XG4gICAgICB0aGlzLnVwZGF0ZUhpbnRCYXIodGhpcy5zY2FsZS53aWR0aCwgdGhpcy5zY2FsZS5oZWlnaHQpO1xuICAgICAgY29uc3Qgc2hvd1RvdWNoID1cbiAgICAgICAgdGhpcy5zY3JlZW4gPT09ICdwbGF5aW5nJyAmJlxuICAgICAgICAoaW5wdXQubW9kZSA9PT0gJ3RvdWNoJyB8fCB3aW5kb3cubWF0Y2hNZWRpYT8uKCcocG9pbnRlcjogY29hcnNlKScpLm1hdGNoZXMpO1xuICAgICAgdGhpcy50b3VjaFN3aW5nQ29udGFpbmVyLnNldFZpc2libGUoc2hvd1RvdWNoKTtcbiAgICAgIHRoaXMudG91Y2hVcHBlckNvbnRhaW5lci5zZXRWaXNpYmxlKHNob3dUb3VjaCk7XG4gICAgfVxuXG4gICAgaWYgKHRoaXMuYmFubmVyVGltZXIgPiAwKSB7XG4gICAgICB0aGlzLmJhbm5lclRpbWVyIC09IGR0O1xuICAgICAgdGhpcy5iYW5uZXJDb250YWluZXIuc2V0U2NhbGUoXG4gICAgICAgIFBoYXNlci5NYXRoLkxpbmVhcih0aGlzLmJhbm5lckNvbnRhaW5lci5zY2FsZVgsIDEsIE1hdGgubWluKDEsIGR0ICogMTYpKSxcbiAgICAgICAgUGhhc2VyLk1hdGguTGluZWFyKHRoaXMuYmFubmVyQ29udGFpbmVyLnNjYWxlWSwgMSwgTWF0aC5taW4oMSwgZHQgKiAxNikpXG4gICAgICApO1xuICAgICAgaWYgKHRoaXMuYmFubmVyVGltZXIgPCAwLjE4KSB7XG4gICAgICAgIHRoaXMuYmFubmVyQ29udGFpbmVyLnNldEFscGhhKE1hdGgubWF4KDAsIHRoaXMuYmFubmVyVGltZXIgLyAwLjE4KSk7XG4gICAgICB9XG4gICAgICBpZiAodGhpcy5iYW5uZXJUaW1lciA8PSAwKSB7XG4gICAgICAgIHRoaXMuYmFubmVyQ29udGFpbmVyLnNldFZpc2libGUoZmFsc2UpO1xuICAgICAgICB0aGlzLmJhbm5lckNvbnRhaW5lci5zZXRBbHBoYSgxKTtcbiAgICAgIH1cbiAgICB9XG5cbiAgICAvLyBTbW9vdGggY2FtZXJhIHBhbiArIHNjcmVlbiBzaGFrZSBvbiB3b3JsZFJvb3QgKHNpbmdsZSBjYW1lcmEsIHplcm8gbWF0cml4IG92ZXJoZWFkKVxuICAgIHRoaXMudXBkYXRlQ2FtZXJhUGFuKGR0KTtcbiAgICBsZXQgc2hha2VYID0gMDtcbiAgICBsZXQgc2hha2VZID0gMDtcbiAgICBpZiAodGhpcy5zaGFrZVRpbWVyID4gMCkge1xuICAgICAgdGhpcy5zaGFrZVRpbWVyID0gTWF0aC5tYXgoMCwgdGhpcy5zaGFrZVRpbWVyIC0gZHQpO1xuICAgICAgY29uc3QgcmF0aW8gPSB0aGlzLnNoYWtlVGltZXIgLyBNYXRoLm1heCh0aGlzLnNoYWtlTWF4VGltZXIsIDAuMDEpO1xuICAgICAgY29uc3QgbWFnID0gdGhpcy5zaGFrZUludGVuc2l0eSAqIHJhdGlvICogdGhpcy53b3JsZFpvb207XG4gICAgICBzaGFrZVggPSAoTWF0aC5yYW5kb20oKSAtIDAuNSkgKiBtYWcgKiAyO1xuICAgICAgc2hha2VZID0gKE1hdGgucmFuZG9tKCkgLSAwLjUpICogbWFnICogMjtcbiAgICB9XG4gICAgdGhpcy5hcHBseUNhbWVyYVRyYW5zZm9ybShzaGFrZVgsIHNoYWtlWSk7XG4gICAgdGhpcy51cGRhdGVPZmZzY3JlZW5JbmRpY2F0b3JzKCk7XG5cbiAgICBpZiAodGhpcy5zY3JlZW4gPT09ICd0aXRsZScpIHtcbiAgICAgIHRoaXMuYW5pbWF0ZUlkbGVQb3NlKCk7XG4gICAgICBpZiAoaW5wdXQubWVudURpciAhPT0gMCkge1xuICAgICAgICBjb25zdCBpZHggPSBESUZGSUNVTFRZX09SREVSLmluZGV4T2YodGhpcy5kaWZmaWN1bHR5KTtcbiAgICAgICAgY29uc3QgbmV4dElkeCA9IFBoYXNlci5NYXRoLkNsYW1wKGlkeCArIGlucHV0Lm1lbnVEaXIsIDAsIERJRkZJQ1VMVFlfT1JERVIubGVuZ3RoIC0gMSk7XG4gICAgICAgIGlmIChuZXh0SWR4ICE9PSBpZHgpIHtcbiAgICAgICAgICB0aGlzLnNldERpZmZpY3VsdHkoRElGRklDVUxUWV9PUkRFUltuZXh0SWR4XSk7XG4gICAgICAgICAgdGhpcy5hdWRpby5wbGF5VWlDbGljaygpO1xuICAgICAgICB9XG4gICAgICB9XG4gICAgICBpZiAoaW5wdXQuY29uZmlybVByZXNzZWQpIHtcbiAgICAgICAgdGhpcy5hdWRpby51bmxvY2soKTtcbiAgICAgICAgdGhpcy5hdWRpby5wbGF5VWlDbGljaygpO1xuICAgICAgICB0aGlzLnN0YXJ0TWF0Y2goKTtcbiAgICAgIH1cbiAgICAgIHJldHVybjtcbiAgICB9XG5cbiAgICBpZiAodGhpcy5zY3JlZW4gPT09ICdjZWxlYnJhdGlvbicpIHtcbiAgICAgIHRoaXMuY2VsZWJyYXRpb25UaW1lciArPSBkdDtcbiAgICAgIHRoaXMudXBkYXRlQ29uZmV0dGkoZHQpO1xuICAgICAgdGhpcy51cGRhdGVDZWxlYnJhdGlvbkNoYXJhY3RlcnMoZHQpO1xuICAgICAgaWYgKFxuICAgICAgICB0aGlzLmNlbGVicmF0aW9uVGltZXIgPj0gMi40NSB8fFxuICAgICAgICAodGhpcy5jZWxlYnJhdGlvblRpbWVyID49IDAuNzUgJiZcbiAgICAgICAgICAoaW5wdXQuY29uZmlybVByZXNzZWQgfHwgaW5wdXQuc3dpbmdSZWxlYXNlVHlwZSAhPT0gbnVsbCkpXG4gICAgICApIHtcbiAgICAgICAgdGhpcy5lbnRlckdhbWVPdmVyU2NyZWVuKCk7XG4gICAgICB9XG4gICAgICByZXR1cm47XG4gICAgfVxuXG4gICAgaWYgKHRoaXMuc2NyZWVuID09PSAnZ2FtZW92ZXInKSB7XG4gICAgICB0aGlzLnVwZGF0ZUNvbmZldHRpKGR0KTtcbiAgICAgIHRoaXMudXBkYXRlQ2VsZWJyYXRpb25DaGFyYWN0ZXJzKGR0KTtcbiAgICAgIHRoaXMudXBkYXRlUmVzdWx0U3RhbXBBbmltYXRpb24oZHQpO1xuICAgICAgaWYgKGlucHV0LmNvbmZpcm1QcmVzc2VkKSB7XG4gICAgICAgIHRoaXMuYXVkaW8ucGxheVVpQ2xpY2soKTtcbiAgICAgICAgdGhpcy5zdGFydE1hdGNoKCk7XG4gICAgICB9XG4gICAgICByZXR1cm47XG4gICAgfVxuXG4gICAgaWYgKHRoaXMuc2NyZWVuID09PSAncGVuYWx0eScpIHtcbiAgICAgIHRoaXMudXBkYXRlUGVuYWx0eUFuaW1hdGlvbihkdCwgaW5wdXQuY29uZmlybVByZXNzZWQgfHwgaW5wdXQuc3dpbmdSZWxlYXNlVHlwZSAhPT0gbnVsbCk7XG4gICAgICByZXR1cm47XG4gICAgfVxuXG4gICAgLy8gUGxheWluZyBzdGF0ZVxuICAgIGlmICh0aGlzLmhpdFN0b3BUaW1lciA+IDApIHtcbiAgICAgIHRoaXMuaGl0U3RvcFRpbWVyID0gTWF0aC5tYXgoMCwgdGhpcy5oaXRTdG9wVGltZXIgLSBkdCk7XG4gICAgICByZXR1cm47XG4gICAgfVxuXG4gICAgaWYgKHRoaXMuc2VydmVUaW1lciA+IDApIHtcbiAgICAgIHRoaXMuc2VydmVUaW1lciAtPSBkdDtcbiAgICAgIHRoaXMudXBkYXRlUGxheWVyTW92ZW1lbnQoZHQsIGlucHV0KTtcbiAgICAgIHRoaXMudXBkYXRlQ3B1QUkoZHQpO1xuICAgICAgdGhpcy5zeW5jQ2hhcmFjdGVyU3ByaXRlcygpO1xuICAgICAgaWYgKHRoaXMuc2VydmVUaW1lciA8PSAwKSB7XG4gICAgICAgIHRoaXMubGF1bmNoU2VydmUoKTtcbiAgICAgIH1cbiAgICAgIHJldHVybjtcbiAgICB9XG5cbiAgICB0aGlzLnVwZGF0ZVBsYXllck1vdmVtZW50KGR0LCBpbnB1dCk7XG4gICAgdGhpcy51cGRhdGVQbGF5ZXJDaGFyZ2VBbmRTd2luZyhkdCwgaW5wdXQuY2hhcmdlSG9sZFR5cGUsIGlucHV0LnN3aW5nUmVsZWFzZVR5cGUpO1xuICAgIHRoaXMudXBkYXRlQ3B1QUkoZHQpO1xuICAgIHRoaXMudXBkYXRlQ3B1U3dpbmcoZHQpO1xuICAgIHRoaXMudXBkYXRlSGFuZShkdCk7XG4gICAgdGhpcy5zeW5jQ2hhcmFjdGVyU3ByaXRlcygpO1xuICB9XG5cbiAgcHJpdmF0ZSB1cGRhdGVMYW50ZXJuR2xvd3MoKTogdm9pZCB7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCB0aGlzLmxhbnRlcm5HbG93cy5sZW5ndGg7IGkrKykge1xuICAgICAgY29uc3QgZyA9IHRoaXMubGFudGVybkdsb3dzW2ldO1xuICAgICAgY29uc3Qgd2F2ZSA9IDAuODYgKyBNYXRoLnNpbih0aGlzLmVsYXBzZWRUaW1lICogMi4yICsgZy5waGFzZSkgKiAwLjE0O1xuICAgICAgZy5zcHJpdGUuc2V0QWxwaGEoZy5iYXNlQWxwaGEgKiB3YXZlKTtcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIHVwZGF0ZUNvbmZldHRpKGR0OiBudW1iZXIpOiB2b2lkIHtcbiAgICBjb25zdCB3ID0gdGhpcy5zY2FsZS53aWR0aDtcbiAgICBjb25zdCBoID0gdGhpcy5zY2FsZS5oZWlnaHQ7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCB0aGlzLmNvbmZldHRpUG9vbC5sZW5ndGg7IGkrKykge1xuICAgICAgY29uc3QgYyA9IHRoaXMuY29uZmV0dGlQb29sW2ldO1xuICAgICAgYy5zd2F5UGhhc2UgKz0gZHQgKiAyLjg7XG4gICAgICBjLnNwcml0ZS54ICs9IChjLnZ4ICsgTWF0aC5zaW4oYy5zd2F5UGhhc2UpICogNDIpICogZHQ7XG4gICAgICBjLnNwcml0ZS55ICs9IGMudnkgKiBkdDtcbiAgICAgIGMuc3ByaXRlLnJvdGF0aW9uICs9IGMucm90U3BlZWQgKiBkdDtcbiAgICAgIC8vIDNEIHR1bWJsaW5nIGZsdXR0ZXIgZWZmZWN0IHZpYSBZIHNjYWxlIG9zY2lsbGF0aW9uXG4gICAgICBjb25zdCBmbHV0dGVyID0gMC4zNSArIE1hdGguYWJzKE1hdGguc2luKHRoaXMuZWxhcHNlZFRpbWUgKiBjLmZsdXR0ZXJTcGVlZCArIGMuc3dheVBoYXNlKSkgKiAwLjY1O1xuICAgICAgYy5zcHJpdGUuc2V0U2NhbGUoYy5iYXNlU2NhbGUsIGMuYmFzZVNjYWxlICogZmx1dHRlcik7XG4gICAgICBpZiAoYy5zcHJpdGUueSA+IGggKyAyOCkge1xuICAgICAgICBjLnNwcml0ZS55ID0gLTI0O1xuICAgICAgICBjLnNwcml0ZS54ID0gUGhhc2VyLk1hdGguQmV0d2VlbigwLCB3KTtcbiAgICAgIH1cbiAgICAgIGlmIChjLnNwcml0ZS54IDwgLTMwKSBjLnNwcml0ZS54ID0gdyArIDI0O1xuICAgICAgaWYgKGMuc3ByaXRlLnggPiB3ICsgMzApIGMuc3ByaXRlLnggPSAtMjQ7XG4gICAgfVxuICB9XG5cbiAgcHJpdmF0ZSBiZWdpbk1hdGNoQ2VsZWJyYXRpb24oKTogdm9pZCB7XG4gICAgdGhpcy5jZWxlYnJhdGlvblRpbWVyID0gMDtcbiAgICB0aGlzLmNlbGVicmF0aW9uSnVtcENvdW50ID0gMDtcbiAgICB0aGlzLmNlbGVicmF0aW9uU3BhcmtUaW1lciA9IDA7XG4gICAgdGhpcy5wbGF5ZXJYID0gUExBWUVSX1JFU1VMVF9YO1xuICAgIHRoaXMuY3B1WCA9IENQVV9SRVNVTFRfWDtcbiAgICB0aGlzLmhhbmVBY3RpdmUgPSBmYWxzZTtcbiAgICB0aGlzLmhhbmVTcHJpdGUuc2V0VmlzaWJsZShmYWxzZSk7XG4gICAgdGhpcy5oYW5lU2hhZG93LnNldFZpc2libGUoZmFsc2UpO1xuICAgIHRoaXMudGltaW5nUmluZ1Nwcml0ZS5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICB0aGlzLmNsZWFySGFuZVRyYWlsKCk7XG5cbiAgICAvLyBSZXNldCBjb25mZXR0aSBhY3Jvc3MgdG9wIG9mIHNjcmVlbiBmb3IgZHJhbWF0aWMgY2VsZWJyYXRvcnkgc2hvd2VyXG4gICAgY29uc3QgdyA9IHRoaXMuc2NhbGUud2lkdGg7XG4gICAgY29uc3QgaCA9IHRoaXMuc2NhbGUuaGVpZ2h0O1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgdGhpcy5jb25mZXR0aVBvb2wubGVuZ3RoOyBpKyspIHtcbiAgICAgIHRoaXMuY29uZmV0dGlQb29sW2ldLnNwcml0ZS5zZXRQb3NpdGlvbihcbiAgICAgICAgUGhhc2VyLk1hdGguQmV0d2VlbigwLCB3KSxcbiAgICAgICAgUGhhc2VyLk1hdGguQmV0d2VlbigtaCAqIDAuNCwgaCAqIDAuNilcbiAgICAgICk7XG4gICAgfVxuXG4gICAgdGhpcy5zZXRTY3JlZW4oJ2NlbGVicmF0aW9uJyk7XG4gICAgY29uc3QgcGxheWVyV29uID0gdGhpcy5wbGF5ZXJTY29yZSA+IHRoaXMuY3B1U2NvcmU7XG4gICAgaWYgKHBsYXllcldvbikge1xuICAgICAgdGhpcy5hdWRpby5wbGF5VmljdG9yeSgpO1xuICAgICAgdGhpcy5zaG93QmFubmVyKCdcdUQ4M0NcdURGOEEgXHU2QzdBXHU3NzQwXHVGRjAxXHUzMDQyXHUzMDRCXHUzMDZEXHUzMDZFXHU1MkREXHU1MjI5XHVGRjAxIFx1RDgzQ1x1REY4QScsIDIuMik7XG4gICAgICB0aGlzLnNwYXduQ2VsZWJyYXRpb25CdXJzdCh0aGlzLnBsYXllclgsIEdST1VORF9ZIC0gMTQwLCAyMiwgdHJ1ZSk7XG4gICAgfSBlbHNlIHtcbiAgICAgIHRoaXMuYXVkaW8ucGxheURlZmVhdCgpO1xuICAgICAgdGhpcy5zaG93QmFubmVyKCdcdUQ4M0RcdUREOENcdUZFMEYgXHU2QzdBXHU3NzQwXHVGRjAxXHUzMDU5XHUzMDdGXHUzMDhDXHUzMDZFXHU1MkREXHU1MjI5XHVGRjAxIFx1RDgzRFx1REQ4Q1x1RkUwRicsIDIuMik7XG4gICAgICB0aGlzLnNwYXduQ2VsZWJyYXRpb25CdXJzdCh0aGlzLmNwdVgsIEdST1VORF9ZIC0gMTQwLCAyMCwgdHJ1ZSk7XG4gICAgfVxuICAgIHRoaXMudXBkYXRlQ2VsZWJyYXRpb25DaGFyYWN0ZXJzKDApO1xuICB9XG5cbiAgcHJpdmF0ZSBlbnRlckdhbWVPdmVyU2NyZWVuKCk6IHZvaWQge1xuICAgIHRoaXMucmVzdWx0UmV2ZWFsVGltZXIgPSAwO1xuICAgIHRoaXMucmVzdWx0U3RhbXBQbGF5ZWQgPSBmYWxzZTtcbiAgICB0aGlzLmJhbm5lclRpbWVyID0gMDtcbiAgICB0aGlzLmJhbm5lckNvbnRhaW5lci5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICB0aGlzLnNldFNjcmVlbignZ2FtZW92ZXInKTtcbiAgICB0aGlzLnVwZGF0ZUNlbGVicmF0aW9uQ2hhcmFjdGVycygwKTtcbiAgfVxuXG4gIC8qKlxuICAgKiBBbmltYXRlcyB0aGUgcG9zdC1tYXRjaCBXaW5uZXIgKGpveWZ1bCByZXBlYXRlZCBqdW1wcyB3aXRoIHNxdWFzaC1hbmQtc3RyZXRjaCxcbiAgICogZ29sZGVuIGF1cmEsIGFuZCBjZWxlYnJhdG9yeSBidXJzdHMpIGFuZCBMb3NlciAoZGVqZWN0ZWQgc2x1bXBlZCBzaWdoaW5nIHdpdGhcbiAgICogY29taWMgZ2xvb20gbGluZXMsIGRyaXBwaW5nIHN3ZWF0IGRyb3AsIGFuZCBpbmstY292ZXJlZCBmYWNlIGNsZWFybHkgdmlzaWJsZSkuXG4gICAqL1xuICBwcml2YXRlIHVwZGF0ZUNlbGVicmF0aW9uQ2hhcmFjdGVycyhkdDogbnVtYmVyKTogdm9pZCB7XG4gICAgY29uc3QgcGxheWVyV29uID0gdGhpcy5wbGF5ZXJTY29yZSA+IHRoaXMuY3B1U2NvcmU7XG4gICAgY29uc3Qgd2lubmVyU3ByaXRlID0gcGxheWVyV29uID8gdGhpcy5wbGF5ZXJTcHJpdGUgOiB0aGlzLmNwdVNwcml0ZTtcbiAgICBjb25zdCB3aW5uZXJTaGFkb3cgPSBwbGF5ZXJXb24gPyB0aGlzLnBsYXllclNoYWRvdyA6IHRoaXMuY3B1U2hhZG93O1xuICAgIGNvbnN0IHdpbm5lclRleCA9IHBsYXllcldvbiA/ICdwbGF5ZXJfYWthbmVfcmVzdWx0JyA6ICdjcHVfc3VtaXJlX3Jlc3VsdCc7XG4gICAgY29uc3Qgd2lubmVyWCA9IHBsYXllcldvbiA/IHRoaXMucGxheWVyWCA6IHRoaXMuY3B1WDtcblxuICAgIGNvbnN0IGxvc2VyU3ByaXRlID0gcGxheWVyV29uID8gdGhpcy5jcHVTcHJpdGUgOiB0aGlzLnBsYXllclNwcml0ZTtcbiAgICBjb25zdCBsb3NlclNoYWRvdyA9IHBsYXllcldvbiA/IHRoaXMuY3B1U2hhZG93IDogdGhpcy5wbGF5ZXJTaGFkb3c7XG4gICAgY29uc3QgbG9zZXJUZXggPSBwbGF5ZXJXb24gPyAnY3B1X3N1bWlyZV9yZXN1bHQnIDogJ3BsYXllcl9ha2FuZV9yZXN1bHQnO1xuICAgIGNvbnN0IGxvc2VyWCA9IHBsYXllcldvbiA/IHRoaXMuY3B1WCA6IHRoaXMucGxheWVyWDtcblxuICAgIC8vIDEuIFdpbm5lcjogRW5lcmdldGljIHJoeXRobWljIHZpY3RvcnkganVtcHMhXG4gICAgY29uc3QganVtcFBlcmlvZCA9IDAuNjI7XG4gICAgY29uc3QganVtcElkeCA9IE1hdGguZmxvb3IodGhpcy5lbGFwc2VkVGltZSAvIGp1bXBQZXJpb2QpO1xuICAgIGNvbnN0IHBoYXNlID0gKHRoaXMuZWxhcHNlZFRpbWUgJSBqdW1wUGVyaW9kKSAvIGp1bXBQZXJpb2Q7XG5cbiAgICBsZXQgd3kgPSBHUk9VTkRfWTtcbiAgICBsZXQgd3N4ID0gMC42NjtcbiAgICBsZXQgd3N5ID0gMC42NjtcbiAgICBsZXQgd3JvdCA9IDA7XG4gICAgbGV0IGhlaWdodE5vcm0gPSAwO1xuXG4gICAgaWYgKHBoYXNlIDwgMC4xNikge1xuICAgICAgLy8gQW50aWNpcGF0aW9uIGNyb3VjaCBiZWZvcmUgbGVhcGluZ1xuICAgICAgY29uc3QgYyA9IE1hdGguc2luKChwaGFzZSAvIDAuMTYpICogTWF0aC5QSSk7XG4gICAgICB3eSA9IEdST1VORF9ZICsgYyAqIDU7XG4gICAgICB3c3ggPSAwLjY2ICsgYyAqIDAuMDU1O1xuICAgICAgd3N5ID0gMC42NiAtIGMgKiAwLjA1NTtcbiAgICAgIHdyb3QgPSAwO1xuICAgIH0gZWxzZSBpZiAocGhhc2UgPCAwLjg0KSB7XG4gICAgICAvLyBKb3lmdWwgbWlkLWFpciBhcmNcbiAgICAgIGNvbnN0IGFpclQgPSAocGhhc2UgLSAwLjE2KSAvIDAuNjg7XG4gICAgICBoZWlnaHROb3JtID0gTWF0aC5zaW4oYWlyVCAqIE1hdGguUEkpO1xuICAgICAgd3kgPSBHUk9VTkRfWSAtIGhlaWdodE5vcm0gKiA3NjtcbiAgICAgIGNvbnN0IHN0cmV0Y2ggPSBNYXRoLnNpbihhaXJUICogTWF0aC5QSSkgKiAwLjA0O1xuICAgICAgd3N4ID0gMC42NiAtIHN0cmV0Y2ggKiAwLjY7XG4gICAgICB3c3kgPSAwLjY2ICsgc3RyZXRjaDtcbiAgICAgIHdyb3QgPSBNYXRoLnNpbihhaXJUICogTWF0aC5QSSkgKiAoanVtcElkeCAlIDIgPT09IDAgPyAtMC4wNTUgOiAwLjA1NSk7XG4gICAgfSBlbHNlIHtcbiAgICAgIC8vIEJvdW5jeSBsYW5kaW5nIHNxdWFzaFxuICAgICAgY29uc3QgbCA9IE1hdGguc2luKCgocGhhc2UgLSAwLjg0KSAvIDAuMTYpICogTWF0aC5QSSk7XG4gICAgICB3eSA9IEdST1VORF9ZICsgbCAqIDQ7XG4gICAgICB3c3ggPSAwLjY2ICsgbCAqIDAuMDU7XG4gICAgICB3c3kgPSAwLjY2IC0gbCAqIDAuMDQ1O1xuICAgICAgd3JvdCA9IDA7XG4gICAgfVxuXG4gICAgLy8gVHJpZ2dlciBjZWxlYnJhdG9yeSBzcGFya2xlcyAmIGR1c3QgcHVmZiBvbiBlYWNoIG5ldyBqdW1wIHRha2VvZmZcbiAgICBpZiAodGhpcy5zY3JlZW4gPT09ICdjZWxlYnJhdGlvbicgJiYgcGhhc2UgPj0gMC4xNiAmJiBwaGFzZSA8IDAuMjQgJiYgdGhpcy5jZWxlYnJhdGlvbkp1bXBDb3VudCA8PSBqdW1wSWR4KSB7XG4gICAgICB0aGlzLmNlbGVicmF0aW9uSnVtcENvdW50ID0ganVtcElkeCArIDE7XG4gICAgICB0aGlzLnNwYXduRHVzdFB1ZmYod2lubmVyWCwgR1JPVU5EX1kgKyAyLCAwKTtcbiAgICAgIHRoaXMuc3Bhd25DZWxlYnJhdGlvbkJ1cnN0KHdpbm5lclgsIEdST1VORF9ZIC0gMTUwLCAxMiwgZmFsc2UpO1xuICAgICAgaWYgKHRoaXMuY2VsZWJyYXRpb25UaW1lciA8IDIuMSkge1xuICAgICAgICB0aGlzLmF1ZGlvLnBsYXlKdW1wQ2hlZXIoKTtcbiAgICAgIH1cbiAgICB9XG5cbiAgICB0aGlzLnNldENoYXJhY3RlclBvc2Uod2lubmVyU3ByaXRlLCB3aW5uZXJUZXgsIDApO1xuICAgIHdpbm5lclNwcml0ZS5jbGVhclRpbnQoKTtcbiAgICB3aW5uZXJTcHJpdGUuc2V0UG9zaXRpb24od2lubmVyWCwgd3kpO1xuICAgIHdpbm5lclNwcml0ZS5zZXRTY2FsZSh3c3gsIHdzeSk7XG4gICAgd2lubmVyU3ByaXRlLnNldFJvdGF0aW9uKHdyb3QpO1xuXG4gICAgd2lubmVyU2hhZG93LnNldFBvc2l0aW9uKHdpbm5lclgsIEdST1VORF9ZICsgNCk7XG4gICAgd2lubmVyU2hhZG93LnNldERpc3BsYXlTaXplKDk2ICogKDEgLSBoZWlnaHROb3JtICogMC4zNiksIDI0ICogKDEgLSBoZWlnaHROb3JtICogMC4zNikpO1xuICAgIHdpbm5lclNoYWRvdy5zZXRBbHBoYSgwLjk1IC0gaGVpZ2h0Tm9ybSAqIDAuNDUpO1xuXG4gICAgLy8gUmFkaWFudCBnb2xkZW4gYXVyYSBiZWhpbmQgd2lubmVyXG4gICAgdGhpcy53aW5uZXJBdXJhU3ByaXRlLnNldFZpc2libGUodHJ1ZSk7XG4gICAgdGhpcy53aW5uZXJBdXJhU3ByaXRlLnNldFBvc2l0aW9uKHdpbm5lclgsIHd5IC0gMTE1KTtcbiAgICB0aGlzLndpbm5lckF1cmFTcHJpdGUuc2V0Um90YXRpb24odGhpcy5lbGFwc2VkVGltZSAqIDAuNyk7XG4gICAgY29uc3QgYXVyYVB1bHNlID0gMS4yOCArIE1hdGguc2luKHRoaXMuZWxhcHNlZFRpbWUgKiA1LjIpICogMC4xNDtcbiAgICB0aGlzLndpbm5lckF1cmFTcHJpdGUuc2V0U2NhbGUoYXVyYVB1bHNlKTtcbiAgICB0aGlzLndpbm5lckF1cmFTcHJpdGUuc2V0QWxwaGEoMC42Mik7XG5cbiAgICAvLyBQZXJpb2RpYyBhbWJpZW50IHNwYXJrbGVzIGFyb3VuZCB3aW5uZXIgZHVyaW5nIGNlbGVicmF0aW9uXG4gICAgdGhpcy5jZWxlYnJhdGlvblNwYXJrVGltZXIgLT0gZHQ7XG4gICAgaWYgKHRoaXMuY2VsZWJyYXRpb25TcGFya1RpbWVyIDw9IDApIHtcbiAgICAgIHRoaXMuY2VsZWJyYXRpb25TcGFya1RpbWVyID0gMC4yMjtcbiAgICAgIHRoaXMuc3Bhd25DaGFyZ2VTcGFyayhcbiAgICAgICAgd2lubmVyWCArIFBoYXNlci5NYXRoLkJldHdlZW4oLTU4LCA1OCksXG4gICAgICAgIHd5IC0gUGhhc2VyLk1hdGguQmV0d2Vlbig1MCwgMjEwKSxcbiAgICAgICAgTWF0aC5yYW5kb20oKSA8IDAuNSA/IDB4ZmZlNDZiIDogMHhmZmIzY2NcbiAgICAgICk7XG4gICAgfVxuXG4gICAgLy8gMi4gTG9zZXI6IFNsdW1wZWQgc2hvdWxkZXJzICYgaGFuZ2luZyBoZWFkIChcdTk4MDVcdTU3ODJcdTMwOENcdTMwNjZcdTZCOEJcdTVGRjVcdTMwNENcdTMwOEIpICsgY29taWMgZ2xvb20gbGluZXMgJiBzd2VhdCBkcm9wXG4gICAgY29uc3Qgc2lnaCA9IDAuNSArIDAuNSAqIE1hdGguc2luKHRoaXMuZWxhcHNlZFRpbWUgKiAzLjQpO1xuICAgIGNvbnN0IHRyZW1ibGUgPSBNYXRoLnNpbih0aGlzLmVsYXBzZWRUaW1lICogMjIpICogMC42O1xuICAgIGNvbnN0IGxlYW5TaWduID0gcGxheWVyV29uID8gLTEgOiAxOyAvLyBkcm9vcCBzbGlnaHRseSBpbndhcmRcbiAgICB0aGlzLnNldENoYXJhY3RlclBvc2UobG9zZXJTcHJpdGUsIGxvc2VyVGV4LCAxKTtcbiAgICBsb3NlclNwcml0ZS5jbGVhclRpbnQoKTtcbiAgICBsb3NlclNwcml0ZS5zZXRQb3NpdGlvbihsb3NlclggKyB0cmVtYmxlLCBHUk9VTkRfWSArIHNpZ2ggKiAzKTtcbiAgICBsb3NlclNwcml0ZS5zZXRTY2FsZSgwLjY2ICsgc2lnaCAqIDAuMDE4LCAwLjY2IC0gc2lnaCAqIDAuMDI0KTtcbiAgICBsb3NlclNwcml0ZS5zZXRSb3RhdGlvbihsZWFuU2lnbiAqICgwLjAyICsgc2lnaCAqIDAuMDI4KSk7XG5cbiAgICBsb3NlclNoYWRvdy5zZXRQb3NpdGlvbihsb3NlclgsIEdST1VORF9ZICsgNCk7XG4gICAgbG9zZXJTaGFkb3cuc2V0RGlzcGxheVNpemUoOTgsIDI0KTtcbiAgICBsb3NlclNoYWRvdy5zZXRBbHBoYSgwLjk1KTtcblxuICAgIC8vIENvbWljIGdsb29tIGxpbmVzICh8fHwpIGdlbnRseSBwdWxzaW5nIGFib3ZlL2Jlc2lkZSB0aGUgc2x1bXBlZCBsb3NlcidzIGhlYWRcbiAgICB0aGlzLmxvc2VyR2xvb21TcHJpdGUuc2V0VmlzaWJsZSh0cnVlKTtcbiAgICB0aGlzLmxvc2VyR2xvb21TcHJpdGUuc2V0UG9zaXRpb24obG9zZXJYICsgKHBsYXllcldvbiA/IDE2IDogLTE2KSwgR1JPVU5EX1kgLSAyMTYgKyBzaWdoICogNik7XG4gICAgdGhpcy5sb3Nlckdsb29tU3ByaXRlLnNldEFscGhhKDAuNzYgKyBzaWdoICogMC4yKTtcblxuICAgIC8vIEFuaW1hdGVkIGNvbWljIHN3ZWF0IGRyb3Agc2xpZGluZyBkb3duIGJlc2lkZSB0aGUgbG9zZXIncyB0ZW1wbGVcbiAgICBjb25zdCBzd2VhdEN5Y2xlID0gKHRoaXMuZWxhcHNlZFRpbWUgKiAwLjg1KSAlIDE7XG4gICAgY29uc3Qgc3dlYXRBbHBoYSA9IHN3ZWF0Q3ljbGUgPCAwLjE1ID8gc3dlYXRDeWNsZSAvIDAuMTUgOiBzd2VhdEN5Y2xlID4gMC43OCA/ICgxIC0gc3dlYXRDeWNsZSkgLyAwLjIyIDogMTtcbiAgICB0aGlzLmxvc2VyU3dlYXRTcHJpdGUuc2V0VmlzaWJsZSh0cnVlKTtcbiAgICB0aGlzLmxvc2VyU3dlYXRTcHJpdGUuc2V0UG9zaXRpb24oXG4gICAgICBsb3NlclggKyAocGxheWVyV29uID8gMzYgOiAtMzYpLFxuICAgICAgR1JPVU5EX1kgLSAxOTYgKyBzd2VhdEN5Y2xlICogMzRcbiAgICApO1xuICAgIHRoaXMubG9zZXJTd2VhdFNwcml0ZS5zZXRBbHBoYShNYXRoLm1heCgwLCBzd2VhdEFscGhhICogMC45MikpO1xuXG4gICAgdGhpcy5zeW5jQ2hhcmFjdGVyRmFjZUluaygpO1xuICB9XG5cbiAgLyoqIERyYW1hdGljIHNsYW0taW4gY2FsbGlncmFwaHkgZm9ydHVuZSBzdGFtcCBhbmltYXRpb24gb24gdGhlIFJlc3VsdCBTY3JlZW4gKi9cbiAgcHJpdmF0ZSB1cGRhdGVSZXN1bHRTdGFtcEFuaW1hdGlvbihkdDogbnVtYmVyKTogdm9pZCB7XG4gICAgdGhpcy5yZXN1bHRSZXZlYWxUaW1lciArPSBkdDtcbiAgICBpZiAodGhpcy5yZXN1bHRGb3J0dW5lQXVyYSkge1xuICAgICAgdGhpcy5yZXN1bHRGb3J0dW5lQXVyYS5zZXRSb3RhdGlvbih0aGlzLmVsYXBzZWRUaW1lICogMC42NSk7XG4gICAgICB0aGlzLnJlc3VsdEZvcnR1bmVBdXJhLnNldFNjYWxlKFxuICAgICAgICB0aGlzLnJlc3VsdEZvcnR1bmVCYXNlU2NhbGUgKiAoMS4zOCArIE1hdGguc2luKHRoaXMuZWxhcHNlZFRpbWUgKiA0LjUpICogMC4xKVxuICAgICAgKTtcbiAgICB9XG5cbiAgICBjb25zdCBzcCA9IHRoaXMucmVzdWx0Rm9ydHVuZVNwcml0ZTtcbiAgICBpZiAoIXNwKSByZXR1cm47XG5cbiAgICBjb25zdCBzdGFtcFN0YXJ0ID0gMC4xNDtcbiAgICBjb25zdCBzdGFtcER1ciA9IDAuMjY7XG4gICAgaWYgKHRoaXMucmVzdWx0UmV2ZWFsVGltZXIgPCBzdGFtcFN0YXJ0KSB7XG4gICAgICBzcC5zZXRBbHBoYSgwKTtcbiAgICAgIHNwLnNldFNjYWxlKHRoaXMucmVzdWx0Rm9ydHVuZUJhc2VTY2FsZSAqIDIuMTUpO1xuICAgICAgcmV0dXJuO1xuICAgIH1cblxuICAgIGNvbnN0IHAgPSBQaGFzZXIuTWF0aC5DbGFtcCgodGhpcy5yZXN1bHRSZXZlYWxUaW1lciAtIHN0YW1wU3RhcnQpIC8gc3RhbXBEdXIsIDAsIDEpO1xuICAgIC8vIEJhY2stb3V0IG92ZXJzaG9vdCBjdXJ2ZSBmb3IgY3Jpc3AgaGFua28vY2FsbGlncmFwaHkgc3RhbXAgZmVlbFxuICAgIGNvbnN0IGMxID0gMS43MDE1ODtcbiAgICBjb25zdCBjMyA9IGMxICsgMTtcbiAgICBjb25zdCBlYXNlZCA9IDEgKyBjMyAqIE1hdGgucG93KHAgLSAxLCAzKSArIGMxICogTWF0aC5wb3cocCAtIDEsIDIpO1xuICAgIGNvbnN0IHNjYWxlTXVsdCA9IFBoYXNlci5NYXRoLkxpbmVhcigyLjE1LCAxLjAsIGVhc2VkKTtcbiAgICBzcC5zZXRTY2FsZSh0aGlzLnJlc3VsdEZvcnR1bmVCYXNlU2NhbGUgKiBNYXRoLm1heCgwLjg4LCBzY2FsZU11bHQpKTtcbiAgICBzcC5zZXRBbHBoYShNYXRoLm1pbigxLCBwICogMy41KSk7XG5cbiAgICBpZiAoIXRoaXMucmVzdWx0U3RhbXBQbGF5ZWQgJiYgcCA+PSAwLjc4KSB7XG4gICAgICB0aGlzLnJlc3VsdFN0YW1wUGxheWVkID0gdHJ1ZTtcbiAgICAgIHRoaXMuYXVkaW8ucGxheUZvcnR1bmVTdGFtcCh0aGlzLnBsYXllclNjb3JlKTtcbiAgICAgIHRoaXMuc2hha2VNYXhUaW1lciA9IDAuMTg7XG4gICAgICB0aGlzLnNoYWtlVGltZXIgPSAwLjE4O1xuICAgICAgdGhpcy5zaGFrZUludGVuc2l0eSA9IHRoaXMucGxheWVyU2NvcmUgPj0gNCA/IDkgOiA2O1xuICAgICAgY29uc3Qgd29ybGRYID0gKHRoaXMucmVzdWx0Rm9ydHVuZVggLSB0aGlzLndvcmxkT2Zmc2V0WCkgLyBNYXRoLm1heCh0aGlzLndvcmxkWm9vbSwgMC4wMDEpO1xuICAgICAgY29uc3Qgd29ybGRZID0gKHRoaXMucmVzdWx0Rm9ydHVuZVkgLSB0aGlzLndvcmxkT2Zmc2V0WSkgLyBNYXRoLm1heCh0aGlzLndvcmxkWm9vbSwgMC4wMDEpO1xuICAgICAgdGhpcy5zcGF3bkNlbGVicmF0aW9uQnVyc3Qod29ybGRYLCB3b3JsZFksIHRoaXMucGxheWVyU2NvcmUgPT09IDAgPyAxMiA6IDE4LCB0aGlzLnBsYXllclNjb3JlID4gMCk7XG4gICAgfVxuICB9XG5cbiAgcHJpdmF0ZSBhbmltYXRlSWRsZVBvc2UoKTogdm9pZCB7XG4gICAgY29uc3QgYm9iID0gTWF0aC5zaW4odGhpcy5lbGFwc2VkVGltZSAqIDMuMikgKiAwLjAxMjtcbiAgICB0aGlzLnNldENoYXJhY3RlclBvc2UodGhpcy5wbGF5ZXJTcHJpdGUsICdwbGF5ZXJfYWthbmUnLCAwKTtcbiAgICB0aGlzLnBsYXllclNwcml0ZS5zZXRQb3NpdGlvbih0aGlzLnBsYXllclgsIEdST1VORF9ZKTtcbiAgICB0aGlzLnBsYXllclNwcml0ZS5zZXRTY2FsZSgwLjY2IC0gYm9iLCAwLjY2ICsgYm9iKTtcbiAgICB0aGlzLnBsYXllclNwcml0ZS5zZXRSb3RhdGlvbigwKTtcbiAgICB0aGlzLnBsYXllclNoYWRvdy5zZXRQb3NpdGlvbih0aGlzLnBsYXllclgsIEdST1VORF9ZICsgNCk7XG4gICAgdGhpcy5wbGF5ZXJTaGFkb3cuc2V0RGlzcGxheVNpemUoOTYsIDI0KTtcbiAgICB0aGlzLnBsYXllclNoYWRvdy5zZXRBbHBoYSgxKTtcbiAgICB0aGlzLnNldENoYXJhY3RlclBvc2UodGhpcy5jcHVTcHJpdGUsICdjcHVfc3VtaXJlJywgMCk7XG4gICAgdGhpcy5jcHVTcHJpdGUuc2V0UG9zaXRpb24odGhpcy5jcHVYLCBHUk9VTkRfWSk7XG4gICAgdGhpcy5jcHVTcHJpdGUuc2V0U2NhbGUoMC42NiArIGJvYiwgMC42NiAtIGJvYik7XG4gICAgdGhpcy5jcHVTcHJpdGUuc2V0Um90YXRpb24oMCk7XG4gICAgdGhpcy5jcHVTaGFkb3cuc2V0UG9zaXRpb24odGhpcy5jcHVYLCBHUk9VTkRfWSArIDQpO1xuICAgIHRoaXMuY3B1U2hhZG93LnNldERpc3BsYXlTaXplKDk2LCAyNCk7XG4gICAgdGhpcy5jcHVTaGFkb3cuc2V0QWxwaGEoMSk7XG4gICAgdGhpcy5zeW5jQ2hhcmFjdGVyRmFjZUluaygpO1xuICB9XG5cbiAgcHJpdmF0ZSB1cGRhdGVQbGF5ZXJNb3ZlbWVudChcbiAgICBkdDogbnVtYmVyLFxuICAgIGlucHV0OiB7IG1vdmVBeGlzOiBudW1iZXI7IHRhcmdldFdvcmxkWDogbnVtYmVyIHwgbnVsbCB9XG4gICk6IHZvaWQge1xuICAgIGNvbnN0IGJhc2VTcGVlZCA9IDY4MDtcbiAgICBjb25zdCBtYXhTcGVlZCA9IHRoaXMuaXNDaGFyZ2luZyA/IGJhc2VTcGVlZCAqIDAuNzYgOiBiYXNlU3BlZWQ7XG4gICAgY29uc3QgcHJldlggPSB0aGlzLnBsYXllclg7XG5cbiAgICBpZiAoTWF0aC5hYnMoaW5wdXQubW92ZUF4aXMpID4gMC4wMSkge1xuICAgICAgdGhpcy5wbGF5ZXJYICs9IGlucHV0Lm1vdmVBeGlzICogbWF4U3BlZWQgKiBkdDtcbiAgICB9IGVsc2UgaWYgKGlucHV0LnRhcmdldFdvcmxkWCAhPT0gbnVsbCkge1xuICAgICAgY29uc3QgZGVzaXJlZCA9IFBoYXNlci5NYXRoLkNsYW1wKGlucHV0LnRhcmdldFdvcmxkWCwgUExBWUVSX01JTl9YLCBQTEFZRVJfTUFYX1gpO1xuICAgICAgY29uc3QgZGlmZiA9IGRlc2lyZWQgLSB0aGlzLnBsYXllclg7XG4gICAgICBjb25zdCBzdGVwID0gTWF0aC5zaWduKGRpZmYpICogTWF0aC5taW4oTWF0aC5hYnMoZGlmZiksIG1heFNwZWVkICogMS40NSAqIGR0KTtcbiAgICAgIHRoaXMucGxheWVyWCArPSBzdGVwO1xuICAgIH1cblxuICAgIHRoaXMucGxheWVyWCA9IFBoYXNlci5NYXRoLkNsYW1wKHRoaXMucGxheWVyWCwgUExBWUVSX01JTl9YLCBQTEFZRVJfTUFYX1gpO1xuICAgIHRoaXMucGxheWVyUHJldlZ4ID0gdGhpcy5wbGF5ZXJWeDtcbiAgICB0aGlzLnBsYXllclZ4ID0gKHRoaXMucGxheWVyWCAtIHByZXZYKSAvIE1hdGgubWF4KGR0LCAwLjAwMSk7XG5cbiAgICAvLyBEeW5hbWljIGNvdXJ0IGR1c3QgcHVmZnMgb24gc3ByaW50aW5nIG9yIHNoYXJwIGRpcmVjdGlvbiBjaGFuZ2VzXG4gICAgdGhpcy5wbGF5ZXJEdXN0VGltZXIgPSBNYXRoLm1heCgwLCB0aGlzLnBsYXllckR1c3RUaW1lciAtIGR0KTtcbiAgICBjb25zdCBzcGVlZCA9IE1hdGguYWJzKHRoaXMucGxheWVyVngpO1xuICAgIGNvbnN0IHJldmVyc2VkID0gdGhpcy5wbGF5ZXJQcmV2VnggKiB0aGlzLnBsYXllclZ4IDwgLTI1MDAwO1xuICAgIGlmICgocmV2ZXJzZWQgfHwgc3BlZWQgPiAyOTApICYmIHRoaXMucGxheWVyRHVzdFRpbWVyIDw9IDApIHtcbiAgICAgIHRoaXMucGxheWVyRHVzdFRpbWVyID0gcmV2ZXJzZWQgPyAwLjEgOiAwLjE2O1xuICAgICAgdGhpcy5zcGF3bkR1c3RQdWZmKHRoaXMucGxheWVyWCwgR1JPVU5EX1kgKyAyLCAtTWF0aC5zaWduKHRoaXMucGxheWVyVngpKTtcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIHVwZGF0ZVBsYXllckNoYXJnZUFuZFN3aW5nKFxuICAgIGR0OiBudW1iZXIsXG4gICAgY2hhcmdlSG9sZFR5cGU6IFN3aW5nVHlwZSB8IG51bGwsXG4gICAgc3dpbmdSZWxlYXNlVHlwZTogU3dpbmdUeXBlIHwgbnVsbFxuICApOiB2b2lkIHtcbiAgICAvLyAxLiBUcmlnZ2VyIHN3aW5nIG9uIHJlbGVhc2UgKG9yIHF1aWNrIHRhcC9zd2lwZSlcbiAgICBpZiAoc3dpbmdSZWxlYXNlVHlwZSAhPT0gbnVsbCkge1xuICAgICAgY29uc3QgcmF3UmF0aW8gPSB0aGlzLmlzQ2hhcmdpbmdcbiAgICAgICAgPyBQaGFzZXIuTWF0aC5DbGFtcCh0aGlzLmNoYXJnZVRpbWUgLyBNQVhfQ0hBUkdFX1RJTUUsIDAsIDEpXG4gICAgICAgIDogMDtcbiAgICAgIGNvbnN0IGVmZmVjdGl2ZVBvd2VyID0gdGhpcy5jaGFyZ2VUaW1lID49IFFVSUNLX1RBUF9USFJFU0hPTEQgPyByYXdSYXRpbyA6IDA7XG4gICAgICB0aGlzLmNhbmNlbENoYXJnZSgpO1xuICAgICAgdGhpcy50cnlTdGFydFBsYXllclN3aW5nKHN3aW5nUmVsZWFzZVR5cGUsIGVmZmVjdGl2ZVBvd2VyKTtcbiAgICB9IGVsc2UgaWYgKGNoYXJnZUhvbGRUeXBlICE9PSBudWxsICYmIHRoaXMucGxheWVyU3dpbmdDb29sZG93biA8PSAwKSB7XG4gICAgICAvLyAyLiBBY2N1bXVsYXRlIGNoYXJnZSB3aGlsZSBob2xkaW5nXG4gICAgICBpZiAoIXRoaXMuaXNDaGFyZ2luZyB8fCB0aGlzLmNoYXJnZVR5cGUgIT09IGNoYXJnZUhvbGRUeXBlKSB7XG4gICAgICAgIHRoaXMuaXNDaGFyZ2luZyA9IHRydWU7XG4gICAgICAgIHRoaXMuY2hhcmdlVHlwZSA9IGNoYXJnZUhvbGRUeXBlO1xuICAgICAgICB0aGlzLmNoYXJnZVRpbWUgPSAwO1xuICAgICAgICB0aGlzLmNoYXJnZU1heE5vdGlmaWVkID0gZmFsc2U7XG4gICAgICB9XG4gICAgICB0aGlzLmNoYXJnZVRpbWUgPSBNYXRoLm1pbihNQVhfQ0hBUkdFX1RJTUUsIHRoaXMuY2hhcmdlVGltZSArIGR0KTtcbiAgICAgIGNvbnN0IHJhdGlvID0gdGhpcy5jaGFyZ2VUaW1lIC8gTUFYX0NIQVJHRV9USU1FO1xuXG4gICAgICBpZiAocmF0aW8gPj0gMC45OCAmJiAhdGhpcy5jaGFyZ2VNYXhOb3RpZmllZCkge1xuICAgICAgICB0aGlzLmNoYXJnZU1heE5vdGlmaWVkID0gdHJ1ZTtcbiAgICAgICAgdGhpcy5hdWRpby5wbGF5Q2hhcmdlTWF4KCk7XG4gICAgICB9XG5cbiAgICAgIC8vIFNob3cgY2hhcmdlIGdhdWdlIG9uY2UgaGVsZCBwYXN0IHF1aWNrLXRhcCB0aHJlc2hvbGRcbiAgICAgIGlmICh0aGlzLmNoYXJnZVRpbWUgPj0gMC4wOSkge1xuICAgICAgICB0aGlzLmNoYXJnZUNvbnRhaW5lci5zZXRWaXNpYmxlKHRydWUpO1xuICAgICAgICB0aGlzLmNoYXJnZUNvbnRhaW5lci5zZXRQb3NpdGlvbih0aGlzLnBsYXllclgsIEdST1VORF9ZICsgMjgpO1xuICAgICAgICB0aGlzLmNoYXJnZUJhckZpbGwuc2V0U2NhbGUoTWF0aC5tYXgoMC4wMiwgcmF0aW8pLCAxKTtcblxuICAgICAgICBpZiAocmF0aW8gPj0gMC45Mikge1xuICAgICAgICAgIGNvbnN0IHB1bHNlID0gTWF0aC5zaW4odGhpcy5lbGFwc2VkVGltZSAqIDI4KSA+IDA7XG4gICAgICAgICAgdGhpcy5jaGFyZ2VCYXJGaWxsLnNldEZpbGxTdHlsZShwdWxzZSA/IDB4ZmZmNDljIDogMHhmZmI4MmUsIDEpO1xuICAgICAgICAgIHRoaXMuY2hhcmdlTWF4TGFiZWwuc2V0VmlzaWJsZSh0cnVlKTtcbiAgICAgICAgICB0aGlzLmNoYXJnZU1heExhYmVsLnNldFRleHQodGhpcy5jaGFyZ2VUeXBlID09PSAndXBwZXInID8gJ01BWCBcdTMwRURcdTMwRDZcdUZGMDEnIDogJ01BWFx1RkYwMScpO1xuICAgICAgICAgIHRoaXMuY2hhcmdlTWF4TGFiZWwuc2V0Q29sb3IodGhpcy5jaGFyZ2VUeXBlID09PSAndXBwZXInID8gJyM4ZWYwZmYnIDogJyNmZmU4NmInKTtcblxuICAgICAgICAgIC8vIEVtaXQgc3VidGxlIHJpc2luZyBzcGFya3MgYXQgTUFYIGNoYXJnZVxuICAgICAgICAgIHRoaXMuY2hhcmdlU3BhcmtUaW1lciAtPSBkdDtcbiAgICAgICAgICBpZiAodGhpcy5jaGFyZ2VTcGFya1RpbWVyIDw9IDApIHtcbiAgICAgICAgICAgIHRoaXMuY2hhcmdlU3BhcmtUaW1lciA9IDAuMDg7XG4gICAgICAgICAgICB0aGlzLnNwYXduQ2hhcmdlU3BhcmsoXG4gICAgICAgICAgICAgIHRoaXMucGxheWVyWCArIFBoYXNlci5NYXRoLkJldHdlZW4oLTM2LCAzNiksXG4gICAgICAgICAgICAgIEdST1VORF9ZIC0gUGhhc2VyLk1hdGguQmV0d2VlbigyMCwgMTEwKSxcbiAgICAgICAgICAgICAgdGhpcy5jaGFyZ2VUeXBlID09PSAndXBwZXInID8gMHg3ZWU4ZmYgOiAweGZmZTI2NlxuICAgICAgICAgICAgKTtcbiAgICAgICAgICB9XG4gICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgdGhpcy5jaGFyZ2VNYXhMYWJlbC5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICAgICAgICBjb25zdCBjb2wgPVxuICAgICAgICAgICAgdGhpcy5jaGFyZ2VUeXBlID09PSAndXBwZXInXG4gICAgICAgICAgICAgID8gcmF0aW8gPiAwLjVcbiAgICAgICAgICAgICAgICA/IDB4NDVkNmZmXG4gICAgICAgICAgICAgICAgOiAweDhiZTlmZlxuICAgICAgICAgICAgICA6IHJhdGlvID4gMC41XG4gICAgICAgICAgICAgICAgPyAweGZmN2IyOVxuICAgICAgICAgICAgICAgIDogMHhmZmUwNjY7XG4gICAgICAgICAgdGhpcy5jaGFyZ2VCYXJGaWxsLnNldEZpbGxTdHlsZShjb2wsIDEpO1xuICAgICAgICB9XG4gICAgICB9XG4gICAgfSBlbHNlIGlmICh0aGlzLmlzQ2hhcmdpbmcpIHtcbiAgICAgIHRoaXMuY2FuY2VsQ2hhcmdlKCk7XG4gICAgfVxuXG4gICAgLy8gMy4gQWR2YW5jZSBhY3RpdmUgc3dpbmcgdGltZXJzXG4gICAgaWYgKHRoaXMucGxheWVyU3dpbmdUaW1lciA+IDApIHtcbiAgICAgIHRoaXMucGxheWVyU3dpbmdUaW1lciA9IE1hdGgubWF4KDAsIHRoaXMucGxheWVyU3dpbmdUaW1lciAtIGR0KTtcbiAgICB9XG4gICAgaWYgKHRoaXMucGxheWVyU3dpbmdBY3RpdmUgPiAwKSB7XG4gICAgICB0aGlzLnBsYXllclN3aW5nQWN0aXZlID0gTWF0aC5tYXgoMCwgdGhpcy5wbGF5ZXJTd2luZ0FjdGl2ZSAtIGR0KTtcbiAgICAgIGlmICghdGhpcy5wbGF5ZXJTd2luZ0hpdFVzZWQgJiYgdGhpcy5oYW5lQWN0aXZlICYmIHRoaXMuaGFuZUxhc3RIaXR0ZXIgPT09ICdjcHUnKSB7XG4gICAgICAgIHRoaXMuY2hlY2tQbGF5ZXJIaXQoKTtcbiAgICAgIH1cbiAgICB9XG4gICAgaWYgKHRoaXMucGxheWVyU3dpbmdDb29sZG93biA+IDApIHtcbiAgICAgIHRoaXMucGxheWVyU3dpbmdDb29sZG93biA9IE1hdGgubWF4KDAsIHRoaXMucGxheWVyU3dpbmdDb29sZG93biAtIGR0KTtcbiAgICB9XG4gICAgaWYgKHRoaXMucGxheWVyRmxpbmNoVGltZXIgPiAwKSB7XG4gICAgICB0aGlzLnBsYXllckZsaW5jaFRpbWVyID0gTWF0aC5tYXgoMCwgdGhpcy5wbGF5ZXJGbGluY2hUaW1lciAtIGR0KTtcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIHRyeVN0YXJ0UGxheWVyU3dpbmcodHlwZTogU3dpbmdUeXBlLCBwb3dlcjogbnVtYmVyKTogdm9pZCB7XG4gICAgaWYgKHRoaXMucGxheWVyU3dpbmdDb29sZG93biA+IDApIHJldHVybjtcbiAgICB0aGlzLnBsYXllclN3aW5nVHlwZSA9IHR5cGU7XG4gICAgdGhpcy5wbGF5ZXJTd2luZ1Bvd2VyID0gcG93ZXI7XG4gICAgdGhpcy5wbGF5ZXJTd2luZ0R1cmF0aW9uID0gdHlwZSA9PT0gJ3VwcGVyJyA/IDAuMzQgOiAwLjI2O1xuICAgIHRoaXMucGxheWVyU3dpbmdUaW1lciA9IHRoaXMucGxheWVyU3dpbmdEdXJhdGlvbjtcbiAgICB0aGlzLnBsYXllclN3aW5nQWN0aXZlID0gdHlwZSA9PT0gJ3VwcGVyJyA/IDAuMjQgOiAwLjIxO1xuICAgIHRoaXMucGxheWVyU3dpbmdDb29sZG93biA9IHR5cGUgPT09ICd1cHBlcicgPyAwLjM2IDogMC4zMjtcbiAgICB0aGlzLnBsYXllclN3aW5nSGl0VXNlZCA9IGZhbHNlO1xuXG4gICAgdGhpcy5hdWRpby5wbGF5U3dpbmcodHlwZSwgcG93ZXIpO1xuICAgIHRoaXMuc2hvd1N3aW5nQXJjKCdwbGF5ZXInLCB0eXBlLCBwb3dlcik7XG5cbiAgICAvLyBDaGVjayBpbW1lZGlhdGUgaGl0IG9uIHRoZSBmaXJzdCBmcmFtZSBzbyB0aWdodCB0aW1pbmcgZmVlbHMgcmF6b3Itc2hhcnBcbiAgICBpZiAodGhpcy5oYW5lQWN0aXZlICYmIHRoaXMuaGFuZUxhc3RIaXR0ZXIgPT09ICdjcHUnKSB7XG4gICAgICB0aGlzLmNoZWNrUGxheWVySGl0KCk7XG4gICAgfVxuICB9XG5cbiAgcHJpdmF0ZSBzaG93U3dpbmdBcmMoc2lkZTogU2lkZSwgdHlwZTogU3dpbmdUeXBlLCBwb3dlcjogbnVtYmVyKTogdm9pZCB7XG4gICAgY29uc3QgaXNVcHBlciA9IHR5cGUgPT09ICd1cHBlcic7XG4gICAgaWYgKHNpZGUgPT09ICdwbGF5ZXInKSB7XG4gICAgICBjb25zdCBzcCA9IHRoaXMucGxheWVyU3dpbmdBcmNTcHJpdGU7XG4gICAgICBzcC5zZXRUZXh0dXJlKGlzVXBwZXIgPyAnc3dpbmdfYXJjX3VwcGVyX3RleCcgOiAnc3dpbmdfYXJjX3NpZGVfdGV4Jyk7XG4gICAgICBzcC5zZXRGbGlwWChmYWxzZSk7XG4gICAgICB0aGlzLnBsYXllckFyY1R5cGUgPSB0eXBlO1xuICAgICAgdGhpcy5wbGF5ZXJBcmNNYXhUaW1lciA9IGlzVXBwZXIgPyAwLjI4IDogMC4yMjtcbiAgICAgIHRoaXMucGxheWVyQXJjVGltZXIgPSB0aGlzLnBsYXllckFyY01heFRpbWVyO1xuICAgICAgdGhpcy5wbGF5ZXJBcmNCYXNlU2NhbGUgPSAoaXNVcHBlciA/IDAuODYgOiAxLjApICsgcG93ZXIgKiAwLjMyO1xuICAgICAgdGhpcy5wbGF5ZXJBcmNTdGFydFggPSB0aGlzLnBsYXllclggKyAoaXNVcHBlciA/IDU0IDogNTIpO1xuICAgICAgdGhpcy5wbGF5ZXJBcmNTdGFydFkgPSBHUk9VTkRfWSAtIChpc1VwcGVyID8gMTAyIDogMTE4KTtcblxuICAgICAgc3Auc2V0UG9zaXRpb24odGhpcy5wbGF5ZXJBcmNTdGFydFgsIHRoaXMucGxheWVyQXJjU3RhcnRZKTtcbiAgICAgIHNwLnNldFNjYWxlKGlzVXBwZXIgPyB0aGlzLnBsYXllckFyY0Jhc2VTY2FsZSAqIDAuNzggOiB0aGlzLnBsYXllckFyY0Jhc2VTY2FsZSk7XG4gICAgICBzcC5zZXRSb3RhdGlvbihpc1VwcGVyID8gMC4zNCA6IDApO1xuICAgICAgY29uc3QgdGludCA9XG4gICAgICAgIHBvd2VyID49IDAuOTJcbiAgICAgICAgICA/IGlzVXBwZXJcbiAgICAgICAgICAgID8gMHg3ZWY2ZmZcbiAgICAgICAgICAgIDogMHhmZmM4M2JcbiAgICAgICAgICA6IGlzVXBwZXJcbiAgICAgICAgICAgID8gMHg3Y2U4ZmZcbiAgICAgICAgICAgIDogMHhmZmUxN2Q7XG4gICAgICBzcC5zZXRUaW50KHRpbnQpO1xuICAgICAgc3Auc2V0QWxwaGEoMC45Nik7XG4gICAgICBzcC5zZXRWaXNpYmxlKHRydWUpO1xuXG4gICAgICBpZiAoaXNVcHBlcikge1xuICAgICAgICB0aGlzLnNwYXduU2Nvb3BBcmNTcGFya3ModGhpcy5wbGF5ZXJYICsgMzQsIEdST1VORF9ZIC0gNzIsIDEsIHRpbnQsIHBvd2VyKTtcbiAgICAgIH1cbiAgICB9IGVsc2Uge1xuICAgICAgY29uc3Qgc3AgPSB0aGlzLmNwdVN3aW5nQXJjU3ByaXRlO1xuICAgICAgc3Auc2V0VGV4dHVyZShpc1VwcGVyID8gJ3N3aW5nX2FyY191cHBlcl90ZXgnIDogJ3N3aW5nX2FyY19zaWRlX3RleCcpO1xuICAgICAgc3Auc2V0RmxpcFgodHJ1ZSk7XG4gICAgICB0aGlzLmNwdUFyY1R5cGUgPSB0eXBlO1xuICAgICAgdGhpcy5jcHVBcmNNYXhUaW1lciA9IGlzVXBwZXIgPyAwLjI4IDogMC4xODtcbiAgICAgIHRoaXMuY3B1QXJjVGltZXIgPSB0aGlzLmNwdUFyY01heFRpbWVyO1xuICAgICAgdGhpcy5jcHVBcmNCYXNlU2NhbGUgPSBpc1VwcGVyID8gMC44NCA6IDEuMDtcbiAgICAgIHRoaXMuY3B1QXJjU3RhcnRYID0gdGhpcy5jcHVYIC0gKGlzVXBwZXIgPyA1NCA6IDUyKTtcbiAgICAgIHRoaXMuY3B1QXJjU3RhcnRZID0gR1JPVU5EX1kgLSAoaXNVcHBlciA/IDEwMiA6IDExOCk7XG5cbiAgICAgIHNwLnNldFBvc2l0aW9uKHRoaXMuY3B1QXJjU3RhcnRYLCB0aGlzLmNwdUFyY1N0YXJ0WSk7XG4gICAgICBzcC5zZXRTY2FsZShpc1VwcGVyID8gdGhpcy5jcHVBcmNCYXNlU2NhbGUgKiAwLjc4IDogdGhpcy5jcHVBcmNCYXNlU2NhbGUpO1xuICAgICAgc3Auc2V0Um90YXRpb24oaXNVcHBlciA/IC0wLjM0IDogMCk7XG4gICAgICBjb25zdCB0aW50ID0gaXNVcHBlciA/IDB4YjRkY2ZmIDogMHhkMGI4ZmY7XG4gICAgICBzcC5zZXRUaW50KHRpbnQpO1xuICAgICAgc3Auc2V0QWxwaGEoMC45Mik7XG4gICAgICBzcC5zZXRWaXNpYmxlKHRydWUpO1xuXG4gICAgICBpZiAoaXNVcHBlcikge1xuICAgICAgICB0aGlzLnNwYXduU2Nvb3BBcmNTcGFya3ModGhpcy5jcHVYIC0gMzQsIEdST1VORF9ZIC0gNzIsIC0xLCB0aW50LCAwLjIpO1xuICAgICAgfVxuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgc3Bhd25TY29vcEFyY1NwYXJrcyhcbiAgICBvcmlnaW5YOiBudW1iZXIsXG4gICAgb3JpZ2luWTogbnVtYmVyLFxuICAgIGRpcjogMSB8IC0xLFxuICAgIHRpbnQ6IG51bWJlcixcbiAgICBwb3dlcjogbnVtYmVyXG4gICk6IHZvaWQge1xuICAgIGNvbnN0IGNvdW50ID0gcG93ZXIgPj0gMC41ID8gNSA6IDM7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCBjb3VudDsgaSsrKSB7XG4gICAgICBjb25zdCBiID0gdGhpcy5hY3F1aXJlQnVyc3QoKTtcbiAgICAgIGlmICghYikgYnJlYWs7XG4gICAgICBjb25zdCBmcmFjID0gaSAvIE1hdGgubWF4KDEsIGNvdW50IC0gMSk7XG4gICAgICAvLyBTYW1wbGUgYWxvbmcgYSBsb3ctdG8taGlnaCBzY29vcGluZyBjdXJ2ZSBpbiBmcm9udCBvZiB0aGUgY2hhcmFjdGVyXG4gICAgICBjb25zdCBhbmdsZSA9IFBoYXNlci5NYXRoLkxpbmVhcihNYXRoLlBJICogMC40OCwgLU1hdGguUEkgKiAwLjM0LCBmcmFjKTtcbiAgICAgIGNvbnN0IHIgPSA1NiArIGZyYWMgKiAzNDtcbiAgICAgIGNvbnN0IHN4ID0gb3JpZ2luWCArIE1hdGguY29zKGFuZ2xlKSAqIHIgKiBkaXI7XG4gICAgICBjb25zdCBzeSA9IG9yaWdpblkgKyBNYXRoLnNpbihhbmdsZSkgKiByO1xuXG4gICAgICBiLmFjdGl2ZSA9IHRydWU7XG4gICAgICBiLnZ4ID0gZGlyICogUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKDU1LCAxMzApO1xuICAgICAgYi52eSA9IFBoYXNlci5NYXRoLkZsb2F0QmV0d2VlbigtMjYwLCAtMTUwKSAtIHBvd2VyICogNzA7XG4gICAgICBiLmdyYXZpdHkgPSAxMjA7XG4gICAgICBiLmxpZmUgPSAwO1xuICAgICAgYi5tYXhMaWZlID0gMC4yOCArIGZyYWMgKiAwLjE7XG4gICAgICBiLnN0YXJ0U2NhbGUgPSAwLjU1ICsgcG93ZXIgKiAwLjM1O1xuICAgICAgYi5zcHJpdGUuc2V0VGV4dHVyZSgnc3BhcmtfdGV4Jyk7XG4gICAgICBiLnNwcml0ZS5zZXRUaW50KHRpbnQpO1xuICAgICAgYi5zcHJpdGUuc2V0UG9zaXRpb24oc3gsIHN5KTtcbiAgICAgIGIuc3ByaXRlLnNldFNjYWxlKGIuc3RhcnRTY2FsZSk7XG4gICAgICBiLnNwcml0ZS5zZXRBbHBoYSgwLjkyKTtcbiAgICAgIGIuc3ByaXRlLnNldFZpc2libGUodHJ1ZSk7XG4gICAgfVxuICB9XG5cbiAgcHJpdmF0ZSB1cGRhdGVTd2luZ0FyY3MoZHQ6IG51bWJlcik6IHZvaWQge1xuICAgIGlmICh0aGlzLnBsYXllckFyY1RpbWVyID4gMCkge1xuICAgICAgdGhpcy5wbGF5ZXJBcmNUaW1lciA9IE1hdGgubWF4KDAsIHRoaXMucGxheWVyQXJjVGltZXIgLSBkdCk7XG4gICAgICBjb25zdCBwID0gMSAtIHRoaXMucGxheWVyQXJjVGltZXIgLyBNYXRoLm1heCh0aGlzLnBsYXllckFyY01heFRpbWVyLCAwLjAxKTtcbiAgICAgIGlmICh0aGlzLnBsYXllckFyY1R5cGUgPT09ICd1cHBlcicpIHtcbiAgICAgICAgY29uc3QgZWFzZU91dCA9IDEgLSAoMSAtIHApICogKDEgLSBwKTtcbiAgICAgICAgdGhpcy5wbGF5ZXJTd2luZ0FyY1Nwcml0ZS5zZXRQb3NpdGlvbihcbiAgICAgICAgICB0aGlzLnBsYXllckFyY1N0YXJ0WCArIGVhc2VPdXQgKiAxNixcbiAgICAgICAgICB0aGlzLnBsYXllckFyY1N0YXJ0WSAtIGVhc2VPdXQgKiA0NlxuICAgICAgICApO1xuICAgICAgICB0aGlzLnBsYXllclN3aW5nQXJjU3ByaXRlLnNldFJvdGF0aW9uKFBoYXNlci5NYXRoLkxpbmVhcigwLjM0LCAtMC4yMiwgZWFzZU91dCkpO1xuICAgICAgICB0aGlzLnBsYXllclN3aW5nQXJjU3ByaXRlLnNldFNjYWxlKFxuICAgICAgICAgIHRoaXMucGxheWVyQXJjQmFzZVNjYWxlICogUGhhc2VyLk1hdGguTGluZWFyKDAuNzgsIDEuMTIsIGVhc2VPdXQpXG4gICAgICAgICk7XG4gICAgICAgIGNvbnN0IGFscGhhID0gcCA8IDAuMiA/IFBoYXNlci5NYXRoLkxpbmVhcigwLjQ1LCAwLjk4LCBwIC8gMC4yKSA6ICgxIC0gKHAgLSAwLjIpIC8gMC44KSAqIDAuOTg7XG4gICAgICAgIHRoaXMucGxheWVyU3dpbmdBcmNTcHJpdGUuc2V0QWxwaGEoTWF0aC5tYXgoMCwgYWxwaGEpKTtcbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIHRoaXMucGxheWVyU3dpbmdBcmNTcHJpdGUuc2V0QWxwaGEoMSAtIHApO1xuICAgICAgfVxuICAgICAgaWYgKHRoaXMucGxheWVyQXJjVGltZXIgPD0gMCkge1xuICAgICAgICB0aGlzLnBsYXllclN3aW5nQXJjU3ByaXRlLnNldFZpc2libGUoZmFsc2UpO1xuICAgICAgfVxuICAgIH1cbiAgICBpZiAodGhpcy5jcHVBcmNUaW1lciA+IDApIHtcbiAgICAgIHRoaXMuY3B1QXJjVGltZXIgPSBNYXRoLm1heCgwLCB0aGlzLmNwdUFyY1RpbWVyIC0gZHQpO1xuICAgICAgY29uc3QgcCA9IDEgLSB0aGlzLmNwdUFyY1RpbWVyIC8gTWF0aC5tYXgodGhpcy5jcHVBcmNNYXhUaW1lciwgMC4wMSk7XG4gICAgICBpZiAodGhpcy5jcHVBcmNUeXBlID09PSAndXBwZXInKSB7XG4gICAgICAgIGNvbnN0IGVhc2VPdXQgPSAxIC0gKDEgLSBwKSAqICgxIC0gcCk7XG4gICAgICAgIHRoaXMuY3B1U3dpbmdBcmNTcHJpdGUuc2V0UG9zaXRpb24oXG4gICAgICAgICAgdGhpcy5jcHVBcmNTdGFydFggLSBlYXNlT3V0ICogMTYsXG4gICAgICAgICAgdGhpcy5jcHVBcmNTdGFydFkgLSBlYXNlT3V0ICogNDZcbiAgICAgICAgKTtcbiAgICAgICAgdGhpcy5jcHVTd2luZ0FyY1Nwcml0ZS5zZXRSb3RhdGlvbihQaGFzZXIuTWF0aC5MaW5lYXIoLTAuMzQsIDAuMjIsIGVhc2VPdXQpKTtcbiAgICAgICAgdGhpcy5jcHVTd2luZ0FyY1Nwcml0ZS5zZXRTY2FsZShcbiAgICAgICAgICB0aGlzLmNwdUFyY0Jhc2VTY2FsZSAqIFBoYXNlci5NYXRoLkxpbmVhcigwLjc4LCAxLjEyLCBlYXNlT3V0KVxuICAgICAgICApO1xuICAgICAgICBjb25zdCBhbHBoYSA9IHAgPCAwLjIgPyBQaGFzZXIuTWF0aC5MaW5lYXIoMC40NSwgMC45NCwgcCAvIDAuMikgOiAoMSAtIChwIC0gMC4yKSAvIDAuOCkgKiAwLjk0O1xuICAgICAgICB0aGlzLmNwdVN3aW5nQXJjU3ByaXRlLnNldEFscGhhKE1hdGgubWF4KDAsIGFscGhhKSk7XG4gICAgICB9IGVsc2Uge1xuICAgICAgICB0aGlzLmNwdVN3aW5nQXJjU3ByaXRlLnNldEFscGhhKDEgLSBwKTtcbiAgICAgIH1cbiAgICAgIGlmICh0aGlzLmNwdUFyY1RpbWVyIDw9IDApIHtcbiAgICAgICAgdGhpcy5jcHVTd2luZ0FyY1Nwcml0ZS5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICAgIH1cbiAgICB9XG4gIH1cblxuICBwcml2YXRlIGNoZWNrUGxheWVySGl0KCk6IHZvaWQge1xuICAgIGNvbnN0IGlzVXBwZXIgPSB0aGlzLnBsYXllclN3aW5nVHlwZSA9PT0gJ3VwcGVyJztcbiAgICAvLyBVcHBlciBzY29vcCBoYXMgYSBsb3dlciwgbW9yZSBnZW5lcm91cyBwaWNrdXAgem9uZSBmb3IgbG93IHNodXR0bGVzXG4gICAgY29uc3Qgc3RyaWtlWCA9IHRoaXMucGxheWVyWCArIChpc1VwcGVyID8gNTQgOiA2MCk7XG4gICAgY29uc3Qgc3RyaWtlWSA9IEdST1VORF9ZIC0gKGlzVXBwZXIgPyA4NCA6IDExNik7XG4gICAgY29uc3QgbWF4UmFuZ2UgPSBpc1VwcGVyID8gMTQ4IDogMTMyO1xuICAgIGNvbnN0IGR4ID0gdGhpcy5oYW5lWCAtIHN0cmlrZVg7XG4gICAgY29uc3QgZHkgPSB0aGlzLmhhbmVZIC0gc3RyaWtlWTtcbiAgICBjb25zdCBkaXN0ID0gTWF0aC5oeXBvdChkeCwgZHkpO1xuXG4gICAgaWYgKGRpc3QgPiBtYXhSYW5nZSkgcmV0dXJuO1xuXG4gICAgdGhpcy5wbGF5ZXJTd2luZ0hpdFVzZWQgPSB0cnVlO1xuICAgIGNvbnN0IHBvd2VyID0gdGhpcy5wbGF5ZXJTd2luZ1Bvd2VyO1xuICAgIGNvbnN0IGlzTWF4Q2hhcmdlID0gcG93ZXIgPj0gMC45MjtcbiAgICBjb25zdCBpc0NoYXJnZWQgPSBwb3dlciA+PSAwLjI1O1xuICAgIGNvbnN0IGlzUGVyZmVjdCA9IGlzVXBwZXJcbiAgICAgID8gZGlzdCA8IDc0XG4gICAgICA6IGRpc3QgPCA2MiAmJiB0aGlzLmhhbmVZIDwgR1JPVU5EX1kgLSA1NjtcbiAgICBjb25zdCBxdWFsaXR5OiBIaXRRdWFsaXR5ID0gaXNQZXJmZWN0IHx8IGlzTWF4Q2hhcmdlID8gJ3BlcmZlY3QnIDogJ2dvb2QnO1xuXG4gICAgdGhpcy5yYWxseSArPSAxO1xuICAgIHRoaXMuaGFuZUxhc3RIaXR0ZXIgPSAncGxheWVyJztcbiAgICB0aGlzLmhhbmVJc1Bvd2VyID0gaXNNYXhDaGFyZ2UgfHwgKGlzQ2hhcmdlZCAmJiBpc1BlcmZlY3QpO1xuICAgIHRoaXMuaGFuZUlzU21hc2ggPSAhaXNVcHBlciAmJiAoaXNQZXJmZWN0IHx8IGlzQ2hhcmdlZCk7XG4gICAgdGhpcy5oYW5lSXNMb2IgPSBpc1VwcGVyO1xuXG4gICAgY29uc3QgcmFsbHlCb29zdCA9IE1hdGgubWluKHRoaXMucmFsbHkgKiAxNCwgMTYwKTtcbiAgICBjb25zdCBjcHVGcm9udFRocmVzaG9sZCA9IENQVV9IT01FX1ggLSA0MDtcbiAgICBjb25zdCBkcm9wVGFyZ2V0WSA9IEdST1VORF9ZIC0gNTY7XG4gICAgY29uc3QgZHJpdmVUYXJnZXRZID0gR1JPVU5EX1kgLSA3NjtcblxuICAgIGlmIChpc1VwcGVyKSB7XG4gICAgICAvLyBVbmRlcmhhbmQgc2Nvb3AgbG9iOiBzb2FyaW5nIGhpZ2ggYXJjIHRoYXQgZHJvcHMgc3RlZXBseSBpbnRvIGZyb250LCBtaWQsIG9yIGRlZXAgY291cnRcbiAgICAgIGNvbnN0IGxvYlpvbmU6ICdmcm9udCcgfCAnbWlkJyB8ICdkZWVwJyA9IGlzQ2hhcmdlZFxuICAgICAgICA/IHRoaXMuY3B1WCA+PSBjcHVGcm9udFRocmVzaG9sZFxuICAgICAgICAgID8gJ2Zyb250J1xuICAgICAgICAgIDogJ2RlZXAnXG4gICAgICAgIDogTWF0aC5yYW5kb20oKSA8IDAuNTVcbiAgICAgICAgICA/ICdmcm9udCdcbiAgICAgICAgICA6IE1hdGgucmFuZG9tKCkgPCAwLjcyXG4gICAgICAgICAgICA/ICdtaWQnXG4gICAgICAgICAgICA6ICdkZWVwJztcbiAgICAgIGNvbnN0IHRhcmdldENwdVggPSB0aGlzLnBpY2tDb3VydFpvbmVYKCdjcHUnLCBsb2Jab25lKTtcbiAgICAgIC8vIEhpZ2hlciBncmF2aXR5ICsgcmVhbGlzdGljIHNodXR0bGVjb2NrIGRyYWcgY3JlYXRlcyBhIHRvd2VyaW5nIGFyYyB0aGF0IGRyb3BzIHN0ZWVwbHkgYXQgdGFyZ2V0Q3B1WFxuICAgICAgdGhpcy5oYW5lR3Jhdml0eU11bHQgPSBpc01heENoYXJnZVxuICAgICAgICA/IDEuNTZcbiAgICAgICAgOiBQaGFzZXIuTWF0aC5MaW5lYXIoMS40NCwgMS41NCwgcG93ZXIpO1xuICAgICAgdGhpcy5oYW5lRHJhZ011bHQgPVxuICAgICAgICBsb2Jab25lID09PSAnZnJvbnQnXG4gICAgICAgICAgPyBQaGFzZXIuTWF0aC5MaW5lYXIoMS41NSwgMS4xNSwgcG93ZXIpXG4gICAgICAgICAgOiBsb2Jab25lID09PSAnbWlkJ1xuICAgICAgICAgICAgPyBQaGFzZXIuTWF0aC5MaW5lYXIoMS4yNSwgMC44OCwgcG93ZXIpXG4gICAgICAgICAgICA6IFBoYXNlci5NYXRoLkxpbmVhcigwLjg1LCAwLjUyLCBwb3dlcik7XG4gICAgICBjb25zdCBiYXNlRmxpZ2h0ID1cbiAgICAgICAgbG9iWm9uZSA9PT0gJ2Zyb250J1xuICAgICAgICAgID8gUGhhc2VyLk1hdGguTGluZWFyKDEuNDYsIDEuMzIsIHBvd2VyKVxuICAgICAgICAgIDogaXNNYXhDaGFyZ2VcbiAgICAgICAgICAgID8gMS4zNFxuICAgICAgICAgICAgOiBQaGFzZXIuTWF0aC5MaW5lYXIoMS41MCwgMS4zNiwgcG93ZXIpO1xuICAgICAgY29uc3QgZmxpZ2h0VGltZSA9IFBoYXNlci5NYXRoLkNsYW1wKGJhc2VGbGlnaHQgLSByYWxseUJvb3N0ICogMC4wMDA2LCAxLjE4LCAxLjU0KTtcbiAgICAgIGNvbnN0IHZlbCA9IHRoaXMuc29sdmVCYWxsaXN0aWNWZWxvY2l0eShcbiAgICAgICAgdGhpcy5oYW5lWCxcbiAgICAgICAgdGhpcy5oYW5lWSxcbiAgICAgICAgdGFyZ2V0Q3B1WCxcbiAgICAgICAgZHJvcFRhcmdldFksXG4gICAgICAgIGZsaWdodFRpbWUsXG4gICAgICAgIHRoaXMuaGFuZUdyYXZpdHlNdWx0LFxuICAgICAgICB0aGlzLmhhbmVEcmFnTXVsdFxuICAgICAgKTtcbiAgICAgIC8vIEtlZXAgdnggYW5kIHZ5IHN0cmljdGx5IGNvdXBsZWQgc28gdGhlIGxvYiBsYW5kcyBhY2N1cmF0ZWx5IGluIHRoZSBjaG9zZW4gZnJvbnQvbWlkL2RlZXAgem9uZVxuICAgICAgdGhpcy5oYW5lVnggPSB2ZWwudng7XG4gICAgICB0aGlzLmhhbmVWeSA9IHZlbC52eTtcblxuICAgICAgaWYgKGlzTWF4Q2hhcmdlKSB7XG4gICAgICAgIHRoaXMuaGl0U3RvcFRpbWVyID0gMC4wNjg7XG4gICAgICAgIHRoaXMuc2hha2VNYXhUaW1lciA9IDAuMjtcbiAgICAgICAgdGhpcy5zaGFrZVRpbWVyID0gMC4yO1xuICAgICAgICB0aGlzLnNoYWtlSW50ZW5zaXR5ID0gMTAuNTtcbiAgICAgICAgdGhpcy50cmlnZ2VySW1wYWN0UmluZyh0aGlzLmhhbmVYLCB0aGlzLmhhbmVZLCAweDdlZjZmZiwgMi4zLCB0cnVlKTtcbiAgICAgICAgdGhpcy5zcGF3bldpbmRTdHJlYWtzKHRoaXMuaGFuZVgsIHRoaXMuaGFuZVksIHRoaXMuaGFuZVZ4LCB0aGlzLmhhbmVWeSwgMHg4ZWY0ZmYsIDgpO1xuICAgICAgICB0aGlzLnNwYXduQ2FsbG91dCh0aGlzLmhhbmVYLCB0aGlzLmhhbmVZIC0gNTIsICdcdTU5MjlcdTdBN0FcdTMwRDFcdTMwRUZcdTMwRkNcdTMwRURcdTMwRDZcdUZGMDEnLCAnIzhlZjRmZicsIDMyKTtcbiAgICAgIH0gZWxzZSBpZiAoaXNDaGFyZ2VkKSB7XG4gICAgICAgIHRoaXMuaGl0U3RvcFRpbWVyID0gMC4wNDtcbiAgICAgICAgdGhpcy5zaGFrZU1heFRpbWVyID0gMC4xMztcbiAgICAgICAgdGhpcy5zaGFrZVRpbWVyID0gMC4xMztcbiAgICAgICAgdGhpcy5zaGFrZUludGVuc2l0eSA9IDYuMDtcbiAgICAgICAgdGhpcy50cmlnZ2VySW1wYWN0UmluZyh0aGlzLmhhbmVYLCB0aGlzLmhhbmVZLCAweGE4ZjBmZiwgMS42NSwgZmFsc2UpO1xuICAgICAgICB0aGlzLnNwYXduV2luZFN0cmVha3ModGhpcy5oYW5lWCwgdGhpcy5oYW5lWSwgdGhpcy5oYW5lVngsIHRoaXMuaGFuZVZ5LCAweGE4ZjBmZiwgNCk7XG4gICAgICAgIHRoaXMuc3Bhd25DYWxsb3V0KHRoaXMuaGFuZVgsIHRoaXMuaGFuZVkgLSA0NiwgJ1x1OUFEOFx1MzBFRFx1MzBENlx1RkYwMScsICcjYThmMGZmJywgMjcpO1xuICAgICAgfSBlbHNlIHtcbiAgICAgICAgdGhpcy5zcGF3bkNhbGxvdXQodGhpcy5oYW5lWCwgdGhpcy5oYW5lWSAtIDQwLCAnXHUzMDU5XHUzMDRGXHUzMDQ0XHU0RTBBXHUzMDUyXHVGRjAxJywgJyNkNmY3ZmYnLCAyNCk7XG4gICAgICB9XG4gICAgfSBlbHNlIGlmIChpc01heENoYXJnZSkge1xuICAgICAgLy8gQmxhemluZyBNQVgtY2hhcmdlIGxhc2VyIHNtYXNoOiB1bHRyYS1oaWdoIGluaXRpYWwgc3BlZWQgJiBsb3csIHJhem9yLXN0cmFpZ2h0IHRyYWplY3RvcnkhXG4gICAgICBjb25zdCB0YXJnZXRDcHVYID1cbiAgICAgICAgdGhpcy5jcHVYID49IGNwdUZyb250VGhyZXNob2xkXG4gICAgICAgICAgPyBQaGFzZXIuTWF0aC5CZXR3ZWVuKENQVV9NSU5fWCArIDYwLCBDUFVfTUlOX1ggKyAyNjApXG4gICAgICAgICAgOiBQaGFzZXIuTWF0aC5CZXR3ZWVuKENQVV9NQVhfWCAtIDI0MCwgQ1BVX01BWF9YIC0gMzApO1xuICAgICAgdGhpcy5oYW5lR3Jhdml0eU11bHQgPSAwLjI0O1xuICAgICAgdGhpcy5oYW5lRHJhZ011bHQgPSAwLjE2O1xuICAgICAgY29uc3QgZmxpZ2h0VGltZSA9IFBoYXNlci5NYXRoLkNsYW1wKDAuNDkgLSByYWxseUJvb3N0ICogMC4wMDA1LCAwLjM5LCAwLjUxKTtcbiAgICAgIGNvbnN0IHZlbCA9IHRoaXMuc29sdmVCYWxsaXN0aWNWZWxvY2l0eShcbiAgICAgICAgdGhpcy5oYW5lWCxcbiAgICAgICAgdGhpcy5oYW5lWSxcbiAgICAgICAgdGFyZ2V0Q3B1WCxcbiAgICAgICAgR1JPVU5EX1kgLSAxMTAsXG4gICAgICAgIGZsaWdodFRpbWUsXG4gICAgICAgIHRoaXMuaGFuZUdyYXZpdHlNdWx0LFxuICAgICAgICB0aGlzLmhhbmVEcmFnTXVsdFxuICAgICAgKTtcbiAgICAgIHRoaXMuaGFuZVZ4ID0gTWF0aC5tYXgodmVsLnZ4LCAxNzUwKTtcbiAgICAgIHRoaXMuaGFuZVZ5ID0gUGhhc2VyLk1hdGguQ2xhbXAodmVsLnZ5LCAtMTEwLCA0NSk7XG4gICAgICB0aGlzLmhpdFN0b3BUaW1lciA9IDAuMDk7XG4gICAgICB0aGlzLnNoYWtlTWF4VGltZXIgPSAwLjI2O1xuICAgICAgdGhpcy5zaGFrZVRpbWVyID0gMC4yNjtcbiAgICAgIHRoaXMuc2hha2VJbnRlbnNpdHkgPSAxNjtcbiAgICAgIHRoaXMudHJpZ2dlckltcGFjdFJpbmcodGhpcy5oYW5lWCwgdGhpcy5oYW5lWSwgMHhmZmQyNGQsIDIuOCwgdHJ1ZSk7XG4gICAgICB0aGlzLnNwYXduV2luZFN0cmVha3ModGhpcy5oYW5lWCwgdGhpcy5oYW5lWSwgdGhpcy5oYW5lVngsIHRoaXMuaGFuZVZ5LCAweGZmZTQ2YiwgMTApO1xuICAgICAgdGhpcy5zcGF3bkNhbGxvdXQodGhpcy5oYW5lWCwgdGhpcy5oYW5lWSAtIDU0LCAnXHU2RTNFXHU4RUFCXHUzMDZFXHU0RTAwXHU2NDgzXHVGRjAxJywgJyNmZmRmNGQnLCAzNik7XG4gICAgfSBlbHNlIGlmIChpc1BlcmZlY3QgfHwgaXNDaGFyZ2VkKSB7XG4gICAgICAvLyBGYXN0LCBzaGFycCBkcml2ZSB0YXJnZXRpbmcgb3BlbiBmcm9udCBvciBkZWVwIGNvdXJ0IG9wcG9zaXRlIFN1bWlyZVxuICAgICAgY29uc3QgZHJpdmVab25lOiAnZnJvbnQnIHwgJ2RlZXAnID1cbiAgICAgICAgdGhpcy5jcHVYID49IGNwdUZyb250VGhyZXNob2xkXG4gICAgICAgICAgPyBNYXRoLnJhbmRvbSgpIDwgMC43MlxuICAgICAgICAgICAgPyAnZnJvbnQnXG4gICAgICAgICAgICA6ICdkZWVwJ1xuICAgICAgICAgIDogTWF0aC5yYW5kb20oKSA8IDAuMzJcbiAgICAgICAgICAgID8gJ2Zyb250J1xuICAgICAgICAgICAgOiAnZGVlcCc7XG4gICAgICBjb25zdCB0YXJnZXRDcHVYID0gdGhpcy5waWNrQ291cnRab25lWCgnY3B1JywgZHJpdmVab25lKTtcbiAgICAgIHRoaXMuaGFuZUdyYXZpdHlNdWx0ID1cbiAgICAgICAgZHJpdmVab25lID09PSAnZnJvbnQnXG4gICAgICAgICAgPyBQaGFzZXIuTWF0aC5MaW5lYXIoMS4wMiwgMC43MiwgcG93ZXIpXG4gICAgICAgICAgOiBpc0NoYXJnZWRcbiAgICAgICAgICAgID8gUGhhc2VyLk1hdGguTGluZWFyKDAuODQsIDAuNDQsIHBvd2VyKVxuICAgICAgICAgICAgOiAwLjg4O1xuICAgICAgdGhpcy5oYW5lRHJhZ011bHQgPVxuICAgICAgICBkcml2ZVpvbmUgPT09ICdmcm9udCdcbiAgICAgICAgICA/IFBoYXNlci5NYXRoLkxpbmVhcigxLjQ4LCAwLjk1LCBwb3dlcilcbiAgICAgICAgICA6IGlzQ2hhcmdlZFxuICAgICAgICAgICAgPyBQaGFzZXIuTWF0aC5MaW5lYXIoMC44OCwgMC40NCwgcG93ZXIpXG4gICAgICAgICAgICA6IDAuODY7XG4gICAgICBjb25zdCBiYXNlRmxpZ2h0ID1cbiAgICAgICAgZHJpdmVab25lID09PSAnZnJvbnQnXG4gICAgICAgICAgPyBQaGFzZXIuTWF0aC5MaW5lYXIoMC45NCwgMC42OCwgcG93ZXIpXG4gICAgICAgICAgOiBpc0NoYXJnZWRcbiAgICAgICAgICAgID8gUGhhc2VyLk1hdGguTGluZWFyKDAuOTIsIDAuNjIsIHBvd2VyKVxuICAgICAgICAgICAgOiAwLjkwO1xuICAgICAgY29uc3QgZmxpZ2h0VGltZSA9IFBoYXNlci5NYXRoLkNsYW1wKGJhc2VGbGlnaHQgLSByYWxseUJvb3N0ICogMC4wMDA4LCAwLjU0LCAwLjk2KTtcbiAgICAgIGNvbnN0IHZlbCA9IHRoaXMuc29sdmVCYWxsaXN0aWNWZWxvY2l0eShcbiAgICAgICAgdGhpcy5oYW5lWCxcbiAgICAgICAgdGhpcy5oYW5lWSxcbiAgICAgICAgdGFyZ2V0Q3B1WCxcbiAgICAgICAgZHJpdmVab25lID09PSAnZnJvbnQnID8gZHJvcFRhcmdldFkgOiBkcml2ZVRhcmdldFksXG4gICAgICAgIGZsaWdodFRpbWUsXG4gICAgICAgIHRoaXMuaGFuZUdyYXZpdHlNdWx0LFxuICAgICAgICB0aGlzLmhhbmVEcmFnTXVsdFxuICAgICAgKTtcbiAgICAgIHRoaXMuaGFuZVZ4ID0gdmVsLnZ4O1xuICAgICAgdGhpcy5oYW5lVnkgPSB2ZWwudnk7XG4gICAgICB0aGlzLmhpdFN0b3BUaW1lciA9IDAuMDUgKyBwb3dlciAqIDAuMDI1O1xuICAgICAgdGhpcy5zaGFrZU1heFRpbWVyID0gMC4xNztcbiAgICAgIHRoaXMuc2hha2VUaW1lciA9IDAuMTc7XG4gICAgICB0aGlzLnNoYWtlSW50ZW5zaXR5ID0gOC41ICsgcG93ZXIgKiA1O1xuICAgICAgdGhpcy50cmlnZ2VySW1wYWN0UmluZyh0aGlzLmhhbmVYLCB0aGlzLmhhbmVZLCAweGZmZDk2NiwgMS43NSArIHBvd2VyICogMC41NSwgaXNDaGFyZ2VkKTtcbiAgICAgIHRoaXMuc3Bhd25XaW5kU3RyZWFrcyh0aGlzLmhhbmVYLCB0aGlzLmhhbmVZLCB0aGlzLmhhbmVWeCwgdGhpcy5oYW5lVnksIDB4ZmZlODg1LCBpc0NoYXJnZWQgPyA2IDogMyk7XG4gICAgICB0aGlzLnNwYXduQ2FsbG91dChcbiAgICAgICAgdGhpcy5oYW5lWCxcbiAgICAgICAgdGhpcy5oYW5lWSAtIDQ4LFxuICAgICAgICBpc0NoYXJnZWQgPyAnXHU1RjM3XHU2MjUzXHVGRjAxJyA6ICdcdTRGMUFcdTVGQzNcdUZGMDEnLFxuICAgICAgICAnI2ZmZTQ1ZScsXG4gICAgICAgIDMwXG4gICAgICApO1xuICAgIH0gZWxzZSB7XG4gICAgICAvLyBTdGVhZHkgY3Jpc3AgcmV0dXJuIHdpdGggcmljaCBmcm9udCAvIG1pZCAvIGRlZXAgY291cnQgZGlzdHJpYnV0aW9uXG4gICAgICBjb25zdCBmcm9udENoYW5jZSA9IHRoaXMucGxheWVyWCA+IFBMQVlFUl9IT01FX1ggKyA4MCB8fCB0aGlzLmNwdVggPiBDUFVfSE9NRV9YICsgNDAgPyAwLjUyIDogMC40MDtcbiAgICAgIGNvbnN0IHJvbGwgPSBNYXRoLnJhbmRvbSgpO1xuICAgICAgY29uc3Qgem9uZTogJ2Zyb250JyB8ICdtaWQnIHwgJ2RlZXAnID1cbiAgICAgICAgcm9sbCA8IGZyb250Q2hhbmNlID8gJ2Zyb250JyA6IHJvbGwgPCBmcm9udENoYW5jZSArIDAuMzUgPyAnbWlkJyA6ICdkZWVwJztcbiAgICAgIGNvbnN0IHRhcmdldENwdVggPSB0aGlzLnBpY2tDb3VydFpvbmVYKCdjcHUnLCB6b25lKTtcbiAgICAgIHRoaXMuaGFuZUdyYXZpdHlNdWx0ID0gem9uZSA9PT0gJ2Zyb250JyA/IDEuMDggOiB6b25lID09PSAnbWlkJyA/IDEuMDIgOiAwLjk2O1xuICAgICAgdGhpcy5oYW5lRHJhZ011bHQgPSB6b25lID09PSAnZnJvbnQnID8gMS41NSA6IHpvbmUgPT09ICdtaWQnID8gMS4xNSA6IDAuODU7XG4gICAgICBjb25zdCBiYXNlRmxpZ2h0ID0gem9uZSA9PT0gJ2Zyb250JyA/IDEuMTIgOiB6b25lID09PSAnbWlkJyA/IDEuMTQgOiAxLjE2O1xuICAgICAgY29uc3QgZmxpZ2h0VGltZSA9IFBoYXNlci5NYXRoLkNsYW1wKGJhc2VGbGlnaHQgLSByYWxseUJvb3N0ICogMC4wMDA5LCAwLjg4LCAxLjIwKTtcbiAgICAgIGNvbnN0IHZlbCA9IHRoaXMuc29sdmVCYWxsaXN0aWNWZWxvY2l0eShcbiAgICAgICAgdGhpcy5oYW5lWCxcbiAgICAgICAgdGhpcy5oYW5lWSxcbiAgICAgICAgdGFyZ2V0Q3B1WCxcbiAgICAgICAgZHJvcFRhcmdldFksXG4gICAgICAgIGZsaWdodFRpbWUsXG4gICAgICAgIHRoaXMuaGFuZUdyYXZpdHlNdWx0LFxuICAgICAgICB0aGlzLmhhbmVEcmFnTXVsdFxuICAgICAgKTtcbiAgICAgIHRoaXMuaGFuZVZ4ID0gdmVsLnZ4O1xuICAgICAgdGhpcy5oYW5lVnkgPSB2ZWwudnk7XG4gICAgICB0aGlzLnNwYXduQ2FsbG91dCh0aGlzLmhhbmVYLCB0aGlzLmhhbmVZIC0gMzgsICdcdTMwQUJcdTMwRkNcdTMwRjNcdUZGMDEnLCAnI2ZmZjVkYycsIDI0KTtcbiAgICB9XG5cbiAgICB0aGlzLmhhbmVXaW5kRW1pdFRpbWVyID0gMDtcbiAgICB0aGlzLmF1ZGlvLnBsYXlIaXQocXVhbGl0eSwgcG93ZXIpO1xuICAgIHRoaXMuc3Bhd25IaXRCdXJzdCh0aGlzLmhhbmVYLCB0aGlzLmhhbmVZLCBxdWFsaXR5ID09PSAncGVyZmVjdCcsIGlzTWF4Q2hhcmdlKTtcbiAgICB0aGlzLnVwZGF0ZUh1ZFRleHRzKCk7XG4gICAgdGhpcy5wbGFuQ3B1UmV0dXJuKCk7XG5cbiAgICBpZiAobmF2aWdhdG9yLnZpYnJhdGUpIHtcbiAgICAgIG5hdmlnYXRvci52aWJyYXRlKGlzTWF4Q2hhcmdlID8gMzUgOiBxdWFsaXR5ID09PSAncGVyZmVjdCcgPyAyMCA6IDEwKTtcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIHBsYW5DcHVSZXR1cm4oKTogdm9pZCB7XG4gICAgaWYgKHRoaXMuaGFuZVZ4IDw9IDEwKSB7XG4gICAgICB0aGlzLmNwdVRhcmdldFggPSBDUFVfSE9NRV9YO1xuICAgICAgcmV0dXJuO1xuICAgIH1cblxuICAgIGNvbnN0IGNmZyA9IERJRkZJQ1VMVFlfQ09ORklHU1t0aGlzLmRpZmZpY3VsdHldO1xuICAgIGNvbnN0IGcgPSBIQU5FX0dSQVZJVFkgKiB0aGlzLmhhbmVHcmF2aXR5TXVsdDtcbiAgICBjb25zdCBkID0gSEFORV9BSVJfRFJBR19YICogdGhpcy5oYW5lRHJhZ011bHQ7XG5cbiAgICAvLyBGb3J3YXJkIGludGVncmF0aW9uIHVzaW5nIHRoZSBzaG90J3MgZXhhY3QgZ3Jhdml0eSAmIGRyYWcgbXVsdGlwbGllcnNcbiAgICBsZXQgc2ltWCA9IHRoaXMuaGFuZVg7XG4gICAgbGV0IHNpbVkgPSB0aGlzLmhhbmVZO1xuICAgIGxldCBzaW1WeCA9IHRoaXMuaGFuZVZ4O1xuICAgIGxldCBzaW1WeSA9IHRoaXMuaGFuZVZ5O1xuICAgIGNvbnN0IHN0ZXAgPSAxIC8gNjA7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCAyNDA7IGkrKykge1xuICAgICAgc2ltVnggKj0gTWF0aC5tYXgoMCwgMSAtIGQgKiBzdGVwKTtcbiAgICAgIHNpbVZ5ICs9IGcgKiBzdGVwO1xuICAgICAgc2ltWCArPSBzaW1WeCAqIHN0ZXA7XG4gICAgICBzaW1ZICs9IHNpbVZ5ICogc3RlcDtcbiAgICAgIGlmIChzaW1WeSA+IDAgJiYgc2ltWSA+PSBHUk9VTkRfWSAtIDk2KSB7XG4gICAgICAgIGJyZWFrO1xuICAgICAgfVxuICAgICAgaWYgKHNpbVggPj0gQ1BVX01BWF9YIC0gNDAgJiYgc2ltWSA+PSBHUk9VTkRfWSAtIDE4MCkge1xuICAgICAgICBicmVhaztcbiAgICAgIH1cbiAgICB9XG5cbiAgICBjb25zdCByb3VuZFNjYWxlID0gKHRoaXMucm91bmQgLSAxKSAqIDAuMDE1O1xuICAgIGNvbnN0IHBvd2VyQm9udXMgPSB0aGlzLmhhbmVJc1Bvd2VyID8gMC4xNiA6IDA7XG4gICAgY29uc3Qgc21hc2hCb251cyA9IHRoaXMuaGFuZUlzU21hc2ggPyBjZmcuc21hc2hNaXNzQm9udXMgOiAwO1xuICAgIGNvbnN0IGxvYkJvbnVzID0gdGhpcy5oYW5lSXNMb2IgPyBjZmcubG9iTWlzc0JvbnVzIDogMDtcbiAgICBjb25zdCByYWxseUZhdGlndWUgPSB0aGlzLnJhbGx5ICogMC4wMjI7XG5cbiAgICBjb25zdCBtaXNzQ2hhbmNlID0gUGhhc2VyLk1hdGguQ2xhbXAoXG4gICAgICBjZmcuYmFzZU1pc3NDaGFuY2UgKyBzbWFzaEJvbnVzICsgbG9iQm9udXMgKyBwb3dlckJvbnVzICsgcmFsbHlGYXRpZ3VlIC0gcm91bmRTY2FsZSxcbiAgICAgIDAuMDIsXG4gICAgICAwLjc4XG4gICAgKTtcblxuICAgIGNvbnN0IG1pc3NPZmZzZXQgPSB0aGlzLmRpZmZpY3VsdHkgPT09ICdoYXJkJyA/IDkyIDogMTEwO1xuICAgIHRoaXMuY3B1TWlzc0JpYXMgPVxuICAgICAgTWF0aC5yYW5kb20oKSA8IG1pc3NDaGFuY2VcbiAgICAgICAgPyBNYXRoLnJhbmRvbSgpIDwgMC41XG4gICAgICAgICAgPyAtbWlzc09mZnNldFxuICAgICAgICAgIDogbWlzc09mZnNldFxuICAgICAgICA6IFBoYXNlci5NYXRoLkJldHdlZW4oLWNmZy5haW1KaXR0ZXIsIGNmZy5haW1KaXR0ZXIpO1xuXG4gICAgY29uc3QgZXh0cmFEZWxheSA9ICh0aGlzLmhhbmVJc1Bvd2VyID8gMC4wOCA6IDApICsgKHRoaXMuaGFuZUlzTG9iID8gMC4wNSA6IDApO1xuICAgIHRoaXMuY3B1UmVhY3Rpb25EZWxheSA9XG4gICAgICBQaGFzZXIuTWF0aC5GbG9hdEJldHdlZW4oY2ZnLnJlYWN0aW9uTWluLCBjZmcucmVhY3Rpb25NYXgpICtcbiAgICAgIGV4dHJhRGVsYXkgK1xuICAgICAgTWF0aC5taW4odGhpcy5yYWxseSAqIDAuMDAzLCAwLjAzKTtcblxuICAgIHRoaXMuY3B1VGFyZ2V0WCA9IFBoYXNlci5NYXRoLkNsYW1wKHNpbVggKyA1NCArIHRoaXMuY3B1TWlzc0JpYXMsIENQVV9NSU5fWCwgQ1BVX01BWF9YKTtcbiAgfVxuXG4gIHByaXZhdGUgdXBkYXRlQ3B1QUkoZHQ6IG51bWJlcik6IHZvaWQge1xuICAgIGNvbnN0IGNmZyA9IERJRkZJQ1VMVFlfQ09ORklHU1t0aGlzLmRpZmZpY3VsdHldO1xuICAgIGlmICh0aGlzLmNwdVJlYWN0aW9uRGVsYXkgPiAwKSB7XG4gICAgICB0aGlzLmNwdVJlYWN0aW9uRGVsYXkgPSBNYXRoLm1heCgwLCB0aGlzLmNwdVJlYWN0aW9uRGVsYXkgLSBkdCk7XG4gICAgfVxuXG4gICAgY29uc3QgZGVzaXJlZFggPVxuICAgICAgdGhpcy5oYW5lQWN0aXZlICYmIHRoaXMuaGFuZUxhc3RIaXR0ZXIgPT09ICdwbGF5ZXInICYmIHRoaXMuY3B1UmVhY3Rpb25EZWxheSA8PSAwXG4gICAgICAgID8gdGhpcy5jcHVUYXJnZXRYXG4gICAgICAgIDogQ1BVX0hPTUVfWDtcblxuICAgIGNvbnN0IGNwdVNwZWVkID0gY2ZnLmNwdUJhc2VTcGVlZCArICh0aGlzLnJvdW5kIC0gMSkgKiBjZmcuY3B1Um91bmRTcGVlZFN0ZXA7XG4gICAgY29uc3QgcHJldlggPSB0aGlzLmNwdVg7XG4gICAgY29uc3QgZGlmZiA9IGRlc2lyZWRYIC0gdGhpcy5jcHVYO1xuICAgIGlmIChNYXRoLmFicyhkaWZmKSA+IDYpIHtcbiAgICAgIHRoaXMuY3B1WCArPSBNYXRoLnNpZ24oZGlmZikgKiBNYXRoLm1pbihNYXRoLmFicyhkaWZmKSwgY3B1U3BlZWQgKiBkdCk7XG4gICAgfVxuICAgIHRoaXMuY3B1WCA9IFBoYXNlci5NYXRoLkNsYW1wKHRoaXMuY3B1WCwgQ1BVX01JTl9YLCBDUFVfTUFYX1gpO1xuICAgIHRoaXMuY3B1UHJldlZ4ID0gdGhpcy5jcHVWeDtcbiAgICB0aGlzLmNwdVZ4ID0gKHRoaXMuY3B1WCAtIHByZXZYKSAvIE1hdGgubWF4KGR0LCAwLjAwMSk7XG5cbiAgICB0aGlzLmNwdUR1c3RUaW1lciA9IE1hdGgubWF4KDAsIHRoaXMuY3B1RHVzdFRpbWVyIC0gZHQpO1xuICAgIGNvbnN0IGNwdVNwZWVkQWJzID0gTWF0aC5hYnModGhpcy5jcHVWeCk7XG4gICAgY29uc3QgY3B1UmV2ZXJzZWQgPSB0aGlzLmNwdVByZXZWeCAqIHRoaXMuY3B1VnggPCAtMjUwMDA7XG4gICAgaWYgKChjcHVSZXZlcnNlZCB8fCBjcHVTcGVlZEFicyA+IDMxMCkgJiYgdGhpcy5jcHVEdXN0VGltZXIgPD0gMCkge1xuICAgICAgdGhpcy5jcHVEdXN0VGltZXIgPSBjcHVSZXZlcnNlZCA/IDAuMTIgOiAwLjI7XG4gICAgICB0aGlzLnNwYXduRHVzdFB1ZmYodGhpcy5jcHVYLCBHUk9VTkRfWSArIDIsIC1NYXRoLnNpZ24odGhpcy5jcHVWeCkpO1xuICAgIH1cblxuICAgIGlmICh0aGlzLmhhbmVBY3RpdmUgJiYgdGhpcy5oYW5lTGFzdEhpdHRlciA9PT0gJ3BsYXllcicgJiYgdGhpcy5jcHVTd2luZ0Nvb2xkb3duIDw9IDApIHtcbiAgICAgIGNvbnN0IHN0cmlrZVggPSB0aGlzLmNwdVggLSA2MDtcbiAgICAgIGNvbnN0IHN0cmlrZVkgPSBHUk9VTkRfWSAtIDExNjtcbiAgICAgIGNvbnN0IGRpc3QgPSBNYXRoLmh5cG90KHRoaXMuaGFuZVggLSBzdHJpa2VYLCB0aGlzLmhhbmVZIC0gc3RyaWtlWSk7XG4gICAgICAvLyBBbGxvdyBDUFUgdG8gc3dpbmcgYXQgZmxhdCBoaWdoLXNwZWVkIGRyaXZlcyB0b28gKGhhbmVWeSBtYXkgYmUgbmVhciAwKVxuICAgICAgaWYgKGRpc3QgPCAxMDggJiYgdGhpcy5oYW5lVnkgPiAtMTYwKSB7XG4gICAgICAgIGNvbnN0IHVzZVVwcGVyID1cbiAgICAgICAgICB0aGlzLmhhbmVZID4gR1JPVU5EX1kgLSA5NiB8fFxuICAgICAgICAgICh0aGlzLmhhbmVYID4gQ1BVX0hPTUVfWCArIDEyMCAmJiBNYXRoLnJhbmRvbSgpIDwgMC4yNSk7XG4gICAgICAgIHRoaXMuY3B1U3dpbmdUeXBlID0gdXNlVXBwZXIgPyAndXBwZXInIDogJ25vcm1hbCc7XG4gICAgICAgIHRoaXMuY3B1U3dpbmdEdXJhdGlvbiA9IHVzZVVwcGVyID8gMC4zNCA6IDAuMjY7XG4gICAgICAgIHRoaXMuY3B1U3dpbmdUaW1lciA9IHRoaXMuY3B1U3dpbmdEdXJhdGlvbjtcbiAgICAgICAgdGhpcy5jcHVTd2luZ0FjdGl2ZSA9IHVzZVVwcGVyID8gMC4yMiA6IDAuMTg7XG4gICAgICAgIHRoaXMuY3B1U3dpbmdDb29sZG93biA9IHRoaXMuZGlmZmljdWx0eSA9PT0gJ2hhcmQnID8gMC4zNCA6IDAuNDtcbiAgICAgICAgdGhpcy5jcHVTd2luZ0hpdFVzZWQgPSBmYWxzZTtcbiAgICAgICAgdGhpcy5hdWRpby5wbGF5U3dpbmcodGhpcy5jcHVTd2luZ1R5cGUsIDApO1xuICAgICAgICB0aGlzLnNob3dTd2luZ0FyYygnY3B1JywgdGhpcy5jcHVTd2luZ1R5cGUsIDApO1xuICAgICAgfVxuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgdXBkYXRlQ3B1U3dpbmcoZHQ6IG51bWJlcik6IHZvaWQge1xuICAgIGNvbnN0IGNmZyA9IERJRkZJQ1VMVFlfQ09ORklHU1t0aGlzLmRpZmZpY3VsdHldO1xuICAgIGlmICh0aGlzLmNwdVN3aW5nVGltZXIgPiAwKSB7XG4gICAgICB0aGlzLmNwdVN3aW5nVGltZXIgPSBNYXRoLm1heCgwLCB0aGlzLmNwdVN3aW5nVGltZXIgLSBkdCk7XG4gICAgfVxuICAgIGlmICh0aGlzLmNwdVN3aW5nQWN0aXZlID4gMCkge1xuICAgICAgdGhpcy5jcHVTd2luZ0FjdGl2ZSA9IE1hdGgubWF4KDAsIHRoaXMuY3B1U3dpbmdBY3RpdmUgLSBkdCk7XG4gICAgICBpZiAoIXRoaXMuY3B1U3dpbmdIaXRVc2VkICYmIHRoaXMuaGFuZUFjdGl2ZSAmJiB0aGlzLmhhbmVMYXN0SGl0dGVyID09PSAncGxheWVyJykge1xuICAgICAgICBjb25zdCBpc1VwcGVyID0gdGhpcy5jcHVTd2luZ1R5cGUgPT09ICd1cHBlcic7XG4gICAgICAgIGNvbnN0IHN0cmlrZVggPSB0aGlzLmNwdVggLSAoaXNVcHBlciA/IDU0IDogNjApO1xuICAgICAgICBjb25zdCBzdHJpa2VZID0gR1JPVU5EX1kgLSAoaXNVcHBlciA/IDg4IDogMTE2KTtcbiAgICAgICAgY29uc3QgZGlzdCA9IE1hdGguaHlwb3QodGhpcy5oYW5lWCAtIHN0cmlrZVgsIHRoaXMuaGFuZVkgLSBzdHJpa2VZKTtcbiAgICAgICAgaWYgKGRpc3QgPCAoaXNVcHBlciA/IDEyNCA6IDExNCkpIHtcbiAgICAgICAgICB0aGlzLmNwdVN3aW5nSGl0VXNlZCA9IHRydWU7XG4gICAgICAgICAgY29uc3QgaXNQZXJmZWN0ID0gIWlzVXBwZXIgJiYgZGlzdCA8IDU0ICYmIE1hdGgucmFuZG9tKCkgPCBjZmcuc21hc2hSYXRlO1xuICAgICAgICAgIHRoaXMucmFsbHkgKz0gMTtcbiAgICAgICAgICB0aGlzLmhhbmVMYXN0SGl0dGVyID0gJ2NwdSc7XG4gICAgICAgICAgdGhpcy5oYW5lSXNTbWFzaCA9IGlzUGVyZmVjdDtcbiAgICAgICAgICB0aGlzLmhhbmVJc1Bvd2VyID0gZmFsc2U7XG4gICAgICAgICAgdGhpcy5oYW5lSXNMb2IgPSBpc1VwcGVyO1xuXG4gICAgICAgICAgY29uc3QgcGxheWVyTWlkWCA9IFBMQVlFUl9IT01FX1ggKyAyMDtcbiAgICAgICAgICBsZXQgem9uZTogJ2Zyb250JyB8ICdtaWQnIHwgJ2RlZXAnO1xuICAgICAgICAgIGlmICh0aGlzLmRpZmZpY3VsdHkgPT09ICdoYXJkJyAmJiBpc1BlcmZlY3QpIHtcbiAgICAgICAgICAgIHpvbmUgPSB0aGlzLnBsYXllclggPCBwbGF5ZXJNaWRYID8gJ2Zyb250JyA6ICdkZWVwJztcbiAgICAgICAgICB9IGVsc2UgaWYgKHRoaXMuZGlmZmljdWx0eSA9PT0gJ2Vhc3knKSB7XG4gICAgICAgICAgICBjb25zdCByb2xsID0gTWF0aC5yYW5kb20oKTtcbiAgICAgICAgICAgIHpvbmUgPSByb2xsIDwgMC4zOCA/ICdmcm9udCcgOiByb2xsIDwgMC43OCA/ICdtaWQnIDogJ2RlZXAnO1xuICAgICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICAvLyBCaWFzIHRvd2FyZCBmcm9udCBkcm9wcyB3aGVuIHRoZSBwbGF5ZXIgY2FtcHMgZGVlcCwgY3JlYXRpbmcgZ2VudWluZSBmcm9udC1iYWNrIGNvdXJ0IHBsYXlcbiAgICAgICAgICAgIGNvbnN0IGZyb250V2VpZ2h0ID0gdGhpcy5wbGF5ZXJYIDwgUExBWUVSX0hPTUVfWCAtIDQwID8gMC41MiA6IDAuMzg7XG4gICAgICAgICAgICBjb25zdCByb2xsID0gTWF0aC5yYW5kb20oKTtcbiAgICAgICAgICAgIHpvbmUgPSByb2xsIDwgZnJvbnRXZWlnaHQgPyAnZnJvbnQnIDogcm9sbCA8IGZyb250V2VpZ2h0ICsgMC4zMiA/ICdtaWQnIDogJ2RlZXAnO1xuICAgICAgICAgIH1cblxuICAgICAgICAgIGNvbnN0IHRhcmdldFBsYXllclggPSB0aGlzLnBpY2tDb3VydFpvbmVYKCdwbGF5ZXInLCB6b25lKTtcbiAgICAgICAgICBjb25zdCBkcm9wVGFyZ2V0WSA9IEdST1VORF9ZIC0gNTY7XG4gICAgICAgICAgY29uc3QgZHJpdmVUYXJnZXRZID0gR1JPVU5EX1kgLSA3NDtcblxuICAgICAgICAgIGlmIChpc1VwcGVyKSB7XG4gICAgICAgICAgICAvLyBIaWdoIGFyYyB0aGF0IHNsb3dzIGhvcml6b250YWxseSBhbmQgZHJvcHMgY2xlYW5seSBpbnRvIGZyb250LCBtaWQsIG9yIGRlZXAgcGxheWVyIGNvdXJ0XG4gICAgICAgICAgICB0aGlzLmhhbmVHcmF2aXR5TXVsdCA9IHpvbmUgPT09ICdmcm9udCcgPyAxLjUwIDogMS40NDtcbiAgICAgICAgICAgIHRoaXMuaGFuZURyYWdNdWx0ID0gem9uZSA9PT0gJ2Zyb250JyA/IDEuNTUgOiB6b25lID09PSAnbWlkJyA/IDEuMjIgOiAwLjg4O1xuICAgICAgICAgICAgY29uc3QgcmFsbHlCb29zdCA9IE1hdGgubWluKHRoaXMucmFsbHkgKiA4LCA5MCk7XG4gICAgICAgICAgICBjb25zdCBmbGlnaHRUaW1lID0gUGhhc2VyLk1hdGguQ2xhbXAoXG4gICAgICAgICAgICAgICh6b25lID09PSAnZnJvbnQnID8gMS40MiA6IDEuNDYpICogY2ZnLnJldHVybkZsaWdodE11bHQgLSByYWxseUJvb3N0ICogMC4wMDA3LFxuICAgICAgICAgICAgICAxLjE4LFxuICAgICAgICAgICAgICAxLjYwXG4gICAgICAgICAgICApO1xuICAgICAgICAgICAgY29uc3QgdmVsID0gdGhpcy5zb2x2ZUJhbGxpc3RpY1ZlbG9jaXR5KFxuICAgICAgICAgICAgICB0aGlzLmhhbmVYLFxuICAgICAgICAgICAgICB0aGlzLmhhbmVZLFxuICAgICAgICAgICAgICB0YXJnZXRQbGF5ZXJYLFxuICAgICAgICAgICAgICBkcm9wVGFyZ2V0WSxcbiAgICAgICAgICAgICAgZmxpZ2h0VGltZSxcbiAgICAgICAgICAgICAgdGhpcy5oYW5lR3Jhdml0eU11bHQsXG4gICAgICAgICAgICAgIHRoaXMuaGFuZURyYWdNdWx0XG4gICAgICAgICAgICApO1xuICAgICAgICAgICAgdGhpcy5oYW5lVnggPSB2ZWwudng7XG4gICAgICAgICAgICB0aGlzLmhhbmVWeSA9IHZlbC52eTtcblxuICAgICAgICAgICAgdGhpcy5hdWRpby5wbGF5SGl0KCdnb29kJyk7XG4gICAgICAgICAgICB0aGlzLnNwYXduSGl0QnVyc3QodGhpcy5oYW5lWCwgdGhpcy5oYW5lWSwgZmFsc2UsIGZhbHNlKTtcbiAgICAgICAgICAgIHRoaXMuc3Bhd25DYWxsb3V0KHRoaXMuaGFuZVgsIHRoaXMuaGFuZVkgLSA0MCwgJ1x1MzA1OVx1MzA0Rlx1MzA0NFx1NEUwQVx1MzA1Mlx1RkYwMScsICcjYzhlOGZmJywgMjMpO1xuICAgICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgICB0aGlzLmhhbmVHcmF2aXR5TXVsdCA9IGlzUGVyZmVjdFxuICAgICAgICAgICAgICA/IHpvbmUgPT09ICdmcm9udCdcbiAgICAgICAgICAgICAgICA/IDAuOTZcbiAgICAgICAgICAgICAgICA6IDAuNzhcbiAgICAgICAgICAgICAgOiB6b25lID09PSAnZnJvbnQnXG4gICAgICAgICAgICAgICAgPyAxLjA4XG4gICAgICAgICAgICAgICAgOiB6b25lID09PSAnbWlkJ1xuICAgICAgICAgICAgICAgICAgPyAxLjAyXG4gICAgICAgICAgICAgICAgICA6IDAuOTY7XG4gICAgICAgICAgICB0aGlzLmhhbmVEcmFnTXVsdCA9IGlzUGVyZmVjdFxuICAgICAgICAgICAgICA/IHpvbmUgPT09ICdmcm9udCdcbiAgICAgICAgICAgICAgICA/IDEuMzhcbiAgICAgICAgICAgICAgICA6IDAuNzhcbiAgICAgICAgICAgICAgOiB6b25lID09PSAnZnJvbnQnXG4gICAgICAgICAgICAgICAgPyAxLjU4XG4gICAgICAgICAgICAgICAgOiB6b25lID09PSAnbWlkJ1xuICAgICAgICAgICAgICAgICAgPyAxLjE2XG4gICAgICAgICAgICAgICAgICA6IDAuODU7XG4gICAgICAgICAgICBjb25zdCByYWxseUJvb3N0ID0gTWF0aC5taW4odGhpcy5yYWxseSAqIDEwLCAxMTApO1xuICAgICAgICAgICAgY29uc3QgYmFzZUZsaWdodCA9XG4gICAgICAgICAgICAgIChpc1BlcmZlY3RcbiAgICAgICAgICAgICAgICA/IHpvbmUgPT09ICdmcm9udCdcbiAgICAgICAgICAgICAgICAgID8gMC45NFxuICAgICAgICAgICAgICAgICAgOiAwLjkwXG4gICAgICAgICAgICAgICAgOiB6b25lID09PSAnZnJvbnQnXG4gICAgICAgICAgICAgICAgICA/IDEuMTRcbiAgICAgICAgICAgICAgICAgIDogMS4xOCkgKiBjZmcucmV0dXJuRmxpZ2h0TXVsdDtcbiAgICAgICAgICAgIGNvbnN0IGZsaWdodFRpbWUgPSBQaGFzZXIuTWF0aC5DbGFtcChiYXNlRmxpZ2h0IC0gcmFsbHlCb29zdCAqIDAuMDAwOSwgMC43NiwgMS4zOCk7XG4gICAgICAgICAgICBjb25zdCB2ZWwgPSB0aGlzLnNvbHZlQmFsbGlzdGljVmVsb2NpdHkoXG4gICAgICAgICAgICAgIHRoaXMuaGFuZVgsXG4gICAgICAgICAgICAgIHRoaXMuaGFuZVksXG4gICAgICAgICAgICAgIHRhcmdldFBsYXllclgsXG4gICAgICAgICAgICAgIGlzUGVyZmVjdCAmJiB6b25lICE9PSAnZnJvbnQnID8gZHJpdmVUYXJnZXRZIDogZHJvcFRhcmdldFksXG4gICAgICAgICAgICAgIGZsaWdodFRpbWUsXG4gICAgICAgICAgICAgIHRoaXMuaGFuZUdyYXZpdHlNdWx0LFxuICAgICAgICAgICAgICB0aGlzLmhhbmVEcmFnTXVsdFxuICAgICAgICAgICAgKTtcbiAgICAgICAgICAgIHRoaXMuaGFuZVZ4ID0gdmVsLnZ4O1xuICAgICAgICAgICAgdGhpcy5oYW5lVnkgPSB2ZWwudnk7XG5cbiAgICAgICAgICAgIHRoaXMuYXVkaW8ucGxheUhpdChpc1BlcmZlY3QgPyAncGVyZmVjdCcgOiAnZ29vZCcpO1xuICAgICAgICAgICAgdGhpcy5zcGF3bkhpdEJ1cnN0KHRoaXMuaGFuZVgsIHRoaXMuaGFuZVksIGlzUGVyZmVjdCwgZmFsc2UpO1xuICAgICAgICAgICAgdGhpcy5zcGF3bkNhbGxvdXQoXG4gICAgICAgICAgICAgIHRoaXMuaGFuZVgsXG4gICAgICAgICAgICAgIHRoaXMuaGFuZVkgLSA0MCxcbiAgICAgICAgICAgICAgaXNQZXJmZWN0ID8gJ1x1OTJFRFx1MzA0NFx1RkYwMScgOiAnXHUzMEREXHUzMEYzXHVGRjAxJyxcbiAgICAgICAgICAgICAgaXNQZXJmZWN0ID8gJyNkNGI4ZmYnIDogJyNmZmY1ZGMnLFxuICAgICAgICAgICAgICBpc1BlcmZlY3QgPyAyNiA6IDIyXG4gICAgICAgICAgICApO1xuICAgICAgICAgIH1cbiAgICAgICAgICB0aGlzLnVwZGF0ZUh1ZFRleHRzKCk7XG4gICAgICAgIH1cbiAgICAgIH1cbiAgICB9XG4gICAgaWYgKHRoaXMuY3B1U3dpbmdDb29sZG93biA+IDApIHtcbiAgICAgIHRoaXMuY3B1U3dpbmdDb29sZG93biA9IE1hdGgubWF4KDAsIHRoaXMuY3B1U3dpbmdDb29sZG93biAtIGR0KTtcbiAgICB9XG4gICAgaWYgKHRoaXMuY3B1RmxpbmNoVGltZXIgPiAwKSB7XG4gICAgICB0aGlzLmNwdUZsaW5jaFRpbWVyID0gTWF0aC5tYXgoMCwgdGhpcy5jcHVGbGluY2hUaW1lciAtIGR0KTtcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIHVwZGF0ZUhhbmUoZHQ6IG51bWJlcik6IHZvaWQge1xuICAgIGlmICghdGhpcy5oYW5lQWN0aXZlKSByZXR1cm47XG5cbiAgICBjb25zdCBkcmFnID0gSEFORV9BSVJfRFJBR19YICogdGhpcy5oYW5lRHJhZ011bHQ7XG4gICAgY29uc3QgZ3Jhdml0eSA9IEhBTkVfR1JBVklUWSAqIHRoaXMuaGFuZUdyYXZpdHlNdWx0O1xuICAgIHRoaXMuaGFuZVZ4ICo9IE1hdGgubWF4KDAsIDEgLSBkcmFnICogZHQpO1xuICAgIHRoaXMuaGFuZVZ5ICs9IGdyYXZpdHkgKiBkdDtcbiAgICB0aGlzLmhhbmVYICs9IHRoaXMuaGFuZVZ4ICogZHQ7XG4gICAgdGhpcy5oYW5lWSArPSB0aGlzLmhhbmVWeSAqIGR0O1xuXG4gICAgaWYgKHRoaXMuaGFuZVggPCA3NSkge1xuICAgICAgdGhpcy5oYW5lWCA9IDc1O1xuICAgICAgdGhpcy5oYW5lVnggPSBNYXRoLmFicyh0aGlzLmhhbmVWeCkgKiAwLjQ4O1xuICAgIH0gZWxzZSBpZiAodGhpcy5oYW5lWCA+IFdPUkxEX1cgLSA3NSkge1xuICAgICAgdGhpcy5oYW5lWCA9IFdPUkxEX1cgLSA3NTtcbiAgICAgIHRoaXMuaGFuZVZ4ID0gLU1hdGguYWJzKHRoaXMuaGFuZVZ4KSAqIDAuNDg7XG4gICAgfVxuXG4gICAgY29uc3QgYW5nbGUgPSBNYXRoLmF0YW4yKHRoaXMuaGFuZVZ5LCB0aGlzLmhhbmVWeCkgLSBNYXRoLlBJIC8gMjtcbiAgICB0aGlzLmhhbmVTcHJpdGUuc2V0UG9zaXRpb24odGhpcy5oYW5lWCwgdGhpcy5oYW5lWSk7XG4gICAgdGhpcy5oYW5lU3ByaXRlLnNldFJvdGF0aW9uKGFuZ2xlKTtcblxuICAgIC8vIFN1YnRsZSBzcGVlZCBzdHJldGNoIG9uIGJsYXppbmcgcG93ZXIgZHJpdmVzXG4gICAgY29uc3Qgc3BlZWQgPSBNYXRoLmh5cG90KHRoaXMuaGFuZVZ4LCB0aGlzLmhhbmVWeSk7XG4gICAgaWYgKHRoaXMuaGFuZUlzUG93ZXIgJiYgIXRoaXMuaGFuZUlzTG9iICYmIHNwZWVkID4gMTEwMCkge1xuICAgICAgdGhpcy5oYW5lU3ByaXRlLnNldFNjYWxlKDAuMjEsIDAuMjkpO1xuICAgIH0gZWxzZSB7XG4gICAgICB0aGlzLmhhbmVTcHJpdGUuc2V0U2NhbGUoMC4yNCwgMC4yNCk7XG4gICAgfVxuXG4gICAgY29uc3QgaGVpZ2h0UmF0aW8gPSBQaGFzZXIuTWF0aC5DbGFtcCgoR1JPVU5EX1kgLSB0aGlzLmhhbmVZKSAvIDQ4MCwgMCwgMSk7XG4gICAgdGhpcy5oYW5lU2hhZG93LnNldFBvc2l0aW9uKHRoaXMuaGFuZVgsIEdST1VORF9ZICsgNCk7XG4gICAgdGhpcy5oYW5lU2hhZG93LnNldFNjYWxlKDEgLSBoZWlnaHRSYXRpbyAqIDAuNTIpO1xuICAgIHRoaXMuaGFuZVNoYWRvdy5zZXRBbHBoYSgwLjQyIC0gaGVpZ2h0UmF0aW8gKiAwLjI0KTtcblxuICAgIC8vIEVtaXQgcGVyaW9kaWMgd2luZC1jdXQgc3RyZWFrcyAmIGZlc3RpdmUgdHJhaWwgc3BhcmtzIHdoaWxlIGEgYmxhemluZyBzaG90IG9yIGhvdCByYWxseSBmbGllc1xuICAgIGlmICh0aGlzLmhhbmVJc1Bvd2VyIHx8ICh0aGlzLmhhbmVJc1NtYXNoICYmIHNwZWVkID4gMTAwMCkgfHwgdGhpcy5yYWxseSA+PSA2KSB7XG4gICAgICB0aGlzLmhhbmVXaW5kRW1pdFRpbWVyIC09IGR0O1xuICAgICAgaWYgKHRoaXMuaGFuZVdpbmRFbWl0VGltZXIgPD0gMCkge1xuICAgICAgICB0aGlzLmhhbmVXaW5kRW1pdFRpbWVyID0gdGhpcy5oYW5lSXNQb3dlciA/IDAuMDMyIDogMC4wNjU7XG4gICAgICAgIHRoaXMuc3Bhd25XaW5kU3RyZWFrcyhcbiAgICAgICAgICB0aGlzLmhhbmVYLFxuICAgICAgICAgIHRoaXMuaGFuZVksXG4gICAgICAgICAgdGhpcy5oYW5lVngsXG4gICAgICAgICAgdGhpcy5oYW5lVnksXG4gICAgICAgICAgdGhpcy5oYW5lSXNMb2IgPyAweDhlZjRmZiA6IHRoaXMucmFsbHkgPj0gOCA/IDB4ZmY3MDU4IDogMHhmZmU0NmIsXG4gICAgICAgICAgMVxuICAgICAgICApO1xuICAgICAgICBpZiAodGhpcy5oYW5lSXNQb3dlciB8fCB0aGlzLnJhbGx5ID49IDYpIHtcbiAgICAgICAgICBjb25zdCBiID0gdGhpcy5hY3F1aXJlQnVyc3QoKTtcbiAgICAgICAgICBpZiAoYikge1xuICAgICAgICAgICAgY29uc3QgdXNlUGV0YWwgPSB0aGlzLnJhbGx5ID49IDYgJiYgTWF0aC5yYW5kb20oKSA8IDAuNDU7XG4gICAgICAgICAgICBiLmFjdGl2ZSA9IHRydWU7XG4gICAgICAgICAgICBiLnZ4ID0gLXRoaXMuaGFuZVZ4ICogMC4wOCArIFBoYXNlci5NYXRoLkZsb2F0QmV0d2VlbigtNDAsIDQwKTtcbiAgICAgICAgICAgIGIudnkgPSAtdGhpcy5oYW5lVnkgKiAwLjA4ICsgUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKC00MCwgNDApO1xuICAgICAgICAgICAgYi5ncmF2aXR5ID0gdXNlUGV0YWwgPyA2MCA6IDA7XG4gICAgICAgICAgICBiLmxpZmUgPSAwO1xuICAgICAgICAgICAgYi5tYXhMaWZlID0gMC4yODtcbiAgICAgICAgICAgIGIuc3RhcnRTY2FsZSA9IHVzZVBldGFsID8gMC41NSA6IDAuNDg7XG4gICAgICAgICAgICBiLnJvdFNwZWVkID0gdXNlUGV0YWwgPyA1IDogMDtcbiAgICAgICAgICAgIGIuc3ByaXRlLnNldFRleHR1cmUodXNlUGV0YWwgPyAncGV0YWxfdGV4JyA6ICdzcGFya190ZXgnKTtcbiAgICAgICAgICAgIGIuc3ByaXRlLnNldFRpbnQoXG4gICAgICAgICAgICAgIHVzZVBldGFsID8gMHhmZmI4ZDAgOiB0aGlzLmhhbmVJc0xvYiA/IDB4N2VmNmZmIDogMHhmZmQyNGRcbiAgICAgICAgICAgICk7XG4gICAgICAgICAgICBiLnNwcml0ZS5zZXRQb3NpdGlvbih0aGlzLmhhbmVYLCB0aGlzLmhhbmVZKTtcbiAgICAgICAgICAgIGIuc3ByaXRlLnNldFNjYWxlKGIuc3RhcnRTY2FsZSk7XG4gICAgICAgICAgICBiLnNwcml0ZS5zZXRBbHBoYSgwLjg1KTtcbiAgICAgICAgICAgIGIuc3ByaXRlLnNldFZpc2libGUodHJ1ZSk7XG4gICAgICAgICAgfVxuICAgICAgICB9XG4gICAgICB9XG4gICAgfVxuXG4gICAgLy8gUHVyZSBHUFUgc3ByaXRlIHRyYWlsICsgc2h1dHRsZWNvY2sgYWZ0ZXJpbWFnZXMgKHplcm8gcGVyLWZyYW1lIEdyYXBoaWNzIHRlc3NlbGxhdGlvbilcbiAgICBjb25zdCBtYXhUcmFpbCA9IHRoaXMuaGFuZUlzUG93ZXIgPyBUUkFJTF9QT09MX1NJWkUgOiB0aGlzLmhhbmVJc1NtYXNoIHx8IHRoaXMucmFsbHkgPj0gNiA/IDE1IDogOTtcbiAgICB0aGlzLmhhbmVUcmFpbFBvaW50cy5wdXNoKHsgeDogdGhpcy5oYW5lWCwgeTogdGhpcy5oYW5lWSwgcm90OiBhbmdsZSB9KTtcbiAgICB3aGlsZSAodGhpcy5oYW5lVHJhaWxQb2ludHMubGVuZ3RoID4gbWF4VHJhaWwpIHtcbiAgICAgIHRoaXMuaGFuZVRyYWlsUG9pbnRzLnNoaWZ0KCk7XG4gICAgfVxuXG4gICAgY29uc3QgdHJhaWxUaW50ID0gdGhpcy5oYW5lSXNQb3dlclxuICAgICAgPyB0aGlzLmhhbmVJc0xvYlxuICAgICAgICA/IDB4NmNlZWZmXG4gICAgICAgIDogMHhmZjZiMjRcbiAgICAgIDogdGhpcy5oYW5lSXNMb2JcbiAgICAgICAgPyAweDdjZThmZlxuICAgICAgICA6IHRoaXMuaGFuZUlzU21hc2hcbiAgICAgICAgICA/IDB4ZmZlMjZhXG4gICAgICAgICAgOiB0aGlzLnJhbGx5ID49IDZcbiAgICAgICAgICAgID8gMHhmZjllYzRcbiAgICAgICAgICAgIDogMHhmZmY1ZTA7XG4gICAgY29uc3QgbGVuID0gdGhpcy5oYW5lVHJhaWxQb2ludHMubGVuZ3RoO1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgVFJBSUxfUE9PTF9TSVpFOyBpKyspIHtcbiAgICAgIGNvbnN0IGRvdCA9IHRoaXMuaGFuZVRyYWlsU3ByaXRlc1tpXTtcbiAgICAgIGlmIChpIDwgbGVuIC0gMSkge1xuICAgICAgICBjb25zdCBwdCA9IHRoaXMuaGFuZVRyYWlsUG9pbnRzW2ldO1xuICAgICAgICBjb25zdCB0ID0gKGkgKyAxKSAvIGxlbjtcbiAgICAgICAgZG90LnNldFZpc2libGUodHJ1ZSk7XG4gICAgICAgIGRvdC5zZXRQb3NpdGlvbihwdC54LCBwdC55KTtcbiAgICAgICAgZG90LnNldFRpbnQodHJhaWxUaW50KTtcbiAgICAgICAgZG90LnNldFNjYWxlKCh0aGlzLmhhbmVJc1Bvd2VyID8gMC44OCA6IHRoaXMuaGFuZUlzU21hc2ggPyAwLjU4IDogMC4zNikgKiB0KTtcbiAgICAgICAgZG90LnNldEFscGhhKHQgKiAodGhpcy5oYW5lSXNQb3dlciA/IDAuODYgOiB0aGlzLmhhbmVJc1NtYXNoID8gMC42MiA6IDAuMzYpKTtcbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIGRvdC5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICAgIH1cbiAgICB9XG5cbiAgICAvLyBTaHV0dGxlY29jayBhZnRlcmltYWdlIGdob3N0cyBvbiBjaGFyZ2VkICYgc21hc2ggc2hvdHNcbiAgICBjb25zdCBzaG93R2hvc3RzID0gKHRoaXMuaGFuZUlzUG93ZXIgfHwgdGhpcy5oYW5lSXNTbWFzaCkgJiYgbGVuID49IDQ7XG4gICAgZm9yIChsZXQgZyA9IDA7IGcgPCBHSE9TVF9QT09MX1NJWkU7IGcrKykge1xuICAgICAgY29uc3QgZ2hvc3QgPSB0aGlzLmhhbmVHaG9zdFNwcml0ZXNbZ107XG4gICAgICBpZiAoc2hvd0dob3N0cykge1xuICAgICAgICBjb25zdCBpZHggPSBsZW4gLSAxIC0gKGcgKyAxKSAqICh0aGlzLmhhbmVJc1Bvd2VyID8gMiA6IDMpO1xuICAgICAgICBpZiAoaWR4ID49IDApIHtcbiAgICAgICAgICBjb25zdCBwdCA9IHRoaXMuaGFuZVRyYWlsUG9pbnRzW2lkeF07XG4gICAgICAgICAgY29uc3QgZmFkZSA9IDEgLSAoZyArIDEpIC8gKEdIT1NUX1BPT0xfU0laRSArIDEpO1xuICAgICAgICAgIGdob3N0LnNldFZpc2libGUodHJ1ZSk7XG4gICAgICAgICAgZ2hvc3Quc2V0UG9zaXRpb24ocHQueCwgcHQueSk7XG4gICAgICAgICAgZ2hvc3Quc2V0Um90YXRpb24ocHQucm90KTtcbiAgICAgICAgICBnaG9zdC5zZXRTY2FsZSgwLjI0ICogKDAuOTIgLSBnICogMC4wNikpO1xuICAgICAgICAgIGdob3N0LnNldFRpbnQodGhpcy5oYW5lSXNMb2IgPyAweDdjZWVmZiA6IDB4ZmZjYzQ0KTtcbiAgICAgICAgICBnaG9zdC5zZXRBbHBoYShmYWRlICogKHRoaXMuaGFuZUlzUG93ZXIgPyAwLjYyIDogMC4zNikpO1xuICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgIGdob3N0LnNldFZpc2libGUoZmFsc2UpO1xuICAgICAgICB9XG4gICAgICB9IGVsc2Uge1xuICAgICAgICBnaG9zdC5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICAgIH1cbiAgICB9XG5cbiAgICAvLyBQcmUtYmFrZWQgR1BVIHRpbWluZyByaW5nIHNwcml0ZVxuICAgIGlmICh0aGlzLmhhbmVMYXN0SGl0dGVyID09PSAnY3B1JyAmJiB0aGlzLmhhbmVYIDwgQ0VOVEVSX1ggKyA4MCkge1xuICAgICAgY29uc3QgZGlzdCA9IE1hdGguaHlwb3QodGhpcy5oYW5lWCAtICh0aGlzLnBsYXllclggKyA2MCksIHRoaXMuaGFuZVkgLSAoR1JPVU5EX1kgLSAxMTYpKTtcbiAgICAgIGlmIChkaXN0IDwgMTU1KSB7XG4gICAgICAgIGNvbnN0IGluU3dlZXQgPSBkaXN0IDwgNjAgJiYgdGhpcy5oYW5lWSA8IEdST1VORF9ZIC0gNTY7XG4gICAgICAgIHRoaXMudGltaW5nUmluZ1Nwcml0ZS5zZXRWaXNpYmxlKHRydWUpO1xuICAgICAgICB0aGlzLnRpbWluZ1JpbmdTcHJpdGUuc2V0UG9zaXRpb24odGhpcy5oYW5lWCwgdGhpcy5oYW5lWSk7XG4gICAgICAgIHRoaXMudGltaW5nUmluZ1Nwcml0ZS5zZXRTY2FsZShpblN3ZWV0ID8gMC42NCA6IDAuNTIpO1xuICAgICAgICB0aGlzLnRpbWluZ1JpbmdTcHJpdGUuc2V0VGludChpblN3ZWV0ID8gMHhmZmUxNGQgOiAweGZmZmZmZik7XG4gICAgICAgIHRoaXMudGltaW5nUmluZ1Nwcml0ZS5zZXRBbHBoYShpblN3ZWV0ID8gMC45MiA6IDAuNTUpO1xuICAgICAgfSBlbHNlIHtcbiAgICAgICAgdGhpcy50aW1pbmdSaW5nU3ByaXRlLnNldFZpc2libGUoZmFsc2UpO1xuICAgICAgfVxuICAgIH0gZWxzZSB7XG4gICAgICB0aGlzLnRpbWluZ1JpbmdTcHJpdGUuc2V0VmlzaWJsZShmYWxzZSk7XG4gICAgfVxuXG4gICAgLy8gR3JvdW5kIGltcGFjdCAtPiBwb2ludCBzY29yZWRcbiAgICBpZiAodGhpcy5oYW5lWSA+PSBHUk9VTkRfWSAtIDEyKSB7XG4gICAgICB0aGlzLmhhbmVZID0gR1JPVU5EX1kgLSAxMjtcbiAgICAgIHRoaXMuaGFuZVNwcml0ZS5zZXRQb3NpdGlvbih0aGlzLmhhbmVYLCB0aGlzLmhhbmVZKTtcbiAgICAgIGNvbnN0IGxvc2VyOiBTaWRlID0gdGhpcy5oYW5lWCA8IENFTlRFUl9YID8gJ3BsYXllcicgOiAnY3B1JztcbiAgICAgIHRoaXMuZmluaXNoUm91bmQobG9zZXIpO1xuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgc3luY0NoYXJhY3RlclNwcml0ZXMoKTogdm9pZCB7XG4gICAgbGV0IHB5ID0gR1JPVU5EX1k7XG4gICAgbGV0IHN4ID0gMC42NjtcbiAgICBsZXQgc3kgPSAwLjY2O1xuICAgIGxldCByb3QgPSAwO1xuXG4gICAgaWYgKHRoaXMucGxheWVyRmxpbmNoVGltZXIgPiAwKSB7XG4gICAgICB0aGlzLnNldENoYXJhY3RlclBvc2UodGhpcy5wbGF5ZXJTcHJpdGUsICdwbGF5ZXJfYWthbmUnLCAzKTtcbiAgICAgIHRoaXMucGxheWVyU3ByaXRlLmNsZWFyVGludCgpO1xuICAgIH0gZWxzZSBpZiAodGhpcy5wbGF5ZXJTd2luZ1RpbWVyID4gMCkge1xuICAgICAgdGhpcy5wbGF5ZXJTcHJpdGUuY2xlYXJUaW50KCk7XG4gICAgICBjb25zdCB0ID0gMSAtIHRoaXMucGxheWVyU3dpbmdUaW1lciAvIE1hdGgubWF4KHRoaXMucGxheWVyU3dpbmdEdXJhdGlvbiwgMC4wMSk7XG4gICAgICBpZiAodGhpcy5wbGF5ZXJTd2luZ1R5cGUgPT09ICd1cHBlcicpIHtcbiAgICAgICAgLy8gRGVkaWNhdGVkIDItc3RhZ2UgdW5kZXJoYW5kIHNjb29wLXVwIG1vdGlvbjpcbiAgICAgICAgLy8gUGhhc2UgMSAodCA8IDAuMjQpOiBsb3cgY3JvdWNoIHByZXBhcmF0b3J5IHBvc2Ugd2l0aCBwYWRkbGUgZHJvcHBlZCBsb3cgYmVoaW5kXG4gICAgICAgIC8vIFBoYXNlIDIgKHQgPj0gMC4yNCk6IHN3ZWVwaW5nIHVwd2FyZCBmb2xsb3ctdGhyb3VnaCB3aXRoIGFybS9oYWdvaXRhIHJhaXNlZCBoaWdoICYgc2xlZXZlIGJpbGxvd2luZ1xuICAgICAgICBpZiAodCA8IDAuMjQpIHtcbiAgICAgICAgICBjb25zdCBwID0gdCAvIDAuMjQ7XG4gICAgICAgICAgdGhpcy5zZXRDaGFyYWN0ZXJQb3NlKHRoaXMucGxheWVyU3ByaXRlLCAncGxheWVyX2FrYW5lX3Njb29wJywgMCk7XG4gICAgICAgICAgcHkgPSBHUk9VTkRfWSArICgxIC0gcCkgKiA1O1xuICAgICAgICAgIHJvdCA9IDAuMDUgKiAoMSAtIHApO1xuICAgICAgICAgIHN4ID0gMC42NiArICgxIC0gcCkgKiAwLjAyO1xuICAgICAgICAgIHN5ID0gMC42NiAtICgxIC0gcCkgKiAwLjAzO1xuICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgIGNvbnN0IGYgPSAodCAtIDAuMjQpIC8gMC43NjtcbiAgICAgICAgICB0aGlzLnNldENoYXJhY3RlclBvc2UodGhpcy5wbGF5ZXJTcHJpdGUsICdwbGF5ZXJfYWthbmVfc2Nvb3AnLCAxKTtcbiAgICAgICAgICBjb25zdCBsaWZ0ID0gTWF0aC5zaW4oTWF0aC5taW4oMSwgZiAqIDEuMTUpICogTWF0aC5QSSk7XG4gICAgICAgICAgcHkgPSBHUk9VTkRfWSAtIGxpZnQgKiAoMTIgKyB0aGlzLnBsYXllclN3aW5nUG93ZXIgKiA4KTtcbiAgICAgICAgICByb3QgPSBQaGFzZXIuTWF0aC5MaW5lYXIoMC4wNiwgLTAuMDcsIE1hdGgubWluKDEsIGYgKiAxLjUpKSAqICgxIC0gZiAqIDAuNDUpO1xuICAgICAgICAgIHN4ID0gMC42NiAtIGxpZnQgKiAwLjAyO1xuICAgICAgICAgIHN5ID0gMC42NiArIGxpZnQgKiAoMC4wNDUgKyB0aGlzLnBsYXllclN3aW5nUG93ZXIgKiAwLjAyNSk7XG4gICAgICAgIH1cbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIC8vIENyaXNwIGhvcml6b250YWwgZm9yd2FyZCBzd2luZyB3aXRoIHBvd2VyIGxlYW5cbiAgICAgICAgdGhpcy5zZXRDaGFyYWN0ZXJQb3NlKHRoaXMucGxheWVyU3ByaXRlLCAncGxheWVyX2FrYW5lJywgMik7XG4gICAgICAgIGNvbnN0IHB1bmNoID0gTWF0aC5zaW4odCAqIE1hdGguUEkpO1xuICAgICAgICByb3QgPSBwdW5jaCAqICgwLjA3ICsgdGhpcy5wbGF5ZXJTd2luZ1Bvd2VyICogMC4wOCk7XG4gICAgICAgIHN4ID0gMC42NiArIHB1bmNoICogMC4wNDtcbiAgICAgICAgc3kgPSAwLjY2IC0gcHVuY2ggKiAwLjAyO1xuICAgICAgfVxuICAgIH0gZWxzZSBpZiAodGhpcy5pc0NoYXJnaW5nICYmIHRoaXMuY2hhcmdlVGltZSA+PSAwLjA2KSB7XG4gICAgICAvLyBDb2lsZWQgd2luZC11cCBzdGFuY2Ugd2hpbGUgY2hhcmdpbmdcbiAgICAgIGNvbnN0IHJhdGlvID0gdGhpcy5jaGFyZ2VUaW1lIC8gTUFYX0NIQVJHRV9USU1FO1xuICAgICAgY29uc3QgaXNVcHBlciA9IHRoaXMuY2hhcmdlVHlwZSA9PT0gJ3VwcGVyJztcbiAgICAgIGlmIChpc1VwcGVyKSB7XG4gICAgICAgIC8vIEhvbGQgdGhlIGRlZGljYXRlZCBsb3ctY3JvdWNoIHNjb29wIHByZXBhcmF0b3J5IHBvc2Ugd2hpbGUgY2hhcmdpbmcgYW4gdXB3YXJkIGxvYlxuICAgICAgICB0aGlzLnNldENoYXJhY3RlclBvc2UodGhpcy5wbGF5ZXJTcHJpdGUsICdwbGF5ZXJfYWthbmVfc2Nvb3AnLCAwKTtcbiAgICAgICAgcHkgPSBHUk9VTkRfWSArIDYgKiByYXRpbztcbiAgICAgICAgc3ggPSAwLjY2ICsgcmF0aW8gKiAwLjAzO1xuICAgICAgICBzeSA9IDAuNjYgLSByYXRpbyAqIDAuMDQ1O1xuICAgICAgICByb3QgPSAwLjA2ICogcmF0aW87XG4gICAgICB9IGVsc2Uge1xuICAgICAgICB0aGlzLnNldENoYXJhY3RlclBvc2UodGhpcy5wbGF5ZXJTcHJpdGUsICdwbGF5ZXJfYWthbmUnLCAwKTtcbiAgICAgICAgcHkgPSBHUk9VTkRfWSArIDQgKiByYXRpbztcbiAgICAgICAgc3ggPSAwLjY2ICsgcmF0aW8gKiAwLjA0NTtcbiAgICAgICAgc3kgPSAwLjY2IC0gcmF0aW8gKiAwLjA1NTtcbiAgICAgICAgcm90ID0gLTAuMDkgKiByYXRpbztcbiAgICAgIH1cbiAgICAgIGNvbnN0IGppdHRlclggPSByYXRpbyA+PSAwLjkyID8gTWF0aC5zaW4odGhpcy5lbGFwc2VkVGltZSAqIDU1KSAqIDIuNSA6IDA7XG4gICAgICB0aGlzLnBsYXllclNwcml0ZS5zZXRQb3NpdGlvbih0aGlzLnBsYXllclggKyBqaXR0ZXJYLCBweSk7XG4gICAgICBpZiAocmF0aW8gPj0gMC45Mikge1xuICAgICAgICBjb25zdCBmbGFzaCA9IE1hdGguc2luKHRoaXMuZWxhcHNlZFRpbWUgKiAyNikgPiAwO1xuICAgICAgICB0aGlzLnBsYXllclNwcml0ZS5zZXRUaW50KGZsYXNoID8gKGlzVXBwZXIgPyAweGI4ZjRmZiA6IDB4ZmZmMGE4KSA6IDB4ZmZmZmZmKTtcbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIHRoaXMucGxheWVyU3ByaXRlLmNsZWFyVGludCgpO1xuICAgICAgfVxuICAgICAgdGhpcy5wbGF5ZXJTcHJpdGUuc2V0U2NhbGUoc3gsIHN5KTtcbiAgICAgIHRoaXMucGxheWVyU3ByaXRlLnNldFJvdGF0aW9uKHJvdCk7XG4gICAgICB0aGlzLnBsYXllclNoYWRvdy5zZXRQb3NpdGlvbih0aGlzLnBsYXllclgsIEdST1VORF9ZICsgNCk7XG4gICAgICB0aGlzLnN5bmNDcHVTcHJpdGUoKTtcbiAgICAgIHJldHVybjtcbiAgICB9IGVsc2UgaWYgKE1hdGguYWJzKHRoaXMucGxheWVyVngpID4gNDUpIHtcbiAgICAgIHRoaXMuc2V0Q2hhcmFjdGVyUG9zZSh0aGlzLnBsYXllclNwcml0ZSwgJ3BsYXllcl9ha2FuZScsIDEpO1xuICAgICAgdGhpcy5wbGF5ZXJTcHJpdGUuY2xlYXJUaW50KCk7XG4gICAgfSBlbHNlIHtcbiAgICAgIHRoaXMuc2V0Q2hhcmFjdGVyUG9zZSh0aGlzLnBsYXllclNwcml0ZSwgJ3BsYXllcl9ha2FuZScsIDApO1xuICAgICAgdGhpcy5wbGF5ZXJTcHJpdGUuY2xlYXJUaW50KCk7XG4gICAgfVxuXG4gICAgdGhpcy5wbGF5ZXJTcHJpdGUuc2V0UG9zaXRpb24odGhpcy5wbGF5ZXJYLCBweSk7XG4gICAgdGhpcy5wbGF5ZXJTcHJpdGUuc2V0U2NhbGUoc3gsIHN5KTtcbiAgICB0aGlzLnBsYXllclNwcml0ZS5zZXRSb3RhdGlvbihyb3QpO1xuICAgIHRoaXMucGxheWVyU2hhZG93LnNldFBvc2l0aW9uKHRoaXMucGxheWVyWCwgR1JPVU5EX1kgKyA0KTtcblxuICAgIHRoaXMuc3luY0NwdVNwcml0ZSgpO1xuICB9XG5cbiAgcHJpdmF0ZSBzeW5jQ3B1U3ByaXRlKCk6IHZvaWQge1xuICAgIGxldCBjeSA9IEdST1VORF9ZO1xuICAgIGxldCBzeCA9IDAuNjY7XG4gICAgbGV0IHN5ID0gMC42NjtcbiAgICBsZXQgcm90ID0gMDtcblxuICAgIGlmICh0aGlzLmNwdUZsaW5jaFRpbWVyID4gMCkge1xuICAgICAgdGhpcy5zZXRDaGFyYWN0ZXJQb3NlKHRoaXMuY3B1U3ByaXRlLCAnY3B1X3N1bWlyZScsIDMpO1xuICAgIH0gZWxzZSBpZiAodGhpcy5jcHVTd2luZ1RpbWVyID4gMCkge1xuICAgICAgaWYgKHRoaXMuY3B1U3dpbmdUeXBlID09PSAndXBwZXInKSB7XG4gICAgICAgIGNvbnN0IHQgPSAxIC0gdGhpcy5jcHVTd2luZ1RpbWVyIC8gTWF0aC5tYXgodGhpcy5jcHVTd2luZ0R1cmF0aW9uLCAwLjAxKTtcbiAgICAgICAgaWYgKHQgPCAwLjI0KSB7XG4gICAgICAgICAgY29uc3QgcCA9IHQgLyAwLjI0O1xuICAgICAgICAgIHRoaXMuc2V0Q2hhcmFjdGVyUG9zZSh0aGlzLmNwdVNwcml0ZSwgJ2NwdV9zdW1pcmVfc2Nvb3AnLCAwKTtcbiAgICAgICAgICBjeSA9IEdST1VORF9ZICsgKDEgLSBwKSAqIDU7XG4gICAgICAgICAgcm90ID0gLTAuMDUgKiAoMSAtIHApO1xuICAgICAgICAgIHN4ID0gMC42NiArICgxIC0gcCkgKiAwLjAyO1xuICAgICAgICAgIHN5ID0gMC42NiAtICgxIC0gcCkgKiAwLjAzO1xuICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgIGNvbnN0IGYgPSAodCAtIDAuMjQpIC8gMC43NjtcbiAgICAgICAgICB0aGlzLnNldENoYXJhY3RlclBvc2UodGhpcy5jcHVTcHJpdGUsICdjcHVfc3VtaXJlX3Njb29wJywgMSk7XG4gICAgICAgICAgY29uc3QgbGlmdCA9IE1hdGguc2luKE1hdGgubWluKDEsIGYgKiAxLjE1KSAqIE1hdGguUEkpO1xuICAgICAgICAgIGN5ID0gR1JPVU5EX1kgLSBsaWZ0ICogMTI7XG4gICAgICAgICAgcm90ID0gUGhhc2VyLk1hdGguTGluZWFyKC0wLjA2LCAwLjA3LCBNYXRoLm1pbigxLCBmICogMS41KSkgKiAoMSAtIGYgKiAwLjQ1KTtcbiAgICAgICAgICBzeCA9IDAuNjYgLSBsaWZ0ICogMC4wMjtcbiAgICAgICAgICBzeSA9IDAuNjYgKyBsaWZ0ICogMC4wNDU7XG4gICAgICAgIH1cbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIHRoaXMuc2V0Q2hhcmFjdGVyUG9zZSh0aGlzLmNwdVNwcml0ZSwgJ2NwdV9zdW1pcmUnLCAyKTtcbiAgICAgIH1cbiAgICB9IGVsc2UgaWYgKE1hdGguYWJzKHRoaXMuY3B1VngpID4gNDUpIHtcbiAgICAgIHRoaXMuc2V0Q2hhcmFjdGVyUG9zZSh0aGlzLmNwdVNwcml0ZSwgJ2NwdV9zdW1pcmUnLCAxKTtcbiAgICB9IGVsc2Uge1xuICAgICAgdGhpcy5zZXRDaGFyYWN0ZXJQb3NlKHRoaXMuY3B1U3ByaXRlLCAnY3B1X3N1bWlyZScsIDApO1xuICAgIH1cblxuICAgIHRoaXMuY3B1U3ByaXRlLnNldFBvc2l0aW9uKHRoaXMuY3B1WCwgY3kpO1xuICAgIHRoaXMuY3B1U3ByaXRlLnNldFNjYWxlKHN4LCBzeSk7XG4gICAgdGhpcy5jcHVTcHJpdGUuc2V0Um90YXRpb24ocm90KTtcbiAgICB0aGlzLmNwdVNoYWRvdy5zZXRQb3NpdGlvbih0aGlzLmNwdVgsIEdST1VORF9ZICsgNCk7XG4gICAgdGhpcy5zeW5jQ2hhcmFjdGVyRmFjZUluaygpO1xuICB9XG5cbiAgcHVibGljIGZpbmlzaFJvdW5kKGxvc2VyOiBTaWRlKTogdm9pZCB7XG4gICAgaWYgKHRoaXMuc2NyZWVuICE9PSAncGxheWluZycpIHJldHVybjtcblxuICAgIHRoaXMuaGFuZUFjdGl2ZSA9IGZhbHNlO1xuICAgIHRoaXMudGltaW5nUmluZ1Nwcml0ZS5zZXRWaXNpYmxlKGZhbHNlKTtcbiAgICB0aGlzLmNsZWFySGFuZVRyYWlsKCk7XG4gICAgdGhpcy5jYW5jZWxDaGFyZ2UoKTtcbiAgICB0aGlzLmF1ZGlvLnBsYXlNaXNzKCk7XG4gICAgdGhpcy5hdWRpby5wbGF5SW5rU3BsYXNoKCk7XG4gICAgdGhpcy50cmlnZ2VySW5rU3BsYXNoKHRoaXMuaGFuZVgsIEdST1VORF9ZIC0gMTApO1xuICAgIHRoaXMuc2hha2VNYXhUaW1lciA9IDAuMTY7XG4gICAgdGhpcy5zaGFrZVRpbWVyID0gMC4xNjtcbiAgICB0aGlzLnNoYWtlSW50ZW5zaXR5ID0gNy41O1xuXG4gICAgaWYgKGxvc2VyID09PSAncGxheWVyJykge1xuICAgICAgdGhpcy5jcHVTY29yZSArPSAxO1xuICAgICAgdGhpcy5wbGF5ZXJGbGluY2hUaW1lciA9IDEuNTtcbiAgICAgIHRoaXMuc2V0Q2hhcmFjdGVyUG9zZSh0aGlzLnBsYXllclNwcml0ZSwgJ3BsYXllcl9ha2FuZScsIDMpO1xuICAgICAgdGhpcy5wbGF5ZXJTcHJpdGUuc2V0Um90YXRpb24oMCk7XG4gICAgICB0aGlzLnBsYXllclNwcml0ZS5zZXRTY2FsZSgwLjY2KTtcbiAgICAgIHRoaXMubmV4dFNlcnZlciA9ICdwbGF5ZXInO1xuICAgIH0gZWxzZSB7XG4gICAgICB0aGlzLnBsYXllclNjb3JlICs9IDE7XG4gICAgICB0aGlzLmNwdUZsaW5jaFRpbWVyID0gMS41O1xuICAgICAgdGhpcy5zZXRDaGFyYWN0ZXJQb3NlKHRoaXMuY3B1U3ByaXRlLCAnY3B1X3N1bWlyZScsIDMpO1xuICAgICAgdGhpcy5jcHVTcHJpdGUuc2V0Um90YXRpb24oMCk7XG4gICAgICB0aGlzLmNwdVNwcml0ZS5zZXRTY2FsZSgwLjY2KTtcbiAgICAgIHRoaXMubmV4dFNlcnZlciA9ICdjcHUnO1xuICAgIH1cbiAgICB0aGlzLnN5bmNDaGFyYWN0ZXJGYWNlSW5rKCk7XG5cbiAgICBjb25zdCBsaXN0ID0gbG9zZXIgPT09ICdwbGF5ZXInID8gdGhpcy5wbGF5ZXJTY3JpYmJsZXMgOiB0aGlzLmNwdVNjcmliYmxlcztcbiAgICBjb25zdCBzY3JpYmJsZUluZm8gPSBTQ1JJQkJMRV9DQVRBTE9HW2xpc3QubGVuZ3RoICUgU0NSSUJCTEVfQ0FUQUxPRy5sZW5ndGhdO1xuXG4gICAgdGhpcy5wZW5hbHR5TG9zZXIgPSBsb3NlcjtcbiAgICB0aGlzLnBlbmFsdHlTY3JpYmJsZSA9IHNjcmliYmxlSW5mbztcbiAgICB0aGlzLnBlbmFsdHlUaW1lciA9IDA7XG4gICAgdGhpcy5wZW5hbHR5QnJ1c2hQbGF5ZWQgPSBmYWxzZTtcbiAgICB0aGlzLnBlbmFsdHlEb25lID0gZmFsc2U7XG4gICAgdGhpcy5wZW5hbHR5T2xkSW5rRGlydHkgPSB0cnVlO1xuICAgIHRoaXMucGVuYWx0eU5ld0lua0ZpbmlzaGVkID0gZmFsc2U7XG5cbiAgICB0aGlzLnVwZGF0ZUh1ZFRleHRzKCk7XG4gICAgdGhpcy5zZXRTY3JlZW4oJ3BlbmFsdHknKTtcbiAgICB0aGlzLnJlYnVpbGRQZW5hbHR5T3ZlcmxheSh0aGlzLnNjYWxlLndpZHRoLCB0aGlzLnNjYWxlLmhlaWdodCk7XG5cbiAgICBjb25zdCBsb3Nlck5hbWUgPSBsb3NlciA9PT0gJ3BsYXllcicgPyAnXHUzMDQyXHUzMDRCXHUzMDZEJyA6ICdcdTMwNTlcdTMwN0ZcdTMwOEMnO1xuICAgIHRoaXMucGVuYWx0eURlc2NUZXh0LnNldFRleHQoYCR7bG9zZXJOYW1lfVx1MzA2RVx1OTg1NFx1MzA2Qlx1MzAwQyR7c2NyaWJibGVJbmZvLmxhYmVsfVx1MzAwRFx1RkYwMWApO1xuICAgIHRoaXMucmVuZGVyUGVuYWx0eUlua1N0YXRlKCk7XG4gIH1cblxuICBwcml2YXRlIHJlbmRlclBlbmFsdHlJbmtTdGF0ZSgpOiB2b2lkIHtcbiAgICBjb25zdCBjeCA9IHRoaXMuc2NhbGUud2lkdGggLyAyO1xuICAgIGNvbnN0IGN5ID0gdGhpcy5wZW5hbHR5UG9ydHJhaXRZO1xuICAgIGNvbnN0IGZhY2VDZW50ZXJZID0gY3kgKyB0aGlzLnBlbmFsdHlQb3J0cmFpdFNpemUgKiAwLjAyO1xuICAgIGNvbnN0IGZhY2VSYWQgPSB0aGlzLnBlbmFsdHlQb3J0cmFpdFNpemUgKiAwLjIxO1xuXG4gICAgLy8gT25seSBkcmF3IGV4aXN0aW5nIHNjcmliYmxlcyBvbmNlIHdoZW4gZW50ZXJpbmcgcGVuYWx0eSBvciBvbiByZXNpemUhXG4gICAgaWYgKHRoaXMucGVuYWx0eU9sZElua0RpcnR5KSB7XG4gICAgICB0aGlzLnBlbmFsdHlPbGRJbmtEaXJ0eSA9IGZhbHNlO1xuICAgICAgY29uc3QgZXhpc3RpbmcgPSB0aGlzLnBlbmFsdHlMb3NlciA9PT0gJ3BsYXllcicgPyB0aGlzLnBsYXllclNjcmliYmxlcyA6IHRoaXMuY3B1U2NyaWJibGVzO1xuICAgICAgdGhpcy5wZW5hbHR5T2xkSW5rR2Z4LmNsZWFyKCk7XG4gICAgICBkcmF3QWxsU2NyaWJibGVzKHRoaXMucGVuYWx0eU9sZElua0dmeCwgZXhpc3RpbmcsIGN4LCBmYWNlQ2VudGVyWSwgZmFjZVJhZCk7XG4gICAgfVxuXG4gICAgaWYgKHRoaXMucGVuYWx0eU5ld0lua0ZpbmlzaGVkKSByZXR1cm47XG5cbiAgICBjb25zdCBkcmF3UHJvZ3Jlc3MgPSBQaGFzZXIuTWF0aC5DbGFtcCgodGhpcy5wZW5hbHR5VGltZXIgLSAwLjI1KSAvIDEuMSwgMCwgMSk7XG4gICAgdGhpcy5wZW5hbHR5TmV3SW5rR2Z4LmNsZWFyKCk7XG4gICAgaWYgKGRyYXdQcm9ncmVzcyA+IDApIHtcbiAgICAgIGNvbnN0IHRpcCA9IGRyYXdTY3JpYmJsZShcbiAgICAgICAgdGhpcy5wZW5hbHR5TmV3SW5rR2Z4LFxuICAgICAgICB0aGlzLnBlbmFsdHlTY3JpYmJsZS50eXBlLFxuICAgICAgICBjeCxcbiAgICAgICAgZmFjZUNlbnRlclksXG4gICAgICAgIGZhY2VSYWQsXG4gICAgICAgIGRyYXdQcm9ncmVzc1xuICAgICAgKTtcbiAgICAgIHRoaXMucGVuYWx0eUJydXNoLnNldFZpc2libGUoZHJhd1Byb2dyZXNzIDwgMSk7XG4gICAgICB0aGlzLnBlbmFsdHlCcnVzaC5zZXRQb3NpdGlvbih0aXAueCwgdGlwLnkpO1xuICAgICAgdGhpcy5wZW5hbHR5QnJ1c2guc2V0Um90YXRpb24oTWF0aC5zaW4odGhpcy5wZW5hbHR5VGltZXIgKiAyOCkgKiAwLjE0KTtcbiAgICAgIGlmIChkcmF3UHJvZ3Jlc3MgPj0gMSkge1xuICAgICAgICB0aGlzLnBlbmFsdHlOZXdJbmtGaW5pc2hlZCA9IHRydWU7XG4gICAgICB9XG4gICAgfSBlbHNlIHtcbiAgICAgIGNvbnN0IGludHJvID0gUGhhc2VyLk1hdGguQ2xhbXAodGhpcy5wZW5hbHR5VGltZXIgLyAwLjI1LCAwLCAxKTtcbiAgICAgIHRoaXMucGVuYWx0eUJydXNoLnNldFZpc2libGUodHJ1ZSk7XG4gICAgICB0aGlzLnBlbmFsdHlCcnVzaC5zZXRQb3NpdGlvbihcbiAgICAgICAgUGhhc2VyLk1hdGguTGluZWFyKGN4ICsgMTUwLCBjeCArIDEwLCBpbnRybyksXG4gICAgICAgIFBoYXNlci5NYXRoLkxpbmVhcihjeSAtIDEyMCwgZmFjZUNlbnRlclksIGludHJvKVxuICAgICAgKTtcbiAgICAgIHRoaXMucGVuYWx0eUJydXNoLnNldFJvdGF0aW9uKC0wLjIpO1xuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgdXBkYXRlUGVuYWx0eUFuaW1hdGlvbihkdDogbnVtYmVyLCBza2lwUHJlc3NlZDogYm9vbGVhbik6IHZvaWQge1xuICAgIHRoaXMucGVuYWx0eVRpbWVyICs9IGR0O1xuXG4gICAgaWYgKCF0aGlzLnBlbmFsdHlCcnVzaFBsYXllZCAmJiB0aGlzLnBlbmFsdHlUaW1lciA+PSAwLjI1KSB7XG4gICAgICB0aGlzLnBlbmFsdHlCcnVzaFBsYXllZCA9IHRydWU7XG4gICAgICB0aGlzLmF1ZGlvLnBsYXlJbmtCcnVzaCgpO1xuICAgIH1cblxuICAgIHRoaXMucmVuZGVyUGVuYWx0eUlua1N0YXRlKCk7XG5cbiAgICAvLyBBbmltYXRlIHNuYXBweSBpbmstc3BsYXNoIHN0YW1wIHJpZ2h0IGFzIHRoZSBzY3JpYmJsZSBjb21wbGV0ZXNcbiAgICBpZiAodGhpcy5wZW5hbHR5U3RhbXBTcGxhc2ggJiYgdGhpcy5wZW5hbHR5U3RhbXBTcGxhc2gudmlzaWJsZSkge1xuICAgICAgY29uc3QgZWxhcHNlZCA9IE1hdGgubWF4KDAsIHRoaXMucGVuYWx0eVRpbWVyIC0gMS40KTtcbiAgICAgIGNvbnN0IHQgPSBQaGFzZXIuTWF0aC5DbGFtcChlbGFwc2VkIC8gMC4zNSwgMCwgMSk7XG4gICAgICB0aGlzLnBlbmFsdHlTdGFtcFNwbGFzaC5zZXRTY2FsZShQaGFzZXIuTWF0aC5MaW5lYXIoMC43LCAxLjU1LCB0KSk7XG4gICAgICB0aGlzLnBlbmFsdHlTdGFtcFNwbGFzaC5zZXRBbHBoYShNYXRoLm1heCgwLCAoMSAtIHQpICogMC41MikpO1xuICAgICAgaWYgKHQgPj0gMSkgdGhpcy5wZW5hbHR5U3RhbXBTcGxhc2guc2V0VmlzaWJsZShmYWxzZSk7XG4gICAgfVxuXG4gICAgaWYgKCF0aGlzLnBlbmFsdHlEb25lICYmIHRoaXMucGVuYWx0eVRpbWVyID49IDEuNCkge1xuICAgICAgdGhpcy5wZW5hbHR5RG9uZSA9IHRydWU7XG4gICAgICBjb25zdCBsaXN0ID0gdGhpcy5wZW5hbHR5TG9zZXIgPT09ICdwbGF5ZXInID8gdGhpcy5wbGF5ZXJTY3JpYmJsZXMgOiB0aGlzLmNwdVNjcmliYmxlcztcbiAgICAgIGxpc3QucHVzaCh0aGlzLnBlbmFsdHlTY3JpYmJsZS50eXBlKTtcbiAgICAgIHRoaXMucmVmcmVzaEh1ZEluaygpO1xuICAgICAgdGhpcy5yZWZyZXNoQ2hhcmFjdGVyRmFjZUluaygpO1xuICAgICAgdGhpcy5wZW5hbHR5Q29udGludWVUZXh0LnNldFZpc2libGUodHJ1ZSk7XG4gICAgICB0aGlzLmF1ZGlvLnBsYXlJbmtTcGxhc2goKTtcbiAgICAgIGlmICh0aGlzLnBlbmFsdHlTdGFtcFNwbGFzaCkge1xuICAgICAgICB0aGlzLnBlbmFsdHlTdGFtcFNwbGFzaC5zZXRWaXNpYmxlKHRydWUpO1xuICAgICAgICB0aGlzLnBlbmFsdHlTdGFtcFNwbGFzaC5zZXRTY2FsZSgwLjcpO1xuICAgICAgICB0aGlzLnBlbmFsdHlTdGFtcFNwbGFzaC5zZXRBbHBoYSgwLjU1KTtcbiAgICAgIH1cbiAgICAgIHRoaXMuc2hha2VNYXhUaW1lciA9IDAuMTQ7XG4gICAgICB0aGlzLnNoYWtlVGltZXIgPSAwLjE0O1xuICAgICAgdGhpcy5zaGFrZUludGVuc2l0eSA9IDY7XG4gICAgfVxuXG4gICAgaWYgKHRoaXMucGVuYWx0eURvbmUgJiYgKHRoaXMucGVuYWx0eVRpbWVyID49IDIuNjUgfHwgc2tpcFByZXNzZWQpKSB7XG4gICAgICB0aGlzLmFkdmFuY2VBZnRlclBlbmFsdHkoKTtcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIGFkdmFuY2VBZnRlclBlbmFsdHkoKTogdm9pZCB7XG4gICAgaWYgKHRoaXMucm91bmQgPj0gTUFYX1JPVU5EUykge1xuICAgICAgdGhpcy5iZWdpbk1hdGNoQ2VsZWJyYXRpb24oKTtcbiAgICAgIHJldHVybjtcbiAgICB9XG5cbiAgICB0aGlzLnJvdW5kICs9IDE7XG4gICAgdGhpcy5zZXRTY3JlZW4oJ3BsYXlpbmcnKTtcbiAgICB0aGlzLmJlZ2luUm91bmQoKTtcbiAgfVxuXG4gIC8qKiBIZWxwZXIgZm9yIGRldGVybWluaXN0aWMgdmVyaWZpY2F0aW9uIG9mIGFueSAwLi41IHdpbiBvdXRjb21lICYgZm9ydHVuZSBjYWxsaWdyYXBoeSAqL1xuICBwdWJsaWMgZm9yY2VNYXRjaEVuZChwbGF5ZXJXaW5zOiBudW1iZXIpOiB2b2lkIHtcbiAgICBjb25zdCB3aW5zID0gUGhhc2VyLk1hdGguQ2xhbXAoTWF0aC5yb3VuZChwbGF5ZXJXaW5zKSwgMCwgTUFYX1JPVU5EUyk7XG4gICAgY29uc3QgbG9zc2VzID0gTUFYX1JPVU5EUyAtIHdpbnM7XG4gICAgdGhpcy5yb3VuZCA9IE1BWF9ST1VORFM7XG4gICAgdGhpcy5wbGF5ZXJTY29yZSA9IHdpbnM7XG4gICAgdGhpcy5jcHVTY29yZSA9IGxvc3NlcztcbiAgICB0aGlzLnBsYXllclNjcmliYmxlcyA9IFtdO1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgbG9zc2VzOyBpKyspIHtcbiAgICAgIHRoaXMucGxheWVyU2NyaWJibGVzLnB1c2goU0NSSUJCTEVfQ0FUQUxPR1tpICUgU0NSSUJCTEVfQ0FUQUxPRy5sZW5ndGhdLnR5cGUpO1xuICAgIH1cbiAgICB0aGlzLmNwdVNjcmliYmxlcyA9IFtdO1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgd2luczsgaSsrKSB7XG4gICAgICB0aGlzLmNwdVNjcmliYmxlcy5wdXNoKFNDUklCQkxFX0NBVEFMT0dbaSAlIFNDUklCQkxFX0NBVEFMT0cubGVuZ3RoXS50eXBlKTtcbiAgICB9XG4gICAgdGhpcy51cGRhdGVIdWRUZXh0cygpO1xuICAgIHRoaXMucmVmcmVzaEh1ZEluaygpO1xuICAgIHRoaXMucmVmcmVzaENoYXJhY3RlckZhY2VJbmsoKTtcbiAgICB0aGlzLmJlZ2luTWF0Y2hDZWxlYnJhdGlvbigpO1xuICB9XG5cbiAgcHJpdmF0ZSBhY3F1aXJlQnVyc3QoKTogQnVyc3RQYXJ0aWNsZSB8IG51bGwge1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgdGhpcy5idXJzdFBvb2wubGVuZ3RoOyBpKyspIHtcbiAgICAgIGlmICghdGhpcy5idXJzdFBvb2xbaV0uYWN0aXZlKSByZXR1cm4gdGhpcy5idXJzdFBvb2xbaV07XG4gICAgfVxuICAgIHJldHVybiBudWxsO1xuICB9XG5cbiAgcHJpdmF0ZSBzcGF3bkR1c3RQdWZmKHg6IG51bWJlciwgeTogbnVtYmVyLCBkaXJYOiBudW1iZXIpOiB2b2lkIHtcbiAgICBjb25zdCBjb3VudCA9IGRpclggPT09IDAgPyAzIDogMjtcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IGNvdW50OyBpKyspIHtcbiAgICAgIGNvbnN0IGIgPSB0aGlzLmFjcXVpcmVCdXJzdCgpO1xuICAgICAgaWYgKCFiKSBicmVhaztcbiAgICAgIGNvbnN0IHNwcmVhZFggPSBkaXJYID09PSAwID8gUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKC05MCwgOTApIDogZGlyWCAqIFBoYXNlci5NYXRoLkZsb2F0QmV0d2VlbigzNSwgOTUpO1xuICAgICAgYi5hY3RpdmUgPSB0cnVlO1xuICAgICAgYi52eCA9IHNwcmVhZFggKyBQaGFzZXIuTWF0aC5GbG9hdEJldHdlZW4oLTE4LCAxOCk7XG4gICAgICBiLnZ5ID0gUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKC01OCwgLTIyKTtcbiAgICAgIGIuZ3Jhdml0eSA9IDkwO1xuICAgICAgYi5saWZlID0gMDtcbiAgICAgIGIubWF4TGlmZSA9IFBoYXNlci5NYXRoLkZsb2F0QmV0d2VlbigwLjI4LCAwLjQyKTtcbiAgICAgIGIuc3RhcnRTY2FsZSA9IFBoYXNlci5NYXRoLkZsb2F0QmV0d2VlbigwLjQ1LCAwLjcyKTtcbiAgICAgIGIucm90U3BlZWQgPSBQaGFzZXIuTWF0aC5GbG9hdEJldHdlZW4oLTIuMiwgMi4yKTtcbiAgICAgIGIuc3ByaXRlLnNldFRleHR1cmUoJ2R1c3RfcHVmZl90ZXgnKTtcbiAgICAgIGIuc3ByaXRlLnNldFRpbnQoMHhmOGU3Y2MpO1xuICAgICAgYi5zcHJpdGUuc2V0UG9zaXRpb24oeCArIFBoYXNlci5NYXRoLkZsb2F0QmV0d2VlbigtMTQsIDE0KSwgeSk7XG4gICAgICBiLnNwcml0ZS5zZXRTY2FsZShiLnN0YXJ0U2NhbGUpO1xuICAgICAgYi5zcHJpdGUuc2V0QWxwaGEoMC42OCk7XG4gICAgICBiLnNwcml0ZS5zZXRWaXNpYmxlKHRydWUpO1xuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgc3Bhd25DZWxlYnJhdGlvbkJ1cnN0KHg6IG51bWJlciwgeTogbnVtYmVyLCBjb3VudDogbnVtYmVyLCBmZXN0aXZlOiBib29sZWFuKTogdm9pZCB7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCBjb3VudDsgaSsrKSB7XG4gICAgICBjb25zdCBiID0gdGhpcy5hY3F1aXJlQnVyc3QoKTtcbiAgICAgIGlmICghYikgYnJlYWs7XG4gICAgICBjb25zdCBhID0gKGkgLyBNYXRoLm1heCgxLCBjb3VudCkpICogTWF0aC5QSSAqIDIgKyBQaGFzZXIuTWF0aC5GbG9hdEJldHdlZW4oLTAuMjUsIDAuMjUpO1xuICAgICAgY29uc3Qgc3BkID0gUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKDExMCwgMzIwKTtcbiAgICAgIGIuYWN0aXZlID0gdHJ1ZTtcbiAgICAgIGIudnggPSBNYXRoLmNvcyhhKSAqIHNwZDtcbiAgICAgIGIudnkgPSBNYXRoLnNpbihhKSAqIHNwZCAtIDExMDtcbiAgICAgIGIuZ3Jhdml0eSA9IGZlc3RpdmUgPyAyNjAgOiAzODA7XG4gICAgICBiLmxpZmUgPSAwO1xuICAgICAgYi5tYXhMaWZlID0gUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKDAuNTUsIDAuOTUpO1xuICAgICAgYi5zdGFydFNjYWxlID0gUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKDAuNjUsIDEuMTUpO1xuICAgICAgYi5yb3RTcGVlZCA9IFBoYXNlci5NYXRoLkZsb2F0QmV0d2VlbigtNSwgNSk7XG4gICAgICBpZiAoZmVzdGl2ZSkge1xuICAgICAgICBjb25zdCByb2xsID0gaSAlIDM7XG4gICAgICAgIGlmIChyb2xsID09PSAwKSB7XG4gICAgICAgICAgYi5zcHJpdGUuc2V0VGV4dHVyZSgnY29uZmV0dGlfdGV4Jyk7XG4gICAgICAgICAgYi5zcHJpdGUuc2V0VGludChDT05GRVRUSV9DT0xPUlNbaSAlIENPTkZFVFRJX0NPTE9SUy5sZW5ndGhdKTtcbiAgICAgICAgfSBlbHNlIGlmIChyb2xsID09PSAxKSB7XG4gICAgICAgICAgYi5zcHJpdGUuc2V0VGV4dHVyZSgncGV0YWxfdGV4Jyk7XG4gICAgICAgICAgYi5zcHJpdGUuc2V0VGludCgweGZmYmZkNCk7XG4gICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgYi5zcHJpdGUuc2V0VGV4dHVyZSgnc3BhcmtfdGV4Jyk7XG4gICAgICAgICAgYi5zcHJpdGUuc2V0VGludCgweGZmZTQ2Yik7XG4gICAgICAgIH1cbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIGIuc3ByaXRlLnNldFRleHR1cmUoaSAlIDIgPT09IDAgPyAnaW5rX2Ryb3BfdGV4JyA6ICdzcGFya190ZXgnKTtcbiAgICAgICAgYi5zcHJpdGUuc2V0VGludChpICUgMiA9PT0gMCA/IDB4MTYxMjE0IDogMHhkOTM4NDgpO1xuICAgICAgfVxuICAgICAgYi5zcHJpdGUuc2V0UG9zaXRpb24oeCwgeSk7XG4gICAgICBiLnNwcml0ZS5zZXRTY2FsZShiLnN0YXJ0U2NhbGUpO1xuICAgICAgYi5zcHJpdGUuc2V0QWxwaGEoMC45NSk7XG4gICAgICBiLnNwcml0ZS5zZXRWaXNpYmxlKHRydWUpO1xuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgc3Bhd25DaGFyZ2VTcGFyayh4OiBudW1iZXIsIHk6IG51bWJlciwgdGludDogbnVtYmVyKTogdm9pZCB7XG4gICAgY29uc3QgYiA9IHRoaXMuYWNxdWlyZUJ1cnN0KCk7XG4gICAgaWYgKCFiKSByZXR1cm47XG4gICAgYi5hY3RpdmUgPSB0cnVlO1xuICAgIGIudnggPSBQaGFzZXIuTWF0aC5GbG9hdEJldHdlZW4oLTMwLCAzMCk7XG4gICAgYi52eSA9IFBoYXNlci5NYXRoLkZsb2F0QmV0d2VlbigtMTMwLCAtNzApO1xuICAgIGIuZ3Jhdml0eSA9IC00MDtcbiAgICBiLmxpZmUgPSAwO1xuICAgIGIubWF4TGlmZSA9IDAuMzI7XG4gICAgYi5zdGFydFNjYWxlID0gMC42NTtcbiAgICBiLnJvdFNwZWVkID0gMDtcbiAgICBiLnNwcml0ZS5zZXRUZXh0dXJlKCdzcGFya190ZXgnKTtcbiAgICBiLnNwcml0ZS5zZXRUaW50KHRpbnQpO1xuICAgIGIuc3ByaXRlLnNldFBvc2l0aW9uKHgsIHkpO1xuICAgIGIuc3ByaXRlLnNldFNjYWxlKGIuc3RhcnRTY2FsZSk7XG4gICAgYi5zcHJpdGUuc2V0QWxwaGEoMC45NSk7XG4gICAgYi5zcHJpdGUuc2V0VmlzaWJsZSh0cnVlKTtcbiAgfVxuXG4gIHByaXZhdGUgc3Bhd25IaXRCdXJzdCh4OiBudW1iZXIsIHk6IG51bWJlciwgaXNQZXJmZWN0OiBib29sZWFuLCBpc01heFBvd2VyOiBib29sZWFuKTogdm9pZCB7XG4gICAgY29uc3QgY291bnQgPSBpc01heFBvd2VyID8gMjIgOiBpc1BlcmZlY3QgPyAxNCA6IDc7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCBjb3VudDsgaSsrKSB7XG4gICAgICBjb25zdCBiID0gdGhpcy5hY3F1aXJlQnVyc3QoKTtcbiAgICAgIGlmICghYikgYnJlYWs7XG4gICAgICBjb25zdCBhID0gKGkgLyBjb3VudCkgKiBNYXRoLlBJICogMiArIFBoYXNlci5NYXRoLkZsb2F0QmV0d2VlbigtMC4yLCAwLjIpO1xuICAgICAgY29uc3Qgc3BkID0gUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKFxuICAgICAgICBpc01heFBvd2VyID8gMTg1IDogaXNQZXJmZWN0ID8gMTQ1IDogODUsXG4gICAgICAgIGlzTWF4UG93ZXIgPyA0MTAgOiBpc1BlcmZlY3QgPyAzMTUgOiAxOTVcbiAgICAgICk7XG4gICAgICBjb25zdCB1c2VJbmsgPSBpc01heFBvd2VyICYmIGkgJSA0ID09PSAwO1xuICAgICAgY29uc3QgdXNlUGV0YWwgPSAhdXNlSW5rICYmIGkgJSAzID09PSAxO1xuICAgICAgY29uc3Qga2V5ID0gdXNlSW5rID8gJ2lua19kcm9wX3RleCcgOiB1c2VQZXRhbCA/ICdwZXRhbF90ZXgnIDogJ3NwYXJrX3RleCc7XG4gICAgICBiLmFjdGl2ZSA9IHRydWU7XG4gICAgICBiLnZ4ID0gTWF0aC5jb3MoYSkgKiBzcGQ7XG4gICAgICBiLnZ5ID0gTWF0aC5zaW4oYSkgKiBzcGQgLSA0NTtcbiAgICAgIGIuZ3Jhdml0eSA9IHVzZVBldGFsID8gMTYwIDogMzQwO1xuICAgICAgYi5saWZlID0gMDtcbiAgICAgIGIubWF4TGlmZSA9IGlzTWF4UG93ZXIgPyAwLjU0IDogaXNQZXJmZWN0ID8gMC40NCA6IDAuMzU7XG4gICAgICBiLnN0YXJ0U2NhbGUgPSBpc01heFBvd2VyID8gMS4yIDogaXNQZXJmZWN0ID8gMC45NiA6IDAuNzI7XG4gICAgICBiLnJvdFNwZWVkID0gdXNlUGV0YWwgPyBQaGFzZXIuTWF0aC5GbG9hdEJldHdlZW4oLTYsIDYpIDogMDtcbiAgICAgIGIuc3ByaXRlLnNldFRleHR1cmUoa2V5KTtcbiAgICAgIGlmICh1c2VJbmspIHtcbiAgICAgICAgYi5zcHJpdGUuY2xlYXJUaW50KCk7XG4gICAgICB9IGVsc2UgaWYgKGlzTWF4UG93ZXIgJiYgdGhpcy5oYW5lSXNMb2IpIHtcbiAgICAgICAgYi5zcHJpdGUuc2V0VGludCgweDdlZWVmZik7XG4gICAgICB9IGVsc2UgaWYgKGlzTWF4UG93ZXIgJiYgIXVzZVBldGFsKSB7XG4gICAgICAgIGIuc3ByaXRlLnNldFRpbnQoaSAlIDIgPT09IDAgPyAweGZmZDI0ZCA6IDB4ZmY1YTM2KTtcbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIGIuc3ByaXRlLmNsZWFyVGludCgpO1xuICAgICAgfVxuICAgICAgYi5zcHJpdGUuc2V0UG9zaXRpb24oeCwgeSk7XG4gICAgICBiLnNwcml0ZS5zZXRTY2FsZShiLnN0YXJ0U2NhbGUpO1xuICAgICAgYi5zcHJpdGUuc2V0QWxwaGEoMSk7XG4gICAgICBiLnNwcml0ZS5zZXRWaXNpYmxlKHRydWUpO1xuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgc3Bhd25DYWxsb3V0KHg6IG51bWJlciwgeTogbnVtYmVyLCBsYWJlbDogc3RyaW5nLCBjb2xvcjogc3RyaW5nLCBzaXplOiBudW1iZXIpOiB2b2lkIHtcbiAgICBsZXQgc2xvdDogRmxvYXRpbmdDYWxsb3V0IHwgbnVsbCA9IG51bGw7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCB0aGlzLmNhbGxvdXRQb29sLmxlbmd0aDsgaSsrKSB7XG4gICAgICBpZiAoIXRoaXMuY2FsbG91dFBvb2xbaV0uYWN0aXZlKSB7XG4gICAgICAgIHNsb3QgPSB0aGlzLmNhbGxvdXRQb29sW2ldO1xuICAgICAgICBicmVhaztcbiAgICAgIH1cbiAgICB9XG4gICAgaWYgKCFzbG90KSB7XG4gICAgICBzbG90ID0gdGhpcy5jYWxsb3V0UG9vbFswXTtcbiAgICB9XG4gICAgc2xvdC5hY3RpdmUgPSB0cnVlO1xuICAgIHNsb3QudnkgPSAtNjg7XG4gICAgc2xvdC5saWZlID0gMDtcbiAgICBzbG90Lm1heExpZmUgPSAwLjY4O1xuICAgIHNsb3QudGV4dC5zZXRUZXh0KGxhYmVsKTtcbiAgICBzbG90LnRleHQuc2V0Rm9udFNpemUoYCR7c2l6ZX1weGApO1xuICAgIHNsb3QudGV4dC5zZXRDb2xvcihjb2xvcik7XG4gICAgc2xvdC50ZXh0LnNldFBvc2l0aW9uKHgsIHkpO1xuICAgIHNsb3QudGV4dC5zZXRBbHBoYSgxKTtcbiAgICBzbG90LnRleHQuc2V0VmlzaWJsZSh0cnVlKTtcbiAgfVxuXG4gIHByaXZhdGUgdHJpZ2dlckltcGFjdFJpbmcoXG4gICAgeDogbnVtYmVyLFxuICAgIHk6IG51bWJlcixcbiAgICB0aW50OiBudW1iZXIsXG4gICAgbWF4U2NhbGU6IG51bWJlcixcbiAgICBkb3VibGVSaW5nID0gZmFsc2VcbiAgKTogdm9pZCB7XG4gICAgdGhpcy5pbXBhY3RSaW5nTWF4VGltZXIgPSAwLjI4O1xuICAgIHRoaXMuaW1wYWN0UmluZ1RpbWVyID0gdGhpcy5pbXBhY3RSaW5nTWF4VGltZXI7XG4gICAgdGhpcy5pbXBhY3RSaW5nTWF4U2NhbGUgPSBtYXhTY2FsZTtcbiAgICB0aGlzLmltcGFjdFJpbmdTcHJpdGUuc2V0UG9zaXRpb24oeCwgeSk7XG4gICAgdGhpcy5pbXBhY3RSaW5nU3ByaXRlLnNldFRpbnQodGludCk7XG4gICAgdGhpcy5pbXBhY3RSaW5nU3ByaXRlLnNldFNjYWxlKDAuMzUpO1xuICAgIHRoaXMuaW1wYWN0UmluZ1Nwcml0ZS5zZXRBbHBoYSgwLjk1KTtcbiAgICB0aGlzLmltcGFjdFJpbmdTcHJpdGUuc2V0VmlzaWJsZSh0cnVlKTtcblxuICAgIGlmIChkb3VibGVSaW5nKSB7XG4gICAgICB0aGlzLmltcGFjdFJpbmcyTWF4VGltZXIgPSAwLjM4O1xuICAgICAgdGhpcy5pbXBhY3RSaW5nMlRpbWVyID0gdGhpcy5pbXBhY3RSaW5nMk1heFRpbWVyO1xuICAgICAgdGhpcy5pbXBhY3RSaW5nMk1heFNjYWxlID0gbWF4U2NhbGUgKiAxLjMyO1xuICAgICAgdGhpcy5pbXBhY3RSaW5nMlNwcml0ZS5zZXRQb3NpdGlvbih4LCB5KTtcbiAgICAgIHRoaXMuaW1wYWN0UmluZzJTcHJpdGUuc2V0VGludCgweGZmZjVkNik7XG4gICAgICB0aGlzLmltcGFjdFJpbmcyU3ByaXRlLnNldFNjYWxlKDAuMik7XG4gICAgICB0aGlzLmltcGFjdFJpbmcyU3ByaXRlLnNldEFscGhhKDAuODIpO1xuICAgICAgdGhpcy5pbXBhY3RSaW5nMlNwcml0ZS5zZXRWaXNpYmxlKHRydWUpO1xuXG4gICAgICB0aGlzLmltcGFjdEZsYXNoVGltZXIgPSAwLjE0O1xuICAgICAgdGhpcy5pbXBhY3RGbGFzaFNwcml0ZS5zZXRQb3NpdGlvbih4LCB5KTtcbiAgICAgIHRoaXMuaW1wYWN0Rmxhc2hTcHJpdGUuc2V0VGludCh0aW50KTtcbiAgICAgIHRoaXMuaW1wYWN0Rmxhc2hTcHJpdGUuc2V0U2NhbGUoMS4xKTtcbiAgICAgIHRoaXMuaW1wYWN0Rmxhc2hTcHJpdGUuc2V0QWxwaGEoMC44NSk7XG4gICAgICB0aGlzLmltcGFjdEZsYXNoU3ByaXRlLnNldFZpc2libGUodHJ1ZSk7XG4gICAgfVxuICB9XG5cbiAgcHJpdmF0ZSB1cGRhdGVJbXBhY3RSaW5nKGR0OiBudW1iZXIpOiB2b2lkIHtcbiAgICBpZiAodGhpcy5pbXBhY3RSaW5nVGltZXIgPiAwKSB7XG4gICAgICB0aGlzLmltcGFjdFJpbmdUaW1lciA9IE1hdGgubWF4KDAsIHRoaXMuaW1wYWN0UmluZ1RpbWVyIC0gZHQpO1xuICAgICAgY29uc3QgdCA9IDEgLSB0aGlzLmltcGFjdFJpbmdUaW1lciAvIE1hdGgubWF4KHRoaXMuaW1wYWN0UmluZ01heFRpbWVyLCAwLjAxKTtcbiAgICAgIGNvbnN0IGVhc2UgPSAxIC0gKDEgLSB0KSAqICgxIC0gdCk7XG4gICAgICB0aGlzLmltcGFjdFJpbmdTcHJpdGUuc2V0U2NhbGUoUGhhc2VyLk1hdGguTGluZWFyKDAuMzUsIHRoaXMuaW1wYWN0UmluZ01heFNjYWxlLCBlYXNlKSk7XG4gICAgICB0aGlzLmltcGFjdFJpbmdTcHJpdGUuc2V0QWxwaGEoMSAtIHQpO1xuICAgICAgaWYgKHRoaXMuaW1wYWN0UmluZ1RpbWVyIDw9IDApIHtcbiAgICAgICAgdGhpcy5pbXBhY3RSaW5nU3ByaXRlLnNldFZpc2libGUoZmFsc2UpO1xuICAgICAgfVxuICAgIH1cbiAgICBpZiAodGhpcy5pbXBhY3RSaW5nMlRpbWVyID4gMCkge1xuICAgICAgdGhpcy5pbXBhY3RSaW5nMlRpbWVyID0gTWF0aC5tYXgoMCwgdGhpcy5pbXBhY3RSaW5nMlRpbWVyIC0gZHQpO1xuICAgICAgY29uc3QgdCA9IDEgLSB0aGlzLmltcGFjdFJpbmcyVGltZXIgLyBNYXRoLm1heCh0aGlzLmltcGFjdFJpbmcyTWF4VGltZXIsIDAuMDEpO1xuICAgICAgY29uc3QgZWFzZSA9IDEgLSAoMSAtIHQpICogKDEgLSB0KTtcbiAgICAgIHRoaXMuaW1wYWN0UmluZzJTcHJpdGUuc2V0U2NhbGUoUGhhc2VyLk1hdGguTGluZWFyKDAuMiwgdGhpcy5pbXBhY3RSaW5nMk1heFNjYWxlLCBlYXNlKSk7XG4gICAgICB0aGlzLmltcGFjdFJpbmcyU3ByaXRlLnNldEFscGhhKCgxIC0gdCkgKiAwLjgpO1xuICAgICAgaWYgKHRoaXMuaW1wYWN0UmluZzJUaW1lciA8PSAwKSB7XG4gICAgICAgIHRoaXMuaW1wYWN0UmluZzJTcHJpdGUuc2V0VmlzaWJsZShmYWxzZSk7XG4gICAgICB9XG4gICAgfVxuICAgIGlmICh0aGlzLmltcGFjdEZsYXNoVGltZXIgPiAwKSB7XG4gICAgICB0aGlzLmltcGFjdEZsYXNoVGltZXIgPSBNYXRoLm1heCgwLCB0aGlzLmltcGFjdEZsYXNoVGltZXIgLSBkdCk7XG4gICAgICBjb25zdCByYXRpbyA9IHRoaXMuaW1wYWN0Rmxhc2hUaW1lciAvIDAuMTQ7XG4gICAgICB0aGlzLmltcGFjdEZsYXNoU3ByaXRlLnNldFNjYWxlKDAuNzUgKyAoMSAtIHJhdGlvKSAqIDAuNzUpO1xuICAgICAgdGhpcy5pbXBhY3RGbGFzaFNwcml0ZS5zZXRBbHBoYShyYXRpbyAqIDAuODUpO1xuICAgICAgaWYgKHRoaXMuaW1wYWN0Rmxhc2hUaW1lciA8PSAwKSB7XG4gICAgICAgIHRoaXMuaW1wYWN0Rmxhc2hTcHJpdGUuc2V0VmlzaWJsZShmYWxzZSk7XG4gICAgICB9XG4gICAgfVxuICB9XG5cbiAgcHJpdmF0ZSB0cmlnZ2VySW5rU3BsYXNoKHg6IG51bWJlciwgeTogbnVtYmVyKTogdm9pZCB7XG4gICAgdGhpcy5pbmtTcGxhc2hUaW1lciA9IDAuNDI7XG4gICAgdGhpcy5pbmtTcGxhc2hTcHJpdGUuc2V0UG9zaXRpb24oeCwgeSk7XG4gICAgdGhpcy5pbmtTcGxhc2hTcHJpdGUuc2V0Um90YXRpb24oUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKDAsIE1hdGguUEkgKiAyKSk7XG4gICAgdGhpcy5pbmtTcGxhc2hTcHJpdGUuc2V0U2NhbGUoMC41KTtcbiAgICB0aGlzLmlua1NwbGFzaFNwcml0ZS5zZXRBbHBoYSgwLjkyKTtcbiAgICB0aGlzLmlua1NwbGFzaFNwcml0ZS5zZXRWaXNpYmxlKHRydWUpO1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgODsgaSsrKSB7XG4gICAgICBjb25zdCBiID0gdGhpcy5hY3F1aXJlQnVyc3QoKTtcbiAgICAgIGlmICghYikgYnJlYWs7XG4gICAgICBjb25zdCBhbmcgPSBQaGFzZXIuTWF0aC5GbG9hdEJldHdlZW4oLU1hdGguUEkgKiAwLjkyLCAtTWF0aC5QSSAqIDAuMDgpO1xuICAgICAgY29uc3Qgc3BkID0gUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKDkwLCAyNDApO1xuICAgICAgYi5hY3RpdmUgPSB0cnVlO1xuICAgICAgYi52eCA9IE1hdGguY29zKGFuZykgKiBzcGQ7XG4gICAgICBiLnZ5ID0gTWF0aC5zaW4oYW5nKSAqIHNwZDtcbiAgICAgIGIuZ3Jhdml0eSA9IDQyMDtcbiAgICAgIGIubGlmZSA9IDA7XG4gICAgICBiLm1heExpZmUgPSAwLjQyO1xuICAgICAgYi5zdGFydFNjYWxlID0gUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKDAuNTUsIDAuOTUpO1xuICAgICAgYi5yb3RTcGVlZCA9IDA7XG4gICAgICBiLnNwcml0ZS5zZXRUZXh0dXJlKCdpbmtfZHJvcF90ZXgnKTtcbiAgICAgIGIuc3ByaXRlLmNsZWFyVGludCgpO1xuICAgICAgYi5zcHJpdGUuc2V0UG9zaXRpb24oeCwgeSk7XG4gICAgICBiLnNwcml0ZS5zZXRTY2FsZShiLnN0YXJ0U2NhbGUpO1xuICAgICAgYi5zcHJpdGUuc2V0QWxwaGEoMC45Mik7XG4gICAgICBiLnNwcml0ZS5zZXRWaXNpYmxlKHRydWUpO1xuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgdXBkYXRlSW5rU3BsYXNoKGR0OiBudW1iZXIpOiB2b2lkIHtcbiAgICBpZiAodGhpcy5pbmtTcGxhc2hUaW1lciA8PSAwKSByZXR1cm47XG4gICAgdGhpcy5pbmtTcGxhc2hUaW1lciA9IE1hdGgubWF4KDAsIHRoaXMuaW5rU3BsYXNoVGltZXIgLSBkdCk7XG4gICAgY29uc3QgdCA9IDEgLSB0aGlzLmlua1NwbGFzaFRpbWVyIC8gMC40MjtcbiAgICB0aGlzLmlua1NwbGFzaFNwcml0ZS5zZXRTY2FsZShQaGFzZXIuTWF0aC5MaW5lYXIoMC41LCAxLjM1LCAxIC0gKDEgLSB0KSAqICgxIC0gdCkpKTtcbiAgICB0aGlzLmlua1NwbGFzaFNwcml0ZS5zZXRBbHBoYSgoMSAtIHQpICogMC44NSk7XG4gICAgaWYgKHRoaXMuaW5rU3BsYXNoVGltZXIgPD0gMCkge1xuICAgICAgdGhpcy5pbmtTcGxhc2hTcHJpdGUuc2V0VmlzaWJsZShmYWxzZSk7XG4gICAgfVxuICB9XG5cbiAgcHJpdmF0ZSBhY3F1aXJlV2luZFN0cmVhaygpOiBXaW5kU3RyZWFrIHwgbnVsbCB7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCB0aGlzLndpbmRQb29sLmxlbmd0aDsgaSsrKSB7XG4gICAgICBpZiAoIXRoaXMud2luZFBvb2xbaV0uYWN0aXZlKSByZXR1cm4gdGhpcy53aW5kUG9vbFtpXTtcbiAgICB9XG4gICAgcmV0dXJuIG51bGw7XG4gIH1cblxuICBwcml2YXRlIHNwYXduV2luZFN0cmVha3MoXG4gICAgeDogbnVtYmVyLFxuICAgIHk6IG51bWJlcixcbiAgICB2eDogbnVtYmVyLFxuICAgIHZ5OiBudW1iZXIsXG4gICAgdGludDogbnVtYmVyLFxuICAgIGNvdW50OiBudW1iZXJcbiAgKTogdm9pZCB7XG4gICAgY29uc3QgYmFzZUFuZ2xlID0gTWF0aC5hdGFuMih2eSwgdngpO1xuICAgIGNvbnN0IGNvcyA9IE1hdGguY29zKGJhc2VBbmdsZSk7XG4gICAgY29uc3Qgc2luID0gTWF0aC5zaW4oYmFzZUFuZ2xlKTtcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IGNvdW50OyBpKyspIHtcbiAgICAgIGNvbnN0IHcgPSB0aGlzLmFjcXVpcmVXaW5kU3RyZWFrKCk7XG4gICAgICBpZiAoIXcpIGJyZWFrO1xuICAgICAgY29uc3Qgc3ByZWFkID0gKE1hdGgucmFuZG9tKCkgLSAwLjUpICogMC4yMjtcbiAgICAgIGNvbnN0IGFuZyA9IGJhc2VBbmdsZSArIHNwcmVhZDtcbiAgICAgIGNvbnN0IHBlcnAgPSAoTWF0aC5yYW5kb20oKSAtIDAuNSkgKiAoY291bnQgPiAxID8gNjYgOiAzNik7XG4gICAgICBjb25zdCBiYWNrID0gUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKDgsIGNvdW50ID4gMSA/IDUyIDogMjgpO1xuICAgICAgY29uc3Qgc3BkID0gUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKDI2MCwgNjIwKTtcblxuICAgICAgdy5hY3RpdmUgPSB0cnVlO1xuICAgICAgdy52eCA9IC1NYXRoLmNvcyhhbmcpICogc3BkO1xuICAgICAgdy52eSA9IC1NYXRoLnNpbihhbmcpICogc3BkO1xuICAgICAgdy5saWZlID0gMDtcbiAgICAgIHcubWF4TGlmZSA9IFBoYXNlci5NYXRoLkZsb2F0QmV0d2VlbigwLjE2LCAwLjI4KTtcbiAgICAgIHcuc3RhcnRTY2FsZVggPSBQaGFzZXIuTWF0aC5GbG9hdEJldHdlZW4oMC43NSwgMS41NSk7XG4gICAgICB3LnN0YXJ0U2NhbGVZID0gUGhhc2VyLk1hdGguRmxvYXRCZXR3ZWVuKDAuNDUsIDAuOTUpO1xuXG4gICAgICB3LnNwcml0ZS5zZXRQb3NpdGlvbih4IC0gY29zICogYmFjayAtIHNpbiAqIHBlcnAsIHkgLSBzaW4gKiBiYWNrICsgY29zICogcGVycCk7XG4gICAgICB3LnNwcml0ZS5zZXRSb3RhdGlvbihhbmcpO1xuICAgICAgdy5zcHJpdGUuc2V0VGludCh0aW50KTtcbiAgICAgIHcuc3ByaXRlLnNldFNjYWxlKHcuc3RhcnRTY2FsZVgsIHcuc3RhcnRTY2FsZVkpO1xuICAgICAgdy5zcHJpdGUuc2V0QWxwaGEoMC44OCk7XG4gICAgICB3LnNwcml0ZS5zZXRWaXNpYmxlKHRydWUpO1xuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgdXBkYXRlV2luZFN0cmVha3MoZHQ6IG51bWJlcik6IHZvaWQge1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgdGhpcy53aW5kUG9vbC5sZW5ndGg7IGkrKykge1xuICAgICAgY29uc3QgdyA9IHRoaXMud2luZFBvb2xbaV07XG4gICAgICBpZiAoIXcuYWN0aXZlKSBjb250aW51ZTtcbiAgICAgIHcubGlmZSArPSBkdDtcbiAgICAgIHcuc3ByaXRlLnggKz0gdy52eCAqIGR0O1xuICAgICAgdy5zcHJpdGUueSArPSB3LnZ5ICogZHQ7XG4gICAgICBjb25zdCB0ID0gdy5saWZlIC8gdy5tYXhMaWZlO1xuICAgICAgdy5zcHJpdGUuc2V0U2NhbGUody5zdGFydFNjYWxlWCAqICgxICsgdCAqIDAuNDUpLCB3LnN0YXJ0U2NhbGVZICogKDEgLSB0ICogMC43NSkpO1xuICAgICAgdy5zcHJpdGUuc2V0QWxwaGEoKDEgLSB0KSAqIDAuODgpO1xuICAgICAgaWYgKHcubGlmZSA+PSB3Lm1heExpZmUpIHtcbiAgICAgICAgdy5hY3RpdmUgPSBmYWxzZTtcbiAgICAgICAgdy5zcHJpdGUuc2V0VmlzaWJsZShmYWxzZSk7XG4gICAgICB9XG4gICAgfVxuICB9XG5cbiAgcHJpdmF0ZSB1cGRhdGVQZXRhbHMoZHQ6IG51bWJlcik6IHZvaWQge1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgdGhpcy5wZXRhbHMubGVuZ3RoOyBpKyspIHtcbiAgICAgIGNvbnN0IHAgPSB0aGlzLnBldGFsc1tpXTtcbiAgICAgIHAuc3dheVBoYXNlICs9IGR0ICogMi4xO1xuICAgICAgcC5zcHJpdGUueCArPSAocC52eCArIE1hdGguc2luKHAuc3dheVBoYXNlKSAqIDE4KSAqIGR0O1xuICAgICAgcC5zcHJpdGUueSArPSBwLnZ5ICogZHQ7XG4gICAgICBwLnNwcml0ZS5yb3RhdGlvbiArPSBwLnJvdFNwZWVkICogZHQ7XG4gICAgICBpZiAocC5zcHJpdGUueSA+IFdPUkxEX0ggKyAyMCkge1xuICAgICAgICBwLnNwcml0ZS55ID0gLTIwO1xuICAgICAgICBwLnNwcml0ZS54ID0gUGhhc2VyLk1hdGguQmV0d2VlbigwLCBXT1JMRF9XICsgMTIwKTtcbiAgICAgIH1cbiAgICAgIGlmIChwLnNwcml0ZS54IDwgLTMwKSB7XG4gICAgICAgIHAuc3ByaXRlLnggPSBXT1JMRF9XICsgMjU7XG4gICAgICB9XG4gICAgfVxuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgdGhpcy5mZ1BldGFscy5sZW5ndGg7IGkrKykge1xuICAgICAgY29uc3QgcCA9IHRoaXMuZmdQZXRhbHNbaV07XG4gICAgICBwLnN3YXlQaGFzZSArPSBkdCAqIDIuNjtcbiAgICAgIHAuc3ByaXRlLnggKz0gKHAudnggKyBNYXRoLnNpbihwLnN3YXlQaGFzZSkgKiAyOCkgKiBkdDtcbiAgICAgIHAuc3ByaXRlLnkgKz0gcC52eSAqIGR0O1xuICAgICAgcC5zcHJpdGUucm90YXRpb24gKz0gcC5yb3RTcGVlZCAqIGR0O1xuICAgICAgaWYgKHAuc3ByaXRlLnkgPiBXT1JMRF9IICsgNDApIHtcbiAgICAgICAgcC5zcHJpdGUueSA9IC0zMDtcbiAgICAgICAgcC5zcHJpdGUueCA9IFBoYXNlci5NYXRoLkJldHdlZW4oLTIwMCwgV09STERfVyArIDI0MCk7XG4gICAgICB9XG4gICAgICBpZiAocC5zcHJpdGUueCA8IC0yNjApIHtcbiAgICAgICAgcC5zcHJpdGUueCA9IFdPUkxEX1cgKyAyNDA7XG4gICAgICB9XG4gICAgfVxuICB9XG5cbiAgcHJpdmF0ZSB1cGRhdGVDYWxsb3V0cyhkdDogbnVtYmVyKTogdm9pZCB7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCB0aGlzLmNhbGxvdXRQb29sLmxlbmd0aDsgaSsrKSB7XG4gICAgICBjb25zdCBjID0gdGhpcy5jYWxsb3V0UG9vbFtpXTtcbiAgICAgIGlmICghYy5hY3RpdmUpIGNvbnRpbnVlO1xuICAgICAgYy5saWZlICs9IGR0O1xuICAgICAgYy50ZXh0LnkgKz0gYy52eSAqIGR0O1xuICAgICAgY29uc3QgdCA9IGMubGlmZSAvIGMubWF4TGlmZTtcbiAgICAgIGMudGV4dC5zZXRBbHBoYSgxIC0gdCAqIHQpO1xuICAgICAgaWYgKGMubGlmZSA+PSBjLm1heExpZmUpIHtcbiAgICAgICAgYy5hY3RpdmUgPSBmYWxzZTtcbiAgICAgICAgYy50ZXh0LnNldFZpc2libGUoZmFsc2UpO1xuICAgICAgfVxuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgdXBkYXRlQnVyc3RzKGR0OiBudW1iZXIpOiB2b2lkIHtcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IHRoaXMuYnVyc3RQb29sLmxlbmd0aDsgaSsrKSB7XG4gICAgICBjb25zdCBiID0gdGhpcy5idXJzdFBvb2xbaV07XG4gICAgICBpZiAoIWIuYWN0aXZlKSBjb250aW51ZTtcbiAgICAgIGIubGlmZSArPSBkdDtcbiAgICAgIGIudnkgKz0gYi5ncmF2aXR5ICogZHQ7XG4gICAgICBiLnNwcml0ZS54ICs9IGIudnggKiBkdDtcbiAgICAgIGIuc3ByaXRlLnkgKz0gYi52eSAqIGR0O1xuICAgICAgaWYgKGIucm90U3BlZWQgIT09IDApIHtcbiAgICAgICAgYi5zcHJpdGUucm90YXRpb24gKz0gYi5yb3RTcGVlZCAqIGR0O1xuICAgICAgfVxuICAgICAgY29uc3QgdCA9IGIubGlmZSAvIGIubWF4TGlmZTtcbiAgICAgIGIuc3ByaXRlLnNldFNjYWxlKGIuc3RhcnRTY2FsZSAqICgxIC0gdCAqIDAuOCkpO1xuICAgICAgYi5zcHJpdGUuc2V0QWxwaGEoMSAtIHQpO1xuICAgICAgaWYgKGIubGlmZSA+PSBiLm1heExpZmUpIHtcbiAgICAgICAgYi5hY3RpdmUgPSBmYWxzZTtcbiAgICAgICAgYi5zcHJpdGUuc2V0VmlzaWJsZShmYWxzZSk7XG4gICAgICB9XG4gICAgfVxuICB9XG5cbiAgcHJpdmF0ZSBnZXRTdGF0ZVNuYXBzaG90KCk6IEdhbWVTdGF0ZVNuYXBzaG90IHtcbiAgICByZXR1cm4ge1xuICAgICAgc2NyZWVuOiB0aGlzLnNjcmVlbixcbiAgICAgIGRpZmZpY3VsdHk6IHRoaXMuZGlmZmljdWx0eSxcbiAgICAgIHNjb3JlOiB0aGlzLnBsYXllclNjb3JlLFxuICAgICAgY3B1U2NvcmU6IHRoaXMuY3B1U2NvcmUsXG4gICAgICByb3VuZDogdGhpcy5yb3VuZCxcbiAgICAgIG1heFJvdW5kczogTUFYX1JPVU5EUyxcbiAgICAgIHJhbGx5OiB0aGlzLnJhbGx5LFxuICAgICAgbGl2ZXM6IE1hdGgubWF4KDAsIE1BWF9ST1VORFMgLSB0aGlzLmNwdVNjb3JlKSxcbiAgICAgIGNhbWVyYVg6IE1hdGgucm91bmQodGhpcy5jYW1YKSxcbiAgICAgIGlucHV0TW9kZTogdGhpcy5pbnB1dE1nciA/IHRoaXMuaW5wdXRNZ3IuZ2V0TW9kZSgpIDogJ21vdXNlJyxcbiAgICAgIGZvcnR1bmVSYW5rOiBnZXRGb3J0dW5lRm9yV2lucyh0aGlzLnBsYXllclNjb3JlKS5yYW5rLFxuICAgICAgcGxheWVyU2NyaWJibGVzOiBbLi4udGhpcy5wbGF5ZXJTY3JpYmJsZXNdLFxuICAgICAgY3B1U2NyaWJibGVzOiBbLi4udGhpcy5jcHVTY3JpYmJsZXNdLFxuICAgICAgcGxheWVyOiB7XG4gICAgICAgIHg6IE1hdGgucm91bmQodGhpcy5wbGF5ZXJYKSxcbiAgICAgICAgeTogR1JPVU5EX1ksXG4gICAgICAgIHN3aW5naW5nOiB0aGlzLnBsYXllclN3aW5nVGltZXIgPiAwLFxuICAgICAgICBzd2luZ1R5cGU6IHRoaXMucGxheWVyU3dpbmdUeXBlLFxuICAgICAgICBjaGFyZ2luZzogdGhpcy5pc0NoYXJnaW5nLFxuICAgICAgICBjaGFyZ2VSYXRpbzogdGhpcy5pc0NoYXJnaW5nXG4gICAgICAgICAgPyBOdW1iZXIoUGhhc2VyLk1hdGguQ2xhbXAodGhpcy5jaGFyZ2VUaW1lIC8gTUFYX0NIQVJHRV9USU1FLCAwLCAxKS50b0ZpeGVkKDIpKVxuICAgICAgICAgIDogMCxcbiAgICAgIH0sXG4gICAgICBjcHU6IHtcbiAgICAgICAgeDogTWF0aC5yb3VuZCh0aGlzLmNwdVgpLFxuICAgICAgICB5OiBHUk9VTkRfWSxcbiAgICAgICAgc3dpbmdpbmc6IHRoaXMuY3B1U3dpbmdUaW1lciA+IDAsXG4gICAgICB9LFxuICAgICAgaGFuZToge1xuICAgICAgICB4OiBNYXRoLnJvdW5kKHRoaXMuaGFuZVgpLFxuICAgICAgICB5OiBNYXRoLnJvdW5kKHRoaXMuaGFuZVkpLFxuICAgICAgICB2eDogTWF0aC5yb3VuZCh0aGlzLmhhbmVWeCksXG4gICAgICAgIHZ5OiBNYXRoLnJvdW5kKHRoaXMuaGFuZVZ5KSxcbiAgICAgICAgYWN0aXZlOiB0aGlzLmhhbmVBY3RpdmUsXG4gICAgICB9LFxuICAgIH07XG4gIH1cblxuICBwcml2YXRlIHJlZ2lzdGVyV2luZG93SGFuZGxlKCk6IHZvaWQge1xuICAgIGNvbnN0IHNlbGYgPSB0aGlzO1xuICAgIHdpbmRvdy5nYW1lID0ge1xuICAgICAgZ2V0IHN0YXRlKCk6IEdhbWVTdGF0ZVNuYXBzaG90IHtcbiAgICAgICAgcmV0dXJuIHNlbGYuZ2V0U3RhdGVTbmFwc2hvdCgpO1xuICAgICAgfSxcbiAgICAgIHNpbShzZWNvbmRzOiBudW1iZXIpOiB2b2lkIHtcbiAgICAgICAgY29uc3Qgc3RlcHMgPSBNYXRoLm1heCgxLCBNYXRoLnJvdW5kKHNlY29uZHMgKiA2MCkpO1xuICAgICAgICBjb25zdCBkdCA9IHNlY29uZHMgLyBzdGVwcztcbiAgICAgICAgZm9yIChsZXQgaSA9IDA7IGkgPCBzdGVwczsgaSsrKSB7XG4gICAgICAgICAgc2VsZi5zdGVwU2ltdWxhdGlvbihkdCk7XG4gICAgICAgIH1cbiAgICAgIH0sXG4gICAgICBwYXVzZSgpOiB2b2lkIHtcbiAgICAgICAgc2VsZi5wYXVzZWQgPSB0cnVlO1xuICAgICAgfSxcbiAgICAgIHJlc3VtZSgpOiB2b2lkIHtcbiAgICAgICAgc2VsZi5wYXVzZWQgPSBmYWxzZTtcbiAgICAgIH0sXG4gICAgICBzdGFydE1hdGNoKCk6IHZvaWQge1xuICAgICAgICBzZWxmLnN0YXJ0TWF0Y2goKTtcbiAgICAgIH0sXG4gICAgICBzZXREaWZmaWN1bHR5KGRpZmY6IERpZmZpY3VsdHkpOiB2b2lkIHtcbiAgICAgICAgc2VsZi5zZXREaWZmaWN1bHR5KGRpZmYpO1xuICAgICAgfSxcbiAgICAgIGZvcmNlUm91bmRFbmQobG9zZXI6IFNpZGUpOiB2b2lkIHtcbiAgICAgICAgc2VsZi5maW5pc2hSb3VuZChsb3Nlcik7XG4gICAgICB9LFxuICAgICAgZm9yY2VNYXRjaEVuZChwbGF5ZXJXaW5zOiBudW1iZXIpOiB2b2lkIHtcbiAgICAgICAgc2VsZi5mb3JjZU1hdGNoRW5kKHBsYXllcldpbnMpO1xuICAgICAgfSxcbiAgICB9O1xuICB9XG59XG4iLCAiaW1wb3J0IFBoYXNlciBmcm9tICdwaGFzZXInO1xuaW1wb3J0IHsgRm9ydHVuZVJhbmsgfSBmcm9tICcuL3R5cGVzJztcblxuZXhwb3J0IGludGVyZmFjZSBGb3J0dW5lSW5mbyB7XG4gIHdpbnM6IG51bWJlcjtcbiAgcmFuazogRm9ydHVuZVJhbms7XG4gIHN1YnRpdGxlOiBzdHJpbmc7XG4gIHNlYWxDaGFyOiBzdHJpbmc7XG4gIGdyYWRUb3A6IHN0cmluZztcbiAgZ3JhZE1pZDogc3RyaW5nO1xuICBncmFkQm90OiBzdHJpbmc7XG4gIHN0cm9rZUNvbG9yOiBzdHJpbmc7XG4gIG91dGxpbmVHbG93OiBzdHJpbmc7XG4gIGJhbm5lclRpbnQ6IHN0cmluZztcbiAgYWNjZW50Q29sb3I6IG51bWJlcjtcbiAgaXNMdWNreTogYm9vbGVhbjtcbn1cblxuY29uc3QgRk9SVFVORV9UQUJMRTogcmVhZG9ubHkgRm9ydHVuZUluZm9bXSA9IFtcbiAge1xuICAgIHdpbnM6IDAsXG4gICAgcmFuazogJ1x1NTkyN1x1NTFGNicsXG4gICAgc3VidGl0bGU6ICdcdTU4QThcdTMwN0VcdTMwN0ZcdTMwOENcdUZGMDFcdTMwNTNcdTMwNTNcdTMwNEJcdTMwODlcdTkwNEJcdTZDMTdcdTU5MjdcdTkwMDZcdThFRTJcdUZGMDEnLFxuICAgIHNlYWxDaGFyOiAnXHU1OEE4JyxcbiAgICBncmFkVG9wOiAnIzJjMjIyYScsXG4gICAgZ3JhZE1pZDogJyM2ZTE2MjYnLFxuICAgIGdyYWRCb3Q6ICcjYzkyYTNlJyxcbiAgICBzdHJva2VDb2xvcjogJyMxMjBiMGUnLFxuICAgIG91dGxpbmVHbG93OiAnI2ZmNmI3YScsXG4gICAgYmFubmVyVGludDogJyMyYjE4MjInLFxuICAgIGFjY2VudENvbG9yOiAweGQ5Mzg0OCxcbiAgICBpc0x1Y2t5OiBmYWxzZSxcbiAgfSxcbiAge1xuICAgIHdpbnM6IDEsXG4gICAgcmFuazogJ1x1NjcyQlx1NTQwOScsXG4gICAgc3VidGl0bGU6ICdcdTU4QThcdTMwODJcdTMwN0VcdTMwNUZcdTRFMDBcdTgyMDhcdUZGMDFcdTRGMzhcdTMwNzNcdTMwNTdcdTMwOERcdTUzNDFcdTUyMDZcdUZGMDEnLFxuICAgIHNlYWxDaGFyOiAnXHU5MDRCJyxcbiAgICBncmFkVG9wOiAnIzZjMzRhOCcsXG4gICAgZ3JhZE1pZDogJyNiMDU2ZDEnLFxuICAgIGdyYWRCb3Q6ICcjZmY5NmM1JyxcbiAgICBzdHJva2VDb2xvcjogJyMyZDEwNDcnLFxuICAgIG91dGxpbmVHbG93OiAnI2ZmZTBmMCcsXG4gICAgYmFubmVyVGludDogJyNmN2VjZmYnLFxuICAgIGFjY2VudENvbG9yOiAweGMyNmNlNixcbiAgICBpc0x1Y2t5OiBmYWxzZSxcbiAgfSxcbiAge1xuICAgIHdpbnM6IDIsXG4gICAgcmFuazogJ1x1NTQwOScsXG4gICAgc3VidGl0bGU6ICdcdTMwNDJcdTMwNjhcdTRFMDBcdTZCNjlcdUZGMDFcdTZCMjFcdTMwNkVcdTRFMDBcdTYyNTNcdTMwNjdcdTkwNEJcdTZDMTdcdTRFMEFcdTY2MDdcdUZGMDEnLFxuICAgIHNlYWxDaGFyOiAnXHU5MDRCJyxcbiAgICBncmFkVG9wOiAnIzFmNDlhNicsXG4gICAgZ3JhZE1pZDogJyM0ODg4ZTgnLFxuICAgIGdyYWRCb3Q6ICcjZmZkMjY2JyxcbiAgICBzdHJva2VDb2xvcjogJyMxMDI0NTQnLFxuICAgIG91dGxpbmVHbG93OiAnI2U4ZjRmZicsXG4gICAgYmFubmVyVGludDogJyNlZWY1ZmYnLFxuICAgIGFjY2VudENvbG9yOiAweDVjOWVmZixcbiAgICBpc0x1Y2t5OiBmYWxzZSxcbiAgfSxcbiAge1xuICAgIHdpbnM6IDMsXG4gICAgcmFuazogJ1x1NUMwRlx1NTQwOScsXG4gICAgc3VidGl0bGU6ICdcdTYzQTVcdTYyMjZcdTMwOTJcdTUyMzZcdTMwNTlcdUZGMDFcdTU4MDVcdTVCOUZcdTMwNkFcdTk1OEJcdTkwNEJcdTMwNkVcdTUxNDZcdTMwNTdcdUZGMDEnLFxuICAgIHNlYWxDaGFyOiAnXHU3OThGJyxcbiAgICBncmFkVG9wOiAnIzEyN2E1MicsXG4gICAgZ3JhZE1pZDogJyMzYmJmN2YnLFxuICAgIGdyYWRCb3Q6ICcjZmZlMjc4JyxcbiAgICBzdHJva2VDb2xvcjogJyMwYzNiMjgnLFxuICAgIG91dGxpbmVHbG93OiAnI2U2ZmZmMCcsXG4gICAgYmFubmVyVGludDogJyNlZGZmZjUnLFxuICAgIGFjY2VudENvbG9yOiAweDRhZDY4YyxcbiAgICBpc0x1Y2t5OiB0cnVlLFxuICB9LFxuICB7XG4gICAgd2luczogNCxcbiAgICByYW5rOiAnXHU0RTJEXHU1NDA5JyxcbiAgICBzdWJ0aXRsZTogJ1x1ODk4Qlx1NEU4Qlx1MzA2QVx1ODE1NVx1NTI0RFx1RkYwMVx1Nzk4Rlx1MzA0Q1x1ODIxRVx1MzA0NFx1OEZCQ1x1MzA4MFx1NEUwMFx1NUU3NFx1RkYwMScsXG4gICAgc2VhbENoYXI6ICdcdTc5OEYnLFxuICAgIGdyYWRUb3A6ICcjZDQxZTQ1JyxcbiAgICBncmFkTWlkOiAnI2ZmNjY4NScsXG4gICAgZ3JhZEJvdDogJyNmZmUwNzAnLFxuICAgIHN0cm9rZUNvbG9yOiAnIzVjMGMxZicsXG4gICAgb3V0bGluZUdsb3c6ICcjZmZmNGQ2JyxcbiAgICBiYW5uZXJUaW50OiAnI2ZmZjBmMicsXG4gICAgYWNjZW50Q29sb3I6IDB4ZmY2YjhiLFxuICAgIGlzTHVja3k6IHRydWUsXG4gIH0sXG4gIHtcbiAgICB3aW5zOiA1LFxuICAgIHJhbms6ICdcdTU5MjdcdTU0MDknLFxuICAgIHN1YnRpdGxlOiAnXHU0RTk0XHU2MjI2XHU1MTY4XHU1MkREXHVGRjAxXHU0RUNBXHU1RTc0XHU0RTAwXHU3NTZBXHUzMDZFXHU2NzAwXHU1RjM3XHU5MDRCXHVGRjAxJyxcbiAgICBzZWFsQ2hhcjogJ1x1Nzk4RicsXG4gICAgZ3JhZFRvcDogJyNmZjI0MTQnLFxuICAgIGdyYWRNaWQ6ICcjZmY5NjE0JyxcbiAgICBncmFkQm90OiAnI2ZmZjA3OCcsXG4gICAgc3Ryb2tlQ29sb3I6ICcjNjYwZTA2JyxcbiAgICBvdXRsaW5lR2xvdzogJyNmZmY5ZDEnLFxuICAgIGJhbm5lclRpbnQ6ICcjZmZmN2UwJyxcbiAgICBhY2NlbnRDb2xvcjogMHhmZmQyNGQsXG4gICAgaXNMdWNreTogdHJ1ZSxcbiAgfSxcbl07XG5cbmV4cG9ydCBmdW5jdGlvbiBnZXRGb3J0dW5lRm9yV2lucyh3aW5zOiBudW1iZXIpOiBGb3J0dW5lSW5mbyB7XG4gIGNvbnN0IGlkeCA9IFBoYXNlci5NYXRoLkNsYW1wKE1hdGgucm91bmQod2lucyksIDAsIDUpO1xuICByZXR1cm4gRk9SVFVORV9UQUJMRVtpZHhdO1xufVxuXG4vKipcbiAqIEdlbmVyYXRlcyAoYW5kIGNhY2hlcykgYSByaWNoLCBjb2xvcmZ1bCBKYXBhbmVzZSBOZXcgWWVhciBjYWxsaWdyYXBoeSAoXHU3RkQyXHU1QjU3XHUzMEZCXHU3QjQ2XHU2NTg3XHU1QjU3KVxuICogcGxhcXVlIHRleHR1cmUgZm9yIHRoZSBnaXZlbiB3aW4gY291bnQgKDAuLjUpLCBjb21wbGV0ZSB3aXRoIGRyeS1icnVzaCBiYWNrZHJvcCxcbiAqIGdvbGQgbGVhZiBmbGVja3MsIGV4cHJlc3NpdmUgbXVsdGktbGF5ZXJlZCBicnVzaCBrYW5qaSwgaW5rIHNwbGF0dGVycywgYW5kIHJlZCBoYW5rbyBzZWFsLlxuICovXG5leHBvcnQgZnVuY3Rpb24gZW5zdXJlRm9ydHVuZUNhbGxpZ3JhcGh5VGV4dHVyZShzY2VuZTogUGhhc2VyLlNjZW5lLCB3aW5zOiBudW1iZXIpOiBzdHJpbmcge1xuICBjb25zdCBpbmZvID0gZ2V0Rm9ydHVuZUZvcldpbnMod2lucyk7XG4gIGNvbnN0IGtleSA9IGBmb3J0dW5lX2NhbGxpZ3JhcGh5XyR7aW5mby53aW5zfWA7XG4gIGlmIChzY2VuZS50ZXh0dXJlcy5leGlzdHMoa2V5KSkgcmV0dXJuIGtleTtcblxuICBjb25zdCBXID0gMzg0O1xuICBjb25zdCBIID0gMTkyO1xuICBjb25zdCBjYW52YXNUZXggPSBzY2VuZS50ZXh0dXJlcy5jcmVhdGVDYW52YXMoa2V5LCBXLCBIKTtcbiAgaWYgKCFjYW52YXNUZXgpIHJldHVybiBrZXk7XG4gIGNvbnN0IGN0eCA9IGNhbnZhc1RleC5nZXRDb250ZXh0KCk7XG4gIGN0eC5jbGVhclJlY3QoMCwgMCwgVywgSCk7XG5cbiAgLy8gRGV0ZXJtaW5pc3RpYyBwc2V1ZG8tcmFuZG9tIGhlbHBlciBzbyBlYWNoIGZvcnR1bmUgbG9va3MgYXJ0LWRpcmVjdGVkIGV2ZXJ5IHRpbWVcbiAgbGV0IHNlZWQgPSAoaW5mby53aW5zICsgMSkgKiA3OTE5ICsgMTMzNztcbiAgY29uc3QgcmFuZCA9ICgpID0+IHtcbiAgICBzZWVkID0gKHNlZWQgKiAxNjgwNykgJSAyMTQ3NDgzNjQ3O1xuICAgIHJldHVybiAoc2VlZCAtIDEpIC8gMjE0NzQ4MzY0NjtcbiAgfTtcblxuICAvLyAxLiBFeHByZXNzaXZlIGhvcml6b250YWwgd2FzaGktYnJ1c2ggcmliYm9uIGJhY2tkcm9wIHdpdGggZHJ5LWJydXNoIGVuZHNcbiAgY3R4LnNhdmUoKTtcbiAgY29uc3QgaXNEYWlreW8gPSBpbmZvLndpbnMgPT09IDA7XG4gIGNvbnN0IHBhZFggPSAyNDtcbiAgY29uc3QgcGFkWSA9IDE4O1xuICBjb25zdCBydyA9IFcgLSBwYWRYICogMjtcbiAgY29uc3QgcmggPSBIIC0gcGFkWSAqIDI7XG5cbiAgLy8gU29mdCBvdXRlciBnbG93IGJlaGluZCBwbGFxdWVcbiAgY29uc3QgYXVyYUdyYWQgPSBjdHguY3JlYXRlUmFkaWFsR3JhZGllbnQoVyAvIDIsIEggLyAyLCAxNiwgVyAvIDIsIEggLyAyLCBXICogMC40OCk7XG4gIGF1cmFHcmFkLmFkZENvbG9yU3RvcCgwLCBpc0RhaWt5byA/ICdyZ2JhKDIxNywgNDMsIDU4LCAwLjM1KScgOiAncmdiYSgyNTUsIDIxNSwgMTAyLCAwLjQyKScpO1xuICBhdXJhR3JhZC5hZGRDb2xvclN0b3AoMSwgJ3JnYmEoMjU1LCAyMTUsIDEwMiwgMCknKTtcbiAgY3R4LmZpbGxTdHlsZSA9IGF1cmFHcmFkO1xuICBjdHguZmlsbFJlY3QoMCwgMCwgVywgSCk7XG5cbiAgLy8gTWFpbiB3YXNoaSBzY3JvbGwgY2FyZCB3aXRoIHJvdW5kZWQgY29ybmVycyAmIGdvbGQgZG91YmxlIGJvcmRlclxuICBjb25zdCBkcmF3Um91bmRlZFJlY3QgPSAoeDogbnVtYmVyLCB5OiBudW1iZXIsIHc6IG51bWJlciwgaDogbnVtYmVyLCByOiBudW1iZXIpID0+IHtcbiAgICBjdHguYmVnaW5QYXRoKCk7XG4gICAgY3R4Lm1vdmVUbyh4ICsgciwgeSk7XG4gICAgY3R4LmxpbmVUbyh4ICsgdyAtIHIsIHkpO1xuICAgIGN0eC5xdWFkcmF0aWNDdXJ2ZVRvKHggKyB3LCB5LCB4ICsgdywgeSArIHIpO1xuICAgIGN0eC5saW5lVG8oeCArIHcsIHkgKyBoIC0gcik7XG4gICAgY3R4LnF1YWRyYXRpY0N1cnZlVG8oeCArIHcsIHkgKyBoLCB4ICsgdyAtIHIsIHkgKyBoKTtcbiAgICBjdHgubGluZVRvKHggKyByLCB5ICsgaCk7XG4gICAgY3R4LnF1YWRyYXRpY0N1cnZlVG8oeCwgeSArIGgsIHgsIHkgKyBoIC0gcik7XG4gICAgY3R4LmxpbmVUbyh4LCB5ICsgcik7XG4gICAgY3R4LnF1YWRyYXRpY0N1cnZlVG8oeCwgeSwgeCArIHIsIHkpO1xuICAgIGN0eC5jbG9zZVBhdGgoKTtcbiAgfTtcblxuICBkcmF3Um91bmRlZFJlY3QocGFkWCwgcGFkWSwgcncsIHJoLCAxOCk7XG4gIGNvbnN0IGJnR3JhZCA9IGN0eC5jcmVhdGVMaW5lYXJHcmFkaWVudChwYWRYLCBwYWRZLCBwYWRYLCBwYWRZICsgcmgpO1xuICBpZiAoaXNEYWlreW8pIHtcbiAgICBiZ0dyYWQuYWRkQ29sb3JTdG9wKDAsICcjMmExNjFjJyk7XG4gICAgYmdHcmFkLmFkZENvbG9yU3RvcCgwLjUsICcjM2IxYjI0Jyk7XG4gICAgYmdHcmFkLmFkZENvbG9yU3RvcCgxLCAnIzFlMGUxNCcpO1xuICB9IGVsc2Uge1xuICAgIGJnR3JhZC5hZGRDb2xvclN0b3AoMCwgJyNmZmZjZjInKTtcbiAgICBiZ0dyYWQuYWRkQ29sb3JTdG9wKDAuNTUsIGluZm8uYmFubmVyVGludCk7XG4gICAgYmdHcmFkLmFkZENvbG9yU3RvcCgxLCAnI2ZhZThjOCcpO1xuICB9XG4gIGN0eC5maWxsU3R5bGUgPSBiZ0dyYWQ7XG4gIGN0eC5maWxsKCk7XG5cbiAgLy8gU3VidGxlIGRlY29yYXRpdmUgaG9yaXpvbnRhbCBnb2xkL3Zlcm1pbGlvbiBicnVzaCBzd2VlcCBhY3Jvc3MgdGhlIHdhc2hpIGNhcmRcbiAgY3R4LnNhdmUoKTtcbiAgY3R4LmNsaXAoKTtcbiAgZm9yIChsZXQgaSA9IDA7IGkgPCA2OyBpKyspIHtcbiAgICBjb25zdCBzeSA9IHBhZFkgKyAyNiArIGkgKiAyNCArIChyYW5kKCkgLSAwLjUpICogMTA7XG4gICAgY3R4LnN0cm9rZVN0eWxlID0gaXNEYWlreW9cbiAgICAgID8gYHJnYmEoMjE3LCA0MywgNTgsICR7MC4wOSArIHJhbmQoKSAqIDAuMDh9KWBcbiAgICAgIDogYHJnYmEoMjM1LCAxNzgsIDYyLCAkezAuMTQgKyByYW5kKCkgKiAwLjEyfSlgO1xuICAgIGN0eC5saW5lV2lkdGggPSA0ICsgcmFuZCgpICogMTA7XG4gICAgY3R4LmxpbmVDYXAgPSAncm91bmQnO1xuICAgIGN0eC5iZWdpblBhdGgoKTtcbiAgICBjdHgubW92ZVRvKHBhZFggLSAxMCwgc3kpO1xuICAgIGN0eC5iZXppZXJDdXJ2ZVRvKFcgKiAwLjM1LCBzeSAtIDgsIFcgKiAwLjY1LCBzeSArIDgsIFcgLSBwYWRYICsgMTAsIHN5IC0gMyk7XG4gICAgY3R4LnN0cm9rZSgpO1xuICB9XG5cbiAgLy8gR29sZCBsZWFmIGZsZWNrcyAoXHU5MUQxXHU3Qjk0KSBvciBpbmsgZHJvcHMgKFx1NThBOFx1OThEQlx1NkNBQikgc2NhdHRlcmVkIG9uIHRoZSB3YXNoaSBwYXBlclxuICBjb25zdCBmbGVja0NvdW50ID0gaW5mby53aW5zID49IDQgPyAzMiA6IDIwO1xuICBmb3IgKGxldCBpID0gMDsgaSA8IGZsZWNrQ291bnQ7IGkrKykge1xuICAgIGNvbnN0IGZ4ID0gcGFkWCArIDE0ICsgcmFuZCgpICogKHJ3IC0gMjgpO1xuICAgIGNvbnN0IGZ5ID0gcGFkWSArIDEyICsgcmFuZCgpICogKHJoIC0gMjQpO1xuICAgIGNvbnN0IGZ3ID0gMyArIHJhbmQoKSAqIDc7XG4gICAgY29uc3QgZmggPSAyICsgcmFuZCgpICogNTtcbiAgICBjdHguc2F2ZSgpO1xuICAgIGN0eC50cmFuc2xhdGUoZngsIGZ5KTtcbiAgICBjdHgucm90YXRlKHJhbmQoKSAqIE1hdGguUEkpO1xuICAgIGN0eC5maWxsU3R5bGUgPSBpc0RhaWt5b1xuICAgICAgPyBpICUgMyA9PT0gMFxuICAgICAgICA/ICdyZ2JhKDIyMCwgNTAsIDcwLCAwLjQ1KSdcbiAgICAgICAgOiAncmdiYSgxNSwgMTAsIDE0LCAwLjYpJ1xuICAgICAgOiBpICUgNCA9PT0gMFxuICAgICAgICA/ICdyZ2JhKDIyMCwgNTYsIDQ2LCAwLjI4KSdcbiAgICAgICAgOiBgcmdiYSgyMzIsIDE3OCwgNTIsICR7MC40MiArIHJhbmQoKSAqIDAuMzh9KWA7XG4gICAgY3R4LmZpbGxSZWN0KC1mdyAvIDIsIC1maCAvIDIsIGZ3LCBmaCk7XG4gICAgY3R4LnJlc3RvcmUoKTtcbiAgfVxuXG4gIC8vIFN1YnRsZSBkZWNvcmF0aXZlIE5ldyBZZWFyIHN1bnJpc2Uvd2F2ZSBjcmVzdCBiZWhpbmQgdGhlIGNhbGxpZ3JhcGh5XG4gIGN0eC5maWxsU3R5bGUgPSBpc0RhaWt5byA/ICdyZ2JhKDIwMCwgMzYsIDU0LCAwLjE2KScgOiAncmdiYSgyMzIsIDY4LCA0OCwgMC4xMSknO1xuICBjdHguYmVnaW5QYXRoKCk7XG4gIGN0eC5hcmMoVyAvIDIsIEggLyAyICsgNCwgNTgsIDAsIE1hdGguUEkgKiAyKTtcbiAgY3R4LmZpbGwoKTtcbiAgY3R4LnJlc3RvcmUoKTtcblxuICAvLyBPdXRlciBmZXN0aXZlIGdvbGQgJiB2ZXJtaWxpb24gZG91YmxlIGZyYW1lXG4gIGRyYXdSb3VuZGVkUmVjdChwYWRYLCBwYWRZLCBydywgcmgsIDE4KTtcbiAgY3R4LmxpbmVXaWR0aCA9IDU7XG4gIGN0eC5zdHJva2VTdHlsZSA9IGlzRGFpa3lvID8gJyNhODIwMzInIDogJyNkOTllMmUnO1xuICBjdHguc3Ryb2tlKCk7XG5cbiAgZHJhd1JvdW5kZWRSZWN0KHBhZFggKyA2LCBwYWRZICsgNiwgcncgLSAxMiwgcmggLSAxMiwgMTMpO1xuICBjdHgubGluZVdpZHRoID0gMjtcbiAgY3R4LnN0cm9rZVN0eWxlID0gaXNEYWlreW8gPyAnI2ZmNmI3YScgOiAnI2Q5MzgyOSc7XG4gIGN0eC5zdHJva2UoKTtcblxuICAvLyBTbWFsbCBoZWFkZXIgdGFnIGF0IHRvcC1sZWZ0IChcIlx1NjVCMFx1NjYyNVx1OTA0Qlx1NTJFMlwiKVxuICBjdHguZmlsbFN0eWxlID0gaXNEYWlreW8gPyAnI2ZmOWVhOCcgOiAnI2E4MjQxOSc7XG4gIGN0eC5mb250ID0gJ2JvbGQgMTRweCBcIkhpcmFnaW5vIE1pbmNobyBQcm9OXCIsIFwiWXUgTWluY2hvXCIsIFwiSVBBUEdvdGhpY1wiLCBzZXJpZic7XG4gIGN0eC50ZXh0QWxpZ24gPSAnbGVmdCc7XG4gIGN0eC50ZXh0QmFzZWxpbmUgPSAndG9wJztcbiAgY3R4LmZpbGxUZXh0KCdcdTY1QjBcdTY2MjVcdTMwNEFcdTMwN0ZcdTMwNEZcdTMwNTgnLCBwYWRYICsgMTYsIHBhZFkgKyAxMSk7XG5cbiAgLy8gMi4gRHluYW1pYyBicnVzaC1jYWxsaWdyYXBoeSBrYW5qaSBjaGFyYWN0ZXJzIChcdTU5MjdcdTU0MDkgXHUzMDFDIFx1NTkyN1x1NTFGNilcbiAgY29uc3QgY2hhcnMgPSBbLi4uaW5mby5yYW5rXTtcbiAgY29uc3QgaXNTaW5nbGUgPSBjaGFycy5sZW5ndGggPT09IDE7XG4gIGNvbnN0IGZvbnRTaXplID0gaXNTaW5nbGUgPyAxMTQgOiAxMDQ7XG4gIGNvbnN0IGZvbnRTcGVjID0gYDkwMCAke2ZvbnRTaXplfXB4IFwiSGlyYWdpbm8gTWluY2hvIFByb05cIiwgXCJZdSBNaW5jaG9cIiwgXCJCSVogVURNaW5jaG9cIiwgXCJJUEFQR290aGljXCIsIFwiV2VuUXVhbllpIFplbiBIZWlcIiwgc2VyaWZgO1xuXG4gIGN0eC50ZXh0QWxpZ24gPSAnY2VudGVyJztcbiAgY3R4LnRleHRCYXNlbGluZSA9ICdtaWRkbGUnO1xuICBjdHguZm9udCA9IGZvbnRTcGVjO1xuXG4gIGNvbnN0IGNoYXJQb3NpdGlvbnMgPSBpc1NpbmdsZVxuICAgID8gW3sgeDogVyAvIDIgLSA0LCB5OiBIIC8gMiArIDYsIHJvdDogLTAuMDQsIHN4OiAxLjA2LCBzeTogMS4wNCB9XVxuICAgIDogW1xuICAgICAgICB7IHg6IFcgLyAyIC0gNTgsIHk6IEggLyAyICsgNCwgcm90OiAtMC4wNywgc3g6IDEuMDQsIHN5OiAxLjA2IH0sXG4gICAgICAgIHsgeDogVyAvIDIgKyA0NCwgeTogSCAvIDIgKyA5LCByb3Q6IDAuMDUsIHN4OiAxLjAyLCBzeTogMS4wMiB9LFxuICAgICAgXTtcblxuICAvLyBEZWNvcmF0aXZlIGluayBzcGxhdHRlcnMgYXJvdW5kIHRoZSBjYWxsaWdyYXBoeVxuICBmb3IgKGxldCBpID0gMDsgaSA8IDEyOyBpKyspIHtcbiAgICBjb25zdCBhbmcgPSAoaSAvIDEyKSAqIE1hdGguUEkgKiAyICsgcmFuZCgpICogMC40O1xuICAgIGNvbnN0IGRpc3QgPSA1OCArIHJhbmQoKSAqIDUyO1xuICAgIGNvbnN0IHN4ID0gVyAvIDIgKyBNYXRoLmNvcyhhbmcpICogZGlzdCAqIDEuNDU7XG4gICAgY29uc3Qgc3kgPSBIIC8gMiArIE1hdGguc2luKGFuZykgKiBkaXN0ICogMC42MjtcbiAgICBjb25zdCBzciA9IDEuOCArIHJhbmQoKSAqIDQuMjtcbiAgICBjdHguZmlsbFN0eWxlID0gaXNEYWlreW8gPyAncmdiYSgxOCwgMTAsIDE0LCAwLjg1KScgOiBpbmZvLmdyYWRUb3A7XG4gICAgY3R4Lmdsb2JhbEFscGhhID0gMC40NSArIHJhbmQoKSAqIDAuNDtcbiAgICBjdHguYmVnaW5QYXRoKCk7XG4gICAgY3R4LmFyYyhzeCwgc3ksIHNyLCAwLCBNYXRoLlBJICogMik7XG4gICAgY3R4LmZpbGwoKTtcbiAgfVxuICBjdHguZ2xvYmFsQWxwaGEgPSAxO1xuXG4gIGNoYXJzLmZvckVhY2goKGNoLCBpZHgpID0+IHtcbiAgICBjb25zdCBwb3MgPSBjaGFyUG9zaXRpb25zW2lkeF07XG4gICAgY3R4LnNhdmUoKTtcbiAgICBjdHgudHJhbnNsYXRlKHBvcy54LCBwb3MueSk7XG4gICAgY3R4LnJvdGF0ZShwb3Mucm90KTtcbiAgICBjdHguc2NhbGUocG9zLnN4LCBwb3Muc3kpO1xuXG4gICAgLy8gRGVlcCBzdW1pIGRyb3Agc2hhZG93IGZvciB0YWN0aWxlIGJydXNoIHdlaWdodFxuICAgIGN0eC5maWxsU3R5bGUgPSAncmdiYSgyMiwgMTIsIDEwLCAwLjQyKSc7XG4gICAgY3R4LmZpbGxUZXh0KGNoLCA1LCA2KTtcblxuICAgIC8vIE91dGVyIGx1bWlub3VzIGNyZWFtL2dvbGQgaGFsbyBzbyBjb2xvcmZ1bCBzdHJva2VzIHBvcCBjbGVhbmx5XG4gICAgY3R4LmxpbmVKb2luID0gJ3JvdW5kJztcbiAgICBjdHgubGluZVdpZHRoID0gMTE7XG4gICAgY3R4LnN0cm9rZVN0eWxlID0gaW5mby5vdXRsaW5lR2xvdztcbiAgICBjdHguc3Ryb2tlVGV4dChjaCwgMCwgMCk7XG5cbiAgICAvLyBDcmlzcCBzdW1pLWluayBvdXRsaW5lIGdpdmluZyBjYWxsaWdyYXBoeSBzdHJva2UgZGVmaW5pdGlvblxuICAgIGN0eC5saW5lV2lkdGggPSA1LjU7XG4gICAgY3R4LnN0cm9rZVN0eWxlID0gaW5mby5zdHJva2VDb2xvcjtcbiAgICBjdHguc3Ryb2tlVGV4dChjaCwgMCwgMCk7XG5cbiAgICAvLyBSaWNoIE5ldyBZZWFyIGdyYWRpZW50IGZpbGxcbiAgICBjb25zdCB0eHRHcmFkID0gY3R4LmNyZWF0ZUxpbmVhckdyYWRpZW50KDAsIC1mb250U2l6ZSAqIDAuNTIsIDAsIGZvbnRTaXplICogMC41Mik7XG4gICAgdHh0R3JhZC5hZGRDb2xvclN0b3AoMCwgaW5mby5ncmFkVG9wKTtcbiAgICB0eHRHcmFkLmFkZENvbG9yU3RvcCgwLjUyLCBpbmZvLmdyYWRNaWQpO1xuICAgIHR4dEdyYWQuYWRkQ29sb3JTdG9wKDEsIGluZm8uZ3JhZEJvdCk7XG4gICAgY3R4LmZpbGxTdHlsZSA9IHR4dEdyYWQ7XG4gICAgY3R4LmZpbGxUZXh0KGNoLCAwLCAwKTtcblxuICAgIC8vIERyeS1icnVzaCBicmlzdGxlIHRleHR1cmUgc3RyZWFrcyBvdmVybGFpZCBsaWdodGx5IGFjcm9zcyB0aGUga2FuamlcbiAgICBjdHguZ2xvYmFsQ29tcG9zaXRlT3BlcmF0aW9uID0gJ3NvdXJjZS1hdG9wJztcbiAgICBjdHguc3Ryb2tlU3R5bGUgPSAncmdiYSgyNTUsIDI1NSwgMjU1LCAwLjIyKSc7XG4gICAgY3R4LmxpbmVXaWR0aCA9IDI7XG4gICAgZm9yIChsZXQgYiA9IDA7IGIgPCA1OyBiKyspIHtcbiAgICAgIGNvbnN0IGJ5ID0gLTQyICsgYiAqIDIwICsgKHJhbmQoKSAtIDAuNSkgKiA2O1xuICAgICAgY3R4LmJlZ2luUGF0aCgpO1xuICAgICAgY3R4Lm1vdmVUbygtNTQsIGJ5KTtcbiAgICAgIGN0eC5saW5lVG8oNTQsIGJ5IC0gNSk7XG4gICAgICBjdHguc3Ryb2tlKCk7XG4gICAgfVxuICAgIGN0eC5yZXN0b3JlKCk7XG4gIH0pO1xuXG4gIC8vIDMuIFRyYWRpdGlvbmFsIFZlcm1pbGlvbiBIYW5rbyBTZWFsIFN0YW1wIChcdTg0M0RcdTZCM0UpIGluIGJvdHRvbS1yaWdodCBjb3JuZXJcbiAgY29uc3Qgc2VhbFggPSBXIC0gcGFkWCAtIDM2O1xuICBjb25zdCBzZWFsWSA9IEggLSBwYWRZIC0gMzQ7XG4gIGNvbnN0IHNlYWxTaXplID0gNDA7XG4gIGN0eC5zYXZlKCk7XG4gIGN0eC50cmFuc2xhdGUoc2VhbFgsIHNlYWxZKTtcbiAgY3R4LnJvdGF0ZSgwLjExKTtcbiAgLy8gU2xpZ2h0IG9yZ2FuaWMgc2VhbCBib3JkZXJcbiAgY3R4LmZpbGxTdHlsZSA9ICcjYzkyMzFiJztcbiAgY3R4LmJlZ2luUGF0aCgpO1xuICBjdHgucm91bmRSZWN0KC1zZWFsU2l6ZSAvIDIsIC1zZWFsU2l6ZSAvIDIsIHNlYWxTaXplLCBzZWFsU2l6ZSwgNSk7XG4gIGN0eC5maWxsKCk7XG4gIGN0eC5saW5lV2lkdGggPSAyLjU7XG4gIGN0eC5zdHJva2VTdHlsZSA9ICcjZmZkZjllJztcbiAgY3R4LnN0cm9rZVJlY3QoLXNlYWxTaXplIC8gMiArIDMuNSwgLXNlYWxTaXplIC8gMiArIDMuNSwgc2VhbFNpemUgLSA3LCBzZWFsU2l6ZSAtIDcpO1xuICBjdHguZmlsbFN0eWxlID0gJyNmZmY5ZWInO1xuICBjdHguZm9udCA9ICdib2xkIDIycHggXCJIaXJhZ2lubyBNaW5jaG8gUHJvTlwiLCBcIll1IE1pbmNob1wiLCBcIklQQVBHb3RoaWNcIiwgc2VyaWYnO1xuICBjdHgudGV4dEFsaWduID0gJ2NlbnRlcic7XG4gIGN0eC50ZXh0QmFzZWxpbmUgPSAnbWlkZGxlJztcbiAgY3R4LmZpbGxUZXh0KGluZm8uc2VhbENoYXIsIDAsIDEpO1xuICBjdHgucmVzdG9yZSgpO1xuXG4gIGN0eC5yZXN0b3JlKCk7XG4gIGNhbnZhc1RleC5yZWZyZXNoKCk7XG4gIHJldHVybiBrZXk7XG59XG4iLCAiaW1wb3J0IFBoYXNlciBmcm9tICdwaGFzZXInO1xuaW1wb3J0IHsgSW5wdXRNb2RlLCBTd2luZ1R5cGUgfSBmcm9tICcuL3R5cGVzJztcblxuZXhwb3J0IGludGVyZmFjZSBQbGF5ZXJJbnB1dEZyYW1lIHtcbiAgLyoqIEhvcml6b250YWwgbW92ZW1lbnQgYXhpcyBpbiBbLTEsIDFdIGZyb20ga2V5Ym9hcmQgb3IgZ2FtZXBhZCAqL1xuICBtb3ZlQXhpczogbnVtYmVyO1xuICAvKiogT3B0aW9uYWwgdGFyZ2V0IHdvcmxkIFggZnJvbSBtb3VzZSBvciB0b3VjaCBkcmFnICovXG4gIHRhcmdldFdvcmxkWDogbnVtYmVyIHwgbnVsbDtcbiAgLyoqIFdoaWNoIHN3aW5nIHR5cGUgaXMgY3VycmVudGx5IGJlaW5nIGhlbGQgdG8gY2hhcmdlIChudWxsIGlmIG5vdCBob2xkaW5nKSAqL1xuICBjaGFyZ2VIb2xkVHlwZTogU3dpbmdUeXBlIHwgbnVsbDtcbiAgLyoqIE5vbi1udWxsIG9uIHRoZSBmcmFtZSBhIHN3aW5nIHdhcyByZWxlYXNlZC90cmlnZ2VyZWQgKi9cbiAgc3dpbmdSZWxlYXNlVHlwZTogU3dpbmdUeXBlIHwgbnVsbDtcbiAgLyoqIFRydWUgb24gdGhlIGZyYW1lIGEgY29uZmlybS9zdGFydCBhY3Rpb24gd2FzIHRyaWdnZXJlZCAqL1xuICBjb25maXJtUHJlc3NlZDogYm9vbGVhbjtcbiAgLyoqIExlZnQvcmlnaHQgbWVudSBuYXZpZ2F0aW9uIHB1bHNlICgtMSwgMCwgMSkgKi9cbiAgbWVudURpcjogLTEgfCAwIHwgMTtcbiAgLyoqIEN1cnJlbnRseSBhY3RpdmUgaW5wdXQgbW9kYWxpdHkgKi9cbiAgbW9kZTogSW5wdXRNb2RlO1xufVxuXG5leHBvcnQgY2xhc3MgTXVsdGlJbnB1dE1hbmFnZXIge1xuICBwcml2YXRlIHNjZW5lOiBQaGFzZXIuU2NlbmU7XG4gIHByaXZhdGUga2V5cyE6IHtcbiAgICBsZWZ0OiBQaGFzZXIuSW5wdXQuS2V5Ym9hcmQuS2V5O1xuICAgIHJpZ2h0OiBQaGFzZXIuSW5wdXQuS2V5Ym9hcmQuS2V5O1xuICAgIGE6IFBoYXNlci5JbnB1dC5LZXlib2FyZC5LZXk7XG4gICAgZDogUGhhc2VyLklucHV0LktleWJvYXJkLktleTtcbiAgICBzcGFjZTogUGhhc2VyLklucHV0LktleWJvYXJkLktleTtcbiAgICBlbnRlcjogUGhhc2VyLklucHV0LktleWJvYXJkLktleTtcbiAgICB6OiBQaGFzZXIuSW5wdXQuS2V5Ym9hcmQuS2V5O1xuICAgIHg6IFBoYXNlci5JbnB1dC5LZXlib2FyZC5LZXk7XG4gICAgc2hpZnQ6IFBoYXNlci5JbnB1dC5LZXlib2FyZC5LZXk7XG4gICAgdXA6IFBoYXNlci5JbnB1dC5LZXlib2FyZC5LZXk7XG4gICAgdzogUGhhc2VyLklucHV0LktleWJvYXJkLktleTtcbiAgfTtcblxuICBwcml2YXRlIG1vZGU6IElucHV0TW9kZSA9ICdtb3VzZSc7XG4gIHByaXZhdGUgdGFyZ2V0V29ybGRYOiBudW1iZXIgfCBudWxsID0gbnVsbDtcblxuICAvLyBIb2xkL3JlbGVhc2UgdHJhY2tpbmcgYWNyb3NzIGFsbCBpbnB1dCBtb2RhbGl0aWVzXG4gIHByaXZhdGUgbW91c2VOb3JtYWxEb3duID0gZmFsc2U7XG4gIHByaXZhdGUgbW91c2VVcHBlckRvd24gPSBmYWxzZTtcbiAgcHJpdmF0ZSBrYk5vcm1hbERvd24gPSBmYWxzZTtcbiAgcHJpdmF0ZSBrYlVwcGVyRG93biA9IGZhbHNlO1xuICBwcml2YXRlIHRvdWNoTm9ybWFsRG93biA9IGZhbHNlO1xuICBwcml2YXRlIHRvdWNoVXBwZXJEb3duID0gZmFsc2U7XG4gIHByaXZhdGUgcGFkTm9ybWFsRG93biA9IGZhbHNlO1xuICBwcml2YXRlIHBhZFVwcGVyRG93biA9IGZhbHNlO1xuXG4gIHByaXZhdGUgYWN0aXZlSG9sZFR5cGU6IFN3aW5nVHlwZSB8IG51bGwgPSBudWxsO1xuICBwcml2YXRlIHF1ZXVlZFJlbGVhc2VUeXBlOiBTd2luZ1R5cGUgfCBudWxsID0gbnVsbDtcbiAgcHJpdmF0ZSBjb25maXJtUXVldWVkID0gZmFsc2U7XG4gIHByaXZhdGUgbWVudURpclF1ZXVlZDogLTEgfCAwIHwgMSA9IDA7XG5cbiAgLy8gR2FtZXBhZCBwcmV2aW91cyBidXR0b24gc3RhdGUgZm9yIGVkZ2UgZGV0ZWN0aW9uXG4gIHByaXZhdGUgcHJldlBhZENvbmZpcm0gPSBmYWxzZTtcbiAgcHJpdmF0ZSBwcmV2UGFkTWVudURpcjogLTEgfCAwIHwgMSA9IDA7XG5cbiAgLy8gVG91Y2ggZHJhZyAvIHN3aXBlIHRyYWNraW5nXG4gIHByaXZhdGUgYWN0aXZlVG91Y2hJZDogbnVtYmVyIHwgbnVsbCA9IG51bGw7XG4gIHByaXZhdGUgdG91Y2hTdGFydFggPSAwO1xuICBwcml2YXRlIHRvdWNoU3RhcnRZID0gMDtcbiAgcHJpdmF0ZSB0b3VjaE1vdmVkID0gZmFsc2U7XG4gIHByaXZhdGUgdG91Y2hTd2lwZWRVcCA9IGZhbHNlO1xuICBwcml2YXRlIHRvdWNoUmlnaHRab25lSWQ6IG51bWJlciB8IG51bGwgPSBudWxsO1xuXG4gIC8vIENhbGxiYWNrc1xuICBwcml2YXRlIG9uR2VzdHVyZTogKCkgPT4gdm9pZDtcbiAgcHJpdmF0ZSBpc0h1ZFBvaW50OiAoc2NyZWVuWDogbnVtYmVyLCBzY3JlZW5ZOiBudW1iZXIpID0+IGJvb2xlYW47XG4gIHByaXZhdGUgc2NyZWVuVG9Xb3JsZFg6IChzY3JlZW5YOiBudW1iZXIpID0+IG51bWJlcjtcblxuICBjb25zdHJ1Y3RvcihcbiAgICBzY2VuZTogUGhhc2VyLlNjZW5lLFxuICAgIG9uR2VzdHVyZTogKCkgPT4gdm9pZCxcbiAgICBpc0h1ZFBvaW50OiAoc2NyZWVuWDogbnVtYmVyLCBzY3JlZW5ZOiBudW1iZXIpID0+IGJvb2xlYW4sXG4gICAgc2NyZWVuVG9Xb3JsZFg6IChzY3JlZW5YOiBudW1iZXIpID0+IG51bWJlclxuICApIHtcbiAgICB0aGlzLnNjZW5lID0gc2NlbmU7XG4gICAgdGhpcy5vbkdlc3R1cmUgPSBvbkdlc3R1cmU7XG4gICAgdGhpcy5pc0h1ZFBvaW50ID0gaXNIdWRQb2ludDtcbiAgICB0aGlzLnNjcmVlblRvV29ybGRYID0gc2NyZWVuVG9Xb3JsZFg7XG5cbiAgICBpZiAod2luZG93Lm1hdGNoTWVkaWE/LignKHBvaW50ZXI6IGNvYXJzZSknKS5tYXRjaGVzKSB7XG4gICAgICB0aGlzLm1vZGUgPSAndG91Y2gnO1xuICAgIH1cblxuICAgIC8vIERpc2FibGUgYnJvd3NlciBjb250ZXh0IG1lbnUgdmlhIFBoYXNlciBhcyB3ZWxsXG4gICAgdGhpcy5zY2VuZS5pbnB1dC5tb3VzZT8uZGlzYWJsZUNvbnRleHRNZW51KCk7XG5cbiAgICB0aGlzLmJpbmRLZXlib2FyZCgpO1xuICAgIHRoaXMuYmluZFBvaW50ZXIoKTtcbiAgfVxuXG4gIHByaXZhdGUgYmluZEtleWJvYXJkKCk6IHZvaWQge1xuICAgIGNvbnN0IGtiID0gdGhpcy5zY2VuZS5pbnB1dC5rZXlib2FyZDtcbiAgICBpZiAoIWtiKSByZXR1cm47XG4gICAgdGhpcy5rZXlzID0ge1xuICAgICAgbGVmdDoga2IuYWRkS2V5KFBoYXNlci5JbnB1dC5LZXlib2FyZC5LZXlDb2Rlcy5MRUZUKSxcbiAgICAgIHJpZ2h0OiBrYi5hZGRLZXkoUGhhc2VyLklucHV0LktleWJvYXJkLktleUNvZGVzLlJJR0hUKSxcbiAgICAgIGE6IGtiLmFkZEtleShQaGFzZXIuSW5wdXQuS2V5Ym9hcmQuS2V5Q29kZXMuQSksXG4gICAgICBkOiBrYi5hZGRLZXkoUGhhc2VyLklucHV0LktleWJvYXJkLktleUNvZGVzLkQpLFxuICAgICAgc3BhY2U6IGtiLmFkZEtleShQaGFzZXIuSW5wdXQuS2V5Ym9hcmQuS2V5Q29kZXMuU1BBQ0UpLFxuICAgICAgZW50ZXI6IGtiLmFkZEtleShQaGFzZXIuSW5wdXQuS2V5Ym9hcmQuS2V5Q29kZXMuRU5URVIpLFxuICAgICAgejoga2IuYWRkS2V5KFBoYXNlci5JbnB1dC5LZXlib2FyZC5LZXlDb2Rlcy5aKSxcbiAgICAgIHg6IGtiLmFkZEtleShQaGFzZXIuSW5wdXQuS2V5Ym9hcmQuS2V5Q29kZXMuWCksXG4gICAgICBzaGlmdDoga2IuYWRkS2V5KFBoYXNlci5JbnB1dC5LZXlib2FyZC5LZXlDb2Rlcy5TSElGVCksXG4gICAgICB1cDoga2IuYWRkS2V5KFBoYXNlci5JbnB1dC5LZXlib2FyZC5LZXlDb2Rlcy5VUCksXG4gICAgICB3OiBrYi5hZGRLZXkoUGhhc2VyLklucHV0LktleWJvYXJkLktleUNvZGVzLlcpLFxuICAgIH07XG5cbiAgICBrYi5vbigna2V5ZG93bicsIChldjogS2V5Ym9hcmRFdmVudCkgPT4ge1xuICAgICAgaWYgKGV2LnJlcGVhdCkgcmV0dXJuO1xuICAgICAgdGhpcy5vbkdlc3R1cmUoKTtcbiAgICAgIGNvbnN0IGNvZGUgPSBldi5jb2RlO1xuICAgICAgaWYgKGNvZGUgPT09ICdBcnJvd0xlZnQnIHx8IGNvZGUgPT09ICdLZXlBJykge1xuICAgICAgICB0aGlzLm1vZGUgPSAna2V5Ym9hcmQnO1xuICAgICAgICB0aGlzLnRhcmdldFdvcmxkWCA9IG51bGw7XG4gICAgICAgIHRoaXMubWVudURpclF1ZXVlZCA9IC0xO1xuICAgICAgfSBlbHNlIGlmIChjb2RlID09PSAnQXJyb3dSaWdodCcgfHwgY29kZSA9PT0gJ0tleUQnKSB7XG4gICAgICAgIHRoaXMubW9kZSA9ICdrZXlib2FyZCc7XG4gICAgICAgIHRoaXMudGFyZ2V0V29ybGRYID0gbnVsbDtcbiAgICAgICAgdGhpcy5tZW51RGlyUXVldWVkID0gMTtcbiAgICAgIH1cblxuICAgICAgaWYgKGNvZGUgPT09ICdTcGFjZScgfHwgY29kZSA9PT0gJ0VudGVyJyB8fCBjb2RlID09PSAnS2V5WicpIHtcbiAgICAgICAgdGhpcy5tb2RlID0gJ2tleWJvYXJkJztcbiAgICAgICAgdGhpcy5rYk5vcm1hbERvd24gPSB0cnVlO1xuICAgICAgICB0aGlzLmFjdGl2ZUhvbGRUeXBlID0gJ25vcm1hbCc7XG4gICAgICAgIHRoaXMuY29uZmlybVF1ZXVlZCA9IHRydWU7XG4gICAgICB9IGVsc2UgaWYgKFxuICAgICAgICBjb2RlID09PSAnS2V5WCcgfHxcbiAgICAgICAgY29kZSA9PT0gJ1NoaWZ0TGVmdCcgfHxcbiAgICAgICAgY29kZSA9PT0gJ1NoaWZ0UmlnaHQnIHx8XG4gICAgICAgIGNvZGUgPT09ICdBcnJvd1VwJyB8fFxuICAgICAgICBjb2RlID09PSAnS2V5VydcbiAgICAgICkge1xuICAgICAgICB0aGlzLm1vZGUgPSAna2V5Ym9hcmQnO1xuICAgICAgICB0aGlzLmtiVXBwZXJEb3duID0gdHJ1ZTtcbiAgICAgICAgdGhpcy5hY3RpdmVIb2xkVHlwZSA9ICd1cHBlcic7XG4gICAgICB9XG4gICAgfSk7XG5cbiAgICBrYi5vbigna2V5dXAnLCAoZXY6IEtleWJvYXJkRXZlbnQpID0+IHtcbiAgICAgIGNvbnN0IGNvZGUgPSBldi5jb2RlO1xuICAgICAgaWYgKGNvZGUgPT09ICdTcGFjZScgfHwgY29kZSA9PT0gJ0VudGVyJyB8fCBjb2RlID09PSAnS2V5WicpIHtcbiAgICAgICAgaWYgKHRoaXMua2JOb3JtYWxEb3duKSB7XG4gICAgICAgICAgdGhpcy5rYk5vcm1hbERvd24gPSBmYWxzZTtcbiAgICAgICAgICB0aGlzLnJlbGVhc2VIb2xkKCdub3JtYWwnKTtcbiAgICAgICAgfVxuICAgICAgfSBlbHNlIGlmIChcbiAgICAgICAgY29kZSA9PT0gJ0tleVgnIHx8XG4gICAgICAgIGNvZGUgPT09ICdTaGlmdExlZnQnIHx8XG4gICAgICAgIGNvZGUgPT09ICdTaGlmdFJpZ2h0JyB8fFxuICAgICAgICBjb2RlID09PSAnQXJyb3dVcCcgfHxcbiAgICAgICAgY29kZSA9PT0gJ0tleVcnXG4gICAgICApIHtcbiAgICAgICAgaWYgKHRoaXMua2JVcHBlckRvd24pIHtcbiAgICAgICAgICB0aGlzLmtiVXBwZXJEb3duID0gZmFsc2U7XG4gICAgICAgICAgdGhpcy5yZWxlYXNlSG9sZCgndXBwZXInKTtcbiAgICAgICAgfVxuICAgICAgfVxuICAgIH0pO1xuICB9XG5cbiAgcHJpdmF0ZSBiaW5kUG9pbnRlcigpOiB2b2lkIHtcbiAgICB0aGlzLnNjZW5lLmlucHV0Lm9uKCdwb2ludGVybW92ZScsIChwOiBQaGFzZXIuSW5wdXQuUG9pbnRlcikgPT4ge1xuICAgICAgaWYgKHAud2FzVG91Y2gpIHtcbiAgICAgICAgaWYgKHRoaXMuYWN0aXZlVG91Y2hJZCA9PT0gcC5pZCAmJiBwLmlzRG93bikge1xuICAgICAgICAgIHRoaXMubW9kZSA9ICd0b3VjaCc7XG4gICAgICAgICAgY29uc3QgZHggPSBwLnggLSB0aGlzLnRvdWNoU3RhcnRYO1xuICAgICAgICAgIGNvbnN0IGR5ID0gcC55IC0gdGhpcy50b3VjaFN0YXJ0WTtcbiAgICAgICAgICBpZiAoTWF0aC5oeXBvdChkeCwgZHkpID4gMTQpIHtcbiAgICAgICAgICAgIHRoaXMudG91Y2hNb3ZlZCA9IHRydWU7XG4gICAgICAgICAgfVxuICAgICAgICAgIC8vIFVwd2FyZCBzd2lwZSB0cmlnZ2VycyBhbiB1cHBlcmN1dCBsb2IhXG4gICAgICAgICAgaWYgKCF0aGlzLnRvdWNoU3dpcGVkVXAgJiYgZHkgPCAtNDQgJiYgTWF0aC5hYnMoZHkpID4gTWF0aC5hYnMoZHgpICogMS4xNSkge1xuICAgICAgICAgICAgdGhpcy50b3VjaFN3aXBlZFVwID0gdHJ1ZTtcbiAgICAgICAgICAgIHRoaXMucXVldWVkUmVsZWFzZVR5cGUgPSAndXBwZXInO1xuICAgICAgICAgIH1cbiAgICAgICAgICB0aGlzLnRhcmdldFdvcmxkWCA9IHRoaXMuc2NyZWVuVG9Xb3JsZFgocC54KTtcbiAgICAgICAgfVxuICAgICAgfSBlbHNlIHtcbiAgICAgICAgdGhpcy5tb2RlID0gJ21vdXNlJztcbiAgICAgICAgdGhpcy50YXJnZXRXb3JsZFggPSB0aGlzLnNjcmVlblRvV29ybGRYKHAueCk7XG4gICAgICB9XG4gICAgfSk7XG5cbiAgICB0aGlzLnNjZW5lLmlucHV0Lm9uKCdwb2ludGVyZG93bicsIChwOiBQaGFzZXIuSW5wdXQuUG9pbnRlcikgPT4ge1xuICAgICAgdGhpcy5vbkdlc3R1cmUoKTtcbiAgICAgIGlmICh0aGlzLmlzSHVkUG9pbnQocC54LCBwLnkpKSByZXR1cm47XG5cbiAgICAgIGlmIChwLndhc1RvdWNoKSB7XG4gICAgICAgIHRoaXMubW9kZSA9ICd0b3VjaCc7XG4gICAgICAgIGlmIChwLnggPCB0aGlzLnNjZW5lLnNjYWxlLndpZHRoICogMC42NSkge1xuICAgICAgICAgIHRoaXMuYWN0aXZlVG91Y2hJZCA9IHAuaWQ7XG4gICAgICAgICAgdGhpcy50b3VjaFN0YXJ0WCA9IHAueDtcbiAgICAgICAgICB0aGlzLnRvdWNoU3RhcnRZID0gcC55O1xuICAgICAgICAgIHRoaXMudG91Y2hNb3ZlZCA9IGZhbHNlO1xuICAgICAgICAgIHRoaXMudG91Y2hTd2lwZWRVcCA9IGZhbHNlO1xuICAgICAgICAgIHRoaXMudGFyZ2V0V29ybGRYID0gdGhpcy5zY3JlZW5Ub1dvcmxkWChwLngpO1xuICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgIC8vIFJpZ2h0IHpvbmUgaG9sZC10by1jaGFyZ2Ugbm9ybWFsIHN3aW5nXG4gICAgICAgICAgdGhpcy50b3VjaFJpZ2h0Wm9uZUlkID0gcC5pZDtcbiAgICAgICAgICB0aGlzLnRvdWNoTm9ybWFsRG93biA9IHRydWU7XG4gICAgICAgICAgdGhpcy5hY3RpdmVIb2xkVHlwZSA9ICdub3JtYWwnO1xuICAgICAgICB9XG4gICAgICB9IGVsc2Uge1xuICAgICAgICB0aGlzLm1vZGUgPSAnbW91c2UnO1xuICAgICAgICB0aGlzLnRhcmdldFdvcmxkWCA9IHRoaXMuc2NyZWVuVG9Xb3JsZFgocC54KTtcbiAgICAgICAgaWYgKHAucmlnaHRCdXR0b25Eb3duKCkpIHtcbiAgICAgICAgICB0aGlzLm1vdXNlVXBwZXJEb3duID0gdHJ1ZTtcbiAgICAgICAgICB0aGlzLmFjdGl2ZUhvbGRUeXBlID0gJ3VwcGVyJztcbiAgICAgICAgfSBlbHNlIGlmIChwLmxlZnRCdXR0b25Eb3duKCkpIHtcbiAgICAgICAgICB0aGlzLm1vdXNlTm9ybWFsRG93biA9IHRydWU7XG4gICAgICAgICAgdGhpcy5hY3RpdmVIb2xkVHlwZSA9ICdub3JtYWwnO1xuICAgICAgICB9XG4gICAgICB9XG4gICAgfSk7XG5cbiAgICB0aGlzLnNjZW5lLmlucHV0Lm9uKCdwb2ludGVydXAnLCAocDogUGhhc2VyLklucHV0LlBvaW50ZXIpID0+IHtcbiAgICAgIGlmIChwLndhc1RvdWNoKSB7XG4gICAgICAgIGlmICh0aGlzLmFjdGl2ZVRvdWNoSWQgPT09IHAuaWQpIHtcbiAgICAgICAgICBpZiAoIXRoaXMudG91Y2hNb3ZlZCAmJiAhdGhpcy50b3VjaFN3aXBlZFVwICYmICF0aGlzLmlzSHVkUG9pbnQocC54LCBwLnkpKSB7XG4gICAgICAgICAgICB0aGlzLnF1ZXVlZFJlbGVhc2VUeXBlID0gJ25vcm1hbCc7XG4gICAgICAgICAgfVxuICAgICAgICAgIHRoaXMuYWN0aXZlVG91Y2hJZCA9IG51bGw7XG4gICAgICAgIH1cbiAgICAgICAgaWYgKHRoaXMudG91Y2hSaWdodFpvbmVJZCA9PT0gcC5pZCkge1xuICAgICAgICAgIHRoaXMudG91Y2hSaWdodFpvbmVJZCA9IG51bGw7XG4gICAgICAgICAgaWYgKHRoaXMudG91Y2hOb3JtYWxEb3duKSB7XG4gICAgICAgICAgICB0aGlzLnRvdWNoTm9ybWFsRG93biA9IGZhbHNlO1xuICAgICAgICAgICAgdGhpcy5yZWxlYXNlSG9sZCgnbm9ybWFsJyk7XG4gICAgICAgICAgfVxuICAgICAgICB9XG4gICAgICB9IGVsc2Uge1xuICAgICAgICAvLyBCdXR0b24gMiA9IHJpZ2h0IGJ1dHRvbiwgYnV0dG9uIDAgPSBsZWZ0IGJ1dHRvblxuICAgICAgICBpZiAocC5idXR0b24gPT09IDIgJiYgdGhpcy5tb3VzZVVwcGVyRG93bikge1xuICAgICAgICAgIHRoaXMubW91c2VVcHBlckRvd24gPSBmYWxzZTtcbiAgICAgICAgICB0aGlzLnJlbGVhc2VIb2xkKCd1cHBlcicpO1xuICAgICAgICB9IGVsc2UgaWYgKHAuYnV0dG9uID09PSAwICYmIHRoaXMubW91c2VOb3JtYWxEb3duKSB7XG4gICAgICAgICAgdGhpcy5tb3VzZU5vcm1hbERvd24gPSBmYWxzZTtcbiAgICAgICAgICB0aGlzLnJlbGVhc2VIb2xkKCdub3JtYWwnKTtcbiAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAvLyBGYWxsYmFjayBpZiBidXR0b24gY29kZSB3YXNuJ3QgcHJlc2VydmVkXG4gICAgICAgICAgaWYgKHRoaXMubW91c2VVcHBlckRvd24gJiYgIXAucmlnaHRCdXR0b25Eb3duKCkpIHtcbiAgICAgICAgICAgIHRoaXMubW91c2VVcHBlckRvd24gPSBmYWxzZTtcbiAgICAgICAgICAgIHRoaXMucmVsZWFzZUhvbGQoJ3VwcGVyJyk7XG4gICAgICAgICAgfVxuICAgICAgICAgIGlmICh0aGlzLm1vdXNlTm9ybWFsRG93biAmJiAhcC5sZWZ0QnV0dG9uRG93bigpKSB7XG4gICAgICAgICAgICB0aGlzLm1vdXNlTm9ybWFsRG93biA9IGZhbHNlO1xuICAgICAgICAgICAgdGhpcy5yZWxlYXNlSG9sZCgnbm9ybWFsJyk7XG4gICAgICAgICAgfVxuICAgICAgICB9XG4gICAgICB9XG4gICAgfSk7XG4gIH1cblxuICBwcml2YXRlIHJlbGVhc2VIb2xkKHR5cGU6IFN3aW5nVHlwZSk6IHZvaWQge1xuICAgIHRoaXMucXVldWVkUmVsZWFzZVR5cGUgPSB0eXBlO1xuICAgIGlmICh0aGlzLmFjdGl2ZUhvbGRUeXBlID09PSB0eXBlKSB7XG4gICAgICAvLyBDaGVjayBpZiB0aGUgb3RoZXIgdHlwZSBpcyBzdGlsbCBoZWxkXG4gICAgICBjb25zdCBvdGhlcjogU3dpbmdUeXBlID0gdHlwZSA9PT0gJ25vcm1hbCcgPyAndXBwZXInIDogJ25vcm1hbCc7XG4gICAgICB0aGlzLmFjdGl2ZUhvbGRUeXBlID0gdGhpcy5pc1R5cGVIZWxkKG90aGVyKSA/IG90aGVyIDogbnVsbDtcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIGlzVHlwZUhlbGQodHlwZTogU3dpbmdUeXBlKTogYm9vbGVhbiB7XG4gICAgaWYgKHR5cGUgPT09ICdub3JtYWwnKSB7XG4gICAgICByZXR1cm4gdGhpcy5tb3VzZU5vcm1hbERvd24gfHwgdGhpcy5rYk5vcm1hbERvd24gfHwgdGhpcy50b3VjaE5vcm1hbERvd24gfHwgdGhpcy5wYWROb3JtYWxEb3duO1xuICAgIH1cbiAgICByZXR1cm4gdGhpcy5tb3VzZVVwcGVyRG93biB8fCB0aGlzLmtiVXBwZXJEb3duIHx8IHRoaXMudG91Y2hVcHBlckRvd24gfHwgdGhpcy5wYWRVcHBlckRvd247XG4gIH1cblxuICAvKiogQ2FsbGVkIGJ5IGRlZGljYXRlZCBtb2JpbGUgU3dpbmcgLyBVcHBlciBidXR0b25zIChzdXBwb3J0cyBob2xkLXRvLWNoYXJnZSAmIHJlbGVhc2UpICovXG4gIHN0YXJ0VG91Y2hCdXR0b25Ib2xkKHR5cGU6IFN3aW5nVHlwZSk6IHZvaWQge1xuICAgIHRoaXMub25HZXN0dXJlKCk7XG4gICAgdGhpcy5tb2RlID0gJ3RvdWNoJztcbiAgICBpZiAodHlwZSA9PT0gJ25vcm1hbCcpIHtcbiAgICAgIHRoaXMudG91Y2hOb3JtYWxEb3duID0gdHJ1ZTtcbiAgICB9IGVsc2Uge1xuICAgICAgdGhpcy50b3VjaFVwcGVyRG93biA9IHRydWU7XG4gICAgfVxuICAgIHRoaXMuYWN0aXZlSG9sZFR5cGUgPSB0eXBlO1xuICB9XG5cbiAgZW5kVG91Y2hCdXR0b25Ib2xkKHR5cGU6IFN3aW5nVHlwZSk6IHZvaWQge1xuICAgIGlmICh0eXBlID09PSAnbm9ybWFsJyAmJiB0aGlzLnRvdWNoTm9ybWFsRG93bikge1xuICAgICAgdGhpcy50b3VjaE5vcm1hbERvd24gPSBmYWxzZTtcbiAgICAgIHRoaXMucmVsZWFzZUhvbGQoJ25vcm1hbCcpO1xuICAgIH0gZWxzZSBpZiAodHlwZSA9PT0gJ3VwcGVyJyAmJiB0aGlzLnRvdWNoVXBwZXJEb3duKSB7XG4gICAgICB0aGlzLnRvdWNoVXBwZXJEb3duID0gZmFsc2U7XG4gICAgICB0aGlzLnJlbGVhc2VIb2xkKCd1cHBlcicpO1xuICAgIH1cbiAgfVxuXG4gIGNsZWFySG9sZHMoKTogdm9pZCB7XG4gICAgdGhpcy5tb3VzZU5vcm1hbERvd24gPSBmYWxzZTtcbiAgICB0aGlzLm1vdXNlVXBwZXJEb3duID0gZmFsc2U7XG4gICAgdGhpcy5rYk5vcm1hbERvd24gPSBmYWxzZTtcbiAgICB0aGlzLmtiVXBwZXJEb3duID0gZmFsc2U7XG4gICAgdGhpcy50b3VjaE5vcm1hbERvd24gPSBmYWxzZTtcbiAgICB0aGlzLnRvdWNoVXBwZXJEb3duID0gZmFsc2U7XG4gICAgdGhpcy5wYWROb3JtYWxEb3duID0gZmFsc2U7XG4gICAgdGhpcy5wYWRVcHBlckRvd24gPSBmYWxzZTtcbiAgICB0aGlzLmFjdGl2ZUhvbGRUeXBlID0gbnVsbDtcbiAgICB0aGlzLnF1ZXVlZFJlbGVhc2VUeXBlID0gbnVsbDtcbiAgfVxuXG4gIHBvbGwoKTogUGxheWVySW5wdXRGcmFtZSB7XG4gICAgbGV0IG1vdmVBeGlzID0gMDtcblxuICAgIC8vIDEuIEtleWJvYXJkIG1vdmVtZW50XG4gICAgaWYgKHRoaXMua2V5cykge1xuICAgICAgaWYgKHRoaXMua2V5cy5sZWZ0LmlzRG93biB8fCB0aGlzLmtleXMuYS5pc0Rvd24pIG1vdmVBeGlzIC09IDE7XG4gICAgICBpZiAodGhpcy5rZXlzLnJpZ2h0LmlzRG93biB8fCB0aGlzLmtleXMuZC5pc0Rvd24pIG1vdmVBeGlzICs9IDE7XG4gICAgICBpZiAobW92ZUF4aXMgIT09IDApIHtcbiAgICAgICAgdGhpcy5tb2RlID0gJ2tleWJvYXJkJztcbiAgICAgICAgdGhpcy50YXJnZXRXb3JsZFggPSBudWxsO1xuICAgICAgfVxuICAgIH1cblxuICAgIC8vIDIuIEdhbWVwYWQgQVBJIHBvbGxpbmdcbiAgICBsZXQgcGFkTm9ybWFsTm93ID0gZmFsc2U7XG4gICAgbGV0IHBhZFVwcGVyTm93ID0gZmFsc2U7XG4gICAgbGV0IHBhZENvbmZpcm1Ob3cgPSBmYWxzZTtcbiAgICBsZXQgcGFkTWVudURpcjogLTEgfCAwIHwgMSA9IDA7XG5cbiAgICBjb25zdCBwYWRzID0gbmF2aWdhdG9yLmdldEdhbWVwYWRzID8gbmF2aWdhdG9yLmdldEdhbWVwYWRzKCkgOiBbXTtcbiAgICBmb3IgKGNvbnN0IHBhZCBvZiBwYWRzKSB7XG4gICAgICBpZiAoIXBhZCkgY29udGludWU7XG4gICAgICBjb25zdCBheGlzWCA9IHBhZC5heGVzWzBdID8/IDA7XG4gICAgICBjb25zdCBkTGVmdCA9IHBhZC5idXR0b25zWzE0XT8ucHJlc3NlZCA/PyBmYWxzZTtcbiAgICAgIGNvbnN0IGRSaWdodCA9IHBhZC5idXR0b25zWzE1XT8ucHJlc3NlZCA/PyBmYWxzZTtcbiAgICAgIGxldCBwYWRBeGlzID0gMDtcbiAgICAgIGlmIChNYXRoLmFicyhheGlzWCkgPiAwLjE4KSBwYWRBeGlzID0gYXhpc1g7XG4gICAgICBpZiAoZExlZnQpIHBhZEF4aXMgPSAtMTtcbiAgICAgIGlmIChkUmlnaHQpIHBhZEF4aXMgPSAxO1xuXG4gICAgICBpZiAocGFkQXhpcyA8IC0wLjUpIHBhZE1lbnVEaXIgPSAtMTtcbiAgICAgIGVsc2UgaWYgKHBhZEF4aXMgPiAwLjUpIHBhZE1lbnVEaXIgPSAxO1xuXG4gICAgICBpZiAoTWF0aC5hYnMocGFkQXhpcykgPiAwLjAxKSB7XG4gICAgICAgIG1vdmVBeGlzID0gcGFkQXhpcztcbiAgICAgICAgdGhpcy5tb2RlID0gJ2dhbWVwYWQnO1xuICAgICAgICB0aGlzLnRhcmdldFdvcmxkWCA9IG51bGw7XG4gICAgICAgIHRoaXMub25HZXN0dXJlKCk7XG4gICAgICB9XG5cbiAgICAgIC8vIE5vcm1hbCBzd2luZzogQSAoMCksIFggKDIpLCBSQiAoNSksIFJUICg3KVxuICAgICAgaWYgKFxuICAgICAgICBwYWQuYnV0dG9uc1swXT8ucHJlc3NlZCB8fFxuICAgICAgICBwYWQuYnV0dG9uc1syXT8ucHJlc3NlZCB8fFxuICAgICAgICBwYWQuYnV0dG9uc1s1XT8ucHJlc3NlZCB8fFxuICAgICAgICBwYWQuYnV0dG9uc1s3XT8ucHJlc3NlZFxuICAgICAgKSB7XG4gICAgICAgIHBhZE5vcm1hbE5vdyA9IHRydWU7XG4gICAgICAgIHRoaXMubW9kZSA9ICdnYW1lcGFkJztcbiAgICAgICAgdGhpcy5vbkdlc3R1cmUoKTtcbiAgICAgIH1cbiAgICAgIC8vIFVwcGVyIGxvYiBzd2luZzogQiAoMSksIFkgKDMpLCBMQiAoNCksIExUICg2KVxuICAgICAgaWYgKFxuICAgICAgICBwYWQuYnV0dG9uc1sxXT8ucHJlc3NlZCB8fFxuICAgICAgICBwYWQuYnV0dG9uc1szXT8ucHJlc3NlZCB8fFxuICAgICAgICBwYWQuYnV0dG9uc1s0XT8ucHJlc3NlZCB8fFxuICAgICAgICBwYWQuYnV0dG9uc1s2XT8ucHJlc3NlZFxuICAgICAgKSB7XG4gICAgICAgIHBhZFVwcGVyTm93ID0gdHJ1ZTtcbiAgICAgICAgdGhpcy5tb2RlID0gJ2dhbWVwYWQnO1xuICAgICAgICB0aGlzLm9uR2VzdHVyZSgpO1xuICAgICAgfVxuICAgICAgaWYgKHBhZC5idXR0b25zWzBdPy5wcmVzc2VkIHx8IHBhZC5idXR0b25zWzldPy5wcmVzc2VkKSB7XG4gICAgICAgIHBhZENvbmZpcm1Ob3cgPSB0cnVlO1xuICAgICAgICB0aGlzLm1vZGUgPSAnZ2FtZXBhZCc7XG4gICAgICAgIHRoaXMub25HZXN0dXJlKCk7XG4gICAgICB9XG4gICAgfVxuXG4gICAgLy8gR2FtZXBhZCBwcmVzcy9yZWxlYXNlIGVkZ2UgZGV0ZWN0aW9uIGZvciBjaGFyZ2UgJiByZWxlYXNlXG4gICAgaWYgKHBhZE5vcm1hbE5vdyAmJiAhdGhpcy5wYWROb3JtYWxEb3duKSB7XG4gICAgICB0aGlzLnBhZE5vcm1hbERvd24gPSB0cnVlO1xuICAgICAgdGhpcy5hY3RpdmVIb2xkVHlwZSA9ICdub3JtYWwnO1xuICAgIH0gZWxzZSBpZiAoIXBhZE5vcm1hbE5vdyAmJiB0aGlzLnBhZE5vcm1hbERvd24pIHtcbiAgICAgIHRoaXMucGFkTm9ybWFsRG93biA9IGZhbHNlO1xuICAgICAgdGhpcy5yZWxlYXNlSG9sZCgnbm9ybWFsJyk7XG4gICAgfVxuXG4gICAgaWYgKHBhZFVwcGVyTm93ICYmICF0aGlzLnBhZFVwcGVyRG93bikge1xuICAgICAgdGhpcy5wYWRVcHBlckRvd24gPSB0cnVlO1xuICAgICAgdGhpcy5hY3RpdmVIb2xkVHlwZSA9ICd1cHBlcic7XG4gICAgfSBlbHNlIGlmICghcGFkVXBwZXJOb3cgJiYgdGhpcy5wYWRVcHBlckRvd24pIHtcbiAgICAgIHRoaXMucGFkVXBwZXJEb3duID0gZmFsc2U7XG4gICAgICB0aGlzLnJlbGVhc2VIb2xkKCd1cHBlcicpO1xuICAgIH1cblxuICAgIGlmIChwYWRDb25maXJtTm93ICYmICF0aGlzLnByZXZQYWRDb25maXJtKSB7XG4gICAgICB0aGlzLmNvbmZpcm1RdWV1ZWQgPSB0cnVlO1xuICAgIH1cbiAgICBpZiAocGFkTWVudURpciAhPT0gMCAmJiB0aGlzLnByZXZQYWRNZW51RGlyID09PSAwKSB7XG4gICAgICB0aGlzLm1lbnVEaXJRdWV1ZWQgPSBwYWRNZW51RGlyO1xuICAgIH1cbiAgICB0aGlzLnByZXZQYWRDb25maXJtID0gcGFkQ29uZmlybU5vdztcbiAgICB0aGlzLnByZXZQYWRNZW51RGlyID0gcGFkTWVudURpcjtcblxuICAgIC8vIEVuc3VyZSBhY3RpdmVIb2xkVHlwZSByZWZsZWN0cyBhY3R1YWwgaGVsZCBzdGF0ZVxuICAgIGlmICh0aGlzLmFjdGl2ZUhvbGRUeXBlICYmICF0aGlzLmlzVHlwZUhlbGQodGhpcy5hY3RpdmVIb2xkVHlwZSkpIHtcbiAgICAgIHRoaXMuYWN0aXZlSG9sZFR5cGUgPSBudWxsO1xuICAgIH1cblxuICAgIGNvbnN0IGZyYW1lOiBQbGF5ZXJJbnB1dEZyYW1lID0ge1xuICAgICAgbW92ZUF4aXM6IFBoYXNlci5NYXRoLkNsYW1wKG1vdmVBeGlzLCAtMSwgMSksXG4gICAgICB0YXJnZXRXb3JsZFg6IHRoaXMubW9kZSA9PT0gJ21vdXNlJyB8fCB0aGlzLm1vZGUgPT09ICd0b3VjaCcgPyB0aGlzLnRhcmdldFdvcmxkWCA6IG51bGwsXG4gICAgICBjaGFyZ2VIb2xkVHlwZTogdGhpcy5hY3RpdmVIb2xkVHlwZSxcbiAgICAgIHN3aW5nUmVsZWFzZVR5cGU6IHRoaXMucXVldWVkUmVsZWFzZVR5cGUsXG4gICAgICBjb25maXJtUHJlc3NlZDogdGhpcy5jb25maXJtUXVldWVkLFxuICAgICAgbWVudURpcjogdGhpcy5tZW51RGlyUXVldWVkLFxuICAgICAgbW9kZTogdGhpcy5tb2RlLFxuICAgIH07XG5cbiAgICB0aGlzLnF1ZXVlZFJlbGVhc2VUeXBlID0gbnVsbDtcbiAgICB0aGlzLmNvbmZpcm1RdWV1ZWQgPSBmYWxzZTtcbiAgICB0aGlzLm1lbnVEaXJRdWV1ZWQgPSAwO1xuICAgIHJldHVybiBmcmFtZTtcbiAgfVxuXG4gIGdldE1vZGUoKTogSW5wdXRNb2RlIHtcbiAgICByZXR1cm4gdGhpcy5tb2RlO1xuICB9XG5cbiAgcmVzZXRQb2ludGVyVGFyZ2V0KCk6IHZvaWQge1xuICAgIHRoaXMudGFyZ2V0V29ybGRYID0gbnVsbDtcbiAgfVxufVxuIiwgImltcG9ydCBQaGFzZXIgZnJvbSAncGhhc2VyJztcbmltcG9ydCB7IFNjcmliYmxlVHlwZSB9IGZyb20gJy4vdHlwZXMnO1xuXG5leHBvcnQgaW50ZXJmYWNlIFBvaW50MkQge1xuICB4OiBudW1iZXI7XG4gIHk6IG51bWJlcjtcbn1cblxuZXhwb3J0IGludGVyZmFjZSBTdHJva2VQYXRoIHtcbiAgcG9pbnRzOiBQb2ludDJEW107XG4gIHdpZHRoUmF0aW86IG51bWJlcjsgLy8gcmVsYXRpdmUgdG8gZmFjZVJhZGl1c1xufVxuXG4vKipcbiAqIEdlbmVyYXRlcyBub3JtYWxpemVkIHN0cm9rZSBwYXRocyBpbiBbLTEsIDFdIGZhY2Ugc3BhY2VcbiAqIHdoZXJlICgwLCAwKSBpcyB0aGUgY2VudGVyIG9mIHRoZSBjaGFyYWN0ZXIncyBmYWNlIChicmlkZ2Ugb2Ygbm9zZSAvIGJldHdlZW4gZXllcylcbiAqIGFuZCAxLjAgaXMgdGhlIGFwcHJveGltYXRlIGhhbGYtd2lkdGggb2YgdGhlIGZhY2UuXG4gKi9cbmZ1bmN0aW9uIGJ1aWxkU2NyaWJibGVQYXRocyh0eXBlOiBTY3JpYmJsZVR5cGUpOiBTdHJva2VQYXRoW10ge1xuICBjb25zdCBwYXRoczogU3Ryb2tlUGF0aFtdID0gW107XG5cbiAgaWYgKHR5cGUgPT09ICdjaGVla3MnKSB7XG4gICAgLy8gTGVmdCBhbmQgcmlnaHQgc3BpcmFsIHN3aXJscyBvbiBjaGVla3NcbiAgICBjb25zdCBjZW50ZXJzOiBQb2ludDJEW10gPSBbXG4gICAgICB7IHg6IC0wLjQ0LCB5OiAwLjI0IH0sXG4gICAgICB7IHg6IDAuNDQsIHk6IDAuMjQgfSxcbiAgICBdO1xuICAgIGZvciAoY29uc3QgYyBvZiBjZW50ZXJzKSB7XG4gICAgICBjb25zdCBwdHM6IFBvaW50MkRbXSA9IFtdO1xuICAgICAgY29uc3Qgc3RlcHMgPSAyODtcbiAgICAgIGZvciAobGV0IGkgPSAwOyBpIDw9IHN0ZXBzOyBpKyspIHtcbiAgICAgICAgY29uc3QgdCA9IGkgLyBzdGVwcztcbiAgICAgICAgY29uc3QgYW5nbGUgPSB0ICogTWF0aC5QSSAqIDQuNDtcbiAgICAgICAgY29uc3QgciA9IDAuMDMgKyB0ICogMC4xNjtcbiAgICAgICAgcHRzLnB1c2goe1xuICAgICAgICAgIHg6IGMueCArIE1hdGguY29zKGFuZ2xlKSAqIHIsXG4gICAgICAgICAgeTogYy55ICsgTWF0aC5zaW4oYW5nbGUpICogcixcbiAgICAgICAgfSk7XG4gICAgICB9XG4gICAgICBwYXRocy5wdXNoKHsgcG9pbnRzOiBwdHMsIHdpZHRoUmF0aW86IDAuMDY1IH0pO1xuICAgIH1cbiAgfSBlbHNlIGlmICh0eXBlID09PSAnbXVzdGFjaGUnKSB7XG4gICAgLy8gQ2xhc3NpYyBjdXJsZWQgaGFuZGxlYmFyIG11c3RhY2hlIHVuZGVyIG5vc2VcbiAgICBjb25zdCBsZWZ0UHRzOiBQb2ludDJEW10gPSBbXTtcbiAgICBjb25zdCByaWdodFB0czogUG9pbnQyRFtdID0gW107XG4gICAgY29uc3Qgc3RlcHMgPSAyMDtcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8PSBzdGVwczsgaSsrKSB7XG4gICAgICBjb25zdCB0ID0gaSAvIHN0ZXBzO1xuICAgICAgY29uc3QgeCA9IC0wLjAyIC0gdCAqIDAuNDQ7XG4gICAgICBjb25zdCBjdXJsID0gdCA+IDAuNzIgPyBNYXRoLnNpbigoKHQgLSAwLjcyKSAvIDAuMjgpICogTWF0aC5QSSkgKiAtMC4xNCA6IDA7XG4gICAgICBjb25zdCB5ID0gMC4zNCArIE1hdGguc2luKHQgKiBNYXRoLlBJICogMC44NSkgKiAwLjA3ICsgY3VybDtcbiAgICAgIGxlZnRQdHMucHVzaCh7IHgsIHkgfSk7XG4gICAgfVxuICAgIGZvciAobGV0IGkgPSAwOyBpIDw9IHN0ZXBzOyBpKyspIHtcbiAgICAgIGNvbnN0IHQgPSBpIC8gc3RlcHM7XG4gICAgICBjb25zdCB4ID0gMC4wMiArIHQgKiAwLjQ0O1xuICAgICAgY29uc3QgY3VybCA9IHQgPiAwLjcyID8gTWF0aC5zaW4oKCh0IC0gMC43MikgLyAwLjI4KSAqIE1hdGguUEkpICogLTAuMTQgOiAwO1xuICAgICAgY29uc3QgeSA9IDAuMzQgKyBNYXRoLnNpbih0ICogTWF0aC5QSSAqIDAuODUpICogMC4wNyArIGN1cmw7XG4gICAgICByaWdodFB0cy5wdXNoKHsgeCwgeSB9KTtcbiAgICB9XG4gICAgcGF0aHMucHVzaCh7IHBvaW50czogbGVmdFB0cywgd2lkdGhSYXRpbzogMC4wOTUgfSk7XG4gICAgcGF0aHMucHVzaCh7IHBvaW50czogcmlnaHRQdHMsIHdpZHRoUmF0aW86IDAuMDk1IH0pO1xuICB9IGVsc2UgaWYgKHR5cGUgPT09ICdnbGFzc2VzJykge1xuICAgIC8vIExlZnQgbGVucyBjaXJjbGUsIHJpZ2h0IGxlbnMgY2lyY2xlLCBhbmQgYnJpZGdlXG4gICAgY29uc3QgZXllWSA9IC0wLjAzO1xuICAgIGNvbnN0IGV5ZU9mZnNldFggPSAwLjMxO1xuICAgIGNvbnN0IHIgPSAwLjIzO1xuICAgIGZvciAoY29uc3QgZGlyIG9mIFstMSwgMV0pIHtcbiAgICAgIGNvbnN0IHB0czogUG9pbnQyRFtdID0gW107XG4gICAgICBjb25zdCBzdGVwcyA9IDI2O1xuICAgICAgZm9yIChsZXQgaSA9IDA7IGkgPD0gc3RlcHM7IGkrKykge1xuICAgICAgICBjb25zdCBhID0gKGkgLyBzdGVwcykgKiBNYXRoLlBJICogMjtcbiAgICAgICAgcHRzLnB1c2goe1xuICAgICAgICAgIHg6IGRpciAqIGV5ZU9mZnNldFggKyBNYXRoLmNvcyhhKSAqIHIsXG4gICAgICAgICAgeTogZXllWSArIE1hdGguc2luKGEpICogciAqIDAuOTIsXG4gICAgICAgIH0pO1xuICAgICAgfVxuICAgICAgcGF0aHMucHVzaCh7IHBvaW50czogcHRzLCB3aWR0aFJhdGlvOiAwLjA3IH0pO1xuICAgIH1cbiAgICAvLyBCcmlkZ2VcbiAgICBwYXRocy5wdXNoKHtcbiAgICAgIHBvaW50czogW1xuICAgICAgICB7IHg6IC0wLjA5LCB5OiBleWVZIC0gMC4wMSB9LFxuICAgICAgICB7IHg6IDAuMCwgeTogZXllWSAtIDAuMDQgfSxcbiAgICAgICAgeyB4OiAwLjA5LCB5OiBleWVZIC0gMC4wMSB9LFxuICAgICAgXSxcbiAgICAgIHdpZHRoUmF0aW86IDAuMDcsXG4gICAgfSk7XG4gIH0gZWxzZSBpZiAodHlwZSA9PT0gJ2V5ZWJyb3dzJykge1xuICAgIC8vIFN1cGVyIHRoaWNrIGh1bW9yb3VzIGNhbGxpZ3JhcGh5IGV5ZWJyb3dzXG4gICAgcGF0aHMucHVzaCh7XG4gICAgICBwb2ludHM6IFtcbiAgICAgICAgeyB4OiAtMC41MiwgeTogLTAuMjcgfSxcbiAgICAgICAgeyB4OiAtMC4zMiwgeTogLTAuMzUgfSxcbiAgICAgICAgeyB4OiAtMC4xMSwgeTogLTAuMjUgfSxcbiAgICAgIF0sXG4gICAgICB3aWR0aFJhdGlvOiAwLjEzLFxuICAgIH0pO1xuICAgIHBhdGhzLnB1c2goe1xuICAgICAgcG9pbnRzOiBbXG4gICAgICAgIHsgeDogMC4xMSwgeTogLTAuMjUgfSxcbiAgICAgICAgeyB4OiAwLjMyLCB5OiAtMC4zNSB9LFxuICAgICAgICB7IHg6IDAuNTIsIHk6IC0wLjI3IH0sXG4gICAgICBdLFxuICAgICAgd2lkdGhSYXRpbzogMC4xMyxcbiAgICB9KTtcbiAgfSBlbHNlIGlmICh0eXBlID09PSAneF9tYXJrJykge1xuICAgIC8vIEJvbGQgWCBtYXJrIG9uIGZvcmVoZWFkICsgcGxheWZ1bCBpbmsgZG90IG9uIGNoaW5cbiAgICBwYXRocy5wdXNoKHtcbiAgICAgIHBvaW50czogW1xuICAgICAgICB7IHg6IC0wLjIsIHk6IC0wLjY2IH0sXG4gICAgICAgIHsgeDogMC4wLCB5OiAtMC41MiB9LFxuICAgICAgICB7IHg6IDAuMiwgeTogLTAuMzggfSxcbiAgICAgIF0sXG4gICAgICB3aWR0aFJhdGlvOiAwLjExLFxuICAgIH0pO1xuICAgIHBhdGhzLnB1c2goe1xuICAgICAgcG9pbnRzOiBbXG4gICAgICAgIHsgeDogMC4yLCB5OiAtMC42NiB9LFxuICAgICAgICB7IHg6IDAuMCwgeTogLTAuNTIgfSxcbiAgICAgICAgeyB4OiAtMC4yLCB5OiAtMC4zOCB9LFxuICAgICAgXSxcbiAgICAgIHdpZHRoUmF0aW86IDAuMTEsXG4gICAgfSk7XG4gICAgLy8gQ29tZWRpYyBjaGluIGluayBzcG90XG4gICAgcGF0aHMucHVzaCh7XG4gICAgICBwb2ludHM6IFtcbiAgICAgICAgeyB4OiAtMC4wMywgeTogMC42NSB9LFxuICAgICAgICB7IHg6IDAuMDMsIHk6IDAuNjUgfSxcbiAgICAgIF0sXG4gICAgICB3aWR0aFJhdGlvOiAwLjExLFxuICAgIH0pO1xuICB9XG5cbiAgcmV0dXJuIHBhdGhzO1xufVxuXG5jb25zdCBQQVRIX0NBQ0hFID0gbmV3IE1hcDxTY3JpYmJsZVR5cGUsIFN0cm9rZVBhdGhbXT4oKTtcblxuZnVuY3Rpb24gZ2V0Q2FjaGVkUGF0aHModHlwZTogU2NyaWJibGVUeXBlKTogU3Ryb2tlUGF0aFtdIHtcbiAgbGV0IGNhY2hlZCA9IFBBVEhfQ0FDSEUuZ2V0KHR5cGUpO1xuICBpZiAoIWNhY2hlZCkge1xuICAgIGNhY2hlZCA9IGJ1aWxkU2NyaWJibGVQYXRocyh0eXBlKTtcbiAgICBQQVRIX0NBQ0hFLnNldCh0eXBlLCBjYWNoZWQpO1xuICB9XG4gIHJldHVybiBjYWNoZWQ7XG59XG5cbi8qKlxuICogRHJhd3MgYSBzaW5nbGUgc3VtaS1pbmsgc2NyaWJibGUgb250byBhIFBoYXNlciBHcmFwaGljcyBvYmplY3Qgd2l0aCBwcm9ncmVzcyBpbiBbMCwgMV0uXG4gKiBSZXR1cm5zIHRoZSB3b3JsZC9sb2NhbCBjb29yZGluYXRlcyBvZiB0aGUgYWN0aXZlIGJydXNoIHRpcCAoZm9yIGJydXNoIGFuaW1hdGlvbikuXG4gKi9cbmV4cG9ydCBmdW5jdGlvbiBkcmF3U2NyaWJibGUoXG4gIGc6IFBoYXNlci5HYW1lT2JqZWN0cy5HcmFwaGljcyxcbiAgdHlwZTogU2NyaWJibGVUeXBlLFxuICBjZW50ZXJYOiBudW1iZXIsXG4gIGNlbnRlclk6IG51bWJlcixcbiAgZmFjZVJhZGl1czogbnVtYmVyLFxuICBwcm9ncmVzcyA9IDEsXG4gIHN0cm9rZVNjYWxlID0gMVxuKTogUG9pbnQyRCB7XG4gIGNvbnN0IHBhdGhzID0gZ2V0Q2FjaGVkUGF0aHModHlwZSk7XG4gIGNvbnN0IGNsYW1wZWQgPSBQaGFzZXIuTWF0aC5DbGFtcChwcm9ncmVzcywgMCwgMSk7XG5cbiAgLy8gTWVhc3VyZSB0b3RhbCBzZWdtZW50IGNvdW50IGZvciBzbW9vdGggbXVsdGktc3Ryb2tlIHByb2dyZXNzaW9uXG4gIGxldCB0b3RhbFNlZ3MgPSAwO1xuICBmb3IgKGNvbnN0IHAgb2YgcGF0aHMpIHtcbiAgICB0b3RhbFNlZ3MgKz0gTWF0aC5tYXgoMSwgcC5wb2ludHMubGVuZ3RoIC0gMSk7XG4gIH1cblxuICBjb25zdCB0YXJnZXRTZWcgPSBjbGFtcGVkICogdG90YWxTZWdzO1xuICBsZXQgc2VnQWNjdW0gPSAwO1xuICBsZXQgdGlwOiBQb2ludDJEID0geyB4OiBjZW50ZXJYLCB5OiBjZW50ZXJZIH07XG5cbiAgZm9yIChjb25zdCBzdHJva2Ugb2YgcGF0aHMpIHtcbiAgICBjb25zdCBzZWdDb3VudCA9IE1hdGgubWF4KDEsIHN0cm9rZS5wb2ludHMubGVuZ3RoIC0gMSk7XG4gICAgY29uc3QgbG9jYWxQcm9ncmVzcyA9IFBoYXNlci5NYXRoLkNsYW1wKCh0YXJnZXRTZWcgLSBzZWdBY2N1bSkgLyBzZWdDb3VudCwgMCwgMSk7XG4gICAgc2VnQWNjdW0gKz0gc2VnQ291bnQ7XG5cbiAgICBpZiAobG9jYWxQcm9ncmVzcyA8PSAwKSBjb250aW51ZTtcblxuICAgIGNvbnN0IGxpbmVXaWR0aCA9IE1hdGgubWF4KDEuMiwgc3Ryb2tlLndpZHRoUmF0aW8gKiBmYWNlUmFkaXVzICogc3Ryb2tlU2NhbGUpO1xuICAgIC8vIFJpY2ggamV0LWJsYWNrIHN1bWkgaW5rIHdpdGggc3VidGxlIHdhcm0gY2hhcmNvYWwgZGVwdGhcbiAgICBnLmxpbmVTdHlsZShsaW5lV2lkdGgsIDB4MTYxMjE0LCAwLjk0KTtcblxuICAgIGNvbnN0IGV4YWN0SWR4ID0gbG9jYWxQcm9ncmVzcyAqIHNlZ0NvdW50O1xuICAgIGNvbnN0IGZ1bGxDb3VudCA9IE1hdGguZmxvb3IoZXhhY3RJZHgpO1xuICAgIGNvbnN0IGZyYWMgPSBleGFjdElkeCAtIGZ1bGxDb3VudDtcblxuICAgIGcuYmVnaW5QYXRoKCk7XG4gICAgY29uc3QgcDAgPSBzdHJva2UucG9pbnRzWzBdO1xuICAgIGNvbnN0IHN0YXJ0WCA9IGNlbnRlclggKyBwMC54ICogZmFjZVJhZGl1cztcbiAgICBjb25zdCBzdGFydFkgPSBjZW50ZXJZICsgcDAueSAqIGZhY2VSYWRpdXM7XG4gICAgZy5tb3ZlVG8oc3RhcnRYLCBzdGFydFkpO1xuICAgIHRpcCA9IHsgeDogc3RhcnRYLCB5OiBzdGFydFkgfTtcblxuICAgIGZvciAobGV0IGkgPSAxOyBpIDw9IGZ1bGxDb3VudCAmJiBpIDwgc3Ryb2tlLnBvaW50cy5sZW5ndGg7IGkrKykge1xuICAgICAgY29uc3QgcHggPSBjZW50ZXJYICsgc3Ryb2tlLnBvaW50c1tpXS54ICogZmFjZVJhZGl1cztcbiAgICAgIGNvbnN0IHB5ID0gY2VudGVyWSArIHN0cm9rZS5wb2ludHNbaV0ueSAqIGZhY2VSYWRpdXM7XG4gICAgICBnLmxpbmVUbyhweCwgcHkpO1xuICAgICAgdGlwID0geyB4OiBweCwgeTogcHkgfTtcbiAgICB9XG5cbiAgICBpZiAoZnJhYyA+IDAgJiYgZnVsbENvdW50ICsgMSA8IHN0cm9rZS5wb2ludHMubGVuZ3RoKSB7XG4gICAgICBjb25zdCBhID0gc3Ryb2tlLnBvaW50c1tmdWxsQ291bnRdO1xuICAgICAgY29uc3QgYiA9IHN0cm9rZS5wb2ludHNbZnVsbENvdW50ICsgMV07XG4gICAgICBjb25zdCBpeCA9IGNlbnRlclggKyBQaGFzZXIuTWF0aC5MaW5lYXIoYS54LCBiLngsIGZyYWMpICogZmFjZVJhZGl1cztcbiAgICAgIGNvbnN0IGl5ID0gY2VudGVyWSArIFBoYXNlci5NYXRoLkxpbmVhcihhLnksIGIueSwgZnJhYykgKiBmYWNlUmFkaXVzO1xuICAgICAgZy5saW5lVG8oaXgsIGl5KTtcbiAgICAgIHRpcCA9IHsgeDogaXgsIHk6IGl5IH07XG4gICAgfVxuXG4gICAgZy5zdHJva2VQYXRoKCk7XG5cbiAgICAvLyBSb3VuZCBicnVzaCBjYXBzIGF0IHN0YXJ0IGFuZCBhY3RpdmUgdGlwIHNvIHN0cm9rZXMgZmVlbCBwYWludGVkXG4gICAgZy5maWxsU3R5bGUoMHgxNjEyMTQsIDAuOTQpO1xuICAgIGcuZmlsbENpcmNsZShzdGFydFgsIHN0YXJ0WSwgbGluZVdpZHRoICogMC41KTtcbiAgICBnLmZpbGxDaXJjbGUodGlwLngsIHRpcC55LCBsaW5lV2lkdGggKiAwLjQ4KTtcbiAgfVxuXG4gIHJldHVybiB0aXA7XG59XG5cbi8qKlxuICogRHJhd3MgYSBsaXN0IG9mIGNvbXBsZXRlZCBzY3JpYmJsZXMgb250byBhIFBoYXNlciBHcmFwaGljcyBvYmplY3QuXG4gKi9cbmV4cG9ydCBmdW5jdGlvbiBkcmF3QWxsU2NyaWJibGVzKFxuICBnOiBQaGFzZXIuR2FtZU9iamVjdHMuR3JhcGhpY3MsXG4gIHNjcmliYmxlczogcmVhZG9ubHkgU2NyaWJibGVUeXBlW10sXG4gIGNlbnRlclg6IG51bWJlcixcbiAgY2VudGVyWTogbnVtYmVyLFxuICBmYWNlUmFkaXVzOiBudW1iZXIsXG4gIHN0cm9rZVNjYWxlID0gMVxuKTogdm9pZCB7XG4gIGZvciAoY29uc3QgcyBvZiBzY3JpYmJsZXMpIHtcbiAgICBkcmF3U2NyaWJibGUoZywgcywgY2VudGVyWCwgY2VudGVyWSwgZmFjZVJhZGl1cywgMSwgc3Ryb2tlU2NhbGUpO1xuICB9XG59XG4iLCAiZXhwb3J0IHR5cGUgR2FtZVNjcmVlbiA9ICd0aXRsZScgfCAncGxheWluZycgfCAncGVuYWx0eScgfCAnY2VsZWJyYXRpb24nIHwgJ2dhbWVvdmVyJztcbmV4cG9ydCB0eXBlIFNpZGUgPSAncGxheWVyJyB8ICdjcHUnO1xuZXhwb3J0IHR5cGUgSW5wdXRNb2RlID0gJ21vdXNlJyB8ICdrZXlib2FyZCcgfCAndG91Y2gnIHwgJ2dhbWVwYWQnO1xuZXhwb3J0IHR5cGUgSGl0UXVhbGl0eSA9ICdwZXJmZWN0JyB8ICdnb29kJztcbmV4cG9ydCB0eXBlIERpZmZpY3VsdHkgPSAnZWFzeScgfCAnbm9ybWFsJyB8ICdoYXJkJztcbmV4cG9ydCB0eXBlIFN3aW5nVHlwZSA9ICdub3JtYWwnIHwgJ3VwcGVyJztcblxuZXhwb3J0IHR5cGUgRm9ydHVuZVJhbmsgPSAnXHU1OTI3XHU1NDA5JyB8ICdcdTRFMkRcdTU0MDknIHwgJ1x1NUMwRlx1NTQwOScgfCAnXHU1NDA5JyB8ICdcdTY3MkJcdTU0MDknIHwgJ1x1NTkyN1x1NTFGNic7XG5cbmV4cG9ydCBpbnRlcmZhY2UgRGlmZmljdWx0eUNvbmZpZyB7XG4gIGlkOiBEaWZmaWN1bHR5O1xuICBsYWJlbDogc3RyaW5nO1xuICBkZXNjOiBzdHJpbmc7XG4gIGNwdUJhc2VTcGVlZDogbnVtYmVyO1xuICBjcHVSb3VuZFNwZWVkU3RlcDogbnVtYmVyO1xuICByZWFjdGlvbk1pbjogbnVtYmVyO1xuICByZWFjdGlvbk1heDogbnVtYmVyO1xuICBiYXNlTWlzc0NoYW5jZTogbnVtYmVyO1xuICBzbWFzaE1pc3NCb251czogbnVtYmVyO1xuICBsb2JNaXNzQm9udXM6IG51bWJlcjtcbiAgYWltSml0dGVyOiBudW1iZXI7XG4gIHNtYXNoUmF0ZTogbnVtYmVyO1xuICByZXR1cm5GbGlnaHRNdWx0OiBudW1iZXI7XG59XG5cbmV4cG9ydCBjb25zdCBESUZGSUNVTFRZX0NPTkZJR1M6IFJlY29yZDxEaWZmaWN1bHR5LCBEaWZmaWN1bHR5Q29uZmlnPiA9IHtcbiAgZWFzeToge1xuICAgIGlkOiAnZWFzeScsXG4gICAgbGFiZWw6ICdcdTMwNEJcdTMwOTNcdTMwNUZcdTMwOTMnLFxuICAgIGRlc2M6ICdcdTMwNkVcdTMwOTNcdTMwNzNcdTMwOEFcdTMwRTlcdTMwRUFcdTMwRkNcdTU0MTFcdTMwNTEnLFxuICAgIGNwdUJhc2VTcGVlZDogMzYwLFxuICAgIGNwdVJvdW5kU3BlZWRTdGVwOiAyMCxcbiAgICByZWFjdGlvbk1pbjogMC4xNixcbiAgICByZWFjdGlvbk1heDogMC4zMCxcbiAgICBiYXNlTWlzc0NoYW5jZTogMC4yMixcbiAgICBzbWFzaE1pc3NCb251czogMC4zMixcbiAgICBsb2JNaXNzQm9udXM6IDAuMTgsXG4gICAgYWltSml0dGVyOiA0NixcbiAgICBzbWFzaFJhdGU6IDAuMTIsXG4gICAgcmV0dXJuRmxpZ2h0TXVsdDogMS4xMixcbiAgfSxcbiAgbm9ybWFsOiB7XG4gICAgaWQ6ICdub3JtYWwnLFxuICAgIGxhYmVsOiAnXHUzMDc1XHUzMDY0XHUzMDQ2JyxcbiAgICBkZXNjOiAnXHUzMDdCXHUzMDY5XHUzMDg4XHUzMDQ0XHU3NzFGXHU1MjYzXHU1MkREXHU4Q0EwJyxcbiAgICBjcHVCYXNlU3BlZWQ6IDQ5MCxcbiAgICBjcHVSb3VuZFNwZWVkU3RlcDogMzIsXG4gICAgcmVhY3Rpb25NaW46IDAuMDgsXG4gICAgcmVhY3Rpb25NYXg6IDAuMTksXG4gICAgYmFzZU1pc3NDaGFuY2U6IDAuMDksXG4gICAgc21hc2hNaXNzQm9udXM6IDAuMjQsXG4gICAgbG9iTWlzc0JvbnVzOiAwLjE1LFxuICAgIGFpbUppdHRlcjogMjgsXG4gICAgc21hc2hSYXRlOiAwLjM0LFxuICAgIHJldHVybkZsaWdodE11bHQ6IDEuMCxcbiAgfSxcbiAgaGFyZDoge1xuICAgIGlkOiAnaGFyZCcsXG4gICAgbGFiZWw6ICdcdTMwODBcdTMwNUFcdTMwNEJcdTMwNTdcdTMwNDQnLFxuICAgIGRlc2M6ICdcdTYyNEJcdTMwNTRcdTMwOEZcdTMwNDRcdTkwNTRcdTRFQkFcdTMwNTlcdTMwN0ZcdTMwOEMnLFxuICAgIGNwdUJhc2VTcGVlZDogNjQwLFxuICAgIGNwdVJvdW5kU3BlZWRTdGVwOiA0MixcbiAgICByZWFjdGlvbk1pbjogMC4wMixcbiAgICByZWFjdGlvbk1heDogMC4wOSxcbiAgICBiYXNlTWlzc0NoYW5jZTogMC4wMyxcbiAgICBzbWFzaE1pc3NCb251czogMC4xNixcbiAgICBsb2JNaXNzQm9udXM6IDAuMTIsXG4gICAgYWltSml0dGVyOiAxNCxcbiAgICBzbWFzaFJhdGU6IDAuNjAsXG4gICAgcmV0dXJuRmxpZ2h0TXVsdDogMC44OSxcbiAgfSxcbn07XG5cbmV4cG9ydCBjb25zdCBESUZGSUNVTFRZX09SREVSOiByZWFkb25seSBEaWZmaWN1bHR5W10gPSBbJ2Vhc3knLCAnbm9ybWFsJywgJ2hhcmQnXSBhcyBjb25zdDtcblxuZXhwb3J0IHR5cGUgU2NyaWJibGVUeXBlID1cbiAgfCAnY2hlZWtzJ1xuICB8ICdtdXN0YWNoZSdcbiAgfCAnZ2xhc3NlcydcbiAgfCAnZXllYnJvd3MnXG4gIHwgJ3hfbWFyayc7XG5cbmV4cG9ydCBpbnRlcmZhY2UgU2NyaWJibGVJbmZvIHtcbiAgdHlwZTogU2NyaWJibGVUeXBlO1xuICBsYWJlbDogc3RyaW5nO1xufVxuXG5leHBvcnQgY29uc3QgU0NSSUJCTEVfQ0FUQUxPRzogcmVhZG9ubHkgU2NyaWJibGVJbmZvW10gPSBbXG4gIHsgdHlwZTogJ2NoZWVrcycsIGxhYmVsOiAnXHUzMDdCXHUzMDYzXHUzMDdBXHUzMDUwXHUzMDhCXHUzMDUwXHUzMDhCJyB9LFxuICB7IHR5cGU6ICdtdXN0YWNoZScsIGxhYmVsOiAnXHUzMDRGXHUzMDhCXHUzMDhBXHUzMDkzXHUzMEQyXHUzMEIyJyB9LFxuICB7IHR5cGU6ICdnbGFzc2VzJywgbGFiZWw6ICdcdTMwN0VcdTMwOEJcdTMwRTFcdTMwQUNcdTMwQ0QnIH0sXG4gIHsgdHlwZTogJ2V5ZWJyb3dzJywgbGFiZWw6ICdcdTMwNTJcdTMwNThcdTMwNTJcdTMwNThcdTU5MkFcdTMwN0VcdTMwODYnIH0sXG4gIHsgdHlwZTogJ3hfbWFyaycsIGxhYmVsOiAnXHUzMDRBXHUzMDY3XHUzMDUzXHUzMDZCXHUzMDBDXHUwMEQ3XHUzMDBEXHU1MzcwJyB9LFxuXSBhcyBjb25zdDtcblxuZXhwb3J0IGludGVyZmFjZSBHYW1lU3RhdGVTbmFwc2hvdCB7XG4gIHNjcmVlbjogR2FtZVNjcmVlbjtcbiAgZGlmZmljdWx0eTogRGlmZmljdWx0eTtcbiAgc2NvcmU6IG51bWJlcjtcbiAgY3B1U2NvcmU6IG51bWJlcjtcbiAgcm91bmQ6IG51bWJlcjtcbiAgbWF4Um91bmRzOiBudW1iZXI7XG4gIHJhbGx5OiBudW1iZXI7XG4gIGxpdmVzOiBudW1iZXI7XG4gIGNhbWVyYVg6IG51bWJlcjtcbiAgaW5wdXRNb2RlOiBJbnB1dE1vZGU7XG4gIGZvcnR1bmVSYW5rOiBGb3J0dW5lUmFuaztcbiAgcGxheWVyU2NyaWJibGVzOiBTY3JpYmJsZVR5cGVbXTtcbiAgY3B1U2NyaWJibGVzOiBTY3JpYmJsZVR5cGVbXTtcbiAgcGxheWVyOiB7XG4gICAgeDogbnVtYmVyO1xuICAgIHk6IG51bWJlcjtcbiAgICBzd2luZ2luZzogYm9vbGVhbjtcbiAgICBzd2luZ1R5cGU6IFN3aW5nVHlwZTtcbiAgICBjaGFyZ2luZzogYm9vbGVhbjtcbiAgICBjaGFyZ2VSYXRpbzogbnVtYmVyO1xuICB9O1xuICBjcHU6IHsgeDogbnVtYmVyOyB5OiBudW1iZXI7IHN3aW5naW5nOiBib29sZWFuIH07XG4gIGhhbmU6IHsgeDogbnVtYmVyOyB5OiBudW1iZXI7IHZ4OiBudW1iZXI7IHZ5OiBudW1iZXI7IGFjdGl2ZTogYm9vbGVhbiB9O1xufVxuXG5leHBvcnQgaW50ZXJmYWNlIEdhbWVIYW5kbGUge1xuICBzdGF0ZTogR2FtZVN0YXRlU25hcHNob3Q7XG4gIHNpbShzZWNvbmRzOiBudW1iZXIpOiB2b2lkO1xuICBwYXVzZSgpOiB2b2lkO1xuICByZXN1bWUoKTogdm9pZDtcbiAgc3RhcnRNYXRjaCgpOiB2b2lkO1xuICBzZXREaWZmaWN1bHR5PyhkaWZmOiBEaWZmaWN1bHR5KTogdm9pZDtcbiAgZm9yY2VSb3VuZEVuZD8obG9zZXI6IFNpZGUpOiB2b2lkO1xuICBmb3JjZU1hdGNoRW5kPyhwbGF5ZXJXaW5zOiBudW1iZXIpOiB2b2lkO1xufVxuXG5kZWNsYXJlIGdsb2JhbCB7XG4gIGludGVyZmFjZSBXaW5kb3cge1xuICAgIGdhbWU/OiBHYW1lSGFuZGxlO1xuICB9XG59XG4iXSwKICAibWFwcGluZ3MiOiAiOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7OztBQUFBO0FBQUE7QUFBQSxhQUFPLFVBQVUsV0FBVztBQUFBO0FBQUE7OztBQ0E1QixNQUFBQSxpQkFBbUI7OztBQzREbkIsTUFBTSwwQkFBMEI7QUFHaEMsTUFBTSxtQkFBbUIsb0JBQUksUUFBMkI7QUFFeEQsV0FBUyxnQkFBOEM7QUFDckQsV0FBUSxXQUErQztBQUFBLEVBQ3pEO0FBRUEsV0FBUyxnQkFDUCxTQUNBLElBQ1k7QUFDWixRQUFJLGlCQUFpQixJQUFJLE9BQU8sR0FBRztBQUNqQyxhQUFPLFFBQVEsT0FBTyxJQUFJLE1BQU0sd0JBQXdCLENBQUM7QUFBQSxJQUMzRDtBQUNBLFdBQU8sSUFBSSxRQUFXLENBQUMsU0FBUyxXQUFXO0FBQ3pDLFVBQUksVUFBVTtBQUNkLFlBQU0sUUFBUSxXQUFXLE1BQU07QUFDN0IsWUFBSSxRQUFTO0FBQ2Isa0JBQVU7QUFDVix5QkFBaUIsSUFBSSxPQUFPO0FBQzVCLGdCQUFRO0FBQUEsVUFDTjtBQUFBLFFBQ0Y7QUFDQSxlQUFPLElBQUksTUFBTSx3QkFBd0IsQ0FBQztBQUFBLE1BQzVDLEdBQUcsdUJBQXVCO0FBRTFCLGNBQVEsUUFBUSxFQUNiLEtBQUssRUFBRSxFQUNQO0FBQUEsUUFDQyxDQUFDLFVBQVU7QUFDVCx1QkFBYSxLQUFLO0FBQ2xCLGNBQUksQ0FBQyxTQUFTO0FBQ1osc0JBQVU7QUFDVixvQkFBUSxLQUFLO0FBQUEsVUFDZjtBQUFBLFFBQ0Y7QUFBQSxRQUNBLENBQUMsUUFBUTtBQUNQLHVCQUFhLEtBQUs7QUFDbEIsY0FBSSxDQUFDLFNBQVM7QUFDWixzQkFBVTtBQUNWLG1CQUFPLEdBQUc7QUFBQSxVQUNaO0FBQUEsUUFDRjtBQUFBLE1BQ0Y7QUFBQSxJQUNKLENBQUM7QUFBQSxFQUNIO0FBRUEsV0FBUyxpQkFBb0IsS0FBYSxjQUFvQjtBQUM1RCxRQUFJO0FBQ0YsWUFBTSxNQUFNLFdBQVcsY0FBYyxRQUFRLEdBQUc7QUFDaEQsVUFBSSxRQUFRLFFBQVEsUUFBUSxPQUFXLFFBQU87QUFDOUMsYUFBTyxLQUFLLE1BQU0sR0FBRztBQUFBLElBQ3ZCLFFBQVE7QUFDTixhQUFPO0FBQUEsSUFDVDtBQUFBLEVBQ0Y7QUFFQSxXQUFTLGtCQUFrQixLQUFhLE9BQXNCO0FBQzVELFFBQUk7QUFDRixVQUFJLFVBQVUsUUFBVztBQUN2QixtQkFBVyxjQUFjLFdBQVcsR0FBRztBQUN2QztBQUFBLE1BQ0Y7QUFDQSxZQUFNLGFBQWEsS0FBSyxVQUFVLEtBQUs7QUFDdkMsVUFBSSxlQUFlLFFBQVc7QUFDNUIsbUJBQVcsY0FBYyxRQUFRLEtBQUssVUFBVTtBQUFBLE1BQ2xEO0FBQUEsSUFDRixRQUFRO0FBQUEsSUFFUjtBQUFBLEVBQ0Y7QUFNQSxpQkFBc0IsVUFBYSxLQUFhLGNBQTZCO0FBQzNFLFVBQU0sVUFBVSxjQUFjLEdBQUc7QUFDakMsUUFBSSxTQUFTLEtBQUs7QUFDaEIsVUFBSTtBQUNGLGNBQU0sUUFBUSxNQUFNO0FBQUEsVUFBZ0I7QUFBQSxVQUFTLE1BQzNDLFFBQVEsSUFBTyxLQUFLLFlBQVk7QUFBQSxRQUNsQztBQUNBLGVBQU8sVUFBVSxRQUFRLFVBQVUsU0FBWSxlQUFlO0FBQUEsTUFDaEUsUUFBUTtBQUFBLE1BRVI7QUFBQSxJQUNGO0FBQ0EsV0FBTyxpQkFBaUIsS0FBSyxZQUFZO0FBQUEsRUFDM0M7QUFNQSxpQkFBc0IsVUFBYSxLQUFhLE9BQXNCO0FBQ3BFLFVBQU0sVUFBVSxjQUFjLEdBQUc7QUFDakMsUUFBSSxTQUFTLEtBQUs7QUFDaEIsVUFBSTtBQUNGLGVBQU8sTUFBTSxnQkFBZ0IsU0FBUyxNQUFNLFFBQVEsSUFBSSxLQUFLLEtBQUssQ0FBQztBQUFBLE1BQ3JFLFFBQVE7QUFBQSxNQUVSO0FBQUEsSUFDRjtBQUNBLHNCQUFrQixLQUFLLEtBQUs7QUFDNUIsV0FBTztBQUFBLEVBQ1Q7OztBQ3hGQSxXQUFTLFFBQVEsR0FBbUI7QUFDbEMsV0FBTyxPQUFPLFNBQVMsQ0FBQyxJQUFJLEtBQUssSUFBSSxHQUFHLEtBQUssSUFBSSxHQUFHLENBQUMsQ0FBQyxJQUFJO0FBQUEsRUFDNUQ7QUFFQSxpQkFBZSxjQUFjLEtBQXNDO0FBQ2pFLFVBQU0sTUFBTSxNQUFNLFVBQTBCLEtBQUssSUFBSTtBQUNyRCxXQUFPLE9BQU8sUUFBUSxZQUFZLE1BQU07QUFBQSxFQUMxQztBQUVBLFdBQVMsZUFBZSxLQUFhLE9BQXNCO0FBQ3pELFNBQUssVUFBVSxLQUFLLEtBQUs7QUFBQSxFQUMzQjtBQUdPLFdBQVMsWUFBWSxVQUF3QixDQUFDLEdBQWlCO0FBQ3BFLFFBQUksWUFBWSxRQUFRLFFBQVEsYUFBYSxHQUFHO0FBQ2hELFFBQUksWUFBWSxRQUFRLFFBQVEsYUFBYSxHQUFHO0FBQ2hELFFBQUksUUFBUSxRQUFRLFFBQVEsU0FBUyxLQUFLO0FBQzFDLFVBQU0saUJBQWlCLFFBQVE7QUFDL0IsVUFBTSxxQkFBcUIsS0FBSyxJQUFJLEdBQUcsUUFBUSxzQkFBc0IsRUFBRTtBQUN2RSxVQUFNLE1BQU0sUUFBUSxRQUFRLE1BQU0sWUFBWSxJQUFJO0FBRWxELFFBQUksTUFBMkI7QUFDL0IsUUFBSSxhQUE4QjtBQUNsQyxRQUFJLFVBQTJCO0FBQy9CLFFBQUksVUFBMkI7QUFDL0IsUUFBSSxXQUFXO0FBQ2YsUUFBSSxvQkFBb0I7QUFFeEIsVUFBTSxXQUFXLG9CQUFJLElBQXlCO0FBQzlDLFVBQU0sVUFBVSxvQkFBSSxJQUF5QjtBQUM3QyxVQUFNLGVBQWUsb0JBQUksSUFBMkI7QUFDcEQsVUFBTSxpQkFBaUIsb0JBQUksSUFBWTtBQUN2QyxVQUFNLGlCQUFpQixvQkFBSSxJQUF5QztBQUNwRSxVQUFNLFlBQVksb0JBQUksSUFBb0I7QUFFMUMsUUFBSSxhQUlPO0FBQ1gsUUFBSSxhQUF5RDtBQUM3RCxRQUFJLGdCQUErQjtBQUNuQyxRQUFJLGdCQUFnQjtBQUVwQixRQUFJLGdCQUFnQjtBQUNsQixXQUFLLGNBQWMsY0FBYyxFQUFFLEtBQUssQ0FBQyxVQUFVO0FBQ2pELFlBQUksQ0FBQyxZQUFZLENBQUMscUJBQXFCLFVBQVUsTUFBTTtBQUNyRCxrQkFBUTtBQUNSLG9CQUFVO0FBQUEsUUFDWjtBQUFBLE1BQ0YsQ0FBQztBQUFBLElBQ0g7QUFFQSxhQUFTLFlBQWtCO0FBQ3pCLFVBQUksV0FBWSxZQUFXLEtBQUssUUFBUSxRQUFRLElBQUk7QUFDcEQsVUFBSSxRQUFTLFNBQVEsS0FBSyxRQUFRO0FBQ2xDLFVBQUksUUFBUyxTQUFRLEtBQUssUUFBUTtBQUFBLElBQ3BDO0FBRUEsYUFBUyxnQkFBcUM7QUFDNUMsVUFBSSxTQUFVLFFBQU87QUFDckIsVUFBSSxJQUFLLFFBQU87QUFDaEIsWUFBTSxPQUNKLFFBQVEsa0JBQ1AsTUFBTTtBQUNMLGNBQU0sV0FDSixXQUFXLGdCQUNWLFdBQ0U7QUFDTCxZQUFJLENBQUMsU0FBVSxPQUFNLElBQUksTUFBTSwwQkFBMEI7QUFDekQsZUFBTyxJQUFJLFNBQVM7QUFBQSxNQUN0QjtBQUNGLFVBQUk7QUFDRixjQUFNLEtBQUs7QUFDWCxxQkFBYSxJQUFJLFdBQVc7QUFDNUIsa0JBQVUsSUFBSSxXQUFXO0FBQ3pCLGtCQUFVLElBQUksV0FBVztBQUN6QixnQkFBUSxRQUFRLFVBQVU7QUFDMUIsZ0JBQVEsUUFBUSxVQUFVO0FBQzFCLG1CQUFXLFFBQVEsSUFBSSxXQUFXO0FBQ2xDLGtCQUFVO0FBQ1YsZUFBTztBQUFBLE1BQ1QsUUFBUTtBQUNOLGNBQU07QUFDTixlQUFPO0FBQUEsTUFDVDtBQUFBLElBQ0Y7QUFFQSxtQkFBZSxXQUFXLEtBQWdEO0FBQ3hFLFVBQUk7QUFFRixjQUFNLE1BQU0sTUFBTSxNQUFNLE9BQU8sR0FBRyxDQUFDO0FBQ25DLFlBQUksQ0FBQyxJQUFJLEdBQUksUUFBTztBQUNwQixlQUFPLE1BQU0sSUFBSSxZQUFZO0FBQUEsTUFDL0IsUUFBUTtBQUNOLGVBQU87QUFBQSxNQUNUO0FBQUEsSUFDRjtBQUVBLG1CQUFlLGNBQWMsVUFBK0M7QUFDMUUsVUFBSSxTQUFVLFFBQU87QUFDckIsWUFBTSxTQUFTLFFBQVEsSUFBSSxRQUFRO0FBQ25DLFVBQUksT0FBUSxRQUFPO0FBQ25CLFlBQU0sV0FBVyxlQUFlLElBQUksUUFBUTtBQUM1QyxVQUFJLFNBQVUsUUFBTztBQUVyQixZQUFNLFFBQVEsWUFBWTtBQUN4QixZQUFJO0FBQ0YsZ0JBQU0sY0FBYyxhQUFhLElBQUksUUFBUTtBQUM3QyxjQUFJLGFBQWE7QUFDZixrQkFBTTtBQUNOLGdCQUFJLFNBQVUsUUFBTztBQUNyQixrQkFBTSxZQUFZLFFBQVEsSUFBSSxRQUFRO0FBQ3RDLGdCQUFJLFVBQVcsUUFBTztBQUFBLFVBQ3hCO0FBQ0EsZ0JBQU0sV0FBVyxjQUFjO0FBQy9CLGNBQUksQ0FBQyxTQUFVLFFBQU87QUFDdEIsY0FBSSxRQUFRLFNBQVMsSUFBSSxRQUFRO0FBQ2pDLGNBQUksQ0FBQyxPQUFPO0FBQ1YsZ0JBQUksZUFBZSxJQUFJLFFBQVEsRUFBRyxRQUFPO0FBQ3pDLGtCQUFNLFVBQVUsTUFBTSxXQUFXLFFBQVE7QUFDekMsZ0JBQUksQ0FBQyxXQUFXLFNBQVUsUUFBTztBQUNqQyxvQkFBUTtBQUFBLFVBQ1Y7QUFFQSxnQkFBTSxNQUFNLE1BQU0sU0FBUyxnQkFBZ0IsTUFBTSxNQUFNLENBQUMsQ0FBQztBQUN6RCxjQUFJLFNBQVUsUUFBTztBQUNyQixtQkFBUyxPQUFPLFFBQVE7QUFDeEIsa0JBQVEsSUFBSSxVQUFVLEdBQUc7QUFDekIsaUJBQU87QUFBQSxRQUNULFFBQVE7QUFDTixtQkFBUyxPQUFPLFFBQVE7QUFDeEIsaUJBQU87QUFBQSxRQUNULFVBQUU7QUFDQSx5QkFBZSxPQUFPLFFBQVE7QUFBQSxRQUNoQztBQUFBLE1BQ0YsR0FBRztBQUNILHFCQUFlLElBQUksVUFBVSxJQUFJO0FBQ2pDLGFBQU87QUFBQSxJQUNUO0FBRUEsYUFBUyxRQUFRLFNBQVMsR0FBUztBQUNqQztBQUNBLG1CQUFhO0FBQ2Isc0JBQWdCO0FBQ2hCLFVBQUksQ0FBQyxXQUFZO0FBQ2pCLFlBQU0sU0FBUztBQUNmLG1CQUFhO0FBQ2IsVUFBSTtBQUNGLFlBQUksU0FBUyxLQUFLLE9BQU8sT0FBTyxLQUFLLEtBQUsseUJBQXlCO0FBQ2pFLGdCQUFNLElBQUksSUFBSTtBQUNkLGlCQUFPLEtBQUssS0FBSyx3QkFBd0IsQ0FBQztBQUMxQyxpQkFBTyxLQUFLLEtBQUssaUJBQWlCLE9BQU8sS0FBSyxLQUFLLE9BQU8sQ0FBQztBQUMzRCxpQkFBTyxLQUFLLEtBQUssd0JBQXdCLEdBQUcsSUFBSSxTQUFTLEdBQUk7QUFDN0QsaUJBQU8sT0FBTyxLQUFLLElBQUksU0FBUyxHQUFJO0FBQUEsUUFDdEMsT0FBTztBQUNMLGlCQUFPLE9BQU8sS0FBSztBQUFBLFFBQ3JCO0FBQUEsTUFDRixRQUFRO0FBQUEsTUFFUjtBQUFBLElBQ0Y7QUFFQSxhQUFTLFlBQVksS0FBYSxNQUFzQixLQUFtQjtBQUN6RSxzQkFBZ0I7QUFDaEIsV0FBSyxjQUFjLEdBQUcsRUFBRSxLQUFLLENBQUMsV0FBVztBQUN2QyxZQUFJLFFBQVEsaUJBQWlCLGtCQUFrQixLQUFLO0FBQ2xELDBCQUFnQjtBQUFBLFFBQ2xCO0FBQ0EsWUFBSSxZQUFZLFFBQVEsaUJBQWlCLENBQUMsVUFBVSxDQUFDLE9BQU8sQ0FBQyxTQUFTO0FBQ3BFO0FBQUEsUUFDRjtBQUNBLFlBQUksSUFBSSxVQUFVLGFBQWE7QUFDN0IsdUJBQWEsRUFBQyxLQUFLLEtBQUk7QUFDdkI7QUFBQSxRQUNGO0FBQ0EsY0FBTSxTQUFTLElBQUksbUJBQW1CO0FBQ3RDLGNBQU0sT0FBTyxJQUFJLFdBQVc7QUFDNUIsY0FBTSxZQUFZLFFBQVEsS0FBSyxVQUFVLENBQUM7QUFDMUMsZUFBTyxTQUFTO0FBQ2hCLGVBQU8sT0FBTyxLQUFLLFFBQVE7QUFDM0IsZUFBTyxRQUFRLElBQUk7QUFDbkIsYUFBSyxRQUFRLE9BQU87QUFDcEIsY0FBTSxTQUFTLEtBQUssSUFBSSxHQUFHLEtBQUssVUFBVSxDQUFDO0FBQzNDLFlBQUksU0FBUyxLQUFLLEtBQUssS0FBSyx5QkFBeUI7QUFDbkQsZ0JBQU0sSUFBSSxJQUFJO0FBQ2QsZUFBSyxLQUFLLGlCQUFpQixHQUFHLENBQUM7QUFDL0IsZUFBSyxLQUFLLHdCQUF3QixXQUFXLElBQUksU0FBUyxHQUFJO0FBQUEsUUFDaEUsT0FBTztBQUNMLGVBQUssS0FBSyxRQUFRO0FBQUEsUUFDcEI7QUFDQSxlQUFPLFVBQVUsTUFBTTtBQUNyQixjQUFJLFlBQVksV0FBVyxRQUFRO0FBQ2pDLHlCQUFhO0FBQUEsVUFDZjtBQUFBLFFBQ0Y7QUFDQSxlQUFPLE1BQU07QUFDYixxQkFBYSxFQUFDLEtBQUssUUFBUSxLQUFJO0FBQUEsTUFDakMsQ0FBQztBQUFBLElBQ0g7QUFFQSxhQUFTLFFBQVEsVUFBa0IsT0FBdUIsQ0FBQyxHQUFTO0FBQ2xFLFVBQUksU0FBVTtBQUNkLFVBQUksWUFBWSxRQUFRLFlBQVksa0JBQWtCLFNBQVU7QUFDaEUsY0FBUSxLQUFLLFVBQVUsQ0FBQztBQUN4QixZQUFNLE1BQU0sRUFBRTtBQUNkLFlBQU0sV0FBVyxjQUFjO0FBQy9CLFVBQUksQ0FBQyxZQUFZLFNBQVMsVUFBVSxhQUFhO0FBQy9DLHFCQUFhLEVBQUMsS0FBSyxVQUFVLEtBQUk7QUFDakM7QUFBQSxNQUNGO0FBQ0Esa0JBQVksVUFBVSxNQUFNLEdBQUc7QUFBQSxJQUNqQztBQUVBLG1CQUFlLFNBQXdCO0FBQ3JDLFVBQUksU0FBVTtBQUNkLFlBQU0sV0FBVyxjQUFjO0FBQy9CLFVBQUksQ0FBQyxTQUFVO0FBQ2YsVUFBSSxTQUFTLFVBQVUsYUFBYTtBQUNsQyxZQUFJO0FBQ0YsZ0JBQU0sU0FBUyxPQUFPO0FBQUEsUUFDeEIsUUFBUTtBQUNOO0FBQUEsUUFDRjtBQUFBLE1BQ0Y7QUFDQSxVQUFJLFNBQVMsVUFBVSxXQUFXO0FBQ2hDLGNBQU0sTUFBTTtBQUNaLFlBQUksY0FBYyxDQUFDLFVBQVU7QUFDM0IsZ0JBQU0sRUFBQyxLQUFLLEtBQUksSUFBSTtBQUNwQix1QkFBYTtBQUNiLHNCQUFZLEtBQUssTUFBTSxhQUFhO0FBQUEsUUFDdEM7QUFBQSxNQUNGO0FBQUEsSUFDRjtBQUVBLFVBQU0sUUFBUSxJQUFJLGdCQUFnQjtBQUNsQyxVQUFNLE1BQU8sV0FBaUM7QUFDOUMsUUFBSSxLQUFLLGtCQUFrQjtBQUN6QixZQUFNLFlBQVksTUFBTTtBQUN0QixhQUFLLE9BQU87QUFBQSxNQUNkO0FBQ0EsVUFBSSxpQkFBaUIsZUFBZSxXQUFXLEVBQUMsUUFBUSxNQUFNLE9BQU0sQ0FBQztBQUNyRSxVQUFJLGlCQUFpQixXQUFXLFdBQVcsRUFBQyxRQUFRLE1BQU0sT0FBTSxDQUFDO0FBQUEsSUFDbkU7QUFFQSxXQUFPO0FBQUEsTUFDTCxJQUFJLFVBQVU7QUFDWixlQUFPO0FBQUEsTUFDVDtBQUFBLE1BQ0EsSUFBSSxVQUFVO0FBQ1osZUFBTztBQUFBLE1BQ1Q7QUFBQSxNQUNBLElBQUksVUFBVTtBQUNaLGVBQU87QUFBQSxNQUNUO0FBQUEsTUFDQTtBQUFBLE1BQ0EsTUFBTSxLQUFLLFFBQVE7QUFDakIsWUFBSSxTQUFVLFFBQU8sRUFBQyxRQUFRLENBQUMsR0FBRyxRQUFRLE9BQU8sS0FBSyxNQUFNLEVBQUM7QUFDN0QsY0FBTSxTQUFtQixDQUFDO0FBQzFCLGNBQU0sU0FBbUIsQ0FBQztBQUMxQixjQUFNLFFBQVE7QUFBQSxVQUNaLE9BQU8sUUFBUSxNQUFNLEVBQUUsSUFBSSxDQUFDLENBQUMsS0FBSyxHQUFHLE1BQU07QUFDekMsMkJBQWUsSUFBSSxHQUFHO0FBQ3RCLGtCQUFNLFFBQVEsWUFBWTtBQUN4QixvQkFBTSxRQUFRLE1BQU0sV0FBVyxHQUFHO0FBQ2xDLGtCQUFJLENBQUMsU0FBUyxVQUFVO0FBQ3RCLHVCQUFPLEtBQUssR0FBRztBQUNmO0FBQUEsY0FDRjtBQUNBLGtCQUFJLEtBQUs7QUFDUCxvQkFBSTtBQUNGLHdCQUFNLE1BQU0sTUFBTSxJQUFJLGdCQUFnQixNQUFNLE1BQU0sQ0FBQyxDQUFDO0FBQ3BELHNCQUFJLFVBQVU7QUFDWiwyQkFBTyxLQUFLLEdBQUc7QUFDZjtBQUFBLGtCQUNGO0FBQ0EsMEJBQVEsSUFBSSxLQUFLLEdBQUc7QUFDcEIseUJBQU8sS0FBSyxHQUFHO0FBQ2Y7QUFBQSxnQkFDRixRQUFRO0FBQ04seUJBQU8sS0FBSyxHQUFHO0FBQ2Y7QUFBQSxnQkFDRjtBQUFBLGNBQ0Y7QUFDQSx1QkFBUyxJQUFJLEtBQUssS0FBSztBQUN2QixxQkFBTyxLQUFLLEdBQUc7QUFBQSxZQUNqQixHQUFHO0FBQ0gsa0JBQU0sVUFBVSxLQUFLLFFBQVEsTUFBTTtBQUNqQyxrQkFBSSxhQUFhLElBQUksR0FBRyxNQUFNLFNBQVM7QUFDckMsNkJBQWEsT0FBTyxHQUFHO0FBQUEsY0FDekI7QUFBQSxZQUNGLENBQUM7QUFDRCx5QkFBYSxJQUFJLEtBQUssT0FBTztBQUM3QixtQkFBTztBQUFBLFVBQ1QsQ0FBQztBQUFBLFFBQ0g7QUFDQSxlQUFPLEVBQUMsUUFBUSxPQUFNO0FBQUEsTUFDeEI7QUFBQSxNQUNBO0FBQUEsTUFDQTtBQUFBLE1BQ0EsUUFBUSxVQUFVLE9BQU8sQ0FBQyxHQUFHO0FBQzNCLFlBQUksWUFBWSxNQUFPO0FBQ3ZCLGNBQU0sV0FBVyxjQUFjO0FBQy9CLFlBQUksQ0FBQyxZQUFZLFNBQVMsVUFBVSxlQUFlLENBQUMsUUFBUztBQUM3RCxjQUFNLFNBQVMsS0FBSyxZQUFZO0FBQ2hDLGNBQU0sSUFBSSxJQUFJO0FBQ2QsY0FBTSxPQUFPLFVBQVUsSUFBSSxRQUFRO0FBQ25DLFlBQUksU0FBUyxLQUFLLFNBQVMsVUFBYSxJQUFJLE9BQU8sT0FBUTtBQUMzRCxrQkFBVSxJQUFJLFVBQVUsQ0FBQztBQUV6QixhQUFLLGNBQWMsUUFBUSxFQUFFLEtBQUssQ0FBQyxXQUFXO0FBQzVDLGNBQUksWUFBWSxTQUFTLENBQUMsVUFBVSxDQUFDLE9BQU8sQ0FBQyxRQUFTO0FBQ3RELGdCQUFNLFNBQVMsSUFBSSxtQkFBbUI7QUFDdEMsZ0JBQU0sT0FBTyxJQUFJLFdBQVc7QUFDNUIsaUJBQU8sU0FBUztBQUNoQixnQkFBTSxXQUFXLEtBQUssUUFBUTtBQUM5QixnQkFBTSxTQUFTLEtBQUssVUFBVTtBQUM5QixjQUFJLE9BQU8sY0FBYztBQUN2QixtQkFBTyxhQUFhLFFBQ2xCLFNBQVMsSUFDTCxLQUFLLElBQUksTUFBTSxZQUFZLEtBQUssT0FBTyxJQUFJLElBQUksS0FBSyxNQUFNLElBQzFEO0FBQUEsVUFDUjtBQUNBLGVBQUssS0FBSyxRQUFRLFFBQVEsS0FBSyxVQUFVLENBQUM7QUFDMUMsaUJBQU8sUUFBUSxJQUFJO0FBQ25CLGVBQUssUUFBUSxPQUFPO0FBQ3BCLGlCQUFPLE1BQU07QUFBQSxRQUNmLENBQUM7QUFBQSxNQUNIO0FBQUEsTUFDQSxTQUFTLE1BQU07QUFDYiw0QkFBb0I7QUFDcEIsZ0JBQVEsUUFBUSxJQUFJO0FBQ3BCLGtCQUFVO0FBQ1YsWUFBSSxlQUFnQixnQkFBZSxnQkFBZ0IsS0FBSztBQUFBLE1BQzFEO0FBQUEsTUFDQSxhQUFhO0FBQ1gsNEJBQW9CO0FBQ3BCLGdCQUFRLENBQUM7QUFDVCxrQkFBVTtBQUNWLFlBQUksZUFBZ0IsZ0JBQWUsZ0JBQWdCLEtBQUs7QUFDeEQsZUFBTztBQUFBLE1BQ1Q7QUFBQSxNQUNBLFNBQVMsTUFBTTtBQUFBLE1BQ2YsYUFBYSxRQUFRO0FBQ25CLG9CQUFZLFFBQVEsTUFBTTtBQUMxQixrQkFBVTtBQUFBLE1BQ1o7QUFBQSxNQUNBLGFBQWEsUUFBUTtBQUNuQixvQkFBWSxRQUFRLE1BQU07QUFDMUIsa0JBQVU7QUFBQSxNQUNaO0FBQUEsTUFDQSxVQUFVO0FBQ1IsbUJBQVc7QUFDWCxnQkFBUTtBQUNSLGNBQU0sTUFBTTtBQUNaLGNBQU0sVUFBVTtBQUNoQixjQUFNO0FBQ04scUJBQWE7QUFDYixrQkFBVTtBQUNWLGtCQUFVO0FBQ1YsYUFBSyxTQUFTLFFBQVEsRUFBRSxNQUFNLE1BQU07QUFBQSxRQUFDLENBQUM7QUFBQSxNQUN4QztBQUFBLElBQ0Y7QUFBQSxFQUNGOzs7QUN6Yk8sTUFBTSxZQUFOLE1BQWdCO0FBQUEsSUFDYjtBQUFBLElBQ0EsU0FBUztBQUFBLElBQ1QsWUFBWTtBQUFBLElBRXBCLGNBQWM7QUFDWixXQUFLLE1BQU0sWUFBWTtBQUFBLFFBQ3JCLFdBQVc7QUFBQSxRQUNYLFdBQVc7QUFBQSxRQUNYLGdCQUFnQjtBQUFBLFFBQ2hCLG9CQUFvQjtBQUFBLE1BQ3RCLENBQUM7QUFBQSxJQUNIO0FBQUEsSUFFQSxNQUFNLFVBQXlCO0FBQzdCLFVBQUksS0FBSyxPQUFRO0FBQ2pCLFdBQUssU0FBUztBQUNkLFlBQU0sS0FBSyxJQUFJLEtBQUs7QUFBQSxRQUNsQixLQUFLO0FBQUEsUUFDTCxVQUFVO0FBQUEsUUFDVixhQUFhO0FBQUEsUUFDYixPQUFPO0FBQUEsUUFDUCxNQUFNO0FBQUEsUUFDTixXQUFXO0FBQUEsUUFDWCxhQUFhO0FBQUEsUUFDYixTQUFTO0FBQUEsUUFDVCxRQUFRO0FBQUEsUUFDUixVQUFVO0FBQUEsTUFDWixDQUFDO0FBQ0QsVUFBSSxLQUFLLFdBQVc7QUFDbEIsYUFBSyxJQUFJLFFBQVEsT0FBTyxFQUFFLE1BQU0sTUFBTSxRQUFRLE1BQU0sUUFBUSxJQUFJLENBQUM7QUFBQSxNQUNuRTtBQUFBLElBQ0Y7QUFBQSxJQUVBLFNBQWU7QUFDYixXQUFLLElBQUksT0FBTztBQUNoQixVQUFJLEtBQUssV0FBVztBQUNsQixhQUFLLElBQUksUUFBUSxPQUFPLEVBQUUsTUFBTSxNQUFNLFFBQVEsTUFBTSxRQUFRLElBQUksQ0FBQztBQUFBLE1BQ25FO0FBQUEsSUFDRjtBQUFBLElBRUEsV0FBaUI7QUFDZixXQUFLLFlBQVk7QUFDakIsV0FBSyxJQUFJLFFBQVEsT0FBTyxFQUFFLE1BQU0sTUFBTSxRQUFRLE1BQU0sUUFBUSxJQUFJLENBQUM7QUFBQSxJQUNuRTtBQUFBLElBRUEsVUFBZ0I7QUFDZCxXQUFLLFlBQVk7QUFDakIsV0FBSyxJQUFJLFFBQVE7QUFBQSxJQUNuQjtBQUFBLElBRUEsUUFBUSxTQUFxQixjQUFjLEdBQVM7QUFDbEQsVUFBSSxlQUFlLEtBQUs7QUFDdEIsYUFBSyxJQUFJLFFBQVEsZUFBZSxFQUFFLFFBQVEsR0FBSyxNQUFNLE1BQU0sUUFBUSxLQUFLLENBQUM7QUFDekUsYUFBSyxJQUFJLFFBQVEsU0FBUyxFQUFFLFFBQVEsTUFBTSxNQUFNLE1BQU0sVUFBVSxHQUFHLENBQUM7QUFDcEUsYUFBSyxJQUFJLFFBQVEsYUFBYSxFQUFFLFFBQVEsTUFBTSxNQUFNLE1BQU0sVUFBVSxHQUFHLENBQUM7QUFDeEUsYUFBSyxxQkFBcUIsQ0FBRztBQUFBLE1BQy9CLFdBQVcsWUFBWSxhQUFhLGVBQWUsTUFBTTtBQUN2RCxhQUFLLElBQUksUUFBUSxlQUFlO0FBQUEsVUFDOUIsUUFBUTtBQUFBLFVBQ1IsTUFBTSxPQUFPLGNBQWM7QUFBQSxVQUMzQixRQUFRO0FBQUEsUUFDVixDQUFDO0FBQ0QsWUFBSSxlQUFlLE1BQU07QUFDdkIsZUFBSyxJQUFJLFFBQVEsU0FBUyxFQUFFLFFBQVEsT0FBTyxjQUFjLE1BQU0sTUFBTSxNQUFNLFVBQVUsR0FBRyxDQUFDO0FBQ3pGLGVBQUsscUJBQXFCLFdBQVc7QUFBQSxRQUN2QztBQUFBLE1BQ0YsT0FBTztBQUNMLGFBQUssSUFBSSxRQUFRLFlBQVksRUFBRSxRQUFRLE1BQU0sUUFBUSxLQUFLLENBQUM7QUFBQSxNQUM3RDtBQUFBLElBQ0Y7QUFBQTtBQUFBLElBR1EscUJBQXFCLFdBQXlCO0FBQ3BELFlBQU0sTUFBTSxLQUFLLElBQUk7QUFDckIsWUFBTSxNQUFNLEtBQUssSUFBSTtBQUNyQixVQUFJLENBQUMsT0FBTyxDQUFDLE9BQU8sS0FBSyxJQUFJLFFBQVEsRUFBRztBQUV4QyxZQUFNLE1BQU0sSUFBSTtBQUVoQixZQUFNLE1BQU0sSUFBSSxpQkFBaUI7QUFDakMsWUFBTSxVQUFVLElBQUksV0FBVztBQUMvQixVQUFJLE9BQU87QUFDWCxVQUFJLFVBQVUsZUFBZSxNQUFNLFlBQVksSUFBSSxHQUFHO0FBQ3RELFVBQUksVUFBVSw2QkFBNkIsSUFBSSxNQUFNLElBQUk7QUFDekQsY0FBUSxLQUFLLGVBQWUsT0FBTyxXQUFXLEdBQUc7QUFDakQsY0FBUSxLQUFLLDZCQUE2QixNQUFPLE1BQU0sSUFBSTtBQUMzRCxVQUFJLFFBQVEsT0FBTztBQUNuQixjQUFRLFFBQVEsR0FBRztBQUNuQixVQUFJLE1BQU0sR0FBRztBQUNiLFVBQUksS0FBSyxNQUFNLElBQUk7QUFHbkIsWUFBTSxNQUFNLEtBQUssTUFBTSxJQUFJLGFBQWEsSUFBSTtBQUM1QyxZQUFNLE1BQU0sSUFBSSxhQUFhLEdBQUcsS0FBSyxJQUFJLFVBQVU7QUFDbkQsWUFBTSxPQUFPLElBQUksZUFBZSxDQUFDO0FBQ2pDLGVBQVMsSUFBSSxHQUFHLElBQUksS0FBSyxLQUFLO0FBQzVCLGFBQUssQ0FBQyxLQUFLLEtBQUssT0FBTyxJQUFJLElBQUksTUFBTSxJQUFJLElBQUk7QUFBQSxNQUMvQztBQUNBLFlBQU0sUUFBUSxJQUFJLG1CQUFtQjtBQUNyQyxZQUFNLFNBQVM7QUFDZixZQUFNLFNBQVMsSUFBSSxtQkFBbUI7QUFDdEMsYUFBTyxPQUFPO0FBQ2QsYUFBTyxFQUFFLGVBQWUsS0FBSyxHQUFHO0FBQ2hDLGFBQU8sVUFBVSxlQUFlLE9BQU8sWUFBWSxLQUFLLEdBQUc7QUFDM0QsYUFBTyxVQUFVLDZCQUE2QixLQUFLLE1BQU0sSUFBSTtBQUM3RCxZQUFNLFFBQVEsSUFBSSxXQUFXO0FBQzdCLFlBQU0sS0FBSyxlQUFlLE9BQU8sV0FBVyxHQUFHO0FBQy9DLFlBQU0sS0FBSyw2QkFBNkIsTUFBTyxNQUFNLElBQUk7QUFDekQsWUFBTSxRQUFRLE1BQU07QUFDcEIsYUFBTyxRQUFRLEtBQUs7QUFDcEIsWUFBTSxRQUFRLEdBQUc7QUFDakIsWUFBTSxNQUFNLEdBQUc7QUFDZixZQUFNLEtBQUssTUFBTSxJQUFJO0FBQUEsSUFDdkI7QUFBQTtBQUFBLElBR0EsaUJBQWlCLE1BQW9CO0FBQ25DLFlBQU0sTUFBTSxLQUFLLElBQUk7QUFDckIsWUFBTSxNQUFNLEtBQUssSUFBSTtBQUNyQixVQUFJLENBQUMsT0FBTyxDQUFDLE9BQU8sS0FBSyxJQUFJLFFBQVEsRUFBRztBQUV4QyxZQUFNLE1BQU0sSUFBSTtBQUVoQixZQUFNLE9BQU8sSUFBSSxpQkFBaUI7QUFDbEMsWUFBTSxXQUFXLElBQUksV0FBVztBQUNoQyxXQUFLLE9BQU87QUFDWixXQUFLLFVBQVUsZUFBZSxLQUFLLEdBQUc7QUFDdEMsV0FBSyxVQUFVLDZCQUE2QixJQUFJLE1BQU0sSUFBSTtBQUMxRCxlQUFTLEtBQUssZUFBZSxNQUFNLEdBQUc7QUFDdEMsZUFBUyxLQUFLLDZCQUE2QixNQUFPLE1BQU0sSUFBSTtBQUM1RCxXQUFLLFFBQVEsUUFBUTtBQUNyQixlQUFTLFFBQVEsR0FBRztBQUNwQixXQUFLLE1BQU0sR0FBRztBQUNkLFdBQUssS0FBSyxNQUFNLElBQUk7QUFFcEIsVUFBSSxRQUFRLEdBQUc7QUFFYixjQUFNLFFBQVEsU0FBUyxJQUFJLENBQUMsT0FBTyxPQUFPLEtBQU8sS0FBTyxNQUFNLElBQUksQ0FBQyxPQUFPLEtBQU8sR0FBSztBQUN0RixjQUFNLFFBQVEsQ0FBQyxNQUFNLE1BQU07QUFDekIsZ0JBQU0sSUFBSSxNQUFNLE9BQU8sSUFBSTtBQUMzQixnQkFBTSxNQUFNLElBQUksaUJBQWlCO0FBQ2pDLGdCQUFNLElBQUksSUFBSSxXQUFXO0FBQ3pCLGNBQUksT0FBTztBQUNYLGNBQUksVUFBVSxlQUFlLE1BQU0sQ0FBQztBQUNwQyxZQUFFLEtBQUssZUFBZSxNQUFNLENBQUM7QUFDN0IsWUFBRSxLQUFLLDZCQUE2QixNQUFPLElBQUksSUFBSTtBQUNuRCxjQUFJLFFBQVEsQ0FBQztBQUNiLFlBQUUsUUFBUSxHQUFHO0FBQ2IsY0FBSSxNQUFNLENBQUM7QUFDWCxjQUFJLEtBQUssSUFBSSxJQUFJO0FBQUEsUUFDbkIsQ0FBQztBQUFBLE1BQ0gsV0FBVyxTQUFTLEdBQUc7QUFFckIsY0FBTSxRQUFRLENBQUMsT0FBTyxPQUFPLEtBQUs7QUFDbEMsY0FBTSxRQUFRLENBQUMsTUFBTSxNQUFNO0FBQ3pCLGdCQUFNLElBQUksTUFBTSxPQUFPLElBQUk7QUFDM0IsZ0JBQU0sTUFBTSxJQUFJLGlCQUFpQjtBQUNqQyxnQkFBTSxJQUFJLElBQUksV0FBVztBQUN6QixjQUFJLE9BQU87QUFDWCxjQUFJLFVBQVUsZUFBZSxNQUFNLENBQUM7QUFDcEMsY0FBSSxVQUFVLDZCQUE2QixPQUFPLE1BQU0sSUFBSSxJQUFJO0FBQ2hFLGdCQUFNLEtBQUssSUFBSSxtQkFBbUI7QUFDbEMsYUFBRyxPQUFPO0FBQ1YsYUFBRyxVQUFVLGVBQWUsS0FBSyxDQUFDO0FBQ2xDLFlBQUUsS0FBSyxlQUFlLE1BQU0sQ0FBQztBQUM3QixZQUFFLEtBQUssNkJBQTZCLE1BQU8sSUFBSSxJQUFJO0FBQ25ELGNBQUksUUFBUSxFQUFFO0FBQ2QsYUFBRyxRQUFRLENBQUM7QUFDWixZQUFFLFFBQVEsR0FBRztBQUNiLGNBQUksTUFBTSxDQUFDO0FBQ1gsY0FBSSxLQUFLLElBQUksR0FBRztBQUFBLFFBQ2xCLENBQUM7QUFBQSxNQUNILE9BQU87QUFFTCxTQUFDLEtBQUssS0FBSyxFQUFFLFFBQVEsQ0FBQyxNQUFNLE1BQU07QUFDaEMsZ0JBQU0sSUFBSSxNQUFNLE9BQU8sSUFBSTtBQUMzQixnQkFBTSxNQUFNLElBQUksaUJBQWlCO0FBQ2pDLGdCQUFNLElBQUksSUFBSSxXQUFXO0FBQ3pCLGNBQUksT0FBTztBQUNYLGNBQUksVUFBVSxlQUFlLE1BQU0sQ0FBQztBQUNwQyxZQUFFLEtBQUssZUFBZSxNQUFNLENBQUM7QUFDN0IsWUFBRSxLQUFLLDZCQUE2QixNQUFPLElBQUksR0FBRztBQUNsRCxjQUFJLFFBQVEsQ0FBQztBQUNiLFlBQUUsUUFBUSxHQUFHO0FBQ2IsY0FBSSxNQUFNLENBQUM7QUFDWCxjQUFJLEtBQUssSUFBSSxJQUFJO0FBQUEsUUFDbkIsQ0FBQztBQUFBLE1BQ0g7QUFBQSxJQUNGO0FBQUE7QUFBQSxJQUdBLGdCQUFzQjtBQUNwQixZQUFNLE1BQU0sS0FBSyxJQUFJO0FBQ3JCLFlBQU0sTUFBTSxLQUFLLElBQUk7QUFDckIsVUFBSSxDQUFDLE9BQU8sQ0FBQyxPQUFPLEtBQUssSUFBSSxRQUFRLEVBQUc7QUFFeEMsWUFBTSxNQUFNLElBQUk7QUFDaEIsWUFBTSxNQUFNLElBQUksaUJBQWlCO0FBQ2pDLFlBQU0sSUFBSSxJQUFJLFdBQVc7QUFDekIsVUFBSSxPQUFPO0FBQ1gsVUFBSSxVQUFVLGVBQWUsS0FBSyxHQUFHO0FBQ3JDLFVBQUksVUFBVSw2QkFBNkIsSUFBSSxNQUFNLElBQUk7QUFDekQsUUFBRSxLQUFLLGVBQWUsTUFBTSxHQUFHO0FBQy9CLFFBQUUsS0FBSyw2QkFBNkIsTUFBTyxNQUFNLElBQUk7QUFDckQsVUFBSSxRQUFRLENBQUM7QUFDYixRQUFFLFFBQVEsR0FBRztBQUNiLFVBQUksTUFBTSxHQUFHO0FBQ2IsVUFBSSxLQUFLLE1BQU0sSUFBSTtBQUFBLElBQ3JCO0FBQUE7QUFBQSxJQUdBLGdCQUFzQjtBQUNwQixZQUFNLE1BQU0sS0FBSyxJQUFJO0FBQ3JCLFlBQU0sTUFBTSxLQUFLLElBQUk7QUFDckIsVUFBSSxDQUFDLE9BQU8sQ0FBQyxPQUFPLEtBQUssSUFBSSxRQUFRLEVBQUc7QUFFeEMsWUFBTSxNQUFNLElBQUk7QUFDaEIsWUFBTSxNQUFNLElBQUksaUJBQWlCO0FBQ2pDLFlBQU0sSUFBSSxJQUFJLFdBQVc7QUFDekIsVUFBSSxPQUFPO0FBQ1gsVUFBSSxVQUFVLGVBQWUsS0FBSyxHQUFHO0FBQ3JDLFVBQUksVUFBVSw2QkFBNkIsS0FBSyxNQUFNLElBQUk7QUFDMUQsUUFBRSxLQUFLLGVBQWUsTUFBTSxHQUFHO0FBQy9CLFFBQUUsS0FBSyw2QkFBNkIsTUFBTyxNQUFNLElBQUk7QUFDckQsVUFBSSxRQUFRLENBQUM7QUFDYixRQUFFLFFBQVEsR0FBRztBQUNiLFVBQUksTUFBTSxHQUFHO0FBQ2IsVUFBSSxLQUFLLE1BQU0sSUFBSTtBQUFBLElBQ3JCO0FBQUEsSUFFQSxVQUFVLE9BQWtCLFVBQVUsY0FBYyxHQUFTO0FBQzNELFlBQU0sV0FBVyxTQUFTLFVBQVUsT0FBTztBQUMzQyxXQUFLLElBQUksUUFBUSxTQUFTO0FBQUEsUUFDeEIsUUFBUSxPQUFPLGNBQWM7QUFBQSxRQUM3QixNQUFNLFdBQVcsY0FBYztBQUFBLFFBQy9CLFFBQVE7QUFBQSxNQUNWLENBQUM7QUFBQSxJQUNIO0FBQUEsSUFFQSxnQkFBc0I7QUFDcEIsV0FBSyxJQUFJLFFBQVEsWUFBWSxFQUFFLFFBQVEsS0FBSyxNQUFNLE1BQU0sVUFBVSxJQUFJLENBQUM7QUFBQSxJQUN6RTtBQUFBLElBRUEsV0FBaUI7QUFDZixXQUFLLElBQUksUUFBUSxRQUFRLEVBQUUsUUFBUSxLQUFLLENBQUM7QUFBQSxJQUMzQztBQUFBLElBRUEsZUFBcUI7QUFDbkIsV0FBSyxJQUFJLFFBQVEsYUFBYSxFQUFFLFFBQVEsSUFBSSxDQUFDO0FBQUEsSUFDL0M7QUFBQSxJQUVBLGlCQUF1QjtBQUNyQixXQUFLLElBQUksUUFBUSxlQUFlLEVBQUUsUUFBUSxLQUFLLENBQUM7QUFBQSxJQUNsRDtBQUFBLElBRUEsY0FBb0I7QUFDbEIsV0FBSyxJQUFJLFFBQVEsV0FBVyxFQUFFLFFBQVEsS0FBSyxDQUFDO0FBQUEsSUFDOUM7QUFBQSxJQUVBLGFBQW1CO0FBQ2pCLFdBQUssSUFBSSxRQUFRLFVBQVUsRUFBRSxRQUFRLEtBQUssQ0FBQztBQUFBLElBQzdDO0FBQUEsSUFFQSxjQUFvQjtBQUNsQixXQUFLLElBQUksUUFBUSxZQUFZLEVBQUUsUUFBUSxJQUFJLENBQUM7QUFBQSxJQUM5QztBQUFBLElBRUEsYUFBc0I7QUFDcEIsYUFBTyxLQUFLLElBQUksV0FBVztBQUFBLElBQzdCO0FBQUEsSUFFQSxVQUFtQjtBQUNqQixhQUFPLEtBQUssSUFBSSxRQUFRO0FBQUEsSUFDMUI7QUFBQSxJQUVBLFVBQWdCO0FBQ2QsV0FBSyxJQUFJLFFBQVE7QUFBQSxJQUNuQjtBQUFBLEVBQ0Y7OztBQzFSQSxzQkFBbUI7QUFHWixNQUFNLFlBQU4sY0FBd0IsY0FBQUMsUUFBTyxNQUFNO0FBQUEsSUFDbEM7QUFBQSxJQUVSLGNBQWM7QUFDWixZQUFNLEVBQUUsS0FBSyxZQUFZLENBQUM7QUFBQSxJQUM1QjtBQUFBLElBRUEsS0FBSyxNQUFvQztBQUN2QyxVQUFJLE1BQU0sT0FBTztBQUNmLGFBQUssUUFBUSxLQUFLO0FBQUEsTUFDcEIsT0FBTztBQUNMLGNBQU0sV0FBVyxLQUFLLFNBQVMsSUFBSSxPQUFPO0FBQzFDLFlBQUksVUFBVTtBQUNaLGVBQUssUUFBUTtBQUFBLFFBQ2Y7QUFBQSxNQUNGO0FBQUEsSUFDRjtBQUFBLElBRUEsVUFBZ0I7QUFDZCxZQUFNLElBQUksS0FBSyxNQUFNO0FBQ3JCLFlBQU0sSUFBSSxLQUFLLE1BQU07QUFFckIsWUFBTSxLQUFLLEtBQUssSUFBSSxVQUFVLElBQUksR0FBRyxJQUFJLEdBQUcsR0FBRyxHQUFHLE9BQVE7QUFDMUQsU0FBRyxTQUFTLENBQUM7QUFFYixZQUFNLGNBQWMsS0FBSyxJQUN0QixLQUFLLElBQUksR0FBRyxJQUFJLElBQUksSUFBSSxnR0FBcUI7QUFBQSxRQUM1QyxZQUFZO0FBQUEsUUFDWixVQUFVO0FBQUEsUUFDVixPQUFPO0FBQUEsUUFDUCxPQUFPO0FBQUEsTUFDVCxDQUFDLEVBQ0EsVUFBVSxHQUFHO0FBRWhCLFlBQU0sUUFBUSxLQUFLLElBQUksVUFBVSxJQUFJLEdBQUcsSUFBSSxJQUFJLElBQUksS0FBSyxJQUFJLE9BQVE7QUFDckUsWUFBTSxVQUFVLEtBQUssSUFBSSxVQUFVLElBQUksSUFBSSxLQUFLLElBQUksSUFBSSxJQUFJLEdBQUcsR0FBRyxRQUFRLEVBQUUsVUFBVSxHQUFHLEdBQUc7QUFFNUYsV0FBSyxLQUFLLEdBQUcsWUFBWSxDQUFDLFFBQWdCO0FBQ3hDLGdCQUFRLFFBQVEsS0FBSyxJQUFJLEdBQUcsTUFBTSxHQUFHO0FBQUEsTUFDdkMsQ0FBQztBQUVELFdBQUssS0FBSyxNQUFNLGNBQWMsbUNBQW1DO0FBQ2pFLFdBQUssS0FBSyxNQUFNLGlCQUFpQixzQ0FBc0M7QUFDdkUsV0FBSyxLQUFLLE1BQU0sbUJBQW1CLHdDQUF3QztBQUMzRSxXQUFLLEtBQUssTUFBTSxxQkFBcUIsMENBQTBDO0FBQy9FLFdBQUssS0FBSyxZQUFZLGdCQUFnQiw2Q0FBNkM7QUFBQSxRQUNqRixZQUFZO0FBQUEsUUFDWixhQUFhO0FBQUEsTUFDZixDQUFDO0FBQ0QsV0FBSyxLQUFLLFlBQVksc0JBQXNCLDZDQUE2QztBQUFBLFFBQ3ZGLFlBQVk7QUFBQSxRQUNaLGFBQWE7QUFBQSxNQUNmLENBQUM7QUFDRCxXQUFLLEtBQUssWUFBWSx1QkFBdUIsOENBQThDO0FBQUEsUUFDekYsWUFBWTtBQUFBLFFBQ1osYUFBYTtBQUFBLE1BQ2YsQ0FBQztBQUNELFdBQUssS0FBSyxZQUFZLGNBQWMsMkNBQTJDO0FBQUEsUUFDN0UsWUFBWTtBQUFBLFFBQ1osYUFBYTtBQUFBLE1BQ2YsQ0FBQztBQUNELFdBQUssS0FBSyxZQUFZLG9CQUFvQiwyQ0FBMkM7QUFBQSxRQUNuRixZQUFZO0FBQUEsUUFDWixhQUFhO0FBQUEsTUFDZixDQUFDO0FBQ0QsV0FBSyxLQUFLLFlBQVkscUJBQXFCLDRDQUE0QztBQUFBLFFBQ3JGLFlBQVk7QUFBQSxRQUNaLGFBQWE7QUFBQSxNQUNmLENBQUM7QUFDRCxXQUFLLEtBQUssTUFBTSxtQkFBbUIsb0NBQW9DO0FBQ3ZFLFdBQUssS0FBSyxNQUFNLGdCQUFnQixpQ0FBaUM7QUFDakUsV0FBSyxLQUFLLE1BQU0sUUFBUSx5QkFBeUI7QUFDakQsV0FBSyxLQUFLLE1BQU0sYUFBYSw4QkFBOEI7QUFFM0QsV0FBSyxLQUFLLEtBQUssWUFBWSxNQUFNO0FBQy9CLG9CQUFZLFFBQVE7QUFDcEIsY0FBTSxRQUFRO0FBQ2QsZ0JBQVEsUUFBUTtBQUFBLE1BQ2xCLENBQUM7QUFBQSxJQUNIO0FBQUEsSUFFQSxTQUFlO0FBQ2IsV0FBSyxzQkFBc0I7QUFDM0IsVUFBSSxLQUFLLE9BQU87QUFDZCxhQUFLLEtBQUssTUFBTSxRQUFRO0FBQUEsTUFDMUI7QUFDQSxXQUFLLE1BQU0sTUFBTSxrQkFBa0IsRUFBRSxPQUFPLEtBQUssTUFBTSxDQUFDO0FBQUEsSUFDMUQ7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBLElBTVEsd0JBQThCO0FBQ3BDLFVBQUksQ0FBQyxLQUFLLFNBQVMsT0FBTyxXQUFXLEdBQUc7QUFDdEMsY0FBTSxJQUFJLEtBQUssSUFBSSxTQUFTO0FBQzVCLFVBQUUsVUFBVSxVQUFVLENBQUM7QUFDdkIsVUFBRSxZQUFZLElBQUksSUFBSSxJQUFJLEVBQUU7QUFDNUIsVUFBRSxVQUFVLFVBQVUsSUFBSTtBQUMxQixVQUFFLFlBQVksSUFBSSxJQUFJLElBQUksQ0FBQztBQUMzQixVQUFFLGdCQUFnQixhQUFhLElBQUksRUFBRTtBQUNyQyxVQUFFLFFBQVE7QUFBQSxNQUNaO0FBQ0EsVUFBSSxDQUFDLEtBQUssU0FBUyxPQUFPLGNBQWMsR0FBRztBQUN6QyxjQUFNLElBQUksS0FBSyxJQUFJLFNBQVM7QUFDNUIsVUFBRSxVQUFVLFNBQVUsQ0FBQztBQUN2QixVQUFFLFdBQVcsSUFBSSxJQUFJLEVBQUU7QUFDdkIsVUFBRSxVQUFVLFNBQVUsR0FBRztBQUN6QixVQUFFLFdBQVcsSUFBSSxJQUFJLENBQUM7QUFDdEIsVUFBRSxnQkFBZ0IsZ0JBQWdCLElBQUksRUFBRTtBQUN4QyxVQUFFLFFBQVE7QUFBQSxNQUNaO0FBQ0EsVUFBSSxDQUFDLEtBQUssU0FBUyxPQUFPLFdBQVcsR0FBRztBQUN0QyxjQUFNLElBQUksS0FBSyxJQUFJLFNBQVM7QUFDNUIsVUFBRSxVQUFVLFVBQVUsSUFBSTtBQUMxQixVQUFFLFdBQVcsSUFBSSxJQUFJLEVBQUU7QUFDdkIsVUFBRSxVQUFVLFVBQVUsQ0FBQztBQUN2QixVQUFFLFdBQVcsSUFBSSxJQUFJLENBQUM7QUFDdEIsVUFBRSxVQUFVLFVBQVUsSUFBSTtBQUMxQixVQUFFLFdBQVcsSUFBSSxJQUFJLENBQUM7QUFDdEIsVUFBRSxnQkFBZ0IsYUFBYSxJQUFJLEVBQUU7QUFDckMsVUFBRSxRQUFRO0FBQUEsTUFDWjtBQUNBLFVBQUksQ0FBQyxLQUFLLFNBQVMsT0FBTyxjQUFjLEdBQUc7QUFFekMsY0FBTSxJQUFJLEtBQUssSUFBSSxTQUFTO0FBQzVCLFVBQUUsVUFBVSxVQUFVLENBQUM7QUFDdkIsVUFBRSxnQkFBZ0IsR0FBRyxJQUFJLElBQUksSUFBSSxDQUFDO0FBQ2xDLFVBQUUsVUFBVSxVQUFVLElBQUk7QUFDMUIsVUFBRSxTQUFTLEdBQUcsSUFBSSxJQUFJLENBQUM7QUFDdkIsVUFBRSxnQkFBZ0IsZ0JBQWdCLElBQUksRUFBRTtBQUN4QyxVQUFFLFFBQVE7QUFBQSxNQUNaO0FBQ0EsVUFBSSxDQUFDLEtBQUssU0FBUyxPQUFPLGVBQWUsR0FBRztBQUUxQyxjQUFNLElBQUksS0FBSyxJQUFJLFNBQVM7QUFDNUIsVUFBRSxVQUFVLFVBQVUsSUFBSTtBQUMxQixVQUFFLFdBQVcsSUFBSSxJQUFJLEVBQUU7QUFDdkIsVUFBRSxVQUFVLFVBQVUsSUFBSTtBQUMxQixVQUFFLFdBQVcsSUFBSSxJQUFJLEVBQUU7QUFDdkIsVUFBRSxVQUFVLFVBQVUsR0FBRztBQUN6QixVQUFFLFdBQVcsSUFBSSxJQUFJLEVBQUU7QUFDdkIsVUFBRSxnQkFBZ0IsaUJBQWlCLElBQUksRUFBRTtBQUN6QyxVQUFFLFFBQVE7QUFBQSxNQUNaO0FBQ0EsVUFBSSxDQUFDLEtBQUssU0FBUyxPQUFPLGtCQUFrQixHQUFHO0FBRTdDLGNBQU0sWUFBWSxLQUFLLFNBQVMsYUFBYSxvQkFBb0IsS0FBSyxHQUFHO0FBQ3pFLFlBQUksV0FBVztBQUNiLGdCQUFNLE1BQU0sVUFBVSxXQUFXO0FBQ2pDLGdCQUFNLE9BQU8sSUFBSSxxQkFBcUIsS0FBSyxLQUFLLEdBQUcsS0FBSyxLQUFLLEdBQUc7QUFDaEUsZUFBSyxhQUFhLEdBQUcsMkJBQTJCO0FBQ2hELGVBQUssYUFBYSxNQUFNLDBCQUEwQjtBQUNsRCxlQUFLLGFBQWEsS0FBSyx5QkFBeUI7QUFDaEQsZUFBSyxhQUFhLEdBQUcsdUJBQXVCO0FBQzVDLGNBQUksWUFBWTtBQUNoQixjQUFJLFNBQVMsR0FBRyxHQUFHLEtBQUssR0FBRztBQUMzQixvQkFBVSxRQUFRO0FBQUEsUUFDcEI7QUFBQSxNQUNGO0FBQ0EsVUFBSSxDQUFDLEtBQUssU0FBUyxPQUFPLGVBQWUsR0FBRztBQUUxQyxjQUFNLFlBQVksS0FBSyxTQUFTLGFBQWEsaUJBQWlCLEtBQUssR0FBRztBQUN0RSxZQUFJLFdBQVc7QUFDYixnQkFBTSxNQUFNLFVBQVUsV0FBVztBQUNqQyxnQkFBTSxPQUFPLElBQUkscUJBQXFCLEtBQUssS0FBSyxJQUFJLEtBQUssS0FBSyxHQUFHO0FBQ2pFLGVBQUssYUFBYSxHQUFHLDJCQUEyQjtBQUNoRCxlQUFLLGFBQWEsTUFBTSwwQkFBMEI7QUFDbEQsZUFBSyxhQUFhLEdBQUcsdUJBQXVCO0FBQzVDLGNBQUksWUFBWTtBQUNoQixjQUFJLFNBQVMsR0FBRyxHQUFHLEtBQUssR0FBRztBQUUzQixjQUFJLEtBQUs7QUFDVCxjQUFJLFVBQVUsS0FBSyxHQUFHO0FBQ3RCLG1CQUFTLElBQUksR0FBRyxJQUFJLElBQUksS0FBSztBQUMzQixnQkFBSSxPQUFRLEtBQUssS0FBSyxJQUFLLEVBQUU7QUFDN0IsZ0JBQUksWUFBWTtBQUNoQixnQkFBSSxVQUFVO0FBQ2QsZ0JBQUksT0FBTyxHQUFHLENBQUM7QUFDZixnQkFBSSxPQUFPLEtBQUssSUFBSTtBQUNwQixnQkFBSSxPQUFPLElBQUksSUFBSTtBQUNuQixnQkFBSSxVQUFVO0FBQ2QsZ0JBQUksS0FBSztBQUFBLFVBQ1g7QUFDQSxjQUFJLFFBQVE7QUFDWixvQkFBVSxRQUFRO0FBQUEsUUFDcEI7QUFBQSxNQUNGO0FBQ0EsVUFBSSxDQUFDLEtBQUssU0FBUyxPQUFPLGlCQUFpQixHQUFHO0FBRTVDLGNBQU0sWUFBWSxLQUFLLFNBQVMsYUFBYSxtQkFBbUIsS0FBSyxHQUFHO0FBQ3hFLFlBQUksV0FBVztBQUNiLGdCQUFNLE1BQU0sVUFBVSxXQUFXO0FBQ2pDLGdCQUFNLEtBQUssQ0FBQyxJQUFJLElBQUksSUFBSSxJQUFJLEdBQUc7QUFDL0IsZ0JBQU0sT0FBTyxDQUFDLElBQUksSUFBSSxJQUFJLElBQUksRUFBRTtBQUNoQyxhQUFHLFFBQVEsQ0FBQyxHQUFHLFFBQVE7QUFDckIsa0JBQU0sTUFBTSxLQUFLLEdBQUc7QUFDcEIsa0JBQU0sT0FBTyxJQUFJLHFCQUFxQixHQUFHLElBQUksR0FBRyxLQUFLLEdBQUc7QUFDeEQsaUJBQUssYUFBYSxHQUFHLHlCQUF5QjtBQUM5QyxpQkFBSyxhQUFhLE1BQU0sMEJBQTBCO0FBQ2xELGlCQUFLLGFBQWEsR0FBRyx3QkFBd0I7QUFDN0MsZ0JBQUksY0FBYztBQUNsQixnQkFBSSxZQUFZLE1BQU0sTUFBTSxJQUFJLElBQUk7QUFDcEMsZ0JBQUksVUFBVTtBQUNkLGdCQUFJLFVBQVU7QUFDZCxnQkFBSSxPQUFPLEdBQUcsS0FBTSxNQUFNLElBQUssQ0FBQztBQUNoQyxnQkFBSSxPQUFPLEdBQUcsS0FBSyxHQUFHO0FBQ3RCLGdCQUFJLE9BQU87QUFBQSxVQUNiLENBQUM7QUFDRCxvQkFBVSxRQUFRO0FBQUEsUUFDcEI7QUFBQSxNQUNGO0FBQ0EsVUFBSSxDQUFDLEtBQUssU0FBUyxPQUFPLGdCQUFnQixHQUFHO0FBRTNDLGNBQU0sWUFBWSxLQUFLLFNBQVMsYUFBYSxrQkFBa0IsSUFBSSxFQUFFO0FBQ3JFLFlBQUksV0FBVztBQUNiLGdCQUFNLE1BQU0sVUFBVSxXQUFXO0FBQ2pDLGNBQUksVUFBVTtBQUNkLGNBQUksT0FBTyxJQUFJLENBQUM7QUFDaEIsY0FBSSxjQUFjLElBQUksSUFBSSxJQUFJLElBQUksSUFBSSxFQUFFO0FBQ3hDLGNBQUksY0FBYyxJQUFJLElBQUksSUFBSSxJQUFJLElBQUksQ0FBQztBQUN2QyxjQUFJLFVBQVU7QUFDZCxnQkFBTSxPQUFPLElBQUkscUJBQXFCLElBQUksSUFBSSxJQUFJLEVBQUU7QUFDcEQsZUFBSyxhQUFhLEdBQUcsU0FBUztBQUM5QixlQUFLLGFBQWEsTUFBTSxTQUFTO0FBQ2pDLGVBQUssYUFBYSxHQUFHLFNBQVM7QUFDOUIsY0FBSSxZQUFZO0FBQ2hCLGNBQUksS0FBSztBQUNULGNBQUksWUFBWTtBQUNoQixjQUFJLGNBQWM7QUFDbEIsY0FBSSxPQUFPO0FBRVgsY0FBSSxZQUFZO0FBQ2hCLGNBQUksVUFBVTtBQUNkLGNBQUksUUFBUSxJQUFJLElBQUksR0FBRyxHQUFHLE9BQU8sR0FBRyxLQUFLLEtBQUssQ0FBQztBQUMvQyxjQUFJLEtBQUs7QUFDVCxvQkFBVSxRQUFRO0FBQUEsUUFDcEI7QUFBQSxNQUNGO0FBQ0EsVUFBSSxDQUFDLEtBQUssU0FBUyxPQUFPLGdCQUFnQixHQUFHO0FBRTNDLGNBQU0sSUFBSSxLQUFLLElBQUksU0FBUztBQUM1QixVQUFFLFVBQVUsU0FBVSxJQUFJO0FBQzFCLFVBQUUsV0FBVyxJQUFJLElBQUksRUFBRTtBQUN2QixjQUFNLFFBQVE7QUFBQSxVQUNaLENBQUMsSUFBSSxJQUFJLEVBQUU7QUFBQSxVQUNYLENBQUMsSUFBSSxJQUFJLENBQUM7QUFBQSxVQUNWLENBQUMsSUFBSSxJQUFJLENBQUM7QUFBQSxVQUNWLENBQUMsSUFBSSxJQUFJLEVBQUU7QUFBQSxVQUNYLENBQUMsSUFBSSxJQUFJLENBQUM7QUFBQSxVQUNWLENBQUMsSUFBSSxJQUFJLENBQUM7QUFBQSxVQUNWLENBQUMsSUFBSSxJQUFJLENBQUM7QUFBQSxVQUNWLENBQUMsS0FBSyxJQUFJLENBQUM7QUFBQSxVQUNYLENBQUMsSUFBSSxJQUFJLENBQUM7QUFBQSxVQUNWLENBQUMsSUFBSSxJQUFJLENBQUM7QUFBQSxRQUNaO0FBQ0EsbUJBQVcsQ0FBQyxJQUFJLElBQUksRUFBRSxLQUFLLE9BQU87QUFDaEMsWUFBRSxXQUFXLElBQUksSUFBSSxFQUFFO0FBQ3ZCLFlBQUUsVUFBVSxLQUFLLElBQUksR0FBRyxLQUFLLElBQUksR0FBRyxTQUFVLElBQUk7QUFDbEQsWUFBRSxZQUFZLElBQUksSUFBSSxJQUFJLEVBQUU7QUFBQSxRQUM5QjtBQUNBLFVBQUUsZ0JBQWdCLGtCQUFrQixLQUFLLEdBQUc7QUFDNUMsVUFBRSxRQUFRO0FBQUEsTUFDWjtBQUNBLFVBQUksQ0FBQyxLQUFLLFNBQVMsT0FBTyxZQUFZLEdBQUc7QUFDdkMsY0FBTSxJQUFJLEtBQUssSUFBSSxTQUFTO0FBQzVCLFVBQUUsVUFBVSxTQUFVLElBQUk7QUFDMUIsVUFBRSxZQUFZLElBQUksSUFBSSxLQUFLLEVBQUU7QUFDN0IsVUFBRSxVQUFVLFNBQVUsSUFBSTtBQUMxQixVQUFFLFlBQVksSUFBSSxJQUFJLElBQUksRUFBRTtBQUM1QixVQUFFLGdCQUFnQixjQUFjLEtBQUssRUFBRTtBQUN2QyxVQUFFLFFBQVE7QUFBQSxNQUNaO0FBQ0EsVUFBSSxDQUFDLEtBQUssU0FBUyxPQUFPLGlCQUFpQixHQUFHO0FBQzVDLGNBQU0sSUFBSSxLQUFLLElBQUksU0FBUztBQUM1QixVQUFFLFVBQVUsR0FBRyxVQUFVLENBQUM7QUFDMUIsVUFBRSxhQUFhLElBQUksSUFBSSxFQUFFO0FBQ3pCLFVBQUUsVUFBVSxHQUFHLFVBQVUsR0FBRztBQUM1QixVQUFFLGFBQWEsSUFBSSxJQUFJLEVBQUU7QUFDekIsVUFBRSxnQkFBZ0IsbUJBQW1CLEtBQUssR0FBRztBQUM3QyxVQUFFLFFBQVE7QUFBQSxNQUNaO0FBQ0EsVUFBSSxDQUFDLEtBQUssU0FBUyxPQUFPLGVBQWUsR0FBRztBQUMxQyxjQUFNLElBQUksS0FBSyxJQUFJLFNBQVM7QUFDNUIsVUFBRSxVQUFVLFVBQVUsSUFBSTtBQUMxQixVQUFFLFdBQVcsSUFBSSxJQUFJLEVBQUU7QUFDdkIsVUFBRSxVQUFVLFVBQVUsR0FBRztBQUN6QixVQUFFLFdBQVcsSUFBSSxJQUFJLENBQUM7QUFDdEIsVUFBRSxnQkFBZ0IsaUJBQWlCLElBQUksRUFBRTtBQUN6QyxVQUFFLFFBQVE7QUFBQSxNQUNaO0FBQ0EsVUFBSSxDQUFDLEtBQUssU0FBUyxPQUFPLGlCQUFpQixHQUFHO0FBRTVDLGNBQU0sSUFBSSxLQUFLLElBQUksU0FBUztBQUM1QixVQUFFLFVBQVUsVUFBVSxJQUFJO0FBQzFCLFVBQUUsWUFBWSxJQUFJLElBQUksS0FBSyxFQUFFO0FBQzdCLFVBQUUsVUFBVSxVQUFVLElBQUk7QUFDMUIsVUFBRSxZQUFZLElBQUksSUFBSSxJQUFJLENBQUM7QUFDM0IsVUFBRSxVQUFVLFVBQVUsQ0FBQztBQUN2QixVQUFFLFlBQVksSUFBSSxJQUFJLElBQUksQ0FBQztBQUMzQixVQUFFLGdCQUFnQixtQkFBbUIsS0FBSyxFQUFFO0FBQzVDLFVBQUUsUUFBUTtBQUFBLE1BQ1o7QUFDQSxVQUFJLENBQUMsS0FBSyxTQUFTLE9BQU8saUJBQWlCLEdBQUc7QUFFNUMsY0FBTSxJQUFJLEtBQUssSUFBSSxTQUFTO0FBQzVCLFVBQUUsVUFBVSxJQUFJLFVBQVUsSUFBSTtBQUM5QixVQUFFLGFBQWEsSUFBSSxJQUFJLEVBQUU7QUFDekIsVUFBRSxVQUFVLEdBQUcsVUFBVSxJQUFJO0FBQzdCLFVBQUUsYUFBYSxJQUFJLElBQUksRUFBRTtBQUN6QixVQUFFLGdCQUFnQixtQkFBbUIsS0FBSyxHQUFHO0FBQzdDLFVBQUUsUUFBUTtBQUFBLE1BQ1o7QUFDQSxVQUFJLENBQUMsS0FBSyxTQUFTLE9BQU8sb0JBQW9CLEdBQUc7QUFFL0MsY0FBTSxJQUFJLEtBQUssSUFBSSxTQUFTO0FBQzVCLFVBQUUsVUFBVSxJQUFJLFVBQVUsSUFBSTtBQUM5QixVQUFFLFVBQVU7QUFDWixVQUFFLElBQUksSUFBSSxJQUFJLElBQUksQ0FBQyxLQUFLLEtBQUssTUFBTSxLQUFLLEtBQUssTUFBTSxLQUFLO0FBQ3hELFVBQUUsV0FBVztBQUNiLFVBQUUsVUFBVSxHQUFHLFVBQVUsSUFBSTtBQUM3QixVQUFFLFVBQVU7QUFDWixVQUFFLElBQUksSUFBSSxJQUFJLElBQUksQ0FBQyxLQUFLLEtBQUssTUFBTSxLQUFLLEtBQUssTUFBTSxLQUFLO0FBQ3hELFVBQUUsV0FBVztBQUNiLFVBQUUsZ0JBQWdCLHNCQUFzQixLQUFLLEdBQUc7QUFDaEQsVUFBRSxRQUFRO0FBQUEsTUFDWjtBQUNBLFVBQUksQ0FBQyxLQUFLLFNBQVMsT0FBTyxxQkFBcUIsR0FBRztBQUVoRCxjQUFNLElBQUksS0FBSyxJQUFJLFNBQVM7QUFDNUIsY0FBTSxLQUFLO0FBQ1gsY0FBTSxLQUFLO0FBQ1gsY0FBTSxTQUFTO0FBQ2YsY0FBTSxTQUFTO0FBQ2YsY0FBTSxTQUFTLEtBQUssS0FBSztBQUN6QixjQUFNLE9BQU8sQ0FBQyxLQUFLLEtBQUs7QUFDeEIsY0FBTSxRQUFRO0FBRWQsaUJBQVMsSUFBSSxHQUFHLElBQUksT0FBTyxLQUFLO0FBQzlCLGdCQUFNLEtBQUssSUFBSTtBQUNmLGdCQUFNLE1BQU0sSUFBSSxLQUFLO0FBQ3JCLGdCQUFNLEtBQUssY0FBQUEsUUFBTyxLQUFLLE9BQU8sUUFBUSxNQUFNLEVBQUU7QUFDOUMsZ0JBQU0sS0FBSyxjQUFBQSxRQUFPLEtBQUssT0FBTyxRQUFRLE1BQU0sRUFBRTtBQUM5QyxnQkFBTSxRQUFRLEtBQUssTUFBTTtBQUN6QixnQkFBTSxNQUFNLEtBQUssSUFBSSxLQUFLLElBQUksTUFBTSxJQUFJLElBQUksS0FBSyxFQUFFO0FBQ25ELGdCQUFNLEtBQUssS0FBSyxLQUFLLElBQUksRUFBRSxJQUFJO0FBQy9CLGdCQUFNLEtBQUssS0FBSyxLQUFLLElBQUksRUFBRSxJQUFJO0FBQy9CLGdCQUFNLEtBQUssS0FBSyxLQUFLLElBQUksRUFBRSxJQUFJO0FBQy9CLGdCQUFNLEtBQUssS0FBSyxLQUFLLElBQUksRUFBRSxJQUFJO0FBRS9CLFlBQUUsVUFBVSxLQUFLLElBQUksR0FBRyxLQUFLLEdBQUcsR0FBRyxVQUFVLE9BQU8sR0FBRztBQUN2RCxZQUFFLFlBQVksSUFBSSxJQUFJLElBQUksRUFBRTtBQUM1QixZQUFFLFVBQVUsS0FBSyxJQUFJLEtBQUssS0FBSyxHQUFHLEdBQUcsVUFBVSxPQUFPLEdBQUc7QUFDekQsWUFBRSxZQUFZLElBQUksSUFBSSxJQUFJLEVBQUU7QUFDNUIsWUFBRSxVQUFVLEtBQUssSUFBSSxHQUFHLElBQUksR0FBRyxHQUFHLFVBQVUsT0FBTyxLQUFLLElBQUksR0FBRyxNQUFNLElBQUksQ0FBQztBQUMxRSxZQUFFLFlBQVksSUFBSSxJQUFJLElBQUksRUFBRTtBQUFBLFFBQzlCO0FBRUEsaUJBQVMsSUFBSSxHQUFHLElBQUksUUFBUSxHQUFHLEtBQUs7QUFDbEMsZ0JBQU0sS0FBSyxJQUFJO0FBQ2YsZ0JBQU0sTUFBTSxJQUFJLEtBQUs7QUFDckIsZ0JBQU0sS0FBSyxjQUFBQSxRQUFPLEtBQUssT0FBTyxTQUFTLE1BQU0sT0FBTyxNQUFNLEVBQUU7QUFDNUQsZ0JBQU0sS0FBSyxjQUFBQSxRQUFPLEtBQUssT0FBTyxTQUFTLE1BQU0sT0FBTyxNQUFNLEVBQUU7QUFDNUQsZ0JBQU0sUUFBUSxLQUFLLE1BQU07QUFDekIsZ0JBQU0sTUFBTSxLQUFLLElBQUksT0FBTyxLQUFLLEVBQUU7QUFDbkMsZ0JBQU0sS0FBSyxLQUFLLEtBQUssSUFBSSxFQUFFLElBQUk7QUFDL0IsZ0JBQU0sS0FBSyxLQUFLLEtBQUssSUFBSSxFQUFFLElBQUk7QUFDL0IsZ0JBQU0sS0FBSyxLQUFLLEtBQUssSUFBSSxFQUFFLElBQUk7QUFDL0IsZ0JBQU0sS0FBSyxLQUFLLEtBQUssSUFBSSxFQUFFLElBQUk7QUFFL0IsWUFBRSxVQUFVLEtBQUssSUFBSSxHQUFHLE1BQU0sR0FBRyxHQUFHLFVBQVUsT0FBTyxHQUFHO0FBQ3hELFlBQUUsWUFBWSxJQUFJLElBQUksSUFBSSxFQUFFO0FBQUEsUUFDOUI7QUFFQSxjQUFNLE9BQU8sS0FBSyxLQUFLLElBQUksSUFBSSxJQUFJO0FBQ25DLGNBQU0sT0FBTyxLQUFLLEtBQUssSUFBSSxJQUFJLElBQUk7QUFDbkMsVUFBRSxVQUFVLFVBQVUsSUFBSTtBQUMxQixVQUFFLFdBQVcsT0FBTyxHQUFHLE9BQU8sR0FBRyxDQUFDO0FBQ2xDLFVBQUUsVUFBVSxVQUFVLElBQUk7QUFDMUIsVUFBRSxXQUFXLE9BQU8sSUFBSSxPQUFPLElBQUksR0FBRztBQUN0QyxVQUFFLFdBQVcsT0FBTyxJQUFJLE9BQU8sR0FBRyxHQUFHO0FBRXJDLFVBQUUsZ0JBQWdCLHVCQUF1QixLQUFLLEdBQUc7QUFDakQsVUFBRSxRQUFRO0FBQUEsTUFDWjtBQUFBLElBQ0Y7QUFBQSxFQUNGOzs7QUNyWUEsTUFBQUMsaUJBQW1COzs7QUNBbkIsTUFBQUMsaUJBQW1CO0FBa0JuQixNQUFNLGdCQUF3QztBQUFBLElBQzVDO0FBQUEsTUFDRSxNQUFNO0FBQUEsTUFDTixNQUFNO0FBQUEsTUFDTixVQUFVO0FBQUEsTUFDVixVQUFVO0FBQUEsTUFDVixTQUFTO0FBQUEsTUFDVCxTQUFTO0FBQUEsTUFDVCxTQUFTO0FBQUEsTUFDVCxhQUFhO0FBQUEsTUFDYixhQUFhO0FBQUEsTUFDYixZQUFZO0FBQUEsTUFDWixhQUFhO0FBQUEsTUFDYixTQUFTO0FBQUEsSUFDWDtBQUFBLElBQ0E7QUFBQSxNQUNFLE1BQU07QUFBQSxNQUNOLE1BQU07QUFBQSxNQUNOLFVBQVU7QUFBQSxNQUNWLFVBQVU7QUFBQSxNQUNWLFNBQVM7QUFBQSxNQUNULFNBQVM7QUFBQSxNQUNULFNBQVM7QUFBQSxNQUNULGFBQWE7QUFBQSxNQUNiLGFBQWE7QUFBQSxNQUNiLFlBQVk7QUFBQSxNQUNaLGFBQWE7QUFBQSxNQUNiLFNBQVM7QUFBQSxJQUNYO0FBQUEsSUFDQTtBQUFBLE1BQ0UsTUFBTTtBQUFBLE1BQ04sTUFBTTtBQUFBLE1BQ04sVUFBVTtBQUFBLE1BQ1YsVUFBVTtBQUFBLE1BQ1YsU0FBUztBQUFBLE1BQ1QsU0FBUztBQUFBLE1BQ1QsU0FBUztBQUFBLE1BQ1QsYUFBYTtBQUFBLE1BQ2IsYUFBYTtBQUFBLE1BQ2IsWUFBWTtBQUFBLE1BQ1osYUFBYTtBQUFBLE1BQ2IsU0FBUztBQUFBLElBQ1g7QUFBQSxJQUNBO0FBQUEsTUFDRSxNQUFNO0FBQUEsTUFDTixNQUFNO0FBQUEsTUFDTixVQUFVO0FBQUEsTUFDVixVQUFVO0FBQUEsTUFDVixTQUFTO0FBQUEsTUFDVCxTQUFTO0FBQUEsTUFDVCxTQUFTO0FBQUEsTUFDVCxhQUFhO0FBQUEsTUFDYixhQUFhO0FBQUEsTUFDYixZQUFZO0FBQUEsTUFDWixhQUFhO0FBQUEsTUFDYixTQUFTO0FBQUEsSUFDWDtBQUFBLElBQ0E7QUFBQSxNQUNFLE1BQU07QUFBQSxNQUNOLE1BQU07QUFBQSxNQUNOLFVBQVU7QUFBQSxNQUNWLFVBQVU7QUFBQSxNQUNWLFNBQVM7QUFBQSxNQUNULFNBQVM7QUFBQSxNQUNULFNBQVM7QUFBQSxNQUNULGFBQWE7QUFBQSxNQUNiLGFBQWE7QUFBQSxNQUNiLFlBQVk7QUFBQSxNQUNaLGFBQWE7QUFBQSxNQUNiLFNBQVM7QUFBQSxJQUNYO0FBQUEsSUFDQTtBQUFBLE1BQ0UsTUFBTTtBQUFBLE1BQ04sTUFBTTtBQUFBLE1BQ04sVUFBVTtBQUFBLE1BQ1YsVUFBVTtBQUFBLE1BQ1YsU0FBUztBQUFBLE1BQ1QsU0FBUztBQUFBLE1BQ1QsU0FBUztBQUFBLE1BQ1QsYUFBYTtBQUFBLE1BQ2IsYUFBYTtBQUFBLE1BQ2IsWUFBWTtBQUFBLE1BQ1osYUFBYTtBQUFBLE1BQ2IsU0FBUztBQUFBLElBQ1g7QUFBQSxFQUNGO0FBRU8sV0FBUyxrQkFBa0IsTUFBMkI7QUFDM0QsVUFBTSxNQUFNLGVBQUFDLFFBQU8sS0FBSyxNQUFNLEtBQUssTUFBTSxJQUFJLEdBQUcsR0FBRyxDQUFDO0FBQ3BELFdBQU8sY0FBYyxHQUFHO0FBQUEsRUFDMUI7QUFPTyxXQUFTLGdDQUFnQyxPQUFxQixNQUFzQjtBQUN6RixVQUFNLE9BQU8sa0JBQWtCLElBQUk7QUFDbkMsVUFBTSxNQUFNLHVCQUF1QixLQUFLLElBQUk7QUFDNUMsUUFBSSxNQUFNLFNBQVMsT0FBTyxHQUFHLEVBQUcsUUFBTztBQUV2QyxVQUFNLElBQUk7QUFDVixVQUFNLElBQUk7QUFDVixVQUFNLFlBQVksTUFBTSxTQUFTLGFBQWEsS0FBSyxHQUFHLENBQUM7QUFDdkQsUUFBSSxDQUFDLFVBQVcsUUFBTztBQUN2QixVQUFNLE1BQU0sVUFBVSxXQUFXO0FBQ2pDLFFBQUksVUFBVSxHQUFHLEdBQUcsR0FBRyxDQUFDO0FBR3hCLFFBQUksUUFBUSxLQUFLLE9BQU8sS0FBSyxPQUFPO0FBQ3BDLFVBQU0sT0FBTyxNQUFNO0FBQ2pCLGFBQVEsT0FBTyxRQUFTO0FBQ3hCLGNBQVEsT0FBTyxLQUFLO0FBQUEsSUFDdEI7QUFHQSxRQUFJLEtBQUs7QUFDVCxVQUFNLFdBQVcsS0FBSyxTQUFTO0FBQy9CLFVBQU0sT0FBTztBQUNiLFVBQU0sT0FBTztBQUNiLFVBQU0sS0FBSyxJQUFJLE9BQU87QUFDdEIsVUFBTSxLQUFLLElBQUksT0FBTztBQUd0QixVQUFNLFdBQVcsSUFBSSxxQkFBcUIsSUFBSSxHQUFHLElBQUksR0FBRyxJQUFJLElBQUksR0FBRyxJQUFJLEdBQUcsSUFBSSxJQUFJO0FBQ2xGLGFBQVMsYUFBYSxHQUFHLFdBQVcsNEJBQTRCLDJCQUEyQjtBQUMzRixhQUFTLGFBQWEsR0FBRyx3QkFBd0I7QUFDakQsUUFBSSxZQUFZO0FBQ2hCLFFBQUksU0FBUyxHQUFHLEdBQUcsR0FBRyxDQUFDO0FBR3ZCLFVBQU0sa0JBQWtCLENBQUMsR0FBVyxHQUFXLEdBQVcsR0FBVyxNQUFjO0FBQ2pGLFVBQUksVUFBVTtBQUNkLFVBQUksT0FBTyxJQUFJLEdBQUcsQ0FBQztBQUNuQixVQUFJLE9BQU8sSUFBSSxJQUFJLEdBQUcsQ0FBQztBQUN2QixVQUFJLGlCQUFpQixJQUFJLEdBQUcsR0FBRyxJQUFJLEdBQUcsSUFBSSxDQUFDO0FBQzNDLFVBQUksT0FBTyxJQUFJLEdBQUcsSUFBSSxJQUFJLENBQUM7QUFDM0IsVUFBSSxpQkFBaUIsSUFBSSxHQUFHLElBQUksR0FBRyxJQUFJLElBQUksR0FBRyxJQUFJLENBQUM7QUFDbkQsVUFBSSxPQUFPLElBQUksR0FBRyxJQUFJLENBQUM7QUFDdkIsVUFBSSxpQkFBaUIsR0FBRyxJQUFJLEdBQUcsR0FBRyxJQUFJLElBQUksQ0FBQztBQUMzQyxVQUFJLE9BQU8sR0FBRyxJQUFJLENBQUM7QUFDbkIsVUFBSSxpQkFBaUIsR0FBRyxHQUFHLElBQUksR0FBRyxDQUFDO0FBQ25DLFVBQUksVUFBVTtBQUFBLElBQ2hCO0FBRUEsb0JBQWdCLE1BQU0sTUFBTSxJQUFJLElBQUksRUFBRTtBQUN0QyxVQUFNLFNBQVMsSUFBSSxxQkFBcUIsTUFBTSxNQUFNLE1BQU0sT0FBTyxFQUFFO0FBQ25FLFFBQUksVUFBVTtBQUNaLGFBQU8sYUFBYSxHQUFHLFNBQVM7QUFDaEMsYUFBTyxhQUFhLEtBQUssU0FBUztBQUNsQyxhQUFPLGFBQWEsR0FBRyxTQUFTO0FBQUEsSUFDbEMsT0FBTztBQUNMLGFBQU8sYUFBYSxHQUFHLFNBQVM7QUFDaEMsYUFBTyxhQUFhLE1BQU0sS0FBSyxVQUFVO0FBQ3pDLGFBQU8sYUFBYSxHQUFHLFNBQVM7QUFBQSxJQUNsQztBQUNBLFFBQUksWUFBWTtBQUNoQixRQUFJLEtBQUs7QUFHVCxRQUFJLEtBQUs7QUFDVCxRQUFJLEtBQUs7QUFDVCxhQUFTLElBQUksR0FBRyxJQUFJLEdBQUcsS0FBSztBQUMxQixZQUFNLEtBQUssT0FBTyxLQUFLLElBQUksTUFBTSxLQUFLLElBQUksT0FBTztBQUNqRCxVQUFJLGNBQWMsV0FDZCxxQkFBcUIsT0FBTyxLQUFLLElBQUksSUFBSSxNQUN6QyxzQkFBc0IsT0FBTyxLQUFLLElBQUksSUFBSTtBQUM5QyxVQUFJLFlBQVksSUFBSSxLQUFLLElBQUk7QUFDN0IsVUFBSSxVQUFVO0FBQ2QsVUFBSSxVQUFVO0FBQ2QsVUFBSSxPQUFPLE9BQU8sSUFBSSxFQUFFO0FBQ3hCLFVBQUksY0FBYyxJQUFJLE1BQU0sS0FBSyxHQUFHLElBQUksTUFBTSxLQUFLLEdBQUcsSUFBSSxPQUFPLElBQUksS0FBSyxDQUFDO0FBQzNFLFVBQUksT0FBTztBQUFBLElBQ2I7QUFHQSxVQUFNLGFBQWEsS0FBSyxRQUFRLElBQUksS0FBSztBQUN6QyxhQUFTLElBQUksR0FBRyxJQUFJLFlBQVksS0FBSztBQUNuQyxZQUFNLEtBQUssT0FBTyxLQUFLLEtBQUssS0FBSyxLQUFLO0FBQ3RDLFlBQU0sS0FBSyxPQUFPLEtBQUssS0FBSyxLQUFLLEtBQUs7QUFDdEMsWUFBTSxLQUFLLElBQUksS0FBSyxJQUFJO0FBQ3hCLFlBQU0sS0FBSyxJQUFJLEtBQUssSUFBSTtBQUN4QixVQUFJLEtBQUs7QUFDVCxVQUFJLFVBQVUsSUFBSSxFQUFFO0FBQ3BCLFVBQUksT0FBTyxLQUFLLElBQUksS0FBSyxFQUFFO0FBQzNCLFVBQUksWUFBWSxXQUNaLElBQUksTUFBTSxJQUNSLDRCQUNBLDBCQUNGLElBQUksTUFBTSxJQUNSLDRCQUNBLHNCQUFzQixPQUFPLEtBQUssSUFBSSxJQUFJO0FBQ2hELFVBQUksU0FBUyxDQUFDLEtBQUssR0FBRyxDQUFDLEtBQUssR0FBRyxJQUFJLEVBQUU7QUFDckMsVUFBSSxRQUFRO0FBQUEsSUFDZDtBQUdBLFFBQUksWUFBWSxXQUFXLDRCQUE0QjtBQUN2RCxRQUFJLFVBQVU7QUFDZCxRQUFJLElBQUksSUFBSSxHQUFHLElBQUksSUFBSSxHQUFHLElBQUksR0FBRyxLQUFLLEtBQUssQ0FBQztBQUM1QyxRQUFJLEtBQUs7QUFDVCxRQUFJLFFBQVE7QUFHWixvQkFBZ0IsTUFBTSxNQUFNLElBQUksSUFBSSxFQUFFO0FBQ3RDLFFBQUksWUFBWTtBQUNoQixRQUFJLGNBQWMsV0FBVyxZQUFZO0FBQ3pDLFFBQUksT0FBTztBQUVYLG9CQUFnQixPQUFPLEdBQUcsT0FBTyxHQUFHLEtBQUssSUFBSSxLQUFLLElBQUksRUFBRTtBQUN4RCxRQUFJLFlBQVk7QUFDaEIsUUFBSSxjQUFjLFdBQVcsWUFBWTtBQUN6QyxRQUFJLE9BQU87QUFHWCxRQUFJLFlBQVksV0FBVyxZQUFZO0FBQ3ZDLFFBQUksT0FBTztBQUNYLFFBQUksWUFBWTtBQUNoQixRQUFJLGVBQWU7QUFDbkIsUUFBSSxTQUFTLHdDQUFVLE9BQU8sSUFBSSxPQUFPLEVBQUU7QUFHM0MsVUFBTSxRQUFRLENBQUMsR0FBRyxLQUFLLElBQUk7QUFDM0IsVUFBTSxXQUFXLE1BQU0sV0FBVztBQUNsQyxVQUFNLFdBQVcsV0FBVyxNQUFNO0FBQ2xDLFVBQU0sV0FBVyxPQUFPLFFBQVE7QUFFaEMsUUFBSSxZQUFZO0FBQ2hCLFFBQUksZUFBZTtBQUNuQixRQUFJLE9BQU87QUFFWCxVQUFNLGdCQUFnQixXQUNsQixDQUFDLEVBQUUsR0FBRyxJQUFJLElBQUksR0FBRyxHQUFHLElBQUksSUFBSSxHQUFHLEtBQUssT0FBTyxJQUFJLE1BQU0sSUFBSSxLQUFLLENBQUMsSUFDL0Q7QUFBQSxNQUNFLEVBQUUsR0FBRyxJQUFJLElBQUksSUFBSSxHQUFHLElBQUksSUFBSSxHQUFHLEtBQUssT0FBTyxJQUFJLE1BQU0sSUFBSSxLQUFLO0FBQUEsTUFDOUQsRUFBRSxHQUFHLElBQUksSUFBSSxJQUFJLEdBQUcsSUFBSSxJQUFJLEdBQUcsS0FBSyxNQUFNLElBQUksTUFBTSxJQUFJLEtBQUs7QUFBQSxJQUMvRDtBQUdKLGFBQVMsSUFBSSxHQUFHLElBQUksSUFBSSxLQUFLO0FBQzNCLFlBQU0sTUFBTyxJQUFJLEtBQU0sS0FBSyxLQUFLLElBQUksS0FBSyxJQUFJO0FBQzlDLFlBQU0sT0FBTyxLQUFLLEtBQUssSUFBSTtBQUMzQixZQUFNLEtBQUssSUFBSSxJQUFJLEtBQUssSUFBSSxHQUFHLElBQUksT0FBTztBQUMxQyxZQUFNLEtBQUssSUFBSSxJQUFJLEtBQUssSUFBSSxHQUFHLElBQUksT0FBTztBQUMxQyxZQUFNLEtBQUssTUFBTSxLQUFLLElBQUk7QUFDMUIsVUFBSSxZQUFZLFdBQVcsMkJBQTJCLEtBQUs7QUFDM0QsVUFBSSxjQUFjLE9BQU8sS0FBSyxJQUFJO0FBQ2xDLFVBQUksVUFBVTtBQUNkLFVBQUksSUFBSSxJQUFJLElBQUksSUFBSSxHQUFHLEtBQUssS0FBSyxDQUFDO0FBQ2xDLFVBQUksS0FBSztBQUFBLElBQ1g7QUFDQSxRQUFJLGNBQWM7QUFFbEIsVUFBTSxRQUFRLENBQUMsSUFBSSxRQUFRO0FBQ3pCLFlBQU0sTUFBTSxjQUFjLEdBQUc7QUFDN0IsVUFBSSxLQUFLO0FBQ1QsVUFBSSxVQUFVLElBQUksR0FBRyxJQUFJLENBQUM7QUFDMUIsVUFBSSxPQUFPLElBQUksR0FBRztBQUNsQixVQUFJLE1BQU0sSUFBSSxJQUFJLElBQUksRUFBRTtBQUd4QixVQUFJLFlBQVk7QUFDaEIsVUFBSSxTQUFTLElBQUksR0FBRyxDQUFDO0FBR3JCLFVBQUksV0FBVztBQUNmLFVBQUksWUFBWTtBQUNoQixVQUFJLGNBQWMsS0FBSztBQUN2QixVQUFJLFdBQVcsSUFBSSxHQUFHLENBQUM7QUFHdkIsVUFBSSxZQUFZO0FBQ2hCLFVBQUksY0FBYyxLQUFLO0FBQ3ZCLFVBQUksV0FBVyxJQUFJLEdBQUcsQ0FBQztBQUd2QixZQUFNLFVBQVUsSUFBSSxxQkFBcUIsR0FBRyxDQUFDLFdBQVcsTUFBTSxHQUFHLFdBQVcsSUFBSTtBQUNoRixjQUFRLGFBQWEsR0FBRyxLQUFLLE9BQU87QUFDcEMsY0FBUSxhQUFhLE1BQU0sS0FBSyxPQUFPO0FBQ3ZDLGNBQVEsYUFBYSxHQUFHLEtBQUssT0FBTztBQUNwQyxVQUFJLFlBQVk7QUFDaEIsVUFBSSxTQUFTLElBQUksR0FBRyxDQUFDO0FBR3JCLFVBQUksMkJBQTJCO0FBQy9CLFVBQUksY0FBYztBQUNsQixVQUFJLFlBQVk7QUFDaEIsZUFBUyxJQUFJLEdBQUcsSUFBSSxHQUFHLEtBQUs7QUFDMUIsY0FBTSxLQUFLLE1BQU0sSUFBSSxNQUFNLEtBQUssSUFBSSxPQUFPO0FBQzNDLFlBQUksVUFBVTtBQUNkLFlBQUksT0FBTyxLQUFLLEVBQUU7QUFDbEIsWUFBSSxPQUFPLElBQUksS0FBSyxDQUFDO0FBQ3JCLFlBQUksT0FBTztBQUFBLE1BQ2I7QUFDQSxVQUFJLFFBQVE7QUFBQSxJQUNkLENBQUM7QUFHRCxVQUFNLFFBQVEsSUFBSSxPQUFPO0FBQ3pCLFVBQU0sUUFBUSxJQUFJLE9BQU87QUFDekIsVUFBTSxXQUFXO0FBQ2pCLFFBQUksS0FBSztBQUNULFFBQUksVUFBVSxPQUFPLEtBQUs7QUFDMUIsUUFBSSxPQUFPLElBQUk7QUFFZixRQUFJLFlBQVk7QUFDaEIsUUFBSSxVQUFVO0FBQ2QsUUFBSSxVQUFVLENBQUMsV0FBVyxHQUFHLENBQUMsV0FBVyxHQUFHLFVBQVUsVUFBVSxDQUFDO0FBQ2pFLFFBQUksS0FBSztBQUNULFFBQUksWUFBWTtBQUNoQixRQUFJLGNBQWM7QUFDbEIsUUFBSSxXQUFXLENBQUMsV0FBVyxJQUFJLEtBQUssQ0FBQyxXQUFXLElBQUksS0FBSyxXQUFXLEdBQUcsV0FBVyxDQUFDO0FBQ25GLFFBQUksWUFBWTtBQUNoQixRQUFJLE9BQU87QUFDWCxRQUFJLFlBQVk7QUFDaEIsUUFBSSxlQUFlO0FBQ25CLFFBQUksU0FBUyxLQUFLLFVBQVUsR0FBRyxDQUFDO0FBQ2hDLFFBQUksUUFBUTtBQUVaLFFBQUksUUFBUTtBQUNaLGNBQVUsUUFBUTtBQUNsQixXQUFPO0FBQUEsRUFDVDs7O0FDclZBLE1BQUFDLGlCQUFtQjtBQW9CWixNQUFNLG9CQUFOLE1BQXdCO0FBQUEsSUFDckI7QUFBQSxJQUNBO0FBQUEsSUFjQSxPQUFrQjtBQUFBLElBQ2xCLGVBQThCO0FBQUE7QUFBQSxJQUc5QixrQkFBa0I7QUFBQSxJQUNsQixpQkFBaUI7QUFBQSxJQUNqQixlQUFlO0FBQUEsSUFDZixjQUFjO0FBQUEsSUFDZCxrQkFBa0I7QUFBQSxJQUNsQixpQkFBaUI7QUFBQSxJQUNqQixnQkFBZ0I7QUFBQSxJQUNoQixlQUFlO0FBQUEsSUFFZixpQkFBbUM7QUFBQSxJQUNuQyxvQkFBc0M7QUFBQSxJQUN0QyxnQkFBZ0I7QUFBQSxJQUNoQixnQkFBNEI7QUFBQTtBQUFBLElBRzVCLGlCQUFpQjtBQUFBLElBQ2pCLGlCQUE2QjtBQUFBO0FBQUEsSUFHN0IsZ0JBQStCO0FBQUEsSUFDL0IsY0FBYztBQUFBLElBQ2QsY0FBYztBQUFBLElBQ2QsYUFBYTtBQUFBLElBQ2IsZ0JBQWdCO0FBQUEsSUFDaEIsbUJBQWtDO0FBQUE7QUFBQSxJQUdsQztBQUFBLElBQ0E7QUFBQSxJQUNBO0FBQUEsSUFFUixZQUNFLE9BQ0EsV0FDQSxZQUNBLGdCQUNBO0FBQ0EsV0FBSyxRQUFRO0FBQ2IsV0FBSyxZQUFZO0FBQ2pCLFdBQUssYUFBYTtBQUNsQixXQUFLLGlCQUFpQjtBQUV0QixVQUFJLE9BQU8sYUFBYSxtQkFBbUIsRUFBRSxTQUFTO0FBQ3BELGFBQUssT0FBTztBQUFBLE1BQ2Q7QUFHQSxXQUFLLE1BQU0sTUFBTSxPQUFPLG1CQUFtQjtBQUUzQyxXQUFLLGFBQWE7QUFDbEIsV0FBSyxZQUFZO0FBQUEsSUFDbkI7QUFBQSxJQUVRLGVBQXFCO0FBQzNCLFlBQU0sS0FBSyxLQUFLLE1BQU0sTUFBTTtBQUM1QixVQUFJLENBQUMsR0FBSTtBQUNULFdBQUssT0FBTztBQUFBLFFBQ1YsTUFBTSxHQUFHLE9BQU8sZUFBQUMsUUFBTyxNQUFNLFNBQVMsU0FBUyxJQUFJO0FBQUEsUUFDbkQsT0FBTyxHQUFHLE9BQU8sZUFBQUEsUUFBTyxNQUFNLFNBQVMsU0FBUyxLQUFLO0FBQUEsUUFDckQsR0FBRyxHQUFHLE9BQU8sZUFBQUEsUUFBTyxNQUFNLFNBQVMsU0FBUyxDQUFDO0FBQUEsUUFDN0MsR0FBRyxHQUFHLE9BQU8sZUFBQUEsUUFBTyxNQUFNLFNBQVMsU0FBUyxDQUFDO0FBQUEsUUFDN0MsT0FBTyxHQUFHLE9BQU8sZUFBQUEsUUFBTyxNQUFNLFNBQVMsU0FBUyxLQUFLO0FBQUEsUUFDckQsT0FBTyxHQUFHLE9BQU8sZUFBQUEsUUFBTyxNQUFNLFNBQVMsU0FBUyxLQUFLO0FBQUEsUUFDckQsR0FBRyxHQUFHLE9BQU8sZUFBQUEsUUFBTyxNQUFNLFNBQVMsU0FBUyxDQUFDO0FBQUEsUUFDN0MsR0FBRyxHQUFHLE9BQU8sZUFBQUEsUUFBTyxNQUFNLFNBQVMsU0FBUyxDQUFDO0FBQUEsUUFDN0MsT0FBTyxHQUFHLE9BQU8sZUFBQUEsUUFBTyxNQUFNLFNBQVMsU0FBUyxLQUFLO0FBQUEsUUFDckQsSUFBSSxHQUFHLE9BQU8sZUFBQUEsUUFBTyxNQUFNLFNBQVMsU0FBUyxFQUFFO0FBQUEsUUFDL0MsR0FBRyxHQUFHLE9BQU8sZUFBQUEsUUFBTyxNQUFNLFNBQVMsU0FBUyxDQUFDO0FBQUEsTUFDL0M7QUFFQSxTQUFHLEdBQUcsV0FBVyxDQUFDLE9BQXNCO0FBQ3RDLFlBQUksR0FBRyxPQUFRO0FBQ2YsYUFBSyxVQUFVO0FBQ2YsY0FBTSxPQUFPLEdBQUc7QUFDaEIsWUFBSSxTQUFTLGVBQWUsU0FBUyxRQUFRO0FBQzNDLGVBQUssT0FBTztBQUNaLGVBQUssZUFBZTtBQUNwQixlQUFLLGdCQUFnQjtBQUFBLFFBQ3ZCLFdBQVcsU0FBUyxnQkFBZ0IsU0FBUyxRQUFRO0FBQ25ELGVBQUssT0FBTztBQUNaLGVBQUssZUFBZTtBQUNwQixlQUFLLGdCQUFnQjtBQUFBLFFBQ3ZCO0FBRUEsWUFBSSxTQUFTLFdBQVcsU0FBUyxXQUFXLFNBQVMsUUFBUTtBQUMzRCxlQUFLLE9BQU87QUFDWixlQUFLLGVBQWU7QUFDcEIsZUFBSyxpQkFBaUI7QUFDdEIsZUFBSyxnQkFBZ0I7QUFBQSxRQUN2QixXQUNFLFNBQVMsVUFDVCxTQUFTLGVBQ1QsU0FBUyxnQkFDVCxTQUFTLGFBQ1QsU0FBUyxRQUNUO0FBQ0EsZUFBSyxPQUFPO0FBQ1osZUFBSyxjQUFjO0FBQ25CLGVBQUssaUJBQWlCO0FBQUEsUUFDeEI7QUFBQSxNQUNGLENBQUM7QUFFRCxTQUFHLEdBQUcsU0FBUyxDQUFDLE9BQXNCO0FBQ3BDLGNBQU0sT0FBTyxHQUFHO0FBQ2hCLFlBQUksU0FBUyxXQUFXLFNBQVMsV0FBVyxTQUFTLFFBQVE7QUFDM0QsY0FBSSxLQUFLLGNBQWM7QUFDckIsaUJBQUssZUFBZTtBQUNwQixpQkFBSyxZQUFZLFFBQVE7QUFBQSxVQUMzQjtBQUFBLFFBQ0YsV0FDRSxTQUFTLFVBQ1QsU0FBUyxlQUNULFNBQVMsZ0JBQ1QsU0FBUyxhQUNULFNBQVMsUUFDVDtBQUNBLGNBQUksS0FBSyxhQUFhO0FBQ3BCLGlCQUFLLGNBQWM7QUFDbkIsaUJBQUssWUFBWSxPQUFPO0FBQUEsVUFDMUI7QUFBQSxRQUNGO0FBQUEsTUFDRixDQUFDO0FBQUEsSUFDSDtBQUFBLElBRVEsY0FBb0I7QUFDMUIsV0FBSyxNQUFNLE1BQU0sR0FBRyxlQUFlLENBQUMsTUFBNEI7QUFDOUQsWUFBSSxFQUFFLFVBQVU7QUFDZCxjQUFJLEtBQUssa0JBQWtCLEVBQUUsTUFBTSxFQUFFLFFBQVE7QUFDM0MsaUJBQUssT0FBTztBQUNaLGtCQUFNLEtBQUssRUFBRSxJQUFJLEtBQUs7QUFDdEIsa0JBQU0sS0FBSyxFQUFFLElBQUksS0FBSztBQUN0QixnQkFBSSxLQUFLLE1BQU0sSUFBSSxFQUFFLElBQUksSUFBSTtBQUMzQixtQkFBSyxhQUFhO0FBQUEsWUFDcEI7QUFFQSxnQkFBSSxDQUFDLEtBQUssaUJBQWlCLEtBQUssT0FBTyxLQUFLLElBQUksRUFBRSxJQUFJLEtBQUssSUFBSSxFQUFFLElBQUksTUFBTTtBQUN6RSxtQkFBSyxnQkFBZ0I7QUFDckIsbUJBQUssb0JBQW9CO0FBQUEsWUFDM0I7QUFDQSxpQkFBSyxlQUFlLEtBQUssZUFBZSxFQUFFLENBQUM7QUFBQSxVQUM3QztBQUFBLFFBQ0YsT0FBTztBQUNMLGVBQUssT0FBTztBQUNaLGVBQUssZUFBZSxLQUFLLGVBQWUsRUFBRSxDQUFDO0FBQUEsUUFDN0M7QUFBQSxNQUNGLENBQUM7QUFFRCxXQUFLLE1BQU0sTUFBTSxHQUFHLGVBQWUsQ0FBQyxNQUE0QjtBQUM5RCxhQUFLLFVBQVU7QUFDZixZQUFJLEtBQUssV0FBVyxFQUFFLEdBQUcsRUFBRSxDQUFDLEVBQUc7QUFFL0IsWUFBSSxFQUFFLFVBQVU7QUFDZCxlQUFLLE9BQU87QUFDWixjQUFJLEVBQUUsSUFBSSxLQUFLLE1BQU0sTUFBTSxRQUFRLE1BQU07QUFDdkMsaUJBQUssZ0JBQWdCLEVBQUU7QUFDdkIsaUJBQUssY0FBYyxFQUFFO0FBQ3JCLGlCQUFLLGNBQWMsRUFBRTtBQUNyQixpQkFBSyxhQUFhO0FBQ2xCLGlCQUFLLGdCQUFnQjtBQUNyQixpQkFBSyxlQUFlLEtBQUssZUFBZSxFQUFFLENBQUM7QUFBQSxVQUM3QyxPQUFPO0FBRUwsaUJBQUssbUJBQW1CLEVBQUU7QUFDMUIsaUJBQUssa0JBQWtCO0FBQ3ZCLGlCQUFLLGlCQUFpQjtBQUFBLFVBQ3hCO0FBQUEsUUFDRixPQUFPO0FBQ0wsZUFBSyxPQUFPO0FBQ1osZUFBSyxlQUFlLEtBQUssZUFBZSxFQUFFLENBQUM7QUFDM0MsY0FBSSxFQUFFLGdCQUFnQixHQUFHO0FBQ3ZCLGlCQUFLLGlCQUFpQjtBQUN0QixpQkFBSyxpQkFBaUI7QUFBQSxVQUN4QixXQUFXLEVBQUUsZUFBZSxHQUFHO0FBQzdCLGlCQUFLLGtCQUFrQjtBQUN2QixpQkFBSyxpQkFBaUI7QUFBQSxVQUN4QjtBQUFBLFFBQ0Y7QUFBQSxNQUNGLENBQUM7QUFFRCxXQUFLLE1BQU0sTUFBTSxHQUFHLGFBQWEsQ0FBQyxNQUE0QjtBQUM1RCxZQUFJLEVBQUUsVUFBVTtBQUNkLGNBQUksS0FBSyxrQkFBa0IsRUFBRSxJQUFJO0FBQy9CLGdCQUFJLENBQUMsS0FBSyxjQUFjLENBQUMsS0FBSyxpQkFBaUIsQ0FBQyxLQUFLLFdBQVcsRUFBRSxHQUFHLEVBQUUsQ0FBQyxHQUFHO0FBQ3pFLG1CQUFLLG9CQUFvQjtBQUFBLFlBQzNCO0FBQ0EsaUJBQUssZ0JBQWdCO0FBQUEsVUFDdkI7QUFDQSxjQUFJLEtBQUsscUJBQXFCLEVBQUUsSUFBSTtBQUNsQyxpQkFBSyxtQkFBbUI7QUFDeEIsZ0JBQUksS0FBSyxpQkFBaUI7QUFDeEIsbUJBQUssa0JBQWtCO0FBQ3ZCLG1CQUFLLFlBQVksUUFBUTtBQUFBLFlBQzNCO0FBQUEsVUFDRjtBQUFBLFFBQ0YsT0FBTztBQUVMLGNBQUksRUFBRSxXQUFXLEtBQUssS0FBSyxnQkFBZ0I7QUFDekMsaUJBQUssaUJBQWlCO0FBQ3RCLGlCQUFLLFlBQVksT0FBTztBQUFBLFVBQzFCLFdBQVcsRUFBRSxXQUFXLEtBQUssS0FBSyxpQkFBaUI7QUFDakQsaUJBQUssa0JBQWtCO0FBQ3ZCLGlCQUFLLFlBQVksUUFBUTtBQUFBLFVBQzNCLE9BQU87QUFFTCxnQkFBSSxLQUFLLGtCQUFrQixDQUFDLEVBQUUsZ0JBQWdCLEdBQUc7QUFDL0MsbUJBQUssaUJBQWlCO0FBQ3RCLG1CQUFLLFlBQVksT0FBTztBQUFBLFlBQzFCO0FBQ0EsZ0JBQUksS0FBSyxtQkFBbUIsQ0FBQyxFQUFFLGVBQWUsR0FBRztBQUMvQyxtQkFBSyxrQkFBa0I7QUFDdkIsbUJBQUssWUFBWSxRQUFRO0FBQUEsWUFDM0I7QUFBQSxVQUNGO0FBQUEsUUFDRjtBQUFBLE1BQ0YsQ0FBQztBQUFBLElBQ0g7QUFBQSxJQUVRLFlBQVksTUFBdUI7QUFDekMsV0FBSyxvQkFBb0I7QUFDekIsVUFBSSxLQUFLLG1CQUFtQixNQUFNO0FBRWhDLGNBQU0sUUFBbUIsU0FBUyxXQUFXLFVBQVU7QUFDdkQsYUFBSyxpQkFBaUIsS0FBSyxXQUFXLEtBQUssSUFBSSxRQUFRO0FBQUEsTUFDekQ7QUFBQSxJQUNGO0FBQUEsSUFFUSxXQUFXLE1BQTBCO0FBQzNDLFVBQUksU0FBUyxVQUFVO0FBQ3JCLGVBQU8sS0FBSyxtQkFBbUIsS0FBSyxnQkFBZ0IsS0FBSyxtQkFBbUIsS0FBSztBQUFBLE1BQ25GO0FBQ0EsYUFBTyxLQUFLLGtCQUFrQixLQUFLLGVBQWUsS0FBSyxrQkFBa0IsS0FBSztBQUFBLElBQ2hGO0FBQUE7QUFBQSxJQUdBLHFCQUFxQixNQUF1QjtBQUMxQyxXQUFLLFVBQVU7QUFDZixXQUFLLE9BQU87QUFDWixVQUFJLFNBQVMsVUFBVTtBQUNyQixhQUFLLGtCQUFrQjtBQUFBLE1BQ3pCLE9BQU87QUFDTCxhQUFLLGlCQUFpQjtBQUFBLE1BQ3hCO0FBQ0EsV0FBSyxpQkFBaUI7QUFBQSxJQUN4QjtBQUFBLElBRUEsbUJBQW1CLE1BQXVCO0FBQ3hDLFVBQUksU0FBUyxZQUFZLEtBQUssaUJBQWlCO0FBQzdDLGFBQUssa0JBQWtCO0FBQ3ZCLGFBQUssWUFBWSxRQUFRO0FBQUEsTUFDM0IsV0FBVyxTQUFTLFdBQVcsS0FBSyxnQkFBZ0I7QUFDbEQsYUFBSyxpQkFBaUI7QUFDdEIsYUFBSyxZQUFZLE9BQU87QUFBQSxNQUMxQjtBQUFBLElBQ0Y7QUFBQSxJQUVBLGFBQW1CO0FBQ2pCLFdBQUssa0JBQWtCO0FBQ3ZCLFdBQUssaUJBQWlCO0FBQ3RCLFdBQUssZUFBZTtBQUNwQixXQUFLLGNBQWM7QUFDbkIsV0FBSyxrQkFBa0I7QUFDdkIsV0FBSyxpQkFBaUI7QUFDdEIsV0FBSyxnQkFBZ0I7QUFDckIsV0FBSyxlQUFlO0FBQ3BCLFdBQUssaUJBQWlCO0FBQ3RCLFdBQUssb0JBQW9CO0FBQUEsSUFDM0I7QUFBQSxJQUVBLE9BQXlCO0FBQ3ZCLFVBQUksV0FBVztBQUdmLFVBQUksS0FBSyxNQUFNO0FBQ2IsWUFBSSxLQUFLLEtBQUssS0FBSyxVQUFVLEtBQUssS0FBSyxFQUFFLE9BQVEsYUFBWTtBQUM3RCxZQUFJLEtBQUssS0FBSyxNQUFNLFVBQVUsS0FBSyxLQUFLLEVBQUUsT0FBUSxhQUFZO0FBQzlELFlBQUksYUFBYSxHQUFHO0FBQ2xCLGVBQUssT0FBTztBQUNaLGVBQUssZUFBZTtBQUFBLFFBQ3RCO0FBQUEsTUFDRjtBQUdBLFVBQUksZUFBZTtBQUNuQixVQUFJLGNBQWM7QUFDbEIsVUFBSSxnQkFBZ0I7QUFDcEIsVUFBSSxhQUF5QjtBQUU3QixZQUFNLE9BQU8sVUFBVSxjQUFjLFVBQVUsWUFBWSxJQUFJLENBQUM7QUFDaEUsaUJBQVcsT0FBTyxNQUFNO0FBQ3RCLFlBQUksQ0FBQyxJQUFLO0FBQ1YsY0FBTSxRQUFRLElBQUksS0FBSyxDQUFDLEtBQUs7QUFDN0IsY0FBTSxRQUFRLElBQUksUUFBUSxFQUFFLEdBQUcsV0FBVztBQUMxQyxjQUFNLFNBQVMsSUFBSSxRQUFRLEVBQUUsR0FBRyxXQUFXO0FBQzNDLFlBQUksVUFBVTtBQUNkLFlBQUksS0FBSyxJQUFJLEtBQUssSUFBSSxLQUFNLFdBQVU7QUFDdEMsWUFBSSxNQUFPLFdBQVU7QUFDckIsWUFBSSxPQUFRLFdBQVU7QUFFdEIsWUFBSSxVQUFVLEtBQU0sY0FBYTtBQUFBLGlCQUN4QixVQUFVLElBQUssY0FBYTtBQUVyQyxZQUFJLEtBQUssSUFBSSxPQUFPLElBQUksTUFBTTtBQUM1QixxQkFBVztBQUNYLGVBQUssT0FBTztBQUNaLGVBQUssZUFBZTtBQUNwQixlQUFLLFVBQVU7QUFBQSxRQUNqQjtBQUdBLFlBQ0UsSUFBSSxRQUFRLENBQUMsR0FBRyxXQUNoQixJQUFJLFFBQVEsQ0FBQyxHQUFHLFdBQ2hCLElBQUksUUFBUSxDQUFDLEdBQUcsV0FDaEIsSUFBSSxRQUFRLENBQUMsR0FBRyxTQUNoQjtBQUNBLHlCQUFlO0FBQ2YsZUFBSyxPQUFPO0FBQ1osZUFBSyxVQUFVO0FBQUEsUUFDakI7QUFFQSxZQUNFLElBQUksUUFBUSxDQUFDLEdBQUcsV0FDaEIsSUFBSSxRQUFRLENBQUMsR0FBRyxXQUNoQixJQUFJLFFBQVEsQ0FBQyxHQUFHLFdBQ2hCLElBQUksUUFBUSxDQUFDLEdBQUcsU0FDaEI7QUFDQSx3QkFBYztBQUNkLGVBQUssT0FBTztBQUNaLGVBQUssVUFBVTtBQUFBLFFBQ2pCO0FBQ0EsWUFBSSxJQUFJLFFBQVEsQ0FBQyxHQUFHLFdBQVcsSUFBSSxRQUFRLENBQUMsR0FBRyxTQUFTO0FBQ3RELDBCQUFnQjtBQUNoQixlQUFLLE9BQU87QUFDWixlQUFLLFVBQVU7QUFBQSxRQUNqQjtBQUFBLE1BQ0Y7QUFHQSxVQUFJLGdCQUFnQixDQUFDLEtBQUssZUFBZTtBQUN2QyxhQUFLLGdCQUFnQjtBQUNyQixhQUFLLGlCQUFpQjtBQUFBLE1BQ3hCLFdBQVcsQ0FBQyxnQkFBZ0IsS0FBSyxlQUFlO0FBQzlDLGFBQUssZ0JBQWdCO0FBQ3JCLGFBQUssWUFBWSxRQUFRO0FBQUEsTUFDM0I7QUFFQSxVQUFJLGVBQWUsQ0FBQyxLQUFLLGNBQWM7QUFDckMsYUFBSyxlQUFlO0FBQ3BCLGFBQUssaUJBQWlCO0FBQUEsTUFDeEIsV0FBVyxDQUFDLGVBQWUsS0FBSyxjQUFjO0FBQzVDLGFBQUssZUFBZTtBQUNwQixhQUFLLFlBQVksT0FBTztBQUFBLE1BQzFCO0FBRUEsVUFBSSxpQkFBaUIsQ0FBQyxLQUFLLGdCQUFnQjtBQUN6QyxhQUFLLGdCQUFnQjtBQUFBLE1BQ3ZCO0FBQ0EsVUFBSSxlQUFlLEtBQUssS0FBSyxtQkFBbUIsR0FBRztBQUNqRCxhQUFLLGdCQUFnQjtBQUFBLE1BQ3ZCO0FBQ0EsV0FBSyxpQkFBaUI7QUFDdEIsV0FBSyxpQkFBaUI7QUFHdEIsVUFBSSxLQUFLLGtCQUFrQixDQUFDLEtBQUssV0FBVyxLQUFLLGNBQWMsR0FBRztBQUNoRSxhQUFLLGlCQUFpQjtBQUFBLE1BQ3hCO0FBRUEsWUFBTSxRQUEwQjtBQUFBLFFBQzlCLFVBQVUsZUFBQUEsUUFBTyxLQUFLLE1BQU0sVUFBVSxJQUFJLENBQUM7QUFBQSxRQUMzQyxjQUFjLEtBQUssU0FBUyxXQUFXLEtBQUssU0FBUyxVQUFVLEtBQUssZUFBZTtBQUFBLFFBQ25GLGdCQUFnQixLQUFLO0FBQUEsUUFDckIsa0JBQWtCLEtBQUs7QUFBQSxRQUN2QixnQkFBZ0IsS0FBSztBQUFBLFFBQ3JCLFNBQVMsS0FBSztBQUFBLFFBQ2QsTUFBTSxLQUFLO0FBQUEsTUFDYjtBQUVBLFdBQUssb0JBQW9CO0FBQ3pCLFdBQUssZ0JBQWdCO0FBQ3JCLFdBQUssZ0JBQWdCO0FBQ3JCLGFBQU87QUFBQSxJQUNUO0FBQUEsSUFFQSxVQUFxQjtBQUNuQixhQUFPLEtBQUs7QUFBQSxJQUNkO0FBQUEsSUFFQSxxQkFBMkI7QUFDekIsV0FBSyxlQUFlO0FBQUEsSUFDdEI7QUFBQSxFQUNGOzs7QUMvYUEsTUFBQUMsaUJBQW1CO0FBa0JuQixXQUFTLG1CQUFtQixNQUFrQztBQUM1RCxVQUFNLFFBQXNCLENBQUM7QUFFN0IsUUFBSSxTQUFTLFVBQVU7QUFFckIsWUFBTSxVQUFxQjtBQUFBLFFBQ3pCLEVBQUUsR0FBRyxPQUFPLEdBQUcsS0FBSztBQUFBLFFBQ3BCLEVBQUUsR0FBRyxNQUFNLEdBQUcsS0FBSztBQUFBLE1BQ3JCO0FBQ0EsaUJBQVcsS0FBSyxTQUFTO0FBQ3ZCLGNBQU0sTUFBaUIsQ0FBQztBQUN4QixjQUFNLFFBQVE7QUFDZCxpQkFBUyxJQUFJLEdBQUcsS0FBSyxPQUFPLEtBQUs7QUFDL0IsZ0JBQU0sSUFBSSxJQUFJO0FBQ2QsZ0JBQU0sUUFBUSxJQUFJLEtBQUssS0FBSztBQUM1QixnQkFBTSxJQUFJLE9BQU8sSUFBSTtBQUNyQixjQUFJLEtBQUs7QUFBQSxZQUNQLEdBQUcsRUFBRSxJQUFJLEtBQUssSUFBSSxLQUFLLElBQUk7QUFBQSxZQUMzQixHQUFHLEVBQUUsSUFBSSxLQUFLLElBQUksS0FBSyxJQUFJO0FBQUEsVUFDN0IsQ0FBQztBQUFBLFFBQ0g7QUFDQSxjQUFNLEtBQUssRUFBRSxRQUFRLEtBQUssWUFBWSxNQUFNLENBQUM7QUFBQSxNQUMvQztBQUFBLElBQ0YsV0FBVyxTQUFTLFlBQVk7QUFFOUIsWUFBTSxVQUFxQixDQUFDO0FBQzVCLFlBQU0sV0FBc0IsQ0FBQztBQUM3QixZQUFNLFFBQVE7QUFDZCxlQUFTLElBQUksR0FBRyxLQUFLLE9BQU8sS0FBSztBQUMvQixjQUFNLElBQUksSUFBSTtBQUNkLGNBQU0sSUFBSSxRQUFRLElBQUk7QUFDdEIsY0FBTSxPQUFPLElBQUksT0FBTyxLQUFLLEtBQU0sSUFBSSxRQUFRLE9BQVEsS0FBSyxFQUFFLElBQUksUUFBUTtBQUMxRSxjQUFNLElBQUksT0FBTyxLQUFLLElBQUksSUFBSSxLQUFLLEtBQUssSUFBSSxJQUFJLE9BQU87QUFDdkQsZ0JBQVEsS0FBSyxFQUFFLEdBQUcsRUFBRSxDQUFDO0FBQUEsTUFDdkI7QUFDQSxlQUFTLElBQUksR0FBRyxLQUFLLE9BQU8sS0FBSztBQUMvQixjQUFNLElBQUksSUFBSTtBQUNkLGNBQU0sSUFBSSxPQUFPLElBQUk7QUFDckIsY0FBTSxPQUFPLElBQUksT0FBTyxLQUFLLEtBQU0sSUFBSSxRQUFRLE9BQVEsS0FBSyxFQUFFLElBQUksUUFBUTtBQUMxRSxjQUFNLElBQUksT0FBTyxLQUFLLElBQUksSUFBSSxLQUFLLEtBQUssSUFBSSxJQUFJLE9BQU87QUFDdkQsaUJBQVMsS0FBSyxFQUFFLEdBQUcsRUFBRSxDQUFDO0FBQUEsTUFDeEI7QUFDQSxZQUFNLEtBQUssRUFBRSxRQUFRLFNBQVMsWUFBWSxNQUFNLENBQUM7QUFDakQsWUFBTSxLQUFLLEVBQUUsUUFBUSxVQUFVLFlBQVksTUFBTSxDQUFDO0FBQUEsSUFDcEQsV0FBVyxTQUFTLFdBQVc7QUFFN0IsWUFBTSxPQUFPO0FBQ2IsWUFBTSxhQUFhO0FBQ25CLFlBQU0sSUFBSTtBQUNWLGlCQUFXLE9BQU8sQ0FBQyxJQUFJLENBQUMsR0FBRztBQUN6QixjQUFNLE1BQWlCLENBQUM7QUFDeEIsY0FBTSxRQUFRO0FBQ2QsaUJBQVMsSUFBSSxHQUFHLEtBQUssT0FBTyxLQUFLO0FBQy9CLGdCQUFNLElBQUssSUFBSSxRQUFTLEtBQUssS0FBSztBQUNsQyxjQUFJLEtBQUs7QUFBQSxZQUNQLEdBQUcsTUFBTSxhQUFhLEtBQUssSUFBSSxDQUFDLElBQUk7QUFBQSxZQUNwQyxHQUFHLE9BQU8sS0FBSyxJQUFJLENBQUMsSUFBSSxJQUFJO0FBQUEsVUFDOUIsQ0FBQztBQUFBLFFBQ0g7QUFDQSxjQUFNLEtBQUssRUFBRSxRQUFRLEtBQUssWUFBWSxLQUFLLENBQUM7QUFBQSxNQUM5QztBQUVBLFlBQU0sS0FBSztBQUFBLFFBQ1QsUUFBUTtBQUFBLFVBQ04sRUFBRSxHQUFHLE9BQU8sR0FBRyxPQUFPLEtBQUs7QUFBQSxVQUMzQixFQUFFLEdBQUcsR0FBSyxHQUFHLE9BQU8sS0FBSztBQUFBLFVBQ3pCLEVBQUUsR0FBRyxNQUFNLEdBQUcsT0FBTyxLQUFLO0FBQUEsUUFDNUI7QUFBQSxRQUNBLFlBQVk7QUFBQSxNQUNkLENBQUM7QUFBQSxJQUNILFdBQVcsU0FBUyxZQUFZO0FBRTlCLFlBQU0sS0FBSztBQUFBLFFBQ1QsUUFBUTtBQUFBLFVBQ04sRUFBRSxHQUFHLE9BQU8sR0FBRyxNQUFNO0FBQUEsVUFDckIsRUFBRSxHQUFHLE9BQU8sR0FBRyxNQUFNO0FBQUEsVUFDckIsRUFBRSxHQUFHLE9BQU8sR0FBRyxNQUFNO0FBQUEsUUFDdkI7QUFBQSxRQUNBLFlBQVk7QUFBQSxNQUNkLENBQUM7QUFDRCxZQUFNLEtBQUs7QUFBQSxRQUNULFFBQVE7QUFBQSxVQUNOLEVBQUUsR0FBRyxNQUFNLEdBQUcsTUFBTTtBQUFBLFVBQ3BCLEVBQUUsR0FBRyxNQUFNLEdBQUcsTUFBTTtBQUFBLFVBQ3BCLEVBQUUsR0FBRyxNQUFNLEdBQUcsTUFBTTtBQUFBLFFBQ3RCO0FBQUEsUUFDQSxZQUFZO0FBQUEsTUFDZCxDQUFDO0FBQUEsSUFDSCxXQUFXLFNBQVMsVUFBVTtBQUU1QixZQUFNLEtBQUs7QUFBQSxRQUNULFFBQVE7QUFBQSxVQUNOLEVBQUUsR0FBRyxNQUFNLEdBQUcsTUFBTTtBQUFBLFVBQ3BCLEVBQUUsR0FBRyxHQUFLLEdBQUcsTUFBTTtBQUFBLFVBQ25CLEVBQUUsR0FBRyxLQUFLLEdBQUcsTUFBTTtBQUFBLFFBQ3JCO0FBQUEsUUFDQSxZQUFZO0FBQUEsTUFDZCxDQUFDO0FBQ0QsWUFBTSxLQUFLO0FBQUEsUUFDVCxRQUFRO0FBQUEsVUFDTixFQUFFLEdBQUcsS0FBSyxHQUFHLE1BQU07QUFBQSxVQUNuQixFQUFFLEdBQUcsR0FBSyxHQUFHLE1BQU07QUFBQSxVQUNuQixFQUFFLEdBQUcsTUFBTSxHQUFHLE1BQU07QUFBQSxRQUN0QjtBQUFBLFFBQ0EsWUFBWTtBQUFBLE1BQ2QsQ0FBQztBQUVELFlBQU0sS0FBSztBQUFBLFFBQ1QsUUFBUTtBQUFBLFVBQ04sRUFBRSxHQUFHLE9BQU8sR0FBRyxLQUFLO0FBQUEsVUFDcEIsRUFBRSxHQUFHLE1BQU0sR0FBRyxLQUFLO0FBQUEsUUFDckI7QUFBQSxRQUNBLFlBQVk7QUFBQSxNQUNkLENBQUM7QUFBQSxJQUNIO0FBRUEsV0FBTztBQUFBLEVBQ1Q7QUFFQSxNQUFNLGFBQWEsb0JBQUksSUFBZ0M7QUFFdkQsV0FBUyxlQUFlLE1BQWtDO0FBQ3hELFFBQUksU0FBUyxXQUFXLElBQUksSUFBSTtBQUNoQyxRQUFJLENBQUMsUUFBUTtBQUNYLGVBQVMsbUJBQW1CLElBQUk7QUFDaEMsaUJBQVcsSUFBSSxNQUFNLE1BQU07QUFBQSxJQUM3QjtBQUNBLFdBQU87QUFBQSxFQUNUO0FBTU8sV0FBUyxhQUNkLEdBQ0EsTUFDQSxTQUNBLFNBQ0EsWUFDQSxXQUFXLEdBQ1gsY0FBYyxHQUNMO0FBQ1QsVUFBTSxRQUFRLGVBQWUsSUFBSTtBQUNqQyxVQUFNLFVBQVUsZUFBQUMsUUFBTyxLQUFLLE1BQU0sVUFBVSxHQUFHLENBQUM7QUFHaEQsUUFBSSxZQUFZO0FBQ2hCLGVBQVcsS0FBSyxPQUFPO0FBQ3JCLG1CQUFhLEtBQUssSUFBSSxHQUFHLEVBQUUsT0FBTyxTQUFTLENBQUM7QUFBQSxJQUM5QztBQUVBLFVBQU0sWUFBWSxVQUFVO0FBQzVCLFFBQUksV0FBVztBQUNmLFFBQUksTUFBZSxFQUFFLEdBQUcsU0FBUyxHQUFHLFFBQVE7QUFFNUMsZUFBVyxVQUFVLE9BQU87QUFDMUIsWUFBTSxXQUFXLEtBQUssSUFBSSxHQUFHLE9BQU8sT0FBTyxTQUFTLENBQUM7QUFDckQsWUFBTSxnQkFBZ0IsZUFBQUEsUUFBTyxLQUFLLE9BQU8sWUFBWSxZQUFZLFVBQVUsR0FBRyxDQUFDO0FBQy9FLGtCQUFZO0FBRVosVUFBSSxpQkFBaUIsRUFBRztBQUV4QixZQUFNLFlBQVksS0FBSyxJQUFJLEtBQUssT0FBTyxhQUFhLGFBQWEsV0FBVztBQUU1RSxRQUFFLFVBQVUsV0FBVyxTQUFVLElBQUk7QUFFckMsWUFBTSxXQUFXLGdCQUFnQjtBQUNqQyxZQUFNLFlBQVksS0FBSyxNQUFNLFFBQVE7QUFDckMsWUFBTSxPQUFPLFdBQVc7QUFFeEIsUUFBRSxVQUFVO0FBQ1osWUFBTSxLQUFLLE9BQU8sT0FBTyxDQUFDO0FBQzFCLFlBQU0sU0FBUyxVQUFVLEdBQUcsSUFBSTtBQUNoQyxZQUFNLFNBQVMsVUFBVSxHQUFHLElBQUk7QUFDaEMsUUFBRSxPQUFPLFFBQVEsTUFBTTtBQUN2QixZQUFNLEVBQUUsR0FBRyxRQUFRLEdBQUcsT0FBTztBQUU3QixlQUFTLElBQUksR0FBRyxLQUFLLGFBQWEsSUFBSSxPQUFPLE9BQU8sUUFBUSxLQUFLO0FBQy9ELGNBQU0sS0FBSyxVQUFVLE9BQU8sT0FBTyxDQUFDLEVBQUUsSUFBSTtBQUMxQyxjQUFNLEtBQUssVUFBVSxPQUFPLE9BQU8sQ0FBQyxFQUFFLElBQUk7QUFDMUMsVUFBRSxPQUFPLElBQUksRUFBRTtBQUNmLGNBQU0sRUFBRSxHQUFHLElBQUksR0FBRyxHQUFHO0FBQUEsTUFDdkI7QUFFQSxVQUFJLE9BQU8sS0FBSyxZQUFZLElBQUksT0FBTyxPQUFPLFFBQVE7QUFDcEQsY0FBTSxJQUFJLE9BQU8sT0FBTyxTQUFTO0FBQ2pDLGNBQU0sSUFBSSxPQUFPLE9BQU8sWUFBWSxDQUFDO0FBQ3JDLGNBQU0sS0FBSyxVQUFVLGVBQUFBLFFBQU8sS0FBSyxPQUFPLEVBQUUsR0FBRyxFQUFFLEdBQUcsSUFBSSxJQUFJO0FBQzFELGNBQU0sS0FBSyxVQUFVLGVBQUFBLFFBQU8sS0FBSyxPQUFPLEVBQUUsR0FBRyxFQUFFLEdBQUcsSUFBSSxJQUFJO0FBQzFELFVBQUUsT0FBTyxJQUFJLEVBQUU7QUFDZixjQUFNLEVBQUUsR0FBRyxJQUFJLEdBQUcsR0FBRztBQUFBLE1BQ3ZCO0FBRUEsUUFBRSxXQUFXO0FBR2IsUUFBRSxVQUFVLFNBQVUsSUFBSTtBQUMxQixRQUFFLFdBQVcsUUFBUSxRQUFRLFlBQVksR0FBRztBQUM1QyxRQUFFLFdBQVcsSUFBSSxHQUFHLElBQUksR0FBRyxZQUFZLElBQUk7QUFBQSxJQUM3QztBQUVBLFdBQU87QUFBQSxFQUNUO0FBS08sV0FBUyxpQkFDZCxHQUNBLFdBQ0EsU0FDQSxTQUNBLFlBQ0EsY0FBYyxHQUNSO0FBQ04sZUFBVyxLQUFLLFdBQVc7QUFDekIsbUJBQWEsR0FBRyxHQUFHLFNBQVMsU0FBUyxZQUFZLEdBQUcsV0FBVztBQUFBLElBQ2pFO0FBQUEsRUFDRjs7O0FDcE5PLE1BQU0scUJBQTJEO0FBQUEsSUFDdEUsTUFBTTtBQUFBLE1BQ0osSUFBSTtBQUFBLE1BQ0osT0FBTztBQUFBLE1BQ1AsTUFBTTtBQUFBLE1BQ04sY0FBYztBQUFBLE1BQ2QsbUJBQW1CO0FBQUEsTUFDbkIsYUFBYTtBQUFBLE1BQ2IsYUFBYTtBQUFBLE1BQ2IsZ0JBQWdCO0FBQUEsTUFDaEIsZ0JBQWdCO0FBQUEsTUFDaEIsY0FBYztBQUFBLE1BQ2QsV0FBVztBQUFBLE1BQ1gsV0FBVztBQUFBLE1BQ1gsa0JBQWtCO0FBQUEsSUFDcEI7QUFBQSxJQUNBLFFBQVE7QUFBQSxNQUNOLElBQUk7QUFBQSxNQUNKLE9BQU87QUFBQSxNQUNQLE1BQU07QUFBQSxNQUNOLGNBQWM7QUFBQSxNQUNkLG1CQUFtQjtBQUFBLE1BQ25CLGFBQWE7QUFBQSxNQUNiLGFBQWE7QUFBQSxNQUNiLGdCQUFnQjtBQUFBLE1BQ2hCLGdCQUFnQjtBQUFBLE1BQ2hCLGNBQWM7QUFBQSxNQUNkLFdBQVc7QUFBQSxNQUNYLFdBQVc7QUFBQSxNQUNYLGtCQUFrQjtBQUFBLElBQ3BCO0FBQUEsSUFDQSxNQUFNO0FBQUEsTUFDSixJQUFJO0FBQUEsTUFDSixPQUFPO0FBQUEsTUFDUCxNQUFNO0FBQUEsTUFDTixjQUFjO0FBQUEsTUFDZCxtQkFBbUI7QUFBQSxNQUNuQixhQUFhO0FBQUEsTUFDYixhQUFhO0FBQUEsTUFDYixnQkFBZ0I7QUFBQSxNQUNoQixnQkFBZ0I7QUFBQSxNQUNoQixjQUFjO0FBQUEsTUFDZCxXQUFXO0FBQUEsTUFDWCxXQUFXO0FBQUEsTUFDWCxrQkFBa0I7QUFBQSxJQUNwQjtBQUFBLEVBQ0Y7QUFFTyxNQUFNLG1CQUEwQyxDQUFDLFFBQVEsVUFBVSxNQUFNO0FBY3pFLE1BQU0sbUJBQTRDO0FBQUEsSUFDdkQsRUFBRSxNQUFNLFVBQVUsT0FBTyw2Q0FBVTtBQUFBLElBQ25DLEVBQUUsTUFBTSxZQUFZLE9BQU8sdUNBQVM7QUFBQSxJQUNwQyxFQUFFLE1BQU0sV0FBVyxPQUFPLGlDQUFRO0FBQUEsSUFDbEMsRUFBRSxNQUFNLFlBQVksT0FBTyw2Q0FBVTtBQUFBLElBQ3JDLEVBQUUsTUFBTSxVQUFVLE9BQU8saURBQVc7QUFBQSxFQUN0Qzs7O0FKdkVBLE1BQU0sVUFBVTtBQUNoQixNQUFNLFVBQVU7QUFDaEIsTUFBTSxXQUFXO0FBQ2pCLE1BQU0sV0FBVztBQUVqQixNQUFNLGVBQWU7QUFDckIsTUFBTSxlQUFlO0FBQ3JCLE1BQU0sWUFBWTtBQUNsQixNQUFNLFlBQVk7QUFDbEIsTUFBTSxnQkFBZ0I7QUFDdEIsTUFBTSxhQUFhO0FBQ25CLE1BQU0sa0JBQWtCLFdBQVc7QUFDbkMsTUFBTSxlQUFlLFdBQVc7QUFFaEMsTUFBTSxlQUFlO0FBQ3JCLE1BQU0sZUFBZTtBQUNyQixNQUFNLGNBQWM7QUFFcEIsTUFBTSxhQUFhO0FBQ25CLE1BQU0sZUFBZTtBQUNyQixNQUFNLGtCQUFrQjtBQUV4QixNQUFNLGtCQUFrQjtBQUN4QixNQUFNLHNCQUFzQjtBQUU1QixNQUFNLGtCQUFrQjtBQUN4QixNQUFNLGtCQUFrQjtBQUN4QixNQUFNLGlCQUFpQjtBQUN2QixNQUFNLGtCQUFrQjtBQUN4QixNQUFNLHFCQUFxQjtBQUMzQixNQUFNLG9CQUFvQjtBQUUxQixNQUFNLGtCQUFrQixDQUFDLFVBQVUsVUFBVSxVQUFVLFVBQVUsU0FBVSxPQUFRO0FBRW5GLE1BQU0sZUFDSjtBQUNGLE1BQU0sVUFDSjtBQTBERixNQUFNLGtCQUFrQjtBQUN4QixNQUFNLHVCQUF1QjtBQUc3QixNQUFNLHFCQUE0QztBQUFBLElBQ2hELEVBQUUsR0FBRyxLQUFLLEdBQUcsS0FBSyxJQUFJLElBQUksSUFBSSxHQUFHO0FBQUE7QUFBQSxJQUNqQyxFQUFFLEdBQUcsS0FBSyxHQUFHLEtBQUssSUFBSSxJQUFJLElBQUksR0FBRztBQUFBO0FBQUEsSUFDakMsRUFBRSxHQUFHLEtBQUssR0FBRyxLQUFLLElBQUksSUFBSSxJQUFJLEdBQUc7QUFBQTtBQUFBLElBQ2pDLEVBQUUsR0FBRyxLQUFLLEdBQUcsS0FBSyxJQUFJLElBQUksSUFBSSxHQUFHO0FBQUE7QUFBQSxFQUNuQztBQUdBLE1BQU0sc0JBQTZDO0FBQUEsSUFDakQsRUFBRSxHQUFHLEtBQUssR0FBRyxLQUFLLElBQUksSUFBSSxJQUFJLEdBQUc7QUFBQTtBQUFBLElBQ2pDLEVBQUUsR0FBRyxLQUFLLEdBQUcsS0FBSyxJQUFJLElBQUksSUFBSSxHQUFHO0FBQUE7QUFBQSxJQUNqQyxFQUFFLEdBQUcsS0FBSyxHQUFHLEtBQUssSUFBSSxJQUFJLElBQUksR0FBRztBQUFBO0FBQUEsSUFDakMsRUFBRSxHQUFHLEtBQUssR0FBRyxLQUFLLElBQUksSUFBSSxJQUFJLEdBQUc7QUFBQTtBQUFBLEVBQ25DO0FBR0EsTUFBTSwyQkFBa0Q7QUFBQSxJQUN0RCxFQUFFLEdBQUcsS0FBSyxHQUFHLEtBQUssSUFBSSxJQUFJLElBQUksR0FBRztBQUFBO0FBQUEsSUFDakMsRUFBRSxHQUFHLEtBQUssR0FBRyxLQUFLLElBQUksSUFBSSxJQUFJLEdBQUc7QUFBQTtBQUFBLEVBQ25DO0FBR0EsTUFBTSw0QkFBbUQ7QUFBQSxJQUN2RCxFQUFFLEdBQUcsS0FBSyxHQUFHLEtBQUssSUFBSSxJQUFJLElBQUksR0FBRztBQUFBO0FBQUEsSUFDakMsRUFBRSxHQUFHLEtBQUssR0FBRyxLQUFLLElBQUksSUFBSSxJQUFJLEdBQUc7QUFBQTtBQUFBLEVBQ25DO0FBR0EsTUFBTSw0QkFBbUQ7QUFBQSxJQUN2RCxFQUFFLEdBQUcsS0FBSyxHQUFHLEtBQUssSUFBSSxJQUFJLElBQUksR0FBRztBQUFBO0FBQUEsSUFDakMsRUFBRSxHQUFHLEtBQUssR0FBRyxLQUFLLElBQUksSUFBSSxJQUFJLEdBQUc7QUFBQTtBQUFBLEVBQ25DO0FBR0EsTUFBTSw2QkFBb0Q7QUFBQSxJQUN4RCxFQUFFLEdBQUcsS0FBSyxHQUFHLEtBQUssSUFBSSxJQUFJLElBQUksR0FBRztBQUFBO0FBQUEsSUFDakMsRUFBRSxHQUFHLEtBQUssR0FBRyxLQUFLLElBQUksSUFBSSxJQUFJLEdBQUc7QUFBQTtBQUFBLEVBQ25DO0FBRU8sTUFBTSxpQkFBTixjQUE2QixlQUFBQyxRQUFPLE1BQU07QUFBQSxJQUN2QztBQUFBLElBQ0E7QUFBQTtBQUFBO0FBQUEsSUFJQTtBQUFBLElBQ0E7QUFBQSxJQUNBLFlBQVk7QUFBQSxJQUNaLGVBQWU7QUFBQSxJQUNmLGVBQWU7QUFBQTtBQUFBLElBR2YsT0FBTztBQUFBLElBQ1AsVUFBVTtBQUFBLElBQ1YsVUFBVTtBQUFBLElBQ1Y7QUFBQSxJQUNBO0FBQUEsSUFDQTtBQUFBLElBQ0Esa0JBQThDLENBQUM7QUFBQSxJQUMvQyxlQUEyQyxDQUFDO0FBQUEsSUFDNUM7QUFBQSxJQUNBLHFCQUFpRCxDQUFDO0FBQUE7QUFBQSxJQUdsRDtBQUFBLElBQ0E7QUFBQSxJQUNBO0FBQUEsSUFDQTtBQUFBLElBQ0E7QUFBQSxJQUNBO0FBQUEsSUFDQTtBQUFBLElBQ0E7QUFBQSxJQUNBO0FBQUEsSUFDQTtBQUFBLElBQ0E7QUFBQSxJQUNBO0FBQUEsSUFDQTtBQUFBLElBQ0E7QUFBQSxJQUNBLGtCQUFrQjtBQUFBLElBQ2xCLHFCQUFxQjtBQUFBLElBQ3JCLHFCQUFxQjtBQUFBLElBQ3JCLG1CQUFtQjtBQUFBLElBQ25CLHNCQUFzQjtBQUFBLElBQ3RCLHNCQUFzQjtBQUFBLElBQ3RCLG1CQUFtQjtBQUFBLElBQ25CLGlCQUFpQjtBQUFBLElBQ2pCO0FBQUEsSUFDQTtBQUFBLElBQ0EsaUJBQWlCO0FBQUEsSUFDakIsb0JBQW9CO0FBQUEsSUFDcEIsZ0JBQTJCO0FBQUEsSUFDM0IscUJBQXFCO0FBQUEsSUFDckIsa0JBQWtCO0FBQUEsSUFDbEIsa0JBQWtCO0FBQUEsSUFDbEIsY0FBYztBQUFBLElBQ2QsaUJBQWlCO0FBQUEsSUFDakIsYUFBd0I7QUFBQSxJQUN4QixrQkFBa0I7QUFBQSxJQUNsQixlQUFlO0FBQUEsSUFDZixlQUFlO0FBQUE7QUFBQSxJQUdmLGVBQXlGLENBQUM7QUFBQSxJQUMxRjtBQUFBLElBQ0E7QUFBQSxJQUNBO0FBQUEsSUFDQTtBQUFBLElBQ0EsZUFBZ0MsQ0FBQztBQUFBO0FBQUEsSUFHakM7QUFBQSxJQUNBO0FBQUEsSUFDQTtBQUFBLElBQ0E7QUFBQSxJQUNBO0FBQUE7QUFBQSxJQUdBLG1CQUErQyxDQUFDO0FBQUEsSUFDaEQsbUJBQStDLENBQUM7QUFBQSxJQUNoRCxrQkFBMkQsQ0FBQztBQUFBLElBQzVELFdBQXlCLENBQUM7QUFBQSxJQUMxQixvQkFBb0I7QUFBQSxJQUNwQixTQUFrQixDQUFDO0FBQUEsSUFDbkIsV0FBb0IsQ0FBQztBQUFBLElBQ3JCLGNBQWlDLENBQUM7QUFBQSxJQUNsQyxZQUE2QixDQUFDO0FBQUE7QUFBQSxJQUc5QjtBQUFBLElBQ0E7QUFBQSxJQUNBO0FBQUEsSUFDQTtBQUFBLElBQ0E7QUFBQSxJQUNBO0FBQUEsSUFDQTtBQUFBLElBQ0E7QUFBQTtBQUFBLElBR0EsU0FBcUI7QUFBQSxJQUNyQixhQUF5QjtBQUFBLElBQ3pCLFNBQVM7QUFBQSxJQUNULFFBQVE7QUFBQSxJQUNSLGNBQWM7QUFBQSxJQUNkLFdBQVc7QUFBQSxJQUNYLFFBQVE7QUFBQSxJQUNSLGFBQW1CO0FBQUEsSUFDbkIsa0JBQWtDLENBQUM7QUFBQSxJQUNuQyxlQUErQixDQUFDO0FBQUE7QUFBQSxJQUdoQyxVQUFVO0FBQUEsSUFDVixXQUFXO0FBQUEsSUFDWCxlQUFlO0FBQUEsSUFDZixrQkFBa0I7QUFBQSxJQUNsQixtQkFBbUI7QUFBQSxJQUNuQixzQkFBc0I7QUFBQSxJQUN0QixvQkFBb0I7QUFBQSxJQUNwQixzQkFBc0I7QUFBQSxJQUN0QixxQkFBcUI7QUFBQSxJQUNyQixrQkFBNkI7QUFBQSxJQUM3QixtQkFBbUI7QUFBQTtBQUFBLElBQ25CLG9CQUFvQjtBQUFBO0FBQUEsSUFHcEIsYUFBYTtBQUFBLElBQ2IsYUFBd0I7QUFBQSxJQUN4QixhQUFhO0FBQUEsSUFDYixvQkFBb0I7QUFBQSxJQUNwQixtQkFBbUI7QUFBQSxJQUVuQixPQUFPO0FBQUEsSUFDUCxRQUFRO0FBQUEsSUFDUixZQUFZO0FBQUEsSUFDWixlQUFlO0FBQUEsSUFDZixnQkFBZ0I7QUFBQSxJQUNoQixtQkFBbUI7QUFBQSxJQUNuQixlQUEwQjtBQUFBLElBQzFCLGlCQUFpQjtBQUFBLElBQ2pCLG1CQUFtQjtBQUFBLElBQ25CLGtCQUFrQjtBQUFBLElBQ2xCLGlCQUFpQjtBQUFBLElBQ2pCLGFBQWE7QUFBQSxJQUNiLG1CQUFtQjtBQUFBLElBQ25CLGNBQWM7QUFBQTtBQUFBLElBR2QsbUJBQW1CO0FBQUEsSUFDbkIsdUJBQXVCO0FBQUEsSUFDdkIsd0JBQXdCO0FBQUEsSUFDeEIsb0JBQW9CO0FBQUEsSUFDcEIsb0JBQW9CO0FBQUEsSUFDcEI7QUFBQSxJQUNBO0FBQUEsSUFDQSx5QkFBeUI7QUFBQSxJQUN6QixpQkFBaUI7QUFBQSxJQUNqQixpQkFBaUI7QUFBQTtBQUFBLElBR2pCLFFBQVEsZ0JBQWdCO0FBQUEsSUFDeEIsUUFBUTtBQUFBLElBQ1IsU0FBUztBQUFBLElBQ1QsU0FBUztBQUFBLElBQ1Qsa0JBQWtCO0FBQUEsSUFDbEIsZUFBZTtBQUFBLElBQ2YsYUFBYTtBQUFBLElBQ2IsaUJBQXVCO0FBQUEsSUFDdkIsY0FBYztBQUFBLElBQ2QsY0FBYztBQUFBLElBQ2QsWUFBWTtBQUFBO0FBQUEsSUFHWixhQUFhO0FBQUEsSUFDYixlQUFlO0FBQUEsSUFDZixhQUFhO0FBQUEsSUFDYixnQkFBZ0I7QUFBQSxJQUNoQixpQkFBaUI7QUFBQSxJQUNqQixjQUFjO0FBQUE7QUFBQSxJQUdkLGVBQXFCO0FBQUEsSUFDckI7QUFBQSxJQUNBLGVBQWU7QUFBQSxJQUNmLHFCQUFxQjtBQUFBLElBQ3JCLGNBQWM7QUFBQSxJQUNkLHFCQUFxQjtBQUFBLElBQ3JCLHdCQUF3QjtBQUFBLElBQ3hCO0FBQUE7QUFBQSxJQUdBO0FBQUEsSUFDQTtBQUFBLElBQ0E7QUFBQSxJQUNBO0FBQUEsSUFDQTtBQUFBLElBQ0E7QUFBQSxJQUNBO0FBQUEsSUFDQTtBQUFBLElBQ0E7QUFBQSxJQUNBO0FBQUEsSUFDQTtBQUFBLElBQ0E7QUFBQSxJQUNBO0FBQUEsSUFDQTtBQUFBO0FBQUEsSUFHQTtBQUFBLElBQ0E7QUFBQSxJQUNBO0FBQUEsSUFDQSxjQUFjLElBQUksZUFBQUEsUUFBTyxLQUFLLFVBQVUsR0FBRyxHQUFHLElBQUksRUFBRTtBQUFBO0FBQUEsSUFHcEQ7QUFBQSxJQUNBO0FBQUEsSUFDQTtBQUFBLElBQ0EsaUJBQWlCLElBQUksZUFBQUEsUUFBTyxLQUFLLFVBQVUsR0FBRyxHQUFHLElBQUksRUFBRTtBQUFBLElBQ3ZELHNCQUFxQztBQUFBLElBRXJDO0FBQUEsSUFDQTtBQUFBLElBQ0E7QUFBQSxJQUNBLGlCQUFpQixJQUFJLGVBQUFBLFFBQU8sS0FBSyxVQUFVLEdBQUcsR0FBRyxJQUFJLEVBQUU7QUFBQSxJQUN2RCxzQkFBcUM7QUFBQTtBQUFBLElBR3JDO0FBQUEsSUFDQTtBQUFBLElBQ0E7QUFBQSxJQUNBLGNBQWM7QUFBQTtBQUFBLElBR2Q7QUFBQSxJQUNBLHFCQUFxQjtBQUFBLElBQ3JCLG9CQUFvQixJQUFJLGVBQUFBLFFBQU8sS0FBSyxVQUFVLEdBQUcsR0FBRyxLQUFLLEVBQUU7QUFBQSxJQUMzRCxvQkFBK0Q7QUFBQSxNQUNyRSxNQUFNLElBQUksZUFBQUEsUUFBTyxLQUFLLFVBQVUsR0FBRyxHQUFHLEtBQUssRUFBRTtBQUFBLE1BQzdDLFFBQVEsSUFBSSxlQUFBQSxRQUFPLEtBQUssVUFBVSxHQUFHLEdBQUcsS0FBSyxFQUFFO0FBQUEsTUFDL0MsTUFBTSxJQUFJLGVBQUFBLFFBQU8sS0FBSyxVQUFVLEdBQUcsR0FBRyxLQUFLLEVBQUU7QUFBQSxJQUMvQztBQUFBO0FBQUEsSUFHUTtBQUFBLElBQ0E7QUFBQSxJQUNBO0FBQUEsSUFDQTtBQUFBLElBQ0E7QUFBQSxJQUNBO0FBQUEsSUFDQTtBQUFBLElBQ0E7QUFBQSxJQUNBLHNCQUFzQjtBQUFBLElBQ3RCLG1CQUFtQjtBQUFBO0FBQUEsSUFHbkI7QUFBQSxJQUNBLHNCQUFzQixJQUFJLGVBQUFBLFFBQU8sS0FBSyxVQUFVLEdBQUcsR0FBRyxLQUFLLEVBQUU7QUFBQSxJQUM3RCxxQkFBcUIsSUFBSSxlQUFBQSxRQUFPLEtBQUssVUFBVSxHQUFHLEdBQUcsS0FBSyxFQUFFO0FBQUEsSUFFcEUsY0FBYztBQUNaLFlBQU0sRUFBRSxLQUFLLGlCQUFpQixDQUFDO0FBQUEsSUFDakM7QUFBQSxJQUVBLEtBQUssTUFBb0M7QUFDdkMsVUFBSSxNQUFNLE9BQU87QUFDZixhQUFLLFFBQVEsS0FBSztBQUFBLE1BQ3BCLFdBQVcsQ0FBQyxLQUFLLE9BQU87QUFDdEIsYUFBSyxRQUFRLElBQUksVUFBVTtBQUMzQixhQUFLLEtBQUssTUFBTSxRQUFRO0FBQUEsTUFDMUI7QUFDQSxXQUFLLFNBQVM7QUFDZCxXQUFLLGFBQWE7QUFDbEIsV0FBSyxTQUFTO0FBQ2QsV0FBSyxRQUFRO0FBQ2IsV0FBSyxjQUFjO0FBQ25CLFdBQUssV0FBVztBQUNoQixXQUFLLFFBQVE7QUFDYixXQUFLLGtCQUFrQixDQUFDO0FBQ3hCLFdBQUssZUFBZSxDQUFDO0FBQ3JCLFdBQUssa0JBQWtCLENBQUM7QUFDeEIsV0FBSyxlQUFlLENBQUM7QUFDckIsV0FBSyxxQkFBcUIsQ0FBQztBQUMzQixXQUFLLGVBQWUsQ0FBQztBQUNyQixXQUFLLGVBQWUsQ0FBQztBQUNyQixXQUFLLFNBQVMsQ0FBQztBQUNmLFdBQUssV0FBVyxDQUFDO0FBQ2pCLFdBQUssY0FBYyxDQUFDO0FBQ3BCLFdBQUssWUFBWSxDQUFDO0FBQ2xCLFdBQUssV0FBVyxDQUFDO0FBQ2pCLFdBQUssbUJBQW1CLENBQUM7QUFDekIsV0FBSyxtQkFBbUIsQ0FBQztBQUN6QixXQUFLLGtCQUFrQixDQUFDO0FBQ3hCLFdBQUssY0FBYztBQUNuQixXQUFLLE9BQU87QUFDWixXQUFLLFVBQVU7QUFDZixXQUFLLFdBQVc7QUFDaEIsV0FBSyxlQUFlO0FBQ3BCLFdBQUssa0JBQWtCO0FBQ3ZCLFdBQUssT0FBTztBQUNaLFdBQUssUUFBUTtBQUNiLFdBQUssWUFBWTtBQUNqQixXQUFLLGVBQWU7QUFDcEIsV0FBSyxhQUFhO0FBQ2xCLFdBQUssY0FBYztBQUNuQixXQUFLLGtCQUFrQjtBQUN2QixXQUFLLGVBQWU7QUFDcEIsV0FBSyxhQUFhO0FBQ2xCLFdBQUssYUFBYTtBQUNsQixXQUFLLG9CQUFvQjtBQUN6QixXQUFLLGlCQUFpQjtBQUN0QixXQUFLLGdCQUFnQjtBQUNyQixXQUFLLGNBQWM7QUFDbkIsV0FBSyxhQUFhO0FBQ2xCLFdBQUssZUFBZTtBQUNwQixXQUFLLG1CQUFtQjtBQUN4QixXQUFLLGtCQUFrQjtBQUN2QixXQUFLLG1CQUFtQjtBQUN4QixXQUFLLG1CQUFtQjtBQUN4QixXQUFLLGlCQUFpQjtBQUN0QixXQUFLLG9CQUFvQjtBQUN6QixXQUFLLHNCQUFzQjtBQUMzQixXQUFLLHNCQUFzQjtBQUMzQixXQUFLLHFCQUFxQjtBQUMxQixXQUFLLG1CQUFtQjtBQUN4QixXQUFLLHVCQUF1QjtBQUM1QixXQUFLLHdCQUF3QjtBQUM3QixXQUFLLG9CQUFvQjtBQUN6QixXQUFLLG9CQUFvQjtBQUN6QixXQUFLLHNCQUFzQjtBQUMzQixXQUFLLG9CQUFvQjtBQUN6QixXQUFLLHFCQUFxQjtBQUFBLElBQzVCO0FBQUEsSUFFQSxTQUFlO0FBRWIsV0FBSyxZQUFZLEtBQUssSUFBSSxVQUFVLEdBQUcsQ0FBQztBQUN4QyxXQUFLLFNBQVMsS0FBSyxJQUFJLFVBQVUsR0FBRyxDQUFDO0FBRXJDLFdBQUssUUFBUSxLQUFLLFVBQVUsR0FBRyxDQUFDO0FBQ2hDLFdBQUssUUFBUSxLQUFLLFFBQVEsQ0FBQztBQUUzQixXQUFLLFdBQVc7QUFDaEIsV0FBSyxTQUFTO0FBQ2QsV0FBSyxxQkFBcUI7QUFDMUIsV0FBSyxZQUFZO0FBQ2pCLFdBQUssa0JBQWtCO0FBQ3ZCLFdBQUssb0JBQW9CO0FBQ3pCLFdBQUssbUJBQW1CO0FBQ3hCLFdBQUssT0FBTyxXQUFXLEtBQUssaUJBQWlCO0FBQzdDLFdBQUssT0FBTyxXQUFXLEtBQUssZUFBZTtBQUMzQyxXQUFLLE9BQU8sV0FBVyxLQUFLLGVBQWU7QUFDM0MsV0FBSyxPQUFPLFdBQVcsS0FBSyxnQkFBZ0I7QUFHNUMsV0FBSyxXQUFXLElBQUk7QUFBQSxRQUNsQjtBQUFBLFFBQ0EsTUFBTTtBQUNKLGVBQUssTUFBTSxPQUFPO0FBQUEsUUFDcEI7QUFBQSxRQUNBLENBQUMsSUFBSSxPQUFPLEtBQUssb0JBQW9CLElBQUksRUFBRTtBQUFBLFFBQzNDLENBQUMsUUFBUSxLQUFLLEtBQUssZ0JBQWdCLEtBQUssSUFBSSxLQUFLLFdBQVcsSUFBSztBQUFBLE1BQ25FO0FBR0EsV0FBSyxVQUFVLEtBQUssTUFBTSxPQUFPLEtBQUssTUFBTSxNQUFNO0FBQ2xELFlBQU0sV0FBVyxDQUFDLGFBQWtDO0FBQ2xELGFBQUssVUFBVSxTQUFTLE9BQU8sU0FBUyxNQUFNO0FBQUEsTUFDaEQ7QUFDQSxXQUFLLE1BQU0sR0FBRyxVQUFVLFFBQVE7QUFHaEMsWUFBTSxlQUFlLE1BQU07QUFDekIsWUFBSSxTQUFTLFFBQVE7QUFDbkIsZUFBSyxVQUFVLFdBQVc7QUFDMUIsZUFBSyxhQUFhO0FBQUEsUUFDcEI7QUFBQSxNQUNGO0FBQ0EsZUFBUyxpQkFBaUIsb0JBQW9CLFlBQVk7QUFFMUQsV0FBSyxPQUFPLEtBQUssWUFBWSxNQUFNO0FBQ2pDLGFBQUssTUFBTSxJQUFJLFVBQVUsUUFBUTtBQUNqQyxpQkFBUyxvQkFBb0Isb0JBQW9CLFlBQVk7QUFBQSxNQUMvRCxDQUFDO0FBRUQsV0FBSyxVQUFVLE9BQU87QUFDdEIsV0FBSyxxQkFBcUI7QUFBQSxJQUM1QjtBQUFBLElBRVEsYUFBbUI7QUFFekIsV0FBSyxXQUFXLEtBQUssSUFBSSxVQUFVLEdBQUcsQ0FBQztBQUN2QyxXQUFLLGNBQWMsS0FBSyxJQUFJLE1BQU0sVUFBVSxLQUFLLFlBQVk7QUFDN0QsV0FBSyxZQUFZLGVBQWUsTUFBTSxHQUFHO0FBQ3pDLFdBQUssU0FBUyxJQUFJLEtBQUssV0FBVztBQUNsQyxXQUFLLFVBQVUsSUFBSSxLQUFLLFFBQVE7QUFHaEMsV0FBSyxXQUFXLEtBQUssSUFBSSxVQUFVLEdBQUcsQ0FBQztBQUN2QyxZQUFNLFdBQVc7QUFDakIsWUFBTSxXQUFXO0FBQ2pCLGVBQVMsSUFBSSxHQUFHLElBQUksR0FBRyxLQUFLO0FBQzFCLGNBQU0sS0FBSyxZQUFZLElBQUksS0FBSztBQUNoQyxjQUFNLFNBQVMsS0FBSyxJQUFJLE1BQU0sSUFBSSxLQUFLLGVBQWU7QUFDdEQsZUFBTyxlQUFlLFVBQVUsUUFBUTtBQUN4QyxhQUFLLFNBQVMsSUFBSSxNQUFNO0FBQ3hCLGFBQUssZ0JBQWdCLEtBQUssTUFBTTtBQUFBLE1BQ2xDO0FBR0EsWUFBTSxZQUFZO0FBQUEsUUFDaEIsRUFBRSxHQUFHLFdBQVcsS0FBSyxHQUFHLEtBQUssT0FBTyxLQUFLLE9BQU8sTUFBTSxPQUFPLElBQUk7QUFBQSxRQUNqRSxFQUFFLEdBQUcsV0FBVyxLQUFLLEdBQUcsS0FBSyxPQUFPLE1BQU0sT0FBTyxNQUFNLE9BQU8sSUFBSTtBQUFBLFFBQ2xFLEVBQUUsR0FBRyxXQUFXLEtBQUssR0FBRyxLQUFLLE9BQU8sS0FBSyxPQUFPLE1BQU0sT0FBTyxJQUFJO0FBQUEsUUFDakUsRUFBRSxHQUFHLFdBQVcsS0FBSyxHQUFHLEtBQUssT0FBTyxNQUFNLE9BQU8sTUFBTSxPQUFPLElBQUk7QUFBQSxNQUNwRTtBQUNBLGlCQUFXLFNBQVMsV0FBVztBQUM3QixjQUFNLE9BQU8sS0FBSyxJQUFJLE1BQU0sTUFBTSxHQUFHLE1BQU0sR0FBRyxrQkFBa0I7QUFDaEUsYUFBSyxTQUFTLE1BQU0sS0FBSztBQUN6QixhQUFLLFNBQVMsTUFBTSxLQUFLO0FBQ3pCLGFBQUssYUFBYSxlQUFBQSxRQUFPLFdBQVcsR0FBRztBQUN2QyxhQUFLLFNBQVMsSUFBSSxJQUFJO0FBQ3RCLGFBQUssYUFBYSxLQUFLLEVBQUUsUUFBUSxNQUFNLFdBQVcsTUFBTSxPQUFPLE9BQU8sTUFBTSxNQUFNLENBQUM7QUFBQSxNQUNyRjtBQUNBLFdBQUssVUFBVSxJQUFJLEtBQUssUUFBUTtBQUdoQyxZQUFNLGNBQWM7QUFDcEIsWUFBTSxjQUFjO0FBQ3BCLGVBQVMsSUFBSSxHQUFHLElBQUksR0FBRyxLQUFLO0FBQzFCLGNBQU0sS0FBSyxZQUFZLE1BQU0sSUFBSSxDQUFDLGNBQWMsSUFBSSxjQUFjO0FBQ2xFLGNBQU0sT0FBTyxLQUFLLElBQUksTUFBTSxJQUFJLEtBQUssaUJBQWlCO0FBQ3RELGFBQUssZUFBZSxhQUFhLFdBQVc7QUFDNUMsYUFBSyxVQUFVLElBQUksSUFBSTtBQUN2QixhQUFLLGFBQWEsS0FBSyxJQUFJO0FBQUEsTUFDN0I7QUFHQSxXQUFLLGdCQUFnQixLQUFLLElBQUksU0FBUztBQUN2QyxXQUFLLGtCQUFrQjtBQUN2QixXQUFLLFVBQVUsSUFBSSxLQUFLLGFBQWE7QUFHckMsV0FBSyxlQUFlLEtBQUssSUFBSSxNQUFNLEtBQUssU0FBUyxXQUFXLEdBQUcsWUFBWTtBQUMzRSxXQUFLLGFBQWEsZUFBZSxJQUFJLEVBQUU7QUFDdkMsV0FBSyxZQUFZLEtBQUssSUFBSSxNQUFNLEtBQUssTUFBTSxXQUFXLEdBQUcsWUFBWTtBQUNyRSxXQUFLLFVBQVUsZUFBZSxJQUFJLEVBQUU7QUFDcEMsV0FBSyxhQUFhLEtBQUssSUFBSSxNQUFNLEtBQUssT0FBTyxXQUFXLEdBQUcsWUFBWTtBQUN2RSxXQUFLLFdBQVcsZUFBZSxJQUFJLEVBQUU7QUFDckMsV0FBSyxXQUFXLFdBQVcsS0FBSztBQUNoQyxXQUFLLFVBQVUsSUFBSSxDQUFDLEtBQUssY0FBYyxLQUFLLFdBQVcsS0FBSyxVQUFVLENBQUM7QUFHdkUsV0FBSyxtQkFBbUIsS0FBSyxJQUFJLE1BQU0sVUFBVSxXQUFXLEtBQUssZUFBZTtBQUNoRixXQUFLLGlCQUFpQixhQUFhLGVBQUFBLFFBQU8sV0FBVyxHQUFHO0FBQ3hELFdBQUssaUJBQWlCLFNBQVMsSUFBSTtBQUNuQyxXQUFLLGlCQUFpQixXQUFXLEtBQUs7QUFDdEMsV0FBSyxVQUFVLElBQUksS0FBSyxnQkFBZ0I7QUFHeEMsV0FBSyxtQkFBbUIsS0FBSyxJQUFJLE1BQU0sS0FBSyxPQUFPLEtBQUssT0FBTyxpQkFBaUI7QUFDaEYsV0FBSyxpQkFBaUIsV0FBVyxLQUFLO0FBQ3RDLFdBQUssbUJBQW1CLEtBQUssSUFBSSxNQUFNLEdBQUcsR0FBRyxpQkFBaUI7QUFDOUQsV0FBSyxpQkFBaUIsV0FBVyxLQUFLO0FBQ3RDLFdBQUssb0JBQW9CLEtBQUssSUFBSSxNQUFNLEdBQUcsR0FBRyxpQkFBaUI7QUFDL0QsV0FBSyxrQkFBa0IsV0FBVyxLQUFLO0FBQ3ZDLFdBQUssb0JBQW9CLEtBQUssSUFBSSxNQUFNLEdBQUcsR0FBRyxlQUFlO0FBQzdELFdBQUssa0JBQWtCLGFBQWEsZUFBQUEsUUFBTyxXQUFXLEdBQUc7QUFDekQsV0FBSyxrQkFBa0IsV0FBVyxLQUFLO0FBQ3ZDLFdBQUssa0JBQWtCLEtBQUssSUFBSSxNQUFNLEdBQUcsR0FBRyxnQkFBZ0I7QUFDNUQsV0FBSyxnQkFBZ0IsV0FBVyxLQUFLO0FBQ3JDLFdBQUssVUFBVSxJQUFJO0FBQUEsUUFDakIsS0FBSztBQUFBLFFBQ0wsS0FBSztBQUFBLFFBQ0wsS0FBSztBQUFBLFFBQ0wsS0FBSztBQUFBLFFBQ0wsS0FBSztBQUFBLE1BQ1AsQ0FBQztBQUdELGVBQVMsSUFBSSxHQUFHLElBQUksaUJBQWlCLEtBQUs7QUFDeEMsY0FBTSxNQUFNLEtBQUssSUFBSSxNQUFNLEdBQUcsR0FBRyxlQUFlO0FBQ2hELFlBQUksV0FBVyxLQUFLO0FBQ3BCLGFBQUssVUFBVSxJQUFJLEdBQUc7QUFDdEIsYUFBSyxpQkFBaUIsS0FBSyxHQUFHO0FBQUEsTUFDaEM7QUFHQSxlQUFTLElBQUksR0FBRyxJQUFJLGlCQUFpQixLQUFLO0FBQ3hDLGNBQU0sUUFBUSxLQUFLLElBQUksTUFBTSxHQUFHLEdBQUcsTUFBTTtBQUN6QyxjQUFNLFNBQVMsSUFBSTtBQUNuQixjQUFNLFdBQVcsS0FBSztBQUN0QixhQUFLLFVBQVUsSUFBSSxLQUFLO0FBQ3hCLGFBQUssaUJBQWlCLEtBQUssS0FBSztBQUFBLE1BQ2xDO0FBR0EsZUFBUyxJQUFJLEdBQUcsSUFBSSxnQkFBZ0IsS0FBSztBQUN2QyxjQUFNLEtBQUssS0FBSyxJQUFJLE1BQU0sR0FBRyxHQUFHLGlCQUFpQjtBQUNqRCxXQUFHLFdBQVcsS0FBSztBQUNuQixhQUFLLFVBQVUsSUFBSSxFQUFFO0FBQ3JCLGFBQUssU0FBUyxLQUFLO0FBQUEsVUFDakIsUUFBUTtBQUFBLFVBQ1IsUUFBUTtBQUFBLFVBQ1IsSUFBSTtBQUFBLFVBQ0osSUFBSTtBQUFBLFVBQ0osTUFBTTtBQUFBLFVBQ04sU0FBUztBQUFBLFVBQ1QsYUFBYTtBQUFBLFVBQ2IsYUFBYTtBQUFBLFFBQ2YsQ0FBQztBQUFBLE1BQ0g7QUFHQSxXQUFLLGVBQWUsS0FBSyxJQUFJLE9BQU8sS0FBSyxTQUFTLFVBQVUsZ0JBQWdCLENBQUM7QUFDN0UsV0FBSyxhQUFhLFVBQVUsTUFBTSxJQUFJO0FBQ3RDLFdBQUssYUFBYSxTQUFTLElBQUk7QUFHL0IsV0FBSyxtQkFBbUIsS0FBSyxJQUFJLFNBQVM7QUFDMUMsV0FBSyxpQkFBaUIsV0FBVyxLQUFLO0FBR3RDLFdBQUssWUFBWSxLQUFLLElBQUksT0FBTyxLQUFLLE1BQU0sVUFBVSxjQUFjLENBQUM7QUFDckUsV0FBSyxVQUFVLFVBQVUsTUFBTSxJQUFJO0FBQ25DLFdBQUssVUFBVSxTQUFTLElBQUk7QUFHNUIsV0FBSyxnQkFBZ0IsS0FBSyxJQUFJLFNBQVM7QUFDdkMsV0FBSyxjQUFjLFdBQVcsS0FBSztBQUduQyxXQUFLLG1CQUFtQixLQUFLLElBQUksTUFBTSxHQUFHLEdBQUcsaUJBQWlCO0FBQzlELFdBQUssaUJBQWlCLFNBQVMsSUFBSTtBQUNuQyxXQUFLLGlCQUFpQixXQUFXLEtBQUs7QUFDdEMsV0FBSyxtQkFBbUIsS0FBSyxJQUFJLE1BQU0sR0FBRyxHQUFHLGdCQUFnQjtBQUM3RCxXQUFLLGlCQUFpQixTQUFTLElBQUk7QUFDbkMsV0FBSyxpQkFBaUIsV0FBVyxLQUFLO0FBR3RDLFdBQUssdUJBQXVCLEtBQUssSUFBSSxNQUFNLEtBQUssVUFBVSxJQUFJLFdBQVcsS0FBSyxvQkFBb0I7QUFDbEcsV0FBSyxxQkFBcUIsV0FBVyxLQUFLO0FBQzFDLFdBQUssb0JBQW9CLEtBQUssSUFBSSxNQUFNLEtBQUssT0FBTyxJQUFJLFdBQVcsS0FBSyxvQkFBb0I7QUFDNUYsV0FBSyxrQkFBa0IsU0FBUyxJQUFJO0FBQ3BDLFdBQUssa0JBQWtCLFdBQVcsS0FBSztBQUd2QyxXQUFLLGFBQWEsS0FBSyxJQUFJLE1BQU0sS0FBSyxPQUFPLEtBQUssT0FBTyxNQUFNO0FBQy9ELFdBQUssV0FBVyxTQUFTLElBQUk7QUFDN0IsV0FBSyxXQUFXLFdBQVcsS0FBSztBQUVoQyxXQUFLLFVBQVUsSUFBSTtBQUFBLFFBQ2pCLEtBQUs7QUFBQSxRQUNMLEtBQUs7QUFBQSxRQUNMLEtBQUs7QUFBQSxRQUNMLEtBQUs7QUFBQSxRQUNMLEtBQUs7QUFBQSxRQUNMLEtBQUs7QUFBQSxRQUNMLEtBQUs7QUFBQSxRQUNMLEtBQUs7QUFBQSxRQUNMLEtBQUs7QUFBQSxNQUNQLENBQUM7QUFHRCxXQUFLLGtCQUFrQixLQUFLLElBQUksVUFBVSxLQUFLLFNBQVMsV0FBVyxFQUFFO0FBQ3JFLFlBQU0sT0FBTztBQUNiLFlBQU0sT0FBTztBQUNiLFdBQUssY0FBYyxLQUFLLElBQUksVUFBVSxHQUFHLEdBQUcsT0FBTyxHQUFHLE9BQU8sR0FBRyxTQUFVLElBQUk7QUFDOUUsV0FBSyxnQkFBZ0IsS0FBSyxJQUFJLFVBQVUsQ0FBQyxPQUFPLEdBQUcsR0FBRyxNQUFNLE1BQU0sVUFBVSxDQUFDLEVBQUUsVUFBVSxHQUFHLEdBQUc7QUFDL0YsV0FBSyxpQkFBaUIsS0FBSyxJQUN4QixVQUFVLEdBQUcsR0FBRyxPQUFPLEdBQUcsT0FBTyxDQUFDLEVBQ2xDLGVBQWUsR0FBRyxVQUFVLElBQUk7QUFDbkMsV0FBSyxpQkFBaUIsS0FBSyxJQUN4QixLQUFLLEdBQUcsS0FBSyxhQUFRO0FBQUEsUUFDcEIsWUFBWTtBQUFBLFFBQ1osVUFBVTtBQUFBLFFBQ1YsV0FBVztBQUFBLFFBQ1gsT0FBTztBQUFBLFFBQ1AsUUFBUTtBQUFBLFFBQ1IsaUJBQWlCO0FBQUEsTUFDbkIsQ0FBQyxFQUNBLFVBQVUsR0FBRztBQUNoQixXQUFLLGVBQWUsV0FBVyxLQUFLO0FBQ3BDLFdBQUssZ0JBQWdCLElBQUk7QUFBQSxRQUN2QixLQUFLO0FBQUEsUUFDTCxLQUFLO0FBQUEsUUFDTCxLQUFLO0FBQUEsUUFDTCxLQUFLO0FBQUEsTUFDUCxDQUFDO0FBQ0QsV0FBSyxnQkFBZ0IsV0FBVyxLQUFLO0FBQ3JDLFdBQUssVUFBVSxJQUFJLEtBQUssZUFBZTtBQUd2QyxlQUFTLElBQUksR0FBRyxJQUFJLGlCQUFpQixLQUFLO0FBQ3hDLGNBQU0sS0FBSyxLQUFLLElBQUksTUFBTSxHQUFHLEdBQUcsV0FBVztBQUMzQyxXQUFHLFdBQVcsS0FBSztBQUNuQixhQUFLLFVBQVUsSUFBSSxFQUFFO0FBQ3JCLGFBQUssVUFBVSxLQUFLO0FBQUEsVUFDbEIsUUFBUTtBQUFBLFVBQ1IsUUFBUTtBQUFBLFVBQ1IsSUFBSTtBQUFBLFVBQ0osSUFBSTtBQUFBLFVBQ0osU0FBUztBQUFBLFVBQ1QsTUFBTTtBQUFBLFVBQ04sU0FBUztBQUFBLFVBQ1QsWUFBWTtBQUFBLFVBQ1osVUFBVTtBQUFBLFFBQ1osQ0FBQztBQUFBLE1BQ0g7QUFHQSxlQUFTLElBQUksR0FBRyxJQUFJLG1CQUFtQixLQUFLO0FBQzFDLGNBQU0sTUFBTSxLQUFLLElBQ2QsS0FBSyxHQUFHLEdBQUcsNEJBQVE7QUFBQSxVQUNsQixZQUFZO0FBQUEsVUFDWixVQUFVO0FBQUEsVUFDVixXQUFXO0FBQUEsVUFDWCxPQUFPO0FBQUEsVUFDUCxRQUFRO0FBQUEsVUFDUixpQkFBaUI7QUFBQSxRQUNuQixDQUFDLEVBQ0EsVUFBVSxHQUFHLEVBQ2IsV0FBVyxLQUFLO0FBQ25CLGFBQUssVUFBVSxJQUFJLEdBQUc7QUFDdEIsYUFBSyxZQUFZLEtBQUs7QUFBQSxVQUNwQixNQUFNO0FBQUEsVUFDTixRQUFRO0FBQUEsVUFDUixJQUFJO0FBQUEsVUFDSixNQUFNO0FBQUEsVUFDTixTQUFTO0FBQUEsUUFDWCxDQUFDO0FBQUEsTUFDSDtBQUdBLGVBQVMsSUFBSSxHQUFHLElBQUksSUFBSSxLQUFLO0FBQzNCLGNBQU0sS0FBSyxLQUFLLElBQUk7QUFBQSxVQUNsQixlQUFBQSxRQUFPLEtBQUssUUFBUSxHQUFHLE9BQU87QUFBQSxVQUM5QixlQUFBQSxRQUFPLEtBQUssUUFBUSxHQUFHLE9BQU87QUFBQSxVQUM5QjtBQUFBLFFBQ0Y7QUFDQSxXQUFHLFNBQVMsZUFBQUEsUUFBTyxLQUFLLGFBQWEsTUFBTSxJQUFJLENBQUM7QUFDaEQsV0FBRyxTQUFTLGVBQUFBLFFBQU8sS0FBSyxhQUFhLE1BQU0sR0FBRyxDQUFDO0FBQy9DLFlBQUksSUFBSSxNQUFNLEVBQUcsSUFBRyxRQUFRLFFBQVE7QUFDcEMsYUFBSyxVQUFVLElBQUksRUFBRTtBQUNyQixhQUFLLE9BQU8sS0FBSztBQUFBLFVBQ2YsUUFBUTtBQUFBLFVBQ1IsSUFBSSxlQUFBQSxRQUFPLEtBQUssYUFBYSxLQUFLLEdBQUc7QUFBQSxVQUNyQyxJQUFJLGVBQUFBLFFBQU8sS0FBSyxhQUFhLElBQUksRUFBRTtBQUFBLFVBQ25DLFVBQVUsZUFBQUEsUUFBTyxLQUFLLGFBQWEsTUFBTSxHQUFHO0FBQUEsVUFDNUMsV0FBVyxlQUFBQSxRQUFPLEtBQUssYUFBYSxHQUFHLEtBQUssS0FBSyxDQUFDO0FBQUEsUUFDcEQsQ0FBQztBQUFBLE1BQ0g7QUFHQSxXQUFLLFVBQVUsS0FBSyxJQUFJLFVBQVUsR0FBRyxDQUFDO0FBQ3RDLFlBQU0sVUFBVTtBQUNoQixZQUFNLFVBQVU7QUFDaEIsZUFBUyxJQUFJLEdBQUcsSUFBSSxHQUFHLEtBQUs7QUFDMUIsY0FBTSxLQUFLLFlBQVksSUFBSSxLQUFLO0FBQ2hDLGNBQU0sUUFBUSxLQUFLLElBQUksTUFBTSxJQUFJLEtBQUssbUJBQW1CO0FBQ3pELGNBQU0sZUFBZSxTQUFTLE9BQU87QUFDckMsY0FBTSxTQUFTLElBQUk7QUFDbkIsYUFBSyxRQUFRLElBQUksS0FBSztBQUN0QixhQUFLLG1CQUFtQixLQUFLLEtBQUs7QUFBQSxNQUNwQztBQUdBLGVBQVMsSUFBSSxHQUFHLElBQUksR0FBRyxLQUFLO0FBQzFCLGNBQU0sS0FBSyxLQUFLLElBQUk7QUFBQSxVQUNsQixlQUFBQSxRQUFPLEtBQUssUUFBUSxNQUFNLFVBQVUsR0FBRztBQUFBLFVBQ3ZDLGVBQUFBLFFBQU8sS0FBSyxRQUFRLEdBQUcsT0FBTztBQUFBLFVBQzlCO0FBQUEsUUFDRjtBQUNBLFdBQUcsU0FBUyxlQUFBQSxRQUFPLEtBQUssYUFBYSxHQUFLLElBQUksQ0FBQztBQUMvQyxXQUFHLFNBQVMsZUFBQUEsUUFBTyxLQUFLLGFBQWEsTUFBTSxJQUFJLENBQUM7QUFDaEQsYUFBSyxRQUFRLElBQUksRUFBRTtBQUNuQixhQUFLLFNBQVMsS0FBSztBQUFBLFVBQ2pCLFFBQVE7QUFBQSxVQUNSLElBQUksZUFBQUEsUUFBTyxLQUFLLGFBQWEsS0FBSyxHQUFHO0FBQUEsVUFDckMsSUFBSSxlQUFBQSxRQUFPLEtBQUssYUFBYSxJQUFJLEVBQUU7QUFBQSxVQUNuQyxVQUFVLGVBQUFBLFFBQU8sS0FBSyxhQUFhLElBQU0sQ0FBRztBQUFBLFVBQzVDLFdBQVcsZUFBQUEsUUFBTyxLQUFLLGFBQWEsR0FBRyxLQUFLLEtBQUssQ0FBQztBQUFBLFFBQ3BELENBQUM7QUFBQSxNQUNIO0FBQ0EsV0FBSyxVQUFVLElBQUksS0FBSyxPQUFPO0FBQUEsSUFDakM7QUFBQSxJQUVRLHVCQUE2QjtBQUNuQyxXQUFLLG9CQUFvQixLQUFLLElBQUksVUFBVSxHQUFHLENBQUM7QUFDaEQsV0FBSyxrQkFBa0IsV0FBVyxLQUFLO0FBQ3ZDLFdBQUssT0FBTyxJQUFJLEtBQUssaUJBQWlCO0FBRXRDLFlBQU0sSUFBSSxLQUFLLElBQUksS0FBSyxLQUFLLE1BQU0sS0FBSztBQUN4QyxZQUFNLElBQUksS0FBSyxJQUFJLEtBQUssS0FBSyxNQUFNLE1BQU07QUFDekMsZUFBUyxJQUFJLEdBQUcsSUFBSSxvQkFBb0IsS0FBSztBQUMzQyxjQUFNLFVBQVUsSUFBSSxNQUFNO0FBQzFCLGNBQU0sS0FBSyxLQUFLLElBQUk7QUFBQSxVQUNsQixlQUFBQSxRQUFPLEtBQUssUUFBUSxHQUFHLENBQUM7QUFBQSxVQUN4QixlQUFBQSxRQUFPLEtBQUssUUFBUSxDQUFDLEdBQUcsQ0FBQztBQUFBLFVBQ3pCLFVBQVUsY0FBYztBQUFBLFFBQzFCO0FBQ0EsWUFBSSxDQUFDLFNBQVM7QUFDWixhQUFHLFFBQVEsZ0JBQWdCLElBQUksZ0JBQWdCLE1BQU0sQ0FBQztBQUFBLFFBQ3hELE9BQU87QUFDTCxhQUFHLFFBQVEsSUFBSSxNQUFNLElBQUksV0FBVyxRQUFRO0FBQUEsUUFDOUM7QUFDQSxjQUFNLFlBQVksVUFDZCxlQUFBQSxRQUFPLEtBQUssYUFBYSxNQUFNLElBQUksSUFDbkMsZUFBQUEsUUFBTyxLQUFLLGFBQWEsTUFBTSxJQUFJO0FBQ3ZDLFdBQUcsU0FBUyxTQUFTO0FBQ3JCLFdBQUcsU0FBUyxlQUFBQSxRQUFPLEtBQUssYUFBYSxNQUFNLElBQUksQ0FBQztBQUNoRCxhQUFLLGtCQUFrQixJQUFJLEVBQUU7QUFDN0IsYUFBSyxhQUFhLEtBQUs7QUFBQSxVQUNyQixRQUFRO0FBQUEsVUFDUixJQUFJLGVBQUFBLFFBQU8sS0FBSyxhQUFhLEtBQUssRUFBRTtBQUFBLFVBQ3BDLElBQUksZUFBQUEsUUFBTyxLQUFLLGFBQWEsSUFBSSxHQUFHO0FBQUEsVUFDcEMsVUFBVSxlQUFBQSxRQUFPLEtBQUssYUFBYSxNQUFNLEdBQUc7QUFBQSxVQUM1QyxXQUFXLGVBQUFBLFFBQU8sS0FBSyxhQUFhLEdBQUcsS0FBSyxLQUFLLENBQUM7QUFBQSxVQUNsRCxjQUFjLGVBQUFBLFFBQU8sS0FBSyxhQUFhLEdBQUcsQ0FBQztBQUFBLFVBQzNDO0FBQUEsUUFDRixDQUFDO0FBQUEsTUFDSDtBQUFBLElBQ0Y7QUFBQSxJQUVRLG9CQUEwQjtBQUNoQyxZQUFNLElBQUksS0FBSztBQUNmLFFBQUUsTUFBTTtBQUNSLFlBQU0sV0FBVyxlQUFlO0FBQ2hDLFlBQU0sWUFBWSxZQUFZO0FBRzlCLFFBQUUsVUFBVSxHQUFHLFVBQVUsR0FBRztBQUM1QixRQUFFLFlBQVksVUFBVSxXQUFXLEdBQUcsV0FBVyxXQUFXLENBQUM7QUFHN0QsUUFBRSxVQUFVLEtBQUssVUFBVSxJQUFJO0FBQy9CLFFBQUUsWUFBWSxVQUFVLFdBQVcsR0FBRyxVQUFVLFdBQVcsRUFBRTtBQUM3RCxRQUFFLFlBQVksV0FBVyxXQUFXLEdBQUcsV0FBVyxXQUFXLEVBQUU7QUFDL0QsZUFBUyxLQUFLLEtBQUssTUFBTSxLQUFLLE1BQU0sS0FBSztBQUN2QyxVQUFFLFVBQVUsR0FBRyxVQUFVLElBQUk7QUFDN0IsVUFBRSxZQUFZLFdBQVcsSUFBSSxXQUFXLEdBQUcsV0FBVyxJQUFJLFdBQVcsRUFBRTtBQUN2RSxVQUFFLFlBQVksV0FBVyxJQUFJLFdBQVcsR0FBRyxXQUFXLElBQUksV0FBVyxFQUFFO0FBQUEsTUFDekU7QUFHQSxRQUFFLFVBQVUsVUFBVSxJQUFJO0FBQzFCLFFBQUUsZ0JBQWdCLFdBQVcsR0FBRyxXQUFXLElBQUksSUFBSSxJQUFJLENBQUM7QUFDeEQsUUFBRSxVQUFVLFVBQVUsSUFBSTtBQUMxQixRQUFFLFNBQVMsV0FBVyxHQUFHLFdBQVcsR0FBRyxJQUFJLENBQUM7QUFBQSxJQUM5QztBQUFBLElBRVEsV0FBaUI7QUFDdkIsV0FBSyxlQUFlLEtBQUssSUFBSSxVQUFVLEdBQUcsQ0FBQztBQUMzQyxXQUFLLE9BQU8sSUFBSSxLQUFLLFlBQVk7QUFFakMsV0FBSyxRQUFRLEtBQUssSUFBSSxTQUFTO0FBQy9CLFdBQUssYUFBYSxJQUFJLEtBQUssS0FBSztBQUVoQyxXQUFLLG9CQUFvQixLQUFLLElBQUksTUFBTSxHQUFHLEdBQUcsaUJBQWlCO0FBQy9ELFdBQUssaUJBQWlCLEtBQUssSUFBSSxNQUFNLEdBQUcsR0FBRyxjQUFjO0FBQ3pELFdBQUssa0JBQWtCLEtBQUssSUFBSSxTQUFTO0FBQ3pDLFdBQUssZUFBZSxLQUFLLElBQUksU0FBUztBQUV0QyxXQUFLLGdCQUFnQixLQUFLLElBQ3ZCLEtBQUssR0FBRyxHQUFHLHNCQUFPO0FBQUEsUUFDakIsWUFBWTtBQUFBLFFBQ1osVUFBVTtBQUFBLFFBQ1YsV0FBVztBQUFBLFFBQ1gsT0FBTztBQUFBLE1BQ1QsQ0FBQyxFQUNBLFVBQVUsR0FBRyxHQUFHO0FBRW5CLFdBQUssYUFBYSxLQUFLLElBQ3BCLEtBQUssR0FBRyxHQUFHLHNCQUFPO0FBQUEsUUFDakIsWUFBWTtBQUFBLFFBQ1osVUFBVTtBQUFBLFFBQ1YsV0FBVztBQUFBLFFBQ1gsT0FBTztBQUFBLE1BQ1QsQ0FBQyxFQUNBLFVBQVUsR0FBRyxHQUFHO0FBRW5CLFdBQUsscUJBQXFCLEtBQUssSUFDNUIsS0FBSyxHQUFHLEdBQUcsS0FBSztBQUFBLFFBQ2YsWUFBWTtBQUFBLFFBQ1osVUFBVTtBQUFBLFFBQ1YsV0FBVztBQUFBLFFBQ1gsT0FBTztBQUFBLFFBQ1AsUUFBUTtBQUFBLFFBQ1IsaUJBQWlCO0FBQUEsTUFDbkIsQ0FBQyxFQUNBLFVBQVUsR0FBRztBQUVoQixXQUFLLGtCQUFrQixLQUFLLElBQ3pCLEtBQUssR0FBRyxHQUFHLEtBQUs7QUFBQSxRQUNmLFlBQVk7QUFBQSxRQUNaLFVBQVU7QUFBQSxRQUNWLFdBQVc7QUFBQSxRQUNYLE9BQU87QUFBQSxRQUNQLFFBQVE7QUFBQSxRQUNSLGlCQUFpQjtBQUFBLE1BQ25CLENBQUMsRUFDQSxVQUFVLEdBQUc7QUFFaEIsV0FBSyxlQUFlLEtBQUssSUFDdEIsS0FBSyxHQUFHLEdBQUcsaUNBQWE7QUFBQSxRQUN2QixZQUFZO0FBQUEsUUFDWixVQUFVO0FBQUEsUUFDVixXQUFXO0FBQUEsUUFDWCxPQUFPO0FBQUEsTUFDVCxDQUFDLEVBQ0EsVUFBVSxHQUFHO0FBRWhCLFdBQUssZUFBZSxLQUFLLElBQ3RCLEtBQUssR0FBRyxHQUFHLHdCQUFTO0FBQUEsUUFDbkIsWUFBWTtBQUFBLFFBQ1osVUFBVTtBQUFBLFFBQ1YsT0FBTztBQUFBLE1BQ1QsQ0FBQyxFQUNBLFVBQVUsR0FBRztBQUVoQixXQUFLLFlBQVksS0FBSyxJQUFJLFNBQVM7QUFDbkMsV0FBSyxjQUFjLEtBQUssSUFDckIsS0FBSyxHQUFHLEdBQUcsSUFBSTtBQUFBLFFBQ2QsWUFBWTtBQUFBLFFBQ1osVUFBVTtBQUFBLFFBQ1YsT0FBTztBQUFBLFFBQ1AsT0FBTztBQUFBLE1BQ1QsQ0FBQyxFQUNBLFVBQVUsR0FBRztBQUVoQixXQUFLLGFBQWEsSUFBSTtBQUFBLFFBQ3BCLEtBQUs7QUFBQSxRQUNMLEtBQUs7QUFBQSxRQUNMLEtBQUs7QUFBQSxRQUNMLEtBQUs7QUFBQSxRQUNMLEtBQUs7QUFBQSxRQUNMLEtBQUs7QUFBQSxRQUNMLEtBQUs7QUFBQSxRQUNMLEtBQUs7QUFBQSxRQUNMLEtBQUs7QUFBQSxRQUNMLEtBQUs7QUFBQSxRQUNMLEtBQUs7QUFBQSxRQUNMLEtBQUs7QUFBQSxNQUNQLENBQUM7QUFHRCxXQUFLLHdCQUF3QixLQUFLLElBQUksVUFBVSxHQUFHLENBQUM7QUFDcEQsV0FBSyxpQkFBaUIsS0FBSyxJQUFJLFNBQVM7QUFDeEMsV0FBSyxlQUFlLFVBQVUsU0FBVSxHQUFHO0FBQzNDLFdBQUssZUFBZSxXQUFXLEdBQUcsR0FBRyxFQUFFO0FBQ3ZDLFdBQUssZUFBZSxVQUFVLEdBQUcsVUFBVSxDQUFDO0FBQzVDLFdBQUssZUFBZSxhQUFhLEdBQUcsR0FBRyxFQUFFO0FBQ3pDLFdBQUssdUJBQXVCLEtBQUssSUFBSSxNQUFNLEdBQUcsR0FBRyxjQUFjO0FBQy9ELFdBQUsscUJBQXFCLGVBQWUsSUFBSSxFQUFFO0FBQy9DLFdBQUssb0JBQW9CLEtBQUssSUFDM0IsS0FBSyxJQUFJLEdBQUcsVUFBSztBQUFBLFFBQ2hCLFlBQVk7QUFBQSxRQUNaLFVBQVU7QUFBQSxRQUNWLFdBQVc7QUFBQSxRQUNYLE9BQU87QUFBQSxRQUNQLFFBQVE7QUFBQSxRQUNSLGlCQUFpQjtBQUFBLE1BQ25CLENBQUMsRUFDQSxVQUFVLEdBQUc7QUFDaEIsV0FBSyxvQkFBb0IsS0FBSyxJQUMzQixLQUFLLEdBQUcsSUFBSSxzQkFBTztBQUFBLFFBQ2xCLFlBQVk7QUFBQSxRQUNaLFVBQVU7QUFBQSxRQUNWLFdBQVc7QUFBQSxRQUNYLE9BQU87QUFBQSxRQUNQLFFBQVE7QUFBQSxRQUNSLGlCQUFpQjtBQUFBLE1BQ25CLENBQUMsRUFDQSxVQUFVLEdBQUc7QUFDaEIsV0FBSyxzQkFBc0IsSUFBSTtBQUFBLFFBQzdCLEtBQUs7QUFBQSxRQUNMLEtBQUs7QUFBQSxRQUNMLEtBQUs7QUFBQSxRQUNMLEtBQUs7QUFBQSxNQUNQLENBQUM7QUFDRCxXQUFLLHNCQUFzQixXQUFXLEtBQUs7QUFDM0MsV0FBSyxPQUFPLElBQUksS0FBSyxxQkFBcUI7QUFHMUMsV0FBSyx5QkFBeUIsS0FBSyxJQUFJLFVBQVUsR0FBRyxDQUFDO0FBQ3JELFdBQUssa0JBQWtCLEtBQUssSUFBSSxTQUFTO0FBQ3pDLFdBQUssZ0JBQWdCLFVBQVUsU0FBVSxJQUFJO0FBQzdDLFdBQUssZ0JBQWdCLFdBQVcsR0FBRyxHQUFHLEVBQUU7QUFDeEMsV0FBSyxnQkFBZ0IsVUFBVSxLQUFLLFNBQVUsQ0FBQztBQUMvQyxXQUFLLGdCQUFnQixhQUFhLEdBQUcsR0FBRyxFQUFFO0FBQzFDLFdBQUssb0JBQW9CLEtBQUssSUFBSSxNQUFNLEdBQUcsR0FBRyxNQUFNO0FBQ3BELFdBQUssa0JBQWtCLFNBQVMsSUFBSTtBQUNwQyxXQUFLLHVCQUF1QixJQUFJLENBQUMsS0FBSyxpQkFBaUIsS0FBSyxpQkFBaUIsQ0FBQztBQUM5RSxXQUFLLHVCQUF1QixXQUFXLEtBQUs7QUFDNUMsV0FBSyxPQUFPLElBQUksS0FBSyxzQkFBc0I7QUFHM0MsV0FBSyxtQkFBbUIsS0FBSyxJQUFJLFVBQVUsR0FBRyxDQUFDO0FBQy9DLFdBQUssWUFBWSxLQUFLLElBQUksU0FBUztBQUNuQyxXQUFLLGNBQWMsS0FBSyxJQUNyQixLQUFLLEdBQUcsR0FBRyxZQUFPO0FBQUEsUUFDakIsWUFBWTtBQUFBLFFBQ1osVUFBVTtBQUFBLFFBQ1YsV0FBVztBQUFBLFFBQ1gsT0FBTztBQUFBLE1BQ1QsQ0FBQyxFQUNBLFVBQVUsR0FBRztBQUNoQixXQUFLLGlCQUFpQixJQUFJLENBQUMsS0FBSyxXQUFXLEtBQUssV0FBVyxDQUFDO0FBQzVELFdBQUssT0FBTyxJQUFJLEtBQUssZ0JBQWdCO0FBR3JDLFdBQUssc0JBQXNCLEtBQUssSUFBSSxVQUFVLEdBQUcsQ0FBQztBQUNsRCxXQUFLLGVBQWUsS0FBSyxJQUFJLFNBQVM7QUFDdEMsV0FBSyxpQkFBaUIsS0FBSyxJQUN4QixLQUFLLEdBQUcsR0FBRyw0Q0FBYztBQUFBLFFBQ3hCLFlBQVk7QUFBQSxRQUNaLFVBQVU7QUFBQSxRQUNWLFdBQVc7QUFBQSxRQUNYLE9BQU87QUFBQSxRQUNQLFFBQVE7QUFBQSxRQUNSLGlCQUFpQjtBQUFBLFFBQ2pCLE9BQU87QUFBQSxNQUNULENBQUMsRUFDQSxVQUFVLEdBQUc7QUFDaEIsV0FBSyxvQkFBb0IsSUFBSSxDQUFDLEtBQUssY0FBYyxLQUFLLGNBQWMsQ0FBQztBQUNyRSxXQUFLLE9BQU8sSUFBSSxLQUFLLG1CQUFtQjtBQUd4QyxXQUFLLHNCQUFzQixLQUFLLElBQUksVUFBVSxHQUFHLENBQUM7QUFDbEQsV0FBSyxlQUFlLEtBQUssSUFBSSxTQUFTO0FBQ3RDLFdBQUssaUJBQWlCLEtBQUssSUFDeEIsS0FBSyxHQUFHLEdBQUcsb0NBQVc7QUFBQSxRQUNyQixZQUFZO0FBQUEsUUFDWixVQUFVO0FBQUEsUUFDVixXQUFXO0FBQUEsUUFDWCxPQUFPO0FBQUEsUUFDUCxRQUFRO0FBQUEsUUFDUixpQkFBaUI7QUFBQSxRQUNqQixPQUFPO0FBQUEsTUFDVCxDQUFDLEVBQ0EsVUFBVSxHQUFHO0FBQ2hCLFdBQUssb0JBQW9CLElBQUksQ0FBQyxLQUFLLGNBQWMsS0FBSyxjQUFjLENBQUM7QUFDckUsV0FBSyxPQUFPLElBQUksS0FBSyxtQkFBbUI7QUFHeEMsV0FBSyxNQUFNLEdBQUcsZUFBZSxDQUFDLE1BQTRCO0FBQ3hELFlBQUksS0FBSyxZQUFZLFNBQVMsRUFBRSxHQUFHLEVBQUUsQ0FBQyxHQUFHO0FBQ3ZDLGVBQUssTUFBTSxPQUFPO0FBQ2xCLGdCQUFNLFFBQVEsS0FBSyxNQUFNLFdBQVc7QUFDcEMsZUFBSyxZQUFZLFFBQVEsUUFBUSxjQUFTLFVBQUs7QUFDL0M7QUFBQSxRQUNGO0FBRUEsWUFBSSxLQUFLLFdBQVcsYUFBYSxLQUFLLG9CQUFvQixTQUFTO0FBQ2pFLGNBQUksS0FBSyxlQUFlLFNBQVMsRUFBRSxHQUFHLEVBQUUsQ0FBQyxHQUFHO0FBQzFDLGlCQUFLLHNCQUFzQixFQUFFO0FBQzdCLGlCQUFLLFNBQVMscUJBQXFCLFFBQVE7QUFDM0M7QUFBQSxVQUNGO0FBQ0EsY0FBSSxLQUFLLGVBQWUsU0FBUyxFQUFFLEdBQUcsRUFBRSxDQUFDLEdBQUc7QUFDMUMsaUJBQUssc0JBQXNCLEVBQUU7QUFDN0IsaUJBQUssU0FBUyxxQkFBcUIsT0FBTztBQUMxQztBQUFBLFVBQ0Y7QUFBQSxRQUNGO0FBRUEsWUFBSSxLQUFLLFdBQVcsU0FBUztBQUMzQixxQkFBVyxRQUFRLGtCQUFrQjtBQUNuQyxnQkFBSSxLQUFLLGtCQUFrQixJQUFJLEVBQUUsU0FBUyxFQUFFLEdBQUcsRUFBRSxDQUFDLEdBQUc7QUFDbkQsbUJBQUssTUFBTSxPQUFPO0FBQ2xCLG1CQUFLLGNBQWMsSUFBSTtBQUN2QixtQkFBSyxNQUFNLFlBQVk7QUFDdkI7QUFBQSxZQUNGO0FBQUEsVUFDRjtBQUNBLGNBQUksS0FBSyxrQkFBa0IsU0FBUyxFQUFFLEdBQUcsRUFBRSxDQUFDLEdBQUc7QUFDN0MsaUJBQUssTUFBTSxPQUFPO0FBQ2xCLGlCQUFLLE1BQU0sWUFBWTtBQUN2QixpQkFBSyxXQUFXO0FBQ2hCO0FBQUEsVUFDRjtBQUFBLFFBQ0Y7QUFFQSxZQUFJLEtBQUssV0FBVyxZQUFZO0FBQzlCLGNBQUksS0FBSyxvQkFBb0IsU0FBUyxFQUFFLEdBQUcsRUFBRSxDQUFDLEdBQUc7QUFDL0MsaUJBQUssTUFBTSxPQUFPO0FBQ2xCLGlCQUFLLE1BQU0sWUFBWTtBQUN2QixpQkFBSyxXQUFXO0FBQ2hCO0FBQUEsVUFDRjtBQUNBLGNBQUksS0FBSyxtQkFBbUIsU0FBUyxFQUFFLEdBQUcsRUFBRSxDQUFDLEdBQUc7QUFDOUMsaUJBQUssTUFBTSxPQUFPO0FBQ2xCLGlCQUFLLE1BQU0sWUFBWTtBQUN2QixpQkFBSyxVQUFVLE9BQU87QUFDdEI7QUFBQSxVQUNGO0FBQUEsUUFDRjtBQUVBLFlBQUksS0FBSyxXQUFXLGlCQUFpQixLQUFLLG9CQUFvQixNQUFNO0FBQ2xFLGVBQUssTUFBTSxZQUFZO0FBQ3ZCLGVBQUssb0JBQW9CO0FBQ3pCO0FBQUEsUUFDRjtBQUVBLFlBQUksS0FBSyxXQUFXLGFBQWEsS0FBSyxhQUFhO0FBQ2pELGVBQUssTUFBTSxZQUFZO0FBQ3ZCLGVBQUssb0JBQW9CO0FBQUEsUUFDM0I7QUFBQSxNQUNGLENBQUM7QUFFRCxXQUFLLE1BQU0sR0FBRyxhQUFhLENBQUMsTUFBNEI7QUFDdEQsWUFBSSxLQUFLLHdCQUF3QixFQUFFLElBQUk7QUFDckMsZUFBSyxzQkFBc0I7QUFDM0IsZUFBSyxTQUFTLG1CQUFtQixRQUFRO0FBQUEsUUFDM0M7QUFDQSxZQUFJLEtBQUssd0JBQXdCLEVBQUUsSUFBSTtBQUNyQyxlQUFLLHNCQUFzQjtBQUMzQixlQUFLLFNBQVMsbUJBQW1CLE9BQU87QUFBQSxRQUMxQztBQUFBLE1BQ0YsQ0FBQztBQUFBLElBQ0g7QUFBQSxJQUVRLGNBQW9CO0FBQzFCLFdBQUssa0JBQWtCLEtBQUssSUFBSSxVQUFVLEdBQUcsQ0FBQztBQUM5QyxXQUFLLFdBQVcsS0FBSyxJQUFJLFNBQVM7QUFDbEMsV0FBSyxhQUFhLEtBQUssSUFDcEIsS0FBSyxHQUFHLEdBQUcsSUFBSTtBQUFBLFFBQ2QsWUFBWTtBQUFBLFFBQ1osVUFBVTtBQUFBLFFBQ1YsV0FBVztBQUFBLFFBQ1gsT0FBTztBQUFBLFFBQ1AsUUFBUTtBQUFBLFFBQ1IsaUJBQWlCO0FBQUEsUUFDakIsT0FBTztBQUFBLE1BQ1QsQ0FBQyxFQUNBLFVBQVUsR0FBRztBQUNoQixXQUFLLGdCQUFnQixJQUFJLENBQUMsS0FBSyxVQUFVLEtBQUssVUFBVSxDQUFDO0FBQ3pELFdBQUssZ0JBQWdCLFdBQVcsS0FBSztBQUNyQyxXQUFLLE9BQU8sSUFBSSxLQUFLLGVBQWU7QUFBQSxJQUN0QztBQUFBLElBRVEsb0JBQTBCO0FBQ2hDLFdBQUssaUJBQWlCLEtBQUssSUFBSSxVQUFVLEdBQUcsQ0FBQztBQUM3QyxXQUFLLE9BQU8sSUFBSSxLQUFLLGNBQWM7QUFBQSxJQUNyQztBQUFBLElBRU8sY0FBYyxNQUF3QjtBQUMzQyxVQUFJLEtBQUssZUFBZSxLQUFNO0FBQzlCLFdBQUssYUFBYTtBQUNsQixVQUFJLEtBQUssV0FBVyxTQUFTO0FBQzNCLGFBQUssb0JBQW9CLEtBQUssTUFBTSxPQUFPLEtBQUssTUFBTSxNQUFNO0FBQUEsTUFDOUQ7QUFDQSxXQUFLLGVBQWU7QUFBQSxJQUN0QjtBQUFBLElBRVEsb0JBQW9CLEdBQVcsR0FBaUI7QUFDdEQsWUFBTSxLQUFLLEtBQUssTUFBTSxDQUFDO0FBQ3ZCLFlBQU0sS0FBSyxLQUFLLE1BQU0sQ0FBQztBQUN2QixZQUFNLFlBQVksR0FBRyxFQUFFLElBQUksRUFBRSxJQUFJLEtBQUssVUFBVTtBQUNoRCxVQUFJLEtBQUssdUJBQXVCLGFBQWEsS0FBSyxlQUFlLFNBQVMsR0FBRztBQUMzRTtBQUFBLE1BQ0Y7QUFDQSxXQUFLLHFCQUFxQjtBQUMxQixXQUFLLGVBQWUsVUFBVSxJQUFJO0FBQ2xDLFlBQU0sV0FBVyxLQUFLO0FBQ3RCLFlBQU0sVUFBVSxLQUFLO0FBRXJCLFlBQU0sV0FBVyxLQUFLLElBQUksU0FBUztBQUNuQyxlQUFTLFVBQVUsU0FBVSxJQUFJO0FBQ2pDLGVBQVMsU0FBUyxHQUFHLEdBQUcsSUFBSSxFQUFFO0FBQzlCLFdBQUssZUFBZSxJQUFJLFFBQVE7QUFFaEMsWUFBTSxRQUFRLEtBQUssTUFBTSxLQUFLLElBQUksS0FBSyxJQUFJLFdBQVcsTUFBTSxHQUFHLENBQUM7QUFDaEUsWUFBTSxRQUFRLEtBQUssTUFBTSxVQUFVLEtBQUssSUFBSSxLQUFLLElBQUksR0FBRyxJQUFJLFdBQVcsTUFBTSxHQUFHO0FBQ2hGLFlBQU0sS0FBSyxLQUFLLE1BQU0sS0FBSyxDQUFDO0FBQzVCLFlBQU0sS0FBSyxLQUFLLE1BQU0sS0FBSyxDQUFDO0FBQzVCLFlBQU0sT0FBTyxLQUFLLE1BQU0sS0FBSyxRQUFRLENBQUM7QUFFdEMsWUFBTSxPQUFPLEtBQUssSUFBSSxTQUFTO0FBQy9CLFdBQUssVUFBVSxTQUFVLElBQUk7QUFDN0IsV0FBSyxnQkFBZ0IsS0FBSyxRQUFRLEdBQUcsTUFBTSxPQUFPLE9BQU8sRUFBRTtBQUMzRCxXQUFLLFVBQVUsR0FBRyxVQUFVLENBQUM7QUFDN0IsV0FBSyxrQkFBa0IsS0FBSyxRQUFRLEdBQUcsTUFBTSxPQUFPLE9BQU8sRUFBRTtBQUM3RCxXQUFLLFVBQVUsS0FBSyxVQUFVLElBQUk7QUFDbEMsV0FBSyxrQkFBa0IsS0FBSyxRQUFRLElBQUksR0FBRyxPQUFPLEdBQUcsUUFBUSxJQUFJLFFBQVEsSUFBSSxFQUFFO0FBQy9FLFdBQUssZUFBZSxJQUFJLElBQUk7QUFFNUIsWUFBTSxTQUFTLFFBQVEsVUFBVSxLQUFLO0FBQ3RDLFlBQU0sUUFBUSxLQUFLLElBQ2hCLEtBQUssSUFBSSxRQUFRLG1FQUFrQjtBQUFBLFFBQ2xDLFlBQVk7QUFBQSxRQUNaLFVBQVUsVUFBVSxTQUFTO0FBQUEsUUFDN0IsV0FBVztBQUFBLFFBQ1gsT0FBTztBQUFBLE1BQ1QsQ0FBQyxFQUNBLFVBQVUsR0FBRztBQUVoQixZQUFNLFlBQVksV0FBVyxTQUFTLFVBQVUsU0FBUztBQUN6RCxZQUFNLFlBQVksS0FBSyxJQUNwQixLQUFLLElBQUksVUFBVSxVQUFVLEtBQUssS0FBSywwREFBYTtBQUFBLFFBQ25ELFlBQVk7QUFBQSxRQUNaLFVBQVU7QUFBQSxRQUNWLFdBQVc7QUFBQSxRQUNYLE9BQU87QUFBQSxRQUNQLFFBQVE7QUFBQSxRQUNSLGlCQUFpQjtBQUFBLE1BQ25CLENBQUMsRUFDQSxVQUFVLEdBQUc7QUFFaEIsWUFBTSxVQUFVLEtBQUssSUFDbEI7QUFBQSxRQUNDO0FBQUEsUUFDQSxVQUFVLFVBQVUsS0FBSztBQUFBLFFBQ3pCO0FBQUEsUUFDQTtBQUFBLFVBQ0UsWUFBWTtBQUFBLFVBQ1osVUFBVSxXQUFXLFNBQVM7QUFBQSxVQUM5QixPQUFPO0FBQUEsVUFDUCxPQUFPO0FBQUEsUUFDVDtBQUFBLE1BQ0YsRUFDQyxVQUFVLEdBQUc7QUFFaEIsV0FBSyxlQUFlLElBQUksQ0FBQyxPQUFPLFdBQVcsT0FBTyxDQUFDO0FBR25ELFlBQU0sYUFBYSxVQUFVLFVBQVUsS0FBSztBQUM1QyxZQUFNLGFBQWEsS0FBSyxJQUNyQixLQUFLLElBQUksWUFBWSwyQkFBTyxtQkFBbUIsS0FBSyxVQUFVLEVBQUUsSUFBSSxJQUFJO0FBQUEsUUFDdkUsWUFBWTtBQUFBLFFBQ1osVUFBVSxVQUFVLFNBQVM7QUFBQSxRQUM3QixXQUFXO0FBQUEsUUFDWCxPQUFPO0FBQUEsTUFDVCxDQUFDLEVBQ0EsVUFBVSxHQUFHO0FBQ2hCLFdBQUssZUFBZSxJQUFJLFVBQVU7QUFFbEMsWUFBTSxhQUFhLFdBQVcsSUFBSTtBQUNsQyxZQUFNLGFBQWEsS0FBSyxJQUFJLFFBQVEsSUFBSSxXQUFXLE1BQU0sR0FBRztBQUM1RCxZQUFNLFlBQVksYUFBYSxhQUFhLEtBQUs7QUFDakQsWUFBTSxXQUFXLFVBQVUsS0FBSztBQUNoQyxZQUFNLFdBQVcsY0FBYyxVQUFVLEtBQUs7QUFFOUMsWUFBTSxVQUFVLEtBQUssSUFBSSxTQUFTO0FBQ2xDLFdBQUssZUFBZSxJQUFJLE9BQU87QUFFL0IsdUJBQWlCLFFBQVEsQ0FBQyxNQUFNLFFBQVE7QUFDdEMsY0FBTSxNQUFNLG1CQUFtQixJQUFJO0FBQ25DLGNBQU0sS0FBSyxLQUFLLGFBQWEsSUFBSSxPQUFPLFdBQVcsY0FBYyxXQUFXO0FBQzVFLGNBQU0sV0FBVyxLQUFLLGVBQWU7QUFFckMsYUFBSyxrQkFBa0IsSUFBSSxFQUFFLE1BQU0sS0FBSyxXQUFXLEdBQUcsV0FBVyxXQUFXLEdBQUcsVUFBVSxRQUFRO0FBRWpHLFlBQUksVUFBVTtBQUNaLGdCQUFNLFVBQVUsU0FBUyxTQUFTLFVBQVcsU0FBUyxXQUFXLFdBQVc7QUFDNUUsa0JBQVEsVUFBVSxTQUFTLENBQUM7QUFDNUIsa0JBQVEsZ0JBQWdCLEtBQUssV0FBVyxHQUFHLFdBQVcsV0FBVyxHQUFHLFVBQVUsVUFBVSxFQUFFO0FBQzFGLGtCQUFRLFVBQVUsR0FBRyxVQUFVLENBQUM7QUFDaEMsa0JBQVEsa0JBQWtCLEtBQUssV0FBVyxHQUFHLFdBQVcsV0FBVyxHQUFHLFVBQVUsVUFBVSxFQUFFO0FBQUEsUUFDOUYsT0FBTztBQUNMLGtCQUFRLFVBQVUsU0FBVSxJQUFJO0FBQ2hDLGtCQUFRLGdCQUFnQixLQUFLLFdBQVcsR0FBRyxXQUFXLFdBQVcsR0FBRyxVQUFVLFVBQVUsRUFBRTtBQUMxRixrQkFBUSxVQUFVLEtBQUssVUFBVSxHQUFHO0FBQ3BDLGtCQUFRLGtCQUFrQixLQUFLLFdBQVcsR0FBRyxXQUFXLFdBQVcsR0FBRyxVQUFVLFVBQVUsRUFBRTtBQUFBLFFBQzlGO0FBRUEsY0FBTSxNQUFNLEtBQUssSUFDZCxLQUFLLElBQUksVUFBVSxJQUFJLE9BQU87QUFBQSxVQUM3QixZQUFZO0FBQUEsVUFDWixVQUFVLFdBQVcsU0FBUztBQUFBLFVBQzlCLFdBQVc7QUFBQSxVQUNYLE9BQU8sV0FBVyxZQUFZO0FBQUEsUUFDaEMsQ0FBQyxFQUNBLFVBQVUsR0FBRztBQUNoQixhQUFLLGVBQWUsSUFBSSxHQUFHO0FBQUEsTUFDN0IsQ0FBQztBQUdELFlBQU0sT0FBTyxLQUFLLElBQUksUUFBUSxJQUFJLEdBQUc7QUFDckMsWUFBTSxPQUFPLFVBQVUsS0FBSztBQUM1QixZQUFNLE9BQU8sWUFBWSxVQUFVLEtBQUs7QUFDeEMsV0FBSyxrQkFBa0IsTUFBTSxLQUFLLE9BQU8sR0FBRyxPQUFPLE9BQU8sR0FBRyxNQUFNLElBQUk7QUFFdkUsWUFBTSxTQUFTLEtBQUssSUFBSSxTQUFTO0FBQ2pDLGFBQU8sVUFBVSxVQUFVLENBQUM7QUFDNUIsYUFBTyxnQkFBZ0IsS0FBSyxPQUFPLEdBQUcsT0FBTyxPQUFPLEdBQUcsTUFBTSxNQUFNLEVBQUU7QUFDckUsYUFBTyxVQUFVLEdBQUcsVUFBVSxDQUFDO0FBQy9CLGFBQU8sa0JBQWtCLEtBQUssT0FBTyxHQUFHLE9BQU8sT0FBTyxHQUFHLE1BQU0sTUFBTSxFQUFFO0FBRXZFLFlBQU0sV0FBVyxLQUFLLElBQ25CLEtBQUssSUFBSSxNQUFNLGtDQUFTO0FBQUEsUUFDdkIsWUFBWTtBQUFBLFFBQ1osVUFBVSxVQUFVLFNBQVM7QUFBQSxRQUM3QixXQUFXO0FBQUEsUUFDWCxPQUFPO0FBQUEsUUFDUCxRQUFRO0FBQUEsUUFDUixpQkFBaUI7QUFBQSxNQUNuQixDQUFDLEVBQ0EsVUFBVSxHQUFHO0FBR2hCLFlBQU0sU0FBUyxPQUFPLFNBQVMsVUFBVSxLQUFLO0FBQzlDLFlBQU0sWUFBWSxLQUFLLElBQ3BCO0FBQUEsUUFDQztBQUFBLFFBQ0E7QUFBQSxRQUNBLFdBQ0ksa1VBQ0E7QUFBQSxRQUNKO0FBQUEsVUFDRSxZQUFZO0FBQUEsVUFDWixVQUFVLFdBQVcsU0FBUztBQUFBLFVBQzlCLE9BQU87QUFBQSxVQUNQLE9BQU87QUFBQSxVQUNQLGFBQWE7QUFBQSxRQUNmO0FBQUEsTUFDRixFQUNDLFVBQVUsR0FBRztBQUVoQixXQUFLLGVBQWUsSUFBSSxDQUFDLFFBQVEsVUFBVSxTQUFTLENBQUM7QUFBQSxJQUN2RDtBQUFBLElBRVEsc0JBQTRCO0FBQ2xDLFdBQUssbUJBQW1CLEtBQUssSUFBSSxVQUFVLEdBQUcsQ0FBQztBQUMvQyxXQUFLLGlCQUFpQixXQUFXLEtBQUs7QUFDdEMsV0FBSyxPQUFPLElBQUksS0FBSyxnQkFBZ0I7QUFBQSxJQUN2QztBQUFBLElBRVEsc0JBQXNCLEdBQVcsR0FBaUI7QUFDeEQsV0FBSyxpQkFBaUIsVUFBVSxJQUFJO0FBQ3BDLFlBQU0sVUFBVSxJQUFJO0FBQ3BCLFlBQU0sV0FBVyxJQUFJO0FBRXJCLFlBQU0sTUFBTSxLQUFLLElBQUksU0FBUztBQUM5QixVQUFJLFVBQVUsU0FBVSxJQUFJO0FBQzVCLFVBQUksU0FBUyxHQUFHLEdBQUcsR0FBRyxDQUFDO0FBQ3ZCLFdBQUssaUJBQWlCLElBQUksR0FBRztBQUU3QixZQUFNLFFBQVEsS0FBSyxJQUFJLElBQUksSUFBSSxXQUFXLE1BQU0sR0FBRztBQUNuRCxZQUFNLFFBQVEsS0FBSyxJQUFJLElBQUksSUFBSSxVQUFVLE1BQU0sR0FBRztBQUNsRCxZQUFNLEtBQUssSUFBSTtBQUNmLFlBQU0sS0FBSyxJQUFJO0FBRWYsWUFBTSxPQUFPLEtBQUssSUFBSSxTQUFTO0FBQy9CLFdBQUssVUFBVSxVQUFVLElBQUk7QUFDN0IsV0FBSyxnQkFBZ0IsS0FBSyxRQUFRLEdBQUcsS0FBSyxRQUFRLEdBQUcsT0FBTyxPQUFPLEVBQUU7QUFDckUsV0FBSyxVQUFVLEdBQUcsVUFBVSxDQUFDO0FBQzdCLFdBQUssa0JBQWtCLEtBQUssUUFBUSxHQUFHLEtBQUssUUFBUSxHQUFHLE9BQU8sT0FBTyxFQUFFO0FBQ3ZFLFdBQUssVUFBVSxHQUFHLFVBQVUsR0FBRztBQUMvQixXQUFLLGtCQUFrQixLQUFLLFFBQVEsSUFBSSxHQUFHLEtBQUssUUFBUSxJQUFJLEdBQUcsUUFBUSxJQUFJLFFBQVEsSUFBSSxFQUFFO0FBQ3pGLFdBQUssaUJBQWlCLElBQUksSUFBSTtBQUU5QixXQUFLLG1CQUFtQixLQUFLLElBQzFCLEtBQUssSUFBSSxLQUFLLFFBQVEsS0FBSyxVQUFVLEtBQUssS0FBSyxzRUFBZTtBQUFBLFFBQzdELFlBQVk7QUFBQSxRQUNaLFVBQVUsV0FBVyxTQUFTO0FBQUEsUUFDOUIsV0FBVztBQUFBLFFBQ1gsT0FBTztBQUFBLE1BQ1QsQ0FBQyxFQUNBLFVBQVUsR0FBRztBQUVoQixXQUFLLHNCQUFzQixVQUFVLE1BQU07QUFDM0MsV0FBSyxtQkFBbUIsTUFBTSxVQUFVLElBQUk7QUFFNUMsWUFBTSxRQUFRLEtBQUssSUFBSSxTQUFTO0FBQ2hDLFlBQU0sVUFBVSxVQUFVLENBQUM7QUFDM0IsWUFBTSxXQUFXLElBQUksS0FBSyxrQkFBa0IsS0FBSyxzQkFBc0IsSUFBSTtBQUMzRSxZQUFNLFVBQVUsR0FBRyxVQUFVLENBQUM7QUFDOUIsWUFBTSxhQUFhLElBQUksS0FBSyxrQkFBa0IsS0FBSyxzQkFBc0IsSUFBSTtBQUU3RSxZQUFNLGNBQWMsS0FBSyxpQkFBaUIsV0FBVyxvQkFBb0I7QUFDekUsV0FBSyxrQkFBa0IsS0FBSyxJQUFJLE1BQU0sSUFBSSxLQUFLLGtCQUFrQixXQUFXO0FBQzVFLFdBQUssZ0JBQWdCLGVBQWUsS0FBSyxxQkFBcUIsS0FBSyxtQkFBbUI7QUFFdEYsV0FBSyxtQkFBbUIsS0FBSyxJQUFJLFNBQVM7QUFDMUMsV0FBSyxtQkFBbUIsS0FBSyxJQUFJLFNBQVM7QUFDMUMsV0FBSyxxQkFBcUI7QUFDMUIsV0FBSyx3QkFBd0I7QUFFN0IsV0FBSyxlQUFlLEtBQUssSUFBSSxNQUFNLElBQUksS0FBSyxrQkFBa0IsV0FBVztBQUN6RSxXQUFLLGFBQWEsVUFBVSxNQUFNLElBQUk7QUFDdEMsV0FBSyxhQUFhLFNBQVMsVUFBVSxPQUFPLElBQUk7QUFFaEQsV0FBSyxxQkFBcUIsS0FBSyxJQUFJLE1BQU0sSUFBSSxLQUFLLGtCQUFrQixnQkFBZ0I7QUFDcEYsV0FBSyxtQkFBbUIsU0FBUyxVQUFVLElBQU0sSUFBSTtBQUNyRCxXQUFLLG1CQUFtQixTQUFTLENBQUM7QUFDbEMsV0FBSyxtQkFBbUIsV0FBVyxLQUFLO0FBRXhDLFdBQUssa0JBQWtCLEtBQUssSUFDekIsS0FBSyxJQUFJLEtBQUssUUFBUSxLQUFLLFVBQVUsS0FBSyxLQUFLLElBQUk7QUFBQSxRQUNsRCxZQUFZO0FBQUEsUUFDWixVQUFVLFdBQVcsU0FBUztBQUFBLFFBQzlCLFdBQVc7QUFBQSxRQUNYLE9BQU87QUFBQSxRQUNQLE9BQU87QUFBQSxNQUNULENBQUMsRUFDQSxVQUFVLEdBQUc7QUFFaEIsV0FBSyxzQkFBc0IsS0FBSyxJQUM3QixLQUFLLElBQUksS0FBSyxRQUFRLEtBQUssVUFBVSxLQUFLLEtBQUssd0ZBQWtCO0FBQUEsUUFDaEUsWUFBWTtBQUFBLFFBQ1osVUFBVTtBQUFBLFFBQ1YsT0FBTztBQUFBLE1BQ1QsQ0FBQyxFQUNBLFVBQVUsR0FBRztBQUNoQixXQUFLLG9CQUFvQixXQUFXLEtBQUs7QUFFekMsV0FBSyxpQkFBaUIsSUFBSTtBQUFBLFFBQ3hCLEtBQUs7QUFBQSxRQUNMO0FBQUEsUUFDQSxLQUFLO0FBQUEsUUFDTCxLQUFLO0FBQUEsUUFDTCxLQUFLO0FBQUEsUUFDTCxLQUFLO0FBQUEsUUFDTCxLQUFLO0FBQUEsUUFDTCxLQUFLO0FBQUEsUUFDTCxLQUFLO0FBQUEsTUFDUCxDQUFDO0FBQUEsSUFDSDtBQUFBLElBRVEscUJBQTJCO0FBQ2pDLFdBQUssa0JBQWtCLEtBQUssSUFBSSxVQUFVLEdBQUcsQ0FBQztBQUM5QyxXQUFLLGdCQUFnQixXQUFXLEtBQUs7QUFDckMsV0FBSyxPQUFPLElBQUksS0FBSyxlQUFlO0FBQUEsSUFDdEM7QUFBQSxJQUVRLHFCQUFxQixHQUFXLEdBQWlCO0FBQ3ZELFdBQUssZ0JBQWdCLFVBQVUsSUFBSTtBQUNuQyxXQUFLLHNCQUFzQjtBQUMzQixXQUFLLG9CQUFvQjtBQUV6QixZQUFNLFVBQVUsSUFBSTtBQUNwQixZQUFNLFdBQVcsSUFBSTtBQUdyQixZQUFNLE1BQU0sS0FBSyxJQUFJLFNBQVM7QUFDOUIsVUFBSSxVQUFVLFNBQVUsSUFBSTtBQUM1QixVQUFJLFNBQVMsR0FBRyxHQUFHLEdBQUcsQ0FBQztBQUN2QixXQUFLLGdCQUFnQixJQUFJLEdBQUc7QUFFNUIsWUFBTSxRQUFRLEtBQUssSUFBSSxJQUFJLElBQUksV0FBVyxNQUFNLEdBQUc7QUFDbkQsWUFBTSxRQUFRLEtBQUssSUFBSSxJQUFJLElBQUksVUFBVSxNQUFNLFdBQVcsTUFBTSxHQUFHO0FBQ25FLFlBQU0sS0FBSyxJQUFJO0FBQ2YsWUFBTSxLQUFLLElBQUk7QUFFZixZQUFNLE9BQU8sS0FBSyxJQUFJLFNBQVM7QUFDL0IsV0FBSyxVQUFVLFVBQVUsSUFBSTtBQUM3QixXQUFLLGdCQUFnQixLQUFLLFFBQVEsR0FBRyxLQUFLLFFBQVEsR0FBRyxPQUFPLE9BQU8sRUFBRTtBQUNyRSxXQUFLLFVBQVUsR0FBRyxVQUFVLENBQUM7QUFDN0IsV0FBSyxrQkFBa0IsS0FBSyxRQUFRLEdBQUcsS0FBSyxRQUFRLEdBQUcsT0FBTyxPQUFPLEVBQUU7QUFDdkUsV0FBSyxVQUFVLEdBQUcsVUFBVSxJQUFJO0FBQ2hDLFdBQUssa0JBQWtCLEtBQUssUUFBUSxJQUFJLEdBQUcsS0FBSyxRQUFRLElBQUksR0FBRyxRQUFRLElBQUksUUFBUSxJQUFJLEVBQUU7QUFDekYsV0FBSyxnQkFBZ0IsSUFBSSxJQUFJO0FBRTdCLFlBQU0sWUFBWSxLQUFLLGNBQWMsS0FBSztBQUMxQyxZQUFNLFVBQVUsa0JBQWtCLEtBQUssV0FBVztBQUNsRCxZQUFNLGdCQUFnQixnQ0FBZ0MsTUFBTSxLQUFLLFdBQVc7QUFFNUUsWUFBTSxZQUFZLFlBQVkscUZBQXFCO0FBRW5ELFlBQU0sUUFBUSxLQUFLLElBQ2hCLEtBQUssSUFBSSxLQUFLLFFBQVEsS0FBSyxVQUFVLEtBQUssS0FBSyxXQUFXO0FBQUEsUUFDekQsWUFBWTtBQUFBLFFBQ1osVUFBVSxXQUFXLFNBQVMsVUFBVSxTQUFTO0FBQUEsUUFDakQsV0FBVztBQUFBLFFBQ1gsT0FBTyxZQUFZLFlBQVk7QUFBQSxNQUNqQyxDQUFDLEVBQ0EsVUFBVSxHQUFHO0FBRWhCLFlBQU0sWUFBWSxtQkFBbUIsS0FBSyxVQUFVLEVBQUU7QUFDdEQsWUFBTSxZQUFZLEtBQUssSUFDcEI7QUFBQSxRQUNDO0FBQUEsUUFDQSxLQUFLLFFBQVEsS0FBSyxVQUFVLEtBQUs7QUFBQSxRQUNqQyxpQ0FBUSxTQUFTLGtDQUFTLEtBQUssV0FBVyxXQUFNLEtBQUssUUFBUTtBQUFBLFFBQzdEO0FBQUEsVUFDRSxZQUFZO0FBQUEsVUFDWixVQUFVLFdBQVcsU0FBUztBQUFBLFVBQzlCLFdBQVc7QUFBQSxVQUNYLE9BQU87QUFBQSxRQUNUO0FBQUEsTUFDRixFQUNDLFVBQVUsR0FBRztBQUVoQixXQUFLLGdCQUFnQixJQUFJLENBQUMsT0FBTyxTQUFTLENBQUM7QUFHM0MsWUFBTSxRQUFRLFVBQVUsTUFBTSxXQUFXLE1BQU07QUFDL0MsWUFBTSxVQUFVLFdBQVcsUUFBUSxPQUFPLFFBQVE7QUFDbEQsWUFBTSxLQUFLLFdBQ1AsTUFBTSxVQUFVLEtBQUssTUFDckIsTUFBTSxVQUFVLElBQUk7QUFFeEIsV0FBSyxpQkFBaUI7QUFDdEIsV0FBSyxpQkFBaUIsV0FDbEIsS0FBSyxRQUFRLEtBQUssVUFBVSxNQUFNLE9BQ2xDLE1BQU0sVUFBVSxJQUFJO0FBQ3hCLFdBQUsseUJBQXlCLFVBQVUsT0FBTyxXQUFXLE9BQU87QUFHakUsVUFBSSxRQUFRLFNBQVM7QUFDbkIsY0FBTSxPQUFPLEtBQUssSUFBSSxNQUFNLEtBQUssZ0JBQWdCLEtBQUssZ0JBQWdCLGVBQWU7QUFDckYsYUFBSyxTQUFTLEtBQUsseUJBQXlCLElBQUk7QUFDaEQsYUFBSyxTQUFTLElBQUk7QUFDbEIsYUFBSyxnQkFBZ0IsSUFBSSxJQUFJO0FBQzdCLGFBQUssb0JBQW9CO0FBQUEsTUFDM0I7QUFHQSxZQUFNLFVBT0E7QUFBQSxRQUNKO0FBQUEsVUFDRSxNQUFNO0FBQUEsVUFDTixHQUFHLEtBQUs7QUFBQSxVQUNSLEtBQUs7QUFBQSxVQUNMLE1BQU07QUFBQSxVQUNOLFdBQVcsS0FBSztBQUFBLFVBQ2hCLFVBQVU7QUFBQSxRQUNaO0FBQUEsUUFDQTtBQUFBLFVBQ0UsTUFBTTtBQUFBLFVBQ04sR0FBRyxLQUFLO0FBQUEsVUFDUixLQUFLO0FBQUEsVUFDTCxNQUFNO0FBQUEsVUFDTixXQUFXLEtBQUs7QUFBQSxVQUNoQixVQUFVLENBQUM7QUFBQSxRQUNiO0FBQUEsTUFDRjtBQUVBLGlCQUFXLEtBQUssU0FBUztBQUN2QixjQUFNLFFBQVEsS0FBSyxJQUFJLFNBQVM7QUFDaEMsY0FBTSxVQUFVLEVBQUUsV0FBVyxXQUFXLFVBQVUsQ0FBQztBQUNuRCxjQUFNLFdBQVcsRUFBRSxHQUFHLElBQUksUUFBUSxJQUFJO0FBQ3RDLGNBQU0sVUFBVSxHQUFHLEVBQUUsV0FBVyxXQUFXLFNBQVUsQ0FBQztBQUN0RCxjQUFNLGFBQWEsRUFBRSxHQUFHLElBQUksUUFBUSxJQUFJO0FBRXhDLGNBQU0sTUFBTSxLQUFLLElBQUksTUFBTSxFQUFFLEdBQUcsSUFBSSxFQUFFLEdBQUc7QUFDekMsWUFBSSxlQUFlLE9BQU8sS0FBSztBQUUvQixjQUFNLFNBQVMsS0FBSyxJQUFJLFNBQVM7QUFDakMsY0FBTSxjQUFjLEtBQUssUUFBUTtBQUNqQyxjQUFNLFVBQVUsUUFBUTtBQUN4Qix5QkFBaUIsUUFBUSxFQUFFLFdBQVcsRUFBRSxHQUFHLGFBQWEsT0FBTztBQUUvRCxjQUFNLFlBQVksRUFBRSxXQUNoQixrREFBYSxFQUFFLFVBQVUsTUFBTSxXQUMvQixFQUFFLFVBQVUsVUFBVSxJQUNwQix1REFBYSxFQUFFLFVBQVUsTUFBTSxXQUMvQix3REFBYyxFQUFFLFVBQVUsTUFBTTtBQUV0QyxjQUFNLE1BQU0sS0FBSyxJQUNkLEtBQUssRUFBRSxHQUFHLEtBQUssUUFBUSxNQUFNLEdBQUcsRUFBRSxJQUFJO0FBQUEsRUFBSyxTQUFTLElBQUk7QUFBQSxVQUN2RCxZQUFZO0FBQUEsVUFDWixVQUFVLFdBQVcsU0FBUztBQUFBLFVBQzlCLFdBQVc7QUFBQSxVQUNYLE9BQU8sRUFBRSxXQUFXLFlBQVk7QUFBQSxVQUNoQyxPQUFPO0FBQUEsVUFDUCxhQUFhO0FBQUEsUUFDZixDQUFDLEVBQ0EsVUFBVSxLQUFLLENBQUM7QUFFbkIsYUFBSyxnQkFBZ0IsSUFBSSxDQUFDLE9BQU8sS0FBSyxRQUFRLEdBQUcsQ0FBQztBQUFBLE1BQ3BEO0FBR0EsWUFBTSxnQkFBZ0IsS0FBSyxJQUFJLE1BQU0sS0FBSyxnQkFBZ0IsS0FBSyxnQkFBZ0IsYUFBYTtBQUM1RixZQUFNLGtCQUFrQixLQUFLLHFCQUFxQjtBQUNsRCxvQkFBYztBQUFBLFFBQ1osa0JBQWtCLEtBQUsseUJBQXlCLEtBQUsseUJBQXlCO0FBQUEsTUFDaEY7QUFDQSxvQkFBYyxTQUFTLGtCQUFrQixJQUFJLENBQUM7QUFDOUMsV0FBSyxzQkFBc0I7QUFDM0IsV0FBSyxnQkFBZ0IsSUFBSSxhQUFhO0FBRXRDLFlBQU0sY0FBYyxLQUFLLGlCQUFpQixNQUFNLEtBQUsseUJBQXlCLE9BQU8sVUFBVSxJQUFJO0FBQ25HLFlBQU0sYUFBYSxLQUFLLElBQ3JCLEtBQUssSUFBSSxhQUFhLFFBQVEsVUFBVTtBQUFBLFFBQ3ZDLFlBQVk7QUFBQSxRQUNaLFVBQVUsV0FBVyxTQUFTLFVBQVUsU0FBUztBQUFBLFFBQ2pELFdBQVc7QUFBQSxRQUNYLE9BQU8sUUFBUSxTQUFTLElBQUksWUFBWTtBQUFBLFFBQ3hDLE9BQU87QUFBQSxNQUNULENBQUMsRUFDQSxVQUFVLEdBQUc7QUFDaEIsV0FBSyxnQkFBZ0IsSUFBSSxVQUFVO0FBR25DLFlBQU0sT0FBTyxLQUFLLFFBQVEsS0FBSyxVQUFVLEtBQUs7QUFDOUMsWUFBTSxVQUFVLFdBQVcsTUFBTTtBQUNqQyxZQUFNLFNBQVMsV0FBVyxNQUFNO0FBQ2hDLFlBQU0sTUFBTTtBQUNaLFlBQU0sYUFBYSxVQUFVLFNBQVM7QUFDdEMsWUFBTSxVQUFVLEtBQUssYUFBYSxJQUFJLFVBQVU7QUFDaEQsWUFBTSxZQUFZLEtBQUssYUFBYSxJQUFJLFNBQVM7QUFDakQsWUFBTSxPQUFPLFVBQVUsS0FBSztBQUU1QixXQUFLLG9CQUFvQixNQUFNLFVBQVUsVUFBVSxHQUFHLE9BQU8sT0FBTyxHQUFHLFNBQVMsSUFBSTtBQUNwRixXQUFLLG1CQUFtQixNQUFNLFlBQVksU0FBUyxHQUFHLE9BQU8sT0FBTyxHQUFHLFFBQVEsSUFBSTtBQUVuRixZQUFNLFNBQVMsS0FBSyxJQUFJLFNBQVM7QUFDakMsYUFBTyxVQUFVLFVBQVUsQ0FBQztBQUM1QixhQUFPLGdCQUFnQixVQUFVLFVBQVUsR0FBRyxPQUFPLE9BQU8sR0FBRyxTQUFTLE1BQU0sRUFBRTtBQUNoRixhQUFPLFVBQVUsR0FBRyxVQUFVLENBQUM7QUFDL0IsYUFBTyxrQkFBa0IsVUFBVSxVQUFVLEdBQUcsT0FBTyxPQUFPLEdBQUcsU0FBUyxNQUFNLEVBQUU7QUFFbEYsYUFBTyxVQUFVLFNBQVUsQ0FBQztBQUM1QixhQUFPLGdCQUFnQixZQUFZLFNBQVMsR0FBRyxPQUFPLE9BQU8sR0FBRyxRQUFRLE1BQU0sRUFBRTtBQUNoRixhQUFPLFVBQVUsS0FBSyxVQUFVLENBQUM7QUFDakMsYUFBTyxrQkFBa0IsWUFBWSxTQUFTLEdBQUcsT0FBTyxPQUFPLEdBQUcsUUFBUSxNQUFNLEVBQUU7QUFFbEYsWUFBTSxjQUFjLEtBQUssSUFDdEIsS0FBSyxTQUFTLE1BQU0sd0NBQVU7QUFBQSxRQUM3QixZQUFZO0FBQUEsUUFDWixVQUFVLFdBQVcsU0FBUztBQUFBLFFBQzlCLFdBQVc7QUFBQSxRQUNYLE9BQU87QUFBQSxRQUNQLFFBQVE7QUFBQSxRQUNSLGlCQUFpQjtBQUFBLE1BQ25CLENBQUMsRUFDQSxVQUFVLEdBQUc7QUFFaEIsWUFBTSxnQkFBZ0IsS0FBSyxJQUN4QixLQUFLLFdBQVcsTUFBTSxrQ0FBUztBQUFBLFFBQzlCLFlBQVk7QUFBQSxRQUNaLFVBQVUsV0FBVyxTQUFTO0FBQUEsUUFDOUIsV0FBVztBQUFBLFFBQ1gsT0FBTztBQUFBLE1BQ1QsQ0FBQyxFQUNBLFVBQVUsR0FBRztBQUVoQixXQUFLLGdCQUFnQixJQUFJLENBQUMsUUFBUSxhQUFhLGFBQWEsQ0FBQztBQUFBLElBQy9EO0FBQUEsSUFFUSxvQkFBb0IsSUFBWSxJQUFxQjtBQUMzRCxVQUFJLEtBQUssWUFBWSxTQUFTLElBQUksRUFBRSxFQUFHLFFBQU87QUFDOUMsVUFBSSxLQUFLLFdBQVcsYUFBYSxLQUFLLG9CQUFvQixTQUFTO0FBQ2pFLFlBQUksS0FBSyxlQUFlLFNBQVMsSUFBSSxFQUFFLEtBQUssS0FBSyxlQUFlLFNBQVMsSUFBSSxFQUFFLEdBQUc7QUFDaEYsaUJBQU87QUFBQSxRQUNUO0FBQUEsTUFDRjtBQUNBLFVBQUksS0FBSyxXQUFXLFVBQVcsUUFBTztBQUN0QyxhQUFPO0FBQUEsSUFDVDtBQUFBLElBRVEsVUFBVSxHQUFXLEdBQWlCO0FBQzVDLFdBQUssUUFBUSxLQUFLLFlBQVksR0FBRyxHQUFHLEdBQUcsQ0FBQztBQUd4QyxZQUFNLGFBQWEsSUFBSTtBQUN2QixZQUFNLFFBQVEsYUFBYSxJQUFJLE1BQU0sSUFBSTtBQUN6QyxZQUFNLFFBQVEsYUFBYSxJQUFJLE1BQU0sSUFBSTtBQUN6QyxXQUFLLFlBQVksS0FBSyxJQUFJLE9BQU8sS0FBSztBQUV0QyxZQUFNLFdBQVcsSUFBSSxLQUFLO0FBQzFCLFlBQU0sV0FBVyxJQUFJLEtBQUs7QUFDMUIsVUFBSSxZQUFZLFNBQVM7QUFDdkIsYUFBSyxVQUFVO0FBQ2YsYUFBSyxVQUFVO0FBQUEsTUFDakIsT0FBTztBQUNMLGFBQUssVUFBVSxXQUFXO0FBQzFCLGFBQUssVUFBVSxVQUFVLFdBQVc7QUFBQSxNQUN0QztBQUNBLFdBQUssT0FBTyxlQUFBQSxRQUFPLEtBQUssTUFBTSxLQUFLLE1BQU0sS0FBSyxTQUFTLEtBQUssT0FBTztBQUVuRSxZQUFNLFVBQVUsYUFBYSxNQUFNO0FBQ25DLFdBQUssZUFBZSxJQUFJLElBQUksVUFBVSxLQUFLO0FBQzNDLFdBQUssVUFBVSxTQUFTLEtBQUssU0FBUztBQUd0QyxZQUFNLFdBQVcsS0FBSyxLQUFLLFdBQVcsT0FBTyxPQUFPLFdBQVcsT0FBTyxJQUFJO0FBQzFFLFdBQUssWUFBWSxTQUFTLFFBQVE7QUFDbEMsV0FBSyxZQUFZLFlBQVksVUFBVSxhQUFhLE1BQU0sR0FBRztBQUU3RCxXQUFLLHFCQUFxQixHQUFHLENBQUM7QUFHOUIsWUFBTSxXQUFXO0FBQ2pCLFlBQU0sUUFBUSxJQUFJLEtBQUssV0FBVztBQUNsQyxZQUFNLFFBQVEsS0FBSyxXQUFXO0FBQzlCLFdBQUssaUJBQWlCLFlBQVksT0FBTyxLQUFLO0FBQzlDLFdBQUssWUFBWSxNQUFNLFFBQVEsV0FBVyxHQUFHLFFBQVEsV0FBVyxHQUFHLFVBQVUsUUFBUTtBQUNyRixXQUFLLFVBQVUsTUFBTTtBQUNyQixXQUFLLFVBQVUsVUFBVSxTQUFVLElBQUk7QUFDdkMsV0FBSyxVQUFVLGdCQUFnQixDQUFDLFdBQVcsR0FBRyxDQUFDLFdBQVcsR0FBRyxVQUFVLFVBQVUsRUFBRTtBQUNuRixXQUFLLFVBQVUsVUFBVSxHQUFHLFVBQVUsSUFBSTtBQUMxQyxXQUFLLFVBQVUsa0JBQWtCLENBQUMsV0FBVyxHQUFHLENBQUMsV0FBVyxHQUFHLFVBQVUsVUFBVSxFQUFFO0FBR3JGLFlBQU0sV0FBVyxJQUFJO0FBQ3JCLFlBQU0sT0FBTyxLQUFLLElBQUksSUFBSSxLQUFLLFdBQVcsTUFBTSxHQUFHO0FBQ25ELFlBQU0sT0FBTyxXQUFXLEtBQUs7QUFDN0IsWUFBTSxPQUFPLElBQUk7QUFDakIsWUFBTSxPQUFPLEtBQUssT0FBTztBQUV6QixXQUFLLE1BQU0sTUFBTTtBQUNqQixXQUFLLE1BQU0sVUFBVSxTQUFVLElBQUk7QUFDbkMsV0FBSyxNQUFNLGdCQUFnQixPQUFPLE9BQU8sR0FBRyxPQUFPLE9BQU8sR0FBRyxNQUFNLE1BQU0sRUFBRTtBQUMzRSxXQUFLLE1BQU0sVUFBVSxLQUFLLFVBQVUsSUFBSTtBQUN4QyxXQUFLLE1BQU0sa0JBQWtCLE9BQU8sT0FBTyxHQUFHLE9BQU8sT0FBTyxHQUFHLE1BQU0sTUFBTSxFQUFFO0FBRTdFLFlBQU0sV0FBVyxXQUFXLEtBQUs7QUFDakMsWUFBTSxnQkFBZ0IsT0FBTyxPQUFPLElBQUksV0FBVztBQUNuRCxZQUFNLGlCQUFpQixPQUFPLE9BQU8sSUFBSSxXQUFXO0FBRXBELFdBQUssa0JBQWtCLFlBQVksZUFBZSxJQUFJO0FBQ3RELFdBQUssa0JBQWtCLGVBQWUsVUFBVSxRQUFRO0FBRXhELFdBQUssZUFBZSxZQUFZLGdCQUFnQixJQUFJO0FBQ3BELFdBQUssZUFBZSxlQUFlLFVBQVUsUUFBUTtBQUVyRCxXQUFLLGNBQWMsV0FBVyxDQUFDLFFBQVE7QUFDdkMsV0FBSyxXQUFXLFdBQVcsQ0FBQyxRQUFRO0FBQ3BDLFdBQUssY0FBYyxZQUFZLGdCQUFnQixXQUFXLE1BQU0sT0FBTyxFQUFFO0FBQ3pFLFdBQUssV0FBVyxZQUFZLGlCQUFpQixXQUFXLE1BQU0sT0FBTyxFQUFFO0FBRXZFLFdBQUssbUJBQW1CLFlBQVksV0FBVyxTQUFTLE1BQU07QUFDOUQsV0FBSyxnQkFBZ0IsWUFBWSxXQUFXLFNBQVMsTUFBTTtBQUMzRCxXQUFLLG1CQUFtQjtBQUFBLFFBQ3RCLFdBQVcsZ0JBQWdCLFdBQVcsT0FBTyxnQkFBZ0IsV0FBVztBQUFBLFFBQ3hFLFdBQVcsT0FBTyxPQUFPO0FBQUEsTUFDM0I7QUFDQSxXQUFLLGdCQUFnQjtBQUFBLFFBQ25CLFdBQVcsaUJBQWlCLFdBQVcsT0FBTyxpQkFBaUIsV0FBVztBQUFBLFFBQzFFLFdBQVcsT0FBTyxPQUFPO0FBQUEsTUFDM0I7QUFFQSxXQUFLLGFBQWEsWUFBWSxXQUFXLFNBQVMsTUFBTTtBQUN4RCxXQUFLLGFBQWEsWUFBWSxNQUFNLE9BQU8sRUFBRTtBQUM3QyxXQUFLLGFBQWEsWUFBWSxXQUFXLFNBQVMsTUFBTTtBQUN4RCxXQUFLLGFBQWEsWUFBWSxNQUFNLE9BQU8sRUFBRTtBQUU3QyxXQUFLLGNBQWM7QUFDbkIsV0FBSyxjQUFjLEdBQUcsQ0FBQztBQUd2QixZQUFNLGVBQ0osS0FBSyxXQUFXLGNBQ2YsS0FBSyxVQUFVLFFBQVEsTUFBTSxXQUFXLE9BQU8sYUFBYSxtQkFBbUIsRUFBRTtBQUNwRixXQUFLLG9CQUFvQixXQUFXLFlBQVk7QUFDaEQsV0FBSyxvQkFBb0IsV0FBVyxZQUFZO0FBRWhELFlBQU0sU0FBUztBQUNmLFlBQU0sU0FBUyxJQUFJLEtBQUs7QUFDeEIsWUFBTSxTQUFTLElBQUksS0FBSztBQUN4QixXQUFLLG9CQUFvQixZQUFZLFFBQVEsTUFBTTtBQUNuRCxXQUFLLGVBQWUsTUFBTSxTQUFTLFFBQVEsU0FBUyxRQUFRLFNBQVMsR0FBRyxTQUFTLENBQUM7QUFDbEYsV0FBSyxhQUFhLE1BQU07QUFDeEIsV0FBSyxhQUFhLFVBQVUsVUFBVSxJQUFJO0FBQzFDLFdBQUssYUFBYSxXQUFXLEdBQUcsR0FBRyxNQUFNO0FBQ3pDLFdBQUssYUFBYSxVQUFVLEtBQUssVUFBVSxDQUFDO0FBQzVDLFdBQUssYUFBYSxhQUFhLEdBQUcsR0FBRyxNQUFNO0FBRTNDLFlBQU0sU0FBUztBQUNmLFlBQU0sU0FBUyxTQUFTLFNBQVMsU0FBUztBQUMxQyxZQUFNLFNBQVMsU0FBUztBQUN4QixXQUFLLG9CQUFvQixZQUFZLFFBQVEsTUFBTTtBQUNuRCxXQUFLLGVBQWUsTUFBTSxTQUFTLFFBQVEsU0FBUyxRQUFRLFNBQVMsR0FBRyxTQUFTLENBQUM7QUFDbEYsV0FBSyxhQUFhLE1BQU07QUFDeEIsV0FBSyxhQUFhLFVBQVUsU0FBVSxHQUFHO0FBQ3pDLFdBQUssYUFBYSxXQUFXLEdBQUcsR0FBRyxNQUFNO0FBQ3pDLFdBQUssYUFBYSxVQUFVLEdBQUcsVUFBVSxDQUFDO0FBQzFDLFdBQUssYUFBYSxhQUFhLEdBQUcsR0FBRyxNQUFNO0FBRTNDLFdBQUssZ0JBQWdCLFlBQVksSUFBSSxHQUFHLElBQUksSUFBSTtBQUVoRCxVQUFJLEtBQUssV0FBVyxTQUFTO0FBQzNCLGFBQUssb0JBQW9CLEdBQUcsQ0FBQztBQUFBLE1BQy9CO0FBQ0EsVUFBSSxLQUFLLFdBQVcsV0FBVztBQUM3QixhQUFLLHNCQUFzQixHQUFHLENBQUM7QUFDL0IsYUFBSyxzQkFBc0I7QUFBQSxNQUM3QjtBQUNBLFVBQUksS0FBSyxXQUFXLFlBQVk7QUFDOUIsYUFBSyxxQkFBcUIsR0FBRyxDQUFDO0FBQUEsTUFDaEM7QUFBQSxJQUNGO0FBQUEsSUFFUSxxQkFBcUIsUUFBZ0IsUUFBc0I7QUFDakUsWUFBTSxJQUFJLEtBQUssTUFBTTtBQUNyQixXQUFLLGVBQWUsSUFBSSxJQUFJLEtBQUssT0FBTyxLQUFLO0FBQzdDLFdBQUssVUFBVSxZQUFZLEtBQUssZUFBZSxRQUFRLEtBQUssZUFBZSxNQUFNO0FBR2pGLFlBQU0sV0FBVyxLQUFLLE9BQU87QUFDN0IsV0FBSyxTQUFTLEtBQUssSUFBSSxnQkFBZ0I7QUFDdkMsV0FBSyxTQUFTLEtBQUssSUFBSSxnQkFBZ0I7QUFDdkMsV0FBSyxRQUFRLEtBQUssSUFBSSxlQUFlO0FBQUEsSUFDdkM7QUFBQSxJQUVRLGdCQUFnQixJQUFrQjtBQUN4QyxVQUFJLFdBQVc7QUFDZixVQUFJLFdBQVc7QUFFZixVQUFJLEtBQUssV0FBVyxTQUFTO0FBRTNCLG1CQUFXLFdBQVcsS0FBSyxJQUFJLEtBQUssY0FBYyxJQUFJLElBQUk7QUFDMUQsbUJBQVc7QUFBQSxNQUNiLFdBQVcsS0FBSyxXQUFXLGlCQUFpQixLQUFLLFdBQVcsWUFBWTtBQUV0RSxtQkFBVztBQUNYLG1CQUFXO0FBQUEsTUFDYixXQUFXLEtBQUssV0FBVyxXQUFXO0FBQ3BDLFlBQUksS0FBSyxZQUFZO0FBQ25CLGNBQUksS0FBSyxtQkFBbUIsVUFBVTtBQUVwQyx1QkFBVyxlQUFBQSxRQUFPLEtBQUssT0FBTyxLQUFLLFVBQVUsS0FBSyxLQUFLLE9BQU8sSUFBSTtBQUNsRSx1QkFBVyxLQUFLLGNBQWMsT0FBTztBQUFBLFVBQ3ZDLE9BQU87QUFFTCx1QkFBVyxlQUFBQSxRQUFPLEtBQUssT0FBTyxLQUFLLFVBQVUsS0FBSyxLQUFLLE9BQU8sSUFBSTtBQUNsRSx1QkFBVztBQUFBLFVBQ2I7QUFBQSxRQUNGLE9BQU87QUFDTCxxQkFDRSxLQUFLLGVBQWUsV0FBVyxLQUFLLFVBQVUsTUFBTSxLQUFLLE9BQU87QUFDbEUscUJBQVc7QUFBQSxRQUNiO0FBQUEsTUFDRjtBQUVBLGlCQUFXLGVBQUFBLFFBQU8sS0FBSyxNQUFNLFVBQVUsS0FBSyxTQUFTLEtBQUssT0FBTztBQUNqRSxZQUFNLFFBQVEsSUFBSSxLQUFLLElBQUksQ0FBQyxLQUFLLFFBQVE7QUFDekMsV0FBSyxPQUFPLGVBQUFBLFFBQU8sS0FBSyxPQUFPLEtBQUssTUFBTSxVQUFVLEtBQUs7QUFBQSxJQUMzRDtBQUFBLElBRVEsNEJBQWtDO0FBQ3hDLFVBQUksS0FBSyxXQUFXLFdBQVc7QUFDN0IsYUFBSyxzQkFBc0IsV0FBVyxLQUFLO0FBQzNDLGFBQUssdUJBQXVCLFdBQVcsS0FBSztBQUM1QztBQUFBLE1BQ0Y7QUFFQSxZQUFNLElBQUksS0FBSyxNQUFNO0FBQ3JCLFlBQU0sSUFBSSxLQUFLLE1BQU07QUFHckIsWUFBTSxhQUFhLEtBQUssZUFBZSxLQUFLLE9BQU8sS0FBSztBQUN4RCxZQUFNLFlBQVksS0FBSyxvQkFBb0IsVUFDdkMsS0FBSyxJQUFJLElBQUksSUFBSSxLQUFLLGVBQWUsSUFBSSxFQUFFLElBQzNDLElBQUk7QUFDUixZQUFNLGFBQWEsZUFBQUEsUUFBTyxLQUFLO0FBQUEsUUFDN0IsS0FBSyxnQkFBZ0IsV0FBVyxPQUFPLEtBQUs7QUFBQSxRQUM1QztBQUFBLFFBQ0EsS0FBSyxJQUFJLEtBQUssU0FBUztBQUFBLE1BQ3pCO0FBQ0EsWUFBTSxTQUFTO0FBQ2YsVUFBSSxhQUFhLElBQUksSUFBSTtBQUN2QixjQUFNLFFBQVEsS0FBSyxJQUFJLEtBQUssY0FBYyxFQUFFLElBQUk7QUFDaEQsYUFBSyxzQkFBc0IsV0FBVyxJQUFJO0FBQzFDLGFBQUssc0JBQXNCLFlBQVksSUFBSSxRQUFRLFVBQVU7QUFDN0QsYUFBSyxrQkFBa0IsUUFBUSxRQUFHO0FBQ2xDLGFBQUssa0JBQWtCLFlBQVksS0FBSyxPQUFPLENBQUM7QUFBQSxNQUNsRCxXQUFXLGFBQWEsSUFBSTtBQUMxQixjQUFNLFFBQVEsS0FBSyxJQUFJLEtBQUssY0FBYyxFQUFFLElBQUk7QUFDaEQsYUFBSyxzQkFBc0IsV0FBVyxJQUFJO0FBQzFDLGFBQUssc0JBQXNCLFlBQVksUUFBUSxVQUFVO0FBQ3pELGFBQUssa0JBQWtCLFFBQVEsUUFBRztBQUNsQyxhQUFLLGtCQUFrQixZQUFZLE1BQU0sT0FBTyxDQUFDO0FBQUEsTUFDbkQsT0FBTztBQUNMLGFBQUssc0JBQXNCLFdBQVcsS0FBSztBQUFBLE1BQzdDO0FBR0EsVUFBSSxLQUFLLFlBQVk7QUFDbkIsY0FBTSxjQUFjLEtBQUssZUFBZSxLQUFLLFFBQVEsS0FBSztBQUMxRCxjQUFNLGNBQWMsS0FBSyxlQUFlLEtBQUssUUFBUSxLQUFLO0FBQzFELFlBQUksY0FBYyxJQUFJO0FBQ3BCLGVBQUssdUJBQXVCLFdBQVcsSUFBSTtBQUMzQyxlQUFLLHVCQUF1QjtBQUFBLFlBQzFCLGVBQUFBLFFBQU8sS0FBSyxNQUFNLGFBQWEsSUFBSSxJQUFJLEVBQUU7QUFBQSxZQUN6QztBQUFBLFVBQ0Y7QUFBQSxRQUNGLE9BQU87QUFDTCxlQUFLLHVCQUF1QixXQUFXLEtBQUs7QUFBQSxRQUM5QztBQUFBLE1BQ0YsT0FBTztBQUNMLGFBQUssdUJBQXVCLFdBQVcsS0FBSztBQUFBLE1BQzlDO0FBQUEsSUFDRjtBQUFBLElBRVEsY0FBYyxHQUFXLEdBQWlCO0FBQ2hELFlBQU0sT0FBTyxLQUFLLFdBQVcsS0FBSyxTQUFTLFFBQVEsSUFBSTtBQUN2RCxVQUFJLE1BQU07QUFDVixVQUFJLFNBQVMsWUFBWTtBQUN2QixjQUFNO0FBQUEsTUFDUixXQUFXLFNBQVMsU0FBUztBQUMzQixjQUFNO0FBQUEsTUFDUixXQUFXLFNBQVMsV0FBVztBQUM3QixjQUFNO0FBQUEsTUFDUjtBQUNBLFdBQUssWUFBWSxRQUFRLEdBQUc7QUFDNUIsV0FBSyxZQUFZLFlBQVksSUFBSSxNQUFNLFNBQVMsTUFBTTtBQUV0RCxZQUFNLE9BQU87QUFDYixZQUFNLEtBQUssS0FBSyxJQUFJLElBQUksSUFBSSxLQUFLLFlBQVksUUFBUSxPQUFPLENBQUM7QUFDN0QsWUFBTSxLQUFLO0FBQ1gsWUFBTSxLQUFLLElBQUk7QUFDZixZQUFNLEtBQUssSUFBSSxLQUFLLEtBQUs7QUFDekIsV0FBSyxZQUFZLFlBQVksSUFBSSxFQUFFO0FBQ25DLFdBQUssVUFBVSxNQUFNO0FBQ3JCLFdBQUssVUFBVSxVQUFVLFNBQVUsSUFBSTtBQUN2QyxXQUFLLFVBQVUsZ0JBQWdCLEtBQUssS0FBSyxHQUFHLEtBQUssS0FBSyxHQUFHLElBQUksSUFBSSxFQUFFO0FBQ25FLFdBQUssVUFBVSxVQUFVLEtBQUssVUFBVSxHQUFHO0FBQzNDLFdBQUssVUFBVSxrQkFBa0IsS0FBSyxLQUFLLEdBQUcsS0FBSyxLQUFLLEdBQUcsSUFBSSxJQUFJLEVBQUU7QUFBQSxJQUN2RTtBQUFBLElBRVEsZ0JBQXNCO0FBQzVCLFlBQU0sUUFBUSxLQUFLLGtCQUFrQjtBQUNyQyxXQUFLLGdCQUFnQixNQUFNO0FBQzNCO0FBQUEsUUFDRSxLQUFLO0FBQUEsUUFDTCxLQUFLO0FBQUEsUUFDTCxLQUFLLGtCQUFrQjtBQUFBLFFBQ3ZCLEtBQUssa0JBQWtCLElBQUksUUFBUTtBQUFBLFFBQ25DLFFBQVE7QUFBQSxNQUNWO0FBRUEsWUFBTSxRQUFRLEtBQUssZUFBZTtBQUNsQyxXQUFLLGFBQWEsTUFBTTtBQUN4QjtBQUFBLFFBQ0UsS0FBSztBQUFBLFFBQ0wsS0FBSztBQUFBLFFBQ0wsS0FBSyxlQUFlO0FBQUEsUUFDcEIsS0FBSyxlQUFlLElBQUksUUFBUTtBQUFBLFFBQ2hDLFFBQVE7QUFBQSxNQUNWO0FBQUEsSUFDRjtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQSxJQU9RLDBCQUFnQztBQUN0QyxVQUFJLEtBQUssa0JBQWtCO0FBQ3pCLGFBQUssaUJBQWlCLE1BQU07QUFDNUIsWUFBSSxLQUFLLGdCQUFnQixTQUFTLEdBQUc7QUFDbkM7QUFBQSxZQUNFLEtBQUs7QUFBQSxZQUNMLEtBQUs7QUFBQSxZQUNMO0FBQUEsWUFDQTtBQUFBLFlBQ0E7QUFBQSxZQUNBO0FBQUEsVUFDRjtBQUFBLFFBQ0Y7QUFBQSxNQUNGO0FBQ0EsVUFBSSxLQUFLLGVBQWU7QUFDdEIsYUFBSyxjQUFjLE1BQU07QUFDekIsWUFBSSxLQUFLLGFBQWEsU0FBUyxHQUFHO0FBQ2hDO0FBQUEsWUFDRSxLQUFLO0FBQUEsWUFDTCxLQUFLO0FBQUEsWUFDTDtBQUFBLFlBQ0E7QUFBQSxZQUNBO0FBQUEsWUFDQTtBQUFBLFVBQ0Y7QUFBQSxRQUNGO0FBQUEsTUFDRjtBQUNBLFdBQUsscUJBQXFCO0FBQUEsSUFDNUI7QUFBQSxJQUVRLGlCQUNOLFFBQ0EsWUFDQSxPQUNNO0FBQ04sVUFBSSxPQUFPLFFBQVEsUUFBUSxZQUFZO0FBQ3JDLGVBQU8sV0FBVyxZQUFZLEtBQUs7QUFBQSxNQUNyQyxXQUFXLE9BQU8sT0FBTyxPQUFPLFFBQVEsRUFBRSxNQUFNLE9BQU87QUFDckQsZUFBTyxTQUFTLEtBQUs7QUFBQSxNQUN2QjtBQUFBLElBQ0Y7QUFBQSxJQUVRLHVCQUE2QjtBQUNuQyxZQUFNLE9BQU8sS0FBSyxjQUFjLFNBQVM7QUFDekMsWUFBTSxnQkFDSixTQUFTLHdCQUNMLDRCQUNBLFNBQVMsdUJBQ1AsMkJBQ0E7QUFDUixZQUFNLE9BQU8sS0FBSyxXQUFXLFNBQVM7QUFDdEMsWUFBTSxhQUNKLFNBQVMsc0JBQ0wsNkJBQ0EsU0FBUyxxQkFDUCw0QkFDQTtBQUVSLFdBQUs7QUFBQSxRQUNILEtBQUs7QUFBQSxRQUNMLEtBQUs7QUFBQSxRQUNMO0FBQUEsUUFDQSxLQUFLO0FBQUEsTUFDUDtBQUNBLFdBQUs7QUFBQSxRQUNILEtBQUs7QUFBQSxRQUNMLEtBQUs7QUFBQSxRQUNMO0FBQUEsUUFDQSxLQUFLO0FBQUEsTUFDUDtBQUFBLElBQ0Y7QUFBQSxJQUVRLHdCQUNOLFFBQ0EsUUFDQSxTQUNBLFdBQ007QUFDTixVQUFJLENBQUMsVUFBVSxDQUFDLE9BQVE7QUFDeEIsVUFBSSxVQUFVLFdBQVcsS0FBSyxDQUFDLE9BQU8sU0FBUztBQUM3QyxlQUFPLFdBQVcsS0FBSztBQUN2QjtBQUFBLE1BQ0Y7QUFFQSxZQUFNLFdBQVcsT0FBTyxPQUFPLE9BQU8sUUFBUSxDQUFDO0FBQy9DLFlBQU0sU0FBUyxRQUFRLFFBQVEsS0FBSyxRQUFRLENBQUM7QUFDN0MsWUFBTSxRQUFRLE9BQU8sUUFBUSxLQUFLO0FBRWxDLFlBQU0sVUFBVSxPQUFPLElBQUksT0FBTyxVQUFVLG1CQUFtQixPQUFPLFNBQVM7QUFDL0UsWUFBTSxVQUFVLE9BQU8sSUFBSSxPQUFPLFVBQVUsbUJBQW1CLE9BQU87QUFDdEUsWUFBTSxNQUFNLEtBQUssSUFBSSxPQUFPLFFBQVE7QUFDcEMsWUFBTSxNQUFNLEtBQUssSUFBSSxPQUFPLFFBQVE7QUFFcEMsYUFBTyxXQUFXLElBQUk7QUFDdEIsYUFBTztBQUFBLFFBQ0wsT0FBTyxJQUFJLFNBQVMsTUFBTSxTQUFTO0FBQUEsUUFDbkMsT0FBTyxJQUFJLFNBQVMsTUFBTSxTQUFTO0FBQUEsTUFDckM7QUFDQSxhQUFPO0FBQUEsUUFDSixPQUFPLEtBQUssdUJBQXdCLE9BQU8sU0FBUztBQUFBLFFBQ3BELE9BQU8sS0FBSyx1QkFBd0IsT0FBTztBQUFBLE1BQzlDO0FBQ0EsYUFBTyxZQUFZLE9BQU8sUUFBUTtBQUFBLElBQ3BDO0FBQUEsSUFFUSxVQUFVLE1BQXdCO0FBQ3hDLFdBQUssU0FBUztBQUNkLFdBQUssZUFBZSxXQUFXLFNBQVMsT0FBTztBQUMvQyxXQUFLLGFBQWEsV0FBVyxTQUFTLGFBQWEsU0FBUyxhQUFhLFNBQVMsYUFBYTtBQUMvRixXQUFLLGlCQUFpQixXQUFXLFNBQVMsU0FBUztBQUNuRCxXQUFLLGdCQUFnQixXQUFXLFNBQVMsVUFBVTtBQUNuRCxXQUFLLGtCQUFrQixXQUFXLFNBQVMsaUJBQWlCLFNBQVMsVUFBVTtBQUUvRSxZQUFNLGNBQWMsU0FBUyxpQkFBaUIsU0FBUztBQUN2RCxVQUFJLENBQUMsYUFBYTtBQUNoQixhQUFLLGlCQUFpQixXQUFXLEtBQUs7QUFDdEMsYUFBSyxpQkFBaUIsV0FBVyxLQUFLO0FBQ3RDLGFBQUssaUJBQWlCLFdBQVcsS0FBSztBQUFBLE1BQ3hDO0FBRUEsWUFBTSxZQUNKLFNBQVMsY0FDUixLQUFLLFVBQVUsUUFBUSxNQUFNLFdBQVcsT0FBTyxhQUFhLG1CQUFtQixFQUFFO0FBQ3BGLFdBQUssb0JBQW9CLFdBQVcsU0FBUztBQUM3QyxXQUFLLG9CQUFvQixXQUFXLFNBQVM7QUFFN0MsVUFBSSxTQUFTLFdBQVc7QUFDdEIsYUFBSyxhQUFhO0FBQ2xCLGFBQUssVUFBVSxXQUFXO0FBQzFCLGFBQUssc0JBQXNCLFdBQVcsS0FBSztBQUMzQyxhQUFLLHVCQUF1QixXQUFXLEtBQUs7QUFDNUMsWUFBSSxTQUFTLGlCQUFpQixTQUFTLFlBQVk7QUFDakQsZUFBSyxhQUFhO0FBQ2xCLGVBQUssY0FBYztBQUNuQixlQUFLLGdCQUFnQixXQUFXLEtBQUs7QUFBQSxRQUN2QztBQUNBLGFBQUssaUJBQWlCO0FBQ3RCLGFBQUssY0FBYztBQUNuQixhQUFLLGtCQUFrQjtBQUN2QixhQUFLLG1CQUFtQjtBQUN4QixhQUFLLG1CQUFtQjtBQUN4QixhQUFLLHFCQUFxQixXQUFXLEtBQUs7QUFDMUMsYUFBSyxrQkFBa0IsV0FBVyxLQUFLO0FBQ3ZDLGFBQUssaUJBQWlCLFdBQVcsS0FBSztBQUN0QyxhQUFLLGtCQUFrQixXQUFXLEtBQUs7QUFDdkMsYUFBSyxrQkFBa0IsV0FBVyxLQUFLO0FBQUEsTUFDekM7QUFFQSxVQUFJLFNBQVMsU0FBUztBQUNwQixhQUFLLFVBQVU7QUFDZixhQUFLLE9BQU87QUFDWixhQUFLLG9CQUFvQixLQUFLLE1BQU0sT0FBTyxLQUFLLE1BQU0sTUFBTTtBQUFBLE1BQzlELFdBQVcsU0FBUyxZQUFZO0FBQzlCLGFBQUsscUJBQXFCLEtBQUssTUFBTSxPQUFPLEtBQUssTUFBTSxNQUFNO0FBQUEsTUFDL0Q7QUFBQSxJQUNGO0FBQUEsSUFFTyxhQUFtQjtBQUN4QixXQUFLLE1BQU0sT0FBTztBQUNsQixXQUFLLE1BQU0sU0FBUztBQUVwQixXQUFLLFFBQVE7QUFDYixXQUFLLGNBQWM7QUFDbkIsV0FBSyxXQUFXO0FBQ2hCLFdBQUssUUFBUTtBQUNiLFdBQUssYUFBYTtBQUNsQixXQUFLLGtCQUFrQixDQUFDO0FBQ3hCLFdBQUssZUFBZSxDQUFDO0FBQ3JCLFdBQUssVUFBVTtBQUNmLFdBQUssT0FBTztBQUNaLFdBQUssV0FBVztBQUNoQixXQUFLLGVBQWU7QUFDcEIsV0FBSyxRQUFRO0FBQ2IsV0FBSyxZQUFZO0FBQ2pCLFdBQUssT0FBTyxlQUFBQSxRQUFPLEtBQUssTUFBTSxnQkFBZ0IsS0FBSyxLQUFLLFNBQVMsS0FBSyxPQUFPO0FBQzdFLFdBQUsscUJBQXFCLEdBQUcsQ0FBQztBQUM5QixXQUFLLGlCQUFpQixLQUFLLGNBQWMsZ0JBQWdCLENBQUM7QUFDMUQsV0FBSyxhQUFhLFlBQVksQ0FBQztBQUMvQixXQUFLLGFBQWEsVUFBVTtBQUM1QixXQUFLLGlCQUFpQixLQUFLLFdBQVcsY0FBYyxDQUFDO0FBQ3JELFdBQUssVUFBVSxZQUFZLENBQUM7QUFDNUIsV0FBSyxVQUFVLFVBQVU7QUFDekIsV0FBSyxTQUFTLG1CQUFtQjtBQUNqQyxXQUFLLFNBQVMsV0FBVztBQUN6QixXQUFLLGFBQWE7QUFFbEIsV0FBSyxVQUFVLFNBQVM7QUFDeEIsV0FBSyxlQUFlO0FBQ3BCLFdBQUssY0FBYztBQUNuQixXQUFLLHdCQUF3QjtBQUM3QixXQUFLLFdBQVc7QUFBQSxJQUNsQjtBQUFBLElBRVEsYUFBbUI7QUFDekIsV0FBSyxRQUFRO0FBQ2IsV0FBSyxtQkFBbUI7QUFDeEIsV0FBSyxvQkFBb0I7QUFDekIsV0FBSyxzQkFBc0I7QUFDM0IsV0FBSyxvQkFBb0I7QUFDekIsV0FBSyxnQkFBZ0I7QUFDckIsV0FBSyxpQkFBaUI7QUFDdEIsV0FBSyxtQkFBbUI7QUFDeEIsV0FBSyxpQkFBaUI7QUFDdEIsV0FBSyxhQUFhO0FBRWxCLFdBQUssYUFBYTtBQUNsQixXQUFLLGNBQWM7QUFDbkIsV0FBSyxjQUFjO0FBQ25CLFdBQUssWUFBWTtBQUNqQixXQUFLLGtCQUFrQjtBQUN2QixXQUFLLGVBQWU7QUFDcEIsV0FBSyxXQUFXLFdBQVcsS0FBSztBQUNoQyxXQUFLLFdBQVcsV0FBVyxLQUFLO0FBQ2hDLFdBQUssaUJBQWlCLFdBQVcsS0FBSztBQUN0QyxXQUFLLGVBQWU7QUFFcEIsV0FBSyxhQUFhO0FBQ2xCLFdBQUssTUFBTSxlQUFlO0FBQzFCLFlBQU0sY0FBYyxLQUFLLFVBQVUsSUFBSSxpREFBYyxVQUFLLEtBQUssS0FBSztBQUNwRSxXQUFLLFdBQVcsYUFBYSxJQUFJO0FBRWpDLFdBQUssc0JBQXNCLEtBQUssTUFBTSxXQUFXLEtBQUssSUFBSSxJQUFJO0FBQzlELFdBQUssZUFBZTtBQUFBLElBQ3RCO0FBQUEsSUFFUSxpQkFBdUI7QUFDN0IsV0FBSyxnQkFBZ0IsU0FBUztBQUM5QixlQUFTLElBQUksR0FBRyxJQUFJLEtBQUssaUJBQWlCLFFBQVEsS0FBSztBQUNyRCxhQUFLLGlCQUFpQixDQUFDLEVBQUUsV0FBVyxLQUFLO0FBQUEsTUFDM0M7QUFDQSxlQUFTLElBQUksR0FBRyxJQUFJLEtBQUssaUJBQWlCLFFBQVEsS0FBSztBQUNyRCxhQUFLLGlCQUFpQixDQUFDLEVBQUUsV0FBVyxLQUFLO0FBQUEsTUFDM0M7QUFBQSxJQUNGO0FBQUEsSUFFUSxlQUFxQjtBQUMzQixXQUFLLGFBQWE7QUFDbEIsV0FBSyxhQUFhO0FBQ2xCLFdBQUssb0JBQW9CO0FBQ3pCLFdBQUssbUJBQW1CO0FBQ3hCLFVBQUksS0FBSyxpQkFBaUI7QUFDeEIsYUFBSyxnQkFBZ0IsV0FBVyxLQUFLO0FBQUEsTUFDdkM7QUFDQSxVQUFJLEtBQUssY0FBYztBQUNyQixhQUFLLGFBQWEsVUFBVTtBQUFBLE1BQzlCO0FBQUEsSUFDRjtBQUFBO0FBQUEsSUFHUSx1QkFDTixRQUNBLFFBQ0EsU0FDQSxTQUNBLFlBQ0EsYUFDQSxVQUM0QjtBQUM1QixZQUFNLElBQUksZUFBZTtBQUN6QixZQUFNLElBQUksa0JBQWtCO0FBQzVCLFlBQU0saUJBQWlCLElBQUksUUFBUyxJQUFJLEtBQUssSUFBSSxDQUFDLElBQUksVUFBVSxLQUFLLElBQUk7QUFDekUsWUFBTSxNQUFNLFVBQVUsVUFBVSxLQUFLLElBQUksTUFBTSxjQUFjO0FBQzdELFlBQU0sTUFBTSxVQUFVLFNBQVMsTUFBTSxJQUFJLGFBQWEsY0FBYztBQUNwRSxhQUFPLEVBQUUsSUFBSSxHQUFHO0FBQUEsSUFDbEI7QUFBQTtBQUFBLElBR1EsZUFBZSxZQUFrQixNQUF3QztBQUMvRSxVQUFJLGVBQWUsVUFBVTtBQUMzQixZQUFJLFNBQVMsUUFBUyxRQUFPLGVBQUFBLFFBQU8sS0FBSyxRQUFRLEtBQUssSUFBSTtBQUMxRCxZQUFJLFNBQVMsTUFBTyxRQUFPLGVBQUFBLFFBQU8sS0FBSyxRQUFRLEtBQUssR0FBRztBQUN2RCxlQUFPLGVBQUFBLFFBQU8sS0FBSyxRQUFRLEtBQUssR0FBRztBQUFBLE1BQ3JDO0FBQ0EsVUFBSSxTQUFTLFFBQVMsUUFBTyxlQUFBQSxRQUFPLEtBQUssUUFBUSxNQUFNLElBQUk7QUFDM0QsVUFBSSxTQUFTLE1BQU8sUUFBTyxlQUFBQSxRQUFPLEtBQUssUUFBUSxNQUFNLElBQUk7QUFDekQsYUFBTyxlQUFBQSxRQUFPLEtBQUssUUFBUSxNQUFNLElBQUk7QUFBQSxJQUN2QztBQUFBLElBRVEsY0FBb0I7QUFDMUIsV0FBSyxhQUFhO0FBQ2xCLFdBQUssY0FBYztBQUNuQixXQUFLLGNBQWM7QUFDbkIsV0FBSyxZQUFZO0FBQ2pCLFdBQUssa0JBQWtCO0FBQ3ZCLFdBQUssZUFBZTtBQUNwQixXQUFLLGVBQWU7QUFDcEIsV0FBSyxXQUFXLFdBQVcsSUFBSTtBQUMvQixXQUFLLFdBQVcsV0FBVyxJQUFJO0FBRS9CLFVBQUksS0FBSyxlQUFlLFVBQVU7QUFDaEMsYUFBSyxpQkFBaUI7QUFDdEIsYUFBSyxRQUFRLEtBQUssVUFBVTtBQUM1QixhQUFLLFFBQVEsV0FBVztBQUN4QixjQUFNLFVBQVUsZUFBQUEsUUFBTyxLQUFLLE1BQU0sS0FBSyxPQUFPLEtBQUssTUFBTSxJQUFJO0FBQzdELGNBQU0sTUFBTSxLQUFLO0FBQUEsVUFDZixLQUFLO0FBQUEsVUFDTCxLQUFLO0FBQUEsVUFDTDtBQUFBLFVBQ0EsV0FBVztBQUFBLFVBQ1g7QUFBQSxVQUNBLEtBQUs7QUFBQSxVQUNMLEtBQUs7QUFBQSxRQUNQO0FBQ0EsYUFBSyxTQUFTLElBQUk7QUFDbEIsYUFBSyxTQUFTLElBQUk7QUFDbEIsYUFBSyxrQkFBa0I7QUFDdkIsYUFBSyxzQkFBc0I7QUFDM0IsYUFBSyxtQkFBbUI7QUFDeEIsYUFBSyxpQkFBaUIsS0FBSyxjQUFjLGdCQUFnQixDQUFDO0FBQzFELGFBQUssTUFBTSxRQUFRLE1BQU07QUFDekIsYUFBSyxjQUFjLEtBQUssT0FBTyxLQUFLLE9BQU8sT0FBTyxLQUFLO0FBQUEsTUFDekQsT0FBTztBQUNMLGFBQUssaUJBQWlCO0FBQ3RCLGFBQUssUUFBUSxLQUFLLE9BQU87QUFDekIsYUFBSyxRQUFRLFdBQVc7QUFDeEIsY0FBTSxVQUFVLGVBQUFBLFFBQU8sS0FBSyxNQUFNLEtBQUssVUFBVSxLQUFLLEtBQUssR0FBRztBQUM5RCxjQUFNLE1BQU0sS0FBSztBQUFBLFVBQ2YsS0FBSztBQUFBLFVBQ0wsS0FBSztBQUFBLFVBQ0w7QUFBQSxVQUNBLFdBQVc7QUFBQSxVQUNYO0FBQUEsVUFDQSxLQUFLO0FBQUEsVUFDTCxLQUFLO0FBQUEsUUFDUDtBQUNBLGFBQUssU0FBUyxJQUFJO0FBQ2xCLGFBQUssU0FBUyxJQUFJO0FBQ2xCLGFBQUssZUFBZTtBQUNwQixhQUFLLG1CQUFtQjtBQUN4QixhQUFLLGdCQUFnQjtBQUNyQixhQUFLLGlCQUFpQixLQUFLLFdBQVcsY0FBYyxDQUFDO0FBQ3JELGFBQUssTUFBTSxRQUFRLE1BQU07QUFDekIsYUFBSyxjQUFjLEtBQUssT0FBTyxLQUFLLE9BQU8sT0FBTyxLQUFLO0FBQUEsTUFDekQ7QUFDQSxXQUFLLHFCQUFxQjtBQUMxQixXQUFLLGNBQWM7QUFBQSxJQUNyQjtBQUFBLElBRVEsV0FBVyxNQUFjLFdBQVcsR0FBVztBQUNyRCxZQUFNLFFBQVEsS0FBSyxNQUFNO0FBQ3pCLFlBQU0sV0FBVyxRQUFRO0FBQ3pCLFdBQUssV0FBVyxZQUFZLFdBQVcsU0FBUyxNQUFNO0FBQ3RELFdBQUssV0FBVyxRQUFRLElBQUk7QUFDNUIsWUFBTSxPQUFPLFdBQVcsS0FBSztBQUM3QixZQUFNLEtBQUssS0FBSyxJQUFJLFFBQVEsSUFBSSxLQUFLLElBQUksV0FBVyxNQUFNLEtBQUssS0FBSyxXQUFXLFFBQVEsSUFBSSxDQUFDO0FBQzVGLFlBQU0sS0FBSyxXQUFXLEtBQUs7QUFDM0IsWUFBTSxPQUFPLFdBQVcsS0FBSztBQUM3QixXQUFLLFNBQVMsTUFBTTtBQUVwQixXQUFLLFNBQVMsVUFBVSxTQUFVLElBQUk7QUFDdEMsV0FBSyxTQUFTLGdCQUFnQixDQUFDLEtBQUssSUFBSSxNQUFNLENBQUMsS0FBSyxJQUFJLEdBQUcsS0FBSyxPQUFPLEdBQUcsS0FBSyxJQUFJLEVBQUU7QUFDckYsV0FBSyxTQUFTLFVBQVUsU0FBVSxJQUFJO0FBQ3RDLFdBQUssU0FBUyxnQkFBZ0IsQ0FBQyxLQUFLLEdBQUcsQ0FBQyxLQUFLLEdBQUcsSUFBSSxJQUFJLEVBQUU7QUFFMUQsV0FBSyxTQUFTLFVBQVUsS0FBSyxVQUFVLENBQUM7QUFDeEMsV0FBSyxTQUFTLGtCQUFrQixDQUFDLEtBQUssR0FBRyxDQUFDLEtBQUssR0FBRyxJQUFJLElBQUksRUFBRTtBQUM1RCxXQUFLLFNBQVMsVUFBVSxLQUFLLFVBQVUsSUFBSTtBQUMzQyxXQUFLLFNBQVMsa0JBQWtCLENBQUMsS0FBSyxJQUFJLEdBQUcsQ0FBQyxLQUFLLElBQUksR0FBRyxLQUFLLElBQUksS0FBSyxJQUFJLEVBQUU7QUFDOUUsV0FBSyxTQUFTLFVBQVUsVUFBVSxJQUFJO0FBQ3RDLFdBQUssU0FBUyxXQUFXLENBQUMsS0FBSyxJQUFJLElBQUksR0FBRyxXQUFXLElBQUksQ0FBQztBQUMxRCxXQUFLLFNBQVMsV0FBVyxLQUFLLElBQUksSUFBSSxHQUFHLFdBQVcsSUFBSSxDQUFDO0FBRXpELFdBQUssZ0JBQWdCLFdBQVcsSUFBSTtBQUNwQyxXQUFLLGdCQUFnQixTQUFTLE1BQU0sSUFBSTtBQUN4QyxXQUFLLGdCQUFnQixTQUFTLENBQUM7QUFDL0IsV0FBSyxjQUFjO0FBQUEsSUFDckI7QUFBQSxJQUVRLGlCQUF1QjtBQUM3QixZQUFNLFlBQVksbUJBQW1CLEtBQUssVUFBVSxFQUFFO0FBQ3RELFdBQUssYUFBYSxRQUFRLFNBQUksS0FBSyxJQUFJLEtBQUssT0FBTyxVQUFVLENBQUMsa0JBQVEsVUFBVSxlQUFLLFNBQVMsUUFBRztBQUNqRyxXQUFLLGFBQWEsUUFBUSxzQkFBTyxLQUFLLEtBQUssRUFBRTtBQUM3QyxXQUFLLG1CQUFtQixRQUFRLE9BQU8sS0FBSyxXQUFXLENBQUM7QUFDeEQsV0FBSyxnQkFBZ0IsUUFBUSxPQUFPLEtBQUssUUFBUSxDQUFDO0FBQUEsSUFDcEQ7QUFBQSxJQUVBLE9BQU8sT0FBZSxTQUF1QjtBQUMzQyxVQUFJLEtBQUssT0FBUTtBQUNqQixZQUFNLEtBQUssS0FBSyxJQUFJLFVBQVUsS0FBTSxJQUFJO0FBQ3hDLFdBQUssZUFBZSxFQUFFO0FBQUEsSUFDeEI7QUFBQSxJQUVPLGVBQWUsSUFBa0I7QUFDdEMsV0FBSyxlQUFlO0FBQ3BCLFdBQUssbUJBQW1CO0FBQ3hCLFdBQUssYUFBYSxFQUFFO0FBQ3BCLFdBQUssZUFBZSxFQUFFO0FBQ3RCLFdBQUssYUFBYSxFQUFFO0FBQ3BCLFdBQUssa0JBQWtCLEVBQUU7QUFDekIsV0FBSyxpQkFBaUIsRUFBRTtBQUN4QixXQUFLLGdCQUFnQixFQUFFO0FBQ3ZCLFdBQUssZ0JBQWdCLEVBQUU7QUFFdkIsWUFBTSxXQUFXLEtBQUssU0FBUyxRQUFRO0FBQ3ZDLFlBQU0sUUFBUSxLQUFLLFNBQVMsS0FBSztBQUNqQyxVQUFJLE1BQU0sU0FBUyxVQUFVO0FBQzNCLGFBQUssY0FBYyxLQUFLLE1BQU0sT0FBTyxLQUFLLE1BQU0sTUFBTTtBQUN0RCxjQUFNLFlBQ0osS0FBSyxXQUFXLGNBQ2YsTUFBTSxTQUFTLFdBQVcsT0FBTyxhQUFhLG1CQUFtQixFQUFFO0FBQ3RFLGFBQUssb0JBQW9CLFdBQVcsU0FBUztBQUM3QyxhQUFLLG9CQUFvQixXQUFXLFNBQVM7QUFBQSxNQUMvQztBQUVBLFVBQUksS0FBSyxjQUFjLEdBQUc7QUFDeEIsYUFBSyxlQUFlO0FBQ3BCLGFBQUssZ0JBQWdCO0FBQUEsVUFDbkIsZUFBQUEsUUFBTyxLQUFLLE9BQU8sS0FBSyxnQkFBZ0IsUUFBUSxHQUFHLEtBQUssSUFBSSxHQUFHLEtBQUssRUFBRSxDQUFDO0FBQUEsVUFDdkUsZUFBQUEsUUFBTyxLQUFLLE9BQU8sS0FBSyxnQkFBZ0IsUUFBUSxHQUFHLEtBQUssSUFBSSxHQUFHLEtBQUssRUFBRSxDQUFDO0FBQUEsUUFDekU7QUFDQSxZQUFJLEtBQUssY0FBYyxNQUFNO0FBQzNCLGVBQUssZ0JBQWdCLFNBQVMsS0FBSyxJQUFJLEdBQUcsS0FBSyxjQUFjLElBQUksQ0FBQztBQUFBLFFBQ3BFO0FBQ0EsWUFBSSxLQUFLLGVBQWUsR0FBRztBQUN6QixlQUFLLGdCQUFnQixXQUFXLEtBQUs7QUFDckMsZUFBSyxnQkFBZ0IsU0FBUyxDQUFDO0FBQUEsUUFDakM7QUFBQSxNQUNGO0FBR0EsV0FBSyxnQkFBZ0IsRUFBRTtBQUN2QixVQUFJLFNBQVM7QUFDYixVQUFJLFNBQVM7QUFDYixVQUFJLEtBQUssYUFBYSxHQUFHO0FBQ3ZCLGFBQUssYUFBYSxLQUFLLElBQUksR0FBRyxLQUFLLGFBQWEsRUFBRTtBQUNsRCxjQUFNLFFBQVEsS0FBSyxhQUFhLEtBQUssSUFBSSxLQUFLLGVBQWUsSUFBSTtBQUNqRSxjQUFNLE1BQU0sS0FBSyxpQkFBaUIsUUFBUSxLQUFLO0FBQy9DLGtCQUFVLEtBQUssT0FBTyxJQUFJLE9BQU8sTUFBTTtBQUN2QyxrQkFBVSxLQUFLLE9BQU8sSUFBSSxPQUFPLE1BQU07QUFBQSxNQUN6QztBQUNBLFdBQUsscUJBQXFCLFFBQVEsTUFBTTtBQUN4QyxXQUFLLDBCQUEwQjtBQUUvQixVQUFJLEtBQUssV0FBVyxTQUFTO0FBQzNCLGFBQUssZ0JBQWdCO0FBQ3JCLFlBQUksTUFBTSxZQUFZLEdBQUc7QUFDdkIsZ0JBQU0sTUFBTSxpQkFBaUIsUUFBUSxLQUFLLFVBQVU7QUFDcEQsZ0JBQU0sVUFBVSxlQUFBQSxRQUFPLEtBQUssTUFBTSxNQUFNLE1BQU0sU0FBUyxHQUFHLGlCQUFpQixTQUFTLENBQUM7QUFDckYsY0FBSSxZQUFZLEtBQUs7QUFDbkIsaUJBQUssY0FBYyxpQkFBaUIsT0FBTyxDQUFDO0FBQzVDLGlCQUFLLE1BQU0sWUFBWTtBQUFBLFVBQ3pCO0FBQUEsUUFDRjtBQUNBLFlBQUksTUFBTSxnQkFBZ0I7QUFDeEIsZUFBSyxNQUFNLE9BQU87QUFDbEIsZUFBSyxNQUFNLFlBQVk7QUFDdkIsZUFBSyxXQUFXO0FBQUEsUUFDbEI7QUFDQTtBQUFBLE1BQ0Y7QUFFQSxVQUFJLEtBQUssV0FBVyxlQUFlO0FBQ2pDLGFBQUssb0JBQW9CO0FBQ3pCLGFBQUssZUFBZSxFQUFFO0FBQ3RCLGFBQUssNEJBQTRCLEVBQUU7QUFDbkMsWUFDRSxLQUFLLG9CQUFvQixRQUN4QixLQUFLLG9CQUFvQixTQUN2QixNQUFNLGtCQUFrQixNQUFNLHFCQUFxQixPQUN0RDtBQUNBLGVBQUssb0JBQW9CO0FBQUEsUUFDM0I7QUFDQTtBQUFBLE1BQ0Y7QUFFQSxVQUFJLEtBQUssV0FBVyxZQUFZO0FBQzlCLGFBQUssZUFBZSxFQUFFO0FBQ3RCLGFBQUssNEJBQTRCLEVBQUU7QUFDbkMsYUFBSywyQkFBMkIsRUFBRTtBQUNsQyxZQUFJLE1BQU0sZ0JBQWdCO0FBQ3hCLGVBQUssTUFBTSxZQUFZO0FBQ3ZCLGVBQUssV0FBVztBQUFBLFFBQ2xCO0FBQ0E7QUFBQSxNQUNGO0FBRUEsVUFBSSxLQUFLLFdBQVcsV0FBVztBQUM3QixhQUFLLHVCQUF1QixJQUFJLE1BQU0sa0JBQWtCLE1BQU0scUJBQXFCLElBQUk7QUFDdkY7QUFBQSxNQUNGO0FBR0EsVUFBSSxLQUFLLGVBQWUsR0FBRztBQUN6QixhQUFLLGVBQWUsS0FBSyxJQUFJLEdBQUcsS0FBSyxlQUFlLEVBQUU7QUFDdEQ7QUFBQSxNQUNGO0FBRUEsVUFBSSxLQUFLLGFBQWEsR0FBRztBQUN2QixhQUFLLGNBQWM7QUFDbkIsYUFBSyxxQkFBcUIsSUFBSSxLQUFLO0FBQ25DLGFBQUssWUFBWSxFQUFFO0FBQ25CLGFBQUsscUJBQXFCO0FBQzFCLFlBQUksS0FBSyxjQUFjLEdBQUc7QUFDeEIsZUFBSyxZQUFZO0FBQUEsUUFDbkI7QUFDQTtBQUFBLE1BQ0Y7QUFFQSxXQUFLLHFCQUFxQixJQUFJLEtBQUs7QUFDbkMsV0FBSywyQkFBMkIsSUFBSSxNQUFNLGdCQUFnQixNQUFNLGdCQUFnQjtBQUNoRixXQUFLLFlBQVksRUFBRTtBQUNuQixXQUFLLGVBQWUsRUFBRTtBQUN0QixXQUFLLFdBQVcsRUFBRTtBQUNsQixXQUFLLHFCQUFxQjtBQUFBLElBQzVCO0FBQUEsSUFFUSxxQkFBMkI7QUFDakMsZUFBUyxJQUFJLEdBQUcsSUFBSSxLQUFLLGFBQWEsUUFBUSxLQUFLO0FBQ2pELGNBQU0sSUFBSSxLQUFLLGFBQWEsQ0FBQztBQUM3QixjQUFNLE9BQU8sT0FBTyxLQUFLLElBQUksS0FBSyxjQUFjLE1BQU0sRUFBRSxLQUFLLElBQUk7QUFDakUsVUFBRSxPQUFPLFNBQVMsRUFBRSxZQUFZLElBQUk7QUFBQSxNQUN0QztBQUFBLElBQ0Y7QUFBQSxJQUVRLGVBQWUsSUFBa0I7QUFDdkMsWUFBTSxJQUFJLEtBQUssTUFBTTtBQUNyQixZQUFNLElBQUksS0FBSyxNQUFNO0FBQ3JCLGVBQVMsSUFBSSxHQUFHLElBQUksS0FBSyxhQUFhLFFBQVEsS0FBSztBQUNqRCxjQUFNLElBQUksS0FBSyxhQUFhLENBQUM7QUFDN0IsVUFBRSxhQUFhLEtBQUs7QUFDcEIsVUFBRSxPQUFPLE1BQU0sRUFBRSxLQUFLLEtBQUssSUFBSSxFQUFFLFNBQVMsSUFBSSxNQUFNO0FBQ3BELFVBQUUsT0FBTyxLQUFLLEVBQUUsS0FBSztBQUNyQixVQUFFLE9BQU8sWUFBWSxFQUFFLFdBQVc7QUFFbEMsY0FBTSxVQUFVLE9BQU8sS0FBSyxJQUFJLEtBQUssSUFBSSxLQUFLLGNBQWMsRUFBRSxlQUFlLEVBQUUsU0FBUyxDQUFDLElBQUk7QUFDN0YsVUFBRSxPQUFPLFNBQVMsRUFBRSxXQUFXLEVBQUUsWUFBWSxPQUFPO0FBQ3BELFlBQUksRUFBRSxPQUFPLElBQUksSUFBSSxJQUFJO0FBQ3ZCLFlBQUUsT0FBTyxJQUFJO0FBQ2IsWUFBRSxPQUFPLElBQUksZUFBQUEsUUFBTyxLQUFLLFFBQVEsR0FBRyxDQUFDO0FBQUEsUUFDdkM7QUFDQSxZQUFJLEVBQUUsT0FBTyxJQUFJLElBQUssR0FBRSxPQUFPLElBQUksSUFBSTtBQUN2QyxZQUFJLEVBQUUsT0FBTyxJQUFJLElBQUksR0FBSSxHQUFFLE9BQU8sSUFBSTtBQUFBLE1BQ3hDO0FBQUEsSUFDRjtBQUFBLElBRVEsd0JBQThCO0FBQ3BDLFdBQUssbUJBQW1CO0FBQ3hCLFdBQUssdUJBQXVCO0FBQzVCLFdBQUssd0JBQXdCO0FBQzdCLFdBQUssVUFBVTtBQUNmLFdBQUssT0FBTztBQUNaLFdBQUssYUFBYTtBQUNsQixXQUFLLFdBQVcsV0FBVyxLQUFLO0FBQ2hDLFdBQUssV0FBVyxXQUFXLEtBQUs7QUFDaEMsV0FBSyxpQkFBaUIsV0FBVyxLQUFLO0FBQ3RDLFdBQUssZUFBZTtBQUdwQixZQUFNLElBQUksS0FBSyxNQUFNO0FBQ3JCLFlBQU0sSUFBSSxLQUFLLE1BQU07QUFDckIsZUFBUyxJQUFJLEdBQUcsSUFBSSxLQUFLLGFBQWEsUUFBUSxLQUFLO0FBQ2pELGFBQUssYUFBYSxDQUFDLEVBQUUsT0FBTztBQUFBLFVBQzFCLGVBQUFBLFFBQU8sS0FBSyxRQUFRLEdBQUcsQ0FBQztBQUFBLFVBQ3hCLGVBQUFBLFFBQU8sS0FBSyxRQUFRLENBQUMsSUFBSSxLQUFLLElBQUksR0FBRztBQUFBLFFBQ3ZDO0FBQUEsTUFDRjtBQUVBLFdBQUssVUFBVSxhQUFhO0FBQzVCLFlBQU0sWUFBWSxLQUFLLGNBQWMsS0FBSztBQUMxQyxVQUFJLFdBQVc7QUFDYixhQUFLLE1BQU0sWUFBWTtBQUN2QixhQUFLLFdBQVcsb0ZBQW9CLEdBQUc7QUFDdkMsYUFBSyxzQkFBc0IsS0FBSyxTQUFTLFdBQVcsS0FBSyxJQUFJLElBQUk7QUFBQSxNQUNuRSxPQUFPO0FBQ0wsYUFBSyxNQUFNLFdBQVc7QUFDdEIsYUFBSyxXQUFXLGdHQUFzQixHQUFHO0FBQ3pDLGFBQUssc0JBQXNCLEtBQUssTUFBTSxXQUFXLEtBQUssSUFBSSxJQUFJO0FBQUEsTUFDaEU7QUFDQSxXQUFLLDRCQUE0QixDQUFDO0FBQUEsSUFDcEM7QUFBQSxJQUVRLHNCQUE0QjtBQUNsQyxXQUFLLG9CQUFvQjtBQUN6QixXQUFLLG9CQUFvQjtBQUN6QixXQUFLLGNBQWM7QUFDbkIsV0FBSyxnQkFBZ0IsV0FBVyxLQUFLO0FBQ3JDLFdBQUssVUFBVSxVQUFVO0FBQ3pCLFdBQUssNEJBQTRCLENBQUM7QUFBQSxJQUNwQztBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQSxJQU9RLDRCQUE0QixJQUFrQjtBQUNwRCxZQUFNLFlBQVksS0FBSyxjQUFjLEtBQUs7QUFDMUMsWUFBTSxlQUFlLFlBQVksS0FBSyxlQUFlLEtBQUs7QUFDMUQsWUFBTSxlQUFlLFlBQVksS0FBSyxlQUFlLEtBQUs7QUFDMUQsWUFBTSxZQUFZLFlBQVksd0JBQXdCO0FBQ3RELFlBQU0sVUFBVSxZQUFZLEtBQUssVUFBVSxLQUFLO0FBRWhELFlBQU0sY0FBYyxZQUFZLEtBQUssWUFBWSxLQUFLO0FBQ3RELFlBQU0sY0FBYyxZQUFZLEtBQUssWUFBWSxLQUFLO0FBQ3RELFlBQU0sV0FBVyxZQUFZLHNCQUFzQjtBQUNuRCxZQUFNLFNBQVMsWUFBWSxLQUFLLE9BQU8sS0FBSztBQUc1QyxZQUFNLGFBQWE7QUFDbkIsWUFBTSxVQUFVLEtBQUssTUFBTSxLQUFLLGNBQWMsVUFBVTtBQUN4RCxZQUFNLFFBQVMsS0FBSyxjQUFjLGFBQWM7QUFFaEQsVUFBSSxLQUFLO0FBQ1QsVUFBSSxNQUFNO0FBQ1YsVUFBSSxNQUFNO0FBQ1YsVUFBSSxPQUFPO0FBQ1gsVUFBSSxhQUFhO0FBRWpCLFVBQUksUUFBUSxNQUFNO0FBRWhCLGNBQU0sSUFBSSxLQUFLLElBQUssUUFBUSxPQUFRLEtBQUssRUFBRTtBQUMzQyxhQUFLLFdBQVcsSUFBSTtBQUNwQixjQUFNLE9BQU8sSUFBSTtBQUNqQixjQUFNLE9BQU8sSUFBSTtBQUNqQixlQUFPO0FBQUEsTUFDVCxXQUFXLFFBQVEsTUFBTTtBQUV2QixjQUFNLFFBQVEsUUFBUSxRQUFRO0FBQzlCLHFCQUFhLEtBQUssSUFBSSxPQUFPLEtBQUssRUFBRTtBQUNwQyxhQUFLLFdBQVcsYUFBYTtBQUM3QixjQUFNLFVBQVUsS0FBSyxJQUFJLE9BQU8sS0FBSyxFQUFFLElBQUk7QUFDM0MsY0FBTSxPQUFPLFVBQVU7QUFDdkIsY0FBTSxPQUFPO0FBQ2IsZUFBTyxLQUFLLElBQUksT0FBTyxLQUFLLEVBQUUsS0FBSyxVQUFVLE1BQU0sSUFBSSxTQUFTO0FBQUEsTUFDbEUsT0FBTztBQUVMLGNBQU0sSUFBSSxLQUFLLEtBQU0sUUFBUSxRQUFRLE9BQVEsS0FBSyxFQUFFO0FBQ3BELGFBQUssV0FBVyxJQUFJO0FBQ3BCLGNBQU0sT0FBTyxJQUFJO0FBQ2pCLGNBQU0sT0FBTyxJQUFJO0FBQ2pCLGVBQU87QUFBQSxNQUNUO0FBR0EsVUFBSSxLQUFLLFdBQVcsaUJBQWlCLFNBQVMsUUFBUSxRQUFRLFFBQVEsS0FBSyx3QkFBd0IsU0FBUztBQUMxRyxhQUFLLHVCQUF1QixVQUFVO0FBQ3RDLGFBQUssY0FBYyxTQUFTLFdBQVcsR0FBRyxDQUFDO0FBQzNDLGFBQUssc0JBQXNCLFNBQVMsV0FBVyxLQUFLLElBQUksS0FBSztBQUM3RCxZQUFJLEtBQUssbUJBQW1CLEtBQUs7QUFDL0IsZUFBSyxNQUFNLGNBQWM7QUFBQSxRQUMzQjtBQUFBLE1BQ0Y7QUFFQSxXQUFLLGlCQUFpQixjQUFjLFdBQVcsQ0FBQztBQUNoRCxtQkFBYSxVQUFVO0FBQ3ZCLG1CQUFhLFlBQVksU0FBUyxFQUFFO0FBQ3BDLG1CQUFhLFNBQVMsS0FBSyxHQUFHO0FBQzlCLG1CQUFhLFlBQVksSUFBSTtBQUU3QixtQkFBYSxZQUFZLFNBQVMsV0FBVyxDQUFDO0FBQzlDLG1CQUFhLGVBQWUsTUFBTSxJQUFJLGFBQWEsT0FBTyxNQUFNLElBQUksYUFBYSxLQUFLO0FBQ3RGLG1CQUFhLFNBQVMsT0FBTyxhQUFhLElBQUk7QUFHOUMsV0FBSyxpQkFBaUIsV0FBVyxJQUFJO0FBQ3JDLFdBQUssaUJBQWlCLFlBQVksU0FBUyxLQUFLLEdBQUc7QUFDbkQsV0FBSyxpQkFBaUIsWUFBWSxLQUFLLGNBQWMsR0FBRztBQUN4RCxZQUFNLFlBQVksT0FBTyxLQUFLLElBQUksS0FBSyxjQUFjLEdBQUcsSUFBSTtBQUM1RCxXQUFLLGlCQUFpQixTQUFTLFNBQVM7QUFDeEMsV0FBSyxpQkFBaUIsU0FBUyxJQUFJO0FBR25DLFdBQUsseUJBQXlCO0FBQzlCLFVBQUksS0FBSyx5QkFBeUIsR0FBRztBQUNuQyxhQUFLLHdCQUF3QjtBQUM3QixhQUFLO0FBQUEsVUFDSCxVQUFVLGVBQUFBLFFBQU8sS0FBSyxRQUFRLEtBQUssRUFBRTtBQUFBLFVBQ3JDLEtBQUssZUFBQUEsUUFBTyxLQUFLLFFBQVEsSUFBSSxHQUFHO0FBQUEsVUFDaEMsS0FBSyxPQUFPLElBQUksTUFBTSxXQUFXO0FBQUEsUUFDbkM7QUFBQSxNQUNGO0FBR0EsWUFBTSxPQUFPLE1BQU0sTUFBTSxLQUFLLElBQUksS0FBSyxjQUFjLEdBQUc7QUFDeEQsWUFBTSxVQUFVLEtBQUssSUFBSSxLQUFLLGNBQWMsRUFBRSxJQUFJO0FBQ2xELFlBQU0sV0FBVyxZQUFZLEtBQUs7QUFDbEMsV0FBSyxpQkFBaUIsYUFBYSxVQUFVLENBQUM7QUFDOUMsa0JBQVksVUFBVTtBQUN0QixrQkFBWSxZQUFZLFNBQVMsU0FBUyxXQUFXLE9BQU8sQ0FBQztBQUM3RCxrQkFBWSxTQUFTLE9BQU8sT0FBTyxPQUFPLE9BQU8sT0FBTyxLQUFLO0FBQzdELGtCQUFZLFlBQVksWUFBWSxPQUFPLE9BQU8sTUFBTTtBQUV4RCxrQkFBWSxZQUFZLFFBQVEsV0FBVyxDQUFDO0FBQzVDLGtCQUFZLGVBQWUsSUFBSSxFQUFFO0FBQ2pDLGtCQUFZLFNBQVMsSUFBSTtBQUd6QixXQUFLLGlCQUFpQixXQUFXLElBQUk7QUFDckMsV0FBSyxpQkFBaUIsWUFBWSxVQUFVLFlBQVksS0FBSyxNQUFNLFdBQVcsTUFBTSxPQUFPLENBQUM7QUFDNUYsV0FBSyxpQkFBaUIsU0FBUyxPQUFPLE9BQU8sR0FBRztBQUdoRCxZQUFNLGFBQWMsS0FBSyxjQUFjLE9BQVE7QUFDL0MsWUFBTSxhQUFhLGFBQWEsT0FBTyxhQUFhLE9BQU8sYUFBYSxRQUFRLElBQUksY0FBYyxPQUFPO0FBQ3pHLFdBQUssaUJBQWlCLFdBQVcsSUFBSTtBQUNyQyxXQUFLLGlCQUFpQjtBQUFBLFFBQ3BCLFVBQVUsWUFBWSxLQUFLO0FBQUEsUUFDM0IsV0FBVyxNQUFNLGFBQWE7QUFBQSxNQUNoQztBQUNBLFdBQUssaUJBQWlCLFNBQVMsS0FBSyxJQUFJLEdBQUcsYUFBYSxJQUFJLENBQUM7QUFFN0QsV0FBSyxxQkFBcUI7QUFBQSxJQUM1QjtBQUFBO0FBQUEsSUFHUSwyQkFBMkIsSUFBa0I7QUFDbkQsV0FBSyxxQkFBcUI7QUFDMUIsVUFBSSxLQUFLLG1CQUFtQjtBQUMxQixhQUFLLGtCQUFrQixZQUFZLEtBQUssY0FBYyxJQUFJO0FBQzFELGFBQUssa0JBQWtCO0FBQUEsVUFDckIsS0FBSywwQkFBMEIsT0FBTyxLQUFLLElBQUksS0FBSyxjQUFjLEdBQUcsSUFBSTtBQUFBLFFBQzNFO0FBQUEsTUFDRjtBQUVBLFlBQU0sS0FBSyxLQUFLO0FBQ2hCLFVBQUksQ0FBQyxHQUFJO0FBRVQsWUFBTSxhQUFhO0FBQ25CLFlBQU0sV0FBVztBQUNqQixVQUFJLEtBQUssb0JBQW9CLFlBQVk7QUFDdkMsV0FBRyxTQUFTLENBQUM7QUFDYixXQUFHLFNBQVMsS0FBSyx5QkFBeUIsSUFBSTtBQUM5QztBQUFBLE1BQ0Y7QUFFQSxZQUFNLElBQUksZUFBQUEsUUFBTyxLQUFLLE9BQU8sS0FBSyxvQkFBb0IsY0FBYyxVQUFVLEdBQUcsQ0FBQztBQUVsRixZQUFNLEtBQUs7QUFDWCxZQUFNLEtBQUssS0FBSztBQUNoQixZQUFNLFFBQVEsSUFBSSxLQUFLLEtBQUssSUFBSSxJQUFJLEdBQUcsQ0FBQyxJQUFJLEtBQUssS0FBSyxJQUFJLElBQUksR0FBRyxDQUFDO0FBQ2xFLFlBQU0sWUFBWSxlQUFBQSxRQUFPLEtBQUssT0FBTyxNQUFNLEdBQUssS0FBSztBQUNyRCxTQUFHLFNBQVMsS0FBSyx5QkFBeUIsS0FBSyxJQUFJLE1BQU0sU0FBUyxDQUFDO0FBQ25FLFNBQUcsU0FBUyxLQUFLLElBQUksR0FBRyxJQUFJLEdBQUcsQ0FBQztBQUVoQyxVQUFJLENBQUMsS0FBSyxxQkFBcUIsS0FBSyxNQUFNO0FBQ3hDLGFBQUssb0JBQW9CO0FBQ3pCLGFBQUssTUFBTSxpQkFBaUIsS0FBSyxXQUFXO0FBQzVDLGFBQUssZ0JBQWdCO0FBQ3JCLGFBQUssYUFBYTtBQUNsQixhQUFLLGlCQUFpQixLQUFLLGVBQWUsSUFBSSxJQUFJO0FBQ2xELGNBQU0sVUFBVSxLQUFLLGlCQUFpQixLQUFLLGdCQUFnQixLQUFLLElBQUksS0FBSyxXQUFXLElBQUs7QUFDekYsY0FBTSxVQUFVLEtBQUssaUJBQWlCLEtBQUssZ0JBQWdCLEtBQUssSUFBSSxLQUFLLFdBQVcsSUFBSztBQUN6RixhQUFLLHNCQUFzQixRQUFRLFFBQVEsS0FBSyxnQkFBZ0IsSUFBSSxLQUFLLElBQUksS0FBSyxjQUFjLENBQUM7QUFBQSxNQUNuRztBQUFBLElBQ0Y7QUFBQSxJQUVRLGtCQUF3QjtBQUM5QixZQUFNLE1BQU0sS0FBSyxJQUFJLEtBQUssY0FBYyxHQUFHLElBQUk7QUFDL0MsV0FBSyxpQkFBaUIsS0FBSyxjQUFjLGdCQUFnQixDQUFDO0FBQzFELFdBQUssYUFBYSxZQUFZLEtBQUssU0FBUyxRQUFRO0FBQ3BELFdBQUssYUFBYSxTQUFTLE9BQU8sS0FBSyxPQUFPLEdBQUc7QUFDakQsV0FBSyxhQUFhLFlBQVksQ0FBQztBQUMvQixXQUFLLGFBQWEsWUFBWSxLQUFLLFNBQVMsV0FBVyxDQUFDO0FBQ3hELFdBQUssYUFBYSxlQUFlLElBQUksRUFBRTtBQUN2QyxXQUFLLGFBQWEsU0FBUyxDQUFDO0FBQzVCLFdBQUssaUJBQWlCLEtBQUssV0FBVyxjQUFjLENBQUM7QUFDckQsV0FBSyxVQUFVLFlBQVksS0FBSyxNQUFNLFFBQVE7QUFDOUMsV0FBSyxVQUFVLFNBQVMsT0FBTyxLQUFLLE9BQU8sR0FBRztBQUM5QyxXQUFLLFVBQVUsWUFBWSxDQUFDO0FBQzVCLFdBQUssVUFBVSxZQUFZLEtBQUssTUFBTSxXQUFXLENBQUM7QUFDbEQsV0FBSyxVQUFVLGVBQWUsSUFBSSxFQUFFO0FBQ3BDLFdBQUssVUFBVSxTQUFTLENBQUM7QUFDekIsV0FBSyxxQkFBcUI7QUFBQSxJQUM1QjtBQUFBLElBRVEscUJBQ04sSUFDQSxPQUNNO0FBQ04sWUFBTSxZQUFZO0FBQ2xCLFlBQU0sV0FBVyxLQUFLLGFBQWEsWUFBWSxPQUFPO0FBQ3RELFlBQU0sUUFBUSxLQUFLO0FBRW5CLFVBQUksS0FBSyxJQUFJLE1BQU0sUUFBUSxJQUFJLE1BQU07QUFDbkMsYUFBSyxXQUFXLE1BQU0sV0FBVyxXQUFXO0FBQUEsTUFDOUMsV0FBVyxNQUFNLGlCQUFpQixNQUFNO0FBQ3RDLGNBQU0sVUFBVSxlQUFBQSxRQUFPLEtBQUssTUFBTSxNQUFNLGNBQWMsY0FBYyxZQUFZO0FBQ2hGLGNBQU0sT0FBTyxVQUFVLEtBQUs7QUFDNUIsY0FBTSxPQUFPLEtBQUssS0FBSyxJQUFJLElBQUksS0FBSyxJQUFJLEtBQUssSUFBSSxJQUFJLEdBQUcsV0FBVyxPQUFPLEVBQUU7QUFDNUUsYUFBSyxXQUFXO0FBQUEsTUFDbEI7QUFFQSxXQUFLLFVBQVUsZUFBQUEsUUFBTyxLQUFLLE1BQU0sS0FBSyxTQUFTLGNBQWMsWUFBWTtBQUN6RSxXQUFLLGVBQWUsS0FBSztBQUN6QixXQUFLLFlBQVksS0FBSyxVQUFVLFNBQVMsS0FBSyxJQUFJLElBQUksSUFBSztBQUczRCxXQUFLLGtCQUFrQixLQUFLLElBQUksR0FBRyxLQUFLLGtCQUFrQixFQUFFO0FBQzVELFlBQU0sUUFBUSxLQUFLLElBQUksS0FBSyxRQUFRO0FBQ3BDLFlBQU0sV0FBVyxLQUFLLGVBQWUsS0FBSyxXQUFXO0FBQ3JELFdBQUssWUFBWSxRQUFRLFFBQVEsS0FBSyxtQkFBbUIsR0FBRztBQUMxRCxhQUFLLGtCQUFrQixXQUFXLE1BQU07QUFDeEMsYUFBSyxjQUFjLEtBQUssU0FBUyxXQUFXLEdBQUcsQ0FBQyxLQUFLLEtBQUssS0FBSyxRQUFRLENBQUM7QUFBQSxNQUMxRTtBQUFBLElBQ0Y7QUFBQSxJQUVRLDJCQUNOLElBQ0EsZ0JBQ0Esa0JBQ007QUFFTixVQUFJLHFCQUFxQixNQUFNO0FBQzdCLGNBQU0sV0FBVyxLQUFLLGFBQ2xCLGVBQUFBLFFBQU8sS0FBSyxNQUFNLEtBQUssYUFBYSxpQkFBaUIsR0FBRyxDQUFDLElBQ3pEO0FBQ0osY0FBTSxpQkFBaUIsS0FBSyxjQUFjLHNCQUFzQixXQUFXO0FBQzNFLGFBQUssYUFBYTtBQUNsQixhQUFLLG9CQUFvQixrQkFBa0IsY0FBYztBQUFBLE1BQzNELFdBQVcsbUJBQW1CLFFBQVEsS0FBSyx1QkFBdUIsR0FBRztBQUVuRSxZQUFJLENBQUMsS0FBSyxjQUFjLEtBQUssZUFBZSxnQkFBZ0I7QUFDMUQsZUFBSyxhQUFhO0FBQ2xCLGVBQUssYUFBYTtBQUNsQixlQUFLLGFBQWE7QUFDbEIsZUFBSyxvQkFBb0I7QUFBQSxRQUMzQjtBQUNBLGFBQUssYUFBYSxLQUFLLElBQUksaUJBQWlCLEtBQUssYUFBYSxFQUFFO0FBQ2hFLGNBQU0sUUFBUSxLQUFLLGFBQWE7QUFFaEMsWUFBSSxTQUFTLFFBQVEsQ0FBQyxLQUFLLG1CQUFtQjtBQUM1QyxlQUFLLG9CQUFvQjtBQUN6QixlQUFLLE1BQU0sY0FBYztBQUFBLFFBQzNCO0FBR0EsWUFBSSxLQUFLLGNBQWMsTUFBTTtBQUMzQixlQUFLLGdCQUFnQixXQUFXLElBQUk7QUFDcEMsZUFBSyxnQkFBZ0IsWUFBWSxLQUFLLFNBQVMsV0FBVyxFQUFFO0FBQzVELGVBQUssY0FBYyxTQUFTLEtBQUssSUFBSSxNQUFNLEtBQUssR0FBRyxDQUFDO0FBRXBELGNBQUksU0FBUyxNQUFNO0FBQ2pCLGtCQUFNLFFBQVEsS0FBSyxJQUFJLEtBQUssY0FBYyxFQUFFLElBQUk7QUFDaEQsaUJBQUssY0FBYyxhQUFhLFFBQVEsV0FBVyxVQUFVLENBQUM7QUFDOUQsaUJBQUssZUFBZSxXQUFXLElBQUk7QUFDbkMsaUJBQUssZUFBZSxRQUFRLEtBQUssZUFBZSxVQUFVLDJCQUFZLFdBQU07QUFDNUUsaUJBQUssZUFBZSxTQUFTLEtBQUssZUFBZSxVQUFVLFlBQVksU0FBUztBQUdoRixpQkFBSyxvQkFBb0I7QUFDekIsZ0JBQUksS0FBSyxvQkFBb0IsR0FBRztBQUM5QixtQkFBSyxtQkFBbUI7QUFDeEIsbUJBQUs7QUFBQSxnQkFDSCxLQUFLLFVBQVUsZUFBQUEsUUFBTyxLQUFLLFFBQVEsS0FBSyxFQUFFO0FBQUEsZ0JBQzFDLFdBQVcsZUFBQUEsUUFBTyxLQUFLLFFBQVEsSUFBSSxHQUFHO0FBQUEsZ0JBQ3RDLEtBQUssZUFBZSxVQUFVLFVBQVc7QUFBQSxjQUMzQztBQUFBLFlBQ0Y7QUFBQSxVQUNGLE9BQU87QUFDTCxpQkFBSyxlQUFlLFdBQVcsS0FBSztBQUNwQyxrQkFBTSxNQUNKLEtBQUssZUFBZSxVQUNoQixRQUFRLE1BQ04sVUFDQSxVQUNGLFFBQVEsTUFDTixXQUNBO0FBQ1IsaUJBQUssY0FBYyxhQUFhLEtBQUssQ0FBQztBQUFBLFVBQ3hDO0FBQUEsUUFDRjtBQUFBLE1BQ0YsV0FBVyxLQUFLLFlBQVk7QUFDMUIsYUFBSyxhQUFhO0FBQUEsTUFDcEI7QUFHQSxVQUFJLEtBQUssbUJBQW1CLEdBQUc7QUFDN0IsYUFBSyxtQkFBbUIsS0FBSyxJQUFJLEdBQUcsS0FBSyxtQkFBbUIsRUFBRTtBQUFBLE1BQ2hFO0FBQ0EsVUFBSSxLQUFLLG9CQUFvQixHQUFHO0FBQzlCLGFBQUssb0JBQW9CLEtBQUssSUFBSSxHQUFHLEtBQUssb0JBQW9CLEVBQUU7QUFDaEUsWUFBSSxDQUFDLEtBQUssc0JBQXNCLEtBQUssY0FBYyxLQUFLLG1CQUFtQixPQUFPO0FBQ2hGLGVBQUssZUFBZTtBQUFBLFFBQ3RCO0FBQUEsTUFDRjtBQUNBLFVBQUksS0FBSyxzQkFBc0IsR0FBRztBQUNoQyxhQUFLLHNCQUFzQixLQUFLLElBQUksR0FBRyxLQUFLLHNCQUFzQixFQUFFO0FBQUEsTUFDdEU7QUFDQSxVQUFJLEtBQUssb0JBQW9CLEdBQUc7QUFDOUIsYUFBSyxvQkFBb0IsS0FBSyxJQUFJLEdBQUcsS0FBSyxvQkFBb0IsRUFBRTtBQUFBLE1BQ2xFO0FBQUEsSUFDRjtBQUFBLElBRVEsb0JBQW9CLE1BQWlCLE9BQXFCO0FBQ2hFLFVBQUksS0FBSyxzQkFBc0IsRUFBRztBQUNsQyxXQUFLLGtCQUFrQjtBQUN2QixXQUFLLG1CQUFtQjtBQUN4QixXQUFLLHNCQUFzQixTQUFTLFVBQVUsT0FBTztBQUNyRCxXQUFLLG1CQUFtQixLQUFLO0FBQzdCLFdBQUssb0JBQW9CLFNBQVMsVUFBVSxPQUFPO0FBQ25ELFdBQUssc0JBQXNCLFNBQVMsVUFBVSxPQUFPO0FBQ3JELFdBQUsscUJBQXFCO0FBRTFCLFdBQUssTUFBTSxVQUFVLE1BQU0sS0FBSztBQUNoQyxXQUFLLGFBQWEsVUFBVSxNQUFNLEtBQUs7QUFHdkMsVUFBSSxLQUFLLGNBQWMsS0FBSyxtQkFBbUIsT0FBTztBQUNwRCxhQUFLLGVBQWU7QUFBQSxNQUN0QjtBQUFBLElBQ0Y7QUFBQSxJQUVRLGFBQWEsTUFBWSxNQUFpQixPQUFxQjtBQUNyRSxZQUFNLFVBQVUsU0FBUztBQUN6QixVQUFJLFNBQVMsVUFBVTtBQUNyQixjQUFNLEtBQUssS0FBSztBQUNoQixXQUFHLFdBQVcsVUFBVSx3QkFBd0Isb0JBQW9CO0FBQ3BFLFdBQUcsU0FBUyxLQUFLO0FBQ2pCLGFBQUssZ0JBQWdCO0FBQ3JCLGFBQUssb0JBQW9CLFVBQVUsT0FBTztBQUMxQyxhQUFLLGlCQUFpQixLQUFLO0FBQzNCLGFBQUssc0JBQXNCLFVBQVUsT0FBTyxLQUFPLFFBQVE7QUFDM0QsYUFBSyxrQkFBa0IsS0FBSyxXQUFXLFVBQVUsS0FBSztBQUN0RCxhQUFLLGtCQUFrQixZQUFZLFVBQVUsTUFBTTtBQUVuRCxXQUFHLFlBQVksS0FBSyxpQkFBaUIsS0FBSyxlQUFlO0FBQ3pELFdBQUcsU0FBUyxVQUFVLEtBQUsscUJBQXFCLE9BQU8sS0FBSyxrQkFBa0I7QUFDOUUsV0FBRyxZQUFZLFVBQVUsT0FBTyxDQUFDO0FBQ2pDLGNBQU0sT0FDSixTQUFTLE9BQ0wsVUFDRSxVQUNBLFdBQ0YsVUFDRSxVQUNBO0FBQ1IsV0FBRyxRQUFRLElBQUk7QUFDZixXQUFHLFNBQVMsSUFBSTtBQUNoQixXQUFHLFdBQVcsSUFBSTtBQUVsQixZQUFJLFNBQVM7QUFDWCxlQUFLLG9CQUFvQixLQUFLLFVBQVUsSUFBSSxXQUFXLElBQUksR0FBRyxNQUFNLEtBQUs7QUFBQSxRQUMzRTtBQUFBLE1BQ0YsT0FBTztBQUNMLGNBQU0sS0FBSyxLQUFLO0FBQ2hCLFdBQUcsV0FBVyxVQUFVLHdCQUF3QixvQkFBb0I7QUFDcEUsV0FBRyxTQUFTLElBQUk7QUFDaEIsYUFBSyxhQUFhO0FBQ2xCLGFBQUssaUJBQWlCLFVBQVUsT0FBTztBQUN2QyxhQUFLLGNBQWMsS0FBSztBQUN4QixhQUFLLGtCQUFrQixVQUFVLE9BQU87QUFDeEMsYUFBSyxlQUFlLEtBQUssUUFBUSxVQUFVLEtBQUs7QUFDaEQsYUFBSyxlQUFlLFlBQVksVUFBVSxNQUFNO0FBRWhELFdBQUcsWUFBWSxLQUFLLGNBQWMsS0FBSyxZQUFZO0FBQ25ELFdBQUcsU0FBUyxVQUFVLEtBQUssa0JBQWtCLE9BQU8sS0FBSyxlQUFlO0FBQ3hFLFdBQUcsWUFBWSxVQUFVLFFBQVEsQ0FBQztBQUNsQyxjQUFNLE9BQU8sVUFBVSxXQUFXO0FBQ2xDLFdBQUcsUUFBUSxJQUFJO0FBQ2YsV0FBRyxTQUFTLElBQUk7QUFDaEIsV0FBRyxXQUFXLElBQUk7QUFFbEIsWUFBSSxTQUFTO0FBQ1gsZUFBSyxvQkFBb0IsS0FBSyxPQUFPLElBQUksV0FBVyxJQUFJLElBQUksTUFBTSxHQUFHO0FBQUEsUUFDdkU7QUFBQSxNQUNGO0FBQUEsSUFDRjtBQUFBLElBRVEsb0JBQ04sU0FDQSxTQUNBLEtBQ0EsTUFDQSxPQUNNO0FBQ04sWUFBTSxRQUFRLFNBQVMsTUFBTSxJQUFJO0FBQ2pDLGVBQVMsSUFBSSxHQUFHLElBQUksT0FBTyxLQUFLO0FBQzlCLGNBQU0sSUFBSSxLQUFLLGFBQWE7QUFDNUIsWUFBSSxDQUFDLEVBQUc7QUFDUixjQUFNLE9BQU8sSUFBSSxLQUFLLElBQUksR0FBRyxRQUFRLENBQUM7QUFFdEMsY0FBTSxRQUFRLGVBQUFBLFFBQU8sS0FBSyxPQUFPLEtBQUssS0FBSyxNQUFNLENBQUMsS0FBSyxLQUFLLE1BQU0sSUFBSTtBQUN0RSxjQUFNLElBQUksS0FBSyxPQUFPO0FBQ3RCLGNBQU0sS0FBSyxVQUFVLEtBQUssSUFBSSxLQUFLLElBQUksSUFBSTtBQUMzQyxjQUFNLEtBQUssVUFBVSxLQUFLLElBQUksS0FBSyxJQUFJO0FBRXZDLFVBQUUsU0FBUztBQUNYLFVBQUUsS0FBSyxNQUFNLGVBQUFBLFFBQU8sS0FBSyxhQUFhLElBQUksR0FBRztBQUM3QyxVQUFFLEtBQUssZUFBQUEsUUFBTyxLQUFLLGFBQWEsTUFBTSxJQUFJLElBQUksUUFBUTtBQUN0RCxVQUFFLFVBQVU7QUFDWixVQUFFLE9BQU87QUFDVCxVQUFFLFVBQVUsT0FBTyxPQUFPO0FBQzFCLFVBQUUsYUFBYSxPQUFPLFFBQVE7QUFDOUIsVUFBRSxPQUFPLFdBQVcsV0FBVztBQUMvQixVQUFFLE9BQU8sUUFBUSxJQUFJO0FBQ3JCLFVBQUUsT0FBTyxZQUFZLElBQUksRUFBRTtBQUMzQixVQUFFLE9BQU8sU0FBUyxFQUFFLFVBQVU7QUFDOUIsVUFBRSxPQUFPLFNBQVMsSUFBSTtBQUN0QixVQUFFLE9BQU8sV0FBVyxJQUFJO0FBQUEsTUFDMUI7QUFBQSxJQUNGO0FBQUEsSUFFUSxnQkFBZ0IsSUFBa0I7QUFDeEMsVUFBSSxLQUFLLGlCQUFpQixHQUFHO0FBQzNCLGFBQUssaUJBQWlCLEtBQUssSUFBSSxHQUFHLEtBQUssaUJBQWlCLEVBQUU7QUFDMUQsY0FBTSxJQUFJLElBQUksS0FBSyxpQkFBaUIsS0FBSyxJQUFJLEtBQUssbUJBQW1CLElBQUk7QUFDekUsWUFBSSxLQUFLLGtCQUFrQixTQUFTO0FBQ2xDLGdCQUFNLFVBQVUsS0FBSyxJQUFJLE1BQU0sSUFBSTtBQUNuQyxlQUFLLHFCQUFxQjtBQUFBLFlBQ3hCLEtBQUssa0JBQWtCLFVBQVU7QUFBQSxZQUNqQyxLQUFLLGtCQUFrQixVQUFVO0FBQUEsVUFDbkM7QUFDQSxlQUFLLHFCQUFxQixZQUFZLGVBQUFBLFFBQU8sS0FBSyxPQUFPLE1BQU0sT0FBTyxPQUFPLENBQUM7QUFDOUUsZUFBSyxxQkFBcUI7QUFBQSxZQUN4QixLQUFLLHFCQUFxQixlQUFBQSxRQUFPLEtBQUssT0FBTyxNQUFNLE1BQU0sT0FBTztBQUFBLFVBQ2xFO0FBQ0EsZ0JBQU0sUUFBUSxJQUFJLE1BQU0sZUFBQUEsUUFBTyxLQUFLLE9BQU8sTUFBTSxNQUFNLElBQUksR0FBRyxLQUFLLEtBQUssSUFBSSxPQUFPLE9BQU87QUFDMUYsZUFBSyxxQkFBcUIsU0FBUyxLQUFLLElBQUksR0FBRyxLQUFLLENBQUM7QUFBQSxRQUN2RCxPQUFPO0FBQ0wsZUFBSyxxQkFBcUIsU0FBUyxJQUFJLENBQUM7QUFBQSxRQUMxQztBQUNBLFlBQUksS0FBSyxrQkFBa0IsR0FBRztBQUM1QixlQUFLLHFCQUFxQixXQUFXLEtBQUs7QUFBQSxRQUM1QztBQUFBLE1BQ0Y7QUFDQSxVQUFJLEtBQUssY0FBYyxHQUFHO0FBQ3hCLGFBQUssY0FBYyxLQUFLLElBQUksR0FBRyxLQUFLLGNBQWMsRUFBRTtBQUNwRCxjQUFNLElBQUksSUFBSSxLQUFLLGNBQWMsS0FBSyxJQUFJLEtBQUssZ0JBQWdCLElBQUk7QUFDbkUsWUFBSSxLQUFLLGVBQWUsU0FBUztBQUMvQixnQkFBTSxVQUFVLEtBQUssSUFBSSxNQUFNLElBQUk7QUFDbkMsZUFBSyxrQkFBa0I7QUFBQSxZQUNyQixLQUFLLGVBQWUsVUFBVTtBQUFBLFlBQzlCLEtBQUssZUFBZSxVQUFVO0FBQUEsVUFDaEM7QUFDQSxlQUFLLGtCQUFrQixZQUFZLGVBQUFBLFFBQU8sS0FBSyxPQUFPLE9BQU8sTUFBTSxPQUFPLENBQUM7QUFDM0UsZUFBSyxrQkFBa0I7QUFBQSxZQUNyQixLQUFLLGtCQUFrQixlQUFBQSxRQUFPLEtBQUssT0FBTyxNQUFNLE1BQU0sT0FBTztBQUFBLFVBQy9EO0FBQ0EsZ0JBQU0sUUFBUSxJQUFJLE1BQU0sZUFBQUEsUUFBTyxLQUFLLE9BQU8sTUFBTSxNQUFNLElBQUksR0FBRyxLQUFLLEtBQUssSUFBSSxPQUFPLE9BQU87QUFDMUYsZUFBSyxrQkFBa0IsU0FBUyxLQUFLLElBQUksR0FBRyxLQUFLLENBQUM7QUFBQSxRQUNwRCxPQUFPO0FBQ0wsZUFBSyxrQkFBa0IsU0FBUyxJQUFJLENBQUM7QUFBQSxRQUN2QztBQUNBLFlBQUksS0FBSyxlQUFlLEdBQUc7QUFDekIsZUFBSyxrQkFBa0IsV0FBVyxLQUFLO0FBQUEsUUFDekM7QUFBQSxNQUNGO0FBQUEsSUFDRjtBQUFBLElBRVEsaUJBQXVCO0FBQzdCLFlBQU0sVUFBVSxLQUFLLG9CQUFvQjtBQUV6QyxZQUFNLFVBQVUsS0FBSyxXQUFXLFVBQVUsS0FBSztBQUMvQyxZQUFNLFVBQVUsWUFBWSxVQUFVLEtBQUs7QUFDM0MsWUFBTSxXQUFXLFVBQVUsTUFBTTtBQUNqQyxZQUFNLEtBQUssS0FBSyxRQUFRO0FBQ3hCLFlBQU0sS0FBSyxLQUFLLFFBQVE7QUFDeEIsWUFBTSxPQUFPLEtBQUssTUFBTSxJQUFJLEVBQUU7QUFFOUIsVUFBSSxPQUFPLFNBQVU7QUFFckIsV0FBSyxxQkFBcUI7QUFDMUIsWUFBTSxRQUFRLEtBQUs7QUFDbkIsWUFBTSxjQUFjLFNBQVM7QUFDN0IsWUFBTSxZQUFZLFNBQVM7QUFDM0IsWUFBTSxZQUFZLFVBQ2QsT0FBTyxLQUNQLE9BQU8sTUFBTSxLQUFLLFFBQVEsV0FBVztBQUN6QyxZQUFNLFVBQXNCLGFBQWEsY0FBYyxZQUFZO0FBRW5FLFdBQUssU0FBUztBQUNkLFdBQUssaUJBQWlCO0FBQ3RCLFdBQUssY0FBYyxlQUFnQixhQUFhO0FBQ2hELFdBQUssY0FBYyxDQUFDLFlBQVksYUFBYTtBQUM3QyxXQUFLLFlBQVk7QUFFakIsWUFBTSxhQUFhLEtBQUssSUFBSSxLQUFLLFFBQVEsSUFBSSxHQUFHO0FBQ2hELFlBQU0sb0JBQW9CLGFBQWE7QUFDdkMsWUFBTSxjQUFjLFdBQVc7QUFDL0IsWUFBTSxlQUFlLFdBQVc7QUFFaEMsVUFBSSxTQUFTO0FBRVgsY0FBTSxVQUFvQyxZQUN0QyxLQUFLLFFBQVEsb0JBQ1gsVUFDQSxTQUNGLEtBQUssT0FBTyxJQUFJLE9BQ2QsVUFDQSxLQUFLLE9BQU8sSUFBSSxPQUNkLFFBQ0E7QUFDUixjQUFNLGFBQWEsS0FBSyxlQUFlLE9BQU8sT0FBTztBQUVyRCxhQUFLLGtCQUFrQixjQUNuQixPQUNBLGVBQUFBLFFBQU8sS0FBSyxPQUFPLE1BQU0sTUFBTSxLQUFLO0FBQ3hDLGFBQUssZUFDSCxZQUFZLFVBQ1IsZUFBQUEsUUFBTyxLQUFLLE9BQU8sTUFBTSxNQUFNLEtBQUssSUFDcEMsWUFBWSxRQUNWLGVBQUFBLFFBQU8sS0FBSyxPQUFPLE1BQU0sTUFBTSxLQUFLLElBQ3BDLGVBQUFBLFFBQU8sS0FBSyxPQUFPLE1BQU0sTUFBTSxLQUFLO0FBQzVDLGNBQU0sYUFDSixZQUFZLFVBQ1IsZUFBQUEsUUFBTyxLQUFLLE9BQU8sTUFBTSxNQUFNLEtBQUssSUFDcEMsY0FDRSxPQUNBLGVBQUFBLFFBQU8sS0FBSyxPQUFPLEtBQU0sTUFBTSxLQUFLO0FBQzVDLGNBQU0sYUFBYSxlQUFBQSxRQUFPLEtBQUssTUFBTSxhQUFhLGFBQWEsTUFBUSxNQUFNLElBQUk7QUFDakYsY0FBTSxNQUFNLEtBQUs7QUFBQSxVQUNmLEtBQUs7QUFBQSxVQUNMLEtBQUs7QUFBQSxVQUNMO0FBQUEsVUFDQTtBQUFBLFVBQ0E7QUFBQSxVQUNBLEtBQUs7QUFBQSxVQUNMLEtBQUs7QUFBQSxRQUNQO0FBRUEsYUFBSyxTQUFTLElBQUk7QUFDbEIsYUFBSyxTQUFTLElBQUk7QUFFbEIsWUFBSSxhQUFhO0FBQ2YsZUFBSyxlQUFlO0FBQ3BCLGVBQUssZ0JBQWdCO0FBQ3JCLGVBQUssYUFBYTtBQUNsQixlQUFLLGlCQUFpQjtBQUN0QixlQUFLLGtCQUFrQixLQUFLLE9BQU8sS0FBSyxPQUFPLFNBQVUsS0FBSyxJQUFJO0FBQ2xFLGVBQUssaUJBQWlCLEtBQUssT0FBTyxLQUFLLE9BQU8sS0FBSyxRQUFRLEtBQUssUUFBUSxTQUFVLENBQUM7QUFDbkYsZUFBSyxhQUFhLEtBQUssT0FBTyxLQUFLLFFBQVEsSUFBSSxvREFBWSxXQUFXLEVBQUU7QUFBQSxRQUMxRSxXQUFXLFdBQVc7QUFDcEIsZUFBSyxlQUFlO0FBQ3BCLGVBQUssZ0JBQWdCO0FBQ3JCLGVBQUssYUFBYTtBQUNsQixlQUFLLGlCQUFpQjtBQUN0QixlQUFLLGtCQUFrQixLQUFLLE9BQU8sS0FBSyxPQUFPLFVBQVUsTUFBTSxLQUFLO0FBQ3BFLGVBQUssaUJBQWlCLEtBQUssT0FBTyxLQUFLLE9BQU8sS0FBSyxRQUFRLEtBQUssUUFBUSxVQUFVLENBQUM7QUFDbkYsZUFBSyxhQUFhLEtBQUssT0FBTyxLQUFLLFFBQVEsSUFBSSw0QkFBUSxXQUFXLEVBQUU7QUFBQSxRQUN0RSxPQUFPO0FBQ0wsZUFBSyxhQUFhLEtBQUssT0FBTyxLQUFLLFFBQVEsSUFBSSx3Q0FBVSxXQUFXLEVBQUU7QUFBQSxRQUN4RTtBQUFBLE1BQ0YsV0FBVyxhQUFhO0FBRXRCLGNBQU0sYUFDSixLQUFLLFFBQVEsb0JBQ1QsZUFBQUEsUUFBTyxLQUFLLFFBQVEsWUFBWSxJQUFJLFlBQVksR0FBRyxJQUNuRCxlQUFBQSxRQUFPLEtBQUssUUFBUSxZQUFZLEtBQUssWUFBWSxFQUFFO0FBQ3pELGFBQUssa0JBQWtCO0FBQ3ZCLGFBQUssZUFBZTtBQUNwQixjQUFNLGFBQWEsZUFBQUEsUUFBTyxLQUFLLE1BQU0sT0FBTyxhQUFhLE1BQVEsTUFBTSxJQUFJO0FBQzNFLGNBQU0sTUFBTSxLQUFLO0FBQUEsVUFDZixLQUFLO0FBQUEsVUFDTCxLQUFLO0FBQUEsVUFDTDtBQUFBLFVBQ0EsV0FBVztBQUFBLFVBQ1g7QUFBQSxVQUNBLEtBQUs7QUFBQSxVQUNMLEtBQUs7QUFBQSxRQUNQO0FBQ0EsYUFBSyxTQUFTLEtBQUssSUFBSSxJQUFJLElBQUksSUFBSTtBQUNuQyxhQUFLLFNBQVMsZUFBQUEsUUFBTyxLQUFLLE1BQU0sSUFBSSxJQUFJLE1BQU0sRUFBRTtBQUNoRCxhQUFLLGVBQWU7QUFDcEIsYUFBSyxnQkFBZ0I7QUFDckIsYUFBSyxhQUFhO0FBQ2xCLGFBQUssaUJBQWlCO0FBQ3RCLGFBQUssa0JBQWtCLEtBQUssT0FBTyxLQUFLLE9BQU8sVUFBVSxLQUFLLElBQUk7QUFDbEUsYUFBSyxpQkFBaUIsS0FBSyxPQUFPLEtBQUssT0FBTyxLQUFLLFFBQVEsS0FBSyxRQUFRLFVBQVUsRUFBRTtBQUNwRixhQUFLLGFBQWEsS0FBSyxPQUFPLEtBQUssUUFBUSxJQUFJLHdDQUFVLFdBQVcsRUFBRTtBQUFBLE1BQ3hFLFdBQVcsYUFBYSxXQUFXO0FBRWpDLGNBQU0sWUFDSixLQUFLLFFBQVEsb0JBQ1QsS0FBSyxPQUFPLElBQUksT0FDZCxVQUNBLFNBQ0YsS0FBSyxPQUFPLElBQUksT0FDZCxVQUNBO0FBQ1IsY0FBTSxhQUFhLEtBQUssZUFBZSxPQUFPLFNBQVM7QUFDdkQsYUFBSyxrQkFDSCxjQUFjLFVBQ1YsZUFBQUEsUUFBTyxLQUFLLE9BQU8sTUFBTSxNQUFNLEtBQUssSUFDcEMsWUFDRSxlQUFBQSxRQUFPLEtBQUssT0FBTyxNQUFNLE1BQU0sS0FBSyxJQUNwQztBQUNSLGFBQUssZUFDSCxjQUFjLFVBQ1YsZUFBQUEsUUFBTyxLQUFLLE9BQU8sTUFBTSxNQUFNLEtBQUssSUFDcEMsWUFDRSxlQUFBQSxRQUFPLEtBQUssT0FBTyxNQUFNLE1BQU0sS0FBSyxJQUNwQztBQUNSLGNBQU0sYUFDSixjQUFjLFVBQ1YsZUFBQUEsUUFBTyxLQUFLLE9BQU8sTUFBTSxNQUFNLEtBQUssSUFDcEMsWUFDRSxlQUFBQSxRQUFPLEtBQUssT0FBTyxNQUFNLE1BQU0sS0FBSyxJQUNwQztBQUNSLGNBQU0sYUFBYSxlQUFBQSxRQUFPLEtBQUssTUFBTSxhQUFhLGFBQWEsTUFBUSxNQUFNLElBQUk7QUFDakYsY0FBTSxNQUFNLEtBQUs7QUFBQSxVQUNmLEtBQUs7QUFBQSxVQUNMLEtBQUs7QUFBQSxVQUNMO0FBQUEsVUFDQSxjQUFjLFVBQVUsY0FBYztBQUFBLFVBQ3RDO0FBQUEsVUFDQSxLQUFLO0FBQUEsVUFDTCxLQUFLO0FBQUEsUUFDUDtBQUNBLGFBQUssU0FBUyxJQUFJO0FBQ2xCLGFBQUssU0FBUyxJQUFJO0FBQ2xCLGFBQUssZUFBZSxPQUFPLFFBQVE7QUFDbkMsYUFBSyxnQkFBZ0I7QUFDckIsYUFBSyxhQUFhO0FBQ2xCLGFBQUssaUJBQWlCLE1BQU0sUUFBUTtBQUNwQyxhQUFLLGtCQUFrQixLQUFLLE9BQU8sS0FBSyxPQUFPLFVBQVUsT0FBTyxRQUFRLE1BQU0sU0FBUztBQUN2RixhQUFLLGlCQUFpQixLQUFLLE9BQU8sS0FBSyxPQUFPLEtBQUssUUFBUSxLQUFLLFFBQVEsVUFBVSxZQUFZLElBQUksQ0FBQztBQUNuRyxhQUFLO0FBQUEsVUFDSCxLQUFLO0FBQUEsVUFDTCxLQUFLLFFBQVE7QUFBQSxVQUNiLFlBQVksdUJBQVE7QUFBQSxVQUNwQjtBQUFBLFVBQ0E7QUFBQSxRQUNGO0FBQUEsTUFDRixPQUFPO0FBRUwsY0FBTSxjQUFjLEtBQUssVUFBVSxnQkFBZ0IsTUFBTSxLQUFLLE9BQU8sYUFBYSxLQUFLLE9BQU87QUFDOUYsY0FBTSxPQUFPLEtBQUssT0FBTztBQUN6QixjQUFNLE9BQ0osT0FBTyxjQUFjLFVBQVUsT0FBTyxjQUFjLE9BQU8sUUFBUTtBQUNyRSxjQUFNLGFBQWEsS0FBSyxlQUFlLE9BQU8sSUFBSTtBQUNsRCxhQUFLLGtCQUFrQixTQUFTLFVBQVUsT0FBTyxTQUFTLFFBQVEsT0FBTztBQUN6RSxhQUFLLGVBQWUsU0FBUyxVQUFVLE9BQU8sU0FBUyxRQUFRLE9BQU87QUFDdEUsY0FBTSxhQUFhLFNBQVMsVUFBVSxPQUFPLFNBQVMsUUFBUSxPQUFPO0FBQ3JFLGNBQU0sYUFBYSxlQUFBQSxRQUFPLEtBQUssTUFBTSxhQUFhLGFBQWEsTUFBUSxNQUFNLEdBQUk7QUFDakYsY0FBTSxNQUFNLEtBQUs7QUFBQSxVQUNmLEtBQUs7QUFBQSxVQUNMLEtBQUs7QUFBQSxVQUNMO0FBQUEsVUFDQTtBQUFBLFVBQ0E7QUFBQSxVQUNBLEtBQUs7QUFBQSxVQUNMLEtBQUs7QUFBQSxRQUNQO0FBQ0EsYUFBSyxTQUFTLElBQUk7QUFDbEIsYUFBSyxTQUFTLElBQUk7QUFDbEIsYUFBSyxhQUFhLEtBQUssT0FBTyxLQUFLLFFBQVEsSUFBSSw0QkFBUSxXQUFXLEVBQUU7QUFBQSxNQUN0RTtBQUVBLFdBQUssb0JBQW9CO0FBQ3pCLFdBQUssTUFBTSxRQUFRLFNBQVMsS0FBSztBQUNqQyxXQUFLLGNBQWMsS0FBSyxPQUFPLEtBQUssT0FBTyxZQUFZLFdBQVcsV0FBVztBQUM3RSxXQUFLLGVBQWU7QUFDcEIsV0FBSyxjQUFjO0FBRW5CLFVBQUksVUFBVSxTQUFTO0FBQ3JCLGtCQUFVLFFBQVEsY0FBYyxLQUFLLFlBQVksWUFBWSxLQUFLLEVBQUU7QUFBQSxNQUN0RTtBQUFBLElBQ0Y7QUFBQSxJQUVRLGdCQUFzQjtBQUM1QixVQUFJLEtBQUssVUFBVSxJQUFJO0FBQ3JCLGFBQUssYUFBYTtBQUNsQjtBQUFBLE1BQ0Y7QUFFQSxZQUFNLE1BQU0sbUJBQW1CLEtBQUssVUFBVTtBQUM5QyxZQUFNLElBQUksZUFBZSxLQUFLO0FBQzlCLFlBQU0sSUFBSSxrQkFBa0IsS0FBSztBQUdqQyxVQUFJLE9BQU8sS0FBSztBQUNoQixVQUFJLE9BQU8sS0FBSztBQUNoQixVQUFJLFFBQVEsS0FBSztBQUNqQixVQUFJLFFBQVEsS0FBSztBQUNqQixZQUFNLE9BQU8sSUFBSTtBQUNqQixlQUFTLElBQUksR0FBRyxJQUFJLEtBQUssS0FBSztBQUM1QixpQkFBUyxLQUFLLElBQUksR0FBRyxJQUFJLElBQUksSUFBSTtBQUNqQyxpQkFBUyxJQUFJO0FBQ2IsZ0JBQVEsUUFBUTtBQUNoQixnQkFBUSxRQUFRO0FBQ2hCLFlBQUksUUFBUSxLQUFLLFFBQVEsV0FBVyxJQUFJO0FBQ3RDO0FBQUEsUUFDRjtBQUNBLFlBQUksUUFBUSxZQUFZLE1BQU0sUUFBUSxXQUFXLEtBQUs7QUFDcEQ7QUFBQSxRQUNGO0FBQUEsTUFDRjtBQUVBLFlBQU0sY0FBYyxLQUFLLFFBQVEsS0FBSztBQUN0QyxZQUFNLGFBQWEsS0FBSyxjQUFjLE9BQU87QUFDN0MsWUFBTSxhQUFhLEtBQUssY0FBYyxJQUFJLGlCQUFpQjtBQUMzRCxZQUFNLFdBQVcsS0FBSyxZQUFZLElBQUksZUFBZTtBQUNyRCxZQUFNLGVBQWUsS0FBSyxRQUFRO0FBRWxDLFlBQU0sYUFBYSxlQUFBQSxRQUFPLEtBQUs7QUFBQSxRQUM3QixJQUFJLGlCQUFpQixhQUFhLFdBQVcsYUFBYSxlQUFlO0FBQUEsUUFDekU7QUFBQSxRQUNBO0FBQUEsTUFDRjtBQUVBLFlBQU0sYUFBYSxLQUFLLGVBQWUsU0FBUyxLQUFLO0FBQ3JELFdBQUssY0FDSCxLQUFLLE9BQU8sSUFBSSxhQUNaLEtBQUssT0FBTyxJQUFJLE1BQ2QsQ0FBQyxhQUNELGFBQ0YsZUFBQUEsUUFBTyxLQUFLLFFBQVEsQ0FBQyxJQUFJLFdBQVcsSUFBSSxTQUFTO0FBRXZELFlBQU0sY0FBYyxLQUFLLGNBQWMsT0FBTyxNQUFNLEtBQUssWUFBWSxPQUFPO0FBQzVFLFdBQUssbUJBQ0gsZUFBQUEsUUFBTyxLQUFLLGFBQWEsSUFBSSxhQUFhLElBQUksV0FBVyxJQUN6RCxhQUNBLEtBQUssSUFBSSxLQUFLLFFBQVEsTUFBTyxJQUFJO0FBRW5DLFdBQUssYUFBYSxlQUFBQSxRQUFPLEtBQUssTUFBTSxPQUFPLEtBQUssS0FBSyxhQUFhLFdBQVcsU0FBUztBQUFBLElBQ3hGO0FBQUEsSUFFUSxZQUFZLElBQWtCO0FBQ3BDLFlBQU0sTUFBTSxtQkFBbUIsS0FBSyxVQUFVO0FBQzlDLFVBQUksS0FBSyxtQkFBbUIsR0FBRztBQUM3QixhQUFLLG1CQUFtQixLQUFLLElBQUksR0FBRyxLQUFLLG1CQUFtQixFQUFFO0FBQUEsTUFDaEU7QUFFQSxZQUFNLFdBQ0osS0FBSyxjQUFjLEtBQUssbUJBQW1CLFlBQVksS0FBSyxvQkFBb0IsSUFDNUUsS0FBSyxhQUNMO0FBRU4sWUFBTSxXQUFXLElBQUksZ0JBQWdCLEtBQUssUUFBUSxLQUFLLElBQUk7QUFDM0QsWUFBTSxRQUFRLEtBQUs7QUFDbkIsWUFBTSxPQUFPLFdBQVcsS0FBSztBQUM3QixVQUFJLEtBQUssSUFBSSxJQUFJLElBQUksR0FBRztBQUN0QixhQUFLLFFBQVEsS0FBSyxLQUFLLElBQUksSUFBSSxLQUFLLElBQUksS0FBSyxJQUFJLElBQUksR0FBRyxXQUFXLEVBQUU7QUFBQSxNQUN2RTtBQUNBLFdBQUssT0FBTyxlQUFBQSxRQUFPLEtBQUssTUFBTSxLQUFLLE1BQU0sV0FBVyxTQUFTO0FBQzdELFdBQUssWUFBWSxLQUFLO0FBQ3RCLFdBQUssU0FBUyxLQUFLLE9BQU8sU0FBUyxLQUFLLElBQUksSUFBSSxJQUFLO0FBRXJELFdBQUssZUFBZSxLQUFLLElBQUksR0FBRyxLQUFLLGVBQWUsRUFBRTtBQUN0RCxZQUFNLGNBQWMsS0FBSyxJQUFJLEtBQUssS0FBSztBQUN2QyxZQUFNLGNBQWMsS0FBSyxZQUFZLEtBQUssUUFBUTtBQUNsRCxXQUFLLGVBQWUsY0FBYyxRQUFRLEtBQUssZ0JBQWdCLEdBQUc7QUFDaEUsYUFBSyxlQUFlLGNBQWMsT0FBTztBQUN6QyxhQUFLLGNBQWMsS0FBSyxNQUFNLFdBQVcsR0FBRyxDQUFDLEtBQUssS0FBSyxLQUFLLEtBQUssQ0FBQztBQUFBLE1BQ3BFO0FBRUEsVUFBSSxLQUFLLGNBQWMsS0FBSyxtQkFBbUIsWUFBWSxLQUFLLG9CQUFvQixHQUFHO0FBQ3JGLGNBQU0sVUFBVSxLQUFLLE9BQU87QUFDNUIsY0FBTSxVQUFVLFdBQVc7QUFDM0IsY0FBTSxPQUFPLEtBQUssTUFBTSxLQUFLLFFBQVEsU0FBUyxLQUFLLFFBQVEsT0FBTztBQUVsRSxZQUFJLE9BQU8sT0FBTyxLQUFLLFNBQVMsTUFBTTtBQUNwQyxnQkFBTSxXQUNKLEtBQUssUUFBUSxXQUFXLE1BQ3ZCLEtBQUssUUFBUSxhQUFhLE9BQU8sS0FBSyxPQUFPLElBQUk7QUFDcEQsZUFBSyxlQUFlLFdBQVcsVUFBVTtBQUN6QyxlQUFLLG1CQUFtQixXQUFXLE9BQU87QUFDMUMsZUFBSyxnQkFBZ0IsS0FBSztBQUMxQixlQUFLLGlCQUFpQixXQUFXLE9BQU87QUFDeEMsZUFBSyxtQkFBbUIsS0FBSyxlQUFlLFNBQVMsT0FBTztBQUM1RCxlQUFLLGtCQUFrQjtBQUN2QixlQUFLLE1BQU0sVUFBVSxLQUFLLGNBQWMsQ0FBQztBQUN6QyxlQUFLLGFBQWEsT0FBTyxLQUFLLGNBQWMsQ0FBQztBQUFBLFFBQy9DO0FBQUEsTUFDRjtBQUFBLElBQ0Y7QUFBQSxJQUVRLGVBQWUsSUFBa0I7QUFDdkMsWUFBTSxNQUFNLG1CQUFtQixLQUFLLFVBQVU7QUFDOUMsVUFBSSxLQUFLLGdCQUFnQixHQUFHO0FBQzFCLGFBQUssZ0JBQWdCLEtBQUssSUFBSSxHQUFHLEtBQUssZ0JBQWdCLEVBQUU7QUFBQSxNQUMxRDtBQUNBLFVBQUksS0FBSyxpQkFBaUIsR0FBRztBQUMzQixhQUFLLGlCQUFpQixLQUFLLElBQUksR0FBRyxLQUFLLGlCQUFpQixFQUFFO0FBQzFELFlBQUksQ0FBQyxLQUFLLG1CQUFtQixLQUFLLGNBQWMsS0FBSyxtQkFBbUIsVUFBVTtBQUNoRixnQkFBTSxVQUFVLEtBQUssaUJBQWlCO0FBQ3RDLGdCQUFNLFVBQVUsS0FBSyxRQUFRLFVBQVUsS0FBSztBQUM1QyxnQkFBTSxVQUFVLFlBQVksVUFBVSxLQUFLO0FBQzNDLGdCQUFNLE9BQU8sS0FBSyxNQUFNLEtBQUssUUFBUSxTQUFTLEtBQUssUUFBUSxPQUFPO0FBQ2xFLGNBQUksUUFBUSxVQUFVLE1BQU0sTUFBTTtBQUNoQyxpQkFBSyxrQkFBa0I7QUFDdkIsa0JBQU0sWUFBWSxDQUFDLFdBQVcsT0FBTyxNQUFNLEtBQUssT0FBTyxJQUFJLElBQUk7QUFDL0QsaUJBQUssU0FBUztBQUNkLGlCQUFLLGlCQUFpQjtBQUN0QixpQkFBSyxjQUFjO0FBQ25CLGlCQUFLLGNBQWM7QUFDbkIsaUJBQUssWUFBWTtBQUVqQixrQkFBTSxhQUFhLGdCQUFnQjtBQUNuQyxnQkFBSTtBQUNKLGdCQUFJLEtBQUssZUFBZSxVQUFVLFdBQVc7QUFDM0MscUJBQU8sS0FBSyxVQUFVLGFBQWEsVUFBVTtBQUFBLFlBQy9DLFdBQVcsS0FBSyxlQUFlLFFBQVE7QUFDckMsb0JBQU0sT0FBTyxLQUFLLE9BQU87QUFDekIscUJBQU8sT0FBTyxPQUFPLFVBQVUsT0FBTyxPQUFPLFFBQVE7QUFBQSxZQUN2RCxPQUFPO0FBRUwsb0JBQU0sY0FBYyxLQUFLLFVBQVUsZ0JBQWdCLEtBQUssT0FBTztBQUMvRCxvQkFBTSxPQUFPLEtBQUssT0FBTztBQUN6QixxQkFBTyxPQUFPLGNBQWMsVUFBVSxPQUFPLGNBQWMsT0FBTyxRQUFRO0FBQUEsWUFDNUU7QUFFQSxrQkFBTSxnQkFBZ0IsS0FBSyxlQUFlLFVBQVUsSUFBSTtBQUN4RCxrQkFBTSxjQUFjLFdBQVc7QUFDL0Isa0JBQU0sZUFBZSxXQUFXO0FBRWhDLGdCQUFJLFNBQVM7QUFFWCxtQkFBSyxrQkFBa0IsU0FBUyxVQUFVLE1BQU87QUFDakQsbUJBQUssZUFBZSxTQUFTLFVBQVUsT0FBTyxTQUFTLFFBQVEsT0FBTztBQUN0RSxvQkFBTSxhQUFhLEtBQUssSUFBSSxLQUFLLFFBQVEsR0FBRyxFQUFFO0FBQzlDLG9CQUFNLGFBQWEsZUFBQUEsUUFBTyxLQUFLO0FBQUEsaUJBQzVCLFNBQVMsVUFBVSxPQUFPLFFBQVEsSUFBSSxtQkFBbUIsYUFBYTtBQUFBLGdCQUN2RTtBQUFBLGdCQUNBO0FBQUEsY0FDRjtBQUNBLG9CQUFNLE1BQU0sS0FBSztBQUFBLGdCQUNmLEtBQUs7QUFBQSxnQkFDTCxLQUFLO0FBQUEsZ0JBQ0w7QUFBQSxnQkFDQTtBQUFBLGdCQUNBO0FBQUEsZ0JBQ0EsS0FBSztBQUFBLGdCQUNMLEtBQUs7QUFBQSxjQUNQO0FBQ0EsbUJBQUssU0FBUyxJQUFJO0FBQ2xCLG1CQUFLLFNBQVMsSUFBSTtBQUVsQixtQkFBSyxNQUFNLFFBQVEsTUFBTTtBQUN6QixtQkFBSyxjQUFjLEtBQUssT0FBTyxLQUFLLE9BQU8sT0FBTyxLQUFLO0FBQ3ZELG1CQUFLLGFBQWEsS0FBSyxPQUFPLEtBQUssUUFBUSxJQUFJLHdDQUFVLFdBQVcsRUFBRTtBQUFBLFlBQ3hFLE9BQU87QUFDTCxtQkFBSyxrQkFBa0IsWUFDbkIsU0FBUyxVQUNQLE9BQ0EsT0FDRixTQUFTLFVBQ1AsT0FDQSxTQUFTLFFBQ1AsT0FDQTtBQUNSLG1CQUFLLGVBQWUsWUFDaEIsU0FBUyxVQUNQLE9BQ0EsT0FDRixTQUFTLFVBQ1AsT0FDQSxTQUFTLFFBQ1AsT0FDQTtBQUNSLG9CQUFNLGFBQWEsS0FBSyxJQUFJLEtBQUssUUFBUSxJQUFJLEdBQUc7QUFDaEQsb0JBQU0sY0FDSCxZQUNHLFNBQVMsVUFDUCxPQUNBLE1BQ0YsU0FBUyxVQUNQLE9BQ0EsUUFBUSxJQUFJO0FBQ3BCLG9CQUFNLGFBQWEsZUFBQUEsUUFBTyxLQUFLLE1BQU0sYUFBYSxhQUFhLE1BQVEsTUFBTSxJQUFJO0FBQ2pGLG9CQUFNLE1BQU0sS0FBSztBQUFBLGdCQUNmLEtBQUs7QUFBQSxnQkFDTCxLQUFLO0FBQUEsZ0JBQ0w7QUFBQSxnQkFDQSxhQUFhLFNBQVMsVUFBVSxlQUFlO0FBQUEsZ0JBQy9DO0FBQUEsZ0JBQ0EsS0FBSztBQUFBLGdCQUNMLEtBQUs7QUFBQSxjQUNQO0FBQ0EsbUJBQUssU0FBUyxJQUFJO0FBQ2xCLG1CQUFLLFNBQVMsSUFBSTtBQUVsQixtQkFBSyxNQUFNLFFBQVEsWUFBWSxZQUFZLE1BQU07QUFDakQsbUJBQUssY0FBYyxLQUFLLE9BQU8sS0FBSyxPQUFPLFdBQVcsS0FBSztBQUMzRCxtQkFBSztBQUFBLGdCQUNILEtBQUs7QUFBQSxnQkFDTCxLQUFLLFFBQVE7QUFBQSxnQkFDYixZQUFZLHVCQUFRO0FBQUEsZ0JBQ3BCLFlBQVksWUFBWTtBQUFBLGdCQUN4QixZQUFZLEtBQUs7QUFBQSxjQUNuQjtBQUFBLFlBQ0Y7QUFDQSxpQkFBSyxlQUFlO0FBQUEsVUFDdEI7QUFBQSxRQUNGO0FBQUEsTUFDRjtBQUNBLFVBQUksS0FBSyxtQkFBbUIsR0FBRztBQUM3QixhQUFLLG1CQUFtQixLQUFLLElBQUksR0FBRyxLQUFLLG1CQUFtQixFQUFFO0FBQUEsTUFDaEU7QUFDQSxVQUFJLEtBQUssaUJBQWlCLEdBQUc7QUFDM0IsYUFBSyxpQkFBaUIsS0FBSyxJQUFJLEdBQUcsS0FBSyxpQkFBaUIsRUFBRTtBQUFBLE1BQzVEO0FBQUEsSUFDRjtBQUFBLElBRVEsV0FBVyxJQUFrQjtBQUNuQyxVQUFJLENBQUMsS0FBSyxXQUFZO0FBRXRCLFlBQU0sT0FBTyxrQkFBa0IsS0FBSztBQUNwQyxZQUFNLFVBQVUsZUFBZSxLQUFLO0FBQ3BDLFdBQUssVUFBVSxLQUFLLElBQUksR0FBRyxJQUFJLE9BQU8sRUFBRTtBQUN4QyxXQUFLLFVBQVUsVUFBVTtBQUN6QixXQUFLLFNBQVMsS0FBSyxTQUFTO0FBQzVCLFdBQUssU0FBUyxLQUFLLFNBQVM7QUFFNUIsVUFBSSxLQUFLLFFBQVEsSUFBSTtBQUNuQixhQUFLLFFBQVE7QUFDYixhQUFLLFNBQVMsS0FBSyxJQUFJLEtBQUssTUFBTSxJQUFJO0FBQUEsTUFDeEMsV0FBVyxLQUFLLFFBQVEsVUFBVSxJQUFJO0FBQ3BDLGFBQUssUUFBUSxVQUFVO0FBQ3ZCLGFBQUssU0FBUyxDQUFDLEtBQUssSUFBSSxLQUFLLE1BQU0sSUFBSTtBQUFBLE1BQ3pDO0FBRUEsWUFBTSxRQUFRLEtBQUssTUFBTSxLQUFLLFFBQVEsS0FBSyxNQUFNLElBQUksS0FBSyxLQUFLO0FBQy9ELFdBQUssV0FBVyxZQUFZLEtBQUssT0FBTyxLQUFLLEtBQUs7QUFDbEQsV0FBSyxXQUFXLFlBQVksS0FBSztBQUdqQyxZQUFNLFFBQVEsS0FBSyxNQUFNLEtBQUssUUFBUSxLQUFLLE1BQU07QUFDakQsVUFBSSxLQUFLLGVBQWUsQ0FBQyxLQUFLLGFBQWEsUUFBUSxNQUFNO0FBQ3ZELGFBQUssV0FBVyxTQUFTLE1BQU0sSUFBSTtBQUFBLE1BQ3JDLE9BQU87QUFDTCxhQUFLLFdBQVcsU0FBUyxNQUFNLElBQUk7QUFBQSxNQUNyQztBQUVBLFlBQU0sY0FBYyxlQUFBQSxRQUFPLEtBQUssT0FBTyxXQUFXLEtBQUssU0FBUyxLQUFLLEdBQUcsQ0FBQztBQUN6RSxXQUFLLFdBQVcsWUFBWSxLQUFLLE9BQU8sV0FBVyxDQUFDO0FBQ3BELFdBQUssV0FBVyxTQUFTLElBQUksY0FBYyxJQUFJO0FBQy9DLFdBQUssV0FBVyxTQUFTLE9BQU8sY0FBYyxJQUFJO0FBR2xELFVBQUksS0FBSyxlQUFnQixLQUFLLGVBQWUsUUFBUSxPQUFTLEtBQUssU0FBUyxHQUFHO0FBQzdFLGFBQUsscUJBQXFCO0FBQzFCLFlBQUksS0FBSyxxQkFBcUIsR0FBRztBQUMvQixlQUFLLG9CQUFvQixLQUFLLGNBQWMsUUFBUTtBQUNwRCxlQUFLO0FBQUEsWUFDSCxLQUFLO0FBQUEsWUFDTCxLQUFLO0FBQUEsWUFDTCxLQUFLO0FBQUEsWUFDTCxLQUFLO0FBQUEsWUFDTCxLQUFLLFlBQVksVUFBVyxLQUFLLFNBQVMsSUFBSSxXQUFXO0FBQUEsWUFDekQ7QUFBQSxVQUNGO0FBQ0EsY0FBSSxLQUFLLGVBQWUsS0FBSyxTQUFTLEdBQUc7QUFDdkMsa0JBQU0sSUFBSSxLQUFLLGFBQWE7QUFDNUIsZ0JBQUksR0FBRztBQUNMLG9CQUFNLFdBQVcsS0FBSyxTQUFTLEtBQUssS0FBSyxPQUFPLElBQUk7QUFDcEQsZ0JBQUUsU0FBUztBQUNYLGdCQUFFLEtBQUssQ0FBQyxLQUFLLFNBQVMsT0FBTyxlQUFBQSxRQUFPLEtBQUssYUFBYSxLQUFLLEVBQUU7QUFDN0QsZ0JBQUUsS0FBSyxDQUFDLEtBQUssU0FBUyxPQUFPLGVBQUFBLFFBQU8sS0FBSyxhQUFhLEtBQUssRUFBRTtBQUM3RCxnQkFBRSxVQUFVLFdBQVcsS0FBSztBQUM1QixnQkFBRSxPQUFPO0FBQ1QsZ0JBQUUsVUFBVTtBQUNaLGdCQUFFLGFBQWEsV0FBVyxPQUFPO0FBQ2pDLGdCQUFFLFdBQVcsV0FBVyxJQUFJO0FBQzVCLGdCQUFFLE9BQU8sV0FBVyxXQUFXLGNBQWMsV0FBVztBQUN4RCxnQkFBRSxPQUFPO0FBQUEsZ0JBQ1AsV0FBVyxXQUFXLEtBQUssWUFBWSxVQUFXO0FBQUEsY0FDcEQ7QUFDQSxnQkFBRSxPQUFPLFlBQVksS0FBSyxPQUFPLEtBQUssS0FBSztBQUMzQyxnQkFBRSxPQUFPLFNBQVMsRUFBRSxVQUFVO0FBQzlCLGdCQUFFLE9BQU8sU0FBUyxJQUFJO0FBQ3RCLGdCQUFFLE9BQU8sV0FBVyxJQUFJO0FBQUEsWUFDMUI7QUFBQSxVQUNGO0FBQUEsUUFDRjtBQUFBLE1BQ0Y7QUFHQSxZQUFNLFdBQVcsS0FBSyxjQUFjLGtCQUFrQixLQUFLLGVBQWUsS0FBSyxTQUFTLElBQUksS0FBSztBQUNqRyxXQUFLLGdCQUFnQixLQUFLLEVBQUUsR0FBRyxLQUFLLE9BQU8sR0FBRyxLQUFLLE9BQU8sS0FBSyxNQUFNLENBQUM7QUFDdEUsYUFBTyxLQUFLLGdCQUFnQixTQUFTLFVBQVU7QUFDN0MsYUFBSyxnQkFBZ0IsTUFBTTtBQUFBLE1BQzdCO0FBRUEsWUFBTSxZQUFZLEtBQUssY0FDbkIsS0FBSyxZQUNILFVBQ0EsV0FDRixLQUFLLFlBQ0gsVUFDQSxLQUFLLGNBQ0gsV0FDQSxLQUFLLFNBQVMsSUFDWixXQUNBO0FBQ1YsWUFBTSxNQUFNLEtBQUssZ0JBQWdCO0FBQ2pDLGVBQVMsSUFBSSxHQUFHLElBQUksaUJBQWlCLEtBQUs7QUFDeEMsY0FBTSxNQUFNLEtBQUssaUJBQWlCLENBQUM7QUFDbkMsWUFBSSxJQUFJLE1BQU0sR0FBRztBQUNmLGdCQUFNLEtBQUssS0FBSyxnQkFBZ0IsQ0FBQztBQUNqQyxnQkFBTSxLQUFLLElBQUksS0FBSztBQUNwQixjQUFJLFdBQVcsSUFBSTtBQUNuQixjQUFJLFlBQVksR0FBRyxHQUFHLEdBQUcsQ0FBQztBQUMxQixjQUFJLFFBQVEsU0FBUztBQUNyQixjQUFJLFVBQVUsS0FBSyxjQUFjLE9BQU8sS0FBSyxjQUFjLE9BQU8sUUFBUSxDQUFDO0FBQzNFLGNBQUksU0FBUyxLQUFLLEtBQUssY0FBYyxPQUFPLEtBQUssY0FBYyxPQUFPLEtBQUs7QUFBQSxRQUM3RSxPQUFPO0FBQ0wsY0FBSSxXQUFXLEtBQUs7QUFBQSxRQUN0QjtBQUFBLE1BQ0Y7QUFHQSxZQUFNLGNBQWMsS0FBSyxlQUFlLEtBQUssZ0JBQWdCLE9BQU87QUFDcEUsZUFBUyxJQUFJLEdBQUcsSUFBSSxpQkFBaUIsS0FBSztBQUN4QyxjQUFNLFFBQVEsS0FBSyxpQkFBaUIsQ0FBQztBQUNyQyxZQUFJLFlBQVk7QUFDZCxnQkFBTSxNQUFNLE1BQU0sS0FBSyxJQUFJLE1BQU0sS0FBSyxjQUFjLElBQUk7QUFDeEQsY0FBSSxPQUFPLEdBQUc7QUFDWixrQkFBTSxLQUFLLEtBQUssZ0JBQWdCLEdBQUc7QUFDbkMsa0JBQU0sT0FBTyxLQUFLLElBQUksTUFBTSxrQkFBa0I7QUFDOUMsa0JBQU0sV0FBVyxJQUFJO0FBQ3JCLGtCQUFNLFlBQVksR0FBRyxHQUFHLEdBQUcsQ0FBQztBQUM1QixrQkFBTSxZQUFZLEdBQUcsR0FBRztBQUN4QixrQkFBTSxTQUFTLFFBQVEsT0FBTyxJQUFJLEtBQUs7QUFDdkMsa0JBQU0sUUFBUSxLQUFLLFlBQVksVUFBVyxRQUFRO0FBQ2xELGtCQUFNLFNBQVMsUUFBUSxLQUFLLGNBQWMsT0FBTyxLQUFLO0FBQUEsVUFDeEQsT0FBTztBQUNMLGtCQUFNLFdBQVcsS0FBSztBQUFBLFVBQ3hCO0FBQUEsUUFDRixPQUFPO0FBQ0wsZ0JBQU0sV0FBVyxLQUFLO0FBQUEsUUFDeEI7QUFBQSxNQUNGO0FBR0EsVUFBSSxLQUFLLG1CQUFtQixTQUFTLEtBQUssUUFBUSxXQUFXLElBQUk7QUFDL0QsY0FBTSxPQUFPLEtBQUssTUFBTSxLQUFLLFNBQVMsS0FBSyxVQUFVLEtBQUssS0FBSyxTQUFTLFdBQVcsSUFBSTtBQUN2RixZQUFJLE9BQU8sS0FBSztBQUNkLGdCQUFNLFVBQVUsT0FBTyxNQUFNLEtBQUssUUFBUSxXQUFXO0FBQ3JELGVBQUssaUJBQWlCLFdBQVcsSUFBSTtBQUNyQyxlQUFLLGlCQUFpQixZQUFZLEtBQUssT0FBTyxLQUFLLEtBQUs7QUFDeEQsZUFBSyxpQkFBaUIsU0FBUyxVQUFVLE9BQU8sSUFBSTtBQUNwRCxlQUFLLGlCQUFpQixRQUFRLFVBQVUsV0FBVyxRQUFRO0FBQzNELGVBQUssaUJBQWlCLFNBQVMsVUFBVSxPQUFPLElBQUk7QUFBQSxRQUN0RCxPQUFPO0FBQ0wsZUFBSyxpQkFBaUIsV0FBVyxLQUFLO0FBQUEsUUFDeEM7QUFBQSxNQUNGLE9BQU87QUFDTCxhQUFLLGlCQUFpQixXQUFXLEtBQUs7QUFBQSxNQUN4QztBQUdBLFVBQUksS0FBSyxTQUFTLFdBQVcsSUFBSTtBQUMvQixhQUFLLFFBQVEsV0FBVztBQUN4QixhQUFLLFdBQVcsWUFBWSxLQUFLLE9BQU8sS0FBSyxLQUFLO0FBQ2xELGNBQU0sUUFBYyxLQUFLLFFBQVEsV0FBVyxXQUFXO0FBQ3ZELGFBQUssWUFBWSxLQUFLO0FBQUEsTUFDeEI7QUFBQSxJQUNGO0FBQUEsSUFFUSx1QkFBNkI7QUFDbkMsVUFBSSxLQUFLO0FBQ1QsVUFBSSxLQUFLO0FBQ1QsVUFBSSxLQUFLO0FBQ1QsVUFBSSxNQUFNO0FBRVYsVUFBSSxLQUFLLG9CQUFvQixHQUFHO0FBQzlCLGFBQUssaUJBQWlCLEtBQUssY0FBYyxnQkFBZ0IsQ0FBQztBQUMxRCxhQUFLLGFBQWEsVUFBVTtBQUFBLE1BQzlCLFdBQVcsS0FBSyxtQkFBbUIsR0FBRztBQUNwQyxhQUFLLGFBQWEsVUFBVTtBQUM1QixjQUFNLElBQUksSUFBSSxLQUFLLG1CQUFtQixLQUFLLElBQUksS0FBSyxxQkFBcUIsSUFBSTtBQUM3RSxZQUFJLEtBQUssb0JBQW9CLFNBQVM7QUFJcEMsY0FBSSxJQUFJLE1BQU07QUFDWixrQkFBTSxJQUFJLElBQUk7QUFDZCxpQkFBSyxpQkFBaUIsS0FBSyxjQUFjLHNCQUFzQixDQUFDO0FBQ2hFLGlCQUFLLFlBQVksSUFBSSxLQUFLO0FBQzFCLGtCQUFNLFFBQVEsSUFBSTtBQUNsQixpQkFBSyxRQUFRLElBQUksS0FBSztBQUN0QixpQkFBSyxRQUFRLElBQUksS0FBSztBQUFBLFVBQ3hCLE9BQU87QUFDTCxrQkFBTSxLQUFLLElBQUksUUFBUTtBQUN2QixpQkFBSyxpQkFBaUIsS0FBSyxjQUFjLHNCQUFzQixDQUFDO0FBQ2hFLGtCQUFNLE9BQU8sS0FBSyxJQUFJLEtBQUssSUFBSSxHQUFHLElBQUksSUFBSSxJQUFJLEtBQUssRUFBRTtBQUNyRCxpQkFBSyxXQUFXLFFBQVEsS0FBSyxLQUFLLG1CQUFtQjtBQUNyRCxrQkFBTSxlQUFBQSxRQUFPLEtBQUssT0FBTyxNQUFNLE9BQU8sS0FBSyxJQUFJLEdBQUcsSUFBSSxHQUFHLENBQUMsS0FBSyxJQUFJLElBQUk7QUFDdkUsaUJBQUssT0FBTyxPQUFPO0FBQ25CLGlCQUFLLE9BQU8sUUFBUSxRQUFRLEtBQUssbUJBQW1CO0FBQUEsVUFDdEQ7QUFBQSxRQUNGLE9BQU87QUFFTCxlQUFLLGlCQUFpQixLQUFLLGNBQWMsZ0JBQWdCLENBQUM7QUFDMUQsZ0JBQU0sUUFBUSxLQUFLLElBQUksSUFBSSxLQUFLLEVBQUU7QUFDbEMsZ0JBQU0sU0FBUyxPQUFPLEtBQUssbUJBQW1CO0FBQzlDLGVBQUssT0FBTyxRQUFRO0FBQ3BCLGVBQUssT0FBTyxRQUFRO0FBQUEsUUFDdEI7QUFBQSxNQUNGLFdBQVcsS0FBSyxjQUFjLEtBQUssY0FBYyxNQUFNO0FBRXJELGNBQU0sUUFBUSxLQUFLLGFBQWE7QUFDaEMsY0FBTSxVQUFVLEtBQUssZUFBZTtBQUNwQyxZQUFJLFNBQVM7QUFFWCxlQUFLLGlCQUFpQixLQUFLLGNBQWMsc0JBQXNCLENBQUM7QUFDaEUsZUFBSyxXQUFXLElBQUk7QUFDcEIsZUFBSyxPQUFPLFFBQVE7QUFDcEIsZUFBSyxPQUFPLFFBQVE7QUFDcEIsZ0JBQU0sT0FBTztBQUFBLFFBQ2YsT0FBTztBQUNMLGVBQUssaUJBQWlCLEtBQUssY0FBYyxnQkFBZ0IsQ0FBQztBQUMxRCxlQUFLLFdBQVcsSUFBSTtBQUNwQixlQUFLLE9BQU8sUUFBUTtBQUNwQixlQUFLLE9BQU8sUUFBUTtBQUNwQixnQkFBTSxRQUFRO0FBQUEsUUFDaEI7QUFDQSxjQUFNLFVBQVUsU0FBUyxPQUFPLEtBQUssSUFBSSxLQUFLLGNBQWMsRUFBRSxJQUFJLE1BQU07QUFDeEUsYUFBSyxhQUFhLFlBQVksS0FBSyxVQUFVLFNBQVMsRUFBRTtBQUN4RCxZQUFJLFNBQVMsTUFBTTtBQUNqQixnQkFBTSxRQUFRLEtBQUssSUFBSSxLQUFLLGNBQWMsRUFBRSxJQUFJO0FBQ2hELGVBQUssYUFBYSxRQUFRLFFBQVMsVUFBVSxXQUFXLFdBQVksUUFBUTtBQUFBLFFBQzlFLE9BQU87QUFDTCxlQUFLLGFBQWEsVUFBVTtBQUFBLFFBQzlCO0FBQ0EsYUFBSyxhQUFhLFNBQVMsSUFBSSxFQUFFO0FBQ2pDLGFBQUssYUFBYSxZQUFZLEdBQUc7QUFDakMsYUFBSyxhQUFhLFlBQVksS0FBSyxTQUFTLFdBQVcsQ0FBQztBQUN4RCxhQUFLLGNBQWM7QUFDbkI7QUFBQSxNQUNGLFdBQVcsS0FBSyxJQUFJLEtBQUssUUFBUSxJQUFJLElBQUk7QUFDdkMsYUFBSyxpQkFBaUIsS0FBSyxjQUFjLGdCQUFnQixDQUFDO0FBQzFELGFBQUssYUFBYSxVQUFVO0FBQUEsTUFDOUIsT0FBTztBQUNMLGFBQUssaUJBQWlCLEtBQUssY0FBYyxnQkFBZ0IsQ0FBQztBQUMxRCxhQUFLLGFBQWEsVUFBVTtBQUFBLE1BQzlCO0FBRUEsV0FBSyxhQUFhLFlBQVksS0FBSyxTQUFTLEVBQUU7QUFDOUMsV0FBSyxhQUFhLFNBQVMsSUFBSSxFQUFFO0FBQ2pDLFdBQUssYUFBYSxZQUFZLEdBQUc7QUFDakMsV0FBSyxhQUFhLFlBQVksS0FBSyxTQUFTLFdBQVcsQ0FBQztBQUV4RCxXQUFLLGNBQWM7QUFBQSxJQUNyQjtBQUFBLElBRVEsZ0JBQXNCO0FBQzVCLFVBQUksS0FBSztBQUNULFVBQUksS0FBSztBQUNULFVBQUksS0FBSztBQUNULFVBQUksTUFBTTtBQUVWLFVBQUksS0FBSyxpQkFBaUIsR0FBRztBQUMzQixhQUFLLGlCQUFpQixLQUFLLFdBQVcsY0FBYyxDQUFDO0FBQUEsTUFDdkQsV0FBVyxLQUFLLGdCQUFnQixHQUFHO0FBQ2pDLFlBQUksS0FBSyxpQkFBaUIsU0FBUztBQUNqQyxnQkFBTSxJQUFJLElBQUksS0FBSyxnQkFBZ0IsS0FBSyxJQUFJLEtBQUssa0JBQWtCLElBQUk7QUFDdkUsY0FBSSxJQUFJLE1BQU07QUFDWixrQkFBTSxJQUFJLElBQUk7QUFDZCxpQkFBSyxpQkFBaUIsS0FBSyxXQUFXLG9CQUFvQixDQUFDO0FBQzNELGlCQUFLLFlBQVksSUFBSSxLQUFLO0FBQzFCLGtCQUFNLFNBQVMsSUFBSTtBQUNuQixpQkFBSyxRQUFRLElBQUksS0FBSztBQUN0QixpQkFBSyxRQUFRLElBQUksS0FBSztBQUFBLFVBQ3hCLE9BQU87QUFDTCxrQkFBTSxLQUFLLElBQUksUUFBUTtBQUN2QixpQkFBSyxpQkFBaUIsS0FBSyxXQUFXLG9CQUFvQixDQUFDO0FBQzNELGtCQUFNLE9BQU8sS0FBSyxJQUFJLEtBQUssSUFBSSxHQUFHLElBQUksSUFBSSxJQUFJLEtBQUssRUFBRTtBQUNyRCxpQkFBSyxXQUFXLE9BQU87QUFDdkIsa0JBQU0sZUFBQUEsUUFBTyxLQUFLLE9BQU8sT0FBTyxNQUFNLEtBQUssSUFBSSxHQUFHLElBQUksR0FBRyxDQUFDLEtBQUssSUFBSSxJQUFJO0FBQ3ZFLGlCQUFLLE9BQU8sT0FBTztBQUNuQixpQkFBSyxPQUFPLE9BQU87QUFBQSxVQUNyQjtBQUFBLFFBQ0YsT0FBTztBQUNMLGVBQUssaUJBQWlCLEtBQUssV0FBVyxjQUFjLENBQUM7QUFBQSxRQUN2RDtBQUFBLE1BQ0YsV0FBVyxLQUFLLElBQUksS0FBSyxLQUFLLElBQUksSUFBSTtBQUNwQyxhQUFLLGlCQUFpQixLQUFLLFdBQVcsY0FBYyxDQUFDO0FBQUEsTUFDdkQsT0FBTztBQUNMLGFBQUssaUJBQWlCLEtBQUssV0FBVyxjQUFjLENBQUM7QUFBQSxNQUN2RDtBQUVBLFdBQUssVUFBVSxZQUFZLEtBQUssTUFBTSxFQUFFO0FBQ3hDLFdBQUssVUFBVSxTQUFTLElBQUksRUFBRTtBQUM5QixXQUFLLFVBQVUsWUFBWSxHQUFHO0FBQzlCLFdBQUssVUFBVSxZQUFZLEtBQUssTUFBTSxXQUFXLENBQUM7QUFDbEQsV0FBSyxxQkFBcUI7QUFBQSxJQUM1QjtBQUFBLElBRU8sWUFBWSxPQUFtQjtBQUNwQyxVQUFJLEtBQUssV0FBVyxVQUFXO0FBRS9CLFdBQUssYUFBYTtBQUNsQixXQUFLLGlCQUFpQixXQUFXLEtBQUs7QUFDdEMsV0FBSyxlQUFlO0FBQ3BCLFdBQUssYUFBYTtBQUNsQixXQUFLLE1BQU0sU0FBUztBQUNwQixXQUFLLE1BQU0sY0FBYztBQUN6QixXQUFLLGlCQUFpQixLQUFLLE9BQU8sV0FBVyxFQUFFO0FBQy9DLFdBQUssZ0JBQWdCO0FBQ3JCLFdBQUssYUFBYTtBQUNsQixXQUFLLGlCQUFpQjtBQUV0QixVQUFJLFVBQVUsVUFBVTtBQUN0QixhQUFLLFlBQVk7QUFDakIsYUFBSyxvQkFBb0I7QUFDekIsYUFBSyxpQkFBaUIsS0FBSyxjQUFjLGdCQUFnQixDQUFDO0FBQzFELGFBQUssYUFBYSxZQUFZLENBQUM7QUFDL0IsYUFBSyxhQUFhLFNBQVMsSUFBSTtBQUMvQixhQUFLLGFBQWE7QUFBQSxNQUNwQixPQUFPO0FBQ0wsYUFBSyxlQUFlO0FBQ3BCLGFBQUssaUJBQWlCO0FBQ3RCLGFBQUssaUJBQWlCLEtBQUssV0FBVyxjQUFjLENBQUM7QUFDckQsYUFBSyxVQUFVLFlBQVksQ0FBQztBQUM1QixhQUFLLFVBQVUsU0FBUyxJQUFJO0FBQzVCLGFBQUssYUFBYTtBQUFBLE1BQ3BCO0FBQ0EsV0FBSyxxQkFBcUI7QUFFMUIsWUFBTSxPQUFPLFVBQVUsV0FBVyxLQUFLLGtCQUFrQixLQUFLO0FBQzlELFlBQU0sZUFBZSxpQkFBaUIsS0FBSyxTQUFTLGlCQUFpQixNQUFNO0FBRTNFLFdBQUssZUFBZTtBQUNwQixXQUFLLGtCQUFrQjtBQUN2QixXQUFLLGVBQWU7QUFDcEIsV0FBSyxxQkFBcUI7QUFDMUIsV0FBSyxjQUFjO0FBQ25CLFdBQUsscUJBQXFCO0FBQzFCLFdBQUssd0JBQXdCO0FBRTdCLFdBQUssZUFBZTtBQUNwQixXQUFLLFVBQVUsU0FBUztBQUN4QixXQUFLLHNCQUFzQixLQUFLLE1BQU0sT0FBTyxLQUFLLE1BQU0sTUFBTTtBQUU5RCxZQUFNLFlBQVksVUFBVSxXQUFXLHVCQUFRO0FBQy9DLFdBQUssZ0JBQWdCLFFBQVEsR0FBRyxTQUFTLDJCQUFPLGFBQWEsS0FBSyxjQUFJO0FBQ3RFLFdBQUssc0JBQXNCO0FBQUEsSUFDN0I7QUFBQSxJQUVRLHdCQUE4QjtBQUNwQyxZQUFNLEtBQUssS0FBSyxNQUFNLFFBQVE7QUFDOUIsWUFBTSxLQUFLLEtBQUs7QUFDaEIsWUFBTSxjQUFjLEtBQUssS0FBSyxzQkFBc0I7QUFDcEQsWUFBTSxVQUFVLEtBQUssc0JBQXNCO0FBRzNDLFVBQUksS0FBSyxvQkFBb0I7QUFDM0IsYUFBSyxxQkFBcUI7QUFDMUIsY0FBTSxXQUFXLEtBQUssaUJBQWlCLFdBQVcsS0FBSyxrQkFBa0IsS0FBSztBQUM5RSxhQUFLLGlCQUFpQixNQUFNO0FBQzVCLHlCQUFpQixLQUFLLGtCQUFrQixVQUFVLElBQUksYUFBYSxPQUFPO0FBQUEsTUFDNUU7QUFFQSxVQUFJLEtBQUssc0JBQXVCO0FBRWhDLFlBQU0sZUFBZSxlQUFBQSxRQUFPLEtBQUssT0FBTyxLQUFLLGVBQWUsUUFBUSxLQUFLLEdBQUcsQ0FBQztBQUM3RSxXQUFLLGlCQUFpQixNQUFNO0FBQzVCLFVBQUksZUFBZSxHQUFHO0FBQ3BCLGNBQU0sTUFBTTtBQUFBLFVBQ1YsS0FBSztBQUFBLFVBQ0wsS0FBSyxnQkFBZ0I7QUFBQSxVQUNyQjtBQUFBLFVBQ0E7QUFBQSxVQUNBO0FBQUEsVUFDQTtBQUFBLFFBQ0Y7QUFDQSxhQUFLLGFBQWEsV0FBVyxlQUFlLENBQUM7QUFDN0MsYUFBSyxhQUFhLFlBQVksSUFBSSxHQUFHLElBQUksQ0FBQztBQUMxQyxhQUFLLGFBQWEsWUFBWSxLQUFLLElBQUksS0FBSyxlQUFlLEVBQUUsSUFBSSxJQUFJO0FBQ3JFLFlBQUksZ0JBQWdCLEdBQUc7QUFDckIsZUFBSyx3QkFBd0I7QUFBQSxRQUMvQjtBQUFBLE1BQ0YsT0FBTztBQUNMLGNBQU0sUUFBUSxlQUFBQSxRQUFPLEtBQUssTUFBTSxLQUFLLGVBQWUsTUFBTSxHQUFHLENBQUM7QUFDOUQsYUFBSyxhQUFhLFdBQVcsSUFBSTtBQUNqQyxhQUFLLGFBQWE7QUFBQSxVQUNoQixlQUFBQSxRQUFPLEtBQUssT0FBTyxLQUFLLEtBQUssS0FBSyxJQUFJLEtBQUs7QUFBQSxVQUMzQyxlQUFBQSxRQUFPLEtBQUssT0FBTyxLQUFLLEtBQUssYUFBYSxLQUFLO0FBQUEsUUFDakQ7QUFDQSxhQUFLLGFBQWEsWUFBWSxJQUFJO0FBQUEsTUFDcEM7QUFBQSxJQUNGO0FBQUEsSUFFUSx1QkFBdUIsSUFBWSxhQUE0QjtBQUNyRSxXQUFLLGdCQUFnQjtBQUVyQixVQUFJLENBQUMsS0FBSyxzQkFBc0IsS0FBSyxnQkFBZ0IsTUFBTTtBQUN6RCxhQUFLLHFCQUFxQjtBQUMxQixhQUFLLE1BQU0sYUFBYTtBQUFBLE1BQzFCO0FBRUEsV0FBSyxzQkFBc0I7QUFHM0IsVUFBSSxLQUFLLHNCQUFzQixLQUFLLG1CQUFtQixTQUFTO0FBQzlELGNBQU0sVUFBVSxLQUFLLElBQUksR0FBRyxLQUFLLGVBQWUsR0FBRztBQUNuRCxjQUFNLElBQUksZUFBQUEsUUFBTyxLQUFLLE1BQU0sVUFBVSxNQUFNLEdBQUcsQ0FBQztBQUNoRCxhQUFLLG1CQUFtQixTQUFTLGVBQUFBLFFBQU8sS0FBSyxPQUFPLEtBQUssTUFBTSxDQUFDLENBQUM7QUFDakUsYUFBSyxtQkFBbUIsU0FBUyxLQUFLLElBQUksSUFBSSxJQUFJLEtBQUssSUFBSSxDQUFDO0FBQzVELFlBQUksS0FBSyxFQUFHLE1BQUssbUJBQW1CLFdBQVcsS0FBSztBQUFBLE1BQ3REO0FBRUEsVUFBSSxDQUFDLEtBQUssZUFBZSxLQUFLLGdCQUFnQixLQUFLO0FBQ2pELGFBQUssY0FBYztBQUNuQixjQUFNLE9BQU8sS0FBSyxpQkFBaUIsV0FBVyxLQUFLLGtCQUFrQixLQUFLO0FBQzFFLGFBQUssS0FBSyxLQUFLLGdCQUFnQixJQUFJO0FBQ25DLGFBQUssY0FBYztBQUNuQixhQUFLLHdCQUF3QjtBQUM3QixhQUFLLG9CQUFvQixXQUFXLElBQUk7QUFDeEMsYUFBSyxNQUFNLGNBQWM7QUFDekIsWUFBSSxLQUFLLG9CQUFvQjtBQUMzQixlQUFLLG1CQUFtQixXQUFXLElBQUk7QUFDdkMsZUFBSyxtQkFBbUIsU0FBUyxHQUFHO0FBQ3BDLGVBQUssbUJBQW1CLFNBQVMsSUFBSTtBQUFBLFFBQ3ZDO0FBQ0EsYUFBSyxnQkFBZ0I7QUFDckIsYUFBSyxhQUFhO0FBQ2xCLGFBQUssaUJBQWlCO0FBQUEsTUFDeEI7QUFFQSxVQUFJLEtBQUssZ0JBQWdCLEtBQUssZ0JBQWdCLFFBQVEsY0FBYztBQUNsRSxhQUFLLG9CQUFvQjtBQUFBLE1BQzNCO0FBQUEsSUFDRjtBQUFBLElBRVEsc0JBQTRCO0FBQ2xDLFVBQUksS0FBSyxTQUFTLFlBQVk7QUFDNUIsYUFBSyxzQkFBc0I7QUFDM0I7QUFBQSxNQUNGO0FBRUEsV0FBSyxTQUFTO0FBQ2QsV0FBSyxVQUFVLFNBQVM7QUFDeEIsV0FBSyxXQUFXO0FBQUEsSUFDbEI7QUFBQTtBQUFBLElBR08sY0FBYyxZQUEwQjtBQUM3QyxZQUFNLE9BQU8sZUFBQUEsUUFBTyxLQUFLLE1BQU0sS0FBSyxNQUFNLFVBQVUsR0FBRyxHQUFHLFVBQVU7QUFDcEUsWUFBTSxTQUFTLGFBQWE7QUFDNUIsV0FBSyxRQUFRO0FBQ2IsV0FBSyxjQUFjO0FBQ25CLFdBQUssV0FBVztBQUNoQixXQUFLLGtCQUFrQixDQUFDO0FBQ3hCLGVBQVMsSUFBSSxHQUFHLElBQUksUUFBUSxLQUFLO0FBQy9CLGFBQUssZ0JBQWdCLEtBQUssaUJBQWlCLElBQUksaUJBQWlCLE1BQU0sRUFBRSxJQUFJO0FBQUEsTUFDOUU7QUFDQSxXQUFLLGVBQWUsQ0FBQztBQUNyQixlQUFTLElBQUksR0FBRyxJQUFJLE1BQU0sS0FBSztBQUM3QixhQUFLLGFBQWEsS0FBSyxpQkFBaUIsSUFBSSxpQkFBaUIsTUFBTSxFQUFFLElBQUk7QUFBQSxNQUMzRTtBQUNBLFdBQUssZUFBZTtBQUNwQixXQUFLLGNBQWM7QUFDbkIsV0FBSyx3QkFBd0I7QUFDN0IsV0FBSyxzQkFBc0I7QUFBQSxJQUM3QjtBQUFBLElBRVEsZUFBcUM7QUFDM0MsZUFBUyxJQUFJLEdBQUcsSUFBSSxLQUFLLFVBQVUsUUFBUSxLQUFLO0FBQzlDLFlBQUksQ0FBQyxLQUFLLFVBQVUsQ0FBQyxFQUFFLE9BQVEsUUFBTyxLQUFLLFVBQVUsQ0FBQztBQUFBLE1BQ3hEO0FBQ0EsYUFBTztBQUFBLElBQ1Q7QUFBQSxJQUVRLGNBQWMsR0FBVyxHQUFXLE1BQW9CO0FBQzlELFlBQU0sUUFBUSxTQUFTLElBQUksSUFBSTtBQUMvQixlQUFTLElBQUksR0FBRyxJQUFJLE9BQU8sS0FBSztBQUM5QixjQUFNLElBQUksS0FBSyxhQUFhO0FBQzVCLFlBQUksQ0FBQyxFQUFHO0FBQ1IsY0FBTSxVQUFVLFNBQVMsSUFBSSxlQUFBQSxRQUFPLEtBQUssYUFBYSxLQUFLLEVBQUUsSUFBSSxPQUFPLGVBQUFBLFFBQU8sS0FBSyxhQUFhLElBQUksRUFBRTtBQUN2RyxVQUFFLFNBQVM7QUFDWCxVQUFFLEtBQUssVUFBVSxlQUFBQSxRQUFPLEtBQUssYUFBYSxLQUFLLEVBQUU7QUFDakQsVUFBRSxLQUFLLGVBQUFBLFFBQU8sS0FBSyxhQUFhLEtBQUssR0FBRztBQUN4QyxVQUFFLFVBQVU7QUFDWixVQUFFLE9BQU87QUFDVCxVQUFFLFVBQVUsZUFBQUEsUUFBTyxLQUFLLGFBQWEsTUFBTSxJQUFJO0FBQy9DLFVBQUUsYUFBYSxlQUFBQSxRQUFPLEtBQUssYUFBYSxNQUFNLElBQUk7QUFDbEQsVUFBRSxXQUFXLGVBQUFBLFFBQU8sS0FBSyxhQUFhLE1BQU0sR0FBRztBQUMvQyxVQUFFLE9BQU8sV0FBVyxlQUFlO0FBQ25DLFVBQUUsT0FBTyxRQUFRLFFBQVE7QUFDekIsVUFBRSxPQUFPLFlBQVksSUFBSSxlQUFBQSxRQUFPLEtBQUssYUFBYSxLQUFLLEVBQUUsR0FBRyxDQUFDO0FBQzdELFVBQUUsT0FBTyxTQUFTLEVBQUUsVUFBVTtBQUM5QixVQUFFLE9BQU8sU0FBUyxJQUFJO0FBQ3RCLFVBQUUsT0FBTyxXQUFXLElBQUk7QUFBQSxNQUMxQjtBQUFBLElBQ0Y7QUFBQSxJQUVRLHNCQUFzQixHQUFXLEdBQVcsT0FBZSxTQUF3QjtBQUN6RixlQUFTLElBQUksR0FBRyxJQUFJLE9BQU8sS0FBSztBQUM5QixjQUFNLElBQUksS0FBSyxhQUFhO0FBQzVCLFlBQUksQ0FBQyxFQUFHO0FBQ1IsY0FBTSxJQUFLLElBQUksS0FBSyxJQUFJLEdBQUcsS0FBSyxJQUFLLEtBQUssS0FBSyxJQUFJLGVBQUFBLFFBQU8sS0FBSyxhQUFhLE9BQU8sSUFBSTtBQUN2RixjQUFNLE1BQU0sZUFBQUEsUUFBTyxLQUFLLGFBQWEsS0FBSyxHQUFHO0FBQzdDLFVBQUUsU0FBUztBQUNYLFVBQUUsS0FBSyxLQUFLLElBQUksQ0FBQyxJQUFJO0FBQ3JCLFVBQUUsS0FBSyxLQUFLLElBQUksQ0FBQyxJQUFJLE1BQU07QUFDM0IsVUFBRSxVQUFVLFVBQVUsTUFBTTtBQUM1QixVQUFFLE9BQU87QUFDVCxVQUFFLFVBQVUsZUFBQUEsUUFBTyxLQUFLLGFBQWEsTUFBTSxJQUFJO0FBQy9DLFVBQUUsYUFBYSxlQUFBQSxRQUFPLEtBQUssYUFBYSxNQUFNLElBQUk7QUFDbEQsVUFBRSxXQUFXLGVBQUFBLFFBQU8sS0FBSyxhQUFhLElBQUksQ0FBQztBQUMzQyxZQUFJLFNBQVM7QUFDWCxnQkFBTSxPQUFPLElBQUk7QUFDakIsY0FBSSxTQUFTLEdBQUc7QUFDZCxjQUFFLE9BQU8sV0FBVyxjQUFjO0FBQ2xDLGNBQUUsT0FBTyxRQUFRLGdCQUFnQixJQUFJLGdCQUFnQixNQUFNLENBQUM7QUFBQSxVQUM5RCxXQUFXLFNBQVMsR0FBRztBQUNyQixjQUFFLE9BQU8sV0FBVyxXQUFXO0FBQy9CLGNBQUUsT0FBTyxRQUFRLFFBQVE7QUFBQSxVQUMzQixPQUFPO0FBQ0wsY0FBRSxPQUFPLFdBQVcsV0FBVztBQUMvQixjQUFFLE9BQU8sUUFBUSxRQUFRO0FBQUEsVUFDM0I7QUFBQSxRQUNGLE9BQU87QUFDTCxZQUFFLE9BQU8sV0FBVyxJQUFJLE1BQU0sSUFBSSxpQkFBaUIsV0FBVztBQUM5RCxZQUFFLE9BQU8sUUFBUSxJQUFJLE1BQU0sSUFBSSxVQUFXLFFBQVE7QUFBQSxRQUNwRDtBQUNBLFVBQUUsT0FBTyxZQUFZLEdBQUcsQ0FBQztBQUN6QixVQUFFLE9BQU8sU0FBUyxFQUFFLFVBQVU7QUFDOUIsVUFBRSxPQUFPLFNBQVMsSUFBSTtBQUN0QixVQUFFLE9BQU8sV0FBVyxJQUFJO0FBQUEsTUFDMUI7QUFBQSxJQUNGO0FBQUEsSUFFUSxpQkFBaUIsR0FBVyxHQUFXLE1BQW9CO0FBQ2pFLFlBQU0sSUFBSSxLQUFLLGFBQWE7QUFDNUIsVUFBSSxDQUFDLEVBQUc7QUFDUixRQUFFLFNBQVM7QUFDWCxRQUFFLEtBQUssZUFBQUEsUUFBTyxLQUFLLGFBQWEsS0FBSyxFQUFFO0FBQ3ZDLFFBQUUsS0FBSyxlQUFBQSxRQUFPLEtBQUssYUFBYSxNQUFNLEdBQUc7QUFDekMsUUFBRSxVQUFVO0FBQ1osUUFBRSxPQUFPO0FBQ1QsUUFBRSxVQUFVO0FBQ1osUUFBRSxhQUFhO0FBQ2YsUUFBRSxXQUFXO0FBQ2IsUUFBRSxPQUFPLFdBQVcsV0FBVztBQUMvQixRQUFFLE9BQU8sUUFBUSxJQUFJO0FBQ3JCLFFBQUUsT0FBTyxZQUFZLEdBQUcsQ0FBQztBQUN6QixRQUFFLE9BQU8sU0FBUyxFQUFFLFVBQVU7QUFDOUIsUUFBRSxPQUFPLFNBQVMsSUFBSTtBQUN0QixRQUFFLE9BQU8sV0FBVyxJQUFJO0FBQUEsSUFDMUI7QUFBQSxJQUVRLGNBQWMsR0FBVyxHQUFXLFdBQW9CLFlBQTJCO0FBQ3pGLFlBQU0sUUFBUSxhQUFhLEtBQUssWUFBWSxLQUFLO0FBQ2pELGVBQVMsSUFBSSxHQUFHLElBQUksT0FBTyxLQUFLO0FBQzlCLGNBQU0sSUFBSSxLQUFLLGFBQWE7QUFDNUIsWUFBSSxDQUFDLEVBQUc7QUFDUixjQUFNLElBQUssSUFBSSxRQUFTLEtBQUssS0FBSyxJQUFJLGVBQUFBLFFBQU8sS0FBSyxhQUFhLE1BQU0sR0FBRztBQUN4RSxjQUFNLE1BQU0sZUFBQUEsUUFBTyxLQUFLO0FBQUEsVUFDdEIsYUFBYSxNQUFNLFlBQVksTUFBTTtBQUFBLFVBQ3JDLGFBQWEsTUFBTSxZQUFZLE1BQU07QUFBQSxRQUN2QztBQUNBLGNBQU0sU0FBUyxjQUFjLElBQUksTUFBTTtBQUN2QyxjQUFNLFdBQVcsQ0FBQyxVQUFVLElBQUksTUFBTTtBQUN0QyxjQUFNLE1BQU0sU0FBUyxpQkFBaUIsV0FBVyxjQUFjO0FBQy9ELFVBQUUsU0FBUztBQUNYLFVBQUUsS0FBSyxLQUFLLElBQUksQ0FBQyxJQUFJO0FBQ3JCLFVBQUUsS0FBSyxLQUFLLElBQUksQ0FBQyxJQUFJLE1BQU07QUFDM0IsVUFBRSxVQUFVLFdBQVcsTUFBTTtBQUM3QixVQUFFLE9BQU87QUFDVCxVQUFFLFVBQVUsYUFBYSxPQUFPLFlBQVksT0FBTztBQUNuRCxVQUFFLGFBQWEsYUFBYSxNQUFNLFlBQVksT0FBTztBQUNyRCxVQUFFLFdBQVcsV0FBVyxlQUFBQSxRQUFPLEtBQUssYUFBYSxJQUFJLENBQUMsSUFBSTtBQUMxRCxVQUFFLE9BQU8sV0FBVyxHQUFHO0FBQ3ZCLFlBQUksUUFBUTtBQUNWLFlBQUUsT0FBTyxVQUFVO0FBQUEsUUFDckIsV0FBVyxjQUFjLEtBQUssV0FBVztBQUN2QyxZQUFFLE9BQU8sUUFBUSxPQUFRO0FBQUEsUUFDM0IsV0FBVyxjQUFjLENBQUMsVUFBVTtBQUNsQyxZQUFFLE9BQU8sUUFBUSxJQUFJLE1BQU0sSUFBSSxXQUFXLFFBQVE7QUFBQSxRQUNwRCxPQUFPO0FBQ0wsWUFBRSxPQUFPLFVBQVU7QUFBQSxRQUNyQjtBQUNBLFVBQUUsT0FBTyxZQUFZLEdBQUcsQ0FBQztBQUN6QixVQUFFLE9BQU8sU0FBUyxFQUFFLFVBQVU7QUFDOUIsVUFBRSxPQUFPLFNBQVMsQ0FBQztBQUNuQixVQUFFLE9BQU8sV0FBVyxJQUFJO0FBQUEsTUFDMUI7QUFBQSxJQUNGO0FBQUEsSUFFUSxhQUFhLEdBQVcsR0FBVyxPQUFlLE9BQWUsTUFBb0I7QUFDM0YsVUFBSSxPQUErQjtBQUNuQyxlQUFTLElBQUksR0FBRyxJQUFJLEtBQUssWUFBWSxRQUFRLEtBQUs7QUFDaEQsWUFBSSxDQUFDLEtBQUssWUFBWSxDQUFDLEVBQUUsUUFBUTtBQUMvQixpQkFBTyxLQUFLLFlBQVksQ0FBQztBQUN6QjtBQUFBLFFBQ0Y7QUFBQSxNQUNGO0FBQ0EsVUFBSSxDQUFDLE1BQU07QUFDVCxlQUFPLEtBQUssWUFBWSxDQUFDO0FBQUEsTUFDM0I7QUFDQSxXQUFLLFNBQVM7QUFDZCxXQUFLLEtBQUs7QUFDVixXQUFLLE9BQU87QUFDWixXQUFLLFVBQVU7QUFDZixXQUFLLEtBQUssUUFBUSxLQUFLO0FBQ3ZCLFdBQUssS0FBSyxZQUFZLEdBQUcsSUFBSSxJQUFJO0FBQ2pDLFdBQUssS0FBSyxTQUFTLEtBQUs7QUFDeEIsV0FBSyxLQUFLLFlBQVksR0FBRyxDQUFDO0FBQzFCLFdBQUssS0FBSyxTQUFTLENBQUM7QUFDcEIsV0FBSyxLQUFLLFdBQVcsSUFBSTtBQUFBLElBQzNCO0FBQUEsSUFFUSxrQkFDTixHQUNBLEdBQ0EsTUFDQSxVQUNBLGFBQWEsT0FDUDtBQUNOLFdBQUsscUJBQXFCO0FBQzFCLFdBQUssa0JBQWtCLEtBQUs7QUFDNUIsV0FBSyxxQkFBcUI7QUFDMUIsV0FBSyxpQkFBaUIsWUFBWSxHQUFHLENBQUM7QUFDdEMsV0FBSyxpQkFBaUIsUUFBUSxJQUFJO0FBQ2xDLFdBQUssaUJBQWlCLFNBQVMsSUFBSTtBQUNuQyxXQUFLLGlCQUFpQixTQUFTLElBQUk7QUFDbkMsV0FBSyxpQkFBaUIsV0FBVyxJQUFJO0FBRXJDLFVBQUksWUFBWTtBQUNkLGFBQUssc0JBQXNCO0FBQzNCLGFBQUssbUJBQW1CLEtBQUs7QUFDN0IsYUFBSyxzQkFBc0IsV0FBVztBQUN0QyxhQUFLLGtCQUFrQixZQUFZLEdBQUcsQ0FBQztBQUN2QyxhQUFLLGtCQUFrQixRQUFRLFFBQVE7QUFDdkMsYUFBSyxrQkFBa0IsU0FBUyxHQUFHO0FBQ25DLGFBQUssa0JBQWtCLFNBQVMsSUFBSTtBQUNwQyxhQUFLLGtCQUFrQixXQUFXLElBQUk7QUFFdEMsYUFBSyxtQkFBbUI7QUFDeEIsYUFBSyxrQkFBa0IsWUFBWSxHQUFHLENBQUM7QUFDdkMsYUFBSyxrQkFBa0IsUUFBUSxJQUFJO0FBQ25DLGFBQUssa0JBQWtCLFNBQVMsR0FBRztBQUNuQyxhQUFLLGtCQUFrQixTQUFTLElBQUk7QUFDcEMsYUFBSyxrQkFBa0IsV0FBVyxJQUFJO0FBQUEsTUFDeEM7QUFBQSxJQUNGO0FBQUEsSUFFUSxpQkFBaUIsSUFBa0I7QUFDekMsVUFBSSxLQUFLLGtCQUFrQixHQUFHO0FBQzVCLGFBQUssa0JBQWtCLEtBQUssSUFBSSxHQUFHLEtBQUssa0JBQWtCLEVBQUU7QUFDNUQsY0FBTSxJQUFJLElBQUksS0FBSyxrQkFBa0IsS0FBSyxJQUFJLEtBQUssb0JBQW9CLElBQUk7QUFDM0UsY0FBTSxPQUFPLEtBQUssSUFBSSxNQUFNLElBQUk7QUFDaEMsYUFBSyxpQkFBaUIsU0FBUyxlQUFBQSxRQUFPLEtBQUssT0FBTyxNQUFNLEtBQUssb0JBQW9CLElBQUksQ0FBQztBQUN0RixhQUFLLGlCQUFpQixTQUFTLElBQUksQ0FBQztBQUNwQyxZQUFJLEtBQUssbUJBQW1CLEdBQUc7QUFDN0IsZUFBSyxpQkFBaUIsV0FBVyxLQUFLO0FBQUEsUUFDeEM7QUFBQSxNQUNGO0FBQ0EsVUFBSSxLQUFLLG1CQUFtQixHQUFHO0FBQzdCLGFBQUssbUJBQW1CLEtBQUssSUFBSSxHQUFHLEtBQUssbUJBQW1CLEVBQUU7QUFDOUQsY0FBTSxJQUFJLElBQUksS0FBSyxtQkFBbUIsS0FBSyxJQUFJLEtBQUsscUJBQXFCLElBQUk7QUFDN0UsY0FBTSxPQUFPLEtBQUssSUFBSSxNQUFNLElBQUk7QUFDaEMsYUFBSyxrQkFBa0IsU0FBUyxlQUFBQSxRQUFPLEtBQUssT0FBTyxLQUFLLEtBQUsscUJBQXFCLElBQUksQ0FBQztBQUN2RixhQUFLLGtCQUFrQixVQUFVLElBQUksS0FBSyxHQUFHO0FBQzdDLFlBQUksS0FBSyxvQkFBb0IsR0FBRztBQUM5QixlQUFLLGtCQUFrQixXQUFXLEtBQUs7QUFBQSxRQUN6QztBQUFBLE1BQ0Y7QUFDQSxVQUFJLEtBQUssbUJBQW1CLEdBQUc7QUFDN0IsYUFBSyxtQkFBbUIsS0FBSyxJQUFJLEdBQUcsS0FBSyxtQkFBbUIsRUFBRTtBQUM5RCxjQUFNLFFBQVEsS0FBSyxtQkFBbUI7QUFDdEMsYUFBSyxrQkFBa0IsU0FBUyxRQUFRLElBQUksU0FBUyxJQUFJO0FBQ3pELGFBQUssa0JBQWtCLFNBQVMsUUFBUSxJQUFJO0FBQzVDLFlBQUksS0FBSyxvQkFBb0IsR0FBRztBQUM5QixlQUFLLGtCQUFrQixXQUFXLEtBQUs7QUFBQSxRQUN6QztBQUFBLE1BQ0Y7QUFBQSxJQUNGO0FBQUEsSUFFUSxpQkFBaUIsR0FBVyxHQUFpQjtBQUNuRCxXQUFLLGlCQUFpQjtBQUN0QixXQUFLLGdCQUFnQixZQUFZLEdBQUcsQ0FBQztBQUNyQyxXQUFLLGdCQUFnQixZQUFZLGVBQUFBLFFBQU8sS0FBSyxhQUFhLEdBQUcsS0FBSyxLQUFLLENBQUMsQ0FBQztBQUN6RSxXQUFLLGdCQUFnQixTQUFTLEdBQUc7QUFDakMsV0FBSyxnQkFBZ0IsU0FBUyxJQUFJO0FBQ2xDLFdBQUssZ0JBQWdCLFdBQVcsSUFBSTtBQUNwQyxlQUFTLElBQUksR0FBRyxJQUFJLEdBQUcsS0FBSztBQUMxQixjQUFNLElBQUksS0FBSyxhQUFhO0FBQzVCLFlBQUksQ0FBQyxFQUFHO0FBQ1IsY0FBTSxNQUFNLGVBQUFBLFFBQU8sS0FBSyxhQUFhLENBQUMsS0FBSyxLQUFLLE1BQU0sQ0FBQyxLQUFLLEtBQUssSUFBSTtBQUNyRSxjQUFNLE1BQU0sZUFBQUEsUUFBTyxLQUFLLGFBQWEsSUFBSSxHQUFHO0FBQzVDLFVBQUUsU0FBUztBQUNYLFVBQUUsS0FBSyxLQUFLLElBQUksR0FBRyxJQUFJO0FBQ3ZCLFVBQUUsS0FBSyxLQUFLLElBQUksR0FBRyxJQUFJO0FBQ3ZCLFVBQUUsVUFBVTtBQUNaLFVBQUUsT0FBTztBQUNULFVBQUUsVUFBVTtBQUNaLFVBQUUsYUFBYSxlQUFBQSxRQUFPLEtBQUssYUFBYSxNQUFNLElBQUk7QUFDbEQsVUFBRSxXQUFXO0FBQ2IsVUFBRSxPQUFPLFdBQVcsY0FBYztBQUNsQyxVQUFFLE9BQU8sVUFBVTtBQUNuQixVQUFFLE9BQU8sWUFBWSxHQUFHLENBQUM7QUFDekIsVUFBRSxPQUFPLFNBQVMsRUFBRSxVQUFVO0FBQzlCLFVBQUUsT0FBTyxTQUFTLElBQUk7QUFDdEIsVUFBRSxPQUFPLFdBQVcsSUFBSTtBQUFBLE1BQzFCO0FBQUEsSUFDRjtBQUFBLElBRVEsZ0JBQWdCLElBQWtCO0FBQ3hDLFVBQUksS0FBSyxrQkFBa0IsRUFBRztBQUM5QixXQUFLLGlCQUFpQixLQUFLLElBQUksR0FBRyxLQUFLLGlCQUFpQixFQUFFO0FBQzFELFlBQU0sSUFBSSxJQUFJLEtBQUssaUJBQWlCO0FBQ3BDLFdBQUssZ0JBQWdCLFNBQVMsZUFBQUEsUUFBTyxLQUFLLE9BQU8sS0FBSyxNQUFNLEtBQUssSUFBSSxNQUFNLElBQUksRUFBRSxDQUFDO0FBQ2xGLFdBQUssZ0JBQWdCLFVBQVUsSUFBSSxLQUFLLElBQUk7QUFDNUMsVUFBSSxLQUFLLGtCQUFrQixHQUFHO0FBQzVCLGFBQUssZ0JBQWdCLFdBQVcsS0FBSztBQUFBLE1BQ3ZDO0FBQUEsSUFDRjtBQUFBLElBRVEsb0JBQXVDO0FBQzdDLGVBQVMsSUFBSSxHQUFHLElBQUksS0FBSyxTQUFTLFFBQVEsS0FBSztBQUM3QyxZQUFJLENBQUMsS0FBSyxTQUFTLENBQUMsRUFBRSxPQUFRLFFBQU8sS0FBSyxTQUFTLENBQUM7QUFBQSxNQUN0RDtBQUNBLGFBQU87QUFBQSxJQUNUO0FBQUEsSUFFUSxpQkFDTixHQUNBLEdBQ0EsSUFDQSxJQUNBLE1BQ0EsT0FDTTtBQUNOLFlBQU0sWUFBWSxLQUFLLE1BQU0sSUFBSSxFQUFFO0FBQ25DLFlBQU0sTUFBTSxLQUFLLElBQUksU0FBUztBQUM5QixZQUFNLE1BQU0sS0FBSyxJQUFJLFNBQVM7QUFDOUIsZUFBUyxJQUFJLEdBQUcsSUFBSSxPQUFPLEtBQUs7QUFDOUIsY0FBTSxJQUFJLEtBQUssa0JBQWtCO0FBQ2pDLFlBQUksQ0FBQyxFQUFHO0FBQ1IsY0FBTSxVQUFVLEtBQUssT0FBTyxJQUFJLE9BQU87QUFDdkMsY0FBTSxNQUFNLFlBQVk7QUFDeEIsY0FBTSxRQUFRLEtBQUssT0FBTyxJQUFJLFFBQVEsUUFBUSxJQUFJLEtBQUs7QUFDdkQsY0FBTSxPQUFPLGVBQUFBLFFBQU8sS0FBSyxhQUFhLEdBQUcsUUFBUSxJQUFJLEtBQUssRUFBRTtBQUM1RCxjQUFNLE1BQU0sZUFBQUEsUUFBTyxLQUFLLGFBQWEsS0FBSyxHQUFHO0FBRTdDLFVBQUUsU0FBUztBQUNYLFVBQUUsS0FBSyxDQUFDLEtBQUssSUFBSSxHQUFHLElBQUk7QUFDeEIsVUFBRSxLQUFLLENBQUMsS0FBSyxJQUFJLEdBQUcsSUFBSTtBQUN4QixVQUFFLE9BQU87QUFDVCxVQUFFLFVBQVUsZUFBQUEsUUFBTyxLQUFLLGFBQWEsTUFBTSxJQUFJO0FBQy9DLFVBQUUsY0FBYyxlQUFBQSxRQUFPLEtBQUssYUFBYSxNQUFNLElBQUk7QUFDbkQsVUFBRSxjQUFjLGVBQUFBLFFBQU8sS0FBSyxhQUFhLE1BQU0sSUFBSTtBQUVuRCxVQUFFLE9BQU8sWUFBWSxJQUFJLE1BQU0sT0FBTyxNQUFNLE1BQU0sSUFBSSxNQUFNLE9BQU8sTUFBTSxJQUFJO0FBQzdFLFVBQUUsT0FBTyxZQUFZLEdBQUc7QUFDeEIsVUFBRSxPQUFPLFFBQVEsSUFBSTtBQUNyQixVQUFFLE9BQU8sU0FBUyxFQUFFLGFBQWEsRUFBRSxXQUFXO0FBQzlDLFVBQUUsT0FBTyxTQUFTLElBQUk7QUFDdEIsVUFBRSxPQUFPLFdBQVcsSUFBSTtBQUFBLE1BQzFCO0FBQUEsSUFDRjtBQUFBLElBRVEsa0JBQWtCLElBQWtCO0FBQzFDLGVBQVMsSUFBSSxHQUFHLElBQUksS0FBSyxTQUFTLFFBQVEsS0FBSztBQUM3QyxjQUFNLElBQUksS0FBSyxTQUFTLENBQUM7QUFDekIsWUFBSSxDQUFDLEVBQUUsT0FBUTtBQUNmLFVBQUUsUUFBUTtBQUNWLFVBQUUsT0FBTyxLQUFLLEVBQUUsS0FBSztBQUNyQixVQUFFLE9BQU8sS0FBSyxFQUFFLEtBQUs7QUFDckIsY0FBTSxJQUFJLEVBQUUsT0FBTyxFQUFFO0FBQ3JCLFVBQUUsT0FBTyxTQUFTLEVBQUUsZUFBZSxJQUFJLElBQUksT0FBTyxFQUFFLGVBQWUsSUFBSSxJQUFJLEtBQUs7QUFDaEYsVUFBRSxPQUFPLFVBQVUsSUFBSSxLQUFLLElBQUk7QUFDaEMsWUFBSSxFQUFFLFFBQVEsRUFBRSxTQUFTO0FBQ3ZCLFlBQUUsU0FBUztBQUNYLFlBQUUsT0FBTyxXQUFXLEtBQUs7QUFBQSxRQUMzQjtBQUFBLE1BQ0Y7QUFBQSxJQUNGO0FBQUEsSUFFUSxhQUFhLElBQWtCO0FBQ3JDLGVBQVMsSUFBSSxHQUFHLElBQUksS0FBSyxPQUFPLFFBQVEsS0FBSztBQUMzQyxjQUFNLElBQUksS0FBSyxPQUFPLENBQUM7QUFDdkIsVUFBRSxhQUFhLEtBQUs7QUFDcEIsVUFBRSxPQUFPLE1BQU0sRUFBRSxLQUFLLEtBQUssSUFBSSxFQUFFLFNBQVMsSUFBSSxNQUFNO0FBQ3BELFVBQUUsT0FBTyxLQUFLLEVBQUUsS0FBSztBQUNyQixVQUFFLE9BQU8sWUFBWSxFQUFFLFdBQVc7QUFDbEMsWUFBSSxFQUFFLE9BQU8sSUFBSSxVQUFVLElBQUk7QUFDN0IsWUFBRSxPQUFPLElBQUk7QUFDYixZQUFFLE9BQU8sSUFBSSxlQUFBQSxRQUFPLEtBQUssUUFBUSxHQUFHLFVBQVUsR0FBRztBQUFBLFFBQ25EO0FBQ0EsWUFBSSxFQUFFLE9BQU8sSUFBSSxLQUFLO0FBQ3BCLFlBQUUsT0FBTyxJQUFJLFVBQVU7QUFBQSxRQUN6QjtBQUFBLE1BQ0Y7QUFDQSxlQUFTLElBQUksR0FBRyxJQUFJLEtBQUssU0FBUyxRQUFRLEtBQUs7QUFDN0MsY0FBTSxJQUFJLEtBQUssU0FBUyxDQUFDO0FBQ3pCLFVBQUUsYUFBYSxLQUFLO0FBQ3BCLFVBQUUsT0FBTyxNQUFNLEVBQUUsS0FBSyxLQUFLLElBQUksRUFBRSxTQUFTLElBQUksTUFBTTtBQUNwRCxVQUFFLE9BQU8sS0FBSyxFQUFFLEtBQUs7QUFDckIsVUFBRSxPQUFPLFlBQVksRUFBRSxXQUFXO0FBQ2xDLFlBQUksRUFBRSxPQUFPLElBQUksVUFBVSxJQUFJO0FBQzdCLFlBQUUsT0FBTyxJQUFJO0FBQ2IsWUFBRSxPQUFPLElBQUksZUFBQUEsUUFBTyxLQUFLLFFBQVEsTUFBTSxVQUFVLEdBQUc7QUFBQSxRQUN0RDtBQUNBLFlBQUksRUFBRSxPQUFPLElBQUksTUFBTTtBQUNyQixZQUFFLE9BQU8sSUFBSSxVQUFVO0FBQUEsUUFDekI7QUFBQSxNQUNGO0FBQUEsSUFDRjtBQUFBLElBRVEsZUFBZSxJQUFrQjtBQUN2QyxlQUFTLElBQUksR0FBRyxJQUFJLEtBQUssWUFBWSxRQUFRLEtBQUs7QUFDaEQsY0FBTSxJQUFJLEtBQUssWUFBWSxDQUFDO0FBQzVCLFlBQUksQ0FBQyxFQUFFLE9BQVE7QUFDZixVQUFFLFFBQVE7QUFDVixVQUFFLEtBQUssS0FBSyxFQUFFLEtBQUs7QUFDbkIsY0FBTSxJQUFJLEVBQUUsT0FBTyxFQUFFO0FBQ3JCLFVBQUUsS0FBSyxTQUFTLElBQUksSUFBSSxDQUFDO0FBQ3pCLFlBQUksRUFBRSxRQUFRLEVBQUUsU0FBUztBQUN2QixZQUFFLFNBQVM7QUFDWCxZQUFFLEtBQUssV0FBVyxLQUFLO0FBQUEsUUFDekI7QUFBQSxNQUNGO0FBQUEsSUFDRjtBQUFBLElBRVEsYUFBYSxJQUFrQjtBQUNyQyxlQUFTLElBQUksR0FBRyxJQUFJLEtBQUssVUFBVSxRQUFRLEtBQUs7QUFDOUMsY0FBTSxJQUFJLEtBQUssVUFBVSxDQUFDO0FBQzFCLFlBQUksQ0FBQyxFQUFFLE9BQVE7QUFDZixVQUFFLFFBQVE7QUFDVixVQUFFLE1BQU0sRUFBRSxVQUFVO0FBQ3BCLFVBQUUsT0FBTyxLQUFLLEVBQUUsS0FBSztBQUNyQixVQUFFLE9BQU8sS0FBSyxFQUFFLEtBQUs7QUFDckIsWUFBSSxFQUFFLGFBQWEsR0FBRztBQUNwQixZQUFFLE9BQU8sWUFBWSxFQUFFLFdBQVc7QUFBQSxRQUNwQztBQUNBLGNBQU0sSUFBSSxFQUFFLE9BQU8sRUFBRTtBQUNyQixVQUFFLE9BQU8sU0FBUyxFQUFFLGNBQWMsSUFBSSxJQUFJLElBQUk7QUFDOUMsVUFBRSxPQUFPLFNBQVMsSUFBSSxDQUFDO0FBQ3ZCLFlBQUksRUFBRSxRQUFRLEVBQUUsU0FBUztBQUN2QixZQUFFLFNBQVM7QUFDWCxZQUFFLE9BQU8sV0FBVyxLQUFLO0FBQUEsUUFDM0I7QUFBQSxNQUNGO0FBQUEsSUFDRjtBQUFBLElBRVEsbUJBQXNDO0FBQzVDLGFBQU87QUFBQSxRQUNMLFFBQVEsS0FBSztBQUFBLFFBQ2IsWUFBWSxLQUFLO0FBQUEsUUFDakIsT0FBTyxLQUFLO0FBQUEsUUFDWixVQUFVLEtBQUs7QUFBQSxRQUNmLE9BQU8sS0FBSztBQUFBLFFBQ1osV0FBVztBQUFBLFFBQ1gsT0FBTyxLQUFLO0FBQUEsUUFDWixPQUFPLEtBQUssSUFBSSxHQUFHLGFBQWEsS0FBSyxRQUFRO0FBQUEsUUFDN0MsU0FBUyxLQUFLLE1BQU0sS0FBSyxJQUFJO0FBQUEsUUFDN0IsV0FBVyxLQUFLLFdBQVcsS0FBSyxTQUFTLFFBQVEsSUFBSTtBQUFBLFFBQ3JELGFBQWEsa0JBQWtCLEtBQUssV0FBVyxFQUFFO0FBQUEsUUFDakQsaUJBQWlCLENBQUMsR0FBRyxLQUFLLGVBQWU7QUFBQSxRQUN6QyxjQUFjLENBQUMsR0FBRyxLQUFLLFlBQVk7QUFBQSxRQUNuQyxRQUFRO0FBQUEsVUFDTixHQUFHLEtBQUssTUFBTSxLQUFLLE9BQU87QUFBQSxVQUMxQixHQUFHO0FBQUEsVUFDSCxVQUFVLEtBQUssbUJBQW1CO0FBQUEsVUFDbEMsV0FBVyxLQUFLO0FBQUEsVUFDaEIsVUFBVSxLQUFLO0FBQUEsVUFDZixhQUFhLEtBQUssYUFDZCxPQUFPLGVBQUFBLFFBQU8sS0FBSyxNQUFNLEtBQUssYUFBYSxpQkFBaUIsR0FBRyxDQUFDLEVBQUUsUUFBUSxDQUFDLENBQUMsSUFDNUU7QUFBQSxRQUNOO0FBQUEsUUFDQSxLQUFLO0FBQUEsVUFDSCxHQUFHLEtBQUssTUFBTSxLQUFLLElBQUk7QUFBQSxVQUN2QixHQUFHO0FBQUEsVUFDSCxVQUFVLEtBQUssZ0JBQWdCO0FBQUEsUUFDakM7QUFBQSxRQUNBLE1BQU07QUFBQSxVQUNKLEdBQUcsS0FBSyxNQUFNLEtBQUssS0FBSztBQUFBLFVBQ3hCLEdBQUcsS0FBSyxNQUFNLEtBQUssS0FBSztBQUFBLFVBQ3hCLElBQUksS0FBSyxNQUFNLEtBQUssTUFBTTtBQUFBLFVBQzFCLElBQUksS0FBSyxNQUFNLEtBQUssTUFBTTtBQUFBLFVBQzFCLFFBQVEsS0FBSztBQUFBLFFBQ2Y7QUFBQSxNQUNGO0FBQUEsSUFDRjtBQUFBLElBRVEsdUJBQTZCO0FBQ25DLFlBQU0sT0FBTztBQUNiLGFBQU8sT0FBTztBQUFBLFFBQ1osSUFBSSxRQUEyQjtBQUM3QixpQkFBTyxLQUFLLGlCQUFpQjtBQUFBLFFBQy9CO0FBQUEsUUFDQSxJQUFJLFNBQXVCO0FBQ3pCLGdCQUFNLFFBQVEsS0FBSyxJQUFJLEdBQUcsS0FBSyxNQUFNLFVBQVUsRUFBRSxDQUFDO0FBQ2xELGdCQUFNLEtBQUssVUFBVTtBQUNyQixtQkFBUyxJQUFJLEdBQUcsSUFBSSxPQUFPLEtBQUs7QUFDOUIsaUJBQUssZUFBZSxFQUFFO0FBQUEsVUFDeEI7QUFBQSxRQUNGO0FBQUEsUUFDQSxRQUFjO0FBQ1osZUFBSyxTQUFTO0FBQUEsUUFDaEI7QUFBQSxRQUNBLFNBQWU7QUFDYixlQUFLLFNBQVM7QUFBQSxRQUNoQjtBQUFBLFFBQ0EsYUFBbUI7QUFDakIsZUFBSyxXQUFXO0FBQUEsUUFDbEI7QUFBQSxRQUNBLGNBQWMsTUFBd0I7QUFDcEMsZUFBSyxjQUFjLElBQUk7QUFBQSxRQUN6QjtBQUFBLFFBQ0EsY0FBYyxPQUFtQjtBQUMvQixlQUFLLFlBQVksS0FBSztBQUFBLFFBQ3hCO0FBQUEsUUFDQSxjQUFjLFlBQTBCO0FBQ3RDLGVBQUssY0FBYyxVQUFVO0FBQUEsUUFDL0I7QUFBQSxNQUNGO0FBQUEsSUFDRjtBQUFBLEVBQ0Y7OztBTGh5SUEsTUFBTSxRQUFRLElBQUksVUFBVTtBQUc1QixNQUFNLFNBQXVDO0FBQUEsSUFDM0MsTUFBTSxlQUFBQyxRQUFPO0FBQUEsSUFDYixRQUFRO0FBQUEsSUFDUixPQUFPLE9BQU87QUFBQSxJQUNkLFFBQVEsT0FBTztBQUFBLElBQ2YsaUJBQWlCO0FBQUEsSUFDakIsT0FBTztBQUFBLE1BQ0wsTUFBTSxlQUFBQSxRQUFPLE1BQU07QUFBQSxNQUNuQixZQUFZLGVBQUFBLFFBQU8sTUFBTTtBQUFBLElBQzNCO0FBQUEsSUFDQSxRQUFRO0FBQUEsTUFDTixXQUFXO0FBQUEsTUFDWCxhQUFhO0FBQUEsTUFDYixjQUFjO0FBQUEsTUFDZCxpQkFBaUI7QUFBQSxNQUNqQixXQUFXO0FBQUEsTUFDWCxhQUFhO0FBQUEsTUFDYixnQkFBZ0I7QUFBQSxJQUNsQjtBQUFBLElBQ0EsT0FBTztBQUFBLE1BQ0wsZ0JBQWdCO0FBQUEsSUFDbEI7QUFBQSxJQUNBLE9BQU8sQ0FBQyxXQUFXLGNBQWM7QUFBQSxFQUNuQztBQUVBLE1BQU0sT0FBTyxJQUFJLGVBQUFBLFFBQU8sS0FBSyxNQUFNO0FBQ25DLE9BQUssU0FBUyxJQUFJLFNBQVMsS0FBSztBQUdoQyxPQUFLLFFBQVEsaUJBQWlCLG9CQUFvQixDQUFDLE1BQU07QUFDdkQsTUFBRSxlQUFlO0FBQUEsRUFDbkIsQ0FBQztBQUdELE9BQUssUUFBUSxpQkFBaUIsZUFBZSxDQUFDLE1BQU07QUFDbEQsTUFBRSxlQUFlO0FBQUEsRUFDbkIsQ0FBQzsiLAogICJuYW1lcyI6IFsiaW1wb3J0X3BoYXNlciIsICJQaGFzZXIiLCAiaW1wb3J0X3BoYXNlciIsICJpbXBvcnRfcGhhc2VyIiwgIlBoYXNlciIsICJpbXBvcnRfcGhhc2VyIiwgIlBoYXNlciIsICJpbXBvcnRfcGhhc2VyIiwgIlBoYXNlciIsICJQaGFzZXIiLCAiUGhhc2VyIl0KfQo=
