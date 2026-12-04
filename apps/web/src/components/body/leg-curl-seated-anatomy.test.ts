// The 3D seated leg curl, on the leg extension's machine set the other way, must stay a pose a real
// body can make through the whole rep: seated as for the extension, the knee lined up with the
// pivot, the pad behind the lower calves and a pad over the thighs just above the knees, the knee
// bending from nearly straight to about 90 degrees, the ankle on an arc about the knee, nothing
// else moving.

import * as THREE from "three";
import { beforeAll, describe, expect, test } from "vitest";

import { measure, readAnatomy, violations, type Anatomy } from "./anatomy";
import { contact, readBody, type Body } from "./contact";
import { loadBody } from "./load-body";
import { worldPos } from "./pose";
import { LEG_CURL_SEATED, LEG_EXTENSION, poseLegExtension, readLegExtensionRig, seatTopAt, type LegExtensionRig } from "./pose-leg-extension";

const ARMPIT_FOLD = 0.045; // skin folding at the shoulder joint; the same allowance as the other lifts
const THROUGH = 0.01;
const MIN_KNEE_CURLED = 90; // degrees the knee bends at the end of the curl
const MAX_KNEE_STRAIGHT = 15; // degrees it may stay bent at the start: nearly straight
const MAX_KNEE_OFF_PIVOT = 0.005;
const MAX_STILL = 0.002; // metres the hips, shoulders, hands and thighs may move through the rep
const MAX_SEAT_SINK = 0.01;
const MAX_PAD_GAP = 0.01; // metres between a pad and the skin it rests on
const MAX_PAD_SINK = 0.012; // metres a pad may press into it
const MIN_FOOT_CLEAR = 0.03;
const SEAT_THICK = 0.08;
const MAX_SEAT_OVERLAP = 0.012;
const MAX_ARC_OFF = 0.002; // metres the ankle may stray from its circle about the knee

const DEPTHS = Array.from({ length: 11 }, (_, i) => i / 10);

let root: THREE.Object3D;
let ext: LegExtensionRig;
let anatomy: Anatomy;
let body: Body;

