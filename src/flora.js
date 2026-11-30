/**
 * Raw, Sparse, Wind-Swept Alien Flora (Milestone 4):
 *  - Completely removes repeating umbrella/mushroom canopies & cartoon lantern stalks.
 *  - 26 sparse, irregular windswept pockets per generation leaving wide bare stone,
 *    silt valleys, and open ridge skylines so monuments and the horizon dominate.
 *  - Driven by a shared coherent spatial wind-gust field `getWindGust(x, y, t, out)`
 *    so blades ripple across hillsides in traveling waves.
 *  - 3 raw poetic archetypes:
 *      1. Wind-Scoured Glass Reeds (`reeds`): irregular calligraphic curved blades with
 *         razor-thin sunset backlit edges & delicate far-orbit pinpoint ember/dew glints.
 *      2. Bleached Drift-Spines (`spines`): stark asymmetric dry stems/antlers with
 *         forked tines & fine wind-blown silk filaments catching grazing golden light.
 *      3. Ravine Salt-Grass Wisps (`wisps`): low subtle valley tufts bending in the orb's wake.
 *  - Preserves camera-corridor fade, Space sonar gust/flare, orbital fog, and generational wilt/sprout.
 */

import { createRng, smootherstep } from './worldState.js';

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function mixRgb(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

/**
 * Shared zero-allocation spatial wind-gust field.
 * Sweeps obliquely across hillsides in traveling waves so distant & foreground flora
 * ripple together like real highland grass in wind.
 */
export function getWindGust(x, y, t, out) {
  // Slowly veering oblique breeze direction (mostly across the camera vista so bends read in profile)
  const dirAng = 0.42 + Math.sin(t * 0.085) * 0.24;
  const dirX = Math.cos(dirAng);
  const dirY = Math.sin(dirAng);

  // Coherent traveling wave + secondary gust ripple
  const phase1 = (x * 0.20 + y * 0.14) - t * 1.38;
  const phase2 = (x * 0.44 - y * 0.28) - t * 2.24 + 1.5;
  const wave1 = 0.5 + 0.5 * Math.sin(phase1);
  const wave2 = 0.5 + 0.5 * Math.sin(phase2);
  const env = 0.24 + 0.76 * (wave1 * 0.70 + wave2 * 0.30);
  const gust = env * env;

  const cross = Math.sin(phase2 * 0.75 + x * 0.18) * 0.18 * gust;
  out.wx = (dirX * gust - dirY * cross) * 0.58;
  out.wy = (dirY * gust + dirX * cross) * 0.58;
  out.gust = gust;
  return out;
}

function generateFloraForWorld(worldSpec, floraCfg, terrainCfg, terrain, avoidPoints, statueList) {
  const rng = createRng((worldSpec.seed ^ Math.imul(worldSpec.generation, 0x3c6ef372)) >>> 0);
  const clusters = [];
  const targetCount = floraCfg.clusterCount;
  const maxCoord = Math.min(terrainCfg.worldHalfSize - 9.2, 17.5);
  const info = { z: 0, nz: 1, normHeight: 0.5, edgeFade: 1 };

  // Reserve 3 understated midground pockets framing the vast Gen 1 opening valley without cluttering horizon
  const vistaZones = [
    { cx: -3.2, cy: -2.6, rad: 1.5, kind: 'reeds' },
    { cx: 3.6, cy: -3.8, rad: 1.6, kind: 'spines' },
    { cx: 1.8, cy: -0.6, rad: 1.2, kind: 'wisps' },
  ];

  for (let idx = 0; idx < targetCount; idx++) {
    let placed = false;
    let px = 0;
    let py = 0;
    let preferredKind = null;

    for (let attempt = 0; attempt < 40; attempt++) {
      let cx;
      let cy;
      if (idx < vistaZones.length && attempt < 12) {
        const z = vistaZones[idx];
        const ang = rng() * Math.PI * 2;
        const d = rng() * z.rad;
        cx = z.cx + Math.cos(ang) * d;
        cy = z.cy + Math.sin(ang) * d;
        preferredKind = z.kind;
      } else {
        cx = (rng() * 2 - 1) * maxCoord;
        cy = (rng() * 2 - 1) * maxCoord;
        preferredKind = null;
      }

      if (Math.hypot(cx, cy) > maxCoord + 0.8) continue;

      terrain.sampleSurfaceInfo(cx, cy, info);
      const slope = 1 - clamp(info.nz, 0, 1);
      if (info.edgeFade < 0.36) continue;
      if (slope > 0.24 && attempt < 28) continue;

      let blocked = false;
      for (let a = 0; a < avoidPoints.length; a++) {
        const av = avoidPoints[a];
        if (!av) continue;
        if (Math.hypot(cx - av.x, cy - av.y) < (a === 0 ? 2.1 : 3.2)) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;

      for (let s = 0; s < statueList.length; s++) {
        if (Math.hypot(cx - statueList[s].x, cy - statueList[s].y) < 3.1) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;

      for (let f = 0; f < clusters.length; f++) {
        if (Math.hypot(cx - clusters[f].x, cy - clusters[f].y) < floraCfg.minSpacing) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;

      // Pick archetype organically by elevation/slope if not fixed by vista zone
      if (!preferredKind) {
        const r = rng();
        if (info.normHeight > 0.56 && r < 0.52) {
          preferredKind = 'spines';
        } else if (info.normHeight < 0.36 && r < 0.55) {
          preferredKind = 'wisps';
        } else {
          preferredKind = r < 0.46 ? 'reeds' : r < 0.72 ? 'spines' : 'wisps';
        }
      }

      px = cx;
      py = cy;
      placed = true;
      break;
    }

    if (!placed) continue;

    const kind = preferredKind || 'reeds';
    const scale = 0.82 + rng() * 0.44;
    const stems = [];

    if (kind === 'reeds') {
      // 5-8 irregular calligraphic wind-scoured glass reed blades
      const n = 5 + Math.floor(rng() * 4);
      const clusterLeanAng = rng() * Math.PI * 2;
      for (let k = 0; k < n; k++) {
        const offAng = rng() * Math.PI * 2;
        const offR = rng() * 0.44 * scale;
        const leanAng = clusterLeanAng + (rng() - 0.5) * 2.1;
        const h = (0.85 + Math.pow(rng(), 0.78) * 1.65) * scale;
        const reach = (0.18 + rng() * 0.48) * scale;
        stems.push({
          rx: Math.cos(offAng) * offR,
          ry: Math.sin(offAng) * offR,
          dx: Math.cos(leanAng) * reach,
          dy: Math.sin(leanAng) * reach,
          h,
          droop: 0.74 + rng() * 0.24,
          thick: 0.022 + rng() * 0.026,
          flex: 0.75 + rng() * 0.70,
          hasGlint: k < 2 && h > 1.55 * scale && rng() > 0.32,
          phase: rng() * Math.PI * 2,
        });
      }
    } else if (kind === 'spines') {
      // 1-2 stark bleached asymmetric drift-spines with forked tines & drifting silk filaments
      const mainAng = rng() * Math.PI * 2;
      const h = (1.65 + rng() * 1.40) * scale;
      const reach = (0.36 + rng() * 0.48) * scale;
      const tines = [];
      const tineCount = 1 + (rng() > 0.42 ? 1 : 0);
      for (let t = 0; t < tineCount; t++) {
        const side = t === 0 ? 1 : -1;
        const tAng = mainAng + side * (0.55 + rng() * 0.65);
        tines.push({
          u: 0.44 + t * 0.22 + rng() * 0.14,
          dx: Math.cos(tAng) * (0.32 + rng() * 0.34) * scale,
          dy: Math.sin(tAng) * (0.32 + rng() * 0.34) * scale,
          dz: (0.38 + rng() * 0.36) * scale,
        });
      }
      const silks = [];
      const silkCount = 1 + (rng() > 0.45 ? 1 : 0);
      for (let s = 0; s < silkCount; s++) {
        silks.push({
          u: 0.62 + s * 0.28,
          len: (0.75 + rng() * 0.72) * scale,
          sag: (0.18 + rng() * 0.24) * scale,
          phase: rng() * Math.PI * 2,
        });
      }
      stems.push({
        dx: Math.cos(mainAng) * reach,
        dy: Math.sin(mainAng) * reach,
        h,
        thick: 0.048 + rng() * 0.022,
        tines,
        silks,
        phase: rng() * Math.PI * 2,
      });
    } else {
      // Ravine salt-grass wisps: low sparse ground tufts (4-6 fine blades)
      const n = 4 + Math.floor(rng() * 3);
      for (let k = 0; k < n; k++) {
        const ang = (k / n) * Math.PI * 2 + (rng() - 0.5) * 0.9;
        const offR = rng() * 0.32 * scale;
        const reach = (0.24 + rng() * 0.34) * scale;
        stems.push({
          rx: Math.cos(ang) * offR,
          ry: Math.sin(ang) * offR,
          dx: Math.cos(ang) * reach,
          dy: Math.sin(ang) * reach,
          h: (0.38 + rng() * 0.40) * scale,
          flex: 0.9 + rng() * 0.55,
          phase: rng() * Math.PI * 2,
        });
      }
    }

    clusters.push({
      kind,
      x: px,
      y: py,
      groundZ: terrain.sampleHeight(px, py),
      scale,
      stems,
      shadowR: kind === 'spines' ? 0.62 * scale : kind === 'reeds' ? 0.56 * scale : 0,
      phase: rng() * Math.PI * 2,
      emerge: 1.0,
      rippleGlow: 0,
      palette: worldSpec.palette,
    });
  }

  return clusters;
}

export class FloraField {
  constructor(floraCfg, terrainCfg, terrain, worldState, playerPos, statueList) {
    this.currentFlora = [];
    this.outgoingFlora = [];
    this.incomingFlora = [];
    this._renderList = [];

    // Scratch structs (zero per-frame allocations)
    this._p0 = { cx: 0, cy: 0, cz: 0, sx: 0, sy: 0, scale: 0, depth: 0, visible: false };
    this._p1 = { cx: 0, cy: 0, cz: 0, sx: 0, sy: 0, scale: 0, depth: 0, visible: false };
    this._p2 = { cx: 0, cy: 0, cz: 0, sx: 0, sy: 0, scale: 0, depth: 0, visible: false };
    this._p3 = { cx: 0, cy: 0, cz: 0, sx: 0, sy: 0, scale: 0, depth: 0, visible: false };
    this._windScratch = { wx: 0, wy: 0, gust: 0 };
    this._sonarScratch = { intensity: 0, dx: 0, dy: 0 };

    this.reset(floraCfg, terrainCfg, terrain, worldState, playerPos, statueList);
  }

  reset(floraCfg, terrainCfg, terrain, worldState, playerPos, statueList) {
    const avoid = [playerPos || { x: 0, y: 2.0 }, worldState.currentWorld.npcAnchor];
    this.currentFlora = generateFloraForWorld(
      worldState.currentWorld,
      floraCfg,
      terrainCfg,
      terrain,
      avoid,
      statueList || []
    );
    this.outgoingFlora = [];
    this.incomingFlora = [];
  }

  beginTransition(nextWorld, floraCfg, terrainCfg, terrain, playerPos, nextStatues) {
    this.outgoingFlora = this.currentFlora;
    this.currentFlora = [];
    const avoid = [playerPos || { x: 0, y: 2.0 }, nextWorld.npcAnchor];
    this.incomingFlora = generateFloraForWorld(
      nextWorld,
      floraCfg,
      terrainCfg,
      terrain,
      avoid,
      nextStatues || []
    );
    for (let i = 0; i < this.incomingFlora.length; i++) {
      this.incomingFlora[i].emerge = 0;
    }
  }

  commitTransition() {
    this.currentFlora = this.incomingFlora;
    for (let i = 0; i < this.currentFlora.length; i++) {
      this.currentFlora[i].emerge = 1.0;
      this.currentFlora[i].rippleGlow = 0;
    }
    this.incomingFlora = [];
    this.outgoingFlora = [];
  }

  update(terrain, worldState) {
    if (!worldState.isMorphing) {
      for (let i = 0; i < this.currentFlora.length; i++) {
        const f = this.currentFlora[i];
        f.groundZ = terrain.sampleHeight(f.x, f.y);
        f.emerge = 1.0;
        f.rippleGlow = 0;
      }
      return;
    }

    for (let i = 0; i < this.outgoingFlora.length; i++) {
      const f = this.outgoingFlora[i];
      const dist = Math.hypot(f.x - worldState.originX, f.y - worldState.originY);
      const localT = worldState.getLocalMorphByDist(dist);
      f.groundZ = terrain.sampleHeight(f.x, f.y);
      f.emerge = 1 - smootherstep(clamp(localT * 1.45, 0, 1));
      f.rippleGlow = worldState.getRippleGlowByDist(dist);
    }

    for (let i = 0; i < this.incomingFlora.length; i++) {
      const f = this.incomingFlora[i];
      const dist = Math.hypot(f.x - worldState.originX, f.y - worldState.originY);
      const localT = worldState.getLocalMorphByDist(dist);
      f.groundZ = terrain.sampleHeight(f.x, f.y);
      f.emerge = smootherstep(clamp((localT - 0.16) / 0.84, 0, 1));
      f.rippleGlow = worldState.getRippleGlowByDist(dist);
    }
  }

  getRenderList() {
    const out = this._renderList;
    out.length = 0;
    for (let i = 0; i < this.currentFlora.length; i++) out.push(this.currentFlora[i]);
    for (let i = 0; i < this.outgoingFlora.length; i++) {
      if (this.outgoingFlora[i].emerge > 0.02) out.push(this.outgoingFlora[i]);
    }
    for (let i = 0; i < this.incomingFlora.length; i++) {
      if (this.incomingFlora[i].emerge > 0.02) out.push(this.incomingFlora[i]);
    }
    return out;
  }

  drawShadow(ctx, cluster, camera, alphaMul) {
    // Skip shadows on tiny salt-grass wisps to save draw calls & keep ground crisp
    if (cluster.shadowR <= 0.05 || cluster.emerge < 0.08 || alphaMul <= 0.03) return;
    const p = camera.projectInto(cluster.x, cluster.y, cluster.groundZ, this._p0);
    if (!p.visible) return;

    const rx = cluster.shadowR * p.scale * (0.4 + 0.6 * cluster.emerge);
    if (rx < 1.5) return;
    const ry = rx * camera.pitchSin * 0.72;

    ctx.save();
    ctx.translate(p.sx, p.sy);
    ctx.scale(1, ry / rx);
    const a = 0.24 * cluster.emerge * alphaMul;
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0.0, `rgba(6, 9, 22, ${a.toFixed(3)})`);
    g.addColorStop(0.6, `rgba(8, 12, 26, ${(a * 0.4).toFixed(3)})`);
    g.addColorStop(1.0, 'rgba(8, 12, 26, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawCluster(
    ctx,
    cluster,
    camera,
    time,
    worldState,
    sonar,
    player,
    fogRgb,
    effFogStart,
    effFogEnd,
    corridorAlpha,
    cfg
  ) {
    const e = cluster.emerge;
    if (e < 0.03 || corridorAlpha <= 0.03) return;

    const baseP = camera.projectInto(cluster.x, cluster.y, cluster.groundZ, this._p0);
    if (!baseP.visible) return;

    const fogMix = clamp(
      (baseP.cz - effFogStart) / Math.max(1, effFogEnd - effFogStart),
      0,
      0.94
    );
    const distFade = 1 - fogMix * 0.62;
    const finalAlpha = corridorAlpha * distFade;
    if (finalAlpha <= 0.03) return;

    const orbDist = worldState.getOrbitalDistance();
    const warmth = 1 - orbDist;

    // Space sonar wave reaction (flare + sharp outward wind gust)
    const sonarHit = sonar
      ? sonar.sampleWave(cluster.x, cluster.y, this._sonarScratch)
      : { intensity: 0, dx: 0, dy: 0 };
    const sonarI = sonarHit.intensity;

    // Shared coherent traveling wind-gust field
    const wind = getWindGust(cluster.x, cluster.y, time * cfg.flora.windSpeed, this._windScratch);
    const pushX = sonarHit.dx * sonarI * 0.62;
    const pushY = sonarHit.dy * sonarI * 0.62;

    // Local orb wake push when player glides through/beside low tufts & reeds
    let wakeX = 0;
    let wakeY = 0;
    if (player) {
      const dx = cluster.x - player.x;
      const dy = cluster.y - player.y;
      const dSq = dx * dx + dy * dy;
      if (dSq < 2.89 && dSq > 0.001) {
        const d = Math.sqrt(dSq);
        const push = (1 - d / 1.7) * (0.28 + player.speedRatio * 0.45);
        wakeX = (dx / d) * push;
        wakeY = (dy / d) * push;
      }
    }

    const pal = cluster.palette;
    const effFog = fogMix * (1 - sonarI * 0.52);

    // Raw organic desaturated tones: dark obsidian-sage bases -> pale glass/bleached-bone tips
    const baseDark = mixRgb(pal.floraStemRgb, [22, 26, 36], 0.52);
    const stemCol = mixRgb(baseDark, fogRgb, effFog * 0.86);

    const paleTipBase = mixRgb([186, 198, 192], [238, 198, 162], warmth * 0.42);
    const tipCol = mixRgb(paleTipBase, fogRgb, effFog * 0.78);

    const backlitRgb =
      sonarI > 0.12
        ? [178, 248, 238]
        : mixRgb([164, 186, 212], [255, 194, 128], warmth * 0.85);
    const rimCol = mixRgb(backlitRgb, fogRgb, effFog * 0.68);

    const glintCol = mixRgb(pal.floraGlowRgb, [255, 224, 164], warmth * 0.55);

    ctx.save();
    if (finalAlpha < 0.99) {
      ctx.globalAlpha = finalAlpha;
    }
    ctx.lineCap = 'round';

    const stems = cluster.stems;
    const hScale = 0.24 + 0.76 * e;

    if (cluster.kind === 'reeds') {
      // 1. WIND-SCOURED GLASS REEDS: slender calligraphic curved blades with backlit edges
      const rimAlpha = clamp(0.22 + warmth * 0.42 + sonarI * 0.55, 0.14, 0.86);
      const showGlint = orbDist > 0.42 || sonarI > 0.15 || cluster.rippleGlow > 0.15;

      for (let i = 0; i < stems.length; i++) {
        const st = stems[i];
        const rx = cluster.x + st.rx;
        const ry = cluster.y + st.ry;
        const pRoot = camera.projectInto(rx, ry, cluster.groundZ - 0.05, this._p0);
        if (!pRoot.visible) continue;

        const flutter = Math.sin(time * 2.4 + st.phase) * 0.05 * st.flex;
        const bendX = (wind.wx * st.flex + flutter + pushX + wakeX) * (0.55 + st.h * 0.35);
        const bendY = (wind.wy * st.flex + flutter * 0.7 + pushY + wakeY) * (0.55 + st.h * 0.35);

        const midX = rx + st.dx * 0.42 + bendX * 0.42;
        const midY = ry + st.dy * 0.42 + bendY * 0.42;
        const midZ = cluster.groundZ + st.h * hScale * 0.58;

        const tipX = rx + st.dx + bendX;
        const tipY = ry + st.dy + bendY;
        const tipDrop = Math.min(0.32, (bendX * bendX + bendY * bendY) * 0.16);
        const tipZ = cluster.groundZ + st.h * hScale * st.droop - tipDrop;

        const pMid = camera.projectInto(midX, midY, midZ, this._p1);
        const pTip = camera.projectInto(tipX, tipY, tipZ, this._p2);
        if (!pMid.visible || !pTip.visible) continue;

        const baseW = Math.max(0.9, st.thick * pRoot.scale * e);

        // Calligraphic tapered blade body (filled thin curved sliver -> sharper than uniform stroke)
        const nx = -(pTip.sy - pRoot.sy);
        const ny = pTip.sx - pRoot.sx;
        const nLen = Math.hypot(nx, ny) || 1;
        const px = (nx / nLen) * baseW;
        const py = (ny / nLen) * baseW;

        const bladeGrad = ctx.createLinearGradient(pRoot.sx, pRoot.sy, pTip.sx, pTip.sy);
        bladeGrad.addColorStop(0.0, `rgb(${stemCol[0]},${stemCol[1]},${stemCol[2]})`);
        bladeGrad.addColorStop(1.0, `rgb(${tipCol[0]},${tipCol[1]},${tipCol[2]})`);
        ctx.fillStyle = bladeGrad;
        ctx.beginPath();
        ctx.moveTo(pRoot.sx - px, pRoot.sy - py);
        ctx.quadraticCurveTo(pMid.sx - px * 0.45, pMid.sy - py * 0.45, pTip.sx, pTip.sy);
        ctx.quadraticCurveTo(pMid.sx + px * 0.45, pMid.sy + py * 0.45, pRoot.sx + px, pRoot.sy + py);
        ctx.closePath();
        ctx.fill();

        // Razor-thin sunset backlit edge along one side of the glass reed
        ctx.strokeStyle = `rgba(${rimCol[0]},${rimCol[1]},${rimCol[2]},${rimAlpha.toFixed(3)})`;
        ctx.lineWidth = Math.max(0.6, baseW * 0.42);
        ctx.beginPath();
        ctx.moveTo(pRoot.sx + px * 0.5, pRoot.sy + py * 0.5);
        ctx.quadraticCurveTo(pMid.sx + px * 0.25, pMid.sy + py * 0.25, pTip.sx, pTip.sy);
        ctx.stroke();

        // Rare, tiny pinpoint ember/dew glint near tip in Far Orbit or sonar wave
        if (st.hasGlint && showGlint) {
          const twinkle = 0.55 + 0.45 * Math.sin(time * 2.2 + st.phase);
          const ga = clamp((orbDist * 0.55 + sonarI * 0.85 + cluster.rippleGlow * 0.6) * twinkle * (1 - effFog * 0.7), 0, 0.9);
          if (ga > 0.08) {
            const gr = clamp(0.032 * pTip.scale, 1.3, 2.8);
            ctx.fillStyle = `rgba(${glintCol[0]},${glintCol[1]},${glintCol[2]},${(ga * 0.45).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(pTip.sx, pTip.sy, gr * 2.1, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = `rgba(255, 250, 236, ${ga.toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(pTip.sx, pTip.sy, gr * 0.85, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    } else if (cluster.kind === 'spines') {
      // 2. BLEACHED DRIFT-SPINES: stark dry bone-pale stems, forked tines & wind-blown silk filaments
      const st = stems[0];
      const tremor = Math.sin(time * 3.1 + st.phase) * 0.03 * wind.gust;
      const swayX = wind.wx * 0.24 + tremor + pushX * 0.45;
      const swayY = wind.wy * 0.24 + tremor * 0.6 + pushY * 0.45;

      const rootX = cluster.x;
      const rootY = cluster.y;
      const midX = rootX + st.dx * 0.48 + swayX * 0.45;
      const midY = rootY + st.dy * 0.48 + swayY * 0.45;
      const midZ = cluster.groundZ + st.h * hScale * 0.54;

      const topX = rootX + st.dx + swayX;
      const topY = rootY + st.dy + swayY;
      const topZ = cluster.groundZ + st.h * hScale;

      const pMid = camera.projectInto(midX, midY, midZ, this._p1);
      const pTop = camera.projectInto(topX, topY, topZ, this._p2);
      if (pMid.visible && pTop.visible) {
        // Pale bleached bone-ash stem color
        const boneBase = mixRgb([196, 188, 174], [244, 206, 172], warmth * 0.35);
        const boneCol = mixRgb(boneBase, fogRgb, effFog * 0.80);
        const boneW = Math.max(1.2, st.thick * baseP.scale * e);

        // Tapered stark spine
        const nx = -(pTop.sy - baseP.sy);
        const ny = pTop.sx - baseP.sx;
        const nLen = Math.hypot(nx, ny) || 1;
        const px = (nx / nLen) * boneW;
        const py = (ny / nLen) * boneW;

        ctx.fillStyle = `rgb(${boneCol[0]},${boneCol[1]},${boneCol[2]})`;
        ctx.beginPath();
        ctx.moveTo(baseP.sx - px, baseP.sy - py);
        ctx.quadraticCurveTo(pMid.sx - px * 0.5, pMid.sy - py * 0.5, pTop.sx, pTop.sy);
        ctx.quadraticCurveTo(pMid.sx + px * 0.5, pMid.sy + py * 0.5, baseP.sx + px, baseP.sy + py);
        ctx.closePath();
        ctx.fill();

        // Grazing sunset highlight edge along spine
        ctx.strokeStyle = `rgba(${rimCol[0]},${rimCol[1]},${rimCol[2]},${clamp(0.28 + warmth * 0.42 + sonarI * 0.5, 0.16, 0.88).toFixed(3)})`;
        ctx.lineWidth = Math.max(0.7, boneW * 0.38);
        ctx.beginPath();
        ctx.moveTo(baseP.sx + px * 0.6, baseP.sy + py * 0.6);
        ctx.quadraticCurveTo(pMid.sx + px * 0.3, pMid.sy + py * 0.3, pTop.sx, pTop.sy);
        ctx.stroke();

        // Asymmetric forked side tines
        ctx.strokeStyle = `rgb(${boneCol[0]},${boneCol[1]},${boneCol[2]})`;
        for (let t = 0; t < st.tines.length; t++) {
          const tn = st.tines[t];
          const u = tn.u;
          const inv = 1 - u;
          const ax = inv * inv * rootX + 2 * inv * u * midX + u * u * topX;
          const ay = inv * inv * rootY + 2 * inv * u * midY + u * u * topY;
          const az = inv * inv * cluster.groundZ + 2 * inv * u * midZ + u * u * topZ;

          const pAnchor = camera.projectInto(ax, ay, az, this._p0);
          const pTineTip = camera.projectInto(
            ax + tn.dx + swayX * 0.8,
            ay + tn.dy + swayY * 0.8,
            az + tn.dz * hScale,
            this._p3
          );
          if (!pAnchor.visible || !pTineTip.visible) continue;

          ctx.lineWidth = Math.max(0.8, boneW * 0.46);
          ctx.beginPath();
          ctx.moveTo(pAnchor.sx, pAnchor.sy);
          ctx.lineTo(pTineTip.sx, pTineTip.sy);
          ctx.stroke();
        }

        // 1-2 ultra-fine wind-blown silk filaments streaming downwind & catching golden sunset light
        const silkAlpha = clamp(0.28 + warmth * 0.38 + sonarI * 0.45, 0.15, 0.78);
        ctx.strokeStyle = `rgba(${rimCol[0]},${rimCol[1]},${rimCol[2]},${silkAlpha.toFixed(3)})`;
        ctx.lineWidth = Math.max(0.65, 0.016 * pTop.scale);
        for (let s = 0; s < st.silks.length; s++) {
          const sk = st.silks[s];
          const u = sk.u;
          const inv = 1 - u;
          const ax = inv * inv * rootX + 2 * inv * u * midX + u * u * topX;
          const ay = inv * inv * rootY + 2 * inv * u * midY + u * u * topY;
          const az = inv * inv * cluster.groundZ + 2 * inv * u * midZ + u * u * topZ;

          const whip = 0.65 + wind.gust * 0.95 + sonarI * 0.8;
          const waveZ = Math.sin(time * 3.4 + sk.phase) * 0.14 * whip;
          const dirX = wind.wx * 1.9 + 0.38 + pushX;
          const dirY = wind.wy * 1.9 + 0.16 + pushY;
          const dLen = Math.hypot(dirX, dirY) || 1;
          const ux = (dirX / dLen) * sk.len * whip;
          const uy = (dirY / dLen) * sk.len * whip;

          const pStart = camera.projectInto(ax, ay, az, this._p0);
          const pCtrl = camera.projectInto(ax + ux * 0.52, ay + uy * 0.52, az - sk.sag + waveZ, this._p1);
          const pEnd = camera.projectInto(ax + ux, ay + uy, az - sk.sag * 0.55 - waveZ * 0.7, this._p3);
          if (!pStart.visible || !pCtrl.visible || !pEnd.visible) continue;

          ctx.beginPath();
          ctx.moveTo(pStart.sx, pStart.sy);
          ctx.quadraticCurveTo(pCtrl.sx, pCtrl.sy, pEnd.sx, pEnd.sy);
          ctx.stroke();
        }
      }
    } else {
      // 3. RAVINE SALT-GRASS WISPS: low sparse ground tufts reacting to wind & orb wake
      const wispCol = mixRgb(mixRgb(pal.floraCanopyRgb, [158, 172, 168], 0.35), fogRgb, effFog * 0.84);
      ctx.strokeStyle = `rgb(${wispCol[0]},${wispCol[1]},${wispCol[2]})`;
      const baseW = Math.max(0.8, 0.026 * baseP.scale * e);
      ctx.lineWidth = baseW;

      for (let i = 0; i < stems.length; i++) {
        const st = stems[i];
        const rx = cluster.x + st.rx;
        const ry = cluster.y + st.ry;
        const pRoot = camera.projectInto(rx, ry, cluster.groundZ - 0.03, this._p0);
        if (!pRoot.visible) continue;

        const bendX = wind.wx * st.flex * 0.65 + pushX * 0.75 + wakeX * 1.25;
        const bendY = wind.wy * st.flex * 0.65 + pushY * 0.75 + wakeY * 1.25;

        const midX = rx + st.dx * 0.45 + bendX * 0.45;
        const midY = ry + st.dy * 0.45 + bendY * 0.45;
        const midZ = cluster.groundZ + st.h * hScale * 0.78;

        const tipX = rx + st.dx + bendX;
        const tipY = ry + st.dy + bendY;
        const tipZ = cluster.groundZ + st.h * hScale * 0.68;

        const pMid = camera.projectInto(midX, midY, midZ, this._p1);
        const pTip = camera.projectInto(tipX, tipY, tipZ, this._p2);
        if (!pMid.visible || !pTip.visible) continue;

        ctx.beginPath();
        ctx.moveTo(pRoot.sx, pRoot.sy);
        ctx.quadraticCurveTo(pMid.sx, pMid.sy, pTip.sx, pTip.sy);
        ctx.stroke();
      }
    }

    ctx.restore();
  }
}
