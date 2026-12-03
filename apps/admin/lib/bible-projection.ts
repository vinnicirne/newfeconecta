import { z } from "zod";

const bibleProjectionSchema = z.object({
  reference: z.string().trim().min(1).max(64),
  text: z.string().trim().min(1).max(30000),
});

export type BibleProjection = z.infer<typeof bibleProjectionSchema>;

export const BIBLE_PROJECTION_VERSIONS = ["NVI", "ACF", "AA", "KJF"] as const;
export type BibleProjectionVersion = (typeof BIBLE_PROJECTION_VERSIONS)[number];

export function projectionBibleUrl(version: BibleProjectionVersion) {
  return `/bible/${version.toLowerCase()}.json`;
}

export function splitProjectionReference(reference: string) {
  const [citation, suffix] = reference.split(" · ");
  const version = BIBLE_PROJECTION_VERSIONS.find(value => value === suffix) ?? "NVI";
  return { citation, version };
}

export function withProjectionVersion(reference: string, version: BibleProjectionVersion) {
  return version === "NVI" ? reference : `${reference} · ${version}`;
}

export function readBibleProjection(value: unknown) {
  const parsed = bibleProjectionSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
