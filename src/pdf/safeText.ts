export function truncateText(input: string, maxChars: number) {
  if (input.length <= maxChars) return { text: input, truncated: false };
  return { text: `${input.slice(0, Math.max(0, maxChars - 1))}\u2026`, truncated: true };
}

export function maxCharsForAge(age: number) {
  if (age <= 5) return 180;
  if (age <= 8) return 260;
  return 360;
}
