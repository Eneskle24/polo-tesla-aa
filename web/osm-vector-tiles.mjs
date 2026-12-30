import { VectorTile, classifyRings } from '@mapbox/vector-tile';
import Pbf from 'pbf';
import { parseRoadSpeed } from './road-geometry.mjs';

const TILE_ROOT = 'https://tiles.openfreemap.org/planet';
const ROAD_RADIUS = 400;
const BUILDING_RADIUS = 230;
const roadClasses = {
  motorway: 'motorway', trunk: 'trunk', primary: 'primary', secondary: 'secondary',
  tertiary: 'tertiary', minor: 'residential', service: 'service'
};
const excludedSubtypes = /^(parking_aisle|drive-through|emergency_access|track|path|pedestrian|footway|steps|cycleway)$/;
let index;
const cache = new Map();

function tilePoint(lat, lon, zoom) {
  const n = 2 ** zoom;
  const r = Math.max(-85.05, Math.min(85.05, lat)) * Math.PI / 180;
  return [(lon + 180) / 360 * n, (1 - Math.asinh(Math.tan(r)) / Math.PI) * n / 2];
}

function gpsPoint(tile, point, extent) {
  const n = 2 ** tile.z;
  const x = (tile.x + point.x / extent) / n;
  const y = (tile.y + point.y / extent) / n;
  return [Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180 / Math.PI, x * 360 - 180]
    .map((v) => Math.round(v * 1e6) / 1e6);
}

function bounds(lat, lon, meters) {
  const dlat = meters / 111320;
  const dlon = dlat / Math.max(0.09, Math.cos(lat * Math.PI / 180));
  return [lat - dlat, lon - dlon, lat + dlat, lon + dlon];
}

function intersects(points, box) {
  let south = Infinity, west = Infinity, north = -Infinity, east = -Infinity;
  for (const [lat, lon] of points) {
    south = Math.min(south, lat);
    west = Math.min(west, lon);
    north = Math.max(north, lat);
    east = Math.max(east, lon);
  }
  return north >= box[0] && east >= box[1] && south <= box[2] && west <= box[3];
}

function exteriorRings(geometry) {
  let exteriorSign = 0;
  return geometry.filter((ring) => {
    let twiceArea = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      twiceArea += ring[j].x * ring[i].y - ring[i].x * ring[j].y;
    }
    if (ring.length < 4 || !twiceArea) return false;
    if (!exteriorSign) exteriorSign = Math.sign(twiceArea);
    return Math.sign(twiceArea) === exteriorSign;
  });
}

