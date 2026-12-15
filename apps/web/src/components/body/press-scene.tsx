"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { memo, useMemo, useRef } from "react";
import * as THREE from "three";

import {
  bodyMaterial,
  CameraRig,
  Floor,
  PLAY_SECONDS,
  useBody,
  useMuscleMap,
  type View,
} from "./body-scene";
import { REGION_IDS, ROLE_COLORS, ROLE_STRENGTH } from "./muscles";
import { overBody, PIN_RADIUS } from "./pin-cover";
import { BAR_RADIUS, worldPos, worldQuat, type Rig } from "./pose";
import {
  alternateAt,
  alternateTime,
  bicepsBulge,
  HAMMER_CURL,
  poseCurl,
  readCurlRig,
  type CurlSide,
} from "./pose-curl";
import {
  DUMBBELL_SQUAT,
  poseDumbbellSquat,
  readDumbbellSquatRig,
} from "./pose-dumbbell-squat";
import { CRUNCH, poseCrunch, readCrunchRig } from "./pose-crunch";
import {
  LAT_PULLDOWN,
  posePulldown,
  pulleyAt,
  readPulldownRig,
  type PulldownRig,
} from "./pose-pulldown";
import {
  posePulldownVariant,
  PULLDOWN_NEUTRAL,
  PULLDOWN_SINGLE,
  readPulldownVariantRig,
  type PulldownGrip,
} from "./pose-pulldown-variants";
import { posePullUp, PULL_UP, readPullUpRig } from "./pose-pullup";
import { enableShoulderCorrectives } from "./shoulder-correctives";
import { enableArmTwist, enableForearmTwist } from "./arm-twist";
import {
  LEG_CURL_SEATED,
  LEG_EXTENSION,
  poseLegExtension,
  readLegExtensionRig,
  seatTopAt,
  type LegExtensionRig,
} from "./pose-leg-extension";
import {
  benchLayout,
  DUMBBELL,
  INCLINE_PRESS,
  posePress,
  readPressRig,
  SHOULDER_PRESS,
} from "./pose-press";
import {
  posePushdown,
  pushdownPulley,
  readPushdownRig,
  ROPE_PUSHDOWN,
  tricepsGather,
} from "./pose-pushdown";
import { poseUprightRow, readUprightRowRig, UPRIGHT_ROW } from "./pose-upright-row";
import {
  OVERHEAD_ONE,
  OVERHEAD_TWO,
  OVERHEAD_CABLE,
  overheadCablePulley,
  poseOverheadCable,
  SHOULDER_GIRDLE,
  poseOverheadOne,
  poseOverheadTwo,
  readOverheadRig,
} from "./pose-overhead";
import { posePushUp, PUSH_UP, readPushUpRig } from "./pose-pushup";
import { FACE_PULL, poseFacePull, readFacePullRig } from "./pose-face-pull";
import { CHEST_PRESS, chestPressAxes, pecsBulge, poseChestPress, readChestPressRig, type ChestPressRig } from "./pose-chest-press";
import { HIP_THRUST, poseHipThrust, readHipThrustRig, type HipThrustRig } from "./pose-hip-thrust";
import { LEG_CURL_LYING, poseLyingLegCurl, readLyingLegCurlRig, type LyingLegCurlRig } from "./pose-leg-curl-lying";
import { LEG_CURL_STANDING, poseStandingLegCurl, readStandingLegCurlRig, type StandingLegCurlRig } from "./pose-leg-curl-standing";
import { SPLIT_SQUAT, poseSplitSquat, readSplitSquatRig, type SplitSquatRig } from "./pose-split-squat";
import { DUMBBELL_RDL, poseRdl, readRdlRig } from "./pose-rdl";
import { DUMBBELL_ROW, poseRow, readRowRig } from "./pose-row";
import { LATERAL_RAISE, poseRaise, readRaiseRig } from "./pose-raise";
import { DUMBBELL_SHRUG, poseShrug, readShrugRig, shrugMush, shrugSculpt } from "./pose-shrug";
import { BICEPS_CURL, bicepsCurlBulge, poseBicepsCurl, readBicepsCurlRig } from "./pose-biceps-curl";
import { PRESS_PINS, pressActivation, type PressExercise } from "./press";
import type { Phase } from "./squat";
import { DOWN_SHARE, repDepthAt, repTimeAt } from "./tempo";

// Alternating, depth is the moving arm's, `side`, and the other arm waits down.
export type PressState = {
  depth: number;
  playing: boolean;
  alternate: boolean;
  side: CurlSide;
};

type Props = {
  exercise: PressExercise;
  state: React.RefObject<PressState>;
  view: View;
  onPinMove: (
    id: string,
    x: number,
    y: number,
    visible: boolean,
    front: boolean,
  ) => void;
  onFrame: (depth: number, phase: Phase, side: CurlSide) => void;
};

const SPECS = {
  incline: INCLINE_PRESS,
  shoulder: SHOULDER_PRESS,
  hammer: HAMMER_CURL,
  bicepsCurl: BICEPS_CURL,
  bicepsCurlBarbell: BICEPS_CURL,
  raise: LATERAL_RAISE,
  shrug: DUMBBELL_SHRUG,
  squat: DUMBBELL_SQUAT,
  pulldown: LAT_PULLDOWN,
  pulldownNeutral: PULLDOWN_NEUTRAL,
  pulldownSingle: PULLDOWN_SINGLE,
  pushdown: ROPE_PUSHDOWN,
  pushup: PUSH_UP,
  overheadOne: OVERHEAD_ONE,
  overheadTwo: OVERHEAD_TWO,
  overheadCable: OVERHEAD_CABLE,
  uprightRow: UPRIGHT_ROW,
  uprightRowDumbbell: UPRIGHT_ROW,
  crunch: CRUNCH,
  row: DUMBBELL_ROW,
  rdl: DUMBBELL_RDL,
  facePull: FACE_PULL,
  legExtension: LEG_EXTENSION,
  pullUp: PULL_UP,
  chinUp: PULL_UP,
  hipThrust: HIP_THRUST,
  chestPress: CHEST_PRESS,
  splitSquat: SPLIT_SQUAT,
  splitSquatGlutes: SPLIT_SQUAT,
  legCurlSeated: LEG_EXTENSION,
  legCurlLying: LEG_CURL_LYING,
  legCurlStanding: LEG_CURL_STANDING,
};
const REACH: Partial<Record<PressExercise, number>> = {
  raise: LATERAL_RAISE.cameraReach,
  bicepsCurlBarbell: BICEPS_CURL.cameraReach,
  shrug: DUMBBELL_SHRUG.cameraReach,
  pulldown: LAT_PULLDOWN.cameraReach,
  pulldownNeutral: PULLDOWN_NEUTRAL.cameraReach,
  pulldownSingle: PULLDOWN_SINGLE.cameraReach,
  pushdown: ROPE_PUSHDOWN.cameraReach,
  pushup: PUSH_UP.cameraReach,
  crunch: CRUNCH.cameraReach,
  row: DUMBBELL_ROW.cameraReach,
  rdl: DUMBBELL_RDL.cameraReach,
  facePull: FACE_PULL.cameraReach,
  overheadCable: OVERHEAD_CABLE.cameraReach,
  uprightRow: UPRIGHT_ROW.cameraReach,
  uprightRowDumbbell: UPRIGHT_ROW.cameraReach,
  legExtension: LEG_EXTENSION.cameraReach,
  pullUp: PULL_UP.cameraReach,
  chinUp: PULL_UP.cameraReach,
  hipThrust: HIP_THRUST.cameraReach,
  chestPress: CHEST_PRESS.cameraReach,
  splitSquat: SPLIT_SQUAT.cameraReach,
  splitSquatGlutes: SPLIT_SQUAT.cameraReach,
  legCurlSeated: LEG_EXTENSION.cameraReach,
  legCurlLying: LEG_CURL_LYING.cameraReach,
  legCurlStanding: LEG_CURL_STANDING.cameraReach,
};
const ALONG = new THREE.Vector3(1, 0, 0);
const ALONG_CABLE = new THREE.Vector3(0, 1, 0);

// The rig, how it moves, and the bench if the lift has one.
type Held = {
  grip: THREE.Vector3;
  handle: THREE.Vector3;
  enter?: THREE.Vector3;
  end?: THREE.Vector3;
};
type Lift = {
  rig: Rig;
  pose: (
    left: number,
    right: number,
  ) => { l: Held; r: Held; bar?: THREE.Vector3; barbell?: THREE.Vector3; knot?: THREE.Vector3; pad?: THREE.Vector3; shinAngle?: number; pulley?: THREE.Vector3 };
  biceps: (depth: number) => number;
  triceps?: (depth: number) => number;
  pecs?: (depth: number) => number; // metres the chest swells
  bench: ReturnType<typeof benchLayout> | null;
  machine?: PulldownRig;
  grip?: PulldownGrip; // the pulldown's handle, if not the wide bar
  legMachine?: LegExtensionRig; // the leg extension machine, fitted to the body (also the seated leg curl)
  lyingCurl?: LyingLegCurlRig; // the lying leg curl's bench, fitted to the body
  standingCurl?: StandingLegCurlRig; // the standing leg curl's multi-gym leg station, fitted to the body
  rope?: THREE.Vector3; // the pulley a rope hangs from
  bare?: boolean; // nothing held: the hands are on the floor
  one?: boolean; // one dumbbell, the right hand's
  pinSide?: "l" | "r"; // the arm the elbow and dumbbell pins sit on
  mat?: boolean;
  support?: THREE.Vector3; // where the free hand presses on a support box, for its top
  pullBar?: number; // the height of the fixed bar the body hangs from
  barbell?: boolean; // a barbell in both hands, in place of the dumbbells
  thrust?: HipThrustRig; // the hip thrust's bench, fitted to the body, and its padded bar
  chestMachine?: ChestPressRig; // the chest press machine, fitted to the body
  split?: SplitSquatRig; // the split squat's bench, behind the lifter under the back foot
};

