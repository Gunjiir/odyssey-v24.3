export type OrderSummary = {
  orderNumber?: string | null;
  productType: string;
  status: string;
  stage?: string;
  createdAt: string;
  payerEmail?: string | null;
  series?: { volumeNumber: number; totalVolumes: number } | null;
  download?: { book?: string; workbook?: string; corrections?: string };
  artifacts?: {
    bookPdf?: boolean;
    workbookPdf?: boolean;
    correctionsPdf?: boolean;
    packPdf?: boolean;
    bookPrint?: boolean;
    workbookPrint?: boolean;
  };
  upgrades?: { hasUpgrades?: boolean };
  bookPdfAvailable?: boolean;
  workbookPdfAvailable?: boolean;
  correctionsPdfAvailable?: boolean;
  packPdfAvailable?: boolean;
  upgradesAvailable?: boolean;
};

export type OrderDetail = {
  orderNumber?: string | null;
  productType: string;
  status: string;
  createdAt: string;
  series?: { volumeNumber: number; totalVolumes: number } | null;
  printStatus?: string | null;
  trackingUrl?: string | null;
  corrections?: Array<{ page: number; correction: string }>;
  bookPdfAvailable?: boolean;
  activityPdfAvailable?: boolean;
  correctionsPdfAvailable?: boolean;
  packPdfAvailable?: boolean;
};

export type OrderStatus = {
  state: "processing" | "ready" | "issue";
  message: string;
  bookPdfAvailable?: boolean;
  workbookPdfAvailable?: boolean;
  printStatus?: string | null;
};

export type ArtifactsAvailability = {
  bookPdf: { available: boolean };
  activityPdf: { available: boolean };
  correctionsPdf: { available: boolean };
  packPdf?: { available: boolean };
  print?: { status: string | null };
};

export type MeResponse = {
  user: { id: string; email: string } | null;
};
