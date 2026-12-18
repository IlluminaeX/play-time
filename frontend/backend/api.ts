import { BACK_END_API } from "../constants";
import {
	childrenOf,
	dailyStatisticsForPeriod,
	fetchPlaytimeInformation,
	gameName,
	getGame,
	hasDataBefore,
	perGameOverall,
	statisticsForPeriod,
} from "./engine";
import { isAlwaysHidden } from "./software";
import { dataStore } from "./store";
import { toLocalIso } from "./time";

/**
 * The Millennium replacement for SDH-PlayTime's `main.py`: the frontend keeps calling
 * `call(BACK_END_API.X, ...)` exactly as it did with Decky and the request lands here instead
 * of in Python. Request DTOs are snake_case and responses camelCase, like the Python layer.
 */

type Handler = (...args: any[]) => unknown | Promise<unknown>;

const MONDAY_BASED_WEEK_DAYS = 7;

function startOfPreviousWeek(now: Date): Date {
	const day = (now.getDay() + 6) % MONDAY_BASED_WEEK_DAYS; // 0 = Monday
	const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - day);

	monday.setDate(monday.getDate() - 7);

	return monday;
}

const handlers: Record<string, Handler> = {
	[BACK_END_API.SET_CURRENT_USER]: async (steamUserId: string) => {
		if (!steamUserId?.trim()) {
			return null;
		}

		await dataStore.setUser(steamUserId.trim());

		return null;
	},

	[BACK_END_API.GET_CURRENT_USER]: () => dataStore.currentUser,

	[BACK_END_API.ADD_TIME]: async (dto: AddTimeDTO) => {
		await dataStore.addTime(
			dto.started_at,
			dto.ended_at,
			dto.game_id,
			dto.game_name,
		);
	},

	[BACK_END_API.DAILY_STATISTICS_FOR_PERIOD]: async (
		dto: DailyStatisticsForPeriodDTO,
	) =>
		dailyStatisticsForPeriod(
			await dataStore.data(),
			dto.start_date,
			dto.end_date,
			dto.game_id ?? undefined,
		),

	[BACK_END_API.GET_STATISTICS_FOR_LAST_TWO_WEEKS]: async () => {
		const from = startOfPreviousWeek(new Date());
		const to = new Date(from);

		to.setDate(to.getDate() + 14);

		return statisticsForPeriod(
			await dataStore.data(),
			toLocalIso(from.getTime() / 1000),
			toLocalIso(to.getTime() / 1000),
		);
	},

	[BACK_END_API.FETCH_PLAYTIME_INFORMATION]: async () =>
		fetchPlaytimeInformation(await dataStore.data()),

	[BACK_END_API.PER_GAME_OVERALL_STATISTICS]: async () =>
		perGameOverall(await dataStore.data()),

	[BACK_END_API.PER_GAME_OVERALL_STATISTICS_SHORT]: async () =>
		perGameOverall(await dataStore.data()),

	[BACK_END_API.APPLY_MANUAL_TIME_CORRECTION]: async (
		games: ApplyManualTimeCorrectionDTO,
	) => {
		await dataStore.applyManualTime(games);
	},

	[BACK_END_API.GET_GAME]: async (gameId: string) =>
		getGame(await dataStore.data(), gameId),

	// SDH-PlayTime needed Python 3.11 for hashing, the Lua backend has no such requirement.
	[BACK_END_API.HAS_MIN_REQUIRED_PYTHON_VERSION]: () => true,

	[BACK_END_API.GET_FILE_SHA256]: async (path: string) => {
		const hash = await backend.PlayTimeHashFile(path);

		return hash || null;
	},

	[BACK_END_API.GET_GAMES_DICTIONARY]: async () => {
		const db = await dataStore.data();
		const children = new Set(db.associations.map((a) => a.child));

		return Object.keys(db.games)
			.filter((id) => !children.has(id) && !isAlwaysHidden(id))
			.map((id) => ({
				game: { id, name: gameName(db, id) },
				files: db.checksums
					.filter((row) => row.gameId === id)
					.map((row) => ({
						game: { id, name: gameName(db, id) },
						checksum: row.checksum,
						algorithm: row.algorithm,
						chunkSize: row.chunkSize,
						createdAt: row.createdAt,
						updatedAt: row.updatedAt,
					})),
			}));
	},

	[BACK_END_API.SAVE_GAME_CHECKSUM]: async (dto: AddGameChecksumDTO) => {
		await dataStore.saveChecksums([
			{
				gameId: dto.game_id,
				checksum: dto.checksum,
				algorithm: dto.algorithm,
				chunkSize: dto.chunk_size,
				createdAt: dto.created_at ? `${dto.created_at}` : undefined,
				updatedAt: dto.updated_at ? `${dto.updated_at}` : undefined,
			},
		]);
	},

	[BACK_END_API.SAVE_GAME_CHECKSUM_BULK]: async (dtos: AddGameChecksumDTO[]) => {
		await dataStore.saveChecksums(
			dtos.map((dto) => ({
				gameId: dto.game_id,
				checksum: dto.checksum,
				algorithm: dto.algorithm,
				chunkSize: dto.chunk_size,
				createdAt: dto.created_at ? `${dto.created_at}` : undefined,
				updatedAt: dto.updated_at ? `${dto.updated_at}` : undefined,
			})),
		);
	},

	[BACK_END_API.REMOVE_GAME_CHECKSUM]: async (dto: RemoveGameChecksumDTO) => {
		await dataStore.mutate((db) => {
			db.checksums = db.checksums.filter(
				(row) => !(row.gameId === dto.game_id && row.checksum === dto.checksum),
			);
		});
	},

	[BACK_END_API.REMOVE_ALL_GAME_CHECKSUM]: async (gameId: string) => {
		await dataStore.mutate((db) => {
			db.checksums = db.checksums.filter((row) => row.gameId !== gameId);
		});
	},

	[BACK_END_API.REMOVE_ALL_CHECKSUMS]: async () =>
		dataStore.mutate((db) => {
			const removed = db.checksums.length;

			db.checksums = [];

			return removed;
		}),

	[BACK_END_API.GET_GAMES_CHECKSUM]: async () => {
		const db = await dataStore.data();
		const children = new Set(db.associations.map((a) => a.child));

		return db.checksums
			.filter((row) => !children.has(row.gameId))
			.map((row) => ({
				game: { id: row.gameId, name: gameName(db, row.gameId) },
				checksum: row.checksum,
				algorithm: row.algorithm,
				chunkSize: row.chunkSize,
				createdAt: row.createdAt,
				updatedAt: row.updatedAt,
			}));
	},

	[BACK_END_API.LINK_GAME_TO_GAME_WITH_CHECKSUM]: async (
		childGameId: string,
		parentGameId: string,
	) => {
		await dataStore.linkGameToChecksumOf(childGameId, parentGameId);
	},

	// Decky exposed the Deck's home folder as the start of its file picker.
	[BACK_END_API.GET_DECKY_HOME]: async () => backend.PlayTimeGetDataDir(),

	[BACK_END_API.HAS_DATA_BEFORE]: async (dto: HasDataBeforeDTO) =>
		hasDataBefore(await dataStore.data(), dto.date, dto.game_id),

	[BACK_END_API.GET_ALL_TRACKING_CONFIGS]: async () => {
		const db = await dataStore.data();

		return Object.entries(db.tracking).map(([gameId, status]) => ({
			gameId,
			gameName: gameName(db, gameId),
			status,
		}));
	},

	[BACK_END_API.SET_GAME_TRACKING_STATUS]: async (dto: {
		game_id: string;
		status: string;
	}) => {
		await dataStore.setTrackingStatus(dto.game_id, dto.status as "default");

		return true;
	},

	[BACK_END_API.REMOVE_GAME_TRACKING_STATUS]: async (gameId: string) => {
		await dataStore.setTrackingStatus(gameId, "default");

		return true;
	},

	[BACK_END_API.GET_GAME_TRACKING_STATUS]: async (gameId: string) =>
		(await dataStore.data()).tracking[gameId] ?? "default",

	[BACK_END_API.CREATE_GAME_ASSOCIATION]: async (dto: {
		parent_game_id?: string;
		child_game_id?: string;
	}) => {
		if (!dto.parent_game_id || !dto.child_game_id) {
			return {
				success: false,
				error: {
					code: "MISSING_PARAMS",
					message: "parent_game_id and child_game_id are required",
				},
			};
		}

		const error = await dataStore.createAssociation(
			dto.parent_game_id,
			dto.child_game_id,
		);

		return error ? { success: false, error } : { success: true };
	},

	[BACK_END_API.REMOVE_GAME_ASSOCIATION]: async (childGameId: string) => {
		const error = await dataStore.removeAssociation(childGameId);

		return error ? { success: false, error } : { success: true };
	},

	[BACK_END_API.GET_ALL_GAME_ASSOCIATIONS]: async () => {
		const db = await dataStore.data();

		return db.associations.map((a) => ({
			parentGameId: a.parent,
			parentGameName: db.games[a.parent]?.name ?? "[Unknown]",
			childGameId: a.child,
			childGameName: db.games[a.child]?.name ?? "[Unknown]",
			createdAt: a.createdAt,
		}));
	},

	[BACK_END_API.GET_GAME_ASSOCIATION]: async (gameId: string) => {
		const db = await dataStore.data();
		const asChild = db.associations.find((a) => a.child === gameId);

		if (asChild) {
			return {
				role: "child",
				parentGameId: asChild.parent,
				parentGameName: db.games[asChild.parent]?.name ?? "[Unknown]",
			};
		}

		const children = childrenOf(db, gameId);

		if (children.length > 0) {
			return {
				role: "parent",
				children: children.map((id) => ({
					gameId: id,
					gameName: db.games[id]?.name ?? "[Unknown]",
				})),
			};
		}

		return null;
	},

	[BACK_END_API.CAN_GAME_BE_PARENT]: async (gameId: string) =>
		!(await dataStore.data()).associations.some((a) => a.child === gameId),

	[BACK_END_API.CAN_GAME_BE_CHILD]: async (gameId: string) => {
		const { associations } = await dataStore.data();

		return !associations.some((a) => a.child === gameId || a.parent === gameId);
	},
};

export async function dispatch(name: string, args: unknown[]): Promise<unknown> {
	const handler = handlers[name];

	if (!handler) {
		throw new Error(`[PlayTime] Unknown backend call '${name}'`);
	}

	return handler(...args);
}

