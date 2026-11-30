/**
 * Space Sonar / Light Pulse, Vigil Monument Mist Echoes & Sentinel Return Beacon (Milestone 4):
 *  - Space emits an expanding luminous sonar pulse (1.4s cooldown, up to 2 active waves)
 *  - Zero-allocation `sampleWave(x, y, out)` piggybacks on terrain, flora, and statue passes
 *  - Triggers brief ghostly pale-bone vertical shimmer wisps above dormant Vigil Monuments
 *    when hit by the expanding wave (so monuments loom hauntingly out of Far Orbit dusk mist)
 *  - Triggers tall vertical Return Beacon from the sentinel (radiant once awakened; subtle
 *    muffled shimmer while still encased in its embryonic caul) + off-screen edge chevron.
 */

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export class SonarSystem {
  constructor(sonarCfg) {
    this.cooldownDuration = sonarCfg.cooldown;
    this.maxWaves = sonarCfg.maxWaves;
    this.speed = sonarCfg.speed;
    this.maxRadius = sonarCfg.maxRadius;
    this.bandwidth = sonarCfg.bandwidth;
    this.beaconDelay = sonarCfg.beaconDelay;
    this.beaconDuration = sonarCfg.beaconDuration;

    this.cooldown = 0;
    this.emitFlash = 0;
    this.waves = [];
    this.monumentEchoes = [];

    this.npcBeacon = {
      pending: false,
      active: false,
      delayTimer: 0,
      life: 0,
      x: 0,
      y: 0,
      z: 0,
      isAwaken: false,
    };

    this._pBase = { cx: 0, cy: 0, cz: 0, sx: 0, sy: 0, scale: 0, depth: 0, visible: false };
    this._pTop = { cx: 0, cy: 0, cz: 0, sx: 0, sy: 0, scale: 0, depth: 0, visible: false };
  }

  reset() {
    this.cooldown = 0;
    this.emitFlash = 0;
    this.waves.length = 0;
    this.monumentEchoes.length = 0;
    this.npcBeacon.pending = false;
    this.npcBeacon.active = false;
    this.npcBeacon.delayTimer = 0;
    this.npcBeacon.life = 0;
    this.npcBeacon.isAwaken = false;
  }

  /**
   * Emits a new expanding sonar pulse from the player's position if off cooldown.
   */
  emit(x, y, z) {
    if (this.cooldown > 0) return false;
    this.cooldown = this.cooldownDuration;
    this.emitFlash = 1.0;

    if (this.waves.length >= this.maxWaves) {
      this.waves.shift();
    }
    this.waves.push({
      ox: x,
      oy: y,
      oz: z,
      radius: 0.4,
      life: 1.0,
      npcTriggered: false,
      hitVigils: 0, // bitmask for vigilIndex 0, 1, 2
    });
    return true;
  }

  /**
   * Launches an immediate radiant vertical echo pillar from the sentinel when all 3 Vigil
   * Monuments are attuned and its embryonic caul dissolves.
   */
  triggerAwakenBeacon(x, y, z) {
    const b = this.npcBeacon;
    b.pending = false;
    b.active = true;
    b.life = this.beaconDuration * 1.25;
    b.x = x;
    b.y = y;
    b.z = z;
    b.isAwaken = true;
  }

  update(dt, npc, terrain, statueField, puzzle = null) {
    if (this.cooldown > 0) {
      this.cooldown = Math.max(0, this.cooldown - dt);
    }
    if (this.emitFlash > 0) {
      this.emitFlash = Math.max(0, this.emitFlash - dt * 2.4);
    }

    const statues = statueField ? statueField.currentStatues : null;
    const isOrdered = Boolean(puzzle && puzzle.isOrderedMode);

    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.radius += this.speed * dt;
      const frac = w.radius / this.maxRadius;
      w.life = clamp(1 - Math.max(0, (frac - 0.55) / 0.45), 0, 1);

      // Check if expanding wave reached the distant NPC sentinel
      if (!w.npcTriggered && npc && npc.visibility > 0.25) {
        const distToNpc = Math.hypot(npc.x - w.ox, npc.y - w.oy);
        if (w.radius >= distToNpc) {
          w.npcTriggered = true;
          this.npcBeacon.pending = true;
          this.npcBeacon.delayTimer = this.beaconDelay;
          this.npcBeacon.x = npc.x;
          this.npcBeacon.y = npc.y;
          this.npcBeacon.z = terrain.sampleHeight(npc.x, npc.y);
          this.npcBeacon.isAwaken = !npc.isVeiled;
        }
      }

      // Trigger ghostly vertical mist echoes on dormant Vigil Monuments hit by the wave
      // (in Gen 3+ Ordered mode, only echo the active monument in the chain!)
      if (statues) {
        for (let sIdx = 0; sIdx < statues.length; sIdx++) {
          const s = statues[sIdx];
          if (!s.isVigil || s.attuned || s.emerge < 0.6) continue;
          if (isOrdered && s.vigilIndex !== puzzle.activeOrderIndex) continue;
          const bit = 1 << s.vigilIndex;
          if ((w.hitVigils & bit) !== 0) continue;
          const d = Math.hypot(s.x - w.ox, s.y - w.oy);
          if (w.radius >= d) {
            w.hitVigils |= bit;
            this.monumentEchoes.push({
              x: s.x,
              y: s.y,
              z: s.groundZ,
              life: 1.75,
              maxLife: 1.75,
            });
          }
        }
      }

      if (w.radius >= this.maxRadius) {
        this.waves.splice(i, 1);
      }
    }

    for (let i = this.monumentEchoes.length - 1; i >= 0; i--) {
      this.monumentEchoes[i].life -= dt;
      if (this.monumentEchoes[i].life <= 0) {
        this.monumentEchoes.splice(i, 1);
      }
    }

    // Update delayed vertical NPC return beacon
    const b = this.npcBeacon;
    if (b.pending) {
      b.delayTimer -= dt;
      if (npc && npc.visibility > 0.25) {
        b.x = npc.x;
        b.y = npc.y;
        b.z = terrain.sampleHeight(npc.x, npc.y);
      }
      if (b.delayTimer <= 0) {
        b.pending = false;
        b.active = true;
        b.life = this.beaconDuration;
      }
    }
    if (b.active) {
      b.life -= dt;
      if (npc && npc.visibility > 0.25) {
        b.x = npc.x;
        b.y = npc.y;
        b.z = terrain.sampleHeight(npc.x, npc.y);
      }
      if (b.life <= 0) {
        b.active = false;
        b.life = 0;
        b.isAwaken = false;
      }
    }
  }

  /**
   * Zero-allocation query returning peak sonar ring intensity [0, 1] and outward
   * unit vector (dx, dy) at world coordinates (x, y).
   */
  sampleWave(x, y, out) {
    out.intensity = 0;
    out.dx = 0;
    out.dy = 0;
    const count = this.waves.length;
    if (count === 0) return out;

    const halfBand = this.bandwidth * 0.5;
    for (let i = 0; i < count; i++) {
      const w = this.waves[i];
      const rx = x - w.ox;
      const ry = y - w.oy;
      const d = Math.hypot(rx, ry);
      const delta = Math.abs(d - w.radius);
      if (delta < halfBand) {
        const u = 1 - delta / halfBand;
        const val = u * u * w.life;
        if (val > out.intensity) {
          out.intensity = val;
          if (d > 0.001) {
            out.dx = rx / d;
            out.dy = ry / d;
          }
        }
      }
    }
    return out;
  }

  getBeaconStrength() {
    if (!this.npcBeacon.active) return 0;
    const frac = clamp(this.npcBeacon.life / this.beaconDuration, 0, 1);
    const fadeIn = clamp((1 - frac) * 6.0, 0, 1);
    return fadeIn * Math.pow(frac, 0.75);
  }

  /**
   * Renders brief vertical pale-bone mist echo wisps above dormant Vigil Monuments
   * struck by a sonar wave so distant silhouettes reveal themselves in cold dusk fog.
   */
  drawMonumentEchoes(ctx, camera) {
    if (this.monumentEchoes.length === 0) return;

    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < this.monumentEchoes.length; i++) {
      const e = this.monumentEchoes[i];
      const frac = clamp(e.life / e.maxLife, 0, 1);
      const strength = Math.sin(frac * Math.PI);
      if (strength <= 0.02) continue;

      const pBase = camera.projectInto(e.x, e.y, e.z + 1.2, this._pBase);
      const pTop = camera.projectInto(e.x, e.y, e.z + 8.5, this._pTop);
      if (!pBase.visible && !pTop.visible) continue;

      const bx = pBase.visible ? pBase.sx : pTop.sx;
      const by = pBase.visible ? pBase.sy : camera.height;
      const tx = pTop.visible ? pTop.sx : pBase.sx;
      const ty = pTop.visible ? pTop.sy : -30;

      const grad = ctx.createLinearGradient(bx, by, tx, ty);
      grad.addColorStop(0.0, `rgba(232, 224, 206, ${(strength * 0.42).toFixed(3)})`);
      grad.addColorStop(0.45, `rgba(184, 214, 224, ${(strength * 0.24).toFixed(3)})`);
      grad.addColorStop(1.0, 'rgba(184, 214, 224, 0)');

      ctx.strokeStyle = grad;
      ctx.lineWidth = Math.max(2.0, 0.22 * (pBase.visible ? pBase.scale : pTop.scale));
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(tx, ty);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Renders the tall vertical return light beam rising above intervening ridges
   * from the sentinel's coordinates (softly muted while veiled, radiant once awakened).
   */
  drawNpcBeacon(ctx, camera, worldState, time, npc) {
    const strength = this.getBeaconStrength();
    if (strength <= 0.01) return;

    const b = this.npcBeacon;
    const pBase = camera.projectInto(b.x, b.y, b.z, this._pBase);
    const pTop = camera.projectInto(b.x, b.y, b.z + 16.5, this._pTop);
    if (!pBase.visible && !pTop.visible) return;

    const bx = pBase.visible ? pBase.sx : pTop.sx;
    const by = pBase.visible ? pBase.sy : camera.height;
    const tx = pTop.visible ? pTop.sx : pBase.sx;
    const ty = pTop.visible ? pTop.sy : -40;
    const scaleRef = pBase.visible ? pBase.scale : pTop.scale;

    const isVeiled = npc ? npc.isVeiled : false;
    const pal = worldState.currentWorld.palette.portalPrimary;
    const colR = isVeiled ? 228 : Math.round(pal[0] * 0.55 + 115);
    const colG = isVeiled ? 220 : Math.round(pal[1] * 0.55 + 115);
    const colB = isVeiled ? 210 : Math.round(pal[2] * 0.55 + 115);

    const beamW = Math.max(3.5, (isVeiled ? 0.28 : 0.44) * scaleRef);
    const shimmer = 0.85 + 0.15 * Math.sin(time * 5.0);
    const a = strength * shimmer * (isVeiled ? 0.58 : 1.0);

    ctx.save();

    const outerGrad = ctx.createLinearGradient(bx, by, tx, ty);
    outerGrad.addColorStop(0.0, `rgba(${colR},${colG},${colB},${(a * 0.50).toFixed(3)})`);
    outerGrad.addColorStop(0.35, `rgba(${colR},${colG},${colB},${(a * 0.30).toFixed(3)})`);
    outerGrad.addColorStop(0.75, `rgba(255, 244, 210, ${(a * 0.12).toFixed(3)})`);
    outerGrad.addColorStop(1.0, `rgba(${colR},${colG},${colB},0)`);

    ctx.strokeStyle = outerGrad;
    ctx.lineWidth = beamW * 2.3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(tx, ty);
    ctx.stroke();

    const coreGrad = ctx.createLinearGradient(bx, by, tx, ty);
    coreGrad.addColorStop(0.0, `rgba(255, 253, 242, ${(a * 0.88).toFixed(3)})`);
    coreGrad.addColorStop(0.55, `rgba(${colR},${colG},${colB},${(a * 0.60).toFixed(3)})`);
    coreGrad.addColorStop(1.0, `rgba(${colR},${colG},${colB},0)`);

    ctx.strokeStyle = coreGrad;
    ctx.lineWidth = Math.max(1.5, beamW * 0.50);
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(tx, ty);
    ctx.stroke();

    if (!isVeiled) {
      const elapsed = this.beaconDuration - b.life;
      for (let r = 0; r < 2; r++) {
        const cycle = ((elapsed * 0.85 + r * 0.5) % 1 + 1) % 1;
        const ringZ = b.z + 0.8 + cycle * 9.5;
        const pRing = camera.project(b.x, b.y, ringZ);
        if (!pRing.visible) continue;
        const ringA = (1 - cycle) * a * 0.72;
        const rx = Math.max(5, (0.55 + cycle * 0.95) * pRing.scale);
        const ry = rx * camera.pitchSin * 0.6;
        ctx.strokeStyle = `rgba(255, 250, 232, ${ringA.toFixed(3)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(pRing.sx, pRing.sy, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  /**
   * Subtle left/right screen-edge directional chevron glint when the sentinel beacon
   * is active outside the current camera FOV.
   */
  drawOffscreenGlint(ctx, width, height, camera, worldState, npc) {
    const strength = this.getBeaconStrength();
    if (strength <= 0.02) return;

    const b = this.npcBeacon;
    const p = camera.projectInto(b.x, b.y, b.z + 2.5, this._pBase);
    const onScreen = p.visible && p.sx >= 28 && p.sx <= width - 28;
    if (onScreen) return;

    const isRight = p.cx >= 0;
    const edgeX = isRight ? width - 14 : 14;
    const edgeY = clamp(camera.horizonY + 10, height * 0.25, height * 0.65);

    const isVeiled = npc ? npc.isVeiled : false;
    const pal = worldState.currentWorld.palette.portalPrimary;
    const colR = isVeiled ? 226 : Math.round(pal[0] * 0.55 + 115);
    const colG = isVeiled ? 218 : Math.round(pal[1] * 0.55 + 115);
    const colB = isVeiled ? 208 : Math.round(pal[2] * 0.55 + 115);
    const eff = strength * (isVeiled ? 0.58 : 1.0);

    ctx.save();
    const glowR = 52;
    const grad = ctx.createRadialGradient(edgeX, edgeY, 2, edgeX, edgeY, glowR);
    grad.addColorStop(0.0, `rgba(255, 252, 238, ${(eff * 0.78).toFixed(3)})`);
    grad.addColorStop(0.35, `rgba(${colR},${colG},${colB},${(eff * 0.42).toFixed(3)})`);
    grad.addColorStop(1.0, `rgba(${colR},${colG},${colB},0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(edgeX, edgeY, glowR, 0, Math.PI * 2);
    ctx.fill();

    const dir = isRight ? 1 : -1;
    ctx.strokeStyle = `rgba(255, 252, 240, ${(eff * 0.85).toFixed(3)})`;
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(edgeX - dir * 5, edgeY - 8);
    ctx.lineTo(edgeX + dir * 2, edgeY);
    ctx.lineTo(edgeX - dir * 5, edgeY + 8);
    ctx.stroke();

    ctx.restore();
  }
}
