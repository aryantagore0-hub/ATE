/* ============================================================
   ATE — Attack To Enemy  |  weapons.js  (v3)
   चाकू, साइलेंस्ड पिस्तौल और असॉल्ट राइफल — डिटेल्ड 3D मॉडल,
   दस्तानों वाले हाथ + अग्रबाहु, और एनिमेशन: निकालना (draw),
   साँस का हिलना, चलने पर बॉब, स्प्रिंट में नीची पकड़, ADS,
   गोली पर किक + स्लाइड/बोल्ट, रीलोड (मैग निकलना-लगना + बोल्ट),
   चाकू का वार।
   ============================================================ */
(function () {
  'use strict';
  const ATE = window.ATE;

  class Weapons {
    constructor(game) {
      this.game = game;
      this.camera = game.camera;

      this.defs = [
        {
          id: 'knife', name: 'चाकू', type: 'melee',
          damage: 200, range: 2.8, rate: 0.55, auto: false, loud: 0,
          recoil: 0, headMult: 1
        },
        {
          id: 'pistol', name: 'M1911 पिस्तौल', type: 'gun',
          damage: 34, headMult: 2.6, range: 80, rate: 0.3, auto: false, loud: 0,
          magSize: 12, mag: 12, reserve: 48, maxReserve: 96, reloadTime: 1.5,
          spread: 0.013, aimSpread: 0.0035, recoil: 0.02
        },
        {
          id: 'rifle', name: 'AK-74 राइफल', type: 'gun',
          damage: 26, headMult: 2.5, range: 100, rate: 0.105, auto: true, loud: 38,
          magSize: 30, mag: 30, reserve: 90, maxReserve: 180, reloadTime: 2.1,
          spread: 0.034, aimSpread: 0.011, recoil: 0.011
        }
      ];

      this.active = 2;            // शुरू में राइफल
      this.triggerHeld = false;
      this.cooldown = 0;
      this.reloading = false;
      this.reloadTimer = 0;
      this.aiming = false;
      this.aimBlend = 0;
      this.raiseAnim = 0;
      this.kick = 0;
      this.swing = 0;
      this.bobT = 0;
      this.bobAmp = 0.2;
      this.time = 0;
      this.sprintBlend = 0;
      this.visible = false;

      this.raycaster = new THREE.Raycaster();
      this.groups = [];
      this.bases = [];
      this.aims = [];
      this.muzzles = [];
      this.parts = [];

      // कैमरे पर छोटी रोशनी ताकि हथियार अँधेरे में दिखे
      this.camLight = new THREE.PointLight(0xfff0d8, 0.75, 4.5, 2);
      this.camLight.position.set(0.15, 0.2, 0.25);
      this.camera.add(this.camLight);

      this._buildModels();
      // GLB मॉडल पहले से तैयार हों (जैसे मिशन दोबारा शुरू करने पर) तो तुरंत लगाओ
      if (ATE.Assets && ATE.Assets.ready) {
        if (ATE.Assets.ready.ak && ATE.Assets.ak) this.onAsset('ak', ATE.Assets.ak);
        if (ATE.Assets.ready.m1911 && ATE.Assets.m1911) this.onAsset('m1911', ATE.Assets.m1911);
      }
      this.groups.forEach(function (g, i) { g.visible = (i === this.active); }, this);
    }

    /* ---------- छोटे हेल्पर ---------- */
    _buildModels() {
      const L = function (color, emissive) {
        return new THREE.MeshLambertMaterial({ color: color, emissive: emissive || 0x000000 });
      };
      const M = {
        metal: L(0x343b43, 0x07090b),
        dark: L(0x1a1d21, 0x040506),
        steel: L(0xb6bec6, 0x15191c),
        bright: L(0xe6edf3, 0x272d33),
        wood: L(0x7a5730, 0x1a1109),
        woodDark: L(0x4c3620, 0x0e0905),
        grip: L(0x2a2925, 0x050504),
        polymer: L(0x2f3330, 0x060707),
        brass: L(0xc7a24c, 0x2a2109),
        glove: L(0x2d312c, 0x050605),
        glovePad: L(0x181a1b, 0x030303),
        sleeve: L(0x3a4430, 0x080a06),
        sleeveDark: L(0x262d1e, 0x050604),
        cuff: L(0x22251e, 0x040504),
        strap: L(0x1f211d, 0x030403),
        lens: new THREE.MeshPhongMaterial({ color: 0x2e4a58, emissive: 0x0c1a22, specular: 0xa8c8e0, shininess: 110 }),
        scopeGlass: new THREE.MeshBasicMaterial({ color: 0x9fd2ea, transparent: true, opacity: 0.11, depthWrite: false, side: THREE.DoubleSide }),
        dot: new THREE.MeshBasicMaterial({ color: 0xff2d1c }),
        dotGlow: new THREE.MeshBasicMaterial({ color: 0xff3a22, transparent: true, opacity: 0.32, depthWrite: false })
      };

      // GLB मॉडल आने पर प्रोसीड्यूरल बंदूक के हिस्से छिपाने के लिए capture सूची
      let capture = null;

      const addBox = function (parent, w, h, d, x, y, z, mat, rx, ry, rz) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
        m.position.set(x, y, z);
        if (rx) m.rotation.x = rx;
        if (ry) m.rotation.y = ry;
        if (rz) m.rotation.z = rz;
        m.castShadow = false; m.receiveShadow = false; m.frustumCulled = false;
        parent.add(m);
        if (capture) capture.push(m);
        return m;
      };
      const addCyl = function (parent, r, len, x, y, z, mat, seg, rx, ry, rz) {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg || 10), mat);
        m.rotation.x = (rx == null ? Math.PI / 2 : rx);
        if (ry) m.rotation.y = ry;
        if (rz) m.rotation.z = rz;
        m.position.set(x, y, z);
        m.frustumCulled = false;
        parent.add(m);
        if (capture) capture.push(m);
        return m;
      };
      const addSph = function (parent, r, x, y, z, mat, sx, sy, sz) {
        const m = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), mat);
        m.position.set(x, y, z);
        if (sx) m.scale.set(sx, sy || sx, sz || sx);
        m.frustumCulled = false;
        parent.add(m);
        if (capture) capture.push(m);
        return m;
      };
      // A से B तक मोटाई बदलने वाली बाँह/अग्रबाहु (सिलेंडर)
      const _up = new THREE.Vector3(0, 1, 0), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _dir = new THREE.Vector3();
      const addLimb = function (parent, A, B, rA, rB, mat, seg) {
        _a.set(A[0], A[1], A[2]); _b.set(B[0], B[1], B[2]);
        _dir.copy(_b).sub(_a);
        const len = _dir.length();
        const m = new THREE.Mesh(new THREE.CylinderGeometry(rB, rA, len, seg || 8), mat);
        m.position.copy(_a).addScaledVector(_dir, 0.5);
        m.quaternion.setFromUnitVectors(_up, _dir.normalize());
        m.frustumCulled = false;
        parent.add(m);
        return m;
      };
      // दस्ताने के कार्टून-स्टाइल उभार (उँगलियाँ)
      const fingers = function (parent, mat, padMat, list) {
        for (let i = 0; i < list.length; i++) {
          const f = list[i];
          const fm = addBox(parent, f[0], f[1], f[2], f[3], f[4], f[5], mat, f[6] || 0, f[7] || 0, f[8] || 0);
          if (padMat && f.length > 9) {
            addBox(fm, f[0] * 0.86, f[1] * 0.9, f[2] * 0.34, 0, 0, -f[2] * 0.36, padMat);
          }
        }
      };

      /* ============================================================
         0: चाकू
         ============================================================ */
      {
        const g = new THREE.Group();
        // हैंडल
        addBox(g, 0.04, 0.056, 0.155, 0, 0, 0.06, M.grip);
        for (let i = 0; i < 4; i++) addBox(g, 0.043, 0.059, 0.012, 0, 0, 0.012 + i * 0.033, M.dark);
        addBox(g, 0.048, 0.064, 0.022, 0, 0, 0.148, M.steel);              // पोमेल
        addBox(g, 0.056, 0.022, 0.03, 0, 0.0, -0.022, M.dark);            // गार्ड
        addBox(g, 0.03, 0.07, 0.024, 0, 0.0, -0.022, M.steel, 0, 0, 0.35); // क्विलन
        // ब्लेड
        addBox(g, 0.016, 0.064, 0.3, 0, 0.008, -0.19, M.steel);
        addBox(g, 0.007, 0.026, 0.3, 0, -0.018, -0.19, M.bright);         // धार
        addBox(g, 0.018, 0.012, 0.22, 0, 0.016, -0.17, M.dark);           // फुलर
        for (let i = 0; i < 5; i++) addBox(g, 0.019, 0.01, 0.018, 0, 0.043, -0.075 - i * 0.04, M.dark); // आरी
        // नोक (क्लिप पॉइंट)
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.046, 0.15, 4), M.steel);
        tip.rotation.z = Math.PI / 4;
        tip.rotation.x = -Math.PI / 2;
        tip.scale.set(0.3, 1, 1);
        tip.position.set(0, 0.008, -0.41);
        tip.frustumCulled = false;
        g.add(tip);
        addBox(g, 0.008, 0.03, 0.12, 0, 0.0, -0.36, M.bright);

        // दायाँ दस्ताना (हैंडल पर) + अग्रबाहु
        addBox(g, 0.058, 0.105, 0.105, 0.046, -0.004, 0.07, M.glove, 0, 0, -0.12);
        fingers(g, M.glove, M.glovePad, [
          [0.088, 0.024, 0.046, -0.008, 0.036, 0.026, 0, 0, 0.06, 1],
          [0.092, 0.024, 0.048, -0.01, 0.012, 0.026, 0, 0, 0.04, 1],
          [0.088, 0.024, 0.046, -0.008, -0.012, 0.028, 0, 0, 0.02, 1],
          [0.08, 0.023, 0.042, -0.004, -0.036, 0.032, 0, 0, -0.02, 1]
        ]);
        addBox(g, 0.03, 0.034, 0.08, -0.03, 0.042, 0.07, M.glove, -0.2, 0, 0.15); // अँगूठा
        addLimb(g, [0.062, -0.03, 0.11], [0.2, -0.24, 0.42], 0.05, 0.066, M.sleeve, 8);
        addLimb(g, [0.06, -0.028, 0.105], [0.086, -0.064, 0.155], 0.053, 0.058, M.cuff, 8);
        addLimb(g, [0.052, -0.018, 0.092], [0.07, -0.044, 0.126], 0.057, 0.06, M.strap, 8);

        this.camera.add(g);
        this.groups.push(g);
        this.bases.push({ x: 0.3, y: -0.265, z: -0.5, rx: -0.1, ry: 0.3, rz: -0.3 });
        this.aims.push({ x: 0.2, y: -0.24, z: -0.42, rx: -0.05, ry: 0.15, rz: -0.5 });
        this.muzzles.push(new THREE.Vector3(0, 0.006, -0.46));
        this.parts.push({});
      }

      /* ============================================================
         1: साइलेंस्ड पिस्तौल
         ============================================================ */
      {
        const g = new THREE.Group();

        // GLB M1911 आने पर ये प्रोसीड्यूरल हिस्से छिप जाएँगे (हाथ रहेंगे)
        const gunMeshes = [];
        capture = gunMeshes;

        // स्लाइड (अलग ग्रुप — रिकॉइल/लॉक-बैक के लिए)
        const slide = new THREE.Group();
        g.add(slide);
        addBox(slide, 0.05, 0.056, 0.26, 0, 0.042, -0.03, M.metal);           // स्लाइड बॉडी
        addBox(slide, 0.042, 0.012, 0.26, 0, 0.073, -0.03, M.dark);           // ऊपरी चैनल
        for (let i = 0; i < 4; i++) {
          addBox(slide, 0.053, 0.04, 0.009, 0, 0.043, -0.105 - i * 0.017, M.dark); // अगली सीरेशन
          addBox(slide, 0.053, 0.04, 0.009, 0, 0.043, 0.052 + i * 0.017, M.dark);  // पिछली सीरेशन
        }
        addBox(slide, 0.007, 0.032, 0.075, 0.026, 0.058, -0.01, M.dark);       // इजेक्शन पोर्ट
        addBox(slide, 0.008, 0.05, 0.02, 0.027, 0.045, 0.085, M.steel);        // एक्सट्रैक्टर
        addBox(slide, 0.008, 0.014, 0.09, -0.028, 0.032, 0.02, M.dark);        // स्लाइड स्टॉप लीवर
        addBox(slide, 0.006, 0.006, 0.03, -0.029, 0.036, 0.0, M.steel);
        // निशाने
        addBox(slide, 0.044, 0.009, 0.022, 0, 0.081, 0.088, M.dark);           // रियर साइट बेस
        addBox(slide, 0.014, 0.018, 0.016, -0.015, 0.093, 0.088, M.dark);
        addBox(slide, 0.014, 0.018, 0.016, 0.015, 0.093, 0.088, M.dark);
        addBox(slide, 0.0034, 0.0034, 0.003, -0.015, 0.094, 0.098, M.dot);     // ट्रिटियम डॉट
        addBox(slide, 0.0034, 0.0034, 0.003, 0.015, 0.094, 0.098, M.dot);
        addBox(slide, 0.009, 0.02, 0.024, 0, 0.086, -0.148, M.dark);           // फ्रंट साइट
        addBox(slide, 0.0034, 0.0034, 0.003, 0, 0.094, -0.135, M.dot);

        // बैरल + साइलेंसर
        addCyl(g, 0.011, 0.1, 0, 0.036, -0.2, M.dark, 8);
        addCyl(g, 0.03, 0.24, 0, 0.036, -0.345, M.dark, 12);                  // साइलेंसर
        addCyl(g, 0.032, 0.012, 0, 0.036, -0.27, M.metal, 12);
        addCyl(g, 0.032, 0.012, 0, 0.036, -0.345, M.metal, 12);
        addCyl(g, 0.032, 0.012, 0, 0.036, -0.42, M.metal, 12);
        addCyl(g, 0.031, 0.018, 0, 0.036, -0.462, M.steel, 12);
        addBox(g, 0.014, 0.014, 0.004, 0, 0.036, -0.472, M.dark);             // मज़ल होल

        // फ्रेम
        addBox(g, 0.046, 0.032, 0.22, 0, 0.0, -0.045, M.polymer);              // फ्रेम
        addBox(g, 0.04, 0.016, 0.1, 0, -0.016, -0.1, M.polymer);               // डस्ट कवर
        addBox(g, 0.05, 0.016, 0.05, 0, 0.012, 0.12, M.polymer, -0.28);        // बीवरटेल
        addBox(g, 0.014, 0.01, 0.095, 0, -0.064, 0.008, M.polymer);            // ट्रिगर गार्ड नीचे
        addBox(g, 0.014, 0.05, 0.012, 0, -0.04, -0.042, M.polymer, 0.2);       // ट्रिगर गार्ड आगे
        addBox(g, 0.013, 0.036, 0.012, 0, -0.03, 0.024, M.steel, -0.3);        // ट्रिगर
        addBox(g, 0.012, 0.035, 0.018, 0, 0.058, 0.128, M.dark, -0.4);         // हैमर
        addBox(g, 0.05, 0.03, 0.045, 0, 0.022, -0.01, M.dark);                 // स्लाइड रेल
        // ग्रिप
        addBox(g, 0.05, 0.16, 0.086, 0, -0.088, 0.074, M.polymer, 0.24);
        addBox(g, 0.054, 0.1, 0.06, 0, -0.09, 0.074, M.grip, 0.24);            // ग्रिप पैनल
        addBox(g, 0.053, 0.145, 0.026, 0, -0.088, 0.112, M.grip, 0.24);        // बैकस्ट्रैप

        // मैगज़ीन (रीलोड में निकलती है — सिर्फ़ नीचे की प्लेट बाहर दिखती है)
        const mag = new THREE.Group();
        g.add(mag);
        addBox(mag, 0.036, 0.12, 0.058, 0, -0.1, 0.076, M.metal, 0.24);
        addBox(mag, 0.046, 0.06, 0.068, 0, -0.15, 0.086, M.dark, 0.24);
        addBox(mag, 0.058, 0.022, 0.098, 0, -0.178, 0.094, M.dark, 0.24);      // बेस प्लेट
        addBox(mag, 0.016, 0.02, 0.02, 0, -0.19, 0.094, M.steel, 0.24);
        mag.position.set(0, 0, 0);
        capture = null;

        // दायाँ हाथ (ग्रिप पर)
        addBox(g, 0.052, 0.1, 0.088, 0.036, -0.08, 0.09, M.glove, 0.24);
        fingers(g, M.glove, M.glovePad, [
          [0.086, 0.025, 0.036, -0.004, -0.052, 0.03, 0.08, 0, 0.05, 1],
          [0.09, 0.026, 0.038, -0.006, -0.078, 0.03, 0.12, 0, 0.03, 1],
          [0.086, 0.025, 0.036, -0.004, -0.104, 0.034, 0.16, 0, 0.01, 1],
          [0.078, 0.024, 0.034, 0, -0.128, 0.042, 0.2, 0, -0.02, 1]
        ]);
        addBox(g, 0.028, 0.076, 0.034, -0.034, -0.05, 0.082, M.glove, -0.3, 0, 0.12); // दायाँ अँगूठा
        addLimb(g, [0.064, -0.125, 0.12], [0.27, -0.36, 0.5], 0.05, 0.066, M.sleeve, 8);
        addLimb(g, [0.06, -0.118, 0.112], [0.088, -0.155, 0.166], 0.053, 0.058, M.cuff, 8);

        // बायाँ हाथ (सहारा देता हुआ)
        addBox(g, 0.052, 0.088, 0.088, -0.04, -0.098, 0.062, M.glove, 0.24, 0, -0.08);
        fingers(g, M.glove, M.glovePad, [
          [0.092, 0.025, 0.034, 0.004, -0.078, 0.016, 0.16, 0, -0.04, 1],
          [0.096, 0.026, 0.036, 0.004, -0.104, 0.018, 0.2, 0, -0.04, 1],
          [0.09, 0.025, 0.034, 0.004, -0.13, 0.024, 0.24, 0, -0.04, 1],
          [0.08, 0.024, 0.032, 0.002, -0.152, 0.032, 0.26, 0, -0.04, 1]
        ]);
        addBox(g, 0.028, 0.03, 0.08, -0.058, -0.055, 0.012, M.glove, 0.05, 0.25, 0); // बायाँ अँगूठा
        addLimb(g, [-0.07, -0.132, 0.095], [-0.25, -0.36, 0.47], 0.05, 0.066, M.sleeve, 8);
        addLimb(g, [-0.066, -0.126, 0.09], [-0.098, -0.17, 0.14], 0.053, 0.058, M.cuff, 8);

        this.camera.add(g);
        this.groups.push(g);
        this.bases.push({ x: 0.235, y: -0.215, z: -0.46, rx: 0.0, ry: 0.03, rz: 0.0 });
        this.aims.push({ x: 0.0, y: -0.088, z: -0.4, rx: 0.0, ry: 0.0, rz: 0.0 });
        this.muzzles.push(new THREE.Vector3(0, 0.036, -0.475));
        this.parts.push({ slide: slide, mag: mag, magBaseY: 0, magBaseZ: 0, gunMeshes: gunMeshes });
      }

      /* ============================================================
         2: असॉल्ट राइफल (वुड-फर्नीचर + रेल + रेड-डॉट)
         ============================================================ */
      {
        const g = new THREE.Group();

        // GLB AK-74 आने पर ये प्रोसीड्यूरल हिस्से छिप जाएँगे (हाथ रहेंगे)
        const gunMeshes = [];
        capture = gunMeshes;

        // रिसीवर
        addBox(g, 0.057, 0.086, 0.36, 0, -0.004, -0.02, M.metal);
        addBox(g, 0.05, 0.032, 0.3, 0, 0.04, -0.01, M.metal);
        addCyl(g, 0.034, 0.3, 0, 0.052, -0.01, M.metal, 12);                    // धूल का ढक्कन (गोल)
        addBox(g, 0.052, 0.006, 0.2, 0, 0.085, 0.0, M.dark);                   // रेल
        for (let i = 0; i < 7; i++) addBox(g, 0.056, 0.006, 0.012, 0, 0.09, -0.07 + i * 0.024, M.dark);
        addBox(g, 0.006, 0.03, 0.08, 0.03, 0.045, -0.03, M.dark);              // इजेक्शन पोर्ट
        addBox(g, 0.007, 0.016, 0.085, -0.032, 0.005, 0.07, M.steel, 0, 0, 0.22); // सेफ़्टी लीवर
        addBox(g, 0.012, 0.012, 0.02, -0.034, 0.0, 0.045, M.dark);
        for (let i = 0; i < 3; i++) addCyl(g, 0.006, 0.012, -0.031, -0.022 + i * 0.022, 0.11, M.dark, 6, 0, 0, Math.PI / 2);
        addBox(g, 0.05, 0.012, 0.016, 0, 0.108, 0.095, M.dark);                // रियर साइट बेस

        // रेड-डॉट ऑप्टिक — खुला (हॉलो) फ़्रेम, पारदर्शी शीशा और लाल डॉट
        // (पहले ठोस बॉक्स था जो ADS में पूरा नज़ारा ढक देता था)
        addBox(g, 0.042, 0.022, 0.1, 0, 0.108, 0.0, M.dark);                    // माउंट
        addBox(g, 0.05, 0.012, 0.075, 0, 0.122, 0.0, M.dark);                  // राइज़र
        addBox(g, 0.052, 0.013, 0.07, 0, 0.132, 0.0, M.dark);                  // नीची रेल
        addBox(g, 0.052, 0.013, 0.07, 0, 0.192, 0.0, M.dark);                  // ऊपरी रेल
        addBox(g, 0.013, 0.062, 0.07, -0.0305, 0.162, 0.0, M.dark);            // बायाँ खंभा
        addBox(g, 0.013, 0.062, 0.07, 0.0305, 0.162, 0.0, M.dark);             // दायाँ खंभा
        addBox(g, 0.024, 0.012, 0.052, -0.026, 0.2, 0.0, M.metal);             // कोनों की टोपी
        addBox(g, 0.024, 0.012, 0.052, 0.026, 0.2, 0.0, M.metal);
        addBox(g, 0.052, 0.012, 0.004, 0, 0.2, -0.026, M.dark);                // सामने की ढाल
        addBox(g, 0.012, 0.062, 0.004, -0.030, 0.162, -0.026, M.dark);
        addBox(g, 0.012, 0.062, 0.004, 0.030, 0.162, -0.026, M.dark);
        // पारदर्शी शीशे (सामने + पीछे) — इनके आर-पार असली दुनिया दिखती है
        addBox(g, 0.048, 0.05, 0.002, 0, 0.162, -0.024, M.scopeGlass);         // सामने का शीशा
        addBox(g, 0.048, 0.05, 0.002, 0, 0.162, 0.026, M.scopeGlass);          // पीछे का शीशा
        addSph(g, 0.0017, 0, 0.162, 0.004, M.dot);                             // लाल डॉट
        addSph(g, 0.0042, 0, 0.162, 0.004, M.dotGlow);                         // डॉट की चमक
        addCyl(g, 0.013, 0.022, 0.037, 0.162, 0.0, M.dark, 8, 0, 0, Math.PI / 2); // नॉब
        addCyl(g, 0.013, 0.016, 0, 0.162, 0.026, M.dark, 8);                   // बैटरी कैप

        // हाथ वाला हिस्सा (लकड़ी) + गैस ट्यूब
        addBox(g, 0.066, 0.06, 0.27, 0, -0.012, -0.295, M.polymer);
        addBox(g, 0.06, 0.036, 0.26, 0, 0.036, -0.295, M.wood);
        for (let i = 0; i < 3; i++) {
          addBox(g, 0.068, 0.012, 0.045, 0, -0.018, -0.2 - i * 0.085, M.dark);  // वेंट/पट्टी
        }
        addBox(g, 0.012, 0.05, 0.22, 0.034, -0.006, -0.295, M.dark);           // साइड रेल
        addCyl(g, 0.015, 0.24, 0, 0.06, -0.27, M.dark, 8);                    // गैस ट्यूब
        addBox(g, 0.032, 0.062, 0.038, 0, 0.034, -0.44, M.metal);              // गैस ब्लॉक

        // नली + मज़ल ब्रेक + अगला निशाना
        addCyl(g, 0.0125, 0.27, 0, 0.0, -0.56, M.dark, 10);
        addCyl(g, 0.02, 0.08, 0, 0.0, -0.7, M.metal, 10);
        addCyl(g, 0.022, 0.01, 0, 0.0, -0.675, M.dark, 10);
        addCyl(g, 0.022, 0.01, 0, 0.0, -0.725, M.dark, 10);
        addBox(g, 0.03, 0.024, 0.045, 0, 0.032, -0.655, M.metal);              // साइट बेस
        addBox(g, 0.008, 0.058, 0.012, 0, 0.064, -0.655, M.dark);              // पोस्ट
        addBox(g, 0.007, 0.062, 0.026, -0.019, 0.064, -0.655, M.dark);         // इयर
        addBox(g, 0.007, 0.062, 0.026, 0.019, 0.064, -0.655, M.dark);
        addCyl(g, 0.005, 0.22, 0, -0.028, -0.56, M.steel, 6);                  // क्लीनिंग रॉड

        // स्टॉक
        addBox(g, 0.054, 0.082, 0.2, 0, -0.02, 0.3, M.wood);
        addBox(g, 0.05, 0.03, 0.18, 0, 0.018, 0.3, M.woodDark);
        addBox(g, 0.06, 0.125, 0.03, 0, -0.036, 0.415, M.dark);                // बट प्लेट
        addBox(g, 0.06, 0.095, 0.03, 0, -0.03, 0.425, M.grip);
        addBox(g, 0.07, 0.03, 0.05, 0, -0.012, 0.27, M.steel);                 // स्लिंग लूप

        // पिस्तौल ग्रिप + ट्रिगर गार्ड
        addBox(g, 0.048, 0.13, 0.064, 0, -0.105, 0.135, M.grip, 0.3);
        addBox(g, 0.052, 0.05, 0.07, 0, -0.09, 0.13, M.dark, 0.3);             // ग्रिप टेक्सचर
        addBox(g, 0.014, 0.009, 0.09, 0, -0.082, 0.072, M.dark);               // गार्ड नीचे
        addBox(g, 0.014, 0.05, 0.01, 0, -0.058, 0.03, M.dark, -0.2);           // गार्ड आगे
        addBox(g, 0.012, 0.042, 0.012, 0, -0.05, 0.058, M.steel, 0.28);        // ट्रिगर

        // चार्जिंग हैंडल / बोल्ट (अलग ग्रुप)
        const bolt = new THREE.Group();
        g.add(bolt);
        addBox(bolt, 0.008, 0.03, 0.12, -0.031, 0.035, 0.05, M.steel);
        addBox(bolt, 0.03, 0.014, 0.028, -0.046, 0.035, 0.1, M.steel);
        addCyl(bolt, 0.012, 0.034, -0.066, 0.035, 0.1, M.dark, 8, 0, 0, Math.PI / 2);
        addSph(bolt, 0.014, -0.084, 0.035, 0.1, M.dark);

        // मैगज़ीन (अलग ग्रुप; टेढ़ी)
        const mag = new THREE.Group();
        g.add(mag);
        mag.position.set(0, -0.05, 0.015);
        addBox(mag, 0.048, 0.12, 0.078, 0, -0.05, 0.0, M.polymer, 0.1);
        addBox(mag, 0.046, 0.11, 0.074, 0, -0.145, -0.012, M.polymer, 0.3);
        addBox(mag, 0.044, 0.1, 0.07, 0, -0.235, -0.045, M.polymer, 0.5);
        addBox(mag, 0.05, 0.022, 0.086, 0, -0.292, -0.076, M.dark, 0.5);       // फ़्लोर प्लेट
        addBox(mag, 0.05, 0.012, 0.02, 0, -0.1, -0.004, M.dark, 0.1);          // रिब
        addBox(mag, 0.048, 0.012, 0.02, 0, -0.19, -0.028, M.dark, 0.3);
        // ऊपर वाली कारतूस की झलक
        addSph(mag, 0.011, 0, 0.012, 0.0, M.brass);
        capture = null;

        // दायाँ हाथ (ग्रिप पर) + अग्रबाहु
        addBox(g, 0.054, 0.108, 0.094, 0.036, -0.108, 0.152, M.glove, 0.3);
        fingers(g, M.glove, M.glovePad, [
          [0.088, 0.027, 0.04, -0.004, -0.085, 0.09, 0.25, 0, 0.06, 1],
          [0.093, 0.028, 0.042, -0.006, -0.114, 0.088, 0.28, 0, 0.04, 1],
          [0.088, 0.027, 0.04, -0.004, -0.143, 0.09, 0.3, 0, 0.02, 1],
          [0.08, 0.026, 0.038, 0.0, -0.17, 0.098, 0.32, 0, -0.02, 1]
        ]);
        addBox(g, 0.032, 0.08, 0.036, -0.036, -0.078, 0.158, M.glove, -0.35, 0, 0.12); // अँगूठा
        addLimb(g, [0.066, -0.148, 0.19], [0.275, -0.4, 0.53], 0.05, 0.068, M.sleeve, 8);
        addLimb(g, [0.062, -0.14, 0.182], [0.09, -0.182, 0.238], 0.053, 0.06, M.cuff, 8);
        addLimb(g, [0.054, -0.128, 0.166], [0.072, -0.156, 0.206], 0.058, 0.062, M.strap, 8);

        // बायाँ हाथ (हैंडगार्ड के नीचे) + अग्रबाहु
        addBox(g, 0.056, 0.09, 0.115, -0.058, -0.035, -0.3, M.glove, 0.08, 0.08, 0.22);
        fingers(g, M.glove, M.glovePad, [
          [0.084, 0.03, 0.03, -0.014, -0.058, -0.345, 0, 0, -0.12, 1],
          [0.09, 0.031, 0.031, -0.012, -0.058, -0.312, 0, 0, -0.12, 1],
          [0.086, 0.03, 0.03, -0.012, -0.06, -0.279, 0, 0, -0.12, 1],
          [0.08, 0.028, 0.028, -0.01, -0.064, -0.248, 0, 0, -0.12, 1]
        ]);
        // उँगलियों की नोकें हैंडगार्ड के दाईं तरफ़ ऊपर मुड़ी हुई
        for (let i = 0; i < 4; i++) {
          addBox(g, 0.03, 0.062, 0.029, 0.038, -0.03, -0.345 + i * 0.032, M.glove, 0, 0, -0.1);
          addBox(g, 0.033, 0.022, 0.029, 0.04, -0.002, -0.345 + i * 0.032, M.glovePad, 0, 0, -0.1);
        }
        addBox(g, 0.075, 0.03, 0.036, -0.026, 0.02, -0.262, M.glove, 0, 0.1, 0.1); // बायाँ अँगूठा
        addLimb(g, [-0.086, -0.075, -0.25], [-0.27, -0.32, 0.2], 0.05, 0.068, M.sleeve, 8);
        addLimb(g, [-0.083, -0.07, -0.245], [-0.118, -0.112, -0.192], 0.053, 0.06, M.cuff, 8);
        addLimb(g, [-0.092, -0.082, -0.258], [-0.112, -0.106, -0.222], 0.058, 0.062, M.strap, 8);

        this.camera.add(g);
        this.groups.push(g);
        this.bases.push({ x: 0.265, y: -0.262, z: -0.43, rx: 0.0, ry: 0.03, rz: 0.0 });
        this.aims.push({ x: 0.0, y: -0.162, z: -0.36, rx: 0.0, ry: 0.0, rz: 0.0 });
        this.muzzles.push(new THREE.Vector3(0, 0.0, -0.75));
        this.parts.push({ bolt: bolt, mag: mag, magBaseY: -0.05, magBaseZ: 0.015, gunMeshes: gunMeshes });
      }
    }

    /* ============================================================
       GLB मॉडल (AK-74 / M1911) लगाना
       ============================================================ */
    onAsset(key, gltf) {
      if (key === 'ak') this._attachGun(2, gltf, {
        len: 1.15, x: 0, y: -0.035, z: -0.15,
        aim: { x: 0.0, y: -0.163, z: -0.37 },
        muzzle: new THREE.Vector3(0, -0.01, -0.74)
      });
      else if (key === 'm1911') this._attachGun(1, gltf, {
        len: 0.42, x: 0, y: -0.02, z: -0.20,
        aim: { x: 0.0, y: -0.085, z: -0.40 },
        muzzle: new THREE.Vector3(0, 0.02, -0.42)
      });
    }

    _attachGun(index, gltf, cfg) {
      const p = this.parts[index], g = this.groups[index];
      if (!p || !g || p.assetApplied || !gltf || !gltf.scene) return;
      p.assetApplied = true;

      // प्रोसीड्यूरल बंदूक छिपाओ, हाथ/बाजू दिखते रहें
      if (p.gunMeshes) for (let i = 0; i < p.gunMeshes.length; i++) p.gunMeshes[i].visible = false;
      if (p.bolt) p.bolt.visible = false;
      if (p.mag) p.mag.visible = false;

      const root = gltf.scene;
      root.updateMatrixWorld(true);
      const box = (ATE.Assets && ATE.Assets.skinnedBox) ? ATE.Assets.skinnedBox(root) : new THREE.Box3().setFromObject(root);
      const size = box.getSize(new THREE.Vector3());
      const c = box.getCenter(new THREE.Vector3());
      const rawLen = Math.max(0.0001, size.x);

      // नॉर्मलाइज़: केंद्र = origin, मुख -Z, ऊपर +Y, लंबाई = cfg.len
      root.position.set(-c.x, -c.y, -c.z);
      const norm = new THREE.Group();
      norm.add(root);
      norm.rotation.y = Math.PI / 2;
      norm.scale.setScalar(cfg.len / rawLen);
      norm.position.set(cfg.x, cfg.y, cfg.z);

      // अँधेरे में भी दिखे — हल्का emissive लिफ़्ट + frustumCulled बंद
      root.traverse(function (o) {
        if (!o.isMesh) return;
        o.frustumCulled = false;
        o.castShadow = false; o.receiveShadow = false;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (let i = 0; i < mats.length; i++) {
          const m = mats[i];
          if (!m) continue;
          if (m.color && m.emissive) {
            m.emissive.copy(m.color).multiplyScalar(0.32);
            m.emissiveIntensity = 1;
          }
          if (m.isMeshStandardMaterial) {
            m.metalness = Math.min(0.35, m.metalness == null ? 0.2 : m.metalness + 0.12);
            m.roughness = 0.62;
          }
          m.needsUpdate = true;
        }
      });

      g.add(norm);
      // ADS में निशाना स्क्रीन के बीच में आए
      if (this.aims[index]) {
        this.aims[index].x = cfg.aim.x;
        this.aims[index].y = cfg.aim.y;
        this.aims[index].z = cfg.aim.z;
        this.aims[index].rx = 0; this.aims[index].ry = 0; this.aims[index].rz = 0;
      }
      if (cfg.muzzle) this.muzzles[index].copy(cfg.muzzle);
    }

    def() { return this.defs[this.active]; }

    /* ---------- हथियार बदलना ---------- */
    switchWeapon(i) {
      if (i < 0 || i >= this.defs.length || i === this.active) return;
      this.active = i;
      this.reloading = false;
      this.reloadTimer = 0;
      this.triggerHeld = false;
      this.raiseAnim = 1;
      this.kick = 0;
      this.swing = 0;
      this.cooldown = 0;
      if (this.game.audio) this.game.audio.uiClick();
    }

    nextWeapon(dir) {
      const n = this.defs.length;
      this.switchWeapon((this.active + dir + n) % n);
    }

    setAiming(on) {
      this.aiming = !!on;
    }

    mouseDown() {
      if (this.game.state !== 'playing') return;
      this.triggerHeld = true;
      const w = this.def();
      if (!w.auto) this.tryFire();
    }

    mouseUp() {
      this.triggerHeld = false;
    }

    reload() {
      const w = this.def();
      if (w.type !== 'gun' || this.reloading) return;
      if (w.mag >= w.magSize || w.reserve <= 0) return;
      this.reloading = true;
      this.reloadTimer = w.reloadTime;
      if (this.game.audio) this.game.audio.reload();
    }

    addAmmo(ammo) {
      let any = false;
      for (let i = 0; i < this.defs.length; i++) {
        const w = this.defs[i];
        if (w.type !== 'gun' || !ammo[w.id]) continue;
        if (w.reserve < w.maxReserve) {
          w.reserve = Math.min(w.maxReserve, w.reserve + ammo[w.id]);
          any = true;
        }
      }
      return any;
    }

    getMuzzleWorld() {
      const g = this.groups[this.active];
      g.updateWorldMatrix(true, false);
      return g.localToWorld(this.muzzles[this.active].clone());
    }

    /* ---------- गोली / वार ---------- */
    tryFire() {
      const game = this.game;
      if (game.state !== 'playing') return;
      const w = this.def();
      if (this.reloading || this.cooldown > 0 || this.raiseAnim > 0.35) return;

      if (w.type === 'melee') {
        this._knifeAttack(w);
        return;
      }

      if (w.mag <= 0) {
        if (w.reserve > 0) {
          this.reload();
        } else {
          game.audio.dryFire();
          this.cooldown = 0.25;
        }
        return;
      }

      w.mag--;
      this.cooldown = w.rate;
      this.kick = 1;

      // रिकॉइल
      const kickMul = this.aiming ? 0.72 : 1;
      game.player.addRecoil(
        w.recoil * kickMul * (0.85 + Math.random() * 0.3),
        (Math.random() - 0.5) * w.recoil * 0.7
      );

      if (w.id === 'rifle') game.audio.gunRifle();
      else game.audio.gunPistol();

      // फैलाव के साथ निशाना
      const spread = this.aiming ? w.aimSpread : w.spread;
      const mag = spread * Math.sqrt(Math.random());
      const ang = Math.random() * Math.PI * 2;
      const ndc = new THREE.Vector2(
        Math.cos(ang) * mag / this.camera.aspect,
        Math.sin(ang) * mag
      );
      this.raycaster.setFromCamera(ndc, this.camera);
      this.raycaster.far = w.range;

      const objs = game.world.solidMeshes.concat(game.enemies.hitMeshes);
      const hits = this.raycaster.intersectObjects(objs, false);

      const camPos = this.camera.position.clone();
      const camDir = new THREE.Vector3();
      this.camera.getWorldDirection(camDir);
      const fallbackEnd = camPos.clone().addScaledVector(camDir, 45);
      let end = fallbackEnd;

      if (hits.length > 0) {
        const h = hits[0];
        end = h.point;
        const enemy = h.object.userData.enemy;
        if (enemy) {
          const part = h.object.userData.part || 'body';
          const mult = part === 'head' ? w.headMult : 1;
          const killed = enemy.takeDamage(w.damage * mult, part, h.point, game);
          game.effects.hitSpark(h.point, killed);
          game.onHit(killed, part === 'head');
        } else {
          game.effects.impact(h.point);
        }
      }

      const muzzle = this.getMuzzleWorld();
      game.effects.tracer(muzzle, end, w.id === 'rifle' ? 0xffe2a0 : 0xfff1c4);
      game.effects.muzzleFlash(muzzle);

      // तेज़ आवाज़ से आसपास के दुश्मन सतर्क होते हैं
      if (w.loud > 0) game.enemies.noise(game.player.pos, w.loud, game);
    }

    _knifeAttack(w) {
      const game = this.game;
      this.cooldown = w.rate;
      this.swing = 1;
      game.audio.knife();

      this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
      this.raycaster.far = w.range;
      const objs = game.world.solidMeshes.concat(game.enemies.hitMeshes);
      const hits = this.raycaster.intersectObjects(objs, false);
      if (hits.length > 0) {
        const h = hits[0];
        const enemy = h.object.userData.enemy;
        if (enemy) {
          const killed = enemy.takeDamage(w.damage, 'body', h.point, game);
          game.effects.hitSpark(h.point, killed);
          game.onHit(killed, false);
        }
      }
    }

    /* ---------- हर फ्रेम ---------- */
    update(dt) {
      const game = this.game;
      const p = game.player;
      this.time += dt;

      if (this.cooldown > 0) this.cooldown -= dt;
      if (this.raiseAnim > 0) this.raiseAnim = Math.max(0, this.raiseAnim - dt / 0.3);
      if (this.kick > 0) this.kick = Math.max(0, this.kick - dt * 9);
      if (this.swing > 0) this.swing = Math.max(0, this.swing - dt * 3.0);

      if (this.reloading) {
        this.reloadTimer -= dt;
        if (this.reloadTimer <= 0) {
          const w = this.def();
          const need = w.magSize - w.mag;
          const take = Math.min(need, w.reserve);
          w.mag += take;
          w.reserve -= take;
          this.reloading = false;
          game.audio.reloadDone();
        }
      }

      const w = this.def();
      if (this.triggerHeld && w.auto && !this.reloading) this.tryFire();

      // निशाना साधने का blend
      const wantAim = (this.aiming && w.type === 'gun' && !this.reloading && game.state === 'playing' && this.raiseAnim < 0.4) ? 1 : 0;
      this.aimBlend += (wantAim - this.aimBlend) * Math.min(1, dt * 12);

      // स्प्रिंट में हथियार नीचे-तिरछा
      const wantSprint = (p.sprinting && p.moving && p.onGround && w.type === 'gun' && this.aimBlend < 0.25 && !this.reloading) ? 1 : 0;
      this.sprintBlend += (wantSprint - this.sprintBlend) * Math.min(1, dt * 8);

      // चलते समय हथियार का हिलना
      const moving = p.moving && p.onGround;
      const targetAmp = moving ? (p.sprinting ? 1.7 : 1) : 0.2;
      this.bobAmp += (targetAmp - this.bobAmp) * Math.min(1, dt * 6);
      this.bobT += dt * (p.sprinting ? 11.5 : 8.5) * (moving ? 1 : 0.25);
      const aimDamp = 1 - this.aimBlend * 0.8;
      const bobX = Math.sin(this.bobT) * 0.011 * this.bobAmp * aimDamp;
      const bobY = Math.abs(Math.cos(this.bobT)) * 0.012 * this.bobAmp * aimDamp;
      // साँस/थकान की हल्की हरकत
      const breatheX = Math.sin(this.time * 1.25) * 0.0022 * aimDamp;
      const breatheY = Math.sin(this.time * 1.7) * 0.0026 * aimDamp;

      // रीलोड प्रगति
      let rp = -1;
      if (this.reloading && w.type === 'gun') {
        rp = 1 - Math.max(0, this.reloadTimer) / w.reloadTime;
      }

      for (let i = 0; i < this.groups.length; i++) {
        const g = this.groups[i];
        g.visible = this.visible && (i === this.active);
        if (i !== this.active) continue;

        const b = this.bases[i];
        const a = this.aims[i];
        const ab = this.aimBlend;
        const sb = this.sprintBlend;

        let px = b.x + (a.x - b.x) * ab + bobX + breatheX;
        let py = b.y + (a.y - b.y) * ab + bobY + breatheY;
        let pz = b.z + (a.z - b.z) * ab;
        let rx = b.rx + (a.rx - b.rx) * ab;
        let ry = b.ry + (a.ry - b.ry) * ab;
        let rz = b.rz + (a.rz - b.rz) * ab;

        // निकालते समय नीचे से ऊपर
        const ra = this.raiseAnim;
        py -= ra * ra * 0.32;
        rx += ra * 0.55;
        rz += ra * 0.3;
        px += ra * 0.04;

        // स्प्रिंट पोज़
        if (sb > 0.001) {
          py -= sb * 0.055;
          px -= sb * 0.025;
          rx += sb * 0.3;
          ry += sb * 0.55;
          rz += sb * 0.18;
        }

        // गोली का किक
        pz += this.kick * 0.055 * (w.type === 'melee' ? 0 : 1);
        rx += this.kick * 0.075;
        py += this.kick * 0.008;

        // चाकू का झटका
        if (w.type === 'melee' && this.swing > 0) {
          const s = 1 - this.swing;
          const k = Math.sin(Math.min(1, s * 1.45) * Math.PI);
          const k2 = Math.sin(Math.min(1, Math.max(0, (s - 0.35) * 2.2)) * Math.PI);
          pz -= k * 0.34;
          py += k * 0.11;
          px -= k * 0.16;
          rz += k * 1.05 + k2 * 0.35;
          ry -= k * 0.75;
          rx -= k * 0.25;
        }

        // रीलोड पोज़ + मैग/बोल्ट/स्लाइड
        const parts = this.parts[i];
        if (rp >= 0) {
          const dp = Math.sin(Math.min(1, rp) * Math.PI);
          const dip = Math.pow(dp, 0.75);
          py -= dip * 0.095;
          px -= dip * 0.03;
          pz += dip * 0.035;
          rx += dip * 0.36;
          ry += dip * 0.2;
          rz += dip * 0.6;

          if (parts.mag) {
            let offY, vis = true, offZ = 0;
            if (rp < 0.1) {
              offY = 0;
            } else if (rp < 0.34) {
              const u = (rp - 0.1) / 0.24;
              offY = -u * u * 0.4; offZ = -u * 0.05;
            } else if (rp < 0.48) {
              offY = -0.4; vis = false; offZ = -0.05;
            } else if (rp < 0.7) {
              const u = (rp - 0.48) / 0.22;
              const e = 1 - Math.pow(1 - u, 2.2);
              offY = -0.4 * (1 - e); offZ = -0.05 * (1 - e);
              vis = u > 0.08;
            } else {
              offY = 0;
            }
            parts.mag.visible = vis;
            parts.mag.position.y = parts.magBaseY + offY;
            parts.mag.position.z = parts.magBaseZ + offZ;
            parts.mag.rotation.x = (rp < 0.48 ? -0.25 * Math.min(1, Math.max(0, (rp - 0.1) / 0.1)) : 0);
          }
          // बोल्ट/स्लाइड रैक (0.72–0.92)
          let rack = 0;
          if (rp > 0.72 && rp < 0.92) rack = Math.sin((rp - 0.72) / 0.2 * Math.PI);
          if (parts.bolt) {
            parts.bolt.position.z = rack * 0.085 + this.kick * 0.045;
            parts.bolt.rotation.x = -0.5 * this.kick - rack * 0.12;
          }
          if (parts.slide) {
            parts.slide.position.z = rack * 0.075 + this.kick * 0.05;
          }
        } else {
          // सामान्य अवस्था
          if (parts.mag) {
            if (!parts.mag.visible) parts.mag.visible = true;
            parts.mag.position.y = parts.magBaseY;
            parts.mag.position.z = parts.magBaseZ;
            parts.mag.rotation.x = 0;
          }
          if (parts.bolt) {
            parts.bolt.position.z = this.kick * 0.05;
            parts.bolt.rotation.x = -0.55 * this.kick;
          }
          if (parts.slide) {
            const locked = (w.mag <= 0) ? 0.05 : 0;
            parts.slide.position.z = this.kick * 0.055 + locked;
          }
        }

        g.position.set(px, py, pz);
        g.rotation.set(rx, ry, rz);
      }
    }

    setVisible(v) {
      this.visible = !!v;
      for (let i = 0; i < this.groups.length; i++) {
        this.groups[i].visible = this.visible && i === this.active;
      }
      this.camLight.intensity = v ? 0.75 : 0;
    }
  }

  ATE.Weapons = Weapons;
})();
