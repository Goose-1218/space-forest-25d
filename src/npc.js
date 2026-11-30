/**
 * Relocating sentinel ("hello world") with Organic Embryonic Caul / Veil (Milestone 4):
 *  - Begins each generation encased inside an eerie translucent pale embryonic membrane
 *    with thin suspended organic filaments (NOT a clean sci-fi forcefield).
 *  - Hovering silently while veiled ("hello world" hidden). Touching it early emits a soft
 *    harmonic guiding ripple illuminating the umbilical sky-threads toward dormant Vigil Monuments.
 *  - Attuning all 3 Vigil Monuments dissolves the embryonic caul in a luminous awakening bloom,
 *    revealing a hauntingly quiet "hello world" and arming the generational & orbital shift.
 */

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(t) {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

export class CornerNpc {
  constructor(morphCfg, terrain, worldState) {
    this.triggerRadius = morphCfg.npcTriggerRadius;
    this.cooldownDuration = morphCfg.npcCooldown;

    const anchor = worldState.currentWorld.npcAnchor;
    this.x = anchor.x;
    this.y = anchor.y;
    this.groundZ = terrain.sampleHeight(this.x, this.y);
    this.hoverZ = this.groundZ + 0.55;

    this.bobPhase = 0;
    this.proximityRatio = 0;
    this.state = 'idle';
    this.visibility = 1.0;
    this.cooldown = 0;
    this.phaseTimer = 0;
    this.pendingAnchor = null;

    // Milestone 4 organic embryonic caul & awakening states
    this.veilAlpha = 1.0;
    this.isVeiled = true;
    this.awakenBloom = 0;
    this.guideRipple = 0;

    this.departurePulse = null;
    this.burstParticles = [];
    this.labelAnchor = { sx: 0, sy: 0, scale: 1, cz: 10, visible: false };
    this.onRequestShift = null;
  }

  resetVeil() {
    this.isVeiled = true;
    this.veilAlpha = 1.0;
    this.awakenBloom = 0;
    this.guideRipple = 0;
  }

  resetTo(anchor, terrain) {
    this.x = anchor.x;
    this.y = anchor.y;
    this.groundZ = terrain.sampleHeight(this.x, this.y);
    this.hoverZ = this.groundZ + 0.55;
    this.state = 'idle';
    this.visibility = 1.0;
    this.cooldown = 0.5;
    this.phaseTimer = 0;
    this.pendingAnchor = null;
    this.departurePulse = null;
    this.burstParticles.length = 0;
    this.resetVeil();
  }

  /**
   * Called when all 3 Maternal Vigil Monuments are attuned: dissolves the organic caul
   * in a luminous pale bloom & ascending motes, awakening the sentinel.
   */
  triggerAwakenBloom() {
    this.isVeiled = false;
    this.awakenBloom = 1.0;
    for (let i = 0; i < 24; i++) {
      const ang = (i / 24) * Math.PI * 2 + (i % 3) * 0.19;
      const spd = 0.55 + (i % 5) * 0.34;
      this.burstParticles.push({
        x: this.x + Math.cos(ang) * 0.25,
        y: this.y + Math.sin(ang) * 0.25,
        z: this.hoverZ + 0.55 + (i % 6) * 0.24,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        vz: 0.9 + (i % 4) * 0.38,
        age: 0,
        lifetime: 0.95 + (i % 5) * 0.18,
        radius: 0.09 + (i % 3) * 0.035,
      });
    }
  }

  /**
   * Called when the orb touches the sentinel before the Vigil is complete.
   */
  triggerGuideRipple() {
    this.guideRipple = 1.0;
  }

  beginRelocate(nextAnchor) {
    this.pendingAnchor = { x: nextAnchor.x, y: nextAnchor.y };
    this.state = 'dissolving';
    this.phaseTimer = 0;

    this.departurePulse = {
      x: this.x,
      y: this.y,
      z: this.groundZ,
      life: 1.0,
    };

    for (let i = 0; i < 22; i++) {
      const ang = (i / 22) * Math.PI * 2 + (i % 3) * 0.21;
      const spd = 0.8 + (i % 5) * 0.42;
      this.burstParticles.push({
        x: this.x + Math.cos(ang) * 0.18,
        y: this.y + Math.sin(ang) * 0.18,
        z: this.hoverZ + 0.35 + (i % 7) * 0.22,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        vz: 1.1 + (i % 4) * 0.45,
        age: 0,
        lifetime: 0.75 + (i % 5) * 0.14,
        radius: 0.11 + (i % 3) * 0.04,
      });
    }
  }

  update(dt, player, terrain, worldState, terrainCfg, puzzle, isCutsceneActive = false) {
    this.bobPhase += dt * 1.55;

    // Smoothly dissolve organic embryonic caul upon awakening
    const targetVeil = this.isVeiled ? 1.0 : 0.0;
    const veilRate = this.isVeiled ? 2.5 : 1.05;
    this.veilAlpha += (targetVeil - this.veilAlpha) * (1 - Math.exp(-veilRate * dt));
    if (!this.isVeiled && this.veilAlpha < 0.01) this.veilAlpha = 0;

    if (this.awakenBloom > 0) {
      this.awakenBloom = Math.max(0, this.awakenBloom - dt * 0.72);
    }
    if (this.guideRipple > 0) {
      this.guideRipple = Math.max(0, this.guideRipple - dt * 0.88);
    }

    if (this.departurePulse) {
      this.departurePulse.z = terrain.sampleHeight(this.departurePulse.x, this.departurePulse.y);
      this.departurePulse.life -= dt * 0.82;
      if (this.departurePulse.life <= 0) {
        this.departurePulse = null;
      }
    }

    for (let i = this.burstParticles.length - 1; i >= 0; i--) {
      const p = this.burstParticles[i];
      p.age += dt;
      if (p.age >= p.lifetime) {
        this.burstParticles.splice(i, 1);
        continue;
      }
      const drag = Math.exp(-2.1 * dt);
      p.vx *= drag;
      p.vy *= drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
    }

    if (this.state === 'dissolving') {
      this.phaseTimer += dt;
      const t = clamp(this.phaseTimer / 0.55, 0, 1);
      this.visibility = 1 - smoothstep(t);
      if (t >= 1) {
        if (this.pendingAnchor) {
          this.x = this.pendingAnchor.x;
          this.y = this.pendingAnchor.y;
          this.pendingAnchor = null;
        }
        this.visibility = 0;
        this.resetVeil();
        this.state = 'relocating';
        this.phaseTimer = 0;
      }
    } else if (this.state === 'relocating') {
      this.visibility = 0;
      if (!worldState.isMorphing || worldState.morphT >= 0.48) {
        this.state = 'emerging';
        this.phaseTimer = 0;
      }
    } else if (this.state === 'emerging') {
      this.phaseTimer += dt;
      const t = clamp(this.phaseTimer / 0.85, 0, 1);
      this.visibility = smoothstep(t);
      if (t >= 1) {
        this.visibility = 1.0;
        this.state = 'idle';
        this.cooldown = this.cooldownDuration;
      }
    } else {
      this.visibility = 1.0;
      if (this.cooldown > 0) {
        this.cooldown = Math.max(0, this.cooldown - dt);
      }
    }

    this.groundZ = terrain.sampleHeight(this.x, this.y);
    const emergeLift = (1 - this.visibility) * 0.45;
    this.hoverZ = this.groundZ + 0.52 + Math.sin(this.bobPhase) * 0.10 + emergeLift;

    const dist = Math.hypot(player.x - this.x, player.y - this.y);
    this.proximityRatio = this.state === 'idle' ? clamp(1 - (dist - this.triggerRadius) / 7.5, 0, 1) : 0;

    if (
      this.state === 'idle' &&
      this.cooldown <= 0 &&
      !worldState.isMorphing &&
      !isCutsceneActive &&
      dist <= this.triggerRadius
    ) {
      if (puzzle && !puzzle.sentinelUnlocked) {
        // Still veiled: emit gentle guiding harmonic ripple pointing toward unlit Vigil Monuments
        puzzle.onVeiledSentinelTouch(this);
      } else if (typeof this.onRequestShift === 'function') {
        this.onRequestShift(this.x, this.y);
      } else {
        worldState.triggerNewShift(this.x, this.y, { x: player.x, y: player.y }, terrainCfg);
      }
    }
  }

  _getAccentRgb(worldState) {
    const palA = worldState.currentWorld.palette.portalPrimary;
    const palB = worldState.nextWorld ? worldState.nextWorld.palette.portalPrimary : palA;
    const t = worldState.isMorphing ? worldState.morphT : 0;
    return [
      Math.round(lerp(palA[0], palB[0], t) * 0.72 + 72),
      Math.round(lerp(palA[1], palB[1], t) * 0.72 + 72),
      Math.round(lerp(palA[2], palB[2], t) * 0.72 + 72),
    ];
  }

  drawDeparturePulse(ctx, camera, worldState) {
    if (!this.departurePulse) return;
    const dp = this.departurePulse;
    const p = camera.project(dp.x, dp.y, dp.z);
    if (!p.visible) return;

    const rx = 1.05 * p.scale;
    const ry = rx * camera.pitchSin;
    const col = this._getAccentRgb(worldState);
    const prog = 1 - dp.life;

    ctx.save();
    ctx.translate(p.sx, p.sy);
    ctx.scale(1, ry / (rx || 1));

    const expandR = rx * (0.85 + prog * 5.6);
    ctx.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},${(dp.life * 0.85).toFixed(3)})`;
    ctx.lineWidth = 2.6 * dp.life;
    ctx.beginPath();
    ctx.arc(0, 0, expandR, 0, Math.PI * 2);
    ctx.stroke();

    if (dp.life > 0.35) {
      const flashA = ((dp.life - 0.35) / 0.65) * 0.52;
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx * (1.8 + prog * 1.4));
      g.addColorStop(0.0, `rgba(255, 252, 240, ${flashA.toFixed(3)})`);
      g.addColorStop(0.45, `rgba(${col[0]},${col[1]},${col[2]},${(flashA * 0.55).toFixed(3)})`);
      g.addColorStop(1.0, `rgba(${col[0]},${col[1]},${col[2]},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rx * (1.8 + prog * 1.4), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  drawBurstParticle(ctx, pt, camera, worldState) {
    const life = clamp(1 - pt.age / pt.lifetime, 0, 1);
    if (life <= 0.01) return;
    const p = camera.project(pt.x, pt.y, pt.z);
    if (!p.visible) return;

    const r = Math.max(2, pt.radius * p.scale * (0.4 + 0.8 * life));
    const col = this._getAccentRgb(worldState);

    const grad = ctx.createRadialGradient(p.sx, p.sy, 0, p.sx, p.sy, r * 2.8);
    grad.addColorStop(0.0, `rgba(255, 253, 244, ${(life * 0.92).toFixed(3)})`);
    grad.addColorStop(0.42, `rgba(${col[0]},${col[1]},${col[2]},${(life * 0.58).toFixed(3)})`);
    grad.addColorStop(1.0, `rgba(${col[0]},${col[1]},${col[2]},0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(p.sx, p.sy, r * 2.8, 0, Math.PI * 2);
    ctx.fill();
  }

  drawShadow(ctx, camera, time, worldState) {
    if (this.visibility <= 0.02) return;
    const p = camera.project(this.x, this.y, this.groundZ);
    if (!p.visible) return;

    const vis = this.visibility;
    const rx = 1.10 * p.scale * (0.6 + 0.4 * vis);
    if (rx < 1.5) return;
    const ry = rx * camera.pitchSin;

    ctx.save();
    ctx.translate(p.sx, p.sy);
    ctx.scale(1, ry / rx);

    const shadowGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    shadowGrad.addColorStop(0.0, `rgba(5, 8, 22, ${(0.52 * vis).toFixed(3)})`);
    shadowGrad.addColorStop(0.65, `rgba(8, 12, 28, ${(0.24 * vis).toFixed(3)})`);
    shadowGrad.addColorStop(1.0, 'rgba(8, 12, 28, 0)');
    ctx.fillStyle = shadowGrad;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();

    // Subtle ground ring: muted pale ivory while veiled, softly luminous once awakened
    const col = this._getAccentRgb(worldState);
    const ringPulse = 0.72 + 0.28 * Math.sin(time * 2.0);
    const ringAlpha = ((this.isVeiled ? 0.16 : 0.30) * ringPulse + this.proximityRatio * 0.20) * vis;
    ctx.strokeStyle = this.isVeiled
      ? `rgba(228, 222, 214, ${ringAlpha.toFixed(3)})`
      : `rgba(${col[0]},${col[1]},${col[2]},${ringAlpha.toFixed(3)})`;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.arc(0, 0, rx * 0.78, 0, Math.PI * 2);
    ctx.stroke();

    // Gentle guiding ripple when player touches the veiled sentinel early
    if (this.guideRipple > 0.02) {
      const prog = 1 - this.guideRipple;
      const gr = rx * (0.8 + prog * 4.4);
      ctx.strokeStyle = `rgba(240, 232, 218, ${(this.guideRipple * 0.65).toFixed(3)})`;
      ctx.lineWidth = 1.8 * this.guideRipple;
      ctx.beginPath();
      ctx.arc(0, 0, gr, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  drawBody(ctx, camera, time, worldState) {
    const baseP = camera.project(this.x, this.y, this.hoverZ);
    const midP = camera.project(this.x, this.y, this.hoverZ + 0.95);
    const headP = camera.project(this.x, this.y, this.hoverZ + 1.52);
    const topP = camera.project(this.x, this.y, this.hoverZ + 1.98);

    this.labelAnchor.sx = topP.sx;
    this.labelAnchor.sy = topP.sy;
    this.labelAnchor.scale = topP.scale;
    this.labelAnchor.cz = topP.cz;
    this.labelAnchor.visible = topP.visible && baseP.visible;

    const vis = this.visibility;
    if (vis <= 0.02 || !baseP.visible || !midP.visible || !headP.visible) return;

    const s = baseP.scale;
    const w = 0.42 * s * (0.65 + 0.35 * vis);
    const pulse = 0.88 + 0.12 * Math.sin(time * 2.2);
    const col = this._getAccentRgb(worldState);
    const veil = this.veilAlpha;

    ctx.save();
    ctx.globalAlpha = vis;

    // Aura (dimmer & pale-bone while encased inside embryonic caul; serene & radiant when awakened)
    const auraR = Math.max(22, 2.25 * s * pulse);
    const aura = ctx.createRadialGradient(midP.sx, midP.sy, 2, midP.sx, midP.sy, auraR);
    const auraA = lerp(0.32 + this.proximityRatio * 0.14, 0.18, veil);
    aura.addColorStop(0.0, `rgba(${col[0]},${col[1]},${col[2]},${auraA.toFixed(3)})`);
    aura.addColorStop(0.45, `rgba(${col[0]},${col[1]},${col[2]},${(auraA * 0.35).toFixed(3)})`);
    aura.addColorStop(1.0, `rgba(${col[0]},${col[1]},${col[2]},0)`);
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(midP.sx, midP.sy, auraR, 0, Math.PI * 2);
    ctx.fill();

    // Inner cloaked sentinel silhouette (slightly muted behind embryonic membrane when veiled)
    ctx.save();
    ctx.globalAlpha = vis * lerp(1.0, 0.62, veil);

    const cloakGradL = ctx.createLinearGradient(midP.sx - w, headP.sy, midP.sx, baseP.sy);
    cloakGradL.addColorStop(0.0, 'rgba(248, 250, 255, 0.84)');
    cloakGradL.addColorStop(0.55, `rgba(${col[0]},${col[1]},${col[2]},0.54)`);
    cloakGradL.addColorStop(1.0, `rgba(${col[0]},${col[1]},${col[2]},0.12)`);

    ctx.fillStyle = cloakGradL;
    ctx.beginPath();
    ctx.moveTo(midP.sx, headP.sy + 0.12 * s);
    ctx.lineTo(midP.sx - w, baseP.sy - 0.08 * s);
    ctx.lineTo(midP.sx, baseP.sy + 0.14 * s);
    ctx.closePath();
    ctx.fill();

    const cloakGradR = ctx.createLinearGradient(midP.sx, headP.sy, midP.sx + w, baseP.sy);
    cloakGradR.addColorStop(0.0, `rgba(${col[0]},${col[1]},${col[2]},0.66)`);
    cloakGradR.addColorStop(0.6, `rgba(${Math.round(col[0] * 0.6)},${Math.round(col[1] * 0.65)},${Math.round(col[2] * 0.84)},0.40)`);
    cloakGradR.addColorStop(1.0, 'rgba(42, 54, 96, 0.10)');

    ctx.fillStyle = cloakGradR;
    ctx.beginPath();
    ctx.moveTo(midP.sx, headP.sy + 0.12 * s);
    ctx.lineTo(midP.sx + w, baseP.sy - 0.08 * s);
    ctx.lineTo(midP.sx, baseP.sy + 0.14 * s);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 252, 240, 0.60)';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.moveTo(midP.sx, headP.sy + 0.14 * s);
    ctx.lineTo(midP.sx, baseP.sy + 0.10 * s);
    ctx.stroke();

    const headR = Math.max(3.5, 0.19 * s);
    if (veil < 0.75) {
      ctx.save();
      ctx.globalAlpha = vis * (1 - veil);
      ctx.translate(headP.sx, headP.sy - headR * 0.25);
      ctx.rotate(Math.sin(time * 0.9) * 0.12);
      ctx.strokeStyle = `rgba(${col[0]},${col[1]},${col[2]},0.78)`;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.ellipse(0, 0, headR * 2.25, headR * 0.72, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const headGrad = ctx.createRadialGradient(
      headP.sx - headR * 0.2,
      headP.sy - headR * 0.2,
      headR * 0.1,
      headP.sx,
      headP.sy,
      headR * 1.45
    );
    headGrad.addColorStop(0.0, '#fffef8');
    headGrad.addColorStop(0.55, `rgba(${col[0]},${col[1]},${col[2]},0.88)`);
    headGrad.addColorStop(1.0, `rgba(${col[0]},${col[1]},${col[2]},0)`);
    ctx.fillStyle = headGrad;
    ctx.beginPath();
    ctx.arc(headP.sx, headP.sy, headR * 1.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Eerie Organic Translucent Pale Embryonic Caul / Membrane & Suspended Filaments
    if (veil > 0.02) {
      this._drawOrganicCaul(ctx, midP.sx, midP.sy, s, time, veil);
    }

    // Luminous awakening bloom when the 3rd Vigil Monument dissolves the caul
    if (this.awakenBloom > 0.02) {
      const prog = 1 - this.awakenBloom;
      const bR = Math.max(24, s * (1.2 + prog * 4.8));
      const bg = ctx.createRadialGradient(midP.sx, midP.sy, 0, midP.sx, midP.sy, bR);
      bg.addColorStop(0.0, `rgba(255, 252, 238, ${(this.awakenBloom * 0.82).toFixed(3)})`);
      bg.addColorStop(0.38, `rgba(246, 224, 186, ${(this.awakenBloom * 0.42).toFixed(3)})`);
      bg.addColorStop(1.0, 'rgba(220, 210, 236, 0)');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(midP.sx, midP.sy, bR, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(255, 248, 228, ${(this.awakenBloom * 0.78).toFixed(3)})`;
      ctx.lineWidth = 2.0 * this.awakenBloom;
      ctx.beginPath();
      ctx.arc(midP.sx, midP.sy, bR * 0.72, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  /**
   * Renders an uncanny organic embryonic membrane cocoon with irregular slow-breathing
   * lobes and thin suspended pale sinew filaments (NOT a geometric sci-fi forcefield).
   */
  _drawOrganicCaul(ctx, cx, cy, scale, time, veil) {
    const rx = Math.max(10, 0.74 * scale);
    const ry = Math.max(16, 1.24 * scale);
    const pulse = 1 + Math.sin(time * 1.15) * 0.035;

    ctx.save();
    ctx.translate(cx, cy);

    // 6 thin pale suspended organic filaments tethering & drifting softly from the caul
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(0.7, 0.018 * scale);
    for (let i = 0; i < 6; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const tier = Math.floor(i / 2);
      const yStart = (-0.55 + tier * 0.52) * ry;
      const xStart = side * rx * (0.72 + (tier === 1 ? 0.18 : 0.04));
      const sway = Math.sin(time * 1.1 + i * 1.37) * rx * 0.28;
      const xEnd = xStart + side * rx * (0.65 + (i % 3) * 0.25) + sway;
      const yEnd = yStart + (tier === 0 ? -ry * 0.38 : ry * 0.42);
      const xc = (xStart + xEnd) * 0.5 + sway * 0.6;
      const yc = (yStart + yEnd) * 0.5 + ry * 0.14;

      ctx.strokeStyle = `rgba(226, 218, 206, ${(0.34 * veil).toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(xStart, yStart);
      ctx.quadraticCurveTo(xc, yc, xEnd, yEnd);
      ctx.stroke();
    }

    // Irregular undulating organic membrane contour (8 smoothed lobes breathing slowly)
    const pts = 12;
    ctx.beginPath();
    for (let k = 0; k <= pts; k++) {
      const ang = (k / pts) * Math.PI * 2;
      const wobble =
        1 +
        Math.sin(ang * 3 + time * 0.9) * 0.055 +
        Math.cos(ang * 5 - time * 0.65) * 0.032;
      const px = Math.cos(ang) * rx * pulse * wobble;
      const py = Math.sin(ang) * ry * pulse * (wobble + (Math.sin(ang) > 0 ? 0.06 : -0.02));
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();

    // Translucent pale amniotic membrane fill (warm ivory edge, eerie misty center)
    const sacGrad = ctx.createRadialGradient(-rx * 0.18, -ry * 0.22, rx * 0.12, 0, 0, ry * 1.08);
    sacGrad.addColorStop(0.0, `rgba(244, 236, 224, ${(0.12 * veil).toFixed(3)})`);
    sacGrad.addColorStop(0.58, `rgba(218, 212, 208, ${(0.24 * veil).toFixed(3)})`);
    sacGrad.addColorStop(0.88, `rgba(236, 224, 208, ${(0.38 * veil).toFixed(3)})`);
    sacGrad.addColorStop(1.0, `rgba(186, 174, 176, ${(0.18 * veil).toFixed(3)})`);
    ctx.fillStyle = sacGrad;
    ctx.fill();

    // Faint organic membrane fold veins wrapping vertically across the caul
    ctx.strokeStyle = `rgba(242, 232, 218, ${(0.32 * veil).toFixed(3)})`;
    ctx.lineWidth = Math.max(0.8, 0.022 * scale);
    ctx.stroke();

    ctx.strokeStyle = `rgba(232, 222, 212, ${(0.22 * veil).toFixed(3)})`;
    ctx.lineWidth = Math.max(0.6, 0.016 * scale);
    for (let v = -1; v <= 1; v += 2) {
      const wave = Math.sin(time * 0.85 + v) * rx * 0.12;
      ctx.beginPath();
      ctx.moveTo(v * rx * 0.16, -ry * 0.88);
      ctx.bezierCurveTo(
        v * rx * 0.62 + wave,
        -ry * 0.28,
        v * rx * 0.56 - wave,
        ry * 0.34,
        v * rx * 0.12,
        ry * 0.90
      );
      ctx.stroke();
    }

    ctx.restore();
  }

  /**
   * Renders "hello world" hauntingly quiet once the embryonic caul dissolves.
   * Remains completely silent (hidden) while the sentinel is veiled.
   */
  drawLabel(ctx, time, camera, worldState, sonar) {
    if (this.visibility <= 0.04 || this.veilAlpha > 0.45) return;
    const wakeFade = clamp(1 - this.veilAlpha / 0.45, 0, 1);

    const topP = camera.project(this.x, this.y, this.hoverZ + 2.04);
    if (!topP.visible) return;

    const beaconBoost = sonar ? sonar.getBeaconStrength() : 0;
    const distFade = clamp(1 - (topP.cz - 12) / 20, 0.18, 1.0);
    const effectiveFade = Math.max(distFade, beaconBoost * 0.85);

    const bobY = Math.sin(time * 1.45) * 3.0;
    const x = topP.sx;
    const y = topP.sy - 14 + bobY;

    // Hauntingly quiet whisper rather than a bright UI tag
    const breathe = 0.82 + 0.18 * Math.sin(time * 1.7);
    const alpha = clamp(
      (0.68 * breathe + this.proximityRatio * 0.12) * this.visibility * wakeFade * effectiveFade,
      0,
      0.80
    );
    if (alpha <= 0.025) return;

    const col = this._getAccentRgb(worldState);

    ctx.save();
    ctx.font = '300 12.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.shadowColor = `rgba(${col[0]},${col[1]},${col[2]},${(alpha * 0.62).toFixed(3)})`;
    ctx.shadowBlur = 10;
    ctx.fillStyle = `rgba(238, 240, 244, ${alpha.toFixed(3)})`;

    const text = 'hello world';
    if ('letterSpacing' in ctx) {
      ctx.letterSpacing = '3.2px';
      ctx.fillText(text, x, y);
    } else {
      ctx.fillText(text.split('').join('\u200A'), x, y);
    }

    ctx.restore();
  }
}
