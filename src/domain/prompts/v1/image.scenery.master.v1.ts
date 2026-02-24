import { PROMPT_VERSION as BASE_VERSION, TEMPLATE as BASE_TEMPLATE } from "./image.base.master.v1.js";

export const PROMPT_VERSION = BASE_VERSION;

const VARIANT_BLOCK = `
SCENERY CONSTRAINTS

- Wide shot or full body framing; character small in frame
- Emphasize environment, decor, and atmosphere over face detail
- No close-up face, no portrait framing
- Keep composition clear with readable silhouettes
`;

export const TEMPLATE = `${BASE_TEMPLATE}\n\n${VARIANT_BLOCK}`;
