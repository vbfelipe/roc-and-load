/**
 * MobileTouchHUD provides a responsive multi-touch FPS control layer for mobile devices:
 *  - Left virtual 360° analog stick (proportional walk/strafe movement)
 *  - Right-side multi-touch free-look surface (with precision + swipe acceleration)
 *  - Fire button (tap for semi-auto, hold + drag-aim for full-auto / rotary minigun)
 *  - ADS (Mirar) button (hybrid tap-toggle + hold + drag-aim)
 *  - Reload, Jump, and hybrid Tap-Toggle / Hold Sprint buttons
 *  - Contextual Interact button (Phone / Safe Door / Supply Crate), Weapon Wheel button, and Pause button
 */
export class MobileTouchHUD {
  constructor({
    input,
    mobileManager,
    weaponSystem,
    weaponWheel,
    hud,
    introSequence,
    onPause,
  } = {}) {
    this.input = input;
    this.mobileManager = mobileManager;
    this.weaponSystem = weaponSystem;
    this.weaponWheel = weaponWheel;
    this.hud = hud;
    this.introSequence = introSequence;
    this.onPause = onPause;

    this.rootEl = null;
    this.lookZoneEl = null;
    this.stickHitEl = null;
    this.stickBaseEl = null;
    this.stickKnobEl = null;

    this.fireBtnEl = null;
    this.adsBtnEl = null;
    this.reloadBtnEl = null;
    this.jumpBtnEl = null;
    this.sprintBtnEl = null;
    this.interactBtnEl = null;
    this.weaponBtnEl = null;
    this.weaponBtnLabelEl = null;
    this.pauseBtnEl = null;

    // Active multi-touch identifiers
    this._stickTouchId = null;
    this._stickCenterX = 0;
    this._stickCenterY = 0;
    this._stickMaxRadius = 46;

    this._lookTouchId = null;
    this._lookLastX = 0;
    this._lookLastY = 0;

    this._fireTouchId = null;
    this._fireLastX = 0;
    this._fireLastY = 0;

    this._adsTouchId = null;
    this._adsDownAt = 0;
    this._adsToggledBeforeDown = false;
    this._adsLastX = 0;
    this._adsLastY = 0;
    this.adsLocked = false;
    this._lastTrackedWeapon = null;

    this._jumpTouchId = null;
    this._sprintTouchId = null;
    this._sprintDownAt = 0;
    this._sprintToggledBeforeDown = false;
    this.sprintLocked = false;
    this._idleStickSince = 0;

    this._weaponTouchId = null;
    this._weaponStartX = 0;
    this._weaponStartY = 0;
    this._weaponDraggedWheel = false;

    this._gameState = 'MAIN_MENU';
    this._lastVisible = null;
    this._lastReloadUrgent = null;
    this._lastReloadDim = null;
    this._lastFireUnarmed = null;
    this._lastAdsDim = null;
    this._lastInteractShown = null;
    this._lastWeaponBtnState = '';

    this._buildDOM();
    this._bindTouchHandlers();

    if (this.input && typeof this.input.onClear === 'function') {
      this.input.onClear(() => this.resetTouches());
    }

    if (typeof window !== 'undefined') {
      window.__rocTouchHUD = this;
    }
  }

