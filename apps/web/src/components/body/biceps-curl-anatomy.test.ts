// The 3D biceps curl must stay a pose a real body can make through the whole lift, with dumbbells and
// with a bar, and follow the owner's reference clips (2026-12-15): the body still, the elbow the only
// joint that moves and staying where it is, the palms forward and up, the hand going up on an arc
// about the elbow. With dumbbells the elbows are a little forward and the forearm stops short of
// upright; with a bar the hands keep its width and it comes up to the chest.

import * as THREE from "three";
import { describe, expect, test } from "vitest";

import { measure, readAnatomy, violations } from "./anatomy";
import { contact, readBody, type Body } from "./contact";
import { loadBody } from "./load-body";
import { BAR_RADIUS, worldPos } from "./pose";
import { BICEPS_CURL, poseBicepsCurl, readBicepsCurlRig, type BicepsCurlRig, type BicepsCurlTool } from "./pose-biceps-curl";
import { DUMBBELL } from "./pose-press";

const ARMPIT_FOLD = 0.045; // skin folding at the shoulder joint; hidden, but real overlap (as the hammer curl)
const THROUGH = 0.01;
const FLOOR = 0.01;
const MAX_FINGER_GAP = 0.035; // middle finger bones to the handle's or bar's centre
const MIN_WEIGHT_GAP = 0.03; // the dumbbells to the trunk, head and legs at any point of the lift
const MIN_BAR_GAP = 0.01; // the bar hangs just in front of the thighs at the bottom, as in the clip, without touching
const MAX_OFF_ARC = 0.002; // metres the hand may stray from its arc about the elbow
const STRAIGHT_WRIST = 2; // degrees
const DEPTHS = Array.from({ length: 11 }, (_, i) => i / 10);
const STEPS = Array.from({ length: 101 }, (_, i) => i / 100);

async function setUp(tool: BicepsCurlTool) {
  // A fresh body for each tool: the rig reads its rest from the body as it is.
  const root = await loadBody();
  const anatomy = readAnatomy(root);
  const bc = readBicepsCurlRig(root, tool);
  const body = readBody(root);
  return { root, anatomy, bc, body };
}

// Lowest distance from the weight to the skin of the trunk, head and legs: a dumbbell in each hand, or
// the bar between the hands.
function weightToSkin(body: Body, tool: BicepsCurlTool, g: ReturnType<typeof poseBicepsCurl>) {
  const p = new THREE.Vector3();
  let gap = Infinity;
  body.part.forEach((part, i) => {
    if (part !== "core" && part !== "legL" && part !== "legR") return;
    body.mesh.getVertexPosition(i, p).applyMatrix4(body.mesh.matrixWorld);
    if (tool === "barbell") {
      const w = p.clone().sub(g.barbell!);
      gap = Math.min(gap, Math.hypot(w.y, w.z) - BAR_RADIUS);
      return;
    }
    for (const { grip, handle } of [g.l, g.r]) {
      const w = p.clone().sub(grip);
      const along = w.dot(handle);
      const past = Math.max(0, Math.abs(along) - (DUMBBELL.headAt + DUMBBELL.headWidth / 2));
      const out = Math.max(0, w.addScaledVector(handle, -along).length() - DUMBBELL.headRadius);
      gap = Math.min(gap, Math.hypot(past, out));
    }
  });
  return gap;
}

const elbowOf = (bc: BicepsCurlRig, tag: "l" | "r") => worldPos(bc[tag].s.lowerarm);
const wristOf = (bc: BicepsCurlRig, tag: "l" | "r") => worldPos(bc[tag].s.hand);

