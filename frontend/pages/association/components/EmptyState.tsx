interface EmptyStateProps {
	title: string;
	description: string;
}

export function EmptyState({ title, description }: EmptyStateProps) {
	return (
		<div className="pt-empty">
			<strong>{title}</strong>
			<div style={{ fontSize: "13px" }}>{description}</div>
		</div>
	);
}
