import { useEffect, useMemo, useState } from "react";
import { isVisible } from "../../backend/engine";
import { dataStore } from "../../backend/store";
import { dateRange, toDateKey } from "../../backend/time";
import { DAILY_GOAL_OPTIONS, type PlayTimeSettings } from "../../app/settings";
import {
	ButtonItem,
	Dropdown,
	Field,
	PanelSection,
	PanelSectionRow,
} from "../../shim/decky-ui";
import { toaster } from "../../shim/decky-api";
import { useLocator } from "../../locator";
import { getDurationInHours } from "../../utils/formatters";
import logger from "../../utils/logger";

const HEATMAP_WEEKS = 53;
const CELL = 12;
const GAP = 3;
const HEATMAP_COLORS = ["#2a2f36", "#0e4a73", "#1478b3", "#1a9fff", "#7bd0ff"];

const goalLabel = (minutes: number) =>
	minutes === 0
		? "Off"
		: minutes < 60
			? `${minutes} minutes`
			: `${minutes / 60} hour${minutes === 60 ? "" : "s"}`;

const hint = (text: string) => (
	<div style={{ padding: "8px 0", color: "#8b929a", fontSize: "12px" }}>
		{text}
	</div>
);

/** One square per day for the last year, brighter the more was played. */
const ActivityHeatmap = () => {
	const [totals, setTotals] = useState<Map<string, number>>(new Map());

	useEffect(() => {
		let cancelled = false;

		dataStore.data().then((db) => {
			if (cancelled) {
				return;
			}

			const perDay = new Map<string, number>();

			for (const row of db.sessions) {
				if (row.m === undefined && isVisible(db, row.g)) {
					const day = row.t.slice(0, 10);
					perDay.set(day, (perDay.get(day) ?? 0) + row.d);
				}
			}

			setTotals(perDay);
		});

		return () => {
			cancelled = true;
		};
	}, []);

	const { weeks, max } = useMemo(() => {
		const today = new Date();
		const start = new Date(today);

		// Start on the Monday HEATMAP_WEEKS - 1 weeks before this week's Monday.
		start.setDate(
			today.getDate() - ((today.getDay() + 6) % 7) - (HEATMAP_WEEKS - 1) * 7,
		);

		const days = dateRange(toDateKey(start), toDateKey(today));
		const columns: string[][] = [];

		for (let index = 0; index < days.length; index += 7) {
			columns.push(days.slice(index, index + 7));
		}

		return {
			weeks: columns,
			max: Math.max(1, ...days.map((day) => totals.get(day) ?? 0)),
		};
	}, [totals]);

	const level = (seconds: number) =>
		seconds <= 0 ? 0 : Math.min(4, Math.ceil((seconds / max) * 4));

	return (
		<div style={{ overflowX: "auto", paddingBottom: "6px" }}>
			<svg
				width={weeks.length * (CELL + GAP)}
				height={7 * (CELL + GAP)}
				role="img"
				aria-label="Playtime per day over the last year"
			>
				{weeks.map((week, x) =>
					week.map((day, y) => {
						const seconds = totals.get(day) ?? 0;

						return (
							<rect
								key={day}
								x={x * (CELL + GAP)}
								y={y * (CELL + GAP)}
								width={CELL}
								height={CELL}
								rx={2}
								fill={HEATMAP_COLORS[level(seconds)]}
							>
								<title>
									{day}: {seconds > 0 ? getDurationInHours(seconds) : "no play"}
								</title>
							</rect>
						);
					}),
				)}
			</svg>
		</div>
	);
};

const ImportFiles = () => {
	const [files, setFiles] = useState<string[]>([]);

	const refresh = () => {
		backend
			.PlayTimeListImports()
			.then((raw) => setFiles(JSON.parse(raw) as string[]))
			.catch((error) => logger.error("Unable to list imports", error));
	};

	useEffect(refresh, []);

	return (
		<>
			{files.length === 0 &&
				hint(
					'Nothing to import yet. Put an exported ".json" file into the "imports" folder inside the data folder, then press Refresh.',
				)}

			{files.map((file) => (
				<PanelSectionRow key={file}>
					<ButtonItem
						onClick={async () => {
							try {
								const raw = await backend.PlayTimeReadImport(file);
								const { added } = await dataStore.importJson(raw);

								toaster.toast({
									title: "PlayTime: import finished",
									body: added > 0
										? `New playtime imported from ${file}.`
										: `${file} had nothing new.`,
								});
							} catch (error) {
								logger.error("Import failed", error);
								toaster.toast({
									title: "PlayTime: import failed",
									body: `${file} could not be read as PlayTime data.`,
								});
							}
						}}
					>
						Import {file}
					</ButtonItem>
				</PanelSectionRow>
			))}

			<PanelSectionRow>
				<ButtonItem onClick={refresh}>Refresh list</ButtonItem>
			</PanelSectionRow>
		</>
	);
};

export const ExtrasSection = () => {
	const { settings, setCurrentSettings, currentSettings } = useLocator();

	const saveGoal = async (minutes: number) => {
		const updated: PlayTimeSettings = {
			...(await settings.get()),
			dailyGoalMinutes: minutes,
		};

		await settings.save(updated);
		setCurrentSettings(updated);
	};

	return (
		<>
			<PanelSection title="Daily goal">
				<PanelSectionRow>
					<Field label="Notify me when I have played">
						<Dropdown
							selectedOption={currentSettings.dailyGoalMinutes}
							rgOptions={DAILY_GOAL_OPTIONS.map((minutes) => ({
								label: goalLabel(minutes),
								data: minutes,
							}))}
							onChange={(option) => void saveGoal(option.data)}
						/>
					</Field>
				</PanelSectionRow>
				{hint(
					"You get one notification per day, after the game that reaches the goal has been closed.",
				)}
			</PanelSection>

			<PanelSection title="Activity, last 12 months">
				<ActivityHeatmap />
			</PanelSection>

			<PanelSection title="Backup">
				<PanelSectionRow>
					<ButtonItem
						onClick={async () => {
							const { path } = await dataStore.exportJson();

							toaster.toast({
								title: path ? "PlayTime: data exported" : "PlayTime: export failed",
								body: path
									? `Saved to ${path}`
									: "The export file could not be written.",
							});
						}}
					>
						Export all data (JSON)
					</ButtonItem>
				</PanelSectionRow>
				<PanelSectionRow>
					<ButtonItem onClick={() => void backend.PlayTimeOpenDataDir()}>
						Open data folder
					</ButtonItem>
				</PanelSectionRow>
				{hint(
					"PlayTime also keeps a copy of your data for each of the last 14 days it was used, in the backups folder.",
				)}
			</PanelSection>

			<PanelSection title="Import">
				<ImportFiles />
			</PanelSection>
		</>
	);
};
