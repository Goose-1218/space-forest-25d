/**
 * Generational world-shift & orbital discovery state machine (Milestone 3).
 * Generates a brand-new seeded geology, biome palette, orbital distance from the
 * sunset Mother Star, and distant scenic NPC anchor on every encounter, driving
 * an eased radial-wave transition with zero-pop commits and zero leaks.
 */

import { BIOME_PRESETS } from './config.js';
import { sampleWorldHeight } from './terrain.js';

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smootherstep(t) {
  const x = clamp(t, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
}

const LOVELINESS_STAGES = [0.0, 0.22, 0.45, 0.68, 0.86, 1.0];

export function getLovelinessForGeneration(generation) {
  const idx = clamp(Math.floor(generation) - 1, 0, LOVELINESS_STAGES.length - 1);
  return LOVELINESS_STAGES[idx];
}

export function createRng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildPermTable(rng) {
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = p[i];
    p[i] = p[j];
    p[j] = tmp;
  }
  const perm = new Uint8Array(512);
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  return perm;
}

function pickNpcAnchor(generation, rng, avoidPoints, terrainCfg, worldSpec) {
  // Gen 1 opens with the veiled sentinel perched on a distant ahead-right ridge
  if (generation === 1) {
    return { x: 10.6, y: -11.4 };
  }

  const candidates = [];
  const corners = [
    [-12.6, -11.8],
    [12.4, -11.6],
    [-12.4, 11.2],
    [12.2, 11.0],
    [-12.0, -2.4],
    [12.0, -2.2],
    [-2.2, -12.8],
    [2.6, 12.2],
  ];
  for (let i = 0; i < corners.length; i++) {
    candidates.push({
      x: clamp(corners[i][0] + (rng() - 0.5) * 2.2, -14.2, 14.2),
      y: clamp(corners[i][1] + (rng() - 0.5) * 2.2, -14.2, 14.2),
    });
  }
  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2 + rng() * 0.35;
    const rad = 10.0 + rng() * 4.2;
    candidates.push({
      x: clamp(Math.cos(angle) * rad, -14.2, 14.2),
      y: clamp(Math.sin(angle) * rad, -14.2, 14.2),
    });
  }

  const minClearance = 14.5;
  let best = null;
  let bestScore = -Infinity;
  let fallback = candidates[0];
  let fallbackMinDist = -Infinity;

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    let minDist = Infinity;
    for (let j = 0; j < avoidPoints.length; j++) {
      const a = avoidPoints[j];
      if (!a) continue;
      const d = Math.hypot(c.x - a.x, c.y - a.y);
      if (d < minDist) minDist = d;
    }

    if (minDist > fallbackMinDist) {
      fallbackMinDist = minDist;
      fallback = c;
    }

    if (minDist >= minClearance) {
      const elev = sampleWorldHeight(c.x, c.y, terrainCfg, worldSpec);
      const edgeBonus = Math.hypot(c.x, c.y) * 0.14;
      const score = elev * 1.2 + edgeBonus + minDist * 0.08;
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
  }

  return best || fallback;
}

