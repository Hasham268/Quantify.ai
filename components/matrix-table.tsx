"use client";

import type { MatrixCell, MatrixResponse, Selection } from "@/lib/types";

const money = new Intl.NumberFormat("en-PK", { maximumFractionDigits: 0 });

type Props = {
  matrix: MatrixResponse;
  onSelect: (selection: Selection) => void;
  activeLineId: string | null;
};

function flagLabel(flag: string): string {
  switch (flag) {
    case "RATE_DEVIATION":
      return "±15% vs bids";
    case "BUDGET_DEVIATION":
      return "±15% vs budget";
    case "ARITHMETIC_MISMATCH":
      return "math error";
    case "UNIT_MISMATCH":
      return "unit";
    case "TAX_UNKNOWN":
      return "tax";
    case "LOW_CONFIDENCE":
      return "low conf.";
    case "MISSING_RATE":
      return "no rate";
    case "UNMATCHED":
      return "unmatched";
    default:
      return flag;
  }
}

function splitAwardSavingsNote(matrix: MatrixResponse): string {
  const nonPartialTotals = Object.values(matrix.totals)
    .filter((total) => !total.partial)
    .map((total) => total.amount);
  const partialNote = matrix.splitAward.partial ? "Partial — some rows have no compliant winner. " : "";
  if (nonPartialTotals.length === 0) return `${partialNote}No single vendor quoted every line to compare against.`;
  const cheapestSingleVendor = Math.min(...nonPartialTotals);
  const savings = cheapestSingleVendor - matrix.splitAward.amount;
  if (savings <= 0) return `${partialNote}No savings vs. the cheapest single-vendor award.`;
  return `${partialNote}Saves ${money.format(savings)} vs. the cheapest single-vendor award (${money.format(cheapestSingleVendor)}).`;
}

function cellTone(cell: MatrixCell): string {
  if (cell.flags.includes("ARITHMETIC_MISMATCH")) return "bg-[#fbe2e2]";
  if (cell.isLowest) return "bg-[#e5f4ea]";
  if (cell.suspiciouslyLow || cell.flags.includes("RATE_DEVIATION") || cell.flags.includes("BUDGET_DEVIATION")) return "bg-[#fbf3dc]";
  if (!cell.compliant) return "bg-[#f8efe8]";
  return "bg-white";
}

