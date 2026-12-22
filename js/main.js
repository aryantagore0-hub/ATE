/* ============================================================
   ATE — Attack To Enemy  |  main.js
   गेम का दिमाग़: स्क्रीन, इनपुट, गेम लूप, HUD, मिशन के फेज़ और कटसीन।
   ============================================================ */
(function () {
  'use strict';
  const ATE = window.ATE;
  const STORY = ATE.STORY;
  const CFG = ATE.CONFIG;

  function $(id) { return document.getElementById(id); }

  const _v = new THREE.Vector3();
  const _tmpCam = new THREE.PerspectiveCamera();

  class Game {
    constructor() {
      this.canvas = $('game-canvas');
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas, antialias: true, powerPreference: 'high-performance'
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.outputEncoding = THREE.sRGBEncoding;

      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(76, window.innerWidth / window.innerHeight, 0.05, 500);
      this.scene.add(this.camera);
      this.clock = new THREE.Clock();

      this.state = 'title';      // title | briefing | playing | paused | cutscene | result
      this.phase = 'infiltrate'; // infiltrate | documents | control | escape
      this.time = 0;
      this.missionTime = 0;
      this.kills = 0;

      // इनपुट
      this.input = {
        keys: {},
        justPressed: {},
        mouseDX: 0,
        mouseDY: 0,
        locked: false,
        consumeDX: function () { const d = this.mouseDX; this.mouseDX = 0; return d; },
        consumeDY: function () { const d = this.mouseDY; this.mouseDY = 0; return d; }
      };

      this._cacheUI();
      this._fillStaticText();

      this.audio = new ATE.AudioSys();
      this.audio.init();

      this._initMarkers();
      this._bindUI();
      this._bindInput();

      this._buildLevel();
      this._showScreen('title');
      this._titleTime = 0;

      this._loop = this._loop.bind(this);
      requestAnimationFrame(this._loop);
    }

    /* ============================================================
       DOM
       ============================================================ */
    _cacheUI() {
      const ui = this.ui = {};
      ui.hud = $('hud');
      ui.objectiveTitle = $('objective-title');
      ui.objectiveSub = $('objective-sub');
      ui.timerPanel = $('timer-panel');
      ui.c4Timer = $('c4-timer');
      ui.crosshair = $('crosshair');
      ui.hitmarker = $('hitmarker');
      ui.radioBox = $('radio-box');
      ui.radioText = $('radio-text');
      ui.radioSpeaker = $('radio-speaker');
      ui.healthWrap = document.querySelector('.health-wrap');
      ui.healthFill = $('health-fill');
      ui.healthNum = $('health-num');
      ui.weaponName = $('weapon-name');
      ui.ammoMag = $('ammo-mag');
      ui.ammoReserve = $('ammo-reserve');
      ui.ammoBox = document.querySelector('.ammo');
      ui.slots = Array.prototype.slice.call(document.querySelectorAll('.slot'));
      ui.reloadHint = $('reload-hint');
      ui.prompt = $('prompt');
      ui.holdBar = $('hold-bar');
      ui.holdFill = $('hold-fill');
      ui.markerLayer = $('marker-layer');
      ui.damageVignette = $('damage-vignette');
      ui.flashOverlay = $('flash-overlay');
      ui.clickToPlay = $('click-to-play');
      ui.minimapPanel = $('minimap-panel');
      ui.minimap = $('minimap');
      ui.miniCtx = ui.minimap ? ui.minimap.getContext('2d') : null;

      ui.screens = {
        title: $('screen-title'),
        briefing: $('screen-briefing'),
        pause: $('screen-pause'),
        result: $('screen-result')
      };
      ui.controlsPanel = $('controls-panel');
      ui.briefingText = $('briefing-text');
      ui.briefingObjectives = $('briefing-objectives');
      ui.briefingWeapons = $('briefing-weapons');
      ui.resultCard = document.querySelector('.result-card');
      ui.resultTitle = $('result-title');
      ui.resultText = $('result-text');
      ui.resultSmall = $('result-small');
      ui.resultStats = $('result-stats');
      ui.radioSpeaker.textContent = STORY.speaker;
    }

    _fillStaticText() {
      const ui = this.ui;
      ui.briefingText.innerHTML = STORY.briefing.map(function (p) { return '<p>' + p + '</p>'; }).join('') +
        '<p class="quote">' + STORY.briefingQuote + '</p>';
      ui.briefingObjectives.innerHTML = STORY.briefingObjectives.map(function (t) { return '<li>' + t + '</li>'; }).join('');
      ui.briefingWeapons.innerHTML = STORY.briefingWeapons.map(function (t) { return '<li>' + t + '</li>'; }).join('');

      let html = '<h3>नियंत्रण</h3>';
      STORY.controls.forEach(function (c) {
        html += '<div class="controls-row"><span class="controls-key">' + c[0] + '</span><span class="controls-desc">' + c[1] + '</span></div>';
      });
      html += '<div class="controls-close"><button class="btn" id="btn-controls-close">बंद करो</button></div>';
      ui.controlsPanel.innerHTML = html;
    }

    _showScreen(name) {
      for (const key in this.ui.screens) {
        this.ui.screens[key].classList.toggle('hidden', key !== name);
      }
    }

    _bindUI() {
      const self = this;
      const clickWithSound = function (id, fn) {
        const el = $(id);
        if (!el) return;
        el.addEventListener('click', function (e) {
          e.preventDefault();
          self.audio.resume();
          self.audio.uiClick();
          fn(e);
        });
      };

      clickWithSound('btn-start', function () { self._openBriefing(); });
      clickWithSound('btn-controls', function () {
        self.ui.controlsPanel.classList.toggle('hidden');
      });
      clickWithSound('btn-back-title', function () {
        self.state = 'title';
        self.ui.controlsPanel.classList.add('hidden');
        self._showScreen('title');
      });
      clickWithSound('btn-deploy', function () {
        self._startMission();
      });
      clickWithSound('btn-resume', function () {
        self._resumeGame();
      });
      clickWithSound('btn-restart', function () {
        self._showScreen(null);
        self._restartMission();
      });
      clickWithSound('btn-quit', function () {
        window.location.reload();
      });
      clickWithSound('btn-again', function () {
        self._showScreen(null);
        self._restartMission();
      });
      clickWithSound('btn-menu', function () {
        window.location.reload();
      });

      // controls panel के अंदर का बंद बटन (बाद में बना है)
      this.ui.controlsPanel.addEventListener('click', function (e) {
        if (e.target && e.target.id === 'btn-controls-close') {
          self.audio.uiClick();
          self.ui.controlsPanel.classList.add('hidden');
        }
      });
    }

    /* ============================================================
       इनपुट
       ============================================================ */
    /* ============================================================
       UI को स्क्रीन के हिसाब से ढालो (rem आधारित सब कुछ एक साथ स्केल)
       ============================================================ */
    _fitUI() {
      const w = window.innerWidth, h = window.innerHeight;
      const k = Math.max(0.7, Math.min(1.22, Math.min(w / 1440, h / 810)));
      document.documentElement.style.fontSize = (16 * k).toFixed(2) + 'px';
    }

    /* ============================================================
       GLB मॉडल तैयार होने पर (AK-74, M1911, जीप)
       ============================================================ */
    _onAssetReady(key, gltf) {
      if (this.weapons) this.weapons.onAsset(key, gltf);
      if (this.intro) this.intro.onAsset(key, gltf);
    }

    _bindInput() {
      const self = this;

      window.addEventListener('resize', function () {
        self.camera.aspect = window.innerWidth / window.innerHeight;
        self.camera.updateProjectionMatrix();
        self.renderer.setSize(window.innerWidth, window.innerHeight);
        self._fitUI();
      });

      document.addEventListener('pointerlockchange', function () {
        const locked = (document.pointerLockElement === self.canvas);
        self.input.locked = locked;
        if (locked) {
          self.ui.clickToPlay.classList.add('hidden');
        } else if (self.state === 'playing') {
          self._pauseGame();
        }
      });

      document.addEventListener('pointerlockerror', function () {
        // अगला क्लिक फिर कोशिश करेगा
      });

      window.addEventListener('keydown', function (e) {
        if (e.repeat) {
          if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].indexOf(e.code) >= 0) e.preventDefault();
          return;
        }
        // शुरुआती कटसीन — Esc / Space / Enter / E या क्लिक से स्किप
        if (self.state === 'cutscene' && self.cutscene && self.cutscene.mode === 'intro') {
          if (['Escape', 'Space', 'Enter', 'KeyE'].indexOf(e.code) >= 0) {
            e.preventDefault();
            self._finishIntroCutscene();
          }
          return;
        }
        if (e.code === 'Escape') {
          if (self.state === 'playing') self._pauseGame();
          return;
        }
        if (self.state === 'title') {
          if (e.code === 'Enter') self._openBriefing();
          return;
        }
        if (self.state === 'briefing') {
          if (e.code === 'Enter') self._startMission();
          return;
        }
        if (self.state === 'result') {
          if (e.code === 'Enter') { self._showScreen(null); self._restartMission(); }
          return;
        }
        if (self.state !== 'playing') return;

        self.input.keys[e.code] = true;
        self.input.justPressed[e.code] = true;
        if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].indexOf(e.code) >= 0) e.preventDefault();

        if (e.code === 'Digit1') self.weapons.switchWeapon(0);
        else if (e.code === 'Digit2') self.weapons.switchWeapon(1);
        else if (e.code === 'Digit3') self.weapons.switchWeapon(2);
        else if (e.code === 'KeyR') self.weapons.reload();
      });

      window.addEventListener('keyup', function (e) {
        self.input.keys[e.code] = false;
      });

      window.addEventListener('blur', function () {
        self.input.keys = {};
        if (self.weapons) {
          self.weapons.triggerHeld = false;
          self.weapons.setAiming(false);
        }
      });

      document.addEventListener('mousemove', function (e) {
        if (self.state === 'playing' && self.input.locked) {
          self.input.mouseDX += e.movementX || 0;
          self.input.mouseDY += e.movementY || 0;
        }
      });

      self.canvas.addEventListener('mousedown', function (e) {
        if (self.state === 'cutscene' && self.cutscene && self.cutscene.mode === 'intro') {
          self._finishIntroCutscene();
          return;
        }
        if (self.state !== 'playing') return;
        if (!self.input.locked) {
          self._requestPointerLock();
          return;
        }
        if (e.button === 0) self.weapons.mouseDown();
        else if (e.button === 2) self.weapons.setAiming(true);
      });

      window.addEventListener('mouseup', function (e) {
        if (!self.weapons) return;
        if (e.button === 0) self.weapons.mouseUp();
        else if (e.button === 2) self.weapons.setAiming(false);
      });

      window.addEventListener('contextmenu', function (e) {
        if (self.state === 'playing' || e.target === self.canvas) e.preventDefault();
      });

      window.addEventListener('wheel', function (e) {
        if (self.state === 'playing' && self.input.locked) {
          self.weapons.nextWeapon(e.deltaY > 0 ? 1 : -1);
        }
      }, { passive: true });
    }

    _requestPointerLock() {
      this._lockTime = this.time;
      try {
        const p = this.canvas.requestPointerLock();
        if (p && typeof p.catch === 'function') p.catch(function () {});
      } catch (err) { /* ignore */ }
    }

    /* ============================================================
       स्क्रीन प्रवाह
       ============================================================ */
    _openBriefing() {
      this.state = 'briefing';
      this.ui.controlsPanel.classList.add('hidden');
      this._showScreen('briefing');
    }

    _startMission() {
      this.audio.resume();
      this.audio.startAmbient();
      this._showScreen(null);
      this.ui.hud.classList.remove('hidden');
      this.ui.hud.classList.add('cutscene');
      this.ui.clickToPlay.classList.add('hidden');

      // पहले शुरुआती कटसीन (जीप + कमांडर + कंट्रोलर) — उसके बाद ही खेल शुरू
      if (this.intro) { this.intro.destroy(); this.intro = null; }
      this.state = 'cutscene';
      this.player.frozen = true;
      this.player.reset();
      this.weapons.setVisible(false);
      this.weapons.setAiming(false);
      this.weapons.triggerHeld = false;
      this.input.keys = {};
      this.input.justPressed = {};
      this.input.mouseDX = 0;
      this.input.mouseDY = 0;
      this.missionTime = 0;
      this.phase = 'infiltrate';
      if (document.pointerLockElement) {
        try { document.exitPointerLock(); } catch (err) { /* ignore */ }
      }
      this.cutscene = { mode: 'intro', t: 0 };
      this.intro = new ATE.Intro(this);
    }

    _finishIntroCutscene() {
      if (this.state !== 'cutscene' || !this.cutscene || this.cutscene.mode !== 'intro') return;
      if (this.intro) { this.intro.destroy(); this.intro = null; }
      this.cutscene = null;
      this.state = 'playing';
      this.phase = 'infiltrate';
      this.missionTime = 0;
      this.player.reset();
      this.player.frozen = false;
      this.weapons.setVisible(true);
      this.ui.hud.classList.remove('cutscene');
      this.ui.hud.classList.remove('hidden');
      this.input.keys = {};
      this.input.justPressed = {};
      this.input.mouseDX = 0;
      this.input.mouseDY = 0;
      this._lockTime = this.time;
      this._requestPointerLock();
      this.sayOnce('start', 7.0);
    }

    _restartMission() {
      this._buildLevel();
      this._startMission();
    }

    _pauseGame() {
      if (this.state !== 'playing') return;
      this.state = 'paused';
      this.weapons.triggerHeld = false;
      this.weapons.setAiming(false);
      this.input.keys = {};
      this.input.justPressed = {};
      this.ui.clickToPlay.classList.add('hidden');
      this._showScreen('pause');
    }

    _resumeGame() {
      if (this.state !== 'paused') return;
      this.state = 'playing';
      this._showScreen(null);
      this._lockTime = this.time;
      this._requestPointerLock();
    }

    /* ============================================================
       लेवल बनाना / दोबारा शुरू करना
       ============================================================ */
    _buildLevel() {
      if (this.intro) { this.intro.destroy(); this.intro = null; }
      this.audio.alarmStop();
      this.audio.heliStop();
      this.audio.jeepStop();

      // पुराने कैमरा-चिल्ड्रन (हथियार, लाइट) हटाओ
      while (this.camera.children.length > 0) this.camera.remove(this.camera.children[0]);
      // सीन खाली करो
      while (this.scene.children.length > 0) this.scene.remove(this.scene.children[0]);
      this.scene.add(this.camera);
      this.camera.fov = 76;
      this.camera.updateProjectionMatrix();

      this.world = new ATE.World(this.scene);
      this.effects = new ATE.Effects(this.scene, this.camera);
      this.player = new ATE.Player(this, this.camera);
      this.weapons = new ATE.Weapons(this);
      this.weapons.setVisible(false);
      this.enemies = new ATE.EnemyManager(this.scene, this);
      for (let i = 0; i < this.world.enemySpawns.length; i++) {
        this.enemies.spawn(this.world.enemySpawns[i]);
      }
      this.c4 = new ATE.C4System(this);
      this.world.setExtractionActive(false);
      this.world.setHeliActive(false);

      // मार्कर नए सीन में डालो
      for (const id in this.markers) {
        const m = this.markers[id];
        if (m.mesh.parent) m.mesh.parent.remove(m.mesh);
        m.mesh.visible = false;
        this.scene.add(m.mesh);
        m.el.style.display = 'none';
      }

      // मिशन वेरिएबल रीसेट
      this.phase = 'infiltrate';
      this.kills = 0;
      this.missionTime = 0;
      this.cutscene = null;
      this._said = {};
      this.radioQueue = [];
      this.radioCurrent = null;
      this.radioTimer = 0;
      this.radioGap = 0;
      this._spottedOnce = false;
      this._reinforceTimer = 0;
      this._reinforcementsSpawned = false;
      this._lowTimeSaid = false;
      this._extractTriggered = false;
      this._heliArrivedSaid = false;
      this._campHinted = false;
      this._forkHinted = false;
      this._promptFlash = null;
      this.damageFlash = 0;

      this.ui.radioBox.classList.remove('show');
      this.ui.radioText.textContent = '';
      this.ui.hud.classList.remove('cutscene');
      this.ui.flashOverlay.style.opacity = '0';
      this.ui.damageVignette.style.opacity = '0';
      this.ui.clickToPlay.classList.add('hidden');
      this.ui.timerPanel.style.display = 'none';
      this.ui.prompt.style.display = 'none';
      this.ui.holdBar.style.display = 'none';

      this.input.keys = {};
      this.input.justPressed = {};
      this.input.mouseDX = 0;
      this.input.mouseDY = 0;
      this.input.locked = false;
    }

    /* ============================================================
       मार्कर (रास्ता दिखाने वाले हीरे)
       ============================================================ */
    _initMarkers() {
      const self = this;
      const mk = function (key, color, text, cls) {
        const mesh = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.5, 0),
          new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.95, depthTest: false, fog: false })
        );
        mesh.renderOrder = 999;
        mesh.visible = false;

        const el = document.createElement('div');
        el.className = 'marker-label' + (cls ? ' ' + cls : '');
        const nameEl = document.createElement('span');
        nameEl.className = 'name';
        nameEl.textContent = text;
        const distEl = document.createElement('span');
        distEl.className = 'dist';
        el.appendChild(nameEl);
        el.appendChild(distEl);
        self.ui.markerLayer.appendChild(el);
        return { mesh: mesh, el: el, nameEl: nameEl, distEl: distEl };
      };

      const M = STORY.markers;
      this.markers = {
        gate: mk('gate', 0xffc23d, M.gate, ''),
        breach: mk('breach', 0xffc23d, M.breach, ''),
        doc1: mk('doc1', 0xffc23d, M.doc1, ''),
        doc2: mk('doc2', 0xffc23d, M.doc2, ''),
        doc3: mk('doc3', 0xffc23d, M.doc3, ''),
        bomb1: mk('bomb1', 0xff9a52, M.bomb1, 'bomb'),
        bomb2: mk('bomb2', 0xff9a52, M.bomb2, 'bomb'),
        bomb3: mk('bomb3', 0xff9a52, M.bomb3, 'bomb'),
        heli: mk('heli', 0x6dff82, M.heli, 'escape')
      };
    }

    /* ============================================================
       रेडियो संदेश
       ============================================================ */
    say(text, dur) {
      if (!text) return;
      this.radioQueue.push({ text: text, dur: dur || Math.max(3.4, 1.5 + text.length * 0.05) });
      if (this.radioQueue.length > 3) this.radioQueue.shift();
    }

    sayOnce(key, dur) {
      if (this._said[key]) return;
      this._said[key] = true;
      this.say(STORY.radio[key], dur);
    }

    /* ============================================================
       हर फ्रेम का लूप
       ============================================================ */
    _loop() {
      requestAnimationFrame(this._loop);
      const dt = Math.min(0.05, this.clock.getDelta());
      this.time += dt;

      if (this.state !== 'paused') {
        this.world.update(dt);
        this.effects.update(dt);
      }

      switch (this.state) {
        case 'title':
        case 'briefing':
        case 'result':
          this._updateTitleCam(dt);
          break;
        case 'paused':
          break;
        case 'playing':
          this._updatePlaying(dt);
          break;
        case 'cutscene':
          this._updateCutscene(dt);
          break;
      }
      // कटसीन में भी बाद वाले धमाके और बमों की LED चलते रहें
      if (this.state === 'cutscene' && this.c4) this.c4.updateEffects(dt);

      this._applyShake();
      this._updateHUD(dt);
      this._updateMarkers(dt);
      this.renderer.render(this.scene, this.camera);
    }

    _updateTitleCam(dt) {
      this._titleTime = (this._titleTime || 0) + dt;
      const t = this._titleTime;
      // ऊँचे से देखो — सामने मुख्य गेट, पीछे अभिलेख भवन/मुख्यालय और जंगल
      this.camera.position.set(Math.sin(t * 0.06) * 16, 17.5 + Math.sin(t * 0.17) * 1.4, 66 - Math.cos(t * 0.05) * 6);
      this.camera.lookAt(4, 3.5, -28);
      this.camera.fov = 58;
      this.camera.updateProjectionMatrix();
    }

    _applyShake() {
      const amt = this.effects.getShake();
      if (!amt || (this.state !== 'playing' && this.state !== 'cutscene')) return;
      const t = this.time * 57;
      this.camera.position.x += Math.sin(t * 1.31) * amt * 0.42;
      this.camera.position.y += Math.cos(t * 1.73) * amt * 0.42;
      this.camera.position.z += Math.sin(t * 0.97) * amt * 0.2;
      this.camera.rotation.z += Math.sin(t * 1.13) * amt * 0.035;
    }

    /* ============================================================
       खेलते समय
       ============================================================ */
    _updatePlaying(dt) {
      this.missionTime += dt;

      this.player.update(dt, this.input);
      this.weapons.update(dt);
      this.enemies.update(dt);

      this.c4.update(dt, this.input);
      this._handleInteractions();

      if (this.state !== 'playing') {
        this.input.justPressed = {};
        return;
      }

      this._updatePhaseLogic(dt);
      this.input.justPressed = {};
    }

    _nearestPickup(skipFullMed) {
      const p = this.player.pos;
      let best = null, bestD = Infinity;
      const list = this.world.pickups;
      for (let i = 0; i < list.length; i++) {
        const pk = list[i];
        if (pk.taken) continue;
        if (skipFullMed && pk.type === 'med' && this.player.health >= this.player.maxHealth) continue;
        const d = Math.hypot(p.x - pk.pos.x, p.z - pk.pos.z);
        if (d < pk.radius && d < bestD) { bestD = d; best = pk; }
      }
      return best;
    }

    _nearestDocument() {
      if (this.phase !== 'documents') return null;
      const p = this.player.pos;
      let best = null, bestD = Infinity;
      const list = this.world.documents;
      for (let i = 0; i < list.length; i++) {
        const d = list[i];
        if (d.collected) continue;
        const dist = Math.hypot(p.x - d.pos.x, p.z - d.pos.z);
        if (dist < d.radius && dist < bestD) { bestD = dist; best = d; }
      }
      return best;
    }

    _docCount() {
      let n = 0;
      const list = this.world.documents;
      for (let i = 0; i < list.length; i++) if (list[i].collected) n++;
      return n;
    }

    _collectDocument(doc) {
      if (!doc || doc.collected) return;
      doc.collected = true;
      doc.mesh.visible = false;
      this.audio.pickup();
      const n = this._docCount();
      if (n >= 3) {
        this.phase = 'control';
        this._flashPrompt('तीनों दस्तावेज़ मिल गए! अब नियंत्रण कक्ष जाओ');
        this.sayOnce('allDocs', 6.2);
      } else {
        this._flashPrompt('गोपनीय दस्तावेज़ मिला! (' + n + '/3)');
        if (n === 1) this.sayOnce('firstDoc', 3.8);
      }
    }

    _handleInteractions() {
      if (!this.input.justPressed['KeyE']) return;

      // नियंत्रण कक्ष में E सिर्फ बम सक्रिय करने के लिए है
      if (this.phase === 'control' && this.c4.holdTarget) return;

      // गोपनीय दस्तावेज़ उठाना
      const doc = this._nearestDocument();
      if (doc) {
        this._collectDocument(doc);
        this.input.justPressed['KeyE'] = false;
        return;
      }

      // सामान उठाना
      const pk = this._nearestPickup(true);
      if (pk) {
        this._takePickup(pk);
        this.input.justPressed['KeyE'] = false;
        return;
      }

      // गेट खोलना
      const p = this.player.pos;
      if (!this.world.gate.open && Math.hypot(p.x, p.z - this.world.GATE_Z) < 7.5) {
        if (this.world.openGate()) {
          this.audio.gate();
          this.enemies.noise(new THREE.Vector3(0, 0, 10), 18, this);
          this.sayOnce('gateOpen', 4.5);
        }
      }
    }

    _takePickup(pk) {
      pk.taken = true;
      pk.mesh.visible = false;
      if (pk.type === 'ammo') {
        this.weapons.addAmmo(pk.ammo);
        this.audio.pickup();
        this._flashPrompt('अम्मो मिल गया!');
      } else {
        this.player.heal(pk.heal);
        this.audio.pickup();
        this._flashPrompt('जान बहाल! +' + pk.heal);
      }
    }

    _flashPrompt(text) {
      this._promptFlash = { text: text, time: 1.4 };
    }

    _updatePhaseLogic(dt) {
      const p = this.player.pos;

      // फ़ेज़ 1: जंगल की पगडंडी → बेस के अंदर घुसते ही दस्तावेज़ चरण शुरू
      if (this.phase === 'infiltrate') {
        const camp = this.world.camp, fork = this.world.fork;
        if (!this._campHinted && Math.hypot(p.x - camp.x, p.z - camp.z) < 28) {
          this._campHinted = true;
          this.sayOnce('campHint', 5.6);
        }
        if (!this._forkHinted && Math.hypot(p.x - fork.x, p.z - fork.z) < 22) {
          this._forkHinted = true;
          this.sayOnce('forkHint', 5.6);
        }
        const inside = (p.x > -74 && p.x < 74 && p.z > -111 && p.z < 7);
        if (inside) {
          this.phase = 'documents';
          this.sayOnce('inside', 6.5);
        }
      }

      if (this.phase === 'escape') {
        // हेलीकॉप्टर हेलीपैड पर उतर गया
        if (!this._heliArrivedSaid && this.world.heliState === 'landed') {
          this._heliArrivedSaid = true;
          this.sayOnce('heliArrived', 4.2);
        }

        // reinforcement
        if (!this._reinforcementsSpawned) {
          this._reinforceTimer -= dt;
          if (this._reinforceTimer <= 0) {
            this._spawnReinforcements();
            this.sayOnce('reinforce', 4.4);
          }
        }

        // आख़िरी 15 सेकंड की चेतावनी
        if (this.c4.active && this.c4.timer < 15 && !this._lowTimeSaid) {
          this._lowTimeSaid = true;
          this.sayOnce('lowTime', 3.8);
        }

        // extraction पर पहुँच गए
        if (!this._extractTriggered) {
          const ex = this.world.extraction;
          if (Math.hypot(p.x - ex.pos.x, p.z - ex.pos.z) < ex.radius) {
            this._extractTriggered = true;
            this._beginExtractCutscene();
          }
        }
      }
    }

    _spawnReinforcements() {
      this._reinforcementsSpawned = true;
      const spots = [
        [-14, 2], [14, 0], [-34, -16], [34, -18], [0, -30], [24, -42]
      ];
      const px = this.player.pos.x, pz = this.player.pos.z;
      for (let i = 0; i < spots.length; i++) {
        const x = spots[i][0], z = spots[i][1];
        const e = this.enemies.spawn({
          type: 'reinforcement', x: x, z: z,
          rotY: Math.atan2(px - x, pz - z), wp: null
        });
        e.state = 'alert';
        e.alertPos.copy(this.player.pos);
        e.alertTimer = 9 + Math.random() * 2;
      }
    }

    /* ---------- कटसीन शुरू ---------- */
    _startCutscene(cs) {
      this.state = 'cutscene';
      this.cutscene = cs;
      this.player.frozen = true;
      this.weapons.setVisible(false);
      this.weapons.setAiming(false);
      this.weapons.triggerHeld = false;
      this.input.keys = {};
      this.input.justPressed = {};
      this.ui.hud.classList.add('cutscene');
      this.ui.clickToPlay.classList.add('hidden');
      if (document.pointerLockElement) {
        try { document.exitPointerLock(); } catch (err) { /* ignore */ }
      }
    }

    _beginExtractCutscene() {
      this.audio.alarmStop();
      this.c4.timer = Math.min(this.c4.timer, 2.4);
      // निकास का हरा बीम/घेरा बंद — अब हेलीकॉप्टर उड़ रहा है
      this.world.setExtractionActive(false);
      this.world.heliDepart();
      this.sayOnce('extractionReached', 3.4);
      this._startCutscene({
        mode: 'extract', t: 0, win: true, resultKey: 'winExtract',
        exploded: false, explosionAge: 0,
        camStart: this.camera.position.clone(),
        camStartQuat: this.camera.quaternion.clone(),
        camEnd: new THREE.Vector3(38, 8.2, 51.2),
        lookAt: new THREE.Vector3(34, 3.2, 2)
      });
    }

    _updateCutscene(dt) {
      const cs = this.cutscene;
      if (!cs) return;
      const cam = this.camera;
      cs.t += dt;

      if (cs.mode === 'intro') {
        // शुरुआती कटसीन — जीप/कमांडर/अल्फा पूरा टाइमलाइन चलाता है
        if (this.intro && this.intro.update(dt, cs.t, this)) this._finishIntroCutscene();
        return;
      }

      if (cs.mode === 'extract') {
        // कैमरा पीछे हटकर बेस की तरफ मुड़ता है
        const k = Math.min(1, cs.t / 2.4);
        const e = k * k * (3 - 2 * k);
        cam.position.lerpVectors(cs.camStart, cs.camEnd, e);
        _tmpCam.position.copy(cam.position);
        _tmpCam.lookAt(cs.lookAt);
        cam.quaternion.slerpQuaternions(cs.camStartQuat, _tmpCam.quaternion, Math.min(1, cs.t / 1.35));
        cam.fov += (62 - cam.fov) * Math.min(1, dt * 4);
        cam.updateProjectionMatrix();

        if (!cs.exploded && cs.t >= 2.4) {
          this.c4.explode();
        }
        if (cs.exploded) {
          cs.explosionAge += dt;
          if (cs.explosionAge >= 4.9) this.endGame(true, 'winExtract');
        }
      } else if (cs.mode === 'survive') {
        cs.explosionAge += dt;
        const k = Math.min(1, cs.explosionAge / 1.7);
        const e = 1 - Math.pow(1 - k, 3);
        cam.position.lerpVectors(cs.camStart, cs.camEnd, e);
        _tmpCam.position.copy(cam.position);
        _tmpCam.lookAt(cs.lookAt);
        cam.quaternion.slerpQuaternions(cs.camStartQuat, _tmpCam.quaternion, Math.min(1, cs.explosionAge / 0.9));
        if (cs.explosionAge >= 5.0) this.endGame(true, 'winSurvive');
      } else {
        // dead — ढेर होते हुए धमाका देखना
        cs.explosionAge += dt;
        const k = Math.min(1, cs.explosionAge / 0.9);
        const e = k * k * (3 - 2 * k);
        cam.position.set(cs.camStart.x, cs.camStart.y - e * 1.15, cs.camStart.z);
        cam.quaternion.copy(cs.camStartQuat);
        cam.rotateZ(e * 0.55);
        if (cs.explosionAge >= 3.9) this.endGame(false, cs.resultKey || 'failBlast');
      }
    }

    endGame(win, resultKey) {
      if (this.state === 'result') return;
      this.state = 'result';
      this.player.frozen = true;
      this.audio.alarmStop();
      this.audio.heliStop();
      if (document.pointerLockElement) {
        try { document.exitPointerLock(); } catch (err) { /* ignore */ }
      }

      this.ui.hud.classList.add('hidden');
      this.ui.clickToPlay.classList.add('hidden');
      this.weapons.setVisible(false);

      const res = STORY.results[resultKey];
      this.ui.resultCard.classList.toggle('fail', !win);
      this.ui.resultSmall.textContent = win ? 'मिशन सफल • ऑपरेशन ATE' : 'मिशन विफल • ऑपरेशन ATE';
      this.ui.resultTitle.textContent = res.title;
      this.ui.resultText.textContent = res.text;

      const mm = Math.floor(this.missionTime / 60);
      const ss = Math.floor(this.missionTime % 60);
      const timeStr = mm + ':' + (ss < 10 ? '0' : '') + ss;
      this.ui.resultStats.innerHTML =
        '<div class="stat-box"><span class="v">' + timeStr + '</span><span class="k">समय</span></div>' +
        '<div class="stat-box"><span class="v">' + this.kills + '</span><span class="k">दुश्मन ढेर</span></div>' +
        '<div class="stat-box"><span class="v">' + this._docCount() + '/3</span><span class="k">दस्तावेज़</span></div>' +
        '<div class="stat-box"><span class="v">' + this.c4.plantedCount + '/3</span><span class="k">बम</span></div>';

      this._titleTime = 0;
      this._showScreen('result');
    }

    /* ============================================================
       मॉड्यूल से आने वाली घटनाएँ
       ============================================================ */
    onHit(killed, head) {
      const hm = this.ui.hitmarker;
      hm.classList.remove('show', 'kill');
      void hm.offsetWidth; // एनिमेशन दोबारा चलाने के लिए
      hm.classList.add('show');
      if (killed) hm.classList.add('kill');
      if (killed) this.audio.kill();
      else this.audio.hit();
    }

    onEnemyKilled(enemy) {
      this.kills++;
    }

    onEnemySpotted(enemy) {
      if (!this._spottedOnce) {
        this._spottedOnce = true;
        this.sayOnce('spotted', 4.2);
      }
      if (enemy && enemy.type === 'sniper') {
        this.sayOnce('sniperHint', 4.5);
      }
    }

    onPlayerDamaged(amount, source, health) {
      this.damageFlash = Math.min(1.25, this.damageFlash + 0.5);
      if (health > 0 && health < 35) this.sayOnce('lowHealth', 3.8);
    }

    onPlayerDeath(cause) {
      if (this.state !== 'playing') return;
      this.audio.alarmStop();
      this.sayOnce('shotDead', 3.2);
      const camStart = this.camera.position.clone();
      this._startCutscene({
        mode: 'dead', t: 0, win: false, resultKey: 'failShot',
        exploded: true, explosionAge: 0,
        camStart: camStart,
        camStartQuat: this.camera.quaternion.clone(),
        camEnd: camStart.clone(), lookAt: new THREE.Vector3(-10, 5, -48)
      });
    }

    onC4Planted(target, count) {
      this.audio.pickup();
      if (count === 1) this.sayOnce('firstBomb', 4.0);
      else if (count === 2) this.sayOnce('secondBomb', 4.2);
    }

    onC4TimerStart() {
      this.phase = 'escape';
      this.world.setExtractionActive(true);
      this.world.startHeliArrival();
      this.audio.alarmStart();
      this.audio.heliStart();
      this._reinforceTimer = CFG.REINFORCE_DELAY;
      this._reinforcementsSpawned = false;
      this._lowTimeSaid = false;
      this._extractTriggered = false;
      this._heliArrivedSaid = false;
      this._flashPrompt('तीनों बम सक्रिय! हेलीपैड की तरफ भागो!');
      this.sayOnce('allBombs', 5.2);
    }

    onExplosion() {
      const cs = this.cutscene;
      if (this.state === 'cutscene' && cs && cs.mode === 'extract') {
        cs.exploded = true;
        cs.explosionAge = 0;
        return;
      }
      if (this.state !== 'playing') return;

      // टाइमर खत्म — तीनों धमाका-केंद्रों से 50m से दूर रहे तो ज़िंदा बचे
      const p = this.player.pos;
      let safe = true;
      const centers = CFG.BLAST_CENTERS;
      for (let i = 0; i < centers.length; i++) {
        if (Math.hypot(p.x - centers[i][0], p.z - centers[i][1]) <= CFG.BLAST_SAFE_DIST) {
          safe = false;
          break;
        }
      }
      if (safe) this.sayOnce('survived', 4.2);
      else this.sayOnce('blastDead', 3.2);

      this._startCutscene({
        mode: safe ? 'survive' : 'dead',
        t: 0, win: safe,
        resultKey: safe ? 'winSurvive' : 'failBlast',
        exploded: true, explosionAge: 0,
        camStart: this.camera.position.clone(),
        camStartQuat: this.camera.quaternion.clone(),
        camEnd: new THREE.Vector3(this.camera.position.x, this.camera.position.y + 3.0, this.camera.position.z),
        lookAt: new THREE.Vector3(-10, 5, -48)
      });
    }

    /* ============================================================
       HUD अपडेट
       ============================================================ */
    _updateHUD(dt) {
      const ui = this.ui;
      const st = this.state;

      // धमाके की सफेद चमक
      const fa = this.effects ? this.effects.flashAlpha : 0;
      ui.flashOverlay.style.opacity = fa > 0 ? fa.toFixed(3) : '0';

      if (st !== 'playing' && st !== 'paused' && st !== 'cutscene') {
        ui.clickToPlay.classList.add('hidden');
        return;
      }

      // चोट का लाल घेरा
      if (st === 'playing') {
        this.damageFlash = Math.max(0, this.damageFlash - dt * 1.4);
        let op = Math.min(0.8, this.damageFlash * 0.62);
        const hp = this.player.health;
        if (hp < 40 && this.player.alive) op = Math.max(op, (1 - hp / 40) * 0.38);
        ui.damageVignette.style.opacity = op.toFixed(3);
      } else if (st === 'cutscene') {
        ui.damageVignette.style.opacity = '0';
      }

      // रेडियो
      if (st === 'playing' || st === 'cutscene') {
        if (this.radioCurrent) {
          this.radioTimer -= dt;
          if (this.radioTimer <= 0) {
            this.radioCurrent = null;
            ui.radioBox.classList.remove('show');
            this.radioGap = 0.35;
          }
        } else if (this.radioGap > 0) {
          this.radioGap -= dt;
        } else if (this.radioQueue.length > 0) {
          const m = this.radioQueue.shift();
          this.radioCurrent = m;
          this.radioTimer = m.dur;
          ui.radioText.textContent = m.text;
          ui.radioBox.classList.add('show');
        }
      }

      // उद्देश्य
      const O = STORY.objectives;
      let title, sub;
      if (this.phase === 'infiltrate') {
        title = O.infiltrate.title; sub = O.infiltrate.sub;
      } else if (this.phase === 'documents') {
        title = O.documents.title + ' (' + this._docCount() + '/3)';
        sub = O.documents.sub;
      } else if (this.phase === 'control') {
        title = O.control.title + ' (' + this.c4.plantedCount + '/3)';
        sub = O.control.sub;
      } else if (this.phase === 'escape') {
        title = O.escape.title;
        sub = 'बम फटने में ' + Math.max(0, Math.ceil(this.c4.timer)) + ' सेकंड — हरे निशान वाले हेलीपैड पर भागो!';
      } else {
        title = O.done.title; sub = O.done.sub;
      }
      if (ui.objectiveTitle.textContent !== title) ui.objectiveTitle.textContent = title;
      if (ui.objectiveSub.textContent !== sub) ui.objectiveSub.textContent = sub;

      // टाइमर
      const showTimer = !!(this.c4 && this.c4.active && !this.c4.exploded);
      ui.timerPanel.style.display = showTimer ? 'block' : 'none';
      if (showTimer) {
        const secs = Math.max(0, Math.ceil(this.c4.timer));
        const sStr = String(secs);
        if (ui.c4Timer.textContent !== sStr) ui.c4Timer.textContent = sStr;
        ui.timerPanel.classList.toggle('danger', secs <= 15);
      }

      // जान
      const p = this.player;
      const pct = Math.max(0, Math.min(100, (p.health / p.maxHealth) * 100));
      ui.healthFill.style.width = pct.toFixed(1) + '%';
      const hStr = String(Math.max(0, Math.ceil(p.health)));
      if (ui.healthNum.textContent !== hStr) ui.healthNum.textContent = hStr;
      ui.healthWrap.classList.toggle('low', p.health <= 30 && p.alive);

      // हथियार
      const w = this.weapons.def();
      if (ui.weaponName.textContent !== w.name) ui.weaponName.textContent = w.name;
      if (w.type === 'melee') {
        if (ui.ammoMag.textContent !== '∞') ui.ammoMag.textContent = '∞';
        if (ui.ammoReserve.textContent !== '—') ui.ammoReserve.textContent = '—';
        ui.ammoBox.classList.remove('empty');
      } else {
        const magStr = String(w.mag), resStr = String(w.reserve);
        if (ui.ammoMag.textContent !== magStr) ui.ammoMag.textContent = magStr;
        if (ui.ammoReserve.textContent !== resStr) ui.ammoReserve.textContent = resStr;
        ui.ammoBox.classList.toggle('empty', w.mag === 0);
      }
      for (let i = 0; i < ui.slots.length; i++) {
        ui.slots[i].classList.toggle('active', i === this.weapons.active);
      }
      let hint = '';
      if (this.weapons.reloading) hint = 'रीलोड हो रहा है...';
      else if (w.type === 'gun' && w.mag === 0) hint = (w.reserve > 0) ? 'R दबाकर रीलोड करो' : 'गोलियाँ खत्म!';
      if (ui.reloadHint.textContent !== hint) ui.reloadHint.textContent = hint;
      ui.crosshair.classList.toggle('aiming', !!this.weapons.aiming && this.weapons.aimBlend > 0.4);

      // प्रॉम्प्ट और होल्ड-बार
      let promptHTML = '';
      let holdPct = 0;
      const flash = this._promptFlash;
      if (flash) {
        flash.time -= dt;
        if (flash.time <= 0) this._promptFlash = null;
      }
      if (st === 'playing') {
        const nearDoc = this._nearestDocument();
        if (this.c4.holdTarget) {
          promptHTML = '<b>E</b> दबाकर रखो — बम सक्रिय करो';
          if (this.c4.holdProgress > 0) holdPct = Math.min(100, (this.c4.holdProgress / CFG.PLANT_TIME) * 100);
        } else if (nearDoc) {
          promptHTML = '<b>E</b> गोपनीय दस्तावेज़ उठाओ';
        } else if (flash) {
          promptHTML = flash.text;
        } else {
          const pk = this._nearestPickup(true);
          if (pk) {
            promptHTML = '<b>E</b> ' + (pk.type === 'ammo' ? 'अम्मो उठाओ' : 'मेडकिट उठाओ');
          } else if (!this.world.gate.open && Math.hypot(p.pos.x, p.pos.z - this.world.GATE_Z) < 7.5) {
            promptHTML = '<b>E</b> गेट खोलो';
          }
        }
      }
      if (promptHTML) {
        if (ui.prompt.innerHTML !== promptHTML) ui.prompt.innerHTML = promptHTML;
        ui.prompt.style.display = 'block';
      } else {
        ui.prompt.style.display = 'none';
      }
      if (holdPct > 0.5) {
        ui.holdBar.style.display = 'block';
        ui.holdFill.style.width = holdPct.toFixed(1) + '%';
      } else {
        ui.holdBar.style.display = 'none';
      }

      // पॉइंटर लॉक का इशारा
      if (st === 'playing' && !this.input.locked && (this.time - this._lockTime > 0.4)) {
        ui.clickToPlay.classList.remove('hidden');
      } else {
        ui.clickToPlay.classList.add('hidden');
      }

      // मिनी-मैप (सिर्फ खेलते समय)
      if (st === 'playing') this._drawMinimap(dt);
    }

    /* ============================================================
       मिनी-मैप — कहाँ हो, बेस/पगडंडी/दुश्मन/लक्ष्य एक नज़र में
       ============================================================ */
    _drawMinimap(dt) {
      const ctx = this.ui.miniCtx;
      if (!ctx) return;
      const W = 200, H = 200;
      const X0 = -134, Z0 = -124, MW = 268, MH = 296;
      const s = H / MH;
      const ox = (W - MW * s) / 2, oz = 0;
      const X = function (x) { return ox + (x - X0) * s; };
      const Z = function (z) { return oz + (z - Z0) * s; };
      const world = this.world, p = this.player.pos, t = this.time;

      ctx.clearRect(0, 0, W, H);
      // ज़मीन
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#0c1510'); bg.addColorStop(1, '#0a100c');
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
      // ग्रिड
      ctx.strokeStyle = 'rgba(130,170,140,.07)'; ctx.lineWidth = 1;
      for (let gx = -120; gx <= 120; gx += 40) {
        ctx.beginPath(); ctx.moveTo(X(gx), 0); ctx.lineTo(X(gx), H); ctx.stroke();
      }
      for (let gz = -120; gz <= 170; gz += 40) {
        ctx.beginPath(); ctx.moveTo(0, Z(gz)); ctx.lineTo(W, Z(gz)); ctx.stroke();
      }

      // पगडंडियाँ
      if (world && world.trails) {
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        for (let ti = 0; ti < world.trails.length; ti++) {
          const tr = world.trails[ti];
          ctx.strokeStyle = 'rgba(168,144,92,.72)'; ctx.lineWidth = 2.3;
          ctx.beginPath();
          for (let i = 0; i < tr.length; i++) {
            if (i === 0) ctx.moveTo(X(tr[i][0]), Z(tr[i][1]));
            else ctx.lineTo(X(tr[i][0]), Z(tr[i][1]));
          }
          ctx.stroke();
        }
      }

      // बेस की चारदीवारी + भीतरी दीवार
      ctx.strokeStyle = 'rgba(150,165,150,.62)'; ctx.lineWidth = 1.6;
      ctx.strokeRect(X(-78), Z(-115), 156 * s, 126 * s);
      ctx.beginPath();
      ctx.moveTo(X(-75), Z(-34)); ctx.lineTo(X(-7), Z(-34));
      ctx.moveTo(X(7), Z(-34)); ctx.lineTo(X(75), Z(-34));
      ctx.stroke();
      // गेट का निशान
      ctx.strokeStyle = 'rgba(255,190,80,.8)'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(X(-5.5), Z(9.2)); ctx.lineTo(X(5.5), Z(9.2)); ctx.stroke();

      // इमारतें
      ctx.fillStyle = 'rgba(58,85,104,.78)'; ctx.fillRect(X(23), Z(-78), 30 * s, 20 * s);
      ctx.strokeStyle = '#7fa6c4'; ctx.lineWidth = 1; ctx.strokeRect(X(23), Z(-78), 30 * s, 20 * s);
      ctx.fillStyle = 'rgba(100,78,52,.82)'; ctx.fillRect(X(-45), Z(-94), 42 * s, 28 * s);
      ctx.strokeStyle = '#c9a777'; ctx.strokeRect(X(-45), Z(-94), 42 * s, 28 * s);
      ctx.font = '700 6.5px "Nirmala UI", Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(220,240,255,.85)'; ctx.fillText('अभिलेख', X(38), Z(-68));
      ctx.fillStyle = 'rgba(255,232,196,.88)'; ctx.fillText('मुख्यालय', X(-24), Z(-80));

      // हेलीपैड
      ctx.beginPath(); ctx.arc(X(38), Z(36), 10 * s, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(70,160,95,.28)'; ctx.fill();
      ctx.strokeStyle = '#62d682'; ctx.lineWidth = 1.4; ctx.stroke();
      ctx.fillStyle = '#a8f5bd'; ctx.font = '900 8px Arial, sans-serif'; ctx.fillText('H', X(38), Z(36));

      // चेकपॉइंट कैंप
      ctx.beginPath(); ctx.arc(X(-52), Z(64), 8 * s, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(190,120,60,.25)'; ctx.fill();
      ctx.strokeStyle = '#c9935e'; ctx.lineWidth = 1.2; ctx.stroke();

      // वॉचटावर
      if (world && world.towers) {
        for (let i = 0; i < world.towers.length; i++) {
          const tw = world.towers[i];
          ctx.fillStyle = '#b56b4a';
          ctx.fillRect(X(tw.x) - 2.6, Z(tw.z) - 2.6, 5.2, 5.2);
        }
      }

      // दुश्मन (ज़िंदा) — लाल बिंदु; सतर्क/लड़ाकू थोड़ा बड़ा और चमकीला
      if (this.enemies && this.enemies.enemies) {
        const es = this.enemies.enemies;
        for (let i = 0; i < es.length; i++) {
          const e = es[i];
          if (!e.alive) continue;
          const ex = X(e.pos.x), ez = Z(e.pos.z);
          const hot = (e.state === 'combat' || e.state === 'alert');
          ctx.beginPath(); ctx.arc(ex, ez, hot ? 2.9 : 2.0, 0, Math.PI * 2);
          ctx.fillStyle = hot ? '#ff5a3c' : 'rgba(232,86,70,.82)';
          ctx.fill();
          if (hot) {
            ctx.beginPath(); ctx.arc(ex, ez, 5.2 + Math.sin(t * 8) * 1.4, 0, Math.PI * 2);
            ctx.strokeStyle = 'rgba(255,90,60,.55)'; ctx.lineWidth = 1; ctx.stroke();
          }
        }
      }

      // मिशन लक्ष्य (फ़ेज़ के हिसाब से)
      const pulse = 0.5 + 0.5 * Math.sin(t * 4.2);
      const dot = function (x, z, color, r, ring) {
        const px = X(x), pz = Z(z);
        if (ring) {
          ctx.beginPath(); ctx.arc(px, pz, r + 3 + pulse * 2.2, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(255,200,80,' + (0.65 - pulse * 0.35).toFixed(2) + ')';
          ctx.lineWidth = 1.2; ctx.stroke();
        }
        ctx.beginPath(); ctx.arc(px, pz, r, 0, Math.PI * 2);
        ctx.fillStyle = color; ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.lineWidth = 1; ctx.stroke();
      };
      if (this.phase === 'infiltrate') {
        dot(0, 9.8, '#ffc24a', 3.2, true);
        dot(-75, -3, '#ffc24a', 2.8, true);
      } else if (this.phase === 'documents') {
        const ds = world.documents;
        for (let i = 0; i < ds.length; i++) if (!ds[i].collected) dot(ds[i].pos.x, ds[i].pos.z, '#ffd35c', 3, true);
      } else if (this.phase === 'control') {
        const ts = this.c4.targets;
        for (let i = 0; i < ts.length; i++) if (!ts[i].planted) dot(ts[i].pos.x, ts[i].pos.z, '#ff9348', 3, true);
      } else if (this.phase === 'escape') {
        dot(ATE.CONFIG.HELIPAD.x, ATE.CONFIG.HELIPAD.z, '#74f08e', 3.6, true);
      }

      // खिलाड़ी — दिशा दिखाने वाला तीर + नज़र का घेरा
      const px = X(p.x), pz = Z(p.z);
      const yaw = this.player.yaw;
      const ang = Math.atan2(-Math.cos(yaw), -Math.sin(yaw));
      ctx.save();
      ctx.translate(px, pz);
      const cone = ctx.createRadialGradient(0, 0, 2, 0, 0, 26);
      cone.addColorStop(0, 'rgba(120,230,255,.34)'); cone.addColorStop(1, 'rgba(120,230,255,0)');
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 26, ang - 0.48, ang + 0.48); ctx.closePath();
      ctx.fillStyle = cone; ctx.fill();
      ctx.rotate(ang);
      ctx.beginPath(); ctx.moveTo(8.5, 0); ctx.lineTo(-5.5, -5.2); ctx.lineTo(-2.8, 0); ctx.lineTo(-5.5, 5.2); ctx.closePath();
      ctx.fillStyle = '#8ff2ff'; ctx.fill();
      ctx.strokeStyle = '#04141a'; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.restore();
      ctx.beginPath(); ctx.arc(px, pz, 10 + pulse * 2, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(143,242,255,' + (0.42 - pulse * 0.25).toFixed(2) + ')'; ctx.lineWidth = 1; ctx.stroke();

      // उत्तर का निशान
      ctx.fillStyle = 'rgba(220,235,220,.7)'; ctx.font = '700 8px "Nirmala UI", Arial, sans-serif';
      ctx.textAlign = 'center'; ctx.fillText('उ', 11, 11);
    }

    /* ============================================================
       मार्कर अपडेट
       ============================================================ */
    _updateMarkers(dt) {
      const markers = this.markers;
      const playing = (this.state === 'playing');
      for (const id in markers) markers[id].mesh.visible = false;

      if (playing) {
        const pulse = Math.sin(this.time * 2.2);
        if (this.phase === 'infiltrate') {
          // सामने का गेट, या बाईं ओर टूटी दीवार
          const g = markers.gate.mesh;
          g.visible = true; g.position.set(0, 5.6 + pulse * 0.16, 9.8); g.rotation.y += dt * 1.6;
          const b = markers.breach.mesh;
          b.visible = true; b.position.set(-75, 3.0 + Math.sin(this.time * 2.2 + 1) * 0.16, -3); b.rotation.y += dt * 1.6;
        } else if (this.phase === 'documents') {
          const keys = ['doc1', 'doc2', 'doc3'];
          for (let i = 0; i < this.world.documents.length && i < 3; i++) {
            const d = this.world.documents[i];
            if (d.collected) continue;
            const m = markers[keys[i]].mesh;
            m.visible = true;
            m.position.set(d.pos.x, d.pos.y + 1.2 + Math.sin(this.time * 2.2 + i) * 0.15, d.pos.z);
            m.rotation.y += dt * 1.6;
          }
        } else if (this.phase === 'control') {
          const keys = ['bomb1', 'bomb2', 'bomb3'];
          for (let i = 0; i < this.c4.targets.length && i < 3; i++) {
            const t = this.c4.targets[i];
            if (t.planted) continue;
            const m = markers[keys[i]].mesh;
            m.visible = true;
            m.position.set(t.pos.x, t.pos.y + 1.4 + Math.sin(this.time * 2.2 + i) * 0.15, t.pos.z + 0.25);
            m.rotation.y += dt * 1.6;
          }
        } else if (this.phase === 'escape') {
          const e = markers.heli.mesh;
          e.visible = true;
          e.position.set(CFG.HELIPAD.x, 5.2 + pulse * 0.18, CFG.HELIPAD.z);
          e.rotation.y += dt * 1.6;
        }
      }

      const w = window.innerWidth, h = window.innerHeight;
      for (const id in markers) {
        const m = markers[id];
        const el = m.el;
        if (!playing || !m.mesh.visible) {
          if (el.style.display !== 'none') el.style.display = 'none';
          continue;
        }
        _v.copy(m.mesh.position).project(this.camera);
        if (_v.z > 1 || _v.z < -1 || Math.abs(_v.x) > 1.08 || Math.abs(_v.y) > 1.1) {
          if (el.style.display !== 'none') el.style.display = 'none';
          continue;
        }
        el.style.display = 'block';
        el.style.left = ((_v.x * 0.5 + 0.5) * w).toFixed(1) + 'px';
        el.style.top = ((-_v.y * 0.5 + 0.5) * h).toFixed(1) + 'px';
        const d = Math.round(Math.hypot(
          m.mesh.position.x - this.player.pos.x,
          m.mesh.position.z - this.player.pos.z
        ));
        const dStr = d + ' मी';
        if (m.distEl.textContent !== dStr) m.distEl.textContent = dStr;
      }
    }
  }

  function boot() {
    if (!ATE.game) ATE.game = new Game();
    if (ATE.game && ATE.game._fitUI) ATE.game._fitUI();
    if (ATE.Assets) {
      ATE.Assets.onReady = function (key, gltf) {
        if (ATE.game) ATE.game._onAssetReady(key, gltf);
      };
      ATE.Assets.init();
    }
  }
  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
