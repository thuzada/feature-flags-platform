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
  if (res.status === 401 && !path.startsWith("/auth/")) {
    // A sessão acabou (venceu ou saiu em outra aba): volta para o login.
    onUnauthorized();
  }
  if (!res.ok) {
    throw new ApiError(res.status);
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

let onUnauthorized: () => void = () => {};

export function setUnauthorizedHandler(handler: () => void) {
  onUnauthorized = handler;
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

export interface User {
  id: string;
  email: string;
  name: string;
}

export interface TeamMember extends User {
  createdAt: string;
}

export interface SessionInfo {
  user: User | null;
  setupRequired: boolean;
}

export function getSession(): Promise<SessionInfo> {
  return request("GET", "/auth/session");
}

export async function setupAdmin(input: {
  name: string;
  email: string;
  password: string;
}): Promise<User> {
  return (await request<{ user: User }>("POST", "/auth/setup", input)).user;
}

export async function login(input: { email: string; password: string }): Promise<User> {
  return (await request<{ user: User }>("POST", "/auth/login", input)).user;
}

export async function logout(): Promise<void> {
  await request("POST", "/auth/logout");
}

export async function checkInvite(token: string): Promise<boolean> {
  const res = await request<{ valid: boolean }>(
    "GET",
    `/auth/invites/${encodeURIComponent(token)}`,
  );
  return res.valid;
}

export async function registerWithInvite(input: {
  token: string;
  name: string;
  email: string;
  password: string;
}): Promise<User> {
  return (await request<{ user: User }>("POST", "/auth/register", input)).user;
}

export function listUsers(): Promise<TeamMember[]> {
  return request("GET", "/users");
}

export function createInvite(): Promise<{ token: string; expiresAt: string }> {
  return request("POST", "/invites");
}
