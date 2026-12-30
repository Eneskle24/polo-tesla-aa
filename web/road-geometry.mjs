const nodeKey = (e, n) => Math.round(e / 0.7) + ',' + Math.round(n / 0.7);

export async function prepareRoadTile(ways, lat, lon, isCurrent, yieldFrame = () => new Promise((resolve) => setTimeout(resolve, 0))) {
  const cosLat = Math.max(0.2, Math.cos(lat * Math.PI / 180));
  const project = (latitude, longitude) => ({
    e: (longitude - lon) * 111320 * cosLat,
    n: (latitude - lat) * 111320
  });
  const nodeWayCounts = new Map();
  const rawWaysConverted = [];
  let sliceStart = performance.now();
  for (let w = 0; w < ways.length; w++) {
    if (!isCurrent()) return null;
    const way = ways[w];
    if (way?.h && !/^(?:(?:motorway|trunk|primary|secondary|tertiary)(?:_link)?|residential|unclassified|living_street|service)$/.test(way.h)) continue;
    if (!Array.isArray(way?.p) || way.p.length < 2) continue;
    const rawPts = new Array(way.p.length);
    const seen = new Set();
    for (let i = 0; i < way.p.length; i++) {
      const [latitude, longitude] = way.p[i];
      const { e, n } = project(latitude, longitude);
      rawPts[i] = { e, n };
      const key = nodeKey(e, n);
      if (!seen.has(key)) {
        seen.add(key);
        nodeWayCounts.set(key, (nodeWayCounts.get(key) || 0) + 1);
      }
    }
    rawWaysConverted.push({ way, rawPts, wOrder: w });
    if (performance.now() - sliceStart >= 4) {
      await yieldFrame();
      sliceStart = performance.now();
    }
  }
  if (!isCurrent()) return null;
  const isPinnedNode = point => nodeWayCounts.get(nodeKey(point.e, point.n)) >= 2;
  // Allow through connections, but not dead-end driveways to individual buildings.
  const roads = rawWaysConverted.filter(({way, rawPts}) => !way.driveway ||
    (isPinnedNode(rawPts[0]) && isPinnedNode(rawPts.at(-1))));
  return { project, rawWaysConverted: roads, isPinnedNode };
}

// Follow unambiguous end-to-end chains without merging road IDs or lane attributes.
export function roadChains(roads) {
  const ends = new Map(), visited = new Set(), chains = [];
  const key = p => nodeKey(p.e, p.n);
  for (const road of roads) {
    for (const p of [road.wayPts[0], road.wayPts.at(-1)]) {
      const id = key(p);
      if (!ends.has(id)) ends.set(id, []);
      ends.get(id).push(road);
    }
  }
  for (const open of [true, false]) {
    for (const seed of roads) {
      if (visited.has(seed)) continue;
      const a = key(seed.wayPts[0]), b = key(seed.wayPts.at(-1));
      if (open && ends.get(a).length === 2 && ends.get(b).length === 2) continue;
      const start = ends.get(a).length !== 2 ? a : b;
      const parts = [];
      let id = start, road = seed;
      while (road && !visited.has(road)) {
        visited.add(road);
        const reversed = key(road.wayPts[0]) !== id;
        parts.push({ road, reversed });
        id = key(reversed ? road.wayPts[0] : road.wayPts.at(-1));
        const next = ends.get(id);
        road = next.length === 2 ? next.find(item => !visited.has(item)) : null;
      }
      chains.push({ parts, closed: id === start });
    }
  }
  return chains;
}

const ROAD_INDEX_CELL_M = 40;

export function roadCell(value) {
  return Math.floor(value / ROAD_INDEX_CELL_M);
}

export function addRoadCell(index, x, z, value) {
  const key = x + ',' + z;
  let cell = index.get(key);
  if (!cell) {
    cell = [];
    index.set(key, cell);
  }
  cell.push(value);
}

export function indexRoadGeometry(osmSegments, osmWays, osmSegmentCells, osmExitCells, gapM, matchRadiusM) {
  for (const segment of osmSegments) {
    const margin = Math.max(segment.halfW + 24, matchRadiusM);
    const minE = roadCell(Math.min(segment.e0, segment.e1) - margin);
    const maxE = roadCell(Math.max(segment.e0, segment.e1) + margin);
    const minN = roadCell(Math.min(segment.n0, segment.n1) - margin);
    const maxN = roadCell(Math.max(segment.n0, segment.n1) + margin);
    for (let x = minE; x <= maxE; x++) {
      for (let z = minN; z <= maxN; z++) addRoadCell(osmSegmentCells, x, z, segment);
    }
  }

  for (const way of osmWays) {
    if (!way.segs.length) continue;
    for (let i = 0; i <= way.segs.length; i++) {
      if (i === way.segs.length && way.isClosedLoop) continue;
      const before = way.segs[i - 1] || (way.isClosedLoop ? way.segs.at(-1) : null);
      const after = way.segs[i];
      if (i && after && !after.junction) continue;
      for (const sign of [1, -1]) {
        if (way.oneway && way.oneway !== sign) continue;
        const segment = sign === 1 ? after : before;
        if (!segment) continue;
        const e = sign === 1 ? segment.e0 : segment.e1;
        const n = sign === 1 ? segment.n0 : segment.n1;
        const distance = (segment.cumStart || 0) + (sign < 0 ? segment.len : 0);
        const exit = { way, sign, e, n, distance, segment };
        for (let x = roadCell(e - gapM); x <= roadCell(e + gapM); x++) {
          for (let z = roadCell(n - gapM); z <= roadCell(n + gapM); z++) {
            addRoadCell(osmExitCells, x, z, exit);
          }
        }
      }
    }
  }
}

