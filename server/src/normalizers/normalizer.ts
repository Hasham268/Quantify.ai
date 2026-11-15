import { FLAG, RATE_DEVIATION_LIMIT, type Flag, type TaxStatus } from "../domain";
import { rateFactor } from "./units";

export type NormalizeInput = {
  quotedQuantity: number | null;
  quotedUnit: string | null;
  unitRate: number | null;
  totalPrice: number | null;
  taxStatus: TaxStatus;
  boqUnit: string;
  boqQuantity: number;
  estimatedRate: number | null;
  gstRate: number;
  confidence: number;
  reviewed: boolean;
};

const ARITHMETIC_TOLERANCE = 0.02;

export type NormalizeResult = {
  normalizedQuantity: number | null;
  normalizedUnitRate: number | null;
  normalizedTotal: number | null;
  extendedCost: number | null;
  flags: Flag[];
  comparable: boolean;
};

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

export function normalizeLine(input: NormalizeInput): NormalizeResult {
  const flags: Flag[] = [];
  let unitRate = input.unitRate;
  if ((unitRate == null || unitRate <= 0) && input.totalPrice != null && input.quotedQuantity) {
    unitRate = input.totalPrice / input.quotedQuantity;
  }
  if (unitRate == null || unitRate <= 0) flags.push(FLAG.MISSING_RATE);
  if (input.taxStatus === "unknown") flags.push(FLAG.TAX_UNKNOWN);
  if (!input.reviewed && input.confidence < 0.75) flags.push(FLAG.LOW_CONFIDENCE);

  if (
    input.unitRate != null &&
    input.unitRate > 0 &&
    input.totalPrice != null &&
    input.quotedQuantity != null &&
    input.quotedQuantity > 0
  ) {
    const expectedTotal = input.unitRate * input.quotedQuantity;
    const diffRatio = Math.abs(expectedTotal - input.totalPrice) / input.totalPrice;
    if (diffRatio > ARITHMETIC_TOLERANCE) flags.push(FLAG.ARITHMETIC_MISMATCH);
  }

  const conversion = input.quotedUnit ? rateFactor(input.quotedUnit, input.boqUnit) : null;
  if (!conversion) flags.push(FLAG.UNIT_MISMATCH);

  if (unitRate == null || !conversion) {
    return {
      normalizedQuantity: null,
      normalizedUnitRate: null,
      normalizedTotal: null,
      extendedCost: null,
      flags,
      comparable: false,
    };
  }

  const taxMultiplier = input.taxStatus === "exclusive" ? 1 + input.gstRate : 1;
  const normalizedUnitRate = round4(unitRate * conversion.factor * taxMultiplier);
  const normalizedQuantity =
    input.quotedQuantity == null ? null : round4(input.quotedQuantity / conversion.factor);
  const normalizedTotal = normalizedQuantity == null ? null : round4(normalizedQuantity * normalizedUnitRate);
  const extendedCost = round4(normalizedUnitRate * input.boqQuantity);
  const comparable = input.taxStatus !== "unknown";

  if (comparable && input.estimatedRate != null && input.estimatedRate > 0) {
    const budgetRatio = Math.abs(normalizedUnitRate - input.estimatedRate) / input.estimatedRate;
    if (budgetRatio > RATE_DEVIATION_LIMIT) flags.push(FLAG.BUDGET_DEVIATION);
  }

  return {
    normalizedQuantity,
    normalizedUnitRate,
    normalizedTotal,
    extendedCost,
    flags,
    comparable,
  };
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export function deviationRatio(rate: number, peers: number[]): number | null {
  if (peers.length < 2) return null;
  const mid = median(peers);
  if (mid == null || mid === 0) return null;
  return Math.abs(rate - mid) / mid;
}

export function withRateAnomalies<T extends { boqItemId: string | null; normalizedUnitRate: number | null; flags: Flag[] }>(
  lines: T[],
): T[] {
  const groups = new Map<string, number[]>();
  for (const line of lines) {
    if (!line.boqItemId || line.normalizedUnitRate == null) continue;
    if (line.flags.includes(FLAG.UNIT_MISMATCH) || line.flags.includes(FLAG.TAX_UNKNOWN)) continue;
    const rates = groups.get(line.boqItemId) ?? [];
    rates.push(line.normalizedUnitRate);
    groups.set(line.boqItemId, rates);
  }

  return lines.map((line) => {
    const flags: Flag[] = line.flags.filter((flag) => flag !== FLAG.RATE_DEVIATION);
    const comparable =
      line.boqItemId != null &&
      line.normalizedUnitRate != null &&
      !flags.includes(FLAG.UNIT_MISMATCH) &&
      !flags.includes(FLAG.TAX_UNKNOWN);
    if (comparable && line.normalizedUnitRate != null) {
      const peers = groups.get(line.boqItemId!) ?? [];
      const ratio = deviationRatio(line.normalizedUnitRate, peers);
      if (ratio != null && ratio > RATE_DEVIATION_LIMIT) flags.push(FLAG.RATE_DEVIATION);
    }
    return { ...line, flags };
  });
}

export { RATE_DEVIATION_LIMIT };
