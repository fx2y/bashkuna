/**
 * C5.T3.1 + C5.T3.4: FSA adapter + VfsBackend seam.
 * VfsBackend: open()/readAll()/write()/close() – enables zip fallback without FSA lock-in.
 * FsaBackend implements VfsBackend via File System Access API.
 * Handle persisted in IndexedDB (idb-keyval) for reload restore.
 */
import { del, get, set } from "idb-keyval";

export interface VfsEntry {
  path: string;
  text: string;
}

/** C5.T3.4: seam interface – FsaBackend and future ZipBackend both implement this. */
export interface VfsBackend {
  /** Prompt user or restore handle; returns readable label. */
  open(): Promise<string>;
  /** C5.T3.2: Read all files in parallel (Promise.all). */
  readAll(): Promise<VfsEntry[]>;
  /** Write single file entry back to backing store. */
  write(entry: VfsEntry): Promise<void>;
  /** Release any held resources / handles. */
  close(): Promise<void>;
}

// ── IndexedDB key for persisted FSA handle ────────────────────────────────────
const IDB_KEY = "studio.fsa-dir-handle";

// FSA permission helpers – cast to any: queryPermission/requestPermission not in TS lib.dom
async function checkHandlePermission(handle: FileSystemDirectoryHandle): Promise<boolean> {
  try {
    const h = handle as unknown as {
      queryPermission(o: { mode: string }): Promise<string>;
      requestPermission(o: { mode: string }): Promise<string>;
    };
    const perm = await h.queryPermission({ mode: "readwrite" });
    if (perm === "granted") return true;
    const req = await h.requestPermission({ mode: "readwrite" });
    return req === "granted";
  } catch {
    return false;
  }
}

// showDirectoryPicker not in TS lib.dom – cast via globalThis
const showDirPicker: (opts?: { mode?: string }) => Promise<FileSystemDirectoryHandle> = (opts) =>
  (
    globalThis as unknown as {
      showDirectoryPicker(o?: { mode?: string }): Promise<FileSystemDirectoryHandle>;
    }
  ).showDirectoryPicker(opts);

/** FSA-based VfsBackend. */
export class FsaBackend implements VfsBackend {
  private dir: FileSystemDirectoryHandle | null = null;

  async open(): Promise<string> {
    // Try restore from IDB first (no prompt on reload)
    let handle = await get<FileSystemDirectoryHandle>(IDB_KEY);
    if (handle) {
      const ok = await checkHandlePermission(handle);
      if (!ok) handle = undefined;
    }

    if (!handle) {
      // ST.C5.06: prompt user
      handle = await showDirPicker({ mode: "readwrite" });
      // Persist for reload; may fail in incognito – swallow
      try {
        await set(IDB_KEY, handle);
      } catch {
        /* ignore */
      }
    }
    this.dir = handle ?? null;
    return handle?.name ?? "(unknown)";
  }

  /** C5.T3.2: ST.C5.07 – parallel reads via Promise.all. */
  async readAll(): Promise<VfsEntry[]> {
    if (!this.dir) throw new Error("FsaBackend: call open() first");
    const ps: Promise<VfsEntry>[] = [];
    await this._collectEntries(this.dir, "", ps);
    return Promise.all(ps);
  }

  /** Recursively collect file-read promises. */
  private async _collectEntries(
    dir: FileSystemDirectoryHandle,
    prefix: string,
    ps: Promise<VfsEntry>[],
  ): Promise<void> {
    for await (const entry of dir.values()) {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.kind === "file") {
        ps.push(
          (entry as FileSystemFileHandle).getFile().then(async (f) => ({
            path,
            text: await f.text(),
          })),
        );
      } else if (entry.kind === "directory") {
        await this._collectEntries(entry as FileSystemDirectoryHandle, path, ps);
      }
    }
  }

  async write(entry: VfsEntry): Promise<void> {
    if (!this.dir) throw new Error("FsaBackend: call open() first");
    const parts = entry.path.split("/");
    let dir = this.dir;
    for (const part of parts.slice(0, -1)) {
      dir = await dir.getDirectoryHandle(part, { create: true });
    }
    const fileName = parts.at(-1) ?? entry.path;
    const fh = await dir.getFileHandle(fileName, { create: true });
    const writable = await (
      fh as unknown as { createWritable(): Promise<WritableStream> }
    ).createWritable();
    const writer = writable.getWriter();
    await writer.write(entry.text);
    await writer.close();
  }

  async close(): Promise<void> {
    this.dir = null;
    await del(IDB_KEY);
  }
}

/**
 * C5.T3.4: ZipBackend stub – seam for future zip import/export fallback.
 * Does NOT block FSA-first ship; exists only to document the interface contract.
 */
export class ZipBackend implements VfsBackend {
  // biome-ignore lint/complexity/noUselessConstructor: seam stub
  constructor(private _zipBytes?: Uint8Array) {}

  async open(): Promise<string> {
    // TODO(C5.backlog): file input picker → read zip; set this._zipBytes
    throw new Error("ZipBackend: not yet implemented");
  }

  async readAll(): Promise<VfsEntry[]> {
    // TODO(C5.backlog): parse zip via fflate or similar
    throw new Error("ZipBackend: not yet implemented");
  }

  async write(_entry: VfsEntry): Promise<void> {
    // TODO(C5.backlog): accumulate writes; flush to zip on close
    throw new Error("ZipBackend: not yet implemented");
  }

  async close(): Promise<void> {
    this._zipBytes = undefined;
  }
}
