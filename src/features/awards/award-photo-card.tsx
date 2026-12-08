"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowPathIcon } from "@heroicons/react/20/solid";
import { Image } from "@/components/ui/image";
import type { AwardPhoto } from "@/content/awards";

const SIZES = "(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw";

function Face({ src, alt, caption, title, position, contain, hidden }: { src: string; alt: string; caption: string; title: string; position?: string; contain?: boolean; hidden?: boolean }) {
  return (
    <span aria-hidden={hidden || undefined} className="absolute inset-0 block overflow-hidden rounded-lg bg-surface-inverse backface-hidden">
      <Image src={src} alt={alt} fill sizes={SIZES} className={contain ? "object-contain" : "object-cover"} style={{ objectPosition: position }} />
      <span className="absolute inset-x-0 bottom-0 block bg-linear-to-t from-surface-inverse/90 via-surface-inverse/40 to-transparent p-4 pt-12 text-on-inverse">
        <span className="block text-xs font-semibold tracking-wide uppercase">{caption}</span>
        <span className="mt-1 block text-sm leading-snug font-semibold">{title}</span>
      </span>
    </span>
  );
}

/**
 * AwardPhotoCard: one award photo with its caption. When the award has a
 * second photo the card flips to it, on hover (wide screens) or tap/Enter.
 */
export function AwardPhotoCard({ photo }: { photo: AwardPhoto }) {
  const t = useTranslations("About");
  const [flipped, setFlipped] = useState(false);
  if (!photo.back) return <div className="relative aspect-4/3"><Face src={photo.src} alt={photo.alt} caption={photo.caption} title={photo.title} position={photo.position} /></div>;
  const front = <Face src={photo.src} alt={photo.alt} caption={photo.caption} title={photo.title} position={photo.position} hidden={flipped} />;
  const back = photo.back;
  return (
    <button
      type="button"
      onClick={() => setFlipped((v) => !v)}
      aria-pressed={flipped}
      className="group relative block aspect-4/3 w-full rounded-lg text-left perspective-distant focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <span className={`absolute inset-0 transition-transform duration-700 transform-3d motion-reduce:transition-none ${flipped ? "rotate-y-180" : "md:group-hover:rotate-y-180"}`}>
        {front}
        <span className="absolute top-3 right-3 z-10 inline-flex items-center gap-1.5 rounded-full bg-surface-inverse/75 px-2.5 py-1 text-xs font-semibold text-on-inverse backface-hidden">
          <ArrowPathIcon aria-hidden="true" className="size-3.5" />
          {t("awardsFlipHint")}
          <span className="sr-only">{t("awardsFlip")}</span>
        </span>
        <span className="absolute inset-0 rotate-y-180 transform-3d">
          <Face src={back.src} alt={back.alt} caption={back.caption ?? photo.caption} title={back.title} position={back.position} contain={back.contain} hidden={!flipped} />
        </span>
      </span>
    </button>
  );
}
