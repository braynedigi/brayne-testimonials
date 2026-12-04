import { existsSync, readFileSync } from "node:fs";
import type { PluginManifest } from "@justflows/sdk";

/**
 * Marketplace packages can place the compiled entry at the package root.
 * Source tests and workspace builds load it from src/ or dist/, respectively.
 * Restrict lookup to those two locations so an unrelated ancestor cannot supply
 * the manifest when a package is incomplete.
 */
const manifestUrls = [
  new URL("./justflows.json", import.meta.url),
  new URL("../justflows.json", import.meta.url),
];
const manifestUrl = manifestUrls.find((candidate) => existsSync(candidate));
if (!manifestUrl) {
  throw new Error("justflows.json was not found for Brayne Testimonials");
}

const runtimeManifest = JSON.parse(
  readFileSync(manifestUrl, "utf8"),
) as Record<string, unknown>;

/** These three envelope keys describe the package file, not the runtime module. */
for (const key of ["schemaVersion", "type", "publisher"]) {
  delete runtimeManifest[key];
}

export const packageManifest = runtimeManifest as PluginManifest;
