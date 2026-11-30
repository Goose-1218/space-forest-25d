/**
 * Third-person free-roam glowing orb character (Milestone 3):
 *  - ArrowUp / ArrowDown glide smoothly forward/backward along orb heading
 *  - ArrowLeft / ArrowRight smoothly turn heading 360° with angular inertia
 *  - Space emits a sonar light pulse (via callback)
 *  - Optional smooth pointer-drag camera orbit on canvas
 *  - Keeps D exclusively available for the visual tuning HUD
 */

import { wrapAngle } from './projection.js';

export class PlayerOrb {
  constructor(playerCfg, terrain) {
    this.x = playerCfg.startX;
    this.y = playerCfg.startY;
    this.heading = playerCfg.startHeading;
    this.vx = 0;
    this.vy = 0;
    this.turnVel = 0;

    this.groundZ = terrain.sampleHeight(this.x, this.y);
    this._smoothGroundZ = this.groundZ;
    this.bobPhase = 0;
    this.hoverOffset = playerCfg.hoverHeight;
    this.z = this.groundZ + this.hoverOffset;
    this.speedRatio = 0;

    this.trail = [];
    this._trailTimer = 0;
    this.onSonarPulse = null;
    this.inputLocked = false;
    this._suppressSpaceUntilUp = false;

    this.keys = {
      up: false,
      down: false,
      left: false,
      right: false,
    };

    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onKeyUp = this._handleKeyUp.bind(this);
    this._onBlur = this._handleBlur.bind(this);

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
  }

  reset(playerCfg, terrain) {
    this.x = playerCfg.startX;
    this.y = playerCfg.startY;
    this.heading = playerCfg.startHeading;
    this.vx = 0;
    this.vy = 0;
    this.turnVel = 0;
    this.trail.length = 0;
    this.syncHeight(terrain);
  }

  setInputLocked(locked) {
    this.inputLocked = Boolean(locked);
    if (this.inputLocked) {
      this.keys.up = false;
      this.keys.down = false;
      this.keys.left = false;
      this.keys.right = false;
    }
  }

  suppressSpaceUntilRelease() {
    this._suppressSpaceUntilUp = true;
  }

  _handleKeyDown(e) {
    if (this.inputLocked) {
      return;
    }
    if (document.activeElement && document.activeElement.tagName === 'INPUT') {
      return;
    }

    switch (e.code) {
      case 'ArrowUp':
        this.keys.up = true;
        e.preventDefault();
        break;
      case 'ArrowDown':
        this.keys.down = true;
        e.preventDefault();
        break;
      case 'ArrowLeft':
        this.keys.left = true;
        e.preventDefault();
        break;
      case 'ArrowRight':
        this.keys.right = true;
        e.preventDefault();
        break;
      case 'Space':
        e.preventDefault();
        if (!e.repeat && !this._suppressSpaceUntilUp && typeof this.onSonarPulse === 'function') {
          this.onSonarPulse();
        }
        break;
      default:
        break;
    }
  }

  _handleKeyUp(e) {
    switch (e.code) {
      case 'ArrowUp':
        this.keys.up = false;
        break;
      case 'ArrowDown':
        this.keys.down = false;
        break;
      case 'ArrowLeft':
        this.keys.left = false;
        break;
      case 'ArrowRight':
        this.keys.right = false;
        break;
      case 'Space':
        this._suppressSpaceUntilUp = false;
        break;
      default:
        break;
    }
  }

  _handleBlur() {
    this.keys.up = false;
    this.keys.down = false;
    this.keys.left = false;
    this.keys.right = false;
    this._suppressSpaceUntilUp = false;
  }

  syncHeight(terrain) {
    this.groundZ = terrain.sampleHeight(this.x, this.y);
    this._smoothGroundZ = this.groundZ;
    this.z = this._smoothGroundZ + this.hoverOffset;
  }

