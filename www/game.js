
(function () {
  "use strict";

  // ------------------------------------------------------------------
  // 1. Audio Engine (Web Audio API, no external files)
  // ------------------------------------------------------------------
  let audioCtx = null;
  let muted = false;
  let oceanGain = null;

  function initAudio() {
    if (audioCtx) {
      if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      audioCtx = new AC();
      // Soft coastal wave ambience (filtered noise)
      const bufSize = audioCtx.sampleRate * 2;
      const buf = audioCtx.createBuffer(1, bufSize, audioCtx.sampleRate);
      const data = buf.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufSize; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.02 * white) / 1.02;
        lastOut = data[i];
        data[i] *= 2.4;
      }
      const noise = audioCtx.createBufferSource();
      noise.buffer = buf;
      noise.loop = true;
      const filter = audioCtx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 340;
      oceanGain = audioCtx.createGain();
      oceanGain.gain.value = muted ? 0 : 0.08;
      // Gentle wave swell LFO
      const lfo = audioCtx.createOscillator();
      lfo.frequency.value = 0.14;
      const lfoGain = audioCtx.createGain();
      lfoGain.gain.value = 0.03;
      lfo.connect(lfoGain).connect(oceanGain.gain);
      noise.connect(filter).connect(oceanGain).connect(audioCtx.destination);
      noise.start();
      lfo.start();
    } catch (e) {
      audioCtx = null;
    }
  }

  function playTone(type, f1, f2, dur, vol) {
    if (muted || !audioCtx) return;
    const t = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f1, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g).connect(audioCtx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function sfxSlash() { playTone("sawtooth", 420, 120, 0.14, 0.08); }
  function sfxDash() { playTone("triangle", 220, 560, 0.16, 0.09); }
  function sfxJump() { playTone("sine", 260, 480, 0.13, 0.08); }
  let _noiseBuf = null;
  function _getNoiseBuf() {
    if (!audioCtx) return null;
    if (!_noiseBuf) {
      const len = Math.floor(audioCtx.sampleRate * 0.25);
      _noiseBuf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
      const d = _noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    return _noiseBuf;
  }
  // Surface-aware crisp footstep SFX (sand / grass / wood / stone)
  function sfxFootstep(surface) {
    if (muted || !audioCtx) return;
    const t = audioCtx.currentTime;
    const nb = _getNoiseBuf();
    if (!nb) return;
    const src = audioCtx.createBufferSource();
    src.buffer = nb;
    const flt = audioCtx.createBiquadFilter();
    const g = audioCtx.createGain();
    if (surface === "wood") {
      flt.type = "bandpass";
      flt.frequency.value = 340 + Math.random() * 70;
      flt.Q.value = 1.6;
      g.gain.setValueAtTime(0.08, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      playTone("sine", 145, 72, 0.07, 0.05);
    } else if (surface === "stone") {
      flt.type = "bandpass";
      flt.frequency.value = 1150 + Math.random() * 320;
      flt.Q.value = 1.3;
      g.gain.setValueAtTime(0.055, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
    } else {
      // Soft beach sand / grass crunch
      flt.type = "bandpass";
      flt.frequency.value = 620 + Math.random() * 260;
      flt.Q.value = 0.85;
      g.gain.setValueAtTime(0.06, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
    }
    src.connect(flt).connect(g).connect(audioCtx.destination);
    src.start(t);
    src.stop(t + 0.11);
  }
  function sfxLand(surface) {
    if (muted || !audioCtx) return;
    playTone("sine", 130, 52, 0.11, 0.075);
    sfxFootstep(surface);
  }
  let stepTimer = 0;
  let _sfxWasGrounded = true;
  function sfxFrost() { playTone("triangle", 980, 1520, 0.28, 0.07); playTone("sine", 660, 1320, 0.35, 0.06); }
  function sfxUlt() { playTone("sawtooth", 140, 55, 0.45, 0.12); playTone("triangle", 520, 210, 0.35, 0.08); }

  // Procedural Train Audio (Web Audio API, 0 KB external file, spatial proximity!)
  let trainNoiseBuf = null;
  let lastTrainChugPhase = 0;
  let trainWhistleCooldown = 9.0;

  function ensureTrainNoise() {
    if (!audioCtx || trainNoiseBuf) return;
    const len = Math.floor(audioCtx.sampleRate * 0.25);
    trainNoiseBuf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const data = trainNoiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }

  function sfxTrainChug(vol) {
    if (muted || !audioCtx || vol < 0.008) return;
    ensureTrainNoise();
    if (!trainNoiseBuf) return;
    const now = audioCtx.currentTime;
    const src = audioCtx.createBufferSource();
    src.buffer = trainNoiseBuf;
    const bp = audioCtx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(320 + Math.random() * 55, now);
    bp.Q.value = 1.6;
    const g = audioCtx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(vol * 0.14, now + 0.018);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
    src.connect(bp).connect(g).connect(audioCtx.destination);
    src.start(now);
    src.stop(now + 0.16);
  }

  function sfxTrainWhistle(vol) {
    if (muted || !audioCtx || vol < 0.02) return;
    const now = audioCtx.currentTime;
    // Warm vintage steam chord (D5 + F#5 + A5)
    const freqs = [587.3, 739.9, 880.0];
    freqs.forEach(function (f, idx) {
      const osc = audioCtx.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(f * 0.985, now);
      osc.frequency.exponentialRampToValueAtTime(f, now + 0.12);
      const lp = audioCtx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 1400;
      const g = audioCtx.createGain();
      const peak = vol * (idx === 0 ? 0.075 : 0.045);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(peak, now + 0.10);
      g.gain.setValueAtTime(peak * 0.9, now + 0.52);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);
      osc.connect(lp).connect(g).connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 1.0);
    });
  }

  window._ssInitAudio = function () { initAudio(); };
  window._ssSetMuted = function (val) {
    muted = !!val;
    if (oceanGain && audioCtx) {
      oceanGain.gain.setTargetAtTime(muted ? 0 : 0.08, audioCtx.currentTime, 0.05);
    }
  };

  function sfxChime() {
    playTone("sine", 523.25, 523.25, 0.35, 0.09);
    setTimeout(() => playTone("sine", 659.25, 659.25, 0.38, 0.09), 90);
    setTimeout(() => playTone("sine", 783.99, 783.99, 0.5, 0.09), 180);
  }

  // ------------------------------------------------------------------
  // 2. Scene, Renderer & Lightweight Lighting Presets
  // ------------------------------------------------------------------
  const canvas = document.getElementById("scene-canvas");
  const container = document.getElementById("game-container");
  const renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  // Critical Mali-G52 MC2 / Android WebView fix: force mat4 uniform array skinning (88 vec4s for 22 bones)
  // instead of OES_texture_float vertex boneTexture, which silently draws 0 pixels on several mobile GPUs!
  // JANGAN matikan floatVertexTextures: skinning karakter (bone texture)
  // jadi rusak dan Klee tidak kelihatan sama sekali.
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.2, 260);
  scene.fog = new THREE.FogExp2(0x9fd4f7, 0.0027);

  const hemiLight = new THREE.HemisphereLight(0x8fd0ff, 0x6fae4e, 0.66);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xffe7b8, 1.12);
  sunLight.position.set(28, 36, 18);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = 2048;
  sunLight.shadow.mapSize.height = 2048;
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 120;
  const d = 30;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.bias = -0.0004;
  if ("normalBias" in sunLight.shadow) sunLight.shadow.normalBias = 0.06;
  sunLight.shadow.radius = 4.5;
  scene.add(sunLight);
  scene.add(sunLight.target);
  // Active Sun Offset Vector synced with time-of-day presets (Siang / Senja / Malam)
  const _sunOffsets = [
    new THREE.Vector3(28, 38, 18),   // 0: Siang (bright high sun)
    new THREE.Vector3(-42, 16, 18),  // 1: Senja (low golden west sun = long dramatic shadows!)
    new THREE.Vector3(-18, 34, -22)  // 2: Malam (cool angled moonlight)
  ];
  const _activeSunOffset = _sunOffsets[0].clone();

  // Subtle rim light for anime crispness
  const rimLight = new THREE.DirectionalLight(0x7cc8ff, 0.34);
  rimLight.position.set(-20, 12, -16);
  scene.add(rimLight);

  // Dimension root groups (GTA-SA clean culling: only active dimension renders!)
  const beachWorld = new THREE.Group();
  scene.add(beachWorld);
  const townWorld = new THREE.Group();
  townWorld.visible = false;
  scene.add(townWorld);
  const neonWorld = new THREE.Group();
  neonWorld.visible = false;
  scene.add(neonWorld);
  const parkWorld = new THREE.Group();
  parkWorld.visible = false;
  scene.add(parkWorld);
  const parkReturnPortalPos = { x: 0.0, z: 26.0 };
  let parkReturnRing = null;
  let parkMotes = null;
  let currentDim = "beach"; // "beach" | "town" | "neon"
  let portalCooldown = 0;
  // Interactive Seat Registry (all chairs & benches across all dimensions!)
  const sitSpots = []; // { dim, x, z, y, yaw, label }
  let isSitting = false;
  let activeSeat = null;
  let nearestSeat = null;
  let sitTransitionTimer = 0; // >0 playing Sit Down, <0 playing Stand Up
  const sitBtn = document.getElementById("btn-sit");
  function makeSoftGlowTex(innerHex, midHex) {
    const cv = document.createElement("canvas");
    cv.width = 128; cv.height = 128;
    const ctx = cv.getContext("2d");
    const gr = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    gr.addColorStop(0, innerHex);
    gr.addColorStop(0.45, midHex);
    gr.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(cv);
  }
  const glowCyanTex = makeSoftGlowTex("rgba(180,250,255,0.95)", "rgba(56,220,255,0.35)");
  const glowPinkTex = makeSoftGlowTex("rgba(255,220,240,0.95)", "rgba(255,130,200,0.35)");
  const glowWarmTex = makeSoftGlowTex("rgba(255,245,200,0.9)", "rgba(255,200,100,0.28)");
  const portalHalos = [];

  // Dynamic Weather System (Helio G88 ultra-light: 1 draw call rain + 1 draw call fireflies!)
  let weatherIdx = 0; // 0 = Cerah, 1 = Kabut, 2 = Hujan
  const weatherPresets = [
    { name: "Cerah", icon: "🌤️", fogMul: 1.0, sunMul: 1.0, skyTint: null },
    { name: "Kabut", icon: "🌫️", fogMul: 3.1, sunMul: 0.72, skyTint: 0xd8e4ef },
    { name: "Hujan", icon: "🌧️", fogMul: 2.35, sunMul: 0.58, skyTint: 0x8ea2b8 }
  ];

  // Rain streaks (220 diagonal falling lines centered around player)
  const RAIN_COUNT = 220;
  const rainPos = new Float32Array(RAIN_COUNT * 2 * 3);
  const rainOffsets = new Float32Array(RAIN_COUNT * 3);
  for (let i = 0; i < RAIN_COUNT; i++) {
    const ox = (Math.random() - 0.5) * 36;
    const oy = Math.random() * 18;
    const oz = (Math.random() - 0.5) * 36;
    rainOffsets[i * 3] = ox;
    rainOffsets[i * 3 + 1] = oy;
    rainOffsets[i * 3 + 2] = oz;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute("position", new THREE.BufferAttribute(rainPos, 3));
  const rainMat = new THREE.LineBasicMaterial({ color: 0xcbe8ff, transparent: true, opacity: 0.48, depthWrite: false });
  const rainLines = new THREE.LineSegments(rainGeo, rainMat);
  rainLines.visible = false;
  rainLines.frustumCulled = false;
  scene.add(rainLines);

  // Fireflies (48 warm golden-green glowing dots at night!)
  const FLY_COUNT = 48;
  const flyPos = new Float32Array(FLY_COUNT * 3);
  const flySeed = [];
  for (let i = 0; i < FLY_COUNT; i++) {
    flySeed.push({
      ox: (Math.random() - 0.5) * 28,
      oy: 0.7 + Math.random() * 3.8,
      oz: (Math.random() - 0.5) * 28,
      ph: Math.random() * Math.PI * 2,
      sp: 0.6 + Math.random() * 0.9
    });
  }
  const flyGeo = new THREE.BufferGeometry();
  flyGeo.setAttribute("position", new THREE.BufferAttribute(flyPos, 3));
  const flyMat = new THREE.PointsMaterial({
    map: glowWarmTex, color: 0xd9ff73, size: 0.55,
    transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false
  });
  const fireflies = new THREE.Points(flyGeo, flyMat);
  fireflies.visible = false;
  fireflies.frustumCulled = false;
  scene.add(fireflies);

  // Twinkling anime starfield (1 draw call, auto-visible at Malam & Neon Skyline!)
  const STAR_COUNT = 180;
  const starPos = new Float32Array(STAR_COUNT * 3);
  for (let i = 0; i < STAR_COUNT; i++) {
    const th = Math.random() * Math.PI * 2;
    const ph = 0.08 + Math.random() * 0.44;
    const rad = 115 + Math.random() * 25;
    starPos[i * 3] = Math.cos(th) * Math.cos(ph) * rad;
    starPos[i * 3 + 1] = Math.sin(ph) * rad + 8;
    starPos[i * 3 + 2] = Math.sin(th) * Math.cos(ph) * rad;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({ color: 0xfff8e7, size: 1.15, transparent: true, opacity: 0.85, depthWrite: false, fog: false });
  const starField = new THREE.Points(starGeo, starMat);
  starField.visible = false;
  starField.frustumCulled = false;
  scene.add(starField);
  const _particleDummy = new THREE.Object3D();

  // Graphics mode toggle (Helio G88 friendly)
  let highGfx = false;
  const btnGfx = document.getElementById("btn-gfx");
  const gfxLabel = document.getElementById("gfx-label");

  // Time-of-day presets
  const timePresets = [
    {
      name: "Siang", icon: "☀️",
      fog: 0x78c4fa, skyTop: 0x1a68d6, skyMid: 0x4ea6f5, skyBot: 0xbce6ff,
      sunCol: 0xffe1a0, sunInt: 1.25, hemiSky: 0x6ec4ff, hemiGnd: 0x4c7c2c, hemiInt: 0.54,
      waterShallow: 0x22c8c4, waterDeep: 0x0b5f87, windowGlow: 0xffcf63, exposure: 0.94
    },
    {
      name: "Senja", icon: "🌅",
      fog: 0xe68d6a, skyTop: 0x413275, skyMid: 0xd96159, skyBot: 0xffb366,
      sunCol: 0xff9b4a, sunInt: 1.28, hemiSky: 0xffb58a, hemiGnd: 0x4f3d42, hemiInt: 0.52,
      waterShallow: 0x2d9fa8, waterDeep: 0x123e5e, windowGlow: 0xffb740, exposure: 0.96
    },
    {
      name: "Malam", icon: "🌙",
      fog: 0x132242, skyTop: 0x070f24, skyMid: 0x122347, skyBot: 0x223b66,
      sunCol: 0x99c6ff, sunInt: 0.58, hemiSky: 0x4a6db5, hemiGnd: 0x1a263a, hemiInt: 0.44,
      waterShallow: 0x18566e, waterDeep: 0x081e36, windowGlow: 0xffca57, exposure: 0.92
    }
  ];
  let timeIdx = 0;

  // ------------------------------------------------------------------
  // 3. Sky Dome using user's Anime Skybox (1536x768 optimized for Helio G88)
  // ------------------------------------------------------------------
  const skyTex = new THREE.TextureLoader().load("./assets/skybox_4k.jpg");
  skyTex.encoding = THREE.sRGBEncoding;
  const skyUniforms = {
    uTopColor: { value: new THREE.Color(timePresets[0].skyTop) },
    uMidColor: { value: new THREE.Color(timePresets[0].skyMid) },
    uBotColor: { value: new THREE.Color(timePresets[0].skyBot) },
    uTime: { value: 0 }
  };
  const skyGeo = new THREE.SphereGeometry(210, 32, 20);
  const skyMat = new THREE.MeshBasicMaterial({
    map: skyTex,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    color: 0xffffff
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.rotation.y = 2.15; // Frame the big fluffy clouds & sun nicely over the ocean!
  scene.add(skyDome);

  // ------------------------------------------------------------------
  // 4. Shared Terrain Height & Coastline Math
  // ------------------------------------------------------------------
  // Shoreline curves organically along Z
  function shorelineX(z) {
    return 1.8 + Math.sin(z * 0.055) * 2.4 + Math.cos(z * 0.025 + 0.6) * 1.6;
  }
  function pathCenterX(z) {
    return shorelineX(z) - 6.8 + Math.sin(z * 0.07) * 1.5;
  }
  // Shared Neighborhood Diorama placement (flush level terrace!)
  const dioramaPos = { x: -24.5, z: 18.5 };
  const dioramaRot = 0.72;
  const dioramaHalf = 12.0;
  const dioramaGroundY = 1.45;
  const dioramaCos = Math.cos(dioramaRot);
  const dioramaSin = Math.sin(dioramaRot);
  function worldToDioramaLocal(x, z) {
    const dx = x - dioramaPos.x;
    const dz = z - dioramaPos.z;
    return {
      lx: dx * dioramaCos - dz * dioramaSin,
      lz: dx * dioramaSin + dz * dioramaCos
    };
  }
  const dioramaHouses = [
    { xMin: -9.85, xMax: -2.35, zMin: -9.45, zMax: -4.15 }, // NW house
    { xMin:  0.95, xMax:  9.55, zMin: -9.95, zMax: -4.15 }, // NE house
    { xMin: -8.25, xMax: -2.30, zMin:  4.15, zMax:  8.95 }, // SW house
    { xMin:  1.90, xMax:  7.05, zMin:  4.15, zMax:  9.45 }  // SE house
  ];

  function getTerrainHeight(x, z) {
    const sx = shorelineX(z);
    const dx = x - sx; // positive = ocean side, negative = land side
    let h = 0;
    if (dx > 0) {
      // Smooth beach slope under turquoise water
      h = -Math.min(2.8, dx * 0.18 + dx * dx * 0.004);
    } else {
      const landDist = -dx;
      // Gentle rise from wet sand to grassy meadow (jenuh, bukan linear terus)
      h = Math.min(1.15, landDist * 0.14) + Math.min(2.0, Math.max(0, (landDist - 12) * 0.045));
      // Soft rolling meadow undulation away from cottage flat pad
      const distCottage = Math.hypot(x + 9.2, z - 2.0);
      const flatMask = Math.min(1, Math.max(0, (distCottage - 5.5) / 5.0));
      h += (Math.sin(x * 0.085) * Math.cos(z * 0.075) * 0.45) * flatMask;
      // Bukit-bukit landai di area main: naik perlahan lalu jenuh di
      // ketinggian wajar, dengan undulasi multi-skala supaya terasa
      // seperti perbukitan alami, bukan dinding. Gunung sungguhan
      // hanya ada sebagai latar jauh (geometri prosedural di bawah).
      if (landDist > 24) {
        const t = landDist - 24;
        const saturate = 1 - Math.exp(-t / 42);
        const rolling = 0.78 + 0.22 * Math.sin(z * 0.045 + 1.3) * Math.cos(x * 0.03);
        h += 5.6 * saturate * rolling;
        h += (Math.sin(x * 0.045 + z * 0.02) * Math.cos(z * 0.05) * 0.32 +
              Math.sin((x + z) * 0.021) * 0.42) * saturate;
      }
      // (Neighborhood Diorama moved to its own dedicated Sakura Hills dimension!)
    }
    return h;
  }

  // ------------------------------------------------------------------
  // 4B. Scenic Looping Railway Spline (follows exact terrain & hills!)
  // ------------------------------------------------------------------
  const railWaypointsXZ = [
    [-5, -62],   // North coast straight
    [-10, -96],  // North Blossom Coast Meadow vista
    [-38, -116], // Far north meadow panoramic curve
    [-78, -104], // NW highland descent
    [-98, -68],  // Far NW ridge behind sakura hills
    [-106, -18], // West Highland Windmill Valley pass
    [-106, 34],  // Far west rolling grassland
    [-96, 86],   // SW ridge entering South Meadow
    [-64, 114],  // Far south Oceanview Grassland curve
    [-22, 118],  // Behind South Cliffside Viewpoint
    [-3, 94],    // SE Oceanview Meadow straight beside the sea!
    [-2.5, 58],  // Passing South Picnic area
    [-3, 28],    // Passing east of Neighborhood Diorama
    [-2.5, 8],   // Passing waterfront path
    [-3, -16],   // Passing east of Shrine
    [-4, -38]    // Approaching North coast curve
  ];
  const railControlPts = [];
  for (let i = 0; i < railWaypointsXZ.length; i++) {
    const wx = railWaypointsXZ[i][0];
    const wz = railWaypointsXZ[i][1];
    railControlPts.push(new THREE.Vector3(wx, getTerrainHeight(wx, wz) + 0.14, wz));
  }
  const railCurve = new THREE.CatmullRomCurve3(railControlPts, true, "centripetal");
  const railTotalLen = railCurve.getLength();
  // Pre-sample dense terrain-hugging points along the loop (for exact hill conformance & grass clearing!)
  const RAIL_SAMPLE_N = 260;
  const railSamples = [];
  for (let i = 0; i < RAIL_SAMPLE_N; i++) {
    const p = railCurve.getPointAt(i / RAIL_SAMPLE_N);
    // Clamp directly to live terrain height so track NEVER pierces through hills or floats!
    p.y = getTerrainHeight(p.x, p.z) + 0.10;
    railSamples.push(p);
  }
  function getRailHeightAt(x, z) {
    return getTerrainHeight(x, z) + 0.10;
  }
  function distToRail(x, z) {
    let minD2 = 1e9;
    for (let i = 0; i < railSamples.length; i++) {
      const s = railSamples[i];
      const dx = x - s.x, dz = z - s.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < minD2) minD2 = d2;
    }
    return Math.sqrt(minD2);
  }
  // Geser titik keluar koridor rel (kereta lebarnya ~2 m, ballast ~4 m)
  // supaya tiang/benda tidak lagi tertimpa rel atau tertabrak kereta.
  function clearOfRail(x, z, minDist) {
    minDist = minDist || 2.7;
    let best = null, minD2 = 1e9;
    for (let i = 0; i < railSamples.length; i++) {
      const sm = railSamples[i];
      const dx = x - sm.x, dz = z - sm.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < minD2) { minD2 = d2; best = sm; }
    }
    const d = Math.sqrt(minD2);
    if (!best || d >= minDist) return [x, z];
    if (d < 0.001) return [best.x - minDist, z];
    return [best.x + (x - best.x) / d * minDist, best.z + (z - best.z) / d * minDist];
  }

  // Procedural stylized ground texture (zero noise mud, clean painterly strokes)
  function createTerrainMesh() {
    const geo = new THREE.PlaneGeometry(380, 440, 176, 204);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cSandWet = new THREE.Color(0xb88f59);
    const cSand = new THREE.Color(0xe0b26e);
    const cPath = new THREE.Color(0xb67f48);
    const cPathEdge = new THREE.Color(0x8e6f3b);
    const cGrass = new THREE.Color(0x3b8f2b);
    const cGrassSun = new THREE.Color(0x5db834);
    const cGrassDry = new THREE.Color(0x8fae3f);
    const cRock = new THREE.Color(0x8d8378);
    const cRockDark = new THREE.Color(0x6f665c);
    const cTmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = getTerrainHeight(x, z);
      pos.setY(i, y);

      const sx = shorelineX(z);
      const dx = x - sx;
      const px = Math.abs(x - pathCenterX(z));

      if (dx > -0.5) {
        const t = Math.min(1, Math.max(0, (dx + 0.5) / 2.5));
        cTmp.copy(cSand).lerp(cSandWet, t);
      } else if (dx > -4.2) {
        const t = Math.min(1, Math.max(0, (-dx - 0.5) / 3.7));
        cTmp.copy(cSand).lerp(cGrass, Math.pow(t, 1.8));
      } else {
        // Variasi rumput multi-skala supaya bukit tidak polos/bercorak besar
        const n = 0.5 + 0.5 * Math.sin(x * 0.14 + z * 0.11);
        const n2 = 0.5 + 0.5 * Math.sin(x * 0.55 - z * 0.42 + Math.sin(z * 0.23) * 2.1);
        const n3 = 0.5 + 0.5 * Math.sin(x * 1.7 + z * 1.35);
        cTmp.copy(cGrass).lerp(cGrassSun, n * 0.55 + n2 * 0.25);
        cTmp.lerp(cGrassDry, Math.max(0, n2 - 0.62) * 0.55);
        cTmp.offsetHSL(0, 0, (n3 - 0.5) * 0.018);
        // Lereng curam & dataran tinggi jadi batuan, bukan rumput hijau rata
        const slope = Math.max(
          Math.abs(getTerrainHeight(x + 1.6, z) - y),
          Math.abs(getTerrainHeight(x, z + 1.6) - y)) / 1.6;
        const rockT = Math.min(1, Math.max(0, (slope - 0.34) / 0.55));
        if (rockT > 0) cTmp.lerp(n2 > 0.5 ? cRock : cRockDark, rockT * 0.85);
        if (y > 7) cTmp.lerp(cRock, Math.min(0.45, (y - 7) / 26));
      }

      // Cozy dirt road curving along coastline
      if (dx < -3.0 && px < 2.2) {
        const pt = 1 - Math.min(1, px / 2.2);
        const roadBlend = Math.pow(pt, 1.15);
        const edgeCol = px > 1.35 ? cPathEdge : cPath;
        cTmp.lerp(edgeCol, roadBlend * 0.92);
      }

      // Flat warm earth right around cottage doorstep
      const dc = Math.hypot(x + 7.2, z - 2.2);
      if (dc < 3.4) {
        cTmp.lerp(cPath, (1 - dc / 3.4) * 0.55);
      }
      // Clear grass coloring directly under railway ballast corridor
      const rDist = distToRail(x, z);
      if (rDist < 2.25) {
        const rb = 1 - Math.max(0, (rDist - 1.1) / 1.15);
        cTmp.lerp(new THREE.Color(0x8a7965), Math.min(1, rb * 0.96));
      }

      colors[i * 3] = cTmp.r;
      colors[i * 3 + 1] = cTmp.g;
      colors[i * 3 + 2] = cTmp.b;
    }

    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const tc = document.createElement("canvas");
    tc.width = 256; tc.height = 256;
    const tctx = tc.getContext("2d");
    tctx.fillStyle = "#f6f6f2";
    tctx.fillRect(0, 0, 256, 256);
    // Sapuan bulat lembut seperti cat air — tanpa piksel kotak/gerigi
    for (let i = 0; i < 900; i++) {
      const a = 0.025 + Math.random() * 0.05;
      const r = 3 + Math.random() * 9;
      const gx = Math.random() * 256, gy = Math.random() * 256;
      const grad = tctx.createRadialGradient(gx, gy, 0, gx, gy, r);
      const col = Math.random() > 0.5 ? "255,255,255" : "96,128,72";
      grad.addColorStop(0, `rgba(${col},${a})`);
      grad.addColorStop(1, `rgba(${col},0)`);
      tctx.fillStyle = grad;
      tctx.beginPath(); tctx.arc(gx, gy, r, 0, Math.PI * 2); tctx.fill();
    }
    const tTex = new THREE.CanvasTexture(tc);
    tTex.wrapS = tTex.wrapT = THREE.RepeatWrapping;
    tTex.repeat.set(46, 54);
    tTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 4);
    tTex.encoding = THREE.sRGBEncoding;
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, map: tTex });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    return mesh;
  }
  beachWorld.add(createTerrainMesh());

  // ------------------------------------------------------------------
  // 4C. Terrain-Conforming Railway Track & Continuous Animated Train
  // Ultra-lightweight GTA-SA build (0 KB external GLB, ~3k tris, 60 FPS on Helio G88!)
  // Replaces unoptimized 20.5 MB / 655k-tri train_track.glb & 7.7 MB fused train.glb.
  // ------------------------------------------------------------------
  let trainProgress = 0.0;
  let trainWheelAngle = 0.0;
  const TRAIN_SPEED = 6.2; // meters/sec continuous loop!
  const RAIL_GAUGE = 0.68; // half-width between left & right steel rail
  const locoWheels = [];
  const locoCrankRods = [];
  const carWheels = [];
  const steamPuffs = [];
  let locoGroup = null;
  let carGroup = null;
  let steamTimer = 0;

  (function buildRailwayAndTrain() {
    // --- A. Sloped Gravel Ballast Embankment (hugs hills cleanly, zero floating!) ---
    const segs = RAIL_SAMPLE_N;
    const ballastVerts = [];
    const ballastIdx = [];
    const railLVerts = [];
    const railRVerts = [];
    const railIdx = [];

    const upVec = new THREE.Vector3(0, 1, 0);
    const tangent = new THREE.Vector3();
    const right = new THREE.Vector3();

    function sampleFrame(idx) {
      const iPrev = (idx - 1 + segs) % segs;
      const iNext = (idx + 1) % segs;
      const p = railSamples[idx];
      tangent.subVectors(railSamples[iNext], railSamples[iPrev]).normalize();
      right.crossVectors(tangent, upVec).normalize();
      return { p, right: right.clone(), tangent: tangent.clone() };
    }

    const frames = [];
    for (let i = 0; i < segs; i++) frames.push(sampleFrame(i));

    // Ballast profile: 4 vertices per cross-section (skirtL, topL, topR, skirtR)
    for (let i = 0; i <= segs; i++) {
      const f = frames[i % segs];
      const p = f.p, r = f.right;
      const topL = p.clone().addScaledVector(r, -1.25); topL.y += 0.04;
      const topR = p.clone().addScaledVector(r,  1.25); topR.y += 0.04;
      const skL  = p.clone().addScaledVector(r, -2.05); skL.y = getTerrainHeight(skL.x, skL.z) - 0.85;
      const skR  = p.clone().addScaledVector(r,  2.05); skR.y = getTerrainHeight(skR.x, skR.z) - 0.85;

      ballastVerts.push(
        skL.x, skL.y, skL.z,
        topL.x, topL.y, topL.z,
        topR.x, topR.y, topR.z,
        skR.x, skR.y, skR.z
      );

      // Left & Right Steel Rail ribbons
      const rL_in  = p.clone().addScaledVector(r, -RAIL_GAUGE - 0.08); rL_in.y += 0.22;
      const rL_out = p.clone().addScaledVector(r, -RAIL_GAUGE + 0.08); rL_out.y += 0.22;
      const rR_in  = p.clone().addScaledVector(r,  RAIL_GAUGE - 0.08); rR_in.y += 0.22;
      const rR_out = p.clone().addScaledVector(r,  RAIL_GAUGE + 0.08); rR_out.y += 0.22;

      railLVerts.push(rL_in.x, rL_in.y, rL_in.z, rL_out.x, rL_out.y, rL_out.z);
      railRVerts.push(rR_in.x, rR_in.y, rR_in.z, rR_out.x, rR_out.y, rR_out.z);

      if (i < segs) {
        const b0 = i * 4, b1 = (i + 1) * 4;
        // Left slope, top deck, right slope
        ballastIdx.push(b0, b1, b0 + 1, b0 + 1, b1, b1 + 1);
        ballastIdx.push(b0 + 1, b1 + 1, b0 + 2, b0 + 2, b1 + 1, b1 + 2);
        ballastIdx.push(b0 + 2, b1 + 2, b0 + 3, b0 + 3, b1 + 2, b1 + 3);

        const r0 = i * 2, r1 = (i + 1) * 2;
        railIdx.push(r0, r1, r0 + 1, r0 + 1, r1, r1 + 1);
      }
    }

    const ballastGeo = new THREE.BufferGeometry();
    ballastGeo.setAttribute("position", new THREE.Float32BufferAttribute(ballastVerts, 3));
    ballastGeo.setIndex(ballastIdx);
    ballastGeo.computeVertexNormals();
    const ballastMat = new THREE.MeshLambertMaterial({ color: 0x7e7060, side: THREE.DoubleSide });
    const _bm = new THREE.Mesh(ballastGeo, ballastMat); _bm.receiveShadow = true; beachWorld.add(_bm);

    const steelMat = new THREE.MeshStandardMaterial({ color: 0xc2cbd4, metalness: 0.72, roughness: 0.32, side: THREE.DoubleSide });
    const railLGeo = new THREE.BufferGeometry();
    railLGeo.setAttribute("position", new THREE.Float32BufferAttribute(railLVerts, 3));
    railLGeo.setIndex(railIdx);
    railLGeo.computeVertexNormals();
    beachWorld.add(new THREE.Mesh(railLGeo, steelMat));

    const railRGeo = new THREE.BufferGeometry();
    railRGeo.setAttribute("position", new THREE.Float32BufferAttribute(railRVerts, 3));
    railRGeo.setIndex(railIdx);
    railRGeo.computeVertexNormals();
    beachWorld.add(new THREE.Mesh(railRGeo, steelMat));

    // --- B. Wooden Sleepers / Ties (InstancedMesh = 1 draw call!) ---
    const tieCount = Math.floor(railTotalLen / 1.05);
    const tieGeo = new THREE.BoxGeometry(2.05, 0.12, 0.28);
    const tieMat = new THREE.MeshLambertMaterial({ color: 0x5c3e27 });
    const ties = new THREE.InstancedMesh(tieGeo, tieMat, tieCount);
    const dummy = new THREE.Object3D();
    const lookTarget = new THREE.Vector3();
    for (let i = 0; i < tieCount; i++) {
      const u = i / tieCount;
      const p = railCurve.getPointAt(u);
      p.y = getTerrainHeight(p.x, p.z) + 0.17;
      const pNext = railCurve.getPointAt((u + 0.004) % 1);
      pNext.y = getTerrainHeight(pNext.x, pNext.z) + 0.17;
      dummy.position.copy(p);
      lookTarget.copy(pNext);
      dummy.lookAt(lookTarget);
      dummy.updateMatrix();
      ties.setMatrixAt(i, dummy.matrix);
    }
    ties.receiveShadow = true; beachWorld.add(ties);

    // --- C. Helper to create a Spoked Rotating Wheel ---
    function createWheel(radius, width, rimColor, spokeColor) {
      const wg = new THREE.Group();
      const rim = new THREE.Mesh(
        new THREE.CylinderGeometry(radius, radius, width, 16),
        new THREE.MeshStandardMaterial({ color: rimColor, metalness: 0.55, roughness: 0.4 })
      );
      rim.rotation.z = Math.PI / 2;
      wg.add(rim);
      const hub = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 0.28, radius * 0.28, width + 0.05, 10),
        new THREE.MeshStandardMaterial({ color: 0xe6b84c, metalness: 0.65, roughness: 0.35 })
      );
      hub.rotation.z = Math.PI / 2;
      wg.add(hub);
      // Visible spokes so wheel spinning reads clearly while moving!
      const spokeMat = new THREE.MeshLambertMaterial({ color: spokeColor });
      for (let s = 0; s < 3; s++) {
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(width + 0.04, radius * 1.85, radius * 0.16), spokeMat);
        spoke.rotation.x = (s * Math.PI) / 3;
        wg.add(spoke);
      }
      return wg;
    }

    // --- D. Anime Stylized Steam Locomotive ---
    locoGroup = new THREE.Group();
    const redPaint = new THREE.MeshLambertMaterial({ color: 0xc93b32 });
    const creamPaint = new THREE.MeshLambertMaterial({ color: 0xf6eedf });
    const darkIron = new THREE.MeshStandardMaterial({ color: 0x2b313a, metalness: 0.6, roughness: 0.48 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xe5b952, metalness: 0.72, roughness: 0.3 });
    const glowWin = new THREE.MeshBasicMaterial({ color: 0xffe8a3 });

    // Chassis base
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.32, 4.35), darkIron);
    chassis.position.set(0, 0.72, 0);
    locoGroup.add(chassis);

    // Cylindrical Boiler
    const boiler = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.66, 2.55, 14), redPaint);
    boiler.rotation.x = Math.PI / 2;
    boiler.position.set(0, 1.48, 0.72);
    locoGroup.add(boiler);

    // Brass boiler bands
    [-0.1, 0.75, 1.55].forEach(function (bz) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.675, 0.035, 6, 16), brassMat);
      band.position.set(0, 1.48, bz);
      locoGroup.add(band);
    });

    // Smokebox nose + headlight
    const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.67, 0.67, 0.5, 14), darkIron);
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 1.48, 1.98);
    locoGroup.add(nose);

    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.18, 10), glowWin);
    lamp.rotation.x = Math.PI / 2;
    lamp.position.set(0, 1.62, 2.28);
    locoGroup.add(lamp);

    // Smokestack
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.16, 0.95, 10), darkIron);
    stack.position.set(0, 2.42, 1.62);
    locoGroup.add(stack);

    // Cowcatcher wedge
    const cow = new THREE.Mesh(new THREE.ConeGeometry(0.85, 0.85, 4), brassMat);
    cow.rotation.x = Math.PI / 2;
    cow.rotation.y = Math.PI / 4;
    cow.scale.set(1.15, 1.0, 0.55);
    cow.position.set(0, 0.52, 2.38);
    locoGroup.add(cow);

    // Engineer Cab
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.72, 1.65), creamPaint);
    cab.position.set(0, 1.72, -1.25);
    locoGroup.add(cab);
    const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.18, 1.95), redPaint);
    cabRoof.position.set(0, 2.66, -1.25);
    locoGroup.add(cabRoof);
    const winSide = new THREE.Mesh(new THREE.BoxGeometry(1.80, 0.58, 0.92), glowWin);
    winSide.position.set(0, 1.92, -1.22);
    locoGroup.add(winSide);

    // 3 pairs of Rotating Wheels on Locomotive
    const locoWheelSpecs = [
      { z:  1.45, r: 0.34 },
      { z:  0.15, r: 0.50 },
      { z: -1.15, r: 0.50 }
    ];
    locoWheelSpecs.forEach(function (ws) {
      const wL = createWheel(ws.r, 0.16, 0x2b313a, 0xd9483b);
      wL.position.set(-RAIL_GAUGE - 0.10, ws.r + 0.12, ws.z);
      locoGroup.add(wL);
      locoWheels.push({ mesh: wL, r: ws.r });

      const wR = createWheel(ws.r, 0.16, 0x2b313a, 0xd9483b);
      wR.position.set( RAIL_GAUGE + 0.10, ws.r + 0.12, ws.z);
      locoGroup.add(wR);
      locoWheels.push({ mesh: wR, r: ws.r });
    });

    // Side Connecting Piston Rods (oscillate with driving wheels!)
    [-1, 1].forEach(function (side) {
      const rod = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.10, 1.38), brassMat);
      rod.position.set(side * (RAIL_GAUGE + 0.22), 0.62, -0.50);
      locoGroup.add(rod);
      locoCrankRods.push({ mesh: rod, side: side, baseY: 0.62, baseZ: -0.50 });
    });

    beachWorld.add(locoGroup);

    // --- D2. Real train.glb High-Detail LOD0 (GTA-SA distance culling!) ---
    // Raw size: X=2.0 (length), Y=0.771 (height), Z=0.603 (width), node scale=4.719
    // Scaled by 0.62 -> ~5.85m long x 1.76m wide x 2.25m tall, fits our 1.36m gauge cleanly!
    const locoLodLow = new THREE.Group();
    while (locoGroup.children.length > 0) {
      locoLodLow.add(locoGroup.children[0]);
    }
    locoLodLow.traverse(function (o) { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); locoGroup.add(locoLodLow);

    // Keep rotating wheels visible on both LOD0 (train.glb) and LOD1 (low-poly)
    const wheelHolder = new THREE.Group();
    locoWheels.forEach(function (w) { wheelHolder.add(w.mesh); });
    locoCrankRods.forEach(function (cr) { wheelHolder.add(cr.mesh); });
    locoGroup.add(wheelHolder);

    const locoGlbHolder = new THREE.Group();
    locoGlbHolder.visible = false;
    locoGroup.add(locoGlbHolder);
    window._trainGlbHolder = locoGlbHolder;
    window._trainLodLow = locoLodLow;
    window._trainGlbLoaded = false;

    if (typeof THREE.GLTFLoader === "function") {
      const tLoader = new THREE.GLTFLoader();
      tLoader.load("./assets/train.glb", function (gltf) {
        const tModel = gltf.scene || gltf.scenes[0];
        // Rotate 90deg so train length (local X) faces forward (+Z), scale to track gauge
        tModel.rotation.y = Math.PI / 2;
        tModel.scale.setScalar(0.62);
        // Compute bottom offset safely via transform
        tModel.updateMatrixWorld(true);
        const tb = new THREE.Box3().setFromObject(tModel);
        if (isFinite(tb.min.y)) {
          tModel.position.y = -tb.min.y + 0.16;
        } else {
          tModel.position.y = 1.15;
        }
        tModel.traverse(function (o) {
          if (o.isMesh) {
            o.castShadow = false;
            o.receiveShadow = false;
            o.frustumCulled = true;
            if (o.material) {
              const mats = Array.isArray(o.material) ? o.material : [o.material];
              mats.forEach(function (m) {
                if (m.map) m.map.anisotropy = 1;
                if (m.normalMap) m.normalMap.anisotropy = 1;
                if (m.roughnessMap) m.roughnessMap.anisotropy = 1;
                if (m.metalnessMap) m.metalnessMap.anisotropy = 1;
              });
            }
          }
        });
        locoGlbHolder.add(tModel);
        window._trainGlbLoaded = true;
        locoGlbHolder.visible = true;
        locoLodLow.visible = false;
      }, undefined, function () {});
    }

    // --- E. Passenger Car (Linked smoothly behind locomotive!) ---
    carGroup = new THREE.Group();
    const carBody = new THREE.Mesh(new THREE.BoxGeometry(1.68, 1.48, 3.85), creamPaint);
    carBody.position.set(0, 1.52, 0);
    carGroup.add(carBody);
    const carStripe = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.28, 3.89), redPaint);
    carStripe.position.set(0, 1.02, 0);
    carGroup.add(carStripe);
    const carRoof = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.20, 4.10), redPaint);
    carRoof.position.set(0, 2.34, 0);
    carGroup.add(carRoof);
    const carWin = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.56, 3.15), glowWin);
    carWin.position.set(0, 1.66, 0);
    carGroup.add(carWin);
    const carBase = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.28, 3.85), darkIron);
    carBase.position.set(0, 0.68, 0);
    carGroup.add(carBase);

    [-1.2, 1.2].forEach(function (wz) {
      const r = 0.36;
      const wL = createWheel(r, 0.14, 0x2b313a, 0x8f9aa6);
      wL.position.set(-RAIL_GAUGE - 0.10, r + 0.12, wz);
      carGroup.add(wL);
      carWheels.push({ mesh: wL, r: r });

      const wR = createWheel(r, 0.14, 0x2b313a, 0x8f9aa6);
      wR.position.set( RAIL_GAUGE + 0.10, r + 0.12, wz);
      carGroup.add(wR);
      carWheels.push({ mesh: wR, r: r });
    });

    carGroup.traverse(function (o) { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); beachWorld.add(carGroup);

    // --- F. Lightweight Pooled Steam Puffs ---
    const puffGeo = new THREE.IcosahedronGeometry(0.26, 0);
    const puffMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.72 });
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(puffGeo, puffMat.clone());
      m.visible = false;
      beachWorld.add(m);
      steamPuffs.push({ mesh: m, age: 99, life: 1.6, vy: 1.1 });
    }
  })();

  // Stasiun di sisi barat rel dekat spawn (z=20): cari titik rel terdekat
  const STATION_XZ = { x: -2.7, z: 20 };
  let stationU = 0;
  (function findStationU() {
    let best = 1e9;
    for (let i = 0; i < railSamples.length; i++) {
      const d = Math.hypot(railSamples[i].x - STATION_XZ.x, railSamples[i].z - STATION_XZ.z);
      if (d < best) { best = d; stationU = i / railSamples.length; }
    }
  })();
  let trainSpeed = TRAIN_SPEED;
  let trainDwell = 0;       // sisa waktu berhenti di stasiun
  let trainStoppedOnce = false;
  window._hkTrainState = function () {
    return { speed: trainSpeed, dwell: trainDwell, progress: trainProgress, stationU: stationU };
  };

  function updateTrain(dt) {
    if (!locoGroup || !carGroup) return;
    // Profil kecepatan: melambat menjelang stasiun, berhenti 6 detik,
    // lalu berangkat lagi dengan akselerasi halus.
    let distToStation = (stationU - trainProgress + 1) % 1 * railTotalLen;
    if (trainDwell > 0) {
      trainDwell -= dt;
      trainSpeed = 0;
      if (trainDwell <= 0) trainStoppedOnce = true;
    } else {
      let targetSpeed = TRAIN_SPEED;
      if (!trainStoppedOnce && distToStation < 30) {
        targetSpeed = Math.max(0, TRAIN_SPEED * Math.min(1, distToStation / 26));
        if (distToStation < 0.35) {
          trainSpeed = 0;
          trainDwell = 6;
          if (Math.hypot(player.position.x - STATION_XZ.x, player.position.z - STATION_XZ.z) < 45) {
            showToast("🚂 Kereta tiba di Stasiun Sunny Shore");
            sfxTrainWhistle(0.5);
          }
        }
      }
      if (distToStation > 60) trainStoppedOnce = false;
      const rate = targetSpeed > trainSpeed ? 1.1 : 2.2; // berangkat pelan, rem lebih tegas
      trainSpeed += Math.max(-rate * dt, Math.min(rate * dt, targetSpeed - trainSpeed));
    }
    const du = (trainSpeed * dt) / Math.max(railTotalLen, 1);
    trainProgress = (trainProgress + du) % 1.0;
    if (!isFinite(trainProgress)) trainProgress = 0;

    // GTA-SA LOD distance culling: real train.glb within 68m, low-poly LOD1 beyond 68m!
    if (window._trainGlbLoaded && window._trainGlbHolder && window._trainLodLow) {
      const distCam = Math.hypot(
        camera.position.x - locoGroup.position.x,
        camera.position.z - locoGroup.position.z
      );
      const useHigh = distCam < 68.0;
      if (window._trainGlbHolder.visible !== useHigh) {
        window._trainGlbHolder.visible = useHigh;
        window._trainLodLow.visible = !useHigh;
      }
    }

    // Position & slope-align Locomotive
    const pL = railCurve.getPointAt(trainProgress);
    pL.y = getRailHeightAt(pL.x, pL.z);
    const pLNext = railCurve.getPointAt((trainProgress + 0.006) % 1.0);
    pLNext.y = getRailHeightAt(pLNext.x, pLNext.z);
    locoGroup.position.copy(pL);
    locoGroup.lookAt(pLNext);

    // Position & slope-align Passenger Car behind Locomotive
    const carLag = 4.9 / Math.max(railTotalLen, 1);
    const uCar = (trainProgress - carLag + 1.0) % 1.0;
    const pC = railCurve.getPointAt(uCar);
    pC.y = getRailHeightAt(pC.x, pC.z);
    const pCNext = railCurve.getPointAt((uCar + 0.006) % 1.0);
    pCNext.y = getRailHeightAt(pCNext.x, pCNext.z);
    carGroup.position.copy(pC);
    carGroup.lookAt(pCNext);

    // Kereta solid: pemain tidak bisa menembus loko/gerbong.
    // Kapsul tabrakan mengikuti arah rel di titik kereta.
    if (currentDim === "beach" && !isSitting) {
      const bodies = [
        { p: pL, pn: pLNext, half: 2.3 },
        { p: pC, pn: pCNext, half: 2.1 }
      ];
      for (let bi = 0; bi < bodies.length; bi++) {
        const b = bodies[bi];
        let tx = b.pn.x - b.p.x, tz = b.pn.z - b.p.z;
        const tl = Math.hypot(tx, tz) || 1;
        tx /= tl; tz /= tl;
        const dx = player.position.x - b.p.x;
        const dz = player.position.z - b.p.z;
        const along = Math.max(-b.half, Math.min(b.half, dx * tx + dz * tz));
        const cx = b.p.x + tx * along, cz = b.p.z + tz * along;
        let px = player.position.x - cx, pz = player.position.z - cz;
        const pd = Math.hypot(px, pz);
        const minD = 1.18;
        if (pd < minD && Math.abs(player.position.y - b.p.y) < 2.2) {
          if (pd < 0.001) { px = -tz; pz = tx; }
          const push = (minD - pd) / Math.max(pd, 0.001);
          player.position.x += px * push;
          player.position.z += pz * push;
        }
      }
    }

    // True Wheel Rotation synced to exact linear travel distance!
    const distMoved = trainSpeed * dt;
    trainWheelAngle += distMoved / 0.50;
    for (let i = 0; i < locoWheels.length; i++) {
      locoWheels[i].mesh.rotation.x += distMoved / locoWheels[i].r;
    }
    for (let i = 0; i < carWheels.length; i++) {
      carWheels[i].mesh.rotation.x += distMoved / carWheels[i].r;
    }
    // Reciprocating connecting rods synced with driving wheel crank!
    for (let i = 0; i < locoCrankRods.length; i++) {
      const cr = locoCrankRods[i];
      const ang = trainWheelAngle + (cr.side > 0 ? 0 : Math.PI * 0.5);
      cr.mesh.position.y = cr.baseY + Math.sin(ang) * 0.22;
      cr.mesh.position.z = cr.baseZ + Math.cos(ang) * 0.22;
    }

    // Spatial Train Audio synced with driving wheel rotation!
    const dPlayerTrain = Math.hypot(
      player.position.x - locoGroup.position.x,
      player.position.z - locoGroup.position.z
    );
    const trainVol = Math.max(0, 1 - dPlayerTrain / 50.0);
    const chugPhase = Math.floor(trainWheelAngle / (Math.PI * 0.5));
    if (chugPhase !== lastTrainChugPhase) {
      lastTrainChugPhase = chugPhase;
      if (trainVol > 0.02) sfxTrainChug(trainVol * trainVol);
    }
    trainWhistleCooldown -= dt;
    if (trainWhistleCooldown <= 0) {
      trainWhistleCooldown = 19.0 + Math.random() * 8.0;
      if (dPlayerTrain < 65.0) sfxTrainWhistle(Math.max(0.18, 1 - dPlayerTrain / 68.0));
    }

    // Steam puff spawning from smokestack
    steamTimer += dt;
    if (steamTimer > 0.24) {
      steamTimer = 0;
      for (let i = 0; i < steamPuffs.length; i++) {
        const sp = steamPuffs[i];
        if (sp.age >= sp.life) {
          sp.age = 0;
          const worldStack = new THREE.Vector3(0, 2.95, 1.62).applyMatrix4(locoGroup.matrixWorld);
          sp.mesh.position.copy(worldStack);
          sp.mesh.scale.setScalar(0.55);
          sp.mesh.material.opacity = 0.75;
          sp.mesh.visible = true;
          break;
        }
      }
    }
    for (let i = 0; i < steamPuffs.length; i++) {
      const sp = steamPuffs[i];
      if (sp.age < sp.life) {
        sp.age += dt;
        const p = sp.age / sp.life;
        sp.mesh.position.y += sp.vy * dt;
        sp.mesh.scale.setScalar(0.55 + p * 1.45);
        sp.mesh.material.opacity = Math.max(0, (1 - p) * 0.72);
        if (sp.age >= sp.life) sp.mesh.visible = false;
      }
    }
  }

  // ------------------------------------------------------------------
  // 5. Stylized Turquoise Ocean with Animated Shoreline Foam Shader
  // ------------------------------------------------------------------
  // Ocean Waves (adapted from vinish.dev CC BY 4.0 ocean-waves.js for Three.js r128 & Helio G88)
  const waterUniforms = {
    uTime: { value: 0 },
    uShallow: { value: new THREE.Color(timePresets[0].waterShallow) },
    uDeep: { value: new THREE.Color(timePresets[0].waterDeep) },
    uFoam: { value: new THREE.Color(0xf8ffff) },
    uSkyColor: { value: new THREE.Color(timePresets[0].skyMid) },
    uSunColor: { value: new THREE.Color(timePresets[0].sunCol) },
    uSunDir: { value: new THREE.Vector3(0.45, 0.7, 0.55).normalize() },
    uHeight: { value: 0.44 },
    uScale: { value: 0.55 },
    uFoamAmt: { value: 0.58 }
  };
  const waterGeo = new THREE.PlaneGeometry(140, 190, 96, 124);
  waterGeo.rotateX(-Math.PI / 2);
  waterGeo.translate(62, 0.04, 0);
  const waterMat = new THREE.ShaderMaterial({
    name: "OceanWaves",
    uniforms: waterUniforms,
    vertexShader: [
      "uniform float uTime; uniform float uHeight; uniform float uScale;",
      "varying vec3 vWorld;",
      "float waves(vec2 p, int n) {",
      "  float a = 0.0, w = 1.0, sum = 0.0, f = 1.0, ang = 0.0; p *= 0.42 * uScale;",
      "  for (int i = 0; i < 10; i++) {",
      "    if (i >= n) break;",
      "    vec2 d = vec2(sin(ang), cos(ang)); float x = dot(d, p) * f + uTime * (1.1 + 0.12 * float(i)), k = exp(sin(x) - 1.0);",
      "    p -= d * k * cos(x) * w * 0.32; a += k * w; sum += w; w *= 0.8; f *= 1.19; ang += 1232.4;",
      "  }",
      "  return a / sum;",
      "}",
      "void main() {",
      "  vec3 p = position;",
      "  vec4 wp0 = modelMatrix * vec4(p, 1.0);",
      "  p.y += (waves(wp0.xz, 6) - 0.35) * uHeight * 1.4;",
      "  vec4 wp = modelMatrix * vec4(p, 1.0);",
      "  vWorld = wp.xyz;",
      "  gl_Position = projectionMatrix * viewMatrix * wp;",
      "}"
    ].join("\n"),
    fragmentShader: [
      "uniform float uTime; uniform vec3 uSunDir; uniform float uHeight; uniform float uScale; uniform float uFoamAmt;",
      "uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uSkyColor; uniform vec3 uSunColor;",
      "varying vec3 vWorld;",
      "float hash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }",
      "float noise(vec3 p) {",
      "  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);",
      "  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),",
      "             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);",
      "}",
      "float waves(vec2 p, int n) {",
      "  float a = 0.0, w = 1.0, sum = 0.0, f = 1.0, ang = 0.0; p *= 0.42 * uScale;",
      "  for (int i = 0; i < 12; i++) {",
      "    if (i >= n) break;",
      "    vec2 d = vec2(sin(ang), cos(ang)); float x = dot(d, p) * f + uTime * (1.1 + 0.12 * float(i)), k = exp(sin(x) - 1.0);",
      "    p -= d * k * cos(x) * w * 0.32; a += k * w; sum += w; w *= 0.8; f *= 1.19; ang += 1232.4;",
      "  }",
      "  return a / sum;",
      "}",
      "void main() {",
      "  vec2 q = vWorld.xz; float far = length(cameraPosition - vWorld), e = 0.04 + far * 0.002;",
      "  float h = waves(q, 10), hx = waves(q + vec2(e, 0.0), 10), hz = waves(q + vec2(0.0, e), 10);",
      "  float flatten = 1.0 / (1.0 + far * 0.016);",
      "  vec3 n = normalize(vec3((h - hx) / e * uHeight * 1.9 * flatten, 1.0, (h - hz) / e * uHeight * 1.9 * flatten));",
      "  vec3 v = normalize(cameraPosition - vWorld), r = reflect(-v, n); r.y = abs(r.y);",
      "  float fres = 0.03 + 0.97 * pow(1.0 - max(dot(n, v), 0.0), 5.0);",
      "  vec3 skyc = mix(uSkyColor, uSkyColor * vec3(0.38, 0.56, 0.82), pow(r.y, 0.55));",
      "  vec3 water = mix(uDeep, uShallow, smoothstep(0.28, 0.82, h) * 0.78 + 0.14 * max(dot(n, uSunDir), 0.0));",
      "  vec3 c = mix(water, skyc, fres * 0.82) + uSunColor * pow(max(dot(r, uSunDir), 0.0), 260.0) * 3.8;",
      "  float fm = smoothstep(0.78 - uFoamAmt * 0.42, 0.98 - uFoamAmt * 0.25, h + 0.2 * (noise(vec3(q * 1.4, uTime * 0.25)) - 0.5));",
      "  c = mix(c, vec3(0.93, 0.98, 1.0), fm * 0.82 * flatten);",
      "  c = mix(c, uSkyColor, 1.0 - exp(-far * far * 0.000095));",
      "  c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);",
      "  c = pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));",
      "  gl_FragColor = vec4(c, 1.0);",
      "}"
    ].join("\n")
  });
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  beachWorld.add(waterMesh);

  // ------------------------------------------------------------------
  // 6. Procedural Canvas Textures for Cottage (Light & Crisp)
  // ------------------------------------------------------------------
  function makePlasterTexture() {
    const c = document.createElement("canvas");
    c.width = 128; c.height = 128;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#efe0c4";
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = "rgba(196,168,128,0.18)";
    for (let i = 0; i < 40; i++) {
      ctx.fillRect(Math.random() * 128, Math.random() * 128, 12 + Math.random() * 18, 4 + Math.random() * 6);
    }
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    return t;
  }
  function makeRoofTexture() {
    const c = document.createElement("canvas");
    c.width = 128; c.height = 128;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#5c3b28";
    ctx.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 16) {
      ctx.fillStyle = y % 32 === 0 ? "#69442e" : "#513322";
      ctx.fillRect(0, y, 128, 14);
      ctx.fillStyle = "#3c2417";
      ctx.fillRect(0, y + 14, 128, 2);
      for (let x = (y % 32 === 0 ? 0 : 16); x < 128; x += 32) {
        ctx.fillRect(x, y, 2, 16);
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(3, 2);
    t.encoding = THREE.sRGBEncoding;
    return t;
  }

  // Shared stylized painterly textures (lightweight 64-128px CanvasTextures for Helio G88)
  const _maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 4);
  // Semua tekstur dunia dongeng: filter linear + mipmap + anisotropi,
  // supaya tidak ada gerigi/aliasing saat dilihat miring atau jauh.
  function softTexture(c, rx, ry) {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (rx) t.repeat.set(rx, ry || rx);
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = _maxAniso;
    t.encoding = THREE.sRGBEncoding;
    return t;
  }
  function softBlob(ctx, x, y, r, col, a) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${col},${a})`);
    g.addColorStop(1, `rgba(${col},0)`);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  function makeStoneTexture() {
    const c = document.createElement("canvas");
    c.width = 512; c.height = 512;
    const ctx = c.getContext("2d");
    ctx.scale(2, 2);
    ctx.fillStyle = "#8f8578";
    ctx.fillRect(0, 0, 256, 256);
    const rows = 8, rh = 32, bw = 64;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * 32;
      for (let x = -32; x < 256; x += bw) {
        const shade = 178 + Math.floor(Math.random() * 34);
        const warm = Math.floor(Math.random() * 14);
        ctx.fillStyle = `rgb(${shade + warm}, ${shade + 2}, ${shade - 18})`;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x + off + 2, r * rh + 2, bw - 4, rh - 4, 9); else ctx.rect(x + off + 2, r * rh + 2, bw - 4, rh - 4);
        ctx.fill();
        // Top highlight bevel
        ctx.fillStyle = "rgba(255,250,238,0.28)";
        ctx.fillRect(x + off + 2, r * rh + 2, bw - 4, 4);
        // Bottom shadow bevel
        ctx.fillStyle = "rgba(55,48,40,0.26)";
        ctx.fillRect(x + off + 2, (r + 1) * rh - 5, bw - 4, 3);
        // Subtle grain speckles
        for (let s = 0; s < 5; s++) {
          ctx.fillStyle = s % 2 ? "rgba(60,52,44,0.12)" : "rgba(255,255,255,0.10)";
          ctx.fillRect(x + off + 4 + Math.random() * (bw - 10), r * rh + 5 + Math.random() * (rh - 10), 4, 3);
        }
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 2);
    t.anisotropy = _maxAniso;
    t.encoding = THREE.sRGBEncoding;
    return t;
  }
  // Crisp 256x256 anime plaster/stucco texture for house walls
  function makeStuccoTexture() {
    const c = document.createElement("canvas");
    c.width = 512; c.height = 512;
    const ctx = c.getContext("2d");
    ctx.scale(2, 2);
    ctx.fillStyle = "#efe7dc";
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 420; i++) {
      const a = 0.04 + Math.random() * 0.06;
      softBlob(ctx, Math.random() * 256, Math.random() * 256, 7 + Math.random() * 16,
        (i % 2 === 0) ? "150,132,112" : "255,252,246", a + 0.03);
    }
    // Subtle vertical rain-weathering gradient at bottom
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, "rgba(255,255,255,0.06)");
    g.addColorStop(0.75, "rgba(0,0,0,0.0)");
    g.addColorStop(1, "rgba(75,65,55,0.16)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 2);
    t.anisotropy = _maxAniso;
    t.encoding = THREE.sRGBEncoding;
    return t;
  }
  // Crisp 256x256 skyscraper glass facade + glowing emissive window map for Neon Skyline
  function makeCyberFacadeTextures() {
    const cDiff = document.createElement("canvas");
    const cEm = document.createElement("canvas");
    cDiff.width = cEm.width = 512;
    cDiff.height = cEm.height = 512;
    const d = cDiff.getContext("2d");
    const e = cEm.getContext("2d");
    d.scale(2, 2);
    e.scale(2, 2);
    d.fillStyle = "#1a243d";
    d.fillRect(0, 0, 256, 256);
    e.fillStyle = "#000000";
    e.fillRect(0, 0, 256, 256);
    // Subtle horizontal architectural mullions
    for (let y = 0; y < 256; y += 16) {
      d.fillStyle = "#263454";
      d.fillRect(0, y, 256, 2);
    }
    for (let x = 0; x < 256; x += 32) {
      d.fillStyle = "#243252";
      d.fillRect(x, 0, 2, 256);
    }
    const winPalette = ["#7dd3fc", "#38bdf8", "#fde68a", "#e0f2fe", "#c084fc", "#f0abfc"];
    for (let row = 0; row < 16; row++) {
      for (let col = 0; col < 16; col++) {
        const wx = col * 16 + 3, wy = row * 16 + 4;
        const lit = Math.random();
        if (lit > 0.42) {
          const colHex = winPalette[(row * 7 + col * 3 + (lit > 0.85 ? 2 : 0)) % winPalette.length];
          d.fillStyle = colHex;
          d.fillRect(wx, wy, 10, 8);
          e.fillStyle = colHex;
          e.fillRect(wx, wy, 10, 8);
        } else {
          d.fillStyle = "#0f172a";
          d.fillRect(wx, wy, 10, 8);
        }
      }
    }
    const tDiff = new THREE.CanvasTexture(cDiff);
    const tEm = new THREE.CanvasTexture(cEm);
    tDiff.wrapS = tDiff.wrapT = THREE.RepeatWrapping;
    tEm.wrapS = tEm.wrapT = THREE.RepeatWrapping;
    tDiff.repeat.set(1, 1);
    tEm.repeat.set(1, 1);
    tDiff.anisotropy = tEm.anisotropy = _maxAniso;
    tDiff.encoding = tEm.encoding = THREE.sRGBEncoding;
    return { map: tDiff, emissiveMap: tEm };
  }
  function makeAsphaltTexture() {
    const c = document.createElement("canvas");
    c.width = 512; c.height = 512;
    const ctx = c.getContext("2d");
    ctx.scale(2, 2);
    ctx.fillStyle = "#3a4352";
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1800; i++) {
      const v = 42 + Math.floor(Math.random() * 44);
      ctx.fillStyle = `rgba(${v},${v + 5},${v + 12},0.35)`;
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 2, 2 + Math.random() * 2);
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(6, 18);
    t.anisotropy = _maxAniso;
    t.encoding = THREE.sRGBEncoding;
    return t;
  }
  function makePavementTexture() {
    const c = document.createElement("canvas");
    c.width = 512; c.height = 512;
    const ctx = c.getContext("2d");
    ctx.scale(2, 2);
    ctx.fillStyle = "#c9bfb0";
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = "rgba(85,78,68,0.28)";
    ctx.lineWidth = 3;
    for (let x = 0; x <= 256; x += 64) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 256); ctx.stroke(); }
    for (let y = 0; y <= 256; y += 64) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke(); }
    for (let r = 0; r < 4; r++) {
      for (let col = 0; col < 4; col++) {
        ctx.fillStyle = (r + col) % 2 === 0 ? "rgba(255,252,245,0.14)" : "rgba(110,100,88,0.08)";
        ctx.fillRect(col * 64 + 3, r * 64 + 3, 58, 58);
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 10);
    t.anisotropy = _maxAniso;
    t.encoding = THREE.sRGBEncoding;
    return t;
  }
  function makeCyberDeckTexture() {
    const c = document.createElement("canvas");
    c.width = 512; c.height = 512;
    const ctx = c.getContext("2d");
    ctx.scale(2, 2);
    ctx.fillStyle = "#162036";
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = "rgba(56, 189, 248, 0.22)";
    ctx.lineWidth = 2;
    for (let p = 0; p <= 256; p += 64) {
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, 256); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(256, p); ctx.stroke();
    }
    ctx.fillStyle = "rgba(192, 132, 252, 0.14)";
    ctx.fillRect(0, 0, 12, 12);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(28, 28);
    t.anisotropy = _maxAniso;
    t.encoding = THREE.sRGBEncoding;
    return t;
  }
  const sharedAsphaltTex = makeAsphaltTexture();
  const sharedPavementTex = makePavementTexture();
  const sharedCyberDeckTex = makeCyberDeckTexture();
  const sharedStuccoTex = makeStuccoTexture();
  const sharedCyberTex = makeCyberFacadeTextures();
  function makeTerracottaTexture() {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 256;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#a8563c";
    ctx.fillRect(0, 0, 256, 256);
    // Genteng sisik membulat berbaris, gradasi lembut tiap keping
    const rowH = 36, tileW = 42;
    for (let row = -1; row < 8; row++) {
      const y = row * rowH;
      const off = (row % 2) * (tileW / 2);
      for (let x = -tileW; x < 256 + tileW; x += tileW) {
        const g = ctx.createLinearGradient(x + off, y, x + off, y + rowH + 14);
        g.addColorStop(0, "#c26a48");
        g.addColorStop(0.75, "#a8563c");
        g.addColorStop(1, "#8a4230");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(x + off + 2, y);
        ctx.lineTo(x + off + tileW - 2, y);
        ctx.lineTo(x + off + tileW - 2, y + rowH - 8);
        ctx.quadraticCurveTo(x + off + tileW / 2, y + rowH + 12, x + off + 2, y + rowH - 8);
        ctx.closePath(); ctx.fill();
        softBlob(ctx, x + off + tileW * 0.35, y + 8, 13, "255,214,178", 0.20);
      }
    }
    return softTexture(c, 3, 2);
  }
  function makeBarkTexture() {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 256;
    const ctx = c.getContext("2d");
    const g = ctx.createLinearGradient(0, 0, 256, 0);
    g.addColorStop(0, "#7d5638"); g.addColorStop(0.5, "#8a6242"); g.addColorStop(1, "#7d5638");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    // Alur kulit kayu bergelombang lembut, bukan garis lurus keras
    for (let i = 0; i < 26; i++) {
      const x = (i / 26) * 256 + Math.random() * 6;
      ctx.strokeStyle = i % 2 ? "rgba(94,62,38,0.35)" : "rgba(168,122,82,0.32)";
      ctx.lineWidth = 3 + Math.random() * 5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x, -10);
      for (let y = 0; y <= 256; y += 32) {
        ctx.quadraticCurveTo(x + Math.sin(y * 0.05 + i) * 7, y + 16, x + Math.sin((y + 32) * 0.05 + i) * 7, y + 32);
      }
      ctx.stroke();
    }
    for (let i = 0; i < 40; i++) softBlob(ctx, Math.random() * 256, Math.random() * 256, 8 + Math.random() * 16, "70,46,28", 0.10);
    return softTexture(c, 1, 1);
  }
  function makeFoliageTexture() {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 256;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#6fbc4a";
    ctx.fillRect(0, 0, 256, 256);
    // Rumpun daun membulat seperti awan hijau
    for (let i = 0; i < 240; i++) {
      const x = Math.random() * 256, y = Math.random() * 256, r = 10 + Math.random() * 26;
      const col = i % 3 === 0 ? "186,238,128" : (i % 3 === 1 ? "84,158,58" : "120,205,84");
      softBlob(ctx, x, y, r, col, 0.30);
    }
    for (let i = 0; i < 90; i++) {
      softBlob(ctx, Math.random() * 256, Math.random() * 256, 4 + Math.random() * 7, "226,255,190", 0.35);
    }
    return softTexture(c, 1, 1);
  }
  function makeSailTexture() {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 512;
    const ctx = c.getContext("2d");
    const g = ctx.createLinearGradient(0, 0, 256, 0);
    g.addColorStop(0, "#f3e4c8"); g.addColorStop(0.5, "#fdf6e3"); g.addColorStop(1, "#f3e4c8");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 512);
    ctx.strokeStyle = "rgba(150,104,66,0.55)";
    ctx.lineWidth = 5; ctx.lineCap = "round";
    for (let y = 64; y < 512; y += 88) {
      ctx.beginPath(); ctx.moveTo(6, y); ctx.quadraticCurveTo(128, y + 10, 250, y); ctx.stroke();
    }
    ctx.strokeStyle = "rgba(170,128,88,0.20)";
    ctx.lineWidth = 3;
    for (let x = 32; x < 256; x += 32) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.quadraticCurveTo(x + 6, 256, x, 512); ctx.stroke();
    }
    return softTexture(c, 1, 1);
  }

  const sharedStoneTex = makeStoneTexture();
  const sharedTerracottaTex = makeTerracottaTexture();
  const sharedBarkTex = makeBarkTexture();
  const sharedFoliageTex = makeFoliageTexture();
  const sharedSailTex = makeSailTexture();

  // Declare collision arrays early so trees, rocks, cottage, and landmarks all register cleanly!
  const circleColliders = [];
  const fenceBoxes = [];
  let pierBounds = null;

  // ------------------------------------------------------------------
  // 7. Cozy Coastal Wooden Cottage (matching reference left side)
  // ------------------------------------------------------------------
  const windowMats = [];
  function createCottage(x, z, rotY, style) {
    style = style || {};
    const g = new THREE.Group();
    const baseY = getTerrainHeight(x, z);
    g.position.set(x, baseY - 0.15, z);
    g.rotation.y = rotY;

    const wallMat = new THREE.MeshLambertMaterial({ map: style.stone ? sharedStoneTex : makePlasterTexture(), color: style.wall || 0xffffff });
    const timberMat = new THREE.MeshLambertMaterial({ color: style.timber || 0x4d3222 });
    const roofMat = new THREE.MeshLambertMaterial({ map: style.thatch ? makeWoodTexture() : makeRoofTexture(), color: style.roof || 0xffffff });
    const stoneMat = new THREE.MeshLambertMaterial({ map: sharedStoneTex });
    const shutterMat = new THREE.MeshLambertMaterial({ color: style.shutter || 0x4a5e78 });
    const winMat = new THREE.MeshBasicMaterial({ color: timePresets[0].windowGlow });
    windowMats.push(winMat);

    // Stone foundation
    const base = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.75, 5.8), stoneMat);
    base.position.y = 0.375;
    base.castShadow = true; base.receiveShadow = true;
    g.add(base);

    // Main plaster body
    const body = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.6, 5.4), wallMat);
    body.position.y = 2.4;
    body.castShadow = true; body.receiveShadow = true;
    g.add(body);

    // Pitched triangular gables
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-2.7, 0);
    gableShape.lineTo(2.7, 0);
    gableShape.lineTo(0, 2.55);
    gableShape.closePath();
    const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 7.2, bevelEnabled: false });
    gableGeo.rotateY(Math.PI / 2);
    gableGeo.translate(-3.6, 4.2, 0);
    const gables = new THREE.Mesh(gableGeo, wallMat);
    gables.castShadow = true;
    g.add(gables);

    // Overhanging wooden roof planes
    const roofGeo = new THREE.BoxGeometry(8.5, 0.28, 3.9);
    const roofL = new THREE.Mesh(roofGeo, roofMat);
    roofL.position.set(0, 5.38, -1.55);
    roofL.rotation.x = -0.75;
    roofL.castShadow = true;
    g.add(roofL);

    const roofR = new THREE.Mesh(roofGeo, roofMat);
    roofR.position.set(0, 5.38, 1.55);
    roofR.rotation.x = 0.75;
    roofR.castShadow = true;
    g.add(roofR);

    // Ridge beam
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(8.65, 0.3, 0.34), timberMat);
    ridge.position.set(0, 6.72, 0);
    g.add(ridge);

    // Corner timber posts
    const postGeo = new THREE.BoxGeometry(0.28, 3.8, 0.28);
    [[-3.62, -2.72], [3.62, -2.72], [-3.62, 2.72], [3.62, 2.72]].forEach(([px, pz]) => {
      const p = new THREE.Mesh(postGeo, timberMat);
      p.position.set(px, 2.4, pz);
      g.add(p);
    });
    // Horizontal cross-beam on sea-facing wall
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.22, 5.5), timberMat);
    beam.position.set(3.64, 4.1, 0);
    g.add(beam);
    const beamF = new THREE.Mesh(new THREE.BoxGeometry(7.35, 0.22, 0.2), timberMat);
    beamF.position.set(0, 4.1, 2.74);
    g.add(beamF);

    // Arched Wooden Door facing the sea (+X)
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.35, 1.55), timberMat);
    doorFrame.position.set(3.62, 1.85, 1.0);
    g.add(doorFrame);
    const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(0.26, 2.15, 1.28), new THREE.MeshLambertMaterial({ color: 0x73492c }));
    doorPanel.position.set(3.62, 1.78, 1.0);
    g.add(doorPanel);
    const doorArch = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.64, 0.26, 12, 1, false, 0, Math.PI), new THREE.MeshLambertMaterial({ color: 0x73492c }));
    doorArch.rotation.z = Math.PI / 2;
    doorArch.position.set(3.62, 2.85, 1.0);
    g.add(doorArch);
    // Door metal handle
    const handle = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), new THREE.MeshLambertMaterial({ color: 0x3b3532 }));
    handle.position.set(3.78, 1.75, 0.56);
    g.add(handle);

    // Glowing Arched Window on sea-facing wall
    const winGroup = new THREE.Group();
    winGroup.position.set(3.64, 2.45, -1.25);
    const winGlass = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.45, 1.35), winMat);
    winGroup.add(winGlass);
    const winArch = new THREE.Mesh(new THREE.CylinderGeometry(0.675, 0.675, 0.16, 12, 1, false, 0, Math.PI), winMat);
    winArch.rotation.z = Math.PI / 2;
    winArch.position.y = 0.72;
    winGroup.add(winArch);
    // Mullions
    const mullV = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.85, 0.1), timberMat);
    mullV.position.y = 0.15;
    winGroup.add(mullV);
    const mullH = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 1.42), timberMat);
    winGroup.add(mullH);
    // Shutters
    const sL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.45, 0.42), shutterMat);
    sL.position.set(0.08, 0, -0.92);
    winGroup.add(sL);
    const sR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.45, 0.42), shutterMat);
    sR.position.set(0.08, 0, 0.92);
    winGroup.add(sR);
    g.add(winGroup);

    // Second window on side (+Z) wall
    const sideWin = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.25, 0.16), winMat);
    sideWin.position.set(0.2, 2.55, 2.74);
    g.add(sideWin);
    const sideMullV = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.32, 0.2), timberMat);
    sideMullV.position.set(0.2, 2.55, 2.74);
    g.add(sideMullV);
    const sideMullH = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.1, 0.2), timberMat);
    sideMullH.position.set(0.2, 2.55, 2.74);
    g.add(sideMullH);

    // Small wooden porch step
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.35, 2.0), timberMat);
    step.position.set(4.15, 0.35, 1.0);
    step.receiveShadow = true;
    g.add(step);

    // Chimney
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.4, 0.95), stoneMat);
    chimney.position.set(-2.2, 6.1, -1.2);
    chimney.castShadow = true;
    g.add(chimney);

    // Warm porch lantern
    const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 0.28), winMat);
    lantern.position.set(3.92, 2.4, 2.0);
    g.add(lantern);

    // Cozy shrubs around the base
    const bushMat = new THREE.MeshLambertMaterial({ map: sharedFoliageTex, color: 0x62bd4c });
    [[-3.2, 3.0, 0.65], [-2.1, 3.2, 0.52], [4.0, -2.1, 0.6], [4.1, -1.1, 0.48]].forEach(([bx, bz, br]) => {
      const b = new THREE.Mesh(new THREE.DodecahedronGeometry(br, 0), bushMat);
      b.position.set(bx, br * 0.65, bz);
      b.castShadow = true;
      g.add(b);
    });

    // Variasi per rumah: kotak bunga, jendela bundar loteng, teras
    if (style.flowers) {
      const boxMat = new THREE.MeshLambertMaterial({ color: 0x7c5434 });
      const bloomMats = [0xff8fb3, 0xffd166, 0xc39bff, 0xff7d6b].map(function (c) {
        return new THREE.MeshLambertMaterial({ color: c });
      });
      [[3.85, 1.55, -1.25], [0.2, 1.72, 2.95]].forEach(function (fp, fi) {
        const fb = new THREE.Mesh(new THREE.BoxGeometry(fi ? 1.5 : 0.34, 0.3, fi ? 0.34 : 1.5), boxMat);
        fb.position.set(fp[0], fp[1], fp[2]);
        g.add(fb);
        for (let i = 0; i < 7; i++) {
          const bl = new THREE.Mesh(new THREE.SphereGeometry(0.11, 7, 6), bloomMats[i % 4]);
          const off = -0.6 + i * 0.2;
          bl.position.set(fi ? fp[0] + off : fp[0], fp[1] + 0.22, fi ? fp[2] : fp[2] + off);
          g.add(bl);
        }
      });
    }
    if (style.roundWin) {
      const rw = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.18, 18), winMat);
      rw.rotation.z = Math.PI / 2;
      rw.position.set(3.66, 5.15, 0);
      g.add(rw);
      const rwFrame = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.07, 8, 20), timberMat);
      rwFrame.rotation.y = Math.PI / 2;
      rwFrame.position.set(3.72, 5.15, 0);
      g.add(rwFrame);
    }
    if (style.scale) g.scale.setScalar(style.scale);
    beachWorld.add(g);
    circleColliders.push({ x: x, z: z, r: 5.0 * (style.scale || 1) });
    return { x: x, z: z, radius: 5.2 };
  }
  const cottage = createCottage(-10.2, 0.5, 0.12, { flowers: true });
  // Rumah-rumah lain dengan karakter berbeda di penjuru pantai
  createCottage(-27, 63, 0.55, { wall: 0xffe3ec, roof: 0xb8c8ff, shutter: 0xd96a8a, flowers: true, roundWin: true, scale: 0.92 }); // pink dekat piknik selatan
  createCottage(-31, -35, -0.4, { wall: 0xe6f2ff, roof: 0x9fd8c9, shutter: 0x5b8a72, flowers: true, scale: 1.05 });              // biru muda di sakura
  createCottage(-49, 17, 0.9, { stone: true, roof: 0xd8b98a, thatch: true, shutter: 0x7c5434, roundWin: true, scale: 0.98 });   // batu atap jerami di lembah barat
  createCottage(-15, -54, 0.25, { wall: 0xfff3d6, roof: 0xffb3a0, shutter: 0x4a7a9e, flowers: true, scale: 0.85 });               // krem kecil pantai utara
  createCottage(-23, 97, -0.65, { wall: 0xf2e8d5, roof: 0xc9a06a, thatch: true, shutter: 0x8a5a3a, flowers: true, roundWin: true, scale: 1.08 }); // rumah ladang gandum

  // ------------------------------------------------------------------
  // 8. Instanced Stylized Trees, Rocks & Swaying Grass (GTA-SA Lightweight)
  // ------------------------------------------------------------------
  function buildTreesAndRocks() {
    const treePositions = [
      [-12.5, -11.5, 1.1], [-16.2, -16.0, 1.35], [-10.0, -20.5, 0.95],
      [-18.8, -6.5, 1.15], [-20.5, -24.0, 1.4], [-14.2, -28.0, 1.1],
      [-17.5, 11.5, 1.15], [-13.8, 17.5, 1.05], [-22.0, 7.0, 1.3],
      [-23.5, 18.0, 1.25], [-11.5, -34.0, 1.25], [-18.5, -38.0, 1.45]
    ];
    const trunkGeo = new THREE.CylinderGeometry(0.22, 0.36, 2.8, 6);
    const trunkMat = new THREE.MeshLambertMaterial({ map: sharedBarkTex });
    const leafGeo = new THREE.DodecahedronGeometry(1.65, 1);
    const leafMat = new THREE.MeshLambertMaterial({ map: sharedFoliageTex, color: 0xffffff });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length);
    trunks.castShadow = true;
    const leaves = new THREE.InstancedMesh(leafGeo, leafMat, treePositions.length * 3);
    leaves.castShadow = true;

    const dummy = new THREE.Object3D();
    let lIdx = 0;
    const leafPalette = [new THREE.Color(0x5eb842), new THREE.Color(0x78cf50), new THREE.Color(0x88dc58)];

    treePositions.forEach(([tx, tz, sc], i) => {
      const ty = getTerrainHeight(tx, tz);
      dummy.position.set(tx, ty + 1.3 * sc, tz);
      dummy.rotation.set(0, i * 1.1, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      circleColliders.push({ x: tx, z: tz, r: 0.58 * sc });

      // 3 puffy canopy spheres per tree
      [[0, 3.1, 0, 1.05], [0.95, 2.55, 0.55, 0.72], [-0.85, 2.65, -0.45, 0.76]].forEach(([ox, oy, oz, ls], k) => {
        dummy.position.set(tx + ox * sc, ty + oy * sc, tz + oz * sc);
        dummy.scale.set(sc * ls, sc * ls * 0.88, sc * ls);
        dummy.rotation.set(k * 0.4, i * 0.7, 0);
        dummy.updateMatrix();
        leaves.setMatrixAt(lIdx, dummy.matrix);
        leaves.setColorAt(lIdx, leafPalette[k]);
        lIdx++;
      });
    });
    beachWorld.add(trunks);
    beachWorld.add(leaves);

    // Coastal rocks
    const rockPos = [
      [0.6, -18, 0.7], [0.2, -20.5, 0.45], [1.2, 16, 0.6],
      [-14.5, -5.0, 0.55], [-6.5, 22, 0.8]
    ];
    const rockGeo = new THREE.DodecahedronGeometry(0.9, 0);
    const rockMat = new THREE.MeshLambertMaterial({ color: 0x9aa0a3 });
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockPos.length);
    rockPos.forEach(([rx, rz, rs], i) => {
      dummy.position.set(rx, getTerrainHeight(rx, rz) + rs * 0.25, rz);
      dummy.rotation.set(i * 0.5, i * 1.2, 0.1);
      dummy.scale.set(rs * 1.2, rs * 0.7, rs);
      dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);
      circleColliders.push({ x: rx, z: rz, r: rs * 0.95 });
    });
    beachWorld.add(rocks);
  }
  buildTreesAndRocks();

  // Wood texture helper for pier, fence & props
  function makeWoodTexture() {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 256;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#96683f";
    ctx.fillRect(0, 0, 256, 256);
    // Papan kayu dengan serat bergelombang dan tepi membulat
    const plankH = 64;
    for (let row = 0; row < 4; row++) {
      const y = row * plankH;
      const g = ctx.createLinearGradient(0, y, 0, y + plankH);
      g.addColorStop(0, row % 2 ? "#a17145" : "#9a6a40");
      g.addColorStop(0.85, row % 2 ? "#8f6238" : "#875c34");
      g.addColorStop(1, "#75502c");
      ctx.fillStyle = g;
      ctx.fillRect(0, y, 256, plankH);
      for (let i = 0; i < 7; i++) {
        const gy = y + 8 + i * 8 + Math.random() * 3;
        ctx.strokeStyle = i % 2 ? "rgba(110,74,42,0.30)" : "rgba(196,152,104,0.28)";
        ctx.lineWidth = 2.2; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(-6, gy);
        for (let x = 0; x <= 256; x += 64) ctx.quadraticCurveTo(x + 32, gy + Math.sin(x * 0.05 + i * 2 + row) * 3.5, x + 64, gy);
        ctx.stroke();
      }
      // Mata kayu sesekali
      if (row % 2 === 0) {
        const kx = 50 + row * 70, ky = y + 32;
        softBlob(ctx, kx, ky, 13, "96,62,34", 0.55);
        softBlob(ctx, kx, ky, 6, "70,44,24", 0.6);
      }
    }
    return softTexture(c, 1, 1);
  }
  const sharedWoodTex = makeWoodTexture();
  sharedWoodTex.anisotropy = _maxAniso;
  const sharedWoodMat = new THREE.MeshLambertMaterial({ map: sharedWoodTex });
  const darkWoodMat = new THREE.MeshLambertMaterial({ color: 0x523724 });

  // (collision arrays initialized above)

  // Cozy Wooden Pier jutting into turquoise water (walkable solid deck!)
  (function buildPier() {
    const pier = new THREE.Group();
    const pz = -5.5;
    const startPx = shorelineX(pz) - 0.8;
    pier.position.set(startPx, 0.55, pz);
    pierBounds = { xMin: startPx - 2.6, xMax: startPx + 8.5, zMin: pz - 1.15, zMax: pz + 1.15, yTop: 0.64,
                   rampX0: startPx - 2.6, rampX1: startPx + 0.4 };
    circleColliders.push({ x: startPx + 8.1, z: pz - 0.95, r: 0.28 }); // end lantern post
    // Deck planks
    const deck = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.18, 2.2), sharedWoodMat);
    deck.position.set(4.25, 0, 0);
    deck.castShadow = true; deck.receiveShadow = true;
    pier.add(deck);
    // Ramp papan miring dari pasir naik ke dek: dermaga menyatu ke tanah,
    // tidak lagi melayang dengan celah di ujung daratnya.
    const rampLen = 3.1;
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(rampLen, 0.14, 2.0), sharedWoodMat);
    ramp.position.set(-1.15, -0.30, 0);
    ramp.rotation.z = Math.atan2(0.60, rampLen);
    ramp.castShadow = true; ramp.receiveShadow = true;
    pier.add(ramp);
    // Balok penopang di bawah ramp + undakan batu di kaki ramp
    [-2.35, -1.2].forEach(function (rx) {
      [-0.85, 0.85].forEach(function (oz) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 1.1, 6), darkWoodMat);
        post.position.set(rx, -0.75, oz);
        post.castShadow = true;
        pier.add(post);
      });
    });
    const stepStone = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.45, 0.22, 9),
      new THREE.MeshLambertMaterial({ map: sharedStoneTex }));
    stepStone.position.set(-2.85, -0.52, 0);
    stepStone.receiveShadow = true; stepStone.castShadow = true;
    pier.add(stepStone);
    // Pagar tali di kedua sisi dek dermaga
    const ropeMat = new THREE.MeshLambertMaterial({ color: 0xd8c49a });
    [1.2, 3.4, 5.6, 7.8].forEach(function (px) {
      [-1.02, 1.02].forEach(function (oz) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.85, 6), darkWoodMat);
        post.position.set(px, 0.48, oz);
        post.castShadow = true;
        pier.add(post);
      });
    });
    [2.3, 4.5, 6.7].forEach(function (px) {
      [-1.02, 1.02].forEach(function (oz) {
        const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 2.25, 5), ropeMat);
        rope.rotation.z = Math.PI / 2 - 0.06;
        rope.position.set(px, 0.82, oz);
        pier.add(rope);
      });
    });
    // Pelampung penyelamat di tiang lampu ujung dermaga
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.30, 0.10, 8, 18),
      new THREE.MeshLambertMaterial({ color: 0xffffff }));
    ring.position.set(8.1, 1.45, -0.80);
    ring.castShadow = true;
    pier.add(ring);
    const ringStripe = new THREE.Mesh(new THREE.TorusGeometry(0.30, 0.105, 8, 6, 1.2),
      new THREE.MeshLambertMaterial({ color: 0xe86452 }));
    ringStripe.position.copy(ring.position);
    pier.add(ringStripe);
    // Support posts
    const postGeo = new THREE.CylinderGeometry(0.14, 0.16, 2.6, 6);
    [0.5, 3.0, 5.5, 8.1].forEach((px) => {
      [-0.95, 0.95].forEach((oz) => {
        const post = new THREE.Mesh(postGeo, darkWoodMat);
        post.position.set(px, -0.65, oz);
        post.castShadow = true;
        pier.add(post);
      });
    });
    // End lantern post on pier
    const lampPost = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.2, 6), darkWoodMat);
    lampPost.position.set(8.1, 1.1, -0.95);
    pier.add(lampPost);
    const lampGlow = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.38, 0.32), new THREE.MeshBasicMaterial({ color: timePresets[0].windowGlow }));
    lampGlow.position.set(8.1, 2.22, -0.95);
    windowMats.push(lampGlow.material);
    pier.add(lampGlow);
    // Simple moored wooden rowboat next to pier
    const boat = new THREE.Group();
    boat.position.set(6.4, -0.45, 2.35);
    boat.rotation.y = 0.28;
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.42, 1.1), sharedWoodMat);
    hull.castShadow = true;
    boat.add(hull);
    const inner = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.32, 0.82), darkWoodMat);
    inner.position.y = 0.09;
    boat.add(inner);
    pier.add(boat);
    beachWorld.add(pier);
  })();

  // ------------------------------------------------------------------
  // Detail dunia per zona: objek dipilih mengikuti lingkungannya —
  // pantai (istana pasir, kerang, kayu apung), dermaga (pancing, peti
  // ikan, gulungan tali), kebun cottage (petak bunga, kotak surat,
  // jemuran), jalan setapak (lampu taman, papan penunjuk), sakura
  // (lentera batu, tikar piknik), lembah kincir (gerobak jerami).
  // ------------------------------------------------------------------
  (function buildWorldDetails() {
    const sandMat = new THREE.MeshLambertMaterial({ color: 0xe8cf9e });
    const stoneMat2 = new THREE.MeshLambertMaterial({ map: sharedStoneTex });
    function put(mesh, x, z, yOff, ry) {
      mesh.position.set(x, getTerrainHeight(x, z) + (yOff || 0), z);
      if (ry) mesh.rotation.y = ry;
      mesh.castShadow = true; mesh.receiveShadow = true;
      beachWorld.add(mesh);
      return mesh;
    }
    // --- Pantai: istana pasir dekat payung pantai ---
    (function sandcastle() {
      const x = shorelineX(10) - 2.2, z = 10.5;
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.05, 0.5, 9), sandMat);
      base.position.y = 0.25; g.add(base);
      [[-0.55, -0.4, 0.95], [0.55, -0.35, 0.75], [0, 0.45, 1.15]].forEach(function (t) {
        const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, t[2], 8), sandMat);
        tower.position.set(t[0], t[2] / 2 + 0.3, t[1]); g.add(tower);
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.4, 8), sandMat);
        cone.position.set(t[0], t[2] + 0.5, t[1]); g.add(cone);
      });
      const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.55, 5), darkWoodMat);
      flagPole.position.set(0, 1.85, 0.45); g.add(flagPole);
      const flag = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.2, 0.02),
        new THREE.MeshLambertMaterial({ color: 0xe86452 }));
      flag.position.set(0.18, 1.98, 0.45); g.add(flag);
      put(g, x, z, 0, 0.6);
      circleColliders.push({ x: x, z: z, r: 1.0 });
      // Ember & sekop kecil di sampingnya
      const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.13, 0.26, 9),
        new THREE.MeshLambertMaterial({ color: 0x4ea6f5 }));
      put(bucket, x + 1.25, z + 0.5, 0.13);
    })();
    // --- Pantai: kerang & bintang laut tersebar di garis air ---
    (function shells() {
      const shellMat = new THREE.MeshLambertMaterial({ color: 0xffd9e8 });
      const starMat = new THREE.MeshLambertMaterial({ color: 0xff9e5e });
      for (let i = 0; i < 26; i++) {
        const z = -46 + i * 3.8 + Math.random() * 2;
        const x = shorelineX(z) - 0.7 - Math.random() * 1.6;
        if (distToRail(x, z) < 2.6) continue;
        const isStar = i % 4 === 0;
        const m = new THREE.Mesh(
          isStar ? new THREE.CylinderGeometry(0.20, 0.24, 0.07, 5) : new THREE.SphereGeometry(0.13, 8, 6),
          isStar ? starMat : shellMat);
        m.scale.y = isStar ? 1 : 0.45;
        put(m, x, z, 0.05, Math.random() * 3);
      }
      // Kayu apung terdampar
      [[shorelineX(-22) - 1.8, -22, 0.7], [shorelineX(30) - 2.0, 30, -0.4]].forEach(function (d) {
        const log = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.20, 2.6, 7),
          new THREE.MeshLambertMaterial({ color: 0xcbb59a }));
        log.rotation.z = Math.PI / 2;
        put(log, d[0], d[1], 0.16, d[2]);
        circleColliders.push({ x: d[0], z: d[1], r: 0.7 });
      });
    })();
    // --- Dermaga: peti ikan, gulungan tali, joran pancing ---
    (function pierProps() {
      const pz = -5.5, startPx = shorelineX(pz) - 0.8;
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.5, 0.72), sharedWoodMat);
      crate.position.set(startPx + 6.9, 0.89, pz + 0.72);
      crate.rotation.y = 0.3; crate.castShadow = true;
      beachWorld.add(crate);
      const fish = new THREE.Mesh(new THREE.SphereGeometry(0.20, 8, 6),
        new THREE.MeshLambertMaterial({ color: 0x9fd4e8 }));
      fish.scale.set(1.6, 0.55, 0.7);
      fish.position.set(startPx + 6.9, 1.18, pz + 0.72);
      beachWorld.add(fish);
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.30, 0.09, 7, 16),
        new THREE.MeshLambertMaterial({ color: 0xd8c49a }));
      coil.rotation.x = Math.PI / 2;
      coil.position.set(startPx + 2.0, 0.70, pz - 0.75);
      beachWorld.add(coil);
      // Joran bersandar di pagar tali
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.026, 2.3, 5), darkWoodMat);
      rod.position.set(startPx + 7.6, 1.25, pz + 1.05);
      rod.rotation.z = -0.85; rod.rotation.x = 0.25;
      beachWorld.add(rod);
      circleColliders.push({ x: startPx + 6.9, z: pz + 0.72, r: 0.55 });
    })();
    // --- Kebun cottage: petak bunga, kotak surat, jemuran, batu pijakan ---
    (function cottageGarden() {
      const bloomMats = [0xff8fb3, 0xffd166, 0xc39bff, 0xff7d6b, 0xffffff].map(function (c) {
        return new THREE.MeshLambertMaterial({ color: c });
      });
      const leafMat = new THREE.MeshLambertMaterial({ map: sharedFoliageTex, color: 0x62bd4c });
      [[cottage.x + 4.6, cottage.z - 2.6], [cottage.x + 4.6, cottage.z + 0.2], [cottage.x - 1.5, cottage.z + 4.3]].forEach(function (bed) {
        const soil = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.22, 1.1),
          new THREE.MeshLambertMaterial({ color: 0x6e4f33 }));
        put(soil, bed[0], bed[1], 0.11, 0.1);
        for (let i = 0; i < 9; i++) {
          const fx = bed[0] - 1 + (i % 3) * 1.0, fz = bed[1] - 0.3 + Math.floor(i / 3) * 0.3;
          const bush = new THREE.Mesh(new THREE.SphereGeometry(0.20, 8, 6), leafMat);
          put(bush, fx, fz, 0.32);
          const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.10, 7, 6), bloomMats[i % 5]);
          put(bloom, fx, fz, 0.50);
        }
      });
      // Kotak surat di tepi jalan setapak
      const mx = pathCenterX(3.2) + 1.9, mz = 3.2;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.05, 0.11), darkWoodMat);
      put(post, mx, mz, 0.52);
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.34, 0.36),
        new THREE.MeshLambertMaterial({ color: 0xe86452 }));
      put(box, mx, mz, 1.18, -0.5);
      circleColliders.push({ x: mx, z: mz, r: 0.35 });
      // Jemuran di samping cottage
      const jx = cottage.x - 4.8, jz = cottage.z - 1.0;
      [-1.6, 1.6].forEach(function (off) {
        const p2 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 2.1, 6), darkWoodMat);
        put(p2, jx, jz + off, 1.05);
      });
      const line = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 3.2, 4),
        new THREE.MeshLambertMaterial({ color: 0xffffff }));
      line.rotation.x = Math.PI / 2;
      put(line, jx, jz, 2.02);
      [[-0.9, 0xffffff], [0.1, 0xffb5c8], [1.0, 0xa6e1ff]].forEach(function (c) {
        const cloth = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.85, 0.75),
          new THREE.MeshLambertMaterial({ color: c[1], side: THREE.DoubleSide }));
        put(cloth, jx, jz + c[0], 1.58);
      });
      // Batu pijakan dari cottage menuju dermaga
      for (let i = 0; i < 6; i++) {
        const t = i / 5;
        const sx = (cottage.x + 5.2) + ((shorelineX(-5.5) - 3.6) - (cottage.x + 5.2)) * t;
        const sz = (cottage.z + 1.0) + (-5.5 - (cottage.z + 1.0)) * t + Math.sin(t * 5) * 0.35;
        if (distToRail(sx, sz) < 2.4) continue;
        const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.10, 8), stoneMat2);
        put(stone, sx, sz, 0.05, Math.random() * 3);
      }
    })();
    // --- Jalan setapak: lampu taman menyala malam hari ---
    (function pathLamps() {
      [-30, -18, 14, 26, 40].forEach(function (z) {
        const x = pathCenterX(z) + 2.1;
        if (distToRail(x, z) < 2.7) return;
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.0, 6), darkWoodMat);
        put(post, x, z, 1.0);
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.36, 0.30),
          new THREE.MeshBasicMaterial({ color: timePresets[0].windowGlow }));
        windowMats.push(lamp.material);
        put(lamp, x, z, 2.12);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.26, 4), darkWoodMat);
        put(cap, x, z, 2.42, Math.PI / 4);
        circleColliders.push({ x: x, z: z, r: 0.30 });
      });
    })();
    // --- Sakura: lentera batu & tikar piknik ---
    (function sakuraCorner() {
      [[-19.2, -25.8], [-22.0, -21.4]].forEach(function (lp) {
        const g = new THREE.Group();
        const base = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.22, 0.5), stoneMat2);
        base.position.y = 0.11; g.add(base);
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.75, 6), stoneMat2);
        pillar.position.y = 0.58; g.add(pillar);
        const lampBox = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.36, 0.42),
          new THREE.MeshBasicMaterial({ color: timePresets[0].windowGlow }));
        windowMats.push(lampBox.material);
        lampBox.position.y = 1.12; g.add(lampBox);
        const roof = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.34, 4), stoneMat2);
        roof.rotation.y = Math.PI / 4;
        roof.position.y = 1.46; g.add(roof);
        put(g, lp[0], lp[1], 0, 0.4);
        circleColliders.push({ x: lp[0], z: lp[1], r: 0.42 });
      });
      const blanket = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.05, 1.7),
        new THREE.MeshLambertMaterial({ color: 0xffb5c8 }));
      put(blanket, -18.6, -22.6, 0.06, 0.5);
      const basket = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.38, 0.4), sharedWoodMat);
      put(basket, -18.2, -22.9, 0.24, 0.5);
    })();
    // --- Lembah kincir: gerobak jerami ---
    (function hayCart() {
      const x = -44, z = 8;
      const g = new THREE.Group();
      const bed = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.18, 1.5), sharedWoodMat);
      bed.position.y = 0.85; g.add(bed);
      [-1.05, 1.05].forEach(function (ox) {
        const side = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.55, 1.5), sharedWoodMat);
        side.position.set(ox, 1.18, 0); g.add(side);
      });
      [-0.62, 0.62].forEach(function (oz) {
        const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.09, 7, 16), darkWoodMat);
        wheel.position.set(0, 0.52, oz > 0 ? 0.85 : -0.85);
        g.add(wheel);
      });
      const hay = new THREE.Mesh(new THREE.SphereGeometry(0.95, 10, 8),
        new THREE.MeshLambertMaterial({ color: 0xe8c46a }));
      hay.scale.set(1.25, 0.75, 0.85);
      hay.position.y = 1.45; g.add(hay);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.9, 5), darkWoodMat);
      shaft.rotation.z = Math.PI / 2 - 0.35;
      shaft.position.set(1.9, 0.55, 0); g.add(shaft);
      put(g, x, z, 0, 0.8);
      circleColliders.push({ x: x, z: z, r: 1.5 });
    })();
    // --- Padang selatan: sumur batu dekat gazebo piknik ---
    (function well() {
      const x = -13.5, z = 49;
      const g = new THREE.Group();
      const ringW = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.95, 0.85, 10, 1, true), stoneMat2);
      ringW.position.y = 0.42; g.add(ringW);
      const water = new THREE.Mesh(new THREE.CircleGeometry(0.78, 12),
        new THREE.MeshLambertMaterial({ color: 0x2d9fa8 }));
      water.rotation.x = -Math.PI / 2;
      water.position.y = 0.62; g.add(water);
      [-0.85, 0.85].forEach(function (ox) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.13, 1.9, 0.13), darkWoodMat);
        post.position.set(ox, 0.95, 0); g.add(post);
      });
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.35, 0.7, 4),
        new THREE.MeshLambertMaterial({ map: sharedTerracottaTex }));
      roof.rotation.y = Math.PI / 4;
      roof.position.y = 2.25; g.add(roof);
      const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.16, 0.3, 8), sharedWoodMat);
      bucket.position.set(0, 1.25, 0); g.add(bucket);
      put(g, x, z, 0, 0.3);
      circleColliders.push({ x: x, z: z, r: 1.05 });
    })();
  })();

  // ------------------------------------------------------------------
  // Stasiun Sunny Shore: peron batu di sisi barat rel dekat spawn,
  // bangunan stasiun beratap genteng dengan menara jam, kanopi peron,
  // papan nama, bangku tunggu, lampu, dan petak bunga. Kereta
  // berhenti di sini 6 detik setiap putaran.
  // ------------------------------------------------------------------
  let stationPlatform = null;
  (function buildStation() {
    const railX = -2.7, cz = 20;
    const platX = railX - 2.55;              // tepi peron dekat rel
    const groundY = getTerrainHeight(platX, cz);
    const g = new THREE.Group();
    g.position.set(0, groundY, cz);
    const stoneMatS = new THREE.MeshLambertMaterial({ map: sharedStoneTex });
    const creamMat = new THREE.MeshLambertMaterial({ map: makePlasterTexture(), color: 0xfff3d6 });
    const roofMatS = new THREE.MeshLambertMaterial({ map: sharedTerracottaTex });
    const timberMatS = new THREE.MeshLambertMaterial({ color: 0x5e4028 });
    const winMatS = new THREE.MeshBasicMaterial({ color: timePresets[0].windowGlow });
    windowMats.push(winMatS);

    // Peron batu memanjang mengikuti rel + ramp di kedua ujung
    const platform = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.62, 17), stoneMatS);
    platform.position.set(platX, 0.31, 0);
    platform.castShadow = true; platform.receiveShadow = true;
    g.add(platform);
    stationPlatform = { xMin: platX - 1.7, xMax: platX + 1.7, zMin: cz - 8.5, zMax: cz + 8.5, yTop: groundY + 0.62 };
    [-1, 1].forEach(function (dir) {
      const ramp = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.16, 2.6), stoneMatS);
      ramp.position.set(platX, 0.28, dir * 9.6);
      ramp.rotation.x = dir * 0.22;
      ramp.castShadow = true; ramp.receiveShadow = true;
      g.add(ramp);
    });
    // Garis kuning pengaman di tepi peron
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.03, 16.6),
      new THREE.MeshLambertMaterial({ color: 0xffd166 }));
    line.position.set(platX + 1.35, 0.635, 0);
    g.add(line);

    // Bangunan stasiun di belakang peron
    const bx = platX - 4.6;
    const base = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.7, 11), stoneMatS);
    base.position.set(bx, 0.35, 0); base.castShadow = true; base.receiveShadow = true;
    g.add(base);
    const body = new THREE.Mesh(new THREE.BoxGeometry(5.2, 3.4, 10.4), creamMat);
    body.position.set(bx, 2.4, 0); body.castShadow = true; body.receiveShadow = true;
    g.add(body);
    // Atap pelana genteng memanjang
    [-1, 1].forEach(function (dir) {
      const roof = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.24, 11.6), roofMatS);
      roof.position.set(bx + dir * 1.45, 4.85, 0);
      roof.rotation.z = -dir * 0.62;
      roof.castShadow = true;
      g.add(roof);
    });
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.3, 11.7), timberMatS);
    ridge.position.set(bx, 5.78, 0);
    g.add(ridge);
    // Segitiga gabel ujung
    [-5.2, 5.2].forEach(function (oz) {
      const shape = new THREE.Shape();
      shape.moveTo(-2.6, 0); shape.lineTo(2.6, 0); shape.lineTo(0, 1.7); shape.closePath();
      const gable = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.24, bevelEnabled: false }), creamMat);
      gable.position.set(bx, 4.1, oz - 0.12);
      gable.castShadow = true;
      g.add(gable);
    });
    // Menara jam di tengah atap
    const tower = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.2, 1.5), creamMat);
    tower.position.set(bx, 6.6, 0); tower.castShadow = true;
    g.add(tower);
    const towerRoof = new THREE.Mesh(new THREE.ConeGeometry(1.35, 1.15, 4), roofMatS);
    towerRoof.rotation.y = Math.PI / 4;
    towerRoof.position.set(bx, 8.25, 0); towerRoof.castShadow = true;
    g.add(towerRoof);
    const clockFace = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.10, 20),
      new THREE.MeshBasicMaterial({ color: 0xffffff }));
    clockFace.rotation.z = Math.PI / 2;
    clockFace.position.set(bx + 0.78, 6.85, 0);
    g.add(clockFace);
    const handH = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.34, 0.06), timberMatS);
    handH.position.set(bx + 0.85, 6.95, 0); handH.rotation.x = 0.6;
    g.add(handH);
    const handM = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.46, 0.05), timberMatS);
    handM.position.set(bx + 0.85, 6.80, 0.10); handM.rotation.x = -1.2;
    g.add(handM);

    // Pintu + jendela loket menghadap peron
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.3, 1.3),
      new THREE.MeshLambertMaterial({ color: 0x73492c }));
    door.position.set(bx + 2.62, 1.85, 0);
    g.add(door);
    [-3.4, 3.4].forEach(function (oz) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.5, 1.7), winMatS);
      win.position.set(bx + 2.62, 2.55, oz);
      g.add(win);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.10, 1.66, 0.12), timberMatS);
      frame.position.set(bx + 2.66, 2.55, oz);
      g.add(frame);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 1.95), timberMatS);
      sill.position.set(bx + 2.66, 1.72, oz);
      g.add(sill);
    });
    // Papan nama stasiun
    const signCanvas = document.createElement("canvas");
    signCanvas.width = 1024; signCanvas.height = 160;
    const sctx = signCanvas.getContext("2d");
    sctx.fillStyle = "#274b63"; sctx.fillRect(0, 0, 1024, 160);
    sctx.strokeStyle = "#ffd166"; sctx.lineWidth = 10;
    sctx.strokeRect(14, 14, 996, 132);
    sctx.fillStyle = "#ffffff";
    sctx.font = "bold 74px Georgia, serif";
    sctx.textAlign = "center"; sctx.textBaseline = "middle";
    sctx.fillText("STASIUN SUNNY SHORE", 512, 84);
    const signTex = new THREE.CanvasTexture(signCanvas);
    signTex.encoding = THREE.sRGBEncoding;
    signTex.anisotropy = _maxAniso;
    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.05, 6.4),
      [timberMatS, new THREE.MeshLambertMaterial({ map: signTex }), timberMatS, timberMatS, timberMatS, timberMatS]);
    sign.position.set(bx + 2.75, 3.85, 0);
    sign.castShadow = true;
    g.add(sign);

    // Kanopi peron bertiang kayu
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.16, 15.5), roofMatS);
    canopy.position.set(platX - 0.7, 3.55, 0);
    canopy.rotation.z = 0.10;
    canopy.castShadow = true;
    g.add(canopy);
    [-6.8, -3.4, 0, 3.4, 6.8].forEach(function (oz) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 2.95, 7), timberMatS);
      post.position.set(platX + 1.15, 2.08, oz);
      post.castShadow = true;
      g.add(post);
      circleColliders.push({ x: platX + 1.15, z: cz + oz, r: 0.22 });
    });

    // Bangku tunggu di peron (bisa diduduki) + lampu + petak bunga
    [-4.6, 4.6].forEach(function (oz) {
      const bench = new THREE.Group();
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.09, 2.2), sharedWoodMat);
      seat.position.y = 0.48; bench.add(seat);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.55, 2.2), sharedWoodMat);
      back.position.set(-0.30, 0.82, 0); back.rotation.z = 0.14; bench.add(back);
      [-0.9, 0.9].forEach(function (lz) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.48, 0.1), timberMatS);
        leg.position.set(0, 0.24, lz); bench.add(leg);
      });
      bench.position.set(platX - 0.9, 0.62, oz);
      bench.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
      g.add(bench);
      sitSpots.push({ dim: "beach", x: platX - 0.9, z: cz + oz, y: groundY + 0.62, yaw: Math.PI / 2, seatH: 0.53, label: "Bangku Stasiun" });
    });
    [-7.6, 7.6].forEach(function (oz) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.6, 6), timberMatS);
      post.position.set(platX + 1.15, 1.92, oz);
      g.add(post);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.38, 0.32), winMatS);
      lamp.position.set(platX + 1.15, 3.35, oz);
      g.add(lamp);
    });
    const bloomMats = [0xff8fb3, 0xffd166, 0xff7d6b].map(function (c) {
      return new THREE.MeshLambertMaterial({ color: c });
    });
    [-6.2, 6.2].forEach(function (oz, bi) {
      const planter = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.42, 2.4), timberMatS);
      planter.position.set(platX - 1.25, 0.83, oz);
      planter.castShadow = true;
      g.add(planter);
      for (let i = 0; i < 6; i++) {
        const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.14, 7, 6), bloomMats[(i + bi) % 3]);
        bloom.position.set(platX - 1.25, 1.18, oz - 0.95 + i * 0.38);
        g.add(bloom);
      }
    });
    // Peti & koper menunggu di peron
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.55, 0.7), sharedWoodMat);
    crate.position.set(platX - 1.2, 0.90, 1.8);
    crate.rotation.y = 0.4; crate.castShadow = true;
    g.add(crate);
    const suitcase = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.62, 0.85),
      new THREE.MeshLambertMaterial({ color: 0x9e4a3a }));
    suitcase.position.set(platX - 0.4, 0.93, -2.2);
    suitcase.castShadow = true;
    g.add(suitcase);

    beachWorld.add(g);
    circleColliders.push({ x: bx, z: cz, r: 4.6 });
  })();

  // ------------------------------------------------------------------
  // Kehidupan map: plaza stasiun, hutan pinus, padang bunga, kolam
  // bebek, perahu berlabuh, dan detail kecil per zona. Semua objek
  // ditempatkan sesuai lingkungannya dan menjauhi rel kereta.
  // ------------------------------------------------------------------
  const mapLifeAnim = [];
  (function buildMapLife() {
    const M = (c, o) => new THREE.MeshLambertMaterial(Object.assign({ color: c }, o || {}));
    const wood = sharedWoodMat, darkWood = darkWoodMat;
    const stoneMat = new THREE.MeshLambertMaterial({ map: sharedStoneTex });
    const terraMat = new THREE.MeshLambertMaterial({ map: sharedTerracottaTex });
    const leafMat = new THREE.MeshLambertMaterial({ map: sharedFoliageTex });
    function put(mesh, x, z, yOff, ry) {
      mesh.position.set(x, getTerrainHeight(x, z) + (yOff || 0), z);
      if (ry) mesh.rotation.y = ry;
      mesh.castShadow = true; mesh.receiveShadow = true;
      scene.add(mesh); return mesh;
    }
    function box(w, h, d, mat, x, y, z, ry) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z); if (ry) m.rotation.y = ry;
      m.castShadow = true; m.receiveShadow = true; return m;
    }
    function cyl(rt, rb, h, mat, x, y, z, seg) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 10), mat);
      m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; return m;
    }
    const houses = [[-10.2, 0.5], [-27, 63], [-31, -35], [-49, 17], [-15, -54], [-23, 97]];
    function clearSpot(x, z, r) {
      if (distToRail(x, z) < 3.4) return false;
      if (Math.abs(x - pathCenterX(z)) < 2.2) return false;
      for (const h of houses) if (Math.hypot(x - h[0], z - h[1]) < (r || 7)) return false;
      return true;
    }
    let seed = 12345;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

    // ===== Gelombang 1: plaza & desa hidup =====
    // Kios pasar dekat stasiun dengan tenda bergaris
    function marketStall(x, z, ry, colA, colB) {
      const g = new THREE.Group();
      g.add(box(2.6, 0.12, 1.5, wood, 0, 0.95, 0));
      g.add(box(2.6, 0.85, 0.1, darkWood, 0, 0.45, 0.7));
      [[-1.2, -0.65], [1.2, -0.65], [-1.2, 0.65], [1.2, 0.65]].forEach(p =>
        g.add(cyl(0.05, 0.05, 2.3, darkWood, p[0], 1.15, p[1], 6)));
      for (let i = 0; i < 6; i++) {
        const stripe = box(0.52, 0.05, 2.0, M(i % 2 ? colA : colB), -1.3 + i * 0.52, 2.42, 0);
        stripe.rotation.x = 0.28; g.add(stripe);
      }
      // dagangan: buah warna-warni di peti
      const fruitCols = [0xff8c42, 0xe63946, 0xffd166, 0x95d45a, 0xff6b9d];
      for (let i = 0; i < 4; i++) {
        g.add(box(0.55, 0.22, 0.55, wood, -0.95 + i * 0.63, 1.12, 0.15));
        for (let j = 0; j < 5; j++) {
          const f = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), M(fruitCols[(i + j) % 5]));
          f.position.set(-0.95 + i * 0.63 + (rnd() - 0.5) * 0.3, 1.28, 0.15 + (rnd() - 0.5) * 0.3);
          f.castShadow = true; g.add(f);
        }
      }
      put(g, x, z, 0, ry);
      circleColliders.push({ x: x, z: z, r: 1.7 });
    }
    marketStall(-13.5, 27.5, 0.5, 0xe63946, 0xfff3df);
    marketStall(-14.5, 12.5, -0.4, 0x2a9d8f, 0xfff3df);
    marketStall(-19, 46, 0.9, 0xf4a259, 0xfff3df);

    // Papan pengumuman plaza stasiun
    (function noticeBoard() {
      const g = new THREE.Group();
      g.add(cyl(0.07, 0.07, 2.0, darkWood, -0.8, 1.0, 0, 6));
      g.add(cyl(0.07, 0.07, 2.0, darkWood, 0.8, 1.0, 0, 6));
      g.add(box(2.1, 1.25, 0.1, wood, 0, 1.45, 0));
      const roof = box(2.4, 0.08, 0.7, terraMat, 0, 2.2, 0); roof.rotation.x = 0.3; g.add(roof);
      const paperCols = [0xfff8e7, 0xffe3ec, 0xe3f2fd, 0xfff3c4, 0xe8f5e9, 0xfff8e7];
      for (let i = 0; i < 6; i++) {
        const p = box(0.42, 0.52, 0.02, M(paperCols[i]), -0.62 + (i % 3) * 0.62, 1.62 - Math.floor(i / 3) * 0.62, 0.07);
        p.rotation.z = (rnd() - 0.5) * 0.12; g.add(p);
      }
      put(g, -11.5, 20, 0, Math.PI / 2 + 0.2);
      circleColliders.push({ x: -11.5, z: 20, r: 0.8 });
    })();

    // Bunting bendera segitiga di plaza
    function bunting(x1, z1, x2, z2) {
      const y1 = getTerrainHeight(x1, z1) + 3.4, y2 = getTerrainHeight(x2, z2) + 3.4;
      const poleMat = darkWood;
      [[x1, z1, y1], [x2, z2, y2]].forEach(p => {
        const pole = cyl(0.05, 0.06, 3.4, poleMat, p[0], p[2] - 1.7, p[1], 6);
        scene.add(pole);
        circleColliders.push({ x: p[0], z: p[1], r: 0.35 });
      });
      const cols = [0xff6b9d, 0xffd166, 0x4fd8c8, 0xff8c42, 0x9b8cf2, 0x95d45a];
      const flags = new THREE.Group();
      for (let i = 1; i < 12; i++) {
        const t = i / 12;
        const x = x1 + (x2 - x1) * t, z = z1 + (z2 - z1) * t;
        const y = y1 + (y2 - y1) * t - Math.sin(t * Math.PI) * 0.55;
        const shape = new THREE.Shape();
        shape.moveTo(-0.16, 0); shape.lineTo(0.16, 0); shape.lineTo(0, -0.42); shape.closePath();
        const f = new THREE.Mesh(new THREE.ShapeGeometry(shape),
          new THREE.MeshLambertMaterial({ color: cols[i % 6], side: THREE.DoubleSide }));
        f.position.set(x, y, z);
        f.rotation.y = Math.atan2(x2 - x1, z2 - z1) + Math.PI / 2;
        flags.add(f);
      }
      scene.add(flags);
      mapLifeAnim.push({ obj: flags, kind: "sway", ph: rnd() * 6 });
    }
    bunting(-13.5, 27.5, -11.5, 20);
    bunting(-14.5, 12.5, -11.5, 20);
    bunting(-19, 46, -16, 52);

    // Tumpukan kayu bakar, tong, dan peti di samping rumah
    houses.forEach((h, hi) => {
      const a = hi * 1.7 + 0.6;
      const wx = h[0] + Math.cos(a) * 5.6, wz = h[1] + Math.sin(a) * 5.6;
      if (!clearSpot(wx, wz, 4)) return;
      const g = new THREE.Group();
      for (let r = 0; r < 3; r++) for (let i = 0; i < 4 - r; i++) {
        const log = cyl(0.14, 0.14, 1.1, M(0x8a5a3a), -0.45 + i * 0.3 + r * 0.15, 0.15 + r * 0.26, 0, 7);
        log.rotation.z = Math.PI / 2; g.add(log);
      }
      put(g, wx, wz, 0, a);
      circleColliders.push({ x: wx, z: wz, r: 0.85 });
      const bx = h[0] + Math.cos(a + 2.2) * 5.4, bz = h[1] + Math.sin(a + 2.2) * 5.4;
      if (clearSpot(bx, bz, 4)) {
        const barrel = cyl(0.34, 0.38, 0.85, wood, 0, 0.43, 0, 10);
        const g2 = new THREE.Group(); g2.add(barrel);
        g2.add(box(0.62, 0.62, 0.62, wood, 0.75, 0.31, 0.2, 0.4));
        put(g2, bx, bz, 0, a);
        circleColliders.push({ x: bx, z: bz, r: 0.9 });
      }
    });

    // Pagar kebun rendah mengelilingi sebagian rumah
    function gardenFence(cx, cz, r, gapA) {
      const spots = [];
      for (let a = 0; a < Math.PI * 2; a += 0.16) {
        if (Math.abs(((a - gapA + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < 0.22) continue;
        const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
        if (distToRail(x, z) < 3.0) continue;
        spots.push([x, z, -a]);
        circleColliders.push({ x: x, z: z, r: 0.42 });
      }
      const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 0.62, 0.09), M(0xf5efe2), spots.length);
      const dummy = new THREE.Object3D();
      spots.forEach((sp, i) => {
        dummy.position.set(sp[0], getTerrainHeight(sp[0], sp[1]) + 0.31, sp[1]);
        dummy.rotation.set(0, sp[2], 0); dummy.scale.setScalar(1);
        dummy.updateMatrix(); inst.setMatrixAt(i, dummy.matrix);
      });
      inst.castShadow = true; scene.add(inst);
    }
    gardenFence(-10.2, 0.5, 7.2, 0.3);
    gardenFence(-27, 63, 6.6, 2.4);
    gardenFence(-15, -54, 6.2, 0.6);

    // ===== Gelombang 2: alam =====
    // Hutan pinus di kaki bukit barat (instanced)
    (function pineForest() {
      const trunkGeo = new THREE.CylinderGeometry(0.16, 0.24, 1.6, 6);
      const coneGeo = new THREE.ConeGeometry(1.5, 3.6, 8);
      const N = 90;
      const trunks = new THREE.InstancedMesh(trunkGeo, M(0x6e4a2f), N);
      const cones = new THREE.InstancedMesh(coneGeo, M(0x2e6b46), N * 2);
      const dummy = new THREE.Object3D();
      let placed = 0, guard = 0;
      while (placed < N && guard++ < 900) {
        const x = -58 - rnd() * 34, z = -75 + rnd() * 165;
        if (distToRail(x, z) < 5) continue;
        const y = getTerrainHeight(x, z);
        const sc = 0.8 + rnd() * 0.9;
        dummy.position.set(x, y + 0.8 * sc, z);
        dummy.scale.setScalar(sc); dummy.rotation.y = rnd() * 6;
        dummy.updateMatrix(); trunks.setMatrixAt(placed, dummy.matrix);
        dummy.position.y = y + (1.6 + 1.7) * sc; dummy.updateMatrix();
        cones.setMatrixAt(placed * 2, dummy.matrix);
        dummy.position.y = y + (1.6 + 3.1) * sc; dummy.scale.setScalar(sc * 0.68);
        dummy.updateMatrix(); cones.setMatrixAt(placed * 2 + 1, dummy.matrix);
        circleColliders.push({ x: x, z: z, r: 0.55 });
        placed++;
      }
      trunks.count = placed; cones.count = placed * 2;
      trunks.castShadow = cones.castShadow = true;
      scene.add(trunks); scene.add(cones);
    })();

    // Semak berbunga tersebar di padang (instanced)
    (function bushes() {
      const geo = new THREE.SphereGeometry(0.55, 8, 6);
      const N = 130;
      const inst = new THREE.InstancedMesh(geo, leafMat, N);
      const dummy = new THREE.Object3D();
      let placed = 0, guard = 0;
      while (placed < N && guard++ < 1400) {
        const z = -95 + rnd() * 195;
        const x = shorelineX(z) - 6 - rnd() * 46;
        if (!clearSpot(x, z, 6.5)) continue;
        dummy.position.set(x, getTerrainHeight(x, z) + 0.32, z);
        dummy.scale.set(0.7 + rnd() * 1.1, 0.55 + rnd() * 0.6, 0.7 + rnd() * 1.1);
        dummy.rotation.y = rnd() * 6;
        dummy.updateMatrix(); inst.setMatrixAt(placed++, dummy.matrix);
      }
      inst.count = placed; inst.castShadow = true; scene.add(inst);
    })();

    // Padang bunga warna-warni (instanced kepala bunga)
    (function flowerMeadows() {
      const geo = new THREE.SphereGeometry(0.11, 6, 5);
      const cols = [0xff6b9d, 0xffd166, 0xffffff, 0x9b8cf2, 0xff8c42];
      const patches = [[-20, -14], [-24, 34], [-17, -66], [-30, 72], [-38, -46], [-14, 82]];
      patches.forEach((p, pi) => {
        const N = 260;
        const inst = new THREE.InstancedMesh(geo, M(cols[pi % cols.length]), N);
        const dummy = new THREE.Object3D();
        let placed = 0, guard = 0;
        while (placed < N && guard++ < 900) {
          const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 6.5;
          const x = p[0] + Math.cos(a) * r, z = p[1] + Math.sin(a) * r;
          if (distToRail(x, z) < 3 || Math.abs(x - pathCenterX(z)) < 1.8) continue;
          dummy.position.set(x, getTerrainHeight(x, z) + 0.30 + rnd() * 0.16, z);
          dummy.scale.setScalar(0.8 + rnd() * 0.9);
          dummy.updateMatrix(); inst.setMatrixAt(placed++, dummy.matrix);
        }
        inst.count = placed; scene.add(inst);
      });
    })();

    // Kolam bebek di padang tengah-barat
    (function duckPond() {
      const cx = -36, cz = -10;
      const gy = getTerrainHeight(cx, cz);
      const water = new THREE.Mesh(new THREE.CircleGeometry(5.2, 26),
        new THREE.MeshLambertMaterial({ color: 0x3fa7c4, transparent: true, opacity: 0.88 }));
      water.rotation.x = -Math.PI / 2;
      water.position.set(cx, gy + 0.10, cz);
      water.receiveShadow = true; scene.add(water);
      // tepi batu + alang-alang
      for (let i = 0; i < 22; i++) {
        const a = (i / 22) * Math.PI * 2 + rnd() * 0.2;
        const x = cx + Math.cos(a) * 5.3, z = cz + Math.sin(a) * 5.3;
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32 + rnd() * 0.3), stoneMat);
        put(rock, x, z, 0.12, rnd() * 6);
        if (i % 2 === 0) {
          for (let j = 0; j < 3; j++) {
            const reed = cyl(0.02, 0.03, 1.0 + rnd() * 0.5, M(0x5a8f4e),
              x + (rnd() - 0.5) * 0.5, getTerrainHeight(x, z) + 0.55, z + (rnd() - 0.5) * 0.5, 5);
            reed.rotation.z = (rnd() - 0.5) * 0.25; scene.add(reed);
          }
        }
      }
      // bebek berenang memutar
      for (let i = 0; i < 4; i++) {
        const duck = new THREE.Group();
        const body = new THREE.Mesh(new THREE.SphereGeometry(0.30, 10, 8), M(0xffffff));
        body.scale.set(1, 0.78, 1.25); body.castShadow = true; duck.add(body);
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 7), M(i === 0 ? 0x2e8b57 : 0xffffff));
        head.position.set(0, 0.30, 0.30); duck.add(head);
        const beak = box(0.16, 0.05, 0.20, M(0xffa940), 0, 0.27, 0.50); duck.add(beak);
        const tail = box(0.20, 0.06, 0.26, M(0xf0ead8), 0, 0.14, -0.38);
        tail.rotation.x = -0.5; duck.add(tail);
        scene.add(duck);
        mapLifeAnim.push({ obj: duck, kind: "duck", cx: cx, cz: cz, y: gy + 0.16, r: 2.0 + i * 0.75, ph: i * 1.7, sp: 0.16 + i * 0.02 });
      }
      circleColliders.push({ x: cx, z: cz, r: 4.6 });
    })();

    // ===== Gelombang 3: pantai & laut =====
    // Perahu layar berlabuh, mengayun di ombak
    function sailboat(z, dist, sailCol) {
      const x = shorelineX(z) + dist;
      const g = new THREE.Group();
      const hull = box(1.1, 0.55, 3.4, M(0x9c5a34), 0, 0.28, 0); g.add(hull);
      const bow = cyl(0.02, 0.55, 1.1, M(0x9c5a34), 0, 0.28, 2.1, 4);
      bow.rotation.x = Math.PI / 2; bow.rotation.y = Math.PI / 4; g.add(bow);
      g.add(box(0.95, 0.1, 3.2, wood, 0, 0.58, 0));
      g.add(cyl(0.045, 0.045, 3.6, darkWood, 0, 2.3, 0.2, 6));
      const shape = new THREE.Shape();
      shape.moveTo(0, 0); shape.lineTo(0, 3.1); shape.lineTo(1.9, 0.25); shape.closePath();
      const sail = new THREE.Mesh(new THREE.ShapeGeometry(shape),
        new THREE.MeshLambertMaterial({ color: sailCol, side: THREE.DoubleSide }));
      sail.position.set(0.03, 0.85, 0.2); sail.rotation.y = Math.PI / 2;
      sail.castShadow = true; g.add(sail);
      const flag = box(0.02, 0.22, 0.55, M(0xe63946), 0, 4.05, -0.05); g.add(flag);
      g.position.set(x, 0.02, z);
      g.rotation.y = rnd() * 6;
      scene.add(g);
      mapLifeAnim.push({ obj: g, kind: "boat", ph: rnd() * 6, y: 0.02 });
    }
    sailboat(-34, 17, 0xfff6e8);
    sailboat(38, 20, 0xffe3ec);
    sailboat(-72, 15, 0xe3f2fd);

    // Pelampung penanda jalur renang
    for (let i = 0; i < 7; i++) {
      const z = -42 + i * 14;
      const x = shorelineX(z) + 7.5;
      const buoy = new THREE.Group();
      buoy.add(cyl(0.30, 0.36, 0.5, M(i % 2 ? 0xe63946 : 0xffffff), 0, 0.1, 0, 9));
      buoy.add(cyl(0.05, 0.05, 0.55, darkWood, 0, 0.55, 0, 5));
      buoy.position.set(x, 0, z);
      scene.add(buoy);
      mapLifeAnim.push({ obj: buoy, kind: "boat", ph: i * 1.3, y: 0 });
    }

    // Payung pantai + tikar tambahan
    function beachUmbrella(z, col) {
      const x = shorelineX(z) - 2.6;
      const g = new THREE.Group();
      const pole = cyl(0.035, 0.035, 2.1, M(0xf5efe2), 0, 1.0, 0, 6);
      pole.rotation.z = 0.16; g.add(pole);
      const canopy = new THREE.Mesh(new THREE.ConeGeometry(1.55, 0.55, 10), M(col));
      canopy.position.set(-0.17, 2.05, 0); canopy.rotation.z = 0.16;
      canopy.castShadow = true; g.add(canopy);
      const towel = box(1.0, 0.04, 1.9, M(col), 0.9, 0.05, 0.3, 0.3); g.add(towel);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), M(0xffffff));
      ball.position.set(1.5, 0.26, -0.5); ball.castShadow = true; g.add(ball);
      put(g, x, z, 0, rnd() * 6);
      circleColliders.push({ x: x, z: z, r: 0.5 });
    }
    beachUmbrella(-24, 0xff6b9d);
    beachUmbrella(30, 0x4fd8c8);
    beachUmbrella(64, 0xffd166);
    beachUmbrella(-58, 0x9b8cf2);

    // ===== Gelombang 4: detail kecil =====
    // Rumah burung di tiang dekat padang bunga & rumah
    [[-19, -12], [-25, 36], [-16, -64], [-12, 6], [-29, 70]].forEach(p => {
      if (!clearSpot(p[0], p[1], 4)) return;
      const g = new THREE.Group();
      g.add(cyl(0.05, 0.06, 2.2, darkWood, 0, 1.1, 0, 6));
      g.add(box(0.55, 0.65, 0.55, M(0xf4a259), 0, 2.45, 0));
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.52, 0.42, 4), terraMat);
      roof.position.y = 2.98; roof.rotation.y = Math.PI / 4; roof.castShadow = true; g.add(roof);
      const hole = cyl(0.11, 0.11, 0.04, M(0x3a2a1c), 0, 2.52, 0.28, 10);
      hole.rotation.x = Math.PI / 2; g.add(hole);
      put(g, p[0], p[1], 0, rnd() * 6);
      circleColliders.push({ x: p[0], z: p[1], r: 0.35 });
    });

    // Sarang lebah dekat ladang & bunga
    [[-30, 84], [-21, -16]].forEach(p => {
      const g = new THREE.Group();
      g.add(box(0.7, 0.25, 0.7, wood, 0, 0.35, 0));
      g.add(box(0.62, 0.28, 0.62, M(0xffd166), 0, 0.62, 0));
      g.add(box(0.62, 0.28, 0.62, M(0xffc94d), 0, 0.90, 0));
      const roof = box(0.85, 0.08, 0.85, darkWood, 0, 1.12, 0); g.add(roof);
      put(g, p[0], p[1], 0, rnd() * 6);
      circleColliders.push({ x: p[0], z: p[1], r: 0.7 });
    });

    // Penunjuk arah kayu di persimpangan
    function signpost(x, z, ry) {
      const g = new THREE.Group();
      g.add(cyl(0.06, 0.07, 2.1, darkWood, 0, 1.05, 0, 6));
      [[1.75, 0.5], [1.42, -0.9], [1.09, 2.2]].forEach((s, i) => {
        const board = box(1.15, 0.24, 0.05, wood, 0.45, s[0], 0);
        const holder = new THREE.Group();
        holder.rotation.y = s[1]; holder.add(board); g.add(holder);
      });
      const lamp = box(0.2, 0.26, 0.2, new THREE.MeshLambertMaterial({ color: 0xffd98a, emissive: 0x664411 }), 0, 2.28, 0);
      windowMats.push(lamp.material); g.add(lamp);
      put(g, x, z, 0, ry);
      circleColliders.push({ x: x, z: z, r: 0.45 });
    }
    signpost(pathCenterX(16) + 2.0, 16, 0.4);
    signpost(pathCenterX(-20) - 2.0, -20, -0.5);
    signpost(pathCenterX(58) + 2.0, 58, 0.9);
    signpost(-24, 78, 2.4);

    // Tumpukan batu & jamur di tepi hutan/padang
    for (let i = 0; i < 26; i++) {
      const z = -90 + rnd() * 185;
      const x = shorelineX(z) - 8 - rnd() * 44;
      if (!clearSpot(x, z, 6)) continue;
      const rockR = 0.35 + rnd() * 0.75;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(rockR), stoneMat);
      rock.scale.y = 0.72;
      put(rock, x, z, 0.16, rnd() * 6);
      circleColliders.push({ x: x, z: z, r: rockR * 0.9 });
      if (rnd() < 0.5) {
        const mg = new THREE.Group();
        mg.add(cyl(0.07, 0.09, 0.28, M(0xfff3df), 0, 0.14, 0, 7));
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.22, 9), M(0xe63946));
        cap.position.y = 0.36; cap.castShadow = true; mg.add(cap);
        put(mg, x + 0.7, z + 0.4, 0, 0);
      }
    }
  })();

  // ------------------------------------------------------------------
  // Kehidupan map gelombang 2: domba, kucing stasiun, kebun sayur,
  // jalan setapak batu, pohon rindang, kepiting pantai, lentera shrine.
  // ------------------------------------------------------------------
  (function buildMapLife2() {
    const M = (c, o) => new THREE.MeshLambertMaterial(Object.assign({ color: c }, o || {}));
    const wood = sharedWoodMat, darkWood = darkWoodMat;
    const stoneMat = new THREE.MeshLambertMaterial({ map: sharedStoneTex });
    const leafMat = new THREE.MeshLambertMaterial({ map: sharedFoliageTex });
    function put(mesh, x, z, yOff, ry) {
      mesh.position.set(x, getTerrainHeight(x, z) + (yOff || 0), z);
      if (ry) mesh.rotation.y = ry;
      mesh.castShadow = true; mesh.receiveShadow = true;
      scene.add(mesh); return mesh;
    }
    function box(w, h, d, mat, x, y, z, ry) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z); if (ry) m.rotation.y = ry;
      m.castShadow = true; m.receiveShadow = true; return m;
    }
    function cyl(rt, rb, h, mat, x, y, z, seg) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 10), mat);
      m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; return m;
    }
    let seed = 98765;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

    // Domba merumput di lembah kincir angin + pagar kandang
    (function sheepPen() {
      const cx = -44, cz = 26;
      const penSpots = [];
      for (let a = 0; a < Math.PI * 2; a += 0.14) {
        const x = cx + Math.cos(a) * 9, z = cz + Math.sin(a) * 7;
        if (distToRail(x, z) < 3) continue;
        penSpots.push([x, z, -a]);
        circleColliders.push({ x: x, z: z, r: 0.45 });
      }
      const penInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.85, 0.1), wood, penSpots.length);
      const penDummy = new THREE.Object3D();
      penSpots.forEach((sp, i) => {
        penDummy.position.set(sp[0], getTerrainHeight(sp[0], sp[1]) + 0.42, sp[1]);
        penDummy.rotation.set(0, sp[2], 0); penDummy.scale.setScalar(1);
        penDummy.updateMatrix(); penInst.setMatrixAt(i, penDummy.matrix);
      });
      penInst.castShadow = true; scene.add(penInst);
      for (let i = 0; i < 7; i++) {
        const sheep = new THREE.Group();
        const wool = new THREE.Mesh(new THREE.SphereGeometry(0.52, 10, 8), M(0xf7f3e8));
        wool.scale.set(1, 0.85, 1.3); wool.position.y = 0.62; wool.castShadow = true; sheep.add(wool);
        for (let j = 0; j < 5; j++) {
          const puff = new THREE.Mesh(new THREE.SphereGeometry(0.26, 7, 6), M(0xffffff));
          puff.position.set((rnd() - 0.5) * 0.6, 0.85 + rnd() * 0.2, (rnd() - 0.5) * 0.8);
          sheep.add(puff);
        }
        const head = new THREE.Group();
        const skull = box(0.30, 0.34, 0.42, M(0x4a3a30), 0, 0, 0.1); head.add(skull);
        head.add(box(0.34, 0.08, 0.12, M(0x4a3a30), 0, 0.10, -0.05));
        head.position.set(0, 0.72, 0.72);
        sheep.add(head);
        [[-0.28, -0.4], [0.28, -0.4], [-0.28, 0.4], [0.28, 0.4]].forEach(p =>
          sheep.add(cyl(0.055, 0.055, 0.5, M(0x4a3a30), p[0], 0.25, p[1], 6)));
        const sx = cx + (rnd() - 0.5) * 12, sz = cz + (rnd() - 0.5) * 9;
        put(sheep, sx, sz, 0, rnd() * 6);
        mapLifeAnim.push({ obj: head, kind: "graze", ph: rnd() * 6 });
        circleColliders.push({ x: sx, z: sz, r: 0.7 });
      }
    })();

    // Kucing oranye tidur di peron stasiun + kucing hitam di dermaga
    function cat(x, z, ry, col, yBase) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.30, 10, 8), M(col));
      body.scale.set(1, 0.62, 1.35); body.position.y = 0.19; body.castShadow = true; g.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.20, 9, 8), M(col));
      head.position.set(0, 0.34, 0.38); g.add(head);
      [-0.11, 0.11].forEach(ex => {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.16, 4), M(col));
        ear.position.set(ex, 0.52, 0.36); g.add(ear);
      });
      const tail = cyl(0.035, 0.05, 0.55, M(col), 0.30, 0.16, -0.25, 6);
      tail.rotation.z = 1.25; tail.rotation.y = 0.5; g.add(tail);
      g.position.set(x, yBase !== undefined ? yBase : getTerrainHeight(x, z), z);
      g.rotation.y = ry;
      scene.add(g);
      mapLifeAnim.push({ obj: tail, kind: "tail", ph: rnd() * 6 });
      mapLifeAnim.push({ obj: body, kind: "breathe", ph: rnd() * 6 });
    }
    cat(-7.6, 24.5, 2.4, 0xf2994a, getTerrainHeight(-7.6, 24.5) + 0.64);
    cat(shorelineX(-5.5) + 6.8, -4.6, -1.2, 0x3a3a44, 0.66);
    cat(-16.5, 51.5, 0.8, 0xf5efe2);

    // Kebun sayur berbaris di rumah ladang & cottage
    function vegGarden(cx, cz, ry) {
      const g = new THREE.Group();
      g.add(box(6.4, 0.16, 4.4, M(0x6e4a2f), 0, 0.08, 0));
      const cropCols = [0x5da244, 0x7cb342, 0xff8c42, 0x95d45a];
      for (let r = 0; r < 4; r++) {
        g.add(box(6.0, 0.14, 0.55, M(0x7d5636), 0, 0.20, -1.55 + r * 1.03));
        for (let i = 0; i < 9; i++) {
          const crop = new THREE.Mesh(new THREE.SphereGeometry(0.20, 7, 6), M(cropCols[r]));
          crop.scale.y = 0.75;
          crop.position.set(-2.65 + i * 0.66, 0.38, -1.55 + r * 1.03);
          crop.castShadow = true; g.add(crop);
        }
      }
      put(g, cx, cz, 0, ry);
      circleColliders.push({ x: cx, z: cz, r: 3.0 });
    }
    vegGarden(-29, 92, 0.5);
    vegGarden(-16, -6, -0.3);

    // Jalan setapak batu cabang menuju rumah-rumah
    function stonePath(x1, z1, x2, z2) {
      const len = Math.hypot(x2 - x1, z2 - z1);
      const n = Math.floor(len / 1.15);
      const spots = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const x = x1 + (x2 - x1) * t + (rnd() - 0.5) * 0.3;
        const z = z1 + (z2 - z1) * t + (rnd() - 0.5) * 0.3;
        if (distToRail(x, z) < 2.6) continue;
        spots.push([x, z, 0.85 + rnd() * 0.4, rnd() * 6]);
      }
      const inst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.46, 0.52, 0.09, 8), stoneMat, spots.length);
      const dummy = new THREE.Object3D();
      spots.forEach((sp, i) => {
        dummy.position.set(sp[0], getTerrainHeight(sp[0], sp[1]) + 0.05, sp[1]);
        dummy.rotation.set(0, sp[3], 0); dummy.scale.set(sp[2], 1, sp[2]);
        dummy.updateMatrix(); inst.setMatrixAt(i, dummy.matrix);
      });
      inst.receiveShadow = true; scene.add(inst);
    }
    stonePath(pathCenterX(0), 0, -8, 0.5);
    stonePath(pathCenterX(63), 63, -24, 63);
    stonePath(pathCenterX(-35), -35, -28, -35);
    stonePath(pathCenterX(-54), -54, -13, -54);
    stonePath(pathCenterX(20), 20, -11, 20);
    stonePath(-20, 80, -23, 93);

    // Pohon rindang tambahan di padang (instanced batang + tajuk)
    (function meadowTrees() {
      const N = 46;
      const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.30, 2.2, 7), M(0x7a5230), N);
      const canopies = new THREE.InstancedMesh(new THREE.SphereGeometry(1.7, 10, 8), leafMat, N * 2);
      const dummy = new THREE.Object3D();
      const houses = [[-10.2, 0.5], [-27, 63], [-31, -35], [-49, 17], [-15, -54], [-23, 97]];
      let placed = 0, guard = 0;
      while (placed < N && guard++ < 900) {
        const z = -92 + rnd() * 190;
        const x = shorelineX(z) - 9 - rnd() * 40;
        if (distToRail(x, z) < 4.5 || Math.abs(x - pathCenterX(z)) < 3.4) continue;
        if (houses.some(h => Math.hypot(x - h[0], z - h[1]) < 8.5)) continue;
        if (Math.hypot(x + 40, z - 80) < 24) continue; // ladang gandum
        if (Math.hypot(x + 36, z + 10) < 9) continue;   // kolam bebek
        const y = getTerrainHeight(x, z);
        const sc = 0.85 + rnd() * 0.8;
        dummy.position.set(x, y + 1.1 * sc, z);
        dummy.scale.setScalar(sc); dummy.rotation.y = rnd() * 6;
        dummy.updateMatrix(); trunks.setMatrixAt(placed, dummy.matrix);
        dummy.position.y = y + 3.1 * sc; dummy.scale.set(sc, sc * 0.88, sc);
        dummy.updateMatrix(); canopies.setMatrixAt(placed * 2, dummy.matrix);
        dummy.position.set(x + 0.9 * sc, y + 2.5 * sc, z + 0.4 * sc);
        dummy.scale.setScalar(sc * 0.62); dummy.updateMatrix();
        canopies.setMatrixAt(placed * 2 + 1, dummy.matrix);
        circleColliders.push({ x: x, z: z, r: 0.6 });
        placed++;
      }
      trunks.count = placed; canopies.count = placed * 2;
      trunks.castShadow = canopies.castShadow = true;
      scene.add(trunks); scene.add(canopies);
    })();

    // Lentera batu berderet menuju shrine sakura
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      const x = -14 + (-21 + 14) * t + (i % 2 ? 1.6 : -1.6);
      const z = -18 + (-26 + 18) * t;
      if (distToRail(x, z) < 3) continue;
      const g = new THREE.Group();
      g.add(cyl(0.16, 0.22, 0.75, stoneMat, 0, 0.38, 0, 8));
      const lampMat = new THREE.MeshLambertMaterial({ color: 0xffe0a8, emissive: 0x775522 });
      windowMats.push(lampMat);
      g.add(box(0.42, 0.42, 0.42, lampMat, 0, 0.98, 0));
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.48, 0.34, 4), stoneMat);
      roof.position.y = 1.36; roof.rotation.y = Math.PI / 4; roof.castShadow = true; g.add(roof);
      put(g, x, z, 0, rnd() * 6);
      circleColliders.push({ x: x, z: z, r: 0.45 });
    }

    // Kepiting merah berjalan menyamping di pantai
    for (let i = 0; i < 5; i++) {
      const crab = new THREE.Group();
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.20, 9, 7), M(0xe4572e));
      body.scale.set(1.25, 0.55, 1); body.position.y = 0.14; body.castShadow = true; crab.add(body);
      [-0.30, 0.30].forEach(cx2 => {
        const claw = new THREE.Mesh(new THREE.SphereGeometry(0.11, 7, 6), M(0xf0714a));
        claw.position.set(cx2, 0.16, 0.20); crab.add(claw);
        const eye = cyl(0.015, 0.015, 0.16, M(0x3a2a1c), cx2 * 0.4, 0.30, 0.14, 4);
        crab.add(eye);
      });
      const z0 = -40 + i * 19;
      const x0 = shorelineX(z0) + 0.6;
      crab.position.set(x0, 0.06, z0);
      scene.add(crab);
      mapLifeAnim.push({ obj: crab, kind: "crab", x: x0, z: z0, ph: rnd() * 6 });
    }

    // Gerobak bunga di plaza & dekat cottage
    function flowerCart(x, z, ry) {
      const g = new THREE.Group();
      g.add(box(1.9, 0.14, 1.1, wood, 0, 0.72, 0));
      g.add(box(1.9, 0.4, 0.08, darkWood, 0, 0.95, 0.52));
      g.add(box(1.9, 0.4, 0.08, darkWood, 0, 0.95, -0.52));
      [-0.95, 0.95].forEach(wx => {
        const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 7, 14), darkWood);
        wheel.position.set(wx, 0.42, 0); wheel.rotation.y = Math.PI / 2;
        wheel.castShadow = true; g.add(wheel);
      });
      const cols = [0xff6b9d, 0xffd166, 0x9b8cf2, 0xff8c42, 0xffffff];
      for (let i = 0; i < 14; i++) {
        const f = new THREE.Mesh(new THREE.SphereGeometry(0.13, 7, 6), M(cols[i % 5]));
        f.position.set(-0.8 + (i % 7) * 0.27, 1.05 + Math.floor(i / 7) * 0.16, (rnd() - 0.5) * 0.6);
        f.castShadow = true; g.add(f);
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.15, 6, 5), leafMat);
        leaf.position.set(f.position.x, 0.92, f.position.z); g.add(leaf);
      }
      put(g, x, z, 0, ry);
      circleColliders.push({ x: x, z: z, r: 1.2 });
    }
    flowerCart(-12.5, 33, 0.7);
    flowerCart(-6.5, -4.5, -0.4);
  })();

  // ------------------------------------------------------------------
  // Kehidupan map gelombang 3: air mancur plaza, balon udara, pelangi
  // pagi, menara observatorium, rumah tambahan, jembatan kolam.
  // ------------------------------------------------------------------
  (function buildMapLife3() {
    const M = (c, o) => new THREE.MeshLambertMaterial(Object.assign({ color: c }, o || {}));
    const wood = sharedWoodMat, darkWood = darkWoodMat;
    const stoneMat = new THREE.MeshLambertMaterial({ map: sharedStoneTex });
    function put(mesh, x, z, yOff, ry) {
      mesh.position.set(x, getTerrainHeight(x, z) + (yOff || 0), z);
      if (ry) mesh.rotation.y = ry;
      mesh.castShadow = true; mesh.receiveShadow = true;
      scene.add(mesh); return mesh;
    }
    function box(w, h, d, mat, x, y, z, ry) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z); if (ry) m.rotation.y = ry;
      m.castShadow = true; m.receiveShadow = true; return m;
    }
    function cyl(rt, rb, h, mat, x, y, z, seg) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 12), mat);
      m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; return m;
    }

    // Air mancur di plaza barat stasiun
    (function fountain() {
      const cx = -17.5, cz = 20;
      const g = new THREE.Group();
      g.add(cyl(2.3, 2.5, 0.65, stoneMat, 0, 0.33, 0, 18));
      const water = new THREE.Mesh(new THREE.CircleGeometry(2.05, 18),
        new THREE.MeshLambertMaterial({ color: 0x4fc3e8, transparent: true, opacity: 0.9 }));
      water.rotation.x = -Math.PI / 2; water.position.y = 0.58; g.add(water);
      g.add(cyl(0.22, 0.34, 1.5, stoneMat, 0, 1.1, 0, 10));
      g.add(cyl(0.85, 0.55, 0.28, stoneMat, 0, 1.9, 0, 14));
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.30, 12, 10),
        new THREE.MeshLambertMaterial({ color: 0xbfefff, emissive: 0x225577 }));
      orb.position.y = 2.35; orb.castShadow = true; g.add(orb);
      put(g, cx, cz, 0, 0);
      circleColliders.push({ x: cx, z: cz, r: 2.7 });
      mapLifeAnim.push({ obj: g, kind: "fountain", x: cx, z: cz, y: getTerrainHeight(cx, cz) + 2.3 });
    })();

    // Balon udara melayang mengelilingi map
    (function balloon() {
      const g = new THREE.Group();
      const cols = [0xff6b9d, 0xfff3df, 0x4fd8c8, 0xfff3df, 0xffd166, 0xfff3df];
      for (let i = 0; i < 6; i++) {
        const seg = new THREE.Mesh(
          new THREE.SphereGeometry(3.4, 6, 10, (i / 6) * Math.PI * 2, Math.PI / 3), M(cols[i]));
        seg.scale.y = 1.12; g.add(seg);
      }
      g.add(cyl(0.9, 0.55, 1.1, M(0x9c5a34), 0, -4.6, 0, 8));
      [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]].forEach(p => {
        const rope = cyl(0.02, 0.02, 2.2, darkWood, p[0], -3.2, p[1], 4);
        rope.rotation.z = p[0] * 0.35; rope.rotation.x = -p[1] * 0.35; g.add(rope);
      });
      scene.add(g);
      mapLifeAnim.push({ obj: g, kind: "balloon", ph: 0 });
    })();

    // Pelangi pagi di atas laut timur
    (function rainbow() {
      const cols = [0xff6b6b, 0xffa940, 0xffd166, 0x95d45a, 0x4fb8e8, 0x9b8cf2];
      const g = new THREE.Group();
      cols.forEach((c, i) => {
        const arc = new THREE.Mesh(
          new THREE.TorusGeometry(52 - i * 1.7, 0.85, 6, 40, Math.PI),
          new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.34, fog: false }));
        g.add(arc);
      });
      g.position.set(95, -2, -30);
      g.rotation.y = Math.PI / 2;
      scene.add(g);
      mapLifeAnim.push({ obj: g, kind: "rainbow" });
    })();

    // Menara observatorium di bukit barat
    (function observatory() {
      const cx = -68, cz = -24;
      const g = new THREE.Group();
      g.add(cyl(2.6, 3.1, 6.5, stoneMat, 0, 3.25, 0, 14));
      const dome = new THREE.Mesh(new THREE.SphereGeometry(2.9, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), M(0x5b8ac9));
      dome.position.y = 6.5; dome.castShadow = true; g.add(dome);
      const scope = cyl(0.32, 0.42, 3.4, M(0xd8b98a), 1.6, 8.3, 0, 10);
      scope.rotation.z = -0.85; g.add(scope);
      const door = box(0.95, 1.9, 0.12, darkWood, 0, 0.95, 2.95); g.add(door);
      const winMat = new THREE.MeshLambertMaterial({ color: 0xffd98a, emissive: 0x664411 });
      windowMats.push(winMat);
      g.add(box(0.7, 0.9, 0.1, winMat, 2.2, 4.4, 1.6, 0.95));
      g.add(box(0.7, 0.9, 0.1, winMat, -2.2, 4.4, 1.6, -0.95));
      put(g, cx, cz, 0, 0.5);
      circleColliders.push({ x: cx, z: cz, r: 3.4 });
    })();

    // Rumah tambahan mengisi utara & barat daya
    createCottage(-30, -84, 0.35, { wall: 0xf3e8ff, roof: 0x9b8cf2, shutter: 0x6a5a9e, flowers: true, roundWin: true, scale: 0.95 });
    createCottage(-44, 56, 1.15, { wall: 0xffe8d6, roof: 0xe88ca0, shutter: 0x9e5a6a, flowers: true, scale: 1.0 });

    // Jembatan lengkung kecil di tepi kolam bebek
    (function pondBridge() {
      const cx = -36, cz = -4.2;
      const g = new THREE.Group();
      for (let i = 0; i < 7; i++) {
        const t = i / 6;
        const plank = box(1.7, 0.1, 0.85, wood, 0, Math.sin(t * Math.PI) * 0.55, -2.6 + t * 5.2);
        plank.rotation.x = Math.cos(t * Math.PI) * 0.42;
        g.add(plank);
      }
      [-0.8, 0.8].forEach(px => {
        for (let i = 0; i < 5; i++) {
          const t = i / 4;
          g.add(cyl(0.045, 0.045, 0.75, darkWood, px, Math.sin(t * Math.PI) * 0.55 + 0.38, -2.6 + t * 5.2, 6));
        }
      });
      put(g, cx, cz, 0.12, 0);
    })();

    // Lampu taman berderet di plaza & jalan utama
    [[-12, 30], [-12, 10], [-20, 26], [-20, 14]].forEach(p => {
      if (distToRail(p[0], p[1]) < 3) return;
      const g = new THREE.Group();
      g.add(cyl(0.06, 0.08, 2.9, M(0x2f4858), 0, 1.45, 0, 8));
      const lampMat = new THREE.MeshLambertMaterial({ color: 0xffe6b0, emissive: 0x886622 });
      windowMats.push(lampMat);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), lampMat);
      bulb.position.y = 3.05; g.add(bulb);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.3, 8), M(0x2f4858));
      cap.position.y = 3.38; cap.castShadow = true; g.add(cap);
      put(g, p[0], p[1], 0, 0);
      circleColliders.push({ x: p[0], z: p[1], r: 0.4 });
    });
  })();


  // Sentuhan akhir map: topiary plaza, tulip kincir, karpet sakura
  (function buildMapLife4() {
    const M = (c) => new THREE.MeshLambertMaterial({ color: c });
    const leafMat = new THREE.MeshLambertMaterial({ map: sharedFoliageTex });
    const stoneMat = new THREE.MeshLambertMaterial({ map: sharedStoneTex });
    let seed = 4242;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    // Topiary dalam pot mengelilingi air mancur
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.4;
      const x = -17.5 + Math.cos(a) * 4.6, z = 20 + Math.sin(a) * 4.6;
      const g = new THREE.Group();
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.32, 0.55, 10), M(0xc96f4a));
      pot.position.y = 0.28; pot.castShadow = true; g.add(pot);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.62, 10, 8), leafMat);
      ball.position.y = 1.15; ball.castShadow = true; g.add(ball);
      const ball2 = new THREE.Mesh(new THREE.SphereGeometry(0.42, 9, 7), leafMat);
      ball2.position.y = 1.85; ball2.castShadow = true; g.add(ball2);
      g.position.set(x, getTerrainHeight(x, z), z);
      scene.add(g);
      circleColliders.push({ x: x, z: z, r: 0.65 });
    }
    // Barisan tulip di lembah kincir angin
    const tulipCols = [0xff6b9d, 0xffd166, 0xe63946, 0xffffff];
    tulipCols.forEach((c, row) => {
      const N = 120;
      const inst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 6, 6), M(c), N);
      const dummy = new THREE.Object3D();
      let placed = 0;
      for (let i = 0; i < N; i++) {
        const x = -52 + (i % 30) * 0.75 + (rnd() - 0.5) * 0.3;
        const z = 2 + row * 1.6 + Math.floor(i / 30) * 0.7 + (rnd() - 0.5) * 0.3;
        if (distToRail(x, z) < 3) continue;
        dummy.position.set(x, getTerrainHeight(x, z) + 0.42, z);
        dummy.scale.set(0.8, 1.25, 0.8);
        dummy.updateMatrix(); inst.setMatrixAt(placed++, dummy.matrix);
      }
      inst.count = placed; scene.add(inst);
    });
    // Karpet kelopak sakura di tanah bawah pohon sakura
    for (let i = 0; i < 14; i++) {
      const a = rnd() * Math.PI * 2, r = rnd() * 7;
      const x = -21 + Math.cos(a) * r, z = -24 + Math.sin(a) * r;
      const disc = new THREE.Mesh(new THREE.CircleGeometry(0.9 + rnd() * 1.3, 10),
        new THREE.MeshLambertMaterial({ color: 0xf8c8dc, transparent: true, opacity: 0.75 }));
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(x, getTerrainHeight(x, z) + 0.045, z);
      disc.receiveShadow = true; scene.add(disc);
    }
    // Batu karang di laut dekat pantai
    for (let i = 0; i < 9; i++) {
      const z = -80 + i * 19 + rnd() * 6;
      const x = shorelineX(z) + 11 + rnd() * 7;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.8 + rnd() * 1.1), stoneMat);
      rock.scale.y = 0.65;
      rock.position.set(x, 0.1, z);
      rock.rotation.y = rnd() * 6;
      rock.castShadow = true; scene.add(rock);
    }
  })();

  // ------------------------------------------------------------------
  // Kehidupan map gelombang 5-6: warga desa, ladang bunga matahari &
  // lavender, labu, rumpun bambu, rumah pohon, voli pantai, lentera
  // gantung plaza.
  // ------------------------------------------------------------------
  (function buildMapLife5() {
    const M = (c, o) => new THREE.MeshLambertMaterial(Object.assign({ color: c }, o || {}));
    const wood = sharedWoodMat, darkWood = darkWoodMat;
    const leafMat = new THREE.MeshLambertMaterial({ map: sharedFoliageTex });
    function put(mesh, x, z, yOff, ry) {
      mesh.position.set(x, getTerrainHeight(x, z) + (yOff || 0), z);
      if (ry) mesh.rotation.y = ry;
      mesh.castShadow = true; mesh.receiveShadow = true;
      scene.add(mesh); return mesh;
    }
    function box(w, h, d, mat, x, y, z, ry) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z); if (ry) m.rotation.y = ry;
      m.castShadow = true; m.receiveShadow = true; return m;
    }
    function cyl(rt, rb, h, mat, x, y, z, seg) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 10), mat);
      m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; return m;
    }
    let seed = 13579;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

    // Warga desa chibi: nelayan, petani, kepala stasiun, anak-anak
    function villager(x, z, ry, shirt, pants, hatCol, kind) {
      const g = new THREE.Group();
      const legL = box(0.20, 0.52, 0.22, M(pants), -0.14, 0.26, 0);
      const legR = box(0.20, 0.52, 0.22, M(pants), 0.14, 0.26, 0);
      g.add(legL); g.add(legR);
      const torso = box(0.62, 0.72, 0.40, M(shirt), 0, 0.88, 0); g.add(torso);
      const armL = new THREE.Group(); armL.position.set(-0.40, 1.16, 0);
      armL.add(box(0.17, 0.58, 0.19, M(shirt), 0, -0.26, 0));
      armL.add(box(0.15, 0.16, 0.16, M(0xf2c49b), 0, -0.60, 0));
      const armR = armL.clone(); armR.position.x = 0.40;
      g.add(armL); g.add(armR);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 10), M(0xf7cf9f));
      head.position.y = 1.58; head.castShadow = true; g.add(head);
      [-0.12, 0.12].forEach(ex => {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 5), M(0x2a2a33));
        eye.position.set(ex, 1.62, 0.31); g.add(eye);
      });
      const hat = new THREE.Group();
      hat.add(cyl(0.46, 0.48, 0.06, M(hatCol), 0, 0, 0, 14));
      hat.add(cyl(0.27, 0.30, 0.26, M(hatCol), 0, 0.15, 0, 12));
      hat.position.y = 1.86; g.add(hat);
      put(g, x, z, 0, ry);
      if (kind === "fishing") g.position.y = 0.66; // berdiri di dermaga
      circleColliders.push({ x: x, z: z, r: 0.55 });
      mapLifeAnim.push({ obj: g, kind: kind || "npc", armL: armL, armR: armR, head: head, ph: rnd() * 6, y: g.position.y, x: x, z: z });
      return g;
    }
    villager(shorelineX(-5.5) + 7.6, -6.3, Math.PI / 2, 0x2a9d8f, 0x3a4a6b, 0xe8c46a, "fishing");
    villager(-34, 76, 2.2, 0xe88ca0, 0x6a5a4a, 0xd8b98a, "npc");
    villager(-6.2, 17.5, Math.PI / 2, 0x274b63, 0x2a2a33, 0x1d3550, "npc");
    villager(-15.5, 24, -0.6, 0xffd166, 0xe63946, 0xffffff, "kid");
    villager(-14, 16, 2.8, 0x9b8cf2, 0x4a7a9e, 0xff6b9d, "kid");
    villager(-20, -22, 0.9, 0xf5efe2, 0x8a5a6a, 0xf8c8dc, "npc");
    villager(-44, 22, 1.4, 0x95d45a, 0x5a4a3a, 0xe8c46a, "npc");

    // Ladang bunga matahari utara
    (function sunflowers() {
      const cx = -26, cz = -68;
      const N = 170;
      const stems = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.03, 0.04, 1.5, 5), M(0x4e7d3a), N);
      const heads = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.30, 0.30, 0.09, 12), M(0xffc21c), N);
      const centers = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.17, 0.17, 0.11, 10), M(0x6e4a1f), N);
      const dummy = new THREE.Object3D();
      let placed = 0, guard = 0;
      while (placed < N && guard++ < 800) {
        const x = cx + (rnd() - 0.5) * 20, z = cz + (rnd() - 0.5) * 13;
        if (distToRail(x, z) < 3.2 || Math.abs(x - pathCenterX(z)) < 2.4) continue;
        const y = getTerrainHeight(x, z);
        const h = 1.3 + rnd() * 0.55;
        dummy.position.set(x, y + h / 2, z);
        dummy.scale.set(1, h / 1.5, 1); dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix(); stems.setMatrixAt(placed, dummy.matrix);
        dummy.position.y = y + h;
        dummy.scale.setScalar(0.85 + rnd() * 0.5);
        dummy.rotation.set(Math.PI / 2 - 0.35, 0, 0);
        dummy.updateMatrix(); heads.setMatrixAt(placed, dummy.matrix);
        centers.setMatrixAt(placed, dummy.matrix);
        placed++;
      }
      stems.count = heads.count = centers.count = placed;
      heads.castShadow = true;
      scene.add(stems); scene.add(heads); scene.add(centers);
    })();

    // Ladang lavender barat laut
    (function lavender() {
      const cx = -46, cz = -52;
      const N = 420;
      const inst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 6, 6), M(0x9b7ed9), N);
      const dummy = new THREE.Object3D();
      let placed = 0, guard = 0;
      while (placed < N && guard++ < 1200) {
        const x = cx + (rnd() - 0.5) * 24, z = cz + (rnd() - 0.5) * 15;
        if (distToRail(x, z) < 3) continue;
        dummy.position.set(x, getTerrainHeight(x, z) + 0.42 + rnd() * 0.2, z);
        dummy.scale.set(0.8, 1.5, 0.8);
        dummy.updateMatrix(); inst.setMatrixAt(placed++, dummy.matrix);
      }
      inst.count = placed; scene.add(inst);
    })();

    // Kebun labu dekat rumah ladang
    (function pumpkins() {
      for (let i = 0; i < 16; i++) {
        const x = -18 + (rnd() - 0.5) * 11, z = 104 + (rnd() - 0.5) * 8;
        if (distToRail(x, z) < 3) continue;
        const r = 0.34 + rnd() * 0.3;
        const p = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), M(i % 4 === 0 ? 0xf5efe2 : 0xe87c2e));
        p.scale.y = 0.78;
        put(p, x, z, r * 0.72, rnd() * 6);
        const stem = cyl(0.04, 0.06, 0.22, M(0x4e7d3a), x, getTerrainHeight(x, z) + r * 1.45, z, 6);
        stem.rotation.z = 0.3; scene.add(stem);
        circleColliders.push({ x: x, z: z, r: r * 0.95 });
      }
    })();

    // Rumpun bambu dekat shrine
    (function bamboo() {
      const cx = -27, cz = -18;
      const N = 60;
      const inst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.055, 0.07, 4.6, 6), M(0x6fae4e), N);
      const leaves = new THREE.InstancedMesh(new THREE.SphereGeometry(0.55, 7, 6), leafMat, N);
      const dummy = new THREE.Object3D();
      let placed = 0, guard = 0;
      while (placed < N && guard++ < 500) {
        const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 4.6;
        const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
        if (distToRail(x, z) < 3.4) continue;
        const y = getTerrainHeight(x, z);
        const h = 0.8 + rnd() * 0.55;
        dummy.position.set(x, y + 2.3 * h, z);
        dummy.scale.set(1, h, 1);
        dummy.rotation.set((rnd() - 0.5) * 0.07, 0, (rnd() - 0.5) * 0.07);
        dummy.updateMatrix(); inst.setMatrixAt(placed, dummy.matrix);
        dummy.position.y = y + 4.6 * h;
        dummy.scale.set(1, 0.7, 1); dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix(); leaves.setMatrixAt(placed, dummy.matrix);
        if (placed % 4 === 0) circleColliders.push({ x: x, z: z, r: 0.3 });
        placed++;
      }
      inst.count = leaves.count = placed;
      inst.castShadow = true;
      scene.add(inst); scene.add(leaves);
    })();

    // Rumah pohon besar di padang selatan
    (function treehouse() {
      const cx = -22, cz = 40;
      const g = new THREE.Group();
      const trunk = cyl(0.55, 0.85, 4.6, M(0x7a5230), 0, 2.3, 0, 10); g.add(trunk);
      [[-1.4, 4.4, 0.4], [1.3, 4.8, -0.5], [0.2, 5.4, 1.1]].forEach(p => {
        const can = new THREE.Mesh(new THREE.SphereGeometry(2.1, 11, 9), leafMat);
        can.position.set(p[0], p[1], p[2]); can.scale.y = 0.85; can.castShadow = true; g.add(can);
      });
      g.add(box(3.0, 0.18, 3.0, wood, 0, 3.1, 0));
      g.add(box(2.3, 1.7, 2.3, M(0xf2e8d5), 0, 4.05, 0));
      const roof = new THREE.Mesh(new THREE.ConeGeometry(2.15, 1.25, 4), M(0xc96f4a));
      roof.position.y = 5.5; roof.rotation.y = Math.PI / 4; roof.castShadow = true; g.add(roof);
      const winMat = new THREE.MeshLambertMaterial({ color: 0xffd98a, emissive: 0x664411 });
      windowMats.push(winMat);
      g.add(box(0.65, 0.65, 0.08, winMat, 0, 4.2, 1.17));
      g.add(box(0.75, 1.35, 0.08, darkWood, 0.65, 3.85, 1.17));
      // tangga tali
      for (let i = 0; i < 7; i++) {
        g.add(box(0.72, 0.07, 0.16, wood, 0.65, 2.9 - i * 0.42, 1.55));
      }
      [-0.32, 0.32].forEach(off => {
        const rope = cyl(0.025, 0.025, 3.0, darkWood, 0.65 + off, 1.6, 1.55, 5);
        g.add(rope);
      });
      // ayunan ban
      const swing = new THREE.Group();
      swing.position.set(-1.9, 4.3, 0.6);
      swing.add(cyl(0.02, 0.02, 2.3, darkWood, 0, -1.15, 0, 4));
      const tire = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.13, 8, 16), M(0x3a3a44));
      tire.rotation.x = Math.PI / 2; tire.position.y = -2.45; tire.castShadow = true;
      swing.add(tire);
      g.add(swing);
      mapLifeAnim.push({ obj: swing, kind: "swing", ph: 0 });
      put(g, cx, cz, 0, 0.7);
      circleColliders.push({ x: cx, z: cz, r: 1.15 });
    })();

    // Lapangan voli pantai
    (function volleyball() {
      const cz = 48;
      const cx = shorelineX(cz) - 4.6;
      const g = new THREE.Group();
      [-3.2, 3.2].forEach(pz => g.add(cyl(0.05, 0.05, 2.5, M(0xf5efe2), 0, 1.25, pz, 7)));
      const net = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 0.95, 12, 3),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.38, side: THREE.DoubleSide, wireframe: true }));
      net.position.y = 1.85; net.rotation.y = Math.PI / 2; g.add(net);
      g.add(box(0.06, 0.09, 6.5, M(0xe63946), 0, 2.35, 0));
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.27, 11, 9), M(0xffffff));
      ball.position.set(1.6, 0.27, 1.2); ball.castShadow = true; g.add(ball);
      const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.045, 6, 18), M(0x4fb8e8));
      stripe.position.copy(ball.position); stripe.rotation.x = 0.7; g.add(stripe);
      put(g, cx, cz, 0, 0.15);
      circleColliders.push({ x: cx, z: cz - 3.2, r: 0.35 });
      circleColliders.push({ x: cx, z: cz + 3.2, r: 0.35 });
    })();

    // Lentera gantung berderet di plaza (menyala malam)
    function lanternString(x1, z1, x2, z2) {
      const y1 = getTerrainHeight(x1, z1) + 3.6, y2 = getTerrainHeight(x2, z2) + 3.6;
      const cols = [0xffd98a, 0xffb3c8, 0xbfefff, 0xffe3a8];
      for (let i = 1; i < 9; i++) {
        const t = i / 9;
        const x = x1 + (x2 - x1) * t, z = z1 + (z2 - z1) * t;
        const y = y1 + (y2 - y1) * t - Math.sin(t * Math.PI) * 0.5;
        const mat = new THREE.MeshLambertMaterial({ color: cols[i % 4], emissive: 0x775522 });
        windowMats.push(mat);
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.19, 9, 8), mat);
        lamp.scale.y = 1.2;
        lamp.position.set(x, y - 0.28, z);
        scene.add(lamp);
        const cord = cyl(0.012, 0.012, 0.3, darkWood, x, y - 0.05, z, 4);
        scene.add(cord);
      }
    }
    lanternString(-13.5, 27.5, -17.5, 20);
    lanternString(-14.5, 12.5, -17.5, 20);
    lanternString(-19, 46, -16, 52);
  })();


  // Gelombang 6: menara penjaga pantai, palang kereta, gua bukit,
  // air terjun kecil, bangku pemandangan tambahan
  (function buildMapLife6() {
    const M = (c, o) => new THREE.MeshLambertMaterial(Object.assign({ color: c }, o || {}));
    const wood = sharedWoodMat, darkWood = darkWoodMat;
    const stoneMat = new THREE.MeshLambertMaterial({ map: sharedStoneTex });
    function put(mesh, x, z, yOff, ry) {
      mesh.position.set(x, getTerrainHeight(x, z) + (yOff || 0), z);
      if (ry) mesh.rotation.y = ry;
      mesh.castShadow = true; mesh.receiveShadow = true;
      scene.add(mesh); return mesh;
    }
    function box(w, h, d, mat, x, y, z, ry) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z); if (ry) m.rotation.y = ry;
      m.castShadow = true; m.receiveShadow = true; return m;
    }
    function cyl(rt, rb, h, mat, x, y, z, seg) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 10), mat);
      m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; return m;
    }

    // Menara penjaga pantai
    (function lifeguard() {
      const cz = 6, cx = shorelineX(cz) - 3.4;
      const g = new THREE.Group();
      [[-0.85, -0.85], [0.85, -0.85], [-0.85, 0.85], [0.85, 0.85]].forEach(p => {
        const leg = cyl(0.07, 0.09, 3.0, wood, p[0], 1.5, p[1], 7);
        leg.rotation.z = -p[0] * 0.10; leg.rotation.x = p[1] * 0.10; g.add(leg);
      });
      g.add(box(2.3, 0.16, 2.3, wood, 0, 3.05, 0));
      g.add(box(1.9, 1.5, 1.9, M(0xffffff), 0, 3.9, 0));
      g.add(box(1.94, 0.5, 1.94, M(0xe63946), 0, 3.45, 0));
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.85, 0.95, 4), M(0xe63946));
      roof.position.y = 5.1; roof.rotation.y = Math.PI / 4; roof.castShadow = true; g.add(roof);
      g.add(box(1.3, 0.7, 0.08, M(0x274b63), 0, 4.15, 0.97));
      for (let i = 0; i < 6; i++) g.add(box(0.8, 0.07, 0.24, wood, 0, 0.45 + i * 0.46, -1.35 + i * 0.10));
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.11, 8, 16), M(0xffffff));
      ring.position.set(1.02, 3.9, 0.4); ring.rotation.y = Math.PI / 2; g.add(ring);
      put(g, cx, cz, 0, Math.PI / 2);
      circleColliders.push({ x: cx, z: cz, r: 1.5 });
    })();

    // Palang pintu kereta di persimpangan jalan & rel dekat stasiun
    (function crossing() {
      [[-1.2, 31.5], [-4.6, 28.5]].forEach(p => {
        if (distToRail(p[0], p[1]) < 2.2) return;
        const g = new THREE.Group();
        g.add(cyl(0.06, 0.07, 2.6, M(0xf5efe2), 0, 1.3, 0, 8));
        g.add(box(0.55, 0.55, 0.18, M(0x2a2a33), 0, 2.35, 0));
        [-0.15, 0.15].forEach(off => {
          const lampMat = new THREE.MeshLambertMaterial({ color: 0xff5544, emissive: 0x661111 });
          windowMats.push(lampMat);
          const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 7), lampMat);
          lamp.position.set(off, 2.35, 0.12); g.add(lamp);
        });
        const cross1 = box(0.85, 0.14, 0.04, M(0xffffff), 0, 2.85, 0); cross1.rotation.z = 0.6; g.add(cross1);
        const cross2 = box(0.85, 0.14, 0.04, M(0xffffff), 0, 2.85, 0); cross2.rotation.z = -0.6; g.add(cross2);
        put(g, p[0], p[1], 0, 0.6);
        circleColliders.push({ x: p[0], z: p[1], r: 0.4 });
      });
    })();

    // Gua kecil di kaki bukit barat dengan kristal bercahaya
    (function cave() {
      const cx = -62, cz = 44;
      const g = new THREE.Group();
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(4.6), stoneMat);
      rock.scale.set(1.15, 0.85, 1); rock.position.y = 1.6; rock.castShadow = true; g.add(rock);
      const mouth = new THREE.Mesh(new THREE.CircleGeometry(1.55, 14), M(0x14101e));
      mouth.position.set(3.4, 1.55, 0.6); mouth.rotation.y = Math.PI / 2 - 0.35; g.add(mouth);
      [[2.9, 0.5, 1.9], [3.1, 0.35, -0.7], [2.6, 0.3, 1.2]].forEach(p => {
        const cry = new THREE.Mesh(new THREE.ConeGeometry(0.20, 0.85, 6),
          new THREE.MeshLambertMaterial({ color: 0x9fe8ff, emissive: 0x226688 }));
        cry.position.set(p[0], p[1], p[2]); cry.rotation.z = -0.25; g.add(cry);
      });
      put(g, cx, cz, 0, 0.3);
      circleColliders.push({ x: cx, z: cz, r: 4.4 });
    })();

    // Air terjun kecil dari tebing batu ke kolam mungil
    (function waterfall() {
      const cx = -54, cz = -34;
      const gy = getTerrainHeight(cx, cz);
      const cliff = new THREE.Mesh(new THREE.DodecahedronGeometry(3.6), stoneMat);
      cliff.scale.set(1.2, 1.15, 1);
      put(cliff, cx - 2.4, cz, 1.7, 0.5);
      circleColliders.push({ x: cx - 2.4, z: cz, r: 3.6 });
      const fallMat = new THREE.MeshBasicMaterial({ color: 0xbfefff, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
      const fall = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 4.6), fallMat);
      fall.position.set(cx + 0.7, gy + 2.3, cz);
      fall.rotation.y = Math.PI / 2 - 0.25;
      scene.add(fall);
      const pool = new THREE.Mesh(new THREE.CircleGeometry(2.6, 18),
        new THREE.MeshLambertMaterial({ color: 0x3fa7c4, transparent: true, opacity: 0.9 }));
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(cx + 2.2, gy + 0.12, cz);
      pool.receiveShadow = true; scene.add(pool);
      mapLifeAnim.push({ obj: fall, kind: "waterfall", x: cx + 1.2, z: cz, y: gy + 0.35 });
      circleColliders.push({ x: cx + 2.2, z: cz, r: 2.2 });
    })();

    // Bangku pemandangan tambahan yang bisa diduduki
    function viewBench(x, z, yaw, name) {
      const g = new THREE.Group();
      for (let i = 0; i < 3; i++) g.add(box(1.9, 0.09, 0.17, wood, 0, 0.49, -0.19 + i * 0.19));
      [-0.8, 0.8].forEach(px => {
        g.add(box(0.11, 0.49, 0.5, darkWood, px, 0.25, 0));
        const back = box(0.11, 0.85, 0.11, darkWood, px, 0.85, -0.30);
        back.rotation.x = 0.16; g.add(back);
      });
      const b1 = box(1.9, 0.20, 0.08, wood, 0, 0.88, -0.36); b1.rotation.x = 0.16; g.add(b1);
      const b2 = box(1.9, 0.20, 0.08, wood, 0, 1.18, -0.41); b2.rotation.x = 0.16; g.add(b2);
      put(g, x, z, 0, yaw);
      sitSpots.push({ x: x, z: z, y: getTerrainHeight(x, z), yaw: yaw, name: name, seatH: 0.53 });
    }
    viewBench(-24, -62, Math.PI / 2, "Bangku Bunga Matahari");
    viewBench(-31, -4, -Math.PI / 2, "Bangku Kolam Bebek");
    viewBench(-40, 33, 2.4, "Bangku Kandang Domba");
    viewBench(shorelineX(-38) - 2.8, -38, Math.PI / 2, "Bangku Pantai Utara");
  })();

  // Coastal wooden fence curving along the dirt path near the cottage
  (function buildFence() {
    const fPostGeo = new THREE.BoxGeometry(0.14, 0.95, 0.14);
    const fRailGeo = new THREE.BoxGeometry(0.08, 0.09, 2.15);
    const pts = [];
    for (let z = -14; z <= 12; z += 2.2) {
      if (z > -2.5 && z < 4.5) continue; // opening to cottage & beach
      const x = pathCenterX(z) - 2.35;
      if (distToRail(x, z) < 2.7) continue; // jangan sampai pagar menimpa rel
      pts.push([x, z]);
      fenceBoxes.push({ xMin: x - 0.32, xMax: x + 0.32, zMin: z - 0.22, zMax: z + 2.22 });
    }
    const posts = new THREE.InstancedMesh(fPostGeo, darkWoodMat, pts.length);
    const rails = new THREE.InstancedMesh(fRailGeo, sharedWoodMat, pts.length * 2);
    const dummy = new THREE.Object3D();
    let rIdx = 0;
    pts.forEach(([fx, fz], i) => {
      const fy = getTerrainHeight(fx, fz);
      dummy.position.set(fx, fy + 0.45, fz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      posts.setMatrixAt(i, dummy.matrix);

      [0.32, 0.68].forEach((ry) => {
        dummy.position.set(fx, fy + ry, fz + 1.0);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        rails.setMatrixAt(rIdx++, dummy.matrix);
      });
    });
    rails.count = rIdx;
    posts.castShadow = true;
    beachWorld.add(posts);
    beachWorld.add(rails);
  })();

  // Cozy Beach Umbrella & Wooden Crate near cottage
  (function buildBeachProps() {
    const umb = new THREE.Group();
    const ux = shorelineX(6.8) - 2.5, uz = 6.8;
    umb.position.set(ux, getTerrainHeight(ux, uz), uz);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 2.3, 6), sharedWoodMat);
    pole.position.y = 1.15;
    pole.rotation.z = 0.08;
    umb.add(pole);
    const canopy = new THREE.Mesh(
      new THREE.ConeGeometry(1.45, 0.6, 8),
      new THREE.MeshLambertMaterial({ color: 0xe86452 })
    );
    canopy.position.set(-0.08, 2.25, 0);
    canopy.rotation.z = 0.08;
    canopy.castShadow = true;
    umb.add(canopy);
    const stripe = new THREE.Mesh(
      new THREE.ConeGeometry(1.47, 0.61, 4),
      new THREE.MeshLambertMaterial({ color: 0xfff8eb })
    );
    stripe.position.set(-0.08, 2.255, 0);
    stripe.rotation.set(0, Math.PI / 4, 0.08);
    umb.add(stripe);
    beachWorld.add(umb);

    // Barrel & crate by cottage porch
    const bx = cottage.x + 4.4, bz = cottage.z + 2.6;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 0.72, 10), sharedWoodMat);
    barrel.position.set(bx, getTerrainHeight(bx, bz) + 0.36, bz);
    barrel.castShadow = true;
    beachWorld.add(barrel);
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.56, 0.68), darkWoodMat);
    crate.position.set(bx - 0.15, getTerrainHeight(bx - 0.15, bz + 0.85) + 0.28, bz + 0.85);
    crate.rotation.y = 0.35;
    crate.castShadow = true;
    beachWorld.add(crate);
    circleColliders.push({ x: bx, z: bz, r: 0.58 }); // barrel
    circleColliders.push({ x: bx - 0.15, z: bz + 0.85, r: 0.62 }); // crate
    circleColliders.push({ x: ux, z: uz, r: 0.32 }); // umbrella pole
  })();

  // Instanced colorful anime wildflowers
  (function buildFlowers() {
    const fCount = 140;
    const fGeo = new THREE.OctahedronGeometry(0.11, 0);
    const fMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const flowers = new THREE.InstancedMesh(fGeo, fMat, fCount);
    const fCols = [new THREE.Color(0xfff07c), new THREE.Color(0xffb5c8), new THREE.Color(0xffffff), new THREE.Color(0xa6e1ff)];
    const dummy = new THREE.Object3D();
    let placed = 0;
    for (let i = 0; i < 400 && placed < fCount; i++) {
      const z = (Math.random() - 0.5) * 60;
      const x = shorelineX(z) - 4.2 - Math.random() * 18;
      if (Math.abs(x - pathCenterX(z)) < 1.9) continue;
      if (distToRail(x, z) < 2.9) continue;
      if (Math.abs(x - cottage.x) < 4.8 && Math.abs(z - cottage.z) < 4.0) continue;
      dummy.position.set(x, getTerrainHeight(x, z) + 0.22, z);
      dummy.scale.setScalar(0.75 + Math.random() * 0.7);
      dummy.rotation.set(0, Math.random() * 3, 0);
      dummy.updateMatrix();
      flowers.setMatrixAt(placed, dummy.matrix);
      flowers.setColorAt(placed, fCols[placed % fCols.length]);
      placed++;
    }
    flowers.count = placed;
    beachWorld.add(flowers);
  })();

  // Awan stylized pipih: sprite lembut melayang pelan di langit,
  // memberi kedalaman seperti lukisan latar dongeng.
  const cloudSprites = [];
  (function buildClouds() {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 128;
    const ctx = c.getContext("2d");
    function puff(x, y, r, a) {
      const g = ctx.createRadialGradient(x, y, 2, x, y, r);
      g.addColorStop(0, "rgba(255,255,255," + a + ")");
      g.addColorStop(0.65, "rgba(255,252,246," + (a * 0.75) + ")");
      g.addColorStop(1, "rgba(255,252,246,0)");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    puff(80, 82, 52, 0.95); puff(128, 64, 62, 1); puff(178, 84, 50, 0.95);
    puff(104, 92, 46, 0.9); puff(154, 94, 44, 0.9);
    // alas awan rata khas gaya lukisan
    ctx.fillStyle = "rgba(255,252,246,0.85)";
    ctx.beginPath(); ctx.ellipse(128, 98, 88, 20, 0, 0, Math.PI * 2); ctx.fill();
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    for (let i = 0; i < 16; i++) {
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0.82, depthWrite: false, fog: false });
      const sp = new THREE.Sprite(mat);
      const sc = 34 + Math.random() * 42;
      sp.scale.set(sc, sc * 0.42, 1);
      sp.position.set((Math.random() - 0.5) * 340, 42 + Math.random() * 30, (Math.random() - 0.5) * 340);
      sp.userData.speed = 0.55 + Math.random() * 0.8;
      scene.add(sp);
      cloudSprites.push(sp);
    }
  })();

  // ------------------------------------------------------------------
  // Gunung latar belakang: geometri prosedural bergerigi (ridge noise)
  // jauh di luar area main. Di area main hanya ada bukit landai dari
  // terrain; gunung ini murni pemandangan horizon, tanpa collider.
  // ------------------------------------------------------------------
  const peakList = [];
  (function buildBackgroundMountains() {
    // Deterministik supaya bentuknya sama setiap dimuat
    function hash(n) { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); }
    function ridgeNoise(a, seed) {
      return Math.sin(a * 3 + seed) * 0.45 + Math.sin(a * 7 + seed * 1.7) * 0.30 +
             Math.sin(a * 13 + seed * 2.3) * 0.17 + Math.sin(a * 23 + seed * 3.1) * 0.08;
    }
    const cLow = new THREE.Color(0x4e9a44), cMid = new THREE.Color(0x6f9a63);
    const cRockP = new THREE.Color(0x8d8378), cSnow = new THREE.Color(0xf4f8fb);
    const cTmpP = new THREE.Color();
    function mountainGeo(r, h, seed) {
      const radial = 72, rings = 14;
      const positions = [], colors = [], indices = [];
      for (let j = 0; j <= rings; j++) {
        const t = j / rings;               // 0 kaki .. 1 puncak
        const y = t * h;
        // Profil kerucut melengkung: kaki lebar landai, puncak runcing
        const baseR = r * Math.pow(1 - t, 0.78);
        for (let i = 0; i <= radial; i++) {
          const a = (i / radial) * Math.PI * 2;
          // Gerigi punggungan: radius & tinggi dimodulasi noise sudut,
          // makin kuat di tengah lereng, hilang di kaki dan puncak
          const ridge = ridgeNoise(a, seed);
          const amp = Math.sin(Math.min(1, t * 1.15) * Math.PI);
          const rr = baseR * (1 + ridge * 0.30 * amp);
          const yy = y + ridge * h * 0.055 * amp;
          positions.push(Math.cos(a) * rr, yy, Math.sin(a) * rr);
          const shade = 0.5 + 0.5 * ridge;
          if (t < 0.42) cTmpP.copy(cLow).lerp(cMid, t / 0.42);
          else if (t < 0.74) cTmpP.copy(cMid).lerp(cRockP, (t - 0.42) / 0.32);
          else cTmpP.copy(cRockP).lerp(cSnow, Math.min(1, (t - 0.74) / 0.20 + shade * 0.12));
          cTmpP.offsetHSL(0, 0, (shade - 0.5) * 0.055);
          colors.push(cTmpP.r, cTmpP.g, cTmpP.b);
        }
      }
      for (let j = 0; j < rings; j++) {
        for (let i = 0; i < radial; i++) {
          const a = j * (radial + 1) + i, b = a + radial + 1;
          indices.push(a, b, a + 1, b, b + 1, a + 1);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      return geo;
    }
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true });
    // [x, z, radius, tinggi] — semua jauh di luar area main & rel
    const ranges = [
      [-185, -120, 85, 52], [-205, -30, 95, 62], [-195, 70, 88, 55], [-170, 150, 80, 46],
      [-120, -185, 80, 48], [-30, -205, 90, 54], [60, -190, 78, 42],
      [-110, 195, 82, 47], [-15, 215, 92, 52], [80, 195, 76, 40],
      [185, -110, 70, 36], [205, 30, 78, 40], [180, 140, 68, 34],
      [-150, -70, 55, 34], [-155, 105, 52, 31]
    ];
    ranges.forEach(function (m, idx) {
      const mesh = new THREE.Mesh(mountainGeo(m[2], m[3], idx * 1.618 + 0.7), mat);
      mesh.position.set(m[0], -3.5, m[1]);
      mesh.rotation.y = hash(idx + 1) * Math.PI * 2;
      beachWorld.add(mesh);
    });
  })();

  // ------------------------------------------------------------------
  // Map Expansion: Windmill, Shrine Archway, Lantern Path, Island & Chest!
  const shrinePos = { x: -8.2, z: -18.5 };
  // ------------------------------------------------------------------
  const windmillPos = { x: -21.5, z: -20.5 };
  let windmillBlades = null;
  (function buildWindmill() {
    const wm = new THREE.Group();
    const wy = getTerrainHeight(windmillPos.x, windmillPos.z);
    wm.position.set(windmillPos.x, wy - 0.2, windmillPos.z);
    wm.rotation.y = 0.45;
    const stoneM = new THREE.MeshLambertMaterial({ map: sharedStoneTex, color: 0xf2ebde });
    const roofM = new THREE.MeshLambertMaterial({ map: sharedTerracottaTex });
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 2.75, 8.2, 8), stoneM);
    tower.position.y = 4.1;
    tower.castShadow = true; tower.receiveShadow = true;
    wm.add(tower);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.55, 2.8, 8), roofM);
    roof.position.y = 9.5;
    roof.castShadow = true;
    wm.add(roof);
    const wWin = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.35, 0.2), new THREE.MeshBasicMaterial({ color: timePresets[0].windowGlow }));
    wWin.position.set(0, 6.2, 2.05);
    windowMats.push(wWin.material);
    wm.add(wWin);

    windmillBlades = new THREE.Group();
    windmillBlades.position.set(0, 7.6, 2.15);
    const sailMat = new THREE.MeshLambertMaterial({ map: sharedSailTex, side: THREE.DoubleSide });
    for (let i = 0; i < 4; i++) {
      const arm = new THREE.Group();
      arm.rotation.z = (i * Math.PI) / 2;
      const spar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 4.9, 0.14), darkWoodMat);
      spar.position.y = 2.45;
      arm.add(spar);
      const sail = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 3.85), sailMat);
      sail.position.set(0.58, 2.8, 0.06);
      arm.add(sail);
      windmillBlades.add(arm);
    }
    wm.add(windmillBlades);
    beachWorld.add(wm);
    circleColliders.push({ x: windmillPos.x, z: windmillPos.z, r: 3.1 });
  })();

  // Cozy Stone Shrine Archway framing the Crystal Shrine
  (function buildShrineArch() {
    const arch = new THREE.Group();
    arch.position.set(shrinePos.x, getTerrainHeight(shrinePos.x, shrinePos.z), shrinePos.z + 2.8);
    const archStone = new THREE.MeshLambertMaterial({ map: sharedStoneTex, color: 0xe8e2d5 });
    const accent = new THREE.MeshLambertMaterial({ color: 0x628094 });
    [-2.0, 2.0].forEach((px) => {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 4.2, 7), archStone);
      p.position.set(px, 2.1, 0);
      p.castShadow = true;
      arch.add(p);
      circleColliders.push({ x: shrinePos.x + px, z: shrinePos.z + 2.8, r: 0.55 });
    });
    const top1 = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.42, 0.65), archStone);
    top1.position.set(0, 4.1, 0);
    top1.castShadow = true;
    arch.add(top1);
    const top2 = new THREE.Mesh(new THREE.BoxGeometry(6.3, 0.28, 0.85), accent);
    top2.position.set(0, 4.5, 0);
    arch.add(top2);
    beachWorld.add(arch);
  })();

  // Warm Path Lantern Posts leading from Cottage -> Pier -> Shrine
  (function buildPathLanterns() {
    const lCoords = [
      clearOfRail(pathCenterX(6.0) - 1.8, 6.0),
      clearOfRail(pathCenterX(-1.5) - 1.8, -1.5),
      clearOfRail(pathCenterX(-9.0) - 1.8, -9.0),
      clearOfRail(pathCenterX(-15.5) - 1.8, -15.5),
      [shorelineX(-5.5) - 2.2, -5.5]
    ];
    lCoords.forEach(([lx, lz]) => {
      const ly = getTerrainHeight(lx, lz);
      const lg = new THREE.Group();
      lg.position.set(lx, ly, lz);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 2.5, 6), darkWoodMat);
      post.position.y = 1.25;
      post.castShadow = true;
      lg.add(post);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 0.08), darkWoodMat);
      arm.position.set(0.22, 2.4, 0);
      lg.add(arm);
      const bulbMat = new THREE.MeshBasicMaterial({ color: timePresets[0].windowGlow });
      windowMats.push(bulbMat);
      const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.34, 0.26), bulbMat);
      bulb.position.set(0.45, 2.2, 0);
      lg.add(bulb);
      beachWorld.add(lg);
      circleColliders.push({ x: lx, z: lz, r: 0.32 });
    });
  })();

  // Wooden Crossroads Signpost near the cottage
  (function buildSignpost() {
    const sx = pathCenterX(1.5) - 2.2, sz = 1.5;
    const sg = new THREE.Group();
    sg.position.set(sx, getTerrainHeight(sx, sz), sz);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 1.85, 6), darkWoodMat);
    pole.position.y = 0.92;
    pole.castShadow = true;
    sg.add(pole);
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.24, 0.08), sharedWoodMat);
    b1.position.set(0.32, 1.55, 0); b1.rotation.y = 0.25;
    sg.add(b1);
    const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.22, 0.08), sharedWoodMat);
    b2.position.set(-0.26, 1.26, 0.05); b2.rotation.y = -0.35;
    sg.add(b2);
    beachWorld.add(sg);
    circleColliders.push({ x: sx, z: sz, r: 0.3 });
  })();

  // Small Tropical Sandbar Island out in the ocean (visual horizon interest!)
  const islandPos = { x: 24.5, z: -26.0 };
  (function buildOceanIsland() {
    const isl = new THREE.Group();
    isl.position.set(islandPos.x, -0.35, islandPos.z);
    const mound = new THREE.Mesh(
      new THREE.CylinderGeometry(4.2, 7.6, 1.65, 10),
      new THREE.MeshLambertMaterial({ color: 0xe6c788 })
    );
    mound.position.y = 0.45;
    isl.add(mound);
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(3.2, 4.1, 0.45, 9),
      new THREE.MeshLambertMaterial({ color: 0x56ad3e })
    );
    cap.position.y = 1.35;
    isl.add(cap);
    // Two cute island trees
    [[-1.2, -0.5, 1.15], [1.4, 0.9, 0.85]].forEach(([tx, tz, sc]) => {
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 2.4, 6), new THREE.MeshLambertMaterial({ color: 0x7a5134 }));
      tr.position.set(tx, 1.5 + 1.1 * sc, tz);
      isl.add(tr);
      const lf = new THREE.Mesh(new THREE.DodecahedronGeometry(1.4 * sc, 1), new THREE.MeshLambertMaterial({ color: 0x6ac449 }));
      lf.position.set(tx, 1.5 + 2.6 * sc, tz);
      isl.add(lf);
    });
    beachWorld.add(isl);
  })();

  // Interactive Golden Treasure Chest near the Shrine!
  const chestPos = { x: -5.6, z: -15.8 };
  const chestGroup = new THREE.Group();
  let chestOpened = false;
  const _save = (function () {
    try { return JSON.parse(localStorage.getItem("sunny-shore-save") || "{}"); }
    catch (e) { return {}; }
  })();
  function saveProgress() {
    try {
      localStorage.setItem("sunny-shore-save", JSON.stringify({
        cottage: !!state.visitedCottage, shrine: !!state.visitedShrine,
        chest: !!chestOpened, northChest: !!northChestOpened
      }));
    } catch (e) {}
  }
  (function buildChest() {
    chestGroup.position.set(chestPos.x, getTerrainHeight(chestPos.x, chestPos.z), chestPos.z);
    chestGroup.rotation.y = 0.55;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.55, 0.62), new THREE.MeshLambertMaterial({ color: 0x8f4e2a }));
    body.position.y = 0.275;
    body.castShadow = true;
    chestGroup.add(body);
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.14, 0.65), new THREE.MeshLambertMaterial({ color: 0xf4c430 }));
    band.position.y = 0.36;
    chestGroup.add(band);
    const lock = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.12), new THREE.MeshLambertMaterial({ color: 0xffe066 }));
    lock.position.set(0, 0.38, 0.32);
    chestGroup.add(lock);
    beachWorld.add(chestGroup);
    circleColliders.push({ x: chestPos.x, z: chestPos.z, r: 0.85 });
  })();

  // ------------------------------------------------------------------
  // Map Polish Pass 2: Stepping Stones, Campfire, Sakura Hill & Shells!
  // ------------------------------------------------------------------
  // 1. Stone stepping-stone trail curving up to Crystal Shrine & Windmill
  (function buildSteppingStones() {
    const stoneGeo = new THREE.CylinderGeometry(0.62, 0.72, 0.14, 7);
    const stoneMatS = new THREE.MeshLambertMaterial({ map: sharedStoneTex, color: 0xe6dfd1 });
    const stones = [];
    // Road -> Shrine
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      const x = -5.2 + (shrinePos.x + 5.2) * t + Math.sin(t * Math.PI) * 0.8;
      const z = -11.5 + (shrinePos.z + 3.8 + 11.5) * t;
      stones.push([x, z, 0.9 + (i % 2) * 0.18]);
    }
    // Shrine -> Windmill
    for (let i = 1; i <= 7; i++) {
      const t = i / 7;
      const x = shrinePos.x + (windmillPos.x + 3.5 - shrinePos.x) * t;
      const z = shrinePos.z + (windmillPos.z + 1.5 - shrinePos.z) * t + Math.sin(t * 4) * 0.5;
      stones.push([x, z, 0.85 + (i % 3) * 0.12]);
    }
    const inst = new THREE.InstancedMesh(stoneGeo, stoneMatS, stones.length);
    const dummy = new THREE.Object3D();
    stones.forEach(([sx, sz, sc], i) => {
      dummy.position.set(sx, getTerrainHeight(sx, sz) + 0.02, sz);
      dummy.rotation.set(0, i * 0.9, 0);
      dummy.scale.set(sc, 1, sc * 0.85);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    });
    inst.receiveShadow = true;
    beachWorld.add(inst);
  })();

  // 2. Cozy Beachside Campfire with Firewood, Benches & Animated Flame!
  const campPos = { x: shorelineX(10.5) - 3.2, z: 10.5 };
  let campFlameA = null, campFlameB = null, campLight = null;
  (function buildCampfire() {
    const cg = new THREE.Group();
    const cy = getTerrainHeight(campPos.x, campPos.z);
    cg.position.set(campPos.x, cy, campPos.z);
    const cStone = new THREE.MeshLambertMaterial({ map: sharedStoneTex, color: 0x999288 });
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const rk = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18, 0), cStone);
      rk.position.set(Math.cos(ang) * 0.58, 0.1, Math.sin(ang) * 0.58);
      cg.add(rk);
    }
    // Crossed logs
    for (let i = 0; i < 3; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.95, 6), darkWoodMat);
      log.position.y = 0.16;
      log.rotation.set(Math.PI / 2, (i * Math.PI) / 3, 0);
      cg.add(log);
    }
    // Dancing stylized flame cones
    campFlameA = new THREE.Mesh(
      new THREE.ConeGeometry(0.28, 0.78, 6),
      new THREE.MeshBasicMaterial({ color: 0xff8c2b, transparent: true, opacity: 0.92 })
    );
    campFlameA.position.y = 0.48;
    cg.add(campFlameA);
    campFlameB = new THREE.Mesh(
      new THREE.ConeGeometry(0.16, 0.52, 5),
      new THREE.MeshBasicMaterial({ color: 0xffe46b, transparent: true, opacity: 0.95 })
    );
    campFlameB.position.y = 0.38;
    cg.add(campFlameB);
    // Warm cozy campfire glow light
    campLight = new THREE.PointLight(0xffa447, 1.35, 11);
    campLight.position.y = 0.9;
    cg.add(campLight);

    // Two solid wooden log benches around the fire
    [[-1.65, 0.1, 0.15], [1.65, -0.1, -0.15]].forEach(([bx, bz, ry]) => {
      const bench = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 1.55, 7), sharedWoodMat);
      bench.position.set(bx, 0.22, bz);
      bench.rotation.set(Math.PI / 2, ry, 0);
      bench.castShadow = true; bench.receiveShadow = true;
      cg.add(bench);
      circleColliders.push({ x: campPos.x + bx, z: campPos.z + bz, r: 0.72 });
    });

    beachWorld.add(cg);
    circleColliders.push({ x: campPos.x, z: campPos.z, r: 0.85 });
  })();

  // 3. Pastel Pink Sakura Tree Cluster behind the Windmill (Anime color pop!)
  const sakuraPos = [
    [-25.5, -13.0, 1.15], [-28.0, -22.5, 1.35], [-17.5, -26.5, 1.1],
    [-22.0, -29.5, 1.25], [-14.0, -32.0, 1.05]
  ];
  (function buildSakuraHill() {
    const sTrunkGeo = new THREE.CylinderGeometry(0.22, 0.36, 3.0, 6);
    const sLeafGeo = new THREE.DodecahedronGeometry(1.75, 1);
    const sLeafMat = new THREE.MeshLambertMaterial({ map: sharedFoliageTex, color: 0xffb7cf });
    const sTrunks = new THREE.InstancedMesh(sTrunkGeo, new THREE.MeshLambertMaterial({ map: sharedBarkTex, color: 0xc29e96 }), sakuraPos.length);
    const sLeaves = new THREE.InstancedMesh(sLeafGeo, sLeafMat, sakuraPos.length * 3);
    const dummy = new THREE.Object3D();
    const sPalette = [new THREE.Color(0xffa8c8), new THREE.Color(0xffc9dc), new THREE.Color(0xffe1ec)];
    let li = 0;
    sakuraPos.forEach(([sx, sz, sc], i) => {
      const sy = getTerrainHeight(sx, sz);
      dummy.position.set(sx, sy + 1.4 * sc, sz);
      dummy.rotation.set(0, i * 1.4, 0);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      sTrunks.setMatrixAt(i, dummy.matrix);
      circleColliders.push({ x: sx, z: sz, r: 0.6 * sc });
      [[0, 3.2, 0, 1.05], [0.95, 2.65, 0.55, 0.75], [-0.85, 2.75, -0.4, 0.78]].forEach(([ox, oy, oz, ls], k) => {
        dummy.position.set(sx + ox * sc, sy + oy * sc, sz + oz * sc);
        dummy.scale.set(sc * ls, sc * ls * 0.85, sc * ls);
        dummy.updateMatrix();
        sLeaves.setMatrixAt(li, dummy.matrix);
        sLeaves.setColorAt(li, sPalette[k]);
        li++;
      });
    });
    sTrunks.castShadow = true;
    sLeaves.castShadow = true;
    beachWorld.add(sTrunks);
    beachWorld.add(sLeaves);
  })();

  // 4. Scattered Shoreline Seashells & Smooth Pebbles (1 draw call!)
  (function buildShells() {
    const cnt = 95;
    const geo = new THREE.DodecahedronGeometry(0.11, 0);
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const inst = new THREE.InstancedMesh(geo, mat, cnt);
    const pal = [new THREE.Color(0xffe6d4), new THREE.Color(0xf7c5c5), new THREE.Color(0xbec2c4), new THREE.Color(0xf5e9c6)];
    const dummy = new THREE.Object3D();
    for (let i = 0; i < cnt; i++) {
      const z = (Math.random() - 0.5) * 62;
      const x = shorelineX(z) - 0.4 - Math.random() * 2.8;
      dummy.position.set(x, getTerrainHeight(x, z) + 0.04, z);
      dummy.scale.set(1.1 + Math.random() * 0.9, 0.45, 0.9 + Math.random() * 0.8);
      dummy.rotation.set(0, Math.random() * Math.PI, 0);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      inst.setColorAt(i, pal[i % pal.length]);
    }
    beachWorld.add(inst);
  })();

  // ------------------------------------------------------------------
  // Map Polish Pass 3: Market Stall, Wishing Well, Vermilion Arch, Seagulls & Sakura Petals!
  // ------------------------------------------------------------------
  // 1. Cozy Coastal Market Stall / Fruit Bakery Booth
  const marketPos = { x: -15.8, z: 7.2 };
  (function buildMarketStall() {
    const mg = new THREE.Group();
    mg.position.set(marketPos.x, getTerrainHeight(marketPos.x, marketPos.z), marketPos.z);
    mg.rotation.y = 0.65;
    // Counter base
    const counter = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.05, 1.35), sharedWoodMat);
    counter.position.y = 0.525;
    counter.castShadow = true; counter.receiveShadow = true;
    mg.add(counter);
    // 4 Corner posts
    const pGeo = new THREE.CylinderGeometry(0.08, 0.09, 2.75, 6);
    [[-1.55, -0.58], [1.55, -0.58], [-1.55, 0.58], [1.55, 0.58]].forEach(([px, pz]) => {
      const p = new THREE.Mesh(pGeo, darkWoodMat);
      p.position.set(px, 1.375, pz);
      p.castShadow = true;
      mg.add(p);
    });
    // Striped coral-cream awning
    const awningMat = new THREE.MeshLambertMaterial({ color: 0xe35f52 });
    const stripeMat = new THREE.MeshLambertMaterial({ color: 0xfff5e4 });
    for (let i = -2; i <= 2; i++) {
      const sl = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.1, 2.0), i % 2 === 0 ? awningMat : stripeMat);
      sl.position.set(i * 0.72, 2.68, 0.12);
      sl.rotation.x = 0.28;
      sl.castShadow = true;
      mg.add(sl);
    }
    // Colorful fruit baskets on the counter
    const fCols = [0xffa938, 0xe84d4d, 0x8ad645];
    [-0.95, 0, 0.95].forEach((bx, idx) => {
      const bsk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.22, 8), darkWoodMat);
      bsk.position.set(bx, 1.15, 0.1);
      mg.add(bsk);
      for (let k = 0; k < 3; k++) {
        const fr = new THREE.Mesh(new THREE.SphereGeometry(0.11, 7, 6), new THREE.MeshLambertMaterial({ color: fCols[idx] }));
        fr.position.set(bx + (k - 1) * 0.12, 1.3, 0.1 + (k === 1 ? 0.08 : -0.04));
        mg.add(fr);
      }
    });
    // Warm hanging lantern
    const lMat = new THREE.MeshBasicMaterial({ color: timePresets[0].windowGlow });
    windowMats.push(lMat);
    const lBox = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.34, 0.26), lMat);
    lBox.position.set(1.55, 2.25, 0.62);
    mg.add(lBox);

    beachWorld.add(mg);
    circleColliders.push({ x: marketPos.x, z: marketPos.z, r: 2.15 });
  })();

  // 2. Interactive Stone Wishing Well (heals HP/stamina + water sparkle!)
  const wellPos = { x: -4.8, z: 6.2 };
  let wellUsedAt = -10;
  (function buildWishingWell() {
    const wg = new THREE.Group();
    wg.position.set(wellPos.x, getTerrainHeight(wellPos.x, wellPos.z), wellPos.z);
    const ring = new THREE.Mesh(
      new THREE.CylinderGeometry(0.92, 1.0, 0.95, 10),
      new THREE.MeshLambertMaterial({ map: sharedStoneTex, color: 0xddd6c8 })
    );
    ring.position.y = 0.475;
    ring.castShadow = true; ring.receiveShadow = true;
    wg.add(ring);
    const water = new THREE.Mesh(
      new THREE.CircleGeometry(0.76, 12),
      new THREE.MeshBasicMaterial({ color: 0x45d0e6 })
    );
    water.rotation.x = -Math.PI / 2;
    water.position.y = 0.88;
    wg.add(water);
    [-0.78, 0.78].forEach((px) => {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.55, 0.14), darkWoodMat);
      p.position.set(px, 1.55, 0);
      p.castShadow = true;
      wg.add(p);
    });
    const rL = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.12, 0.85), new THREE.MeshLambertMaterial({ map: sharedTerracottaTex }));
    rL.position.set(0, 2.38, -0.34); rL.rotation.x = -0.58; rL.castShadow = true; wg.add(rL);
    const rR = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.12, 0.85), new THREE.MeshLambertMaterial({ map: sharedTerracottaTex }));
    rR.position.set(0, 2.38, 0.34); rR.rotation.x = 0.58; rR.castShadow = true; wg.add(rR);
    beachWorld.add(wg);
    circleColliders.push({ x: wellPos.x, z: wellPos.z, r: 1.25 });
  })();

  // 3. Vermilion Torii-style Entrance Gate leading toward Sakura Hill
  (function buildSakuraGate() {
    const gx = -16.8, gz = -13.2;
    const gg = new THREE.Group();
    gg.position.set(gx, getTerrainHeight(gx, gz), gz);
    gg.rotation.y = 0.85;
    const vermMat = new THREE.MeshLambertMaterial({ color: 0xd14338 });
    [-1.65, 1.65].forEach((px) => {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 3.8, 7), vermMat);
      p.position.set(px, 1.9, 0); p.castShadow = true; gg.add(p);
    });
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.24, 0.28), vermMat);
    b1.position.set(0, 3.45, 0); b1.castShadow = true; gg.add(b1);
    const b2 = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.26, 0.42), new THREE.MeshLambertMaterial({ color: 0x3b3532 }));
    b2.position.set(0, 3.78, 0); b2.castShadow = true; gg.add(b2);
    const mid = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.16, 0.18), vermMat);
    mid.position.set(0, 2.85, 0); gg.add(mid);
    beachWorld.add(gg);
  })();

  // 4. Gliding White Seagulls circling over the turquoise ocean
  const seagulls = [];
  (function buildSeagulls() {
    const gMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    const wGeo = new THREE.BoxGeometry(0.65, 0.04, 0.22);
    for (let i = 0; i < 6; i++) {
      const bird = new THREE.Group();
      const wL = new THREE.Mesh(wGeo, gMat); wL.position.x = -0.3;
      const wR = new THREE.Mesh(wGeo, gMat); wR.position.x = 0.3;
      bird.add(wL); bird.add(wR);
      bird.userData = {
        cx: 12 + (i % 3) * 8,
        cz: -10 + (i - 2.5) * 9,
        r: 7 + (i % 2) * 4,
        h: 9.5 + (i % 3) * 2.2,
        spd: 0.28 + (i % 3) * 0.08,
        phase: i * 1.1,
        wL: wL, wR: wR
      };
      beachWorld.add(bird);
      seagulls.push(bird);
    }
  })();

  // 5. Gently Drifting Pink Sakura Petals over Sakura Hill & Windmill
  const petalCount = 70;
  const petalGeo = new THREE.BufferGeometry();
  const petalPos = new Float32Array(petalCount * 3);
  for (let i = 0; i < petalCount; i++) {
    petalPos[i * 3] = -28 + Math.random() * 18;
    petalPos[i * 3 + 1] = 1.0 + Math.random() * 9.0;
    petalPos[i * 3 + 2] = -32 + Math.random() * 20;
  }
  petalGeo.setAttribute("position", new THREE.BufferAttribute(petalPos, 3));
  const petalMat = new THREE.PointsMaterial({ color: 0xffc7dc, size: 0.24, transparent: true, opacity: 0.9, depthWrite: false });
  const sakuraPetals = new THREE.Points(petalGeo, petalMat);
  beachWorld.add(sakuraPetals);

  // ------------------------------------------------------------------
  // Map Expansion: User's neighborhood-diorama.glb (2.21 MB, Full Fidelity!)
  // Seamlessly nestled on the sunny southwest coastal terrace!
  // ------------------------------------------------------------------
  // (dioramaPos & terrace constants declared above getTerrainHeight)
  // [multi-file] DIORAMA_BASE64 moved to ./assets/
  // ------------------------------------------------------------------
  // ------------------------------------------------------------------
  // Map 1 Expansion: Single Unified Sunny Shore World (No extra dimensions!)
  // Extra worlds (Sakura Hills, Neon Skyline, Taman Fantasi) removed.
  // ------------------------------------------------------------------
  const beachPortalPos = { x: 9999, z: 9999 };
  const townPortalPos = { x: 9999, z: 9999 };
  const townFountainPos = { x: 9999, z: 9999 };
  const townToNeonPortalPos = { x: 9999, z: 9999 };
  const neonReturnPortalPos = { x: 9999, z: 9999 };
  const neonPlazaPos = { x: 9999, z: 9999 };
  const townCircleColliders = [];
  const townBoxes = [];
  const townLampMats = [];
  let beachPortalRing = null;
  let townPortalRing = null;
  let townPetals = null;
  let townToNeonRing = null;
  let neonReturnRing = null;
  let neonHoloRing = null;
  let neonMotes = null;
  let neonPlazaUsedAt = -99;
  let townWellUsedAt = -99;
  let portalTransitioning = false;
  function switchDimension() {
    // Single expanded Sunny Shore world — no dimension switching needed.
    currentDim = "beach";
    beachWorld.visible = true;
    townWorld.visible = false;
    neonWorld.visible = false;
    parkWorld.visible = false;
  }

  // Load neighborhood-diorama.glb directly onto Sunny Shore SW terrace!
  (function loadCoastalDiorama() {
    if (typeof THREE.GLTFLoader !== "function") return;
    const dLoader = new THREE.GLTFLoader();
    dLoader.load("./assets/neighborhood-diorama.glb", function (gltf) {
      const dModel = gltf.scene || gltf.scenes[0];
      dModel.position.set(dioramaPos.x, dioramaGroundY, dioramaPos.z);
      dModel.rotation.y = dioramaRot;
      dModel.scale.setScalar(1.0);
      dModel.traverse(function (obj) {
        if (obj.isMesh) {
          obj.receiveShadow = true;
          obj.castShadow = true;
          if (obj.material) {
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            mats.forEach(function (m) { m.side = THREE.DoubleSide; });
          }
        }
      });
      beachWorld.add(dModel);
    }, undefined, function () {});
  })();

  // Expanded Sunny Shore Landmarks (GTA-SA lightweight, solid colliders!)
  const lighthousePos = { x: 20.0, z: -34.0 };
  const lighthouseBridge = { xMin: 0.2, xMax: 21.5, zMin: -36.1, zMax: -31.9, y: 0.85 };
  const picnicPos = { x: -18.0, z: 54.0 };
  const northChestPos = { x: -28.0, z: -68.0 };
  let northChestOpened = false;
  let northChestGroup = null;
  let lighthouseBeacon = null;
  const extraWindmillBlades = [];

  (function buildExpandedSunnyShore() {
    // 1. Northeast Lighthouse Island & Walkable Wooden Bridge
    const islandGeo = new THREE.CylinderGeometry(7.2, 8.8, 2.2, 16);
    const islandMat = new THREE.MeshLambertMaterial({ color: 0xd9b372 });
    const island = new THREE.Mesh(islandGeo, islandMat);
    island.position.set(lighthousePos.x, -0.25, lighthousePos.z);
    beachWorld.add(island);

    const grassCap = new THREE.Mesh(
      new THREE.CylinderGeometry(6.3, 6.9, 0.45, 16),
      new THREE.MeshLambertMaterial({ color: 0x4ca638 })
    );
    grassCap.position.set(lighthousePos.x, 0.85, lighthousePos.z);
    grassCap.receiveShadow = true;
    beachWorld.add(grassCap);

    // Bridge deck + side railings
    const deckMat = new THREE.MeshLambertMaterial({ color: 0x9b6b3e });
    const postMat = new THREE.MeshLambertMaterial({ color: 0x6c4524 });
    const bridgeDeck = new THREE.Mesh(new THREE.BoxGeometry(21.4, 0.24, 3.8), deckMat);
    bridgeDeck.position.set(10.8, lighthouseBridge.y - 0.12, lighthousePos.z);
    bridgeDeck.receiveShadow = true; bridgeDeck.castShadow = true;
    beachWorld.add(bridgeDeck);
    for (let bx = 1.5; bx <= 19.5; bx += 3.0) {
      const pL = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.8, 6), postMat);
      pL.position.set(bx, 0.55, lighthousePos.z - 1.75);
      beachWorld.add(pL);
      const pR = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.8, 6), postMat);
      pR.position.set(bx, 0.55, lighthousePos.z + 1.75);
      beachWorld.add(pR);
    }

    // Striped Red-White Lighthouse
    const lhGroup = new THREE.Group();
    lhGroup.position.set(lighthousePos.x, 1.05, lighthousePos.z);
    const whiteMat = new THREE.MeshLambertMaterial({ color: 0xf6f6f2 });
    const redMat = new THREE.MeshLambertMaterial({ color: 0xd9483b });
    const bands = [
      { rB: 1.9, rT: 1.65, h: 2.2, y: 1.1, m: whiteMat },
      { rB: 1.65, rT: 1.42, h: 2.0, y: 3.2, m: redMat },
      { rB: 1.42, rT: 1.2, h: 2.0, y: 5.2, m: whiteMat },
      { rB: 1.2, rT: 1.0, h: 1.8, y: 7.1, m: redMat },
      { rB: 1.0, rT: 0.9, h: 1.4, y: 8.7, m: whiteMat }
    ];
    bands.forEach(function (b) {
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(b.rT, b.rB, b.h, 12), b.m);
      seg.position.y = b.y;
      lhGroup.add(seg);
    });
    const cap = new THREE.Mesh(new THREE.ConeGeometry(1.15, 1.6, 12), redMat);
    cap.position.y = 10.7;
    lhGroup.add(cap);
    const lanternGlass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.68, 1.1, 10),
      new THREE.MeshBasicMaterial({ color: 0xffe896 })
    );
    lanternGlass.position.y = 9.75;
    lhGroup.add(lanternGlass);
    lighthouseBeacon = new THREE.Group();
    lighthouseBeacon.position.y = 9.75;
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });
    const beam1 = new THREE.Mesh(new THREE.ConeGeometry(3.2, 16, 10, 1, true), beamMat);
    beam1.rotation.z = -Math.PI / 2;
    beam1.position.x = 8;
    lighthouseBeacon.add(beam1);
    const beam2 = beam1.clone();
    beam2.rotation.z = Math.PI / 2;
    beam2.position.x = -8;
    lighthouseBeacon.add(beam2);
    lhGroup.add(lighthouseBeacon);
    lhGroup.traverse(function (o) { if (o.isMesh && o.material && !o.material.transparent) { o.castShadow = true; o.receiveShadow = true; } }); beachWorld.add(lhGroup);
    circleColliders.push({ x: lighthousePos.x, z: lighthousePos.z, r: 2.35 });

    // 2. South Sunset Picnic Meadow & Gazebo
    const pgY = getTerrainHeight(picnicPos.x, picnicPos.z);
    const gaz = new THREE.Group();
    gaz.position.set(picnicPos.x, pgY, picnicPos.z);
    const gazFloor = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.4, 0.28, 8), deckMat);
    gazFloor.position.y = 0.14;
    gaz.add(gazFloor);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 3.0, 6), postMat);
      col.position.set(Math.cos(a) * 2.55, 1.6, Math.sin(a) * 2.55);
      gaz.add(col);
    }
    const gazRoof = new THREE.Mesh(new THREE.ConeGeometry(3.6, 1.9, 6), new THREE.MeshLambertMaterial({ color: 0xc95f3c }));
    gazRoof.position.y = 3.95;
    gaz.add(gazRoof);
    const gazLantern = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffe08a }));
    gazLantern.position.y = 2.85;
    gaz.add(gazLantern);
    gaz.traverse(function (o) { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); beachWorld.add(gaz);

    // Small lotus pond beside picnic meadow
    const pond = new THREE.Mesh(
      new THREE.CircleGeometry(4.2, 20),
      new THREE.MeshBasicMaterial({ color: 0x3ec6d9, transparent: true, opacity: 0.85 })
    );
    pond.rotation.x = -Math.PI / 2;
    pond.position.set(picnicPos.x + 8.5, getTerrainHeight(picnicPos.x + 8.5, picnicPos.z + 2.5) + 0.12, picnicPos.z + 2.5);
    beachWorld.add(pond);

    // 3. Expanded North Sakura Grove + Second Torii + Secret Chest
    const toriiX = -24, toriiZ = -52, toriiY = getTerrainHeight(toriiX, toriiZ);
    const toriiMat = new THREE.MeshLambertMaterial({ color: 0xc83226 });
    const tL = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 4.6, 8), toriiMat);
    tL.position.set(toriiX - 2.3, toriiY + 2.3, toriiZ);
    const tR = tL.clone();
    tR.position.x = toriiX + 2.3;
    const tTop = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.38, 0.55), toriiMat);
    tTop.position.set(toriiX, toriiY + 4.45, toriiZ);
    const tMid = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.24, 0.32), toriiMat);
    tMid.position.set(toriiX, toriiY + 3.5, toriiZ);
    [tL, tR, tTop, tMid].forEach(function (m) { m.castShadow = true; m.receiveShadow = true; }); beachWorld.add(tL, tR, tTop, tMid);
    circleColliders.push({ x: toriiX - 2.3, z: toriiZ, r: 0.55 });
    circleColliders.push({ x: toriiX + 2.3, z: toriiZ, r: 0.55 });

    // Instanced North Sakura Trees (only 2 draw calls!)
    const sCount = 16;
    const sTrunkGeo = new THREE.CylinderGeometry(0.22, 0.32, 3.0, 6);
    const sCrownGeo = new THREE.IcosahedronGeometry(2.1, 0);
    const sTrunkMat = new THREE.MeshLambertMaterial({ color: 0x5d3d28 });
    const sCrownMat = new THREE.MeshLambertMaterial({ color: 0xffa6c9 });
    const sTrunks = new THREE.InstancedMesh(sTrunkGeo, sTrunkMat, sCount);
    const sCrowns = new THREE.InstancedMesh(sCrownGeo, sCrownMat, sCount);
    const dm = new THREE.Object3D();
    for (let i = 0; i < sCount; i++) {
      const ang = (i / sCount) * Math.PI * 2;
      const rad = 8 + (i % 3) * 6.5;
      const tx = -28 + Math.cos(ang) * rad;
      const tz = -68 + Math.sin(ang) * rad * 0.8;
      if (distToRail(tx, tz) < 3.4) continue;
      const ty = getTerrainHeight(tx, tz);
      const sc = 0.85 + (i % 4) * 0.14;
      dm.position.set(tx, ty + 1.5 * sc, tz);
      dm.scale.set(sc, sc, sc);
      dm.rotation.set(0, i * 0.9, 0);
      dm.updateMatrix();
      sTrunks.setMatrixAt(i, dm.matrix);
      dm.position.set(tx, ty + 3.55 * sc, tz);
      dm.scale.set(sc * 1.15, sc * 0.92, sc * 1.1);
      dm.updateMatrix();
      sCrowns.setMatrixAt(i, dm.matrix);
      circleColliders.push({ x: tx, z: tz, r: 0.65 * sc });
    }
    sTrunks.castShadow = true; sCrowns.castShadow = true; beachWorld.add(sTrunks, sCrowns);

    // Secret North Chest
    northChestGroup = new THREE.Group();
    const cy = getTerrainHeight(northChestPos.x, northChestPos.z);
    northChestGroup.position.set(northChestPos.x, cy + 0.35, northChestPos.z);
    const cBody = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.7, 0.75), new THREE.MeshLambertMaterial({ color: 0x8f592e }));
    const cTrim = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.14, 0.81), new THREE.MeshLambertMaterial({ color: 0xf4c44e }));
    cTrim.position.y = 0.12;
    northChestGroup.add(cBody, cTrim);
    northChestGroup.traverse(function (o) { if (o.isMesh) o.castShadow = true; }); beachWorld.add(northChestGroup);

    // 4. West Ridge Twin Windmills
    const wmCoords = [{ x: -58, z: -12 }, { x: -54, z: 36 }];
    wmCoords.forEach(function (wc) {
      const wy = getTerrainHeight(wc.x, wc.z);
      const wm = new THREE.Group();
      wm.position.set(wc.x, wy, wc.z);
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.9, 8.2, 8), whiteMat);
      tower.position.y = 4.1;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.5, 1.9, 8), new THREE.MeshLambertMaterial({ color: 0xb84c35 }));
      roof.position.y = 9.0;
      const hub = new THREE.Group();
      hub.position.set(1.15, 7.6, 0);
      const sailMat = new THREE.MeshLambertMaterial({ color: 0xfff3d6, side: THREE.DoubleSide });
      for (let b = 0; b < 4; b++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.14, 4.6, 0.82), sailMat);
        blade.position.y = 2.4;
        const arm = new THREE.Group();
        arm.rotation.x = b * Math.PI * 0.5;
        arm.add(blade);
        hub.add(arm);
      }
      extraWindmillBlades.push(hub);
      wm.add(tower, roof, hub);
      wm.traverse(function (o) { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); beachWorld.add(wm);
      circleColliders.push({ x: wc.x, z: wc.z, r: 2.2 });
    });
  })();

  // ------------------------------------------------------------------
  // Garden Wooden Chair & Table Set (garden_set_opt.glb — 199 KB, 532 tris!)
  // Placed cleanly beside cottage patio (Beach) & plaza lawn (Sakura Hills)
  // ------------------------------------------------------------------
  // [multi-file] GARDEN_SET_BASE64 moved to ./assets/
  const gardenPlacements = [
    { dim: "beach", x: -7.4, z: -2.4, rot: 1.48 },    // Cozy cottage ocean-view patio
    { dim: "beach", x: -14.2, z: 54.0, rot: 0.45 },   // South Picnic Meadow East
    { dim: "beach", x: -21.8, z: 54.0, rot: 2.35 }    // South Picnic Meadow West
  ];
  if (typeof THREE.GLTFLoader === "function") {
    try {
      const gsLoader = new THREE.GLTFLoader();
      gsLoader.load("./assets/garden_set.glb", function (gltf) {
        const tmpl = gltf.scene;
        // Raw bounds in cm: table X[-75..75] Y[-45..45] Z[-37.5..37.5]; scale 0.012 => ~1.8m picnic table
        tmpl.traverse(function (o) {
          if (o.isMesh) {
            o.castShadow = true;
            o.receiveShadow = true;
            if (o.material) {
              const mats = Array.isArray(o.material) ? o.material : [o.material];
              mats.forEach(function (m) {
                if (m.map) m.map.encoding = THREE.sRGBEncoding;
                if ("roughness" in m) m.roughness = 0.82;
              });
            }
          }
        });
        // Rotate FBX Z-up nicely if needed and normalize height flush on ground
        tmpl.scale.setScalar(0.0125);
        gardenPlacements.forEach(function (gp) {
          const g = tmpl.clone();
          const gy = (gp.dim === "beach") ? getTerrainHeight(gp.x, gp.z) : 0.08;
          g.position.set(gp.x, gy + 0.02, gp.z);
          g.rotation.y = gp.rot;
          if (gp.dim === "beach") {
            beachWorld.add(g);
            circleColliders.push({ x: gp.x, z: gp.z, r: 0.72 });
          } else {
            townWorld.add(g);
            townCircleColliders.push({ x: gp.x, z: gp.z, r: 0.72 });
          }
          // Register BOTH chairs facing the table cleanly!
          const sinR = Math.sin(gp.rot), cosR = Math.cos(gp.rot);
          for (const side of [-0.78, 0.78]) {
            const sx = gp.x + sinR * side;
            const sz = gp.z + cosR * side;
            const faceYaw = side < 0 ? gp.rot : gp.rot + Math.PI;
            sitSpots.push({ dim: gp.dim, x: sx, z: sz, y: gy - 0.02, yaw: faceYaw, seatH: 0.48, label: "Kursi Kayu" });
          }
        });
      }, undefined, function (err) {
        console.warn("Garden set GLB error:", err);
      });
    } catch (e) {
      console.warn("Garden set load error:", e);
    }
  }

  // ------------------------------------------------------------------
  // Bangku kayu dengan sandaran di titik-titik pemandangan:
  // menghadap laut di dekat dermaga, di bawah sakura, dan di gazebo.
  // ------------------------------------------------------------------
  (function buildBenches() {
    const seatMat = new THREE.MeshLambertMaterial({ color: 0xb68652 });
    const frameMat = new THREE.MeshLambertMaterial({ color: 0x8a5e36 });
    function addBench(x, z, yaw, label, yOverride, seatH) {
      const y = (yOverride !== undefined) ? yOverride : getTerrainHeight(x, z);
      const g = new THREE.Group();
      g.position.set(x, y, z);
      g.rotation.y = yaw;
      // Papan dudukan (3 bilah)
      for (let i = 0; i < 3; i++) {
        const plank = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.07, 0.15), seatMat);
        plank.position.set(0, 0.45, -0.17 + i * 0.17);
        g.add(plank);
      }
      // Sandaran punggung (2 bilah miring ringan)
      for (let i = 0; i < 2; i++) {
        const back = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.16, 0.06), seatMat);
        back.position.set(0, 0.72 + i * 0.26, -0.30 - i * 0.045);
        back.rotation.x = -0.16;
        g.add(back);
      }
      // Kaki + tiang sandaran + sandaran tangan
      for (const sx of [-0.78, 0.78]) {
        const legF = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.45, 0.09), frameMat);
        legF.position.set(sx, 0.225, 0.20); g.add(legF);
        const legB = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.08, 0.09), frameMat);
        legB.position.set(sx, 0.54, -0.32); legB.rotation.x = -0.16; g.add(legB);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.58), frameMat);
        arm.position.set(sx, 0.66, -0.02); g.add(arm);
        const armPost = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.22, 0.07), frameMat);
        armPost.position.set(sx, 0.55, 0.20); g.add(armPost);
      }
      g.traverse(function (o) { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      beachWorld.add(g);
      circleColliders.push({ x: x - Math.sin(yaw) * 0.1, z: z - Math.cos(yaw) * 0.1, r: 0.55 });
      sitSpots.push({ dim: "beach", x: x, z: z, y: y, yaw: yaw, seatH: seatH || 0.49, label: label });
    }
    // Dekat dermaga spawn, menghadap laut (timur)
    addBench(shorelineX(8) - 2.8, 8, Math.PI / 2, "Bangku Tepi Laut");
    // Di bawah sakura utara, menghadap jalan setapak
    addBench(-20.5, -23.5, 0.7, "Bangku Sakura");
    // Di dalam gazebo piknik selatan (di atas lantai gazebo)
    addBench(picnicPos.x, picnicPos.z + 1.5, 0, "Bangku Gazebo",
      getTerrainHeight(picnicPos.x, picnicPos.z) + 0.28, 0.49);
    // Bangku batang kayu di api unggun: duduk menghadap api
    const cy = getTerrainHeight(campPos.x, campPos.z);
    sitSpots.push({ dim: "beach", x: campPos.x - 1.65, z: campPos.z + 0.1, y: cy, yaw: Math.PI / 2, seatH: 0.45, label: "Bangku Api Unggun" });
    sitSpots.push({ dim: "beach", x: campPos.x + 1.65, z: campPos.z - 0.1, y: cy, yaw: -Math.PI / 2, seatH: 0.45, label: "Bangku Api Unggun" });
  })();

  // Sit / Stand toggle button handler
  function toggleSit() {
    if (isSitting) {
      // Stand up cleanly in front of the chair
      isSitting = false;
      sitTransitionTimer = -0.45;
      if (activeSeat) {
        function _isBlocked(tx, tz) {
          if (currentDim === "town") {
            for (let i = 0; i < townCircleColliders.length; i++) {
              const c = townCircleColliders[i];
              if (Math.hypot(tx - c.x, tz - c.z) < c.r + 0.35) return true;
            }
            for (let i = 0; i < townBoxes.length; i++) {
              const b = townBoxes[i];
              if (tx >= b.xMin - 0.3 && tx <= b.xMax + 0.3 && tz >= b.zMin - 0.3 && tz <= b.zMax + 0.3) return true;
            }
          } else if (currentDim === "beach") {
            for (let i = 0; i < circleColliders.length; i++) {
              const c = circleColliders[i];
              if (Math.hypot(tx - c.x, tz - c.z) < c.r + 0.35) return true;
            }
          } else if (currentDim === "neon") {
            for (let i = 0; i < neonCircleColliders.length; i++) {
              const c = neonCircleColliders[i];
              if (Math.hypot(tx - c.x, tz - c.z) < c.r + 0.35) return true;
            }
            for (let i = 0; i < neonBoxes.length; i++) {
              const b = neonBoxes[i];
              if (tx >= b.xMin - 0.3 && tx <= b.xMax + 0.3 && tz >= b.zMin - 0.3 && tz <= b.zMax + 0.3) return true;
            }
          }
          return false;
        }
        const _baseY = activeSeat.yaw;
        const _dirs = [_baseY + Math.PI, _baseY, _baseY + Math.PI * 0.5, _baseY - Math.PI * 0.5];
        const _dists = [1.45, 2.0, 2.55];
        let _ex = activeSeat.x + Math.sin(_baseY + Math.PI) * 1.45;
        let _ez = activeSeat.z + Math.cos(_baseY + Math.PI) * 1.45;
        let _found = false;
        for (let di = 0; di < _dists.length && !_found; di++) {
          for (let ai = 0; ai < _dirs.length && !_found; ai++) {
            const tx = activeSeat.x + Math.sin(_dirs[ai]) * _dists[di];
            const tz = activeSeat.z + Math.cos(_dirs[ai]) * _dists[di];
            if (!_isBlocked(tx, tz)) { _ex = tx; _ez = tz; _found = true; }
          }
        }
        player.position.x = _ex;
        player.position.z = _ez;
        if (currentDim === "beach") player.position.y = Math.max(-0.08, getTerrainHeight(_ex, _ez));
        activeSeat = null;
      }
      sitBtn.textContent = "🪑 Duduk";
      sfxJump();
    } else if (nearestSeat) {
      // Sit neatly ON the seat facing outward/table
      isSitting = true;
      activeSeat = nearestSeat;
      sitTransitionTimer = 0.55;
      player.position.set(activeSeat.x, activeSeat.y, activeSeat.z);
      player.rotation.y = activeSeat.yaw;
      state.joyX = 0; state.joyY = 0;
      sitBtn.textContent = "🧍 Berdiri";
      sitBtn.classList.add("show");
      sfxChime();
      showToast("Duduk di " + activeSeat.label);
    }
  }
  window._hkSitSpots = sitSpots;
  sitBtn.addEventListener("pointerdown", function (e) {
    e.stopPropagation();
    initAudio();
    toggleSit();
  });

  // Soft anime sun glow disc high in the sky
  (function buildSunGlow() {
    const sc = document.createElement("canvas");
    sc.width = 128; sc.height = 128;
    const sctx = sc.getContext("2d");
    const g = sctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0, "rgba(255,252,225,0.95)");
    g.addColorStop(0.28, "rgba(255,240,185,0.52)");
    g.addColorStop(1, "rgba(255,240,185,0.0)");
    sctx.fillStyle = g;
    sctx.fillRect(0, 0, 128, 128);
    const sTex = new THREE.CanvasTexture(sc);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: sTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    sprite.position.set(78, 62, -92);
    sprite.scale.set(42, 42, 1);
    scene.add(sprite);
  })();

  // Gentle Floating Sun-Mote / Sea Breeze Particles
  const moteCount = 90;
  const moteGeo = new THREE.BufferGeometry();
  const motePos = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3] = (Math.random() - 0.5) * 44 - 4;
    motePos[i * 3 + 1] = 0.8 + Math.random() * 6.5;
    motePos[i * 3 + 2] = (Math.random() - 0.5) * 52;
  }
  moteGeo.setAttribute("position", new THREE.BufferAttribute(motePos, 3));
  const moteMat = new THREE.PointsMaterial({ color: 0xfffce0, size: 0.18, transparent: true, opacity: 0.72, depthWrite: false });
  const motes = new THREE.Points(moteGeo, moteMat);
  scene.add(motes);

  // Wind Grass (adapted from vinish.dev CC BY 4.0 wind-grass.js for Three.js r128 & Helio G88)
  // 10,000 curving wind-swaying blades hugging the coastal meadow in ONE draw call!
  const grassUniforms = {
    uTime: { value: 0 },
    sun: { value: new THREE.Vector3(0.45, 0.7, 0.55).normalize() },
    wind: { value: 0.65 },
    tall: { value: 1.22 },
    dry: { value: 0.30 },
    root: { value: new THREE.Color("#1f5a1e") },
    tip: { value: new THREE.Color("#5ec428") },
    straw: { value: new THREE.Color("#c99e3a") },
    uFogColor: { value: new THREE.Color(0x9fd4f7) },
    uFogDensity: { value: 0.0027 }
  };
  const grassMat = new THREE.ShaderMaterial({
    name: "WindGrass",
    uniforms: grassUniforms,
    side: THREE.DoubleSide,
    vertexShader: [
      "uniform float uTime; uniform float wind; uniform float tall;",
      "varying vec2 vUv; varying vec3 vLocal, vWorld, vNormalW;",
      "attribute vec4 blade; attribute float bladeY;",
      "float hash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }",
      "float noise(vec3 p) {",
      "  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);",
      "  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),",
      "             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);",
      "}",
      "void main() {",
      "  float h = position.y, s = sin(blade.z), c = cos(blade.z);",
      "  vec3 root0 = (modelMatrix * vec4(blade.x, bladeY, blade.y, 1.0)).xyz;",
      "  float patch1 = noise(vec3(root0.xz * 0.55, 3.0)), len = (0.42 + 0.34 * patch1) * blade.w * tall;",
      "  float gust = noise(vec3(root0.x * 0.42 - uTime * 1.25, root0.z * 0.42 - uTime * 0.4, 1.0));",
      "  float sway = (gust * 1.7 - 0.35 + 0.16 * sin(uTime * 6.0 + blade.z * 5.0)) * wind;",
      "  vec2 lean = vec2(0.9, 0.3) * sway + vec2(s, c) * 0.32;",
      "  float bend = h * h * len;",
      "  vec3 w = root0 + vec3(c * position.x, 0.0, s * position.x) * 0.042 * (0.7 + blade.w * 0.4);",
      "  w.xz += lean * bend; w.y += len * h - dot(lean, lean) * bend * 0.32;",
      "  vUv = vec2(gust, h); vLocal = vec3(patch1, blade.w, blade.z); vWorld = w;",
      "  vNormalW = normalize(vec3(-s * 0.7 + lean.x * h, 1.0, c * 0.7 + lean.y * h));",
      "  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);",
      "}"
    ].join("\n"),
    fragmentShader: [
      "uniform vec3 sun; uniform float dry; uniform vec3 root; uniform vec3 tip; uniform vec3 straw;",
      "uniform vec3 uFogColor; uniform float uFogDensity;",
      "varying vec2 vUv; varying vec3 vLocal, vWorld, vNormalW;",
      "void main() {",
      "  float h = vUv.y;",
      "  float d = smoothstep(1.0 - dry, 1.25 - dry * 0.75, vLocal.x * 0.8 + fract(vLocal.z * 3.7) * 0.45);",
      "  vec3 t = mix(tip, straw, d) * (0.78 + 0.3 * fract(vLocal.z * 7.1));",
      "  vec3 c = mix(root * 0.65, t, pow(h, 0.85));",
      "  c *= 0.62 + 0.5 * max(dot(normalize(vNormalW), sun), 0.0) + 0.28 * smoothstep(0.45, 0.85, vUv.x) * h;",
      "  c += t * 0.32 * h * pow(max(dot(normalize(vWorld - cameraPosition), sun), 0.0), 3.0);",
      "  float fd = length(cameraPosition - vWorld);",
      "  float fogF = 1.0 - exp(-uFogDensity * uFogDensity * fd * fd);",
      "  c = mix(c, uFogColor, clamp(fogF, 0.0, 1.0));",
      "  c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);",
      "  c = pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));",
      "  gl_FragColor = vec4(c, 1.0);",
      "}"
    ].join("\n")
  });
  const grassGeo = new THREE.InstancedBufferGeometry();
  grassGeo.setAttribute("position", new THREE.Float32BufferAttribute([-0.5,0,0, 0.5,0,0, -0.4,0.4,0, 0.4,0.4,0, -0.24,0.75,0, 0.24,0.75,0, 0,1,0], 3));
  grassGeo.setAttribute("normal", new THREE.Float32BufferAttribute([0,0,1, 0,0,1, 0,0,1, 0,0,1, 0,0,1, 0,0,1, 0,0,1], 3));
  grassGeo.setAttribute("uv", new THREE.Float32BufferAttribute([0,0, 1,0, 0,0.4, 1,0.4, 0,0.75, 1,0.75, 0.5,1], 2));
  grassGeo.setIndex([0,1,2, 2,1,3, 2,3,4, 4,3,5, 4,5,6]);
  const grassMax = 30000;
  const gBlade = new Float32Array(grassMax * 4);
  const gBladeY = new Float32Array(grassMax);
  let placed = 0, tries = 0;
  while (placed < grassMax && tries < grassMax * 4) {
    tries++;
    const z = (Math.random() - 0.5) * 196;
    const sx = shorelineX(z);
    // Rapat di dekat pantai, makin jarang ke bukit barat
    const x = sx - 3.8 - Math.pow(Math.random(), 1.35) * 58.0;
    if (Math.abs(x - pathCenterX(z)) < 1.8) continue;
    if (distToRail(x, z) < 2.4) continue;
    if (Math.abs(x - cottage.x) < 4.5 && Math.abs(z - cottage.z) < 3.6) continue;
    if (Math.hypot(x - beachPortalPos.x, z - beachPortalPos.z) < 2.6) continue;
    const y = getTerrainHeight(x, z);
    gBlade[placed * 4] = x;
    gBlade[placed * 4 + 1] = z;
    gBlade[placed * 4 + 2] = Math.random() * 6.2832;
    gBlade[placed * 4 + 3] = 0.65 + Math.random() * 0.85;
    gBladeY[placed] = y - 0.03;
    placed++;
  }
  grassGeo.setAttribute("blade", new THREE.InstancedBufferAttribute(gBlade, 4));
  grassGeo.setAttribute("bladeY", new THREE.InstancedBufferAttribute(gBladeY, 1));
  grassGeo.instanceCount = placed;
  grassGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(-24, 4, 0), 125);
  const grassMesh = new THREE.Mesh(grassGeo, grassMat);
  beachWorld.add(grassMesh);

  // ------------------------------------------------------------------
  // Ladang Gandum Emas: hamparan gandum bergelombang di padang selatan,
  // menghadap laut & gazebo, lengkap dengan orang-orangan sawah,
  // gulungan jerami, pagar kayu, dan bangku pandang.
  // ------------------------------------------------------------------
  (function buildWheatField() {
    const cx = -40, cz = 80, rot = -0.35;
    const cosR = Math.cos(rot), sinR = Math.sin(rot);
    function fieldToWorld(lx, lz) {
      return [cx + lx * cosR - lz * sinR, cz + lx * sinR + lz * cosR];
    }
    // Tanah ladang cokelat keemasan lembut di bawah gandum
    const soilGeo = new THREE.PlaneGeometry(38, 25, 24, 16);
    soilGeo.rotateX(-Math.PI / 2);
    const sp = soilGeo.attributes.position;
    for (let i = 0; i < sp.count; i++) {
      const w = fieldToWorld(sp.getX(i), sp.getZ(i));
      sp.setX(i, w[0]); sp.setZ(i, w[1]);
      sp.setY(i, getTerrainHeight(w[0], w[1]) + 0.06);
    }
    soilGeo.computeVertexNormals();
    const soil = new THREE.Mesh(soilGeo, new THREE.MeshLambertMaterial({ color: 0xb98d45 }));
    soil.receiveShadow = true;
    beachWorld.add(soil);

    // Gandum: shader rumput yang sama, warna emas & lebih tinggi,
    // ditanam berbaris rapi dengan jalan setapak di tengah
    const wheatUniforms = {
      uTime: grassUniforms.uTime,
      sun: grassUniforms.sun,
      wind: { value: 0.85 },
      tall: { value: 1.65 },
      dry: { value: 0.92 },
      root: { value: new THREE.Color("#7a5210") },
      tip: { value: new THREE.Color("#e8a91c") },
      straw: { value: new THREE.Color("#ffcf4d") },
      uFogColor: grassUniforms.uFogColor,
      uFogDensity: grassUniforms.uFogDensity
    };
    const wheatMat = new THREE.ShaderMaterial({
      uniforms: wheatUniforms, side: THREE.DoubleSide,
      vertexShader: grassMat.vertexShader, fragmentShader: grassMat.fragmentShader
    });
    const wheatGeo = new THREE.InstancedBufferGeometry();
    // Bilah gandum: batang ramping dengan kepala bulir melebar di atas
    wheatGeo.setAttribute("position", new THREE.Float32BufferAttribute(
      [-0.16,0,0, 0.16,0,0, -0.10,0.45,0, 0.10,0.45,0, -0.30,0.72,0, 0.30,0.72,0, -0.16,0.92,0, 0.16,0.92,0, 0,1.08,0], 3));
    wheatGeo.setAttribute("normal", new THREE.Float32BufferAttribute(
      [0,0,1, 0,0,1, 0,0,1, 0,0,1, 0,0,1, 0,0,1, 0,0,1, 0,0,1, 0,0,1], 3));
    wheatGeo.setAttribute("uv", new THREE.Float32BufferAttribute(
      [0,0, 1,0, 0,0.45, 1,0.45, 0,0.72, 1,0.72, 0,0.92, 1,0.92, 0.5,1], 2));
    wheatGeo.setIndex([0,1,2, 2,1,3, 2,3,4, 4,3,5, 4,5,6, 6,5,7, 6,7,8]);
    const wheatMax = 21000;
    const wBlade = new Float32Array(wheatMax * 4);
    const wBladeY = new Float32Array(wheatMax);
    let wp = 0;
    for (let row = -11; row <= 11 && wp < wheatMax; row += 0.68) {
      for (let lx = -17.5; lx <= 17.5 && wp < wheatMax; lx += 0.27) {
        if (Math.abs(row) < 1.1) continue; // jalan setapak tengah
        const jx = lx + (Math.random() - 0.5) * 0.22;
        const jz = row + (Math.random() - 0.5) * 0.3;
        const w = fieldToWorld(jx, jz);
        wBlade[wp * 4] = w[0];
        wBlade[wp * 4 + 1] = w[1];
        wBlade[wp * 4 + 2] = Math.random() * 6.2832;
        wBlade[wp * 4 + 3] = 0.8 + Math.random() * 0.45;
        wBladeY[wp] = getTerrainHeight(w[0], w[1]) + 0.02;
        wp++;
      }
    }
    wheatGeo.setAttribute("blade", new THREE.InstancedBufferAttribute(wBlade, 4));
    wheatGeo.setAttribute("bladeY", new THREE.InstancedBufferAttribute(wBladeY, 1));
    wheatGeo.instanceCount = wp;
    wheatGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, 4, cz), 30);
    beachWorld.add(new THREE.Mesh(wheatGeo, wheatMat));

    // Pagar kayu keliling ladang (celah di jalan setapak timur)
    const fenceMat = new THREE.MeshLambertMaterial({ map: sharedWoodTex });
    function fenceRun(x1, z1, x2, z2) {
      const a = fieldToWorld(x1, z1), b = fieldToWorld(x2, z2);
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = Math.max(2, Math.round(len / 2.2));
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const px = a[0] + (b[0] - a[0]) * t, pz = a[1] + (b[1] - a[1]) * t;
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.95, 0.13), fenceMat);
        post.position.set(px, getTerrainHeight(px, pz) + 0.45, pz);
        post.castShadow = true;
        beachWorld.add(post);
      }
      for (const hy of [0.42, 0.78]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.09, 0.06), fenceMat);
        const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
        rail.position.set(mx, getTerrainHeight(mx, mz) + hy, mz);
        rail.rotation.y = -Math.atan2(b[1] - a[1], b[0] - a[0]);
        rail.castShadow = true;
        beachWorld.add(rail);
      }
    }
    fenceRun(-18.5, -12, 18.5, -12);
    fenceRun(-18.5, 12, 18.5, 12);
    fenceRun(-18.5, -12, -18.5, 12);
    fenceRun(18.5, -12, 18.5, -1.6);
    fenceRun(18.5, 1.6, 18.5, 12);

    // Orang-orangan sawah di tengah ladang
    const sc = fieldToWorld(-4, -4);
    const scY = getTerrainHeight(sc[0], sc[1]);
    const scare = new THREE.Group();
    scare.position.set(sc[0], scY, sc[1]);
    scare.rotation.y = 0.9;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 2.5, 7), fenceMat);
    pole.position.y = 1.25; scare.add(pole);
    const arms = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.7, 7), fenceMat);
    arms.rotation.z = Math.PI / 2; arms.position.y = 1.95; scare.add(arms);
    const shirt = new THREE.Mesh(new THREE.ConeGeometry(0.52, 1.15, 9),
      new THREE.MeshLambertMaterial({ color: 0x5b8ac9 }));
    shirt.position.y = 1.55; scare.add(shirt);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.30, 12, 10),
      new THREE.MeshLambertMaterial({ color: 0xf2d492 }));
    head.position.y = 2.38; scare.add(head);
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.42, 12),
      new THREE.MeshLambertMaterial({ color: 0xe3b95e }));
    hat.position.y = 2.72; scare.add(hat);
    scare.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
    beachWorld.add(scare);
    circleColliders.push({ x: sc[0], z: sc[1], r: 0.5 });

    // Gulungan jerami
    const hayMat = new THREE.MeshLambertMaterial({ color: 0xe8c46a });
    [[13, 7.5], [15.5, 4.5], [-14, 8]].forEach(function (hp) {
      const w = fieldToWorld(hp[0], hp[1]);
      const hay = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 1.25, 14), hayMat);
      hay.rotation.z = Math.PI / 2;
      hay.rotation.y = Math.random() * 1.5;
      hay.position.set(w[0], getTerrainHeight(w[0], w[1]) + 0.82, w[1]);
      hay.castShadow = true; hay.receiveShadow = true;
      beachWorld.add(hay);
      circleColliders.push({ x: w[0], z: w[1], r: 1.0 });
    });
  })();

  // ------------------------------------------------------------------
  // 9. Interactive Floating Crystal Shrine (Genshin-style landmark!)
  // ------------------------------------------------------------------
  // (shrinePos declared above before buildShrineArch)
  const shrineGroup = new THREE.Group();
  shrineGroup.position.set(shrinePos.x, getTerrainHeight(shrinePos.x, shrinePos.z), shrinePos.z);
  const shrineBase = new THREE.Mesh(
    new THREE.CylinderGeometry(1.5, 1.85, 0.4, 8),
    new THREE.MeshLambertMaterial({ map: sharedStoneTex, color: 0xebe6db })
  );
  shrineBase.position.y = 0.2;
  shrineGroup.add(shrineBase);
  const crystalMat = new THREE.MeshBasicMaterial({ color: 0x62e6ff });
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.75, 0), crystalMat);
  crystal.scale.set(0.75, 1.45, 0.75);
  crystal.position.y = 2.6;
  shrineGroup.add(crystal);
  const ringHalo = new THREE.Mesh(
    new THREE.TorusGeometry(1.15, 0.055, 6, 24),
    new THREE.MeshBasicMaterial({ color: 0xb6f6ff, transparent: true, opacity: 0.78 })
  );
  ringHalo.rotation.x = Math.PI / 2;
  ringHalo.position.y = 1.65;
  shrineGroup.add(ringHalo);
  beachWorld.add(shrineGroup);
  circleColliders.push({ x: shrinePos.x, z: shrinePos.z, r: 1.55 });

  // ------------------------------------------------------------------
  // 10. Playable Stylized Anime Character (Elysia / Tactical Girl)
  // ------------------------------------------------------------------
  const player = new THREE.Group();
  const charRoot = new THREE.Group();
  window._hkPlayer = player;
  player.add(charRoot);
  scene.add(player);

  // Lightweight contact shadow blob (extra crisp on Helio G88)
  const blobShadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.46, 16),
    new THREE.MeshBasicMaterial({ color: 0x16292e, transparent: true, opacity: 0.30, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
  );
  blobShadow.rotation.x = -Math.PI / 2;
  blobShadow.position.y = 0.06;
  player.add(blobShadow);

  // Colors inspired by the user's anime-girl.zip texture!
  const skinMat = new THREE.MeshLambertMaterial({ color: 0xffe4d4 });
  const hairMat = new THREE.MeshLambertMaterial({ color: 0xd1bfa9 });
  const outfitGreen = new THREE.MeshLambertMaterial({ color: 0x3b5941 });
  const outfitDark = new THREE.MeshLambertMaterial({ color: 0x2c3033 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x9b5ea6 });
  const outlineMat = new THREE.MeshBasicMaterial({ color: 0x2d2428, side: THREE.BackSide });

  function addWithOutline(parent, geo, mat, ox, oy, oz, scaleOutline) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(ox, oy, oz);
    m.castShadow = true;
    parent.add(m);
    if (scaleOutline) {
      const o = new THREE.Mesh(geo, outlineMat);
      o.scale.setScalar(scaleOutline);
      m.add(o);
    }
    return m;
  }

  // Legs
  const legL = new THREE.Group(); legL.position.set(-0.14, 0.56, 0); charRoot.add(legL);
  const legR = new THREE.Group(); legR.position.set(0.14, 0.56, 0); charRoot.add(legR);
  addWithOutline(legL, new THREE.CylinderGeometry(0.085, 0.07, 0.52, 8), skinMat, 0, -0.26, 0, 1.08);
  addWithOutline(legL, new THREE.BoxGeometry(0.15, 0.14, 0.24), outfitDark, 0, -0.5, 0.04, 1.07);
  addWithOutline(legR, new THREE.CylinderGeometry(0.085, 0.07, 0.52, 8), skinMat, 0, -0.26, 0, 1.08);
  addWithOutline(legR, new THREE.BoxGeometry(0.15, 0.14, 0.24), outfitDark, 0, -0.5, 0.04, 1.07);

  // Torso + Skirt/Coat
  const torso = addWithOutline(charRoot, new THREE.CylinderGeometry(0.18, 0.24, 0.52, 8), outfitGreen, 0, 0.85, 0, 1.06);
  const skirt = addWithOutline(charRoot, new THREE.ConeGeometry(0.38, 0.36, 10), outfitDark, 0, 0.62, 0, 1.06);
  // Tactical belt accent
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.24, 0.07, 10), outfitDark);
  belt.position.set(0, 0.72, 0);
  charRoot.add(belt);

  // Arms
  const armL = new THREE.Group(); armL.position.set(-0.27, 1.04, 0); charRoot.add(armL);
  const armR = new THREE.Group(); armR.position.set(0.27, 1.04, 0); charRoot.add(armR);
  addWithOutline(armL, new THREE.CylinderGeometry(0.065, 0.055, 0.44, 7), outfitGreen, 0, -0.2, 0, 1.08);
  addWithOutline(armR, new THREE.CylinderGeometry(0.065, 0.055, 0.44, 7), outfitGreen, 0, -0.2, 0, 1.08);

  // Simple stylized sword held in right arm
  const sword = new THREE.Group();
  sword.position.set(0, -0.4, 0.08);
  sword.rotation.x = Math.PI * 0.42;
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.78, 0.11), new THREE.MeshBasicMaterial({ color: 0xccf4ff }));
  blade.position.y = 0.42;
  sword.add(blade);
  const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.08), new THREE.MeshLambertMaterial({ color: 0x3b4956 }));
  sword.add(hilt);
  armR.add(sword);

  // Head (cute anime proportions)
  const head = new THREE.Group(); head.position.set(0, 1.38, 0); charRoot.add(head);
  addWithOutline(head, new THREE.SphereGeometry(0.32, 14, 12), skinMat, 0, 0, 0, 1.055);
  // Anime Hair Dome & Back Locks
  addWithOutline(head, new THREE.SphereGeometry(0.355, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat, 0, 0.03, -0.03, 1.05);
  addWithOutline(head, new THREE.BoxGeometry(0.56, 0.48, 0.24), hairMat, 0, -0.1, -0.2, 1.05);
  // Cute hair bangs
  [-0.14, 0, 0.14].forEach((bx) => {
    const bang = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.24, 5), hairMat);
    bang.position.set(bx, 0.14, 0.29);
    bang.rotation.x = Math.PI + 0.18;
    head.add(bang);
  });
  // Purple-pink anime eyes (+Z forward)
  [-0.11, 0.11].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.CircleGeometry(0.055, 10), eyeMat);
    eye.position.set(ex, -0.02, 0.312);
    head.add(eye);
    const shine = new THREE.Mesh(new THREE.CircleGeometry(0.02, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    shine.position.set(ex - 0.015, 0.005, 0.318);
    head.add(shine);
  });

  // ------------------------------------------------------------------
  // 10B. Klee 3D (klee_animasi.glb) — animasi bawaan file GLB saja.
  // Klip: Idle, Idle_Lama, Jalan, Lari, Berhenti, Rem_Lari,
  //       Melambai, Lompat_Senang.
  // Animasi prosedural lama untuk Klee sudah dibuang; karakter
  // "Ringan" di atas hanya jadi cadangan kalau GLB gagal dimuat.
  // ------------------------------------------------------------------
  let glbLoaded = false;
  let kleeMixer = null;
  const kleeActions = {};
  let kleeCurAnim = "";
  let kleeIdleTime = 0;
  let kleeStopTimer = 0;
  let kleeWasMoving = 0; // 0 diam, 1 jalan, 2 lari
  let smoothMag = 0.0;
  let velX = 0, velZ = 0;          // kecepatan nyata (m/s), dihaluskan
  let actualSpeed = 0;             // besar kecepatan untuk animasi
  let leanFwd = 0, leanSide = 0;   // condong badan ala Genshin
  let prevYaw = 0;
  // Lapisan ayunan lengan prosedural di atas klip GLB: klip aslinya
  // lengannya lurus kaku seperti tegang, jadi ditambah ayunan,
  // tekukan siku rileks, dan napas idle yang halus.
  const kleeBones = {};
  const kleeClipBones = {}; // nama klip -> Set nama tulang yang dianimasikan
  let armPhase = 0, armAmp = 0, armWeight = 1;
  let sitWeight = 0, lastSeatH = 0.49, lastSitMs = 0;
  const _bq1 = new THREE.Quaternion(), _bq2 = new THREE.Quaternion(), _bq3 = new THREE.Quaternion();
  const _bAxis = new THREE.Vector3();
  function rotateBoneModel(bone, ax, ay, az, angle) {
    if (!bone || !bone.parent || Math.abs(angle) < 0.0001) return;
    // Sumbu dalam ruang karakter -> ruang dunia (ikut yaw pemain)
    _bAxis.set(ax, ay, az).applyQuaternion(player.quaternion);
    _bq1.setFromAxisAngle(_bAxis, angle);
    bone.parent.getWorldQuaternion(_bq2);
    _bq3.copy(_bq2).invert().multiply(_bq1).multiply(_bq2);
    bone.quaternion.premultiply(_bq3);
  }
  let landTimer = 0;
  let wasGrounded = true;
  let waveTimer = 0;

  function playKleeAnim(name, fade, once) {
    if (!kleeMixer || !kleeActions[name] || kleeCurAnim === name) return;
    const next = kleeActions[name];
    const prev = kleeActions[kleeCurAnim];
    next.reset();
    // Samakan fase langkah supaya kaki tidak "melompat" saat ganti klip
    if (prev && ((kleeCurAnim === "Jalan" && name === "Lari") || (kleeCurAnim === "Lari" && name === "Jalan"))) {
      const pd = prev.getClip().duration, nd = next.getClip().duration;
      if (pd > 0 && nd > 0) next.time = (prev.time % pd) / pd * nd;
    }
    next.enabled = true;
    next.setEffectiveTimeScale(1);
    next.setEffectiveWeight(1);
    if (once) {
      next.setLoop(THREE.LoopOnce, 1);
      next.clampWhenFinished = true;
    } else {
      next.setLoop(THREE.LoopRepeat, Infinity);
      next.clampWhenFinished = false;
    }
    if (prev && prev !== next) prev.crossFadeTo(next, fade || 0.25, true);
    next.play();
    kleeCurAnim = name;
    window._hkCurAnim = name;
  }

  // Karakter cadangan tampil duluan, dan hanya disembunyikan setelah
  // model Klee terbukti termuat (ada mesh + ada klip animasi).
  window._hkFallbackGroup = new THREE.Group();
  while (charRoot.children.length > 0) window._hkFallbackGroup.add(charRoot.children[0]);
  charRoot.add(window._hkFallbackGroup);
  window._hkUseGlb = false;

  function kleeLoadFailed(err) {
    console.warn("Klee GLB load error:", err);
    glbLoaded = false;
    window._hkUseGlb = false;
    if (window._hkGlbModel) window._hkGlbModel.visible = false;
    window._hkFallbackGroup.visible = true;
    showToast("Klee gagal dimuat, karakter ringan ditampilkan");
  }

  // Peta gradasi toon 3 tingkat + material outline karakter
  const kleeGradientMap = (function () {
    const data = new Uint8Array([110, 175, 255]);
    const tex = new THREE.DataTexture(data, 3, 1, THREE.LuminanceFormat);
    tex.minFilter = THREE.NearestFilter;
    tex.magFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return tex;
  })();
  const kleeOutlineMat = new THREE.MeshBasicMaterial({ color: 0x3a2430, side: THREE.BackSide });
  kleeOutlineMat.skinning = true;
  kleeOutlineMat.onBeforeCompile = function (shader) {
    shader.vertexShader = shader.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\n transformed += normalize(normal) * 0.006;"
    );
  };

  if (typeof THREE.GLTFLoader === "function") {
    const loader = new THREE.GLTFLoader();
    loader.load("./assets/klee_animasi.glb", function (gltf) {
      try {
        const model = gltf.scene;
        let meshCount = 0;
        model.traverse(function (obj) {
          if (obj.userData && obj.userData.isOutline) return;
          if (obj.isMesh || obj.isSkinnedMesh) {
            meshCount++;
            // JOINTS_0 di file ini bertipe Uint16; shader skinning
            // Three.js r128 membaca skinIndex sebagai float, jadi
            // indeks tulangnya terbaca ~0 dan karakter tidak tampil.
            // Konversi ke Float32 sebelum pertama kali dirender.
            const si = obj.geometry && obj.geometry.attributes.skinIndex;
            if (si && !(si.array instanceof Float32Array)) {
              obj.geometry.setAttribute("skinIndex",
                new THREE.Float32BufferAttribute(Array.from(si.array), 4));
            }
            obj.castShadow = true;
            obj.frustumCulled = false;
            // Material bawaan GLB (MeshStandardMaterial) tidak tampil
            // di game ini — karakternya jadi tidak kelihatan sama sekali.
            // Ganti ke MeshLambertMaterial (juga lebih ringan di HP),
            // tekstur aslinya tetap dipakai.
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            const converted = mats.map(function (m) {
              if (!m) return m;
              if (m.map) {
                m.map.encoding = THREE.sRGBEncoding;
                m.map.anisotropy = _maxAniso;
                m.map.minFilter = THREE.LinearMipmapLinearFilter;
                m.map.magFilter = THREE.LinearFilter;
                m.map.generateMipmaps = true;
                m.map.needsUpdate = true;
              }
              // Toon shading 3 tingkat ala game anime (Crystal Palace /
              // Genshin): bayangan tegas membulat, tetap sangat ringan.
              const toon = new THREE.MeshToonMaterial({
                map: m.map || null,
                color: m.color ? m.color.clone() : 0xffffff,
                gradientMap: kleeGradientMap,
                emissive: 0x2a2a2a,
                emissiveMap: m.map || null,
                transparent: !!m.transparent,
                opacity: m.opacity !== undefined ? m.opacity : 1.0,
                alphaTest: m.alphaTest || 0,
                side: THREE.DoubleSide
              });
              toon.skinning = !!obj.isSkinnedMesh;
              toon.morphTargets = !!(obj.geometry && obj.geometry.morphAttributes &&
                obj.geometry.morphAttributes.position);
              return toon;
            });
            obj.material = Array.isArray(obj.material) ? converted : converted[0];
            // Outline anime (inverted hull): klon mesh yang sama,
            // digambar sisi belakang berwarna cokelat gelap dan
            // digeser sepanjang normal. 4 mesh ekstra, tetap ringan.
            if (obj.isSkinnedMesh && obj.parent) {
              const outline = new THREE.SkinnedMesh(obj.geometry, kleeOutlineMat);
              outline.userData.isOutline = true;
              outline.position.copy(obj.position);
              outline.quaternion.copy(obj.quaternion);
              outline.scale.copy(obj.scale);
              outline.frustumCulled = false;
              outline.bind(obj.skeleton, obj.bindMatrix);
              obj.parent.add(outline);
            }
          }
        });
        const clips = gltf.animations || [];
        if (meshCount === 0 || clips.length === 0) {
          kleeLoadFailed(new Error("mesh=" + meshCount + " animasi=" + clips.length));
          return;
        }
        // Model ini tingginya ~121,58 unit (Armature skala 100), jadi
        // skala 0,0118 memberi tinggi akhir ~1,43 m. Jangan pakai
        // Box3.setFromObject: itu mengabaikan skinning dan memberi
        // tinggi semu ~41 unit sehingga karakter jadi raksasa/geser.
        model.scale.setScalar(0.0118);
        model.position.set(0, 0.01, 0);

        model.traverse(function (o) {
          if (!o.name) return;
          if (o.name.indexOf("Left_arm") === 0) kleeBones.armL = o;
          else if (o.name.indexOf("Right_arm") === 0) kleeBones.armR = o;
          else if (o.name.indexOf("Left_elbow") === 0) kleeBones.elbowL = o;
          else if (o.name.indexOf("Right_elbow") === 0) kleeBones.elbowR = o;
          else if (o.name.indexOf("Left_wrist") === 0) kleeBones.wristL = o;
          else if (o.name.indexOf("Right_wrist") === 0) kleeBones.wristR = o;
          else if (o.name.indexOf("Left_shoulder") === 0) kleeBones.shoulderL = o;
          else if (o.name.indexOf("Right_shoulder") === 0) kleeBones.shoulderR = o;
          else if (o.name.indexOf("Chest") === 0) kleeBones.chest = o;
          else if (o.name.indexOf("Left_leg") === 0) kleeBones.legL = o;
          else if (o.name.indexOf("Right_leg") === 0) kleeBones.legR = o;
          else if (o.name.indexOf("Left_knee") === 0) kleeBones.kneeL = o;
          else if (o.name.indexOf("Right_knee") === 0) kleeBones.kneeR = o;
          else if (o.name.indexOf("Left_ankle") === 0) kleeBones.ankleL = o;
          else if (o.name.indexOf("Right_ankle") === 0) kleeBones.ankleR = o;
          else if (o.name.indexOf("Head") === 0) kleeBones.head = o;
          else if (o.name.indexOf("Spine") === 0) kleeBones.spine = o;
          else if (o.name.indexOf("Hips") === 0) kleeBones.hips = o;
          else if (o.name.indexOf("+HairS_L") === 0 && !kleeBones.hairL) kleeBones.hairL = o;
          else if (o.name.indexOf("+HairS_R") === 0 && !kleeBones.hairR) kleeBones.hairR = o;
          else if (o.name.indexOf("+HatB") === 0) kleeBones.hat = o;
          else if (o.name.indexOf("+BagB") === 0) kleeBones.bag = o;
          else if (o.name.indexOf("+EarF_L") === 0) kleeBones.earL = o;
          else if (o.name.indexOf("+EarF_R") === 0) kleeBones.earR = o;
        });
        kleeMixer = new THREE.AnimationMixer(model);
        window._hkActions = kleeActions;
        clips.forEach(function (clip) {
          kleeActions[clip.name] = kleeMixer.clipAction(clip);
        });
        Object.keys(kleeBones).forEach(function (k) {
          kleeBones[k].userData.restQ = kleeBones[k].quaternion.clone();
        });
        Object.keys(kleeActions).forEach(function (name) {
          const set = {};
          kleeActions[name].getClip().tracks.forEach(function (tr) {
            set[tr.name.split(".")[0]] = true;
          });
          kleeClipBones[name] = set;
        });

        charRoot.add(model);
        window._hkGlbModel = model;
        window._hkUseGlb = true;
        model.visible = true;
        window._hkFallbackGroup.visible = false;
        glbLoaded = true;
        playKleeAnim(kleeActions.Idle ? "Idle" : clips[0].name, 0.1, false);
        const dbg = document.getElementById("hk-dbg");
        if (dbg) dbg.textContent = "GLB: " + meshCount + " mesh, " + clips.length + " animasi";
        showToast("Klee aktif");
      } catch (e) {
        kleeLoadFailed(e);
      }
    }, undefined, kleeLoadFailed);
  } else {
    kleeLoadFailed(new Error("GLTFLoader tidak tersedia"));
  }

  // ------------------------------------------------------------------
  // 11. Lightweight VFX Pools (Slash Arc, Frost Ring, Flame Ring)
  // ------------------------------------------------------------------
  const vfxList = [];
  function spawnRing(color, maxScale, dur, yOffset) {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.72, 24),
      new THREE.MeshBasicMaterial({ color: color, side: THREE.DoubleSide, transparent: true, opacity: 0.9, depthWrite: false })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(player.position.x, player.position.y + (yOffset || 0.25), player.position.z);
    scene.add(mesh);
    vfxList.push({ mesh: mesh, t: 0, dur: dur, maxScale: maxScale, type: "ring" });
  }
  // --- Partikel ringan satu draw call untuk semua efek pertarungan ---
  const PMAX = 700;
  const pGeo = new THREE.BufferGeometry();
  const pPos = new Float32Array(PMAX * 3);
  const pCol = new Float32Array(PMAX * 3);
  const pVel = new Float32Array(PMAX * 3);
  const pLife = new Float32Array(PMAX);
  const pGrav = new Float32Array(PMAX);
  for (let i = 0; i < PMAX; i++) pPos[i * 3 + 1] = -50;
  pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute("color", new THREE.BufferAttribute(pCol, 3));
  const _pCanvas = document.createElement("canvas");
  _pCanvas.width = _pCanvas.height = 64;
  const _pCtx = _pCanvas.getContext("2d");
  const _pGrad = _pCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
  _pGrad.addColorStop(0, "rgba(255,255,255,1)");
  _pGrad.addColorStop(0.45, "rgba(255,255,255,0.85)");
  _pGrad.addColorStop(1, "rgba(255,255,255,0)");
  _pCtx.fillStyle = _pGrad;
  _pCtx.fillRect(0, 0, 64, 64);
  const pPoints = new THREE.Points(pGeo, new THREE.PointsMaterial({
    size: 0.30, map: new THREE.CanvasTexture(_pCanvas), vertexColors: true,
    transparent: true, opacity: 0.95, depthWrite: false,
    blending: THREE.AdditiveBlending
  }));
  pPoints.frustumCulled = false;
  scene.add(pPoints);
  let pCursor = 0;
  const _pc = new THREE.Color();
  function spawnBurst(x, y, z, colorHex, count, speed, life, grav, upBias) {
    _pc.setHex(colorHex);
    for (let n = 0; n < count; n++) {
      const i = pCursor; pCursor = (pCursor + 1) % PMAX;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      const sp = speed * (0.35 + Math.random() * 0.85);
      pPos[i * 3] = x; pPos[i * 3 + 1] = y; pPos[i * 3 + 2] = z;
      pVel[i * 3] = Math.sin(ph) * Math.cos(th) * sp;
      pVel[i * 3 + 1] = Math.cos(ph) * sp + (upBias || 0);
      pVel[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * sp;
      const jitter = 0.8 + Math.random() * 0.45;
      pCol[i * 3] = _pc.r * jitter; pCol[i * 3 + 1] = _pc.g * jitter; pCol[i * 3 + 2] = _pc.b * jitter;
      pLife[i] = life * (0.6 + Math.random() * 0.7);
      pGrav[i] = grav;
    }
  }
  function updateParticles(dt) {
    for (let i = 0; i < PMAX; i++) {
      if (pLife[i] <= 0) continue;
      pLife[i] -= dt;
      if (pLife[i] <= 0) { pPos[i * 3 + 1] = -50; continue; }
      pVel[i * 3 + 1] -= pGrav[i] * dt;
      pPos[i * 3] += pVel[i * 3] * dt;
      pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt;
      pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt;
    }
    pGeo.attributes.position.needsUpdate = true;
    pGeo.attributes.color.needsUpdate = true;
  }
  // --- Bom Klee (skill) & ledakan ---
  const bombs = [];
  let camShake = 0;
  function explodeAt(x, y, z, big) {
    spawnBurst(x, y, z, 0xffa940, big ? 90 : 55, big ? 6.5 : 5.0, 0.8, 7, 2.2);
    spawnBurst(x, y, z, 0xffe066, big ? 50 : 30, 3.6, 0.6, 5, 1.6);
    spawnBurst(x, y, z, 0xff6b4a, big ? 40 : 24, 4.4, 0.9, 6, 1.2);
    const flash = new THREE.Mesh(new THREE.SphereGeometry(big ? 1.15 : 0.85, 14, 10),
      new THREE.MeshBasicMaterial({ color: 0xffd98a, transparent: true, opacity: 0.85, depthWrite: false }));
    flash.position.set(x, y, z);
    scene.add(flash);
    vfxList.push({ mesh: flash, t: 0, dur: 0.30, maxScale: big ? 2.6 : 2.0, type: "flash" });
    camShake = Math.min(0.35, camShake + (big ? 0.22 : 0.13));
  }
  function throwBomb() {
    const fwdX = Math.sin(player.rotation.y), fwdZ = Math.cos(player.rotation.y);
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.30, 14, 12),
      new THREE.MeshLambertMaterial({ color: 0xc23a28 }));
    body.castShadow = true;
    g.add(body);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.30, 0.055, 7, 18),
      new THREE.MeshLambertMaterial({ color: 0xfff3d6 }));
    band.rotation.x = Math.PI / 2;
    g.add(band);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.13, 0.16, 8),
      new THREE.MeshLambertMaterial({ color: 0x5e4028 }));
    cap.position.y = 0.32;
    g.add(cap);
    const spark = new THREE.Mesh(new THREE.SphereGeometry(0.07, 7, 6),
      new THREE.MeshBasicMaterial({ color: 0xffe066 }));
    spark.position.y = 0.46;
    g.add(spark);
    g.position.set(player.position.x + fwdX * 0.5, player.position.y + 1.35, player.position.z + fwdZ * 0.5);
    scene.add(g);
    bombs.push({ mesh: g, vx: fwdX * 6.4, vy: 5.6, vz: fwdZ * 6.4, bounces: 0, spin: 0 });
  }
  function updateBombs(dt) {
    for (let i = bombs.length - 1; i >= 0; i--) {
      const b = bombs[i];
      b.vy -= 15.5 * dt;
      b.mesh.position.x += b.vx * dt;
      b.mesh.position.y += b.vy * dt;
      b.mesh.position.z += b.vz * dt;
      b.spin += dt * 9;
      b.mesh.rotation.x = b.spin;
      if (Math.random() < 0.75) {
        spawnBurst(b.mesh.position.x, b.mesh.position.y + 0.42, b.mesh.position.z, 0xffc94d, 2, 0.7, 0.35, 2, 0.6);
      }
      const gy = Math.max(-0.05, getTerrainHeight(b.mesh.position.x, b.mesh.position.z)) + 0.30;
      if (b.mesh.position.y <= gy && b.vy < 0) {
        b.mesh.position.y = gy;
        if (b.bounces >= 1) {
          explodeAt(b.mesh.position.x, gy + 0.25, b.mesh.position.z, false);
          sfxUlt();
          scene.remove(b.mesh);
          b.mesh.traverse(function (o) {
            if (o.isMesh) { o.geometry.dispose(); if (o.material) o.material.dispose(); }
          });
          bombs.splice(i, 1);
        } else {
          b.bounces++;
          b.vy = Math.abs(b.vy) * 0.48;
          b.vx *= 0.62; b.vz *= 0.62;
          spawnBurst(b.mesh.position.x, gy, b.mesh.position.z, 0xffa940, 16, 2.6, 0.5, 6, 1.8);
          sfxSlash();
        }
      }
    }
  }
  // --- Bayangan dash (afterimage) ---
  const ghosts = [];
  let ghostTimer = 0;
  function spawnGhost() {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.42, depthWrite: false }));
    m.scale.set(0.85, 1.75, 0.85);
    m.position.set(player.position.x, player.position.y + 0.78, player.position.z);
    m.rotation.y = player.rotation.y;
    scene.add(m);
    ghosts.push({ mesh: m, t: 0 });
  }
  function updateGhosts(dt) {
    for (let i = ghosts.length - 1; i >= 0; i--) {
      const gh = ghosts[i];
      gh.t += dt;
      gh.mesh.material.opacity = 0.42 * Math.max(0, 1 - gh.t / 0.34);
      const gs = 1 + gh.t * 0.7;
      gh.mesh.scale.set(0.85 * gs, 1.75 * gs, 0.85 * gs);
      if (gh.t > 0.34) {
        scene.remove(gh.mesh);
        gh.mesh.geometry.dispose(); gh.mesh.material.dispose();
        ghosts.splice(i, 1);
      }
    }
  }
  // --- Keadaan animasi aksi (kombo/skill/ulti) ---
  const act = { kind: "", t: 0, dur: 0, combo: 0, comboWindow: 0 };
  let ultRain = 0;
  let bombDelay = -1; // bom lepas saat ayunan tangan mencapai puncak
  let jumpCharge = -1;   // ancang-ancang jongkok sebelum lompat
  let airJumps = 0;      // lompat ganda + meluncur
  let gliding = false;
  let idleVarTimer = 7;  // variasi idle berkala
  let idleVarKind = "";
  let idleVarT = 0;
  let lastStepSign = 1;
  window._hkAct = act;

  function spawnSlashArc(colorHex, combo) {
    const arc = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1.5, 18, 1, -1.05, 2.1),
      new THREE.MeshBasicMaterial({ color: colorHex || 0xe6faff, side: THREE.DoubleSide, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending })
    );
    arc.rotation.x = -Math.PI / 2 + (combo === 1 ? 0.35 : combo === 2 ? 0 : -0.35);
    arc.position.set(player.position.x, player.position.y + 0.95, player.position.z);
    arc.rotation.z = -player.rotation.y + Math.PI / 2 + (combo === 1 ? 0.9 : combo === 2 ? 0 : -0.9);
    scene.add(arc);
    vfxList.push({ mesh: arc, t: 0, dur: 0.26, maxScale: combo === 2 ? 2.1 : 1.6, type: "slash", spin: combo === 1 ? -7 : 7 });
  }

  // ------------------------------------------------------------------
  // 12. Game State, Controls (Keyboard + Touch Joystick + Drag Camera)
  // ------------------------------------------------------------------
  const state = {
    camYaw: 0.0,
    camPitch: 0.30,
    camDist: 5.4,
    velY: 0,
    grounded: true,
    stamina: 100,
    hp: 1248,
    maxHp: 1248,
    cdEvade: 0,
    cdSkill: 0,
    cdUlt: 0,
    dashTimer: 0,
    slashTimer: 0,
    visitedCottage: false,
    visitedShrine: false,
    joyX: 0,
    joyY: 0
  };

  const keys = {};
  window.addEventListener("keydown", (e) => {
    keys[e.code] = true;
    initAudio();
    if (e.code === "Space") doJump();
    if (e.code === "KeyJ") doAttack();
    if (e.code === "KeyQ") doSkill();
    if (e.code === "KeyE") doUlt();
    if (e.code === "ShiftLeft" || e.code === "ShiftRight") doEvade();
  });
  window.addEventListener("keyup", (e) => { keys[e.code] = false; });
  window.addEventListener("blur", () => { for (const k in keys) keys[k] = false; });

  // True Multi-Touch Camera Orbit + Independent Virtual Joystick
  // Each finger is tracked strictly by its own pointerId so Analog + Camera + Buttons work simultaneously!
  let joyActive = false, joyId = null;
  let dragging = false, dragId = null, lastX = 0, lastY = 0;
  let camTargetYaw = state.camYaw, camTargetPitch = state.camPitch, camTargetDist = state.camDist;
  const activeTouches = new Map();
  let lastPinchDist = 0;

  window.addEventListener("pointerdown", (e) => {
    if (joyActive && e.pointerId === joyId) return;
    // Sentuhan di tombol/menu/joystick bukan untuk kamera;
    // di luar itu, seluruh layar adalah area geser kamera.
    if (e.target && e.target.closest &&
        e.target.closest("button, .joystick-zone, #ss-main-menu, #ss-pause-menu, .dim-popup, input, select, a")) return;
    initAudio();
    activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activeTouches.size === 1) {
      dragging = true;
      dragId = e.pointerId;
      lastX = e.clientX;
      lastY = e.clientY;
    } else if (activeTouches.size === 2) {
      dragging = false;
      dragId = null;
      const pts = Array.from(activeTouches.values());
      lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    }
  });
  window.addEventListener("pointermove", (e) => {
    // 1. Update joystick finger independently (never interferes with camera!)
    if (joyActive && e.pointerId === joyId) {
      updateJoystick(e.clientX, e.clientY);
      return;
    }
    // 2. Only track camera fingers that started on the canvas
    if (!activeTouches.has(e.pointerId)) return;
    activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activeTouches.size === 2) {
      const pts = Array.from(activeTouches.values());
      const pd = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (lastPinchDist > 0) {
        camTargetDist = Math.max(2.6, Math.min(11.5, camTargetDist - (pd - lastPinchDist) * 0.025));
      }
      lastPinchDist = pd;
      return;
    }
    if (!dragging || e.pointerId !== dragId) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    camTargetYaw -= dx * 0.0085;
    camTargetPitch = Math.max(0.02, Math.min(1.25, camTargetPitch + dy * 0.0068));
  });
  function endPointer(e) {
    if (joyActive && e.pointerId === joyId) {
      endJoystick(e);
    }
    if (activeTouches.has(e.pointerId)) {
      activeTouches.delete(e.pointerId);
      if (activeTouches.size < 2) lastPinchDist = 0;
      if (e.pointerId === dragId) {
        if (activeTouches.size === 1) {
          const [remId, remPos] = activeTouches.entries().next().value;
          dragging = true;
          dragId = remId;
          lastX = remPos.x;
          lastY = remPos.y;
        } else {
          dragging = false;
          dragId = null;
        }
      }
    }
  }
  window.addEventListener("pointerup", endPointer);
  window.addEventListener("pointercancel", endPointer);
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    camTargetDist = Math.max(2.6, Math.min(11.5, camTargetDist + e.deltaY * 0.004));
  }, { passive: false });

  // Virtual Joystick (uses window-level pointer tracking instead of blocking setPointerCapture)
  const joyZone = document.getElementById("joystick-zone");
  const joyKnob = document.getElementById("joystick-knob");
  let joyOriginX = 0, joyOriginY = 0;
  function updateJoystick(clientX, clientY) {
    const maxR = 46;
    let dx = clientX - joyOriginX, dy = clientY - joyOriginY;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      // Pusat joystick ikut bergeser mengikuti jempol (floating),
      // jadi dorongan penuh tetap terasa walau jempol meleset jauh.
      joyOriginX += dx - (dx / dist) * maxR;
      joyOriginY += dy - (dy / dist) * maxR;
      dx = (dx / dist) * maxR; dy = (dy / dist) * maxR;
    }
    const zr = joyZone.getBoundingClientRect();
    const baseX = joyOriginX - (zr.left + zr.width / 2);
    const baseY = joyOriginY - (zr.top + zr.height / 2);
    joyKnob.style.transform = `translate(${baseX + dx}px, ${baseY + dy}px)`;
    const dead = 0.10;
    const m = Math.hypot(dx, dy) / maxR;
    if (m < dead) { state.joyX = 0; state.joyY = 0; }
    else {
      const scaled = (m - dead) / (1 - dead);
      state.joyX = (dx / maxR) / m * scaled;
      state.joyY = (dy / maxR) / m * scaled;
    }
  }
  joyZone.addEventListener("pointerdown", (e) => {
    if (joyActive) return;
    e.stopPropagation();
    e.preventDefault();
    initAudio();
    joyActive = true;
    joyId = e.pointerId;
    joyOriginX = e.clientX;
    joyOriginY = e.clientY;
    updateJoystick(e.clientX, e.clientY);
  });
  function endJoystick(e) {
    if (e && e.pointerId !== undefined && e.pointerId !== joyId) return;
    joyActive = false;
    joyId = null;
    joyKnob.style.transform = "translate(0px, 0px)";
    state.joyX = 0;
    state.joyY = 0;
  }

  // Toast helper
  let toastTimer = null;
  const toastEl = document.getElementById("toast");
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2600);
  }

  // Actions
  function uiBlocking() {
    if (window._ssPaused) return true;
    const mm = document.getElementById("ss-main-menu");
    return !!(mm && !mm.classList.contains("hidden") && mm.style.display !== "none");
  }
  function doJump() {
    if (uiBlocking()) return;
    if (isSitting) { toggleSit(); return; }
    if (state.grounded) {
      if (jumpCharge >= 0) return;
      jumpCharge = 0.10; // jongkok ancang-ancang dulu
      return;
    }
    if (airJumps === 0) {
      // Lompat ganda dengan salto belakang
      airJumps = 1;
      state.velY = 6.6;
      act.kind = "flip"; act.t = 0; act.dur = 0.68;
      spawnRing(0xffd98a, 1.8, 0.35, 0.1);
      spawnBurst(player.position.x, player.position.y + 0.2, player.position.z, 0xffe9b8, 20, 2.6, 0.5, 3, 0.4);
      sfxJump();
    } else if (!gliding) {
      gliding = true; // meluncur seperti pakai sayap angin
      showToast("🪽 Meluncur!");
      sfxDash();
    } else {
      gliding = false;
    }
  }
  function doAttack() {
    if (isSitting || uiBlocking()) return;
    // Kombo 3 pukulan: kanan, kiri, putaran penuh
    act.combo = act.comboWindow > 0 ? (act.combo + 1) % 3 : 0;
    act.comboWindow = 0.85;
    act.kind = "atk" + act.combo;
    act.t = 0;
    act.dur = act.combo === 2 ? 0.52 : 0.38;
    state.slashTimer = 0.24;
    const cols = [0xffd98a, 0xffa940, 0xff6b4a];
    spawnSlashArc(cols[act.combo], act.combo);
    const fx = player.position.x + Math.sin(player.rotation.y) * 1.15;
    const fz = player.position.z + Math.cos(player.rotation.y) * 1.15;
    spawnBurst(fx, player.position.y + 0.95, fz, cols[act.combo], act.combo === 2 ? 34 : 18, 3.4, 0.45, 4, 0.8);
    if (act.combo === 2) {
      spawnRing(0xffa940, 2.6, 0.4, 0.18);
      camShake = Math.min(0.3, camShake + 0.08);
    }
    // Lunge kecil ke depan supaya pukulan terasa berbobot
    velX += Math.sin(player.rotation.y) * (act.combo === 2 ? 3.4 : 2.2);
    velZ += Math.cos(player.rotation.y) * (act.combo === 2 ? 3.4 : 2.2);
    sfxSlash();
  }
  function doEvade() {
    if (isSitting || uiBlocking()) return;
    if (state.cdEvade > 0 || state.stamina < 20) return;
    state.stamina -= 20;
    state.cdEvade = 0.9;
    state.dashTimer = 0.30;
    act.kind = "dash"; act.t = 0; act.dur = 0.34;
    spawnRing(0x9fe8ff, 1.7, 0.3, 0.15);
    spawnBurst(player.position.x, player.position.y + 0.5, player.position.z, 0xbfefff, 16, 2.4, 0.4, 1, 0.4);
    sfxDash();
  }
  function doSkill() {
    if (isSitting || uiBlocking()) return;
    if (state.cdSkill > 0) return;
    state.cdSkill = 3.0;
    act.kind = "skill"; act.t = 0; act.dur = 0.62;
    bombDelay = 0.24; // tangan mengayun dulu, baru bom lepas
    // Klee melompat kecil mundur saat melempar, seperti di Genshin
    if (state.grounded) { state.velY = 3.4; state.grounded = false; }
    velX -= Math.sin(player.rotation.y) * 1.6;
    velZ -= Math.cos(player.rotation.y) * 1.6;
    spawnBurst(player.position.x, player.position.y + 0.3, player.position.z, 0xffc94d, 18, 2.2, 0.5, 3, 1.4);
    sfxDash();
    showToast("💣 Jumpy Dumpty!");
  }
  function doUlt() {
    if (isSitting || uiBlocking()) return;
    if (state.cdUlt > 0) return;
    state.cdUlt = 6.0;
    act.kind = "ult"; act.t = 0; act.dur = 1.15;
    ultRain = 2.6; // hujan kembang api di sekitar Klee
    spawnRing(0xffa940, 6.4, 0.8, 0.25);
    spawnRing(0xffe066, 4.6, 0.65, 0.5);
    spawnBurst(player.position.x, player.position.y + 1.0, player.position.z, 0xffa940, 70, 5.5, 0.9, 5, 3.2);
    spawnBurst(player.position.x, player.position.y + 1.0, player.position.z, 0xff8fb3, 40, 4.2, 1.0, 4, 2.6);
    if (state.grounded) { state.velY = 5.2; state.grounded = false; }
    camShake = Math.min(0.4, camShake + 0.16);
    sfxUlt();
    showToast("🎆 Sparks 'n' Splash!");
  }

  document.getElementById("btn-atk").addEventListener("pointerdown", (e) => { e.stopPropagation(); initAudio(); doAttack(); });
  document.getElementById("btn-evade").addEventListener("pointerdown", (e) => { e.stopPropagation(); initAudio(); doEvade(); });
  document.getElementById("btn-skill").addEventListener("pointerdown", (e) => { e.stopPropagation(); initAudio(); doSkill(); });
  document.getElementById("btn-ult").addEventListener("pointerdown", (e) => { e.stopPropagation(); initAudio(); doUlt(); });
  document.getElementById("btn-jump").addEventListener("pointerdown", (e) => { e.stopPropagation(); initAudio(); doJump(); });

  // Utility buttons
  // ------------------------------------------------------------------
  // Siklus waktu 24 jam: fajar, pagi terbit, siang, sore, senja,
  // magrib, malam. Warna langit/cahaya/air diinterpolasi halus antar
  // keyframe; matahari bergerak timur->barat, malam diganti bulan.
  // 1 jam game = 45 detik nyata (sehari penuh 18 menit).
  // ------------------------------------------------------------------
  const DAY_KEYS = [
    // jam, fog, skyTint, sunCol, sunInt, hemiSky, hemiGnd, hemiInt, shallow, deep, skyMid, glow, exposure, gelap(0-1)
    [0.0,  0x132242, 0x263f70, 0x99c6ff, 0.58, 0x4a6db5, 0x1a263a, 0.44, 0x18566e, 0x081e36, 0x122347, 0xffca57, 0.92, 1],
    [4.5,  0x16264a, 0x2c4476, 0x99c6ff, 0.55, 0x4a6db5, 0x1c2a40, 0.44, 0x1a5a72, 0x0a2238, 0x16294e, 0xffca57, 0.92, 1],
    [5.5,  0x5a5a8a, 0x8a7ab0, 0xffb38a, 0.55, 0x8a8ac9, 0x3a3a52, 0.46, 0x2d7a8e, 0x123a52, 0x5a5a9e, 0xffc26b, 0.94, 0.55],
    [6.5,  0xf2b183, 0xffc9a3, 0xffa95e, 1.05, 0xffc9a3, 0x5e5240, 0.56, 0x35b3b8, 0x14607e, 0xf2a56b, 0xffc26b, 0.99, 0.12],
    [8.0,  0x9fd4f7, 0xffffff, 0xffe7b8, 1.12, 0x8fd0ff, 0x6fae4e, 0.66, 0x22c8c4, 0x0b5f87, 0x4ea6f5, 0xffcf63, 1.02, 0],
    [12.0, 0x9fd4f7, 0xffffff, 0xfff3d0, 1.18, 0x8fd0ff, 0x74b554, 0.68, 0x26d0c8, 0x0c648e, 0x55aef7, 0xffcf63, 1.03, 0],
    [16.0, 0xa8d8f2, 0xfff2dd, 0xffe0a8, 1.10, 0x93c8f2, 0x6a9a4e, 0.63, 0x22c0bc, 0x0d5a80, 0x6ab0e8, 0xffcf63, 1.01, 0],
    [17.5, 0xf0a878, 0xffbe8f, 0xff9b4a, 1.15, 0xffb58a, 0x5e4a3e, 0.56, 0x2d9fa8, 0x123e5e, 0xd96159, 0xffb740, 0.99, 0.08],
    [18.5, 0xe68d6a, 0xff9e70, 0xff7e3e, 0.85, 0xf09a7a, 0x4f3d42, 0.50, 0x2a8a96, 0x103652, 0xb04a5e, 0xffb740, 0.96, 0.35],
    [19.5, 0x3a3f6e, 0x4a4f8a, 0x9ab8e8, 0.55, 0x5e6eb5, 0x26304a, 0.46, 0x1e627a, 0x0c2a42, 0x2c3a6e, 0xffca57, 0.93, 0.8],
    [21.0, 0x132242, 0x263f70, 0x99c6ff, 0.58, 0x4a6db5, 0x1a263a, 0.44, 0x18566e, 0x081e36, 0x122347, 0xffca57, 0.92, 1],
    [24.0, 0x132242, 0x263f70, 0x99c6ff, 0.58, 0x4a6db5, 0x1a263a, 0.44, 0x18566e, 0x081e36, 0x122347, 0xffca57, 0.92, 1]
  ];
  let gameHour = 9.0; // mulai pagi cerah
  const _cA = new THREE.Color(), _cB = new THREE.Color();
  function lerpHex(a, b, t, target) {
    _cA.setHex(a); _cB.setHex(b);
    target.copy(_cA).lerp(_cB, t);
    return target;
  }
  function phaseName(h) {
    if (h < 4.5 || h >= 21) return ["Malam", "🌙"];
    if (h < 6) return ["Fajar", "🌄"];
    if (h < 8) return ["Pagi Terbit", "🌅"];
    if (h < 11) return ["Pagi", "🌤️"];
    if (h < 15) return ["Siang", "☀️"];
    if (h < 17.5) return ["Sore", "🌤️"];
    if (h < 18.75) return ["Senja", "🌇"];
    return ["Magrib", "🌆"];
  }
  const _curTime = { sunInt: 1.12, skyMid: 0x4ea6f5, darkness: 0 };
  function applyClock() {
    const h = gameHour;
    let i = 0;
    while (i < DAY_KEYS.length - 2 && DAY_KEYS[i + 1][0] <= h) i++;
    const A = DAY_KEYS[i], B = DAY_KEYS[i + 1];
    const t = Math.min(1, Math.max(0, (h - A[0]) / (B[0] - A[0])));
    const L = function (idx) { return A[idx] + (B[idx] - A[idx]) * t; };
    lerpHex(A[1], B[1], t, scene.fog.color);
    if (!weatherPresets[weatherIdx].skyTint) lerpHex(A[2], B[2], t, skyMat.color);
    lerpHex(A[3], B[3], t, sunLight.color);
    _curTime.sunInt = L(4);
    sunLight.intensity = _curTime.sunInt * weatherPresets[weatherIdx].sunMul;
    lerpHex(A[5], B[5], t, hemiLight.color);
    lerpHex(A[6], B[6], t, hemiLight.groundColor);
    hemiLight.intensity = L(7);
    lerpHex(A[8], B[8], t, waterUniforms.uShallow.value);
    lerpHex(A[9], B[9], t, waterUniforms.uDeep.value);
    _curTime.skyMid = lerpHex(A[10], B[10], t, waterUniforms.uSkyColor.value).getHex();
    lerpHex(A[3], B[3], t, waterUniforms.uSunColor.value);
    const glow = lerpHex(A[11], B[11], t, _cA).getHex();
    windowMats.forEach((m) => {
      if (m.emissive) { m.emissive.setHex(glow); m.emissiveIntensity = 0.18 + _curTime.darkness * 0.85; }
    });
    renderer.toneMappingExposure = L(12);
    _curTime.darkness = L(13);
    // Lintasan matahari: terbit di timur (laut, +X), terbenam di barat (-X)
    const dayT = (h - 6) / 12; // 0 saat 06.00, 1 saat 18.00
    if (dayT > -0.08 && dayT < 1.08) {
      const ang = Math.PI * Math.min(1, Math.max(0, dayT));
      _activeSunOffset.set(Math.cos(ang) * 46, 6 + Math.sin(ang) * 36, 18);
    } else {
      _activeSunOffset.set(-18, 34, -22); // cahaya bulan
    }
    starField.visible = _curTime.darkness > 0.25;
    starMat.opacity = 0.85 * Math.min(1, _curTime.darkness);
    timeIdx = _curTime.darkness > 0.6 ? 2 : (h > 16.5 && h < 19.5 ? 1 : 0);
    // Jam di HUD
    const hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
    const ph = phaseName(h);
    const iconEl = window._hkTimeIcon || (window._hkTimeIcon = document.getElementById("time-icon"));
    const labelEl = window._hkTimeLabel || (window._hkTimeLabel = document.getElementById("time-label"));
    if (iconEl) iconEl.textContent = ph[1];
    if (labelEl) labelEl.textContent = ph[0] + " " + String(hh).padStart(2, "0") + ":" + String(mm).padStart(2, "0");
    if (typeof grassUniforms !== "undefined") {
      grassUniforms.uFogColor.value.copy(scene.fog.color);
      grassUniforms.uFogDensity.value = scene.fog.density;
    }
  }
  window._hkSetHour = function (h) { gameHour = ((h % 24) + 24) % 24; applyClock(); };
  (function restoreProgress() {
    if (_save.cottage) {
      state.visitedCottage = true;
      const q = document.getElementById("q1"); if (q) q.classList.add("quest-done");
    }
    if (_save.shrine) {
      state.visitedShrine = true;
      const q = document.getElementById("q2"); if (q) q.classList.add("quest-done");
    }
    if (_save.chest) chestOpened = true;
    if (_save.northChest) northChestOpened = true;
  })();
  window._ssToast = showToast;
  window._hkState = state;
  window._hkScene = scene;
  window._hkTerrain = getTerrainHeight;
  window._hkStats = function () {
    let meshes = 0; scene.traverse(function (o) { if (o.isMesh) meshes++; });
    return { colliders: circleColliders.length, meshes: meshes,
      drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
      sitSpots: sitSpots.length, mapAnim: mapLifeAnim.length };
  };
  function applyTimePreset(idx) {
    // Kompatibilitas: 0=Siang, 1=Senja, 2=Malam -> lompat jamnya
    gameHour = [12, 17.75, 21.5][idx] || 12;
    applyClock();
    applyWeatherState();
  }
  function applyWeatherState() {
    const wp = weatherPresets[weatherIdx];
    const tp = timePresets[timeIdx];
    const baseFog = (currentDim === "neon") ? 0.0062 : (currentDim === "park" ? 0.0038 : (currentDim === "town" ? 0.0032 : 0.0027));
    scene.fog.density = baseFog * wp.fogMul;
    const baseSun = (currentDim === "neon") ? 1.25 : _curTime.sunInt;
    sunLight.intensity = baseSun * wp.sunMul;
    if (wp.skyTint && currentDim !== "neon") {
      skyMat.color.setHex(wp.skyTint);
    }
    rainLines.visible = (weatherIdx === 2);
    if (typeof grassUniforms !== 'undefined') {
      grassUniforms.wind.value = (weatherIdx === 2) ? 1.35 : ((weatherIdx === 1) ? 0.35 : 0.65);
      grassUniforms.uFogColor.value.copy(scene.fog.color);
      grassUniforms.uFogDensity.value = scene.fog.density;
    }
    if (typeof waterUniforms !== 'undefined') {
      if (wp.skyTint) waterUniforms.uSkyColor.value.setHex(wp.skyTint);
      else waterUniforms.uSkyColor.value.setHex(_curTime.skyMid);
    }
    document.getElementById("weather-icon").textContent = wp.icon;
    document.getElementById("weather-label").textContent = wp.name;
  }
  document.getElementById("btn-weather").addEventListener("click", (e) => {
    e.stopPropagation();
    initAudio();
    weatherIdx = (weatherIdx + 1) % weatherPresets.length;
    applyWeatherState();
    sfxChime();
    showToast("Cuaca: " + weatherPresets[weatherIdx].name);
  });
  document.getElementById("btn-time").addEventListener("click", (e) => {
    e.stopPropagation();
    initAudio();
    const stops = [6.5, 12, 17.75, 21.5];
    const next = stops.find((st) => st > gameHour + 0.05);
    gameHour = next !== undefined ? next : stops[0];
    applyClock();
    showToast("Waktu: " + phaseName(gameHour)[0]);
  });
  if (btnGfx) btnGfx.addEventListener("click", (e) => {
    e.stopPropagation();
    highGfx = !highGfx;
    renderer.setPixelRatio(highGfx ? Math.min(window.devicePixelRatio || 1, 2) : Math.min(window.devicePixelRatio || 1, 1.25));
    renderer.shadowMap.enabled = highGfx ? true : true;
    grassMesh.visible = true;
    if (gfxLabel) gfxLabel.textContent = highGfx ? "HD Tinggi" : "G88 Ringan";
    showToast(highGfx ? "Mode HD Tinggi aktif" : "Mode Helio G88 Ringan aktif");
  });
  document.getElementById("btn-cam").addEventListener("click", (e) => {
    e.stopPropagation();
    camTargetYaw = player.rotation.y + Math.PI;
    camTargetPitch = 0.28;
    camTargetDist = (container.clientWidth < container.clientHeight) ? 6.4 : 5.2;
    showToast("Kamera direset");
  });
  const _btnMuteEl = document.getElementById("btn-mute"); if (_btnMuteEl) _btnMuteEl.addEventListener("click", (e) => {
    e.stopPropagation();
    initAudio();
    muted = !muted;
    if (oceanGain) oceanGain.gain.value = muted ? 0 : 0.08;
    const _ia = document.getElementById("icon-audio"); if (_ia) _ia.style.opacity = muted ? "0.4" : "1";
    showToast(muted ? "Audio dimatikan" : "Audio aktif");
  });

  // ------------------------------------------------------------------
  // 13. Minimap Renderer
  // ------------------------------------------------------------------
  const miniCanvas = document.getElementById("minimap");
  const miniCtx = miniCanvas.getContext("2d");
  function drawMinimap() {
    const w = miniCanvas.width, h = miniCanvas.height;
    miniCtx.clearRect(0, 0, w, h);
    miniCtx.fillStyle = "#5cb860";
    miniCtx.fillRect(0, 0, w, h);
    const scale = 2.0;
    const cx = w / 2, cy = h / 2;
    const px = player.position.x, pz = player.position.z;

    if (currentDim === "town") {
      // Town boulevard background
      miniCtx.fillStyle = "#6ec256";
      miniCtx.fillRect(0, 0, w, h);
      // Roads
      miniCtx.fillStyle = "#4b5362";
      miniCtx.fillRect(cx + (-4.2 - px) * scale, cy + (-62 - pz) * scale, 8.4 * scale, 102 * scale);
      miniCtx.fillRect(cx + (-33 - px) * scale, cy + (-34.6 - pz) * scale, 66 * scale, 5.2 * scale);
      // 6 Residential Blocks (24 houses)
      miniCtx.fillStyle = "#e3c8a8";
      townBlocks.forEach(function (blk) {
        miniCtx.fillRect(cx + (blk.x - 12 - px) * scale, cy + (blk.z - 12 - pz) * scale, 24 * scale, 24 * scale);
      });
      // Central Plaza + Fountain
      miniCtx.fillStyle = "#ede6d6";
      miniCtx.beginPath(); miniCtx.arc(cx + (0 - px) * scale, cy + (0 - pz) * scale, 10.6 * scale, 0, Math.PI * 2); miniCtx.fill();
      miniCtx.fillStyle = "#45d7f5";
      miniCtx.beginPath(); miniCtx.arc(cx + (0 - px) * scale, cy + (0 - pz) * scale, 2.5 * scale, 0, Math.PI * 2); miniCtx.fill();
      // Return Portal icon (to Sunny Shore)
      miniCtx.fillStyle = "#4ef0d0";
      miniCtx.beginPath(); miniCtx.arc(cx + (townPortalPos.x - px) * scale, cy + (townPortalPos.z - pz) * scale, 3.8, 0, Math.PI * 2); miniCtx.fill();
      // North Portal icon (to Neon Skyline!)
      miniCtx.fillStyle = "#38bdf8";
      miniCtx.beginPath(); miniCtx.arc(cx + (townToNeonPortalPos.x - px) * scale, cy + (townToNeonPortalPos.z - pz) * scale, 4.2, 0, Math.PI * 2); miniCtx.fill();
    } else if (currentDim === "neon") {
      miniCtx.fillStyle = "#1e293b";
      miniCtx.fillRect(0, 0, w, h);
      // City skyline block
      miniCtx.fillStyle = "#38bdf8";
      miniCtx.fillRect(cx + (-34 - px) * scale, cy + (-46 - pz) * scale, 68 * scale, 44 * scale);
      // Promenade
      miniCtx.fillStyle = "#475569";
      miniCtx.fillRect(cx + (-5.4 - px) * scale, cy + (8 - pz) * scale, 10.8 * scale, 28 * scale);
      // Sky Plaza
      miniCtx.fillStyle = "#67e8f9";
      miniCtx.beginPath(); miniCtx.arc(cx + (0 - px) * scale, cy + (11 - pz) * scale, 10 * scale, 0, Math.PI * 2); miniCtx.fill();
      // Return Portal (to Sakura Hills)
      miniCtx.fillStyle = "#ffb3d9";
      miniCtx.beginPath(); miniCtx.arc(cx + (neonReturnPortalPos.x - px) * scale, cy + (neonReturnPortalPos.z - pz) * scale, 4.0, 0, Math.PI * 2); miniCtx.fill();
    } else {
      // Ocean band
      miniCtx.fillStyle = "#3bc5c7";
      miniCtx.beginPath();
      for (let i = 0; i <= 16; i++) {
        const gz = pz - 28 + i * 3.5;
        const sx = shorelineX(gz);
        const mx = cx + (sx - px) * scale;
        const my = cy + (gz - pz) * scale;
        if (i === 0) miniCtx.moveTo(mx, my);
        else miniCtx.lineTo(mx, my);
      }
      miniCtx.lineTo(w, h); miniCtx.lineTo(w, 0);
      miniCtx.closePath(); miniCtx.fill();
      // Expanded railway loop line on minimap
      miniCtx.strokeStyle = "rgba(120, 88, 60, 0.72)";
      miniCtx.lineWidth = 1.6;
      miniCtx.beginPath();
      for (let i = 0; i < railSamples.length; i += 4) {
        const rs = railSamples[i];
        const rx = cx + (rs.x - px) * scale;
        const ry = cy + (rs.z - pz) * scale;
        if (i === 0) miniCtx.moveTo(rx, ry);
        else miniCtx.lineTo(rx, ry);
      }
      miniCtx.closePath(); miniCtx.stroke();

      // Cottage icon
      const cox = cx + (cottage.x - px) * scale;
      const coz = cy + (cottage.z - pz) * scale;
      miniCtx.fillStyle = "#8a5a3c";
      miniCtx.fillRect(cox - 5, coz - 4, 10, 8);

      // Shrine icon
      const shx = cx + (shrinePos.x - px) * scale;
      const shz = cy + (shrinePos.z - pz) * scale;
      miniCtx.fillStyle = "#70f2ff";
      miniCtx.beginPath();
      miniCtx.moveTo(shx, shz - 5);
      miniCtx.lineTo(shx + 4, shz);
      miniCtx.lineTo(shx, shz + 5);
      miniCtx.lineTo(shx - 4, shz);
      miniCtx.closePath(); miniCtx.fill();

      // Windmill icon
      const wmx = cx + (windmillPos.x - px) * scale;
      const wmz = cy + (windmillPos.z - pz) * scale;
      miniCtx.fillStyle = "#e8d8ba";
      miniCtx.beginPath(); miniCtx.arc(wmx, wmz, 4, 0, Math.PI * 2); miniCtx.fill();
      // Ocean island icon
      const isx = cx + (islandPos.x - px) * scale;
      const isz = cy + (islandPos.z - pz) * scale;
      miniCtx.fillStyle = "#76c957";
      miniCtx.beginPath(); miniCtx.arc(isx, isz, 6, 0, Math.PI * 2); miniCtx.fill();
      // Portal to Sakura Hills Dimension!
      const ptx = cx + (beachPortalPos.x - px) * scale;
      const ptz = cy + (beachPortalPos.z - pz) * scale;
      miniCtx.fillStyle = "#a78bfa";
      miniCtx.beginPath(); miniCtx.arc(ptx, ptz, 4.5, 0, Math.PI * 2); miniCtx.fill();
      // Market Stall
      const mkx = cx + (marketPos.x - px) * scale;
      const mkz = cy + (marketPos.z - pz) * scale;
      miniCtx.fillStyle = "#e35f52";
      miniCtx.fillRect(mkx - 3.5, mkz - 2.5, 7, 5);
      // Wishing Well
      const wlx = cx + (wellPos.x - px) * scale;
      const wlz = cy + (wellPos.z - pz) * scale;
      miniCtx.fillStyle = "#45d0e6";
      miniCtx.beginPath(); miniCtx.arc(wlx, wlz, 3, 0, Math.PI * 2); miniCtx.fill();
      // Campfire dot
      const cpx = cx + (campPos.x - px) * scale;
      const cpz = cy + (campPos.z - pz) * scale;
      miniCtx.fillStyle = "#ff9933";
      miniCtx.beginPath(); miniCtx.arc(cpx, cpz, 3.2, 0, Math.PI * 2); miniCtx.fill();
      // Sakura hill accent
      const skx = cx + (-23.0 - px) * scale;
      const skz = cy + (-22.0 - pz) * scale;
      miniCtx.fillStyle = "#ffadc7";
      miniCtx.beginPath(); miniCtx.arc(skx, skz, 5, 0, Math.PI * 2); miniCtx.fill();
      // Chest icon
      if (!chestOpened) {
        const chx = cx + (chestPos.x - px) * scale;
        const chz = cy + (chestPos.z - pz) * scale;
        miniCtx.fillStyle = "#ffd94a";
        miniCtx.fillRect(chx - 2.5, chz - 2.5, 5, 5);
      }
    }

    // Player arrow
    miniCtx.save();
    miniCtx.translate(cx, cy);
    miniCtx.rotate(-player.rotation.y + Math.PI);
    miniCtx.fillStyle = "#ffffff";
    miniCtx.beginPath();
    miniCtx.moveTo(0, -6);
    miniCtx.lineTo(4.5, 4.5);
    miniCtx.lineTo(0, 2);
    miniCtx.lineTo(-4.5, 4.5);
    miniCtx.closePath();
    miniCtx.fill();
    miniCtx.restore();
  }

  // ------------------------------------------------------------------
  // 14. Resize & Main Loop
  // ------------------------------------------------------------------
  function onResize() {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    const isPortrait = h > w * 1.1;
    camera.fov = isPortrait ? 58 : 50;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    if (isPortrait && camTargetDist < 6.0) camTargetDist = 6.4;
  }
  window.addEventListener("resize", onResize);

  const cdEvadeEl = document.getElementById("cd-evade");
  const cdSkillEl = document.getElementById("cd-skill");
  const cdUltEl = document.getElementById("cd-ult");
  const btnEvadeEl = document.getElementById("btn-evade");
  const btnSkillEl = document.getElementById("btn-skill");
  const btnUltEl = document.getElementById("btn-ult");
  const spBarEl = document.getElementById("sp-bar");

  let rafId = null;
  let lastT = performance.now();

  function tick(now) {
    rafId = requestAnimationFrame(tick);
    const dt = window._ssPaused ? 0 : (Math.min(0.05, Math.max(0, (now - lastT) / 1000)) || 0);
    gameHour = (gameHour + dt / 45) % 24; // 1 jam game = 45 detik
    applyClock();
    lastT = now;
    const elapsed = now * 0.001;

    // Shaders & world animation
    skyUniforms.uTime.value = elapsed;
    waterUniforms.uTime.value = elapsed;
    grassUniforms.uTime.value = elapsed;
    crystal.rotation.y = elapsed * 1.4;
    crystal.position.y = 2.6 + Math.sin(elapsed * 2.2) * 0.22;
    ringHalo.rotation.z = -elapsed * 0.9;
    motes.position.y = Math.sin(elapsed * 0.55) * 0.35;
    motes.position.x = Math.cos(elapsed * 0.32) * 0.55;
    if (windmillBlades) windmillBlades.rotation.z = -elapsed * 0.55;
    for (let i = 0; i < seagulls.length; i++) {
      const b = seagulls[i];
      const u = b.userData;
      const a = elapsed * u.spd + u.phase;
      const nx = u.cx + Math.cos(a) * u.r;
      const nz = u.cz + Math.sin(a) * u.r;
      b.position.set(nx, u.h + Math.sin(a * 2.0) * 0.55, nz);
      b.rotation.y = -a;
      const flap = Math.sin(elapsed * 6.5 + u.phase) * 0.42;
      u.wL.rotation.z = flap;
      u.wR.rotation.z = -flap;
    }
    const pArr = sakuraPetals.geometry.attributes.position.array;
    for (let i = 0; i < pArr.length; i += 3) {
      pArr[i] += dt * 0.45;
      pArr[i + 1] -= dt * 0.72;
      if (pArr[i + 1] < 0.8) {
        pArr[i + 1] = 8.5 + (i % 3);
        pArr[i] = -28 + ((i * 7.3) % 18);
      }
    }
    sakuraPetals.geometry.attributes.position.needsUpdate = true;
    if (campFlameA && campFlameB) {
      const flick = 0.88 + Math.sin(elapsed * 14) * 0.14 + Math.cos(elapsed * 21) * 0.08;
      campFlameA.scale.set(1, flick, 1);
      campFlameB.scale.set(1, 0.82 + Math.cos(elapsed * 17) * 0.18, 1);
      if (campLight) campLight.intensity = 1.15 + Math.sin(elapsed * 15) * 0.25;
    }

    // Movement input
    let ix = state.joyX;
    let iy = state.joyY;
    if (keys["KeyA"] || keys["ArrowLeft"]) ix -= 1;
    if (keys["KeyD"] || keys["ArrowRight"]) ix += 1;
    if (keys["KeyW"] || keys["ArrowUp"]) iy -= 1;
    if (keys["KeyS"] || keys["ArrowDown"]) iy += 1;
    const mag = Math.hypot(ix, iy);
    if (mag > 0.001) { ix /= mag; iy /= mag; }
    const magClamped = Math.min(1, mag);

    // Kecepatan target ala Genshin: jalan pelan -> lari, dash = sprint
    const speed = state.dashTimer > 0 ? 10.5 : (magClamped < 0.55
      ? 1.5 + 2.6 * magClamped
      : 2.93 + 3.1 * (magClamped - 0.55) / 0.45);
    const fwdX = -Math.sin(state.camYaw);
    const fwdZ = -Math.cos(state.camYaw);
    const rightX = Math.cos(state.camYaw);
    const rightZ = -Math.sin(state.camYaw);

    let tx = 0, tz = 0;
    if (!isSitting && (mag > 0.08 || state.dashTimer > 0)) {
      if (mag > 0.08) {
        tx = (fwdX * -iy + rightX * ix) * speed;
        tz = (fwdZ * -iy + rightZ * ix) * speed;
      } else {
        // Dash tanpa input: meluncur ke arah hadap
        tx = Math.sin(player.rotation.y) * speed;
        tz = Math.cos(player.rotation.y) * speed;
      }
    }
    // Akselerasi cepat tapi tidak instan; berhenti dengan selip pendek.
    // Di udara kontrol lebih lemah (momentum terjaga) seperti Genshin.
    const accel = state.dashTimer > 0 ? 14 : (!state.grounded ? 3.2 : (mag > 0.08 ? 9.5 : 7.5));
    const blend = 1 - Math.exp(-accel * dt);
    velX += (tx - velX) * blend;
    velZ += (tz - velZ) * blend;
    if (Math.hypot(velX, velZ) < 0.02 && mag <= 0.08) { velX = 0; velZ = 0; }
    actualSpeed = Math.hypot(velX, velZ);
    const mx = velX, mz = velZ;

    if (!isSitting && actualSpeed > 0.01) {
      let nextX, nextZ, blocked = false;
      if (currentDim === "park") {
        nextX = Math.max(-32, Math.min(32, player.position.x + mx * dt));
        nextZ = Math.max(-32, Math.min(32, player.position.z + mz * dt));
      } else if (currentDim === "town") {
        nextX = Math.max(-33, Math.min(33, player.position.x + mx * dt));
        nextZ = Math.max(-59, Math.min(34, player.position.z + mz * dt));
        for (let i = 0; i < townCircleColliders.length; i++) {
          const c = townCircleColliders[i];
          if (Math.hypot(nextX - c.x, nextZ - c.z) < c.r) { blocked = true; break; }
        }
        if (!blocked) {
          for (let i = 0; i < townBoxes.length; i++) {
            const b = townBoxes[i];
            if (nextX >= b.xMin && nextX <= b.xMax && nextZ >= b.zMin && nextZ <= b.zMax) { blocked = true; break; }
          }
        }
      } else {
        nextX = Math.max(-118, Math.min(28, player.position.x + mx * dt));
      nextZ = Math.max(-135, Math.min(132, player.position.z + mz * dt));
        const dxC = nextX - cottage.x, dzC = nextZ - cottage.z;
        blocked = Math.abs(dxC) < 4.25 && Math.abs(dzC) < 3.35;
        const onPierXZ = pierBounds && nextX >= pierBounds.xMin && nextX <= pierBounds.xMax &&
                         nextZ >= pierBounds.zMin && nextZ <= pierBounds.zMax;
        const onLHBridge = nextX >= lighthouseBridge.xMin && nextX <= lighthouseBridge.xMax &&
                           nextZ >= lighthouseBridge.zMin && nextZ <= lighthouseBridge.zMax;
        const onLHIsland = Math.hypot(nextX - lighthousePos.x, nextZ - lighthousePos.z) < 6.5;
        if (!blocked && !onPierXZ && !onLHBridge && !onLHIsland && nextX > shorelineX(nextZ) + 2.8) blocked = true;
        if (!blocked) {
          for (let i = 0; i < circleColliders.length; i++) {
            const c = circleColliders[i];
            if (Math.hypot(nextX - c.x, nextZ - c.z) < c.r) { blocked = true; break; }
          }
        }
        if (!blocked) {
          for (let i = 0; i < fenceBoxes.length; i++) {
            const b = fenceBoxes[i];
            if (nextX >= b.xMin && nextX <= b.xMax && nextZ >= b.zMin && nextZ <= b.zMax) { blocked = true; break; }
          }
        }
        // Bukit solid: lereng lebih curam dari ~46 derajat tidak bisa
        // didaki sambil jalan (coba geser menyamping supaya tetap bisa
        // menyusuri kaki bukit, bukan berhenti total).
        if (!blocked && state.grounded && !onPierXZ && !onLHBridge && !onLHIsland) {
          const curH = getTerrainHeight(player.position.x, player.position.z);
          const tooSteep = (tx, tz) => {
            const step = Math.hypot(tx - player.position.x, tz - player.position.z);
            return step > 0.001 && (getTerrainHeight(tx, tz) - curH) / step > 1.05;
          };
          if (tooSteep(nextX, nextZ)) {
            if (!tooSteep(nextX, player.position.z)) nextZ = player.position.z;
            else if (!tooSteep(player.position.x, nextZ)) nextX = player.position.x;
            else blocked = true;
          }
        }
      }
      if (!blocked) {
        player.position.x = nextX;
        player.position.z = nextZ;
      }
      if (mag > 0.08) {
        const targetYaw = Math.atan2(tx, tz);
        let diff = targetYaw - player.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        // Putar cepat saat diam/pelan, sedikit lebih berat saat sprint
        const turnRate = state.dashTimer > 0 ? 7.5 : 11;
        player.rotation.y += diff * (1 - Math.exp(-turnRate * dt));
      }
    }
    // Kecepatan joystick dihaluskan (smoothMag) untuk memilih klip animasi Klee.
    smoothMag += (mag - smoothMag) * Math.min(1, dt * 8.5);
    if (state.grounded && !wasGrounded) landTimer = 0.30;
    wasGrounded = state.grounded;
    if (landTimer > 0) landTimer -= dt;
    if (waveTimer > 0) waveTimer -= dt;

    // Nearest seat check (shows "Duduk" button when close, "Berdiri" while sitting!)
    if (!isSitting) {
      let best = null, bestD = 2.4;
      for (let i = 0; i < sitSpots.length; i++) {
        const sp = sitSpots[i];
        if (sp.dim !== currentDim) continue;
        const d = Math.hypot(player.position.x - sp.x, player.position.z - sp.z);
        if (d < bestD) { bestD = d; best = sp; }
      }
      nearestSeat = best;
      if (nearestSeat) {
        sitBtn.textContent = "🪑 Duduk";
        sitBtn.classList.add("show");
      } else {
        sitBtn.classList.remove("show");
      }
    } else if (activeSeat) {
      player.position.set(activeSeat.x, activeSeat.y, activeSeat.z);
      player.rotation.y = activeSeat.yaw;
      sitBtn.textContent = "🧍 Berdiri";
      sitBtn.classList.add("show");
    }

    if (sitTransitionTimer > 0) sitTransitionTimer = Math.max(0, sitTransitionTimer - dt);
    else if (sitTransitionTimer < 0) sitTransitionTimer = Math.min(0, sitTransitionTimer + dt);

    if (!window._hkUseGlb) {
      // Karakter cadangan "Ringan"
      const _spd = Math.min(1, smoothMag);
      const _cyc = elapsed * (isSitting ? 1.5 : (_spd > 0.6 ? 11.0 : 7.0));
      if (isSitting) {
        if (legL) legL.rotation.x = -1.35;
        if (legR) legR.rotation.x = -1.35;
        if (armL) armL.rotation.x = -0.35;
        if (armR) armR.rotation.x = -0.35;
      } else {
        if (legL) legL.rotation.x = Math.sin(_cyc) * 0.65 * _spd;
        if (legR) legR.rotation.x = -Math.sin(_cyc) * 0.65 * _spd;
        if (armL) armL.rotation.x = -Math.sin(_cyc) * 0.55 * _spd;
        if (armR) armR.rotation.x = Math.sin(_cyc) * 0.55 * _spd;
      }
      if (head) head.rotation.y = Math.sin(elapsed * 1.4) * 0.08;
    } else if (glbLoaded && kleeMixer) {
      // Animasi Klee dari klee_animasi.glb
      kleeMixer.update(dt);
      // Pulihkan tulang yang tidak dianimasikan klip aktif ke pose
      // istirahat, supaya rotasi prosedural tidak menumpuk & berputar.
      const _animSet = kleeClipBones[kleeCurAnim] || {};
      Object.keys(kleeBones).forEach(function (k) {
        const b = kleeBones[k];
        if (b.userData.restQ && !_animSet[b.name]) b.quaternion.copy(b.userData.restQ);
      });
      const moving = actualSpeed > 0.35;
      const running = actualSpeed > 3.9 || (kleeCurAnim === "Lari" && actualSpeed > 3.3);
      let target = "Idle", once = false, fade = 0.22;
      if (isSitting) {
        target = "Idle"; kleeIdleTime = 0; kleeWasMoving = 0; kleeStopTimer = 0;
      } else if (!state.grounded) {
        target = "Lompat_Senang"; once = true; fade = 0.15; kleeIdleTime = 0;
      } else if (waveTimer > 0 && !moving) {
        target = "Melambai"; once = true; kleeIdleTime = 0;
      } else if (mag <= 0.08 && actualSpeed > 3.2 && kleeWasMoving === 2 && kleeStopTimer <= 0) {
        // Joystick dilepas saat lari kencang: langsung rem satu kaki
        // terangkat (Rem_Lari), jangan turun dulu ke Jalan.
        target = "Rem_Lari"; once = true; fade = 0.14; kleeStopTimer = 0.85; kleeIdleTime = 0;
      } else if (mag <= 0.08 && actualSpeed > 1.4 && actualSpeed <= 3.2 && kleeWasMoving === 1 && kleeStopTimer <= 0) {
        target = "Berhenti"; once = true; fade = 0.16; kleeStopTimer = 0.55; kleeIdleTime = 0;
      } else if (kleeStopTimer > 0 && mag <= 0.08) {
        kleeStopTimer -= dt;
        target = kleeCurAnim; once = true;
        if (kleeStopTimer <= 0) kleeWasMoving = 0;
      } else if (running) {
        target = "Lari"; kleeWasMoving = 2; kleeStopTimer = 0; kleeIdleTime = 0;
      } else if (moving) {
        target = "Jalan"; kleeWasMoving = 1; kleeStopTimer = 0; kleeIdleTime = 0;
      } else if (kleeStopTimer > 0) {
        kleeStopTimer -= dt;
        target = kleeCurAnim; once = true;
        if (kleeStopTimer <= 0) kleeWasMoving = 0;
      } else if (kleeWasMoving === 2 && kleeCurAnim === "Lari") {
        target = "Rem_Lari"; once = true; fade = 0.16; kleeStopTimer = 0.65;
      } else if (kleeWasMoving === 1 && kleeCurAnim === "Jalan") {
        target = "Berhenti"; once = true; fade = 0.18; kleeStopTimer = 0.5;
      } else {
        kleeWasMoving = 0;
        kleeIdleTime += dt;
        target = kleeIdleTime > 14 ? "Idle_Lama" : "Idle";
      }
      playKleeAnim(target, fade, once);
      if (kleeActions.Jalan) kleeActions.Jalan.timeScale = Math.max(0.55, Math.min(1.5, actualSpeed / 2.6));
      if (kleeActions.Lari) kleeActions.Lari.timeScale = Math.max(0.8, Math.min(1.9, actualSpeed / 5.2));

      // --- Pose duduk prosedural di atas klip Idle ---
      // Paha mendatar, betis menggantung berayun, tangan di pangkuan,
      // badan turun sampai pas di dudukan kursi/bangku.
      if (isSitting && activeSeat) lastSeatH = activeSeat.seatH || 0.49;
      const _nowMs = performance.now();
      const _realDt = lastSitMs ? Math.min(0.25, (_nowMs - lastSitMs) / 1000) : dt;
      lastSitMs = _nowMs;
      sitWeight += ((isSitting ? 1 : 0) - sitWeight) * Math.min(1, _realDt * 4.5);
      if (sitWeight < 0.001) sitWeight = isSitting ? sitWeight : 0;
      if (window._hkGlbModel) {
        const drop = Math.max(0.02, 0.60 - lastSeatH);
        window._hkGlbModel.position.y = 0.01 - sitWeight * drop;
        window._hkGlbModel.position.z = 0.34 * sitWeight;
      }
      if (sitWeight > 0.01 && kleeBones.legL) {
        const sw = sitWeight;
        const dangle = Math.sin(elapsed * 2.3) * 0.30 * sw;
        const dangle2 = Math.sin(elapsed * 2.3 + Math.PI) * 0.30 * sw;
        // Paha ke depan mendatar, lutut menekuk, kaki menggantung
        rotateBoneModel(kleeBones.legL, 1, 0, 0, 1.38 * sw);
        rotateBoneModel(kleeBones.legR, 1, 0, 0, 1.38 * sw);
        rotateBoneModel(kleeBones.kneeL, 1, 0, 0, -1.02 * sw + dangle);
        rotateBoneModel(kleeBones.kneeR, 1, 0, 0, -1.02 * sw + dangle2);
        rotateBoneModel(kleeBones.ankleL, 1, 0, 0, -0.20 * sw - dangle * 0.5);
        rotateBoneModel(kleeBones.ankleR, 1, 0, 0, -0.20 * sw - dangle2 * 0.5);
        // Kaki sedikit terbuka rileks
        rotateBoneModel(kleeBones.legL, 0, 0, 1, 0.14 * sw);
        rotateBoneModel(kleeBones.legR, 0, 0, 1, -0.14 * sw);
        // Badan condong santai, kepala menoleh pelan menikmati pemandangan
        rotateBoneModel(kleeBones.spine, 1, 0, 0, 0.10 * sw);
        rotateBoneModel(kleeBones.head, 0, 1, 0, Math.sin(elapsed * 0.45) * 0.38 * sw);
        rotateBoneModel(kleeBones.head, 1, 0, 0, Math.sin(elapsed * 0.9) * 0.05 * sw);
      }

      // --- Ayunan lengan prosedural (anti kaku) ---
      // Amplitudo naik/turun halus saat mulai & berhenti bergerak,
      // jadi tidak ada hentakan di transisi idle <-> jalan <-> lari.
      const expressive = (target === "Melambai" || target === "Lompat_Senang");
      armWeight += ((expressive ? 0 : 1) - armWeight) * Math.min(1, dt * 7);
      const targetAmp = moving ? (running ? 0.98 : 0.52) * Math.min(1, 0.35 + smoothMag) : 0;
      armAmp += (targetAmp - armAmp) * Math.min(1, dt * (moving ? 5.5 : 4.0));
      if (armAmp > 0.005) armPhase += dt * (running ? 10.6 : 7.4) * (0.65 + 0.35 * Math.min(1, smoothMag));
      const w = armWeight * (1 - sitWeight * 0.85);
      if (w > 0.01 && kleeBones.armL) {
        const swing = Math.sin(armPhase);
        const breathe = Math.sin(elapsed * 1.55);
        const idleSway = Math.sin(elapsed * 1.25) * 0.045 * (1 - Math.min(1, armAmp * 2));
        // Ayunan maju-mundur berlawanan arah langkah (sumbu X karakter;
        // sudut positif = lengan ke belakang)
        rotateBoneModel(kleeBones.armL, 1, 0, 0, (swing * armAmp + idleSway) * w);
        rotateBoneModel(kleeBones.armR, 1, 0, 0, (-swing * armAmp - idleSway) * w);
        // Lengan sedikit menjauh dari badan + ikut napas saat idle
        const relax = (0.10 + breathe * 0.022 * (1 - Math.min(1, armAmp * 2))) * w;
        rotateBoneModel(kleeBones.armL, 0, 0, 1, relax);
        rotateBoneModel(kleeBones.armR, 0, 0, 1, -relax);
        // Siku selalu tertekuk rileks; makin tertekuk saat lengan
        // mengayun ke depan dan saat berlari (tidak lurus tegang)
        const bendL = 0.24 + armAmp * 0.38 + Math.max(0, -swing) * armAmp * 0.45 + breathe * 0.03;
        const bendR = 0.24 + armAmp * 0.38 + Math.max(0, swing) * armAmp * 0.45 + breathe * 0.03;
        rotateBoneModel(kleeBones.elbowL, 1, 0, 0, -bendL * w);
        rotateBoneModel(kleeBones.elbowR, 1, 0, 0, -bendR * w);
        // Pergelangan mengikuti ayunan dengan jeda fase (lemas alami)
        rotateBoneModel(kleeBones.wristL, 1, 0, 0, Math.sin(armPhase - 0.8) * armAmp * 0.38 * w);
        rotateBoneModel(kleeBones.wristR, 1, 0, 0, -Math.sin(armPhase - 0.8) * armAmp * 0.38 * w);
        // Bahu ikut berputar sedikit berlawanan pinggul + napas dada
        rotateBoneModel(kleeBones.shoulderL, 0, 1, 0, swing * armAmp * 0.16 * w);
        rotateBoneModel(kleeBones.shoulderR, 0, 1, 0, swing * armAmp * 0.16 * w);
        rotateBoneModel(kleeBones.chest, 1, 0, 0, breathe * 0.018 * (1 - Math.min(1, armAmp * 2)) * w);
      }
      if (sitWeight > 0.01 && kleeBones.armL) {
        const sw = sitWeight;
        const breatheSit = Math.sin(elapsed * 1.55) * 0.02 * sw;
        // Lengan maju santai, siku tertekuk, tangan di atas pangkuan
        rotateBoneModel(kleeBones.armL, 1, 0, 0, -0.52 * sw + breatheSit);
        rotateBoneModel(kleeBones.armR, 1, 0, 0, -0.52 * sw + breatheSit);
        rotateBoneModel(kleeBones.elbowL, 1, 0, 0, -0.55 * sw);
        rotateBoneModel(kleeBones.elbowR, 1, 0, 0, -0.55 * sw);
        rotateBoneModel(kleeBones.armL, 0, 0, 1, 0.06 * sw);
        rotateBoneModel(kleeBones.armR, 0, 0, 1, -0.06 * sw);
      }

      // --- Lapisan kehidupan: bob, putaran dada, kepala, sekunder ---
      {
        const spdK = Math.min(1, actualSpeed / 5);
        const yawRateL = dt > 0 ? (player.rotation.y - (window._hkPrevYawL || player.rotation.y)) / dt : 0;
        window._hkPrevYawL = player.rotation.y;
        const swingL = Math.sin(armPhase);
        // Bob badan mengikuti langkah + dada berputar berlawanan pinggul
        if (window._hkGlbModel && moving && state.grounded) {
          window._hkGlbModel.position.y += Math.abs(Math.cos(armPhase)) * 0.035 * spdK;
        }
        if (kleeBones.chest) rotateBoneModel(kleeBones.chest, 0, 1, 0, swingL * 0.13 * spdK);
        if (kleeBones.spine) rotateBoneModel(kleeBones.spine, 0, 0, 1, swingL * 0.05 * spdK);
        if (kleeBones.hips) rotateBoneModel(kleeBones.hips, 0, 0, 1, -swingL * 0.06 * spdK);
        // Kepala: idle menoleh-menoleh penasaran, bergerak mengangguk kecil
        if (kleeBones.head && sitWeight < 0.5) {
          const look = Math.sin(elapsed * 0.37) * Math.sin(elapsed * 0.13 + 1.7);
          rotateBoneModel(kleeBones.head, 0, 1, 0, look * 0.42 * (1 - spdK));
          rotateBoneModel(kleeBones.head, 0, 0, 1, Math.sin(elapsed * 0.53) * 0.07 * (1 - spdK) + swingL * 0.03 * spdK);
          rotateBoneModel(kleeBones.head, 1, 0, 0, Math.abs(Math.cos(armPhase)) * 0.05 * spdK);
        }
        // Idle: geser berat badan pelan kiri-kanan
        if (!moving && state.grounded && sitWeight < 0.5 && kleeBones.hips) {
          rotateBoneModel(kleeBones.hips, 0, 0, 1, Math.sin(elapsed * 0.62) * 0.045);
          if (window._hkGlbModel) window._hkGlbModel.position.y += Math.sin(elapsed * 1.55) * 0.006;
        }
        // Berputar di tempat: langkah kecil bergantian
        if (!moving && state.grounded && Math.abs(yawRateL) > 1.6 && kleeBones.legL) {
          const step = Math.sin(elapsed * 11) * Math.min(0.4, Math.abs(yawRateL) * 0.10);
          rotateBoneModel(kleeBones.legL, 1, 0, 0, step);
          rotateBoneModel(kleeBones.legR, 1, 0, 0, -step);
          rotateBoneModel(kleeBones.kneeL, 1, 0, 0, -Math.max(0, step) * 0.8);
          rotateBoneModel(kleeBones.kneeR, 1, 0, 0, -Math.max(0, -step) * 0.8);
        }
        // Di udara: kaki menekuk, tangan terangkat; jatuh: tangan mengibas
        if (!state.grounded && kleeBones.legL && act.kind !== "flip" && !gliding) {
          const fall = Math.max(0, Math.min(1, -state.velY / 6));
          rotateBoneModel(kleeBones.legL, 1, 0, 0, 0.55);
          rotateBoneModel(kleeBones.legR, 1, 0, 0, 0.30);
          rotateBoneModel(kleeBones.kneeL, 1, 0, 0, -0.85);
          rotateBoneModel(kleeBones.kneeR, 1, 0, 0, -0.55);
          const flail = Math.sin(elapsed * 17) * 0.45 * fall;
          rotateBoneModel(kleeBones.armL, 0, 0, 1, 2.15 + flail);
          rotateBoneModel(kleeBones.armR, 0, 0, 1, -2.15 - flail);
          rotateBoneModel(kleeBones.spine, 1, 0, 0, -0.10 - fall * 0.08);
        }
        // Mendarat: tangan membuka menyeimbangkan badan
        if (landTimer > 0.12 && kleeBones.armL) {
          const lk = Math.sin(Math.min(1, landTimer / 0.30) * Math.PI);
          rotateBoneModel(kleeBones.armL, 0, 0, 1, 0.85 * lk);
          rotateBoneModel(kleeBones.armR, 0, 0, 1, -0.85 * lk);
          rotateBoneModel(kleeBones.spine, 1, 0, 0, 0.16 * lk);
        }
        // Mengarungi air dangkal: tangan mendayung + cipratan
        if (moving && state.grounded && getTerrainHeight(player.position.x, player.position.z) < -0.04) {
          const paddle = Math.sin(elapsed * 6.5) * 0.55;
          rotateBoneModel(kleeBones.armL, 1, 0, 0, paddle);
          rotateBoneModel(kleeBones.armR, 1, 0, 0, -paddle);
          if (Math.random() < 0.35) {
            spawnBurst(player.position.x, player.position.y + 0.12, player.position.z, 0xbfefff, 5, 1.5, 0.45, 6, 1.6);
          }
        }
        // Ujung kaki mendorong tanah tiap langkah + debu langkah
        if (moving && state.grounded && kleeBones.ankleL) {
          rotateBoneModel(kleeBones.ankleL, 1, 0, 0, Math.sin(armPhase - 0.6) * 0.38 * spdK);
          rotateBoneModel(kleeBones.ankleR, 1, 0, 0, -Math.sin(armPhase - 0.6) * 0.38 * spdK);
          const stepSign = Math.sin(armPhase) >= 0 ? 1 : -1;
          if (stepSign !== lastStepSign) {
            lastStepSign = stepSign;
            if (actualSpeed > 2.6) {
              spawnBurst(player.position.x, player.position.y + 0.06, player.position.z, 0xe8dcc0, running ? 7 : 4, 1.1, 0.4, 4, 0.7);
            }
          }
        }
        // Jongkok ancang-ancang lompat
        if (jumpCharge >= 0 && kleeBones.legL) {
          const ck = 1 - jumpCharge / 0.10;
          rotateBoneModel(kleeBones.legL, 1, 0, 0, 0.55 * ck);
          rotateBoneModel(kleeBones.legR, 1, 0, 0, 0.55 * ck);
          rotateBoneModel(kleeBones.kneeL, 1, 0, 0, -0.85 * ck);
          rotateBoneModel(kleeBones.kneeR, 1, 0, 0, -0.85 * ck);
          rotateBoneModel(kleeBones.spine, 1, 0, 0, 0.28 * ck);
          rotateBoneModel(kleeBones.armL, 1, 0, 0, 0.7 * ck);
          rotateBoneModel(kleeBones.armR, 1, 0, 0, 0.7 * ck);
          if (window._hkGlbModel) window._hkGlbModel.position.y -= 0.16 * ck;
        }
        // Meluncur: tangan terbentang seperti sayap, badan condong
        if (gliding && kleeBones.armL) {
          const flap = Math.sin(elapsed * 5.2) * 0.14;
          rotateBoneModel(kleeBones.armL, 0, 0, 1, 1.45 + flap);
          rotateBoneModel(kleeBones.armR, 0, 0, 1, -1.45 - flap);
          rotateBoneModel(kleeBones.legL, 1, 0, 0, -0.25);
          rotateBoneModel(kleeBones.legR, 1, 0, 0, -0.25);
          rotateBoneModel(kleeBones.spine, 1, 0, 0, 0.30);
          rotateBoneModel(kleeBones.head, 1, 0, 0, -0.22);
        }
        // Variasi idle berkala: meregang, lompat kecil gembira, lihat tangan
        if (!moving && state.grounded && sitWeight < 0.5 && !act.kind) {
          idleVarTimer -= dt;
          if (idleVarTimer <= 0 && !idleVarKind) {
            idleVarKind = ["stretch", "hop", "hands"][Math.floor(Math.random() * 3)];
            idleVarT = 0;
          }
          if (idleVarKind) {
            idleVarT += dt;
            const vk = Math.min(1, idleVarT / 1.5);
            const ve = Math.sin(vk * Math.PI);
            if (idleVarKind === "stretch" && kleeBones.armL) {
              rotateBoneModel(kleeBones.armL, 0, 0, 1, 2.7 * ve);
              rotateBoneModel(kleeBones.armR, 0, 0, 1, -2.7 * ve);
              rotateBoneModel(kleeBones.spine, 1, 0, 0, -0.16 * ve);
              rotateBoneModel(kleeBones.head, 1, 0, 0, -0.20 * ve);
              if (window._hkGlbModel) window._hkGlbModel.position.y += 0.05 * ve;
            } else if (idleVarKind === "hop") {
              if (window._hkGlbModel) window._hkGlbModel.position.y += Math.abs(Math.sin(vk * Math.PI * 2)) * 0.14;
              rotateBoneModel(kleeBones.armL, 0, 0, 1, 0.9 * ve);
              rotateBoneModel(kleeBones.armR, 0, 0, 1, -0.9 * ve);
              rotateBoneModel(kleeBones.legL, 1, 0, 0, 0.35 * ve);
              rotateBoneModel(kleeBones.kneeL, 1, 0, 0, -0.5 * ve);
            } else if (idleVarKind === "hands" && kleeBones.armL) {
              rotateBoneModel(kleeBones.armL, 1, 0, 0, -1.15 * ve);
              rotateBoneModel(kleeBones.armR, 1, 0, 0, -1.15 * ve);
              rotateBoneModel(kleeBones.elbowL, 1, 0, 0, -0.5 * ve);
              rotateBoneModel(kleeBones.elbowR, 1, 0, 0, -0.5 * ve);
              rotateBoneModel(kleeBones.head, 1, 0, 0, 0.42 * ve);
              rotateBoneModel(kleeBones.head, 0, 1, 0, Math.sin(vk * Math.PI * 3) * 0.18 * ve);
            }
            if (vk >= 1) { idleVarKind = ""; idleVarTimer = 6 + Math.random() * 6; }
          }
        } else {
          idleVarKind = "";
          if (idleVarTimer < 3) idleVarTimer = 3;
        }
        // Sekunder: rambut, topi, ransel, telinga tertinggal gerak badan
        const lagX = spdK * 0.34 + Math.sin(armPhase * 2) * 0.05 * spdK + (!state.grounded ? 0.30 : 0);
        const lagZ = Math.max(-0.4, Math.min(0.4, -yawRateL * 0.055));
        [kleeBones.hairL, kleeBones.hairR, kleeBones.earL, kleeBones.earR].forEach(function (b) {
          if (!b) return;
          rotateBoneModel(b, 1, 0, 0, lagX);
          rotateBoneModel(b, 0, 0, 1, lagZ);
        });
        if (kleeBones.hat) {
          rotateBoneModel(kleeBones.hat, 1, 0, 0, lagX * 0.45 + Math.sin(elapsed * 2.2) * 0.02);
          rotateBoneModel(kleeBones.hat, 0, 0, 1, lagZ * 0.6);
        }
        if (kleeBones.bag) {
          rotateBoneModel(kleeBones.bag, 1, 0, 0, lagX * 0.7 + Math.abs(Math.cos(armPhase)) * 0.10 * spdK);
          rotateBoneModel(kleeBones.bag, 0, 0, 1, lagZ * 0.8 + swingL * 0.06 * spdK);
        }
      }
    }

    // --- Condong badan & squash-stretch ala Genshin ---
    {
      const yawRate = dt > 0 ? (player.rotation.y - prevYaw) / dt : 0;
      prevYaw = player.rotation.y;
      const fwdLean = isSitting ? 0 : Math.min(0.16, actualSpeed * 0.022) + (state.dashTimer > 0 ? 0.10 : 0);
      const sideLean = isSitting ? 0 : Math.max(-0.20, Math.min(0.20, -yawRate * Math.min(1, actualSpeed / 4) * 0.055));
      leanFwd += (fwdLean - leanFwd) * Math.min(1, dt * 7);
      leanSide += (sideLean - leanSide) * Math.min(1, dt * 7);
      charRoot.rotation.x = leanFwd;
      charRoot.rotation.z = leanSide;
      // Mendarat: memampat sebentar; melompat: memanjang mengikuti velY
      let squash = 1;
      if (landTimer > 0) squash = 1 - Math.sin(Math.min(1, landTimer / 0.30) * Math.PI) * 0.10;
      else if (!state.grounded) squash = 1 + Math.max(-0.05, Math.min(0.09, state.velY * 0.012));
      charRoot.scale.set(2 - squash > 1.08 ? 1.04 : 1 + (1 - squash) * 0.55, squash, 1 + (1 - squash) * 0.55);
    }

    // Attack gesture trigger
    if (state.slashTimer > 0) state.slashTimer -= dt;
    if (act.comboWindow > 0) act.comboWindow -= dt;
    // Animasi aksi lincah: ayunan lengan besar, putaran badan, lompatan
    if (act.kind !== "atk2" && act.kind !== "ult" && charRoot.rotation.y !== 0) {
      charRoot.rotation.y *= Math.max(0, 1 - dt * 14);
      if (Math.abs(charRoot.rotation.y) < 0.01) charRoot.rotation.y = 0;
    }
    if (act.kind && kleeBones.armR) {
      act.t += dt;
      const k = Math.min(1, act.t / act.dur);
      const ease = Math.sin(k * Math.PI);            // naik-turun halus
      const swing = Math.sin(k * Math.PI * 1.15);    // ayunan utama
      if (act.kind === "atk0" || act.kind === "atk1") {
        const dir = act.kind === "atk0" ? 1 : -1;
        const arm = dir > 0 ? kleeBones.armR : kleeBones.armL;
        const elb = dir > 0 ? kleeBones.elbowR : kleeBones.elbowL;
        rotateBoneModel(arm, 1, 0, 0, -2.5 * swing);
        rotateBoneModel(arm, 0, 0, 1, dir * 0.7 * ease);
        rotateBoneModel(elb, 1, 0, 0, -0.4 * ease);
        rotateBoneModel(kleeBones.chest, 0, 1, 0, dir * 0.55 * swing);
        charRoot.rotation.x += 0.20 * ease;
      } else if (act.kind === "atk2") {
        // Putaran penuh 360 derajat
        charRoot.rotation.y = -k * Math.PI * 2;
        rotateBoneModel(kleeBones.armR, 0, 0, 1, -1.9 * ease);
        rotateBoneModel(kleeBones.armL, 0, 0, 1, 1.9 * ease);
        charRoot.rotation.x += 0.12 * ease;
      } else if (act.kind === "skill") {
        // Lempar bom: lengan kanan ke atas lalu mengayun ke depan
        const wind = k < 0.4 ? -(k / 0.4) : -1 + ((k - 0.4) / 0.6) * 2.2;
        rotateBoneModel(kleeBones.armR, 1, 0, 0, wind * 1.7);
        rotateBoneModel(kleeBones.elbowR, 1, 0, 0, -0.7 * ease);
        rotateBoneModel(kleeBones.armL, 0, 0, 1, 0.9 * ease);
        rotateBoneModel(kleeBones.chest, 0, 1, 0, 0.4 * ease);
        charRoot.rotation.x += 0.14 * ease;
      } else if (act.kind === "ult") {
        // Lompat berputar, kedua tangan ke atas memanggil kembang api
        charRoot.rotation.y = -Math.sin(k * Math.PI) * Math.PI * 1.5;
        rotateBoneModel(kleeBones.armR, 0, 0, 1, -2.6 * ease);
        rotateBoneModel(kleeBones.armL, 0, 0, 1, 2.6 * ease);
        rotateBoneModel(kleeBones.chest, 1, 0, 0, -0.22 * ease);
      } else if (act.kind === "dash") {
        // Gulingan ke depan penuh + lengan menyapu ke belakang
        charRoot.rotation.x = (k * k * (3 - 2 * k)) * Math.PI * 2;
        rotateBoneModel(kleeBones.armR, 1, 0, 0, 1.15 * ease);
        rotateBoneModel(kleeBones.armL, 1, 0, 0, 1.15 * ease);
        rotateBoneModel(kleeBones.legL, 1, 0, 0, 0.9 * ease);
        rotateBoneModel(kleeBones.kneeL, 1, 0, 0, -1.3 * ease);
        rotateBoneModel(kleeBones.legR, 1, 0, 0, 0.9 * ease);
        rotateBoneModel(kleeBones.kneeR, 1, 0, 0, -1.3 * ease);
      } else if (act.kind === "flip") {
        // Salto belakang lompat ganda
        charRoot.rotation.x = -(k * k * (3 - 2 * k)) * Math.PI * 2;
        rotateBoneModel(kleeBones.legL, 1, 0, 0, 0.8 * ease);
        rotateBoneModel(kleeBones.kneeL, 1, 0, 0, -1.4 * ease);
        rotateBoneModel(kleeBones.legR, 1, 0, 0, 0.8 * ease);
        rotateBoneModel(kleeBones.kneeR, 1, 0, 0, -1.4 * ease);
        rotateBoneModel(kleeBones.armL, 0, 0, 1, 1.6 * ease);
        rotateBoneModel(kleeBones.armR, 0, 0, 1, -1.6 * ease);
      }
      if (k >= 1) { act.kind = ""; charRoot.rotation.y = 0; charRoot.rotation.x = 0; }
    }

    // Vertical gravity & ground clamping
    let groundY;
    if (isSitting && activeSeat) {
      groundY = activeSeat.y;
    } else if (currentDim === "park") {
      groundY = 0.0;
    } else if (currentDim === "neon") {
      groundY = NEON_ROAD_Y;
    } else if (currentDim === "town") {
      groundY = TOWN_ROAD_Y;
    } else {
      groundY = Math.max(-0.08, getTerrainHeight(player.position.x, player.position.z));
      if (player.position.x >= lighthouseBridge.xMin && player.position.x <= lighthouseBridge.xMax &&
          player.position.z >= lighthouseBridge.zMin && player.position.z <= lighthouseBridge.zMax) {
        groundY = Math.max(groundY, lighthouseBridge.y);
      } else if (Math.hypot(player.position.x - lighthousePos.x, player.position.z - lighthousePos.z) < 6.5) {
        groundY = Math.max(groundY, 1.07);
      }
      if (stationPlatform &&
          player.position.x >= stationPlatform.xMin && player.position.x <= stationPlatform.xMax &&
          player.position.z >= stationPlatform.zMin && player.position.z <= stationPlatform.zMax) {
        groundY = Math.max(groundY, stationPlatform.yTop);
      }
      // Jembatan lengkung kolam bebek
      if (Math.abs(player.position.x + 36) < 0.95 &&
          player.position.z > -7.0 && player.position.z < -1.4) {
        const bt = (player.position.z + 6.8) / 5.2;
        const bridgeY = getTerrainHeight(-36, -4.2) + 0.22 + Math.sin(Math.max(0, Math.min(1, bt)) * Math.PI) * 0.55;
        groundY = Math.max(groundY, bridgeY);
      }
      if (pierBounds &&
          player.position.x >= pierBounds.xMin && player.position.x <= pierBounds.xMax &&
          player.position.z >= pierBounds.zMin && player.position.z <= pierBounds.zMax) {
        if (player.position.x < pierBounds.rampX1) {
          const rt = Math.min(1, Math.max(0, (player.position.x - pierBounds.rampX0) / (pierBounds.rampX1 - pierBounds.rampX0)));
          groundY = Math.max(groundY, 0.04 + rt * (pierBounds.yTop - 0.04));
        } else {
          groundY = Math.max(groundY, pierBounds.yTop);
        }
      }
    }
    if (jumpCharge >= 0) {
      jumpCharge -= dt;
      if (jumpCharge < 0 && state.grounded) {
        state.velY = 7.6;
        state.grounded = false;
        airJumps = 0; gliding = false;
        spawnBurst(player.position.x, player.position.y + 0.08, player.position.z, 0xe8dcc0, 12, 1.8, 0.45, 5, 0.8);
        sfxJump();
      }
    }
    if (!state.grounded) {
      state.velY -= (gliding ? 5.5 : 19.5) * dt;
      if (gliding && state.velY < -2.1) state.velY = -2.1;
      if (gliding) {
        velX += Math.sin(player.rotation.y) * 7.5 * dt;
        velZ += Math.cos(player.rotation.y) * 7.5 * dt;
        if (Math.random() < 0.5) spawnBurst(player.position.x, player.position.y + 1.15, player.position.z, 0xd8f4ff, 2, 0.8, 0.5, 0.5, -0.4);
      }
      player.position.y += state.velY * dt;
      if (player.position.y <= groundY) {
        player.position.y = groundY;
        state.velY = 0;
        state.grounded = true;
        airJumps = 0; gliding = false;
        spawnBurst(player.position.x, player.position.y + 0.08, player.position.z, 0xe8dcc0, 16, 2.2, 0.5, 5, 0.9);
      }
    } else {
      const dy = groundY - player.position.y;
      if (Math.abs(dy) > 0.45) player.position.y = groundY;
      else player.position.y += dy * Math.min(1, dt * 22);
    }

    // Cooldowns & stamina regen
    state.stamina = Math.min(100, state.stamina + dt * 18);
    spBarEl.style.width = state.stamina + "%";
    if (state.dashTimer > 0) state.dashTimer = Math.max(0, state.dashTimer - dt);

    const updateCd = (val, btn, el) => {
      if (val > 0) {
        btn.classList.add("cooling");
        el.textContent = val.toFixed(1);
      } else {
        btn.classList.remove("cooling");
        el.textContent = "";
      }
    };
    state.cdEvade = Math.max(0, state.cdEvade - dt);
    state.cdSkill = Math.max(0, state.cdSkill - dt);
    state.cdUlt = Math.max(0, state.cdUlt - dt);
    updateCd(state.cdEvade, btnEvadeEl, cdEvadeEl);
    updateCd(state.cdSkill, btnSkillEl, cdSkillEl);
    updateCd(state.cdUlt, btnUltEl, cdUltEl);

    // Dimension portal rings & town petal animation
    if (portalCooldown > 0) portalCooldown -= dt;
    // Dynamic rain animation following player (zero allocations!)
    if (rainLines.visible) {
      const rArr = rainGeo.attributes.position.array;
      const px = player.position.x, py = player.position.y, pz = player.position.z;
      for (let i = 0; i < RAIN_COUNT; i++) {
        let oy = rainOffsets[i * 3 + 1] - dt * 19.5;
        if (oy < -0.5) oy += 18.5;
        rainOffsets[i * 3 + 1] = oy;
        const rx = px + rainOffsets[i * 3];
        const ry = py + oy;
        const rz = pz + rainOffsets[i * 3 + 2];
        const b = i * 6;
        rArr[b] = rx; rArr[b + 1] = ry; rArr[b + 2] = rz;
        rArr[b + 3] = rx - 0.18; rArr[b + 4] = ry - 0.85; rArr[b + 5] = rz;
      }
      rainGeo.attributes.position.needsUpdate = true;
    }
    // Night fireflies (auto-appear when timeIdx === 2 Malam or in Neon twilight!)
    const wantFlies = (timeIdx === 2 || currentDim === "neon");
    starField.visible = wantFlies;
    if (wantFlies) {
      starMat.opacity = 0.72 + Math.sin(elapsed * 1.9) * 0.18;
      fireflies.visible = true;
      flyMat.opacity = 0.55 + Math.sin(elapsed * 2.4) * 0.25;
      const fArr = flyGeo.attributes.position.array;
      const px = player.position.x, py = player.position.y, pz = player.position.z;
      for (let i = 0; i < FLY_COUNT; i++) {
        const fs = flySeed[i];
        fArr[i * 3] = px + fs.ox + Math.sin(elapsed * fs.sp + fs.ph) * 1.4;
        fArr[i * 3 + 1] = py + fs.oy + Math.sin(elapsed * (fs.sp * 1.2) + fs.ph * 1.7) * 0.55;
        fArr[i * 3 + 2] = pz + fs.oz + Math.cos(elapsed * fs.sp + fs.ph) * 1.4;
      }
      flyGeo.attributes.position.needsUpdate = true;
    } else if (fireflies.visible) {
      fireflies.visible = false;
    }

    const haloPulse = 0.46 + Math.sin(elapsed * 2.8) * 0.14;
    for (let hi = 0; hi < portalHalos.length; hi++) portalHalos[hi].material.opacity = haloPulse;
    if (beachPortalRing && beachWorld.visible) beachPortalRing.rotation.z += dt * 1.4;
    if (townPortalRing && townWorld.visible) townPortalRing.rotation.z += dt * 1.4;
    if (townPetals && townWorld.visible) {
      const pData = townPetals.userData.pData;
      // reuse shared _particleDummy
      for (let i = 0; i < pData.length; i++) {
        const p = pData[i];
        p.y -= p.sp * dt;
        p.x += Math.sin(elapsed * 0.9 + p.ph) * 0.45 * dt;
        if (p.y < 0.15) p.y = 9.5 + Math.random() * 1.5;
        _particleDummy.position.set(p.x, p.y, p.z);
        _particleDummy.rotation.set(elapsed * 1.2 + p.ph, elapsed * 0.8, p.ph);
        _particleDummy.updateMatrix();
        townPetals.setMatrixAt(i, _particleDummy.matrix);
      }
      townPetals.instanceMatrix.needsUpdate = true;
    }
    if (townToNeonRing && townWorld.visible) townToNeonRing.rotation.z -= dt * 1.6;
    if (neonReturnRing && neonWorld.visible) neonReturnRing.rotation.z += dt * 1.5;
    if (neonHoloRing && neonWorld.visible) {
      neonHoloRing.rotation.x += dt * 0.9;
      neonHoloRing.rotation.y += dt * 1.3;
    }
    if (neonMotes && neonWorld.visible) {
      const mData = neonMotes.userData.mData;
      // reuse shared _particleDummy
      for (let i = 0; i < mData.length; i++) {
        const m = mData[i];
        m.y += m.sp * dt;
        if (m.y > 16.0) m.y = 1.2;
        _particleDummy.position.set(m.x + Math.sin(elapsed * 0.7 + m.ph) * 0.4, m.y, m.z);
        _particleDummy.rotation.set(elapsed + m.ph, elapsed * 0.6, 0);
        _particleDummy.updateMatrix();
        neonMotes.setMatrixAt(i, _particleDummy.matrix);
      }
      neonMotes.instanceMatrix.needsUpdate = true;
    }
    if (currentDim === "beach" && portalCooldown <= 0 &&
        Math.hypot(player.position.x - beachPortalPos.x, player.position.z - beachPortalPos.z) < 2.2) {
      switchDimension("town");
    } else if (currentDim === "town" && portalCooldown <= 0 &&
        Math.hypot(player.position.x - townPortalPos.x, player.position.z - townPortalPos.z) < 2.2) {
      switchDimension("beach");
    } else if (currentDim === "town" && portalCooldown <= 0 &&
        Math.hypot(player.position.x - townToNeonPortalPos.x, player.position.z - townToNeonPortalPos.z) < 2.4) {
      switchDimension("neon");
    } else if (currentDim === "neon" && portalCooldown <= 0 &&
        Math.hypot(player.position.x - neonReturnPortalPos.x, player.position.z - neonReturnPortalPos.z) < 2.4) {
      switchDimension("town");
    } else if (currentDim === "neon" && elapsed - neonPlazaUsedAt > 8 &&
        Math.hypot(player.position.x - neonPlazaPos.x, player.position.z - neonPlazaPos.z) < 3.4) {
      neonPlazaUsedAt = elapsed;
      state.stamina = 100;
      spawnRing(0x38f2ff, 4.2, 0.65, 0.3);
      sfxChime();
      showToast("Inti Hologram Neon! Stamina penuh!");
    }
    if (currentDim === "town" && elapsed - townWellUsedAt > 8 &&
        Math.hypot(player.position.x - townFountainPos.x, player.position.z - townFountainPos.z) < 3.4) {
      townWellUsedAt = elapsed;
      state.stamina = 100;
      spawnRing(0x62e6ff, 4.0, 0.65, 0.3);
      sfxChime();
      showToast("Air mancur Sakura Hills! Stamina penuh!");
    }

    // Quest landmark checks (beach dimension only!)
    if (currentDim === "beach") {
    if (!state.visitedCottage && Math.hypot(player.position.x - cottage.x, player.position.z - cottage.z) < 6.8) {
      state.visitedCottage = true; saveProgress();
      const _q1 = document.getElementById("q1"); if (_q1) _q1.classList.add("quest-done");
      sfxChime();
      showToast("Cottage Pantai ditemukan!");
    }
    if (elapsed - wellUsedAt > 8 && Math.hypot(player.position.x - wellPos.x, player.position.z - wellPos.z) < 2.1) {
      wellUsedAt = elapsed;
      state.stamina = 100;
      spawnRing(0x62e6ff, 3.2, 0.6, 0.25);
      sfxChime();
      showToast("Air sumur segar! Stamina penuh!");
    }
    if (typeof updateTrain === 'function') updateTrain(dt);
    if (lighthouseBeacon) lighthouseBeacon.rotation.y += dt * 0.65;
    for (let wi = 0; wi < extraWindmillBlades.length; wi++) {
      extraWindmillBlades[wi].rotation.x += dt * (0.48 + wi * 0.12);
    }
    if (northChestGroup && !northChestOpened && Math.hypot(player.position.x - northChestPos.x, player.position.z - northChestPos.z) < 2.4) {
      northChestOpened = true; saveProgress();
      northChestGroup.scale.set(1.08, 0.72, 1.08);
      spawnRing(0xffa6c9, 4.2, 0.65, 0.3);
      sfxChime();
      showToast("Peti Sakura Utara terbuka! +160 Primogems");
    }
    if (!chestOpened && Math.hypot(player.position.x - chestPos.x, player.position.z - chestPos.z) < 2.2) {
      chestOpened = true; saveProgress();
      chestGroup.scale.set(1.06, 0.72, 1.06);
      spawnRing(0xffe066, 3.6, 0.65, 0.3);
      sfxChime();
      showToast("Peti harta terbuka! +100 Primogems");
    }
    if (!state.visitedShrine && Math.hypot(player.position.x - shrinePos.x, player.position.z - shrinePos.z) < 3.2) {
      state.visitedShrine = true; saveProgress();
      const _q2 = document.getElementById("q2"); if (_q2) _q2.classList.add("quest-done");
      state.cdUlt = 0; state.cdSkill = 0; state.stamina = 100;
      spawnRing(0x70f2ff, 5.2, 0.7, 0.35);
      sfxChime();
      showToast("Energi Shrine pulih penuh!");
    }
    }

    // Awan melayang pelan mengikuti angin
    for (let ci = 0; ci < cloudSprites.length; ci++) {
      const sp = cloudSprites[ci];
      sp.position.x += sp.userData.speed * dt;
      if (sp.position.x > 190) sp.position.x = -190;
    }
    // Efek pertarungan: partikel, bom, bayangan dash, hujan ulti
    // Animasi kehidupan map: perahu, bebek, bunting
    for (let i = 0; i < mapLifeAnim.length; i++) {
      const it = mapLifeAnim[i];
      if (it.kind === "boat") {
        it.obj.position.y = it.y + Math.sin(elapsed * 1.1 + it.ph) * 0.09;
        it.obj.rotation.z = Math.sin(elapsed * 0.9 + it.ph) * 0.045;
        it.obj.rotation.x = Math.cos(elapsed * 0.75 + it.ph) * 0.03;
      } else if (it.kind === "duck") {
        const a2 = elapsed * it.sp + it.ph;
        it.obj.position.set(it.cx + Math.cos(a2) * it.r, it.y + Math.sin(elapsed * 2.2 + it.ph) * 0.03, it.cz + Math.sin(a2) * it.r);
        it.obj.rotation.y = -a2;
      } else if (it.kind === "graze") {
        it.obj.rotation.x = 0.55 + Math.sin(elapsed * 0.7 + it.ph) * 0.45;
      } else if (it.kind === "tail") {
        it.obj.rotation.x = Math.sin(elapsed * 1.8 + it.ph) * 0.35;
      } else if (it.kind === "breathe") {
        const bs = 1 + Math.sin(elapsed * 1.6 + it.ph) * 0.045;
        it.obj.scale.set(bs, 0.62 * bs, 1.35);
      } else if (it.kind === "crab") {
        it.obj.position.z = it.z + Math.sin(elapsed * 0.35 + it.ph) * 2.6;
        it.obj.position.x = it.x + Math.cos(elapsed * 0.35 + it.ph) * 0.4;
        it.obj.rotation.y = Math.cos(elapsed * 0.35 + it.ph) > 0 ? 0.4 : Math.PI - 0.4;
      } else if (it.kind === "fountain") {
        if (Math.random() < 0.55) {
          const fa = Math.random() * Math.PI * 2;
          spawnBurst(it.x + Math.cos(fa) * 0.5, it.y, it.z + Math.sin(fa) * 0.5, 0xbfefff, 2, 1.3, 0.7, 7, 1.8);
        }
      } else if (it.kind === "balloon") {
        const ba = elapsed * 0.016;
        it.obj.position.set(Math.cos(ba) * 78 - 18, 44 + Math.sin(elapsed * 0.24) * 3.2, Math.sin(ba) * 95);
        it.obj.rotation.y = -ba;
        it.obj.rotation.z = Math.sin(elapsed * 0.3) * 0.03;
      } else if (it.kind === "rainbow") {
        const rh = gameHour;
        it.obj.visible = (rh > 6 && rh < 9.5) || (rh > 16.5 && rh < 18.6);
      } else if (it.kind === "npc" || it.kind === "kid" || it.kind === "fishing") {
        const bob = it.kind === "kid" ? Math.abs(Math.sin(elapsed * 3.4 + it.ph)) * 0.09
                  : Math.sin(elapsed * 1.7 + it.ph) * 0.02;
        it.obj.position.y = it.y + bob;
        it.head.rotation.y = Math.sin(elapsed * 0.6 + it.ph) * 0.45;
        if (it.kind === "fishing") {
          it.armR.rotation.x = -0.9 + Math.sin(elapsed * 0.9 + it.ph) * 0.18;
          it.armL.rotation.x = -0.7 + Math.sin(elapsed * 0.9 + it.ph) * 0.12;
        } else if (it.kind === "kid") {
          it.armL.rotation.x = Math.sin(elapsed * 3.4 + it.ph) * 0.7;
          it.armR.rotation.x = -Math.sin(elapsed * 3.4 + it.ph) * 0.7;
        } else {
          it.armL.rotation.x = Math.sin(elapsed * 1.7 + it.ph) * 0.14;
          it.armR.rotation.x = -Math.sin(elapsed * 1.7 + it.ph) * 0.14;
        }
      } else if (it.kind === "swing") {
        it.obj.rotation.x = Math.sin(elapsed * 1.35 + it.ph) * 0.30;
      } else if (it.kind === "waterfall") {
        it.obj.material.opacity = 0.45 + Math.sin(elapsed * 3.1) * 0.12;
        if (Math.random() < 0.5) spawnBurst(it.x, it.y, it.z, 0xd8f4ff, 3, 1.2, 0.5, 5, 1.4);
      } else if (it.kind === "sway") {
        it.obj.rotation.z = Math.sin(elapsed * 1.6 + it.ph) * 0.02;
      }
    }
    updateParticles(dt);
    if (bombDelay > 0) {
      bombDelay -= dt;
      if (bombDelay <= 0) throwBomb();
    }
    updateBombs(dt);
    updateGhosts(dt);
    if (state.dashTimer > 0) {
      ghostTimer -= dt;
      if (ghostTimer <= 0) { spawnGhost(); ghostTimer = 0.045; }
    }
    if (ultRain > 0) {
      ultRain -= dt;
      if (Math.random() < 0.55) {
        const ang = Math.random() * Math.PI * 2;
        const rad = 1.6 + Math.random() * 4.6;
        const ex = player.position.x + Math.cos(ang) * rad;
        const ez = player.position.z + Math.sin(ang) * rad;
        const ey = Math.max(0, getTerrainHeight(ex, ez)) + 0.5 + Math.random() * 1.6;
        const cols = [0xffa940, 0xffe066, 0xff8fb3, 0xff6b4a];
        spawnBurst(ex, ey, ez, cols[Math.floor(Math.random() * 4)], 26, 3.6, 0.7, 6, 1.4);
        if (Math.random() < 0.3) explodeAt(ex, ey - 0.3, ez, false);
      }
    }
    // Update VFX
    for (let i = vfxList.length - 1; i >= 0; i--) {
      const v = vfxList[i];
        if (v.type === "flash") {
          v.t += dt;
          const fk = v.t / v.dur;
          v.mesh.scale.setScalar(0.4 + fk * v.maxScale);
          v.mesh.material.opacity = 0.85 * (1 - fk);
          if (fk >= 1) { scene.remove(v.mesh); v.mesh.geometry.dispose(); v.mesh.material.dispose(); vfxList.splice(i, 1); }
          continue;
        }
        if (v.spin) v.mesh.rotation.z += v.spin * dt;
      v.t += dt;
      const p = v.t / v.dur;
      if (p >= 1) {
        scene.remove(v.mesh);
        v.mesh.geometry.dispose();
        v.mesh.material.dispose();
        vfxList.splice(i, 1);
      } else {
        const s = 1 + (v.maxScale - 1) * (1 - Math.pow(1 - p, 2));
        v.mesh.scale.setScalar(s);
        v.mesh.material.opacity = (1 - p) * 0.9;
      }
    }

    // Silky-smooth Genshin-style orbit camera centered directly on Klee!
    const camLerp = Math.min(1, dt * 12);
    state.camYaw += (camTargetYaw - state.camYaw) * camLerp;
    state.camPitch += (camTargetPitch - state.camPitch) * camLerp;
    state.camDist += (camTargetDist - state.camDist) * camLerp;

    const pivotX = player.position.x;
    const pivotY = player.position.y + 0.92;
    const pivotZ = player.position.z;
    const camX = pivotX + Math.sin(state.camYaw) * Math.cos(state.camPitch) * state.camDist;
    let camY = pivotY + Math.sin(state.camPitch) * state.camDist;
    const camZ = pivotZ + Math.cos(state.camYaw) * Math.cos(state.camPitch) * state.camDist;
    // Prevent camera from dipping below sand, hills, or ocean surface
    let minCamY = (currentDim === 'neon' ? NEON_ROAD_Y : (currentDim === 'town' ? TOWN_ROAD_Y : Math.max(0.18, getTerrainHeight(camX, camZ)))) + 0.45;
    if (currentDim === 'beach') {
      for (let i = 0; i < peakList.length; i++) {
        const pk = peakList[i];
        const pd = Math.hypot(camX - pk.x, camZ - pk.z);
        if (pd < pk.r) minCamY = Math.max(minCamY, pk.baseY + pk.h * (1 - pd / pk.r) + 0.45);
      }
    }
    if (camY < minCamY) camY = minCamY;
    if (camShake > 0.001) {
      camShake *= Math.max(0, 1 - dt * 7);
      camera.position.set(camX + (Math.random() - 0.5) * camShake, camY + (Math.random() - 0.5) * camShake, camZ);
    } else {
      camera.position.set(camX, camY, camZ);
    }
    const _targetFov = (typeof smoothMag !== 'undefined' && smoothMag > 0.75) ? 56.0 : ((state.dashTimer > 0) ? 58.0 : 52.0);
    if (Math.abs(camera.fov - _targetFov) > 0.08) {
      camera.fov += (_targetFov - camera.fov) * Math.min(1, dt * 6.5);
      camera.updateProjectionMatrix();
    }
    camera.lookAt(pivotX, pivotY, pivotZ);

    // Keep shadow camera centered on player, tracking exact Sun angle (texel-snapped for crisp stability!)
    const snap = 0.12;
    const sx = Math.round(player.position.x / snap) * snap;
    const sy = Math.round(player.position.y / snap) * snap;
    const sz = Math.round(player.position.z / snap) * snap;
    sunLight.target.position.set(sx, sy, sz);
    sunLight.position.set(sx + _activeSunOffset.x, sy + _activeSunOffset.y, sz + _activeSunOffset.z);

    // Dynamic ambient soundscape (louder waves near sea, breeze in Sakura Hills, hum in Neon, boost in rain)
    if (oceanGain && audioCtx) {
      let targetAmb = 0.0;
      if (!muted) {
        if (currentDim === "beach") {
          const seaDist = Math.max(0, 12.0 - Math.max(0, player.position.x));
          targetAmb = 0.075 + (1.0 - Math.min(1, seaDist / 22.0)) * 0.09;
        } else if (currentDim === "town") {
          targetAmb = 0.025;
        } else {
          targetAmb = 0.018;
        }
        if (weatherIdx === 2) targetAmb += 0.055; // gentle rain ambience
      }
      oceanGain.gain.value += (targetAmb - oceanGain.gain.value) * Math.min(1, dt * 3.0);
    }

    // Surface-aware footsteps synced to locomotion speed
    if (state.grounded && !isSitting && smoothMag > 0.12) {
      const interval = smoothMag > 0.72 ? 0.28 : (smoothMag > 0.42 ? 0.38 : 0.50);
      stepTimer -= dt;
      if (stepTimer <= 0) {
        const onPier = (currentDim === "beach" && pierBounds &&
          player.position.x >= pierBounds.xMin && player.position.x <= pierBounds.xMax &&
          player.position.z >= pierBounds.zMin && player.position.z <= pierBounds.zMax);
        const surf = (currentDim === "town" || currentDim === "neon") ? "stone" : (onPier ? "wood" : "sand");
        sfxFootstep(surf);
        stepTimer = interval;
      }
    } else {
      stepTimer = 0.08;
    }
    if (!_sfxWasGrounded && state.grounded && !isSitting) {
      const surf = (currentDim === "town" || currentDim === "neon") ? "stone" : "sand";
      sfxLand(surf);
    }
    _sfxWasGrounded = state.grounded;
    sunLight.target.updateMatrixWorld();

    // Update minimap & render
    drawMinimap();
    renderer.render(scene, camera);
  }

  window.onload = function () {
    onResize();
    applyClock();
    applyWeatherState();
    showToast("Selamat datang di Sunny Shore!");
    if (rafId) cancelAnimationFrame(rafId);
    lastT = performance.now();
    rafId = requestAnimationFrame(tick);
  };

  // ------------------------------------------------------------------
  // Sunny Shore Spawn Scenic Enrichment (vivid flowers, stone path,
  // warm paper lanterns & wooden directional signpost — Helio G88 safe!)
  // ------------------------------------------------------------------
  (function buildSpawnScenery() {
    const _d = new THREE.Object3D();
    const _c = new THREE.Color();

    // 1. Vivid Instanced Wildflower Beds framing spawn, cottage & portal path (1 draw call!)
    const flowerPalette = [0xf43f8e, 0xfacc15, 0xfb7185, 0x38bdf8, 0xa855f7, 0xf97316];
    const flowerCoords = [];
    for (let i = 0; i < 64; i++) {
      const ang = (i / 64) * Math.PI * 2;
      const ring = (i % 2 === 0) ? (3.8 + (i % 5) * 0.65) : (8.0 + (i % 7) * 0.85);
      const fx = Math.cos(ang) * ring * 1.15 - 2.0;
      const fz = Math.sin(ang) * ring * 0.82 - 1.5;
      // Keep well clear of spawn walk path & water edge
      if (fx > 6.5 || Math.hypot(fx, fz) < 2.6) continue;
      if (distToRail(fx, fz) < 2.6) continue;
      flowerCoords.push({ x: fx, z: fz, col: flowerPalette[i % flowerPalette.length], sc: 0.78 + (i % 4) * 0.14 });
    }
    const flGeo = new THREE.DodecahedronGeometry(0.16, 0);
    const flMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const flMesh = new THREE.InstancedMesh(flGeo, flMat, flowerCoords.length);
    flowerCoords.forEach(function (fc, idx) {
      const fy = getTerrainHeight(fc.x, fc.z);
      _d.position.set(fc.x, fy + 0.14, fc.z);
      _d.rotation.set(idx * 0.4, idx * 0.8, 0);
      _d.scale.set(fc.sc * 1.15, fc.sc * 0.85, fc.sc * 1.15);
      _d.updateMatrix();
      flMesh.setMatrixAt(idx, _d.matrix);
      _c.setHex(fc.col);
      flMesh.setColorAt(idx, _c);
    });
    if (flMesh.instanceColor) flMesh.instanceColor.needsUpdate = true;
    beachWorld.add(flMesh);

    // 2. Warm Paper Lantern Posts flanking spawn approach toward cottage & portal
    const lPostCoords = [
      { x: -5.6, z: 2.2 },
      { x: -7.8, z: -0.4 },
      { x: -13.5, z: -1.1 },
      { x: 2.6, z: -2.8 }
    ];
    const postMatS = new THREE.MeshLambertMaterial({ color: 0x5c3c28 });
    const lanMatS = new THREE.MeshBasicMaterial({ color: 0xffd166 });
    lPostCoords.forEach(function (lp) {
      const ly = getTerrainHeight(lp.x, lp.z);
      const grp = new THREE.Group();
      grp.position.set(lp.x, ly, lp.z);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.35, 6), postMatS);
      pole.position.y = 1.17; pole.castShadow = true; grp.add(pole);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.07, 0.07), postMatS);
      arm.position.set(0.22, 2.28, 0); grp.add(arm);
      const lan = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), lanMatS);
      lan.scale.set(0.9, 1.25, 0.9);
      lan.position.set(0.42, 2.02, 0); grp.add(lan);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowWarmTex, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false
      }));
      halo.position.set(0.42, 2.02, 0);
      halo.scale.set(1.6, 1.6, 1);
      grp.add(halo);
      beachWorld.add(grp);
      circleColliders.push({ x: lp.x, z: lp.z, r: 0.32 });
    });

    // 3. Wooden Directional Signpost near spawn pointing to Sakura Hills Portal
    const spX = -5.4, spZ = -0.2;
    const spY = getTerrainHeight(spX, spZ);
    const signGrp = new THREE.Group();
    signGrp.position.set(spX, spY, spZ);
    const sPole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 2.0, 6), postMatS);
    sPole.position.y = 1.0; sPole.castShadow = true; signGrp.add(sPole);
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.28, 0.08), new THREE.MeshLambertMaterial({ color: 0xf43f8e }));
    b1.position.set(-0.42, 1.62, 0.05); b1.rotation.y = 0.08; signGrp.add(b1);
    const b2 = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.26, 0.08), new THREE.MeshLambertMaterial({ color: 0x0ea5e9 }));
    b2.position.set(0.38, 1.28, 0.05); b2.rotation.y = -0.1; signGrp.add(b2);
    beachWorld.add(signGrp);
    circleColliders.push({ x: spX, z: spZ, r: 0.34 });
  })();

  // ------------------------------------------------------------------
  // World Teleport Menu wiring (Beach / Sakura Hills / Neon Skyline)
  // ------------------------------------------------------------------
  (function initWorldMenu() {
    const btnWorld = document.getElementById("btn-world");
    const popup = document.getElementById("dim-popup");
    if (!btnWorld || !popup) return;
    const items = popup.querySelectorAll(".dim-item");
    function syncActive() {
      items.forEach(function (it) {
        it.classList.toggle("active", it.getAttribute("data-dim") === currentDim);
      });
    }
    btnWorld.addEventListener("click", function (e) {
      e.stopPropagation();
      syncActive();
      popup.classList.toggle("open");
    });
    items.forEach(function (it) {
      it.addEventListener("click", function (e) {
        e.stopPropagation();
        const target = it.getAttribute("data-dim");
        popup.classList.remove("open");
        if (target && target !== currentDim) {
          switchDimension(target);
        }
      });
    });
    const btnChar = document.getElementById("btn-char-mode");
    if (btnChar) {
      btnChar.addEventListener("click", function (e) {
        e.stopPropagation();
        if (!window._hkGlbModel || !window._hkFallbackGroup) {
          showToast("Model GLB belum selesai dimuat");
          return;
        }
        window._hkUseGlb = !window._hkUseGlb;
        window._hkGlbModel.visible = window._hkUseGlb;
        window._hkFallbackGroup.visible = !window._hkUseGlb;
        btnChar.textContent = window._hkUseGlb ? "🧍 Karakter: Klee 3D" : "🧍 Karakter: Ringan";
        showToast(window._hkUseGlb ? "Mode Klee 3D aktif" : "Mode Ringan aktif");
      });
    }
        document.addEventListener("click", function () {
      popup.classList.remove("open");
    });
  })();


  // ------------------------------------------------------------------
  // 14. Expanded Oceanview Grasslands & Lively Coastal Details
  //     GTA SA-style lightweight InstancedMesh batching (Helio G88 safe!)
  // ------------------------------------------------------------------
  const meadowSeagulls = [];
  const meadowMillRotors = [];
  (function buildExpandedOceanviewMeadows() {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    // A. Low-poly Emerald & Golden Meadow Grass Tufts (1 draw call, 650 tufts!)
    const tuftGeo = new THREE.ConeGeometry(0.28, 0.72, 4);
    tuftGeo.translate(0, 0.34, 0);
    const tuftMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const tuftPositions = [];
    for (let i = 0; i < 950 && tuftPositions.length < 650; i++) {
      // Spread across South Meadow, North Meadow, and West Highland Ridge
      const zone = i % 3;
      let tx, tz;
      if (zone === 0) { // South Oceanview Meadow
        tx = -92 + Math.random() * 88;
        tz = 72 + Math.random() * 54;
      } else if (zone === 1) { // North Blossom Meadow
        tx = -84 + Math.random() * 78;
        tz = -126 + Math.random() * 52;
      } else { // West Highland Windmill Valley
        tx = -112 + Math.random() * 44;
        tz = -56 + Math.random() * 116;
      }
      if (tx > shorelineX(tz) - 2.8) continue;
      if (distToRail(tx, tz) < 3.0) continue;
      tuftPositions.push([tx, tz]);
    }
    const tuftMesh = new THREE.InstancedMesh(tuftGeo, tuftMat, tuftPositions.length);
    const tuftPalette = [0x5ec93a, 0x4db334, 0x76d644, 0x89d94e, 0xa8cf48];
    tuftPositions.forEach((pt, idx) => {
      const y = getTerrainHeight(pt[0], pt[1]);
      dummy.position.set(pt[0], y - 0.04, pt[1]);
      dummy.rotation.set((Math.random() - 0.5) * 0.14, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.14);
      const sc = 0.72 + Math.random() * 0.95;
      dummy.scale.set(sc, sc * (0.85 + Math.random() * 0.5), sc);
      dummy.updateMatrix();
      tuftMesh.setMatrixAt(idx, dummy.matrix);
      color.setHex(tuftPalette[idx % tuftPalette.length]);
      tuftMesh.setColorAt(idx, color);
    });
    if (tuftMesh.instanceColor) tuftMesh.instanceColor.needsUpdate = true;
    beachWorld.add(tuftMesh);

    // B. Rolling Wildflower Carpet (450 colorful blooms in 1 draw call!)
    const flowerGeo = new THREE.DodecahedronGeometry(0.18, 0);
    const flowerMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const flowerPts = [];
    for (let i = 0; i < 700 && flowerPts.length < 450; i++) {
      const zone = i % 3;
      let fx, fz;
      if (zone === 0) {
        fx = -78 + Math.random() * 72;
        fz = 74 + Math.random() * 48;
      } else if (zone === 1) {
        fx = -76 + Math.random() * 70;
        fz = -122 + Math.random() * 48;
      } else {
        fx = -104 + Math.random() * 38;
        fz = -48 + Math.random() * 102;
      }
      if (fx > shorelineX(fz) - 3.2) continue;
      if (distToRail(fx, fz) < 2.9) continue;
      flowerPts.push([fx, fz]);
    }
    const flowerMesh = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerPts.length);
    const flowerPalette = [0xffffff, 0xffd54f, 0xff9ec4, 0x9bd7ff, 0xd1b3ff, 0xfff3b0];
    flowerPts.forEach((pt, idx) => {
      const y = getTerrainHeight(pt[0], pt[1]);
      dummy.position.set(pt[0], y + 0.16 + Math.random() * 0.12, pt[1]);
      dummy.rotation.set(Math.random() * 0.5, Math.random() * Math.PI, Math.random() * 0.5);
      const sc = 0.75 + Math.random() * 0.7;
      dummy.scale.set(sc, sc * 0.72, sc);
      dummy.updateMatrix();
      flowerMesh.setMatrixAt(idx, dummy.matrix);
      color.setHex(flowerPalette[idx % flowerPalette.length]);
      flowerMesh.setColorAt(idx, color);
    });
    if (flowerMesh.instanceColor) flowerMesh.instanceColor.needsUpdate = true;
    beachWorld.add(flowerMesh);

    // C. Instanced Coastal Pines & Sakura Trees (2 draw calls: trunks + crowns!)
    const treePts = [];
    for (let i = 0; i < 160 && treePts.length < 58; i++) {
      const zone = i % 3;
      let gx, gz;
      if (zone === 0) { // South meadow edges (keep ocean sightline open!)
        gx = -96 + Math.random() * 68;
        gz = 84 + Math.random() * 42;
      } else if (zone === 1) { // North blossom meadow
        gx = -86 + Math.random() * 58;
        gz = -128 + Math.random() * 42;
      } else { // West highland valley
        gx = -114 + Math.random() * 28;
        gz = -62 + Math.random() * 124;
      }
      if (gx > shorelineX(gz) - 9.0) continue; // Keep oceanview open!
      if (distToRail(gx, gz) < 4.5) continue;
      if (Math.hypot(gx + 26, gz - 98) < 9) continue; // Clear around South gazebo
      treePts.push([gx, gz, zone === 1 ? 1 : 0]);
    }
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.30, 2.8, 6);
    trunkGeo.translate(0, 1.4, 0);
    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x6e4b30 });
    const crownGeo = new THREE.ConeGeometry(1.75, 4.2, 7);
    crownGeo.translate(0, 4.2, 0);
    const crownMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treePts.length);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treePts.length);
    const crownCols = [0x3ca347, 0x2e8c3d, 0x52b84a, 0xffb7d5, 0xffd1e6];
    treePts.forEach((pt, idx) => {
      const y = getTerrainHeight(pt[0], pt[1]);
      const sc = 0.85 + Math.random() * 0.65;
      dummy.position.set(pt[0], y - 0.1, pt[1]);
      dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      trunks.setMatrixAt(idx, dummy.matrix);
      crowns.setMatrixAt(idx, dummy.matrix);
      color.setHex(pt[2] === 1 && idx % 2 === 0 ? crownCols[3 + (idx % 2)] : crownCols[idx % 3]);
      crowns.setColorAt(idx, color);
    });
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
    trunks.castShadow = true; crowns.castShadow = true; crowns.receiveShadow = true;
    beachWorld.add(trunks);
    beachWorld.add(crowns);

    // D. South & North Wooden Oceanview Decks (overlooking the sea!)
    const deckMat = new THREE.MeshLambertMaterial({ color: 0xb68652 });
    const postMat = new THREE.MeshLambertMaterial({ color: 0x8a5e36 });
    const lanMat = new THREE.MeshBasicMaterial({ color: 0xffe49c });
    function buildViewDeck(zCenter, labelXOffset) {
      const dx = shorelineX(zCenter) - 3.6 + (labelXOffset || 0);
      const dy = getTerrainHeight(dx, zCenter) + 0.35;
      const g = new THREE.Group();
      g.position.set(dx, dy, zCenter);
      const floor = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.24, 9.6), deckMat);
      floor.receiveShadow = true; floor.castShadow = true;
      g.add(floor);
      // Support stilts grounded into sand/grass
      for (const sx of [-3.2, 3.2]) {
        for (const sz of [-4.4, 0, 4.4]) {
          const stilt = new THREE.Mesh(new THREE.BoxGeometry(0.26, 2.2, 0.26), postMat);
          stilt.position.set(sx, -1.0, sz);
          g.add(stilt);
        }
      }
      // East seaside railing
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 9.4), postMat);
      rail.position.set(3.45, 0.92, 0);
      g.add(rail);
      for (const sz of [-4.4, -2.2, 0, 2.2, 4.4]) {
        const rp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.0, 0.16), postMat);
        rp.position.set(3.45, 0.5, sz);
        g.add(rp);
      }
      // Cozy wooden bench facing the sea
      const bSeat = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.12, 3.0), deckMat);
      bSeat.position.set(1.5, 0.52, 0); bSeat.castShadow = true;
      const bBack = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.55, 3.0), postMat);
      bBack.position.set(1.12, 0.82, 0); bBack.castShadow = true;
      g.add(bSeat, bBack);
      sitSpots.push({ dim: "beach", x: dx + 1.5, z: zCenter, y: dy, yaw: Math.PI / 2, seatH: 0.59, label: "Bangku Dek Laut" });
      // Warm corner lantern posts
      for (const sz of [-4.4, 4.4]) {
        const lp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.4, 0.16), postMat);
        lp.position.set(3.45, 1.2, sz); g.add(lp);
        const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 0.28), lanMat);
        bulb.position.set(3.45, 2.42, sz); g.add(bulb);
      }
      beachWorld.add(g);
    }
    buildViewDeck(98, 0);    // South Oceanview Meadow Deck
    buildViewDeck(-104, 0);  // North Blossom Meadow Deck

    // E. Scenic South Oceanview Meadow Gazebo at (-26, 98)
    const gzX = -26, gzZ = 98;
    const gzY = getTerrainHeight(gzX, gzZ);
    const gzGrp = new THREE.Group();
    gzGrp.position.set(gzX, gzY, gzZ);
    const gzBase = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 4.1, 0.32, 8), new THREE.MeshLambertMaterial({ color: 0xe6ddd0 }));
    gzBase.position.y = 0.16; gzBase.receiveShadow = true; gzGrp.add(gzBase);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 3.3, 6), new THREE.MeshLambertMaterial({ color: 0xf7f2ea }));
      col.position.set(Math.cos(ang) * 3.1, 1.75, Math.sin(ang) * 3.1);
      col.castShadow = true; gzGrp.add(col);
    }
    const gzRoof = new THREE.Mesh(new THREE.ConeGeometry(4.5, 2.1, 8), new THREE.MeshLambertMaterial({ color: 0x5ca4d9 }));
    gzRoof.position.y = 4.25; gzRoof.castShadow = true; gzGrp.add(gzRoof);
    beachWorld.add(gzGrp);

    // F. 3 Distant Highland Windmills (West Ridge!)
    const millWall = new THREE.MeshLambertMaterial({ color: 0xf7f1e6 });
    const millRoof = new THREE.MeshLambertMaterial({ color: 0xc95d47 });
    const sailMat = new THREE.MeshLambertMaterial({ color: 0xfff9f0, side: THREE.DoubleSide });
    [[-90, -28], [-94, 18], [-86, 62]].forEach(([mx, mz]) => {
      const my = getTerrainHeight(mx, mz);
      const mg = new THREE.Group();
      mg.position.set(mx, my, mz);
      mg.rotation.y = Math.PI * 0.48;
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 2.2, 10.5, 8), millWall);
      tower.position.y = 5.25; tower.castShadow = true; tower.receiveShadow = true;
      mg.add(tower);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(1.65, 2.2, 8), millRoof);
      cap.position.y = 11.4; cap.castShadow = true;
      mg.add(cap);
      const rotor = new THREE.Group();
      rotor.position.set(0, 9.2, 1.55);
      for (let i = 0; i < 4; i++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.95, 5.4, 0.08), sailMat);
        blade.position.y = 2.8;
        const arm = new THREE.Group();
        arm.rotation.z = (i / 4) * Math.PI * 2;
        arm.add(blade);
        rotor.add(arm);
      }
      mg.add(rotor);
      meadowMillRotors.push(rotor);
      beachWorld.add(mg);
    });

    // G. 10 Gliding Coastal Seagulls above the expanded meadows
    const wingGeo = new THREE.BufferGeometry();
    const wv = new Float32Array([-0.85, 0.14, 0,  0, 0, 0.18,  0, 0, -0.18,  0, 0, 0.18,  0.85, 0.14, 0,  0, 0, -0.18]);
    wingGeo.setAttribute("position", new THREE.BufferAttribute(wv, 3));
    wingGeo.computeVertexNormals();
    const gullMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    for (let i = 0; i < 10; i++) {
      const gull = new THREE.Mesh(wingGeo, gullMat);
      const cx = i < 5 ? -4 : -22;
      const cz = -92 + (i % 5) * 48;
      gull.userData = { cx, cz, rad: 12 + Math.random() * 14, y: 12 + Math.random() * 7, spd: 0.28 + Math.random() * 0.22, ph: Math.random() * Math.PI * 2 };
      beachWorld.add(gull);
      meadowSeagulls.push(gull);
    }

    // H. Update location badge text smoothly as Klee explores each zone
    const dimBadgeEl = document.getElementById("dim-badge");
    const dimSpan = dimBadgeEl ? dimBadgeEl.querySelector("span") : null;
    let lastZoneName = "";
    function updateMeadowAnim() {
      const now = performance.now() * 0.001;
      for (let i = 0; i < meadowMillRotors.length; i++) {
        meadowMillRotors[i].rotation.z = now * (0.45 + i * 0.08);
      }
      for (let i = 0; i < meadowSeagulls.length; i++) {
        const g = meadowSeagulls[i], d = g.userData;
        const a = now * d.spd + d.ph;
        g.position.set(d.cx + Math.cos(a) * d.rad, d.y + Math.sin(now * 2.2 + d.ph) * 0.6, d.cz + Math.sin(a) * d.rad);
        g.rotation.y = -a;
        g.rotation.z = Math.sin(now * 5.0 + d.ph) * 0.28;
      }
      if (dimSpan && player) {
        const px = player.position.x, pz = player.position.z;
        let zName = "Pantai Sunny Shore";
        if (pz > 70) zName = "Padang Rumput Selatan";
        else if (pz < -72) zName = "Padang Rumput Utara";
        else if (px < -62) zName = "Lembah Kincir Angin";
        else if (px > 12 && pz < -20 && pz > -50) zName = "Pulau Mercusuar";
        if (zName !== lastZoneName) {
          lastZoneName = zName;
          dimSpan.textContent = zName;
        }
      }
      requestAnimationFrame(updateMeadowAnim);
    }
    requestAnimationFrame(updateMeadowAnim);
  })();


  // ------------------------------------------------------------------
  // 15. Interactive Water Ripples & Splash Audio (Helio G88 Safe!)
  //     Triggers when player steps into, walks in, or jumps into water
  // ------------------------------------------------------------------
  (function initWaterSplashSystem() {
    const WATER_SURFACE_Y = 0.04;
    let splashNoiseBuf = null;
    function ensureSplashNoise() {
      if (splashNoiseBuf || !audioCtx) return;
      const len = Math.floor(audioCtx.sampleRate * 0.45);
      splashNoiseBuf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
      const data = splashNoiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.35));
      }
    }

    function sfxWaterSplash(intensity) {
      if (muted || !audioCtx) return;
      ensureSplashNoise();
      if (!splashNoiseBuf) return;
      const now = audioCtx.currentTime;
      const k = Math.max(0.25, Math.min(1.25, intensity || 0.7));

      // Layer 1: Wet body splash (sweeping bandpass)
      const s1 = audioCtx.createBufferSource();
      s1.buffer = splashNoiseBuf;
      const bp = audioCtx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(420 + Math.random() * 140, now);
      bp.frequency.exponentialRampToValueAtTime(980 + Math.random() * 220, now + 0.08);
      bp.frequency.exponentialRampToValueAtTime(340, now + 0.28);
      bp.Q.value = 1.4;
      const g1 = audioCtx.createGain();
      g1.gain.setValueAtTime(0.0001, now);
      g1.gain.linearRampToValueAtTime(0.20 * k, now + 0.015);
      g1.gain.exponentialRampToValueAtTime(0.0001, now + 0.26 * k + 0.12);
      s1.connect(bp).connect(g1).connect(audioCtx.destination);
      s1.start(now);
      s1.stop(now + 0.42);

      // Layer 2: Crisp foam/droplet spray (highpass)
      const s2 = audioCtx.createBufferSource();
      s2.buffer = splashNoiseBuf;
      const hp = audioCtx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.setValueAtTime(1650 + Math.random() * 450, now);
      const g2 = audioCtx.createGain();
      g2.gain.setValueAtTime(0.0001, now);
      g2.gain.linearRampToValueAtTime(0.11 * k, now + 0.01);
      g2.gain.exponentialRampToValueAtTime(0.0001, now + 0.20 * k + 0.08);
      s2.connect(hp).connect(g2).connect(audioCtx.destination);
      s2.start(now);
      s2.stop(now + 0.34);
    }

    // Object-pooled flat ripple rings (max 12 active, super cheap!)
    const ringGeo = new THREE.RingGeometry(0.45, 0.62, 24);
    ringGeo.rotateX(-Math.PI / 2);
    const ripplePool = [];
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xe6fbff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      const m = new THREE.Mesh(ringGeo, mat);
      m.visible = false;
      beachWorld.add(m);
      ripplePool.push({ mesh: m, mat, age: 0, life: 0.9, maxScale: 3.0, active: false });
    }
    let rippleIdx = 0;

    // Object-pooled 3D splash droplets (24 tiny low-poly cubes)
    const dropGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
    const dropMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 });
    const dropPool = [];
    for (let i = 0; i < 24; i++) {
      const dm = new THREE.Mesh(dropGeo, dropMat);
      dm.visible = false;
      beachWorld.add(dm);
      dropPool.push({ mesh: dm, vx: 0, vy: 0, vz: 0, age: 0, life: 0.5, active: false });
    }
    let dropIdx = 0;

    function spawnRipple(x, z, maxScale, life) {
      const r = ripplePool[rippleIdx];
      rippleIdx = (rippleIdx + 1) % ripplePool.length;
      r.active = true;
      r.age = 0;
      r.life = life || 0.95;
      r.maxScale = maxScale || 3.2;
      r.mesh.position.set(x, WATER_SURFACE_Y, z);
      r.mesh.scale.setScalar(0.35);
      r.mat.opacity = 0.82;
      r.mesh.visible = true;
    }

    function spawnDroplets(x, z, count, power) {
      for (let i = 0; i < count; i++) {
        const d = dropPool[dropIdx];
        dropIdx = (dropIdx + 1) % dropPool.length;
        const ang = Math.random() * Math.PI * 2;
        const spd = (0.8 + Math.random() * 1.9) * power;
        d.active = true;
        d.age = 0;
        d.life = 0.36 + Math.random() * 0.28;
        d.vx = Math.cos(ang) * spd;
        d.vz = Math.sin(ang) * spd;
        d.vy = (2.1 + Math.random() * 2.4) * power;
        d.mesh.position.set(x, WATER_SURFACE_Y + 0.08, z);
        const sc = 0.7 + Math.random() * 0.85;
        d.mesh.scale.setScalar(sc);
        d.mesh.visible = true;
      }
    }

    function triggerSplash(x, z, big) {
      if (big) {
        spawnRipple(x, z, 5.2, 1.25);
        spawnRipple(x, z, 3.1, 0.85);
        spawnDroplets(x, z, 12, 1.15);
        sfxWaterSplash(1.0);
      } else {
        spawnRipple(x, z, 2.9, 0.92);
        spawnDroplets(x, z, 4, 0.62);
        sfxWaterSplash(0.46);
      }
    }

    let wasInWater = false;
    let lastPx = 0, lastPz = 0;
    let stepTimer = 0;
    let prevTime = performance.now();

    function updateWaterSplashes(now) {
      const dt = Math.min((now - prevTime) / 1000, 0.05);
      prevTime = now;

      // Update active ripple rings
      for (let i = 0; i < ripplePool.length; i++) {
        const r = ripplePool[i];
        if (!r.active) continue;
        r.age += dt;
        const t = r.age / r.life;
        if (t >= 1) {
          r.active = false;
          r.mesh.visible = false;
        } else {
          const ease = 1 - Math.pow(1 - t, 2);
          const sc = 0.35 + ease * (r.maxScale - 0.35);
          r.mesh.scale.setScalar(sc);
          r.mat.opacity = 0.80 * (1 - t);
        }
      }

      // Update active splash droplets
      for (let i = 0; i < dropPool.length; i++) {
        const d = dropPool[i];
        if (!d.active) continue;
        d.age += dt;
        if (d.age >= d.life || d.mesh.position.y < -0.05) {
          d.active = false;
          d.mesh.visible = false;
        } else {
          d.vy -= 9.8 * dt;
          d.mesh.position.x += d.vx * dt;
          d.mesh.position.y += d.vy * dt;
          d.mesh.position.z += d.vz * dt;
        }
      }

      // Detect player touching the ocean water (x > shorelineX(z) and feet near/below surface)
      if (player) {
        const px = player.position.x;
        const py = player.position.y;
        const pz = player.position.z;
        const onOceanSide = px > shorelineX(pz) - 0.35;
        const touchingSurface = py <= 0.42;
        const inWater = onOceanSide && touchingSurface;

        const movedDist = Math.hypot(px - lastPx, pz - lastPz);
        const speed = movedDist / Math.max(dt, 0.008);
        lastPx = px;
        lastPz = pz;

        if (inWater && !wasInWater) {
          // Big splash right when stepping or landing in the water!
          triggerSplash(px, pz, true);
          stepTimer = 0.28;
        } else if (inWater && speed > 0.7) {
          stepTimer -= dt;
          if (stepTimer <= 0) {
            triggerSplash(px, pz, speed > 7.5);
            stepTimer = speed > 6.0 ? 0.24 : 0.36;
          }
        }
        wasInWater = inWater;
      }

      requestAnimationFrame(updateWaterSplashes);
    }
    requestAnimationFrame(updateWaterSplashes);
  })();


  // ------------------------------------------------------------------
  // 16. Aesthetic Hillside Butterflies (kupu-kupu.glb)
  //     Split once into Left Wing / Right Wing / Body for real flapping
  //     Tiny realistic scale (0.22–0.36m wingspan), flocks + solo,
  //     GTA SA distance culling (< 52m) for Helio G88 smoothness!
  // ------------------------------------------------------------------
  (function initHillsideButterflies() {
    if (typeof THREE.GLTFLoader !== "function") return;
    const loader = new THREE.GLTFLoader();

    function buildSplitButterflyGeos(srcGeo) {
      const g = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
      const pos = g.attributes.position;
      const uv = g.attributes.uv;
      const nrm = g.attributes.normal;

      // Measure center X so wings hinge right at butterfly spine
      let minX = 1e9, maxX = -1e9;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
      }
      const midX = (minX + maxX) * 0.5;

      function makeBucket() { return { p: [], u: [], n: [] }; }
      const bL = makeBucket(), bR = makeBucket(), bB = makeBucket();

      for (let i = 0; i < pos.count; i += 3) {
        const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3 - midX;
        const target = cx < -0.18 ? bL : (cx > 0.18 ? bR : bB);
        for (let k = 0; k < 3; k++) {
          const idx = i + k;
          target.p.push(pos.getX(idx) - midX, pos.getY(idx), pos.getZ(idx));
          if (uv) target.u.push(uv.getX(idx), uv.getY(idx));
          if (nrm) target.n.push(nrm.getX(idx), nrm.getY(idx), nrm.getZ(idx));
        }
      }

      function toGeo(b) {
        if (b.p.length === 0) return null;
        const bg = new THREE.BufferGeometry();
        bg.setAttribute("position", new THREE.Float32BufferAttribute(b.p, 3));
        if (b.u.length) bg.setAttribute("uv", new THREE.Float32BufferAttribute(b.u, 2));
        if (b.n.length) bg.setAttribute("normal", new THREE.Float32BufferAttribute(b.n, 3));
        else bg.computeVertexNormals();
        return bg;
      }

      const span = Math.max(0.01, maxX - minX);
      return { left: toGeo(bL), right: toGeo(bR), body: toGeo(bB), span };
    }

    loader.load("./assets/kupu-kupu.glb", function (gltf) {
      let srcMesh = null;
      gltf.scene.traverse(function (o) {
        if (o.isMesh && !srcMesh) srcMesh = o;
      });
      if (!srcMesh || !srcMesh.geometry) return;

      const mat = Array.isArray(srcMesh.material) ? srcMesh.material[0].clone() : srcMesh.material.clone();
      mat.side = THREE.DoubleSide;
      if (mat.map) mat.map.anisotropy = 1;
      if (mat.alphaTest === 0 && mat.transparent) mat.alphaTest = 0.25;

      const parts = buildSplitButterflyGeos(srcMesh.geometry);
      const targetWingBase = 1.0 / parts.span; // normalize wingspan to 1.0m, then scale to 0.22–0.36m!

      // Mix of FLOCKS (bergerombol) and SOLO (sendiri) across hillside meadows
      const spawns = [];
      // Flock 1: South Oceanview Meadow Hillside (6)
      for (let i = 0; i < 6; i++) spawns.push({ cx: -28, cz: 94, r: 5.5, solo: false });
      // Flock 2: North Blossom Meadow Hillside (5)
      for (let i = 0; i < 5; i++) spawns.push({ cx: -30, cz: -94, r: 5.0, solo: false });
      // Flock 3: West Highland Windmill Ridge (6)
      for (let i = 0; i < 6; i++) spawns.push({ cx: -80, cz: -14, r: 6.5, solo: false });
      // Flock 4: Central Scenic Hill behind cottage (4)
      for (let i = 0; i < 4; i++) spawns.push({ cx: -24, cz: -12, r: 4.8, solo: false });
      // Solo drifting butterflies (7)
      [[-56, -42], [-64, 58], [-16, 48], [-48, -82], [-92, 42], [-18, 110], [-36, -4]].forEach(([x, z]) => {
        spawns.push({ cx: x, cz: z, r: 8.5, solo: true });
      });

      const butterflies = [];
      for (let i = 0; i < spawns.length; i++) {
        const sp = spawns[i];
        const root = new THREE.Group();
        const scaleWrap = new THREE.Group();
        // Tiny realistic butterfly wingspan: 0.22m – 0.36m (NEVER giant!)
        const wingSpan = sp.solo ? (0.28 + Math.random() * 0.08) : (0.22 + Math.random() * 0.11);
        scaleWrap.scale.setScalar(targetWingBase * wingSpan);
        root.add(scaleWrap);

        let leftPivot = null, rightPivot = null;
        if (parts.body) {
          const bm = new THREE.Mesh(parts.body, mat);
          bm.castShadow = false; bm.receiveShadow = false;
          scaleWrap.add(bm);
        }
        if (parts.left) {
          leftPivot = new THREE.Group();
          const lm = new THREE.Mesh(parts.left, mat);
          lm.castShadow = false; lm.receiveShadow = false;
          leftPivot.add(lm);
          scaleWrap.add(leftPivot);
        }
        if (parts.right) {
          rightPivot = new THREE.Group();
          const rm = new THREE.Mesh(parts.right, mat);
          rm.castShadow = false; rm.receiveShadow = false;
          rightPivot.add(rm);
          scaleWrap.add(rightPivot);
        }

        const ang = Math.random() * Math.PI * 2;
        const rad = Math.random() * sp.r;
        const bx = sp.cx + Math.cos(ang) * rad;
        const bz = sp.cz + Math.sin(ang) * rad;
        root.position.set(bx, getTerrainHeight(bx, bz) + 1.4, bz);
        beachWorld.add(root);

        butterflies.push({
          root, leftPivot, rightPivot,
          cx: sp.cx, cz: sp.cz,
          radX: sp.r * (0.65 + Math.random() * 0.55),
          radZ: sp.r * (0.65 + Math.random() * 0.55),
          altBase: 0.95 + Math.random() * 1.45,
          orbitAng: ang,
          orbitSpd: (sp.solo ? 0.24 : 0.36) + (Math.random() * 0.22) * (Math.random() > 0.5 ? 1 : -1),
          flapFreq: 11.5 + Math.random() * 4.5,
          phase: Math.random() * Math.PI * 2,
          glidePhase: Math.random() * Math.PI * 2,
          prevX: bx, prevZ: bz
        });
      }

      let lastT = performance.now();
      function animateButterflies(now) {
        const dt = Math.min((now - lastT) / 1000, 0.05);
        lastT = now;
        const t = now * 0.001;
        const px = player ? player.position.x : 0;
        const pz = player ? player.position.z : 0;

        for (let i = 0; i < butterflies.length; i++) {
          const b = butterflies[i];
          // GTA SA distance culling (< 52m) so distant hills cost 0 GPU!
          const dist2 = (b.root.position.x - px) ** 2 + (b.root.position.z - pz) ** 2;
          if (dist2 > 52 * 52) {
            b.root.visible = false;
            continue;
          }
          b.root.visible = true;

          // Smooth organic fluttering orbit path
          b.orbitAng += b.orbitSpd * dt;
          const wobble = Math.sin(t * 1.7 + b.phase) * 0.95;
          const nx = b.cx + Math.cos(b.orbitAng) * b.radX + Math.sin(t * 0.9 + b.phase) * 1.15;
          const nz = b.cz + Math.sin(b.orbitAng) * b.radZ + wobble * 0.85;
          const ny = getTerrainHeight(nx, nz) + b.altBase + Math.sin(t * 3.1 + b.phase) * 0.38;

          // Face flight direction
          const vx = nx - b.prevX;
          const vz = nz - b.prevZ;
          if (vx * vx + vz * vz > 0.00001) {
            b.root.rotation.y = Math.atan2(vx, vz);
          }
          b.prevX = nx;
          b.prevZ = nz;
          b.root.position.set(nx, ny, nz);
          b.root.rotation.z = Math.sin(t * 2.3 + b.phase) * 0.14;
          b.root.rotation.x = 0.08 + Math.sin(t * 3.1 + b.phase) * 0.10;

          // Realistic butterfly flap: fast flutter bursts + brief gentle glides
          const burst = Math.sin(t * 1.4 + b.glidePhase);
          const amp = burst > -0.45 ? 0.78 : 0.22;
          const flap = Math.sin(t * b.flapFreq + b.phase) * amp + 0.22;
          if (b.leftPivot) b.leftPivot.rotation.z = -flap;
          if (b.rightPivot) b.rightPivot.rotation.z = flap;
        }
        requestAnimationFrame(animateButterflies);
      }
      requestAnimationFrame(animateButterflies);
    }, undefined, function (err) {
      console.warn("Butterfly GLB load error:", err);
    });
  })();


  // Sistem Inventory, Storage & Save
  if (window.SunnyInventory) {
    window.SunnyInventory.init({
      player: player, scene: scene, state: state,
      toast: showToast, terrainY: getTerrainHeight
    });
  }

})();
