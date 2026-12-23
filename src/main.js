import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.174.0/build/three.module.js';

// The boot clock and the rendered scene are separate: the clock selects a
// timeline stage, while the mesh is recalculated continuously at display rate.
const BOOT_DURATION = 8;
const BOOT_STAGES = [
  {
    start: 0,
    end: 1.25,
    name: 'MCPX ROM',
    detail: 'The ROM starts the trusted boot chain and begins the handoff.',
  },
  {
    start: 1.25,
    end: 3.15,
    name: '2BL LOADER',
    detail: 'The second-stage loader prepares memory and loads the kernel.',
  },
  {
    start: 3.15,
    end: 5.45,
    name: 'KERNEL',
    detail: 'The kernel initializes the system and prepares the startup scene.',
  },
  {
    start: 5.45,
    end: BOOT_DURATION,
    name: 'STARTUP',
    detail: 'The startup animation plays; the dashboard or a game follows.',
  },
];

const settings = {
  lobes: 5,
  distortion: 0.22,
  pulse: 0.1,
  rotation: 0.35,
};

const ui = {
  stage: document.querySelector('#stage'),
  stageKicker: document.querySelector('#stage-kicker'),
  stageTitle: document.querySelector('#stage-title'),
  stageHint: document.querySelector('#stage-hint'),
  stageTime: document.querySelector('#stage-time'),
  elapsedTime: document.querySelector('#elapsed-time'),
  progress: document.querySelector('#boot-progress-fill'),
  renderState: document.querySelector('#render-state'),
  playButton: document.querySelector('#play-button'),
  pauseButton: document.querySelector('#pause-button'),
  resetButton: document.querySelector('#reset-button'),
  chainExplainer: document.querySelector('#chain-explainer'),
  chainSteps: [...document.querySelectorAll('.chain-step')],
};

let scene;
let camera;
let renderer;
let blob;
let blobWireframe;
let blobGroup;
let starField;
let bootElapsed = 0;
let isRunning = false;
let hasStarted = false;
let hasCompleted = false;
let previousFrame = 0;
let sceneTime = 0;

try {
  createScene();
  connectControls();
  resizeRenderer();
  requestAnimationFrame(renderFrame);
} catch (error) {
  showWebGLMessage(error);
}

function createScene() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color('#08120d');

  camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
  camera.position.set(0, 0, 6.5);

  // A small pixel-ratio cap keeps the phone cool while retaining a crisp image.
  renderer = new THREE.WebGLRenderer({ alpha: false, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  renderer.domElement.setAttribute('aria-hidden', 'true');
  ui.stage.prepend(renderer.domElement);

  scene.add(new THREE.HemisphereLight('#c8ffdc', '#07130d', 2.1));

  const keyLight = new THREE.DirectionalLight('#b3ffd1', 3.4);
  keyLight.position.set(-3, 4, 5);
  scene.add(keyLight);

  const rimLight = new THREE.PointLight('#25e879', 15, 8, 2);
  rimLight.position.set(3, -1.4, 2.5);
  scene.add(rimLight);

  blobGroup = new THREE.Group();
  scene.add(blobGroup);

  const geometry = new THREE.SphereGeometry(1.18, 72, 48);
  // Keep a copy of the undeformed positions. Each frame starts from this copy,
  // so a vertex never accumulates numerical drift from the previous frame.
  const basePositions = Float32Array.from(geometry.attributes.position.array);
  geometry.userData.basePositions = basePositions;

  const material = new THREE.MeshStandardMaterial({
    color: '#70f4a1',
    emissive: '#0c693b',
    emissiveIntensity: 0.55,
    metalness: 0.12,
    roughness: 0.25,
  });
  blob = new THREE.Mesh(geometry, material);
  blobGroup.add(blob);

  const wireGeometry = geometry.clone();
  wireGeometry.userData.basePositions = basePositions;
  const wireMaterial = new THREE.MeshBasicMaterial({
    color: '#b8ffd0',
    transparent: true,
    opacity: 0.13,
    wireframe: true,
  });
  blobWireframe = new THREE.Mesh(wireGeometry, wireMaterial);
  blobGroup.add(blobWireframe);

  // Three thin orbital rings give the scene depth without using an image asset.
  const ringMaterial = new THREE.MeshBasicMaterial({ color: '#54e990', transparent: true, opacity: 0.18 });
  const ringSpecs = [
    { x: 0.2, y: 0.3, z: 0.1, scale: 1 },
    { x: 1.16, y: 0.32, z: -0.48, scale: 0.94 },
    { x: -0.82, y: 0.62, z: 0.3, scale: 1.06 },
  ];
  for (const spec of ringSpecs) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.65 * spec.scale, 0.006, 4, 144), ringMaterial);
    ring.rotation.set(spec.x, spec.y, spec.z);
    blobGroup.add(ring);
  }

  // Deterministic points avoid Math.random changing the scene on each reload.
  const starPositions = [];
  for (let index = 0; index < 90; index += 1) {
    const x = Math.sin(index * 12.9898) * 2.8;
    const y = Math.cos(index * 7.233) * 1.9;
    const z = -1.2 - (index % 9) * 0.37;
    starPositions.push(x, y, z);
  }
  const starsGeometry = new THREE.BufferGeometry();
  starsGeometry.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
  const starsMaterial = new THREE.PointsMaterial({ color: '#72d997', size: 0.018, transparent: true, opacity: 0.6 });
  starField = new THREE.Points(starsGeometry, starsMaterial);
  scene.add(starField);

  updateBlob(0);
}

