import * as THREE from '../vendor/three/three.module.js';

// This console is a procedural presentation model, not an Xbox firmware runner.
const BOOT_DURATION = 8;
const BOOT_STAGES = [
  { start: 0, end: 1.25, name: 'MCPX ROM', detail: 'ROM stage / modeled handoff' },
  { start: 1.25, end: 3.15, name: '2BL LOADER', detail: 'Second-stage loader / modeled handoff' },
  { start: 3.15, end: 5.45, name: 'KERNEL', detail: 'Kernel initialization / modeled handoff' },
  { start: 5.45, end: BOOT_DURATION, name: 'STARTUP', detail: 'Startup presentation / modeled handoff' },
];

// These four values are the direct targets of the four range inputs in index.html.
const settings = {
  lobes: 5,
  amplitude: 0.22,
  breath: 0.1,
  rotation: 0.35,
};

// Each anchor is matched against the module source itself so displayed line numbers
// keep tracking this file when the implementation is edited for learning.
const SOURCE_REFERENCES = {
  lobes: {
    anchor: 'const lobeCount = settings.lobes;',
    title: 'LOBE COUNT / DIRECTIONAL WAVE FREQUENCY',
    description: 'The integer is read once per mesh update, then used as the spatial frequency for waveA, waveB, and waveC.',
  },
  amplitude: {
    anchor: 'const radius = baseLength * (1 + wave * settings.amplitude + pulseWave);',
    title: 'AMPLITUDE / RADIAL DISPLACEMENT',
    description: 'The blended wave value is scaled by amplitude before being added to each vertex radius.',
  },
  breath: {
    anchor: 'const pulseWave = Math.sin(time * 1.7) * settings.breath;',
    title: 'BREATH / TIME-BASED RADIUS MODULATION',
    description: 'A sine wave in scene time creates a uniform breathing pulse; breath sets its maximum radius delta.',
  },
  rotation: {
    anchor: 'blobGroup.rotation.y = sceneTime * settings.rotation;',
    title: 'ROTATION / GROUP TRANSFORM',
    description: 'The scene clock multiplied by rotation sets the group yaw in radians; the mesh vertices are not rebuilt for this transform.',
  },
};

const ui = {
  stage: document.querySelector('#stage'),
  stageKicker: document.querySelector('#stage-kicker'),
  stageTitle: document.querySelector('#stage-title'),
  stageHint: document.querySelector('#stage-hint'),
  stageTime: document.querySelector('#stage-time'),
  elapsedTime: document.querySelector('#elapsed-time'),
  progress: document.querySelector('#boot-progress-fill'),
  timelineHead: document.querySelector('#timeline-head'),
  rulerProgress: document.querySelector('#ruler-progress'),
  rulerHead: document.querySelector('#ruler-head'),
  flash: document.querySelector('#stage-flash'),
  renderState: document.querySelector('#render-state'),
  playButton: document.querySelector('#play-button'),
  pauseButton: document.querySelector('#pause-button'),
  resetButton: document.querySelector('#reset-button'),
  chainExplainer: document.querySelector('#chain-explainer'),
  chainSteps: [...document.querySelectorAll('.chain-step')],
  engineStatus: document.querySelector('#engine-status'),
  engineRevision: document.querySelector('#engine-revision'),
  frameCount: document.querySelector('#frame-count'),
  fps: document.querySelector('#fps-value'),
  vertexCount: document.querySelector('#vertex-count'),
  frameDelta: document.querySelector('#frame-delta'),
  metricFrameDelta: document.querySelector('#metric-frame-delta'),
  triangleCount: document.querySelector('#triangle-count'),
  drawCallCount: document.querySelector('#draw-call-count'),
  sceneTime: document.querySelector('#scene-time'),
  inspector: document.querySelector('#source-inspector'),
  activeSymbol: document.querySelector('#active-symbol'),
  activeValue: document.querySelector('#active-value'),
  sourceLocation: document.querySelector('#source-location'),
  sourceDescription: document.querySelector('#source-description'),
  liveExpression: document.querySelector('#live-expression'),
  codeExcerpt: document.querySelector('#code-excerpt'),
};

let scene;
let camera;
let renderer;
let blob;
let blobWireframe;
let blobGroup;
let bootElapsed = 0;
let isRunning = false;
let hasStarted = false;
let hasCompleted = false;
let previousFrame = 0;
let sceneTime = 0;
let renderedFrames = 0;
let fpsWindowFrames = 0;
let fpsWindowTime = 0;
let activeParameter = 'lobes';
let sourceLines = [];
let sourceLoaded = false;
let sourceLoadFailed = false;

