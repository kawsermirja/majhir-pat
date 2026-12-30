const save = loadSave();
const TRIP_DISTANCE = 1000;

let scene, camera, renderer, boatMesh, waterMesh, waterGeo;
let obstacles = [];
let coinsMesh = [];
let sceneryItems = [];
let distance = 0;
let runCoins = 0;
let isRunning = true;
let keys = { left: false, right: false, brake: false };
let tick = 0;

// Web Audio সাউন্ড সিস্টেম (নদী + নৌকা + হর্ন + কয়েন + ইভেন্ট)
let audioCtx = null;
let soundEnabled = true;
let riverGain = null;
let riverFilter = null;
let engineOsc = null;
let engineSubOsc = null;
let engineGain = null;
let lastPuttTime = 0;

const BOAT_AUDIO = {
  vutvuti: { baseFreq: 66,  subFreq: 33,  puttMs: 165, vol: 0.055 },
  wooden:  { baseFreq: 52,  subFreq: 26,  puttMs: 220, vol: 0.04  },
  trawler: { baseFreq: 78,  subFreq: 39,  puttMs: 140, vol: 0.07  },
  launch:  { baseFreq: 95,  subFreq: 47,  puttMs: 120, vol: 0.08  },
  ship:    { baseFreq: 58,  subFreq: 29,  puttMs: 190, vol: 0.095 }
};

function ensureAudio() {
  if (!soundEnabled) return;
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    audioCtx = new Ctx();
    setupRiverSound();
    setupEngineLoop();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  updateAudioVolumes();
}

function setupRiverSound() {
  // নয়েজ বাফার দিয়ে নদীর প্রবাহ ও ঢেউয়ের শব্দ
  const bufferSize = audioCtx.sampleRate * 2;
  const noiseBuffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  let lastOut = 0;
  for (let i = 0; i < bufferSize; i++) {
    const white = Math.random() * 2 - 1;
    // ব্রাউন-নয়েজ ধাঁচের নরম পানির শব্দ
    data[i] = (lastOut + 0.03 * white) / 1.03;
    lastOut = data[i];
    data[i] *= 2.8;
  }

  const noise = audioCtx.createBufferSource();
  noise.buffer = noiseBuffer;
  noise.loop = true;

  riverFilter = audioCtx.createBiquadFilter();
  riverFilter.type = "bandpass";
  riverFilter.frequency.value = 420;
  riverFilter.Q.value = 0.7;

  riverGain = audioCtx.createGain();
  riverGain.gain.value = 0.001;

  noise.connect(riverFilter).connect(riverGain).connect(audioCtx.destination);
  noise.start();
}

function setupEngineLoop() {
  engineOsc = audioCtx.createOscillator();
  engineSubOsc = audioCtx.createOscillator();
  const filter = audioCtx.createBiquadFilter();
  engineGain = audioCtx.createGain();

  engineOsc.type = "sawtooth";
  engineSubOsc.type = "triangle";
  filter.type = "lowpass";
  filter.frequency.value = 260;

  engineGain.gain.value = 0.001;

  engineOsc.connect(filter);
  engineSubOsc.connect(filter);
  filter.connect(engineGain).connect(audioCtx.destination);

  engineOsc.start();
  engineSubOsc.start();
}

function updateAudioVolumes() {
  if (!audioCtx || !riverGain || !engineGain) return;
  const now = audioCtx.currentTime;

  if (!soundEnabled) {
    riverGain.gain.setTargetAtTime(0.0001, now, 0.08);
    engineGain.gain.setTargetAtTime(0.0001, now, 0.08);
    return;
  }

  const cfg = getBoatById(save.active);
  const spec = BOAT_AUDIO[cfg.id] || BOAT_AUDIO.vutvuti;

  // খাল -> নদী -> সাগরে গেলে নদীর শব্দ আরেকটু গভীর/বড় হয়
  const zoneBoost = distance < 350 ? 1.0 : distance < 700 ? 1.25 : 1.55;
  const riverTarget = isRunning ? 0.075 * zoneBoost : 0.025;
  const riverFreq = distance < 350 ? 440 : distance < 700 ? 340 : 250;

  riverGain.gain.setTargetAtTime(riverTarget, now, 0.25);
  riverFilter.frequency.setTargetAtTime(riverFreq, now, 0.25);

  const brakeFactor = keys.brake ? 0.55 : 1.0;
  engineOsc.frequency.setTargetAtTime(spec.baseFreq * brakeFactor, now, 0.12);
  engineSubOsc.frequency.setTargetAtTime(spec.subFreq * brakeFactor, now, 0.12);
  engineGain.gain.setTargetAtTime(isRunning ? spec.vol * brakeFactor : 0.008, now, 0.15);
}

