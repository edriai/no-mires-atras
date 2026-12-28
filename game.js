import * as THREE from "three";

const $ = (id) => document.getElementById(id);
const canvas = $("scene");
const titleScreen = $("title-screen");
const pauseScreen = $("pause-screen");
const endingScreen = $("ending-screen");
const hud = $("hud");
const objectiveText = $("objective-text");
const subtitle = $("subtitle");
const interactPrompt = $("interact-prompt");
const interactLabel = $("interact-label");

const CELL = 6;
const ROWS = [
  "#############",
  "#.....#.....#",
  "#.....#.....#",
  "#...........#",
  "###D###D#####",
  "#.....#.....#",
  "#.....#.....#",
  "#.....#.....#",
  "#...........#",
  "#.....#.....#",
  "#.....#.....#",
  "#.....#.....#",
  "#############",
];
const GRID_X = ROWS[0].length;
const GRID_Z = ROWS.length;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x080b0a);
scene.fog = new THREE.FogExp2(0x080b0a, 0.037);

const camera = new THREE.PerspectiveCamera(73, window.innerWidth / window.innerHeight, 0.1, 100);
camera.rotation.order = "YXZ";
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.7));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.85;

scene.add(new THREE.HemisphereLight(0x87958a, 0x121514, 0.25));
const emergencyLight = new THREE.PointLight(0x94483c, 4, 17, 2);
emergencyLight.position.set(-4, 2.4, -4);
scene.add(emergencyLight);

const flashlight = new THREE.SpotLight(0xe4edcf, 35, 29, Math.PI / 7, 0.5, 1.8);
flashlight.castShadow = true;
flashlight.shadow.mapSize.set(512, 512);
scene.add(flashlight, flashlight.target);

const materials = {
  floor: new THREE.MeshStandardMaterial({ color: 0x202522, roughness: 0.92, metalness: 0.12 }),
  wall: new THREE.MeshStandardMaterial({ color: 0x303733, roughness: 0.84, metalness: 0.18 }),
  ceiling: new THREE.MeshStandardMaterial({ color: 0x141917, roughness: 1 }),
  trim: new THREE.MeshStandardMaterial({ color: 0x515951, roughness: 0.74, metalness: 0.35 }),
  red: new THREE.MeshStandardMaterial({ color: 0xa43d33, emissive: 0x50130f, emissiveIntensity: 1.1 }),
  green: new THREE.MeshStandardMaterial({ color: 0x879965, emissive: 0x303d1a, emissiveIntensity: 0.8 }),
};

const wallColliders = [];
const interactive = [];
const map = ROWS.map((row) => row.split(""));
const gateMeshes = new Map();
const player = { position: new THREE.Vector3(-30, 1.66, 24), yaw: 0, pitch: 0, speed: 0, running: false };
const keys = new Set();
const raycaster = new THREE.Raycaster();
const clock = new THREE.Clock();
let active = false;
let gameOver = false;
let hasPower = false;
let hasFuse = false;
let hasKeycard = false;
let hasExperimentFile = false;
let flashlightOn = true;
let subtitleTimer = 0;
let scareTimer = 0;
let noiseTimer = 0;
let nextFootstep = 0;
let monsterState = "watching";
let stareTime = 0;
let lastSeen = 0;
let currentTarget = null;
let audioContext;

function gridPosition(col, row) {
  return new THREE.Vector3((col - (GRID_X - 1) / 2) * CELL, 0, (row - (GRID_Z - 1) / 2) * CELL);
}

function addBox(parent, position, size, material, castShadow = false, receiveShadow = true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
  mesh.position.set(...position);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  parent.add(mesh);
  return mesh;
}

function buildWorld() {
  const floorGeo = new THREE.PlaneGeometry(CELL, CELL);
  floorGeo.rotateX(-Math.PI / 2);
  for (let row = 0; row < GRID_Z; row++) {
    for (let col = 0; col < GRID_X; col++) {
      const center = gridPosition(col, row);
      if (map[row][col] !== "#") {
        const floor = new THREE.Mesh(floorGeo, materials.floor);
        floor.position.set(center.x, 0, center.z);
        floor.receiveShadow = true;
        scene.add(floor);
        const ceiling = addBox(scene, [center.x, 4.1, center.z], [CELL, 0.3, CELL], materials.ceiling);
        ceiling.receiveShadow = true;
        if ((row + col) % 4 === 0) {
          const lamp = new THREE.PointLight(0x687362, 0.18, 8);
          lamp.position.set(center.x, 3.7, center.z);
          scene.add(lamp);
        }
      } else {
        const wall = addBox(scene, [center.x, 2, center.z], [CELL, 4.3, CELL], materials.wall, true);
        wallColliders.push(wall);
        const stripe = addBox(scene, [center.x, 3.35, center.z], [CELL * 0.98, 0.09, CELL * 0.98], materials.trim);
        stripe.receiveShadow = false;
      }
    }
  }
  addRoomDetails();
  addGates();
  addObjectives();
  addMonster();
}

