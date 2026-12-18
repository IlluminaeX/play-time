import { PanelSection, PanelSectionRow, Router } from "../shim/decky-ui";
import { FocusableExt } from "../components/FocusableExt";
import { getGameCoverImage } from "../components/GameCard";
import { YearView } from "../components/statistics/YearView";
import { YearlyAverageAndOverall } from "../components/statistics/YearlyAverageAndOverall";
import { isNil } from "es-toolkit";
import logger from "../utils/logger";
import {
	formatYearInterval,
	humanReadableTime,
	parseLocalDate,
} from "../utils/formatters";
import { format } from "date-fns";
import { useEffect, useMemo, useState } from "react";
import { type Paginated, empty } from "../app/reports";
import { PageWrapper } from "../components/PageWrapper";
import { Pager } from "../components/Pager";
import { useLocator } from "../locator";

interface GameActivityProperties {
	gameId: string;
}

type SessionByDay = Record<string, Array<SessionInformation>>;

interface SessionsProperties {
	sessionsList: SessionByDay;
	showTimeInHours: boolean;
	showSeconds: boolean;
}

interface HeaderProperties {
	gameId: string;
}

function Header({ gameId }: HeaderProperties) {
	const { reports, currentSettings: settings } = useLocator();
	const [gameName, setGameName] = useState("");
	const [playedTime, setPlayedTime] = useState("");

	useEffect(() => {
		reports
			.getGame(gameId)
			.then((response) => {
				if (!response) {
					return;
				}

				const { game, totalTime } = response;
				const { name } = game;

				setGameName(name);
				setPlayedTime(
					humanReadableTime(
						settings.displayTime.showTimeInHours,
						totalTime,
						false,
						settings.displayTime.showSeconds,
					),
				);
			})
			.catch((error) => {
				logger.error(error);
			});
	}, [gameId]);

	return (
		<header className="pt-hero">
			<div
				className="pt-hero__cover"
				style={{ backgroundImage: getGameCoverImage(gameId) }}
			/>

			<div>
				<div className="pt-hero__sub">Game report</div>
				<FocusableExt>
					<div className="pt-hero__name">{gameName}</div>
				</FocusableExt>
			</div>

			<div className="pt-hero__time">
				<div className="pt-hero__sub">Total playtime</div>
				{playedTime}
			</div>
		</header>
	);
}

/** One day: a 24h strip with a block per session, and the sessions as compact chips below it. */
function DayTimeline({
	title,
	sessions,
	showTimeInHours,
	showSeconds,
}: {
	title: string;
	sessions: Array<SessionInformation>;
	showTimeInHours: boolean;
	showSeconds: boolean;
}) {
	const total = sessions.reduce((sum, session) => sum + session.duration, 0);

	const items = sessions.map((session) => {
		const start = new Date(session.date);
		const end = new Date(start.getTime() + session.duration * 1000);

		return {
			session,
			start,
			end,
			label: `${format(start, "h:mm a")} - ${format(end, "h:mm a")}`,
			duration: humanReadableTime(showTimeInHours, session.duration, false, showSeconds),
		};
	});

	// Zoom the strip to the part of the day that was played, snapped to round clock times
	// (:00, :15, :30...) so the axis reads naturally and sessions never pile up.
	const startMs = Math.min(...items.map((item) => item.start.getTime()));
	const endMs = Math.max(...items.map((item) => item.end.getTime()));
	const MINUTE = 60 * 1000;
	const wanted = Math.max((endMs - startMs) * 1.12, 20 * MINUTE);
	const step =
		[5, 10, 15, 30, 60, 120, 180, 360].map((minutes) => minutes * MINUTE).find((candidate) => wanted / candidate <= 6) ??
		360 * MINUTE;
	// Round in local time, a step can be bigger than the timezone offset's granularity.
	const offset = new Date(startMs).getTimezoneOffset() * MINUTE;
	const from = Math.floor((startMs - offset - (wanted - (endMs - startMs)) / 2) / step) * step + offset;
	const to = Math.max(Math.ceil((endMs - offset + (wanted - (endMs - startMs)) / 2) / step) * step + offset, from + step);
	const span = to - from;
		const minWidth = 1.2;
	const GAP = 0.5;

	const percent = (ms: number) => ((ms - from) / span) * 100;
	const blocks: Array<{ key: string; left: number; width: number; title: string }> = [];

	for (const item of [...items].sort((x, y) => x.start.getTime() - y.start.getTime())) {
		const left = percent(item.start.getTime());
		const width = Math.max(percent(item.end.getTime()) - left, minWidth);
		const title = `${item.label} (${item.duration})`;
		const previous = blocks[blocks.length - 1];

		// Sessions that would touch or overlap are drawn as one block, listed together on hover.
		if (previous && left - (previous.left + previous.width) < GAP) {
			const right = Math.max(previous.left + previous.width, left + width);

			previous.width = right - previous.left;
			previous.title += `\n${title}`;
		} else {
			blocks.push({ key: `${item.session.date}_${item.session.duration}`, left, width, title });
		}
	}

	const axis: Array<{ left: number; text: string }> = [];

	for (let time = from; time <= to; time += step) {
		axis.push({ left: percent(time), text: format(new Date(time), "h:mm a") });
	}

	return (
		<FocusableExt>
			<div className="pt-daycard">
				<div className="pt-daycard__head">
					<span className="pt-day__title">{title}</span>
					<span className="pt-daycard__total">
						{humanReadableTime(showTimeInHours, total, true, showSeconds)}
						<span className="pt-daycard__count">
							{` · ${sessions.length} ${sessions.length === 1 ? "session" : "sessions"}`}
						</span>
					</span>
				</div>

				<div className="pt-timeline">
					{axis.slice(1, -1).map((mark) => (
						<span key={mark.left} className="pt-timeline__tick" style={{ left: `${mark.left}%` }} />
					))}
					{blocks.map((block) => (
						<span
							key={block.key}
							className="pt-timeline__block"
							style={{ left: `${block.left}%`, width: `${block.width}%` }}
							title={block.title}
						/>
					))}
				</div>

				<div className="pt-timeline__axis">
					{axis.map((mark, index) => (
						<span
							key={mark.left}
							style={{
								left: `${mark.left}%`,
								transform: index === 0 ? "none" : index === axis.length - 1 ? "translateX(-100%)" : "translateX(-50%)",
							}}
						>
							{mark.text}
						</span>
					))}
				</div>
			</div>
		</FocusableExt>
	);
}

