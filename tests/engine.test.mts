import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";

// Stand-in for the Lua backend: an in-memory file system.
const files = new Map<string, string>();
(globalThis as any).backend = {
	PlayTimeLoad: async (name: string) => files.get(name) ?? "",
	PlayTimeSave: async (name: string, content: string) => {
		files.set(name, content);
		return true;
	},
	PlayTimeExport: async (name: string) => `/exports/${name}`,
	PlayTimeGetDataDir: async () => "/data",
	PlayTimeHashFile: async () => "",
};

const { DataStore } = await import("../frontend/backend/store");
const engine = await import("../frontend/backend/engine");

const at = (y: number, mo: number, d: number, h = 12, mi = 0) =>
	new Date(y, mo - 1, d, h, mi).getTime() / 1000;

let store: InstanceType<typeof DataStore>;

beforeEach(async () => {
	files.clear();
	store = new DataStore();
	await store.data();
});

describe("addTime", () => {
	it("stores one session inside a day", async () => {
		await store.addTime(at(2025, 9, 16, 10), at(2025, 9, 16, 11), "1", "Game");
		const db = await store.data();

		assert.equal(db.sessions.length, 1);
		assert.equal(db.sessions[0].d, 3600);
		assert.equal(db.sessions[0].t, "2025-09-16T10:00:00");
	});

	it("splits a session at local midnight", async () => {
		await store.addTime(at(2025, 9, 16, 23, 30), at(2025, 9, 17, 0, 45), "1", "Game");
		const db = await store.data();

		assert.deepEqual(
			db.sessions.map((row) => [row.t.slice(0, 10), row.d]),
			[
				["2025-09-16", 1800],
				["2025-09-17", 2700],
			],
		);
	});

	it("splits sessions longer than a day into every day they touch", async () => {
		await store.addTime(at(2025, 9, 16, 12), at(2025, 9, 18, 12), "1", "Game");
		const db = await store.data();

		assert.equal(db.sessions.length, 3);
		assert.equal(db.sessions.reduce((sum, row) => sum + row.d, 0), 48 * 3600);
	});

	it("skips games whose tracking is paused or ignored", async () => {
		await store.setTrackingStatus("1", "pause");
		await store.setTrackingStatus("2", "ignore");
		await store.setTrackingStatus("3", "hidden");

		assert.equal(await store.addTime(at(2025, 9, 16, 10), at(2025, 9, 16, 11), "1", "A"), false);
		assert.equal(await store.addTime(at(2025, 9, 16, 10), at(2025, 9, 16, 11), "2", "B"), false);
		assert.equal(await store.addTime(at(2025, 9, 16, 10), at(2025, 9, 16, 11), "3", "C"), true);
	});
});

