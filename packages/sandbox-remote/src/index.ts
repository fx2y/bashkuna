import type {
  CommandHandle,
  ExecResult,
  Sandbox,
  SandboxEvent,
  SandboxProvider,
} from "@bashkuna/core";

interface CreateSandboxResponse {
  id: string;
}

const toHandle = (result: ExecResult): CommandHandle => ({
  async *logs(): AsyncIterable<SandboxEvent> {
    if (result.stdout.length > 0) yield { type: "stdout", chunk: result.stdout };
    if (result.stderr.length > 0) yield { type: "stderr", chunk: result.stderr };
    yield { type: "exit", exitCode: result.exitCode };
  },
  wait: () => Promise.resolve({ exitCode: result.exitCode }),
  kill: () => Promise.resolve(),
  stdout: () => Promise.resolve(result.stdout),
  stderr: () => Promise.resolve(result.stderr),
});

const endpoint = (baseUrl: string, path: string): string =>
  new URL(path, baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`).toString();

async function requestJson<T>(baseUrl: string, path: string, init: RequestInit): Promise<T> {
  const res = await fetch(endpoint(baseUrl, path), {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`RemoteProvider request failed ${res.status}: ${body}`);
  }
  return (await res.json()) as T;
}

async function requestNoContent(
  baseUrl: string,
  path: string,
  init: RequestInit,
  extraOkStatus: number[] = [],
): Promise<void> {
  const res = await fetch(endpoint(baseUrl, path), init);
  if (!res.ok && !extraOkStatus.includes(res.status)) {
    const body = await res.text();
    throw new Error(`RemoteProvider request failed ${res.status}: ${body}`);
  }
}

class RemoteSandbox implements Sandbox {
  constructor(
    private readonly baseUrl: string,
    private readonly id: string,
  ) {}

  async runCommand(cmd: string, args: string[] = []): Promise<CommandHandle> {
    const result = await requestJson<ExecResult>(this.baseUrl, `sandboxes/${this.id}/commands`, {
      method: "POST",
      body: JSON.stringify({ cmd, args }),
    });
    return toHandle(result);
  }

  async extendTimeout(ms: number): Promise<void> {
    await requestNoContent(this.baseUrl, `sandboxes/${this.id}/extend-timeout`, {
      method: "POST",
      body: JSON.stringify({ ms }),
      headers: { "content-type": "application/json" },
    });
  }

  async stop(): Promise<void> {
    await requestNoContent(this.baseUrl, `sandboxes/${this.id}`, { method: "DELETE" }, [404]);
  }
}

export const RemoteProvider: SandboxProvider = {
  async create() {
    const baseUrl = process.env.SANDBOXD_URL ?? "http://127.0.0.1:8787";
    const created = await requestJson<CreateSandboxResponse>(baseUrl, "sandboxes", {
      method: "POST",
    });
    return new RemoteSandbox(baseUrl, created.id);
  },
};