  _buildDOM() {
    if (typeof document === 'undefined') return;
    const existing = document.getElementById('mobile-touch-hud');
    if (existing) existing.remove();

    const root = document.createElement('div');
    root.id = 'mobile-touch-hud';
    root.className = 'mobile-touch-hud hidden';
    root.setAttribute('aria-label', 'Controles de Toque');

    root.innerHTML = `
      <!-- Fullscreen background touch-look surface (captures drags outside buttons/stick) -->
      <div id="touch-look-zone" class="touch-look-zone"></div>

      <!-- Top-Left Pause Button -->
      <button id="touch-btn-pause" type="button" class="touch-utility-btn touch-pause-btn" aria-label="Pausar">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
          <rect x="6" y="4" width="4.2" height="16" rx="1.2"></rect>
          <rect x="13.8" y="4" width="4.2" height="16" rx="1.2"></rect>
        </svg>
      </button>

      <!-- Left Virtual 360° Analog Stick -->
      <div id="touch-stick-hit" class="touch-stick-hit">
        <div id="touch-stick-base" class="touch-stick-base">
          <span class="stick-dir stick-dir-up">▲</span>
          <span class="stick-dir stick-dir-down">▼</span>
          <span class="stick-dir stick-dir-left">◄</span>
          <span class="stick-dir stick-dir-right">►</span>
          <div class="touch-stick-inner-ring"></div>
          <div id="touch-stick-knob" class="touch-stick-knob">
            <div class="touch-stick-knob-core"></div>
          </div>
        </div>
      </div>

      <!-- Bottom-Center Weapon Switch / Radial Wheel Pill -->
      <button id="touch-btn-weapon" type="button" class="touch-weapon-pill hidden" aria-label="Armas">
        <svg viewBox="0 0 28 18" width="20" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M2 7h19l3 2.5v2.5H15l-2 4H9l1.2-4H5l-2 4H1l1-9z" fill="currentColor" stroke="none"/>
        </svg>
        <span id="touch-weapon-label">ARMAS</span>
      </button>

      <!-- Contextual Interact Button (Phone / Safe Room Door / Supply Crate) -->
      <button id="touch-btn-interact" type="button" class="touch-action-btn touch-btn-interact hidden" aria-label="Interagir">
        <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M18 11V6a2 2 0 0 0-2-2v0a2 2 0 0 0-2 2v0"/>
          <path d="M14 10V4a2 2 0 0 0-2-2v0a2 2 0 0 0-2 2v2"/>
          <path d="M10 10.5V6a2 2 0 0 0-2-2v0a2 2 0 0 0-2 2v8"/>
          <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/>
        </svg>
        <span class="touch-btn-sub">INTERAGIR</span>
      </button>

      <!-- Right Action Cluster: Fire + 4-Button Arc (Reload, Sprint, ADS/Mirar, Jump) -->
      <div class="touch-right-cluster">
        <button id="touch-btn-jump" type="button" class="touch-action-btn touch-btn-secondary touch-btn-jump" aria-label="Pular">
          <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <polyline points="17 11 12 6 7 11"></polyline>
            <polyline points="17 17 12 12 7 17"></polyline>
          </svg>
          <span class="touch-btn-sub">PULAR</span>
        </button>

        <button id="touch-btn-ads" type="button" class="touch-action-btn touch-btn-secondary touch-btn-ads" aria-label="Mirar">
          <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="7.5"></circle>
            <line x1="12" y1="2" x2="12" y2="6.5"></line>
            <line x1="12" y1="17.5" x2="12" y2="22"></line>
            <line x1="2" y1="12" x2="6.5" y2="12"></line>
            <line x1="17.5" y1="12" x2="22" y2="12"></line>
            <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"></circle>
          </svg>
          <span class="touch-btn-sub">MIRAR</span>
        </button>

        <button id="touch-btn-sprint" type="button" class="touch-action-btn touch-btn-secondary touch-btn-sprint" aria-label="Correr">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" fill="currentColor" fill-opacity="0.22"></polygon>
          </svg>
          <span class="touch-btn-sub">CORRER</span>
        </button>

        <button id="touch-btn-reload" type="button" class="touch-action-btn touch-btn-secondary touch-btn-reload" aria-label="Recarregar">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M21 12a9 9 0 1 1-2.64-6.36"></path>
            <polyline points="21 3 21 9 15 9"></polyline>
          </svg>
          <span class="touch-btn-sub">RELOAD</span>
        </button>

        <button id="touch-btn-fire" type="button" class="touch-action-btn touch-btn-fire" aria-label="Atirar">
          <div class="fire-reticle-ring">
            <svg viewBox="0 0 36 36" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true">
              <circle cx="18" cy="18" r="9.5"></circle>
              <circle cx="18" cy="18" r="2.6" fill="currentColor" stroke="none"></circle>
              <line x1="18" y1="3.5" x2="18" y2="8.5"></line>
              <line x1="18" y1="27.5" x2="18" y2="32.5"></line>
              <line x1="3.5" y1="18" x2="8.5" y2="18"></line>
              <line x1="27.5" y1="18" x2="32.5" y2="18"></line>
            </svg>
          </div>
          <span class="touch-btn-sub touch-fire-sub">ATIRAR</span>
        </button>
      </div>
    `;

    document.body.appendChild(root);

    this.rootEl = root;
    this.lookZoneEl = root.querySelector('#touch-look-zone');
    this.stickHitEl = root.querySelector('#touch-stick-hit');
    this.stickBaseEl = root.querySelector('#touch-stick-base');
    this.stickKnobEl = root.querySelector('#touch-stick-knob');

    this.fireBtnEl = root.querySelector('#touch-btn-fire');
    this.adsBtnEl = root.querySelector('#touch-btn-ads');
    this.reloadBtnEl = root.querySelector('#touch-btn-reload');
    this.jumpBtnEl = root.querySelector('#touch-btn-jump');
    this.sprintBtnEl = root.querySelector('#touch-btn-sprint');
    this.interactBtnEl = root.querySelector('#touch-btn-interact');
    this.weaponBtnEl = root.querySelector('#touch-btn-weapon');
    this.weaponBtnLabelEl = root.querySelector('#touch-weapon-label');
    this.pauseBtnEl = root.querySelector('#touch-btn-pause');
  }

