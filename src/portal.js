/**
 * Realistic & Terrifyingly Motherly 360° Sunset Eye-Shaped Mother Star Sky Dome (Milestone 4):
 *  - Projects Mother Star, revolving dust rings, dust motes, and starfield through exact
 *    camera (R, U, F) basis so the sky locks rigidly to 3D ridges when steering 360°.
 *  - 7-stop Mie/Rayleigh sunset horizon scattering + wide solar aureole + atmospheric dust band.
 *  - Soft limb-darkened organic hooded eye (zero hard geometric border), 5 solar coronal
 *    prominence loops, 3 differentially rotating asymmetric plasma layers, and volumetric
 *    upper-brow & lower-mist dust veil clouds draping across the star.
 *  - Uncanny Maternal Gaze Tracking: when `puzzle.isOrbWatched` is true, subtly shifts iris
 *    and eclipse-dark vertical pupil toward the orb, narrowing with an organic heartbeat pulse
 *    in Close Orbit glare or gently dilating with a longing amber rim in Far Orbit.
 */

const DEG_TO_RAD = Math.PI / 180;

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

function mixRgbInto(a, b, t, out) {
  out[0] = Math.round(a[0] + (b[0] - a[0]) * t);
  out[1] = Math.round(a[1] + (b[1] - a[1]) * t);
  out[2] = Math.round(a[2] + (b[2] - a[2]) * t);
  return out;
}

