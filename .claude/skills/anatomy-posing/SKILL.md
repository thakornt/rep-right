---
name: anatomy-posing
description: How to pose or change the 3D body in apps/web (back squat now, more exercises later) so it stays anatomically real. Use before touching pose.ts, a clip, a fault toggle, the bar or grip, or adding a new exercise to the 3D viewer.
---

# Posing the 3D body by anatomy

The user is the judge of form. Your job is a pose a real body can make, that
matches the reference, checked before you show it. Past mistakes this guards
against: forearms twisted behind the elbow, wrists bent past their range,
upper arms buried in the chest, a bar floating over the shoulders, and saying
"it's straight" without measuring.

## Where things are

- `apps/web/src/components/body/pose.ts` builds the pose. A baked clip plays
  first (`clips/*.json`). Then small, bounded adjustments run on top: wrists,
  bar drop, elbows out, bar onto the traps, balance, faults. Feet are planted
  and knees kept as hinges at the end.
- `tools/body/build.py` builds the body and bakes two maps beside it:
  `muscles.png` (region id per pixel, plus shorts or shoes in the upper bits) and
  `relief.png` (normal map of the grooves between muscles). Both are drawn from
  each pixel's position, so a rule writes a line on the body, not a mesh edge.
  Muscle size changes the skin, so rerun the tests and look again after changing
  `MACRO` or `MUSCLE_TARGETS`.
- `grip.ts` closes a hand around a bar or handle, worked out from this body's own
  hand: the axis in the palm at the base of the fingers, fingers wrapped around it,
  thumb bent over them. `grip.test.ts` checks it. A hand holds its object through
  `grip.held()` and `grip.dir()`; never place an object from a finger joint.
  **Every dumbbell lift uses `readDumbbellGrip`:** the owner agreed this grip against
  photos of a real one. Its little finger cups and folds its tip, and the wrist
  alone keeps the dumbbell level. Change `DUMBBELL_GRIP` only with the owner.
- `tools/body/prmd_clip.mjs` makes the back squat clip: trunk and legs from a
  UI-PRMD motion capture rep (public domain), arms from the Mixamo clip, the
  back straightened by `STRAIGHT_BACK`. `tools/body/extract_clip.py` bakes
  Mixamo clips.
- `anatomy.ts` holds the joint-range table `LIMITS` and `measure()`. It reads
  joint angles from bone landmarks, because the rig's rest pose is an A-pose,
  not the anatomical position.
- `contact.ts` checks for skin through skin, the bar sinking into the body,
  and the body going through the floor.
- `squat-anatomy.test.ts` runs every depth with every fault. `KNOWN` lists
  today's accepted problems and how far over the limit each may go.

## Rules of the joints (do not break them to reach a position)

- **Knee and elbow are hinges.** They bend in one plane. Sideways bend stays
  within ±10° at the knee and ±20° at the elbow (carrying angle).
- **Turning the hand belongs to the forearm.** Pronation and supination happen
  in the forearm, about 80° each way from thumb-up. They never happen at the
  wrist (twist ±15°) or the elbow.
- **Wrist:** flex up to 80°, extend up to 70°, bend toward the thumb up to 20°
  and toward the little finger up to 30°.
- **Shoulder:**
  - Raise the arm up to 180°.
  - Behind the body, no more than 60°.
  - Rotate out up to 90°, in up to 70°.
  - If the hand can't reach the bar, move the elbow (raise it out or back)
    before you rotate the shoulder further.
- **Hip:** flex up to 125°, extend up to 30°, abduct up to 45°, rotate 45°
  each way.
- **Ankle:** bend the shin over the foot up to about 45° under load. If a pose
  needs more, the hips and knees have to change instead.
- **Spine:**
  - Lower back flexes up to 60° and barely rotates (±15°).
  - Upper back flexes up to 45° and rotates up to 40°.
  - Neck moves up to 50–60° each way.
- **Moving one joint moves what it carries.** Tipping the pelvis moves the
  whole leg chain, so re-plant the feet without twisting the knees.
- **Prefer the smallest change at the right joint.** Don't use IK on a whole
  limb when one joint explains the movement.

Change `LIMITS` only with a source (clinical range of motion, or the
weight-bearing value for a loaded lift), and tell the user.

## Drive the moving point's path, not joint angles (every lift)

The owner had to correct a curved path on almost every new lift, most recently
the Bulgarian split squat's hips (2026-12-01). It came from setting joint
angles at the top and bottom, interpolating them between, and letting the
moving point land wherever the angles put it. Limbs turning about joints
always trace arcs. The tests passed because they check angles, not paths.
This applies to every lift, upper or lower body:

1. **Name the point the reference shows moving, and its path.**
   - The hips in a squat, split squat or lunge.
   - The hand, dumbbell, bar or handle in a press, row, pulldown or curl.
   - The shoulders in a push-up.
   Say this before posing.
2. **Set that point's path yourself.**
   - It is usually a straight line between its start and end, slanted as
     the reference shows: straight down when the trunk stays upright, slanted
     back when it leans.
   - Use a curve only where the reference clearly shows one: the arc of a
     lever pivoting on a machine, or a curl's arc about the elbow.
   - Put the point on the path (lerp between its key positions) and let
     two-bone IK place the middle joints (knee, elbow).