  _applyLookDelta(dx, dy) {
    if (!this.input) return;
    const speed = Math.hypot(dx, dy);
    const isAiming = Boolean(this._adsTouchId !== null || this.adsLocked);
    // Slightly finer precision while aiming down sights (ADS)
    const sensScale = isAiming ? 0.72 : 1.0;
    const accel = (3.2 + Math.min(2.6, speed * 0.085)) * sensScale;
    this.input.addTouchLookDelta(dx * accel, dy * accel);
  }

  _updateStickFromPoint(clientX, clientY) {
    const dx = clientX - this._stickCenterX;
    const dy = clientY - this._stickCenterY;
    const dist = Math.hypot(dx, dy);
    const maxR = Math.max(28, this._stickMaxRadius);

    let clampedX = dx;
    let clampedY = dy;
    if (dist > maxR) {
      const inv = maxR / dist;
      clampedX *= inv;
      clampedY *= inv;
    }

    if (this.stickKnobEl) {
      this.stickKnobEl.style.transform = `translate3d(${clampedX.toFixed(1)}px, ${clampedY.toFixed(1)}px, 0)`;
    }

    const normMag = Math.min(1, dist / maxR);
    const deadzone = 0.11;
    if (normMag <= deadzone) {
      this.input?.setVirtualMove(0, 0);
      return;
    }

    const remapped = (normMag - deadzone) / (1 - deadzone);
    const dirX = dist > 1e-5 ? dx / dist : 0;
    const dirY = dist > 1e-5 ? dy / dist : 0;
    const moveX = dirX * remapped;
    const moveZ = -dirY * remapped; // Screen up (-Y) maps to forward (+Z)
    this.input?.setVirtualMove(moveX, moveZ);

    // Pulling backward cancels sprint lock automatically
    if (this.sprintLocked && moveZ < -0.25 && this._sprintTouchId === null) {
      this.sprintLocked = false;
      this._syncSprintState();
    }
  }

  _syncSprintState() {
    const active = this._sprintTouchId !== null || this.sprintLocked;
    this.input?.setVirtualSprint(active);
    if (this.sprintBtnEl) {
      this.sprintBtnEl.classList.toggle('is-active', active);
      this.sprintBtnEl.classList.toggle('is-locked', this.sprintLocked);
    }
  }