function connectControls() {
  connectSlider('#lobes', '#lobes-value', 'lobes', (value) => String(Math.round(value)));
  connectSlider('#amplitude', '#amplitude-value', 'distortion', (value) => value.toFixed(2));
  connectSlider('#breath', '#breath-value', 'pulse', (value) => value.toFixed(2));
  connectSlider('#rotation', '#rotation-value', 'rotation', (value) => `${value.toFixed(2)}×`);

  ui.playButton.addEventListener('click', startBoot);
  ui.pauseButton.addEventListener('click', togglePause);
  ui.resetButton.addEventListener('click', resetBoot);
  window.addEventListener('resize', resizeRenderer, { passive: true });
  window.addEventListener('orientationchange', resizeRenderer, { passive: true });
}

function connectSlider(inputSelector, outputSelector, settingName, formatValue) {
  const input = document.querySelector(inputSelector);
  const output = document.querySelector(outputSelector);
  input.addEventListener('input', () => {
    settings[settingName] = Number(input.value);
    output.value = formatValue(settings[settingName]);
    output.textContent = output.value;
  });
}

function startBoot() {
  if (isRunning) return;

  if (hasCompleted) {
    bootElapsed = 0;
    hasCompleted = false;
  }

  isRunning = true;
  hasStarted = true;
  ui.playButton.disabled = true;
  ui.playButton.querySelector('span:last-child').textContent = 'IN PROGRESS';
  ui.pauseButton.disabled = false;
  ui.pauseButton.querySelector('span:last-child').textContent = 'PAUSE';
  ui.resetButton.disabled = false;
  ui.renderState.textContent = 'SEQUENCE RUNNING';
  setBootStage(0);
}

function togglePause() {
  if (!hasStarted || hasCompleted) return;

  isRunning = !isRunning;
  ui.pauseButton.querySelector('span:last-child').textContent = isRunning ? 'PAUSE' : 'RESUME';
  ui.pauseButton.querySelector('.button-icon').textContent = isRunning ? 'Ⅱ' : '▶';
  ui.playButton.disabled = isRunning;
  ui.renderState.textContent = isRunning ? 'SEQUENCE RUNNING' : 'SEQUENCE PAUSED';
  if (isRunning) setBootStage(stageIndexForTime(bootElapsed));
}

function resetBoot() {
  isRunning = false;
  hasStarted = false;
  hasCompleted = false;
  bootElapsed = 0;
  ui.playButton.disabled = false;
  ui.playButton.querySelector('span:last-child').textContent = 'POWER ON';
  ui.pauseButton.disabled = true;
  ui.pauseButton.querySelector('span:last-child').textContent = 'PAUSE';
  ui.pauseButton.querySelector('.button-icon').textContent = 'Ⅱ';
  ui.resetButton.disabled = true;
  ui.renderState.textContent = 'SCENE READY';
  ui.stageKicker.textContent = 'SYSTEM STANDBY';
  ui.stageTitle.textContent = 'Ready when you are.';
  ui.stageHint.textContent = 'Power on to play the boot sequence.';
  ui.chainExplainer.textContent = 'The animation is a visual study; the hardware stages are shown as an educational timeline.';
  updateChain(0, false);
  updateTimeDisplay();
}

function setBootStage(stageIndex) {
  const stage = BOOT_STAGES[stageIndex];
  if (!stage) return;

  ui.stageKicker.textContent = `STAGE 0${stageIndex + 1} / 04`;
  ui.stageTitle.textContent = stage.name;
  ui.stageHint.textContent = stage.detail;
  ui.chainExplainer.textContent = stage.detail;
  updateChain(stageIndex, true);
}

function updateChain(activeIndex, started) {
  ui.chainSteps.forEach((item, index) => {
    const state = item.querySelector('.step-state');
    item.classList.toggle('is-current', started && index === activeIndex);
    item.classList.toggle('is-done', started && index < activeIndex);
    state.textContent = !started ? 'STANDBY' : index < activeIndex ? 'COMPLETE' : index === activeIndex ? 'ACTIVE' : 'QUEUED';
  });
}

function stageIndexForTime(time) {
  return BOOT_STAGES.findIndex((stage) => time >= stage.start && time < stage.end);
}

