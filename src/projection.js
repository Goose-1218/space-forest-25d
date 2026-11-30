/**
 * Genuine 3D perspective third-person chase camera & projection engine (Milestone 3).
 * Rendered strictly on HTML5 2D <canvas> with zero 3D libraries:
 *  - World space: +x East, -y North (forward at yaw = 0), +z Up
 *  - Smooth spring-damped chase position & 360° yaw following with terrain clearance
 *  - Orthonormal (R, U, F) look-at basis shared rigidly by terrain, entities, and sky dome
 *  - Exact horizon screen Y calculation & Sutherland-Hodgman near-plane polygon clipping
 */

const DEG_TO_RAD = Math.PI / 180;
const TWO_PI = Math.PI * 2;

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export function wrapAngle(a) {
  let r = (a + Math.PI) % TWO_PI;
  if (r < 0) r += TWO_PI;
  return r - Math.PI;
}

export class Camera {
  constructor(player, terrain, cameraCfg) {
    this.yaw = player.heading;
    this.lookYawOffset = 0;
    this.lookPitchOffset = 0;
    this.isDraggingLook = false;

    // World position & look target (rendered pose)
    this.x = 0;
    this.y = 0;
    this.z = 0;
    this.targetX = 0;
    this.targetY = 0;
    this.targetZ = 0;

    // Internal spring-damped chase pose (kept separate so cutscene crane/pitch returns with zero snap)
    this.chaseX = 0;
    this.chaseY = 0;
    this.chaseZ = 0;
    this.chaseTargetX = 0;
    this.chaseTargetY = 0;
    this.chaseTargetZ = 0;
    this.chaseViewYaw = this.yaw;

    // Additive cutscene override channels driven by CutsceneController
    this.cutsceneYawOffset = 0;
    this.cutscenePitchOffset = 0;
    this.cutsceneLiftZ = 0;
    this.cutsceneFovOffset = 0;
    this.cutsceneBlend = 0;

    // Orthonormal camera basis vectors (updated per frame)
    this.rx = 1;
    this.ry = 0;
    this.rz = 0;
    this.ux = 0;
    this.uy = 0;
    this.uz = 1;
    this.fx = 0;
    this.fy = -1;
    this.fz = 0;

    // Per-frame viewport & perspective constants
    this.width = 1;
    this.height = 1;
    this.halfW = 0.5;
    this.halfH = 0.5;
    this.focal = 600;
    this.halfTanX = 1;
    this.halfTanY = 1;
    this.nearPlane = cameraCfg.nearPlane;
    this.horizonY = 0;
    this.pitchSin = 0.45;
    this.viewYaw = this.yaw;

    // Pre-allocated scratch arrays for zero-allocation near-plane clipping
    this._clipIn = [null, null, null, null];
    this._clipBuf = Array.from({ length: 8 }, () => ({ cx: 0, cy: 0, cz: 0 }));

    this.snapTo(player, terrain, cameraCfg);
  }

  /**
   * Immediately snaps the chase camera behind the player (used on init & Reset).
   */
  snapTo(player, terrain, cameraCfg) {
    this.yaw = player.heading;
    this.lookYawOffset = 0;
    this.lookPitchOffset = 0;
    this.cutsceneYawOffset = 0;
    this.cutscenePitchOffset = 0;
    this.cutsceneLiftZ = 0;
    this.cutsceneFovOffset = 0;
    this.cutsceneBlend = 0;
    this.chaseViewYaw = this.yaw;
    this.viewYaw = this.yaw;

    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    this.chaseX = player.x - sinY * cameraCfg.followDistance;
    this.chaseY = player.y + cosY * cameraCfg.followDistance;

    const camGround = terrain.sampleHeight(this.chaseX, this.chaseY);
    const midGround = terrain.sampleHeight((this.chaseX + player.x) * 0.5, (this.chaseY + player.y) * 0.5);
    this.chaseZ = Math.max(
      player.z + cameraCfg.followHeight,
      camGround + cameraCfg.minGroundClearance,
      midGround + 0.65
    );

    this.chaseTargetX = player.x + sinY * cameraCfg.lookAhead;
    this.chaseTargetY = player.y - cosY * cameraCfg.lookAhead;
    this.chaseTargetZ = player.z + cameraCfg.lookHeightOffset;

    this.x = this.chaseX;
    this.y = this.chaseY;
    this.z = this.chaseZ;
    this.targetX = this.chaseTargetX;
    this.targetY = this.chaseTargetY;
    this.targetZ = this.chaseTargetZ;
  }

