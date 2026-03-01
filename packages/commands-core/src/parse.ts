/**
 * Shell word splitter: splits on unquoted whitespace.
 * Supports quotes and backslash escaping in unquoted/double-quoted segments.
 * Deterministically rejects ambiguous input (trailing escape, unclosed quote).
 */
export function parseShell(script: string): string[] {
  const tokens: string[] = [];
  let current = "";
  let inSingle = false;
  let inDouble = false;
  let escaping = false;
  const push = () => {
    if (current.length > 0) {
      tokens.push(current);
      current = "";
    }
  };

  for (let i = 0; i < script.length; i++) {
    // biome-ignore lint/style/noNonNullAssertion: i<script.length guarantees item exists
    const ch = script[i]!;
    if (escaping) {
      current += ch;
      escaping = false;
      continue;
    }

    if (inSingle) {
      if (ch === "'") {
        inSingle = false;
      } else {
        current += ch;
      }
      continue;
    }

    if (inDouble) {
      if (ch === "\\") {
        const next = script[i + 1];
        if (next === '"' || next === "\\" || next === "$" || next === "`") {
          current += next;
          i++;
        } else {
          current += ch;
        }
        continue;
      }
      if (ch === '"') {
        inDouble = false;
      } else {
        current += ch;
      }
      continue;
    }

    if (ch === "\\") {
      escaping = true;
    } else if (ch === "'") {
      inSingle = true;
    } else if (ch === '"') {
      inDouble = true;
    } else if (/\s/.test(ch)) {
      push();
    } else {
      current += ch;
    }
  }

  if (escaping) throw new Error("parse error: trailing escape");
  if (inSingle || inDouble) throw new Error("parse error: unclosed quote");
  push();
  return tokens;
}
