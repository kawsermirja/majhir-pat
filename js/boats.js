const STORAGE_KEY = "bay_route_save_v1";

const BOATS = [
  { id: "vutvuti", name: "ভুটভুটি", cost: 0, speed: 0.45, turn: 0.14, color: 0x2e8b57, scale: 1.0, camY: 5.5, camZ: 10, bonus: 1.0 },
  { id: "wooden",  name: "কাঠের নৌকা", cost: 500, speed: 0.58, turn: 0.13, color: 0x8d5524, scale: 1.15, camY: 6.2, camZ: 11, bonus: 1.4 },
  { id: "trawler", name: "ট্রলার", cost: 1600, speed: 0.72, turn: 0.11, color: 0xd62828, scale: 1.4, camY: 7.2, camZ: 13, bonus: 1.9 },
  { id: "launch",  name: "লঞ্চ", cost: 4200, speed: 0.86, turn: 0.09, color: 0x1d3557, scale: 1.75, camY: 8.8, camZ: 15, bonus: 2.6 },
  { id: "ship",    name: "জাহাজ", cost: 9500, speed: 1.0, turn: 0.075, color: 0x457b9d, scale: 2.1, camY: 11, camZ: 19, bonus: 3.5 }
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
