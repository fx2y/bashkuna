/**
 * C4.T5.4: Browser sql.js classic worker.
 * Uses importScripts to load sql-wasm-browser.js from served sqlBase URL.
 * locateFile base passed via init msg – no hardcoded path.
 * Protocol matches rpc.ts: Req/Res envelopes (no Nfy for sql).
 */

let _db = null;

function withSql(sqlBase) {
  return new Promise((resolve, reject) => {
    try {
      importScripts(`${sqlBase}sql-wasm-browser.js`);
      self
        .initSqlJs({
          locateFile: (f) => `${sqlBase}${f}`,
        })
        .then((SQL) => {
          _db = new SQL.Database();
          resolve(true);
        })
        .catch(reject);
    } catch (e) {
      reject(e);
    }
  });
}

const api = {
  async init({ locateFile: sqlBase }) {
    if (!sqlBase) throw new Error("sql: locateFile base URL required");
    if (!_db) await withSql(sqlBase);
    return true;
  },
  exec({ sql, params }) {
    if (!_db) throw new Error("sql: not initialized");
    const results = _db.exec(sql, params);
    return { results };
  },
};

self.onmessage = async (ev) => {
  const { id, m, p } = ev.data;
  try {
    const fn = api[m];
    if (!fn) throw new Error(`sql: unknown method: ${m}`);
    const d = await fn(p ?? {});
    self.postMessage({ id, ok: true, d });
  } catch (e) {
    self.postMessage({ id, ok: false, e: String(e) });
  }
};
