import { z } from "zod";

export const VariantSchema = z.object({
  id: z.string().min(1),
  hook: z.string().min(1),
  benefit: z.string().min(1),
  proof: z.string().min(1),
  cta: z.string().min(1),
  accent: z.string().regex(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i),
  bg: z.string().regex(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i),
});

export const AspectSchema = z.enum(["9x16", "4x5", "1x1", "16x9"]);

export const AdPropsSchema = z.object({
  v: VariantSchema,
  aspect: AspectSchema,
});

export type Variant = z.infer<typeof VariantSchema>;
export type AdProps = z.infer<typeof AdPropsSchema>;
