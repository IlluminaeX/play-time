import type { DbFile, SessionRow } from "./types";
import { isAlwaysHidden, isSoftware } from "./software";
import { dateRange } from "./time";

/**
 * Read-only queries over a `DbFile`. These are the TypeScript equivalents of the SQL in the
 * original `dao.py` plus the merging rules from `statistics.py` (checksum aliases, parent/child
 * associations, tracking visibility).
 */

export type PlaytimeInformation = {
	gameId: string;
	gameName: string;
	totalTime: number;
	lastPlayedDate: string;
	aliasesId?: string;
};

const isManual = (row: SessionRow) => row.m !== undefined;

/** Smallest checksum per game, the same pick the SQL made with `MIN(checksum)`. */
export function checksumByGame(db: DbFile): Map<string, string> {
	const result = new Map<string, string>();

	for (const row of db.checksums) {
		const current = result.get(row.gameId);

		if (current === undefined || row.checksum < current) {
			result.set(row.gameId, row.checksum);
		}
	}

	return result;
}

export function gameName(db: DbFile, gameId: string): string {
	return db.games[gameId]?.name ?? "[Unknown name]";
}

function associationMaps(db: DbFile) {
	const parentToChildren = new Map<string, string[]>();
	const childToParent = new Map<string, string>();

	for (const association of db.associations) {
		childToParent.set(association.child, association.parent);

		const children = parentToChildren.get(association.parent) ?? [];
		children.push(association.child);
		parentToChildren.set(association.parent, children);
	}

	return { parentToChildren, childToParent };
}

export function childrenOf(db: DbFile, parentId: string): string[] {
	return db.associations
		.filter((association) => association.parent === parentId)
		.map((association) => association.child);
}

/** Games that are shown in statistics (default and pause); hidden/ignored ones and software are not. */
export function isVisible(db: DbFile, gameId: string): boolean {
	const status = db.tracking[gameId];

	return (
		(status === undefined || status === "pause") &&
		!isSoftware(gameId) &&
		!isAlwaysHidden(gameId)
	);
}

function toSession(
	row: SessionRow,
	checksums: Map<string, string>,
): SessionInformation {
	return {
		date: row.t,
		duration: row.d,
		migrated: row.m ?? undefined,
		checksum: checksums.get(row.g),
	};
}

function newestSession(sessions: SessionInformation[]) {
	return sessions.reduce<SessionInformation | undefined>(
		(newest, session) =>
			newest === undefined || session.date > newest.date ? session : newest,
		undefined,
	);
}

