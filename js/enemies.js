/* ============================================================
   ATE — Attack To Enemy  |  enemies.js
   दुश्मन सैनिक: गश्त, देखना-सुनना, हमला और मौत।
   ============================================================ */
(function () {
  'use strict';
  const ATE = window.ATE;

  const TYPES = {
    guard: {
      hp: 60, speed: 2.4, damage: 8, fireCd: 1.3, accuracy: 0.52,
      vision: 28, fov: 0.35, range: 44,
      uniform: 0x56603a, dark: 0x2c3322, vest: 0x39432a, helmet: 0x333b27
    },
    armory: {
      hp: 70, speed: 2.2, damage: 9, fireCd: 1.2, accuracy: 0.55,
      vision: 26, fov: 0.35, range: 40,
      uniform: 0x4e5738, dark: 0x282e20, vest: 0x333b25, helmet: 0x2a3024
    },
    officer: {
      hp: 110, speed: 2.9, damage: 12, fireCd: 0.95, accuracy: 0.64,
      vision: 30, fov: 0.5, range: 46,
      uniform: 0x3c3f47, dark: 0x1e2026, vest: 0x26282e, helmet: 0x1b1c21, officer: true
    },
    sniper: {
      hp: 45, speed: 0, damage: 28, fireCd: 2.7, accuracy: 0.82,
      vision: 42, fov: 0.32, range: 85, static: true,
      uniform: 0x4a3c2c, dark: 0x251e17, vest: 0x32281c, helmet: 0x2c261c
    },
    reinforcement: {
      hp: 60, speed: 3.2, damage: 9, fireCd: 1.05, accuracy: 0.5,
      vision: 30, fov: 0.45, range: 44,
      uniform: 0x4c5636, dark: 0x252b1e, vest: 0x343c26, helmet: 0x2b3022
    }
  };

  function turnToward(cur, target, rate, dt) {
    let d = target - cur;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    const step = Math.min(Math.abs(d), rate * dt);
    return cur + Math.sign(d) * step;
  }

  class Enemy {
    constructor(mgr, def) {
      this.mgr = mgr;
      this.def = def;
      this.type = def.type;
      const T = TYPES[def.type] || TYPES.guard;
      this.T = T;

      this.hp = T.hp;
      this.maxHp = T.hp;
      this.alive = true;
      this.isStatic = !!T.static;

      this.pos = new THREE.Vector3(def.x, def.y || 0, def.z);
      this.baseY = def.y || 0;
      this.rotY = def.rotY || 0;
      this.baseRotY = this.rotY;

      this.wp = def.wp && def.wp.length > 1 ? def.wp.map(function (p) { return { x: p[0], z: p[1] }; }) : null;
      this.wpIndex = 0;
      this.waitTimer = 0;
      this.patrolHeading = this.rotY;

      this.state = this.wp ? 'patrol' : 'idle';
      this.alertPos = new THREE.Vector3(this.pos.x, 0, this.pos.z);
      this.alertTimer = 0;
      this.lastSeen = new THREE.Vector3(this.pos.x, 0, this.pos.z);
      this.alertedAllies = false;
      this.seesPlayer = false;

      this.fireTimer = 0.8 + Math.random() * 1.2;
      this.fireFlash = 0;
      this.flinch = 0;
      this.thinkTimer = Math.random() * 0.12;
      this.flashTimer = 0;
      this.deadTime = 0;
      this.deathDir = Math.random() < 0.5 ? 1 : -1;
      this.walkPhase = Math.random() * 6;
      this.time = Math.random() * 10;
      this.moving = false;

      this.meshes = [];
      this._buildMesh();
    }

    /* ---------- रिग वाला 3D सैनिक (सामने की तरफ +Z) ----------
       models.js से बनता है: हेलमेट, गॉगल्स, वेस्ट-पाउच, बैकपैक, हाथ-पैर
       अलग जोड़ों पर; बंदूक दोनों हाथों के IK से पकड़ी रहती है। */
    _buildMesh() {
      const T = this.T;
      const variant = T.officer ? 'officer' : (this.type === 'sniper' ? 'sniper' : 'guard');
      const model = ATE.Models.createSoldier({
        uniform: T.uniform, dark: T.dark, vest: T.vest, helmet: T.helmet,
        skin: 0xc2946e, variant: variant
      });
      const g = model.group;
      const self = this;
      this.model = model;
      this.mats = model.materials;
      this.meshes = [];
      for (let i = 0; i < model.hitMeshes.length; i++) {
        const mesh = model.hitMeshes[i];
        mesh.userData.enemy = self;
        mesh.userData.part = mesh.userData.hitPart === 'head' ? 'head' : 'body';
        self.meshes.push(mesh);
      }
      g.position.copy(this.pos);
      g.rotation.y = this.rotY;
      this.group = g;
      this.mgr.scene.add(g);
      ATE.Models.updateSoldier(model, 0.016, { kneel: this.type === 'sniper', scan: true });
    }

    forward() {
      return { x: Math.sin(this.rotY), z: Math.cos(this.rotY) };
    }

    /* ---------- क्या खिलाड़ी दिख रहा है? ---------- */
    canSeePlayer(game) {
      const p = game.player;
      if (!p.alive || p.hidden || game.state !== 'playing') return false;
      const ex = this.pos.x, ey = this.pos.y + 1.62, ez = this.pos.z;
      // दुबके हुए खिलाड़ी का निशाना नीचे होता है — रेत की बोरियों जैसे नीचे के कवर की आड़ बनती है
      const tx = p.pos.x, ty = p.pos.y + (p.crouching ? 0.78 : 1.25), tz = p.pos.z;
      const dx = tx - ex, dz = tz - ez;
      const dist = Math.hypot(dx, dz);
      // दुबककर चलने पर दुश्मन की नज़र की पहुँच 62% रह जाती है
      const range = this.T.vision * (this.state === 'combat' ? 1.15 : 1) * (p.crouching ? 0.62 : 1);
      if (dist > range) return false;
      if (Math.abs(ty - ey) > 10) return false;
      if (dist > 3.2) {
        const dot = (Math.sin(this.rotY) * dx + Math.cos(this.rotY) * dz) / (dist || 1);
        const limit = this.state === 'combat' ? -0.15 : (this.state === 'alert' ? 0.1 : this.T.fov);
        if (dot < limit) return false;
      }
      return game.world.hasLineOfSight(new THREE.Vector3(ex, ey, ez), new THREE.Vector3(tx, ty, tz));
    }

    /* ---------- गोली लगना ---------- */
    takeDamage(dmg, part, hitPoint, game) {
      if (!this.alive) return false;
      this.hp -= dmg;
      this.flinch = 0.26;
      this.flashTimer = 0.14;
      this.mats.uniform.emissive.setHex(0x7a1410);
      this.mats.dark.emissive.setHex(0x5a100c);
      this.mats.vest.emissive.setHex(0x7a1410);
      this.mats.helmet.emissive.setHex(0x7a1410);
      this.mats.skin.emissive.setHex(0x7a1410);

      if (this.state !== 'combat') {
        this.state = 'combat';
        this.lastSeen.copy(game.player.pos);
        this.alertTimer = 7;
        this.mgr.alertNear(this.pos, 15, game.player.pos, this, game);
      }
      if (this.hp <= 0) {
        this.die(game);
        return true;
      }
      return false;
    }

    die(game) {
      if (!this.alive) return;
      this.alive = false;
      this.state = 'dead';
      this.deadTime = 0;
      this.mgr.removeMeshes(this);
      this.mats.uniform.emissive.setHex(0x000000);
      this.mats.dark.emissive.setHex(0x000000);
      this.mats.vest.emissive.setHex(0x000000);
      this.mats.helmet.emissive.setHex(0x000000);
      this.mats.skin.emissive.setHex(0x000000);
      game.onEnemyKilled(this);
    }

    /* ---------- दुश्मन की गोली ---------- */
    _tryShoot(game, dist) {
      if (this.fireTimer > 0) return;
      const T = this.T;
      const p = game.player;
      this.fireTimer = T.fireCd * (0.82 + Math.random() * 0.42);
      this.fireFlash = 0.22;

      const f = this.forward();
      const from = new THREE.Vector3(
        this.pos.x + f.x * 0.82,
        this.pos.y + 1.3,
        this.pos.z + f.z * 0.82
      );
      const target = new THREE.Vector3(p.pos.x, p.pos.y + (p.crouching ? 0.86 : 1.25), p.pos.z);

      const movePenalty = (p.sprinting ? 0.76 : 1) * (p.moving ? 0.9 : 1);
      const crouchPenalty = p.crouching ? 0.8 : 1;
      const chance = T.accuracy * Math.max(0.3, 1 - dist / (T.range * 1.6)) * movePenalty * crouchPenalty;
      const hit = Math.random() < chance;

      if (hit) {
        game.effects.tracer(from, target, 0xffa25a);
        p.takeDamage(T.damage * (0.85 + Math.random() * 0.3), this);
      } else {
        const miss = target.clone().add(new THREE.Vector3(
          (Math.random() - 0.5) * 2.6,
          (Math.random() - 0.25) * 1.8,
          (Math.random() - 0.5) * 2.6
        ));
        game.effects.tracer(from, miss, 0xffa25a);
      }
      game.effects.muzzleFlash(from);
      game.audio.enemyGun(Math.max(0.15, 1 - dist / 68));
    }

    /* ---------- हर फ्रेम ---------- */
    update(dt, game) {
      this.time += dt;

      // चोट का लाल फ्लैश
      if (this.flashTimer > 0) {
        this.flashTimer -= dt;
        if (this.flashTimer <= 0) {
          this.mats.uniform.emissive.setHex(0x000000);
          this.mats.dark.emissive.setHex(0x000000);
          this.mats.vest.emissive.setHex(0x000000);
          this.mats.helmet.emissive.setHex(0x000000);
          this.mats.skin.emissive.setHex(0x000000);
        }
      }

      // मरा हुआ — गिरने का एनिमेशन
      if (!this.alive) {
        if (this.deadTime < 1.2) {
          this.deadTime += dt;
          const k = Math.min(1, this.deadTime / 0.55);
          const e = 1 - Math.pow(1 - k, 3);
          this.group.rotation.x = this.deathDir * e * 1.42;
          this.group.position.y = this.baseY + Math.sin(Math.min(1, this.deadTime / 0.55) * Math.PI) * 0.18;
        }
        if (this.model) ATE.Models.updateSoldier(this.model, dt, { dead: true, deadT: this.deadTime });
        return;
      }

      const player = game.player;
      if (this.fireTimer > 0) this.fireTimer -= dt;
      if (this.fireFlash > 0) this.fireFlash -= dt;
      if (this.flinch > 0) this.flinch -= dt;

      /* --- देखना/सुनना: हर 0.12 सेकंड में सोचो --- */
      this.thinkTimer -= dt;
      if (this.thinkTimer <= 0) {
        this.thinkTimer = 0.11 + Math.random() * 0.05;
        this.seesPlayer = this.canSeePlayer(game);
      }
      if (this.seesPlayer) {
        if (this.state !== 'combat') {
          this.state = 'combat';
          if (!this.alertedAllies) {
            this.alertedAllies = true;
            this.mgr.alertNear(this.pos, 16, player.pos, this, game);
          }
          game.onEnemySpotted(this);
        }
        this.lastSeen.copy(player.pos);
        this.alertTimer = 6.5;
      }

      let moved = false;
      const speed = this.T.speed;

      switch (this.state) {
        case 'idle': {
          this.rotY = this.baseRotY + Math.sin(this.time * 0.55) * 0.5;
          break;
        }

        case 'patrol': {
          if (!this.wp) { this.state = 'idle'; break; }
          if (this.waitTimer > 0) {
            this.waitTimer -= dt;
            this.rotY = this.patrolHeading + Math.sin(this.time * 1.1) * 0.5;
            break;
          }
          const tgt = this.wp[this.wpIndex];
          const dx = tgt.x - this.pos.x;
          const dz = tgt.z - this.pos.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.4) {
            this.wpIndex = (this.wpIndex + 1) % this.wp.length;
            this.waitTimer = 0.9 + Math.random() * 1.5;
            break;
          }
          const want = Math.atan2(dx, dz);
          this.rotY = turnToward(this.rotY, want, 4.5, dt);
          this.patrolHeading = Math.atan2(dx, dz);
          const step = Math.min(dist, speed * dt);
          this.pos.x += (dx / dist) * step;
          this.pos.z += (dz / dist) * step;
          game.world.resolve(this.pos, 0.45, this.pos.y);
          moved = true;
          break;
        }

        case 'alert': {
          this.alertTimer -= dt;
          const dx = this.alertPos.x - this.pos.x;
          const dz = this.alertPos.z - this.pos.z;
          const dist = Math.hypot(dx, dz);
          if (this.isStatic) {
            const want = Math.atan2(dx, dz);
            this.rotY = turnToward(this.rotY, want, 3.0, dt);
          } else if (dist > 1.1) {
            const want = Math.atan2(dx, dz);
            this.rotY = turnToward(this.rotY, want, 5.5, dt);
            const step = Math.min(dist, speed * 1.22 * dt);
            this.pos.x += (dx / dist) * step;
            this.pos.z += (dz / dist) * step;
            game.world.resolve(this.pos, 0.45, this.pos.y);
            moved = true;
          } else {
            // जगह पर पहुँच गए — इधर-उधर देखो
            this.rotY += dt * 1.35;
          }
          if (this.alertTimer <= 0) this._returnToPost();
          break;
        }

        case 'combat': {
          const dx = player.pos.x - this.pos.x;
          const dz = player.pos.z - this.pos.z;
          const dist = Math.hypot(dx, dz);
          if (this.seesPlayer) {
            this.rotY = turnToward(this.rotY, Math.atan2(dx, dz), 7.0, dt);
            if (!this.isStatic && dist > 9) {
              const step = Math.min(dist - 8.5, speed * dt);
              this.pos.x += (dx / dist) * step;
              this.pos.z += (dz / dist) * step;
              game.world.resolve(this.pos, 0.45, this.pos.y);
              moved = true;
            }
            this._tryShoot(game, dist);
          } else {
            // खिलाड़ी आँखों से ओझल — आख़िरी जगह की तरफ बढ़ो
            const lx = this.lastSeen.x - this.pos.x;
            const lz = this.lastSeen.z - this.pos.z;
            const ldist = Math.hypot(lx, lz);
            if (!this.isStatic && ldist > 1.2) {
              this.rotY = turnToward(this.rotY, Math.atan2(lx, lz), 5.5, dt);
              const step = Math.min(ldist, speed * 1.12 * dt);
              this.pos.x += (lx / ldist) * step;
              this.pos.z += (lz / ldist) * step;
              game.world.resolve(this.pos, 0.45, this.pos.y);
              moved = true;
            } else {
              this.alertTimer -= dt * (this.isStatic ? 1 : 1.7);
              // आख़िरी जगह पर पहुँचकर इधर-उधर देखो
              this.rotY += dt * 0.9;
              if (this.alertTimer <= 0) {
                this.state = 'alert';
                this.alertPos.copy(this.lastSeen);
                this.alertTimer = 5.5;
              }
            }
          }
          break;
        }
      }

      // मॉडल अपडेट
      this.group.position.x = this.pos.x;
      this.group.position.z = this.pos.z;
      this.group.position.y = this.baseY;
      this.group.rotation.y = this.rotY;
      this.moving = moved;

      // रिग एनिमेशन: चाल, निशाना, फ़ायर-रिकॉइल, दुबकना, निशानेबाज़ का घुटना
      const movingSpeed = moved ? speed * (this.state === 'combat' ? 1 : (this.state === 'alert' ? 1.22 : 1)) : 0;
      ATE.Models.updateSoldier(this.model, dt, {
        moving: moved, speed: movingSpeed,
        aiming: this.state === 'combat' && this.seesPlayer && !moved,
        firing: this.fireFlash > 0 ? Math.min(1, this.fireFlash / 0.18) : 0,
        flinch: this.flinch > 0,
        scan: this.state !== 'combat',
        kneel: this.type === 'sniper',
        crouch: false,
        pitch: this.type === 'sniper' ? 0.05 : 0
      });
    }

    _returnToPost() {
      if (this.wp) {
        // सबसे नज़दीकी waypoint चुनो
        let best = 0, bestD = Infinity;
        for (let i = 0; i < this.wp.length; i++) {
          const d = Math.hypot(this.wp[i].x - this.pos.x, this.wp[i].z - this.pos.z);
          if (d < bestD) { bestD = d; best = i; }
        }
        this.wpIndex = best;
        this.state = 'patrol';
        this.waitTimer = 0.3;
      } else {
        this.state = 'idle';
        this.baseRotY = this.def.rotY || 0;
      }
    }
  }

  /* ============================================================
     EnemyManager
     ============================================================ */
  class EnemyManager {
    constructor(scene, game) {
      this.scene = scene;
      this.game = game;
      this.enemies = [];
      this.hitMeshes = [];
    }

    spawn(def) {
      const e = new Enemy(this, def);
      this.enemies.push(e);
      for (let i = 0; i < e.meshes.length; i++) this.hitMeshes.push(e.meshes[i]);
      return e;
    }

    removeMeshes(enemy) {
      for (let i = 0; i < enemy.meshes.length; i++) {
        const idx = this.hitMeshes.indexOf(enemy.meshes[i]);
        if (idx >= 0) this.hitMeshes.splice(idx, 1);
      }
    }

    update(dt) {
      for (let i = 0; i < this.enemies.length; i++) {
        this.enemies[i].update(dt, this.game);
      }
    }

    /* आवाज़ सुनकर पास के दुश्मन जागते हैं और जगह की तरफ दौड़ते हैं */
    noise(pos, radius, game) {
      for (let i = 0; i < this.enemies.length; i++) {
        const e = this.enemies[i];
        if (!e.alive || e.state === 'combat') continue;
        const d = Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z);
        if (d <= radius) {
          e.state = 'alert';
          e.alertPos.set(pos.x, 0, pos.z);
          e.alertTimer = 6 + Math.random() * 2;
          e.waitTimer = 0;
        }
      }
    }

    /* एक दुश्मन के देखने पर आसपास वाले भी सतर्क होते हैं */
    alertNear(pos, radius, targetPos, except, game) {
      for (let i = 0; i < this.enemies.length; i++) {
        const e = this.enemies[i];
        if (!e.alive || e === except || e.state === 'combat') continue;
        const d = Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z);
        if (d <= radius) {
          e.state = 'alert';
          e.alertPos.copy(targetPos);
          e.alertTimer = 7 + Math.random() * 2;
          e.waitTimer = 0;
        }
      }
    }

    aliveCount() {
      let n = 0;
      for (let i = 0; i < this.enemies.length; i++) if (this.enemies[i].alive) n++;
      return n;
    }

    clear() {
      for (let i = 0; i < this.enemies.length; i++) {
        const e = this.enemies[i];
        if (e.group && e.group.parent) e.group.parent.remove(e.group);
        for (let j = 0; j < e.meshes.length; j++) {
          if (e.meshes[j].geometry) e.meshes[j].geometry.dispose();
        }
      }
      this.enemies.length = 0;
      this.hitMeshes.length = 0;
    }
  }

  ATE.Enemy = Enemy;
  ATE.EnemyManager = EnemyManager;
  ATE.ENEMY_TYPES = TYPES;
})();
