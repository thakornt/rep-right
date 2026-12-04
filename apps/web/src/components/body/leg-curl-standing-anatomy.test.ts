// The 3D standing leg curl must stay a pose a real body can make through the whole rep: standing
// on one leg facing the machine, the working knee in line with the lever's pivot, the lower roller
// behind the ankle and the upper one against the front of the thigh, the ankle on an arc about the
// knee, everything else still. The working leg takes the roller on the far side of the lever, so
// the lever and both rollers pass clear of the standing leg (owner, 2026-12-04).

import * as THREE from "three";
import { beforeAll, describe, expect, test } from "vitest";

import { measure, readAnatomy, violations, type Anatomy } from "./anatomy";
import { contact, readBody, type Body } from "./contact";
import { loadBody } from "./load-body";
import { worldPos } from "./pose";
import { LEG_CURL_STANDING, poseStandingLegCurl, readStandingLegCurlRig, type StandingLegCurlRig } from "./pose-leg-curl-standing";

const ARMPIT_FOLD = 0.045;
const THROUGH = 0.01;
const MIN_KNEE_CURLED = 90;
const MAX_KNEE_STRAIGHT = 10;
const MAX_KNEE_OFF_PIVOT = 0.005;
const MAX_STILL = 0.002;
const MAX_PAD_GAP = 0.01;
const MAX_PAD_SINK = 0.012;
const MAX_ARC_OFF = 0.002;
const MAX_SOLE_OFF = 0.01; // metres the standing sole may sit off the plate's top
const MIN_CLEAR = 0.02; // metres the lever and rollers stay clear of the standing leg
const LEVER_HALF = 0.02; // metres: half the lever arm's width
const MAX_LINE_OFF = 1; // degrees the trunk, hip to chest, may lean off the thigh's line

const DEPTHS = Array.from({ length: 11 }, (_, i) => i / 10);

let root: THREE.Object3D;
let curl: StandingLegCurlRig;
let anatomy: Anatomy;
let body: Body;

