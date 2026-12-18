/**
 * On-disk data model. SDH-PlayTime kept this in SQLite (play_time, overall_time, game_dict,
 * game_file_checksum, game_tracking_status, game_association); Millennium plugins can not load
 * SQLite, so the same information lives in one JSON document per Steam user.
 */

export type StoredTrackingStatus = "pause" | "hidden" | "ignore";

/** One tracked interval. `t` is the local start time (`YYYY-MM-DDTHH:mm:ss`), `d` is seconds. */
export interface SessionRow {
	g: string;
	t: string;
	d: number;
	/** Set for rows that were not played (manual corrections, imports). */
	m?: string;
}

export interface ChecksumRow {
	gameId: string;
	checksum: string;
	algorithm: string;
	chunkSize: number;
	createdAt?: string;
	updatedAt?: string;
}

export interface AssociationRow {
	parent: string;
	child: string;
	createdAt: string;
}

/** A game that was running when the plugin last wrote its heartbeat. */
export interface ActiveRow {
	name: string;
	startedAt: number;
	lastSeen: number;
}

/** `total` is that plugin's total in seconds, `lastEnd` the end of its newest session seen. */
export interface ExternalRow {
	total: number;
	lastEnd: number;
}

export interface DbFile {
	version: 1;
	games: Record<string, { name: string }>;
	sessions: SessionRow[];
	tracking: Record<string, StoredTrackingStatus>;
	associations: AssociationRow[];
	checksums: ChecksumRow[];
	active: Record<string, ActiveRow>;
	/** What another plugin's data looked like at the last sync, by game id. */
	external: Record<string, ExternalRow>;
}

export function emptyDb(): DbFile {
	return {
		version: 1,
		games: {},
		sessions: [],
		tracking: {},
		associations: [],
		checksums: [],
		active: {},
		external: {},
	};
}

/** Fills in anything missing from a document written by an older/newer build or hand edited. */
export function normalizeDb(value: unknown): DbFile {
	const base = emptyDb();

	if (typeof value !== "object" || value === null) {
		return base;
	}

	const raw = value as Partial<DbFile>;

	return {
		version: 1,
		games: raw.games && typeof raw.games === "object" ? raw.games : base.games,
		sessions: Array.isArray(raw.sessions) ? raw.sessions : base.sessions,
		tracking:
			raw.tracking && typeof raw.tracking === "object"
				? raw.tracking
				: base.tracking,
		associations: Array.isArray(raw.associations)
			? raw.associations
			: base.associations,
		checksums: Array.isArray(raw.checksums) ? raw.checksums : base.checksums,
		active:
			raw.active && typeof raw.active === "object" ? raw.active : base.active,
		external:
			raw.external && typeof raw.external === "object"
				? raw.external
				: base.external,
	};
}
