import { spawnSync } from "child_process";

export type PdfXInspection = {
  isPdfX: boolean;
  pdfxFlavor?: string;
  warnings: string[];
};

function findPdfXMarker(content: string): string | null {
  const markers = ["PDF/X-4", "PDF/X-3", "PDF/X-1", "GTS_PDFXVersion"];
  for (const marker of markers) {
    if (content.includes(marker)) return marker;
  }
  return null;
}

function tryPdfInfo(buffer: Buffer): PdfXInspection | null {
  try {
    const res = spawnSync("pdfinfo", ["-"], {
      input: buffer,
      encoding: "utf8",
      maxBuffer: 1024 * 1024
    });
    if (res.error) return null;
    const output = `${res.stdout ?? ""}${res.stderr ?? ""}`;
    const marker = findPdfXMarker(output);
    return {
      isPdfX: Boolean(marker),
      pdfxFlavor: marker ?? undefined,
      warnings: marker ? [] : ["pdfinfo available but no PDF/X marker found"]
    };
  } catch {
    return null;
  }
}

export function inspectPdfX(buffer: Buffer): PdfXInspection {
  const warnings: string[] = [];
  if (!buffer || buffer.length < 10) {
    return { isPdfX: false, warnings: ["PDF buffer is empty or too small"] };
  }
  const header = buffer.subarray(0, 8).toString("utf8");
  if (!header.startsWith("%PDF")) {
    warnings.push("Missing PDF header");
  }

  const info = tryPdfInfo(buffer);
  if (info) {
    return { ...info, warnings: [...warnings, ...info.warnings] };
  }

  const content = buffer.toString("latin1");
  const marker = findPdfXMarker(content);
  if (!marker) warnings.push("No PDF/X marker found");

  return {
    isPdfX: Boolean(marker),
    pdfxFlavor: marker ?? undefined,
    warnings
  };
}
