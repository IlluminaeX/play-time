import { FaClock } from "react-icons/fa";
import { DeckyPanelPage } from "../pages/DeckyPanelPage";
import { LocatorProvider } from "../locator";
import logger from "../utils/logger";
import type { LocatorDependencies, Mountable } from "./system";

/** Tab ids below 1000 belong to Steam (and 999 to Decky), this one is PlayTime's. */
const TAB_KEY = 1000;

type JsxFunction = (type: unknown, props: Record<string, unknown>, ...rest: unknown[]) => unknown;
type JsxFactory = { jsx: JsxFunction; jsxs: JsxFunction };
type QamTab = { key: number; tab: unknown; panel: unknown };

/** The tab list Steam builds for the quick access menu: tabs with a numeric key, icon and panel. */
const isQuickAccessTabList = (tabs: unknown[]): tabs is QamTab[] =>
	tabs.length > 2 &&
	tabs.every(
		(entry) =>
			typeof entry === "object" &&
			entry !== null &&
			typeof (entry as QamTab).key === "number" &&
			(entry as QamTab).panel !== undefined &&
			(entry as QamTab).tab !== undefined,
	);

/**
 * Adds a PlayTime tab to Big Picture's quick access menu (the "…" side panel), next to
 * notifications, friends, settings and so on.
 *
 * Millennium has no API for that tab bar, so this watches the elements Steam creates: whenever one
 * carries Steam's quick access tab list, the same list plus PlayTime's entry is handed on instead.
 * (The same idea Decky Loader uses, just without patching Steam's components.)
 */
type Patchable = JsxFunction & { playTimePatched?: boolean };

/** The entry the (single, permanent) patch adds; cleared when the plugin is unmounted. */
let currentEntry: (QamTab & Record<string, unknown>) | undefined;
const augmented = new WeakMap<object, unknown[]>();

const withPlayTime = (tabs: QamTab[]): unknown[] => {
	const entry = currentEntry;

	if (!entry || tabs.some((tab) => tab.key === TAB_KEY)) {
		return entry ? tabs : tabs.filter((tab) => tab.key !== TAB_KEY);
	}

	let result = augmented.get(tabs);

	if (!result || !result.includes(entry)) {
		result = [...tabs, entry];
		augmented.set(tabs, result);
	}

	return result;
};

const patch = (original: Patchable): Patchable => {
	if (original.playTimePatched) {
		return original;
	}

	const patched: Patchable = (type, props, ...rest) => {
		const tabs = props?.tabs;

		if (Array.isArray(tabs) && isQuickAccessTabList(tabs)) {
			return original(type, { ...props, tabs: withPlayTime(tabs) }, ...rest);
		}

		return original(type, props, ...rest);
	};

	patched.playTimePatched = true;

	return patched;
};

export class QuickAccessTab implements Mountable {
	private readonly entry: QamTab & Record<string, unknown>;

	constructor(deps: LocatorDependencies) {
		this.entry = {
			key: TAB_KEY,
			tab: <FaClock size={26} />,
			title: <></>,
			strTitle: "PlayTime",
			panel: (
				<LocatorProvider {...deps}>
					<DeckyPanelPage />
				</LocatorProvider>
			),
		};
	}

	public mount() {
		const factory = (window as unknown as { SP_JSX_FACTORY?: JsxFactory }).SP_JSX_FACTORY;

		if (!factory) {
			logger.error("Steam's JSX factory is not available, no quick access tab");

			return;
		}

		currentEntry = this.entry;

		// The patch itself stays installed (it is idempotent), so a second instance of the plugin
		// being unmounted can not take it away from the one that is still running.
		factory.jsx = patch(factory.jsx as Patchable);
		factory.jsxs = patch(factory.jsxs as Patchable);
	}

	public unMount() {
		if (currentEntry === this.entry) {
			currentEntry = undefined;
		}
	}
}
