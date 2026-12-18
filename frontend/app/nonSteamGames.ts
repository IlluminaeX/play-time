import { APP_TYPE } from "../constants";
import { unplayedGames } from "../backend/engine";
import { dataStore } from "../backend/store";

/**
 * Adds the non-Steam games in the library that have no recorded time yet. Steam reports no playtime
 * for most of them, so they would otherwise only appear after their first tracked session.
 */
export async function withNonSteamGames(
	list: GamePlaytimeDetails[],
): Promise<GamePlaytimeDetails[]> {
	const shortcuts = appStore.allApps
		.filter((app) => app.app_type === APP_TYPE.THIRD_PARTY && app.display_name)
		.map((app) => ({ id: `${app.appid}`, name: app.display_name }));

	// Known by name, so opening one or changing its tracking status works before it was played.
	await dataStore.registerGames(shortcuts);

	return [...list, ...unplayedGames(await dataStore.data(), shortcuts)];
}
