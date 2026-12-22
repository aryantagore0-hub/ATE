/* ============================================================
   ATE — Attack To Enemy  |  intro.js  (v3)
   शुरुआती कटसीन: रात के जंगल में जीप, कमांडर से पूरी योजना सुनना,
   दोनों का जीप में बैठना, उतरने की जगह तक ड्राइव, अल्फा का उतरना,
   कंट्रोलर (C4 रिमोट) की सौंप-सौंपी, जीप का वापस जंगल में गायब होना।
   सब कुछ कोड से — कोई बाहरी मॉडल/फ़ाइल नहीं।
   ============================================================ */
(function () {
  'use strict';
  const ATE = window.ATE;
  const V3 = THREE.Vector3;

  const clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  const lerp = function (a, b, t) { return a + (b - a) * t; };
  function lerpAngle(a, b, t) {
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return a + d * t;
  }

  /* ---------- टाइमलाइन (सेकंड) — story.js के dialogue समय से मेल ---------- */
  const T = {
    walk1a: 17.8, walk1b: 20.45,     // कमांडर+अल्फा जीप तक चलकर बैठते हैं
    drive0: 20.85, drive1: 25.05,    // जीप उतरने की जगह तक जाती है
    cutDrop: 25.25,
    exitP0: 25.45, exitP1: 27.35,    // अल्फा उतरता है
    exitC0: 25.65, exitC1: 27.55,    // कमांडर उतरता है (कंट्रोलर हाथ में)
    give0: 29.15, give1: 30.35,      // कंट्रोलर की सौंप-सौंपी
    stow: 34.4,                      // अल्फा कंट्रोलर बेल्ट पर रख लेता है
    board2a: 37.8, board2b: 39.8,    // दोनों वापस बैठते हैं
    go0: 40.15, go1: 44.05,          // जीप जंगल में गायब
    fadeOut0: 43.45, fadeOut1: 44.25,
    end: 44.4
  };

  /* ---------- रास्ता और जगहें ---------- */
  const DIRX = -0.6585, DIRZ = 0.7526;              // पगडंडी: (-82,132) → (-96,148)
  const YAW_J = Math.atan2(DIRX, DIRZ);             // ≈ -0.719 rad
  const J0 = new V3(-85.03, 0, 135.46);             // जीप खड़ी है (शुरुआत)
  const J1 = new V3(-93.90, 0, 145.60);             // उतरने की जगह के पास रुकती है
  const GO_PTS = [
    [J1.x, J1.z], [-98.3, 147.3], [-102.5, 148.7], [-110.0, 153.5], [-122.0, 161.0]
  ];
  const SEAT_Y = -0.12;
  const C_STAND = [-1.25, 2.6], P_STAND = [0.95, 3.3];
  const C_HAND = [-0.78, 3.55], P_HAND = [0.42, 3.7];
  const C_WALK1 = [[-1.25, 2.6], [-1.85, 1.35], [-1.5, 0.22]];
  const P_WALK1 = [[0.95, 3.3], [1.9, 1.6], [1.5, 0.22]];
  const C_EXIT = [[-1.5, 0.22], [-1.95, 1.6], [-0.78, 3.55]];
  const P_EXIT = [[1.5, 0.22], [2.0, 1.5], [0.42, 3.7]];
  const C_BACK = [[-0.78, 3.55], [-1.95, 1.6], [-1.5, 0.22]];
  const P_BACK = [[0.42, 3.7], [2.0, 1.5], [1.5, 0.22]];

  /* ============================================================
     जीप का मॉडल (सामने की तरफ +Z, पहिये ज़मीन पर y=0)
     ============================================================ */
  function buildJeep() {
    const L = function (c, e) { return new THREE.MeshLambertMaterial({ color: c, emissive: e || 0x000000 }); };
    const M = {
      body: L(0x4b5738, 0x070906), bodyDark: L(0x333d27, 0x050604), bodyLight: L(0x5d6a45, 0x080a06),
      dark: L(0x1c1f1e, 0x040505), metal: L(0x58616a, 0x0b0d10), steel: L(0x8f979d, 0x15181b),
      tire: L(0x141618, 0x030303), hub: L(0x3d434a, 0x07090b), seat: L(0x2b2723, 0x050404),
      glass: new THREE.MeshPhongMaterial({
        color: 0x24424f, emissive: 0x0a1a22, specular: 0xbcd8ea, shininess: 100,
        transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false
      }),
      lens: new THREE.MeshBasicMaterial({ color: 0xfff2c4 }),
      tail: new THREE.MeshBasicMaterial({ color: 0xff3a22 }),
      amber: new THREE.MeshBasicMaterial({ color: 0xffb43a }),
      accent: L(0xb08a32, 0x2a1f08),
      red: L(0x8a3324, 0x150604),
      screen: new THREE.MeshBasicMaterial({ color: 0x6fe3c2 }),
      oliveCan: L(0x4a5232, 0x070805)
    };

    const group = new THREE.Group();
    const B = function (p, w, h, d, x, y, z, mat, rx, ry, rz) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      if (rx) m.rotation.x = rx;
      if (ry) m.rotation.y = ry;
      if (rz) m.rotation.z = rz;
      m.castShadow = true; m.receiveShadow = true;
      p.add(m);
      return m;
    };
    const C = function (p, rt, rb, h, x, y, z, mat, seg, rx, ry, rz) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 12), mat);
      m.position.set(x, y, z);
      m.rotation.set(rx || 0, ry || 0, rz || 0);
      m.castShadow = true; m.receiveShadow = true;
      p.add(m);
      return m;
    };
    const _a = new V3(), _b = new V3(), _d = new V3(), _up = new V3(0, 1, 0);
    const tube = function (p, ax, ay, az, bx, by, bz, r, mat, seg) {
      _a.set(ax, ay, az); _b.set(bx, by, bz); _d.copy(_b).sub(_a);
      const len = _d.length();
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg || 8), mat);
      m.position.copy(_a).addScaledVector(_d, 0.5);
      m.quaternion.setFromUnitVectors(_up, _d.clone().normalize());
      m.castShadow = true;
      p.add(m);
      return m;
    };

    /* ---------- चेसिस + इंजन + हुड ---------- */
    B(group, 1.36, 0.16, 3.34, 0, 0.5, 0, M.dark);
    B(group, 1.28, 0.34, 1.0, 0, 0.72, 1.2, M.bodyDark);
    B(group, 1.38, 0.07, 1.04, 0, 0.92, 1.19, M.body);
    B(group, 0.06, 0.025, 0.9, -0.36, 0.965, 1.19, M.bodyLight);
    B(group, 0.06, 0.025, 0.9, 0.36, 0.965, 1.19, M.bodyLight);
    B(group, 1.4, 0.05, 0.08, 0, 0.92, 1.69, M.body);
    B(group, 0.05, 0.03, 0.09, -0.64, 0.955, 1.62, M.steel);
    B(group, 0.05, 0.03, 0.09, 0.64, 0.955, 1.62, M.steel);
    // हुड पर सितारा/मार्किंग
    B(group, 0.2, 0.012, 0.2, 0, 0.962, 1.2, M.accent, 0, Math.PI / 4, 0);

    /* ---------- ग्रिल, हेडलाइट, बम्पर ---------- */
    B(group, 1.16, 0.44, 0.07, 0, 0.78, 1.7, M.dark);
    for (let i = 0; i < 8; i++) B(group, 0.055, 0.36, 0.03, -0.42 + i * 0.12, 0.78, 1.735, M.bodyDark);
    B(group, 1.22, 0.045, 0.08, 0, 1.0, 1.71, M.body);
    B(group, 1.22, 0.045, 0.08, 0, 0.57, 1.71, M.body);
    for (let s = -1; s <= 1; s += 2) {
      C(group, 0.15, 0.15, 0.07, 0.52 * s, 0.8, 1.74, M.bodyDark, 14, Math.PI / 2);
      C(group, 0.118, 0.118, 0.04, 0.52 * s, 0.8, 1.775, M.lens, 14, Math.PI / 2);
      C(group, 0.05, 0.05, 0.04, 0.52 * s, 0.64, 1.75, M.amber, 8, Math.PI / 2);
      // आगे के फेंडर + कीचड़-रक्षक
      B(group, 0.3, 0.07, 1.08, 0.84 * s, 0.905, 1.18, M.body);
      B(group, 0.3, 0.18, 0.09, 0.84 * s, 0.83, 1.68, M.body);
      B(group, 0.2, 0.06, 0.9, 0.875 * s, 0.45, 0.12, M.dark);          // साइड स्टेप
      B(group, 0.32, 0.3, 0.035, 0.84 * s, 0.42, 1.53, M.tire);          // मडफ्लैप
    }
    B(group, 1.9, 0.15, 0.14, 0, 0.5, 1.87, M.dark);
    B(group, 0.09, 0.21, 0.22, -0.93, 0.5, 1.83, M.metal);
    B(group, 0.09, 0.21, 0.22, 0.93, 0.5, 1.83, M.metal);
    B(group, 0.07, 0.07, 0.13, -0.4, 0.57, 1.95, M.steel);
    B(group, 0.07, 0.07, 0.13, 0.4, 0.57, 1.95, M.steel);
    C(group, 0.075, 0.075, 0.4, 0, 0.62, 1.85, M.metal, 10, 0, 0, Math.PI / 2);  // विंच
    B(group, 1.2, 0.05, 0.3, 0, 0.36, 1.78, M.steel);                   // स्किड प्लेट
    for (let s = -1; s <= 1; s += 2) B(group, 0.06, 0.03, 0.05, 0.3 * s, 0.66, 1.72, M.amber, 0, 0, 0);

    /* ---------- केबिन / बॉडी टब ---------- */
    B(group, 1.5, 0.08, 1.95, 0, 0.56, -0.2, M.bodyDark);               // फ़्लोर
    for (let s = -1; s <= 1; s += 2) {
      B(group, 0.08, 0.42, 1.78, 0.76 * s, 0.79, -0.25, M.body);        // साइड पैनल
      B(group, 0.1, 0.05, 1.8, 0.76 * s, 1.01, -0.25, M.bodyLight);     // ऊपरी किनारी
      B(group, 0.035, 0.035, 0.14, 0.81 * s, 0.93, 0.42, M.steel);      // दरवाज़े का कब्ज़ा/हैंडल
      B(group, 0.035, 0.035, 0.12, 0.81 * s, 0.86, -0.2, M.dark);
      B(group, 0.28, 0.07, 0.92, 0.84 * s, 0.92, -1.2, M.body);         // पीछे का फेंडर
      B(group, 0.32, 0.3, 0.035, 0.84 * s, 0.42, -1.5, M.tire);         // पीछे मडफ्लैप
      B(group, 0.1, 0.17, 0.05, 0.66 * s, 0.94, -1.665, M.tail);        // टेल लाइट
      C(group, 0.07, 0.07, 0.06, 0.55 * s, 1.1, -1.67, M.dark, 8, Math.PI / 2); // रियर लैंप
    }
    B(group, 1.6, 0.46, 0.08, 0, 0.8, -1.62, M.body);                   // पिछला गेट
    B(group, 1.3, 0.28, 0.06, 0, 0.78, -1.64, M.dark);
    B(group, 1.86, 0.13, 0.13, 0, 0.5, -1.76, M.dark);                  // रियर बम्पर
    B(group, 0.1, 0.1, 0.16, 0, 0.5, -1.88, M.steel);                   // हिच
    B(group, 0.5, 0.13, 0.02, 0, 0.86, -1.672, M.accent, 0, 0, 0);      // नंबर प्लेट

    /* ---------- डैशबोर्ड + स्टीयरिंग ---------- */
    B(group, 1.44, 0.16, 0.3, 0, 1.0, 0.55, M.dark);
    B(group, 1.46, 0.05, 0.34, 0, 1.09, 0.55, M.bodyDark);
    B(group, 0.3, 0.1, 0.04, -0.42, 1.05, 0.405, M.dark);
    C(group, 0.042, 0.042, 0.02, -0.5, 1.05, 0.382, M.screen, 10, Math.PI / 2);
    C(group, 0.03, 0.03, 0.02, -0.34, 1.05, 0.382, M.amber, 8, Math.PI / 2);
    B(group, 0.22, 0.08, 0.05, 0.08, 1.07, 0.4, M.dark);
    B(group, 0.08, 0.04, 0.012, 0.04, 1.07, 0.372, M.screen);
    C(group, 0.02, 0.02, 0.16, 0.16, 1.07, 0.372, M.amber, 6, Math.PI / 2);
    tube(group, -0.42, 1.0, 0.52, -0.42, 1.19, 0.36, 0.03, M.dark, 8);
    const sw = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.024, 8, 20), M.dark);
    sw.position.set(-0.42, 1.22, 0.34); sw.rotation.x = 0.42; sw.castShadow = true; group.add(sw);
    B(group, 0.3, 0.03, 0.025, -0.42, 1.22, 0.34, M.metal, 0.42, 0, 0);
    B(group, 0.025, 0.3, 0.025, -0.42, 1.22, 0.34, M.metal, 0.42, 0, 0);
    C(group, 0.04, 0.04, 0.05, -0.42, 1.22, 0.34, M.steel, 10, 0.42);

    /* ---------- सीटें ---------- */
    for (let s = -1; s <= 1; s += 2) {
      B(group, 0.5, 0.12, 0.52, 0.42 * s, 0.8, -0.08, M.seat);
      B(group, 0.5, 0.62, 0.13, 0.42 * s, 1.1, -0.37, M.seat, -0.12);
      B(group, 0.26, 0.17, 0.1, 0.42 * s, 1.44, -0.43, M.seat, -0.12);
    }
    B(group, 1.34, 0.12, 0.48, 0, 0.82, -1.12, M.seat);                 // पीछे की बेंच
    B(group, 1.34, 0.5, 0.12, 0, 1.08, -1.4, M.seat);

    /* ---------- विंडशील्ड (पारदर्शी शीशा) ---------- */
    const ws = new THREE.Group();
    ws.position.set(0, 1.02, 0.68); ws.rotation.x = -0.2; group.add(ws);
    B(ws, 0.07, 0.66, 0.07, -0.72, 0.33, 0, M.body);
    B(ws, 0.07, 0.66, 0.07, 0.72, 0.33, 0, M.body);
    B(ws, 1.52, 0.07, 0.07, 0, 0.665, 0, M.body);
    B(ws, 1.46, 0.05, 0.08, 0, 0.03, 0, M.dark);
    B(ws, 0.05, 0.62, 0.05, 0, 0.34, 0, M.bodyDark);
    const glass = B(ws, 1.36, 0.58, 0.02, 0, 0.34, 0, M.glass);
    glass.castShadow = false;
    B(ws, 0.018, 0.28, 0.018, -0.34, 0.13, 0.035, M.dark, 0, 0, 0.55);  // वाइपर
    B(ws, 0.018, 0.28, 0.018, 0.22, 0.13, 0.035, M.dark, 0, 0, 0.55);
    for (let s = -1; s <= 1; s += 2) {                                  // साइड मिरर
      B(group, 0.16, 0.03, 0.03, 0.87 * s, 1.4, 0.62, M.dark);
      B(group, 0.05, 0.17, 0.13, 0.95 * s, 1.44, 0.62, M.bodyDark);
      B(group, 0.012, 0.13, 0.1, 0.922 * s, 1.44, 0.62, M.metal);
    }

    /* ---------- रोल केज ---------- */
    tube(group, -0.74, 1.0, -0.5, -0.7, 1.78, -0.55, 0.036, M.dark, 8);
    tube(group, 0.74, 1.0, -0.5, 0.7, 1.78, -0.55, 0.036, M.dark, 8);
    tube(group, -0.72, 1.78, -0.55, 0.72, 1.78, -0.55, 0.036, M.dark, 8);
    tube(group, -0.7, 1.78, -0.55, -0.71, 1.03, -1.42, 0.032, M.dark, 8);
    tube(group, 0.7, 1.78, -0.55, 0.71, 1.03, -1.42, 0.032, M.dark, 8);
    tube(group, -0.7, 1.775, -0.55, -0.71, 1.63, 0.48, 0.03, M.dark, 8);
    tube(group, 0.7, 1.775, -0.55, 0.71, 1.63, 0.48, 0.03, M.dark, 8);
    tube(group, -0.71, 1.03, -1.42, 0.71, 1.03, -1.42, 0.028, M.dark, 8);

    /* ---------- स्पेयर टायर, जेरीकैन, बेल्चा, एंटीना ---------- */
    C(group, 0.36, 0.36, 0.25, 0, 1.2, -1.82, M.tire, 16, Math.PI / 2);
    C(group, 0.19, 0.19, 0.27, 0, 1.2, -1.83, M.hub, 10, Math.PI / 2);
    C(group, 0.07, 0.07, 0.29, 0, 1.2, -1.835, M.steel, 8, Math.PI / 2);
    B(group, 0.15, 0.42, 0.32, -0.9, 1.06, -1.28, M.red);               // जेरीकैन
    B(group, 0.06, 0.06, 0.08, -0.9, 1.3, -1.28, M.dark);
    B(group, 0.05, 0.36, 0.26, -0.98, 1.06, -1.28, M.dark);             // धारक पट्टी
    tube(group, 0.9, 1.3, -0.95, 0.9, 1.3, -1.62, 0.022, M.wood || M.steel, 6); // बेल्चा डंडा
    B(group, 0.04, 0.28, 0.2, 0.9, 1.2, -1.7, M.steel);                 // बेल्चे का फल
    tube(group, 0.8, 0.95, 0.72, 0.84, 2.48, 0.5, 0.014, M.steel, 6);   // एंटीना
    C(group, 0.05, 0.05, 0.07, 0.8, 0.99, 0.71, M.dark, 8);
    C(group, 0.03, 0.03, 0.05, 0.84, 2.49, 0.5, M.red, 8);

    /* ---------- पहिये ---------- */
    const wheelPivots = [], wheelSpins = [];
    const wpos = [[-0.85, 1.16], [0.85, 1.16], [-0.85, -1.17], [0.85, -1.17]];
    for (let i = 0; i < 4; i++) {
      const pivot = new THREE.Group();
      pivot.position.set(wpos[i][0], 0.39, wpos[i][1]);
      group.add(pivot);
      const spin = new THREE.Group();
      pivot.add(spin);
      const tire = C(spin, 0.39, 0.39, 0.27, 0, 0, 0, M.tire, 18, 0, 0, Math.PI / 2);
      tire.castShadow = true;
      C(spin, 0.21, 0.21, 0.285, 0, 0, 0, M.hub, 12, 0, 0, Math.PI / 2);
      C(spin, 0.08, 0.08, 0.3, 0, 0, 0, M.steel, 8, 0, 0, Math.PI / 2);
      for (let k = 0; k < 5; k++) {                                     // लग-बोल्ट
        const a = k * Math.PI * 2 / 5;
        const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.3, 6), M.dark);
        bolt.rotation.z = Math.PI / 2;
        bolt.position.set(0, Math.cos(a) * 0.13, Math.sin(a) * 0.13);
        spin.add(bolt);
      }
      for (let k = 0; k < 16; k++) {                                    // ट्रेड ब्लॉक
        const a = k * Math.PI * 2 / 16;
        B(spin, 0.285, 0.065, 0.1, 0, Math.cos(a) * 0.385, Math.sin(a) * 0.385, M.tire, a, 0, 0);
      }
      wheelPivots.push(pivot); wheelSpins.push(spin);
    }

    /* ---------- रोशनी ---------- */
    const spots = [];
    for (let s = -1; s <= 1; s += 2) {
      const sp = new THREE.SpotLight(0xffe6b0, 2.3, 42, 0.5, 0.65, 1.0);
      sp.position.set(0.52 * s, 0.82, 1.86);
      const tgt = new THREE.Object3D();
      tgt.position.set(0.25 * s, 0.2, 16);
      group.add(tgt);
      sp.target = tgt;
      group.add(sp);
      spots.push(sp);
    }
    const cabin = new THREE.PointLight(0xffd9a4, 0.95, 13, 1.4);
    cabin.position.set(0, 2.5, 0.6);
    group.add(cabin);
    const dashLight = new THREE.PointLight(0x7fe6cc, 0.35, 3.2, 1.6);
    dashLight.position.set(0.05, 1.15, 0.35);
    group.add(dashLight);

    return {
      group: group, mats: M, wheelPivots: wheelPivots, wheelSpins: wheelSpins,
      spots: spots, cabin: cabin, procedural: true
    };
  }

  /* ============================================================
     GLB से बनी जीप (Offroad 4x4) — प्रोसीड्यूरल जीप की जगह
     मॉडल की फ़ॉरवर्ड दिशा घुमाकर +Z, पहिये अलग pivots में (स्टीयर/स्पिन)
     ============================================================ */
  const MODEL_SEAT_X = 0.42, MODEL_SEAT_Y = -0.30, MODEL_SEAT_Z = -0.12;
  function buildModelJeep(src) {
    const group = new THREE.Group();
    const pivot = new THREE.Group();
    pivot.rotation.y = 1.884;                       // मॉडल की फ़ॉरवर्ड दिशा → +Z
    group.add(pivot);
    pivot.add(src);
    group.updateMatrixWorld(true);

    // ज़मीन पर केंद्रित (x,z बीच में; y=0 सबसे नीचे)
    const box = new THREE.Box3().setFromObject(group);
    pivot.position.x -= (box.min.x + box.max.x) / 2;
    pivot.position.z -= (box.min.z + box.max.z) / 2;
    pivot.position.y -= box.min.y;
    group.updateMatrixWorld(true);

    // मटीरियल: लैम्बर्ट (सीन की रोशनी से मैच), सैन्य हरा रंग, हल्का पारदर्शी शीशा
    const cache = {};
    const conv = function (m) {
      if (!m) return m;
      if (cache[m.uuid]) return cache[m.uuid];
      const nm = m.name || '';
      let out;
      if (/^Glass/i.test(nm)) {
        out = new THREE.MeshPhongMaterial({
          color: 0x86a3b0, specular: 0xffffff, shininess: 140,
          transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide
        });
      } else if (/^Optics/i.test(nm)) {
        out = new THREE.MeshLambertMaterial({ map: m.map || null, color: 0xffffff, emissive: 0x3a2c12 });
      } else if (/^Body/i.test(nm)) {
        out = new THREE.MeshLambertMaterial({ map: m.map || null, color: 0x8d9a6c });
      } else {
        out = new THREE.MeshLambertMaterial({ map: m.map || null, color: m.color ? m.color.clone() : 0xffffff });
      }
      out.name = nm;
      cache[m.uuid] = out;
      return out;
    };
    src.traverse(function (o) {
      if (!o.isMesh) return;
      o.material = Array.isArray(o.material) ? o.material.map(conv) : conv(o.material);
      o.castShadow = true; o.receiveShadow = true;
    });

    // पहिये: नोड नाम Wheel_... ; कार के X अक्ष पर घूमें, अगले पहिये स्टीयर करें
    const wheelNodes = [];
    src.traverse(function (o) { if (/^Wheel_/i.test(o.name) && o.children && o.children.length) wheelNodes.push(o); });
    const ws = [];
    for (let i = 0; i < wheelNodes.length; i++) {
      const wp = new THREE.Vector3();
      wheelNodes[i].getWorldPosition(wp);
      ws.push({ node: wheelNodes[i], p: wp.clone() });
    }
    // क्रम: अगला-बायाँ, अगला-दायाँ, पिछला-बायाँ, पिछला-दायाँ
    const score = function (w) { return (w.p.z > 0 ? 0 : 10) + (w.p.x > 0 ? 1 : 0); };
    ws.sort(function (a, b) { return score(a) - score(b); });
    const wheelPivots = [], wheelSpins = [];
    for (let i = 0; i < ws.length; i++) {
      const w = ws[i];
      const piv = new THREE.Group();
      piv.position.copy(w.p);
      piv.rotation.order = 'YXZ';
      group.add(piv);
      group.updateMatrixWorld(true);
      const spin = new THREE.Group();
      piv.add(spin);
      spin.updateMatrixWorld(true);
      // बाद में (दोबारा इंट्रो शुरू होने पर) मॉडल को वापस उसकी जगह लगाने के लिए पुरानी जानकारी
      w.orig = { parent: w.node.parent, pos: w.node.position.clone(), quat: w.node.quaternion.clone(), scale: w.node.scale.clone() };
      spin.attach(w.node);
      wheelPivots.push(piv);
      wheelSpins.push(spin);
    }

    // रोशनी (प्रोसीड्यूरल जीप जैसी) + हेडलाइट की चमक (मॉडल के लैंप्स पर)
    const spots = [];
    for (let s = -1; s <= 1; s += 2) {
      const sp = new THREE.SpotLight(0xffe6b0, 2.3, 42, 0.5, 0.65, 1.0);
      sp.position.set(0.47 * s, 0.86, 2.06);
      const tgt = new THREE.Object3D();
      tgt.position.set(0.25 * s, 0.2, 16);
      group.add(tgt);
      sp.target = tgt;
      group.add(sp);
      spots.push(sp);
    }
    const hlMat = new THREE.MeshBasicMaterial({ color: 0xfff0c0 });
    for (let s = -1; s <= 1; s += 2) {
      const hl = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), hlMat);
      hl.position.set(0.47 * s, 0.86, 2.07);
      group.add(hl);
    }
    const cabin = new THREE.PointLight(0xffd9a4, 0.95, 13, 1.4);
    cabin.position.set(0, 2.5, 0.6);
    group.add(cabin);

    return {
      group: group, mats: {}, wheelPivots: wheelPivots, wheelSpins: wheelSpins,
      spots: spots, cabin: cabin, wheelRadius: 0.36, wheelRestore: ws
    };
  }

  /* ============================================================
     C4 कंट्रोलर (हाथ में पकड़ने वाला रिमोट)
     ============================================================ */
  function buildController() {
    const g = new THREE.Group();
    const add = function (w, h, d, x, y, z, color, emissive) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d),
        new THREE.MeshLambertMaterial({ color: color, emissive: emissive || 0x000000 }));
      m.position.set(x, y, z); g.add(m); return m;
    };
    add(0.115, 0.2, 0.045, 0, 0, 0, 0x22262a, 0x050607);            // बॉडी
    add(0.126, 0.05, 0.052, 0, 0.092, 0, 0x15181b, 0x030303);       // रबर बम्पर
    add(0.126, 0.05, 0.052, 0, -0.092, 0, 0x15181b, 0x030303);
    add(0.09, 0.068, 0.008, 0, 0.045, 0.025, 0x0d2a26, 0x031512);   // स्क्रीन फ़्रेम
    const scr = add(0.078, 0.055, 0.006, 0, 0.045, 0.03, 0x5df0c4, 0x1d6a52); // स्क्रीन
    add(0.03, 0.02, 0.012, -0.026, -0.032, 0.027, 0x5fd35a, 0x173d15);  // हरा बटन
    add(0.03, 0.02, 0.012, 0.012, -0.032, 0.027, 0xd9472f, 0x3d0e08);   // लाल बटन
    add(0.02, 0.02, 0.014, 0.04, -0.032, 0.027, 0x1a1d20, 0x030303);    // नॉब
    add(0.06, 0.012, 0.01, 0, -0.066, 0.026, 0x8f979d, 0x15181b);       // नेमप्लेट
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.009, 0.14, 6),
      new THREE.MeshLambertMaterial({ color: 0x15181b }));
    ant.position.set(-0.044, 0.16, -0.006); ant.rotation.z = 0.14; g.add(ant);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 5), new THREE.MeshBasicMaterial({ color: 0xff3b25 }));
    led.position.set(0.04, 0.098, 0.022); g.add(led);
    g.userData = { screen: scr, led: led };
    return g;
  }

  /* ---------- बैठी हुई मुद्रा (पैर आगे मुड़े, हाथ गोद में) ---------- */
  function poseSeated(model) {
    const r = model.rig;
    r.weapon.visible = false;
    r.hips.position.set(0, 0, 0);
    r.legL.rotation.set(-1.48, 0.05, 0.06); r.legR.rotation.set(-1.48, -0.05, -0.06);
    r.shinL.rotation.x = 1.42; r.shinR.rotation.x = 1.42;
    r.torso.rotation.set(0.06, 0, 0);
    r.head.rotation.set(-0.04, 0, 0);
    r.armL.rotation.set(-0.55, 0, 0.16); r.elbowL.rotation.set(-0.95, 0, 0);
    r.armR.rotation.set(-0.55, 0, -0.16); r.elbowR.rotation.set(-0.95, 0, 0);
  }

  /* ============================================================
     Intro
     ============================================================ */
  class Intro {
    constructor(game) {
      this.game = game;
      const scene = game.scene;

      /* ---- जीप ---- */
      this.jeep = buildJeep();
      this.jeep.group.position.copy(J0);
      this.jeep.group.rotation.y = YAW_J;
      scene.add(this.jeep.group);

      /* ---- सैनिक (कमांडर + अल्फा/ऑपरेटर) — खड़े और बैठे रूप ---- */
      const cmdColors = { uniform: 0x343b45, dark: 0x1c2026, vest: 0x272c33, helmet: 0x1a1e25, skin: 0xc2946e, variant: 'commander' };
      const plyColors = { uniform: 0x4c5636, dark: 0x252b1e, vest: 0x343c26, helmet: 0x2b3022, skin: 0xc2946e, variant: 'operator' };
      const self = this;
      const mkActor = function (colors, seatX, seatZ, seatYaw) {
        const stand = ATE.Models.createSoldier(colors);
        stand.rig.weapon.visible = false;
        ATE.Models.updateSoldier(stand, 0.016, { moving: false, holdWeapon: false });
        stand.group.position.copy(J0);
        stand.group.rotation.y = YAW_J;
        scene.add(stand.group);

        const seated = ATE.Models.createSoldier(colors);
        poseSeated(seated);
        seated.group.position.set(seatX, SEAT_Y, seatZ);
        seated.group.rotation.y = seatYaw || 0;
        self.jeep.group.add(seated.group);
        seated.group.visible = false;
        return { stand: stand, seated: seated };
      };
      this.actors = {
        cmd: mkActor(cmdColors, -0.42, -0.05),
        ply: mkActor(plyColors, 0.42, -0.05)
      };

      /* ---- कंट्रोलर ---- */
      this.controller = buildController();
      scene.add(this.controller);

      /* ---- टाइमलाइन / ऑडियो ---- */
      this.driveLen = J0.distanceTo(J1);
      this.goCurve = new THREE.CatmullRomCurve3(GO_PTS.map(function (p) { return new V3(p[0], 0, p[1]); }), false, 'catmullrom', 0.4);
      this.goLen = this.goCurve.getLength();
      // उतरने की जगह पर खड़े होकर जीप को जाते देखने वाला कैमरा (J1 के सापेक्ष स्थिर)
      this.dropCam = new V3(4.4, 2.1, 4.9).applyAxisAngle(new V3(0, 1, 0), YAW_J).add(new V3(J1.x, 0, J1.z));
      this._spinDist = 0;
      this._engineOn = false;
      this._lastLineKey = '';
      this._lastShown = '';
      this._destroyed = false;
      this.arm = {
        cR: { rx: -0.45, rz: -0.16, ex: -1.2 }, cL: { rx: 0.05, rz: 0.07, ex: -0.18 },
        pR: { rx: 0.05, rz: -0.07, ex: -0.18 }, pL: { rx: 0.05, rz: 0.07, ex: -0.18 }
      };

      /* ---- DOM ---- */
      const $ = function (id) { return document.getElementById(id); };
      this.el = {
        layer: $('cine-layer'), fade: $('cine-fade'), skip: $('cine-skip'),
        dlg: $('cine-dialogue'), speaker: $('cine-speaker'), text: $('cine-text')
      };
      if (this.el.layer) {
        this.el.layer.classList.remove('hidden');
        this.el.skip.textContent = (ATE.STORY.intro && ATE.STORY.intro.skip) || 'Esc / Space — स्किप';
        this.el.fade.style.opacity = '1';
        this.el.dlg.classList.remove('show');
        this.el.text.textContent = '';
      }

      // GLB जीप तैयार हो तो प्रोसीड्यूरल की जगह लगाओ
      if (ATE.Assets && ATE.Assets.ready.carOffroad && ATE.Assets.carOffroad) this._useModelJeep(ATE.Assets.carOffroad);
    }

    /* ---------- GLB जीप लगाना (asset देर से आए तो भी) ---------- */
    onAsset(key, gltf) {
      if (key === 'carOffroad' && !this._destroyed && this.jeep && this.jeep.procedural) this._useModelJeep(gltf);
    }

    _useModelJeep(gltf) {
      const old = this.jeep;
      if (!old || !old.procedural || !gltf || !gltf.scene) return;
      const scene = this.game.scene;
      const nj = buildModelJeep(gltf.scene);
      nj.group.position.copy(old.group.position);
      nj.group.rotation.copy(old.group.rotation);
      scene.add(nj.group);
      // बैठे हुए किरदार नई जीप की सीटों पर
      const self = this;
      ['cmd', 'ply'].forEach(function (k) {
        const s = self.actors[k].seated;
        old.group.remove(s.group);
        s.group.position.set(s.group.position.x < 0 ? -MODEL_SEAT_X : MODEL_SEAT_X, MODEL_SEAT_Y, MODEL_SEAT_Z);
        nj.group.add(s.group);
      });
      scene.remove(old.group);
      old.group.traverse(function (o) { if (o.isMesh && o.geometry) o.geometry.dispose(); });
      this.jeep = nj;
    }

    /* ---------- लोकल पाथ पर u (0..1) पर बिंदु + दिशा ---------- */
    _pathAt(path, u) {
      u = clamp(u, 0, 1);
      const lens = [];
      let total = 0;
      for (let i = 0; i < path.length - 1; i++) {
        const l = Math.hypot(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]);
        lens.push(l); total += l;
      }
      let d = u * total;
      for (let i = 0; i < lens.length; i++) {
        if (d <= lens[i] || i === lens.length - 1) {
          const k = lens[i] > 0 ? Math.min(1, d / lens[i]) : 1;
          const a = path[i], b = path[i + 1];
          return { x: a[0] + (b[0] - a[0]) * k, z: a[1] + (b[1] - a[1]) * k, dx: (b[0] - a[0]) / (lens[i] || 1), dz: (b[1] - a[1]) / (lens[i] || 1) };
        }
        d -= lens[i];
      }
      const last = path[path.length - 1];
      return { x: last[0], z: last[1], dx: 0, dz: 1 };
    }

    _easeArm(o, rx, rz, ex, dt, rate) {
      const k = Math.min(1, dt * rate);
      o.rx += (rx - o.rx) * k; o.rz += (rz - o.rz) * k; o.ex += (ex - o.ex) * k;
    }

    /* ---------- हर फ्रेम ----------
       return true → कटसीन ख़त्म */
    update(dt, t, game) {
      dt = Math.min(0.05, Math.max(0, dt));
      const jg = this.jeep.group;
      const cam = game.camera;
      const self = this;

      /* ================= 1. जीप ================= */
      let jx = J0.x, jz = J0.z, jyaw = YAW_J;
      let driveDist = 0, speedLevel = 0, steer = 0;
      let bounce = 0, roll = 0, pitch = 0, goK = -1;
      if (t >= T.drive0 && t < T.drive1) {
        const k = (t - T.drive0) / (T.drive1 - T.drive0);
        const e = k * k * (3 - 2 * k);
        jx = lerp(J0.x, J1.x, e); jz = lerp(J0.z, J1.z, e);
        driveDist = this.driveLen * e;
        speedLevel = Math.sin(Math.min(1, k * 1.08) * Math.PI) * 0.95 + 0.05;
        bounce = Math.abs(Math.sin(e * 44)) * 0.022 * speedLevel;
        roll = Math.sin(e * 29) * 0.012 * speedLevel;
        pitch = Math.sin(e * 21) * 0.008 * speedLevel;
      } else if (t >= T.drive1 && t < T.go0) {
        jx = J1.x; jz = J1.z; driveDist = this.driveLen;
      } else if (t >= T.go0) {
        goK = Math.min(1, (t - T.go0) / (T.go1 - T.go0));
        const e = goK * goK * (3 - 2 * goK);
        const u = Math.min(0.9995, e);
        const pt = this.goCurve.getPointAt(u), tan = this.goCurve.getTangentAt(u);
        const tan2 = this.goCurve.getTangentAt(Math.min(1, u + 0.03));
        jx = pt.x; jz = pt.z; jyaw = Math.atan2(tan.x, tan.z);
        let dy = Math.atan2(tan2.x, tan2.z) - jyaw;
        while (dy > Math.PI) dy -= Math.PI * 2;
        while (dy < -Math.PI) dy += Math.PI * 2;
        steer = clamp(dy * 3.2, -0.5, 0.5);
        driveDist = this.driveLen + this.goLen * e;
        speedLevel = Math.sin(Math.min(1, goK * 1.05) * Math.PI) * 0.95 + 0.05;
        bounce = Math.abs(Math.sin(e * 90)) * 0.02 * speedLevel;
        roll = Math.sin(e * 57) * 0.014 * speedLevel;
      }
      const spinDelta = driveDist - this._spinDist;
      this._spinDist = driveDist;
      jg.visible = t < T.go1;
      jg.position.set(jx, bounce, jz);
      jg.rotation.set(pitch, jyaw, roll);
      const wr = this.jeep.wheelRadius || 0.39;
      for (let i = 0; i < this.jeep.wheelSpins.length; i++) this.jeep.wheelSpins[i].rotation.x += spinDelta / wr;
      this.jeep.wheelPivots[0].rotation.y = steer;
      this.jeep.wheelPivots[1].rotation.y = steer;
      // हेडलाइट की चमक — रुकने पर हल्की, चलने पर तेज़
      for (let i = 0; i < this.jeep.spots.length; i++) this.jeep.spots[i].intensity = 2.0 + speedLevel * 0.7;
      jg.updateMatrixWorld(true);
      const jm = jg.matrixWorld;
      const L2W = function (x, y, z, out) { return (out || new V3()).set(x, y, z).applyMatrix4(jm); };

      /* ================= 2. सैनिकों की अवस्था ================= */
      const cmd = this.actors.cmd, ply = this.actors.ply;
      const pSeated = (t >= T.walk1b && t < T.exitP0) || t >= T.board2b;
      const cSeated = (t >= T.walk1b && t < T.exitC0) || t >= T.board2b;
      cmd.seated.group.visible = cSeated;
      ply.seated.group.visible = pSeated;

      // कमांडर
      let cMode, cLocal = null, cWalk = null;
      if (t < T.walk1a) { cMode = 'face'; cLocal = C_STAND; }
      else if (t < T.walk1b) { cMode = 'move'; cWalk = this._pathAt(C_WALK1, (t - T.walk1a) / (T.walk1b - T.walk1a)); }
      else if (t < T.exitC0) { cMode = 'hidden'; }
      else if (t < T.exitC1) { cMode = 'move'; cWalk = this._pathAt(C_EXIT, (t - T.exitC0) / (T.exitC1 - T.exitC0)); }
      else if (t < T.board2a) { cMode = 'face'; cLocal = C_HAND; }
      else if (t < T.board2b) { cMode = 'move'; cWalk = this._pathAt(C_BACK, (t - T.board2a) / (T.board2b - T.board2a)); }
      else { cMode = 'hidden'; }

      // अल्फा
      let pMode, pLocal = null, pWalk = null;
      if (t < T.walk1a) { pMode = 'face'; pLocal = P_STAND; }
      else if (t < T.walk1b) { pMode = 'move'; pWalk = this._pathAt(P_WALK1, (t - T.walk1a) / (T.walk1b - T.walk1a)); }
      else if (t < T.exitP0) { pMode = 'hidden'; }
      else if (t < T.exitP1) { pMode = 'move'; pWalk = this._pathAt(P_EXIT, (t - T.exitP0) / (T.exitP1 - T.exitP0)); }
      else if (t < T.board2a) { pMode = 'face'; pLocal = P_HAND; }
      else if (t < T.board2b) { pMode = 'move'; pWalk = this._pathAt(P_BACK, (t - T.board2a) / (T.board2b - T.board2a)); }
      else { pMode = 'hidden'; }

      const cW = new V3(), pW = new V3();
      if (cMode === 'move') L2W(cWalk.x, 0, cWalk.z, cW);
      else if (cMode === 'face') L2W(cLocal[0], 0, cLocal[1], cW);
      if (pMode === 'move') L2W(pWalk.x, 0, pWalk.z, pW);
      else if (pMode === 'face') L2W(pLocal[0], 0, pLocal[1], pW);

      const cosJ = Math.cos(jyaw), sinJ = Math.sin(jyaw);
      const walkYaw = function (wk) { return Math.atan2(wk.dx * cosJ + wk.dz * sinJ, -wk.dx * sinJ + wk.dz * cosJ); };
      let cYaw = 0, pYaw = 0;
      if (cMode === 'move') cYaw = walkYaw(cWalk);
      else if (cMode === 'face') cYaw = Math.atan2(pW.x - cW.x, pW.z - cW.z);
      if (pMode === 'move') pYaw = walkYaw(pWalk);
      else if (pMode === 'face') pYaw = Math.atan2(cW.x - pW.x, cW.z - pW.z);

      const place = function (act, mode, W, yaw, moving) {
        const g = act.stand.group;
        if (mode === 'hidden') { g.visible = false; return; }
        g.visible = true;
        g.position.set(W.x, 0, W.z);
        g.rotation.y = yaw;
        ATE.Models.updateSoldier(act.stand, dt, { moving: moving, speed: moving ? 1.7 : 0, scan: false, holdWeapon: false });
      };
      place(cmd, cMode, cW, cYaw, cMode === 'move');
      place(ply, pMode, pW, pYaw, pMode === 'move');

      /* ================= 3. हाथों के इशारे + कंट्रोलर ================= */
      const A = this.arm;
      const talking = function (who, tt) {
        const lines = (ATE.STORY.intro && ATE.STORY.intro.lines) || [];
        for (let i = 0; i < lines.length; i++) {
          const l = lines[i];
          if (l.who === who && tt >= l.t0 && tt < l.t1) return true;
        }
        return false;
      };
      const cMoving = cMode === 'move', pMoving = pMode === 'move';
      const cTalk = !cMoving && talking('कमांडर', t);
      const pTalk = !pMoving && talking('अल्फा', t);

      // कमांडर: दायाँ हाथ — कंट्रोलर पकड़े हुए, सौंपते समय आगे फैला
      let cRx = -0.45, cRz = -0.16, cEx = -1.22;
      if (t >= T.give0 + 0.1 && t < T.give1 - 0.35) { cRx = -1.12; cRz = -0.04; cEx = -0.32; }
      else if (t >= T.give1) { cRx = 0.05; cRz = -0.07; cEx = -0.18; }
      else if (cMoving) { cRx = -0.35; cRz = -0.14; cEx = -1.2; }
      this._easeArm(A.cR, cRx, cRz, cEx, dt, 9);
      // बायाँ हाथ — बोलते समय इशारा
      if (cTalk) this._easeArm(A.cL, -0.78 + Math.sin(t * 2.9) * 0.16, 0.42 + Math.sin(t * 1.7) * 0.13, -1.05 + Math.sin(t * 2.3) * 0.28, dt, 10);
      else if (cMoving) this._easeArm(A.cL, -0.25 + Math.sin(t * 5.2) * 0.3, 0.12, -0.55, dt, 10);
      else this._easeArm(A.cL, 0.05, 0.07, -0.18, dt, 8);

      // अल्फा: दायाँ हाथ — कंट्रोलर लेते/पकड़े हुए
      let pRx = 0.05, pRz = -0.07, pEx = -0.18;
      if (t >= T.give0 + 0.55 && t < T.give1 + 0.15) { pRx = -1.0; pRz = -0.12; pEx = -0.55; }
      else if (t >= T.give1 + 0.15 && t < T.stow) { pRx = -0.72; pRz = -0.16; pEx = -1.12; }
      this._easeArm(A.pR, pRx, pRz, pEx, dt, 9);
      if (pTalk) this._easeArm(A.pL, -0.6 + Math.sin(t * 3.1) * 0.14, 0.36 + Math.sin(t * 1.9) * 0.1, -0.95 + Math.sin(t * 2.4) * 0.25, dt, 10);
      else if (pMoving) this._easeArm(A.pL, -0.25 + Math.sin(t * 5.2 + 1) * 0.3, 0.12, -0.55, dt, 10);
      else this._easeArm(A.pL, 0.05, 0.07, -0.18, dt, 8);

      const applyArms = function (model, L, R) {
        const r = model.rig;
        r.armR.rotation.set(R.rx, 0, R.rz); r.elbowR.rotation.set(R.ex, 0, 0);
        r.armL.rotation.set(L.rx, 0, L.rz); r.elbowL.rotation.set(L.ex, 0, 0);
      };
      applyArms(cmd.stand, A.cL, A.cR);
      applyArms(ply.stand, A.pL, A.pR);
      // सिर — सामने वाले की तरफ़ हल्का मोड़
      if (cMode === 'face') cmd.stand.rig.head.rotation.y = lerp(cmd.stand.rig.head.rotation.y, clamp((pYaw - cYaw) * 0.55, -0.5, 0.5), Math.min(1, dt * 6));
      if (pMode === 'face') ply.stand.rig.head.rotation.y = lerp(ply.stand.rig.head.rotation.y, clamp((cYaw - pYaw) * 0.55, -0.5, 0.5), Math.min(1, dt * 6));

      // कंट्रोलर की जगह
      const ctl = this.controller;
      const cHand = new V3(), pHand = new V3();
      if (cMode !== 'hidden') { cmd.stand.group.updateMatrixWorld(true); cmd.stand.rig.elbowR.localToWorld(cHand.set(0, -0.34, 0.035)); }
      if (pMode !== 'hidden') { ply.stand.group.updateMatrixWorld(true); ply.stand.rig.elbowR.localToWorld(pHand.set(0, -0.34, 0.035)); }
      // पकड़ का कोण (स्क्रीन ऊपर-सामने)
      const handQuat = function (yaw, tiltX, out) {
        out.setFromEuler(new THREE.Euler(tiltX, Math.atan2(-Math.sin(yaw), -Math.cos(yaw)) + Math.PI, 0, 'YXZ'));
        return out;
      };
      const _e1 = new THREE.Euler();
      if (t < T.stow && !cSeated && !(t >= T.board2b)) {
        ctl.visible = true;
        if (t < T.give0) {
          ctl.position.copy(cHand);
          ctl.rotation.set(-0.5, cYaw + Math.PI, 0.08);
        } else if (t < T.give1) {
          const k = (t - T.give0) / (T.give1 - T.give0);
          const e = k * k * (3 - 2 * k);
          ctl.position.lerpVectors(cHand, pHand, e);
          ctl.position.y += Math.sin(e * Math.PI) * 0.06;
          ctl.rotation.set(lerp(-0.5, -0.42, e), lerpAngle(cYaw + Math.PI, pYaw + Math.PI, e), 0.06);
        } else {
          ctl.position.copy(pHand);
          ctl.rotation.set(-0.42, pYaw + Math.PI, 0.08);
        }
        if (ctl.material) { /* noop */ }
        // स्क्रीन की चमक (C4 सक्रिय होने जैसी ब्लिंक)
        const pulse = 0.55 + 0.45 * Math.sin(t * 6.0);
        ctl.userData.led.material.color.setRGB(1, 0.2 + pulse * 0.15, 0.12);
      } else {
        ctl.visible = false;
      }

      /* ================= 4. आवाज़ (इंजन) ================= */
      const audio = game.audio;
      const wantEngine = (t >= T.walk1b && t < T.cutDrop + 0.1) || (t >= T.board2b && t < T.end);
      if (wantEngine && audio) {
        if (!this._engineOn) { audio.jeepStart(); this._engineOn = true; }
        let lvl = 0.16;
        if ((t >= T.drive0 && t < T.drive1) || t >= T.go0) lvl = 0.2 + speedLevel * 0.72;
        else if (t >= T.drive1 && t < T.cutDrop) lvl = 0.12;
        audio.jeepSet(lvl);
      } else if (this._engineOn && audio) {
        audio.jeepStop(); this._engineOn = false;
      }

      /* ================= 5. कैमरा ================= */
      const _p = new V3(), _t = new V3(), _q = new V3();
      const look = function (px, py, pz, tx, ty, tz, fov) {
        cam.position.set(px, py, pz);
        _t.set(tx, ty, tz);
        cam.lookAt(_t);
        cam.fov = fov;
        cam.updateProjectionMatrix();
      };
      // camera-स्थिति _p में, लक्ष्य अलग _q में (दोनों अलग वेक्टर ज़रूरी)
      const jl = function (x, y, z, out) { return L2W(x, y, z, out || _p); };
      const C = cW, P = pW;

      if (t < 4.5) {
        // 1) वाइड स्थापना — जीप के आगे-बाएँ से धीरे-धीरे पास
        const u = t / 4.5;
        jl(-4.75 + u * 0.4, 2.4 - u * 0.12, 6.85 - u * 0.35);
        const q = jl(-0.15, 1.3, 2.9, _q);
        look(_p.x, _p.y, _p.z, q.x, q.y, q.z, 44);
      } else if (t < 10.3) {
        // 2) अल्फा के कंधे के पीछे से कमांडर
        const u = (t - 4.5) / 5.8;
        let dx = C.x - P.x, dz = C.z - P.z; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
        const rx = dz, rz = -dx;
        _p.set(P.x - dx * 1.95 + rx * (1.08 - u * 0.08), 1.7 + Math.sin(t * 0.9) * 0.012, P.z - dz * 1.95 + rz * (1.08 - u * 0.08));
        look(_p.x, _p.y, _p.z, C.x + dx * 0.15, 1.5, C.z + dz * 0.15, 40);
      } else if (t < 14.9) {
        // 3) साइड से दोनों (जीप के आगे-बाएँ से, दोनों प्रोफ़ाइल में)
        const u = (t - 10.3) / 4.6;
        jl(-2.2 + u * 0.36, 1.86 - u * 0.05, 7.3 - u * 0.3);
        const q = jl(-0.15, 1.25, 2.95, _q);
        look(_p.x, _p.y, _p.z, q.x, q.y, q.z, 42);
      } else if (t < 17.4) {
        // 4) कमांडर के कंधे के पीछे से अल्फा (उसकी लाइन)
        const u = (t - 14.9) / 2.5;
        let dx = P.x - C.x, dz = P.z - C.z; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
        const rx = dz, rz = -dx;
        _p.set(C.x - dx * 1.48 + rx * 0.72, 1.68 + u * 0.02, C.z - dz * 1.48 + rz * 0.72);
        look(_p.x, _p.y, _p.z, P.x, 1.5, P.z, 38);
      } else if (t < 20.8) {
        // 5) जीप की तरफ चलते हुए
        const u = (t - 17.4) / 3.4;
        jl(4.0 - u * 0.45, 1.95, 6.6 - u * 0.5);
        const q = jl(-0.05, 1.12, 1.6 + u * 0.45, _q);
        look(_p.x, _p.y, _p.z, q.x, q.y, q.z, 48);
      } else if (t < T.cutDrop) {
        // 6) ड्राइव — जीप के पीछे से चेज़ कैमरा (थोड़ा नीचे देखता हुआ, horizon ऊपर)
        jl(-0.95, 3.35, -5.3);
        const q = jl(0, 0.95, 5.2, _q);
        look(_p.x, _p.y, _p.z, q.x, q.y, q.z, 46);
      } else if (t < 27.55) {
        // 7) उतरना
        const u = (t - 25.25) / 2.3;
        jl(3.55 - u * 0.4, 1.62, 5.5 - u * 0.5);
        const q = jl(0.35, 1.12, 1.7, _q);
        look(_p.x, _p.y, _p.z, q.x, q.y, q.z, 46);
      } else if (t < 32.3) {
        // 8) कंट्रोलर की सौंप-सौंपी — सामने से साइड शॉट (दोनों प्रोफ़ाइल में, बीच में कंट्रोलर)
        const u = (t - 27.55) / 4.75;
        jl(-0.2 + u * 0.14, 1.5, 6.85 - u * 0.25);
        look(_p.x, _p.y, _p.z, (C.x + P.x) / 2, 1.27, (C.z + P.z) / 2, 40);
      } else if (t < 34.4) {
        // 9) कमांडर के कंधे के पीछे से अल्फा
        let dx = P.x - C.x, dz = P.z - C.z; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
        const rx = dz, rz = -dx;
        _p.set(C.x - dx * 1.48 + rx * 0.72, 1.68, C.z - dz * 1.48 + rz * 0.72);
        look(_p.x, _p.y, _p.z, P.x, 1.52, P.z, 38);
      } else if (t < 37.7) {
        // 10) दूसरी तरफ़ से दोनों
        const u = (t - 34.4) / 3.3;
        jl(-1.5 - u * 0.15, 1.5, 5.9 - u * 0.3);
        look(_p.x, _p.y, _p.z, (C.x + P.x) / 2, 1.24, (C.z + P.z) / 2, 40);
      } else if (t < T.go0) {
        // 11) वापस जीप में बैठना
        const u = (t - 37.7) / (T.go0 - 37.7);
        jl(4.0 - u * 0.35, 1.95, 6.5 - u * 0.55);
        const q = jl(-0.05, 1.08, 2.1 - u * 1.0, _q);
        look(_p.x, _p.y, _p.z, q.x, q.y, q.z, 48);
      } else {
        // 12) जीप का जंगल में गायब होना — उतरने की जगह से खड़े होकर जीप को जाते देखना
        const u = Math.min(1, (t - T.go0) / (T.end - T.go0));
        _p.copy(this.dropCam);
        _p.y += u * 0.45;
        _p.x += 0.5 * u; _p.z += 1.2 * u;   // हल्का पीछे खिसकना
        look(_p.x, _p.y, _p.z, jx, 1.25, jz, 46 + u * 7);
      }

      /* ================= 6. डायलॉग UI + फेड ================= */
      const el = this.el;
      if (el.layer) {
        const lines = (ATE.STORY.intro && ATE.STORY.intro.lines) || [];
        let line = null;
        for (let i = 0; i < lines.length; i++) if (t >= lines[i].t0 && t < lines[i].t1) { line = lines[i]; break; }
        if (line) {
          const key = line.t0 + '|' + line.who;
          if (key !== this._lastLineKey) {
            this._lastLineKey = key;
            el.speaker.textContent = line.who;
            el.speaker.classList.toggle('alfa', line.who === 'अल्फा');
            el.dlg.classList.add('show');
          }
          const n = Math.min(line.text.length, Math.floor((t - line.t0) * 42) + 1);
          const shown = line.text.slice(0, n);
          if (shown !== this._lastShown) { this._lastShown = shown; el.text.textContent = shown; }
        } else if (this._lastLineKey !== '') {
          this._lastLineKey = ''; this._lastShown = '';
          el.dlg.classList.remove('show');
        }
        const fadeIn = clamp((1.15 - t) / 0.9, 0, 1);
        const fadeOut = clamp((t - T.fadeOut0) / (T.fadeOut1 - T.fadeOut0), 0, 1);
        el.fade.style.opacity = Math.max(fadeIn, fadeOut).toFixed(3);
      }

      return t >= T.end;
    }

    destroy() {
      if (this._destroyed) return;
      this._destroyed = true;
      const g = this.game;
      if (g && g.audio) g.audio.jeepStop();
      this._engineOn = false;
      const rm = function (o) { if (o && o.parent) o.parent.remove(o); };
      // GLB जीप के पहिये वापस मूल मॉडल-ट्री में लगाओ (दोबारा इस्तेमाल के लिए)
      if (this.jeep && this.jeep.wheelRestore) {
        for (let i = 0; i < this.jeep.wheelRestore.length; i++) {
          const w = this.jeep.wheelRestore[i];
          if (w.orig && w.orig.parent) {
            w.orig.parent.add(w.node);
            w.node.position.copy(w.orig.pos);
            w.node.quaternion.copy(w.orig.quat);
            w.node.scale.copy(w.orig.scale);
          }
        }
      }
      rm(this.jeep.group);
      rm(this.controller);
      rm(this.actors.cmd.stand.group);
      rm(this.actors.ply.stand.group);
      const el = this.el;
      if (el.layer) {
        el.layer.classList.add('hidden');
        el.dlg.classList.remove('show');
        el.text.textContent = '';
        el.fade.style.opacity = '0';
      }
      if (g && g.camera) { g.camera.fov = 76; g.camera.updateProjectionMatrix(); }
    }
  }

  ATE.Intro = Intro;
})();
