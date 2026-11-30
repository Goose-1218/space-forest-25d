/**
 * Application entry point (Milestone 6):
 *  - High-DPI full-viewport 3D-perspective 2D-canvas loop (locked 60fps, clamped dt)
 *  - Always-on-reload skippable obsidian-glass Field Guide (zero persistence)
 *  - Progressive session-only "Lovely Eye" Mother Star evolution (resets to 0% on reload)
 *  - 3-phase skyward level-transformation cutscene with valley sightline crane clearance,
 *    Far Orbit telephoto FOV zoom, luminous iris bloom ripple, and safe skip/morph decoupling
 */

import { config, DEFAULTS } from './config.js';
import { WorldState } from './worldState.js';
import { TerrainMesh } from './terrain.js';
import { Camera } from './projection.js';
import { PlayerOrb } from './player.js';
import { PortalBackdrop } from './portal.js';
import { StatueField } from './statues.js';
import { FloraField } from './flora.js';
import { CornerNpc } from './npc.js';
import { SonarSystem } from './sonar.js';
import { PuzzleSystem } from './puzzle.js';
import { Renderer } from './renderer.js';
import { GuideOverlay } from './guide.js';
import { CutsceneController } from './cutscene.js';

const canvas = document.getElementById('scene');
const ctx = canvas.getContext('2d', { alpha: false });

const worldState = new WorldState(config.worldMorph, config.terrain);
const terrain = new TerrainMesh(config.terrain, worldState);
const player = new PlayerOrb(config.player, terrain);
const camera = new Camera(player, terrain, config.camera);
const portal = new PortalBackdrop(config.atmosphere);
portal._updateCelestialBasis(worldState);

const initialStarDir = portal.getShadowDirectionForSpec(
  worldState.currentWorld.starAzimuth,
  worldState.currentWorld.orbitalDistance,
  worldState.currentWorld.isPerigeeEclipse,
  config.lighting.lightAngleDeg
);
const statueField = new StatueField(
  config.terrain,
  terrain,
  worldState,
  { x: player.x, y: player.y },
  initialStarDir
);
const floraField = new FloraField(
  config.flora,
  config.terrain,
  terrain,
  worldState,
  { x: player.x, y: player.y },
  statueField.currentStatues
);
const npc = new CornerNpc(config.worldMorph, terrain, worldState);
const sonar = new SonarSystem(config.sonar);
const puzzle = new PuzzleSystem();
const renderer = new Renderer(config.atmosphere);
const guide = new GuideOverlay();
const cutscene = new CutsceneController();

function syncInputLock() {
  const locked = guide.isOpen || cutscene.isActive;
  player.setInputLocked(locked);
  if (locked && dragActive) {
    dragActive = false;
    camera.isDraggingLook = false;
  }
}

guide.onStateChange = () => {
  syncInputLock();
};

cutscene.onStateChange = () => {
  syncInputLock();
  syncWorldReadout();
};

// Bake initial directional ground shadow map for Gen 1
puzzle.resetForGeneration(
  terrain,
  statueField.currentStatues,
  portal.getShadowDirection(config.lighting.lightAngleDeg),
  config.terrain.worldHalfSize,
  worldState.generation,
  worldState.getOrbitalDistance(),
  worldState.isPerigeeEclipse(),
  config.puzzle
);

player.onSonarPulse = () => {
  if (guide.isOpen || cutscene.isActive) return;
  puzzle.onSpacePulse(player, statueField, npc, sonar, worldState, terrain, config);
  sonar.emit(player.x, player.y, player.z);
  syncPuzzleReadouts();
};

npc.onRequestShift = (x, y) => {
  startLevelShift(x, y, { playCutscene: true });
};

// Optional smooth pointer-drag camera look on canvas (disabled during Field Guide & Cutscene)
let dragActive = false;
let lastPtrX = 0;
let lastPtrY = 0;

