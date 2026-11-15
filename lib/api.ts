import type { AuthResponse, MatrixResponse, ProjectSummary } from "./types";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  const payload = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) throw new Error(payload.error || `Request failed (${response.status}).`);
  return payload as T;
}

export function listProjects(): Promise<ProjectSummary[]> {
  return request("/api/projects");
}

export function createProject(name: string, gstRate: number): Promise<ProjectSummary> {
  return request("/api/projects", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, gstRate }),
  });
}

export function updateProject(id: string, gstRate: number): Promise<MatrixResponse> {
  return request(`/api/projects/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ gstRate }),
  });
}

export function uploadBoq(projectId: string, file: File): Promise<MatrixResponse> {
  const body = new FormData();
  body.append("file", file);
  return request(`/api/projects/${projectId}/boq`, { method: "POST", body });
}

export function uploadVendor(projectId: string, file: File, vendorName: string): Promise<MatrixResponse> {
  const body = new FormData();
  body.append("file", file);
  body.append("vendorName", vendorName);
  return request(`/api/projects/${projectId}/vendors`, { method: "POST", body });
}

export function loadMatrix(projectId: string): Promise<MatrixResponse> {
  return request(`/api/projects/${projectId}/matrix`);
}

export function overrideLine(
  lineId: string,
  patch: {
    vendorItemDescription: string;
    quotedQuantity: number | null;
    quotedUnit: string;
    unitRate: number | null;
    totalPrice: number | null;
    taxStatus: string;
    boqItemId: string | null;
  },
): Promise<MatrixResponse> {
  return request(`/api/lines/${lineId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
}

export function signup(input: {
  name: string;
  email: string;
  password: string;
  organizationName?: string;
  joinCode?: string;
}): Promise<AuthResponse> {
  return request("/api/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function login(email: string, password: string): Promise<AuthResponse> {
  return request("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
}

export async function logout(): Promise<void> {
  await fetch("/api/auth/logout", { method: "POST" });
}

export async function me(): Promise<AuthResponse | null> {
  const response = await fetch("/api/auth/me");
  if (!response.ok) return null;
  return (await response.json()) as AuthResponse;
}

export async function fileFromPublic(path: string, name: string): Promise<File> {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`Could not read ${name}.`);
  const blob = await response.blob();
  return new File([blob], name, { type: "text/csv" });
}
