// Biceps curl, from the owner's two reference clips (2026-12-15): a barbell curl, and a dumbbell
// curl lifted one arm at a time. The body stands still and tall, with no rocking or leaning back to
// swing the weight up: the elbow is the only joint that moves. The upper arm stays where it is all
// the way. With dumbbells it is a little forward of the side from the start, so the biceps is
// stretched at the bottom and still working at the top. The palms face forward and up the whole
// time, turned by the forearm, with the wrist straight.
//
// The moving point is the hand, and its path is an arc about the elbow, which stays put: the
// forearm turns about the elbow's hinge and nothing else moves.
//
// With a bar, both hands hold it about shoulder width apart. Each upper arm hangs straight down
// from its shoulder, a little forward, so the forearm swings up in the upright plane through the
// shoulder and the hands keep the bar's width all the way. The bar comes up to the chest.
//
// Depth 0 = curled to the top, 1 = arms down, as with the hammer curl.

import * as THREE from "three";

import { enableForearmTwist } from "./arm-twist";
import { readGrip } from "./grip";
import { BAR_RADIUS, deg, rotateWorld, worldPos, worldQuat } from "./pose";
import { holdArm, readCurlRig, standFeet, type CurlRig } from "./pose-curl";
import type { PressSide } from "./pose-press";

export type BicepsCurlTool = "dumbbell" | "barbell";

export const BICEPS_CURL = {
  armOut: 12, // degrees each dumbbell arm hangs out from the trunk, the dumbbell clear of the thigh
  elbowForward: 10, // degrees the upper arm is forward of hanging straight down with dumbbells, the same all the way: the elbow pushed a little forward (owner's clip)
  elbowForwardBar: 5, // and with a bar: the elbows by the sides, as the bar clip asks
  lowBend: 8, // degrees the elbow stays bent at the bottom: not locked
  highBend: 125, // degrees at the top with dumbbells: the forearm stops short of upright, where the biceps would stop working (owner's clip)
  highBendBar: 135, // and with a bar: up to the chest (owner's clip)
  stance: 0.12, // metres from the middle to each ankle
  toeOut: 8, // degrees
  barDiagonal: 0, // degrees the bar lies across the palm from the knuckles' line
  bicepsBulge: 0.01, // metres the front of the upper arm swells at the top, as in the hammer curl
  bicepsFrom: 30, // degrees of elbow bend where it starts to swell
  bicepsFull: 120, // degrees where it is fully swollen
  barLength: 1.5, // metres
  plateRadius: 0.17, // metres: a small plate
  plateWidth: 0.04,
  plateAt: 0.6, // metres from the middle to each plate's middle
  cameraTarget: [0, 0.95, 0.05] as [number, number, number],
  cameraReach: 0.82, // metres either side of the middle the bar reaches, with a margin
};

type Side = PressSide & { bar: ReturnType<typeof readGrip>; barEnd: number };
export type BicepsCurlRig = { curl: CurlRig; tool: BicepsCurlTool; l: Side; r: Side };

const X = new THREE.Vector3(1, 0, 0);

// Call once with the body at rest.
export function readBicepsCurlRig(root: THREE.Object3D, tool: BicepsCurlTool): BicepsCurlRig {
  // With the palms turned forward, the forearm's turn spreads along it rather than twisting the skin
  // at the elbow (owner, 2026-12-15).
  enableForearmTwist(root);
  const curl = readCurlRig(root);
  const side = (a: PressSide, tag: "l" | "r"): Side => {
    const bar = readGrip(root, curl.rig.skin, tag, BAR_RADIUS, BICEPS_CURL.barDiagonal);
    // Which way along the bar's axis points out of the hand toward the thumb, read at rest.
    const thumbSide = worldPos(root.getObjectByName(`index_01_${tag}`)!).sub(worldPos(root.getObjectByName(`pinky_01_${tag}`)!));
    return { ...a, bar, barEnd: Math.sign(bar.dir().dot(thumbSide)) || 1 };
  };
  return { curl, tool, l: side(curl.l, "l"), r: side(curl.r, "r") };
}

// Degrees the elbow is bent at this depth.
export function bicepsCurlBend(tool: BicepsCurlTool, depth: number) {
  const P = BICEPS_CURL;
  const high = tool === "barbell" ? P.highBendBar : P.highBend;
  return high + (P.lowBend - high) * depth;
}

// Metres the biceps swells at this depth.
export function bicepsCurlBulge(tool: BicepsCurlTool, depth: number) {
  const P = BICEPS_CURL;
  return P.bicepsBulge * THREE.MathUtils.smoothstep(bicepsCurlBend(tool, depth), P.bicepsFrom, P.bicepsFull);
}

