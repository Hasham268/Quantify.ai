import type { VendorLine } from "../domain";
import {
  findHeaderIndex,
  isSummaryRow,
  mapColumns,
  parseNumber,
  preambleText,
  readSpreadsheet,
  splitRateAndUnit,
} from "./columns";
import { parseTaxStatus } from "./tax";
import { extractVendorWithVision } from "./vision";

const SPREADSHEET = new Set([".csv", ".txt", ".xlsx"]);

function extensionOf(filename: string): string {
  const index = filename.lastIndexOf(".");
  return index >= 0 ? filename.slice(index).toLowerCase() : "";
}

function spreadsheetLines(rows: string[][]): VendorLine[] {
  const headerIndex = findHeaderIndex(rows);
  const hint = preambleText(rows, headerIndex);
  const documentTax = parseTaxStatus(hint);
  const mapping = mapColumns(rows[headerIndex] ?? [], [
    "item_code",
    "description",
    "quantity",
    "unit_of_measure",
    "unit_rate",
    "total_price",
    "tax_status",
  ]);

  if (mapping.description == null) {
    throw new Error("Could not find a description column in the vendor sheet.");
  }

  const lines: VendorLine[] = [];
  for (let index = headerIndex + 1; index < rows.length; index += 1) {
    const row = rows[index];
    const description = (row[mapping.description] ?? "").trim();
    if (!description || isSummaryRow(description)) continue;

    const rateCell = mapping.unit_rate == null ? "" : row[mapping.unit_rate];
    const split = splitRateAndUnit(rateCell);
    const unitCell = mapping.unit_of_measure == null ? "" : (row[mapping.unit_of_measure] ?? "").trim();
    const rowTax = parseTaxStatus(mapping.tax_status == null ? row.join(" ") : row[mapping.tax_status]);

    lines.push({
      vendor_item_description: description,
      quoted_quantity: mapping.quantity == null ? null : parseNumber(row[mapping.quantity]),
      quoted_unit: unitCell || split.unit,
      unit_rate: split.rate,
      total_price: mapping.total_price == null ? null : parseNumber(row[mapping.total_price]),
      tax_status: rowTax !== "unknown" ? rowTax : documentTax,
      item_code: mapping.item_code == null ? null : (row[mapping.item_code] ?? "").trim() || null,
      confidence: 0.98,
      snippet: row.filter(Boolean).join(" | "),
      page: 1,
      bbox: null,
    });
  }

  if (lines.length === 0) throw new Error("No vendor line items were found in the spreadsheet.");
  return lines;
}

export async function parseVendor(buffer: Buffer, filename: string, mime: string): Promise<VendorLine[]> {
  const extension = extensionOf(filename);
  if (SPREADSHEET.has(extension) || mime.includes("spreadsheet") || mime === "text/csv") {
    const rows = await readSpreadsheet(buffer, filename);
    return spreadsheetLines(rows);
  }

  if (mime.startsWith("image/") || mime === "application/pdf" || extension === ".pdf") {
    return extractVendorWithVision(buffer, mime || "application/pdf", filename);
  }

  throw new Error("Upload a CSV, XLSX, PDF, or photo of the quotation.");
}
