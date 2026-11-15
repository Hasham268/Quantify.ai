export type TaxStatus = "inclusive" | "exclusive" | "unknown";

export type AuthUser = { id: string; name: string; email: string; role: string };
export type AuthOrganization = { id: string; name: string; joinCode: string };
export type AuthResponse = { user: AuthUser; organization: AuthOrganization };

export type ProjectSummary = {
  id: string;
  name: string;
  gstRate: number;
  _count: { items: number; vendors: number };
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
  taxStatus: TaxStatus | string;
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

export type MatrixResponse = {
  project: { id: string; name: string; gstRate: number };
  vendors: { id: string; name: string; fileName: string }[];
  splitAward: { amount: number; partial: boolean };
  rows: {
    item: {
      id: string;
      itemCode: string;
      description: string;
      quantity: number;
      unitOfMeasure: string;
      estimatedRate: number | null;
    };
    cells: Record<string, MatrixCell | null>;
    lowestVendorId: string | null;
    missingVendorIds: string[];
  }[];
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

export type Selection = {
  lineId: string;
  vendorId: string;
  vendorName: string;
  fileName: string;
  boqItemId: string | null;
  boqLabel: string;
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
};
