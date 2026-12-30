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
  return { project, rawWaysConverted, isPinnedNode: (point) => (nodeWayCounts.get(nodeKey(point.e, point.n)) || 0) >= 2 };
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
    if (way.isClosedLoop || !way.segs.length) continue;
    for (const sign of [1, -1]) {
      if (way.oneway && way.oneway !== sign) continue;
      const segment = sign === 1 ? way.segs[0] : way.segs[way.segs.length - 1];
      const e = sign === 1 ? segment.e0 : segment.e1;
      const n = sign === 1 ? segment.n0 : segment.n1;
      const exit = { way, sign, e, n };
      for (let x = roadCell(e - gapM); x <= roadCell(e + gapM); x++) {
        for (let z = roadCell(n - gapM); z <= roadCell(n + gapM); z++) {
          addRoadCell(osmExitCells, x, z, exit);
        }
      }
    }
  }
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
      if (!lock && isMoving && angDiff > 65) continue;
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

