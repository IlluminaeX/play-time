import { useLocator } from "../../locator";
import { humanReadableTime } from "../../utils/formatters";
import { format } from "date-fns";
import { type FC, useMemo } from "react";
import { FocusableExt } from "../FocusableExt";

function calculateAverages(yearlyStats: Array<DailyStatistics>): {
	averagePerMonth: number;
	averagePerDay: number;
} {
	const totalMonths = new Map();
	let totalPlaytime = 0;
	const totalDays = new Map();

	const daysWithStatistics = yearlyStats
		.slice(0)
		.filter((statistics) => statistics.total);

	for (const dailyStatistics of daysWithStatistics) {
		const { games } = dailyStatistics;

		for (const game of games) {
			const { sessions } = game;

			totalPlaytime += game.totalTime;

			for (const session of sessions) {
				const formattedDate = format(new Date(session.date), "M-d");
				const formattedMonth = format(new Date(session.date), "M");

				if (!totalMonths.has(formattedMonth)) {
					totalMonths.set(formattedMonth, true);
				}

				if (totalDays.has(formattedDate)) {
					continue;
				}

				totalDays.set(formattedDate, true);
			}
		}
	}

	const averagePerMonth = totalPlaytime / totalMonths.size || 0;
	const averagePerDay = totalPlaytime / totalDays.size || 0;

	return {
		averagePerMonth,
		averagePerDay,
	};
}

export const YearlyAverageAndOverall: FC<{
	statistics: Array<DailyStatistics>;
}> = ({ statistics }) => {
	const { currentSettings: settings } = useLocator();

	const averages = useMemo(() => calculateAverages(statistics), [statistics]);

	return (
		<FocusableExt>
			<div className="pt-stats">
				<div className="pt-stat">
					<div className="pt-stat__label">Per month average</div>
					<div className="pt-stat__value">
						{humanReadableTime(
							settings.displayTime.showTimeInHours,
							averages.averagePerMonth,
							true,
							settings.displayTime.showSeconds,
						)}
					</div>
				</div>

				<div className="pt-stat">
					<div className="pt-stat__label">Per day average</div>
					<div className="pt-stat__value">
						{humanReadableTime(
							settings.displayTime.showTimeInHours,
							averages.averagePerDay,
							true,
							settings.displayTime.showSeconds,
						)}
					</div>
				</div>
			</div>
		</FocusableExt>
	);
};
