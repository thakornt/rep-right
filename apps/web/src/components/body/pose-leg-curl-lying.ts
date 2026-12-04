// Lying leg curl machine: face down on a flat bench, the hips and thighs on it, the knees just past
// its end so the kneecaps are off it and in line with the machine's pivot, the pad behind the
// ankles, the hands holding the handles just in front of the bench. The knee bends from nearly
// straight, pulling the heels up toward the buttocks, the ankle on an arc about the knee (the
// lever's arc). The hips stay pressed into the bench; nothing else moves.
//
// Depth 0 = the knees bent (the work done), 1 = the legs nearly straight, as with the other lifts.

import * as THREE from "three";

import { readBody } from "./contact";
import { aim, deg, keepHinge, qx, readRig, rotateWorld, setWorldPos, setWorldQuat, twoBoneIK, worldPos, worldQuat, type Rig } from "./pose";
import { frame, readSide, turnTo, type PressSide } from "./pose-press";

export const LEG_CURL_LYING = {
  kneeStraight: 8, // degrees the knee is still bent at the start: nearly straight, not locked
  kneeBent: 110, // degrees it bends at the top of the curl: the heels well up toward the buttocks, short of the hip lifting
  hipHeight: 0.62, // metres of the hip joints above the floor, lying on the bench
  stance: 0.1, // metres from the middle to each knee: hip width, the legs parallel
  benchEndAt: 0.86, // share of the thigh from the hip where the bench ends: just above the knee, the kneecap off it
  benchFrontAt: 0.1, // metres past the shoulder joints, toward the head, where the bench ends: under the upper chest
  benchWidth: 0.32, // metres
  benchThick: 0.08,
  calfBack: 0.045, // metres from the shin's line to the back of the leg, just above the heel
  padAt: 0.86, // share of the shin from the knee where the pad sits: behind the ankle, above the heel
  padRadius: 0.045,
  padWidth: 0.36,
  pivotOut: 0.27, // metres from the middle to the pivot, outside the right knee
  handOut: 0.22, // metres from the middle to each wrist: just outside the bench's sides
  handAhead: 0.2, // metres the wrist sits ahead of the shoulder joint, toward the head: under the front of the bench
  handDrop: 0.12, // metres the wrist sits below the bench's top: the handles just under its front, the elbows bent
  handleLength: 0.16, // metres, running across, out from the bench's side
  cameraTarget: [0, 0.55, -0.05] as [number, number, number],
  cameraReach: 1.0,
};

export type LyingLegCurlRig = {
  rig: Rig;
  l: PressSide;
  r: PressSide;
  benchTop: number; // height of the bench's top
  benchEnd: number; // z where it ends, by the knees
  benchFront: number; // z where it ends, under the chest
  knee: THREE.Vector3; // the knee joint: the machine's pivot lines up with it
  handles: { at: THREE.Vector3; dir: THREE.Vector3 }[];
};

const HEAD = new THREE.Vector3(0, 0, 1); // the body lies along z, head toward +z, face down

function toRest(rig: Rig) {
  for (const [b, r] of rig.rest) {
    b.quaternion.copy(r.q);
    b.position.copy(r.p);
  }
  rig.pelvis.parent!.updateMatrixWorld(true);
}

// Call once with the body at rest.
export function readLyingLegCurlRig(root: THREE.Object3D): LyingLegCurlRig {
  const rig = readRig(root);
  const P = LEG_CURL_LYING;
  const out: LyingLegCurlRig = {
    rig,
    l: readSide(root, rig, "l"),
    r: readSide(root, rig, "r"),
    benchTop: 0,
    benchEnd: 0,
    benchFront: 0,
    knee: new THREE.Vector3(),
    handles: [],
  };
  // Lay the body down, then fit the bench under the front of the trunk and thighs.
  poseLyingLegCurl(out, 1);
  const body = readBody(root);
  const p = new THREE.Vector3();
  const hip = worldPos(rig.l.thigh);
  out.benchEnd = hip.z - rig.l.thighLen * P.benchEndAt;
  out.benchFront = worldPos(out.l.s.upperarm).z + P.benchFrontAt;
  let top = Infinity;
  body.part.forEach((part, i) => {
    if (part === "armL" || part === "armR" || part === "none") return;
    body.mesh.getVertexPosition(i, p).applyMatrix4(body.mesh.matrixWorld);
    if (p.z > out.benchEnd && p.z < out.benchFront && Math.abs(p.x) < P.benchWidth / 2) top = Math.min(top, p.y);
  });
  out.benchTop = top;
  out.knee = worldPos(rig.l.calf).setX(0);
  const held = poseLyingLegCurl(out, 1);
  out.handles = [held.l, held.r].map((h) => ({ at: h.grip.clone(), dir: h.handle.clone() }));
  toRest(rig);
  return out;
}

