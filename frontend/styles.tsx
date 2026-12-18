import type { CSSProperties } from "react";

export const BLUE_COLOR = "#1A9FFF";

export const pager_container: CSSProperties = {
	display: "flex",
	flexDirection: "row",
	justifyContent: "space-between",
	alignItems: "center",
};

export const focus_panel_no_padding: CSSProperties = {
	padding: "0px 0px",
};

export const hide_text_on_overflow: CSSProperties = {
	textOverflow: "ellipsis",
	overflow: "hidden",
	width: "100%",
	whiteSpace: "nowrap",
};

export const TimeBarCSS = {
	time_bar__outline: {
		width: "100%",
		height: "8px",
		backgroundColor: "rgba(255, 255, 255, 0.08)",
		borderRadius: "999px",
		overflow: "hidden",
	} as CSSProperties,

	time_bar__fill: {
		height: "8px",
		background: "linear-gradient(90deg, #1a9fff, #5ad1ff)",
		borderRadius: "999px",
	} as CSSProperties,

	time_bar__time_text: {
		fontSize: "13px",
		fontWeight: 700,
		color: "#5ad1ff",
	} as CSSProperties,
};

export const HorizontalContainerCSS = {
	horizontal__container: {
		display: "flex",
		flexDirection: "row",
		justifyContent: "space-between",
	} as CSSProperties,
};

export const VerticalContainerCSS = {
	vertical__container: {
		display: "flex",
		flexDirection: "column",
		alignContent: "space-between",
	} as CSSProperties,
};

export const TableCSS = {
	table__container: {
		overflow: "scroll",
		height: "100%",
	} as CSSProperties,

	header__row: {
		display: "grid",
	} as CSSProperties,

	header__col: {
		padding: "10px 10px",
		textAlign: "center",
		fontWeight: 600,
	} as CSSProperties,

	table__row: {
		padding: "10px 10px 10px 0px",
		textAlign: "center",
		display: "grid",
	} as CSSProperties,

	table__row_correct: {
		backgroundColor: "#0c270c",
	} as CSSProperties,

	table__row_not_correct: {
		backgroundColor: "#4d0000",
	} as CSSProperties,
};
