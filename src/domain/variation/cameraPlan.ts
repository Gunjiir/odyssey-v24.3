import { hashToInt } from "../random/seed.js";

export type CameraFrame = "wide" | "medium" | "close";

export function buildCameraPlan(seed: string, totalPages: number): CameraFrame[] {
  let state = hashToInt(`${seed}:camera`) || 1;
  const next = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
  const frames: CameraFrame[] = [];
  for (let i = 0; i < totalPages; i += 1) {
    const r = next();
    let frame: CameraFrame = r < 0.4 ? "wide" : r < 0.75 ? "medium" : "close";
    if (i % 5 === 0) frame = "wide";
    frames.push(frame);
  }
  return frames;
}
