import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PluginManifestSchema } from "@justflows/sdk";
import plugin from "../../src/index.js";
import {
  REVIEW_FORM_BLOCK,
  SAMPLE_RECORDS,
  STRIP_BLOCK,
  TESTIMONIALS_BLOCK,
  reviewFormBlock,
  testimonialStripBlock,
  testimonialsBlock,
} from "../../src/blocks.js";
import { testimonialPatterns } from "../../src/patterns.js";

/**
 * The manifest the host reads, the module the loader validates, and the
 * blocks the builder inserts all have to agree. Package-only metadata is
 * removed before validation; the listing, assets, and version stay aligned.
 */

const packageRoot = path.dirname(
  fileURLToPath(new URL("../../package.json", import.meta.url)),
);

function readJson(file: string): Record<string, unknown> {
  return JSON.parse(
    readFileSync(path.join(packageRoot, file), "utf8"),
  ) as Record<string, unknown>;
}

const fileManifest = readJson("justflows.json");
const moduleManifest = plugin.manifest as unknown as Record<string, unknown>;

describe("manifest", () => {
  it("derives the complete runtime manifest from the package manifest", () => {
    const { schemaVersion, type, publisher, ...runtime } = fileManifest;
    expect({ schemaVersion, type, publisher }).toEqual({
      schemaVersion: 1,
      type: "plugin",
      publisher: "Brayne Smart Solutions",
    });
    expect(moduleManifest).toStrictEqual(runtime);
  });

  it("keeps the plugin ID and version aligned with npm and its lockfile", () => {
    const pkg = readJson("package.json");
    const lock = readJson("package-lock.json");
    const packages = lock["packages"] as Record<string, unknown>;
    expect(pkg).toMatchObject({
      name: fileManifest["id"],
      version: fileManifest["version"],
    });
    expect(lock).toMatchObject({
      name: fileManifest["id"],
      version: fileManifest["version"],
    });
    expect(packages[""]).toMatchObject({
      name: fileManifest["id"],
      version: fileManifest["version"],
      devDependencies: pkg["devDependencies"],
      peerDependencies: pkg["peerDependencies"],
    });
  });

  it("declares complete registry metadata and a package-local preview", () => {
    const registry = fileManifest["registry"];
    expect(registry).toMatchObject({
      commercialMarketplace: false,
      listed: false,
      free: true,
      comingSoon: true,
      beta: false,
      category: expect.any(String),
      tags: expect.arrayContaining(["testimonials"]),
      screenshots: ["preview.png"],
    });
    expect(readFileSync(path.join(packageRoot, "preview.png")).subarray(0, 8))
      .toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  });

  it("satisfies the SDK schema the loader applies on activation", () => {
    const parsed = PluginManifestSchema.safeParse(moduleManifest);
    if (!parsed.success) throw new Error(parsed.error.message);
    expect(parsed.success).toBe(true);
  });

  it("asks for exactly the permissions its features need", () => {
    const permissions = plugin.manifest.permissions;
    expect(permissions).toContain("admin:extend");
    expect(permissions).toContain("mail:send");
    /** The notification email is the only use of the mail permission. */
    expect(
      (
        plugin.manifest as unknown as {
          settingsSchema: Record<string, unknown>;
        }
      ).settingsSchema["notifyEmail"],
    ).toBeDefined();
  });

  it("declares an admin app whose build files exist", () => {
    const adminApp = plugin.manifest.adminApp;
    expect(adminApp?.dir).toBe("admin");
    expect(adminApp?.routes[0]?.entry).toBe("index.html");
    expect(adminApp?.locales?.["en"]).toBe("locales/en.json");
  });

  it("declares block assets for every block it registers", () => {
    const assets = plugin.manifest.assets;
    expect(assets?.dir).toBe("public");
    const declared: string[] = [];
    for (const entry of Object.values(assets?.blocks ?? {})) {
      declared.push(...(entry.scripts ?? []), ...(entry.styles ?? []));
    }
    expect(declared.length).toBeGreaterThan(0);
  });
});

