/**
 * Seeded geological 2.5D terrain generator & cached morph mesh (Milestone 2.5):
 *  - 2D quintic gradient noise with per-octave rotation (zero grid artifacts)
 *  - Domain-warped 5-octave fBm + 4-octave softened ridged multifractal noise
 *  - Smooth canyon terracing & flat silt/mineral basin floor shaping
 *  - Precomputed vertex valley Ambient Occlusion (concavity vs. 8 neighbors)
 *  - In-place generational morph buffers (zA/zB, aoA/aoB) with zero-pop commit
 *  - Fast O(1) bilinear `sampleHeight(x, y)` keeping entities flush with quads
 */

const SQRT1_2 = Math.SQRT1_2;
const GRAD_X = [1, -1, 0, 0, SQRT1_2, -SQRT1_2, SQRT1_2, -SQRT1_2];
const GRAD_Y = [0, 0, 1, -1, SQRT1_2, SQRT1_2, -SQRT1_2, -SQRT1_2];

// Per-octave 37° rotation removes axis-aligned noise streaks
const ROT_C = Math.cos(0.646);
const ROT_S = Math.sin(0.646);

// Carefully band-limited octave weights so 50x50 geology reads as smooth eroded earth
const FBM_WEIGHTS = [0.52, 0.25, 0.13, 0.065, 0.03];
const RIDGE_WEIGHTS = [0.55, 0.26, 0.13, 0.06];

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

function fade5(t) {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/**
 * Smooth maximum for flattening sunken valley floors into damp silt/mineral basins.
 */
function smoothMax(a, b, k) {
  const h = clamp(0.5 + (0.5 * (a - b)) / k, 0, 1);
  return lerp(b, a, h) + k * h * (1 - h);
}

/**
 * Smooth terracing function for canyon benches & Piranesi rock strata.
 */
function softStep(value, levels, softness = 0.22) {
  const scaled = value * levels;
  const base = Math.floor(scaled);
  const frac = scaled - base;
  return (base + smoothstep(0.5 - softness, 0.5 + softness, frac)) / levels;
}

/**
 * Continuous 2D quintic gradient noise in approximately [-1, +1].
 */
export function noise2D(x, y, perm) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;

  const X = xi & 255;
  const Y = yi & 255;

  const u = fade5(xf);
  const v = fade5(yf);

  const g00 = perm[perm[X] + Y] & 7;
  const g10 = perm[perm[X + 1] + Y] & 7;
  const g01 = perm[perm[X] + Y + 1] & 7;
  const g11 = perm[perm[X + 1] + Y + 1] & 7;

  const n00 = GRAD_X[g00] * xf + GRAD_Y[g00] * yf;
  const n10 = GRAD_X[g10] * (xf - 1) + GRAD_Y[g10] * yf;
  const n01 = GRAD_X[g01] * xf + GRAD_Y[g01] * (yf - 1);
  const n11 = GRAD_X[g11] * (xf - 1) + GRAD_Y[g11] * (yf - 1);

  const nx0 = n00 + (n10 - n00) * u;
  const nx1 = n01 + (n11 - n01) * u;
  return nx0 + (nx1 - nx0) * v;
}

/**
 * Octave-rotated multi-octave fractal Brownian motion (up to 5 octaves).
 */
function fbm2D(x, y, perm, octaves = 5, lacunarity = 1.88) {
  let sum = 0;
  let norm = 0;
  let px = x;
  let py = y;

  for (let o = 0; o < octaves; o++) {
    const w = FBM_WEIGHTS[o];
    sum += noise2D(px, py, perm) * w;
    norm += w;
    const nx = (px * ROT_C - py * ROT_S) * lacunarity;
    const ny = (px * ROT_S + py * ROT_C) * lacunarity;
    px = nx + 7.13;
    py = ny - 4.27;
  }

  return sum / norm;
}

/**
 * Softened 4-octave ridged multifractal noise producing eroded tectonic ridges
 * and branching spurs without spiky low-poly aliasing.
 */
function ridgedFbm2D(x, y, perm, octaves = 4, lacunarity = 1.90) {
  let sum = 0;
  let norm = 0;
  let signalWeight = 1.0;
  let px = x;
  let py = y;

  for (let o = 0; o < octaves; o++) {
    const w = RIDGE_WEIGHTS[o];
    const n = noise2D(px, py, perm);
    // Smooth softened crease avoids needle-sharp aliasing on 50x50 grid
    const ridge = Math.pow(Math.max(0, 1 - Math.sqrt(n * n + 0.008)), 1.65);
    const weighted = ridge * signalWeight;
    sum += weighted * w;
    norm += w;
    signalWeight = clamp(ridge * 1.4, 0.30, 1.0);

    const nx = (px * ROT_C - py * ROT_S) * lacunarity;
    const ny = (px * ROT_S + py * ROT_C) * lacunarity;
    px = nx - 5.41;
    py = ny + 8.19;
  }

  return sum / norm;
}