function readLift(root: THREE.Object3D, exercise: PressExercise): Lift {
  enableShoulderCorrectives(root, false); // the single-arm pulldown turns it on as it poses
  enableArmTwist(root, false); // the pull-up turns it on as it reads its rig
  enableForearmTwist(root, false); // the biceps curl turns it on as it reads its rig
  if (exercise === "bicepsCurl" || exercise === "bicepsCurlBarbell") {
    const tool = exercise === "bicepsCurl" ? "dumbbell" : "barbell";
    const curl = readBicepsCurlRig(root, tool);
    return {
      rig: curl.curl.rig,
      pose: (left: number, right: number) => poseBicepsCurl(curl, left, right),
      biceps: (depth: number) => bicepsCurlBulge(tool, depth),
      bench: null,
      barbell: tool === "barbell",
    };
  }
  if (exercise === "hammer") {
    const curl = readCurlRig(root);
    return {
      rig: curl.rig,
      pose: (left: number, right: number) => poseCurl(curl, left, right),
      biceps: bicepsBulge,
      bench: null,
    };
  }
  if (exercise === "raise") {
    const raise = readRaiseRig(root);
    return {
      rig: raise.rig,
      pose: (depth: number) => poseRaise(raise, depth),
      biceps: () => 0,
      bench: null,
    };
  }
  if (exercise === "shrug") {
    const shrug = readShrugRig(root);
    return {
      rig: shrug.rig,
      pose: (depth: number) => poseShrug(shrug, depth),
      biceps: () => 0,
      bench: null,
    };
  }
  if (exercise === "rdl") {
    const rdl = readRdlRig(root);
    return {
      rig: rdl.rig,
      pose: (depth: number) => poseRdl(rdl, depth),
      biceps: () => 0,
      bench: null,
    };
  }
  if (exercise === "squat") {
    const squat = readDumbbellSquatRig(root);
    return {
      rig: squat.rig,
      pose: (depth: number) => poseDumbbellSquat(squat, depth),
      biceps: () => 0,
      bench: null,
    };
  }
  if (exercise === "pulldownNeutral" || exercise === "pulldownSingle") {
    const grip: PulldownGrip = exercise === "pulldownNeutral" ? "neutral" : "single";
    const pull = readPulldownVariantRig(root, grip);
    return {
      rig: pull.rig,
      pose: (depth: number) => posePulldownVariant(pull, depth),
      biceps: () => 0,
      bench: null,
      machine: pull,
      grip,
    };
  }
  if (exercise === "pulldown") {
    const pull = readPulldownRig(root);
    return {
      rig: pull.rig,
      pose: (depth: number) => posePulldown(pull, depth),
      biceps: () => 0,
      bench: null,
      machine: pull,
    };
  }
  if (exercise === "uprightRow" || exercise === "uprightRowDumbbell") {
    const row = readUprightRowRig(root, exercise === "uprightRow" ? "barbell" : "dumbbell");
    return {
      rig: row.rig,
      pose: (depth: number) => poseUprightRow(row, depth),
      biceps: () => 0,
      bench: null,
      barbell: exercise === "uprightRow",
    };
  }
  if (exercise === "overheadCable") {
    const o = readOverheadRig(root);
    const pulley = overheadCablePulley(o);
    return {
      rig: o.rig,
      pose: (depth: number) => poseOverheadCable(o, depth, pulley),
      biceps: () => 0,
      bench: null,
      rope: pulley,
    };
  }
  if (exercise === "overheadOne" || exercise === "overheadTwo") {
    const o = readOverheadRig(root);
    if (exercise === "overheadTwo")
      return {
        rig: o.rig,
        pose: (depth: number) => poseOverheadTwo(o, depth),
        biceps: () => 0,
        bench: null,
        one: true,
      };
    return {
      rig: o.rig,
      pose: (depth: number) => {
        const g = poseOverheadOne(o, depth);
        return { l: g.r, r: g.r };
      },
      biceps: () => 0,
      bench: null,
      one: true,
      pinSide: "r",
    };
  }
  if (exercise === "row") {
    const row = readRowRig(root);
    const support = poseRow(row, 1).support.clone();
    return {
      rig: row.rig,
      pose: (depth: number) => {
        const { work } = poseRow(row, depth);
        return { l: work, r: work };
      },
      biceps: () => 0,
      bench: null,
      one: true,
      pinSide: "l",
      support,
    };
  }
  if (exercise === "pushup") {
    const push = readPushUpRig(root);
    return {
      rig: push.rig,
      pose: (depth: number) => posePushUp(push, depth),
      biceps: () => 0,
      bench: null,
      bare: true,
    };
  }
  if (exercise === "crunch") {
    const crunch = readCrunchRig(root);
    return {
      rig: crunch.rig,
      pose: (depth: number) => poseCrunch(crunch, depth),
      biceps: () => 0,
      bench: null,
      mat: true,
    };
  }
  if (exercise === "pushdown") {
    const push = readPushdownRig(root);
    return {
      rig: push.rig,
      pose: (depth: number) => posePushdown(push, depth),
      biceps: () => 0,
      triceps: tricepsGather,
      bench: null,
      rope: pushdownPulley(),
    };
  }
  if (exercise === "pullUp" || exercise === "chinUp") {
    const pull = readPullUpRig(root, exercise === "chinUp" ? "underhand" : "overhand");
    return {
      rig: pull.rig,
      pose: (depth: number) => posePullUp(pull, depth),
      biceps: () => 0,
      bench: null,
      pullBar: pull.barY,
    };
  }
  if (exercise === "legCurlStanding") {
    const curl = readStandingLegCurlRig(root);
    return {
      rig: curl.rig,
      pose: (depth: number) => poseStandingLegCurl(curl, depth),
      biceps: () => 0,
      bench: null,
      standingCurl: curl,
    };
  }
  if (exercise === "legCurlLying") {
    const curl = readLyingLegCurlRig(root);
    return {
      rig: curl.rig,
      pose: (depth: number) => poseLyingLegCurl(curl, depth),
      biceps: () => 0,
      bench: null,
      lyingCurl: curl,
    };
  }
  if (exercise === "legExtension" || exercise === "legCurlSeated") {
    const ext = readLegExtensionRig(root, exercise === "legCurlSeated");
    return {
      rig: ext.rig,
      pose: (depth: number) => poseLegExtension(ext, depth),
      biceps: () => 0,
      bench: null,
      legMachine: ext,
    };
  }
  if (exercise === "chestPress") {
    const cp = readChestPressRig(root);
    return {
      rig: cp.rig,
      pose: (depth: number) => poseChestPress(cp, depth),
      biceps: () => 0,
      pecs: pecsBulge,
      bench: null,
      chestMachine: cp,
    };
  }
  if (exercise === "splitSquat" || exercise === "splitSquatGlutes") {
    const split = readSplitSquatRig(root, exercise === "splitSquat" ? "quads" : "glutes");
    return {
      rig: split.rig,
      pose: (depth: number) => poseSplitSquat(split, depth),
      biceps: () => 0,
      bench: null,
      split,
    };
  }
  if (exercise === "hipThrust") {
    const thrust = readHipThrustRig(root);
    return {
      rig: thrust.rig,
      pose: (depth: number) => poseHipThrust(thrust, depth),
      biceps: () => 0,
      bench: null,
      barbell: true,
      thrust,
    };
  }
  if (exercise === "facePull") {
    const fp = readFacePullRig(root);
    return {
      rig: fp.rig,
      pose: (depth: number) => poseFacePull(fp, depth),
      biceps: () => 0,
      bench: null,
      rope: fp.pulley,
    };
  }
  const press = readPressRig(root, SPECS[exercise]);
  return {
    rig: press.rig,
    pose: (depth: number) => posePress(press, depth),
    biceps: () => 0,
    bench: benchLayout(press),
  };
}