function playBoatPutt(brakeFactor) {
  if (!soundEnabled || !audioCtx || audioCtx.state !== "running" || !isRunning) return;
  const cfg = getBoatById(save.active);
  const spec = BOAT_AUDIO[cfg.id] || BOAT_AUDIO.vutvuti;
  const nowMs = performance.now();
  const interval = brakeFactor < 0.6 ? spec.puttMs * 1.45 : spec.puttMs;
  if (nowMs - lastPuttTime < interval) return;
  lastPuttTime = nowMs;

  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(spec.baseFreq * (brakeFactor < 0.6 ? 0.8 : 1.15), now);
  osc.frequency.exponentialRampToValueAtTime(spec.subFreq * 0.9, now + 0.085);
  gain.gain.setValueAtTime(spec.vol * 0.85, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
  osc.connect(gain).connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + 0.1);
}

function playHorn() {
  ensureAudio();
  if (!soundEnabled || !audioCtx) return;
  const now = audioCtx.currentTime;

  [310, 388].forEach((freq, idx) => {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = idx === 0 ? "sawtooth" : "triangle";
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.72, now + 0.36);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.44);
  });
}

function playCoinSound() {
  ensureAudio();
  if (!soundEnabled || !audioCtx) return;
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(920, now);
  osc.frequency.setValueAtTime(1320, now + 0.07);
  gain.gain.setValueAtTime(0.11, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
  osc.connect(gain).connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + 0.24);
}

function playTripEndSound(success) {
  if (!soundEnabled || !audioCtx) return;
  const now = audioCtx.currentTime;
  const notes = success ? [523, 659, 784, 1046] : [220, 165, 110];
  notes.forEach((freq, i) => {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = success ? "triangle" : "sawtooth";
    const t = now + i * 0.1;
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(0.09, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(t);
    osc.stop(t + 0.26);
  });
}

// রঙিন বাংলা সাইনবোর্ড ও জানালার টেক্সচার
function makeSignTexture(bgHex, titleText, subText) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext("2d");

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 256);

  ctx.fillStyle = "rgba(15, 23, 42, 0.32)";
  ctx.fillRect(0, 128, 512, 128);
  for (let x = 28; x < 480; x += 92) {
    ctx.fillStyle = "#ffe082";
    ctx.fillRect(x, 152, 54, 62);
  }

  ctx.fillStyle = "#ffbe0b";
  ctx.fillRect(16, 18, 480, 92);
  ctx.strokeStyle = "#111827";
  ctx.lineWidth = 6;
  ctx.strokeRect(16, 18, 480, 92);

  ctx.fillStyle = "#111827";
  ctx.font = "bold 42px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(titleText, 256, 56);

  ctx.font = "bold 24px sans-serif";
  ctx.fillStyle = "#7f1d1d";
  ctx.fillText(subText, 256, 92);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCurbTexture() {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 512;
  const ctx = c.getContext("2d");
  const stripeH = 64;
  for (let y = 0; y < 512; y += stripeH) {
    ctx.fillStyle = (y / stripeH) % 2 === 0 ? "#ffb703" : "#111827";
    ctx.fillRect(0, y, 128, stripeH);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 24);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSkyTexture() {
  const c = document.createElement("canvas");
  c.width = 32;
  c.height = 512;
  const ctx = c.getContext("2d");
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, "#2b193d");
  grad.addColorStop(0.38, "#9b3d6c");
  grad.addColorStop(0.72, "#ff8c61");
  grad.addColorStop(1.0, "#ffd166");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 32, 512);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const SIGN_PRESETS = [
  { bg: "#6a1b9a", title: "নদীপাড় চা ঘর", sub: "গরম চা ও নাস্তা" },
  { bg: "#00695c", title: "সোনার বাংলা ঘাট", sub: "লঞ্চ ও ট্রলার" },
  { bg: "#c62828", title: "মামা, যাবেন?", sub: "সরাসরি মোহনা" },
  { bg: "#1565c0", title: "সততা স্টোর", sub: "মুদি ও বরফ" },
  { bg: "#ef6c00", title: "কাশ্মীরি বিরিয়ানি", sub: "ঘাটের মোড়ে" }
];

