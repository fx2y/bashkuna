import { describe, expect, it } from "vitest";
import type { LogEntry } from "@bashkuna/core";
import { drainLogStream } from "./terminal-stream.js";

describe("drainLogStream", () => {
  it("returns generator terminal exit code instead of forcing zero", async () => {
    async function* stream() {
      yield { stream: "stdout" as const, data: "out\n" };
      yield { stream: "stderr" as const, data: "err\n" };
      return 7;
    }

    const seen: string[] = [];
    const code = await drainLogStream(stream(), (entry) =>
      seen.push(`${entry.stream}:${entry.data}`),
    );
    expect(code).toBe(7);
    expect(seen).toEqual(["stdout:out\n", "stderr:err\n"]);
  });

  it("falls back to 0 when generator returns no numeric value", async () => {
    const stream: AsyncGenerator<LogEntry, number, void> = {
      next: async () => ({ done: true, value: undefined as unknown as number }),
      return: async (value) => ({ done: true, value: value === undefined ? 0 : await value }),
      throw: async (e) => {
        throw e;
      },
      [Symbol.asyncIterator]() {
        return this;
      },
    };

    const code = await drainLogStream(stream, () => {});
    expect(code).toBe(0);
  });
});