export function decodeRoadTiles(tiles, lat, lon) {
  const ways = [], blds = [], greens = [], water = [];
  const greenBounds = bounds(lat, lon, 280);
  const seenAreas = new Set();
  const seenRoads = new Set(), seenBuildings = new Set();
  const roadBounds = bounds(lat, lon, ROAD_RADIUS);
  const buildingBounds = bounds(lat, lon, BUILDING_RADIUS);
  for (const { tile, bytes } of tiles) {
    const model = new VectorTile(new Pbf(bytes));
    for (const name of ['landcover', 'landuse', 'park', 'water']) {
      const layer = model.layers[name];
      const isWater = name === 'water';
      const target = isWater ? water : greens;
      const limit = isWater ? 60 : 140;
      for (let i = 0; i < (layer?.length || 0) && target.length < limit; i++) {
        const feature = layer.feature(i);
        if (feature.type !== 3) continue;
        const kind = feature.properties.class;
        if (!isWater && name !== 'park' && !/^(park|forest|wood|grass|grassland|garden|meadow|scrub|pitch|recreation_ground|village_green|orchard|cemetery|allotments|nature_reserve|playground|golf_course)$/.test(kind)) continue;
        for (const polygon of classifyRings(feature.loadGeometry())) {
          if (target.length >= limit) break;
          const toGps = (ring) => ring.map((point) => gpsPoint(tile, point, feature.extent));
          const p = toGps(polygon[0]);
          if (!intersects(p, isWater ? roadBounds : greenBounds)) continue;
          const key = [isWater, p.length, p[0], p[1], p[p.length >> 1]].join('/');
          if (seenAreas.has(key)) continue;
          seenAreas.add(key);
          if (isWater) water.push([p, ...polygon.slice(1).map(toGps)]);
          else greens.push({ p, holes: polygon.slice(1).map(toGps), k: kind === 'wood' ? 'forest' : kind });
        }
      }
    }
    const transport = model.layers.transportation;
    for (let i = 0; i < (transport?.length || 0); i++) {
      const feature = transport.feature(i);
      const props = feature.properties;
      if (feature.type !== 2 || props.indoor === 1 || excludedSubtypes.test(props.service)
          || excludedSubtypes.test(props.subclass)) continue;
      const driveway = props.service === 'driveway' || props.subclass === 'driveway';
      if (driveway && /^(private|no)$/.test(props.access)) continue;
      const hw = props.subclass === 'living_street' ? 'living_street' : roadClasses[props.class];
      if (!hw) continue;
      for (const line of feature.loadGeometry()) {
        const p = line.map((point) => gpsPoint(tile, point, feature.extent));
        if (p.length < 2 || !intersects(p, roadBounds)) continue;
        const key = p.map((pair) => pair.join(',')).join(';');
        if (seenRoads.has(key)) continue;
        seenRoads.add(key);
        const ramp = Number(props.ramp) === 1 && /^(motorway|trunk|primary|secondary|tertiary)$/.test(hw);
        const br = props.brunnel === 'bridge' ? 1 : props.brunnel === 'tunnel' ? -1 : 0;
        const o = props.oneway === 'yes' ? 1 : Number(props.oneway) === -1 ? -1 : Number(props.oneway) === 1 ? 1 : 0;
        const roundabout = Number(props.roundabout) === 1 || props.junction === 'roundabout' || props.junction === 'circular';
        ways.push({ id: ways.length + 1, h: ramp ? hw + '_link' : hw, o: roundabout && props.oneway == null ? 1 : o, br, p,
          driveway, n: props.name || props['name:tr'] || '',
          l: /^[1-8]$/.test(props.lanes) ? Number(props.lanes) : 0,
          lf: Number(props['lanes:forward']) || 0,
          lb: Number(props['lanes:backward']) || 0,
          ms: parseRoadSpeed(props.maxspeed),
          tl: props['turn:lanes'] || '',
          ...(roundabout ? { jb: 1 } : {}) });
      }
    }
    const buildings = model.layers.building;
    for (let i = 0; i < (buildings?.length || 0); i++) {
      const feature = buildings.feature(i);
      if (feature.type !== 3 || Number(feature.properties.hide_3d) === 1) continue;
      for (const ring of exteriorRings(feature.loadGeometry())) {
        const p = ring.map((point) => gpsPoint(tile, point, feature.extent));
        if (!intersects(p, buildingBounds)) continue;
        const key = p.map((pair) => pair.join(',')).join(';');
        if (seenBuildings.has(key)) continue;
        seenBuildings.add(key);
        const height = Number(feature.properties.render_height);
        blds.push({ id: blds.length + 1, p, ...(height > 0 ? { h: height } : {}) });
      }
    }
  }
  return { source: 'openfreemap', lat, lon, ways, blds, greens, water };
}

async function checkedFetch(url, signal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error('OSM tile HTTP ' + response.status);
  return response;
}

export async function fetchOsmVectorTile(lat, lon, signal) {
  if (!index || Date.now() - index.loaded > 60 * 60 * 1000) {
    const data = await (await checkedFetch(TILE_ROOT, signal)).json();
    const template = data.tiles?.[0];
    if (typeof template !== 'string' || !/^https:\/\/tiles\.openfreemap\.org\/planet\/[\w-]+\/\{z\}\/\{x\}\/\{y\}\.pbf$/.test(template)) {
      throw new Error('Unrecognized OSM tile URL');
    }
    index = { template, zoom: Math.min(14, data.maxzoom || 14), loaded: Date.now() };
  }
  const { template, zoom: z } = index;
  const [south, west, north, east] = bounds(lat, lon, ROAD_RADIUS);
  const [minX, minY] = tilePoint(north, west, z).map(Math.floor);
  const [maxX, maxY] = tilePoint(south, east, z).map(Math.floor);
  const jobs = [];
  const count = 2 ** z;
  for (let x = minX; x <= maxX; x++) {
    for (let y = minY; y <= maxY; y++) {
      if (y >= 0 && y < count) jobs.push({ z, x: ((x % count) + count) % count, y });
    }
  }
  const tiles = [];
  // Keep no more than four tile transfers active per preview.
  for (let i = 0; i < jobs.length; i += 4) {
    const batch = await Promise.allSettled(jobs.slice(i, i + 4).map(async (tile) => {
      const url = template.replace('{z}', z).replace('{x}', tile.x).replace('{y}', tile.y);
      let bytes = cache.get(url);
      if (!bytes) {
        bytes = new Uint8Array(await (await checkedFetch(url, signal)).arrayBuffer());
        cache.set(url, bytes);
        if (cache.size > 24) cache.delete(cache.keys().next().value);
      }
      return { tile, bytes };
    }));
    for (const result of batch) if (result.status === 'fulfilled') tiles.push(result.value);
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
  }
  const data = decodeRoadTiles(tiles, lat, lon);
  if (!data.ways.length) throw new Error('No mapped roads in this area');
  return data;
}
