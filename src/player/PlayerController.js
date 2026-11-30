import * as THREE from 'three';
import { ExtendedTriangle } from 'three-mesh-bvh';
import { Spring1D } from './Spring.js';

// Pre-allocated scratch variables to guarantee ZERO GC allocations during physics ticks
const _tempVec1 = new THREE.Vector3();
const _tempVec2 = new THREE.Vector3();
const _tempTriNormal = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _pushDirection = new THREE.Vector3();
const _capsuleSegment = new THREE.Line3();
const _capsuleBox = new THREE.Box3();
const _tempTri = new ExtendedTriangle();

// FPS player capsule movement and collision resolution
export class PlayerController {
  constructor(camera, inputManager, soundManager = null) {
    this.camera = camera;
    this.input = inputManager;
    this.sound = soundManager;

    this.radius = 0.35;
    this.height = 1.80;
    this.eyeHeight = 1.65;

    this.position = new THREE.Vector3(0, 0, -10);
    this.velocity = new THREE.Vector3(0, 0, 0);
    this.isGrounded = false;
    this.wasGrounded = false;
    this.jumpTimer = 0;

    this.walkSpeed = 6.2;
    this.sprintSpeed = 9.8;
    this.jumpForce = 7.5;
    this.gravity = -22.0;

    // God Mode (Noclip / Minecraft-style 3D Fly Observer Mode)
    this.isGodMode = false;
    this.flySpeed = 8.5;
    this.flySprintSpeed = 16.0;

    this.pitch = 0;
    this.yaw = Math.PI;
    this.sensitivity = 0.0022;
    this.recoilPitch = 0;

    this.bobCycle = 0;
    this.bobOffset = new THREE.Vector3(0, 0, 0);
    this.landingSpring = new Spring1D({ stiffness: 220, damping: 22, mass: 1.0 });

    // Movement audio state (footstep cadence, left/right foot alternation, and fall tracking)
    this.stepTimer = 0.26;
    this.stepFoot = false;
    this.airborneTime = 0;
    this.maxFallSpeed = 0;

    this.colliderMesh = null;
    this.dynamicBlockers = [];
    this.zombieColliderSource = null;
    this.gameState = 'MENU';
    this.jumpSuppressed = false;

    // Player combat health (0.0 - 100.0 percentage scale) & hit-punch jolt state
    this.maxHp = 100.0;
    this.hp = 100.0;
    this.hitPunchPitch = 0;
    this.hitPunchRoll = 0;
    this._deathCollapseStartY = 1.65;
    this._deathCollapseStartPitch = 0;
    this._deathCollapseStartRoll = 0;

    // Initial camera placement
    this._updateCameraTransform();
  }

  setSoundManager(soundManager) {
    this.sound = soundManager;
  }

  setGameState(state) {
    this.gameState = state;
    if (state !== 'PLAYING') {
      this.velocity.set(0, 0, 0);
    }
  }

  setJumpSuppressed(suppressed) {
    this.jumpSuppressed = !!suppressed;
  }

  /**
   * Toggles God Mode (Noclip + 3D Mouse-Directional & Minecraft-Style Flight + Invulnerability).
   */
  setGodMode(enabled) {
    const next = Boolean(enabled);
    this.isGodMode = next;
    if (typeof window !== 'undefined') {
      window.isGodMode = next;
    }
    this.velocity.set(0, 0, 0);
    this.isGrounded = false;
    this.wasGrounded = false;
    this.airborneTime = 0;
    this.maxFallSpeed = 0;
    this.bobOffset.set(0, 0, 0);
    this.landingSpring.reset(0, 0);
    if (!next && this.position.y < -2.65) {
      this.position.y = 0.05;
    }
    this._updateCameraTransform();
    return this.isGodMode;
  }

  setCollider(colliderMesh) {
    this.colliderMesh = colliderMesh;
  }

