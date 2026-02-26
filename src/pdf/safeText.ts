export function truncateText(input: string, maxChars: number) {
  if (input.length <= maxChars) return { text: input, truncated: false };
  return { text: `${input.slice(0, Math.max(0, maxChars - 1))}\u2026`, truncated: true };
}

function trimSentenceAware(input: string, maxChars: number) {
  if (input.length <= maxChars) return { text: input, truncated: false };
  const head = input.slice(0, Math.max(0, maxChars - 1)).trimEnd();
  const boundary = Math.max(
    head.lastIndexOf(". "),
    head.lastIndexOf("! "),
    head.lastIndexOf("? "),
    head.lastIndexOf("; "),
    head.lastIndexOf(": ")
  );
  const safeCut = boundary >= Math.floor(head.length * 0.6) ? head.slice(0, boundary + 1).trimEnd() : head;
  return { text: `${safeCut}\u2026`, truncated: true };
}

export function truncateNarrativeText(input: string, maxChars: number) {
  const normalized = String(input ?? "")
    .replace(/\r\n/g, "\n")
    .trim();
  if (!normalized) return { text: "", truncated: false };
  if (normalized.length <= maxChars) return { text: normalized, truncated: false };

  const paragraphs = normalized
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (paragraphs.length < 2) {
    return trimSentenceAware(normalized, maxChars);
  }

  const selected = paragraphs.slice(0, 3);
  const candidate = selected.join("\n\n");
  if (candidate.length <= maxChars) {
    return { text: candidate, truncated: false };
  }

  const minParagraphs = Math.min(2, selected.length);
  const output: string[] = [];
  let remaining = maxChars;
  let truncated = false;

  for (let i = 0; i < selected.length; i += 1) {
    const paragraph = selected[i];
    const separatorCost = output.length > 0 ? 2 : 0;
    const fitsWhole = paragraph.length + separatorCost <= remaining;
    if (fitsWhole) {
      output.push(paragraph);
      remaining -= paragraph.length + separatorCost;
      continue;
    }

    const room = remaining - separatorCost;
    const mustInclude = output.length < minParagraphs;
    if (room <= 24 && !mustInclude) {
      truncated = true;
      break;
    }
    if (room <= 8 && mustInclude) {
      // Fall back to a global trim rather than returning a single clipped token paragraph.
      return trimSentenceAware(candidate, maxChars);
    }

    const trimmed = trimSentenceAware(paragraph, room);
    if (trimmed.text.trim()) {
      output.push(trimmed.text);
      truncated = truncated || trimmed.truncated;
    } else {
      truncated = true;
    }
    break;
  }

  if (!output.length) {
    return trimSentenceAware(candidate, maxChars);
  }

  const joined = output.join("\n\n");
  if (joined.length > maxChars) {
    return trimSentenceAware(joined, maxChars);
  }
  if (output.length < selected.length) truncated = true;
  return { text: joined, truncated };
}

export function maxCharsForAge(age: number) {
  // Premium readability on A4/A5 text pages: keep enough prose to preserve 2-3 paragraphs
  // and avoid chopped sentences while still preventing layout overflow.
  if (age <= 5) return 1200;
  if (age <= 8) return 1500;
  return 2100;
}
