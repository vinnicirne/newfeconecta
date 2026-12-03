import { z } from "zod";

const bibleProjectionSchema = z.object({
  reference: z.string().trim().min(1).max(64),
  text: z.string().trim().min(1).max(30000),
});

export type BibleProjection = z.infer<typeof bibleProjectionSchema>;

export function readBibleProjection(value: unknown) {
  const parsed = bibleProjectionSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