describe.each(["dumbbell", "barbell"] as const)("biceps curl, %s", (tool) => {
  test("every depth: joints in range, no skin through skin, the hands closed on the weight, clear of the body", async () => {
    const { root, anatomy, bc, body } = await setUp(tool);
    const problems: string[] = [];
    for (const depth of DEPTHS) {
      const g = poseBicepsCurl(bc, depth);
      for (const v of violations(measure(anatomy))) problems.push(`${depth}: ${v.joint} ${v.value.toFixed(0)} (${v.min}..${v.max})`);
      const c = contact(body);
      for (const t of c.through) {
        const allowed = t.pair.endsWith("/core") ? ARMPIT_FOLD : THROUGH;
        if (t.depth > allowed) problems.push(`${depth}: ${t.pair} ${(t.depth * 100).toFixed(1)} cm through`);
      }
      if (c.floor > FLOOR) problems.push(`${depth}: skin ${(c.floor * 100).toFixed(1)} cm under the floor`);
      for (const tag of ["l", "r"] as const) {
        const { grip, handle } = g[tag];
        for (const f of ["index", "middle", "ring", "pinky"]) {
          const w = worldPos(root.getObjectByName(`${f}_02_${tag}`)!).sub(grip);
          const gap = w.addScaledVector(handle, -w.dot(handle)).length();
          if (gap > MAX_FINGER_GAP) problems.push(`${depth}: ${tag} ${f} ${(gap * 100).toFixed(1)} cm from the ${tool}`);
        }
      }
      const gap = weightToSkin(body, tool, g);
      if (gap < (tool === "barbell" ? MIN_BAR_GAP : MIN_WEIGHT_GAP)) problems.push(`${depth}: ${tool} ${(gap * 100).toFixed(1)} cm from the body`);
    }
    expect(problems.join("; ")).toBe("");
  }, 30000);

  test("the elbow stays where it is and the hand goes up on an arc about it, at 1% steps", async () => {
    const { bc } = await setUp(tool);
    poseBicepsCurl(bc, 1);
    const elbow = elbowOf(bc, "l");
    const hinge = new THREE.Vector3(1, 0, 0); // the arc's plane is upright, front to back
    const reach = wristOf(bc, "l").distanceTo(elbow);
    const plane = wristOf(bc, "l").sub(elbow).dot(hinge);
    let moved = 0;
    let offArc = 0;
    for (const d of STEPS) {
      poseBicepsCurl(bc, d);
      moved = Math.max(moved, elbowOf(bc, "l").distanceTo(elbow));
      const w = wristOf(bc, "l").sub(elbow);
      offArc = Math.max(offArc, Math.abs(w.length() - reach), tool === "barbell" ? Math.abs(w.dot(hinge) - plane) : 0);
    }
    expect(moved).toBeLessThan(0.001);
    expect(offArc).toBeLessThan(MAX_OFF_ARC);
  });

  test("the palms face forward and up with the wrist straight, the body still", async () => {
    const { root, anatomy, bc } = await setUp(tool);
    poseBicepsCurl(bc, 1);
    const hips = worldPos(root.getObjectByName("pelvis")!);
    for (const d of DEPTHS) {
      poseBicepsCurl(bc, d);
      const m = measure(anatomy).l as unknown as Record<string, number>;
      // 0 = palm forward, 90 = thumb up.
      expect(m["forearm.pronation"]).toBeGreaterThan(-5);
      expect(m["forearm.pronation"]).toBeLessThan(15);
      expect(Math.abs(m["wrist.flexion"])).toBeLessThan(STRAIGHT_WRIST);
      if (tool === "dumbbell") expect(Math.abs(m["wrist.deviation"])).toBeLessThan(STRAIGHT_WRIST);
      expect(Math.abs(m["wrist.twist"])).toBeLessThan(STRAIGHT_WRIST);
      expect(worldPos(root.getObjectByName("pelvis")!).distanceTo(hips)).toBeLessThan(0.001);
    }
  });
});

// Degrees a bone's rotation in its parent, from `rest`, turns about its own length (`axis`, local).
function twistAbout(rest: THREE.Quaternion, now: THREE.Quaternion, axis: THREE.Vector3) {
  const d = rest.clone().invert().multiply(now);
  const v = new THREE.Vector3(d.x, d.y, d.z).projectOnVector(axis);
  const t = new THREE.Quaternion(v.x, v.y, v.z, d.w).normalize();
  return THREE.MathUtils.radToDeg(2 * Math.acos(Math.min(1, Math.abs(t.w))));
}

