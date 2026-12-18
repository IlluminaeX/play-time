import { routerHook, toaster } from "./shim/decky-api";
import { definePlugin, staticClasses, useParams } from "./shim/decky-ui";
import { patchAppPage } from "./steam/ui/routePatches";
import { SteamPlayTimePatches } from "./steam/ui/steamPlayTimePatches";
import { getDurationInHours } from "./utils/formatters";
import { FaClock } from "react-icons/fa";
import { SessionPlayTime } from "./app/SessionPlayTime";
import { Backend } from "./app/backend";
import { UserStateManager } from "./app/userState";
import { SteamEventMiddleware } from "./app/middleware";
import { BreaksReminder } from "./app/notification";
import { Reports } from "./app/reports";
import { Settings } from "./app/settings";
import {
	type Clock,
	EventBus,
	MountManager,
	type Mountable,
	systemClock,
} from "./app/system";
import { TimeManipulation } from "./app/timeManipulation";
import { TrackingService } from "./app/tracking";
import { AssociationService } from "./app/association";
import {
	createCachedLastTwoWeeksPlayTimes,
	createCachedPlayTimes,
} from "./cachables";
import { LocatorProvider } from "./locator";
import { PluginSettings } from "./pages/settings/PluginSettings";
import { log, error } from "./utils/logger";
import { getNonSteamGamesChecksumFromDataBase } from "./app/games";
import { dataStore } from "./backend/store";
import { setAppTypeLookup } from "./backend/software";
import { SessionRecovery } from "./app/recovery";
import { DailyGoal } from "./app/goal";
import { DesktopNavButton } from "./app/desktopNav";
import { CompatibilityCheckup } from "./app/compat";
import { PlayTimePopup } from "./popup/PlayTimeWindow";
import { QuickAccessTab } from "./app/quickAccessTab";
import { NonSteamPlaytimesSync } from "./app/nonSteamPlaytimes";
import { SteamPlaytimeImport } from "./app/steamImport";
import { ROUTES } from "./routes";
import { isNil } from "es-toolkit";
import { unbindChecksumsLoadingStateListener } from "./stores/games";
import { unbindLastOpenedPageListener } from "./stores/ui";

export default definePlugin(async () => {
	log("PlayTime plugin loading...");

	// Load the right Steam user's data before anything asks for statistics.
	const startupSteamId = App?.m_CurrentUser?.strSteamID;

	if (startupSteamId) {
		await dataStore.setUser(startupSteamId).catch((err) => {
			error(`Failed to load data for user ${startupSteamId}: ${err}`);
		});
	}

	const clock = systemClock;
	const eventBus = new EventBus();
	const userStateManager = new UserStateManager(eventBus);
	const backend = new Backend(eventBus, userStateManager);
	const sessionPlayTime = new SessionPlayTime(eventBus);
	setAppTypeLookup((gameId) => {
		const overview = appStore.GetAppOverviewByGameID(gameId);

		return overview?.app_type;
	});
	const settings = new Settings();
	const reports = new Reports(backend);
	const timeMigration = new TimeManipulation(backend);
	const trackingService = new TrackingService();
	const associationService = new AssociationService();

	// Set current user at plugin startup if already logged in
	const steamId = App?.m_CurrentUser?.strSteamID;

	if (steamId) {
		log(`Setting current user at startup: ${steamId}`);

		userStateManager.setCurrentUser(steamId).catch((err) => {
			error(`Failed to set current user at startup: ${err}`);
		});
	}

	const mountManager = new MountManager(eventBus, clock);
	const mounts = createMountables(
		eventBus,
		clock,
		settings,
		reports,
		sessionPlayTime,
		trackingService,
		timeMigration,
		associationService,
	);

	for (const mount of mounts) {
		mountManager.addMount(mount);
	}

	mountManager.mount();

	return {
		title: <div className={staticClasses.Title}>PlayTime</div>,
		content: (
			<LocatorProvider
				sessionPlayTime={sessionPlayTime}
				settings={settings}
				reports={reports}
				trackingService={trackingService}
				associationService={associationService}
				timeManipulation={timeMigration}
			>
				<PluginSettings />
			</LocatorProvider>
		),
		icon: <FaClock />,
		onDismount() {
			mountManager.unMount();

			unbindChecksumsLoadingStateListener();
			unbindLastOpenedPageListener();
			void dataStore.flush();
		},
	};
});

function createMountables(
	eventBus: EventBus,
	clock: Clock,
	settings: Settings,
	reports: Reports,
	sessionPlayTime: SessionPlayTime,
	trackingService: TrackingService,
	timeMigration: TimeManipulation,
	associationService: AssociationService,
): Mountable[] {
	const cachedPlayTimes = createCachedPlayTimes(eventBus);
	const cachedLastTwoWeeksPlayTimes =
		createCachedLastTwoWeeksPlayTimes(eventBus);

	eventBus.addSubscriber(async (event) => {
		switch (event.type) {
			case "UserLoggedIn": {
				const userSettings = await settings.get();

				if (
					isNil(userSettings) ||
					!userSettings?.isEnabledDetectionOfGamesByFileChecksum
				) {
					return;
				}

				getNonSteamGamesChecksumFromDataBase();

				break;
			}
			case "NotifyToTakeBreak":
				toaster.toast({
					body: (
						<div>
							You've already been playing for{" "}
							{getDurationInHours(event.playTimeSeconds)},
						</div>
					),
					title: "PlayTime: remember to take a breaks",
					icon: <FaClock />,
					duration: 10 * 1000,
					critical: true,
				});
				break;
			case "DailyGoalReached":
				toaster.toast({
					body: (
						<div>
							You reached your daily goal of {event.goalMinutes} minutes, you've
							played {getDurationInHours(event.playTimeSeconds)} today.
						</div>
					),
					title: "PlayTime: daily goal reached",
					icon: <FaClock />,
					duration: 10 * 1000,
				});
				break;
			case "NotifyAboutError":
				toaster.toast({
					body: <div>{event.message}</div>,
					title: "PlayTime: error",
					icon: <FaClock />,
					duration: 2 * 1000,
					critical: true,
				});
				break;
		}
	});

	const mounts: Mountable[] = [];

	mounts.push(new SessionRecovery(sessionPlayTime));
	mounts.push(new BreaksReminder(eventBus, settings));
	mounts.push(new DailyGoal(eventBus, settings));
	mounts.push(new DesktopNavButton());
	mounts.push(new CompatibilityCheckup());
	mounts.push(new SteamEventMiddleware(eventBus, clock));

	const deps = {
		reports,
		sessionPlayTime,
		settings,
		timeManipulation: timeMigration,
		trackingService,
		associationService,
	};

	// Big Picture shows the pages as regular Steam routes, the desktop client uses the popout.
	for (const { path, render } of ROUTES) {
		const RoutePage = () => render(useParams<Record<string, string>>());

		mounts.push({
			mount() {
				routerHook.addRoute(path, () => (
					<LocatorProvider {...deps}>
						<RoutePage />
					</LocatorProvider>
				));
			},
			unMount() {
				routerHook.removeRoute(path);
			},
		});
	}

	mounts.push(new PlayTimePopup(deps));
	mounts.push(new QuickAccessTab(deps));
	mounts.push(new NonSteamPlaytimesSync(eventBus, sessionPlayTime));
	mounts.push(new SteamPlaytimeImport(eventBus, sessionPlayTime));

	mounts.push(patchAppPage(cachedPlayTimes));
	mounts.push(
		new SteamPlayTimePatches(cachedPlayTimes, cachedLastTwoWeeksPlayTimes),
	);

	return mounts;
}