export default memo(function PressScene(props: Props) {
  const target = useMemo(
    () => new THREE.Vector3(...SPECS[props.exercise].cameraTarget),
    [props.exercise],
  );
  return (
    <Canvas
      dpr={[1, 2]}
      camera={{ position: [2.1, 1.1, 2.1], fov: 32, near: 0.1, far: 50 }}
      gl={{ antialias: true }}
      style={{ touchAction: "none" }}
    >
      <color attach="background" args={["#0c0c0e"]} />
      <hemisphereLight args={["#ffffff", "#2a2a2a", 1.1]} />
      <directionalLight position={[2, 4, 3]} intensity={2.2} />
      <directionalLight position={[-3, 2, -2]} intensity={0.8} />
      <Floor />
      <Presser {...props} />
      <CameraRig
        view={props.view}
        target={target}
        reach={REACH[props.exercise] ?? 0}
        tall={
          props.exercise === "pullUp" || props.exercise === "chinUp"
            ? PULL_UP.cameraTall
            : props.exercise === "overheadCable"
              ? OVERHEAD_CABLE.cameraTall
              : 0
        }
      />
    </Canvas>
  );
});

function Dumbbell({ inner }: { inner: React.RefObject<THREE.Group | null> }) {
  return (
    <group ref={inner}>
      <mesh rotation-z={Math.PI / 2}>
        <cylinderGeometry
          args={[
            DUMBBELL.handleRadius,
            DUMBBELL.handleRadius,
            DUMBBELL.handleLength,
            16,
          ]}
        />
        <meshStandardMaterial color="#9aa6ab" metalness={0.8} roughness={0.3} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh
          key={side}
          position-x={side * DUMBBELL.headAt}
          rotation-z={Math.PI / 2}
        >
          <cylinderGeometry
            args={[
              DUMBBELL.headRadius,
              DUMBBELL.headRadius,
              DUMBBELL.headWidth,
              6,
            ]}
          />
          <meshStandardMaterial
            color="#3f4a4e"
            metalness={0.4}
            roughness={0.55}
          />
        </mesh>
      ))}
    </group>
  );
}

function Bench({ layout }: { layout: ReturnType<typeof benchLayout> }) {
  const padMat = <meshStandardMaterial color="#20292c" roughness={0.75} />;
  const frameMat = (
    <meshStandardMaterial color="#3a4548" metalness={0.5} roughness={0.5} />
  );
  const { pad, seat } = layout;
  const seatBottom = seat.position.y - seat.size[1] / 2;
  return (
    <group>
      <mesh position={pad.position} rotation-x={pad.rotationX}>
        <boxGeometry args={pad.size} />
        {padMat}
      </mesh>
      <mesh position={seat.position}>
        <boxGeometry args={seat.size} />
        {padMat}
      </mesh>
      {/* Post under the seat, a strut under the pad, and feet on the floor. */}
      <mesh position={[0, seatBottom / 2, 0.08]}>
        <boxGeometry args={[0.06, seatBottom, 0.06]} />
        {frameMat}
      </mesh>
      <mesh position={[0, (pad.position.y - 0.05) / 2, pad.position.z - 0.03]}>
        <boxGeometry args={[0.06, pad.position.y - 0.05, 0.06]} />
        {frameMat}
      </mesh>
      <mesh position={[0, 0.025, -0.1]}>
        <boxGeometry args={[0.06, 0.05, 1.05]} />
        {frameMat}
      </mesh>
      {[0.32, -0.56].map((z) => (
        <mesh key={z} position={[0, 0.02, z]}>
          <boxGeometry args={[0.42, 0.04, 0.06]} />
          {frameMat}
        </mesh>
      ))}
    </group>
  );
}

// The leg extension machine, fitted to the body: the seat, the back pad at the trunk's lean,
// the seat and back pad reclined together, a handle along each side of the seat at its height,
// and the lever turning about a pivot in line with the knees, with the
// pad across the front of the shins. The frame stands behind and under the seat, and the lever on
// the outside of the right leg, so the set views see the legs. The lever and pad move.
function LegExtensionMachine({
  machine,
  lever,
}: {
  machine: LegExtensionRig;
  lever: React.RefObject<THREE.Group | null>;
}) {
  const padMat = <meshStandardMaterial color="#20292c" roughness={0.75} />;
  const frameMat = (
    <meshStandardMaterial color="#3a4548" metalness={0.5} roughness={0.5} />
  );
  const P = LEG_EXTENSION;
  const seatThick = 0.08;
  const lean = ((P.lean + P.recline) * Math.PI) / 180;
  const recline = (P.recline * Math.PI) / 180;
  const seatBack = machine.backAt * Math.cos(lean) - 0.02;
  const seatFront = machine.seatFront;
  const seatMid = (seatBack + seatFront) / 2;
  const seatLength = (seatFront - seatBack) / Math.cos(recline);
  const seatWidth = 0.36; // barely wider than the legs, as the owner asked, so the handles and elbows stay in
  const backH = 0.62; // the back pad is narrower than the back (0.32 m across), so seen from behind it doesn't hide the arms (owner, 2026-11-12)
  const backThick = 0.07;
  // The back pad's middle: behind the hips along the trunk's front, up along its length.
  const chest = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(1, 0, 0), -lean);
  const up = new THREE.Vector3(0, 1, 0).applyAxisAngle(new THREE.Vector3(1, 0, 0), -lean);
  const backMid = new THREE.Vector3(0, P.hipHeight, 0)
    .addScaledVector(chest, machine.backAt - backThick / 2)
    .addScaledVector(up, backH / 2 + 0.02);
  return (
    <group>
      <mesh
        position={[0, seatTopAt(machine, seatMid) - seatThick / 2 / Math.cos(recline), seatMid]}
        rotation-x={-recline}
      >
        <boxGeometry args={[seatWidth, seatThick, seatLength]} />
        {padMat}
      </mesh>
      <mesh position={backMid.toArray()} rotation-x={-lean}>
        <boxGeometry args={[0.24, backH, backThick]} />
        {padMat}
      </mesh>
      {/* Post under the seat, a foot along the floor, and the column behind the back pad. */}
      <mesh position={[0, (seatTopAt(machine, seatMid) - seatThick) / 2, seatMid]}>
        <boxGeometry args={[0.08, seatTopAt(machine, seatMid) - seatThick, 0.08]} />
        {frameMat}
      </mesh>
      <mesh position={[0, 0.025, (seatBack + machine.knee.z) / 2]}>
        <boxGeometry args={[0.08, 0.05, machine.knee.z - seatBack + 0.3]} />
        {frameMat}
      </mesh>
      {/* The handles beside the hips, each lying along the hole through the fist, on a short
          post down to the seat frame from its back end. */}
      {machine.handles.map((h, i) => {
        const tilt = new THREE.Quaternion().setFromUnitVectors(
          new THREE.Vector3(0, 1, 0),
          h.dir.clone().normalize().multiplyScalar(h.dir.z < 0 ? -1 : 1),
        );
        const back = h.at
          .clone()
          .addScaledVector(h.dir.clone().normalize().multiplyScalar(h.dir.z < 0 ? -1 : 1), -P.handleLength / 2);
        const postH = back.y - (machine.seatY - seatThick);
        return (
          <group key={i}>
            <mesh position={h.at.toArray()} quaternion={tilt}>
              <cylinderGeometry args={[DUMBBELL.handleRadius, DUMBBELL.handleRadius, P.handleLength, 16]} />
              <meshStandardMaterial color="#9aa6ab" metalness={0.8} roughness={0.3} />
            </mesh>
            <mesh position={[back.x, back.y - postH / 2, back.z]}>
              <boxGeometry args={[0.03, postH, 0.03]} />
              {frameMat}
            </mesh>
          </group>
        );
      })}
      {/* The pivot, outside the right knee and in line with it, on its own post. */}
      <mesh position={[-P.pivotOut, machine.knee.y / 2, machine.knee.z]}>
        <boxGeometry args={[0.06, machine.knee.y, 0.06]} />
        {frameMat}
      </mesh>
      <mesh position={[-P.pivotOut + 0.02, machine.knee.y, machine.knee.z]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.045, 0.045, 0.06, 24]} />
        {frameMat}
      </mesh>
      {machine.curl && (
        // The curl's hold-down pad across the thighs above the knees, on an arm from the pivot's post.
        <>
          <mesh position={machine.thighPad.toArray()} rotation-z={Math.PI / 2}>
            <cylinderGeometry args={[LEG_CURL_SEATED.thighPadRadius, LEG_CURL_SEATED.thighPadRadius, P.padWidth, 20]} />
            {padMat}
          </mesh>
          <mesh position={[(-P.pivotOut - P.padWidth / 2) / 2, machine.thighPad.y, machine.thighPad.z]} rotation-z={Math.PI / 2}>
            <cylinderGeometry args={[0.015, 0.015, P.pivotOut - P.padWidth / 2 + 0.02, 12]} />
            {frameMat}
          </mesh>
          <mesh position={[-P.pivotOut, (machine.knee.y + machine.thighPad.y) / 2, (machine.knee.z + machine.thighPad.z) / 2]}>
            <boxGeometry args={[0.04, machine.thighPad.y - machine.knee.y + 0.04, 0.04]} />
            {frameMat}
          </mesh>
        </>
      )}
      {/* The lever turns about the pivot; the pad hangs across the shins at its end. */}
      <group ref={lever}>
        <mesh name="arm">
          <boxGeometry args={[0.04, 1, 0.05]} />
          {frameMat}
        </mesh>
        <mesh name="pad" rotation-z={Math.PI / 2}>
          <cylinderGeometry args={[P.padRadius, P.padRadius, P.padWidth, 20]} />
          {padMat}
        </mesh>
        <mesh name="rod" rotation-z={Math.PI / 2}>
          <cylinderGeometry args={[0.015, 0.015, P.pivotOut - P.padWidth / 2 + 0.02, 12]} />
          {frameMat}
        </mesh>
      </group>
    </group>
  );
}