syncInputLock();

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || guide.isOpen || cutscene.isActive) return;
  dragActive = true;
  camera.isDraggingLook = true;
  lastPtrX = e.clientX;
  lastPtrY = e.clientY;
  canvas.setPointerCapture(e.pointerId);
});

canvas.addEventListener('pointermove', (e) => {
  if (!dragActive) return;
  const dx = e.clientX - lastPtrX;
  const dy = e.clientY - lastPtrY;
  lastPtrX = e.clientX;
  lastPtrY = e.clientY;
  camera.addLookOffset(dx * 0.0045, -dy * 0.0025);
});

function endDrag(e) {
  if (!dragActive) return;
  dragActive = false;
  camera.isDraggingLook = false;
  if (canvas.hasPointerCapture(e.pointerId)) {
    canvas.releasePointerCapture(e.pointerId);
  }
}
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

// --- High-DPI Resize Handling ---

let viewportWidth = window.innerWidth;
let viewportHeight = window.innerHeight;

function resizeCanvas() {
  viewportWidth = window.innerWidth;
  viewportHeight = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);

  canvas.width = Math.max(1, Math.floor(viewportWidth * dpr));
  canvas.height = Math.max(1, Math.floor(viewportHeight * dpr));
  canvas.style.width = `${viewportWidth}px`;
  canvas.style.height = `${viewportHeight}px`;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

resizeCanvas();
window.addEventListener('resize', resizeCanvas);

// --- Live Visual Tuning Panel (toggled with 'D'), Orbital Telemetry & Vigil Pips ---

const orbitalText = document.getElementById('orbital-text');
const vigilPips = [
  document.getElementById('vigil-pip-0'),
  document.getElementById('vigil-pip-1'),
  document.getElementById('vigil-pip-2'),
];
const tuningPanel = document.getElementById('tuning-panel');
const sliderFov = document.getElementById('slider-fov');
const sliderCamDist = document.getElementById('slider-cam-dist');
const sliderCamHeight = document.getElementById('slider-cam-height');
const sliderAmplitude = document.getElementById('slider-amplitude');
const sliderResolution = document.getElementById('slider-resolution');
const sliderLight = document.getElementById('slider-light');
const sliderOrbit = document.getElementById('slider-orbit');
const sliderDuration = document.getElementById('slider-duration');
const btnOpenGuide = document.getElementById('btn-open-guide');
const btnReset = document.getElementById('btn-reset');
const btnForceBlink = document.getElementById('btn-force-blink');
const btnSolveVigil = document.getElementById('btn-solve-vigil');
const btnCutsceneShift = document.getElementById('btn-cutscene-shift');
const btnTriggerShift = document.getElementById('btn-trigger-shift');

const valFov = document.getElementById('val-fov');
const valCamDist = document.getElementById('val-cam-dist');
const valCamHeight = document.getElementById('val-cam-height');
const valAmplitude = document.getElementById('val-amplitude');
const valResolution = document.getElementById('val-resolution');
const valLight = document.getElementById('val-light');
const valOrbit = document.getElementById('val-orbit');
const valDuration = document.getElementById('val-duration');
const valGeneration = document.getElementById('val-generation');
const valBiome = document.getElementById('val-biome');
const valFps = document.getElementById('val-fps');
const valGazeState = document.getElementById('val-gaze-state');
const valBlinkState = document.getElementById('val-blink-state');
const valWarmth = document.getElementById('val-warmth');
const valLoveliness = document.getElementById('val-loveliness');

// Cached DOM strings to prevent unnecessary DOM churn inside the 60fps loop
let lastWatchedStr = '';
let lastBlinkStr = '';
let lastWarmthPct = -1;
let lastLovelinessPct = -1;
let lastAttunedCount = -1;
let lastOrbTelemetry = '';

