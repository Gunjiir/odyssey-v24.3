import { EXTERNAL_CHALLENGE_POOL } from "./externalChallenges.js";
import { INTERNAL_CHALLENGE_POOL } from "./internalChallenges.js";
import { SECONDARY_CHARACTER_POOL } from "./secondaryCharacters.js";
import { SET_PIECE_POOL } from "./setPieces.js";
import { CLOSING_TAKEAWAY_POOL } from "./closingTakeaways.js";

export {
  EXTERNAL_CHALLENGE_POOL,
  INTERNAL_CHALLENGE_POOL,
  SECONDARY_CHARACTER_POOL,
  SET_PIECE_POOL,
  CLOSING_TAKEAWAY_POOL
};

export function getVariationPoolIssues(pools?: {
  external?: readonly unknown[];
  internal?: readonly unknown[];
  secondary?: readonly unknown[];
  setPieces?: readonly unknown[];
  closing?: readonly unknown[];
}) {
  const external = pools?.external ?? EXTERNAL_CHALLENGE_POOL;
  const internal = pools?.internal ?? INTERNAL_CHALLENGE_POOL;
  const secondary = pools?.secondary ?? SECONDARY_CHARACTER_POOL;
  const setPieces = pools?.setPieces ?? SET_PIECE_POOL;
  const closing = pools?.closing ?? CLOSING_TAKEAWAY_POOL;
  const issues: string[] = [];
  if (external.length < 60) issues.push("EXTERNAL_CHALLENGE_POOL<60");
  if (internal.length < 40) issues.push("INTERNAL_CHALLENGE_POOL<40");
  if (secondary.length < 80) issues.push("SECONDARY_CHARACTER_POOL<80");
  if (setPieces.length < 40) issues.push("SET_PIECE_POOL<40");
  if (closing.length < 30) issues.push("CLOSING_TAKEAWAY_POOL<30");
  return issues;
}

export function assertVariationPools(isProd: boolean) {
  const issues = getVariationPoolIssues();
  if (issues.length && isProd) {
    throw new Error(`VARIATION_POOLS_TOO_SMALL: ${issues.join(",")}`);
  }
  return issues;
}