  /**
   * Registers toggleable axis-aligned blocker volumes (e.g. closed elevator doors).
   */
  setDynamicBlockers(blockers = []) {
    this.dynamicBlockers = Array.isArray(blockers) ? blockers : [];
  }

  /**
   * Registers a callback or array supplying living zombie cylinder colliders ({ x, z, radius }).
   */
  setZombieColliders(source) {
    this.zombieColliderSource = source;
  }

  resetHealth() {
    this.hp = this.maxHp;
    this.hitPunchPitch = 0;
    this.hitPunchRoll = 0;
  }

  healFull() {
    if (this.hp >= this.maxHp) return false;
    this.hp = this.maxHp;
    return true;
  }

  /**
   * Restores up to `amount` HP without exceeding `maxCap` (clamped to `maxHp`).
   * Returns the actual amount healed.
   */
  heal(amount, maxCap = this.maxHp) {
    if (this.hp <= 0) return 0;
    const amt = Math.max(0, Number(amount) || 0);
    const cap = Math.min(this.maxHp, Math.max(0, Number(maxCap) || this.maxHp));
    if (amt <= 0 || this.hp >= cap) return 0;
    const prevHp = this.hp;
    this.hp = Math.min(cap, this.hp + amt);
    return this.hp - prevHp;
  }

  takeDamage(amount = 25, options = {}) {
    if (this.isGodMode) return this.hp;
    if (this.hp <= 0) return 0;
    const dmg = Math.max(0, Number(amount) || 0);
    this.hp = Math.max(0, this.hp - dmg);
    if (options.punch !== false) {
      this.applyHitPunch(options.punchPitch, options.punchRoll);
    }
    return this.hp;
  }

  applyHitPunch(pitchAmount = 0.085, rollAmount = 0.145) {
    this.hitPunchPitch += pitchAmount;
    this.hitPunchRoll += (Math.random() > 0.5 ? 1 : -1) * rollAmount;
  }

  startDeathCollapse() {
    this.velocity.set(0, 0, 0);
    this._deathCollapseStartY = this.camera ? this.camera.position.y : (this.position.y + this.eyeHeight);
    this._deathCollapseStartPitch = this.camera ? this.camera.rotation.x : this.pitch;
    this._deathCollapseStartRoll = this.camera ? this.camera.rotation.z : 0;
  }

  updateDeathCollapse(elapsed) {
    if (!this.camera) return;
    const dur = 0.85;
    const rawT = Math.max(0, Math.min(1, elapsed / dur));
    // Smooth falling acceleration then heavy settle
    const ease = rawT < 0.5 ? 2 * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 2) * 0.5;
    const targetFloorY = this.position.y + 0.26;

