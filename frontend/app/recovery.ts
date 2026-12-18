import { dataStore } from "../backend/store";
import logger from "../utils/logger";
import type { SessionPlayTime } from "./SessionPlayTime";
import type { Mountable } from "./system";

const HEARTBEAT_INTERVAL_MS = 30_000;
const MIN_RECOVERED_SECONDS = 5;

/**
 * Steam (and with it this plugin) can be killed without a chance to commit the running
 * interval. While games run, their start time is written to disk every 30 seconds; on the next
 * start whatever was running is committed up to the last heartbeat.
 */
export class SessionRecovery implements Mountable {
	private sessionPlayTime: SessionPlayTime;
	private timer: ReturnType<typeof setInterval> | undefined;
	private lastBeatWasEmpty = true;

	constructor(sessionPlayTime: SessionPlayTime) {
		this.sessionPlayTime = sessionPlayTime;
	}

	public mount() {
		void this.recover().finally(() => {
			this.timer = setInterval(() => void this.beat(), HEARTBEAT_INTERVAL_MS);
		});
	}

	private async recover() {
		try {
			const { active } = await dataStore.data();

			for (const [id, row] of Object.entries(active)) {
				const seconds = row.lastSeen / 1000 - row.startedAt / 1000;

				if (seconds < MIN_RECOVERED_SECONDS) {
					continue;
				}

				logger.info(`Recovering interrupted session of ${row.name} (${seconds}s)`);
				await dataStore.addTime(row.startedAt / 1000, row.lastSeen / 1000, id, row.name);
			}

			await dataStore.heartbeat([], Date.now());
		} catch (error) {
			logger.error("Unable to recover interrupted sessions", error);
		}
	}

	private async beat() {
		const running = this.sessionPlayTime.getActiveIntervals();

		// Nothing running and nothing to clear: avoid rewriting the file every 30 seconds.
		if (running.length === 0 && this.lastBeatWasEmpty) {
			return;
		}

		this.lastBeatWasEmpty = running.length === 0;

		try {
			await dataStore.heartbeat(running, Date.now());
		} catch (error) {
			logger.error("Unable to write heartbeat", error);
		}
	}

	public unMount() {
		if (this.timer !== undefined) {
			clearInterval(this.timer);
			this.timer = undefined;
		}
	}
}
