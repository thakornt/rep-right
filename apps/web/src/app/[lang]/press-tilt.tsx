"use client";

import type { ComponentProps, PointerEvent } from "react";

// Degrees at the card's edge. The wide card turns more over its width, so it
// reads the same as the narrow ones.
const MAX_TILT = 2.5;

const clamp = (v: number) => Math.min(1, Math.max(0, v));

const canTilt = () =>
  window.matchMedia("(hover: hover) and (pointer: fine)").matches &&
  !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * A section that sinks under the mouse, as if the cursor pressed that spot
 * into the screen: the point under it goes back and the far side comes up.
 * Mouse only; touch and reduced-motion users get the plain card.
 */
export function PressTilt({ className = "", children, ...props }: ComponentProps<"section">) {
  function move(e: PointerEvent<HTMLElement>) {
    if (e.pointerType !== "mouse" || !canTilt()) return;
    const el = e.currentTarget;
    // The tilt turns about the centre, which stays put, so measure from it with
    // the untilted size; the tilted bounding box would make the tilt chase itself.
    const r = el.getBoundingClientRect();
    const x = clamp((e.clientX - (r.left + r.width / 2)) / el.offsetWidth + 0.5); // 0 left … 1 right
    const y = clamp((e.clientY - (r.top + r.height / 2)) / el.offsetHeight + 0.5); // 0 top … 1 bottom
    // rotateY(+) sends the right edge back; rotateX(+) sends the top edge back.
    el.style.setProperty("--tilt-y", `${((x - 0.5) * 2 * MAX_TILT).toFixed(2)}deg`);
    el.style.setProperty("--tilt-x", `${((0.5 - y) * 2 * MAX_TILT).toFixed(2)}deg`);
    el.style.setProperty("--press-x", `${(x * 100).toFixed(1)}%`);
    el.style.setProperty("--press-y", `${(y * 100).toFixed(1)}%`);
    el.dataset.pressed = "";
  }

  function leave(e: PointerEvent<HTMLElement>) {
    const el = e.currentTarget;
    delete el.dataset.pressed;
    el.style.removeProperty("--tilt-x");
    el.style.removeProperty("--tilt-y");
  }

  return (
    <section
      {...props}
      className={`press-tilt ${className}`}
      onPointerMove={move}
      onPointerLeave={leave}
    >
      {children}
      <span aria-hidden className="press-shade" />
    </section>
  );
}
