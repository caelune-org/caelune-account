import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "caelune-account",
		compatibilityDate: "2026-11-17",
		entrypoint,
		domains: ["account.caelune.org"],
		assets: {
			notFoundHandling: "single-page-application",
			runWorkerFirst: [
				"/api/*",
				"/oauth/*",
				"/.well-known/*",
				"/sdk.js",
				"/sdk.d.ts",
				"/media/*",
				"/docs",
				"/docs/",
			],
		},
		env: {
			DB: bindings.d1({
				name: "caelune-account",
				id: "22250bfc-b1b5-482f-b991-1da8070d42a0",
			}),
			MEDIA: bindings.r2({ name: "caelune-account" }),
			JWT_PRIVATE_JWK: bindings.secret(),
		},
	},
});
