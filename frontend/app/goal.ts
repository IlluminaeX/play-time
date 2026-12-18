import { toDateKey } from "../backend/time";
import logger from "../utils/logger";
import { dataStore } from "../backend/store";
import type { Settings } from "./settings";
import type { EventBus, Mountable } from "./system";

/**
 * Optional daily playtime goal: once the time played today reaches the configured number of
 * minutes, a notification is shown (once per day).
 */
export class DailyGoal implements Mountable {
	private notifiedOn = "";

	constructor(
		private readonly eventBus: EventBus,
		private readonly settings: Settings,
	) {
		eventBus.addSubscriber(async (event) => {
			if (event.type !== "CommitInterval") {
				return;
			}

			try {
				await this.check();
			} catch (error) {
				logger.error("Unable to check the daily goal", error);
			}
		});
	}

	private async check() {
		const { dailyGoalMinutes } = await this.settings.get();
		const today = toDateKey(new Date());

		if (dailyGoalMinutes <= 0 || this.notifiedOn === today) {
			return;
		}

		const db = await dataStore.data();
		const seconds = db.sessions
			.filter((row) => row.m === undefined && row.t.startsWith(today))
			.reduce((sum, row) => sum + row.d, 0);

		if (seconds < dailyGoalMinutes * 60) {
			return;
		}

		this.notifiedOn = today;
		this.eventBus.emit({
			type: "DailyGoalReached",
			playTimeSeconds: seconds,
			goalMinutes: dailyGoalMinutes,
		});
	}

	public mount() {}

	public unMount() {}
}