function Sessions({
	sessionsList,
	showSeconds,
	showTimeInHours,
}: SessionsProperties) {
	return Object.keys(sessionsList).map((sessionDateKey) => {
		const [month, day] = sessionDateKey.split("-");

		return (
			<DayTimeline
				key={sessionDateKey}
				title={`${month.toUpperCase()} ${day}`}
				sessions={sessionsList[sessionDateKey]}
				showTimeInHours={showTimeInHours}
				showSeconds={showSeconds}
			/>
		);
	});
}

function sortDateDesc(
	a: DailyStatistics | SessionInformation,
	b: DailyStatistics | SessionInformation,
) {
	return b.date.localeCompare(a.date);
}

export function GameActivity({ gameId }: GameActivityProperties) {
	const { reports, currentSettings: settings } = useLocator();
	const [isLoading, setLoading] = useState<boolean>(false);

	const [currentPage, setCurrentPage] = useState<Paginated<DailyStatistics>>(
		empty(),
	);

	useEffect(() => {
		setLoading(true);

		reports
			.yearlyStatistics(gameId)
			.then((yearlyStatistics) => {
				setCurrentPage(yearlyStatistics);
				setLoading(false);
			})
			.catch((error) => {
				logger.error(error);
				setLoading(false);
			});
	}, [gameId]);

	const sessionsList = useMemo(() => {
		return currentPage
			.current()
			.data // NOTE: Copy original array
			.slice(0)
			.filter((statistics) => statistics.total)
			.sort(sortDateDesc)
			.reduce<SessionByDay>((accumulator, session) => {
				const { date } = session;
				const formattedDate = format(parseLocalDate(date), "MMMM-d");

				const sessionsByDay = [];

				for (const games of session.games) {
					for (const sessions of games.sessions) {
						sessionsByDay.push(sessions);
					}
				}

				if (isNil(accumulator[formattedDate])) {
					accumulator[formattedDate] = sessionsByDay.sort(sortDateDesc);

					return accumulator;
				}

				accumulator[formattedDate].push(...sessionsByDay.sort(sortDateDesc));

				return accumulator;
			}, {});
	}, [currentPage.current().interval.start.getTime()]);

	const onNextYear = () => {
		setLoading(true);

		currentPage
			?.next()
			.then((it) => {
				setCurrentPage(it);
				setLoading(false);
			})
			.catch((error) => {
				logger.error(error);
				setLoading(false);
			});
	};

	const onPrevYear = () => {
		setLoading(true);

		currentPage
			?.prev()
			.then((it) => {
				setCurrentPage(it);
				setLoading(false);
			})
			.catch((error) => {
				logger.error(error);
				setLoading(false);
			});
	};

	return (
		<PageWrapper
			style={{
				paddingLeft: "2.8vw",
				paddingRight: "2.8vw",
				position: "relative",
				// The desktop popout already scrolls its content, a second scroller here makes the
				// end of the list feel like a separate section. Only Big Picture needs its own.
				...(Router.WindowStore?.GamepadUIMainWindowInstance
					? { overflow: "auto", margin: "40px 0" }
					: { height: "auto", margin: "16px 0 32px" }),
			}}
		>
			<Header gameId={gameId} />

			<PanelSection>
				<PanelSectionRow>
					<Pager
						onNext={onNextYear}
						onPrev={onPrevYear}
						currentText={formatYearInterval(currentPage.current().interval)}
						hasNext={currentPage.hasNext()}
						hasPrev={currentPage.hasPrev()}
						isEnabledChangePagesWithTriggers={true}
					/>
				</PanelSectionRow>
			</PanelSection>

			{isLoading && <div>Loading...</div>}

			{!isLoading && !currentPage && <div>Error while loading data</div>}

			{!isLoading && currentPage && (
				<>
					<YearlyAverageAndOverall statistics={currentPage.current().data} />

					<YearView statistics={currentPage.current().data} />

					<Sessions
						sessionsList={sessionsList}
						showTimeInHours={settings.displayTime.showTimeInHours}
						showSeconds={settings.displayTime.showSeconds}
					/>
				</>
			)}
		</PageWrapper>
	);
}