const sourceTextReady = fetch(import.meta.url)
  .then((response) => {
    if (!response.ok) throw new Error(`Source request returned ${response.status}`);
    return response.text();
  })
  .then((source) => {
    sourceLines = source.split('\n');
    sourceLoaded = true;
  })
  .catch(() => {
    sourceLoadFailed = true;
    ui.codeExcerpt.textContent = 'Local source text could not be loaded. Open src/main.js in the project Files view.';
  });

try {
  createScene();
  connectControls();
  resizeRenderer();
  ui.engineRevision.textContent = `THREE r${THREE.REVISION}`;
  selectParameter('lobes');
  requestAnimationFrame(renderFrame);
} catch (error) {
  showWebGLMessage(error);
}

function createScene() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color('#000000');

  camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
  camera.position.set(0, 0, 5.8);

  // A capped pixel ratio avoids allocating a full 3x device-pixel buffer on iPhone.
  renderer = new THREE.WebGLRenderer({ alpha: false, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.35));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.domElement.setAttribute('aria-hidden', 'true');
  ui.stage.prepend(renderer.domElement);

  scene.add(new THREE.HemisphereLight('#466d13', '#000000', 0.7));

  const keyLight = new THREE.DirectionalLight('#94e51b', 2.1);
  keyLight.position.set(-3, 4, 5);
  scene.add(keyLight);

  const rimLight = new THREE.PointLight('#55b900', 8, 7, 2);
  rimLight.position.set(2.2, -1.4, 2.8);
  scene.add(rimLight);

  blobGroup = new THREE.Group();
  scene.add(blobGroup);

  const geometry = new THREE.SphereGeometry(1.28, 72, 48);
  const position = geometry.getAttribute('position');
  position.setUsage(THREE.DynamicDrawUsage);

  // Keep the original sphere coordinates; each frame deforms from this baseline.
  const basePositions = Float32Array.from(position.array);
  geometry.userData.basePositions = basePositions;

  const material = new THREE.MeshPhongMaterial({
    color: '#164600',
    emissive: '#082100',
    emissiveIntensity: 0.65,
    specular: '#b6ef27',
    shininess: 38,
  });
  blob = new THREE.Mesh(geometry, material);
  blobGroup.add(blob);

  // A dim wire overlay makes the tessellation legible as editable geometry.
  const wireGeometry = geometry.clone();
  wireGeometry.getAttribute('position').setUsage(THREE.DynamicDrawUsage);
  wireGeometry.userData.basePositions = basePositions;
  const wireMaterial = new THREE.MeshBasicMaterial({
    color: '#83cf00',
    transparent: true,
    opacity: 0.19,
    wireframe: true,
  });
  blobWireframe = new THREE.Mesh(wireGeometry, wireMaterial);
  blobGroup.add(blobWireframe);

  ui.engineStatus.textContent = `THREE r${THREE.REVISION} / ${renderer.capabilities.isWebGL2 ? 'WEBGL 2' : 'WEBGL 1'}`;
  updateBlob(0);
}

function connectControls() {
  connectSlider('lobes', 'lobes', (value) => String(Math.round(value)).padStart(2, '0'));
  connectSlider('amplitude', 'amplitude', (value) => value.toFixed(3));
  connectSlider('breath', 'breath', (value) => value.toFixed(3));
  connectSlider('rotation', 'rotation', (value) => value.toFixed(3));

  ui.playButton.addEventListener('click', startBoot);
  ui.pauseButton.addEventListener('click', togglePause);
  ui.resetButton.addEventListener('click', resetBoot);

  document.querySelectorAll('[data-inspect-param]').forEach((button) => {
    button.addEventListener('click', () => selectParameter(button.dataset.inspectParam, true));
  });

  window.addEventListener('resize', resizeRenderer, { passive: true });
  window.addEventListener('orientationchange', resizeRenderer, { passive: true });
}

function connectSlider(elementId, settingName, formatValue) {
  const input = document.querySelector(`#${elementId}`);
  const output = document.querySelector(`#${elementId}-value`);

  input.addEventListener('input', () => {
    settings[settingName] = Number(input.value);
    output.value = formatValue(settings[settingName]);
    output.textContent = output.value;
    selectParameter(settingName);
  });
}

