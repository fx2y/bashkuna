# ADR 003: C2 & C3 Substrate Delivery

**Date**: 2026-03-01
**Status**: Shipped (All spec-0/03 Gates Green)
**North Star**: Maximize modularity+testability via manifested packs (C2) + contract-first sandbox parity (C3).

## 1. C2: MANIFESTED PACKS & LAZY RUNTIME

**Problem**: Eager monolithic command registration; un-analyzable loaders.
**Solution**: Declarative `CommandManifest`/`CommandPack`, literal dynamic imports, lazy caching.

### 1.1 Substrate Invariants
- **H1 Single Axis**: `CommandPack` + `CustomCommand` override. No plugin soup. Legacy reg mutable but secondary. Custom wins via post-pack set.
- **H2 Statically Analyzable**: Loaders MUST be literal strings (`load: () => import("../...")`). Guarded via CI `policy:packs` grep.
- **H3 Lazy Cache Isolation**: `createLazyCommand(m)` caches per `pack:name`. Load once, execute many. `<200ms` cold-start. `totalLoads <= 1` across sequential hits.
- **H4 Help Purity**: `help --json` serializes manifests. ZERO `load()` invocations.
- **H5 Browser Prune**: `filterBrowser` extracts `browser:"no"` via AST/bundle exclusion flag `__BROWSER__`.

### 1.2 Tacit Snippets
**ST.C2.04: Registry Synthesis**
```ts
export const createRegistryFromPacks = (packs: CommandPack[], o: {allow?: string[]; deny?: string[]}={}) => 
  new Map(packs.flatMap(p => p.cmds
    .filter(m => (!o.deny || !o.deny.includes(m.name)) && (!o.allow || o.allow.includes(m.name)))
    .map(m => [m.name, createLazyCommand(m)])
  ));
```

**ST.C2.06: Lazy Wrapper**
```ts
const cache = new Map<string,any>(); 
export const createLazyCommand = (m: CommandManifest) => async(ctx: any) => {
  const k = `${m.pack}:${m.name}`; 
  let c = cache.get(k); 
  if(!c) { c = await m.load(); cache.set(k, c); } 
  return c.execute(ctx);
};
```

## 2. C3: SELF-HOSTABLE SANDBOX PARITY

**Problem**: Feature drift across local/remote. Missing detached wait, log separation, tar streams.
**Solution**: Vercel-shape `ISandbox`/`ICommand` over HTTP+SSE+Tar transport. Matrix conformance.

### 2.1 Substrate Invariants
- **H1 Additive Contract**: `ISandbox` adds `runCommand(IParams)`, `mkDir`, `writeFiles`, `downloadFile`, `domain(p)`. Legacy `Sandbox` kept for compat.
- **H2 Provider Split**: Locked to `Local`, `Remote`, `Docker`. Docker explicit (not remote alias).
- **H3 SSE-First Logs**: `ICommand.logs()` streams `{stream, data}` chunks via HTTP `text/event-stream`. No buffered JSON dumps.
- **H4 Tar-Only File IO**: File ops stream tar archives (docker cp semantics). No per-file bytes JSON.
- **H5 Domain Port Gate**: `domain(port)` throws `port not declared` if port absent during sandbox creation.
- **Security & Signals**: `sudo` MUST fail fast (`throw/400`). `kill(signal)` explicit end-to-end transport. File paths root-confined. OS cleans temp tmpdir.

### 2.2 Tacit Snippets
**ST.C3.08: Remote SSE AsyncIterator**
```ts
async *logs() {
  const q: LogEntry[] = []; 
  const es = new EventSource(url);
  es.addEventListener("stdout", (e:any) => q.push({stream:"stdout",data:JSON.parse(e.data)}));
  es.addEventListener("stderr", (e:any) => q.push({stream:"stderr",data:JSON.parse(e.data)}));
  for(;;) { if(q.length) yield q.shift()!; else await new Promise(r=>setTimeout(r,8)); }
}
```

**ST.C3.06: sandboxd State Model**
```ts
type CmdRec = {id:string; handle:any; startedAt:number; detached:boolean}; 
type SbRec = {id:string; ports:Map<number,number>; cmds:Map<string,CmdRec>; ttl:number; snapshotId?:string};
```

**ST.C3.15: Snapshot Smoke**
```ts
const snap = await s.snapshot(); 
const s2 = await provider.create({source:{type:"snapshot", snapshotId:snap.snapshotId}});
```

## 3. VERIFICATION & GATES

- **CI Strictness**: `mise run verify:fast` (daily truth) / `mise run verify` (release truth). `100%` cache hit required via `sources`/`outputs` stamps (`.test-c3.ok`).
- **Matrix Conformance**: 32 suite asserts. Providers MUST declare `capability("full")`. Matrix: `local | docker | remote`.
- **Compounding Rules**: Every fix yields an invariant in `.codex/rules/*.md` and a deterministic test. E.g., `rule: c3-sse-no-buffer`.

## 4. PROBES & PROCEDURES

**Package-Local Node Probes** (Avoid root `ERR_MODULE_NOT_FOUND`):
```sh
# Help JSON
cd packages/commands-core && node --input-type=module -e "import { Bash } from './dist/index.js'; new Bash().exec('help --json').then(r => console.log(JSON.parse(r.stdout)[0].name))"

# C3 Raw HTTP & SSE
node --input-type=module -e 'const create = await (await fetch("http://127.0.0.1:8788/sandboxes", {method:"POST", body:JSON.stringify({ports:[3002]})})).json(); ...'
```