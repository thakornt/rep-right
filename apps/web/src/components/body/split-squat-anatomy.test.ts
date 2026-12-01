// The 3D Bulgarian split squat must stay a pose a real body can make through the whole lift, both
// ways, and follow the owner's reference clip (2026-12-01): the front foot planted flat about a
// leg's length from the bench, the back foot's laces on the bench, straight down until the back knee
// is near the floor. Upright, the front knee travels forward past the toes; leaning, the shin stays
// nearly upright and the hips go back.

import * as THREE from "three";
import { describe, expect, test } from "vitest";

import { measure, readAnatomy, violations } from "./anatomy";
import { contact, readBody, type Body } from "./contact";
import { loadBody } from "./load-body";
import { worldPos } from "./pose";
import { SPLIT_SQUAT, poseSplitSquat, readSplitSquatRig, type SplitSquatWay } from "./pose-split-squat";

const ARMPIT_FOLD = 0.055; // as the other lifts: the arm's skin folding over the side of the chest
const THROUGH = 0.01;
const FLOOR = 0.01;
const MAX_FOOT_LIFT = 0.012; // metres the front sole may float above the floor: planted
const BENCH_SINK = 0.01; // metres the back foot's skin may press into the bench's pad
const MAX_BACK_KNEE = 0.22; // metres: the back knee joint comes down near the floor at the bottom
const MIN_BACK_KNEE_SKIN = 0.02; // metres the back knee's skin stays off the floor
const MAX_HIP_OFF_LINE = 0.002; // metres the hips may stray from the straight line between top and bottom (owner, 2026-12-01)
const DEPTHS = Array.from({ length: 11 }, (_, i) => i / 10);

async function setUp(way: SplitSquatWay) {
  // A fresh body for each way: the rig reads its rest from the body as it is.
  const root = await loadBody();
  const anatomy = readAnatomy(root);
  const split = readSplitSquatRig(root, way);
  const body = readBody(root);
  return { root, anatomy, split, body };
}

function skin(body: Body, parts: string[]) {
  const p = new THREE.Vector3();
  const out: THREE.Vector3[] = [];
  body.part.forEach((part, i) => {
    if (parts.includes(part)) out.push(body.mesh.getVertexPosition(i, p).applyMatrix4(body.mesh.matrixWorld).clone());
  });
  return out;
}

const shinLean = (root: THREE.Object3D, s: "l" | "r") => {
  const knee = worldPos(root.getObjectByName(`calf_${s}`)!);
  const ankle = worldPos(root.getObjectByName(`foot_${s}`)!);
  return THREE.MathUtils.radToDeg(Math.atan2(knee.z - ankle.z, knee.y - ankle.y));
};

describe.each(["quads", "glutes"] as const)("Bulgarian split squat, %s", (way) => {
  test("every depth: joints in range, no skin through skin, front foot planted, back foot on the bench", async () => {
    const { anatomy, split, body } = await setUp(way);
    const problems: string[] = [];
    for (const depth of DEPTHS) {
      poseSplitSquat(split, depth);
      for (const v of violations(measure(anatomy))) problems.push(`${depth}: ${v.joint} ${v.value.toFixed(0)} (${v.min}..${v.max})`);
      const c = contact(body);
      for (const t of c.through) {
        const allowed = t.pair.endsWith("/core") ? ARMPIT_FOLD : THROUGH;
        if (t.depth > allowed) problems.push(`${depth}: ${t.pair} ${(t.depth * 100).toFixed(1)} cm through`);
      }
      if (c.floor > FLOOR) problems.push(`${depth}: skin ${(c.floor * 100).toFixed(1)} cm under the floor`);
      const front = skin(body, ["legL"]);
      const sole = Math.min(...front.map((p) => p.y));
      if (sole > MAX_FOOT_LIFT) problems.push(`${depth}: front foot ${(sole * 100).toFixed(1)} cm off the floor`);
      // The back foot rests on the bench's pad, pressing in no more than a centimetre.
      const onBench = skin(body, ["legR"]).filter((p) => p.z < split.edge + 0.02 && Math.abs(p.x - split.rearAnkle.x) < SPLIT_SQUAT.benchWidth / 2);
      const low = Math.min(...onBench.map((p) => p.y));
      if (low < SPLIT_SQUAT.benchTop - BENCH_SINK) problems.push(`${depth}: back foot ${((SPLIT_SQUAT.benchTop - low) * 100).toFixed(1)} cm into the bench`);
      if (low > SPLIT_SQUAT.benchTop + 0.02) problems.push(`${depth}: back foot ${((low - SPLIT_SQUAT.benchTop) * 100).toFixed(1)} cm above the bench`);
    }
    expect(problems.join("; ")).toBe("");
  }, 30000); // 11 depths, each skinned in full

  test("the hips go down one straight line, seen from the side", async () => {
    const { root, split } = await setUp(way);
    const hipAt = (d: number) => {
      poseSplitSquat(split, d);
      return worldPos(root.getObjectByName("thigh_l")!).setX(0);
    };
    const top = hipAt(0);
    const line = hipAt(1).sub(top).normalize();
    let worst = 0;
    for (let i = 0; i <= 100; i++) {
      const w = hipAt(i / 100).sub(top);
      worst = Math.max(worst, w.addScaledVector(line, -w.dot(line)).length());
    }
    expect(worst).toBeLessThan(MAX_HIP_OFF_LINE);
  });

  test("seen from the front, the front knee comes in toward the middle over an upright shin", async () => {
    const { root, split } = await setUp(way);
    const p = (n: string) => worldPos(root.getObjectByName(n)!);
    for (const d of DEPTHS) {
      poseSplitSquat(split, d);
      const knee = p("calf_l");
      const ankle = p("foot_l");
      const hip = p("thigh_l");
      // The shin upright: the knee within a centimetre of over the ankle, side to side.
      expect(Math.abs(knee.x - ankle.x)).toBeLessThan(0.01);
      // The knee nearer the middle than the hip.
      expect(hip.x - knee.x).toBeGreaterThan(0.03);
    }
  });

  test("at the bottom the back knee is near the floor, without touching it", async () => {
    const { root, split, body } = await setUp(way);
    poseSplitSquat(split, 1);
    expect(worldPos(root.getObjectByName("calf_r")!).y).toBeLessThan(MAX_BACK_KNEE);
    const knee = worldPos(root.getObjectByName("calf_r")!);
    const kneeSkin = skin(body, ["legR"]).filter((p) => p.distanceTo(knee) < 0.08);
    expect(Math.min(...kneeSkin.map((p) => p.y))).toBeGreaterThan(MIN_BACK_KNEE_SKIN);
  });
});

test("upright, the front knee travels past the toes; leaning, the shin stays nearly upright and the hips go back", async () => {
  const q = await setUp("quads");
  poseSplitSquat(q.split, 1);
  const quadShin = shinLean(q.root, "l");
  const quadKneePast = worldPos(q.root.getObjectByName("calf_l")!).z - worldPos(q.root.getObjectByName("ball_l")!).z;
  const quadHips = worldPos(q.root.getObjectByName("thigh_l")!).z;
  const g = await setUp("glutes");
  poseSplitSquat(g.split, 1);
  const gluteShin = shinLean(g.root, "l");
  const gluteHips = worldPos(g.root.getObjectByName("thigh_l")!).z;
  expect(quadKneePast).toBeGreaterThan(0.03);
  expect(gluteShin).toBeLessThan(12);
  expect(quadShin - gluteShin).toBeGreaterThan(12);
  expect(quadHips - gluteHips).toBeGreaterThan(0.08);
});