  /**
   * Returns current chase pitch angle in radians (used by CutsceneController to compute exact skyward pitch).
   */
  getChasePitch() {
    const hDist = Math.hypot(this.chaseTargetX - this.chaseX, this.chaseTargetY - this.chaseY) || 1;
    return Math.atan2(this.chaseTargetZ - this.chaseZ, hDist);
  }

  /**
   * Applies optional user pointer-drag camera orbit offsets.
   */
  addLookOffset(deltaYaw, deltaPitch) {
    this.lookYawOffset = wrapAngle(this.lookYawOffset + deltaYaw);
    this.lookPitchOffset = clamp(this.lookPitchOffset + deltaPitch, -0.35, 0.45);
  }

  /**
   * Smoothly chases the orb's position and heading with terrain-aware clearance,
   * then applies any active skyward cutscene yaw/pitch/crane overrides cleanly.
   */
  update(player, terrain, dt, cameraCfg) {
    const yawAlpha = 1 - Math.exp(-cameraCfg.yawSmoothing * dt);
    this.yaw = wrapAngle(this.yaw + wrapAngle(player.heading - this.yaw) * yawAlpha);

    // Gently spring mouse-drag offsets back behind the orb (faster during cutscene so drag never fights gaze)
    if (!this.isDraggingLook || this.cutsceneBlend > 0.01) {
      const returnRate =
        this.cutsceneBlend > 0.01
          ? 6.5
          : player.speedRatio > 0.08 || Math.abs(player.turnVel) > 0.08
            ? 4.2
            : 1.4;
      const decay = Math.exp(-returnRate * dt);
      this.lookYawOffset *= decay;
      this.lookPitchOffset *= decay;
    }

    const baseViewYaw = wrapAngle(this.yaw + this.lookYawOffset);
    this.chaseViewYaw = baseViewYaw;

    const sinY = Math.sin(baseViewYaw);
    const cosY = Math.cos(baseViewYaw);

    const desX = player.x - sinY * cameraCfg.followDistance;
    const desY = player.y + cosY * cameraCfg.followDistance;

    // Sample terrain beneath camera & midpoint sightline so camera smoothly rises over crests
    const camGround = terrain.sampleHeight(desX, desY);
    const midGround = terrain.sampleHeight((desX + player.x) * 0.5, (desY + player.y) * 0.5);
    const desZ = Math.max(
      player.z + cameraCfg.followHeight,
      camGround + cameraCfg.minGroundClearance,
      midGround + 0.65
    );

    const posAlpha = 1 - Math.exp(-cameraCfg.posSmoothing * dt);
    this.chaseX += (desX - this.chaseX) * posAlpha;
    this.chaseY += (desY - this.chaseY) * posAlpha;
    this.chaseZ += (desZ - this.chaseZ) * posAlpha;

    // Hard terrain clearance floor after damping so camera never clips underground
    const actualGround = terrain.sampleHeight(this.chaseX, this.chaseY);
    if (this.chaseZ < actualGround + 0.78) {
      this.chaseZ = actualGround + 0.78;
    }

    // Smooth look target ahead of orb (places horizon cleanly in upper-middle third)
    const desTx = player.x + sinY * cameraCfg.lookAhead;
    const desTy = player.y - cosY * cameraCfg.lookAhead;
    const desTz = player.z + cameraCfg.lookHeightOffset + this.lookPitchOffset * 4.0;

    const lookAlpha = 1 - Math.exp(-(cameraCfg.posSmoothing * 1.25) * dt);
    this.chaseTargetX += (desTx - this.chaseTargetX) * lookAlpha;
    this.chaseTargetY += (desTy - this.chaseTargetY) * lookAlpha;
    this.chaseTargetZ += (desTz - this.chaseTargetZ) * lookAlpha;

    this.applyCutsceneOverrides(terrain);
  }

