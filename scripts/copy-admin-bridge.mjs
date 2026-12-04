import { cpSync } from "node:fs";

/** Stage the installed bridge beside the module that imports it. */
cpSync(
  new URL("../node_modules/@justflows/admin-bridge/dist/", import.meta.url),
  new URL("../admin/justflows-admin-bridge/", import.meta.url),
  { recursive: true },
);