// Offsets in this layout are positive to the right of the mapped way direction.
// Intersect a line with the other road's surface in its local coordinates.
export function roadPaintOverlap(e0,n0,e1,n1,road,padding,sidePadding=0) {
  const de = e0-road.e0, dn = n0-road.n0;
  const stepE = e1-e0, stepN = n1-n0;
  const along = de*road.ux + dn*road.uz;
  const across = de*road.uz - dn*road.ux;
  const alongStep = stepE*road.ux + stepN*road.uz;
  const acrossStep = stepE*road.uz - stepN*road.ux;
  let start = 0, end = 1;
  const clip = (position, delta, min, max) => {
    if (Math.abs(delta) < 1e-7) return position >= min && position <= max;
    const a = (min-position)/delta, b = (max-position)/delta;
    start = Math.max(start, Math.min(a,b));
    end = Math.min(end, Math.max(a,b));
    return end > start;
  };
  const width = road.halfW + padding + sidePadding;
  return clip(along,alongStep,-padding,road.len + padding) &&
    clip(across,acrossStep,-width,width) ? [start,end] : null;
}

export function parseRoadSpeed(value) {
  const text = String(value ?? '').trim().toLowerCase();
  if (text === 'tr:urban') return 50;
  const match = /^(\d{1,3})\s*(km\/h|kmh|kph|mph)?$/.exec(text);
  if (!match) return 0;
  const speed = Math.round(Number(match[1]) * (match[2] === 'mph' ? 1.609344 : 1));
  return speed >= 5 && speed <= 160 ? speed : 0;
}

export function estimatedRoadSpeed(highway) {
  if (/^(motorway|trunk)$/.test(highway)) return 90;
  if (highway === 'service' || highway === 'living_street') return 20;
  if (highway === 'residential' || highway === 'unclassified' || highway?.endsWith('_link')) return 30;
  return 50;
}

export function laneLayout(halfWidth, lanes, oneway, forwardLanes = 0) {
  const width = 2 * halfWidth / lanes;
  const forward = oneway ? lanes : Math.min(lanes - 1, forwardLanes || Math.ceil(lanes / 2));
  const divide = oneway || lanes === 1 ? null : halfWidth - forward * width;
  return { width, forward, divide };
}

export function rightLaneCenter(seg) {
  return seg.halfW * (1 - 1 / seg.lanes);
}

export function laneCenters(seg, sign) {
  const { halfW, lanes, oneway } = seg;
  const layout = laneLayout(halfW, lanes, oneway, seg.forwardLanes);
  if (lanes === 1) return [0];
  const count = oneway ? lanes : sign > 0 ? layout.forward : lanes - layout.forward;
  const first = oneway ? -halfW : sign * layout.divide;
  return Array.from({length:count}, (_, i) => first + (i + 0.5) * layout.width);
}

// Round the junction of adjacent line segments in a bounded window without adding mesh vertices.
export function sampleDrivingCurve(pose, before, after, offset, lateral = 0) {
  const { e, n, ux, uz, len } = pose;
  const result = { e:e + ux*offset + uz*lateral, n:n + uz*offset - ux*lateral, ux, uz };
  const atStart = offset < len / 2;
  const next = atStart ? pose : after;
  const prev = atStart ? before : pose;
  if (!prev || !next) return result;
  const along = atStart ? offset : offset - len;
  const cut = Math.min(3.8, prev.len * 0.44, next.len * 0.44);
  if (Math.abs(along) >= cut) return result;
  const dot = prev.ux * next.ux + prev.uz * next.uz;
  if (dot < -0.65 || dot > 0.9999) return result;
  const t = (along + cut) / (2 * cut);
  const vertexE = atStart ? e : e + ux*len;
  const vertexN = atStart ? n : n + uz*len;
  const turn = prev.uz * next.ux - prev.ux * next.uz;
  // The lane tangent meets the same corner as the offset road ribbon.
  const tangentShift = lateral * turn / (1 + dot);
  const trim = Math.max(0.05, cut - Math.min(cut * 0.85, tangentShift));
  // Blend between the offset endpoints explicitly. This keeps even tight inside curves continuous.
  const aheadE = vertexE + next.uz*lateral + next.ux*cut;
  const aheadN = vertexN - next.ux*lateral + next.uz*cut;
  const startE = vertexE + prev.uz*lateral - prev.ux*cut;
  const startN = vertexN - prev.ux*lateral - prev.uz*cut;
  const u = 1 - t;
  const handle = trim * 0.67;
  const dx = aheadE - startE, dz = aheadN - startN;
  result.e = startE + t*t*(3-2*t)*dx + 3*u*t*handle*(u*prev.ux - t*next.ux);
  result.n = startN + t*t*(3-2*t)*dz + 3*u*t*handle*(u*prev.uz - t*next.uz);
  result.ux = 2*u*t*dx + handle*(u*(1-3*t)*prev.ux + t*(3*t-2)*next.ux);
  result.uz = 2*u*t*dz + handle*(u*(1-3*t)*prev.uz + t*(3*t-2)*next.uz);
  const length = Math.hypot(result.ux,result.uz);
  if (length > 1e-6) { result.ux /= length; result.uz /= length; }
  else { result.ux = ux; result.uz = uz; }
  return result;
}

