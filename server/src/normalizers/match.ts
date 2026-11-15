const STOP = new Set([
  "the",
  "and",
  "for",
  "with",
  "from",
  "into",
  "per",
  "including",
  "complete",
  "all",
  "of",
  "in",
  "to",
  "a",
  "an",
  "supply",
  "fixing",
  "laying",
  "providing",
  "at",
  "site",
]);

const FAMILY_RULES: { id: string; pattern: RegExp }[] = [
  { id: "pcc", pattern: /\bpcc\b|plain cement concrete|\b1\s*:\s*4\s*:\s*8\b/i },
  { id: "rcc", pattern: /\brcc\b|reinforced cement concrete/i },
  { id: "brick", pattern: /brick|masonry/i },
  { id: "tile", pattern: /tile|vitrified|flooring/i },
  { id: "steel", pattern: /steel|reinforc|rebar|\btmt\b/i },
  { id: "cement", pattern: /\bopc\b|\bcement\b/i },
  { id: "earth", pattern: /excavation|earth\s*work|back\s*fill/i },
  { id: "plaster", pattern: /plaster/i },
  { id: "paint", pattern: /paint|distemper|emulsion/i },
  { id: "sand", pattern: /\bsand\b/i },
  { id: "dpc", pattern: /\bdpc\b|damp.?proof|waterproof/i },
  { id: "drain_pipe", pattern: /\bupvc\b|u-pvc|drainage|soil\s*(?:and|&)?\s*waste/i },
  { id: "water_pipe", pattern: /\bpprc\b|water\s*supply/i },
  { id: "conduit", pattern: /conduit/i },
  { id: "cable", pattern: /\bcables?\b|\bcoils?\b/i },
  { id: "glazing", pattern: /window|glaz|glass|aluminum|aluminium/i },
];

const ACRONYMS: Record<string, string> = {
  opc: "ordinary portland cement",
  pcc: "plain cement concrete",
  rcc: "reinforced cement concrete",
  dpc: "damp proof course",
  upvc: "unplasticized polyvinyl chloride pipe",
  pvc: "polyvinyl chloride",
  pprc: "polypropylene random copolymer pipe",
  tmt: "thermo mechanically treated",
};

export type MatchableItem = { id: string; itemCode: string; description: string };
export type MatchableLine = { index: number; itemCode: string | null; description: string };

export type MatchAssignment = { index: number; boqItemId: string | null; score: number };

function stem(token: string): string {
  return token.endsWith("s") && token.length > 3 ? token.slice(0, -1) : token;
}

function expandAcronyms(text: string): string {
  return text.replace(/\b[a-z]+\b/gi, (word) => {
    const expansion = ACRONYMS[word.toLowerCase()];
    return expansion ? `${word} ${expansion}` : word;
  });
}

function tokens(text: string): Set<string> {
  return new Set(
    expandAcronyms(text)
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .map(stem)
      .filter((token) => token.length > 2 && !STOP.has(token)),
  );
}

function families(text: string): Set<string> {
  const found = new Set<string>();
  for (const rule of FAMILY_RULES) {
    if (rule.pattern.test(text)) found.add(rule.id);
  }
  if (found.has("pcc") || found.has("rcc")) found.delete("cement");
  return found;
}

function ratios(text: string): Set<string> {
  const found = new Set<string>();
  for (const match of text.toLowerCase().matchAll(/\d+\s*:\s*\d+(?:\s*:\s*\d+)?|\d+\s*x\s*\d+/g)) {
    found.add(match[0].replace(/\s+/g, ""));
  }
  return found;
}

function codeKey(value: string | null | undefined): string {
  return (value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function jaccard(left: Set<string>, right: Set<string>): number {
  if (left.size === 0 || right.size === 0) return 0;
  let intersection = 0;
  for (const token of left) if (right.has(token)) intersection += 1;
  return intersection / (left.size + right.size - intersection);
}

function overlap(left: Set<string>, right: Set<string>): boolean {
  for (const token of left) if (right.has(token)) return true;
  return false;
}

export function matchScore(item: MatchableItem, line: MatchableLine): number {
  const itemCode = codeKey(item.itemCode);
  const lineCode = codeKey(line.itemCode);
  if (itemCode && lineCode && itemCode === lineCode) return 1;

  const itemFamilies = families(item.description);
  const lineFamilies = families(line.description);
  let score = jaccard(tokens(item.description), tokens(line.description));
  if (itemFamilies.size > 0 && lineFamilies.size > 0 && !overlap(itemFamilies, lineFamilies)) return Math.min(score, 0.2);
  if (overlap(itemFamilies, lineFamilies)) score += 0.4;
  if (overlap(ratios(item.description), ratios(line.description))) score += 0.25;
  return Math.min(1, score);
}

export function assignLines(items: MatchableItem[], lines: MatchableLine[]): MatchAssignment[] {
  const pairs = lines.flatMap((line) =>
    items.map((item) => ({ index: line.index, boqItemId: item.id, score: matchScore(item, line) })),
  );
  pairs.sort((a, b) => b.score - a.score);

  const usedLines = new Set<number>();
  const usedItems = new Set<string>();
  const assigned = new Map<number, MatchAssignment>();

  for (const pair of pairs) {
    if (pair.score < 0.55) break;
    if (usedLines.has(pair.index) || usedItems.has(pair.boqItemId)) continue;
    usedLines.add(pair.index);
    usedItems.add(pair.boqItemId);
    assigned.set(pair.index, pair);
  }

  return lines.map((line) => assigned.get(line.index) ?? { index: line.index, boqItemId: null, score: 0 });
}