export function MatrixTable({ matrix, onSelect, activeLineId }: Props) {
  const vendors = matrix.vendors;

  function openCell(vendorName: string, fileName: string, boqLabel: string, boqItemId: string | null, cell: MatrixCell) {
    onSelect({
      lineId: cell.lineId,
      vendorId: cell.vendorId,
      vendorName,
      fileName,
      boqItemId,
      boqLabel,
      description: cell.description,
      quotedQuantity: cell.quotedQuantity,
      quotedUnit: cell.quotedUnit,
      unitRate: cell.unitRate,
      totalPrice: cell.totalPrice,
      taxStatus: cell.taxStatus,
      confidence: cell.confidence,
      flags: cell.flags,
      snippet: cell.snippet,
      page: cell.page,
    });
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[920px] border-collapse text-sm">
        <thead>
          <tr className="border-b border-[#d9d0c3] text-left text-[11px] uppercase tracking-wide text-[#6d645b]">
            <th className="sticky left-0 z-10 bg-[#f7f3ec] px-3 py-3 font-medium">BOQ item</th>
            <th className="px-3 py-3 font-medium">Qty</th>
            <th className="px-3 py-3 font-medium">Estimate</th>
            {vendors.map((vendor) => (
              <th key={vendor.id} className="px-3 py-3 font-medium">
                <div className="text-[#1e1a16]">{vendor.name}</div>
                <div className="mt-1 normal-case tracking-normal text-[#8a8178]">{vendor.fileName}</div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {matrix.rows.map((row) => (
            <tr key={row.item.id} className="border-b border-[#eee6da] align-top">
              <th className="sticky left-0 z-10 bg-[#fbf8f4] px-3 py-3 text-left font-normal">
                <div className="font-mono text-[11px] text-[#9a4e1e]">{row.item.itemCode}</div>
                <div className="max-w-xs text-[#1e1a16]">{row.item.description}</div>
                {row.missingVendorIds.length > 0 ? (
                  <div className="mt-1 text-[11px] text-[#9b2c2c]">Missing scope from {row.missingVendorIds.length} vendor{row.missingVendorIds.length === 1 ? "" : "s"}</div>
                ) : null}
              </th>
              <td className="px-3 py-3 tabular-nums text-[#1e1a16]">
                {money.format(row.item.quantity)}
                <div className="text-[11px] uppercase text-[#8a8178]">{row.item.unitOfMeasure}</div>
              </td>
              <td className="px-3 py-3 tabular-nums text-[#6d645b]">
                {row.item.estimatedRate == null ? "—" : money.format(row.item.estimatedRate)}
              </td>
              {vendors.map((vendor) => {
                const cell = row.cells[vendor.id];
                if (!cell) {
                  return (
                    <td key={vendor.id} className="bg-[#f8e8e4] px-3 py-3 text-[#9b2c2c]">
                      No quote
                    </td>
                  );
                }
                const active = activeLineId === cell.lineId;
                return (
                  <td key={vendor.id} className={`px-2 py-2 ${cellTone(cell)}`}>
                    <button
                      type="button"
                      onClick={() => openCell(vendor.name, vendor.fileName, `${row.item.itemCode} ${row.item.description}`, row.item.id, cell)}
                      className={`w-full rounded-md px-2 py-1 text-left hover:outline hover:outline-[#9a4e1e] ${active ? "outline outline-[#9a4e1e]" : ""} ${cell.confidence < 0.75 ? "border border-dashed border-[#b5812f]" : ""}`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-mono text-base tabular-nums text-[#1e1a16]">
                          {cell.normalizedUnitRate == null ? "—" : money.format(cell.normalizedUnitRate)}
                        </span>
                        {cell.isLowest ? (
                          <span className="text-[10px] font-semibold uppercase tracking-wide text-[#0f6b3c]">Lowest</span>
                        ) : cell.suspiciouslyLow ? (
                          <span className="text-[10px] font-semibold uppercase tracking-wide text-[#9a6b12]">Verify — suspiciously low</span>
                        ) : null}
                      </div>
                      <div className="mt-1 text-[11px] text-[#6d645b]">
                        {cell.unitRate == null ? "rate missing" : `${money.format(cell.unitRate)} / ${cell.quotedUnit || "?"}`}
                        {" · "}
                        {cell.taxStatus === "exclusive" ? "ex GST" : cell.taxStatus === "inclusive" ? "inc GST" : "tax ?"}
                      </div>
                      {cell.extendedCost != null ? (
                        <div className="text-[11px] tabular-nums text-[#8a8178]">On BOQ qty {money.format(cell.extendedCost)}</div>
                      ) : null}
                      {cell.flags.includes("ARITHMETIC_MISMATCH") && cell.quotedQuantity != null && cell.unitRate != null && cell.totalPrice != null ? (
                        <div className="mt-1 rounded bg-[#9b2c2c] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
                          Math err: stated {money.format(cell.totalPrice)}, calc {money.format(cell.quotedQuantity * cell.unitRate)}
                        </div>
                      ) : null}
                      {cell.flags.length > 0 ? (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {cell.flags
                            .filter((flag) => flag !== "ARITHMETIC_MISMATCH")
                            .map((flag) => (
                              <span key={flag} className="rounded bg-[#1e1a16]/8 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-[#6d645b]">
                                {flagLabel(flag)}
                                {(flag === "RATE_DEVIATION" || flag === "BUDGET_DEVIATION") && cell.deviationPct != null
                                  ? ` ${cell.deviationPct}%`
                                  : ""}
                              </span>
                            ))}
                        </div>
                      ) : null}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="bg-[#1e1a16] text-[#f7f3ec]">
            <th className="sticky left-0 bg-[#1e1a16] px-3 py-3 text-left text-xs font-medium uppercase tracking-wide">Comparable total</th>
            <td />
            <td />
            {vendors.map((vendor) => {
              const total = matrix.totals[vendor.id];
              return (
                <td key={vendor.id} className="px-3 py-3">
                  <div className="font-mono text-base tabular-nums">{total ? money.format(total.amount) : "—"}</div>
                  <div className="text-[11px] text-[#d9d0c3]">{total?.partial ? "Partial — missing or non-compliant lines excluded" : "All lines compliant"}</div>
                </td>
              );
            })}
          </tr>
          <tr className="bg-[#0f6b3c] text-white">
            <th className="sticky left-0 bg-[#0f6b3c] px-3 py-3 text-left text-xs font-medium uppercase tracking-wide">
              Optimal split-award total
            </th>
            <td />
            <td />
            <td colSpan={Math.max(vendors.length, 1)} className="px-3 py-3">
              <div className="font-mono text-base tabular-nums">{money.format(matrix.splitAward.amount)}</div>
              <div className="text-[11px] text-[#d2ecde]">
                {splitAwardSavingsNote(matrix)}
              </div>
            </td>
          </tr>
        </tfoot>
      </table>
      {matrix.unmatched.length > 0 ? (
        <div className="border-t border-[#d9d0c3] px-4 py-3">
          <h3 className="text-xs uppercase tracking-[0.14em] text-[#8a5a32]">Unmatched vendor lines</h3>
          <ul className="mt-2 grid gap-2">
            {matrix.unmatched.map((line) => {
              const vendor = vendors.find((item) => item.id === line.vendorId);
              return (
                <li key={line.id}>
                  <button
                    type="button"
                    onClick={() =>
                      onSelect({
                        lineId: line.id,
                        vendorId: line.vendorId,
                        vendorName: line.vendorName,
                        fileName: vendor?.fileName ?? "",
                        boqItemId: null,
                        boqLabel: "Unmatched",
                        description: line.description,
                        quotedQuantity: line.quotedQuantity,
                        quotedUnit: line.quotedUnit,
                        unitRate: line.unitRate,
                        totalPrice: line.totalPrice,
                        taxStatus: line.taxStatus,
                        confidence: line.confidence,
                        flags: line.flags,
                        snippet: line.snippet,
                        page: line.page,
                      })
                    }
                    className="w-full rounded-md border border-[#d9d0c3] bg-white px-3 py-2 text-left text-sm hover:border-[#9a4e1e]"
                  >
                    <span className="text-[#9a4e1e]">{line.vendorName}</span> — {line.description}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
