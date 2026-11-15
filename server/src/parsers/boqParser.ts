import type { BoqLine } from "../domain";
import { findHeaderIndex, isSummaryRow, mapColumns, parseNumber, readSpreadsheet } from "./columns";

export async function parseBoq(buffer: Buffer, filename: string): Promise<BoqLine[]> {
  const rows = await readSpreadsheet(buffer, filename);
  if (rows.length === 0) {
    throw new Error("The BOQ file is empty.");
  }

  const headerIndex = findHeaderIndex(rows);
  const mapping = mapColumns(rows[headerIndex] ?? [], [
    "item_code",
    "description",
    "quantity",
    "unit_of_measure",
    "estimated_rate",
    "unit_rate",
  ]);

  const descriptionIndex = mapping.description;
  const quantityIndex = mapping.quantity;
  if (descriptionIndex == null || quantityIndex == null) {
    throw new Error(
      "Could not find description and quantity columns. Use headers such as item_code, description, quantity, unit, rate.",
    );
  }

  const unitIndex = mapping.unit_of_measure;
  const rateIndex = mapping.estimated_rate ?? mapping.unit_rate;
  const codeIndex = mapping.item_code;
  const lines: BoqLine[] = [];

  for (let index = headerIndex + 1; index < rows.length; index += 1) {
    const row = rows[index];
    const description = (row[descriptionIndex] ?? "").trim();
    const quantity = parseNumber(row[quantityIndex]);
    if (!description || quantity == null || isSummaryRow(description)) continue;

    const rawCode = codeIndex == null ? "" : (row[codeIndex] ?? "").trim();
    lines.push({
      item_code: rawCode || `L${String(lines.length + 1).padStart(3, "0")}`,
      description,
      quantity,
      unit_of_measure: unitIndex == null ? "nos" : (row[unitIndex] ?? "").trim() || "nos",
      estimated_rate: rateIndex == null ? null : parseNumber(row[rateIndex]),
    });
  }

  if (lines.length === 0) {
    throw new Error("No BOQ line items were found under the header row.");
  }
  return lines;
}