describe("dailyStatisticsForPeriod", () => {
	it("returns every day of the range with per-game totals", async () => {
		await store.addTime(at(2025, 9, 16, 10), at(2025, 9, 16, 11), "1", "A");
		await store.addTime(at(2025, 9, 16, 14), at(2025, 9, 16, 14, 30), "1", "A");
		await store.addTime(at(2025, 9, 18, 10), at(2025, 9, 18, 10, 10), "2", "B");

		const result = engine.dailyStatisticsForPeriod(await store.data(), "2025-09-15", "2025-09-21");

		assert.equal(result.data.length, 7);
		assert.equal(result.data[1].total, 5400);
		assert.equal(result.data[1].games[0].sessions.length, 2);
		assert.equal(result.data[3].games[0].game.name, "B");
		assert.equal(result.hasPrev, false);
		assert.equal(result.hasNext, false);
	});

	it("reports data before and after the period", async () => {
		await store.addTime(at(2025, 9, 1, 10), at(2025, 9, 1, 11), "1", "A");
		await store.addTime(at(2025, 10, 1, 10), at(2025, 10, 1, 11), "1", "A");

		const result = engine.dailyStatisticsForPeriod(await store.data(), "2025-09-15", "2025-09-21");

		assert.equal(result.hasPrev, true);
		assert.equal(result.hasNext, true);
		assert.equal(engine.hasDataBefore(await store.data(), "2025-09-15", "1"), true);
		assert.equal(engine.hasDataBefore(await store.data(), "2025-09-01", "1"), false);
	});

	it("leaves manual corrections out of per-day numbers but not out of the overall total", async () => {
		await store.addTime(at(2025, 9, 16, 10), at(2025, 9, 16, 11), "1", "A");
		await store.applyManualTime([{ game: { id: "1", name: "A" }, time: 7200 }]);

		const db = await store.data();
		const daily = engine.dailyStatisticsForPeriod(db, "2025-09-16", "2025-09-16");

		assert.equal(daily.data[0].total, 3600);
		assert.equal(engine.perGameOverall(db)[0].totalTime, 7200);
	});

	it("hides hidden and ignored games", async () => {
		await store.addTime(at(2025, 9, 16, 10), at(2025, 9, 16, 11), "1", "A");
		await store.addTime(at(2025, 9, 16, 10), at(2025, 9, 16, 11), "2", "B");
		await store.setTrackingStatus("2", "hidden");

		const db = await store.data();
		const daily = engine.dailyStatisticsForPeriod(db, "2025-09-16", "2025-09-16");

		assert.deepEqual(daily.data[0].games.map((game) => game.game.id), ["1"]);
		assert.deepEqual(engine.perGameOverall(db).map((game) => game.game.id), ["1"]);
		assert.deepEqual(engine.fetchPlaytimeInformation(db).map((r) => r.game.id), ["1"]);
	});
});

describe("associations", () => {
	it("folds a child into its parent everywhere", async () => {
		await store.addTime(at(2025, 9, 16, 10), at(2025, 9, 16, 11), "1", "Parent");
		await store.addTime(at(2025, 9, 16, 12), at(2025, 9, 16, 12, 30), "2", "Child");

		assert.equal(await store.createAssociation("1", "2"), null);

		const db = await store.data();
		const daily = engine.dailyStatisticsForPeriod(db, "2025-09-16", "2025-09-16");

		assert.equal(daily.data[0].games.length, 1);
		assert.equal(daily.data[0].games[0].game.name, "Parent");
		assert.equal(daily.data[0].games[0].totalTime, 5400);

		const overall = engine.perGameOverall(db);

		assert.equal(overall.length, 1);
		assert.equal(overall[0].totalTime, 5400);
		assert.equal(engine.getGame(db, "1")?.totalTime, 5400);
		assert.equal(engine.fetchPlaytimeInformation(db)[0].totalTime, 5400);
	});

	it("creates the parent row when only the child was played that day", async () => {
		await store.addTime(at(2025, 9, 1, 10), at(2025, 9, 1, 11), "1", "Parent");
		await store.addTime(at(2025, 9, 16, 12), at(2025, 9, 16, 12, 30), "2", "Child");
		await store.createAssociation("1", "2");

		const daily = engine.dailyStatisticsForPeriod(await store.data(), "2025-09-16", "2025-09-16");

		assert.equal(daily.data[0].games[0].game.name, "Parent");
		assert.equal(daily.data[0].games[0].totalTime, 1800);
	});

	it("enforces the same rules as the original backend", async () => {
		for (const id of ["1", "2", "3"]) {
			await store.addTime(at(2025, 9, 16, 10), at(2025, 9, 16, 11), id, `G${id}`);
		}

		assert.equal((await store.createAssociation("1", "1"))?.code, "SELF_ASSOCIATION");
		assert.equal((await store.createAssociation("9", "1"))?.code, "PARENT_NOT_FOUND");
		assert.equal((await store.createAssociation("1", "9"))?.code, "CHILD_NOT_FOUND");
		assert.equal(await store.createAssociation("1", "2"), null);
		assert.equal((await store.createAssociation("3", "2"))?.code, "ALREADY_CHILD");
		assert.equal((await store.createAssociation("2", "3"))?.code, "PARENT_IS_CHILD");
		assert.equal((await store.createAssociation("3", "1"))?.code, "IS_PARENT");
		assert.equal(await store.removeAssociation("2"), null);
		assert.equal((await store.removeAssociation("2"))?.code, "NOT_A_CHILD");
	});
});

