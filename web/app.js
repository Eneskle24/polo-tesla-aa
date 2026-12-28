import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const MODEL_URL = '../assets/models/polo.glb';
const VIDEO_URL = '../assets/video/somine.mp4';
const SOUND_URLS = [
  '../assets/sounds/efekt_1.mp3',
  '../assets/sounds/efekt_2.mp3',
  '../assets/sounds/efekt_3.mp3',
  '../assets/sounds/efekt_4.mp3'
];

// Araç Konfigürasyonu — 6 parlak vernikli VW boya seçeneği
const CAR_COLORS = [
  {
    id: 'beyaz',
    name: 'Beyaz',
    hex: '#f2f5f9',
    roughness: 0.2,
    metalness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    envDay: 1.2,
    envNight: 1.35
  },
  {
    id: 'ascot-gri',
    name: 'Ascot Gri',
    hex: '#d4cec2',
    roughness: 0.21,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    envDay: 1.28,
    envNight: 1.45
  },
  {
    id: 'kirmizi',
    name: 'Kırmızı',
    hex: '#b8141c',
    roughness: 0.24,
    metalness: 0.45,
    clearcoat: 1.0,
    clearcoatRoughness: 0.035,
    envDay: 1.5,
    envNight: 1.75
  },
  {
    id: 'lacivert',
    name: 'Lacivert',
    hex: '#102a5c',
    roughness: 0.24,
    metalness: 0.58,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    envDay: 1.65,
    envNight: 1.95
  },
  {
    id: 'fume',
    name: 'Füme',
    hex: '#434952',
    roughness: 0.22,
    metalness: 0.62,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    envDay: 1.6,
    envNight: 1.9
  },
  {
    id: 'siyah',
    name: 'Siyah',
    hex: '#11151b',
    roughness: 0.16,
    metalness: 0.35,
    clearcoat: 1.0,
    clearcoatRoughness: 0.025,
    envDay: 1.8,
    envNight: 2.2
  }
];

const SEAT_META = {
  FL: { label: 'Ön Sol (Sürücü)', pan: -0.8, rear: false },
  FR: { label: 'Ön Sağ (Yolcu)', pan: 0.8, rear: false },
  RL: { label: 'Arka Sol', pan: -0.7, rear: true },
  RR: { label: 'Arka Sağ', pan: 0.7, rear: true }
};

// Park: ön sol çapraz 3/4, Sürüş: şerit ortası arkadan
const VIEW_PRESETS = {
  park: { pos: [3.9, 1.65, 4.45], look: [0, 0.72, 0.1] },
  drive: { pos: [0, 2.05, -5.6], look: [0, 0.9, 3.8] }
};

const ROAD_LENGTH = 150;
const ROAD_TEX_REPEAT_Z = 42;
const ROAD_TILE_M = ROAD_LENGTH / ROAD_TEX_REPEAT_Z;

const DASH_COUNT = 26;
const DASH_SPACING = 4.6;
const DASH_MIN_Z = -20;

const LAMP_COUNT = 7;
const LAMP_SPACING = 15.0;
const LAMP_MIN_Z = -14;

// Trafik, ağaç ve bina/dükkan/ev havuz ayarları
const TRAFFIC_LANES = [-1.75, 1.75];
const TRAFFIC_PER_LANE = 5;
const TRAFFIC_MIN_Z = -16;
const TRAFFIC_MAX_Z = 112;
const TRAFFIC_GAP_Z = 22;
const TRAFFIC_COLORS = [
  0xdbeafe, 0x94a3b8, 0x1e293b, 0xb91c1c, 0x1d4ed8,
  0xe2e8f0, 0x475569, 0xd97706, 0x0f766e, 0x334155
];
const TRAFFIC_PROFILES = [
  { name: 'Sedan', w: 1.78, hBody: 0.62, lBody: 4.35, wCab: 1.54, hCab: 0.54, lCab: 2.15, cabZ: -0.18, speedKmh: 62 },
  { name: 'Hatchback', w: 1.76, hBody: 0.64, lBody: 3.95, wCab: 1.55, hCab: 0.58, lCab: 2.28, cabZ: -0.26, speedKmh: 56 },
  { name: 'SUV', w: 1.9, hBody: 0.76, lBody: 4.5, wCab: 1.68, hCab: 0.68, lCab: 2.55, cabZ: -0.15, speedKmh: 52 },
  { name: 'Coupe', w: 1.82, hBody: 0.56, lBody: 4.25, wCab: 1.5, hCab: 0.46, lCab: 1.95, cabZ: -0.22, speedKmh: 76 },
  { name: 'Van', w: 1.95, hBody: 0.88, lBody: 4.9, wCab: 1.82, hCab: 0.92, lCab: 3.45, cabZ: -0.25, speedKmh: 44 }
];

const TREE_SLOTS_PER_SIDE = 12;
const TREE_SPACING = 11.5;
const TREE_MIN_Z = -18;

const BLD_COUNT = 36;
const BLD_MIN_Z = -20;
const BLD_SPAN_Z = 148;
const BLD_SHOP_COLORS = [0x334155, 0x475569, 0x57534e, 0x3f3f46, 0x1e3a5f, 0x4c1d95];
const BLD_HOUSE_COLORS = [0x64748b, 0x78716c, 0x4b5563, 0x374151, 0x52525b, 0x292524];

// 10 kollu jantta 60 FPS stroboskopik sabit görünme etkisini önlemek için ~32 km/s
const MANUAL_PREVIEW_SPEED_MPS = 9.0;

// GPS -> P/D eşik ve gecikme süreleri
const DRIVE_TRIGGER_KMH = 4.0;
const DRIVE_HOLD_MS = 1200;
const PARK_TRIGGER_KMH = 1.5;
const PARK_HOLD_MS = 3000;
const GPS_STALE_MS = 6000;

// Şömine otomatik tam ekran bekleme süresi
const FP_IDLE_MS = 3500;

const WHEEL_CORNERS = ['FL', 'FR', 'RL', 'RR'];
const WHEEL_EXCLUDE_RE =
  /\b(brake|caliper|kalyper|pad|fren|disc|rotor|fender|bumper|chassis|underbody|floor|hood|bonnet|roof|trunk|tailgate|door|glass|window|windshield|lamp|light|headlight|taillight|drl|mirror|exhaust|muffler|pipe|plate|grill|grille|spoiler|wing|antenna|wiper|seat|dash|steering|steer|interior|pedal|console|suspension|strut|spring|shock|wishbone|control\s+arm|liner|arch|mudflap|panel|skirt|diffuser|seal|gasket)\b/i;
const WHEEL_NAME_RE =
  /\b(rims?|tires?|tyres?|wheels?|alloys?|hubs?|hubcaps?|lugs?|bolts?|nuts?|spokes?|jants?|teker|tekerlek|lastik|pneu|rodas?|ruedas?|felge|felgen)\b/i;
const WHEEL_MERGED_RE =
  /\b(rims?|tires?|tyres?|wheels?|alloys?|rubber|kaucuk|jants?|teker|tekerlek|lastik|pneu|rodas?|ruedas?|felge|felgen)\b/i;

let activeTab = 'car';
let controlMode = 'auto'; // 'auto' | 'park' | 'drive'
let effectiveGear = 'park'; // 'park' | 'drive'
let themeMode = 'auto'; // 'auto' | 'dark' | 'light'
const systemDarkQuery = window.matchMedia('(prefers-color-scheme: dark)');

// GPS durumu
let gpsKmh = 0;
let gpsHasFix = false;
let gpsPermState = 'unknown';
let gpsLastUpdateMs = 0;
let moveSinceMs = null;
let stopSinceMs = null;

function readSavedColorId() {
  try {
    if (window.AndroidBridge && typeof window.AndroidBridge.getSavedColor === 'function') {
      const val = window.AndroidBridge.getSavedColor();
      if (val && CAR_COLORS.some((c) => c.id === val)) return val;
    }
  } catch (_) {}
  try {
    const ls = localStorage.getItem('polo_color_id');
    if (ls && CAR_COLORS.some((c) => c.id === ls)) return ls;
  } catch (_) {}
  return 'beyaz';
}

function persistColorId(id) {
  try {
    if (window.AndroidBridge && typeof window.AndroidBridge.saveColor === 'function') {
      window.AndroidBridge.saveColor(id);
    }
  } catch (_) {}
  try {
    localStorage.setItem('polo_color_id', id);
  } catch (_) {}
}

let currentColorId = readSavedColorId();

const toastEl = document.getElementById('toast');
let toastTimer = null;
function showToast(msg, duration = 2200) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add('hidden'), duration);
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function hashNoise(x, y) {
  const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

function randRange(seedA, seedB, min, max) {
  return min + hashNoise(seedA, seedB) * (max - min);
}

function normalizeName(str) {
  return (str || '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([a-zA-Z])(\d)/g, '$1 $2')
    .replace(/(\d)([a-zA-Z])/g, '$1 $2')
    .replace(/[_\-./#]+/g, ' ')
    .toLowerCase();
}

/* =========================
   1. SEKME YÖNETİMİ
========================= */
const dockButtons = document.querySelectorAll('.dock-btn');
const views = {
  car: document.getElementById('view-car'),
  fireplace: document.getElementById('view-fireplace'),
  fart: document.getElementById('view-fart')
};

function switchTab(tab) {
  if (tab === activeTab) return;
  activeTab = tab;

  dockButtons.forEach((btn) => btn.classList.toggle('active', btn.dataset.tab === tab));
  Object.entries(views).forEach(([key, el]) => el.classList.toggle('active', key === tab));

  if (tab === 'car') {
    onCarResize();
    startCarLoop();
  } else {
    stopCarLoop();
  }

  if (tab === 'fireplace') {
    playFireplaceFromGesture();
  } else {
    clearTimeout(fpIdleTimer);
    setFireplaceFullscreen(false);
    pauseFireplace();
  }

  if (tab === 'fart') {
    ensureAudioReady();
  }
}

dockButtons.forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

/* =========================
   2. 3D VW POLO SAHNESİ
========================= */
const carWrap = document.getElementById('car-canvas-wrap');
const loaderOverlay = document.getElementById('car-loader');
const loaderText = document.getElementById('loader-text');
const loaderBar = document.getElementById('loader-bar');

const gearBadge = document.getElementById('gear-badge');
const gpsBadge = document.getElementById('gps-badge');
const gpsText = document.getElementById('gps-text');
const speedHud = document.getElementById('speed-hud');
const speedValueEl = document.getElementById('speed-value');
const speedSubEl = document.getElementById('speed-sub');

const btnModeAuto = document.getElementById('btn-mode-auto');
const btnModePark = document.getElementById('btn-mode-park');
const btnModeDrive = document.getElementById('btn-mode-drive');
const btnConfig = document.getElementById('btn-config');
const btnConfigClose = document.getElementById('btn-config-close');
const configModal = document.getElementById('config-modal');
const colorGrid = document.getElementById('color-grid');
const btnDoors = document.getElementById('btn-doors');
const btnTrunk = document.getElementById('btn-trunk');
const btnTheme = document.getElementById('btn-theme');
const svgCarBody = document.getElementById('svg-car-body');

let renderer;
let scene;
let camera;
let controls;
let rafId = null;
let lastTime = 0;

let doorsOpen = false;
let trunkOpen = false;
let modelLoaded = false;

let nightEnvTex = null;
let dayEnvTex = null;

let hemiLight;
let keyLight;
let rimLight;
let sideFillLight;
let headlightBeam = null;

let parkGroup;
let parkFloorMat;
let parkRingMat;

let roadGroup;
let shoulderMat;
let roadMat;
let roadTex = null;
let laneDashMat;
let outerLineMat;
const laneDashes = [];

// Sokak lambaları
const lampPairs = [];
const lampNightGroups = [];
let lampPoleMat;
let lampHeadMat;
let lampBulbMat;

// Trafik havuzu (5 profil x InstancedMesh)
const trafficCars = [];
const trafficBodyInsts = [];
const trafficCabInsts = [];
const trafficWheelInsts = [];
let trafficTailMat = null;
let trafficHeadMat = null;

// 4 farklı ağaç tipi (InstancedMesh)
const treeItems = [];
let treeTrunkInst = null;
let treeTrunkMat = null;
const treeCanopyInsts = [];
let treeCanopyMat = null;

// Binalar, dükkanlar ve evler (InstancedMesh)
const buildingItems = [];
let buildingInst = null;
let buildingMat = null;
let shopGlowInst = null;
let shopGlowMat = null;
let spawnCounter = 1;

let shadowMat;
let headlightDriveGroup;
let headlightParkGroup;
let headlightLensGlowGroup;
let leftLensSprite = null;
let rightLensSprite = null;
let taillightGlowMesh;

const carPaintMaterials = new Set();
const carPaintCache = new Map();
const drlMaterials = new Set();
const tailMaterials = new Set();
const plateMaterials = new Set();
const doorPivots = [];
const wheelPivots = [];
let trunkPivot = null;

let camTargetPos = null;
let camTargetLook = null;

function isDarkEffective() {
  if (themeMode === 'dark') return true;
  if (themeMode === 'light') return false;
  return systemDarkQuery.matches;
}

// Otomobil boyasında keskin showroom/ufuk yansıması üreten ortam haritası
function buildStudioEnvironment(pmrem, isDark) {
  const envScene = new THREE.Scene();

  const domeCanvas = document.createElement('canvas');
  domeCanvas.width = 4;
  domeCanvas.height = 256;
  const ctx = domeCanvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 256);

  if (isDark) {
    grad.addColorStop(0.0, '#0d1420');
    grad.addColorStop(0.35, '#1b2636');
    grad.addColorStop(0.49, '#4c607a');
    grad.addColorStop(0.52, '#222c3a');
    grad.addColorStop(0.62, '#0a0f16');
    grad.addColorStop(1.0, '#05070b');
  } else {
    grad.addColorStop(0.0, '#7ea8d6');
    grad.addColorStop(0.34, '#cfe2f5');
    grad.addColorStop(0.49, '#ffffff');
    grad.addColorStop(0.53, '#525e6e');
    grad.addColorStop(0.66, '#2a323d');
    grad.addColorStop(1.0, '#1c222a');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 4, 256);

  const domeTex = new THREE.CanvasTexture(domeCanvas);
  domeTex.colorSpace = THREE.SRGBColorSpace;
  const domeMat = new THREE.MeshBasicMaterial({
    map: domeTex,
    side: THREE.BackSide,
    toneMapped: false
  });
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(28, 32, 24), domeMat));

  const addPanel = (w, h, pos, r, g, b) => {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(r, g, b),
      toneMapped: false
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.lookAt(0, 0, 0);
    envScene.add(mesh);
  };

  if (isDark) {
    addPanel(2.4, 22, [0, 13.5, 0], 3.8, 4.0, 4.5);
    addPanel(2.0, 20, [7.2, 12.2, 0], 3.2, 3.4, 3.8);
    addPanel(2.0, 20, [-7.2, 12.2, 0], 2.8, 3.0, 3.5);
    addPanel(22, 1.8, [17.5, 4.4, 0], 2.8, 3.0, 3.4);
    addPanel(22, 1.8, [-17.5, 4.4, 0], 2.4, 2.6, 3.0);
    addPanel(14, 3.2, [0, 4.8, 17.5], 2.1, 2.2, 2.5);
    addPanel(14, 2.8, [0, 4.2, -17.5], 1.9, 2.0, 2.3);
  } else {
    addPanel(3.4, 22, [0, 14, 0], 2.6, 2.7, 2.8);
    addPanel(2.6, 20, [8.5, 11.5, 2], 2.2, 2.25, 2.3);
    addPanel(2.6, 20, [-8.5, 11.5, -1], 1.8, 1.95, 2.15);
    addPanel(5.5, 5.5, [13, 13, 12], 3.4, 3.25, 2.95);
    addPanel(24, 2.2, [18, 3.6, 0], 2.1, 2.15, 2.25);
    addPanel(24, 2.2, [-18, 3.6, 0], 1.75, 1.85, 2.0);
    addPanel(14, 3.4, [0, 5.2, 18], 1.7, 1.8, 1.9);
    addPanel(14, 3.0, [0, 4.8, -18], 1.5, 1.65, 1.85);
  }

  const envRT = pmrem.fromScene(envScene, 0.0);

  envScene.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) {
      if (obj.material.map) obj.material.map.dispose();
      obj.material.dispose();
    }
  });

  return envRT.texture;
}