export function createWorldSpec(
  generation,
  seed,
  prevBiomeIndex,
  prevOrbitalDistance,
  prevStarAzimuth,
  avoidPoints,
  terrainCfg
) {
  const normalizedSeed = (seed >>> 0) & 0xffffff;
  const rng = createRng((normalizedSeed ^ Math.imul(generation, 0x9e3779b1)) >>> 0);

  let biomeIndex;
  if (generation === 1) {
    biomeIndex = 0;
  } else {
    biomeIndex = Math.floor(rng() * (BIOME_PRESETS.length - 1));
    if (biomeIndex >= prevBiomeIndex) biomeIndex += 1;
  }

  // Stark orbital separation: alternate cleanly between unmistakable Close Orbit (0.08-0.26)
  // and unmistakable Far Orbit (0.74-0.94), with every 5th generation triggering Perigee Eclipse (0.05).
  const isPerigeeEclipse = generation % 5 === 0;
  let orbitalDistance;
  let orbitDirection;
  if (isPerigeeEclipse) {
    orbitalDistance = 0.05;
    orbitDirection = 'Perigee Eclipse';
  } else if (generation === 1) {
    orbitalDistance = 0.14;
    orbitDirection = 'Approaching';
  } else if (prevOrbitalDistance < 0.5) {
    orbitalDistance = clamp(0.74 + rng() * 0.20, 0.74, 0.94);
    orbitDirection = 'Receding';
  } else {
    orbitalDistance = clamp(0.08 + rng() * 0.18, 0.08, 0.26);
    orbitDirection = 'Approaching';
  }

  // Gen 1 frames the sunset eye dead-ahead (0.10 rad); shifts drift gently across the sky
  const starAzimuth =
    generation === 1 ? 0.10 : prevStarAzimuth + (rng() - 0.5) * 0.85;

  const preset = BIOME_PRESETS[biomeIndex];
  const g = preset.geology;
  const perm = buildPermTable(rng);

  const spec = {
    generation,
    seed: normalizedSeed,
    seedHex: `#${normalizedSeed.toString(16).toUpperCase().padStart(6, '0')}`,
    biomeIndex,
    biomeName: preset.name,
    orbitalDistance,
    orbitDirection,
    isPerigeeEclipse,
    starAzimuth,
    perm,
    geology: {
      offX: (rng() - 0.5) * 80,
      offY: (rng() - 0.5) * 80,
      warpOffX: (rng() - 0.5) * 80,
      warpOffY: (rng() - 0.5) * 80,
      fbmWeight: g.fbmWeight * (0.9 + rng() * 0.2),
      ridgedWeight: g.ridgedWeight * (0.9 + rng() * 0.22),
      terraceStrength: clamp(g.terraceStrength + (rng() - 0.5) * 0.12, 0, 0.72),
      terraceLevels: g.terraceLevels + (rng() - 0.5) * 0.7,
      warpStrength: g.warpStrength * (0.88 + rng() * 0.24),
      baseScale: g.baseScale * (0.94 + rng() * 0.12),
      basinFloor: g.basinFloor + (rng() - 0.5) * 0.08,
    },
    palette: preset.palette,
    npcAnchor: { x: 6.8, y: -7.2 },
  };

  spec.npcAnchor = pickNpcAnchor(generation, rng, avoidPoints || [], terrainCfg, spec);
  return spec;
}

export class WorldState {
  constructor(morphCfg, terrainCfg) {
    this.duration = morphCfg.duration;
    this.waveBandwidth = morphCfg.waveBandwidth;
    this.maxDiagonal = morphCfg.maxDiagonal;
    this.initialSeed = morphCfg.initialSeed;

    this.generation = 1;
    this.currentWorld = createWorldSpec(1, this.initialSeed, -1, 0.14, 0.10, [], terrainCfg);
    this.nextWorld = null;
    this.manualOrbitalOverride = null;
    this.constellations = [];

    this.originX = this.currentWorld.npcAnchor.x;
    this.originY = this.currentWorld.npcAnchor.y;

    this.rawProgress = 0;
    this.morphT = 0;
    this.waveFront = 0;
    this.waveIntensity = 0;

    this.isMorphing = false;
    this.contactPulse = 0;

    // Session-only Mother Star loveliness progression (0.0 terrifying -> 1.0 lovely; resets on reload)
    this.loveliness = 0.0;
    this.prevLoveliness = 0.0;
    this.targetLoveliness = 0.0;
    this.eyeBloomPulse = 0.0;
    this.eyeRippleProgress = 0.0;
    this.lovelinessControlledByCutscene = false;
    this.morphStartDelay = 0.0;

    this.dirtyTerrain = false;
    this.justStartedShift = false;
    this.justCommittedShift = false;
  }

  getLoveliness() {
    return clamp(this.loveliness, 0, 1);
  }

  /**
   * Returns active orbital distance in [0, 1] (0 = close blazing inner orbit,
   * 1 = distant twilight outer orbit), respecting any live D-panel override.
   */
  getOrbitalDistance() {
    if (this.manualOrbitalOverride !== null) {
      return this.manualOrbitalOverride;
    }
    const a = this.currentWorld.orbitalDistance;
    if (!this.isMorphing || !this.nextWorld) return a;
    return lerp(a, this.nextWorld.orbitalDistance, this.morphT);
  }

  setManualOrbitalDistance(v) {
    this.manualOrbitalOverride = clamp(v, 0, 1);
  }

