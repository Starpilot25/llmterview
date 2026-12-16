"use client";
import { useEffect } from "react";

// Borders near the mouse catch a faint light (styles: "Reveal" in globals.css).
// Put data-no-reveal on areas where it would distract, such as the live interview.
const TARGETS = "button, .btn, .navlink, summary, .tf-box";
const REACH = 80; // px

export function Reveal() {
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let x = 0;
    let y = 0;
    let lit = new Set<HTMLElement>();

    const dim = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      lit.forEach((el) => el.removeAttribute("data-lit"));
      lit = new Set();
    };
    const draw = () => {
      frame = 0;
      // With a dialog open, only its own controls light up
      const root = [...document.querySelectorAll('[aria-modal="true"]')].at(-1) ?? document;
      const near = new Map<HTMLElement, DOMRect>();
      for (const el of root.querySelectorAll<HTMLElement>(TARGETS)) {
        if (el.matches(":disabled") || el.closest("[data-no-reveal]")) continue;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        const dx = Math.max(r.left - x, 0, x - r.right);
        const dy = Math.max(r.top - y, 0, y - r.bottom);
        if (dx * dx + dy * dy < REACH * REACH) near.set(el, r);
      }
      lit.forEach((el) => {
        if (!near.has(el)) el.removeAttribute("data-lit");
      });
      near.forEach((r, el) => {
        el.style.setProperty("--rx", `${x - r.left}px`);
        el.style.setProperty("--ry", `${y - r.top}px`);
        el.setAttribute("data-lit", "");
      });
      lit = new Set(near.keys());
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch" || reduced.matches) return dim();
      x = e.clientX;
      y = e.clientY;
      frame ||= requestAnimationFrame(draw);
    };
    const onOut = (e: PointerEvent) => {
      if (!e.relatedTarget) dim();
    };
    const onScroll = () => {
      if (lit.size) frame ||= requestAnimationFrame(draw);
    };
    document.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerout", onOut, { passive: true });
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => {
      dim();
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerout", onOut);
      document.removeEventListener("scroll", onScroll, { capture: true });
    };
  }, []);
  return null;
}