function addRoomDetails() {
  const random = (seed) => {
    const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  };
  for (let row = 1; row < GRID_Z - 1; row++) {
    for (let col = 1; col < GRID_X - 1; col++) {
      if (map[row][col] === "#" || random(row * 71 + col * 19) > 0.2) continue;
      const center = gridPosition(col, row);
      const crate = addBox(scene, [center.x + (random(col + row) - 0.5) * 1.7, 0.58, center.z], [0.8, 1.15, 0.8], materials.trim, true);
      crate.rotation.y = random(row + col * 9) * 0.4;
      wallColliders.push(crate);
      const pipe = addBox(scene, [center.x, 3.65, center.z], [0.12, 0.12, 2], materials.trim);
      pipe.rotation.y = Math.PI / 2;
    }
  }
  for (let i = 0; i < 13; i++) {
    const col = i % (GRID_X - 2) + 1;
    const row = Math.floor(i / (GRID_X - 2)) + 1;
    const center = gridPosition(col, row);
    if (map[row]?.[col] !== ".") continue;
    const lamp = new THREE.PointLight(i % 3 === 0 ? 0x9a4a40 : 0x65705b, i % 3 === 0 ? 0.62 : 0.12, 7);
    lamp.position.set(center.x, 3.65, center.z);
    scene.add(lamp);
  }
}

function createGate(id, col, row, requirement) {
  const center = gridPosition(col, row);
  map[row][col] = ".";
  const gate = new THREE.Group();
  gate.position.set(center.x, 0, center.z);
  const panel = addBox(gate, [0, 1.9, 0], [5.4, 3.7, 0.22], materials.wall, true);
  const stripe = addBox(gate, [0, 3.05, 0.13], [5.25, 0.08, 0.05], materials.red);
  const console = addBox(gate, [2.4, 1.4, 0.3], [0.35, 0.8, 0.16], requirement === "power" ? materials.red : materials.red);
  scene.add(gate);
  wallColliders.push(panel);
  gateMeshes.set(id, { gate, panel, stripe, console, requirement });
}

function addGates() {
  createGate("power-gate", 3, 4, "power");
  createGate("lab-gate", 7, 4, "keycard");
}

function addInteractable(id, name, hint, col, row, color, callback, size = 0.45) {
  const center = gridPosition(col, row);
  const group = new THREE.Group();
  group.position.set(center.x, 0, center.z);
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(size, 0), new THREE.MeshStandardMaterial({
    color, emissive: color, emissiveIntensity: 0.45, metalness: 0.35, roughness: 0.35,
  }));
  core.position.y = 1.05;
  core.castShadow = true;
  group.add(core);
  const halo = new THREE.Mesh(new THREE.TorusGeometry(size * 1.25, 0.025, 6, 24), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6 }));
  halo.position.y = 1.05;
  halo.rotation.x = Math.PI / 2;
  group.add(halo);
  const glow = new THREE.PointLight(color, 0.6, 4);
  glow.position.y = 1.15;
  group.add(glow);
  scene.add(group);
  const item = { id, name, hint, group, core, halo, callback, available: true };
  interactive.push(item);
}

