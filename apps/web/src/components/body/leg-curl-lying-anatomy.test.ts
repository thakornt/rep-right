// The 3D lying leg curl must stay a pose a real body can make through the whole rep: face down on
// the bench, the knees just past its end in line with the pivot, the pad behind the ankles, the knee
// bending from nearly straight with the ankle on an arc about it, the hips and everything else
// still.

import * as THREE from "three";
import { beforeAll, describe, expect, test } from "vitest";

import { measure, readAnatomy, violations, type Anatomy } from "./anatomy";
import { contact, readBody, type Body } from "./contact";
import { loadBody } from "./load-body";
import { worldPos } from "./pose";
import { LEG_CURL_LYING, poseLyingLegCurl, readLyingLegCurlRig, type LyingLegCurlRig } from "./pose-leg-curl-lying";

const ARMPIT_FOLD = 0.045;
const THROUGH = 0.01;
const MIN_KNEE_CURLED = 100;
const MAX_KNEE_STRAIGHT = 15;
const MAX_KNEE_OFF_PIVOT = 0.005;
const MAX_STILL = 0.002;
const MAX_BENCH_SINK = 0.01; // metres the body may press into the bench
const MAX_PAD_GAP = 0.01;
const MAX_PAD_SINK = 0.012;
const MIN_FLOOR_CLEAR = 0.03;
const MAX_ARC_OFF = 0.002;

const DEPTHS = Array.from({ length: 11 }, (_, i) => i / 10);

let root: THREE.Object3D;
let curl: LyingLegCurlRig;
let anatomy: Anatomy;
let body: Body;

beforeAll(async () => {
  root = await loadBody();
  anatomy = readAnatomy(root);
  curl = readLyingLegCurlRig(root);
  body = readBody(root);
});

const skin = (parts: string[]) => {
  const p = new THREE.Vector3();
  const out: THREE.Vector3[] = [];
  body.part.forEach((part, i) => {
    if (parts.includes(part)) out.push(body.mesh.getVertexPosition(i, p).applyMatrix4(body.mesh.matrixWorld).clone());
  });
  return out;
};

const kneeBend = (tag: "l" | "r") => {
  const s = curl.rig[tag];
  const thigh = worldPos(s.calf).sub(worldPos(s.thigh));
  const shin = worldPos(s.foot).sub(worldPos(s.calf));
  return THREE.MathUtils.radToDeg(thigh.angleTo(shin));
};

describe("lying leg curl", () => {
  test.each(DEPTHS)("depth %s", (depth) => {
    poseLyingLegCurl(curl, depth);
    const problems: string[] = [];
    for (const v of violations(measure(anatomy))) problems.push(`${v.joint} ${v.value.toFixed(0)} (${v.min}..${v.max})`);
    for (const t of contact(body).through) {
      const allowed = t.pair.endsWith("/core") ? ARMPIT_FOLD : THROUGH;
      if (t.depth > allowed) problems.push(`${t.pair} ${(t.depth * 100).toFixed(1)} cm through`);
    }
    expect(problems.join("; ")).toBe("");
  });

  test("the knee bends from nearly straight to past 100 degrees, about the pivot", () => {
    for (const tag of ["l", "r"] as const) {
      poseLyingLegCurl(curl, 1);
      expect(kneeBend(tag)).toBeLessThan(MAX_KNEE_STRAIGHT);
      poseLyingLegCurl(curl, 0);
      expect(kneeBend(tag)).toBeGreaterThan(MIN_KNEE_CURLED);
      for (const d of DEPTHS) {
        poseLyingLegCurl(curl, d);
        const knee = worldPos(curl.rig[tag].calf);
        expect(Math.hypot(knee.y - curl.knee.y, knee.z - curl.knee.z)).toBeLessThan(MAX_KNEE_OFF_PIVOT);
      }
    }
  });

  test("the ankle moves on an arc about the knee, one way, up toward the buttocks", () => {
    poseLyingLegCurl(curl, 1);
    const knee = worldPos(curl.rig.l.calf);
    const radius = worldPos(curl.rig.l.foot).distanceTo(knee);
    let last = -Infinity;
    for (let i = 0; i <= 100; i++) {
      poseLyingLegCurl(curl, 1 - i / 100);
      const ankle = worldPos(curl.rig.l.foot);
      expect(Math.abs(ankle.distanceTo(knee) - radius)).toBeLessThan(MAX_ARC_OFF);
      // The angle up from the bench's line, behind the knee, rises steadily.
      const angle = Math.atan2(ankle.y - knee.y, knee.z - ankle.z);
      expect(angle).toBeGreaterThanOrEqual(last - 1e-9);
      last = angle;
    }
  });

  test("only the knee moves: hips, shoulders, hands and knees stay put", () => {
    poseLyingLegCurl(curl, 0);
    const still = () => [curl.rig.pelvis, curl.l.s.upperarm, curl.r.s.upperarm, curl.l.s.hand, curl.r.s.hand, curl.l.s.calf, curl.r.s.calf].map(worldPos);
    const top = still();
    for (const d of DEPTHS) {
      poseLyingLegCurl(curl, d);
      still().forEach((p, i) => expect(p.distanceTo(top[i])).toBeLessThan(MAX_STILL));
    }
  });

  test("lying on the bench, nothing through it, clear of the floor", () => {
    for (const d of DEPTHS) {
      poseLyingLegCurl(curl, d);
      const over = skin(["core", "legL", "legR", "armL", "armR"]).filter(
        (p) => p.z > curl.benchEnd && p.z < curl.benchFront && Math.abs(p.x) < LEG_CURL_LYING.benchWidth / 2 && p.y > curl.benchTop - LEG_CURL_LYING.benchThick,
      );
      expect(Math.max(...over.map((p) => curl.benchTop - p.y)), `depth ${d}`).toBeLessThan(MAX_BENCH_SINK);
      expect(Math.min(...skin(["core", "legL", "legR", "armL", "armR"]).map((p) => p.y))).toBeGreaterThan(MIN_FLOOR_CLEAR);
    }
  });

  test("the pad rests behind the ankles", () => {
    for (const d of DEPTHS) {
      const { pad } = poseLyingLegCurl(curl, d);
      const legs = skin(["legL", "legR"]).filter((p) => Math.abs(p.x) < LEG_CURL_LYING.padWidth / 2);
      const gap = Math.min(...legs.map((p) => Math.hypot(p.y - pad.y, p.z - pad.z) - LEG_CURL_LYING.padRadius));
      expect(gap, `depth ${d}`).toBeLessThan(MAX_PAD_GAP);
      expect(-gap, `depth ${d}`).toBeLessThan(MAX_PAD_SINK);
    }
  });
});
