import { Image } from "@/components/ui/image";

const SIZES = "(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw";

export type AwardTile = { src: string; alt: string; caption: string; title: string; position?: string; contain?: boolean };

/** AwardPhotoCard: one award photo with its caption over the lower edge (no flipping, design review 2026-12-12). */
export function AwardPhotoCard({ photo }: { photo: AwardTile }) {
  return (
    <figure className="relative m-0 block aspect-4/3 overflow-hidden rounded-lg bg-surface-inverse">
      <Image src={photo.src} alt={photo.alt} fill sizes={SIZES} className={photo.contain ? "object-contain" : "object-cover"} style={{ objectPosition: photo.position }} />
      <figcaption className="absolute inset-x-0 bottom-0 block bg-linear-to-t from-surface-inverse/90 via-surface-inverse/40 to-transparent p-4 pt-12 text-on-inverse">
        <span className="block text-xs font-semibold tracking-wide uppercase">{photo.caption}</span>
        <span className="mt-1 block text-sm leading-snug font-semibold">{photo.title}</span>
      </figcaption>
    </figure>
  );
}