function syncPuzzleReadouts() {
  const watchedStr = puzzle.isOrbWatched ? 'Watched' : 'Sheltered';
  if (watchedStr !== lastWatchedStr) {
    lastWatchedStr = watchedStr;
    valGazeState.textContent = watchedStr;
    valGazeState.classList.toggle('is-watched', puzzle.isOrbWatched);
    valGazeState.classList.toggle('is-sheltered', !puzzle.isOrbWatched);
  }

  const blinkStr = puzzle.getBlinkLabel();
  if (blinkStr !== lastBlinkStr) {
    lastBlinkStr = blinkStr;
    valBlinkState.textContent = blinkStr;
    valBlinkState.classList.toggle('is-blinking', blinkStr === 'Blinking' || blinkStr === 'Telegraph');
    valBlinkState.classList.toggle('is-sigh', blinkStr === 'Solar Sigh');
  }

  const warmthPct = Math.round(puzzle.warmthCharge * 100);
  if (warmthPct !== lastWarmthPct) {
    lastWarmthPct = warmthPct;
    valWarmth.textContent = `Warmth ${warmthPct}%`;
    valWarmth.classList.toggle('is-warm', warmthPct >= 25);
  }

  const lovelyPct = Math.round(worldState.getLoveliness() * 100);
  if (lovelyPct !== lastLovelinessPct) {
    lastLovelinessPct = lovelyPct;
    valLoveliness.textContent = `${lovelyPct}%`;
  }

  if (puzzle.attunedCount !== lastAttunedCount) {
    lastAttunedCount = puzzle.attunedCount;
    for (let i = 0; i < vigilPips.length; i++) {
      vigilPips[i].classList.toggle('is-lit', i < puzzle.attunedCount);
    }
    btnSolveVigil.disabled = puzzle.sentinelUnlocked || worldState.isMorphing || cutscene.isActive;
  }
}

function syncOrbitalReadouts() {
  const orb = worldState.getOrbitalDistance();
  const auStr = worldState.getAuString();
  const tel = worldState.getOrbitTelemetry();
  if (tel !== lastOrbTelemetry) {
    lastOrbTelemetry = tel;
    orbitalText.textContent = tel;
  }
  valOrbit.textContent = auStr;
  if (document.activeElement !== sliderOrbit) {
    sliderOrbit.value = String(Math.round(orb * 100));
  }
}

function syncWorldReadout() {
  const active = worldState.isMorphing && worldState.nextWorld ? worldState.nextWorld : worldState.currentWorld;
  const busy = worldState.isMorphing || cutscene.isActive;
  valGeneration.textContent = `Gen ${active.generation} · ${active.seedHex}`;
  valBiome.textContent = worldState.isMorphing
    ? `Shifting -> ${active.biomeName}`
    : active.biomeName;
  btnCutsceneShift.disabled = busy;
  btnCutsceneShift.textContent = cutscene.isActive ? 'Playing...' : 'Play Shift Cutscene';
  btnTriggerShift.disabled = busy;
  btnTriggerShift.textContent = worldState.isMorphing ? 'Shifting...' : 'Quick Shift';
  btnSolveVigil.disabled = puzzle.sentinelUnlocked || busy;
  syncOrbitalReadouts();
  syncPuzzleReadouts();
}

function syncHudOutputs() {
  sliderFov.value = String(config.camera.fovDeg);
  valFov.textContent = `${Math.round(config.camera.fovDeg)}°`;

  sliderCamDist.value = String(config.camera.followDistance);
  valCamDist.textContent = config.camera.followDistance.toFixed(1);

  sliderCamHeight.value = String(config.camera.followHeight);
  valCamHeight.textContent = config.camera.followHeight.toFixed(1);

  sliderAmplitude.value = String(config.terrain.amplitude);
  valAmplitude.textContent = config.terrain.amplitude.toFixed(2);

  sliderResolution.value = String(config.terrain.gridResolution);
  valResolution.textContent = `${config.terrain.gridResolution}×${config.terrain.gridResolution}`;

  sliderLight.value = String(config.lighting.lightAngleDeg);
  valLight.textContent = `${Math.round(config.lighting.lightAngleDeg)}°`;

  sliderDuration.value = String(worldState.duration);
  valDuration.textContent = `${worldState.duration.toFixed(1)}s`;

  lastAttunedCount = -1;
  lastOrbTelemetry = '';
  lastBlinkStr = '';
  lastLovelinessPct = -1;
  syncWorldReadout();
}

