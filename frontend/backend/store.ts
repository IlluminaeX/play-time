import { toDateKey, toLocalIso, nextLocalMidnight } from "./time";
import {
	type ChecksumRow,
	type DbFile,
	type StoredTrackingStatus,
	emptyDb,
	normalizeDb,
} from "./types";

const SAVE_DELAY_MS = 1500;
const DEFAULT_USER = "default";

const fileNameFor = (userId: string) => `playtime_${userId.replace(/[^\w-]/g, "_")}.json`;

type Listener = () => void;

export type AssociationError = { code: string; message: string };

/**
 * Owns the in-memory `DbFile` of the current Steam user and persists it through the Lua
 * backend. Every mutation schedules a debounced atomic write; `flush` writes immediately.
 */
const MANUAL_SOURCE = "manually-changed";
const STEAM_IMPORT_SOURCE = "steam-import";
/** Steam counts whole minutes, a smaller difference is only rounding. */
const STEAM_IMPORT_TOLERANCE_SECONDS = 60;

const EXTERNAL_SOURCE = "non-steam-playtimes";
/** A session that was written to this recently, and not closed, is still being played. */
const EXTERNAL_LIVE_SECONDS = 300;
const EXTERNAL_MIN_SESSION_SECONDS = 5;
/** Smaller differences are rounding: that plugin's button works in whole minutes. */
const EXTERNAL_TOLERANCE_SECONDS = 30;

/** One entry of the Non-Steam Playtimes plugin, the times are unix seconds. */
export interface ExternalSession {
	started_at: number;
	ended_at: number;
	instance_id?: string;
}

function hasTrackedTime(db: DbFile, gameId: string, session: ExternalSession) {
	return db.sessions.some((row) => {
		if (row.g !== gameId || row.m !== undefined) {
			return false;
		}

		const start = new Date(row.t).getTime() / 1000;

		return start < session.ended_at && start + row.d > session.started_at;
	});
}

export class DataStore {
	private userId = DEFAULT_USER;
	private db: DbFile = emptyDb();
	private loading: Promise<void> | null = null;
	private timer: ReturnType<typeof setTimeout> | undefined;
	private dirty = false;
	private listeners = new Set<Listener>();

	/** Called after every mutation, used to invalidate cached statistics. */
	subscribe(listener: Listener): () => void {
		this.listeners.add(listener);

		return () => this.listeners.delete(listener);
	}

	get currentUser(): string | null {
		return this.userId === DEFAULT_USER ? null : this.userId;
	}

	/** Waits for the first load and returns the data. */
	async data(): Promise<DbFile> {
		if (this.loading === null) {
			this.loading = this.load(this.userId);
		}

		await this.loading;

		return this.db;
	}

	async setUser(userId: string): Promise<void> {
		if (userId === this.userId && this.loading !== null) {
			await this.loading;

			return;
		}

		if (this.loading !== null) {
			await this.loading;
			await this.flush();
		}

		this.userId = userId;
		this.loading = this.load(userId, true);

		await this.loading;
		this.emit();
	}

	private async load(userId: string, adoptDefault = false): Promise<void> {
		const raw = await backend.PlayTimeLoad(fileNameFor(userId));

		if (raw) {
			try {
				this.db = normalizeDb(JSON.parse(raw));

				return;
			} catch (error) {
				// Keep the unreadable file around instead of silently overwriting it.
				console.error("[PlayTime] Data file is corrupted, keeping a copy", error);
				await backend.PlayTimeSave(
					`${fileNameFor(userId).replace(/\.json$/, "")}.corrupt-${Date.now()}.json`,
					raw,
				);
			}
		}

		this.db = emptyDb();

		if (adoptDefault && userId !== DEFAULT_USER) {
			// Data tracked before the Steam user was known belongs to the first user that shows up.
			const fallback = await backend.PlayTimeLoad(fileNameFor(DEFAULT_USER));

			if (fallback) {
				try {
					this.db = normalizeDb(JSON.parse(fallback));
					this.dirty = true;
					await this.flush();
					// So the next Steam user does not adopt the same data a second time.
					await backend.PlayTimeSave(
						fileNameFor(DEFAULT_USER),
						JSON.stringify(emptyDb()),
					);
				} catch {
					this.db = emptyDb();
				}
			}
		}
	}

	private emit() {
		for (const listener of this.listeners) {
			listener();
		}
	}