/**
 * Computes plateau interior weight in [0, 1].
 * 1.0 inside the main plateau, fading smoothly to 0.0 at the outer rim.
 */
export function getEdgeFade(x, y, terrainCfg) {
  const half = terrainCfg.worldHalfSize;
  const nx = x / half;
  const ny = y / half;
  const radial = Math.hypot(nx, ny);
  const chebyshev = Math.max(Math.abs(nx), Math.abs(ny));
  const dist = radial * 0.62 + chebyshev * 0.38;
  return 1 - smoothstep(terrainCfg.edgeFadeStart, 1.02, dist);
}

/**
 * Evaluates deterministic geological height for a given WorldSpec at world (x, y).
 */
export function sampleWorldHeight(x, y, terrainCfg, worldSpec) {
  const geo = worldSpec.geology;
  const perm = worldSpec.perm;
  const amp = terrainCfg.amplitude;

  // 1. Low-frequency 2-octave domain warp for organic eroded valleys & folded strata
  const ws = 0.065;
  const qx = fbm2D(x * ws + geo.warpOffX, y * ws + geo.warpOffY, perm, 2, 1.85);
  const qy = fbm2D(x * ws + geo.warpOffX + 19.3, y * ws + geo.warpOffY - 13.7, perm, 2, 1.85);

  const wx = (x + qx * geo.warpStrength) * geo.baseScale + geo.offX;
  const wy = (y + qy * geo.warpStrength) * geo.baseScale + geo.offY;

  // 2. Combine 5-octave eroded fBm with 4-octave ridged multifractal spines
  const fbm = fbm2D(wx, wy, perm, 5, 1.88);
  const ridge = ridgedFbm2D(wx * 1.08 + 11.4, wy * 1.08 - 9.2, perm, 4, 1.90);

  let h = fbm * geo.fbmWeight * 1.25 + (ridge - 0.44) * geo.ridgedWeight * 1.55;

  // 3. Optional canyon benches / Piranesi rock terracing
  if (geo.terraceStrength > 0.01) {
    const terraced = softStep(h, geo.terraceLevels, 0.22);
    h = lerp(h, terraced, geo.terraceStrength);
  }

  // 4. Soft basin floor flattening for low damp silt beds & mineral pools
  h = smoothMax(h, geo.basinFloor, 0.16);

  // Gentle sweeping opening valley corridor on Gen 1 framing the sunset eye vista ahead
  if (worldSpec.generation === 1) {
    const dSpawn = x * x * 0.45 + (y + 2.5) ** 2 * 0.28;
    h -= 0.22 * Math.exp(-dSpawn / 26.0);
  }

  const fade = getEdgeFade(x, y, terrainCfg);
  return h * amp * (0.25 + 0.75 * fade) - terrainCfg.edgeDropDepth * (1 - fade);
}

/**
 * Cached geological TerrainMesh supporting unlimited generational transitions
 * with zero steady-state recalculation and zero per-frame allocations.
 */
export class TerrainMesh {
  constructor(terrainCfg, worldState) {
    this.vertices = [];
    this.projected = [];
    this.quads = [];
    this.resolution = 0;
    this.cellSize = 0;
    this.minCoord = 0;
    this._lastAmp = terrainCfg.amplitude;
    this._scratchZ = null;
    this._shadowScratch = null;
    this.rebuild(terrainCfg, worldState);
  }

