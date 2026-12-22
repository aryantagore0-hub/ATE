/* ============================================================
   ATE — Attack To Enemy  |  c4.js
   नियंत्रण कक्ष के बम चार्ज (E दबाकर रखो), टाइमर, और चेन धमाके।
   ============================================================ */
(function () {
  'use strict';
  const ATE = window.ATE;

  class C4System {
    constructor(game) {
      this.game = game;
      this.targets = game.world.targets;
      this.plantedCount = 0;

      this.timer = 0;
      this.active = false;      // टाइमर चालू है?
      this.exploded = false;

      this.holdProgress = 0;
      this.holdTarget = null;
      this.holding = false;
      this.beepTimer = 0;
      this.blinkTime = 0;

      this.devices = [];
      this.pendingBlasts = [];  // बाद में फटने वाले दूसरे धमाके
    }

    nearestTarget() {
      const p = this.game.player.pos;
      let best = null, bestD = Infinity;
      for (let i = 0; i < this.targets.length; i++) {
        const t = this.targets[i];
        if (t.planted) continue;
        const d = Math.hypot(p.x - t.pos.x, p.z - t.pos.z);
        if (d < t.radius && d < bestD) {
          bestD = d;
          best = t;
        }
      }
      return best;
    }

    /* LED, बमों की बत्तियाँ और बाद वाले धमाके — कटसीन में भी चलते रहते हैं */
    updateEffects(dt) {
      const game = this.game;
      this.blinkTime += dt;
      const fast = this.active && this.timer < 15;
      const rate = this.active ? (fast ? 16 : 8) : 4;
      const on = (Math.sin(this.blinkTime * rate) > 0);
      for (let i = 0; i < this.devices.length; i++) {
        this.devices[i].ledMat.color.setHex(on ? 0xff2a1a : 0x4a0b08);
      }

      // बाद वाले धमाके
      for (let i = this.pendingBlasts.length - 1; i >= 0; i--) {
        const b = this.pendingBlasts[i];
        b.delay -= dt;
        if (b.delay <= 0) {
          this.pendingBlasts.splice(i, 1);
          const c = b.center;
          game.effects.explosion(new THREE.Vector3(c[0], 3, c[1]));
          if (game.audio.explosionSecondary) game.audio.explosionSecondary();
          else game.audio.explosion();
        }
      }
    }

    update(dt, input) {
      const game = this.game;

      this.updateEffects(dt);

      if (game.state !== 'playing') {
        this.holdProgress = 0;
        this.holding = false;
        return;
      }

      // टाइमर
      if (this.active && !this.exploded) {
        this.timer -= dt;
        if (this.timer <= 0) {
          this.timer = 0;
          this.explode();
          return;
        }
      }

      // बम सिर्फ तब सक्रिय हो सकते हैं जब तीनों दस्तावेज़ मिल चुके हों
      const t = (game.phase === 'control' && !this.active && !this.exploded) ? this.nearestTarget() : null;
      this.holdTarget = t;

      if (t && input.keys['KeyE'] && game.player.alive) {
        this.holding = true;
        this.holdProgress += dt;
        this.beepTimer -= dt;
        if (this.beepTimer <= 0) {
          this.beepTimer = 0.38;
          game.audio.c4Beep();
        }
        if (this.holdProgress >= ATE.CONFIG.PLANT_TIME) {
          this.holdProgress = 0;
          this.holding = false;
          this.plant(t);
        }
      } else {
        this.holding = false;
        this.holdProgress = Math.max(0, this.holdProgress - dt * 2.6);
        this.beepTimer = 0;
      }
    }

    plant(t) {
      const game = this.game;
      t.planted = true;
      this.plantedCount++;
      this._addDevice(t);
      game.onC4Planted(t, this.plantedCount);
      if (this.plantedCount >= this.targets.length) {
        this.startTimer();
      }
    }

    _addDevice(t) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.52, 0.32, 0.2),
        new THREE.MeshLambertMaterial({ color: 0x8f8350, emissive: 0x1a1708 })
      );
      body.position.set(t.pos.x, t.pos.y, t.pos.z + 0.08);
      body.castShadow = true;
      g.add(body);

      const pack = new THREE.Mesh(
        new THREE.BoxGeometry(0.34, 0.22, 0.05),
        new THREE.MeshLambertMaterial({ color: 0x25282b })
      );
      pack.position.set(-0.04, -0.02, 0.11);
      body.add(pack);

      const ledMat = new THREE.MeshBasicMaterial({ color: 0xff2a1a });
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.03), ledMat);
      led.position.set(0.16, 0.08, 0.115);
      body.add(led);

      const keypad = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.11, 0.03),
        new THREE.MeshBasicMaterial({ color: 0x9fbf7a })
      );
      keypad.position.set(0.13, -0.06, 0.105);
      body.add(keypad);

      this.game.scene.add(g);
      this.devices.push({ group: g, ledMat: ledMat });
    }

    startTimer() {
      if (this.active || this.exploded) return;
      this.active = true;
      this.timer = ATE.CONFIG.C4_TIME;
      this.game.onC4TimerStart();
    }

    /* मुख्य धमाका + दो चेन धमाके */
    explode() {
      if (this.exploded) return;
      this.exploded = true;
      this.active = false;
      const game = this.game;
      const centers = ATE.CONFIG.BLAST_CENTERS;
      game.audio.alarmStop();

      // बाद वाले धमाके कतार में
      this.pendingBlasts = [];
      if (centers[1]) this.pendingBlasts.push({ center: centers[1], delay: 0.5 });
      if (centers[2]) this.pendingBlasts.push({ center: centers[2], delay: 1.05 });

      const first = centers[0];
      game.audio.explosion();
      game.effects.explosion(new THREE.Vector3(first[0], 3, first[1]));
      game.onExplosion();
    }
  }

  ATE.C4System = C4System;
})();
