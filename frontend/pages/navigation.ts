import { Navigation, Router } from "../shim/decky-ui";

export const DETAILED_REPORT_ROUTE = "/playtime/detailed-report";
export const GAME_REPORT_ROUTE = "/playtime/game-report-route/:gameId";
export const MANUALLY_ADJUST_TIME = "/playtime/manually-adjust-time";
export const SETTINGS_ROUTE = "/playtime/settings";
export const REPLAY_ROUTE = "/playtime/replay/:year";
export const TRACKING_LIST_ROUTE = "/playtime/tracking/list";
export const TRACKING_EDIT_ROUTE = "/playtime/tracking/edit/:gameId";
export const TRACKING_ADD_ROUTE = "/playtime/tracking/add";
export const ASSOCIATION_LIST_ROUTE = "/playtime/association/list";
export const ASSOCIATION_ADD_ROUTE = "/playtime/association/add";

export function navigateToReplay(year?: number) {
	const replayYear = year || new Date().getFullYear();

	navigateToPage(REPLAY_ROUTE.replace(":year", replayYear.toString()));
}

/**
 * In the desktop client PlayTime lives in its own popout window; it registers itself here and
 * receives every in-plugin navigation. In Big Picture the regular Steam routes are used.
 */
export interface PopupNavigator {
	navigate(url: string): void;
	back(): void;
}

let popupNavigator: PopupNavigator | null = null;

export function setPopupNavigator(navigator: PopupNavigator | null) {
	popupNavigator = navigator;
}

const isBigPicture = () =>
	!!Router.WindowStore?.GamepadUIMainWindowInstance;

export function navigateToPage(url: string) {
	if (popupNavigator && !isBigPicture()) {
		popupNavigator.navigate(url);

		return;
	}

	Navigation.CloseSideMenus();
	Navigation.Navigate(url);
}

export function navigateToExternalWeb(url: string) {
	Navigation.CloseSideMenus();
	Navigation.NavigateToExternalWeb(url);
}

export function navigateBack() {
	if (popupNavigator && !isBigPicture()) {
		popupNavigator.back();

		return;
	}

	Navigation.CloseSideMenus();
	Navigation.NavigateBack();
}