  getStarAzimuth() {
    const a = this.currentWorld.starAzimuth;
    if (!this.isMorphing || !this.nextWorld) return a;
    return lerp(a, this.nextWorld.starAzimuth, this.morphT);
  }

  getAuValue() {
    return 0.13 + this.getOrbitalDistance() * 1.87;
  }

  getAuString() {
    return `${this.getAuValue().toFixed(2)} AU`;
  }

  isPerigeeEclipse() {
    if (this.manualOrbitalOverride !== null && this.manualOrbitalOverride >= 0.5) {
      return false;
    }
    const active = this.isMorphing && this.nextWorld ? this.nextWorld : this.currentWorld;
    return Boolean(active && active.isPerigeeEclipse);
  }

  /**
   * Permanently etches a minimal 3-star Orbital Memory Constellation derived from the
   * conquered generation's Vigil Monument triangle geometry into the sky dome.
   */
  recordConstellation(statues) {
    const world = this.currentWorld;
    if (!world) return;
    const idx = this.constellations.length;
    const baseTheta = idx * 2.399963 + 0.42;
    const basePhi = 0.35 + (idx % 4) * 0.095;

    const vigils = [];
    if (statues) {
      for (let i = 0; i < statues.length; i++) {
        if (statues[i].isVigil) vigils.push(statues[i]);
      }
    }

    let points;
    if (vigils.length >= 3) {
      const mx = (vigils[0].x + vigils[1].x + vigils[2].x) / 3;
      const my = (vigils[0].y + vigils[1].y + vigils[2].y) / 3;
      let maxD = 1;
      for (let i = 0; i < 3; i++) {
        const d = Math.hypot(vigils[i].x - mx, vigils[i].y - my);
        if (d > maxD) maxD = d;
      }
      points = [];
      for (let i = 0; i < 3; i++) {
        const nx = (vigils[i].x - mx) / maxD;
        const ny = (vigils[i].y - my) / maxD;
        points.push([nx * 0.11, ny * 0.055]);
      }
    } else {
      const rng = createRng(world.seed ^ 0x51a7);
      points = [
        [-0.08 + rng() * 0.03, -0.03 + rng() * 0.02],
        [0.07 + rng() * 0.03, -0.02 + rng() * 0.02],
        [0.0 + (rng() - 0.5) * 0.05, 0.045 + rng() * 0.02],
      ];
    }

    this.constellations.push({
      generation: world.generation,
      seed: world.seed,
      baseTheta,
      basePhi,
      points,
      isCloseOrbit: world.orbitalDistance < 0.5,
      isPerigee: Boolean(world.isPerigeeEclipse),
    });

    if (this.constellations.length > 16) {
      this.constellations.shift();
    }
  }

  getOrbitDirectionLabel() {
    if (this.manualOrbitalOverride !== null) return 'Manual';
    const active = this.isMorphing && this.nextWorld ? this.nextWorld : this.currentWorld;
    return active.orbitDirection;
  }

  getOrbitTelemetry() {
    return `${this.getAuString()} · ${this.getOrbitDirectionLabel()}`;
  }

  triggerNewShift(originX, originY, playerPos, terrainCfg, options = {}) {
    if (this.isMorphing) return false;

    const nextGen = this.generation + 1;
    const nextSeed =
      (Math.imul(this.currentWorld.seed ^ 0x45d9f3b, 1664525) +
        1013904223 +
        Math.imul(nextGen, 0x27d4eb2d)) >>>
      0;

    const avoid = [
      { x: originX, y: originY },
      playerPos || { x: 0, y: 0 },
    ];

    const startOrbital = this.getOrbitalDistance();
    // Bake manual override into currentWorld before morphing so transition starts smoothly
    if (this.manualOrbitalOverride !== null) {
      this.currentWorld.orbitalDistance = this.manualOrbitalOverride;
      this.manualOrbitalOverride = null;
    }

    this.nextWorld = createWorldSpec(
      nextGen,
      nextSeed,
      this.currentWorld.biomeIndex,
      startOrbital,
      this.currentWorld.starAzimuth,
      avoid,
      terrainCfg
    );

    const withCutscene = Boolean(options && options.withCutscene);
    this.prevLoveliness = this.loveliness;
    this.targetLoveliness = getLovelinessForGeneration(nextGen);
    this.lovelinessControlledByCutscene = withCutscene;
    this.morphStartDelay = withCutscene ? 0.35 : 0.0;
    this.eyeBloomPulse = 0.0;
    this.eyeRippleProgress = 0.0;

    this.originX = originX;
    this.originY = originY;
    this.rawProgress = 0;
    this.morphT = 0;
    this.waveFront = 0;
    this.waveIntensity = 0;
    this.isMorphing = true;
    this.contactPulse = 1.0;

    this.justStartedShift = true;
    this.justCommittedShift = false;
    this.dirtyTerrain = true;
    return true;
  }

