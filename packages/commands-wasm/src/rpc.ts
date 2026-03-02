/**
 * C4.T2.1: Shared RPC envelope types for host↔worker protocol.
 * No deps. Used by both host adapter and worker implementations (E3/E4).
 * Numeric ids enable in-flight multiplexing; Nfy carries streaming log data.
 */

/** Numeric-id request sent host→worker. */
export type Req = { id: number; m: string; p?: unknown };

/** Response sent worker→host on call completion. ok=false → e carries error string. */
export type Res = { id: number; ok: boolean; d?: unknown; e?: string };

/** Streaming notify sent worker→host during execution. done carries exit metadata. */
export type Nfy = { t: "stdout" | "stderr"; d: string } | { t: "done"; d: { exitCode: number } };

/** All messages worker→host. Res has numeric id; Nfy has string t. */
export type WorkerMsg = Res | Nfy;

/** True if msg is a Res (has numeric id field). */
export function isRes(msg: WorkerMsg): msg is Res {
  return "id" in msg;
}

/** True if msg is a Nfy (has string t field). */
export function isNfy(msg: WorkerMsg): msg is Nfy {
  return "t" in msg;
}
