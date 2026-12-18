import { findResizablePopup } from "../popup/PlayTimeWindow";
import { Router } from "../shim/decky-ui";
import logger from "../utils/logger";
import type { Mountable } from "./system";

/** Steam is still loading its stores for a while after Millennium starts the plugin. */
const CHECK_DELAY_MS = 25_000;

export interface CompatibilityCheck {
	/** What was looked at. */
	name: string;
	/** What stops working when it is missing. */
	impact: string;
	ok: boolean;
}

const attempt = (probe: () => unknown): boolean => {
	try {
		return Boolean(probe());
	} catch {
		return false;
	}
};

/**
 * Looks at every part of Steam that PlayTime leans on. Steam updates now and then rename or remove
 * things; this names the one that went missing instead of leaving a silently broken plugin.
 */
export function runCompatibilityChecks(): CompatibilityCheck[] {
	const bigPicture = !!Router.WindowStore?.GamepadUIMainWindowInstance;
	const doc = (
		Router as unknown as {
			WindowStore?: { SteamUIWindows?: Array<{ BrowserWindow?: Window }> };
		}
	).WindowStore?.SteamUIWindows?.[0]?.BrowserWindow?.document;

	const checks: Array<[string, string, () => unknown]> = [
		["Steam's list of running games", "playtime can not be tracked", () => Array.isArray(SteamUIStore?.RunningApps)],
		["Steam's game library", "game names, types and Steam's own playtime", () => appStore.allApps.length > 0],
		["Looking a game up by id", "game names and software filtering", () => typeof appStore.GetAppOverviewByGameID === "function"],
		["The logged in account", "per-account data", () => App?.m_CurrentUser?.strSteamID],
		["Game start/stop notifications", "games are only noticed on the 3 second check", () => typeof SteamClient.GameSessions.RegisterForAppLifetimeNotifications === "function"],
		["Steam's popout window", "the PlayTime window can not open", () => findResizablePopup()],
		["Game page playtime patch", "non-Steam games show Steam's own playtime", () => typeof appStore.m_mapApps?.set === "function"],
	];

	if (bigPicture) {
		checks.push([
			"Big Picture's JSX factory",
			"no PlayTime tab in the quick access menu",
			() => typeof (window as unknown as { SP_JSX_FACTORY?: { jsx?: unknown } }).SP_JSX_FACTORY?.jsx === "function",
		]);
	} else {
		checks.push([
			"The top bar button",
			"PlayTime opens from the floating button only",
			() => doc?.getElementById("playtime-nav-button"),
		]);
	}

	return checks.map(([name, impact, probe]) => ({ name, impact, ok: attempt(probe) }));
}

/** Writes one line saying whether everything PlayTime needs from Steam is still there. */
export class CompatibilityCheckup implements Mountable {
	private timer: ReturnType<typeof setTimeout> | undefined;

	public mount() {
		this.timer = setTimeout(() => {
			const checks = runCompatibilityChecks();
			const broken = checks.filter((check) => !check.ok);

			if (broken.length === 0) {
				logger.info(`Steam compatibility: all ${checks.length} checks passed`);

				return;
			}

			logger.error(
				`Steam compatibility: ${broken.length} of ${checks.length} checks failed. ` +
					broken.map((check) => `${check.name} (${check.impact})`).join("; "),
			);
		}, CHECK_DELAY_MS);
	}

	public unMount() {
		clearTimeout(this.timer);
		this.timer = undefined;
	}
}
