import assert from 'node:assert/strict';
import test from 'node:test';
import { createRouteTracker } from '../navigation.mjs';
import { classifyGpsFix } from '../gps.mjs';
import { findRoadMatch, indexRoadGeometry, prepareRoadTile, roadCell } from '../road-geometry.mjs';

const m = 111320;
const point = (e, n) => [n / m, e / m];
const fix = (e, n, timestamp) => ({ lat: n / m, lon: e / m, timestamp, accuracy: 5, speedKmh: 36 });

test('maneuvers advance by route distance and do not return on a nearby parallel segment', () => {
  const [turnLat, turnLon] = point(0, 100);
  const tracker = createRouteTracker({
    pts: [point(0, 0), point(0, 100), point(12, 100), point(12, 0)],
    distM: 212, durS: 40,
    steps: [{ lat: 0, lon: 0, t: 'depart', d: 100 },
      { lat: turnLat, lon: turnLon, t: 'turn', d: 112 },
      { lat: 0, lon: 12 / m, t: 'arrive', d: 0 }]
  });
  assert.equal(tracker.update(fix(0, 20, 1000), 0).step.t, 'turn');
  for (let i = 1; i <= 4; i++) tracker.update(fix(0, 20 + i * 20, 1000 + i * 2000), 0);
  tracker.update(fix(12, 100, 11000), 90);
  const next = tracker.update(fix(12, 80, 13000), 180);
  assert.equal(next.step.t, 'arrive');
  assert.ok(next.remDistM > 75 && next.remDistM < 85);
  assert.equal(tracker.update(fix(12, 79, 13000), 180), next);
  tracker.update(fix(12, 45, 16000), 180);
  assert.equal(tracker.update(fix(12, 5, 20000), 180).arrived, true);
});

test('deviation needs distinct fixes and cannot trigger arrival from far away', () => {
  const tracker = createRouteTracker({ pts: [point(0, 0), point(0, 140)], distM: 140, durS: 30 });
  tracker.update(fix(0, 5, 1000), 0);
  const off = fix(100, 15, 2000);
  assert.equal(tracker.update(off, 0).offRoute, false);
  assert.equal(tracker.update(off, 0).offRoute, false);
  assert.equal(tracker.update(fix(101, 18, 3000), 0).offRoute, false);
  const result = tracker.update(fix(105, 20, 4000), 0);
  assert.equal(result.offRoute, true);
  assert.equal(result.arrived, false);
});

test('GPS rejects duplicate, inaccurate and isolated jumping fixes', () => {
  const limits = { accuracy: 30, stale: 5000 };
  const start = fix(0, 0, 1000);
  assert.equal(classifyGpsFix(start, start, null, 36, 1000, limits), null);
  assert.equal(classifyGpsFix({ ...fix(1, 0, 2000), accuracy: 40 }, start, null, 36, 2000, limits), null);
  const jump = classifyGpsFix(fix(0, 500, 2000), start, null, 36, 2000, limits);
  assert.equal(jump.accepted, false);
  const repeated = classifyGpsFix(fix(0, 505, 3000), start, jump.candidate, 36, 3000, limits);
  assert.equal(repeated.accepted, false);
  assert.equal(classifyGpsFix(fix(0, 514, 4000), start, repeated.candidate, 36, 4000, limits).accepted, true);
});

test('staged road preparation keeps shared junctions and discards superseded tiles', async () => {
  const ways = [{ p: [point(0, 0), point(0, 40)] }, { p: [point(0, 40), point(40, 40)] }];
  const prepared = await prepareRoadTile(ways, 0, 0, () => true);
  assert.equal(prepared.rawWaysConverted.length, 2);
  assert.equal(prepared.isPinnedNode(prepared.rawWaysConverted[0].rawPts[1]), true);
  assert.equal(prepared.isPinnedNode(prepared.rawWaysConverted[0].rawPts[0]), false);
  assert.equal(await prepareRoadTile(ways, 0, 0, () => false), null);
});

test('arrival uses the navigable end of the route rather than a building center', () => {
  const [destLat, destLon] = point(50, 120);
  const tracker = createRouteTracker({ pts: [point(0, 0), point(0, 120)], destLat, destLon });
  tracker.update(fix(0, 65, 1000), 0);
  assert.equal(tracker.update(fix(0, 116, 6000), 0).arrived, true);
});

test('spatial road matching keeps heading, one-way restrictions and locked road preference', () => {
  const segment = (wayIdx, e0, oneway) => ({
    wayIdx, e0, n0: 0, e1: e0, n1: 60, ux: 0, uz: 1,
    len: 60, bearingDeg: 0, halfW: 3, oneway, hw: 'residential'
  });
  const segments = [segment(0, 0, 1), segment(1, 4, -1)];
  const ways = segments.map((seg) => ({ wayIdx: seg.wayIdx, segs: [seg], oneway: seg.oneway }));
  const cells = new Map(), exits = new Map();
  indexRoadGeometry(segments, ways, cells, exits, 2.5, 30);
  const nearby = cells.get(roadCell(2) + ',' + roadCell(20));
  assert.equal(findRoadMatch(nearby, 2, 20, 0, true, true, null, -1, 1, 30).seg.wayIdx, 0);
  const south = findRoadMatch(nearby, 2, 20, 180, true, true, null, -1, 1, 30);
  assert.equal(south.seg.wayIdx, 1);
  assert.equal(south.travelSign, -1);
  const locked = findRoadMatch(nearby, 4, 20, 0, true, true, { wayIdx: 0, sign: 1 }, 0, 1, 30);
  assert.equal(locked.seg.wayIdx, 0);
  assert.deepEqual(exits.get('0,0').map((exit) => exit.way.wayIdx), [0]);
});

test('explicit Android mock fix can move to another district without weakening real GPS filtering', () => {
  const limits = { accuracy: 30, stale: 5000 };
  const previous = { lat: 41.0369, lon: 28.9868, timestamp: 1000, accuracy: 6, speedKmh: 0 };
  const preset = { lat: 40.9936, lon: 29.0210, timestamp: 2000, accuracy: 6, speedKmh: 0 };
  assert.equal(classifyGpsFix(preset, previous, null, 0, 2000, limits).accepted, false);
  assert.deepEqual(classifyGpsFix({ ...preset, mock: true }, previous, null, 0, 2000, limits),
    { accepted: true, relocated: true });
  assert.equal(classifyGpsFix({ ...preset, timestamp: 1000, mock: true }, previous, null, 0, 2000, limits), null);
});
