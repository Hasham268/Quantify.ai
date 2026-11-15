"use client";

import { useEffect, useState } from "react";
import type { MatrixResponse, Selection } from "@/lib/types";
import { overrideLine } from "@/lib/api";

const money = new Intl.NumberFormat("en-PK", { maximumFractionDigits: 2 });

type Props = {
  selection: Selection;
  matrix: MatrixResponse;
  onClose: () => void;
  onSaved: (matrix: MatrixResponse) => void;
};

export function ReviewPanel({ selection, matrix, onClose, onSaved }: Props) {
  const [description, setDescription] = useState(selection.description);
  const [quantity, setQuantity] = useState(selection.quotedQuantity?.toString() ?? "");
  const [unit, setUnit] = useState(selection.quotedUnit ?? "");
  const [rate, setRate] = useState(selection.unitRate?.toString() ?? "");
  const [total, setTotal] = useState(selection.totalPrice?.toString() ?? "");
  const [tax, setTax] = useState(selection.taxStatus);
  const [boqItemId, setBoqItemId] = useState(selection.boqItemId ?? "");
  const [cropUrl, setCropUrl] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDescription(selection.description);
    setQuantity(selection.quotedQuantity?.toString() ?? "");
    setUnit(selection.quotedUnit ?? "");
    setRate(selection.unitRate?.toString() ?? "");
    setTotal(selection.totalPrice?.toString() ?? "");
    setTax(selection.taxStatus);
    setBoqItemId(selection.boqItemId ?? "");
    setError("");
  }, [selection]);

  useEffect(() => {
    let active = true;
    let url = "";
    fetch(`/api/lines/${selection.lineId}/crop`)
      .then(async (response) => {
        if (!response.ok) return;
        const blob = await response.blob();
        url = URL.createObjectURL(blob);
        if (active) setCropUrl(url);
      })
      .catch(() => undefined);
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
      setCropUrl(null);
    };
  }, [selection.lineId]);

  const isPdf = selection.fileName.toLowerCase().endsWith(".pdf");
  const fileHref = `/api/vendors/${selection.vendorId}/file${isPdf && selection.page ? `#page=${selection.page}` : ""}`;

  async function save() {
    setSaving(true);
    setError("");
    try {
      const next = await overrideLine(selection.lineId, {
        vendorItemDescription: description,
        quotedQuantity: quantity === "" ? null : Number(quantity),
        quotedUnit: unit,
        unitRate: rate === "" ? null : Number(rate),
        totalPrice: total === "" ? null : Number(total),
        taxStatus: tax,
        boqItemId: boqItemId || null,
      });
      onSaved(next);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save the override.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="no-print border-t border-[#d9d0c3] bg-[#f7f3ec]">
      <div className="flex items-start justify-between gap-4 px-5 py-4">
        <div>
          <p className="text-[11px] uppercase tracking-[0.16em] text-[#8a5a32]">Quantity surveyor review</p>
          <h2 className="mt-1 text-lg font-semibold text-[#1e1a16]">
            {selection.vendorName}
            <span className="ml-2 font-normal text-[#6d645b]">{selection.boqLabel}</span>
          </h2>
        </div>
        <button type="button" onClick={onClose} className="rounded-md px-2 py-1 text-sm text-[#6d645b] hover:bg-[#efe7db]">
          Close
        </button>
      </div>
      <div className="grid gap-4 px-5 pb-5 lg:grid-cols-2">
        <div className="min-h-64 overflow-hidden rounded-lg border border-[#d9d0c3] bg-white">
          <div className="flex items-center justify-between border-b border-[#eee6da] px-3 py-2 text-xs text-[#6d645b]">
            <span>Original quotation</span>
            <a href={fileHref} target="_blank" rel="noreferrer" className="text-[#9a4e1e] underline">
              Open file
            </a>
          </div>
          {cropUrl ? (
            <img src={cropUrl} alt="Crop of the quoted line on the source document" className="max-h-80 w-full object-contain bg-[#1e1a16]" />
          ) : isPdf ? (
            <iframe title="Vendor PDF" src={fileHref} className="h-80 w-full" />
          ) : (
            <pre className="max-h-80 overflow-auto whitespace-pre-wrap p-4 font-mono text-sm leading-6 text-[#1e1a16]">
              {selection.snippet || "No source snippet was stored for this line."}
            </pre>
          )}
          {cropUrl && selection.snippet ? (
            <p className="border-t border-[#eee6da] px-3 py-2 font-mono text-xs text-[#6d645b]">{selection.snippet}</p>
          ) : null}
        </div>
        <form
          className="grid content-start gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <label className="grid gap-1 text-xs text-[#6d645b]">
            Match to master BOQ
            <select
              value={boqItemId}
              onChange={(event) => setBoqItemId(event.target.value)}
              className="rounded-md border border-[#d9d0c3] bg-white px-2 py-2 text-sm text-[#1e1a16]"
            >
              <option value="">Unmatched</option>
              {matrix.rows.map((row) => (
                <option key={row.item.id} value={row.item.id}>
                  {row.item.itemCode} — {row.item.description}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-xs text-[#6d645b]">
            Vendor description
            <input value={description} onChange={(event) => setDescription(event.target.value)} className="rounded-md border border-[#d9d0c3] bg-white px-2 py-2 text-sm" />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="grid gap-1 text-xs text-[#6d645b]">
              Quoted quantity
              <input value={quantity} onChange={(event) => setQuantity(event.target.value)} className="rounded-md border border-[#d9d0c3] bg-white px-2 py-2 text-sm tabular-nums" />
            </label>
            <label className="grid gap-1 text-xs text-[#6d645b]">
              Quoted unit
              <input value={unit} onChange={(event) => setUnit(event.target.value)} className="rounded-md border border-[#d9d0c3] bg-white px-2 py-2 text-sm" />
            </label>
            <label className="grid gap-1 text-xs text-[#6d645b]">
              Unit rate
              <input value={rate} onChange={(event) => setRate(event.target.value)} className="rounded-md border border-[#d9d0c3] bg-white px-2 py-2 text-sm tabular-nums" />
            </label>
            <label className="grid gap-1 text-xs text-[#6d645b]">
              Total price
              <input value={total} onChange={(event) => setTotal(event.target.value)} className="rounded-md border border-[#d9d0c3] bg-white px-2 py-2 text-sm tabular-nums" />
            </label>
          </div>
          <label className="grid gap-1 text-xs text-[#6d645b]">
            Tax status
            <select value={tax} onChange={(event) => setTax(event.target.value)} className="rounded-md border border-[#d9d0c3] bg-white px-2 py-2 text-sm">
              <option value="inclusive">Inclusive of GST</option>
              <option value="exclusive">Exclusive of GST</option>
              <option value="unknown">Unknown</option>
            </select>
          </label>
          <p className="text-xs text-[#6d645b]">
            Confidence {Math.round(selection.confidence * 100)}%. Saving marks the line reviewed and rebuilds the normalized rates.
            {selection.flags.length > 0 ? ` Flags: ${selection.flags.join(", ")}.` : ""}
          </p>
          {error ? <p className="text-sm text-[#9b2c2c]">{error}</p> : null}
          <button type="submit" disabled={saving} className="justify-self-start rounded-md bg-[#1e1a16] px-4 py-2 text-sm text-[#f7f3ec] disabled:opacity-60">
            {saving ? "Saving…" : "Apply override"}
          </button>
          <p className="text-[11px] text-[#8a8178]">Parsed rate on file: {selection.unitRate == null ? "—" : money.format(selection.unitRate)}</p>
        </form>
      </div>
    </section>
  );
}
