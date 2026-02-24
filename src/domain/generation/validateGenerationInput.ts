import { ZodError } from "zod";
import { generationInputSchema, type GenerationInputV1 } from "./generationInput.js";

function formatZodError(error: ZodError): string {
  return error.issues
    .map((issue) => {
      const path = issue.path.length ? issue.path.join(".") : "root";
      return `${path}: ${issue.message}`;
    })
    .join("; ");
}

export function validateGenerationInput(data: unknown): GenerationInputV1 {
  const parsed = generationInputSchema.safeParse(data);
  if (parsed.success) return parsed.data;
  const detail = formatZodError(parsed.error);
  const message = detail ? `INPUT_INVALID: ${detail}` : "INPUT_INVALID: invalid generation input";
  const err = new Error(message);
  (err as { details?: string[] }).details = parsed.error.issues.map((issue) => {
    const path = issue.path.length ? issue.path.join(".") : "root";
    return `${path}: ${issue.message}`;
  });
  throw err;
}
