export const TEXT_MAX_RETRIES = 2;
export const IMAGE_MAX_RETRIES = 2;
export const PRINT_MAX_RETRIES = 1;
export const IMAGE_FAILURE_THRESHOLD_RATIO = 0.3;

export const TIMEOUTS_MS = {
  text: 240000,
  image: 120000,
  pdf: 30000,
  print: 20000
} as const;