function rgbStr(rgb, alpha = 1) {
  if (alpha >= 0.999) return `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha.toFixed(3)})`;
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

// 7-stop realistic Mie/Rayleigh sunset scattering palettes
const SKY_CLOSE_FACING = [
  [11, 10, 28],   // bruised indigo-plum zenith
  [44, 21, 52],   // upper dusty violet
  [112, 48, 68],  // hazy dusty rose-mauve
  [182, 78, 70],  // dust-choked crimson-terracotta
  [238, 138, 82], // molten hazy amber
  [250, 180, 118],// luminous apricot horizon lip
  [92, 50, 62],   // dusky plum-rust haze below horizon
];

const SKY_FAR_FACING = [
  [3, 5, 14],     // deep starlit indigo-black abyss
  [8, 10, 26],    // cold cosmic midnight
  [18, 14, 34],   // dark slate plum
  [38, 24, 46],   // dim dusty violet
  [58, 34, 52],   // hushed ember-dusk horizon
  [72, 42, 56],   // muted twilight rim
  [14, 12, 26],   // dark valley mist below
];

const SKY_ANTI_SOLAR = [
  [4, 6, 16],
  [10, 12, 28],
  [22, 20, 40],
  [38, 30, 52],
  [50, 38, 60],
  [44, 34, 54],
  [16, 16, 32],
];

// Softened transcendent sky palettes blended smoothly with `loveliness` (preserving Close vs. Far contrast)
const SKY_LOVELY_CLOSE = [
  [24, 18, 48],   // luminous dusk-indigo zenith
  [74, 40, 84],   // soft violet-rose
  [156, 86, 114], // warm blush rose
  [218, 128, 118],// tender coral-apricot
  [250, 174, 124],// radiant peach-gold
  [255, 212, 158],// champagne sunset horizon
  [108, 72, 92],  // dusky rose-plum haze below
];

const SKY_LOVELY_FAR = [
  [5, 8, 22],     // velvety sapphire-indigo abyss
  [12, 16, 40],   // deep starry cosmos
  [26, 24, 56],   // muted twilight violet
  [52, 38, 72],   // dusk lilac
  [78, 52, 80],   // soft mauve-rose
  [96, 68, 92],   // pearlescent twilight rim
  [20, 18, 38],   // dark valley mist below
];

// Reusable color constants for zero-allocation loveliness blending
const COL_RIFT_DREAD = [82, 20, 44];
const COL_RIFT_LOVELY = [192, 152, 226];
const COL_FIL_A_DREAD = [255, 214, 134];
const COL_FIL_A_LOVELY = [255, 238, 188];
const COL_FIL_B_DREAD = [232, 114, 90];
const COL_FIL_B_LOVELY = [252, 174, 176];
const COL_FIL_C_DREAD = [176, 62, 92];
const COL_FIL_C_LOVELY = [212, 178, 244];
const COL_COLL_DREAD = [255, 236, 178];
const COL_COLL_LOVELY = [255, 248, 226];
const COL_IRIS_DREAD = [
  [255, 244, 198],
  [252, 186, 94],
  [216, 86, 68],
  [128, 42, 72],
  [40, 14, 42],
];
const COL_IRIS_LOVELY = [
  [255, 252, 240],
  [255, 222, 166],
  [248, 166, 174],
  [196, 154, 226],
  [102, 82, 158],
];
const COL_PERIGEE_DREAD = [
  [255, 224, 146],
  [240, 114, 62],
  [154, 34, 58],
  [28, 8, 28],
];
const COL_PERIGEE_LOVELY = [
  [255, 250, 236],
  [255, 214, 176],
  [222, 148, 192],
  [68, 48, 112],
];
const COL_PUPIL_DREAD = [
  [3, 2, 8],
  [12, 5, 22],
  [36, 11, 36],
];
const COL_PUPIL_LOVELY = [
  [13, 17, 48],
  [31, 27, 76],
  [77, 53, 114],
];

export class PortalBackdrop {
  constructor(atmosphereCfg) {
    this._stars = [];
    this._dustMotes = [];
    this._rifts = [];
    this._filaments = [];
    this._collarette = [];
    this._prominences = [];
    this._upperBrowClouds = [];
    this._lowerMistClouds = [];
    this._shafts = [];
    this._dustRings = [];
    this._lovelyMotes = [];

    this._poleSpin = 0;
    this._orbitDrift = 0;

    // Uncanny maternal gaze tracking & organic heartbeat state
    this._gazeLock = 0;
    this._gazeX = 0;
    this._gazeY = 0.10;
    this._heartbeatPhase = 0;
    this._heartbeatPulse = 0;
    this._lastOrbDist = 0.14;
    this._lastIsPerigee = false;

    // Cached Mother Star celestial pole & tangent basis (E1, E2, P)
    this._px = 0;
    this._py = -1;
    this._pz = 0.25;
    this._e1x = 1;
    this._e1y = 0;
    this._e1z = 0;
    this._e2x = 0;
    this._e2y = 0.25;
    this._e2z = 0.96;

    // Reusable scratch structs
    this._proj = { cx: 0, cy: 0, cz: 0, sx: 0, sy: 0, scale: 0, visible: false };
    this._orbProj = { cx: 0, cy: 0, cz: 0, sx: 0, sy: 0, scale: 0, visible: false };
    this._horizProj = { cx: 0, cy: 0, cz: 0, sx: 0, sy: 0, scale: 0, visible: false };
    this._ptScratch = { cx: 0, cy: 0, cz: 0, sx: 0, sy: 0, scale: 0, visible: false };
    this._constPts = [
      { cx: 0, cy: 0, cz: 0, sx: 0, sy: 0, scale: 0, visible: false },
      { cx: 0, cy: 0, cz: 0, sx: 0, sy: 0, scale: 0, visible: false },
      { cx: 0, cy: 0, cz: 0, sx: 0, sy: 0, scale: 0, visible: false },
    ];
    this._tmpRgbA = [0, 0, 0];
    this._tmpRgbB = [0, 0, 0];
    this._tmpRgbC = [0, 0, 0];
    this._tmpRgbD = [0, 0, 0];
    this._tmpRgbE = [0, 0, 0];

    this._init(atmosphereCfg);
  }

  _init(atmosphereCfg) {
    const rng = createRng(482917);

    // 145 spherical stars revolving around the Mother Star pole
    for (let i = 0; i < atmosphereCfg.starCount; i++) {
      const cosPhi = lerp(Math.cos(0.26), -0.95, rng());
      const phi = Math.acos(clamp(cosPhi, -1, 1));
      const roll = rng();
      const rgb =
        roll < 0.45
          ? [255, 232, 202]
          : roll < 0.78
            ? [218, 230, 252]
            : [252, 188, 170];
      this._stars.push({
        theta: rng() * Math.PI * 2,
        phi,
        speedMul: 0.75 + rng() * 0.5,
        radius: 0.55 + rng() * 1.4,
        baseAlpha: 0.26 + rng() * 0.62,
        twinkleFreq: 0.7 + rng() * 2.1,
        phase: rng() * Math.PI * 2,
        rgb,
      });
    }

    // 52 cosmic dust stream motes visibly orbiting P_star
    for (let i = 0; i < atmosphereCfg.dustMoteCount; i++) {
      this._dustMotes.push({
        theta: rng() * Math.PI * 2,
        phi: 0.24 + rng() * 0.56,
        angSpeed: (0.08 + rng() * 0.14) * (rng() > 0.2 ? 1 : -0.6),
        radius: 0.9 + rng() * 2.0,
        alpha: 0.16 + rng() * 0.34,
        phase: rng() * Math.PI * 2,
        gold: rng() > 0.44,
      });
    }

    // 3 faint concentric spherical dust arcs revolving around P_star
    this._dustRings = [
      { phi: 0.27, speed: 0.075, width: 1.3, alpha: 0.18, segs: [[0.0, 1.7], [2.5, 4.0], [4.9, 5.9]], gold: true },
      { phi: 0.43, speed: -0.05, width: 1.1, alpha: 0.13, segs: [[0.5, 2.4], [3.3, 5.2]], gold: false },
      { phi: 0.61, speed: 0.034, width: 0.9, alpha: 0.09, segs: [[0.2, 1.5], [2.3, 3.8], [4.6, 5.7]], gold: true },
    ];

    // Layer 1 of living iris: 16 deep dark-crimson convective rifts (asymmetric, organic)
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + (rng() - 0.5) * 0.38;
      this._rifts.push({
        angle: a,
        curve: (rng() - 0.5) * 0.85,
        rStart: 0.22 + rng() * 0.18,
        rEnd: 0.78 + rng() * 0.28,
        width: 5.5 + rng() * 7.5,
        alpha: 0.14 + rng() * 0.18,
        phase: rng() * Math.PI * 2,
        speed: 0.42 + rng() * 0.32,
      });
    }

    // Layer 2 of living iris: 28 variably spaced fibrous solar plasma bands (non-uniform!)
    for (let i = 0; i < 28; i++) {
      // Cluster slightly denser toward the horizontal flanks of the iris
      let a = rng() * Math.PI * 2;
      if (i % 3 === 0) {
        a = (rng() > 0.5 ? 0 : Math.PI) + (rng() - 0.5) * 1.15;
      }
      this._filaments.push({
        angle: a,
        curve: (rng() - 0.5) * 0.72,
        rStart: 0.16 + rng() * 0.16,
        rEnd: 0.68 + rng() * 0.34,
        width: 1.1 + rng() * 2.8,
        alpha: 0.14 + rng() * 0.24,
        phase: rng() * Math.PI * 2,
        speed: 0.65 + rng() * 0.45,
        tone: rng(),
      });
    }

    // Layer 3 of living iris: 14 incandescent pale-gold collarette wisps hugging the pupil
    for (let i = 0; i < 14; i++) {
      this._collarette.push({
        angle: (i / 14) * Math.PI * 2 + (rng() - 0.5) * 0.28,
        curve: (rng() - 0.5) * 0.95,
        rStart: 0.11 + rng() * 0.08,
        rEnd: 0.38 + rng() * 0.22,
        width: 0.9 + rng() * 1.6,
        alpha: 0.22 + rng() * 0.26,
        phase: rng() * Math.PI * 2,
        speed: -0.55 - rng() * 0.35,
      });
    }

    // 5 delicate arched solar coronal prominence loops lifting off upper/lower limbs
    this._prominences = [
      { side: -1, u0: -0.58, u1: -0.14, lift: 0.42, phase: 0.4, alpha: 0.28 },
      { side: -1, u0: 0.08, u1: 0.54, lift: 0.36, phase: 2.1, alpha: 0.24 },
      { side: -1, u0: -0.26, u1: 0.22, lift: 0.28, phase: 4.3, alpha: 0.20 },
      { side: 1, u0: -0.48, u1: -0.02, lift: 0.32, phase: 1.2, alpha: 0.22 },
      { side: 1, u0: 0.12, u1: 0.60, lift: 0.38, phase: 3.7, alpha: 0.25 },
    ];

    // Upper cosmic brow veil clouds draping heavily across the top arc of the eye
    this._upperBrowClouds = [
      { ox: -0.82, oy: -0.56, rx: 0.64, ry: 0.34, drift: 0.11, phase: 0.2, dark: 0.86 },
      { ox: -0.36, oy: -0.78, rx: 0.72, ry: 0.36, drift: 0.08, phase: 1.5, dark: 0.90 },
      { ox: 0.14, oy: -0.84, rx: 0.76, ry: 0.38, drift: 0.09, phase: 2.9, dark: 0.92 },
      { ox: 0.62, oy: -0.66, rx: 0.66, ry: 0.34, drift: 0.12, phase: 4.1, dark: 0.86 },
      { ox: -0.08, oy: -0.56, rx: 0.58, ry: 0.24, drift: 0.14, phase: 5.2, dark: 0.72 },
      { ox: 0.92, oy: -0.34, rx: 0.52, ry: 0.26, drift: 0.10, phase: 0.9, dark: 0.78 },
    ];

    // Lower horizon mist veil wisps softening the bottom rim into sunset haze
    this._lowerMistClouds = [
      { ox: -0.78, oy: 0.56, rx: 0.70, ry: 0.30, drift: -0.09, phase: 0.8, warm: 0.65 },
      { ox: -0.22, oy: 0.74, rx: 0.82, ry: 0.34, drift: -0.07, phase: 2.3, warm: 0.78 },
      { ox: 0.32, oy: 0.72, rx: 0.78, ry: 0.32, drift: -0.08, phase: 3.8, warm: 0.74 },
      { ox: 0.80, oy: 0.48, rx: 0.62, ry: 0.28, drift: -0.10, phase: 5.1, warm: 0.62 },
      { ox: 0.04, oy: 0.54, rx: 0.68, ry: 0.22, drift: -0.11, phase: 1.6, warm: 0.55 },
    ];

    // 8 soft dusk crepuscular shafts
    for (let i = 0; i < 8; i++) {
      this._shafts.push({
        baseAngle: (i / 8) * Math.PI * 2 + (rng() - 0.5) * 0.25,
        halfSpread: 0.055 + rng() * 0.085,
        lengthMul: 2.4 + rng() * 1.7,
        alpha: 0.028 + rng() * 0.028,
        phase: rng() * Math.PI * 2,
      });
    }

    // 36 pre-allocated celestial starlight motes / luminous tears streaming softly from the lovely eye
    for (let i = 0; i < 36; i++) {
      const upward = i % 3 === 0;
      const side = i % 2 === 0 ? -1 : 1;
      this._lovelyMotes.push({
        side,
        upward,
        originU: side * (0.18 + rng() * 0.88),
        originV: upward ? -(0.35 + rng() * 0.65) : 0.22 + rng() * 0.58,
        driftCycle: rng(),
        speed: 0.14 + rng() * 0.16,
        swayAmp: 0.05 + rng() * 0.09,
        swayFreq: 1.1 + rng() * 1.4,
        phase: rng() * Math.PI * 2,
        radius: 1.2 + rng() * 2.1,
        alpha: 0.34 + rng() * 0.48,
        tintRoll: rng(),
      });
    }
  }

  _updateCelestialBasis(worldState) {
    const orbDist = worldState.getOrbitalDistance();
    const isPerigee = worldState.isPerigeeEclipse();
    this._lastOrbDist = orbDist;
    this._lastIsPerigee = isPerigee;
    const az = worldState.getStarAzimuth() + this._orbitDrift;
    // Close Orbit hangs oppressive and huge right above the horizon; Perigee looms slightly higher;
    // Far Orbit sits low & distant in cold indigo-black twilight
    const el = isPerigee ? 0.27 : lerp(0.24, 0.20, orbDist);

    const cosEl = Math.cos(el);
    const px = Math.sin(az) * cosEl;
    const py = -Math.cos(az) * cosEl;
    const pz = Math.sin(el);

    this._px = px;
    this._py = py;
    this._pz = pz;

    let e1x = -py;
    let e1y = px;
    const e1Len = Math.hypot(e1x, e1y) || 1;
    e1x /= e1Len;
    e1y /= e1Len;
    this._e1x = e1x;
    this._e1y = e1y;
    this._e1z = 0;

    this._e2x = -pz * e1y;
    this._e2y = pz * e1x;
    this._e2z = px * e1y - py * e1x;
  }

  reset(worldState) {
    this._orbitDrift = 0;
    this._gazeLock = 0;
    this._gazeX = 0;
    this._gazeY = 0.10;
    this._heartbeatPhase = 0;
    this._heartbeatPulse = 0;
    this._updateCelestialBasis(worldState);
  }

  update(dt, worldState, puzzle, camera, player) {
    const orbDist = worldState.getOrbitalDistance();
    const isPerigee = worldState.isPerigeeEclipse();
    const waveBoost = worldState.isMorphing ? worldState.waveIntensity : 0;

    const revSpeed = lerp(0.095, 0.042, orbDist) + waveBoost * 0.14 + (isPerigee ? 0.04 : 0);
    this._poleSpin += dt * revSpeed;
    // Gen 5 Perigee Eclipse drifts 3.5x faster so narrow shadow corridors sweep noticeably across stone
    const driftMul = isPerigee ? 3.5 : 1.0;
    this._orbitDrift += dt * lerp(0.007, 0.0025, orbDist) * driftMul;

    for (let i = 0; i < this._dustMotes.length; i++) {
      const m = this._dustMotes[i];
      m.theta += m.angSpeed * dt * (1.15 - orbDist * 0.42 + waveBoost * 1.1);
    }

    const bloomBoost = worldState.eyeBloomPulse ? 1 + worldState.eyeBloomPulse * 1.6 : 1;
    for (let i = 0; i < this._lovelyMotes.length; i++) {
      const lm = this._lovelyMotes[i];
      lm.driftCycle = (lm.driftCycle + dt * lm.speed * bloomBoost) % 1;
    }

    this._updateCelestialBasis(worldState);

    // Uncanny maternal gaze tracking & organic double-thump heartbeat pulse
    const watched = puzzle ? puzzle.isOrbWatched : false;
    const exposure = puzzle ? puzzle.exposureBlend : 0;
    const lockTarget = watched ? 1.0 : 0.0;
    this._gazeLock += (lockTarget - this._gazeLock) * (1 - Math.exp(-(watched ? 2.4 : 1.5) * dt));

    let targetGX = 0;
    let targetGY = 0.10; // slight solemn downward resting gaze
    if (watched && camera && player && camera.width > 1) {
      const sp = camera.projectDirectionInto(this._px, this._py, this._pz, this._proj);
      const op = camera.projectInto(player.x, player.y, player.z, this._orbProj);
      if (sp.visible && op.visible) {
        targetGX = clamp((op.sx - sp.sx) / (camera.width * 0.55), -1, 1);
        targetGY = clamp((op.sy - sp.sy) / (camera.height * 0.62), -0.35, 1);
      } else {
        targetGY = 0.45;
      }
    }

    const gazeFollow = 1 - Math.exp(-(watched ? 2.3 : 1.1) * dt);
    this._gazeX += (targetGX - this._gazeX) * gazeFollow;
    this._gazeY += (targetGY - this._gazeY) * gazeFollow;

    // Organic double-beat systolic/diastolic pulse (~0.92 Hz) intensifying with Close Orbit exposure
    this._heartbeatPhase = (this._heartbeatPhase + dt * (0.86 + exposure * 0.24)) % 1;
    const p1 = Math.exp(-Math.pow((this._heartbeatPhase - 0.16) / 0.055, 2));
    const p2 = 0.58 * Math.exp(-Math.pow((this._heartbeatPhase - 0.34) / 0.075, 2));
    this._heartbeatPulse = (p1 + p2) * (0.28 + exposure * 0.72);
  }

  /**
   * Directional sunlight vector for geological normal lighting:
   * High blazing overhead angle in Close Orbit -> low grazing golden dusk angle in Far Orbit.
   */
  getSunDirection(lightAngleOffsetDeg = 0) {
    const rad = lightAngleOffsetDeg * DEG_TO_RAD;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    const lx = this._px * c - this._py * s;
    const ly = this._px * s + this._py * c;
    const horizLen = Math.hypot(lx, ly) || 1;
    const t = clamp((this._lastOrbDist - 0.08) / 0.86, 0, 1);
    const lz = this._lastIsPerigee ? 0.48 : lerp(0.46, 0.22, t);
    const horizScale = Math.sqrt(Math.max(0.01, 1 - lz * lz)) / horizLen;
    return { lx: lx * horizScale, ly: ly * horizScale, lz };
  }

  /**
   * Orbit-calibrated directional shadow ray vector:
   *  - Close Orbit: oppressive higher elevation (lz ~ 0.30-0.36; Perigee 0.40) casting crisp dark
   *    shadows behind hills & monuments while exposed plains blaze.
   *  - Far Orbit: low grazing dusk elevation (lz ~ 0.15-0.19) so valleys drown in twilight shadow
   *    while high ridge crests catch sharp golden sunlight bands.
   */
  getShadowDirection(lightAngleOffsetDeg = 0) {
    const rad = lightAngleOffsetDeg * DEG_TO_RAD;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    const lx = this._px * c - this._py * s;
    const ly = this._px * s + this._py * c;
    const horizLen = Math.hypot(lx, ly) || 1;
    const t = clamp((this._lastOrbDist - 0.08) / 0.86, 0, 1);
    const lz = this._lastIsPerigee ? 0.40 : lerp(0.35, 0.16, t);
    const horizScale = Math.sqrt(Math.max(0.01, 1 - lz * lz)) / horizLen;
    return {
      lx: lx * horizScale,
      ly: ly * horizScale,
      lz,
    };
  }

  /**
   * Pure helper computing the exact shadow ray vector for any target WorldSpec
   * (used by StatueField before a morph begins so incoming Far Orbit monuments sample true shadows).
   */
  getShadowDirectionForSpec(starAzimuth, orbDist, isPerigee = false, lightAngleOffsetDeg = 0) {
    const az = starAzimuth + this._orbitDrift + lightAngleOffsetDeg * DEG_TO_RAD;
    const t = clamp((orbDist - 0.08) / 0.86, 0, 1);
    const lz = isPerigee ? 0.40 : lerp(0.35, 0.16, t);
    const horizScale = Math.sqrt(Math.max(0.01, 1 - lz * lz));
    return {
      lx: Math.sin(az) * horizScale,
      ly: -Math.cos(az) * horizScale,
      lz,
    };
  }

  /**
   * Returns exact sunset/twilight horizon fog RGB matching the sky dome.
   */
  getHorizonFogRgb(camera, worldState, out) {
    const orbDist = worldState.getOrbitalDistance();
    const warmth = 1 - orbDist;
    const facing = clamp(camera.fx * this._px + camera.fy * this._py, -1, 1);
    const facingT = clamp(facing * 0.5 + 0.5, 0, 1);

    const palA = worldState.currentWorld.palette;
    const palB = worldState.nextWorld ? worldState.nextWorld.palette : palA;
    const mt = worldState.isMorphing ? worldState.morphT : 0;

    // Match the glowing horizon lip (index 4-5 blend) with loveliness warmth
    const L = worldState.getLoveliness ? worldState.getLoveliness() : 0;
    mixRgbInto(SKY_CLOSE_FACING[4], SKY_LOVELY_CLOSE[4], L * 0.68, this._tmpRgbC);
    mixRgbInto(SKY_FAR_FACING[4], SKY_LOVELY_FAR[4], L * 0.50, this._tmpRgbD);
    mixRgbInto(this._tmpRgbD, this._tmpRgbC, warmth, this._tmpRgbA);
    mixRgbInto(SKY_ANTI_SOLAR[4], this._tmpRgbA, facingT * 0.78 + 0.12, this._tmpRgbB);

    const bioR = lerp(palA.fogRgb[0], palB.fogRgb[0], mt);
    const bioG = lerp(palA.fogRgb[1], palB.fogRgb[1], mt);
    const bioB = lerp(palA.fogRgb[2], palB.fogRgb[2], mt);

    // Stronger cold dusk fog tint in Far Orbit for lonely isolation
    const bioWeight = lerp(0.24, 0.42, orbDist);
    out[0] = Math.round(lerp(this._tmpRgbB[0], bioR, bioWeight));
    out[1] = Math.round(lerp(this._tmpRgbB[1], bioG, bioWeight));
    out[2] = Math.round(lerp(this._tmpRgbB[2], bioB, bioWeight));
    return out;
  }

  _evalPoleDirection(theta, phi) {
    const cosP = Math.cos(phi);
    const sinP = Math.sin(phi);
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    return [
      cosP * this._px + sinP * (cosT * this._e1x + sinT * this._e2x),
      cosP * this._py + sinP * (cosT * this._e1y + sinT * this._e2y),
      cosP * this._pz + sinP * (cosT * this._e1z + sinT * this._e2z),
    ];
  }

  render(ctx, width, height, time, camera, worldState, puzzle, cutscene = null) {
    this._updateCelestialBasis(worldState);

    const orbDist = worldState.getOrbitalDistance();
    const warmth = 1 - orbDist;
    const waveBoost = worldState.isMorphing ? worldState.waveIntensity : 0;
    const exposure = puzzle ? puzzle.exposureBlend : 0;
    const loveliness = worldState.getLoveliness ? worldState.getLoveliness() : 0;
    const cutsceneBlend = cutscene ? cutscene.cameraBlend : 0;

    const facing = clamp(camera.fx * this._px + camera.fy * this._py, -1, 1);
    const facingT = clamp(facing * 0.5 + 0.5, 0, 1);

    // 1. 7-stop Mie/Rayleigh sunset sky dome anchored cleanly to camera.horizonY
    const hRatio = clamp(camera.horizonY / Math.max(1, height), 0.14, 0.92);
    const skyGrad = ctx.createLinearGradient(0, 0, 0, height);
    const stopPos = [
      0.0,
      Math.max(0.05, hRatio * 0.28),
      Math.max(0.10, hRatio * 0.56),
      Math.max(0.14, hRatio * 0.78),
      Math.max(0.17, hRatio * 0.93),
      hRatio,
      Math.min(1.0, hRatio + 0.24),
    ];

    for (let i = 0; i < 7; i++) {
      mixRgbInto(SKY_CLOSE_FACING[i], SKY_LOVELY_CLOSE[i], loveliness * 0.68, this._tmpRgbC);
      mixRgbInto(SKY_FAR_FACING[i], SKY_LOVELY_FAR[i], loveliness * 0.50, this._tmpRgbD);
      mixRgbInto(this._tmpRgbD, this._tmpRgbC, warmth, this._tmpRgbA);
      mixRgbInto(SKY_ANTI_SOLAR[i], this._tmpRgbA, facingT * 0.80 + 0.12, this._tmpRgbB);
      skyGrad.addColorStop(stopPos[i], rgbStr(this._tmpRgbB));
    }
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, width, height);

    // 2. Project Mother Star celestial pole rigidly through camera (R, U, F) basis
    const starProj = camera.projectDirectionInto(this._px, this._py, this._pz, this._proj);

    // 3. Directional Mie forward-scattering horizon aureole & dusty atmospheric band
    if (facingT > 0.18) {
      const hLen = Math.hypot(this._px, this._py) || 1;
      const horizProj = camera.projectDirectionInto(
        this._px / hLen,
        this._py / hLen,
        0,
        this._horizProj
      );
      if (horizProj.visible) {
        const blazeR = Math.max(width, height) * lerp(0.58, 1.02, warmth);
        const blazeA = (0.14 + warmth * 0.34 + exposure * 0.08 + waveBoost * 0.08 + loveliness * 0.04) * facingT;
        const blaze = ctx.createRadialGradient(
          horizProj.sx,
          camera.horizonY,
          0,
          horizProj.sx,
          camera.horizonY,
          blazeR
        );
        const midR = Math.round(lerp(214, 240, loveliness));
        const midG = Math.round(lerp(92, 150, loveliness));
        const midB = Math.round(lerp(76, 154, loveliness));
        const outR = Math.round(lerp(118, 168, loveliness));
        const outG = Math.round(lerp(44, 108, loveliness));
        const outB = Math.round(lerp(78, 162, loveliness));
        blaze.addColorStop(0.0, `rgba(255, ${Math.round(lerp(188, 218, loveliness))}, ${Math.round(lerp(114, 164, loveliness))}, ${blazeA.toFixed(3)})`);
        blaze.addColorStop(0.32, `rgba(${midR}, ${midG}, ${midB}, ${(blazeA * 0.62).toFixed(3)})`);
        blaze.addColorStop(0.68, `rgba(${outR}, ${outG}, ${outB}, ${(blazeA * 0.26).toFixed(3)})`);
        blaze.addColorStop(1.0, 'rgba(24, 16, 44, 0)');
        ctx.fillStyle = blaze;
        ctx.fillRect(0, 0, width, height);
      }
    }

    // Low atmospheric dust veil band hugging the horizon line
    const dustBandH = Math.max(48, height * 0.14);
    const dustGrad = ctx.createLinearGradient(0, camera.horizonY - dustBandH, 0, camera.horizonY + dustBandH * 0.6);
    const dustA = 0.08 + warmth * 0.16;
    dustGrad.addColorStop(0.0, 'rgba(180, 92, 78, 0)');
    dustGrad.addColorStop(
      0.58,
      `rgba(${Math.round(lerp(116, 240, warmth))},${Math.round(lerp(66, lerp(134, 168, loveliness), warmth))},${Math.round(lerp(88, lerp(92, 146, loveliness), warmth))},${dustA.toFixed(3)})`
    );
    dustGrad.addColorStop(1.0, 'rgba(42, 24, 52, 0)');
    ctx.fillStyle = dustGrad;
    ctx.fillRect(0, camera.horizonY - dustBandH, width, dustBandH * 1.6);

    // 4. 360° Revolving Starfield around the Mother Star pole (vivid in dark Far Orbit!)
    const blinkAmt = puzzle ? puzzle.blinkAmount : 0;
    const starVis = clamp(0.08 + orbDist * 0.90 + blinkAmt * 0.25 + loveliness * 0.16 + cutsceneBlend * 0.12, 0.06, 1.0);
    const ptScratch = this._ptScratch;
    for (let i = 0; i < this._stars.length; i++) {
      const s = this._stars[i];
      const th = s.theta + this._poleSpin * s.speedMul;
      const dir = this._evalPoleDirection(th, s.phi);
      if (dir[2] < -0.04) continue;
      camera.projectDirectionInto(dir[0], dir[1], dir[2], ptScratch);
      if (!ptScratch.visible) continue;
      if (ptScratch.sx < -4 || ptScratch.sx > width + 4 || ptScratch.sy < -4 || ptScratch.sy > camera.horizonY + 20) {
        continue;
      }

      const horizonFade = clamp((camera.horizonY - ptScratch.sy + 14) / 95, 0, 1);
      const twinkle = 0.62 + 0.38 * Math.sin(time * s.twinkleFreq + s.phase);
      const alpha = s.baseAlpha * twinkle * starVis * horizonFade;
      if (alpha <= 0.02) continue;

      ctx.fillStyle = rgbStr(s.rgb, alpha);
      ctx.beginPath();
      ctx.arc(ptScratch.sx, ptScratch.sy, s.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4b. Orbital Memory Constellations (permanently recording each conquered generation in the sky)
    const constellations = worldState.constellations;
    if (constellations && constellations.length > 0) {
      this._drawConstellations(ctx, width, camera, constellations, time, orbDist, blinkAmt, loveliness, cutsceneBlend);
    }

    // 5. Faint Revolving Cosmic Dust Arcs around P_star
    ctx.save();
    ctx.lineCap = 'round';
    for (let rIdx = 0; rIdx < this._dustRings.length; rIdx++) {
      const ring = this._dustRings[rIdx];
      const ringAlpha = ring.alpha * (0.58 + warmth * 0.42 + loveliness * 0.20) + waveBoost * 0.12;
      const col = ring.gold
        ? mixRgbInto([246, 184, 122], [255, 224, 182], loveliness, this._tmpRgbC)
        : mixRgbInto([196, 110, 134], [218, 174, 238], loveliness, this._tmpRgbC);
      ctx.strokeStyle = rgbStr(col, ringAlpha);
      ctx.lineWidth = ring.width;

      for (let s = 0; s < ring.segs.length; s++) {
        const [a0, a1] = ring.segs[s];
        const steps = 16;
        let drawing = false;
        ctx.beginPath();
        for (let k = 0; k <= steps; k++) {
          const th = lerp(a0, a1, k / steps) + this._poleSpin * ring.speed * 14;
          const dir = this._evalPoleDirection(th, ring.phi);
          camera.projectDirectionInto(dir[0], dir[1], dir[2], ptScratch);
          if (ptScratch.visible && ptScratch.cz > 0.12 && ptScratch.sy < camera.horizonY + 110) {
            if (!drawing) {
              ctx.moveTo(ptScratch.sx, ptScratch.sy);
              drawing = true;
            } else {
              ctx.lineTo(ptScratch.sx, ptScratch.sy);
            }
          } else {
            drawing = false;
          }
        }
        ctx.stroke();
      }
    }
    ctx.restore();

    // 6. Cosmic Dust Stream Motes visibly orbiting P_star
    for (let i = 0; i < this._dustMotes.length; i++) {
      const m = this._dustMotes[i];
      const dir = this._evalPoleDirection(m.theta, m.phi);
      if (dir[2] < -0.02) continue;
      camera.projectDirectionInto(dir[0], dir[1], dir[2], ptScratch);
      if (!ptScratch.visible || ptScratch.cz < 0.15) continue;
      if (ptScratch.sx < -20 || ptScratch.sx > width + 20 || ptScratch.sy < -20 || ptScratch.sy > camera.horizonY + 36) {
        continue;
      }

      const pulse = 0.65 + 0.35 * Math.sin(time * 1.6 + m.phase);
      const a = m.alpha * pulse * (0.70 + warmth * 0.34 + waveBoost * 0.30 + loveliness * 0.18);
      const col = m.gold
        ? mixRgbInto([252, 198, 132], [255, 236, 194], loveliness, this._tmpRgbC)
        : mixRgbInto([218, 126, 146], [232, 184, 242], loveliness, this._tmpRgbC);
      const mr = m.radius * (0.72 + warmth * 0.34);
      const g = ctx.createRadialGradient(ptScratch.sx, ptScratch.sy, 0, ptScratch.sx, ptScratch.sy, mr * 2.8);
      g.addColorStop(0.0, rgbStr(col, a));
      g.addColorStop(0.5, rgbStr(col, a * 0.32));
      g.addColorStop(1.0, rgbStr(col, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(ptScratch.sx, ptScratch.sy, mr * 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // 7. Progressive Sunset Eye-Star (Terrifying Gen 1 -> Achingly Lovely Gen 6+)
    if (starProj.visible && starProj.cz > 0.14) {
      this._drawMotherStarEye(
        ctx,
        width,
        height,
        starProj.sx,
        starProj.sy,
        starProj.scale,
        orbDist,
        warmth,
        waveBoost,
        exposure,
        worldState.isPerigeeEclipse(),
        loveliness,
        worldState.eyeBloomPulse || 0,
        worldState.eyeRippleProgress || 0,
        puzzle,
        time
      );
    }
  }

  _drawConstellations(ctx, width, camera, constellations, time, orbDist, blinkAmt, loveliness = 0, cutsceneBlend = 0) {
    const count = constellations.length;
    const skyVis = clamp(0.42 + orbDist * 0.52 + blinkAmt * 0.28 + loveliness * 0.16 + cutsceneBlend * 0.22, 0.38, 1.0);
    const cPts = this._constPts;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let i = 0; i < count; i++) {
      const c = constellations[i];
      // Gracefully fade oldest constellations when session exceeds 8-12+ generations
      const age = count - 1 - i;
      const ageFade = age < 8 ? 1.0 : clamp(1 - (age - 7) / 9, 0.15, 1.0);

      let allVis = true;
      for (let k = 0; k < 3; k++) {
        const th = c.baseTheta + c.points[k][0] + this._poleSpin * 0.65;
        const ph = clamp(c.basePhi + c.points[k][1], 0.26, 1.35);
        const dir = this._evalPoleDirection(th, ph);
        if (dir[2] < 0.02) {
          allVis = false;
          break;
        }
        camera.projectDirectionInto(dir[0], dir[1], dir[2], cPts[k]);
        if (!cPts[k].visible || cPts[k].sx < -40 || cPts[k].sx > width + 40 || cPts[k].sy > camera.horizonY - 8) {
          allVis = false;
          break;
        }
      }
      if (!allVis) continue;

      const baseRgb = c.isPerigee
        ? [255, 224, 152]
        : c.isCloseOrbit
          ? [255, 226, 182]
          : [176, 222, 255];
      const rgb = mixRgbInto(baseRgb, [255, 240, 220], loveliness * 0.45, this._tmpRgbC);

      const lineA = (c.isPerigee ? 0.30 : 0.20 + loveliness * 0.08) * skyVis * ageFade;
      ctx.strokeStyle = rgbStr(rgb, lineA);
      ctx.lineWidth = c.isPerigee ? 1.05 : 0.85;
      ctx.beginPath();
      ctx.moveTo(cPts[0].sx, cPts[0].sy);
      ctx.lineTo(cPts[1].sx, cPts[1].sy);
      ctx.lineTo(cPts[2].sx, cPts[2].sy);
      ctx.closePath();
      ctx.stroke();

      for (let k = 0; k < 3; k++) {
        const tw = 0.72 + 0.28 * Math.sin(time * 1.8 + c.seed * 0.001 + k * 2.1);
        const starA = clamp((0.68 + loveliness * 0.14) * tw * skyVis * ageFade, 0.05, 0.96);
        const sr = (c.isPerigee ? 1.9 : 1.45) * (1 + loveliness * 0.15);
        ctx.fillStyle = rgbStr(rgb, starA);
        ctx.beginPath();
        ctx.arc(cPts[k].sx, cPts[k].sy, sr, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  _drawMotherStarEye(
    ctx,
    width,
    height,
    sx,
    sy,
    dirScale,
    orbDist,
    warmth,
    waveBoost,
    exposure,
    isPerigee,
    loveliness,
    bloom,
    rippleT,
    puzzle,
    time
  ) {
    const blinkAmt = puzzle ? puzzle.blinkAmount : 0;
    const blinkTele = puzzle ? puzzle.blinkTelegraph : 0;
    const solarSigh = puzzle ? puzzle.solarSigh : 0;
    const L = clamp(loveliness || 0, 0, 1);
    const agitation = 1 - L * 0.70;

    // Stark 2.8x-3.2x apparent diameter contrast between Close Orbit & Far Orbit;
    // Gen 5 Perigee Eclipse looms impossibly vast across the sky.
    const angRx = isPerigee ? 0.44 : lerp(0.38, 0.095, orbDist);
    const maxRx = Math.min(width, height) * (isPerigee ? 0.62 : 0.54);
    const rx = clamp(angRx * dirScale, 20, maxRx);
    // Gently opens from heavy hooded squint toward a fuller, serene compassionate gaze as L rises
    const ry = rx * lerp(0.45, 0.52, orbDist) * lerp(1.0, 1.12, L);
    const breathe =
      1 +
      0.016 * Math.sin(time * 0.92) +
      this._heartbeatPulse * 0.014 * agitation +
      waveBoost * 0.05 +
      bloom * 0.045;
    const ex = rx * breathe;
    const ey = ry * breathe;

    // Dim corona & crepuscular shafts as the cosmic eyelids draw shut
    const coronaDim = 1 - blinkAmt * 0.68;

    ctx.save();
    ctx.translate(sx, sy);

    // A. Crepuscular light shafts behind the eye (crimson-amber -> warm rose-gold & lavender)
    const shaftRot = this._poleSpin * 0.28;
    const shMidR = Math.round(lerp(218, 252, L));
    const shMidG = Math.round(lerp(98, 182, L));
    const shMidB = Math.round(lerp(84, 154, L));
    const shOutR = Math.round(lerp(104, 196, L));
    const shOutG = Math.round(lerp(38, 144, L));
    const shOutB = Math.round(lerp(76, 220, L));
    for (let i = 0; i < this._shafts.length; i++) {
      const sh = this._shafts[i];
      const ang = sh.baseAngle + shaftRot;
      const len = ex * sh.lengthMul * (0.85 + warmth * 0.42 + L * 0.14);
      const pulse = 0.65 + 0.35 * Math.sin(time * 0.7 + sh.phase);
      const a =
        sh.alpha *
        (0.42 + warmth * 0.80 + exposure * 0.25 * agitation + waveBoost * 0.32 + solarSigh * 0.45 + bloom * 0.55 + L * 0.18) *
        pulse *
        coronaDim;
      if (a <= 0.004) continue;

      const x1 = Math.cos(ang - sh.halfSpread) * len;
      const y1 = Math.sin(ang - sh.halfSpread) * len;
      const x2 = Math.cos(ang + sh.halfSpread) * len;
      const y2 = Math.sin(ang + sh.halfSpread) * len;

      const grad = ctx.createRadialGradient(0, 0, ey * 0.4, 0, 0, len);
      grad.addColorStop(0.0, `rgba(255, ${Math.round(lerp(198, 232, L))}, ${Math.round(lerp(122, 184, L))}, ${(a * 1.35).toFixed(3)})`);
      grad.addColorStop(0.48, `rgba(${shMidR}, ${shMidG}, ${shMidB}, ${(a * 0.52).toFixed(3)})`);
      grad.addColorStop(1.0, `rgba(${shOutR}, ${shOutG}, ${shOutB}, 0)`);

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.closePath();
      ctx.fill();
    }

    // B. Wide layered Mie solar corona halo (plus Far Orbit Solar Sigh & cutscene bloom)
    const coronaR = ex * (lerp(2.2, 3.05, warmth) + solarSigh * 1.25 + L * 0.35 + bloom * 0.55);
    const corona = ctx.createRadialGradient(0, 0, ey * 0.22, 0, 0, coronaR);
    corona.addColorStop(
      0.0,
      `rgba(255, ${Math.round(lerp(220, 242, L))}, ${Math.round(lerp(148, 206, L))}, ${Math.min(0.95, (0.32 + warmth * 0.28 + exposure * 0.12 + solarSigh * 0.28 + waveBoost * 0.10 + bloom * 0.26 + L * 0.08) * coronaDim).toFixed(3)})`
    );
    corona.addColorStop(
      0.24,
      `rgba(${Math.round(lerp(238, 250, L))}, ${Math.round(lerp(122, 178, L))}, ${Math.round(lerp(76, 168, L))}, ${Math.min(0.85, (0.20 + warmth * 0.22 + exposure * 0.08 + solarSigh * 0.20 + bloom * 0.18 + L * 0.06) * coronaDim).toFixed(3)})`
    );
    corona.addColorStop(
      0.55,
      `rgba(${Math.round(lerp(164, 198, L))}, ${Math.round(lerp(58, 146, L))}, ${Math.round(lerp(86, 224, L))}, ${Math.min(0.55, (0.09 + warmth * 0.10 + solarSigh * 0.08 + L * 0.07 + bloom * 0.12) * coronaDim).toFixed(3)})`
    );
    corona.addColorStop(1.0, 'rgba(36, 18, 52, 0)');
    ctx.fillStyle = corona;
    ctx.beginPath();
    ctx.arc(0, 0, coronaR, 0, Math.PI * 2);
    ctx.fill();

    // B2. 6 Blooming Petal-Like Coronal Halos (softly emerging for L > 0.22 -> transcendent crown at L = 1.0)
    const petalVis = (smoothstep(0.22, 1.0, L) + bloom * 0.28 * smoothstep(0.08, 0.5, L)) * coronaDim;
    if (petalVis > 0.015) {
      ctx.save();
      for (let p = 0; p < 6; p++) {
        const ang = (p / 6) * Math.PI * 2 + this._poleSpin * 0.16 + Math.sin(time * 0.4 + p) * 0.04;
        const pDist = ex * (0.76 + 0.14 * Math.sin(time * 0.65 + p * 1.4));
        const px = Math.cos(ang) * pDist;
        const py = Math.sin(ang) * pDist * 0.64;
        const pRx = ex * (0.64 + L * 0.24);
        const pRy = ey * (0.58 + L * 0.26);
        const pAlpha = (0.09 + (p % 2 === 0 ? 0.04 : 0.02)) * petalVis;

        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(ang);
        const pg = ctx.createRadialGradient(0, 0, 0, 0, 0, pRx);
        if (p % 3 === 0) {
          pg.addColorStop(0.0, `rgba(255, 236, 188, ${(pAlpha * 1.25).toFixed(3)})`);
          pg.addColorStop(0.55, `rgba(252, 190, 166, ${(pAlpha * 0.55).toFixed(3)})`);
          pg.addColorStop(1.0, 'rgba(240, 150, 178, 0)');
        } else if (p % 3 === 1) {
          pg.addColorStop(0.0, `rgba(252, 188, 184, ${(pAlpha * 1.15).toFixed(3)})`);
          pg.addColorStop(0.55, `rgba(220, 158, 218, ${(pAlpha * 0.52).toFixed(3)})`);
          pg.addColorStop(1.0, 'rgba(176, 134, 214, 0)');
        } else {
          pg.addColorStop(0.0, `rgba(224, 196, 250, ${(pAlpha * 1.15).toFixed(3)})`);
          pg.addColorStop(0.55, `rgba(255, 224, 186, ${(pAlpha * 0.48).toFixed(3)})`);
          pg.addColorStop(1.0, 'rgba(186, 152, 226, 0)');
        }
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.ellipse(0, 0, pRx, pRy, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    // Slight solemn celestial tilt
    ctx.rotate(-0.042 * lerp(1.0, 0.45, L));

    // C. Solar coronal prominence loops softening into opalescent rose-gold & pale-lilac aurora ribbons
    ctx.save();
    ctx.lineCap = 'round';
    const promBoost = isPerigee ? 1.55 : 1.0;
    const promOuter = mixRgbInto([244, 126, 82], [238, 176, 208], L, this._tmpRgbC);
    const promInner = mixRgbInto([255, 214, 146], [255, 242, 216], L, this._tmpRgbD);
    for (let i = 0; i < this._prominences.length; i++) {
      const pr = this._prominences[i];
      const sway = Math.sin(time * 0.65 + pr.phase) * 0.06;
      const x0 = pr.u0 * ex;
      const x1 = pr.u1 * ex;
      const xm = ((pr.u0 + pr.u1) * 0.5 + sway) * ex;
      const baseCurveY0 = pr.side * ey * (1 - pr.u0 * pr.u0) * 0.88;
      const baseCurveY1 = pr.side * ey * (1 - pr.u1 * pr.u1) * 0.88;
      const peakY = pr.side * ey * (0.98 + pr.lift * promBoost * (1 + L * 0.16) + Math.sin(time * 0.9 + pr.phase) * 0.06);

      const pa = pr.alpha * (0.45 + warmth * 0.65 + waveBoost * 0.35 + solarSigh * 0.45 + L * 0.22 + bloom * 0.38) * coronaDim * promBoost;
      if (pa <= 0.01) continue;
      ctx.strokeStyle = rgbStr(promOuter, Math.min(0.85, pa * 0.45));
      ctx.lineWidth = Math.max(2.2, ex * (0.036 + L * 0.012));
      ctx.beginPath();
      ctx.moveTo(x0, baseCurveY0);
      ctx.quadraticCurveTo(xm, peakY, x1, baseCurveY1);
      ctx.stroke();

      ctx.strokeStyle = rgbStr(promInner, Math.min(0.95, pa * 0.82));
      ctx.lineWidth = Math.max(0.8, ex * 0.011);
      ctx.stroke();
    }
    ctx.restore();

    // Organic hooded eye contour compressed vertically by The Mother's Blink
    const openFactor = clamp(1 - blinkAmt * 0.96, 0.035, 1);
    const clipEy = ey * openFactor;
    const traceOrganicEyePath = (w, h) => {
      ctx.beginPath();
      ctx.moveTo(-w, h * 0.03);
      ctx.bezierCurveTo(-w * 0.50, -h * 1.24, w * 0.44, -h * 1.18, w, -h * 0.02);
      ctx.bezierCurveTo(w * 0.46, h * 1.06, -w * 0.44, h * 1.12, -w, h * 0.03);
      ctx.closePath();
    };

    // Uncanny maternal gaze parallax offsets: pupil tracks orb, iris follows at 45%
    const pupilOffX = this._gazeX * ex * 0.145;
    const pupilOffY = this._gazeY * ey * 0.175;
    const irisOffX = pupilOffX * 0.45;
    const irisOffY = pupilOffY * 0.45;

    // D. Clipped Photosphere, Living Iris, Limb Darkening & Morphing Pupil
    if (openFactor > 0.05) {
      ctx.save();
      traceOrganicEyePath(ex, clipEy);
      ctx.clip();

      const irisGrad = ctx.createRadialGradient(
        irisOffX,
        irisOffY,
        ey * 0.06,
        irisOffX * 0.4,
        irisOffY * 0.4,
        ex * 1.08
      );
      if (isPerigee) {
        // Perigee Eclipse harmonized smoothly with loveliness (dread crimson -> transcendent rose-gold & pearlescent eclipse corona)
        const p0 = mixRgbInto(COL_PERIGEE_DREAD[0], COL_PERIGEE_LOVELY[0], L, this._tmpRgbA);
        const p1 = mixRgbInto(COL_PERIGEE_DREAD[1], COL_PERIGEE_LOVELY[1], L, this._tmpRgbB);
        const p2 = mixRgbInto(COL_PERIGEE_DREAD[2], COL_PERIGEE_LOVELY[2], L, this._tmpRgbC);
        const p3 = mixRgbInto(COL_PERIGEE_DREAD[3], COL_PERIGEE_LOVELY[3], L, this._tmpRgbD);
        irisGrad.addColorStop(0.0, rgbStr(p0, 0.95));
        irisGrad.addColorStop(0.32, rgbStr(p1, 0.92));
        irisGrad.addColorStop(0.64, rgbStr(p2, 0.86));
        irisGrad.addColorStop(1.0, rgbStr(p3, 0.88));
      } else {
        const i0 = mixRgbInto(COL_IRIS_DREAD[0], COL_IRIS_LOVELY[0], L, this._tmpRgbA);
        const i1 = mixRgbInto(COL_IRIS_DREAD[1], COL_IRIS_LOVELY[1], L, this._tmpRgbB);
        const i2 = mixRgbInto(COL_IRIS_DREAD[2], COL_IRIS_LOVELY[2], L, this._tmpRgbC);
        const i3 = mixRgbInto(COL_IRIS_DREAD[3], COL_IRIS_LOVELY[3], L, this._tmpRgbD);
        const i4 = mixRgbInto(COL_IRIS_DREAD[4], COL_IRIS_LOVELY[4], L, this._tmpRgbE);
        irisGrad.addColorStop(0.0, rgbStr(i0, 0.90 + warmth * 0.10));
        irisGrad.addColorStop(0.22, rgbStr(i1, 0.86 + warmth * 0.12));
        irisGrad.addColorStop(0.48, rgbStr(i2, 0.78 + warmth * 0.14));
        irisGrad.addColorStop(0.76, rgbStr(i3, 0.72 + warmth * 0.10));
        irisGrad.addColorStop(1.0, rgbStr(i4, 0.72));
      }
      ctx.fillStyle = irisGrad;
      ctx.fillRect(-ex * 1.15, -ey * 1.3, ex * 2.3, ey * 2.6);

      ctx.lineCap = 'round';
      const scaleRef = ex / 120;

      // Layer 1: Dark crimson convective rifts -> silky translucent lavender-gold currents
      const riftCol = mixRgbInto(COL_RIFT_DREAD, COL_RIFT_LOVELY, L, this._tmpRgbC);
      const riftWidthMul = lerp(1.0, 0.56, L);
      const riftAlphaMul = lerp(0.75 + warmth * 0.25, 0.42 + warmth * 0.18, L);
      for (let i = 0; i < this._rifts.length; i++) {
        const rf = this._rifts[i];
        const a0 = rf.angle + this._poleSpin * rf.speed;
        const aMid = a0 + rf.curve + Math.sin(time * 0.55 + rf.phase) * 0.12 * lerp(1.0, 0.55, L);
        const r0 = ey * rf.rStart;
        const r1 = ex * rf.rEnd;

        const x0 = irisOffX + Math.cos(a0) * r0;
        const y0 = irisOffY + Math.sin(a0) * r0 * 0.76;
        const xc = irisOffX + Math.cos(aMid) * ((r0 + r1) * 0.5);
        const yc = irisOffY + Math.sin(aMid) * ((r0 + r1) * 0.38);
        const x1 = irisOffX + Math.cos(a0 + rf.curve * 0.55) * r1;
        const y1 = irisOffY + Math.sin(a0 + rf.curve * 0.55) * r1 * 0.52;

        ctx.strokeStyle = rgbStr(riftCol, rf.alpha * riftAlphaMul);
        ctx.lineWidth = Math.max(1.2, rf.width * scaleRef * riftWidthMul);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(xc, yc, x1, y1);
        ctx.stroke();
      }

      // Layer 2: 28 flowing solar plasma bands -> warm cream-gold, blush-coral & opalescent lilac filaments
      const filA = mixRgbInto(COL_FIL_A_DREAD, COL_FIL_A_LOVELY, L, this._tmpRgbC);
      const filB = mixRgbInto(COL_FIL_B_DREAD, COL_FIL_B_LOVELY, L, this._tmpRgbD);
      const filC = mixRgbInto(COL_FIL_C_DREAD, COL_FIL_C_LOVELY, L, this._tmpRgbE);
      for (let i = 0; i < this._filaments.length; i++) {
        const f = this._filaments[i];
        const a0 = f.angle + this._poleSpin * f.speed;
        const breathWave = Math.sin(time * 0.85 + f.phase) * 0.10 * lerp(1.0, 0.65, L);
        const aMid = a0 + f.curve + breathWave;
        const r0 = ey * f.rStart;
        const r1 = ex * f.rEnd;

        const x0 = irisOffX + Math.cos(a0) * r0;
        const y0 = irisOffY + Math.sin(a0) * r0 * 0.74;
        const xc = irisOffX + Math.cos(aMid) * ((r0 + r1) * 0.52);
        const yc = irisOffY + Math.sin(aMid) * ((r0 + r1) * 0.40);
        const x1 = irisOffX + Math.cos(a0 + f.curve * 0.6) * r1;
        const y1 = irisOffY + Math.sin(a0 + f.curve * 0.6) * r1 * 0.54;

        const fa = f.alpha * (0.58 + warmth * 0.46 + this._heartbeatPulse * 0.14 * agitation + L * 0.16 + bloom * 0.25);
        const fCol = f.tone > 0.55 ? filA : f.tone > 0.22 ? filB : filC;
        ctx.strokeStyle = rgbStr(fCol, Math.min(0.88, fa));
        ctx.lineWidth = Math.max(0.7, f.width * scaleRef);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(xc, yc, x1, y1);
        ctx.stroke();
      }

      // Layer 3: 14 incandescent pale-gold -> champagne-pearl collarette wisps hugging the pupil rim
      const collCol = mixRgbInto(COL_COLL_DREAD, COL_COLL_LOVELY, L, this._tmpRgbC);
      for (let i = 0; i < this._collarette.length; i++) {
        const c = this._collarette[i];
        const a0 = c.angle + this._poleSpin * c.speed;
        const aMid = a0 + c.curve + Math.sin(time * 1.2 + c.phase) * 0.14 * lerp(1.0, 0.6, L);
        const r0 = ey * c.rStart;
        const r1 = ex * c.rEnd;

        const x0 = pupilOffX + Math.cos(a0) * r0;
        const y0 = pupilOffY + Math.sin(a0) * r0 * 0.85;
        const xc = pupilOffX + Math.cos(aMid) * ((r0 + r1) * 0.52);
        const yc = pupilOffY + Math.sin(aMid) * ((r0 + r1) * 0.50);
        const x1 = pupilOffX + Math.cos(a0 + c.curve * 0.5) * r1;
        const y1 = pupilOffY + Math.sin(a0 + c.curve * 0.5) * r1 * 0.62;

        const ca = c.alpha * (0.55 + warmth * 0.40 + this._gazeLock * 0.22 + L * 0.24 + bloom * 0.30);
        ctx.strokeStyle = rgbStr(collCol, Math.min(0.95, ca));
        ctx.lineWidth = Math.max(0.6, c.width * scaleRef);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(xc, yc, x1, y1);
        ctx.stroke();
      }

      // Soft spherical limb-darkening shadow around upper/lower inner eyelid rim (eases gently with L)
      const upperLidShadow = ctx.createLinearGradient(0, -clipEy * 1.08, 0, -clipEy * 0.15);
      upperLidShadow.addColorStop(
        0.0,
        `rgba(${Math.round(lerp(26, 62, L))}, ${Math.round(lerp(8, 30, L))}, ${Math.round(lerp(28, 76, L))}, ${(lerp(0.72, 0.34, L) + blinkTele * 0.18).toFixed(3)})`
      );
      upperLidShadow.addColorStop(0.45, `rgba(${Math.round(lerp(68, 108, L))}, ${Math.round(lerp(20, 56, L))}, ${Math.round(lerp(44, 104, L))}, ${lerp(0.28, 0.14, L).toFixed(3)})`);
      upperLidShadow.addColorStop(1.0, 'rgba(68, 20, 44, 0)');
      ctx.fillStyle = upperLidShadow;
      ctx.fillRect(-ex * 1.1, -ey * 1.15, ex * 2.2, ey * 1.15);

      const lowerLidShadow = ctx.createLinearGradient(0, clipEy * 1.02, 0, clipEy * 0.25);
      lowerLidShadow.addColorStop(
        0.0,
        `rgba(${Math.round(lerp(42, 82, L))}, ${Math.round(lerp(16, 44, L))}, ${Math.round(lerp(38, 88, L))}, ${lerp(0.52, 0.22, L).toFixed(3)})`
      );
      lowerLidShadow.addColorStop(1.0, 'rgba(42, 16, 38, 0)');
      ctx.fillStyle = lowerLidShadow;
      ctx.fillRect(-ex * 1.1, 0, ex * 2.2, ey * 1.1);

      // E. Morphing Pupil: Sharp Vertical Predator Slit (L=0) -> Deep Serene Indigo-Velvet Oval (L=1)
      const isClose = orbDist < 0.5;
      const telegraphTwitch = blinkTele > 0.01 ? Math.sin(time * 28.0) * 0.09 * blinkTele * lerp(1.0, 0.55, L) : 0;
      let slitMod = 1.0;
      if (isPerigee) {
        slitMod = 1.85 - this._heartbeatPulse * 0.14 * agitation + telegraphTwitch;
      } else if (isClose) {
        slitMod = 1.0 - (this._gazeLock * 0.18 + exposure * 0.15 + this._heartbeatPulse * 0.11) * agitation + telegraphTwitch;
      } else {
        slitMod = 1.0 + this._gazeLock * 0.13 + Math.sin(time * 0.9) * 0.025 + telegraphTwitch;
      }

      const roundness = smoothstep(0.05, 0.88, L);
      const baseSlitW = ex * lerp(0.088, 0.195, orbDist) * clamp(slitMod, 0.52, 2.2);
      const baseSlitH = ey * (0.82 + this._heartbeatPulse * 0.03 * agitation);
      const targetOvalW = ey * lerp(0.38, 0.44, orbDist) * (isPerigee ? 1.38 : 1.0) * (1 + Math.sin(time * 0.9) * 0.018);
      const targetOvalH = ey * (isPerigee ? 0.74 : 0.60) * (1 + Math.sin(time * 0.9) * 0.018);

      const slitHalfW = lerp(baseSlitW, targetOvalW, roundness);
      const slitHalfH = lerp(baseSlitH, targetOvalH, roundness);

      const lensR = Math.max(slitHalfW * (isPerigee ? 2.6 : 3.4), slitHalfH * 1.45);
      const lensGrad = ctx.createRadialGradient(
        pupilOffX,
        pupilOffY,
        slitHalfW * 0.45,
        pupilOffX,
        pupilOffY,
        lensR
      );
      const lensAlpha = isPerigee
        ? 0.92
        : isClose
          ? 0.72 + exposure * 0.22 * agitation + this._heartbeatPulse * 0.14 * agitation + L * 0.10
          : 0.56 + this._gazeLock * 0.24 + solarSigh * 0.25 + L * 0.14;
      lensGrad.addColorStop(0.0, `rgba(255, ${Math.round(lerp(232, 246, L))}, ${Math.round(lerp(168, 214, L))}, ${Math.min(0.96, lensAlpha).toFixed(3)})`);
      lensGrad.addColorStop(0.42, `rgba(${Math.round(lerp(244, 248, L))}, ${Math.round(lerp(152, 190, L))}, ${Math.round(lerp(86, 178, L))}, ${(lensAlpha * 0.44).toFixed(3)})`);
      lensGrad.addColorStop(1.0, 'rgba(200, 82, 72, 0)');
      ctx.fillStyle = lensGrad;
      ctx.beginPath();
      ctx.ellipse(pupilOffX, pupilOffY, Math.max(slitHalfW * 2.8, slitHalfH * 1.35), slitHalfH * 1.15, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(pupilOffX, pupilOffY);
      // C1-continuous 4-quadrant Bezier morph: sharp vertical slit (roundness=0) -> smooth oval/ellipse (roundness=1)
      const cx1Mul = lerp(0.68, 0.5523, roundness);
      const cy1Mul = lerp(0.62, 1.0, roundness);
      const cy2Mul = lerp(0.34, 0.5523, roundness);
      const tracePupil = (wMul, hMul) => {
        const pw = slitHalfW * wMul;
        const ph = slitHalfH * hMul;
        ctx.beginPath();
        ctx.moveTo(0, -ph);
        ctx.bezierCurveTo(pw * cx1Mul, -ph * cy1Mul, pw, -ph * cy2Mul, pw, 0);
        ctx.bezierCurveTo(pw, ph * cy2Mul, pw * cx1Mul, ph * cy1Mul, 0, ph);
        ctx.bezierCurveTo(-pw * cx1Mul, ph * cy1Mul, -pw, ph * cy2Mul, -pw, 0);
        ctx.bezierCurveTo(-pw, -ph * cy2Mul, -pw * cx1Mul, -ph * cy1Mul, 0, -ph);
        ctx.closePath();
      };

      tracePupil(1.16, 1.04);
      ctx.fillStyle = `rgba(${Math.round(lerp(26, 44, L))}, ${Math.round(lerp(8, 30, L))}, ${Math.round(lerp(28, 78, L))}, ${lerp(0.45, 0.34, L).toFixed(3)})`;
      ctx.fill();

      tracePupil(1.0, 1.0);
      const pc0 = mixRgbInto(COL_PUPIL_DREAD[0], COL_PUPIL_LOVELY[0], L, this._tmpRgbA);
      const pc1 = mixRgbInto(COL_PUPIL_DREAD[1], COL_PUPIL_LOVELY[1], L, this._tmpRgbB);
      const pc2 = mixRgbInto(COL_PUPIL_DREAD[2], COL_PUPIL_LOVELY[2], L, this._tmpRgbC);
      const pupilGrad = ctx.createRadialGradient(0, -slitHalfH * 0.12 * L, 0, 0, 0, Math.max(slitHalfH, slitHalfW));
      pupilGrad.addColorStop(0.0, rgbStr(pc0));
      pupilGrad.addColorStop(0.68, rgbStr(pc1));
      pupilGrad.addColorStop(1.0, rgbStr(pc2));
      ctx.fillStyle = pupilGrad;
      ctx.fill();

      // Luminous golden / pearlescent rim embracing the pupil
      const rimCol = mixRgbInto([255, 234, 174], [255, 246, 224], L, this._tmpRgbD);
      const shimmerA =
        (0.48 + warmth * 0.28 + this._gazeLock * 0.16 + this._heartbeatPulse * 0.16 * agitation + (isPerigee ? 0.25 : 0) + L * 0.16 + bloom * 0.25) *
        (0.86 + 0.14 * Math.sin(time * 3.8));
      tracePupil(1.02, 1.01);
      ctx.strokeStyle = rgbStr(rimCol, Math.min(0.96, shimmerA));
      ctx.lineWidth = Math.max(0.9, ex * (isPerigee ? 0.015 : 0.011 + L * 0.004));
      ctx.stroke();

      // Primary starlight catchlight glint (grows tender & luminous as L increases)
      const glintA = clamp(0.20 + this._gazeLock * 0.18 + L * 0.44 + bloom * 0.22, 0.18, 0.92);
      ctx.fillStyle = `rgba(255, 246, 232, ${glintA.toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(
        -slitHalfW * lerp(0.28, 0.34, roundness),
        -slitHalfH * lerp(0.26, 0.30, roundness),
        Math.max(1.2, slitHalfW * lerp(0.18, 0.22, roundness)),
        Math.max(2.0, slitHalfH * lerp(0.10, 0.17, roundness)),
        -0.32,
        0,
        Math.PI * 2
      );
      ctx.fill();

      // Secondary delicate lower-right starlight catchlight for tender/radiant stages (L > 0.25)
      if (L > 0.25) {
        const g2A = smoothstep(0.25, 0.9, L) * (0.48 + bloom * 0.25);
        ctx.fillStyle = `rgba(242, 226, 255, ${g2A.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(slitHalfW * 0.26, slitHalfH * 0.28, Math.max(1.0, Math.min(slitHalfW, slitHalfH) * 0.11), 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore(); // end pupil translate

      // Cutscene Phase 2 luminous iris swell inside the clipped eye
      if (bloom > 0.015) {
        const irisBloomGrad = ctx.createRadialGradient(pupilOffX, pupilOffY, 0, 0, 0, ex * 1.05);
        irisBloomGrad.addColorStop(0.0, `rgba(255, 250, 236, ${(bloom * 0.34).toFixed(3)})`);
        irisBloomGrad.addColorStop(0.45, `rgba(255, 212, 186, ${(bloom * 0.22).toFixed(3)})`);
        irisBloomGrad.addColorStop(1.0, 'rgba(218, 174, 244, 0)');
        ctx.fillStyle = irisBloomGrad;
        ctx.fillRect(-ex * 1.15, -ey * 1.3, ex * 2.3, ey * 2.6);
      }

      ctx.restore(); // end eye clip
    }

    // E2. Cutscene Expanding Opalescent Luminous Ripple Ring sweeping outward across the eye
    if (bloom > 0.01 && rippleT > 0.005 && rippleT < 0.995) {
      const ringRx = lerp(ey * 0.22, ex * 2.55, rippleT);
      const ringRy = lerp(ey * 0.18, ey * 2.35, rippleT);
      const ringA = Math.sin(rippleT * Math.PI) * (0.58 + L * 0.24) * coronaDim;
      if (ringA > 0.01) {
        ctx.save();
        ctx.strokeStyle = `rgba(255, 236, 206, ${ringA.toFixed(3)})`;
        ctx.lineWidth = Math.max(1.5, ex * 0.026 * (1 - rippleT * 0.65));
        ctx.beginPath();
        ctx.ellipse(0, 0, ringRx, ringRy, 0, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = `rgba(232, 184, 246, ${(ringA * 0.65).toFixed(3)})`;
        ctx.lineWidth = Math.max(0.9, ex * 0.014 * (1 - rippleT * 0.55));
        ctx.beginPath();
        ctx.ellipse(0, 0, ringRx * 0.86, ringRy * 0.86, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // F. Soft Atmospheric Glow along eyelid margin (or smoldering shut crease during Blink!)
    if (blinkAmt > 0.35) {
      const seamA = clamp((blinkAmt - 0.35) / 0.65, 0, 1) * (0.38 + warmth * 0.28);
      ctx.strokeStyle = `rgba(${Math.round(lerp(242, 250, L))}, ${Math.round(lerp(128, 182, L))}, ${Math.round(lerp(78, 168, L))}, ${seamA.toFixed(3)})`;
      ctx.lineWidth = Math.max(1.2, ex * 0.014);
      ctx.beginPath();
      ctx.moveTo(-ex * 0.96, 0);
      ctx.quadraticCurveTo(0, ey * 0.08, ex * 0.96, 0);
      ctx.stroke();
    } else {
      const rimBlurGrad = ctx.createRadialGradient(0, 0, ey * 0.62, 0, 0, ex * 1.18);
      rimBlurGrad.addColorStop(0.0, 'rgba(255, 206, 134, 0)');
      rimBlurGrad.addColorStop(
        0.58,
        `rgba(${Math.round(lerp(246, 255, L))}, ${Math.round(lerp(152, 204, L))}, ${Math.round(lerp(92, 178, L))}, ${((0.12 + warmth * 0.14 + L * 0.08) * coronaDim).toFixed(3)})`
      );
      rimBlurGrad.addColorStop(1.0, `rgba(${Math.round(lerp(130, 198, L))}, ${Math.round(lerp(48, 148, L))}, ${Math.round(lerp(76, 224, L))}, 0)`);
      ctx.fillStyle = rimBlurGrad;
      ctx.beginPath();
      ctx.ellipse(0, 0, ex * 1.18, ey * 1.36, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // G. Volumetric Cosmic Brow & Horizon Dust-Veil Clouds (Heavy Storm -> Silky Backlit Sunset Cirrus)
    // Still sweep fully shut when The Mother's Blink triggers (blinkAmt > 0)!
    const upperCloseDrop = blinkAmt * 0.64 + blinkTele * 0.12 - L * 0.18 * (1 - blinkAmt);
    const lowerCloseLift = blinkAmt * 0.56;
    const browDarkBoost = 1 + blinkTele * 0.14 + blinkAmt * 0.24;
    const stormFade = lerp(1.0, 0.38, L * (1 - blinkAmt));
    const cirrusStretchX = lerp(1.0, 1.16, L * (1 - blinkAmt));
    const cirrusThinY = lerp(1.0, 0.54, L * (1 - blinkAmt));

    for (let i = 0; i < this._upperBrowClouds.length; i++) {
      const c = this._upperBrowClouds[i];
      const dx = Math.sin(time * c.drift + c.phase) * ex * 0.06;
      const cx = c.ox * ex + dx;
      const cy = (c.oy + upperCloseDrop) * ey;
      const crx = c.rx * ex * (1 + blinkAmt * 0.16) * cirrusStretchX;
      const cry = c.ry * ey * (1 + blinkAmt * 0.42) * cirrusThinY;

      const litA = (0.18 + warmth * 0.16 + L * 0.14) * (1 - blinkAmt * 0.65);
      if (litA > 0.02) {
        const litGrad = ctx.createRadialGradient(cx, cy + cry * 0.36, 0, cx, cy + cry * 0.36, crx * 0.85);
        litGrad.addColorStop(0.0, `rgba(${Math.round(lerp(246, 255, L))}, ${Math.round(lerp(146, 214, L))}, ${Math.round(lerp(86, 178, L))}, ${litA.toFixed(3)})`);
        litGrad.addColorStop(1.0, 'rgba(200, 82, 74, 0)');
        ctx.fillStyle = litGrad;
        ctx.beginPath();
        ctx.ellipse(cx, cy + cry * 0.34, crx * 0.88, cry * 0.65, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      const baseCloudR = lerp(18, 52, warmth);
      const baseCloudG = lerp(12, 22, warmth);
      const baseCloudB = lerp(34, 44, warmth);
      const cloudR = Math.round(lerp(baseCloudR, 152, L * (1 - blinkAmt * 0.7)) * (1 - blinkAmt * 0.25));
      const cloudG = Math.round(lerp(baseCloudG, 108, L * (1 - blinkAmt * 0.7)) * (1 - blinkAmt * 0.25));
      const cloudB = Math.round(lerp(baseCloudB, 146, L * (1 - blinkAmt * 0.7)) * (1 - blinkAmt * 0.18));
      const cGrad = ctx.createRadialGradient(cx, cy, cry * 0.12, cx, cy, crx);
      cGrad.addColorStop(0.0, `rgba(${cloudR},${cloudG},${cloudB},${Math.min(0.95, c.dark * 0.74 * stormFade * browDarkBoost).toFixed(3)})`);
      cGrad.addColorStop(0.55, `rgba(${Math.min(255, cloudR + 22)},${Math.min(255, cloudG + 14)},${Math.min(255, cloudB + 16)},${Math.min(0.82, c.dark * 0.42 * stormFade * browDarkBoost).toFixed(3)})`);
      cGrad.addColorStop(1.0, `rgba(${cloudR},${cloudG},${cloudB},0)`);
      ctx.fillStyle = cGrad;
      ctx.beginPath();
      ctx.ellipse(cx, cy, crx, cry, -0.05, 0, Math.PI * 2);
      ctx.fill();
    }

    for (let i = 0; i < this._lowerMistClouds.length; i++) {
      const c = this._lowerMistClouds[i];
      const dx = Math.cos(time * Math.abs(c.drift) + c.phase) * ex * 0.08;
      const cx = c.ox * ex + dx;
      const cy = (c.oy - lowerCloseLift) * ey;
      const crx = c.rx * ex * (1 + blinkAmt * 0.15) * lerp(1.0, 1.08, L);
      const cry = c.ry * ey * (1 + blinkAmt * 0.38) * lerp(1.0, 0.72, L * (1 - blinkAmt));

      const baseMR = lerp(48, 158, warmth);
      const baseMG = lerp(28, 70, warmth);
      const baseMB = lerp(52, 66, warmth);
      const mR = Math.round(lerp(baseMR, 224, L * (1 - blinkAmt * 0.65)) * (1 - blinkAmt * 0.38));
      const mG = Math.round(lerp(baseMG, 154, L * (1 - blinkAmt * 0.65)) * (1 - blinkAmt * 0.38));
      const mB = Math.round(lerp(baseMB, 174, L * (1 - blinkAmt * 0.65)) * (1 - blinkAmt * 0.28));
      const mGrad = ctx.createRadialGradient(cx, cy, cry * 0.1, cx, cy, crx);
      mGrad.addColorStop(0.0, `rgba(${mR},${mG},${mB},${Math.min(0.90, c.warm * (lerp(0.56, 0.38, L) + blinkAmt * 0.46)).toFixed(3)})`);
      mGrad.addColorStop(0.55, `rgba(${mR},${mG},${mB},${Math.min(0.65, c.warm * (lerp(0.24, 0.18, L) + blinkAmt * 0.26)).toFixed(3)})`);
      mGrad.addColorStop(1.0, `rgba(${mR},${mG},${mB},0)`);
      ctx.fillStyle = mGrad;
      ctx.beginPath();
      ctx.ellipse(cx, cy, crx, cry, 0.04, 0, Math.PI * 2);
      ctx.fill();
    }

    // H. Delicate Celestial Starlight Motes / Luminous Tears drifting from the softening eye (L > 0.20 or bloom)
    const moteVis = clamp(smoothstep(0.20, 0.95, L) + bloom * 0.55, 0, 1.25) * coronaDim;
    if (moteVis > 0.02) {
      const mScale = clamp(ex / 120, 0.45, 1.55);
      for (let i = 0; i < this._lovelyMotes.length; i++) {
        const lm = this._lovelyMotes[i];
        const cyc = lm.driftCycle;
        const life = Math.sin(cyc * Math.PI);
        if (life <= 0.02) continue;

        const sway = Math.sin(time * lm.swayFreq + lm.phase) * lm.swayAmp * ex;
        const mx = lm.originU * ex + sway + lm.side * cyc * ex * 0.18;
        const my = lm.upward
          ? lm.originV * ey - cyc * ey * 1.45
          : lm.originV * ey + cyc * ey * 1.55;
        const mr = lm.radius * mScale * (0.65 + 0.55 * life);
        const ma = clamp(lm.alpha * life * moteVis * 0.78, 0, 0.92);

        const col =
          lm.tintRoll > 0.55
            ? '255, 240, 198'
            : lm.tintRoll > 0.22
              ? '255, 210, 214'
              : '226, 200, 255';
        const mg = ctx.createRadialGradient(mx, my, 0, mx, my, mr * 3.1);
        mg.addColorStop(0.0, `rgba(255, 253, 245, ${ma.toFixed(3)})`);
        mg.addColorStop(0.38, `rgba(${col}, ${(ma * 0.62).toFixed(3)})`);
        mg.addColorStop(1.0, `rgba(${col}, 0)`);
        ctx.fillStyle = mg;
        ctx.beginPath();
        ctx.arc(mx, my, mr * 3.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }
}