  update(dt, playerCfg, terrainCfg, terrain, exposureBlend = 0) {
    // 1. Smooth 360° angular steering (ArrowRight turns clockwise / right, ArrowLeft turns left)
    const turnInput = (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0);
    this.turnVel += turnInput * playerCfg.turnAccel * dt;
    this.turnVel *= Math.exp(-playerCfg.turnDamping * dt);
    if (Math.abs(this.turnVel) > playerCfg.maxTurnSpeed) {
      this.turnVel = Math.sign(this.turnVel) * playerCfg.maxTurnSpeed;
    }
    this.heading = wrapAngle(this.heading + this.turnVel * dt);

    // 2. Smooth forward/backward thrust along facing direction (sin(heading), -cos(heading))
    //    Close Orbit glare adds subtle heavy-air drag so stepping into shadow feels physically lighter
    const throttle = (this.keys.up ? 1 : 0) - (this.keys.down ? 1 : 0);
    const fwdX = Math.sin(this.heading);
    const fwdY = -Math.cos(this.heading);

    const thrustMul = throttle < 0 ? 0.72 : 1.0;
    const exposedSpeedMul = 1 + ((playerCfg.exposedSpeedMul || 0.82) - 1) * exposureBlend;
    const effectiveMaxSpeed = playerCfg.maxSpeed * exposedSpeedMul;

    this.vx += fwdX * throttle * thrustMul * playerCfg.accel * dt;
    this.vy += fwdY * throttle * thrustMul * playerCfg.accel * dt;

    const dampingFactor = Math.exp(-playerCfg.damping * (1 + exposureBlend * 0.28) * dt);
    this.vx *= dampingFactor;
    this.vy *= dampingFactor;

    // 3. Soft spring-back playable margin padded deeply inside the plateau edge
    //    so distant terrain dissolves into warm sunset haze before any grid edge is visible
    const softLimit = terrainCfg.worldHalfSize - playerCfg.boundaryMargin;
    const hardLimit = softLimit + 1.25;

    if (this.x > softLimit) {
      this.vx -= (this.x - softLimit) * playerCfg.boundaryStiffness * dt;
    } else if (this.x < -softLimit) {
      this.vx -= (this.x + softLimit) * playerCfg.boundaryStiffness * dt;
    }

    if (this.y > softLimit) {
      this.vy -= (this.y - softLimit) * playerCfg.boundaryStiffness * dt;
    } else if (this.y < -softLimit) {
      this.vy -= (this.y + softLimit) * playerCfg.boundaryStiffness * dt;
    }

    const speed = Math.hypot(this.vx, this.vy);
    if (speed > effectiveMaxSpeed) {
      const s = effectiveMaxSpeed / speed;
      this.vx *= s;
      this.vy *= s;
    }

    this.x += this.vx * dt;
    this.y += this.vy * dt;

    if (this.x > hardLimit) {
      this.x = hardLimit;
      if (this.vx > 0) this.vx *= -0.2;
    } else if (this.x < -hardLimit) {
      this.x = -hardLimit;
      if (this.vx < 0) this.vx *= -0.2;
    }

    if (this.y > hardLimit) {
      this.y = hardLimit;
      if (this.vy > 0) this.vy *= -0.2;
    } else if (this.y < -hardLimit) {
      this.y = -hardLimit;
      if (this.vy < 0) this.vy *= -0.2;
    }

    const finalSpeed = Math.hypot(this.vx, this.vy);
    this.speedRatio = Math.min(1, finalSpeed / playerCfg.maxSpeed);

    // 4. Cached bilinear terrain height following + gentle sinusoidal hover bob
    this.groundZ = terrain.sampleHeight(this.x, this.y);
    const zFollow = 1 - Math.exp(-24 * dt);
    this._smoothGroundZ += (this.groundZ - this._smoothGroundZ) * zFollow;

    this.bobPhase += dt * playerCfg.bobSpeed;
    // Close Orbit exposure physically presses the orb lower; ducking into shadow lifts it back smoothly
    const pressDown = exposureBlend * 0.16;
    const bobAmp = playerCfg.bobAmplitude * (1 - exposureBlend * 0.45);
    this.hoverOffset = playerCfg.hoverHeight - pressDown + Math.sin(this.bobPhase) * bobAmp;
    this.z = this._smoothGroundZ + this.hoverOffset;

    // 5. Update fading motion trail
    for (let i = this.trail.length - 1; i >= 0; i--) {
      this.trail[i].age += dt;
      if (this.trail[i].age >= playerCfg.trailLifetime) {
        this.trail.splice(i, 1);
      }
    }

    this._trailTimer += dt;
    if (finalSpeed > 0.25 && this._trailTimer >= playerCfg.trailInterval) {
      this._trailTimer = 0;
      this.trail.push({
        x: this.x,
        y: this.y,
        z: this.z,
        age: 0,
        strength: 0.45 + 0.55 * this.speedRatio,
      });
      if (this.trail.length > playerCfg.trailMaxPoints) {
        this.trail.shift();
      }
    }
  }

  destroy() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
  }
}
