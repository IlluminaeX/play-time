import { ButtonItem, PanelSection, PanelSectionRow } from "../../shim/decky-ui";
import {
	ASSOCIATION_LIST_ROUTE,
	DETAILED_REPORT_ROUTE,
	TRACKING_LIST_ROUTE,
	navigateToPage,
} from "../navigation";
import { ExtrasSection } from "./ExtrasSection";
import { AboutSection, GeneralSettings, TimeManipulation } from "./index";

/**
 * What Millennium shows on the plugin's own settings page: only settings, no statistics (those
 * live on the PlayTime page that the desktop nav button opens).
 */
export const PluginSettings = () => (
	<div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
		<PanelSection title="Statistics">
			<PanelSectionRow>
				<ButtonItem onClick={() => navigateToPage(DETAILED_REPORT_ROUTE)}>
					Open PlayTime
				</ButtonItem>
			</PanelSectionRow>
		</PanelSection>

		<GeneralSettings />

		<PanelSection title="Game Tracking Status">
			<PanelSectionRow>
				<ButtonItem onClick={() => navigateToPage(TRACKING_LIST_ROUTE)}>
					Manage Tracking Status
				</ButtonItem>
			</PanelSectionRow>
		</PanelSection>

		<PanelSection title="Game Associations">
			<PanelSectionRow>
				<ButtonItem onClick={() => navigateToPage(ASSOCIATION_LIST_ROUTE)}>
					Manage Game Associations
				</ButtonItem>
			</PanelSectionRow>
		</PanelSection>

		<TimeManipulation />
		<ExtrasSection />
		<AboutSection />
	</div>
);
