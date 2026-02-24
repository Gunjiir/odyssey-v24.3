import fs from "node:fs";

type ImageInput = {
  page?: number;
  url?: string | null;
};

function isHttpUrl(value: string) {
  return /^https?:\/\//i.test(value);
}

function looksLikeLocalPath(value: string) {
  return /^[a-zA-Z]:\\|^\//.test(value);
}

export function precheckPdfResources(params: {
  imageResults: ImageInput[];
  totalPages: number;
  placeholderUrl?: string | null;
  fontPaths?: string[];
  fileExists?: (path: string) => boolean;
}) {
  const fileExists = params.fileExists ?? ((path: string) => fs.existsSync(path));
  const totalPages = Math.max(1, Math.trunc(params.totalPages));
  const placeholderUrl = String(params.placeholderUrl ?? "").trim() || null;
  const byPage = new Map<number, string>();
  const missingLocalFiles: string[] = [];

  for (const item of params.imageResults) {
    const page = Number(item?.page);
    const rawUrl = String(item?.url ?? "").trim();
    if (!Number.isInteger(page) || page < 1 || page > totalPages || !rawUrl) continue;

    if (isHttpUrl(rawUrl)) {
      byPage.set(page, rawUrl);
      continue;
    }
    if (looksLikeLocalPath(rawUrl)) {
      if (fileExists(rawUrl)) {
        byPage.set(page, rawUrl);
      } else {
        missingLocalFiles.push(rawUrl);
        if (placeholderUrl) byPage.set(page, placeholderUrl);
      }
      continue;
    }
    byPage.set(page, rawUrl);
  }

  const missingPages: number[] = [];
  for (let page = 1; page <= totalPages; page += 1) {
    if (byPage.has(page)) continue;
    missingPages.push(page);
    if (placeholderUrl) byPage.set(page, placeholderUrl);
  }

  const normalizedResults = Array.from(byPage.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([page, url]) => ({ page, url }));

  const missingFonts = (params.fontPaths ?? []).filter((fontPath) => !fileExists(fontPath));

  return {
    normalizedResults,
    missingPages,
    missingLocalFiles,
    missingFonts,
    usedPlaceholder:
      Boolean(placeholderUrl) && (missingPages.length > 0 || missingLocalFiles.length > 0)
  };
}
