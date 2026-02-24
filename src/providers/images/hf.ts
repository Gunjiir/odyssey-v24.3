import { ImageGenerateParams, ImageGenerateResult, ImageProvider } from "./types.js";

type HFConfig = {
  endpoint: string;
  apiToken: string;
  timeoutMs?: number;
};

export class HFImageProvider implements ImageProvider {
  private endpoint: string;
  private apiToken: string;
  private timeoutMs: number;

  constructor(config: HFConfig) {
    this.endpoint = config.endpoint;
    this.apiToken = config.apiToken;
    this.timeoutMs = config.timeoutMs ?? 120000;
  }

  async generateImage(params: ImageGenerateParams): Promise<ImageGenerateResult> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const payload = {
        inputs: params.prompt,
        parameters: {
          negative_prompt: params.negativePrompt,
          num_inference_steps: params.steps,
          guidance_scale: params.guidanceScale,
          seed: params.seed,
          width: params.width,
          height: params.height,
          reference_image: params.references?.[0]?.url,
          reference_strength: params.referenceStrength
        }
      };
      const res = await fetch(this.endpoint, {
        method: "POST",
        headers: {
          authorization: `Bearer ${this.apiToken}`,
          "content-type": "application/json"
        },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      if (!res.ok) {
        const text = await res.text();
        const error = new Error(`HF request failed: ${res.status} ${text}`) as Error & {
          status?: number;
        };
        error.status = res.status;
        throw error;
      }
      const contentType = res.headers.get("content-type") ?? "";
      if (!contentType.includes("application/json")) {
        const buf = Buffer.from(await res.arrayBuffer());
        const base64 = buf.toString("base64");
        const url = `data:${contentType || "image/png"};base64,${base64}`;
        return { url, provider: "sd_hf", meta: params.meta ?? {} };
      }
      const json = (await res.json()) as any;
      const url = json?.url ?? json?.output?.[0];
      if (!url || typeof url !== "string") {
        throw new Error("HF response missing image url");
      }
      return { url, provider: "sd_hf", meta: params.meta ?? {} };
    } finally {
      clearTimeout(timeout);
    }
  }
}
