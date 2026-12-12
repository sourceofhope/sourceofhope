"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * EventTimeline (design review 2026-12-12): a rail down the side of the
 * month list that fills as the visitor scrolls, with a dot per month that
 * lights up when the month reaches the middle of the screen. Each month is
 * a <section> inside one wrapping list. It writes a
 * CSS variable and data attributes per frame and never re-renders. With
 * reduced motion the rail is drawn full and every dot is lit. Decorative:
 * the months' headings carry the meaning.
 */
export function EventTimeline({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    const update = () => {
      frame = 0;
      const middle = window.innerHeight / 2;
      const box = root.getBoundingClientRect();
      const progress = reduce.matches ? 1 : Math.min(Math.max((middle - box.top) / box.height, 0), 1);
      root.style.setProperty("--timeline-progress", progress.toFixed(3));
      for (const item of Array.from(root.querySelectorAll<HTMLElement>(":scope > div > section"))) {
        item.toggleAttribute("data-active", reduce.matches || item.getBoundingClientRect().top < middle);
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

  return (
    <div ref={ref} className="relative pl-8 md:pl-12">
      <span aria-hidden="true" className="absolute inset-y-0 left-3 w-0.5 rounded-full bg-line md:left-5" />
      <span aria-hidden="true" className="absolute inset-y-0 left-3 w-0.5 origin-top scale-y-(--timeline-progress) rounded-full bg-action md:left-5" />
      {children}
    </div>
  );
}

/** The dot beside one month's heading; lights up once the month reaches the middle of the screen. */
export function TimelineDot() {
  return (
    <span
      aria-hidden="true"
      className="absolute top-2.5 -left-6.25 size-3 rounded-full bg-line ring-4 ring-surface transition-colors duration-(--duration-fast) group-data-active/month:bg-action motion-reduce:transition-none md:-left-8.25"
    />
  );
}