describe("checksums", () => {
	it("merges games with the same checksum on one day and in overall stats", async () => {
		await store.addTime(at(2025, 9, 16, 10), at(2025, 9, 16, 11), "1111111111", "Shortcut A");
		await store.addTime(at(2025, 9, 16, 12), at(2025, 9, 16, 12, 30), "2222222222", "Shortcut B");
		await store.saveChecksums([
			{ gameId: "1111111111", checksum: "abc", algorithm: "SHA256", chunkSize: 1 },
			{ gameId: "2222222222", checksum: "abc", algorithm: "SHA256", chunkSize: 1 },
		]);

		const db = await store.data();
		const daily = engine.dailyStatisticsForPeriod(db, "2025-09-16", "2025-09-16");

		assert.equal(daily.data[0].games.length, 1);
		assert.equal(daily.data[0].games[0].totalTime, 5400);
		assert.equal(engine.perGameOverall(db).length, 1);

		const info = engine.fetchPlaytimeInformation(db);

		assert.equal(info.length, 1);
		assert.equal(info[0].totalTime, 5400);
		assert.equal(info[0].aliasesId, "2222222222");
	});

	it("links a game to another game's checksum", async () => {
		await store.addTime(at(2025, 9, 16, 10), at(2025, 9, 16, 11), "1111111111", "A");
		await store.addTime(at(2025, 9, 16, 10), at(2025, 9, 16, 11), "2222222222", "B");
		await store.saveChecksums([
			{ gameId: "1111111111", checksum: "abc", algorithm: "SHA256", chunkSize: 1 },
		]);
		await store.linkGameToChecksumOf("2222222222", "1111111111");

		assert.equal((await store.data()).checksums.length, 2);
	});
});

describe("persistence", () => {
	it("round-trips data through the backend per user", async () => {
		await store.setUser("7656");
		await store.addTime(at(2025, 9, 16, 10), at(2025, 9, 16, 11), "1", "A");
		await store.flush();

		const other = new DataStore();
		await other.setUser("7656");

		assert.equal((await other.data()).sessions.length, 1);

		const stranger = new DataStore();
		await stranger.setUser("9999");

		assert.equal((await stranger.data()).sessions.length, 0);
	});

	it("hands data tracked before login to the first user only", async () => {
		await store.addTime(at(2025, 9, 16, 10), at(2025, 9, 16, 11), "1", "A");
		await store.flush();
		await store.setUser("7656");

		assert.equal((await store.data()).sessions.length, 1);

		const second = new DataStore();
		await second.setUser("8888");

		assert.equal((await second.data()).sessions.length, 0);
	});

	it("keeps a copy of a corrupted data file instead of overwriting it", async () => {
		files.set("playtime_1.json", "{ not json");

		const broken = new DataStore();
		await broken.setUser("1");

		assert.equal((await broken.data()).sessions.length, 0);
		assert.ok([...files.keys()].some((name) => name.includes("corrupt")));
	});

	it("imports an export without duplicating sessions", async () => {
		await store.addTime(at(2025, 9, 16, 10), at(2025, 9, 16, 11), "1", "A");
		const raw = JSON.stringify(await store.data());

		assert.equal((await store.importJson(raw)).added, 0);

		const fresh = new DataStore();
		await fresh.data();

		assert.equal((await fresh.importJson(raw)).added, 1);
	});
});