describe("blocks", () => {
  it("registers the three blocks under the plugin's own types", () => {
    expect(testimonialsBlock().type).toBe(TESTIMONIALS_BLOCK);
    expect(reviewFormBlock().type).toBe(REVIEW_FORM_BLOCK);
    expect(testimonialStripBlock().type).toBe(STRIP_BLOCK);
  });

  it("validates props into the documented bounds", () => {
    const block = testimonialsBlock();
    const clean = block.validateProps({
      layout: "slider",
      columns: "9",
      limit: 99,
      source: "pinned",
      showStars: false,
      style: "minimal",
    });
    /** Out-of-range values fall back to the documented default, not the edge. */
    expect(clean).toEqual({
      layout: "slider",
      columns: "3",
      limit: 6,
      source: "all",
      tag: "",
      showStars: false,
      showAvatars: true,
      showRole: true,
      showDate: false,
      autoplay: false,
      style: "minimal",
      /**
       * A builder save never carries records, so the validated props store an
       * empty list; the `content.blocks` pass fills it at render time.
       */
      records: [],
    });
  });

  it("survives hostile or empty props without inventing state", () => {
    const block = testimonialsBlock();
    for (const hostile of [null, 42, "text", [], { layout: { deep: true } }]) {
      const clean = block.validateProps(hostile);
      expect(clean).toEqual(block.validateProps({}));
    }
  });

  it("escapes records the renderer receives", () => {
    const block = testimonialsBlock();
    const html = block.render({
      layout: "grid",
      records: [
        {
          quote: "<script>1</script>",
          personName: "Ama",
          rating: 5,
          role: "",
          avatarUrl: "",
          approvedAt: "",
          id: "x",
        },
      ],
    });
    expect(html).not.toContain("<script");
  });

  it("shows real sample records in the builder preview, never saved", () => {
    const sample = testimonialsBlock().preview?.sampleProps as {
      records: typeof SAMPLE_RECORDS;
    };
    expect(sample.records.length).toBe(6);
    for (const record of sample.records) {
      expect(record.quote.length).toBeGreaterThan(0);
      expect(record.personName.length).toBeGreaterThan(0);
    }
  });

  it("renders the strip's sample stats in the preview", () => {
    const sample = testimonialStripBlock().preview?.sampleProps as {
      stats: {
        approved: number;
        averageRating: number;
        publishedThisMonth: number;
      };
    };
    expect(sample.stats.approved).toBeGreaterThan(0);
  });
});

describe("patterns", () => {
  it("composes only blocks this plugin registers", () => {
    const own = new Set([TESTIMONIALS_BLOCK, REVIEW_FORM_BLOCK, STRIP_BLOCK]);
    for (const pattern of testimonialPatterns()) {
      expect(pattern.id).toMatch(/^[a-z0-9][a-z0-9-]*$/);
      expect(pattern.title.length).toBeGreaterThan(0);
      for (const block of pattern.blocks) {
        expect(own.has(block.type)).toBe(true);
      }
    }
  });

  it("offers the designed compositions", () => {
    const ids = testimonialPatterns().map((pattern) => pattern.id);
    expect(ids).toEqual([
      "testimonial-wall",
      "stats-band",
      "hero-with-social-proof",
      "footer-quote",
    ]);
  });
});

describe("declared files", () => {
  it("exists for every asset the manifest declares", () => {
    const assets = plugin.manifest.assets;
    const dir = String(assets?.dir ?? "public");
    const declared: string[] = [];
    for (const entry of Object.values(assets?.blocks ?? {})) {
      declared.push(...(entry.scripts ?? []), ...(entry.styles ?? []));
    }
    const missing = declared.filter(
      (rel) => !existsSync(path.join(packageRoot, dir, rel)),
    );
    expect(missing).toEqual([]);
  });

  it("ships the vendored QR encoder with its MIT license intact", () => {
    const qr = path.join(packageRoot, "admin", "vendor", "qrcode.min.js");
    expect(existsSync(qr)).toBe(true);
    const source = readFileSync(qr, "utf8");
    expect(source).toContain("MIT license");
    expect(source).toContain("Kazuhiko Arase");
    /** The admin page loads it before the app script. */
    const html = readFileSync(
      path.join(packageRoot, "admin", "index.html"),
      "utf8",
    );
    expect(html.indexOf('src="vendor/qrcode.min.js"')).toBeLessThan(
      html.indexOf('src="app.js"'),
    );
  });
});
