export type UnitFamily = "length" | "area" | "volume" | "mass" | "count" | "lump";

type UnitDef = { family: UnitFamily; toBase: number; label: string };

const UNITS: Record<string, UnitDef> = {
  m: { family: "length", toBase: 1, label: "m" },
  mm: { family: "length", toBase: 0.001, label: "mm" },
  cm: { family: "length", toBase: 0.01, label: "cm" },
  ft: { family: "length", toBase: 0.3048, label: "ft" },
  rft: { family: "length", toBase: 0.3048, label: "rft" },
  in: { family: "length", toBase: 0.0254, label: "in" },
  sqm: { family: "area", toBase: 1, label: "sqm" },
  sft: { family: "area", toBase: 0.09290304, label: "sft" },
  cum: { family: "volume", toBase: 1, label: "cum" },
  cft: { family: "volume", toBase: 0.028316846592, label: "cft" },
  ton: { family: "mass", toBase: 1, label: "ton" },
  kg: { family: "mass", toBase: 0.001, label: "kg" },
  bag: { family: "mass", toBase: 0.05, label: "bag" },
  nos: { family: "count", toBase: 1, label: "nos" },
  ls: { family: "lump", toBase: 1, label: "ls" },
};

const ALIASES: Record<string, keyof typeof UNITS> = {
  m: "m",
  meter: "m",
  metre: "m",
  meters: "m",
  metres: "m",
  rmt: "m",
  mm: "mm",
  cm: "cm",
  ft: "ft",
  feet: "ft",
  foot: "ft",
  rft: "rft",
  runningfeet: "rft",
  runningfoot: "rft",
  in: "in",
  inch: "in",
  inches: "in",
  sqm: "sqm",
  m2: "sqm",
  sm: "sqm",
  sqmeter: "sqm",
  sqmetre: "sqm",
  squaremeter: "sqm",
  squaremetre: "sqm",
  squaremeters: "sqm",
  sft: "sft",
  sqft: "sft",
  ft2: "sft",
  sqfeet: "sft",
  squarefeet: "sft",
  squarefoot: "sft",
  cum: "cum",
  m3: "cum",
  cumeter: "cum",
  cubicmeter: "cum",
  cubicmetre: "cum",
  cubicmeters: "cum",
  cft: "cft",
  ft3: "cft",
  cuft: "cft",
  cubicfeet: "cft",
  cubicfoot: "cft",
  ton: "ton",
  tons: "ton",
  tonne: "ton",
  tonnes: "ton",
  mt: "ton",
  metricton: "ton",
  metrictons: "ton",
  kg: "kg",
  kgs: "kg",
  kilogram: "kg",
  kilograms: "kg",
  bag: "bag",
  bags: "bag",
  bag50kg: "bag",
  kg50bag: "bag",
  "50kgbag": "bag",
  "50kgbags": "bag",
  nos: "nos",
  no: "nos",
  number: "nos",
  numbers: "nos",
  each: "nos",
  ea: "nos",
  pcs: "nos",
  pc: "nos",
  piece: "nos",
  pieces: "nos",
  job: "nos",
  ls: "ls",
  lumpsum: "ls",
  sum: "ls",
};

export function canonicalUnit(raw: string | null | undefined): string {
  if (!raw) return "";
  let key = raw
    .toLowerCase()
    .replace(/²/g, "2")
    .replace(/³/g, "3")
    .replace(/[^a-z0-9]/g, "");
  if (!ALIASES[key] && key.includes("bag")) key = "bag";
  return ALIASES[key] ?? "";
}

export function unitDefinition(raw: string | null | undefined): UnitDef | null {
  const key = canonicalUnit(raw);
  return key ? UNITS[key] : null;
}

export type UnitConversion = {
  factor: number;
  from: string;
  to: string;
};

/**
 * Multiply a vendor unit rate by `factor` to express it per one BOQ unit.
 * Quantity in BOQ units is vendor quantity divided by `factor`.
 * A 50kg bag is 0.05 ton. Square feet use the international foot (0.09290304 m²).
 */
function normalizeRaw(raw: string | null | undefined): string {
  return (raw ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function rateFactor(vendorUnit: string, boqUnit: string): UnitConversion | null {
  const from = unitDefinition(vendorUnit);
  const to = unitDefinition(boqUnit);
  if (from && to) {
    if (from.family !== to.family) return null;
    return { factor: to.toBase / from.toBase, from: from.label, to: to.label };
  }
  const rawVendor = normalizeRaw(vendorUnit);
  const rawBoq = normalizeRaw(boqUnit);
  if (rawVendor && rawVendor === rawBoq) {
    return { factor: 1, from: rawVendor, to: rawBoq };
  }
  return null;
}
