"use client";

import { useEffect, useState } from "react";
import { MatrixTable } from "@/components/matrix-table";
import { ReviewPanel } from "@/components/review-panel";
import {
  createProject,
  fileFromPublic,
  listProjects,
  loadMatrix,
  updateProject,
  uploadBoq,
  uploadVendor,
} from "@/lib/api";
import type { AuthResponse, MatrixResponse, ProjectSummary, Selection } from "@/lib/types";

type Props = {
  auth: AuthResponse;
  onLogout: () => void;
};

export function BidDesk({ auth, onLogout }: Props) {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [matrix, setMatrix] = useState<MatrixResponse | null>(null);
  const [name, setName] = useState("Block A — foundation package");
  const [gstPercent, setGstPercent] = useState("18");
  const [vendorName, setVendorName] = useState("");
  const [selection, setSelection] = useState<Selection | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  async function refreshProjects(selectId?: string) {
    const next = await listProjects();
    setProjects(next);
    const id = selectId ?? projectId ?? next[0]?.id ?? null;
    setProjectId(id);
    if (id) {
      const loaded = await loadMatrix(id);
      setMatrix(loaded);
      setGstPercent(String(Math.round(loaded.project.gstRate * 1000) / 10));
    } else {
      setMatrix(null);
    }
  }

  useEffect(() => {
    refreshProjects().catch((caught: unknown) => {
      setError(caught instanceof Error ? caught.message : "The bid API is not reachable.");
    });
    // Initial load only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function run(label: string, action: () => Promise<void>) {
    setBusy(label);
    setError("");
    try {
      await action();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Something went wrong.");
    } finally {
      setBusy("");
    }
  }

  const active = projects.find((project) => project.id === projectId) ?? null;

  return (
    <div className="min-h-full bg-[#efeae2] text-[#1e1a16]">
      <header className="no-print flex flex-wrap items-end justify-between gap-4 border-b border-[#d9d0c3] px-5 py-4">
        <div>
          <p className="text-[11px] uppercase tracking-[0.18em] text-[#8a5a32]">Quantify — {auth.organization.name}</p>
          <h1 className="text-2xl font-semibold tracking-tight">Bid ledger</h1>
          <p className="mt-1 max-w-xl text-sm text-[#6d645b]">
            Master BOQ against vendor quotes, with units and GST brought onto one rate.
          </p>
          <p className="mt-1 text-xs text-[#8a8178]">
            Signed in as {auth.user.name} · Invite teammates with code <span className="font-mono">{auth.organization.joinCode}</span>{" "}
            <button type="button" onClick={onLogout} className="ml-2 underline hover:text-[#9a4e1e]">
              Sign out
            </button>
          </p>
        </div>
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void run("Creating project", async () => {
              const created = await createProject(name, Number(gstPercent) / 100);
              setSelection(null);
              await refreshProjects(created.id);
            });
          }}
        >
          <label className="grid gap-1 text-xs text-[#6d645b]">
            New project
            <input value={name} onChange={(event) => setName(event.target.value)} className="w-64 rounded-md border border-[#d9d0c3] bg-white px-2 py-2 text-sm" />
          </label>
          <label className="grid gap-1 text-xs text-[#6d645b]">
            GST %
            <input value={gstPercent} onChange={(event) => setGstPercent(event.target.value)} className="w-20 rounded-md border border-[#d9d0c3] bg-white px-2 py-2 text-sm tabular-nums" />
          </label>
          <button type="submit" className="rounded-md bg-[#9a4e1e] px-3 py-2 text-sm text-white">
            Create
          </button>
        </form>
      </header>

      <div className="grid lg:grid-cols-[240px_1fr]">
        <aside className="no-print border-b border-[#d9d0c3] lg:border-r lg:border-b-0">
          <div className="px-4 py-3 text-[11px] uppercase tracking-[0.14em] text-[#8a8178]">Projects</div>
          <ul>
            {projects.map((project) => (
              <li key={project.id}>
                <button
                  type="button"
                  onClick={() => {
                    setProjectId(project.id);
                    setSelection(null);
                    void run("Loading", async () => {
                      const loaded = await loadMatrix(project.id);
                      setMatrix(loaded);
                      setGstPercent(String(Math.round(loaded.project.gstRate * 1000) / 10));
                    });
                  }}
                  className={`block w-full px-4 py-3 text-left ${project.id === projectId ? "bg-white" : "hover:bg-[#f7f3ec]"}`}
                >
                  <div className="text-sm font-medium">{project.name}</div>
                  <div className="text-[11px] text-[#8a8178]">
                    {project._count.items} BOQ · {project._count.vendors} vendors · {Math.round(project.gstRate * 100)}% GST
                  </div>
                </button>
              </li>
            ))}
            {projects.length === 0 ? <li className="px-4 py-6 text-sm text-[#6d645b]">No projects yet.</li> : null}
          </ul>
        </aside>

        <main>
          {!active ? (
            <p className="px-5 py-10 text-sm text-[#6d645b]">Create a project, then upload the master BOQ.</p>
          ) : (
            <>
              <div className="no-print flex flex-wrap items-end gap-4 border-b border-[#d9d0c3] bg-[#f7f3ec] px-5 py-4">
                <form
                  className="grid gap-1 text-xs text-[#6d645b]"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const input = event.currentTarget.elements.namedItem("boq") as HTMLInputElement;
                    const file = input.files?.[0];
                    if (!file || !projectId) return;
                    void run("Reading BOQ", async () => {
                      const next = await uploadBoq(projectId, file);
                      setMatrix(next);
                      setSelection(null);
                      await refreshProjects(projectId);
                    });
                  }}
                >
                  <span>Master BOQ (.xlsx, .csv)</span>
                  <div className="flex gap-2">
                    <input name="boq" type="file" accept=".csv,.xlsx,.txt" className="max-w-56 text-sm" />
                    <button type="submit" className="rounded-md border border-[#1e1a16] px-3 py-1.5 text-sm text-[#1e1a16]">
                      Upload
                    </button>
                  </div>
                </form>
                <form
                  className="grid gap-1 text-xs text-[#6d645b]"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const input = event.currentTarget.elements.namedItem("quote") as HTMLInputElement;
                    const file = input.files?.[0];
                    if (!file || !projectId) return;
                    void run("Reading quote", async () => {
                      const next = await uploadVendor(projectId, file, vendorName);
                      setMatrix(next);
                      setVendorName("");
                      setSelection(null);
                      await refreshProjects(projectId);
                    });
                  }}
                >
                  <span>Vendor quote (CSV, XLSX, PDF, photo)</span>
                  <div className="flex flex-wrap gap-2">
                    <input
                      value={vendorName}
                      onChange={(event) => setVendorName(event.target.value)}
                      placeholder="Vendor name"
                      className="w-36 rounded-md border border-[#d9d0c3] bg-white px-2 py-1.5 text-sm"
                    />
                    <input name="quote" type="file" accept=".csv,.xlsx,.pdf,.png,.jpg,.jpeg,.webp" className="max-w-56 text-sm" />
                    <button type="submit" className="rounded-md border border-[#1e1a16] px-3 py-1.5 text-sm text-[#1e1a16]">
                      Upload
                    </button>
                  </div>
                </form>
                <form
                  className="grid gap-1 text-xs text-[#6d645b]"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (!projectId) return;
                    void run("Updating tax", async () => {
                      const next = await updateProject(projectId, Number(gstPercent) / 100);
                      setMatrix(next);
                      await refreshProjects(projectId);
                    });
                  }}
                >
                  <span>Tax multiplier when GST is extra</span>
                  <div className="flex gap-2">
                    <input value={gstPercent} onChange={(event) => setGstPercent(event.target.value)} className="w-20 rounded-md border border-[#d9d0c3] bg-white px-2 py-1.5 text-sm tabular-nums" />
                    <button type="submit" className="rounded-md border border-[#1e1a16] px-3 py-1.5 text-sm">
                      Apply %
                    </button>
                  </div>
                </form>
                <button
                  type="button"
                  className="rounded-md bg-[#1e1a16] px-3 py-2 text-sm text-[#f7f3ec]"
                  onClick={() => {
                    if (!projectId) return;
                    void run("Loading sample tender", async () => {
                      const boq = await fileFromPublic("/samples/master-boq.csv", "master-boq.csv");
                      await uploadBoq(projectId, boq);
                      const packs = [
                        ["vendor-a.csv", "Hameed & Co"],
                        ["vendor-b.csv", "ABC Traders"],
                        ["vendor-c.csv", "Northern Steel"],
                      ] as const;
                      let latest: MatrixResponse | null = null;
                      for (const [fileName, label] of packs) {
                        const file = await fileFromPublic(`/samples/${fileName}`, fileName);
                        latest = await uploadVendor(projectId, file, label);
                      }
                      if (latest) setMatrix(latest);
                      setSelection(null);
                      await refreshProjects(projectId);
                    });
                  }}
                >
                  Load sample tender
                </button>
                {matrix && matrix.rows.length > 0 ? (
                  <div className="flex gap-2">
                    <a
                      href={`/api/projects/${projectId}/export.xlsx`}
                      className="rounded-md border border-[#1e1a16] px-3 py-2 text-sm text-[#1e1a16] hover:bg-white"
                    >
                      Export to Excel
                    </a>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="rounded-md border border-[#1e1a16] px-3 py-2 text-sm text-[#1e1a16] hover:bg-white"
                    >
                      Export to PDF
                    </button>
                  </div>
                ) : null}
              </div>
              {busy ? <p className="no-print px-5 py-2 text-sm text-[#8a5a32]">{busy}</p> : null}
              {error ? <p className="no-print px-5 py-2 text-sm text-[#9b2c2c]">{error}</p> : null}
              {matrix && matrix.rows.length > 0 ? (
                <>
                  <p className="no-print px-5 py-3 text-xs leading-5 text-[#6d645b]">
                    Green is the lowest compliant unit rate on the master unit, after converting sft/cft/bags and grossing-up exclusive GST at {gstPercent}%.
                    A 50kg bag counts as 0.05 ton. Click a cell to read the source line and override it. Amber marks a rate more than 15% from the median bid or
                    the client&apos;s own budget — including a suspiciously low &quot;lowest&quot; bid, which is never auto-awarded green until it clears that check.
                    Red marks a vendor&apos;s line total that doesn&apos;t match their own quantity × rate.
                  </p>
                  <MatrixTable matrix={matrix} activeLineId={selection?.lineId ?? null} onSelect={setSelection} />
                  {selection ? (
                    <ReviewPanel
                      selection={selection}
                      matrix={matrix}
                      onClose={() => setSelection(null)}
                      onSaved={(next) => {
                        setMatrix(next);
                        setSelection(null);
                        if (projectId) void refreshProjects(projectId);
                      }}
                    />
                  ) : null}
                </>
              ) : (
                <p className="px-5 py-10 text-sm text-[#6d645b]">
                  Upload a master BOQ, or load the sample tender. Photos and scanned PDFs need GEMINI_API_KEY or OPENAI_API_KEY on the API.
                </p>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