    this.camera.position.x = this.position.x;
    this.camera.position.z = this.position.z;
    this.camera.position.y = THREE.MathUtils.lerp(this._deathCollapseStartY, targetFloorY, ease);

    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = THREE.MathUtils.lerp(this._deathCollapseStartPitch, -0.16, ease);
    this.camera.rotation.z = THREE.MathUtils.lerp(this._deathCollapseStartRoll, 1.10, ease);
  }

  teleport(x, y, z) {
    this.position.set(x, y, z);
    this.velocity.set(0, 0, 0);
    this.stepTimer = 0.26;
    this.airborneTime = 0;
    this.maxFallSpeed = 0;
    this._updateCameraTransform();
  }

  reset(x = 0, y = 0.1, z = -7.0, yaw = Math.PI, pitch = 0) {
    this.position.set(x, y, z);
    this.velocity.set(0, 0, 0);
    this.pitch = pitch;
    this.yaw = yaw;
    this.recoilPitch = 0;
    this.resetHealth();
    this.bobCycle = 0;
    this.bobOffset.set(0, 0, 0);
    this.landingSpring.reset(0, 0);
    this.isGrounded = false;
    this.wasGrounded = false;
    this.jumpTimer = 0;
    this.stepTimer = 0.26;
    this.stepFoot = false;
    this.airborneTime = 0;
    this.maxFallSpeed = 0;
    this._updateCameraTransform();
  }

  /**
   * Updates camera orientation based on accumulated raw mouse or touch deltas.
   */
  updateLook() {
    if (
      this.gameState !== 'PLAYING' ||
      !this.input.isGameplayInputAllowed() ||
      (typeof window !== 'undefined' && (window.isWeaponWheelOpen || window.isGunShopOpen))
    ) {
      this.input.consumeMouseDelta();
      return null;
    }

    const delta = this.input.consumeMouseDelta();
    if (delta.x !== 0 || delta.y !== 0) {
      this.yaw -= delta.x * this.sensitivity;
      this.pitch -= delta.y * this.sensitivity;

      // Clamp vertical pitch to prevent gimbal flipping (-89° to +89°)
      const maxPitch = (89 * Math.PI) / 180;
      this.pitch = Math.max(-maxPitch, Math.min(maxPitch, this.pitch));
    }
    return delta;
  }

  /**
   * Fixed physics tick with BVH shapecast collision resolution.
   * Called STEPS_PER_FRAME times per render frame.
   */
  fixedUpdate(subDelta) {
    if (
      this.gameState !== 'PLAYING' ||
      !this.input.isGameplayInputAllowed() ||
      (typeof window !== 'undefined' && window.isGunShopOpen)
    ) {
      this.velocity.x = 0;
      this.velocity.z = 0;
      if (this.isGodMode) this.velocity.y = 0;
      return;
    }

    // God Mode: Ghost Observer / Minecraft-style 3D Noclip Flight (zero gravity, zero wall/ceiling/floor collisions)
    if (this.isGodMode) {
      const forwardKey = this.input.isKeyDown('KeyW') || this.input.isKeyDown('ArrowUp');
      const backwardKey = this.input.isKeyDown('KeyS') || this.input.isKeyDown('ArrowDown');
      const leftKey = this.input.isKeyDown('KeyA') || this.input.isKeyDown('ArrowLeft');
      const rightKey = this.input.isKeyDown('KeyD') || this.input.isKeyDown('ArrowRight');
      const sprintKey = this.input.isKeyDown('ShiftLeft') || this.input.isKeyDown('ShiftRight') || this.input.virtualSprint;
      const upKey = this.input.isKeyDown('Space');
      const downKey =
        this.input.isKeyDown('ControlLeft') ||
        this.input.isKeyDown('ControlRight') ||
        this.input.isKeyDown('KeyC');

      // 3D directional look vector from mouse yaw & pitch + horizontal strafe vector
      const cosPitch = Math.cos(this.pitch);
      _forward.set(
        -Math.sin(this.yaw) * cosPitch,
        Math.sin(this.pitch),
        -Math.cos(this.yaw) * cosPitch
      );
      _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

      let moveX = this.input.virtualMoveX || 0;
      let moveZ = this.input.virtualMoveZ || 0;
      if (forwardKey) moveZ += 1;
      if (backwardKey) moveZ -= 1;
      if (rightKey) moveX += 1;
      if (leftKey) moveX -= 1;

      _tempVec1.set(0, 0, 0);
      if (moveZ !== 0) _tempVec1.addScaledVector(_forward, moveZ);
      if (moveX !== 0) _tempVec1.addScaledVector(_right, moveX);
      if (upKey) _tempVec1.y += 1.0;
      if (downKey) _tempVec1.y -= 1.0;

      if (_tempVec1.lengthSq() > 1.0) {
        _tempVec1.normalize();
      }

      const flySpeed = sprintKey ? this.flySprintSpeed : this.flySpeed;
      const targetVelX = _tempVec1.x * flySpeed;
      const targetVelY = _tempVec1.y * flySpeed;
      const targetVelZ = _tempVec1.z * flySpeed;

      const accelRate = _tempVec1.lengthSq() > 0 ? 14.0 : 18.0;
      const lerp = Math.min(accelRate * subDelta, 1.0);
      this.velocity.x += (targetVelX - this.velocity.x) * lerp;
      this.velocity.y += (targetVelY - this.velocity.y) * lerp;
      this.velocity.z += (targetVelZ - this.velocity.z) * lerp;

      this.position.x += this.velocity.x * subDelta;
      this.position.y += this.velocity.y * subDelta;
      this.position.z += this.velocity.z * subDelta;

      this.isGrounded = false;
      this.wasGrounded = false;
      this.airborneTime = 0;
      this.maxFallSpeed = 0;
      return;
    }

    if (!this.colliderMesh || !this.colliderMesh.geometry.boundsTree) {
      return;
    }

    // 1. Gather directional input (keyboard + proportional virtual analog stick) relative to yaw
    _moveDir.set(this.input.virtualMoveX || 0, 0, this.input.virtualMoveZ || 0);
    const forwardKey = this.input.isKeyDown('KeyW') || this.input.isKeyDown('ArrowUp');
    const backwardKey = this.input.isKeyDown('KeyS') || this.input.isKeyDown('ArrowDown');
    const leftKey = this.input.isKeyDown('KeyA') || this.input.isKeyDown('ArrowLeft');
    const rightKey = this.input.isKeyDown('KeyD') || this.input.isKeyDown('ArrowRight');
    const sprintKey = this.input.isKeyDown('ShiftLeft') || this.input.isKeyDown('ShiftRight') || this.input.virtualSprint;
    const jumpKey = !this.jumpSuppressed && this.input.isKeyDown('Space');

    if (forwardKey) _moveDir.z += 1;
    if (backwardKey) _moveDir.z -= 1;
    if (leftKey) _moveDir.x -= 1;
    if (rightKey) _moveDir.x += 1;

    // Clamp horizontal move vector to unit circle while preserving gentle analog stick tilt (< 1.0)
    if (_moveDir.lengthSq() > 1.0) {
      _moveDir.normalize();
    }

    // Transform move direction by player yaw
    _forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    // Advance jump buffer timer
    if (this.jumpTimer > 0) {
      this.jumpTimer -= subDelta;
    }

    const targetSpeed = sprintKey ? this.sprintSpeed : this.walkSpeed;
    const targetVelX = (_right.x * _moveDir.x + _forward.x * _moveDir.z) * targetSpeed;
    const targetVelZ = (_right.z * _moveDir.x + _forward.z * _moveDir.z) * targetSpeed;

    // 2. Apply movement acceleration & momentum (properly bounded, smooth interpolation)
    if (this.isGrounded) {
      // Ground movement: crisp response when pressing keys, smooth fast brake when releasing
      const rate = _moveDir.lengthSq() > 0 ? 14.0 : 18.0;
      const lerp = Math.min(rate * subDelta, 1.0);
      this.velocity.x += (targetVelX - this.velocity.x) * lerp;
      this.velocity.z += (targetVelZ - this.velocity.z) * lerp;

      // Jump
      if (jumpKey && this.jumpTimer <= 0) {
        this.velocity.y = this.jumpForce;
        this.isGrounded = false;
        this.jumpTimer = 0.15; // 150ms buffer before re-grounding
        this.landingSpring.impulse(0.3);
        if (this.sound) {
          this.sound.playJump();
        }
      }
    } else {
      // In-air movement: PRESERVE FORWARD MOMENTUM without accelerating out of control!
      if (_moveDir.lengthSq() > 0) {
        const airRate = 3.0;
        const lerp = Math.min(airRate * subDelta, 1.0);
        this.velocity.x += (targetVelX - this.velocity.x) * lerp;
        this.velocity.z += (targetVelZ - this.velocity.z) * lerp;
      }

      // Hard clamp horizontal air speed so jumping NEVER rockets or teleports forward!
      const currentHorizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
      const maxAllowedSpeed = Math.max(targetSpeed, this.walkSpeed);
      if (currentHorizSpeed > maxAllowedSpeed) {
        const scale = maxAllowedSpeed / currentHorizSpeed;
        this.velocity.x *= scale;
        this.velocity.z *= scale;
      }
    }

    // Apply Gravity
    this.velocity.y += this.gravity * subDelta;

    // Track airborne duration and peak downward velocity before collision resolution zeroes velocity.y
    if (!this.isGrounded) {
      this.airborneTime += subDelta;
      this.maxFallSpeed = Math.max(this.maxFallSpeed, -this.velocity.y);
    }

    // 3. Integrate position
    this.position.x += this.velocity.x * subDelta;
    this.position.y += this.velocity.y * subDelta;
    this.position.z += this.velocity.z * subDelta;

    // 4. Resolve solid zombie cylinders, dynamic blockers & BVH capsule collisions
    this._resolveDynamicCylinders();
    this._resolveDynamicBlockers();
    this._resolveCapsuleCollisions();

    // 5. Detect landing impact (subtle, clean bump and procedural touchdown SFX)
    if (!this.wasGrounded && this.isGrounded) {
      if (this.airborneTime > 0.08 && this.maxFallSpeed > 2.0) {
        this.landingSpring.impulse(-Math.min(this.maxFallSpeed * 0.05, 0.25));
        if (this.sound) {
          const impactIntensity = Math.min(1.35, Math.max(0.45, this.maxFallSpeed / this.jumpForce));
          this.sound.playLand(impactIntensity);
        }
        // Reset footstep timer so a regular footstep doesn't immediately double-trigger over the landing thud
        this.stepTimer = 0;
      }
      this.airborneTime = 0;
      this.maxFallSpeed = 0;
    } else if (this.isGrounded) {
      this.airborneTime = 0;
      this.maxFallSpeed = 0;
    }
    this.wasGrounded = this.isGrounded;
  }

  /**
   * Shapecast capsule collision using three-mesh-bvh.
   */
  _resolveCapsuleCollisions() {
    const boundsTree = this.colliderMesh.geometry.boundsTree;

    // Define capsule line segment
    const capBottom = this.position.y + this.radius;
    const capTop = this.position.y + this.height - this.radius;
    _capsuleSegment.start.set(this.position.x, capBottom, this.position.z);
    _capsuleSegment.end.set(this.position.x, capTop, this.position.z);

    // Bounding box enclosing the capsule for initial BVH broadphase
    _capsuleBox.set(
      _tempVec1.set(
        this.position.x - this.radius,
        this.position.y,
        this.position.z - this.radius
      ),
      _tempVec2.set(
        this.position.x + this.radius,
        this.position.y + this.height,
        this.position.z + this.radius
      )
    );

    let groundedThisFrame = false;

    // Shapecast against BVH
    boundsTree.shapecast({
      intersectsBounds: (box) => box.intersectsBox(_capsuleBox),
      intersectsTriangle: (tri) => {
        // Find closest point on triangle to capsule segment
        const triPoint = _tempVec1;
        const capPoint = _tempVec2;
        const dist = tri.closestPointToSegment(_capsuleSegment, triPoint, capPoint);

        if (dist < this.radius) {
          const depth = this.radius - dist;
          _pushDirection.subVectors(capPoint, triPoint);

          tri.getNormal(_tempTriNormal);

          if (_pushDirection.lengthSq() < 1e-6) {
            _pushDirection.copy(_tempTriNormal);
          } else {
            _pushDirection.normalize();
            // Reject true single-sided backface penetration without hijacking shared box edges
            if (_pushDirection.dot(_tempTriNormal) < -0.25) {
              _pushDirection.copy(_tempTriNormal);
            }
          }

          // Displace capsule segment out of geometry
          _capsuleSegment.start.addScaledVector(_pushDirection, depth);
          _capsuleSegment.end.addScaledVector(_pushDirection, depth);

          // Update player position based on resolved bottom point
          this.position.x = _capsuleSegment.start.x;
          this.position.y = _capsuleSegment.start.y - this.radius;
          this.position.z = _capsuleSegment.start.z;

          const isWalkableFloor = _pushDirection.y > 0.55 && triPoint.y <= _capsuleSegment.start.y + 0.05;

          // If push normal has strong upward component at feet, we are on ground (respecting jumpTimer)
          if (isWalkableFloor && this.jumpTimer <= 0) {
            groundedThisFrame = true;
          }

          // Cancel velocity component pointing into the collider without converting downward gravity into wall slide
          if (!isWalkableFloor && this.velocity.y <= 0) {
            const hLenSq = _pushDirection.x * _pushDirection.x + _pushDirection.z * _pushDirection.z;
            if (hLenSq > 1e-6) {
              const invH = 1 / Math.sqrt(hLenSq);
              const hnx = _pushDirection.x * invH;
              const hnz = _pushDirection.z * invH;
              const hDot = this.velocity.x * hnx + this.velocity.z * hnz;
              if (hDot < 0) {
                this.velocity.x -= hDot * hnx;
                this.velocity.z -= hDot * hnz;
              }
            }
          } else {
            const velDot = this.velocity.dot(_pushDirection);
            if (velDot < 0) {
              this.velocity.addScaledVector(_pushDirection, -velDot);
            }
          }

          // Expand bounding box for subsequent triangle tests
          _capsuleBox.min.x = Math.min(_capsuleBox.min.x, this.position.x - this.radius);
          _capsuleBox.min.y = Math.min(_capsuleBox.min.y, this.position.y);
          _capsuleBox.min.z = Math.min(_capsuleBox.min.z, this.position.z - this.radius);
          _capsuleBox.max.x = Math.max(_capsuleBox.max.x, this.position.x + this.radius);
          _capsuleBox.max.y = Math.max(_capsuleBox.max.y, this.position.y + this.height);
          _capsuleBox.max.z = Math.max(_capsuleBox.max.z, this.position.z + this.radius);
        }
      }
    });

    this.isGrounded = groundedThisFrame;
  }

  /**
   * Resolves horizontal player capsule collision against toggleable dynamic AABB blockers.
   */
  _resolveDynamicBlockers() {
    if (!this.dynamicBlockers || this.dynamicBlockers.length === 0) return;
    const pTop = this.position.y + this.height;
    const rSq = this.radius * this.radius;

    for (let i = 0; i < this.dynamicBlockers.length; i++) {
      const b = this.dynamicBlockers[i];
      if (!b || !b.active) continue;
      if (this.position.y >= b.maxY || pTop <= b.minY) continue;

      const cx = Math.max(b.minX, Math.min(this.position.x, b.maxX));
      const cz = Math.max(b.minZ, Math.min(this.position.z, b.maxZ));
      const dx = this.position.x - cx;
      const dz = this.position.z - cz;
      const distSq = dx * dx + dz * dz;

      if (distSq < rSq) {
        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const nz = dz / dist;
          const push = this.radius - dist;
          this.position.x += nx * push;
          this.position.z += nz * push;
          const vDot = this.velocity.x * nx + this.velocity.z * nz;
          if (vDot < 0) {
            this.velocity.x -= vDot * nx;
            this.velocity.z -= vDot * nz;
          }
        } else {
          this.position.z = b.maxZ + this.radius;
          if (this.velocity.z < 0) this.velocity.z = 0;
        }
      }
    }
  }

  /**
   * Resolves horizontal player-vs-living-zombie cylinder collisions (min distance ~0.88m).
   */
  _resolveDynamicCylinders() {
    if (!this.zombieColliderSource) return;
    const cylinders = typeof this.zombieColliderSource === 'function'
      ? this.zombieColliderSource()
      : this.zombieColliderSource;
    if (!cylinders || cylinders.length === 0) return;

    for (let i = 0; i < cylinders.length; i++) {
      const c = cylinders[i];
      if (!c) continue;
      const minDist = Math.max(0.88, this.radius + (c.radius || 0.42));
      const dx = this.position.x - c.x;
      const dz = this.position.z - c.z;
      const distSq = dx * dx + dz * dz;
      if (distSq >= minDist * minDist) continue;

      if (distSq > 1e-8) {
        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const nz = dz / dist;
        const push = minDist - dist;
        this.position.x += nx * push;
        this.position.z += nz * push;
        const vDot = this.velocity.x * nx + this.velocity.z * nz;
        if (vDot < 0) {
          this.velocity.x -= vDot * nx;
          this.velocity.z -= vDot * nz;
        }
      } else {
        this.position.z += minDist;
      }
    }
  }

  /**
   * Smooth, subtle modern FPS camera motion, footstep cadence, and landing recovery.
   */
  updateBobAndCamera(frameDelta) {
    // 1. Advance subtle head bob cycle and footstep audio timer when moving on ground
    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (this.isGrounded && horizSpeed > 0.5) {
      const bobFreq = horizSpeed > 7.0 ? 11.0 : 8.5;
      this.bobCycle += bobFreq * frameDelta;

      // Extremely subtle, clean step bob (stable reticle, zero nausea)
      const bobY = Math.sin(this.bobCycle * 2) * 0.007;
      const bobX = Math.cos(this.bobCycle) * 0.004;
      this.bobOffset.set(bobX, bobY, 0);

      // Procedural footstep cadence: distinct pacing and acoustics for walking vs. sprinting
      if (horizSpeed > 1.2) {
        const isSprinting = horizSpeed > 7.2;
        const stepInterval = isSprinting ? 0.28 : 0.42;
        this.stepTimer += frameDelta;
        if (this.stepTimer >= stepInterval) {
          this.stepTimer -= stepInterval;
          this.stepFoot = !this.stepFoot;
          if (this.sound) {
            this.sound.playFootstep(isSprinting, this.stepFoot);
          }
        }
      } else {
        this.stepTimer = Math.min(this.stepTimer, 0.26);
      }
    } else {
      // Smoothly return bob to neutral
      this.bobOffset.multiplyScalar(0.85);
      if (!this.isGrounded) {
        this.stepTimer = 0;
      } else {
        // Pre-charge step timer when standing still so the first step feels immediate upon moving
        this.stepTimer = 0.26;
      }
    }

    // 2. Smoothly settle camera recoil kick & melee hit-punch back down
    if (Math.abs(this.recoilPitch) > 0.0001) {
      this.recoilPitch = THREE.MathUtils.damp(this.recoilPitch, 0, 8.5, frameDelta);
    } else {
      this.recoilPitch = 0;
    }

    if (Math.abs(this.hitPunchPitch) > 0.0001) {
      this.hitPunchPitch = THREE.MathUtils.damp(this.hitPunchPitch, 0, 9.5, frameDelta);
    } else {
      this.hitPunchPitch = 0;
    }
    if (Math.abs(this.hitPunchRoll) > 0.0001) {
      this.hitPunchRoll = THREE.MathUtils.damp(this.hitPunchRoll, 0, 9.5, frameDelta);
    } else {
      this.hitPunchRoll = 0;
    }

    // 3. Update landing spring
    const landingY = this.landingSpring.update(frameDelta);

    // 4. Final camera transform
    this._updateCameraTransform(landingY, this.hitPunchRoll);
  }

  /**
   * Applies subtle upward camera pitch recoil kick on gun fire.
   * Settles smoothly back down over ~0.35s.
   */
  applyCameraRecoil(pitchDelta = 0.035) {
    this.recoilPitch += pitchDelta;
  }

  _updateCameraTransform(landingY = 0, cameraRoll = 0) {
    // Eye position in world
    this.camera.position.x = this.position.x + this.bobOffset.x;
    this.camera.position.y = this.position.y + this.eyeHeight + this.bobOffset.y + landingY;
    this.camera.position.z = this.position.z + this.bobOffset.z;

    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch + this.recoilPitch + this.hitPunchPitch;
    this.camera.rotation.z = cameraRoll;
  }
}
