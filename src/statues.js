/**
 * Procedural All Tomorrows Maternal Vigil Monuments & Living-Fossil Relics (Milestone 4):
 *  - Vast, uncramped layout: 6 monuments total per generation:
 *      * 3 Maternal Vigil Monuments (`cradleRibs`, `bentMother`, `wingArch`) spaced >= 11 units apart
 *      * 3 distant background relics (`strider`, `ribArch`, `podTotem`, `sailEffigy`, `tendrilRelic`)
 *  - Precomputed shadow-cradle volumes for zero-allocation solar sightline raymarching.
 *  - Far Orbit placement verifies a nearby sunlit ridge exists within easy reach (< 11.5s warmth decay).
 *  - Uncanny living-fossil life:
 *      * Almost imperceptible slow breathing expansion of rib-cages & membranes
 *      * Deep hollow dark interiors & smoldering hollow dormant cores
 *      * Peripheral/unseen subtle turning (`watchYaw` drifts gently toward the orb when outside
 *        center view, freezing dead still the instant you look directly at it)
 *  - Far Orbit sonar fog cut-through flashes pale-bone ribs starkly out of cold dusk mist.
 */

import { STATUE_MATERIALS } from './config.js';
import { createRng, smootherstep } from './worldState.js';
import { wrapAngle } from './projection.js';
import { isTerrainPointWatched, calibrateFarShadowDir } from './puzzle.js';

const VIGIL_ARCHETYPES = ['cradleRibs', 'bentMother', 'wingArch'];
const RELIC_ARCHETYPES = ['strider', 'ribArch', 'podTotem', 'sailEffigy', 'tendrilRelic'];

const RING_ANGLES = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
const RING_COS = RING_ANGLES.map(Math.cos);
const RING_SIN = RING_ANGLES.map(Math.sin);

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function evalQuadBezier(p0, p1, p2, u, out) {
  const inv = 1 - u;
  const a = inv * inv;
  const b = 2 * inv * u;
  const c = u * u;
  out[0] = a * p0[0] + b * p1[0] + c * p2[0];
  out[1] = a * p0[1] + b * p1[1] + c * p2[1];
  out[2] = a * p0[2] + b * p1[2] + c * p2[2];
  return out;
}

function evalQuadBezierTangent(p0, p1, p2, u, out) {
  const inv = 1 - u;
  const tx = 2 * inv * (p1[0] - p0[0]) + 2 * u * (p2[0] - p1[0]);
  const ty = 2 * inv * (p1[1] - p0[1]) + 2 * u * (p2[1] - p1[1]);
  const tz = 2 * inv * (p1[2] - p0[2]) + 2 * u * (p2[2] - p1[2]);
  const len = Math.hypot(tx, ty, tz) || 1;
  out[0] = tx / len;
  out[1] = ty / len;
  out[2] = tz / len;
  return out;
}

function resolveMaterialRgb(matKind, palette, out) {
  const tint = palette.portalPrimary;
  if (matKind === 'void') {
    out[0] = 10;
    out[1] = 10;
    out[2] = 18;
  } else if (matKind === 'chitin') {
    out[0] = STATUE_MATERIALS.obsidianChitin[0] * 0.94 + tint[0] * 0.06;
    out[1] = STATUE_MATERIALS.obsidianChitin[1] * 0.94 + tint[1] * 0.06;
    out[2] = STATUE_MATERIALS.obsidianChitin[2] * 0.94 + tint[2] * 0.06;
  } else if (matKind === 'chitinLight') {
    out[0] = STATUE_MATERIALS.chitinHighlight[0] * 0.92 + tint[0] * 0.08;
    out[1] = STATUE_MATERIALS.chitinHighlight[1] * 0.92 + tint[1] * 0.08;
    out[2] = STATUE_MATERIALS.chitinHighlight[2] * 0.92 + tint[2] * 0.08;
  } else if (matKind === 'cartilage') {
    out[0] = STATUE_MATERIALS.cartilagePale[0] * 0.91 + tint[0] * 0.09;
    out[1] = STATUE_MATERIALS.cartilagePale[1] * 0.91 + tint[1] * 0.09;
    out[2] = STATUE_MATERIALS.cartilagePale[2] * 0.91 + tint[2] * 0.09;
  } else if (matKind === 'membrane') {
    out[0] = STATUE_MATERIALS.membraneLight[0] * 0.90 + palette.portalSecondary[0] * 0.10;
    out[1] = STATUE_MATERIALS.membraneLight[1] * 0.90 + palette.portalSecondary[1] * 0.10;
    out[2] = STATUE_MATERIALS.membraneLight[2] * 0.90 + palette.portalSecondary[2] * 0.10;
  } else {
    out[0] = STATUE_MATERIALS.boneIvory[0] * 0.93 + tint[0] * 0.07;
    out[1] = STATUE_MATERIALS.boneIvory[1] * 0.93 + tint[1] * 0.07;
    out[2] = STATUE_MATERIALS.boneIvory[2] * 0.93 + tint[2] * 0.07;
  }
  return out;
}

