// Bulgarian split squat with a dumbbell in each hand, from the owner's reference clip
// (2026-12-01). The left foot is in front, flat on the floor and pointing straight ahead; the
// right foot lies behind on a flat bench, the top of the foot (the laces) on it. The front foot
// stands where the heel reached with the lifter sitting on the bench's end and the front leg
// straight out, so the front foot is about a leg's length from the bench. The arms hang straight
// down, a dumbbell beside each side of the body. The lifter goes straight down until the back knee
// nearly reaches the floor, and back up.
//
// Two ways, from the clip:
// - "quads": the trunk stays upright and the front knee travels forward past the toes, so the front
//   of the thigh does more.
// - "glutes": the trunk leans forward, the front shin stays nearly upright and the hips go back
//   and down, so the buttocks do more.
//
// Depth 0 = standing, 1 = at the bottom, as with the other lifts.

import * as THREE from "three";

import { aim, deg, keepHinge, qx, readRig, rotateWorld, setWorldPos, setWorldQuat, twoBoneIK, worldPos, type Rig } from "./pose";
import { holdArm } from "./pose-curl";
import { readSide, type PressSide } from "./pose-press";

export type SplitSquatWay = "quads" | "glutes";

export const SPLIT_SQUAT = {
  benchTop: 0.45, // metres: a flat bench, about knee height
  benchWidth: 0.28,
  benchLength: 1.1, // metres, running back from its end behind the lifter
  rearOnBench: 0, // metres the back ankle sits in front of the bench's end (behind it if less than 0): over the pad, so the top of the foot lies along it
  rearAnkleUp: 0.1, // metres the back ankle joint sits above the bench's top, laces down
  rearToesUp: 0.058, // and the ball of the foot: the toes' thickness, so the top of the toes just rests on the pad
  stance: 0.1, // metres from the middle to the back foot
  // and to the front foot: in under the body for balance, so the front knee comes in toward the
  // middle a little, the shin still upright seen from the front (owner, 2026-12-01)
  frontStance: 0.06,
  frontKneeTop: 30, // degrees the front knee stays bent at the top, the hips back between the feet: standing tall would stretch the back hip past its range
  thighBelow: 0, // metres the front hip may go below the front knee at the bottom: lower stretches the back hip or folds the front one past its range
  rearKneeLow: 0.14, // metres the back knee joint comes down to at the bottom: its skin a few centimetres off the floor
  ways: {
    // Degrees the front shin leans forward (the knee ahead of the ankle) and the trunk leans forward
    // from upright, standing and at the bottom. The shin's two set where the hips start and end;
    // between them the hips go in a straight line.
    // `tilt`: degrees the pelvis tips forward under an upright trunk (the lower back arching a
    // little), so the back hip can reach behind; leaning, the pelvis tips with the trunk instead.
    quads: { shinTop: 4, shinBottom: 23, leanTop: 4, leanBottom: 10, tilt: 15, neckBack: 0.9 },
    glutes: { shinTop: 2, shinBottom: 10, leanTop: 12, leanBottom: 34, tilt: 0, neckBack: 0.5 },
  } satisfies Record<SplitSquatWay, { shinTop: number; shinBottom: number; leanTop: number; leanBottom: number; tilt: number; neckBack: number }>,
  armOut: 12, // degrees the arms hang out from the shoulders, the dumbbells clear of the thighs
  elbowBend: 6, // degrees the elbows stay bent: not locked, not lifting
  cameraTarget: [0, 0.78, -0.35] as [number, number, number], // between the front foot and the bench, the head in frame
  cameraReach: 1.0,
};

export type SplitSquatRig = {
  rig: Rig;
  l: PressSide;
  r: PressSide;
  way: SplitSquatWay;
  edge: number; // the bench's end nearest the lifter, z
  frontAnkle: THREE.Vector3;
  rearAnkle: THREE.Vector3;
  footLen: number; // metres from the ankle to the ball of the foot
  hipX: number; // the front hip joint's distance out from the middle
  hipsBottom: number; // height of the front hip joint at the bottom, set by the back knee's gap
};