function createSoftGlowTexture(innerRgba, midRgba, outerRgba) {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, innerRgba);
  if (midRgba) {
    g.addColorStop(0.38, midRgba);
  }
  g.addColorStop(1.0, outerRgba);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createAsphaltTexture() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n1 = hashNoise(x, y);
      const n2 = hashNoise(Math.floor(x / 2), Math.floor(y / 2));
      const v = Math.round(212 + (n1 * 0.65 + n2 * 0.35 - 0.5) * 44);
      const idx = (y * size + x) * 4;
      d[idx] = v;
      d[idx + 1] = v;
      d[idx + 2] = v;
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.5, ROAD_TEX_REPEAT_Z);
  return tex;
}

function createLampConeTexture() {
  const w = 64;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0.0, 'rgba(255, 224, 128, 0.24)');
  g.addColorStop(0.22, 'rgba(255, 205, 92, 0.11)');
  g.addColorStop(0.65, 'rgba(255, 185, 62, 0.035)');
  g.addColorStop(1.0, 'rgba(255, 175, 50, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBuildingWindowTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0f1724';
  ctx.fillRect(0, 0, c.width, c.height);

  for (let y = 10; y < c.height - 10; y += 22) {
    for (let x = 10; x < c.width - 10; x += 18) {
      const r = hashNoise(x * 1.7, y * 3.1);
      if (r > 0.58) {
        ctx.fillStyle = r > 0.86 ? '#fff0c2' : r > 0.72 ? '#fde68a' : '#93c5fd';
        ctx.fillRect(x, y, 10, 12);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 3);
  return tex;
}

function createHeadlightGroundTexture(planeW, planeL, zStart, isDrive) {
  const W = 256;
  const H = 384;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(W, H);
  const data = img.data;

  const lampL = 0.64;
  const lampR = -0.64;
  const lampZ = 1.88;

  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / H;
    const dz = v * planeL;
    const wz = zStart + dz;
    const fwd = Math.max(0.0, wz - lampZ);

    const nearFade = smoothstep(0.0, isDrive ? 0.85 : 0.6, dz);
    const farFade = 1.0 - smoothstep(planeL * 0.48, planeL * 0.98, dz);

    const coreFalloff = 1.0 / (1.0 + Math.pow(fwd / (isDrive ? 5.8 : 2.9), 1.82));
    const spillFalloff = 1.0 / (1.0 + Math.pow(fwd / (isDrive ? 10.2 : 4.2), 1.48));

    const sigmaCore = (isDrive ? 0.35 : 0.33) + fwd * (isDrive ? 0.125 : 0.115);
    const sigmaSpill = (isDrive ? 0.86 : 0.7) + fwd * (isDrive ? 0.27 : 0.21);

    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W;
      const wx = (u - 0.5) * planeW;

      const asym = isDrive ? 1.0 + 0.22 * (1.0 - smoothstep(-2.4, 2.2, wx)) : 1.0;

      const dxR = wx - lampR;
      const dxL = wx - lampL;
      const coreR = Math.exp(-(dxR * dxR) / (2.0 * sigmaCore * sigmaCore));
      const coreL = Math.exp(-(dxL * dxL) / (2.0 * sigmaCore * sigmaCore));
      const spillR = Math.exp(-(dxR * dxR) / (2.0 * sigmaSpill * sigmaSpill));
      const spillL = Math.exp(-(dxL * dxL) / (2.0 * sigmaSpill * sigmaSpill));

      const core = Math.max(coreR, coreL) + 0.32 * Math.min(coreR, coreL);
      const spill = 0.62 * (spillR + spillL);

      const centerDip = 1.0 - 0.34 * Math.exp(-(wx * wx) / 0.16) * (1.0 - smoothstep(0.0, 2.2, fwd));
      const sideEdge = 1.0 - smoothstep(planeW * 0.33, planeW * 0.495, Math.abs(wx));
      const grain = 0.94 + 0.12 * hashNoise(x, y);

      let intensity =
        (core * coreFalloff * 0.96 + spill * spillFalloff * 0.34 * asym) *
        nearFade *
        farFade *
        sideEdge *
        centerDip *
        grain;
      intensity = Math.min(1.0, intensity);

      const coolness = smoothstep(0.0, 0.72, 1.0 - Math.min(1.0, core * coreFalloff));
      const r = Math.round(255 - 48 * coolness);
      const g = Math.round(251 - 24 * coolness);
      const b = Math.round(244 + 11 * coolness);
      const a = Math.round(Math.pow(intensity, 1.15) * (isDrive ? 186 : 154));

      const idx = (y * W + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = a;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function buildStreetLamps() {
  lampPoleMat = new THREE.MeshBasicMaterial({ color: 0x7c8694, fog: true });
  lampHeadMat = new THREE.MeshBasicMaterial({ color: 0x626b78, fog: true });
  lampBulbMat = new THREE.MeshBasicMaterial({ color: 0x9099a6, toneMapped: false, fog: true });

  const baseGeo = new THREE.CylinderGeometry(0.125, 0.16, 0.28, 10);
  const poleGeo = new THREE.CylinderGeometry(0.055, 0.088, 4.18, 10);
  const jointGeo = new THREE.SphereGeometry(0.06, 8, 8);
  const armDx = 1.38;
  const armDy = 0.44;
  const armLen = Math.hypot(armDx, armDy);
  const armGeo = new THREE.CylinderGeometry(0.036, 0.048, armLen, 8);
  const headGeo = new THREE.BoxGeometry(0.56, 0.085, 0.24);
  const bulbGeo = new THREE.PlaneGeometry(0.46, 0.17);

  const haloTex = createSoftGlowTexture(
    'rgba(255, 240, 175, 0.92)',
    'rgba(255, 198, 72, 0.36)',
    'rgba(255, 170, 40, 0.0)'
  );
  const haloMat = new THREE.SpriteMaterial({
    map: haloTex,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: true
  });

  const coneTex = createLampConeTexture();
  const coneGeo = new THREE.CylinderGeometry(0.22, 2.85, 4.82, 20, 1, true);
  const coneMat = new THREE.MeshBasicMaterial({
    map: coneTex,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: true
  });

  const poolTex = createSoftGlowTexture(
    'rgba(255, 208, 92, 0.38)',
    'rgba(255, 178, 52, 0.14)',
    'rgba(255, 150, 28, 0.0)'
  );
  const poolGeo = new THREE.PlaneGeometry(6.8, 8.2);
  const poolMat = new THREE.MeshBasicMaterial({
    map: poolTex,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    fog: true
  });

  for (let i = 0; i < LAMP_COUNT; i++) {
    const pair = new THREE.Group();
    pair.position.z = LAMP_MIN_Z + i * LAMP_SPACING;

    [1, -1].forEach((side) => {
      const lamp = new THREE.Group();
      lamp.position.x = side * 6.05;

      const base = new THREE.Mesh(baseGeo, lampHeadMat);
      base.position.y = 0.14;
      lamp.add(base);

      const pole = new THREE.Mesh(poleGeo, lampPoleMat);
      pole.position.y = 2.35;
      lamp.add(pole);

      const joint = new THREE.Mesh(jointGeo, lampPoleMat);
      joint.position.y = 4.44;
      lamp.add(joint);

      const arm = new THREE.Mesh(armGeo, lampPoleMat);
      arm.position.set(-side * (armDx / 2), 4.44 + armDy / 2, 0);
      arm.rotation.z = Math.atan2(side * armDx, armDy);
      lamp.add(arm);

      const headX = -side * (armDx + 0.16);
      const headY = 4.44 + armDy + 0.01;
      const head = new THREE.Mesh(headGeo, lampHeadMat);
      head.position.set(headX, headY, 0);
      lamp.add(head);

      const bulb = new THREE.Mesh(bulbGeo, lampBulbMat);
      bulb.rotation.x = Math.PI / 2;
      bulb.position.set(headX, headY - 0.045, 0);
      lamp.add(bulb);

      const nightGroup = new THREE.Group();

      const halo = new THREE.Sprite(haloMat);
      halo.position.set(headX, headY - 0.08, 0);
      halo.scale.set(2.35, 2.35, 1);
      nightGroup.add(halo);

      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.position.set(headX - side * 0.12, (headY - 0.05) / 2, 0);
      nightGroup.add(cone);

      const pool = new THREE.Mesh(poolGeo, poolMat);
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(headX - side * 0.42, 0.01, 0);
      nightGroup.add(pool);

      nightGroup.visible = false;
      lamp.add(nightGroup);
      lampNightGroups.push(nightGroup);

      pair.add(lamp);
    });

    roadGroup.add(pair);
    lampPairs.push(pair);
  }
}

function buildRoadTrees() {
  const totalSlots = TREE_SLOTS_PER_SIDE * 2;
  treeTrunkMat = new THREE.MeshStandardMaterial({ color: 0x4b3626, roughness: 0.92, fog: true });
  treeCanopyMat = new THREE.MeshStandardMaterial({ color: 0x24472c, roughness: 0.85, fog: true });

  const trunkGeo = new THREE.CylinderGeometry(0.11, 0.18, 1.8, 7);
  treeTrunkInst = new THREE.InstancedMesh(trunkGeo, treeTrunkMat, totalSlots);
  treeTrunkInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  roadGroup.add(treeTrunkInst);

  // 4 farklı ağaç tipi: 0=Servi, 1=Yuvarlak, 2=Çam, 3=Çalı-Ağaç
  const canopyGeos = [
    new THREE.ConeGeometry(0.75, 4.6, 8),
    new THREE.DodecahedronGeometry(1.45, 1),
    new THREE.ConeGeometry(1.55, 3.8, 7),
    new THREE.SphereGeometry(1.25, 8, 6)
  ];

  canopyGeos.forEach((geo) => {
    const inst = new THREE.InstancedMesh(geo, treeCanopyMat, totalSlots);
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    roadGroup.add(inst);
    treeCanopyInsts.push(inst);
  });

  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  let idx = 0;

  [1, -1].forEach((side) => {
    for (let i = 0; i < TREE_SLOTS_PER_SIDE; i++) {
      const seed = (idx + 1) * 7.3;
      const type = Math.floor(randRange(seed, 1.1, 0, 4));
      const z = TREE_MIN_Z + i * TREE_SPACING + randRange(seed, 2.2, -1.6, 1.6);
      const x = side * randRange(seed, 3.3, 6.2, 8.2);
      const scale = randRange(seed, 4.4, 0.85, 1.35);

      treeItems.push({ idx, side, x, z, type, scale });

      dummy.position.set(x, 0.9 * scale, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(scale, scale, scale);
      dummy.updateMatrix();
      treeTrunkInst.setMatrixAt(idx, dummy.matrix);

      for (let t = 0; t < treeCanopyInsts.length; t++) {
        if (t === type) {
          const yOff = t === 0 ? 3.2 : t === 1 ? 2.6 : t === 2 ? 2.9 : 2.0;
          dummy.position.set(x, yOff * scale, z);
          dummy.scale.set(scale, scale * (t === 3 ? 0.72 : 1.0), scale);
        } else {
          dummy.position.set(0, -50, 0);
          dummy.scale.set(0.001, 0.001, 0.001);
        }
        dummy.updateMatrix();
        treeCanopyInsts[t].setMatrixAt(idx, dummy.matrix);
      }

      col.setHex(type === 0 ? 0x1d3b27 : type === 1 ? 0x2d5a36 : type === 2 ? 0x1b4332 : 0x3b6e3c);
      treeCanopyInsts[type].setColorAt(idx, col);
      idx++;
    }
  });

  treeTrunkInst.instanceMatrix.needsUpdate = true;
  treeCanopyInsts.forEach((inst) => {
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  });
}

function randomizeBuildingItem(item, zPos) {
  const s = spawnCounter++ * 13.7;
  const kindRoll = hashNoise(s, 1.3);
  // 0: Dükkan (alçak/geniş), 1: Müstakil Ev, 2: Apartman/Bina
  const kind = kindRoll < 0.34 ? 0 : kindRoll < 0.62 ? 1 : 2;
  const row = kind === 0 ? 0 : randNoiseRow(s);

  item.kind = kind;
  item.z = zPos;

  if (kind === 0) {
    item.w = randRange(s, 2.1, 6.2, 10.5);
    item.d = randRange(s, 3.1, 5.2, 7.6);
    item.h = randRange(s, 4.1, 3.6, 5.4);
    item.x = item.side * (10.5 + item.w * 0.45);
    const hex = BLD_SHOP_COLORS[Math.floor(randRange(s, 5.1, 0, BLD_SHOP_COLORS.length))];
    item.colorHex = hex;
  } else if (kind === 1) {
    item.w = randRange(s, 2.2, 5.2, 8.2);
    item.d = randRange(s, 3.2, 5.4, 7.8);
    item.h = randRange(s, 4.2, 4.8, 7.8);
    item.x = item.side * (row === 0 ? 11.4 + item.w * 0.45 : 18.0 + item.w * 0.5);
    const hex = BLD_HOUSE_COLORS[Math.floor(randRange(s, 5.2, 0, BLD_HOUSE_COLORS.length))];
    item.colorHex = hex;
  } else {
    item.w = randRange(s, 2.3, 6.8, 12.2);
    item.d = randRange(s, 3.3, 6.8, 11.0);
    item.h = randRange(s, 4.3, 11.5, 25.0);
    item.x = item.side * (row === 0 ? 13.8 + item.w * 0.5 : 20.5 + item.w * 0.55);
    const hex = BLD_HOUSE_COLORS[Math.floor(randRange(s, 5.3, 0, BLD_HOUSE_COLORS.length))];
    item.colorHex = hex;
  }
}

function randNoiseRow(seed) {
  return hashNoise(seed, 9.9) > 0.55 ? 1 : 0;
}

function applyBuildingMatrices(item, dummy, col) {
  dummy.position.set(item.x, item.h * 0.5 - 0.02, item.z);
  dummy.rotation.set(0, 0, 0);
  dummy.scale.set(item.w, item.h, item.d);
  dummy.updateMatrix();
  buildingInst.setMatrixAt(item.idx, dummy.matrix);

  col.setHex(item.colorHex);
  buildingInst.setColorAt(item.idx, col);

  // Dükkanlarda vitrin/tabela ışık şeridi
  if (item.kind === 0 && shopGlowInst) {
    const faceX = item.x - item.side * (item.w * 0.5 + 0.04);
    dummy.position.set(faceX, 1.35, item.z);
    dummy.scale.set(0.12, 1.25, item.d * 0.72);
    dummy.updateMatrix();
    shopGlowInst.setMatrixAt(item.idx, dummy.matrix);
  } else if (shopGlowInst) {
    dummy.position.set(0, -60, 0);
    dummy.scale.set(0.001, 0.001, 0.001);
    dummy.updateMatrix();
    shopGlowInst.setMatrixAt(item.idx, dummy.matrix);
  }
}

function buildRoadBuildings() {
  const winTex = createBuildingWindowTexture();
  buildingMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.85,
    metalness: 0.08,
    emissive: new THREE.Color(0xffdfa0),
    emissiveMap: winTex,
    emissiveIntensity: 0.0,
    fog: true
  });

  const geo = new THREE.BoxGeometry(1, 1, 1);
  buildingInst = new THREE.InstancedMesh(geo, buildingMat, BLD_COUNT);
  buildingInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  roadGroup.add(buildingInst);

  shopGlowMat = new THREE.MeshBasicMaterial({
    color: 0xffd27d,
    transparent: true,
    opacity: 0.0,
    toneMapped: false,
    fog: true
  });
  shopGlowInst = new THREE.InstancedMesh(geo, shopGlowMat, BLD_COUNT);
  shopGlowInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  roadGroup.add(shopGlowInst);

  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  for (let i = 0; i < BLD_COUNT; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const slot = Math.floor(i / 2);
    const z = BLD_MIN_Z + slot * (BLD_SPAN_Z / (BLD_COUNT / 2));
    const item = { idx: i, side, x: 0, z, w: 7, h: 10, d: 7, kind: 2, colorHex: 0x475569 };
    randomizeBuildingItem(item, z);
    buildingItems.push(item);
    applyBuildingMatrices(item, dummy, col);
  }

  buildingInst.instanceMatrix.needsUpdate = true;
  if (buildingInst.instanceColor) buildingInst.instanceColor.needsUpdate = true;
  shopGlowInst.instanceMatrix.needsUpdate = true;
}

function randomizeTrafficCar(car, laneIndex, zPos) {
  const s = spawnCounter++ * 19.3;
  const profileIndex = Math.floor(randRange(s, 1.7, 0, TRAFFIC_PROFILES.length));
  const profile = TRAFFIC_PROFILES[profileIndex];
  const colorHex = TRAFFIC_COLORS[Math.floor(randRange(s, 3.9, 0, TRAFFIC_COLORS.length))];

  car.laneIndex = laneIndex;
  car.x = TRAFFIC_LANES[laneIndex];
  car.z = zPos;
  car.profileIndex = profileIndex;
  car.speedMps = (profile.speedKmh + randRange(s, 6.1, -6, 9)) / 3.6;
  car.colorHex = colorHex;
  car.wheelRot = randRange(s, 8.2, 0, Math.PI * 2);
}

function updateTrafficInstancedMatrices() {
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  for (let p = 0; p < TRAFFIC_PROFILES.length; p++) {
    const prof = TRAFFIC_PROFILES[p];
    const bodyInst = trafficBodyInsts[p];
    const cabInst = trafficCabInsts[p];
    const wheelInst = trafficWheelInsts[p];
    const total = TRAFFIC_LANES.length * TRAFFIC_PER_LANE;

    let bIdx = 0;
    let wIdx = 0;
    for (let i = 0; i < trafficCars.length; i++) {
      const car = trafficCars[i];
      if (car.profileIndex !== p) {
        dummy.position.set(0, -60, 0);
        dummy.scale.set(0.001, 0.001, 0.001);
        dummy.updateMatrix();
        bodyInst.setMatrixAt(bIdx, dummy.matrix);
        cabInst.setMatrixAt(bIdx, dummy.matrix);
        bIdx++;

        for (let k = 0; k < 4; k++) {
          wheelInst.setMatrixAt(wIdx++, dummy.matrix);
        }
        continue;
      }

      const yBase = 0.34;
      dummy.position.set(car.x, yBase + prof.hBody * 0.5, car.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(prof.w, prof.hBody, prof.lBody);
      dummy.updateMatrix();
      bodyInst.setMatrixAt(bIdx, dummy.matrix);

      col.setHex(car.colorHex);
      bodyInst.setColorAt(bIdx, col);

      dummy.position.set(car.x, yBase + prof.hBody + prof.hCab * 0.45, car.z + prof.cabZ);
      dummy.scale.set(prof.wCab, prof.hCab, prof.lCab);
      dummy.updateMatrix();
      cabInst.setMatrixAt(bIdx, dummy.matrix);
      bIdx++;

      const halfW = prof.w * 0.51;
      const halfL = prof.lBody * 0.32;
      const offsets = [
        [-halfW, halfL],
        [halfW, halfL],
        [-halfW, -halfL],
        [halfW, -halfL]
      ];
      for (let k = 0; k < 4; k++) {
        dummy.position.set(car.x + offsets[k][0], 0.34, car.z + offsets[k][1]);
        dummy.rotation.set(car.wheelRot, 0, Math.PI / 2);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        wheelInst.setMatrixAt(wIdx++, dummy.matrix);
      }
    }

    bodyInst.instanceMatrix.needsUpdate = true;
    if (bodyInst.instanceColor) bodyInst.instanceColor.needsUpdate = true;
    cabInst.instanceMatrix.needsUpdate = true;
    wheelInst.instanceMatrix.needsUpdate = true;
  }

  void total;
}

function buildTrafficPool() {
  const totalSlots = TRAFFIC_LANES.length * TRAFFIC_PER_LANE;
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 12);

  const cabMat = new THREE.MeshStandardMaterial({
    color: 0x101824,
    roughness: 0.14,
    metalness: 0.5,
    fog: true
  });
  const wheelMat = new THREE.MeshStandardMaterial({
    color: 0x14171c,
    roughness: 0.85,
    metalness: 0.15,
    fog: true
  });
  trafficTailMat = new THREE.MeshBasicMaterial({ color: 0xff2424, toneMapped: false, fog: true });
  trafficHeadMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: true });

  for (let p = 0; p < TRAFFIC_PROFILES.length; p++) {
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.28,
      metalness: 0.35,
      fog: true
    });
    const bodyInst = new THREE.InstancedMesh(boxGeo, bodyMat, totalSlots);
    bodyInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    roadGroup.add(bodyInst);
    trafficBodyInsts.push(bodyInst);

    const cabInst = new THREE.InstancedMesh(boxGeo, cabMat, totalSlots);
    cabInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    roadGroup.add(cabInst);
    trafficCabInsts.push(cabInst);

    const wheelInst = new THREE.InstancedMesh(wheelGeo, wheelMat, totalSlots * 4);
    wheelInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    roadGroup.add(wheelInst);
    trafficWheelInsts.push(wheelInst);
  }

  for (let l = 0; l < TRAFFIC_LANES.length; l++) {
    for (let i = 0; i < TRAFFIC_PER_LANE; i++) {
      const z = TRAFFIC_MIN_Z + 12 + i * TRAFFIC_GAP_Z + l * 9;
      const car = {
        laneIndex: l,
        x: TRAFFIC_LANES[l],
        z,
        profileIndex: 0,
        speedMps: 16,
        colorHex: 0xdbeafe,
        wheelRot: 0
      };
      randomizeTrafficCar(car, l, z);
      trafficCars.push(car);
    }
  }

  updateTrafficInstancedMatrices();
}

