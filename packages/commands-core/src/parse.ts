/**
 * Naive shell word splitter: splits on unquoted whitespace.
 * Handles single-quoted and double-quoted tokens.
 * MVP: sufficient for fixed-argument commands (cat, ls, base64 -d, etc.).
 */
export function parseShell(script: string): string[] {
  const tokens: string[] = [];
  let current = "";
  let inSingle = false;
  let inDouble = false;

  for (let i = 0; i < script.length; i++) {
    // biome-ignore lint/style/noNonNullAssertion: i<script.length guarantees item exists
    const ch = script[i]!;
    if (inSingle) {
      if (ch === "'") {
        inSingle = false;
      } else {
        current += ch;
      }
    } else if (inDouble) {
      if (ch === '"') {
        inDouble = false;
      } else {
        current += ch;
      }
    } else if (ch === "'") {
      inSingle = true;
    } else if (ch === '"') {
      inDouble = true;
    } else if (/\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = "";
      }
    } else {
      current += ch;
    }
  }
  if (current.length > 0) tokens.push(current);
  return tokens;
}
