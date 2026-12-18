import type { ReactNode } from "react";
import { Focusable } from "../shim/decky-ui";

export interface SimpleTab {
	id: string;
	title: string;
	content: ReactNode;
}

interface SimpleTabsProps {
	tabs: SimpleTab[];
	activeTab: string;
	onShowTab: (tabId: string) => void;
	/** Shown at the end of the tab row (e.g. a search box). */
	trailing?: ReactNode;
	/** Shown instead of the active tab's content, and no tab looks selected. */
	contentOverride?: ReactNode;
}

/**
 * Plain tab bar. Steam's own `Tabs` component never finished rendering in the desktop popout
 * window, and DialogButton clicks were ignored there, so these are plain buttons.
 */
export const SimpleTabs = ({
	tabs,
	activeTab,
	onShowTab,
	trailing,
	contentOverride,
}: SimpleTabsProps) => {
	const active = tabs.find((tab) => tab.id === activeTab) ?? tabs[0];

	return (
		<div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
			<Focusable
				className="pt-tabs"
				flow-children="row"
			>
				{tabs.map((tab) => (
					<button
						key={tab.id}
						type="button"
						className={`pt-tab${tab.id === active.id && contentOverride === undefined ? " pt-tab--active" : ""}`}
						onClick={() => onShowTab(tab.id)}
					>
						{tab.title}
					</button>
				))}
				{trailing}
			</Focusable>
			<div style={{ flex: "1 1 auto", minHeight: 0, overflowY: "auto" }}>
				{contentOverride ?? active.content}
			</div>
		</div>
	);
};