function buildColorUI() {
  colorGrid.innerHTML = '';
  CAR_COLORS.forEach((cfg) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'color-swatch-btn';
    btn.dataset.colorId = cfg.id;

    const circle = document.createElement('span');
    circle.className = 'swatch-circle';
    circle.style.background = `radial-gradient(circle at 30% 26%, rgba(255,255,255,0.65) 0%, rgba(255,255,255,0.14) 24%, transparent 50%), ${cfg.hex}`;

    const label = document.createElement('span');
    label.textContent = cfg.name;

    btn.appendChild(circle);
    btn.appendChild(label);
    btn.addEventListener('click', () => {
      applyCarColor(cfg.id);
      persistColorId(cfg.id);
      showToast(`Renk: ${cfg.name}`, 1400);
    });
    colorGrid.appendChild(btn);
  });
}

function applyCarColor(colorId) {
  const cfg = CAR_COLORS.find((c) => c.id === colorId) || CAR_COLORS[0];
  currentColorId = cfg.id;

  const dark = isDarkEffective();
  const paintColor = new THREE.Color(cfg.hex);
  const envPower = dark ? cfg.envNight : cfg.envDay;

  carPaintMaterials.forEach((mat) => {
    mat.color.copy(paintColor);
    mat.roughness = cfg.roughness;
    mat.metalness = cfg.metalness;
    mat.clearcoat = cfg.clearcoat;
    mat.clearcoatRoughness = cfg.clearcoatRoughness;
    mat.ior = 1.52;
    mat.reflectivity = 1.0;
    mat.specularIntensity = 1.0;
    mat.envMapIntensity = envPower;
    mat.needsUpdate = true;
  });

  if (svgCarBody) {
    svgCarBody.style.fill = cfg.hex;
  }

  colorGrid.querySelectorAll('.color-swatch-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.colorId === cfg.id);
  });
}

