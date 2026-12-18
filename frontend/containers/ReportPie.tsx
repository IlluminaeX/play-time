import { useEffect, useMemo, useState } from "react";
import { PanelSection } from "../shim/decky-ui";
import { DonutView, type DonutSlice } from "../components/statistics/DonutView";
import { useLocator } from "../locator";
import { $toggleUpdateInListeningComponents } from "../stores/ui";
import { useStore } from "@nanostores/react";
import logger from "../utils/logger";

/** Games shown on their own, everything else is rolled up into "Other". */
const MAX_SLICES = 12;
const OTHER_ID = "__other__";

/** Share of the total playtime per game, as one donut chart. */
export const ReportPie = () => {
	const { reports } = useLocator();
	const [data, setData] = useState<GamePlaytimeDetails[] | undefined>();
	const refresh = useStore($toggleUpdateInListeningComponents);

	useEffect(() => {
		reports
			.overallStatistics()
			.then(setData)
			.catch((error) => logger.error(error));
	}, [refresh]);

	const slices = useMemo<DonutSlice[]>(() => {
		const sorted = [...(data ?? [])]
			.filter((item) => item.totalTime > 0)
			.sort((a, b) => b.totalTime - a.totalTime)
			.map((item) => ({ id: item.game.id, name: item.game.name, seconds: item.totalTime }));

		if (sorted.length <= MAX_SLICES) {
			return sorted;
		}

		const rest = sorted.slice(MAX_SLICES);

		return [
			...sorted.slice(0, MAX_SLICES),
			{
				id: OTHER_ID,
				name: `Other (${rest.length} games)`,
				seconds: rest.reduce((sum, item) => sum + item.seconds, 0),
			},
		];
	}, [data]);

	if (!data) {
		return <div>Loading...</div>;
	}

	return (
		<PanelSection title="Share of playtime per game">
			{slices.length === 0 ? (
				<div style={{ padding: "8px 0", opacity: 0.6 }}>No playtime yet.</div>
			) : (
				<DonutView slices={slices} otherId={OTHER_ID} />
			)}
		</PanelSection>
	);
};
