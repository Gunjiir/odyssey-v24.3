import { readFileSync } from "fs";
import { resolve } from "path";

let cached: string | null = null;

export function getEmbeddedFontCss() {
  if (cached) return cached;
  const nunitoPath = resolve(process.cwd(), "src/pdf/fonts/Nunito-Regular.woff2");
  const ebRegularPath = resolve(process.cwd(), "assets/fonts/EBGaramond-Regular.ttf");
  const ebItalicPath = resolve(process.cwd(), "assets/fonts/EBGaramond-Italic.ttf");
  const ebSemiBoldPath = resolve(process.cwd(), "assets/fonts/EBGaramond-SemiBold.ttf");
  const nunito = readFileSync(nunitoPath).toString("base64");
  const ebRegular = readFileSync(ebRegularPath).toString("base64");
  const ebItalic = readFileSync(ebItalicPath).toString("base64");
  const ebSemiBold = readFileSync(ebSemiBoldPath).toString("base64");
  cached = `
@font-face {
  font-family: "Nunito";
  src: url("data:font/woff2;base64,${nunito}") format("woff2");
  font-weight: 400;
  font-style: normal;
}
@font-face {
  font-family: "EB Garamond";
  src: url("data:font/ttf;base64,${ebRegular}") format("truetype");
  font-weight: 400;
  font-style: normal;
}
@font-face {
  font-family: "EB Garamond";
  src: url("data:font/ttf;base64,${ebItalic}") format("truetype");
  font-weight: 400;
  font-style: italic;
}
@font-face {
  font-family: "EB Garamond";
  src: url("data:font/ttf;base64,${ebSemiBold}") format("truetype");
  font-weight: 600;
  font-style: normal;
}
`;
  return cached;
}