export const lyingKneeBendAt = (depth: number) =>
  LEG_CURL_LYING.kneeBent + (LEG_CURL_LYING.kneeStraight - LEG_CURL_LYING.kneeBent) * depth;

export function poseLyingLegCurl(curl: LyingLegCurlRig, depth: number) {
  const { rig } = curl;
  const P = LEG_CURL_LYING;
  toRest(rig);

  // Face down along the bench, head toward +z, in one straight piece; the head in line, the eyes
  // to the floor.
  setWorldPos(rig.pelvis, new THREE.Vector3(0, P.hipHeight, 0));
  rotateWorld(rig.pelvis, qx(deg(90)));

  // The thighs lie along the bench; the shins turn up about the knees.
  const bend = deg(lyingKneeBendAt(depth));
  const thighDir = HEAD.clone().negate();
  const shinDir = new THREE.Vector3(0, Math.sin(bend), -Math.cos(bend));
  // The back of the leg: square to the shin, on the side away from the knee's front.
  const shinBack = new THREE.Vector3(0, Math.cos(bend), Math.sin(bend));
  let pad = new THREE.Vector3();
  for (const a of [curl.l, curl.r]) {
    const s = a.s;
    const hip = worldPos(s.thigh);
    const knee = hip.clone().setX(s.sign * P.stance).addScaledVector(thighDir, s.thighLen);
    const ankle = knee.clone().addScaledVector(shinDir, s.shinLen);
    twoBoneIK(s.thigh, s.calf, s.foot, s.thighLen, s.shinLen, ankle, new THREE.Vector3(0, -1, -1));
    keepHinge(s, ankle);
    pad = worldPos(s.calf).addScaledVector(shinDir, s.shinLen * P.padAt).addScaledVector(shinBack, P.calfBack + P.padRadius).setX(0);
  }

  // The hands hold the handles just under the front of the bench, outside it, the elbows bent and
  // pointing down and out. Each handle runs across, out from the bench's side, square to the
  // forearm, the thumb toward the middle. The handle goes where the fist is.
  const hands = [curl.l, curl.r].map((a) => {
    const s = a.s;
    const along = new THREE.Vector3(-s.sign, 0, 0);
    const shoulder = worldPos(s.upperarm);
    // The bench's top is only known once fitted; before that the hands go where they will be.
    const top = curl.benchTop || shoulder.y - 0.1;
    const wrist = new THREE.Vector3(s.sign * P.handOut, top - P.handDrop, shoulder.z + P.handAhead);
    twoBoneIK(s.upperarm, s.lowerarm, s.hand, a.upperLen, a.foreLen, wrist, new THREE.Vector3(s.sign * 0.6, -1, -0.4));
    const fore = wrist.clone().sub(worldPos(s.lowerarm)).normalize();
    const long = fore.clone().addScaledVector(along, -fore.dot(along)).normalize();
    let handQ = frame(long, along).multiply(a.handFrame.clone().invert()).multiply(a.handRest);
    setWorldQuat(s.hand, handQ);
    a.grip.close();
    const hole = a.grip.dir();
    if (hole.dot(along) < 0) hole.negate();
    rotateWorld(s.hand, new THREE.Quaternion().setFromUnitVectors(hole.normalize(), along));
    handQ = worldQuat(s.hand);
    const elbow = worldPos(s.lowerarm);
    const upper = elbow.clone().sub(shoulder).normalize();
    // The elbow is a hinge: square the upper arm to the arm's plane.
    turnTo(s.upperarm, a.hinge, upper, fore.clone().cross(upper).normalize());
    aim(s.lowerarm, s.hand, wrist);
    // The forearm turns the thumb toward the middle; the wrist takes up the rest.
    turnTo(s.lowerarm, a.radial, worldPos(s.hand).sub(worldPos(s.lowerarm)).normalize(), along);
    setWorldQuat(s.hand, handQ);
    a.grip.close();
    return { grip: a.grip.at(), handle: a.grip.dir() };
  });
  return { l: hands[0], r: hands[1], pad };
}
