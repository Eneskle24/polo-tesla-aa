export function autoGearTarget(gear, hasFix, speed) {
  if (!hasFix) return null;
  if (gear === 'park' && speed > 3) return 'drive';
  if (gear === 'drive' && speed <= 1.5) return 'park';
  return null;
}

export function exceedsSpeedLimit(speed, limit, hasFix) {
  return hasFix && Number.isFinite(limit) && limit > 0 && speed > limit;
}

export function classifyGpsFix(fix, previous, outlier, lastSpeedKmh, now, limits) {
  const { lat, lon, accuracy, timestamp, speedKmh } = fix;
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lon) || Math.abs(lon) > 180 ||
      !Number.isFinite(accuracy) || accuracy < 0 || accuracy > limits.accuracy ||
      !Number.isFinite(timestamp) || now - timestamp > limits.stale ||
      timestamp > now + 1000 || (previous && timestamp <= previous.timestamp)) return null;
  if (!previous) return { accepted: true };
  if (fix.mock === true && isGpsRelocation(fix, previous, 140)) {
    return { accepted: true, relocated: true };
  }

  const metersPerLon = 111320 * Math.cos(lat * Math.PI / 180);
  const east = (lon - previous.lon) * metersPerLon;
  const north = (lat - previous.lat) * 111320;
  const distance = Math.hypot(east, north);
  const elapsed = (timestamp - previous.timestamp) / 1000;
  const speed = Math.max((speedKmh || 0) / 3.6, lastSpeedKmh / 3.6);
  if (distance <= Math.min(140, speed * elapsed * 1.8 + Math.max(12, accuracy + previous.accuracy))) {
    return { accepted: true, east, north, distance };
  }
  if (outlier && timestamp <= outlier.timestamp) return null;
  const seconds = outlier ? (timestamp - outlier.timestamp) / 1000 : Infinity;
  const gap = outlier ? Math.hypot((lon - outlier.lon) * metersPerLon, (lat - outlier.lat) * 111320) : Infinity;
  const consistent = seconds <= 3 && gap <= Math.max(12, accuracy + outlier.accuracy) + speed * seconds;
  const candidate = { lat, lon, accuracy, timestamp, count: consistent ? outlier.count + 1 : 1 };
  const accepted = candidate.count >= 3;
  return { accepted, candidate, relocated: accepted };
}

export function isGpsRelocation(fix, previous, thresholdM) {
  if (!previous || !Number.isFinite(fix.lat) || !Number.isFinite(fix.lon) ||
      !Number.isFinite(previous.lat) || !Number.isFinite(previous.lon)) return false;
  const east = (fix.lon - previous.lon) * 111320 * Math.cos(fix.lat * Math.PI / 180);
  const north = (fix.lat - previous.lat) * 111320;
  return Math.hypot(east, north) > thresholdM;
}
