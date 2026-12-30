const STORAGE_KEY = "bay_route_save_v1";

const BOATS = [
  { id: "vutvuti", name: "ভুটভুটি", cost: 0, speed: 0.18, turn: 0.11, color: 0x1f7a63, scale: 1.0, camY: 5.8, camZ: 11.5, bonus: 1.0 },
  { id: "wooden",  name: "কাঠের নৌকা", cost: 500, speed: 0.22, turn: 0.10, color: 0x8d5524, scale: 1.15, camY: 6.4, camZ: 12.5, bonus: 1.4 },
  { id: "trawler", name: "ট্রলার", cost: 1600, speed: 0.26, turn: 0.09, color: 0xc94a38, scale: 1.35, camY: 7.4, camZ: 14, bonus: 1.9 },
  { id: "launch",  name: "লঞ্চ", cost: 4200, speed: 0.30, turn: 0.075, color: 0x264653, scale: 1.65, camY: 8.8, camZ: 16, bonus: 2.6 },
  { id: "ship",    name: "জাহাজ", cost: 9500, speed: 0.34, turn: 0.065, color: 0x3d5a80, scale: 1.95, camY: 11, camZ: 19.5, bonus: 3.5 }
];

function loadSave() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {}
  return { coins: 0, unlocked: ["vutvuti"], active: "vutvuti" };
}

function saveData(data) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function getBoatById(id) {
  return BOATS.find(b => b.id === id) || BOATS[0];
}