describe("games without recorded time", () => {
	const shortcuts = [
		{ id: "3720572615", name: "Bloodborne" },
		{ id: "2324170928", name: "No Hesi" },
	];

	it("lists only the ones that have no sessions", async () => {
		await store.addTime(at(2026, 1, 5), at(2026, 1, 5, 13), "2324170928", "No Hesi");

		assert.deepEqual(engine.unplayedGames(await store.data(), shortcuts), [
			{ game: shortcuts[0], totalTime: 0, sessions: [] },
		]);
	});

	it("leaves out hidden and ignored games", async () => {
		await store.setTrackingStatus("3720572615", "hidden");
		await store.setTrackingStatus("2324170928", "ignore");

		assert.deepEqual(engine.unplayedGames(await store.data(), shortcuts), []);
	});

	it("registers names without adding time, and keeps existing names", async () => {
		await store.addTime(at(2026, 1, 5), at(2026, 1, 5, 13), "2324170928", "Old name");
		await store.registerGames(shortcuts);

		const db = await store.data();

		assert.equal(db.games["3720572615"].name, "Bloodborne");
		assert.equal(db.games["2324170928"].name, "Old name");
		assert.equal(db.sessions.filter((row) => row.g === "3720572615").length, 0);
		assert.equal(engine.getGame(db, "3720572615")?.totalTime, 0);
	});
});

describe("following Non-Steam Playtimes", () => {
	const id = "2324170928";
	const name = "No Hesi";
	const now = at(2026, 6, 1);
	const session = (start: number, minutes: number, extra = {}) => ({
		started_at: start,
		ended_at: start + minutes * 60,
		...extra,
	});
	const manual = (minutes: number) => session(0, minutes);
	const sync = (sessions: any[], running?: Set<string>) =>
		store.syncExternalPlaytime([{ id, name, sessions }], running, now);
	const total = async () =>
		(await store.data()).sessions
			.filter((row) => row.g === id)
			.reduce((sum, row) => sum + row.d, 0);
	const first = at(2026, 5, 1);
	const second = at(2026, 5, 2);

	it("imports dated sessions as history and untimed time as a correction", async () => {
		assert.equal(await sync([manual(30), session(first, 10)]), true);

		const rows = (await store.data()).sessions;

		assert.equal(rows.filter((row) => row.m === undefined).length, 1);
		assert.equal(await total(), 40 * 60);
	});

	it("replaces the earlier Steam import of the same time", async () => {
		await store.applyManualTime([{ game: { id, name }, time: 600 }], "steam-import");
		await sync([manual(0), session(first, 10)]);

		assert.equal(await total(), 600);
		assert.equal((await store.data()).sessions.some((row) => row.m === "steam-import"), false);
	});

	it("does nothing on a repeated sync", async () => {
		await sync([manual(30), session(first, 10)]);

		assert.equal(await sync([manual(30), session(first, 10)]), false);
		assert.equal(await total(), 40 * 60);
	});

	it("does not count a session PlayTime tracked itself twice", async () => {
		await store.addTime(first + 5, first + 595, id, name);
		await sync([manual(0), session(first, 10)]);

		assert.equal((await store.data()).sessions.length, 1);
	});

	it("adds later sessions", async () => {
		await sync([manual(0), session(first, 10)]);
		await sync([manual(0), session(first, 10), session(second, 20)]);

		assert.equal(await total(), 30 * 60);
	});

	it("is not confused by old sessions being collapsed into the untimed total", async () => {
		await sync([manual(0), session(first, 10), session(second, 20)]);

		assert.equal(await sync([manual(10), session(second, 20)]), false);
		assert.equal(await total(), 30 * 60);
	});

	it("follows a total raised with the button", async () => {
		await sync([manual(0), session(first, 10)]);
		await sync([manual(50), session(first, 10)]);

		assert.equal(await total(), 60 * 60);
	});

	it("follows a total lowered with the button", async () => {
		await sync([manual(0), session(first, 60)]);
		await sync([manual(15)]);

		assert.equal(await total(), 15 * 60);
	});

	it("keeps time only PlayTime knows about while the other plugin does not change", async () => {
		await sync([manual(0), session(first, 10)]);
		await store.addTime(second, second + 3600, id, name);
		await sync([manual(0), session(first, 10)]);

		assert.equal(await total(), 70 * 60);
	});

	it("waits while the game is being played", async () => {
		const live = session(now - 600, 9, { instance_id: "abc" });

		assert.equal(await sync([manual(0), live]), false);
		assert.equal(await sync([manual(0), session(first, 10)], new Set([id])), false);
		assert.equal(await total(), 0);
	});

	it("treats a session that was never closed as finished once it is old", async () => {
		await sync([manual(0), session(first, 10, { instance_id: "crashed" })]);

		assert.equal(await total(), 10 * 60);
	});
});