function buildEnvironments() {
  parkGroup = new THREE.Group();
  const floorGeo = new THREE.CircleGeometry(14, 64);
  parkFloorMat = new THREE.MeshStandardMaterial({
    color: 0x12161d,
    roughness: 0.78,
    metalness: 0.06,
    envMapIntensity: 0.14
  });
  const floor = new THREE.Mesh(floorGeo, parkFloorMat);
  floor.rotation.x = -Math.PI / 2;
  parkGroup.add(floor);

  const ringGeo = new THREE.RingGeometry(2.75, 2.82, 64);
  parkRingMat = new THREE.MeshBasicMaterial({
    color: 0x3b82f6,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  });
  const ring = new THREE.Mesh(ringGeo, parkRingMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.01;
  parkGroup.add(ring);
  scene.add(parkGroup);

  roadGroup = new THREE.Group();

  shoulderMat = new THREE.MeshBasicMaterial({
    color: 0x090d12,
    toneMapped: false
  });
  const shoulder = new THREE.Mesh(new THREE.PlaneGeometry(110, ROAD_LENGTH), shoulderMat);
  shoulder.rotation.x = -Math.PI / 2;
  shoulder.position.set(0, -0.02, 40);
  roadGroup.add(shoulder);

  roadTex = createAsphaltTexture();
  roadMat = new THREE.MeshStandardMaterial({
    color: 0x151b23,
    map: roadTex,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.08
  });
  const road = new THREE.Mesh(new THREE.PlaneGeometry(11.6, ROAD_LENGTH), roadMat);
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0, 40);
  roadGroup.add(road);

  outerLineMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.88,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3
  });
  const outerGeo = new THREE.PlaneGeometry(0.18, ROAD_LENGTH);
  [-5.25, 5.25].forEach((x) => {
    const line = new THREE.Mesh(outerGeo, outerLineMat);
    line.rotation.x = -Math.PI / 2;
    line.position.set(x, 0.018, 40);
    roadGroup.add(line);
  });

  laneDashMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: false,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4
  });
  const dashGeo = new THREE.PlaneGeometry(0.17, 2.5);
  for (let i = 0; i < DASH_COUNT; i++) {
    const z = DASH_MIN_Z + i * DASH_SPACING;
    [-1.75, 1.75].forEach((x) => {
      const dash = new THREE.Mesh(dashGeo, laneDashMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(x, 0.022, z);
      roadGroup.add(dash);
      laneDashes.push(dash);
    });
  }

  buildStreetLamps();
  buildRoadTrees();
  buildRoadBuildings();
  buildTrafficPool();

  roadGroup.visible = false;
  scene.add(roadGroup);

  shadowMat = new THREE.MeshBasicMaterial({
    map: createSoftGlowTexture('rgba(0, 0, 0, 0.68)', 'rgba(0, 0, 0, 0.25)', 'rgba(0, 0, 0, 0)'),
    transparent: true,
    depthWrite: false
  });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.42, 4.95), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.026;
  scene.add(shadow);

  headlightDriveGroup = new THREE.Group();
  const driveBeamW = 11.8;
  const driveBeamL = 26.0;
  const driveBeamStartZ = 1.65;
  const driveBeamTex = createHeadlightGroundTexture(driveBeamW, driveBeamL, driveBeamStartZ, true);
  const driveBeamMat = new THREE.MeshBasicMaterial({
    map: driveBeamTex,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    fog: true
  });
  const driveBeamMesh = new THREE.Mesh(new THREE.PlaneGeometry(driveBeamW, driveBeamL), driveBeamMat);
  driveBeamMesh.rotation.x = -Math.PI / 2;
  driveBeamMesh.position.set(0, 0.013, driveBeamStartZ + driveBeamL / 2);
  headlightDriveGroup.add(driveBeamMesh);
  headlightDriveGroup.visible = false;
  scene.add(headlightDriveGroup);

  headlightParkGroup = new THREE.Group();
  const parkBeamW = 8.4;
  const parkBeamL = 8.6;
  const parkBeamStartZ = 1.65;
  const parkBeamTex = createHeadlightGroundTexture(parkBeamW, parkBeamL, parkBeamStartZ, false);
  const parkBeamMat = new THREE.MeshBasicMaterial({
    map: parkBeamTex,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    fog: true
  });
  const parkBeamMesh = new THREE.Mesh(new THREE.PlaneGeometry(parkBeamW, parkBeamL), parkBeamMat);
  parkBeamMesh.rotation.x = -Math.PI / 2;
  parkBeamMesh.position.set(0, 0.014, parkBeamStartZ + parkBeamL / 2);
  headlightParkGroup.add(parkBeamMesh);
  headlightParkGroup.visible = false;
  scene.add(headlightParkGroup);

  headlightLensGlowGroup = new THREE.Group();
  const lensTex = createSoftGlowTexture(
    'rgba(255, 255, 255, 0.92)',
    'rgba(215, 235, 255, 0.34)',
    'rgba(180, 215, 255, 0.0)'
  );
  const lensMat = new THREE.SpriteMaterial({
    map: lensTex,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true
  });
  leftLensSprite = new THREE.Sprite(lensMat);
  leftLensSprite.position.set(0.64, 0.65, 1.9);
  leftLensSprite.scale.set(0.62, 0.62, 1);
  rightLensSprite = new THREE.Sprite(lensMat);
  rightLensSprite.position.set(-0.64, 0.65, 1.9);
  rightLensSprite.scale.set(0.62, 0.62, 1);
  headlightLensGlowGroup.add(leftLensSprite, rightLensSprite);
  headlightLensGlowGroup.visible = false;
  scene.add(headlightLensGlowGroup);

  const tailGlowMat = new THREE.MeshBasicMaterial({
    map: createSoftGlowTexture(
      'rgba(255, 32, 32, 0.42)',
      'rgba(235, 16, 16, 0.16)',
      'rgba(200, 0, 0, 0.0)'
    ),
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: true
  });
  taillightGlowMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 2.8), tailGlowMat);
  taillightGlowMesh.rotation.x = -Math.PI / 2;
  taillightGlowMesh.position.set(0, 0.016, -2.28);
  scene.add(taillightGlowMesh);
}

function updateNightLightingVisibility() {
  const dark = isDarkEffective();
  const isDrive = effectiveGear === 'drive';

  if (headlightDriveGroup) headlightDriveGroup.visible = dark && isDrive;
  if (headlightParkGroup) headlightParkGroup.visible = dark && !isDrive;
  if (headlightLensGlowGroup) headlightLensGlowGroup.visible = dark;
  if (taillightGlowMesh) taillightGlowMesh.visible = dark;
  if (headlightBeam) headlightBeam.intensity = dark ? (isDrive ? 24 : 16) : 0;

  for (let i = 0; i < lampNightGroups.length; i++) {
    lampNightGroups[i].visible = dark;
  }
}

function applyTheme() {
  const dark = isDarkEffective();
  document.documentElement.classList.toggle('theme-light', !dark);

  if (themeMode === 'auto') {
    btnTheme.textContent = 'Tema: Oto';
    btnTheme.classList.remove('active');
  } else if (themeMode === 'dark') {
    btnTheme.textContent = 'Tema: Gece';
    btnTheme.classList.add('active');
  } else {
    btnTheme.textContent = 'Tema: Gündüz';
    btnTheme.classList.add('active');
  }

  if (!scene) return;

  const bgHex = dark ? 0x080b10 : 0xd4dde8;
  scene.background = new THREE.Color(bgHex);
  scene.fog = new THREE.Fog(bgHex, 26, 86);

  if (nightEnvTex && dayEnvTex) {
    scene.environment = dark ? nightEnvTex : dayEnvTex;
  }

  hemiLight.intensity = dark ? 0.42 : 0.72;
  keyLight.intensity = dark ? 1.15 : 1.55;
  rimLight.intensity = dark ? 1.15 : 0.85;
  sideFillLight.intensity = dark ? 0.45 : 0.55;
  renderer.toneMappingExposure = dark ? 1.06 : 0.98;

  parkFloorMat.color.setHex(dark ? 0x11161e : 0xbcc7d6);
  parkRingMat.color.setHex(dark ? 0x3b82f6 : 0x2563eb);
  parkRingMat.opacity = dark ? 0.42 : 0.36;

  shoulderMat.color.setHex(dark ? 0x080b10 : 0xc5d0de);
  roadMat.color.setHex(dark ? 0x161c24 : 0x596372);
  laneDashMat.color.setHex(0xffffff);
  outerLineMat.color.setHex(dark ? 0x94a3b8 : 0xf1f5f9);
  outerLineMat.opacity = dark ? 0.85 : 0.94;
  shadowMat.opacity = dark ? 0.95 : 0.6;

  if (lampPoleMat) lampPoleMat.color.setHex(dark ? 0x222a36 : 0x7c8694);
  if (lampHeadMat) lampHeadMat.color.setHex(dark ? 0x2a3444 : 0x626b78);
  if (lampBulbMat) lampBulbMat.color.setHex(dark ? 0xffdf70 : 0x9099a6);

  if (buildingMat) {
    buildingMat.emissiveIntensity = dark ? 0.75 : 0.0;
  }
  if (shopGlowMat) {
    shopGlowMat.opacity = dark ? 0.72 : 0.0;
  }
  if (treeCanopyMat) {
    treeCanopyMat.emissive.setHex(dark ? 0x07130a : 0x000000);
    treeCanopyMat.emissiveIntensity = dark ? 0.25 : 0.0;
  }

  drlMaterials.forEach((mat) => {
    if (mat.emissive) {
      mat.emissive.setHex(dark ? 0xffffff : 0xdde5ef);
      mat.emissiveIntensity = dark ? 3.2 : 0.22;
    }
    if (mat.color) mat.color.setHex(dark ? 0xffffff : 0xcbd5e1);
    mat.toneMapped = !dark;
  });

  tailMaterials.forEach((mat) => {
    if (mat.emissive) {
      mat.emissive.setHex(dark ? 0xff1a1a : 0x450a0a);
      mat.emissiveIntensity = dark ? 3.0 : 0.08;
    }
    if (mat.color) mat.color.setHex(dark ? 0xff2b2b : 0x8f1515);
    mat.toneMapped = !dark;
  });

  plateMaterials.forEach((mat) => {
    if (mat.emissive) {
      mat.emissive.setHex(dark ? 0xfff3db : 0x000000);
      mat.emissiveIntensity = dark ? 2.0 : 0.0;
    }
  });

  updateNightLightingVisibility();
  applyCarColor(currentColorId);
}

function applyEffectiveGear(gear, instantCam = false) {
  const isDrive = gear === 'drive';
  effectiveGear = gear;

  gearBadge.textContent = isDrive ? 'D' : 'P';
  gearBadge.classList.toggle('gear-d', isDrive);
  gearBadge.classList.toggle('gear-p', !isDrive);

  if (parkGroup) parkGroup.visible = !isDrive;
  if (roadGroup) roadGroup.visible = isDrive;
  updateNightLightingVisibility();

  speedHud.classList.toggle('hidden', !isDrive);

  if (isDrive) {
    doorsOpen = false;
    trunkOpen = false;
    btnDoors.classList.remove('active');
    btnTrunk.classList.remove('active');
    btnDoors.disabled = true;
    btnTrunk.disabled = true;
    if (modelLoaded && wheelPivots.length === 0) {
      showToast('Tekerlek parçaları modelde ayrı bulunamadı (GLB)', 2600);
    }
  } else {
    btnDoors.disabled = false;
    btnTrunk.disabled = false;
  }

  if (camera && controls) {
    const preset = VIEW_PRESETS[gear];
    if (instantCam) {
      camera.position.set(...preset.pos);
      controls.target.set(...preset.look);
      camTargetPos = null;
      camTargetLook = null;
    } else {
      camTargetPos = new THREE.Vector3(...preset.pos);
      camTargetLook = new THREE.Vector3(...preset.look);
    }
  }

  updateSpeedDisplay();
}