test.each(["dumbbell", "barbell"] as const)("%s: the palm turns along the forearm, not at the elbow, so the elbow's skin doesn't twist", async (tool) => {
  const { root, bc } = await setUp(tool);
  for (const tag of ["l", "r"] as const) {
    const fore = bc.curl.rig[tag].lowerarm;
    const axis = root.getObjectByName(`hand_${tag}`)!.position.clone().normalize();
    const rest = bc.curl.rig.rest.get(fore)!.q;
    const atElbow = root.getObjectByName(`lowerarm_twist4_${tag}`)!; // the skin at the elbow follows this one
    for (const d of DEPTHS) {
      poseBicepsCurl(bc, d);
      root.updateMatrixWorld(true);
      (bc.curl.rig.skin.userData.beforeSkin as () => void)();
      // The forearm itself turns the palm forward, far from where it rests...
      expect(twistAbout(rest, fore.quaternion, axis)).toBeGreaterThan(30);
      // ...but the skin at the elbow doesn't turn with it.
      expect(twistAbout(rest, fore.quaternion.clone().multiply(atElbow.quaternion), axis)).toBeLessThan(1);
    }
  }
});

test("dumbbells: the elbows a little forward, the forearm stopping short of upright", async () => {
  const { bc } = await setUp("dumbbell");
  poseBicepsCurl(bc, 0);
  const shoulder = worldPos(bc.l.s.upperarm);
  const elbow = elbowOf(bc, "l");
  const fore = wristOf(bc, "l").sub(elbow);
  expect(elbow.z - shoulder.z).toBeGreaterThan(0.03);
  // Degrees the forearm is short of upright, leaning forward.
  const short = THREE.MathUtils.radToDeg(Math.atan2(fore.z, fore.y));
  expect(short).toBeGreaterThan(20);
});

test("barbell: the hands keep the bar's width, level and square across, up to the chest", async () => {
  const { root, bc } = await setUp("barbell");
  let widest = 0;
  let narrowest = Infinity;
  for (const d of STEPS) {
    const g = poseBicepsCurl(bc, d);
    const width = g.l.grip.distanceTo(g.r.grip);
    widest = Math.max(widest, width);
    narrowest = Math.min(narrowest, width);
    expect(Math.abs(g.l.grip.y - g.r.grip.y)).toBeLessThan(0.001);
    expect(Math.abs(g.l.grip.z - g.r.grip.z)).toBeLessThan(0.001);
    expect(THREE.MathUtils.radToDeg(Math.acos(Math.min(1, Math.abs(g.l.handle.x))))).toBeLessThan(2);
  }
  expect(widest - narrowest).toBeLessThan(0.002);
  // About shoulder width: within a few centimetres of the shoulder joints'.
  const shoulders = worldPos(bc.l.s.upperarm).distanceTo(worldPos(bc.r.s.upperarm));
  expect(Math.abs(widest - shoulders)).toBeLessThan(0.04);
  // At the top the bar is at the chest: between the nipples' height and the collarbones'.
  const top = poseBicepsCurl(bc, 0).barbell!;
  const neck = worldPos(root.getObjectByName("neck_01")!);
  expect(top.y).toBeGreaterThan(neck.y - 0.25);
  expect(top.y).toBeLessThan(neck.y);
  expect(BICEPS_CURL.highBendBar).toBeGreaterThan(BICEPS_CURL.highBend);
});

test("dumbbells one arm at a time: the waiting arm hangs, nothing touches", async () => {
  const { anatomy, bc, body } = await setUp("dumbbell");
  for (const d of DEPTHS) {
    const g = poseBicepsCurl(bc, d, 1);
    expect(violations(measure(anatomy))).toEqual([]);
    expect(weightToSkin(body, "dumbbell", g)).toBeGreaterThan(MIN_WEIGHT_GAP);
  }
}, 30000);
