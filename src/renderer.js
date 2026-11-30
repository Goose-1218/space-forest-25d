/**
 * Unified 360° 3D Perspective 2D-Canvas Renderer (Milestone 4):
 *  - Camera-locked realistic sunset eye-shaped Mother Star sky dome (via PortalBackdrop)
 *  - Cached directional terrain ground shadow tinting (Exposed Sunlight vs. Sheltered Shadow)
 *  - Dynamic orbital fog pulling closer in Far Orbit for lonely dusk dread
 *  - Space sonar ridge contours (differentiating sunlit vs shadowed terrain) + monument mist echoes
 *  - Close Orbit bruised crimson-gold tunnel-pressure glare vignette & orb heat shimmer
 *  - Far Orbit molten golden warmth halo & orbiting ember motes on the orb
 *  - Arching 3D Vigil-to-sentinel sky-filaments + pre-allocated 360° depth sort at locked 60fps
 */

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function createRng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Smoothly fades flora or monuments that pass directly between the chase camera
 * and the orb so tall limbs never blind the third-person view.
 */
function computeCorridorAlpha(cx, cz, orbCz) {
  let alpha = 1.0;
  if (cz < orbCz + 0.35) {
    const inDepth = smoothstep(orbCz + 0.35, orbCz - 1.15, cz);
    const inCenter = 1 - smoothstep(0.45, 1.85, Math.abs(cx));
    alpha = 1 - inDepth * inCenter * 0.82;
  }
  if (cz < 1.55) {
    alpha *= smoothstep(0.55, 1.55, cz);
  }
  return alpha;
}

/**
 * Computes slope- & elevation-aware geological base RGB + mineral-pool sheen.
 */
function sampleGeologicalMaterial(quad, pal, out) {
  const h = quad.normHeight;
  const slope = 1 - clamp(quad.nz, 0, 1);

  let r;
  let g;
  let b;
  if (h < 0.34) {
    const f = smoothstep(0.06, 0.34, h);
    r = lerp(pal.lowFlatRgb[0], pal.midSlopeRgbA[0], f);
    g = lerp(pal.lowFlatRgb[1], pal.midSlopeRgbA[1], f);
    b = lerp(pal.lowFlatRgb[2], pal.midSlopeRgbA[2], f);
  } else if (h < 0.68) {
    const f = smoothstep(0.34, 0.68, h);
    r = lerp(pal.midSlopeRgbA[0], pal.midSlopeRgbB[0], f);
    g = lerp(pal.midSlopeRgbA[1], pal.midSlopeRgbB[1], f);
    b = lerp(pal.midSlopeRgbA[2], pal.midSlopeRgbB[2], f);
  } else {
    const f = smoothstep(0.68, 0.96, h);
    r = lerp(pal.midSlopeRgbB[0], pal.highRidgeRgb[0], f);
    g = lerp(pal.midSlopeRgbB[1], pal.highRidgeRgb[1], f);
    b = lerp(pal.midSlopeRgbB[2], pal.highRidgeRgb[2], f);
  }

  const grain = quad.microVar * 6.5;
  r += grain;
  g += grain * 0.9;
  b += grain * 0.8;

  const poolElevMask = 1 - smoothstep(pal.mineralPoolLevel - 0.08, pal.mineralPoolLevel + 0.09, h);
  const flatMask = 1 - smoothstep(0.05, 0.15, slope);
  const poolMask = poolElevMask * flatMask;
  if (poolMask > 0.01) {
    r = lerp(r, pal.mineralPoolRgb[0], poolMask * 0.82);
    g = lerp(g, pal.mineralPoolRgb[1], poolMask * 0.82);
    b = lerp(b, pal.mineralPoolRgb[2], poolMask * 0.82);
  }

  const rockMask = smoothstep(0.11, 0.32, slope);
  if (rockMask > 0.01) {
    const strata = 0.5 + 0.5 * Math.sin(quad.cz * pal.strataFreq + quad.microVar * 0.55);
    const rockR = lerp(pal.cliffRockRgbA[0], pal.cliffRockRgbB[0], strata);
    const rockG = lerp(pal.cliffRockRgbA[1], pal.cliffRockRgbB[1], strata);
    const rockB = lerp(pal.cliffRockRgbA[2], pal.cliffRockRgbB[2], strata);
    r = lerp(r, rockR, rockMask * 0.92);
    g = lerp(g, rockG, rockMask * 0.92);
    b = lerp(b, rockB, rockMask * 0.92);
  }

  out[0] = r;
  out[1] = g;
  out[2] = b;
  out[3] = poolMask;
  return out;
}

export class Renderer {
  constructor(atmosphereCfg) {
    this._spores = [];
    this._tmpMatA = [0, 0, 0, 0];
    this._tmpMatB = [0, 0, 0, 0];
    this._tmpFogRgb = [28, 24, 52];
    this._sonarScratch = { intensity: 0, dx: 0, dy: 0 };
    this._projScratch = { cx: 0, cy: 0, cz: 0, sx: 0, sy: 0, scale: 0, depth: 0, visible: false };
    this._clipOut = Array.from({ length: 8 }, () => ({ sx: 0, sy: 0 }));

    // Pre-allocated pool for unified 360° camera-space depth sorting (zero per-frame churn)
    this._drawPool = Array.from({ length: 3000 }, () => ({
      type: '',
      ref: null,
      depth: 0,
      alpha: 1,
      needsClip: false,
    }));
    this._drawList = [];

    this._avgDrawMs = 6.0;
    this._useStrokeSeamFix = true;

    this._initSpores(atmosphereCfg);
  }

  _initSpores(atmosphereCfg) {
    const rng = createRng(133742);
    this._spores = [];
    for (let i = 0; i < atmosphereCfg.sporeCount; i++) {
      this._spores.push({
        u: rng(),
        v: rng(),
        vx: (rng() - 0.5) * 0.012,
        vy: -(0.005 + rng() * 0.014),
        swayAmp: 0.006 + rng() * 0.012,
        swayFreq: 0.45 + rng() * 0.9,
        phase: rng() * Math.PI * 2,
        radius: 1.0 + rng() * 1.9,
        alpha: 0.12 + rng() * 0.26,
        warm: rng() > 0.55,
      });
    }
  }