function setControlMode(mode) {
  controlMode = mode;
  btnModeAuto.classList.toggle('active', mode === 'auto');
  btnModePark.classList.toggle('active', mode === 'park');
  btnModeDrive.classList.toggle('active', mode === 'drive');

  moveSinceMs = null;
  stopSinceMs = null;

  if (mode === 'park') {
    applyEffectiveGear('park');
  } else if (mode === 'drive') {
    applyEffectiveGear('drive');
  } else {
    applyEffectiveGear(gpsKmh >= DRIVE_TRIGGER_KMH ? 'drive' : 'park');
    if (gpsPermState === 'denied' && window.AndroidBridge?.requestLocationPermission) {
      window.AndroidBridge.requestLocationPermission();
    }
  }
}

function updateSpeedDisplay() {
  const shownKmh = Math.round(gpsKmh);
  speedValueEl.textContent = String(shownKmh);

  if (effectiveGear === 'drive') {
    if (gpsHasFix && gpsKmh >= 1.5) {
      speedSubEl.textContent = 'GPS Hız';
    } else if (controlMode === 'drive') {
      speedSubEl.textContent = gpsHasFix ? 'GPS: Duruyor' : 'Önizleme';
    } else {
      speedSubEl.textContent = 'GPS Hız';
    }
  }

  gpsBadge.classList.remove('ready', 'denied');
  if (gpsPermState === 'denied') {
    gpsBadge.classList.add('denied');
    gpsText.textContent = 'Konum izni ver';
  } else if (gpsHasFix) {
    gpsBadge.classList.add('ready');
    gpsText.textContent = `GPS • ${shownKmh} km/s`;
  } else {
    gpsText.textContent = 'GPS aranıyor...';
  }
}

function evaluateAutoGear(now) {
  if (controlMode !== 'auto') return;

  if (effectiveGear === 'park') {
    stopSinceMs = null;
    if (gpsHasFix && gpsKmh >= DRIVE_TRIGGER_KMH) {
      if (moveSinceMs === null) moveSinceMs = now;
      if (now - moveSinceMs >= DRIVE_HOLD_MS) {
        moveSinceMs = null;
        applyEffectiveGear('drive');
      }
    } else {
      moveSinceMs = null;
    }
  } else {
    moveSinceMs = null;
    if (!gpsHasFix || gpsKmh <= PARK_TRIGGER_KMH) {
      if (stopSinceMs === null) stopSinceMs = now;
      if (now - stopSinceMs >= PARK_HOLD_MS) {
        stopSinceMs = null;
        applyEffectiveGear('park');
      }
    } else {
      stopSinceMs = null;
    }
  }
}

window.__onGpsUpdate = (rawKmh, hasFix, _accuracy, permState) => {
  gpsPermState = permState || gpsPermState;
  gpsHasFix = Boolean(hasFix);
  const safeVal = Number.isFinite(rawKmh) && rawKmh > 0 ? rawKmh : 0;
  gpsKmh = safeVal < 2.2 ? 0 : safeVal;
  gpsLastUpdateMs = Date.now();
  updateSpeedDisplay();
};

function initFallbackGeolocation() {
  if (window.AndroidBridge || !('geolocation' in navigator)) return;
  navigator.geolocation.watchPosition(
    (pos) => {
      const mps = pos.coords && Number.isFinite(pos.coords.speed) ? pos.coords.speed : 0;
      window.__onGpsUpdate(Math.max(0, mps * 3.6), true, pos.coords.accuracy || 0, 'granted');
    },
    (err) => {
      const denied = err && err.code === 1;
      window.__onGpsUpdate(0, false, 0, denied ? 'denied' : 'unknown');
    },
    { enableHighAccuracy: true, maximumAge: 1000, timeout: 10000 }
  );
}

function initCarScene() {
  buildColorUI();
  applyCarColor(currentColorId);

  scene = new THREE.Scene();

  camera = new THREE.PerspectiveCamera(
    39,
    Math.max(1, carWrap.clientWidth) / Math.max(1, carWrap.clientHeight),
    0.1,
    140
  );
  camera.position.set(...VIEW_PRESETS.park.pos);

  renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance'
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(carWrap.clientWidth, carWrap.clientHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  carWrap.appendChild(renderer.domElement);

  const pmrem = new THREE.PMREMGenerator(renderer);
  nightEnvTex = buildStudioEnvironment(pmrem, true);
  dayEnvTex = buildStudioEnvironment(pmrem, false);
  pmrem.dispose();

  hemiLight = new THREE.HemisphereLight(0xf3f7ff, 0x1a202c, 0.6);
  scene.add(hemiLight);

  keyLight = new THREE.DirectionalLight(0xffffff, 1.5);
  keyLight.position.set(6, 9, 7);
  scene.add(keyLight);

  rimLight = new THREE.DirectionalLight(0xcfe0ff, 1.0);
  rimLight.position.set(-7, 5, -6);
  scene.add(rimLight);

  sideFillLight = new THREE.DirectionalLight(0xdce8f8, 0.5);
  sideFillLight.position.set(-5, 3, 5);
  scene.add(sideFillLight);

  headlightBeam = new THREE.SpotLight(0xeef6ff, 0, 30, Math.PI / 3.6, 0.98, 1.35);
  headlightBeam.position.set(0, 0.72, 1.85);
  headlightBeam.target.position.set(0, 0, 12.0);
  scene.add(headlightBeam);
  scene.add(headlightBeam.target);

  buildEnvironments();

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.enablePan = false;
  controls.minAzimuthAngle = -Infinity;
  controls.maxAzimuthAngle = Infinity;
  controls.minDistance = 2.6;
  controls.maxDistance = 10.5;
  controls.maxPolarAngle = Math.PI / 2 - 0.04;
  controls.target.set(...VIEW_PRESETS.park.look);
  controls.autoRotate = false;

  controls.addEventListener('start', () => {
    camTargetPos = null;
    camTargetLook = null;
  });

  renderer.domElement.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    stopCarLoop();
    showToast('3D grafik bağlamı yenileniyor...', 2500);
  });

  systemDarkQuery.addEventListener('change', () => {
    if (themeMode === 'auto') applyTheme();
  });

  window.addEventListener('resize', onCarResize);

  applyTheme();
  applyEffectiveGear('park', true);
  loadPoloModel();
  initFallbackGeolocation();
  startCarLoop();
}

function isObjectChainVisible(obj) {
  let curr = obj;
  while (curr) {
    if (!curr.visible) return false;
    curr = curr.parent;
  }
  return true;
}

function computeVisibleBox(root) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const temp = new THREE.Box3();
  root.traverse((obj) => {
    if (obj.isMesh && isObjectChainVisible(obj)) {
      obj.geometry.computeBoundingBox();
      if (obj.geometry.boundingBox) {
        temp.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld);
        box.union(temp);
      }
    }
  });
  return box;
}

function getFullName(obj) {
  const parts = [];
  let curr = obj;
  while (curr) {
    if (curr.name) parts.push(curr.name);
    curr = curr.parent;
  }
  return parts.join(' / ');
}

function getLocalHierarchyName(obj, stopAt) {
  const parts = [];
  let curr = obj;
  while (curr && curr !== stopAt) {
    if (curr.name) parts.push(curr.name);
    curr = curr.parent;
  }
  return parts.join(' ');
}

function isInsideInteriorBranch(obj, stopAt) {
  let curr = obj;
  while (curr && curr !== stopAt) {
    const own = (curr.name || '').trim();
    if (/^interior$/i.test(own) || /^int#/i.test(own) || /^int\s+steering/i.test(own)) {
      return true;
    }
    curr = curr.parent;
  }
  return false;
}

function getMeshMaterialNames(mesh) {
  if (!mesh.material) return '';
  if (Array.isArray(mesh.material)) return mesh.material.map((m) => m?.name || '').join(' ');
  return mesh.material.name || '';
}

function meshUsesAnyMaterial(mesh, matSet) {
  if (!mesh.material) return false;
  if (Array.isArray(mesh.material)) return mesh.material.some((m) => matSet.has(m));
  return matSet.has(mesh.material);
}

function anchorHeadlightSprites(stage) {
  if (!leftLensSprite || !rightLensSprite) return;
  stage.updateMatrixWorld(true);
  const leftBox = new THREE.Box3();
  const rightBox = new THREE.Box3();
  const temp = new THREE.Box3();

  stage.traverse((obj) => {
    if (!obj.isMesh || !isObjectChainVisible(obj)) return;
    const n = (obj.name || '').toLowerCase();
    if (!n.includes('glow drl') && !n.includes('headlight')) return;
    obj.geometry.computeBoundingBox();
    if (!obj.geometry.boundingBox) return;
    temp.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld);
    const c = temp.getCenter(new THREE.Vector3());
    if (c.z < 1.2 || c.y < 0.4 || c.y > 1.0) return;
    if (c.x > 0.25 && c.x < 0.95) leftBox.union(temp);
    if (c.x < -0.25 && c.x > -0.95) rightBox.union(temp);
  });

  if (!leftBox.isEmpty()) {
    const lc = leftBox.getCenter(new THREE.Vector3());
    leftLensSprite.position.set(lc.x, lc.y, leftBox.max.z + 0.05);
  }
  if (!rightBox.isEmpty()) {
    const rc = rightBox.getCenter(new THREE.Vector3());
    rightLensSprite.position.set(rc.x, rc.y, rightBox.max.z + 0.05);
  }
}

function loadPoloModel() {
  const loader = new GLTFLoader();
  loader.load(
    MODEL_URL,
    (gltf) => {
      const model = gltf.scene;
      const headlightBox = new THREE.Box3();
      const taillightBox = new THREE.Box3();

      const tintedGlassMat = new THREE.MeshPhysicalMaterial({
        color: 0x0a0f16,
        roughness: 0.05,
        metalness: 0.25,
        clearcoat: 1.0,
        clearcoatRoughness: 0.02,
        ior: 1.5,
        reflectivity: 1.0,
        envMapIntensity: 1.6
      });
      const clearLampGlassMat = new THREE.MeshStandardMaterial({
        color: 0xf4f8ff,
        roughness: 0.05,
        metalness: 0.1,
        transparent: true,
        opacity: 0.22,
        depthWrite: false
      });

      model.traverse((obj) => {
        if (!obj.isMesh || !obj.material) return;

        const ownName = (obj.name || '').trim();
        const fullName = getFullName(obj).toLowerCase();
        const meshName = ownName.toLowerCase();
        const isLampLens = /headlight|taillight|lamp|fog|lens|drl/.test(fullName);

        const processMat = (mat) => {
          const matName = (mat.name || '').toLowerCase();

          if (matName.includes('carpaint')) {
            let physMat = carPaintCache.get(mat);
            if (!physMat) {
              physMat = new THREE.MeshPhysicalMaterial({
                name: mat.name || 'CarPaintPhysical',
                color: new THREE.Color('#f2f5f9'),
                roughness: 0.2,
                metalness: 0.04,
                clearcoat: 1.0,
                clearcoatRoughness: 0.03,
                ior: 1.52,
                reflectivity: 1.0,
                specularIntensity: 1.0,
                envMapIntensity: 1.35,
                side: mat.side !== undefined ? mat.side : THREE.FrontSide,
                aoMap: mat.aoMap || null,
                aoMapIntensity: mat.aoMap ? 0.4 : 0
              });
              carPaintCache.set(mat, physMat);
              carPaintMaterials.add(physMat);
            }
            return physMat;
          }

          const isGlass =
            (mat.transmission && mat.transmission > 0) ||
            /glass|window|vidro/.test(matName);
          if (isGlass) {
            return isLampLens ? clearLampGlassMat : tintedGlassMat;
          }

          if (matName.includes('glow_w') || meshName.includes('glow drl')) {
            drlMaterials.add(mat);
          }
          if (matName.includes('glow_red') || meshName.includes('glow red')) {
            tailMaterials.add(mat);
          }
          if (meshName.includes('glow plate')) {
            plateMaterials.add(mat);
          }

          return mat;
        };

        if (Array.isArray(obj.material)) {
          obj.material = obj.material.map(processMat);
        } else {
          obj.material = processMat(obj.material);
        }
      });

      const rawBox = computeVisibleBox(model);
      const rawSize = rawBox.getSize(new THREE.Vector3());
      const maxHorizontal = Math.max(rawSize.x, rawSize.z);
      if (maxHorizontal > 0) {
        model.scale.setScalar(4.08 / maxHorizontal);
      }
      model.updateMatrixWorld(true);

      const scaledBox = computeVisibleBox(model);
      const scaledSize = scaledBox.getSize(new THREE.Vector3());
      if (scaledSize.x > scaledSize.z) {
        model.rotation.y += Math.PI / 2;
        model.updateMatrixWorld(true);
      }

      model.traverse((obj) => {
        if (!obj.isMesh || !isObjectChainVisible(obj)) return;
        const n = (obj.name || '').toLowerCase();
        const t = new THREE.Box3();
        if (n.includes('headlight') || n.includes('glow drl')) {
          obj.geometry.computeBoundingBox();
          if (obj.geometry.boundingBox) {
            t.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld);
            headlightBox.union(t);
          }
        }
        if (n.includes('taillight') || n.includes('glow red')) {
          obj.geometry.computeBoundingBox();
          if (obj.geometry.boundingBox) {
            t.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld);
            taillightBox.union(t);
          }
        }
      });

      if (!headlightBox.isEmpty() && !taillightBox.isEmpty()) {
        const hCenter = headlightBox.getCenter(new THREE.Vector3());
        const tCenter = taillightBox.getCenter(new THREE.Vector3());
        if (hCenter.z < tCenter.z) {
          model.rotation.y += Math.PI;
          model.updateMatrixWorld(true);
        }
      }

      const finalBox = computeVisibleBox(model);
      const finalCenter = finalBox.getCenter(new THREE.Vector3());
      model.position.x -= finalCenter.x;
      model.position.z -= finalCenter.z;
      model.position.y -= finalBox.min.y;
      model.updateMatrixWorld(true);

      // Orijinal plaka mesh'lerini görünür tut
      model.traverse((obj) => {
        if (!obj.isMesh) return;
        const n = (obj.name || '').toLowerCase();
        const m = getMeshMaterialNames(obj).toLowerCase();
        if (n.includes('plate') || m.includes('plate') || n.includes('plaka')) {
          obj.visible = true;
        }
      });

      const stage = new THREE.Group();
      stage.add(model);
      scene.add(stage);

      anchorHeadlightSprites(stage);
      setupArticulatedParts(stage, model);
      modelLoaded = true;
      applyTheme();
      loaderOverlay.classList.add('hidden');
    },
    (xhr) => {
      if (xhr.lengthComputable && xhr.total > 0) {
        const pct = Math.min(99, Math.round((xhr.loaded / xhr.total) * 100));
        loaderBar.style.width = `${pct}%`;
        loaderText.textContent = `3D Polo yükleniyor... %${pct}`;
      } else {
        const mb = (xhr.loaded / (1024 * 1024)).toFixed(1);
        loaderText.textContent = `3D Polo yükleniyor... ${mb} MB`;
      }
    },
    (err) => {
      console.error('Model yüklenemedi:', err);
      loaderText.textContent = 'Model yüklenemedi (assets/models/polo.glb kontrol et)';
      loaderBar.style.background = '#ef4444';
    }
  );
}

