export const STORY_IMAGE_PAGES_TOTAL = 12;
export const IDENTITY_IMAGE_COUNT = 7;
export const DEFAULT_IDENTITY_PAGE_INDEXES = [0, 1, 3, 6, 8, 10, 11];

export function assertImagePlan(): void {
  const unique = new Set(DEFAULT_IDENTITY_PAGE_INDEXES);
  if (unique.size !== DEFAULT_IDENTITY_PAGE_INDEXES.length) {
    throw new Error("IMAGE_PLAN_INVALID: duplicate identity page indexes");
  }
  if (DEFAULT_IDENTITY_PAGE_INDEXES.length !== IDENTITY_IMAGE_COUNT) {
    throw new Error("IMAGE_PLAN_INVALID: identity count mismatch");
  }
  for (const idx of DEFAULT_IDENTITY_PAGE_INDEXES) {
    if (idx < 0 || idx >= STORY_IMAGE_PAGES_TOTAL) {
      throw new Error("IMAGE_PLAN_INVALID: identity index out of range");
    }
  }
}

export function getImageModeForStoryPage(pageIndex: number): "IDENTITY" | "SCENERY" {
  if (pageIndex < 0 || pageIndex >= STORY_IMAGE_PAGES_TOTAL) return "SCENERY";
  return DEFAULT_IDENTITY_PAGE_INDEXES.includes(pageIndex) ? "IDENTITY" : "SCENERY";
}

// Backward compatible wrapper
export function getImageModeForPage(pageIndex: number, _totalPages: number): "IDENTITY" | "SCENERY" {
  return getImageModeForStoryPage(pageIndex);
}

assertImagePlan();