	/** Applies a change to the data, then schedules a save. */
	async mutate<T>(change: (db: DbFile) => T): Promise<T> {
		const db = await this.data();
		const result = change(db);

		this.dirty = true;
		this.scheduleSave();
		this.emit();

		return result;
	}

	private scheduleSave() {
		if (this.timer !== undefined) {
			return;
		}

		this.timer = setTimeout(() => {
			this.timer = undefined;
			void this.flush();
		}, SAVE_DELAY_MS);
	}

	async flush(): Promise<void> {
		if (this.timer !== undefined) {
			clearTimeout(this.timer);
			this.timer = undefined;
		}

		if (!this.dirty) {
			return;
		}

		this.dirty = false;

		const saved = await backend.PlayTimeSave(
			fileNameFor(this.userId),
			JSON.stringify(this.db),
		);

		if (!saved) {
			this.dirty = true;
			console.error("[PlayTime] Failed to save data, will retry");
			this.scheduleSave();
		}
	}

	// ----- time -----

	/** Stores a finished interval, splitting it at local midnight like the Python backend did. */
	async addTime(
		startedAt: number,
		endedAt: number,
		gameId: string,
		name: string,
		source?: string,
	): Promise<boolean> {
		return this.mutate((db) => {
			const status = db.tracking[gameId];

			if (status === "pause" || status === "ignore") {
				return false;
			}

			db.games[gameId] = { name };

			let cursor = startedAt;

			while (cursor < endedAt) {
				const boundary = nextLocalMidnight(cursor);
				const stop = Math.min(boundary, endedAt);
				const length = Math.round(stop - cursor);

				if (length > 0) {
					db.sessions.push({
						g: gameId,
						t: toLocalIso(cursor),
						d: length,
						...(source ? { m: source } : {}),
					});
				}

				cursor = stop;
			}

			return true;
		});
	}

	async applyManualTime(
		games: Array<{ game: { id: string; name: string }; time: number }>,
		source = MANUAL_SOURCE,
	): Promise<void> {
		await this.mutate((db) => {
			const now = toLocalIso(Date.now() / 1000);

			for (const { game, time } of games) {
				db.games[game.id] = { name: game.name };

				const current = db.sessions
					.filter((row) => row.g === game.id)
					.reduce((sum, row) => sum + row.d, 0);
				const delta = time - current;

				if (delta !== 0) {
					db.sessions.push({
						g: game.id,
						t: now,
						d: delta,
						m: source,
					});
				}
			}
		});
	}

	/** Makes games known by name, without adding any time. */
	async registerGames(games: Array<{ id: string; name: string }>): Promise<void> {
		const known = (await this.data()).games;
		const missing = games.filter((game) => known[game.id] === undefined);

		if (missing.length === 0) {
			return;
		}

		await this.mutate((db) => {
			for (const { id, name } of missing) {
				db.games[id] = { name };
			}
		});
	}

	/**
	 * Raises games to the lifetime total Steam reports, so each one gets only the difference and
	 * time PlayTime tracked itself is not counted twice. Never lowers a total. Leaves alone games the
	 * user corrected by hand or stopped tracking, and games running right now, whose time is not
	 * final yet. Returns how many games changed.
	 */
	async importSteamTotals(
		games: Array<{ game: { id: string; name: string }; time: number }>,
		running: Set<string> = new Set(),
	): Promise<number> {
		const db = await this.data();
		const tracked = new Map<string, number>();
		const corrected = new Set<string>();

		for (const row of db.sessions) {
			tracked.set(row.g, (tracked.get(row.g) ?? 0) + row.d);

			if (row.m === MANUAL_SOURCE) {
				corrected.add(row.g);
			}
		}

		const behind = games.filter(({ game, time }) => {
			const status = db.tracking[game.id];

			return (
				!running.has(game.id) &&
				!corrected.has(game.id) &&
				status !== "pause" &&
				status !== "ignore" &&
				time - (tracked.get(game.id) ?? 0) >= STEAM_IMPORT_TOLERANCE_SECONDS
			);
		});

		if (behind.length > 0) {
			await this.applyManualTime(behind, STEAM_IMPORT_SOURCE);
		}

		return behind.length;
	}

