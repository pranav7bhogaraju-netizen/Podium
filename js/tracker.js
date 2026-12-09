/* Input: where are your hands?
   - Camera: MediaPipe Pose Landmarker (bundled in vendor/, runs fully offline)
   - Mouse: the pointer is the baton tip; the keyboard stands in for the
     free hand (hold Shift to raise it for a cue, Arrow Up/Down to move it).
   Output samples are in "body units": origin at the middle of your shoulders,
   x to the right as you see yourself in the mirror, y downward, 1 unit =
   your shoulder width. Gesture size is then independent of how far you
   stand from the camera. */
(function () {
  const VENDOR = 'vendor/mediapipe/';
  const LM = { lShoulder: 11, rShoulder: 12, lWrist: 15, rWrist: 16, lIndex: 19, rIndex: 20 };

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src; s.async = false;
      s.onload = resolve;
      s.onerror = () => reject(new Error('Missing file: ' + src + '. Unzip the whole folder and keep its structure.'));
      document.head.appendChild(s);
    });
  }
  function b64ToBytes(b64) {
    const bin = atob(b64), out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  let enginePromise = null;
  function loadEngine(onStatus) {
    if (enginePromise) return enginePromise;
    enginePromise = (async () => {
      if (!(window.WebAssembly && WebAssembly.validate)) throw new Error('This browser does not support WebAssembly. Use a current Chrome, Edge or Firefox.');
      onStatus && onStatus('Loading the pose tracker from this folder…');
      await loadScript(VENDOR + 'vision_bundle.js');
      await loadScript(VENDOR + 'vision_wasm_internal.js');
      const factory = window.ModuleFactory;
      await loadScript(VENDOR + 'vision_wasm_internal.wasm.js');
      await loadScript(VENDOR + 'pose_landmarker_lite.task.js');
      const wasmUrl = URL.createObjectURL(new Blob([b64ToBytes(window.__PODIUM_WASM_B64)], { type: 'application/wasm' }));
      const model = b64ToBytes(window.__PODIUM_POSE_B64);
      delete window.__PODIUM_WASM_B64; delete window.__PODIUM_POSE_B64;
      const { PoseLandmarker } = window.MPVision;
      return async (delegate) => {
        window.ModuleFactory = factory; // MediaPipe consumes this global on each create
        return PoseLandmarker.createFromOptions({ wasmLoaderPath: '', wasmBinaryPath: wasmUrl }, {
          baseOptions: { modelAssetBuffer: model, delegate },
          runningMode: 'VIDEO', numPoses: 1,
          minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
        });
      };
    })();
    enginePromise.catch(() => { enginePromise = null; });
    return enginePromise;
  }

  class Tracker {
    constructor(stage, video) {
      this.stage = stage; this.video = video;
      this.mode = null; this.hand = 'right';
      this.frame = { cx: 0, cy: 0, sw: 100 };
      this.landmarks = null; this.visible = false; this.last = null;
      this._lastVideoTime = -1; this._mouse = null;
      this.keys = { raise: false, up: false, down: false, fy: 1.1, lastT: performance.now() };
      this.onMouse = (e) => {
        const r = this.stage.getBoundingClientRect();
        this._mouse = { x: e.clientX - r.left, y: e.clientY - r.top, t: performance.now() };
      };
      const key = (down) => (e) => {
        if (this.mode !== 'mouse' || (e.target && e.target.closest && e.target.closest('input,select,textarea'))) return;
        if (e.key === 'Shift') this.keys.raise = down;
        else if (e.key === 'ArrowUp') { this.keys.up = down; e.preventDefault(); }
        else if (e.key === 'ArrowDown') { this.keys.down = down; e.preventDefault(); }
      };
      addEventListener('keydown', key(true)); addEventListener('keyup', key(false));
    }

    async startCamera(onStatus) {
      this.stop();
      const make = await loadEngine(onStatus);
      onStatus && onStatus('Opening the camera…');
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('This browser cannot open the camera from a local file. Try Chrome or Edge, or use the optional start script (see README).');
      this.stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' }, audio: false });
      this.video.srcObject = this.stream;
      await this.video.play();
      onStatus && onStatus('Starting the pose tracker…');
      if (!this.landmarker) {
        try { this.landmarker = await make('GPU'); } catch (e) { console.warn('GPU delegate failed, using CPU', e); this.landmarker = await make('CPU'); }
      }
      this.mode = 'camera'; this._init = false;
      this.stage.classList.add('has-camera');
    }

    startMouse() {
      this.stop();
      this.mode = 'mouse';
      this.stage.addEventListener('pointermove', this.onMouse);
      this.stage.classList.add('has-mouse');
    }

    // Turns the camera fully off: the browser's camera light goes out.
    stop() {
      if (this.stream) { this.stream.getTracks().forEach((t) => t.stop()); this.stream = null; this.video.srcObject = null; }
      this.stage.removeEventListener('pointermove', this.onMouse);
      this.stage.classList.remove('has-camera', 'has-mouse');
      this.mode = null; this.visible = false; this.landmarks = null; this.last = null;
    }

    // Where the camera picture actually sits inside the stage (letterboxed, not cropped).
    contentRect() {
      const W = this.stage.clientWidth, H = this.stage.clientHeight, v = this.video;
      if (this.mode !== 'camera' || !v.videoWidth) return { x: 0, y: 0, w: W, h: H };
      const s = Math.min(W / v.videoWidth, H / v.videoHeight), w = v.videoWidth * s, h = v.videoHeight * s;
      return { x: (W - w) / 2, y: (H - h) / 2, w, h };
    }

    toScreen(ux, uy, frame) { const f = frame || this.frame; return [f.cx + ux * f.sw, f.cy + uy * f.sw]; }
    snapshot() { return { ...this.frame }; }

    _keyboardFree(now) {
      const k = this.keys, dt = Math.min(0.1, (now - k.lastT) / 1000);
      k.lastT = now;
      if (k.up) k.fy = Math.max(-0.6, k.fy - 1.4 * dt);
      if (k.down) k.fy = Math.min(1.3, k.fy + 1.4 * dt);
      const side = this.hand === 'left' ? 1 : -1;
      return { x: side * 0.9, y: k.raise ? -0.45 : k.fy, visible: true };
    }

    /* Call once per animation frame. Returns a sample
       {t (performance ms), x, y, visible, free:{x,y,visible}} or null. */
    update() {
      const W = this.stage.clientWidth, H = this.stage.clientHeight;
      const now = performance.now();
      if (this.mode === 'mouse') {
        const f = this.frame, O = window.Podium.Patterns.ORIGIN;
        if (this.mouseFrameFn) Object.assign(f, this.mouseFrameFn(W, H));
        else { f.sw = H / 3.4; f.cx = W / 2 - (this.hand === 'left' ? -O[0] : O[0]) * f.sw; f.cy = H / 2 - (O[1] + 0.45) * f.sw; }
        const m = this._mouse;
        if (!m) return null;
        const fresh = m !== this._lastMouse;
        this._lastMouse = m;
        this.visible = true;
        return (this.last = { t: fresh ? m.t : now, x: (m.x - f.cx) / f.sw, y: (m.y - f.cy) / f.sw, visible: true, free: this._keyboardFree(now) });
      }
      if (this.mode !== 'camera' || !this.landmarker) return null;
      const v = this.video;
      if (v.readyState < 2 || v.currentTime === this._lastVideoTime) return null;
      this._lastVideoTime = v.currentTime;
      const res = this.landmarker.detectForVideo(v, now);
      const lm = res.landmarks && res.landmarks[0];
      const R = this.contentRect();
      const px = (p) => [R.x + (1 - p.x) * R.w, R.y + p.y * R.h];
      if (!lm) { this.visible = false; this.landmarks = null; return (this.last = { t: now, visible: false }); }
      this.landmarks = lm.map((p) => { const q = px(p); return [q[0], q[1], p.visibility ?? 1]; });
      const L = this.landmarks;
      const ls = L[LM.lShoulder], rs = L[LM.rShoulder];
      const sw = Math.hypot(ls[0] - rs[0], ls[1] - rs[1]);
      const f = this.frame, a = this._init ? 0.15 : 1;
      this._init = true;
      f.cx += ((ls[0] + rs[0]) / 2 - f.cx) * a;
      f.cy += ((ls[1] + rs[1]) / 2 - f.cy) * a;
      f.sw += (Math.max(20, sw) - f.sw) * a;
      const left = this.hand === 'left';
      const hand = (w, ix) => ({ x: ((w[0] + ix[0]) / 2 - f.cx) / f.sw, y: ((w[1] + ix[1]) / 2 - f.cy) / f.sw, vis: w[2] });
      const b = left ? hand(L[LM.lWrist], L[LM.lIndex]) : hand(L[LM.rWrist], L[LM.rIndex]);
      const o = left ? hand(L[LM.rWrist], L[LM.rIndex]) : hand(L[LM.lWrist], L[LM.lIndex]);
      const sv = Math.min(ls[2], rs[2]);
      this.visible = Math.min(b.vis, sv) > 0.4;
      return (this.last = { t: now, x: b.x, y: b.y, visible: this.visible, free: { x: o.x, y: o.y, visible: Math.min(o.vis, sv) > 0.4 } });
    }
  }

  window.Podium = window.Podium || {};
  window.Podium.Tracker = Tracker;
  window.Podium.loadEngine = loadEngine;
})();