function sortNewestFirst(sessions: SessionInformation[]) {
	return sessions.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

function mergeDetails(
	parent: GamePlaytimeDetails,
	children: GamePlaytimeDetails[],
): GamePlaytimeDetails {
	let totalTime = parent.totalTime;
	const sessions = [...parent.sessions];
	let lastSession = parent.lastSession;

	for (const child of children) {
		totalTime += child.totalTime;
		sessions.push(...child.sessions);

		if (
			child.lastSession !== undefined &&
			(lastSession === undefined || child.lastSession.date > lastSession.date)
		) {
			lastSession = child.lastSession;
		}
	}

	return {
		game: parent.game,
		totalTime,
		sessions: sortNewestFirst(sessions),
		lastSession,
	};
}

/** Games that share a checksum on the same day are shown as one game. */
function combineByChecksumPerDay(days: DayStatistics[]): DayStatistics[] {
	return days.map((day) => {
		const groups = new Map<string | undefined, GamePlaytimeDetails[]>();

		for (const game of day.games) {
			const checksum = game.sessions[0]?.checksum ?? undefined;
			const group = groups.get(checksum) ?? [];
			group.push(game);
			groups.set(checksum, group);
		}

		const games: GamePlaytimeDetails[] = [];

		for (const [checksum, group] of groups) {
			if (checksum === undefined || group.length === 1) {
				games.push(...group);
				continue;
			}

			const [representative, ...others] = group;
			games.push(mergeDetails(representative, others));
		}

		return {
			date: day.date,
			games,
			total: games.reduce((sum, game) => sum + game.totalTime, 0),
		};
	});
}

/** Child games are folded into their parent for the day (the parent is created if missing). */
function applyAssociationsToDays(
	db: DbFile,
	days: DayStatistics[],
): DayStatistics[] {
	const { parentToChildren, childToParent } = associationMaps(db);

	if (childToParent.size === 0) {
		return days;
	}

	return days.map((day) => {
		const byId = new Map(day.games.map((game) => [game.game.id, game]));
		const games: GamePlaytimeDetails[] = [];
		const handledParents = new Set<string>();

		for (const game of day.games) {
			const id = game.game.id;
			const parentId = childToParent.get(id);

			if (parentId !== undefined) {
				if (handledParents.has(parentId) || byId.has(parentId)) {
					continue;
				}

				handledParents.add(parentId);

				const children = (parentToChildren.get(parentId) ?? [])
					.map((childId) => byId.get(childId))
					.filter((child): child is GamePlaytimeDetails => child !== undefined);

				const synthetic: GamePlaytimeDetails = {
					game: { id: parentId, name: gameName(db, parentId) },
					totalTime: 0,
					sessions: [],
				};

				games.push(mergeDetails(synthetic, children));

				continue;
			}

			if (parentToChildren.has(id)) {
				handledParents.add(id);

				const children = (parentToChildren.get(id) ?? [])
					.map((childId) => byId.get(childId))
					.filter((child): child is GamePlaytimeDetails => child !== undefined);

				games.push(mergeDetails(game, children));

				continue;
			}

			games.push(game);
		}

		return {
			date: day.date,
			games,
			total: games.reduce((sum, game) => sum + game.totalTime, 0),
		};
	});
}

/** Every game that counts as "the same game" as `gameId` (itself, checksum siblings). */
function checksumSiblings(db: DbFile, gameId: string): Set<string> {
	const result = new Set<string>([gameId]);
	const mine = new Set(
		db.checksums
			.filter((row) => row.gameId === gameId)
			.map((row) => `${row.algorithm}:${row.checksum}`),
	);

	if (mine.size === 0) {
		return result;
	}

	for (const row of db.checksums) {
		if (mine.has(`${row.algorithm}:${row.checksum}`)) {
			result.add(row.gameId);
		}
	}

	return result;
}

export function dailyStatisticsForPeriod(
	db: DbFile,
	startDate: string,
	endDate: string,
	gameId?: string,
): PagedDayStatistics {
	const checksums = checksumByGame(db);

	let allowed: Set<string> | null = null;

	if (gameId) {
		const children = childrenOf(db, gameId);

		if (children.length > 0) {
			allowed = new Set([gameId, ...children]);
		} else {
			allowed = checksumSiblings(db, gameId);
		}
	}

	const perDay = new Map<string, Map<string, SessionRow[]>>();
	const lastByGame = new Map<string, SessionRow>();
	let hasPrev = false;
	let hasNext = false;

	for (const row of db.sessions) {
		if (isManual(row)) {
			continue;
		}

		if (allowed !== null && !allowed.has(row.g)) {
			continue;
		}

		if (allowed === null && !isVisible(db, row.g)) {
			continue;
		}

		const day = row.t.slice(0, 10);
		const last = lastByGame.get(row.g);

		if (last === undefined || row.t > last.t) {
			lastByGame.set(row.g, row);
		}

		if (day < startDate) {
			hasPrev = true;
			continue;
		}

		if (day > endDate) {
			hasNext = true;
			continue;
		}

		const games = perDay.get(day) ?? new Map<string, SessionRow[]>();
		const rows = games.get(row.g) ?? [];
		rows.push(row);
		games.set(row.g, rows);
		perDay.set(day, games);
	}

	const days: DayStatistics[] = dateRange(startDate, endDate).map((date) => {
		const games: GamePlaytimeDetails[] = [];

		for (const [id, rows] of perDay.get(date) ?? []) {
			const last = lastByGame.get(id);

			games.push({
				game: { id, name: gameName(db, id) },
				totalTime: rows.reduce((sum, row) => sum + row.d, 0),
				sessions: rows.map((row) => toSession(row, checksums)),
				lastSession: last ? toSession(last, checksums) : undefined,
			});
		}

		return {
			date,
			games,
			total: games.reduce((sum, game) => sum + game.totalTime, 0),
		};
	});

	return {
		data: applyAssociationsToDays(db, combineByChecksumPerDay(days)),
		hasPrev,
		hasNext,
	};
}

export function hasDataBefore(
	db: DbFile,
	date: string,
	gameId?: string,
): boolean {
	const allowed = gameId
		? new Set([...checksumSiblings(db, gameId), ...childrenOf(db, gameId)])
		: null;

	return db.sessions.some(
		(row) =>
			!isManual(row) &&
			row.t.slice(0, 10) < date &&
			(allowed === null || allowed.has(row.g)),
	);
}

/** Lifetime total per game, manual corrections included (the old `overall_time` table). */
function overallTimes(db: DbFile): Map<string, number> {
	const totals = new Map<string, number>();

	for (const row of db.sessions) {
		totals.set(row.g, (totals.get(row.g) ?? 0) + row.d);
	}

	return totals;
}

/** The given games that have no recorded time, hidden/ignored ones and association children excepted. */
export function unplayedGames(
	db: DbFile,
	games: Array<{ id: string; name: string }>,
): GamePlaytimeDetails[] {
	const played = new Set(db.sessions.map((row) => row.g));
	const { childToParent } = associationMaps(db);

	return games
		.filter(
			({ id }) =>
				!played.has(id) && !childToParent.has(id) && isVisible(db, id),
		)
		.map((game) => ({ game, totalTime: 0, sessions: [] }));
}

export function perGameOverall(db: DbFile): GamePlaytimeDetails[] {
	const totals = overallTimes(db);
	const checksums = checksumByGame(db);
	const { parentToChildren, childToParent } = associationMaps(db);

	const sessionsByGame = new Map<string, SessionInformation[]>();

	for (const row of db.sessions) {
		const list = sessionsByGame.get(row.g) ?? [];
		list.push(toSession(row, checksums));
		sessionsByGame.set(row.g, list);
	}

	// Games with the same checksum are one game, keyed by checksum (or their own id).
	const groups = new Map<string, string[]>();

	for (const id of totals.keys()) {
		const key = checksums.get(id) ?? id;
		const members = groups.get(key) ?? [];
		members.push(id);
		groups.set(key, members);
	}

	const byGameId = new Map<string, GamePlaytimeDetails>();

	for (const members of groups.values()) {
		const lead = members[0];

		if (!isVisible(db, lead)) {
			continue;
		}

		const sessions = members.flatMap((id) => sessionsByGame.get(id) ?? []);

		byGameId.set(lead, {
			game: { id: lead, name: gameName(db, lead) },
			totalTime: members.reduce((sum, id) => sum + (totals.get(id) ?? 0), 0),
			sessions,
			lastSession: newestSession(sessions.filter((s) => s.migrated === undefined)) ??
				newestSession(sessions),
		});
	}

	const result: GamePlaytimeDetails[] = [];

	for (const [id, details] of byGameId) {
		if (childToParent.has(id)) {
			continue;
		}

		const children = (parentToChildren.get(id) ?? [])
			.map((childId) => byGameId.get(childId))
			.filter((child): child is GamePlaytimeDetails => child !== undefined);

		result.push(children.length > 0 ? mergeDetails(details, children) : details);
	}

	return result;
}

/**
 * Connected components of games that share a file checksum, the leader being the smallest game
 * id of the component. Used by the "playtime information" queries.
 */
function checksumComponents(db: DbFile): Map<string, string> {
	const parent = new Map<string, string>();
	const find = (id: string): string => {
		let root = parent.get(id) ?? id;

		while (root !== (parent.get(root) ?? root)) {
			root = parent.get(root) ?? root;
		}

		parent.set(id, root);

		return root;
	};
	const union = (a: string, b: string) => {
		const rootA = find(a);
		const rootB = find(b);

		if (rootA === rootB) {
			return;
		}

		// The smaller id always becomes the root so it ends up as the leader.
		if (rootA < rootB) {
			parent.set(rootB, rootA);
		} else {
			parent.set(rootA, rootB);
		}
	};

	const firstByKey = new Map<string, string>();

	for (const row of db.checksums) {
		const key = `${row.algorithm}:${row.checksum}`;
		const first = firstByKey.get(key);

		if (first === undefined) {
			firstByKey.set(key, row.gameId);
		} else {
			union(first, row.gameId);
		}
	}

	const leaders = new Map<string, string>();

	for (const id of Object.keys(db.games)) {
		leaders.set(id, find(id));
	}

	return leaders;
}

function applyAssociationsToInformation(
	db: DbFile,
	list: PlaytimeInformation[],
): PlaytimeInformation[] {
	const { parentToChildren, childToParent } = associationMaps(db);

	if (childToParent.size === 0) {
		return list;
	}

	const byId = new Map(list.map((info) => [info.gameId, info]));
	const result: PlaytimeInformation[] = [];

	for (const info of list) {
		if (childToParent.has(info.gameId)) {
			continue;
		}

		const children = (parentToChildren.get(info.gameId) ?? [])
			.map((childId) => byId.get(childId))
			.filter((child): child is PlaytimeInformation => child !== undefined);

		if (children.length === 0) {
			result.push(info);
			continue;
		}

		const aliases = new Set(info.aliasesId ? info.aliasesId.split(",") : []);
		let lastPlayedDate = info.lastPlayedDate;
		let totalTime = info.totalTime;

		for (const child of children) {
			totalTime += child.totalTime;
			aliases.add(child.gameId);

			if (child.lastPlayedDate > lastPlayedDate) {
				lastPlayedDate = child.lastPlayedDate;
			}
		}

		result.push({
			...info,
			totalTime,
			lastPlayedDate,
			aliasesId: [...aliases].join(","),
		});
	}

	return result;
}

/**
 * Per-game totals in `[from, to)` (or lifetime when no range is given), grouped by checksum
 * component and newest-played first.
 */
function playtimeInformation(
	db: DbFile,
	range?: { from: string; to: string },
): PlaytimeInformation[] {
	const leaders = checksumComponents(db);
	const groups = new Map<
		string,
		{ total: number; last: string; members: Set<string> }
	>();

	const perGame = new Map<string, { total: number; last: string }>();

	for (const row of db.sessions) {
		const entry = perGame.get(row.g) ?? { total: 0, last: "" };

		if (range === undefined || (row.t >= range.from && row.t < range.to)) {
			entry.total += row.d;
		}

		if (row.t > entry.last) {
			entry.last = row.t;
		}

		perGame.set(row.g, entry);
	}

	for (const [id, entry] of perGame) {
		const leader = leaders.get(id) ?? id;
		const group = groups.get(leader) ?? {
			total: 0,
			last: "",
			members: new Set<string>(),
		};

		group.total += entry.total;
		group.members.add(id);

		if (entry.last > group.last) {
			group.last = entry.last;
		}

		groups.set(leader, group);
	}

	const list: PlaytimeInformation[] = [];

	for (const [leader, group] of groups) {
		if (range !== undefined && group.total <= 0) {
			continue;
		}

		const aliases = [...group.members].filter((id) => id !== leader);

		list.push({
			gameId: leader,
			gameName: gameName(db, leader),
			totalTime: group.total,
			lastPlayedDate: group.last,
			aliasesId: aliases.length > 0 ? aliases.join(",") : undefined,
		});
	}

	list.sort((a, b) =>
		a.lastPlayedDate === b.lastPlayedDate
			? b.gameId.localeCompare(a.gameId)
			: b.lastPlayedDate.localeCompare(a.lastPlayedDate),
	);

	return list;
}

function toReports(
	db: DbFile,
	list: PlaytimeInformation[],
): GamePlaytimeReport[] {
	return applyAssociationsToInformation(db, list)
		.filter((info) => isVisible(db, info.gameId))
		.map((info) => ({
			game: { id: info.gameId, name: info.gameName },
			totalTime: info.totalTime,
			lastPlayedDate: info.lastPlayedDate,
			aliasesId: info.aliasesId,
		}));
}

export function fetchPlaytimeInformation(db: DbFile): GamePlaytimeReport[] {
	return toReports(db, playtimeInformation(db));
}

/** This week and the one before it, `from`/`to` being local `YYYY-MM-DDTHH:mm:ss` bounds. */
export function statisticsForPeriod(
	db: DbFile,
	from: string,
	to: string,
): GamePlaytimeReport[] {
	return toReports(db, playtimeInformation(db, { from, to }));
}

export function getGame(
	db: DbFile,
	gameId: string,
): GamePlaytimeSummary | null {
	if (db.games[gameId] === undefined) {
		return null;
	}

	const totals = overallTimes(db);
	let totalTime = totals.get(gameId) ?? 0;

	for (const childId of childrenOf(db, gameId)) {
		totalTime += totals.get(childId) ?? 0;
	}

	return { game: { id: gameId, name: gameName(db, gameId) }, totalTime };
}