function addObjectives() {
  addInteractable("fuse", "Fusible de repuesto", "RECOGER FUSIBLE", 2, 10, 0xc3b784, () => {
    hasFuse = true;
    removeItem("fuse");
    setObjective("Lleva el fusible al generador del ala este.");
    setSubtitle("Un fusible. Alguien marcó el camino con sangre seca.", "ALEX");
    updateInventory();
  }, 0.3);
  addInteractable("generator", "Generador auxiliar", "RESTAURAR ENERGÍA", 10, 10, 0xb35a48, () => {
    if (!hasFuse) return setSubtitle("Falta un fusible. Busca en el ala oeste.", "SISTEMA");
    hasPower = true;
    removeItem("generator");
    openGate("power-gate");
    $("power-status").classList.add("on");
    $("power-status").lastElementChild.textContent = "ENERGÍA RESTAURADA";
    setObjective("Busca las tarjetas de acceso del laboratorio.");
    setSubtitle("Energía restaurada. Desde el intercomunicador: —Alex, no confíes en las voces.", "INTERCOMUNICADOR");
    updateInventory();
    triggerScare(2.5);
  }, 0.65);
  addInteractable("keycard", "Tarjeta de acceso ECO", "RECOGER TARJETA", 2, 2, 0x9eb7a2, () => {
    if (!hasPower) return setSubtitle("El cierre magnético aún no tiene energía.", "SISTEMA");
    hasKeycard = true;
    removeItem("keycard");
    openGate("lab-gate");
    setObjective("Abre el laboratorio principal y encuentra el archivo original.");
    setSubtitle("SUJETO 001: ALEX. Fecha de ingreso: 2039. El resto está ilegible.", "ARCHIVO RECUPERADO");
    updateInventory();
  }, 0.38);
  addInteractable("experiment-file", "Registro original · Proyecto ECO", "RECUPERAR ARCHIVO", 10, 2, 0x9da98a, () => {
    if (!hasKeycard) return setSubtitle("El laboratorio requiere una tarjeta de acceso.", "SISTEMA");
    hasExperimentFile = true;
    removeItem("experiment-file");
    setObjective("Vuelve a la salida. No respondas si oyes tu nombre.");
    setSubtitle("«SUJETO 001: ALEX. Estado: DESCONOCIDO». La voz de tu hermana susurra: —No estás solo.", "REGISTRO ORIGINAL");
    monsterState = "hunt";
    triggerScare(4);
  }, 0.42);
  addInteractable("exit", "Puerta exterior", "ABRIR SALIDA", 2, 10, 0x73826b, () => {
    if (!hasExperimentFile) return setSubtitle("La salida está sellada. El archivo debe seguir aquí.", "SISTEMA");
    finishGame();
  }, 0.45);
  const exit = interactive.find((item) => item.id === "exit");
  exit.group.position.x += 1.6;
}

function removeItem(id) {
  const item = interactive.find((candidate) => candidate.id === id);
  if (item) {
    item.available = false;
    scene.remove(item.group);
  }
}

function openGate(id) {
  const gate = gateMeshes.get(id);
  if (!gate) return;
  gate.panel.visible = false;
  gate.stripe.visible = false;
  wallColliders.splice(wallColliders.indexOf(gate.panel), 1);
  gate.console.material = materials.green;
  const alarm = new THREE.PointLight(0x8caa68, 0.9, 6);
  alarm.position.set(gate.gate.position.x + 2.4, 1.8, gate.gate.position.z);
  scene.add(alarm);
  if (id === "power-gate") {
    gateMeshes.get("lab-gate").console.material = materials.green;
    gateMeshes.get("lab-gate").stripe.material = materials.green;
  }
}

function addMonster() {
  const monster = new THREE.Group();
  monster.name = "theImitator";
  const skin = new THREE.MeshStandardMaterial({ color: 0xb0b6a9, roughness: 0.88, emissive: 0x222522, emissiveIntensity: 0.25 });
  const shadow = new THREE.MeshStandardMaterial({ color: 0x090b0a, roughness: 0.96 });
  addBox(monster, [0, 2.3, 0], [0.66, 2.25, 0.48], skin, true);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.39, 10, 8), skin);
  head.scale.set(0.78, 1.18, 0.72);
  head.position.set(0.04, 3.8, -0.02);
  head.rotation.z = -0.12;
  monster.add(head);
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.09, 2.55, 7), skin);
    arm.position.set(side * 0.58, 1.85, 0);
    arm.rotation.z = side * -0.12;
    monster.add(arm);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.12, 1.7, 7), shadow);
    leg.position.set(side * 0.22, 0.78, 0);
    monster.add(leg);
  }
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), new THREE.MeshBasicMaterial({ color: 0x8c2821 }));
    eye.position.set(side * 0.11, 3.88, -0.27);
    monster.add(eye);
  }
  monster.position.copy(gridPosition(10, 6));
  monster.visible = false;
  scene.add(monster);
  scene.userData.monster = monster;
}