beforeAll(async () => {
  root = await loadBody();
  anatomy = readAnatomy(root);
  ext = readLegExtensionRig(root, true);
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
  const s = ext.rig[tag];
  const thigh = worldPos(s.calf).sub(worldPos(s.thigh));
  const shin = worldPos(s.foot).sub(worldPos(s.calf));
  return THREE.MathUtils.radToDeg(thigh.angleTo(shin));
};

// The nearest skin to a pad's axis (across the body), less its radius: negative is into the skin.
const padGap = (pad: THREE.Vector3, radius: number, parts: THREE.Vector3[]) =>
  Math.min(...parts.filter((p) => Math.abs(p.x) < LEG_EXTENSION.padWidth / 2).map((p) => Math.hypot(p.y - pad.y, p.z - pad.z) - radius));

describe("seated leg curl", () => {
  test.each(DEPTHS)("depth %s", (depth) => {
    poseLegExtension(ext, depth);
    const problems: string[] = [];
    for (const v of violations(measure(anatomy))) problems.push(`${v.joint} ${v.value.toFixed(0)} (${v.min}..${v.max})`);
    for (const t of contact(body).through) {
      const allowed = t.pair.endsWith("/core") ? ARMPIT_FOLD : THROUGH;
      if (t.depth > allowed) problems.push(`${t.pair} ${(t.depth * 100).toFixed(1)} cm through`);
    }
    expect(problems.join("; ")).toBe("");
  });

  test("the knee bends from nearly straight to past 90 degrees, about the pivot", () => {
    for (const tag of ["l", "r"] as const) {
      poseLegExtension(ext, 1);
      expect(kneeBend(tag)).toBeLessThan(MAX_KNEE_STRAIGHT);
      poseLegExtension(ext, 0);
      expect(kneeBend(tag)).toBeGreaterThan(MIN_KNEE_CURLED);
      for (const d of DEPTHS) {
        poseLegExtension(ext, d);
        const knee = worldPos(ext.rig[tag].calf);
        expect(Math.hypot(knee.y - ext.knee.y, knee.z - ext.knee.z)).toBeLessThan(MAX_KNEE_OFF_PIVOT);
      }
    }
  });

  test("the ankle moves on an arc about the knee, one way, down and back toward the seat", () => {
    poseLegExtension(ext, 1);
    const knee = worldPos(ext.rig.l.calf);
    const radius = worldPos(ext.rig.l.foot).distanceTo(knee);
    let last = Infinity;
    for (let i = 0; i <= 100; i++) {
      poseLegExtension(ext, 1 - i / 100);
      const ankle = worldPos(ext.rig.l.foot);
      expect(Math.abs(ankle.distanceTo(knee) - radius)).toBeLessThan(MAX_ARC_OFF);
      // The angle about the knee, from the front, falls steadily as the heel comes under.
      const angle = Math.atan2(ankle.y - knee.y, ankle.z - knee.z);
      expect(angle).toBeLessThanOrEqual(last + 1e-9);
      last = angle;
    }
  });

  test("only the knee moves: hips, shoulders, hands and thighs stay put", () => {
    poseLegExtension(ext, 0);
    const still = () => [ext.rig.pelvis, ext.l.s.upperarm, ext.r.s.upperarm, ext.l.s.hand, ext.r.s.hand, ext.l.s.calf, ext.r.s.calf].map(worldPos);
    const top = still();
    for (const d of DEPTHS) {
      poseLegExtension(ext, d);
      still().forEach((p, i) => expect(p.distanceTo(top[i])).toBeLessThan(MAX_STILL));
    }
  });

  test("seated on the seat, the feet off the floor, the calves clear of the seat's edge", () => {
    for (const d of DEPTHS) {
      poseLegExtension(ext, d);
      const core = skin(["core"]);
      expect(Math.max(...core.map((p) => seatTopAt(ext, p.z) - p.y))).toBeLessThan(MAX_SEAT_SINK);
      const legs = skin(["legL", "legR"]);
      expect(Math.min(...legs.map((p) => p.y))).toBeGreaterThan(MIN_FOOT_CLEAR);
      let into = 0;
      for (const p of legs) {
        const top = seatTopAt(ext, p.z);
        if (Math.abs(p.x) > 0.2 || p.z > ext.seatFront || p.y > top || p.y < top - SEAT_THICK) continue;
        into = Math.max(into, Math.min(ext.seatFront - p.z, top - p.y));
      }
      expect(into, `depth ${d}`).toBeLessThan(MAX_SEAT_OVERLAP);
    }
  });

  test("the pad rests behind the lower calves, the hold-down pad on the thighs above the knees", () => {
    for (const d of DEPTHS) {
      const { pad } = poseLegExtension(ext, d);
      const legs = skin(["legL", "legR"]);
      // Behind the calf: the pad is on the far side of the shin from its front.
      const calf = padGap(pad, LEG_EXTENSION.padRadius, legs);
      expect(calf, `calf pad, depth ${d}`).toBeLessThan(MAX_PAD_GAP);
      expect(-calf, `calf pad, depth ${d}`).toBeLessThan(MAX_PAD_SINK);
      const thigh = padGap(ext.thighPad, LEG_CURL_SEATED.thighPadRadius, legs);
      expect(thigh, `thigh pad, depth ${d}`).toBeLessThan(MAX_PAD_GAP);
      expect(-thigh, `thigh pad, depth ${d}`).toBeLessThan(MAX_PAD_SINK);
      // The pad lies on the back of the leg: further from the knee's front than the ankle.
      const knee = worldPos(ext.rig.l.calf);
      const ankle = worldPos(ext.rig.l.foot);
      const shin = ankle.clone().sub(knee).normalize();
      const front = new THREE.Vector3(0, shin.z, -shin.y); // square to the shin, toward the front of the knee
      expect(pad.clone().setX(0).sub(knee.clone().setX(0)).dot(front)).toBeLessThan(0);
    }
  });
});