const coinEl = document.getElementById("coin-count");
const boatNameEl = document.getElementById("active-boat-name");
const zoneEl = document.getElementById("zone-label");
const distEl = document.getElementById("distance-label");
const progressEl = document.getElementById("progress-fill");
const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlay-title");
const earnedEl = document.getElementById("earned-coins");
const boatListEl = document.getElementById("boat-list");

function init() {
  const canvas = document.getElementById("game-canvas");
  scene = new THREE.Scene();
  scene.background = makeSkyTexture();
  scene.fog = new THREE.FogExp2(0xe07a5f, 0.0085);

  camera = new THREE.PerspectiveCamera(58, canvas.clientWidth / canvas.clientHeight, 0.1, 260);
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setSize(canvas.clientWidth, canvas.clientHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.22;

  scene.add(new THREE.HemisphereLight(0xffb5a7, 0x1d3557, 1.15));
  const sun = new THREE.DirectionalLight(0xffd166, 1.65);
  sun.position.set(16, 26, -40);
  scene.add(sun);

  const neonLeft = new THREE.PointLight(0xff4d6d, 1.8, 35);
  neonLeft.position.set(-9, 4, -8);
  scene.add(neonLeft);

  const neonRight = new THREE.PointLight(0x4cc9f0, 1.8, 35);
  neonRight.position.set(9, 4, -8);
  scene.add(neonRight);

  waterGeo = new THREE.PlaneGeometry(34, 280, 28, 64);
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x0096c7,
    emissive: 0x072a40,
    roughness: 0.18,
    metalness: 0.55,
    flatShading: true
  });
  waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.z = -105;
  scene.add(waterMesh);

  const curbTex = makeCurbTexture();
  [-8.6, 8.6].forEach(x => {
    const curb = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.9, 280),
      new THREE.MeshStandardMaterial({ map: curbTex, roughness: 0.5 })
    );
    curb.position.set(x, 0.25, -105);
    scene.add(curb);

    const bank = new THREE.Mesh(
      new THREE.BoxGeometry(16, 1.2, 280),
      new THREE.MeshStandardMaterial({ color: 0x2b9348, roughness: 0.85 })
    );
    bank.position.set(x + (x < 0 ? -8.5 : 8.5), 0.1, -105);
    scene.add(bank);
  });

  for (let z = -18; z > -160; z -= 22) {
    const garland = new THREE.Mesh(
      new THREE.BoxGeometry(18.5, 0.22, 0.22),
      new THREE.MeshBasicMaterial({ color: z % 44 === 0 ? 0xffbe0b : 0xff006e })
    );
    garland.position.set(0, 7.6, z);
    scene.add(garland);
  }

  createBoat();
  seedInitialScenery();
  bindControls();
  updateHUD();
  animate();
}

