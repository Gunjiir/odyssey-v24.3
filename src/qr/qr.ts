import QRCode from "qrcode";

type QrPngOptions = {
  margin?: number;
  scale?: number;
  darkColor?: string;
  lightColor?: string;
};

export async function generateQrPng(dataUrl: string, options?: QrPngOptions): Promise<Buffer> {
  return QRCode.toBuffer(dataUrl, {
    type: "png",
    errorCorrectionLevel: "M",
    margin: options?.margin ?? 4,
    scale: options?.scale ?? 8,
    color: {
      dark: options?.darkColor ?? "#000000",
      light: options?.lightColor ?? "#FFFFFF"
    }
  });
}

export async function generateQrSvg(dataUrl: string): Promise<string> {
  return QRCode.toString(dataUrl, {
    type: "svg",
    errorCorrectionLevel: "M",
    margin: 2
  });
}
