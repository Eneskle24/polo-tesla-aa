import * as THREE from 'three';
import { createBarbiePreset } from './barbie-preset.mjs';
import { fetchOsmVectorTile } from './osm-vector-tiles.mjs';
import { connectSeatAudio } from './seat-audio.mjs';
import { createRouteTracker } from './navigation.mjs';
import { autoGearTarget, exceedsSpeedLimit, classifyGpsFix, isGpsRelocation } from './gps.mjs';
import { roadPaintOverlap, estimatedRoadSpeed, parseRoadSpeed, laneCenters, rightLaneCenter, laneLayout, sampleDrivingCurve, dampHeading, roadChains, addRoadCell, findRoadMatch, indexRoadGeometry, prepareRoadTile, roadCell } from './road-geometry.mjs';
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

const CAR_COLORS = [
  { id: 'beyaz', name: 'Beyaz', hex: '#f2f5f9', roughness: 0.2, metalness: 0.04, clearcoat: 1.0, clearcoatRoughness: 0.03, envDay: 1.2, envNight: 1.35 },
  { id: 'ascot-gri', name: 'Ascot Gri', hex: '#d4cec2', roughness: 0.21, metalness: 0.05, clearcoat: 1.0, clearcoatRoughness: 0.03, envDay: 1.28, envNight: 1.45 },
  { id: 'kirmizi', name: 'Kırmızı', hex: '#b8141c', roughness: 0.24, metalness: 0.45, clearcoat: 1.0, clearcoatRoughness: 0.035, envDay: 1.5, envNight: 1.75 },
  { id: 'lacivert', name: 'Lacivert', hex: '#102a5c', roughness: 0.24, metalness: 0.58, clearcoat: 1.0, clearcoatRoughness: 0.03, envDay: 1.65, envNight: 1.95 },
  { id: 'fume', name: 'Füme', hex: '#434952', roughness: 0.22, metalness: 0.62, clearcoat: 1.0, clearcoatRoughness: 0.03, envDay: 1.6, envNight: 1.9 },
  { id: 'siyah', name: 'Siyah', hex: '#11151b', roughness: 0.16, metalness: 0.35, clearcoat: 1.0, clearcoatRoughness: 0.025, envDay: 1.8, envNight: 2.2 },
  { id: 'barbie', name: 'Barbie • Enes & Melis', hex: '#f438a1', roughness: 0.23, metalness: 0.13, clearcoat: 1.0, clearcoatRoughness: 0.025, envDay: 1.3, envNight: 1.55 }
];

const SEAT_META = {
  FL: { label: 'Ön Sol (Sürücü)' },
  FR: { label: 'Ön Sağ (Yolcu)' },
  RL: { label: 'Arka Sol' },
  RR: { label: 'Arka Sağ' }
};

const VIEW_PRESETS = {
  park: { pos: [3.9, 1.65, 4.45], look: [0, 0.72, 0.1] },
  drive: { pos: [0, 2.35, -6.1], look: [0, 0.85, 0.45] },
  follow: { pos: [0, 2.35, -6.1], look: [0, 0.85, 0.45] },
  overview: { pos: [0, 7.2, -7.8], look: [0, 0.3, 4.0] },
  frontLeft: { pos: [3.15, 1.32, 3.85], look: [0.12, 0.62, 0.38] },
  frontRight: { pos: [-3.15, 1.32, 3.85], look: [-0.12, 0.62, 0.38] }
};

const CAM_MODE_ORDER = ['follow', 'overview', 'frontLeft', 'frontRight'];
const CAM_MODE_LABELS = {
  follow: 'Takip',
  overview: 'Kuşbakışı',
  frontLeft: 'Sol Ön',
  frontRight: 'Sağ Ön'
};

const WEATHER_LABELS = {
  clear: 'Açık',
  cloudy: 'Bulutlu',
  fog: 'Sisli',
  rain: 'Yağmurlu',
  snow: 'Karlı',
  storm: 'Fırtına'
};

const WEATHER_OPTIONS = [
  { id: 'auto', label: 'Oto' },
  { id: 'clear', label: 'Açık' },
  { id: 'cloudy', label: 'Bulutlu' },
  { id: 'fog', label: 'Sisli' },
  { id: 'rain', label: 'Yağmur' },
  { id: 'snow', label: 'Kar' },
  { id: 'storm', label: 'Fırtına' }
];

const COAST_OPTIONS = [
  { id: 'auto', label: 'Oto' },
  { id: 'city', label: 'Şehir' },
  { id: 'Boğaz', label: 'Boğaz' },
  { id: 'Marmara', label: 'Marmara' },
  { id: 'Haliç', label: 'Haliç' },
  { id: 'Karadeniz', label: 'Karadeniz' }
];

const COAST_SIDE_OPTIONS = [
  { id: 'auto', label: 'Oto (GPS)' },
  { id: 'right', label: 'Sağ' },
  { id: 'left', label: 'Sol' }
];

const XMAS_OPTIONS = [
  { id: 'off', label: 'Kapalı' },
  { id: 'on', label: 'Açık' },
  { id: 'snow', label: 'Açık + Kar' }
];

const ROAD_MODE_OPTIONS = [
  { id: 'auto', label: 'Oto (OSM)' },
  { id: 'osm', label: 'Gerçek Sokak' },
  { id: 'classic', label: 'Şehir-Sahil' }
];

const ROAD_LENGTH = 150;
const ROAD_TEX_REPEAT_Z = 42;
const ROAD_TILE_M = ROAD_LENGTH / ROAD_TEX_REPEAT_Z;

const DASH_COUNT = 26;
const DASH_SPACING = 4.6;
const DASH_MIN_Z = -20;

const LAMP_COUNT = 7;
const LAMP_SPACING = 15.0;
const LAMP_MIN_Z = -14;

const TRAFFIC_LANES = [-3.5, 3.5];
const TRAFFIC_PER_LANE = 4;
const TRAFFIC_MIN_Z = -18;
const TRAFFIC_MAX_Z = 104;
const TRAFFIC_GAP_Z = 28;
const MIN_SAME_LANE_GAP = 14;
const TRAFFIC_COLORS = [
  0xdbeafe, 0x94a3b8, 0x1e293b, 0xb91c1c, 0x1d4ed8,
  0xe2e8f0, 0x475569, 0xd97706, 0x0f766e, 0x334155
];
const TRAFFIC_PROFILES = [
  { name: 'Sedan', w: 1.78, hBody: 0.62, lBody: 4.35, wCab: 1.52, hCab: 0.54, lCab: 2.15, cabZ: -0.18 },
  { name: 'Hatchback', w: 1.74, hBody: 0.64, lBody: 3.92, wCab: 1.52, hCab: 0.56, lCab: 2.24, cabZ: -0.26 },
  { name: 'SUV', w: 1.88, hBody: 0.74, lBody: 4.48, wCab: 1.64, hCab: 0.66, lCab: 2.52, cabZ: -0.15 },
  { name: 'Coupe', w: 1.8, hBody: 0.56, lBody: 4.2, wCab: 1.48, hCab: 0.46, lCab: 1.9, cabZ: -0.22 },
  { name: 'Van', w: 1.92, hBody: 0.86, lBody: 4.82, wCab: 1.78, hCab: 0.88, lCab: 3.4, cabZ: -0.24 }
];

const TREE_SLOTS_PER_SIDE = 12;
const TREE_SPACING = 11.5;
const TREE_MIN_Z = -18;
const TREE_CANOPY_COLORS = [0x1d3b27, 0x2d5a36, 0x1b4332, 0x3b6e3c];

const BLD_COUNT = 36;
const BLD_MIN_Z = -12;
const BLD_SPAN_Z = 272;
const OSM_BUILDING_LIMIT = 450;
const BUILDING_REAR_M = 18;
const BUILDING_AHEAD_MARGIN_M = 42;
const BUILDING_QUEUE_MS = 350;
const BUILDING_TRANSITION_SECONDS = 0.75;
const BUILDING_ENTRY_SECONDS = 1.05;
const BLD_SHOP_COLORS = [0x334155, 0x475569, 0x57534e, 0x3f3f46, 0x1e3a5f, 0x4c1d95];
const BLD_HOUSE_COLORS = [0x64748b, 0x78716c, 0x4b5563, 0x374151, 0x52525b, 0x292524];

const COAST_RAIL_COUNT = 44;
const COAST_RAIL_SPACING = 3.5;
const COAST_RAIL_MIN_Z = -20;
const FAR_HILL_COUNT = 16;
const FAR_HILL_SPACING = 11.0;
const FAR_HILL_MIN_Z = -28;
const FAR_LIGHT_COUNT = 34;
const FAR_LIGHT_SPACING = 5.0;
const FAR_LIGHT_MIN_Z = -28;

const RAIN_COUNT = 190;
const SNOW_COUNT = 180;

const MANUAL_PREVIEW_SPEED_MPS = 12.0;

const DRIVE_HOLD_MS = 1000;
const PARK_HOLD_MS = 3000;
const GPS_STALE_MS = 5000;
const MAX_GPS_ACCURACY_M = 30;
const MAX_DPR = 1.5;
const TARGET_FPS = 45;
const FRAME_INTERVAL_MS = 1000 / TARGET_FPS;
const MAX_CORRECTION_MPS = 3;
const HEADING_MIN_KMH = 6;
const RELIABLE_HEADING_MIN_KMH = 3;
const RELIABLE_HEADING_MAX_ERROR_DEG = 25;
const GPS_COAST_SEC = 2;
const ROUTE_UPDATE_MS = 180;
const ROAD_SWITCH_MARGIN_M = 3;
const ROAD_SWITCH_HEADING_DEG = 45;
const ROAD_SWITCH_FIXES = 3;
const ROAD_LINK_GAP_M = 2.5;
const ROAD_LINK_LOOK_AHEAD_M = 8;
const ROAD_JOIN_SAMPLES = 12;
const FP_IDLE_MS = 3500;
const DOCK_IDLE_MS = 3000;

const OSM_MATCH_MAX_DIST_M = 30.0;
const GPS_ZERO_KMH_THRESHOLD = 1.5;
const OSM_PARKED_MAX_CARS = 152;
const OSM_TRAFFIC_MAX_CARS = 32;
const OSM_GREEN_MAX_TREES = 320;
const OSM_NEUTRAL_CAR_COLORS = [
  0xe2e8f0, 0xcbd5e1, 0x94a3b8, 0x64748b, 0x475569, 0x334155,
  0x1e293b, 0x1e3a5f, 0x7f1d1d, 0x3f4f3e, 0x78716c, 0xa8a29e
];
const MAX_STEER_RAD = 0.52;

const WHEEL_CORNERS = ['FL', 'FR', 'RL', 'RR'];
const WHEEL_EXCLUDE_RE =
  /\b(brake|caliper|kalyper|pad|fren|disc|rotor|fender|bumper|chassis|underbody|floor|hood|bonnet|roof|trunk|tailgate|door|glass|window|windshield|lamp|light|headlight|taillight|drl|mirror|exhaust|muffler|pipe|plate|grill|grille|spoiler|wing|antenna|wiper|seat|dash|steering|steer|interior|pedal|console|suspension|strut|spring|shock|wishbone|control\s+arm|liner|arch|mudflap|panel|skirt|diffuser|seal|gasket)\b/i;
const WHEEL_NAME_RE =
  /\b(rims?|tires?|tyres?|wheels?|alloys?|hubs?|hubcaps?|lugs?|bolts?|nuts?|spokes?|jants?|teker|tekerlek|lastik|pneu|rodas?|ruedas?|felge|felgen)\b/i;
const WHEEL_MERGED_RE =
  /\b(rims?|tires?|tyres?|wheels?|alloys?|rubber|kaucuk|jants?|teker|tekerlek|lastik|pneu|rodas?|ruedas?|felge|felgen)\b/i;

function readUiPref(key, allowed, fallback) {
  try {
    if (window.AndroidBridge && typeof window.AndroidBridge.getUiPref === 'function') {
      const nv = window.AndroidBridge.getUiPref(key, '');
      if (nv && (!allowed || allowed.includes(nv))) return nv;
    }
  } catch (_) {}
  try {
    const lv = localStorage.getItem('polo_' + key);
    if (lv && (!allowed || allowed.includes(lv))) return lv;
  } catch (_) {}
  return fallback;
}

function writeUiPref(key, val) {
  const str = String(val);
  try {
    if (window.AndroidBridge && typeof window.AndroidBridge.saveUiPref === 'function') {
      window.AndroidBridge.saveUiPref(key, str);
    }
  } catch (_) {}
  try {
    localStorage.setItem('polo_' + key, str);
  } catch (_) {}
}

let activeTab = 'car';
let controlMode = 'auto';
let effectiveGear = 'park';
let themeMode = readUiPref('theme_mode', ['auto', 'dark', 'light'], 'auto');
let carDarkMode = null;
const systemDarkQuery = window.matchMedia('(prefers-color-scheme: dark)');

let coastOverride = 'auto';
let coastSideOverride = 'auto';
let coastActive = false;
let coastSpot = '';
let coastRegion = 'Boğaz';
let coastSide = -1;
let coastDistM = -1;

let weatherOverride = 'auto';
let wxData = null;

let xmasMode = readUiPref('xmas_mode', ['off', 'on', 'snow'], 'off');
let roadMode = readUiPref('road_mode', ['auto', 'osm', 'classic'], 'auto');
let hudHidden = readUiPref('hud_hidden', ['0', '1'], '0') === '1';

let gpsKmh = 0;
let gpsHasFix = false;
let gpsPermState = 'unknown';
let gpsLastUpdateMs = 0;
let gearPendingSince = null;

let gpsLat = null;
let gpsLon = null;
let gpsHeadingDeg = 0;
let smoothedHeadingDeg = 0;
let hasGpsHeading = false;
let currentSteerRad = 0;
let osmData = null;
let matchedRoadName = '';
let namedRoadFix = null;
let matchedHighway = null;
let matchedMaxSpeed = 0;
let driveCamStyle = readUiPref('drive_cam_style', CAM_MODE_ORDER, 'follow');

let prevCarSpeedMps = 0;
let smoothCarAccelMps2 = 0;
let isCarBraking = false;
let brakingUntil = 0;
let carSprungGroup = null;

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

function safeMod1(v) {
  return ((v % 1) + 1) % 1;
}

function normalizeDeg(deg) {
  const r = deg % 360;
  return r < 0 ? r + 360 : r;
}

function shortestAngleDiffDeg(a, b) {
  let diff = (a - b + 540) % 360 - 180;
  if (diff < -180) diff += 360;
  return diff;
}

function normalizeName(str) {
  return (str || '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([a-zA-Z])(\d)/g, '$1 $2')
    .replace(/(\d)([a-zA-Z])/g, '$1 $2')
    .replace(/[_\-./#]+/g, ' ')
    .toLowerCase();
}

function mapWmoToCondition(code) {
  if (code === 45 || code === 48) return 'fog';
  if (code === 95 || code === 96 || code === 99) return 'storm';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if (code === 2 || code === 3) return 'cloudy';
  return 'clear';
}

function getEffectiveCoastRegion() {
  if (coastOverride === 'city') return null;
  if (coastOverride !== 'auto') return coastOverride;
  return coastActive ? (coastRegion || 'Boğaz') : null;
}

function isCoastEffective() {
  return getEffectiveCoastRegion() !== null;
}

function getEffectiveCoastSide() {
  if (coastSideOverride === 'right') return -1;
  if (coastSideOverride === 'left') return 1;
  return coastSide === 1 ? 1 : -1;
}

function regionHasOppositeShore(region) {
  return region === 'Boğaz' || region === 'Haliç';
}

function getEffectiveWeather() {
  if (weatherOverride !== 'auto') return weatherOverride;
  if (wxData && Number.isFinite(wxData.code)) return mapWmoToCondition(wxData.code);
  return 'clear';
}

function isXmasActive() {
  return xmasMode !== 'off';
}

function isXmasSnowForced() {
  return xmasMode === 'snow';
}

function getXmasCountdownText() {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(2027, 0, 1);
  const days = Math.round((target - today) / 86400000);
  if (days > 0 && days <= 365) return `2027'ye ${days} gün`;
  if (days <= 0 && days >= -15) return 'Mutlu Yıllar 2027';
  return 'Yılbaşı Modu';
}

function isOsmRoadEffective() {
  if (!acceptedPose || roadMode === 'classic' || !osmRoadMesh || !osmData) return false;
  const lat = gpsLat ?? osmTargetLat;
  const lon = gpsLon ?? osmTargetLon;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return true;
  return !isGpsRelocation({ lat, lon }, osmData, 390);
}

function showParkedOsm() {
  return effectiveGear === 'park' &&
    (roadMode === 'osm' || acceptedPose?.mock === true) && isOsmRoadEffective();
}

function isDarkEffective() {
  if (themeMode === 'dark') return true;
  if (themeMode === 'light') return false;
  if (carDarkMode !== null) return carDarkMode;
  return systemDarkQuery.matches;
}

/* =========================
   1. SEKME YÖNETİMİ
========================= */
const dockButtons = document.querySelectorAll('.dock-btn');
const bottomDock = document.getElementById('bottom-dock');
let dockIdleTimer;

const dockToggle = document.getElementById('dock-toggle');
function setDockOpen(open) {
  clearTimeout(dockIdleTimer);
  bottomDock.classList.toggle('is-idle', !open);
  document.body.classList.toggle('dock-idle', !open);
  bottomDock.inert = !open;
  dockToggle.textContent = open ? '⌄' : '⌃';
  dockToggle.setAttribute('aria-expanded', String(open));
  dockToggle.setAttribute('aria-label', open ? 'Menüyü gizle' : 'Menüyü aç');
  if (open) dockIdleTimer = setTimeout(() => setDockOpen(false), DOCK_IDLE_MS);
}
dockToggle.addEventListener('click', () => setDockOpen(bottomDock.classList.contains('is-idle')));
bottomDock.addEventListener('pointerdown', () => setDockOpen(true));
setDockOpen(true);
const views = {
  car: document.getElementById('view-car'),
  fireplace: document.getElementById('view-fireplace'),
  fart: document.getElementById('view-fart')
};

function switchTab(tab) {
  if (!bottomDock.classList.contains("is-idle")) setDockOpen(true);
  if (tab === activeTab) return;
  if (simulation && tab !== 'car') switchSimulation(false);
  activeTab = tab;

  dockButtons.forEach((btn) => btn.classList.toggle('active', btn.dataset.tab === tab));
  Object.entries(views).forEach(([key, el]) => el.classList.toggle('active', key === tab));

  if (tab === 'car') {
    onCarResize();
    startCarLoop();
  } else {
    if (danceMode) setDanceMode(false, true);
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
const btnDance = document.getElementById('btn-dance');
const danceAudio = document.getElementById('dance-audio');
const btnTheme = document.getElementById('btn-theme');

let envBadgeEl = null;
let coastGroupButtons = [];
let coastSideButtons = [];
let weatherGroupButtons = [];
let xmasGroupButtons = [];
let roadModeButtons = [];

let renderer, scene, camera, controls;
let rafId = null;
let lastTime = 0;

let doorsOpen = false;
let trunkOpen = false;
let danceMode = false;
let danceClockSec = 0;
let danceLightPhase = -1;
let danceAudioWarned = false;
let modelLoaded = false;

let nightEnvTarget = null;
let dayEnvTarget = null;

let hemiLight, keyLight, rimLight, sideFillLight;
let headlightBeam = null;

let parkGroup, parkFloorMat, parkRingMat;
let roadGroup, shoulderMat, roadMat, roadTex = null, laneDashMat, outerLineMat;
let leftShoulderMesh = null;
let rightShoulderMesh = null;
const laneDashes = [];

const lampPairs = [];
const lampNightGroups = [];
let lampPoleMat, lampHeadMat, lampBulbMat;

const trafficCars = [];
const trafficBodyInsts = [];
const trafficCabInsts = [];
const trafficWheelInsts = [];
let trafficTailInst = null;
let trafficHeadInst = null;
let trafficTailMat = null;
let trafficHeadMat = null;

const treeItems = [];
let treeTrunkInst = null;
let treeTrunkMat = null;
const treeCanopyInsts = [];
const treeCanopyMats = [];

const buildingItems = [];
let buildingInst = null;
let buildingMat = null;
let shopGlowInst = null;
let shopGlowMat = null;
let spawnCounter = 1;

let coastGroup = null;
let promMesh = null;
let seawallMesh = null;
let railBarMesh = null;
let seaMesh = null;
let seaTex = null;
let seaMat = null;
let promenadeMat = null;
let seawallMat = null;
let railMat = null;
let coastRailInst = null;
const coastRailZs = [];
let farShoreGroup = null;
let farHillInst = null;
let farHillMat = null;
const farHills = [];
let farLightInst = null;
let farLightMat = null;
const farLights = [];

let rainLines = null;
let rainMat = null;
let rainPosAttr = null;
let rainDrops = [];
let snowPoints = null;
let snowMat = null;
let snowPosAttr = null;
let snowFlakes = [];
let baseBgColor = new THREE.Color(0x080b10);
let baseHemiIntensity = 0.42;
let lightningFlash = 0;
let nextLightningIn = 8.5;
let animClockSec = 0;

let xmasParkGroup = null;
let xmasCarGroup = null;
let xmasFireworks = null;
let xmasFwPosAttr = null;
let xmasFwColAttr = null;
const xmasFwBursts = [];
const xmasLampGroups = [];
let xmasTreeLights = null;
let xmasTreeLightPosAttr = null;
let xmasTreeLightColAttr = null;
const xmasTwinkleMats = [];
const xmasPaletteColors = [0xef4444, 0xfbbf24, 0x22c55e];
const xmasShopGold = new THREE.Color(0xffc857);
const xmasShopRed = new THREE.Color(0xff3b3b);
const xmasParkGlowColor = new THREE.Color();

let osmGroup = null;
let osmRotGroup = null;
let osmWorldGroup = null;
let osmGroundMesh = null;
let osmGroundMat = null;
let osmPaverTex = null;
let osmSidewalkMat = null;
let osmSidewalkMesh = null;
let osmAsphaltTex = null;
let osmRoadMesh = null;
let osmRoadMat = null;
let osmEdgeMesh = null;
let osmEdgeMat = null;
let osmCenterMesh = null;
let osmCenterMat = null;
let osmLaneDashMesh = null;
let osmLaneDashMat = null;
let osmArrowMesh = null;
let osmArrowMat = null;

let osmForestTex = null;
let osmGrassTex = null;
let osmPitchTex = null;
let osmForestMat = null;
let osmGrassMat = null;
let osmPitchMat = null;
let osmGreenForestMesh = null;
let osmGreenGrassMesh = null;
let osmGreenPitchMesh = null;
let osmGreenPolys = [];
let osmRoundaboutIslands = [];
let osmPlacedCrossings = [];
let osmSignalPoints = [];
let osmSignalLastPhaseKey = '';

let osmSeaTex = null;
let osmSeaMat = null;
let osmCoastMesh = null;
let osmCoastFallbackGroup = null;
let osmSeaFallbackMesh = null;
let osmSeawallFallbackMesh = null;
let osmSeaSegs = [];

let osmBldDiffuseTex = null;
let osmBldEmissiveTex = null;
let osmBldMat = null;
let osmBldMats = [];
let osmBldTexList = [];
let osmBuildingStream = null;
let osmBuildingCells = new Map();
let osmParsedBlds = [];

let skyGroup = null;
let skyDomeMesh = null;
let skyColAttr = null;
let skyBaseDirs = null;
let starPoints = null;
let starMat = null;
let starColAttr = null;
let starMeta = [];
let moonGroup = null;
let moonDiscMat = null;
let moonHaloMat = null;
let moonLight = null;
let sunGroup = null;
let sunDiscMat = null;
let sunHaloMat = null;
let cloudDomeA = null;
let cloudDomeB = null;
let cloudMatA = null;
let cloudMatB = null;
const skyState = {
  initialized: false,
  zenith: new THREE.Color(0x081126),
  mid: new THREE.Color(0x102042),
  horizon: new THREE.Color(0x1d355e),
  fogCol: new THREE.Color(0x162847),
  fogNear: 42,
  fogFar: 155,
  hemiInt: 0.5,
  keyInt: 1.15,
  keyCol: new THREE.Color(0xffffff),
  moonInt: 0.45,
  starOp: 0.9,
  moonOp: 0.95,
  sunOp: 0.0,
  cloudOpA: 0.25,
  cloudOpB: 0.16,
  cloudCol: new THREE.Color(0xdbeafe)
};

let osmLampPoleGeo = null;
let osmLampBulbGeo = null;
let osmLampGlowGeo = null;
let osmLampPoleMat = null;
let osmLampBulbMat = null;
let osmLampGlowMat = null;
let osmLampPoleInst = null;
let osmLampBulbInst = null;
let osmLampGlowInst = null;

let osmTreeTrunkGeo = null;
let osmTreeCrownGeos = [];
let osmTreeTrunkMat = null;
let osmTreeCrownMats = [];
let osmTreeTrunkInst = null;
let osmTreeCrownInsts = [];

let osmCarBoxGeo = null;
let osmCarWheelGeo = null;
let osmCarWheelMat = null;
let osmCarBodyMat = null;
let osmCarCabMat = null;
let osmCarSnowMat = null;
let osmTrafficTailMat = null;
let osmTrafficHeadMat = null;
let osmParkedBodyInsts = [];
let osmParkedCabInsts = [];
let osmParkedSnowInsts = [];
let osmParkedWheelInst = null;
let osmTrafficBodyInsts = [];
let osmTrafficCabInsts = [];
let osmTrafficSnowInsts = [];
let osmTrafficWheelInst = null;
let osmTrafficTailInst = null;
let osmTrafficHeadInst = null;
const osmTrafficCars = [];
let sculptedCarCache = null;
let sculptedWheelGeoCache = null;

let bosphorusBridgeClassic = null;
let bosphorusBridgeOsm = null;
let bridgeSteelMat = null;
let bridgeCableMat = null;
let bridgeLightMat = null;
const bridgeNightLights = [];

let carSnowGroup = null;
let carSnowMat = null;
const trafficSnowInsts = [];

let osmRoundaboutXmasGroup = null;
let osmXmasTreeSharedGeos = null;
let osmXmasTreeSharedMats = null;

let osmSignalPoleGeo = null;
let osmSignalArmGeo = null;
let osmSignalBoxGeo = null;
let osmSignalLensGeo = null;
let osmSignalPoleMat = null;
let osmSignalBoxMat = null;
let osmSignalRedMat = null;
let osmSignalAmberMat = null;
let osmSignalGreenMat = null;
let osmSignalPoleInst = null;
let osmSignalArmInst = null;
let osmSignalBoxInst = null;
let osmSignalRedInst = null;
let osmSignalAmberInst = null;
let osmSignalGreenInst = null;

let teslaLaneMesh = null;
let teslaLaneMat = null;

let osmRouteData = null;
let osmRouteMesh = null;
let osmRouteMat = null;
let osmRoutePtsEN = [];
let routeRibbonDistances = [];
let ribbonWindow = null;
let routeTracker = null;
let routeRequestId = 0;
let pendingRouteRequest = null;
let placeRequestId = 0;
let routeFetch, placeFetch;
let osmRouteLastIdx = 0;
let osmRouteLastReqMs = 0;
let lastAutoRerouteMs = -Infinity;

let osmIntersections = [];
let osmAnchorLat = NaN;
let osmAnchorLon = NaN;
let osmCosLat = 1.0;
let osmWays = [];
let osmSegments = [];
const osmSegmentCells = new Map();
const osmExitCells = new Map();
let roadJoin = null;
let acceptedPose = null;
let outlierPose = null;
let roadTrack = null;
let roadCandidate = null;
let osmTravelM = 0;
let routeUpdatedAt = -Infinity;
let hostRenderPaused = false;
let carContextLost = false;
let osmSimE = 0;
let osmSimN = 0;
let osmSimY = 0;
let osmSimHeadingDeg = 0;
let osmHasSimPose = false;
let osmMatchedWayIdx = -1;
let osmMatchedTravelSign = 1;

let speedLimitPillEl = null;
let navHudEl = null;
let btnCamModeEl = null;
let btnNavOpenEl = null;
let navModalEl = null;
let btnHudToggleEl = null;
let camSwitchButtons = [];

let shadowMat;
let headlightDriveGroup, headlightParkGroup, headlightLensGlowGroup;
let leftLensSprite = null, rightLensSprite = null;
let taillightGlowMesh;

const carPaintMaterials = new Set();
let barbiePreset;
const carPaintCache = new Map();
const drlMaterials = new Set();
const tailMaterials = new Set();
const plateMaterials = new Set();
const doorPivots = [];
const wheelPivots = [];
let wheelbaseM = 2.55;
let trunkPivot = null;

let camTargetPos = null;
let followReturnAt = Infinity;
let orbitGestureActive = false;
let sceneHeadingDeg = null;
const followOffset = new THREE.Vector3();
const followOrbit = new THREE.Spherical();
const followRestOrbit = new THREE.Spherical();
let camTargetLook = null;

const tmpDummy = new THREE.Object3D();
const tmpColor = new THREE.Color();

function updateEnvBadge() {
  if (!envBadgeEl) return;
  const effRegion = getEffectiveCoastRegion();
  const coastOn = effRegion !== null;
  const effSide = getEffectiveCoastSide();
  const weather = getEffectiveWeather();
  const parts = [];

  if (isXmasActive()) {
    parts.push(`🎄 ${getXmasCountdownText()}`);
  }
  if (isOsmRoadEffective()) {
    parts.push(matchedRoadName || 'OSM Sokak');
  } else if (simulation) {
    parts.push('Simülasyon için yol verisi bekleniyor');
  } else if (roadMode !== 'classic' && (effectiveGear === 'drive' || roadMode === 'osm' || acceptedPose?.mock)) {
    if (osmRoadState === 'unavailable') parts.push('OSM bağlantısı bekleniyor');
    else if (osmRoadState === 'loading') parts.push('OSM yolu ve binalar yükleniyor');
    else parts.push('OSM konum verisi bekleniyor');
  } else if (coastOn) {
    const showSpot = coastOverride === 'auto' && coastActive && coastSpot;
    const baseText = showSpot ? `${effRegion} • ${coastSpot}` : effRegion;
    parts.push(effSide === 1 ? `← ${baseText}` : `${baseText} →`);
  } else {
    parts.push(matchedRoadName ? matchedRoadName : 'Şehir Sürüşü');
  }

  const icons = { clear: '☀️', cloudy: '☁️', fog: '🌫️', rain: '🌧️', snow: '❄️', storm: '⛈️' };
  const temp = Number.isFinite(wxData?.tempC) ? Math.round(wxData.tempC) + '° ' : '—° ';
  document.getElementById('weather-chip').textContent =
    (icons[weather] || '☀️') + ' ' + temp + (WEATHER_LABELS[weather] || 'Açık');

  envBadgeEl.textContent = parts.join('  •  ');
  envBadgeEl.classList.remove('hidden');
  envBadgeEl.classList.toggle('is-coast', coastOn && !isOsmRoadEffective());
  envBadgeEl.classList.toggle('is-xmas', isXmasActive());
}

function applyHudHiddenState() {
  if (views.car) {
    views.car.classList.toggle('hud-hidden', hudHidden);
  }
  if (btnHudToggleEl) {
    btnHudToggleEl.classList.toggle('is-hidden-mode', hudHidden);
    btnHudToggleEl.setAttribute('aria-pressed', hudHidden ? 'true' : 'false');
    btnHudToggleEl.title = hudHidden ? 'HUD Aç' : 'HUD Gizle';
  }
  if (hudHidden) {
    if (configModal) configModal.classList.add('hidden');
    if (navModalEl) navModalEl.classList.add('hidden');
  }
  if (speedHud) {
    speedHud.classList.toggle('hidden', !(effectiveGear === 'drive' || hudHidden));
  }
  updateSpeedLimitHud();
  updateEnvBadge();
}

function setHudHidden(next, silent = false) {
  hudHidden = Boolean(next);
  writeUiPref('hud_hidden', hudHidden ? '1' : '0');
  applyHudHiddenState();
  if (!silent) {
    showToast(hudHidden ? 'Kontrol menüsü gizlendi' : 'Kontrol menüsü açıldı', 1400);
  }
}

function updateCamButtonsUI() {
  const label = CAM_MODE_LABELS[driveCamStyle] || 'Takip';
  if (btnCamModeEl) btnCamModeEl.textContent = `Kamera: ${label}`;
  camSwitchButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.cam === driveCamStyle);
  });
}

function getActiveCameraPreset() {
  return VIEW_PRESETS[driveCamStyle] || VIEW_PRESETS.drive;
}

function setCameraStyle(style, save = true) {
  if (!CAM_MODE_ORDER.includes(style)) return;
  driveCamStyle = style;
  followReturnAt = Infinity;
  if (save) writeUiPref('drive_cam_style', style);
  updateCamButtonsUI();
  if (camera && controls) {
    const preset = VIEW_PRESETS[style] || VIEW_PRESETS.drive;
    camTargetPos = new THREE.Vector3(...preset.pos);
    camTargetLook = new THREE.Vector3(...preset.look);
  }
}

window.__onUiPrefsSync = (prefsObj) => {
  if (!prefsObj || typeof prefsObj !== 'object') return;
  let needTheme = false;
  if (typeof prefsObj.xmas_mode === 'string' && ['off', 'on', 'snow'].includes(prefsObj.xmas_mode) && prefsObj.xmas_mode !== xmasMode) {
    xmasMode = prefsObj.xmas_mode;
    xmasGroupButtons.forEach((b) => b.classList.toggle('active', b.dataset.envXmas === xmasMode));
    syncXmasVisibility();
    needTheme = true;
  }
  if (!simulation && typeof prefsObj.road_mode === 'string' && ['auto', 'osm', 'classic'].includes(prefsObj.road_mode) && prefsObj.road_mode !== roadMode) {
    roadMode = prefsObj.road_mode;
    roadModeButtons.forEach((b) => b.classList.toggle('active', b.dataset.envRoad === roadMode));
    syncRoadVisibility();
    needTheme = true;
  }
  if (typeof prefsObj.theme_mode === 'string' && ['auto', 'dark', 'light'].includes(prefsObj.theme_mode) && prefsObj.theme_mode !== themeMode) {
    themeMode = prefsObj.theme_mode;
    needTheme = true;
  }
  if (controlMode !== 'auto' && typeof prefsObj.drive_cam_style === 'string' && CAM_MODE_ORDER.includes(prefsObj.drive_cam_style) && prefsObj.drive_cam_style !== driveCamStyle) {
    setCameraStyle(prefsObj.drive_cam_style, false);
  }
  if (typeof prefsObj.hud_hidden === 'string') {
    const nh = prefsObj.hud_hidden === '1';
    if (nh !== hudHidden) {
      hudHidden = nh;
      applyHudHiddenState();
    }
  }
  if (needTheme && scene) applyTheme();
  updateEnvBadge();
};

function buildEnvUI() {
  const styleId = 'polo-env-style';
  if (!document.getElementById(styleId)) {
    const st = document.createElement('style');
    st.id = styleId;
    st.textContent = `
      .env-badge {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-height: 32px;
        margin-top: 0;
        padding: 6px 13px;
        border-radius: 11px;
        font-size: 12px;
        font-weight: 700;
        letter-spacing: 0.01em;
        color: #f1f5f9;
        background: rgba(16, 20, 29, 0.82);
        border: 1px solid rgba(255, 255, 255, 0.16);
        backdrop-filter: blur(16px);
        -webkit-backdrop-filter: blur(16px);
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.24);
        cursor: pointer;
        user-select: none;
        white-space: nowrap;
        width: fit-content;
        max-width: 52vw;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .env-badge.is-coast {
        border-color: rgba(56, 189, 248, 0.55);
        color: #e0f2fe;
        background: rgba(7, 29, 48, 0.78);
      }
      .env-badge.is-xmas {
        border-color: rgba(251, 191, 36, 0.62);
      }
      .theme-light .env-badge {
        color: #0f172a;
        background: rgba(248, 250, 252, 0.82);
        border-color: rgba(15, 23, 42, 0.16);
      }
      .theme-light .env-badge.is-coast {
        color: #0c4a6e;
        background: rgba(224, 242, 254, 0.88);
        border-color: rgba(2, 132, 199, 0.42);
      }
      .env-badge.hidden {
        display: none !important;
      }
      .env-config-section {
        margin-top: 14px;
        padding-top: 12px;
        border-top: 1px solid rgba(148, 163, 184, 0.22);
      }
      .env-config-title {
        font-size: 12px;
        font-weight: 700;
        opacity: 0.82;
        margin: 0 0 8px 0;
        letter-spacing: 0.02em;
      }
      .env-pill-row {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-bottom: 10px;
      }
      .env-pill-btn {
        padding: 6px 11px;
        border-radius: 10px;
        border: 1px solid rgba(148, 163, 184, 0.28);
        background: rgba(148, 163, 184, 0.12);
        color: inherit;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
      }
      .env-pill-btn.active {
        background: #2563eb;
        border-color: #3b82f6;
        color: #ffffff;
      }
      .speed-limit-sign {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 38px;
        height: 38px;
        margin-top: 0;
        flex-shrink: 0;
        border-radius: 50%;
        background: #ffffff;
        color: #0f172a;
        border: 4px solid #dc2626;
        font-size: 14px;
        font-weight: 900;
        letter-spacing: -0.4px;
        box-shadow: 0 2px 10px rgba(0, 0, 0, 0.35), 0 0 0 0 rgba(239, 68, 68, 0);
        transition: box-shadow 0.35s ease, border-color 0.35s ease;
        pointer-events: none;
      }
      .speed-limit-sign.over {
        border-color: #ef4444;
        animation: speedLimitPulse 1.5s ease-in-out infinite;
      }
      @keyframes speedLimitPulse {
        0%, 100% {
          box-shadow: 0 2px 10px rgba(0, 0, 0, 0.35), 0 0 0 2px rgba(239, 68, 68, 0.28), 0 0 8px rgba(239, 68, 68, 0.22);
        }
        50% {
          box-shadow: 0 2px 10px rgba(0, 0, 0, 0.35), 0 0 0 4px rgba(239, 68, 68, 0.72), 0 0 14px rgba(239, 68, 68, 0.45);
        }
      }
      .nav-hud {
        position: relative;
        z-index: 7;
        display: flex;
        align-items: center;
        gap: 10px;
        min-height: 42px;
        padding: 8px 13px;
        border-radius: 13px;
        background: rgba(16, 20, 29, 0.86);
        border: 1px solid rgba(255, 255, 255, 0.16);
        border-left: 3px solid #3e8eff;
        color: #f4f6f9;
        backdrop-filter: blur(18px);
        -webkit-backdrop-filter: blur(18px);
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.36);
        max-width: min(310px, 38vw);
      }
      .theme-light .nav-hud {
        background: rgba(255, 255, 255, 0.88);
        color: #0f172a;
        border-color: rgba(15, 23, 42, 0.12);
        border-left: 3px solid #2563eb;
        box-shadow: 0 6px 20px rgba(15, 23, 42, 0.12);
      }
      .nav-arrow {
        font-size: 22px;
        font-weight: 900;
        color: #3e8eff;
        min-width: 26px;
        text-align: center;
      }
      .nav-text-col {
        display: flex;
        flex-direction: column;
        min-width: 0;
      }
      .nav-step-main {
        font-size: 13px;
        font-weight: 700;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .nav-step-sub {
        font-size: 11px;
        opacity: 0.72;
        white-space: nowrap;
      }
      .nav-stop-btn {
        border: 1px solid rgba(239, 68, 68, 0.32);
        background: rgba(239, 68, 68, 0.16);
        color: #fca5a5;
        border-radius: 8px;
        padding: 5px 9px;
        font-size: 11px;
        font-weight: 700;
        cursor: pointer;
        flex-shrink: 0;
      }
      .theme-light .nav-stop-btn {
        color: #b91c1c;
        background: rgba(239, 68, 68, 0.12);
      }
      .nav-search-row {
        display: flex;
        gap: 8px;
        margin-bottom: 10px;
      }
      .nav-input {
        flex: 1;
        min-width: 0;
        padding: 9px 12px;
        border-radius: 10px;
        border: 1px solid var(--border);
        background: var(--surface-alt);
        color: var(--text);
        font-size: 13px;
        outline: none;
      }
      .nav-list {
        display: flex;
        flex-direction: column;
        gap: 6px;
        max-height: 36vh;
        overflow-y: auto;
        margin-bottom: 10px;
      }
      .nav-item-btn {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        width: 100%;
        text-align: left;
        padding: 9px 12px;
        border-radius: 11px;
        border: 1px solid var(--border);
        background: var(--surface-alt);
        color: var(--text);
        cursor: pointer;
        font-size: 13px;
        font-weight: 600;
      }
      .nav-item-sub {
        font-size: 11px;
        color: var(--muted);
        font-weight: 500;
      }
      .nav-fav-actions {
        display: flex;
        gap: 6px;
        flex-wrap: wrap;
        margin-bottom: 10px;
      }
    `;
    document.head.appendChild(st);
  }

  if (speedHud && !document.getElementById('speed-limit-pill')) {
    speedLimitPillEl = document.createElement('div');
    speedLimitPillEl.id = 'speed-limit-pill';
    speedLimitPillEl.className = 'speed-limit-sign hidden';
    speedHud.appendChild(speedLimitPillEl);
  }

  btnHudToggleEl = document.getElementById('btn-hud-toggle');
  if (btnHudToggleEl && !btnHudToggleEl.dataset.bound) {
    btnHudToggleEl.dataset.bound = '1';
    btnHudToggleEl.addEventListener('click', () => setHudHidden(!hudHidden));
  }

  camSwitchButtons = Array.from(document.querySelectorAll('#cam-switch .cam-btn'));
  camSwitchButtons.forEach((btn) => {
    if (!btn.dataset.bound) {
      btn.dataset.bound = '1';
      btn.addEventListener('click', () => setCameraStyle(btn.dataset.cam));
    }
  });

  if (views.car && !document.getElementById('nav-hud')) {
    navHudEl = document.createElement('div');
    navHudEl.id = 'nav-hud';
    navHudEl.className = 'nav-hud hidden';
    navHudEl.innerHTML = '<div id="nav-arrow" class="nav-arrow">↑</div><div class="nav-text-col"><div id="nav-step-main" class="nav-step-main">Rota aktif</div><div id="nav-step-sub" class="nav-step-sub"></div></div><button id="btn-nav-stop" class="nav-stop-btn" type="button">Bitir</button>';
    const topRightStack = document.getElementById('top-right-stack');
    if (topRightStack) {
      topRightStack.appendChild(navHudEl);
    } else {
      views.car.appendChild(navHudEl);
    }
    const stopBtn = document.getElementById('btn-nav-stop');
    if (stopBtn) stopBtn.addEventListener('click', () => cancelActiveRoute());
  }

  const rightPanel = document.querySelector('.panel-right');
  if (rightPanel && !document.getElementById('btn-cam-mode')) {
    btnCamModeEl = document.createElement('button');
    btnCamModeEl.id = 'btn-cam-mode';
    btnCamModeEl.className = 'chip-btn';
    btnCamModeEl.type = 'button';
    btnCamModeEl.textContent = `Kamera: ${CAM_MODE_LABELS[driveCamStyle] || 'Takip'}`;
    btnCamModeEl.addEventListener('click', () => cycleOrResetCamera());
    rightPanel.insertBefore(btnCamModeEl, rightPanel.firstChild);

    btnNavOpenEl = document.createElement('button');
    btnNavOpenEl.id = 'btn-nav-open';
    btnNavOpenEl.className = 'chip-btn';
    btnNavOpenEl.type = 'button';
    btnNavOpenEl.textContent = 'Rota / Hedef';
    btnNavOpenEl.addEventListener('click', () => openNavModal());
    rightPanel.insertBefore(btnNavOpenEl, btnCamModeEl);
  }

  buildNavModal();
  readNavStore();

  if (gpsBadge && gpsBadge.parentElement && !document.getElementById('env-badge')) {
    envBadgeEl = document.createElement('button');
    envBadgeEl.type = 'button';
    envBadgeEl.id = 'env-badge';
    envBadgeEl.className = 'env-badge';
    gpsBadge.parentElement.insertBefore(envBadgeEl, gpsBadge.parentElement.firstChild);
    envBadgeEl.addEventListener('click', () => {
      if (hudHidden) setHudHidden(false, true);
      if (configModal) configModal.classList.remove('hidden');
    });
  }

  updateCamButtonsUI();
  applyHudHiddenState();

  if (colorGrid && colorGrid.parentElement && !document.getElementById('env-config-section')) {
    const host = colorGrid.parentElement;
    host.style.maxHeight = '84vh';
    host.style.overflowY = 'auto';
    host.style.webkitOverflowScrolling = 'touch';

    const sec = document.createElement('div');
    sec.id = 'env-config-section';
    sec.className = 'env-config-section';

    const roadTitle = document.createElement('div');
    roadTitle.className = 'env-config-title';
    roadTitle.textContent = 'Yol Modu (Tesla / OSM)';
    sec.appendChild(roadTitle);

    const roadRow = document.createElement('div');
    roadRow.className = 'env-pill-row';
    roadModeButtons = ROAD_MODE_OPTIONS.map((opt) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'env-pill-btn' + (roadMode === opt.id ? ' active' : '');
      btn.textContent = opt.label;
      btn.dataset.envRoad = opt.id;
      btn.addEventListener('click', () => setRoadMode(opt.id));
      roadRow.appendChild(btn);
      return btn;
    });
    sec.appendChild(roadRow);
    const signalNote = document.createElement('small');
    signalNote.textContent = 'Trafik ışıkları simülasyondur. Gerçek ışık durumunu göstermez.';
    sec.appendChild(signalNote);

    const coastTitle = document.createElement('div');
    coastTitle.className = 'env-config-title';
    coastTitle.textContent = 'Çevre (İstanbul Sahil)';
    sec.appendChild(coastTitle);

    const coastRow = document.createElement('div');
    coastRow.className = 'env-pill-row';
    coastGroupButtons = COAST_OPTIONS.map((opt) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'env-pill-btn' + (coastOverride === opt.id ? ' active' : '');
      btn.textContent = opt.label;
      btn.dataset.envCoast = opt.id;
      btn.addEventListener('click', () => setCoastOverride(opt.id));
      coastRow.appendChild(btn);
      return btn;
    });
    sec.appendChild(coastRow);

    const sideTitle = document.createElement('div');
    sideTitle.className = 'env-config-title';
    sideTitle.textContent = 'Deniz Tarafı';
    sec.appendChild(sideTitle);

    const sideRow = document.createElement('div');
    sideRow.className = 'env-pill-row';
    coastSideButtons = COAST_SIDE_OPTIONS.map((opt) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'env-pill-btn' + (coastSideOverride === opt.id ? ' active' : '');
      btn.textContent = opt.label;
      btn.dataset.envSide = opt.id;
      btn.addEventListener('click', () => setCoastSideOverride(opt.id));
      sideRow.appendChild(btn);
      return btn;
    });
    sec.appendChild(sideRow);

    const wxTitle = document.createElement('div');
    wxTitle.className = 'env-config-title';
    wxTitle.textContent = 'Hava Durumu Teması';
    sec.appendChild(wxTitle);

    const wxRow = document.createElement('div');
    wxRow.className = 'env-pill-row';
    weatherGroupButtons = WEATHER_OPTIONS.map((opt) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'env-pill-btn' + (weatherOverride === opt.id ? ' active' : '');
      btn.textContent = opt.label;
      btn.dataset.envWeather = opt.id;
      btn.addEventListener('click', () => setWeatherOverride(opt.id));
      wxRow.appendChild(btn);
      return btn;
    });
    sec.appendChild(wxRow);

    const xmasTitle = document.createElement('div');
    xmasTitle.className = 'env-config-title';
    xmasTitle.textContent = 'Yılbaşı Teması';
    sec.appendChild(xmasTitle);

    const xmasRow = document.createElement('div');
    xmasRow.className = 'env-pill-row';
    xmasGroupButtons = XMAS_OPTIONS.map((opt) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'env-pill-btn' + (xmasMode === opt.id ? ' active' : '');
      btn.textContent = opt.label;
      btn.dataset.envXmas = opt.id;
      btn.addEventListener('click', () => setXmasMode(opt.id));
      xmasRow.appendChild(btn);
      return btn;
    });
    sec.appendChild(xmasRow);

    host.appendChild(sec);
  }

  updateEnvBadge();
}

function setRoadMode(mode) {
  if (simulation) switchSimulation(false);
  roadMode = mode;
  writeUiPref('road_mode', mode);
  roadModeButtons.forEach((b) => b.classList.toggle('active', b.dataset.envRoad === mode));
  if (mode === 'osm' && !isOsmRoadEffective()) {
    showToast(osmRoadState === 'unavailable' ? 'OSM sunucusuna şu anda erişilemiyor' : 'Bu konum için OSM verisi bekleniyor', 2200);
  }
  syncRoadVisibility();
  planVectorRoadFallback();
  applyTheme();
  updateEnvBadge();
}

function setCoastOverride(mode) {
  coastOverride = mode;
  coastGroupButtons.forEach((b) => b.classList.toggle('active', b.dataset.envCoast === mode));
  refreshRoadSceneryLayout();
  applyTheme();
  updateEnvBadge();
}

function setCoastSideOverride(mode) {
  coastSideOverride = mode;
  coastSideButtons.forEach((b) => b.classList.toggle('active', b.dataset.envSide === mode));
  refreshRoadSceneryLayout();
  updateEnvBadge();
}

function setWeatherOverride(mode) {
  weatherOverride = mode;
  weatherGroupButtons.forEach((b) => b.classList.toggle('active', b.dataset.envWeather === mode));
  applyTheme();
  updateEnvBadge();
}

function setXmasMode(mode) {
  xmasMode = mode;
  writeUiPref('xmas_mode', mode);
  xmasGroupButtons.forEach((b) => b.classList.toggle('active', b.dataset.envXmas === mode));
  syncXmasVisibility();
  applyTheme();
  updateEnvBadge();
  const msg = mode === 'off' ? 'Yılbaşı teması kapalı' : (mode === 'snow' ? 'Yılbaşı + Kar açıldı' : 'Yılbaşı teması açıldı');
  showToast(msg, 1600);
}

function updateSpeedLimitHud() {
  if (!speedLimitPillEl) return;
  const showSpeedArea = effectiveGear === 'drive' || hudHidden;
  const activeLimit = gpsHasFix && isOsmRoadEffective() && matchedHighway
    ? matchedMaxSpeed || estimatedRoadSpeed(matchedHighway) : 0;
  const show = showSpeedArea && activeLimit > 0;
  speedLimitPillEl.classList.toggle('hidden', !show);
  if (!show) {
    speedLimitPillEl.classList.remove('over');
    return;
  }
  if (speedLimitPillEl.textContent !== String(activeLimit)) speedLimitPillEl.textContent = String(activeLimit);
  speedLimitPillEl.title = matchedMaxSpeed ? "OSM hız sınırı" : "Tahmini hız sınırı";
  const isOver = exceedsSpeedLimit(gpsKmh, activeLimit, gpsHasFix);
  speedLimitPillEl.classList.toggle('over', isOver);
}

function cycleOrResetCamera() {
  if (!camera || !controls) return;
  const curPreset = getActiveCameraPreset();
  const curPos = camera.position;
  const distToPreset = Math.hypot(curPos.x - curPreset.pos[0], curPos.y - curPreset.pos[1], curPos.z - curPreset.pos[2]);
  if (distToPreset > 1.35) {
    camTargetPos = new THREE.Vector3(...curPreset.pos);
    camTargetLook = new THREE.Vector3(...curPreset.look);
    return;
  }
  const idx = CAM_MODE_ORDER.indexOf(driveCamStyle);
  const nextStyle = CAM_MODE_ORDER[(idx + 1) % CAM_MODE_ORDER.length];
  setCameraStyle(nextStyle);
}

/* =========================
   ÜCRETSİZ ROTA & FAVORİ YÖNETİMİ (OSRM + PHOTON/NOMINATIM)
========================= */
function validPlace(p) {
  return Number.isFinite(p?.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;
}

function readNavStore() {
  const stores = [];
  for (const read of [() => window.AndroidBridge?.getNavFavorites?.(), () => localStorage.getItem('polo_nav_store')]) {
    try {
      const data = JSON.parse(read());
      if (!Array.isArray(data?.favs)) continue;
      const slots = new Set();
      const favs = data.favs.filter(validPlace).filter(item => {
        if (!['home','work'].includes(item.slot)) return true;
        if (slots.has(item.slot)) return false;
        slots.add(item.slot);
        return true;
      }).map((item,i) => ({...item, id:item.id || item.slot + '-' + i}));
      stores.push({version: Number(data.version) || 0, favs,
        recents: Array.isArray(data.recents) ? data.recents.filter(validPlace) : []});
    } catch (_) {}
  }
  stores.sort((a,b) => b.version - a.version || b.favs.length - a.favs.length);
  const store = stores[0] || {version:0, favs:[], recents:[]};
  if (stores.length && (stores.length < 2 || stores[1].version !== store.version ||
      stores[1].favs.length !== store.favs.length)) persistPlaces(store);
  return store;
}

function persistPlaces(store) {
  const json = JSON.stringify(store);
  let saved = false;
  try {
    if (window.AndroidBridge?.saveNavFavorites) {
      window.AndroidBridge.saveNavFavorites(json);
      saved = true;
    }
  } catch (_) {}
  try { localStorage.setItem('polo_nav_store', json); saved = true; } catch (_) {}
  if (!saved) showToast('Kayıt saklanamadı', 2000);
  return saved;
}

function writeNavStore(store) {
  store.version = Math.max(Date.now(), store.version + 1);
  return persistPlaces(store);
}

function placeAction(label, action, danger = false) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'env-pill-btn' + (danger ? ' delete-place' : '');
  button.textContent = label;
  button.addEventListener('click', action);
  return button;
}

function placeRow(parent, button, place, saved) {
  const row = document.createElement('div');
  row.className = 'place-row';
  row.append(button);
  if (saved) {
    const remove = placeAction('✕', () => {
      const question = document.createElement('small');
      question.textContent = place.name + ' kaydı silinsin mi?';
      row.replaceChildren(question, placeAction('İptal', renderNavLists), placeAction('Sil', () => {
        const store = readNavStore();
        store.favs = store.favs.filter(item => item.id !== place.id);
        store.recents = store.recents.filter(item => item.lat !== place.lat || item.lon !== place.lon);
        if (writeNavStore(store)) renderNavLists();
      }, true));
    }, true);
    remove.setAttribute('aria-label', place.name + ' kaydını sil');
    row.append(remove);
  } else {
    row.append(placeAction('☆', () => saveNavSlot('fav', place.name || 'Favori', place.lat, place.lon)));
  }
  parent.append(row);
}

function saveNavSlot(slotKey, label, lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    showToast('Önce geçerli bir GPS konumu veya hedef seçin', 2000);
    return;
  }
  const store = readNavStore();
  const single = slotKey === 'home' || slotKey === 'work';
  if (single) store.favs = store.favs.filter(f => f.slot !== slotKey);
  const id = single ? slotKey : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
  store.favs.unshift({ id, slot: slotKey, name: label, lat, lon });
  if (!writeNavStore(store)) return;
  renderNavLists();
  showToast(`${label} kaydedildi`, 1500);
}

function recordRecentDest(name, lat, lon) {
  const store = readNavStore();
  store.recents = store.recents.filter((r) => Math.hypot(r.lat - lat, r.lon - lon) > 0.0004);
  store.recents.unshift({ name, lat, lon });
  if (store.recents.length > 5) store.recents.length = 5;
  writeNavStore(store);
}

function buildNavModal() {
  if (!views.car || document.getElementById('nav-modal')) return;
  navModalEl = document.createElement('div');
  navModalEl.id = 'nav-modal';
  navModalEl.className = 'modal-backdrop hidden';
  navModalEl.setAttribute('role', 'dialog');
  navModalEl.setAttribute('aria-modal', 'true');
  navModalEl.innerHTML = `
    <div class="config-card" style="max-height:86vh;overflow-y:auto;">
      <div class="config-header">
        <div>
          <div class="config-title">Rota ve Hedef</div>
          <div class="config-subtitle">© OpenStreetMap katkıcıları · OpenMapTiles · OSRM</div>
        </div>
        <button id="btn-nav-close" class="icon-close-btn" type="button" aria-label="Kapat">×</button>
      </div>
      <div class="nav-search-row">
        <input id="nav-search-input" class="nav-input" type="text" placeholder="Yer, cadde veya semt ara..." />
        <button id="btn-nav-search" class="env-pill-btn active" type="button">Ara</button>
      </div>
      <div class="nav-fav-actions">
        <button id="btn-save-home" class="env-pill-btn" type="button">Mevcut Konum = Ev</button>
        <button id="btn-save-work" class="env-pill-btn" type="button">Mevcut Konum = İş</button>
        <button id="btn-save-fav" class="env-pill-btn" type="button">☆ Konumu kaydet</button>
        <button id="btn-nav-clear" class="env-pill-btn hidden" type="button">Rotayı Bitir</button>
      </div>
      <div id="nav-results-wrap" class="nav-list hidden"></div>
      <div class="env-config-title">Favoriler ve Son Hedefler</div>
      <div id="nav-saved-list" class="nav-list"></div>
    </div>
  `;
  views.car.appendChild(navModalEl);

  navModalEl.addEventListener('click', (e) => { if (e.target === navModalEl) navModalEl.classList.add('hidden'); });
  document.getElementById('btn-nav-close').addEventListener('click', () => navModalEl.classList.add('hidden'));
  document.getElementById('btn-nav-search').addEventListener('click', () => triggerPlaceSearch());
  document.getElementById('nav-search-input').addEventListener('input', () => {
    placeRequestId++;
    placeFetch?.abort();
  });
  document.getElementById('nav-search-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') triggerPlaceSearch();
  });
  document.getElementById('btn-save-fav').addEventListener('click', () => {
    const name = matchedRoadName || 'Favori';
    saveNavSlot('fav', name, gpsLat, gpsLon);
  });
  document.getElementById('btn-save-home').addEventListener('click', () => saveNavSlot('home', 'Ev', gpsLat, gpsLon));
  document.getElementById('btn-save-work').addEventListener('click', () => saveNavSlot('work', 'İş', gpsLat, gpsLon));
  document.getElementById('btn-nav-clear').addEventListener('click', () => {
    cancelActiveRoute();
    navModalEl.classList.add('hidden');
  });
}

function renderNavLists() {
  const host = document.getElementById('nav-saved-list');
  const clearBtn = document.getElementById('btn-nav-clear');
  if (clearBtn) clearBtn.classList.toggle('hidden', !osmRouteData && pendingRouteRequest === null);
  if (!host) return;
  const store = readNavStore();
  host.textContent = '';

  const items = [];
  store.favs.forEach(f => items.push({ ...f, saved:true, tag: f.lat.toFixed(5) + ', ' + f.lon.toFixed(5) }));
  store.recents.forEach((r) => items.push({ ...r, tag: 'Son' }));

  if (!items.length) {
    const empty = document.createElement('div');
    empty.className = 'nav-item-sub';
    empty.textContent = 'Henüz kayıtlı favori yok. Yukarıdan yer arayın veya konumunuzu Ev/İş kaydedin.';
    host.appendChild(empty);
    return;
  }

  items.forEach((it) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'nav-item-btn';
    const nameSpan = document.createElement('span');
    nameSpan.textContent = String(it.name || 'Hedef');
    const tagSpan = document.createElement('span');
    tagSpan.className = 'nav-item-sub';
    tagSpan.textContent = String(it.tag || '');
    btn.appendChild(nameSpan);
    btn.appendChild(tagSpan);
    btn.addEventListener('click', () => startRouteTo(it.lat, it.lon, it.name));
    placeRow(host, btn, it, it.saved);
  });
}

function openNavModal() {
  if (!navModalEl) buildNavModal();
  renderNavLists();
  if (navModalEl) navModalEl.classList.remove('hidden');
}

function triggerPlaceSearch() {
  const inp = document.getElementById('nav-search-input');
  const q = inp ? inp.value.trim() : '';
  if (q.length < 2) {
    showToast('En az 2 karakter girin', 1600);
    return;
  }
  const resWrap = document.getElementById('nav-results-wrap');
  if (resWrap) {
    resWrap.classList.remove('hidden');
    resWrap.textContent = '';
    const loadingEl = document.createElement('div');
    loadingEl.className = 'nav-item-sub';
    loadingEl.textContent = 'Aranıyor...';
    resWrap.appendChild(loadingEl);
  }
  const requestId = ++placeRequestId;
  placeFetch?.abort();
  if (window.AndroidBridge && typeof window.AndroidBridge.searchPlaces === 'function') {
    window.AndroidBridge.searchPlaces(q, requestId);
    return;
  }
  placeFetch = new AbortController();
  const bias = gpsLat !== null && gpsLon !== null ? `&lat=${gpsLat.toFixed(4)}&lon=${gpsLon.toFixed(4)}` : '';
  fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6${bias}`, { signal: placeFetch.signal })
    .then((r) => r.json())
    .then((root) => {
      const feats = Array.isArray(root?.features) ? root.features : [];
      const mapped = feats.map((f) => ({
        name: f?.properties?.name || f?.properties?.street || f?.properties?.city || q,
        sub: f?.properties?.city || f?.properties?.country || '',
        lat: f?.geometry?.coordinates?.[1],
        lon: f?.geometry?.coordinates?.[0]
      })).filter((x) => Number.isFinite(x.lat) && Number.isFinite(x.lon));
      window.__onPlaceSearchResults(mapped, requestId);
    })
    .catch((error) => { if (error.name !== 'AbortError') window.__onPlaceSearchResults([], requestId); });
}

window.__onPlaceSearchResults = (list, requestId) => {
  if (requestId !== placeRequestId) return;
  const resWrap = document.getElementById('nav-results-wrap');
  if (!resWrap) return;
  resWrap.classList.remove('hidden');
  resWrap.textContent = '';
  if (!Array.isArray(list) || !list.length) {
    const emptyEl = document.createElement('div');
    emptyEl.className = 'nav-item-sub';
    emptyEl.textContent = 'Sonuç bulunamadı.';
    resWrap.appendChild(emptyEl);
    return;
  }
  list.forEach((item) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'nav-item-btn';
    const titleSpan = document.createElement('span');
    titleSpan.textContent = String(item.name || 'Konum');
    btn.appendChild(titleSpan);
    if (item.sub) {
      const subSpan = document.createElement('span');
      subSpan.className = 'nav-item-sub';
      subSpan.textContent = String(item.sub);
      btn.appendChild(subSpan);
    }
    btn.addEventListener('click', () => startRouteTo(item.lat, item.lon, item.name));
    placeRow(resWrap, btn, item, false);
  });
};

function startRouteTo(destLat, destLon, destName) {
  if (simulation) {
    simulation.speed = gpsKmh = 0;
    if (osmHasSimPose) [gpsLat,gpsLon] = anchorENToLatLon(osmSimE,osmSimN);
    publishSimulation(simulation);
  }
  if (!Number.isFinite(destLat) || !Number.isFinite(destLon)) return;
  if (!gpsHasFix || gpsLat === null || gpsLon === null) {
    showToast('Rota için GPS konumu bekleniyor', 2000);
    return;
  }
  osmRouteLastReqMs = Date.now();
  recordRecentDest(destName || 'Hedef', destLat, destLon);
  if (navModalEl) navModalEl.classList.add('hidden');
  showToast(`Rota hesaplanıyor: ${destName || 'Hedef'}`, 1800);

  const requestId = ++routeRequestId;
  pendingRouteRequest = requestId;
  renderNavLists();
  routeFetch?.abort();
  if (window.AndroidBridge && typeof window.AndroidBridge.requestRoute === 'function') {
    window.AndroidBridge.requestRoute(destLat, destLon, destName || 'Hedef', requestId);
    return;
  }

  const url = `https://router.project-osrm.org/route/v1/driving/${gpsLon.toFixed(6)},${gpsLat.toFixed(6)};${destLon.toFixed(6)},${destLat.toFixed(6)}?overview=full&geometries=geojson&steps=true`;
  routeFetch = new AbortController();
  fetch(url, { signal: routeFetch.signal })
    .then((r) => r.json())
    .then((root) => {
      const rt = root?.routes?.[0];
      const coords = rt?.geometry?.coordinates;
      if (!coords || coords.length < 2) {
        window.__onRouteError('Rota bulunamadı', requestId);
        return;
      }
      const steps = (rt.legs?.[0]?.steps || []).map((st) => ({
        lat: st?.maneuver?.location?.[1],
        lon: st?.maneuver?.location?.[0],
        t: st?.maneuver?.type || 'continue',
        m: st?.maneuver?.modifier || '',
        n: st?.name || '',
        d: Math.round(st?.distance || 0)
      })).filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lon));
      window.__onRouteUpdate({
        name: destName || 'Hedef',
        destLat,
        destLon,
        distM: Math.round(rt.distance || 0),
        durS: Math.round(rt.duration || 0),
        pts: coords.map((c) => [c[1], c[0]]),
        steps
      }, requestId);
    })
    .catch((error) => { if (error.name !== 'AbortError') window.__onRouteError('Rota hesaplanamadi', requestId); });
}

function cancelActiveRoute() {
  routeRequestId++;
  pendingRouteRequest = null;
  routeFetch?.abort();
  window.__onRouteClear();
  window.AndroidBridge?.clearRoute?.();
}

window.__onRouteUpdate = (payload, requestId) => {
  if (requestId !== undefined ? requestId !== pendingRouteRequest : pendingRouteRequest !== null) return;
  if (!payload || !Array.isArray(payload.pts) || payload.pts.length < 2) return;
  if (payload.ts && payload.ts === osmRouteData?.ts) return;
  pendingRouteRequest = null;
  osmRouteData = payload;
  if (simulation) { simulation.speed = 0; simulation.routeMatch = null; simulation.seg = null; }
  routeTracker = createRouteTracker(payload);
  osmRouteLastReqMs = Date.now();
  buildOsmRouteRibbon();
  syncRoadVisibility();
  updateNavHud();
  renderNavLists();
};

window.__onRouteClear = () => {
  if (pendingRouteRequest !== null) return;
  osmRouteData = null;
  routeTracker = null;
  ribbonWindow = null;
  osmRoutePtsEN = [];
  routeRibbonDistances = [];
  osmRouteLastIdx = 0;
  if (osmRouteMesh && osmWorldGroup) {
    osmWorldGroup.remove(osmRouteMesh);
    if (osmRouteMesh.geometry) osmRouteMesh.geometry.dispose();
    osmRouteMesh = null;
  }
  syncRoadVisibility();
  updateNavHud();
  renderNavLists();
};

window.__onRouteError = (msg, requestId) => {
  if (requestId !== pendingRouteRequest) return;
  pendingRouteRequest = null;
  renderNavLists();
  showToast(msg || 'Rota oluşturulamadı', 2200);
};

function formatManeuverArrow(type, mod) {
  if (type === 'arrive') return '🏁';
  if (type === 'roundabout' || type === 'rotary') return '↻';
  if (mod && mod.includes('uturn')) return '↺';
  if (mod && mod.includes('sharp right')) return '⤵';
  if (mod && mod.includes('sharp left')) return '⤴';
  if (mod && mod.includes('slight right')) return '↗';
  if (mod && mod.includes('slight left')) return '↖';
  if (mod && mod.includes('right')) return '↱';
  if (mod && mod.includes('left')) return '↰';
  return '↑';
}

function updateNavHud(nextStepInfo) {
  if (!navHudEl) return;
  const active = Boolean(osmRouteData && Array.isArray(osmRouteData.pts) && osmRouteData.pts.length >= 2);
  navHudEl.classList.toggle('hidden', !active);
  if (!active) return;

  const arrowEl = document.getElementById('nav-arrow');
  const mainEl = document.getElementById('nav-step-main');
  const subEl = document.getElementById('nav-step-sub');

  const remKm = ((nextStepInfo ? nextStepInfo.remDistM : osmRouteData.distM) / 1000).toFixed(1);
  const remMin = Math.max(1, Math.round((nextStepInfo ? nextStepInfo.remDurS : osmRouteData.durS) / 60));

  if (nextStepInfo && nextStepInfo.step) {
    const st = nextStepInfo.step;
    const distTxt = nextStepInfo.distToStep >= 1000
      ? `${(nextStepInfo.distToStep / 1000).toFixed(1)} km`
      : `${Math.max(10, Math.round(nextStepInfo.distToStep / 10) * 10)} m`;
    if (arrowEl) arrowEl.textContent = formatManeuverArrow(st.t, st.m);
    if (mainEl) mainEl.textContent = `${distTxt} • ${st.n || osmRouteData.name}`;
  } else {
    if (arrowEl) arrowEl.textContent = '↑';
    if (mainEl) mainEl.textContent = osmRouteData.name || 'Aktif Rota';
  }
  if (subEl) subEl.textContent = `${remKm} km • ${remMin} dk`;
}

function buildOsmRouteRibbon() {
  if (!osmWorldGroup || Number.isNaN(osmAnchorLat)) return;
  if (osmRouteMesh) {
    osmWorldGroup.remove(osmRouteMesh);
    if (osmRouteMesh.geometry) osmRouteMesh.geometry.dispose();
    osmRouteMesh = null;
  }
  osmRoutePtsEN = [];
  routeRibbonDistances = [];
  osmRouteLastIdx = 0;

  if (!osmRouteData || !Array.isArray(osmRouteData.pts) || osmRouteData.pts.length < 2) return;

  if (!routeTracker) return;
  if (acceptedPose && gpsHasFix) routeTracker.update(acceptedPose, hasGpsHeading ? gpsHeadingDeg : null);
  ribbonWindow = routeTracker.visibleRange();
  const pts = osmRouteData.pts.slice(ribbonWindow.first, ribbonWindow.last + 1);
  const rawRouteEN = [];
  for (let i = 0; i < pts.length; i++) {
    const [e, n] = latLonToAnchorEN(pts[i][0], pts[i][1]);
    if (rawRouteEN.length && Math.hypot(e - rawRouteEN[rawRouteEN.length - 1].e, n - rawRouteEN[rawRouteEN.length - 1].n) < 0.8) continue;
    rawRouteEN.push({ e, n });
  }
  if (rawRouteEN.length < 2) return;

  osmRoutePtsEN = smoothWayPolyline(rawRouteEN, false, 1.1, () => false);
  if (osmRoutePtsEN.length < 2) return;
  routeRibbonDistances = new Float64Array(osmRoutePtsEN.length);
  for (let i = 1; i < osmRoutePtsEN.length; i++) {
    const p = osmRoutePtsEN[i], previous = osmRoutePtsEN[i - 1];
    routeRibbonDistances[i] = routeRibbonDistances[i - 1] + Math.hypot(p.e - previous.e, p.n - previous.n);
  }

  const pos = [];
  const idx = [];
  const halfRibbon = 0.64;
  const vPts = new Array(osmRoutePtsEN.length);
  const yVals = new Array(osmRoutePtsEN.length);
  for (let i = 0; i < osmRoutePtsEN.length; i++) {
    const p = osmRoutePtsEN[i];
    vPts[i] = { vx: -p.e, vz: p.n };
    const m = osmSegments.length ? matchOsmSegment(p.e, p.n, 0, false, false) : null;
    yVals[i] = (m && m.dist < m.seg.halfW + 3.0)
      ? getBridgeElevation(osmWays[m.seg.wayIdx], (m.seg.cumStart || 0) + m.t * m.seg.len)
      : 0;
  }
  pushMiteredRibbon(pos, null, idx, vPts, yVals, halfRibbon, -halfRibbon, 0, 0, 0.036, false);

  if (pos.length > 0) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    osmRouteMesh = new THREE.Mesh(geo, osmRouteMat);
    osmRouteMesh.frustumCulled = false;
    osmWorldGroup.add(osmRouteMesh);
  }
}

function findRouteRibbonIndex(fraction) {
  let low = 0, high = routeRibbonDistances.length - 1;
  if (high < 0) return 0;
  const target = routeRibbonDistances[high] * fraction;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (routeRibbonDistances[mid] <= target) low = mid;
    else high = mid - 1;
  }
  return low;
}

function updateOsmRouteProgress() {
  if (!routeTracker || !acceptedPose || !gpsHasFix) return;
  const result = routeTracker.update(acceptedPose, gpsKmh >= HEADING_MIN_KMH && hasGpsHeading ? gpsHeadingDeg : null);
  if (!result) return;

  if (ribbonWindow && (result.fraction < ribbonWindow.from ||
      (ribbonWindow.to < 1 && result.fraction >= ribbonWindow.refresh))) buildOsmRouteRibbon();
  const localFraction = ribbonWindow ? (result.fraction - ribbonWindow.from) /
    Math.max(1e-9, ribbonWindow.to - ribbonWindow.from) : result.fraction;
  const newIndex = findRouteRibbonIndex(localFraction);
  if (newIndex !== osmRouteLastIdx) {
    osmRouteLastIdx = newIndex;
    if (osmRouteMesh?.geometry.index) {
      const totalIndices = osmRouteMesh.geometry.index.count;
      const start = Math.min(totalIndices, Math.max(0, newIndex - 1) * 6);
      osmRouteMesh.geometry.setDrawRange(start, totalIndices - start);
    }
  }
  if (!simulation && result.arrived) {
    showToast('Hedefe ulaştınız', 2400);
    cancelActiveRoute();
    return;
  }
  updateNavHud(result);
  const now = Date.now();
  const delay = result.deviationM >= 140 ? 15000 : 25000;
  if (!simulation && result.offRoute && pendingRouteRequest === null && now - lastAutoRerouteMs >= 40000 &&
      now - osmRouteLastReqMs >= delay && Number.isFinite(osmRouteData.destLat)) {
    lastAutoRerouteMs = now;
    startRouteTo(osmRouteData.destLat, osmRouteData.destLon, osmRouteData.name);
  }
}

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
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(28, 32, 24), new THREE.MeshBasicMaterial({ map: domeTex, side: THREE.BackSide, toneMapped: false })));

  const addPanel = (w, h, pos, r, g, b) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), toneMapped: false }));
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
  } else {
    addPanel(3.4, 22, [0, 14, 0], 2.6, 2.7, 2.8);
    addPanel(2.6, 20, [8.5, 11.5, 2], 2.2, 2.25, 2.3);
    addPanel(2.6, 20, [-8.5, 11.5, -1], 1.8, 1.95, 2.15);
    addPanel(5.5, 5.5, [13, 13, 12], 3.4, 3.25, 2.95);
  }

  const envRT = pmrem.fromScene(envScene, 0.0);
  envScene.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) {
      if (obj.material.map) obj.material.map.dispose();
      obj.material.dispose();
    }
  });
  return envRT;
}

function createSoftGlowTexture(innerRgba, midRgba, outerRgba) {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, innerRgba);
  if (midRgba) g.addColorStop(0.38, midRgba);
  g.addColorStop(1.0, outerRgba);
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createAsphaltTexture() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n1 = hashNoise(x, y);
      const n2 = hashNoise(Math.floor(x / 2), Math.floor(y / 2));
      const v = Math.round(212 + (n1 * 0.65 + n2 * 0.35 - 0.5) * 44);
      const idx = (y * size + x) * 4;
      d[idx] = v; d[idx + 1] = v; d[idx + 2] = v; d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.5, ROAD_TEX_REPEAT_Z);
  return tex;
}

function createWaterTexture() {
  const w = 128, h = 128;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#d4e6f5';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 64; i++) {
    const x = hashNoise(i, 1.3) * w;
    const y = hashNoise(i, 7.9) * h;
    const len = 12 + hashNoise(i, 3.1) * 28;
    const alpha = 0.14 + hashNoise(i, 5.2) * 0.22;
    ctx.fillStyle = i % 2 === 0 ? `rgba(255,255,255,${alpha})` : `rgba(120,165,205,${alpha})`;
    ctx.fillRect(x, y, len, 2.2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 24);
  return tex;
}

function createLampConeTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0.0, 'rgba(255, 224, 128, 0.24)');
  g.addColorStop(0.22, 'rgba(255, 205, 92, 0.11)');
  g.addColorStop(0.65, 'rgba(255, 185, 62, 0.035)');
  g.addColorStop(1.0, 'rgba(255, 175, 50, 0.0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBuildingWindowTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0f1724'; ctx.fillRect(0, 0, 128, 256);
  for (let y = 10; y < 246; y += 22) {
    for (let x = 10; x < 118; x += 18) {
      const r = hashNoise(x * 1.7, y * 3.1);
      if (r > 0.58) {
        ctx.fillStyle = r > 0.86 ? '#fff0c2' : r > 0.72 ? '#fde68a' : '#93c5fd';
        ctx.fillRect(x, y, 10, 12);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 3);
  return tex;
}

function createHeadlightGroundTexture(planeW, planeL, zStart, isDrive) {
  const W = 256, H = 384;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(W, H);
  const data = img.data;
  const lampL = 0.64, lampR = -0.64, lampZ = 1.88;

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
      const dxR = wx - lampR, dxL = wx - lampL;
      const coreR = Math.exp(-(dxR * dxR) / (2.0 * sigmaCore * sigmaCore));
      const coreL = Math.exp(-(dxL * dxL) / (2.0 * sigmaCore * sigmaCore));
      const spillR = Math.exp(-(dxR * dxR) / (2.0 * sigmaSpill * sigmaSpill));
      const spillL = Math.exp(-(dxL * dxL) / (2.0 * sigmaSpill * sigmaSpill));
      const core = Math.max(coreR, coreL) + 0.32 * Math.min(coreR, coreL);
      const spill = 0.62 * (spillR + spillL);
      const centerDip = 1.0 - 0.34 * Math.exp(-(wx * wx) / 0.16) * (1.0 - smoothstep(0.0, 2.2, fwd));
      const sideEdge = 1.0 - smoothstep(planeW * 0.33, planeW * 0.495, Math.abs(wx));
      const grain = 0.94 + 0.12 * hashNoise(x, y);
      const intensity = Math.min(1.0, (core * coreFalloff * 0.96 + spill * spillFalloff * 0.34 * asym) * nearFade * farFade * sideEdge * centerDip * grain);
      const coolness = smoothstep(0.0, 0.72, 1.0 - Math.min(1.0, core * coreFalloff));
      const idx = (y * W + x) * 4;
      data[idx] = Math.round(255 - 48 * coolness);
      data[idx + 1] = Math.round(251 - 24 * coolness);
      data[idx + 2] = Math.round(244 + 11 * coolness);
      data[idx + 3] = Math.round(Math.pow(intensity, 1.15) * (isDrive ? 186 : 154));
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildStreetLamps() {
  lampPoleMat = new THREE.MeshBasicMaterial({ color: 0x7c8694, fog: true });
  lampHeadMat = new THREE.MeshBasicMaterial({ color: 0x626b78, fog: true });
  lampBulbMat = new THREE.MeshBasicMaterial({ color: 0x9099a6, toneMapped: false, fog: true });

  const baseGeo = new THREE.CylinderGeometry(0.125, 0.16, 0.28, 10);
  const poleGeo = new THREE.CylinderGeometry(0.055, 0.088, 4.18, 10);
  const jointGeo = new THREE.SphereGeometry(0.06, 8, 8);
  const armDx = 1.38, armDy = 0.44;
  const armGeo = new THREE.CylinderGeometry(0.036, 0.048, Math.hypot(armDx, armDy), 8);
  const headGeo = new THREE.BoxGeometry(0.56, 0.085, 0.24);
  const bulbGeo = new THREE.PlaneGeometry(0.46, 0.17);

  const haloTex = createSoftGlowTexture('rgba(255, 240, 175, 0.92)', 'rgba(255, 198, 72, 0.36)', 'rgba(255, 170, 40, 0.0)');
  const haloMat = new THREE.SpriteMaterial({ map: haloTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: true });

  const coneTex = createLampConeTexture();
  const coneGeo = new THREE.CylinderGeometry(0.22, 2.85, 4.82, 20, 1, true);
  const coneMat = new THREE.MeshBasicMaterial({ map: coneTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: true });

  const poolTex = createSoftGlowTexture('rgba(255, 208, 92, 0.38)', 'rgba(255, 178, 52, 0.14)', 'rgba(255, 150, 28, 0.0)');
  const poolGeo = new THREE.PlaneGeometry(6.8, 8.2);
  const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, fog: true });

  for (let i = 0; i < LAMP_COUNT; i++) {
    const pair = new THREE.Group();
    pair.position.z = LAMP_MIN_Z + i * LAMP_SPACING;

    [1, -1].forEach((side) => {
      const lamp = new THREE.Group();
      lamp.position.x = side * 6.05;

      const base = new THREE.Mesh(baseGeo, lampHeadMat); base.position.y = 0.14; lamp.add(base);
      const pole = new THREE.Mesh(poleGeo, lampPoleMat); pole.position.y = 2.35; lamp.add(pole);
      const joint = new THREE.Mesh(jointGeo, lampPoleMat); joint.position.y = 4.44; lamp.add(joint);

      const arm = new THREE.Mesh(armGeo, lampPoleMat);
      arm.position.set(-side * (armDx / 2), 4.44 + armDy / 2, 0);
      arm.rotation.z = Math.atan2(side * armDx, armDy);
      lamp.add(arm);

      const headX = -side * (armDx + 0.16);
      const headY = 4.44 + armDy + 0.01;
      const head = new THREE.Mesh(headGeo, lampHeadMat); head.position.set(headX, headY, 0); lamp.add(head);

      const bulb = new THREE.Mesh(bulbGeo, lampBulbMat);
      bulb.rotation.x = Math.PI / 2;
      bulb.position.set(headX, headY - 0.045, 0);
      lamp.add(bulb);

      const nightGroup = new THREE.Group();
      const halo = new THREE.Sprite(haloMat); halo.position.set(headX, headY - 0.08, 0); halo.scale.set(2.35, 2.35, 1); nightGroup.add(halo);
      const cone = new THREE.Mesh(coneGeo, coneMat); cone.position.set(headX - side * 0.12, (headY - 0.05) / 2, 0); nightGroup.add(cone);
      const pool = new THREE.Mesh(poolGeo, poolMat); pool.rotation.x = -Math.PI / 2; pool.position.set(headX - side * 0.42, 0.01, 0); nightGroup.add(pool);
      nightGroup.visible = false;
      lamp.add(nightGroup);
      lampNightGroups.push(nightGroup);

      pair.add(lamp);
    });

    roadGroup.add(pair);
    lampPairs.push(pair);
  }
}

function applyTreeMatrices(item, coastOn, effSide) {
  const hideOnSea = coastOn && item.side === effSide;
  if (hideOnSea) {
    tmpDummy.position.set(0, -60, 0);
    tmpDummy.rotation.set(0, 0, 0);
    tmpDummy.scale.set(0.001, 0.001, 0.001);
    tmpDummy.updateMatrix();
    treeTrunkInst.setMatrixAt(item.idx, tmpDummy.matrix);
    for (let t = 0; t < treeCanopyInsts.length; t++) {
      treeCanopyInsts[t].setMatrixAt(item.idx, tmpDummy.matrix);
    }
    return;
  }

  tmpDummy.position.set(item.x, 0.9 * item.scale, item.z);
  tmpDummy.rotation.set(0, 0, 0);
  tmpDummy.scale.set(item.scale, item.scale, item.scale);
  tmpDummy.updateMatrix();
  treeTrunkInst.setMatrixAt(item.idx, tmpDummy.matrix);

  for (let t = 0; t < treeCanopyInsts.length; t++) {
    if (t === item.type) {
      const yOff = t === 0 ? 3.2 : t === 1 ? 2.6 : t === 2 ? 2.9 : 2.0;
      tmpDummy.position.set(item.x, yOff * item.scale, item.z);
      tmpDummy.scale.set(item.scale, item.scale * (t === 3 ? 0.72 : 1.0), item.scale);
    } else {
      tmpDummy.position.set(0, -60, 0);
      tmpDummy.scale.set(0.001, 0.001, 0.001);
    }
    tmpDummy.updateMatrix();
    treeCanopyInsts[t].setMatrixAt(item.idx, tmpDummy.matrix);
  }
}

function buildRoadTrees() {
  const totalSlots = TREE_SLOTS_PER_SIDE * 2;
  treeTrunkMat = new THREE.MeshStandardMaterial({ color: 0x4b3626, roughness: 0.92, fog: true });

  treeTrunkInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.18, 1.8, 7), treeTrunkMat, totalSlots);
  treeTrunkInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  treeTrunkInst.frustumCulled = false;
  roadGroup.add(treeTrunkInst);

  const canopyGeos = [
    new THREE.ConeGeometry(0.75, 4.6, 8),
    new THREE.DodecahedronGeometry(1.45, 1),
    new THREE.ConeGeometry(1.55, 3.8, 7),
    new THREE.SphereGeometry(1.25, 8, 6)
  ];

  canopyGeos.forEach((geo, tIdx) => {
    const mat = new THREE.MeshStandardMaterial({ color: TREE_CANOPY_COLORS[tIdx], roughness: 0.86, fog: true });
    treeCanopyMats.push(mat);
    const inst = new THREE.InstancedMesh(geo, mat, totalSlots);
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    inst.frustumCulled = false;
    roadGroup.add(inst);
    treeCanopyInsts.push(inst);
  });

  let idx = 0;
  [1, -1].forEach((side) => {
    for (let i = 0; i < TREE_SLOTS_PER_SIDE; i++) {
      const seed = (idx + 1) * 7.3;
      const type = Math.floor(randRange(seed, 1.1, 0, 4));
      const z = TREE_MIN_Z + i * TREE_SPACING + randRange(seed, 2.2, -1.5, 1.5);
      const x = side * randRange(seed, 3.3, 6.8, 8.8);
      const scale = randRange(seed, 4.4, 0.85, 1.35);

      const item = { idx, side, x, z, type, scale };
      treeItems.push(item);
      applyTreeMatrices(item, false, -1);
      idx++;
    }
  });

  treeTrunkInst.instanceMatrix.needsUpdate = true;
  treeCanopyInsts.forEach((inst) => { inst.instanceMatrix.needsUpdate = true; });
}

function randomizeBuildingItem(item, zPos) {
  const s = spawnCounter++ * 13.7;
  const kindRoll = hashNoise(s, 1.3);
  const kind = kindRoll < 0.34 ? 0 : kindRoll < 0.62 ? 1 : 2;
  const row = kind === 0 ? 0 : (hashNoise(s, 9.9) > 0.55 ? 1 : 0);

  item.kind = kind;
  item.z = zPos;

  if (kind === 0) {
    item.w = randRange(s, 2.1, 6.2, 10.5);
    item.d = randRange(s, 3.1, 5.2, 7.6);
    item.h = randRange(s, 4.1, 3.6, 5.4);
    item.x = item.side * (10.5 + item.w * 0.45);
    item.colorHex = BLD_SHOP_COLORS[Math.floor(randRange(s, 5.1, 0, BLD_SHOP_COLORS.length))];
  } else if (kind === 1) {
    item.w = randRange(s, 2.2, 5.2, 8.2);
    item.d = randRange(s, 3.2, 5.4, 7.8);
    item.h = randRange(s, 4.2, 4.8, 7.8);
    item.x = item.side * (row === 0 ? 11.4 + item.w * 0.45 : 18.0 + item.w * 0.5);
    item.colorHex = BLD_HOUSE_COLORS[Math.floor(randRange(s, 5.2, 0, BLD_HOUSE_COLORS.length))];
  } else {
    item.w = randRange(s, 2.3, 6.8, 12.2);
    item.d = randRange(s, 3.3, 6.8, 11.0);
    item.h = randRange(s, 4.3, 11.5, 25.0);
    item.x = item.side * (row === 0 ? 13.8 + item.w * 0.5 : 20.5 + item.w * 0.55);
    item.colorHex = BLD_HOUSE_COLORS[Math.floor(randRange(s, 5.3, 0, BLD_HOUSE_COLORS.length))];
  }
}

function applyBuildingMatrices(item, coastOn, effSide) {
  const hideOnSea = coastOn && item.side === effSide;
  if (hideOnSea) {
    tmpDummy.position.set(0, -60, 0);
    tmpDummy.rotation.set(0, 0, 0);
    tmpDummy.scale.set(0.001, 0.001, 0.001);
    tmpDummy.updateMatrix();
    buildingInst.setMatrixAt(item.idx, tmpDummy.matrix);
    if (shopGlowInst) shopGlowInst.setMatrixAt(item.idx, tmpDummy.matrix);
    return;
  }

  const height = item.h * Math.max(0.001, smoothstep(0, 1, item.rise ?? 1));
  tmpDummy.position.set(item.x, height * 0.5 - 0.02, item.z);
  tmpDummy.rotation.set(0, 0, 0);
  tmpDummy.scale.set(item.w, height, item.d);
  tmpDummy.updateMatrix();
  buildingInst.setMatrixAt(item.idx, tmpDummy.matrix);

  tmpColor.setHex(item.colorHex);
  buildingInst.setColorAt(item.idx, tmpColor);

  if (shopGlowInst) {
    if (item.kind === 0) {
      const faceX = item.x - item.side * (item.w * 0.5 + 0.04);
      tmpDummy.position.set(faceX, 1.35 * height/item.h, item.z);
      tmpDummy.scale.set(0.12, 1.25 * height/item.h, item.d * 0.72);
    } else {
      tmpDummy.position.set(0, -60, 0);
      tmpDummy.scale.set(0.001, 0.001, 0.001);
    }
    tmpDummy.updateMatrix();
    shopGlowInst.setMatrixAt(item.idx, tmpDummy.matrix);
  }
}

function buildRoadBuildings() {
  const winTex = createBuildingWindowTexture();
  buildingMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.85, metalness: 0.08,
    emissive: new THREE.Color(0xffdfa0), emissiveMap: winTex, emissiveIntensity: 0.0, fog: true
  });

  const geo = new THREE.BoxGeometry(1, 1, 1);
  buildingInst = new THREE.InstancedMesh(geo, buildingMat, BLD_COUNT);
  buildingInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  buildingInst.frustumCulled = false;
  roadGroup.add(buildingInst);

  shopGlowMat = new THREE.MeshBasicMaterial({ color: 0xffd27d, transparent: true, opacity: 0.0, toneMapped: false, fog: true });
  shopGlowInst = new THREE.InstancedMesh(geo, shopGlowMat, BLD_COUNT);
  shopGlowInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  shopGlowInst.frustumCulled = false;
  roadGroup.add(shopGlowInst);

  for (let i = 0; i < BLD_COUNT; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const slot = Math.floor(i / 2);
    const z = BLD_MIN_Z + slot * (BLD_SPAN_Z / (BLD_COUNT / 2));
    const item = { idx: i, side, x: 0, z, w: 7, h: 10, d: 7, kind: 2, colorHex: 0x475569 };
    randomizeBuildingItem(item, z);
    buildingItems.push(item);
    applyBuildingMatrices(item, false, -1);
  }

  buildingInst.instanceMatrix.needsUpdate = true;
  if (buildingInst.instanceColor) buildingInst.instanceColor.needsUpdate = true;
  shopGlowInst.instanceMatrix.needsUpdate = true;
}

function updateCoastRailMatrices(effSide) {
  if (!coastRailInst) return;
  const sideSign = effSide === 1 ? 1 : -1;
  for (let i = 0; i < coastRailZs.length; i++) {
    tmpDummy.position.set(sideSign * 8.28, 0.8, coastRailZs[i]);
    tmpDummy.rotation.set(0, 0, 0);
    tmpDummy.scale.set(1, 1, 1);
    tmpDummy.updateMatrix();
    coastRailInst.setMatrixAt(i, tmpDummy.matrix);
  }
  coastRailInst.instanceMatrix.needsUpdate = true;
}

function updateFarShoreMatrices(effSide, effRegion) {
  const showShore = regionHasOppositeShore(effRegion);
  if (farShoreGroup) farShoreGroup.visible = showShore;
  if (!showShore) return;

  const sideSign = effSide === 1 ? 1 : -1;
  const farOffset = effRegion === 'Haliç' ? -24.0 : 0.0;

  if (farHillInst) {
    for (let i = 0; i < farHills.length; i++) {
      const hItem = farHills[i];
      tmpDummy.position.set(sideSign * (hItem.baseDist + farOffset), hItem.h * 0.5 - 0.3, hItem.z);
      tmpDummy.rotation.set(0, 0, 0);
      tmpDummy.scale.set(hItem.w, hItem.h, hItem.d);
      tmpDummy.updateMatrix();
      farHillInst.setMatrixAt(i, tmpDummy.matrix);
    }
    farHillInst.instanceMatrix.needsUpdate = true;
  }

  if (farLightInst) {
    for (let i = 0; i < farLights.length; i++) {
      const lItem = farLights[i];
      tmpDummy.position.set(sideSign * (lItem.baseDist + farOffset), lItem.y, lItem.z);
      tmpDummy.rotation.set(0, 0, 0);
      tmpDummy.scale.set(1, 1, 1);
      tmpDummy.updateMatrix();
      farLightInst.setMatrixAt(i, tmpDummy.matrix);
    }
    farLightInst.instanceMatrix.needsUpdate = true;
  }
}

function buildCoastalScenery() {
  coastGroup = new THREE.Group();

  promenadeMat = new THREE.MeshStandardMaterial({ color: 0x3b4452, roughness: 0.9, metalness: 0.02, side: THREE.DoubleSide, fog: true });
  promMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.65, ROAD_LENGTH), promenadeMat);
  promMesh.rotation.x = -Math.PI / 2;
  promMesh.position.set(-7.05, 0.005, 40);
  coastGroup.add(promMesh);

  seawallMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.88, metalness: 0.05, fog: true });
  seawallMesh = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.68, ROAD_LENGTH), seawallMat);
  seawallMesh.position.set(-8.28, 0.32, 40);
  coastGroup.add(seawallMesh);

  railMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.42, metalness: 0.68, fog: true });
  railBarMesh = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, ROAD_LENGTH), railMat);
  railBarMesh.position.set(-8.28, 0.98, 40);
  coastGroup.add(railBarMesh);

  coastRailInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 0.36, 0.09), railMat, COAST_RAIL_COUNT);
  coastRailInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  coastRailInst.frustumCulled = false;
  for (let i = 0; i < COAST_RAIL_COUNT; i++) {
    coastRailZs.push(COAST_RAIL_MIN_Z + i * COAST_RAIL_SPACING);
  }
  updateCoastRailMatrices(-1);
  coastGroup.add(coastRailInst);

  seaTex = createWaterTexture();
  seaMat = new THREE.MeshStandardMaterial({
    color: 0x0a2540, map: seaTex, roughness: 0.24, metalness: 0.38, envMapIntensity: 0.8, side: THREE.DoubleSide, fog: true
  });
  seaMesh = new THREE.Mesh(new THREE.PlaneGeometry(120, ROAD_LENGTH + 40), seaMat);
  seaMesh.rotation.x = -Math.PI / 2;
  seaMesh.position.set(-68.4, -0.18, 42);
  coastGroup.add(seaMesh);

  farShoreGroup = new THREE.Group();

  farHillMat = new THREE.MeshStandardMaterial({ color: 0x162230, roughness: 0.96, metalness: 0.0, fog: true });
  farHillInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), farHillMat, FAR_HILL_COUNT);
  farHillInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  farHillInst.frustumCulled = false;
  for (let i = 0; i < FAR_HILL_COUNT; i++) {
    const z = FAR_HILL_MIN_Z + i * FAR_HILL_SPACING;
    const h = randRange(i * 4.3, 1.2, 4.2, 11.5);
    const d = randRange(i * 4.3, 2.2, 9.5, 16.0);
    const w = randRange(i * 4.3, 3.2, 7.5, 12.0);
    const baseDist = 58.0 + randRange(i * 4.3, 4.2, 0.0, 5.0);
    farHills.push({ baseDist, z, w, h, d });
  }
  farShoreGroup.add(farHillInst);

  farLightMat = new THREE.MeshBasicMaterial({ color: 0xffd580, toneMapped: false, fog: true });
  farLightInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.45, 0.32, 0.45), farLightMat, FAR_LIGHT_COUNT);
  farLightInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  farLightInst.frustumCulled = false;
  for (let i = 0; i < FAR_LIGHT_COUNT; i++) {
    const z = FAR_LIGHT_MIN_Z + i * FAR_LIGHT_SPACING;
    const y = randRange(i * 6.7, 1.1, 0.4, 3.6);
    const baseDist = 49.0 + randRange(i * 6.7, 2.1, 0.0, 2.5);
    farLights.push({ baseDist, y, z });
  }
  farShoreGroup.add(farLightInst);

  updateFarShoreMatrices(-1, 'Boğaz');
  coastGroup.add(farShoreGroup);

  bosphorusBridgeClassic = createBosphorusBridgeSilhouette();
  bosphorusBridgeClassic.position.set(-66, 0, 44);
  coastGroup.add(bosphorusBridgeClassic);

  coastGroup.visible = false;
  roadGroup.add(coastGroup);
}

function createBosphorusBridgeSilhouette() {
  if (!bridgeSteelMat) {
    bridgeSteelMat = new THREE.MeshStandardMaterial({
      color: 0x243247,
      roughness: 0.72,
      metalness: 0.35,
      emissive: new THREE.Color(0x0b1220),
      emissiveIntensity: 0.25,
      fog: true
    });
  }
  if (!bridgeCableMat) {
    bridgeCableMat = new THREE.LineBasicMaterial({
      color: 0x475569,
      transparent: true,
      opacity: 0.85,
      fog: true
    });
  }
  if (!bridgeLightMat) {
    bridgeLightMat = new THREE.PointsMaterial({
      color: 0xffe29a,
      size: 1.55,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.92,
      toneMapped: false,
      fog: true
    });
  }

  const group = new THREE.Group();
  const solidParts = [];

  const deckY = 10.4;
  const halfSpan = 58.0;
  const towerZ = 27.0;
  const towerH = 31.5;
  const deckHalfW = 3.2;

  const addBox = (w, h, d, x, y, z) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    solidParts.push(g);
  };

  // Tabliye (köprü yolu)
  addBox(deckHalfW * 2, 1.05, halfSpan * 2, 0, deckY, 0);

  // İki ana H-kule + çapraz kirişler
  [-towerZ, towerZ].forEach((tz) => {
    [-deckHalfW, deckHalfW].forEach((tx) => {
      addBox(1.15, towerH, 1.35, tx, towerH * 0.5, tz);
    });
    addBox(deckHalfW * 2 + 0.8, 0.9, 1.0, 0, deckY - 1.1, tz);
    addBox(deckHalfW * 2 + 0.4, 0.85, 0.95, 0, 18.8, tz);
    addBox(deckHalfW * 2 + 0.4, 1.05, 1.1, 0, towerH - 1.1, tz);
  });

  // İki kıyı/ayak bağlantısı
  [-halfSpan + 2.0, halfSpan - 2.0].forEach((ez) => {
    addBox(deckHalfW * 1.9, deckY, 2.2, 0, deckY * 0.5, ez);
  });

  const mergedSolid = mergeNonIndexedGeos(solidParts);
  solidParts.forEach((g) => g.dispose());
  const solidMesh = new THREE.Mesh(mergedSolid, bridgeSteelMat);
  group.add(solidMesh);

  // Taşıyıcı parabolik kablolar + dikey askılar (tek LineSegments draw call)
  const linePos = [];
  const lightPos = [];
  const cableY = (z) => {
    const az = Math.abs(z);
    if (az <= towerZ) {
      const t = z / towerZ;
      return deckY + 1.4 + (towerH - 1.2 - (deckY + 1.4)) * (t * t);
    }
    const u = Math.min(1, (az - towerZ) / Math.max(1, halfSpan - towerZ));
    return (towerH - 1.2) * (1 - u) + (deckY + 0.8) * u - Math.sin(u * Math.PI) * 1.8;
  };

  [-deckHalfW, deckHalfW].forEach((cx) => {
    const step = 3.8;
    for (let z = -halfSpan; z < halfSpan; z += step) {
      const zNext = Math.min(halfSpan, z + step);
      const y0 = cableY(z);
      const y1 = cableY(zNext);
      linePos.push(cx, y0, z, cx, y1, zNext);
      // Dikey askı halatı
      if (Math.abs(Math.abs(z) - towerZ) > 1.8 && Math.abs(z) < halfSpan - 2.5) {
        linePos.push(cx, deckY + 0.4, z, cx, y0, z);
      }
      // Gece kablo ve tabliye ışıkları (yalnızca deniz tarafındaki ön kablo + aralıklarla)
      if (cx > 0 && Math.abs(z) < halfSpan - 1.0) {
        lightPos.push(cx, y0 + 0.2, z);
        if (Math.round(z / step) % 2 === 0) {
          lightPos.push(cx, deckY + 0.9, z);
        }
      }
    }
  });

  // Kule tepe ikaz ışıkları
  [-towerZ, towerZ].forEach((tz) => {
    lightPos.push(deckHalfW, towerH + 0.5, tz);
    lightPos.push(-deckHalfW, towerH + 0.5, tz);
  });

  const cableGeo = new THREE.BufferGeometry();
  cableGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePos, 3));
  const cableLines = new THREE.LineSegments(cableGeo, bridgeCableMat);
  group.add(cableLines);

  const lightsGeo = new THREE.BufferGeometry();
  lightsGeo.setAttribute('position', new THREE.Float32BufferAttribute(lightPos, 3));
  const lightsPts = new THREE.Points(lightsGeo, bridgeLightMat);
  lightsPts.visible = false;
  group.add(lightsPts);
  bridgeNightLights.push(lightsPts);

  return group;
}

function buildWeatherEffects() {
  const rainGeo = new THREE.BufferGeometry();
  const rainPos = new Float32Array(RAIN_COUNT * 6);
  rainDrops = [];
  for (let i = 0; i < RAIN_COUNT; i++) {
    const x = randRange(i * 3.1, 1.1, -13, 13);
    const y = randRange(i * 3.1, 2.2, 0.2, 11.5);
    const z = randRange(i * 3.1, 3.3, -6, 28);
    const spd = randRange(i * 3.1, 4.4, 15, 22);
    rainDrops.push({ x, y, z, spd });
    const bi = i * 6;
    rainPos[bi] = x; rainPos[bi + 1] = y; rainPos[bi + 2] = z;
    rainPos[bi + 3] = x; rainPos[bi + 4] = y + 0.55; rainPos[bi + 5] = z;
  }
  rainPosAttr = new THREE.BufferAttribute(rainPos, 3);
  rainGeo.setAttribute('position', rainPosAttr);
  rainMat = new THREE.LineBasicMaterial({ color: 0xcbe0f5, transparent: true, opacity: 0.36, depthWrite: false });
  rainLines = new THREE.LineSegments(rainGeo, rainMat);
  rainLines.frustumCulled = false;
  rainLines.visible = false;
  scene.add(rainLines);

  const snowGeo = new THREE.BufferGeometry();
  const snowPos = new Float32Array(SNOW_COUNT * 3);
  snowFlakes = [];
  for (let i = 0; i < SNOW_COUNT; i++) {
    const x = randRange(i * 5.3, 1.4, -14, 14);
    const y = randRange(i * 5.3, 2.4, 0.2, 11.0);
    const z = randRange(i * 5.3, 3.4, -6, 28);
    const spd = randRange(i * 5.3, 4.4, 1.4, 2.8);
    const phase = randRange(i * 5.3, 5.4, 0, Math.PI * 2);
    snowFlakes.push({ x, y, z, spd, phase });
    snowPos[i * 3] = x; snowPos[i * 3 + 1] = y; snowPos[i * 3 + 2] = z;
  }
  snowPosAttr = new THREE.BufferAttribute(snowPos, 3);
  snowGeo.setAttribute('position', snowPosAttr);
  const flakeTex = createSoftGlowTexture('rgba(255,255,255,0.95)', 'rgba(230,242,255,0.45)', 'rgba(255,255,255,0)');
  snowMat = new THREE.PointsMaterial({
    map: flakeTex, size: 0.32, toneMapped: false, transparent: true, opacity: 0.85, depthWrite: false, color: 0xf1f5f9
  });
  snowPoints = new THREE.Points(snowGeo, snowMat);
  snowPoints.frustumCulled = false;
  snowPoints.visible = false;
  scene.add(snowPoints);
}

/* =========================
   YILBAŞI TEMASI + NOEL ŞAPKASI
========================= */
function makeTwinkleMat(hex, speed, phase) {
  const baseColor = new THREE.Color(hex);
  const mat = new THREE.MeshBasicMaterial({ color: baseColor.clone(), toneMapped: false, fog: true });
  xmasTwinkleMats.push({ mat, baseColor, speed, phase });
  return mat;
}

function resetFireworkBurst(burst, initialDelay) {
  const centers = [
    [-10.5, 3.3, -5.2],
    [-4.8, 3.4, -10.8],
    [-8.2, 3.6, -9.2]
  ];
  const pick = centers[Math.floor(Math.random() * centers.length)];
  burst.cx = pick[0] + (Math.random() - 0.5) * 1.4;
  burst.cy = pick[1] + (Math.random() - 0.5) * 0.6;
  burst.cz = pick[2] + (Math.random() - 0.5) * 1.4;
  burst.age = 0;
  burst.duration = 1.65 + Math.random() * 0.6;
  burst.wait = initialDelay ? Math.random() * 1.8 : (0.7 + Math.random() * 1.7);
  burst.color.setHex(xmasPaletteColors[Math.floor(Math.random() * xmasPaletteColors.length)]);
  if (Math.random() > 0.72) burst.color.setHex(0x60a5fa);

  for (let k = 0; k < burst.count; k++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    const spd = 0.85 + Math.random() * 1.35;
    burst.vels[k].set(
      Math.sin(phi) * Math.cos(theta) * spd,
      Math.cos(phi) * spd + 0.35,
      Math.sin(phi) * Math.sin(theta) * spd
    );
  }
}

function syncXmasTreeLights() {
  if (!xmasTreeLights || !xmasTreeLightPosAttr || !xmasTreeLightColAttr) return;
  const effRegion = getEffectiveCoastRegion();
  const coastOn = effRegion !== null;
  const effSide = getEffectiveCoastSide();
  const posArr = xmasTreeLightPosAttr.array;

  for (let i = 0; i < treeItems.length; i++) {
    const item = treeItems[i];
    const hide = coastOn && item.side === effSide;
    const yBase = item.type === 0 ? 2.4 : item.type === 1 ? 2.2 : item.type === 2 ? 2.3 : 1.7;

    for (let k = 0; k < 4; k++) {
      const idx = (i * 4 + k) * 3;
      if (hide) {
        posArr[idx] = 0; posArr[idx + 1] = -60; posArr[idx + 2] = 0;
        continue;
      }
      const ang = item.idx * 1.7 + k * 1.57;
      const rad = (0.72 + (k % 2) * 0.28) * item.scale;
      posArr[idx] = item.x + Math.cos(ang) * rad;
      posArr[idx + 1] = (yBase + (k - 1.5) * 0.36) * item.scale;
      posArr[idx + 2] = item.z + Math.sin(ang) * rad;
    }
  }
  xmasTreeLightPosAttr.needsUpdate = true;
}

function buildXmasScenery() {
  const redTwinkle = makeTwinkleMat(0xff3b3b, 3.2, 0.0);
  const goldTwinkle = makeTwinkleMat(0xfbbf24, 2.7, 1.4);
  const greenTwinkle = makeTwinkleMat(0x22c55e, 3.5, 2.6);
  const blueTwinkle = makeTwinkleMat(0x38bdf8, 2.9, 4.1);
  const starMat = new THREE.MeshBasicMaterial({ color: 0xfde047, toneMapped: false });

  xmasParkGroup = new THREE.Group();
  const treeBase = new THREE.Group();
  treeBase.position.set(-2.85, 0, -0.35);

  const glowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(1.45, 24),
    new THREE.MeshBasicMaterial({
      map: createSoftGlowTexture('rgba(255,214,120,0.34)', 'rgba(220,48,48,0.12)', 'rgba(0,0,0,0)'),
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false
    })
  );
  glowDisc.rotation.x = -Math.PI / 2;
  glowDisc.position.y = 0.015;
  treeBase.add(glowDisc);

  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.16, 0.5, 8),
    new THREE.MeshStandardMaterial({ color: 0x4b3626, roughness: 0.92 })
  );
  trunk.position.y = 0.25;
  treeBase.add(trunk);

  const tiers = [
    { r: 0.82, h: 1.05, y: 0.88, c: 0x16532c },
    { r: 0.62, h: 0.92, y: 1.48, c: 0x1b6134 },
    { r: 0.42, h: 0.78, y: 2.02, c: 0x22703d }
  ];
  tiers.forEach((t) => {
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(t.r, t.h, 10),
      new THREE.MeshStandardMaterial({ color: t.c, roughness: 0.86 })
    );
    cone.position.y = t.y;
    treeBase.add(cone);
  });

  const star1 = new THREE.Mesh(new THREE.OctahedronGeometry(0.135, 0), starMat);
  star1.position.y = 2.48;
  const star2 = star1.clone();
  star2.rotation.set(Math.PI / 4, Math.PI / 4, 0);
  treeBase.add(star1, star2);

  const orbGeo = new THREE.SphereGeometry(0.055, 8, 8);
  const orbMats = [redTwinkle, goldTwinkle, blueTwinkle, greenTwinkle];
  for (let i = 0; i < 18; i++) {
    const frac = i / 17;
    const y = 0.58 + frac * 1.62;
    const r = (1 - frac * 0.72) * 0.72;
    const ang = i * 2.15;
    const orb = new THREE.Mesh(orbGeo, orbMats[i % orbMats.length]);
    orb.position.set(Math.cos(ang) * r, y, Math.sin(ang) * r);
    treeBase.add(orb);
  }

  const gifts = [
    { x: 0.52, z: 0.42, w: 0.34, h: 0.28, d: 0.34, box: 0xdc2626, rib: 0xfbbf24, ry: 0.3 },
    { x: -0.46, z: 0.48, w: 0.30, h: 0.24, d: 0.28, box: 0x15803d, rib: 0xef4444, ry: -0.4 },
    { x: 0.14, z: 0.66, w: 0.24, h: 0.20, d: 0.24, box: 0xd97706, rib: 0xfef3c7, ry: 0.15 },
    { x: 0.62, z: -0.18, w: 0.28, h: 0.26, d: 0.26, box: 0x1d4ed8, rib: 0xe2e8f0, ry: -0.25 }
  ];
  gifts.forEach((g) => {
    const grp = new THREE.Group();
    grp.position.set(g.x, g.h * 0.5, g.z);
    grp.rotation.y = g.ry;
    grp.add(new THREE.Mesh(new THREE.BoxGeometry(g.w, g.h, g.d), new THREE.MeshStandardMaterial({ color: g.box, roughness: 0.55 })));
    const ribMat = new THREE.MeshStandardMaterial({ color: g.rib, roughness: 0.32, metalness: 0.28 });
    grp.add(new THREE.Mesh(new THREE.BoxGeometry(g.w + 0.02, g.h + 0.02, 0.045), ribMat));
    grp.add(new THREE.Mesh(new THREE.BoxGeometry(0.045, g.h + 0.02, g.d + 0.02), ribMat));
    treeBase.add(grp);
  });

  xmasParkGroup.add(treeBase);
  xmasParkGroup.visible = false;
  scene.add(xmasParkGroup);

  const burstCount = 2;
  const perBurst = 48;
  const totalFw = burstCount * perBurst;
  const fwPos = new Float32Array(totalFw * 3);
  const fwCol = new Float32Array(totalFw * 3);
  for (let i = 0; i < totalFw; i++) fwPos[i * 3 + 1] = -80;
  xmasFwPosAttr = new THREE.BufferAttribute(fwPos, 3);
  xmasFwColAttr = new THREE.BufferAttribute(fwCol, 3);
  const fwGeo = new THREE.BufferGeometry();
  fwGeo.setAttribute('position', xmasFwPosAttr);
  fwGeo.setAttribute('color', xmasFwColAttr);
  const fwTex = createSoftGlowTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0.45)', 'rgba(255,255,255,0)');
  xmasFireworks = new THREE.Points(fwGeo, new THREE.PointsMaterial({
    map: fwTex, size: 0.28, vertexColors: true, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false
  }));
  xmasFireworks.frustumCulled = false;
  xmasFireworks.visible = false;
  scene.add(xmasFireworks);

  for (let b = 0; b < burstCount; b++) {
    const vels = Array.from({ length: perBurst }, () => new THREE.Vector3());
    const burst = { offset: b * perBurst, count: perBurst, vels, color: new THREE.Color(), cx: 0, cy: 3.4, cz: -9, age: 0, duration: 2, wait: 0 };
    resetFireworkBurst(burst, true);
    xmasFwBursts.push(burst);
  }

  const wireMat = new THREE.MeshBasicMaterial({ color: 0x1e293b, fog: true });
  const archCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-4.62, 4.48, 0),
    new THREE.Vector3(0, 3.82, 0),
    new THREE.Vector3(4.62, 4.48, 0)
  );
  const archWireGeo = new THREE.TubeGeometry(archCurve, 14, 0.024, 5, false);
  const archBulbGeo = new THREE.SphereGeometry(0.085, 6, 6);
  const collarGeo = new THREE.TorusGeometry(0.115, 0.032, 6, 12);
  const archBulbMats = [redTwinkle, goldTwinkle, greenTwinkle];

  lampPairs.forEach((pair) => {
    const grp = new THREE.Group();
    grp.add(new THREE.Mesh(archWireGeo, wireMat));
    for (let i = 0; i < 9; i++) {
      const p = archCurve.getPoint(0.08 + i * (0.84 / 8));
      const bulb = new THREE.Mesh(archBulbGeo, archBulbMats[i % 3]);
      bulb.position.copy(p);
      bulb.position.y -= 0.06;
      grp.add(bulb);
    }
    [1, -1].forEach((side) => {
      const c1 = new THREE.Mesh(collarGeo, redTwinkle);
      c1.rotation.x = Math.PI / 2;
      c1.position.set(side * 6.05, 2.55, 0);
      const c2 = new THREE.Mesh(collarGeo, greenTwinkle);
      c2.rotation.x = Math.PI / 2;
      c2.position.set(side * 6.05, 2.9, 0);
      grp.add(c1, c2);
    });
    grp.visible = false;
    pair.add(grp);
    xmasLampGroups.push(grp);
  });

  const lightCount = treeItems.length * 4;
  const tlPos = new Float32Array(lightCount * 3);
  const tlCol = new Float32Array(lightCount * 3);
  const palette = [0xff3b3b, 0xfbbf24, 0x22c55e, 0x38bdf8];
  for (let i = 0; i < lightCount; i++) {
    tmpColor.setHex(palette[i % palette.length]);
    tlCol[i * 3] = tmpColor.r;
    tlCol[i * 3 + 1] = tmpColor.g;
    tlCol[i * 3 + 2] = tmpColor.b;
  }
  xmasTreeLightPosAttr = new THREE.BufferAttribute(tlPos, 3);
  xmasTreeLightColAttr = new THREE.BufferAttribute(tlCol, 3);
  const tlGeo = new THREE.BufferGeometry();
  tlGeo.setAttribute('position', xmasTreeLightPosAttr);
  tlGeo.setAttribute('color', xmasTreeLightColAttr);
  xmasTreeLights = new THREE.Points(tlGeo, new THREE.PointsMaterial({
    map: fwTex, size: 0.25, vertexColors: true, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: true
  }));
  xmasTreeLights.frustumCulled = false;
  xmasTreeLights.visible = false;
  roadGroup.add(xmasTreeLights);
  syncXmasTreeLights();
  refreshOsmCoastFallback();
}

function detectCarAnchors(stage) {
  stage.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  let hoodFrontY = -Infinity, hoodBackY = -Infinity;
  let hoodSumY = 0, hoodCnt = 0;
  let roofMaxY = -Infinity;
  let grilleMaxZ = -Infinity, grilleSumY = 0, grilleCnt = 0;

  stage.traverse((obj) => {
    if (!obj.isMesh || !isObjectChainVisible(obj)) return;
    const pos = obj.geometry && obj.geometry.attributes && obj.geometry.attributes.position;
    if (!pos) return;
    const step = pos.count > 4000 ? Math.ceil(pos.count / 1200) : 1;
    for (let i = 0; i < pos.count; i += step) {
      v.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld);
      const ax = Math.abs(v.x);
      if (ax < 0.28 && v.y > 0.62 && v.y < 1.15 && v.z >= 1.08 && v.z <= 1.58) {
        hoodSumY += v.y; hoodCnt++;
        if (v.z >= 1.44) hoodFrontY = Math.max(hoodFrontY, v.y);
        if (v.z <= 1.22) hoodBackY = Math.max(hoodBackY, v.y);
      }
      if (ax < 0.42 && v.z >= -0.65 && v.z <= 0.32 && v.y > 1.2 && v.y < 1.85) {
        if (v.y > roofMaxY) roofMaxY = v.y;
      }
      if (ax < 0.22 && v.y > 0.42 && v.y < 0.82 && v.z > 1.72) {
        if (v.z > grilleMaxZ) grilleMaxZ = v.z;
        if (v.z > 1.86) { grilleSumY += v.y; grilleCnt++; }
      }
    }
  });

  const hFront = Number.isFinite(hoodFrontY) ? hoodFrontY : 0.80;
  const hBack = Number.isFinite(hoodBackY) ? hoodBackY : 0.90;
  const hoodY = Number.isFinite(hoodFrontY) && Number.isFinite(hoodBackY)
    ? (hFront * 0.52 + hBack * 0.48) - 0.015
    : (hoodCnt ? hoodSumY / hoodCnt : 0.85);
  const hoodSlope = Math.max(0.0, Math.min(0.32, Math.atan2(hBack - hFront, 0.40)));
  const roofY = Number.isFinite(roofMaxY) ? roofMaxY : 1.45;
  const grilleZ = Number.isFinite(grilleMaxZ) ? grilleMaxZ : 1.98;
  const grilleY = grilleCnt ? Math.max(0.50, Math.min(0.76, grilleSumY / grilleCnt)) : 0.63;

  return {
    hood: new THREE.Vector3(0, hoodY, 1.33),
    hoodSlope,
    roof: new THREE.Vector3(0, roofY, -0.18),
    grille: new THREE.Vector3(0, grilleY, grilleZ)
  };
}

function createSantaHatMesh() {
  const hat = new THREE.Group();
  const brimMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.94, metalness: 0.0 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xc81e1e, roughness: 0.78, metalness: 0.02, side: THREE.DoubleSide });

  const brim = new THREE.Mesh(new THREE.TorusGeometry(0.285, 0.072, 12, 24), brimMat);
  brim.rotation.x = Math.PI / 2;
  brim.position.set(0, 0.036, 0.01);
  brim.scale.set(1.06, 0.96, 0.95);
  hat.add(brim);

  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.0, 0.03, 0.01),
    new THREE.Vector3(0.015, 0.17, -0.02),
    new THREE.Vector3(0.075, 0.30, -0.14),
    new THREE.Vector3(0.17, 0.33, -0.32),
    new THREE.Vector3(0.24, 0.22, -0.46)
  ]);

  const segs = 20, radial = 16;
  const positions = [], indices = [];
  const ref = new THREE.Vector3(1, 0, 0);
  const tangent = new THREE.Vector3(), normal = new THREE.Vector3(), binormal = new THREE.Vector3(), pt = new THREE.Vector3();

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    curve.getPoint(t, pt);
    curve.getTangent(t, tangent).normalize();
    binormal.crossVectors(tangent, ref).normalize();
    normal.crossVectors(binormal, tangent).normalize();
    const r = Math.max(0.018, 0.275 * Math.pow(1 - t, 0.92));
    for (let j = 0; j <= radial; j++) {
      const ang = (j / radial) * Math.PI * 2;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      positions.push(
        pt.x + (normal.x * ca + binormal.x * sa) * r,
        pt.y + (normal.y * ca + binormal.y * sa) * r,
        pt.z + (normal.z * ca + binormal.z * sa) * r
      );
    }
  }
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j;
      const b = a + radial + 1;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const coneGeo = new THREE.BufferGeometry();
  coneGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  coneGeo.setIndex(indices);
  coneGeo.computeVertexNormals();
  hat.add(new THREE.Mesh(coneGeo, redMat));

  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.072, 12, 10), brimMat);
  pom.position.set(0.24, 0.22, -0.46);
  hat.add(pom);

  return hat;
}

function buildXmasCarDecor(stage) {
  const anchors = detectCarAnchors(stage);
  xmasCarGroup = new THREE.Group();

  const santaHat = createSantaHatMesh();
  santaHat.position.copy(anchors.hood);
  santaHat.rotation.x = anchors.hoodSlope;
  xmasCarGroup.add(santaHat);

  const roofTree = new THREE.Group();
  roofTree.position.copy(anchors.roof);

  const pad = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.03, 0.42), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 }));
  pad.position.y = 0.015;
  roofTree.add(pad);

  const mCones = [
    { r: 0.26, h: 0.32, y: 0.20, c: 0x16532c },
    { r: 0.20, h: 0.28, y: 0.38, c: 0x1b6134 },
    { r: 0.14, h: 0.24, y: 0.54, c: 0x22703d }
  ];
  mCones.forEach((c) => {
    const m = new THREE.Mesh(new THREE.ConeGeometry(c.r, c.h, 8), new THREE.MeshStandardMaterial({ color: c.c, roughness: 0.85 }));
    m.position.y = c.y;
    roofTree.add(m);
  });

  const miniStar = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), new THREE.MeshBasicMaterial({ color: 0xfde047, toneMapped: false }));
  miniStar.position.y = 0.69;
  roofTree.add(miniStar);

  const miniOrbGeo = new THREE.SphereGeometry(0.025, 6, 6);
  const miniCols = [0xff3b3b, 0xfbbf24, 0x38bdf8];
  for (let i = 0; i < 9; i++) {
    const frac = i / 8;
    const ang = i * 2.3;
    const rad = (1 - frac * 0.68) * 0.23;
    const bulb = new THREE.Mesh(miniOrbGeo, new THREE.MeshBasicMaterial({ color: miniCols[i % 3], toneMapped: false }));
    bulb.position.set(Math.cos(ang) * rad, 0.14 + frac * 0.44, Math.sin(ang) * rad);
    roofTree.add(bulb);
  }

  const ropeMat = new THREE.MeshBasicMaterial({ color: 0xd6d3d1 });
  const ropeGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.68, 6);
  [1, -1].forEach((side) => {
    const rope = new THREE.Mesh(ropeGeo, ropeMat);
    rope.position.set(side * 0.28, 0.16, 0);
    rope.rotation.z = side * 0.96;
    roofTree.add(rope);
  });
  xmasCarGroup.add(roofTree);

  const wreath = new THREE.Group();
  wreath.position.set(anchors.grille.x, anchors.grille.y, anchors.grille.z + 0.045);

  const wRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.135, 0.036, 8, 18),
    new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.85 })
  );
  wreath.add(wRing);

  const bowMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 });
  const bowL = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.045, 0.03), bowMat);
  bowL.position.set(-0.04, 0.13, 0.03);
  bowL.rotation.z = 0.35;
  const bowR = bowL.clone();
  bowR.position.x = 0.04;
  bowR.rotation.z = -0.35;
  const bowC = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), bowMat);
  bowC.position.set(0, 0.13, 0.035);
  wreath.add(bowL, bowR, bowC);

  xmasCarGroup.add(wreath);
  xmasCarGroup.visible = isXmasActive();
  stage.add(xmasCarGroup);
}

function createCarSnowTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);
  const g = ctx.createRadialGradient(64, 64, 18, 64, 64, 62);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 0.94)');
  g.addColorStop(0.62, 'rgba(244, 249, 255, 0.84)');
  g.addColorStop(0.86, 'rgba(235, 244, 255, 0.36)');
  g.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildCarSnowOverlay(stage) {
  if (carSnowGroup && carSnowGroup.parent) carSnowGroup.parent.remove(carSnowGroup);
  const anchors = detectCarAnchors(stage);
  carSnowGroup = new THREE.Group();

  carSnowMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    map: createCarSnowTexture(),
    transparent: true,
    opacity: 0.88,
    roughness: 0.96,
    metalness: 0.0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    fog: true
  });

  // Tavan kar katmanı
  const roofPatch = new THREE.Mesh(new THREE.PlaneGeometry(1.16, 1.48, 6, 6), carSnowMat);
  const vertices = roofPatch.geometry.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    vertices.setZ(i, -0.11 * vertices.getX(i) ** 2 - 0.075 * vertices.getY(i) ** 2);
  }
  roofPatch.geometry.computeVertexNormals();
  roofPatch.rotation.x = -Math.PI / 2;
  roofPatch.position.set(anchors.roof.x, anchors.roof.y + 0.016, anchors.roof.z - 0.06);
  carSnowGroup.add(roofPatch);

  // Kaput kar katmanı (hafif öne eğimli)
  const hoodPatch = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 0.88), carSnowMat);
  hoodPatch.rotation.x = -Math.PI / 2 + anchors.hoodSlope;
  hoodPatch.position.set(anchors.hood.x, anchors.hood.y + 0.022, anchors.hood.z - 0.04);
  carSnowGroup.add(hoodPatch);

  // Arka tavan spoyler / bagaj üstü kar serpintisi
  const rearPatch = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 0.42), carSnowMat);
  rearPatch.rotation.x = -Math.PI / 2 - 0.22;
  rearPatch.position.set(0, anchors.roof.y - 0.06, anchors.roof.z - 0.82);
  carSnowGroup.add(rearPatch);

  const weather = getEffectiveWeather();
  carSnowGroup.visible = weather === 'snow' || isXmasSnowForced();
  stage.add(carSnowGroup);
}

function syncXmasVisibility() {
  const active = isXmasActive();
  const isDrive = effectiveGear === 'drive';
  const osmOn = isOsmRoadEffective();
  if (xmasParkGroup) xmasParkGroup.visible = active && !isDrive;
  if (xmasFireworks) xmasFireworks.visible = active && !isDrive;
  if (xmasCarGroup) xmasCarGroup.visible = active;
  if (xmasTreeLights) xmasTreeLights.visible = active && !osmOn;
  if (active && osmOn && !osmRoundaboutXmasGroup) buildOsmRoundaboutXmasTrees();
  if (osmRoundaboutXmasGroup) osmRoundaboutXmasGroup.visible = active && osmOn;
  for (let i = 0; i < xmasLampGroups.length; i++) {
    xmasLampGroups[i].visible = active && !osmOn;
  }
  if (!active) {
    if (parkRingMat) parkRingMat.color.setHex(isDarkEffective() ? 0x3b82f6 : 0x2563eb);
    if (shopGlowMat) shopGlowMat.color.setHex(0xffd27d);
  }
}

function updateXmasAnimations(dt) {
  if (!isXmasActive()) return;
  const dark = isDarkEffective();
  const isDrive = effectiveGear === 'drive';

  for (let i = 0; i < xmasTwinkleMats.length; i++) {
    const entry = xmasTwinkleMats[i];
    const wave = 0.68 + 0.32 * Math.sin(animClockSec * entry.speed + entry.phase);
    entry.mat.color.copy(entry.baseColor).multiplyScalar(dark ? wave * 1.15 : wave * 0.95);
  }

  if (!isDrive && parkRingMat) {
    const cyc = (animClockSec * 0.35) % 3;
    const idxA = Math.floor(cyc);
    const idxB = (idxA + 1) % 3;
    xmasParkGlowColor.setHex(xmasPaletteColors[idxA]);
    tmpColor.setHex(xmasPaletteColors[idxB]);
    parkRingMat.color.copy(xmasParkGlowColor).lerp(tmpColor, cyc - idxA);
    parkRingMat.opacity = dark ? 0.56 : 0.48;
  }

  if (isDrive && shopGlowMat && (dark || getEffectiveWeather() === 'fog' || getEffectiveWeather() === 'storm')) {
    const mix = 0.5 + 0.5 * Math.sin(animClockSec * 1.1);
    shopGlowMat.color.copy(xmasShopGold).lerp(xmasShopRed, mix * 0.65);
  } else if (shopGlowMat) {
    shopGlowMat.color.setHex(0xffd27d);
  }

  if (!isDrive && xmasFireworks && xmasFwPosAttr && xmasFwColAttr) {
    const posArr = xmasFwPosAttr.array;
    const colArr = xmasFwColAttr.array;
    const colBoost = dark ? 1.0 : 0.65;

    for (let b = 0; b < xmasFwBursts.length; b++) {
      const burst = xmasFwBursts[b];
      if (burst.wait > 0) {
        burst.wait -= dt;
        for (let k = 0; k < burst.count; k++) {
          const idx = (burst.offset + k) * 3;
          posArr[idx + 1] = -80;
          colArr[idx] = 0; colArr[idx + 1] = 0; colArr[idx + 2] = 0;
        }
        continue;
      }
      burst.age += dt;
      if (burst.age >= burst.duration) {
        resetFireworkBurst(burst, false);
        continue;
      }
      const fade = Math.pow(1 - burst.age / burst.duration, 1.45) * colBoost;
      const gravityDrop = 0.5 * 1.25 * burst.age * burst.age;
      for (let k = 0; k < burst.count; k++) {
        const vel = burst.vels[k];
        const idx = (burst.offset + k) * 3;
        posArr[idx] = burst.cx + vel.x * burst.age;
        posArr[idx + 1] = burst.cy + vel.y * burst.age - gravityDrop;
        posArr[idx + 2] = burst.cz + vel.z * burst.age;
        colArr[idx] = burst.color.r * fade;
        colArr[idx + 1] = burst.color.g * fade;
        colArr[idx + 2] = burst.color.b * fade;
      }
    }
    xmasFwPosAttr.needsUpdate = true;
    xmasFwColAttr.needsUpdate = true;
  }
}

/* =========================
   OSM / TESLA SOKAK AĞI V2 (SPLINE YOLLAR + DÖNER KAVŞAK + YEŞİL ALAN + MİMARİ BİNA + TRAFİK)
========================= */
function createUrbanPaverTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#aeb7c4';
  ctx.fillRect(0, 0, 128, 128);

  for (let y = 0; y < 128; y += 16) {
    const rowShift = ((y / 16) % 2) * 16;
    for (let x = -16; x < 144; x += 32) {
      const n = hashNoise(x * 0.37, y * 0.53);
      const v = Math.round(166 + (n - 0.5) * 20);
      ctx.fillStyle = `rgb(${v},${v + 3},${v + 8})`;
      ctx.fillRect(x + rowShift + 1, y + 1, 30, 14);
    }
    ctx.fillStyle = 'rgba(30, 41, 59, 0.16)';
    ctx.fillRect(0, y, 128, 1);
  }
  for (let i = 0; i < 240; i++) {
    const gx = Math.floor(hashNoise(i, 1.9) * 128);
    const gy = Math.floor(hashNoise(i, 4.7) * 128);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.07)';
    ctx.fillRect(gx, gy, 2, 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(220, 220);
  return tex;
}

function createGrassTexture(kind) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');

  if (kind === 'forest') {
    ctx.fillStyle = '#2d5a34';
    ctx.fillRect(0, 0, 128, 128);
  } else if (kind === 'pitch') {
    ctx.fillStyle = '#3f8545';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.065)';
    for (let y = 0; y < 128; y += 32) {
      ctx.fillRect(0, y, 128, 16);
    }
  } else {
    ctx.fillStyle = '#3d7640';
    ctx.fillRect(0, 0, 128, 128);
  }

  for (let i = 0; i < 420; i++) {
    const x = hashNoise(i * 1.3, 2.1) * 128;
    const y = hashNoise(i * 2.7, 5.9) * 128;
    const r = 1.5 + hashNoise(i, 8.4) * (kind === 'forest' ? 6.5 : 4.2);
    const bright = hashNoise(i, 3.3) > 0.5;
    if (kind === 'forest') {
      ctx.fillStyle = bright ? 'rgba(66, 118, 64, 0.22)' : 'rgba(20, 48, 28, 0.26)';
    } else if (kind === 'pitch') {
      ctx.fillStyle = bright ? 'rgba(104, 182, 92, 0.14)' : 'rgba(36, 92, 42, 0.14)';
    } else {
      ctx.fillStyle = bright ? 'rgba(95, 164, 82, 0.20)' : 'rgba(34, 78, 38, 0.20)';
    }
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createOsmFacadeMaterials() {
  const texList = [];
  const mats = [];

  // 4 Üst Kat Cephe Stili (512x512 -> 12.8m genişlik = 4 aks x 3.2m, 12.0m yükseklik = 4 kat x 3.0m)
  const styles = [
    {
      name: 'ModernApartman',
      bg: '#dfd9cf',
      band: '#c9c2b6',
      frame: '#334155',
      sill: '#f1ede6',
      balcony: 'rgba(30, 41, 59, 0.58)',
      rail: '#1e293b',
      winW: 74, winH: 76, hasBalcony: true, mullion: true
    },
    {
      name: 'KlasikIstanbul',
      bg: '#e5d4be',
      band: '#cfb99d',
      frame: '#f8fafc',
      sill: '#fffbeb',
      balcony: 'rgba(71, 56, 44, 0.48)',
      rail: '#292524',
      winW: 54, winH: 72, hasBalcony: true, mullion: false
    },
    {
      name: 'TuglaKonut',
      bg: '#cfa78e',
      band: '#b88c72',
      frame: '#f1f5f9',
      sill: '#e7e5e4',
      balcony: 'rgba(41, 37, 36, 0.45)',
      rail: '#27272a',
      winW: 58, winH: 70, hasBalcony: false, mullion: true
    },
    {
      name: 'OfisRezidans',
      bg: '#cbd5e1',
      band: '#94a3b8',
      frame: '#1e293b',
      sill: '#475569',
      balcony: 'rgba(15, 23, 42, 0.35)',
      rail: '#0f172a',
      winW: 96, winH: 84, hasBalcony: false, mullion: true
    }
  ];

  for (let s = 0; s < styles.length; s++) {
    const st = styles[s];
    const dc = document.createElement('canvas');
    dc.width = 512; dc.height = 512;
    const d = dc.getContext('2d');

    const ec = document.createElement('canvas');
    ec.width = 512; ec.height = 512;
    const e = ec.getContext('2d');
    e.fillStyle = '#000000';
    e.fillRect(0, 0, 512, 512);

    d.fillStyle = st.bg;
    d.fillRect(0, 0, 512, 512);

    // Hafif sıva / tuğla mikro dokusu
    for (let y = 0; y < 512; y += 8) {
      d.fillStyle = (y / 8) % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(15,23,42,0.035)';
      d.fillRect(0, y, 512, 4);
    }

    // 4 kat (her kat 128px = 3.0m) x 4 pencere aksı (her aks 128px = 3.2m)
    for (let fl = 0; fl < 4; fl++) {
      const fy = fl * 128;
      // Kat silmesi & döşeme gölgesi
      d.fillStyle = st.band;
      d.fillRect(0, fy + 114, 512, 14);
      d.fillStyle = 'rgba(15, 23, 42, 0.18)';
      d.fillRect(0, fy + 123, 512, 5);
      d.fillStyle = 'rgba(255, 255, 255, 0.24)';
      d.fillRect(0, fy + 113, 512, 2);

      for (let bay = 0; bay < 4; bay++) {
        const bx = bay * 128;
        const wx = bx + Math.round((128 - st.winW) * 0.5);
        const wy = fy + 20;

        // Pencere dış sövesi / çerçevesi
        d.fillStyle = st.frame;
        d.fillRect(wx - 3, wy - 3, st.winW + 6, st.winH + 6);

        // Cam gradyanı
        const wg = d.createLinearGradient(wx, wy, wx, wy + st.winH);
        wg.addColorStop(0.0, '#162130');
        wg.addColorStop(0.5, '#273649');
        wg.addColorStop(1.0, '#3b4e63');
        d.fillStyle = wg;
        d.fillRect(wx, wy, st.winW, st.winH);

        // Cam gökyüzü yansıması + kayıtlar
        d.fillStyle = 'rgba(186, 230, 253, 0.18)';
        d.fillRect(wx + 4, wy + 4, Math.round(st.winW * 0.34), st.winH - 10);
        if (st.mullion) {
          d.fillStyle = st.frame;
          d.fillRect(wx + Math.round(st.winW * 0.5) - 1, wy, 3, st.winH);
        }
        d.fillStyle = st.frame;
        d.fillRect(wx, wy + Math.round(st.winH * 0.38), st.winW, 2);

        // Denizlik
        d.fillStyle = st.sill;
        d.fillRect(wx - 5, wy + st.winH + 2, st.winW + 10, 5);

        // Balkon korkuluk bandı
        if (st.hasBalcony && (bay % 2 === (fl % 2) || s === 0)) {
          const by = fy + 84;
          d.fillStyle = st.balcony;
          d.fillRect(bx + 10, by, 108, 30);
          d.fillStyle = st.rail;
          d.fillRect(bx + 8, by, 112, 3);
          for (let rx = bx + 14; rx <= bx + 114; rx += 10) {
            d.fillRect(rx, by + 3, 2, 27);
          }
        }

        // Gece pencere ışığı (~%34 doluluk: sıcak amber + hafif soğuk beyaz)
        const rnd = hashNoise((s + 1) * 19.7 + bay * 7.3, fl * 11.1 + s * 3.9);
        if (rnd > 0.65) {
          const eg = e.createLinearGradient(wx, wy, wx, wy + st.winH);
          if (rnd > 0.89) {
            eg.addColorStop(0.0, '#e0f2fe');
            eg.addColorStop(1.0, '#93c5fd');
          } else if (rnd > 0.76) {
            eg.addColorStop(0.0, '#fff4cc');
            eg.addColorStop(1.0, '#f59e0b');
          } else {
            eg.addColorStop(0.0, '#fde68a');
            eg.addColorStop(1.0, '#d97706');
          }
          e.fillStyle = eg;
          e.fillRect(wx + 2, wy + 2, st.winW - 4, st.winH - 6);
          if (st.mullion) {
            e.fillStyle = '#000000';
            e.fillRect(wx + Math.round(st.winW * 0.5) - 1, wy, 3, st.winH);
          }
        }
      }
    }

    const diffTex = new THREE.CanvasTexture(dc);
    diffTex.colorSpace = THREE.SRGBColorSpace;
    diffTex.wrapS = THREE.RepeatWrapping;
    diffTex.wrapT = THREE.RepeatWrapping;

    const emTex = new THREE.CanvasTexture(ec);
    emTex.colorSpace = THREE.SRGBColorSpace;
    emTex.wrapS = THREE.RepeatWrapping;
    emTex.wrapT = THREE.RepeatWrapping;

    texList.push(diffTex, emTex);
    mats.push(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: diffTex,
      emissive: new THREE.Color(0xffe4a8),
      emissiveMap: emTex,
      emissiveIntensity: 0.0,
      vertexColors: true,
      roughness: s === 3 ? 0.48 : 0.82,
      metalness: s === 3 ? 0.24 : 0.06,
      fog: true
    }));
  }

  // Materyal 4: Zemin Kat (Alt yarı v=0..0.48 -> Ticari Dükkan/Vitrin, Üst yarı v=0.52..1.0 -> Konut Taş Subasman/Giriş)
  // Not: Canvas y=0 -> UV v=1.0, Canvas y=256 -> UV v=0.0
  const gc = document.createElement('canvas');
  gc.width = 512; gc.height = 256;
  const gd = gc.getContext('2d');
  const gec = document.createElement('canvas');
  gec.width = 512; gec.height = 256;
  const ge = gec.getContext('2d');
  ge.fillStyle = '#000000';
  ge.fillRect(0, 0, 512, 256);

  // Üst yarı (Canvas y=0..124 -> UV v=0.52..1.0): Konut taş subasman + bina girişi
  gd.fillStyle = '#9ca3af';
  gd.fillRect(0, 0, 512, 128);
  for (let y = 4; y < 124; y += 20) {
    for (let x = 0; x < 512; x += 48) {
      const sh = ((y / 20) % 2) * 24;
      gd.fillStyle = hashNoise(x, y) > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)';
      gd.fillRect((x + sh) % 512, y, 46, 18);
    }
  }
  for (let bx = 0; bx < 512; bx += 128) {
    if (bx === 128 || bx === 384) {
      // Apartman giriş kapısı
      gd.fillStyle = '#1e293b';
      gd.fillRect(bx + 38, 22, 52, 102);
      gd.fillStyle = '#334155';
      gd.fillRect(bx + 44, 28, 40, 92);
      gd.fillStyle = '#93c5fd';
      gd.fillRect(bx + 48, 34, 32, 26);
      ge.fillStyle = '#fde68a';
      ge.fillRect(bx + 48, 34, 32, 26);
    } else {
      // Zemin kat yüksek pencere
      gd.fillStyle = '#334155';
      gd.fillRect(bx + 36, 26, 56, 56);
      gd.fillStyle = '#1e293b';
      gd.fillRect(bx + 40, 30, 48, 48);
      if (bx === 0) {
        ge.fillStyle = '#fcd34d';
        ge.fillRect(bx + 41, 31, 46, 46);
      }
    }
  }
  // Taban AO gölgesi (y=98..126 -> v=0.51..0.62)
  const aoRes = gd.createLinearGradient(0, 96, 0, 127);
  aoRes.addColorStop(0.0, 'rgba(15,23,42,0.0)');
  aoRes.addColorStop(1.0, 'rgba(15,23,42,0.44)');
  gd.fillStyle = aoRes;
  gd.fillRect(0, 96, 512, 32);

  // Alt yarı (Canvas y=128..256 -> UV v=0.0..0.50): Ticari Dükkan / Vitrin / Tente
  gd.fillStyle = '#334155';
  gd.fillRect(0, 128, 512, 128);
  const awningCols = ['#991b1b', '#1e3a8a', '#065f46', '#92400e'];
  for (let bx = 0; bx < 512; bx += 128) {
    const idx = bx / 128;
    // Tabela bandı + tente
    gd.fillStyle = '#1e293b';
    gd.fillRect(bx + 6, 134, 116, 18);
    gd.fillStyle = awningCols[idx % 4];
    gd.fillRect(bx + 6, 152, 116, 14);
    // Geniş dükkan vitrin camı
    const sg = gd.createLinearGradient(bx, 166, bx, 244);
    sg.addColorStop(0.0, '#1e293b');
    sg.addColorStop(0.4, '#334155');
    sg.addColorStop(1.0, '#475569');
    gd.fillStyle = sg;
    gd.fillRect(bx + 10, 166, 108, 76);
    gd.fillStyle = '#0f172a';
    gd.fillRect(bx + 62, 166, 4, 76);

    // Gece aydınlık ticari vitrin ışığı (%85 aktif, üst katlardan daha sıcak/parlak)
    const segG = ge.createLinearGradient(bx, 168, bx, 242);
    segG.addColorStop(0.0, idx % 2 === 0 ? '#fffbeb' : '#fef3c7');
    segG.addColorStop(1.0, idx % 2 === 0 ? '#fbbf24' : '#f59e0b');
    ge.fillStyle = segG;
    ge.fillRect(bx + 12, 168, 48, 70);
    ge.fillRect(bx + 68, 168, 48, 70);
  }
  const aoShop = gd.createLinearGradient(0, 228, 0, 256);
  aoShop.addColorStop(0.0, 'rgba(0,0,0,0.0)');
  aoShop.addColorStop(1.0, 'rgba(0,0,0,0.48)');
  gd.fillStyle = aoShop;
  gd.fillRect(0, 228, 512, 28);

  const gDiff = new THREE.CanvasTexture(gc);
  gDiff.colorSpace = THREE.SRGBColorSpace;
  gDiff.wrapS = THREE.RepeatWrapping;
  gDiff.wrapT = THREE.ClampToEdgeWrapping;

  const gEm = new THREE.CanvasTexture(gec);
  gEm.colorSpace = THREE.SRGBColorSpace;
  gEm.wrapS = THREE.RepeatWrapping;
  gEm.wrapT = THREE.ClampToEdgeWrapping;

  texList.push(gDiff, gEm);
  mats.push(new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: gDiff,
    emissive: new THREE.Color(0xffe6ad),
    emissiveMap: gEm,
    emissiveIntensity: 0.0,
    vertexColors: true,
    roughness: 0.72,
    metalness: 0.12,
    fog: true
  }));

  // Materyal 5: Kırma Çatı Kiremit / Metal Kenet Dokusu
  const rc = document.createElement('canvas');
  rc.width = 128; rc.height = 128;
  const rd = rc.getContext('2d');
  rd.fillStyle = '#9a4a38';
  rd.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 16) {
    rd.fillStyle = 'rgba(0,0,0,0.22)';
    rd.fillRect(0, y + 13, 128, 3);
    rd.fillStyle = 'rgba(255,255,255,0.10)';
    rd.fillRect(0, y, 128, 2);
    for (let x = 0; x < 128; x += 16) {
      rd.fillStyle = (x / 16) % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)';
      rd.fillRect(x, y, 8, 13);
    }
  }
  const rTex = new THREE.CanvasTexture(rc);
  rTex.colorSpace = THREE.SRGBColorSpace;
  rTex.wrapS = THREE.RepeatWrapping;
  rTex.wrapT = THREE.RepeatWrapping;
  texList.push(rTex);
  mats.push(new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: rTex,
    vertexColors: true,
    roughness: 0.84,
    metalness: 0.08,
    fog: true
  }));

  // Materyal 6: Düz Teras Çatı & Klima/Asansör Kulesi Dokusu
  const fc = document.createElement('canvas');
  fc.width = 128; fc.height = 128;
  const fd = fc.getContext('2d');
  fd.fillStyle = '#8b95a3';
  fd.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 32) {
    fd.fillStyle = 'rgba(15,23,42,0.14)';
    fd.fillRect(0, y, 128, 2);
    fd.fillRect(y, 0, 2, 128);
  }
  for (let i = 0; i < 200; i++) {
    const gx = Math.floor(hashNoise(i, 2.3) * 128);
    const gy = Math.floor(hashNoise(i, 6.1) * 128);
    fd.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.09)';
    fd.fillRect(gx, gy, 2, 2);
  }
  const fTex = new THREE.CanvasTexture(fc);
  fTex.colorSpace = THREE.SRGBColorSpace;
  fTex.wrapS = THREE.RepeatWrapping;
  fTex.wrapT = THREE.RepeatWrapping;
  texList.push(fTex);
  mats.push(new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: fTex,
    vertexColors: true,
    roughness: 0.9,
    metalness: 0.06,
    fog: true
  }));

  return { mats, texList };
}

function buildFourTreeGeos() {
  // 0: Katmanlı Konik Çam / Servi
  const c1 = new THREE.ConeGeometry(1.15, 2.1, 8); c1.translate(0, 2.15, 0);
  const c2 = new THREE.ConeGeometry(0.92, 1.85, 8); c2.translate(0, 3.15, 0);
  const c3 = new THREE.ConeGeometry(0.64, 1.5, 8); c3.translate(0, 4.05, 0);
  const pineGeo = mergeNonIndexedGeos([c1, c2, c3]);
  c1.dispose(); c2.dispose(); c3.dispose();

  // 1: Dolgun Yuvarlak Yapraklı Ağaç (3 loblu doğal taç)
  const l1 = new THREE.IcosahedronGeometry(1.32, 1); l1.translate(0, 2.75, 0);
  const l2 = new THREE.IcosahedronGeometry(0.95, 1); l2.translate(0.62, 2.45, 0.35);
  const l3 = new THREE.IcosahedronGeometry(0.9, 1); l3.translate(-0.55, 2.5, -0.4);
  const leafyGeo = mergeNonIndexedGeos([l1, l2, l3]);
  l1.dispose(); l2.dispose(); l3.dispose();

  // 2: İki Kademeli Geniş Gölgelikli Çınar / Meşe
  const w1 = new THREE.CylinderGeometry(1.35, 1.75, 1.15, 9); w1.translate(0, 2.45, 0);
  const w2 = new THREE.DodecahedronGeometry(1.38, 1); w2.scale(1.25, 0.78, 1.25); w2.translate(0, 3.35, 0);
  const wideGeo = mergeNonIndexedGeos([w1, w2]);
  w1.dispose(); w2.dispose();

  // 3: Alçak Doğal Çalı Kümesi (gövdesiz, doğrudan zemine oturan 3 öbek)
  const s1 = new THREE.DodecahedronGeometry(0.72, 1); s1.scale(1.15, 0.72, 1.15); s1.translate(0, 0.46, 0);
  const s2 = new THREE.DodecahedronGeometry(0.54, 1); s2.scale(1.1, 0.68, 1.1); s2.translate(0.48, 0.36, 0.24);
  const s3 = new THREE.DodecahedronGeometry(0.5, 1); s3.scale(1.1, 0.68, 1.1); s3.translate(-0.44, 0.34, -0.22);
  const shrubGeo = mergeNonIndexedGeos([s1, s2, s3]);
  s1.dispose(); s2.dispose(); s3.dispose();

  return [pineGeo, leafyGeo, wideGeo, shrubGeo];
}

function buildLoftedMesh(stations, closeEnds = true) {
  const pos = [];
  const pushTri = (a, b, c) => {
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };

  for (let s = 0; s < stations.length - 1; s++) {
    const st0 = stations[s];
    const st1 = stations[s + 1];
    const n = st0.length;
    for (let k = 0; k < n; k++) {
      const kn = (k + 1) % n;
      const a = st0[k], b = st0[kn], c = st1[kn], d = st1[k];
      pushTri(a, b, c);
      pushTri(a, c, d);
    }
  }

  if (closeEnds && stations.length >= 2) {
    const first = stations[0];
    for (let k = 1; k < first.length - 1; k++) {
      pushTri(first[0], first[k + 1], first[k]);
    }
    const last = stations[stations.length - 1];
    for (let k = 1; k < last.length - 1; k++) {
      pushTri(last[0], last[k], last[k + 1]);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

function mergeNonIndexedGeos(geos) {
  let totalVerts = 0;
  const nonIdx = geos.map((g) => {
    const ni = g.index ? g.toNonIndexed() : g;
    totalVerts += ni.attributes.position.count;
    return ni;
  });
  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  let off = 0;
  for (let i = 0; i < nonIdx.length; i++) {
    const g = nonIdx[i];
    if (!g.attributes.normal) g.computeVertexNormals();
    pos.set(g.attributes.position.array, off);
    norm.set(g.attributes.normal.array, off);
    off += g.attributes.position.count * 3;
    if (g !== geos[i]) g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  return out;
}

function getSculptedWheelGeo() {
  if (sculptedWheelGeoCache) return sculptedWheelGeoCache;
  const tire = new THREE.CylinderGeometry(0.295, 0.295, 0.19, 14).toNonIndexed();
  const rim = new THREE.CylinderGeometry(0.185, 0.185, 0.205, 10).toNonIndexed();
  const hub = new THREE.CylinderGeometry(0.06, 0.06, 0.22, 8).toNonIndexed();
  const parts = [
    { geo: tire, hex: 0x181c22 },
    { geo: rim, hex: 0x94a3b8 },
    { geo: hub, hex: 0x475569 }
  ];
  let totalVerts = 0;
  parts.forEach((p) => { totalVerts += p.geo.attributes.position.count; });
  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  const col = new Float32Array(totalVerts * 3);
  let off = 0;
  const c = new THREE.Color();
  parts.forEach((p) => {
    const cnt = p.geo.attributes.position.count;
    pos.set(p.geo.attributes.position.array, off);
    norm.set(p.geo.attributes.normal.array, off);
    c.setHex(p.hex);
    for (let i = 0; i < cnt; i++) {
      col[off + i * 3] = c.r;
      col[off + i * 3 + 1] = c.g;
      col[off + i * 3 + 2] = c.b;
    }
    off += cnt * 3;
    p.geo.dispose();
  });
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  sculptedWheelGeoCache = out;
  return out;
}

function getSculptedCarGeos() {
  if (sculptedCarCache) return sculptedCarCache;
  const bodyGeos = [];
  const cabGeos = [];
  const snowGeos = [];

  for (let p = 0; p < TRAFFIC_PROFILES.length; p++) {
    const prof = TRAFFIC_PROFILES[p];
    const L = prof.lBody;
    const W = prof.w;
    const yBase = 0.21;
    const bodyTop = yBase + prof.hBody;
    const roofTop = bodyTop + prof.hCab;
    const isHatch = prof.name === 'Hatchback';
    const isSuv = prof.name === 'SUV';
    const isCoupe = prof.name === 'Coupe';
    const isVan = prof.name === 'Van';

    const cowlZ = isVan ? 0.34 * L : (isCoupe ? 0.16 * L : 0.21 * L);
    const trunkZ = isHatch || isSuv || isVan ? -0.44 * L : -0.33 * L;
    const roofFZ = isVan ? 0.20 * L : (isCoupe ? 0.02 * L : 0.07 * L);
    const roofRZ = isVan ? -0.38 * L : (isHatch ? -0.29 * L : (isSuv ? -0.32 * L : -0.19 * L));
    const noseH = yBase + prof.hBody * (isVan ? 0.84 : (isSuv ? 0.78 : 0.66));
    const tailH = yBase + prof.hBody * (isHatch || isSuv || isVan ? 0.94 : 0.88);

    const makeRing = (z, yB, yM, yT, wB, wM, wT) => [
      [wB, yB, z],
      [wM, yM, z],
      [wT, yT, z],
      [-wT, yT, z],
      [-wM, yM, z],
      [-wB, yB, z]
    ];

    const bodyStations = [
      makeRing(-0.50 * L, yBase + 0.06, yBase + prof.hBody * 0.44, tailH * 0.84, 0.41 * W, 0.45 * W, 0.43 * W),
      makeRing(-0.46 * L, yBase, yBase + prof.hBody * 0.56, tailH, 0.46 * W, 0.49 * W, 0.46 * W),
      makeRing(trunkZ, yBase, yBase + prof.hBody * 0.62, bodyTop, 0.48 * W, 0.50 * W, 0.47 * W),
      makeRing(cowlZ, yBase, yBase + prof.hBody * 0.62, bodyTop, 0.48 * W, 0.50 * W, 0.47 * W),
      makeRing(0.35 * L, yBase, yBase + prof.hBody * 0.56, bodyTop * 0.89, 0.46 * W, 0.49 * W, 0.45 * W),
      makeRing(0.46 * L, yBase + 0.01, yBase + prof.hBody * 0.46, noseH, 0.43 * W, 0.46 * W, 0.42 * W),
      makeRing(0.50 * L, yBase + 0.06, yBase + prof.hBody * 0.34, noseH * 0.78, 0.38 * W, 0.41 * W, 0.37 * W)
    ];
    bodyGeos.push(buildLoftedMesh(bodyStations, true));

    const cabBaseY = bodyTop - 0.03;
    const makeCabRing = (z, yT, wB, wT) => [
      [wB, cabBaseY, z],
      [wT, yT, z],
      [-wT, yT, z],
      [-wB, cabBaseY, z]
    ];
    const wCabBase = Math.min(0.46 * W, prof.wCab * 0.5);
    const wCabRoof = wCabBase * (isVan ? 0.88 : 0.80);

    const cabStations = [
      makeCabRing(trunkZ + 0.02, cabBaseY + 0.04, wCabBase * 0.96, wCabBase * 0.93),
      makeCabRing(roofRZ, roofTop, wCabBase, wCabRoof),
      makeCabRing(roofFZ, roofTop, wCabBase, wCabRoof),
      makeCabRing(cowlZ - 0.02, cabBaseY + 0.04, wCabBase * 0.98, wCabBase * 0.94)
    ];
    const cabMain = buildLoftedMesh(cabStations, true);

    const mirrorL = new THREE.BoxGeometry(0.11, 0.075, 0.16);
    mirrorL.translate(0.51 * W, bodyTop + 0.055, cowlZ - 0.14);
    const mirrorR = new THREE.BoxGeometry(0.11, 0.075, 0.16);
    mirrorR.translate(-0.51 * W, bodyTop + 0.055, cowlZ - 0.14);
    const mergedCab = mergeNonIndexedGeos([cabMain, mirrorL, mirrorR]);
    cabMain.dispose();
    mirrorL.dispose();
    mirrorR.dispose();
    cabGeos.push(mergedCab);

    // Karlı modda araç üst yüzeyi (tavan + kaput + bagaj) hafif kar katmanı
    const snowParts = [];
    const roofLen = Math.max(0.6, roofFZ - roofRZ);
    const roofSnow = new THREE.BoxGeometry(wCabRoof * 1.82, 0.055, roofLen * 0.94);
    roofSnow.translate(0, roofTop + 0.028, (roofFZ + roofRZ) * 0.5);
    snowParts.push(roofSnow);

    const hoodLen = Math.max(0.45, 0.43 * L - cowlZ);
    const hoodSnow = new THREE.BoxGeometry(W * 0.78, 0.045, hoodLen * 0.88);
    hoodSnow.rotateX(Math.atan2(bodyTop - noseH, 0.46 * L - cowlZ));
    hoodSnow.translate(0, (bodyTop + noseH) * 0.5 + 0.022, cowlZ + hoodLen * 0.48);
    snowParts.push(hoodSnow);

    if (!isHatch && !isSuv && !isVan) {
      const trunkLen = Math.max(0.28, Math.abs(-0.46 * L - trunkZ));
      const trunkSnow = new THREE.BoxGeometry(W * 0.76, 0.042, trunkLen * 0.84);
      trunkSnow.rotateX(-Math.atan2(bodyTop - tailH, trunkLen));
      trunkSnow.translate(0, (bodyTop + tailH) * 0.5 + 0.02, trunkZ - trunkLen * 0.45);
      snowParts.push(trunkSnow);
    }

    const mergedSnow = mergeNonIndexedGeos(snowParts);
    snowParts.forEach((g) => g.dispose());
    snowGeos.push(mergedSnow);
  }

  sculptedCarCache = { bodyGeos, cabGeos, snowGeos };
  return sculptedCarCache;
}

function buildOsmScene() {
  osmGroup = new THREE.Group();

  osmPaverTex = createUrbanPaverTexture();
  osmGroundMat = new THREE.MeshStandardMaterial({
    color: 0x454e5e,
    map: osmPaverTex,
    roughness: 0.93,
    metalness: 0.02,
    envMapIntensity: 0.15,
    emissive: new THREE.Color(0x1e2430),
    emissiveIntensity: 0.45,
    fog: true
  });
  osmGroundMesh = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), osmGroundMat);
  osmGroundMesh.rotation.x = -Math.PI / 2;
  osmGroundMesh.position.y = -0.22;


  osmRotGroup = new THREE.Group();
  osmWorldGroup = new THREE.Group();
  osmWorldGroup.add(osmGroundMesh);
  osmRotGroup.add(osmWorldGroup);
  osmGroup.add(osmRotGroup);

  osmSidewalkMat = new THREE.MeshStandardMaterial({
    color: 0x525c6e,
    map: osmPaverTex,
    roughness: 0.9,
    metalness: 0.02,
    envMapIntensity: 0.16,
    emissive: new THREE.Color(0x232a37),
    emissiveIntensity: 0.42,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
    fog: true
  });

  osmForestTex = createGrassTexture('forest');
  osmGrassTex = createGrassTexture('park');
  osmPitchTex = createGrassTexture('pitch');

  osmForestMat = new THREE.MeshStandardMaterial({
    color: 0x2d5e36,
    map: osmForestTex,
    roughness: 0.94,
    metalness: 0.0,
    emissive: new THREE.Color(0x0f2416),
    emissiveIntensity: 0.42,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
    side: THREE.DoubleSide,
    fog: true
  });
  osmGrassMat = new THREE.MeshStandardMaterial({
    color: 0x3b7a42,
    map: osmGrassTex,
    roughness: 0.92,
    metalness: 0.0,
    emissive: new THREE.Color(0x142e1b),
    emissiveIntensity: 0.42,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
    side: THREE.DoubleSide,
    fog: true
  });
  osmPitchMat = new THREE.MeshStandardMaterial({
    color: 0x438a4b,
    map: osmPitchTex,
    roughness: 0.88,
    metalness: 0.0,
    emissive: new THREE.Color(0x16331e),
    emissiveIntensity: 0.4,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
    side: THREE.DoubleSide,
    fog: true
  });

  osmAsphaltTex = createAsphaltTexture();
  osmAsphaltTex.repeat.set(1, 1);

  osmRoadMat = new THREE.MeshStandardMaterial({
    color: 0x222834,
    map: osmAsphaltTex,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.1,
    fog: true
  });
  osmEdgeMat = new THREE.MeshBasicMaterial({
    color: 0xdbe4ef,
    transparent: true,
    opacity: 0.9,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    toneMapped: false,
    fog: true
  });
  osmCenterMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.92,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
    toneMapped: false,
    fog: true
  });
  osmLaneDashMat = new THREE.MeshBasicMaterial({
    color: 0xf8fafc,
    transparent: true,
    opacity: 0.92,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
    toneMapped: false,
    fog: true
  });
  osmArrowMat = new THREE.MeshBasicMaterial({
    color: 0xf8fafc,
    transparent: true,
    opacity: 0.95,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
    toneMapped: false,
    fog: true
  });

  osmSeaTex = createWaterTexture();
  osmSeaTex.repeat.set(20, 20);
  osmSeaMat = new THREE.MeshStandardMaterial({
    color: 0x0a2540,
    map: osmSeaTex,
    roughness: 0.24,
    metalness: 0.38,
    envMapIntensity: 0.8,
    side: THREE.DoubleSide,
    fog: true
  });

  osmCoastFallbackGroup = new THREE.Group();
  osmSeaFallbackMesh = new THREE.Mesh(new THREE.PlaneGeometry(180, 280), osmSeaMat);
  osmSeaFallbackMesh.rotation.x = -Math.PI / 2;
  osmSeaFallbackMesh.position.set(-100, -0.14, 20);
  osmCoastFallbackGroup.add(osmSeaFallbackMesh);

  osmSeawallFallbackMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.56, 280),
    new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.88, fog: true })
  );
  osmSeawallFallbackMesh.position.set(-10.2, 0.16, 20);
  osmCoastFallbackGroup.add(osmSeawallFallbackMesh);
  osmCoastFallbackGroup.visible = false;
  osmGroup.add(osmCoastFallbackGroup);

  bosphorusBridgeOsm = createBosphorusBridgeSilhouette();
  bosphorusBridgeOsm.position.set(-68, 0, 46);
  bosphorusBridgeOsm.visible = false;
  osmGroup.add(bosphorusBridgeOsm);

  const fac = createOsmFacadeMaterials();
  osmBldMats = fac.mats;
  osmBldTexList = fac.texList;
  osmBldMat = osmBldMats[0];

  osmLampPoleGeo = new THREE.CylinderGeometry(0.05, 0.08, 4.4, 7);
  osmLampBulbGeo = new THREE.BoxGeometry(0.48, 0.1, 0.22);
  osmLampGlowGeo = new THREE.PlaneGeometry(6.2, 6.2);
  osmLampPoleMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.7, metalness: 0.4, fog: true });
  osmLampBulbMat = new THREE.MeshBasicMaterial({ color: 0xffe49e, toneMapped: false, fog: true });
  osmLampGlowMat = new THREE.MeshBasicMaterial({
    map: createSoftGlowTexture('rgba(255, 212, 108, 0.36)', 'rgba(255, 178, 56, 0.12)', 'rgba(255, 150, 28, 0.0)'),
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    fog: true
  });

  // 4 Çeşit Stilize-Gerçekçi Ağaç ve Çalı Geometrisi (InstancedMesh)
  osmTreeTrunkGeo = new THREE.CylinderGeometry(0.09, 0.17, 1.9, 7);
  osmTreeCrownGeos = buildFourTreeGeos();
  osmTreeTrunkMat = new THREE.MeshStandardMaterial({ color: 0x4b3626, roughness: 0.92, fog: true });
  osmTreeCrownMats = [
    new THREE.MeshStandardMaterial({ color: 0x1f5133, roughness: 0.87, fog: true }),
    new THREE.MeshStandardMaterial({ color: 0x2f6b3a, roughness: 0.85, fog: true }),
    new THREE.MeshStandardMaterial({ color: 0x39753f, roughness: 0.85, fog: true }),
    new THREE.MeshStandardMaterial({ color: 0x458043, roughness: 0.88, fog: true })
  ];

  getSculptedCarGeos();
  osmCarBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  osmCarWheelGeo = getSculptedWheelGeo();
  osmCarWheelMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.48, metalness: 0.42, fog: true });
  osmCarBodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.28, metalness: 0.34, fog: true });
  osmCarCabMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.08, metalness: 0.55, envMapIntensity: 1.35, fog: true });
  osmCarSnowMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.95,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    fog: true
  });
  osmTrafficTailMat = new THREE.MeshBasicMaterial({ color: 0xff2b2b, toneMapped: false, fog: true });
  osmTrafficHeadMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, toneMapped: false, fog: true });

  osmSignalPoleGeo = new THREE.CylinderGeometry(0.06, 0.085, 4.3, 8);
  osmSignalArmGeo = new THREE.BoxGeometry(1.35, 0.09, 0.09);
  osmSignalBoxGeo = new THREE.BoxGeometry(0.36, 1.08, 0.28);
  osmSignalLensGeo = new THREE.SphereGeometry(0.115, 8, 6);
  osmSignalPoleMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.62, metalness: 0.45, fog: true });
  osmSignalBoxMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.55, metalness: 0.25, fog: true });
  osmSignalRedMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: true });
  osmSignalAmberMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: true });
  osmSignalGreenMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: true });
  osmRouteMat = new THREE.MeshBasicMaterial({
    color: 0x3e8eff,
    transparent: true,
    opacity: 0.92,
    polygonOffset: true,
    polygonOffsetFactor: -5,
    polygonOffsetUnits: -5,
    toneMapped: false,
    fog: true
  });

  const apCanvas = document.createElement('canvas');
  apCanvas.width = 64; apCanvas.height = 256;
  const apCtx = apCanvas.getContext('2d');
  const apGrad = apCtx.createLinearGradient(0, 256, 0, 0);
  apGrad.addColorStop(0.0, 'rgba(62, 142, 255, 0.0)');
  apGrad.addColorStop(0.14, 'rgba(62, 142, 255, 0.34)');
  apGrad.addColorStop(0.7, 'rgba(56, 189, 248, 0.22)');
  apGrad.addColorStop(1.0, 'rgba(56, 189, 248, 0.0)');
  apCtx.fillStyle = apGrad;
  apCtx.fillRect(8, 0, 48, 256);
  apCtx.fillStyle = 'rgba(147, 197, 253, 0.65)';
  apCtx.fillRect(8, 18, 3, 224);
  apCtx.fillRect(53, 18, 3, 224);
  const apTex = new THREE.CanvasTexture(apCanvas);
  apTex.colorSpace = THREE.SRGBColorSpace;
  teslaLaneMat = new THREE.MeshBasicMaterial({
    map: apTex,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
    toneMapped: false,
    fog: true
  });
  teslaLaneMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 13.5), teslaLaneMat);
  teslaLaneMesh.rotation.x = -Math.PI / 2;
  teslaLaneMesh.position.set(0, 0.028, 9.2);
  teslaLaneMesh.visible = false;
  scene.add(teslaLaneMesh);

  osmGroup.visible = false;
  scene.add(osmGroup);
}

function latLonToAnchorEN(lat, lon) {
  const e = (lon - osmAnchorLon) * 111320.0 * osmCosLat;
  const n = (lat - osmAnchorLat) * 111320.0;
  return [e, n];
}

function anchorENToLatLon(e, n) {
  const lat = osmAnchorLat + n / 111320.0;
  const lon = osmAnchorLon + e / (111320.0 * osmCosLat);
  return [lat, lon];
}

function resolveOsmRoadMetrics(way) {
  const hw = way.h || 'residential';
  const rawLanes = (Number.isFinite(way.l) && way.l > 0) ? Math.min(8, Math.round(way.l)) : 0;
  const rawWidth = (Number.isFinite(way.w) && way.w > 0) ? way.w : 0;
  const oneway = way.o || 0;
  const isRoundabout = way.jb === 1;

  let laneW = 2.95;
  let defaultWidth = 5.0;
  let defaultLanes = 1;
  if (isRoundabout) { laneW = 3.35; defaultWidth = 7.2; defaultLanes = 2; }
  else if (hw === 'motorway' || hw === 'trunk') { laneW = 3.5; defaultWidth = oneway !== 0 ? 10.5 : 13.6; defaultLanes = oneway !== 0 ? 3 : 4; }
  else if (hw === 'primary') { laneW = 3.2; defaultWidth = oneway !== 0 ? 7.0 : 9.6; defaultLanes = oneway !== 0 ? 2 : 3; }
  else if (hw === 'secondary') { laneW = 3.2; defaultWidth = oneway !== 0 ? 6.4 : 8.2; defaultLanes = 2; }
  else if (hw === 'tertiary') { laneW = 3.05; defaultWidth = 6.5; defaultLanes = 2; }
  else if (hw === 'unclassified') { laneW = 2.9; defaultWidth = 5.2; defaultLanes = 1; }
  else if (hw === 'residential' || hw === 'living_street') { laneW = 2.85; defaultWidth = 4.9; defaultLanes = 1; }
  else if (hw === 'service') { laneW = 3.0; defaultWidth = 3.8; defaultLanes = 1; }
  else if (hw.endsWith('_link')) { laneW = 3.25; defaultWidth = 5.0; defaultLanes = 1; }

  let totalWidth;
  if (rawWidth > 0) {
    totalWidth = Math.max(2.8, Math.min(28.0, rawWidth));
  } else if (rawLanes > 0) {
    totalWidth = Math.max(3.2, rawLanes * laneW);
  } else {
    totalWidth = defaultWidth;
  }

  let lanes;
  if (rawLanes > 0) {
    lanes = rawLanes;
  } else if (rawWidth > 0) {
    lanes = rawWidth < 6.0 ? 1 : Math.max(2, Math.min(6, Math.round(rawWidth / laneW)));
  } else {
    lanes = defaultLanes;
  }

  const forwardLanes = Number.isInteger(way.lf) && way.lf > 0 && way.lf < lanes ? way.lf
    : Number.isInteger(way.lb) && way.lb > 0 && way.lb < lanes ? lanes - way.lb : 0;
  const halfW = totalWidth * 0.5;
  const isMultiLane = (lanes >= 2 || isRoundabout) && hw !== 'service' && hw !== 'living_street';
  const isSingleLane = !isMultiLane && !isRoundabout && hw !== 'motorway' && hw !== 'trunk' && hw !== 'service';

  return { hw, rawLanes, lanes, forwardLanes, totalWidth, halfW, isMultiLane, isNarrowOrSingle: isSingleLane, isSingleLane, isRoundabout };
}

function pushStripQuad(pos, idx, x0, z0, x1, z1, nx, nz, halfStripW, y, endY = y) {
  const lx0 = x0 + nx * halfStripW;
  const lz0 = z0 + nz * halfStripW;
  const rx0 = x0 - nx * halfStripW;
  const rz0 = z0 - nz * halfStripW;
  const lx1 = x1 + nx * halfStripW;
  const lz1 = z1 + nz * halfStripW;
  const rx1 = x1 - nx * halfStripW;
  const rz1 = z1 - nz * halfStripW;
  const base = pos.length / 3;
  pos.push(lx0, y, lz0, rx0, y, rz0, lx1, endY, lz1, rx1, endY, rz1);
  idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
}

function pushUpTri(pos, idx, ax, az, bx, bz, cx, cz, y) {
  const crossY = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
  const base = pos.length / 3;
  pos.push(ax, y, az, bx, y, bz, cx, y, cz);
  if (crossY >= 0) idx.push(base, base + 1, base + 2);
  else idx.push(base, base + 2, base + 1);
}

function pushUpQuad(pos, idx, ax, az, bx, bz, cx, cz, dx, dz, y) {
  pushUpTri(pos, idx, ax, az, bx, bz, cx, cz, y);
  pushUpTri(pos, idx, ax, az, cx, cz, dx, dz, y);
}

// Uzun ve kalın asfalt yön okları (~5.4m boy, ~0.50m gövde, ~1.28m ok başı, 6 varyant)
function pushRoadArrowGeometry(pos, idx, cx, cz, fwdX, fwdZ, y) {
  const leftX = fwdZ, leftZ = -fwdX;
  const startX = cx - fwdX * 1.65, startZ = cz - fwdZ * 1.65;
  const neckX = cx + fwdX * 0.45, neckZ = cz + fwdZ * 0.45;
  pushStripQuad(pos,idx,startX,startZ,neckX,neckZ,leftX,leftZ,0.19,y);
  pushUpTri(pos,idx,neckX+leftX*.48,neckZ+leftZ*.48,
    neckX-leftX*.48,neckZ-leftZ*.48,cx+fwdX*1.75,cz+fwdZ*1.75,y);
}

function forEachPaintSpan(gaps, start, end, draw) {
  if (end <= start) return;
  for (const [from,to] of gaps || []) {
    if (from >= end) break;
    if (to <= start) continue;
    if (from > start) draw(start,from);
    start = to;
  }
  if (start < end) draw(start,end);
}

function osmRoadPaintGaps(way, points, heights) {
  const gaps = [];
  for (let i = 0; i < points.length-1; i++) {
    const e0 = -points[i].vx, n0 = points[i].vz;
    const e1 = -points[i+1].vx, n1 = points[i+1].vz;
    const de = e1-e0, dn = n1-n0, length = Math.hypot(de,dn);
    if (length < 0.05) continue;
    const seen = new Set();
    const excluded = [];
    for (let x = roadCell(Math.min(e0,e1)); x <= roadCell(Math.max(e0,e1)); x++) {
      for (let z = roadCell(Math.min(n0,n1)); z <= roadCell(Math.max(n0,n1)); z++) {
        for (const other of osmSegmentCells.get(x+','+z) || []) {
          if (other.wayIdx === way.wayIdx || other.br !== way.br || seen.has(other)) continue;
          seen.add(other);
          const cross = Math.abs((de*other.uz-dn*other.ux)/length);
          const pad = cross < 0.12 ? 0 : 0.75;
          const overlap = roadPaintOverlap(e0,n0,e1,n1,other,pad,
            cross < 0.12 ? 0.75-other.halfW : way.halfW);
          if (!overlap) continue;
          if (cross < 0.12 && (way.halfW > other.halfW ||
              (way.halfW === other.halfW && way.wayIdx < other.wayIdx))) continue;
          const middle = (overlap[0]+overlap[1])*0.5;
          const along = ((e0+middle*de-other.e0)*other.ux +
            (n0+middle*dn-other.n0)*other.uz)/other.len;
          const otherY = other.y0 + (other.y1-other.y0)*Math.max(0,Math.min(1,along));
          const ownY = heights[i] + (heights[i+1]-heights[i])*middle;
          if (Math.abs(ownY-otherY) < 0.65) excluded.push(overlap);
        }
      }
    }
    if (!excluded.length) continue;
    excluded.sort((a,b) => a[0]-b[0]);
    const merged = [excluded[0]];
    for (const overlap of excluded.slice(1)) {
      const last = merged.at(-1);
      if (overlap[0] <= last[1]) last[1] = Math.max(last[1],overlap[1]);
      else merged.push(overlap);
    }
    gaps[i] = merged;
  }
  return gaps;
}

function pushDashedStripAlongPolyline(pos, idx, vPts, yVals, latOff, halfStripW, yLift, paintGaps) {
  const dashLen = 2.5;
  const period = 5.4;
  let phase = 0;

  for (let i = 0; i < vPts.length - 1; i++) {
    const x0 = vPts[i].vx, z0 = vPts[i].vz;
    const x1 = vPts[i + 1].vx, z1 = vPts[i + 1].vz;
    const dx = x1 - x0, dz = z1 - z0;
    const segLen = Math.hypot(dx, dz);
    if (segLen < 0.05) continue;
    const ux = dx / segLen, uz = dz / segLen;
    const nx = uz, nz = -ux;
    const cx0 = x0 + nx * latOff, cz0 = z0 + nz * latOff;
    const slope = (yVals[i + 1] - yVals[i]) / segLen;

    let s = vPts[i].junction ? 5 : 0;
    const limit = segLen - (vPts[i + 1].junction ? 5 : 0);
    while (s < limit - 0.02) {
      if (phase < dashLen) {
        const rem = Math.min(dashLen - phase, limit - s);
        forEachPaintSpan(paintGaps[i], s/segLen, (s+rem)/segLen, (from,to) => {
          const a = from*segLen, b = to*segLen;
          if (b-a < 0.08) return;
          pushStripQuad(pos,idx,cx0+ux*a,cz0+uz*a,cx0+ux*b,cz0+uz*b,nx,nz,halfStripW,
            yVals[i]+slope*a+yLift,yVals[i]+slope*b+yLift);
        });
        s += rem;
        phase += rem;
        if (phase >= period - 0.001) phase = 0;
      } else {
        const rem = Math.min(period - phase, limit - s);
        s += rem;
        phase += rem;
        if (phase >= period - 0.001) phase = 0;
      }
    }
  }
}

// Clamped miter sürekli şerit üretici (virajlarda kesiksiz ve patlamasız)
function pushMiteredRibbon(pos, uvs, idx, vPts, yVals, leftOff, rightOff, uvScaleU, uvScaleV, yLift, isClosed, paintGaps = null) {
  const n = vPts.length;
  if (n < 2) return;
  const miterN = new Array(n);
  const cumLen = new Array(n);
  cumLen[0] = 0;

  for (let i = 0; i < n - 1; i++) {
    cumLen[i + 1] = cumLen[i] + Math.hypot(vPts[i + 1].vx - vPts[i].vx, vPts[i + 1].vz - vPts[i].vz);
  }

  const segNormal = (a, b) => {
    const dx = b.vx - a.vx, dz = b.vz - a.vz;
    const l = Math.hypot(dx, dz) || 1;
    return { nx: dz / l, nz: -dx / l };
  };

  for (let i = 0; i < n; i++) {
    let nPrev = null, nNext = null;
    if (i > 0) nPrev = segNormal(vPts[i - 1], vPts[i]);
    else if (isClosed && n > 2) nPrev = segNormal(vPts[n - 2], vPts[0]);

    if (i < n - 1) nNext = segNormal(vPts[i], vPts[i + 1]);
    else if (isClosed && n > 2) nNext = segNormal(vPts[n - 1], vPts[1]);

    if (nPrev && nNext) {
      let mx = nPrev.nx + nNext.nx;
      let mz = nPrev.nz + nNext.nz;
      const ml = Math.hypot(mx, mz);
      if (ml < 1e-4) {
        miterN[i] = { nx: nNext.nx, nz: nNext.nz };
      } else {
        mx /= ml; mz /= ml;
        const dot = Math.max(0.42, mx * nNext.nx + mz * nNext.nz);
        const scale = Math.min(1.25, 1.0 / dot);
        miterN[i] = { nx: mx * scale, nz: mz * scale };
      }
    } else if (nNext) {
      miterN[i] = nNext;
    } else if (nPrev) {
      miterN[i] = nPrev;
    } else {
      miterN[i] = { nx: 1, nz: 0 };
    }
  }

  const base = pos.length / 3;
  const widthSpan = Math.abs(leftOff - rightOff) || 1;
  for (let i = 0; i < n; i++) {
    const p = vPts[i];
    const mn = miterN[i];
    const y = yVals[i] + yLift;
    pos.push(
      p.vx + mn.nx * leftOff, y, p.vz + mn.nz * leftOff,
      p.vx + mn.nx * rightOff, y, p.vz + mn.nz * rightOff
    );
    if (uvs) {
      const uMax = uvScaleU > 0 ? widthSpan / uvScaleU : 1;
      const v = uvScaleV > 0 ? cumLen[i] / uvScaleV : i;
      uvs.push(0, v, uMax, v);
    }
  }

  for (let i = 0; i < n - 1; i++) {
    const a = base + i * 2;
    if (paintGaps) {
      const len = cumLen[i + 1] - cumLen[i];
      if (len < 0.05) continue;
      const from = vPts[i].junction ? 5/len : 0;
      const to = vPts[i+1].junction ? 1-5/len : 1;
      forEachPaintSpan(paintGaps[i],from,to,(t0,t1) => {
        if ((t1-t0)*len < 0.08) return;
        if (t0 === 0 && t1 === 1) {
          idx.push(a,a+1,a+2,a+1,a+3,a+2);
          return;
        }
        const start = pos.length / 3;
        for (const t of [t0,t1]) {
          for (let j = a*3; j < a*3+6; j++) pos.push(pos[j] + t*(pos[j+6]-pos[j]));
        }
        idx.push(start,start+1,start+2,start+1,start+3,start+2);
      });
      continue;
    }
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
}

let sceneryTimer;
function disposeOsmMeshes() {
  clearTimeout(sceneryTimer);
  if (!osmWorldGroup) return;
  const disposeMeshGeo = (m) => { if (m) { osmWorldGroup.remove(m); if (m.geometry) m.geometry.dispose(); } };
  disposeMeshGeo(osmSidewalkMesh); osmSidewalkMesh = null;
  disposeMeshGeo(osmRoadMesh); osmRoadMesh = null;
  disposeMeshGeo(osmEdgeMesh); osmEdgeMesh = null;
  disposeMeshGeo(osmCenterMesh); osmCenterMesh = null;
  disposeMeshGeo(osmLaneDashMesh); osmLaneDashMesh = null;
  disposeMeshGeo(osmArrowMesh); osmArrowMesh = null;
  disposeMeshGeo(osmGreenForestMesh); osmGreenForestMesh = null;
  disposeMeshGeo(osmGreenGrassMesh); osmGreenGrassMesh = null;
  disposeMeshGeo(osmGreenPitchMesh); osmGreenPitchMesh = null;
  disposeMeshGeo(osmCoastMesh); osmCoastMesh = null;

  const disposeInst = (inst) => { if (inst) { osmWorldGroup.remove(inst); if (typeof inst.dispose === 'function') inst.dispose(); } };
  disposeInst(osmLampPoleInst); osmLampPoleInst = null;
  disposeInst(osmLampBulbInst); osmLampBulbInst = null;
  disposeInst(osmLampGlowInst); osmLampGlowInst = null;
  disposeInst(osmTreeTrunkInst); osmTreeTrunkInst = null;
  for (let i = 0; i < osmTreeCrownInsts.length; i++) disposeInst(osmTreeCrownInsts[i]);
  osmTreeCrownInsts = [];
  for (let i = 0; i < osmParkedBodyInsts.length; i++) disposeInst(osmParkedBodyInsts[i]);
  for (let i = 0; i < osmParkedCabInsts.length; i++) disposeInst(osmParkedCabInsts[i]);
  for (let i = 0; i < osmParkedSnowInsts.length; i++) disposeInst(osmParkedSnowInsts[i]);
  osmParkedBodyInsts = [];
  osmParkedCabInsts = [];
  osmParkedSnowInsts = [];
  disposeInst(osmParkedWheelInst); osmParkedWheelInst = null;
  disposeInst(osmSignalPoleInst); osmSignalPoleInst = null;
  disposeInst(osmSignalArmInst); osmSignalArmInst = null;
  disposeInst(osmSignalBoxInst); osmSignalBoxInst = null;
  disposeInst(osmSignalRedInst); osmSignalRedInst = null;
  disposeInst(osmSignalAmberInst); osmSignalAmberInst = null;
  disposeInst(osmSignalGreenInst); osmSignalGreenInst = null;
  disposeMeshGeo(osmRouteMesh); osmRouteMesh = null;
  if (osmRoundaboutXmasGroup) {
    osmRoundaboutXmasGroup.children.forEach(mesh => mesh.dispose());
    osmWorldGroup.remove(osmRoundaboutXmasGroup);
    osmRoundaboutXmasGroup = null;
  }

  osmSeaSegs = [];
  osmBuildingCells = new Map();
  osmParsedBlds = [];
  osmGreenPolys = [];
  osmRoundaboutIslands = [];
  osmPlacedCrossings = [];
  osmSignalPoints = [];
  osmSignalLastPhaseKey = '';
  osmIntersections = [];
}

function isPointInPolygonRing(e, n, ring) {
  let inside = false;
  for (let j = 0, k = ring.length - 1; j < ring.length; k = j++) {
    const ej = ring[j].e, nj = ring[j].n;
    const ek = ring[k].e, nk = ring[k].n;
    if (((nj > n) !== (nk > n)) && (e < ((ek - ej) * (n - nj)) / (nk - nj + 1e-9) + ej)) {
      inside = !inside;
    }
  }
  return inside;
}

function isPointInOsmSea(e, n, segments = osmSeaSegs) {
  if (segments.water?.some(poly => containsArea(poly, e, n))) return true;
  if (!segments.length) return false;
  let bestDist = Infinity;
  let bestSigned = -1;
  for (const s of segments) {
    const t = Math.max(0, Math.min(1, ((e - s.e0) * s.ue + (n - s.n0) * s.un) / s.len));
    const pe = s.e0 + t * s.len * s.ue;
    const pn = s.n0 + t * s.len * s.un;
    const d = Math.hypot(e - pe, n - pn);
    if (d < bestDist) {
      bestDist = d;
      bestSigned = (e - pe) * s.seaE + (n - pn) * s.seaN;
    }
  }
  return bestDist <= 260 && bestSigned > -0.4;
}

const BUILDING_CELL_M = 24;

function indexBuilding(cells, bounds) {
  for (let x = Math.floor(bounds.minE / BUILDING_CELL_M); x <= Math.floor(bounds.maxE / BUILDING_CELL_M); x++) {
    for (let y = Math.floor(bounds.minN / BUILDING_CELL_M); y <= Math.floor(bounds.maxN / BUILDING_CELL_M); y++) {
      addRoadCell(cells, x, y, bounds);
    }
  }
}

function isPointInOsmBuilding(e, n, margin = 0, cells = osmBuildingCells) {
  for (let x = Math.floor((e - margin) / BUILDING_CELL_M); x <= Math.floor((e + margin) / BUILDING_CELL_M); x++) {
    for (let y = Math.floor((n - margin) / BUILDING_CELL_M); y <= Math.floor((n + margin) / BUILDING_CELL_M); y++) {
      const entries = cells.get(x + ',' + y);
      if (!entries) continue;
      for (const b of entries) {
        if (e < b.minE - margin || e > b.maxE + margin || n < b.minN - margin || n > b.maxN + margin) continue;
        const ring = b.pts;
        if (isPointInPolygonRing(e, n, ring)) return true;
        if (margin > 0) {
          for (let j = 0; j < ring.length; j++) {
            const k = (j + 1) % ring.length;
            const dx = ring[k].e - ring[j].e;
            const dz = ring[k].n - ring[j].n;
            const l2 = dx * dx + dz * dz;
            const t = l2 > 1e-6 ? Math.max(0, Math.min(1, ((e - ring[j].e) * dx + (n - ring[j].n) * dz) / l2)) : 0;
            if (Math.hypot(e - (ring[j].e + t * dx), n - (ring[j].n + t * dz)) <= margin) return true;
          }
        }
      }
    }
  }
  return false;
}

function containsArea(poly, e, n) {
  return e >= poly.minE && e <= poly.maxE && n >= poly.minN && n <= poly.maxN &&
    isPointInPolygonRing(e, n, poly.pts) && !poly.holes?.some(hole => isPointInPolygonRing(e, n, hole));
}

function isPointInOsmGreen(e, n, excludePitchOnly = false) {
  for (let i = 0; i < osmGreenPolys.length; i++) {
    const g = osmGreenPolys[i];
    if (excludePitchOnly && g.kind !== 'pitch') continue;
    if (e < g.minE || e > g.maxE || n < g.minN || n > g.maxN) continue;
    if (containsArea(g, e, n)) return true;
  }
  return false;
}

function isNearOsmIntersection(e, n, radiusM) {
  const r2 = radiusM * radiusM;
  for (let i = 0; i < osmIntersections.length; i++) {
    const p = osmIntersections[i];
    const de = e - p.e, dn = n - p.n;
    if (de * de + dn * dn <= r2) return true;
  }
  return false;
}

function isNearOsmCrossing(e, n, radiusM) {
  const r2 = radiusM * radiusM;
  for (let i = 0; i < osmPlacedCrossings.length; i++) {
    const c = osmPlacedCrossings[i];
    const de = e - c.e, dn = n - c.n;
    if (de * de + dn * dn <= r2) return true;
  }
  return false;
}

function isPointOnAnyOsmRoad(e, n, extraPad = 0.3, skipWayIdx = -1) {
  const segments = osmSegmentCells.get(roadCell(e) + ',' + roadCell(n));
  if (!segments) return false;
  for (const seg of segments) {
    if (seg.wayIdx === skipWayIdx) continue;
    const t = Math.max(0, Math.min(1, ((e - seg.e0) * seg.ux + (n - seg.n0) * seg.uz) / seg.len));
    const pe = seg.e0 + t * sLenSafe(seg) * seg.ux;
    const pn = seg.n0 + t * sLenSafe(seg) * seg.uz;
    if (Math.hypot(e - pe, n - pn) < seg.halfW + extraPad) return true;
  }
  return false;
}

function sLenSafe(seg) {
  return seg.len || 0;
}

function buildOsmCoastGeometry(coastList, water) {
  if (!coastList.length && !water.length) return;
  const pos = [];
  const uvs = [];
  const idx = [];
  const seaWidth = 260;
  // Vector tiles contain closed water polygons, including islands, not oriented coastline ways.
  for (const rings of water) {
    const contour = rings[0];
    const triangles = THREE.ShapeUtils.triangulateShape(contour, rings.slice(1));
    const base = pos.length / 3;
    for (const ring of rings) {
      for (const point of ring) {
        pos.push(point.x, -0.12, -point.y);
        uvs.push(point.x / 18, -point.y / 18);
      }
    }
    for (const [a, b, c] of triangles) idx.push(base + a, base + b, base + c);
  }

  for (let c = 0; c < coastList.length; c++) {
    const enPts = coastList[c];

    for (let i = 0; i < enPts.length - 1; i++) {
      const e0 = enPts[i].e, n0 = enPts[i].n;
      const e1 = enPts[i + 1].e, n1 = enPts[i + 1].n;
      const de = e1 - e0, dn = n1 - n0;
      const len = Math.hypot(de, dn);
      if (len < 0.2) continue;
      const ue = de / len, un = dn / len;
      const seaE = un, seaN = -ue;

      const vx0 = -e0, vz0 = n0;
      const vx1 = -e1, vz1 = n1;
      const svx = -seaE, svz = seaN;
      const base = pos.length / 3;
      pos.push(
        vx0, -0.12, vz0,
        vx0 + svx * seaWidth, -0.12, vz0 + svz * seaWidth,
        vx1, -0.12, vz1,
        vx1 + svx * seaWidth, -0.12, vz1 + svz * seaWidth
      );
      uvs.push(0, 0, 14, 0, 0, len / 18, 14, len / 18);
      idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);

      if (i > 0) {
        const pDe = enPts[i].e - enPts[i - 1].e;
        const pDn = enPts[i].n - enPts[i - 1].n;
        const pLen = Math.hypot(pDe, pDn);
        if (pLen >= 0.2) {
          const pSvx = -(pDn / pLen), pSvz = -(pDe / pLen);
          const fBase = pos.length / 3;
          pos.push(
            vx0, -0.12, vz0,
            vx0 + pSvx * seaWidth, -0.12, vz0 + pSvz * seaWidth,
            vx0 + svx * seaWidth, -0.12, vz0 + svz * seaWidth
          );
          uvs.push(0, 0, 14, 0, 14, 1);
          idx.push(fBase, fBase + 1, fBase + 2);
        }
      }
    }
  }

  if (pos.length > 0) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    osmCoastMesh = new THREE.Mesh(geo, osmSeaMat);
    osmWorldGroup.add(osmCoastMesh);
  }
}

// Binaların ayak izlerini yol yumuşatma öncesinde hazırlar (dar sokak taşmasını önlemek ve way+relation çakışmasını tekilleştirmek için)
async function prepareOsmBuildingFootprints(bldList, project, seaSegments, yieldIfBusy) {
  const buildingCells = new Map();
  const buildings = [];
  const seenKeys = new Set();

  for (let b = 0; b < bldList.length; b++) {
    const pause = yieldIfBusy();
    if (pause && !(await pause)) return null;
    const bld = bldList[b];
    const raw = bld.p;
    if (!Array.isArray(raw) || raw.length < 3) continue;

    const ringEN = [];
    let sumE = 0, sumN = 0;
    let minE = Infinity, maxE = -Infinity, minN = Infinity, maxN = -Infinity;

    for (let i = 0; i < raw.length; i++) {
      const { e, n } = project(raw[i][0], raw[i][1]);
      if (ringEN.length && Math.hypot(e - ringEN[ringEN.length - 1].e, n - ringEN[ringEN.length - 1].n) < 0.25) continue;
      ringEN.push({ e, n });
      sumE += e; sumN += n;
      if (e < minE) minE = e; if (e > maxE) maxE = e;
      if (n < minN) minN = n; if (n > maxN) maxN = n;
    }
    if (ringEN.length >= 3 && Math.hypot(ringEN[0].e - ringEN[ringEN.length - 1].e, ringEN[0].n - ringEN[ringEN.length - 1].n) < 0.25) {
      const duplicate = ringEN.pop();
      sumE -= duplicate.e;
      sumN -= duplicate.n;
    }
    if (ringEN.length < 3) continue;

    const cenE = sumE / ringEN.length;
    const cenN = sumN / ringEN.length;
    if (isPointInOsmSea(cenE, cenN, seaSegments)) continue;

    const vec2s = ringEN.map((pt) => new THREE.Vector2(-pt.e, -pt.n));
    if (THREE.ShapeUtils.isClockWise(vec2s)) {
      vec2s.reverse();
      ringEN.reverse();
    }
    const area = Math.abs(THREE.ShapeUtils.area(vec2s));
    if (area < 4.5) continue;

    // way + relation çifte poligon z-fighting koruması
    const dedupKey = `${Math.round(cenE * 0.8)},${Math.round(cenN * 0.8)},${Math.round(area * 0.1)}`;
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);

    indexBuilding(buildingCells, { minE, maxE, minN, maxN, pts: ringEN });
    buildings.push({ bld, bIdx: buildings.length, ringEN, vec2s, area, cenE, cenN, minE, maxE, minN, maxN });
  }
  return { buildingCells, buildings };
}

// Kåsa cebirsel çember oturtma (açık döner kavşak yayları için)
function fitCircleKasa(pts) {
  const n = pts.length;
  if (n < 3) return null;
  let mE = 0, mN = 0;
  for (let i = 0; i < n; i++) { mE += pts[i].e; mN += pts[i].n; }
  mE /= n; mN /= n;

  let suu = 0, suv = 0, svv = 0, suuu = 0, svvv = 0, suvv = 0, svuu = 0;
  for (let i = 0; i < n; i++) {
    const u = pts[i].e - mE;
    const v = pts[i].n - mN;
    const uu = u * u, vv = v * v;
    suu += uu; svv += vv; suv += u * v;
    suuu += uu * u; svvv += vv * v;
    suvv += u * vv; svuu += v * uu;
  }
  const det = suu * svv - suv * suv;
  if (Math.abs(det) < 1e-5) return null;
  const rhs1 = 0.5 * (suuu + suvv);
  const rhs2 = 0.5 * (svvv + svuu);
  const uc = (rhs1 * svv - rhs2 * suv) / det;
  const vc = (suu * rhs2 - suv * rhs1) / det;
  const ce = mE + uc, cn = mN + vc;
  const r = Math.sqrt(uc * uc + vc * vc + (suu + svv) / n);
  if (!Number.isFinite(r) || r < 3.2 || r > 72.0) return null;
  return { ce, cn, r };
}

function evalCatmullRom2D(p0, p1, p2, p3, t) {
  const d01 = Math.pow(Math.hypot(p1.e - p0.e, p1.n - p0.n), 0.5) || 1;
  const d12 = Math.pow(Math.hypot(p2.e - p1.e, p2.n - p1.n), 0.5) || 1;
  const d23 = Math.pow(Math.hypot(p3.e - p2.e, p3.n - p2.n), 0.5) || 1;

  const t1 = d01;
  const t2 = t1 + d12;
  const t3 = t2 + d23;
  const u = t1 + t * d12;

  const lerpPt = (a, b, ta, tb, tv) => {
    const den = tb - ta;
    if (Math.abs(den) < 1e-6) return { e: a.e, n: a.n };
    const f = (tv - ta) / den;
    return { e: a.e + (b.e - a.e) * f, n: a.n + (b.n - a.n) * f };
  };

  const a1 = lerpPt(p0, p1, 0, t1, u);
  const a2 = lerpPt(p1, p2, t1, t2, u);
  const a3 = lerpPt(p2, p3, t2, t3, u);
  const b1 = lerpPt(a1, a2, 0, t2, u);
  const b2 = lerpPt(a2, a3, t1, t3, u);
  return lerpPt(b1, b2, t1, t2, u);
}

// Spline & Döner Kavşak Yumuşatma (kavşak düğümlerini sabit tutar, max 1.65m sapma ve bina çarpışma korumalı)
function smoothWayPolyline(rawPts, isRoundabout, halfW, isPinnedFn,
  intersectsBuilding = isPointInOsmBuilding, islands = osmRoundaboutIslands) {
  if (rawPts.length < 2) return rawPts;
  const dedup = [rawPts[0]];
  for (let i = 1; i < rawPts.length; i++) {
    if (Math.hypot(rawPts[i].e - dedup[dedup.length - 1].e, rawPts[i].n - dedup[dedup.length - 1].n) >= 0.22) {
      dedup.push(rawPts[i]);
    }
  }
  if (dedup.length < 2) return rawPts;

  const isClosed = dedup.length >= 4 && Math.hypot(dedup[0].e - dedup[dedup.length - 1].e, dedup[0].n - dedup[dedup.length - 1].n) < 0.85;

  // 1) Döner kavşakları pürüzsüz çember/elips yayına oturt (kavşak birleşim noktalarından tam geçer)
  if (isRoundabout && dedup.length >= 3) {
    let ce = 0, cn = 0, fitOk = false;
    const uniqueCnt = isClosed ? dedup.length - 1 : dedup.length;
    if (isClosed && uniqueCnt >= 3) {
      for (let i = 0; i < uniqueCnt; i++) { ce += dedup[i].e; cn += dedup[i].n; }
      ce /= uniqueCnt; cn /= uniqueCnt;
      fitOk = true;
    } else {
      const fit = fitCircleKasa(dedup);
      if (fit) { ce = fit.ce; cn = fit.cn; fitOk = true; }
    }

    if (fitOk) {
      const angs = new Array(dedup.length);
      const rads = new Array(dedup.length);
      let sumR = 0;
      for (let i = 0; i < dedup.length; i++) {
        const de = dedup[i].e - ce, dn = dedup[i].n - cn;
        rads[i] = Math.hypot(de, dn);
        sumR += rads[i];
        let a = Math.atan2(dn, de);
        if (i > 0) {
          while (a - angs[i - 1] > Math.PI) a -= Math.PI * 2;
          while (a - angs[i - 1] < -Math.PI) a += Math.PI * 2;
        }
        angs[i] = a;
      }
      const avgR = sumR / dedup.length;
      if (avgR >= 3.0 && avgR <= 75.0) {
        const out = [];
        for (let i = 0; i < dedup.length - 1; i++) {
          const r0 = rads[i], r1 = rads[i + 1];
          const rPrev = isClosed ? rads[(i - 1 + uniqueCnt) % uniqueCnt] : (i > 0 ? rads[i - 1] : r0);
          const rNext = isClosed ? rads[(i + 2) % uniqueCnt] : (i + 2 < dedup.length ? rads[i + 2] : r1);
          const dAng = angs[i + 1] - angs[i];
          const arcLen = Math.abs(dAng) * ((r0 + r1) * 0.5);
          const steps = Math.min(20, Math.max(2, Math.ceil(arcLen / 1.15)));
          for (let s = 0; s < steps; s++) {
            if (s === 0) {
              out.push({ e: dedup[i].e, n: dedup[i].n });
              continue;
            }
            const t = s / steps;
            const t2 = t * t, t3 = t2 * t;
            const cr = 0.5 * ((2 * r0) + (-rPrev + r1) * t + (2 * rPrev - 5 * r0 + 4 * r1 - rNext) * t2 + (-rPrev + 3 * r0 - 3 * r1 + rNext) * t3);
            const rSafe = Math.max(2.5, Math.min(80, cr));
            const th = angs[i] + dAng * t;
            out.push({ e: ce + Math.cos(th) * rSafe, n: cn + Math.sin(th) * rSafe });
          }
        }
        if (isClosed) {
          out.push({ e: out[0].e, n: out[0].n });
          if (avgR - halfW >= 1.65) {
            islands.push({ ce, cn, rInner: avgR - halfW });
          }
        } else {
          out.push({ e: dedup[dedup.length - 1].e, n: dedup[dedup.length - 1].n });
        }
        return out;
      }
    }
  }

  if (dedup.length === 2) return dedup;

  // 2) Kavşak olmayan keskin köşelerde kontrollü pah kırma (max 1.5m)
  const ctrl = [dedup[0]];
  const bldClear = Math.min(1.35, halfW * 0.56);
  for (let i = 1; i < dedup.length - 1; i++) {
    const prev = dedup[i - 1], cur = dedup[i], next = dedup[i + 1];
    if (isPinnedFn(cur)) {
      ctrl.push(cur);
      continue;
    }
    const v1e = cur.e - prev.e, v1n = cur.n - prev.n;
    const v2e = next.e - cur.e, v2n = next.n - cur.n;
    const l1 = Math.hypot(v1e, v1n), l2 = Math.hypot(v2e, v2n);
    if (l1 < 2.2 || l2 < 2.2) {
      ctrl.push(cur);
      continue;
    }
    const u1e = v1e / l1, u1n = v1n / l1;
    const u2e = v2e / l2, u2n = v2n / l2;
    const dot = Math.max(-1, Math.min(1, u1e * u2e + u1n * u2n));
    if (dot < 0.92) {
      const cut = Math.min(2.2, 0.26 * Math.min(l1, l2));
      const pA = { e: cur.e - u1e * cut, n: cur.n - u1n * cut };
      const pB = { e: cur.e + u2e * cut, n: cur.n + u2n * cut };
      const midE = (pA.e + pB.e) * 0.5, midN = (pA.n + pB.n) * 0.5;
      if (!intersectsBuilding(midE, midN, bldClear)) {
        ctrl.push(pA, pB);
        continue;
      }
    }
    ctrl.push(cur);
  }
  ctrl.push(dedup[dedup.length - 1]);

  // 3) Centripetal Catmull-Rom + max 1.65m kiriş sapma sınırı + bina çarpışma koruması
  const smoothed = [ctrl[0]];
  const m = ctrl.length;
  for (let i = 0; i < m - 1; i++) {
    const p1 = ctrl[i], p2 = ctrl[i + 1];
    const chordE = p2.e - p1.e, chordN = p2.n - p1.n;
    const chordLen = Math.hypot(chordE, chordN);
    if (chordLen < 0.25) continue;

    const p0 = i > 0
      ? ctrl[i - 1]
      : (isClosed && m > 3 ? ctrl[m - 2] : { e: 2 * p1.e - p2.e, n: 2 * p1.n - p2.n });
    const p3 = i + 2 < m
      ? ctrl[i + 2]
      : (isClosed && m > 3 ? ctrl[1] : { e: 2 * p2.e - p1.e, n: 2 * p2.n - p1.n });

    // Düz hizada gereksiz alt-segment üretme
    const d0e = p1.e - p0.e, d0n = p1.n - p0.n, l0 = Math.hypot(d0e, d0n) || 1;
    const d2e = p3.e - p2.e, d2n = p3.n - p2.n, l3 = Math.hypot(d2e, d2n) || 1;
    const ceU = chordE / chordLen, cnU = chordN / chordLen;
    const straight0 = (d0e / l0) * ceU + (d0n / l0) * cnU > 0.996;
    const straight1 = (d2e / l3) * ceU + (d2n / l3) * cnU > 0.996;

    if (straight0 && straight1) {
      smoothed.push(p2);
      continue;
    }

    const steps = Math.min(12, Math.max(2, Math.ceil(chordLen / 1.85)));
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const q = evalCatmullRom2D(p0, p1, p2, p3, t);
      const projE = p1.e + chordE * t;
      const projN = p1.n + chordN * t;
      let offE = q.e - projE, offN = q.n - projN;
      const dev = Math.hypot(offE, offN);
      const maxDeviation = Math.min(1.65, chordLen * 0.2);
      if (dev > maxDeviation) {
        const sc = maxDeviation / dev;
        offE *= sc; offN *= sc;
      }
      let fe = projE + offE, fn = projN + offN;
      if (intersectsBuilding(fe, fn, bldClear) && !intersectsBuilding(projE, projN, bldClear)) {
        fe = projE; fn = projN;
      }
      if (Math.hypot(fe - smoothed[smoothed.length - 1].e, fn - smoothed[smoothed.length - 1].n) >= 0.3) {
        smoothed.push({ e: fe, n: fn });
      }
    }
    smoothed.push(p2);
  }

  if (isClosed && smoothed.length >= 3) {
    smoothed[smoothed.length - 1] = { e: smoothed[0].e, n: smoothed[0].n };
  }
  return smoothed;
}

function buildOsmIntersections() {
  const cellMap = new Map();
  const cellSize = 2.4;
  const addNode = (e, n, wayIdx, isEndpoint) => {
    const gx = Math.round(e / cellSize);
    const gz = Math.round(n / cellSize);
    const key = `${gx},${gz}`;
    let entry = cellMap.get(key);
    if (!entry) {
      entry = { e, n, count: 0, ways: new Set(), endpoints: 0 };
      cellMap.set(key, entry);
    }
    entry.count++;
    entry.ways.add(wayIdx);
    if (isEndpoint) entry.endpoints++;
  };

  for (let w = 0; w < osmWays.length; w++) {
    const rawPts = osmWays[w].rawPts || osmWays[w].pts;
    for (let i = 0; i < rawPts.length; i++) {
      addNode(rawPts[i].e, rawPts[i].n, w, i === 0 || i === rawPts.length - 1);
    }
  }

  cellMap.forEach((entry) => {
    if (entry.ways.size >= 2 || entry.count >= 3 || entry.endpoints >= 2) {
      let hasMajor = false;
      let hasRoundabout = false;
      const wayIdxs = [];
      entry.ways.forEach((wIdx) => {
        wayIdxs.push(wIdx);
        const wObj = osmWays[wIdx];
        if (wObj) {
          if (wObj.isMultiLane || wObj.hw === 'primary' || wObj.hw === 'secondary' || wObj.hw === 'tertiary' || wObj.hw === 'trunk') {
            hasMajor = true;
          }
          if (wObj.isRoundabout) hasRoundabout = true;
        }
      });
      osmIntersections.push({ e: entry.e, n: entry.n, hasMajor, hasRoundabout, wayIdxs });
    }
  });
}

function buildOsmGreenAreas(greenList) {
  const buckets = {
    forest: { pos: [], uvs: [], idx: [], mat: osmForestMat },
    park: { pos: [], uvs: [], idx: [], mat: osmGrassMat },
    pitch: { pos: [], uvs: [], idx: [], mat: osmPitchMat }
  };

  const pushPolygonToBucket = (ringEN, kind, yLevel, holes = []) => {
    const vec2s = ringEN.map((pt) => new THREE.Vector2(-pt.e, -pt.n));
    if (THREE.ShapeUtils.isClockWise(vec2s)) {
      vec2s.reverse();
      ringEN = ringEN.slice().reverse();
    }
    const area = Math.abs(THREE.ShapeUtils.area(vec2s));
    if (area < 6.0) return null;

    const bKey = kind === 'forest' ? 'forest' : (kind === 'pitch' ? 'pitch' : 'park');
    const bk = buckets[bKey];
    const inner = holes.map(ring => ring.map(p => new THREE.Vector2(-p.e, -p.n)));
    const tris = THREE.ShapeUtils.triangulateShape(vec2s, inner);
    if (!tris.length) return null;
    const outer = ringEN;
    if (holes.length) ringEN = outer.concat(...holes);

    const base = bk.pos.length / 3;
    let minE = Infinity, maxE = -Infinity, minN = Infinity, maxN = -Infinity;
    for (let i = 0; i < ringEN.length; i++) {
      const p = ringEN[i];
      if (p.e < minE) minE = p.e; if (p.e > maxE) maxE = p.e;
      if (p.n < minN) minN = p.n; if (p.n > maxN) maxN = p.n;
      bk.pos.push(-p.e, yLevel, p.n);
      bk.uvs.push(p.e / 8.5, p.n / 8.5);
    }
    for (let t = 0; t < tris.length; t++) {
      const a = tris[t][0], b = tris[t][1], c = tris[t][2];
      const ax = -ringEN[a].e, az = ringEN[a].n;
      const bx = -ringEN[b].e, bz = ringEN[b].n;
      const cx = -ringEN[c].e, cz = ringEN[c].n;
      const crossY = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
      if (crossY >= 0) bk.idx.push(base + a, base + b, base + c);
      else bk.idx.push(base + a, base + c, base + b);
    }
    return { kind, pts: outer, holes, minE, maxE, minN, maxN, area };
  };

  if (Array.isArray(greenList)) {
    for (let g = 0; g < greenList.length; g++) {
      const item = greenList[g];
      const raw = item && item.p;
      if (!Array.isArray(raw) || raw.length < 3) continue;
      const ringEN = [];
      for (let i = 0; i < raw.length; i++) {
        const [e, n] = latLonToAnchorEN(raw[i][0], raw[i][1]);
        if (ringEN.length && Math.hypot(e - ringEN[ringEN.length - 1].e, n - ringEN[ringEN.length - 1].n) < 0.35) continue;
        ringEN.push({ e, n });
      }
      if (ringEN.length >= 3 && Math.hypot(ringEN[0].e - ringEN[ringEN.length - 1].e, ringEN[0].n - ringEN[ringEN.length - 1].n) < 0.35) {
        ringEN.pop();
      }
      if (ringEN.length < 3) continue;
      const holes = (item.holes || []).map(ring => {
        const points = ring.map(pair => {
          const [e, n] = latLonToAnchorEN(...pair);
          return {e, n};
        });
        if (points.length && points[0].e === points.at(-1).e && points[0].n === points.at(-1).n) points.pop();
        return points;
      }).filter(ring => ring.length >= 3);
      const poly = pushPolygonToBucket(ringEN, item.k || 'park', -0.018, holes);
      if (poly) osmGreenPolys.push(poly);
    }
  }

  // Döner kavşak orta göbek peyzaj adaları (yeşil çim ada)
  for (let r = 0; r < osmRoundaboutIslands.length; r++) {
    const isl = osmRoundaboutIslands[r];
    const rad = Math.max(1.4, isl.rInner - 0.18);
    const segs = 20;
    const ring = [];
    for (let k = 0; k < segs; k++) {
      const a = (k / segs) * Math.PI * 2;
      ring.push({ e: isl.ce + Math.cos(a) * rad, n: isl.cn + Math.sin(a) * rad });
    }
    const poly = pushPolygonToBucket(ring, 'park', 0.085);
    if (poly) osmGreenPolys.push(poly);
  }

  const buildBucketMesh = (bk) => {
    if (!bk.pos.length) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(bk.pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(bk.uvs, 2));
    geo.setIndex(bk.idx);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, bk.mat);
    osmWorldGroup.add(m);
    return m;
  };

  osmGreenForestMesh = buildBucketMesh(buckets.forest);
  osmGreenGrassMesh = buildBucketMesh(buckets.park);
  osmGreenPitchMesh = buildBucketMesh(buckets.pitch);
}

function buildOsmBuildingGeometry(entry) {
  const pos = [];
  const norm = [];
  const uvs = [];
  const cols = [];
  const groupBuckets = Array.from({ length: osmBldMats.length }, () => []);

  // Sıcak/nötr gerçekçi İstanbul cephe renk tonları (krem, taş grisi, açık tuğla, sıcak bej, antrasit aksan)
  const paletteByStyle = [
    [0xf3efe8, 0xe2e8f0, 0xe7e2d8, 0xd6dee8],
    [0xf5ead6, 0xedd6be, 0xe8c8ad, 0xf2e5d5],
    [0xe6c8b5, 0xdfc3ae, 0xd6b29b, 0xead7c7],
    [0xdbe4ee, 0xcbd5e1, 0xe2e8f0, 0xc4d0de]
  ];
  const slopeRoofTints = [0xb85d48, 0x9e4736, 0x5c6878, 0x8a5240];
  const flatRoofTints = [0x949eaa, 0x86909c, 0x9da6b2, 0x7d8794];

  const pushGroupTri = (matIdx, ax, ay, az, bx, by, bz, cx, cy, cz, u0, v0, u1, v1, u2, v2, r, g, bl) => {
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    const base = pos.length / 3;
    pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    uvs.push(u0, v0, u1, v1, u2, v2);
    cols.push(r, g, bl, r, g, bl, r, g, bl);
    groupBuckets[matIdx].push(base, base + 1, base + 2);
  };

  const pushWallQuad = (matIdx, vx0, vz0, vx1, vz1, y0, y1, nx, nz, u0, v0, u1, v1, rB, gB, bB, rT, gT, bT) => {
    const base = pos.length / 3;
    pos.push(vx0, y0, vz0, vx1, y0, vz1, vx1, y1, vz1, vx0, y1, vz0);
    norm.push(nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz);
    uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
    cols.push(rB, gB, bB, rB, gB, bB, rT, gT, bT, rT, gT, bT);
    groupBuckets[matIdx].push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  {
    const b = entry.bIdx;
    const { bld, area, cenE, cenN } = entry;
    const nearRoad = entry.ringEN.some(point => isPointOnAnyOsmRoad(point.e,point.n,1.2));
    const ringEN = nearRoad ? entry.ringEN.map(point => {
      const distance = Math.hypot(cenE-point.e,cenN-point.n);
      const inset = Math.min(0.12, 0.95/Math.max(1,distance));
      return {e:point.e + (cenE-point.e)*inset,n:point.n + (cenN-point.n)*inset};
    }) : entry.ringEN;
    const vec2s = nearRoad ? ringEN.map(point => new THREE.Vector2(-point.e,-point.n)) : entry.vec2s;
    const seed = Number.isFinite(bld.id) && bld.id > 0 ? (bld.id % 10000) : (b + 1);
    const bType = typeof bld.t === 'string' ? bld.t.toLowerCase() : '';

    let bldH;
    if (Number.isFinite(bld.h) && bld.h >= 2.4) {
      bldH = Math.min(60, bld.h);
    } else if (Number.isFinite(bld.lv) && bld.lv >= 1) {
      bldH = Math.min(57, Math.max(3.0, bld.lv * 3.0));
    } else if (bType && /^(garage|garages|shed|hut|kiosk|cabin|carport|roof|greenhouse|toilets)$/.test(bType)) {
      bldH = randRange(seed, 1.4, 3.0, 4.2);
    } else if (bType && /^(house|detached|villa|bungalow|semidetached_house|terrace|farm|static_caravan)$/.test(bType)) {
      bldH = randRange(seed, 1.9, 5.2, 8.2);
    } else if (bType && /^(retail|commercial|shop|supermarket|school|kindergarten|civic|public|church|mosque|warehouse|industrial)$/.test(bType)) {
      bldH = randRange(seed, 2.3, 6.2, 11.4);
    } else if (bType && /^(apartments|residential|dormitory|hotel|office|hospital|university)$/.test(bType)) {
      bldH = randRange(seed, 2.9, 9.2, 17.5);
    } else {
      const tier = hashNoise(seed, 3.7);
      if (area < 55) bldH = randRange(seed, 1.3, 4.0, 6.8);
      else if (tier < 0.34 && area < 240) bldH = randRange(seed, 1.7, 5.4, 8.4);
      else if (tier < 0.78) bldH = randRange(seed, 2.7, 9.0, 14.2);
      else if (area > 320) bldH = randRange(seed, 4.1, 14.5, 22.5);
      else bldH = randRange(seed, 4.1, 12.5, 18.0);
    }

    // Bitişik nizam çatı z-fighting koruması için milimetrik yükseklik ofseti
    bldH += (b % 9) * 0.014;

    let styleIdx;
    if (/^(office|commercial|hotel|hospital|university)$/.test(bType)) styleIdx = 3;
    else if (/^(retail|shop|supermarket)$/.test(bType)) styleIdx = 2;
    else styleIdx = Math.floor(hashNoise(seed, 2.9) * 4) % 4;

    const isCommercialGround = /^(retail|commercial|shop|supermarket|hotel|office)$/.test(bType)
      || (bldH >= 8.8 && hashNoise(seed, 7.1) > 0.52);

    const stylePal = paletteByStyle[styleIdx];
    tmpColor.setHex(stylePal[Math.floor(hashNoise(seed, 5.1) * stylePal.length)]);
    const wr = tmpColor.r, wg = tmpColor.g, wb = tmpColor.b;
    const aoR = wr * 0.76, aoG = wg * 0.76, aoB = wb * 0.76;

    const groundTop = Math.min(bldH, 3.15);
    const hasUpper = bldH > groundTop + 0.35;
    const uShift = (seed % 4) * 0.25;
    const vShift = ((seed >> 2) % 4) * 0.25;

    let uRun = 0;
    for (let i = 0; i < ringEN.length; i++) {
      const p0 = ringEN[i];
      const p1 = ringEN[(i + 1) % ringEN.length];
      const vx0 = -p0.e, vz0 = p0.n;
      const vx1 = -p1.e, vz1 = p1.n;
      const dx = vx1 - vx0, dz = vz1 - vz0;
      const segL = Math.hypot(dx, dz);
      if (segL < 0.12) continue;

      const nx = -dz / segL;
      const nz = dx / segL;
      const u0G = uRun / 12.8;
      const u1G = (uRun + segL) / 12.8;

      // Zemin kat (Materyal 4: Vitrin v=0.02..0.48 veya Taş subasman v=0.52..0.98, y=-0.22 taban AO uzantılı)
      const gv0 = isCommercialGround ? 0.02 : 0.52;
      const gv1 = isCommercialGround ? 0.48 : 0.98;
      const grCol = isCommercialGround ? 0.96 : wr * 0.92;
      const ggCol = isCommercialGround ? 0.96 : wg * 0.92;
      const gbCol = isCommercialGround ? 0.96 : wb * 0.92;
      pushWallQuad(
        4, vx0, vz0, vx1, vz1, -0.22, groundTop, nx, nz,
        u0G, gv0, u1G, gv1,
        grCol * 0.72, ggCol * 0.72, gbCol * 0.72,
        grCol, ggCol, gbCol
      );

      // Üst katlar (Materyal 0..3: 12.8m yatay = 4 aks, 12.0m dikey = 4 kat -> tam 3.0m/kat orantılı UV)
      if (hasUpper) {
        const upperH = bldH - groundTop;
        const u0 = uShift + uRun / 12.8;
        const u1 = uShift + (uRun + segL) / 12.8;
        const v0 = vShift;
        const v1 = vShift + upperH / 12.0;
        pushWallQuad(
          styleIdx, vx0, vz0, vx1, vz1, groundTop, bldH, nx, nz,
          u0, v0, u1, v1,
          aoR, aoG, aoB,
          wr, wg, wb
        );
      }
      uRun += segL;
    }

    const useSlopedRoof = bldH < 8.6 && ringEN.length <= 8 && area < 260;
    if (useSlopedRoof) {
      tmpColor.setHex(slopeRoofTints[Math.floor(hashNoise(seed, 8.3) * slopeRoofTints.length)]);
      const sr = tmpColor.r, sg = tmpColor.g, sb = tmpColor.b;
      const peakVx = -cenE, peakVz = cenN;
      const peakY = bldH + Math.min(2.25, Math.sqrt(area) * 0.19 + 0.65);

      for (let i = 0; i < ringEN.length; i++) {
        const p0 = ringEN[i];
        const p1 = ringEN[(i + 1) % ringEN.length];
        const vx0 = -p0.e, vz0 = p0.n;
        const vx1 = -p1.e, vz1 = p1.n;
        const edgeL = Math.hypot(vx1 - vx0, vz1 - vz0);
        const slopeL = Math.hypot((vx0 + vx1) * 0.5 - peakVx, peakY - bldH, (vz0 + vz1) * 0.5 - peakVz);
        const uSpan = edgeL / 3.2;
        const vSpan = slopeL / 3.2;
        const crossY = (vz1 - vz0) * (peakVx - vx0) - (vx1 - vx0) * (peakVz - vz0);
        if (crossY >= 0) {
          pushGroupTri(5, vx0, bldH, vz0, vx1, bldH, vz1, peakVx, peakY, peakVz, 0, 0, uSpan, 0, uSpan * 0.5, vSpan, sr, sg, sb);
        } else {
          pushGroupTri(5, vx0, bldH, vz0, peakVx, peakY, peakVz, vx1, bldH, vz1, 0, 0, uSpan * 0.5, vSpan, uSpan, 0, sr, sg, sb);
        }
      }
    } else {
      tmpColor.setHex(flatRoofTints[Math.floor(hashNoise(seed, 6.2) * flatRoofTints.length)]);
      const rr = tmpColor.r, rg = tmpColor.g, rb = tmpColor.b;

      const tris = THREE.ShapeUtils.triangulateShape(vec2s, []);
      const roofBase = pos.length / 3;
      for (let i = 0; i < ringEN.length; i++) {
        pos.push(-ringEN[i].e, bldH, ringEN[i].n);
        norm.push(0, 1, 0);
        uvs.push(ringEN[i].e / 6.0, ringEN[i].n / 6.0);
        cols.push(rr, rg, rb);
      }
      for (let t = 0; t < tris.length; t++) {
        const a = tris[t][0], bIdx = tris[t][1], c = tris[t][2];
        const ax = -ringEN[a].e, az = ringEN[a].n;
        const bx = -ringEN[bIdx].e, bz = ringEN[bIdx].n;
        const cx = -ringEN[c].e, cz = ringEN[c].n;
        const crossY = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
        if (crossY >= 0) groupBuckets[6].push(roofBase + a, roofBase + bIdx, roofBase + c);
        else groupBuckets[6].push(roofBase + a, roofBase + c, roofBase + bIdx);
      }

      // Parapet duvarı (dış + üst harpuşta + iç yüzey)
      const parH = 0.45;
      for (let i = 0; i < ringEN.length; i++) {
        const p0 = ringEN[i];
        const p1 = ringEN[(i + 1) % ringEN.length];
        const vx0 = -p0.e, vz0 = p0.n;
        const vx1 = -p1.e, vz1 = p1.n;
        const dx = vx1 - vx0, dz = vz1 - vz0;
        const segL = Math.hypot(dx, dz);
        if (segL < 0.2) continue;
        const nx = -dz / segL, nz = dx / segL;
        pushWallQuad(6, vx0, vz0, vx1, vz1, bldH, bldH + parH, nx, nz, 0, 0, segL / 4.0, 0.25, wr * 0.88, wg * 0.88, wb * 0.88, wr * 0.94, wg * 0.94, wb * 0.94);
        pushWallQuad(6, vx1, vz1, vx0, vz0, bldH, bldH + parH, -nx, -nz, 0, 0, segL / 4.0, 0.25, rr * 0.82, rg * 0.82, rb * 0.82, rr * 0.9, rg * 0.9, rb * 0.9);
      }

      // Çatı üstü asansör/merdiven kulesi + klima (HVAC) ünitesi kütleleri
      const pushRoofBox = (cx, cz, hw, hd, y0, y1, cr, cg, cb) => {
        const corners = [[cx - hw, cz - hd], [cx + hw, cz - hd], [cx + hw, cz + hd], [cx - hw, cz + hd]];
        for (let i = 0; i < 4; i++) {
          const c0 = corners[i], c1 = corners[(i + 1) % 4];
          const dx = c1[0] - c0[0], dz = c1[1] - c0[1];
          const l = Math.hypot(dx, dz) || 1;
          pushWallQuad(6, c0[0], c0[1], c1[0], c1[1], y0, y1, -dz / l, dx / l, 0, 0, l / 3.0, (y1 - y0) / 3.0, cr * 0.86, cg * 0.86, cb * 0.86, cr, cg, cb);
        }
        pushGroupTri(6, cx - hw, y1, cz - hd, cx - hw, y1, cz + hd, cx + hw, y1, cz + hd, 0, 0, 0, 1, 1, 1, cr * 0.94, cg * 0.94, cb * 0.94);
        pushGroupTri(6, cx - hw, y1, cz - hd, cx + hw, y1, cz + hd, cx + hw, y1, cz - hd, 0, 0, 1, 1, 1, 0, cr * 0.94, cg * 0.94, cb * 0.94);
      };

      if (area >= 65 && isPointInPolygonRing(cenE, cenN, ringEN) && hashNoise(seed, 9.4) > 0.24) {
        const pentW = Math.min(6.4, Math.max(2.4, Math.sqrt(area) * 0.26));
        const pentD = Math.min(5.2, Math.max(2.2, pentW * 0.82));
        const pentH = randRange(seed, 6.6, 1.9, 2.75);
        const cx = -cenE, cz = cenN;
        pushRoofBox(cx, cz, pentW * 0.5, pentD * 0.5, bldH + 0.02, bldH + pentH, wr * 0.86, wg * 0.86, wb * 0.86);

        // Yanına kompakt klima / chiller ünitesi
        if (area >= 120) {
          const acX = cx + pentW * 0.5 + 1.05;
          const acZ = cz - 0.35;
          if (isPointInPolygonRing(-acX, acZ, ringEN)) {
            pushRoofBox(acX, acZ, 0.62, 0.45, bldH + 0.02, bldH + 0.98, 0.72, 0.76, 0.82);
          }
        }
      }
    }
  }

  return {pos, norm, uvs, cols, groupBuckets};
}

const buildingViewPoint = new THREE.Vector3();

function buildingVisible(x, y, z, radius) {
  if (!camera) return false;
  buildingViewPoint.set(x,y,z).applyMatrix4(camera.matrixWorldInverse);
  const depth = -buildingViewPoint.z;
  if (depth < -radius || depth > (scene.fog?.far || camera.far) + radius) return false;
  const projection = camera.projectionMatrix.elements;
  return Math.abs(buildingViewPoint.x) <= depth/projection[0] + radius*(1 + 1/projection[0])
    && Math.abs(buildingViewPoint.y) <= depth/projection[5] + radius*(1 + 1/projection[5]);
}

function claimBuildingRange(pool, size) {
  const index = pool.free.findIndex(range => range.size >= size);
  if (index < 0) {
    const offset = pool.end;
    pool.end += size;
    return {offset,size};
  }
  const range = pool.free[index];
  const offset = range.offset;
  range.offset += size;
  range.size -= size;
  if (!range.size) pool.free.splice(index,1);
  return {offset,size};
}

function releaseBuildingRange(pool, range) {
  pool.free.push(range);
  pool.free.sort((a,b) => a.offset-b.offset);
  for (let i = pool.free.length - 1; i > 0; i--) {
    const before = pool.free[i-1], after = pool.free[i];
    if (before.offset + before.size !== after.offset) continue;
    before.size += after.size;
    pool.free.splice(i,1);
  }
  const tail = pool.free.at(-1);
  if (tail.offset + tail.size === pool.end) {
    pool.end = tail.offset;
    pool.free.pop();
  }
}

function makeBuildingAttribute(Type, size, components, previous) {
  const attribute = new THREE.BufferAttribute(new Type(size*components), components);
  attribute.setUsage(THREE.DynamicDrawUsage);
  if (previous) attribute.array.set(previous.array);
  return attribute;
}

function buildBuildingStream() {
  const group = new THREE.Group();
  osmWorldGroup.add(group);
  const attributes = { position:null, normal:null, uv:null, color:null };
  const layers = osmBldMats.map(material => ({material,end:0,free:[],index:null,mesh:null}));
  return {group,attributes,layers,vertices:{end:0,free:[]},active:new Map(),rising:new Set(),
    queue:[],retire:[],nextQueueAt:0,lat:osmAnchorLat,lon:osmAnchorLon,cos:osmCosLat};
}

function refreshBuildingLayer(stream, layer, releaseSharedAttributes = false) {
  const previous = layer.mesh?.geometry;
  if (previous) {
    // Three r170 removes every attached GPU buffer when a geometry is disposed.
    // Keep shared vertices, and keep the index if this layer is reusing it.
    if (!releaseSharedAttributes) {
      for (const name of Object.keys(stream.attributes)) previous.deleteAttribute(name);
    }
    if (previous.index === layer.index) previous.setIndex(null);
    previous.dispose();
  }
  const geometry = new THREE.BufferGeometry();
  for (const [name,attribute] of Object.entries(stream.attributes)) geometry.setAttribute(name,attribute);
  geometry.setIndex(layer.index);
  geometry.setDrawRange(0,layer.end);
  if (layer.mesh) {
    layer.mesh.geometry = geometry;
  } else {
    layer.mesh = new THREE.Mesh(geometry,layer.material);
    layer.mesh.frustumCulled = false;
    stream.group.add(layer.mesh);
  }
}

function appendStreamBuilding(stream, item) {
  const data = buildOsmBuildingGeometry(item.entry);
  if (!data.pos.length) return;
  const range = claimBuildingRange(stream.vertices,data.pos.length/3);
  if (!stream.attributes.position || stream.vertices.end > stream.attributes.position.count) {
    const size = Math.max(8192, stream.vertices.end, (stream.attributes.position?.count || 0)*2);
    for (const [name, components] of [['position',3],['normal',3],['uv',2],['color',3]]) {
      stream.attributes[name] = makeBuildingAttribute(Float32Array,size,components,stream.attributes[name]);
    }
    let releaseSharedAttributes = true;
    for (const layer of stream.layers) {
      if (!layer.mesh) continue;
      refreshBuildingLayer(stream, layer, releaseSharedAttributes);
      releaseSharedAttributes = false;
    }
  }
  const heights = new Float32Array(range.size);
  for (let i = 0; i < range.size; i++) {
    const j = i*3;
    data.pos[j] = (data.pos[j] - item.originE) * stream.cos/osmCosLat;
    data.pos[j+2] += item.originN;
    heights[i] = data.pos[j+1];
    data.pos[j+1] = 0;
  }
  for (const [name,values] of [['position',data.pos],['normal',data.norm],['uv',data.uvs],['color',data.cols]]) {
    const attribute = stream.attributes[name];
    const offset = range.offset*attribute.itemSize;
    attribute.array.set(values,offset);
    attribute.addUpdateRange(offset,values.length);
    attribute.needsUpdate = true;
  }
  const indices = [];
  data.groupBuckets.forEach((bucket,i) => {
    if (!bucket.length) return;
    const layer = stream.layers[i];
    const block = claimBuildingRange(layer,bucket.length);
    if (!layer.index || layer.end > layer.index.count) {
      layer.index = makeBuildingAttribute(Uint32Array,Math.max(2048,layer.end,(layer.index?.count || 0)*2),1,layer.index);
      refreshBuildingLayer(stream,layer);
    }
    for (let k = 0; k < bucket.length; k++) layer.index.array[block.offset+k] = range.offset + bucket[k];
    layer.index.addUpdateRange(block.offset,block.size);
    layer.index.needsUpdate = true;
    layer.mesh.geometry.setDrawRange(0,layer.end);
    indices.push({layer,block});
  });
  const building = {
    key:item.key, e:item.e, n:item.n, radius:item.radius, rearPad:item.rearPad,
    range, indices, heights, rise:0, targetRise:1
  };
  stream.active.set(item.key,building);
  stream.rising.add(building);
}

function removeStreamBuilding(stream, building) {
  for (const {layer,block} of building.indices) {
    // Unused triangles are degenerate until another building reuses this index range.
    layer.index.array.fill(0,block.offset,block.offset+block.size);
    layer.index.addUpdateRange(block.offset,block.size);
    layer.index.needsUpdate = true;
    releaseBuildingRange(layer,block);
    layer.mesh.geometry.setDrawRange(0,layer.end);
  }
  releaseBuildingRange(stream.vertices,building.range);
  stream.rising.delete(building);
  stream.active.delete(building.key);
}

function updateBuildingRise(stream, dt) {
  const position = stream.attributes.position;
  for (const building of stream.rising) {
    const duration = building.targetRise === 1 ? BUILDING_ENTRY_SECONDS : BUILDING_TRANSITION_SECONDS;
    const step = dt / duration;
    building.rise += Math.max(-step, Math.min(step, building.targetRise - building.rise));
    if (building.rise <= 0 && building.targetRise === 0) {
      removeStreamBuilding(stream,building);
      continue;
    }
    const scale = smoothstep(0, 1, building.rise);
    const start = building.range.offset*3;
    for (let i = 0; i < building.heights.length; i++) {
      position.array[start + i*3 + 1] = building.heights[i]*scale;
    }
    position.addUpdateRange(start,building.range.size*3);
    position.needsUpdate = true;
    if (building.rise === building.targetRise) stream.rising.delete(building);
  }
}

function buildingPlacement(stream, entry, originE, originN) {
  const {cenE,cenN,minE,maxE,minN,maxN,bld} = entry;
  const [lat,lon] = anchorENToLatLon(cenE,cenN);
  return {key:Math.round(lat*1e5)+','+Math.round(lon*1e5)+','+Math.round(entry.area/6),
    e:(cenE+originE)*stream.cos/osmCosLat,n:cenN+originN,originE,originN,entry,
    rearPad:Math.hypot(maxE-minE,maxN-minN)/2,
    radius:Math.hypot(maxE-minE,maxN-minN,Math.min(60,Number(bld.h)||25))/2 + 3};
}

function updateBuildingQueue(stream, now, originE, originN) {
  stream.nextQueueAt = now + BUILDING_QUEUE_MS;
  stream.queue.length = stream.retire.length = 0;
  stream.queueIndex = stream.retireIndex = 0;
  const cosRatio = osmCosLat/stream.cos;
  const far = scene.fog?.far || 165;
  const heading = osmSimHeadingDeg * Math.PI/180;
  const forwardE = Math.sin(heading), forwardN = Math.cos(heading);
  const viewYaw = osmRotGroup.rotation.y;
  const viewCos = Math.cos(viewYaw), viewSin = Math.sin(viewYaw);
  const measure = (building) => {
    const e = building.e*cosRatio-originE-osmSimE, n = building.n-originN-osmSimN;
    const distance = Math.hypot(e,n);
    const ahead = e*forwardE + n*forwardN;
    const behind = ahead < -BUILDING_REAR_M - building.rearPad;
    const close = !behind && distance <= far + BUILDING_AHEAD_MARGIN_M;
    const x = -e*viewCos+n*viewSin;
    const z = e*viewSin+n*viewCos;
    return {close,behind,distance,ahead,x,z};
  };
  for (const building of stream.active.values()) {
    const placement = measure(building);
    if (placement.behind || (!placement.close &&
        !buildingVisible(placement.x,building.radius-osmSimY,placement.z,building.radius))) {
      if (building.targetRise !== 0) stream.retire.push(building);
    } else if (building.targetRise === 0) {
      building.targetRise = 1;
      stream.rising.add(building);
    }
  }
  for (const entry of osmParsedBlds) {
    const item = entry.streamPlacement ??= buildingPlacement(stream,entry,originE,originN);
    if (stream.active.has(item.key)) continue;
    const placement = measure(item);
    if (!placement.close) continue;
    const sideways = Math.sqrt(Math.max(0,placement.distance**2-placement.ahead**2));
    item.priority = Math.max(0,placement.ahead-item.rearPad) + 1.6*sideways +
      (placement.ahead < 0 ? 85 : 0);
    stream.queue.push(item);
  }
  stream.queue.sort((a,b) => a.priority-b.priority);
}

function buildOsmBuildingsBatchFrame(dt, now) {
  if (!osmGroup?.visible || !Number.isFinite(osmAnchorLat) || !osmBldMats.length) return;
  const stream = osmBuildingStream ??= buildBuildingStream();
  const originE = (osmAnchorLon-stream.lon)*111320*osmCosLat;
  const originN = (osmAnchorLat-stream.lat)*111320;
  stream.group.scale.x = osmCosLat/stream.cos;
  stream.group.position.set(originE,0,-originN);
  // Re-evaluate the window at low frequency, with a tile swap invalidating the queue.
  if (now >= stream.nextQueueAt) updateBuildingQueue(stream,now,originE,originN);
  for (let count = 0; count < 2 && stream.retireIndex < stream.retire.length; count++) {
    const building = stream.retire[stream.retireIndex++];
    building.targetRise = 0;
    stream.rising.add(building);
  }
  updateBuildingRise(stream,dt);

  // Always give the nearest missing building a turn. Check the time before a second build.
  const deadline = performance.now() + 1.25;
  for (let count = 0; count < 2 && stream.active.size < OSM_BUILDING_LIMIT; count++) {
    if (stream.queueIndex >= stream.queue.length || (count > 0 && performance.now() >= deadline)) break;
    const item = stream.queue[stream.queueIndex++];
    if (!stream.active.has(item.key)) appendStreamBuilding(stream,item);
  }
}

// Sokak lambaları + YALNIZCA yeşil alan poligonları içine koordinat-seedli deterministik 4 tip ağaç/çalı yerleşimi
function buildOsmLampsAndGreenTrees(osmTrees, osmLamps) {
  const lampPts = [];
  const treePts = [];

  if (Array.isArray(osmLamps)) {
    for (let i = 0; i < osmLamps.length && lampPts.length < 220; i++) {
      const p = osmLamps[i];
      if (!Array.isArray(p) || p.length < 2) continue;
      const [e, n] = latLonToAnchorEN(p[0], p[1]);
      if (isPointInOsmSea(e, n) || isPointInOsmBuilding(e, n, 0.5) || isPointOnAnyOsmRoad(e, n, 0.95) || isNearOsmIntersection(e,n,8.5)) continue;
      lampPts.push({ e, n, yaw: 0 });
    }
  }

  const hasNearbyLamp = (e, n, rSq) => {
    for (let i = 0; i < lampPts.length; i++) {
      const de = e - lampPts[i].e, dn = n - lampPts[i].n;
      if (de * de + dn * dn < rSq) return true;
    }
    return false;
  };

  for (let w = 0; w < osmWays.length && lampPts.length < 220; w++) {
    const way = osmWays[w];
    if (way.hw === 'service' || way.hw === 'motorway') continue;
    const sides = way.totalWidth >= 6.4 ? [1, -1] : [(way.id % 2 === 0 ? 1 : -1)];
    const lampStep = 25.0;
    let cumDist = 0;
    let nextLamp = 10.0 + (way.id % 7);

    for (let s = 0; s < way.segs.length && lampPts.length < 220; s++) {
      const seg = way.segs[s];
      const segStart = cumDist;
      const segEnd = cumDist + seg.len;
      const rgtE = seg.uz, rgtN = -seg.ux;
      const segYaw = Math.atan2(-seg.ux, seg.uz);

      while (nextLamp < segEnd && lampPts.length < 220) {
        const localD = nextLamp - segStart;
        const ce = seg.e0 + seg.ux * localD;
        const cn = seg.n0 + seg.uz * localD;
        if (!isNearOsmIntersection(ce, cn, 7.0)) {
          for (let si = 0; si < sides.length && lampPts.length < 220; si++) {
            const side = sides[si];
            const off = way.halfW + 1.32;
            const le = ce + rgtE * side * off;
            const ln = cn + rgtN * side * off;
            if (!isPointInOsmSea(le, ln)
              && !isPointInOsmBuilding(le, ln, 0.42)
              && !isPointOnAnyOsmRoad(le, ln, 0.65)
              && !isNearOsmIntersection(le, ln, 8.5)
              && !hasNearbyLamp(le, ln, 144)) {
              lampPts.push({ e: le, n: ln, yaw: segYaw + (side === 1 ? 0 : Math.PI) });
            }
          }
        }
        nextLamp += lampStep;
      }
      cumDist = segEnd;
    }
  }

  if (lampPts.length > 0) {
    const count = lampPts.length;
    osmLampPoleInst = new THREE.InstancedMesh(osmLampPoleGeo, osmLampPoleMat, count);
    osmLampBulbInst = new THREE.InstancedMesh(osmLampBulbGeo, osmLampBulbMat, count);
    osmLampGlowInst = new THREE.InstancedMesh(osmLampGlowGeo, osmLampGlowMat, count);

    for (let i = 0; i < count; i++) {
      const lp = lampPts[i];
      const vx = -lp.e, vz = lp.n;
      tmpDummy.position.set(vx, 2.2, vz);
      tmpDummy.rotation.set(0, lp.yaw, 0);
      tmpDummy.scale.set(1, 1, 1);
      tmpDummy.updateMatrix();
      osmLampPoleInst.setMatrixAt(i, tmpDummy.matrix);

      tmpDummy.position.set(vx, 4.42, vz);
      tmpDummy.updateMatrix();
      osmLampBulbInst.setMatrixAt(i, tmpDummy.matrix);

      tmpDummy.position.set(vx, 0.024, vz);
      tmpDummy.rotation.set(-Math.PI / 2, 0, 0);
      tmpDummy.updateMatrix();
      osmLampGlowInst.setMatrixAt(i, tmpDummy.matrix);
    }
    osmLampPoleInst.instanceMatrix.needsUpdate = true;
    osmLampBulbInst.instanceMatrix.needsUpdate = true;
    osmLampGlowInst.instanceMatrix.needsUpdate = true;
    const wCond = getEffectiveWeather();
    osmLampGlowInst.visible = isDarkEffective() || wCond === 'fog' || wCond === 'storm';
    osmWorldGroup.add(osmLampPoleInst, osmLampBulbInst, osmLampGlowInst);
  }

  // Yeşil alan ağaç/çalı yerleşimi: YALNIZCA yeşil poligonların içinde (spor sahası/yol/bina/su hariç)
  const hasNearbyTree = (e, n, rSq) => {
    for (let i = 0; i < treePts.length; i++) {
      const de = e - treePts[i].e, dn = n - treePts[i].n;
      if (de * de + dn * dn < rSq) return true;
    }
    return false;
  };

  // 1) Yeşil alan içine düşen gerçek OSM natural=tree düğümleri
  if (Array.isArray(osmTrees) && osmGreenPolys.length > 0) {
    for (let i = 0; i < osmTrees.length && treePts.length < OSM_GREEN_MAX_TREES; i++) {
      const p = osmTrees[i];
      if (!Array.isArray(p) || p.length < 2) continue;
      const [e, n] = latLonToAnchorEN(p[0], p[1]);
      if (!isPointInOsmGreen(e, n, false) || isPointInOsmGreen(e, n, true)) continue;
      if (isPointInOsmSea(e, n) || isPointInOsmBuilding(e, n, 0.75) || isPointOnAnyOsmRoad(e, n, 0.85)) continue;
      const qLa = Math.round(p[0] * 10000);
      const qLo = Math.round(p[1] * 10000);
      const type = Math.floor(hashNoise(qLa * 0.13, qLo * 0.17) * 3) % 3;
      const scale = 0.92 + hashNoise(qLa * 0.29, qLo * 0.31) * 0.46;
      const yaw = hashNoise(qLa * 0.41, qLo * 0.19) * Math.PI * 2;
      treePts.push({ e, n, type, scale, yaw });
    }
  }

  // 2) Dünya enlem/boylam ızgarasına kilitli deterministik ağaç ve çalı yerleşimi (tile yenilenince titremez)
  for (let g = 0; g < osmGreenPolys.length && treePts.length < OSM_GREEN_MAX_TREES; g++) {
    const poly = osmGreenPolys[g];
    if (poly.kind === 'pitch') continue;

    const isForest = poly.kind === 'forest';
    const isScrub = poly.kind === 'scrub';
    const stepLat = isForest ? 0.000072 : 0.000098;
    const stepLon = stepLat / osmCosLat;
    const [minLat, minLon] = anchorENToLatLon(Math.max(-280, poly.minE), Math.max(-280, poly.minN));
    const [maxLat, maxLon] = anchorENToLatLon(Math.min(280, poly.maxE), Math.min(280, poly.maxN));

    const iLat0 = Math.floor(minLat / stepLat);
    const iLat1 = Math.ceil(maxLat / stepLat);
    const iLon0 = Math.floor(minLon / stepLon);
    const iLon1 = Math.ceil(maxLon / stepLon);

    for (let il = iLat0; il <= iLat1 && treePts.length < OSM_GREEN_MAX_TREES; il++) {
      for (let jl = iLon0; jl <= iLon1 && treePts.length < OSM_GREEN_MAX_TREES; jl++) {
        const keepRoll = hashNoise(il * 0.73, jl * 1.19);
        const densityThresh = isForest ? 0.22 : (isScrub ? 0.38 : 0.44);
        if (keepRoll < densityThresh) continue;

        const jLat = (il + 0.18 + hashNoise(il * 1.37, jl * 0.83) * 0.64) * stepLat;
        const jLon = (jl + 0.18 + hashNoise(il * 0.91, jl * 1.61) * 0.64) * stepLon;
        const [e, n] = latLonToAnchorEN(jLat, jLon);

        if (e < poly.minE || e > poly.maxE || n < poly.minN || n > poly.maxN) continue;
        if (!containsArea(poly, e, n)) continue;
        if (isPointInOsmGreen(e, n, true)) continue;
        if (isPointInOsmSea(e, n) || isPointInOsmBuilding(e, n, 0.8) || isPointOnAnyOsmRoad(e, n, 0.95)) continue;
        if (hasNearbyTree(e, n, isForest ? 22.0 : 34.0)) continue;

        const spRoll = hashNoise(il * 2.11, jl * 0.67);
        let type;
        if (isForest) {
          type = spRoll < 0.42 ? 0 : (spRoll < 0.74 ? 2 : (spRoll < 0.90 ? 1 : 3));
        } else if (isScrub) {
          type = spRoll < 0.55 ? 3 : (spRoll < 0.82 ? 1 : 0);
        } else {
          type = spRoll < 0.32 ? 1 : (spRoll < 0.62 ? 2 : (spRoll < 0.82 ? 0 : 3));
        }
        const scale = (type === 3 ? 0.88 : 0.86) + hashNoise(il * 1.77, jl * 2.39) * 0.52;
        const yaw = hashNoise(il * 0.53, jl * 1.93) * Math.PI * 2;
        treePts.push({ e, n, type, scale, yaw });
      }
    }
  }

  if (treePts.length > 0) {
    const byType = [[], [], [], []];
    const trunkList = [];
    for (let i = 0; i < treePts.length; i++) {
      byType[treePts[i].type].push(treePts[i]);
      if (treePts[i].type !== 3) trunkList.push(treePts[i]);
    }

    if (trunkList.length > 0) {
      osmTreeTrunkInst = new THREE.InstancedMesh(osmTreeTrunkGeo, osmTreeTrunkMat, trunkList.length);
      for (let i = 0; i < trunkList.length; i++) {
        const tp = trunkList[i];
        tmpDummy.position.set(-tp.e, 0.92 * tp.scale, tp.n);
        tmpDummy.rotation.set(0, tp.yaw, 0);
        tmpDummy.scale.set(tp.scale, tp.scale, tp.scale);
        tmpDummy.updateMatrix();
        osmTreeTrunkInst.setMatrixAt(i, tmpDummy.matrix);
      }
      osmTreeTrunkInst.instanceMatrix.needsUpdate = true;
      osmWorldGroup.add(osmTreeTrunkInst);
    }

    for (let t = 0; t < 4; t++) {
      const list = byType[t];
      if (!list.length) continue;
      const inst = new THREE.InstancedMesh(osmTreeCrownGeos[t], osmTreeCrownMats[t], list.length);
      for (let i = 0; i < list.length; i++) {
        const tp = list[i];
        tmpDummy.position.set(-tp.e, 0, tp.n);
        tmpDummy.rotation.set(0, tp.yaw, 0);
        tmpDummy.scale.set(tp.scale, tp.scale, tp.scale);
        tmpDummy.updateMatrix();
        inst.setMatrixAt(i, tmpDummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      osmWorldGroup.add(inst);
      osmTreeCrownInsts.push(inst);
    }
  }
}

function isNearRoundabout(e, n, radiusM) {
  const r2 = radiusM * radiusM;
  for (let w = 0; w < osmWays.length; w++) {
    const way = osmWays[w];
    if (!way.isRoundabout) continue;
    for (let i = 0; i < way.pts.length; i++) {
      const de = e - way.pts[i].e, dn = n - way.pts[i].n;
      if (de * de + dn * dn <= r2) return true;
    }
  }
  return false;
}

// 130–160 kapasiteli park araçları + 26–36 kapasiteli yumuşak viraj/takip mesafesi/kırmızı ışık uyumlu hareketli trafik
function buildOsmParkedAndTraffic() {
  const parked = [];
  const geos = getSculptedCarGeos();
  const profileCount = TRAFFIC_PROFILES.length;
  const MAX_PARKED = OSM_PARKED_MAX_CARS;

  const hasNearbyParked = (e, n, minDistSq) => {
    for (let i = 0; i < parked.length; i++) {
      const de = e - parked[i].e, dn = n - parked[i].n;
      if (de * de + dn * dn < minDistSq) return true;
    }
    return false;
  };

  for (let w = 0; w < osmWays.length && parked.length < MAX_PARKED; w++) {
    const way = osmWays[w];
    if (way.isRoundabout || way.br === 1 || way.hw === 'motorway' || way.hw === 'trunk' || way.hw === 'primary' || way.hw === 'service') continue;
    if (way.totalLen < 18) continue;

    // Tek şeritli sokaklarda ve ikincil/üçüncül mahalle caddelerinin dış kaldırım ceplerinde paralel park
    const allowOnCurb = way.isSingleLane || way.hw === 'residential' || way.hw === 'unclassified' || way.hw === 'tertiary';
    if (!allowOnCurb) continue;

    const veryNarrow = way.totalWidth < 4.7;
    const sides = veryNarrow ? [(way.id % 2 === 0 ? 1 : -1)] : [1, -1];
    const spacing = way.isSingleLane ? 11.2 : 14.5;
    const fillChance = way.isSingleLane ? 0.58 : 0.44;
    let cumDist = 0;
    let nextDist = 8.0 + (way.id % 4);

    for (let s = 0; s < way.segs.length && parked.length < MAX_PARKED; s++) {
      const seg = way.segs[s];
      const segStart = cumDist;
      const segEnd = cumDist + seg.len;
      const rgtE = seg.uz, rgtN = -seg.ux;
      const segYaw = Math.atan2(-seg.ux, seg.uz);

      while (nextDist < segEnd && parked.length < MAX_PARKED) {
        if (nextDist >= 7.5 && nextDist <= way.totalLen - 7.5) {
          const localD = nextDist - segStart;
          const ce = seg.e0 + seg.ux * localD;
          const cn = seg.n0 + seg.uz * localD;
          if (!isNearOsmIntersection(ce, cn, 8.0) && !isNearOsmCrossing(ce, cn, 7.5) && !isNearRoundabout(ce, cn, 10.5)) {
            const slotIdx = Math.round(nextDist / spacing);
            for (let si = 0; si < sides.length && parked.length < MAX_PARKED; si++) {
              const side = sides[si];
              if (hashNoise(way.id + slotIdx * 7.1, side * 3.3) > fillChance) continue;
              const baseLat = way.isSingleLane ? way.halfW + 0.36 : way.halfW + 0.52;
              const tryLat = [baseLat, baseLat - 0.16];
              for (let ti = 0; ti < tryLat.length; ti++) {
                const pe = ce + rgtE * side * tryLat[ti];
                const pn = cn + rgtN * side * tryLat[ti];
                if (osmHasSimPose && Math.hypot(pe - osmSimE, pn - osmSimN) < 7.5) continue;
                if (isPointInOsmSea(pe, pn)
                  || isPointInOsmGreen(pe, pn, false)
                  || isPointInOsmBuilding(pe, pn, 0.38)
                  || isPointOnAnyOsmRoad(pe, pn, 0.24, way.wayIdx)
                  || hasNearbyParked(pe, pn, 39.0)) continue;

                const pIdx = Math.floor(hashNoise(way.id + slotIdx, side + 9.1) * profileCount) % profileCount;
                const prof = TRAFFIC_PROFILES[pIdx];
                const colHex = OSM_NEUTRAL_CAR_COLORS[Math.floor(hashNoise(way.id * 2 + slotIdx, side + 2.4) * OSM_NEUTRAL_CAR_COLORS.length)];
                const yaw = (way.oneway === 0 && side === -1) ? (segYaw + Math.PI) : segYaw;
                parked.push({ e: pe, n: pn, yaw, pIdx, prof, colHex });
                break;
              }
            }
          }
        }
        nextDist += spacing;
      }
      cumDist = segEnd;
    }
  }

  if (parked.length > 0) {
    const byProf = Array.from({ length: profileCount }, () => []);
    for (let i = 0; i < parked.length; i++) byProf[parked[i].pIdx].push(parked[i]);

    osmParkedWheelInst = new THREE.InstancedMesh(osmCarWheelGeo, osmCarWheelMat, parked.length * 4);
    tmpDummy.rotation.order = 'YXZ';

    const isSnowNow = getEffectiveWeather() === 'snow' || isXmasSnowForced();
    let wIdx = 0;
    for (let p = 0; p < profileCount; p++) {
      const list = byProf[p];
      if (!list.length) continue;
      const bodyInst = new THREE.InstancedMesh(geos.bodyGeos[p], osmCarBodyMat, list.length);
      const cabInst = new THREE.InstancedMesh(geos.cabGeos[p], osmCarCabMat, list.length);
      const snowInst = new THREE.InstancedMesh(geos.snowGeos[p], osmCarSnowMat, list.length);
      snowInst.visible = isSnowNow;

      for (let i = 0; i < list.length; i++) {
        const pk = list[i];
        const prof = pk.prof;
        const vx = -pk.e, vz = pk.n;
        const fwdX = Math.sin(pk.yaw), fwdZ = Math.cos(pk.yaw);
        const rgtX = -fwdZ, rgtZ = fwdX;

        tmpDummy.position.set(vx, 0.0, vz);
        tmpDummy.rotation.set(0, pk.yaw, 0);
        tmpDummy.scale.set(1, 1, 1);
        tmpDummy.updateMatrix();
        bodyInst.setMatrixAt(i, tmpDummy.matrix);
        cabInst.setMatrixAt(i, tmpDummy.matrix);
        snowInst.setMatrixAt(i, tmpDummy.matrix);
        tmpColor.setHex(pk.colHex);
        bodyInst.setColorAt(i, tmpColor);

        const hw = prof.w * 0.5 - 0.09;
        const hl = prof.lBody * 0.31;
        const wOffs = [[-hw, hl], [hw, hl], [-hw, -hl], [hw, -hl]];
        for (let k = 0; k < 4; k++) {
          tmpDummy.position.set(vx + rgtX * wOffs[k][0] + fwdX * wOffs[k][1], 0.295, vz + rgtZ * wOffs[k][0] + fwdZ * wOffs[k][1]);
          tmpDummy.rotation.set(0, pk.yaw, Math.PI / 2);
          tmpDummy.scale.set(1, 1, 1);
          tmpDummy.updateMatrix();
          osmParkedWheelInst.setMatrixAt(wIdx++, tmpDummy.matrix);
        }
      }

      bodyInst.instanceMatrix.needsUpdate = true;
      if (bodyInst.instanceColor) bodyInst.instanceColor.needsUpdate = true;
      cabInst.instanceMatrix.needsUpdate = true;
      snowInst.instanceMatrix.needsUpdate = true;
      osmWorldGroup.add(bodyInst, cabInst, snowInst);
      osmParkedBodyInsts.push(bodyInst);
      osmParkedCabInsts.push(cabInst);
      osmParkedSnowInsts.push(snowInst);
    }

    osmParkedWheelInst.instanceMatrix.needsUpdate = true;
    osmWorldGroup.add(osmParkedWheelInst);
  }

  if (osmTrafficCars.length) return;

  // Hareketli Trafik (32 araç: yakın çok şeritli yollar + döner kavşaklar + bağlantı caddeleri)
  const refE = osmHasSimPose ? osmSimE : 0;
  const refN = osmHasSimPose ? osmSimN : 0;
  let trafficWays = osmWays
    .filter((w) => (w.isMultiLane || w.isRoundabout) && w.totalLen >= 22)
    .map((w) => {
      let minD = Infinity;
      for (let k = 0; k < w.pts.length; k++) {
        const d = Math.hypot(w.pts[k].e - refE, w.pts[k].n - refN);
        if (d < minD) minD = d;
      }
      return { w, minD };
    })
    .sort((a, b) => a.minD - b.minD)
    .slice(0, 14)
    .map((item) => item.w);

  if (trafficWays.length < 4) {
    const extra = osmWays
      .filter((w) => !w.isMultiLane && !w.isRoundabout && w.hw !== 'service' && w.totalLen >= 45)
      .slice(0, 6);
    trafficWays = trafficWays.concat(extra);
  }

  if (trafficWays.length > 0) {
    const capacity = trafficWays.reduce((sum, way) => sum + Math.max(1, Math.floor(way.totalLen / 26)), 0);
    for (let i = 0; i < Math.min(capacity, OSM_TRAFFIC_MAX_CARS); i++) {
      const way = trafficWays[i % trafficWays.length];
      const sign = way.oneway === -1 ? -1 : (way.oneway === 1 ? 1 : (i % 2 === 0 ? 1 : -1));
      const centers = laneCenters(way.segs[0], sign);
      const laneIdx = i % centers.length;
      const laneLat = centers[laneIdx];
      const slotOnWay = Math.floor(i / trafficWays.length);
      if (slotOnWay >= Math.max(1, Math.floor(way.totalLen / 26))) continue;
      const span = Math.max(12, way.totalLen - 8);
      const startDist = ((slotOnWay * 21.5 + i * 7.3) % span) + 4;
      const spawnDist = sign === 1 ? startDist : Math.max(4, way.totalLen - startDist);
      if (way.wayIdx === roadTrack?.wayIdx && sign === roadTrack.sign &&
          Math.abs(roadTrack.lane - laneLat) < 2.5) continue;
      const spawn = sampleTrackedWay(way, spawnDist);
      if (Math.hypot(spawn.e - refE, spawn.n - refN) < 14 ||
          osmTrafficCars.some(car => Math.hypot(car.e - spawn.e, car.n - spawn.n) < 10)) continue;
      const pIdx = i % profileCount;
      const prof = TRAFFIC_PROFILES[pIdx];
      const colHex = OSM_NEUTRAL_CAR_COLORS[(i * 3 + slotOnWay) % OSM_NEUTRAL_CAR_COLORS.length];
      const baseSpeed = way.isRoundabout
        ? 6.8
        : (way.hw === 'motorway' || way.hw === 'trunk' ? 15.0 : 8.8 + (i % 4) * 1.25);

      osmTrafficCars.push({
        wayIdx: way.wayIdx,
        sign,
        laneIdx,
        laneLat,
        dist: spawnDist,
        baseSpeed,
        curSpeed: baseSpeed,
        yaw: NaN,
        e: spawn.e, n: spawn.n,
        exiting: false, retry: 0,
        braking: false,
        pIdx,
        prof,
        colHex,
        wheelRot: 0
      });
    }

    const tc = osmTrafficCars.length;
    if (!tc) return;
    const isSnowNow = getEffectiveWeather() === 'snow' || isXmasSnowForced();
    for (let p = 0; p < profileCount; p++) {
      const bInst = new THREE.InstancedMesh(geos.bodyGeos[p], osmCarBodyMat, tc);
      const cInst = new THREE.InstancedMesh(geos.cabGeos[p], osmCarCabMat, tc);
      const sInst = new THREE.InstancedMesh(geos.snowGeos[p], osmCarSnowMat, tc);
      bInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      cInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      sInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      bInst.frustumCulled = false;
      cInst.frustumCulled = false;
      sInst.frustumCulled = false;
      sInst.visible = isSnowNow;
      for (let i = 0; i < tc; i++) {
        tmpColor.setHex(osmTrafficCars[i].colHex);
        bInst.setColorAt(i, tmpColor);
      }
      if (bInst.instanceColor) bInst.instanceColor.needsUpdate = true;
      osmWorldGroup.add(bInst, cInst, sInst);
      osmTrafficBodyInsts.push(bInst);
      osmTrafficCabInsts.push(cInst);
      osmTrafficSnowInsts.push(sInst);
    }

    osmTrafficWheelInst = new THREE.InstancedMesh(osmCarWheelGeo, osmCarWheelMat, tc * 4);
    osmTrafficTailInst = new THREE.InstancedMesh(osmCarBoxGeo, osmTrafficTailMat, tc * 2);
    osmTrafficHeadInst = new THREE.InstancedMesh(osmCarBoxGeo, osmTrafficHeadMat, tc * 2);

    osmTrafficWheelInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    osmTrafficTailInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    osmTrafficHeadInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    osmTrafficWheelInst.frustumCulled = false;
    osmTrafficTailInst.frustumCulled = false;
    osmTrafficHeadInst.frustumCulled = false;

    osmWorldGroup.add(osmTrafficWheelInst, osmTrafficTailInst, osmTrafficHeadInst);
    updateOsmTraffic(0);
  }
}

function getBridgeElevation(way, distM) {
  if (!way || way.br !== 1 || !way.segs.length) return 0;
  const { seg, localT } = sampleTrackedWay(way, distM);
  return seg.y0 + (seg.y1 - seg.y0) * localT;
}

function bridgeVertexHeight(way, distM) {
  const length = way.bridge?.length ?? way.totalLen;
  if (way.br !== 1 || length < 6) return 0;
  if (way.bridge) distM = way.bridge.offset + way.bridge.sign * distM;
  const ramp = Math.min(16.0, length * 0.28);
  const up = smoothstep(0, ramp, distM);
  const dn = 1.0 - smoothstep(length - ramp, length, distM);
  return Math.min(4.1, ramp * 0.14) * Math.min(up, dn);
}

function getSignalPhaseState(phaseGroup) {
  const cyc = ((animClockSec % 20.0) + 20.0) % 20.0;
  const local = phaseGroup === 0 ? cyc : ((cyc + 10.0) % 20.0);
  if (local < 8.0) return 'green';
  if (local < 10.0) return 'amber';
  return 'red';
}

function syncOsmSignalColors() {
  if (!osmSignalPoints.length || !osmSignalRedInst || !osmSignalAmberInst || !osmSignalGreenInst) return;
  const s0 = getSignalPhaseState(0);
  const s1 = getSignalPhaseState(1);
  const key = `${s0}_${s1}`;
  if (key === osmSignalLastPhaseKey) return;
  osmSignalLastPhaseKey = key;

  for (let i = 0; i < osmSignalPoints.length; i++) {
    const st = osmSignalPoints[i].phaseGroup === 0 ? s0 : s1;
    tmpColor.setHex(st === 'red' ? 0xff3333 : 0x381212);
    osmSignalRedInst.setColorAt(i, tmpColor);
    tmpColor.setHex(st === 'amber' ? 0xfbbf24 : 0x36280a);
    osmSignalAmberInst.setColorAt(i, tmpColor);
    tmpColor.setHex(st === 'green' ? 0x22c55e : 0x0c2e19);
    osmSignalGreenInst.setColorAt(i, tmpColor);
  }
  if (osmSignalRedInst.instanceColor) osmSignalRedInst.instanceColor.needsUpdate = true;
  if (osmSignalAmberInst.instanceColor) osmSignalAmberInst.instanceColor.needsUpdate = true;
  if (osmSignalGreenInst.instanceColor) osmSignalGreenInst.instanceColor.needsUpdate = true;
}

function buildOsmSignalsAndCrossings(signalsList, crossingsList, dashPos, dashIdx) {
  osmPlacedCrossings = [];
  osmSignalPoints = [];
  const hasNearbyCrossing = (e, n, rSq) => {
    for (let i = 0; i < osmPlacedCrossings.length; i++) {
      const de = e - osmPlacedCrossings[i].e, dn = n - osmPlacedCrossings[i].n;
      if (de * de + dn * dn < rSq) return true;
    }
    return false;
  };
  const drawZebraAt = (projE, projN, seg, tVal) => {
    const wayObj = osmWays[seg.wayIdx];
    const y = getBridgeElevation(wayObj, (seg.cumStart || 0) + tVal * seg.len) + 0.026;
    const vx = -projE, vz = projN;
    const ux = -seg.ux, uz = seg.uz;
    const nx = uz, nz = -ux;
    const stripeCount = Math.max(4, Math.min(9, Math.floor((seg.halfW * 2 - 0.5) / 0.68)));
    const startOff = -((stripeCount - 1) * 0.66) * 0.5;
    for (let k = 0; k < stripeCount; k++) {
      const lat = startOff + k * 0.66;
      pushStripQuad(
        dashPos, dashIdx,
        vx + nx * lat - ux * 1.35, vz + nz * lat - uz * 1.35,
        vx + nx * lat + ux * 1.35, vz + nz * lat + uz * 1.35,
        nx, nz, 0.21, y
      );
    }
    osmPlacedCrossings.push({ e: projE, n: projN });
  };

  if (Array.isArray(crossingsList) && crossingsList.length) {
    for (let i = 0; i < crossingsList.length; i++) {
      const c = crossingsList[i];
      if (!Array.isArray(c) || c.length < 2) continue;
      const [e, n] = latLonToAnchorEN(c[0], c[1]);
      const m = matchOsmSegment(e, n, 0, false, false);
      if (!m || m.dist > m.seg.halfW + 2 || osmWays[m.seg.wayIdx]?.isRoundabout ||
          isNearRoundabout(m.projE,m.projN,7)) continue;
      if (hasNearbyCrossing(m.projE, m.projN, 64)) continue;
      drawZebraAt(m.projE, m.projN, m.seg, m.t);
    }
  }

  let procCrossings = 0;
  for (let i = 0; i < osmIntersections.length && procCrossings < 36; i++) {
    const ix = osmIntersections[i];
    if (!ix.hasMajor || ix.hasRoundabout || !Array.isArray(ix.wayIdxs)) continue;
    for (let wi = 0; wi < ix.wayIdxs.length && procCrossings < 36; wi++) {
      const way = osmWays[ix.wayIdxs[wi]];
      if (!way || !way.isMultiLane || way.isRoundabout || way.hw === 'motorway') continue;
      const sample0 = sampleWayAtDistance(way, 5.8);
      if (sample0 && Math.hypot(way.pts[0].e - ix.e, way.pts[0].n - ix.n) < 4.5 && !hasNearbyCrossing(sample0.e, sample0.n, 289)) {
        drawZebraAt(sample0.e, sample0.n, sample0.seg, sample0.localT);
        procCrossings++;
      }
      const sample1 = sampleWayAtDistance(way, Math.max(0, way.totalLen - 5.8));
      if (sample1 && Math.hypot(way.pts[way.pts.length - 1].e - ix.e, way.pts[way.pts.length - 1].n - ix.n) < 4.5 && !hasNearbyCrossing(sample1.e, sample1.n, 289)) {
        drawZebraAt(sample1.e, sample1.n, sample1.seg, sample1.localT);
        procCrossings++;
      }
    }
  }

  const hasNearbySignal = (e, n, rSq) => {
    for (let i = 0; i < osmSignalPoints.length; i++) {
      const de = e - osmSignalPoints[i].e, dn = n - osmSignalPoints[i].n;
      if (de * de + dn * dn < rSq) return true;
    }
    return false;
  };
  const tryPushSignal = (e, n) => {
    if (osmSignalPoints.length >= 55) return;
    const m = matchOsmSegment(e, n, 0, false, false);
    if (m && osmWays[m.seg.wayIdx]?.isRoundabout) return;
    let pe = e, pn = n, py = 0, yaw = 0, fwdE = 0, fwdN = 1, wayIdx = -1, distOnWay = 0;
    if (m && m.dist < 18) {
      const off = m.seg.halfW + 1.25;
      const back = Math.min(4, m.t*m.seg.len);
      pe = m.projE + m.rgtE*off - m.seg.ux*back;
      pn = m.projN + m.rgtN*off - m.seg.uz*back;
      distOnWay = (m.seg.cumStart || 0) + m.t * m.seg.len;
      py = getBridgeElevation(osmWays[m.seg.wayIdx], distOnWay);
      fwdE = m.fwdE;
      fwdN = m.fwdN;
      yaw = Math.atan2(-m.fwdE, m.fwdN);
      wayIdx = m.seg.wayIdx;
    }
    if (!isPointInOsmSea(pe, pn) && !isPointInOsmBuilding(pe, pn, 0.35) && !isPointOnAnyOsmRoad(pe,pn,0.72) && !hasNearbySignal(pe, pn, 441)) {
      const phaseGroup = Math.abs(fwdN) >= Math.abs(fwdE) ? 0 : 1;
      osmSignalPoints.push({ e: pe, n: pn, roadE: m ? m.projE : e, roadN: m ? m.projN : n, y: py, yaw, fwdE, fwdN, wayIdx, distOnWay, phaseGroup });
    }
  };

  if (Array.isArray(signalsList) && signalsList.length) {
    for (let i = 0; i < signalsList.length && osmSignalPoints.length < 55; i++) {
      const s = signalsList[i];
      if (!Array.isArray(s) || s.length < 2) continue;
      const [e, n] = latLonToAnchorEN(s[0], s[1]);
      tryPushSignal(e, n);
    }
  }

  for (let i = 0; i < osmIntersections.length && osmSignalPoints.length < 55; i++) {
    const ix = osmIntersections[i];
    if (!ix.hasMajor || ix.hasRoundabout) continue;
    tryPushSignal(ix.e, ix.n);
  }

  if (osmSignalPoints.length > 0) {
    const cnt = osmSignalPoints.length;
    osmSignalPoleInst = new THREE.InstancedMesh(osmSignalPoleGeo, osmSignalPoleMat, cnt);
    osmSignalArmInst = new THREE.InstancedMesh(osmSignalArmGeo, osmSignalPoleMat, cnt);
    osmSignalBoxInst = new THREE.InstancedMesh(osmSignalBoxGeo, osmSignalBoxMat, cnt);
    osmSignalRedInst = new THREE.InstancedMesh(osmSignalLensGeo, osmSignalRedMat, cnt);
    osmSignalAmberInst = new THREE.InstancedMesh(osmSignalLensGeo, osmSignalAmberMat, cnt);
    osmSignalGreenInst = new THREE.InstancedMesh(osmSignalLensGeo, osmSignalGreenMat, cnt);

    for (let i = 0; i < cnt; i++) {
      const sp = osmSignalPoints[i];
      const vx = -sp.e, vz = sp.n;
      const fwdX = Math.sin(sp.yaw), fwdZ = Math.cos(sp.yaw);
      const lftX = fwdZ, lftZ = -fwdX;

      tmpDummy.position.set(vx, sp.y + 2.15, vz);
      tmpDummy.rotation.set(0, sp.yaw, 0);
      tmpDummy.scale.set(1, 1, 1);
      tmpDummy.updateMatrix();
      osmSignalPoleInst.setMatrixAt(i, tmpDummy.matrix);

      tmpDummy.position.set(vx + lftX * 0.62, sp.y + 4.18, vz + lftZ * 0.62);
      tmpDummy.rotation.set(0, sp.yaw, 0);
      tmpDummy.updateMatrix();
      osmSignalArmInst.setMatrixAt(i, tmpDummy.matrix);

      const hx = vx + lftX * 1.15;
      const hz = vz + lftZ * 1.15;
      const hy = sp.y + 3.72;
      tmpDummy.position.set(hx, hy, hz);
      tmpDummy.rotation.set(0, sp.yaw, 0);
      tmpDummy.updateMatrix();
      osmSignalBoxInst.setMatrixAt(i, tmpDummy.matrix);

      tmpDummy.position.set(hx, hy + 0.30, hz);
      tmpDummy.updateMatrix();
      osmSignalRedInst.setMatrixAt(i, tmpDummy.matrix);

      tmpDummy.position.set(hx, hy, hz);
      tmpDummy.updateMatrix();
      osmSignalAmberInst.setMatrixAt(i, tmpDummy.matrix);

      tmpDummy.position.set(hx, hy - 0.30, hz);
      tmpDummy.updateMatrix();
      osmSignalGreenInst.setMatrixAt(i, tmpDummy.matrix);
    }

    osmSignalPoleInst.instanceMatrix.needsUpdate = true;
    osmSignalArmInst.instanceMatrix.needsUpdate = true;
    osmSignalBoxInst.instanceMatrix.needsUpdate = true;
    osmSignalRedInst.instanceMatrix.needsUpdate = true;
    osmSignalAmberInst.instanceMatrix.needsUpdate = true;
    osmSignalGreenInst.instanceMatrix.needsUpdate = true;
    osmSignalLastPhaseKey = '';
    syncOsmSignalColors();
    osmWorldGroup.add(
      osmSignalPoleInst, osmSignalArmInst, osmSignalBoxInst,
      osmSignalRedInst, osmSignalAmberInst, osmSignalGreenInst
    );
  }
}

// Kavşak yaklaşımı ve şerit orta çizgileri için 6 varyantlı uzun/kalın asfalt okları
function buildOsmRoadArrows() {
  const arrowPos = [];
  const arrowIdx = [];

  for (let w = 0; w < osmWays.length; w++) {
    const way = osmWays[w];
    if (way.hw === 'service' || way.hw === 'living_street' || way.totalLen < 20) continue;
    if (way.oneway === 0 && !way.isMultiLane) continue;

    const dirs = way.oneway === 1 ? [1] : (way.oneway === -1 ? [-1] : [1, -1]);


    for (let di = 0; di < dirs.length; di++) {
      const sign = dirs[di];
      const placeArrowSetAt = (distM) => {
        const sample = sampleWayAtDistance(way, distM);
        if (!sample || way.isRoundabout) return;
        if (isNearOsmCrossing(sample.e, sample.n, 9) || isNearOsmIntersection(sample.e,sample.n,10)) return;

        const seg = sample.seg;
        const y = getBridgeElevation(way, distM) + 0.023;
        const centers = laneCenters(seg, sign);
        const laneCnt = centers.length;

        for (let l = 0; l < laneCnt; l++) {
          const lat = centers[l];
          const pose = roadLanePose({sign,lane:lat},way,distM);
          pushRoadArrowGeometry(arrowPos, arrowIdx, -pose.e, pose.n, -pose.fwdE, pose.fwdN, y);
        }
      };

      // Kavşak yaklaşım okları (bitiş noktasından 13.5m geride)
      if (!way.isRoundabout && way.totalLen >= 26) {
        const appDist = sign === 1 ? (way.totalLen - 13.5) : 13.5;
        placeArrowSetAt(appDist);
      }

      // Ara blok düz yön okları (~36m aralıkla)
      const step = way.isRoundabout ? 22.0 : 36.0;
      for (let d = 18.0; d <= way.totalLen - 22.0; d += step) {
        if (Math.abs(d - (sign > 0 ? way.totalLen - 13.5 : 13.5)) >= 9) placeArrowSetAt(d);
      }
    }
  }

  if (arrowPos.length > 0) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(arrowPos, 3));
    geo.setIndex(arrowIdx);
    geo.computeVertexNormals();
    osmArrowMesh = new THREE.Mesh(geo, osmArrowMat);
    osmWorldGroup.add(osmArrowMesh);
  }
}

function sampleWayAtDistance(way, distM) {
  let rem = Math.max(0, Math.min(way.totalLen, distM));
  for (let i = 0; i < way.segs.length; i++) {
    const seg = way.segs[i];
    if (rem <= seg.len || i === way.segs.length - 1) {
      const clamped = Math.min(seg.len, rem);
      return {
        seg,
        localT: seg.len > 1e-4 ? clamped / seg.len : 0,
        e: seg.e0 + seg.ux * clamped,
        n: seg.n0 + seg.uz * clamped
      };
    }
    rem -= seg.len;
  }
  return null;
}

function findConnectedNextWay(curWay, curSign) {
  if (!curWay || !curWay.segs.length || !osmWays.length) return null;
  const endSeg = curSign === 1 ? curWay.segs[curWay.segs.length - 1] : curWay.segs[0];
  const endE = curSign === 1 ? endSeg.e1 : endSeg.e0;
  const endN = curSign === 1 ? endSeg.n1 : endSeg.n0;
  const exitUx = endSeg.ux * curSign;
  const exitUz = endSeg.uz * curSign;

  let best = null;
  let bestScore = -Infinity;

  const options = osmExitCells.get(roadCell(endE) + ',' + roadCell(endN));
  if (!options) return null;
  for (const exit of options) {
    const cand = exit.way;
    if (cand === curWay || (cand.oneway && cand.oneway !== exit.sign) || cand.hw === 'service' || cand.totalLen < 12) continue;
    const gap = Math.hypot(exit.e - endE, exit.n - endN);
    if (gap > ROAD_LINK_GAP_M) continue;
    const dot = (exit.segment.ux * exitUx + exit.segment.uz * exitUz) * exit.sign;
    const score = dot * 10 - gap;
    if (dot > -0.15 && score > bestScore) { bestScore = score; best = exit; }
  }
  return best;
}

function rebindTraffic(coordinates) {
  for (let i = 0; i < coordinates.length; i++) {
    const car = osmTrafficCars[i];
    [car.e,car.n] = latLonToAnchorEN(...coordinates[i]);
    if (car.exiting) continue;
    const heading = normalizeDeg(-car.yaw * 180 / Math.PI);
    const match = matchOsmSegment(car.e,car.n,heading,true,true);
    car.detached = !match || match.dist > match.seg.halfW + 1 ||
      Math.abs(shortestAngleDiffDeg(heading,match.travelBearingDeg)) > 35;
    if (car.detached) { car.wayIdx = -1; continue; }
    car.atEnd = false;
    car.wayIdx = match.seg.wayIdx;
    car.sign = match.travelSign;
    car.dist = roadDistance(match);
    const centers = laneCenters(match.seg, car.sign);
    car.laneLat = centers.reduce((best,lane) =>
      Math.abs(lane-match.rawLatOffset)<Math.abs(best-match.rawLatOffset) ? lane : best);
    const pose = roadLanePose({sign: car.sign,lane:car.laneLat},osmWays[car.wayIdx],car.dist);
    car.shiftE = car.e - pose.e;
    car.shiftN = car.n - pose.n;
  }
}

const trafficCameraPoint = new THREE.Vector3();
function trafficOffscreen(e,n) {
  const de = e - osmSimE, dn = n - osmSimN;
  const angle = osmRotGroup.rotation.y;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  trafficCameraPoint.set(-de*cos + dn*sin, 1, de*sin + dn*cos);
  trafficCameraPoint.applyMatrix4(camera.matrixWorldInverse);
  if (-trafficCameraPoint.z > scene.fog.far + 4) return true;
  if (trafficCameraPoint.z > 4) return true;
  if (trafficCameraPoint.z > -5) return false;
  trafficCameraPoint.applyMatrix4(camera.projectionMatrix);
  return Math.abs(trafficCameraPoint.x) > 1.28 || Math.abs(trafficCameraPoint.y) > 1.28;
}

function respawnTrafficCarDistant(tc, idx) {
  const refE = osmHasSimPose ? osmSimE : 0;
  const refN = osmHasSimPose ? osmSimN : 0;
  let bestWay, bestSign, bestPoint, bestScore = Infinity;
  for (let w = 0; w < osmWays.length; w++) {
    const cand = osmWays[(w + idx * 7) % osmWays.length];
    if (cand.hw === 'service' || cand.totalLen < 22 || cand.wayIdx === roadTrack?.wayIdx) continue;
    for (let sign = 1; sign >= -1; sign -= 2) {
      if (cand.oneway && sign !== cand.oneway) continue;
      const pt = sign > 0 ? cand.pts[0] : cand.pts.at(-1);
      const dist = Math.hypot(pt.e - refE, pt.n - refN);
      const score = Math.abs(dist - 135);
      if (dist < 72 || score >= bestScore || !trafficOffscreen(pt.e,pt.n)) continue;
      if (osmTrafficCars.some(other => other !== tc && !other.exiting &&
          Math.hypot(other.e - pt.e, other.n - pt.n) < 12)) continue;
      bestWay = cand; bestSign = sign; bestPoint = pt; bestScore = score;
    }
  }
  if (!bestWay) {
    tc.exiting = true;
    tc.retry = 1 + idx * 0.07;
    return;
  }
  tc.e = bestPoint.e; tc.n = bestPoint.n;
  tc.wayIdx = bestWay.wayIdx;
  tc.sign = bestSign;
  tc.dist = bestSign === 1 ? 0.5 : Math.max(0.5, bestWay.totalLen - 0.5);
  const centers = laneCenters(bestWay.segs[0], bestSign);
  tc.laneIdx = idx % centers.length;
  tc.laneLat = centers[tc.laneIdx];
  tc.exiting = tc.detached = false;
  tc.shiftE = tc.shiftN = 0;
  tc.retry = 0;
  tc.curSpeed = tc.baseSpeed * 0.7;
  tc.yaw = NaN;
}

function updateOsmTraffic(dt) {
  syncOsmSignalColors();

  if (!osmTrafficCars.length || !osmTrafficBodyInsts.length) return;
  tmpDummy.rotation.order = 'YXZ';

  const s0 = getSignalPhaseState(0);
  const s1 = getSignalPhaseState(1);

  const heading = osmSimHeadingDeg * Math.PI / 180;
  const east = Math.sin(heading), north = Math.cos(heading);
  // Reuse linked lists per road and direction instead of comparing unrelated cars.
  for (const tc of osmTrafficCars) {
    const way = osmWays[tc.wayIdx];
    if (way) way.forward = way.reverse = null;
  }
  for (const tc of osmTrafficCars) {
    const way = osmWays[tc.wayIdx];
    if (!way || tc.exiting) continue;
    const key = tc.sign > 0 ? 'forward' : 'reverse';
    tc.next = way[key];
    way[key] = tc;
  }
  for (let i = 0; i < osmTrafficCars.length; i++) {
    const tc = osmTrafficCars[i];
    if (tc.detached || tc.atEnd) {
      if (!trafficOffscreen(tc.e,tc.n)) continue;
      tc.detached = tc.atEnd = false;
      tc.exiting = true;
    }
    if (tc.exiting) {
      tc.retry -= dt;
      if (tc.retry <= 0) respawnTrafficCarDistant(tc, i);
      continue;
    }

    const way = osmWays[tc.wayIdx];
    if (!way || !way.segs.length) continue;

    let targetSpd = tc.baseSpeed;
    const sampleNow = sampleWayAtDistance(way, tc.dist);

    // 1) Aynı yol, aynı yön ve aynı şeritte öndeki araçla güvenli takip mesafesi
    for (let other = tc.sign > 0 ? way.forward : way.reverse; other; other = other.next) {
      if (other === tc) continue;
      if (other.yielding || other.exiting || other.wayIdx !== tc.wayIdx || other.sign !== tc.sign) continue;
      if (Math.abs(other.laneLat - tc.laneLat) > 1.45) continue;

      let gap = (other.dist - tc.dist) * tc.sign;
      if (way.isClosedLoop && gap < 0) gap += way.totalLen;
      if (gap > 0 && gap < 15.0) {
        const minGap = (tc.prof.lBody + other.prof.lBody) * 0.5 + 3.2;
        if (gap <= minGap) {
          targetSpd = 0;
        } else {
          const factor = (gap - minGap) / Math.max(1.0, 15.0 - minGap);
          targetSpd = Math.min(targetSpd, other.curSpeed * 0.85 + tc.baseSpeed * 0.15 * factor);
        }
      }
    }

    // 1b) Kullanıcının Polo aracına yaklaşıyorsa yere batıp kaybolmak yerine yumuşakça frenle
    if (!tc.yielding && sampleNow && osmHasSimPose && targetSpd > 0.1) {
      const fwdE = sampleNow.seg.ux * tc.sign;
      const fwdN = sampleNow.seg.uz * tc.sign;
      const rgtE = fwdN, rgtN = -fwdE;
      const carE = sampleNow.e + rgtE * tc.laneLat;
      const carN = sampleNow.n + rgtN * tc.laneLat;
      const deP = osmSimE - carE;
      const dnP = osmSimN - carN;
      const alongP = deP * fwdE + dnP * fwdN;
      const latP = Math.abs(deP * rgtE + dnP * rgtN);
      if (alongP > 0 && alongP < 16.0 && latP < 2.35) {
        if (alongP <= 6.2) {
          targetSpd = 0;
        } else {
          targetSpd = Math.min(targetSpd, tc.baseSpeed * ((alongP - 6.2) / 9.8));
        }
      }
    }

    // 2) Trafik ışığı kontrolü (kırmızı veya sarıda durma çizgisinde dur, yeşilde devam et)
    if (targetSpd > 0.1 && osmSignalPoints.length > 0 && !way.isRoundabout && sampleNow) {
      const fwdE = sampleNow.seg.ux * tc.sign;
      const fwdN = sampleNow.seg.uz * tc.sign;
      for (let s = 0; s < osmSignalPoints.length; s++) {
        const sp = osmSignalPoints[s];
        if (sp.wayIdx >= 0 && sp.wayIdx !== tc.wayIdx) continue;
        const phase = sp.phaseGroup === 0 ? s0 : s1;
        if (phase === 'green') continue;
        const de = sp.roadE - sampleNow.e;
        const dn = sp.roadN - sampleNow.n;
        const along = de * fwdE + dn * fwdN;
        if (along < 2.2 || along > 16.5) continue;
        const lat = Math.abs(de * fwdN - dn * fwdE);
        if (lat > sampleNow.seg.halfW + 3.0) continue;
        const align = Math.abs(fwdE * sp.fwdE + fwdN * sp.fwdN);
        if (align < 0.65) continue;
        if (along <= 5.2) {
          targetSpd = 0;
        } else {
          targetSpd = Math.min(targetSpd, tc.baseSpeed * ((along - 5.2) / 11.3));
        }
      }
    }

    if (dt > 0) {
      const accelRate = targetSpd < tc.curSpeed ? 8.5 : 4.2;
      tc.curSpeed += (targetSpd - tc.curSpeed) * Math.min(1, dt * accelRate);
      if (tc.curSpeed < 0.08 && targetSpd === 0) tc.curSpeed = 0;
      tc.braking = targetSpd < tc.curSpeed - 0.6 || tc.curSpeed < 0.35;

      const nextDist = tc.dist + tc.sign * tc.curSpeed * dt;
      if (osmHasSimPose && Math.hypot(tc.e - osmSimE,tc.n - osmSimN) < 12) {
        const next = roadLanePose({sign:tc.sign,lane:tc.laneLat},way,nextDist);
        const gap = Math.hypot(next.e - osmSimE,next.n - osmSimN);
        const along = Math.abs((next.e - osmSimE)*east + (next.n - osmSimN)*north);
        const lateral = Math.abs((next.e - osmSimE)*north - (next.n - osmSimN)*east);
        if (gap < Math.hypot(tc.e - osmSimE,tc.n - osmSimN) && along < 5.4 && lateral < 2.35) {
          tc.curSpeed = 0;
          tc.braking = true;
          continue;
        }
      }
      tc.dist = nextDist;
      tc.wheelRot += tc.curSpeed * dt * 3.1;

      const reachedEnd = (tc.sign === 1 && tc.dist >= way.totalLen) || (tc.sign === -1 && tc.dist <= 0);
      if (reachedEnd) {
        if (way.isClosedLoop) {
          tc.dist = tc.sign === 1
            ? (tc.dist % way.totalLen)
            : (way.totalLen + (tc.dist % way.totalLen));
        } else {
          const nextLink = findConnectedNextWay(way, tc.sign);
          if (nextLink) {
            const nWay = nextLink.way;
            tc.wayIdx = nWay.wayIdx;
            tc.sign = nextLink.sign;
            tc.dist = nextLink.distance;
            const centers = laneCenters(nWay.segs[0], nextLink.sign);
            tc.laneLat = centers[tc.laneIdx % centers.length];
            const entry = roadLanePose({sign:tc.sign,lane:tc.laneLat},nWay,tc.dist);
            tc.shiftE = tc.e - entry.e;
            tc.shiftN = tc.n - entry.n;
          } else {
            tc.dist = Math.max(0, Math.min(way.totalLen, tc.dist));
            tc.curSpeed = 0;
            tc.braking = tc.atEnd = true;
          }
        }
      }
    }
  }

  for (let i = 0; i < osmTrafficCars.length; i++) {
    const tc = osmTrafficCars[i];
    let ce = tc.e, cn = tc.n, fwdE = -Math.sin(tc.yaw || 0), fwdN = Math.cos(tc.yaw || 0);
    let roadY = tc.roadY || 0, slope = tc.slope || 0;
    if (!tc.exiting && !tc.detached) {
      const way = osmWays[tc.wayIdx];
      if (!way || !way.segs.length) continue;
      const pose = roadLanePose({sign:tc.sign,lane:tc.laneLat},way,tc.dist);
      const {seg} = pose;
      fwdE = pose.fwdE;
      fwdN = pose.fwdN;
      const decay = Math.exp(-4*dt);
      tc.shiftE = (tc.shiftE || 0) * decay;
      tc.shiftN = (tc.shiftN || 0) * decay;
      ce = pose.e + tc.shiftE;
      cn = pose.n + tc.shiftN;
      roadY = tc.roadY = pose.y;
      slope = tc.slope = tc.sign * (seg.y1 - seg.y0) / seg.len;
    }

    tc.e = ce; tc.n = cn;
    const prof = tc.prof;
    const vx = -ce, vz = cn;
    const targetYaw = Math.atan2(-fwdE, fwdN);
    if (Number.isNaN(tc.yaw) || dt <= 0) {
      tc.yaw = targetYaw;
    } else {
      let dy = targetYaw - tc.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      tc.yaw += dy * Math.min(1, dt * 10.5);
    }
    const yaw = tc.yaw;
    const fwdX = Math.sin(yaw), fwdZ = Math.cos(yaw);
    const rgtX = -fwdZ, rgtZ = fwdX;

    // Project the moving car's footprint onto the Polo axes after turns and respawns.
    const de = ce - osmSimE, dn = cn - osmSimN;
    const along = de * east + dn * north;
    const lateral = Math.abs(de * north - dn * east);
    const across = Math.abs(fwdX * north + fwdZ * east);
    const parallel = Math.abs(fwdZ * north - fwdX * east);
    const halfWidth = prof.w * 0.51 + 0.06;
    const halfLength = prof.lBody * 0.5;
    const sideGap = 1.0 + across * halfLength + parallel * halfWidth;
    const endGap = 2.3 + parallel * halfLength + across * halfWidth;
    const buffer = tc.yielding ? 1.5 : 0;
    tc.yielding = tc.exiting || osmHasSimPose && lateral < sideGap + buffer &&
      Math.abs(along) < endGap + buffer && Math.abs(roadY - osmSimY) < 2.2;
    if (tc.yielding) {
      // Keep simulating without drawing any part of this car inside the reserved corridor.
      tmpDummy.matrix.makeScale(0, 0, 0);
      for (let p = 0; p < osmTrafficBodyInsts.length; p++) {
        osmTrafficBodyInsts[p].setMatrixAt(i, tmpDummy.matrix);
        osmTrafficCabInsts[p].setMatrixAt(i, tmpDummy.matrix);
        if (osmTrafficSnowInsts[p]?.visible) osmTrafficSnowInsts[p].setMatrixAt(i, tmpDummy.matrix);
      }
      for (let k = 0; k < 4; k++) osmTrafficWheelInst.setMatrixAt(i * 4 + k, tmpDummy.matrix);
      for (let k = 0; k < 2; k++) {
        osmTrafficTailInst.setMatrixAt(i * 2 + k, tmpDummy.matrix);
        osmTrafficHeadInst.setMatrixAt(i * 2 + k, tmpDummy.matrix);
      }
      continue;
    }

    for (let p = 0; p < osmTrafficBodyInsts.length; p++) {
      if (p === tc.pIdx) {
        tmpDummy.position.set(vx, roadY, vz);
        tmpDummy.rotation.set(-Math.atan(slope), yaw, 0);
        tmpDummy.scale.set(1, 1, 1);
      } else {
        tmpDummy.position.set(0, -60, 0);
        tmpDummy.rotation.set(0, 0, 0);
        tmpDummy.scale.set(0.001, 0.001, 0.001);
      }
      tmpDummy.updateMatrix();
      osmTrafficBodyInsts[p].setMatrixAt(i, tmpDummy.matrix);
      osmTrafficCabInsts[p].setMatrixAt(i, tmpDummy.matrix);
      if (osmTrafficSnowInsts[p]?.visible) osmTrafficSnowInsts[p].setMatrixAt(i, tmpDummy.matrix);
    }

    if (osmTrafficWheelInst) {
      const hw = prof.w * 0.5 - 0.09;
      const hl = prof.lBody * 0.31;
      const wOffs = [[-hw, hl], [hw, hl], [-hw, -hl], [hw, -hl]];
      for (let k = 0; k < 4; k++) {
        tmpDummy.position.set(vx + rgtX * wOffs[k][0] + fwdX * wOffs[k][1], roadY + 0.295 + slope * wOffs[k][1], vz + rgtZ * wOffs[k][0] + fwdZ * wOffs[k][1]);
        tmpDummy.rotation.set(tc.wheelRot, yaw, Math.PI / 2);
        tmpDummy.scale.set(1, 1, 1);
        tmpDummy.updateMatrix();
        osmTrafficWheelInst.setMatrixAt(i * 4 + k, tmpDummy.matrix);
      }
    }

    const lampOff = prof.w * 0.33;
    const lampY = roadY + 0.21 + prof.hBody * 0.56;
    const rearOff = -prof.lBody * 0.49;
    const frontOff = prof.lBody * 0.49;
    const tailW = tc.braking ? 0.44 : 0.35;
    const tailH = tc.braking ? 0.15 : 0.11;
    for (let s = 0; s < 2; s++) {
      const sideSign = s === 0 ? -1 : 1;
      tmpDummy.rotation.set(0, yaw, 0);
      tmpDummy.scale.set(tailW, tailH, 0.06);
      tmpDummy.position.set(vx + fwdX * rearOff + rgtX * sideSign * lampOff, lampY + slope * rearOff, vz + fwdZ * rearOff + rgtZ * sideSign * lampOff);
      tmpDummy.updateMatrix();
      osmTrafficTailInst.setMatrixAt(i * 2 + s, tmpDummy.matrix);

      tmpDummy.scale.set(0.36, 0.12, 0.06);
      tmpDummy.position.set(vx + fwdX * frontOff + rgtX * sideSign * lampOff, lampY + slope * frontOff, vz + fwdZ * frontOff + rgtZ * sideSign * lampOff);
      tmpDummy.updateMatrix();
      osmTrafficHeadInst.setMatrixAt(i * 2 + s, tmpDummy.matrix);
    }
  }

  for (let p = 0; p < osmTrafficBodyInsts.length; p++) {
    osmTrafficBodyInsts[p].instanceMatrix.needsUpdate = true;
    osmTrafficCabInsts[p].instanceMatrix.needsUpdate = true;
    if (osmTrafficSnowInsts[p]?.visible) osmTrafficSnowInsts[p].instanceMatrix.needsUpdate = true;
  }
  if (osmTrafficWheelInst) osmTrafficWheelInst.instanceMatrix.needsUpdate = true;
  osmTrafficTailInst.instanceMatrix.needsUpdate = true;
  osmTrafficHeadInst.instanceMatrix.needsUpdate = true;
}

function buildOsmRoundaboutXmasTrees() {
  if (!isXmasActive() || osmRoundaboutXmasGroup || !osmWorldGroup || !osmRoundaboutIslands.length) return;
  if (!osmXmasTreeSharedGeos) {
    osmXmasTreeSharedGeos = {
      trunk: new THREE.CylinderGeometry(0.22, 0.32, 1.05, 7),
      cones: [
        new THREE.ConeGeometry(1.72, 1.65, 10),
        new THREE.ConeGeometry(1.38, 1.48, 10),
        new THREE.ConeGeometry(1.02, 1.32, 10),
        new THREE.ConeGeometry(0.64, 1.08, 10)
      ],
      star: new THREE.OctahedronGeometry(0.30, 0),
      orb: new THREE.SphereGeometry(0.11, 6, 5)
    };
  }
  if (!osmXmasTreeSharedMats) {
    osmXmasTreeSharedMats = {
      trunk: new THREE.MeshStandardMaterial({ color: 0x4b3321, roughness: 0.92, fog: true }),
      pine: new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.85, fog: true }),
      star: makeTwinkleMat(0xfde047, 3.2, 0.4),
      orbs: [
        makeTwinkleMat(0xef4444, 3.6, 0.0),
        makeTwinkleMat(0xfacc15, 4.1, 1.4),
        makeTwinkleMat(0x38bdf8, 3.4, 2.7),
        makeTwinkleMat(0x4ade80, 4.4, 4.1)
      ]
    };
  }

  osmRoundaboutXmasGroup = new THREE.Group();
  const tierY = [1.55, 2.55, 3.48, 4.28];
  const tierR = [1.52, 1.22, 0.88, 0.52];

  const islands = osmRoundaboutIslands.filter(isl => isl.rInner >= 1.65);
  const geo = osmXmasTreeSharedGeos, mat = osmXmasTreeSharedMats;
  const batch = (geometry, material, count = 1) => {
    const mesh = new THREE.InstancedMesh(geometry, material, islands.length * count);
    osmRoundaboutXmasGroup.add(mesh);
    return mesh;
  };
  if (islands.length) {
    const trunk = batch(geo.trunk, mat.trunk), star = batch(geo.star, mat.star);
    const cones = geo.cones.map(g => batch(g, mat.pine));
    const orbs = mat.orbs.map(m => batch(geo.orb, m, 4));
    const matrix = new THREE.Matrix4();
    islands.forEach((isl, i) => {
      const scale = Math.min(1.65, (isl.rInner - 0.55) / 1.95);
      const place = (mesh, slot, x, y, z) => {
        matrix.makeScale(scale, scale, scale).setPosition(-isl.ce + x*scale, 0.03 + y*scale, isl.cn + z*scale);
        mesh.setMatrixAt(slot, matrix);
      };
      place(trunk, i, 0, 0.52, 0);
      place(star, i, 0, 5.02, 0);
      cones.forEach((cone, t) => place(cone, i, 0, tierY[t], 0));
      for (let k = 0; k < 16; k++) {
        const t = Math.floor(k / 4), ang = k * 1.65 + i * 0.7;
        const rad = tierR[t] * (0.78 + (k % 2) * 0.14);
        place(orbs[k % 4], i * 4 + t, Math.cos(ang)*rad, tierY[t] - 0.36 + (k%4)*0.18, Math.sin(ang)*rad);
      }
    });
  }
  osmRoundaboutXmasGroup.visible = isXmasActive();
  osmWorldGroup.add(osmRoundaboutXmasGroup);
}

function refreshOsmCoastFallback() {
  const coastEff = isCoastEffective();
  const sideSign = getEffectiveCoastSide() === 1 ? 1 : -1;
  if (bosphorusBridgeOsm) {
    bosphorusBridgeOsm.visible = coastEff;
    if (coastEff) bosphorusBridgeOsm.position.x = sideSign * 68;
  }
  if (!osmCoastFallbackGroup) return;
  // A distant coastline in a 400 m tile may be entirely beyond the visible shore.
  const nearShore = coastEff && osmSeaSegs.some((s) => {
    const de = osmSimE - s.e0, dn = osmSimN - s.n0;
    const t = Math.max(0, Math.min(s.len, de * s.ue + dn * s.un));
    return Math.hypot(de - t * s.ue, dn - t * s.un) < 120;
  });
  const nearbyWater = coastEff && osmSeaSegs.water?.some(poly => {
    if (Math.max(poly.maxE - poly.minE, poly.maxN - poly.minN) < 140) return false;
    const radians = osmSimHeadingDeg * Math.PI / 180;
    for (const d of [30, 65, 115]) {
      if (containsArea(poly, osmSimE - sideSign * d * Math.cos(radians),
          osmSimN + sideSign * d * Math.sin(radians))) return true;
    }
    return false;
  });
  const coastOn = coastEff && !nearShore && !nearbyWater;
  osmCoastFallbackGroup.visible = coastOn;
  if (!coastOn) return;
  if (osmSeaFallbackMesh) osmSeaFallbackMesh.position.x = sideSign * 100;
  if (osmSeawallFallbackMesh) osmSeawallFallbackMesh.position.x = sideSign * 10.2;
}

async function prepareOsmSceneData(payload, prepared, isCurrent) {
  const coast = [];
  const seaSegments = [];
  const islands = [];
  let sliceStart = performance.now();
  const yieldIfBusy = () => {
    if (!isCurrent()) return Promise.resolve(false);
    if (performance.now() - sliceStart < 4) return null;
    return new Promise((resolve) => setTimeout(() => {
      sliceStart = performance.now();
      resolve(isCurrent());
    }, 0));
  };

  for (const raw of Array.isArray(payload.coast) ? payload.coast : []) {
    const pause = yieldIfBusy();
    if (pause && !(await pause)) return null;
    if (!Array.isArray(raw) || raw.length < 2) continue;
    const points = raw.map(([lat, lon]) => prepared.project(lat, lon));
    coast.push(points);
    for (let i = 1; i < points.length; i++) {
      const { e: e0, n: n0 } = points[i - 1];
      const de = points[i].e - e0, dn = points[i].n - n0;
      const len = Math.hypot(de, dn);
      if (len < 0.2) continue;
      const ue = de / len, un = dn / len;
      seaSegments.push({ e0, n0, len, ue, un, seaE: un, seaN: -ue });
    }
  }

  const water = [];
  seaSegments.water = [];
  for (const polygon of payload.water || []) {
    const pause = yieldIfBusy();
    if (pause && !(await pause)) return null;
    const rings = polygon.map(ring => ring.map(pair => prepared.project(...pair)));
    if (!rings[0]?.length) continue;
    const area = { pts: rings[0], holes: rings.slice(1), minE: Infinity, maxE: -Infinity, minN: Infinity, maxN: -Infinity };
    for (const {e, n} of area.pts) {
      area.minE = Math.min(area.minE, e); area.maxE = Math.max(area.maxE, e);
      area.minN = Math.min(area.minN, n); area.maxN = Math.max(area.maxN, n);
    }
    seaSegments.water.push(area);
    water.push(rings.map(ring => ring.map(({e,n}) => new THREE.Vector2(-e, -n))));
  }
  const footprints = await prepareOsmBuildingFootprints(
    Array.isArray(payload.blds) ? payload.blds : [], prepared.project, seaSegments, yieldIfBusy);
  if (!footprints || !isCurrent()) return null;
  const intersects = (e, n, margin) => isPointInOsmBuilding(e, n, margin, footprints.buildingCells);
  for (const road of prepared.rawWaysConverted) {
    const pause = yieldIfBusy();
    if (pause && !(await pause)) return null;
    road.metrics = resolveOsmRoadMetrics(road.way);
    road.wayPts = smoothWayPolyline(road.rawPts, road.metrics.isRoundabout,
      road.metrics.halfW, prepared.isPinnedNode, intersects, islands);
  }
  const roads = prepared.rawWaysConverted;
  for (const chain of roadChains(roads.filter(r => r.metrics.isRoundabout))) {
    if (!chain.closed || chain.parts.length < 2) continue;
    const pts = [];
    let width = 0;
    for (const {road} of chain.parts) {
      width = Math.max(width, road.metrics.halfW);
      for (const p of road.wayPts) pts.push(p);
    }
    const fit = fitCircleKasa(pts);
    if (!fit) continue;
    let min = Infinity, max = 0;
    for (const p of pts) {
      const radius = Math.hypot(p.e - fit.ce, p.n - fit.cn);
      min = Math.min(min, radius); max = Math.max(max, radius);
    }
    if (min - width >= 1.65 && max <= 75 && max < min * 1.6) {
      islands.push({ ce: fit.ce, cn: fit.cn, rInner: min - width });
    }
  }
  for (const {parts, closed} of roadChains(roads.filter(r => r.way.br === 1))) {
    if (closed) continue;
    let length = 0;
    for (const {road, reversed} of parts) {
      const dense = [road.wayPts[0]];
      const offset = length;
      for (let i = 1; i < road.wayPts.length; i++) {
        const a = road.wayPts[i - 1], b = road.wayPts[i];
        const d = Math.hypot(b.e - a.e, b.n - a.n);
        const count = Math.min(32, Math.ceil(d / 6));
        for (let k = 1; k < count; k++) dense.push({
          e: a.e + (b.e - a.e) * k / count, n: a.n + (b.n - a.n) * k / count
        });
        dense.push(b);
        length += d;
      }
      road.wayPts = dense;
      road.bridge = { offset: reversed ? length : offset, sign: reversed ? -1 : 1 };
    }
    for (const {road} of parts) road.bridge.length = length;
  }
  return { ...prepared, ...footprints, coast, water, seaSegments, islands };
}

function rebuildOsmGeometry(prepared) {
  if (!osmWorldGroup || !osmData || !Array.isArray(osmData.ways)) return;
  const nextAnchorLat = Number.isFinite(osmData.lat) ? osmData.lat : gpsLat;
  const nextAnchorLon = Number.isFinite(osmData.lon) ? osmData.lon : gpsLon;
  if (!Number.isFinite(nextAnchorLat) || !Number.isFinite(nextAnchorLon)) return;

  const trafficCoordinates = Number.isFinite(osmAnchorLat) && Number.isFinite(osmAnchorLon)
    ? osmTrafficCars.map(car => anchorENToLatLon(car.e,car.n)) : [];
  const previousGeo = osmHasSimPose && Number.isFinite(osmAnchorLat) && Number.isFinite(osmAnchorLon)
    ? anchorENToLatLon(osmSimE, osmSimN) : null;
  osmAnchorLat = nextAnchorLat;
  osmAnchorLon = nextAnchorLon;
  osmCosLat = Math.max(0.2, Math.cos((osmAnchorLat * Math.PI) / 180));
  if (previousGeo) [osmSimE, osmSimN] = latLonToAnchorEN(...previousGeo);

  disposeOsmMeshes();
  osmWays = [];
  osmSegments = [];
  osmSegmentCells.clear();
  osmExitCells.clear();
  roadJoin = null;
  osmMatchedWayIdx = -1;
  matchedHighway = null;
  matchedMaxSpeed = 0;
  roadTrack = null;
  roadCandidate = null;

  osmSeaSegs = prepared.seaSegments;
  osmBuildingCells = prepared.buildingCells;
  osmParsedBlds = prepared.buildings;
  osmRoundaboutIslands = prepared.islands;
  buildOsmCoastGeometry(prepared.coast, prepared.water);
  const { rawWaysConverted } = prepared;

  const swPos = [];
  const swUv = [];
  const swIdx = [];
  const roadPos = [];
  const roadUv = [];
  const roadIdx = [];
  const edgePos = [];
  const edgeIdx = [];
  const paintWays = [];
  const centerPos = [];
  const centerIdx = [];
  const dashPos = [];
  const dashIdx = [];

  for (let rw = 0; rw < rawWaysConverted.length; rw++) {
    const { way, wOrder, rawPts, metrics, wayPts } = rawWaysConverted[rw];
    const hw = metrics.hw;
    const lanes = metrics.lanes;
    const halfW = metrics.halfW;
    const oneway = way.o || 0;
    const name = way.n || '';
    const wayId = Number.isFinite(way.id) && way.id > 0 ? way.id : (wOrder + 1);
    const isMajor = hw === 'motorway' || hw === 'trunk' || hw === 'primary' || hw === 'secondary' || hw === 'tertiary';

    if (wayPts.length < 2) continue;

    const isClosedLoop = wayPts.length >= 4
      && Math.hypot(wayPts[0].e - wayPts[wayPts.length - 1].e, wayPts[0].n - wayPts[wayPts.length - 1].n) < 0.6;

    const waySegs = [];
    const wayBr = way.br || 0;
    const wayMs = parseRoadSpeed(way.ms);
    let totalPreLen = 0;
    for (let i = 0; i < wayPts.length - 1; i++) {
      totalPreLen += Math.hypot(wayPts[i + 1].e - wayPts[i].e, wayPts[i + 1].n - wayPts[i].n);
    }
    if (totalPreLen < 0.4) continue;

    const wayObj = {
      wayIdx: osmWays.length,
      id: wayId,
      hw,
      lanes,
      rawLanes: metrics.rawLanes,
      totalWidth: metrics.totalWidth,
      halfW,
      isMultiLane: metrics.isMultiLane,
      isNarrowOrSingle: metrics.isNarrowOrSingle,
      isSingleLane: metrics.isSingleLane,
      isRoundabout: metrics.isRoundabout,
      isClosedLoop,
      turnLanes: typeof way.tl === 'string' ? way.tl : '',
      oneway,
      br: wayBr,
      bridge: rawWaysConverted[rw].bridge,
      ms: wayMs,
      name,
      rawPts,
      pts: wayPts,
      segs: waySegs,
      totalLen: totalPreLen
    };

    const vPts = [];
    const yVals = [];
    let cumWayD = 0;

    for (let i = 0; i < wayPts.length; i++) {
      vPts.push({ vx: -wayPts[i].e, vz: wayPts[i].n, junction: prepared.isPinnedNode(wayPts[i]) });
      yVals.push(bridgeVertexHeight(wayObj, cumWayD));
      if (i < wayPts.length - 1) {
        const e0 = wayPts[i].e, n0 = wayPts[i].n;
        const e1 = wayPts[i + 1].e, n1 = wayPts[i + 1].n;
        const segLen = Math.hypot(e1 - e0, n1 - n0);
        if (segLen >= 0.05) {
          const ux = (e1 - e0) / segLen;
          const uz = (n1 - n0) / segLen;
          const bearingDeg = normalizeDeg((Math.atan2(ux, uz) * 180) / Math.PI);
          const segObj = {
            wayIdx: wayObj.wayIdx,
            segIdx: waySegs.length,
            junction: vPts[i].junction,
            y0: yVals[i],
            y1: bridgeVertexHeight(wayObj, cumWayD + segLen),
            e0, n0, e1, n1,
            len: segLen,
            cumStart: cumWayD,
            ux, uz,
            bearingDeg,
            halfW,
            lanes,
            forwardLanes: metrics.forwardLanes,
            oneway,
            isRoundabout: metrics.isRoundabout,
            br: wayBr,
            maxSpeed: wayMs,
            name,
            hw
          };
          waySegs.push(segObj);
          osmSegments.push(segObj);
        }
        cumWayD += segLen;
      }
    }

    if (!waySegs.length) continue;
    osmWays.push(wayObj);

    // 1) Kaldırım / bordür şeridi (köprü ve otoyol hariç, zeminle asfalt arasında net kontrast)
    if (wayBr !== 1 && hw !== 'motorway' && hw !== 'trunk') {
      const swW = hw === 'service' ? 0.65 : 1.55;
      pushMiteredRibbon(swPos, swUv, swIdx, vPts, yVals, halfW + swW, -halfW - swW, 2.8, 2.8, -0.012, isClosedLoop);
    }

    // 2) Yumuşak spline asfalt yol yüzeyi
    pushMiteredRibbon(roadPos, roadUv, roadIdx, vPts, yVals, halfW, -halfW, 3.5, 3.5, 0.0, isClosedLoop);

    paintWays.push({way:wayObj,vPts,yVals,isMajor,forwardLanes:metrics.forwardLanes});
  }

  // Döner kavşak iç göbek bordür halkası (kaldırım matıyla)
  for (let r = 0; r < osmRoundaboutIslands.length; r++) {
    const isl = osmRoundaboutIslands[r];
    const segs = 24;
    const ringV = [];
    const ringY = [];
    for (let k = 0; k <= segs; k++) {
      const a = (k / segs) * Math.PI * 2;
      const e = isl.ce + Math.cos(a) * (isl.rInner - 0.18);
      const n = isl.cn + Math.sin(a) * (isl.rInner - 0.18);
      ringV.push({ vx: -e, vz: n });
      ringY.push(0);
    }
    pushMiteredRibbon(swPos, swUv, swIdx, ringV, ringY, 0.24, -0.24, 2.0, 2.0, 0.10, true);
  }

  // Yeşil alanları (ve döner kavşak yeşil göbeklerini) kaldırım/yolların altında kur
  buildOsmGreenAreas(osmData.greens);

  if (swPos.length > 0) {
    const swGeo = new THREE.BufferGeometry();
    swGeo.setAttribute('position', new THREE.Float32BufferAttribute(swPos, 3));
    swGeo.setAttribute('uv', new THREE.Float32BufferAttribute(swUv, 2));
    swGeo.setIndex(swIdx);
    swGeo.computeVertexNormals();
    osmSidewalkMesh = new THREE.Mesh(swGeo, osmSidewalkMat);
    osmWorldGroup.add(osmSidewalkMesh);
  }

  if (roadPos.length > 0) {
    const roadGeo = new THREE.BufferGeometry();
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadPos, 3));
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUv, 2));
    roadGeo.setIndex(roadIdx);
    roadGeo.computeVertexNormals();
    osmRoadMesh = new THREE.Mesh(roadGeo, osmRoadMat);
    osmWorldGroup.add(osmRoadMesh);
  }

  indexRoadGeometry(osmSegments, osmWays, osmSegmentCells, osmExitCells, ROAD_LINK_GAP_M, OSM_MATCH_MAX_DIST_M);
  for (const {way,vPts,yVals,isMajor,forwardLanes} of paintWays) {
    const {halfW,lanes,oneway,br:wayBr,isClosedLoop} = way;
    const gaps = osmRoadPaintGaps(way,vPts,yVals);
    // 3) Kenar bordür çizgileri
    const edgeOff = Math.max(0.2, halfW - 0.14);
    const eHalf = wayBr === 1 ? 0.14 : 0.068;
    pushMiteredRibbon(edgePos, null, edgeIdx, vPts, yVals, edgeOff + eHalf, edgeOff - eHalf, 0, 0, 0.015, isClosedLoop, gaps);
    pushMiteredRibbon(edgePos, null, edgeIdx, vPts, yVals, -edgeOff + eHalf, -edgeOff - eHalf, 0, 0, 0.015, isClosedLoop, gaps);

    // The lane centers and paint use the same boundaries in both travel directions.
    const layout = laneLayout(halfW, lanes, oneway, forwardLanes);
    for (let k = 1; k < lanes; k++) {
      const offset = -halfW + k * layout.width;
      const divider = !oneway && k === layout.forward;
      if (divider && isMajor) {
        pushMiteredRibbon(centerPos, null, centerIdx, vPts, yVals,
          offset + 0.068, offset - 0.068, 0, 0, 0.019, isClosedLoop, gaps);
      } else {
        pushDashedStripAlongPolyline(dashPos, dashIdx, vPts, yVals, offset, divider ? 0.058 : 0.052, 0.018, gaps);
      }
    }
  }

  if (edgePos.length > 0) {
    const edgeGeo = new THREE.BufferGeometry();
    edgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(edgePos, 3));
    edgeGeo.setIndex(edgeIdx);
    edgeGeo.computeVertexNormals();
    osmEdgeMesh = new THREE.Mesh(edgeGeo, osmEdgeMat);
    osmWorldGroup.add(osmEdgeMesh);
  }

  if (centerPos.length > 0) {
    const ctrGeo = new THREE.BufferGeometry();
    ctrGeo.setAttribute('position', new THREE.Float32BufferAttribute(centerPos, 3));
    ctrGeo.setIndex(centerIdx);
    ctrGeo.computeVertexNormals();
    osmCenterMesh = new THREE.Mesh(ctrGeo, osmCenterMat);
    osmWorldGroup.add(osmCenterMesh);
  }

  // Kavşakları, trafik ışıklarını ve yaya geçitlerini ÖNCE kur, osmLaneDashMesh'i TEK SEFERDE üret

  buildOsmIntersections();
  rebindTraffic(trafficCoordinates);
  buildOsmSignalsAndCrossings(osmData.signals, osmData.crossings, dashPos, dashIdx);

  if (dashPos.length > 0) {
    const dashGeo = new THREE.BufferGeometry();
    dashGeo.setAttribute('position', new THREE.Float32BufferAttribute(dashPos, 3));
    dashGeo.setIndex(dashIdx);
    dashGeo.computeVertexNormals();
    osmLaneDashMesh = new THREE.Mesh(dashGeo, osmLaneDashMat);
    osmWorldGroup.add(osmLaneDashMesh);
  }

  buildOsmRoadArrows();
  buildOsmRoundaboutXmasTrees();
  // Finish the road first. A replacement tile cancels outstanding scenery work.
  if (osmBuildingStream) osmBuildingStream.nextQueueAt = 0;
  sceneryTimer = setTimeout(() => {
    buildOsmLampsAndGreenTrees(osmData.trees, osmData.lamps);
    sceneryTimer = setTimeout(buildOsmParkedAndTraffic, 0);
  }, 0);
  buildOsmRouteRibbon();
  refreshOsmCoastFallback();

  refreshRoadMatch();
  if (gpsHasFix && acceptedPose && !osmHasSimPose) updateOsmMotion(0, 0);

  if (osmRotGroup && osmWorldGroup && osmHasSimPose) {
    applyOsmScenePose(0);
  }

  updateEnvBadge();
}

function matchOsmSegment(e, n, heading, useHeading, moving, lock = null) {
  const segments = osmSegmentCells.get(roadCell(e) + ',' + roadCell(n));
  return findRoadMatch(segments, e, n, heading, useHeading, moving, lock,
    osmMatchedWayIdx, osmMatchedTravelSign, OSM_MATCH_MAX_DIST_M);
}

function roadDistance(match) {
  return match.seg.cumStart + match.t * match.seg.len;
}

function sampleTrackedWay(way, distance) {
  const along = way.isClosedLoop
    ? ((distance % way.totalLen) + way.totalLen) % way.totalLen
    : distance;
  const bounded = Math.max(0, Math.min(way.totalLen, along));
  let lo = 0, hi = way.segs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    const seg = way.segs[mid];
    if (seg.cumStart + seg.len < bounded) lo = mid + 1;
    else hi = mid;
  }
  const seg = way.segs[lo];
  const offset = Math.max(0, Math.min(seg.len, bounded - seg.cumStart));
  return { seg, localT: offset / seg.len, e: seg.e0 + seg.ux * offset, n: seg.n0 + seg.uz * offset };
}

function updateMatchedRoad(seg, e, n, heading) {
  matchedHighway = seg?.hw ?? null;
  matchedMaxSpeed = seg?.maxSpeed || 0;
  if (!seg) return;
  const [lat, lon] = anchorENToLatLon(e, n);
  const onPreviousStreet = namedRoadFix &&
    !isGpsRelocation({lat,lon}, namedRoadFix, 65) &&
    Math.abs(shortestAngleDiffDeg(heading, namedRoadFix.heading)) < 45;
  let name = seg.name;
  if (!name && !onPreviousStreet) {
    const nearby = osmSegmentCells.get(roadCell(e) + ',' + roadCell(n));
    const named = nearby?.filter(candidate => candidate.name && candidate.br === seg.br && candidate.hw !== 'service');
    const match = findRoadMatch(named, e, n, heading, true, true, null, -1, 1, 8);
    if (match && match.dist <= 8 &&
        Math.abs(shortestAngleDiffDeg(heading,match.travelBearingDeg)) < 35) name = match.seg.name;
  }
  if (name) namedRoadFix = {lat,lon,heading,name};
  matchedRoadName = name || (onPreviousStreet ? namedRoadFix.name : '');
}

function selectRoad(match, entry = match) {
  roadJoin = null;
  const centers = laneCenters(match.seg, match.travelSign);
  const center = centers.reduce((best, lane) =>
    Math.abs(lane - match.rawLatOffset) < Math.abs(best - match.rawLatOffset) ? lane : best);
  roadTrack = {
    wayIdx: match.seg.wayIdx,
    sign: match.travelSign,
    distance: roadDistance(entry),
    fixDistance: roadDistance(match),
    lane: center,
    joining: osmHasSimPose,
    exitChoice: null
  };
  osmMatchedWayIdx = roadTrack.wayIdx;
  osmMatchedTravelSign = roadTrack.sign;
  updateMatchedRoad(match.seg, match.projE, match.projN, match.travelBearingDeg);
  updateEnvBadge();
  updateSpeedLimitHud();
}

function roadLanePose(track, way, distance) {
  const sample = sampleTrackedWay(way, distance);
  const {seg, localT} = sample;
  const i = seg.segIdx;
  const before = way.segs[i-1] || (way.isClosedLoop ? way.segs.at(-1) : null);
  const after = way.segs[i+1] || (way.isClosedLoop ? way.segs[0] : null);
  const pose = sampleDrivingCurve({e:seg.e0,n:seg.n0,ux:seg.ux,uz:seg.uz,len:seg.len},
    before, after, localT * seg.len, track.lane * track.sign);
  return {
    e: pose.e,
    n: pose.n,
    fwdE: pose.ux * track.sign,
    fwdN: pose.uz * track.sign,
    seg,
    y: sample.seg.y0 + (sample.seg.y1 - sample.seg.y0) * sample.localT
  };
}

function headingAt(sample, sign) {
  return normalizeDeg(sample.seg.bearingDeg + (sign < 0 ? 180 : 0));
}

function chooseConnectedRoad(way, track, remaining) {
  if (way.isClosedLoop || remaining > ROAD_LINK_LOOK_AHEAD_M) return null;
  const end = sampleTrackedWay(way, track.sign === 1 ? way.totalLen : 0);
  const heading = headingAt(end, track.sign);
  const options = osmExitCells.get(roadCell(end.e) + ',' + roadCell(end.n));
  if (!options) return null;
  const ranked = [];
  for (const exit of options) {
    if (exit.way === way || Math.hypot(exit.e - end.e, exit.n - end.n) > ROAD_LINK_GAP_M) continue;
    const ahead = sampleTrackedWay(exit.way, exit.distance + exit.sign * 8);
    const outHeading = headingAt(ahead, exit.sign);
    const turn = Math.abs(shortestAngleDiffDeg(outHeading, heading));
    if (turn > 120) continue;
    const observed = roadCandidate?.wayIdx === exit.way.wayIdx && roadCandidate.sign === exit.sign;
    const headingError = hasGpsHeading ? Math.abs(shortestAngleDiffDeg(outHeading, gpsHeadingDeg)) : Infinity;
    if (hasGpsHeading && headingError > ROAD_SWITCH_HEADING_DEG) continue;
    ranked.push({ exit, observed, headingError, turn });
  }
  // Only measured direction and connected road geometry can select an exit.
  const observed = ranked.find((item) => item.observed && item.headingError <= ROAD_SWITCH_HEADING_DEG);
  if (observed) return observed.exit;
  const straight = ranked.filter((item) => item.turn <= 27).sort((x, y) => x.turn - y.turn);
  if (straight.length && (straight.length === 1 || straight[1].turn - straight[0].turn >= 15)) {
    return straight[0].exit;
  }
  return null;
}

function sampleRoadJoin(join, t) {
  const u = 1 - t;
  const { start, end, handle } = join;
  const p1E = start.e + start.fwdE * handle, p1N = start.n + start.fwdN * handle;
  const p2E = end.e - end.fwdE * handle, p2N = end.n - end.fwdN * handle;
  return {
    e: u ** 3 * start.e + 3 * u * u * t * p1E + 3 * u * t * t * p2E + t ** 3 * end.e,
    n: u ** 3 * start.n + 3 * u * u * t * p1N + 3 * u * t * t * p2N + t ** 3 * end.n,
    fwdE: u * u * (p1E - start.e) + 2 * u * t * (p2E - p1E) + t * t * (end.e - p2E),
    fwdN: u * u * (p1N - start.n) + 2 * u * t * (p2N - p1N) + t * t * (end.n - p2N)
  };
}

function beginRoadJoin(exit, way, remaining) {
  const start = roadLanePose(roadTrack, way, roadTrack.distance);
  const distanceIntoExit = Math.min(5, exit.sign > 0 ? exit.way.totalLen - exit.distance : exit.distance);
  const entryDistance = exit.distance + exit.sign * distanceIntoExit;
  const entry = sampleTrackedWay(exit.way, entryDistance);
  const prevFixDistance = roadTrack.fixDistance;
  const prevTrackDistance = roadTrack.distance;
  const prevSign = roadTrack.sign;
  selectRoad({ seg: entry.seg, t: entry.localT, travelSign: exit.sign, rawLatOffset: roadTrack.lane });
  roadTrack.joining = false;
  roadTrack.fixDistance = entryDistance + exit.sign *
    (prevSign * (prevFixDistance - prevTrackDistance) - remaining - distanceIntoExit);
  const end = roadLanePose(roadTrack, exit.way, entryDistance);
  const join = { start, end, handle: Math.max(0.8, Math.min(4, (remaining + distanceIntoExit) * 0.42)),
    lengths: [0], traveled: 0, startY: osmSimY, endY: end.y };
  let previous = start;
  for (let i = 1; i <= ROAD_JOIN_SAMPLES; i++) {
    const point = sampleRoadJoin(join, i / ROAD_JOIN_SAMPLES);
    join.lengths.push(join.lengths[i - 1] + Math.hypot(point.e - previous.e, point.n - previous.n));
    previous = point;
  }
  roadJoin = join;
}

function advanceRoadJoin(step) {
  const join = roadJoin;
  const total = join.lengths[ROAD_JOIN_SAMPLES];
  const requested = join.traveled + step;
  join.traveled = Math.min(total, requested);
  let i = 1;
  while (i < ROAD_JOIN_SAMPLES && join.lengths[i] < join.traveled) i++;
  const span = join.lengths[i] - join.lengths[i - 1];
  const fraction = span > 1e-5 ? (join.traveled - join.lengths[i - 1]) / span : 1;
  const pose = sampleRoadJoin(join, (i - 1 + fraction) / ROAD_JOIN_SAMPLES);
  osmSimE = pose.e;
  osmSimN = pose.n;
  osmSimHeadingDeg = normalizeDeg(Math.atan2(pose.fwdE, pose.fwdN) * 180 / Math.PI);
  osmSimY = join.startY + (join.endY - join.startY) * (total > 0 ? join.traveled / total : 1);
  if (join.traveled < total) return;

  roadJoin = null;
  const way = osmWays[roadTrack.wayIdx];
  roadTrack.distance = Math.max(0, Math.min(way.totalLen,
    roadTrack.distance + roadTrack.sign * (requested - total)));
  const next = roadLanePose(roadTrack, way, roadTrack.distance);
  osmSimE = next.e;
  osmSimN = next.n;
  osmSimHeadingDeg = normalizeDeg(Math.atan2(next.fwdE, next.fwdN) * 180 / Math.PI);
  osmSimY = next.y;
}

function refreshRoadMatch() {
  if (simulation) return;
  if (!gpsHasFix || !acceptedPose || !osmSegments.length || Date.now() - acceptedPose.timestamp > GPS_STALE_MS) return;
  const [e, n] = latLonToAnchorEN(acceptedPose.lat, acceptedPose.lon);
  const moving = gpsKmh >= GPS_ZERO_KMH_THRESHOLD;
  const best = matchOsmSegment(e, n, gpsHeadingDeg, hasGpsHeading, moving);
  if (!roadTrack) {
    if (!best) return;
    const previous = osmHasSimPose
      ? matchOsmSegment(osmSimE, osmSimN, osmSimHeadingDeg, true, moving)
      : null;
    if (previous?.dist <= 5 && previous.seg.wayIdx === best.seg.wayIdx && previous.travelSign === best.travelSign) {
      const lock = { wayIdx: previous.seg.wayIdx, sign: previous.travelSign };
      const fix = matchOsmSegment(e, n, gpsHeadingDeg, hasGpsHeading, moving, lock);
      selectRoad(fix || previous, previous);
    } else {
      selectRoad(best);
    }
    return;
  }

  const current = matchOsmSegment(e, n, gpsHeadingDeg, hasGpsHeading, moving, roadTrack);
  if (roadJoin) {
    if (current) roadTrack.fixDistance = roadDistance(current);
    return;
  }
  if (best && (best.seg.wayIdx !== roadTrack.wayIdx || best.travelSign !== roadTrack.sign)) {
    const fitsHeading = !hasGpsHeading ||
      Math.abs(shortestAngleDiffDeg(gpsHeadingDeg, best.travelBearingDeg)) <= ROAD_SWITCH_HEADING_DEG;
    const improves = !current || best.dist + ROAD_SWITCH_MARGIN_M < current.dist;
    const way = osmWays[roadTrack.wayIdx];
    const sample = sampleTrackedWay(way, roadTrack.distance);
    const entry = matchOsmSegment(sample.e, sample.n, best.travelBearingDeg, true, moving,
      { wayIdx: best.seg.wayIdx, sign: best.travelSign });
    const remaining = roadTrack.sign === 1 ? way.totalLen - roadTrack.distance : roadTrack.distance;
    const sameWay = best.seg.wayIdx === roadTrack.wayIdx;
    const nearbyExits = osmExitCells.get(roadCell(sample.e) + ',' + roadCell(sample.n));
    const connected = !sameWay && entry?.dist <= 4 && (remaining <= 10 ||
      nearbyExits?.some(exit => exit.way.wayIdx === best.seg.wayIdx && exit.sign === best.travelSign &&
        Math.hypot(exit.e - sample.e, exit.n - sample.n) <= ROAD_LINK_GAP_M));
    const turnsBack = sameWay && hasGpsHeading && current &&
      Math.abs(shortestAngleDiffDeg(gpsHeadingDeg, current.travelBearingDeg)) > 120;
    if (moving && fitsHeading && (improves || connected || turnsBack)) {
      const sameCandidate = roadCandidate?.wayIdx === best.seg.wayIdx && roadCandidate.sign === best.travelSign;
      const count = sameCandidate
        ? roadCandidate.count + Number(roadCandidate.timestamp !== acceptedPose.timestamp) : 1;
      roadCandidate = { wayIdx: best.seg.wayIdx, sign: best.travelSign, count, timestamp: acceptedPose.timestamp };
      if (count >= (connected ? 2 : ROAD_SWITCH_FIXES)) {
        if (connected && !way.isClosedLoop && remaining <= ROAD_LINK_LOOK_AHEAD_M) {
          const exit = chooseConnectedRoad(way, roadTrack, remaining);
          if (exit?.way.wayIdx === best.seg.wayIdx && exit.sign === best.travelSign) {
            beginRoadJoin(exit, way, remaining);
            return;
          }
        }
        selectRoad(best, entry || best);
        roadCandidate = null;
        return;
      }
    } else {
      roadCandidate = null;
    }
  } else {
    roadCandidate = null;
  }

  if (current && current.dist <= Math.min(3, current.seg.halfW) && moving && hasGpsHeading &&
      Math.abs(shortestAngleDiffDeg(gpsHeadingDeg, current.travelBearingDeg)) <= 100 && roadCandidate) return;
  if (!current || (moving && hasGpsHeading &&
      Math.abs(shortestAngleDiffDeg(gpsHeadingDeg, current.travelBearingDeg)) > 70)) {
    roadTrack = null;
    osmMatchedWayIdx = -1;
    if (namedRoadFix && isGpsRelocation(acceptedPose,namedRoadFix,65)) matchedRoadName = '';
    matchedHighway = null;
    matchedMaxSpeed = 0;
    updateEnvBadge();
    updateSpeedLimitHud();
    return;
  }
  roadTrack.fixDistance = roadDistance(current);
  const previousName = matchedRoadName, previousLimit = matchedMaxSpeed;
  updateMatchedRoad(current.seg, current.projE, current.projN, current.travelBearingDeg);
  if (matchedRoadName !== previousName) updateEnvBadge();
  if (matchedMaxSpeed !== previousLimit) updateSpeedLimitHud();
}

const simButton = document.getElementById('btn-simulation');
let simulation = null;
let lastRealFix;
try { lastRealFix = JSON.parse(readUiPref('last_real', null, 'null')); } catch (_) {}

function publishSimulation(s) {
  const timestamp = Date.now();
  acceptedPose = {lat:gpsLat, lon:gpsLon, speedKmh:gpsKmh, timestamp, accuracy:3};
  gpsLastUpdateMs = timestamp;
  gpsHasFix = true;
  gpsHeadingDeg = osmSimHeadingDeg;
  hasGpsHeading = true;
  updateSpeedDisplay();
  if (window.AndroidBridge?.simulationPose) {
    window.AndroidBridge.simulationPose(gpsLat, gpsLon, gpsHeadingDeg, s.speed);
  } else window.__onRoadState('loading', gpsLat, gpsLon);
}

function switchSimulation(on, arrived = false) {
  if (!!simulation === on) return;
  simButton.classList.toggle('active', on);
  simButton.setAttribute('aria-pressed', String(on));
  roadTrack = roadCandidate = roadJoin = outlierPose = null;
  osmMatchedWayIdx = -1;
  matchedHighway = namedRoadFix = null;
  matchedMaxSpeed = 0;
  matchedRoadName = '';
  osmHasSimPose = hasGpsHeading = false;
  osmSimY = gpsKmh = 0;
  gearPendingSince = null;
  if (on) {
    const {favs} = readNavStore();
    const start = [acceptedPose?.mock ? null : acceptedPose, lastRealFix,
      favs.find(f => f.slot === 'home'), favs.find(f => f.slot === 'work')].find(validPlace)
      || {lat:41.019, lon:28.8926};
    simulation = {speed:0, elapsed:0, live:null, roadMode, source:null, tracker:null,
      initialFix:acceptedPose};
    if (controlMode === 'auto') driveCamStyle = 'follow';
    if (roadMode === 'classic') roadMode = 'auto';
    gpsLat = start.lat;
    gpsLon = start.lon;
    osmSimHeadingDeg = gpsHeadingDeg || 0;
    osmTargetLat = gpsLat; osmTargetLon = gpsLon;
    publishSimulation(simulation);
    if (effectiveGear !== 'park') applyEffectiveGear('park');
    if (!isOsmRoadEffective()) showToast('Simülasyon için yol verisi bekleniyor', 2000);
    if (osmRouteData && pendingRouteRequest === null) {
      const current = routeTracker?.update(acceptedPose, null);
      if (current?.deviationM > 35 && Number.isFinite(osmRouteData.destLat))
        startRouteTo(osmRouteData.destLat, osmRouteData.destLon, osmRouteData.name);
    }
  } else {
    const previous = simulation;
    simulation = null;
    if (previous.roadMode === 'classic') roadMode = 'classic';
    acceptedPose = null;
    gpsHasFix = false;
    gpsLat = gpsLon = osmTargetLat = osmTargetLon = null;
    gpsLastUpdateMs = 0;
    pendingRoadTile = null;
    lastRoadTileKey = null;
    cancelVectorRoadTimer();
    vectorRoadRequest?.controller.abort();
    if (pendingRouteRequest !== null) cancelActiveRoute();
    if (osmRouteData) routeTracker = createRouteTracker(osmRouteData);
    window.AndroidBridge?.stopSimulation?.();
    if (controlMode === 'drive' && arrived) setControlMode('park');
    else applyEffectiveGear(controlMode === 'drive' ? 'drive' : 'park');
    if (previous.live) window.__onGpsPose(...previous.live);
    else if (!window.AndroidBridge && previous.initialFix) {
      const fix = previous.initialFix;
      window.__onGpsPose(fix.lat,fix.lon,-1,fix.speedKmh,fix.accuracy,fix.timestamp,-1,fix.mock);
    }
    updateSpeedDisplay();
  }
  syncRoadVisibility();
  updateEnvBadge();
}
simButton.addEventListener('click', () => switchSimulation(!simulation));

function touringRoad(way) {
  if (!way || way.totalLen < 3 || way.halfW < 2.35) return false;
  return /^(motorway|trunk|primary|secondary|tertiary|unclassified)(_link)?$/.test(way.hw)
    || (way.isRoundabout && way.hw !== 'service' && way.hw !== 'living_street');
}

function startTour(s) {
  s.loopExit = s.lastLoop = s.turning = null;
  const [e,n] = latLonToAnchorEN(gpsLat,gpsLon);
  const eligible = osmSegments.filter(seg => touringRoad(osmWays[seg.wayIdx]));
  const m = findRoadMatch(eligible,e,n,osmSimHeadingDeg,s.source !== null,true,null,-1,1,400)
    || findRoadMatch(eligible,e,n,0,false,false,null,-1,1,400);
  s.source = osmWays;
  if (!m) {
    switchSimulation(false);
    showToast('Yakında uygun ana yol bulunamadı',2200);
    return;
  }
  s.way = osmWays[m.seg.wayIdx];
  s.distance = roadDistance(m);
  s.sign = m.travelSign;
  s.exit = undefined;
}

function tourExit(s, at = s.sign > 0 ? s.way.totalLen : 0) {
  const end = sampleTrackedWay(s.way, at);
  const options = osmExitCells.get(roadCell(end.e)+','+roadCell(end.n)) || [];
  let best = null, score = Infinity;
  for (const exit of options) {
    if (exit.way === s.way || !touringRoad(exit.way) ||
        Math.hypot(end.e-exit.e,end.n-exit.n) > ROAD_LINK_GAP_M) continue;
    const turn = Math.abs(shortestAngleDiffDeg(headingAt(end,s.sign),
      exit.segment.bearingDeg + (exit.sign < 0 ? 180 : 0)));
    if (turn < score) { score = turn; best = exit; }
  }
  return best;
}

function blendSimulationLane(current, target, dt) {
  return current === undefined ? target : current + (target-current) * (1 - Math.exp(-5 * dt));
}

function simulationMotion(dt) {
  const s = simulation;
  if (pendingRouteRequest !== null) {
    s.speed = gpsKmh = 0;
    updateOsmTraffic(dt);
    return 0;
  }
  const before = osmSimHeadingDeg;
  const routed = !!routeTracker;
  if (s.tracker !== routeTracker) {
    s.tracker = routeTracker;
    s.distance = routeTracker?.progressMeters() || 0;
    s.source = null;
    s.joinE = s.joinN = 0;
  }
  if (!routed && s.source !== osmWays) startTour(s);
  if (s !== simulation || (!routed && !s.way)) return 0;
  const previousWay = s.way;
  const previousSign = s.sign;
  // Leave a mapped roundabout at a connected main-road node on the next pass.
  if (!routed && s.way.isClosedLoop && s.way.isRoundabout && s.lastLoop !== s.way) {
    s.lastLoop = s.way;
    let nearest = Infinity;
    for (const segment of s.way.segs) {
      if (!segment.junction) continue;
      const offset = (segment.cumStart - s.distance) * s.sign;
      const ahead = offset > 1 ? offset : offset + s.way.totalLen;
      if (ahead >= nearest) continue;
      const exit = tourExit(s, segment.cumStart);
      if (exit) { s.loopExit = {exit, distance:segment.cumStart}; nearest = ahead; }
    }
  }
  if (!routed && s.loopExit && Math.abs(s.distance-s.loopExit.distance)<1) {
    const {exit} = s.loopExit;
    s.way = exit.way; s.distance = exit.distance; s.sign = exit.sign;
    s.exit = undefined; s.loopExit = s.lastLoop = null;
  }
  const remaining = routed ? routeTracker.length - s.distance :
    s.sign > 0 ? s.way.totalLen - s.distance : s.distance;
  if (!routed && remaining < 24 && s.exit === undefined && !s.way.isClosedLoop) {
    s.exit = tourExit(s);
    // A divided road may end beside the start of its return carriageway.
    if (!s.exit && s.way.oneway) {
      const end = sampleTrackedWay(s.way, s.sign > 0 ? s.way.totalLen : 0);
      const nearby = osmSegmentCells.get(roadCell(end.e) + ',' + roadCell(end.n)) || [];
      const reverse = normalizeDeg(headingAt(end, s.sign) + 180);
      const back = findRoadMatch(nearby.filter(seg => seg.wayIdx !== s.way.wayIdx &&
        touringRoad(osmWays[seg.wayIdx]) && seg.br === s.way.br),end.e,end.n,reverse,true,true,null,-1,1,12);
      if (back && back.dist <= 12 && Math.abs(shortestAngleDiffDeg(back.travelBearingDeg,reverse)) < 50) {
        const way = osmWays[back.seg.wayIdx], distance = roadDistance(back);
        if ((back.travelSign > 0 ? way.totalLen-distance : distance) > 5)
          s.exit = {way, distance, sign:back.travelSign, returnLane:true};
      }
    }
  }
  const preview = routed ? routeTracker.sample(s.distance + 12).heading :
    s.exit ? headingAt(sampleTrackedWay(s.exit.way,s.exit.distance),s.exit.sign) :
    headingAt(sampleTrackedWay(s.way,s.distance + 12*s.sign),s.sign);
  const turn = Math.abs(shortestAngleDiffDeg(preview,before));
  const limit = (routed ? matchedMaxSpeed : s.way.ms) || 45;
  let desired = Math.min(limit / 3.6, turn > 55 ? 4.2 : turn > 22 ? 7 : Infinity);
  if (routed) desired = Math.min(desired, Math.sqrt(4 * Math.max(0,remaining)));
  else if (s.exit === null || s.exit?.returnLane) desired = Math.min(desired, Math.sqrt(4*remaining));
  if (s.turning) {
    if (Math.abs(shortestAngleDiffDeg(s.turning.heading, before)) > 20) desired = 0;
    else s.turning = null;
  }
  s.speed += Math.max(-3*dt, Math.min(2.3*dt, desired-s.speed));
  s.speed = Math.min(s.speed, limit/3.6);
  const step = Math.min(remaining,s.speed*dt);
  let e,n,heading,seg,y;
  if (routed) {
    s.distance += step;
    const pose = routeTracker.sample(s.distance);
    [e,n] = latLonToAnchorEN(pose.lat,pose.lon);
    heading = pose.heading;
    if (s.elapsed + dt >= 0.25 || !osmHasSimPose || s.routeMatch === undefined || s.source !== osmWays) {
      s.source = osmWays;
      s.routeMatch = matchOsmSegment(e,n,heading,true,true);
    }
    const match = s.routeMatch;
    seg = match && match.dist < Math.min(6, match.seg.halfW + 1) &&
      Math.abs(shortestAngleDiffDeg(heading, match.travelBearingDeg)) < 55 ? match.seg : null;
    const lane = seg ? rightLaneCenter(seg) : 0;
    s.lane = blendSimulationLane(s.lane, lane, dt);
    if (s.lane) {
      const lanePose = routeTracker.sample(s.distance, s.lane);
      [e,n] = latLonToAnchorEN(lanePose.lat,lanePose.lon);
      heading = lanePose.heading;
    }
  } else {
    s.distance += step*s.sign;
    if (remaining <= step + 0.001 && dt > 0) {
      if (s.way.isClosedLoop) s.distance = s.sign > 0 ? 0 : s.way.totalLen;
      else if (s.exit) {
        s.way = s.exit.way; s.sign = s.exit.sign; s.distance = s.exit.distance;
        if (s.exit.returnLane) {
          s.turning = {heading:headingAt(sampleTrackedWay(s.way,s.distance),s.sign)};
          s.speed = 0;
        }
      } else {
        s.sign *= -1;
        s.turning = {heading:headingAt(sampleTrackedWay(s.way, s.distance),s.sign)};
        s.speed = 0;
      }
      s.exit = undefined;
    }
    const lane = rightLaneCenter(s.way.segs[0]);
    s.lane = blendSimulationLane(s.lane, lane, dt);
    const pose = roadLanePose({lane:s.lane, sign:s.sign}, s.way, s.distance);
    seg = pose.seg;
    e = pose.e; n = pose.n; y = pose.y;
    heading = normalizeDeg(Math.atan2(pose.fwdE, pose.fwdN) * 180 / Math.PI);
    if (osmHasSimPose && (previousWay !== s.way || previousSign !== s.sign)) {
      s.joinE = osmSimE - e;
      s.joinN = osmSimN - n;
    }
  }
  if (s.seg !== seg) {
    const changed = s.seg?.wayIdx !== seg?.wayIdx;
    s.seg = seg;
    updateMatchedRoad(seg,e,n,heading);
    if (matchedMaxSpeed) s.speed = Math.min(s.speed, matchedMaxSpeed / 3.6);
    if (changed) { s.elapsed = 1; updateEnvBadge(); }
  }
  osmSimHeadingDeg = osmHasSimPose ? dampHeading(before, heading, dt) : heading;
  if (s.joinE || s.joinN) {
    const decay = Math.exp(-5 * dt);
    s.joinE *= decay;
    s.joinN *= decay;
    if (Math.hypot(s.joinE,s.joinN) < 0.01) s.joinE = s.joinN = 0;
    e += s.joinE;
    n += s.joinN;
  }
  osmSimE = e; osmSimN = n;
  osmSimY = y ?? (seg ? seg.y0 + (seg.y1-seg.y0)*Math.max(0,Math.min(1,((e-seg.e0)*seg.ux+(n-seg.n0)*seg.uz)/seg.len)) : 0);
  osmHasSimPose = true;
  osmTravelM = step;
  smoothedHeadingDeg = osmSimHeadingDeg;
  applyOsmScenePose(dt);
  updateOsmTraffic(dt);
  gpsKmh = s.speed*3.6;
  s.elapsed += dt;
  if (s.elapsed >= 0.25 || (routed && remaining <= step + 0.02)) {
    s.elapsed = 0;
    [gpsLat,gpsLon] = anchorENToLatLon(e,n);
    publishSimulation(s);
    if (routed && remaining <= step + 0.02) {
      cancelActiveRoute();
      switchSimulation(false,true);
      showToast('Hedefe ulaştınız',2400);
      return 0;
    }
  }
  return dt > 0 ? shortestAngleDiffDeg(osmSimHeadingDeg,before)/dt : 0;
}

function updateOsmMotion(dt, speedMps) {
  osmTravelM = 0;
  if (!osmRotGroup || !osmWorldGroup || !acceptedPose) return 0;
  if (simulation) return simulationMotion(dt);
  if (!gpsHasFix) { updateOsmTraffic(dt); return 0; }
  const now = Date.now();
  const age = Math.max(0, (now - acceptedPose.timestamp) / 1000);
  const coast = Math.max(0, 1 - Math.max(0, age - GPS_COAST_SEC) / 1.5);
  const previousHeading = osmSimHeadingDeg;
  const previousE = osmSimE, previousN = osmSimN;
  const hadPose = osmHasSimPose;
  const speed = speedMps * coast;
  const predictionSeconds = Math.min(age, GPS_COAST_SEC) + 0.75 * (1 - coast * coast);

  if (roadTrack && !roadJoin && !roadTrack.joining && speed > 0 && age <= GPS_COAST_SEC) {
    const way = osmWays[roadTrack.wayIdx];
    const remaining = roadTrack.sign === 1 ? way.totalLen - roadTrack.distance : roadTrack.distance;
    const approach = Math.min(ROAD_LINK_LOOK_AHEAD_M, Math.max(2.5, speed * 0.28));
    if (remaining <= approach) {
      const cached = roadTrack.exitChoice;
      if (!cached || cached.pose !== acceptedPose) {
        roadTrack.exitChoice = {
          pose: acceptedPose,
          exit: chooseConnectedRoad(way, roadTrack, remaining)
        };
      }
      if (roadTrack.exitChoice.exit) beginRoadJoin(roadTrack.exitChoice.exit, way, remaining);
    }
  }

  if (roadJoin) {
    advanceRoadJoin(speed * dt);
  } else if (roadTrack) {
    const way = osmWays[roadTrack.wayIdx];
    const { sign } = roadTrack;
    const predicted = roadTrack.fixDistance + sign * speedMps * predictionSeconds;
    let error = predicted - roadTrack.distance;
    if (way.isClosedLoop) error -= Math.round(error / way.totalLen) * way.totalLen;
    const correction = speed > 0
      ? Math.max(-MAX_CORRECTION_MPS, Math.min(MAX_CORRECTION_MPS, sign * error * 1.6))
      : 0;
    if (!roadTrack.joining) roadTrack.distance += sign * Math.max(0, speed + correction) * dt;
    if (!way.isClosedLoop) roadTrack.distance = Math.max(0, Math.min(way.totalLen, roadTrack.distance));

    const pose = roadLanePose(roadTrack, way, roadTrack.distance);
    const laneE = pose.e, laneN = pose.n;
    const tangent = normalizeDeg(Math.atan2(pose.fwdE, pose.fwdN) * 180 / Math.PI);
    if (roadTrack.joining) {
      const offsetE = laneE - osmSimE, offsetN = laneN - osmSimN;
      const gap = Math.hypot(offsetE, offsetN);
      const budget = (speed + MAX_CORRECTION_MPS) * dt;
      if (gap <= budget) {
        roadTrack.joining = false;
        osmSimE = laneE;
        osmSimN = laneN;
      } else {
        // Correct the translation independently of yaw, even if the fix is behind us.
        osmSimE += offsetE * budget / gap;
        osmSimN += offsetN * budget / gap;
      }
      osmSimHeadingDeg = tangent;
    } else {
      osmSimE = laneE;
      osmSimN = laneN;
      osmSimHeadingDeg = tangent;
    }
    osmSimY = pose.y;
  } else {
    osmSimY = 0;
    const [e, n] = latLonToAnchorEN(acceptedPose.lat, acceptedPose.lon);
    if (!osmHasSimPose) {
      osmSimE = e;
      osmSimN = n;
      osmSimHeadingDeg = hasGpsHeading ? gpsHeadingDeg : 0;
    } else if (speed > 0) {
      const delta = hasGpsHeading ? shortestAngleDiffDeg(gpsHeadingDeg, osmSimHeadingDeg) : 0;
      osmSimHeadingDeg = normalizeDeg(osmSimHeadingDeg + delta * (1 - Math.exp(-7 * dt)));
      const radians = osmSimHeadingDeg * Math.PI / 180;
      const forwardE = Math.sin(radians), forwardN = Math.cos(radians);
      const offsetE = e - osmSimE, offsetN = n - osmSimN;
      const forwardError = offsetE * forwardE + offsetN * forwardN;
      const sideError = offsetE * forwardN - offsetN * forwardE;
      const correction = Math.max(-MAX_CORRECTION_MPS,
        Math.min(MAX_CORRECTION_MPS, forwardError + speedMps * predictionSeconds));
      const step = Math.max(0, speed + correction) * dt;
      const side = Math.max(-1, Math.min(1, sideError)) * dt;
      osmSimE += forwardE * step + forwardN * side;
      osmSimN += forwardN * step - forwardE * side;
    }
  }

  if (hadPose && (roadTrack || roadJoin)) {
    osmSimHeadingDeg = dampHeading(previousHeading, osmSimHeadingDeg, dt);
  }
  if (!hadPose && acceptedPose.mock && hasGpsHeading && !speed) osmSimHeadingDeg = gpsHeadingDeg;
  if (hadPose) osmTravelM = Math.hypot(osmSimE - previousE, osmSimN - previousN);
  osmHasSimPose = true;
  smoothedHeadingDeg = osmSimHeadingDeg;
  applyOsmScenePose(dt);
  updateOsmTraffic(dt);
  return dt > 0 && speed > 0 ? shortestAngleDiffDeg(osmSimHeadingDeg, previousHeading) / dt : 0;
}

function applyOsmScenePose(dt) {
  sceneHeadingDeg = sceneHeadingDeg === null ? osmSimHeadingDeg
    : dampHeading(sceneHeadingDeg, osmSimHeadingDeg, dt, 13);
  osmRotGroup.rotation.y = sceneHeadingDeg*Math.PI/180;
  osmWorldGroup.position.set(osmSimE,-osmSimY,-osmSimN);
}

function syncRoadVisibility() {
  const isDrive = effectiveGear === 'drive';
  const osmOn = (isDrive && isOsmRoadEffective()) || showParkedOsm();
  if (parkGroup) parkGroup.visible = !isDrive && !osmOn;
  if (roadGroup) roadGroup.visible = isDrive && !osmOn;
  if (osmGroup) {
    if (osmOn && !osmGroup.visible) {
      sceneHeadingDeg = null;
      if (isDrive) renderer?.domElement.animate?.([{opacity:0.5},{opacity:1}],{duration:220,easing:'ease-out'});
    }
    osmGroup.visible = osmOn;
  }
  if (teslaLaneMesh) teslaLaneMesh.visible = isDrive && (!osmOn || !osmRouteMesh);
  if (osmOn) refreshOsmCoastFallback();
  updateSpeedLimitHud();
  syncXmasVisibility();
}

window.__onGpsPose = (lat, lon, headingDeg, speedKmh, accuracy, timestamp, bearingAccuracy, mock = false) => {
  if (simulation) {
    simulation.live = [lat,lon,headingDeg,speedKmh,accuracy,timestamp,bearingAccuracy,mock];
    return;
  }
  const fix = { lat, lon, accuracy, timestamp, speedKmh, mock: mock === true };
  const hadFix = gpsHasFix;
  const mockChanged = Boolean(acceptedPose?.mock) !== fix.mock;
  if (acceptedPose && timestamp <= acceptedPose.timestamp) return;
  const reacquiring = acceptedPose && (!hadFix || mockChanged || timestamp - acceptedPose.timestamp > GPS_STALE_MS);
  const jump = isGpsRelocation(fix, acceptedPose, 140);
  const sample = classifyGpsFix(fix, mockChanged ? null : acceptedPose, outlierPose, gpsKmh, Date.now(), {
    accuracy: MAX_GPS_ACCURACY_M, stale: GPS_STALE_MS
  });
  if (!sample) return;
  // Native poses already passed the engine's consistency check before map updates.
  if (!sample.accepted && window.AndroidBridge) sample.relocated = true;
  if (!sample.accepted && !window.AndroidBridge) {
    outlierPose = sample.candidate;
    return;
  }

  if (reacquiring || sample.relocated || jump) {
    gearPendingSince = null;
    fix.relocated = true;
    hasGpsHeading = false;
    osmHasSimPose = false;
    osmSimY = 0;
    roadTrack = null;
    roadCandidate = null;
    roadJoin = null;
    osmMatchedWayIdx = -1;
    matchedHighway = namedRoadFix = null;
    matchedRoadName = '';
    matchedMaxSpeed = 0;
  }
  const reliableBearing = headingDeg >= 0 && Number.isFinite(bearingAccuracy) &&
    bearingAccuracy >= 0 && bearingAccuracy <= RELIABLE_HEADING_MAX_ERROR_DEG;
  if ((fix.mock && headingDeg >= 0) || speedKmh >= HEADING_MIN_KMH || (reliableBearing && speedKmh >= RELIABLE_HEADING_MIN_KMH)) {
    const heading = Number.isFinite(headingDeg) && headingDeg >= 0 ? headingDeg
      : sample.distance >= Math.max(1.5, Math.min(6, accuracy * 0.4))
        ? Math.atan2(sample.east, sample.north) * 180 / Math.PI : NaN;
    if (Number.isFinite(heading)) {
      gpsHeadingDeg = normalizeDeg(heading);
      if (!hasGpsHeading) smoothedHeadingDeg = gpsHeadingDeg;
      hasGpsHeading = true;
    }
  }

  outlierPose = null;
  acceptedPose = fix;
  if (!fix.mock && (!validPlace(lastRealFix) || isGpsRelocation(fix,lastRealFix,100))) {
    lastRealFix = {lat,lon};
    if (!window.AndroidBridge) writeUiPref('last_real', JSON.stringify(lastRealFix));
  }
  if (jump || fix.mock || reacquiring || !hadFix) {
    osmTargetLat = lat;
    osmTargetLon = lon;
  }
  gpsLat = lat;
  gpsLon = lon;
  gpsLastUpdateMs = timestamp;
  gpsHasFix = true;
  gpsKmh = Number.isFinite(speedKmh) && speedKmh >= GPS_ZERO_KMH_THRESHOLD ? speedKmh : 0;
  updateSpeedDisplay();
  if (fix.mock && gpsKmh === 0 && headingDeg >= 0 && osmHasSimPose && gpsHeadingDeg !== osmSimHeadingDeg) {
    osmSimHeadingDeg = gpsHeadingDeg;
    sceneHeadingDeg = gpsHeadingDeg;
    applyOsmScenePose(0);
    refreshOsmCoastFallback();
    updateOsmTraffic(0);
  }
  const shouldDisplayMap = effectiveGear === 'drive' ? isOsmRoadEffective() : showParkedOsm();
  if (jump || mockChanged || reacquiring || !hadFix || osmGroup?.visible !== shouldDisplayMap) {
    syncRoadVisibility();
    updateEnvBadge();
  }
  if (isOsmRoadEffective() && (effectiveGear === 'drive' || showParkedOsm()) &&
      activeTab === 'car' && !document.hidden && !hostRenderPaused) refreshRoadMatch();
  if (!window.AndroidBridge) window.__onRoadState('loading', lat, lon);
};

let osmRoadState = 'waiting';
let osmTargetLat = null;
let osmTargetLon = null;
let vectorRoadTimer;
let vectorRoadScheduled = null;
let vectorRoadRequest = null;
let nextVectorRoadRetry = 0;
let vectorRoadAttempt = null;

function cancelVectorRoadTimer() {
  clearTimeout(vectorRoadTimer);
  vectorRoadScheduled = null;
}

function planVectorRoadFallback() {
  const target = { lat: osmTargetLat, lon: osmTargetLon };
  const moved = vectorRoadRequest && isGpsRelocation(target, vectorRoadRequest, 190);
  const ready = roadMode === 'classic' || osmRoadState === 'ready';
  if (moved || ready) vectorRoadRequest?.controller.abort();
  if (ready || !Number.isFinite(target.lat) || !Number.isFinite(target.lon) ||
      (osmRoadState !== 'loading' && osmRoadState !== 'unavailable') ||
      (osmRoadMesh && !isGpsRelocation(target, osmData, 145)) || (vectorRoadRequest && !moved)) {
    cancelVectorRoadTimer();
    return;
  }

  const scheduled = vectorRoadScheduled;
  if (scheduled && scheduled.state === osmRoadState && !isGpsRelocation(target, scheduled, 190)) return;
  cancelVectorRoadTimer();
  vectorRoadScheduled = { ...target, state: osmRoadState };
  const wait = isGpsRelocation(target, vectorRoadAttempt, 240) ? 0 : nextVectorRoadRetry - Date.now();
  vectorRoadTimer = setTimeout(() => {
    vectorRoadScheduled = null;
    startVectorRoadFallback({ lat: osmTargetLat, lon: osmTargetLon });
  }, Math.max(wait, osmRoadState === 'unavailable' ? 0 : 4000));
}

async function startVectorRoadFallback(target) {
  if (!Number.isFinite(target.lat) || !Number.isFinite(target.lon) ||
      document.hidden || hostRenderPaused || roadMode === 'classic' || osmRoadState === 'ready') return;
  if (isGpsRelocation(target, { lat: osmTargetLat, lon: osmTargetLon }, 190)) return;
  if (vectorRoadRequest && !vectorRoadRequest.controller.signal.aborted) return;
  const controller = new AbortController();
  const request = { ...target, controller };
  vectorRoadRequest = request;
  vectorRoadAttempt = target;
  const deadline = setTimeout(() => controller.abort(), 18000);
  try {
    const payload = await fetchOsmVectorTile(target.lat, target.lon, controller.signal);
    if (vectorRoadRequest !== request || controller.signal.aborted || osmRoadState === 'ready') return;
    if (isGpsRelocation(target, { lat: osmTargetLat, lon: osmTargetLon }, 190)) return;
    await window.__onRoadsUpdate(payload);
  } catch (error) {
    if (!controller.signal.aborted) console.warn('Yedek OSM haritası alınamadı:', error);
  } finally {
    clearTimeout(deadline);
    if (vectorRoadRequest === request) {
      vectorRoadRequest = null;
      nextVectorRoadRetry = Date.now() + 35000;
      planVectorRoadFallback();
    }
  }
}

window.__onRoadState = (state, lat, lon) => {
  osmRoadState = state;
  osmTargetLat = Number.isFinite(lat) ? lat : null;
  osmTargetLon = Number.isFinite(lon) ? lon : null;
  syncRoadVisibility();
  updateEnvBadge();
  planVectorRoadFallback();
};

let pendingRoadTile = null;
let lastRoadTileKey = null;

window.__onRoadsUpdate = async (payload, contentKey) => {
  if (!payload || !Array.isArray(payload.ways)) return;
  if (payload.source === 'openfreemap' &&
      ((osmData && osmData.source !== 'openfreemap' && osmRoadMesh &&
        !isGpsRelocation(payload, osmData, 145)) ||
       (pendingRoadTile && !pendingRoadTile.fallback))) return;
  const key = contentKey ?? JSON.stringify(payload);
  if (key === lastRoadTileKey || key === pendingRoadTile?.key) return;
  const lat = Number.isFinite(payload.lat) ? payload.lat : gpsLat;
  const lon = Number.isFinite(payload.lon) ? payload.lon : gpsLon;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
  const request = { key, fallback: payload.source === 'openfreemap' };
  pendingRoadTile = request;
  // Prepare while the previous map and simulation continue using their original anchor.
  const pending = () => pendingRoadTile === request;
  try {
    const projected = await prepareRoadTile(payload.ways, lat, lon, pending);
    if (!projected || !pending()) return;
    const prepared = await prepareOsmSceneData(payload, projected, pending);
    if (!prepared || !pending()) return;
    if (acceptedPose && isGpsRelocation({ lat, lon }, acceptedPose, 390)) return;
    if (!prepared.rawWaysConverted.some(({ wayPts }) => wayPts.length >= 2)) throw new Error('No usable roads');
    osmData = payload;
    if (scene) {
      rebuildOsmGeometry(prepared);
      syncRoadVisibility();
      applyTheme();
    }
    lastRoadTileKey = key;
    updateEnvBadge();
  } catch (error) {
    if (!pending()) return;
    if (scene) syncRoadVisibility();
    if (payload.source !== 'openfreemap' && osmRoadState === 'ready') {
      osmRoadState = 'unavailable';
      planVectorRoadFallback();
    }
    console.warn('Yol verisi hazırlanamadı:', error);
  } finally {
    if (pending()) pendingRoadTile = null;
  }
};

function refreshRoadSceneryLayout() {
  const effRegion = getEffectiveCoastRegion();
  const coastOn = effRegion !== null;
  const effSide = getEffectiveCoastSide();
  const sideSign = effSide === 1 ? 1 : -1;

  if (coastGroup) {
    coastGroup.visible = coastOn;
    if (coastOn) {
      if (promMesh) promMesh.position.x = sideSign * 7.05;
      if (seawallMesh) seawallMesh.position.x = sideSign * 8.28;
      if (railBarMesh) railBarMesh.position.x = sideSign * 8.28;
      if (seaMesh) seaMesh.position.x = sideSign * 68.4;
      if (bosphorusBridgeClassic) bosphorusBridgeClassic.position.x = sideSign * 66;
      updateCoastRailMatrices(effSide);
      updateFarShoreMatrices(effSide, effRegion);
    }
  }

  if (rightShoulderMesh) rightShoulderMesh.visible = !(coastOn && effSide === -1);
  if (leftShoulderMesh) leftShoulderMesh.visible = !(coastOn && effSide === 1);

  if (treeTrunkInst && treeCanopyInsts.length) {
    for (let i = 0; i < treeItems.length; i++) applyTreeMatrices(treeItems[i], coastOn, effSide);
    treeTrunkInst.instanceMatrix.needsUpdate = true;
    treeCanopyInsts.forEach((inst) => { inst.instanceMatrix.needsUpdate = true; });
  }

  if (buildingInst && buildingItems.length) {
    for (let i = 0; i < buildingItems.length; i++) applyBuildingMatrices(buildingItems[i], coastOn, effSide);
    buildingInst.instanceMatrix.needsUpdate = true;
    if (buildingInst.instanceColor) buildingInst.instanceColor.needsUpdate = true;
    if (shopGlowInst) shopGlowInst.instanceMatrix.needsUpdate = true;
  }

  syncXmasTreeLights();
  refreshOsmCoastFallback();
}

function randomizeTrafficCar(car, laneIndex, zPos) {
  const s = spawnCounter++ * 19.3;
  const profileIndex = Math.floor(randRange(s, 1.7, 0, TRAFFIC_PROFILES.length));

  car.laneIndex = laneIndex;
  car.x = TRAFFIC_LANES[laneIndex];
  car.z = zPos;
  car.profileIndex = profileIndex;
  car.passFactor = laneIndex === 0 ? randRange(s, 6.1, 0.58, 0.78) : randRange(s, 6.1, 0.34, 0.54);
  car.colorHex = TRAFFIC_COLORS[Math.floor(randRange(s, 3.9, 0, TRAFFIC_COLORS.length))];
  car.wheelRot = randRange(s, 8.2, 0, Math.PI * 2);
}

function updateTrafficInstancedMatrices() {
  const totalSlots = TRAFFIC_LANES.length * TRAFFIC_PER_LANE;

  for (let p = 0; p < TRAFFIC_PROFILES.length; p++) {
    const prof = TRAFFIC_PROFILES[p];
    const bodyInst = trafficBodyInsts[p];
    const cabInst = trafficCabInsts[p];
    const snowInst = trafficSnowInsts[p];
    const wheelInst = trafficWheelInsts[p];
    if (!bodyInst || !cabInst || !wheelInst) continue;

    let bIdx = 0;
    let wIdx = 0;

    for (let i = 0; i < trafficCars.length && bIdx < totalSlots; i++) {
      const car = trafficCars[i];
      if (car.profileIndex !== p) {
        tmpDummy.position.set(0, -60, 0);
        tmpDummy.rotation.set(0, 0, 0);
        tmpDummy.scale.set(0.001, 0.001, 0.001);
        tmpDummy.updateMatrix();
        bodyInst.setMatrixAt(bIdx, tmpDummy.matrix);
        cabInst.setMatrixAt(bIdx, tmpDummy.matrix);
        if (snowInst) snowInst.setMatrixAt(bIdx, tmpDummy.matrix);
        bIdx++;

        for (let k = 0; k < 4 && wIdx < totalSlots * 4; k++) {
          wheelInst.setMatrixAt(wIdx++, tmpDummy.matrix);
        }
        continue;
      }

      const laneX = TRAFFIC_LANES[car.laneIndex];

      tmpDummy.position.set(laneX, 0.0, car.z);
      tmpDummy.rotation.set(0, 0, 0);
      tmpDummy.scale.set(1, 1, 1);
      tmpDummy.updateMatrix();
      bodyInst.setMatrixAt(bIdx, tmpDummy.matrix);

      tmpColor.setHex(car.colorHex);
      bodyInst.setColorAt(bIdx, tmpColor);

      cabInst.setMatrixAt(bIdx, tmpDummy.matrix);
      if (snowInst) snowInst.setMatrixAt(bIdx, tmpDummy.matrix);
      bIdx++;

      const halfW = prof.w * 0.5 - 0.09;
      const halfL = prof.lBody * 0.31;
      const offsets = [[-halfW, halfL], [halfW, halfL], [-halfW, -halfL], [halfW, -halfL]];
      for (let k = 0; k < 4 && wIdx < totalSlots * 4; k++) {
        tmpDummy.position.set(laneX + offsets[k][0], 0.295, car.z + offsets[k][1]);
        tmpDummy.rotation.set(car.wheelRot, 0, Math.PI / 2);
        tmpDummy.scale.set(1, 1, 1);
        tmpDummy.updateMatrix();
        wheelInst.setMatrixAt(wIdx++, tmpDummy.matrix);
      }
    }

    bodyInst.instanceMatrix.needsUpdate = true;
    if (bodyInst.instanceColor) bodyInst.instanceColor.needsUpdate = true;
    cabInst.instanceMatrix.needsUpdate = true;
    if (snowInst) snowInst.instanceMatrix.needsUpdate = true;
    wheelInst.instanceMatrix.needsUpdate = true;
  }

  if (trafficTailInst && trafficHeadInst) {
    for (let i = 0; i < trafficCars.length; i++) {
      const car = trafficCars[i];
      const prof = TRAFFIC_PROFILES[car.profileIndex];
      const laneX = TRAFFIC_LANES[car.laneIndex];
      const lampXOff = prof.w * 0.34;
      const lampY = 0.30 + prof.hBody * 0.58;
      const rearZ = car.z - prof.lBody * 0.5 - 0.025;
      const frontZ = car.z + prof.lBody * 0.5 + 0.025;

      for (let s = 0; s < 2; s++) {
        const sign = s === 0 ? -1 : 1;
        tmpDummy.rotation.set(0, 0, 0);
        tmpDummy.scale.set(0.42, 0.14, 0.05);

        tmpDummy.position.set(laneX + sign * lampXOff, lampY, rearZ);
        tmpDummy.updateMatrix();
        trafficTailInst.setMatrixAt(i * 2 + s, tmpDummy.matrix);

        tmpDummy.position.set(laneX + sign * lampXOff, lampY, frontZ);
        tmpDummy.updateMatrix();
        trafficHeadInst.setMatrixAt(i * 2 + s, tmpDummy.matrix);
      }
    }
    trafficTailInst.instanceMatrix.needsUpdate = true;
    trafficHeadInst.instanceMatrix.needsUpdate = true;
  }
}

function buildTrafficPool() {
  const totalSlots = TRAFFIC_LANES.length * TRAFFIC_PER_LANE;
  const geos = getSculptedCarGeos();
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const wheelGeo = getSculptedWheelGeo();
  const cabMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.08, metalness: 0.55, envMapIntensity: 1.35, fog: true });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.48, metalness: 0.42, fog: true });
  const initCol = new THREE.Color(0xffffff);

  for (let p = 0; p < TRAFFIC_PROFILES.length; p++) {
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.28, metalness: 0.35, fog: true });
    const bodyInst = new THREE.InstancedMesh(geos.bodyGeos[p], bodyMat, totalSlots);
    bodyInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    bodyInst.frustumCulled = false;
    for (let k = 0; k < totalSlots; k++) bodyInst.setColorAt(k, initCol);
    if (bodyInst.instanceColor) bodyInst.instanceColor.needsUpdate = true;
    roadGroup.add(bodyInst);
    trafficBodyInsts.push(bodyInst);

    const cabInst = new THREE.InstancedMesh(geos.cabGeos[p], cabMat, totalSlots);
    cabInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    cabInst.frustumCulled = false;
    roadGroup.add(cabInst);
    trafficCabInsts.push(cabInst);

    const classicSnowMat = osmCarSnowMat || new THREE.MeshStandardMaterial({
      color: 0xf1f5f9, roughness: 0.95, metalness: 0.0,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: true
    });
    const snowInst = new THREE.InstancedMesh(geos.snowGeos[p], classicSnowMat, totalSlots);
    snowInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    snowInst.frustumCulled = false;
    snowInst.visible = getEffectiveWeather() === 'snow' || isXmasSnowForced();
    roadGroup.add(snowInst);
    trafficSnowInsts.push(snowInst);

    const wheelInst = new THREE.InstancedMesh(wheelGeo, wheelMat, totalSlots * 4);
    wheelInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    wheelInst.frustumCulled = false;
    roadGroup.add(wheelInst);
    trafficWheelInsts.push(wheelInst);
  }

  trafficTailMat = new THREE.MeshBasicMaterial({ color: 0xff2222, toneMapped: false, fog: true });
  trafficTailInst = new THREE.InstancedMesh(boxGeo, trafficTailMat, totalSlots * 2);
  trafficTailInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  trafficTailInst.frustumCulled = false;
  roadGroup.add(trafficTailInst);

  trafficHeadMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: true });
  trafficHeadInst = new THREE.InstancedMesh(boxGeo, trafficHeadMat, totalSlots * 2);
  trafficHeadInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  trafficHeadInst.frustumCulled = false;
  roadGroup.add(trafficHeadInst);

  for (let l = 0; l < TRAFFIC_LANES.length; l++) {
    for (let i = 0; i < TRAFFIC_PER_LANE; i++) {
      const z = 12 + l * 12 + i * TRAFFIC_GAP_Z;
      const car = { laneIndex: l, x: TRAFFIC_LANES[l], z, profileIndex: 0, passFactor: 0.5, colorHex: 0xdbeafe, wheelRot: 0 };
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
  const weather = getEffectiveWeather();
  const paintColor = new THREE.Color(cfg.hex);
  const wetBoost = weather === 'rain' || weather === 'storm' ? 1.15 : 1.0;
  const envPower = (dark ? cfg.envNight : cfg.envDay) * wetBoost;

  carPaintMaterials.forEach((mat) => {
    mat.color.copy(paintColor);
    mat.roughness = cfg.roughness;
    mat.metalness = cfg.metalness;
    mat.clearcoat = cfg.clearcoat;
    mat.clearcoatRoughness = weather === 'rain' || weather === 'storm' ? 0.02 : cfg.clearcoatRoughness;
    mat.ior = 1.52;
    mat.reflectivity = 1.0;
    mat.specularIntensity = 1.0;
    mat.envMapIntensity = envPower;
    mat.needsUpdate = true;
  });

  if (cfg.id === 'barbie' && !barbiePreset && carSprungGroup) {
    barbiePreset = createBarbiePreset(scene, carSprungGroup);
  }
  barbiePreset?.setVisible(cfg.id === 'barbie', effectiveGear === 'park');
  colorGrid.querySelectorAll('.color-swatch-btn').forEach((btn) => {
    const selected = btn.dataset.colorId === cfg.id;
    btn.classList.toggle('active', selected);
    btn.setAttribute('aria-pressed', String(selected));
  });
}

function buildEnvironments() {
  parkGroup = new THREE.Group();
  parkFloorMat = new THREE.MeshStandardMaterial({ color: 0x12161d, roughness: 0.78, metalness: 0.06, envMapIntensity: 0.14 });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(14, 64), parkFloorMat);
  floor.rotation.x = -Math.PI / 2;
  parkGroup.add(floor);

  parkRingMat = new THREE.MeshBasicMaterial({ color: 0x3b82f6, transparent: true, opacity: 0.42, side: THREE.DoubleSide, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.75, 2.82, 64), parkRingMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.01;
  parkGroup.add(ring);
  scene.add(parkGroup);

  roadGroup = new THREE.Group();
  const classicPaverTex = createUrbanPaverTexture();
  classicPaverTex.repeat.set(16, 42);
  shoulderMat = new THREE.MeshStandardMaterial({
    color: 0x3e4756,
    map: classicPaverTex,
    roughness: 0.92,
    metalness: 0.02,
    emissive: new THREE.Color(0x1a202b),
    emissiveIntensity: 0.42,
    fog: true
  });
  leftShoulderMesh = new THREE.Mesh(new THREE.PlaneGeometry(54, ROAD_LENGTH), shoulderMat);
  leftShoulderMesh.rotation.x = -Math.PI / 2;
  leftShoulderMesh.position.set(32.8, -0.02, 40);
  roadGroup.add(leftShoulderMesh);

  rightShoulderMesh = new THREE.Mesh(new THREE.PlaneGeometry(54, ROAD_LENGTH), shoulderMat);
  rightShoulderMesh.rotation.x = -Math.PI / 2;
  rightShoulderMesh.position.set(-32.8, -0.02, 40);
  roadGroup.add(rightShoulderMesh);

  roadTex = createAsphaltTexture();
  roadMat = new THREE.MeshStandardMaterial({ color: 0x151b23, map: roadTex, roughness: 0.94, metalness: 0.0, envMapIntensity: 0.08 });
  const road = new THREE.Mesh(new THREE.PlaneGeometry(11.6, ROAD_LENGTH), roadMat);
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0, 40);
  roadGroup.add(road);

  outerLineMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.88, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const outerGeo = new THREE.PlaneGeometry(0.18, ROAD_LENGTH);
  [-5.25, 5.25].forEach((x) => {
    const line = new THREE.Mesh(outerGeo, outerLineMat);
    line.rotation.x = -Math.PI / 2;
    line.position.set(x, 0.018, 40);
    roadGroup.add(line);
  });

  laneDashMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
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
  buildCoastalScenery();
  buildTrafficPool();

  roadGroup.visible = false;
  scene.add(roadGroup);

  shadowMat = new THREE.MeshBasicMaterial({
    map: createSoftGlowTexture('rgba(0, 0, 0, 0.68)', 'rgba(0, 0, 0, 0.25)', 'rgba(0, 0, 0, 0)'),
    transparent: true, depthWrite: false
  });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.42, 4.95), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.026;
  scene.add(shadow);

  headlightDriveGroup = new THREE.Group();
  const driveBeamW = 11.8, driveBeamL = 26.0, driveBeamStartZ = 1.65;
  const driveBeamMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(driveBeamW, driveBeamL),
    new THREE.MeshBasicMaterial({ map: createHeadlightGroundTexture(driveBeamW, driveBeamL, driveBeamStartZ, true), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: true })
  );
  driveBeamMesh.rotation.x = -Math.PI / 2;
  driveBeamMesh.position.set(0, 0.013, driveBeamStartZ + driveBeamL / 2);
  headlightDriveGroup.add(driveBeamMesh);
  headlightDriveGroup.visible = false;
  scene.add(headlightDriveGroup);

  headlightParkGroup = new THREE.Group();
  const parkBeamW = 8.4, parkBeamL = 8.6, parkBeamStartZ = 1.65;
  const parkBeamMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(parkBeamW, parkBeamL),
    new THREE.MeshBasicMaterial({ map: createHeadlightGroundTexture(parkBeamW, parkBeamL, parkBeamStartZ, false), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: true })
  );
  parkBeamMesh.rotation.x = -Math.PI / 2;
  parkBeamMesh.position.set(0, 0.014, parkBeamStartZ + parkBeamL / 2);
  headlightParkGroup.add(parkBeamMesh);
  headlightParkGroup.visible = false;
  scene.add(headlightParkGroup);

  headlightLensGlowGroup = new THREE.Group();
  const lensMat = new THREE.SpriteMaterial({
    map: createSoftGlowTexture('rgba(255, 255, 255, 0.92)', 'rgba(215, 235, 255, 0.34)', 'rgba(180, 215, 255, 0.0)'),
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true
  });
  leftLensSprite = new THREE.Sprite(lensMat); leftLensSprite.position.set(0.64, 0.65, 1.9); leftLensSprite.scale.set(0.62, 0.62, 1);
  rightLensSprite = new THREE.Sprite(lensMat); rightLensSprite.position.set(-0.64, 0.65, 1.9); rightLensSprite.scale.set(0.62, 0.62, 1);
  headlightLensGlowGroup.add(leftLensSprite, rightLensSprite);
  headlightLensGlowGroup.visible = false;
  scene.add(headlightLensGlowGroup);

  taillightGlowMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 2.8),
    new THREE.MeshBasicMaterial({ map: createSoftGlowTexture('rgba(255, 32, 32, 0.42)', 'rgba(235, 16, 16, 0.16)', 'rgba(200, 0, 0, 0.0)'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: true })
  );
  taillightGlowMesh.rotation.x = -Math.PI / 2;
  taillightGlowMesh.position.set(0, 0.016, -2.28);
  scene.add(taillightGlowMesh);
}

function updateNightLightingVisibility() {
  const dark = isDarkEffective();
  const weather = getEffectiveWeather();
  const isDrive = effectiveGear === 'drive';
  const lowVis = weather === 'fog' || weather === 'storm';
  const lampsOn = dark || lowVis;
  const beamsOn = dark || lowVis || weather === 'rain';

  if (headlightDriveGroup) headlightDriveGroup.visible = beamsOn && isDrive;
  if (headlightParkGroup) headlightParkGroup.visible = beamsOn && !isDrive;
  if (headlightLensGlowGroup) headlightLensGlowGroup.visible = beamsOn;
  if (taillightGlowMesh) taillightGlowMesh.visible = lampsOn || isCarBraking;
  if (headlightBeam) headlightBeam.intensity = dark ? (isDrive ? 24 : 16) : (lowVis ? 14 : (weather === 'rain' ? 8 : 0));
  if (lampBulbMat) lampBulbMat.color.setHex(lampsOn ? 0xffdf70 : 0x9099a6);
  for (let i = 0; i < lampNightGroups.length; i++) lampNightGroups[i].visible = lampsOn;
}

/* =========================
   GECE & GÜNDÜZ DİNAMİK GÖKYÜZÜ (GRADYAN KUBBE + YILDIZLAR + KRATERLİ AY + GÜNEŞ + HAREKETLİ BULUTLAR)
========================= */
function createMoonTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);

  const g = ctx.createRadialGradient(54, 52, 6, 64, 64, 58);
  g.addColorStop(0.0, '#fffdf5');
  g.addColorStop(0.62, '#e6ecf5');
  g.addColorStop(0.88, '#bfcadb');
  g.addColorStop(0.97, 'rgba(165, 180, 204, 0.45)');
  g.addColorStop(1.0, 'rgba(148, 163, 184, 0.0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(64, 64, 58, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(64, 64, 54, 0, Math.PI * 2);
  ctx.clip();

  // Ay denizleri (Maria)
  const maria = [
    [48, 50, 18], [74, 46, 14], [60, 70, 16], [82, 68, 11], [42, 74, 10]
  ];
  maria.forEach(([mx, my, mr]) => {
    const mg = ctx.createRadialGradient(mx, my, 1, mx, my, mr);
    mg.addColorStop(0.0, 'rgba(100, 116, 139, 0.30)');
    mg.addColorStop(1.0, 'rgba(100, 116, 139, 0.0)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(mx, my, mr, 0, Math.PI * 2);
    ctx.fill();
  });

  // Krater halkaları
  for (let i = 0; i < 22; i++) {
    const ang = hashNoise(i * 2.1, 1.7) * Math.PI * 2;
    const rad = Math.sqrt(hashNoise(i * 3.7, 4.3)) * 45;
    const cx = 64 + Math.cos(ang) * rad;
    const cy = 64 + Math.sin(ang) * rad;
    const cr = 2.2 + hashNoise(i, 7.9) * 5.8;
    ctx.fillStyle = 'rgba(71, 85, 105, 0.22)';
    ctx.beginPath();
    ctx.arc(cx, cy, cr, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.26)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx - 0.6, cy - 0.6, cr * 0.88, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCloudCanopyTexture(seedShift) {
  const W = 512, H = 256;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, W, H);

  // Yatayda dikişsiz (wrapS=Repeat) kabarık bulut kümeleri
  const clusterCount = 46;
  for (let i = 0; i < clusterCount; i++) {
    const s = i * 11.3 + seedShift;
    const cx = hashNoise(s, 1.1) * W;
    const cy = 34 + hashNoise(s, 2.3) * 158;
    const puffs = 5 + Math.floor(hashNoise(s, 3.7) * 5);
    const spreadX = 28 + hashNoise(s, 4.9) * 44;
    const spreadY = 10 + hashNoise(s, 5.5) * 18;

    for (let p = 0; p < puffs; p++) {
      const ox = (hashNoise(s + p * 3.1, 6.7) - 0.5) * spreadX;
      const oy = (hashNoise(s + p * 2.3, 8.1) - 0.5) * spreadY;
      const pr = 16 + hashNoise(s + p * 1.7, 9.3) * 26;
      const alpha = 0.14 + hashNoise(s + p, 2.9) * 0.16;

      // Dikişsiz yatay tekrar için -W, 0, +W kopyaları
      for (let wrap = -1; wrap <= 1; wrap++) {
        const px = cx + ox + wrap * W;
        const py = cy + oy;
        if (px + pr < 0 || px - pr > W) continue;
        const pg = ctx.createRadialGradient(px, py - pr * 0.22, pr * 0.08, px, py, pr);
        pg.addColorStop(0.0, `rgba(255, 255, 255, ${alpha})`);
        pg.addColorStop(0.58, `rgba(236, 244, 252, ${alpha * 0.65})`);
        pg.addColorStop(1.0, 'rgba(215, 228, 242, 0.0)');
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Ufuk ve tepe yumuşak geçiş maskesi
  ctx.globalCompositeOperation = 'destination-in';
  const maskG = ctx.createLinearGradient(0, 0, 0, H);
  maskG.addColorStop(0.0, 'rgba(255,255,255,0.45)');
  maskG.addColorStop(0.18, 'rgba(255,255,255,1.0)');
  maskG.addColorStop(0.76, 'rgba(255,255,255,0.88)');
  maskG.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = maskG;
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function writeSkyDomeColors() {
  if (!skyColAttr || !skyBaseDirs) return;
  const arr = skyColAttr.array;
  const zc = skyState.zenith;
  const mc = skyState.mid;
  const hc = skyState.horizon;
  const cnt = skyColAttr.count;

  for (let i = 0; i < cnt; i++) {
    const ny = skyBaseDirs[i];
    let r, g, b;
    if (ny <= 0) {
      r = hc.r; g = hc.g; b = hc.b;
    } else if (ny < 0.36) {
      const t = smoothstep(0.0, 0.36, ny);
      r = hc.r + (mc.r - hc.r) * t;
      g = hc.g + (mc.g - hc.g) * t;
      b = hc.b + (mc.b - hc.b) * t;
    } else {
      const t = smoothstep(0.36, 0.96, ny);
      r = mc.r + (zc.r - mc.r) * t;
      g = mc.g + (zc.g - mc.g) * t;
      b = mc.b + (zc.b - mc.b) * t;
    }
    arr[i * 3] = r;
    arr[i * 3 + 1] = g;
    arr[i * 3 + 2] = b;
  }
  skyColAttr.needsUpdate = true;
}

function buildSkySystem() {
  skyGroup = new THREE.Group();

  // 1) Gradyan gökyüzü kubbesi
  const domeGeo = new THREE.SphereGeometry(285, 32, 20);
  const posAttr = domeGeo.attributes.position;
  skyBaseDirs = new Float32Array(posAttr.count);
  const cols = new Float32Array(posAttr.count * 3);
  for (let i = 0; i < posAttr.count; i++) {
    skyBaseDirs[i] = Math.max(-0.2, Math.min(1.0, posAttr.getY(i) / 285.0));
  }
  skyColAttr = new THREE.BufferAttribute(cols, 3);
  domeGeo.setAttribute('color', skyColAttr);
  const domeMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.BackSide,
    depthWrite: false,
    toneMapped: false,
    fog: false
  });
  skyDomeMesh = new THREE.Mesh(domeGeo, domeMat);
  skyDomeMesh.renderOrder = -20;
  skyDomeMesh.frustumCulled = false;
  skyGroup.add(skyDomeMesh);

  // 2) Tek draw-call yıldız katmanı (THREE.Points, farklı parlaklık + hafif kırpışma)
  const STAR_COUNT = 280;
  const starPos = new Float32Array(STAR_COUNT * 3);
  const starCols = new Float32Array(STAR_COUNT * 3);
  starMeta = [];
  const starTints = [0xffffff, 0xdbeafe, 0xfef3c7, 0xbfdbfe, 0xf8fafc];
  for (let i = 0; i < STAR_COUNT; i++) {
    const u = hashNoise(i * 2.3, 1.9);
    const v = hashNoise(i * 4.1, 3.7);
    const theta = u * Math.PI * 2;
    const elev = 0.08 + Math.pow(v, 0.78) * 0.88;
    const cosE = Math.sqrt(Math.max(0.01, 1 - elev * elev));
    const R = 272;
    starPos[i * 3] = Math.cos(theta) * cosE * R;
    starPos[i * 3 + 1] = elev * R;
    starPos[i * 3 + 2] = Math.sin(theta) * cosE * R;

    tmpColor.setHex(starTints[i % starTints.length]);
    const baseB = 0.42 + Math.pow(hashNoise(i * 5.7, 7.1), 1.6) * 0.58;
    starMeta.push({
      r: tmpColor.r * baseB,
      g: tmpColor.g * baseB,
      b: tmpColor.b * baseB,
      speed: 1.3 + hashNoise(i, 9.2) * 2.6,
      phase: hashNoise(i, 6.4) * Math.PI * 2
    });
    starCols[i * 3] = tmpColor.r * baseB;
    starCols[i * 3 + 1] = tmpColor.g * baseB;
    starCols[i * 3 + 2] = tmpColor.b * baseB;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starColAttr = new THREE.BufferAttribute(starCols, 3);
  starGeo.setAttribute('color', starColAttr);
  starMat = new THREE.PointsMaterial({
    map: createSoftGlowTexture('rgba(255,255,255,1.0)', 'rgba(220,238,255,0.55)', 'rgba(255,255,255,0.0)'),
    size: 3.1,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    fog: false
  });
  starPoints = new THREE.Points(starGeo, starMat);
  starPoints.renderOrder = -18;
  starPoints.frustumCulled = false;
  skyGroup.add(starPoints);

  // 3) Krater dokulu Ay + atmosferik hale (takip, ön ve eğimli açılardan görünür konum)
  moonGroup = new THREE.Group();
  const moonDir = new THREE.Vector3(-0.34, 0.36, 0.87).normalize().multiplyScalar(258);
  moonGroup.position.copy(moonDir);

  moonHaloMat = new THREE.SpriteMaterial({
    map: createSoftGlowTexture('rgba(198, 224, 255, 0.44)', 'rgba(130, 175, 240, 0.14)', 'rgba(90, 140, 220, 0.0)'),
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    fog: false
  });
  const moonHalo = new THREE.Sprite(moonHaloMat);
  moonHalo.scale.set(56, 56, 1);
  moonHalo.renderOrder = -17;
  moonGroup.add(moonHalo);

  moonDiscMat = new THREE.SpriteMaterial({
    map: createMoonTexture(),
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
    toneMapped: false,
    fog: false
  });
  const moonDisc = new THREE.Sprite(moonDiscMat);
  moonDisc.scale.set(16.5, 16.5, 1);
  moonDisc.renderOrder = -16;
  moonGroup.add(moonDisc);
  skyGroup.add(moonGroup);

  // 4) Güneş diski + yumuşak sıcak hale (açık / parçalı bulutlu gündüz için)
  sunGroup = new THREE.Group();
  const sunDir = new THREE.Vector3(0.36, 0.38, 0.85).normalize().multiplyScalar(256);
  sunGroup.position.copy(sunDir);

  sunHaloMat = new THREE.SpriteMaterial({
    map: createSoftGlowTexture('rgba(255, 248, 214, 0.62)', 'rgba(255, 215, 130, 0.22)', 'rgba(255, 190, 90, 0.0)'),
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    fog: false
  });
  const sunHalo = new THREE.Sprite(sunHaloMat);
  sunHalo.scale.set(74, 74, 1);
  sunHalo.renderOrder = -17;
  sunGroup.add(sunHalo);

  sunDiscMat = new THREE.SpriteMaterial({
    map: createSoftGlowTexture('rgba(255, 255, 245, 1.0)', 'rgba(255, 240, 185, 0.82)', 'rgba(255, 215, 120, 0.0)'),
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    fog: false
  });
  const sunDisc = new THREE.Sprite(sunDiscMat);
  sunDisc.scale.set(21, 21, 1);
  sunDisc.renderOrder = -16;
  sunGroup.add(sunDisc);
  skyGroup.add(sunGroup);

  // 5) İki katmanlı yavaş akan prosedürel bulut kubbesi
  const cGeoA = new THREE.SphereGeometry(246, 28, 12, 0, Math.PI * 2, 0.04, Math.PI * 0.45);
  cloudMatA = new THREE.MeshBasicMaterial({
    map: createCloudCanopyTexture(1.7),
    color: 0xffffff,
    side: THREE.BackSide,
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
    toneMapped: false,
    fog: false
  });
  cloudDomeA = new THREE.Mesh(cGeoA, cloudMatA);
  cloudDomeA.renderOrder = -14;
  cloudDomeA.frustumCulled = false;
  skyGroup.add(cloudDomeA);

  const cGeoB = new THREE.SphereGeometry(234, 24, 10, 0, Math.PI * 2, 0.08, Math.PI * 0.42);
  cloudMatB = new THREE.MeshBasicMaterial({
    map: createCloudCanopyTexture(43.9),
    color: 0xeef4fb,
    side: THREE.BackSide,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    toneMapped: false,
    fog: false
  });
  cloudDomeB = new THREE.Mesh(cGeoB, cloudMatB);
  cloudDomeB.renderOrder = -13;
  cloudDomeB.frustumCulled = false;
  skyGroup.add(cloudDomeB);

  scene.add(skyGroup);
  writeSkyDomeColors();
}

function computeTargetAtmosphere() {
  const dark = isDarkEffective();
  const weather = getEffectiveWeather();
  const rawCode = (weatherOverride === 'auto' && wxData && Number.isFinite(wxData.code)) ? wxData.code : -1;
  const isOvercast = weather === 'cloudy' && rawCode === 3;
  const effRegion = getEffectiveCoastRegion();
  const coastOn = effRegion !== null && !isOsmRoadEffective();

  if (dark) {
    if (weather === 'fog') {
      return {
        zenith: 0x151e2c, mid: 0x1f2b3d, horizon: 0x2a394f,
        fogCol: 0x243144, fogNear: 14, fogFar: 56,
        hemiInt: 0.64, keyInt: 0.72, keyCol: 0xdbeafe, moonInt: 0.22,
        starOp: 0.0, moonOp: 0.12, sunOp: 0.0,
        cloudOpA: 0.72, cloudOpB: 0.55, cloudCol: 0x3b4a5e
      };
    }
    if (weather === 'rain' || weather === 'storm') {
      const st = weather === 'storm';
      return {
        zenith: st ? 0x080e1a : 0x0b1324, mid: st ? 0x111b2e : 0x15233b, horizon: st ? 0x1b2840 : 0x1f3250,
        fogCol: st ? 0x152033 : 0x192942, fogNear: st ? 20 : 26, fogFar: st ? 82 : 98,
        hemiInt: st ? 0.48 : 0.54, keyInt: st ? 0.82 : 0.96, keyCol: 0xcbdcf5, moonInt: 0.20,
        starOp: 0.0, moonOp: 0.0, sunOp: 0.0,
        cloudOpA: 0.84, cloudOpB: 0.64, cloudCol: 0x273549
      };
    }
    if (weather === 'snow' || isXmasSnowForced()) {
      return {
        zenith: 0x101c30, mid: 0x1b2c47, horizon: 0x293e5e,
        fogCol: 0x233652, fogNear: 22, fogFar: 88,
        hemiInt: 0.74, keyInt: 1.05, keyCol: 0xe2ecfa, moonInt: 0.32,
        starOp: 0.08, moonOp: 0.18, sunOp: 0.0,
        cloudOpA: 0.78, cloudOpB: 0.56, cloudCol: 0x3e5068
      };
    }
    if (weather === 'cloudy') {
      return {
        zenith: 0x091328, mid: 0x132444, horizon: 0x203861,
        fogCol: 0x1a2e50, fogNear: 36, fogFar: 135,
        hemiInt: 0.54, keyInt: 0.95, keyCol: 0xdbeafe, moonInt: isOvercast ? 0.26 : 0.42,
        starOp: isOvercast ? 0.06 : 0.44, moonOp: isOvercast ? 0.22 : 0.72, sunOp: 0.0,
        cloudOpA: isOvercast ? 0.76 : 0.48, cloudOpB: isOvercast ? 0.52 : 0.30, cloudCol: 0x334968
      };
    }
    // Gece Açık: Derin lacivert -> çivit -> ufukta hafif şehir ışığı mavisi + parlak yıldızlar + kraterli Ay
    return {
      zenith: 0x060f24, mid: 0x0f2145, horizon: coastOn ? 0x1b3764 : 0x1d3866,
      fogCol: 0x172d52, fogNear: 46, fogFar: 165,
      hemiInt: 0.52, keyInt: 1.12, keyCol: 0xe4eeff, moonInt: 0.56,
      starOp: 0.96, moonOp: 0.98, sunOp: 0.0,
      cloudOpA: 0.16, cloudOpB: 0.08, cloudCol: 0x385073
    };
  }

  // GÜNDÜZ MODLARI (Puslu beyazlık giderildi; ufuk açık mavisiyle eşleşen uzak sis ve dinamik Güneş/bulutlar)
  if (weather === 'fog') {
    return {
      zenith: 0x6b7f94, mid: 0x8ea1b4, horizon: 0xb3c2d1,
      fogCol: 0xb0bfce, fogNear: 16, fogFar: 64,
      hemiInt: 0.88, keyInt: 0.92, keyCol: 0xeef4fa, moonInt: 0.0,
      starOp: 0.0, moonOp: 0.0, sunOp: 0.0,
      cloudOpA: 0.92, cloudOpB: 0.76, cloudCol: 0xcbd5e1
    };
  }
  if (weather === 'rain' || weather === 'storm') {
    const st = weather === 'storm';
    return {
      zenith: st ? 0x2a3748 : 0x3a4c61, mid: st ? 0x415266 : 0x566a80, horizon: st ? 0x5e7085 : 0x788da3,
      fogCol: st ? 0x5c6e82 : 0x758a9f, fogNear: st ? 24 : 32, fogFar: st ? 92 : 115,
      hemiInt: st ? 0.64 : 0.72, keyInt: st ? 0.76 : 0.98, keyCol: 0xdce7f5, moonInt: 0.0,
      starOp: 0.0, moonOp: 0.0, sunOp: 0.0,
      cloudOpA: 0.94, cloudOpB: 0.78, cloudCol: st ? 0x64748b : 0x94a3b8
    };
  }
  if (weather === 'snow' || isXmasSnowForced()) {
    return {
      zenith: 0x5c738c, mid: 0x849bb2, horizon: 0xb4c6d8,
      fogCol: 0xb2c4d6, fogNear: 26, fogFar: 102,
      hemiInt: 0.94, keyInt: 1.18, keyCol: 0xf1f6fc, moonInt: 0.0,
      starOp: 0.0, moonOp: 0.0, sunOp: 0.0,
      cloudOpA: 0.88, cloudOpB: 0.70, cloudCol: 0xdbe4ee
    };
  }
  if (weather === 'cloudy') {
    if (isOvercast) {
      // Kapalı bulutlu (WMO 3): Kurşuni mavi-gri gökyüzü, yoğun bulut, gizli Güneş
      return {
        zenith: 0x526b84, mid: 0x7991a8, horizon: 0xa6bacb,
        fogCol: 0xa3b7c8, fogNear: 48, fogFar: 148,
        hemiInt: 0.82, keyInt: 1.12, keyCol: 0xe6eff8, moonInt: 0.0,
        starOp: 0.0, moonOp: 0.0, sunOp: 0.0,
        cloudOpA: 0.90, cloudOpB: 0.68, cloudCol: 0xc8d5e3
      };
    }
    // Parçalı bulutlu: Yumuşak mavi gökyüzü, belirgin ferah bulutlar, hafif sönümlü Güneş
    return {
      zenith: 0x3f7cc4, mid: 0x72a6de, horizon: 0xaad0f0,
      fogCol: 0xa6ccf0, fogNear: 68, fogFar: 198,
      hemiInt: 0.80, keyInt: 1.34, keyCol: 0xfff8eb, moonInt: 0.0,
      starOp: 0.0, moonOp: 0.0, sunOp: 0.58,
      cloudOpA: 0.74, cloudOpB: 0.46, cloudCol: 0xf4f8fc
    };
  }

  // Açık / Güneşli Gündüz: Canlı doğal açık mavi gökyüzü + Güneş diski & hale + seyrek beyaz bulutlar
  return {
    zenith: 0x2272db, mid: 0x56a0ef, horizon: 0x9ad0fa,
    fogCol: 0x96cbf7, fogNear: 88, fogFar: 245,
    hemiInt: 0.76, keyInt: 1.64, keyCol: 0xfff5e0, moonInt: 0.0,
    starOp: 0.0, moonOp: 0.0, sunOp: 1.0,
    cloudOpA: 0.34, cloudOpB: 0.18, cloudCol: 0xffffff
  };
}

const tmpSkyZ = new THREE.Color();
const tmpSkyM = new THREE.Color();
const tmpSkyH = new THREE.Color();
const tmpSkyF = new THREE.Color();
const tmpSkyK = new THREE.Color();
const tmpSkyC = new THREE.Color();

function updateSkyAndAtmosphere(dt, instant = false) {
  if (!scene || !skyGroup) return;
  const tgt = computeTargetAtmosphere();
  const a = (!skyState.initialized || instant) ? 1.0 : (1 - Math.exp(-2.8 * dt));
  skyState.initialized = true;

  tmpSkyZ.setHex(tgt.zenith);
  tmpSkyM.setHex(tgt.mid);
  tmpSkyH.setHex(tgt.horizon);
  tmpSkyF.setHex(tgt.fogCol);
  tmpSkyK.setHex(tgt.keyCol);
  tmpSkyC.setHex(tgt.cloudCol);

  const prevZR = skyState.zenith.r, prevHR = skyState.horizon.r, prevHB = skyState.horizon.b;
  skyState.zenith.lerp(tmpSkyZ, a);
  skyState.mid.lerp(tmpSkyM, a);
  skyState.horizon.lerp(tmpSkyH, a);
  skyState.fogCol.lerp(tmpSkyF, a);
  skyState.keyCol.lerp(tmpSkyK, a);
  skyState.cloudCol.lerp(tmpSkyC, a);

  skyState.fogNear += (tgt.fogNear - skyState.fogNear) * a;
  skyState.fogFar += (tgt.fogFar - skyState.fogFar) * a;
  skyState.hemiInt += (tgt.hemiInt - skyState.hemiInt) * a;
  skyState.keyInt += (tgt.keyInt - skyState.keyInt) * a;
  skyState.moonInt += (tgt.moonInt - skyState.moonInt) * a;
  skyState.starOp += (tgt.starOp - skyState.starOp) * a;
  skyState.moonOp += (tgt.moonOp - skyState.moonOp) * a;
  skyState.sunOp += (tgt.sunOp - skyState.sunOp) * a;
  skyState.cloudOpA += (tgt.cloudOpA - skyState.cloudOpA) * a;
  skyState.cloudOpB += (tgt.cloudOpB - skyState.cloudOpB) * a;

  if (instant || Math.abs(skyState.zenith.r - prevZR) + Math.abs(skyState.horizon.r - prevHR) + Math.abs(skyState.horizon.b - prevHB) > 0.0005) {
    writeSkyDomeColors();
  }

  baseBgColor.copy(skyState.fogCol);
  if (lightningFlash <= 0) {
    if (!scene.background) scene.background = skyState.fogCol.clone();
    else scene.background.copy(skyState.fogCol);
  }
  if (!scene.fog) {
    scene.fog = new THREE.Fog(skyState.fogCol.getHex(), skyState.fogNear, skyState.fogFar);
  } else {
    scene.fog.color.copy(skyState.fogCol);
    scene.fog.near = skyState.fogNear;
    scene.fog.far = skyState.fogFar;
  }

  baseHemiIntensity = skyState.hemiInt;
  if (hemiLight && lightningFlash <= 0) hemiLight.intensity = skyState.hemiInt;
  if (keyLight) {
    keyLight.intensity = skyState.keyInt;
    keyLight.color.copy(skyState.keyCol);
  }
  if (moonLight) {
    moonLight.intensity = skyState.moonInt;
  }

  if (starPoints && starMat && starColAttr) {
    const showStars = skyState.starOp > 0.015;
    starPoints.visible = showStars;
    if (showStars) {
      starMat.opacity = skyState.starOp;
      const arr = starColAttr.array;
      for (let i = 0; i < starMeta.length; i++) {
        const sm = starMeta[i];
        const tw = 0.76 + 0.24 * Math.sin(animClockSec * sm.speed + sm.phase);
        arr[i * 3] = sm.r * tw;
        arr[i * 3 + 1] = sm.g * tw;
        arr[i * 3 + 2] = sm.b * tw;
      }
      starColAttr.needsUpdate = true;
    }
  }

  if (moonGroup && moonDiscMat && moonHaloMat) {
    const showMoon = skyState.moonOp > 0.015;
    moonGroup.visible = showMoon;
    if (showMoon) {
      moonDiscMat.opacity = skyState.moonOp * 0.96;
      moonHaloMat.opacity = skyState.moonOp * 0.85;
    }
  }

  if (sunGroup && sunDiscMat && sunHaloMat) {
    const showSun = skyState.sunOp > 0.015;
    sunGroup.visible = showSun;
    if (showSun) {
      sunDiscMat.opacity = skyState.sunOp;
      sunHaloMat.opacity = skyState.sunOp * 0.9;
    }
  }

  const windKmh = wxData && Number.isFinite(wxData.windKmh) ? wxData.windKmh : 10;
  const drift = (0.0028 + windKmh * 0.00016) * dt;
  if (cloudDomeA && cloudMatA) {
    cloudDomeA.visible = skyState.cloudOpA > 0.015;
    cloudMatA.opacity = skyState.cloudOpA;
    cloudMatA.color.copy(skyState.cloudCol);
    if (cloudMatA.map) cloudMatA.map.offset.x = safeMod1(cloudMatA.map.offset.x + drift);
  }
  if (cloudDomeB && cloudMatB) {
    cloudDomeB.visible = skyState.cloudOpB > 0.015;
    cloudMatB.opacity = skyState.cloudOpB;
    cloudMatB.color.copy(skyState.cloudCol);
    if (cloudMatB.map) cloudMatB.map.offset.x = safeMod1(cloudMatB.map.offset.x - drift * 0.62);
  }

  // Gökyüzü kubbesini kameranın XZ merkezinde tut ve aracın yönelimiyle döndür
  if (camera) {
    skyGroup.position.set(camera.position.x, 0, camera.position.z);
  }
  skyGroup.rotation.y = (smoothedHeadingDeg * Math.PI) / 180;
}

// Shared canopy vertex colours, computed once per geometry.
function canopySnow(geo, mat, enabled, base) {
  if (enabled && !geo.attributes.color) {
    geo.computeBoundingBox();
    const {min, max} = geo.boundingBox;
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const tint = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const h = (pos.getY(i) - min.y) / (max.y - min.y || 1);
      tint.setHex(base).lerp(snowWhite, smoothstep(0.44, 0.86, h)).toArray(colors, 3*i);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  mat.color.setHex(enabled ? 0xffffff : base);
  if (mat.vertexColors !== enabled) { mat.vertexColors = enabled; mat.needsUpdate = true; }
}
const snowWhite = new THREE.Color(0xf6fbff);

function applyTheme() {
  const dark = isDarkEffective();
  const weather = getEffectiveWeather();
  const effRegion = getEffectiveCoastRegion();
  const lowVis = weather === 'fog' || weather === 'storm';
  const isSnowy = weather === 'snow' || isXmasSnowForced();

  document.documentElement.classList.toggle('theme-light', !dark);

  if (themeMode === 'auto') { btnTheme.textContent = 'Tema: Oto'; btnTheme.classList.remove('active'); }
  else if (themeMode === 'dark') { btnTheme.textContent = 'Tema: Gece'; btnTheme.classList.add('active'); }
  else { btnTheme.textContent = 'Tema: Gündüz'; btnTheme.classList.add('active'); }

  if (!scene) return;

  const isWet = !isSnowy && (weather === 'rain' || weather === 'storm');
  const rimI = dark ? 1.15 : 0.85;
  const fillI = dark ? 0.50 : 0.58;
  let roadHex = dark ? 0x1c222c : 0x4b5463;
  let roadRough = 0.94, roadMetal = 0.0, roadEnv = 0.09;
  let groundRough = 0.92, groundMetal = 0.02, groundEnv = 0.15;
  let shoulderHex = dark ? 0x404958 : 0xc6d0dc;
  let sidewalkHex = dark ? 0x505a6b : 0xd6dee8;
  let parkHex = dark ? 0x222a36 : 0xc4cfdc;
  const expo = dark ? 1.08 : 1.0;

  if (isSnowy) {
    roadHex = dark ? 0x182232 : 0x394659;
    roadRough = 0.58;
    shoulderHex = dark ? 0x8296b0 : 0xf4f9ff;
    sidewalkHex = dark ? 0x9fb2cc : 0xffffff;
    parkHex = dark ? 0x283445 : 0xd3dde8;
  } else if (weather === 'cloudy') {
    roadHex = dark ? 0x1b212b : 0x47505e;
  } else if (weather === 'fog') {
    roadHex = dark ? 0x222935 : 0x555f6d;
    shoulderHex = dark ? 0x3e4756 : 0xbac4d0;
  } else if (weather === 'rain') {
    roadHex = dark ? 0x0e141d : 0x28303c;
    roadRough = dark ? 0.15 : 0.18;
    roadMetal = dark ? 0.30 : 0.24;
    roadEnv = dark ? 1.08 : 0.92;
    groundRough = 0.30;
    groundMetal = 0.14;
    groundEnv = 0.64;
    shoulderHex = dark ? 0x2d3542 : 0x7a8797;
    sidewalkHex = dark ? 0x394352 : 0x8a97a7;
    parkHex = dark ? 0x151d27 : 0x6c7a89;
  } else if (weather === 'storm') {
    roadHex = dark ? 0x0b1018 : 0x212833;
    roadRough = 0.14;
    roadMetal = 0.32;
    roadEnv = 1.15;
    groundRough = 0.26;
    groundMetal = 0.16;
    groundEnv = 0.70;
    shoulderHex = dark ? 0x29303d : 0x6b7787;
    sidewalkHex = dark ? 0x343d4c : 0x7b8798;
    parkHex = dark ? 0x121822 : 0x5d6a79;
  }

  if (nightEnvTarget && dayEnvTarget) scene.environment = (dark ? nightEnvTarget : dayEnvTarget).texture;

  rimLight.intensity = rimI;
  sideFillLight.intensity = fillI;
  renderer.toneMappingExposure = expo;

  parkFloorMat.color.setHex(parkHex);
  parkFloorMat.roughness = isWet ? 0.26 : 0.78;
  parkFloorMat.metalness = isWet ? 0.22 : 0.06;
  parkFloorMat.envMapIntensity = isWet ? 0.82 : 0.14;
  parkFloorMat.needsUpdate = true;
  parkRingMat.color.setHex(dark ? 0x3e8eff : 0x2563eb);
  parkRingMat.opacity = dark ? 0.46 : 0.38;

  shoulderMat.color.setHex(shoulderHex);
  shoulderMat.roughness = groundRough;
  shoulderMat.metalness = groundMetal;
  shoulderMat.envMapIntensity = groundEnv;
  if (shoulderMat.emissive) {
    shoulderMat.emissive.setHex(dark ? 0x1d232e : 0x000000);
    shoulderMat.emissiveIntensity = dark ? 0.48 : 0.0;
  }
  shoulderMat.needsUpdate = true;
  roadMat.color.setHex(roadHex);
  roadMat.roughness = roadRough;
  roadMat.metalness = roadMetal;
  roadMat.envMapIntensity = roadEnv;
  roadMat.needsUpdate = true;

  // OSM Zemin, Kaldırım ve Yeşil Alanlar: Karanlık modda hiçbir alan simsiyah (#000000) kalmaz
  if (osmGroundMat) {
    osmGroundMat.color.setHex(!dark && !isSnowy && !isWet ? 0x8c8470 : shoulderHex);
    osmGroundMat.roughness = groundRough;
    osmGroundMat.metalness = groundMetal;
    osmGroundMat.envMapIntensity = groundEnv;
    osmGroundMat.emissive.setHex(dark ? 0x1e2430 : 0x000000);
    osmGroundMat.emissiveIntensity = dark ? 0.50 : 0.0;
    osmGroundMat.needsUpdate = true;
  }
  if (osmSidewalkMat) {
    osmSidewalkMat.color.setHex(!dark && !isSnowy && !isWet ? 0xada99f : sidewalkHex);
    osmSidewalkMat.roughness = isWet ? 0.28 : 0.90;
    osmSidewalkMat.metalness = isWet ? 0.16 : 0.02;
    osmSidewalkMat.envMapIntensity = isWet ? 0.68 : 0.16;
    osmSidewalkMat.emissive.setHex(dark ? 0x252c3a : 0x000000);
    osmSidewalkMat.emissiveIntensity = dark ? 0.46 : 0.0;
    osmSidewalkMat.needsUpdate = true;
  }
  if (osmForestMat) {
    osmForestMat.color.setHex(isSnowy ? (dark ? 0x8b9fb2 : 0xdbe9ef) : (dark ? 0x224a2d : 0x376e3f));
    osmForestMat.emissive.setHex(dark ? 0x0e2314 : 0x000000);
    osmForestMat.emissiveIntensity = dark ? 0.50 : 0.0;
  }
  if (osmGrassMat) {
    osmGrassMat.color.setHex(isSnowy ? (dark ? 0xa0b6cc : 0xf0f8ff) : (dark ? 0x2d6139 : 0x4b9150));
    osmGrassMat.emissive.setHex(dark ? 0x132c19 : 0x000000);
    osmGrassMat.emissiveIntensity = dark ? 0.50 : 0.0;
  }
  if (osmPitchMat) {
    osmPitchMat.color.setHex(isSnowy ? (dark ? 0x98afc5 : 0xe7f2fa) : (dark ? 0x326b3f : 0x55a15b));
    osmPitchMat.emissive.setHex(dark ? 0x15301c : 0x000000);
    osmPitchMat.emissiveIntensity = dark ? 0.48 : 0.0;
  }
  if (osmRoadMat) {
    osmRoadMat.color.setHex(roadHex);
    osmRoadMat.roughness = roadRough;
    osmRoadMat.metalness = roadMetal;
    osmRoadMat.envMapIntensity = roadEnv;
    osmRoadMat.needsUpdate = true;
  }
  if (osmEdgeMat) osmEdgeMat.color.setHex(dark ? 0xdbe4ef : 0xf8fafc);
  if (osmCenterMat) osmCenterMat.color.setHex(dark ? 0xfbbf24 : 0xd97706);
  if (osmLaneDashMat) osmLaneDashMat.color.setHex(0xffffff);
  if (osmArrowMat) osmArrowMat.color.setHex(0xf8fafc);

  if (osmBldMats && osmBldMats.length) {
    const winGlowOn = dark || lowVis;
    for (let i = 0; i < osmBldMats.length; i++) {
      const m = osmBldMats[i];
      if (i <= 3) {
        m.color.setHex(dark ? 0x9eb0c5 : 0xffffff);
        m.emissiveIntensity = winGlowOn ? 0.86 : 0.0;
      } else if (i === 4) {
        // Zemin kat ticari vitrinler gece biraz daha sıcak ve aydınlık
        m.color.setHex(dark ? 0xaab9cc : 0xffffff);
        m.emissiveIntensity = winGlowOn ? 1.15 : 0.0;
      } else {
        m.color.setHex(dark ? 0x8a9bb0 : 0xffffff);
        m.emissiveIntensity = 0.0;
      }
      m.needsUpdate = true;
    }
  }

  if (osmLampPoleMat) osmLampPoleMat.color.setHex(dark ? 0x3b4759 : 0x7c8694);
  if (osmLampBulbMat) osmLampBulbMat.color.setHex((dark || lowVis) ? 0xffe07d : 0x9099a6);
  if (osmLampGlowInst) osmLampGlowInst.visible = dark || lowVis;
  if (osmTrafficTailMat) osmTrafficTailMat.color.setHex((dark || lowVis) ? 0xff2626 : 0xb91c1c);
  if (osmTrafficHeadMat) osmTrafficHeadMat.color.setHex((dark || lowVis) ? 0xffffff : 0xe2e8f0);
  if (osmTreeCrownMats.length) {
    osmTreeCrownMats.forEach((mat, idx) => {
      const dayCols = [0x1f5434, 0x31703c, 0x3b7a42, 0x488546];
      const nightCols = [0x1a442b, 0x265830, 0x2e6134, 0x376b37];
      canopySnow(osmTreeCrownGeos[idx], mat, isSnowy, dark ? nightCols[idx % 4] : dayCols[idx % 4]);
      mat.emissive.setHex(dark ? 0x0b1f12 : 0x000000);
      mat.emissiveIntensity = dark ? 0.36 : 0.0;
    });
  }

  laneDashMat.color.setHex(0xffffff);
  outerLineMat.color.setHex(dark ? 0xcbd5e1 : 0xf8fafc);
  outerLineMat.opacity = dark ? 0.88 : 0.95;
  shadowMat.opacity = dark ? 0.92 : 0.58;

  if (lampPoleMat) lampPoleMat.color.setHex(dark ? 0x2d3746 : 0x7c8694);
  if (lampHeadMat) lampHeadMat.color.setHex(dark ? 0x374355 : 0x626b78);

  if (seaMat) {
    let seaHex = dark ? 0x0b223d : 0x1c6f9e;
    if (effRegion === 'Karadeniz') seaHex = dark ? 0x091e2b : 0x185672;
    else if (effRegion === 'Marmara') seaHex = dark ? 0x0a2340 : 0x1e669e;
    else if (effRegion === 'Haliç') seaHex = dark ? 0x0f2738 : 0x2e6482;

    if (weather === 'rain' || weather === 'storm') seaHex = dark ? 0x0b1b2e : 0x2b526e;
    else if (weather === 'fog' || isSnowy) seaHex = dark ? 0x192c40 : 0x5f809c;
    seaMat.color.setHex(seaHex);
    seaMat.roughness = weather === 'rain' || weather === 'storm' ? 0.34 : 0.22;
    seaMat.envMapIntensity = dark ? 0.85 : 0.75;
  }
  if (promenadeMat) promenadeMat.color.setHex(dark ? 0x343f4f : (isSnowy ? 0xdbe4ee : 0x748294));
  if (seawallMat) seawallMat.color.setHex(dark ? 0x3b4759 : 0x83909e);
  if (railMat) railMat.color.setHex(dark ? 0x64748b : 0xcbd5e1);
  if (osmSeaMat && seaMat) {
    osmSeaMat.color.copy(seaMat.color);
    osmSeaMat.roughness = seaMat.roughness;
    osmSeaMat.envMapIntensity = seaMat.envMapIntensity;
  }
  if (farHillMat) farHillMat.color.setHex(dark ? 0x142236 : (weather === 'fog' ? 0x8ea0b2 : 0x4b637a));
  if (farLightInst) farLightInst.visible = dark || lowVis;

  if (bridgeSteelMat) {
    const bHex = dark ? 0x1d2a3d : (weather === 'fog' || isSnowy ? 0x8596a8 : (isWet ? 0x465568 : 0x64748b));
    bridgeSteelMat.color.setHex(bHex);
    bridgeSteelMat.emissive.setHex(dark ? 0x0b1322 : 0x000000);
    bridgeSteelMat.emissiveIntensity = dark ? 0.35 : 0.0;
  }
  if (bridgeCableMat) {
    bridgeCableMat.color.setHex(dark ? 0x33445c : (weather === 'fog' ? 0x94a3b8 : 0x64748b));
  }
  for (let i = 0; i < bridgeNightLights.length; i++) {
    bridgeNightLights[i].visible = dark || lowVis;
  }

  // Karlı mod araç üstü hafif beyaz kar katmanı
  if (carSnowGroup) carSnowGroup.visible = isSnowy;
  if (carSnowMat) carSnowMat.color.setHex(dark ? 0xdbe6f2 : 0xf8fafc);
  if (osmCarSnowMat) osmCarSnowMat.color.setHex(dark ? 0xcbd8e8 : 0xf1f5f9);
  for (let i = 0; i < osmParkedSnowInsts.length; i++) osmParkedSnowInsts[i].visible = isSnowy;
  for (let i = 0; i < osmTrafficSnowInsts.length; i++) osmTrafficSnowInsts[i].visible = isSnowy;
  for (let i = 0; i < trafficSnowInsts.length; i++) trafficSnowInsts[i].visible = isSnowy;

  if (rainLines && rainMat) {
    rainLines.visible = !isXmasSnowForced() && (weather === 'rain' || weather === 'storm');
    rainMat.color.setHex(dark ? 0xbfd8f5 : 0xe2edf8);
    rainMat.opacity = weather === 'storm' ? (dark ? 0.46 : 0.38) : (dark ? 0.36 : 0.28);
  }
  if (snowPoints && snowMat) {
    snowPoints.visible = isSnowy;
    snowMat.opacity = 1;
  }
  if (isXmasActive() && !isSnowy && (weather === 'clear' || weather === 'cloudy')) {
    shoulderMat.color.setHex(dark ? 0x3e4b5e : 0xdfe8f2);
    if (promenadeMat) promenadeMat.color.setHex(dark ? 0x3d4b5e : 0xdde7f2);
    parkFloorMat.color.setHex(dark ? 0x222e40 : 0xcad6e4);
  }

  if (buildingMat) buildingMat.emissiveIntensity = dark || lowVis ? 0.78 : 0.0;
  if (shopGlowMat) shopGlowMat.opacity = dark || lowVis ? 0.74 : 0.0;
  if (trafficTailMat) trafficTailMat.color.setHex(dark || lowVis ? 0xff2222 : 0xaa1818);
  if (trafficHeadMat) trafficHeadMat.color.setHex(dark || lowVis ? 0xffffff : 0xe2e8f0);

  treeCanopyMats.forEach((mat, i) => {
    canopySnow(treeCanopyInsts[i].geometry, mat, isSnowy, TREE_CANOPY_COLORS[i]);
    mat.emissive.setHex(dark ? 0x0a1c10 : 0x000000);
    mat.emissiveIntensity = dark ? 0.32 : 0.0;
  });

  const lampsOn = dark || lowVis;
  drlMaterials.forEach((mat) => {
    if (mat.emissive) { mat.emissive.setHex(lampsOn ? 0xffffff : 0xdde5ef); mat.emissiveIntensity = lampsOn ? 3.2 : 0.22; }
    if (mat.color) mat.color.setHex(lampsOn ? 0xffffff : 0xcbd5e1);
    mat.toneMapped = !lampsOn;
  });

  tailMaterials.forEach((mat) => {
    if (isCarBraking) {
      if (mat.emissive) { mat.emissive.setHex(0xff1a1a); mat.emissiveIntensity = 4.4; }
      if (mat.color) mat.color.setHex(0xff2b2b);
      mat.toneMapped = false;
    } else {
      if (mat.emissive) { mat.emissive.setHex(lampsOn ? 0xff1a1a : 0x450a0a); mat.emissiveIntensity = lampsOn ? 3.0 : 0.08; }
      if (mat.color) mat.color.setHex(lampsOn ? 0xff2b2b : 0x8f1515);
      mat.toneMapped = !lampsOn;
    }
  });

  plateMaterials.forEach((mat) => {
    if (mat.emissive) { mat.emissive.setHex(dark ? 0xfff3db : 0x000000); mat.emissiveIntensity = dark ? 2.0 : 0.0; }
  });

  updateSkyAndAtmosphere(0.016, !skyState.initialized);
  refreshRoadSceneryLayout();
  updateNightLightingVisibility();
  syncRoadVisibility();
  applyCarColor(currentColorId);
}

window.__setCarDarkMode = (isDark) => {
  carDarkMode = Boolean(isDark);
  if (themeMode === 'auto') applyTheme();
};

window.__setTheme = (mode) => {
  if (mode === 'dark' || mode === 'light' || mode === 'auto') {
    themeMode = mode;
    applyTheme();
  }
};

window.__onCoastUpdate = (active, spot, distM, side, region) => {
  const nextActive = Boolean(active);
  const nextSpot = typeof spot === 'string' ? spot : '';
  const nextDist = Number.isFinite(distM) ? distM : -1;
  const nextSide = side === 1 ? 1 : (side === -1 ? -1 : coastSide);
  const nextRegion = (typeof region === 'string' && region) ? region : coastRegion;

  const stateChanged = nextActive !== coastActive || nextRegion !== coastRegion;
  const sideChanged = nextSide !== coastSide;

  coastActive = nextActive;
  coastSpot = nextSpot;
  coastDistM = nextDist;
  coastSide = nextSide;
  coastRegion = nextRegion;

  if (scene) {
    if (stateChanged && coastOverride === 'auto') {
      applyTheme();
    } else if (sideChanged && coastSideOverride === 'auto' && isCoastEffective()) {
      refreshRoadSceneryLayout();
    }
  }
  updateEnvBadge();
};

window.__onWeatherUpdate = (code, tempC, isDay, windKmh, updatedMs) => {
  const safeCode = Number.isFinite(code) ? Math.round(code) : -1;
  if (safeCode < 0) return;
  wxData = {
    code: safeCode,
    tempC: Number.isFinite(tempC) ? tempC : NaN,
    isDay: Number.isFinite(isDay) ? isDay : 1,
    windKmh: Number.isFinite(windKmh) ? Math.max(0, windKmh) : 0,
    updatedMs: Number.isFinite(updatedMs) ? updatedMs : Date.now()
  };
  if (weatherOverride === 'auto' && scene) {
    applyTheme();
  }
  updateEnvBadge();
};

function applyEffectiveGear(gear, instantCam = false) {
  const isDrive = gear === 'drive';
  if (controlMode === 'auto' && (instantCam || gear !== effectiveGear)) {
    driveCamStyle = isDrive ? 'follow' : 'frontLeft';
  }
  effectiveGear = gear;
  if (isDrive && isOsmRoadEffective()) refreshRoadMatch();
  gearBadge.textContent = isDrive ? 'D' : 'P';
  gearBadge.classList.toggle('gear-d', isDrive);
  gearBadge.classList.toggle('gear-p', !isDrive);

  syncRoadVisibility();
  updateNightLightingVisibility();
  updateSpeedLimitHud();
  updateNavHud();
  updateCamButtonsUI();
  speedHud.classList.toggle('hidden', !(isDrive || hudHidden));

  if (isDrive) {
    if (danceMode) setDanceMode(false, true);
    doorsOpen = false; trunkOpen = false;
    btnDoors.classList.remove('active'); btnTrunk.classList.remove('active');
    btnDoors.disabled = true; btnTrunk.disabled = true;
    if (btnDance) btnDance.disabled = true;
    if (modelLoaded && wheelPivots.length === 0) showToast('Tekerlek parçaları modelde ayrı bulunamadı (GLB)', 2600);
  } else {
    btnDoors.disabled = false; btnTrunk.disabled = false;
    if (btnDance) btnDance.disabled = false;
    currentSteerRad = 0;
  }

  if (camera && controls) {
    const preset = isDrive
      ? (VIEW_PRESETS[driveCamStyle] || VIEW_PRESETS.drive)
      : getActiveCameraPreset();
    if (instantCam) {
      camera.position.set(...preset.pos); controls.target.set(...preset.look);
      camTargetPos = null; camTargetLook = null;
    } else {
      camTargetPos = new THREE.Vector3(...preset.pos);
      camTargetLook = new THREE.Vector3(...preset.look);
    }
  }
  updateSpeedDisplay();
}

function setControlMode(mode) {
  if (simulation && mode === 'park') switchSimulation(false);
  controlMode = mode;
  btnModeAuto.classList.toggle('active', mode === 'auto');
  btnModePark.classList.toggle('active', mode === 'park');
  btnModeDrive.classList.toggle('active', mode === 'drive');
  gearPendingSince = null;
  if (mode === 'park') applyEffectiveGear('park');
  else if (mode === 'drive') applyEffectiveGear('drive');
  else {
    evaluateAutoGear(Date.now());
    if (gpsPermState === 'denied' && window.AndroidBridge?.requestLocationPermission) window.AndroidBridge.requestLocationPermission();
  }
}

function updateSpeedDisplay() {
  updateSpeedLimitHud();
  const shownKmh = Math.round(gpsKmh);
  speedValueEl.textContent = !gpsHasFix && acceptedPose ? '—' : String(shownKmh);
  if (effectiveGear === 'drive') {
    if (!gpsHasFix && acceptedPose) speedSubEl.textContent = 'GPS aranıyor';
    else if (controlMode === 'drive' && gpsKmh < 1.5) speedSubEl.textContent = gpsHasFix ? 'GPS: Duruyor' : 'Önizleme';
    else speedSubEl.textContent = 'GPS Hız';
  }
  gpsBadge.classList.remove('ready', 'denied');
  if (simulation) gpsText.textContent = 'Simülasyon';
  else if (gpsPermState === 'denied') { gpsBadge.classList.add('denied'); gpsText.textContent = 'Konum izni ver'; }
  else if (gpsHasFix) { gpsBadge.classList.add('ready'); gpsText.textContent = `GPS • ${shownKmh} km/sa`; }
  else { gpsText.textContent = 'GPS aranıyor...'; }
}

function evaluateAutoGear(now) {
  if (simulation) return;
  if (controlMode !== 'auto') return;
  const target = autoGearTarget(effectiveGear, gpsHasFix, gpsKmh);
  if (!target) { gearPendingSince = null; return; }
  if (gearPendingSince === null) gearPendingSince = now;
  if (now - gearPendingSince >= (target === 'drive' ? DRIVE_HOLD_MS : PARK_HOLD_MS)) {
    gearPendingSince = null;
    applyEffectiveGear(target);
  }
}

window.__onGpsUpdate = (_rawKmh, hasFix, _accuracy, permState) => {
  if (simulation) return;
  gpsPermState = permState || gpsPermState;
  if (!hasFix && gpsHasFix) {
    gpsHasFix = false;
    gpsKmh = 0;
    outlierPose = null;
    gearPendingSince = null;
    // Keep the last map transform until an accepted live fix arrives.
  }
  updateSpeedDisplay();
};

let gpsWatch = null;
let gpsRetry = null;
function stopFallbackGeolocation() {
  clearTimeout(gpsRetry);
  if (gpsWatch !== null) navigator.geolocation.clearWatch(gpsWatch);
  gpsWatch = null;
}

function initFallbackGeolocation() {
  if (window.AndroidBridge || !('geolocation' in navigator)) return;
  if (document.hidden || gpsWatch !== null) return;
  gpsWatch = navigator.geolocation.watchPosition(
    (pos) => {
      const mps = pos.coords && Number.isFinite(pos.coords.speed) ? pos.coords.speed : 0;
      window.__onGpsUpdate(Math.max(0, mps * 3.6), true, pos.coords.accuracy || 0, 'granted');
      if (pos.coords && Number.isFinite(pos.coords.latitude) && Number.isFinite(pos.coords.longitude)) {
        const h = Number.isFinite(pos.coords.heading) ? pos.coords.heading : -1;
        window.__onGpsPose(pos.coords.latitude, pos.coords.longitude, h, Math.max(0, mps * 3.6),
          pos.coords.accuracy, pos.timestamp);
      }
    },
    (err) => {
      const denied = err && err.code === 1;
      stopFallbackGeolocation();
      window.__onGpsUpdate(0, false, 0, denied ? 'denied' : 'unknown');
      if (!denied) gpsRetry = setTimeout(initFallbackGeolocation, 2000);
    },
    { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
  );
}

function restoreStudioLighting() {
  const pmrem = new THREE.PMREMGenerator(renderer);
  try {
    nightEnvTarget?.dispose();
    dayEnvTarget?.dispose();
    nightEnvTarget = buildStudioEnvironment(pmrem, true);
    dayEnvTarget = buildStudioEnvironment(pmrem, false);
    scene.environment = (isDarkEffective() ? nightEnvTarget : dayEnvTarget).texture;
  } finally {
    pmrem.dispose();
  }
}

function initCarScene() {
  try {
    buildColorUI();
    buildEnvUI();
    applyCarColor(currentColorId);

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(39, Math.max(1, carWrap.clientWidth) / Math.max(1, carWrap.clientHeight), 0.1, 450);
    camera.position.set(...VIEW_PRESETS.park.pos);

    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_DPR));
    renderer.setSize(carWrap.clientWidth, carWrap.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    carWrap.appendChild(renderer.domElement);

    restoreStudioLighting();

    hemiLight = new THREE.HemisphereLight(0xf3f7ff, 0x263040, 0.6); scene.add(hemiLight);
    keyLight = new THREE.DirectionalLight(0xffffff, 1.5); keyLight.position.set(6, 9, 7); scene.add(keyLight);
    rimLight = new THREE.DirectionalLight(0xcfe0ff, 1.0); rimLight.position.set(-7, 5, -6); scene.add(rimLight);
    sideFillLight = new THREE.DirectionalLight(0xdce8f8, 0.5); sideFillLight.position.set(-5, 3, 5); scene.add(sideFillLight);
    moonLight = new THREE.DirectionalLight(0xa8ccff, 0.0); moonLight.position.set(-7, 11, 13); scene.add(moonLight);

    headlightBeam = new THREE.SpotLight(0xeef6ff, 0, 34, Math.PI / 3.4, 0.96, 1.28);
    headlightBeam.position.set(0, 0.72, 1.85);
    headlightBeam.target.position.set(0, 0, 12.5);
    scene.add(headlightBeam); scene.add(headlightBeam.target);

    buildSkySystem();
    buildEnvironments();
    buildWeatherEffects();
    buildXmasScenery();
    buildOsmScene();

    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.dampingFactor = 0.07; controls.enablePan = false;
    controls.minAzimuthAngle = -Infinity; controls.maxAzimuthAngle = Infinity;
    controls.minDistance = 2.5; controls.maxDistance = 14.5;
    controls.minPolarAngle = 0.12;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.target.set(...VIEW_PRESETS.park.look);
    controls.autoRotate = false;

    controls.addEventListener('start', () => {
      orbitGestureActive = true;
      camTargetPos = camTargetLook = null;
    });
    controls.addEventListener('end', () => {
      orbitGestureActive = false;
      followReturnAt = performance.now() + 2200;
    });
    renderer.domElement.addEventListener('dblclick', () => {
      const preset = effectiveGear === 'drive'
        ? (VIEW_PRESETS[driveCamStyle] || VIEW_PRESETS.drive)
        : getActiveCameraPreset();
      camTargetPos = new THREE.Vector3(...preset.pos);
      camTargetLook = new THREE.Vector3(...preset.look);
    });
    renderer.domElement.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      carContextLost = true;
      stopCarLoop();
      showToast('3D grafik bağlamı yenileniyor...', 2500);
    });
    renderer.domElement.addEventListener('webglcontextrestored', () => {
      carContextLost = false;
      onCarResize();
      try {
        restoreStudioLighting();
      } catch (error) {
        console.warn('3D ortam ışığı geri yüklenemedi:', error);
      }
      startCarLoop();
    });
    systemDarkQuery.addEventListener('change', () => { if (themeMode === 'auto' && carDarkMode === null) applyTheme(); });
    window.addEventListener('resize', onCarResize);
    if (typeof ResizeObserver === 'function') new ResizeObserver(onCarResize).observe(carWrap);

    applyTheme();
    applyEffectiveGear('park', true);
    loadPoloModel();
    initFallbackGeolocation();
    startCarLoop();
  } catch (err) {
    console.error('initCarScene hatası:', err);
    loaderText.textContent = `Sahne hatası: ${err?.message || err}`;
  }
}

function isObjectChainVisible(obj) {
  let curr = obj;
  while (curr) { if (!curr.visible) return false; curr = curr.parent; }
  return true;
}

function computeVisibleBox(root) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3(), temp = new THREE.Box3();
  root.traverse((obj) => {
    if (obj.isMesh && isObjectChainVisible(obj)) {
      obj.geometry.computeBoundingBox();
      if (obj.geometry.boundingBox) { temp.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld); box.union(temp); }
    }
  });
  return box;
}

function getFullName(obj) {
  const parts = [];
  let curr = obj;
  while (curr) { if (curr.name) parts.push(curr.name); curr = curr.parent; }
  return parts.join(' / ');
}

function getLocalHierarchyName(obj, stopAt) {
  const parts = [];
  let curr = obj;
  while (curr && curr !== stopAt) { if (curr.name) parts.push(curr.name); curr = curr.parent; }
  return parts.join(' ');
}

function isInsideInteriorBranch(obj, stopAt) {
  let curr = obj;
  while (curr && curr !== stopAt) {
    const own = (curr.name || '').trim();
    if (/^interior$/i.test(own) || /^int#/i.test(own) || /^int\s+steering/i.test(own)) return true;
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
  const leftBox = new THREE.Box3(), rightBox = new THREE.Box3(), temp = new THREE.Box3();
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
  if (!leftBox.isEmpty()) { const lc = leftBox.getCenter(new THREE.Vector3()); leftLensSprite.position.set(lc.x, lc.y, leftBox.max.z + 0.05); }
  if (!rightBox.isEmpty()) { const rc = rightBox.getCenter(new THREE.Vector3()); rightLensSprite.position.set(rc.x, rc.y, rightBox.max.z + 0.05); }
}

function applyTurkishPlates(model) {
  let body;
  model.traverse((node) => {
    if (node.isMesh && /^Ext[ _]Body#?Material[ _]Atlas_atlas_Mat_0$/.test(node.name)) body = node;
  });
  const geometry = body?.geometry;
  if (!geometry?.index || !geometry.attributes.uv) return;

  // These solid-color swatches identify the plate faces and raised lettering in polo.glb.
  const plateFaces = [[0.08812, 0.31645], [0.04910, 0.31460]];
  const poloLetters = [[0.19344, 0.28712], [0.18580, 0.32820]];
  const { index } = geometry;
  const { position, normal, uv } = geometry.attributes;
  const bodyIndices = [], platePositions = [], plateNormals = [], plateUvs = [];
  const sideCounts = [0, 0];

  for (let i = 0; i < index.count; i += 3) {
    const triangle = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    const sign = position.getY(triangle[0]) < 0 ? -1 : 1;
    const side = sign < 0 ? 0 : 1;
    const inPlateArea = triangle.every((v) =>
      Math.abs(position.getX(v)) < 0.25 &&
      position.getZ(v) > 0.40 && position.getZ(v) < 0.54 &&
      (sign < 0 ? position.getY(v) < -1.93 : position.getY(v) > 2.09));
    const isSwatch = ([u, v]) => triangle.every((id) =>
      Math.abs(uv.getX(id) - u) < 0.00008 && Math.abs(uv.getY(id) - v) < 0.00008);
    if (inPlateArea && isSwatch(plateFaces[side])) {
      sideCounts[side]++;
      for (const v of triangle) {
        const x = position.getX(v), y = position.getY(v), z = position.getZ(v);
        platePositions.push(x, y, z);
        plateNormals.push(normal.getX(v), normal.getY(v), normal.getZ(v));
        plateUvs.push(0.5 - sign * x / 0.496, (z - (sign < 0 ? 0.417 : 0.407)) / 0.112);
      }
    } else if (!inPlateArea || !isSwatch(poloLetters[side])) {
      bodyIndices.push(...triangle);
    }
  }
  if (!sideCounts.every((count) => count > 0)) return;

  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 232;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#12171d';
  ctx.fillRect(0, 0, 1024, 232);
  ctx.fillStyle = '#f5f6f3';
  ctx.fillRect(7, 7, 1010, 218);
  ctx.fillStyle = '#164795';
  ctx.fillRect(7, 7, 108, 218);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 59px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('TR', 61, 199);
  ctx.fillStyle = '#11151a';
  ctx.font = 'bold 154px Arial, sans-serif';
  ctx.fillText('34 ETR 109', 566, 169, 858);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const material = new THREE.MeshStandardMaterial({
    map: texture, roughness: 0.62, emissive: 0xffffff, emissiveMap: texture, emissiveIntensity: 0.32
  });
  const plates = new THREE.BufferGeometry();
  plates.setAttribute('position', new THREE.Float32BufferAttribute(platePositions, 3));
  plates.setAttribute('normal', new THREE.Float32BufferAttribute(plateNormals, 3));
  plates.setAttribute('uv', new THREE.Float32BufferAttribute(plateUvs, 2));
  geometry.setIndex(bodyIndices);
  const plateMesh = new THREE.Mesh(plates, material);
  plateMesh.name = 'TurkishRegistrationPlates';
  body.add(plateMesh);
}

function loadPoloModel() {
  const loader = new GLTFLoader();
  loader.load(
    MODEL_URL,
    (gltf) => {
      try {
        const model = gltf.scene;
        const headlightBox = new THREE.Box3(), taillightBox = new THREE.Box3();
        const tintedGlassMat = new THREE.MeshPhysicalMaterial({ color: 0x0a0f16, roughness: 0.05, metalness: 0.25, clearcoat: 1.0, clearcoatRoughness: 0.02, ior: 1.5, reflectivity: 1.0, envMapIntensity: 1.6 });
        const clearLampGlassMat = new THREE.MeshStandardMaterial({ color: 0xf4f8ff, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.22, depthWrite: false });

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
                  name: mat.name || 'CarPaintPhysical', color: new THREE.Color('#f2f5f9'),
                  roughness: 0.2, metalness: 0.04, clearcoat: 1.0, clearcoatRoughness: 0.03,
                  ior: 1.52, reflectivity: 1.0, specularIntensity: 1.0, envMapIntensity: 1.35,
                  side: mat.side !== undefined ? mat.side : THREE.FrontSide, aoMap: mat.aoMap || null, aoMapIntensity: mat.aoMap ? 0.4 : 0
                });
                carPaintCache.set(mat, physMat);
                carPaintMaterials.add(physMat);
              }
              return physMat;
            }
            const isGlass = (mat.transmission && mat.transmission > 0) || /glass|window|vidro/.test(matName);
            if (isGlass) return isLampLens ? clearLampGlassMat : tintedGlassMat;
            if (matName.includes('glow_w') || meshName.includes('glow drl')) drlMaterials.add(mat);
            if (matName.includes('glow_red') || meshName.includes('glow red')) tailMaterials.add(mat);
            if (meshName.includes('glow plate')) plateMaterials.add(mat);
            return mat;
          };

          obj.material = Array.isArray(obj.material) ? obj.material.map(processMat) : processMat(obj.material);
        });

        const rawBox = computeVisibleBox(model);
        const rawSize = rawBox.getSize(new THREE.Vector3());
        const maxHorizontal = Math.max(rawSize.x, rawSize.z);
        if (maxHorizontal > 0) model.scale.setScalar(4.08 / maxHorizontal);
        model.updateMatrixWorld(true);

        const scaledBox = computeVisibleBox(model);
        const scaledSize = scaledBox.getSize(new THREE.Vector3());
        if (scaledSize.x > scaledSize.z) { model.rotation.y += Math.PI / 2; model.updateMatrixWorld(true); }

        model.traverse((obj) => {
          if (!obj.isMesh || !isObjectChainVisible(obj)) return;
          const n = (obj.name || '').toLowerCase();
          const t = new THREE.Box3();
          if (n.includes('headlight') || n.includes('glow drl')) {
            obj.geometry.computeBoundingBox();
            if (obj.geometry.boundingBox) { t.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld); headlightBox.union(t); }
          }
          if (n.includes('taillight') || n.includes('glow red')) {
            obj.geometry.computeBoundingBox();
            if (obj.geometry.boundingBox) { t.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld); taillightBox.union(t); }
          }
        });

        if (!headlightBox.isEmpty() && !taillightBox.isEmpty()) {
          const hCenter = headlightBox.getCenter(new THREE.Vector3());
          const tCenter = taillightBox.getCenter(new THREE.Vector3());
          if (hCenter.z < tCenter.z) { model.rotation.y += Math.PI; model.updateMatrixWorld(true); }
        }

        const finalBox = computeVisibleBox(model);
        const finalCenter = finalBox.getCenter(new THREE.Vector3());
        model.position.x -= finalCenter.x;
        model.position.z -= finalCenter.z;
        model.position.y -= finalBox.min.y;
        model.updateMatrixWorld(true);

        const stage = new THREE.Group();
        carSprungGroup = new THREE.Group();
        carSprungGroup.add(model);
        stage.add(carSprungGroup);
        scene.add(stage);

        applyTurkishPlates(model);
        anchorHeadlightSprites(stage);
        setupArticulatedParts(stage, model, carSprungGroup);
        buildXmasCarDecor(carSprungGroup);
        buildCarSnowOverlay(carSprungGroup);
        modelLoaded = true;
        applyTheme();
      } catch (err) {
        console.error('Model işleme hatası:', err);
        showToast('Model parçaları kısmen yüklendi', 2200);
      } finally {
        loaderOverlay.classList.add('hidden');
      }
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

function setupArticulatedParts(stage, modelRoot, chassisGroup = stage) {
  stage.updateMatrixWorld(true);
  const doorSlots = { FL: [], FR: [], RL: [], RR: [], TRUNK: [] };
  const claimedNonWheel = new Set();
  const markSubtree = (node) => { claimedNonWheel.add(node); node.children.forEach(markSubtree); };

  const scanDoors = (node) => {
    if (!node.visible) return;
    const n = (node.name || '').toLowerCase();
    if (/ext\s+trunk\s+lid|trunk[_\s-]*lid/.test(n)) { doorSlots.TRUNK.push(node); markSubtree(node); return; }
    const doorMatch = /ext\s+door\s+(fl|fr|rl|rr)|door[_\s-]*(fl|fr|rl|rr)/i.exec(n);
    if (doorMatch) {
      const key = (doorMatch[1] || doorMatch[2]).toUpperCase();
      if (doorSlots[key]) { doorSlots[key].push(node); markSubtree(node); return; }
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
    const hinge = nodes[0].getWorldPosition(new THREE.Vector3());
    if (Math.abs(hinge.z - unionBox.max.z) > 0.35 || Math.abs(hinge.x - center.x) > 0.32) {
      hinge.set(isLeftSide ? unionBox.max.x : unionBox.min.x, center.y, unionBox.max.z - 0.04);
    }
    const pivot = new THREE.Group();
    pivot.position.copy(chassisGroup.worldToLocal(hinge));
    chassisGroup.add(pivot);
    chassisGroup.updateMatrixWorld(true);
    nodes.forEach((n) => pivot.attach(n));
    doorPivots.push({ pivot, openAngle: isLeftSide ? -0.78 : 0.78 });
  });

  if (doorSlots.TRUNK.length) {
    const unionBox = new THREE.Box3();
    doorSlots.TRUNK.forEach((n) => unionBox.union(computeVisibleBox(n)));
    if (!unionBox.isEmpty()) {
      const center = unionBox.getCenter(new THREE.Vector3());
      const hinge = doorSlots.TRUNK[0].getWorldPosition(new THREE.Vector3());
      if (Math.abs(hinge.y - unionBox.max.y) > 0.25 || Math.abs(hinge.z - unionBox.max.z) > 0.35) {
        hinge.set(center.x, unionBox.max.y, unionBox.max.z - 0.03);
      }
      const pivot = new THREE.Group();
      pivot.position.copy(chassisGroup.worldToLocal(hinge));
      chassisGroup.add(pivot);
      chassisGroup.updateMatrixWorld(true);
      doorSlots.TRUNK.forEach((n) => pivot.attach(n));
      trunkPivot = { pivot, openAngle: 0.92 };
    }
  }

  stage.updateMatrixWorld(true);
  const wheelEntries = { FL: [], FR: [], RL: [], RR: [] };
  const frontBrakeEntries = { FL: [], FR: [] };
  const wheelBoxes = { FL: new THREE.Box3(), FR: new THREE.Box3(), RL: new THREE.Box3(), RR: new THREE.Box3() };

  stage.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry || !obj.geometry.attributes?.position) return;
    if (!isObjectChainVisible(obj) || claimedNonWheel.has(obj)) return;
    if (isInsideInteriorBranch(obj, modelRoot)) return;
    if (meshUsesAnyMaterial(obj, carPaintMaterials) || meshUsesAnyMaterial(obj, drlMaterials) || meshUsesAnyMaterial(obj, tailMaterials) || meshUsesAnyMaterial(obj, plateMaterials)) return;

    obj.geometry.computeBoundingBox();
    if (!obj.geometry.boundingBox) return;
    const box = new THREE.Box3().copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const localNames = getLocalHierarchyName(obj, modelRoot);
    const nameNorm = normalizeName(localNames);
    const matNorm = normalizeName(getMeshMaterialNames(obj));
    const combined = `${nameNorm} ${matNorm}`;

    // Ön fren diski ve kaliperleri direksiyon mafsalıyla (steerPivot) birlikte sağa/sola döner, fakat yuvarlanmaz
    if (/\bext\s+brake\s+(fl|fr)\b/i.test(localNames) && center.z > 0.5) {
      const bKey = center.x >= 0 ? 'FL' : 'FR';
      frontBrakeEntries[bKey].push(obj);
      return;
    }

    if (WHEEL_EXCLUDE_RE.test(combined)) return;

    const hasLabel = WHEEL_NAME_RE.test(nameNorm) || WHEEL_NAME_RE.test(matNorm) || WHEEL_MERGED_RE.test(combined);
    if (!hasLabel) return;
    if (Math.abs(center.x) < 0.42 || Math.abs(center.x) > 1.15) return;
    if (Math.abs(center.z) < 0.65 || Math.abs(center.z) > 1.85) return;
    if (box.min.y < -0.06 || box.max.y > 0.92) return;
    if (size.x > 0.46 || size.y > 0.88 || size.z > 0.88) return;

    const key = (center.z >= 0 ? 'F' : 'R') + (center.x >= 0 ? 'L' : 'R');
    wheelEntries[key].push({ node: obj, box });
    wheelBoxes[key].union(box);
  });

  const matchedSummary = [];
  WHEEL_CORNERS.forEach((key) => {
    const entries = wheelEntries[key];
    if (!entries.length) return;
    const box = wheelBoxes[key];
    if (box.isEmpty()) return;
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const radius = Math.max(0.2, (size.y + size.z) / 4);

    // Dış grup: Direksiyon dönüşü (rotation.y, sadece FL ve FR)
    // İç grup: İleri tekerlek yuvarlanması (rotation.x, tüm tekerlekler)
    const steerPivot = new THREE.Group();
    steerPivot.name = `WheelSteerPivot_${key}`;
    steerPivot.position.copy(stage.worldToLocal(center));
    const spinPivot = new THREE.Group();
    spinPivot.name = `WheelSpinPivot_${key}`;
    steerPivot.add(spinPivot);
    stage.add(steerPivot);
    stage.updateMatrixWorld(true);

    entries.forEach(({ node }) => spinPivot.attach(node));
    if ((key === 'FL' || key === 'FR') && frontBrakeEntries[key].length) {
      frontBrakeEntries[key].forEach((bNode) => steerPivot.attach(bNode));
    }
    wheelPivots.push({ key, pivot: steerPivot, steerPivot, spinPivot, radius, spin: 0 });
    matchedSummary.push(`${key}:[${entries.map((e) => e.node.name).join(', ')}]`);
  });

  const frontAxle = wheelPivots.find(({ key }) => key === 'FL' || key === 'FR');
  const rearAxle = wheelPivots.find(({ key }) => key === 'RL' || key === 'RR');
  if (frontAxle && rearAxle) {
    const axleSpacing = Math.abs(frontAxle.pivot.position.z - rearAxle.pivot.position.z);
    if (axleSpacing > 1) wheelbaseM = axleSpacing;
  }

  if (wheelPivots.length > 0) {
    console.info(`[PoloKokpit] Ayrık tekerlek düğümleri bağlandı (${wheelPivots.length}/4): ${matchedSummary.join(' | ')}`);
  } else {
    console.warn('[PoloKokpit] polo.glb içinde ayrı tekerlek düğümü bulunamadı; gövdeyle birleşik olabilir.');
  }
}

function updateDynamicRoadWorld(speedMps, dt) {
  const dz = speedMps * dt;
  const effRegion = getEffectiveCoastRegion();
  const coastOn = effRegion !== null;
  const effSide = getEffectiveCoastSide();
  const dashSpan = DASH_COUNT * DASH_SPACING;
  const lampSpan = LAMP_COUNT * LAMP_SPACING;
  const treeSpan = TREE_SLOTS_PER_SIDE * TREE_SPACING;

  if (roadTex) roadTex.offset.y = safeMod1(roadTex.offset.y - dz / ROAD_TILE_M);

  for (let i = 0; i < laneDashes.length; i++) {
    const dash = laneDashes[i];
    dash.position.z -= dz;
    if (dash.position.z < DASH_MIN_Z) dash.position.z += dashSpan;
  }

  for (let i = 0; i < lampPairs.length; i++) {
    const pair = lampPairs[i];
    pair.position.z -= dz;
    if (pair.position.z < LAMP_MIN_Z) pair.position.z += lampSpan;
  }

  if (coastOn) {
    const railSpan = COAST_RAIL_COUNT * COAST_RAIL_SPACING;
    for (let i = 0; i < coastRailZs.length; i++) {
      coastRailZs[i] -= dz;
      if (coastRailZs[i] < COAST_RAIL_MIN_Z) coastRailZs[i] += railSpan;
    }
    updateCoastRailMatrices(effSide);

    if (regionHasOppositeShore(effRegion)) {
      const farDz = dz * (effRegion === 'Haliç' ? 0.22 : 0.14);
      const hillSpan = FAR_HILL_COUNT * FAR_HILL_SPACING;
      for (let i = 0; i < farHills.length; i++) {
        farHills[i].z -= farDz;
        if (farHills[i].z < FAR_HILL_MIN_Z) farHills[i].z += hillSpan;
      }
      const lightSpan = FAR_LIGHT_COUNT * FAR_LIGHT_SPACING;
      for (let i = 0; i < farLights.length; i++) {
        farLights[i].z -= farDz;
        if (farLights[i].z < FAR_LIGHT_MIN_Z) farLights[i].z += lightSpan;
      }
      updateFarShoreMatrices(effSide, effRegion);
    }
  }

  if (treeTrunkInst && treeCanopyInsts.length) {
    for (let i = 0; i < treeItems.length; i++) {
      const item = treeItems[i];
      item.z -= dz;
      if (item.z < TREE_MIN_Z) {
        item.z += treeSpan;
        const s = spawnCounter++ * 5.9;
        item.type = Math.floor(randRange(s, 1.4, 0, 4));
        item.scale = randRange(s, 2.8, 0.82, 1.38);
      }
      applyTreeMatrices(item, coastOn, effSide);
    }
    treeTrunkInst.instanceMatrix.needsUpdate = true;
    treeCanopyInsts.forEach((inst) => { inst.instanceMatrix.needsUpdate = true; });
    if (isXmasActive()) syncXmasTreeLights();
  }

  if (buildingInst && buildingItems.length) {
    let bldDirty = false;
    for (let i = 0; i < buildingItems.length; i++) {
      const item = buildingItems[i];
      item.z -= dz;
      const retiring = item.z + item.d/2 < BLD_MIN_Z;
      if (retiring || item.rise !== undefined) {
        const direction = retiring ? -1 : 1;
        item.rise = Math.max(0, Math.min(1, (item.rise ?? 1) + direction*dt/BUILDING_TRANSITION_SECONDS));
        if (item.rise === 1 && !retiring) item.rise = undefined;
      }
      if (retiring && item.rise === 0) {
        const depth = Math.max(BLD_SPAN_Z + BLD_MIN_Z, (scene.fog?.far || 0) + 15);
        const ahead = buildingItems.reduce((z,other) => other.side === item.side ? Math.max(z,other.z) : z, depth - 7);
        randomizeBuildingItem(item, Math.max(depth, ahead + 7));
        bldDirty = true;
      }
      applyBuildingMatrices(item, coastOn, effSide);
    }
    buildingInst.instanceMatrix.needsUpdate = true;
    if (bldDirty && buildingInst.instanceColor) buildingInst.instanceColor.needsUpdate = true;
    if (shopGlowInst) shopGlowInst.instanceMatrix.needsUpdate = true;
  }

  if (trafficCars.length) {
    const trafficSpan = TRAFFIC_MAX_Z - TRAFFIC_MIN_Z;

    for (let i = 0; i < trafficCars.length; i++) {
      const car = trafficCars[i];
      const relSpeedMps = speedMps * car.passFactor;
      car.z -= relSpeedMps * dt;
      const ownSpeedMps = Math.max(0.5, speedMps - relSpeedMps);
      car.wheelRot += ownSpeedMps * dt * 2.9;

      while (car.z < TRAFFIC_MIN_Z) {
        car.z += trafficSpan;
        randomizeTrafficCar(car, car.laneIndex, car.z);
      }
      if (car.z > TRAFFIC_MAX_Z + TRAFFIC_GAP_Z) {
        car.z = TRAFFIC_MIN_Z + ((car.z - TRAFFIC_MIN_Z) % trafficSpan);
      }
    }

    for (let l = 0; l < TRAFFIC_LANES.length; l++) {
      const laneList = trafficCars
        .filter((c) => c.laneIndex === l)
        .sort((a, b) => b.z - a.z);

      for (let k = 1; k < laneList.length; k++) {
        const front = laneList[k - 1];
        const rear = laneList[k];
        if (front.z - rear.z < MIN_SAME_LANE_GAP) {
          rear.z = front.z - MIN_SAME_LANE_GAP;
          if (rear.z < TRAFFIC_MIN_Z) {
            rear.z += trafficSpan;
          }
        }
      }
    }

    updateTrafficInstancedMatrices();
  }

  for (let i = 0; i < wheelPivots.length; i++) {
    wheelPivots[i].spin += dz / wheelPivots[i].radius;
  }
}

function updateAmbientWeather(dt, driveSpeedMps) {
  animClockSec += dt;
  const weather = getEffectiveWeather();
  const effRegion = getEffectiveCoastRegion();
  const coastOn = effRegion !== null;
  const windKmh = wxData && Number.isFinite(wxData.windKmh) ? wxData.windKmh : (weather === 'storm' ? 32 : 8);
  const windTilt = Math.min(2.4, windKmh * 0.045);

  if (coastOn && seaTex) {
    const waveDir = getEffectiveCoastSide() === 1 ? -1 : 1;
    const regionSpeed = effRegion === 'Karadeniz' ? 0.065 : (effRegion === 'Haliç' ? 0.022 : 0.04);
    seaTex.offset.x = safeMod1(seaTex.offset.x + waveDir * dt * (regionSpeed + windKmh * 0.002));
    seaTex.offset.y = safeMod1(seaTex.offset.y - dt * (0.06 + driveSpeedMps * 0.025));
  }
  if (osmSeaTex && (coastOn || osmSeaSegs.length > 0)) {
    const waveDir = getEffectiveCoastSide() === 1 ? -1 : 1;
    osmSeaTex.offset.x = safeMod1(osmSeaTex.offset.x + waveDir * dt * (0.038 + windKmh * 0.002));
    osmSeaTex.offset.y = safeMod1(osmSeaTex.offset.y - dt * (0.05 + driveSpeedMps * 0.02));
  }

  if (rainLines && rainLines.visible && rainPosAttr) {
    const arr = rainPosAttr.array;
    const zMin = effectiveGear === 'drive' ? -4 : -8;
    const zMax = effectiveGear === 'drive' ? 28 : 12;
    const streakLen = weather === 'storm' ? 0.72 : 0.54;
    const fwdPush = Math.min(18, driveSpeedMps * 0.85);
    for (let i = 0; i < rainDrops.length; i++) {
      const d = rainDrops[i];
      d.y -= d.spd * dt;
      d.x += windTilt * dt * 0.9;
      d.z -= fwdPush * dt;
      if (d.y < 0.05 || d.z < zMin) {
        d.y = 9.5 + (i % 5) * 0.55;
        d.x = ((d.x + 26) % 26) - 13;
        d.z = zMax - (i % 7) * 0.6;
      }
      const bi = i * 6;
      arr[bi] = d.x; arr[bi + 1] = d.y; arr[bi + 2] = d.z;
      arr[bi + 3] = d.x - windTilt * 0.07;
      arr[bi + 4] = d.y + streakLen;
      arr[bi + 5] = d.z + fwdPush * 0.032;
    }
    rainPosAttr.needsUpdate = true;
  }

  if (snowPoints && snowPoints.visible && snowPosAttr) {
    const arr = snowPosAttr.array;
    const zMin = effectiveGear === 'drive' ? -4 : -8;
    const zMax = effectiveGear === 'drive' ? 28 : 12;
    const fwdPush = Math.min(14, driveSpeedMps * 0.6);
    for (let i = 0; i < snowFlakes.length; i++) {
      const f = snowFlakes[i];
      f.y -= f.spd * dt;
      f.x += (Math.sin(animClockSec * 1.4 + f.phase) * 0.55 + windTilt * 0.25) * dt;
      f.z -= fwdPush * dt;
      if (f.y < 0.05 || f.z < zMin) {
        f.y = 9.5 + (i % 4) * 0.5;
        f.x = ((f.x + 28) % 28) - 14;
        f.z = zMax - (i % 6) * 0.7;
      }
      arr[i * 3] = f.x;
      arr[i * 3 + 1] = f.y;
      arr[i * 3 + 2] = f.z;
    }
    snowPosAttr.needsUpdate = true;
  }

  if (weather === 'storm') {
    nextLightningIn -= dt;
    if (nextLightningIn <= 0) {
      lightningFlash = 1.0;
      nextLightningIn = 7.0 + Math.random() * 8.0;
    }
    if (lightningFlash > 0) {
      lightningFlash = Math.max(0, lightningFlash - dt * 4.2);
      hemiLight.intensity = baseHemiIntensity + lightningFlash * 0.58;
      tmpColor.setHex(0xb8cde8);
      scene.background.copy(baseBgColor).lerp(tmpColor, lightningFlash * 0.28);
    } else {
      hemiLight.intensity = baseHemiIntensity;
    }
  } else if (lightningFlash > 0) {
    lightningFlash = 0;
    hemiLight.intensity = baseHemiIntensity;
    scene.background.copy(baseBgColor);
  }

  updateSkyAndAtmosphere(dt, false);
  updateXmasAnimations(dt);
}

function nowRouteUpdateDue() {
  const now = performance.now();
  if (!routeTracker || now - routeUpdatedAt < ROUTE_UPDATE_MS) return false;
  routeUpdatedAt = now;
  return true;
}

function updateFollowCamera(dt, now) {
  const following = effectiveGear === 'drive' && driveCamStyle === 'follow';
  if (following && !orbitGestureActive && now >= followReturnAt) {
    followReturnAt = Infinity;
    camTargetPos = new THREE.Vector3(...VIEW_PRESETS.follow.pos);
    camTargetLook = new THREE.Vector3(...VIEW_PRESETS.follow.look);
  }
  if (camTargetPos && camTargetLook) {
    const camAlpha = 1 - Math.exp(-5.6 * dt);
    if (following) {
      followOrbit.setFromVector3(followOffset.copy(camera.position).sub(controls.target));
      followRestOrbit.setFromVector3(followOffset.copy(camTargetPos).sub(camTargetLook));
      const angle = followRestOrbit.theta - followOrbit.theta;
      followOrbit.theta += Math.atan2(Math.sin(angle),Math.cos(angle))*camAlpha;
      followOrbit.phi += (followRestOrbit.phi - followOrbit.phi)*camAlpha;
      followOrbit.radius += (followRestOrbit.radius - followOrbit.radius)*camAlpha;
      controls.target.lerp(camTargetLook, camAlpha);
      camera.position.copy(controls.target).add(followOffset.setFromSpherical(followOrbit));
    } else {
      camera.position.lerp(camTargetPos, camAlpha);
      controls.target.lerp(camTargetLook, camAlpha);
    }
    if (camera.position.distanceTo(camTargetPos) < 0.025 && controls.target.distanceTo(camTargetLook) < 0.025) {
      camera.position.copy(camTargetPos);
      controls.target.copy(camTargetLook);
      camTargetPos = null;
      camTargetLook = null;
    }
  }

}

function startCarLoop() {
  if (rafId !== null || !renderer || carContextLost || activeTab !== 'car' || document.hidden || hostRenderPaused) return;
  if (effectiveGear === 'drive' && isOsmRoadEffective()) refreshRoadMatch();
  lastTime = performance.now();
  let nextFrame = lastTime;
  const loop = (now) => {
    rafId = requestAnimationFrame(loop);
    if (now + 0.5 < nextFrame) return;
    nextFrame += FRAME_INTERVAL_MS * Math.max(1, Math.floor((now - nextFrame) / FRAME_INTERVAL_MS) + 1);
    const dt = Math.min(0.1, (now - lastTime) / 1000);
    lastTime = now;

    if (!simulation && gpsHasFix && Date.now() - gpsLastUpdateMs > GPS_STALE_MS) {
      window.__onGpsUpdate(0, false, 0, gpsPermState);
      stopFallbackGeolocation();
      initFallbackGeolocation();
    }
    evaluateAutoGear(Date.now());

    const lerpFactor = Math.min(1, dt * 6);
    if (danceMode) {
      if (effectiveGear === 'drive' || (gpsHasFix && gpsKmh >= 2.0)) {
        setDanceMode(false, true);
      } else {
        updateDanceModeFrame(dt);
      }
    } else {
      doorPivots.forEach(({ pivot, openAngle }) => { pivot.rotation.y += ((doorsOpen ? openAngle : 0) - pivot.rotation.y) * lerpFactor; });
      if (trunkPivot) trunkPivot.pivot.rotation.x += ((trunkOpen ? trunkPivot.openAngle : 0) - trunkPivot.pivot.rotation.x) * lerpFactor;
    }

    let speedMps = 0;
    let yawRateDegPerSec = 0;

    const simulationRoadReady = simulation && isOsmRoadEffective();
    if (simulation && !simulationRoadReady && effectiveGear === 'drive') {
      simulation.speed = gpsKmh = 0;
      applyEffectiveGear('park');
    }
    if (simulationRoadReady && effectiveGear === 'park' && pendingRouteRequest === null) {
      if (controlMode === 'auto') driveCamStyle = 'follow';
      applyEffectiveGear('drive');
    }
    if (effectiveGear === 'drive') {
      const osmOn = isOsmRoadEffective();
      speedMps = gpsHasFix && gpsKmh >= 1.5
        ? gpsKmh / 3.6
        : (!osmOn && !acceptedPose && controlMode === 'drive' ? MANUAL_PREVIEW_SPEED_MPS : 0);

      if (osmOn) {
        yawRateDegPerSec = updateOsmMotion(dt, speedMps);
        if (simulation) speedMps = simulation.speed;
        for (let i = 0; i < wheelPivots.length; i++) {
          wheelPivots[i].spin += osmTravelM / wheelPivots[i].radius;
        }
      } else {
        if (hasGpsHeading) {
          const diffDeg = shortestAngleDiffDeg(gpsHeadingDeg, smoothedHeadingDeg);
          const hAlpha = Math.min(1, dt * 6.5);
          const stepDeg = diffDeg * hAlpha;
          smoothedHeadingDeg = normalizeDeg(smoothedHeadingDeg + stepDeg);
          yawRateDegPerSec = dt > 0 ? stepDeg / dt : 0;
        }
        if (speedMps > 0) {
          updateDynamicRoadWorld(speedMps, dt);
        }
      }
    } else if (showParkedOsm() && !osmHasSimPose) {
      updateOsmMotion(0, 0);
    }

    const steering = effectiveGear === 'drive' && isOsmRoadEffective()
      ? (osmTravelM > 0.015 ? Math.atan(wheelbaseM * -yawRateDegPerSec * dt * Math.PI / 180 / osmTravelM) : 0)
      : (-yawRateDegPerSec / 34) * MAX_STEER_RAD;
    if (effectiveGear === 'drive' && nowRouteUpdateDue()) updateOsmRouteProgress();

    const targetSteer = effectiveGear === 'drive'
      ? Math.max(-MAX_STEER_RAD, Math.min(MAX_STEER_RAD, steering))
      : 0;
    currentSteerRad += (targetSteer - currentSteerRad) * (1 - Math.exp(-8.5 * dt));

    for (let i = 0; i < wheelPivots.length; i++) {
      const wp = wheelPivots[i];
      const isFront = wp.key === 'FL' || wp.key === 'FR';
      if (wp.steerPivot && wp.spinPivot) {
        wp.steerPivot.rotation.y = isFront ? currentSteerRad : 0;
        wp.spinPivot.rotation.x = wp.spin;
      } else {
        wp.pivot.rotation.order = 'YXZ';
        wp.pivot.rotation.y = isFront ? currentSteerRad : 0;
        wp.pivot.rotation.x = wp.spin;
      }
    }

    // Canlı araç süspansiyon fiziği + fren lambası
    const rawAccel = dt > 0 ? (speedMps - prevCarSpeedMps) / dt : 0;
    prevCarSpeedMps = speedMps;
    smoothCarAccelMps2 += (Math.max(-6, Math.min(6, rawAccel)) - smoothCarAccelMps2) * Math.min(1, dt * 6);

    if (carSprungGroup && !danceMode) {
      const targetPitch = effectiveGear === 'drive' ? Math.max(-0.022, Math.min(0.026, -smoothCarAccelMps2 * 0.006)) : 0;
      const targetRoll = effectiveGear === 'drive' ? currentSteerRad * 0.055 : 0;
      carSprungGroup.position.y += (0 - carSprungGroup.position.y) * Math.min(1, dt * 8.0);
      carSprungGroup.rotation.x += (targetPitch - carSprungGroup.rotation.x) * Math.min(1, dt * 7.5);
      carSprungGroup.rotation.z += (targetRoll - carSprungGroup.rotation.z) * Math.min(1, dt * 7.5);
    }

    if (rawAccel > 0.1 || effectiveGear !== 'drive') brakingUntil = 0;
    else if (rawAccel < -0.75) brakingUntil = now + 400;
    const nextBraking = effectiveGear === 'drive' && (speedMps < 0.4 && gpsHasFix || now < brakingUntil);
    if (nextBraking !== isCarBraking) {
      isCarBraking = nextBraking;
      const dark = isDarkEffective();
      const weather = getEffectiveWeather();
      const lampsOn = dark || weather === 'fog' || weather === 'storm';
      tailMaterials.forEach((mat) => {
        if (isCarBraking) {
          if (mat.emissive) { mat.emissive.setHex(0xff1a1a); mat.emissiveIntensity = 4.4; }
          if (mat.color) mat.color.setHex(0xff2b2b);
          mat.toneMapped = false;
        } else {
          if (mat.emissive) { mat.emissive.setHex(lampsOn ? 0xff1a1a : 0x450a0a); mat.emissiveIntensity = lampsOn ? 3.0 : 0.08; }
          if (mat.color) mat.color.setHex(lampsOn ? 0xff2b2b : 0x8f1515);
          mat.toneMapped = !lampsOn;
        }
      });
      if (taillightGlowMesh) taillightGlowMesh.visible = lampsOn || isCarBraking;
    }

    updateAmbientWeather(dt, speedMps);

    updateFollowCamera(dt, now);
    buildOsmBuildingsBatchFrame(dt, now);
    controls.update();
    barbiePreset?.update(camera, effectiveGear === 'park');
    renderer.render(scene, camera);
  };
  rafId = requestAnimationFrame(loop);
}

function stopCarLoop() {
  if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; }
}

window.__setHostRenderPaused = (paused) => {
  hostRenderPaused = paused;
  if (paused) {
    if (simulation) switchSimulation(false);
    gearPendingSince = null;
    if (danceMode) setDanceMode(false, true);
    if (activeTab === 'fireplace') pauseFireplace();
    stopCarLoop();
    cancelVectorRoadTimer();
    vectorRoadRequest?.controller.abort();
  } else {
    startCarLoop();
    planVectorRoadFallback();
  }
};

document.addEventListener('visibilitychange', () => {
  if (document.hidden) { gearPendingSince = null; stopFallbackGeolocation(); }
  else initFallbackGeolocation();
  if (document.hidden) {
    if (danceMode) setDanceMode(false, true);
    if (activeTab === 'fireplace') pauseFireplace();
    stopCarLoop();
    cancelVectorRoadTimer();
    vectorRoadRequest?.controller.abort();
  } else {
    startCarLoop();
    planVectorRoadFallback();
  }
});

function onCarResize() {
  if (!renderer || !camera || !carWrap.clientWidth || !carWrap.clientHeight) return;
  const w = carWrap.clientWidth, h = carWrap.clientHeight;
  camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h);
}

btnModeAuto.addEventListener('click', () => setControlMode('auto'));
btnModePark.addEventListener('click', () => setControlMode('park'));
btnModeDrive.addEventListener('click', () => setControlMode('drive'));

gpsBadge.addEventListener('click', () => {
  if (window.AndroidBridge?.requestLocationPermission) { window.AndroidBridge.requestLocationPermission(); showToast('GPS izni / bağlantısı kontrol ediliyor...', 1800); }
  else showToast('Tarayıcıda GPS verisi bekleniyor...', 1800);
});

btnConfig.addEventListener('click', () => configModal.classList.remove('hidden'));
btnConfigClose.addEventListener('click', () => configModal.classList.add('hidden'));
configModal.addEventListener('click', (e) => { if (e.target === configModal) configModal.classList.add('hidden'); });

function applyDanceLights(headOn, tailOn) {
  drlMaterials.forEach((mat) => {
    if (mat.emissive) {
      mat.emissive.setHex(headOn ? 0xffffff : 0x334155);
      mat.emissiveIntensity = headOn ? 3.8 : 0.12;
    }
    if (mat.color) mat.color.setHex(headOn ? 0xffffff : 0x94a3b8);
    mat.toneMapped = !headOn;
  });
  tailMaterials.forEach((mat) => {
    if (mat.emissive) {
      mat.emissive.setHex(tailOn ? 0xff1a1a : 0x300808);
      mat.emissiveIntensity = tailOn ? 4.2 : 0.08;
    }
    if (mat.color) mat.color.setHex(tailOn ? 0xff2b2b : 0x6b1111);
    mat.toneMapped = !tailOn;
  });
  if (headlightLensGlowGroup) headlightLensGlowGroup.visible = headOn;
  if (headlightParkGroup) headlightParkGroup.visible = headOn && effectiveGear !== 'drive';
  if (taillightGlowMesh) taillightGlowMesh.visible = tailOn;
}

function updateDanceModeFrame(dt) {
  danceClockSec += dt;
  const phaseStep = 0.72;
  for (let i = 0; i < doorPivots.length; i++) {
    const { pivot, openAngle } = doorPivots[i];
    const wave = 0.5 - 0.5 * Math.cos(danceClockSec * 2.55 + i * phaseStep);
    pivot.rotation.y = openAngle * (0.05 + 0.78 * wave);
  }
  if (trunkPivot) {
    const tWave = 0.5 - 0.5 * Math.cos(danceClockSec * 2.15 + 0.55);
    trunkPivot.pivot.rotation.x = trunkPivot.openAngle * (0.06 + 0.80 * tWave);
  }
  if (carSprungGroup) {
    carSprungGroup.position.y = Math.max(0, Math.sin(danceClockSec * 5.1) * 0.016);
    carSprungGroup.rotation.z = Math.sin(danceClockSec * 2.55) * 0.012;
    carSprungGroup.rotation.x = Math.cos(danceClockSec * 2.15) * 0.008;
  }
  const beat = Math.floor(danceClockSec * 2.2) % 4;
  if (beat !== danceLightPhase) {
    danceLightPhase = beat;
    const headOn = beat === 0 || beat === 2;
    const tailOn = beat === 1 || beat === 3;
    applyDanceLights(headOn, tailOn);
  }
}

function setDanceMode(enable, silent = false) {
  if (enable) {
    if (effectiveGear === 'drive' || (gpsHasFix && gpsKmh >= 2.0)) {
      if (!silent) showToast('Sürüş sırasında Dans Modu açılamaz', 2000);
      return;
    }
    danceMode = true;
    danceClockSec = 0;
    danceLightPhase = -1;
    if (btnDance) btnDance.classList.add('active');
    if (danceAudio) {
      try {
        danceAudio.currentTime = 0;
        const playPromise = danceAudio.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch((err) => {
            if (!danceAudioWarned) {
              danceAudioWarned = true;
              console.warn('Dans Modu sesi (assets/sounds/efekt_5.mp3) oynatılamadı:', err);
            }
          });
        }
      } catch (err) {
        if (!danceAudioWarned) {
          danceAudioWarned = true;
          console.warn('Dans Modu sesi başlatılamadı:', err);
        }
      }
    }
    if (!silent) showToast('Dans Modu açık', 1500);
  } else {
    if (!danceMode) return;
    danceMode = false;
    danceClockSec = 0;
    danceLightPhase = -1;
    if (btnDance) btnDance.classList.remove('active');
    if (danceAudio) {
      try {
        danceAudio.pause();
        danceAudio.currentTime = 0;
      } catch (_) {}
    }
    doorsOpen = false;
    trunkOpen = false;
    if (btnDoors) btnDoors.classList.remove('active');
    if (btnTrunk) btnTrunk.classList.remove('active');
    doorPivots.forEach(({ pivot }) => { pivot.rotation.y = 0; });
    if (trunkPivot) trunkPivot.pivot.rotation.x = 0;
    if (carSprungGroup) {
      carSprungGroup.position.y = 0;
      carSprungGroup.rotation.set(0, 0, 0);
    }
    applyTheme();
    if (!silent) showToast('Dans Modu kapatıldı', 1300);
  }
}

if (danceAudio) {
  danceAudio.addEventListener('error', () => {
    if (!danceAudioWarned) {
      danceAudioWarned = true;
      console.warn('Dans Modu ses dosyası bulunamadı veya okunamadı: assets/sounds/efekt_5.mp3');
    }
  });
}

btnDoors.addEventListener('click', () => {
  if (danceMode) setDanceMode(false, true);
  if (!doorPivots.length) { showToast('Bu modelde hareketli kapı düğümü bulunamadı.'); return; }
  doorsOpen = !doorsOpen; btnDoors.classList.toggle('active', doorsOpen);
});

btnTrunk.addEventListener('click', () => {
  if (danceMode) setDanceMode(false, true);
  if (!trunkPivot) { showToast('Bu modelde hareketli bagaj düğümü bulunamadı.'); return; }
  trunkOpen = !trunkOpen; btnTrunk.classList.toggle('active', trunkOpen);
});

if (btnDance) {
  btnDance.addEventListener('click', () => {
    setDanceMode(!danceMode, false);
  });
}

btnTheme.addEventListener('click', () => {
  if (themeMode === 'auto') themeMode = 'dark';
  else if (themeMode === 'dark') themeMode = 'light';
  else themeMode = 'auto';
  writeUiPref('theme_mode', themeMode);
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

let fpIdleTimer = null, fpDuckTimer = null;
let fpSavedVol = parseFloat(fpVolume.value);
fpVideo.volume = fpSavedVol;

function showFpError(msg) { fpErrorEl.textContent = msg; fpErrorEl.classList.remove('hidden'); }
function hideFpError() { fpErrorEl.classList.add('hidden'); }

function setFireplaceFullscreen(enable) {
  if (enable) { if (activeTab !== 'fireplace') return; fpOverlay.classList.add('is-idle'); document.body.classList.add('zen-mode'); btnFpZen.classList.add('active'); }
  else { fpOverlay.classList.remove('is-idle'); document.body.classList.remove('zen-mode'); btnFpZen.classList.remove('active'); }
}

function resetFpIdle() {
  setFireplaceFullscreen(false);
  clearTimeout(fpIdleTimer);
  if (activeTab !== 'fireplace') return;
  fpIdleTimer = setTimeout(() => { if (activeTab === 'fireplace' && !fpVideo.paused) setFireplaceFullscreen(true); }, FP_IDLE_MS);
}

fpVideo.addEventListener('playing', () => {
  hideFpError(); btnFpPlay.textContent = 'Duraklat'; btnFpPlay.classList.add('active');
  if (activeTab === 'fireplace' && !document.body.classList.contains('zen-mode')) resetFpIdle();
});

fpVideo.addEventListener('error', () => {
  const code = fpVideo.error ? fpVideo.error.code : '?';
  showFpError(`Şömine açılamadı (Kod ${code})`);
});

let playbackId = 0, duckUntil = 0;
function playFireplaceFromGesture() {
  const id = ++playbackId;
  const current = () => id === playbackId && activeTab === 'fireplace' && !document.hidden && !hostRenderPaused;
  if (!current()) return;
  resetFpIdle(); hideFpError();
  if (fpVideo.error || fpVideo.readyState === 0) { fpVideo.src = VIDEO_URL; fpVideo.load(); }
  fpVideo.play().then(() => { if (!current()) return; btnFpPlay.textContent = 'Duraklat'; btnFpPlay.classList.add('active'); }).catch(() => {
    if (!current()) return;
    fpVideo.muted = true; btnFpMute.textContent = 'Sesi Aç'; btnFpMute.classList.add('active');
    fpVideo.play().then(() => current() && showToast('Ses için "Sesi Aç" butonuna dokun.', 2400)).catch(() => current() && showFpError('Video başlatılamadı'));
  });
}

function pauseFireplace() {
  playbackId++;
  clearTimeout(fpIdleTimer);
  if (!fpVideo.paused) fpVideo.pause();
  btnFpPlay.textContent = 'Oynat';
  btnFpPlay.classList.remove('active');
}

function duckFireplace(durationMs) {
  if (fpVideo.paused || fpVideo.muted) return;
  if (fpDuckTimer === null) fpSavedVol = fpVideo.volume;
  fpVideo.volume = fpSavedVol * 0.22;
  duckUntil = Math.max(duckUntil, performance.now() + durationMs);
  clearTimeout(fpDuckTimer);
  fpDuckTimer = setTimeout(() => { fpVideo.volume = fpSavedVol; fpDuckTimer = null; }, duckUntil - performance.now());
}

btnFpPlay.addEventListener('click', (e) => { e.stopPropagation(); if (fpVideo.paused) playFireplaceFromGesture(); else { pauseFireplace(); resetFpIdle(); } });
btnFpMute.addEventListener('click', (e) => { e.stopPropagation(); fpVideo.muted = !fpVideo.muted; btnFpMute.textContent = fpVideo.muted ? 'Sesi Aç' : 'Sesi Kapat'; btnFpMute.classList.toggle('active', fpVideo.muted); resetFpIdle(); });
fpVolume.addEventListener('pointerdown', (e) => { e.stopPropagation(); resetFpIdle(); });
fpVolume.addEventListener('touchstart', (e) => { e.stopPropagation(); resetFpIdle(); }, { passive: true });
fpVolume.addEventListener('input', () => {
  const val = parseFloat(fpVolume.value); fpSavedVol = val; fpVideo.volume = fpDuckTimer === null ? val : val * 0.22;
  if (val > 0 && fpVideo.muted) { fpVideo.muted = false; btnFpMute.textContent = 'Sesi Kapat'; btnFpMute.classList.remove('active'); }
  resetFpIdle();
});
btnFpZen.addEventListener('click', (e) => { e.stopPropagation(); clearTimeout(fpIdleTimer); if (!document.body.classList.contains('zen-mode')) setFireplaceFullscreen(true); else resetFpIdle(); });
views.fireplace.addEventListener('click', () => resetFpIdle());

/* =========================
   4. OSURUK MODU (WEB AUDIO)
========================= */
let audioCtx = null;
const soundBuffers = [];
let soundsLoading = null;
let selectedDelaySec = 0, selectedSoundIdx = -1;
let countdownInterval = null, countdownTarget = null;

const fartStatus = document.getElementById('fart-status');
const btnFartCancel = document.getElementById('btn-fart-cancel');
const globalTimer = document.getElementById('global-timer');
const globalTimerText = document.getElementById('global-timer-text');

async function ensureAudioReady() {
  if (!audioCtx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) { fartStatus.textContent = 'Tarayıcı Web Audio API desteklemiyor.'; return false; }
    audioCtx = new AudioCtx();
  }
  if (audioCtx.state === 'suspended') await audioCtx.resume().catch(() => {});
  if (soundBuffers.filter(Boolean).length < SOUND_URLS.length && !soundsLoading) {
    fartStatus.textContent = 'Ses efektleri yükleniyor...';
    soundsLoading = Promise.allSettled(SOUND_URLS.map(async (url, i) => {
      if (soundBuffers[i]) return soundBuffers[i];
      const res = await fetch(url);
      if (!res.ok) throw new Error(url + ' (' + res.status + ')');
      return audioCtx.decodeAudioData(await res.arrayBuffer());
    })).then((buffers) => {
      buffers.forEach((result, i) => {
        if (result.status === 'fulfilled') soundBuffers[i] = result.value;
        else console.warn(SOUND_URLS[i], result.reason);
      });
      const count = soundBuffers.filter(Boolean).length;
      const stereo = audioCtx.destination.maxChannelCount !== 4;
      fartStatus.textContent = count ? count + ' efekt hazır.' +
        (stereo ? ' Arka koltuklar stereo simülasyonla çalar.' : ' Bir koltuğa dokun.') : 'Ses efektleri yüklenemedi.';
    }).catch((error) => {
      console.error('Ses yükleme hatası:', error);
      fartStatus.textContent = 'Ses efektleri yüklenemedi.';
    }).finally(() => { soundsLoading = null; });
  }
  if (soundsLoading) await soundsLoading;
  return soundBuffers.some(Boolean);
}

function animateSeat(seatKey) {
  const el = document.querySelector(`.seat-zone[data-seat="${seatKey}"]`);
  if (!el) return;
  el.classList.remove('firing'); void el.getBoundingClientRect(); el.classList.add('firing');
  setTimeout(() => el.classList.remove('firing'), 800);
}

async function fireSeatSound(seatKey) {
  const ready = await ensureAudioReady();
  if (!ready || !audioCtx) { fartStatus.textContent = 'Ses efektleri yüklenemedi.'; return; }
  const meta = SEAT_META[seatKey] || SEAT_META.FL;
  const available = SOUND_URLS.map((_, i) => i).filter(i => soundBuffers[i]);
  const idx = selectedSoundIdx >= 0 ? selectedSoundIdx : available[Math.floor(Math.random() * available.length)];
  const buffer = soundBuffers[idx];
  if (!buffer) { fartStatus.textContent = 'Seçilen efekt yüklenemedi.'; return; }
  const src = audioCtx.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = 0.86 + Math.random() * 0.28;
  const spatial = connectSeatAudio(audioCtx, src, seatKey);
  src.onended = spatial.disconnect;
  duckFireplace(Math.max(1800, (buffer.duration / src.playbackRate.value) * 1000 + 400));
  src.start();
  animateSeat(seatKey);
  if (navigator.vibrate) navigator.vibrate(40);
  fartStatus.textContent = `${meta.label} — Efekt ${idx + 1} çalındı.`;
  if (activeTab !== 'fart') showToast(`${meta.label} — Efekt ${idx + 1}`, 1800);
}

function clearCountdown() {
  if (countdownInterval !== null) { clearInterval(countdownInterval); countdownInterval = null; }
  countdownTarget = null;
  globalTimer.classList.add('hidden');
  btnFartCancel.classList.add('hidden');
}

function scheduleOrPlay(seatKey) {
  ensureAudioReady();
  clearCountdown();
  if (selectedDelaySec <= 0) { fireSeatSound(seatKey); return; }
  const meta = SEAT_META[seatKey];
  countdownTarget = Date.now() + selectedDelaySec * 1000;
  btnFartCancel.classList.remove('hidden');
  globalTimer.classList.remove('hidden');
  const tick = () => {
    const leftMs = countdownTarget - Date.now();
    if (leftMs <= 0) { clearCountdown(); fireSeatSound(seatKey); return; }
    const leftSec = Math.ceil(leftMs / 1000);
    globalTimerText.textContent = `${meta.label}: ${leftSec} sn`;
    fartStatus.textContent = `${meta.label} için geri sayım: ${leftSec} sn`;
  };
  tick();
  countdownInterval = setInterval(tick, 250);
}

document.querySelectorAll('.seat-zone').forEach((zone) => zone.addEventListener('click', () => scheduleOrPlay(zone.dataset.seat)));
document.querySelectorAll('#delay-group .seg-btn').forEach((btn) => btn.addEventListener('click', () => {
  selectedDelaySec = parseInt(btn.dataset.delay, 10) || 0;
  document.querySelectorAll('#delay-group .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
}));
document.querySelectorAll('#sound-group .seg-btn').forEach((btn) => btn.addEventListener('click', () => {
  selectedSoundIdx = parseInt(btn.dataset.sound, 10);
  document.querySelectorAll('#sound-group .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
}));
document.getElementById('btn-fart-random').addEventListener('click', () => {
  const keys = Object.keys(SEAT_META);
  scheduleOrPlay(keys[Math.floor(Math.random() * keys.length)]);
});
const cancelHandler = () => { clearCountdown(); fartStatus.textContent = 'Sayaç iptal edildi.'; };
btnFartCancel.addEventListener('click', cancelHandler);
document.getElementById('btn-global-cancel').addEventListener('click', cancelHandler);

initCarScene();