// Where each upper arm points, the same all the way: down, out a little with dumbbells, forward a little.
export function bicepsCurlUpper(tool: BicepsCurlTool, sign: number) {
  const P = BICEPS_CURL;
  const out = tool === "barbell" ? 0 : P.armOut;
  const forward = tool === "barbell" ? P.elbowForwardBar : P.elbowForward;
  return new THREE.Vector3(sign * Math.sin(deg(out)), -Math.cos(deg(out)), 0).applyAxisAngle(X, -deg(forward));
}

// The hand on the bar: the forearm turns and the wrist bends sideways by as little as it takes for
// the bar to lie square across, level. The wrist does not turn: turning the hand belongs to the forearm.
function squareOnBar(a: Side) {
  const s = a.s;
  const fore = worldPos(s.hand).sub(worldPos(s.lowerarm)).normalize();
  const want = new THREE.Vector3(a.s.sign * a.barEnd, 0, 0); // toward the thumb, out to the side
  const foreRest = s.lowerarm.quaternion.clone();
  const handRest = s.hand.quaternion.clone();
  const place = (turn: number, side: number) => {
    s.lowerarm.quaternion.copy(foreRest);
    s.hand.quaternion.copy(handRest);
    s.lowerarm.updateMatrixWorld(true);
    rotateWorld(s.lowerarm, new THREE.Quaternion().setFromAxisAngle(fore, turn));
    const radial = a.radial.clone().applyQuaternion(worldQuat(s.lowerarm));
    radial.addScaledVector(fore, -radial.dot(fore)).normalize();
    const palm = fore.clone().cross(radial).normalize();
    rotateWorld(s.hand, new THREE.Quaternion().setFromAxisAngle(palm, side));
  };
  const miss = (turn: number, side: number) => {
    place(turn, side);
    return a.bar.dir().sub(want);
  };
  let turn = 0;
  let side = 0;
  for (let k = 0; k < 30; k++) {
    const e = miss(turn, side);
    const h = 1e-4;
    const jt = miss(turn + h, side).sub(e).divideScalar(h);
    const js = miss(turn, side + h).sub(e).divideScalar(h);
    const [a11, a12, a22] = [jt.dot(jt), jt.dot(js), js.dot(js)];
    const [b1, b2] = [-jt.dot(e), -js.dot(e)];
    const det = a11 * a22 - a12 * a12;
    if (Math.abs(det) < 1e-12) break;
    const dt = (a22 * b1 - a12 * b2) / det;
    const ds = (a11 * b2 - a12 * b1) / det;
    const step = Math.min(1, 0.2 / Math.max(Math.abs(dt), Math.abs(ds), 1e-9));
    turn += dt * step;
    side += ds * step;
  }
  place(turn, side);
  a.bar.close();
}

// The right arm matches the left unless given its own depth (dumbbells, one arm at a time).
export function poseBicepsCurl(bc: BicepsCurlRig, depth: number, depthR = depth) {
  const P = BICEPS_CURL;
  const { rig } = bc.curl;
  for (const [b, r] of rig.rest) {
    b.quaternion.copy(r.q);
    b.position.copy(r.p);
  }
  rig.pelvis.parent!.updateMatrixWorld(true);

  const barbell = bc.tool === "barbell";
  const held = [bc.l, bc.r].map((a, i) => {
    standFeet(a, P.stance, P.toeOut);
    const upper = bicepsCurlUpper(bc.tool, a.s.sign);
    // The elbow's hinge runs across the body; the forearm swings forward and up from the upper arm's line.
    const hinge = X.clone().addScaledVector(upper, -X.dot(upper)).normalize();
    const bend = bicepsCurlBend(bc.tool, barbell || i === 0 ? depth : depthR);
    // Palms forward and up: the thumbs out along the elbow's hinge, so the forearm keeps one turn all
    // the way. Turning the thumbs fixed in the room instead twists the forearm as it comes up.
    const thumbs = hinge.clone().multiplyScalar(a.s.sign);
    const out = holdArm(a, upper, hinge, upper, bend, thumbs);
    if (!barbell) return out;
    squareOnBar(a);
    return { grip: a.bar.held(), handle: a.bar.dir() };
  });
  const bar = barbell ? held[0].grip.clone().add(held[1].grip).multiplyScalar(0.5) : undefined;
  return { l: held[0], r: held[1], barbell: bar };
}