function createBoat() {
  if (boatMesh) scene.remove(boatMesh);
  const cfg = getBoatById(save.active);
  const group = new THREE.Group();

  const hull = new THREE.Mesh(
    new THREE.BoxGeometry(1.45, 0.55, 3.3),
    new THREE.MeshStandardMaterial({ color: cfg.color, roughness: 0.35, metalness: 0.2 })
  );
  hull.position.y = 0.35;
  group.add(hull);

  const bow = new THREE.Mesh(
    new THREE.ConeGeometry(1.05, 1.3, 4),
    new THREE.MeshStandardMaterial({ color: cfg.color, roughness: 0.35, metalness: 0.2 })
  );
  bow.rotation.x = -Math.PI / 2;
  bow.rotation.z = Math.PI / 4;
  bow.scale.set(1, 0.5, 1);
  bow.position.set(0, 0.35, -2.1);
  group.add(bow);

  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(1.15, 0.72, 1.55),
    new THREE.MeshStandardMaterial({ color: 0xffbe0b, roughness: 0.45 })
  );
  cabin.position.set(0, 0.92, 0.15);
  group.add(cabin);

  const lamp = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xfff3b0 })
  );
  lamp.position.set(0, 0.75, -2.5);
  group.add(lamp);

  group.scale.setScalar(cfg.scale);
  boatMesh = group;
  scene.add(boatMesh);

  camera.position.set(0, cfg.camY, cfg.camZ);
  camera.lookAt(0, 1.1, -12);
  updateAudioVolumes();
}

function makeBuilding() {
  const preset = SIGN_PRESETS[Math.floor(Math.random() * SIGN_PRESETS.length)];
  const h = 5.5 + Math.random() * 8.5;
  const w = 5.2 + Math.random() * 2.4;
  const d = 5.2 + Math.random() * 2.2;

  const tex = makeSignTexture(preset.bg, preset.title, preset.sub);
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.y = h / 2 + 0.5;

  const trim = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.25, 0.35, d + 0.25),
    new THREE.MeshBasicMaterial({ color: Math.random() < 0.5 ? 0xffbe0b : 0x00f5d4 })
  );
  trim.position.y = h / 2 + 0.4;
  mesh.add(trim);
  return mesh;
}

function makeParkedBoat(hullHex, canopyHex) {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(
    new THREE.BoxGeometry(1.3, 0.48, 3.1),
    new THREE.MeshStandardMaterial({ color: hullHex, roughness: 0.4 })
  );
  hull.position.y = 0.26;
  const canopy = new THREE.Mesh(
    new THREE.BoxGeometry(1.05, 0.45, 1.3),
    new THREE.MeshStandardMaterial({ color: canopyHex, roughness: 0.5 })
  );
  canopy.position.set(0, 0.7, 0.1);
  const light = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffd166 })
  );
  light.position.set(0, 1.05, -1.2);
  g.add(hull, canopy, light);
  return g;
}

function makePerson(shirtHex) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.26, 0.95, 7),
    new THREE.MeshStandardMaterial({ color: shirtHex })
  );
  body.position.y = 0.5;
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.21, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xd49a6a })
  );
  head.position.y = 1.15;
  g.add(body, head);
  return g;
}

function spawnScenery(zPos) {
  const colors = [0xff006e, 0xfb5607, 0xffbe0b, 0x3a86ff, 0x8338ec, 0x06d6a0];
  [-1, 1].forEach(side => {
    const bldg = makeBuilding();
    bldg.position.set(side * (13.8 + Math.random() * 2.5), bldg.position.y, zPos);
    bldg.rotation.y = side * -Math.PI / 2;
    scene.add(bldg);
    sceneryItems.push({ mesh: bldg, kind: "bldg", phase: 0 });

    if (Math.random() < 0.75) {
      const boat = makeParkedBoat(
        colors[Math.floor(Math.random() * colors.length)],
        colors[Math.floor(Math.random() * colors.length)]
      );
      boat.position.set(side * (7.2 + Math.random() * 0.8), 0.12, zPos + (Math.random() - 0.5) * 6);
      boat.rotation.y = side * 0.15;
      scene.add(boat);
      sceneryItems.push({ mesh: boat, kind: "boat", phase: Math.random() * 6 });
    }

    if (Math.random() < 0.85) {
      const person = makePerson(colors[Math.floor(Math.random() * colors.length)]);
      person.position.set(side * (9.5 + Math.random() * 1.6), 0.7, zPos + 3);
      scene.add(person);
      sceneryItems.push({
        mesh: person,
        kind: "person",
        dir: Math.random() < 0.5 ? 1 : -1,
        phase: Math.random() * 6
      });
    }
  });
}

function seedInitialScenery() {
  for (let z = -10; z > -170; z -= 11) {
    spawnScenery(z);
  }
}

