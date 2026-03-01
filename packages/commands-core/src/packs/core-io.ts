/** core-io pack: cat, base64, strings, ls, jq – all browser-safe. (ST.C2.02) */
import type { CommandPack } from "../types.js";

export const pack_core_io: CommandPack = {
  id: "core-io",
  version: "1",
  cmds: [
    {
      name: "cat",
      pack: "core-io",
      browser: "ok",
      synopsis: "cat [file...]",
      examples: ["cat /a.txt"],
      tags: ["io", "text"],
      load: () =>
        import("../commands/cat.js").then((m) => ({ name: "cat", execute: m.catCommand })),
    },
    {
      name: "base64",
      pack: "core-io",
      browser: "ok",
      synopsis: "base64 [-d] [file...]",
      examples: ["base64 /a.txt", "base64 -d /encoded.txt"],
      tags: ["encoding"],
      load: () =>
        import("../commands/base64.js").then((m) => ({ name: "base64", execute: m.base64Command })),
    },
    {
      name: "strings",
      pack: "core-io",
      browser: "ok",
      synopsis: "strings [file...]",
      examples: ["strings /a.bin"],
      tags: ["text"],
      load: () =>
        import("../commands/strings.js").then((m) => ({
          name: "strings",
          execute: m.stringsCommand,
        })),
    },
    {
      name: "ls",
      pack: "core-io",
      browser: "ok",
      synopsis: "ls [-laF] [-d] [path]",
      examples: ["ls /", "ls -F /dir"],
      tags: ["fs"],
      load: () => import("../commands/ls.js").then((m) => ({ name: "ls", execute: m.lsCommand })),
    },
    {
      name: "jq",
      pack: "core-io",
      browser: "ok",
      synopsis: "jq <filter> [file...]",
      examples: ["jq .name /a.json"],
      tags: ["json"],
      load: () => import("../commands/jq.js").then((m) => ({ name: "jq", execute: m.jqCommand })),
    },
  ],
};
