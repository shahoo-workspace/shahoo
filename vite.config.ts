import { readdirSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";
import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { nitro } from "nitro/vite";
// @ts-expect-error JS plugin alongside the TS vite config
import { appEnvPlugin } from "./scripts/app-env-plugin.mjs";
import { securityHeaders } from "./src/lib/security-headers.ts";
import { isMigrationFile } from "./scripts/migration-plan.mjs";

/** The files `src/lib/db.ts` globs — same directory, same non-recursive scope. */
function hasGlobbedMigrations(root: string): boolean {
  try {
    return readdirSync(join(root, "migrations")).some(isMigrationFile);
  } catch {
    return false;
  }
}

/**
 * Finish PGLite bootstrap during dev-server setup (before traffic). Vite awaits
 * async `configureServer` hooks. Production: `src/lib/db` kicks `ensureDbReady`
 * on import.
 *
 * Vite awaiting the hook puts this on time-to-first-render, so an app with no
 * migrations — no schema to apply — skips it entirely rather than paying for a
 * PGLite instance it never queries.
 */
function pgliteBootstrapPlugin(): Plugin {
  return {
    name: "app-builder:pglite-bootstrap",
    apply: "serve",
    async configureServer(server) {
      if (!hasGlobbedMigrations(server.config.root)) return;
      try {
        const mod = (await server.ssrLoadModule("/src/lib/db.ts")) as {
          ensureDbReady?: () => Promise<void>;
        };
        if (typeof mod.ensureDbReady === "function") {
          await mod.ensureDbReady();
        }
      } catch (err) {
        console.error("[app-builder] DB bootstrap failed:", err);
        throw err;
      }
    },
  };
}

function securityHeaderPlugin(): Plugin {
  return {
    name: "shahoo-security-headers",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const https = req.headers["x-forwarded-proto"] === "https";
        for (const [key, value] of Object.entries(securityHeaders(https)))
          res.setHeader(key, value);
        next();
      });
    },
  };
}

// Dev server on `0.0.0.0:8080`; CI and `npm run check:auth` expect this port.
export default defineConfig(({ command, isPreview }) => ({
  server: {
    host: "0.0.0.0",
    port: 8080,
    strictPort: true,
  },
  preview: {
    host: "127.0.0.1",
    port: 8081,
    strictPort: true,
  },
  resolve: { tsconfigPaths: true },
  plugins: [
    pgliteBootstrapPlugin(),
    securityHeaderPlugin(),
    // Dev-only /__app-env, read by scripts/check-auth-invariant.mjs.
    appEnvPlugin(),
    tailwindcss(),
    tanstackStart(),
    ...(command === "build" || isPreview
      ? [
          nitro({
            preset: process.env.NITRO_PRESET?.trim() || "vercel",
            // Auto-register server/middleware/*; Nitro v3 defaults serverDir
            // to false, which would silently unwire application middleware.
            serverDir: "./server",
            // PGLite resolves pglite.data next to its real package. Bundling it
            // into Nitro's _libs folder drops that file and crashes preview.
            rollupConfig: {
              external: [/^drizzle-orm\/pglite(?:\/.*)?$/, /^@electric-sql\/pglite(?:\/.*)?$/],
            },
          }),
        ]
      : []),
    viteReact(),
  ],
}));