// The lying leg curl machine, fitted to the body: a flat bench under the trunk and thighs, ending
// just above the knees; a handle along each side under its front end; the lever turning about a
// pivot in line with the knees, outside the right leg, with the pad behind the ankles. The lever
// and pad move.
function LyingLegCurlMachine({
  curl,
  lever,
}: {
  curl: LyingLegCurlRig;
  lever: React.RefObject<THREE.Group | null>;
}) {
  const padMat = <meshStandardMaterial color="#20292c" roughness={0.75} />;
  const frameMat = <meshStandardMaterial color="#3a4548" metalness={0.5} roughness={0.5} />;
  const P = LEG_CURL_LYING;
  const length = curl.benchFront - curl.benchEnd;
  const mid = (curl.benchFront + curl.benchEnd) / 2;
  const under = curl.benchTop - P.benchThick;
  return (
    <group>
      <mesh position={[0, curl.benchTop - P.benchThick / 2, mid]}>
        <boxGeometry args={[P.benchWidth, P.benchThick, length]} />
        {padMat}
      </mesh>
      {/* Two posts under the bench and a rail along the floor out to the pivot. */}
      {[curl.benchEnd + 0.12, curl.benchFront - 0.12].map((z) => (
        <mesh key={z} position={[0, under / 2, z]}>
          <boxGeometry args={[0.08, under, 0.08]} />
          {frameMat}
        </mesh>
      ))}
      <mesh position={[0, 0.025, (curl.benchFront + curl.knee.z) / 2]}>
        <boxGeometry args={[0.08, 0.05, curl.benchFront - curl.knee.z + 0.1]} />
        {frameMat}
      </mesh>
      {/* The handles, along the hole through each fist, each on a post from its outer end down to the floor. */}
      {curl.handles.map((h, i) => {
        const dir = h.dir.clone().normalize().multiplyScalar(Math.sign(h.dir.x) === Math.sign(h.at.x) ? 1 : -1);
        const tilt = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        const end = h.at.clone().addScaledVector(dir, P.handleLength / 2);
        return (
          <group key={i}>
            <mesh position={h.at.toArray()} quaternion={tilt}>
              <cylinderGeometry args={[DUMBBELL.handleRadius, DUMBBELL.handleRadius, P.handleLength, 16]} />
              <meshStandardMaterial color="#9aa6ab" metalness={0.8} roughness={0.3} />
            </mesh>
            <mesh position={[end.x, end.y / 2, end.z]}>
              <boxGeometry args={[0.03, end.y, 0.03]} />
              {frameMat}
            </mesh>
          </group>
        );
      })}
      {/* The pivot, outside the right knee and in line with it, on its own post. */}
      <mesh position={[-P.pivotOut, curl.knee.y / 2, curl.knee.z]}>
        <boxGeometry args={[0.06, curl.knee.y, 0.06]} />
        {frameMat}
      </mesh>
      <mesh position={[-P.pivotOut + 0.02, curl.knee.y, curl.knee.z]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.045, 0.045, 0.06, 24]} />
        {frameMat}
      </mesh>
      <group ref={lever}>
        <mesh name="arm">
          <boxGeometry args={[0.04, 1, 0.05]} />
          {frameMat}
        </mesh>
        <mesh name="pad" rotation-z={Math.PI / 2}>
          <cylinderGeometry args={[P.padRadius, P.padRadius, P.padWidth, 20]} />
          {padMat}
        </mesh>
        <mesh name="rod" rotation-z={Math.PI / 2}>
          <cylinderGeometry args={[0.015, 0.015, P.pivotOut - P.padWidth / 2 + 0.02, 12]} />
          {frameMat}
        </mesh>
      </group>
    </group>
  );
}

// The standing leg curl's leg station, as on a home multi-gym, fitted to the body: the seat ahead of
// the lifter with the upper roller pair at its front, against the working thigh, the back pad
// beyond it with a grab bar across its top, and the lever in the middle turning about a pivot in
// line with the working knee, a roller each side of it at its end. The working leg takes the
// roller on the lever's far side, so the standing leg is outside the machine, on a weight plate.
// The lever and its rollers move.
function StandingLegCurlMachine({
  curl,
  lever,
}: {
  curl: StandingLegCurlRig;
  lever: React.RefObject<THREE.Group | null>;
}) {
  const padMat = <meshStandardMaterial color="#20292c" roughness={0.75} />;
  const frameMat = <meshStandardMaterial color="#3a4548" metalness={0.5} roughness={0.5} />;
  const steel = <meshStandardMaterial color="#9aa6ab" metalness={0.8} roughness={0.3} />;
  const P = LEG_CURL_STANDING;
  const x = curl.lever;
  const seatThick = 0.07;
  const seatTop = curl.thighPad.y + P.padRadius * 0.5;
  const seatFront = curl.thighPad.z;
  const bar = curl.handles[0].at.clone().lerp(curl.handles[1].at, 0.5);
  const backThick = 0.07;
  const backZ = bar.z;
  const seatBack = backZ - backThick / 2;
  const backTop = bar.y - DUMBBELL.handleRadius - 0.01;
  const barFrom = Math.min(...curl.handles.map((h) => h.at.x)) - 0.12;
  const barTo = x + 0.16;
  const half = P.rollerInset + P.rollerLength / 2;
  const rollers = (y: number, z: number, names = false) =>
    [-1, 1].map((side) => (
      <mesh key={side} name={names ? `roller${side}` : undefined} position={[x + side * half, y, z]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[P.padRadius, P.padRadius, P.rollerLength, 20]} />
        {padMat}
      </mesh>
    ));
  return (
    <group>
      {/* The plate under the standing foot. */}
      <mesh position={[curl.plateAt.x, P.plate / 2, curl.plateAt.z]}>
        <cylinderGeometry args={[P.plateRadius, P.plateRadius, P.plate, 32]} />
        <meshStandardMaterial color="#15191b" roughness={0.6} />
      </mesh>
      {/* The seat, the back pad and the grab bar across its top. */}
      <mesh position={[x, seatTop - seatThick / 2, (seatFront + seatBack) / 2]}>
        <boxGeometry args={[0.3, seatThick, seatBack - seatFront]} />
        {padMat}
      </mesh>
      <mesh position={[x, (seatTop + backTop) / 2, backZ]}>
        <boxGeometry args={[0.24, backTop - seatTop, backThick]} />
        {padMat}
      </mesh>
      <mesh position={[(barFrom + barTo) / 2, bar.y, bar.z]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[DUMBBELL.handleRadius, DUMBBELL.handleRadius, barTo - barFrom, 16]} />
        {steel}
      </mesh>
      <mesh position={[barFrom, bar.y / 2, bar.z]}>
        <boxGeometry args={[0.04, bar.y, 0.04]} />
        {frameMat}
      </mesh>
      {/* The post under the seat, a rail along the floor, and the upper rollers at the seat's front. */}
      <mesh position={[x, (seatTop - seatThick) / 2, (seatFront + seatBack) / 2]}>
        <boxGeometry args={[0.08, seatTop - seatThick, 0.08]} />
        {frameMat}
      </mesh>
      <mesh position={[x, 0.025, (curl.knee.z + seatBack) / 2]}>
        <boxGeometry args={[0.08, 0.05, seatBack - curl.knee.z + 0.3]} />
        {frameMat}
      </mesh>
      {rollers(curl.thighPad.y, curl.thighPad.z)}
      <mesh position={[x, curl.thighPad.y, curl.thighPad.z]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.015, 0.015, 2 * P.rollerInset + 0.02, 12]} />
        {frameMat}
      </mesh>
      {/* The pivot, in line with the working knee, under the seat's front. */}
      <mesh position={[x, curl.knee.y, curl.knee.z]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.045, 0.045, 0.08, 24]} />
        {frameMat}
      </mesh>
      <mesh position={[x, (curl.knee.y + seatTop - seatThick) / 2, curl.knee.z]}>
        <boxGeometry args={[0.05, seatTop - seatThick - curl.knee.y, 0.05]} />
        {frameMat}
      </mesh>
      <group ref={lever}>
        <mesh name="arm">
          <boxGeometry args={[0.04, 1, 0.05]} />
          {frameMat}
        </mesh>
        {rollers(0, 0, true)}
        <mesh name="rod" rotation-z={Math.PI / 2}>
          <cylinderGeometry args={[0.015, 0.015, 2 * P.rollerInset + 0.02, 12]} />
          {frameMat}
        </mesh>
      </group>
    </group>
  );
}

