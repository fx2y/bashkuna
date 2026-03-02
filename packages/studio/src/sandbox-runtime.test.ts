import { describe, expect, it } from "vitest";
import { planRunFromEditor } from "./sandbox-runtime.js";

describe("planRunFromEditor", () => {
  it("maps .py files to python3 -c with raw buffer", () => {
    const plan = planRunFromEditor("main.py", "print('ok')\n");
    expect(plan).toEqual({
      cmd: "python3",
      args: ["-c", "print('ok')\n"],
      label: "python3 -c <main.py>",
    });
  });

  it("maps .sql files to sqlite3 :memory:", () => {
    const plan = planRunFromEditor("q.sql", "select 1;");
    expect(plan).toEqual({
      cmd: "sqlite3",
      args: [":memory:", "select 1;"],
      label: "sqlite3 :memory: <q.sql>",
    });
  });

  it("parses shell-like commands for non-py/sql buffers", () => {
    const plan = planRunFromEditor("README.md", `python3 -c "print(40 + 2)"`);
    expect(plan).toEqual({
      cmd: "python3",
      args: ["-c", "print(40 + 2)"],
      label: "python3 -c print(40 + 2)",
    });
  });
});
