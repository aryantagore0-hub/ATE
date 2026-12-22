/* ============================================================
   ATE — Attack To Enemy  |  world.js (v2)
   घना जंगल + दूर बेस: चेकपॉइंट, आँगन, अभिलेख भवन, मुख्यालय/नियंत्रण कक्ष,
   हेलीपैड और हेलीकॉप्टर — सब यहीं बनता है।
   ============================================================ */
(function () {
  'use strict';
  const ATE = window.ATE;
  const CFG = ATE.CONFIG;

  /* ---------- छोटे हेल्पर ---------- */
  function seededRandom(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function canvasTexture(w, h, draw, repeatX, repeatY) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    draw(g, w, h);
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    if (repeatX) {
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repeatX, repeatY || repeatX);
    }
    return t;
  }

  function labelTexture(text, bg, fg) {
    return canvasTexture(128, 64, function (g, w, h) {
      g.fillStyle = bg; g.fillRect(0, 0, w, h);
      g.strokeStyle = fg; g.lineWidth = 4; g.strokeRect(4, 4, w - 8, h - 8);
      g.fillStyle = fg; g.font = '900 30px Arial, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(text, w / 2, h / 2 + 2);
    });
  }

  function distPointSeg(px, pz, x1, z1, x2, z2) {
    const dx = x2 - x1, dz = z2 - z1;
    const len2 = dx * dx + dz * dz;
    if (len2 < 1e-6) return Math.hypot(px - x1, pz - z1);
    let t = ((px - x1) * dx + (pz - z1) * dz) / len2;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (x1 + dx * t), pz - (z1 + dz * t));
  }

  function lerp(a, b, t) { return a + (b - a) * t; }
  function easeInOut(k) {
    k = Math.max(0, Math.min(1, k));
    return k * k * (3 - 2 * k);
  }
  function easeOutCubic(k) {
    k = Math.max(0, Math.min(1, k));
    const u = 1 - k;
    return 1 - u * u * u;
  }
  function lerpAngle(a, b, t) {
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return a + d * Math.max(0, Math.min(1, t));
  }

  class World {
    constructor(scene) {
      this.scene = scene;
      this.colliders = [];
      this.solidMeshes = [];
      this.targets = [];
      this.documents = [];
      this.pickups = [];
      this.time = 0;
      this.raycaster = new THREE.Raycaster();

      // जंगल की पगडंडियाँ (मुख्य + पश्चिमी दीवार वाला रास्ता)
      this.trailMain = [
        [-96, 148], [-82, 132], [-88, 112], [-70, 96], [-72, 76],
        [-56, 64], [-62, 46], [-44, 34], [-36, 20], [-22, 14], [-4, 20], [0, 12]
      ];
      this.trailBranch = [
        [-44, 34], [-64, 26], [-84, 22], [-90, 8], [-82, -2], [-74, -3]
      ];
      this.trails = [this.trailMain, this.trailBranch];
      // रेडियो संकेतों की जगहें (कैंप और पगडंडी का काँटा)
      this.camp = { x: -52, z: 64 };
      this.fork = { x: -46, z: 34 };

      this._initMaterials();
      this._buildEnvironment();
      this._buildPath();
      this._buildJungle();
      this._buildPerimeter();
      this._buildGate();
      this._buildTowers();
      this._buildJungleCamp();
      this._buildRecords();
      this._buildHQ();
      this._buildCourtyard();
      this._buildInnerProps();
      this._buildHelipad();
      this._buildHelicopter();
      this._buildPickups();
      this._buildEnemySpawns();

      // अदृश्य सीमा-दीवारें (खिलाड़ी इस दायरे से बाहर न जाए)
      this.addCollider(-136, 20, 2, 320, 0, 12);
      this.addCollider(136, 20, 2, 320, 0, 12);
      this.addCollider(0, 172, 276, 2, 0, 12);
      this.addCollider(0, -132, 276, 2, 0, 12);
    }

    /* ============================================================
       मटीरियल
       ============================================================ */
    _initMaterials() {
      const L = function (color, extra) {
        return new THREE.MeshLambertMaterial(Object.assign({ color: color }, extra || {}));
      };
      const B = function (color, extra) {
        return new THREE.MeshBasicMaterial(Object.assign({ color: color }, extra || {}));
      };
      this.mat = {
        concrete: L(0x70736a),
        concreteDark: L(0x54574f),
        courtyard: L(0x34362f),
        floor: L(0x4c4e45),
        roof: L(0x3a3d37),
        wood: L(0x6e5230),
        woodDark: L(0x4a371f),
        crateWood: L(0x7a5c36),
        crateMetal: L(0x4f5a54),
        metal: L(0x59626b),
        metalDark: L(0x343b42),
        door: L(0x3d4b55),
        doorRib: L(0x27323a),
        tent: L(0x4d5a32),
        tentDark: L(0x28301d),
        sandbag: L(0x8a7a56),
        barrelRed: L(0x8f3a2c),
        barrelRust: L(0x6f4b2a),
        truck: L(0x3d4a2e),
        truckDark: L(0x252d1c),
        tire: L(0x16181a),
        glass: L(0x0e151c),
        rock: L(0x4c5057),
        trunk: L(0x2c2016),
        leaves: L(0x1c3524),
        leaves2: L(0x23402b),
        bush: L(0x1f3826),
        dirt: L(0x373126),
        pad: L(0x5b5f5b),
        pole: L(0x3b4044),
        ctrOlive: L(0x44543c),
        ctrRust: L(0x7a3d2c),
        ctrBlue: L(0x33475a),
        ctrGrey: L(0x4b4f52),
        white: L(0xd8d4c6),
        paper: L(0xe6e0cc),
        folder: L(0xd6a84a, { emissive: 0x4a3410 }),
        sealRed: L(0xa32a1c, { emissive: 0x2a0805 }),
        screen: B(0x2e6f7c),
        screenAmber: B(0xd9a441),
        screenDark: L(0x122028, { emissive: 0x0a1a22 }),
        flag: new THREE.MeshLambertMaterial({ color: 0xc8451f, side: THREE.DoubleSide }),
        lamp: B(0xffe2a8),
        lampGreen: B(0x59ff7a),
        lampRed: B(0xff3a2a),
        ammoBody: L(0x365c33, { emissive: 0x10240f }),
        medBody: L(0xd6d2c4, { emissive: 0x1a1a18 }),
        // हेलीकॉप्टर
        heliBody: L(0x3c4530),
        heliDark: L(0x22271d),
        heliMetal: L(0x2b3034),
        heliGlass: B(0x16303c),
        heliBlade: L(0x1a1c1e),
        heliAccent: L(0x9a8a3a)
      };
      this.edgeMat = new THREE.LineBasicMaterial({ color: 0x0b0d0a, transparent: true, opacity: 0.45 });
    }

    /* ============================================================
       बुनियादी हेल्पर
       ============================================================ */
    addCollider(cx, cz, w, d, minY, maxY) {
      const c = {
        minX: cx - w / 2, maxX: cx + w / 2,
        minZ: cz - d / 2, maxZ: cz + d / 2,
        minY: minY == null ? 0 : minY,
        maxY: maxY == null ? 4 : maxY,
        active: true
      };
      this.colliders.push(c);
      return c;
    }

    box(w, h, d, x, y, z, mat, o) {
      o = o || {};
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      mesh.position.set(x, y, z);
      if (o.rx) mesh.rotation.x = o.rx;
      if (o.ry) mesh.rotation.y = o.ry;
      if (o.rz) mesh.rotation.z = o.rz;
      const cast = o.cast !== undefined ? o.cast : true;
      mesh.castShadow = cast;
      mesh.receiveShadow = cast;
      if (o.solid !== false) this.solidMeshes.push(mesh);
      if (o.edges) {
        const e = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry), this.edgeMat);
        mesh.add(e);
      }
      this.scene.add(mesh);
      if (o.collide) {
        const co = o.collide === true ? {} : o.collide;
        const cw = co.w != null ? co.w : w;
        const cd = co.d != null ? co.d : d;
        const ccx = co.x != null ? co.x : x;
        const ccz = co.z != null ? co.z : z;
        const cminY = co.minY != null ? co.minY : (y - h / 2);
        const cmaxY = co.maxY != null ? co.maxY : (y + h / 2);
        mesh.userData.collider = this.addCollider(ccx, ccz, cw, cd, cminY, cmaxY);
      }
      return mesh;
    }

    rawMesh(geom, mat, x, y, z, o) {
      o = o || {};
      const mesh = new THREE.Mesh(geom, mat);
      mesh.position.set(x, y, z);
      if (o.rx) mesh.rotation.x = o.rx;
      if (o.ry) mesh.rotation.y = o.ry;
      if (o.rz) mesh.rotation.z = o.rz;
      const cast = o.cast !== undefined ? o.cast : true;
      mesh.castShadow = cast;
      mesh.receiveShadow = cast;
      if (o.solid) this.solidMeshes.push(mesh);
      this.scene.add(mesh);
      return mesh;
    }


    /* ============================================================
       आसमान, ज़मीन, पहाड़
       ============================================================ */
    _buildEnvironment() {
      const scene = this.scene;
      scene.background = new THREE.Color(0x050912);
      scene.fog = new THREE.Fog(0x050912, 55, 240);

      const hemi = new THREE.HemisphereLight(0x5c72b0, 0x10160f, 0.74);
      scene.add(hemi);

      const moonLight = new THREE.DirectionalLight(0xa9bcff, 0.92);
      moonLight.position.set(64, 96, 58);
      moonLight.castShadow = true;
      moonLight.shadow.mapSize.set(2048, 2048);
      const sc = moonLight.shadow.camera;
      sc.left = -105; sc.right = 105; sc.top = 105; sc.bottom = -105;
      sc.near = 10; sc.far = 260;
      moonLight.shadow.bias = -0.0008;
      moonLight.target.position.set(0, 0, 2);
      scene.add(moonLight);
      scene.add(moonLight.target);
      this.moonLight = moonLight;

      // तारे
      const starCount = 950;
      const starPos = new Float32Array(starCount * 3);
      const r = seededRandom(1337);
      for (let i = 0; i < starCount; i++) {
        const th = r() * Math.PI * 2;
        const ph = r() * Math.PI * 0.48 + 0.02;
        const rad = 330;
        starPos[i * 3] = Math.cos(th) * Math.cos(ph) * rad;
        starPos[i * 3 + 1] = Math.sin(ph) * rad + 5;
        starPos[i * 3 + 2] = Math.sin(th) * Math.cos(ph) * rad;
      }
      const starGeom = new THREE.BufferGeometry();
      starGeom.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
      const stars = new THREE.Points(starGeom, new THREE.PointsMaterial({
        color: 0xcfd9ff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.85, fog: false
      }));
      stars.frustumCulled = false;
      scene.add(stars);

      // चाँद
      const moon = new THREE.Mesh(
        new THREE.CircleGeometry(12, 28),
        new THREE.MeshBasicMaterial({ color: 0xe4ebff, fog: false })
      );
      moon.position.set(-110, 130, -275);
      scene.add(moon);

      // ज़मीन
      const groundTex = canvasTexture(128, 128, function (g, w, h) {
        g.fillStyle = '#233020'; g.fillRect(0, 0, w, h);
        const cols = ['#1c281b', '#293723', '#192318', '#2c3a26', '#22301f'];
        for (let i = 0; i < 800; i++) {
          g.fillStyle = cols[i % cols.length];
          const s = 1 + Math.random() * 3;
          g.fillRect(Math.random() * w, Math.random() * h, s, s);
        }
      }, 64, 64);
      const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(620, 620),
        new THREE.MeshLambertMaterial({ map: groundTex })
      );
      ground.rotation.x = -Math.PI / 2;
      ground.receiveShadow = true;
      scene.add(ground);
      this.solidMeshes.push(ground);
      this.ground = ground;

      // बेस का आँगन (फर्श) — 150 x 120
      const yardTex = canvasTexture(128, 128, function (g, w, h) {
        g.fillStyle = '#393b34'; g.fillRect(0, 0, w, h);
        const cols = ['#34362f', '#3e4038', '#30322c', '#41433a'];
        for (let i = 0; i < 500; i++) {
          g.fillStyle = cols[i % cols.length];
          const s = 1 + Math.random() * 4;
          g.fillRect(Math.random() * w, Math.random() * h, s, s);
        }
        g.strokeStyle = 'rgba(15,16,13,.35)'; g.lineWidth = 1;
        for (let k = 0; k < 5; k++) {
          g.beginPath();
          g.moveTo(Math.random() * w, 0);
          g.lineTo(Math.random() * w, h);
          g.stroke();
        }
      }, 22, 18);
      this.box(150, 0.08, 120, 0, 0.04, -52, new THREE.MeshLambertMaterial({ map: yardTex }), { solid: false, cast: false });

      // पहाड़ियाँ (किनारों पर)
      const hr = seededRandom(99);
      for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * Math.PI * 2 + 0.2;
        const rad = 215 + hr() * 55;
        const radTop = 36 + hr() * 30;
        const hgt = 32 + hr() * 30;
        const hill = new THREE.Mesh(
          new THREE.ConeGeometry(radTop, hgt, 5 + (i % 3)),
          new THREE.MeshLambertMaterial({ color: 0x0c1412, flatShading: true })
        );
        hill.position.set(Math.cos(ang) * rad + 2, hgt / 2 - 2, Math.sin(ang) * rad + 12);
        hill.rotation.y = hr() * 3;
        scene.add(hill);
      }
    }

    /* ============================================================
       जंगल की पगडंडी (मिट्टी की पट्टियाँ)
       ============================================================ */
    _buildPath() {
      const self = this;
      const strip = function (x1, z1, x2, z2, width) {
        const dx = x2 - x1, dz = z2 - z1;
        const len = Math.hypot(dx, dz);
        if (len < 0.5) return;
        self.box(len + 1.4, 0.05, width, (x1 + x2) / 2, 0.03, (z1 + z2) / 2, self.mat.dirt, {
          solid: false, cast: false, ry: Math.atan2(-dz, dx)
        });
      };
      const main = this.trailMain, branch = this.trailBranch;
      for (let i = 0; i < main.length - 1; i++) strip(main[i][0], main[i][1], main[i + 1][0], main[i + 1][1], 4.6);
      for (let i = 0; i < branch.length - 1; i++) strip(branch[i][0], branch[i][1], branch[i + 1][0], branch[i + 1][1], 3.6);
      // चेकपॉइंट कैंप का खुला मैदान
      this.box(24, 0.045, 22, -52, 0.028, 64, this.mat.dirt, { solid: false, cast: false });
    }

    /* ============================================================
       जंगल: पेड़, झाड़ियाँ, पत्थर
       ============================================================ */
    _nearTrail(x, z, margin) {
      for (let t = 0; t < this.trails.length; t++) {
        const tr = this.trails[t];
        for (let i = 0; i < tr.length - 1; i++) {
          if (distPointSeg(x, z, tr[i][0], tr[i][1], tr[i + 1][0], tr[i + 1][1]) < margin) return true;
        }
      }
      return false;
    }

    _treeBlocked(x, z) {
      if (x < -131 || x > 131 || z < -123 || z > 165) return true;
      if (x > -82 && x < 82 && z > -119 && z < 15) return true;      // बेस + मार्जिन
      if (Math.hypot(x - 38, z - 36) < 15.5) return true;            // हेलीपैड क्लियरिंग
      if (x > -17 && x < 25 && z > 9 && z < 28) return true;         // गेट के बाहर गश्त का दायरा
      if (Math.hypot(x + 96, z - 148) < 8) return true;              // उतरने की जगह
      if (Math.hypot(x + 52, z - 64) < 12.5) return true;            // कैंप क्लियरिंग
      if (x > -100 && x < -70 && z > -8 && z < 12) return true;      // टूटी दीवार के पास खुला रास्ता
      // इंट्रो: उतरने की जगह से जीप के जाने का रास्ता (उत्तर-पश्चिम)
      const jp = [[-96, 148], [-98.3, 147.3], [-102.5, 148.7], [-110, 153.5], [-122, 161]];
      for (let j = 0; j < jp.length - 1; j++) {
        if (distPointSeg(x, z, jp[j][0], jp[j][1], jp[j + 1][0], jp[j + 1][1]) < 5.8) return true;
      }
      if (this._nearTrail(x, z, 5.2)) return true;
      return false;
    }

    _buildJungle() {
      const self = this;
      const tr = seededRandom(2024);
      const spots = [];
      const canPlace = function (x, z, gap) {
        for (let i = 0; i < spots.length; i++) {
          if (Math.hypot(spots[i][0] - x, spots[i][1] - z) < gap) return false;
        }
        return true;
      };
      const plant = function (x, z, s) {
        spots.push([x, z]);
        self._addTree(x, z, s, tr);
      };

      // 1) पगडंडी के किनारे घने पेड़ (रास्ते से 6–11 मीटर दूर)
      for (let t = 0; t < this.trails.length; t++) {
        const trail = this.trails[t];
        for (let i = 0; i < trail.length - 1; i++) {
          const x1 = trail[i][0], z1 = trail[i][1], x2 = trail[i + 1][0], z2 = trail[i + 1][1];
          const dx = x2 - x1, dz = z2 - z1, len = Math.hypot(dx, dz);
          if (len < 1) continue;
          const nx = -dz / len, nz = dx / len;
          const n = Math.max(1, Math.floor(len / 10));
          for (let k = 0; k < n; k++) {
            const f = (k + 0.5) / n;
            for (let side = -1; side <= 1; side += 2) {
              if (tr() < 0.18) continue;
              const off = 6.2 + tr() * 5.2;
              const x = x1 + dx * f + nx * side * off + (tr() - 0.5) * 2.4;
              const z = z1 + dz * f + nz * side * off + (tr() - 0.5) * 2.4;
              if (self._treeBlocked(x, z) || !canPlace(x, z, 4.4)) continue;
              plant(x, z, 0.85 + tr() * 0.6);
            }
          }
        }
      }

      // 2) बाकी जंगल में बिखरे पेड़
      for (let tries = 0; tries < 2600 && spots.length < 190; tries++) {
        const x = (tr() * 2 - 1) * 130;
        const z = -122 + tr() * 286;
        if (this._treeBlocked(x, z) || !canPlace(x, z, 4.6)) continue;
        plant(x, z, 0.8 + tr() * 0.7);
      }
      // 2b) v3: इंट्रो में जीप के आने-जाने वाले रास्ते के दोनों किनारों पर घने पेड़
      //     (ड्राइव शॉट्स में खाली मैदान न दिखे — जंगल सघन लगे)
      const driveRoute = [
        [-82, 132], [-85.03, 135.46], [-93.9, 145.6], [-98.3, 147.3],
        [-102.5, 148.7], [-110, 153.5], [-122, 161], [-129, 167]
      ];
      for (let i = 0; i < driveRoute.length - 1; i++) {
        const x1 = driveRoute[i][0], z1 = driveRoute[i][1], x2 = driveRoute[i + 1][0], z2 = driveRoute[i + 1][1];
        const dx = x2 - x1, dz = z2 - z1, len = Math.hypot(dx, dz);
        if (len < 1) continue;
        const nx = -dz / len, nz = dx / len;
        const n = Math.max(1, Math.round(len / 4.2));
        for (let k = 0; k < n; k++) {
          const f = (k + 0.5) / n;
          for (let side = -1; side <= 1; side += 2) {
            if (tr() < 0.12) continue;
            const off = 6.7 + tr() * 2.1;
            const x = x1 + dx * f + nx * side * off + (tr() - 0.5) * 1.2;
            const z = z1 + dz * f + nz * side * off + (tr() - 0.5) * 1.2;
            if (self._treeBlocked(x, z) || !canPlace(x, z, 3.4)) continue;
            plant(x, z, 0.88 + tr() * 0.55);
          }
        }
      }
      this._treeCount = spots.length;

      // 3) रास्ते के किनारे कवर वाले बड़े पत्थर
      const rr = seededRandom(777);
      this._rockSpots = [];
      const addCoverRock = function (x, z, s) {
        for (let i = 0; i < self._rockSpots.length; i++) {
          if (Math.hypot(self._rockSpots[i][0] - x, self._rockSpots[i][1] - z) < 6) return;
        }
        if (self._nearTrail(x, z, 3.8)) return;
        if (Math.hypot(x + 52, z - 64) < 8 || Math.hypot(x + 96, z - 148) < 6) return;
        if (y_inBase(x, z)) return;
        self._rockSpots.push([x, z]);
        self._addRock(x, z, s, true, rr);
      };
      function y_inBase(x, z) { return x > -80 && x < 80 && z > -116 && z < 14; }
      for (let t = 0; t < this.trails.length; t++) {
        const trail = this.trails[t];
        for (let i = 0; i < trail.length - 1; i++) {
          const x1 = trail[i][0], z1 = trail[i][1], x2 = trail[i + 1][0], z2 = trail[i + 1][1];
          const dx = x2 - x1, dz = z2 - z1, len = Math.hypot(dx, dz);
          if (len < 12) continue;
          const nx = -dz / len, nz = dx / len;
          const n = Math.max(1, Math.floor(len / 22));
          for (let k = 0; k < n; k++) {
            const f = (k + 0.45) / n;
            const side = ((k + i) % 2 === 0) ? 1 : -1;
            const off = 4.9 + rr() * 1.6;
            addCoverRock(
              x1 + dx * f + nx * side * off,
              z1 + dz * f + nz * side * off,
              1.05 + rr() * 0.55
            );
          }
        }
      }

      // 4) दूर-दूर बिखरे सजावटी पत्थर
      for (let i = 0; i < 46; i++) {
        const ang = rr() * Math.PI * 2;
        const rad = 68 + rr() * 62;
        const x = Math.cos(ang) * rad;
        const z = 15 + Math.sin(ang) * rad * 1.08;
        if (x < -128 || x > 128 || z < -120 || z > 162) continue;
        if (y_inBase(x, z) || this._nearTrail(x, z, 4.6)) continue;
        if (Math.hypot(x - 38, z - 36) < 13 || Math.hypot(x + 52, z - 64) < 12 || Math.hypot(x + 96, z - 148) < 8) continue;
        const s = 0.5 + rr() * 1.1;
        this._addRock(x, z, s, s > 1.05, rr);
      }

      // 5) झाड़ियाँ (सजावट, कोई टकराव नहीं)
      const br = seededRandom(4242);
      let bushes = 0;
      for (let tries = 0; tries < 900 && bushes < 80; tries++) {
        const x = (br() * 2 - 1) * 130;
        const z = -122 + br() * 286;
        if (x > -80 && x < 80 && z > -117 && z < 14) continue;
        if (Math.hypot(x - 38, z - 36) < 13 || Math.hypot(x + 52, z - 64) < 11 || Math.hypot(x + 96, z - 148) < 6) continue;
        if (this._nearTrail(x, z, 3.3)) continue;
        const s = 0.55 + br() * 0.85;
        const bush = new THREE.Mesh(new THREE.ConeGeometry(1.15 * s, 1.0 * s, 5), this.mat.bush);
        bush.position.set(x, 0.45 * s, z);
        bush.rotation.y = br() * 3;
        bush.castShadow = false; bush.receiveShadow = true;
        this.scene.add(bush);
        bushes++;
      }
    }

    _addTree(x, z, s, rnd) {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.26 * s, 0.42 * s, 2.9 * s, 6), this.mat.trunk);
      trunk.position.set(x, 1.45 * s, z);
      trunk.castShadow = true; trunk.receiveShadow = true;
      this.scene.add(trunk);

      const c1 = new THREE.Mesh(new THREE.ConeGeometry(2.0 * s, 3.8 * s, 7), this.mat.leaves);
      c1.position.set(x, 4.6 * s, z);
      c1.rotation.y = rnd() * 3;
      c1.castShadow = true; c1.receiveShadow = true;
      this.scene.add(c1);

      const c2 = new THREE.Mesh(new THREE.ConeGeometry(1.42 * s, 3.2 * s, 7), this.mat.leaves2);
      c2.position.set(x, 6.55 * s, z);
      c2.rotation.y = rnd() * 3;
      c2.castShadow = true; c2.receiveShadow = true;
      this.scene.add(c2);

      const col = Math.max(0.8, 0.95 * s);
      this.addCollider(x, z, col, col, 0, 2.6);
    }

    _addRock(x, z, s, collide, rnd) {
      const rock = new THREE.Mesh(
        new THREE.DodecahedronGeometry(s, 0),
        new THREE.MeshLambertMaterial({ color: collide ? 0x545a62 : 0x454a51, flatShading: true })
      );
      rock.position.set(x, s * 0.55, z);
      rock.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
      rock.scale.set(1, 0.82, 0.95);
      rock.castShadow = true; rock.receiveShadow = true;
      this.scene.add(rock);
      if (collide) this.addCollider(x, z, s * 1.65, s * 1.65, 0, s * 1.35);
    }


    /* ============================================================
       बेस की चारदीवारी (x -75..75, z -112..8) + टूटी दीवार
       ============================================================ */
    _buildPerimeter() {
      const m = this.mat;
      const H = 5.0, T = 1.2, Y = 2.5;
      // आगे की दीवार z = 8 (गेट के दोनों तरफ)
      this.box(68.9, H, T, -41.15, Y, 8, m.concrete, { collide: true });
      this.box(68.9, H, T, 41.15, Y, 8, m.concrete, { collide: true });
      // पीछे की दीवार z = -112
      this.box(151.2, H, T, 0, Y, -112, m.concrete, { collide: true });
      // बाईं दीवार x = -75 — z -8..2 में टूटा हिस्सा (10 मीटर खुला)
      this.box(T, H, 6.6, -75, Y, 5.3, m.concrete, { collide: true });
      this.box(T, H, 104.6, -75, Y, -60.3, m.concrete, { collide: true });
      // दाईं दीवार x = 75
      this.box(T, H, 121.2, 75, Y, -52, m.concrete, { collide: true });

      // ऊपर की पट्टी (सजावट)
      this.box(69.2, 0.24, 1.45, -41.15, H + 0.12, 8, m.concreteDark, { solid: false });
      this.box(69.2, 0.24, 1.45, 41.15, H + 0.12, 8, m.concreteDark, { solid: false });
      this.box(151.5, 0.24, 1.45, 0, H + 0.12, -112, m.concreteDark, { solid: false });
      this.box(1.45, 0.24, 6.9, -75, H + 0.12, 5.3, m.concreteDark, { solid: false });
      this.box(1.45, 0.24, 104.9, -75, H + 0.12, -60.3, m.concreteDark, { solid: false });
      this.box(1.45, 0.24, 121.5, 75, H + 0.12, -52, m.concreteDark, { solid: false });

      // खंभे
      for (let z = -104; z <= 0; z += 13) {
        this.box(1.55, H + 0.3, 0.55, -75, Y + 0.12, z, m.concreteDark, { solid: false });
        this.box(1.55, H + 0.3, 0.55, 75, Y + 0.12, z, m.concreteDark, { solid: false });
      }
      for (let x = -66; x <= 66; x += 15) {
        if (Math.abs(x) < 10) continue;
        this.box(0.55, H + 0.3, 1.55, x, Y + 0.12, 8, m.concreteDark, { solid: false });
        this.box(0.55, H + 0.3, 1.55, x, Y + 0.12, -112, m.concreteDark, { solid: false });
      }

      // टूटी दीवार का मलबा (रास्ता बीच से खुला है)
      this.box(3.4, 0.5, 2.2, -73.6, 0.45, -7.3, m.concreteDark, { rx: 0.3, ry: 0.3, rz: 0.45, solid: false, edges: true });
      this.box(3.0, 0.45, 2.0, -73.3, 0.36, 1.6, m.concrete, { rx: -0.25, ry: -0.4, rz: -0.35, solid: false, edges: true });
      this.box(1.0, 0.7, 1.0, -74.2, 0.3, -8.7, m.concreteDark, { ry: 0.5, solid: false });
      this.box(0.9, 0.6, 1.1, -74.4, 0.28, 2.8, m.concreteDark, { ry: -0.3, solid: false });
      this.box(1.4, 0.35, 1.0, -72.4, 0.17, -6.3, m.concrete, { ry: 0.8, solid: false });
      this.box(1.2, 0.3, 0.9, -72.1, 0.15, 0.8, m.concreteDark, { ry: -0.5, solid: false });
      // टूटी दीवार पर लगे बिजली के खंभे/तार जैसी सजावट
      this.box(0.28, 4.6, 0.28, -74.2, 2.3, -8.2, m.pole, { solid: false });
      this.box(0.28, 4.4, 0.28, -74.2, 2.2, 2.2, m.pole, { solid: false });
    }

    /* ============================================================
       मुख्य गेट (z ≈ 9)
       ============================================================ */
    _buildGate() {
      const m = this.mat;
      const GZ = 8.95;
      this.GATE_Z = 9.2;

      // खंभे
      this.box(1.3, 6.6, 1.6, -6.1, 3.3, 8.0, m.concreteDark, { collide: true });
      this.box(1.3, 6.6, 1.6, 6.1, 3.3, 8.0, m.concreteDark, { collide: true });
      this.box(13.9, 0.6, 1.8, 0, 6.95, 8.0, m.concrete, { solid: false });
      this.box(1.5, 0.5, 2.0, -6.1, 6.95, 8.0, m.concreteDark, { solid: false });
      this.box(1.5, 0.5, 2.0, 6.1, 6.95, 8.0, m.concreteDark, { solid: false });
      // लालटेन
      this.box(0.55, 0.32, 0.55, -6.1, 6.25, 8.95, m.lamp, { solid: false, cast: false });
      this.box(0.55, 0.32, 0.55, 6.1, 6.25, 8.95, m.lamp, { solid: false, cast: false });
      const gateLight = new THREE.PointLight(0xffc98a, 1.0, 36, 2);
      gateLight.position.set(0, 6.5, 10.8);
      this.scene.add(gateLight);

      // फाटक (दो पल्ले)
      this.gate = { open: false, progress: 0, doors: [], colliders: [], meshes: [], GZ: GZ };
      for (let s = -1; s <= 1; s += 2) {
        const g = new THREE.Group();
        g.position.set(s * 2.75, 2.0, GZ);
        const panel = new THREE.Mesh(new THREE.BoxGeometry(5.5, 4.0, 0.2), m.door);
        panel.castShadow = true; panel.receiveShadow = true;
        g.add(panel);
        this.solidMeshes.push(panel);
        this.gate.meshes.push(panel);
        this.gate.doors.push(g);

        for (let k = -2; k <= 2; k++) {
          if (k === 0) continue;
          const rib = new THREE.Mesh(new THREE.BoxGeometry(0.13, 4.0, 0.28), m.doorRib);
          rib.position.x = k * 0.95;
          g.add(rib);
        }
        const cross = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.15, 0.28), m.doorRib);
        cross.position.y = 0.75;
        g.add(cross);
        const cross2 = cross.clone();
        cross2.position.y = -0.75;
        g.add(cross2);

        this.scene.add(g);
        const c = this.addCollider(s * 2.78, 8.9, 5.5, 0.8, 0, 4.1);
        this.gate.colliders.push(c);
      }
    }

    openGate() {
      const gate = this.gate;
      if (gate.open) return false;
      gate.open = true;
      gate.colliders.forEach(function (c) { c.active = false; });
      gate.colliders.length = 0;
      for (let i = 0; i < gate.meshes.length; i++) {
        const idx = this.solidMeshes.indexOf(gate.meshes[i]);
        if (idx >= 0) this.solidMeshes.splice(idx, 1);
      }
      return true;
    }

    /* ============================================================
       वॉचटावर (4) — निशानेबाज़ दाईं-सामने वाले टावर पर
       ============================================================ */
    _buildTowers() {
      const m = this.mat;
      this.towers = [];
      this.sniperY = 5.54;
      const spots = [[-62, -2], [58, -8], [58, -102], [-62, -102]];
      for (let i = 0; i < spots.length; i++) {
        const x = spots[i][0], z = spots[i][1];
        const baseY = 5.4;
        for (let sx = -1; sx <= 1; sx += 2) {
          for (let sz = -1; sz <= 1; sz += 2) {
            this.box(0.32, baseY, 0.32, x + sx * 1.3, baseY / 2, z + sz * 1.3, m.woodDark, { solid: false });
          }
        }
        this.box(3.1, 0.16, 0.16, x, 2.0, z + 1.3, m.woodDark, { rz: 0.55, solid: false });
        this.box(3.1, 0.16, 0.16, x, 2.0, z - 1.3, m.woodDark, { rz: -0.55, solid: false });
        this.box(0.16, 0.16, 3.1, x + 1.3, 2.0, z, m.woodDark, { rx: 0.55, solid: false });
        this.box(0.16, 0.16, 3.1, x - 1.3, 2.0, z, m.woodDark, { rx: -0.55, solid: false });

        this.box(3.6, 0.28, 3.6, x, baseY, z, m.wood, { solid: true });
        this.box(3.7, 0.75, 0.1, x, baseY + 0.5, z + 1.75, m.woodDark, { solid: false });
        this.box(3.7, 0.75, 0.1, x, baseY + 0.5, z - 1.75, m.woodDark, { solid: false });
        this.box(0.1, 0.75, 3.6, x + 1.75, baseY + 0.5, z, m.woodDark, { solid: false });
        this.box(0.1, 0.75, 3.6, x - 1.75, baseY + 0.5, z, m.woodDark, { solid: false });
        for (let sx = -1; sx <= 1; sx += 2) {
          for (let sz = -1; sz <= 1; sz += 2) {
            this.box(0.16, 2.6, 0.16, x + sx * 1.62, baseY + 1.6, z + sz * 1.62, m.woodDark, { solid: false });
          }
        }
        this.box(4.2, 0.2, 4.2, x, baseY + 3.0, z, m.roof, { solid: false });
        this.box(0.1, 5.2, 0.1, x - 1.95, 2.6, z, m.woodDark, { rz: 0.28, solid: false });
        this.box(0.1, 5.2, 0.1, x - 2.45, 2.6, z, m.woodDark, { rz: 0.28, solid: false });
        // टावर की रोशनी
        this.box(0.35, 0.24, 0.35, x, baseY + 2.5, z + 1.6, m.lamp, { solid: false, cast: false });

        this.addCollider(x, z, 3.4, 3.4, 0, 8.4);
        this.towers.push({ x: x, z: z });
      }
    }

    /* ============================================================
       जंगल का चेकपॉइंट कैंप
       ============================================================ */
    _buildJungleCamp() {
      const m = this.mat;
      this._addTent(-45, 68, 6, 6);
      this._addSandbags(-50, 57.4, 3);
      this._addCrate(-58, 57.6, 1.6, 0, 'crateWood', true);
      this._addCrate(-59.9, 57.9, 1.4, 0, 'crateWood', true);
      this._addCrate(-58.2, 57.7, 1.2, 1.6, 'crateMetal', false);
      this._addBarrel(-47.2, 60.2, 'barrelRed');
      this._addBarrel(-48.1, 61.0, 'barrelRust');
      this._addBarrel(-60.8, 61.6, 'barrelRust');

      // अलाव
      const fx = -55.5, fz = 67.0;
      this.box(0.16, 0.14, 0.95, fx, 0.14, fz, m.woodDark, { ry: 0.4, solid: false });
      this.box(0.16, 0.14, 0.95, fx, 0.2, fz, m.wood, { ry: -0.8, solid: false });
      this.box(0.16, 0.14, 0.9, fx, 0.26, fz, m.woodDark, { ry: 1.7, solid: false });
      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.26, 0.65, 6),
        new THREE.MeshBasicMaterial({ color: 0xff9a2e })
      );
      flame.position.set(fx, 0.58, fz);
      this.scene.add(flame);
      this.campFlame = flame;
      const cl = new THREE.PointLight(0xff8a3a, 1.15, 15, 2);
      cl.position.set(fx, 1.0, fz);
      this.scene.add(cl);
      this.campLight = cl;
      this.addCollider(fx, fz, 1.1, 1.1, 0, 0.8);

      // कैंप की झंडी/लालटेन
      this.box(0.14, 3.0, 0.14, -42.6, 1.5, 63.8, m.pole, { solid: false });
      this.box(0.34, 0.28, 0.34, -42.6, 3.05, 63.8, m.lamp, { solid: false, cast: false });
    }


    /* ============================================================
       अभिलेख भवन (पूर्वी इमारत) — तीनों गोपनीय दस्तावेज़ यहीं हैं
       x 23..53, z -78..-58
       ============================================================ */
    _buildRecords() {
      const m = this.mat;
      const CX = 38, CZ = -68, W = 30, D = 20, H = 5.2, T = 0.5;
      // फर्श और छत
      this.box(W, 0.06, D, CX, 0.03, CZ, m.floor, { solid: false, cast: false });
      this.box(W + 1.6, 0.4, D + 1.6, CX, H + 0.2, CZ, m.roof, { solid: true });
      this.box(W + 1.7, 0.25, 0.35, CX, H + 0.12, CZ - D / 2 - 0.72, m.concreteDark, { solid: false });
      this.box(W + 1.7, 0.25, 0.35, CX, H + 0.12, CZ + D / 2 + 0.72, m.concreteDark, { solid: false });
      this.box(0.35, 0.25, D + 1.6, 23 - 0.72, H + 0.12, CZ, m.concreteDark, { solid: false });
      this.box(0.35, 0.25, D + 1.6, 53 + 0.72, H + 0.12, CZ, m.concreteDark, { solid: false });

      // सामने की दीवार z = -58 — दरवाज़ा x 36.2..39.8
      const fz = -58;
      this.box(13.2, H, T, 29.6, H / 2, fz, m.concrete, { collide: true });
      this.box(13.2, H, T, 46.4, H / 2, fz, m.concrete, { collide: true });
      this.box(3.6, 2.0, T, 38, 4.2, fz, m.concrete, { collide: true });
      // चौखट
      this.box(0.3, 3.4, 0.8, 35.9, 1.7, fz + 0.1, m.concreteDark, { solid: false });
      this.box(0.3, 3.4, 0.8, 40.1, 1.7, fz + 0.1, m.concreteDark, { solid: false });
      this.box(4.5, 0.3, 0.8, 38, 3.36, fz + 0.1, m.concreteDark, { solid: false });
      // खिड़कियाँ (सजावट)
      this.box(2.4, 1.15, 0.1, 29.2, 3.8, fz + 0.28, m.glass, { solid: false, cast: false });
      this.box(2.4, 1.15, 0.1, 46.8, 3.8, fz + 0.28, m.glass, { solid: false, cast: false });
      this.box(0.1, 1.15, 2.4, 22.72, 3.8, -64.0, m.glass, { solid: false, cast: false });
      this.box(0.1, 1.15, 2.4, 22.72, 3.8, -72.0, m.glass, { solid: false, cast: false });

      // पीछे की दीवार z = -78 — दरवाज़ा x 36.4..39.6
      const bz = -78;
      this.box(13.4, H, T, 29.7, H / 2, bz, m.concrete, { collide: true });
      this.box(13.4, H, T, 46.3, H / 2, bz, m.concrete, { collide: true });
      this.box(3.2, 2.2, T, 38, 4.1, bz, m.concrete, { collide: true });
      this.box(0.28, 3.1, 0.8, 36.2, 1.55, bz - 0.1, m.concreteDark, { solid: false });
      this.box(0.28, 3.1, 0.8, 39.8, 1.55, bz - 0.1, m.concreteDark, { solid: false });
      this.box(4.0, 0.26, 0.8, 38, 3.14, bz - 0.1, m.concreteDark, { solid: false });
      // बगल की दीवारें
      this.box(T, H, D, 23, H / 2, CZ, m.concrete, { collide: true });
      this.box(T, H, D, 53, H / 2, CZ, m.concrete, { collide: true });

      // बीच की बड़ी मेज़
      this.box(5.0, 0.14, 2.2, 38, 1.02, -68, m.wood, { collide: { w: 5.0, d: 2.2, minY: 0, maxY: 1.1 }, edges: true });
      this.box(0.16, 0.95, 0.16, 35.8, 0.475, -67.15, m.woodDark, { solid: false });
      this.box(0.16, 0.95, 0.16, 40.2, 0.475, -67.15, m.woodDark, { solid: false });
      this.box(0.16, 0.95, 0.16, 35.8, 0.475, -68.85, m.woodDark, { solid: false });
      this.box(0.16, 0.95, 0.16, 40.2, 0.475, -68.85, m.woodDark, { solid: false });
      this.box(1.0, 0.025, 0.7, 36.5, 1.1, -68.2, m.paper, { ry: 0.22, solid: false, cast: false });
      this.box(0.85, 0.025, 0.62, 39.6, 1.1, -67.7, m.paper, { ry: -0.3, solid: false, cast: false });
      this.box(0.6, 0.045, 0.5, 36.9, 1.13, -67.5, m.folder, { ry: -0.2, solid: false, cast: false });
      this.box(0.8, 0.025, 0.58, 39.4, 1.1, -68.3, m.paper, { ry: 0.5, solid: false, cast: false });

      // बाईं दीवार वाली मेज़ (x ≈ 25.1)
      this.box(1.3, 0.14, 3.0, 25.1, 0.98, -63.0, m.wood, { collide: { w: 1.3, d: 3.0, minY: 0, maxY: 1.05 }, edges: true });
      this.box(0.16, 0.92, 0.16, 24.6, 0.46, -61.7, m.woodDark, { solid: false });
      this.box(0.16, 0.92, 0.16, 24.6, 0.46, -64.3, m.woodDark, { solid: false });
      this.box(0.16, 0.92, 0.16, 25.6, 0.46, -61.7, m.woodDark, { solid: false });
      this.box(0.16, 0.92, 0.16, 25.6, 0.46, -64.3, m.woodDark, { solid: false });
      this.box(0.72, 0.025, 0.55, 25.3, 1.065, -62.1, m.paper, { ry: 0.3, solid: false, cast: false });
      this.box(0.5, 0.05, 0.42, 25.0, 1.09, -64.0, m.folder, { ry: -0.2, solid: false, cast: false });

      // दाईं दीवार वाली मेज़ (x ≈ 50.9)
      this.box(1.3, 0.14, 3.2, 50.9, 0.98, -74.5, m.wood, { collide: { w: 1.3, d: 3.2, minY: 0, maxY: 1.05 }, edges: true });
      this.box(0.16, 0.92, 0.16, 50.4, 0.46, -73.2, m.woodDark, { solid: false });
      this.box(0.16, 0.92, 0.16, 50.4, 0.46, -75.8, m.woodDark, { solid: false });
      this.box(0.16, 0.92, 0.16, 51.4, 0.46, -73.2, m.woodDark, { solid: false });
      this.box(0.16, 0.92, 0.16, 51.4, 0.46, -75.8, m.woodDark, { solid: false });
      this.box(0.7, 0.025, 0.55, 50.6, 1.065, -73.0, m.paper, { ry: -0.35, solid: false, cast: false });
      this.box(0.5, 0.05, 0.42, 51.2, 1.09, -76.0, m.folder, { ry: 0.2, solid: false, cast: false });
      // कुर्सी
      this.box(0.6, 0.5, 0.6, 48.2, 0.28, -74.5, m.metalDark, { collide: { w: 0.7, d: 0.7, minY: 0, maxY: 0.85 }, edges: true });
      this.box(0.6, 0.8, 0.1, 48.2, 0.85, -74.16, m.metalDark, { solid: false });

      // अलमारियाँ
      this.box(2.8, 2.4, 0.8, 28.5, 1.2, -76.9, m.metalDark, { collide: true, edges: true });
      this.box(2.8, 2.4, 0.8, 45.5, 1.2, -76.9, m.metalDark, { collide: true, edges: true });
      this.box(2.5, 0.07, 0.06, 28.5, 1.55, -76.47, m.metal, { solid: false });
      this.box(2.5, 0.07, 0.06, 28.5, 0.95, -76.47, m.metal, { solid: false });
      this.box(2.5, 0.07, 0.06, 45.5, 1.55, -76.47, m.metal, { solid: false });
      this.box(2.5, 0.07, 0.06, 45.5, 0.95, -76.47, m.metal, { solid: false });
      this.box(0.8, 2.3, 3.0, 52.1, 1.15, -64.5, m.metalDark, { collide: true, edges: true });
      this.box(0.6, 2.2, 2.4, 23.7, 1.1, -70.5, m.metalDark, { collide: true, edges: true });
      // डिब्बे
      this.box(1.1, 1.0, 1.1, 26.4, 0.5, -75.0, m.crateWood, { collide: true, edges: true });

      // रोशनी
      this.box(1.1, 0.08, 0.35, 38, 5.05, -68, m.lamp, { solid: false, cast: false });
      this.box(1.1, 0.08, 0.35, 30, 5.05, -63, m.lamp, { solid: false, cast: false });
      this.box(1.1, 0.08, 0.35, 46, 5.05, -73, m.lamp, { solid: false, cast: false });
      const rl = new THREE.PointLight(0xffcf8a, 1.0, 26, 2);
      rl.position.set(38, 4.5, -68);
      this.scene.add(rl);

      // साइनबोर्ड और बाहरी लाइट
      this._sign('अभिलेख भवन', 38, 4.58, fz + 0.4, 6.4, 1.25);
      this.box(0.9, 0.12, 0.3, 38, 3.66, fz + 0.42, m.lamp, { solid: false, cast: false });

      // तीनों गोपनीय दस्तावेज़
      this._addDocument('doc1', ATE.STORY.markers.doc1, 38, 1.26, -67.9);
      this._addDocument('doc2', ATE.STORY.markers.doc2, 25.1, 1.24, -63.0);
      this._addDocument('doc3', ATE.STORY.markers.doc3, 50.9, 1.24, -74.5);
    }

    _addDocument(id, label, x, y, z) {
      const m = this.mat;
      const g = new THREE.Group();
      g.position.set(x, y, z);
      const folder = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.13, 0.48), m.folder);
      folder.castShadow = true;
      g.add(folder);
      const paper = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.05, 0.4), m.paper);
      paper.position.y = 0.085;
      g.add(paper);
      const seal = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, 0.18), m.sealRed);
      seal.position.set(0.08, 0.12, -0.04);
      seal.rotation.y = 0.3;
      g.add(seal);
      const haloMat = new THREE.MeshBasicMaterial({
        color: 0xffc23d, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false
      });
      const halo = new THREE.Mesh(new THREE.RingGeometry(0.56, 0.72, 24), haloMat);
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = -0.06;
      g.add(halo);
      this.scene.add(g);
      this.documents.push({
        id: id, label: label, pos: new THREE.Vector3(x, y, z), radius: 3.0,
        collected: false, mesh: g, halo: halo, haloMat: haloMat,
        baseY: y, phase: this.documents.length * 1.7
      });
    }

    _sign(text, x, y, z, w, h, ry) {
      const tex = canvasTexture(512, 128, function (g, cw, ch) {
        g.fillStyle = '#16211c'; g.fillRect(0, 0, cw, ch);
        g.strokeStyle = '#c9b06a'; g.lineWidth = 7; g.strokeRect(6, 6, cw - 12, ch - 12);
        g.fillStyle = '#f0d58a';
        g.font = '900 68px "Nirmala UI", "Mangal", Arial, sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(text, cw / 2, ch / 2 + 5);
      });
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ map: tex })
      );
      mesh.position.set(x, y, z);
      if (ry) mesh.rotation.y = ry;
      this.scene.add(mesh);
      return mesh;
    }


    /* ============================================================
       मुख्यालय / नियंत्रण कक्ष (पश्चिमी इमारत) — तीनों बम यहीं हैं
       x -45..-3, z -94..-66
       ============================================================ */
    _buildHQ() {
      const m = this.mat;
      const CX = -24, CZ = -80, W = 42, D = 28, H = 5.4, T = 0.5;
      // फर्श और छत
      this.box(W, 0.06, D, CX, 0.03, CZ, m.floor, { solid: false, cast: false });
      this.box(W + 1.6, 0.4, D + 1.6, CX, H + 0.2, CZ, m.roof, { solid: true });
      this.box(W + 1.7, 0.25, 0.35, CX, H + 0.12, CZ - D / 2 - 0.72, m.concreteDark, { solid: false });
      this.box(W + 1.7, 0.25, 0.35, CX, H + 0.12, CZ + D / 2 + 0.72, m.concreteDark, { solid: false });
      this.box(0.35, 0.25, D + 1.6, -45 - 0.72, H + 0.12, CZ, m.concreteDark, { solid: false });
      this.box(0.35, 0.25, D + 1.6, -3 + 0.72, H + 0.12, CZ, m.concreteDark, { solid: false });

      // सामने की दीवार z = -66 — मुख्य दरवाज़ा A: x -12..-8
      const fz = -66;
      this.box(33, H, T, -28.5, H / 2, fz, m.concrete, { collide: true });
      this.box(5, H, T, -5.5, H / 2, fz, m.concrete, { collide: true });
      this.box(4, 2.2, T, -10, 4.3, fz, m.concrete, { collide: true });
      this.box(0.32, 3.4, 0.8, -12.2, 1.7, fz + 0.1, m.concreteDark, { solid: false });
      this.box(0.32, 3.4, 0.8, -7.8, 1.7, fz + 0.1, m.concreteDark, { solid: false });
      this.box(4.8, 0.3, 0.8, -10, 3.38, fz + 0.1, m.concreteDark, { solid: false });
      // खिड़कियाँ (सजावट)
      this.box(2.6, 1.2, 0.08, -38, 3.9, fz + 0.3, m.glass, { solid: false, cast: false });
      this.box(2.6, 1.2, 0.08, -30, 3.9, fz + 0.3, m.glass, { solid: false, cast: false });
      this.box(2.6, 1.2, 0.08, -19, 3.9, fz + 0.3, m.glass, { solid: false, cast: false });
      this.box(0.08, 1.2, 2.6, -2.72, 3.9, -72, m.glass, { solid: false, cast: false });
      this.box(0.08, 1.2, 2.6, -2.72, 3.9, -88, m.glass, { solid: false, cast: false });

      // पीछे की दीवार z = -94 — दरवाज़ा B (हॉल) x -12..-8, दरवाज़ा C (नियंत्रण कक्ष) x -36..-32
      const bz = -94;
      this.box(9, H, T, -40.5, H / 2, bz, m.concrete, { collide: true });
      this.box(20, H, T, -22, H / 2, bz, m.concrete, { collide: true });
      this.box(5, H, T, -5.5, H / 2, bz, m.concrete, { collide: true });
      this.box(4, 2.2, T, -10, 4.3, bz, m.concrete, { collide: true });
      this.box(4, 2.2, T, -34, 4.3, bz, m.concrete, { collide: true });
      this.box(0.3, 3.3, 0.8, -12.2, 1.65, bz - 0.1, m.concreteDark, { solid: false });
      this.box(0.3, 3.3, 0.8, -7.8, 1.65, bz - 0.1, m.concreteDark, { solid: false });
      this.box(0.3, 3.3, 0.8, -36.2, 1.65, bz - 0.1, m.concreteDark, { solid: false });
      this.box(0.3, 3.3, 0.8, -31.8, 1.65, bz - 0.1, m.concreteDark, { solid: false });

      // बगल की दीवारें
      this.box(T, H, D, -45, H / 2, CZ, m.concrete, { collide: true });
      this.box(T, H, D, -3, H / 2, CZ, m.concrete, { collide: true });

      // बीच की दीवार x = -17 — बीच में दरवाज़ा z -80.5..-77
      this.box(0.5, H, 13.5, -17, H / 2, -87.25, m.concreteDark, { collide: true });
      this.box(0.5, H, 11, -17, H / 2, -71.5, m.concreteDark, { collide: true });
      this.box(0.5, 2.2, 3.5, -17, 4.3, -78.75, m.concreteDark, { collide: true });
      this.box(0.72, 3.3, 0.26, -17, 1.65, -80.64, m.concrete, { solid: false });
      this.box(0.72, 3.3, 0.26, -17, 1.65, -76.86, m.concrete, { solid: false });
      this.box(0.72, 0.26, 4.1, -17, 3.32, -78.75, m.concrete, { solid: false });

      /* ---------- नियंत्रण कक्ष (पश्चिम) ---------- */
      // कंसोल कतारें (पीछे की दीवार पर)
      this.box(7.8, 1.1, 1.2, -40.5, 0.55, -92.7, m.metalDark, { collide: true, edges: true });
      this.box(13.8, 1.1, 1.2, -24.5, 0.55, -92.7, m.metalDark, { collide: true, edges: true });
      this.box(7.6, 0.1, 1.14, -40.5, 1.15, -92.68, m.metal, { solid: false });
      this.box(13.6, 0.1, 1.14, -24.5, 1.15, -92.68, m.metal, { solid: false });
      // मॉनिटर (सजावट)
      const monX = [-43.3, -37.7, -29.9, -24.9, -18.5];
      for (let i = 0; i < monX.length; i++) {
        this.box(0.95, 0.5, 0.08, monX[i], 1.5, -93.02, (i % 2 === 0) ? m.screen : m.screenAmber, {
          solid: false, cast: false, rx: -0.22
        });
      }
      // तीनों बम चार्ज की जगहें
      this._addBombTarget('bomb1', ATE.STORY.markers.bomb1, -40.5, 1.38, -92.4);
      this._addBombTarget('bomb2', ATE.STORY.markers.bomb2, -28.0, 1.38, -92.4);
      this._addBombTarget('bomb3', ATE.STORY.markers.bomb3, -21.2, 1.38, -92.4);

      // होलो टेबल
      this.box(3.8, 0.95, 2.2, -31, 0.475, -80, m.metalDark, { collide: true, edges: true });
      this.box(3.3, 0.06, 1.7, -31, 0.985, -80, m.screen, { solid: false, cast: false });
      this.box(3.5, 0.08, 1.9, -31, 0.93, -80, m.metal, { solid: false });
      // सर्वर रैक (बाईं दीवार)
      this.box(0.85, 2.3, 1.8, -44.05, 1.15, -75.0, m.metalDark, { collide: true, edges: true });
      this.box(0.85, 2.3, 1.8, -44.05, 1.15, -71.8, m.metalDark, { collide: true, edges: true });
      this.box(0.04, 0.14, 1.2, -43.6, 1.75, -75.0, m.lampGreen, { solid: false, cast: false });
      this.box(0.04, 0.14, 1.2, -43.6, 1.35, -75.0, m.screenAmber, { solid: false, cast: false });
      this.box(0.04, 0.14, 1.2, -43.6, 1.75, -71.8, m.screenAmber, { solid: false, cast: false });
      this.box(0.04, 0.14, 1.2, -43.6, 1.35, -71.8, m.lampGreen, { solid: false, cast: false });
      // बड़ी नक्शा-स्क्रीन (बाईं दीवार पर)
      this.box(0.12, 2.8, 7.0, -44.6, 3.5, -84.5, m.screenDark, { solid: false, cast: false });
      this.box(0.16, 0.14, 7.2, -44.56, 4.96, -84.5, m.metal, { solid: false, cast: false });
      this.box(0.16, 0.14, 7.2, -44.56, 2.04, -84.5, m.metal, { solid: false, cast: false });
      this.box(0.05, 0.55, 1.5, -44.52, 3.7, -86.2, m.screen, { solid: false, cast: false });
      this.box(0.05, 0.4, 1.1, -44.52, 3.0, -82.3, m.screenAmber, { solid: false, cast: false });
      this.box(0.05, 0.3, 0.8, -44.52, 4.1, -83.4, m.lampGreen, { solid: false, cast: false });
      // सामने की दीवार पर स्टेटस बोर्ड
      this.box(6.0, 2.2, 0.1, -31, 3.5, -66.38, m.screenDark, { solid: false, cast: false });
      this.box(0.7, 0.34, 0.05, -33.4, 3.9, -66.3, m.screen, { solid: false, cast: false });
      this.box(0.7, 0.34, 0.05, -32.2, 3.9, -66.3, m.screenAmber, { solid: false, cast: false });
      this.box(0.7, 0.34, 0.05, -31.0, 3.9, -66.3, m.screen, { solid: false, cast: false });
      this.box(2.4, 0.26, 0.05, -31.6, 3.2, -66.3, m.lampGreen, { solid: false, cast: false });
      // रोशनी
      this.box(1.3, 0.08, 0.4, -31, 5.25, -80, m.lamp, { solid: false, cast: false });
      this.box(1.0, 0.08, 0.35, -38, 5.25, -71, m.lamp, { solid: false, cast: false });
      const cl = new THREE.PointLight(0xffd6a0, 1.05, 28, 2);
      cl.position.set(-30, 4.6, -80);
      this.scene.add(cl);

      /* ---------- पूर्वी हॉल ---------- */
      this.box(1.3, 0.14, 2.8, -4.75, 0.98, -74.0, m.wood, { collide: { w: 1.3, d: 2.8, minY: 0, maxY: 1.05 }, edges: true });
      this.box(0.16, 0.92, 0.16, -5.3, 0.46, -72.8, m.woodDark, { solid: false });
      this.box(0.16, 0.92, 0.16, -5.3, 0.46, -75.2, m.woodDark, { solid: false });
      this.box(0.16, 0.92, 0.16, -4.2, 0.46, -72.8, m.woodDark, { solid: false });
      this.box(0.16, 0.92, 0.16, -4.2, 0.46, -75.2, m.woodDark, { solid: false });
      this.box(0.5, 0.3, 0.6, -4.9, 1.2, -73.2, m.metalDark, { solid: false });
      this.box(0.4, 0.2, 0.5, -4.65, 1.15, -74.9, m.metal, { solid: false });
      this.box(0.08, 0.08, 0.08, -4.8, 1.38, -73.1, m.lampGreen, { solid: false, cast: false });
      this.box(1.3, 0.14, 2.6, -15.9, 0.98, -88.0, m.wood, { collide: { w: 1.3, d: 2.6, minY: 0, maxY: 1.05 }, edges: true });
      this.box(0.16, 0.92, 0.16, -16.45, 0.46, -86.8, m.woodDark, { solid: false });
      this.box(0.16, 0.92, 0.16, -16.45, 0.46, -89.2, m.woodDark, { solid: false });
      this.box(0.16, 0.92, 0.16, -15.35, 0.46, -86.8, m.woodDark, { solid: false });
      this.box(0.16, 0.92, 0.16, -15.35, 0.46, -89.2, m.woodDark, { solid: false });
      this.box(0.72, 0.025, 0.55, -15.85, 1.065, -87.6, m.paper, { ry: 0.25, solid: false, cast: false });
      this.box(0.55, 0.05, 0.45, -15.95, 1.09, -88.9, m.folder, { ry: -0.2, solid: false, cast: false });
      // अलमारियाँ
      this.box(0.8, 2.3, 2.6, -4.35, 1.15, -84.0, m.metalDark, { collide: true, edges: true });
      this.box(0.8, 2.3, 2.2, -4.35, 1.15, -90.4, m.metalDark, { collide: true, edges: true });
      // रोशनी
      this.box(1.2, 0.08, 0.38, -10, 5.25, -73, m.lamp, { solid: false, cast: false });
      this.box(1.2, 0.08, 0.38, -10, 5.25, -87, m.lamp, { solid: false, cast: false });
      const hl = new THREE.PointLight(0xffd3a0, 0.95, 26, 2);
      hl.position.set(-10, 4.7, -80);
      this.scene.add(hl);

      // साइनबोर्ड और बाहरी लाइट
      this._sign('मुख्यालय', -10, 4.6, fz + 0.4, 6.4, 1.3);
      this.box(0.9, 0.12, 0.3, -10, 3.68, fz + 0.42, m.lamp, { solid: false, cast: false });
    }

    _addBombTarget(id, label, x, y, z) {
      this.targets.push({
        id: id, label: label,
        pos: new THREE.Vector3(x, y, z),
        standPos: new THREE.Vector3(x, 0, -90.2),
        radius: 3.0, planted: false,
        tip: 'कंसोल पर बम चार्ज सक्रिय करो'
      });
      // कंसोल पर चमकती निशानी
      this.box(0.9, 0.05, 0.34, x, 1.235, z + 0.14, this.mat.screenAmber, { solid: false, cast: false });
    }


    /* ============================================================
       बीच की दीवार (z = -34) — बीच में 14 मीटर का द्वार
       ============================================================ */
    _buildInnerWall() {
      const m = this.mat;
      const H = 4.2, T = 1.0, Y = 2.1, Z = -34;
      this.box(68, H, T, -41, Y, Z, m.concrete, { collide: true });
      this.box(68, H, T, 41, Y, Z, m.concrete, { collide: true });
      this.box(68.2, 0.24, 1.3, -41, H + 0.12, Z, m.concreteDark, { solid: false });
      this.box(68.2, 0.24, 1.3, 41, H + 0.12, Z, m.concreteDark, { solid: false });
      const posts = [-66, -50, -34, -20, 20, 34, 50, 66];
      for (let i = 0; i < posts.length; i++) {
        this.box(0.72, H + 0.3, 1.36, posts[i], Y + 0.12, Z, m.concreteDark, { solid: false });
      }
      // द्वार का शीर्ष-पट्ट और रोशनी
      this.box(14, 0.85, 1.2, 0, 3.86, Z, m.concreteDark, { solid: false });
      this._sign('भीतरी द्वार', 0, 3.86, Z + 0.66, 4.6, 0.8);
      this.box(0.44, 0.3, 0.44, -7.15, 3.45, Z + 0.55, m.lamp, { solid: false, cast: false });
      this.box(0.44, 0.3, 0.44, 7.15, 3.45, Z + 0.55, m.lamp, { solid: false, cast: false });
    }

    _buildCourtyard() {
      const m = this.mat;
      this._buildInnerWall();

      /* ---------- गेट के अंदर की बोरियाँ और डिब्बे ---------- */
      this._addSandbags(-9.6, 3.2, 3);
      this._addSandbags(9.6, 3.2, 3);

      this._addCrate(-15.4, 4.8, 1.7, 0, 'crateWood', true);
      this._addCrate(-17.2, 5.0, 1.5, 0, 'crateWood', true);
      this._addCrate(-15.3, 4.9, 1.25, 1.7, 'crateMetal', false);
      this._addCrate(15.4, 4.8, 1.7, 0, 'crateWood', true);
      this._addCrate(17.2, 5.0, 1.5, 0, 'crateWood', true);
      this._addCrate(15.3, 4.9, 1.25, 1.7, 'crateMetal', false);

      /* ---------- कंटेनर ---------- */
      this._addContainer(-24, -2, false, 'ctrOlive');
      this._addContainer(-40, -8, true, 'ctrRust');
      this._addContainer(-24, -20, false, 'ctrBlue');
      this._addContainer(26, -4, true, 'ctrOlive');
      this._addContainer(24, -24, false, 'ctrGrey');

      /* ---------- ट्रक और तंबू ---------- */
      this._addTruck(48, -10, 0);
      this._addTruck(40, -24, Math.PI / 2);
      this._addTent(-52, -4, 7, 9);
      this._addTent(-50, -24, 7, 9);

      /* ---------- झंडा (आँगन के बीच) ---------- */
      this.flagPole = this.rawMesh(new THREE.CylinderGeometry(0.07, 0.1, 8, 6), m.pole, 0, 4, -10.2, { solid: false });
      const flagGeom = new THREE.PlaneGeometry(2.0, 1.25, 4, 1);
      flagGeom.translate(1.0, 0, 0);
      this.flag = new THREE.Mesh(flagGeom, m.flag);
      this.flag.position.set(0, 7.2, -10.2);
      this.flag.castShadow = true;
      this.scene.add(this.flag);
      this.addCollider(0, -10.2, 0.4, 0.4, 0, 8);

      /* ---------- जनरेटर ---------- */
      this.box(3.0, 1.9, 2.0, 16, 0.95, -29.5, m.metalDark, { collide: true, edges: true });
      this.box(3.15, 0.2, 2.15, 16, 1.98, -29.5, m.metal, { solid: false });
      this.box(0.4, 1.6, 0.4, 17.8, 2.6, -30.2, m.metalDark, { solid: false });
      this.box(0.12, 0.12, 0.4, 15.4, 1.0, -28.42, m.lampGreen, { solid: false, cast: false });
      this.box(0.12, 0.12, 0.4, 16.1, 1.0, -28.42, m.screenAmber, { solid: false, cast: false });

      /* ---------- बैरिकेड ---------- */
      this._addBarrier(-9, -16.5, true);
      this._addBarrier(11, -15, true);
      this._addBarrier(22, -18, false);
      this._addBarrier(-24, -28, false);
      this._addBarrier(3, -21, true);

      /* ---------- बैरल के ढेर ---------- */
      this._addBarrel(31.6, -12.4, 'barrelRed');
      this._addBarrel(32.6, -12.8, 'barrelRust');
      this._addBarrel(32.0, -11.4, 'barrelRed');

      this._addBarrel(57.5, -26.2, 'barrelRust');
      this._addBarrel(58.6, -26.7, 'barrelRed');
      this._addBarrel(59.3, -25.6, 'barrelRust');

      this._addBarrel(-12.5, -30.6, 'barrelRust');
      this._addBarrel(-11.5, -30.3, 'barrelRed');
      this._addBarrel(-12.2, -29.7, 'barrelRed');

      /* ---------- डिब्बों के ढेर ---------- */
      this._addCrate(8.2, -18.3, 1.6, 0, 'crateWood', true);
      this._addCrate(9.8, -18.5, 1.4, 0, 'crateWood', true);
      this._addCrate(8.3, -18.35, 1.25, 1.6, 'crateMetal', false);

      this._addCrate(-18.1, -28.2, 1.7, 0, 'crateWood', true);
      this._addCrate(-16.2, -28.0, 1.5, 0, 'crateWood', true);
      this._addCrate(-18.0, -28.25, 1.3, 1.7, 'crateMetal', false);

      this._addCrate(36.2, -31.8, 1.7, 0, 'crateWood', true);
      this._addCrate(34.2, -31.6, 1.5, 0, 'crateMetal', true);
      this._addCrate(36.1, -31.85, 1.3, 1.7, 'crateMetal', false);

      this._addCrate(56.2, -30.2, 1.7, 0, 'crateWood', true);
      this._addCrate(57.9, -30.4, 1.4, 0, 'crateMetal', true);

      /* ---------- आपूर्ति शेड (खुला, पूर्व की तरफ से) ---------- */
      this._addShed(-64, -28, 8, 6);

      /* ---------- आँगन की रोशनी (खंभे) ---------- */
      this._addLampPost(20, 6, 0xc9d8ff, 0.72, 46);
      this._addLampPost(-28, -15, 0xffd0a0, 0.62, 42);
    }

    _addLampPost(x, z, color, intensity, dist) {
      const m = this.mat;
      this.box(0.24, 6.6, 0.24, x, 3.3, z, m.pole, { solid: false });
      this.box(0.9, 0.22, 0.9, x, 6.68, z, m.lamp, { solid: false, cast: false });
      this.box(0.52, 0.16, 0.52, x, 6.82, z, m.metalDark, { solid: false });
      this.addCollider(x, z, 0.42, 0.42, 0, 6.6);
      const l = new THREE.PointLight(color, intensity, dist, 2);
      l.position.set(x, 6.1, z);
      this.scene.add(l);
    }

    _addContainer(x, z, alongZ, matKey) {
      const m = this.mat;
      const w = alongZ ? 2.6 : 6.2;
      const d = alongZ ? 6.2 : 2.6;
      const mat = m[matKey] || m.ctrOlive;
      this.box(w, 2.6, d, x, 1.3, z, mat, { collide: true, edges: true });
      // नालीदार पसलियाँ
      const ribs = 6;
      for (let i = 0; i < ribs; i++) {
        const f = (i + 0.5) / ribs - 0.5;
        if (alongZ) {
          this.box(w + 0.08, 2.3, 0.12, x, 1.3, z + f * (d - 0.4), m.metalDark, { solid: false, cast: false });
        } else {
          this.box(0.12, 2.3, d + 0.08, x + f * (w - 0.4), 1.3, z, m.metalDark, { solid: false, cast: false });
        }
      }
      // ऊपर की किनारी
      this.box(w + 0.12, 0.14, d + 0.12, x, 2.66, z, m.metalDark, { solid: false, cast: false });
    }

    _addBarrier(x, z, alongZ) {
      const m = this.mat;
      const w = alongZ ? 0.55 : 3.8;
      const d = alongZ ? 3.8 : 0.55;
      this.box(w, 1.0, d, x, 0.5, z, m.concreteDark, { collide: true, edges: true });
      // पीली-काली पट्टी जैसी सजावट
      if (alongZ) {
        this.box(w + 0.04, 0.2, 0.7, x, 0.86, z - 0.9, m.screenAmber, { solid: false, cast: false });
        this.box(w + 0.04, 0.2, 0.7, x, 0.86, z + 0.9, m.screenAmber, { solid: false, cast: false });
      } else {
        this.box(0.7, 0.2, d + 0.04, x - 0.9, 0.86, z, m.screenAmber, { solid: false, cast: false });
        this.box(0.7, 0.2, d + 0.04, x + 0.9, 0.86, z, m.screenAmber, { solid: false, cast: false });
      }
    }


    /* ============================================================
       सामान बनाने के हेल्पर
       ============================================================ */
    _addTent(x, z, w, d) {
      const m = this.mat;
      const h = 3.0;
      const slope = Math.sqrt((w / 2) * (w / 2) + h * h);
      const ang = Math.atan2(h, w / 2);

      const left = new THREE.Mesh(new THREE.BoxGeometry(slope, 0.14, d), m.tent);
      left.position.set(x - w / 4, h / 2, z);
      left.rotation.z = ang;
      left.castShadow = true; left.receiveShadow = true;
      this.scene.add(left); this.solidMeshes.push(left);

      const right = new THREE.Mesh(new THREE.BoxGeometry(slope, 0.14, d), m.tent);
      right.position.set(x + w / 4, h / 2, z);
      right.rotation.z = -ang;
      right.castShadow = true; right.receiveShadow = true;
      this.scene.add(right); this.solidMeshes.push(right);

      this.box(0.18, 0.18, d + 0.15, x, h + 0.06, z, m.tentDark, { solid: false });
      // सामने का अंधेरा द्वार
      this.box(w * 0.36, h * 0.62, 0.06, x, h * 0.31, z + d / 2 + 0.03, m.tentDark, { solid: false, cast: false });
      // पीछे का हिस्सा बंद
      this.box(w * 0.92, h * 0.9, 0.06, x, h * 0.42, z - d / 2 - 0.02, m.tentDark, { solid: false, cast: false });
      this.addCollider(x, z, w, d, 0, h);
    }

    _addTruck(x, z, rotY) {
      const m = this.mat;
      const ry = rotY || 0;
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = ry;
      const part = function (w, h, d, px, py, pz, mat) {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
        mesh.position.set(px, py, pz);
        mesh.castShadow = true; mesh.receiveShadow = true;
        g.add(mesh);
        return mesh;
      };
      part(2.9, 0.65, 7.4, 0, 1.25, 0, m.truckDark);          // चेसिस
      part(2.7, 1.6, 2.1, 0, 2.35, 2.35, m.truck);            // केबिन
      part(2.35, 0.6, 0.08, 0, 2.62, 3.42, m.glass);          // शीशा
      part(2.8, 1.35, 4.6, 0, 2.28, -1.25, m.truckDark);      // पीछे का डिब्बा
      part(2.95, 0.16, 4.85, 0, 3.02, -1.25, m.truck);        // तिरपाल
      part(2.9, 0.35, 0.3, 0, 1.15, 3.72, m.metalDark);       // बंपर
      part(0.4, 0.3, 0.1, -0.85, 2.2, 3.45, m.lamp);          // हेडलाइट बाएँ
      part(0.4, 0.3, 0.1, 0.85, 2.2, 3.45, m.lamp);           // हेडलाइट दाएँ
      part(0.16, 0.2, 0.16, -1.42, 2.45, 2.9, m.metalDark);   // दर्पण
      part(0.16, 0.2, 0.16, 1.42, 2.45, 2.9, m.metalDark);

      const wheelGeom = new THREE.CylinderGeometry(0.58, 0.58, 0.42, 10);
      const wheelPos = [[-1.45, 2.35], [1.45, 2.35], [-1.45, -1.9], [1.45, -1.9], [-1.45, -2.9], [1.45, -2.9]];
      for (let i = 0; i < wheelPos.length; i++) {
        const wm = new THREE.Mesh(wheelGeom, m.tire);
        wm.rotation.z = Math.PI / 2;
        wm.position.set(wheelPos[i][0], 0.58, wheelPos[i][1]);
        wm.castShadow = true;
        g.add(wm);
      }
      this.scene.add(g);
      // गोली रोकने के लिए बड़े हिस्से solidMeshes में
      for (let i = 0; i < g.children.length; i++) {
        const c = g.children[i];
        if (c.isMesh && c.geometry.type === 'BoxGeometry' && c.geometry.parameters.depth > 0.5) {
          this.solidMeshes.push(c);
        }
      }
      const alongX = Math.abs(Math.sin(ry)) > 0.7;
      this.addCollider(x, z, alongX ? 7.7 : 3.1, alongX ? 3.1 : 7.7, 0, 3.1);
    }

    _addCrate(x, z, s, baseY, matKey, collide) {
      const y = (baseY || 0) + s / 2;
      this.box(s, s, s, x, y, z, this.mat[matKey], {
        edges: true,
        collide: collide ? true : false
      });
    }

    _addBarrel(x, z, matKey) {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.44, 1.12, 9), this.mat[matKey]);
      mesh.position.set(x, 0.56, z);
      mesh.castShadow = true; mesh.receiveShadow = true;
      this.scene.add(mesh);
      this.solidMeshes.push(mesh);
      this.box(0.88, 0.08, 0.88, x, 0.95, z, this.mat.metalDark, { solid: false, cast: false });
      this.addCollider(x, z, 0.92, 0.92, 0, 1.15);
    }

    _addSandbags(x, z, count, axis) {
      // axis 'x' (डिफ़ॉल्ट): पंक्ति x दिशा में; 'z': z दिशा में
      const alongZ = axis === 'z';
      const bagW = 1.1, bagH = 0.46, bagD = 0.62;
      for (let i = 0; i < count; i++) {
        for (let row = 0; row < 2; row++) {
          const off = (i - (count - 1) / 2) * 1.08 + (row === 1 ? 0.5 : 0);
          const bx = alongZ ? x + (row === 1 ? 0.25 : 0) : x + off;
          const bz = alongZ ? z + off : z + (row === 1 ? 0.25 : 0);
          this.box(
            alongZ ? bagD : bagW, bagH, alongZ ? bagW : bagD,
            bx, 0.23 + row * 0.44, bz, this.mat.sandbag,
            { edges: false, solid: true }
          );
        }
      }
      if (alongZ) this.addCollider(x, z, bagD + 0.5, count * 1.08 + 0.3, 0, 1.05);
      else this.addCollider(x, z, count * 1.08 + 0.3, bagD + 0.5, 0, 1.05);
    }

    _addShed(x, z, w, d) {
      const m = this.mat;
      // पीछे की दीवार (पश्चिम) + खंभे; पूर्व की तरफ खुला
      this.box(0.32, 3.0, d - 0.3, x - w / 2 + 0.16, 1.5, z, m.concrete, { collide: true });
      const px = w / 2 - 0.18, pz = d / 2 - 0.18;
      const corners = [[-px, -pz], [-px, pz], [px, -pz], [px, pz]];
      for (let i = 0; i < corners.length; i++) {
        this.box(0.3, 3.05, 0.3, x + corners[i][0], 1.525, z + corners[i][1], m.woodDark, { collide: true });
      }
      // छत
      this.box(w + 0.9, 0.22, d + 0.9, x + 0.1, 3.2, z, m.roof, { solid: false });
      this.box(w + 1.0, 0.14, 0.24, x + 0.1, 3.34, z - d / 2 - 0.34, m.concreteDark, { solid: false });
      this.box(w + 1.0, 0.14, 0.24, x + 0.1, 3.34, z + d / 2 + 0.34, m.concreteDark, { solid: false });
      // सामान के डिब्बे (पश्चिम दीवार के सहारे)
      this._addCrate(x - 2.6, z + 1.4, 1.6, 0, 'crateWood', true);
      this._addCrate(x - 2.5, z - 0.4, 1.5, 0, 'crateWood', true);
      this._addCrate(x - 2.55, z + 1.35, 1.2, 1.6, 'crateMetal', false);
      this._addCrate(x - 2.4, z - 2.1, 1.6, 0, 'crateMetal', true);
      this._addBarrel(x + 0.2, z + 2.3, 'barrelRed');
      // लट्टू
      this.box(0.42, 0.28, 0.42, x + 0.2, 2.95, z + 2.2, m.lamp, { solid: false, cast: false });
      const l = new THREE.PointLight(0xffd2a0, 0.8, 16, 2);
      l.position.set(x + 0.4, 2.7, z + 1.6);
      this.scene.add(l);
      this._sign('आपूर्ति शेड', x - 0.6, 3.78, z + d / 2 + 0.55, 4.0, 0.82);
    }

    /* ============================================================
       भीतरी आँगन (z -34..-112): ईंधन टैंक, रेडियो मास्ट, गलियारे
       ============================================================ */
    _buildInnerProps() {
      const m = this.mat;

      /* ---------- ईंधन टैंक ---------- */
      const tanks = [[-64, -96, 'ctrRust'], [-56, -96, 'ctrGrey']];
      for (let i = 0; i < tanks.length; i++) {
        const tx = tanks[i][0], tz = tanks[i][1];
        this.rawMesh(new THREE.CylinderGeometry(2.6, 2.7, 4.8, 16), m[tanks[i][2]], tx, 2.5, tz, { solid: true });
        this.rawMesh(new THREE.CylinderGeometry(2.74, 2.74, 0.24, 16), m.metalDark, tx, 1.15, tz, { solid: false });
        this.rawMesh(new THREE.CylinderGeometry(2.74, 2.74, 0.24, 16), m.metalDark, tx, 3.85, tz, { solid: false });
        this.rawMesh(new THREE.CylinderGeometry(2.25, 2.68, 0.75, 16), m.metalDark, tx, 5.28, tz, { solid: false });
        this.rawMesh(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 8), m.metal, tx, 5.75, tz, { solid: false });
        // सीढ़ी जैसी सजावट (पूर्व की तरफ)
        this.box(0.1, 4.2, 0.55, tx + 2.72, 2.45, tz, m.metal, { solid: false, cast: false });
        this.box(0.1, 0.1, 0.7, tx + 2.78, 1.2, tz, m.metalDark, { solid: false, cast: false });
        this.box(0.1, 0.1, 0.7, tx + 2.78, 2.4, tz, m.metalDark, { solid: false, cast: false });
        this.box(0.1, 0.1, 0.7, tx + 2.78, 3.6, tz, m.metalDark, { solid: false, cast: false });
        this.addCollider(tx, tz, 5.9, 5.9, 0, 5.6);
      }
      // जोड़ने वाला पाइप
      this.rawMesh(new THREE.CylinderGeometry(0.16, 0.16, 3.8, 6), m.metal, -60, 1.5, -95.6, { rz: Math.PI / 2, solid: false });

      /* ---------- रेडियो मास्ट (लाल बत्ती) ---------- */
      const mx = -58, mz = -70, mh = 16;
      this.rawMesh(new THREE.CylinderGeometry(0.16, 0.36, mh, 6), m.metal, mx, mh / 2, mz, { solid: true });
      for (let y = 3; y <= 15; y += 3) {
        this.box(1.5, 0.11, 0.11, mx, y, mz, m.metalDark, { ry: (y % 2 === 0) ? 0.6 : -0.6, solid: false });
        this.box(0.11, 0.11, 1.5, mx, y, mz, m.metalDark, { ry: (y % 2 === 0) ? 0.6 : -0.6, solid: false });
      }
      this.box(0.9, 0.4, 0.9, mx, 0.2, mz, m.concreteDark, { solid: false });
      this.mastBeaconMat = new THREE.MeshBasicMaterial({ color: 0xff3a2a });
      this.rawMesh(new THREE.SphereGeometry(0.34, 8, 6), this.mastBeaconMat, mx, mh + 0.35, mz, { solid: false, cast: false });
      this.addCollider(mx, mz, 0.95, 0.95, 0, mh);
      const mastLight = new THREE.PointLight(0xff3a2a, 0.5, 13, 2);
      mastLight.position.set(mx, mh, mz);
      this.scene.add(mastLight);
      this.mastLight = mastLight;

      /* ---------- भीतरी आँगन के बैरिकेड, ट्रक, डिब्बे, बोरियाँ ---------- */
      this._addBarrier(-5, -46, false);
      this._addBarrier(4, -52, true);
      this._addBarrier(20, -40, false);
      this._addBarrier(-14, -52, true);

      this._addTruck(11, -50, Math.PI / 2);
      this._addTruck(42, -90, 0);

      this._addCrate(10, -70, 1.7, 0, 'crateWood', true);
      this._addCrate(12, -70.3, 1.5, 0, 'crateWood', true);
      this._addCrate(10.1, -70.1, 1.25, 1.7, 'crateMetal', false);

      this._addCrate(46, -84, 1.6, 0, 'crateWood', true);
      this._addCrate(48, -84.2, 1.5, 0, 'crateMetal', true);
      this._addCrate(46.1, -84.1, 1.2, 1.6, 'crateMetal', false);

      this._addSandbags(-20, -63, 3);
      this._addSandbags(16, -56.5, 3);

      // पीछे की गलियों का सामान
      this._addCrate(30, -98, 1.8, 0, 'crateWood', true);
      this._addCrate(32, -98.2, 1.5, 0, 'crateMetal', true);
      this._addCrate(30.1, -98.1, 1.3, 1.8, 'crateMetal', false);
      this._addCrate(58, -98, 1.6, 0, 'crateWood', true);
      this._addBarrel(54, -88, 'barrelRust');
      this._addBarrel(55, -89, 'barrelRed');
      this._addBarrel(-8, -100, 'barrelRust');
      this._addBarrel(-7.1, -100.6, 'barrelRust');

      // गलियारे की रोशनी
      this._addLampPost(19.4, -62.8, 0xffcf9a, 0.7, 36);
      this._addLampPost(-36, -48, 0xbcd0ff, 0.5, 34);
    }


    /* ============================================================
       हेलीपैड (38, 36) + निकास का हरा निशान
       ============================================================ */
    _buildHelipad() {
      const m = this.mat;
      const HX = ATE.CONFIG.HELIPAD.x, HZ = ATE.CONFIG.HELIPAD.z;

      // ठोस गोल प्लेटफ़ॉर्म
      this.rawMesh(new THREE.CylinderGeometry(8.5, 8.75, 0.14, 40), m.pad, HX, 0.07, HZ, { solid: false, cast: false });

      // पेंट की हुई निशानियाँ (H, घेरे, डैश)
      const markTex = canvasTexture(512, 512, function (g, w, h) {
        g.clearRect(0, 0, w, h);
        const cx = w / 2, cy = h / 2;
        g.strokeStyle = 'rgba(238, 226, 184, 0.92)';
        g.lineWidth = 14;
        g.beginPath(); g.arc(cx, cy, 226, 0, Math.PI * 2); g.stroke();
        g.strokeStyle = 'rgba(255, 196, 61, 0.88)';
        g.lineWidth = 10;
        g.setLineDash([30, 22]);
        g.beginPath(); g.arc(cx, cy, 190, 0, Math.PI * 2); g.stroke();
        g.setLineDash([]);
        g.fillStyle = 'rgba(240, 231, 196, 0.95)';
        g.font = '900 235px Arial, sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText('H', cx, cy + 10);
        // किनारे की लकीरें
        g.strokeStyle = 'rgba(238, 226, 184, 0.75)';
        g.lineWidth = 9;
        for (let i = 0; i < 4; i++) {
          const a = i * Math.PI / 2 + Math.PI / 4;
          g.beginPath();
          g.moveTo(cx + Math.cos(a) * 196, cy + Math.sin(a) * 196);
          g.lineTo(cx + Math.cos(a) * 226, cy + Math.sin(a) * 226);
          g.stroke();
        }
      });
      const mark = new THREE.Mesh(
        new THREE.CircleGeometry(8.2, 56),
        new THREE.MeshBasicMaterial({
          map: markTex, transparent: true, depthWrite: false,
          polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
        })
      );
      mark.rotation.x = -Math.PI / 2;
      mark.position.set(HX, 0.145, HZ);
      this.scene.add(mark);

      // किनारे की रोशनियाँ
      this.padLights = [];
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const lx = HX + Math.cos(a) * 8.35, lz = HZ + Math.sin(a) * 8.35;
        const mat = new THREE.MeshBasicMaterial({ color: (i % 3 === 0) ? 0x7dff9a : 0x355e3f });
        this.rawMesh(new THREE.BoxGeometry(0.36, 0.2, 0.36), mat, lx, 0.2, lz, { solid: false, cast: false });
        this.rawMesh(new THREE.CylinderGeometry(0.16, 0.22, 0.12, 6), m.metalDark, lx, 0.2, lz, { solid: false, cast: false });
        this.padLights.push(mat);
      }

      // हवा का झंडा (windsock) — हेलीपैड के उत्तर-पूर्व में
      const wx = 46.5, wz = 42;
      this.rawMesh(new THREE.CylinderGeometry(0.09, 0.13, 5.4, 6), m.pole, wx, 2.7, wz, { solid: true });
      this.box(0.5, 0.12, 0.5, wx, 0.06, wz, m.concreteDark, { solid: false });
      const sock = this.rawMesh(
        new THREE.CylinderGeometry(0.15, 0.42, 1.9, 8, 1, true),
        new THREE.MeshLambertMaterial({ color: 0xd9651e, side: THREE.DoubleSide }),
        wx + 1.15, 5.05, wz, { rz: -Math.PI / 2, solid: false }
      );
      this.windsock = sock;
      this.addCollider(wx, wz, 0.4, 0.4, 0, 5.4);

      // चारों तरफ की लालटेन (हल्की रोशनी)
      const padLight = new THREE.PointLight(0x8cffb0, 0.55, 26, 2);
      padLight.position.set(HX, 4.0, HZ);
      this.scene.add(padLight);
      this.padBaseLight = padLight;

      /* ---------- निकास का हरा निशान (सिर्फ escape में दिखेगा) ---------- */
      this.extraction = { pos: new THREE.Vector3(HX, 0, HZ), radius: ATE.CONFIG.EXTRACTION_RADIUS };
      const g = new THREE.Group();
      g.position.set(HX, 0.18, HZ);

      const ringMat = new THREE.MeshBasicMaterial({ color: 0x5cff7e, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false });
      const ring = new THREE.Mesh(new THREE.RingGeometry(4.7, 5.2, 48), ringMat);
      ring.rotation.x = -Math.PI / 2;
      g.add(ring);
      this.extractionRing = ring;

      const ring2Mat = new THREE.MeshBasicMaterial({ color: 0x5cff7e, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false });
      const ring2 = new THREE.Mesh(new THREE.RingGeometry(2.3, 2.55, 36), ring2Mat);
      ring2.rotation.x = -Math.PI / 2;
      g.add(ring2);
      this.extractionRing2 = ring2;

      const beamMat = new THREE.MeshBasicMaterial({
        color: 0x55ff7a, transparent: true, opacity: 0.16, depthWrite: false,
        blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false
      });
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.05, 28, 14, 1, true), beamMat);
      beam.position.y = 14;
      g.add(beam);
      this.extractionBeam = beam;
      this.extractionBeamMat = beamMat;

      // छोटा हरा धुआँ-खंभा
      const flareMat = new THREE.MeshBasicMaterial({ color: 0x9dffaa });
      const flare = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.72, 8), flareMat);
      flare.position.set(4.15, 0.36, 2.0);
      g.add(flare);
      const flare2 = flare.clone();
      flare2.position.set(-4.15, 0.36, -2.0);
      g.add(flare2);
      this.extractionFlares = [flare, flare2];

      const light = new THREE.PointLight(0x55ff7a, 0, 26, 2);
      light.position.set(0, 2.6, 0);
      g.add(light);

      g.visible = false;
      this.scene.add(g);
      this.extractionGroup = g;
      this.extractionLight = light;
      this.extractionActive = false;
    }

    setExtractionActive(on) {
      this.extractionActive = !!on;
      this.extractionGroup.visible = !!on;
      this.extractionLight.intensity = on ? 1.4 : 0;
    }

    /* ============================================================
       हेलीकॉप्टर (लो-पॉली, प्रोसीजरल) — हेलीपैड पर आकर उतरता है
       ============================================================ */
    _buildHelicopter() {
      const m = this.mat;
      const g = new THREE.Group();
      const self = this;

      const part = function (geom, mat, x, y, z, rx, ry, rz) {
        const mesh = new THREE.Mesh(geom, mat);
        mesh.position.set(x || 0, y || 0, z || 0);
        if (rx) mesh.rotation.x = rx;
        if (ry) mesh.rotation.y = ry;
        if (rz) mesh.rotation.z = rz;
        mesh.castShadow = true; mesh.receiveShadow = true;
        g.add(mesh);
        return mesh;
      };
      const withEdges = function (mesh) {
        const e = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry), self.edgeMat);
        mesh.add(e);
        return mesh;
      };

      // स्किड (लैंडिंग स्की)
      const skidGeom = new THREE.CylinderGeometry(0.095, 0.095, 4.9, 7);
      part(skidGeom, m.heliMetal, -1.2, 0.16, 0.1, Math.PI / 2, 0, 0);
      part(skidGeom, m.heliMetal, 1.2, 0.16, 0.1, Math.PI / 2, 0, 0);
      // स्किड के आगे-पीछे मुड़े सिरे
      part(new THREE.CylinderGeometry(0.095, 0.07, 0.85, 6), m.heliMetal, -1.2, 0.36, 2.62, Math.PI / 2 - 0.45, 0, 0);
      part(new THREE.CylinderGeometry(0.095, 0.07, 0.85, 6), m.heliMetal, 1.2, 0.36, 2.62, Math.PI / 2 - 0.45, 0, 0);
      // स्किड स्ट्रट
      const strutGeom = new THREE.BoxGeometry(0.1, 1.12, 0.15);
      for (let sx = -1; sx <= 1; sx += 2) {
        for (let sz = -1; sz <= 1; sz += 2) {
          part(strutGeom, m.heliMetal, sx * 1.03, 0.66, sz * 1.15, 0, 0, sx * 0.34);
        }
      }

      // मुख्य केबिन
      withEdges(part(new THREE.BoxGeometry(2.2, 1.85, 4.4), m.heliBody, 0, 1.95, -0.1));
      // नाक
      part(new THREE.BoxGeometry(1.86, 1.35, 1.4), m.heliBody, 0, 1.82, 2.28, 0.1, 0, 0);
      // पेटी
      part(new THREE.BoxGeometry(1.62, 0.5, 3.5), m.heliDark, 0, 1.02, 0.1);
      // इंजन हाउसिंग
      withEdges(part(new THREE.BoxGeometry(1.45, 0.62, 2.1), m.heliDark, 0, 3.0, -1.05));
      // विंडशील्ड और खिड़कियाँ
      part(new THREE.BoxGeometry(1.66, 0.86, 0.12), m.heliGlass, 0, 2.3, 2.76, -0.36, 0, 0);
      part(new THREE.BoxGeometry(1.05, 0.66, 0.1), m.heliGlass, -0.46, 2.04, 2.94, 0.12, 0, 0);
      part(new THREE.BoxGeometry(1.05, 0.66, 0.1), m.heliGlass, 0.46, 2.04, 2.94, 0.12, 0, 0);
      for (let sx = -1; sx <= 1; sx += 2) {
        part(new THREE.BoxGeometry(0.07, 0.7, 1.15), m.heliGlass, sx * 1.11, 2.22, 0.95);
        part(new THREE.BoxGeometry(0.07, 0.7, 1.25), m.heliGlass, sx * 1.11, 2.22, -0.68);
        // रंगीन पट्टी
        part(new THREE.BoxGeometry(0.045, 0.24, 3.5), m.heliAccent, sx * 1.125, 1.42, -0.05);
        // केबिन की खिड़कियों के बीच का खंभा
        part(new THREE.BoxGeometry(0.1, 1.02, 0.16), m.heliDark, sx * 1.115, 2.16, 0.16);
      }
      // केबिन की छत की पट्टी
      part(new THREE.BoxGeometry(2.24, 0.14, 2.5), m.heliDark, 0, 2.92, -0.35);

      // पूँछ का बूम
      part(new THREE.CylinderGeometry(0.44, 0.24, 4.9, 7), m.heliBody, 0, 2.28, -4.35, Math.PI / 2, 0, 0);
      // पूँछ की फिन
      part(new THREE.BoxGeometry(0.17, 1.75, 0.95), m.heliDark, 0, 3.2, -6.55, -0.18, 0, 0);
      part(new THREE.BoxGeometry(0.15, 0.75, 0.8), m.heliDark, 0, 1.68, -6.55, 0.2, 0, 0);
      // स्टेबलाइज़र
      part(new THREE.BoxGeometry(2.75, 0.11, 0.78), m.heliBody, 0, 2.36, -5.72);
      part(new THREE.BoxGeometry(2.85, 0.19, 0.16), m.heliAccent, 0, 2.36, -5.38);
      // टेल स्किड
      part(new THREE.BoxGeometry(0.1, 0.55, 0.1), m.heliMetal, 0, 1.05, -6.1);

      // मुख्य रोटर
      part(new THREE.CylinderGeometry(0.17, 0.22, 0.52, 8), m.heliMetal, 0, 3.58, 0.25);
      const rotor = new THREE.Group();
      rotor.position.set(0, 3.88, 0.25);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.24, 10), m.heliMetal);
      hub.castShadow = true;
      rotor.add(hub);
      const bladeGeom = new THREE.BoxGeometry(0.34, 0.055, 6.3);
      bladeGeom.translate(0, 0, 3.5);
      for (let i = 0; i < 4; i++) {
        const blade = new THREE.Mesh(bladeGeom, m.heliBlade);
        blade.rotation.y = i * Math.PI / 2;
        blade.castShadow = true;
        rotor.add(blade);
        const tip = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 0.34), m.heliAccent);
        tip.position.set(0, 0, 6.45);
        blade.add(tip);
      }
      g.add(rotor);
      this.heliRotor = rotor;

      // टेल रोटर
      const tailRotor = new THREE.Group();
      tailRotor.position.set(0.34, 3.18, -6.62);
      const tb1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.95, 0.17), m.heliBlade);
      const tb2 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.95, 0.17), m.heliBlade);
      tb2.rotation.x = Math.PI / 2;
      tb1.castShadow = true; tb2.castShadow = true;
      tailRotor.add(tb1); tailRotor.add(tb2);
      const thub = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.34, 8), m.heliMetal);
      thub.rotation.z = Math.PI / 2;
      tailRotor.add(thub);
      g.add(tailRotor);
      this.heliTail = tailRotor;

      // बत्तियाँ
      this.heliBeaconMat = new THREE.MeshBasicMaterial({ color: 0xff3a2a });
      part(new THREE.SphereGeometry(0.13, 8, 6), this.heliBeaconMat, 0, 4.1, -6.62);
      part(new THREE.SphereGeometry(0.11, 8, 6), this.heliBeaconMat, 0, 0.82, -0.7);
      this.heliNavLeftMat = new THREE.MeshBasicMaterial({ color: 0xff3a2a });
      this.heliNavRightMat = new THREE.MeshBasicMaterial({ color: 0x4dff7a });
      this.heliTailWhiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      part(new THREE.SphereGeometry(0.11, 8, 6), this.heliNavLeftMat, -1.28, 2.28, 0.1);
      part(new THREE.SphereGeometry(0.11, 8, 6), this.heliNavRightMat, 1.28, 2.28, 0.1);
      part(new THREE.SphereGeometry(0.1, 8, 6), this.heliTailWhiteMat, 0, 2.42, -6.98);

      // नाक के नीचे सर्चलाइट
      part(new THREE.BoxGeometry(0.34, 0.22, 0.28), m.heliMetal, 0, 1.12, 2.86);
      part(new THREE.BoxGeometry(0.24, 0.16, 0.06), m.lamp, 0, 1.12, 3.02);

      g.position.set(ATE.CONFIG.HELIPAD.x, 0.08, ATE.CONFIG.HELIPAD.z);
      g.rotation.y = Math.PI;
      g.visible = false;
      this.scene.add(g);
      this.heli = g;
      this.heliState = 'inactive';   // inactive | arriving | landed | departing | gone
      this.heliT = 0;
      this.heliArriveDur = ATE.CONFIG.HELI_ARRIVE_TIME || 5.5;
      this.heliHomeY = 0.08;
    }

    setHeliActive(on) {
      if (!this.heli) return;
      if (on) {
        this.heli.visible = true;
        if (this.heliState === 'inactive' || this.heliState === 'gone') {
          this.heliState = 'landed';
          this.heliT = 0;
          this.heli.position.set(ATE.CONFIG.HELIPAD.x, this.heliHomeY, ATE.CONFIG.HELIPAD.z);
          this.heli.rotation.set(0, Math.PI, 0);
        }
      } else {
        this.heli.visible = false;
        this.heliState = 'inactive';
        this.heliT = 0;
      }
    }

    startHeliArrival() {
      if (!this.heli) return;
      this.heliState = 'arriving';
      this.heliT = 0;
      this.heli.visible = true;
      this.heli.position.set(ATE.CONFIG.HELIPAD.x, 26, 178);
      this.heli.rotation.set(0, Math.PI, 0);
    }

    heliDepart() {
      if (!this.heli) return;
      if (this.heliState !== 'landed') {
        this.heli.position.set(ATE.CONFIG.HELIPAD.x, this.heliHomeY, ATE.CONFIG.HELIPAD.z);
        this.heli.rotation.set(0, Math.PI, 0);
      }
      this.heliState = 'departing';
      this.heliT = 0;
      this.heli.visible = true;
    }

    _updateHeli(dt) {
      const h = this.heli;
      if (!h) return;
      const st = this.heliState;
      if (st === 'inactive' || st === 'gone') return;
      this.heliT += dt;
      const padX = ATE.CONFIG.HELIPAD.x, padZ = ATE.CONFIG.HELIPAD.z;

      // रोटर की घूम
      const spin = (st === 'landed') ? 8.5 : 34;
      if (this.heliRotor) this.heliRotor.rotation.y += dt * spin;
      if (this.heliTail) this.heliTail.rotation.x += dt * spin * 1.65;

      // बत्तियाँ
      const rate = (st === 'landed') ? 4.5 : 8.5;
      const blink = Math.sin(this.time * rate) > 0.15;
      if (this.heliBeaconMat) this.heliBeaconMat.color.setHex(blink ? 0xff3a2a : 0x3a0a08);
      const strobe = Math.sin(this.time * 13.0) > 0.82;
      if (this.heliTailWhiteMat) this.heliTailWhiteMat.color.setHex(strobe ? 0xffffff : 0x555555);
      if (this.heliNavLeftMat) this.heliNavLeftMat.color.setHex(0xff3a2a);
      if (this.heliNavRightMat) this.heliNavRightMat.color.setHex(0x4dff7a);

      if (st === 'arriving') {
        const k = Math.min(1, this.heliT / this.heliArriveDur);
        const e = 1 - Math.pow(1 - k, 3);
        h.position.set(padX, 26 + (this.heliHomeY - 26) * e, 178 + (padZ - 178) * e);
        h.rotation.set(-(1 - e) * 0.10, Math.PI, Math.sin(this.time * 1.4 + k * 5) * 0.02 * (1 - k * 0.5));
        if (k >= 1) {
          this.heliState = 'landed';
          this.heliT = 0;
          h.position.set(padX, this.heliHomeY, padZ);
          h.rotation.set(0, Math.PI, 0);
        }
      } else if (st === 'landed') {
        h.position.set(padX, this.heliHomeY + Math.sin(this.time * 1.7) * 0.012, padZ);
        h.rotation.set(0, Math.PI, 0);
      } else if (st === 'departing') {
        const t = this.heliT;
        const liftDur = 1.35, flyDur = 5.4;
        if (t < liftDur) {
          const k = t / liftDur;
          const e = k * k * (3 - 2 * k);
          h.position.set(padX, this.heliHomeY + e * 7.4, padZ);
          h.rotation.set(-e * 0.08, Math.PI - e * 0.22, e * 0.05);
        } else {
          const k = Math.min(1, (t - liftDur) / flyDur);
          const e = k * k * (3 - 2 * k);
          const x0 = padX, y0 = this.heliHomeY + 7.4, z0 = padZ;
          const cx = 58, cy = 15, cz = 24;
          const x1 = 122, y1 = 38, z1 = -20;
          const u = 1 - e;
          h.position.x = u * u * x0 + 2 * u * e * cx + e * e * x1;
          h.position.y = u * u * y0 + 2 * u * e * cy + e * e * y1;
          h.position.z = u * u * z0 + 2 * u * e * cz + e * e * z1;
          const turn = Math.min(1, e * 1.9);
          const yaw = Math.PI - (Math.PI - 2.16) * (turn * turn * (3 - 2 * turn));
          h.rotation.set(-0.14 * Math.min(1, e * 2.4), yaw, 0.15 * Math.sin(Math.min(1, e * 1.8) * Math.PI));
          if (k >= 1) {
            this.heliState = 'gone';
            h.visible = false;
          }
        }
      }
    }


    /* ============================================================
       अम्मो और मेडकिट — जंगल, शेड, आँगन, अभिलेख भवन और गलियारे में
       ============================================================ */
    _buildPickups() {
      const ammoTex = labelTexture('AMMO', '#2c4d2a', '#e9e4c9');
      const medTex = labelTexture('MEDIC', '#e6e2d5', '#b5271c');

      this._addPickup('ammo', -47.0, 63.2, ammoTex);      // जंगल कैंप
      this._addPickup('med', -44.0, 34.8, medTex);        // पगडंडी का काँटा
      this._addPickup('ammo', -64.0, -29.4, ammoTex);     // आपूर्ति शेड
      this._addPickup('med', 20.0, 22.5, medTex);         // गेट के बाहर
      this._addPickup('ammo', 7.4, -68.0, ammoTex);       // भीतरी गलियारा
      this._addPickup('med', 28.8, -74.6, medTex);        // अभिलेख भवन
    }

    _addPickup(type, x, z, tex) {
      const m = this.mat;
      const g = new THREE.Group();
      g.position.set(x, 0.2, z);
      const isAmmo = type === 'ammo';
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(isAmmo ? 0.95 : 0.75, isAmmo ? 0.62 : 0.52, isAmmo ? 0.72 : 0.52),
        isAmmo ? m.ammoBody : m.medBody
      );
      body.castShadow = true;
      g.add(body);

      const matLabel = new THREE.MeshBasicMaterial({ map: tex });
      const lw = isAmmo ? 0.86 : 0.66, lh = isAmmo ? 0.44 : 0.38;
      const front = new THREE.Mesh(new THREE.PlaneGeometry(lw, lh), matLabel);
      front.position.set(0, 0, (isAmmo ? 0.72 : 0.52) / 2 + 0.01);
      g.add(front);
      const back = front.clone();
      back.rotation.y = Math.PI;
      back.position.z = -front.position.z;
      g.add(back);

      if (!isAmmo) {
        const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.1, 0.02), new THREE.MeshBasicMaterial({ color: 0xc22a1d }));
        c1.position.set(0, 0.1, (isAmmo ? 0.72 : 0.52) / 2 + 0.025);
        g.add(c1);
        const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.34, 0.02), new THREE.MeshBasicMaterial({ color: 0xc22a1d }));
        c2.position.copy(c1.position);
        g.add(c2);
      }
      const halo = new THREE.Mesh(
        new THREE.RingGeometry(0.75, 0.9, 20),
        new THREE.MeshBasicMaterial({
          color: isAmmo ? 0x7dff7a : 0xff8a72, transparent: true, opacity: 0.55,
          side: THREE.DoubleSide, depthWrite: false
        })
      );
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = -0.17;
      g.add(halo);

      this.scene.add(g);
      this.pickups.push({
        type: type, mesh: g, pos: new THREE.Vector3(x, 0, z), radius: 2.2,
        taken: false, baseY: 0.25, phase: Math.random() * 6.28,
        ammo: { pistol: 24, rifle: 40 }, heal: 45,
        label: isAmmo ? 'अम्मो' : 'मेडकिट'
      });
    }

    /* ============================================================
       दुश्मनों की शुरुआती जगहें (18) — जंगल से लेकर नियंत्रण कक्ष तक
       ============================================================ */
    _buildEnemySpawns() {
      const PI = Math.PI;
      this.enemySpawns = [
        /* ---------- जंगल (3) ---------- */
        // कैंप का पहरेदार — अलाव की तरफ पीठ करके? (बगल से देखता है)
        { type: 'guard', x: -50, z: 62, rotY: -1.04, wp: null },
        // कैंप के चारों ओर गश्त (तंबू और अलाव से बचकर)
        { type: 'guard', x: -52, z: 73, rotY: 1.62, wp: [[-52, 73], [-41, 72.5], [-39, 64], [-41.5, 58.8], [-54, 60.3], [-59, 63], [-59.5, 69]] },
        // पगडंडी पर गश्ती — काँटे से लेकर आगे तक, वापस उसी रास्ते
        { type: 'guard', x: -62, z: 46, rotY: 2.16, wp: [[-62, 46], [-44, 34], [-36, 20], [-22, 14], [-36, 20], [-44, 34]] },

        /* ---------- गेट के बाहर (1) ---------- */
        { type: 'guard', x: -10, z: 15, rotY: PI / 2, wp: [[-10, 15], [18, 15], [18, 22], [-10, 22]] },

        /* ---------- आँगन और भीतरी द्वार (7) ---------- */
        { type: 'guard', x: 4.8, z: 4.6, rotY: -PI / 2, wp: null },
        { type: 'guard', x: -7, z: -1, rotY: PI / 2, wp: [[-7, -1], [7, -1], [7, -11], [-7, -11]] },
        { type: 'guard', x: 14, z: -7, rotY: PI, wp: [[14, -7], [14, -26.4], [-12, -26.4], [-12, -14], [-2, -12], [8, -10]] },
        { type: 'guard', x: 43.5, z: -17.5, rotY: -1.40, wp: null },
        { type: 'guard', x: -44, z: 3, rotY: PI / 2, wp: [[-44, 3], [-33, 3], [-33, -14], [-44, -14], [-56, -14], [-64, -14], [-70, -4], [-64, 2], [-52, 4]] },
        { type: 'guard', x: 11, z: -38.8, rotY: 0, wp: null },
        { type: 'guard', x: -56, z: -26.5, rotY: PI / 2, wp: null },

        /* ---------- भीतरी आँगन (2) ---------- */
        { type: 'guard', x: -2, z: -41.5, rotY: PI / 2, wp: [[-2, -41.5], [18, -41.5], [18, -54.7], [-2, -54.7]] },
        { type: 'guard', x: 24, z: -44, rotY: PI / 2, wp: [[24, -44], [48, -44], [56, -44], [56, -52], [24, -52]] },

        /* ---------- अभिलेख भवन (2) ---------- */
        { type: 'guard', x: 33, z: -62, rotY: PI / 2, wp: [[33, -62], [43, -62], [43, -74], [33, -74]] },
        { type: 'guard', x: 46.8, z: -71.2, rotY: -0.588, wp: null },

        /* ---------- मुख्यालय / नियंत्रण कक्ष (2) ---------- */
        { type: 'guard', x: -13, z: -70, rotY: PI, wp: [[-13, -70], [-13, -90], [-7, -90], [-7, -70]] },
        { type: 'officer', x: -25.5, z: -84.2, rotY: 0.98, wp: null },

        /* ---------- टावर पर निशानेबाज़ (1) ---------- */
        { type: 'sniper', x: 58, z: -8, y: this.sniperY, rotY: -1.302, wp: null }
      ];
    }

    /* ============================================================
       टकराव: गोल खिलाड़ी बनाम AABB
       ============================================================ */
    resolve(pos, radius, feetY) {
      const fy = feetY || 0;
      const list = this.colliders;
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (!c.active) continue;
        if (c.maxY < fy + 0.25) continue;
        if (c.minY > fy + 1.75) continue;
        const cx = Math.max(c.minX, Math.min(pos.x, c.maxX));
        const cz = Math.max(c.minZ, Math.min(pos.z, c.maxZ));
        let dx = pos.x - cx;
        let dz = pos.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 < radius * radius) {
          if (d2 > 1e-9) {
            const d = Math.sqrt(d2);
            const push = (radius - d) / d;
            pos.x += dx * push;
            pos.z += dz * push;
          } else {
            const dl = pos.x - c.minX, dr = c.maxX - pos.x;
            const dn = pos.z - c.minZ, df = c.maxZ - pos.z;
            const mn = Math.min(dl, dr, dn, df);
            if (mn === dl) pos.x = c.minX - radius;
            else if (mn === dr) pos.x = c.maxX + radius;
            else if (mn === dn) pos.z = c.minZ - radius;
            else pos.z = c.maxZ + radius;
          }
        }
      }
      return pos;
    }

    /* ---------- दृष्टि रेखा (LOS) ---------- */
    hasLineOfSight(from, to) {
      const dir = new THREE.Vector3().subVectors(to, from);
      const dist = dir.length();
      if (dist < 0.01) return true;
      dir.divideScalar(dist);
      this.raycaster.set(from, dir);
      this.raycaster.far = dist;
      const hits = this.raycaster.intersectObjects(this.solidMeshes, false);
      return !(hits.length > 0 && hits[0].distance < dist - 0.3);
    }

    /* ---------- गोली के लिए रे-कास्ट ---------- */
    raycast(origin, dir, far, extraMeshes) {
      this.raycaster.set(origin, dir);
      this.raycaster.far = far;
      const objects = extraMeshes && extraMeshes.length ? this.solidMeshes.concat(extraMeshes) : this.solidMeshes;
      return this.raycaster.intersectObjects(objects, false);
    }

    /* ============================================================
       हर फ्रेम का अपडेट
       ============================================================ */
    update(dt) {
      this.time += dt;

      // फाटक खिसकना
      const gate = this.gate;
      if (gate.open) {
        if (gate.progress < 1) gate.progress = Math.min(1, gate.progress + dt / 1.35);
        const e = 1 - Math.pow(1 - gate.progress, 3);
        gate.doors[0].position.x = -(2.75 + e * 5.45);
        gate.doors[1].position.x = (2.75 + e * 5.45);
      } else {
        gate.doors[0].position.x = -2.75;
        gate.doors[1].position.x = 2.75;
      }

      // झंडा लहराना
      if (this.flag) {
        this.flag.rotation.y = Math.sin(this.time * 2.3) * 0.22 + 0.25;
        this.flag.rotation.z = Math.sin(this.time * 3.1) * 0.04;
      }

      // अलाव की लपटें
      if (this.campFlame) {
        const fl = 0.5 + 0.5 * Math.sin(this.time * 11.0) * Math.sin(this.time * 7.3 + 1.2);
        this.campFlame.scale.set(0.85 + 0.35 * fl, 0.8 + 0.55 * fl, 0.85 + 0.35 * fl);
        this.campFlame.rotation.y = this.time * 2.1;
        if (this.campLight) this.campLight.intensity = 0.85 + 0.55 * fl;
      }

      // दस्तावेज़ हिलते-दमकते रहें
      for (let i = 0; i < this.documents.length; i++) {
        const d = this.documents[i];
        if (d.collected) continue;
        d.mesh.position.y = d.baseY + Math.sin(this.time * 2.3 + d.phase) * 0.045;
        d.mesh.rotation.y = Math.sin(this.time * 0.9 + d.phase) * 0.14;
        const k = 0.5 + 0.5 * Math.sin(this.time * 3.4 + d.phase);
        d.haloMat.opacity = 0.38 + 0.34 * k;
        d.halo.scale.setScalar(1 + 0.08 * Math.sin(this.time * 3.4 + d.phase));
      }

      // pickups हिलते-डुलते रहें
      for (let i = 0; i < this.pickups.length; i++) {
        const p = this.pickups[i];
        if (p.taken) continue;
        p.mesh.position.y = p.baseY + Math.sin(this.time * 2.2 + p.phase) * 0.06;
        p.mesh.rotation.y += dt * 0.9;
      }

      // रेडियो मास्ट की लाल बत्ती
      if (this.mastBeaconMat) {
        const on = Math.sin(this.time * 3.4) > 0.1;
        this.mastBeaconMat.color.setHex(on ? 0xff3a2a : 0x3a0a08);
        if (this.mastLight) this.mastLight.intensity = on ? 0.6 : 0.08;
      }

      // हेलीपैड की रोशनियाँ
      if (this.padLights) {
        for (let i = 0; i < this.padLights.length; i++) {
          let on;
          if (this.extractionActive) on = Math.sin(this.time * 6.0 - i * 0.7) > -0.35;
          else on = (i % 3 === 0);
          this.padLights[i].color.setHex(on ? ((i % 3 === 0) ? 0x7dff9a : 0x52b96a) : 0x223d2b);
        }
      }
      if (this.windsock) {
        this.windsock.rotation.y = Math.sin(this.time * 0.9) * 0.18;
        this.windsock.rotation.x = Math.sin(this.time * 1.3 + 1.0) * 0.06;
      }

      // extraction की चमक
      if (this.extractionActive) {
        const k = 0.5 + 0.5 * Math.sin(this.time * 6);
        this.extractionRing.material.opacity = 0.55 + 0.35 * k;
        this.extractionRing.scale.setScalar(1 + 0.04 * Math.sin(this.time * 3));
        if (this.extractionRing2) {
          this.extractionRing2.material.opacity = 0.42 + 0.3 * (1 - k);
          this.extractionRing2.scale.setScalar(1 + 0.08 * Math.sin(this.time * 4 + 1.2));
        }
        this.extractionBeam.material.opacity = 0.12 + 0.08 * k;
        if (this.extractionFlares) {
          const fs = 1 + 0.22 * Math.sin(this.time * 11);
          this.extractionFlares[0].scale.set(1, fs, 1);
          this.extractionFlares[1].scale.set(1, 1.44 - (fs - 1), 1);
        }
      }

      // हेलीकॉप्टर
      this._updateHeli(dt);
    }
  }

  ATE.World = World;
})();