const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);
const X = new THREE.Vector3(1, 0, 0);
const FRONT = new THREE.Vector3(0, 0, 1);

function toRest(rig: Rig) {
  for (const [b, r] of rig.rest) {
    b.quaternion.copy(r.q);
    b.position.copy(r.p);
  }
  rig.pelvis.parent!.updateMatrixWorld(true);
}

// Call once with the body at rest.
export function readSplitSquatRig(root: THREE.Object3D, way: SplitSquatWay): SplitSquatRig {
  const rig = readRig(root);
  const P = SPLIT_SQUAT;
  toRest(rig);
  const front = rig.l;
  // The setup: sitting on the bench's end, the front leg straight out along the floor; the heel
  // lands about a leg's length out from the hip, which sits over the bench's end.
  const frontAnkle = new THREE.Vector3(front.sign * P.frontStance, front.ankle.y, front.ankle.z);
  const edge = frontAnkle.z - front.thighLen - front.shinLen;
  const footLen = worldPos(rig.r.ball).distanceTo(worldPos(rig.r.foot));
  const rearAnkle = new THREE.Vector3(rig.r.sign * P.stance, P.benchTop + P.rearAnkleUp, edge + P.rearOnBench);
  const out: SplitSquatRig = {
    rig,
    l: readSide(root, rig, "l"),
    r: readSide(root, rig, "r"),
    way,
    edge,
    frontAnkle,
    rearAnkle,
    footLen,
    hipX: worldPos(front.thigh).x,
    hipsBottom: 0,
  };
  // The bottom: the hips go down until the back knee is just off the floor.
  let lo = frontAnkle.y;
  let hi = frontAnkle.y + front.shinLen + front.thighLen;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    poseAt(out, 1, mid);
    // Or until the front thigh is a little below level.
    if (worldPos(rig.r.calf).y < P.rearKneeLow || mid < worldPos(rig.l.calf).y - P.thighBelow) lo = mid;
    else hi = mid;
  }
  out.hipsBottom = hi;
  toRest(rig);
  root.updateMatrixWorld(true);
  return out;
}

// Where the front hip joint is, seen from the side: up the front shin leaning `shin` degrees, then
// back up the thigh, at height `y`, or with the knee bent `knee` degrees if no height is given.
function frontHip(ss: SplitSquatRig, shin: number, y: number | null, knee: number) {
  const s = ss.rig.l;
  // The thigh slants in from the hip to the knee over the foot; seen from the side it is that much shorter.
  const thighLen = Math.sqrt(s.thighLen ** 2 - (ss.hipX - ss.frontAnkle.x) ** 2);
  const kneeAt = ss.frontAnkle.clone().addScaledVector(UP.clone().applyAxisAngle(X, deg(shin)), s.shinLen);
  if (y === null) {
    const thighDir = UP.clone().applyAxisAngle(X, -deg(knee - shin));
    return kneeAt.addScaledVector(thighDir, thighLen).setX(ss.hipX);
  }
  const rise = THREE.MathUtils.clamp(y - kneeAt.y, -thighLen, thighLen);
  return new THREE.Vector3(ss.hipX, kneeAt.y + rise, kneeAt.z - Math.sqrt(thighLen ** 2 - rise ** 2));
}