describe("importing Steam's totals", () => {
	const id = "212910";
	const name = "Black Ops II";
	const steam = (minutes: number) => [{ game: { id, name }, time: minutes * 60 }];
	const total = async () =>
		(await store.data()).sessions
			.filter((row) => row.g === id)
			.reduce((sum, row) => sum + row.d, 0);
	const start = at(2026, 5, 1);

	it("adds a game PlayTime has not seen, in All Time only", async () => {
		assert.equal(await store.importSteamTotals(steam(120)), 1);
		assert.equal(await total(), 120 * 60);
		assert.equal((await store.data()).sessions[0].m, "steam-import");
	});

	it("does nothing on the next load", async () => {
		await store.importSteamTotals(steam(120));

		assert.equal(await store.importSteamTotals(steam(120)), 0);
		assert.equal(await total(), 120 * 60);
	});

	it("does not count time PlayTime tracked itself twice", async () => {
		await store.addTime(start, start + 3600, id, name);
		await store.importSteamTotals(steam(180));

		assert.equal(await total(), 180 * 60);
	});

	it("catches up with time played while the plugin was off", async () => {
		await store.importSteamTotals(steam(120));
		await store.importSteamTotals(steam(150));

		assert.equal(await total(), 150 * 60);
	});

	it("never lowers a total", async () => {
		await store.addTime(start, start + 7200, id, name);

		assert.equal(await store.importSteamTotals(steam(60)), 0);
		assert.equal(await total(), 120 * 60);
	});

	it("ignores differences that are only Steam's rounding", async () => {
		await store.addTime(start, start + 3000 + 20, id, name);

		assert.equal(await store.importSteamTotals(steam(51)), 0);
	});

	it("skips games without any Steam time", async () => {
		assert.equal(await store.importSteamTotals(steam(0)), 0);
		assert.equal((await store.data()).sessions.length, 0);
	});

	it("leaves a total the user corrected by hand alone", async () => {
		await store.importSteamTotals(steam(120));
		await store.applyManualTime([{ game: { id, name }, time: 1800 }]);

		assert.equal(await store.importSteamTotals(steam(120)), 0);
		assert.equal(await total(), 1800);
	});

	it("skips paused and ignored games", async () => {
		for (const status of ["pause", "ignore"] as const) {
			await store.setTrackingStatus(id, status);

			assert.equal(await store.importSteamTotals(steam(120)), 0);
		}
	});

	it("skips a game that is running", async () => {
		assert.equal(await store.importSteamTotals(steam(120), new Set([id])), 0);
	});
});

describe("games that are never shown", () => {
	const start = at(2026, 5, 4);

	it("keeps Spacewar's time but leaves it out of every report", async () => {
		await store.addTime(start, start + 3600, "480", "Spacewar");
		await store.addTime(start, start + 600, "1", "A game");

		const db = await store.data();

		assert.equal(db.sessions.filter((row) => row.g === "480").length, 1);
		assert.deepEqual(engine.perGameOverall(db).map((game) => game.game.id), ["1"]);
		assert.deepEqual(engine.fetchPlaytimeInformation(db).map((game) => game.game.id), ["1"]);
		assert.equal(engine.isVisible(db, "480"), false);
	});

	it("does not list it as a game without time either", async () => {
		assert.deepEqual(
			engine.unplayedGames(await store.data(), [{ id: "480", name: "Spacewar" }]),
			[],
		);
	});
});

