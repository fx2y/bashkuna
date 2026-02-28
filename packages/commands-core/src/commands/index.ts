import type { BashCommand } from "../types.js";
import { base64Command } from "./base64.js";
import { catCommand } from "./cat.js";
import { jqCommand } from "./jq.js";
import { lsCommand } from "./ls.js";
import { stringsCommand } from "./strings.js";

/** Register all built-in commands into the provided registry map. */
export function registerBuiltins(reg: Map<string, BashCommand>): void {
  reg.set("cat", catCommand);
  reg.set("base64", base64Command);
  reg.set("strings", stringsCommand);
  reg.set("ls", lsCommand);
  reg.set("jq", jqCommand);
}

export { base64Command, catCommand, jqCommand, lsCommand, stringsCommand };
