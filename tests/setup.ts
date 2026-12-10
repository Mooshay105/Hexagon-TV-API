import { mock } from "bun:test";
import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * The in-memory SQLite database that stands in for Turso during tests.
 */

export const testDb = new Database(":memory:");

/**
 * The UploadThing file keys passed to `deleteFiles()` during tests.
 */

export const deletedFileKeys: string[][] = [];

/**
 * Drops all data and recreates the tables from `schema.sql`.
 */

export function resetDatabase(): void {
	for (const { name } of testDb
		.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
		.all() as { name: string }[]) {
		testDb.run(`DROP TABLE ${name}`);
	}
	testDb.exec(readFileSync(join(import.meta.dir, "..", "schema.sql"), "utf8"));
	deletedFileKeys.length = 0;
}

/**
 * Returns the active Clerk session ID the test Clerk client reports for a user.
 * @param userId The user ID of the user.
 * @returns The session ID.
 */

export function sessionIdFor(userId: string): string {
	return `sess_${userId}`;
}

function execute(statement: string | { sql: string; args?: any[] }) {
	const sql = typeof statement === "string" ? statement : statement.sql;
	const args = typeof statement === "string" ? [] : (statement.args ?? []);
	const prepared = testDb.prepare(sql);
	if (prepared.columnNames.length > 0) {
		const rows = prepared.all(...args);
		return { rows, rowsAffected: 0, columns: prepared.columnNames };
	}
	const result = prepared.run(...args);
	return { rows: [], rowsAffected: result.changes, columns: [] };
}

const libsqlMock = () => ({
	createClient: () => ({ execute: async (statement: any) => execute(statement) }),
});

mock.module("@libsql/client", libsqlMock);
mock.module("@libsql/client/.", libsqlMock);

mock.module("@clerk/backend", () => ({
	createClerkClient: () => ({
		sessions: {
			getSessionList: async ({ userId }: { userId: string }) => ({
				data: [{ id: sessionIdFor(userId) }],
				totalCount: 1,
			}),
		},
	}),
}));

mock.module("uploadthing/server", () => ({
	UTApi: class {
		async deleteFiles(keys: string | string[]) {
			deletedFileKeys.push(Array.isArray(keys) ? keys : [keys]);
			return { success: true, deletedCount: 1 };
		}
	},
}));

mock.module("posthog-node", () => ({
	PostHog: class {
		capture() {}
		flush() {}
	},
}));

mock.module("express", () => ({
	Router: () => {
		const handlers: Record<string, (req: any, res: any) => Promise<void>> = {};
		const register = (method: string) => (path: string, handler: any) => {
			handlers[`${method} ${path}`] = handler;
		};
		return {
			handlers,
			get: register("GET"),
			post: register("POST"),
			delete: register("DELETE"),
		};
	},
}));
