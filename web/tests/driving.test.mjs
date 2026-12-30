import assert from 'node:assert/strict';
import test from 'node:test';
import { createRouteTracker } from '../navigation.mjs';
import { autoGearTarget, exceedsSpeedLimit, classifyGpsFix } from '../gps.mjs';
import { roadPaintOverlap, parseRoadSpeed, estimatedRoadSpeed, laneCenters, laneLayout, sampleDrivingCurve, dampHeading, roadChains, findRoadMatch, indexRoadGeometry, prepareRoadTile, roadCell } from '../road-geometry.mjs';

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

test('loss of GPS cannot select park or drive and movement must exceed 3 km/h', () => {
  assert.equal(autoGearTarget('drive', false, 0), null);
  assert.equal(autoGearTarget('park', false, 10), null);
  assert.equal(autoGearTarget('park', true, 3), null);
  assert.equal(autoGearTarget('park', true, 3.1), 'drive');
  assert.equal(autoGearTarget('drive', true, 1.6), null);
  assert.equal(autoGearTarget('drive', true, 0), 'park');
});

test('overspeed clears for lower speed, lost GPS or unknown speed limit', () => {
  assert.equal(exceedsSpeedLimit(54, 50, true), true);
  for (const speed of [50, 20]) assert.equal(exceedsSpeedLimit(speed, 50, true), false);
  for (const limit of [0, -1, null, NaN]) assert.equal(exceedsSpeedLimit(90, limit, true), false);
  assert.equal(exceedsSpeedLimit(90, 50, false), false);
});

test('route reacquires after signal loss even if speed reads zero', () => {
  const tracker = createRouteTracker({pts: [point(0, 0), point(0, 1000)]});
  tracker.update(fix(0, 0, 1000), 0);
  for (let i = 0; i < 3; i++) {
    const result = tracker.update({...fix(0, 200 + 10*i, 12000 + 1000*i), speedKmh: 0}, 0);
    assert.equal(result.offRoute, false);
    assert.ok(Math.abs(result.remDistM - (800 - 10*i)) < 0.1);
  }
});

test('long routes render only the nearby section and can jump back on relocation', () => {
  const tracker = createRouteTracker({pts: Array.from({length: 5001}, (_, i) => point(0, i))});
  tracker.update(fix(0, 2000, 1000), 0);
  const range = tracker.visibleRange();
  assert.ok(range.first >= 1848 && range.last <= 2652 && range.first < 2000 && range.last > 2000);
  tracker.update({...fix(0, 0, 2000), relocated: true}, 0);
  assert.equal(tracker.visibleRange().first, 0);
});

test('campus service roads and through driveways survive, paths and dead ends do not', async () => {
  const ways = [
    {h:'service', p:[point(0,0), point(0,20)]},
    {h:'living_street', p:[point(20,0), point(20,20)]},
    {h:'service', driveway:true, p:[point(0,20), point(20,20)]},
    {h:'service', driveway:true, p:[point(0,0), point(-10,0)]},
    {h:'footway', p:[point(0,0), point(20,0)]}
  ];
  const tile = await prepareRoadTile(ways, 0, 0, () => true);
  assert.deepEqual(tile.rawWaysConverted.map(r => r.wOrder), [0,1,2]);
});

test('interior and closed-loop junctions respect one-way direction and entry distance', () => {
  const segs = [0, 1].map(i => ({e0:0, n0:i*20, e1:0, n1:(i+1)*20, len:20, cumStart:i*20, junction:i===1}));
  const exits = new Map();
  indexRoadGeometry([], [{segs, oneway:1, isClosedLoop:true}], new Map(), exits, 2.5, 30);
  const entries = exits.get('0,0').filter(e => e.n === 20);
  assert.deepEqual(entries.map(e => [e.sign,e.distance]), [[1,20]]);
});

test('multipart roundabouts close without merging open bridges or reversing source data', () => {
  const road = (a,b) => ({wayPts:[{e:a,n:0},{e:b,n:0}]});
  const input = [road(1,2),road(3,2),road(3,1),road(4,5),road(6,5)];
  const chains = roadChains(input);
  assert.equal(chains.find(c => c.closed).parts.length,3);
  assert.equal(chains.find(c => !c.closed).parts.length,2);
  assert.equal(input[1].wayPts[0].e,3);
});

test('tight turns tolerate a close segment but reject a distant perpendicular street', () => {
  const seg = {wayIdx:1,e0:0,n0:0,len:30,ux:0,uz:1,halfW:3,oneway:1,bearingDeg:0};
  const match = (e,heading) => findRoadMatch([seg],e,10,heading,true,true,null,-1,1,30);
  assert.ok(match(1,75));
  assert.equal(match(8,90),null);
  assert.equal(match(1,180),null);
});

test('lane centers and markings agree for two and three lanes in both directions', () => {
  assert.deepEqual(laneCenters({halfW:3, lanes:2, oneway:0},1), [1.5]);
  assert.deepEqual(laneCenters({halfW:3, lanes:2, oneway:0},-1), [1.5]);
  assert.deepEqual(laneCenters({halfW:3, lanes:2, oneway:-1},-1), [-1.5,1.5]);
  const three = {halfW:4.5, lanes:3, oneway:0, forwardLanes:1};
  assert.equal(laneLayout(three.halfW, three.lanes,0,1).divide,1.5);
  assert.deepEqual(laneCenters(three,1), [3]);
  assert.deepEqual(laneCenters(three,-1), [0,3]);
  assert.deepEqual(laneCenters({...three, oneway:1},1), [-3,0,3]);
});

test('lane curve is continuous across a right turn and heading damping wraps correctly', () => {
  const first = {e:0,n:0,ux:0,uz:1,len:20};
  const next = {e:0,n:20,ux:1,uz:0,len:20};
  const a = sampleDrivingCurve(first,null,next,20,1.5);
  const b = sampleDrivingCurve(next,first,null,0,1.5);
  assert.deepEqual(a,b);
  assert.ok(a.ux > 0 && a.uz > 0);
  assert.equal(sampleDrivingCurve(first,null,next,15,1.5).e,1.5);
  const target = dampHeading(359,1,0.1);
  assert.ok(target < 1 || target > 359);
  const split = dampHeading(dampHeading(359,1,0.05),1,0.05);
  assert.ok(Math.abs(split-target)<1e-9);
});

test('speed limits accept Turkish urban tags and common numeric formats', () => {
  for (const value of ['50', '50 km/h', 'TR:urban', 50]) assert.equal(parseRoadSpeed(value), 50);
  assert.equal(parseRoadSpeed('30 mph'), 48);
  assert.equal(parseRoadSpeed('signals'), 0);
  assert.ok(estimatedRoadSpeed('motorway') > estimatedRoadSpeed('residential'));
});

test('road paint clipping finds a crossing without a shared node and ignores a separated road', () => {
  const road = {e0:-20,n0:15,ux:1,uz:0,len:40,halfW:3};
  const overlap = roadPaintOverlap(0,0,0,30,road,0,2);
  assert.deepEqual(overlap, [1/3,2/3]);
  assert.equal(roadPaintOverlap(30,0,30,30,road,0,2), null);
  const duplicate = {e0:0,n0:8,ux:0,uz:1,len:10,halfW:3};
  assert.deepEqual(roadPaintOverlap(0,0,0,20,duplicate,0,-2.25), [.4,.9]);
});
