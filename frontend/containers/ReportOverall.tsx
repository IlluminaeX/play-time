import { PanelSection, PanelSectionRow } from "../shim/decky-ui";
import { withNonSteamGames } from "../app/nonSteamGames";
import { sortPlayedTime } from "../app/sortPlayTime";
import { SortBy, getSelectedSortOptionByKey } from "../app/sortPlayTime";
import { showGameOptionsContextMenu } from "../components/showOptionsMenu";
import { showSortTitlesContextMenu } from "../components/showSortTitlesContextMenu";
import logger from "../utils/logger";
import { useEffect, useMemo, useState } from "react";
import { ChartStyle } from "../app/settings";
import { GamesTimeBarView } from "../components/statistics/GamesTimeBarView";
import { PieView } from "../components/statistics/PieView";
import { useLocator } from "../locator";
import { useStore } from "@nanostores/react";
import { $toggleUpdateInListeningComponents } from "../stores/ui";

export const ReportOverall = ({ filter }: { filter?: string }) => {
	const {
		reports,
		currentSettings,
		settings,
		setCurrentSettings,
		trackingService,
	} = useLocator();
	const [allData, setData] = useState<GamePlaytimeDetails[]>([]);
	const data = useMemo(
		() =>
			filter
				? allData.filter((item) =>
						item.game.name.toLowerCase().includes(filter.toLowerCase()),
					)
				: allData,
		[allData, filter],
	);
	const [isLoading, setLoading] = useState<boolean>(false);
	const sortType = currentSettings.selectedSortByOption || "mostPlayed";
	const toggleUpdateInListeningComponents = useStore(
		$toggleUpdateInListeningComponents,
	);

	const selectedSortOptionByKey =
		getSelectedSortOptionByKey(currentSettings.selectedSortByOption) ||
		"MOST_PLAYED";
	const sortOptionName = SortBy[selectedSortOptionByKey].name;
	const sectionTitle = `Sort ${sortOptionName}`;

	useEffect(() => {
		setLoading(true);

		reports
			.overallStatistics()
			.then(withNonSteamGames)
			.then((it) => {
				setData(it);
				setLoading(false);
			})
			.catch((error) => {
				logger.error(error);
				setLoading(false);
			});
	}, [toggleUpdateInListeningComponents]);

	const sortedData = useMemo(
		() => sortPlayedTime(data, currentSettings.selectedSortByOption),
		[sortType, data],
	);

	if (isLoading) {
		return <div>Loading...</div>;
	}

	if (!data) {
		return <div>Error while loading data</div>;
	}

	if (data.length === 0 && filter) {
		return (
			<PanelSection title="Search">
				<div style={{ padding: "8px 0", opacity: 0.6 }}>
					No games match "{filter}".
				</div>
			</PanelSection>
		);
	}

	if (data.length === 0) {
		return (
			<PanelSection title="No playtime yet">
				<PanelSectionRow>
					<div style={{ padding: "8px 0", opacity: 0.6 }}>
						Nothing here yet. Your Steam playtime is added automatically, and new play is
						tracked from now on.
					</div>
				</PanelSectionRow>
			</PanelSection>
		);
	}

	const onOptionsPress = () => {
		showSortTitlesContextMenu({
			currentSettings,
			settings,
			setCurrentSettings,
		})();
	};

	const onMenuPress = (
		gameName: string,
		gameId: string,
		hasChecksumEnabled: boolean = false,
	) => {
		showGameOptionsContextMenu({
			gameName,
			gameId,
			hasChecksumEnabled,
			trackingService,
		})();
	};

	return (
		<div>
			<PanelSection title={sectionTitle}>
				<GamesTimeBarView
					data={sortedData}
					showCovers={true}
					onOptionsPress={onOptionsPress}
					onMenuPress={onMenuPress}
				/>

				{currentSettings.gameChartStyle === ChartStyle.PIE_AND_BARS && (
					<PieView statistics={data} />
				)}
			</PanelSection>
		</div>
	);
};
