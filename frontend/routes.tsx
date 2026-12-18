import type { JSX } from "react";
import { AssociationAddPage } from "./pages/AssociationAddPage";
import { AssociationListPage } from "./pages/AssociationListPage";
import { GameActivity } from "./pages/GameActivity";
import { ManuallyAdjustTimePage } from "./pages/ManuallyAdjustTimePage";
import { ReplayPage } from "./pages/ReplayPage";
import { DetailedPage } from "./pages/ReportPage";
import { SettingsPage } from "./pages/settings/";
import { TrackingAddEditPage } from "./pages/TrackingAddEditPage";
import { TrackingListPage } from "./pages/TrackingListPage";
import {
	ASSOCIATION_ADD_ROUTE,
	ASSOCIATION_LIST_ROUTE,
	DETAILED_REPORT_ROUTE,
	GAME_REPORT_ROUTE,
	MANUALLY_ADJUST_TIME,
	REPLAY_ROUTE,
	SETTINGS_ROUTE,
	TRACKING_ADD_ROUTE,
	TRACKING_EDIT_ROUTE,
	TRACKING_LIST_ROUTE,
} from "./pages/navigation";

type Params = Record<string, string>;

export interface RouteDefinition {
	path: string;
	render: (params: Params) => JSX.Element;
}

/** Every page of the plugin, used both for Steam routes (Big Picture) and the desktop popout. */
export const ROUTES: RouteDefinition[] = [
	{ path: DETAILED_REPORT_ROUTE, render: () => <DetailedPage /> },
	{
		path: REPLAY_ROUTE,
		render: ({ year }) => <ReplayPage year={Number.parseInt(year, 10)} />,
	},
	{ path: SETTINGS_ROUTE, render: () => <SettingsPage /> },
	{ path: MANUALLY_ADJUST_TIME, render: () => <ManuallyAdjustTimePage /> },
	{
		path: GAME_REPORT_ROUTE,
		render: ({ gameId }) => <GameActivity gameId={gameId} />,
	},
	{ path: TRACKING_LIST_ROUTE, render: () => <TrackingListPage /> },
	{ path: TRACKING_ADD_ROUTE, render: () => <TrackingAddEditPage /> },
	{
		path: TRACKING_EDIT_ROUTE,
		render: ({ gameId }) => <TrackingAddEditPage gameId={gameId} />,
	},
	{ path: ASSOCIATION_LIST_ROUTE, render: () => <AssociationListPage /> },
	{ path: ASSOCIATION_ADD_ROUTE, render: () => <AssociationAddPage /> },
];

/** Finds the page for a concrete url such as `/playtime/tracking/edit/123`. */
export function matchRoute(
	url: string,
): { route: RouteDefinition; params: Params } | null {
	for (const route of ROUTES) {
		const names: string[] = [];
		const pattern = new RegExp(
			`^${route.path.replace(/:(\w+)/g, (_, name: string) => {
				names.push(name);

				return "([^/]+)";
			})}$`,
		);
		const match = pattern.exec(url);

		if (match) {
			return {
				route,
				params: Object.fromEntries(
					names.map((name, index) => [name, decodeURIComponent(match[index + 1])]),
				),
			};
		}
	}

	return null;
}