function shadeFace(
  vertsWorld,
  vertsProj,
  nx,
  ny,
  nz,
  matKind,
  isMembrane,
  statue,
  lightVec,
  player,
  palette,
  fogRgb,
  effFogStart,
  effFogEnd,
  orbDist,
  sonarI,
  cfg
) {
  const base = resolveMaterialRgb(matKind, palette, [0, 0, 0]);
  const ndotl = nx * lightVec.lx + ny * lightVec.ly + nz * lightVec.lz;
  const warmth = 1 - orbDist;

  const isVoid = matKind === 'void';
  const isDark = isVoid || matKind === 'chitin' || matKind === 'chitinLight';
  const sunScale = lerp(0.46, 1.05, warmth);
  const sun = isVoid ? 0.04 : Math.max(0, ndotl) * (isDark ? 0.80 : 0.72) * sunScale;
  const skyFill = isVoid
    ? 0.12
    : (0.30 + 0.70 * clamp(nz * 0.5 + 0.5, 0, 1)) * (isDark ? 0.48 : 0.44) * lerp(0.70, 1.04, warmth);

  const rim = isVoid
    ? 0
    : isMembrane
      ? (0.30 + 0.46 * Math.abs(ndotl)) * (0.32 + warmth * 0.36)
      : ndotl > 0.18
        ? (ndotl - 0.18) * (0.20 + warmth * 0.28)
        : 0;

  let r = base[0] * (skyFill + sun * (1.0 + warmth * 0.16)) + (255 * 0.7 + palette.portalPrimary[0] * 0.3) * rim * 0.42;
  let g = base[1] * (skyFill + sun * (0.98 + warmth * 0.04)) + (186 * 0.7 + palette.portalPrimary[1] * 0.3) * rim * 0.38;
  let b = base[2] * (skyFill + sun * 0.92) + palette.portalSecondary[2] * (0.08 + rim * 0.26);

  const nVerts = vertsWorld.length;
  let cx = 0;
  let cy = 0;
  let cz = 0;
  let avgDepth = 0;
  for (let i = 0; i < nVerts; i++) {
    cx += vertsWorld[i][0];
    cy += vertsWorld[i][1];
    cz += vertsWorld[i][2];
    avgDepth += vertsProj[i].depth;
  }
  const invN = 1 / nVerts;
  cx *= invN;
  cy *= invN;
  cz *= invN;
  avgDepth *= invN;

  // Dynamic orb point light bounce
  const dx = player.x - cx;
  const dy = player.y - cy;
  const dz = player.z - cz;
  const distSq = dx * dx + dy * dy + dz * dz;
  const lightR = cfg.lighting.orbLightRadius * 1.15;
  if (distSq < lightR * lightR) {
    const dist = Math.sqrt(distSq);
    const att = (1 - dist / lightR) ** 2;
    const facing = clamp((dx * nx + dy * ny + dz * nz) / (dist || 1), 0.22, 1);
    const bioMul = 0.75 + orbDist * 0.55;
    const glow = att * facing * cfg.lighting.orbLightIntensity * 0.54 * bioMul;
    r += cfg.lighting.orbLightColor[0] * glow;
    g += cfg.lighting.orbLightColor[1] * glow;
    b += cfg.lighting.orbLightColor[2] * glow;
  }

  // Attuned Vigil warm ivory-gold inner glow washing gently over surrounding ribs
  if (statue.isVigil && statue.attuneBlend > 0.01 && !isVoid) {
    const ab = statue.attuneBlend * 0.34;
    r += 255 * ab;
    g += 224 * ab;
    b += 158 * ab;
  }

  // Close Orbit golden deflection flash on monument ribs
  if (statue.isVigil && statue.deflectFlash > 0.01) {
    const df = statue.deflectFlash * 0.56;
    r += 255 * df;
    g += 176 * df;
    b += 86 * df;
  }

  // Far Orbit cold hollow shiver tint
  if (statue.isVigil && statue.coldFlash > 0.01) {
    const cf = statue.coldFlash * 0.42;
    r += 110 * cf;
    g += 148 * cf;
    b += 242 * cf;
  }

  // Luminous radial-wave sweep during generational morph
  if (statue.rippleGlow > 0.01) {
    const rg = statue.rippleGlow * 0.42;
    r += palette.rippleRgb[0] * rg;
    g += palette.rippleRgb[1] * rg;
    b += palette.rippleRgb[2] * rg;
  }

  // Space sonar echo wash (flashes towering pale-bone ribs starkly out of Far Orbit mist!)
  if (sonarI > 0.02 && !isVoid) {
    const boneFlash = isDark ? 0.26 : 0.62;
    r += lerp(170, 246, orbDist) * sonarI * boneFlash;
    g += lerp(248, 244, orbDist) * sonarI * boneFlash;
    b += lerp(238, 232, orbDist) * sonarI * boneFlash;
  }

  // Dynamic orbital fog with sonar mist cut-through
  let fogMix = clamp(
    (avgDepth - effFogStart) / Math.max(1, effFogEnd - effFogStart),
    0,
    0.94
  );
  if (sonarI > 0.04) {
    fogMix *= 1 - sonarI * 0.72;
  }

  r = clamp(Math.round(lerp(r, fogRgb[0], fogMix)), 0, 255);
  g = clamp(Math.round(lerp(g, fogRgb[1], fogMix)), 0, 255);
  b = clamp(Math.round(lerp(b, fogRgb[2], fogMix)), 0, 255);

  const alpha = isMembrane ? 0.84 : 1.0;
  const fill = alpha < 0.99 ? `rgba(${r},${g},${b},${alpha})` : `rgb(${r},${g},${b})`;

  let edge;
  let lineW = 0.65;
  if (statue.isVigil && statue.deflectFlash > 0.08) {
    edge = `rgba(255, 206, 118, ${(0.35 + statue.deflectFlash * 0.60).toFixed(3)})`;
    lineW = 1.4;
  } else if (sonarI > 0.08 && !isVoid) {
    const ea = clamp(0.28 + sonarI * 0.72, 0, 0.96);
    edge = orbDist >= 0.5
      ? `rgba(242, 238, 224, ${ea.toFixed(3)})`
      : `rgba(196, 255, 246, ${ea.toFixed(3)})`;
    lineW = 1.35;
  } else {
    const edgeBoost = isVoid ? 8 : isDark ? 36 : 18;
    const edgeAlpha = isMembrane ? 0.36 : isDark ? 0.30 : 0.20;
    edge = `rgba(${Math.min(255, r + edgeBoost)},${Math.min(255, g + edgeBoost)},${Math.min(255, b + edgeBoost)},${edgeAlpha})`;
  }

  return { pts: vertsProj, depth: avgDepth, fill, edge, lineW };
}

function localToWorld(statue, lx, ly, lz, time) {
  const e = statue.emerge;
  const fold = 0.58 + 0.42 * e;
  const sink = (1 - e) * statue.submergeDepth;

  // Almost imperceptible slow living-fossil breathing expansion on ribs & upper silhouettes
  const breathFactor = 1 + Math.sin(time * 0.92 + statue.phase) * 0.028 * clamp(lz / 2.2, 0, 1);

  let sx = lx * fold * breathFactor;
  let sy = ly * fold * breathFactor;
  if (!statue.isVigil) {
    sy = clamp(sy, -0.52, 0.52);
  }
  const sz = lz * (0.28 + 0.72 * e) - sink;

  // Subtle peripheral/unseen turning applied smoothly to upper anatomy (z > 1.05)
  const upperWeight = clamp((lz - 1.05) / 1.45, 0, 1);
  const totalRot = statue.rot + (statue.watchYaw || 0) * upperWeight;
  const cosR = Math.cos(totalRot);
  const sinR = Math.sin(totalRot);

  return [
    statue.x + sx * cosR - sy * sinR,
    statue.y + sx * sinR + sy * cosR,
    statue.groundZ + sz,
  ];
}

function pushCurvedTube(
  faceBucket,
  statue,
  p0,
  p1,
  p2,
  r0,
  r1,
  segments,
  matKind,
  swellU,
  swellAmp,
  camera,
  lightVec,
  player,
  palette,
  fogRgb,
  effFogStart,
  effFogEnd,
  orbDist,
  sonarI,
  time,
  cfg
) {
  const maxZ = Math.max(p0[2], p1[2], p2[2]) * (0.28 + 0.72 * statue.emerge) - (1 - statue.emerge) * statue.submergeDepth;
  if (maxZ <= -0.08) return;

  const ringsWorld = new Array(segments + 1);
  const ringsProj = new Array(segments + 1);
  const pt = [0, 0, 0];
  const tan = [0, 0, 1];

  for (let k = 0; k <= segments; k++) {
    const u = k / segments;
    evalQuadBezier(p0, p1, p2, u, pt);
    evalQuadBezierTangent(p0, p1, p2, u, tan);

    let rx = 0;
    let ry = 1;
    let rz = 0;
    if (Math.abs(tan[1]) > 0.85) {
      rx = 1;
      ry = 0;
    }
    let b1x = ry * tan[2] - rz * tan[1];
    let b1y = rz * tan[0] - rx * tan[2];
    let b1z = rx * tan[1] - ry * tan[0];
    const b1Len = Math.hypot(b1x, b1y, b1z) || 1;
    b1x /= b1Len;
    b1y /= b1Len;
    b1z /= b1Len;

    const b2x = tan[1] * b1z - tan[2] * b1y;
    const b2y = tan[2] * b1x - tan[0] * b1z;
    const b2z = tan[0] * b1y - tan[1] * b1x;

    let rad = lerp(r0, r1, u);
    if (swellAmp > 0) {
      const du = (u - swellU) / 0.14;
      rad *= 1 + swellAmp * Math.exp(-du * du);
    }

    const wRing = new Array(4);
    const pRing = new Array(4);
    for (let s = 0; s < 4; s++) {
      const c = RING_COS[s] * rad;
      const sn = RING_SIN[s] * rad;
      const wp = localToWorld(
        statue,
        pt[0] + b1x * c + b2x * sn,
        pt[1] + b1y * c + b2y * sn,
        pt[2] + b1z * c + b2z * sn,
        time
      );
      wRing[s] = wp;
      pRing[s] = camera.project(wp[0], wp[1], wp[2]);
    }
    ringsWorld[k] = wRing;
    ringsProj[k] = pRing;
  }

  for (let k = 0; k < segments; k++) {
    const wA = ringsWorld[k];
    const wB = ringsWorld[k + 1];
    const pA = ringsProj[k];
    const pB = ringsProj[k + 1];

    for (let s = 0; s < 4; s++) {
      const sNext = (s + 1) & 3;
      const pa0 = pA[s];
      const pa1 = pA[sNext];
      const pb1 = pB[sNext];
      const pb0 = pB[s];
      if (!pa0.visible || !pa1.visible || !pb1.visible || !pb0.visible) continue;

      const v0 = wA[s];
      const v1 = wA[sNext];
      const v2 = wB[sNext];
      const v3 = wB[s];

      if (
        v0[2] < statue.groundZ - 0.35 &&
        v1[2] < statue.groundZ - 0.35 &&
        v2[2] < statue.groundZ - 0.35 &&
        v3[2] < statue.groundZ - 0.35
      ) {
        continue;
      }

      const e1x = v1[0] - v0[0];
      const e1y = v1[1] - v0[1];
      const e1z = v1[2] - v0[2];
      const e2x = v2[0] - v0[0];
      const e2y = v2[1] - v0[1];
      const e2z = v2[2] - v0[2];

      let nx = e1y * e2z - e1z * e2y;
      let ny = e1z * e2x - e1x * e2z;
      let nz = e1x * e2y - e1y * e2x;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      const toCamX = camera.x - v0[0];
      const toCamY = camera.y - v0[1];
      const toCamZ = camera.z - v0[2];
      if (nx * toCamX + ny * toCamY + nz * toCamZ <= -0.04) continue;

      faceBucket.push(
        shadeFace(
          [v0, v1, v2, v3],
          [pa0, pa1, pb1, pb0],
          nx,
          ny,
          nz,
          matKind,
          false,
          statue,
          lightVec,
          player,
          palette,
          fogRgb,
          effFogStart,
          effFogEnd,
          orbDist,
          sonarI,
          cfg
        )
      );
    }
  }
}