// The pulldown machine, fitted to the body: the seat, the pads over the thighs, and the
// cable from the pulley to the bar. Real machines have one column in front of the lifter,
// which would hide the body here, so two uprights stand wide of the bar and behind the
// seat, where none of the set views look through them. The bar and cable move.
function PulldownMachine({
  machine,
  bar,
  cable,
  grip,
}: {
  machine: PulldownRig;
  bar: React.RefObject<THREE.Group | null>;
  cable: React.RefObject<THREE.Mesh | null>;
  grip?: PulldownGrip;
}) {
  const pulleyX = 0; // every grip hangs from the pulley in the middle
  const steel = <meshStandardMaterial color="#9aa6ab" metalness={0.8} roughness={0.3} />;
  const padMat = <meshStandardMaterial color="#20292c" roughness={0.75} />;
  const frameMat = (
    <meshStandardMaterial color="#3a4548" metalness={0.5} roughness={0.5} />
  );
  const { padAhead, padRadius, pulleyHeight, pulleyAhead, barLength, stance } =
    LAT_PULLDOWN;
  const COLUMN = -0.38; // metres from the hips: behind them
  const WIDE = barLength / 2 + 0.16; // metres from the middle to each upright
  const seatThick = 0.08;
  return (
    <group>
      <mesh position={[0, machine.seatY - seatThick / 2, 0.02]}>
        <boxGeometry args={[0.36, seatThick, 0.36]} />
        {padMat}
      </mesh>
      {/* Post under the seat, and a rail along the floor from the uprights to the pads. */}
      <mesh position={[0, (machine.seatY - seatThick) / 2, 0.02]}>
        <boxGeometry args={[0.07, machine.seatY - seatThick, 0.07]} />
        {frameMat}
      </mesh>
      <mesh position={[0, 0.025, (padAhead + COLUMN) / 2]}>
        <boxGeometry args={[0.07, 0.05, padAhead - COLUMN]} />
        {frameMat}
      </mesh>
      {[-1, 1].map((side) => (
        <mesh
          key={side}
          position={[side * (stance + 0.02), machine.padY, padAhead]}
          rotation-z={Math.PI / 2}
        >
          <cylinderGeometry args={[padRadius, padRadius, 0.24, 20]} />
          {padMat}
        </mesh>
      ))}
      {/* The pads' post, up from the rail between the legs, and the bar joining them. */}
      <mesh position={[0, machine.padY / 2, padAhead]}>
        <boxGeometry args={[0.05, machine.padY, 0.05]} />
        {frameMat}
      </mesh>
      <mesh position={[0, machine.padY, padAhead]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.018, 0.018, 0.1, 12]} />
        {frameMat}
      </mesh>
      {/* The uprights, joined along the floor and overhead, see-through so they hide nothing. */}
      {[-1, 1].map((side) => (
        <mesh
          key={side}
          position={[side * WIDE, pulleyHeight / 2 + 0.05, COLUMN]}
        >
          <boxGeometry args={[0.08, pulleyHeight + 0.1, 0.08]} />
          <FrameMat />
        </mesh>
      ))}
      <mesh position={[0, 0.025, COLUMN]}>
        <boxGeometry args={[WIDE * 2, 0.05, 0.08]} />
        <FrameMat />
      </mesh>
      <mesh position={[0, pulleyHeight + 0.06, COLUMN]}>
        <boxGeometry args={[WIDE * 2, 0.08, 0.08]} />
        <FrameMat />
      </mesh>
      {/* The beam out over the lifter, and the pulley under it. */}
      <mesh position={[pulleyX, pulleyHeight + 0.06, (pulleyAhead + COLUMN) / 2]}>
        <boxGeometry args={[0.08, 0.08, pulleyAhead - COLUMN + 0.08]} />
        <FrameMat />
      </mesh>
      <mesh
        position={[pulleyX, pulleyHeight - 0.01, pulleyAhead]}
        rotation-z={Math.PI / 2}
      >
        <cylinderGeometry args={[0.035, 0.035, 0.03, 20]} />
        {frameMat}
      </mesh>
      <mesh ref={cable}>
        <cylinderGeometry args={[0.004, 0.004, 1, 8]} />
        <meshStandardMaterial color="#c8ced1" metalness={0.6} roughness={0.4} />
      </mesh>
      {/* The handle, turned each frame so its grips lie along the hands' (local z). */}
      <group ref={bar}>
        {grip === "neutral" ? (
          <>
            {[-1, 1].map((side) => (
              <mesh key={side} position-x={side * PULLDOWN_NEUTRAL.gripHalf} rotation-x={Math.PI / 2}>
                <cylinderGeometry args={[DUMBBELL.handleRadius, DUMBBELL.handleRadius, 0.13, 16]} />
                {steel}
              </mesh>
            ))}
            {/* The bridge joining the two grips over the hands, where the cable clips on. */}
            {[-1, 1].map((end) => (
              <mesh key={end} position={[0, 0.045, end * 0.065]} rotation-z={Math.PI / 2}>
                <cylinderGeometry args={[0.008, 0.008, PULLDOWN_NEUTRAL.gripHalf * 2, 10]} />
                {steel}
              </mesh>
            ))}
            {[-1, 1].flatMap((side) =>
              [-1, 1].map((end) => (
                <mesh key={`${side}${end}`} position={[side * PULLDOWN_NEUTRAL.gripHalf, 0.0225, end * 0.065]}>
                  <cylinderGeometry args={[0.008, 0.008, 0.045, 10]} />
                  {steel}
                </mesh>
              )),
            )}
          </>
        ) : grip === "single" ? (
          <>
            <mesh rotation-x={Math.PI / 2}>
              <cylinderGeometry args={[DUMBBELL.handleRadius, DUMBBELL.handleRadius, 0.13, 16]} />
              {steel}
            </mesh>
            {/* The D-shaped loop over the grip, where the cable clips on. */}
            <mesh rotation-y={Math.PI / 2}>
              <torusGeometry args={[0.07, 0.007, 8, 24, Math.PI]} />
              {steel}
            </mesh>
          </>
        ) : (
          <mesh rotation-z={Math.PI / 2}>
            <cylinderGeometry args={[BAR_RADIUS, BAR_RADIUS, barLength, 16]} />
            {steel}
          </mesh>
        )}
      </group>
    </group>
  );
}

// The pull-up bar at its height, on two see-through uprights wide of the hands, so no set view
// looks through them at the body.
function PullUpRack({ y }: { y: number }) {
  const { barLength } = PULL_UP;
  const wide = barLength / 2;
  return (
    <group>
      <mesh position={[0, y, 0]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[BAR_RADIUS, BAR_RADIUS, barLength, 16]} />
        <meshStandardMaterial color="#9aa6ab" metalness={0.8} roughness={0.3} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * wide, y / 2, 0]}>
          <boxGeometry args={[0.06, y + 0.04, 0.06]} />
          <FrameMat />
        </mesh>
      ))}
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * wide, 0.025, 0]}>
          <boxGeometry args={[0.08, 0.05, 0.9]} />
          <FrameMat />
        </mesh>
      ))}
    </group>
  );
}

// A barbell with a plate on each end, held across the body; with `pad`, a foam pad round its middle.
// `clear` lets the body show through the plates, where they would hide it from the side.
function Barbell({
  inner,
  spec = UPRIGHT_ROW,
  pad,
  clear = !!pad,
}: {
  inner: React.RefObject<THREE.Group | null>;
  spec?: { barLength: number; plateRadius: number; plateWidth: number; plateAt: number };
  pad?: { radius: number; length: number };
  clear?: boolean;
}) {
  const { barLength, plateRadius, plateWidth, plateAt } = spec;
  return (
    <group ref={inner}>
      <mesh rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[BAR_RADIUS, BAR_RADIUS, barLength, 16]} />
        <meshStandardMaterial color="#9aa6ab" metalness={0.8} roughness={0.3} />
      </mesh>
      {pad && (
        <mesh rotation-z={Math.PI / 2}>
          <cylinderGeometry args={[pad.radius, pad.radius, pad.length, 24]} />
          <meshStandardMaterial color="#1b2742" roughness={0.85} />
        </mesh>
      )}
      {[-1, 1].map((side) => (
        <mesh key={side} position-x={side * plateAt} rotation-z={Math.PI / 2}>
          <cylinderGeometry args={[plateRadius, plateRadius, plateWidth, 32]} />
          {/* Big plates by the hips would hide them from the side, so they let the body show through. */}
          <meshStandardMaterial
            color="#3f4a4e"
            metalness={0.4}
            roughness={0.6}
            transparent={clear}
            opacity={clear ? 0.35 : 1}
            depthWrite={!clear}
          />
        </mesh>
      ))}
    </group>
  );
}

// Machine frames stand round the body, so they let it show through from every view.
function FrameMat() {
  return (
    <meshStandardMaterial
      color="#3a4548"
      metalness={0.5}
      roughness={0.5}
      transparent
      opacity={0.22}
      depthWrite={false}
    />
  );
}

// The box the free hand presses on in the row, its top under the palm.
function SupportBox({ at }: { at: THREE.Vector3 }) {
  const SIZE = 0.4; // metres across and deep
  return (
    <mesh position={[at.x, at.y / 2, at.z - 0.04]}>
      <boxGeometry args={[SIZE, at.y, SIZE]} />
      <meshStandardMaterial color="#20292c" roughness={0.75} />
    </mesh>
  );
}