function setObjective(text) { objectiveText.textContent = text; }

function setSubtitle(text, speaker = "") {
  subtitle.innerHTML = `${text}${speaker ? `<span>${speaker}</span>` : ""}`;
  subtitle.classList.remove("hidden");
  subtitleTimer = 5.5;
}

function updateInventory() {
  const items = [];
  if (hasFuse) items.push("FUSIBLE");
  if (hasKeycard) items.push("TARJETA ECO");
  if (hasExperimentFile) items.push("ARCHIVO 001");
  $("inventory-items").textContent = items.length ? items.join("  ·  ") : "VACÍO";
}

function triggerScare(delay = 0) {
  scareTimer = delay;
}

function initAudio() {
  if (!audioContext) audioContext = new (window.AudioContext || window.webkitAudioContext)();
  if (audioContext.state === "suspended") audioContext.resume();
}

function playTone(frequency, duration = 0.1, volume = 0.045, type = "sine") {
  if (!audioContext) return;
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = type;
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(volume, audioContext.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + duration);
  oscillator.connect(gain).connect(audioContext.destination);
  oscillator.start();
  oscillator.stop(audioContext.currentTime + duration);
}

function gameStart() {
  if (gameOver) return;
  initAudio();
  titleScreen.classList.add("hidden");
  pauseScreen.classList.add("hidden");
  endingScreen.classList.add("hidden");
  hud.classList.remove("hidden");
  active = true;
  canvas.requestPointerLock?.();
  setSubtitle("«Si escuchas tu nombre, no respondas. Si escuchas tus pasos, deja de caminar.»", "NOTA EN LA PUERTA");
  setTimeout(() => setSubtitle("Alex... soy yo. Abre la puerta.", "VOZ DESCONOCIDA"), 7000);
}

function pauseGame() {
  if (!active || gameOver) return;
  active = false;
  pauseScreen.classList.remove("hidden");
  document.exitPointerLock?.();
}

function finishGame() {
  active = false;
  gameOver = true;
  document.exitPointerLock?.();
  hud.classList.add("hidden");
  $("ending-title").innerHTML = "NO ESTÁS<br /><em>SOLO.</em>";
  $("ending-copy").textContent = "Alex llega al bosque con el archivo en la mano. Desde el teléfono, la voz de su hermana susurra: «No estoy sola». A lo lejos, otra voz pronuncia su nombre.";
  endingScreen.classList.remove("hidden");
}

function failGame() {
  active = false;
  gameOver = true;
  document.exitPointerLock?.();
  hud.classList.add("hidden");
  $("ending-title").innerHTML = "AHORA<br /><em>ERES TÚ.</em>";
  $("ending-copy").textContent = "El Imitador aprendió tu voz. En algún lugar del bosque, alguien escucha una llamada y cree que eres tú.";
  endingScreen.classList.remove("hidden");
}

function restartGame() { window.location.reload(); }

function worldToCell(position) {
  return {
    col: Math.round(position.x / CELL + (GRID_X - 1) / 2),
    row: Math.round(position.z / CELL + (GRID_Z - 1) / 2),
  };
}

function walkable(row, col) {
  if (row < 0 || col < 0 || row >= GRID_Z || col >= GRID_X || map[row][col] === "#") return false;
  if (row === 4 && col === 3 && gateMeshes.get("power-gate")?.panel.visible) return false;
  if (row === 4 && col === 7 && gateMeshes.get("lab-gate")?.panel.visible) return false;
  return true;
}

function findPath(start, goal) {
  const queue = [start];
  const visited = new Map([[`${start.row},${start.col}`, null]]);
  let destination = null;
  while (queue.length) {
    const cell = queue.shift();
    if (cell.row === goal.row && cell.col === goal.col) { destination = cell; break; }
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const next = { row: cell.row + dr, col: cell.col + dc };
      const key = `${next.row},${next.col}`;
      if (!walkable(next.row, next.col) || visited.has(key)) continue;
      visited.set(key, cell);
      queue.push(next);
    }
  }
  if (!destination) return [];
  const path = [];
  let current = destination;
  while (current && !(current.row === start.row && current.col === start.col)) {
    path.unshift(current);
    current = visited.get(`${current.row},${current.col}`);
  }
  return path;
}