syncHudOutputs();

/**
 * Unified level-shift trigger used by awakened "hello world" contact and D-panel buttons.
 * Runs handleWorldShiftLifecycle() synchronously so slot 'B' terrain is populated before
 * CutsceneController computes valley-clearance crane lift.
 */
function startLevelShift(originX, originY, { playCutscene = true } = {}) {
  if (worldState.isMorphing || cutscene.isActive) return false;
  if (guide.isOpen) {
    guide.dismiss();
  }
  const started = worldState.triggerNewShift(
    originX,
    originY,
    { x: player.x, y: player.y },
    config.terrain,
    { withCutscene: playCutscene }
  );
  if (!started) return false;

  handleWorldShiftLifecycle();
  if (playCutscene) {
    cutscene.start(worldState, camera, terrain, portal);
  }
  syncWorldReadout();
  return true;
}

// Capture-phase key router runs BEFORE PlayerOrb's bubble-phase listener so Space/Enter/Esc
// skips on both Field Guide & Cutscene NEVER fire an accidental frame-1 sonar pulse.
window.addEventListener(
  'keydown',
  (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    if (guide.isOpen) {
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape' || e.key === 'g' || e.key === 'G') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!e.repeat) {
          if (e.code === 'Space') {
            player.suppressSpaceUntilRelease();
          }
          guide.dismiss();
        }
        return;
      }
      if (e.key === 'd' || e.key === 'D') {
        if (!e.repeat) tuningPanel.classList.toggle('is-hidden');
        return;
      }
      return;
    }

    if (cutscene.isActive) {
      if (e.code === 'Space' || e.code === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!e.repeat && cutscene.canSkip()) {
          if (e.code === 'Space') {
            player.suppressSpaceUntilRelease();
          }
          cutscene.skip(worldState, camera);
          syncWorldReadout();
        }
        return;
      }
      if (e.key === 'd' || e.key === 'D') {
        if (!e.repeat) tuningPanel.classList.toggle('is-hidden');
        return;
      }
      return;
    }

    if (e.repeat) return;
    if (document.activeElement && document.activeElement.tagName === 'INPUT') {
      return;
    }

    if (e.key === 'd' || e.key === 'D') {
      tuningPanel.classList.toggle('is-hidden');
    } else if (e.key === 'g' || e.key === 'G') {
      e.preventDefault();
      guide.toggle();
    }
  },
  true
);

sliderFov.addEventListener('input', () => {
  config.camera.fovDeg = Number(sliderFov.value);
  valFov.textContent = `${Math.round(config.camera.fovDeg)}°`;
});

sliderCamDist.addEventListener('input', () => {
  config.camera.followDistance = Number(sliderCamDist.value);
  valCamDist.textContent = config.camera.followDistance.toFixed(1);
});

sliderCamHeight.addEventListener('input', () => {
  config.camera.followHeight = Number(sliderCamHeight.value);
  valCamHeight.textContent = config.camera.followHeight.toFixed(1);
});

sliderAmplitude.addEventListener('input', () => {
  config.terrain.amplitude = Number(sliderAmplitude.value);
  valAmplitude.textContent = config.terrain.amplitude.toFixed(2);
  terrain.recomputeAmplitude(config.terrain, worldState);
  statueField.update(0, terrain, worldState, camera, player);
  floraField.update(terrain, worldState);
  player.syncHeight(terrain);
  puzzle.invalidateShadows();
});

sliderResolution.addEventListener('input', () => {
  config.terrain.gridResolution = Number(sliderResolution.value);
  valResolution.textContent = `${config.terrain.gridResolution}×${config.terrain.gridResolution}`;
  terrain.rebuild(config.terrain, worldState);
  statueField.update(0, terrain, worldState, camera, player);
  floraField.update(terrain, worldState);
  player.syncHeight(terrain);
  puzzle.invalidateShadows();
});