function selectParameter(parameterName, scrollToSource = false) {
  if (!SOURCE_REFERENCES[parameterName]) return;

  const parameterChanged = activeParameter !== parameterName;
  activeParameter = parameterName;
  ui.inspector.open = true;

  document.querySelectorAll('.control-group').forEach((group) => {
    group.classList.toggle('is-selected', group.dataset.parameter === parameterName);
  });

  const reference = SOURCE_REFERENCES[parameterName];
  ui.activeSymbol.textContent = `settings.${parameterName}`;
  ui.activeValue.textContent = `= ${formatSetting(parameterName)}`;
  ui.sourceDescription.textContent = reference.description;
  updateLiveExpression(parameterName);
  if (parameterChanged || ui.codeExcerpt.childElementCount === 0) renderSourceExcerpt(parameterName);

  if (scrollToSource) {
    ui.inspector.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

function formatSetting(parameterName) {
  return parameterName === 'lobes' ? String(settings.lobes) : settings[parameterName].toFixed(3);
}

function updateLiveExpression(parameterName) {
  const amplitude = settings.amplitude.toFixed(3);
  const breath = settings.breath.toFixed(3);
  const lobeCount = String(settings.lobes);
  const rotation = settings.rotation.toFixed(3);
  const time = sceneTime.toFixed(3);
  const expressions = {
    lobes: `waveA = sin((x·1.8 + y·0.7) × ${lobeCount} + t·0.85); waveB/C use the same lobeCount`,
    amplitude: `radius = baseLength × (1 + wave × ${amplitude} + pulseWave)`,
    breath: `pulseWave = sin(${time} × 1.7) × ${breath}; radius += pulseWave`,
    rotation: `blobGroup.rotation.y = ${time} × ${rotation} rad/s`,
  };
  ui.liveExpression.textContent = expressions[parameterName];
}

function renderSourceExcerpt(parameterName) {
  if (!sourceLoaded) {
    if (!sourceLoadFailed) {
      void sourceTextReady.then(() => {
        if (sourceLoaded && activeParameter === parameterName) renderSourceExcerpt(parameterName);
      });
    }
    return;
  }

  const reference = SOURCE_REFERENCES[parameterName];
  const anchorIndex = sourceLines.findIndex((line) => line.trim().startsWith(reference.anchor));
  if (anchorIndex === -1) {
    ui.sourceLocation.textContent = 'SOURCE ANCHOR NOT FOUND';
    ui.codeExcerpt.textContent = `Could not find ${reference.anchor} in src/main.js.`;
    return;
  }

  const start = Math.max(0, anchorIndex - 3);
  const end = Math.min(sourceLines.length, anchorIndex + (parameterName === 'lobes' ? 8 : 5));
  const activeToken = `settings.${parameterName}`;
  ui.sourceLocation.textContent = `L${anchorIndex + 1}`;
  ui.codeExcerpt.replaceChildren();

  for (let index = start; index < end; index += 1) {
    const line = document.createElement('span');
    line.className = `code-line${index === anchorIndex ? ' is-focus' : ''}`;

    const number = document.createElement('span');
    number.className = 'code-line-number';
    number.textContent = String(index + 1).padStart(3, '0');
    line.append(number);

    const code = document.createElement('span');
    appendHighlightedSource(code, sourceLines[index], activeToken);
    line.append(code);
    ui.codeExcerpt.append(line);
  }
}

function appendHighlightedSource(container, lineText, activeToken) {
  const tokenStart = lineText.indexOf(activeToken);
  if (tokenStart === -1) {
    container.textContent = lineText || ' ';
    return;
  }

  container.append(document.createTextNode(lineText.slice(0, tokenStart)));
  const token = document.createElement('span');
  token.className = 'code-token';
  token.textContent = activeToken;
  container.append(token);
  container.append(document.createTextNode(lineText.slice(tokenStart + activeToken.length)));
}

function startBoot() {
  if (isRunning) return;
  if (hasCompleted) {
    bootElapsed = 0;
    hasCompleted = false;
  }

  isRunning = true;
  hasStarted = true;
  setButton(ui.playButton, '■', 'RUNNING', true);
  ui.playButton.classList.add('is-running');
  ui.pauseButton.disabled = false;
  setButton(ui.pauseButton, 'Ⅱ', 'PAUSE');
  ui.resetButton.disabled = false;
  ui.renderState.textContent = 'SEQUENCE / RUNNING';
  setBootStage(stageIndexForTime(bootElapsed));
}

function togglePause() {
  if (!hasStarted || hasCompleted) return;

  isRunning = !isRunning;
  ui.pauseButton.querySelector('.button-icon').textContent = isRunning ? 'Ⅱ' : '▶';
  ui.pauseButton.querySelector('span:last-child').textContent = isRunning ? 'PAUSE' : 'RESUME';
  ui.renderState.textContent = isRunning ? 'SEQUENCE / RUNNING' : 'SEQUENCE / PAUSED';
  setButton(ui.playButton, isRunning ? '■' : 'Ⅱ', isRunning ? 'RUNNING' : 'PAUSED', true);
  if (isRunning) setBootStage(stageIndexForTime(bootElapsed));
}

function resetBoot() {
  isRunning = false;
  hasStarted = false;
  hasCompleted = false;
  bootElapsed = 0;
  setButton(ui.playButton, '▶', 'POWER ON', false);
  ui.playButton.classList.remove('is-running');
  ui.pauseButton.disabled = true;
  setButton(ui.pauseButton, 'Ⅱ', 'PAUSE');
  ui.resetButton.disabled = true;
  ui.renderState.textContent = 'READY / PRESS POWER';
  ui.stageKicker.textContent = 'SYSTEM / STANDBY';
  ui.stageTitle.textContent = 'MCPX ROM';
  ui.stageHint.textContent = 'Awaiting power-on sequence.';
  ui.chainExplainer.textContent = 'This timeline labels the historical handoff; it does not execute Xbox boot code.';
  updateChain(0, false);
  updateTimeDisplay();
}

function setButton(button, icon, label, disabled = button.disabled) {
  button.querySelector('.button-icon').textContent = icon;
  button.querySelector('span:last-child').textContent = label;
  button.disabled = disabled;
}

function setBootStage(stageIndex) {
  const stage = BOOT_STAGES[stageIndex];
  if (!stage) return;

  ui.stageKicker.textContent = `STAGE 0${stageIndex + 1} / 04`;
  ui.stageTitle.textContent = stage.name;
  ui.stageHint.textContent = stage.detail;
  ui.chainExplainer.textContent = stage.detail;
  updateChain(stageIndex, true);

  ui.flash.classList.remove('is-active');
  void ui.flash.offsetWidth;
  ui.flash.classList.add('is-active');
}

function updateChain(activeIndex, started) {
  ui.chainSteps.forEach((item, index) => {
    const state = item.querySelector('.step-state');
    item.classList.toggle('is-current', started && index === activeIndex);
    item.classList.toggle('is-done', started && index < activeIndex);
    state.textContent = !started ? (index === 0 ? 'READY' : 'WAIT') : index < activeIndex ? 'DONE' : index === activeIndex ? 'ACTIVE' : 'WAIT';
  });
}

function stageIndexForTime(time) {
  return BOOT_STAGES.findIndex((stage) => time >= stage.start && time < stage.end);
}

function updateTimeDisplay() {
  const safeTime = Math.min(bootElapsed, BOOT_DURATION);
  const ratio = safeTime / BOOT_DURATION;
  const seconds = safeTime.toFixed(3).padStart(6, '0');
  ui.elapsedTime.textContent = seconds;
  ui.stageTime.textContent = seconds;
  ui.progress.style.width = `${ratio * 100}%`;
  ui.timelineHead.style.left = `${ratio * 100}%`;
  ui.rulerProgress.style.width = `${ratio * 100}%`;
  ui.rulerHead.style.left = `${ratio * 100}%`;
  ui.sceneTime.textContent = `${sceneTime.toFixed(3)} s`;
}

function updateBlob(time) {
  deformGeometry(blob.geometry, time);
  deformGeometry(blobWireframe.geometry, time);
  blob.geometry.computeVertexNormals();
}

function deformGeometry(geometry, time) {
  const positions = geometry.getAttribute('position');
  const base = geometry.userData.basePositions;
  const lobeCount = settings.lobes;
  const pulseWave = Math.sin(time * 1.7) * settings.breath;

  for (let index = 0; index < positions.count; index += 1) {
    const offset = index * 3;
    const baseX = base[offset];
    const baseY = base[offset + 1];
    const baseZ = base[offset + 2];
    const baseLength = Math.sqrt(baseX * baseX + baseY * baseY + baseZ * baseZ) || 1;
    const x = baseX / baseLength;
    const y = baseY / baseLength;
    const z = baseZ / baseLength;

    // Three directional waves are blended into one normalized radial offset.
    const waveA = Math.sin((x * 1.8 + y * 0.7) * lobeCount + time * 0.85);
    const waveB = Math.cos((z * 2.3 - x * 1.1) * (lobeCount * 0.72) - time * 0.63);
    const waveC = Math.sin((y * 2.8 + z * 1.6) * (lobeCount * 0.43) + time * 1.2);
    const wave = waveA * 0.56 + waveB * 0.29 + waveC * 0.15;
    const radius = baseLength * (1 + wave * settings.amplitude + pulseWave);

    positions.setXYZ(index, x * radius, y * radius, z * radius);
  }

  positions.needsUpdate = true;
}

function renderFrame(now) {
  requestAnimationFrame(renderFrame);

  const delta = previousFrame === 0 ? 0 : Math.min((now - previousFrame) / 1000, 0.05);
  previousFrame = now;
  sceneTime += delta;
  renderedFrames += 1;
  fpsWindowFrames += 1;
  fpsWindowTime += delta;

  if (isRunning) {
    bootElapsed = Math.min(bootElapsed + delta, BOOT_DURATION);
    const nextStage = stageIndexForTime(bootElapsed);
    const shownStage = BOOT_STAGES.findIndex((stage) => ui.stageKicker.textContent === `STAGE 0${BOOT_STAGES.indexOf(stage) + 1} / 04`);
    if (nextStage !== -1 && nextStage !== shownStage) setBootStage(nextStage);
    if (bootElapsed >= BOOT_DURATION) finishBoot();
    updateTimeDisplay();
  }

  const progress = Math.min(bootElapsed / BOOT_DURATION, 1);
  const easeOut = 1 - (1 - progress) ** 3;
  blobGroup.scale.setScalar(hasStarted ? 0.8 + easeOut * 0.2 : 0.8);
  blobGroup.rotation.y = sceneTime * settings.rotation;
  blobGroup.rotation.x = Math.sin(sceneTime * 0.22) * 0.035;

  updateBlob(sceneTime);
  renderer.render(scene, camera);
  updateTelemetry(delta, now);

  if (renderedFrames % 6 === 0) updateLiveExpression(activeParameter);
}

function updateTelemetry(delta, now) {
  if (renderedFrames % 6 !== 0) return;

  ui.frameCount.textContent = String(renderedFrames).padStart(6, '0');
  ui.vertexCount.textContent = String(blob.geometry.getAttribute('position').count).padStart(4, '0');
  ui.frameDelta.textContent = `${(delta * 1000).toFixed(1)} ms`;
  ui.metricFrameDelta.textContent = `${(delta * 1000).toFixed(1)} ms`;
  ui.triangleCount.textContent = String(renderer.info.render.triangles).padStart(5, '0');
  ui.drawCallCount.textContent = String(renderer.info.render.calls).padStart(2, '0');
  ui.sceneTime.textContent = `${sceneTime.toFixed(3)} s`;

  if (fpsWindowTime >= 0.25) {
    ui.fps.textContent = String(Math.round(fpsWindowFrames / fpsWindowTime)).padStart(2, '0');
    fpsWindowFrames = 0;
    fpsWindowTime = 0;
  }
}

function finishBoot() {
  isRunning = false;
  hasCompleted = true;
  setButton(ui.playButton, '↻', 'REPLAY', false);
  ui.playButton.classList.remove('is-running');
  ui.pauseButton.disabled = true;
  setButton(ui.pauseButton, 'Ⅱ', 'PAUSE');
  ui.renderState.textContent = 'HANDOFF / COMPLETE';
  ui.stageKicker.textContent = 'SEQUENCE / COMPLETE';
  ui.stageTitle.textContent = 'STARTUP HANDOFF';
  ui.stageHint.textContent = 'The visual timeline has reached its final frame.';
  ui.chainExplainer.textContent = 'A retail console continues into the dashboard or starts a valid game; this model stops at the presentation handoff.';
  updateChain(BOOT_STAGES.length, true);
}

function resizeRenderer() {
  if (!renderer || !camera) return;

  const width = Math.max(1, ui.stage.clientWidth);
  const height = Math.max(1, ui.stage.clientHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.35));
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

function showWebGLMessage(error) {
  console.error('Unable to create the local Three.js scene:', error);
  const message = document.createElement('p');
  message.className = 'webgl-error';
  message.setAttribute('role', 'alert');
  message.textContent = 'WebGL could not start. Update Safari and check that hardware acceleration is available.';
  ui.stage.append(message);
  ui.renderState.textContent = 'WEBGL / UNAVAILABLE';
}