// The flat bench the upper back rests on in the hip thrust, its long edge under the back.
function ThrustBench({ thrust }: { thrust: HipThrustRig }) {
  const { benchDepth, benchLength } = HIP_THRUST;
  const { y: top, z: edge } = thrust.edge;
  const PAD = 0.06; // metres thick
  const padMat = <meshStandardMaterial color="#20292c" roughness={0.75} />;
  return (
    <group>
      <mesh position={[0, top - PAD / 2, edge - benchDepth / 2]}>
        <boxGeometry args={[benchLength, PAD, benchDepth]} />
        {padMat}
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * (benchLength / 2 - 0.12), (top - PAD) / 2, edge - benchDepth / 2]}>
          <boxGeometry args={[0.06, top - PAD, benchDepth - 0.04]} />
          <meshStandardMaterial color="#3a4548" metalness={0.5} roughness={0.5} />
        </mesh>
      ))}
    </group>
  );
}

// The flat bench behind the split squat, its end under the back foot's laces.
function SplitBench({ split }: { split: SplitSquatRig }) {
  const { benchTop, benchWidth, benchLength } = SPLIT_SQUAT;
  const PAD = 0.06; // metres thick
  const x = split.rearAnkle.x;
  const z = split.edge - benchLength / 2;
  return (
    <group>
      <mesh position={[x, benchTop - PAD / 2, z]}>
        <boxGeometry args={[benchWidth, PAD, benchLength]} />
        <meshStandardMaterial color="#20292c" roughness={0.75} />
      </mesh>
      {[-1, 1].map((end) => (
        <mesh key={end} position={[x, (benchTop - PAD) / 2, z + end * (benchLength / 2 - 0.12)]}>
          <boxGeometry args={[benchWidth - 0.04, benchTop - PAD, 0.06]} />
          <meshStandardMaterial color="#3a4548" metalness={0.5} roughness={0.5} />
        </mesh>
      ))}
    </group>
  );
}

// The mat the crunch lies on.
function Mat() {
  const { matTop, matWidth, matLength } = CRUNCH;
  return (
    <mesh position={[0, matTop / 2, -0.1]}>
      <boxGeometry args={[matWidth, matTop, matLength]} />
      <meshStandardMaterial color="#1b2742" roughness={0.85} />
    </mesh>
  );
}

// A fixed rod from one point to another.
function Span({ from, to, radius, children }: { from: THREE.Vector3; to: THREE.Vector3; radius: number; children: React.ReactNode }) {
  const run = to.clone().sub(from);
  const q = new THREE.Quaternion().setFromUnitVectors(ALONG_CABLE, run.clone().normalize());
  return (
    <mesh position={from.clone().addScaledVector(run, 0.5).toArray()} quaternion={q}>
      <cylinderGeometry args={[radius, radius, run.length(), 16]} />
      {children}
    </mesh>
  );
}