sliderLight.addEventListener('input', () => {
  config.lighting.lightAngleDeg = Number(sliderLight.value);
  valLight.textContent = `${Math.round(config.lighting.lightAngleDeg)}°`;
  puzzle.invalidateShadows();
});

sliderOrbit.addEventListener('input', () => {
  const v = Number(sliderOrbit.value) / 100;
  worldState.setManualOrbitalDistance(v);
  portal._updateCelestialBasis(worldState);
  puzzle.onOrbitChange(v, terrain, statueField, portal, player, worldState, config);
  syncOrbitalReadouts();
  syncPuzzleReadouts();
});

sliderDuration.addEventListener('input', () => {
  const dur = Number(sliderDuration.value);
  config.worldMorph.duration = dur;
  worldState.duration = dur;
  valDuration.textContent = `${dur.toFixed(1)}s`;
});

btnOpenGuide.addEventListener('click', () => {
  if (!cutscene.isActive) {
    guide.open();
  }
  btnOpenGuide.blur();
});

btnForceBlink.addEventListener('click', () => {
  puzzle.forceBlink();
  syncPuzzleReadouts();
  btnForceBlink.blur();
});

btnSolveVigil.addEventListener('click', () => {
  puzzle.solveAll(statueField, npc, sonar, terrain, worldState);
  syncWorldReadout();
  btnSolveVigil.blur();
});

btnCutsceneShift.addEventListener('click', () => {
  startLevelShift(npc.x, npc.y, { playCutscene: true });
  btnCutsceneShift.blur();
});

btnTriggerShift.addEventListener('click', () => {
  startLevelShift(npc.x, npc.y, { playCutscene: false });
  btnTriggerShift.blur();
});

for (const slider of [
  sliderFov,
  sliderCamDist,
  sliderCamHeight,
  sliderAmplitude,
  sliderResolution,
  sliderLight,
  sliderOrbit,
  sliderDuration,
]) {
  slider.addEventListener('pointerup', () => slider.blur());
  slider.addEventListener('change', () => slider.blur());
}

btnReset.addEventListener('click', () => {
  cutscene.reset(worldState, camera);
  config.camera.fovDeg = DEFAULTS.fovDeg;
  config.camera.followDistance = DEFAULTS.followDistance;
  config.camera.followHeight = DEFAULTS.followHeight;
  config.terrain.amplitude = DEFAULTS.amplitude;
  config.terrain.gridResolution = DEFAULTS.gridResolution;
  config.lighting.lightAngleDeg = DEFAULTS.lightAngleDeg;
  config.worldMorph.duration = DEFAULTS.morphDuration;
  worldState.duration = DEFAULTS.morphDuration;

  worldState.reset(config.terrain);
  portal.reset(worldState);
  terrain.rebuild(config.terrain, worldState);
  player.reset(config.player, terrain);
  camera.snapTo(player, terrain, config.camera);
  const resetDir = portal.getShadowDirectionForSpec(
    worldState.currentWorld.starAzimuth,
    worldState.currentWorld.orbitalDistance,
    worldState.currentWorld.isPerigeeEclipse,
    config.lighting.lightAngleDeg
  );
  statueField.reset(config.terrain, terrain, worldState, { x: player.x, y: player.y }, resetDir);
  floraField.reset(
    config.flora,
    config.terrain,
    terrain,
    worldState,
    { x: player.x, y: player.y },
    statueField.currentStatues
  );
  npc.resetTo(worldState.currentWorld.npcAnchor, terrain);
  sonar.reset();
  puzzle.resetForGeneration(
    terrain,
    statueField.currentStatues,
    portal.getShadowDirection(config.lighting.lightAngleDeg),
    config.terrain.worldHalfSize,
    worldState.generation,
    worldState.getOrbitalDistance(),
    worldState.isPerigeeEclipse(),
    config.puzzle
  );
  syncInputLock();
  syncHudOutputs();
  btnReset.blur();
});

// --- Generational Shift Lifecycle Hooks ---

