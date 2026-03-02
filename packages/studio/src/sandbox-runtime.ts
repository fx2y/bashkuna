import { Bash } from "@bashkuna/commands-core/browser";
import type { ProviderId } from "./provider-store.js";
import type { SandboxFactory, SandboxLike } from "./sandbox-client.js";

type ProviderCapability = "full" | "stub";

export interface ProviderRuntime {
  readonly id: ProviderId;
  readonly capability: ProviderCapability;
  readonly bash?: Bash;
  readonly createSandbox: SandboxFactory;
}

export interface RunPlan {
  readonly cmd: string;
  readonly args: string[];
  readonly label: string;
}

const ABORT_ERR = "AbortError";

function abortError(): Error {
  const err = new Error("operation aborted");
  err.name = ABORT_ERR;
  return err;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw abortError();
}

const quoteArg = (s: string): string => `'${s.replaceAll("'", "'\\''")}'`;

const toScript = (cmd: string, args: string[]): string => [cmd, ...args].map(quoteArg).join(" ");

class BrowserBashSandbox implements SandboxLike {
  readonly sandboxId: string;

  constructor(
    readonly providerId: ProviderId,
    private readonly bash: Bash,
  ) {
    this.sandboxId = `${providerId}-${Math.random().toString(36).slice(2, 10)}`;
  }

  async *runCommand(
    cmd: string,
    args: string[] = [],
    opts?: { signal?: AbortSignal },
  ): AsyncGenerator<import("@bashkuna/core").LogEntry, number, void> {
    throwIfAborted(opts?.signal);
    const handle = await this.bash.spawn(toScript(cmd, args));
    const onAbort = () => {
      void handle.kill("SIGTERM");
    };
    opts?.signal?.addEventListener("abort", onAbort, { once: true });
    try {
      for await (const ev of handle.logs()) {
        if (ev.type === "stdout") yield { stream: "stdout", data: ev.chunk ?? "" };
        else if (ev.type === "stderr") yield { stream: "stderr", data: ev.chunk ?? "" };
      }
      throwIfAborted(opts?.signal);
      const { exitCode } = await handle.wait();
      return exitCode;
    } finally {
      opts?.signal?.removeEventListener("abort", onAbort);
    }
  }

  snapshot(): Promise<{ snapshotId: string }> {
    return Promise.resolve({
      snapshotId: `${this.providerId}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    });
  }

  stop(): Promise<void> {
    return Promise.resolve();
  }
}

class UnsupportedSandbox implements SandboxLike {
  readonly sandboxId: string;

  constructor(
    readonly providerId: ProviderId,
    private readonly reason: string,
  ) {
    this.sandboxId = `${providerId}-unsupported`;
  }

  runCommand(): AsyncGenerator<import("@bashkuna/core").LogEntry, number, void> {
    const reason = this.reason;
    return {
      next: async () => {
        throw new Error(reason);
      },
      return: async (value) => ({
        done: true,
        value: value === undefined ? 1 : await value,
      }),
      throw: async (e) => {
        throw e;
      },
      [Symbol.asyncIterator]() {
        return this;
      },
    };
  }

  snapshot(): Promise<{ snapshotId: string }> {
    return Promise.reject(new Error(this.reason));
  }

  stop(): Promise<void> {
    return Promise.resolve();
  }
}

function fullRuntime(id: ProviderId): ProviderRuntime {
  const bash = new Bash();
  return {
    id,
    capability: "full",
    bash,
    createSandbox: async () => new BrowserBashSandbox(id, bash),
  };
}

function stubRuntime(id: ProviderId, reason: string): ProviderRuntime {
  return {
    id,
    capability: "stub",
    createSandbox: async () => new UnsupportedSandbox(id, reason),
  };
}

export const createProviderRuntimeRegistry = (): Record<ProviderId, ProviderRuntime> => ({
  local: fullRuntime("local"),
  docker: stubRuntime("docker", "docker provider is not wired in Studio browser runtime"),
  remote: stubRuntime("remote", "remote provider is not wired in Studio browser runtime"),
});

export function planRunFromEditor(selectedPath: string | null, text: string): RunPlan | null {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  if (selectedPath?.endsWith(".py")) {
    return { cmd: "python3", args: ["-c", text], label: `python3 -c <${selectedPath}>` };
  }
  if (selectedPath?.endsWith(".sql")) {
    return {
      cmd: "sqlite3",
      args: [":memory:", text],
      label: `sqlite3 :memory: <${selectedPath}>`,
    };
  }
  const tokens = splitShellLike(trimmed);
  if (tokens.length === 0) return null;
  return { cmd: tokens[0] as string, args: tokens.slice(1), label: tokens.join(" ") };
}

function splitShellLike(input: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quote: "'" | '"' | null = null;
  let esc = false;
  for (const ch of input) {
    if (esc) {
      cur += ch;
      esc = false;
      continue;
    }
    if (ch === "\\") {
      esc = true;
      continue;
    }
    if (quote) {
      if (ch === quote) quote = null;
      else cur += ch;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      continue;
    }
    if (/\s/.test(ch)) {
      if (cur !== "") {
        out.push(cur);
        cur = "";
      }
      continue;
    }
    cur += ch;
  }
  if (cur !== "") out.push(cur);
  return out;
}