beforeAll(async () => {
  root = await loadBody();
  anatomy = readAnatomy(root);
  curl = readStandingLegCurlRig(root);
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

const kneeBend = () => {
  const s = curl.rig.l;
  const thigh = worldPos(s.calf).sub(worldPos(s.thigh));
  const shin = worldPos(s.foot).sub(worldPos(s.calf));
  return THREE.MathUtils.radToDeg(thigh.angleTo(shin));
};

// The nearest skin to a roller's axis (across the body, over its length), less its radius.
const rollerGap = (axis: THREE.Vector3, from: number, to: number, parts: THREE.Vector3[]) =>
  Math.min(...parts.filter((p) => p.x > from && p.x < to).map((p) => Math.hypot(p.y - axis.y, p.z - axis.z) - LEG_CURL_STANDING.padRadius));

describe("standing leg curl", () => {
  test.each(DEPTHS)("depth %s", (depth) => {
    poseStandingLegCurl(curl, depth);
    const problems: string[] = [];
    for (const v of violations(measure(anatomy))) problems.push(`${v.joint} ${v.value.toFixed(0)} (${v.min}..${v.max})`);
    for (const t of contact(body).through) {
      const allowed = t.pair.endsWith("/core") ? ARMPIT_FOLD : THROUGH;
      if (t.depth > allowed) problems.push(`${t.pair} ${(t.depth * 100).toFixed(1)} cm through`);
    }
    expect(problems.join("; ")).toBe("");
  });

  test("the knee bends from nearly straight to past 90 degrees, about the pivot", () => {
    poseStandingLegCurl(curl, 1);
    expect(kneeBend()).toBeLessThan(MAX_KNEE_STRAIGHT);
    poseStandingLegCurl(curl, 0);
    expect(kneeBend()).toBeGreaterThan(MIN_KNEE_CURLED);
    for (const d of DEPTHS) {
      poseStandingLegCurl(curl, d);
      const knee = worldPos(curl.rig.l.calf);
      expect(Math.hypot(knee.y - curl.knee.y, knee.z - curl.knee.z)).toBeLessThan(MAX_KNEE_OFF_PIVOT);
    }
  });

  test("the ankle moves on an arc about the knee, one way, back and up", () => {
    poseStandingLegCurl(curl, 1);
    const knee = worldPos(curl.rig.l.calf);
    const radius = worldPos(curl.rig.l.foot).distanceTo(knee);
    let last = -Infinity;
    for (let i = 0; i <= 100; i++) {
      poseStandingLegCurl(curl, 1 - i / 100);
      const ankle = worldPos(curl.rig.l.foot);
      expect(Math.abs(ankle.distanceTo(knee) - radius)).toBeLessThan(MAX_ARC_OFF);
      // The angle back from straight down, about the knee, rises steadily.
      const angle = Math.atan2(knee.z - ankle.z, knee.y - ankle.y);
      expect(angle).toBeGreaterThanOrEqual(last - 1e-9);
      last = angle;
    }
  });

  test("only the knee moves: hips, shoulders, hands, the working knee and the standing foot stay put", () => {
    poseStandingLegCurl(curl, 0);
    const still = () => [curl.rig.pelvis, curl.l.s.upperarm, curl.r.s.upperarm, curl.l.s.hand, curl.r.s.hand, curl.l.s.calf, curl.r.s.foot].map(worldPos);
    const top = still();
    for (const d of DEPTHS) {
      poseStandingLegCurl(curl, d);
      still().forEach((p, i) => expect(p.distanceTo(top[i])).toBeLessThan(MAX_STILL));
    }
  });

  test("the body leans toward the machine in one line from the working knee to the chest", () => {
    for (const d of DEPTHS) {
      poseStandingLegCurl(curl, d);
      const knee = worldPos(curl.rig.l.calf);
      const hip = worldPos(curl.rig.l.thigh);
      const chest = worldPos(curl.rig.spine3);
      const tilt = (from: THREE.Vector3, to: THREE.Vector3) => THREE.MathUtils.radToDeg(Math.atan2(to.z - from.z, to.y - from.y));
      expect(Math.abs(tilt(knee, hip) - LEG_CURL_STANDING.lean), `thigh, depth ${d}`).toBeLessThan(1);
      expect(Math.abs(tilt(hip, chest) - LEG_CURL_STANDING.lean), `trunk, depth ${d}`).toBeLessThan(MAX_LINE_OFF);
    }
  });

  test("the standing foot is on the plate", () => {
    poseStandingLegCurl(curl, 1);
    const sole = Math.min(...skin(["legR"]).map((p) => p.y));
    expect(Math.abs(sole - LEG_CURL_STANDING.plate)).toBeLessThan(MAX_SOLE_OFF);
  });

  test("the lower roller rests behind the ankle, the upper one against the front of the thigh", () => {
    const P = LEG_CURL_STANDING;
    const from = curl.lever - P.rollerInset - P.rollerLength;
    const to = curl.lever - P.rollerInset;
    for (const d of DEPTHS) {
      const { pad } = poseStandingLegCurl(curl, d);
      const leg = skin(["legL"]);
      const low = rollerGap(pad, from, to, leg);
      expect(low, `lower roller, depth ${d}`).toBeLessThan(MAX_PAD_GAP);
      expect(-low, `lower roller, depth ${d}`).toBeLessThan(MAX_PAD_SINK);
      const high = rollerGap(curl.thighPad, from, to, leg);
      expect(high, `upper roller, depth ${d}`).toBeLessThan(MAX_PAD_GAP);
      expect(-high, `upper roller, depth ${d}`).toBeLessThan(MAX_PAD_SINK);
    }
  });

  test("the lever and both rollers pass clear of the standing leg, and the lever clear of the working leg", () => {
    const P = LEG_CURL_STANDING;
    for (const d of DEPTHS) {
      poseStandingLegCurl(curl, d);
      const standing = skin(["legR"]);
      // The rollers and the lever all lie at or beyond the near roller's inner end.
      const nearEnd = curl.lever - P.rollerInset - P.rollerLength;
      expect(nearEnd - Math.max(...standing.map((p) => p.x)), `standing leg, depth ${d}`).toBeGreaterThan(MIN_CLEAR);
      // The working leg stays to its side of the lever arm.
      const working = skin(["legL"]).filter((p) => p.y < curl.knee.y + 0.05);
      expect(curl.lever - LEVER_HALF - Math.max(...working.map((p) => p.x)), `working leg, depth ${d}`).toBeGreaterThan(MIN_CLEAR);
    }
  });
});
