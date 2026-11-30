/**
 * Per-Level Transformation Cutscene Controller (Milestone 6):
 *  - 3-phase smooth skyward camera & Mother Star evolution sequence (4.2s total):
 *      Phase 1 (0.0-1.1s): Locks orb input, slides 8% letterbox bars in, cranes above any
 *                          valley rim BEFORE terrain commits, yaws & pitches up to the eye.
 *      Phase 2 (1.1-3.3s): Interpolates loveliness with an expanding luminous iris bloom ripple,
 *                          applies gentle telephoto FOV zoom for Far Orbit destinations so her
 *                          softening eye fills the frame up close, and shows a quiet poetic caption.
 *      Phase 3 (3.3-4.2s): Retracts letterbox bars, eases pitch/yaw/lift/FOV cleanly back behind
 *                          the orb at the new terrain elevation with zero jump or snap.
 *  - Fully decoupled from `worldState.nextWorld` & `Morph Duration` (1.2s-6.0s): snapshots all
 *    target metadata at start so early commits or late morphs never cause pops or stuck locks.
 *  - Skippable anytime after a 0.4s grace guard (Space / Esc) with a smooth 0.38s fast-out.
 */

import { wrapAngle } from './projection.js';

const TOTAL_DURATION = 4.2;
const P1_END = 1.1;
const P2_END = 3.3;
const SKIP_GRACE = 0.4;
const SKIP_FADE = 0.38;

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smootherstep(t) {
  const x = clamp(t, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
}

function toRoman(num) {
  const vals = [100, 90, 50, 40, 10, 9, 5, 4, 1];
  const syms = ['C', 'XC', 'L', 'XL', 'X', 'IX', 'V', 'IV', 'I'];
  let n = Math.max(1, Math.floor(num));
  let out = '';
  for (let i = 0; i < vals.length; i++) {
    while (n >= vals[i]) {
      out += syms[i];
      n -= vals[i];
    }
  }
  return out;
}

const LATE_WHISPERS = [
  'Luminous and calm above the peaks',
  'Starlight blooms across her quiet gaze',
  'Soft radiance crowns the valley',
];

function getMoodWhisper(generation, isPerigee) {
  if (isPerigee && generation === 5) return 'Even in eclipse, she shines tenderly';
  if (generation <= 2) return 'Her harsh gaze begins to soften';
  if (generation === 3) return 'Warmth gathers beneath the clouds';
  if (generation === 4) return 'A gentler light watches over you';
  if (generation === 5) return 'Even in eclipse, she shines tenderly';
  if (generation === 6) return 'The sky remembers you fondly';
  return LATE_WHISPERS[(generation - 7) % LATE_WHISPERS.length];
}

export class CutsceneController {
  constructor() {
    this.isActive = false;
    this.isSkipping = false;
    this.elapsed = 0;
    this.skipTimer = 0;

    // Live animated outputs consumed by Camera, PortalBackdrop, and Renderer
    this.letterbox = 0;
    this.cameraBlend = 0;
    this.fovBlend = 0;
    this.captionAlpha = 0;

    // Snapshotted target metadata (decoupled from worldState.nextWorld lifecycle)
    this.targetGeneration = 2;
    this.targetOrbDist = 0.8;
    this.targetIsPerigee = false;
    this.startStarAzimuth = 0.1;
    this.targetStarAzimuth = 0.1;
    this.prevLoveliness = 0;
    this.targetLoveliness = 0.22;
    this.targetLiftZ = 1.6;
    this.targetFovOffset = -4.5;
    this.captionTitle = '';
    this.captionWhisper = '';

    // Snapshots captured at the instant skip() is invoked for smooth 0.38s fast-out
    this._skipSnap = {
      yawOffset: 0,
      pitchOffset: 0,
      liftZ: 0,
      fovOffset: 0,
      cameraBlend: 0,
      letterbox: 0,
      captionAlpha: 0,
    };

    this.onStateChange = null;
  }

  canSkip() {
    return this.isActive && !this.isSkipping && this.elapsed >= SKIP_GRACE;
  }

  /**
   * Computes minimum crane elevation above any valley hill along the current,
   * midpoint, and incoming Mother Star azimuths on BOTH terrain slots ('A' & 'B'),
   * ensuring no foreground ridge blocks the eye transforming.
   */
  _computeValleyClearLift(camera, terrain, portal, startAz, targetAz, targetOrbDist, targetIsPerigee) {
    const drift = portal ? portal._orbitDrift : 0;
    const azList = [
      startAz + drift,
      (startAz + targetAz) * 0.5 + drift,
      targetAz + drift,
    ];
    const starEl = targetIsPerigee ? 0.27 : lerp(0.24, 0.20, targetOrbDist);
    const clearanceSlope = Math.tan(Math.max(0.06, starEl - 0.13));

    const camX = camera.chaseX;
    const camY = camera.chaseY;
    let maxReqZ = camera.chaseZ + 1.4;

    for (let a = 0; a < azList.length; a++) {
      const az = azList[a];
      const dx = Math.sin(az);
      const dy = -Math.cos(az);
      for (let k = 1; k <= 10; k++) {
        const d = 2.5 * k;
        const sx = camX + dx * d;
        const sy = camY + dy * d;
        const hA = terrain.sampleHeightSlot(sx, sy, 'A');
        const hB = terrain.sampleHeightSlot(sx, sy, 'B');
        const hillZ = hA > hB ? hA : hB;
        const reqZ = hillZ - d * clearanceSlope + 0.70;
        if (reqZ > maxReqZ) {
          maxReqZ = reqZ;
        }
      }
    }

    return clamp(maxReqZ - camera.chaseZ, 1.4, 7.5);
  }

  /**
   * Starts the 4.2s skyward transformation cutscene right after terrain slot 'B' is prepared.
   */
  start(worldState, camera, terrain, portal) {
    const next = worldState.nextWorld || worldState.currentWorld;
    if (!next) return false;

    this.targetGeneration = next.generation;
    this.targetOrbDist = next.orbitalDistance;
    this.targetIsPerigee = Boolean(next.isPerigeeEclipse);
    this.startStarAzimuth = worldState.currentWorld.starAzimuth;
    this.targetStarAzimuth = next.starAzimuth;
    this.prevLoveliness = worldState.prevLoveliness;
    this.targetLoveliness = worldState.targetLoveliness;

    const targetAu = (0.13 + this.targetOrbDist * 1.87).toFixed(2);
    this.captionTitle = this.targetIsPerigee
      ? `PERIGEE ECLIPSE · ${targetAu} AU`
      : `ORBIT ${toRoman(this.targetGeneration)} · ${targetAu} AU`;
    this.captionWhisper = getMoodWhisper(this.targetGeneration, this.targetIsPerigee);

    this.targetLiftZ = this._computeValleyClearLift(
      camera,
      terrain,
      portal,
      this.startStarAzimuth,
      this.targetStarAzimuth,
      this.targetOrbDist,
      this.targetIsPerigee
    );

    // Far Orbit telephoto framing: gently zoom FOV in by ~17° during Phase 2 so the shrinking
    // distant Mother Star stays large and clear up close before pulling back in Phase 3.
    if (this.targetOrbDist >= 0.5) {
      this.targetFovOffset = -17.0;
    } else if (this.targetIsPerigee) {
      this.targetFovOffset = -2.0;
    } else {
      this.targetFovOffset = -4.5;
    }

    this.isActive = true;
    this.isSkipping = false;
    this.elapsed = 0;
    this.skipTimer = 0;
    this.letterbox = 0;
    this.cameraBlend = 0;
    this.fovBlend = 0;
    this.captionAlpha = 0;

    worldState.lovelinessControlledByCutscene = true;
    worldState.eyeBloomPulse = 0;
    worldState.eyeRippleProgress = 0;

    document.body.classList.add('is-cutscene');
    if (typeof this.onStateChange === 'function') {
      this.onStateChange(true);
    }
    return true;
  }

  /**
   * Smoothly fast-forwards camera, commits target loveliness, clears morph start delay,
   * and retracts letterbox bars cleanly over 0.38s with zero jump or broken morph.
   */
  skip(worldState, camera) {
    if (!this.canSkip()) return false;

    this.isSkipping = true;
    this.skipTimer = 0;

    // Immediately release any morph start delay and commit target loveliness cleanly
    worldState.morphStartDelay = 0;
    worldState.loveliness = this.targetLoveliness;
    worldState.prevLoveliness = this.targetLoveliness;
    worldState.eyeBloomPulse = 0;
    worldState.eyeRippleProgress = 0;

    this._skipSnap.yawOffset = camera.cutsceneYawOffset;
    this._skipSnap.pitchOffset = camera.cutscenePitchOffset;
    this._skipSnap.liftZ = camera.cutsceneLiftZ;
    this._skipSnap.fovOffset = camera.cutsceneFovOffset;
    this._skipSnap.cameraBlend = camera.cutsceneBlend;
    this._skipSnap.letterbox = this.letterbox;
    this._skipSnap.captionAlpha = this.captionAlpha;
    return true;
  }

  _finish(worldState, camera) {
    this.isActive = false;
    this.isSkipping = false;
    this.elapsed = 0;
    this.skipTimer = 0;
    this.letterbox = 0;
    this.cameraBlend = 0;
    this.fovBlend = 0;
    this.captionAlpha = 0;

    if (worldState) {
      worldState.loveliness = this.targetLoveliness;
      worldState.prevLoveliness = this.targetLoveliness;
      worldState.eyeBloomPulse = 0;
      worldState.eyeRippleProgress = 0;
      worldState.lovelinessControlledByCutscene = false;
      worldState.morphStartDelay = 0;
    }

    if (camera) {
      camera.cutsceneYawOffset = 0;
      camera.cutscenePitchOffset = 0;
      camera.cutsceneLiftZ = 0;
      camera.cutsceneFovOffset = 0;
      camera.cutsceneBlend = 0;
    }

    document.body.classList.remove('is-cutscene');
    if (typeof this.onStateChange === 'function') {
      this.onStateChange(false);
    }
  }

  reset(worldState, camera) {
    const wasActive = this.isActive;
    this.isActive = false;
    this.isSkipping = false;
    this.elapsed = 0;
    this.skipTimer = 0;
    this.letterbox = 0;
    this.cameraBlend = 0;
    this.fovBlend = 0;
    this.captionAlpha = 0;

    if (worldState) {
      worldState.lovelinessControlledByCutscene = false;
      worldState.eyeBloomPulse = 0;
      worldState.eyeRippleProgress = 0;
      worldState.morphStartDelay = 0;
    }

    if (camera) {
      camera.cutsceneYawOffset = 0;
      camera.cutscenePitchOffset = 0;
      camera.cutsceneLiftZ = 0;
      camera.cutsceneFovOffset = 0;
      camera.cutsceneBlend = 0;
    }

    document.body.classList.remove('is-cutscene');
    if (wasActive && typeof this.onStateChange === 'function') {
      this.onStateChange(false);
    }
  }

  update(dt, worldState, camera, terrain, portal) {
    if (!this.isActive) return;

    if (this.isSkipping) {
      this.skipTimer += dt;
      const u = clamp(this.skipTimer / SKIP_FADE, 0, 1);
      const remain = 1 - smootherstep(u);

      this.letterbox = this._skipSnap.letterbox * remain;
      this.cameraBlend = this._skipSnap.cameraBlend * remain;
      this.captionAlpha = this._skipSnap.captionAlpha * Math.max(0, 1 - u * 2.5);

      camera.cutsceneYawOffset = this._skipSnap.yawOffset * remain;
      camera.cutscenePitchOffset = this._skipSnap.pitchOffset * remain;
      camera.cutsceneLiftZ = this._skipSnap.liftZ * remain;
      camera.cutsceneFovOffset = this._skipSnap.fovOffset * remain;
      camera.cutsceneBlend = this.cameraBlend;
      camera.applyCutsceneOverrides(terrain);

      if (u >= 1) {
        this._finish(worldState, camera);
        camera.applyCutsceneOverrides(terrain);
      }
      return;
    }

    this.elapsed += dt;
    const t = this.elapsed;

    if (t < P1_END) {
      // Phase 1 — Skyward Gaze (0.0-1.1s): crane lift + pitch up + yaw lock + letterbox slide in
      const p1 = smootherstep(t / P1_END);
      this.letterbox = p1;
      this.cameraBlend = p1;
      this.fovBlend = p1 * 0.65;
      this.captionAlpha = 0;
      worldState.loveliness = this.prevLoveliness;
      worldState.eyeBloomPulse = 0;
      worldState.eyeRippleProgress = 0;
    } else if (t < P2_END) {
      // Phase 2 — The Eye Softens (1.1-3.3s): loveliness evolution + iris bloom ripple + telephoto crest
      const p2 = clamp((t - P1_END) / (P2_END - P1_END), 0, 1);
      const ep2 = smootherstep(p2);
      this.letterbox = 1.0;
      this.cameraBlend = 1.0;
      this.fovBlend = lerp(0.65, 1.0, Math.sin(p2 * Math.PI * 0.5));
      this.captionAlpha = clamp(p2 / 0.20, 0, 1) * clamp((1 - p2) / 0.20, 0, 1);

      worldState.loveliness = lerp(this.prevLoveliness, this.targetLoveliness, ep2);
      worldState.eyeBloomPulse = Math.sin(p2 * Math.PI);
      worldState.eyeRippleProgress = p2;
    } else if (t < TOTAL_DURATION) {
      // Phase 3 — Return to the Valley (3.3-4.2s): retract letterbox, ease camera & FOV smoothly back
      const p3 = smootherstep((t - P2_END) / (TOTAL_DURATION - P2_END));
      this.letterbox = 1 - p3;
      this.cameraBlend = 1 - p3;
      this.fovBlend = 1 - p3;
      this.captionAlpha = 0;

      worldState.loveliness = this.targetLoveliness;
      worldState.prevLoveliness = this.targetLoveliness;
      worldState.eyeBloomPulse = 0;
      worldState.eyeRippleProgress = 0;
    } else {
      this._finish(worldState, camera);
      camera.applyCutsceneOverrides(terrain);
      return;
    }

    // Track live Mother Star azimuth and exact skyward framing pitch cleanly
    const liveOrbDist = worldState.getOrbitalDistance();
    const liveIsPerigee = worldState.isPerigeeEclipse();
    const liveStarEl = liveIsPerigee ? 0.27 : lerp(0.24, 0.20, liveOrbDist);
    const liveStarAz = worldState.getStarAzimuth() + (portal ? portal._orbitDrift : 0);

    const basePitch = camera.getChasePitch();
    const targetViewPitch = liveStarEl - 0.045; // frames the Mother Star cleanly in the upper-middle sky
    const yawDelta = wrapAngle(liveStarAz - camera.chaseViewYaw);

    camera.cutsceneYawOffset = yawDelta * this.cameraBlend;
    camera.cutscenePitchOffset = (targetViewPitch - basePitch) * this.cameraBlend;
    camera.cutsceneLiftZ = this.targetLiftZ * this.cameraBlend;
    camera.cutsceneFovOffset = this.targetFovOffset * this.fovBlend;
    camera.cutsceneBlend = this.cameraBlend;
    camera.applyCutsceneOverrides(terrain);
  }

  /**
   * Renders sleek 8% top/bottom obsidian letterbox bars, hair-thin sunset-rose rims,
   * and the quiet centered poetic caption directly on the 2D canvas at 60fps.
   */
  renderOverlay(ctx, width, height) {
    if (!this.isActive && this.letterbox <= 0.002) return;

    const barH = Math.round(height * 0.082 * this.letterbox);
    if (barH > 0) {
      ctx.save();
      ctx.fillStyle = '#05050c';
      ctx.fillRect(0, 0, width, barH);
      ctx.fillRect(0, height - barH, width, barH);

      // Subtle sunset-rose inner accent lines framing the cinema band
      const rimA = 0.24 * this.letterbox;
      ctx.fillStyle = `rgba(242, 180, 158, ${rimA.toFixed(3)})`;
      ctx.fillRect(0, barH - 1, width, 1);
      ctx.fillRect(0, height - barH, width, 1);

      // Whisper-faint skip prompt tucked neatly into the lower-right letterbox bar once skip is armed
      if (this.canSkip() && barH > 22) {
        const skipVis = clamp((this.elapsed - SKIP_GRACE) / 0.45, 0, 1) * this.letterbox;
        ctx.font = '400 11px -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = `rgba(226, 206, 200, ${(0.42 * skipVis).toFixed(3)})`;
        ctx.fillText('Space / Esc to skip', width - 18, height - barH * 0.5);
      }
      ctx.restore();
    }

    // Quiet centered 2-line caption floating just above the lower letterbox bar during Phase 2
    if (this.captionAlpha > 0.015) {
      const a = this.captionAlpha;
      const cx = width * 0.5;
      const baseY = height - Math.max(barH, height * 0.082) - 42;

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Soft dark readability cushion behind text (zero blur filter overhead)
      const cushion = ctx.createRadialGradient(cx, baseY + 6, 12, cx, baseY + 6, Math.min(width * 0.36, 300));
      cushion.addColorStop(0.0, `rgba(6, 5, 14, ${(0.48 * a).toFixed(3)})`);
      cushion.addColorStop(1.0, 'rgba(6, 5, 14, 0)');
      ctx.fillStyle = cushion;
      ctx.fillRect(cx - 320, baseY - 34, 640, 86);

      // Tracked uppercase orbit & AU header
      ctx.font = '600 11.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif';
      ctx.fillStyle = `rgba(255, 224, 182, ${(0.88 * a).toFixed(3)})`;
      if ('letterSpacing' in ctx) {
        ctx.letterSpacing = '3.6px';
        ctx.fillText(this.captionTitle, cx, baseY - 4);
        ctx.letterSpacing = '0.6px';
      } else {
        ctx.fillText(this.captionTitle, cx, baseY - 4);
      }

      // Delicate poetic whisper reflecting her softening mood
      ctx.font = 'italic 300 15px -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif';
      ctx.fillStyle = `rgba(246, 232, 236, ${(0.86 * a).toFixed(3)})`;
      ctx.fillText(this.captionWhisper, cx, baseY + 19);

      ctx.restore();
    }
  }
}
