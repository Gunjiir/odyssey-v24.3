import type { GenerationInputV1 } from "../../generation/generationInput.js";
import type { StoryOutput } from "../../generation/storyOutput.schema.js";
import type { LLMProvider } from "../../../providers/llm/factory.js";
import type { AuditIssue } from "./auditPass.js";
import { QA_POLISH_MAX_DELTA_PERCENT } from "./config.js";
import { runRefinePass } from "./refinePass.js";
import type { StoryQaIssue } from "./validators.js";

export async function runPolishPass(params: {
  story: StoryOutput;
  generationInput: GenerationInputV1;
  symbolName?: string;
  pagesToFix: number[];
  localIssues: StoryQaIssue[];
  auditIssues: AuditIssue[];
  mode: "sim" | "live";
  llm?: LLMProvider;
}): Promise<{ story: StoryOutput; editedPages: number[]; mode: "deterministic" | "llm" }> {
  return runRefinePass({
    ...params,
    deltaPercent: QA_POLISH_MAX_DELTA_PERCENT
  });
}
