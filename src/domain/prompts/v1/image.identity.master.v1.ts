import { PROMPT_VERSION as BASE_VERSION, TEMPLATE as BASE_TEMPLATE } from "./image.base.master.v1.js";

export const PROMPT_VERSION = BASE_VERSION;

const VARIANT_BLOCK = `
IDENTITY CONSTRAINTS

- Prioritize facial likeness and identity consistency across pages
- Close-up framing allowed when it improves likeness
- No distorted face, no warped eyes, no asymmetry, no deformed hands
- Preserve recognizable features and stable proportions
`;

export const TEMPLATE = `${BASE_TEMPLATE}\n\n${VARIANT_BLOCK}`;
