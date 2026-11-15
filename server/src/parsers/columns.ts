import ExcelJS from "exceljs";
import { parse } from "csv-parse/sync";

export type HeaderField =
  | "item_code"
  | "description"
  | "quantity"
  | "unit_of_measure"
  | "estimated_rate"
  | "unit_rate"
  | "total_price"
  | "tax_status";

const FIELD_PATTERNS: Record<HeaderField, RegExp[]> = {
  item_code: [/item\s*code/, /^code$/, /sr\.?\s*no/, /s\.?\s*no/, /item\s*no/, /^item$/, /^sr$/],
  description: [/desc/, /particular/, /specification/, /item\s*name/, /^work/, /narration/],
  quantity: [/qty/, /quantity/, /qnty/],
  unit_of_measure: [/^unit/, /uom/, /u\.?o\.?m/, /^uom$/],
  estimated_rate: [/estimat/, /boq\s*rate/, /client\s*rate/],
  unit_rate: [/unit\s*rate/, /unit\s*price/, /^rate/, /^price/, /price\s*per/, /rate\s*pkr/, /price\s*pkr/],
  total_price: [/amount/, /^total/, /extended/, /line\s*total/, /total\s*pkr/, /total\s*price/],
  tax_status: [/tax/, /gst/, /inclusive/, /exclusive/],
};

export function cellToString(value: unknown): string {
  if (value == null) return "";
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") {
    const record = value as { text?: unknown; result?: unknown; richText?: { text: string }[] };
    if (Array.isArray(record.richText)) return record.richText.map((part) => part.text).join("");
    if (record.text != null && typeof record.text !== "object") return String(record.text);
    if (record.result != null && typeof record.result !== "object") return String(record.result);
  }
  return String(value);
}

export function parseNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (value == null) return null;
  let text = cellToString(value).trim();
  if (!text || text === "-" || /^n\/?a$/i.test(text)) return null;
  text = text.replace(/pkr|rs\.?|₹|\$/gi, "").replace(/\s+/g, "");
  if (text.startsWith("(") && text.endsWith(")")) text = `-${text.slice(1, -1)}`;

  const lastDot = text.lastIndexOf(".");
  const lastComma = text.lastIndexOf(",");
  if (lastDot >= 0 && lastComma >= 0) {
    text = lastDot > lastComma ? text.replace(/,/g, "") : text.replace(/\./g, "").replace(",", ".");
  } else if (lastComma >= 0) {
    const commas = text.match(/,/g)?.length ?? 0;
    text = commas > 1 || /,\d{3}$/.test(text) ? text.replace(/,/g, "") : text.replace(",", ".");
  }

  const match = text.match(/-?\d+(?:\.\d+)?/);
  if (!match) return null;
  const number = Number(match[0]);
  return Number.isFinite(number) ? number : null;
}

export function splitRateAndUnit(raw: unknown): { rate: number | null; unit: string | null } {
  const text = cellToString(raw).trim();
  const rate = parseNumber(text);
  const unitMatch = text.match(/[a-zA-Z][a-zA-Z0-9.²³/ ]{0,12}$/);
  const unit = unitMatch && !/^rs|pkr|rate$/i.test(unitMatch[0]) ? unitMatch[0].replace(/^\//, "").trim() : null;
  return { rate, unit: unit || null };
}

function scoreCell(cell: string, patterns: RegExp[]): number {
  const text = cell.toLowerCase().trim().replace(/[_.\-]+/g, " ").replace(/\s+/g, " ").trim();
  if (!text) return 0;
  return patterns.some((pattern) => pattern.test(text)) ? 1 : 0;
}

export function findHeaderIndex(rows: string[][]): number {
  let bestIndex = 0;
  let bestScore = -1;
  const limit = Math.min(rows.length, 25);
  for (let index = 0; index < limit; index += 1) {
    const cells = rows[index].map((cell) => cell.toLowerCase());
    let score = 0;
    for (const cell of cells) {
      if (/desc|particular|qty|quantity|unit|rate|amount|total|code|item|gst|tax|uom/.test(cell)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestIndex = index;
    }
  }
  return bestScore >= 2 ? bestIndex : 0;
}

export function mapColumns(header: string[], fields: HeaderField[]): Partial<Record<HeaderField, number>> {
  const claimed = new Set<number>();
  const mapping: Partial<Record<HeaderField, number>> = {};
  const ordered = [...fields].sort((a, b) => {
    const rank = (field: HeaderField) => (field === "estimated_rate" || field === "unit_rate" ? 0 : 1);
    return rank(a) - rank(b);
  });

  for (const field of ordered) {
    let winner = -1;
    for (let index = 0; index < header.length; index += 1) {
      if (claimed.has(index)) continue;
      if (scoreCell(header[index], FIELD_PATTERNS[field]) === 1) {
        winner = index;
        break;
      }
    }
    if (winner >= 0) {
      claimed.add(winner);
      mapping[field] = winner;
    }
  }
  return mapping;
}

export function preambleText(rows: string[][], headerIndex: number): string {
  return rows
    .slice(0, headerIndex)
    .flat()
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isSummaryRow(description: string): boolean {
  return /grand\s*total|sub\s*total|^total$|gst amount|sales tax|contingency|round\s*off/i.test(description.trim());
}

export async function readSpreadsheet(buffer: Buffer, filename: string): Promise<string[][]> {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".csv") || lower.endsWith(".txt")) {
    const records = parse(buffer, {
      bom: true,
      relax_column_count: true,
      skip_empty_lines: false,
      relax_quotes: true,
    }) as string[][];
    return records.map((row) => row.map((cell) => cellToString(cell).trim()));
  }

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer);
  let best: string[][] = [];
  for (const sheet of workbook.worksheets) {
    const rows: string[][] = [];
    sheet.eachRow({ includeEmpty: false }, (row) => {
      const cells: string[] = [];
      const values = row.values as unknown[];
      for (let index = 1; index < values.length; index += 1) cells.push(cellToString(values[index]).trim());
      if (cells.some((cell) => cell !== "")) rows.push(cells);
    });
    if (rows.length > best.length) best = rows;
  }
  return best;
}
