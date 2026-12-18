import { useLocator } from "../../locator";
import { GAME_REPORT_ROUTE, navigateToPage } from "../../pages/navigation";
import { isNil } from "es-toolkit";
import { formatDistanceToNow } from "date-fns";

import { hide_text_on_overflow } from "../../styles";
import { FocusableExt } from "../FocusableExt";
import { GameCard, GameCoverStyle } from "../GameCard";
import { Timebar } from "../Timebar";
import { humanReadableTime } from "../../utils/formatters";
import { VerticalContainer } from "../VerticalContainer";

type GamesTimeBarViewProperties = {
	data: Array<GamePlaytimeDetails>;
	showCovers?: boolean;
	onOptionsPress: () => void;
	onMenuPress: (
		gameName: string,
		gameId: string,
		hasChecksumEnabled: boolean,
	) => void;
};

type GamesTimeBarViewCoversProperties = Omit<
	GamesTimeBarViewProperties,
	"showCovers"
>;

function getLastPlayedTime(game: GamePlaytimeDetails) {
	const { lastSession } = game;

	if (isNil(lastSession)) {
		return undefined;
	}

	const { date, duration, migrated } = lastSession;

	if (!isNil(migrated)) {
		// An imported or corrected total, not a session: Steam knows when it was really played.
		const lastPlayed = appStore.GetAppOverviewByGameID(game.game.id)?.rt_last_time_played;

		return lastPlayed
			? formatDistanceToNow(new Date(lastPlayed * 1000), { includeSeconds: true })
			: undefined;
	}

	if (isNil(date) || isNil(duration)) {
		return undefined;
	}

	const lastPlayedDate = new Date(new Date(date).getTime() + duration * 1000);

	return formatDistanceToNow(lastPlayedDate, { includeSeconds: true });
}

function GamesTimeBarViewWithCovers({
	data,
	onOptionsPress,
	onMenuPress,
}: GamesTimeBarViewCoversProperties) {
	const { currentSettings: settings } = useLocator();
	const maxTime = Math.max(1, ...data.map((it) => it.totalTime));

	return (
		<div className="games-by-week pt-games">
			<GameCoverStyle />

			{data.map((it, index) => {
				const lastPlayedDate = getLastPlayedTime(it);

				return (
					<FocusableExt
						key={`${it.game.name}${index}`}
						focusWithinClassName="deck-focused"
						onOptionsButton={onOptionsPress}
						onOptionsActionDescription={
							<div style={{ display: "flex", gap: "4px" }}>
								<text>Sort</text>
							</div>
						}
						onActivate={() => {
							navigateToPage(
								GAME_REPORT_ROUTE.replace(":gameId", `${it.game.id}`),
							);
						}}
						onMenuActionDescription={<span>Options</span>}
						onMenuButton={() =>
							onMenuPress(
								it.game.name,
								it.game.id,
								settings.isEnabledDetectionOfGamesByFileChecksum,
							)
						}
					>
						<div className="pt-row game-card">
							<GameCard gameId={it.game.id} coverScale={settings.coverScale} />

							<div className="pt-row__body">
								<div className="pt-row__title">{it.game.name}</div>

								<div className="pt-bar">
									<div
										className="pt-bar__fill"
										style={{ width: `${Math.max((it.totalTime / maxTime) * 100, it.totalTime > 0 ? 1.5 : 0)}%` }}
									/>
								</div>

								<div className="pt-row__meta">
									<span>
										{lastPlayedDate
											? `Last played ${lastPlayedDate} ago`
											: "Not played yet"}
									</span>
									<span className="pt-row__time">
										{humanReadableTime(
											settings.displayTime.showTimeInHours,
											it.totalTime,
											true,
											settings.displayTime.showSeconds,
										)}
									</span>
								</div>
							</div>

							<span className="pt-row__rank">#{index + 1}</span>
						</div>
					</FocusableExt>
				);
			})}
		</div>
	);
}

export const GamesTimeBarView: React.FC<GamesTimeBarViewProperties> = ({
	data,
	showCovers = false,
	onOptionsPress,
	onMenuPress,
}) => {
	if (showCovers) {
		return (
			<GamesTimeBarViewWithCovers
				data={data}
				onOptionsPress={onOptionsPress}
				onMenuPress={onMenuPress}
			/>
		);
	}

	const allTime = data.reduce((acc, it) => acc + it.totalTime, 0);
	const sortedByTime = [...data].sort((a, b) => b.totalTime - a.totalTime);

	return (
		<div className="games-by-week">
			{sortedByTime.map((it, index) => (
				<FocusableExt key={`${it.game.name}${index}`}>
					<VerticalContainer>
						<div style={hide_text_on_overflow}>{it.game.name}</div>

						<Timebar time={it.totalTime} allTime={allTime} />
					</VerticalContainer>
				</FocusableExt>
			))}
		</div>
	);
};
