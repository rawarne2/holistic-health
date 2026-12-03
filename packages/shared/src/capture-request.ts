import { z } from "zod";

// Base64 text is about 4/3 the size of the image. 4,000,000 characters keeps the
// whole request under Vercel's 4.5 MB body limit and Claude's 5 MB image limit.
export const MAX_IMAGE_BASE64_LENGTH = 4_000_000;

export const CaptureImageSchema = z.object({
  media_type: z.enum(["image/jpeg", "image/png", "image/webp"]),
  data: z.string().min(1).max(MAX_IMAGE_BASE64_LENGTH),
});

export const CaptureRequestSchema = z
  .object({
    text: z.string().trim().min(1).max(2000).optional(),
    image: CaptureImageSchema.optional(),
    /** "workout" tells the AI the capture is a workout; otherwise it decides for itself. */
    mode: z.enum(["any", "workout"]).optional(),
  })
  .refine((value) => value.text !== undefined || value.image !== undefined, {
    message: "Provide text, an image, or both",
  });

export type CaptureImage = z.infer<typeof CaptureImageSchema>;
export type CaptureRequest = z.infer<typeof CaptureRequestSchema>;