  /**
   * Samples worldSpec heights into vertex buffer slot ('A' or 'B'),
   * applies one light erosion smoothing pass, and precomputes vertex valley AO.
   */
  _populateSlot(slot, terrainCfg, worldSpec) {
    const N = this.resolution;
    const vertsPerRow = N + 1;
    const step = this.cellSize;
    const verts = this.vertices;
    const total = verts.length;

    if (!this._scratchZ || this._scratchZ.length !== total) {
      this._scratchZ = new Float32Array(total);
    }
    const rawZ = this._scratchZ;

    // 1. Sample geological heightfield
    for (let i = 0; i < total; i++) {
      const v = verts[i];
      rawZ[i] = sampleWorldHeight(v.x, v.y, terrainCfg, worldSpec);
    }

    // 2. One light 0.12-weight fluvial erosion pass removes sub-grid spikes while keeping ridges crisp
    const zField = slot === 'A' ? 'zA' : 'zB';
    const aoField = slot === 'A' ? 'aoA' : 'aoB';

    for (let j = 0; j <= N; j++) {
      for (let i = 0; i <= N; i++) {
        const idx = j * vertsPerRow + i;
        if (i === 0 || j === 0 || i === N || j === N) {
          verts[idx][zField] = rawZ[idx];
        } else {
          const avg =
            (rawZ[idx - 1] +
              rawZ[idx + 1] +
              rawZ[idx - vertsPerRow] +
              rawZ[idx + vertsPerRow] +
              rawZ[idx - vertsPerRow - 1] +
              rawZ[idx - vertsPerRow + 1] +
              rawZ[idx + vertsPerRow - 1] +
              rawZ[idx + vertsPerRow + 1]) *
            0.125;
          verts[idx][zField] = rawZ[idx] * 0.88 + avg * 0.12;
        }
      }
    }

    // 3. Precompute vertex valley Ambient Occlusion by comparing height vs. 8 neighbors
    const invNorm = 1 / Math.max(step * 0.85, 0.2);
    for (let j = 0; j <= N; j++) {
      for (let i = 0; i <= N; i++) {
        const idx = j * vertsPerRow + i;
        let sum = 0;
        let count = 0;
        for (let dj = -1; dj <= 1; dj++) {
          const nj = j + dj;
          if (nj < 0 || nj > N) continue;
          const rowOff = nj * vertsPerRow;
          for (let di = -1; di <= 1; di++) {
            if (di === 0 && dj === 0) continue;
            const ni = i + di;
            if (ni < 0 || ni > N) continue;
            sum += verts[rowOff + ni][zField];
            count++;
          }
        }
        const avgNbr = count > 0 ? sum / count : verts[idx][zField];
        const concavity = (avgNbr - verts[idx][zField]) * invNorm;
        verts[idx][aoField] = clamp(1.0 - Math.max(0, concavity) * 0.55, 0.42, 1.0);
      }
    }
  }

  _refreshOriginDistances(originX, originY) {
    const verts = this.vertices;
    for (let i = 0; i < verts.length; i++) {
      const v = verts[i];
      v.distFromOrigin = Math.hypot(v.x - originX, v.y - originY);
    }
    const quads = this.quads;
    for (let q = 0; q < quads.length; q++) {
      const quad = quads[q];
      quad.distFromOrigin = Math.hypot(quad.cx - originX, quad.cy - originY);
    }
  }

  /**
   * Allocates vertex/quad arrays when initialized or when Grid Resolution changes.
   */
  rebuild(terrainCfg, worldState) {
    const N = Math.max(12, Math.round(terrainCfg.gridResolution));
    const half = terrainCfg.worldHalfSize;
    const size = half * 2;
    const step = size / N;
    const vertsPerRow = N + 1;

    this.resolution = N;
    this.cellSize = step;
    this.minCoord = -half;
    this._lastAmp = terrainCfg.amplitude;

    const vertices = new Array(vertsPerRow * vertsPerRow);
    const projected = new Array(vertsPerRow * vertsPerRow);

    for (let j = 0; j <= N; j++) {
      const y = -half + j * step;
      for (let i = 0; i <= N; i++) {
        const x = -half + i * step;
        const idx = j * vertsPerRow + i;
        vertices[idx] = {
          x,
          y,
          z: 0,
          zA: 0,
          zB: 0,
          ao: 1,
          aoA: 1,
          aoB: 1,
          distFromOrigin: 0,
        };
        projected[idx] = {
          cx: 0,
          cy: 0,
          cz: 0,
          sx: 0,
          sy: 0,
          scale: 0,
          depth: 0,
          visible: false,
        };
      }
    }

    const quads = new Array(N * N);
    let qIdx = 0;

    for (let j = 0; j < N; j++) {
      const yBack = -half + j * step;
      for (let i = 0; i < N; i++) {
        const v00 = j * vertsPerRow + i;
        const v10 = v00 + 1;
        const v01 = (j + 1) * vertsPerRow + i;
        const v11 = v01 + 1;

        const p00 = vertices[v00];
        const p10 = vertices[v10];
        const p11 = vertices[v11];
        const p01 = vertices[v01];

        const cx = (p00.x + p10.x + p11.x + p01.x) * 0.25;
        const cy = (p00.y + p10.y + p11.y + p01.y) * 0.25;
        const edgeFade = getEdgeFade(cx, cy, terrainCfg);

        // Deterministic micro-grain hash per quad in [-1, 1] for tactile rock/moss variation
        const hash = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
        const microVar = (hash - Math.floor(hash)) * 2 - 1;

        quads[qIdx++] = {
          type: 'quad',
          v00,
          v10,
          v11,
          v01,
          cx,
          cy,
          cz: 0,
          nx: 0,
          ny: 0,
          nz: 1,
          normHeight: 0.5,
          ao: 1,
          shadow: 1.0,
          microVar,
          edgeFade,
          distFromOrigin: 0,
          localMorph: 0,
          rippleGlow: 0,
          sortKey: yBack,
        };
      }
    }

    this.vertices = vertices;
    this.projected = projected;
    this.quads = quads;
    this._shadowScratch = new Float32Array(N * N);

    this._populateSlot('A', terrainCfg, worldState.currentWorld);
    if (worldState.nextWorld) {
      this._populateSlot('B', terrainCfg, worldState.nextWorld);
    } else {
      for (let i = 0; i < vertices.length; i++) {
        vertices[i].zB = vertices[i].zA;
        vertices[i].aoB = vertices[i].aoA;
      }
    }

    this._refreshOriginDistances(worldState.originX, worldState.originY);
    this._applyStateAndNormals(terrainCfg, worldState);
  }

