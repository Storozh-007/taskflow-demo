import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// Тести запускаються в локальному workerd з окремою in-memory D1;
// перед тестами до неї застосовуються ті самі міграції з каталогу migrations/.
export default defineConfig(async () => {
	const migrations = await readD1Migrations("./migrations");
	return {
		plugins: [
			cloudflareTest({
				wrangler: { configPath: "./wrangler.jsonc" },
				miniflare: { bindings: { TEST_MIGRATIONS: migrations } },
			}),
		],
		test: { setupFiles: ["./test/apply-migrations.js"] },
	};
});