// Indexed meshler için attribute'ları paylaşıp sadece üçgen indeksini ayırır
function buildIndexedSubGeometry(geom, tris) {
  const srcIndex = geom.index;
  const posCount = geom.attributes.position.count;
  const use32 = posCount > 65535 || srcIndex.array instanceof Uint32Array;
  const ArrayCtor = use32 ? Uint32Array : Uint16Array;
  const idxArr = new ArrayCtor(tris.length * 3);

  for (let i = 0; i < tris.length; i++) {
    const b = tris[i] * 3;
    const o = i * 3;
    idxArr[o] = srcIndex.getX(b);
    idxArr[o + 1] = srcIndex.getX(b + 1);
    idxArr[o + 2] = srcIndex.getX(b + 2);
  }

  const subGeom = new THREE.BufferGeometry();
  Object.keys(geom.attributes).forEach((k) => {
    subGeom.setAttribute(k, geom.attributes[k]);
  });
  subGeom.setIndex(new THREE.BufferAttribute(idxArr, 1));
  return subGeom;
}

// Non-indexed ve Interleaved güvenli alt geometri üretici
function buildNonIndexedSubGeometry(geom, tris) {
  const subGeom = new THREE.BufferGeometry();
  const attrNames = Object.keys(geom.attributes);

  for (let a = 0; a < attrNames.length; a++) {
    const attrName = attrNames[a];
    const src = geom.attributes[attrName];
    if (!src || !src.itemSize) continue;
    const itemSize = src.itemSize;
    const dst = new Float32Array(tris.length * 3 * itemSize);
    let write = 0;

    for (let ti = 0; ti < tris.length; ti++) {
      const base = tris[ti] * 3;
      for (let k = 0; k < 3; k++) {
        const vi = base + k;
        if (itemSize >= 1) dst[write++] = src.getX(vi);
        if (itemSize >= 2) dst[write++] = src.getY(vi);
        if (itemSize >= 3) dst[write++] = src.getZ(vi);
        if (itemSize >= 4) dst[write++] = src.getW(vi);
      }
    }
    subGeom.setAttribute(attrName, new THREE.BufferAttribute(dst, itemSize, false));
  }
  return subGeom;
}

function splitMergedWheelMesh(mesh, wheelEntries, existingBoxes, hasWheelLabel) {
  const geom = mesh.geometry;
  if (!geom || !geom.attributes || !geom.attributes.position || !mesh.parent) return false;

  const posAttr = geom.attributes.position;
  const indexAttr = geom.index;
  const triCount = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(posAttr.count / 3);
  if (triCount < 12) return false;

  const matWorld = mesh.matrixWorld;
  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();

  const buckets = {
    FL: { tris: [], box: new THREE.Box3() },
    FR: { tris: [], box: new THREE.Box3() },
    RL: { tris: [], box: new THREE.Box3() },
    RR: { tris: [], box: new THREE.Box3() },
    REST: { tris: [] }
  };

  for (let t = 0; t < triCount; t++) {
    const b = t * 3;
    const i0 = indexAttr ? indexAttr.getX(b) : b;
    const i1 = indexAttr ? indexAttr.getX(b + 1) : b + 1;
    const i2 = indexAttr ? indexAttr.getX(b + 2) : b + 2;

    v0.fromBufferAttribute(posAttr, i0).applyMatrix4(matWorld);
    v1.fromBufferAttribute(posAttr, i1).applyMatrix4(matWorld);
    v2.fromBufferAttribute(posAttr, i2).applyMatrix4(matWorld);

    const cx = (v0.x + v1.x + v2.x) / 3;
    const cy = (v0.y + v1.y + v2.y) / 3;
    const cz = (v0.z + v1.z + v2.z) / 3;

    let targetKey = null;
    if (Math.abs(cx) >= 0.38 && Math.abs(cz) >= 0.55 && cy >= -0.08 && cy <= 0.88) {
      const guess = (cz >= 0 ? 'F' : 'R') + (cx >= 0 ? 'L' : 'R');
      const refBox = existingBoxes[guess];
      if (refBox && !refBox.isEmpty()) {
        const pad = 0.045;
        if (
          cx >= refBox.min.x - pad && cx <= refBox.max.x + pad &&
          cy >= refBox.min.y - pad && cy <= refBox.max.y + pad &&
          cz >= refBox.min.z - pad && cz <= refBox.max.z + pad
        ) {
          targetKey = guess;
        }
      } else if (
        Math.abs(cx) >= 0.44 && Math.abs(cx) <= 1.08 &&
        Math.abs(cz) >= 0.72 && Math.abs(cz) <= 1.82 &&
        cy <= 0.84
      ) {
        targetKey = guess;
      }
    }

    if (targetKey) {
      buckets[targetKey].tris.push(t);
      buckets[targetKey].box.expandByPoint(v0).expandByPoint(v1).expandByPoint(v2);
    } else {
      buckets.REST.tris.push(t);
    }
  }

  const sizeTmp = new THREE.Vector3();
  const validKeys = [];
  for (let i = 0; i < WHEEL_CORNERS.length; i++) {
    const key = WHEEL_CORNERS[i];
    const bkt = buckets[key];
    if (bkt.tris.length < 6 || bkt.box.isEmpty()) {
      for (let j = 0; j < bkt.tris.length; j++) buckets.REST.tris.push(bkt.tris[j]);
      continue;
    }

    bkt.box.getSize(sizeTmp);
    const hasRef = existingBoxes[key] && !existingBoxes[key].isEmpty();
    const ok = hasRef
      ? sizeTmp.y <= 0.88 && sizeTmp.z <= 0.88 && sizeTmp.x <= 0.45
      : sizeTmp.y >= 0.24 && sizeTmp.y <= 0.85 &&
        sizeTmp.z >= 0.24 && sizeTmp.z <= 0.85 &&
        sizeTmp.x >= 0.008 && sizeTmp.x <= 0.44 &&
        Math.abs(sizeTmp.y - sizeTmp.z) <= (hasWheelLabel ? 0.22 : 0.16) &&
        bkt.box.min.y >= -0.06 && bkt.box.min.y <= 0.28;

    if (ok) {
      validKeys.push(key);
    } else {
      for (let j = 0; j < bkt.tris.length; j++) buckets.REST.tris.push(bkt.tris[j]);
    }
  }

  if (validKeys.length === 0) return false;
  if (!hasWheelLabel && validKeys.length < 2) return false;

  const makeSub = indexAttr ? buildIndexedSubGeometry : buildNonIndexedSubGeometry;

  for (let i = 0; i < validKeys.length; i++) {
    const key = validKeys[i];
    const bkt = buckets[key];
    const subGeom = makeSub(geom, bkt.tris);
    const subMesh = new THREE.Mesh(subGeom, mesh.material);
    subMesh.name = `${mesh.name || 'wheel'}_${key}`;
    subMesh.position.copy(mesh.position);
    subMesh.quaternion.copy(mesh.quaternion);
    subMesh.scale.copy(mesh.scale);
    subMesh.castShadow = mesh.castShadow;
    subMesh.receiveShadow = mesh.receiveShadow;
    subMesh.renderOrder = mesh.renderOrder;
    subMesh.frustumCulled = false;
    mesh.parent.add(subMesh);

    const boxClone = bkt.box.clone();
    wheelEntries[key].push({ node: subMesh, box: boxClone });
    existingBoxes[key].union(boxClone);
  }

  if (buckets.REST.tris.length === 0) {
    mesh.visible = false;
  } else {
    mesh.geometry = makeSub(geom, buckets.REST.tris);
    mesh.frustumCulled = false;
  }

  return true;
}