function pushMembraneFin(
  faceBucket,
  statue,
  inner0,
  inner1,
  inner2,
  outer0,
  outer1,
  outer2,
  strips,
  matKind,
  camera,
  lightVec,
  player,
  palette,
  fogRgb,
  effFogStart,
  effFogEnd,
  orbDist,
  sonarI,
  time,
  cfg
) {
  const maxZ = Math.max(inner2[2], outer1[2], outer2[2]) * (0.28 + 0.72 * statue.emerge) - (1 - statue.emerge) * statue.submergeDepth;
  if (maxZ <= -0.05) return;

  const inW = new Array(strips + 1);
  const outW = new Array(strips + 1);
  const inP = new Array(strips + 1);
  const outP = new Array(strips + 1);
  const tmp = [0, 0, 0];

  for (let k = 0; k <= strips; k++) {
    const u = k / strips;
    evalQuadBezier(inner0, inner1, inner2, u, tmp);
    inW[k] = localToWorld(statue, tmp[0], tmp[1], tmp[2], time);
    inP[k] = camera.project(inW[k][0], inW[k][1], inW[k][2]);

    evalQuadBezier(outer0, outer1, outer2, u, tmp);
    outW[k] = localToWorld(statue, tmp[0], tmp[1], tmp[2], time);
    outP[k] = camera.project(outW[k][0], outW[k][1], outW[k][2]);
  }

  for (let k = 0; k < strips; k++) {
    if (!inP[k].visible || !outP[k].visible || !outP[k + 1].visible || !inP[k + 1].visible) continue;

    const v0 = inW[k];
    const v1 = outW[k];
    const v2 = outW[k + 1];
    const v3 = inW[k + 1];

    const e1x = v1[0] - v0[0];
    const e1y = v1[1] - v0[1];
    const e1z = v1[2] - v0[2];
    const e2x = v2[0] - v0[0];
    const e2y = v2[1] - v0[1];
    const e2z = v2[2] - v0[2];

    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;

    if (nx * (camera.x - v0[0]) + ny * (camera.y - v0[1]) + nz * (camera.z - v0[2]) < 0) {
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }

    faceBucket.push(
      shadeFace(
        [v0, v1, v2, v3],
        [inP[k], outP[k], outP[k + 1], inP[k + 1]],
        nx,
        ny,
        nz,
        matKind,
        true,
        statue,
        lightVec,
        player,
        palette,
        fogRgb,
        effFogStart,
        effFogEnd,
        orbDist,
        sonarI,
        cfg
      )
    );
  }
}

function pushCarapacePod(
  faceBucket,
  apertureBucket,
  statue,
  cx,
  cy,
  cz,
  rx,
  ry,
  rz,
  matKind,
  hasAperture,
  camera,
  lightVec,
  player,
  palette,
  fogRgb,
  effFogStart,
  effFogEnd,
  orbDist,
  sonarI,
  time,
  cfg
) {
  const topZ = (cz + rz) * (0.28 + 0.72 * statue.emerge) - (1 - statue.emerge) * statue.submergeDepth;
  if (topZ <= -0.05) return;

  const topW = localToWorld(statue, cx, cy, cz + rz, time);
  const botW = localToWorld(statue, cx, cy, cz - rz, time);
  const topP = camera.project(topW[0], topW[1], topW[2]);
  const botP = camera.project(botW[0], botW[1], botW[2]);

  const eqW = new Array(4);
  const eqP = new Array(4);
  for (let s = 0; s < 4; s++) {
    const wp = localToWorld(statue, cx + RING_COS[s] * rx, cy + RING_SIN[s] * ry, cz, time);
    eqW[s] = wp;
    eqP[s] = camera.project(wp[0], wp[1], wp[2]);
  }

  for (let s = 0; s < 4; s++) {
    const sNext = (s + 1) & 3;
    const uPair = [
      [eqW[s], eqW[sNext], topW],
      [eqP[s], eqP[sNext], topP],
    ];
    const lPair = [
      [eqW[sNext], eqW[s], botW],
      [eqP[sNext], eqP[s], botP],
    ];

    for (const pair of [uPair, lPair]) {
      const [vw, vp] = pair;
      if (!vp[0].visible || !vp[1].visible || !vp[2].visible) continue;

      const e1x = vw[1][0] - vw[0][0];
      const e1y = vw[1][1] - vw[0][1];
      const e1z = vw[1][2] - vw[0][2];
      const e2x = vw[2][0] - vw[0][0];
      const e2y = vw[2][1] - vw[0][1];
      const e2z = vw[2][2] - vw[0][2];

      let nx = e1y * e2z - e1z * e2y;
      let ny = e1z * e2x - e1x * e2z;
      let nz = e1x * e2y - e1y * e2x;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      if (nx * (camera.x - vw[0][0]) + ny * (camera.y - vw[0][1]) + nz * (camera.z - vw[0][2]) <= -0.04) {
        continue;
      }

      faceBucket.push(
        shadeFace(
          vw,
          vp,
          nx,
          ny,
          nz,
          matKind,
          false,
          statue,
          lightVec,
          player,
          palette,
          fogRgb,
          effFogStart,
          effFogEnd,
          orbDist,
          sonarI,
          cfg
        )
      );
    }
  }

  if (hasAperture && statue.emerge > 0.35) {
    const podCenter = localToWorld(statue, cx, cy, cz + rz * 0.10, time);
    const toCamX = camera.x - podCenter[0];
    const toCamY = camera.y - podCenter[1];
    const dLen = Math.hypot(toCamX, toCamY) || 1;
    const apP = camera.project(
      podCenter[0] + (toCamX / dLen) * rx * 0.85,
      podCenter[1] + (toCamY / dLen) * ry * 0.85,
      podCenter[2]
    );
    if (apP.visible) {
      apertureBucket.push({
        sx: apP.sx,
        sy: apP.sy,
        r: Math.max(2.2, Math.min(rx, rz) * 0.46 * apP.scale),
        phase: statue.phase + cx * 3.1 + cz * 1.7,
      });
    }
  }
}

/**
 * Checks if a Far Orbit Vigil Monument candidate has at least one ACTUALLY sunlit ridge tile
 * within easy travel reach (6..18 units -> < 3.5s at maxSpeed, well under 7s & 11.5s warmth decay).
 */
function hasNearbySunlitRidge(cx, cy, terrain, starDir, worldHalfSize, halfPlay, slot) {
  for (let a = 0; a < 10; a++) {
    const ang = (a / 10) * Math.PI * 2;
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    for (let d = 6.0; d <= 17.5; d += 3.8) {
      const rx = cx + cosA * d;
      const ry = cy + sinA * d;
      if (Math.abs(rx) > halfPlay || Math.abs(ry) > halfPlay) continue;
      const rz = terrain.sampleHeightSlot(rx, ry, slot);
      if (isTerrainPointWatched(rx, ry, rz + 0.66, terrain, starDir, worldHalfSize, slot)) {
        return true;
      }
    }
  }
  return false;
}