export function dampHeading(current, target, dt, rate = 18) {
  const delta = ((target - current + 540) % 360) - 180;
  return (current + delta * (1 - Math.exp(-rate * dt)) + 360) % 360;
}

const normalizeDeg = (angle) => ((angle % 360) + 360) % 360;
const shortestAngleDiffDeg = (angle, reference) => (angle - reference + 540) % 360 - 180;

export function findRoadMatch(segments, e, n, refHeadingDeg, useHeading, isMoving, lock,
  osmMatchedWayIdx, osmMatchedTravelSign, matchRadiusM) {
  if (!segments?.length) return null;
  let best = null;
  let bestScore = Infinity;
  for (const seg of segments) {
    if (lock && seg.wayIdx !== lock.wayIdx) continue;
    const tRaw = ((e - seg.e0) * seg.ux + (n - seg.n0) * seg.uz) / seg.len;
    const t = Math.max(0, Math.min(1, tRaw));
    const projE = seg.e0 + t * seg.len * seg.ux;
    const projN = seg.n0 + t * seg.len * seg.uz;
    const dist = Math.hypot(e - projE, n - projN);
    if (dist > Math.max(seg.halfW + 24.0, matchRadiusM)) continue;

    let travelSign = 1;
    let travelBearingDeg = seg.bearingDeg;
    if (seg.oneway === -1 || lock?.sign === -1) {
      travelSign = -1;
      travelBearingDeg = normalizeDeg(seg.bearingDeg + 180);
    } else if (seg.oneway === 0 && !lock) {
      if (useHeading) {
        const revBearing = normalizeDeg(seg.bearingDeg + 180);
        const dFwd = Math.abs(shortestAngleDiffDeg(refHeadingDeg, seg.bearingDeg));
        const dRev = Math.abs(shortestAngleDiffDeg(refHeadingDeg, revBearing));
        if (dRev < dFwd) {
          travelSign = -1;
          travelBearingDeg = revBearing;
        }
      } else if (seg.wayIdx === osmMatchedWayIdx) {
        travelSign = osmMatchedTravelSign;
        travelBearingDeg = travelSign === 1 ? seg.bearingDeg : normalizeDeg(seg.bearingDeg + 180);
      }
    }

    let headingPenalty = 0;
    if (useHeading) {
      const angDiff = Math.abs(shortestAngleDiffDeg(refHeadingDeg, travelBearingDeg));
      headingPenalty = (angDiff / 45.0) * (isMoving ? 5.5 : 2.5);
      if (!lock && isMoving && angDiff > 65) {
        if (angDiff > 100 || dist > Math.min(3, seg.halfW)) continue;
        headingPenalty += 5;
      }
      if (seg.oneway !== 0 && angDiff > 105) headingPenalty += 12.0;
    }

    // Keep campus connectors eligible without pulling through traffic off a main road.
    const localRoad = seg.hw === 'service' || seg.hw === 'living_street';
    const typePenalty = localRoad ? 3.5 : seg.halfW < 2.6 ? 2 : 0;
    const sameWayBonus = seg.wayIdx === osmMatchedWayIdx ? -3.2 : 0;
    const score = dist + headingPenalty + typePenalty + sameWayBonus;

    if (score < bestScore) {
      bestScore = score;
      const fwdE = seg.ux * travelSign;
      const fwdN = seg.uz * travelSign;
      const rgtE = fwdN;
      const rgtN = -fwdE;
      best = {
        seg,
        t,
        projE,
        projN,
        dist,
        travelSign,
        travelBearingDeg,
        fwdE,
        fwdN,
        rgtE,
        rgtN,
        rawLatOffset: (e - projE) * rgtE + (n - projN) * rgtN
      };
    }
  }

  return best;
}

