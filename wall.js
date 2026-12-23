// The wall at the end of the test: a quiet white wall with a small square door.
// Cover the laptop's camera with something (a shirt) and the door slides into the wall,
// a green shirt comes through from our side, lands on a conveyor and is carried away.
// The door closes; the conveyor keeps running behind the wall, muffled, until S.
//
// Keys while the wall is up:  O = put the shirt in by hand (if the camera fails)
//                             S = stop the conveyor sound      D = camera debug
// Nothing from the camera is kept or sent: it is shrunk to 32x24 pixels and only its brightness is read.
(function () {
  'use strict';
  const T = window.THREE;
  if (!T) { window.Wall = { show() {}, hide() {}, shown: false }; return; }
  const lin = hex => new T.Color(hex).convertSRGBToLinear();

  // ---------------------------------------------------------------- scene
  const HOLE = 0.5, H2 = HOLE / 2;            // the opening, metres
  const FACE = 0.02, POCKET = 0.06, DEPTH = 0.15;
  const BELT_Y = -0.19, BELT_Z = -0.4, BELT_W = 0.44, BELT_SPEED = 0.2, TILT = 0.24;   // the belt leans toward us

  let renderer, scene, cam, door, beltTex, shirtGeo, shirtMat, shirtDepth, built = false;
  const cv = document.createElement('canvas');
  cv.id = 'wall';
  cv.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;display:block;opacity:0;transition:opacity 3s ease;pointer-events:none;z-index:5;background:#e9e6e0';

  function noiseCanvas(w, h, base, spread, grain) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'), im = x.createImageData(w, h), d = im.data;
    for (let k = 0; k < w * h; k++) {
      const v = base + (Math.random() - 0.5) * spread + (Math.random() < grain ? -spread : 0);
      d[k * 4] = d[k * 4 + 1] = d[k * 4 + 2] = Math.max(0, Math.min(255, v)); d[k * 4 + 3] = 255;
    }
    x.putImageData(im, 0, 0); return c;
  }
  function tex(canvas, rx, ry, srgb) {
    const t = new T.CanvasTexture(canvas);
    t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rx, ry);
    if (srgb) t.encoding = T.sRGBEncoding;
    t.anisotropy = 4; return t;
  }

  function build() {
    built = true;
    document.body.appendChild(cv);
    renderer = new T.WebGLRenderer({ canvas: cv, antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.outputEncoding = T.sRGBEncoding;
    renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
    scene = new T.Scene();
    scene.background = lin(0xe9e6e0);
    cam = new T.PerspectiveCamera(34, 16 / 9, 0.05, 20);
    cam.position.set(0, 0.42, 1.95); cam.lookAt(0, -0.03, 0);

    // plaster: near-white with a faint grain
    const plaster = new T.MeshStandardMaterial({
      color: lin(0xefece6), roughness: 0.93, metalness: 0,
      map: tex(noiseCanvas(256, 256, 246, 10, 0.004), 6, 6, true),
      bumpMap: tex(noiseCanvas(256, 256, 128, 60, 0), 10, 10, false), bumpScale: 0.0012
    });
    const inside = new T.MeshStandardMaterial({ color: lin(0xb9b4ab), roughness: 0.95 });
    const box = (w, h, d, x, y, z, mat) => {
      const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; scene.add(m); return m;
    };
    // the face of the wall, a thin skin around the opening
    box(8, 2.5 - H2, FACE, 0, (2.5 + H2) / 2, -FACE / 2, plaster);
    box(8, 2.5 - H2, FACE, 0, -(2.5 + H2) / 2, -FACE / 2, plaster);
    box(4 - H2, HOLE, FACE, -(4 + H2) / 2, 0, -FACE / 2, plaster);
    box(4 - H2, HOLE, FACE, (4 + H2) / 2, 0, -FACE / 2, plaster);
    // behind the face: the body of the wall. On the left a slot is left open, the pocket the door slides into.
    box(8, 2.5 - H2, DEPTH - FACE, 0, (2.5 + H2) / 2, -(FACE + DEPTH) / 2, inside);
    box(8, 2.5 - H2, DEPTH - FACE, 0, -(2.5 + H2) / 2, -(FACE + DEPTH) / 2, inside);
    box(4 - H2, HOLE, DEPTH - FACE, (4 + H2) / 2, 0, -(FACE + DEPTH) / 2, inside);
    box(4 - H2, HOLE, DEPTH - POCKET, -(4 + H2) / 2, 0, -(POCKET + DEPTH) / 2, inside);
    // a dark back to the pocket slot, so the gap reads as depth
    box(0.6, HOLE, 0.004, -H2 - 0.3, 0, -POCKET + 0.002, new T.MeshStandardMaterial({ color: lin(0x2a2826), roughness: 1 }));

    // the door: same plaster, a hair smaller than the opening so a shadow line shows around it
    door = box(HOLE - 0.008, HOLE - 0.008, 0.03, 0, 0, -0.015, plaster.clone());
    door.material.color = lin(0xf1eee8);
    door.userData = { z: -0.015, x: 0 };

    // the tunnel behind the wall (seen from inside only)
    const tunnel = new T.Mesh(new T.BoxGeometry(6, 0.9, 0.7),
      new T.MeshStandardMaterial({ color: lin(0x77716a), roughness: 0.9, side: T.BackSide }));
    tunnel.position.set(0, -0.08, -DEPTH - 0.35); tunnel.receiveShadow = true; scene.add(tunnel);

    // the conveyor: rubber belt with ridges, steel rails along both edges
    const bc = document.createElement('canvas'); bc.width = 256; bc.height = 64;
    const bx = bc.getContext('2d');
    bx.fillStyle = '#8f8c86'; bx.fillRect(0, 0, 256, 64);
    for (let i = 0; i < 256; i += 16) { bx.fillStyle = '#77746e'; bx.fillRect(i, 0, 3, 64); bx.fillStyle = '#a09d97'; bx.fillRect(i + 3, 0, 2, 64); }
    beltTex = tex(bc, 24, 1, true);
    const conv = new T.Group(); conv.position.set(0, BELT_Y, BELT_Z); conv.rotation.x = TILT; scene.add(conv);
    const belt = new T.Mesh(new T.BoxGeometry(6, 0.04, BELT_W),
      [0, 1, 2, 3, 4, 5].map(i => new T.MeshStandardMaterial(i === 2 ? { map: beltTex, roughness: 0.8 } : { color: lin(0x5b5955), roughness: 0.9 })));
    belt.position.y = -0.02; belt.receiveShadow = true; conv.add(belt);
    const steel = new T.MeshStandardMaterial({ color: lin(0x9a9c9e), roughness: 0.35, metalness: 0.85 });
    [-1, 1].forEach(s => { const r = new T.Mesh(new T.BoxGeometry(6, 0.05, 0.018), steel); r.position.set(0, 0.008, s * (BELT_W / 2 + 0.01)); r.castShadow = r.receiveShadow = true; conv.add(r); });

    // light: a soft daylight on the wall, and a warm strip inside
    scene.add(new T.HemisphereLight(lin(0xffffff), lin(0xcfc9bf), 0.62));
    const sun = new T.DirectionalLight(lin(0xfff8ee), 0.72);
    sun.position.set(-1.4, 2.6, 2.4); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.radius = 4;
    Object.assign(sun.shadow.camera, { left: -1.4, right: 1.4, top: 1.2, bottom: -1.2, near: 0.5, far: 7 });
    scene.add(sun);
    const strip = new T.SpotLight(lin(0xffe2bd), 1.9, 2.4, 1.2, 0.8, 1.2);
    strip.position.set(0.1, 0.24, BELT_Z + 0.12); strip.target.position.set(0, BELT_Y, BELT_Z);
    strip.castShadow = true; strip.shadow.mapSize.set(1024, 1024); strip.shadow.bias = -0.0008;
    scene.add(strip, strip.target);

    // the shirt: a t-shirt cut out of a cloth, crumpled
    const sc = document.createElement('canvas'); sc.width = sc.height = 256;
    const sx = sc.getContext('2d');
    sx.fillStyle = '#000'; sx.fillRect(0, 0, 256, 256); sx.fillStyle = '#fff';
    sx.beginPath();
    [[96, 22], [112, 34], [144, 34], [160, 22], [214, 46], [246, 104], [204, 122], [190, 100], [192, 238], [64, 238], [66, 100], [52, 122], [10, 104], [42, 46]]
      .forEach(([x, y], i) => i ? sx.lineTo(x, y) : sx.moveTo(x, y));
    sx.closePath(); sx.fill();
    sx.fillStyle = '#000'; sx.beginPath(); sx.ellipse(128, 22, 26, 16, 0, 0, Math.PI); sx.fill();   // neck
    const alpha = new T.CanvasTexture(sc);
    shirtGeo = new T.PlaneGeometry(0.4, 0.4, 56, 56);
    const pos = shirtGeo.attributes.position;
    const h = (x, y) => Math.sin(x * 23.1 + Math.sin(y * 11.7) * 2) * Math.cos(y * 19.3 + x * 4.1);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      let z = 0.012 * h(x, y) + 0.006 * h(x * 2.3 + 1, y * 2.1 - 2) + 0.003 * h(x * 5.1, y * 4.7);
      z += 0.03 * Math.exp(-Math.pow((y + 0.02 - x * 0.4) / 0.035, 2));          // one big fold across the body
      z -= 0.035 * Math.max(0, Math.abs(x) - 0.12) / 0.08 * (y > 0.05 ? 1 : 0);  // sleeves droop
      pos.setZ(i, z);
    }
    shirtGeo.computeVertexNormals();
    shirtMat = new T.MeshStandardMaterial({
      color: lin(0x2f3e2c), roughness: 0.97, side: T.DoubleSide, alphaMap: alpha, alphaTest: 0.5,
      bumpMap: tex(noiseCanvas(512, 512, 128, 90, 0), 1, 1, false), bumpScale: 0.0012   // repeat 1: in r128 every map on a material shares one repeat
    });
    shirtDepth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, alphaMap: alpha, alphaTest: 0.5 });

    addEventListener('resize', size); size();
  }
  function size() {
    if (!renderer) return;
    renderer.setSize(innerWidth, innerHeight, false);
    cam.aspect = innerWidth / innerHeight;
    // keep the same stretch of wall in view on any screen shape
    cam.fov = cam.aspect >= 16 / 9 ? 34 : 2 * Math.atan(Math.tan(17 * Math.PI / 180) * (16 / 9) / cam.aspect) * 180 / Math.PI;
    cam.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------- sound (made here, nothing loaded)
  let ac = null, master, wallLP, convBus, motor, clickT = null, nextClick = 0;
  function noiseBuf(brown) {
    const n = ac.sampleRate * 2, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; }
    return b;
  }
  function audio() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
    master = ac.createGain(); master.gain.value = 0.9;
    wallLP = ac.createBiquadFilter(); wallLP.type = 'lowpass'; wallLP.frequency.value = 320; wallLP.Q.value = 0.4;
    wallLP.connect(master); master.connect(ac.destination);
    convBus = ac.createGain(); convBus.gain.value = 0; convBus.connect(wallLP);
    const loop = (buf, type, f, q, g) => {
      const s = ac.createBufferSource(); s.buffer = buf; s.loop = true;
      const fl = ac.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
      const gn = ac.createGain(); gn.gain.value = g;
      s.connect(fl); fl.connect(gn); gn.connect(convBus); s.start(); return gn;
    };
    loop(noiseBuf(true), 'lowpass', 170, 0.7, 0.55);       // rumble
    loop(noiseBuf(false), 'bandpass', 2600, 0.6, 0.025);   // belt hiss
    motor = ac.createOscillator(); motor.type = 'sawtooth'; motor.frequency.value = 20;
    const mf = ac.createBiquadFilter(); mf.type = 'lowpass'; mf.frequency.value = 240;
    const mg = ac.createGain(); mg.gain.value = 0.09;
    motor.connect(mf); mf.connect(mg); mg.connect(convBus); motor.start();
  }
  function burst(t, dur, type, f, q, g, decay) {
    const s = ac.createBufferSource(); s.buffer = burst.buf || (burst.buf = noiseBuf(false));
    const fl = ac.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const gn = ac.createGain(); gn.gain.setValueAtTime(g, t); gn.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    s.connect(fl); fl.connect(gn); return { s, gn, start(dest) { gn.connect(dest); s.start(t, Math.random(), dur); } };
  }
  function thump(t, f, g, decay, dest) {
    const o = ac.createOscillator(); o.frequency.setValueAtTime(f * 1.6, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.05);
    const gn = ac.createGain(); gn.gain.setValueAtTime(g, t); gn.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    o.connect(gn); gn.connect(dest || master); o.start(t); o.stop(t + decay + 0.05);
  }
  function conveyorOn() {
    if (!ac) return;
    const t = ac.currentTime;
    convBus.gain.cancelScheduledValues(t); convBus.gain.setTargetAtTime(1, t, 0.35);
    motor.frequency.cancelScheduledValues(t); motor.frequency.setValueAtTime(motor.frequency.value, t); motor.frequency.linearRampToValueAtTime(47, t + 1.2);
    if (!clickT) { nextClick = t + 0.3; clickT = setInterval(scheduleClicks, 60); }
  }
  function scheduleClicks() {   // the rollers knocking, a little unevenly
    if (!ac) return;
    while (nextClick < ac.currentTime + 0.25) {
      burst(nextClick, 0.03, 'bandpass', 1500 + Math.random() * 500, 2.5, 0.16 * (0.8 + Math.random() * 0.4), 0.05).start(convBus);
      if (Math.random() < 0.3) thump(nextClick + 0.01, 70, 0.05, 0.08, convBus);
      nextClick += 0.21 + Math.random() * 0.05;
    }
  }
  function conveyorOff(fade) {
    if (!ac) return;
    const t = ac.currentTime;
    convBus.gain.cancelScheduledValues(t); convBus.gain.setTargetAtTime(0, t, fade / 3);
    motor.frequency.linearRampToValueAtTime(18, t + fade);
    setTimeout(() => { clearInterval(clickT); clickT = null; }, fade * 1000);
    belt.on = false; belt.stopAt = performance.now(); belt.fade = fade;
  }
  function muffle(open, dur) {     // the conveyor heard through an open door, or through the wall
    if (!ac) return;
    const t = ac.currentTime;
    wallLP.frequency.cancelScheduledValues(t); wallLP.frequency.setValueAtTime(wallLP.frequency.value, t);
    wallLP.frequency.exponentialRampToValueAtTime(open ? 9000 : 320, t + dur);
  }
  function servo(dur) {            // the door's motor
    if (!ac) return;
    const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(), f = ac.createBiquadFilter();
    o.type = 'triangle'; o.frequency.setValueAtTime(170, t); o.frequency.linearRampToValueAtTime(240, t + dur * 0.5); o.frequency.linearRampToValueAtTime(190, t + dur);
    f.type = 'lowpass'; f.frequency.value = 900;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.07, t + 0.08); g.gain.setValueAtTime(0.07, t + dur - 0.1); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    o.connect(f); f.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
    burst(t, dur, 'bandpass', 700, 1.2, 0.05, dur).start(master);
  }

  // ---------------------------------------------------------------- the moment
  const belt = { on: false, v: 0, stopAt: 0, fade: 1 };
  let vt = null;                 // test clock (only set by _sim)
  const now_ = () => vt != null ? vt : performance.now();
  let state = 'idle';            // idle -> opening -> open -> closing -> closed (-> opening again)
  let tl = null;                 // timeline of the current insertion
  const shirts = [];

  function ease(x) { x = Math.max(0, Math.min(1, x)); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }
  function insert() {
    if (!shown || (state !== 'idle' && state !== 'closed')) return;
    audio();
    state = 'opening'; tl = { t0: now_(), landed: false };
    const t = ac ? ac.currentTime : 0;
    if (ac) { thump(t, 140, 0.18, 0.09); servo(1.25); muffle(true, 0.9); }
    belt.on = true; conveyorOn();
    // the shirt comes in from our side
    const m = new T.Mesh(shirtGeo, shirtMat); m.customDepthMaterial = shirtDepth;
    m.castShadow = true; m.receiveShadow = true; m.visible = false;
    m.userData = { phase: 'wait', spin: (Math.random() - 0.5) * 0.6, x: 0 };
    scene.add(m); shirts.push(m);
  }
  function closeDoor() {
    state = 'closing'; tl.closeAt = now_();
    if (ac) { servo(1.15); muffle(false, 1.3); }
  }
  function stopSound() { conveyorOff(2.5); }

  // the door: first it sinks back a centimetre, then slides left into the wall
  const OPEN_SINK = 350, OPEN_SLIDE = 1100, FLY = 1300;
  function step(now) {
    if (!tl) return;
    const e = now - tl.t0;
    if (state === 'opening' || state === 'open') {
      const sink = ease(e / OPEN_SINK), slide = ease((e - OPEN_SINK) / OPEN_SLIDE);
      door.position.z = -0.015 - 0.025 * sink;
      door.position.x = -HOLE * 1.02 * slide;
      if (state === 'opening' && e > OPEN_SINK + OPEN_SLIDE) state = 'open';
    }
    if (state === 'closing') {
      const c = now - tl.closeAt, slide = ease(c / OPEN_SLIDE), rise = ease((c - OPEN_SLIDE) / OPEN_SINK);
      door.position.x = -HOLE * 1.02 * (1 - slide);
      door.position.z = -0.04 + 0.025 * rise;
      if (c > OPEN_SLIDE && !tl.thunked) { tl.thunked = true; if (ac) { thump(ac.currentTime, 95, 0.35, 0.16); burst(ac.currentTime, 0.1, 'lowpass', 500, 0.7, 0.12, 0.12).start(master); } }
      if (c > OPEN_SLIDE + OPEN_SINK) { state = 'closed'; door.position.set(0, 0, -0.015); }
    }
  }
  const P0 = new T.Vector3(0.16, -0.62, 1.45), P1 = new T.Vector3(0.05, 0.2, 0.45), P2 = new T.Vector3(0, 0.02, -0.16), P3 = new T.Vector3(0, BELT_Y + 0.036, BELT_Z + 0.009);
  function bez(a, b, c, d, t, out) {
    const u = 1 - t;
    return out.set(0, 0, 0).addScaledVector(a, u * u * u).addScaledVector(b, 3 * u * u * t).addScaledVector(c, 3 * u * t * t).addScaledVector(d, t * t * t);
  }
  function moveShirts(now, dt) {
    for (let i = shirts.length - 1; i >= 0; i--) {
      const m = shirts[i], u = m.userData;
      if (u.phase === 'wait' && tl && now - tl.t0 > OPEN_SINK + OPEN_SLIDE * 0.55) { u.phase = 'fly'; u.t0 = now; m.visible = true; }
      if (u.phase === 'fly') {
        const f = Math.min(1, (now - u.t0) / FLY), k = 1 - Math.pow(1 - f, 1.6);
        bez(P0, P1, P2, P3, k, m.position);
        // held up to us at first, then it tips over and lies down on the belt
        m.rotation.set((-Math.PI / 2 + TILT) * ease(f * 1.1) + 0.25 * (1 - f), u.spin * f, 0.35 * (1 - f) + Math.sin(f * 5) * 0.08 * (1 - f));
        m.scale.set(1, 1, 1);
        if (f >= 1) { u.phase = 'land'; u.t0 = now; if (ac) burst(ac.currentTime, 0.2, 'lowpass', 650, 0.7, 0.3, 0.2).start(master); }
      } else if (u.phase === 'land' || u.phase === 'ride') {
        if (u.phase === 'land') {            // it flops a little as it settles
          const s = Math.min(1, (now - u.t0) / 260);
          m.scale.set(1 + 0.05 * Math.sin(s * Math.PI), 1 + 0.05 * Math.sin(s * Math.PI), 1 - 0.4 * Math.sin(s * Math.PI));
          if (s >= 1) { u.phase = 'ride'; m.scale.set(1, 1, 1); }
        }
        m.position.x -= belt.v * dt;
        if (state === 'open' && m.position.x < -H2 - 0.3 && tl && !tl.closeAt) closeDoor();
        if (m.position.x < -3) { scene.remove(m); shirts.splice(i, 1); }
      }
    }
  }

  // ---------------------------------------------------------------- the camera: is something held over it?
  let video = null, stream = null, probe = null, px = null, base = null, coveredSince = 0, needUncover = false, uncoveredSince = 0;
  let debugOn = false, dbg = null, lastL = 0, lastS = 0;
  async function armCamera() {
    if (stream || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 320 }, height: { ideal: 240 } }, audio: false });
      if (!shown) { stopCamera(); return; }
      video = document.createElement('video'); video.muted = true; video.playsInline = true; video.srcObject = stream;
      await video.play();
      probe = document.createElement('canvas'); probe.width = 32; probe.height = 24;
      px = probe.getContext('2d', { willReadFrequently: true });
      base = null;
    } catch (e) { stream = null; note('המצלמה לא זמינה: O מכניס ידנית'); }
  }
  function stopCamera() {
    if (stream) stream.getTracks().forEach(t => t.stop());
    stream = null; video = null;
  }
  function watch(now) {
    if (!video || !px || video.readyState < 2) return;
    px.drawImage(video, 0, 0, 32, 24);
    const d = px.getImageData(0, 0, 32, 24).data;
    let sum = 0, sq = 0;
    for (let k = 0; k < d.length; k += 4) { const l = d[k] * 0.3 + d[k + 1] * 0.59 + d[k + 2] * 0.11; sum += l; sq += l * l; }
    const n = d.length / 4, L = sum / n, S = Math.sqrt(Math.max(0, sq / n - L * L));
    lastL = L; lastS = S;
    if (base == null) base = L;
    // covered: much darker than the room, or a flat colour with no detail in it
    const covered = L < base * 0.45 || (S < 9 && L < base * 0.8);
    if (!covered) { base = base * 0.97 + L * 0.03; coveredSince = 0; if (!uncoveredSince) uncoveredSince = now; }
    else { uncoveredSince = 0; if (!coveredSince) coveredSince = now; }
    if (needUncover && uncoveredSince && now - uncoveredSince > 600) needUncover = false;
    if (!needUncover && coveredSince && now - coveredSince > 250 && (state === 'idle' || state === 'closed')) { needUncover = true; insert(); }
    if (debugOn) drawDebug(covered);
  }
  function drawDebug(covered) {
    if (!dbg) {
      dbg = document.createElement('div');
      dbg.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:9;background:rgba(0,0,0,.6);color:#fff;font:12px/1.4 monospace;padding:8px;border-radius:6px;direction:ltr';
      document.body.appendChild(dbg);
    }
    if (probe && !dbg.firstChild) { probe.style.cssText = 'width:128px;height:96px;image-rendering:pixelated;display:block;margin-bottom:6px'; dbg.appendChild(probe); dbg.appendChild(document.createElement('span')); }
    if (dbg.lastChild) dbg.lastChild.textContent = 'light ' + lastL.toFixed(0) + ' / room ' + (base || 0).toFixed(0) + '  detail ' + lastS.toFixed(1) + (covered ? '  COVERED' : '') + '  ' + state;
  }
  let noteEl = null;
  function note(text) {
    if (!noteEl) { noteEl = document.createElement('div'); noteEl.style.cssText = 'position:fixed;right:3vw;bottom:3vh;z-index:9;font:12px "IBM Plex Sans Hebrew",Arial,sans-serif;color:#8a8278;transition:opacity 2s'; document.body.appendChild(noteEl); }
    noteEl.textContent = text; noteEl.style.opacity = 1; clearTimeout(note.t); note.t = setTimeout(() => noteEl.style.opacity = 0, 5000);
  }

  // ---------------------------------------------------------------- loop
  let shown = false, raf = 0, last = 0;
  function frame() {
    const now = now_();
    const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
    tick(now, dt);
    renderer.render(scene, cam);
    raf = requestAnimationFrame(frame);
  }
  function tick(now, dt) {
    // the belt speeds up and slows down with its motor
    const target = belt.on ? BELT_SPEED : 0;
    belt.v += (target - belt.v) * Math.min(1, dt * (belt.on ? 1.6 : 1.2));
    beltTex.offset.x += belt.v * dt * (24 / 6);
    step(now); moveShirts(now, dt); watch(now);
  }
  function show() {
    if (shown) return;
    if (!built) build();
    shown = true; state = 'idle';
    audio();
    requestAnimationFrame(() => { cv.style.opacity = 1; });
    last = 0; raf = requestAnimationFrame(frame);
    armCamera();
  }
  function hide() {
    shown = false; cancelAnimationFrame(raf); cv.style.opacity = 0;
    stopCamera();
    if (ac) { conveyorOff(0.6); muffle(false, 0.1); }
    belt.on = false; belt.v = 0; tl = null; state = 'idle';
    if (door) door.position.set(0, 0, -0.015);
    shirts.splice(0).forEach(m => scene.remove(m));
    if (dbg) { dbg.remove(); dbg = null; debugOn = false; }
  }

  addEventListener('keydown', e => {
    if (!shown) return;
    if (e.code === 'KeyO') insert();
    else if (e.code === 'KeyS') stopSound();
    else if (e.code === 'KeyD') { debugOn = !debugOn; if (!debugOn && dbg) { dbg.remove(); dbg = null; } }
  });

  window.Wall = { show, hide, insert, stopSound, get shown() { return shown; }, get state() { return state; },
    _sim(ms) { cancelAnimationFrame(raf); if (vt == null) vt = performance.now(); for (let k = 0; k < ms; k += 16) { vt += 16; tick(vt, 0.016); } renderer.render(scene, cam); },
    _peek() { return shirts.map(m => [m.userData.phase, m.visible, m.position.x.toFixed(2), m.position.y.toFixed(2), m.position.z.toFixed(2)]); } };
})();
