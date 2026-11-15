import type { Flag } from "../domain";

export type MatrixItem = {
  id: string;
  itemCode: string;
  description: string;
  quantity: number;
  unitOfMeasure: string;
  estimatedRate: number | null;
};

export type MatrixLine = {
  id: string;
  vendorId: string;
  vendorName: string;
  boqItemId: string | null;
  vendorItemDescription: string;
  quotedQuantity: number | null;
  quotedUnit: string | null;
  unitRate: number | null;
  totalPrice: number | null;
  taxStatus: string;
  confidence: number;
  snippet: string;
  page: number | null;
  normalizedUnitRate: number | null;
  extendedCost: number | null;
  flags: Flag[];
  reviewed: boolean;
};

export type MatrixCell = {
  lineId: string;
  vendorId: string;
  description: string;
  normalizedUnitRate: number | null;
  extendedCost: number | null;
  quotedQuantity: number | null;
  quotedUnit: string | null;
  unitRate: number | null;
  totalPrice: number | null;
  taxStatus: string;
  confidence: number;
  flags: string[];
  reviewed: boolean;
  snippet: string;
  page: number | null;
  isLowest: boolean;
  suspiciouslyLow: boolean;
  compliant: boolean;
  deviationPct: number | null;
};

export type MatrixResult = {
  rows: {
    item: MatrixItem;
    cells: Record<string, MatrixCell | null>;
    lowestVendorId: string | null;
    missingVendorIds: string[];
  }[];
  splitAward: { amount: number; partial: boolean };
  unmatched: {
    id: string;
    vendorId: string;
    vendorName: string;
    description: string;
    quotedQuantity: number | null;
    quotedUnit: string | null;
    unitRate: number | null;
    totalPrice: number | null;
    taxStatus: string;
    confidence: number;
    flags: string[];
    snippet: string;
    page: number | null;
  }[];
  totals: Record<string, { amount: number; partial: boolean }>;
};

function medianOf(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function deviation(rate: number, rates: number[]): number | null {
  if (rates.length < 2) return null;
  const med = medianOf(rates);
  if (med == null || med === 0) return null;
  return Math.abs(rate - med) / med;
}

export function buildMatrix(items: MatrixItem[], vendors: { id: string; name: string }[], lines: MatrixLine[]): MatrixResult {
  const byItemVendor = new Map<string, MatrixLine>();
  const unmatched = lines.filter((line) => !line.boqItemId);
  for (const line of lines) {
    if (!line.boqItemId) continue;
    byItemVendor.set(`${line.boqItemId}:${line.vendorId}`, line);
  }

  const ratesByItem = new Map<string, number[]>();
  for (const line of lines) {
    if (!line.boqItemId || line.normalizedUnitRate == null) continue;
    if (line.flags.includes("UNIT_MISMATCH") || line.flags.includes("TAX_UNKNOWN")) continue;
    const list = ratesByItem.get(line.boqItemId) ?? [];
    list.push(line.normalizedUnitRate);
    ratesByItem.set(line.boqItemId, list);
  }

  const totals: Record<string, { amount: number; partial: boolean }> = {};
  for (const vendor of vendors) totals[vendor.id] = { amount: 0, partial: false };
  const splitAward = { amount: 0, partial: false };

  const rows = items.map((item) => {
    const cells: Record<string, MatrixCell | null> = {};
    const compliantRates: { vendorId: string; rate: number }[] = [];
    const peers = ratesByItem.get(item.id) ?? [];

    for (const vendor of vendors) {
      const line = byItemVendor.get(`${item.id}:${vendor.id}`);
      if (!line) {
        cells[vendor.id] = null;
        totals[vendor.id].partial = true;
        continue;
      }
      const compliant =
        line.normalizedUnitRate != null &&
        !line.flags.includes("UNIT_MISMATCH") &&
        line.taxStatus !== "unknown";
      if (compliant && line.normalizedUnitRate != null) {
        compliantRates.push({ vendorId: vendor.id, rate: line.normalizedUnitRate });
      }
      const ratio =
        compliant && line.normalizedUnitRate != null ? deviation(line.normalizedUnitRate, peers) : null;
      cells[vendor.id] = {
        lineId: line.id,
        vendorId: vendor.id,
        description: line.vendorItemDescription,
        normalizedUnitRate: line.normalizedUnitRate,
        extendedCost: line.extendedCost,
        quotedQuantity: line.quotedQuantity,
        quotedUnit: line.quotedUnit,
        unitRate: line.unitRate,
        totalPrice: line.totalPrice,
        taxStatus: line.taxStatus,
        confidence: line.confidence,
        flags: line.flags,
        reviewed: line.reviewed,
        snippet: line.snippet,
        page: line.page,
        isLowest: false,
        suspiciouslyLow: false,
        compliant,
        deviationPct: ratio == null ? null : Math.round(ratio * 1000) / 10,
      };
    }

    compliantRates.sort((a, b) => a.rate - b.rate);
    const median = medianOf(peers);
    let lowestVendorId: string | null = null;
    for (const candidate of compliantRates) {
      const cell = cells[candidate.vendorId];
      const isAnomalousLow =
        cell != null &&
        median != null &&
        candidate.rate < median &&
        (cell.flags.includes("RATE_DEVIATION") || cell.flags.includes("BUDGET_DEVIATION"));
      if (isAnomalousLow) {
        cell!.suspiciouslyLow = true;
        continue;
      }
      lowestVendorId = candidate.vendorId;
      break;
    }
    if (lowestVendorId && cells[lowestVendorId]) cells[lowestVendorId]!.isLowest = true;

    for (const vendor of vendors) {
      const cell = cells[vendor.id];
      if (cell?.compliant && cell.extendedCost != null) totals[vendor.id].amount += cell.extendedCost;
      else totals[vendor.id].partial = true;
    }

    const winningCell = lowestVendorId ? cells[lowestVendorId] : null;
    if (winningCell?.extendedCost != null) {
      splitAward.amount += winningCell.extendedCost;
    } else {
      splitAward.partial = true;
    }

    return {
      item,
      cells,
      lowestVendorId,
      missingVendorIds: vendors.filter((vendor) => cells[vendor.id] == null).map((vendor) => vendor.id),
    };
  });

  return {
    rows,
    splitAward,
    unmatched: unmatched.map((line) => ({
      id: line.id,
      vendorId: line.vendorId,
      vendorName: line.vendorName,
      description: line.vendorItemDescription,
      quotedQuantity: line.quotedQuantity,
      quotedUnit: line.quotedUnit,
      unitRate: line.unitRate,
      totalPrice: line.totalPrice,
      taxStatus: line.taxStatus,
      confidence: line.confidence,
      flags: line.flags,
      snippet: line.snippet,
      page: line.page,
    })),
    totals,
  };
}
