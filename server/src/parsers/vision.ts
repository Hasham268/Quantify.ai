import { extractText, getDocumentProxy } from "unpdf";
import type { BBox, VendorLine } from "../domain";
import { parseTaxStatus } from "./tax";

export const VENDOR_VISION_PROMPT = `You extract line items from a construction vendor quotation (PDF, scan, or phone photo).
Return ONLY JSON with this shape:
{
  "tax_status": "inclusive" | "exclusive" | "unknown",
  "lines": [
    {
      "vendor_item_description": string,
      "quoted_quantity": number | null,
      "quoted_unit": string | null,
      "unit_rate": number | null,
      "total_price": number | null,
      "tax_status": "inclusive" | "exclusive" | "unknown",
      "item_code": string | null,
      "confidence": number,
      "snippet": string,
      "page": number | null,
      "bbox": { "x": number, "y": number, "width": number, "height": number } | null
    }
  ]
}
Rules:
- Do not invent rows. Skip letterhead, totals, and tax summary rows.
- Keep the vendor's unit wording (sft, cft, bag, ton, rft, nos, sqm, cum).
- tax_status is "exclusive" when GST is extra, plus GST, or excluded. "inclusive" when GST is included.
- confidence is 0 to 1. Use below 0.7 when handwriting, a cropped number, or a smudged digit makes the value uncertain.
- snippet is the exact source text of that row.
- bbox is normalized 0-1 against the page image, origin at the top-left, and must cover that row tightly. Use null if you cannot locate it.`;

type VisionPayload = {
  tax_status?: unknown;
  lines?: unknown[];
};

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value.replace(/,/g, ""));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function asBBox(value: unknown): BBox | null {
  if (!value || typeof value !== "object") return null;
  const box = value as Record<string, unknown>;
  const x = asNumber(box.x);
  const y = asNumber(box.y);
  const width = asNumber(box.width);
  const height = asNumber(box.height);
  if (x == null || y == null || width == null || height == null) return null;
  if (width <= 0 || height <= 0) return null;
  return { x: clamp01(x), y: clamp01(y), width: clamp01(width), height: clamp01(height) };
}

function asConfidence(value: unknown): number {
  const number = asNumber(value);
  if (number == null) return 0.55;
  return number > 1 ? clamp01(number / 100) : clamp01(number);
}

export function linesFromVisionJson(raw: string): VendorLine[] {
  const cleaned = raw.trim().replace(/^```json\s*/i, "").replace(/```$/, "");
  const parsed = JSON.parse(cleaned) as VisionPayload;
  const documentTax = parseTaxStatus(parsed.tax_status);
  const rows = Array.isArray(parsed.lines) ? parsed.lines : [];

  return rows.flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const record = row as Record<string, unknown>;
    const description = String(record.vendor_item_description ?? record.description ?? "").trim();
    if (!description) return [];
    const rowTax = parseTaxStatus(record.tax_status);
    return [
      {
        vendor_item_description: description,
        quoted_quantity: asNumber(record.quoted_quantity ?? record.quantity),
        quoted_unit: record.quoted_unit || record.unit ? String(record.quoted_unit ?? record.unit) : null,
        unit_rate: asNumber(record.unit_rate ?? record.rate),
        total_price: asNumber(record.total_price ?? record.total ?? record.amount),
        tax_status: rowTax !== "unknown" ? rowTax : documentTax,
        item_code: record.item_code ? String(record.item_code) : null,
        confidence: asConfidence(record.confidence),
        snippet: String(record.snippet ?? description),
        page: asNumber(record.page),
        bbox: asBBox(record.bbox),
      },
    ];
  });
}

async function pdfText(buffer: Buffer): Promise<string> {
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  const extracted = await extractText(pdf, { mergePages: true });
  return Array.isArray(extracted.text) ? extracted.text.join("\n") : extracted.text;
}

