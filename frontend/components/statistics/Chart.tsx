import { useEffect, useRef } from "react";
import {
	BarController,
	BarElement,
	CategoryScale,
	Chart as ChartJS,
	LinearScale,
	Title,
	Tooltip,
	PieController,
	ArcElement,
	Legend,
	type ChartType,
	type ChartData,
	type ChartOptions,
} from "chart.js";

ChartJS.register(
	BarController,
	BarElement,
	CategoryScale,
	LinearScale,
	Title,
	Tooltip,
	PieController,
	ArcElement,
	Legend,
);

export const CHART_COLORS = {
	primary: "#008ADA",
	secondary: "#FFD500",
	grid: "rgba(255, 255, 255, 0.1)",
	text: "rgba(255, 255, 255, 0.7)",
	transparent: "rgba(0, 0, 0, 0)",
} as const;

const GRID = "rgba(255, 255, 255, 0.07)";

/** Soft vertical gradient for a bar, from its colour at the top to a deeper tone at the base. */
function gradientFor(color: string) {
	return (context: { chart: ChartJS; raw?: unknown }) => {
		const { ctx, chartArea } = context.chart;

		if (!chartArea) {
			return color;
		}

		const gradient = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);

		gradient.addColorStop(0, color);
		gradient.addColorStop(1, `${color}99`);

		return gradient;
	};
}

const isSolidHex = (value: unknown): value is string =>
	typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);

/** One look for every chart: gradient rounded bars, faint dashed guides, no axis lines or vertical grid. */
function enhanceData<TType extends ChartType>(type: TType, data: ChartData<TType>) {
	if (type !== "bar") {
		return data;
	}

	return {
		...data,
		datasets: data.datasets.map((dataset) => {
			const set = dataset as unknown as Record<string, unknown>;
			const stacked = set.stack === "games";
			const background = set.backgroundColor;

			return {
				...dataset,
				barThickness: undefined,
				maxBarThickness: 38,
				barPercentage: 0.72,
				categoryPercentage: 0.9,
				borderRadius: stacked ? 2 : { topLeft: 7, topRight: 7, bottomLeft: 0, bottomRight: 0 },
				borderSkipped: false,
				backgroundColor: stacked
					? background
					: Array.isArray(background)
						? (context: { chart: ChartJS; dataIndex: number }) => {
								const color = background[context.dataIndex];

								return isSolidHex(color) ? gradientFor(color)(context) : color;
							}
						: isSolidHex(background)
							? gradientFor(background)
							: background,
			};
		}),
	} as ChartData<TType>;
}

const NICE_STEPS = [60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200, 86400, 172800, 432000, 864000, 1728000, 4320000];

/** Axis steps that read well as times (15m, 30m, 1h, 2h...) instead of 49m, 1h38m, 2h27m. */
function niceAxis(max: number | undefined) {
	if (!max || max < 60) {
		return undefined;
	}

	const step = NICE_STEPS.find((candidate) => max / candidate <= 5) ?? NICE_STEPS[NICE_STEPS.length - 1];

	return { step, max: Math.ceil(max / step) * step };
}

function enhanceOptions<TType extends ChartType>(options: ChartOptions<TType> | undefined) {
	const source = (options ?? {}) as ChartOptions<"bar">;
	const scales = source.scales ?? {};
	const axis = niceAxis(scales.y?.max as number | undefined);

	return {
		...DEFAULT_CHART_OPTIONS,
		...source,
		layout: { padding: { top: 8, right: 8 } },
		scales: scales.x || scales.y
			? {
					...scales,
					x: {
						...scales.x,
						grid: { display: false },
						border: { display: false },
						ticks: { ...scales.x?.ticks, color: CHART_COLORS.text, font: { size: 12 } },
					},
					y: {
						...scales.y,
						...(axis ? { max: axis.max } : {}),
						grid: { color: GRID, drawTicks: false },
						border: { display: false, dash: [4, 4] },
						ticks: {
							...scales.y?.ticks,
							...(axis ? { stepSize: axis.step, count: undefined } : {}),
							color: CHART_COLORS.text,
							padding: 10,
							font: { size: 12 },
						},
					},
				}
			: scales,
		plugins: {
			...source.plugins,
			tooltip: {
				backgroundColor: "rgba(8, 16, 26, 0.95)",
				borderColor: "rgba(255, 255, 255, 0.15)",
				borderWidth: 1,
				cornerRadius: 10,
				padding: 12,
				titleColor: "#fff",
				bodyColor: "rgba(255, 255, 255, 0.85)",
				...source.plugins?.tooltip,
			},
		},
	} as ChartOptions<TType>;
}

export const DEFAULT_CHART_OPTIONS: ChartOptions = {
	responsive: true,
	maintainAspectRatio: false,
	animation: {
		duration: 300,
	},
} as const;

interface ChartProps<TType extends ChartType = ChartType> {
	type: TType;
	data: ChartData<TType>;
	options?: ChartOptions<TType>;
	style?: React.CSSProperties;
	height?: number;
}

export function Chart<TType extends ChartType = ChartType>({
	type,
	data,
	options,
	style,
	height = 300,
}: ChartProps<TType>) {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const chartRef = useRef<ChartJS<TType> | null>(null);

	useEffect(() => {
		const canvas = canvasRef.current;

		if (!canvas) {
			return;
		}

		const ctx = canvas.getContext("2d");

		if (!ctx) {
			return;
		}

		chartRef.current = new ChartJS(ctx, {
			type,
			data: enhanceData(type, data),
			options: enhanceOptions(options),
		});

		return () => {
			if (chartRef.current) {
				chartRef.current.destroy();
				chartRef.current = null;
			}
		};
	}, [type]);

	useEffect(() => {
		const chart = chartRef.current;

		if (!chart) {
			return;
		}

		chart.data = enhanceData(type, data);
		chart.options = enhanceOptions(options);

		chart.update("none");
	}, [data, options]);

	return <canvas ref={canvasRef} style={style} height={height} />;
}
