/**
 * InputManager handles raw mouse input via the Pointer Lock API,
 * mouse button clicks, and keyboard movement state with zero GC overhead.
 */
export class InputManager {
  constructor(canvasElement) {
    this.canvas = canvasElement;
    this.isLocked = false;
    this.isMobileTouch = false;

    // Keyboard state
    this.keys = {};
    this.justPressedKeys = {};

    // Virtual mobile analog & button state
    this.virtualMoveX = 0;
    this.virtualMoveZ = 0;
    this.virtualSprint = false;

    // Mouse / touch look movement deltas
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;

    // Mouse buttons (0 = LMB / Fire, 2 = RMB / ADS)
    this.mouseButtons = {};

    // Mouse wheel delta
    this.wheelDelta = 0;

    // Reusable delta object to avoid GC
    this._deltaOutput = { x: 0, y: 0 };

    // Listeners and callbacks
    this.onLockCallbacks = [];
    this.onUnlockCallbacks = [];
    this.onClearCallbacks = [];

    this._initListeners();
  }

  _initListeners() {
    // Keyboard events
    window.addEventListener('keydown', (e) => {
      const code = e.code || e.key;
      if (code && !this.keys[code]) {
        this.justPressedKeys[code] = true;
      }
      if (code) this.keys[code] = true;

      if (e.key) {
        const k = e.key.toLowerCase();
        if (!this.keys[k]) {
          this.justPressedKeys[k] = true;
        }
        this.keys[k] = true;
      }
    });

    window.addEventListener('keyup', (e) => {
      const code = e.code || e.key;
      if (code) {
        this.keys[code] = false;
        this.justPressedKeys[code] = false;
      }
      if (e.key) {
        const k = e.key.toLowerCase();
        this.keys[k] = false;
        this.justPressedKeys[k] = false;
      }
    });

    // Mouse button events (strictly gated by pointer lock to prevent menu clicks bleeding through)
    window.addEventListener('mousedown', (e) => {
      if (!this.isLocked) return;
      this.mouseButtons[e.button] = true;
    });

    window.addEventListener('mouseup', (e) => {
      if (!this.isLocked) return;
      this.mouseButtons[e.button] = false;
    });

    // Prevent context menu when ADS (right click)
    window.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });

    // Raw mouse movement
    window.addEventListener('mousemove', (e) => {
      if (!this.isLocked) return;
      this.mouseDeltaX += e.movementX || 0;
      this.mouseDeltaY += e.movementY || 0;
    });

    // Mouse scroll wheel for cycling unlocked weapons
    window.addEventListener('wheel', (e) => {
      if (!this.isLocked) return;
      this.wheelDelta += e.deltaY;
    }, { passive: true });

    // Pointer Lock change events
    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === this.canvas;
      this.isLocked = locked;

      if (locked) {
        this.onLockCallbacks.forEach(cb => cb());
      } else {
        // Clear inputs on unlock
        this.clearInputs();
        this.onUnlockCallbacks.forEach(cb => cb());
      }
    });

    document.addEventListener('pointerlockerror', (err) => {
      console.warn('Pointer Lock Error:', err);
    });
  }

  clearInputs() {
    this.keys = {};
    this.justPressedKeys = {};
    this.virtualMoveX = 0;
    this.virtualMoveZ = 0;
    this.virtualSprint = false;
    this.mouseButtons = {};
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
    this.wheelDelta = 0;
    for (let i = 0; i < this.onClearCallbacks.length; i++) {
      this.onClearCallbacks[i]();
    }
  }

  onClear(callback) {
    if (typeof callback === 'function') {
      this.onClearCallbacks.push(callback);
    }
  }

  setMobileTouchMode(enabled) {
    this.isMobileTouch = !!enabled;
    if (this.isMobileTouch && this.isLocked && document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch (e) { }
    }
  }

  /**
   * Returns true when active gameplay controls should be accepted:
   * - On mobile touch devices: active whenever not blocked by portrait orientation overlay.
   * - On desktop: strictly gated by Pointer Lock on the game canvas.
   */
  isGameplayInputAllowed() {
    if (typeof window !== 'undefined' && window.isPortraitBlocked) {
      return false;
    }
    if (this.isMobileTouch) {
      return true;
    }
    return this.isLocked && document.pointerLockElement !== null;
  }

  setVirtualMove(x = 0, z = 0) {
    this.virtualMoveX = Math.max(-1, Math.min(1, Number(x) || 0));
    this.virtualMoveZ = Math.max(-1, Math.min(1, Number(z) || 0));
  }

  setVirtualSprint(active) {
    this.virtualSprint = !!active;
  }

  addTouchLookDelta(dx = 0, dy = 0) {
    this.mouseDeltaX += dx;
    this.mouseDeltaY += dy;
  }

  setVirtualFire(down) {
    this.mouseButtons[0] = !!down;
  }

  setVirtualAim(down) {
    this.mouseButtons[2] = !!down;
  }

  setVirtualKey(code, down) {
    const isDown = !!down;
    if (isDown && !this.keys[code]) {
      this.justPressedKeys[code] = true;
    }
    this.keys[code] = isDown;
    if (!isDown) {
      this.justPressedKeys[code] = false;
    }
  }

  triggerVirtualKeyPress(code) {
    this.justPressedKeys[code] = true;
  }

  requestLock() {
    if (this.isMobileTouch) {
      // Touch devices do not use Pointer Lock (avoids mobile browser cursor lock toasts & iOS errors)
      return;
    }
    if (!this.isLocked && this.canvas && typeof this.canvas.requestPointerLock === 'function') {
      try {
        const lockPromise = this.canvas.requestPointerLock({
          unadjustedMovement: true // Raw high-precision mouse input if supported
        });
        if (lockPromise && typeof lockPromise.catch === 'function') {
          lockPromise.catch(() => {
            try { this.canvas.requestPointerLock(); } catch (e) { }
          });
        }
      } catch (e) {
        try { this.canvas.requestPointerLock(); } catch (err) { }
      }
    }
  }

  exitLock() {
    if (this.isLocked) {
      document.exitPointerLock();
    }
  }

  onLock(callback) {
    this.onLockCallbacks.push(callback);
  }

  onUnlock(callback) {
    this.onUnlockCallbacks.push(callback);
  }

  isKeyDown(code) {
    return !!this.keys[code];
  }

  /**
   * Consumes a single key-press event. Returns true once per physical keydown.
   */
  consumeKeyJustPressed(code) {
    if (this.justPressedKeys[code]) {
      this.justPressedKeys[code] = false;
      return true;
    }
    return false;
  }

  isMouseDown(button) {
    return !!this.mouseButtons[button];
  }

  /**
   * Consumes accumulated mouse wheel delta and resets internal value.
   */
  consumeWheelDelta() {
    const d = this.wheelDelta;
    this.wheelDelta = 0;
    return d;
  }

  /**
   * Consumes accumulated mouse movement and resets internal deltas.
   * Returns a reused object to eliminate GC pressure.
   */
  consumeMouseDelta() {
    this._deltaOutput.x = this.mouseDeltaX;
    this._deltaOutput.y = this.mouseDeltaY;
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
    return this._deltaOutput;
  }
}