function linesFromPlainText(text: string): VendorLine[] {
  const hint = parseTaxStatus(text.slice(0, 500));
  const lines: VendorLine[] = [];
  for (const row of text.split(/\r?\n/)) {
    const trimmed = row.trim();
    if (trimmed.length < 8 || /grand total|sub total/i.test(trimmed)) continue;
    const match = trimmed.match(
      /^(.+?)\s+(\d+(?:\.\d+)?)\s+([A-Za-z][A-Za-z0-9.²³/]{0,10})\s+(\d[\d,]*(?:\.\d+)?)\s+(\d[\d,]*(?:\.\d+)?)\s*$/,
    );
    if (!match) continue;
    lines.push({
      vendor_item_description: match[1].trim(),
      quoted_quantity: Number(match[2]),
      quoted_unit: match[3],
      unit_rate: Number(match[4].replace(/,/g, "")),
      total_price: Number(match[5].replace(/,/g, "")),
      tax_status: hint,
      item_code: null,
      confidence: 0.62,
      snippet: trimmed,
      page: 1,
      bbox: null,
    });
  }
  return lines;
}

function providerFor(mime: string): "gemini" | "openai" | null {
  const prefer = process.env.VISION_PROVIDER;
  const gemini = Boolean(process.env.GEMINI_API_KEY);
  const openai = Boolean(process.env.OPENAI_API_KEY);
  if (prefer === "openai" && openai) return "openai";
  if (prefer === "gemini" && gemini) return "gemini";
  if (mime === "application/pdf" && gemini) return "gemini";
  if (gemini) return "gemini";
  if (openai) return "openai";
  return null;
}

async function geminiExtract(buffer: Buffer, mime: string): Promise<string> {
  const { GoogleGenerativeAI } = await import("@google/generative-ai");
  const client = new GoogleGenerativeAI(process.env.GEMINI_API_KEY ?? "");
  const model = client.getGenerativeModel({
    model: process.env.GEMINI_MODEL || "gemini-2.0-flash",
    generationConfig: { responseMimeType: "application/json" },
  });
  const result = await model.generateContent([
    { text: VENDOR_VISION_PROMPT },
    { inlineData: { data: buffer.toString("base64"), mimeType: mime } },
  ]);
  return result.response.text();
}

async function openaiExtract(buffer: Buffer, mime: string, filename: string): Promise<string> {
  const { default: OpenAI } = await import("openai");
  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const model = process.env.OPENAI_MODEL || "gpt-4o-mini";

  if (mime === "application/pdf") {
    const text = await pdfText(buffer);
    const response = await client.chat.completions.create({
      model,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "user",
          content: `${VENDOR_VISION_PROMPT}\n\nDocument filename: ${filename}\nSet bbox to null. Source text:\n${text.slice(0, 60000)}`,
        },
      ],
    });
    return response.choices[0]?.message?.content ?? "{\"lines\":[]}";
  }

  const response = await client.chat.completions.create({
    model,
    response_format: { type: "json_object" },
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: VENDOR_VISION_PROMPT },
          { type: "image_url", image_url: { url: `data:${mime};base64,${buffer.toString("base64")}` } },
        ],
      },
    ],
  });
  return response.choices[0]?.message?.content ?? "{\"lines\":[]}";
}

export async function extractVendorWithVision(buffer: Buffer, mime: string, filename: string): Promise<VendorLine[]> {
  const provider = providerFor(mime);
  if (!provider) {
    if (mime === "application/pdf") {
      const textLines = linesFromPlainText(await pdfText(buffer));
      if (textLines.length > 0) return textLines;
    }
    throw new Error(
      "This file needs a vision model. Set GEMINI_API_KEY or OPENAI_API_KEY. Spreadsheet quotes (.xlsx, .csv) parse without a key.",
    );
  }

  const raw = provider === "gemini" ? await geminiExtract(buffer, mime) : await openaiExtract(buffer, mime, filename);
  const lines = linesFromVisionJson(raw);
  if (lines.length === 0) throw new Error("The vision model returned no quotation lines.");
  return lines;
}