function handleWorldShiftLifecycle() {
  if (worldState.justStartedShift) {
    worldState.justStartedShift = false;
    // Permanently etch the conquered generation's 3-star constellation into the sky dome
    worldState.recordConstellation(statueField.currentStatues);

    terrain.prepareNextWorld(config.terrain, worldState);
    const nextStarDir = portal.getShadowDirectionForSpec(
      worldState.nextWorld.starAzimuth,
      worldState.nextWorld.orbitalDistance,
      worldState.nextWorld.isPerigeeEclipse,
      config.lighting.lightAngleDeg
    );
    statueField.beginTransition(
      worldState.nextWorld,
      config.terrain,
      terrain,
      { x: player.x, y: player.y },
      nextStarDir
    );
    floraField.beginTransition(
      worldState.nextWorld,
      config.flora,
      config.terrain,
      terrain,
      { x: player.x, y: player.y },
      statueField.incomingStatues
    );
    npc.beginRelocate(worldState.nextWorld.npcAnchor);
    syncWorldReadout();
  }

  if (worldState.dirtyTerrain) {
    terrain.updateMorph(config.terrain, worldState);
    worldState.dirtyTerrain = false;
    syncOrbitalReadouts();
  }

  if (worldState.justCommittedShift) {
    worldState.justCommittedShift = false;
    terrain.commitNextWorld(config.terrain);
    statueField.commitTransition();
    floraField.commitTransition();
    npc.resetVeil();
    portal._updateCelestialBasis(worldState);
    puzzle.resetForGeneration(
      terrain,
      statueField.currentStatues,
      portal.getShadowDirection(config.lighting.lightAngleDeg),
      config.terrain.worldHalfSize,
      worldState.generation,
      worldState.getOrbitalDistance(),
      worldState.isPerigeeEclipse(),
      config.puzzle
    );
    lastAttunedCount = -1;
    lastBlinkStr = '';
    syncWorldReadout();
  }
}

// --- Main Delta-Time Clamped 60fps Loop ---

let lastTime = performance.now();
let elapsed = 0;
let fpsFrames = 0;
let fpsAccum = 0;

function frame(now) {
  const rawDt = (now - lastTime) / 1000;
  lastTime = now;
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  elapsed += dt;

  fpsFrames++;
  fpsAccum += rawDt;
  if (fpsAccum >= 0.3) {
    const fps = Math.round(fpsFrames / fpsAccum);
    valFps.textContent = `${fps} fps`;
    fpsFrames = 0;
    fpsAccum = 0;
  }

  // 1. Update generational & orbital state machine
  worldState.update(dt);
  handleWorldShiftLifecycle();

  // 2. Update free-roam orb (locked smoothly while Field Guide or Cutscene is active), NPC veil, sonar & puzzle
  const gameplayPaused = guide.isOpen || cutscene.isActive;
  player.update(dt, config.player, config.terrain, terrain, gameplayPaused ? 0 : puzzle.exposureBlend);
  npc.update(dt, player, terrain, worldState, config.terrain, puzzle, cutscene.isActive);
  handleWorldShiftLifecycle();
  sonar.update(dt, npc, terrain, statueField, puzzle);

  // 3. Update living-fossil statues, sparse flora, chase camera, skyward cutscene, Mother's Gaze/Blink, sky & spores
  statueField.update(dt, terrain, worldState, camera, player);
  floraField.update(terrain, worldState);
  camera.update(player, terrain, dt, config.camera);
  cutscene.update(dt, worldState, camera, terrain, portal);
  puzzle.update(dt, player, terrain, statueField, npc, portal, worldState, sonar, config, gameplayPaused);
  portal.update(dt, worldState, puzzle, camera, player);
  renderer.updateAtmosphere(dt);

  syncPuzzleReadouts();

  // 4. Render 360° perspective depth-sorted 2D canvas frame + cinematic cutscene overlay
  renderer.render(
    ctx,
    viewportWidth,
    viewportHeight,
    elapsed,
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
    config,
    cutscene
  );

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