function setupArticulatedParts(stage, modelRoot) {
  stage.updateMatrixWorld(true);

  const doorSlots = { FL: [], FR: [], RL: [], RR: [], TRUNK: [] };
  const claimedNonWheel = new Set();

  const markSubtree = (node) => {
    claimedNonWheel.add(node);
    node.children.forEach(markSubtree);
  };

  // 1) Kapılar ve bagaj kapağı
  const scanDoors = (node) => {
    if (!node.visible) return;
    const n = (node.name || '').toLowerCase();

    if (/ext\s+trunk\s+lid|trunk[_\s-]*lid/.test(n)) {
      doorSlots.TRUNK.push(node);
      markSubtree(node);
      return;
    }

    const doorMatch = /ext\s+door\s+(fl|fr|rl|rr)|door[_\s-]*(fl|fr|rl|rr)/i.exec(n);
    if (doorMatch) {
      const key = (doorMatch[1] || doorMatch[2]).toUpperCase();
      if (doorSlots[key]) {
        doorSlots[key].push(node);
        markSubtree(node);
        return;
      }
    }

    node.children.forEach(scanDoors);
  };
  scanDoors(stage);

  ['FL', 'FR', 'RL', 'RR'].forEach((key) => {
    const nodes = doorSlots[key];
    if (!nodes.length) return;

    const unionBox = new THREE.Box3();
    nodes.forEach((n) => unionBox.union(computeVisibleBox(n)));
    if (unionBox.isEmpty()) return;

    const center = unionBox.getCenter(new THREE.Vector3());
    const isLeftSide = center.x >= 0;
    const hinge = new THREE.Vector3(
      isLeftSide ? unionBox.max.x : unionBox.min.x,
      center.y,
      unionBox.max.z - 0.04
    );

    const pivot = new THREE.Group();
    pivot.position.copy(stage.worldToLocal(hinge));
    stage.add(pivot);
    stage.updateMatrixWorld(true);
    nodes.forEach((n) => pivot.attach(n));

    doorPivots.push({ pivot, openAngle: isLeftSide ? -0.78 : 0.78 });
  });

  if (doorSlots.TRUNK.length) {
    const unionBox = new THREE.Box3();
    doorSlots.TRUNK.forEach((n) => unionBox.union(computeVisibleBox(n)));
    if (!unionBox.isEmpty()) {
      const center = unionBox.getCenter(new THREE.Vector3());
      const hinge = new THREE.Vector3(center.x, unionBox.max.y, unionBox.max.z - 0.03);
      const pivot = new THREE.Group();
      pivot.position.copy(stage.worldToLocal(hinge));
      stage.add(pivot);
      stage.updateMatrixWorld(true);
      doorSlots.TRUNK.forEach((n) => pivot.attach(n));

      trunkPivot = { pivot, openAngle: 0.92 };
    }
  }

  // 2) Tekerlek tespiti (iç mekan düğümleri koruma altında hariç tutulur)
  stage.updateMatrixWorld(true);
  const wheelEntries = { FL: [], FR: [], RL: [], RR: [] };
  const wheelBoxes = {
    FL: new THREE.Box3(),
    FR: new THREE.Box3(),
    RL: new THREE.Box3(),
    RR: new THREE.Box3()
  };
  const usedWheelMeshes = new Set();

  const candidates = [];
  stage.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry || !obj.geometry.attributes?.position) return;
    if (!isObjectChainVisible(obj) || claimedNonWheel.has(obj)) return;
    if (isInsideInteriorBranch(obj, modelRoot)) return;
    if (
      meshUsesAnyMaterial(obj, carPaintMaterials) ||
      meshUsesAnyMaterial(obj, drlMaterials) ||
      meshUsesAnyMaterial(obj, tailMaterials) ||
      meshUsesAnyMaterial(obj, plateMaterials)
    ) {
      return;
    }

    obj.geometry.computeBoundingBox();
    if (!obj.geometry.boundingBox) return;

    const box = new THREE.Box3().copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const nameNorm = normalizeName(getLocalHierarchyName(obj, modelRoot));
    const matNorm = normalizeName(getMeshMaterialNames(obj));
    const combined = `${nameNorm} ${matNorm}`;

    if (WHEEL_EXCLUDE_RE.test(combined)) return;

    candidates.push({
      mesh: obj,
      box,
      size,
      center,
      hasWheelName: WHEEL_NAME_RE.test(nameNorm),
      hasWheelMat: WHEEL_NAME_RE.test(matNorm),
      hasMergedHint: WHEEL_MERGED_RE.test(combined)
    });
  });

  const isSingleWheelBounds = (c, allowSmall) => {
    if (Math.abs(c.center.x) < 0.42 || Math.abs(c.center.x) > 1.15) return false;
    if (Math.abs(c.center.z) < 0.65 || Math.abs(c.center.z) > 1.85) return false;
    if (c.box.min.y < -0.06 || c.box.max.y > 0.92) return false;
    if (c.size.x > 0.46 || c.size.y > 0.88 || c.size.z > 0.88) return false;
    if (allowSmall) return true;
    return c.size.y >= 0.2 && c.size.z >= 0.2;
  };

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    if (!c.hasWheelName && !c.hasWheelMat) continue;
    if (!isSingleWheelBounds(c, c.hasWheelName)) continue;

    const key = (c.center.z >= 0 ? 'F' : 'R') + (c.center.x >= 0 ? 'L' : 'R');
    wheelEntries[key].push({ node: c.mesh, box: c.box.clone() });
    if (c.size.y >= 0.2 && c.size.z >= 0.2) {
      wheelBoxes[key].union(c.box);
    }
    usedWheelMeshes.add(c.mesh);
  }

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    if (usedWheelMeshes.has(c.mesh)) continue;
    if (Math.abs(c.center.x) < 0.5 || Math.abs(c.center.x) > 1.05) continue;
    if (Math.abs(c.center.z) < 0.75 || Math.abs(c.center.z) > 1.75) continue;
    if (c.box.min.y < -0.06 || c.box.min.y > 0.26 || c.box.max.y > 0.88) continue;
    if (c.size.y < 0.34 || c.size.y > 0.82 || c.size.z < 0.34 || c.size.z > 0.82) continue;
    if (c.size.x < 0.015 || c.size.x > 0.4) continue;
    if (Math.abs(c.size.y - c.size.z) > 0.16) continue;

    const key = (c.center.z >= 0 ? 'F' : 'R') + (c.center.x >= 0 ? 'L' : 'R');
    wheelEntries[key].push({ node: c.mesh, box: c.box.clone() });
    wheelBoxes[key].union(c.box);
    usedWheelMeshes.add(c.mesh);
  }

  const mergedCandidates = candidates
    .filter((c) => {
      if (usedWheelMeshes.has(c.mesh)) return false;
      const spansMulti = c.size.x > 0.46 || c.size.z > 0.9;
      if (!spansMulti) return false;
      if (c.hasMergedHint) return true;
      return c.box.min.y >= -0.06 && c.box.max.y <= 0.88;
    })
    .sort((a, b) => Number(b.hasMergedHint) - Number(a.hasMergedHint));

  for (let i = 0; i < mergedCandidates.length; i++) {
    const c = mergedCandidates[i];
    if (splitMergedWheelMesh(c.mesh, wheelEntries, wheelBoxes, c.hasMergedHint)) {
      usedWheelMeshes.add(c.mesh);
    }
  }

  const wcTmp = new THREE.Vector3();
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    if (usedWheelMeshes.has(c.mesh)) continue;
    if (!isSingleWheelBounds(c, true)) continue;

    const key = (c.center.z >= 0 ? 'F' : 'R') + (c.center.x >= 0 ? 'L' : 'R');
    const wb = wheelBoxes[key];
    if (wb.isEmpty()) continue;

    const pad = 0.03;
    const inside =
      c.box.min.x >= wb.min.x - pad && c.box.max.x <= wb.max.x + pad &&
      c.box.min.y >= wb.min.y - pad && c.box.max.y <= wb.max.y + pad &&
      c.box.min.z >= wb.min.z - pad && c.box.max.z <= wb.max.z + pad;
    if (!inside) continue;

    wb.getCenter(wcTmp);
    const axisOffset = Math.hypot(c.center.y - wcTmp.y, c.center.z - wcTmp.z);
    if (axisOffset <= 0.05) {
      wheelEntries[key].push({ node: c.mesh, box: c.box.clone() });
      usedWheelMeshes.add(c.mesh);
    }
  }

  stage.updateMatrixWorld(true);

  WHEEL_CORNERS.forEach((key) => {
    const entries = wheelEntries[key];
    if (!entries.length) return;

    let refBox = null;
    let bestArea = -1;
    const sTmp = new THREE.Vector3();
    for (let i = 0; i < entries.length; i++) {
      entries[i].box.getSize(sTmp);
      const area = sTmp.y * sTmp.z;
      if (area > bestArea) {
        bestArea = area;
        refBox = entries[i].box;
      }
    }
    if (!refBox || refBox.isEmpty()) return;

    const center = refBox.getCenter(new THREE.Vector3());
    const size = refBox.getSize(new THREE.Vector3());
    const radius = Math.max(0.2, (size.y + size.z) / 4);

    const pivot = new THREE.Group();
    pivot.position.copy(stage.worldToLocal(center));
    stage.add(pivot);
    stage.updateMatrixWorld(true);

    const attachedSet = new Set(entries.map((e) => e.node));
    entries.forEach(({ node }) => {
      let curr = node.parent;
      let nested = false;
      while (curr) {
        if (attachedSet.has(curr)) {
          nested = true;
          break;
        }
        curr = curr.parent;
      }
      if (!nested) pivot.attach(node);
    });

    wheelPivots.push({ pivot, radius });
  });

  console.log('[PoloKokpit] Tekerlek pivot sayısı:', wheelPivots.length);
}

function updateDynamicRoadWorld(speedMps, dt) {
  const dz = speedMps * dt;
  const dashSpan = DASH_COUNT * DASH_SPACING;
  const lampSpan = LAMP_COUNT * LAMP_SPACING;
  const treeSpan = TREE_SLOTS_PER_SIDE * TREE_SPACING;

  if (roadTex) {
    roadTex.offset.y = (roadTex.offset.y - dz / ROAD_TILE_M) % 1;
  }

  for (let i = 0; i < laneDashes.length; i++) {
    const dash = laneDashes[i];
    dash.position.z -= dz;
    if (dash.position.z < DASH_MIN_Z) {
      dash.position.z += dashSpan;
    }
  }

  for (let i = 0; i < lampPairs.length; i++) {
    const pair = lampPairs[i];
    pair.position.z -= dz;
    if (pair.position.z < LAMP_MIN_Z) {
      pair.position.z += lampSpan;
    }
  }

  if (treeTrunkInst && treeCanopyInsts.length) {
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    let dirty = false;

    for (let i = 0; i < treeItems.length; i++) {
      const item = treeItems[i];
      item.z -= dz;
      if (item.z < TREE_MIN_Z) {
        item.z += treeSpan;
        const s = spawnCounter++ * 5.9;
        item.type = Math.floor(randRange(s, 1.4, 0, 4));
        item.scale = randRange(s, 2.8, 0.82, 1.38);
        dirty = true;
      }

      dummy.position.set(item.x, 0.9 * item.scale, item.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(item.scale, item.scale, item.scale);
      dummy.updateMatrix();
      treeTrunkInst.setMatrixAt(item.idx, dummy.matrix);

      for (let t = 0; t < treeCanopyInsts.length; t++) {
        if (t === item.type) {
          const yOff = t === 0 ? 3.2 : t === 1 ? 2.6 : t === 2 ? 2.9 : 2.0;
          dummy.position.set(item.x, yOff * item.scale, item.z);
          dummy.scale.set(item.scale, item.scale * (t === 3 ? 0.72 : 1.0), item.scale);
        } else {
          dummy.position.set(0, -50, 0);
          dummy.scale.set(0.001, 0.001, 0.001);
        }
        dummy.updateMatrix();
        treeCanopyInsts[t].setMatrixAt(item.idx, dummy.matrix);
      }

      if (dirty) {
        col.setHex(
          item.type === 0 ? 0x1d3b27 : item.type === 1 ? 0x2d5a36 : item.type === 2 ? 0x1b4332 : 0x3b6e3c
        );
        treeCanopyInsts[item.type].setColorAt(item.idx, col);
      }
    }

    treeTrunkInst.instanceMatrix.needsUpdate = true;
    treeCanopyInsts.forEach((inst) => {
      inst.instanceMatrix.needsUpdate = true;
      if (dirty && inst.instanceColor) inst.instanceColor.needsUpdate = true;
    });
  }

  if (buildingInst && buildingItems.length) {
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    let bldDirty = false;

    for (let i = 0; i < buildingItems.length; i++) {
      const item = buildingItems[i];
      item.z -= dz;
      if (item.z < BLD_MIN_Z) {
        randomizeBuildingItem(item, item.z + BLD_SPAN_Z);
        bldDirty = true;
      }
      applyBuildingMatrices(item, dummy, col);
    }

    buildingInst.instanceMatrix.needsUpdate = true;
    if (bldDirty && buildingInst.instanceColor) buildingInst.instanceColor.needsUpdate = true;
    if (shopGlowInst) shopGlowInst.instanceMatrix.needsUpdate = true;
  }

  if (trafficCars.length) {
    const laneFrontZ = [-10, -10];
    for (let i = 0; i < trafficCars.length; i++) {
      const c = trafficCars[i];
      if (c.z > laneFrontZ[c.laneIndex]) laneFrontZ[c.laneIndex] = c.z;
    }

    for (let i = 0; i < trafficCars.length; i++) {
      const car = trafficCars[i];
      // Bağıl hız: kendi hızın (speedMps) - trafik aracının hızı (car.speedMps)
      const relDz = (speedMps - car.speedMps) * dt;
      car.z -= relDz;
      car.wheelRot += Math.max(0.2, car.speedMps) * dt * 2.8;

      if (car.z < TRAFFIC_MIN_Z) {
        const nextZ = Math.max(TRAFFIC_MAX_Z - 26, laneFrontZ[car.laneIndex] + TRAFFIC_GAP_Z);
        randomizeTrafficCar(car, car.laneIndex, nextZ);
        laneFrontZ[car.laneIndex] = nextZ;
      }
    }

    updateTrafficInstancedMatrices();
  }

  for (let i = 0; i < wheelPivots.length; i++) {
    const wp = wheelPivots[i];
    wp.pivot.rotation.x += dz / wp.radius;
  }
}

function startCarLoop() {
  if (rafId !== null || !renderer) return;
  lastTime = performance.now();

  const loop = (now) => {
    rafId = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    if (gpsHasFix && Date.now() - gpsLastUpdateMs > GPS_STALE_MS) {
      gpsHasFix = false;
      gpsKmh = 0;
      updateSpeedDisplay();
    }

    evaluateAutoGear(Date.now());

    const lerpFactor = Math.min(1, dt * 6);
    doorPivots.forEach(({ pivot, openAngle }) => {
      const target = doorsOpen ? openAngle : 0;
      pivot.rotation.y += (target - pivot.rotation.y) * lerpFactor;
    });

    if (trunkPivot) {
      const target = trunkOpen ? trunkPivot.openAngle : 0;
      trunkPivot.pivot.rotation.x += (target - trunkPivot.pivot.rotation.x) * lerpFactor;
    }

    if (effectiveGear === 'drive') {
      const speedMps =
        gpsHasFix && gpsKmh >= 1.5
          ? gpsKmh / 3.6
          : controlMode === 'drive'
            ? MANUAL_PREVIEW_SPEED_MPS
            : 0;

      if (speedMps > 0) {
        updateDynamicRoadWorld(speedMps, dt);
      }
    }

    if (camTargetPos && camTargetLook) {
      camera.position.lerp(camTargetPos, Math.min(1, dt * 5.2));
      controls.target.lerp(camTargetLook, Math.min(1, dt * 5.2));
      if (camera.position.distanceTo(camTargetPos) < 0.04) {
        camTargetPos = null;
        camTargetLook = null;
      }
    }

    controls.update();
    renderer.render(scene, camera);
  };
  rafId = requestAnimationFrame(loop);
}

function stopCarLoop() {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
}

function onCarResize() {
  if (!renderer || !camera) return;
  const w = Math.max(1, carWrap.clientWidth);
  const h = Math.max(1, carWrap.clientHeight);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

btnModeAuto.addEventListener('click', () => setControlMode('auto'));
btnModePark.addEventListener('click', () => setControlMode('park'));
btnModeDrive.addEventListener('click', () => setControlMode('drive'));

gpsBadge.addEventListener('click', () => {
  if (window.AndroidBridge?.requestLocationPermission) {
    window.AndroidBridge.requestLocationPermission();
    showToast('GPS izni / bağlantısı kontrol ediliyor...', 1800);
  } else {
    showToast('Tarayıcıda GPS verisi bekleniyor...', 1800);
  }
});

btnConfig.addEventListener('click', () => configModal.classList.remove('hidden'));
btnConfigClose.addEventListener('click', () => configModal.classList.add('hidden'));
configModal.addEventListener('click', (e) => {
  if (e.target === configModal) configModal.classList.add('hidden');
});

btnDoors.addEventListener('click', () => {
  if (!doorPivots.length) {
    showToast('Bu modelde hareketli kapı düğümü bulunamadı.');
    return;
  }
  doorsOpen = !doorsOpen;
  btnDoors.classList.toggle('active', doorsOpen);
});

btnTrunk.addEventListener('click', () => {
  if (!trunkPivot) {
    showToast('Bu modelde hareketli bagaj düğümü bulunamadı.');
    return;
  }
  trunkOpen = !trunkOpen;
  btnTrunk.classList.toggle('active', trunkOpen);
});

btnTheme.addEventListener('click', () => {
  if (themeMode === 'auto') themeMode = 'dark';
  else if (themeMode === 'dark') themeMode = 'light';
  else themeMode = 'auto';
  applyTheme();
});

/* =========================
   3. ŞÖMİNE MODU
========================= */
const fpVideo = document.getElementById('fireplace-video');
const fpErrorEl = document.getElementById('fp-error');
const fpOverlay = document.getElementById('fireplace-controls');
const btnFpPlay = document.getElementById('btn-fp-play');
const btnFpMute = document.getElementById('btn-fp-mute');
const fpVolume = document.getElementById('fp-volume');
const btnFpZen = document.getElementById('btn-fp-zen');

let fpIdleTimer = null;
let fpDuckTimer = null;
let fpSavedVol = parseFloat(fpVolume.value);
fpVideo.volume = fpSavedVol;

function showFpError(msg) {
  fpErrorEl.textContent = msg;
  fpErrorEl.classList.remove('hidden');
}

function hideFpError() {
  fpErrorEl.classList.add('hidden');
}

function setFireplaceFullscreen(enable) {
  if (enable) {
    if (activeTab !== 'fireplace') return;
    fpOverlay.classList.add('is-idle');
    document.body.classList.add('zen-mode');
    btnFpZen.classList.add('active');
  } else {
    fpOverlay.classList.remove('is-idle');
    document.body.classList.remove('zen-mode');
    btnFpZen.classList.remove('active');
  }
}

function resetFpIdle() {
  setFireplaceFullscreen(false);
  clearTimeout(fpIdleTimer);
  if (activeTab !== 'fireplace') return;
  fpIdleTimer = setTimeout(() => {
    if (activeTab === 'fireplace' && !fpVideo.paused) {
      setFireplaceFullscreen(true);
    }
  }, FP_IDLE_MS);
}

fpVideo.addEventListener('playing', () => {
  hideFpError();
  btnFpPlay.textContent = 'Duraklat';
  btnFpPlay.classList.add('active');
  if (activeTab === 'fireplace' && !document.body.classList.contains('zen-mode')) {
    resetFpIdle();
  }
});

fpVideo.addEventListener('error', () => {
  const err = fpVideo.error;
  const code = err ? err.code : '?';
  const labels = {
    1: 'Video yükleme iptal edildi',
    2: 'Ağ / yerel dosya okuma hatası',
    3: 'Video çözülemedi (kodek hatası)',
    4: 'Video kaynağı desteklenmiyor'
  };
  showFpError(`Şömine açılamadı (Kod ${code}): ${labels[code] || 'Bilinmeyen hata'}`);
});

function playFireplaceFromGesture() {
  resetFpIdle();
  hideFpError();

  if (fpVideo.error || fpVideo.readyState === 0) {
    fpVideo.src = VIDEO_URL;
    fpVideo.load();
  }

  fpVideo
    .play()
    .then(() => {
      btnFpPlay.textContent = 'Duraklat';
      btnFpPlay.classList.add('active');
    })
    .catch((err) => {
      fpVideo.muted = true;
      btnFpMute.textContent = 'Sesi Aç';
      btnFpMute.classList.add('active');
      fpVideo
        .play()
        .then(() => {
          showToast('Ses için "Sesi Aç" butonuna dokun.', 2400);
        })
        .catch(() => {
          showFpError(`Video başlatılamadı: ${err?.message || 'Bilinmeyen hata'}`);
        });
    });
}

function pauseFireplace() {
  if (!fpVideo.paused) fpVideo.pause();
  btnFpPlay.textContent = 'Oynat';
  btnFpPlay.classList.remove('active');
}

function duckFireplace(durationMs) {
  if (fpVideo.paused || fpVideo.muted) return;
  if (fpDuckTimer === null) fpSavedVol = fpVideo.volume;
  fpVideo.volume = Math.max(0.05, fpSavedVol * 0.22);
  clearTimeout(fpDuckTimer);
  fpDuckTimer = setTimeout(() => {
    fpVideo.volume = fpSavedVol;
    fpDuckTimer = null;
  }, durationMs);
}

btnFpPlay.addEventListener('click', (e) => {
  e.stopPropagation();
  if (fpVideo.paused) {
    playFireplaceFromGesture();
  } else {
    pauseFireplace();
    resetFpIdle();
  }
});

btnFpMute.addEventListener('click', (e) => {
  e.stopPropagation();
  fpVideo.muted = !fpVideo.muted;
  btnFpMute.textContent = fpVideo.muted ? 'Sesi Aç' : 'Sesi Kapat';
  btnFpMute.classList.toggle('active', fpVideo.muted);
  resetFpIdle();
});

fpVolume.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  resetFpIdle();
});

