/* ============================================================
   ATE — Attack To Enemy  |  effects.js
   गोलियों की ट्रेसर, धूल-चिंगारी, मज़ल फ्लैश और बड़ा धमाका।
   ============================================================ */
(function () {
  'use strict';
  const ATE = window.ATE;

  class Effects {
    constructor(scene, camera) {
      this.scene = scene;
      this.camera = camera;
      this.tracers = [];
      this.puffs = [];
      this.fireballs = [];
      this.rings = [];
      this.debris = [];
      this.lights = [];

      this.explosionTime = -1;
      this.flashAlpha = 0;
      this.shakeTime = 0;
      this.shakeDuration = 1;
      this.shakeStrength = 0;
    }

    /* ---------- ट्रेसर (गोली की लकीर) ---------- */
    tracer(from, to, color) {
      const geom = new THREE.BufferGeometry().setFromPoints([from.clone(), to.clone()]);
      const mat = new THREE.LineBasicMaterial({
        color: color || 0xffe08a, transparent: true, opacity: 0.85, depthWrite: false
      });
      const line = new THREE.Line(geom, mat);
      line.frustumCulled = false;
      this.scene.add(line);
      this.tracers.push({ line: line, life: 0.075, max: 0.075 });
    }

    /* ---------- कणों का फूटना (Points) ---------- */
    _puff(pos, color, count, speed, life, size, gravity, opacity) {
      const positions = new Float32Array(count * 3);
      const velocities = [];
      for (let i = 0; i < count; i++) {
        positions[i * 3] = pos.x;
        positions[i * 3 + 1] = pos.y;
        positions[i * 3 + 2] = pos.z;
        const th = Math.random() * Math.PI * 2;
        const ph = Math.random() * Math.PI - Math.PI * 0.15;
        const sp = speed * (0.35 + Math.random() * 0.65);
        velocities.push(new THREE.Vector3(
          Math.cos(th) * Math.cos(ph) * sp,
          Math.sin(ph) * sp + speed * 0.25,
          Math.sin(th) * Math.cos(ph) * sp
        ));
      }
      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mat = new THREE.PointsMaterial({
        color: color, size: size, transparent: true, opacity: opacity == null ? 0.9 : opacity,
        depthWrite: false, sizeAttenuation: true
      });
      const pts = new THREE.Points(geom, mat);
      pts.frustumCulled = false;
      this.scene.add(pts);
      this.puffs.push({
        pts: pts, vel: velocities, age: 0, life: life, gravity: gravity == null ? -6 : gravity,
        baseOpacity: opacity == null ? 0.9 : opacity, baseSize: size
      });
    }

    impact(point, color) {
      this._puff(point, color || 0xcfc6b0, 6, 1.9, 0.36, 0.13, -5, 0.75);
    }

    hitSpark(point, killed) {
      this._puff(point, 0xff3b28, killed ? 10 : 7, 2.4, 0.3, 0.14, -5, 0.95);
      this._tempLight(point, 0xff6a3a, 1.3, 3.5, 0.07);
    }

    muzzleFlash(pos) {
      this._tempLight(pos, 0xffc066, 2.4, 9, 0.055);
    }

    _tempLight(pos, color, intensity, distance, life) {
      const l = new THREE.PointLight(color, intensity, distance, 2);
      l.position.copy(pos);
      this.scene.add(l);
      this.lights.push({ light: l, life: life, max: life, intensity: intensity });
    }

    /* ---------- बड़ा धमाका ---------- */
    explosion(center) {
      this.explosionTime = 0;
      this.shakeTime = 3.0;
      this.shakeDuration = 3.0;
      this.shakeStrength = 0.42;

      // मुख्य रोशनी
      const mainLight = new THREE.PointLight(0xffb15a, 9, 320, 2);
      mainLight.position.copy(center);
      this.scene.add(mainLight);
      this.lights.push({ light: mainLight, life: 2.8, max: 2.8, intensity: 9 });

      // आग के गोले
      const cols = [0xfff1b0, 0xffc14d, 0xff8a1e, 0xff5a12, 0xffa02e];
      for (let i = 0; i < 9; i++) {
        const geom = new THREE.IcosahedronGeometry(1, 1);
        const mat = new THREE.MeshBasicMaterial({
          color: cols[i % cols.length], transparent: true, opacity: 0.95,
          depthWrite: false, blending: THREE.AdditiveBlending, fog: false
        });
        const mesh = new THREE.Mesh(geom, mat);
        const ang = Math.random() * Math.PI * 2;
        const rad = Math.random() * 8;
        const base = new THREE.Vector3(
          center.x + Math.cos(ang) * rad,
          center.y + 1 + Math.random() * 9,
          center.z + Math.sin(ang) * rad * 0.7
        );
        mesh.position.copy(base);
        mesh.visible = false;
        this.scene.add(mesh);
        this.fireballs.push({
          mesh: mesh, base: base,
          delay: Math.random() * 0.22,
          life: 1.5 + Math.random() * 0.9,
          startScale: 1.5 + Math.random() * 1.5,
          endScale: 6 + Math.random() * 9
        });
      }

      // शॉकवेव रिंग
      const ringGeom = new THREE.RingGeometry(1, 1.22, 48);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xffd28a, transparent: true, opacity: 0.85, side: THREE.DoubleSide,
        depthWrite: false, blending: THREE.AdditiveBlending, fog: false
      });
      const ring = new THREE.Mesh(ringGeom, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(center.x, 0.45, center.z);
      this.scene.add(ring);
      this.rings.push({ mesh: ring, age: 0, life: 1.15, maxScale: 82 });

      // गिरने वाला मलबा
      const dcols = [0x5c5e56, 0x4a3b2c, 0x3a3d42, 0x6b5a40, 0x2e3230];
      for (let i = 0; i < 30; i++) {
        const s = 0.35 + Math.random() * 1.3;
        const g = new THREE.BoxGeometry(s, s * (0.5 + Math.random()), s);
        const m = new THREE.MeshLambertMaterial({ color: dcols[i % dcols.length] });
        const mesh = new THREE.Mesh(g, m);
        const ang = Math.random() * Math.PI * 2;
        const rad = Math.random() * 9;
        mesh.position.set(
          center.x + Math.cos(ang) * rad,
          1 + Math.random() * 8,
          center.z + Math.sin(ang) * rad * 0.7
        );
        mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
        this.scene.add(mesh);
        const hd = Math.random() * Math.PI * 2;
        const hs = 5 + Math.random() * 22;
        this.debris.push({
          mesh: mesh,
          vel: new THREE.Vector3(Math.cos(hd) * hs, 11 + Math.random() * 22, Math.sin(hd) * hs),
          spin: new THREE.Vector3((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9),
          life: 4.6
        });
      }

      // धुआँ और चिंगारियाँ
      this._puff(center, 0xffa63a, 70, 26, 2.3, 0.85, -3, 0.95);
      this._puff(center.clone().add(new THREE.Vector3(0, 5, 0)), 0xff7a20, 50, 15, 2.8, 1.15, 2, 0.85);
      this._puff(center.clone().add(new THREE.Vector3(0, 8, 0)), 0x555a5c, 60, 13, 4.2, 1.8, 1.8, 0.7);
      this._puff(center.clone().add(new THREE.Vector3(0, 2, 0)), 0xfff0b0, 40, 34, 1.2, 0.4, -9, 0.95);
    }

    /* ---------- हर फ्रेम ---------- */
    update(dt) {
      // ट्रेसर
      for (let i = this.tracers.length - 1; i >= 0; i--) {
        const t = this.tracers[i];
        t.life -= dt;
        t.line.material.opacity = Math.max(0, t.life / t.max) * 0.85;
        if (t.life <= 0) {
          this.scene.remove(t.line);
          t.line.geometry.dispose();
          t.line.material.dispose();
          this.tracers.splice(i, 1);
        }
      }

      // कण
      for (let i = this.puffs.length - 1; i >= 0; i--) {
        const p = this.puffs[i];
        p.age += dt;
        const posAttr = p.pts.geometry.attributes.position;
        const arr = posAttr.array;
        for (let j = 0; j < p.vel.length; j++) {
          const v = p.vel[j];
          v.y += p.gravity * dt;
          arr[j * 3] += v.x * dt;
          arr[j * 3 + 1] += v.y * dt;
          arr[j * 3 + 2] += v.z * dt;
        }
        posAttr.needsUpdate = true;
        const k = Math.min(1, p.age / p.life);
        p.pts.material.opacity = p.baseOpacity * (1 - k);
        p.pts.material.size = p.baseSize * (1 + k * 0.9);
        if (p.age >= p.life) {
          this.scene.remove(p.pts);
          p.pts.geometry.dispose();
          p.pts.material.dispose();
          this.puffs.splice(i, 1);
        }
      }

      // आग के गोले
      for (let i = this.fireballs.length - 1; i >= 0; i--) {
        const f = this.fireballs[i];
        f.delay -= dt;
        if (f.delay > 0) continue;
        f.mesh.visible = true;
        const t = (-f.delay) / f.life;
        const k = Math.min(1, t);
        const ease = 1 - Math.pow(1 - k, 3);
        const s = f.startScale + (f.endScale - f.startScale) * ease;
        f.mesh.scale.setScalar(s);
        f.mesh.position.y = f.base.y + k * 4;
        f.mesh.position.x = f.base.x + (f.base.x - f.mesh.position.x) * 0; // जगह स्थिर
        f.mesh.material.opacity = (1 - k) * (1 - k) * 0.95;
        f.mesh.rotation.y += dt * 0.6;
        if (k >= 1) {
          this.scene.remove(f.mesh);
          f.mesh.geometry.dispose();
          f.mesh.material.dispose();
          this.fireballs.splice(i, 1);
        }
      }

      // रिंग
      for (let i = this.rings.length - 1; i >= 0; i--) {
        const r = this.rings[i];
        r.age += dt;
        const k = Math.min(1, r.age / r.life);
        const ease = 1 - Math.pow(1 - k, 3);
        const s = 1 + (r.maxScale - 1) * ease;
        r.mesh.scale.set(s, s, s);
        r.mesh.material.opacity = (1 - k) * 0.85;
        if (k >= 1) {
          this.scene.remove(r.mesh);
          r.mesh.geometry.dispose();
          r.mesh.material.dispose();
          this.rings.splice(i, 1);
        }
      }

      // मलबा
      for (let i = this.debris.length - 1; i >= 0; i--) {
        const d = this.debris[i];
        d.life -= dt;
        d.vel.y -= 22 * dt;
        d.mesh.position.x += d.vel.x * dt;
        d.mesh.position.y += d.vel.y * dt;
        d.mesh.position.z += d.vel.z * dt;
        d.mesh.rotation.x += d.spin.x * dt;
        d.mesh.rotation.y += d.spin.y * dt;
        d.mesh.rotation.z += d.spin.z * dt;
        if (d.mesh.position.y < 0.25 && d.vel.y < 0) {
          d.mesh.position.y = 0.25;
          d.vel.y = -d.vel.y * 0.32;
          d.vel.x *= 0.55;
          d.vel.z *= 0.55;
          d.spin.multiplyScalar(0.5);
        }
        if (d.life <= 0) {
          this.scene.remove(d.mesh);
          d.mesh.geometry.dispose();
          d.mesh.material.dispose();
          this.debris.splice(i, 1);
        }
      }

      // अस्थायी रोशनियाँ
      for (let i = this.lights.length - 1; i >= 0; i--) {
        const l = this.lights[i];
        l.life -= dt;
        const k = Math.max(0, l.life / l.max);
        l.light.intensity = l.intensity * k;
        if (l.life <= 0) {
          this.scene.remove(l.light);
          this.lights.splice(i, 1);
        }
      }

      // धमाके की चमक (HUD overlay के लिए)
      if (this.explosionTime >= 0) {
        this.explosionTime += dt;
        const t = this.explosionTime;
        if (t < 0.16) this.flashAlpha = 0.96;
        else if (t < 1.5) {
          const k = (t - 0.16) / 1.34;
          this.flashAlpha = 0.96 * (1 - k) * (1 - k);
        } else this.flashAlpha = 0;
      } else {
        this.flashAlpha = 0;
      }

      // कैमरा शेक
      if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - dt);
    }

    getShake() {
      if (this.shakeTime <= 0) return null;
      const k = this.shakeTime / this.shakeDuration;
      return this.shakeStrength * k;
    }

    clearAll() {
      // restart पर सीन से सारे अस्थायी असर हटाना
      const lists = [this.tracers, this.puffs, this.fireballs, this.rings, this.debris, this.lights];
      for (const list of lists) {
        for (const item of list) {
          const obj = item.line || item.pts || item.mesh || item.light;
          if (obj && obj.parent) obj.parent.remove(obj);
        }
        list.length = 0;
      }
      this.explosionTime = -1;
      this.flashAlpha = 0;
      this.shakeTime = 0;
    }
  }

  ATE.Effects = Effects;
})();
