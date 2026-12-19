export interface ProjectSummary {
  id: string;
  key: string;
  name: string;
  createdAt: string;
  _count: { flags: number };
}

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`a API respondeu ${status}`);
    this.status = status;
  }
}

export interface Environment {
  id: string;
  key: string;
  name: string;
  sdkKey: string;
}

export interface ProjectDetail {
  id: string;
  key: string;
  name: string;
  createdAt: string;
  environments: Environment[];
}

export interface FlagState {
  flagId: string;
  environmentId: string;
  enabled: boolean;
  rolloutPercentage: number | null;
  updatedAt: string;
  environment: { key: string };
}

export interface Flag {
  id: string;
  key: string;
  name: string;
  description: string | null;
  createdAt: string;
  states: FlagState[];
}

export function getProject(key: string): Promise<ProjectDetail> {
  return request("GET", `/projects/${encodeURIComponent(key)}`);
}

export function listFlags(projectKey: string): Promise<Flag[]> {
  return request("GET", `/projects/${encodeURIComponent(projectKey)}/flags`);
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    throw new ApiError(res.status);
  }
  return (await res.json()) as T;
}

export function listProjects(): Promise<ProjectSummary[]> {
  return request("GET", "/projects");
}

export async function createProject(input: {
  key: string;
  name: string;
}): Promise<void> {
  await request("POST", "/projects", input);
}

export async function createFlag(
  projectKey: string,
  input: { key: string; name: string; description?: string },
): Promise<void> {
  await request("POST", `/projects/${encodeURIComponent(projectKey)}/flags`, input);
}

export async function updateFlagState(
  projectKey: string,
  flagKey: string,
  envKey: string,
  changes: { enabled?: boolean; rolloutPercentage?: number | null },
): Promise<void> {
  const path =
    `/projects/${encodeURIComponent(projectKey)}` +
    `/flags/${encodeURIComponent(flagKey)}` +
    `/environments/${encodeURIComponent(envKey)}`;
  await request("PATCH", path, changes);
}