  _pushDraw(type, ref, depth, alpha = 1, needsClip = false) {
    const idx = this._drawList.length;
    let entry;
    if (idx < this._drawPool.length) {
      entry = this._drawPool[idx];
    } else {
      entry = { type: '', ref: null, depth: 0, alpha: 1, needsClip: false };
      this._drawPool.push(entry);
    }
    entry.type = type;
    entry.ref = ref;
    entry.depth = depth;
    entry.alpha = alpha;
    entry.needsClip = needsClip;
    this._drawList.push(entry);
  }

  updateAtmosphere(dt) {
    for (let i = 0; i < this._spores.length; i++) {
      const s = this._spores[i];
      s.u += s.vx * dt;
      s.v += s.vy * dt;
      if (s.u < -0.05) s.u += 1.1;
      if (s.u > 1.05) s.u -= 1.1;
      if (s.v < -0.05) {
        s.v = 1.05;
        s.u = (s.u + 0.37) % 1;
      }
    }
  }

  _drawSpores(ctx, width, height, time, camera, worldState) {
    const t = worldState.isMorphing ? worldState.morphT : 0;
    const orbDist = worldState.getOrbitalDistance();
    const bioBoost = 0.65 + orbDist * 0.58;

    const palA = worldState.currentWorld.palette;
    const palB = worldState.nextWorld ? worldState.nextWorld.palette : palA;

    const coolR = Math.round(lerp(palA.sporeCool[0], palB.sporeCool[0], t));
    const coolG = Math.round(lerp(palA.sporeCool[1], palB.sporeCool[1], t));
    const coolB = Math.round(lerp(palA.sporeCool[2], palB.sporeCool[2], t));

    const warmR = Math.round(lerp(palA.sporeWarm[0], palB.sporeWarm[0], t));
    const warmG = Math.round(lerp(palA.sporeWarm[1], palB.sporeWarm[1], t));
    const warmB = Math.round(lerp(palA.sporeWarm[2], palB.sporeWarm[2], t));

    const yawShift = camera.viewYaw * (width * 0.28);

    for (let i = 0; i < this._spores.length; i++) {
      const s = this._spores[i];
      const sway = Math.sin(time * s.swayFreq + s.phase) * s.swayAmp;
      let sx = ((s.u + sway) * width - yawShift) % width;
      if (sx < 0) sx += width;
      const sy = s.v * height;

      const pulse = 0.65 + 0.35 * Math.sin(time * 1.4 + s.phase);
      const a = clamp(s.alpha * pulse * bioBoost, 0.04, 0.72);
      const r = s.radius;
      const col = s.warm ? `${warmR},${warmG},${warmB}` : `${coolR},${coolG},${coolB}`;

      const grad = ctx.createRadialGradient(sx, sy, 0, sx, sy, r * 2.6);
      grad.addColorStop(0.0, `rgba(${col},${a.toFixed(3)})`);
      grad.addColorStop(0.45, `rgba(${col},${(a * 0.34).toFixed(3)})`);
      grad.addColorStop(1.0, `rgba(${col},0)`);

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(sx, sy, r * 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /**
   * Close Orbit edge glare vignette:
   * Shifts emotional tone smoothly with Mother Star `loveliness`—from bruised crimson
   * threat (L=0) toward overwhelming warm rose-gold radiance (L=1)—while keeping full
   * gameplay readability and vanishing immediately upon stepping into cool shadow.
   */
  _drawExposureVignette(ctx, width, height, exposureBlend, time, loveliness = 0) {
    if (exposureBlend <= 0.015) return;

    const e = exposureBlend;
    const L = clamp(loveliness || 0, 0, 1);
    const pulse = 0.90 + 0.10 * Math.sin(time * 5.2);
    const cx = width * 0.5;
    const cy = height * 0.54;
    const innerR = Math.min(width, height) * lerp(0.44, 0.28, e);
    const outerR = Math.hypot(width, height) * 0.62;

    const midR = Math.round(lerp(226, 248, L));
    const midG = Math.round(lerp(122, 168, L));
    const midB = Math.round(lerp(74, 146, L));
    const outR = Math.round(lerp(156, 214, L));
    const outG = Math.round(lerp(38, 124, L));
    const outB = Math.round(lerp(56, 134, L));
    const edgeR = Math.round(lerp(88, 138, L));
    const edgeG = Math.round(lerp(16, 70, L));
    const edgeB = Math.round(lerp(34, 102, L));

    const vig = ctx.createRadialGradient(cx, cy, innerR, cx, cy, outerR);
    vig.addColorStop(0.0, `rgba(${midR}, ${midG}, ${midB}, 0)`);
    vig.addColorStop(0.55, `rgba(${midR}, ${midG}, ${midB}, ${(e * 0.13 * pulse).toFixed(3)})`);
    vig.addColorStop(0.84, `rgba(${outR}, ${outG}, ${outB}, ${(e * 0.28 * pulse).toFixed(3)})`);
    vig.addColorStop(1.0, `rgba(${edgeR}, ${edgeG}, ${edgeB}, ${(e * 0.40 * pulse).toFixed(3)})`);

    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);

    // Warm golden-rose solar wash descending from upper viewport margin
    const topH = height * 0.34;
    const topGrad = ctx.createLinearGradient(0, 0, 0, topH);
    topGrad.addColorStop(
      0.0,
      `rgba(252, ${Math.round(lerp(164, 206, L))}, ${Math.round(lerp(96, 164, L))}, ${(e * 0.22 * pulse).toFixed(3)})`
    );
    topGrad.addColorStop(1.0, 'rgba(248, 164, 96, 0)');
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, width, topH);
  }

  _drawQuad(
    ctx,
    quad,
    needsClip,
    avgCz,
    projected,
    camera,
    lightVec,
    player,
    npc,
    sonar,
    puzzle,
    palA,
    palB,
    fogRgb,
    effFogStart,
    effFogEnd,
    orbDist,
    cfg
  ) {
    const p00 = projected[quad.v00];
    const p10 = projected[quad.v10];
    const p11 = projected[quad.v11];
    const p01 = projected[quad.v01];

    let clipCount = 0;
    if (needsClip) {
      clipCount = camera.clipQuadNearPlane(p00, p10, p11, p01, this._clipOut);
      if (clipCount < 3) return;
    }

    // 1. Slope- & elevation-aware geological base material
    const t = quad.localMorph;
    const matA = sampleGeologicalMaterial(quad, palA, this._tmpMatA);
    let baseR = matA[0];
    let baseG = matA[1];
    let baseB = matA[2];
    let poolMask = matA[3];

    if (t > 0.001 && palB !== palA) {
      const matB = sampleGeologicalMaterial(quad, palB, this._tmpMatB);
      baseR = lerp(baseR, matB[0], t);
      baseG = lerp(baseG, matB[1], t);
      baseB = lerp(baseB, matB[2], t);
      poolMask = lerp(poolMask, matB[3], t);
    }

    // 2. Stark Close vs. Far Orbital Sunset Lighting + High-Contrast Directional Ground Shadows
    const warmth = 1 - orbDist;
    const isClose = orbDist < 0.5;
    const shadowVis = quad.shadow !== undefined ? quad.shadow : 1.0;
    const blinkAmt = puzzle ? puzzle.blinkAmount : 0;
    const solarSigh = puzzle ? puzzle.solarSigh : 0;
    const shadowMul = lerp(0.06, 1.0, shadowVis);
    const blinkSunDim = 1 - blinkAmt * 0.88;
    const ndotl = quad.nx * lightVec.lx + quad.ny * lightVec.ly + quad.nz * lightVec.lz;
    const ao = quad.ao;
    const slope = 1 - clamp(quad.nz, 0, 1);

    const orbitalSunMul = isClose ? lerp(0.95, 1.38, warmth) : lerp(0.55, 0.85, warmth);
    const sun =
      Math.max(0, ndotl) *
      (0.42 + 0.58 * ao) *
      cfg.lighting.sunStrength *
      orbitalSunMul *
      shadowMul *
      blinkSunDim;
    const skyFill =
      (0.34 + 0.66 * clamp(quad.nz, 0, 1)) *
      ao *
      cfg.lighting.ambientSkyFill *
      lerp(0.54, 1.04, warmth) *
      (1 - blinkAmt * 0.25);

    const skyFillR = lerp(palA.portalSecondary[0], palB.portalSecondary[0], t);
    const skyFillG = lerp(palA.portalSecondary[1], palB.portalSecondary[1], t);
    const skyFillB = lerp(palA.portalSecondary[2], palB.portalSecondary[2], t);

    let r = baseR * (sun * (1.08 + warmth * 0.30) + skyFill) + (fogRgb[0] * 0.55 + skyFillR * 0.45) * skyFill * 0.16;
    let g = baseG * (sun * (0.98 + warmth * 0.08) + skyFill) + (fogRgb[1] * 0.55 + skyFillG * 0.45) * skyFill * 0.15;
    let b = baseB * (sun * (0.84 - warmth * 0.10) + skyFill) + (fogRgb[2] * 0.50 + skyFillB * 0.50) * skyFill * 0.24;

    // Close Orbit scorched-amber glare on exposed ground vs. Far Orbit crisp golden ridge bands
    if (shadowVis > 0.35 && blinkSunDim > 0.15) {
      if (isClose) {
        const scorch = (shadowVis - 0.35) * 1.54 * warmth * blinkSunDim;
        r += 64 * scorch;
        g += 28 * scorch;
        b += 6 * scorch;
      } else {
        // Far Orbit sunlit high ridge crests shine distinctly golden-amber above dark twilight valleys!
        const crestGlow = (shadowVis - 0.35) * 1.54 * (0.45 + Math.max(0, ndotl) * 0.75) * blinkSunDim;
        r += 118 * crestGlow;
        g += 76 * crestGlow;
        b += 38 * crestGlow;
      }
    }

    // Far Orbit Solar Sigh: temporary golden light pulse sweeping across mid/upper slopes after blink reopens
    if (!isClose && solarSigh > 0.02 && quad.normHeight > 0.42) {
      const sighMask = smoothstep(0.42, 0.72, quad.normHeight) * solarSigh;
      r += 108 * sighMask;
      g += 72 * sighMask;
      b += 32 * sighMask;
    }

    // Grazing sunset ridge rim highlight (suppressed in shadowed valleys & cradles)
    if (ndotl > 0.14 && shadowVis > 0.25 && (quad.normHeight > 0.48 || slope > 0.16)) {
      const rimFactor =
        (ndotl - 0.14) *
        (0.35 + quad.normHeight * 0.65) *
        cfg.lighting.rimStrength *
        (0.60 + warmth * 0.96) *
        ao *
        shadowVis *
        blinkSunDim;
      r += 255 * rimFactor * 0.92;
      g += lerp(206, 166, warmth) * rimFactor * 0.84;
      b += lerp(218, 114, warmth) * rimFactor * 0.72;
    }

    // Deep cool charcoal-indigo shadow drop so Exposed Sunlight vs. Sheltered Shadow reads instantly!
    if (shadowVis < 0.98) {
      const shadeAmt = (1 - shadowVis) * (isClose ? lerp(0.42, 0.62, warmth) : 0.56);
      const sR = isClose ? 10 : 8;
      const sG = isClose ? 15 : 12;
      const sB = isClose ? 36 : 30;
      r = lerp(r, sR, shadeAmt);
      g = lerp(g, sG, shadeAmt);
      b = lerp(b, sB, shadeAmt * 0.88);
    }

    // Reflective mineral-pool sheen in flat basins
    if (poolMask > 0.05) {
      const sheen = poolMask * (0.14 + Math.max(0, ndotl) * 0.24 * shadowMul) * (0.65 + 0.35 * ao);
      r += lerp(skyFillR, 255, warmth * 0.65) * sheen * 0.46;
      g += lerp(skyFillG, 184, warmth * 0.55) * sheen * 0.48;
      b += lerp(skyFillB, 134, warmth * 0.45) * sheen * 0.56;
    }

    // 3. Dynamic point light cast from the glowing orb (turns molten gold when carrying warmth!)
    const ox = player.x - quad.cx;
    const oy = player.y - quad.cy;
    const oz = player.z - quad.cz;
    const distSq = ox * ox + oy * oy + oz * oz;
    const lightR = cfg.lighting.orbLightRadius;

    if (distSq < lightR * lightR) {
      const dist = Math.sqrt(distSq);
      const frac = 1 - dist / lightR;
      const att = frac * frac;
      const invDist = dist > 0.001 ? 1 / dist : 0;
      const facing = clamp((ox * quad.nx + oy * quad.ny + oz * quad.nz) * invDist, 0.26, 1.0);
      const warmthCharge = puzzle ? puzzle.warmthCharge : 0;
      const orbBioBoost = 0.78 + orbDist * 0.62 + warmthCharge * 0.48 + (sonar ? sonar.emitFlash * 0.45 : 0);
      const glow = att * facing * cfg.lighting.orbLightIntensity * orbBioBoost;
      const lc = cfg.lighting.orbLightColor;
      const wa = cfg.lighting.orbWarmAccent;
      const warmMix = clamp(att * 0.28 + warmthCharge * 0.78, 0, 1);
      r += lerp(lc[0], wa[0], warmMix) * glow * 0.60;
      g += lerp(lc[1], wa[1], warmMix) * glow * 0.60;
      b += lerp(lc[2], wa[2], warmMix) * glow * 0.60;
    }

    // Subtle beacon bounce beneath the sentinel
    if (npc.visibility > 0.04) {
      const nx = npc.x - quad.cx;
      const ny = npc.y - quad.cy;
      const npcDistSq = nx * nx + ny * ny;
      if (npcDistSq < 12.25) {
        const nFrac = 1 - Math.sqrt(npcDistSq) / 3.5;
        const nAtt = nFrac * nFrac * (npc.isVeiled ? 0.22 : 0.44) * npc.visibility;
        r += lerp(palA.portalPrimary[0], palB.portalPrimary[0], t) * nAtt;
        g += lerp(palA.portalPrimary[1], palB.portalPrimary[1], t) * nAtt;
        b += lerp(palA.portalPrimary[2], palB.portalPrimary[2], t) * nAtt;
      }
    }

    // 4. Terrain-hugging Space sonar ridge wave (differentiates sunlit warm-cyan vs shadowed deep-aqua!)
    if (sonar && sonar.waves.length > 0) {
      const sonarHit = sonar.sampleWave(quad.cx, quad.cy, this._sonarScratch);
      if (sonarHit.intensity > 0.01) {
        const ridgeBoost = quad.normHeight > 0.54 || slope > 0.16 ? 1.55 : 0.85;
        const sg = sonarHit.intensity * ridgeBoost * (0.48 + orbDist * 0.34);
        const sR = lerp(102, 234, shadowVis);
        const sG = lerp(236, 248, shadowVis);
        const sB = lerp(248, 204, shadowVis);
        r += sR * sg;
        g += sG * sg;
        b += sB * sg;
      }
    }

    // 5. Luminous expanding radial-wave ripple crest during generational transformation
    if (quad.rippleGlow > 0.01) {
      const rg = quad.rippleGlow * 0.48;
      const wrR = lerp(palA.rippleRgb[0], palB.rippleRgb[0], t);
      const wrG = lerp(palA.rippleRgb[1], palB.rippleRgb[1], t);
      const wrB = lerp(palA.rippleRgb[2], palB.rippleRgb[2], t);
      r += wrR * rg;
      g += wrG * rg;
      b += wrB * rg;
    }

    // 6. Seamless dynamic orbital horizon fog & outer plateau dissolve
    const distFog = smoothstep(effFogStart, effFogEnd, avgCz);
    const rimFog = 1 - clamp(quad.edgeFade * 1.15, 0, 1);
    const fogMix = clamp(Math.max(distFog, rimFog * 0.92), 0, 1);

    r = clamp(Math.round(lerp(r, fogRgb[0], fogMix)), 0, 255);
    g = clamp(Math.round(lerp(g, fogRgb[1], fogMix)), 0, 255);
    b = clamp(Math.round(lerp(b, fogRgb[2], fogMix)), 0, 255);

    const edgeAlpha = clamp(quad.edgeFade * 1.38, 0, 1);
    const distAlpha = 1 - smoothstep(effFogEnd - 2.8, effFogEnd + 0.5, avgCz);
    const alpha = edgeAlpha * distAlpha;
    if (alpha <= 0.02) return;

    const colorStr =
      alpha < 0.99
        ? `rgba(${r},${g},${b},${alpha.toFixed(3)})`
        : `rgb(${r},${g},${b})`;

    ctx.fillStyle = colorStr;

    if (needsClip) {
      const pts = this._clipOut;
      ctx.beginPath();
      ctx.moveTo(pts[0].sx, pts[0].sy);
      for (let i = 1; i < clipCount; i++) {
        ctx.lineTo(pts[i].sx, pts[i].sy);
      }
      ctx.closePath();
      ctx.fill();
      if (alpha > 0.65 && this._useStrokeSeamFix) {
        ctx.strokeStyle = colorStr;
        ctx.lineWidth = 0.85;
        ctx.stroke();
      }
      return;
    }

    if (this._useStrokeSeamFix) {
      ctx.beginPath();
      ctx.moveTo(p00.sx, p00.sy);
      ctx.lineTo(p10.sx, p10.sy);
      ctx.lineTo(p11.sx, p11.sy);
      ctx.lineTo(p01.sx, p01.sy);
      ctx.closePath();
      ctx.fill();

      if (alpha > 0.65) {
        ctx.strokeStyle = colorStr;
        ctx.lineWidth = 0.85;
        ctx.stroke();
      }
    } else if (alpha > 0.65) {
      const scx = (p00.sx + p10.sx + p11.sx + p01.sx) * 0.25;
      const scy = (p00.sy + p10.sy + p11.sy + p01.sy) * 0.25;
      const pad = 0.48;
      ctx.beginPath();
      ctx.moveTo(p00.sx + (p00.sx > scx ? pad : -pad), p00.sy + (p00.sy > scy ? pad : -pad));
      ctx.lineTo(p10.sx + (p10.sx > scx ? pad : -pad), p10.sy + (p10.sy > scy ? pad : -pad));
      ctx.lineTo(p11.sx + (p11.sx > scx ? pad : -pad), p11.sy + (p11.sy > scy ? pad : -pad));
      ctx.lineTo(p01.sx + (p01.sx > scx ? pad : -pad), p01.sy + (p01.sy > scy ? pad : -pad));
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(p00.sx, p00.sy);
      ctx.lineTo(p10.sx, p10.sy);
      ctx.lineTo(p11.sx, p11.sy);
      ctx.lineTo(p01.sx, p01.sy);
      ctx.closePath();
      ctx.fill();
    }
  }

  _drawOrbShadow(ctx, player, camera, cfg) {
    const p = camera.projectInto(player.x, player.y, player.groundZ, this._projScratch);
    if (!p.visible) return;

    const hoverRatio = clamp((player.hoverOffset - 0.5) / 0.4, 0, 1);
    const rx = cfg.player.orbRadius * p.scale * (1.35 + hoverRatio * 0.22);
    if (rx < 1.5) return;
    const ry = rx * camera.pitchSin;

    ctx.save();
    ctx.translate(p.sx, p.sy);
    ctx.scale(1, ry / rx);

    const coreAlpha = 0.56 - hoverRatio * 0.14;
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    grad.addColorStop(0.0, `rgba(5, 8, 22, ${coreAlpha.toFixed(3)})`);
    grad.addColorStop(0.55, `rgba(7, 12, 28, ${(coreAlpha * 0.55).toFixed(3)})`);
    grad.addColorStop(1.0, 'rgba(7, 12, 28, 0)');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _drawTrailNode(ctx, node, camera, puzzle, cfg) {
    const life = clamp(1 - node.age / cfg.player.trailLifetime, 0, 1);
    if (life <= 0.01) return;

    const p = camera.projectInto(node.x, node.y, node.z, this._projScratch);
    if (!p.visible) return;

    const r = cfg.player.orbRadius * p.scale * (0.28 + 0.65 * life);
    const alpha = life * life * 0.52 * node.strength;
    const wc = puzzle ? puzzle.warmthCharge : 0;

    const grad = ctx.createRadialGradient(p.sx, p.sy, 0, p.sx, p.sy, r * 2.4);
    if (wc > 0.15) {
      grad.addColorStop(0.0, `rgba(255, 240, 194, ${(alpha * 1.2).toFixed(3)})`);
      grad.addColorStop(0.45, `rgba(255, 186, 102, ${(alpha * 0.68).toFixed(3)})`);
      grad.addColorStop(1.0, 'rgba(220, 124, 68, 0)');
    } else {
      grad.addColorStop(0.0, `rgba(204, 255, 248, ${(alpha * 1.15).toFixed(3)})`);
      grad.addColorStop(0.45, `rgba(98, 236, 222, ${(alpha * 0.65).toFixed(3)})`);
      grad.addColorStop(1.0, 'rgba(72, 198, 210, 0)');
    }

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(p.sx, p.sy, r * 2.4, 0, Math.PI * 2);
    ctx.fill();
  }

  _drawOrb(ctx, player, camera, time, worldState, sonar, puzzle, cfg) {
    const p = camera.projectInto(player.x, player.y, player.z, this._projScratch);
    if (!p.visible) return;

    const r = Math.max(4, cfg.player.orbRadius * p.scale);
    const orbDist = worldState.getOrbitalDistance();
    const flash = sonar ? sonar.emitFlash : 0;
    const exposure = puzzle ? puzzle.exposureBlend : 0;
    const warmthCharge = puzzle ? puzzle.warmthCharge : 0;

    const pulse = 1 + 0.055 * Math.sin(time * 3.1) + flash * 0.24;
    const glowMul = 0.92 + orbDist * 0.35 + flash * 0.55;

    // Far Orbit carried bright molten-gold solar corona + orbiting sparks + in-world radial warmth arc!
    if (warmthCharge > 0.015) {
      const haloR = r * (3.6 + warmthCharge * 3.8) * (1 + 0.06 * Math.sin(time * 4.4));
      const halo = ctx.createRadialGradient(p.sx, p.sy, r * 0.22, p.sx, p.sy, haloR);
      halo.addColorStop(0.0, `rgba(255, 248, 208, ${(0.28 + warmthCharge * 0.54).toFixed(3)})`);
      halo.addColorStop(0.36, `rgba(255, 196, 94, ${(warmthCharge * 0.52).toFixed(3)})`);
      halo.addColorStop(0.72, `rgba(236, 122, 62, ${(warmthCharge * 0.22).toFixed(3)})`);
      halo.addColorStop(1.0, 'rgba(220, 96, 56, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, haloR, 0, Math.PI * 2);
      ctx.fill();

      // Subtle faint track + crisp in-world radial warmth timer arc (-PI/2 clockwise)
      const arcR = r * (1.72 + warmthCharge * 0.32);
      ctx.strokeStyle = `rgba(255, 214, 142, ${(0.16 * warmthCharge).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.0, r * 0.07);
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, arcR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = `rgba(255, 236, 168, ${(0.45 + warmthCharge * 0.50).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.8, r * 0.12);
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, arcR, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * warmthCharge);
      ctx.stroke();
      ctx.restore();

      // 4 orbiting golden solar sparks scaling smoothly with remaining warmth
      for (let m = 0; m < 4; m++) {
        const ang = time * (2.6 + m * 0.42) + (m * Math.PI * 2) / 4;
        const orbR = r * (1.45 + warmthCharge * 0.85 + Math.sin(time * 3.4 + m) * 0.14);
        const mx = p.sx + Math.cos(ang) * orbR;
        const my = p.sy + Math.sin(ang) * orbR * 0.74;
        const mr = Math.max(1.5, r * 0.16 * warmthCharge);
        ctx.fillStyle = `rgba(255, 248, 212, ${(0.35 + warmthCharge * 0.62).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(mx, my, mr, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Standard outer bioluminescent aura
    const outerR = r * 4.4 * pulse;
    const outerGrad = ctx.createRadialGradient(p.sx, p.sy, r * 0.25, p.sx, p.sy, outerR);
    outerGrad.addColorStop(0.0, `rgba(132, 246, 230, ${Math.min(0.62, 0.32 * glowMul).toFixed(3)})`);
    outerGrad.addColorStop(0.35, `rgba(94, 224, 218, ${Math.min(0.38, 0.15 * glowMul).toFixed(3)})`);
    outerGrad.addColorStop(0.7, 'rgba(255, 206, 148, 0.05)');
    outerGrad.addColorStop(1.0, 'rgba(70, 180, 200, 0)');

    ctx.fillStyle = outerGrad;
    ctx.beginPath();
    ctx.arc(p.sx, p.sy, outerR, 0, Math.PI * 2);
    ctx.fill();

    const midR = r * 2.05 * pulse;
    const midGrad = ctx.createRadialGradient(p.sx, p.sy, r * 0.15, p.sx, p.sy, midR);
    midGrad.addColorStop(0.0, 'rgba(255, 244, 216, 0.84)');
    midGrad.addColorStop(
      0.45,
      warmthCharge > 0.2
        ? `rgba(255, 208, 134, ${(0.48 + warmthCharge * 0.24).toFixed(3)})`
        : 'rgba(132, 246, 232, 0.46)'
    );
    midGrad.addColorStop(1.0, 'rgba(92, 220, 216, 0)');

    ctx.fillStyle = midGrad;
    ctx.beginPath();
    ctx.arc(p.sx, p.sy, midR, 0, Math.PI * 2);
    ctx.fill();

    const coreGrad = ctx.createRadialGradient(
      p.sx - r * 0.22,
      p.sy - r * 0.26,
      r * 0.08,
      p.sx,
      p.sy,
      r
    );
    coreGrad.addColorStop(0.0, '#fffdf4');
    coreGrad.addColorStop(0.45, warmthCharge > 0.25 ? '#ffdf9a' : exposure > 0.25 ? '#ffd6b0' : '#ffe7b8');
    coreGrad.addColorStop(0.78, warmthCharge > 0.35 ? '#ffb96e' : exposure > 0.35 ? '#f59c7c' : '#8bf5e7');
    coreGrad.addColorStop(1.0, warmthCharge > 0.35 ? '#e48c52' : exposure > 0.35 ? '#c4525a' : '#44cbd4');

    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(p.sx, p.sy, r, 0, Math.PI * 2);
    ctx.fill();

    // Close Orbit watched restless crimson-gold tremor arcs (vanish into calm cool cyan glow in shadow!)
    if (exposure > 0.04) {
      const shimmerR = r * (1.58 + 0.16 * Math.sin(time * 11.5));
      ctx.strokeStyle = `rgba(244, 114, 82, ${(exposure * 0.62).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.2, r * 0.10);
      ctx.beginPath();
      ctx.ellipse(
        p.sx + Math.sin(time * 24) * exposure * 1.2,
        p.sy + Math.cos(time * 19) * exposure * 1.0,
        shimmerR,
        shimmerR * (0.90 + 0.08 * Math.cos(time * 8.2)),
        time * 0.6,
        0,
        Math.PI * 2
      );
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 198, 118, ${(exposure * 0.45).toFixed(3)})`;
      ctx.lineWidth = Math.max(0.8, r * 0.06);
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, shimmerR * 1.18, time * 2.2, time * 2.2 + Math.PI * 1.15);
      ctx.stroke();
    }

    // Expanding crisp ring right around the orb on Space sonar emit
    if (flash > 0.05) {
      const ringR = r * (1.8 + (1 - flash) * 5.2);
      ctx.strokeStyle =
        warmthCharge > 0.25
          ? `rgba(255, 234, 174, ${(flash * 0.82).toFixed(3)})`
          : `rgba(196, 255, 246, ${(flash * 0.78).toFixed(3)})`;
      ctx.lineWidth = 2.0 * flash;
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, ringR, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  render(
    ctx,
    width,
    height,
    time,
    portal,
    terrain,
    floraField,
    statueField,
    npc,
    sonar,
    puzzle,
    camera,
    player,
    worldState,
    cfg,
    cutscene = null
  ) {
    const tStart = performance.now();

    const orbDist = worldState.getOrbitalDistance();
    const exposure = puzzle ? puzzle.exposureBlend : 0;
    const cutsceneBlend = cutscene ? cutscene.cameraBlend : 0;
    const loveliness = worldState.getLoveliness ? worldState.getLoveliness() : 0;

    // Dynamic orbital fog: vast clear horizon in Close Orbit; cold closing dusk mist in Far Orbit
    const farFactor = smoothstep(0.45, 0.90, orbDist);
    const effFogStart = lerp(cfg.camera.fogStart, cfg.camera.farFogStart, farFactor);
    const effFogEnd = lerp(cfg.camera.fogEnd, cfg.camera.farFogEnd, farFactor);

    // 1. Prepare 3D perspective camera basis (mute micro-tremor cleanly during skyward cutscene)
    const tremorStrength = exposure * exposure * cfg.puzzle.tremorAmp * (1 - cutsceneBlend);
    camera.prepareFrame(width, height, cfg.camera, time, tremorStrength);

    // 2. Render camera-locked 360° sunset Mother Star eye & sky dome
    portal.render(ctx, width, height, time, camera, worldState, puzzle, cutscene);

    // 3. Project all terrain vertices once (zero allocations)
    const verts = terrain.vertices;
    const projected = terrain.projected;
    for (let i = 0; i < verts.length; i++) {
      const v = verts[i];
      camera.projectInto(v.x, v.y, v.z, projected[i]);
    }

    // 4. Build frustum-culled unified 360° camera-space draw list
    this._drawList.length = 0;
    const cellSize = terrain.cellSize;
    const quads = terrain.quads;

    for (let q = 0; q < quads.length; q++) {
      const quad = quads[q];
      if (quad.edgeFade < 0.025) continue;

      const p00 = projected[quad.v00];
      const p10 = projected[quad.v10];
      const p11 = projected[quad.v11];
      const p01 = projected[quad.v01];

      const vCount = (p00.visible ? 1 : 0) + (p10.visible ? 1 : 0) + (p11.visible ? 1 : 0) + (p01.visible ? 1 : 0);
      if (vCount === 0) continue;

      const minCz = Math.min(p00.cz, p10.cz, p11.cz, p01.cz);
      if (minCz > effFogEnd + 0.9) continue;

      const avgCz = (p00.cz + p10.cz + p11.cz + p01.cz) * 0.25;

      if (vCount === 4) {
        const minX = Math.min(p00.sx, p10.sx, p11.sx, p01.sx);
        const maxX = Math.max(p00.sx, p10.sx, p11.sx, p01.sx);
        if (maxX < -32 || minX > width + 32) continue;
        const minY = Math.min(p00.sy, p10.sy, p11.sy, p01.sy);
        const maxY = Math.max(p00.sy, p10.sy, p11.sy, p01.sy);
        if (maxY < -32 || minY > height + 32) continue;

        this._pushDraw('quad', quad, avgCz, 1, false);
      } else {
        this._pushDraw('quad', quad, Math.max(camera.nearPlane, avgCz), 1, true);
      }
    }

    // Player orb, ground shadow, and motion trail
    const orbProj = camera.project(player.x, player.y, player.z);
    const orbCz = orbProj.cz;

    const orbShProj = camera.projectInto(player.x, player.y, player.groundZ, this._projScratch);
    if (orbShProj.visible) {
      this._pushDraw('orbShadow', null, orbShProj.cz - cellSize * 0.38);
    }

    for (let i = 0; i < player.trail.length; i++) {
      const node = player.trail[i];
      const np = camera.projectInto(node.x, node.y, node.z, this._projScratch);
      if (np.visible && np.cz < effFogEnd) {
        this._pushDraw('trail', node, np.cz - cellSize * 0.42);
      }
    }

    if (orbProj.visible) {
      this._pushDraw('orb', null, orbCz - cellSize * 0.48);
    }

    // Sparse raw wind-swept alien flora (frustum culled + camera-corridor & cutscene sky-corridor fade)
    const floraList = floraField.getRenderList();
    const maxFloraDist = Math.min(cfg.flora.maxRenderDist, effFogEnd + 1.5);
    for (let i = 0; i < floraList.length; i++) {
      const fl = floraList[i];
      const fp = camera.projectInto(fl.x, fl.y, fl.groundZ + 0.9, this._projScratch);
      if (!camera.isInFrustum(fp.cx, fp.cy, fp.cz, 2.2, maxFloraDist)) continue;
      let corridorAlpha = computeCorridorAlpha(fp.cx, fp.cz, orbCz);
      if (cutsceneBlend > 0.05 && fp.cz < 9.5 && Math.abs(fp.cx) < fp.cz * 0.55) {
        corridorAlpha *= 1 - cutsceneBlend * 0.90;
      }
      if (corridorAlpha <= 0.03) continue;

      if (fl.shadowR > 0.05) {
        const sp = camera.projectInto(fl.x, fl.y, fl.groundZ, this._projScratch);
        if (sp.visible) {
          this._pushDraw('floraShadow', fl, sp.cz - cellSize * 0.34, corridorAlpha);
        }
      }
      this._pushDraw('flora', fl, fp.cz - cellSize * 0.24, corridorAlpha);
    }

    // Maternal Vigil Monuments & distant relics (sonar can peek through Far Orbit mist!)
    const statues = statueField.getRenderList();
    const statueFarDist = Math.max(effFogEnd + 4.5, cfg.camera.fogEnd);
    for (let i = 0; i < statues.length; i++) {
      const s = statues[i];
      const sp = camera.projectInto(s.x, s.y, s.groundZ + 1.6, this._projScratch);
      if (!camera.isInFrustum(sp.cx, sp.cy, sp.cz, 3.8, statueFarDist)) continue;
      let corridorAlpha = computeCorridorAlpha(sp.cx, sp.cz, orbCz);
      if (cutsceneBlend > 0.05 && sp.cz < 10.5 && Math.abs(sp.cx) < sp.cz * 0.58) {
        corridorAlpha *= 1 - cutsceneBlend * 0.92;
      }
      if (corridorAlpha <= 0.03) continue;

      const shP = camera.projectInto(s.x, s.y, s.groundZ, this._projScratch);
      if (shP.visible) {
        this._pushDraw('statueShadow', s, shP.cz - cellSize * 0.34, corridorAlpha);
      }
      this._pushDraw('statue', s, sp.cz - cellSize * 0.26, corridorAlpha);
    }

    // Sentinel (veiled in organic caul or awakened) + departure pulse + motes
    if (npc.visibility > 0.02) {
      const np = camera.projectInto(npc.x, npc.y, npc.hoverZ + 0.7, this._projScratch);
      if (camera.isInFrustum(np.cx, np.cy, np.cz, 2.6, Math.max(effFogEnd + 6.0, cfg.camera.fogEnd + 4.0))) {
        const shP = camera.projectInto(npc.x, npc.y, npc.groundZ, this._projScratch);
        if (shP.visible) {
          this._pushDraw('npcShadow', null, shP.cz - cellSize * 0.36);
        }
        this._pushDraw('npc', null, np.cz - cellSize * 0.30);
      }
    }

    if (npc.departurePulse) {
      const dp = camera.projectInto(npc.departurePulse.x, npc.departurePulse.y, npc.departurePulse.z, this._projScratch);
      if (dp.visible && dp.cz < cfg.camera.fogEnd + 4) {
        this._pushDraw('npcDeparturePulse', null, dp.cz - cellSize * 0.36);
      }
    }

    for (let i = 0; i < npc.burstParticles.length; i++) {
      const pt = npc.burstParticles[i];
      const bp = camera.projectInto(pt.x, pt.y, pt.z, this._projScratch);
      if (bp.visible && bp.cz < cfg.camera.fogEnd + 4) {
        this._pushDraw('npcBurst', pt, bp.cz - cellSize * 0.32);
      }
    }

    // Sonar delayed vertical sentinel return beacon
    if (sonar && sonar.getBeaconStrength() > 0.01) {
      const b = sonar.npcBeacon;
      const bp = camera.projectInto(b.x, b.y, b.z + 4.0, this._projScratch);
      if (bp.cz > camera.nearPlane) {
        this._pushDraw('npcBeacon', null, bp.cz - cellSize * 0.28);
      }
    }

    // 5. Sort unified draw list back-to-front by camera-space depth
    this._drawList.sort((a, b) => b.depth - a.depth);

    const lightVec = portal.getSunDirection(cfg.lighting.lightAngleDeg);
    const fogRgb = portal.getHorizonFogRgb(camera, worldState, this._tmpFogRgb);
    const palA = worldState.currentWorld.palette;
    const palB = worldState.nextWorld ? worldState.nextWorld.palette : palA;

    ctx.lineJoin = 'round';
    const list = this._drawList;
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      switch (item.type) {
        case 'quad':
          this._drawQuad(
            ctx,
            item.ref,
            item.needsClip,
            item.depth,
            projected,
            camera,
            lightVec,
            player,
            npc,
            sonar,
            puzzle,
            palA,
            palB,
            fogRgb,
            effFogStart,
            effFogEnd,
            orbDist,
            cfg
          );
          break;
        case 'orbShadow':
          this._drawOrbShadow(ctx, player, camera, cfg);
          break;
        case 'trail':
          this._drawTrailNode(ctx, item.ref, camera, puzzle, cfg);
          break;
        case 'orb':
          this._drawOrb(ctx, player, camera, time, worldState, sonar, puzzle, cfg);
          break;
        case 'floraShadow':
          floraField.drawShadow(ctx, item.ref, camera, item.alpha);
          break;
        case 'flora':
          floraField.drawCluster(
            ctx,
            item.ref,
            camera,
            time,
            worldState,
            sonar,
            player,
            fogRgb,
            effFogStart,
            effFogEnd,
            item.alpha,
            cfg
          );
          break;
        case 'statueShadow':
          statueField.drawShadow(ctx, item.ref, camera, item.alpha);
          break;
        case 'statue':
          statueField.drawStatue(
            ctx,
            item.ref,
            camera,
            lightVec,
            player,
            time,
            worldState,
            sonar,
            puzzle,
            fogRgb,
            effFogStart,
            effFogEnd,
            item.alpha,
            cfg
          );
          break;
        case 'npcShadow':
          npc.drawShadow(ctx, camera, time, worldState);
          break;
        case 'npc':
          npc.drawBody(ctx, camera, time, worldState);
          break;
        case 'npcDeparturePulse':
          npc.drawDeparturePulse(ctx, camera, worldState);
          break;
        case 'npcBurst':
          npc.drawBurstParticle(ctx, item.ref, camera, worldState);
          break;
        case 'npcBeacon':
          sonar.drawNpcBeacon(ctx, camera, worldState, time, npc);
          break;
        default:
          break;
      }
    }

    // 6. Arching Vigil sky-filaments & dormant monument mist echoes
    if (puzzle) {
      puzzle.drawSkyFilaments(ctx, camera, statueField, npc, time, worldState);
    }
    if (sonar) {
      sonar.drawMonumentEchoes(ctx, camera);
    }

    // 7. Screen-space atmosphere: Blink silent eclipse darkening wash, Close Orbit glare, quiet "hello world", edge glint, spores
    const blinkAmt = puzzle ? puzzle.blinkAmount : 0;
    if (blinkAmt > 0.015) {
      ctx.fillStyle = `rgba(7, 5, 16, ${(blinkAmt * 0.28).toFixed(3)})`;
      ctx.fillRect(0, 0, width, height);
    }
    this._drawExposureVignette(ctx, width, height, exposure, time, loveliness);
    if (cutsceneBlend < 0.35) {
      npc.drawLabel(ctx, time, camera, worldState, sonar);
      if (sonar) {
        sonar.drawOffscreenGlint(ctx, width, height, camera, worldState, npc);
      }
    }
    this._drawSpores(ctx, width, height, time, camera, worldState);

    // 8. Cinematic letterbox bars & quiet poetic caption overlay
    if (cutscene) {
      cutscene.renderOverlay(ctx, width, height);
    }

    // Adaptive 60fps guardrail with hysteresis
    const drawMs = performance.now() - tStart;
    this._avgDrawMs = this._avgDrawMs * 0.90 + drawMs * 0.10;
    if (this._useStrokeSeamFix && this._avgDrawMs > 13.0) {
      this._useStrokeSeamFix = false;
    } else if (!this._useStrokeSeamFix && this._avgDrawMs < 8.5) {
      this._useStrokeSeamFix = true;
    }
  }
}
