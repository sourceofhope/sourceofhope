"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * ProgramStack: the Programs index's scroll effect (the user's original
 * design). On wide screens each program is a sticky full-height banner;
 * as the list reaches the top its side margins close so the banners grow
 * to full width, and a banner still below the fold sits a little darker
 * until it slides into place. It writes two CSS variables per frame and
 * never re-renders; with reduced motion the banners are full width.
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
      const height = window.innerHeight;
      const top = root.getBoundingClientRect().top;
      const inset = reduce.matches ? 0 : Math.min(Math.max(top / height, 0), 1);
      root.style.setProperty("--stack-inset", inset.toFixed(3));
      for (const panel of Array.from(root.children) as HTMLElement[]) {
        const below = Math.min(Math.max(panel.getBoundingClientRect().top / height, 0), 1);
        panel.style.setProperty("--panel-dim", reduce.matches ? "1" : (1 - below * 0.35).toFixed(3));
      }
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
