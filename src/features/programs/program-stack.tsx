"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * ProgramStack: the Programs index's scroll effect (the user's original
 * design, cleaned up in the 2026-12-12 review). On wide screens each
 * program is a sticky full-height banner; as the list rises toward the
 * header its side margins close, reaching full width exactly when it meets
 * the header, and the corners square off with them. It writes one CSS
 * variable per frame and never re-renders; with reduced motion the banners
 * are full width from the start.
 */
export function ProgramStack({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    const update = () => {
      frame = 0;
      const header = parseFloat(getComputedStyle(root).getPropertyValue("--header-height")) * parseFloat(getComputedStyle(document.documentElement).fontSize) || 0;
      // Closes over the last half screen before the list meets the header.
      const distance = root.getBoundingClientRect().top - header;
      const inset = reduce.matches ? 0 : Math.min(Math.max(distance / (window.innerHeight * 0.5), 0), 1);
      root.style.setProperty("--stack-inset", inset.toFixed(3));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    reduce.addEventListener("change", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      reduce.removeEventListener("change", schedule);
    };
  }, []);

  // Each direct child is one panel.
  return (
    <div ref={ref} className="flex flex-col gap-6 px-4 md:px-8 lg:stack-inset-x lg:gap-0">
      {children}
    </div>
  );
}