  /**
   * Populates incoming world slot B and refreshes wave-origin distances in-place.
   */
  prepareNextWorld(terrainCfg, worldState) {
    if (!worldState.nextWorld) return;
    this._populateSlot('B', terrainCfg, worldState.nextWorld);
    this._refreshOriginDistances(worldState.originX, worldState.originY);
    this._applyStateAndNormals(terrainCfg, worldState);
  }

  /**
   * Fast in-place radial-wave morph update (called ONLY while worldState.isMorphing).
   */
  updateMorph(terrainCfg, worldState) {
    this._applyStateAndNormals(terrainCfg, worldState);
  }

  /**
   * Atomic zero-pop commit when morph completes: promotes B -> A in-place.
   */
  commitNextWorld(terrainCfg) {
    const verts = this.vertices;
    for (let i = 0; i < verts.length; i++) {
      const v = verts[i];
      v.zA = v.zB;
      v.z = v.zB;
      v.aoA = v.aoB;
      v.ao = v.aoB;
    }

    const quads = this.quads;
    const normScale = Math.max(terrainCfg.amplitude * 1.15, 0.75);
    for (let q = 0; q < quads.length; q++) {
      const quad = quads[q];
      this._updateSingleQuadGeometry(quad, verts, normScale);
      quad.localMorph = 0;
      quad.rippleGlow = 0;
    }
  }

  /**
   * Recomputes heights and AO in-place when Hill Amplitude slider changes.
   */
  recomputeAmplitude(terrainCfg, worldState) {
    this._lastAmp = terrainCfg.amplitude;
    this._populateSlot('A', terrainCfg, worldState.currentWorld);
    if (worldState.nextWorld) {
      this._populateSlot('B', terrainCfg, worldState.nextWorld);
    } else {
      const verts = this.vertices;
      for (let i = 0; i < verts.length; i++) {
        verts[i].zB = verts[i].zA;
        verts[i].aoB = verts[i].aoA;
      }
    }
    this._applyStateAndNormals(terrainCfg, worldState);
  }

  _updateSingleQuadGeometry(quad, verts, normScale) {
    const p00 = verts[quad.v00];
    const p10 = verts[quad.v10];
    const p11 = verts[quad.v11];
    const p01 = verts[quad.v01];

    const d1x = p11.x - p00.x;
    const d1y = p11.y - p00.y;
    const d1z = p11.z - p00.z;

    const d2x = p01.x - p10.x;
    const d2y = p01.y - p10.y;
    const d2z = p01.z - p10.z;

    const nx = d1y * d2z - d1z * d2y;
    const ny = d1z * d2x - d1x * d2z;
    const nz = d1x * d2y - d1y * d2x;
    const len = Math.hypot(nx, ny, nz) || 1;
    quad.nx = nx / len;
    quad.ny = ny / len;
    quad.nz = nz / len;

    const cz = (p00.z + p10.z + p11.z + p01.z) * 0.25;
    quad.cz = cz;
    quad.normHeight = clamp((cz / normScale) * 0.5 + 0.5, 0, 1);
    quad.ao = (p00.ao + p10.ao + p11.ao + p01.ao) * 0.25;
  }