function collisionAt(position) {
  for (const wall of wallColliders) {
    if (!wall.visible) continue;
    const box = new THREE.Box3().setFromObject(wall);
    if (position.x > box.min.x - 0.32 && position.x < box.max.x + 0.32 && position.z > box.min.z - 0.32 && position.z < box.max.z + 0.32) return true;
  }
  return false;
}

function updatePlayer(delta) {
  const forward = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  const right = new THREE.Vector3(-forward.z, 0, forward.x);
  const direction = new THREE.Vector3();
  if (keys.has("KeyW")) direction.add(forward);
  if (keys.has("KeyS")) direction.sub(forward);
  if (keys.has("KeyD")) direction.add(right);
  if (keys.has("KeyA")) direction.sub(right);
  player.running = keys.has("ShiftLeft") || keys.has("ShiftRight");
  if (direction.lengthSq()) {
    direction.normalize();
    const speed = player.running ? 5.25 : 3.1;
    player.speed = speed;
    const distance = speed * delta;
    const nextX = player.position.clone();
    nextX.x += direction.x * distance;
    if (!collisionAt(nextX)) player.position.x = nextX.x;
    const nextZ = player.position.clone();
    nextZ.z += direction.z * distance;
    if (!collisionAt(nextZ)) player.position.z = nextZ.z;
    noiseTimer += delta;
    const footstepRate = player.running ? 0.32 : 0.62;
    if (noiseTimer > footstepRate) {
      noiseTimer = 0;
      nextFootstep = player.running ? 1 : 0.53;
      playTone(player.running ? 68 : 48, 0.09, player.running ? 0.055 : 0.018, "triangle");
    }
  } else {
    player.speed = 0;
    noiseTimer = 0;
    nextFootstep = 0;
  }
  camera.position.copy(player.position);
  camera.rotation.set(player.pitch, player.yaw, 0, "YXZ");
  flashlight.position.copy(camera.position);
  flashlight.position.y -= 0.08;
  flashlight.target.position.copy(camera.position).add(forward.applyAxisAngle(new THREE.Vector3(0, 1, 0), 0));
  flashlight.target.position.y += Math.sin(player.pitch) * 7;
  flashlight.target.position.add(new THREE.Vector3(Math.sin(player.yaw) * Math.cos(player.pitch), 0, Math.cos(player.yaw) * Math.cos(player.pitch)).multiplyScalar(-7));
  flashlight.visible = flashlightOn;
  $("flash-status").textContent = flashlightOn ? "ENCENDIDA" : "APAGADA";
  $("sanity-vignette").style.boxShadow = `inset 0 0 120px rgba(153, 20, 15, ${monsterState === "hunt" ? 0.35 : monsterState === "approach" ? 0.17 : 0})`;
}

function getTarget() {
  let best = null;
  let distance = 3.1;
  const direction = new THREE.Vector3();
  camera.getWorldDirection(direction);
  for (const item of interactive) {
    if (!item.available) continue;
    const targetPos = item.group.position.clone();
    targetPos.y += 1;
    const toTarget = targetPos.clone().sub(camera.position);
    const targetDistance = toTarget.length();
    if (targetDistance > distance) continue;
    if (direction.dot(toTarget.normalize()) < 0.25) continue;
    distance = targetDistance;
    best = item;
  }
  return best;
}

function updateInteractions() {
  currentTarget = getTarget();
  if (currentTarget) {
    interactPrompt.classList.remove("hidden");
    interactLabel.textContent = currentTarget.hint;
  } else {
    interactPrompt.classList.add("hidden");
  }
}

function interact() {
  if (!currentTarget || !currentTarget.available) return;
  currentTarget.callback();
  currentTarget = null;
  interactPrompt.classList.add("hidden");
  playTone(420, 0.13, 0.04, "sine");
}

