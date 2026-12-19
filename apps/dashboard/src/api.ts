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
  
  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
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
  
  export async function createProject(input: { key: string; name: string }): Promise<void> {
    await request("POST", "/projects", input);
  }