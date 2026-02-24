import PDFDocument from "pdfkit";
import type { WorkbookPlan } from "./planTypes.js";
import type { WorkbookPromptOutput } from "./generator.js";
import { PRINT } from "../catalogs/printRules.js";

type QrOptions = {
  qrPng?: Buffer;
  qrUrl?: string;
  qrPlacement?: "end" | "inside_cover" | "both";
};

type ImageEntry = { page: number; url?: string | null; status?: string | null };

async function fetchImageBuffer(url: string): Promise<Buffer | null> {
  try {
    if (url.startsWith("mock://")) return null;
    const res = await fetch(url);
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  } catch {
    return null;
  }
}

function mmToPt(mm: number) {
  return (mm / 25.4) * 72;
}

function applyBackground(doc: any) {
  const { width, height } = doc.page;
  doc.save();
  doc.rect(0, 0, width, height).fill(PRINT.workbook.background);
  doc.restore();
}

function createWorkbookDoc() {
  const margins = {
    top: mmToPt(PRINT.workbook.marginTopMm),
    bottom: mmToPt(PRINT.workbook.marginBottomMm),
    left: mmToPt(PRINT.workbook.marginInnerMm),
    right: mmToPt(PRINT.workbook.marginOuterMm)
  };
  return new PDFDocument({ size: PRINT.workbook.pageSize, margins });
}

function renderQrPage(doc: any, qrPng: Buffer, qrUrl?: string, title = "Acces parent") {
  doc.addPage();
  applyBackground(doc);
  doc.fontSize(18).text(title, { align: "center" });
  doc.moveDown(1);
  const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const size = Math.min(240, pageWidth);
  const x = (doc.page.width - size) / 2;
  const y = doc.y;
  doc.image(qrPng, x, y, { width: size, height: size });
  doc.moveDown(1.5);
  if (qrUrl) {
    doc.fontSize(10).text(qrUrl, { align: "center" });
  }
}

export async function generateWorkbookPdf(params: {
  title: string;
  plan: WorkbookPlan;
  prompts: WorkbookPromptOutput[];
  solutions: WorkbookPromptOutput[];
  qr?: QrOptions;
  activityImages?: ImageEntry[];
  solutionImages?: ImageEntry[];
}): Promise<Buffer> {
  const doc = createWorkbookDoc();
  const chunks: Buffer[] = [];
  return new Promise<Buffer>(async (resolve, reject) => {
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const { qr } = params;
    applyBackground(doc);
    doc.fontSize(20).text(params.title, { align: "center" });
    doc.moveDown(1);
    doc.fontSize(12).text(`Cahier d'activites - ${params.plan.totalPages} pages`, {
      align: "center"
    });

    if (qr?.qrPng && (qr.qrPlacement === "inside_cover" || qr.qrPlacement === "both")) {
      renderQrPage(doc, qr.qrPng, qr.qrUrl, "Tableau de bord");
    }

    const activityImageMap = new Map<number, string>();
    (params.activityImages ?? []).forEach((img) => {
      if (img?.page && img.url) activityImageMap.set(img.page, img.url);
    });
    const solutionImageMap = new Map<number, string>();
    (params.solutionImages ?? []).forEach((img) => {
      if (img?.page && img.url) solutionImageMap.set(img.page, img.url);
    });

    for (const page of params.plan.pages) {
      doc.addPage();
      applyBackground(doc);
      doc.fontSize(16).text(`Page ${page.index} - ${page.typeActivite}`, { align: "left" });
      doc.moveDown(0.5);
      doc.fontSize(10).text(page.themePage, { align: "left" });

      const imgUrl = activityImageMap.get(page.index);
      if (imgUrl) {
        const buffer = await fetchImageBuffer(imgUrl);
        if (buffer) {
          const maxWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
          doc.image(buffer, doc.page.margins.left, doc.y + 10, {
            width: maxWidth
          });
        }
      }
    }

    if (params.solutions.length) {
      doc.addPage();
      applyBackground(doc);
      doc.fontSize(18).text("Corrections", { align: "center" });
      doc.moveDown(1);
      for (const solution of params.solutions) {
        doc.addPage();
        applyBackground(doc);
        doc.fontSize(14).text(`Correction ${solution.index}`, { align: "left" });
        const covers = solution.solutionFor?.length
          ? `Pages: ${solution.solutionFor.join(", ")}`
          : "";
        doc.fontSize(10).text(covers, { align: "left" });
        const imgUrl = solutionImageMap.get(solution.index);
        if (imgUrl) {
          const buffer = await fetchImageBuffer(imgUrl);
          if (buffer) {
            const maxWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
            doc.image(buffer, doc.page.margins.left, doc.y + 10, {
              width: maxWidth
            });
          }
        }
      }
    }

    if (qr?.qrPng && (qr.qrPlacement === "end" || qr.qrPlacement === "both")) {
      renderQrPage(doc, qr.qrPng, qr.qrUrl, "Acces parent");
    }

    doc.end();
  });
}

export async function generateWorkbookCorrectionsPdf(params: {
  title: string;
  solutions: WorkbookPromptOutput[];
  qr?: QrOptions;
  solutionImages?: ImageEntry[];
}): Promise<Buffer> {
  const doc = createWorkbookDoc();
  const chunks: Buffer[] = [];
  return new Promise<Buffer>(async (resolve, reject) => {
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    applyBackground(doc);
    doc.fontSize(20).text(params.title, { align: "center" });
    doc.moveDown(1);
    doc.fontSize(12).text("Corrections", { align: "center" });

    const solutionImageMap = new Map<number, string>();
    (params.solutionImages ?? []).forEach((img) => {
      if (img?.page && img.url) solutionImageMap.set(img.page, img.url);
    });

    for (const solution of params.solutions) {
      doc.addPage();
      applyBackground(doc);
      doc.fontSize(14).text(`Correction ${solution.index}`, { align: "left" });
      const covers = solution.solutionFor?.length
        ? `Pages: ${solution.solutionFor.join(", ")}`
        : "";
      doc.fontSize(10).text(covers, { align: "left" });
      const imgUrl = solutionImageMap.get(solution.index);
      if (imgUrl) {
        const buffer = await fetchImageBuffer(imgUrl);
        if (buffer) {
          const maxWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
          doc.image(buffer, doc.page.margins.left, doc.y + 10, {
            width: maxWidth
          });
        }
      }
    }

    if (params.qr?.qrPng && (params.qr.qrPlacement === "end" || params.qr.qrPlacement === "both")) {
      renderQrPage(doc, params.qr.qrPng, params.qr.qrUrl, "Acces parent");
    }

    doc.end();
  });
}