  /**
   * Computes final rendered camera position & look target from chase pose + cutscene overrides.
   * Safe to invoke after CutsceneController.update so overrides apply on the exact same frame.
   */
  applyCutsceneOverrides(terrain) {
    if (this.cutsceneBlend <= 0.0001) {
      this.x = this.chaseX;
      this.y = this.chaseY;
      this.z = this.chaseZ;
      this.targetX = this.chaseTargetX;
      this.targetY = this.chaseTargetY;
      this.targetZ = this.chaseTargetZ;
      this.viewYaw = this.chaseViewYaw;
      return;
    }

    this.x = this.chaseX;
    this.y = this.chaseY;
    const groundAtCam = terrain ? terrain.sampleHeight(this.x, this.y) : -10;
    this.z = Math.max(this.chaseZ + this.cutsceneLiftZ, groundAtCam + 0.78);

    const basePitch = this.getChasePitch();
    const effYaw = wrapAngle(this.chaseViewYaw + this.cutsceneYawOffset);
    const effPitch = clamp(basePitch + this.cutscenePitchOffset, -0.55, 0.58);
    const cosP = Math.cos(effPitch);

    this.viewYaw = effYaw;
    this.targetX = this.x + Math.sin(effYaw) * cosP * 10.0;
    this.targetY = this.y - Math.cos(effYaw) * cosP * 10.0;
    this.targetZ = this.z + Math.sin(effPitch) * 10.0;
  }

  /**
   * Computes orthonormal (R, U, F) basis, perspective focal length, and exact horizon Y.
   * Applies a barely perceptible organic micro-tremor under Close Orbit glare that
   * vanishes instantly upon stepping into cool shadow.
   */
  prepareFrame(width, height, cameraCfg, time = 0, tremorStrength = 0) {
    this.width = width;
    this.height = height;
    this.halfW = width * 0.5;
    this.halfH = height * 0.5;
    this.nearPlane = cameraCfg.nearPlane;

    let tx = this.targetX;
    let ty = this.targetY;
    let tz = this.targetZ;
    if (tremorStrength > 0.0002) {
      const jtX = (Math.sin(time * 23.7) * 0.6 + Math.sin(time * 37.3 + 1.1) * 0.4) * tremorStrength;
      const jtY = (Math.cos(time * 27.1 + 0.7) * 0.6 + Math.sin(time * 41.9) * 0.4) * tremorStrength;
      const jtZ = (Math.sin(time * 19.3 + 2.4) * 0.65 + Math.cos(time * 33.1) * 0.35) * tremorStrength * 0.8;
      tx += jtX;
      ty += jtY;
      tz += jtZ;
    }

    // Forward vector F = normalize(target - pos)
    let fx = tx - this.x;
    let fy = ty - this.y;
    let fz = tz - this.z;
    const fLen = Math.hypot(fx, fy, fz) || 1;
    fx /= fLen;
    fy /= fLen;
    fz /= fLen;
    this.fx = fx;
    this.fy = fy;
    this.fz = fz;

    // Right vector R = normalize(worldUp x F) = normalize((-fy, fx, 0))
    let rx = -fy;
    let ry = fx;
    const rLen = Math.hypot(rx, ry) || 1;
    rx /= rLen;
    ry /= rLen;
    this.rx = rx;
    this.ry = ry;
    this.rz = 0;

    // Up vector U = F x R
    this.ux = fy * 0 - fz * ry;
    this.uy = fz * rx - fx * 0;
    this.uz = fx * ry - fy * rx;

    const effFovDeg = clamp(cameraCfg.fovDeg + this.cutsceneFovOffset, 28, 92);
    const halfFovRad = (effFovDeg * DEG_TO_RAD) * 0.5;
    this.focal = this.halfH / Math.tan(halfFovRad);
    this.halfTanX = this.halfW / this.focal;
    this.halfTanY = this.halfH / this.focal;

    // Exact screen Y of the infinite horizon along horizontal forward
    const fhX = Math.sin(this.viewYaw);
    const fhY = -Math.cos(this.viewYaw);
    const hy = fhX * this.ux + fhY * this.uy;
    const hz = Math.max(0.18, fhX * fx + fhY * fy);
    this.horizonY = this.halfH - (hy / hz) * this.focal;

    // Foreshortening ratio for elliptical contact shadows on the ground
    this.pitchSin = clamp(Math.abs(fz) * 0.95 + 0.28, 0.28, 0.95);
  }