3. **Never lerp joint angles** (shin, knee, elbow, upper arm) and derive the
   moving point from them. Trunk lean may still be set as an angle, since the
   trunk turns about the hips, but not where the hips go.
4. **Test the path, not only the joints.** Add a test that the point stays on
   its path at 1% steps (within ~2 mm for a line). Report the path's slant in
   degrees, seen from the side and from the front.
5. **Treat joint angles as outputs.** They are still checked against `LIMITS`.
   If a straight path breaks a limit, report the number to the owner. Don't
   bend the path to dodge the limit.

## Every time you change a pose

1. **Start from a reference.** Use the clip or the user's photo. Write down
   which joints you will move and why, in anatomical terms.
2. **Make the change bounded.** Use one named constant per adjustment, in
   degrees or a 0..1 blend, and keep everything else exactly as approved.
3. **Run `npm test` in `apps/web`.**
   - It must pass.
   - Don't raise a `KNOWN` entry or a limit to make it pass. Fix the pose, or
     report the number to the user and let them decide.
4. **Measure the thing the user asked about.** Use a gap, an angle, or a
   distance. Never claim "straight", "touching" or "centred" without a
   number.
5. **Look before you send.**
   - Take headless screenshots at 4 views (front, back, 45°, side) × 3 depths
     (stand, half, bottom).
   - Compare them against the last approved version.
   - Look for skin through skin, limbs inside the torso, and floating contact
     points.
   - Ask "can a real person do this?" before "does it match the number?"
6. **Report honestly.** Say what changed, what you measured, and what you
   didn't check. Commit only after the user approves the visuals.

## Never say "done" or "matches" without a like-for-like check

On the shrug (2026-11-17) Claude told the owner, several times in a row, that the
web matched what they had made, while Claude's own captures showed it didn't. The
owner had to find each mistake. Each one came from claiming a result instead of
checking it:

- **A file taken as the owner's save without checking it was.** Claude's own
  script had written the file; the owner's work was never on disk. Before using
  anything "the owner saved", check its modified time against when they said they
  saved, and check Blender left a `.blend1` backup (it does when it saves over a
  file). If either is missing, say so and ask; don't use it.
- **Comparisons that couldn't show a difference.** A Blender render 0.85 m away
  against the web's camera 3.7 m away, and web captures taken while the
  animation was still playing. Compare only with the same camera (position,
  target, field of view, frame size) and only after confirming the pose: paused,
  at the depth you mean.
- **Calling two images the same without looking.** Before saying "matches",
  name what differs between the two images, part by part (the shoulder line, the
  neck's length, the corner where they meet). If you can't say it matches part by
  part, it doesn't match. A capture that looks like the last one after a change
  means the change didn't land: find out why before sending it.
- **Checking the data path, not what is drawn.** The CPU test path matched the
  sculpt to 0.008 mm, but the web drew something else: the shader added the
  shoulders' corrective smoothing (`delta-mush.ts`) on top, and the moved skin was
  lit by its old normals. Anything you add to the skin goes through everything the
  shader does. Prove it on screen: export the shape the web computes, render it next
  to the reference with the same camera, then compare that to the web itself.
- **Not separating "data wrong" from "display wrong".** When the screen is off,
  test each link on its own: exaggerate the change (×4) to prove it's drawn,
  render the computed shape beside the reference, then compare to the screen.

When the owner says it looks wrong, believe the picture over your numbers, and say
what you got wrong before fixing it.

## Adding an exercise

1. Get the movement from real motion capture or a clip whose license allows
   our use (UI-PRMD, Mixamo on our body via `tools/body/export_mixamo.py`), or
   a reference the user approves. Never invent a whole-body movement by hand.
   Check several subjects and pick one that moves symmetrically. A lift where
   the body is fixed and only the limbs move (a bench press) can be built from
   cues, as `pose-press.ts` is. The arm's lengths decide how far out an upright
   forearm puts the hand at each height, so a path, an upright forearm and the two
   ends cannot all be exact. Show the owner the path before posing it. In a press the
   wrist alone keeps a dumbbell level, and must not drag the arm with it. In a curl
   the wrist stays straight and the dumbbell turns with the forearm (`pose-curl.ts`).
2. Bake it with `prmd_clip.mjs` or `extract_clip.py`. Never publish Mixamo
   files or a whole baked Mixamo clip; keep them in `tools/body/out/`.
3. Write the exercise's own form rules next to its code, for example where
   the bar or handle sits, where the elbows point, and how deep to go.
   Confirm them with the user, because form is their call.
4. Add a test like `squat-anatomy.test.ts` that covers every depth and every
   fault toggle, plus the moving point's path (see "Drive the moving point's
   path"; `split-squat-anatomy.test.ts` checks the hips' line). Faults must stay humanly possible: wrong form, not broken
   joints.
5. Show one fault at a time, never combined. Mixed faults stop showing any one
   mistake and break the body.