  _syncAdsState() {
    const ws = this.weaponSystem;
    const canAim = Boolean(ws && !ws.isUnarmed && !ws.isControlsLocked() && !ws.isReloading);
    if (!canAim) {
      this.adsLocked = false;
    }
    const active = canAim && (this._adsTouchId !== null || this.adsLocked);
    this.input?.setVirtualAim(active);
    if (this.adsBtnEl) {
      this.adsBtnEl.classList.toggle('is-active', active);
      this.adsBtnEl.classList.toggle('is-locked', canAim && this.adsLocked);
    }
  }

  _bindTouchHandlers() {
    if (!this.rootEl) return;

    // 1. Left Analog Stick Multi-Touch
    if (this.stickHitEl) {
      this.stickHitEl.addEventListener('touchstart', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (this._stickTouchId !== null) return;
        const t = e.changedTouches[0];
        if (!t) return;

        this._stickTouchId = t.identifier;
        if (this.stickBaseEl) {
          const rect = this.stickBaseEl.getBoundingClientRect();
          this._stickCenterX = rect.left + rect.width * 0.5;
          this._stickCenterY = rect.top + rect.height * 0.5;
          this._stickMaxRadius = Math.max(30, rect.width * 0.38);
          this.stickBaseEl.classList.add('is-active');
        } else {
          this._stickCenterX = t.clientX;
          this._stickCenterY = t.clientY;
          this._stickMaxRadius = 44;
        }
        this._updateStickFromPoint(t.clientX, t.clientY);
      }, { passive: false });

      const onStickMove = (e) => {
        if (this._stickTouchId === null) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.identifier === this._stickTouchId) {
            e.preventDefault();
            this._updateStickFromPoint(t.clientX, t.clientY);
            break;
          }
        }
      };

      const onStickEnd = (e) => {
        if (this._stickTouchId === null) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.identifier === this._stickTouchId) {
            this._stickTouchId = null;
            this.input?.setVirtualMove(0, 0);
            if (this.stickKnobEl) {
              this.stickKnobEl.style.transform = 'translate3d(0px, 0px, 0)';
            }
            if (this.stickBaseEl) {
              this.stickBaseEl.classList.remove('is-active');
            }
            break;
          }
        }
      };

      window.addEventListener('touchmove', onStickMove, { passive: false });
      window.addEventListener('touchend', onStickEnd, { passive: true });
      window.addEventListener('touchcancel', onStickEnd, { passive: true });
    }

    // 2. Background Camera Look Surface
    if (this.lookZoneEl) {
      this.lookZoneEl.addEventListener('touchstart', (e) => {
        e.preventDefault();
        if (this._lookTouchId !== null) return;
        const t = e.changedTouches[0];
        if (!t) return;
        this._lookTouchId = t.identifier;
        this._lookLastX = t.clientX;
        this._lookLastY = t.clientY;
      }, { passive: false });

      const onLookMove = (e) => {
        if (this._lookTouchId === null) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.identifier === this._lookTouchId) {
            e.preventDefault();
            const dx = t.clientX - this._lookLastX;
            const dy = t.clientY - this._lookLastY;
            this._lookLastX = t.clientX;
            this._lookLastY = t.clientY;
            if (this.weaponWheel?.isOpen) {
              this.weaponWheel.handleMouseMove(dx * 1.4, dy * 1.4);
            } else {
              this._applyLookDelta(dx, dy);
            }
            break;
          }
        }
      };

      const onLookEnd = (e) => {
        if (this._lookTouchId === null) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          if (e.changedTouches[i].identifier === this._lookTouchId) {
            this._lookTouchId = null;
            break;
          }
        }
      };

      window.addEventListener('touchmove', onLookMove, { passive: false });
      window.addEventListener('touchend', onLookEnd, { passive: true });
      window.addEventListener('touchcancel', onLookEnd, { passive: true });
    }

    // 3. Primary FIRE Button (supports tap fire, full-auto hold, AND drag-to-aim while firing!)
    if (this.fireBtnEl) {
      this.fireBtnEl.addEventListener('touchstart', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const t = e.changedTouches[0];
        if (!t) return;

        // If Roc has unlocked USP during explosion ambush but hasn't equipped it yet, auto-draw on trigger pull!
        if (
          this.weaponSystem &&
          this.weaponSystem.isUnarmed &&
          !this.weaponSystem.isControlsLocked() &&
          this.weaponSystem.unlockedWeapons?.size > 0
        ) {
          const firstGun = Array.from(this.weaponSystem.unlockedWeapons)[0];
          this.weaponSystem.equipUnlockedWeaponFromUnarmed(firstGun);
          this.weaponWheel?.refreshVisuals?.();
        }

        this._fireTouchId = t.identifier;
        this._fireLastX = t.clientX;
        this._fireLastY = t.clientY;
        this.fireBtnEl.classList.add('is-pressed');
        this.input?.setVirtualFire(true);
      }, { passive: false });

      const onFireMove = (e) => {
        if (this._fireTouchId === null) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.identifier === this._fireTouchId) {
            e.preventDefault();
            const dx = t.clientX - this._fireLastX;
            const dy = t.clientY - this._fireLastY;
            this._fireLastX = t.clientX;
            this._fireLastY = t.clientY;
            this._applyLookDelta(dx, dy);
            break;
          }
        }
      };

      const onFireEnd = (e) => {
        if (this._fireTouchId === null) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          if (e.changedTouches[i].identifier === this._fireTouchId) {
            this._fireTouchId = null;
            this.fireBtnEl?.classList.remove('is-pressed');
            this.input?.setVirtualFire(false);
            break;
          }
        }
      };

      window.addEventListener('touchmove', onFireMove, { passive: false });
      window.addEventListener('touchend', onFireEnd, { passive: true });
      window.addEventListener('touchcancel', onFireEnd, { passive: true });
    }

    // 4. ADS / MIRAR Button (Hybrid: Quick tap toggles ADS lock; Hold aims while pressed; Drag rotates camera)
    if (this.adsBtnEl) {
      this.adsBtnEl.addEventListener('touchstart', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const t = e.changedTouches[0];
        if (!t) return;
        const ws = this.weaponSystem;
        if (!ws || ws.isUnarmed || ws.isControlsLocked() || ws.isReloading) return;

        this._adsTouchId = t.identifier;
        this._adsDownAt = performance.now();
        this._adsToggledBeforeDown = this.adsLocked;
        this._adsLastX = t.clientX;
        this._adsLastY = t.clientY;
        this._syncAdsState();
      }, { passive: false });

      const onAdsMove = (e) => {
        if (this._adsTouchId === null) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.identifier === this._adsTouchId) {
            e.preventDefault();
            const dx = t.clientX - this._adsLastX;
            const dy = t.clientY - this._adsLastY;
            this._adsLastX = t.clientX;
            this._adsLastY = t.clientY;
            this._applyLookDelta(dx, dy);
            break;
          }
        }
      };

      const onAdsEnd = (e) => {
        if (this._adsTouchId === null) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          if (e.changedTouches[i].identifier === this._adsTouchId) {
            this._adsTouchId = null;
            const heldMs = performance.now() - this._adsDownAt;
            if (heldMs < 240) {
              this.adsLocked = !this._adsToggledBeforeDown;
            } else {
              this.adsLocked = false;
            }
            this._syncAdsState();
            break;
          }
        }
      };

      window.addEventListener('touchmove', onAdsMove, { passive: false });
      window.addEventListener('touchend', onAdsEnd, { passive: true });
      window.addEventListener('touchcancel', onAdsEnd, { passive: true });
    }

    // 5. RELOAD Button
    if (this.reloadBtnEl) {
      this.reloadBtnEl.addEventListener('touchstart', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.reloadBtnEl.classList.add('is-pressed');
        if (this.weaponSystem && !this.weaponSystem.isUnarmed && !this.weaponSystem.isReloading) {
          if (this.weaponSystem.currentAmmo < this.weaponSystem.maxAmmo) {
            this.adsLocked = false;
            this._syncAdsState();
            this.weaponSystem.startReload();
          }
        }
      }, { passive: false });

      const clearReloadPress = () => this.reloadBtnEl?.classList.remove('is-pressed');
      this.reloadBtnEl.addEventListener('touchend', clearReloadPress, { passive: true });
      this.reloadBtnEl.addEventListener('touchcancel', clearReloadPress, { passive: true });
    }

    // 6. JUMP Button (also advances Phone Dialogue if pressed during a phone call)
    if (this.jumpBtnEl) {
      this.jumpBtnEl.addEventListener('touchstart', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const t = e.changedTouches[0];
        if (t) this._jumpTouchId = t.identifier;
        this.jumpBtnEl.classList.add('is-pressed');

        if (this.introSequence && this.introSequence.state === 'PHONE_ANSWERED') {
          this.introSequence._handleDialogueSpaceSkip?.();
          return;
        }
        this.input?.setVirtualKey('Space', true);
      }, { passive: false });

      const onJumpEnd = (e) => {
        if (this._jumpTouchId === null) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          if (e.changedTouches[i].identifier === this._jumpTouchId) {
            this._jumpTouchId = null;
            this.jumpBtnEl?.classList.remove('is-pressed');
            this.input?.setVirtualKey('Space', false);
            break;
          }
        }
      };
      window.addEventListener('touchend', onJumpEnd, { passive: true });
      window.addEventListener('touchcancel', onJumpEnd, { passive: true });
    }

    // 7. SPRINT Button (Hybrid: Quick tap toggles Sprint Lock; Long press holds Sprint)
    if (this.sprintBtnEl) {
      this.sprintBtnEl.addEventListener('touchstart', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const t = e.changedTouches[0];
        if (!t) return;
        this._sprintTouchId = t.identifier;
        this._sprintDownAt = performance.now();
        this._sprintToggledBeforeDown = this.sprintLocked;
        this._syncSprintState();
      }, { passive: false });

      const onSprintEnd = (e) => {
        if (this._sprintTouchId === null) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          if (e.changedTouches[i].identifier === this._sprintTouchId) {
            this._sprintTouchId = null;
            const heldMs = performance.now() - this._sprintDownAt;
            if (heldMs < 240) {
              this.sprintLocked = !this._sprintToggledBeforeDown;
            } else {
              this.sprintLocked = false;
            }
            this._syncSprintState();
            break;
          }
        }
      };
      window.addEventListener('touchend', onSprintEnd, { passive: true });
      window.addEventListener('touchcancel', onSprintEnd, { passive: true });
    }

    // 8. Contextual INTERACT Button (Phone / Safe Room Door / Supply Crate)
    if (this.interactBtnEl) {
      const triggerInteract = (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.interactBtnEl.classList.add('is-pressed');
        this.input?.triggerVirtualKeyPress('KeyF');
        this.input?.triggerVirtualKeyPress('f');
        setTimeout(() => this.interactBtnEl?.classList.remove('is-pressed'), 140);
      };
      this.interactBtnEl.addEventListener('touchstart', triggerInteract, { passive: false });
      this.interactBtnEl.addEventListener('click', triggerInteract);
    }

    // 9. Weapon Switch / Radial Wheel Pill (ARMAS)
    if (this.weaponBtnEl) {
      this.weaponBtnEl.addEventListener('touchstart', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const t = e.changedTouches[0];
        if (!t || !this.weaponSystem) return;

        this.adsLocked = false;
        this._syncAdsState();

        // If unarmed and only 1 weapon unlocked (e.g. initial HK USP), draw it immediately!
        const unlockedCount = this.weaponSystem.unlockedWeapons ? this.weaponSystem.unlockedWeapons.size : 0;
        if (this.weaponSystem.isUnarmed && unlockedCount === 1) {
          const onlyGun = Array.from(this.weaponSystem.unlockedWeapons)[0];
          this.weaponSystem.equipUnlockedWeaponFromUnarmed(onlyGun);
          this.weaponWheel?.refreshVisuals?.();
          return;
        }

        this._weaponTouchId = t.identifier;
        this._weaponStartX = t.clientX;
        this._weaponStartY = t.clientY;
        this._weaponDraggedWheel = false;

        if (this.weaponWheel) {
          if (this.weaponWheel.isOpen) {
            this.weaponWheel.close(false);
            this._weaponTouchId = null;
          } else {
            this.weaponWheel.open();
          }
        }
      }, { passive: false });

      const onWeaponMove = (e) => {
        if (this._weaponTouchId === null || !this.weaponWheel?.isOpen) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.identifier === this._weaponTouchId) {
            const dx = t.clientX - this._weaponStartX;
            const dy = t.clientY - this._weaponStartY;
            if (Math.hypot(dx, dy) > 18) {
              this._weaponDraggedWheel = true;
            }
            this._weaponStartX = t.clientX;
            this._weaponStartY = t.clientY;
            this.weaponWheel.handleMouseMove(dx * 1.6, dy * 1.6);
            break;
          }
        }
      };

      const onWeaponEnd = (e) => {
        if (this._weaponTouchId === null) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          if (e.changedTouches[i].identifier === this._weaponTouchId) {
            this._weaponTouchId = null;
            if (this._weaponDraggedWheel && this.weaponWheel?.isOpen) {
              this.weaponWheel.close(true);
            }
            break;
          }
        }
      };

      window.addEventListener('touchmove', onWeaponMove, { passive: false });
      window.addEventListener('touchend', onWeaponEnd, { passive: true });
      window.addEventListener('touchcancel', onWeaponEnd, { passive: true });
    }

    // 10. Pause Button
    if (this.pauseBtnEl) {
      const triggerPause = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (this.weaponWheel?.isOpen) {
          this.weaponWheel.close(false);
        }
        this.onPause?.();
      };
      this.pauseBtnEl.addEventListener('touchstart', triggerPause, { passive: false });
      this.pauseBtnEl.addEventListener('click', triggerPause);
    }
  }

  resetTouches() {
    this._stickTouchId = null;
    this._lookTouchId = null;
    this._fireTouchId = null;
    this._adsTouchId = null;
    this._jumpTouchId = null;
    this._sprintTouchId = null;
    this._weaponTouchId = null;
    this.sprintLocked = false;
    this.adsLocked = false;

    if (this.stickKnobEl) {
      this.stickKnobEl.style.transform = 'translate3d(0px, 0px, 0)';
    }
    this.stickBaseEl?.classList.remove('is-active');
    this.fireBtnEl?.classList.remove('is-pressed');
    this.adsBtnEl?.classList.remove('is-active', 'is-locked');
    this.reloadBtnEl?.classList.remove('is-pressed');
    this.jumpBtnEl?.classList.remove('is-pressed');
    this.sprintBtnEl?.classList.remove('is-active', 'is-locked');
    this.interactBtnEl?.classList.remove('is-pressed');
  }

  setGameState(state) {
    this._gameState = state;
    if (state !== 'PLAYING') {
      this.resetTouches();
    }
    this.update(0);
  }

  update(delta = 0) {
    if (!this.rootEl) return;

    const isMobileLandscapePlaying = Boolean(
      this.mobileManager?.isMobile &&
      !this.mobileManager?.isPortrait &&
      this._gameState === 'PLAYING' &&
      !window.isGunShopOpen &&
      !window.isDevToolsModalOpen
    );

    if (this._lastVisible !== isMobileLandscapePlaying) {
      this._lastVisible = isMobileLandscapePlaying;
      this.rootEl.classList.toggle('hidden', !isMobileLandscapePlaying);
      if (!isMobileLandscapePlaying) {
        this.resetTouches();
      }
    }

    if (!isMobileLandscapePlaying) return;

    // Auto-release Sprint Lock if player stops moving the analog stick for > 0.4s
    if (this.sprintLocked && this._sprintTouchId === null) {
      const moving = Math.hypot(this.input?.virtualMoveX || 0, this.input?.virtualMoveZ || 0) > 0.15;
      if (!moving) {
        this._idleStickSince += delta;
        if (this._idleStickSince >= 0.42) {
          this.sprintLocked = false;
          this._idleStickSince = 0;
          this._syncSprintState();
        }
      } else {
        this._idleStickSince = 0;
      }
    }

    // Sync contextual Interact button with HUD interact prompt state
    const showInteract = Boolean(this.hud?._interactActive);
    if (this._lastInteractShown !== showInteract && this.interactBtnEl) {
      this._lastInteractShown = showInteract;
      this.interactBtnEl.classList.toggle('hidden', !showInteract);
    }

    // Sync Fire, ADS & Reload visual states with equipped weapon / ammo
    const ws = this.weaponSystem;
    if (ws) {
      const unarmedOrSafe = Boolean(ws.isUnarmed || ws.isControlsLocked());
      const unlockedCount = ws.unlockedWeapons ? ws.unlockedWeapons.size : 0;
      const canDrawFirstGun = ws.isUnarmed && !ws.isControlsLocked() && unlockedCount > 0;
      const dimFire = unarmedOrSafe && !canDrawFirstGun;

      // Auto-release ADS Lock if weapon switched, reloaded, or disarmed
      if (this._lastTrackedWeapon !== ws.currentWeapon) {
        this._lastTrackedWeapon = ws.currentWeapon;
        if (this.adsLocked) {
          this.adsLocked = false;
          this._syncAdsState();
        }
      } else if ((unarmedOrSafe || ws.isReloading) && (this.adsLocked || this.input?.isMouseDown(2))) {
        this.adsLocked = false;
        this._syncAdsState();
      }

      if (this._lastFireUnarmed !== dimFire && this.fireBtnEl) {
        this._lastFireUnarmed = dimFire;
        this.fireBtnEl.classList.toggle('is-dimmed', dimFire);
      }

      const dimAds = unarmedOrSafe || ws.isReloading;
      if (this._lastAdsDim !== dimAds && this.adsBtnEl) {
        this._lastAdsDim = dimAds;
        this.adsBtnEl.classList.toggle('is-dimmed', dimAds);
      }

      const isUrgentReload = !unarmedOrSafe && !ws.isReloading && ws.currentAmmo === 0;
      const isDimReload = unarmedOrSafe || ws.isReloading || ws.currentAmmo >= ws.maxAmmo;
      if (this._lastReloadUrgent !== isUrgentReload && this.reloadBtnEl) {
        this._lastReloadUrgent = isUrgentReload;
        this.reloadBtnEl.classList.toggle('is-urgent', isUrgentReload);
      }
      if (this._lastReloadDim !== isDimReload && this.reloadBtnEl) {
        this._lastReloadDim = isDimReload;
        this.reloadBtnEl.classList.toggle('is-dimmed', isDimReload);
      }

      // Sync Weapon Switch pill (consistently named ARMAS)
      const hideWeaponBtn = Boolean(
        ws.isControlsLocked() ||
        unlockedCount === 0 ||
        (this.introSequence && this.introSequence.state === 'PHONE_ANSWERED')
      );
      const needsInitialEquip = !hideWeaponBtn && ws.isUnarmed && unlockedCount > 0;
      const weaponStateKey = hideWeaponBtn ? 'hidden' : (needsInitialEquip ? 'equip' : 'arsenal');

      if (this._lastWeaponBtnState !== weaponStateKey && this.weaponBtnEl) {
        this._lastWeaponBtnState = weaponStateKey;
        this.weaponBtnEl.classList.toggle('hidden', hideWeaponBtn);
        this.weaponBtnEl.classList.toggle('is-pulse-equip', needsInitialEquip);
      }
    }
  }
}