function spawnEntity(type) {
  const laneX = (Math.random() - 0.5) * 10.5;
  if (type === "coin") {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.55, 0.2, 14),
      new THREE.MeshStandardMaterial({ color: 0xffd166, emissive: 0xff9f1c, emissiveIntensity: 0.7 })
    );
    mesh.rotation.x = Math.PI / 2;
    mesh.position.set(laneX, 1.05, -125);
    scene.add(mesh);
    coinsMesh.push(mesh);
  } else {
    const mesh = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1.05, 0),
      new THREE.MeshStandardMaterial({ color: 0xff595e, emissive: 0x590d22, flatShading: true })
    );
    mesh.position.set(laneX, 0.45, -125);
    scene.add(mesh);
    obstacles.push(mesh);
  }
}

function bindControls() {
  const hold = (id, key) => {
    const el = document.getElementById(id);
    const on = () => { ensureAudio(); keys[key] = true; };
    const off = () => { keys[key] = false; };
    el.addEventListener("pointerdown", on);
    el.addEventListener("pointerup", off);
    el.addEventListener("pointerleave", off);
    el.addEventListener("pointercancel", off);
  };
  hold("btn-left", "left");
  hold("btn-right", "right");
  hold("btn-brake", "brake");

  document.getElementById("game-canvas").addEventListener("pointerdown", ensureAudio, { once: true });

  const soundBtn = document.getElementById("sound-btn");
  if (soundBtn) {
    soundBtn.addEventListener("click", () => {
      soundEnabled = !soundEnabled;
      soundBtn.textContent = soundEnabled ? "🔊" : "🔇";
      ensureAudio();
      updateAudioVolumes();
    });
  }

  document.getElementById("btn-horn").addEventListener("click", playHorn);
  document.getElementById("shop-btn").addEventListener("click", () => {
    isRunning = false;
    updateAudioVolumes();
    openOverlay("ডক / নৌকা আপগ্রেড", false);
  });
  document.getElementById("restart-btn").addEventListener("click", resetTrip);
}

function openOverlay(title, isTripEnd) {
  overlayTitle.textContent = title;
  earnedEl.textContent = runCoins;
  document.getElementById("overlay-desc").style.display = isTripEnd ? "block" : "none";
  renderShop();
  overlay.classList.remove("hidden");
}

function renderShop() {
  boatListEl.innerHTML = "";
  BOATS.forEach(b => {
    const owned = save.unlocked.includes(b.id);
    const active = save.active === b.id;
    const card = document.createElement("div");
    card.className = "boat-card";
    card.innerHTML = `<div><strong>${b.name}</strong><br><small>দাম: ${b.cost} কয়েন</small></div>`;
    const btn = document.createElement("button");
    if (active) {
      btn.textContent = "চালু আছে";
      btn.disabled = true;
    } else if (owned) {
      btn.textContent = "সিলেক্ট";
      btn.onclick = () => {
        save.active = b.id;
        saveData(save);
        createBoat();
        updateHUD();
        renderShop();
      };
    } else {
      btn.textContent = `কিনুন (${b.cost})`;
      btn.disabled = save.coins < b.cost;
      btn.onclick = () => {
        if (save.coins >= b.cost) {
          save.coins -= b.cost;
          save.unlocked.push(b.id);
          save.active = b.id;
          saveData(save);
          createBoat();
          updateHUD();
          renderShop();
        }
      };
    }
    card.appendChild(btn);
    boatListEl.appendChild(card);
  });
}

function finishTrip(success) {
  isRunning = false;
  updateAudioVolumes();
  playTripEndSound(success);
  const cfg = getBoatById(save.active);
  const payout = Math.round((success ? 100 : 35) * cfg.bonus) + runCoins;
  runCoins = payout;
  save.coins += payout;
  saveData(save);
  updateHUD();
  openOverlay(success ? "বঙ্গোপসাগরে পৌঁছে গেছেন!" : "বাধায় ধাক্কা লেগেছে!", true);
}

function resetTrip() {
  obstacles.forEach(m => scene.remove(m));
  coinsMesh.forEach(m => scene.remove(m));
  obstacles = [];
  coinsMesh = [];
  distance = 0;
  runCoins = 0;
  boatMesh.position.x = 0;
  isRunning = true;
  overlay.classList.add("hidden");
  ensureAudio();
  updateHUD();
}