  reset(terrainCfg) {
    this.generation = 1;
    this.currentWorld = createWorldSpec(1, this.initialSeed, -1, 0.14, 0.10, [], terrainCfg);
    this.nextWorld = null;
    this.manualOrbitalOverride = null;
    this.constellations = [];
    this.originX = this.currentWorld.npcAnchor.x;
    this.originY = this.currentWorld.npcAnchor.y;

    this.rawProgress = 0;
    this.morphT = 0;
    this.waveFront = 0;
    this.waveIntensity = 0;
    this.isMorphing = false;
    this.contactPulse = 0;

    // Session-only Mother Star loveliness progression (0.0 terrifying -> 1.0 lovely; resets on reload)
    this.loveliness = 0.0;
    this.prevLoveliness = 0.0;
    this.targetLoveliness = 0.0;
    this.eyeBloomPulse = 0.0;
    this.eyeRippleProgress = 0.0;
    this.lovelinessControlledByCutscene = false;
    this.morphStartDelay = 0.0;

    this.dirtyTerrain = false;
    this.justStartedShift = false;
    this.justCommittedShift = false;
  }

  _commitShift() {
    this.currentWorld = this.nextWorld;
    this.nextWorld = null;
    this.generation = this.currentWorld.generation;

    this.rawProgress = 0;
    this.morphT = 0;
    this.waveFront = 0;
    this.waveIntensity = 0;
    this.isMorphing = false;
    this.morphStartDelay = 0.0;

    if (!this.lovelinessControlledByCutscene) {
      this.loveliness = this.targetLoveliness;
      this.prevLoveliness = this.targetLoveliness;
      this.eyeBloomPulse = 0.0;
      this.eyeRippleProgress = 0.0;
    }

    this.dirtyTerrain = false;
    this.justCommittedShift = true;
  }

  update(dt) {
    if (this.contactPulse > 0) {
      this.contactPulse = Math.max(0, this.contactPulse - dt * 0.9);
    }

    if (!this.isMorphing) return;

    if (this.morphStartDelay > 0) {
      this.morphStartDelay = Math.max(0, this.morphStartDelay - dt);
      return;
    }

    const dur = Math.max(0.4, this.duration);
    this.rawProgress = clamp(this.rawProgress + dt / dur, 0, 1);
    this.morphT = smootherstep(this.rawProgress);
    this.waveFront = this.rawProgress * (this.maxDiagonal + this.waveBandwidth);
    this.waveIntensity = Math.sin(this.rawProgress * Math.PI);
    this.dirtyTerrain = true;

    if (!this.lovelinessControlledByCutscene) {
      this.loveliness = lerp(this.prevLoveliness, this.targetLoveliness, this.morphT);
    }

    if (this.rawProgress >= 1) {
      this._commitShift();
    }
  }

  getLocalMorphByDist(dist) {
    if (!this.isMorphing || this.rawProgress <= 0) return 0;
    if (this.rawProgress >= 1) return 1;
    const u = clamp((this.waveFront - dist) / this.waveBandwidth, 0, 1);
    return smootherstep(u);
  }

  getLocalMorph(x, y) {
    if (!this.isMorphing || this.rawProgress <= 0) return 0;
    if (this.rawProgress >= 1) return 1;
    const dist = Math.hypot(x - this.originX, y - this.originY);
    return this.getLocalMorphByDist(dist);
  }

  getRippleGlowByDist(dist) {
    if (!this.isMorphing || this.rawProgress <= 0.001 || this.rawProgress >= 0.999) return 0;
    const u = clamp((this.waveFront - dist) / this.waveBandwidth, 0, 1);
    if (u <= 0 || u >= 1) return 0;
    return Math.sin(u * Math.PI);
  }
}
