import type { TaxStatus } from "../domain";

export function parseTaxStatus(value: unknown, hint = ""): TaxStatus {
  const text = `${value ?? ""} ${hint}`.toLowerCase();
  if (/exclud|exclusive|excl\.?\s*(?:of\s*)?gst|plus gst|\+ ?gst|gst extra|without gst/.test(text)) return "exclusive";
  if (/includ|inclusive|incl\.?\s*(?:of\s*)?gst|gst incl|with gst/.test(text)) return "inclusive";
  return "unknown";
}
