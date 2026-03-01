type RenderOptions = {
  html: string;
  format?: "A4" | "A5";
  widthMm?: number;
  heightMm?: number;
  printBackground?: boolean;
};

export async function renderHtmlToPdf({
  html,
  format,
  widthMm,
  heightMm,
  printBackground
}: RenderOptions): Promise<Buffer> {
  let chromium: any;
  try {
    const mod = await import("playwright");
    chromium = mod.chromium;
  } catch (err) {
    throw new Error(
      "Playwright is required for HTML-to-PDF rendering. Install with `npm i -D playwright`."
    );
  }

  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.emulateMedia({ media: "print" });
    await page.setContent(html, { waitUntil: "load" });
    await page.waitForLoadState("networkidle").catch(() => undefined);
    const pdfOptions: Record<string, any> = {
      printBackground: Boolean(printBackground),
      preferCSSPageSize: true,
      displayHeaderFooter: false,
      margin: { top: "0mm", right: "0mm", bottom: "0mm", left: "0mm" }
    };
    if (typeof widthMm === "number" && typeof heightMm === "number") {
      pdfOptions.width = `${widthMm}mm`;
      pdfOptions.height = `${heightMm}mm`;
      delete pdfOptions.format;
    } else if (typeof format === "string") {
      pdfOptions.format = format;
    }
    const buffer = await page.pdf(pdfOptions);
    return Buffer.from(buffer);
  } finally {
    await browser.close();
  }
}
