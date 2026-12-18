import { APP_TYPE } from "../constants";
import { dataStore } from "../backend/store";
import { $toggleUpdateInListeningComponents } from "../stores/ui";
import logger from "../utils/logger";
import type { SessionPlayTime } from "./SessionPlayTime";
import type { EventBus, Mountable } from "./system";

const CHECK_INTERVAL_MS = 5000;
/** What Steam reports as the user's id until someone has logged in (account 0). */
const NO_ACCOUNT_STEAM_ID = "76561197960265728";

/**
 * Brings PlayTime's totals up to the lifetime playtime Steam reports, once for each account every
 * time the plugin loads: Millennium has no separate "enabled" event, it loads the plugin when it is
 * enabled and on every Steam start. This covers games played before the plugin was installed or
 * while it was off. Non-Steam games come from NonSteamPlaytimesSync instead, Steam has no playtime
 * of its own for them.
 */
export class SteamPlaytimeImport implements Mountable {
	private timer: ReturnType<typeof setInterval> | undefined;
	private importedFor = "";
	private lastAppCount = 0;

	constructor(
		private readonly eventBus: EventBus,
		private readonly sessionPlayTime: SessionPlayTime,
	) {}

	private async import() {
		const games = appStore.allApps
			.filter((app) => app.app_type !== APP_TYPE.THIRD_PARTY)
			.map((app) => ({
				game: { id: `${app.appid}`, name: app.display_name },
				time: Math.round(Number(app.minutes_playtime_forever) * 60),
			}))
			.filter((entry) => Number.isFinite(entry.time));
		const running = new Set(
			this.sessionPlayTime.getActiveIntervals().map((interval) => interval.id),
		);
		const count = await dataStore.importSteamTotals(games, running);

		logger.info(`Steam playtime: checked ${games.length} apps, raised ${count}`);

		if (count > 0) {
			this.eventBus.emit({ type: "TimeManuallyAdjusted" });
			$toggleUpdateInListeningComponents.set(
				!$toggleUpdateInListeningComponents.get(),
			);
		}
	}

	private check = () => {
		const steamId = App?.m_CurrentUser?.strSteamID;

		// The data must be this account's before anything is written to it.
		if (
			!steamId ||
			steamId === NO_ACCOUNT_STEAM_ID ||
			steamId === this.importedFor ||
			dataStore.currentUser !== steamId
		) {
			return;
		}

		// Steam fills its app list in batches after startup, so wait until it stops growing.
		const appCount = appStore.allApps.length;
		const isLoaded = appCount > 0 && appCount === this.lastAppCount;

		this.lastAppCount = appCount;

		if (!isLoaded) {
			return;
		}

		this.importedFor = steamId;
		this.import().catch((error) => {
			logger.error("Unable to import Steam playtime", error);
		});
	};

	public mount() {
		this.timer = setInterval(this.check, CHECK_INTERVAL_MS);
	}

	public unMount() {
		clearInterval(this.timer);
		this.timer = undefined;
	}
}
