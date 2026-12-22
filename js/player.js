/* ============================================================
   ATE — Attack To Enemy  |  player.js
   फर्स्ट-पर्सन कंट्रोल, चलना-भागना-कूदना-दुबकना, जान और कैमरा।
   ============================================================ */
(function () {
  'use strict';
  const ATE = window.ATE;

  class Player {
    constructor(game, camera) {
      this.game = game;
      this.camera = camera;

      const S = ATE.CONFIG.START;
      this.startPos = new THREE.Vector3(S.x, 0, S.z);
      this.startYaw = S.yaw || 0;
      this.pos = this.startPos.clone();
      this.yaw = this.startYaw;   // 0 = -Z की तरफ (बेस की तरफ)
      this.pitch = 0;

      this.standHeight = ATE.CONFIG.PLAYER_EYE;
      this.crouchHeight = ATE.CONFIG.PLAYER_CROUCH_EYE || 1.08;
      this.height = this.standHeight;
      this.crouching = false;
      this.crouchBlend = 0;       // 0 = खड़े, 1 = पूरी तरह दुबके
      this.radius = ATE.CONFIG.PLAYER_RADIUS;

      this.vy = 0;
      this.onGround = true;

      this.maxHealth = 100;
      this.health = 100;
      this.alive = true;
      this.frozen = false;

      this.moving = false;
      this.sprinting = false;
      this.aiming = false;

      this.bobTimer = 0;
      this.bobY = 0;
      this.bobAmp = 0;
      this.stepTimer = 0;

      this.baseFov = 76;
      this.aimFov = 52;
      this.fov = this.baseFov;

      this.sensitivity = 0.0022;
      this.hurtSoundCooldown = 0;

      camera.rotation.order = 'YXZ';
      this.syncCamera();
    }

    reset() {
      this.pos.copy(this.startPos);
      this.yaw = this.startYaw;
      this.pitch = 0;
      this.vy = 0;
      this.onGround = true;
      this.health = this.maxHealth;
      this.alive = true;
      this.frozen = false;
      this.moving = false;
      this.sprinting = false;
      this.aiming = false;
      this.crouching = false;
      this.crouchBlend = 0;
      this.height = this.standHeight;
      this.bobTimer = 0;
      this.bobY = 0;
      this.bobAmp = 0;
      this.stepTimer = 0;
      this.fov = this.baseFov;
      this.hurtSoundCooldown = 0;
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
      this.syncCamera();
    }

    syncCamera() {
      this.camera.position.set(this.pos.x, this.pos.y + this.height + this.bobY, this.pos.z);
      this.camera.rotation.set(this.pitch, this.yaw, 0);
    }

    update(dt, input) {
      if (!this.alive || this.frozen) {
        this.moving = false;
        this.sprinting = false;
        this.aiming = false;
        return;
      }

      const weapons = this.game.weapons;

      /* ---------- माउस से देखना ---------- */
      const dx = input.consumeDX();
      const dy = input.consumeDY();
      const sens = this.sensitivity * (this.aiming ? 0.62 : 1);
      this.yaw -= dx * sens;
      this.pitch -= dy * sens;
      const lim = 1.45;
      if (this.pitch > lim) this.pitch = lim;
      if (this.pitch < -lim) this.pitch = -lim;

      /* ---------- WASD से चलना ---------- */
      const k = input.keys;
      let f = 0, s = 0;
      if (k['KeyW'] || k['ArrowUp']) f += 1;
      if (k['KeyS'] || k['ArrowDown']) f -= 1;
      if (k['KeyD'] || k['ArrowRight']) s += 1;
      if (k['KeyA'] || k['ArrowLeft']) s -= 1;
      const len = Math.hypot(f, s);
      if (len > 0) { f /= len; s /= len; }

      /* ---------- दुबकना (C दबाकर रखो) ---------- */
      this.crouching = !!k['KeyC'];
      const crouchTarget = this.crouching ? 1 : 0;
      this.crouchBlend += (crouchTarget - this.crouchBlend) * Math.min(1, dt * 11);
      if (Math.abs(this.crouchBlend - crouchTarget) < 0.004) this.crouchBlend = crouchTarget;
      this.height = this.standHeight + (this.crouchHeight - this.standHeight) * this.crouchBlend;

      this.aiming = !!weapons.aiming;
      const wantSprint = (k['ShiftLeft'] || k['ShiftRight']) && f > 0.1 && !this.aiming && !this.crouching;
      this.sprinting = wantSprint;

      let speed;
      if (this.crouching) speed = this.aiming ? 2.1 : 2.5;              // दुबककर धीमी, चुपचाप चाल
      else speed = this.aiming ? 2.9 : (this.sprinting ? 7.0 : 4.3);

      // आगे = (-sin yaw, -cos yaw), दाएँ = (cos yaw, -sin yaw)
      const mx = (-Math.sin(this.yaw)) * f + Math.cos(this.yaw) * s;
      const mz = (-Math.cos(this.yaw)) * f + (-Math.sin(this.yaw)) * s;

      if (len > 0) {
        this.pos.x += mx * speed * dt;
        this.pos.z += mz * speed * dt;
      }
      this.moving = len > 0;

      /* ---------- कूदना (दुबके हुए नहीं) ---------- */
      if (k['Space'] && this.onGround && !this.crouching) {
        this.vy = 5.4;
        this.onGround = false;
      }
      if (!this.onGround) {
        this.vy -= 15.5 * dt;
        this.pos.y += this.vy * dt;
        if (this.pos.y <= 0) {
          this.pos.y = 0;
          this.vy = 0;
          this.onGround = true;
        }
      }

      /* ---------- टकराव ---------- */
      this.game.world.resolve(this.pos, this.radius, this.pos.y);

      /* ---------- कैमरा FOV ---------- */
      const targetFov = this.aiming ? this.aimFov : this.baseFov;
      this.fov += (targetFov - this.fov) * Math.min(1, dt * 12);
      if (Math.abs(this.camera.fov - this.fov) > 0.01) {
        this.camera.fov = this.fov;
        this.camera.updateProjectionMatrix();
      }

      /* ---------- चलने का हिलना और कदमों की आवाज़ ---------- */
      const movingGround = this.moving && this.onGround;
      if (movingGround) {
        this.bobTimer += dt * (this.crouching ? 5.2 : (this.sprinting ? 11.5 : 8.5));
        this.stepTimer -= dt * (this.crouching ? 0.62 : (this.sprinting ? 1.6 : 1));
        if (this.stepTimer <= 0) {
          this.stepTimer = this.crouching ? 0.6 : 0.43;
          this.game.audio.step(this.crouching ? 0.45 : (this.sprinting ? 1.15 : 0.9));
        }
      }
      const bobTarget = movingGround ? (this.crouching ? 0.022 : (this.sprinting ? 0.06 : 0.034)) : 0;
      this.bobAmp += (bobTarget - this.bobAmp) * Math.min(1, dt * 8);
      this.bobY = Math.sin(this.bobTimer * 2) * this.bobAmp * (this.aiming ? 0.35 : 1);

      if (this.hurtSoundCooldown > 0) this.hurtSoundCooldown -= dt;

      /* ---------- कैमरा अपडेट ---------- */
      this.camera.position.set(this.pos.x, this.pos.y + this.height + this.bobY, this.pos.z);
      this.camera.rotation.set(this.pitch, this.yaw, 0);
    }

    addRecoil(up, side) {
      this.pitch = Math.min(1.45, this.pitch + (up || 0));
      this.yaw += side || 0;
    }

    takeDamage(amount, source) {
      if (!this.alive || this.game.state !== 'playing') return;
      this.health = Math.max(0, this.health - amount);
      this.game.onPlayerDamaged(amount, source, this.health);
      if (this.hurtSoundCooldown <= 0) {
        this.hurtSoundCooldown = 0.25;
        this.game.audio.hurt();
      }
      if (this.health <= 0) {
        this.alive = false;
        this.moving = false;
        this.sprinting = false;
        this.crouching = false;
        this.game.onPlayerDeath('shot');
      }
    }

    heal(amount) {
      this.health = Math.min(this.maxHealth, this.health + amount);
    }

    eyePos() {
      return new THREE.Vector3(this.pos.x, this.pos.y + this.height, this.pos.z);
    }

    chestPos() {
      return new THREE.Vector3(this.pos.x, this.pos.y + 1.05, this.pos.z);
    }
  }

  ATE.Player = Player;
})();
