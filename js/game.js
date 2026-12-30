const save = loadSave();
const TRIP_DISTANCE = 1000;

let scene, camera, renderer, boatMesh, waterMesh, waterGeo;
let obstacles = [];
let coinsMesh = [];
let sceneryItems = []; // গাছ, থামানো নৌকা, হাঁটা মানুষ
let distance = 0;
let runCoins = 0;
let isRunning = true;
let keys = { left: false, right: false, brake: false };
let tick = 0;

// Web Audio (কোনো আলাদা MP3 ছাড়াই হর্ন, কয়েন ও ভুটভুটির ছন্দ)
let audioCtx = null;
let lastPuttTime = 0;

function ensureAudio() {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  if (audioCtx && audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
}

function playHorn() {
  ensureAudio();
  if (!audioCtx) return;
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = "sawtooth";
  osc.frequency.setValueAtTime(290, now);
  osc.frequency.exponentialRampToValueAtTime(235, now + 0.28);
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.14, now + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
  osc.connect(gain).connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + 0.35);
}

function playCoinSound() {
  ensureAudio();
  if (!audioCtx) return;
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(880, now);
  osc.frequency.setValueAtTime(1174, now + 0.07);
  gain.gain.setValueAtTime(0.09, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
  osc.connect(gain).connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + 0.22);
}

function playBoatPutt(brakeFactor) {
  if (!audioCtx || audioCtx.state !== "running" || !isRunning) return;
  const nowMs = performance.now();
  const interval = brakeFactor < 0.6 ? 260 : 175;
  if (nowMs - lastPuttTime < interval) return;
  lastPuttTime = nowMs;

  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(brakeFactor < 0.6 ? 62 : 84, now);
  osc.frequency.exponentialRampToValueAtTime(38, now + 0.09);
  gain.gain.setValueAtTime(0.045, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
  osc.connect(gain).connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + 0.11);
}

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
  scene.background = new THREE.Color(0x9ad1e8);
  scene.fog = new THREE.FogExp2(0x9ad1e8, 0.014);

  camera = new THREE.PerspectiveCamera(56, canvas.clientWidth / canvas.clientHeight, 0.1, 220);
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setSize(canvas.clientWidth, canvas.clientHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  scene.add(new THREE.AmbientLight(0xfff8eb, 0.85));
  const sun = new THREE.DirectionalLight(0xffe5b4, 1.15);
  sun.position.set(14, 24, 12);
  scene.add(sun);

  // ঢেউ খেলানো নদী/সাগর
  waterGeo = new THREE.PlaneGeometry(54, 260, 28, 60);
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x2c8c7e,
    roughness: 0.45,
    metalness: 0.08,
    flatShading: true
  });
  waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.z = -95;
  scene.add(waterMesh);

  // দুই পাড়ের মাটি
  const bankMat = new THREE.MeshStandardMaterial({ color: 0x4f772d, roughness: 0.9 });
  [-15.5, 15.5].forEach(x => {
    const bank = new THREE.Mesh(new THREE.BoxGeometry(14, 1.4, 260), bankMat);
    bank.position.set(x, -0.1, -95);
    scene.add(bank);
  });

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

  // সরু নৌকার তলা ও প্রো
  const hull = new THREE.Mesh(
    new THREE.BoxGeometry(1.35, 0.45, 3.2),
    new THREE.MeshStandardMaterial({ color: cfg.color, roughness: 0.7 })
  );
  hull.position.y = 0.25;
  group.add(hull);

  const bow = new THREE.Mesh(
    new THREE.ConeGeometry(0.95, 1.2, 4),
    new THREE.MeshStandardMaterial({ color: cfg.color, roughness: 0.7 })
  );
  bow.rotation.x = -Math.PI / 2;
  bow.rotation.z = Math.PI / 4;
  bow.scale.set(1, 0.45, 1);
  bow.position.set(0, 0.25, -2.0);
  group.add(bow);

  // ছাউনি / কেবিন
  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(1.05, 0.65, 1.5),
    new THREE.MeshStandardMaterial({ color: 0xd4a373, roughness: 0.8 })
  );
  cabin.position.set(0, 0.78, 0.15);
  group.add(cabin);

  // ছাদের র‍্যাক / ত্রিপল
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 0.12, 1.65),
    new THREE.MeshStandardMaterial({ color: 0x2b2d42 })
  );
  roof.position.set(0, 1.15, 0.15);
  group.add(roof);

  group.scale.setScalar(cfg.scale);
  boatMesh = group;
  scene.add(boatMesh);

  camera.position.set(0, cfg.camY, cfg.camZ);
  camera.lookAt(0, 0.6, -8);
}

function makeParkedBoat(colorHex) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 0.38, 2.5),
    new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.85 })
  );
  body.position.y = 0.18;
  g.add(body);
  const shade = new THREE.Mesh(
    new THREE.BoxGeometry(0.8, 0.3, 0.9),
    new THREE.MeshStandardMaterial({ color: 0x8d99ae })
  );
  shade.position.set(0, 0.5, 0.2);
  g.add(shade);
  return g;
}

function makePerson(shirtHex) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.22, 0.85, 6),
    new THREE.MeshStandardMaterial({ color: shirtHex })
  );
  body.position.y = 0.45;
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xc68642 })
  );
  head.position.y = 1.02;
  g.add(body, head);
  return g;
}

function makeTree() {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.32, 1.6, 6),
    new THREE.MeshStandardMaterial({ color: 0x6f4e37 })
  );
  trunk.position.y = 0.8;
  const crown = new THREE.Mesh(
    new THREE.DodecahedronGeometry(1.35, 0),
    new THREE.MeshStandardMaterial({ color: 0x2d6a4f, flatShading: true })
  );
  crown.position.y = 2.3;
  g.add(trunk, crown);
  return g;
}