// The body at this share of the way down (`k`, eased), or at the bottom with the front hip joint
// at height `hipsY` if given; returns the front hip joint.
function poseAt(ss: SplitSquatRig, k: number, hipsY: number | null = null) {
  const P = SPLIT_SQUAT;
  const W = P.ways[ss.way];
  const { rig } = ss;
  toRest(rig);
  const lean = W.leanTop + (W.leanBottom - W.leanTop) * k;

  // The trunk leans forward about the hips in one piece, keeping its natural curves; the neck takes
  // most of it back, so the eyes look ahead.
  rotateWorld(rig.pelvis, qx(deg(lean + W.tilt)));
  rotateWorld(rig.spine1, qx(-deg(W.tilt)));
  rotateWorld(rig.neck, qx(-deg(lean * W.neckBack)));

  // The hips travel one straight line, seen from the side, from the top to the bottom (owner,
  // 2026-12-01): the front knee goes wherever the leg's lengths put it. Setting the shin's angle
  // at each depth instead bends the hips' path into a curve.
  const top = frontHip(ss, W.shinTop, null, P.frontKneeTop);
  const bottom = frontHip(ss, W.shinBottom, hipsY ?? ss.hipsBottom, P.frontKneeTop);
  const hip = top.lerp(bottom, hipsY === null ? k : 1);
  setWorldPos(rig.pelvis, worldPos(rig.pelvis).add(hip.clone().sub(worldPos(rig.l.thigh))));

  // The front leg reaches the planted foot, the knee over the toes; the foot flat, pointing ahead.
  const f = rig.l;
  // The knee right over the ankle seen from the front, the shin upright: in the upright plane through
  // the ankle, where the thigh and shin both reach, forward of the line between hip and ankle.
  const hipNow = worldPos(f.thigh);
  const thighIn = Math.sqrt(Math.max(0, f.thighLen ** 2 - (hipNow.x - ss.frontAnkle.x) ** 2));
  const a = new THREE.Vector2(hipNow.z, hipNow.y);
  const c = new THREE.Vector2(ss.frontAnkle.z, ss.frontAnkle.y);
  const d = Math.min(a.distanceTo(c), thighIn + f.shinLen - 1e-4);
  const along = (thighIn ** 2 - f.shinLen ** 2 + d ** 2) / (2 * d);
  const across = Math.sqrt(Math.max(0, thighIn ** 2 - along ** 2));
  const u = c.clone().sub(a).normalize();
  const n = new THREE.Vector2(u.y, -u.x); // to the front of the line from hip down to ankle
  if (n.x < 0) n.negate();
  const k2 = a.clone().addScaledVector(u, along).addScaledVector(n, across);
  const kneeAim = new THREE.Vector3(ss.frontAnkle.x, k2.y, k2.x).sub(hipNow);
  twoBoneIK(f.thigh, f.calf, f.foot, f.thighLen, f.shinLen, ss.frontAnkle, kneeAim);
  keepHinge(f, ss.frontAnkle);
  setWorldQuat(f.foot, ss.l.footRest.clone());
  setWorldQuat(f.ball, ss.l.toesRest.clone());

  // The back leg reaches the foot on the bench, the knee pointing down to the floor; the foot lies
  // pointed back along the bench, laces down, the toes on the pad.
  const b = rig.r;
  twoBoneIK(b.thigh, b.calf, b.foot, b.thighLen, b.shinLen, ss.rearAnkle, DOWN.clone().addScaledVector(FRONT, 0.3));
  keepHinge(b, ss.rearAnkle);
  const drop = ss.rearAnkle.y - P.benchTop - P.rearToesUp;
  const toes = ss.rearAnkle.clone().add(new THREE.Vector3(0, -drop, -Math.sqrt(Math.max(0, ss.footLen ** 2 - drop ** 2))));
  aim(b.foot, b.ball, toes);
  return hip;
}

export const splitSquatEase = (depth: number) => 0.5 * THREE.MathUtils.smoothstep(depth, 0, 1) + 0.5 * depth;

export function poseSplitSquat(ss: SplitSquatRig, depth: number) {
  const P = SPLIT_SQUAT;
  poseAt(ss, splitSquatEase(depth));

  // The arms hang straight down from the shoulders, whatever the trunk's lean, a dumbbell in each
  // hand, palms facing in.
  const out = [ss.l, ss.r].map((a) => {
    const { sign } = a.s;
    const upper = new THREE.Vector3(sign * Math.sin(deg(P.armOut)), -Math.cos(deg(P.armOut)), 0);
    const hinge = X.clone().addScaledVector(upper, -X.dot(upper)).normalize();
    return holdArm(a, upper, hinge, upper, P.elbowBend, FRONT);
  });
  return { l: out[0], r: out[1] };
}
