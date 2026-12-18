import { PanelSectionRow } from "../../../shim/decky-ui";

interface EmptyStateProps {
	title: string;
	description: string;
}

export const EmptyState = ({ title, description }: EmptyStateProps) => {
	return (
		<PanelSectionRow>
			<div className="pt-empty">
				<strong>{title}</strong>
				<div style={{ fontSize: "13px" }}>{description}</div>
			</div>
		</PanelSectionRow>
	);
};
