import logger from "../utils/logger";
import { SteamSleepEventsMiddleware } from "./middlewares/SteamSleepEventsMiddleware";
import type { Clock, EventBus, Mountable } from "./system";

export { SteamEventMiddleware };

/** How often the running apps are compared, lifetime notifications trigger an extra check. */
const POLL_INTERVAL_MS = 3000;

/**
 * If two checks are further apart than this the machine was asleep (or the UI was frozen), so
 * the time in between must not count as played.
 */
const SLEEP_GAP_MS = 20_000;

type RunningApp = { appid: number | string; display_name?: string };

function readRunningApps(): Map<string, Game> {
	const apps: RunningApp[] =
		(window as unknown as { SteamUIStore?: { RunningApps?: RunningApp[] } })
			.SteamUIStore?.RunningApps ?? [];
	const result = new Map<string, Game>();

	for (const app of apps) {
		if (!app?.appid || !app?.display_name) {
			continue;
		}

		const id = `${app.appid}`;

		result.set(id, { id, name: app.display_name });
	}

	return result;
}

/**
 * Turns what Steam reports into PlayTime events. Decky observed a MobX value; Millennium runs in
 * the desktop client as well, so this compares Steam's running apps on a short timer instead
 * (shortcuts report an app id of 0 in lifetime notifications, so those can not be used alone).
 */
class SteamEventMiddleware implements Mountable {
	private clock: Clock;
	private eventBus: EventBus;
	private sleepEventsMiddleware: SteamSleepEventsMiddleware;

	private activeHooks: Array<Unregisterable> = [];
	private timer: ReturnType<typeof setInterval> | undefined;
	private lastCheckAt = 0;
	private known = new Map<string, Game>();

	constructor(eventBus: EventBus, clock: Clock) {
		this.eventBus = eventBus;
		this.clock = clock;
		this.sleepEventsMiddleware = new SteamSleepEventsMiddleware(
			eventBus,
			clock,
		);
	}

	public mount() {
		// Only Steam Deck builds have these; the polling below covers everything else.
		try {
			this.sleepEventsMiddleware.mount();
		} catch (error) {
			logger.debug("Steam sleep events are not available", error);
		}

		this.known = readRunningApps();
		this.lastCheckAt = this.clock.getTimeMs();

		for (const game of this.known.values()) {
			this.eventBus.emit({
				type: "GameWasRunningBefore",
				createdAt: this.clock.getTimeMs(),
				game,
			});
		}

		try {
			this.activeHooks.push(
				SteamClient.User.RegisterForLoginStateChange((username: string) => {
					if (username) {
						this.eventBus.emit({
							type: "UserLoggedIn",
							createdAt: this.clock.getTimeMs(),
							username,
							steamId: App?.m_CurrentUser?.strSteamID ?? "",
						});

						return;
					}

					this.eventBus.emit({
						type: "UserLoggedOut",
						createdAt: this.clock.getTimeMs(),
					});
				}),
			);
		} catch (error) {
			logger.error("Unable to listen for login changes", error);
		}

		try {
			this.activeHooks.push(
				SteamClient.GameSessions.RegisterForAppLifetimeNotifications(() => {
					// Steam updates its running apps right after the notification.
					setTimeout(() => this.check(), 250);
				}),
			);
		} catch (error) {
			logger.error("Unable to listen for app lifetime notifications", error);
		}

		this.timer = setInterval(() => this.check(), POLL_INTERVAL_MS);
	}

	private check() {
		const now = this.clock.getTimeMs();
		const current = readRunningApps();
		const sleptThroughGap = now - this.lastCheckAt > SLEEP_GAP_MS;
		const previousCheckAt = this.lastCheckAt;

		this.lastCheckAt = now;

		if (sleptThroughGap) {
			// Everything that was running stopped counting when the last check happened.
			this.eventBus.emit({
				type: "Suspended",
				createdAt: previousCheckAt,
				game: null,
			});

			for (const [id, game] of current) {
				if (this.known.has(id)) {
					this.eventBus.emit({
						type: "ResumeFromSuspend",
						createdAt: now,
						game,
					});
				}
			}
		}

		for (const [id, game] of current) {
			if (!this.known.has(id)) {
				this.eventBus.emit({ type: "GameStarted", createdAt: now, game });
			}
		}

		for (const [id, game] of this.known) {
			if (!current.has(id) && !sleptThroughGap) {
				this.eventBus.emit({ type: "GameStopped", createdAt: now, game });
			}
		}

		this.known = current;
	}

	public async unMount() {
		if (this.timer !== undefined) {
			clearInterval(this.timer);
			this.timer = undefined;
		}

		for (const it of this.activeHooks.splice(0)) {
			try {
				it.unregister();
			} catch (error) {
				logger.error("Failed to unregister Steam hook", error);
			}
		}

		this.sleepEventsMiddleware.unMount();
	}
}
