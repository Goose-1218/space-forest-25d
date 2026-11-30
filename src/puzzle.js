/**
 * Environmental Puzzle System — "The Mother's Gaze" & "The Mother's Blink" (Milestone 5):
 *  - Exact zero-allocation solar sightline raymarch (`isTerrainPointWatched` & `isPointWatched`)
 *    splitting under-arch canopy shelter from directional cast shadows behind monuments.
 *  - Far Orbit sunlit-ridge calibration (`calibrateFarShadowDir`): ensures >= 12% of playable
 *    interior ridge tiles catch golden sunlight at low grazing dusk angles.
 *  - Cached terrain ground shadow baking (`bakeTerrainShadows`) with crisp 68/32 penumbra edges
 *    and Perigee Eclipse 0.45s re-bake throttling for locked 60fps.
 *  - "The Mother's Blink": 1.0s organic telegraph -> 0.85s close -> 2.5s silent eclipse hold
 *    (globally Sheltered in Close Orbit) -> 0.65s open (triggers 3.5s Solar Sigh in Far Orbit).
 *  - Escalating puzzle depth:
 *      * Gen 1-2: Free-order Close Orbit (Shelter / Blink) & Far Orbit (Carry Warmth / Sigh)
 *      * Gen 3+: Ordered Vigil Resonance (0 -> 1 -> 2) with singing active core, cold obsidian
 *        locked monuments, single pulsing umbilical thread, and traveling sky resonance arcs.
 *      * Gen 5 (every 5th gen): Perigee Eclipse Convergence with rapid blinks & ordered chain.
 */

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function smootherstep(t) {
  const x = clamp(t, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
}

/**
 * Pure terrain-only 10-step solar sightline check supporting vertex slot ('current', 'A', 'B').
 */
export function isTerrainPointWatched(x, y, z, terrain, starDir, worldHalfSize, slot = 'current') {
  const lx = starDir.lx;
  const ly = starDir.ly;
  const lz = starDir.lz;

  for (let k = 1; k <= 10; k++) {
    const d = 0.85 * k + 0.19 * k * k;
    const rx = x + lx * d;
    const ry = y + ly * d;
    if (rx < -worldHalfSize || rx > worldHalfSize || ry < -worldHalfSize || ry > worldHalfSize) {
      break;
    }
    const rz = z + lz * d;
    if (terrain.sampleHeightSlot(rx, ry, slot) > rz + 0.08) {
      return false;
    }
  }
  return true;
}

/**
 * Fast zero-allocation solar sightline check testing BOTH terrain ridge occlusion
 * and exact statue shadow geometry (tight under-arch roof + directional cast shadow behind statue).
 */
export function isPointWatched(x, y, z, terrain, statues, starDir, worldHalfSize, slot = 'current') {
  if (!isTerrainPointWatched(x, y, z, terrain, starDir, worldHalfSize, slot)) {
    return false;
  }

  if (statues && statues.length > 0) {
    const lx = starDir.lx;
    const ly = starDir.ly;
    const lz = starDir.lz;
    const horizLen = Math.hypot(lx, ly) || 1;
    const hx = lx / horizLen;
    const hy = ly / horizLen;

    for (let i = 0; i < statues.length; i++) {
      const s = statues[i];
      if (s.emerge <= 0.35) continue;

      const r = s.shadowCradleR || 0.9;
      const dx = s.x - x;
      const dy = s.y - y;
      const distSqXY = dx * dx + dy * dy;

      // 1. Tight overhead roof shelter directly beneath a Vigil Monument's overarching ribs/wings
      if (s.isVigil) {
        const underR = s.underArchR || (s.kind === 'cradleRibs' ? 1.25 : 0.85);
        if (distSqXY < underR * underR && z < s.groundZ + s.shadowCanopyZ1) {
          return false;
        }
      }

      // 2. Directional cast shadow strictly BEHIND the monument away from starDir (proj >= -0.25)
      const proj = dx * hx + dy * hy;
      if (proj < -0.25 || proj > 18.0) continue;

      const perpSq = distSqXY - proj * proj;
      if (perpSq < r * r) {
        const t = (proj > 0 ? proj : 0) / horizLen;
        const rayZ = z + lz * t;
        if (rayZ >= s.groundZ - 0.35 && rayZ <= s.groundZ + s.shadowCanopyZ1) {
          return false;
        }
      }
    }
  }

  return true;
}

/**
 * Far Orbit Sunlit-Ridge Guarantee:
 * Samples interior playable terrain quads and nudges grazing `lz` slightly upward
 * (+0.035/step, capped at 0.30) whenever a border mountain would shadow > 88% of the plateau,
 * ensuring at least ~12% of playable ridges catch crisp golden sunlight in every Far Orbit world.
 */
export function calibrateFarShadowDir(terrain, baseStarDir, worldHalfSize, slot = 'current') {
  const N = terrain.resolution;
  const quads = terrain.quads;
  const horizBase = Math.hypot(baseStarDir.lx, baseStarDir.ly) || 1;
  const ux = baseStarDir.lx / horizBase;
  const uy = baseStarDir.ly / horizBase;

  let lz = baseStarDir.lz;
  let dir = { lx: baseStarDir.lx, ly: baseStarDir.ly, lz };

  for (let pass = 0; pass < 4; pass++) {
    let sunlit = 0;
    let total = 0;

    for (let j = 2; j < N - 2; j += 2) {
      const rowOff = j * N;
      for (let i = 2; i < N - 2; i += 2) {
        const q = quads[rowOff + i];
        if (Math.abs(q.cx) > 15.8 || Math.abs(q.cy) > 15.8) continue;
        const z = terrain.sampleHeightSlot(q.cx, q.cy, slot);
        total++;
        if (isTerrainPointWatched(q.cx, q.cy, z + 0.16, terrain, dir, worldHalfSize, slot)) {
          sunlit++;
        }
      }
    }

    if (total === 0 || sunlit / total >= 0.12 || lz >= 0.30) {
      return dir;
    }

    lz = Math.min(0.30, lz + 0.035);
    const hScale = Math.sqrt(Math.max(0.01, 1 - lz * lz));
    dir = { lx: ux * hScale, ly: uy * hScale, lz };
  }

  return dir;
}

/**
 * Precomputes directional terrain ground shadow mask (`quad.shadow` in [0, 1])
 * with crisp 68/32 penumbra edges. Returns the exact (possibly Far-Orbit calibrated)
 * shadow direction so real-time orb checks align 1:1 with visible terrain shadows.
 */
export function bakeTerrainShadows(terrain, statues, starDir, worldHalfSize, isFarOrbit = false) {
  const effectiveDir = isFarOrbit
    ? calibrateFarShadowDir(terrain, starDir, worldHalfSize, 'current')
    : starDir;

  const N = terrain.resolution;
  const quads = terrain.quads;
  const total = N * N;

  if (!terrain._shadowScratch || terrain._shadowScratch.length !== total) {
    terrain._shadowScratch = new Float32Array(total);
  }
  const raw = terrain._shadowScratch;

  for (let q = 0; q < total; q++) {
    const quad = quads[q];
    if (quad.edgeFade < 0.04) {
      raw[q] = 1.0;
      continue;
    }
    raw[q] = isPointWatched(
      quad.cx,
      quad.cy,
      quad.cz + 0.14,
      terrain,
      statues,
      effectiveDir,
      worldHalfSize,
      'current'
    )
      ? 1.0
      : 0.0;
  }

  // Crisp yet smooth penumbra pass (0.68 center + 0.32 neighbors keeps shadow borders sharp)
  for (let j = 0; j < N; j++) {
    const rowOff = j * N;
    for (let i = 0; i < N; i++) {
      const idx = rowOff + i;
      const center = raw[idx];
      let sum = 0;
      let count = 0;
      for (let dj = -1; dj <= 1; dj++) {
        const nj = j + dj;
        if (nj < 0 || nj >= N) continue;
        const nRow = nj * N;
        for (let di = -1; di <= 1; di++) {
          if (di === 0 && dj === 0) continue;
          const ni = i + di;
          if (ni < 0 || ni >= N) continue;
          sum += raw[nRow + ni];
          count++;
        }
      }
      const avg = count > 0 ? sum / count : center;
      quads[idx].shadow = center * 0.68 + avg * 0.32;
    }
  }

  return effectiveDir;
}

export class PuzzleSystem {
  constructor() {
    this.isOrbWatched = true;
    this.exposureBlend = 0;
    this.warmthCharge = 0;
    this.attunedCount = 0;
    this.sentinelUnlocked = false;
    this.umbilicalReveal = 0;
    this.veiledTouchTimer = 0;

    // Gen 3+ Ordered Vigil Resonance state
    this.isOrderedMode = false;
    this.activeOrderIndex = 0;
    this.resonanceArcs = [];

    // The Mother's Blink & Far Orbit Solar Sigh state
    this.blinkPhase = 'idle'; // 'idle' | 'telegraph' | 'closing' | 'closed' | 'opening'
    this.blinkTimer = 0;
    this.nextBlinkTimer = 15.5;
    this.blinkTelegraph = 0;
    this.blinkAmount = 0;
    this.blinkClosed = false;
    this.solarSighTimer = 0;
    this.solarSigh = 0;

    // Cached shadow state + Gen 5 Perigee throttle
    this.effectiveShadowDir = { lx: 0, ly: -0.94, lz: 0.34 };
    this._forceBake = true;
    this._lastBakeKey = '';
    this._lastBakeAz = 999;
    this._bakeCooldown = 0;
    this._morphBakeTimer = 0;
    this._lastIsClose = true;

    this._pCurr = { cx: 0, cy: 0, cz: 0, sx: 0, sy: 0, scale: 0, depth: 0, visible: false };
    this._pBead = { cx: 0, cy: 0, cz: 0, sx: 0, sy: 0, scale: 0, depth: 0, visible: false };
  }

  invalidateShadows() {
    this._forceBake = true;
  }

  _pickNextBlinkDelay(isPerigee, pCfg) {
    const min = isPerigee ? (pCfg?.perigeeBlinkMin ?? 9.5) : (pCfg?.blinkIntervalMin ?? 14.0);
    const max = isPerigee ? (pCfg?.perigeeBlinkMax ?? 11.5) : (pCfg?.blinkIntervalMax ?? 18.0);
    return min + Math.random() * (max - min);
  }

  resetForGeneration(terrain, statues, starDir, worldHalfSize, generation = 1, orbDist = 0.14, isPerigee = false, pCfg = null) {
    this.attunedCount = 0;
    this.sentinelUnlocked = false;
    this.warmthCharge = 0;
    this.exposureBlend = 0;
    this.umbilicalReveal = 0;
    this.veiledTouchTimer = 0;

    this.isOrderedMode = generation >= 3;
    this.activeOrderIndex = 0;
    this.resonanceArcs.length = 0;

    this.blinkPhase = 'idle';
    this.blinkTimer = 0;
    this.nextBlinkTimer = this._pickNextBlinkDelay(isPerigee, pCfg);
    this.blinkTelegraph = 0;
    this.blinkAmount = 0;
    this.blinkClosed = false;
    this.solarSighTimer = 0;
    this.solarSigh = 0;

    this._forceBake = false;
    this._bakeCooldown = 0;
    this._morphBakeTimer = 0;
    this._lastIsClose = orbDist < 0.5;

    if (statues) {
      for (let i = 0; i < statues.length; i++) {
        const s = statues[i];
        if (s.isVigil) {
          s.attuned = false;
          s.attuneBlend = 0;
          s.attuneBurst = 0;
          s.deflectFlash = 0;
          s.coldFlash = 0;
          s.lockedFlash = 0;
        }
      }
    }

    if (terrain && starDir) {
      this.effectiveShadowDir = bakeTerrainShadows(
        terrain,
        statues || [],
        starDir,
        worldHalfSize,
        orbDist >= 0.5
      );
    }
  }

  /**
   * Immediately triggers The Mother's Blink (skips idle wait directly into closing
   * so clicking "Force Blink" in the D panel gives instant tactile feedback).
   */
  forceBlink() {
    if (this.blinkPhase === 'closing' || this.blinkPhase === 'closed') return false;
    this.blinkPhase = 'closing';
    this.blinkTimer = 0;
    this.blinkTelegraph = 0;
    this.solarSighTimer = 0;
    this.solarSigh = 0;
    return true;
  }

  getBlinkLabel() {
    if (this.blinkPhase === 'closing' || this.blinkPhase === 'closed' || this.blinkPhase === 'opening') {
      return 'Blinking';
    }
    if (this.blinkPhase === 'telegraph') {
      return 'Telegraph';
    }
    if (this.solarSigh > 0.04) {
      return 'Solar Sigh';
    }
    return 'Open';
  }

  /**
   * Synchronously handles live Orbital Distance slider changes in the D panel:
   * clears stale Close/Far state, re-bakes terrain shadows with the new grazing/overhead sun angle,
   * and immediately updates `isOrbWatched`.
   */
  onOrbitChange(orbDist, terrain, statueField, portal, player, worldState, cfg) {
    const isClose = orbDist < 0.5;
    if (isClose) {
      this.warmthCharge = 0;
      this.solarSighTimer = 0;
      this.solarSigh = 0;
    } else {
      this.exposureBlend = 0;
    }
    this._lastIsClose = isClose;

    const baseDir = portal.getShadowDirection(cfg.lighting.lightAngleDeg);
    this.effectiveShadowDir = bakeTerrainShadows(
      terrain,
      statueField.currentStatues,
      baseDir,
      cfg.terrain.worldHalfSize,
      !isClose
    );
    this._forceBake = false;
    this._lastBakeAz = worldState.getStarAzimuth() + portal._orbitDrift;
    this._lastBakeKey = `${worldState.generation}|${terrain.resolution}|${cfg.terrain.amplitude.toFixed(2)}|${Math.round(cfg.lighting.lightAngleDeg)}|${Math.round(orbDist * 20)}`;

    if (this.blinkClosed && isClose) {
      this.isOrbWatched = false;
    } else {
      this.isOrbWatched = isPointWatched(
        player.x,
        player.y,
        player.z,
        terrain,
        statueField.currentStatues,
        this.effectiveShadowDir,
        cfg.terrain.worldHalfSize
      );
    }
  }

  _unlockSentinel(npc, sonar, terrain) {
    if (this.sentinelUnlocked) return;
    this.sentinelUnlocked = true;
    this.umbilicalReveal = Math.max(this.umbilicalReveal, 1.4);
    if (npc) {
      npc.triggerAwakenBloom();
      if (sonar && terrain) {
        sonar.triggerAwakenBeacon(npc.x, npc.y, terrain.sampleHeight(npc.x, npc.y));
      }
    }
  }

  _updateBlinkAndSigh(dt, isCloseOrbit, isPerigee, isPaused, pCfg) {
    if (isPaused) {
      this.blinkTelegraph = Math.max(0, this.blinkTelegraph - dt * 3.0);
      this.blinkAmount = Math.max(0, this.blinkAmount - dt * 2.4);
      if (this.blinkAmount < 0.82) this.blinkClosed = false;
      if (this.blinkAmount <= 0.01) {
        this.blinkAmount = 0;
        this.blinkPhase = 'idle';
        this.blinkTimer = 0;
      }
      return;
    }

    if (this.solarSighTimer > 0) {
      this.solarSighTimer = Math.max(0, this.solarSighTimer - dt);
      const u = clamp(this.solarSighTimer / pCfg.solarSighDuration, 0, 1);
      // Quick warm swell followed by graceful 3.5s fade
      this.solarSigh = Math.sin(Math.pow(u, 0.72) * Math.PI);
    } else {
      this.solarSigh = 0;
    }

    if (this.blinkPhase === 'idle') {
      this.blinkAmount = 0;
      this.blinkTelegraph = 0;
      this.blinkClosed = false;
      this.nextBlinkTimer -= dt;
      if (this.nextBlinkTimer <= 0) {
        this.blinkPhase = 'telegraph';
        this.blinkTimer = 0;
      }
    } else if (this.blinkPhase === 'telegraph') {
      this.blinkTimer += dt;
      const t = clamp(this.blinkTimer / pCfg.blinkTelegraphDuration, 0, 1);
      this.blinkTelegraph = smootherstep(t);
      this.blinkAmount = 0;
      this.blinkClosed = false;
      if (t >= 1) {
        this.blinkPhase = 'closing';
        this.blinkTimer = 0;
        this.blinkTelegraph = 0;
      }
    } else if (this.blinkPhase === 'closing') {
      this.blinkTimer += dt;
      const t = clamp(this.blinkTimer / pCfg.blinkCloseDuration, 0, 1);
      this.blinkAmount = smootherstep(t);
      this.blinkClosed = this.blinkAmount >= 0.82;
      if (t >= 1) {
        this.blinkPhase = 'closed';
        this.blinkTimer = 0;
        this.blinkAmount = 1;
        this.blinkClosed = true;
      }
    } else if (this.blinkPhase === 'closed') {
      this.blinkTimer += dt;
      this.blinkAmount = 1;
      this.blinkClosed = true;
      if (this.blinkTimer >= pCfg.blinkHoldDuration) {
        this.blinkPhase = 'opening';
        this.blinkTimer = 0;
      }
    } else if (this.blinkPhase === 'opening') {
      this.blinkTimer += dt;
      const t = clamp(this.blinkTimer / pCfg.blinkOpenDuration, 0, 1);
      this.blinkAmount = 1 - smootherstep(t);
      this.blinkClosed = this.blinkAmount >= 0.82;
      if (t >= 1) {
        this.blinkPhase = 'idle';
        this.blinkTimer = 0;
        this.blinkAmount = 0;
        this.blinkClosed = false;
        this.nextBlinkTimer = this._pickNextBlinkDelay(isPerigee, pCfg);
        // Far Orbit Solar Sigh: reopening eye briefly sweeps golden warmth over upper/mid slopes
        if (!isCloseOrbit) {
          this.solarSighTimer = pCfg.solarSighDuration;
        }
      }
    }
  }

  update(dt, player, terrain, statueField, npc, portal, worldState, sonar, cfg, isPaused = false) {
    const pCfg = cfg.puzzle;
    const baseDir = portal.getShadowDirection(cfg.lighting.lightAngleDeg);
    const orbDist = worldState.getOrbitalDistance();
    const isCloseOrbit = orbDist < 0.5;
    const isPerigee = worldState.isPerigeeEclipse();
    const activeStatues = statueField.currentStatues;

    // Detect clean Close <-> Far crossing (e.g., mid-morph)
    if (isCloseOrbit !== this._lastIsClose) {
      this._lastIsClose = isCloseOrbit;
      if (isCloseOrbit) {
        this.warmthCharge = 0;
        this.solarSighTimer = 0;
        this.solarSigh = 0;
      } else {
        this.exposureBlend = 0;
      }
    }

    // 1. Update The Mother's Blink & Far Orbit Solar Sigh (keep eye open during guide, morph, or cutscene)
    this._updateBlinkAndSigh(dt, isCloseOrbit, isPerigee, worldState.isMorphing || isPaused, pCfg);

    // 2. Cached terrain ground shadow maintenance + Gen 5 Perigee 0.45s frame-time guard
    if (this._bakeCooldown > 0) {
      this._bakeCooldown = Math.max(0, this._bakeCooldown - dt);
    }

    const starAz = worldState.getStarAzimuth() + portal._orbitDrift;
    const bakeKey = `${worldState.generation}|${terrain.resolution}|${cfg.terrain.amplitude.toFixed(2)}|${Math.round(cfg.lighting.lightAngleDeg)}|${Math.round(orbDist * 20)}`;
    const driftExceeded = Math.abs(starAz - this._lastBakeAz) > (isPerigee ? 0.025 : 0.04);

    let shouldBake = this._forceBake || bakeKey !== this._lastBakeKey;
    if (!shouldBake && driftExceeded && this._bakeCooldown <= 0) {
      shouldBake = true;
    }

    if (worldState.isMorphing) {
      this._morphBakeTimer += dt;
      if (this._morphBakeTimer >= 0.25) {
        this._morphBakeTimer = 0;
        shouldBake = true;
      }
    } else {
      this._morphBakeTimer = 0;
    }

    if (shouldBake) {
      const statuesForShadow = worldState.isMorphing ? statueField.getRenderList() : activeStatues;
      this.effectiveShadowDir = bakeTerrainShadows(
        terrain,
        statuesForShadow,
        baseDir,
        cfg.terrain.worldHalfSize,
        !isCloseOrbit
      );
      this._forceBake = false;
      this._lastBakeKey = bakeKey;
      this._lastBakeAz = starAz;
      this._bakeCooldown = isPerigee ? 0.45 : 0.20;
    }

    // 3. Real-time orb sightline check (respects Close Orbit Blink shelter & Far Orbit Solar Sigh!)
    if (isCloseOrbit && this.blinkClosed) {
      this.isOrbWatched = false;
    } else {
      let queryDir = this.effectiveShadowDir;
      if (!isCloseOrbit && this.solarSigh > 0.05) {
        const sighLz = clamp(queryDir.lz + this.solarSigh * 0.12, 0.14, 0.42);
        const hBase = Math.hypot(queryDir.lx, queryDir.ly) || 1;
        const hScale = Math.sqrt(Math.max(0.01, 1 - sighLz * sighLz)) / hBase;
        queryDir = { lx: queryDir.lx * hScale, ly: queryDir.ly * hScale, lz: sighLz };
      }

      this.isOrbWatched = isPointWatched(
        player.x,
        player.y,
        player.z,
        terrain,
        activeStatues,
        queryDir,
        cfg.terrain.worldHalfSize
      );
    }

    // 4. Orbit-specific atmospheric mechanics (held gently while Field Guide or Cutscene is active)
    if (isPaused) {
      this.exposureBlend = Math.max(0, this.exposureBlend - dt * 2.6);
    } else if (isCloseOrbit) {
      if (this.isOrbWatched && !worldState.isMorphing) {
        this.exposureBlend = clamp(this.exposureBlend + pCfg.exposureBuildRate * dt, 0, 1);
      } else {
        this.exposureBlend = clamp(this.exposureBlend - pCfg.exposureReliefRate * dt, 0, 1);
      }
      this.warmthCharge = Math.max(0, this.warmthCharge - dt * 0.65);
    } else {
      this.exposureBlend = Math.max(0, this.exposureBlend - dt * 2.2);
      if (this.isOrbWatched && !worldState.isMorphing) {
        this.warmthCharge = clamp(this.warmthCharge + pCfg.warmthChargeRate * dt, 0, 1);
      } else {
        this.warmthCharge = Math.max(0, this.warmthCharge - dt / pCfg.warmthDecayDuration);
      }
    }

    // 5. Timers, traveling resonance arcs & Vigil monument states
    if (this.umbilicalReveal > 0) {
      this.umbilicalReveal = Math.max(0, this.umbilicalReveal - dt);
    }
    if (this.veiledTouchTimer > 0) {
      this.veiledTouchTimer = Math.max(0, this.veiledTouchTimer - dt);
    }

    for (let i = this.resonanceArcs.length - 1; i >= 0; i--) {
      const arc = this.resonanceArcs[i];
      arc.progress += dt / arc.duration;
      if (arc.progress >= 1) {
        this.resonanceArcs.splice(i, 1);
      }
    }

    let attuned = 0;
    let totalVigils = 0;
    for (let i = 0; i < activeStatues.length; i++) {
      const s = activeStatues[i];
      if (!s.isVigil) continue;
      totalVigils++;
      if (s.attuned) {
        attuned++;
        s.attuneBlend = clamp((s.attuneBlend || 0) + dt * 1.35, 0, 1);
      } else {
        s.attuneBlend = Math.max(0, (s.attuneBlend || 0) - dt * 2.0);
      }
      if (s.attuneBurst > 0) s.attuneBurst = Math.max(0, s.attuneBurst - dt * 1.15);
      if (s.deflectFlash > 0) s.deflectFlash = Math.max(0, s.deflectFlash - dt * 1.35);
      if (s.coldFlash > 0) s.coldFlash = Math.max(0, s.coldFlash - dt * 1.35);
      if (s.lockedFlash > 0) s.lockedFlash = Math.max(0, s.lockedFlash - dt * 1.55);
    }

    this.attunedCount = attuned;
    if (totalVigils >= pCfg.vigilCount && attuned >= pCfg.vigilCount && !this.sentinelUnlocked && !worldState.isMorphing) {
      this._unlockSentinel(npc, sonar, terrain);
    }
  }

  _spawnResonanceArc(fromStatue, toStatue) {
    if (!fromStatue || !toStatue) return;
    this.resonanceArcs.push({
      fx: fromStatue.x,
      fy: fromStatue.y,
      fz: fromStatue.groundZ + (fromStatue.coreHeight || 2.1),
      tx: toStatue.x,
      ty: toStatue.y,
      tz: toStatue.groundZ + (toStatue.coreHeight || 2.1),
      progress: 0,
      duration: 1.1,
    });
  }

  /**
   * Called on Space press: illuminates umbilical sky-thread(s) and evaluates attunement,
   * deflection, cold shiver, or Gen 3+ locked-order thud near a dormant Vigil Monument.
   */
  onSpacePulse(player, statueField, npc, sonar, worldState, terrain, cfg) {
    const pCfg = cfg.puzzle;
    if (!this.sentinelUnlocked) {
      this.umbilicalReveal = Math.max(this.umbilicalReveal, pCfg.umbilicalDuration);
    }

    if (worldState.isMorphing) return null;

    const activeStatues = statueField.currentStatues;
    let nearest = null;
    let nearestDist = pCfg.vigilRadius;

    for (let i = 0; i < activeStatues.length; i++) {
      const s = activeStatues[i];
      if (!s.isVigil || s.attuned || s.emerge < 0.7) continue;
      const d = Math.hypot(player.x - s.x, player.y - s.y);
      if (d <= nearestDist) {
        nearestDist = d;
        nearest = s;
      }
    }

    if (!nearest) return null;

    // Gen 3+ Ordered Vigil Resonance: locked future monuments thud silently & highlight the active target
    if (this.isOrderedMode && nearest.vigilIndex !== this.activeOrderIndex) {
      nearest.lockedFlash = 1.0;
      this.umbilicalReveal = Math.max(this.umbilicalReveal, pCfg.umbilicalDuration * 1.15);
      return 'locked';
    }

    const isCloseOrbit = worldState.getOrbitalDistance() < 0.5;
    let didAttune = false;
    let outcome = null;

    if (isCloseOrbit) {
      if (!this.isOrbWatched) {
        didAttune = true;
        outcome = 'attuned';
      } else {
        nearest.deflectFlash = 1.0;
        return 'deflected';
      }
    } else {
      if (this.warmthCharge >= pCfg.warmthMinToAttune) {
        didAttune = true;
        this.warmthCharge = Math.max(0, this.warmthCharge - 0.30);
        outcome = 'attuned';
      } else {
        nearest.coldFlash = 1.0;
        return 'cold';
      }
    }

    if (didAttune) {
      nearest.attuned = true;
      nearest.attuneBurst = 1.0;
      this.attunedCount = Math.min(pCfg.vigilCount, this.attunedCount + 1);

      if (this.isOrderedMode) {
        this.activeOrderIndex = Math.min(pCfg.vigilCount, this.activeOrderIndex + 1);
        // Send a traveling golden wave across the sky to wake the next Vigil Monument in sequence!
        if (this.activeOrderIndex < pCfg.vigilCount) {
          const nextVigil = activeStatues.find((s) => s.isVigil && s.vigilIndex === this.activeOrderIndex);
          this._spawnResonanceArc(nearest, nextVigil);
          this.umbilicalReveal = Math.max(this.umbilicalReveal, pCfg.umbilicalDuration);
        }
      }

      if (this.attunedCount >= pCfg.vigilCount) {
        this._unlockSentinel(npc, sonar, terrain);
      }
      return outcome;
    }

    return null;
  }

  onVeiledSentinelTouch(npc) {
    if (this.veiledTouchTimer > 0) return false;
    this.veiledTouchTimer = 2.2;
    this.umbilicalReveal = Math.max(this.umbilicalReveal, 2.8);
    if (npc) {
      npc.triggerGuideRipple();
    }
    return true;
  }

  solveAll(statueField, npc, sonar, terrain, worldState) {
    if (worldState.isMorphing) return false;
    const activeStatues = statueField.currentStatues;
    let count = 0;
    for (let i = 0; i < activeStatues.length; i++) {
      const s = activeStatues[i];
      if (!s.isVigil) continue;
      if (!s.attuned) {
        s.attuned = true;
        s.attuneBurst = 1.0;
      }
      count++;
    }
    this.attunedCount = count;
    this.activeOrderIndex = count;
    this._unlockSentinel(npc, sonar, terrain);
    return true;
  }

  /**
   * Renders arching 3D sky-filaments:
   *  - Attuned monuments: permanent warm golden-ivory sky-threads + drifting light beads to sentinel.
   *  - Dormant monuments: faint umbilical threads on Space (in Gen 3+ ordered mode, ONLY the single
   *    active next monument pulses so the sequence teaches itself cleanly without text).
   *  - Traveling resonance arcs: bright golden light comet arcing from monument k -> k+1 in Gen 3+.
   */
  drawSkyFilaments(ctx, camera, statueField, npc, time, worldState) {
    if (!npc || npc.visibility <= 0.04) return;
    const statues = statueField.currentStatues;
    if (!statues || statues.length === 0) return;

    const revealAlpha = clamp(this.umbilicalReveal / 1.1, 0, 1);
    const nx = npc.x;
    const ny = npc.y;
    const nz = npc.hoverZ + 1.05;
    const nearCut = camera.nearPlane + 0.18;
    const pCurr = this._pCurr;

    ctx.save();
    ctx.lineCap = 'round';

    for (let i = 0; i < statues.length; i++) {
      const s = statues[i];
      if (!s.isVigil || s.emerge < 0.35) continue;

      const isAttuned = s.attuned;
      // In Gen 3+ Ordered Resonance, suppress umbilical threads for locked future monuments
      if (!isAttuned && this.isOrderedMode && s.vigilIndex !== this.activeOrderIndex) {
        continue;
      }
      if (!isAttuned && revealAlpha <= 0.015) continue;

      const sx = s.x;
      const sy = s.y;
      const sz = s.groundZ + (s.coreHeight || 2.1);

      const dist = Math.hypot(nx - sx, ny - sy);
      const archLift = clamp(4.8 + dist * 0.24, 5.2, 8.8);
      const mx = (sx + nx) * 0.5;
      const my = (sy + ny) * 0.5;
      const mz = Math.max(sz, nz) + archLift + Math.sin(time * 0.7 + s.phase) * 0.28;

      const steps = 18;
      const orderPulse = !isAttuned && this.isOrderedMode ? 0.78 + 0.22 * Math.sin(time * 4.2) : 1.0;
      const alpha = isAttuned
        ? clamp((0.34 + 0.26 * s.attuneBlend) * s.emerge * npc.visibility, 0, 0.78)
        : clamp((this.isOrderedMode ? 0.46 : 0.32) * revealAlpha * orderPulse * s.emerge * npc.visibility, 0, 0.58);

      if (alpha <= 0.015) continue;

      const passes = isAttuned ? 2 : 1;
      for (let pass = 0; pass < passes; pass++) {
        ctx.beginPath();
        let drawing = false;

        for (let k = 0; k <= steps; k++) {
          const u = k / steps;
          const inv = 1 - u;
          const bx = inv * inv * sx + 2 * inv * u * mx + u * u * nx;
          const by = inv * inv * sy + 2 * inv * u * my + u * u * ny;
          const bz = inv * inv * sz + 2 * inv * u * mz + u * u * nz;

          camera.projectInto(bx, by, bz, pCurr);
          if (pCurr.cz > nearCut) {
            if (!drawing) {
              ctx.moveTo(pCurr.sx, pCurr.sy);
              drawing = true;
            } else {
              ctx.lineTo(pCurr.sx, pCurr.sy);
            }
          } else {
            drawing = false;
          }
        }

        if (isAttuned) {
          if (pass === 0) {
            ctx.strokeStyle = `rgba(255, 214, 146, ${(alpha * 0.34).toFixed(3)})`;
            ctx.lineWidth = 4.2;
          } else {
            ctx.strokeStyle = `rgba(255, 246, 216, ${(alpha * 0.92).toFixed(3)})`;
            ctx.lineWidth = 1.25;
          }
        } else {
          const pal = worldState.currentWorld.palette.portalPrimary;
          ctx.strokeStyle = this.isOrderedMode
            ? `rgba(255, 232, 182, ${alpha.toFixed(3)})`
            : `rgba(${Math.round(pal[0] * 0.6 + 96)},${Math.round(pal[1] * 0.6 + 96)},${Math.round(pal[2] * 0.6 + 96)},${alpha.toFixed(3)})`;
          ctx.lineWidth = this.isOrderedMode ? 1.55 : 1.15;
          ctx.setLineDash([4, 6]);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }

      if (isAttuned && s.attuneBlend > 0.15) {
        for (let b = 0; b < 2; b++) {
          const u = ((time * 0.24 + i * 0.31 + b * 0.5) % 1);
          const inv = 1 - u;
          const bx = inv * inv * sx + 2 * inv * u * mx + u * u * nx;
          const by = inv * inv * sy + 2 * inv * u * my + u * u * ny;
          const bz = inv * inv * sz + 2 * inv * u * mz + u * u * nz;
          camera.projectInto(bx, by, bz, this._pBead);
          if (!this._pBead.visible) continue;

          const beadR = clamp(0.14 * this._pBead.scale, 1.8, 5.5);
          const beadA = Math.sin(u * Math.PI) * alpha * 1.15;
          const grad = ctx.createRadialGradient(
            this._pBead.sx,
            this._pBead.sy,
            0,
            this._pBead.sx,
            this._pBead.sy,
            beadR * 3.0
          );
          grad.addColorStop(0.0, `rgba(255, 253, 238, ${Math.min(1, beadA).toFixed(3)})`);
          grad.addColorStop(0.45, `rgba(255, 214, 140, ${(beadA * 0.55).toFixed(3)})`);
          grad.addColorStop(1.0, 'rgba(255, 200, 120, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(this._pBead.sx, this._pBead.sy, beadR * 3.0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Gen 3+ Traveling Sky Resonance Waves (Monument k -> Monument k+1)
    for (let i = 0; i < this.resonanceArcs.length; i++) {
      const arc = this.resonanceArcs[i];
      const uHead = smootherstep(arc.progress);
      const uTail = Math.max(0, uHead - 0.38);
      const dist = Math.hypot(arc.tx - arc.fx, arc.ty - arc.fy);
      const mx = (arc.fx + arc.tx) * 0.5;
      const my = (arc.fy + arc.ty) * 0.5;
      const mz = Math.max(arc.fz, arc.tz) + clamp(5.0 + dist * 0.25, 5.5, 9.2);

      const segs = 12;
      ctx.beginPath();
      let drawing = false;
      for (let k = 0; k <= segs; k++) {
        const u = uTail + (uHead - uTail) * (k / segs);
        const inv = 1 - u;
        const bx = inv * inv * arc.fx + 2 * inv * u * mx + u * u * arc.tx;
        const by = inv * inv * arc.fy + 2 * inv * u * my + u * u * arc.ty;
        const bz = inv * inv * arc.fz + 2 * inv * u * mz + u * u * arc.tz;
        camera.projectInto(bx, by, bz, pCurr);
        if (pCurr.cz > nearCut) {
          if (!drawing) {
            ctx.moveTo(pCurr.sx, pCurr.sy);
            drawing = true;
          } else {
            ctx.lineTo(pCurr.sx, pCurr.sy);
          }
        } else {
          drawing = false;
        }
      }
      const arcA = Math.sin(arc.progress * Math.PI);
      ctx.strokeStyle = `rgba(255, 240, 186, ${(arcA * 0.92).toFixed(3)})`;
      ctx.lineWidth = 2.6;
      ctx.stroke();

      // Bright glowing comet head waking the next monument
      const invH = 1 - uHead;
      const hx = invH * invH * arc.fx + 2 * invH * uHead * mx + uHead * uHead * arc.tx;
      const hy = invH * invH * arc.fy + 2 * invH * uHead * my + uHead * uHead * arc.ty;
      const hz = invH * invH * arc.fz + 2 * invH * uHead * mz + uHead * uHead * arc.tz;
      camera.projectInto(hx, hy, hz, this._pBead);
      if (this._pBead.visible) {
        const r = clamp(0.28 * this._pBead.scale, 4, 14);
        const g = ctx.createRadialGradient(this._pBead.sx, this._pBead.sy, 0, this._pBead.sx, this._pBead.sy, r * 2.8);
        g.addColorStop(0.0, `rgba(255, 254, 244, ${(arcA * 0.98).toFixed(3)})`);
        g.addColorStop(0.45, `rgba(255, 212, 128, ${(arcA * 0.65).toFixed(3)})`);
        g.addColorStop(1.0, 'rgba(255, 190, 96, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(this._pBead.sx, this._pBead.sy, r * 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }
}