function updateMonster(delta, time) {
  const monster = scene.userData.monster;
  const distance = monster.position.distanceTo(player.position);
  const playerDir = new THREE.Vector3();
  camera.getWorldDirection(playerDir);
  const toMonster = monster.position.clone().add(new THREE.Vector3(0, 2, 0)).sub(camera.position);
  const visibleInBeam = flashlightOn && toMonster.length() < 24 && playerDir.dot(toMonster.normalize()) > 0.94;
  if (!monster.visible) {
    if (time > 12 || scareTimer > 0) {
      monster.visible = true;
      monster.position.set(0, 0, -7);
      monsterState = "watching";
      lastSeen = time;
      setSubtitle("Al final del pasillo, algo te observa. No se mueve.", "ALEX");
    }
    return;
  }
  monster.lookAt(player.position.x, 2, player.position.z);
  monster.position.y = Math.sin(time * 2.3) * 0.06;
  const heard = nextFootstep > 0 && distance < (player.running ? 48 : 19);
  if (visibleInBeam && distance < 20) {
    stareTime += delta;
    lastSeen = time;
    monsterState = "watching";
    if (stareTime > 3.2) {
      monsterState = "approach";
      $("threat-warning").textContent = "DEJA DE MIRARLO";
      $("threat-warning").classList.remove("hidden");
    }
  } else {
    stareTime = Math.max(0, stareTime - delta * 0.7);
    $("threat-warning").classList.add("hidden");
    if (monsterState === "watching" && (heard || time - lastSeen > 7 || hasExperimentFile)) monsterState = "approach";
    if (monsterState === "approach" && (heard || hasExperimentFile)) monsterState = "hunt";
  }
  if (monsterState === "watching" || visibleInBeam) return;

  const start = worldToCell(monster.position);
  const goal = worldToCell(player.position);
  const path = findPath(start, goal);
  if (!path.length) return;
  const next = gridPosition(path[0].col, path[0].row);
  const moveDirection = new THREE.Vector3(next.x - monster.position.x, 0, next.z - monster.position.z);
  if (moveDirection.length() < 0.35) return;
  moveDirection.normalize();
  const speed = monsterState === "hunt" ? 2.75 : 0.85;
  monster.position.addScaledVector(moveDirection, delta * speed);
  if (distance < 1.65 && monsterState === "hunt") failGame();
}

function maybeScare(delta) {
  if (scareTimer <= 0) return;
  scareTimer -= delta;
  if (scareTimer <= 0) {
    playTone(52, 0.9, 0.07, "sawtooth");
    setSubtitle("Alex... abre. Tengo frío.", "VOZ DE TU HERMANA");
    emergencyLight.intensity = 0.15;
    setTimeout(() => { emergencyLight.intensity = 4; }, 700);
  }
}

function animateInteractables(time) {
  for (const item of interactive) {
    if (!item.available) continue;
    item.core.rotation.y += 0.01;
    item.core.rotation.x += 0.004;
    item.core.position.y = 1.05 + Math.sin(time * 1.7 + item.group.position.x) * 0.1;
    item.halo.rotation.z += 0.006;
  }
}

function animate() {
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.05);
  const time = clock.elapsedTime;
  if (active) {
    updatePlayer(delta);
    updateInteractions();
    updateMonster(delta, time);
    maybeScare(delta);
    if (subtitleTimer > 0) {
      subtitleTimer -= delta;
      if (subtitleTimer <= 0) subtitle.classList.add("hidden");
    }
  }
  animateInteractables(time);
  emergencyLight.intensity = 3.2 + Math.sin(time * 7.1) * 0.8;
  renderer.render(scene, camera);
}

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}

function onKeyDown(event) {
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code)) event.preventDefault();
  keys.add(event.code);
  if (event.repeat) return;
  if (event.code === "KeyE" && active) interact();
  if (event.code === "KeyF" && active) {
    flashlightOn = !flashlightOn;
    playTone(flashlightOn ? 740 : 320, 0.08, 0.025);
  }
  if (event.code === "Escape" && active) pauseGame();
}

function onPointerMove(event) {
  if (!active || document.pointerLockElement !== canvas) return;
  player.yaw -= event.movementX * 0.0022;
  player.pitch = THREE.MathUtils.clamp(player.pitch - event.movementY * 0.0022, -1.35, 1.35);
}

function boot() {
  buildWorld();
  $("start-button").addEventListener("click", gameStart);
  $("resume-button").addEventListener("click", gameStart);
  $("restart-button").addEventListener("click", restartGame);
  document.addEventListener("keydown", onKeyDown);
  document.addEventListener("keyup", (event) => keys.delete(event.code));
  document.addEventListener("mousemove", onPointerMove);
  document.addEventListener("pointerlockchange", () => {
    if (document.pointerLockElement !== canvas && active) pauseGame();
  });
  window.addEventListener("resize", onResize);
  animate();
}

try {
  boot();
} catch (error) {
  console.error("No se pudo iniciar No mires atrás:", error);
  $("loading-error").classList.remove("hidden");
}
