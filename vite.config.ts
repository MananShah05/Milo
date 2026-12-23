// Standard TanStack Start setup: Vite, React, Tailwind CSS v4 and Nitro for the server build.
import { fileURLToPath } from "node:url";

import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig, loadEnv } from "vite";
import tsConfigPaths from "vite-tsconfig-paths";

export default defineConfig(({ command, mode }) => {
  // In dev, let server code read .env through process.env. Values already in the environment win,
  // and nothing here reaches the browser: only VITE_* names are exposed to client code.
  if (command === "serve") {
    for (const [name, value] of Object.entries(loadEnv(mode, process.cwd(), ""))) process.env[name] ??= value;
  }

  return {
    plugins: [
      tailwindcss(),
      tsConfigPaths({ projects: ["./tsconfig.json"] }),
      tanstackStart({
        // src/server.ts wraps the framework's server entry with the app's error page.
        server: { entry: "server" },
        importProtection: { behavior: "error", client: { files: ["**/server/**"], specifiers: ["server-only"] } },
      }),
      // The server build. Nitro picks the target from NITRO_PRESET (node-server when unset),
      // for example cloudflare-module, vercel or netlify.
      ...(command === "build" ? [nitro()] : []),
      viteReact(),
    ],
    css: { transformer: "lightningcss" },
    resolve: {
      alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
      dedupe: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime", "@tanstack/react-query", "@tanstack/query-core"],
    },
    optimizeDeps: { include: ["react", "react-dom", "react-dom/client", "react/jsx-runtime", "react/jsx-dev-runtime"] },
    server: { host: "::", port: 8080 },
  };
});
