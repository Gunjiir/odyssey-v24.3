import { z } from "zod";

export const pageDataSchema = z.object({
  sceneIntent: z.string(),
  externalChallenge: z.string().optional(),
  internalChallenge: z.string().optional(),
  secondaryCharacters: z.array(z.string()).optional()
});

export type PageDataShape = z.infer<typeof pageDataSchema>;
