const save = loadSave();
const TRIP_DISTANCE = 1000;

let scene, camera, renderer, boatMesh, waterMat;
let obstacles = [];
let coinsMesh = [];
let distance = 0;
let runCoins = 0;
let isRunning = true;
let keys = { left: false, right: false, brake: false };

// UI এলিমেন্ট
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
  scene.background = new THREE.Color(0x8ecae6);
  scene.fog = new THREE.Fog(0x8ecae6, 18, 90);

  camera = new THREE.PerspectiveCamera(60, canvas.clientWidth / canvas.clientHeight, 0.1, 200);
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setSize(canvas.clientWidth, canvas.clientHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  // আলো
  scene.add(new THREE.AmbientLight(0xffffff, 0.8));
  const sun = new THREE.DirectionalLight(0xfff3b0, 1.1);
  sun.position.set(10, 20, 10);
  scene.add(sun);

  // পানি (খাল থেকে সাগর)
  waterMat = new THREE.MeshStandardMaterial({ color: 0x2a9d8f, roughness: 0.35, metalness: 0.1 });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(40, 260, 10, 20), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.z = -90;
  scene.add(water);

  // দুই পাড় (সাগরে গিয়ে হারিয়ে যাবে বা দূরে সরবে)
  const bankMat = new THREE.MeshStandardMaterial({ color: 0x588157 });
  [-13, 13].forEach(x => {
    const bank = new THREE.Mesh(new THREE.BoxGeometry(10, 2, 260), bankMat);
    bank.position.set(x, 0.5, -90);
    scene.add(bank);
  });

  createBoat();
  bindControls();
  updateHUD();
  animate();
}

function createBoat() {
  if (boatMesh) scene.remove(boatMesh);
  const cfg = getBoatById(save.active);
  const group = new THREE.Group();

  // লো-পলি হুল (ভুটভুটি/নৌকার বডি)
  const hull = new THREE.Mesh(
    new THREE.BoxGeometry(1.4, 0.6, 3.0),
    new THREE.MeshStandardMaterial({ color: cfg.color })
  );
  hull.position.y = 0.35;
  group.add(hull);

  // ছাউনি / কেবিন
  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 0.8, 1.4),
    new THREE.MeshStandardMaterial({ color: 0xf4a261 })
  );
  cabin.position.set(0, 0.95, 0.2);
  group.add(cabin);

  group.scale.setScalar(cfg.scale);
  boatMesh = group;
  scene.add(boatMesh);

  camera.position.set(0, cfg.camY, cfg.camZ);
  camera.lookAt(0, 0.5, -6);
}

function spawnEntity(type) {
  const laneX = (Math.random() - 0.5) * 12;
  if (type === "coin") {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.45, 0.15, 12),
      new THREE.MeshStandardMaterial({ color: 0xffd166, emissive: 0x775500 })
    );
    mesh.rotation.x = Math.PI / 2;
    mesh.position.set(laneX, 0.9, -95);
    scene.add(mesh);
    coinsMesh.push(mesh);
  } else {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 1.1, 1.6),
      new THREE.MeshStandardMaterial({ color: 0xe76f51 })
    );
    mesh.position.set(laneX, 0.55, -95);
    scene.add(mesh);
    obstacles.push(mesh);
  }
}

function bindControls() {
  const hold = (id, key) => {
    const el = document.getElementById(id);
    el.addEventListener("pointerdown", () => (keys[key] = true));
    el.addEventListener("pointerup", () => (keys[key] = false));
    el.addEventListener("pointerleave", () => (keys[key] = false));
  };
  hold("btn-left", "left");
  hold("btn-right", "right");
  hold("btn-brake", "brake");

  document.getElementById("btn-horn").addEventListener("click", () => {
    // এখানে অডিও ফাইল বা Web Audio API হর্ন বাজাতে পারবেন
    console.log("পিঁ-পোঁ! হর্ন");
  });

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
  openOverlay(success ? "বঙ্গোপসাগরে পৌঁছে গেছেন!" : "নৌকায় ধাক্কা লেগেছে!", true);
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

  // খাল -> নদী -> বঙ্গোপসাগর রঙ পরিবর্তন
  if (distance < 350) {
    zoneEl.textContent = "খাল ও শাখানদী";
    waterMat.color.setHex(0x2a9d8f);
  } else if (distance < 700) {
    zoneEl.textContent = "বড় নদী (পদ্মা/মেঘনা)";
    waterMat.color.setHex(0x219ebc);
  } else {
    zoneEl.textContent = "মোহনা ও বঙ্গোপসাগর";
    waterMat.color.setHex(0x023e8a);
  }
}

function animate() {
  requestAnimationFrame(animate);
  if (isRunning) {
    const cfg = getBoatById(save.active);
    const speed = keys.brake ? cfg.speed * 0.35 : cfg.speed;
    distance += speed * 1.4;

    if (keys.left) boatMesh.position.x -= cfg.turn;
    if (keys.right) boatMesh.position.x += cfg.turn;
    boatMesh.position.x = Math.max(-6.5, Math.min(6.5, boatMesh.position.x));
    boatMesh.rotation.z = (keys.left ? 0.08 : keys.right ? -0.08 : 0);

    if (Math.random() < 0.03) spawnEntity("obstacle");
    if (Math.random() < 0.04) spawnEntity("coin");

    obstacles.forEach((o, i) => {
      o.position.z += speed * 1.8;
      if (o.position.distanceTo(boatMesh.position) < 1.5) finishTrip(false);
      if (o.position.z > 15) { scene.remove(o); obstacles.splice(i, 1); }
    });

    coinsMesh.forEach((c, i) => {
      c.position.z += speed * 1.8;
      c.rotation.z += 0.08;
      if (c.position.distanceTo(boatMesh.position) < 1.8) {
        runCoins += 20;
        scene.remove(c);
        coinsMesh.splice(i, 1);
      } else if (c.position.z > 15) {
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
