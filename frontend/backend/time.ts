const pad = (value: number, length = 2) => `${value}`.padStart(length, "0");

/** `YYYY-MM-DD` in local time. */
export function toDateKey(date: Date): string {
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** `YYYY-MM-DDTHH:mm:ss` in local time (same shape the Python backend wrote with `isoformat()`). */
export function toLocalIso(epochSeconds: number): string {
	const date = new Date(epochSeconds * 1000);

	return `${toDateKey(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** Local midnight that starts the day after `epochSeconds`. */
export function nextLocalMidnight(epochSeconds: number): number {
	const date = new Date(epochSeconds * 1000);

	return new Date(
		date.getFullYear(),
		date.getMonth(),
		date.getDate() + 1,
	).getTime() / 1000;
}

/** Parses a `YYYY-MM-DD` string as a local date. */
export function parseDateKey(value: string): Date {
	const [year, month, day] = value.split("-").map(Number);

	return new Date(year, (month ?? 1) - 1, day ?? 1);
}

/** Every `YYYY-MM-DD` from `start` to `end` inclusive. */
export function dateRange(start: string, end: string): string[] {
	const days: string[] = [];
	const cursor = parseDateKey(start);
	const last = parseDateKey(end);

	while (cursor <= last) {
		days.push(toDateKey(cursor));
		cursor.setDate(cursor.getDate() + 1);
	}

	return days;
}
