/* ============================================================
   ATE — Attack To Enemy  |  models.js  (v3)
   प्रोसीजरल 3D सैनिक — असली रिग (कंधे/कोहनी/कूल्हे/घुटने/सिर),
   दोनों हाथों का IK (बंदूक हमेशा पकड़ में), चलना/दौड़ना/निशाना/
   फ़ायर/दुबकना/घुटने टेकना/गिरना — सब कोड से, कोई बाहरी फ़ाइल नहीं।
   ============================================================ */
(function () {
  'use strict';
  const ATE = window.ATE;

  /* ---------- ज्योमेट्री कैश (एक ही आकार बार-बार) ---------- */
  const G = {};
  function boxGeo(w, h, d) {
    const k = 'b' + w + ',' + h + ',' + d;
    return G[k] || (G[k] = new THREE.BoxGeometry(w, h, d));
  }
  function cylGeo(rt, rb, h, seg) {
    const k = 'c' + rt + ',' + rb + ',' + h + ',' + (seg || 8);
    return G[k] || (G[k] = new THREE.CylinderGeometry(rt, rb, h, seg || 8));
  }
  function sphGeo(r, ws, hs) {
    const k = 's' + r + ',' + (ws || 8) + ',' + (hs || 6);
    return G[k] || (G[k] = new THREE.SphereGeometry(r, ws || 8, hs || 6));
  }
  function coneGeo(r, h, seg) {
    const k = 'k' + r + ',' + h + ',' + (seg || 6);
    return G[k] || (G[k] = new THREE.ConeGeometry(r, h, seg || 6));
  }
  function mat(color, emissive) {
    return new THREE.MeshLambertMaterial({ color: color, emissive: emissive || 0x000000 });
  }
  function shade(hex, f) {
    const c = new THREE.Color(hex);
    c.r = Math.min(1, c.r * f); c.g = Math.min(1, c.g * f); c.b = Math.min(1, c.b * f);
    return c.getHex();
  }

  /* ---------- छोटा मेश हेल्पर ---------- */
  function put(parent, geom, material, x, y, z, part) {
    const m = new THREE.Mesh(geom, material);
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = true;
    m.receiveShadow = true;
    if (part) { m.userData.hitPart = part; }
    parent.add(m);
    return m;
  }

  /* ============================================================
     तीसरे व्यक्ति (दुश्मन/कमांडर/प्लेयर) की राइफल — नली +Z की तरफ
     ============================================================ */
  function buildRifleMesh(mats, kind) {
    const g = new THREE.Group();
    const metal = mats.metal, dark = mats.metalDark || mats.metal, wood = mats.wood || mats.metalDark || mats.metal;
    const sniper = kind === 'sniper';
    const P = function (w, h, d, x, y, z, m, part) { return put(g, boxGeo(w, h, d), m, x, y, z, part); };

    P(0.062, 0.088, 0.34, 0, 0.0, 0.0, metal, 'body');                 // रिसीवर
    P(0.05, 0.03, 0.3, 0, 0.055, 0.02, dark);                           // ढक्कन / रेल
    P(0.058, 0.07, 0.26, 0, -0.005, 0.31, wood, 'body');                // हाथ वाला हिस्सा
    P(0.034, 0.026, 0.26, 0, 0.05, 0.31, dark);                         // गैस ट्यूब
    const bl = sniper ? 0.5 : 0.34;
    const barrel = put(g, cylGeo(0.015, 0.017, bl, 6), dark, 0, 0.012, 0.43 + bl / 2 - 0.1, 'body');
    barrel.rotation.x = Math.PI / 2;
    if (sniper) {
      // स्कोप + लंबी नली + मज़ल ब्रेक
      const sc = put(g, cylGeo(0.036, 0.036, 0.26, 8), dark, 0, 0.115, 0.05, null);
      sc.rotation.x = Math.PI / 2;
      const sl = put(g, cylGeo(0.042, 0.042, 0.035, 8), metal, 0, 0.115, 0.19, null);
      sl.rotation.x = Math.PI / 2;
      P(0.02, 0.05, 0.03, 0, 0.075, 0.14, metal);
      P(0.02, 0.05, 0.03, 0, 0.075, -0.03, metal);
      P(0.05, 0.02, 0.04, 0.03, 0.06, 0.05, metal);                     // बोल्ट हैंडल
      const mb = put(g, cylGeo(0.028, 0.028, 0.09, 6), dark, 0, 0.012, 0.82, null);
      mb.rotation.x = Math.PI / 2;
    } else {
      P(0.03, 0.07, 0.03, 0, 0.075, 0.5, dark);                         // अगला निशाना
    }
    // मैगज़ीन (टेढ़ी)
    P(0.05, 0.12, 0.085, 0, -0.095, 0.05, dark, 'body');
    P(0.048, 0.12, 0.08, 0, -0.185, 0.085, dark, 'body');
    // पिस्तौल ग्रिप
    P(0.048, 0.13, 0.06, 0, -0.095, -0.115, dark);
    // स्टॉक
    P(0.05, 0.1, 0.24, 0, -0.02, -0.29, wood, 'body');
    P(0.056, 0.125, 0.035, 0, -0.03, -0.42, dark, 'body');
    return g;
  }

  /* ============================================================
     सैनिक का मॉडल
     opts: { uniform, dark, vest, helmet, skin, pack, scarf, variant, weapon }
     variant: guard | officer | commander | operator | sniper
     ============================================================ */
  const LIMB1 = 0.34;   // कंधे → कोहनी
  const LIMB2 = 0.33;   // कोहनी → दस्ताना

  function createSoldier(opts) {
    opts = opts || {};
    const variant = opts.variant || 'guard';
    const col = {
      uniform: opts.uniform != null ? opts.uniform : 0x56603a,
      dark: opts.dark != null ? opts.dark : 0x2c3322,
      vest: opts.vest != null ? opts.vest : 0x39432a,
      helmet: opts.helmet != null ? opts.helmet : 0x333b27,
      skin: opts.skin != null ? opts.skin : 0xc2946e
    };
    col.pouch = opts.pouch != null ? opts.pouch : shade(col.vest, 0.82);
    col.strap = opts.strap != null ? opts.strap : shade(col.dark, 0.82);
    col.pack = opts.pack != null ? opts.pack : shade(col.vest, 1.08);
    col.boot = opts.boot != null ? opts.boot : 0x181a17;
    col.scarf = opts.scarf != null ? opts.scarf : 0x8c8266;

    const mats = {
      uniform: mat(col.uniform, 0x050604),
      dark: mat(col.dark, 0x030403),
      vest: mat(col.vest, 0x040503),
      helmet: mat(col.helmet, 0x040503),
      skin: mat(col.skin, 0x0b0705),
      pack: mat(col.pack, 0x040503),
      pouch: mat(col.pouch, 0x030402),
      strap: mat(col.strap, 0x020302),
      boot: mat(col.boot, 0x020202),
      metal: mat(0x2a2f35, 0x06080a),
      metalDark: mat(0x1a1d21, 0x030405),
      wood: mat(0x5c4326, 0x0b0704),
      lens: new THREE.MeshPhongMaterial({ color: 0x243c4a, emissive: 0x0b1820, specular: 0x9fc4e0, shininess: 90 }),
      buckle: mat(0x9a9272, 0x1c1a12),
      scarf: mat(col.scarf, 0x0c0b08)
    };

    const group = new THREE.Group();
    const hips = new THREE.Group();
    group.add(hips);

    /* ---------- पैर ---------- */
    function buildLeg(side) {
      const leg = new THREE.Group();
      leg.position.set(0.115 * side, 0.99, 0);
      hips.add(leg);
      put(leg, boxGeo(0.178, 0.5, 0.2), mats.dark, 0, -0.25, 0, 'body');          // जाँघ
      put(leg, boxGeo(0.188, 0.115, 0.15), mats.pouch, 0, -0.135, 0.075, null);   // थाई पाउच
      put(leg, boxGeo(0.192, 0.03, 0.155), mats.strap, 0, -0.075, 0.075, null);   // पट्टी
      put(leg, sphGeo(0.078, 6, 5), mats.vest, 0, -0.47, 0.085, null);            // घुटने का पैड
      const shin = new THREE.Group();
      shin.position.set(0, -0.48, 0);
      leg.add(shin);
      put(shin, boxGeo(0.152, 0.44, 0.172), mats.dark, 0, -0.22, 0, 'body');      // पिंडली
      put(shin, boxGeo(0.168, 0.2, 0.188), mats.boot, 0, -0.36, 0.006, null);     // बूट ऊपरी भाग
      put(shin, boxGeo(0.17, 0.115, 0.31), mats.boot, 0, -0.452, 0.055, 'body');  // बूट
      put(shin, boxGeo(0.175, 0.035, 0.315), mats.metalDark, 0, -0.5, 0.055, null); // तला
      return { leg: leg, shin: shin };
    }
    const L = buildLeg(1), R = buildLeg(-1);

    /* ---------- धड़ ---------- */
    const torso = new THREE.Group();
    torso.position.set(0, 0.99, 0);
    hips.add(torso);
    put(torso, boxGeo(0.37, 0.2, 0.255), mats.dark, 0, 0.03, 0, 'body');          // कूल्हे
    put(torso, boxGeo(0.395, 0.065, 0.275), mats.strap, 0, 0.1, 0, null);         // बेल्ट
    put(torso, boxGeo(0.07, 0.055, 0.022), mats.buckle, 0, 0.1, 0.142, null);     // बकल
    put(torso, boxGeo(0.085, 0.11, 0.05), mats.pouch, -0.19, 0.07, 0.02, null);   // बेल्ट पाउच
    put(torso, boxGeo(0.085, 0.11, 0.05), mats.pouch, 0.19, 0.07, 0.02, null);
    put(torso, boxGeo(0.36, 0.2, 0.235), mats.uniform, 0, 0.2, 0, 'body');        // पेट
    put(torso, boxGeo(0.45, 0.34, 0.275), mats.uniform, 0, 0.4, 0, 'body');       // सीना
    put(torso, boxGeo(0.492, 0.36, 0.32), mats.vest, 0, 0.4, 0.008, 'body');      // टैक्टिकल वेस्ट
    put(torso, boxGeo(0.5, 0.045, 0.33), mats.strap, 0, 0.565, 0.005, null);      // वेस्ट की ऊपरी किनारी
    // सामने के पाउच + फ्लैप
    for (let i = -1; i <= 1; i++) {
      put(torso, boxGeo(0.115, 0.155, 0.065), mats.pouch, i * 0.15, 0.33, 0.192, null);
      put(torso, boxGeo(0.12, 0.045, 0.072), mats.strap, i * 0.15, 0.4, 0.193, null);
      put(torso, boxGeo(0.022, 0.022, 0.076), mats.buckle, i * 0.15, 0.375, 0.195, null);
    }
    put(torso, boxGeo(0.14, 0.09, 0.05), mats.pouch, 0, 0.49, 0.188, null);       // चेस्ट पाउच
    // कंधे की पट्टियाँ
    put(torso, boxGeo(0.085, 0.05, 0.35), mats.vest, -0.17, 0.585, 0.0, null);
    put(torso, boxGeo(0.085, 0.05, 0.35), mats.vest, 0.17, 0.585, 0.0, null);
    // साइड पाउच
    put(torso, boxGeo(0.075, 0.15, 0.15), mats.pouch, -0.276, 0.3, 0.01, null);
    put(torso, boxGeo(0.075, 0.15, 0.15), mats.pouch, 0.276, 0.3, 0.01, null);
    // बैकपैक + बेडरोल + एंटीना
    put(torso, boxGeo(0.36, 0.4, 0.15), mats.pack, 0, 0.38, -0.22, 'body');
    const roll = put(torso, cylGeo(0.078, 0.078, 0.42, 8), mats.pouch, 0, 0.64, -0.225, null);
    roll.rotation.z = Math.PI / 2;
    put(torso, boxGeo(0.09, 0.06, 0.13), mats.strap, 0.13, 0.6, -0.22, null);
    put(torso, boxGeo(0.02, 0.3, 0.02), mats.metal, -0.15, 0.82, -0.26, null);    // एंटीना
    // वेस्ट पर रेडियो
    put(torso, boxGeo(0.062, 0.135, 0.045), mats.strap, 0.19, 0.5, 0.172, null);
    put(torso, boxGeo(0.014, 0.17, 0.014), mats.metal, 0.205, 0.65, 0.168, null);

    /* ---------- बाज़ू ---------- */
    function buildArm(side) {
      const arm = new THREE.Group();
      arm.position.set(0.31 * side, 0.46, 0);
      torso.add(arm);
      put(arm, boxGeo(0.185, 0.135, 0.22), mats.vest, 0.01 * side, 0.005, 0, 'body');          // कंधे का पैड
      put(arm, boxGeo(0.195, 0.035, 0.23), mats.strap, 0.012 * side, -0.055, 0, null);
      put(arm, boxGeo(0.148, 0.34, 0.162), mats.uniform, 0.008 * side, -0.185, 0, 'body');      // बाँह
      put(arm, boxGeo(0.155, 0.045, 0.169), mats.dark, 0.008 * side, -0.295, 0, null);         // बाँह की पट्टी
      const elbow = new THREE.Group();
      elbow.position.set(0.008 * side, -LIMB1, 0);
      arm.add(elbow);
      put(elbow, sphGeo(0.072, 6, 5), mats.vest, 0, 0.0, -0.035, null);                        // कोहनी का पैड
      put(elbow, boxGeo(0.127, 0.27, 0.142), mats.uniform, 0, -0.135, 0, 'body');              // अग्रबाहु
      put(elbow, boxGeo(0.138, 0.055, 0.152), mats.strap, 0, -0.24, 0, null);                  // कफ़
      put(elbow, boxGeo(0.118, 0.05, 0.135), mats.buckle, 0, -0.275, 0.0, null);               // घड़ी/बकल
      put(elbow, boxGeo(0.132, 0.12, 0.152), mats.dark, 0, -0.32, 0.0, 'body');                // दस्ताना
      return { arm: arm, elbow: elbow };
    }
    const AL = buildArm(1), AR = buildArm(-1);

    /* ---------- गर्दन + सिर ---------- */
    put(torso, cylGeo(0.063, 0.072, 0.11, 8), mats.skin, 0, 0.56, 0, null);
    const head = new THREE.Group();
    head.position.set(0, 0.575, 0);
    torso.add(head);
    put(head, boxGeo(0.235, 0.27, 0.245), mats.skin, 0, 0.15, 0.015, 'head');      // चेहरा
    put(head, boxGeo(0.245, 0.13, 0.255), mats.dark, 0, 0.075, 0.02, 'head');      // बालाक्लावा
    put(head, boxGeo(0.25, 0.062, 0.05), mats.strap, 0, 0.2, 0.128, null);         // गॉगल्स फ्रेम
    put(head, boxGeo(0.088, 0.046, 0.022), mats.lens, -0.058, 0.2, 0.156, null);   // लेंस
    put(head, boxGeo(0.088, 0.046, 0.022), mats.lens, 0.058, 0.2, 0.156, null);
    put(head, boxGeo(0.03, 0.06, 0.03), mats.skin, 0, 0.15, 0.148, null);          // नाक
    put(head, boxGeo(0.03, 0.085, 0.035), mats.skin, -0.13, 0.15, 0.005, null);    // कान
    put(head, boxGeo(0.03, 0.085, 0.035), mats.skin, 0.13, 0.15, 0.005, null);

    if (variant === 'officer' || variant === 'commander') {
      // अफ़सर की टोपी (पीक कैप)
      const cap = put(head, cylGeo(0.168, 0.178, 0.105, 10), mats.helmet, 0, 0.305, -0.005, 'head');
      cap.scale.z = 1.05;
      const brim = put(head, boxGeo(0.235, 0.022, 0.145), mats.dark, 0, 0.262, 0.165, null);
      brim.rotation.x = 0.16;
      put(head, boxGeo(0.245, 0.036, 0.255), mats.strap, 0, 0.262, 0.0, null);      // टोपी की पट्टी
      put(head, boxGeo(0.07, 0.055, 0.022), mats.buckle, 0, 0.332, 0.168, null);    // बैज
    } else {
      // हेलमेट
      const helm = put(head, sphGeo(0.17, 10, 7), mats.helmet, 0, 0.22, -0.008, 'head');
      helm.scale.set(1.0, 0.82, 1.07);
      const rim = put(head, cylGeo(0.176, 0.184, 0.05, 10), mats.strap, 0, 0.185, -0.008, null);
      rim.scale.z = 1.07;
      put(head, boxGeo(0.07, 0.055, 0.045), mats.metalDark, 0, 0.29, 0.155, null);  // NVG माउंट
      put(head, boxGeo(0.032, 0.04, 0.15), mats.strap, -0.168, 0.24, 0.0, null);    // साइड रेल
      put(head, boxGeo(0.032, 0.04, 0.15), mats.strap, 0.168, 0.24, 0.0, null);
      put(head, boxGeo(0.02, 0.11, 0.02), mats.strap, -0.118, 0.12, 0.075, null);   // चिन स्ट्रैप
      put(head, boxGeo(0.02, 0.11, 0.02), mats.strap, 0.118, 0.12, 0.075, null);
    }
    if (variant === 'operator' || variant === 'commander') {
      // गले में स्कार्फ़/शेमाग
      const sc = put(torso, cylGeo(0.135, 0.185, 0.14, 8), mats.scarf, 0, 0.535, 0.012, null);
      sc.scale.z = 0.95;
      put(torso, boxGeo(0.1, 0.14, 0.04), mats.scarf, -0.09, 0.46, 0.175, null);
    }

    /* ---------- हथियार ---------- */
    const weapon = new THREE.Group();
    weapon.position.set(-0.13, 0.24, 0.12);
    torso.add(weapon);
    const rifle = buildRifleMesh(mats, variant === 'sniper' ? 'sniper' : 'rifle');
    weapon.add(rifle);

    const rig = {
      group: group, hips: hips, torso: torso, head: head,
      legL: L.leg, legR: R.leg, shinL: L.shin, shinR: R.shin,
      armL: AL.arm, armR: AR.arm, elbowL: AL.elbow, elbowR: AR.elbow,
      weapon: weapon
    };

    // हिट-सर्फ़ेस इकट्ठा करो (userData.hitPart वाले मेश)
    const hitMeshes = [];
    group.traverse(function (o) {
      if (o.isMesh && o.userData.hitPart) hitMeshes.push(o);
    });

    return {
      group: group, hips: hips, rig: rig, materials: mats, hitMeshes: hitMeshes,
      variant: variant, time: Math.random() * 10, seed: Math.random() * 20,
      pose: { aim: 0, crouch: 0, kneel: variant === 'sniper' ? 1 : 0, move: 0, fire: 0, flinch: 0, phase: Math.random() * 6 }
    };
  }

  /* ============================================================
     दो-हड्डी का IK — कंधे से दस्ताना लक्ष्य तक
     ============================================================ */
  const _S = new THREE.Vector3(), _T = new THREE.Vector3(), _u = new THREE.Vector3(), _v = new THREE.Vector3();
  const _E = new THREE.Vector3(), _d = new THREE.Vector3(), _p = new THREE.Vector3();
  const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _DOWN = new THREE.Vector3(0, -1, 0);

  function solveArm(arm, elbow, targetWorld, poleDir) {
    arm.getWorldPosition(_S);
    _T.copy(targetWorld).sub(_S);
    let d = _T.length();
    if (d < 1e-4) return;
    _u.copy(_T).divideScalar(d);
    const minD = Math.abs(LIMB1 - LIMB2) + 0.01;
    const maxD = LIMB1 + LIMB2 - 0.008;
    d = Math.max(minD, Math.min(maxD, d));
    const cosA = (LIMB1 * LIMB1 + d * d - LIMB2 * LIMB2) / (2 * LIMB1 * d);
    const A = Math.acos(Math.max(-1, Math.min(1, cosA)));
    // कोहनी की दिशा — ध्रुव (pole) की तरफ
    _v.copy(poleDir).addScaledVector(_u, -poleDir.dot(_u));
    if (_v.lengthSq() < 1e-6) _v.set(0, -1, 0).addScaledVector(_u, _u.y);
    _v.normalize();
    _E.copy(_S).addScaledVector(_u, Math.cos(A) * LIMB1).addScaledVector(_v, Math.sin(A) * LIMB1);

    // ऊपरी बाँह
    _d.copy(_E).sub(_S).normalize();
    arm.parent.getWorldQuaternion(_q1);          // parent (torso) का world quat
    _q2.copy(_q1).invert();
    _d.applyQuaternion(_q2);
    arm.quaternion.setFromUnitVectors(_DOWN, _d);

    // अग्रबाहु
    _T.copy(_S).addScaledVector(_u, d);          // clamp हुआ लक्ष्य
    _d.copy(_T).sub(_E).normalize();
    _q2.copy(_q1).multiply(arm.quaternion);      // arm का world quat
    _q2.invert();
    _d.applyQuaternion(_q2);
    elbow.quaternion.setFromUnitVectors(_DOWN, _d);
  }

  const GRIP_ANCHOR = new THREE.Vector3(0, -0.11, -0.1);
  const FORE_ANCHOR = new THREE.Vector3(0, -0.02, 0.21);
  const _target = new THREE.Vector3(), _pole = new THREE.Vector3(), _torsoQ = new THREE.Quaternion();
  const _qLimpL = new THREE.Quaternion().setFromEuler(new THREE.Euler(-2.2, 0.3, 0.9));
  const _qLimpR = new THREE.Quaternion().setFromEuler(new THREE.Euler(-2.0, -0.3, -1.0));
  const _qId = new THREE.Quaternion();

  function lp(a, b, t) { return a + (b - a) * t; }

  /* ============================================================
     एनिमेशन — हर फ्रेम
     p = { moving, speed, aiming, firing(0..1), crouch, kneel, scan,
           dead, deadT, flinch, pitch }
     ============================================================ */
  function updateSoldier(model, dt, p) {
    p = p || {};
    dt = dt || 0;
    const rig = model.rig, pose = model.pose;
    model.time += dt;
    const t = model.time;
    const kk = function (cur, tgt, rate) { return cur + (tgt - cur) * Math.min(1, dt * rate); };

    if (p.dead) {
      const dk = Math.min(1, (p.deadT || 0) * 3.2);
      rig.armL.quaternion.slerp(_qLimpL, Math.min(1, dk * 0.5));
      rig.armR.quaternion.slerp(_qLimpR, Math.min(1, dk * 0.5));
      rig.elbowL.quaternion.slerp(_qId, Math.min(1, dk * 0.4));
      rig.elbowR.quaternion.slerp(_qId, Math.min(1, dk * 0.4));
      rig.legL.rotation.x = lp(rig.legL.rotation.x, -0.4, Math.min(1, dt * 6));
      rig.legR.rotation.x = lp(rig.legR.rotation.x, 0.22, Math.min(1, dt * 6));
      rig.shinL.rotation.x = lp(rig.shinL.rotation.x, 0.95, Math.min(1, dt * 6));
      rig.shinR.rotation.x = lp(rig.shinR.rotation.x, 0.5, Math.min(1, dt * 6));
      rig.torso.rotation.x = lp(rig.torso.rotation.x, -0.08, Math.min(1, dt * 5));
      rig.head.rotation.x = lp(rig.head.rotation.x, 0.3, Math.min(1, dt * 5));
      rig.weapon.position.y = lp(rig.weapon.position.y, 0.14, Math.min(1, dt * 4));
      return;
    }

    const aiming = !!p.aiming;
    const crouch = !!p.crouch;
    const kneeling = !!p.kneel;
    const moving = !!p.moving;

    pose.aim = kk(pose.aim, aiming ? 1 : 0, aiming ? 9 : 6);
    pose.crouch = kk(pose.crouch, crouch ? 1 : 0, 8);
    pose.kneel = kk(pose.kneel, kneeling ? 1 : 0, 7);
    pose.move = kk(pose.move, moving ? 1 : 0, 8);
    pose.fire = kk(pose.fire, p.firing || 0, 18);
    pose.flinch = p.flinch ? 1 : kk(pose.flinch, 0, 7);

    const speed = p.speed || 0;
    if (moving) pose.phase += dt * (2.5 + speed * 2.05);
    const ph = pose.phase, mb = pose.move, c = pose.crouch, kn = pose.kneel, a = pose.aim, f = pose.fire;
    const sw = Math.sin(ph), cw = Math.cos(ph);
    const fast = speed > 4 ? 1 : 0;

    /* ---------- पैर ---------- */
    const amp = (0.62 + fast * 0.14) * mb * (1 - c * 0.3);
    let legLx = -sw * amp, legRx = sw * amp;
    let shinLx = 0.06 * mb + Math.max(0, Math.sin(ph + 0.85)) * (1.15 + fast * 0.25) * mb;
    let shinRx = 0.06 * mb + Math.max(0, Math.sin(ph + Math.PI + 0.85)) * (1.15 + fast * 0.25) * mb;
    if (c > 0.01) {
      legLx = lp(legLx, -1.1 - sw * amp * 0.35, c);
      legRx = lp(legRx, -1.1 + sw * amp * 0.35, c);
      shinLx = lp(shinLx, 1.84 + Math.max(0, Math.sin(ph + 0.85)) * 0.22 * mb, c);
      shinRx = lp(shinRx, 1.84 + Math.max(0, Math.sin(ph + Math.PI + 0.85)) * 0.22 * mb, c);
    }
    if (kn > 0.01) {
      legLx = lp(legLx, -1.3, kn);
      shinLx = lp(shinLx, 1.92, kn);
      legRx = lp(legRx, 0.34, kn);
      shinRx = lp(shinRx, 1.95, kn);
    }
    rig.legL.rotation.x = legLx; rig.legL.rotation.z = 0.045 + c * 0.09 + kn * 0.08;
    rig.legR.rotation.x = legRx; rig.legR.rotation.z = -0.045 - c * 0.09 - kn * 0.08;
    rig.shinL.rotation.x = shinLx; rig.shinR.rotation.x = shinRx;
    rig.legL.rotation.y = 0.06; rig.legR.rotation.y = -0.06;

    /* ---------- कूल्हे ---------- */
    const stance = c + kn;
    rig.hips.position.y = -stance * 0.355 + Math.sin(ph * 2) * 0.024 * mb * (1 - Math.min(1, stance) * 0.6);
    rig.hips.position.x = Math.sin(ph) * 0.012 * mb;
    rig.hips.rotation.z = sw * 0.035 * mb * (1 - a * 0.5);

    /* ---------- धड़ ---------- */
    const lean = 0.045 + c * 0.15 + kn * 0.1 + mb * (fast ? 0.1 : 0.045) * (1 - a * 0.45) + a * 0.02;
    rig.torso.rotation.x = lean - pose.flinch * 0.24 - f * 0.018 + Math.sin(t * 1.5) * 0.008;
    rig.torso.rotation.y = sw * 0.1 * mb * (1 - a * 0.65) - a * 0.16;
    rig.torso.rotation.z = -sw * 0.028 * mb * (1 - a * 0.6) + pose.flinch * 0.06;

    /* ---------- सिर ---------- */
    const scan = p.scan ? Math.sin(t * 0.8 + model.seed) * (0.42 + 0.14 * Math.sin(t * 0.37 + 1.0)) : 0;
    const wantHeadY = scan * (1 - a) + (aiming ? 0.16 : 0);
    rig.head.rotation.y = kk(rig.head.rotation.y, wantHeadY, 7);
    rig.head.rotation.x = kk(rig.head.rotation.x, -lean * 0.55 + (p.pitch || 0) * 0.5 + Math.sin(t * 1.1) * 0.012, 9);

    /* ---------- बंदूक के बिना (कटसीन — खाली हाथ/जेस्चर) ---------- */
    if (p.holdWeapon === false) {
      rig.weapon.visible = false;
      rig.armL.rotation.set(0.05, 0, 0.07);
      rig.armR.rotation.set(0.05, 0, -0.07);
      rig.elbowL.rotation.set(-0.18, 0, 0);
      rig.elbowR.rotation.set(-0.18, 0, 0);
      return;
    }
    rig.weapon.visible = true;

    /* ---------- हथियार माउंट ---------- */
    const w = rig.weapon;
    w.position.set(
      lp(-0.13, -0.115, a),
      lp(0.24, 0.42, a) - c * 0.04 - kn * 0.02,
      lp(0.12, 0.155, a) - f * 0.06
    );
    w.rotation.set(
      lp(0.5, 0.0, a) - f * 0.075 + (1 - a) * mb * 0.05,
      lp(0.3, 0.02, a) + pose.flinch * 0.18,
      lp(0.05, 0.0, a)
    );

    /* ---------- हाथों का IK ---------- */
    model.group.updateMatrixWorld(true);
    rig.torso.getWorldQuaternion(_torsoQ);

    // दायाँ हाथ — ग्रिप पर
    w.localToWorld(_target.copy(GRIP_ANCHOR));
    _pole.set(-0.9, -0.55, -0.5).applyQuaternion(_torsoQ);
    solveArm(rig.armR, rig.elbowR, _target, _pole);
    // बायाँ हाथ — फोरग्रिप पर
    w.localToWorld(_target.copy(FORE_ANCHOR));
    _pole.set(0.9, -0.55, -0.45).applyQuaternion(_torsoQ);
    solveArm(rig.armL, rig.elbowL, _target, _pole);
  }

  ATE.Models = {
    createSoldier: createSoldier,
    updateSoldier: updateSoldier,
    buildRifleMesh: buildRifleMesh,
    shade: shade,
    put: put,
    mat: mat,
    boxGeo: boxGeo,
    cylGeo: cylGeo,
    sphGeo: sphGeo,
    coneGeo: coneGeo,
    LIMB1: LIMB1,
    LIMB2: LIMB2
  };
})();
