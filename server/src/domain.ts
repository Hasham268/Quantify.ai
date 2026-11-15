export type TaxStatus = "inclusive" | "exclusive" | "unknown";

export type BoqLine = {
  item_code: string;
  description: string;
  quantity: number;
  unit_of_measure: string;
  estimated_rate: number | null;
};

export type BBox = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type VendorLine = {
  vendor_item_description: string;
  quoted_quantity: number | null;
  quoted_unit: string | null;
  unit_rate: number | null;
  total_price: number | null;
  tax_status: TaxStatus;
  item_code: string | null;
  confidence: number;
  snippet: string;
  page: number | null;
  bbox: BBox | null;
};

export const RATE_DEVIATION_LIMIT = 0.15;

export const FLAG = {
  RATE_DEVIATION: "RATE_DEVIATION",
  BUDGET_DEVIATION: "BUDGET_DEVIATION",
  ARITHMETIC_MISMATCH: "ARITHMETIC_MISMATCH",
  UNIT_MISMATCH: "UNIT_MISMATCH",
  TAX_UNKNOWN: "TAX_UNKNOWN",
  LOW_CONFIDENCE: "LOW_CONFIDENCE",
  MISSING_RATE: "MISSING_RATE",
  UNMATCHED: "UNMATCHED",
} as const;

export type Flag = (typeof FLAG)[keyof typeof FLAG];
