import { closedBookFormSchemaV1, closedWorkbookFormSchemaV1, SCHEMA_VERSION } from "../src/domain/contracts/closedForm.v1.js";

const book = {
  schemaVersion: SCHEMA_VERSION,
  productType: "BOOK",
  form: {
    childName: "Mila",
    childAge: 7,
    childGender: "neutral",
    avatar: {
      hairStyle: "short",
      hairColor: "brown",
      eyeColor: "hazel",
      skinTone: "medium",
      glasses: "none",
      hearingAid: "none",
      mobility: "none",
      signatureMark: "freckles"
    },
    agingMode: null,
    comfortObject: { type: "teddy", name: "Mallow" },
    pet: { type: "cat", name: "Nova" },
    parentName: "Alex",
    refugePhrase: { presetId: "preset_2" },
    inclusion: {
      theme: "none",
      companionNamePreset: "Lumi",
      magicalTool: "calm_compass",
      inclusionPower: "calming_light"
    },
    universe: "FOREST",
    narrativeArchetype: "tiny_explorer",
    passions: ["music", "puzzles"],
    fearToSolve: "new_places",
    auraColor: "blue",
    magicSymbol: "spiral_star",
    finalBadge: "star_friend",
    visualStyleId: "watercolor_soft",
    colorPalette: "soft_pastel",
    languages: { primary: "fr" },
    totalPages: 20,
    climaxPagesCount: 2,
    safety: { pegiLevel: "3", contentFilterStrict: true, hallucinationGuard: true }
  }
};

const workbook = {
  schemaVersion: SCHEMA_VERSION,
  productType: "WORKBOOK",
  form: {
    ...book.form,
    workbook: {
      totalPages: 50,
      lineArtStyle: "worksheet_bw",
      zoneEcritureLangue: false,
      planMode: "auto",
      pointAndClickEnabled: true
    }
  }
};

const bookCheck = closedBookFormSchemaV1.safeParse(book.form);
const workbookCheck = closedWorkbookFormSchemaV1.safeParse(workbook.form);
console.log("Book valid:", bookCheck.success);
if (!bookCheck.success) console.log("Book errors:", bookCheck.error.issues);
console.log("Workbook valid:", workbookCheck.success);
if (!workbookCheck.success) console.log("Workbook errors:", workbookCheck.error.issues);
console.log(JSON.stringify({ book, workbook }, null, 2));

