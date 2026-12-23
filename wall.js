// The end of the test, drawn in pencil.
// A quiet wall with a small square door and a little screen beside it. Cover the laptop's camera with a
// shirt: the door slides into the wall, a green shirt comes through from our side and lands on a belt that
// runs deep into the wall. We follow it into the dark. Then we are in another room: a wardrobe, and next to
// it a row of clothes waiting, not folded. A small door opens, the shirt comes out as crumpled as it went
// in, joins the row, and the screen says "לטיפולך". The belt can still be heard behind the wall, until S.
//
// It opens in the living room from the sketch and moves slowly to the door; then an open hand held close to
// the laptop's camera (or the camera covered) starts it.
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
  const FLOOR = -1.2, CEIL = 1.5;                       // the living room: the door sits 1.2 m above the floor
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
  // a box given by its ranges
  function span(parent, x0, x1, y0, y1, z0, z1, mat) { return box(parent, x1 - x0, y1 - y0, z1 - z0, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, mat); }
  // a wall with a square opening at (cx, cy), its face at z = 0, and a pocket on the left for a sliding door.
  // e: how far the wall reaches from the opening's centre, left, right, down, up.
  function hatchWall(cx, cy, mat, inside, e) {
    e = e || { l: 4, r: 4, b: 2.5, t: 2.5 };
    const g = new T.Group(); g.position.set(cx, cy, 0); scene.add(g);
    span(g, -e.l, e.r, H2, e.t, -FACE, 0, mat);
    span(g, -e.l, e.r, -e.b, -H2, -FACE, 0, mat);
    span(g, -e.l, -H2, -H2 - 0.005, H2 + 0.005, -FACE, 0, mat);   // a little taller, so no hairline shows at the seams
    span(g, H2, e.r, -H2 - 0.005, H2 + 0.005, -FACE, 0, mat);
    span(g, -e.l, e.r, H2, e.t, -DEPTH, -FACE, inside);
    span(g, -e.l, e.r, -e.b, -H2, -DEPTH, -FACE, inside);
    span(g, H2, e.r, -H2, H2, -DEPTH, -FACE, inside);
    span(g, -e.l, -H2, -H2, H2, -DEPTH, -POCKET, inside);
    return box(g, HOLE - 0.01, HOLE - 0.01, 0.03, 0, 0, -0.018, mat);   // the door, sitting 3 mm back
  }
  // a small screen on the wall; its words are drawn by the page on top, so they stay crisp
  function screenPanel(x, y) {   // small and upright, like the device in the sketches
    const m = box(scene, 0.06, 0.1, 0.012, x, y, 0.006, grey(0x3b3a38));   // the size of a light switch
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;z-index:6;display:none;align-items:center;justify-content:center;text-align:center;direction:rtl;' +
      'font-family:"IBM Plex Sans Hebrew",Arial,sans-serif;font-weight:700;color:#efe9dc;line-height:1.1;pointer-events:none;opacity:0;transition:opacity .4s;overflow:hidden;box-sizing:border-box;padding:0 4%';
    document.body.appendChild(el);
    return { m, el, w: 0.05, h: 0.085 };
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

  // ---- the living room from the sketch, simplified: TV wall, hallway, corridor with a door, dining table,
  //      kitchen with a window, a corner of the sofa, coffee table, rug, plants
  function plankFloor() {
    const c = document.createElement('canvas'); c.width = c.height = 512;
    const x = c.getContext('2d'); x.fillStyle = '#e2e2e2'; x.fillRect(0, 0, 512, 512);
    x.fillStyle = '#9c9c9c';
    for (let i = 0; i < 512; i += 64) { x.fillRect(i, 0, 2, 512); for (let k = 0; k < 3; k++) x.fillRect(i, (Math.random() * 512) | 0, 64, 2); }
    const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(3, 3); return t;
  }
  function leafAlpha() {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 64, 64); x.fillStyle = '#fff';
    x.beginPath(); x.ellipse(32, 32, 12, 30, 0, 0, Math.PI * 2); x.fill(); return new T.CanvasTexture(c);
  }
  let leafMat = null;
  function plant(x, y, z, size, n) {   // a few thin branches with leaves
    if (!leafMat) leafMat = new T.MeshLambertMaterial({ color: lin(0xb4b4b4), side: T.DoubleSide, alphaMap: leafAlpha(), alphaTest: 0.5 });
    const stem = grey(0x6e6e6e), g = new T.Group(); g.position.set(x, y, z); scene.add(g);
    for (let b = 0; b < n; b++) {
      const a = (b / n) * Math.PI * 2 + Math.random() * 0.5, lean = 0.25 + Math.random() * 0.45, len = size * (0.7 + Math.random() * 0.5);
      const br = new T.Group(); br.rotation.set(Math.sin(a) * lean, 0, Math.cos(a) * lean); g.add(br);
      const st = new T.Mesh(new T.CylinderGeometry(0.004, 0.006, len, 5), stem); st.position.y = len / 2; br.add(st);
      for (let k = 0; k < 6; k++) {
        const lf = new T.Mesh(new T.PlaneGeometry(size * 0.12, size * 0.22), leafMat);
        lf.position.set(0, len * (0.3 + k * 0.12), 0);
        lf.rotation.set(0.6 * (k % 2 ? 1 : -1), Math.random() * 3, (k % 2 ? 0.9 : -0.9));
        lf.translateY(size * 0.1); br.add(lf);
      }
    }
    return g;
  }
  function vase(x, y, z, r, h) {
    const v = new T.Mesh(new T.SphereGeometry(r, 16, 12), grey(0xe8e8e8)); v.scale.y = h / (2 * r);
    v.position.set(x, y + h / 2, z); v.castShadow = v.receiveShadow = true; scene.add(v); return v;
  }
  function chair(x, z, face) {        // face: +1 looks toward +x, -1 toward -x
    const w = grey(0xdedede), g = new T.Group(); g.position.set(x, FLOOR, z); g.rotation.y = face > 0 ? -Math.PI / 2 : Math.PI / 2; scene.add(g);
    box(g, 0.44, 0.04, 0.42, 0, 0.46, 0, w);
    [[-0.19, -0.18], [0.19, -0.18], [-0.19, 0.18], [0.19, 0.18]].forEach(([a, b]) => box(g, 0.03, 0.46, 0.03, a, 0.23, b, w));
    box(g, 0.03, 0.42, 0.03, -0.19, 0.67, 0.19, w); box(g, 0.03, 0.42, 0.03, 0.19, 0.67, 0.19, w);
    box(g, 0.44, 0.16, 0.025, 0, 0.8, 0.2, w);
  }
  function livingRoom(plaster) {
    const wallM = grey(0xf0f0f0), wood = grey(0xe0e0e0);
    const floor = new T.Mesh(new T.PlaneGeometry(10, 11), new T.MeshLambertMaterial({ map: plankFloor() }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(0, FLOOR, 2.8); floor.scale.set(1.15, 1.1, 1); floor.receiveShadow = true; scene.add(floor);
    const ceil = new T.Mesh(new T.PlaneGeometry(10, 11), new T.MeshBasicMaterial({ color: 0xeeeeee }));
    ceil.rotation.x = Math.PI / 2; ceil.position.set(0, CEIL, 2.8); ceil.scale.set(1.15, 1.1, 1); scene.add(ceil);
    // the partition with the door has two short sides going back
    span(scene, -1.27, -1.25, FLOOR, CEIL, -1.3, 0, wallM);
    span(scene, 1.8, 1.82, FLOOR, CEIL, -1.3, 0, wallM);
    span(scene, -1.25, 1.8, FLOOR, FLOOR + 0.07, 0, 0.012, grey(0xdadada));          // skirting
    // left: the TV wall, nearer to us
    span(scene, -5.2, -2.05, FLOOR, CEIL, 0.9, 1.3, wallM);
    span(scene, -2.05, -1.27, FLOOR, CEIL, -1.4, -1.3, grey(0xd2d2d2));             // the hallway's end, in shadow
    span(scene, -2.07, -2.05, FLOOR, CEIL, -1.4, 0.9, wallM);
    box(scene, 1.35, 0.78, 0.05, -3.05, 0.2, 1.33, grey(0x3c3c3c));                 // the TV
    span(scene, -4.1, -2.15, FLOOR + 0.42, FLOOR + 0.78, 1.3, 1.72, wood);           // floating console
    span(scene, -3.5, -3.48, FLOOR + 0.44, FLOOR + 0.76, 1.3, 1.725, grey(0xcfcfcf));
    span(scene, -2.8, -2.78, FLOOR + 0.44, FLOOR + 0.76, 1.3, 1.725, grey(0xcfcfcf));
    vase(-2.45, FLOOR + 0.78, 1.5, 0.11, 0.22); plant(-2.45, FLOOR + 0.98, 1.5, 0.5, 7);
    span(scene, -3.9, -3.5, FLOOR + 0.78, FLOOR + 0.84, 1.4, 1.65, grey(0xd6d6d6));  // books on the console
    // right of the partition: a corridor to a door
    span(scene, 1.82, 2.7, FLOOR, CEIL, -2.6, -2.55, wallM);
    span(scene, 2.05, 2.5, FLOOR, FLOOR + 2.05, -2.55, -2.53, grey(0xc2c2c2));       // the door at its end
    box(scene, 0.06, 0.015, 0.03, 2.12, FLOOR + 1.0, -2.51, grey(0x666666));
    span(scene, 2.7, 4.2, FLOOR, CEIL, -1.3, -0.6, wallM);                           // tall cupboards
    // the kitchen along the right wall, with a window
    span(scene, 4.2, 4.25, FLOOR, CEIL, -1.3, 7, wallM);
    span(scene, 3.55, 4.2, FLOOR, FLOOR + 0.88, -0.6, 3.4, wood);
    span(scene, 3.5, 4.2, FLOOR + 0.88, FLOOR + 0.92, -0.6, 3.45, grey(0xf2f2f2));
    for (let z = -0.6; z < 3.4; z += 0.6) span(scene, 3.548, 3.552, FLOOR + 0.05, FLOOR + 0.85, z - 0.003, z + 0.003, grey(0xb8b8b8));
    const win = new T.Mesh(new T.PlaneGeometry(1.5, 0.95), new T.MeshBasicMaterial({ color: 0xffffff }));
    win.rotation.y = -Math.PI / 2; win.position.set(4.19, 0.35, 1.8); scene.add(win);
    span(scene, 4.1, 4.19, -0.14, -0.1, 1.05, 2.55, grey(0xcfcfcf)); span(scene, 4.1, 4.19, 0.8, 0.84, 1.05, 2.55, grey(0xcfcfcf));
    span(scene, 4.1, 4.19, -0.14, 0.84, 1.03, 1.07, grey(0xcfcfcf)); span(scene, 4.1, 4.19, -0.14, 0.84, 2.53, 2.57, grey(0xcfcfcf));
    const tap = new T.Mesh(new T.TorusGeometry(0.07, 0.008, 6, 12, Math.PI), grey(0x8a8a8a)); tap.position.set(3.95, FLOOR + 1.0, 1.9); tap.rotation.y = Math.PI / 2; scene.add(tap);
    vase(3.85, FLOOR + 0.92, 0.6, 0.06, 0.2); plant(3.85, FLOOR + 1.1, 0.6, 0.45, 6);
    // the dining table and its chairs
    span(scene, 1.55, 2.45, FLOOR + 0.72, FLOOR + 0.76, 1.3, 3.5, wood);
    [[1.62, 1.38], [2.38, 1.38], [1.62, 3.42], [2.38, 3.42]].forEach(([a, b]) => span(scene, a - 0.025, a + 0.025, FLOOR, FLOOR + 0.72, b - 0.025, b + 0.025, wood));
    [1.75, 2.4, 3.05].forEach(z => { chair(1.3, z, 1); chair(2.7, z, -1); });
    const bowl = new T.Mesh(new T.SphereGeometry(0.16, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), grey(0xe6e6e6));
    bowl.position.set(2.0, FLOOR + 0.84, 2.3); bowl.castShadow = true; scene.add(bowl);
    for (let k = 0; k < 5; k++) { const f = new T.Mesh(new T.SphereGeometry(0.045, 10, 8), grey(0xcacaca)); f.position.set(2.0 + Math.cos(k * 1.3) * 0.07, FLOOR + 0.84, 2.3 + Math.sin(k * 1.3) * 0.07); f.castShadow = true; scene.add(f); }
    // near us: a corner of the sofa with a throw, the coffee table, a rug
    span(scene, -3.2, -1.7, FLOOR, FLOOR + 0.42, 4.4, 6.2, grey(0xd8d8d8));
    span(scene, -1.95, -1.7, FLOOR, FLOOR + 0.72, 4.4, 6.2, grey(0xd2d2d2));
    const thr = cloth(cutout([[20, 20], [236, 30], [240, 236], [16, 230]], false), 0xc4c4c4, 0.7, 5);
    thr.position.set(-1.9, FLOOR + 0.62, 4.85); thr.rotation.set(-Math.PI / 2 + 0.2, 0.1, 1.2); scene.add(thr);
    span(scene, -1.2, 1.0, FLOOR, FLOOR + 0.008, 3.9, 5.6, grey(0xcccccc));           // rug
    span(scene, -0.9, 0.3, FLOOR + 0.38, FLOOR + 0.42, 4.2, 5.0, wood);              // coffee table
    [[-0.86, 4.24], [0.26, 4.24], [-0.86, 4.96], [0.26, 4.96]].forEach(([a, b]) => span(scene, a - 0.02, a + 0.02, FLOOR, FLOOR + 0.38, b - 0.02, b + 0.02, wood));
    span(scene, -0.55, -0.15, FLOOR + 0.42, FLOOR + 0.47, 4.45, 4.75, grey(0xd8d8d8));
    span(scene, -0.52, -0.18, FLOOR + 0.47, FLOOR + 0.51, 4.47, 4.73, grey(0xe6e6e6));
    vase(-0.35, FLOOR + 0.51, 4.6, 0.06, 0.12); plant(-0.35, FLOOR + 0.62, 4.6, 0.3, 6);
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
    doorA = hatchWall(0, 0, plaster, inside, { l: 1.25, r: 1.8, b: -FLOOR, t: CEIL });
    scrA = screenPanel(0.34, 0.0);
    livingRoom(plaster);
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
    scrB = screenPanel(HB.x + 0.34, HB.y);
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
    Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 4.5, bottom: -4.5, near: 0.5, far: 16 });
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
    sun.position.set(ox + (room ? 1.6 : -1.4) * 2, 5.6, 5.2); sun.target.position.set(ox, -0.3, room ? 0 : 1.5);
  }
  function size() {
    if (!renderer) return;
    renderer.setSize(innerWidth, innerHeight, false);
    const w = cv.width, h = cv.height;
    rtColor.setSize(w, h); rtNormal.setSize(w, h);
    post.uniforms.res.value.set(w, h); post.uniforms.dpr.value = renderer.getPixelRatio();
    cam.aspect = innerWidth / innerHeight;
    lens(lensNow);
  }
  // a lens given as its vertical angle on a 16:9 screen; narrower screens see the same width
  let lensNow = 34;
  function lens(deg) {
    lensNow = deg;
    const half = deg / 2 * Math.PI / 180;
    cam.fov = cam.aspect >= 16 / 9 ? deg : 2 * Math.atan(Math.tan(half) * (16 / 9) / cam.aspect) * 180 / Math.PI;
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
  // in the other room, as the shirt comes out: "לטיפולך" written on the wall above the little screen, big enough to read
  const note2 = document.createElement('div');
  note2.style.cssText = 'position:fixed;z-index:6;display:none;direction:rtl;white-space:nowrap;pointer-events:none;transform:translate(0,-100%);' +
    'font-family:"IBM Plex Sans Hebrew",Arial,sans-serif;font-weight:700;font-size:clamp(22px,3.4vw,60px);color:#2a2520;opacity:.88;transition:opacity 1.2s';
  document.body.appendChild(note2);
  let noteT = null;
  function writeNote(text) {
    clearInterval(noteT); let k = 0; note2.textContent = '';
    noteT = setInterval(() => { k++; note2.textContent = text.slice(0, k); if (k >= text.length) clearInterval(noteT); }, 150);
  }
  // ---- after it all: the last picture blurs, and the work is told in a few slides, in Omri's own words
  // a line starting with '!' is the pause: picked out in rust
  const SLIDES = [
    ['טריטוריה', ['מכונה שההצלחה שלה היא בכך שלא שמים לב אליה.']],
    ['החיבור האישי', ['בערך 30 אחוז מהזמן של השבוע אני מוצא את עצמי עסוק (או טרוד) בסידור הבית.', 'זה בלתי נגמר. ואנחנו רק זוג בתוך הבית.', 'זו באמת איזו בעיה שיש לי שחשוב לי שכל הזמן יהיה מסודר.', 'מתוך זה - חלמתי חלום']],
    ['להלן, החלום', ['אני אוסף חפצים ובגדים שזרוקים בבית ושאינם במקומם לתוך חור בקיר.', '!הם מסתדרים בשורות כל אחד בחדר המיועד לו, ומחכים שאבוא לסדר אותם בהמשך.', 'מתוך החלום התפתח רעיון למערכת סמויה שהיא חלק מהבית.']],
    ['מערכת ביתית לסידור חפצים', ['בקיר יש פתח קטן וריבועי ולצידו מסך חכם. אפשר לאסוף חפצים שמפוזרים בבית ולהכניס אותם יחד לפתח, בלי למיין אותם מראש.', 'הבגדים הולכים לחדר השינה להמתין לקיפול. הדפים לחדר עבודה ממתינים לתיוק.', '!זו בעצם מערכת שמאפשרת להשהות את המשך הטיפול ולהנות בינתיים ממרחב מסודר בתוך הבית.', 'במבט על הבית כמעט לא רואים אותה.']],
    ['אממה, מה אני רוצה לעשות עם זה?', ['_הרי ברור שאני לא יכול לבנות מערכת כזו עד פברואר.', '#אני רוצה לקחת את זה לכיוון של הצגה קטנה המשלבת חפץ פיזי, עבודת סאונד, מסך ומיני במה.', 'דלת בקיר נפתחת על ידי נפנוף מצלמה.', 'המסך ועבודת הסאונד ימחישו את המנגנון שפועל מאחורי הקלעים.']],
    ['דוגמאות', [
      '*פליטה: החולצה נכנסת, ושנייה אחר כך הקיר יורק אותה בחזרה, ישר עליי. המסך: ״הפריט הגיע ליעדו.״',
      '*המכנסיים: המכונה שואלת: ׳נקיים או מלוכלכים?׳ - הדייר עונה: ׳תחליט אתה׳',
      '*פריט בלי מקום: שומעים אותו נוסע הלוך וחזור, והמסך בלופ: ״לא מבין איפה למיין את הפריט. לא מבין איפה למיין את הפריט. לא מבין איפה למיין את הפריט…״',
      '*יותר מדי: ערימה ענקית. הקיר גונח, הדלת נפתחת ונתקעת פתוחה. הכול נעצר.',
      '*סידור לילה: שלוש בלילה, הקיר מתחיל לעבוד לבד, ושר למי שגר בדירה ״נומי נומי ילדתי״.',
      '!הפער בין החזית השקטה והשקופה של המכונה לבין כל מה שמתרחש מאחוריה.',
      'אני רוצה כמובן לדבר על כוחה של הטכנולוגיה בחיינו. אני בחרתי במכונה שככל שהיא נעלמת כך קשה יותר לשים לב כמה היא כבר מחליטה בשבילנו.']]
  ];
  const deck = document.createElement('div');
  deck.style.cssText = 'position:fixed;inset:0;z-index:7;display:none;align-items:center;justify-content:center;pointer-events:none;direction:rtl;' +
    'background:radial-gradient(ellipse at center, rgba(235,228,214,.78), rgba(235,228,214,.4) 75%);' +
    'font-family:"IBM Plex Sans Hebrew",Arial,sans-serif;color:#1f1b17';
  deck.innerHTML = '<div class="sl" style="width:min(78vw,1100px);opacity:0;transition:opacity .9s ease">' +
    '<div class="tt" style="font-size:clamp(14px,1.5vw,26px);font-weight:700;color:#8a3b1f;letter-spacing:.02em;margin-bottom:2.4vh"></div>' +
    '<div class="qq" style="display:flex;flex-direction:column;gap:2.4vh"></div>' +
    '<div class="nn" style="margin-top:5vh;font-size:clamp(11px,.9vw,15px);color:#6f675d;direction:ltr;text-align:right"></div></div>';
  document.body.appendChild(deck);
  let slide = -1, slideT = null;
  function nextSlide() {
    if (!shown || state !== 'done' || slide >= SLIDES.length - 1) return;
    slide++;
    if (slide === 0) {
      cv.style.transition = 'opacity 3s ease, filter 2.2s ease'; cv.style.filter = 'blur(9px) brightness(1.06) saturate(.6)'; deck.style.display = 'flex';
      note2.style.opacity = 0; scrA.el.style.opacity = scrB.el.style.opacity = 0;   // the words on the wall step back for the slides
      conveyorOff(2); hush(true);                                                   // and the machine falls quiet, all of it
    }
    const sl = deck.firstChild; sl.style.opacity = 0;
    clearTimeout(slideT);
    slideT = setTimeout(() => {
      const [title, lines] = SLIDES[slide];
      sl.querySelector('.tt').textContent = title;
      const qq = sl.querySelector('.qq'); qq.replaceChildren();
      const list = lines.some(l => l[0] === '*');
      qq.style.gap = list ? '1.5vh' : '2.4vh';
      lines.forEach((l, k) => {
        const d = document.createElement('div'), em = l[0] === '!';
        if (l[0] === '*') {
          const c = l.indexOf(':'), b = document.createElement('b');
          b.textContent = l.slice(1, c + 1) + ' '; d.append(b, l.slice(c + 1).trim());
          d.style.cssText = 'line-height:1.35;font-size:clamp(15px,1.55vw,28px);font-weight:400';
          qq.append(d); return;
        }
        const plain = l[0] === '_', big = l[0] === '#' || (k === 0 && !plain);
        d.textContent = (em || plain || l[0] === '#') ? l.slice(1) : l;
        if (list && em) d.style.marginTop = '1.5vh';
        d.style.cssText += 'line-height:1.3;text-wrap:balance;' + (big ? 'font-weight:700;font-size:clamp(24px,3vw,54px)'
          : em ? 'font-weight:700;font-size:clamp(20px,2.4vw,44px);color:#8a3b1f;border-right:3px solid #8a3b1f;padding-right:1.2vw'
          : 'font-weight:400;font-size:' + (list ? 'clamp(16px,1.7vw,30px)' : 'clamp(18px,2.1vw,38px)'));
        qq.append(d);
      });
      sl.querySelector('.nn').textContent = (slide + 1) + ' / ' + SLIDES.length;
      sl.style.opacity = 1;
    }, slide === 0 ? 1400 : 500);
  }
  function clearSlides() { slide = -1; clearTimeout(slideT); deck.style.display = 'none'; deck.firstChild.style.opacity = 0; cv.style.filter = ''; }

  // keep each screen's words on top of its panel
  const pv = new T.Vector3();
  function placeScreens() {
    if (note2.textContent) {
      const p = scrB.m.position;
      pv.set(p.x - 0.035, p.y + 0.07, p.z).project(cam);   // its first letter over the little screen, the rest on the empty wall
      const show = shown && Math.abs(cam.position.x - p.x) < 4;
      note2.style.display = show ? 'block' : 'none';
      note2.style.left = ((pv.x + 1) / 2 * innerWidth) + 'px'; note2.style.top = ((1 - pv.y) / 2 * innerHeight) + 'px';
    }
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
      s.el.style.fontSize = ((x1 - x0) * 0.19) + 'px';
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
  function hush(on) {              // all sound down (for the slides), or back up
    if (!ac) return;
    const t = ac.currentTime;
    master.gain.cancelScheduledValues(t); master.gain.setValueAtTime(master.gain.value, t);
    master.gain.linearRampToValueAtTime(on ? 0 : 0.9, t + (on ? 2 : 0.05));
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
  const camRoom = { p: new T.Vector3(0.35, 0.1, 6.3), l: new T.Vector3(0.3, -0.12, 0), lens: 58 };   // the sketch's view
  const INTRO = 7500, INTRO_HOLD = 1500;   // a moment on the room, then a slow move to the door
  let introT0 = 0;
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
    if (state === 'intro') {
      const f = ease((now_() - introT0 - INTRO_HOLD) / INTRO);
      cam.position.lerpVectors(camRoom.p, camA.p, f); camLook.lerpVectors(camRoom.l, camA.l, f);
      lens(camRoom.lens + (34 - camRoom.lens) * f); cam.lookAt(camLook);
      if (f >= 1) { state = 'idle'; say(scrA, 'מוכן'); blip(); }
      return;
    }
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
    if (e >= AT.room) { lens(34); cam.position.copy(camB.p); camLook.copy(camB.l); D.value = 1 - ease((e - AT.room) / (AT.lit - AT.room)); }
    // its small door opens; the shirt comes out as it went in, and joins the row
    if (e >= AT.doorB) {
      const c = e - AT.doorB, cl = e - AT.closeB;
      doorB.position.z = -0.018 - 0.022 * ease(c / SINK) * (cl < SLIDE ? 1 : 1 - ease((cl - SLIDE) / SINK));
      doorB.position.x = -HOLE * 1.02 * ease((c - SINK) / SLIDE) * (cl < 0 ? 1 : 1 - ease(cl / SLIDE));
    }
    if (once('doorB', e)) servo(1.25);
    if (once('out', e)) { shirtB.visible = true; writeNote('לטיפולך'); }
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
  let video = null, stream = null, probe = null, px = null, base = null, coveredSince = 0, bg = null, lastC = 0, baseG = null, lastG = 0, lum = null;
  let debugOn = false, dbg = null, lastL = 0, lastS = 0;
  async function armCamera() {
    if (stream || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 320 }, height: { ideal: 240 } }, audio: false });
      if (!shown || (state !== 'idle' && state !== 'intro')) { stopCamera(); return; }
      video = document.createElement('video'); video.muted = true; video.playsInline = true; video.srcObject = stream;
      await video.play();
      probe = document.createElement('canvas'); probe.width = 32; probe.height = 24;
      px = probe.getContext('2d', { willReadFrequently: true }); base = null; bg = null; baseG = null; coveredSince = 0;
    } catch (e) { stream = null; note('המצלמה לא זמינה: O מכניס ידנית'); }
  }
  function stopCamera() { if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; video = null; px = null; }
  function watch(now) {
    if (!video || !px || video.readyState < 2) return;
    px.drawImage(video, 0, 0, 32, 24);
    const d = px.getImageData(0, 0, 32, 24).data;
    const n = d.length / 4;
    if (!lum) lum = new Float32Array(n);
    let sum = 0, sq = 0, changed = 0, grad = 0;
    for (let k = 0; k < n; k++) { const l = d[k * 4] * 0.3 + d[k * 4 + 1] * 0.59 + d[k * 4 + 2] * 0.11; lum[k] = l; sum += l; sq += l * l; }
    if (!bg) bg = Float32Array.from(lum);
    for (let k = 0; k < n; k++) {
      if (Math.abs(lum[k] - bg[k]) > 22) changed++;
      if (k % 32 < 31 && k + 32 < n) grad += Math.abs(lum[k + 1] - lum[k]) + Math.abs(lum[k + 32] - lum[k]);   // how sharp the picture is
    }
    const L = sum / n, S = Math.sqrt(Math.max(0, sq / n - L * L)), C = changed / n, G = grad / n;
    lastL = L; lastS = S; lastC = C; lastG = G;
    if (base == null) base = L;
    if (baseG == null) baseG = G;
    // an open hand a few cm from the lens: most of the picture changed at once, or it changed and went soft
    // (too close to be in focus). Or the lens covered outright: dark, or one flat colour.
    const covered = C > 0.6 || (C > 0.35 && G < baseG * 0.45) || L < base * 0.45 || (S < 9 && L < base * 0.8);
    if (!covered) {
      base = base * 0.97 + L * 0.03; baseG = baseG * 0.97 + G * 0.03; coveredSince = 0;
      for (let k = 0; k < n; k++) bg[k] = bg[k] * 0.9 + lum[k] * 0.1;   // the room, slowly
    } else if (!coveredSince) coveredSince = now;
    if (debugOn) drawDebug(covered);
    if (coveredSince && now - coveredSince > 300 && state === 'idle') { insert(); stopCamera(); }   // one shirt per showing; only once the camera has reached the door
  }
  function drawDebug(covered) {
    if (!dbg) {
      dbg = document.createElement('div');
      dbg.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:9;background:rgba(0,0,0,.6);color:#fff;font:12px/1.4 monospace;padding:8px;border-radius:6px;direction:ltr';
      document.body.appendChild(dbg);
    }
    if (probe && !dbg.firstChild) { probe.style.cssText = 'width:128px;height:96px;image-rendering:pixelated;display:block;margin-bottom:6px'; dbg.appendChild(probe); dbg.appendChild(document.createElement('span')); }
    if (dbg.lastChild) dbg.lastChild.textContent = 'light ' + lastL.toFixed(0) + ' / room ' + (base || 0).toFixed(0) + '  detail ' + lastS.toFixed(1) + '  changed ' + Math.round(lastC * 100) + '%  sharp ' + lastG.toFixed(0) + '/' + (baseG || 0).toFixed(0) + (covered ? '  HAND' : '') + '  ' + state;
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
    run(state === 'idle' || state === 'intro' ? -1 : now - t0, dt);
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
    state = 'intro'; introT0 = now_();
    cam.position.copy(camRoom.p); camLook.copy(camRoom.l); lens(camRoom.lens); cam.lookAt(camLook);
    clearTimeout(scrA.t); clearTimeout(scrB.t);
    scrA.el.textContent = ''; scrA.el.style.opacity = 0;
    scrB.el.textContent = ''; scrB.el.style.opacity = 0;
    clearInterval(noteT); note2.textContent = ''; note2.style.display = 'none'; note2.style.opacity = .88;
    clearSlides(); hush(false);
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
    if (built) { reset(); scrA.el.style.display = scrB.el.style.display = note2.style.display = 'none'; }
    clearSlides();
    if (dbg) { dbg.remove(); dbg = null; debugOn = false; }
  }

  addEventListener('keydown', e => {
    if (!shown) return;
    if (e.code === 'KeyO' && state === 'idle') { insert(); stopCamera(); }
    else if (e.code === 'KeyS') conveyorOff(2.5);
    else if (e.code === 'KeyD') { debugOn = !debugOn; if (!debugOn && dbg) { dbg.remove(); dbg = null; } }
  });

  window.Wall = { show, hide, insert, next: nextSlide, get shown() { return shown; }, get state() { return state; },
    // for testing: run the clock forward without drawing every frame, then draw once
    _sim(ms) { cancelAnimationFrame(raf); if (vt == null) { vt = performance.now(); introT0 = Math.min(introT0, vt); } for (let k = 0; k < ms; k += 16) { vt += 16; tick(vt, 0.016); } draw(); },
    _cam() { return { L: lastL | 0, S: +lastS.toFixed(1), C: +lastC.toFixed(2), G: +lastG.toFixed(1), base: base | 0, baseG: +(baseG || 0).toFixed(1), since: coveredSince ? 1 : 0, live: !!video }; },
    _gain() { return ac ? +master.gain.value.toFixed(3) : null; },
    _peek() { return { state, cam: cam.position.toArray().map(v => +v.toFixed(2)), a: shirtA && shirtA.position.toArray().map(v => +v.toFixed(2)), dark: +post.uniforms.dark.value.toFixed(2) }; } };
})();
