import ExcelJS from "exceljs";
import type { MatrixResult } from "../matrix/matrixEngine";

type ExportMatrix = MatrixResult & {
  project: { id: string; name: string; gstRate: number };
  vendors: { id: string; name: string; fileName: string }[];
};

const GREEN = "FFE5F4EA";
const AMBER = "FFFBF3DC";
const RED = "FFFBE2E2";
const HEADER_FILL = "FF1E1A16";

function money(value: number | null | undefined): number | string {
  return value == null ? "—" : Math.round(value * 100) / 100;
}

export function buildAwardMemoWorkbook(matrix: ExportMatrix): ExcelJS.Workbook {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Quantify Bid Ledger";
  workbook.created = new Date();

  const summary = workbook.addWorksheet("Executive Award Memo");
  summary.columns = [{ width: 32 }, { width: 24 }, { width: 40 }];
  summary.addRow(["Executive Award Memo"]).font = { bold: true, size: 16 };
  summary.addRow([matrix.project.name]).font = { italic: true };
  summary.addRow([`GST rate applied to exclusive quotes: ${Math.round(matrix.project.gstRate * 100)}%`]);
  summary.addRow([]);

  const totalsHeader = summary.addRow(["Vendor", "Comparable total (PKR)", "Status"]);
  totalsHeader.font = { bold: true };
  totalsHeader.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_FILL } };
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
  });
  for (const vendor of matrix.vendors) {
    const total = matrix.totals[vendor.id];
    summary.addRow([vendor.name, money(total?.amount), total?.partial ? "Partial — missing or non-compliant lines excluded" : "All lines compliant"]);
  }
  summary.addRow([]);
  const awardRow = summary.addRow([
    "Optimal split-award total",
    money(matrix.splitAward.amount),
    matrix.splitAward.partial ? "Partial — some rows have no compliant winner" : "Every row has a compliant winner",
  ]);
  awardRow.font = { bold: true };
  awardRow.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: GREEN } };
  });

  const matrixSheet = workbook.addWorksheet("Comparison Matrix");
  const headerCells = ["Item code", "Description", "Qty", "Unit", "Estimate"];
  for (const vendor of matrix.vendors) {
    headerCells.push(`${vendor.name} — rate`, `${vendor.name} — extended`, `${vendor.name} — flags`);
  }
  const header = matrixSheet.addRow(headerCells);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_FILL } };
  });
  matrixSheet.columns = [
    { width: 14 },
    { width: 42 },
    { width: 10 },
    { width: 10 },
    { width: 12 },
    ...matrix.vendors.flatMap(() => [{ width: 14 }, { width: 14 }, { width: 28 }]),
  ];

  for (const row of matrix.rows) {
    const values: (string | number)[] = [
      row.item.itemCode,
      row.item.description,
      row.item.quantity,
      row.item.unitOfMeasure,
      money(row.item.estimatedRate),
    ];
    const cellFills: (string | null)[] = [null, null, null, null, null];
    for (const vendor of matrix.vendors) {
      const cell = row.cells[vendor.id];
      if (!cell) {
        values.push("No quote", "", "Missing scope");
        cellFills.push(RED, null, null);
        continue;
      }
      values.push(money(cell.normalizedUnitRate), money(cell.extendedCost), cell.flags.join(", "));
      let fill: string | null = null;
      if (cell.flags.includes("ARITHMETIC_MISMATCH")) fill = RED;
      else if (cell.isLowest) fill = GREEN;
      else if (cell.suspiciouslyLow || cell.flags.includes("RATE_DEVIATION") || cell.flags.includes("BUDGET_DEVIATION")) fill = AMBER;
      cellFills.push(fill, fill, null);
    }
    const sheetRow = matrixSheet.addRow(values);
    cellFills.forEach((fill, index) => {
      if (!fill) return;
      sheetRow.getCell(index + 1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: fill } };
    });
  }

  return workbook;
}