	/**
	 * Follows another plugin's playtime. New dated sessions are added unless PlayTime tracked the
	 * same time itself. A total that changed without a new session was set by hand, so PlayTime's
	 * total becomes that total. Time only PlayTime knows about stays as long as neither happens.
	 * Returns whether anything changed.
	 */
	async syncExternalPlaytime(
		entries: Array<{ id: string; name: string; sessions: ExternalSession[] }>,
		running: Set<string> = new Set(),
		now: number = Date.now() / 1000,
	): Promise<boolean> {
		const db = await this.data();
		let changed = false;

		for (const { id, name, sessions } of entries) {
			const isLive = sessions.some(
				(session) =>
					session.instance_id !== undefined &&
					now - session.ended_at < EXTERNAL_LIVE_SECONDS,
			);
			const status = db.tracking[id];

			if (running.has(id) || isLive || status === "pause" || status === "ignore") {
				continue;
			}

			const seen = db.external[id];
			const total = sessions.reduce(
				(sum, session) => sum + Math.max(0, session.ended_at - session.started_at),
				0,
			);
			const fresh = sessions.filter(
				(session) =>
					session.started_at > 0 &&
					session.ended_at > session.started_at &&
					session.ended_at > (seen?.lastEnd ?? 0),
			);

			if (seen && seen.total === total && fresh.length === 0) {
				continue;
			}

			await this.mutate((data) => {
				if (!seen) {
					// Steam's number for a shortcut came from that plugin, it is replaced below.
					data.sessions = data.sessions.filter(
						(row) => !(row.g === id && row.m === STEAM_IMPORT_SOURCE),
					);
				}
			});

			for (const session of fresh) {
				const isLongEnough =
					session.ended_at - session.started_at >= EXTERNAL_MIN_SESSION_SECONDS;

				if (isLongEnough && !hasTrackedTime(db, id, session)) {
					await this.addTime(session.started_at, session.ended_at, id, name);
				}
			}

			const tracked = db.sessions
				.filter((row) => row.g === id)
				.reduce((sum, row) => sum + row.d, 0);
			const gained = fresh.reduce(
				(sum, session) => sum + session.ended_at - session.started_at,
				0,
			);
			const setByHand = seen
				? Math.abs(total - seen.total - gained) >= EXTERNAL_TOLERANCE_SECONDS
				: total - tracked >= EXTERNAL_TOLERANCE_SECONDS;

			if (setByHand) {
				await this.applyManualTime(
					[{ game: { id, name }, time: Math.round(total) }],
					EXTERNAL_SOURCE,
				);
			}

			await this.mutate((data) => {
				data.games[id] = data.games[id] ?? { name };
				data.external[id] = {
					total,
					lastEnd: Math.max(
						seen?.lastEnd ?? 0,
						...fresh.map((session) => session.ended_at),
					),
				};
			});
			changed = true;
		}

		return changed;
	}

	// ----- tracking status -----

	async setTrackingStatus(
		gameId: string,
		status: StoredTrackingStatus | "default",
	): Promise<void> {
		if (!["default", "pause", "hidden", "ignore"].includes(status)) {
			throw new Error(`Invalid status '${status}'`);
		}

		await this.mutate((db) => {
			if (status === "default") {
				delete db.tracking[gameId];
			} else {
				db.tracking[gameId] = status;
			}
		});
	}

	// ----- associations -----

	async createAssociation(
		parentId: string,
		childId: string,
	): Promise<AssociationError | null> {
		return this.mutate((db) => {
			const isChild = (id: string) => db.associations.some((a) => a.child === id);
			const isParent = (id: string) => db.associations.some((a) => a.parent === id);

			if (parentId === childId) {
				return {
					code: "SELF_ASSOCIATION",
					message: "Cannot associate a game with itself.",
				};
			}

			if (!db.games[parentId]) {
				return {
					code: "PARENT_NOT_FOUND",
					message: `Parent game '${parentId}' does not exist.`,
				};
			}

			if (!db.games[childId]) {
				return {
					code: "CHILD_NOT_FOUND",
					message: `Child game '${childId}' does not exist.`,
				};
			}

			if (isChild(childId)) {
				return {
					code: "ALREADY_CHILD",
					message: `Game '${childId}' is already associated with another parent.`,
				};
			}

			if (isParent(childId)) {
				return {
					code: "IS_PARENT",
					message: `Game '${childId}' has children and cannot become a child itself.`,
				};
			}

			if (isChild(parentId)) {
				return {
					code: "PARENT_IS_CHILD",
					message: `Game '${parentId}' is a child of another game and cannot be a parent.`,
				};
			}

			db.associations.push({
				parent: parentId,
				child: childId,
				createdAt: toLocalIso(Date.now() / 1000),
			});

			return null;
		});
	}