fpVolume.addEventListener(
  'touchstart',
  (e) => {
    e.stopPropagation();
    resetFpIdle();
  },
  { passive: true }
);

fpVolume.addEventListener('input', () => {
  const val = parseFloat(fpVolume.value);
  fpSavedVol = val;
  fpVideo.volume = val;
  if (val > 0 && fpVideo.muted) {
    fpVideo.muted = false;
    btnFpMute.textContent = 'Sesi Kapat';
    btnFpMute.classList.remove('active');
  }
  resetFpIdle();
});

btnFpZen.addEventListener('click', (e) => {
  e.stopPropagation();
  clearTimeout(fpIdleTimer);
  const enteringZen = !document.body.classList.contains('zen-mode');
  if (enteringZen) {
    setFireplaceFullscreen(true);
  } else {
    resetFpIdle();
  }
});

views.fireplace.addEventListener('click', () => {
  resetFpIdle();
});

/* =========================
   4. OSURUK MODU (WEB AUDIO)
========================= */
let audioCtx = null;
const soundBuffers = [];
let soundsLoading = false;
let selectedDelaySec = 0;
let selectedSoundIdx = -1;
let countdownInterval = null;
let countdownTarget = null;

const fartStatus = document.getElementById('fart-status');
const btnFartCancel = document.getElementById('btn-fart-cancel');
const globalTimer = document.getElementById('global-timer');
const globalTimerText = document.getElementById('global-timer-text');

async function ensureAudioReady() {
  if (!audioCtx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      fartStatus.textContent = 'Tarayıcı Web Audio API desteklemiyor.';
      return false;
    }
    audioCtx = new AudioCtx();
  }
  if (audioCtx.state === 'suspended') {
    await audioCtx.resume().catch(() => {});
  }
  if (!soundBuffers.length && !soundsLoading) {
    soundsLoading = true;
    fartStatus.textContent = 'Ses efektleri yükleniyor...';
    try {
      const results = await Promise.all(
        SOUND_URLS.map(async (url) => {
          const res = await fetch(url);
          if (!res.ok) throw new Error(`${url} (${res.status})`);
          const arr = await res.arrayBuffer();
          return audioCtx.decodeAudioData(arr.slice(0));
        })
      );
      soundBuffers.push(...results);
      fartStatus.textContent = `${soundBuffers.length} ses efekti hazır — bir koltuğa dokun.`;
    } catch (err) {
      console.error('Ses yükleme hatası:', err);
      fartStatus.textContent = 'Sesler yüklenemedi (assets/sounds kontrol et).';
    } finally {
      soundsLoading = false;
    }
  }
  return soundBuffers.length > 0;
}

function animateSeat(seatKey) {
  const el = document.querySelector(`.seat-zone[data-seat="${seatKey}"]`);
  if (!el) return;
  el.classList.remove('firing');
  void el.getBoundingClientRect();
  el.classList.add('firing');
  setTimeout(() => el.classList.remove('firing'), 800);
}

async function fireSeatSound(seatKey) {
  const ready = await ensureAudioReady();
  if (!ready || !audioCtx) return;

  const meta = SEAT_META[seatKey] || SEAT_META.FL;
  const idx =
    selectedSoundIdx >= 0 && selectedSoundIdx < soundBuffers.length
      ? selectedSoundIdx
      : Math.floor(Math.random() * soundBuffers.length);

  const buffer = soundBuffers[idx];
  const src = audioCtx.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = 0.86 + Math.random() * 0.28;

  const masterGain = audioCtx.createGain();
  masterGain.gain.value = 1.0;

  const panner = audioCtx.createStereoPanner();
  panner.pan.value = meta.pan;

  if (meta.rear) {
    const filter = audioCtx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1350;

    const delay = audioCtx.createDelay(0.2);
    delay.delayTime.value = 0.045;

    const echoGain = audioCtx.createGain();
    echoGain.gain.value = 0.24;

    src.connect(filter);
    filter.connect(panner);
    filter.connect(delay);
    delay.connect(echoGain);
    echoGain.connect(panner);
  } else {
    src.connect(panner);
  }

  panner.connect(masterGain);
  masterGain.connect(audioCtx.destination);

  const effectiveMs = Math.max(1800, (buffer.duration / src.playbackRate.value) * 1000 + 400);
  duckFireplace(effectiveMs);

  src.start();
  animateSeat(seatKey);
  if (navigator.vibrate) navigator.vibrate(40);

  fartStatus.textContent = `${meta.label} — Efekt ${idx + 1} çalındı.`;
  if (activeTab !== 'fart') {
    showToast(`${meta.label} — Efekt ${idx + 1}`, 1800);
  }
}

function clearCountdown() {
  if (countdownInterval !== null) {
    clearInterval(countdownInterval);
    countdownInterval = null;
  }
  countdownTarget = null;
  globalTimer.classList.add('hidden');
  btnFartCancel.classList.add('hidden');
}

function scheduleOrPlay(seatKey) {
  ensureAudioReady();
  clearCountdown();

  if (selectedDelaySec <= 0) {
    fireSeatSound(seatKey);
    return;
  }

  const meta = SEAT_META[seatKey];
  countdownTarget = Date.now() + selectedDelaySec * 1000;
  btnFartCancel.classList.remove('hidden');
  globalTimer.classList.remove('hidden');

  const tick = () => {
    const leftMs = countdownTarget - Date.now();
    if (leftMs <= 0) {
      clearCountdown();
      fireSeatSound(seatKey);
      return;
    }
    const leftSec = Math.ceil(leftMs / 1000);
    globalTimerText.textContent = `${meta.label}: ${leftSec} sn`;
    fartStatus.textContent = `${meta.label} için geri sayım: ${leftSec} sn`;
  };

  tick();
  countdownInterval = setInterval(tick, 250);
}

document.querySelectorAll('.seat-zone').forEach((zone) => {
  zone.addEventListener('click', () => scheduleOrPlay(zone.dataset.seat));
});

document.querySelectorAll('#delay-group .seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    selectedDelaySec = parseInt(btn.dataset.delay, 10) || 0;
    document
      .querySelectorAll('#delay-group .seg-btn')
      .forEach((b) => b.classList.toggle('active', b === btn));
  });
});

document.querySelectorAll('#sound-group .seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    selectedSoundIdx = parseInt(btn.dataset.sound, 10);
    document
      .querySelectorAll('#sound-group .seg-btn')
      .forEach((b) => b.classList.toggle('active', b === btn));
  });
});

document.getElementById('btn-fart-random').addEventListener('click', () => {
  const keys = Object.keys(SEAT_META);
  const pick = keys[Math.floor(Math.random() * keys.length)];
  scheduleOrPlay(pick);
});

const cancelHandler = () => {
  clearCountdown();
  fartStatus.textContent = 'Sayaç iptal edildi.';
};
btnFartCancel.addEventListener('click', cancelHandler);
document.getElementById('btn-global-cancel').addEventListener('click', cancelHandler);

// Başlat
initCarScene();
