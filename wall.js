// The end of the test, drawn in pencil.
// A quiet wall with a small square door and a little screen beside it. Cover the laptop's camera with a
// shirt: the door slides into the wall, a green shirt comes through from our side and lands on a belt that
// runs deep into the wall. We follow it into the dark. Then we are in another room: a wardrobe, and next to
// it a row of clothes waiting, not folded. A small door opens, the shirt comes out as crumpled as it went
// in, joins the row, and the screen says "לטיפולך". The belt can still be heard behind the wall, until S.
//
// Keys while the wall is up:  O = put the shirt in by hand (if the camera fails)
//                             S = stop the conveyor sound      D = camera debug
// Nothing from the camera is kept or sent: it is shrunk to 32x24 pixels and only its brightness is read.
(function () {
  'use strict';
  const T = window.THREE;
  if (!T) { window.Wall = { show() {}, hide() {}, shown: false }; return; }
  const lin = hex => new T.Color(hex).convertSRGBToLinear();
  const grey = v => new T.MeshLambertMaterial({ color: lin(v) });

  // ---------------------------------------------------------------- dimensions (metres)
  const HOLE = 0.5, H2 = HOLE / 2, FACE = 0.02, POCKET = 0.06, DEPTH = 0.15;
  const BELT_Y = -0.19, BELT_W = 0.4, BELT_LEN = 7.5, BELT_SPEED = 0.3;
  const ROOM = new T.Vector3(30, 0, 0);                  // the second room stands apart; we reach it in the dark
  const HB = new T.Vector3(ROOM.x + 0.15, -0.12, 0);     // its small door
  const TRAY = new T.Vector3(HB.x + 0.65, -0.6, 0.2), TILT = Math.PI / 4;   // a tray under the door, leaning toward us

  let renderer, scene, cam, sun, rtColor, rtNormal, post, postScene, postCam, beltTex, built = false;
  let tray, doorA, doorB, shirtGeo, shirtMat, shirtDepth, scrA, scrB;
  const cv = document.createElement('canvas');
  cv.id = 'wall';
  cv.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;display:block;opacity:0;transition:opacity 3s ease;pointer-events:none;z-index:5;background:#ebe4d6';

  function noiseCanvas(w, h, base, spread) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'), im = x.createImageData(w, h), d = im.data;
    for (let k = 0; k < w * h; k++) { const v = base + (Math.random() - 0.5) * spread; d[k * 4] = d[k * 4 + 1] = d[k * 4 + 2] = v; d[k * 4 + 3] = 255; }
    x.putImageData(im, 0, 0); return c;
  }

  // ---------------------------------------------------------------- pieces
  function box(parent, w, h, d, x, y, z, mat) {
    const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m;
  }
  // a wall with a square opening at (cx, cy), its face at z = 0, and a pocket on the left for a sliding door
  function hatchWall(cx, cy, mat, inside) {
    const g = new T.Group(); g.position.set(cx, cy, 0); scene.add(g);
    box(g, 8, 2.5 - H2, FACE, 0, (2.5 + H2) / 2, -FACE / 2, mat);
    box(g, 8, 2.5 - H2, FACE, 0, -(2.5 + H2) / 2, -FACE / 2, mat);
    box(g, 4 - H2, HOLE + 0.01, FACE, -(4 + H2) / 2, 0, -FACE / 2, mat);   // a little taller, so no hairline shows at the seams
    box(g, 4 - H2, HOLE + 0.01, FACE, (4 + H2) / 2, 0, -FACE / 2, mat);
    box(g, 8, 2.5 - H2, DEPTH - FACE, 0, (2.5 + H2) / 2, -(FACE + DEPTH) / 2, inside);
    box(g, 8, 2.5 - H2, DEPTH - FACE, 0, -(2.5 + H2) / 2, -(FACE + DEPTH) / 2, inside);
    box(g, 4 - H2, HOLE, DEPTH - FACE, (4 + H2) / 2, 0, -(FACE + DEPTH) / 2, inside);
    box(g, 4 - H2, HOLE, DEPTH - POCKET, -(4 + H2) / 2, 0, -(POCKET + DEPTH) / 2, inside);
    return box(g, HOLE - 0.01, HOLE - 0.01, 0.03, 0, 0, -0.018, mat);   // the door, sitting 3 mm back
  }
  // a small screen on the wall; its words are drawn by the page on top, so they stay crisp
  function screenPanel(x, y, k) {
    const m = box(scene, 0.32 * k, 0.17 * k, 0.016, x, y, 0.008, grey(0x3b3a38));
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;z-index:6;display:none;align-items:center;justify-content:center;text-align:center;direction:rtl;' +
      'font-family:"IBM Plex Sans Hebrew",Arial,sans-serif;font-weight:700;color:#efe9dc;line-height:1.1;pointer-events:none;opacity:0;transition:opacity .4s;overflow:hidden;box-sizing:border-box;padding:0 4%';
    document.body.appendChild(el);
    return { m, el, w: 0.29 * k, h: 0.14 * k };
  }
  function say(s, text) {
    s.el.style.opacity = 0;
    clearTimeout(s.t); s.t = setTimeout(() => { s.el.textContent = text; s.el.style.opacity = text ? 1 : 0; }, 220);
  }
  // a crumpled cloth; the outline of a t-shirt, sweater or trousers is cut out of it
  function clothGeo(size, seed) {
    const g = new T.PlaneGeometry(size, size, 48, 48), pos = g.attributes.position;
    const h = (x, y) => Math.sin(x * 9.2 + Math.sin(y * 4.7 + seed) * 2) * Math.cos(y * 7.7 + x * 4.1 + seed);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) / size, y = pos.getY(i) / size;
      let z = 0.03 * h(x, y) + 0.015 * h(x * 2.3 + 1, y * 2.1 - 2) + 0.007 * h(x * 5.1, y * 4.7);
      z += 0.07 * Math.exp(-Math.pow((y + 0.05 - x * 0.4) / 0.09, 2));          // one big fold across the body
      z -= 0.08 * Math.max(0, Math.abs(x) - 0.3) / 0.2 * (y > 0.12 ? 1 : 0);    // sleeves droop
      pos.setZ(i, z * size);
    }
    g.computeVertexNormals(); return g;
  }
  function cutout(points, neck) {
    const sc = document.createElement('canvas'); sc.width = sc.height = 256;
    const sx = sc.getContext('2d');
    sx.fillStyle = '#000'; sx.fillRect(0, 0, 256, 256); sx.fillStyle = '#fff';
    sx.beginPath(); points.forEach(([x, y], i) => i ? sx.lineTo(x, y) : sx.moveTo(x, y)); sx.closePath(); sx.fill();
    if (neck) { sx.fillStyle = '#000'; sx.beginPath(); sx.ellipse(128, 22, 26, 16, 0, 0, Math.PI); sx.fill(); }
    return new T.CanvasTexture(sc);
  }
  const TEE = [[96, 22], [112, 34], [144, 34], [160, 22], [214, 46], [246, 104], [204, 122], [190, 100], [192, 238], [64, 238], [66, 100], [52, 122], [10, 104], [42, 46]];
  const SWEATER = [[96, 22], [112, 34], [144, 34], [160, 22], [208, 40], [250, 214], [222, 224], [192, 110], [192, 238], [64, 238], [64, 110], [34, 224], [6, 214], [48, 40]];
  const PANTS = [[70, 14], [186, 14], [204, 244], [146, 244], [128, 92], [110, 244], [52, 244]];
  function cloth(alpha, color, size, seed) {
    const mat = new T.MeshLambertMaterial({ color: lin(color), side: T.DoubleSide, alphaMap: alpha, alphaTest: 0.5 });
    const m = new T.Mesh(clothGeo(size, seed), mat);
    m.customDepthMaterial = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, alphaMap: alpha, alphaTest: 0.5 });
    m.castShadow = m.receiveShadow = true; return m;
  }

  function build() {
    built = true;
    document.body.appendChild(cv);
    renderer = new T.WebGLRenderer({ canvas: cv, antialias: false });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
    scene = new T.Scene(); scene.background = new T.Color(0xffffff);
    cam = new T.PerspectiveCamera(34, 16 / 9, 0.04, 40);

    const plaster = grey(0xeeeeee), inside = grey(0x9a9a9a);
    // ---- the living-room wall, and the tunnel behind it with a belt running away from us
    doorA = hatchWall(0, 0, plaster, inside);
    scrA = screenPanel(0.55, 0.02, 1);
    const tunnel = new T.Mesh(new T.BoxGeometry(0.72, 0.62, BELT_LEN + 0.6), new T.MeshLambertMaterial({ color: lin(0x8a8a8a), side: T.BackSide }));
    tunnel.position.set(0, 0, -DEPTH - (BELT_LEN + 0.6) / 2); tunnel.receiveShadow = true; scene.add(tunnel);
    const bc = document.createElement('canvas'); bc.width = 64; bc.height = 256;
    const bx = bc.getContext('2d'); bx.fillStyle = '#9c9c9c'; bx.fillRect(0, 0, 64, 256);
    for (let i = 0; i < 256; i += 32) { bx.fillStyle = '#4a4a4a'; bx.fillRect(0, i, 64, 6); }
    beltTex = new T.CanvasTexture(bc); beltTex.wrapS = beltTex.wrapT = T.RepeatWrapping; beltTex.repeat.set(1, BELT_LEN * 4);
    const belt = new T.Mesh(new T.BoxGeometry(BELT_W, 0.04, BELT_LEN),
      [0, 1, 2, 3, 4, 5].map(i => new T.MeshLambertMaterial(i === 2 ? { map: beltTex } : { color: lin(0x555555) })));
    belt.position.set(0, BELT_Y - 0.02, -DEPTH - BELT_LEN / 2 - 0.02); belt.receiveShadow = true; scene.add(belt);
    [-1, 1].forEach(s => box(scene, 0.02, 0.05, BELT_LEN, s * (BELT_W / 2 + 0.012), BELT_Y + 0.005, belt.position.z, grey(0xbdbdbd)));
    for (let k = 0; k < 4; k++) {                    // lamps along the tunnel's ceiling; the far end is dark
      const z = -0.9 - k * 1.1;
      const lamp = new T.Mesh(new T.BoxGeometry(0.22, 0.012, 0.05), new T.MeshBasicMaterial({ color: 0xffffff }));
      lamp.position.set(0, 0.305, z); scene.add(lamp);
      const pl = new T.PointLight(0xffffff, 0.55, 1.6, 2); pl.position.set(0, 0.25, z); scene.add(pl);
    }

    // ---- the other room: a wardrobe, a small door beside it, a bench with clothes waiting in a row
    doorB = hatchWall(HB.x, HB.y, plaster, inside);
    scrB = screenPanel(HB.x + 0.62, HB.y + 0.02, 1.45);
    const back = new T.Mesh(new T.BoxGeometry(0.7, 0.62, 0.5), new T.MeshLambertMaterial({ color: lin(0x6a6a6a), side: T.BackSide }));
    back.position.set(HB.x, HB.y, -DEPTH - 0.25); scene.add(back);
    box(scene, 12, 0.02, 6, ROOM.x, -1.21, 2.5, grey(0xf2f2f2));                 // floor
    box(scene, 12, 0.08, 0.015, ROOM.x, -1.16, 0.008, grey(0xd0d0d0));           // skirting
    const wood = grey(0xe4e4e4), W0 = HB.x - 0.85;                               // the wardrobe, left of the door
    box(scene, 0.9, 2.05, 0.56, W0, -1.2 + 1.025, 0.28, wood);
    box(scene, 0.44, 1.95, 0.02, W0 - 0.225, -1.2 + 1.03, 0.565, grey(0xe2e2e2));
    box(scene, 0.44, 1.95, 0.02, W0 + 0.225, -1.2 + 1.03, 0.565, grey(0xe2e2e2));
    [-1, 1].forEach(s => { const hnd = new T.Mesh(new T.CylinderGeometry(0.008, 0.008, 0.22, 8), grey(0x777777)); hnd.position.set(W0 + s * 0.03, -0.1, 0.59); scene.add(hnd); });
    tray = new T.Group(); tray.position.copy(TRAY); tray.rotation.x = TILT; scene.add(tray);
    box(tray, 2.0, 0.025, 0.46, 0, -0.0125, 0, wood);
    box(tray, 2.0, 0.06, 0.02, 0, 0.02, 0.23, wood);                              // the lip that holds them
    [-0.9, 0.9].forEach(dx => box(scene, 0.03, 0.3, 0.03, TRAY.x + dx, TRAY.y - 0.1, 0.06, wood));
    const teeA = cutout(TEE, true), swA = cutout(SWEATER, true), pA = cutout(PANTS, false);
    [[teeA, 0x9c9c9c, 0.36, 1], [pA, 0x707070, 0.42, 2], [swA, 0xb4b4b4, 0.4, 3], [teeA, 0x888888, 0.34, 4]].forEach(([a, c, s, seed], k) => {
      const m = cloth(a, c, s, seed);
      m.position.set(-0.2 + k * 0.38, 0.035, 0.02);
      m.rotation.set(-Math.PI / 2, 0, (k % 2 ? 0.25 : -0.2)); tray.add(m);
    });

    // ---- light: white only, so the one colour in the picture is the shirt
    scene.add(new T.HemisphereLight(0xffffff, 0xbdbdbd, 0.55));
    sun = new T.DirectionalLight(0xffffff, 0.75);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0005;
    Object.assign(sun.shadow.camera, { left: -2.2, right: 2.2, top: 1.8, bottom: -1.8, near: 0.5, far: 9 });
    scene.add(sun, sun.target);
    aimSun(0);

    // ---- the shirt
    const alpha = cutout(TEE, true);
    shirtGeo = clothGeo(0.4, 0);
    shirtMat = new T.MeshLambertMaterial({ color: lin(0x4f8a3e), side: T.DoubleSide, alphaMap: alpha, alphaTest: 0.5 });
    shirtDepth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, alphaMap: alpha, alphaTest: 0.5 });

    // ---- the pencil: the scene is drawn twice off-screen (light, then normals and depth) and sketched from both
    rtColor = new T.WebGLRenderTarget(4, 4);
    rtNormal = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType });
    const paper = new T.CanvasTexture(noiseCanvas(256, 256, 128, 255)); paper.wrapS = paper.wrapT = T.RepeatWrapping;
    post = new T.ShaderMaterial({
      uniforms: { tColor: { value: rtColor.texture }, tNormal: { value: rtNormal.texture }, tPaper: { value: paper },
                  res: { value: new T.Vector2(4, 4) }, dpr: { value: 1 }, boil: { value: 0 }, dark: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: PENCIL, depthTest: false, depthWrite: false
    });
    postScene = new T.Scene(); postCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    postScene.add(new T.Mesh(new T.PlaneGeometry(2, 2), post));

    addEventListener('resize', size); size();
  }
  function aimSun(room) {
    const ox = room ? ROOM.x : 0;
    sun.position.set(ox + (room ? 1.6 : -1.4), 2.8, 2.6); sun.target.position.set(ox, -0.3, 0);
  }
  function size() {
    if (!renderer) return;
    renderer.setSize(innerWidth, innerHeight, false);
    const w = cv.width, h = cv.height;
    rtColor.setSize(w, h); rtNormal.setSize(w, h);
    post.uniforms.res.value.set(w, h); post.uniforms.dpr.value = renderer.getPixelRatio();
    cam.aspect = innerWidth / innerHeight;
    cam.fov = cam.aspect >= 16 / 9 ? 34 : 2 * Math.atan(Math.tan(17 * Math.PI / 180) * (16 / 9) / cam.aspect) * 180 / Math.PI;
    cam.updateProjectionMatrix();
  }

  // outlines where normals or depth jump; hatching by how little light falls; a green pencil where there is colour
  const PENCIL = `
    uniform sampler2D tColor, tNormal, tPaper; uniform vec2 res; uniform float dpr, boil, dark; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), f.x), f.y); }
    float strokes(vec2 px, float ang, float sp, float t, float seed){
      vec2 d = vec2(cos(ang), sin(ang));
      float c = dot(px, vec2(-d.y, d.x)), a = dot(px, d);
      c += (n2(vec2(a * 0.015, seed * 9.1 + boil)) - 0.5) * 2.4;
      float f = abs(fract(c / sp) - 0.5) * sp;
      float w = mix(0.45, 1.25, t);
      float ln = 1.0 - smoothstep(w * 0.5, w * 0.5 + 0.9, f);
      float brk = smoothstep(0.22, 0.5, n2(vec2(a * 0.04 + floor(c / sp) * 7.3, seed * 3.1 + boil)));
      return ln * mix(0.35, 1.0, brk);
    }
    void main(){
      vec2 px = gl_FragCoord.xy / dpr, texel = 1.0 / res;
      vec2 wob = (vec2(n2(px * 0.06 + boil * 13.0), n2(px * 0.06 + 31.0 + boil * 7.0)) - 0.5) * 2.2 * texel * dpr;
      vec2 uv = vUv + wob;
      vec3 col = texture2D(tColor, uv).rgb;
      float lum = pow(max(dot(col, vec3(0.3, 0.59, 0.11)), 0.0), 1.0 / 2.2);
      float mx = max(col.r, max(col.g, col.b)), mn = min(col.r, min(col.g, col.b));
      float green = smoothstep(0.25, 0.5, mx > 0.002 ? (mx - mn) / mx : 0.0);
      float t = clamp((0.93 - lum) / 0.8, 0.0, 1.0);
      t = mix(t, 1.0, dark);
      vec4 c0 = texture2D(tNormal, uv); float e = 0.0; vec2 o = texel * dpr * 1.1;
      for (int i = 0; i < 4; i++) {
        vec2 off = i == 0 ? vec2(o.x, 0.0) : i == 1 ? vec2(-o.x, 0.0) : i == 2 ? vec2(0.0, o.y) : vec2(0.0, -o.y);
        vec4 cn = texture2D(tNormal, uv + off);
        e = max(e, length(cn.xyz - c0.xyz) * 1.3);
        e = max(e, abs(cn.w - c0.w) / max(0.15, min(cn.w, c0.w)) * 7.0);
      }
      float edge = smoothstep(0.3, 0.75, e) * mix(0.55, 1.0, n2(px * 0.04 + boil * 5.0));
      float ink = strokes(px, 0.785, 6.0, t, 1.0) * smoothstep(0.1, 0.28, t);
      ink = max(ink, strokes(px, -0.785, 6.0, t, 2.0) * smoothstep(0.38, 0.56, t));
      ink = max(ink, strokes(px, 0.12, 4.5, t, 3.0) * smoothstep(0.62, 0.8, t));
      ink = max(ink, smoothstep(0.84, 1.0, t) * 0.88);
      ink *= mix(0.55, 0.95, t);
      ink = max(ink, edge * mix(0.85, 0.0, dark));
      vec3 paper = vec3(0.922, 0.894, 0.839) * (0.95 + 0.05 * texture2D(tPaper, px / 256.0).r);
      paper = mix(paper, vec3(0.66, 0.76, 0.58), green * 0.55 * (1.0 - dark));
      vec3 inkC = mix(vec3(0.17, 0.155, 0.14), vec3(0.2, 0.36, 0.17), green * (1.0 - dark));
      gl_FragColor = vec4(mix(paper, inkC, ink), 1.0);
    }`;

  // the normal-and-depth pass: one small shader, which also cuts the clothes out of their cloth
  const nCache = new Map();
  function normalMat(m) {
    const key = (m.alphaMap ? m.alphaMap.uuid : '-') + m.side;
    if (nCache.has(key)) return nCache.get(key);
    const nm = new T.ShaderMaterial({
      uniforms: { aMap: { value: m.alphaMap || null }, useA: { value: m.alphaMap ? 1 : 0 } },
      vertexShader: 'varying vec3 vN; varying float vZ; varying vec2 vUv; void main(){ vUv = uv; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vZ = -mv.z; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform sampler2D aMap; uniform float useA; varying vec3 vN; varying float vZ; varying vec2 vUv; void main(){ if (useA > 0.5 && texture2D(aMap, vUv).g < 0.5) discard; vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n; gl_FragColor = vec4(n * 0.5 + 0.5, vZ); }',
      side: m.side
    });
    nCache.set(key, nm); return nm;
  }
  const swapped = [];
  function draw() {
    renderer.shadowMap.needsUpdate = true;
    renderer.setRenderTarget(rtColor); renderer.setClearColor(0xffffff, 1); renderer.clear(); renderer.render(scene, cam);
    scene.traverse(o => { if (o.isMesh && o.material) { swapped.push(o, o.material); o.material = Array.isArray(o.material) ? o.material.map(normalMat) : normalMat(o.material); } });
    renderer.setRenderTarget(rtNormal); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, cam);
    for (let k = 0; k < swapped.length; k += 2) swapped[k].material = swapped[k + 1];
    swapped.length = 0;
    renderer.setRenderTarget(null); renderer.render(postScene, postCam);
    placeScreens();
  }
  // keep each screen's words on top of its panel
  const pv = new T.Vector3();
  function placeScreens() {
    [scrA, scrB].forEach(s => {
      const p = s.m.position;
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, behind = false;
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => {
        pv.set(p.x + a * s.w / 2, p.y + b * s.h / 2, p.z + 0.009).project(cam);
        if (pv.z > 1 || pv.z < -1) behind = true;
        const X = (pv.x + 1) / 2 * innerWidth, Y = (1 - pv.y) / 2 * innerHeight;
        x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y);
      });
      const visible = shown && !behind && cam.position.z > p.z + 0.2 && x1 > 0 && x0 < innerWidth && Math.abs(cam.position.x - p.x) < 4;
      s.el.style.display = visible ? 'flex' : 'none';
      if (!visible) return;
      s.el.style.left = x0 + 'px'; s.el.style.top = y0 + 'px';
      s.el.style.width = (x1 - x0) + 'px'; s.el.style.height = (y1 - y0) + 'px';
      s.el.style.fontSize = Math.min((y1 - y0) * 0.36, (x1 - x0) * 0.13) + 'px';
      s.el.style.filter = 'opacity(' + (1 - post.uniforms.dark.value) + ')';
    });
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
      s.connect(fl); fl.connect(gn); gn.connect(convBus); s.start();
    };
    loop(noiseBuf(true), 'lowpass', 170, 0.7, 0.55);       // rumble
    loop(noiseBuf(false), 'bandpass', 2600, 0.6, 0.025);   // belt hiss
    motor = ac.createOscillator(); motor.type = 'sawtooth'; motor.frequency.value = 20;
    const mf = ac.createBiquadFilter(); mf.type = 'lowpass'; mf.frequency.value = 240;
    const mg = ac.createGain(); mg.gain.value = 0.09;
    motor.connect(mf); mf.connect(mg); mg.connect(convBus); motor.start();
  }
  function burst(t, dur, type, f, q, g, decay, dest) {
    if (!ac) return;
    const s = ac.createBufferSource(); s.buffer = burst.buf || (burst.buf = noiseBuf(false));
    const fl = ac.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const gn = ac.createGain(); gn.gain.setValueAtTime(g, t); gn.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    s.connect(fl); fl.connect(gn); gn.connect(dest || master); s.start(t, Math.random(), dur);
  }
  function thump(t, f, g, decay, dest) {
    if (!ac) return;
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
      burst(nextClick, 0.03, 'bandpass', 1500 + Math.random() * 500, 2.5, 0.16 * (0.8 + Math.random() * 0.4), 0.05, convBus);
      if (Math.random() < 0.3) thump(nextClick + 0.01, 70, 0.05, 0.08, convBus);
      nextClick += 0.21 + Math.random() * 0.05;
    }
  }
  function conveyorOff(fade) {
    if (!ac) return;
    const t = ac.currentTime;
    convBus.gain.cancelScheduledValues(t); convBus.gain.setTargetAtTime(0, t, fade / 3);
    motor.frequency.cancelScheduledValues(t); motor.frequency.setValueAtTime(motor.frequency.value, t); motor.frequency.linearRampToValueAtTime(18, t + fade);
    setTimeout(() => { clearInterval(clickT); clickT = null; }, fade * 1000);
  }
  function muffle(open, dur) {     // heard through an open door, or through the wall
    if (!ac) return;
    const t = ac.currentTime;
    wallLP.frequency.cancelScheduledValues(t); wallLP.frequency.setValueAtTime(wallLP.frequency.value, t);
    wallLP.frequency.exponentialRampToValueAtTime(open ? 9000 : 320, t + dur);
  }
  function servo(dur) {            // a door's motor
    if (!ac) return;
    const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(), f = ac.createBiquadFilter();
    o.type = 'triangle'; o.frequency.setValueAtTime(170, t); o.frequency.linearRampToValueAtTime(240, t + dur * 0.5); o.frequency.linearRampToValueAtTime(190, t + dur);
    f.type = 'lowpass'; f.frequency.value = 900;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.07, t + 0.08); g.gain.setValueAtTime(0.07, t + dur - 0.1); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    o.connect(f); f.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
    burst(t, dur, 'bandpass', 700, 1.2, 0.05, dur);
  }
  function blip() {                // a screen changing its words
    if (!ac) return;
    const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
    o.frequency.value = 1320; g.gain.setValueAtTime(0.05, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.15);
  }
  const plop = () => burst(ac ? ac.currentTime : 0, 0.2, 'lowpass', 650, 0.7, 0.3, 0.2);

  // ---------------------------------------------------------------- the sequence
  const belt = { on: false, v: 0 };
  let vt = null;                                   // test clock (only set by _sim)
  const now_ = () => vt != null ? vt : performance.now();
  let state = 'idle';                              // idle -> running -> done
  let t0 = 0, fired = {}, shirtA = null, shirtB = null;
  const ease = x => { x = Math.max(0, Math.min(1, x)); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
  // each beat, in ms after the camera is covered
  const AT = { fly: 750, landed: 2050, ask: 2600, answer: 4300, send: 5800, dolly: 7000, follow: 9400,
               dark: 12200, black: 13700, room: 15700, lit: 17200, doorB: 17800, out: 19300, rests: 20500, done: 21300, closeB: 23000 };
  const SINK = 350, SLIDE = 1100;
  const camA = { p: new T.Vector3(0, 0.42, 1.95), l: new T.Vector3(0, -0.03, 0) };
  const camB = { p: new T.Vector3(HB.x + 0.25, 0.08, 3.45), l: new T.Vector3(HB.x + 0.25, -0.3, 0) };
  const camLook = new T.Vector3();
  function newShirt() {
    const m = new T.Mesh(shirtGeo, shirtMat); m.customDepthMaterial = shirtDepth;
    m.castShadow = m.receiveShadow = true; m.visible = false; scene.add(m); return m;
  }

  function insert() {
    if (!shown || state !== 'idle') return;
    audio(); state = 'running'; t0 = now_(); fired = {};
    say(scrA, 'מזהה…'); blip();
    if (ac) { thump(ac.currentTime, 140, 0.18, 0.09); servo(1.25); muffle(true, 0.9); }
    belt.on = true; conveyorOn();
    shirtA = newShirt();
  }
  function once(k, e) { if (e >= AT[k] && !fired[k]) { fired[k] = true; return true; } return false; }
  const P0 = new T.Vector3(0.16, -0.6, 1.5), P1 = new T.Vector3(0.05, 0.22, 0.5), P2 = new T.Vector3(0, 0.02, -0.16), P3 = new T.Vector3(0, BELT_Y + 0.05, -0.42);
  const bez = (a, b, c, d, t, out) => { const u = 1 - t; return out.set(0, 0, 0).addScaledVector(a, u * u * u).addScaledVector(b, 3 * u * u * t).addScaledVector(c, 3 * u * t * t).addScaledVector(d, t * t * t); };
  const tmpP = new T.Vector3(), tmpL = new T.Vector3(), AHEAD = new T.Vector3(0, 0, -0.35);

  function run(e, dt) {
    if (e < 0) { cam.position.copy(camA.p); cam.lookAt(camA.l); return; }
    // the living-room door: sinks a centimetre, then slides into the wall
    doorA.position.z = -0.018 - 0.022 * ease(e / SINK);
    doorA.position.x = -HOLE * 1.02 * ease((e - SINK) / SLIDE);
    if (once('fly', e)) { shirtA.visible = true; say(scrA, 'חולצה ירוקה'); }
    if (shirtA && shirtA.visible) {
      if (e < AT.landed) {             // held up to us, then it tips over through the door onto the belt
        const f = Math.min(1, (e - AT.fly) / (AT.landed - AT.fly)), k = 1 - Math.pow(1 - f, 1.6);
        bez(P0, P1, P2, P3, k, shirtA.position);
        shirtA.rotation.set(-Math.PI / 2 * ease(f * 1.1) + 0.25 * (1 - f), 0.15 * f, 0.35 * (1 - f) + Math.sin(f * 5) * 0.08 * (1 - f));
      } else {
        const s = Math.min(1, (e - AT.landed) / 260);
        shirtA.scale.set(1 + 0.05 * Math.sin(s * Math.PI), 1 + 0.05 * Math.sin(s * Math.PI), 1 - 0.4 * Math.sin(s * Math.PI));
        shirtA.position.z -= belt.v * dt;
      }
    }
    if (once('landed', e)) plop();
    if (once('ask', e)) { say(scrA, 'נקייה או מלוכלכת?'); blip(); }
    if (once('answer', e)) { say(scrA, 'בערך.'); blip(); }
    if (once('send', e)) { say(scrA, 'נשלח לארון'); blip(); }
    // the camera: still; then in through the door after the shirt; then along the belt
    if (e < AT.dolly) { cam.position.copy(camA.p); camLook.copy(camA.l); }
    else if (e < AT.follow) {
      const f = ease((e - AT.dolly) / (AT.follow - AT.dolly));
      tmpP.set(0, 0.03, 0.3); cam.position.lerpVectors(camA.p, tmpP, f);
      camLook.lerpVectors(camA.l, shirtA.position, f);
    } else if (e < AT.room) {
      tmpP.set(0, BELT_Y + 0.2, shirtA.position.z + 0.6);
      cam.position.lerp(tmpP, Math.min(1, dt * 1.6));
      tmpL.copy(shirtA.position).add(AHEAD);
      camLook.lerp(tmpL, Math.min(1, dt * 3));
    }
    // into the dark, and out in the other room
    const D = post.uniforms.dark;
    if (e >= AT.dark && e < AT.room) D.value = ease((e - AT.dark) / (AT.black - AT.dark));
    if (once('room', e)) { aimSun(1); muffle(false, 0.5); scene.remove(shirtA); shirtB = newShirt(); }
    if (e >= AT.room) { cam.position.copy(camB.p); camLook.copy(camB.l); D.value = 1 - ease((e - AT.room) / (AT.lit - AT.room)); }
    // its small door opens; the shirt comes out as it went in, and joins the row
    if (e >= AT.doorB) {
      const c = e - AT.doorB, cl = e - AT.closeB;
      doorB.position.z = -0.018 - 0.022 * ease(c / SINK) * (cl < SLIDE ? 1 : 1 - ease((cl - SLIDE) / SINK));
      doorB.position.x = -HOLE * 1.02 * ease((c - SINK) / SLIDE) * (cl < 0 ? 1 : 1 - ease(cl / SLIDE));
    }
    if (once('doorB', e)) servo(1.25);
    if (once('out', e)) shirtB.visible = true;
    if (shirtB && shirtB.visible) {
      const f = Math.min(1, (e - AT.out) / (AT.rests - AT.out)), k = ease(f);
      tmpP.set(HB.x, HB.y - 0.08, -0.25); tmpL.set(-0.6, 0.04, 0.02); tray.localToWorld(tmpL);
      shirtB.position.lerpVectors(tmpP, tmpL, k);
      shirtB.position.y += Math.sin(Math.min(1, f * 1.4) * Math.PI) * 0.05 * (1 - f);
      shirtB.rotation.set((-Math.PI / 2 + TILT) * Math.min(1, 0.3 + k), 0, -0.15 * k);
      if (f >= 1) shirtB.scale.set(1, 1, 1 - 0.35 * Math.sin(Math.min(1, (e - AT.rests) / 260) * Math.PI));
    }
    if (once('rests', e)) plop();
    if (once('done', e)) { say(scrB, 'לטיפולך'); blip(); }
    if (once('closeB', e)) { servo(1.25); state = 'done'; }
    if (e >= AT.closeB + SLIDE && !fired.thunk) { fired.thunk = true; if (ac) thump(ac.currentTime, 95, 0.35, 0.16); }
    cam.lookAt(camLook);
  }

  // ---------------------------------------------------------------- the camera: is something held over it?
  let video = null, stream = null, probe = null, px = null, base = null, coveredSince = 0;
  let debugOn = false, dbg = null, lastL = 0, lastS = 0;
  async function armCamera() {
    if (stream || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 320 }, height: { ideal: 240 } }, audio: false });
      if (!shown || state !== 'idle') { stopCamera(); return; }
      video = document.createElement('video'); video.muted = true; video.playsInline = true; video.srcObject = stream;
      await video.play();
      probe = document.createElement('canvas'); probe.width = 32; probe.height = 24;
      px = probe.getContext('2d', { willReadFrequently: true }); base = null; coveredSince = 0;
    } catch (e) { stream = null; note('המצלמה לא זמינה: O מכניס ידנית'); }
  }
  function stopCamera() { if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; video = null; px = null; }
  function watch(now) {
    if (!video || !px || video.readyState < 2) return;
    px.drawImage(video, 0, 0, 32, 24);
    const d = px.getImageData(0, 0, 32, 24).data;
    let sum = 0, sq = 0;
    for (let k = 0; k < d.length; k += 4) { const l = d[k] * 0.3 + d[k + 1] * 0.59 + d[k + 2] * 0.11; sum += l; sq += l * l; }
    const n = d.length / 4, L = sum / n, S = Math.sqrt(Math.max(0, sq / n - L * L));
    lastL = L; lastS = S;
    if (base == null) base = L;
    const covered = L < base * 0.45 || (S < 9 && L < base * 0.8);   // much darker than the room, or a flat colour
    if (!covered) { base = base * 0.97 + L * 0.03; coveredSince = 0; } else if (!coveredSince) coveredSince = now;
    if (debugOn) drawDebug(covered);
    if (coveredSince && now - coveredSince > 250 && state === 'idle') { insert(); stopCamera(); }   // one shirt per showing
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
  function tick(now, dt) {
    belt.v += ((belt.on ? BELT_SPEED : 0) - belt.v) * Math.min(1, dt * 1.5);
    beltTex.offset.y -= belt.v * dt * 4;
    post.uniforms.boil.value = Math.floor(now / 125) % 64;   // the lines redraw themselves 8 times a second
    run(state === 'idle' ? -1 : now - t0, dt);
    watch(now);
  }
  function frame() {
    const now = now_(), dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
    tick(now, dt); draw();
    raf = requestAnimationFrame(frame);
  }
  function reset() {
    state = 'idle'; fired = {}; belt.on = false; belt.v = 0;
    doorA.position.set(0, 0, -0.018); doorB.position.set(0, 0, -0.018);
    [shirtA, shirtB].forEach(m => m && scene.remove(m)); shirtA = shirtB = null;
    post.uniforms.dark.value = 0; aimSun(0);
    cam.position.copy(camA.p); camLook.copy(camA.l); cam.lookAt(camLook);
    clearTimeout(scrA.t); clearTimeout(scrB.t);
    scrA.el.textContent = 'מוכן'; scrA.el.style.opacity = 1;
    scrB.el.textContent = ''; scrB.el.style.opacity = 0;
  }
  function show() {
    if (shown) return;
    if (!built) build();
    shown = true; reset();
    audio();
    requestAnimationFrame(() => { cv.style.opacity = 1; });
    last = 0; raf = requestAnimationFrame(frame);
    armCamera();
  }
  function hide() {
    shown = false; cancelAnimationFrame(raf); cv.style.opacity = 0;
    stopCamera();
    if (ac) { conveyorOff(0.6); muffle(false, 0.1); }
    if (built) { reset(); scrA.el.style.display = scrB.el.style.display = 'none'; }
    if (dbg) { dbg.remove(); dbg = null; debugOn = false; }
  }

  addEventListener('keydown', e => {
    if (!shown) return;
    if (e.code === 'KeyO') { insert(); stopCamera(); }
    else if (e.code === 'KeyS') conveyorOff(2.5);
    else if (e.code === 'KeyD') { debugOn = !debugOn; if (!debugOn && dbg) { dbg.remove(); dbg = null; } }
  });

  window.Wall = { show, hide, insert, get shown() { return shown; }, get state() { return state; },
    // for testing: run the clock forward without drawing every frame, then draw once
    _sim(ms) { cancelAnimationFrame(raf); if (vt == null) vt = performance.now(); for (let k = 0; k < ms; k += 16) { vt += 16; tick(vt, 0.016); } draw(); },
    _peek() { return { state, cam: cam.position.toArray().map(v => +v.toFixed(2)), a: shirtA && shirtA.position.toArray().map(v => +v.toFixed(2)), dark: +post.uniforms.dark.value.toFixed(2) }; } };
})();
