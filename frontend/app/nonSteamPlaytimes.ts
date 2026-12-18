import { APP_TYPE } from "../constants";
import { dataStore } from "../backend/store";
import type { ExternalSession } from "../backend/store";
import { $toggleUpdateInListeningComponents } from "../stores/ui";
import logger from "../utils/logger";
import type { SessionPlayTime } from "./SessionPlayTime";
import type { EventBus, Mountable } from "./system";

const SYNC_INTERVAL_MS = 10_000;

/**
 * Follows the Non-Steam Playtimes plugin: its dated sessions become PlayTime history, and a total
 * set with its "Playtime" button in a game's properties becomes PlayTime's total too. That plugin
 * knows games by name, so a shortcut that was renamed since it was played can not be matched.
 */
export class NonSteamPlaytimesSync implements Mountable {
	private timer: ReturnType<typeof setInterval> | undefined;
	private running = false;

	constructor(
		private readonly eventBus: EventBus,
		private readonly sessionPlayTime: SessionPlayTime,
	) {}

	private async sync() {
		const raw = await backend.PlayTimeReadNonSteamPlaytimes();

		if (!raw) {
			return;
		}

		const sessionsByName = new Map(
			Object.entries(JSON.parse(raw) as Record<string, ExternalSession[]>).map(
				([name, sessions]) => [name.trim().toLowerCase(), sessions],
			),
		);
		const entries = appStore.allApps
			.filter((app) => app.app_type === APP_TYPE.THIRD_PARTY && app.display_name)
			.flatMap((app) => {
				const sessions = sessionsByName.get(app.display_name.trim().toLowerCase());

				return Array.isArray(sessions)
					? [{ id: `${app.appid}`, name: app.display_name, sessions }]
					: [];
			});
		const running = new Set(
			this.sessionPlayTime.getActiveIntervals().map((interval) => interval.id),
		);

		if (await dataStore.syncExternalPlaytime(entries, running)) {
			this.eventBus.emit({ type: "TimeManuallyAdjusted" });
			$toggleUpdateInListeningComponents.set(
				!$toggleUpdateInListeningComponents.get(),
			);
		}
	}

	private tick = () => {
		if (this.running) {
			return;
		}

		this.running = true;
		this.sync()
			.catch((error) => logger.error("Unable to read Non-Steam Playtimes", error))
			.finally(() => {
				this.running = false;
			});
	};

	public mount() {
		this.tick();
		this.timer = setInterval(this.tick, SYNC_INTERVAL_MS);
	}

	public unMount() {
		clearInterval(this.timer);
		this.timer = undefined;
	}
}
