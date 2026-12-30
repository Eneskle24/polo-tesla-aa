import { sampleDrivingCurve } from './road-geometry.mjs';

const METERS_PER_DEGREE = 111320;
const OFF_ROUTE_M = 70;
const ARRIVAL_M = 25;

function angleDifference(a, b) {
  return ((a - b + 540) % 360) - 180;
}

function nearestProjection(segments, point, start, end, heading = null, expected = null, bounds = null) {
  let winner = null;
  for (let i = start; i < end; i++) {
    const s = segments[i];
    if (bounds && s.start > bounds[1]) break;
    const minT = bounds ? Math.max(0, (bounds[0] - s.start) / s.length) : 0;
    const maxT = bounds ? Math.min(1, (bounds[1] - s.start) / s.length) : 1;
    if (minT > maxT) continue;
    const dot = (point.e - s.e) * s.ue + (point.n - s.n) * s.un;
    const t = Math.max(minT, Math.min(maxT, dot / s.length));
    const meters = s.start + t * s.length;
    const distance = Math.hypot(point.e - s.e - t * s.length * s.ue, point.n - s.n - t * s.length * s.un);
    const headingPenalty = heading === null ? 0 : Math.abs(angleDifference(heading, s.heading)) / 12;
    const continuityPenalty = expected === null ? 0 : Math.abs(meters - expected) * 0.04;
    const score = distance + headingPenalty + continuityPenalty;
    if (!winner || score < winner.score) winner = { index: i, meters, distance, score };
  }
  return winner;
}

export function createRouteTracker(route) {
  const origin = route.pts.find((p) => p?.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]));
  if (!origin) return null;
  const metersPerLon = METERS_PER_DEGREE * Math.max(0.2, Math.cos(origin[0] * Math.PI / 180));
  const project = (lat, lon) => ({ e: (lon - origin[1]) * metersPerLon, n: (lat - origin[0]) * METERS_PER_DEGREE });
  const points = route.pts.filter((p) => p?.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]))
    .map(([lat, lon]) => project(lat, lon));
  const segments = [];
  const distances = new Float64Array(points.length);
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const de = b.e - a.e, dn = b.n - a.n;
    const size = Math.hypot(de, dn);
    distances[i] = length;
    if (size < 0.05) continue;
    segments.push({ ...a, start: length, length: size, len: size, ux: de / size, uz: dn / size, ue: de / size, un: dn / size,
      heading: (Math.atan2(de, dn) * 180 / Math.PI + 360) % 360 });
    length += size;
    distances[i] = length;
  }
  if (!segments.length) return null;

  const maneuvers = [];
  let legMeters = 0, index = 0, previous = 0;
  const scale = route.distM > 0 ? length / route.distM : 1;
  for (const step of route.steps || []) {
    const expected = Math.min(length, legMeters * scale);
    legMeters += Math.max(0, Number(step.d) || 0);
    if (!Number.isFinite(step.lat) || !Number.isFinite(step.lon)) continue;
    const point = project(step.lat, step.lon);
    const bounds = route.distM > 0 ? [Math.max(previous, expected - 80), Math.min(length, expected + 80)] : [previous, length];
    let match = nearestProjection(segments, point, index, segments.length, null, expected, bounds);
    if (!match || match.distance > 35) {
      match = nearestProjection(segments, point, index, segments.length, null, expected, [previous, length]);
    }
    if (!match) continue;
    index = match.index;
    previous = match.meters;
    if (step.t !== 'depart') maneuvers.push({ step, meters: step.t === 'arrive' ? length : previous });
  }

  const destination = points.at(-1);
  let current = null, maneuverIndex = 0, latestFix = -Infinity, offRouteFixes = 0, result = null;

  return {
    length,
    progressMeters: () => current?.meters || 0,
    sample(distance, lateral = 0) {
      const d = Math.max(0, Math.min(distance, length));
      let lo = 0, hi = segments.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >>> 1;
        if (segments[mid].start <= d) lo = mid;
        else hi = mid - 1;
      }
      const seg = segments[lo];
      const offset = d - seg.start;
      const pose = sampleDrivingCurve(seg, segments[lo - 1], segments[lo + 1], offset, lateral);
      return { lat: origin[0] + pose.n / METERS_PER_DEGREE,
        lon: origin[1] + pose.e / metersPerLon,
        heading: (Math.atan2(pose.ux, pose.uz) * 180 / Math.PI + 360) % 360 };
    },
    visibleRange() {
      const meters = current?.meters || 0;
      let first = 0, last = points.length - 1;
      while (first < last) {
        const mid = (first + last) >>> 1;
        if (distances[mid] < meters - 150) first = mid + 1;
        else last = mid;
      }
      first = Math.max(0, first - 1);
      last = first;
      while (last < points.length - 1 && distances[last] < meters + 650) last++;
      return { first, last, from: distances[first] / length, to: distances[last] / length,
        refresh: (distances[last] - 300) / length };
    },
    update(fix, heading) {
      if (fix.timestamp <= latestFix) return result;
      const dt = Number.isFinite(latestFix) ? Math.max(0, (fix.timestamp - latestFix) / 1000) : 0;
      if (dt > 5 || fix.relocated) {
        current = null;
        maneuverIndex = offRouteFixes = 0;
      }
      latestFix = fix.timestamp;
      const point = project(fix.lat, fix.lon);
      const allowance = Math.max(45, (fix.speedKmh || 0) / 3.6 * dt + 30);
      const bounds = current ? [Math.max(0, current.meters - 18), Math.min(length, current.meters + allowance)] : null;
      let start = current ? current.index : 0, end = segments.length;
      if (bounds) {
        while (start > 0 && segments[start - 1].start + segments[start - 1].length >= bounds[0]) start--;
        end = current.index + 1;
        while (end < segments.length && segments[end].start <= bounds[1]) end++;
      }
      const match = nearestProjection(segments, point, start, end, heading, current?.meters ?? null, bounds);
      if (!match) return result;
      const threshold = Math.max(OFF_ROUTE_M, (fix.accuracy || 0) * 2.5);
      offRouteFixes = match.distance > threshold ? offRouteFixes + 1 : 0;
      if (match.distance <= threshold && (!current || match.meters >= current.meters)) current = match;
      const traveled = current?.meters || 0;
      while (maneuverIndex < maneuvers.length - 1 && maneuvers[maneuverIndex].meters + 8 < traveled) maneuverIndex++;
      const next = maneuvers[maneuverIndex];
      const remDistM = length - traveled;
      result = {
        fraction: traveled / length,
        step: next?.step,
        distToStep: Math.max(0, (next?.meters ?? length) - traveled),
        remDistM,
        remDurS: Math.max(0, route.durS || 0) * remDistM / length,
        deviationM: match.distance,
        offRoute: offRouteFixes >= 3,
        arrived: Boolean(current && remDistM < ARRIVAL_M &&
          Math.hypot(point.e - destination.e, point.n - destination.n) < ARRIVAL_M && match.distance < ARRIVAL_M)
      };
      return result;
    }
  };
}
