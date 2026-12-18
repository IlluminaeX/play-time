import { useMemo, useState } from "react";

/** One slice: a game (or the rolled-up rest) and its time in seconds. */
export interface DonutSlice {
	id: string;
	name: string;
	seconds: number;
}

/** A cohesive set of bright colours, ordered so neighbouring slices never look alike. */
const PALETTE = [
	"#ff5d73",
	"#ffb84d",
	"#4cd7a0",
	"#4da3ff",
	"#b07cff",
	"#ff7ac6",
	"#3fd4e0",
	"#c6e24d",
	"#ff8a4c",
	"#6c7bff",
	"#34c98a",
	"#e86bff",
];
const OTHER_COLOR = "#5d6b7a";

const SIZE = 360;
const CENTER = SIZE / 2;
const OUTER = 160;
const INNER = 104;
const GROW = 8;

const formatTime = (seconds: number) => {
	const hours = Math.floor(seconds / 3600);
	const minutes = Math.round((seconds % 3600) / 60);

	if (hours === 0) {
		return `${minutes}m`;
	}

	return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}m`;
};

const formatPercent = (share: number) =>
	share >= 0.1 ? `${Math.round(share * 100)}%` : `${(share * 100).toFixed(1)}%`;

const polar = (radius: number, angle: number) => ({
	x: CENTER + radius * Math.cos(angle),
	y: CENTER + radius * Math.sin(angle),
});

/** A ring segment from `start` to `end` (radians). */
function ringPath(start: number, end: number, outer: number, inner: number) {
	// A full circle can not be drawn as one arc, so it is split in two halves.
	const sweep = Math.min(end - start, Math.PI * 2 - 0.0001);
	const stop = start + sweep;
	const large = sweep > Math.PI ? 1 : 0;
	const a = polar(outer, start);
	const b = polar(outer, stop);
	const c = polar(inner, stop);
	const d = polar(inner, start);

	return [
		`M ${a.x} ${a.y}`,
		`A ${outer} ${outer} 0 ${large} 1 ${b.x} ${b.y}`,
		`L ${c.x} ${c.y}`,
		`A ${inner} ${inner} 0 ${large} 0 ${d.x} ${d.y}`,
		"Z",
	].join(" ");
}

export function DonutView({
	slices,
	otherId,
}: {
	slices: DonutSlice[];
	/** Id of the rolled-up "Other" slice, drawn in a neutral colour. */
	otherId?: string;
}) {
	const [active, setActive] = useState<number | null>(null);
	const total = useMemo(() => slices.reduce((sum, slice) => sum + slice.seconds, 0), [slices]);

	const arcs = useMemo(() => {
		let angle = -Math.PI / 2;
		let colorIndex = 0;

		return slices.map((slice) => {
			const share = total > 0 ? slice.seconds / total : 0;
			const start = angle;

			angle += share * Math.PI * 2;

			return {
				slice,
				share,
				start,
				end: angle,
				color: slice.id === otherId ? OTHER_COLOR : PALETTE[colorIndex++ % PALETTE.length],
			};
		});
	}, [slices, total, otherId]);

	const focused = active === null ? null : arcs[active];

	return (
		<div
			style={{
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				gap: "40px",
				flexWrap: "wrap",
				padding: "8px 0 16px",
			}}
		>
			<svg
				width={SIZE}
				height={SIZE}
				viewBox={`0 0 ${SIZE} ${SIZE}`}
				style={{ flex: "0 0 auto", maxWidth: "100%", overflow: "visible" }}
			>
				<circle cx={CENTER} cy={CENTER} r={(OUTER + INNER) / 2} fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth={OUTER - INNER} />
				{arcs.map((arc, index) => (
					<path
						key={arc.slice.id}
						d={ringPath(arc.start, arc.end, active === index ? OUTER + GROW : OUTER, INNER)}
						fill={arc.color}
						opacity={active === null || active === index ? 1 : 0.35}
						style={{ transition: "opacity 120ms, d 120ms", cursor: "pointer" }}
						onMouseEnter={() => setActive(index)}
						onMouseLeave={() => setActive(null)}
					/>
				))}
				<g style={{ pointerEvents: "none" }} textAnchor="middle" fill="#fff">
					{focused ? (
						<>
							<text x={CENTER} y={CENTER - 18} fontSize="13" opacity="0.65">
								{focused.slice.name.length > 24
									? `${focused.slice.name.slice(0, 23)}…`
									: focused.slice.name}
							</text>
							<text x={CENTER} y={CENTER + 14} fontSize="34" fontWeight="700">
								{formatTime(focused.slice.seconds)}
							</text>
							<text x={CENTER} y={CENTER + 38} fontSize="15" fill={focused.color}>
								{formatPercent(focused.share)} of total
							</text>
						</>
					) : (
						<>
							<text x={CENTER} y={CENTER - 18} fontSize="13" opacity="0.65" letterSpacing="1.5">
								TOTAL PLAYTIME
							</text>
							<text x={CENTER} y={CENTER + 18} fontSize="38" fontWeight="700">
								{Math.round(total / 3600).toLocaleString()}h
							</text>
							<text x={CENTER} y={CENTER + 40} fontSize="13" opacity="0.65">
								{slices.length} slices
							</text>
						</>
					)}
				</g>
			</svg>

			<div style={{ display: "flex", flexDirection: "column", gap: "2px", minWidth: "300px", flex: "1 1 300px", maxWidth: "460px" }}>
				{arcs.map((arc, index) => (
					<div
						key={arc.slice.id}
						onMouseEnter={() => setActive(index)}
						onMouseLeave={() => setActive(null)}
						style={{
							display: "grid",
							gridTemplateColumns: "12px 1fr auto 52px",
							alignItems: "center",
							gap: "12px",
							padding: "6px 10px",
							borderRadius: "8px",
							fontSize: "14px",
							background: active === index ? "rgba(255,255,255,0.09)" : "transparent",
							opacity: active === null || active === index ? 1 : 0.5,
							transition: "background 120ms, opacity 120ms",
						}}
					>
						<span style={{ width: 12, height: 12, borderRadius: 3, background: arc.color }} />
						<span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
							{arc.slice.name}
						</span>
						<span style={{ opacity: 0.7, fontVariantNumeric: "tabular-nums" }}>
							{formatTime(arc.slice.seconds)}
						</span>
						<span style={{ textAlign: "right", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
							{formatPercent(arc.share)}
						</span>
					</div>
				))}
			</div>
		</div>
	);
}
