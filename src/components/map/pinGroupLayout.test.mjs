// Run with `npm test` (Node's built-in runner). Needs Node 22.18+ or 23.6+, which run
// the .ts module directly by stripping its types.
import { test } from "node:test";
import assert from "node:assert/strict";
import { groupCentre, groupPins, mercator, pairRotation, zoomToSeparateAll } from "./pinGroupLayout.ts";

const DISC = 30;
// Two pins overlapping by `overlap` of a disc (1 - centre distance / diameter)
const pair = (overlap, group) => [
  { x: 0, y: 0, group },
  { x: (1 - overlap) * DISC, y: 0, group },
];
const grouped = (pins) => groupPins(pins, DISC).length === 1;

test("pins combine once they overlap by more than 40%", () => {
  assert.equal(grouped(pair(0.39)), false);
  assert.equal(grouped(pair(0.41)), true);
});

test("a group splits only once its pins overlap by less than 25%", () => {
  assert.equal(grouped(pair(0.39, "g")), true);
  assert.equal(grouped(pair(0.26, "g")), true);
  assert.equal(grouped(pair(0.24, "g")), false);
});

test("a pair's group pin sits at their midpoint on the map", () => {
  const a = { lng: -79.1949, lat: 43.1658 }, b = { lng: -79.1923, lat: 43.1453 }; // Queenston St., Glendale Ave.
  const c = mercator(groupCentre([a, b])), ma = mercator(a), mb = mercator(b);
  assert.ok(Math.abs(c.x - (ma.x + mb.x) / 2) < 1e-12);
  assert.ok(Math.abs(c.y - (ma.y + mb.y) / 2) < 1e-12);
});

test("a pair's ring is cut across the line joining them, each half facing its own bridge", () => {
  // The first bridge's half is centred 90 degrees past the ring's turn
  // (clockwise from 12 o'clock); screen y points down
  const firstHalf = (a, b) => (((pairRotation(a, b) + 90) % 360) + 360) % 360;
  assert.equal(firstHalf({ x: 0, y: 0 }, { x: 0, y: 10 }), 0); // first bridge north: top half
  assert.equal(firstHalf({ x: 10, y: 0 }, { x: 0, y: 0 }), 90); // east: right half
  assert.equal(firstHalf({ x: 0, y: 10 }, { x: 0, y: 0 }), 180); // south: bottom half
  assert.ok(Math.abs(firstHalf({ x: 10, y: 0 }, { x: 0, y: 10 }) - 45) < 1e-9); // north-east: cut diagonally
});

test("clicking a group zooms until its closest pair is a disc plus the gap apart, never past the limit", () => {
  // Two bridges 36 world px apart at zoom 10 (pins full size there): a 30 px
  // disc plus a 6 px gap
  const d = 36 / 2 ** 10;
  const z = zoomToSeparateAll([{ x: 0, y: 0 }, { x: d, y: 0 }], 8, DISC, 6, 19);
  assert.ok(Math.abs(z - 10) < 0.03, `zoom ${z}`);
  // A pair that would only part past the limit is left out (it stays a group)
  const near = 36 / 2 ** 20;
  assert.equal(zoomToSeparateAll([{ x: 0, y: 0 }, { x: near, y: 0 }], 8, DISC, 6, 19), Infinity);
});
