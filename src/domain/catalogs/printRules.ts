export const PRINT = {
  workbook: {
    pageSize: "A5",
    marginInnerMm: 20,
    marginOuterMm: 12,
    marginTopMm: 12,
    marginBottomMm: 12,
    background: "white",
    lineArt: {
      COCON: "BOLD",
      ACTION: "MEDIUM",
      HEROIQUE: "FINE"
    }
  },
  qr: {
    highContrast: true,
    background: "white"
  }
} as const;
