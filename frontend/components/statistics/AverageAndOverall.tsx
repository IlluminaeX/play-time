import { useLocator } from "../../locator";
import { humanReadableTime } from "../../utils/formatters";
import { isBefore, isSameDay, startOfDay } from "date-fns";
import type { FC } from "react";
import { FocusableExt } from "../FocusableExt";

export const AverageAndOverall: FC<{ statistics: DailyStatistics[] }> = (
	props,
) => {
	const { currentSettings: settings } = useLocator();
	const overall = props.statistics
		.map((it) => it.total)
		.reduce((a, c) => a + c, 0);
	const today = startOfDay(new Date());
	const daysPassed = props.statistics.filter(
		(it) =>
			isSameDay(it.date, startOfDay(today)) ||
			isBefore(it.date, startOfDay(today)),
	).length;
	const average = overall / daysPassed;

	return (
		<FocusableExt>
			<div className="pt-stats">
				<div className="pt-stat">
					<div className="pt-stat__label">Daily average</div>
					<div className="pt-stat__value">{humanReadableTime(
							settings.displayTime.showTimeInHours,
							average,
							true,
							settings.displayTime.showSeconds,
						)}</div>
				</div>

				<div className="pt-stat">
					<div className="pt-stat__label">Overall</div>
					<div className="pt-stat__value">{humanReadableTime(
							settings.displayTime.showTimeInHours,
							overall,
							true,
							settings.displayTime.showSeconds,
						)}</div>
				</div>
			</div>
		</FocusableExt>
	);
};