function updateTimeDisplay() {
  const safeTime = Math.min(bootElapsed, BOOT_DURATION);
  const elapsed = safeTime.toFixed(1).padStart(4, '0');
  const minutes = Math.floor(safeTime / 60).toString().padStart(2, '0');
  const seconds = Math.floor(safeTime % 60).toString().padStart(2, '0');
  ui.elapsedTime.textContent = elapsed;
  ui.stageTime.textContent = `${minutes}:${seconds}`;
  ui.progress.style.width = `${(safeTime / BOOT_DURATION) * 100}%`;
}

function updateBlob(time) {
  deformGeometry(blob.geometry, time);
  deformGeometry(blobWireframe.geometry, time);
  blob.geometry.computeVertexNormals();
  blobWireframe.geometry.computeVertexNormals();
}

function deformGeometry(geometry, time) {
  const positions = geometry.attributes.position;
  const base = geometry.userData.basePositions;
  const lobeCount = settings.lobes;
  const pulseWave = Math.sin(time * 1.7) * settings.pulse;

  for (let index = 0; index < positions.count; index += 1) {
    const offset = index * 3;
    const baseX = base[offset];
    const baseY = base[offset + 1];
    const baseZ = base[offset + 2];
    const baseLength = Math.sqrt(baseX * baseX + baseY * baseY + baseZ * baseZ) || 1;
    const x = baseX / baseLength;
    const y = baseY / baseLength;
    const z = baseZ / baseLength;

    // Blended directional waves make broad lobes without a texture or shader.
    const waveA = Math.sin((x * 1.8 + y * 0.7) * lobeCount + time * 0.85);
    const waveB = Math.cos((z * 2.3 - x * 1.1) * (lobeCount * 0.72) - time * 0.63);
    const waveC = Math.sin((y * 2.8 + z * 1.6) * (lobeCount * 0.43) + time * 1.2);
    const wave = waveA * 0.56 + waveB * 0.29 + waveC * 0.15;
    const radius = baseLength * (1 + wave * settings.distortion + pulseWave);

    positions.setXYZ(index, x * radius, y * radius, z * radius);
  }

  positions.needsUpdate = true;
}

function renderFrame(now) {
  requestAnimationFrame(renderFrame);

  const delta = previousFrame === 0 ? 0 : Math.min((now - previousFrame) / 1000, 0.05);
  previousFrame = now;
  sceneTime += delta;

  if (isRunning) {
    bootElapsed = Math.min(bootElapsed + delta, BOOT_DURATION);
    const stageIndex = stageIndexForTime(bootElapsed);
    if (stageIndex !== -1 && ui.stageKicker.textContent !== `STAGE 0${stageIndex + 1} / 04`) {
      setBootStage(stageIndex);
    }

    if (bootElapsed >= BOOT_DURATION) finishBoot();
    updateTimeDisplay();
  }

  const growth = hasStarted ? 0.82 + 0.18 * easeOutCubic(Math.min(bootElapsed / BOOT_DURATION, 1)) : 0.82;
  blobGroup.scale.setScalar(growth);
  blobGroup.rotation.y = sceneTime * settings.rotation * 0.32;
  blobGroup.rotation.x = Math.sin(sceneTime * 0.3) * 0.045;
  starField.rotation.z = sceneTime * 0.008;

  updateBlob(sceneTime);
  renderer.render(scene, camera);
}

function finishBoot() {
  isRunning = false;
  hasCompleted = true;
  ui.playButton.disabled = false;
  ui.playButton.querySelector('span:last-child').textContent = 'REPLAY SEQUENCE';
  ui.pauseButton.disabled = true;
  ui.pauseButton.querySelector('span:last-child').textContent = 'PAUSE';
  ui.pauseButton.querySelector('.button-icon').textContent = 'Ⅱ';
  ui.renderState.textContent = 'HANDOFF COMPLETE';
  ui.stageKicker.textContent = 'BOOT COMPLETE';
  ui.stageTitle.textContent = 'System ready.';
  ui.stageHint.textContent = 'The startup animation hands off to the dashboard.';
  ui.chainExplainer.textContent = 'In a real boot, the dashboard or a game starts after kernel initialization.';
  updateChain(BOOT_STAGES.length, true);
}

function resizeRenderer() {
  if (!renderer || !camera) return;

  const width = Math.max(1, ui.stage.clientWidth);
  const height = Math.max(1, ui.stage.clientHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

function easeOutCubic(value) {
  return 1 - (1 - value) ** 3;
}

function showWebGLMessage(error) {
  console.error('Unable to create the Three.js scene:', error);
  const message = document.createElement('p');
  message.className = 'webgl-error';
  message.textContent = 'This browser could not start WebGL. Try the latest version of Safari with Low Power Mode off.';
  ui.stage.append(message);
  ui.renderState.textContent = 'WEBGL UNAVAILABLE';
}
