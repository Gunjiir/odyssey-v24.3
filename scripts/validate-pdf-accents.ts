import { generateBookPdf } from "../src/pdf/pdfGenerator.js";

async function main() {
  const storyPages = Array.from({ length: 24 }, (_, idx) => ({
    page: idx + 1,
    text: idx === 0 ? "Ce livre appartient à : Éléonore." : "Une scène douce pour D’Angelo."
  }));
  const imageResults = storyPages.map((p) => ({ page: p.page, url: null }));
  const buffer = await generateBookPdf({
    title: "Éléonore",
    storyPages,
    imageResults,
    childAge: 7
  });
  if (!buffer || buffer.length === 0) {
    throw new Error("PDF buffer is empty");
  }
  console.log("PDF generated with accented characters (size bytes):", buffer.length);
}

main().catch((err) => {
  console.error(err?.message ?? err);
  process.exit(1);
});

