import { spawnSync } from "child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

type PdfXConvertResult = {
  buffer: Buffer | null;
  warnings: string[];
};

function tryGhostscript(binary: string, inputPath: string, outputPath: string) {
  const args = [
    "-dBATCH",
    "-dNOPAUSE",
    "-sDEVICE=pdfwrite",
    "-dPDFX",
    "-dCompatibilityLevel=1.6",
    `-sOutputFile=${outputPath}`,
    inputPath
  ];
  const res = spawnSync(binary, args, { encoding: "utf8" });
  if (res.error) return { ok: false, error: res.error.message };
  if (res.status !== 0) {
    return { ok: false, error: res.stderr || res.stdout || "Ghostscript failed" };
  }
  return { ok: true };
}

export function tryConvertToPdfX4(buffer: Buffer): PdfXConvertResult {
  const warnings: string[] = [];
  const tempDir = mkdtempSync(join(tmpdir(), "pdfx-"));
  const inputPath = join(tempDir, "input.pdf");
  const outputPath = join(tempDir, "output.pdf");
  writeFileSync(inputPath, buffer);

  const binaries = ["gswin64c", "gswin32c", "gs"];
  let converted = false;
  for (const bin of binaries) {
    const res = tryGhostscript(bin, inputPath, outputPath);
    if (res.ok) {
      converted = true;
      break;
    }
  }
  if (!converted) {
    warnings.push("Ghostscript not available; PDF/X-4 conversion skipped");
    return { buffer: null, warnings };
  }

  try {
    const out = readFileSync(outputPath);
    return { buffer: out, warnings };
  } catch (err: any) {
    warnings.push(`Failed to read converted PDF: ${err?.message ?? err}`);
    return { buffer: null, warnings };
  }
}
