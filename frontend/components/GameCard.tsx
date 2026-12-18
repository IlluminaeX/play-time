import { getGameCoverImageMemo } from "../steam/utils/getGameCoverImage";
import { isNil } from "es-toolkit";
import { cardCss as Card } from "../styles/css";

interface GameCardProperties {
	gameId: string;
	coverScale?: number;
}

const isSteamAppId = (gameId: string) => /^\d{1,9}$/.test(gameId);

/**
 * Layers, top to bottom: the client's cover (png, jpg), Steam's public tall cover and, as the last
 * resort, the wide header image (shown whole, see getGameCoverSize), or the default placeholder for
 * non-Steam shortcuts.
 */
export function getGameCoverImage(gameId: string) {
	const image = getGameCoverImageMemo(gameId);
	const own = isNil(image)
		? "none, none"
		: `url(${image}), url(${image.replace(/\.(png|jpg)/, (_, ext) => (ext === "png" ? ".jpg" : ".png"))})`;

	if (!isSteamAppId(gameId)) {
		return `${own}, url(/images/defaultappimage.png)`;
	}

	const base = `https://cdn.cloudflare.steamstatic.com/steam/apps/${gameId}`;

	return `${own}, url(${base}/library_600x900.jpg), url(${base}/header.jpg)`;
}

/** Matches the layers of getGameCoverImage: covers fill the box, the wide header is shown whole. */
export function getGameCoverSize(gameId: string) {
	return isSteamAppId(gameId) ? "cover, cover, cover, contain" : "cover";
}

export function GameCoverStyle() {
	return <style>{Card}</style>;
}

export function GameCard({ gameId, coverScale = 1 }: GameCardProperties) {
	const url = getGameCoverImage(gameId);

	return (
		<div
			className="cards"
			style={{
				gridTemplateColumns: `repeat(auto-fill, ${60 * coverScale}px)`,
				gridAutoRows: `${90 * coverScale}px`,
			}}
		>
			<div className="card _54PuCatl_tYG836TOs4Mv">
				<div className="main-cover">
					<div className="inline-block cover-background aspect-ratio absolute-full-height unknown-b unknown-a">
						<div
							className="full-width-block opacity-transition"
							style={{
								backgroundImage: url,
								backgroundSize: getGameCoverSize(gameId),
								backgroundPosition: "center",
								backgroundRepeat: "no-repeat",
							}}
						/>
					</div>
				</div>

				<div
					className="background-overlay"
					style={{
						backgroundImage: url,
						backgroundSize: getGameCoverSize(gameId),
								backgroundPosition: "center",
								backgroundRepeat: "no-repeat",
					}}
				/>
			</div>
		</div>
	);
}
