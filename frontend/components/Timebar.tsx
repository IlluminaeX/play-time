import { useLocator } from "../locator";
import { humanReadableTime } from "../utils/formatters";
import { memo } from "react";

interface TimebarProps {
	time: number;
	allTime: number;
	/** Scale the bar against the biggest game instead of the total, so the top game fills it. */
	max?: number;
}

export const Timebar = memo<TimebarProps>(function Timebar({ time, allTime, max }) {
	const { currentSettings: settings } = useLocator();
	const base = max ?? allTime;
	const barWidth = base !== 0 ? `${Math.max((time / base) * 100, time > 0 ? 1.5 : 0)}%` : "0%";

	return (
		<>
			<div className="pt-bar">
				<div className="pt-bar__fill" style={{ width: barWidth }} />
			</div>
			<span className="pt-row__time">
				{humanReadableTime(
					settings.displayTime.showTimeInHours,
					time,
					true,
					settings.displayTime.showSeconds,
				)}
			</span>
		</>
	);
});