	async removeAssociation(childId: string): Promise<AssociationError | null> {
		return this.mutate((db) => {
			if (!db.associations.some((a) => a.child === childId)) {
				return {
					code: "NOT_A_CHILD",
					message: `Game '${childId}' is not associated with any parent.`,
				};
			}

			db.associations = db.associations.filter((a) => a.child !== childId);

			return null;
		});
	}

	// ----- checksums -----

	async saveChecksums(rows: ChecksumRow[]): Promise<void> {
		await this.mutate((db) => {
			const now = toLocalIso(Date.now() / 1000);

			for (const row of rows) {
				const existing = db.checksums.find(
					(item) =>
						item.gameId === row.gameId &&
						item.checksum === row.checksum &&
						item.algorithm === row.algorithm,
				);

				if (existing) {
					existing.chunkSize = row.chunkSize;
					existing.updatedAt = row.updatedAt ?? now;
				} else {
					db.checksums.push({
						...row,
						createdAt: row.createdAt ?? now,
						updatedAt: row.updatedAt ?? now,
					});
				}
			}
		});
	}

	async linkGameToChecksumOf(childId: string, parentId: string): Promise<void> {
		await this.mutate((db) => {
			if (!db.games[parentId]) {
				throw new Error(
					`Cannot link game '${childId}' to parent '${parentId}'. Parent game does not exist or has invalid name.`,
				);
			}

			const source = db.checksums.find((row) => row.gameId === parentId);

			if (!source) {
				return;
			}

			const exists = db.checksums.some(
				(row) =>
					row.gameId === childId &&
					row.checksum === source.checksum &&
					row.algorithm === source.algorithm,
			);

			if (!exists) {
				const now = toLocalIso(Date.now() / 1000);

				db.checksums.push({
					gameId: childId,
					checksum: source.checksum,
					algorithm: source.algorithm,
					chunkSize: source.chunkSize,
					createdAt: now,
					updatedAt: now,
				});
			}
		});
	}

	// ----- crash recovery -----

	/** Records which games are running right now so an unclean shutdown loses at most a minute. */
	async heartbeat(
		running: Array<{ id: string; name: string; startedAt: number }>,
		now: number,
	): Promise<void> {
		await this.mutate((db) => {
			const next: DbFile["active"] = {};

			for (const game of running) {
				next[game.id] = {
					name: game.name,
					startedAt: game.startedAt,
					lastSeen: now,
				};
			}

			db.active = next;
		});
	}

	// ----- housekeeping -----

	async removeGame(gameId: string): Promise<void> {
		await this.mutate((db) => {
			delete db.games[gameId];
			delete db.tracking[gameId];
			delete db.active[gameId];
			db.sessions = db.sessions.filter((row) => row.g !== gameId);
			db.checksums = db.checksums.filter((row) => row.gameId !== gameId);
			db.associations = db.associations.filter(
				(a) => a.parent !== gameId && a.child !== gameId,
			);
		});
	}

	async exportJson(): Promise<{ path: string; sessions: number }> {
		const db = await this.data();
		const name = `playtime-${toDateKey(new Date())}-${this.userId}.json`;
		const path = await backend.PlayTimeExport(name, JSON.stringify(db));

		return { path, sessions: db.sessions.length };
	}

	/** Merges an exported document into the current data, skipping sessions that already exist. */
	async importJson(raw: string): Promise<{ added: number }> {
		const incoming = normalizeDb(JSON.parse(raw));

		return this.mutate((db) => {
			const seen = new Set(db.sessions.map((row) => `${row.g}|${row.t}|${row.d}`));
			let added = 0;

			for (const row of incoming.sessions) {
				const key = `${row.g}|${row.t}|${row.d}`;

				if (!seen.has(key)) {
					db.sessions.push(row);
					seen.add(key);
					added += 1;
				}
			}

			for (const [id, game] of Object.entries(incoming.games)) {
				db.games[id] = db.games[id] ?? game;
			}

			for (const [id, status] of Object.entries(incoming.tracking)) {
				db.tracking[id] = db.tracking[id] ?? status;
			}

			for (const association of incoming.associations) {
				if (
					!db.associations.some((a) => a.child === association.child) &&
					!db.associations.some((a) => a.parent === association.child)
				) {
					db.associations.push(association);
				}
			}

			for (const row of incoming.checksums) {
				const exists = db.checksums.some(
					(item) =>
						item.gameId === row.gameId &&
						item.checksum === row.checksum &&
						item.algorithm === row.algorithm,
				);

				if (!exists) {
					db.checksums.push(row);
				}
			}

			db.sessions.sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : 0));

			return { added };
		});
	}
}

export const dataStore = new DataStore();