function spawnScenery(zPos) {
  const sides = [-1, 1];
  sides.forEach(side => {
    const baseX = side * (10.5 + Math.random() * 8.5);
    const r = Math.random();

    if (r < 0.35) {
      // থামানো নৌকা (পাড়ের কাছাকাছি)
      const boat = makeParkedBoat([0x7f4f24, 0x3d5a80, 0x9b2226, 0x588157][Math.floor(Math.random() * 4)]);
      boat.position.set(side * (8.4 + Math.random() * 1.4), 0.05, zPos);
      boat.rotation.y = side * 0.25 + (Math.random() - 0.5) * 0.2;
      scene.add(boat);
      sceneryItems.push({ mesh: boat, kind: "boat", phase: Math.random() * 6 });
    } else if (r < 0.72) {
      // পাড় ধরে চলাচল করা মানুষ
      const person = makePerson([0xf4a261, 0xe9c46a, 0x2a9d8f, 0xffffff][Math.floor(Math.random() * 4)]);
      person.position.set(side * (9.6 + Math.random() * 2.5), 0.55, zPos);
      scene.add(person);
      sceneryItems.push({
        mesh: person,
        kind: "person",
        dir: Math.random() < 0.5 ? 1 : -1,
        phase: Math.random() * 6
      });
    } else {
      // নদীপাড়ের গাছ
      const tree = makeTree();
      tree.position.set(baseX, 0.5, zPos);
      tree.scale.setScalar(0.8 + Math.random() * 0.6);
      scene.add(tree);
      sceneryItems.push({ mesh: tree, kind: "tree", phase: 0 });
    }
  });
}

function seedInitialScenery() {
  for (let z = -15; z > -150; z -= 9) {
    spawnScenery(z);
  }
}

function spawnEntity(type) {
  const laneX = (Math.random() - 0.5) * 11;
  if (type === "coin") {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.45, 0.16, 12),
      new THREE.MeshStandardMaterial({ color: 0xffd166, emissive: 0x664400 })
    );
    mesh.rotation.x = Math.PI / 2;
    mesh.position.set(laneX, 0.9, -110);
    scene.add(mesh);
    coinsMesh.push(mesh);
  } else {
    // কচুরিপানা/বয়া টাইপ বাধা
    const mesh = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.95, 0),
      new THREE.MeshStandardMaterial({ color: 0x386641, flatShading: true })
    );
    mesh.position.set(laneX, 0.35, -110);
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

  document.getElementById("btn-horn").addEventListener("click", playHorn);
  document.getElementById("shop-btn").addEventListener("click", () => {
    isRunning = false;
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
  updateHUD();
}

function updateHUD() {
  coinEl.textContent = save.coins;
  boatNameEl.textContent = getBoatById(save.active).name;
  distEl.textContent = `${Math.floor(distance)} / ${TRIP_DISTANCE} মি.`;
  progressEl.style.width = `${Math.min((distance / TRIP_DISTANCE) * 100, 100)}%`;

  if (distance < 350) {
    zoneEl.textContent = "খাল ও শাখানদী";
    waterMesh.material.color.setHex(0x2c8c7e);
  } else if (distance < 700) {
    zoneEl.textContent = "বড় নদী (পদ্মা/মেঘনা)";
    waterMesh.material.color.setHex(0x277da1);
  } else {
    zoneEl.textContent = "মোহনা ও বঙ্গোপসাগর";
    waterMesh.material.color.setHex(0x0b4f6c);
  }
}

function animateWaves() {
  const pos = waterGeo.attributes.position;
  const amp = distance < 350 ? 0.14 : distance < 700 ? 0.25 : 0.42;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const zWave = Math.sin(x * 0.35 + tick * 0.06) * Math.cos(y * 0.12 + tick * 0.05) * amp;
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

    if (keys.left) boatMesh.position.x -= cfg.turn;
    if (keys.right) boatMesh.position.x += cfg.turn;
    boatMesh.position.x = Math.max(-5.8, Math.min(5.8, boatMesh.position.x));

    // পানিতে হালকা দোলা
    boatMesh.position.y = Math.sin(tick * 0.12) * 0.08;
    boatMesh.rotation.z = (keys.left ? 0.09 : keys.right ? -0.09 : Math.sin(tick * 0.08) * 0.03);

    // পাড়ের মানুষ, থামানো নৌকা ও গাছ এগিয়ে আনা
    for (let i = sceneryItems.length - 1; i >= 0; i--) {
      const item = sceneryItems[i];
      item.mesh.position.z += speed * 1.65;
      if (item.kind === "boat") {
        item.mesh.rotation.z = Math.sin(tick * 0.06 + item.phase) * 0.05;
      } else if (item.kind === "person") {
        item.mesh.position.x += item.dir * 0.015;
        item.mesh.position.y = 0.55 + Math.abs(Math.sin(tick * 0.18 + item.phase)) * 0.08;
      }
      if (item.mesh.position.z > 20) {
        scene.remove(item.mesh);
        sceneryItems.splice(i, 1);
        spawnScenery(-135 - Math.random() * 15);
      }
    }

    if (Math.random() < 0.016) spawnEntity("obstacle");
    if (Math.random() < 0.025) spawnEntity("coin");

    obstacles.forEach((o, i) => {
      o.position.z += speed * 1.65;
      if (o.position.distanceTo(boatMesh.position) < 1.45) finishTrip(false);
      if (o.position.z > 18) { scene.remove(o); obstacles.splice(i, 1); }
    });

    coinsMesh.forEach((c, i) => {
      c.position.z += speed * 1.65;
      c.rotation.z += 0.06;
      if (c.position.distanceTo(boatMesh.position) < 1.8) {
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