  _applyStateAndNormals(terrainCfg, worldState) {
    const verts = this.vertices;
    const quads = this.quads;
    const normScale = Math.max(terrainCfg.amplitude * 1.15, 0.75);
    const morphing = worldState && worldState.isMorphing && worldState.nextWorld;

    if (!morphing) {
      for (let i = 0; i < verts.length; i++) {
        const v = verts[i];
        v.z = v.zA;
        v.ao = v.aoA;
      }
      for (let q = 0; q < quads.length; q++) {
        const quad = quads[q];
        this._updateSingleQuadGeometry(quad, verts, normScale);
        quad.localMorph = 0;
        quad.rippleGlow = 0;
      }
      return;
    }

    for (let i = 0; i < verts.length; i++) {
      const v = verts[i];
      const t = worldState.getLocalMorphByDist(v.distFromOrigin);
      v.z = v.zA + (v.zB - v.zA) * t;
      v.ao = v.aoA + (v.aoB - v.aoA) * t;
    }

    for (let q = 0; q < quads.length; q++) {
      const quad = quads[q];
      this._updateSingleQuadGeometry(quad, verts, normScale);
      quad.localMorph = worldState.getLocalMorphByDist(quad.distFromOrigin);
      quad.rippleGlow = worldState.getRippleGlowByDist(quad.distFromOrigin);
    }
  }

  /**
   * Fast O(1) bilinear height lookup from the cached terrain vertex grid.
   * Keeps orb, NPC, statues, and shadows 100% flush with rendered quad faces.
   */
  sampleHeight(x, y) {
    return this.sampleHeightSlot(x, y, 'current');
  }

  /**
   * Slot-aware O(1) bilinear height lookup ('current', 'A', or 'B') so incoming
   * monuments/shadows sample `nextWorld` heights accurately before a morph begins.
   */
  sampleHeightSlot(x, y, slot = 'current') {
    const N = this.resolution;
    const step = this.cellSize;
    const gx = clamp((x - this.minCoord) / step, 0, N - 1e-4);
    const gy = clamp((y - this.minCoord) / step, 0, N - 1e-4);

    const i0 = Math.floor(gx);
    const j0 = Math.floor(gy);
    const fx = gx - i0;
    const fy = gy - j0;

    const vertsPerRow = N + 1;
    const verts = this.vertices;
    const idx00 = j0 * vertsPerRow + i0;

    let z00;
    let z10;
    let z01;
    let z11;
    if (slot === 'A') {
      z00 = verts[idx00].zA;
      z10 = verts[idx00 + 1].zA;
      z01 = verts[idx00 + vertsPerRow].zA;
      z11 = verts[idx00 + vertsPerRow + 1].zA;
    } else if (slot === 'B') {
      z00 = verts[idx00].zB;
      z10 = verts[idx00 + 1].zB;
      z01 = verts[idx00 + vertsPerRow].zB;
      z11 = verts[idx00 + vertsPerRow + 1].zB;
    } else {
      z00 = verts[idx00].z;
      z10 = verts[idx00 + 1].z;
      z01 = verts[idx00 + vertsPerRow].z;
      z11 = verts[idx00 + vertsPerRow + 1].z;
    }

    const zx0 = z00 + (z10 - z00) * fx;
    const zx1 = z01 + (z11 - z01) * fx;
    return zx0 + (zx1 - zx0) * fy;
  }

  /**
   * Fast cached lookup of elevation, slope normal nz, normalized height, and edgeFade
   * at world (x, y) — used by FloraField and StatueField.
   */
  sampleSurfaceInfo(x, y, out) {
    return this.sampleSurfaceInfoSlot(x, y, 'current', out);
  }

  sampleSurfaceInfoSlot(x, y, slot = 'current', out) {
    const N = this.resolution;
    const step = this.cellSize;
    const i = clamp(Math.floor((x - this.minCoord) / step), 0, N - 1);
    const j = clamp(Math.floor((y - this.minCoord) / step), 0, N - 1);
    const quad = this.quads[j * N + i];
    const z = this.sampleHeightSlot(x, y, slot);
    out.z = z;
    out.nz = quad ? quad.nz : 1;
    if (slot === 'current') {
      out.normHeight = quad ? quad.normHeight : 0.5;
    } else {
      const normScale = Math.max(this._lastAmp * 1.15, 0.75);
      out.normHeight = clamp((z / normScale) * 0.5 + 0.5, 0, 1);
    }
    out.edgeFade = quad ? quad.edgeFade : 0;
    return out;
  }

  /**
   * Returns the back edge y_j of the terrain row containing worldY.
   */
  getRowBackY(worldY) {
    const row = Math.floor((worldY - this.minCoord) / this.cellSize);
    return this.minCoord + row * this.cellSize;
  }
}