  /**
   * Zero-allocation world -> camera space -> perspective screen projection.
   */
  projectInto(x, y, z, out) {
    const dx = x - this.x;
    const dy = y - this.y;
    const dz = z - this.z;

    const cx = dx * this.rx + dy * this.ry;
    const cy = dx * this.ux + dy * this.uy + dz * this.uz;
    const cz = dx * this.fx + dy * this.fy + dz * this.fz;

    out.cx = cx;
    out.cy = cy;
    out.cz = cz;
    out.depth = cz;

    if (cz > this.nearPlane) {
      const scale = this.focal / cz;
      out.sx = this.halfW + cx * scale;
      out.sy = this.halfH - cy * scale;
      out.scale = scale;
      out.visible = true;
    } else {
      out.sx = 0;
      out.sy = 0;
      out.scale = 0;
      out.visible = false;
    }
    return out;
  }

  /**
   * Convenience allocating projection for single entities.
   */
  project(x, y, z) {
    return this.projectInto(x, y, z, {
      cx: 0,
      cy: 0,
      cz: 0,
      sx: 0,
      sy: 0,
      scale: 0,
      depth: 0,
      visible: false,
    });
  }

  /**
   * Projects a distant unit direction on the celestial sphere through the exact
   * (R, U, F) camera basis so the sky dome never slides against foreground ridges.
   */
  projectDirectionInto(dx, dy, dz, out) {
    const cx = dx * this.rx + dy * this.ry;
    const cy = dx * this.ux + dy * this.uy + dz * this.uz;
    const cz = dx * this.fx + dy * this.fy + dz * this.fz;

    out.cx = cx;
    out.cy = cy;
    out.cz = cz;

    if (cz > 0.04) {
      const scale = this.focal / cz;
      out.sx = this.halfW + cx * scale;
      out.sy = this.halfH - cy * scale;
      out.scale = scale;
      out.visible = true;
    } else {
      out.sx = 0;
      out.sy = 0;
      out.scale = 0;
      out.visible = false;
    }
    return out;
  }

  /**
   * Fast bounding-sphere view-frustum test in camera space.
   */
  isInFrustum(cx, cy, cz, radius, farDist) {
    if (cz + radius <= this.nearPlane) return false;
    if (cz - radius >= farDist) return false;
    const effZ = cz > this.nearPlane ? cz : this.nearPlane;
    if (Math.abs(cx) > effZ * this.halfTanX + radius * 1.45) return false;
    if (Math.abs(cy) > effZ * this.halfTanY + radius * 1.45) return false;
    return true;
  }

  /**
   * Zero-allocation Sutherland-Hodgman near-plane clipper for foreground terrain
   * quads that straddle `nearPlane`. Writes projected `{ sx, sy }` into `outPts`
   * and returns the clipped vertex count (0 or 3..5).
   */
  clipQuadNearPlane(p0, p1, p2, p3, outPts) {
    const inp = this._clipIn;
    inp[0] = p0;
    inp[1] = p1;
    inp[2] = p2;
    inp[3] = p3;

    const near = this.nearPlane;
    const buf = this._clipBuf;
    let outCount = 0;

    let prev = inp[3];
    let prevIn = prev.cz >= near;

    for (let i = 0; i < 4; i++) {
      const curr = inp[i];
      const currIn = curr.cz >= near;

      if (currIn !== prevIn) {
        const denom = curr.cz - prev.cz;
        const t = denom !== 0 ? (near - prev.cz) / denom : 0;
        const dst = buf[outCount++];
        dst.cx = prev.cx + (curr.cx - prev.cx) * t;
        dst.cy = prev.cy + (curr.cy - prev.cy) * t;
        dst.cz = near;
      }

      if (currIn) {
        const dst = buf[outCount++];
        dst.cx = curr.cx;
        dst.cy = curr.cy;
        dst.cz = curr.cz;
      }

      prev = curr;
      prevIn = currIn;
    }

    if (outCount < 3) return 0;

    const focal = this.focal;
    const halfW = this.halfW;
    const halfH = this.halfH;
    for (let i = 0; i < outCount; i++) {
      const v = buf[i];
      const scale = focal / v.cz;
      outPts[i].sx = halfW + v.cx * scale;
      outPts[i].sy = halfH - v.cy * scale;
    }
    return outCount;
  }
}
