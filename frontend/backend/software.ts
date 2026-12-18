/**
 * Steam's app types that are programs rather than games: applications, tools (servers, SDKs),
 * drivers, configs, hardware, videos, plugins and soundtracks.
 */
const SOFTWARE_APP_TYPES = new Set([2, 4, 128, 256, 512, 2048, 4096, 8192]);

/** Never shown, whatever the settings say: Spacewar, Steam's example app. Its time is still kept. */
const ALWAYS_HIDDEN_APPS = new Set(["480"]);

export function isAlwaysHidden(gameId: string): boolean {
	return ALWAYS_HIDDEN_APPS.has(gameId);
}

let appTypeOf: ((gameId: string) => number | undefined) | undefined;
let hideSoftware = true;

/** Where the app type of a game comes from (Steam's app store), unset in tests. */
export function setAppTypeLookup(lookup: typeof appTypeOf) {
	appTypeOf = lookup;
}

export function setHideSoftware(hide: boolean) {
	hideSoftware = hide;
}

export function isSoftware(gameId: string): boolean {
	if (!hideSoftware || !appTypeOf) {
		return false;
	}

	const type = appTypeOf(gameId);

	return type !== undefined && SOFTWARE_APP_TYPES.has(type);
}
