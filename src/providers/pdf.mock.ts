export function mockPdfUrls(): { bookPdfUrl: string; workbookPdfUrl: string; packPdfUrl: string } {
  return {
    bookPdfUrl: "https://example.test/pdf/book.pdf",
    workbookPdfUrl: "https://example.test/pdf/workbook.pdf",
    packPdfUrl: "https://example.test/pdf/pack.pdf"
  };
}

export function mockPdfBuffer(): Buffer {
  const content = "%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Contents 4 0 R >>\nendobj\n4 0 obj\n<< /Length 44 >>\nstream\nBT /F1 18 Tf 72 200 Td (ODYSSEY) Tj ET\nendstream\nendobj\nxref\n0 5\n0000000000 65535 f \n0000000010 00000 n \n0000000062 00000 n \n0000000114 00000 n \n0000000196 00000 n \ntrailer\n<< /Root 1 0 R /Size 5 >>\nstartxref\n280\n%%EOF";
  return Buffer.from(content, "utf8");
}