// The seated chest press, fitted to the body: the seat, the back pad at its recline, and for each
// handle a rigid L-shaped lever: out from its bearing above the head, then down to the handle's
// top end. The levers turn about their bearings; nothing changes length.
function ChestPressMachine({
  machine,
  levers,
}: {
  machine: ChestPressRig;
  levers: React.RefObject<THREE.Group | null>;
}) {
  const padMat = <meshStandardMaterial color="#20292c" roughness={0.75} />;
  const frameMat = <meshStandardMaterial color="#3a4548" metalness={0.5} roughness={0.5} />;
  const P = CHEST_PRESS;
  const { t, n } = chestPressAxes();
  const recline = ((90 - P.padAngle) * Math.PI) / 180;
  const thick = 0.07;
  const padLength = 0.86;
  const pelvis = new THREE.Vector3(0, P.hipHeight, 0);
  const pad = pelvis.clone().addScaledVector(n, machine.backAt - thick / 2).addScaledVector(t, padLength / 2 - 0.02);
  const seatTop = machine.seatY;
  const seatZ = 0.1;
  // Each lever turns about an axis along the trunk, borne above the head on a beam. Two posts out
  // wide behind the back pad hold the beam up on two arms over the top: nothing stands beside the
  // lifter, so from the side the arms stay in view.
  const [ll, lr] = machine.levers;
  const top = Math.max(ll.bearing.y, lr.bearing.y) + 0.05;
  const postX = Math.abs(ll.bearing.x) + 0.32;
  const beamZ = (ll.bearing.z + lr.bearing.z) / 2;
  const postZ = pad.z - 0.25;
  return (
    <group>
      <mesh position={[0, seatTop - thick / 2, seatZ]}>
        <boxGeometry args={[0.34, thick, 0.38]} />
        {padMat}
      </mesh>
      <mesh position={[0, (seatTop - thick) / 2, seatZ - 0.04]}>
        <boxGeometry args={[0.08, seatTop - thick, 0.08]} />
        {frameMat}
      </mesh>
      <mesh position={pad.toArray()} rotation-x={-recline}>
        <boxGeometry args={[0.3, padLength, thick]} />
        {padMat}
      </mesh>
      {[-1, 1].map((side) => (
        <group key={`post${side}`}>
          <mesh position={[side * postX, top / 2, postZ]}>
            <boxGeometry args={[0.06, top, 0.06]} />
            {frameMat}
          </mesh>
          <mesh position={[side * postX, top, (postZ + beamZ) / 2]}>
            <boxGeometry args={[0.06, 0.06, beamZ - postZ + 0.06]} />
            {frameMat}
          </mesh>
        </group>
      ))}
      <mesh position={[0, top, beamZ]}>
        <boxGeometry args={[2 * postX + 0.06, 0.06, 0.06]} />
        {frameMat}
      </mesh>
      {[ll, lr].map((lever, i) => (
        <group key={`bearing${i}`}>
          <Span from={lever.bearing} to={new THREE.Vector3(lever.bearing.x, top, beamZ)} radius={0.02}>
            {frameMat}
          </Span>
          <Span from={lever.bearing.clone().addScaledVector(t, -0.04)} to={lever.bearing.clone().addScaledVector(t, 0.04)} radius={0.035}>
            {frameMat}
          </Span>
        </group>
      ))}
      <group ref={levers}>
        {["l", "r"].map((side) => (
          <group key={side} name={side}>
            <mesh name="arm">
              <boxGeometry args={[0.035, 1, 0.035]} />
              {frameMat}
            </mesh>
            <mesh name="drop">
              <boxGeometry args={[0.035, 1, 0.035]} />
              {frameMat}
            </mesh>
            <mesh name="link">
              <boxGeometry args={[0.025, 1, 0.025]} />
              {frameMat}
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
}

// A machine's handle, along its local x like a dumbbell's.
function MachineHandle({ inner }: { inner: React.RefObject<THREE.Group | null> }) {
  return (
    <group ref={inner}>
      <mesh rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[CHEST_PRESS.handleRadius, CHEST_PRESS.handleRadius, CHEST_PRESS.handleLength, 16]} />
        <meshStandardMaterial color="#20292c" roughness={0.8} />
      </mesh>
    </group>
  );
}

function span(
  mesh: THREE.Object3D | null | undefined,
  from: THREE.Vector3,
  to: THREE.Vector3,
) {
  if (!mesh) return;
  const run = to.clone().sub(from);
  mesh.position.copy(from).addScaledVector(run, 0.5);
  mesh.scale.set(1, run.length(), 1);
  mesh.quaternion.setFromUnitVectors(ALONG_CABLE, run.normalize());
}

// A cable tower with its rope. A real one's column stands in front of the lifter, which would
// hide the body, so two uprights stand wide of it with the pulley on a beam between them, as on
// a functional trainer. The tower stands beyond the pulley, on whichever side of the lifter that
// is. With `top`, the uprights rise that high and the pulley rides on a carriage beam lower down,
// as a functional trainer's adjustable pulley does. The cable, knot and two strands move.
function CableTower({
  rope,
  pulley,
  top,
}: {
  rope: React.RefObject<THREE.Group | null>;
  pulley: THREE.Vector3;
  top?: number;
}) {
  const frameMat = <FrameMat />; // see-through: the uprights and beams stand in front of the body from some views
  const ropeMat = <meshStandardMaterial color="#14191b" roughness={0.9} />;
  const { ropeRadius, stopperRadius } = ROPE_PUSHDOWN; // the face pull's rope is the same
  const pulleyHeight = pulley.y;
  const WIDE = 0.95; // metres from the middle to each upright: wide enough to stay out of the 45 degree view
  const BEHIND = 0.14; // metres the uprights stand beyond the pulley
  const away = Math.sign(pulley.z) || 1; // which way beyond the pulley is, from the lifter
  const z = pulley.z + away * BEHIND;
  const height = top ?? pulleyHeight + 0.06; // the top beam's
  const unit = <cylinderGeometry args={[ropeRadius, ropeRadius, 1, 10]} />;
  return (
    <group>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * WIDE, (height + 0.04) / 2, z]}>
          <boxGeometry args={[0.08, height + 0.04, 0.08]} />
          {frameMat}
        </mesh>
      ))}
      <mesh position={[0, 0.025, z]}>
        <boxGeometry args={[WIDE * 2, 0.05, 0.08]} />
        {frameMat}
      </mesh>
      <mesh position={[0, height, z]}>
        <boxGeometry args={[WIDE * 2, 0.08, 0.08]} />
        {frameMat}
      </mesh>
      {top !== undefined && (
        <mesh position={[0, pulleyHeight + 0.06, z]}>
          <boxGeometry args={[WIDE * 2, 0.06, 0.06]} />
          {frameMat}
        </mesh>
      )}
      <mesh position={[0, pulleyHeight + 0.06, pulley.z + (away * BEHIND) / 2]}>
        <boxGeometry args={[0.08, 0.08, BEHIND]} />
        {frameMat}
      </mesh>
      <mesh position={[0, pulleyHeight, pulley.z]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.035, 0.035, 0.03, 20]} />
        {frameMat}
      </mesh>
      <group ref={rope}>
        <mesh name="cable">
          <cylinderGeometry args={[0.004, 0.004, 1, 8]} />
          <meshStandardMaterial
            color="#c8ced1"
            metalness={0.6}
            roughness={0.4}
          />
        </mesh>
        <mesh name="clip">
          <sphereGeometry args={[0.022, 12, 10]} />
          <meshStandardMaterial
            color="#9aa6ab"
            metalness={0.8}
            roughness={0.3}
          />
        </mesh>
        {[0, 1].map((i) => (
          <group key={i}>
            <mesh name={`strand${i}`}>
              {unit}
              {ropeMat}
            </mesh>
            <mesh name={`through${i}`}>
              {unit}
              {ropeMat}
            </mesh>
            <mesh name={`stopper${i}`}>
              <sphereGeometry args={[stopperRadius, 12, 10]} />
              {ropeMat}
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
}

function Presser({ exercise, state, onPinMove, onFrame }: Props) {
  const scene = useBody();
  const muscleMap = useMuscleMap();
  const body = useMemo(() => bodyMaterial(muscleMap), [muscleMap]);
  const lift = useMemo(() => {
    scene.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) {
        const m = o as THREE.SkinnedMesh;
        m.material = body.mat;
        m.frustumCulled = false;
      }
    });
    return readLift(scene, exercise);
  }, [scene, body, exercise]);

  const left = useRef<THREE.Group>(null);
  const right = useRef<THREE.Group>(null);
  const barRef = useRef<THREE.Group>(null);
  const barbellRef = useRef<THREE.Group>(null);
  const cableRef = useRef<THREE.Mesh>(null);
  const ropeRef = useRef<THREE.Group>(null);
  const leverRef = useRef<THREE.Group>(null);
  const chestLevers = useRef<THREE.Group>(null);
  const clock = useRef({
    t: 0,
    depth: 0,
    wasPlaying: false,
    wasAlternate: false,
    lastReport: 0,
    phase: "down" as Phase,
    side: "l" as CurlSide,
  });
  const colors = useMemo(
    () => ({
      prime: new THREE.Color(ROLE_COLORS.prime),
      synergist: new THREE.Color(ROLE_COLORS.synergist),
      stabilizer: new THREE.Color(ROLE_COLORS.stabilizer),
    }),
    [],
  );

  useFrame(({ camera, size }, dt) => {
    const s = state.current;
    const c = clock.current;
    let depth = s.depth;
    if (!s.playing) c.side = s.side;
    if (s.playing) {
      // Resume the loop from wherever the slider left it.
      if (!c.wasPlaying || c.wasAlternate !== s.alternate) {
        c.t = s.alternate
          ? alternateTime(c.depth, c.side, PLAY_SECONDS)
          : repTimeAt(c.depth, PLAY_SECONDS, DOWN_SHARE[exercise]);
      }
      c.t += dt;
      if (s.alternate) {
        const at = alternateAt(c.t, PLAY_SECONDS);
        depth = at.depth;
        c.side = at.side;
      } else {
        depth = repDepthAt(c.t, PLAY_SECONDS, DOWN_SHARE[exercise]);
      }
    }
    c.wasPlaying = s.playing;
    c.wasAlternate = s.alternate;
    if (depth > c.depth + 1e-4) c.phase = "down";
    else if (depth < c.depth - 1e-4) c.phase = "up";
    c.depth = depth;

    const depthL = s.alternate && c.side === "r" ? 1 : depth;
    const depthR = s.alternate && c.side === "l" ? 1 : depth;
    const g = lift.pose(depthL, depthR);
    body.setBiceps(lift.biceps(depthL), lift.biceps(depthR));
    body.setTriceps(lift.triceps?.(depthL) ?? 0, lift.triceps?.(depthR) ?? 0);
    body.setPecs(lift.pecs?.(depthL) ?? 0, lift.pecs?.(depthR) ?? 0);
    // The upper trapezius thickens on the side whose arm is overhead.
    const traps =
      exercise === "overheadOne" || exercise === "overheadTwo" || exercise === "overheadCable"
        ? SHOULDER_GIRDLE.trapsBulge
        : 0;
    body.setTraps(exercise === "overheadOne" ? 0 : traps, traps);
    // The shrug's trapezius, as the owner sculpted it, comes in as the shoulders rise. It was
    // sculpted on the plainly skinned body, so the shoulders' corrective smoothing makes way for it.
    body.setShrug(exercise === "shrug" ? shrugSculpt(depthL) : 0);
    body.setMush(exercise === "shrug" ? shrugMush(depthL) : 1);
    left.current?.position.copy(g.l.grip);
    left.current?.quaternion.setFromUnitVectors(ALONG, g.l.handle);
    right.current?.position.copy(g.r.grip);
    right.current?.quaternion.setFromUnitVectors(ALONG, g.r.handle);
    if (g.barbell) barbellRef.current?.position.copy(g.barbell);
    if (g.bar) {
      barRef.current?.position.copy(g.bar);
      // A handle's grips lie along the hands' (local z), its loop toward the pulley (local y).
      if (lift.grip && barRef.current) {
        // Both grips of the neutral handle lie on one line: average the hands' and keep it square
        // across the body, so it can't twist to one side.
        const z = lift.grip === "neutral"
          ? g.l.handle.clone().normalize().add(g.r.handle.clone().normalize().multiplyScalar(Math.sign(g.l.handle.dot(g.r.handle)) || 1)).setX(0).normalize()
          : g.r.handle.clone().normalize();
        const y = (g.pulley?.clone() ?? pulleyAt()).sub(g.bar);
        y.addScaledVector(z, -y.dot(z)).normalize();
        barRef.current.quaternion.setFromRotationMatrix(
          new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z),
        );
      }
      // The cable runs from the pulley to the bar, at whatever slant that takes.
      // From the loop's top on a handle, from the bar's middle otherwise.
      const from = lift.grip === "single"
        ? g.bar.clone().addScaledVector((g.pulley?.clone() ?? pulleyAt()).sub(g.bar).normalize(), 0.07)
        : lift.grip === "neutral"
          ? g.bar.clone().addScaledVector((g.pulley?.clone() ?? pulleyAt()).sub(g.bar).normalize(), 0.045)
          : g.bar;
      const run = (g.pulley?.clone() ?? pulleyAt()).sub(from);
      cableRef.current?.position.copy(from).addScaledVector(run, 0.5);
      cableRef.current?.scale.set(1, run.length(), 1);
      cableRef.current?.quaternion.setFromUnitVectors(
        ALONG_CABLE,
        run.normalize(),
      );
    }
    if (lift.chestMachine && chestLevers.current) {
      // Each lever runs out from its bearing, square to the axis, then straight down to the
      // handle's swivel, above the handle's middle: the same shape at every turn. A short link
      // turns on the swivel and holds the handle's top end.
      for (const [i, side] of (["l", "r"] as const).entries()) {
        const held = g[side];
        const lever = lift.chestMachine.levers[i];
        const { t } = chestPressAxes();
        const top = held.grip.clone().addScaledVector(held.handle, CHEST_PRESS.handleLength / 2);
        const swivel = held.grip.clone().addScaledVector(t, top.clone().sub(held.grip).dot(t) + CHEST_PRESS.swivelAbove);
        const corner = swivel.clone().addScaledVector(t, lever.bearing.clone().sub(swivel).dot(t));
        const group = chestLevers.current.getObjectByName(side);
        span(group?.getObjectByName("arm"), lever.bearing, corner);
        span(group?.getObjectByName("drop"), corner, swivel);
        span(group?.getObjectByName("link"), swivel, top);
      }
    }
    if (g.pad && lift.standingCurl && leverRef.current) {
      // The lever runs in the middle from the pivot down to its rollers, one each side.
      const sc = lift.standingCurl;
      const pivot = sc.knee.clone().setX(sc.lever);
      const end = g.pad.clone().setX(sc.lever);
      const part = (name: string) => leverRef.current?.getObjectByName(name);
      span(part("arm"), pivot, end);
      const half = LEG_CURL_STANDING.rollerInset + LEG_CURL_STANDING.rollerLength / 2;
      part("roller-1")?.position.copy(end).setX(sc.lever - half);
      part("roller1")?.position.copy(end).setX(sc.lever + half);
      part("rod")?.position.copy(end);
    }
    const leverKnee = (lift.legMachine ?? lift.lyingCurl)?.knee;
    if (g.pad && leverKnee && leverRef.current) {
      // The lever runs from the pivot to the pad, outside the right leg; the pad lies across.
      const pivot = leverKnee
        .clone()
        .setX(-LEG_EXTENSION.pivotOut + 0.02);
      const end = g.pad.clone().setX(pivot.x);
      const part = (name: string) => leverRef.current?.getObjectByName(name);
      span(part("arm"), pivot, end);
      part("pad")?.position.copy(g.pad);
      const rod = part("rod");
      rod?.position.set(
        (pivot.x - LEG_EXTENSION.padWidth / 2) / 2,
        g.pad.y,
        g.pad.z,
      );
    }
    if (g.knot) {
      const part = (name: string) => ropeRef.current?.getObjectByName(name);
      span(part("cable"), g.knot, lift.rope!);
      part("clip")?.position.copy(g.knot);
      [g.l, g.r].forEach((hand, i) => {
        span(part(`strand${i}`), g.knot!, hand.enter!);
        span(part(`through${i}`), hand.enter!, hand.end!);
        part(`stopper${i}`)?.position.copy(hand.end!);
      });
    }

    body.clear();
    for (const act of pressActivation(exercise, depth, c.phase)) {
      body.setRegion(
        REGION_IDS[act.region],
        colors[act.role],
        (0.2 + 0.8 * act.amount) * ROLE_STRENGTH[act.role],
      );
    }

    const { rig } = lift;
    const chestFront = new THREE.Vector3(0, 0, 1).applyQuaternion(
      worldQuat(rig.spine3).multiply(rig.spine3Rest.clone().invert()),
    );
    const arm = rig[lift.pinSide ?? "l"];
    const overhead = exercise === "overheadOne" || exercise === "overheadTwo" || exercise === "overheadCable";
    const row = exercise === "row";
    const upright = exercise === "uprightRow" || exercise === "uprightRowDumbbell";
    const facePull = exercise === "facePull";
    const standingCurl = exercise === "legCurlStanding";
    const legExt = exercise === "legExtension" || exercise === "legCurlSeated" || exercise === "legCurlLying" || standingCurl;
    const lying = exercise === "legCurlLying";
    let thrustPins: Record<(typeof PRESS_PINS)[number], THREE.Vector3> | null = null;
    if (exercise === "hipThrust" && g.barbell) {
      // Lying back on the bench: the pins sit beside the body, where each view can see them.
      thrustPins = {
        feet: worldPos(rig.l.ball).setY(0.03),
        back: worldPos(rig.spine3).add(new THREE.Vector3(0.17, 0.04, 0)), // beside the upper back, at the bench
        elbow: worldPos(rig.l.lowerarm).add(new THREE.Vector3(0.06, 0.03, 0)),
        dumbbell: g.barbell.clone().add(new THREE.Vector3(0.12, 0.1, 0)), // on the bar, by the pad
        core: worldPos(rig.spine1).add(new THREE.Vector3(0, 0.16, 0)), // over the belly
      };
    }
    const at: Record<(typeof PRESS_PINS)[number], THREE.Vector3> = {
      feet: legExt && g.pad
        ? g.pad.clone().add(new THREE.Vector3(0.06, 0.05, 0.04)) // on the shin pad
        : lift.pullBar
          ? worldPos(rig.l.ball) // the feet hang
          : worldPos(rig.l.ball).setY(0.03),
      back: lying
        ? worldPos(rig.pelvis).add(new THREE.Vector3(0, 0.14, 0)) // on the buttocks, pressed down
        : worldPos(rig.spine3).addScaledVector(chestFront, -0.14),
      elbow: legExt
        ? worldPos(rig.l.calf).add(new THREE.Vector3(0.09, lying ? 0.03 : 0, 0)) // beside the knee, in line with the pivot
        : overhead
        ? worldPos(arm.lowerarm).add(
            new THREE.Vector3(arm.sign * 0.06, 0.03, 0.03),
          ) // out beside the raised elbow
        : row || facePull || upright
          ? worldPos(arm.lowerarm).add(
              new THREE.Vector3(arm.sign * 0.06, 0.04, -0.02),
            ) // out beside the rowing elbow
          : worldPos(rig.l.lowerarm).add(
              new THREE.Vector3(0.04, -0.03, exercise === "hammer" || exercise === "bicepsCurl" || exercise === "bicepsCurlBarbell" ? -0.09 : 0),
            ), // behind the elbow in a curl, clear of its crease
      dumbbell: legExt
        ? g.l.grip.clone().add(new THREE.Vector3(0.06, 0.06, 0)) // by the left handle
        : exercise === "chestPress"
        ? g.l.grip.clone().add(new THREE.Vector3(0.07, 0.07, 0)) // outside the left handle
        : facePull || upright
        ? g.l.grip.clone().add(new THREE.Vector3(0.08, 0.06, 0)) // outside the hand, clear of the head
        : row
        ? g.l.grip.clone().add(new THREE.Vector3(arm.sign * 0.12, 0, 0))
        : overhead
          ? g.l.grip.clone().add(new THREE.Vector3(arm.sign * 0.1, 0.1, 0))
          : g.l.grip
              .clone()
              .add(
                exercise === "raise" ||
                  exercise === "shrug" ||
                  exercise === "squat" ||
                  exercise === "splitSquat" ||
                  exercise === "splitSquatGlutes" ||
                  exercise === "rdl" ||
                  exercise === "pulldown" ||
                  exercise === "pulldownNeutral" ||
                  exercise === "pulldownSingle" ||
                  exercise === "pullUp" ||
                  exercise === "chinUp" ||
                  exercise === "pushdown" ||
                  exercise === "pushup" ||
                  exercise === "crunch"
                  ? new THREE.Vector3(-0.02, 0.12, 0)
                  : new THREE.Vector3(0.1, 0.08, 0),
              ), // above the hand with the arms out: outside it would leave the frame
      core: standingCurl && lift.standingCurl
        ? lift.standingCurl.thighPad.clone().add(new THREE.Vector3(-0.1, 0.08, -0.02)) // on the front of the thigh, by the upper roller
        : lying
        ? worldPos(rig.l.thigh).lerp(worldPos(rig.l.calf), 0.5).add(new THREE.Vector3(0, 0.09, 0)) // on the back of the thigh, facing up
        : exercise === "legCurlSeated"
        ? worldPos(rig.l.thigh).lerp(worldPos(rig.l.calf), 0.5).add(new THREE.Vector3(0.09, 0.02, 0)) // beside the thigh, by its back
        : legExt
        ? worldPos(rig.l.thigh).lerp(worldPos(rig.l.calf), 0.5).add(new THREE.Vector3(0, 0.08, 0)) // on the front of the thigh
        : worldPos(rig.spine1).addScaledVector(chestFront, 0.16),
    };
    if (thrustPins) Object.assign(at, thrustPins);
    // A pin turns see-through where it sits over the body, so the body stays in view.
    const over = overBody(
      rig,
      camera as THREE.PerspectiveCamera,
      PRESS_PINS.map((id) => at[id]),
      PIN_RADIUS,
      size.height,
    );
    PRESS_PINS.forEach((id, i) => {
      const v = at[id].clone().project(camera);
      onPinMove(
        id,
        ((v.x + 1) / 2) * size.width,
        ((1 - v.y) / 2) * size.height,
        v.z < 1,
        !over[i],
      );
    });

    const now = performance.now();
    if (now - c.lastReport > 90) {
      c.lastReport = now;
      onFrame(depth, c.phase, c.side);
    }
  });

  return (
    <group>
      <primitive object={scene} />
      {lift.bench && <Bench layout={lift.bench} />}
      {lift.support && <SupportBox at={lift.support} />}
      {lift.thrust && <ThrustBench thrust={lift.thrust} />}
      {lift.split && <SplitBench split={lift.split} />}
      {lift.bare ? null : lift.mat ? (
        <Mat />
      ) : lift.rope ? (
        <CableTower rope={ropeRef} pulley={lift.rope} top={exercise === "overheadCable" ? OVERHEAD_CABLE.towerTop : undefined} />
      ) : lift.barbell ? (
        <Barbell
          inner={barbellRef}
          clear={exercise === "bicepsCurlBarbell"} // the plates would hide the curling arm from the side
          {...(lift.thrust && {
            spec: HIP_THRUST,
            pad: { radius: HIP_THRUST.padRadius, length: HIP_THRUST.padLength },
          })}
        />
      ) : lift.pullBar ? (
        <PullUpRack y={lift.pullBar} />
      ) : lift.chestMachine ? (
        <>
          <ChestPressMachine machine={lift.chestMachine} levers={chestLevers} />
          <MachineHandle inner={left} />
          <MachineHandle inner={right} />
        </>
      ) : lift.standingCurl ? (
        <StandingLegCurlMachine curl={lift.standingCurl} lever={leverRef} />
      ) : lift.lyingCurl ? (
        <LyingLegCurlMachine curl={lift.lyingCurl} lever={leverRef} />
      ) : lift.legMachine ? (
        <LegExtensionMachine machine={lift.legMachine} lever={leverRef} />
      ) : lift.machine ? (
        <PulldownMachine machine={lift.machine} bar={barRef} cable={cableRef} grip={lift.grip} />
      ) : (
        <>
          {!lift.one && <Dumbbell inner={left} />}
          <Dumbbell inner={right} />
        </>
      )}
    </group>
  );
}
