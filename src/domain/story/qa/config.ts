export const QA_MAX_PASSES = 2;
export const QA_MAX_CRITIQUE_CALLS = 2;
export const QA_MAX_REFINE_CALLS = 1;
export const QA_MAX_PAGES_TO_REFINE = 6;
export const QA_MAX_RESCUE_CALLS = 4;

export const QA_CRITIQUE_MODEL = "gpt-4o-mini";
export const QA_REFINE_MODEL = "gpt-4o-mini";
export const QA_CRITIQUE_MAX_OUTPUT_TOKENS = 800;
export const QA_REFINE_MAX_OUTPUT_TOKENS = 1600;

export const QA_MAX_ORDER_COST_EUR = 1.5;
export const QA_EST_INPUT_TOKEN_COST_EUR = 0.0000012;
export const QA_EST_OUTPUT_TOKEN_COST_EUR = 0.0000048;

// Input caps to keep prompts bounded and predictable.
export const QA_MAX_PAGE_CHARS = 1800;
export const QA_MAX_TOTAL_CHARS = 9000;

// Editing constraints.
export const QA_REFINE_MAX_DELTA_PERCENT = 15;
export const QA_POLISH_MAX_DELTA_PERCENT = 10;

// Backward-compatible aliases used by existing modules/tests.
export const QA_MAX_PAGES_TO_FIX = QA_MAX_PAGES_TO_REFINE;
export const QA_MAX_REFINE_ATTEMPTS = QA_MAX_REFINE_CALLS;
export const QA_MAX_POLISH_ATTEMPTS = 0;
