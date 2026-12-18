import { useEffect, useRef, useState, type JSX } from "react";
import { EUIMode, ModalPosition, findModuleExport } from "../shim/decky-ui";
import { routerHook } from "../shim/decky-api";
import type { LocatorDependencies, Mountable } from "../app/system";
import { LocatorProvider } from "../locator";
import { DETAILED_REPORT_ROUTE, setPopupNavigator } from "../pages/navigation";
import { matchRoute } from "../routes";
import logger from "../utils/logger";

const GLOBAL_COMPONENT = "PlayTimePopup";
const FILL_STYLE_ID = "playtime-popup-fill";

/**
 * Steam's own resizable popout window component (the one the Settings window uses). Its export
 * name is minified, so it is found by the props it reads.
 */
export function findResizablePopup():((props: Record<string, unknown>) => JSX.Element) | undefined {
	return findModuleExport(
		(candidate: unknown) =>
			typeof candidate === "function" &&
			candidate.toString().includes(".popupHeight") &&
			candidate.toString().includes(".popupWidth") &&
			candidate.toString().includes(".onlyPopoutIfNeeded"),
	) as ((props: Record<string, unknown>) => JSX.Element) | undefined;
}

interface PopupState {
	open: boolean;
	history: string[];
}

let state: PopupState = { open: false, history: [DETAILED_REPORT_ROUTE] };
const listeners = new Set<() => void>();

function update(next: Partial<PopupState>) {
	state = { ...state, ...next };

	for (const listener of listeners) {
		listener();
	}
}

/** Opens the PlayTime window (or brings the page to the one that is already open). */
export function openPlayTimeWindow(url: string = DETAILED_REPORT_ROUTE) {
	update({ open: true, history: [url] });
}

function navigate(url: string) {
	const current = state.history[state.history.length - 1];

	update({
		open: true,
		history: current === url ? state.history : [...state.history, url],
	});
}

function back() {
	if (state.history.length <= 1) {
		update({ open: false });

		return;
	}

	update({ history: state.history.slice(0, -1) });
}

/** Makes the page fill the popout's height and scroll inside it. */
function injectFillStyles(doc: Document) {
	if (doc.getElementById(FILL_STYLE_ID)) {
		return;
	}

	const style = doc.createElement("style");

	style.id = FILL_STYLE_ID;
	style.textContent = `
		.playtime-window { height: 100%; box-sizing: border-box; padding-top: 32px; display: flex; flex-direction: column; min-height: 0; }
		.playtime-window .card, .playtime-window .main-cover, .playtime-window .cover-background, .playtime-window .background-overlay { border-radius: 8px; overflow: hidden; }
		.playtime-window .game-card { border-radius: 12px; }
		.playtime-window [class*="PanelSection"], .playtime-window [class*="Panel"] > button { border-radius: 8px; }
		.title-area, .title-area-children { height: 32px !important; }
		.playtime-window__bar { display: flex; gap: 8px; padding: 10px 16px; align-items: center; flex: 0 0 auto; }
		.playtime-window__back { padding: 6px 16px; border: none; border-radius: 8px; cursor: pointer; color: #fff; font-size: 14px; background: rgba(255, 255, 255, 0.12); }
		.playtime-window__back:hover { background: rgba(255, 255, 255, 0.2); }
		.playtime-window__content { flex: 1 1 auto; min-height: 0; overflow-y: auto; }
	`;
	doc.head.appendChild(style);
}

function Page({ url }: { url: string }) {
	const matched = matchRoute(url);

	return matched ? matched.route.render(matched.params) : <div>Page not found</div>;
}

function WindowContent({ deps }: { deps: LocatorDependencies }) {
	const ref = useRef<HTMLDivElement>(null);
	const url = state.history[state.history.length - 1];

	useEffect(() => {
		const doc = ref.current?.ownerDocument;

		if (doc) {
			injectFillStyles(doc);
		}
	}, []);

	return (
		<div ref={ref} className="playtime-window">
			{state.history.length > 1 && (
				<div className="playtime-window__bar">
					<button
						type="button"
						className="playtime-window__back"
						onClick={back}
					>
						← Back
					</button>
				</div>
			)}
			<div className="playtime-window__content">
				<LocatorProvider {...deps}>
					<Page key={url} url={url} />
				</LocatorProvider>
			</div>
		</div>
	);
}

function PopupHost({ deps }: { deps: LocatorDependencies }) {
	const [, rerender] = useState(0);
	const ResizablePopup = findResizablePopup();

	useEffect(() => {
		const listener = () => rerender((count) => count + 1);

		listeners.add(listener);

		return () => {
			listeners.delete(listener);
		};
	}, []);

	if (!state.open || !ResizablePopup) {
		return null;
	}

	return (
		<ResizablePopup
			modal={false}
			resizable={true}
			strTitle="PlayTime"
			popupWidth={1100}
			popupHeight={760}
			minWidth={800}
			minHeight={500}
			saveDimensionsKey="playtime_window"
			onDismiss={() => update({ open: false })}
		>
			<ModalPosition>
				<WindowContent deps={deps} />
			</ModalPosition>
		</ResizablePopup>
	);
}

/** Hosts the popout window in the desktop client and routes in-plugin navigation into it. */
export class PlayTimePopup implements Mountable {
	constructor(private readonly deps: LocatorDependencies) {}

	public mount() {
		if (!findResizablePopup()) {
			logger.error("Steam's popout window component was not found");
		}

		setPopupNavigator({ navigate, back });
		// Handy for support and testing: PlayTime.open("/playtime/settings") in the console.
		(window as unknown as { PlayTime?: unknown }).PlayTime = { open: openPlayTimeWindow };
		routerHook.addGlobalComponent(
			GLOBAL_COMPONENT,
			() => <PopupHost deps={this.deps} />,
			EUIMode.Desktop,
		);
	}

	public unMount() {
		setPopupNavigator(null);
		routerHook.removeGlobalComponent(GLOBAL_COMPONENT, EUIMode.Desktop);
		update({ open: false });
	}
}
