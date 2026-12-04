// Standing leg curl on a home multi-gym's leg station, from the owner's reference photos
// (2026-12-04): the leg extension's lever, worked standing. The lifter stands facing the seat, one
// leg at a time, the knee in line with the lever's pivot, the front of the thigh against the upper
// roller at the seat's front, the lower roller behind the ankle. Bending the knee swings the heel
// back and up, pushing the lever the same way the shin does in the extension.
//
// The lever sits in the middle of the machine with a roller each side of it. The working leg uses
// the roller on the far side, the other leg's side, so the body stands off to that side and the
// standing leg is outside the machine: the lever and the other roller rise past it, not into it
// (owner, 2026-12-04). The working leg here is the left, as in the photo: it takes the roller on the
// lifter's right of the lever. The standing foot is on a weight plate, so the knee is as high as
// the pivot.
//
// The body from the chest down to the working knee leans toward the machine in one straight line,
// as in the photos (owner, 2026-12-04): the working hip stays straight, the thigh in line with the
// trunk, resting on the upper roller, and the standing leg slants back to the plate.
//
// The moving point is the ankle, on an arc about the knee (the lever's arc). The hips and
// everything else stay still.
//
// Depth 0 = the knee bent (the work done), 1 = the leg nearly straight, as with the other lifts.

import * as THREE from "three";

import { readBody } from "./contact";
import { aim, deg, keepHinge, qx, readRig, rotateWorld, setWorldPos, setWorldQuat, twoBoneIK, worldPos, worldQuat, type Rig } from "./pose";
import { frame, readSide, turnTo, type PressSide } from "./pose-press";

export const LEG_CURL_STANDING = {
  kneeStraight: 5, // degrees the knee is still bent at the start: nearly straight, not locked
  kneeBent: 95, // degrees it bends at the top: the shin past level, as in the photo
  lean: 20, // degrees the line from the working knee up through the hips to the chest leans toward the machine, from upright
  headUp: 0.5, // share of the lean the neck takes back, so the eyes look ahead rather than down
  plate: 0.025, // metres: the weight plate under the standing foot
  plateRadius: 0.13,
  calfBack: 0.045, // metres from the shin's line to the back of the leg, just above the heel
  padAt: 0.86, // share of the shin from the knee where the lower roller sits: behind the ankle
  padRadius: 0.045,
  thighPadAbove: 0.1, // metres above the knee joint where the upper roller meets the front of the thigh
  rollerLength: 0.16, // metres: each roller, one each side of the lever
  rollerInset: 0.03, // metres from the lever's middle to where each roller starts
  ankleIn: 0.13, // metres from the lever's middle to the working ankle, along its roller: toward the roller's free end
  handOut: 0.2, // metres from the middle to each wrist, on the grab bar
  handUp: 0.3, // metres the wrists sit above the hip joints
  handAhead: 0.36, // metres the wrists sit ahead of the shoulder joints, toward the machine
  cameraTarget: [0.05, 0.75, 0.15] as [number, number, number],
  cameraReach: 1.0,
};

export type StandingLegCurlRig = {
  rig: Rig;
  l: PressSide;
  r: PressSide;
  lift: number; // metres the whole body is raised: onto the plate
  knee: THREE.Vector3; // the working knee: the lever's pivot lines up with it
  lever: number; // x of the lever's middle
  thighPad: THREE.Vector3; // the upper roller's axis, in front of the working thigh
  plateAt: THREE.Vector3; // the plate's middle, under the standing foot, on the floor
  handles: { at: THREE.Vector3; dir: THREE.Vector3 }[];
};

function toRest(rig: Rig) {
  for (const [b, r] of rig.rest) {
    b.quaternion.copy(r.q);
    b.position.copy(r.p);
  }
  rig.pelvis.parent!.updateMatrixWorld(true);
}

// Call once with the body at rest.
export function readStandingLegCurlRig(root: THREE.Object3D): StandingLegCurlRig {
  const rig = readRig(root);
  const P = LEG_CURL_STANDING;
  toRest(rig);
  // At rest the body stands; raise it so the soles are on the plate's top.
  const body = readBody(root);
  const p = new THREE.Vector3();
  let sole = Infinity;
  body.part.forEach((_, i) => {
    sole = Math.min(sole, body.mesh.getVertexPosition(i, p).applyMatrix4(body.mesh.matrixWorld).y);
  });
  const out: StandingLegCurlRig = {
    rig,
    l: readSide(root, rig, "l"),
    r: readSide(root, rig, "r"),
    lift: P.plate - sole,
    knee: new THREE.Vector3(),
    lever: 0,
    thighPad: new THREE.Vector3(),
    plateAt: new THREE.Vector3(),
    handles: [],
  };
  out.plateAt = worldPos(rig.r.foot).setY(0);
  // The straight leg puts the knee where the pivot is, and the lever beside it.
  const held = poseStandingLegCurl(out, 1);
  out.knee = worldPos(rig.l.calf);
  out.lever = out.knee.x + P.ankleIn;
  out.handles = [held.l, held.r].map((h) => ({ at: h.grip.clone(), dir: h.handle.clone() }));
  // The upper roller rests on the front of the working thigh, just above the knee.
  let front = -Infinity;
  body.part.forEach((part, i) => {
    if (part !== "legL") return;
    body.mesh.getVertexPosition(i, p).applyMatrix4(body.mesh.matrixWorld);
    if (Math.abs(p.y - (out.knee.y + P.thighPadAbove)) < 0.02) front = Math.max(front, p.z);
  });
  out.thighPad = new THREE.Vector3(out.lever - P.rollerInset - P.rollerLength / 2, out.knee.y + P.thighPadAbove, front + P.padRadius);
  toRest(rig);
  return out;
}

