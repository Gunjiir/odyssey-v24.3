export const DEFAULT_REPLICATE_IPADAPTER_MAPPING = {
  promptKey: "prompt",
  negativeKey: "negative_prompt",
  seedKey: "seed",
  widthKey: "width",
  heightKey: "height",
  stepsKey: "num_inference_steps",
  guidanceKey: "guidance_scale",
  referenceImageKey: "image",
  referenceStrengthKey: "ip_adapter_scale"
};

export type ReplicateMapping = typeof DEFAULT_REPLICATE_IPADAPTER_MAPPING;
