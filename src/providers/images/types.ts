export type ImageReference = {
  url: string;
  type?: string;
};

export type ImageGenerateParams = {
  prompt: string;
  negativePrompt?: string;
  references?: ImageReference[];
  seed?: number;
  width?: number;
  height?: number;
  steps?: number;
  guidanceScale?: number;
  referenceStrength?: number;
  meta?: Record<string, unknown>;
};

export type ImageGenerateResult = {
  url: string;
  provider: string;
  meta?: Record<string, unknown>;
};

export interface ImageProvider {
  generateImage(params: ImageGenerateParams): Promise<ImageGenerateResult>;
}