function updateHUD() {
  coinEl.textContent = save.coins;
  boatNameEl.textContent = getBoatById(save.active).name;
  distEl.textContent = `${Math.floor(distance)} / ${TRIP_DISTANCE} মি.`;
  progressEl.style.width = `${Math.min((distance / TRIP_DISTANCE) * 100, 100)}%`;

  if (distance < 350) {
    zoneEl.textContent = "খাল ও শাখানদী";
    waterMesh.material.color.setHex(0x00b4d8);
  } else if (distance < 700) {
    zoneEl.textContent = "বড় নদী (পদ্মা/মেঘনা)";
    waterMesh.material.color.setHex(0x0077b6);
  } else {
    zoneEl.textContent = "মোহনা ও বঙ্গোপসাগর";
    waterMesh.material.color.setHex(0x03045e);
  }
}

function animateWaves() {
  const pos = waterGeo.attributes.position;
  const amp = distance < 350 ? 0.16 : distance < 700 ? 0.28 : 0.45;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const zWave = Math.sin(x * 0.35 + tick * 0.06) * Math.cos(y * 0.14 + tick * 0.05) * amp;
    pos.setZ(i, zWave);
  }
  pos.needsUpdate = true;
}

function animate() {
  requestAnimationFrame(animate);
  tick++;
  animateWaves();

  if (isRunning) {
    const cfg = getBoatById(save.active);
    const brakeFactor = keys.brake ? 0.4 : 1.0;
    const speed = cfg.speed * brakeFactor;
    distance += speed * 1.15;

    playBoatPutt(brakeFactor);
    if (tick % 30 === 0) updateAudioVolumes();

    if (keys.left) boatMesh.position.x -= cfg.turn;
    if (keys.right) boatMesh.position.x += cfg.turn;
    boatMesh.position.x = Math.max(-5.6, Math.min(5.6, boatMesh.position.x));

    boatMesh.position.y = Math.sin(tick * 0.12) * 0.09;
    boatMesh.rotation.z = (keys.left ? 0.1 : keys.right ? -0.1 : Math.sin(tick * 0.08) * 0.03);

    for (let i = sceneryItems.length - 1; i >= 0; i--) {
      const item = sceneryItems[i];
      item.mesh.position.z += speed * 1.75;
      if (item.kind === "boat") {
        item.mesh.rotation.z = Math.sin(tick * 0.07 + item.phase) * 0.06;
      } else if (item.kind === "person") {
        item.mesh.position.x += item.dir * 0.018;
        item.mesh.position.y = 0.7 + Math.abs(Math.sin(tick * 0.2 + item.phase)) * 0.1;
      }
      if (item.mesh.position.z > 22) {
        scene.remove(item.mesh);
        sceneryItems.splice(i, 1);
        spawnScenery(-155 - Math.random() * 15);
      }
    }

    if (Math.random() < 0.016) spawnEntity("obstacle");
    if (Math.random() < 0.026) spawnEntity("coin");

    obstacles.forEach((o, i) => {
      o.position.z += speed * 1.75;
      if (o.position.distanceTo(boatMesh.position) < 1.5) finishTrip(false);
      if (o.position.z > 18) { scene.remove(o); obstacles.splice(i, 1); }
    });

    coinsMesh.forEach((c, i) => {
      c.position.z += speed * 1.75;
      c.rotation.z += 0.07;
      if (c.position.distanceTo(boatMesh.position) < 1.85) {
        runCoins += 20;
        playCoinSound();
        scene.remove(c);
        coinsMesh.splice(i, 1);
      } else if (c.position.z > 18) {
        scene.remove(c);
        coinsMesh.splice(i, 1);
      }
    });

    if (distance >= TRIP_DISTANCE) finishTrip(true);
    updateHUD();
  }
  renderer.render(scene, camera);
}

window.addEventListener("resize", () => {
  const c = document.getElementById("game-canvas");
  camera.aspect = c.clientWidth / c.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(c.clientWidth, c.clientHeight);
});

init();