export const standingKneeBendAt = (depth: number) =>
  LEG_CURL_STANDING.kneeBent + (LEG_CURL_STANDING.kneeStraight - LEG_CURL_STANDING.kneeBent) * depth;

export function poseStandingLegCurl(curl: StandingLegCurlRig, depth: number) {
  const { rig } = curl;
  const P = LEG_CURL_STANDING;
  toRest(rig);

  // Standing on the plate, facing the machine (+z). The standing foot stays where it stood.
  const standAnkle = worldPos(rig.r.foot).setY(worldPos(rig.r.foot).y + curl.lift);
  const standFoot = worldQuat(rig.r.foot);
  setWorldPos(rig.pelvis, worldPos(rig.pelvis).setY(worldPos(rig.pelvis).y + curl.lift));
  const s = curl.l.s;
  // Where the working knee is, upright: the pivot.
  const knee = worldPos(s.thigh).add(new THREE.Vector3(0, -s.thighLen, 0));

  // The trunk and the working thigh lean forward together about the knee, in one line.
  const lean = deg(P.lean);
  rotateWorld(rig.pelvis, qx(lean));
  rotateWorld(rig.neck, qx(-lean * P.headUp));
  const thighDir = new THREE.Vector3(0, -Math.cos(lean), -Math.sin(lean)); // hip to knee
  const hipWant = knee.clone().addScaledVector(thighDir, -s.thighLen);
  setWorldPos(rig.pelvis, worldPos(rig.pelvis).add(hipWant.sub(worldPos(s.thigh))));

  // The spine at rest leans back a little over the hips; bend the lower back forward by that much,
  // so the hip-to-chest line lies on the thigh's.
  // The lower back turns above the hip joints, so a few passes close the gap.
  for (let i = 0; i < 4; i++) {
    const hip = worldPos(s.thigh);
    const chest = worldPos(rig.spine3);
    rotateWorld(rig.spine1, qx(lean - Math.atan2(chest.z - hip.z, chest.y - hip.y)));
  }

  // The standing leg reaches back down to its foot on the plate, the foot flat.
  const r = rig.r;
  twoBoneIK(r.thigh, r.calf, r.foot, r.thighLen, r.shinLen, standAnkle, new THREE.Vector3(0, 0, 1));
  keepHinge(r, standAnkle);
  setWorldQuat(r.foot, standFoot);

  // The shin turns back about the knee from the thigh's line.
  const bend = lean + deg(standingKneeBendAt(depth));
  const shinDir = new THREE.Vector3(0, -Math.cos(bend), -Math.sin(bend));
  // The back of the leg: square to the shin, away from the knee's front.
  const shinBack = new THREE.Vector3(0, Math.sin(bend), -Math.cos(bend));
  const ankle = knee.clone().addScaledVector(shinDir, s.shinLen);
  twoBoneIK(s.thigh, s.calf, s.foot, s.thighLen, s.shinLen, ankle, new THREE.Vector3(0, 0, 1));
  keepHinge(s, ankle);
  const lever = curl.lever || knee.x + P.ankleIn;
  const pad = worldPos(s.calf)
    .addScaledVector(shinDir, s.shinLen * P.padAt)
    .addScaledVector(shinBack, P.calfBack + P.padRadius)
    .setX(lever - P.rollerInset - P.rollerLength / 2);

  // The hands hold a bar across the top of the machine's back pad, ahead of the chest, the elbows
  // bent and pointing down. The bar runs across, the thumbs toward the middle. The bar goes where
  // the fists are.
  const hands = [curl.l, curl.r].map((a) => {
    const t = a.s;
    const along = new THREE.Vector3(-t.sign, 0, 0);
    const shoulder = worldPos(t.upperarm);
    const wrist = new THREE.Vector3(t.sign * P.handOut, worldPos(rig.pelvis).y + P.handUp, shoulder.z + P.handAhead);
    twoBoneIK(t.upperarm, t.lowerarm, t.hand, a.upperLen, a.foreLen, wrist, new THREE.Vector3(t.sign * 0.5, -1, -0.3));
    const fore = wrist.clone().sub(worldPos(t.lowerarm)).normalize();
    const long = fore.clone().addScaledVector(along, -fore.dot(along)).normalize();
    let handQ = frame(long, along).multiply(a.handFrame.clone().invert()).multiply(a.handRest);
    setWorldQuat(t.hand, handQ);
    a.grip.close();
    const hole = a.grip.dir();
    if (hole.dot(along) < 0) hole.negate();
    const turn = new THREE.Quaternion().setFromUnitVectors(hole.normalize(), along);
    setWorldQuat(t.hand, turn.multiply(worldQuat(t.hand)));
    handQ = worldQuat(t.hand);
    const elbow = worldPos(t.lowerarm);
    const upper = elbow.clone().sub(shoulder).normalize();
    turnTo(t.upperarm, a.hinge, upper, fore.clone().cross(upper).normalize());
    aim(t.lowerarm, t.hand, wrist);
    turnTo(t.lowerarm, a.radial, worldPos(t.hand).sub(worldPos(t.lowerarm)).normalize(), along);
    setWorldQuat(t.hand, handQ);
    a.grip.close();
    return { grip: a.grip.at(), handle: a.grip.dir() };
  });
  return { l: hands[0], r: hands[1], pad };
}
