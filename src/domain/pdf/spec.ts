export type PdfSpec = {
  trimMm: { width: number; height: number };
  bleedMm: number;
  safeMarginMm: number;
  dpi: number;
};

export type CoverProductType = "BOOK_A4" | "WORKBOOK_A5";
export type CoverWrapSpec = PdfSpec & {
  productType: CoverProductType;
  spineMm: number;
  totalWidthMm: number;
  totalHeightMm: number;
};

export function mmToPt(mm: number): number {
  return (mm * 72) / 25.4;
}

export function pageSizeWithBleedMm(trim: { width: number; height: number }, bleedMm: number) {
  return {
    width: trim.width + bleedMm * 2,
    height: trim.height + bleedMm * 2
  };
}

export const BOOK_INTERIOR_SPEC: PdfSpec = {
  trimMm: { width: 210, height: 297 },
  bleedMm: 3,
  safeMarginMm: 12,
  dpi: 300
};

export const WORKBOOK_INTERIOR_SPEC: PdfSpec = {
  trimMm: { width: 148, height: 210 },
  bleedMm: 3,
  safeMarginMm: 12,
  dpi: 300
};

export const DEFAULT_PAPER_THICKNESS_MM_PER_PAGE = 0.05;
export const COVER_SAFE_MARGIN_MM = 15;

export function calculateSpineMm(
  totalPages: number,
  paperThicknessMm = DEFAULT_PAPER_THICKNESS_MM_PER_PAGE
) {
  const pages = Math.max(1, Math.floor(totalPages));
  return Number((pages * paperThicknessMm).toFixed(3));
}

export function getCoverSpec(spineMm: number): PdfSpec & { spineMm: number; totalWidthMm: number } {
  const totalWidthMm = BOOK_INTERIOR_SPEC.trimMm.width * 2 + spineMm + BOOK_INTERIOR_SPEC.bleedMm * 2;
  return {
    ...BOOK_INTERIOR_SPEC,
    spineMm,
    totalWidthMm
  };
}

export function getCoverWrapSpec(params: {
  productType: CoverProductType;
  totalPages: number;
  paperThicknessMmPerPage?: number;
}): CoverWrapSpec {
  const trimSpec =
    params.productType === "BOOK_A4" ? BOOK_INTERIOR_SPEC : WORKBOOK_INTERIOR_SPEC;
  const bleedMm = trimSpec.bleedMm;
  const spineMm = calculateSpineMm(
    params.totalPages,
    params.paperThicknessMmPerPage ?? DEFAULT_PAPER_THICKNESS_MM_PER_PAGE
  );
  const totalWidthMm = trimSpec.trimMm.width * 2 + spineMm + bleedMm * 2;
  const totalHeightMm = trimSpec.trimMm.height + bleedMm * 2;
  return {
    ...trimSpec,
    safeMarginMm: COVER_SAFE_MARGIN_MM,
    productType: params.productType,
    spineMm,
    totalWidthMm,
    totalHeightMm
  };
}
