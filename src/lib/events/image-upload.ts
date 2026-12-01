import "server-only";
import { createClient } from "next-sanity";
import { env } from "@/lib/env.server";

/*
 * Event photos go to Sanity's asset store from the portal (02 §6: "image
 * assets for events, uploaded server-side"). The write token stays on the
 * server; Sanity never stores personal data, only the image.
 */

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export function canUploadImages(): boolean {
  const e = env();
  return Boolean(e.SANITY_API_WRITE_TOKEN && e.NEXT_PUBLIC_SANITY_PROJECT_ID && e.NEXT_PUBLIC_SANITY_DATASET);
}

export async function uploadEventImage(file: File): Promise<{ assetId: string; url: string }> {
  const e = env();
  const client = createClient({
    projectId: e.NEXT_PUBLIC_SANITY_PROJECT_ID!,
    dataset: e.NEXT_PUBLIC_SANITY_DATASET!,
    apiVersion: e.NEXT_PUBLIC_SANITY_API_VERSION ?? "2026-04-10",
    token: e.SANITY_API_WRITE_TOKEN,
    useCdn: false,
  });
  const asset = await client.assets.upload("image", Buffer.from(await file.arrayBuffer()), { filename: file.name, contentType: file.type });
  return { assetId: asset._id, url: asset.url };
}