function generateStatuesForWorld(worldSpec, terrainCfg, terrain, avoidPoints, starDir = null, slot = 'current') {
  const rng = createRng((worldSpec.seed ^ Math.imul(worldSpec.generation, 0x7f4a7c15)) >>> 0);
  const targetCount = 6; // 3 Maternal Vigil Monuments + 3 sparse distant background relics
  const statues = [];
  const isFarOrbit = worldSpec.orbitalDistance >= 0.5;
  const info = { z: 0, nz: 1, normHeight: 0.5, edgeFade: 1 };

  // Calibrate exact Far Orbit grazing shadow direction on the target vertex slot ('A' or 'B')
  const calStarDir =
    isFarOrbit && starDir
      ? calibrateFarShadowDir(terrain, starDir, terrainCfg.worldHalfSize, slot)
      : starDir;

  // Shuffle relic pool for indices 3..5
  const relicPool = [...RELIC_ARCHETYPES];
  for (let i = relicPool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = relicPool[i];
    relicPool[i] = relicPool[j];
    relicPool[j] = tmp;
  }

  // Gen 1 frames the 3 Maternal Vigil Monuments in a vast, monumental opening triangle (>= 11.2 units apart)
  const gen1VigilZones = [
    { cx: -7.0, cy: -3.6, rad: 0.9 },
    { cx: 6.2, cy: -5.2, rad: 0.9 },
    { cx: -1.0, cy: -13.8, rad: 0.9 },
  ];

  const halfPlay = Math.min(terrainCfg.worldHalfSize - 11.6, 15.2);

  for (let idx = 0; idx < targetCount; idx++) {
    const isVigil = idx < 3;
    let px = 0;
    let py = 0;
    let placed = false;

    const maxAttempts = isVigil ? 110 : 64;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      let cx;
      let cy;
      if (worldSpec.generation === 1 && isVigil && attempt < 18) {
        const z = gen1VigilZones[idx];
        const ang = rng() * Math.PI * 2;
        const dist = rng() * z.rad;
        cx = z.cx + Math.cos(ang) * dist;
        cy = z.cy + Math.sin(ang) * dist;
      } else if (isVigil) {
        // Place Vigil Monuments across wide distinct sectors
        const sectorAng = (idx / 3) * Math.PI * 2 + (rng() - 0.5) * (attempt < 60 ? 1.15 : 2.1);
        const rad = 5.0 + rng() * (halfPlay - 5.5);
        cx = clamp(Math.cos(sectorAng) * rad, -halfPlay, halfPlay);
        cy = clamp(Math.sin(sectorAng) * rad, -halfPlay, halfPlay);
      } else {
        // Distant background relics further out toward the rolling perimeter
        const ang = rng() * Math.PI * 2;
        const rad = 8.5 + rng() * (halfPlay - 7.8);
        cx = clamp(Math.cos(ang) * rad, -halfPlay, halfPlay);
        cy = clamp(Math.sin(ang) * rad, -halfPlay, halfPlay);
      }

      if (Math.hypot(cx, cy) > halfPlay + 0.8) continue;

      terrain.sampleSurfaceInfoSlot(cx, cy, slot, info);
      if (info.edgeFade < 0.42) continue;

      // In Far Orbit, strictly verify Vigil Monuments spawn on ACTUALLY shadowed valley tiles
      // within easy travel reach (< 7s) of at least one ACTUALLY sunlit ridge tile!
      if (isVigil && isFarOrbit && calStarDir) {
        const isWatchedHere = isTerrainPointWatched(
          cx,
          cy,
          info.z + 0.66,
          terrain,
          calStarDir,
          terrainCfg.worldHalfSize,
          slot
        );
        if (attempt < 90 && isWatchedHere) continue;
        if (
          attempt < 72 &&
          !hasNearbySunlitRidge(cx, cy, terrain, calStarDir, terrainCfg.worldHalfSize, halfPlay, slot)
        ) {
          continue;
        }
      }

      let tooClose = false;
      const avoidMin = attempt < 68 ? 4.5 : 3.2;
      for (let a = 0; a < avoidPoints.length; a++) {
        const av = avoidPoints[a];
        if (!av) continue;
        if (Math.hypot(cx - av.x, cy - av.y) < avoidMin) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      for (let s = 0; s < statues.length; s++) {
        const other = statues[s];
        const minSep = isVigil && other.isVigil ? (attempt < 62 ? 11.0 : 8.0) : 7.2;
        if (Math.hypot(cx - other.x, cy - other.y) < minSep) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      px = cx;
      py = cy;
      placed = true;
      break;
    }

    // Guarantee every generation always spawns all 3 Vigil Monuments (scanning for a shadowed valley fallback in Far Orbit)
    if (!placed && isVigil) {
      let bestFx = Math.cos((idx / 3) * Math.PI * 2 + 0.4) * 9.5;
      let bestFy = Math.sin((idx / 3) * Math.PI * 2 + 0.4) * 9.5;
      if (isFarOrbit && calStarDir) {
        for (let k = 0; k < 24; k++) {
          const ang = (idx / 3) * Math.PI * 2 + (k / 24) * Math.PI * 2;
          const fx = clamp(Math.cos(ang) * (6.5 + (k % 3) * 2.8), -halfPlay, halfPlay);
          const fy = clamp(Math.sin(ang) * (6.5 + (k % 3) * 2.8), -halfPlay, halfPlay);
          const fz = terrain.sampleHeightSlot(fx, fy, slot);
          if (!isTerrainPointWatched(fx, fy, fz + 0.66, terrain, calStarDir, terrainCfg.worldHalfSize, slot)) {
            bestFx = fx;
            bestFy = fy;
            break;
          }
        }
      }
      px = bestFx;
      py = bestFy;
      placed = true;
    }

    if (!placed) continue;

    const kind = isVigil ? VIGIL_ARCHETYPES[idx] : relicPool[idx - 3];
    const flip = rng() > 0.5 ? 1 : -1;
    const heightScale = isVigil
      ? 1.06 + rng() * 0.16
      : 0.96 + rng() * 0.30;

    // Orient Vigil Monuments slightly relative to star azimuth so arches frame shadows cleanly
    const rot = isVigil
      ? worldSpec.starAzimuth + (rng() - 0.5) * 0.95
      : (rng() - 0.5) * Math.PI * 1.6;
    const leanX = (0.18 + rng() * 0.30) * flip;
    const leanY = (rng() - 0.5) * 0.22;
    const asym = 0.86 + rng() * 0.28;

    const pods = [];
    if (kind === 'podTotem') {
      const podCount = 4 + Math.floor(rng() * 2);
      for (let p = 0; p < podCount; p++) {
        const side = p % 2 === 0 ? 1 : -1;
        pods.push({
          x: side * (0.22 + rng() * 0.42) + leanX * (0.3 + p * 0.14),
          y: (rng() - 0.5) * 0.26,
          z: 0.95 + p * 0.46 + rng() * 0.18,
          rx: 0.20 + rng() * 0.16,
          ry: 0.17 + rng() * 0.11,
          rz: 0.24 + rng() * 0.18,
          dark: p % 2 === 1,
          aperture: rng() > 0.28,
        });
      }
    }

    const shadowR = isVigil ? 2.05 : kind === 'ribArch' ? 1.48 : 1.22;
    const shadowCradleR = isVigil
      ? kind === 'cradleRibs'
        ? 2.05
        : kind === 'wingArch'
          ? 1.92
          : 1.80
      : 0.92;
    const underArchR = kind === 'cradleRibs' ? 1.25 : 0.85;
    const shadowCanopyZ1 = isVigil ? 4.15 * heightScale : 2.95 * heightScale;
    const coreHeight =
      kind === 'cradleRibs'
        ? 1.85 * heightScale
        : kind === 'bentMother'
          ? 2.45 * heightScale
          : 2.05 * heightScale;

    statues.push({
      id: `g${worldSpec.generation}-s${idx}`,
      kind,
      isVigil,
      vigilIndex: isVigil ? idx : -1,
      x: px,
      y: py,
      groundZ: terrain.sampleHeightSlot(px, py, slot),
      rot,
      watchYaw: 0,
      flip,
      heightScale,
      leanX,
      leanY,
      asym,
      pods,
      shadowR,
      shadowCradleR,
      underArchR,
      shadowCanopyZ1,
      coreHeight,
      submergeDepth: 3.5 * heightScale,
      phase: rng() * Math.PI * 2,
      emerge: 1.0,
      rippleGlow: 0,
      attuned: false,
      attuneBlend: 0,
      attuneBurst: 0,
      deflectFlash: 0,
      coldFlash: 0,
      lockedFlash: 0,
      palette: worldSpec.palette,
    });
  }

  return statues;
}

export class StatueField {
  constructor(terrainCfg, terrain, worldState, playerPos, starDir = null) {
    this.currentStatues = [];
    this.outgoingStatues = [];
    this.incomingStatues = [];
    this._renderList = [];
    this._faceBucket = [];
    this._apertureBucket = [];
    this._sonarScratch = { intensity: 0, dx: 0, dy: 0 };
    this._viewScratch = { cx: 0, cy: 0, cz: 0, sx: 0, sy: 0, scale: 0, depth: 0, visible: false };

    this.reset(terrainCfg, terrain, worldState, playerPos, starDir);
  }

  reset(terrainCfg, terrain, worldState, playerPos, starDir = null) {
    const avoid = [playerPos || { x: 0, y: 2.0 }, worldState.currentWorld.npcAnchor];
    this.currentStatues = generateStatuesForWorld(
      worldState.currentWorld,
      terrainCfg,
      terrain,
      avoid,
      starDir,
      'A'
    );
    this.outgoingStatues = [];
    this.incomingStatues = [];
  }

  beginTransition(nextWorld, terrainCfg, terrain, playerPos, nextStarDir = null) {
    this.outgoingStatues = this.currentStatues;
    this.currentStatues = [];

    const avoid = [playerPos || { x: 0, y: 2.0 }, nextWorld.npcAnchor];
    this.incomingStatues = generateStatuesForWorld(
      nextWorld,
      terrainCfg,
      terrain,
      avoid,
      nextStarDir,
      'B'
    );
    for (let i = 0; i < this.incomingStatues.length; i++) {
      this.incomingStatues[i].emerge = 0;
    }
  }

  commitTransition() {
    this.currentStatues = this.incomingStatues;
    for (let i = 0; i < this.currentStatues.length; i++) {
      this.currentStatues[i].emerge = 1.0;
      this.currentStatues[i].rippleGlow = 0;
    }
    this.incomingStatues = [];
    this.outgoingStatues = [];
  }

  update(dt, terrain, worldState, camera, player) {
    if (!worldState.isMorphing) {
      for (let i = 0; i < this.currentStatues.length; i++) {
        const s = this.currentStatues[i];
        s.groundZ = terrain.sampleHeight(s.x, s.y);
        s.emerge = 1.0;
        s.rippleGlow = 0;

        // Uncanny living-fossil peripheral turning:
        // When a dormant monument or relic lies outside the center of your camera view,
        // its upper silhouette very subtly angles toward the orb — freezing dead still
        // the instant you turn to look directly at it.
        if (camera && player && !s.attuned && dt > 0) {
          const vp = camera.projectInto(s.x, s.y, s.groundZ + 1.8, this._viewScratch);
          const inCenterView =
            vp.cz > camera.nearPlane &&
            Math.abs(vp.cx) < vp.cz * camera.halfTanX * 0.60;

          if (!inCenterView) {
            const desiredAbs = Math.atan2(player.y - s.y, player.x - s.x);
            const relDiff = clamp(wrapAngle(desiredAbs - s.rot), -0.42, 0.42);
            const delta = relDiff - s.watchYaw;
            const maxStep = 0.18 * dt;
            s.watchYaw += clamp(delta, -maxStep, maxStep);
          }
        }
      }
      return;
    }

    for (let i = 0; i < this.outgoingStatues.length; i++) {
      const s = this.outgoingStatues[i];
      const dist = Math.hypot(s.x - worldState.originX, s.y - worldState.originY);
      const localT = worldState.getLocalMorphByDist(dist);
      s.groundZ = terrain.sampleHeight(s.x, s.y);
      s.emerge = 1 - smootherstep(clamp(localT * 1.38, 0, 1));
      s.rippleGlow = worldState.getRippleGlowByDist(dist);
    }

    for (let i = 0; i < this.incomingStatues.length; i++) {
      const s = this.incomingStatues[i];
      const dist = Math.hypot(s.x - worldState.originX, s.y - worldState.originY);
      const localT = worldState.getLocalMorphByDist(dist);
      s.groundZ = terrain.sampleHeight(s.x, s.y);
      s.emerge = smootherstep(clamp((localT - 0.14) / 0.86, 0, 1));
      s.rippleGlow = worldState.getRippleGlowByDist(dist);
    }
  }

  getRenderList() {
    const out = this._renderList;
    out.length = 0;
    for (let i = 0; i < this.currentStatues.length; i++) out.push(this.currentStatues[i]);
    for (let i = 0; i < this.outgoingStatues.length; i++) {
      if (this.outgoingStatues[i].emerge > 0.02) out.push(this.outgoingStatues[i]);
    }
    for (let i = 0; i < this.incomingStatues.length; i++) {
      if (this.incomingStatues[i].emerge > 0.02) out.push(this.incomingStatues[i]);
    }
    return out;
  }

  drawShadow(ctx, statue, camera, alphaMul = 1.0) {
    if (statue.emerge < 0.06 || alphaMul <= 0.03) return;
    const p = camera.project(statue.x, statue.y, statue.groundZ);
    if (!p.visible) return;

    const rx = statue.shadowR * p.scale * (0.45 + 0.55 * statue.emerge);
    if (rx < 1.5) return;
    const ry = rx * camera.pitchSin * 0.82;

    ctx.save();
    ctx.translate(p.sx, p.sy);
    ctx.scale(1, ry / rx);

    const a = (statue.isVigil ? 0.56 : 0.46) * statue.emerge * alphaMul;
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    grad.addColorStop(0.0, `rgba(4, 7, 20, ${a.toFixed(3)})`);
    grad.addColorStop(0.62, `rgba(6, 10, 26, ${(a * 0.48).toFixed(3)})`);
    grad.addColorStop(1.0, 'rgba(6, 10, 26, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawStatue(
    ctx,
    statue,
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
    corridorAlpha,
    cfg
  ) {
    if (corridorAlpha <= 0.03) return;

    const faces = this._faceBucket;
    const apertures = this._apertureBucket;
    faces.length = 0;
    apertures.length = 0;

    const pal = statue.palette;
    const h = statue.heightScale;
    const f = statue.flip;
    const lx = statue.leanX;
    const ly = statue.leanY;
    const orbDist = worldState.getOrbitalDistance();

    const sonarI = sonar ? sonar.sampleWave(statue.x, statue.y, this._sonarScratch).intensity : 0;

    const tube = (p0, p1, p2, r0, r1, segs, mat, swU, swA) =>
      pushCurvedTube(
        faces, statue, p0, p1, p2, r0, r1, segs, mat, swU, swA,
        camera, lightVec, player, pal, fogRgb, effFogStart, effFogEnd, orbDist, sonarI, time, cfg
      );
    const fin = (i0, i1, i2, o0, o1, o2, strips, mat) =>
      pushMembraneFin(
        faces, statue, i0, i1, i2, o0, o1, o2, strips, mat,
        camera, lightVec, player, pal, fogRgb, effFogStart, effFogEnd, orbDist, sonarI, time, cfg
      );
    const pod = (cx, cy, cz, rx, ry, rz, mat, ap) =>
      pushCarapacePod(
        faces, apertures, statue, cx, cy, cz, rx, ry, rz, mat, ap,
        camera, lightVec, player, pal, fogRgb, effFogStart, effFogEnd, orbDist, sonarI, time, cfg
      );

    if (statue.kind === 'cradleRibs') {
      // MATERNAL VIGIL 1: THE CRADLING RIB-CAGE
      // Wide vaulted bone ribs arching protectively over a shelter cavity large enough for the orb
      const span = 1.52 * statue.asym;
      const apexZ = 3.55 * h;

      // Grounded dark chitin anchor roots
      pod(-span, -0.18, 0.14, 0.42, 0.34, 0.44, 'chitin', false);
      pod(span, 0.18, 0.14, 0.42, 0.34, 0.44, 'chitin', false);

      // 3 pairs of thick overarching maternal ribs forming a protective sanctuary vault
      tube([-span, -0.22, -0.22], [-span * 1.18, -0.28, apexZ * 0.72], [-0.16, -0.06, apexZ], 0.28, 0.12, 5, 'bone', 0.42, 0.34);
      tube([span, 0.22, -0.22], [span * 1.18, 0.28, apexZ * 0.72], [0.16, 0.06, apexZ], 0.28, 0.12, 5, 'bone', 0.42, 0.34);

      tube([-span * 0.92, 0.42, -0.20], [-span * 1.06, 0.56, apexZ * 0.62], [-0.14, 0.24, apexZ * 0.88], 0.22, 0.09, 5, 'bone', 0.48, 0.28);
      tube([span * 0.92, -0.42, -0.20], [span * 1.06, -0.56, apexZ * 0.62], [0.14, -0.24, apexZ * 0.88], 0.22, 0.09, 5, 'bone', 0.48, 0.28);

      tube([-span * 0.82, -0.52, 0.18 * h], [-span * 0.88, -0.62, apexZ * 0.54], [-0.28, -0.22, apexZ * 0.76], 0.16, 0.075, 4, 'cartilage', 0.5, 0.24);
      tube([span * 0.82, 0.52, 0.18 * h], [span * 0.88, 0.62, apexZ * 0.54], [0.28, 0.22, apexZ * 0.76], 0.16, 0.075, 4, 'cartilage', 0.5, 0.24);

      // Deep hollow dark obsidian heart-chamber suspended inside the vaulted ribs
      const bob = Math.sin(time * 1.3 + statue.phase) * 0.05;
      pod(0, 0, statue.coreHeight + bob, 0.36, 0.30, 0.58, 'void', false);
      // Protective chitin crown capping the vault
      pod(0, 0, apexZ * 0.96, 0.32, 0.26, 0.24, 'chitin', false);
    } else if (statue.kind === 'bentMother') {
      // MATERNAL VIGIL 2: THE VIGILANT BENT-NECK MOTHER
      // Towering tripedal matriarch with long forward-bowed neck & translucent hanging veil
      const hipZ = 1.92 * h;
      const shZ = 3.25 * h;
      const bowX = 1.18 * f;

      tube([-0.82 * f, -0.24, -0.26], [-0.62 * f, -0.06, 0.98 * h], [-0.22 * f, 0, hipZ], 0.24, 0.14, 4, 'bone', 0.45, 0.42);
      tube([0.78 * f, 0.28, -0.26], [0.64 * f, 0.16, 0.90 * h], [0.22 * f, 0.04, hipZ], 0.23, 0.14, 4, 'bone', 0.50, 0.40);
      tube([-0.14 * f, -0.44, -0.26], [-0.22 * f, -0.34, 0.92 * h], [0, -0.14, hipZ], 0.20, 0.11, 4, 'chitin', 0.42, 0.30);

      // Hollow dark chest/pelvis core cavity
      pod(0, 0, hipZ + 0.42 * h, 0.44, 0.36, 0.52, 'void', false);

      // Sweeping maternal spine & protective bowed neck leaning forward over the slope
      tube([0, 0, hipZ], [-0.26 * f, 0.08, 2.75 * h], [0.22 * f, 0.04, shZ], 0.30, 0.18, 5, 'bone', 0.65, 0.38);
      tube([0.22 * f, 0.04, shZ], [bowX * 0.72, 0.06, shZ + 0.68 * h], [bowX, 0.04, shZ - 0.12 * h], 0.18, 0.09, 5, 'cartilage', 0.45, 0.36);

      // Bowed crowned cranial carapace gazing downward at the cradle beneath her
      pod(bowX, 0.04, shZ - 0.22 * h, 0.26, 0.20, 0.34, 'chitin', false);

      // Translucent hanging protective shawl/veil membrane draping from spine & bowed neck
      fin(
        [0.12 * f, 0.02, hipZ + 0.15 * h],
        [0.24 * f, 0.04, shZ * 0.88],
        [bowX * 0.92, 0.04, shZ - 0.08 * h],
        [0.65 * f, 0.28, hipZ * 0.62],
        [0.88 * f, 0.30, shZ * 0.68],
        [bowX * 1.10, 0.20, shZ - 0.48 * h],
        4,
        'membrane'
      );
      fin(
        [0.12 * f, -0.02, hipZ + 0.15 * h],
        [0.24 * f, -0.04, shZ * 0.88],
        [bowX * 0.92, -0.04, shZ - 0.08 * h],
        [0.65 * f, -0.28, hipZ * 0.62],
        [0.88 * f, -0.30, shZ * 0.68],
        [bowX * 1.10, -0.20, shZ - 0.48 * h],
        4,
        'membrane'
      );
    } else if (statue.kind === 'wingArch') {
      // MATERNAL VIGIL 3: THE EMBRACING WING-ARCH
      // Twin asymmetrical bone-and-membrane wing arms curving inward around a hollow sanctuary core
      const baseSpan = 1.28;
      const topZ = 3.65 * h;

      pod(-baseSpan, -0.10, 0.16, 0.40, 0.32, 0.42, 'chitin', false);
      pod(baseSpan * 0.94, 0.12, 0.16, 0.38, 0.32, 0.40, 'chitin', false);

      // Sweeping bone wing-arms arching up & inward like embracing arms
      tube([-baseSpan, -0.10, -0.22], [-baseSpan * 1.38, -0.18, topZ * 0.66], [-0.26, 0.02, topZ], 0.26, 0.09, 5, 'bone', 0.38, 0.36);
      tube([baseSpan * 0.94, 0.12, -0.22], [baseSpan * 1.34, 0.20, topZ * 0.60], [0.30, -0.02, topZ * 0.90], 0.25, 0.09, 5, 'bone', 0.42, 0.34);

      // Broad translucent wing membranes catching grazing sunset light
      fin(
        [-baseSpan * 0.92, -0.08, 0.55 * h],
        [-baseSpan * 1.28, -0.16, topZ * 0.64],
        [-0.26, 0.02, topZ],
        [-baseSpan * 0.42, -0.24, 1.05 * h],
        [-baseSpan * 0.62, -0.34, topZ * 0.58],
        [-0.08, -0.18, topZ * 0.82],
        4,
        'membrane'
      );
      fin(
        [baseSpan * 0.88, 0.10, 0.50 * h],
        [baseSpan * 1.24, 0.18, topZ * 0.58],
        [0.30, -0.02, topZ * 0.90],
        [baseSpan * 0.40, 0.26, 0.98 * h],
        [baseSpan * 0.58, 0.34, topZ * 0.54],
        [0.10, 0.18, topZ * 0.76],
        4,
        'membrane'
      );

      // Deep dark hollow inner sanctuary pod suspended between the wings
      const bob = Math.sin(time * 1.45 + statue.phase) * 0.05;
      pod(0, 0, statue.coreHeight + bob, 0.34, 0.28, 0.54, 'void', false);
    } else if (statue.kind === 'strider') {
      const hipX = lx * 0.35;
      const hipY = ly * 0.3;
      const hipZ = 1.68 * h;

      tube([-0.74 * f, -0.18, -0.24], [-0.54 * f, 0.04, 0.88 * h], [hipX - 0.14 * f, hipY, hipZ], 0.20, 0.12, 4, 'bone', 0.48, 0.46);
      tube([0.68 * f, 0.22, -0.24], [0.58 * f, 0.14, 0.74 * h], [hipX + 0.14 * f, hipY, hipZ], 0.19, 0.12, 4, 'bone', 0.52, 0.44);
      tube([-0.08 * f, -0.34, -0.24], [-0.14 * f, -0.24, 0.82 * h], [hipX, hipY - 0.08, hipZ], 0.16, 0.09, 4, 'chitin', 0.45, 0.32);

      pod(hipX, hipY, hipZ, 0.30, 0.24, 0.26, 'void', false);

      const shX = hipX + lx * 0.95;
      const shY = hipY + ly * 0.45;
      const shZ = 2.95 * h;
      tube([hipX, hipY, hipZ], [hipX + lx * 0.35, hipY + ly * 0.18, 2.38 * h], [shX, shY, shZ], 0.25, 0.16, 4, 'bone', 0.72, 0.38);

      const headX = shX + lx * 0.65;
      const headY = shY + 0.06;
      const headZ = 3.72 * h;
      tube([shX, shY, shZ], [shX + lx * 0.22, shY, 3.45 * h], [headX, headY, headZ], 0.15, 0.07, 4, 'cartilage', 0.62, 0.42);
      pod(headX - lx * 0.12, headY, headZ - 0.18 * h, 0.20, 0.16, 0.28, 'chitin', true);
      tube([shX - 0.12 * f, shY, shZ - 0.06], [shX - 0.38 * f, shY + 0.08, shZ - 0.65 * h], [shX - 0.46 * f, shY + 0.12, shZ - 1.25 * h], 0.10, 0.035, 3, 'cartilage', 0.15, 0.25);
    } else if (statue.kind === 'ribArch') {
      const span = 1.02 * statue.asym;
      const apexZ = 2.95 * h;

      pod(-span, -0.08, 0.08, 0.36, 0.28, 0.36, 'chitin', false);
      pod(span * 0.92, 0.10, 0.08, 0.34, 0.28, 0.34, 'chitin', false);

      tube([-span, -0.06, -0.22], [-span * 1.18, -0.04, apexZ * 0.68], [-0.14 * f, 0.02, apexZ], 0.26, 0.11, 5, 'bone', 0.42, 0.34);
      tube([span * 0.92, 0.08, -0.22], [span * 1.12, 0.06, apexZ * 0.62], [0.24 * f, 0.0, apexZ * 0.92], 0.25, 0.10, 5, 'bone', 0.46, 0.32);
      tube([-span * 0.72, 0.12, 0.25 * h], [-span * 0.78, 0.12, apexZ * 0.46], [-0.36, 0.08, apexZ * 0.74], 0.14, 0.065, 4, 'cartilage', 0.5, 0.25);

      const bob = Math.sin(time * 1.8 + statue.phase) * 0.05;
      pod(0.04 * f, 0.02, apexZ * 0.68 + bob, 0.22, 0.18, 0.42, 'void', true);
    } else if (statue.kind === 'podTotem') {
      pod(0, 0, 0.12, 0.52, 0.36, 0.38, 'chitin', false);
      tube([0, 0, -0.24], [lx * 0.65, ly * 0.4, 1.45 * h], [lx * 0.35, -ly * 0.2, 2.85 * h], 0.28, 0.11, 5, 'bone', 0.38, 0.36);
      tube([lx * 0.32, ly * 0.18, 1.05 * h], [lx * 0.32 - 0.52 * f, 0.1, 1.65 * h], [lx * 0.32 - 0.74 * f, 0.14, 2.28 * h], 0.17, 0.075, 4, 'cartilage', 0.52, 0.30);

      for (let i = 0; i < statue.pods.length; i++) {
        const pd = statue.pods[i];
        pod(pd.x, pd.y, pd.z * h, pd.rx, pd.ry, pd.rz, pd.dark ? 'void' : 'bone', pd.aperture);
      }
    } else if (statue.kind === 'sailEffigy') {
      const topX = lx * 1.15;
      const topY = ly * 0.35;
      const topZ = 3.25 * h;

      tube([-0.18 * f, 0, -0.24], [topX * 0.45, topY * 0.4, topZ * 0.52], [topX, topY, topZ], 0.24, 0.09, 5, 'chitin', 0.30, 0.35);
      tube([0.36 * f, 0.14, -0.24], [0.16 * f, 0.08, 0.75 * h], [topX * 0.38, topY * 0.3, 1.48 * h], 0.16, 0.09, 4, 'bone', 0.45, 0.28);

      fin([topX * 0.22, topY * 0.2, 0.55 * h], [topX * 0.55, topY * 0.42, topZ * 0.58], [topX, topY, topZ], [topX * 0.22 + 0.92 * f, topY * 0.2 + 0.12, 0.95 * h], [topX * 0.55 + 1.24 * f, topY * 0.42 + 0.14, topZ * 0.66], [topX + 0.52 * f, topY + 0.06, topZ * 0.94], 4, 'membrane');
      tube([topX * 0.45, topY * 0.36, topZ * 0.48], [topX * 0.55 + 0.72 * f, topY * 0.42 + 0.10, topZ * 0.62], [topX + 0.52 * f, topY + 0.06, topZ * 0.94], 0.11, 0.05, 4, 'bone', 0.35, 0.22);
      fin([topX * 0.42, topY * 0.35, 1.35 * h], [topX * 0.72, topY * 0.6, topZ * 0.76], [topX, topY, topZ], [topX * 0.42 - 0.62 * f, topY * 0.35 - 0.08, 1.65 * h], [topX * 0.72 - 0.76 * f, topY * 0.6 - 0.08, topZ * 0.80], [topX - 0.24 * f, topY - 0.04, topZ * 0.96], 3, 'cartilage');
      pod(topX * 0.42, topY * 0.35, 1.45 * h, 0.22, 0.18, 0.26, 'void', true);
    } else {
      tube([-0.26 * f, -0.06, -0.26], [0.58 * f, 0.12, 1.48 * h], [-0.18 * f, 0.16, 2.75 * h], 0.28, 0.08, 5, 'bone', 0.48, 0.38);
      tube([0.34 * f, 0.12, -0.26], [-0.52 * f, -0.10, 1.24 * h], [-0.88 * f, -0.12, 2.18 * h], 0.24, 0.075, 5, 'chitin', 0.42, 0.40);
      tube([0.06 * f, -0.16, -0.26], [0.76 * f, -0.12, 0.82 * h], [1.04 * f, -0.04, 1.56 * h], 0.20, 0.065, 4, 'cartilage', 0.55, 0.34);
      pod(0.22 * f, 0.05, 0.88 * h, 0.30, 0.24, 0.18, 'void', false);
      pod(0.18 * f, 0.10, 1.66 * h, 0.24, 0.20, 0.16, 'chitinLight', true);
    }

    if (faces.length === 0) return;

    faces.sort((a, b) => b.depth - a.depth);

    ctx.save();
    if (corridorAlpha < 0.99) {
      ctx.globalAlpha = corridorAlpha;
    }

    ctx.lineJoin = 'round';
    for (let i = 0; i < faces.length; i++) {
      const face = faces[i];
      const pts = face.pts;
      ctx.beginPath();
      ctx.moveTo(pts[0].sx, pts[0].sy);
      for (let p = 1; p < pts.length; p++) {
        ctx.lineTo(pts[p].sx, pts[p].sy);
      }
      ctx.closePath();
      ctx.fillStyle = face.fill;
      ctx.fill();
      ctx.lineWidth = face.lineW;
      ctx.strokeStyle = face.edge;
      ctx.stroke();
    }

    // Maternal Vigil Monument hollow core visuals (Dormant / Active Singing / Locked Obsidian / Deflect / Cold / Attuned)
    if (statue.isVigil && statue.emerge > 0.35) {
      this._drawVigilCore(ctx, statue, camera, time, orbDist, sonarI, puzzle, effFogStart, effFogEnd);
    }

    // Bioluminescent carapace aperture pores on distant relics
    if (apertures.length > 0) {
      const gRgb = pal.glyphRgb;
      const poreBoost = clamp(0.45 + orbDist * 0.72 + sonarI * 1.15, 0.35, 1.75);
      for (let i = 0; i < apertures.length; i++) {
        const ap = apertures[i];
        const pulse = clamp((0.62 + 0.38 * Math.sin(time * 2.2 + ap.phase)) * statue.emerge * poreBoost, 0, 1.15);
        const glowR = ap.r * (2.6 + poreBoost * 0.8);
        const grad = ctx.createRadialGradient(ap.sx, ap.sy, 0, ap.sx, ap.sy, glowR);
        grad.addColorStop(0.0, `rgba(255, 250, 236, ${Math.min(1, pulse * 0.85).toFixed(3)})`);
        grad.addColorStop(0.32, `rgba(${gRgb[0]},${gRgb[1]},${gRgb[2]},${Math.min(1, pulse * 0.68).toFixed(3)})`);
        grad.addColorStop(1.0, `rgba(${gRgb[0]},${gRgb[1]},${gRgb[2]},0)`);

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(ap.sx, ap.sy, glowR, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  _drawVigilCore(ctx, statue, camera, time, orbDist, sonarI, puzzle, effFogStart, effFogEnd) {
    const bob = Math.sin(time * 1.4 + statue.phase) * 0.05;
    const coreP = camera.project(statue.x, statue.y, statue.groundZ + statue.coreHeight + bob);
    if (!coreP.visible) return;

    const fogMix = clamp((coreP.cz - effFogStart) / Math.max(1, effFogEnd - effFogStart), 0, 0.90);
    const vis = statue.emerge * (1 - fogMix * (statue.attuned ? 0.35 : 0.68 - sonarI * 0.5));
    if (vis <= 0.03) return;

    const baseR = clamp(0.28 * coreP.scale, 3.5, 28);
    const breath = 0.84 + 0.16 * Math.sin(time * 1.7 + statue.phase);

    const isOrdered = Boolean(puzzle && puzzle.isOrderedMode);
    const isLockedOrder = isOrdered && !statue.attuned && statue.vigilIndex > puzzle.activeOrderIndex;
    const isActiveOrder = isOrdered && !statue.attuned && statue.vigilIndex === puzzle.activeOrderIndex;

    if (statue.attuned || statue.attuneBlend > 0.02) {
      // Attuned: warm serene golden-ivory bloom
      const ab = clamp(statue.attuneBlend, 0.15, 1);
      const glowR = baseR * (3.6 + ab * 2.2) * breath;
      const g = ctx.createRadialGradient(coreP.sx, coreP.sy, 0, coreP.sx, coreP.sy, glowR);
      g.addColorStop(0.0, `rgba(255, 253, 240, ${(0.95 * ab * vis).toFixed(3)})`);
      g.addColorStop(0.28, `rgba(255, 220, 146, ${(0.72 * ab * vis).toFixed(3)})`);
      g.addColorStop(0.65, `rgba(244, 168, 96, ${(0.28 * ab * vis).toFixed(3)})`);
      g.addColorStop(1.0, 'rgba(244, 168, 96, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(coreP.sx, coreP.sy, glowR, 0, Math.PI * 2);
      ctx.fill();

      if (statue.attuneBurst > 0.02) {
        const prog = 1 - statue.attuneBurst;
        const ringR = baseR * (1.2 + prog * 6.4);
        ctx.strokeStyle = `rgba(255, 244, 206, ${(statue.attuneBurst * 0.85).toFixed(3)})`;
        ctx.lineWidth = 2.2 * statue.attuneBurst;
        ctx.beginPath();
        ctx.arc(coreP.sx, coreP.sy, ringR, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (isLockedOrder) {
      // Gen 3+ Locked Future Monument: silent cold obsidian void (zero ember glow)
      ctx.fillStyle = `rgba(4, 4, 10, ${(0.92 * vis).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(coreP.sx, coreP.sy, baseR * 0.72, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(74, 80, 102, ${(0.38 * vis).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.0, baseR * 0.12);
      ctx.beginPath();
      ctx.arc(coreP.sx, coreP.sy, baseR * 0.78, 0, Math.PI * 2);
      ctx.stroke();

      // Muted obsidian thud-ring if player tries pressing Space out of sequence
      if (statue.lockedFlash > 0.02) {
        const lf = statue.lockedFlash;
        const lR = baseR * (0.9 + (1 - lf) * 2.2);
        ctx.strokeStyle = `rgba(116, 122, 148, ${(lf * 0.72).toFixed(3)})`;
        ctx.lineWidth = 1.6 * lf;
        ctx.beginPath();
        ctx.arc(coreP.sx, coreP.sy, lR, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else {
      // Dormant (or Active Singing Monument in Gen 3+ Ordered Resonance!)
      const singPulse = isActiveOrder ? 0.65 + 0.35 * Math.sin(time * 3.1) : breath;
      const emberA = ((isActiveOrder ? 0.56 : 0.36) + 0.28 * singPulse + sonarI * 0.45) * vis;
      const haloR = baseR * ((isActiveOrder ? 2.9 : 2.2) + sonarI * 1.4);
      const g = ctx.createRadialGradient(coreP.sx, coreP.sy, baseR * 0.4, coreP.sx, coreP.sy, haloR);
      if (isActiveOrder) {
        g.addColorStop(0.0, `rgba(255, 224, 152, ${(emberA * 0.78).toFixed(3)})`);
        g.addColorStop(1.0, 'rgba(220, 134, 82, 0)');
      } else if (orbDist < 0.5) {
        g.addColorStop(0.0, `rgba(220, 118, 86, ${(emberA * 0.55).toFixed(3)})`);
        g.addColorStop(1.0, 'rgba(160, 62, 74, 0)');
      } else {
        g.addColorStop(0.0, `rgba(146, 174, 224, ${(emberA * 0.55).toFixed(3)})`);
        g.addColorStop(1.0, 'rgba(84, 110, 176, 0)');
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(coreP.sx, coreP.sy, haloR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = `rgba(6, 5, 14, ${(0.88 * vis).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(coreP.sx, coreP.sy, baseR * 0.72, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = isActiveOrder
        ? `rgba(255, 232, 168, ${Math.min(1, emberA * 1.1).toFixed(3)})`
        : orbDist < 0.5
          ? `rgba(244, 154, 104, ${(emberA * 0.92).toFixed(3)})`
          : `rgba(166, 198, 242, ${(emberA * 0.92).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.2, baseR * (isActiveOrder ? 0.20 : 0.16));
      ctx.beginPath();
      ctx.arc(coreP.sx, coreP.sy, baseR * 0.78, 0, Math.PI * 2);
      ctx.stroke();

      // Rhythmic slow harmonic calling ring on the active monument in Gen 3+ ordered mode
      if (isActiveOrder) {
        const wave = (time * 0.52) % 1;
        const callR = baseR * (0.9 + wave * 3.1);
        ctx.strokeStyle = `rgba(255, 234, 178, ${((1 - wave) * 0.58 * vis).toFixed(3)})`;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.arc(coreP.sx, coreP.sy, callR, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Close Orbit mistake feedback: blazing golden solar deflection shimmer
    if (statue.deflectFlash > 0.02) {
      const df = statue.deflectFlash;
      const prog = 1 - df;
      const dR = baseR * (1.4 + prog * 4.8);
      ctx.strokeStyle = `rgba(255, 194, 92, ${(df * 0.92).toFixed(3)})`;
      ctx.lineWidth = 2.6 * df;
      ctx.beginPath();
      ctx.arc(coreP.sx, coreP.sy, dR, -Math.PI * 0.85, -Math.PI * 0.15);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(coreP.sx, coreP.sy, dR * 0.72, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Far Orbit mistake feedback: faint pale-indigo hollow shiver ring
    if (statue.coldFlash > 0.02) {
      const cf = statue.coldFlash;
      const prog = 1 - cf;
      const cR = baseR * (1.1 + prog * 3.4);
      ctx.strokeStyle = `rgba(154, 186, 248, ${(cf * 0.85).toFixed(3)})`;
      ctx.lineWidth = 1.8 * cf;
      ctx.setLineDash([4, 5]);
      ctx.beginPath();
      ctx.arc(coreP.sx, coreP.sy, cR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
}
