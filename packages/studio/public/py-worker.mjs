/**
 * C4.T5.4: Browser pyodide worker (module type).
 * Receives indexURL explicitly via init msg – no hardcoded /pyodide/ path.
 * Dynamic import of pyodide.mjs from indexURL avoids bundling pyodide (ST.C4.07, @vite-ignore equiv).
 * Protocol matches rpc.ts: Req/Res/Nfy envelopes.
 */

let _py;
let _logCb = null;

const api = {
  async init({ indexURL }) {
    if (!indexURL) throw new Error("py: indexURL required");
    if (!_py) {
      const { loadPyodide } = await import(`${indexURL}pyodide.mjs`);
      _py = await loadPyodide({
        indexURL,
        stdout: (line) => {
          const data = `${line}\n`;
          _logCb?.({ t: "stdout", d: data });
        },
        stderr: (line) => {
          const data = `${line}\n`;
          _logCb?.({ t: "stderr", d: data });
        },
      });
    }
    return true;
  },

  async exec({ code, stdin }) {
    if (!_py) throw new Error("py: not initialized");
    _logCb = (nfy) => self.postMessage(nfy);
    let exitCode = 0;
    try {
      if (stdin) {
        const lines = stdin.split("\n");
        let i = 0;
        _py.setStdin({ stdin: () => lines[i++] ?? null });
      }
      await _py.runPythonAsync(code);
    } catch (e) {
      const msg = `${String(e)}\n`;
      self.postMessage({ t: "stderr", d: msg });
      exitCode = 1;
    } finally {
      _logCb = null;
    }
    self.postMessage({ t: "done", d: { exitCode } });
    return { exitCode };
  },
};

self.onmessage = async (ev) => {
  const { id, m, p } = ev.data;
  try {
    const fn = api[m];
    if (!fn) throw new Error(`py: unknown method: ${m}`);
    const d = await fn(p ?? {});
    self.postMessage({ id, ok: true, d });
  } catch (e) {
    self.postMessage({ id, ok: false, e: String(e) });
  }
};
