import { APP_TYPE } from "../../constants";
import { isNil } from "es-toolkit";
import { memo } from "../../utils/memo";

function customCover(gameOverview: ReturnType<typeof appStore.GetAppOverviewByGameID>) {
	const images = appStore.GetCustomVerticalCapsuleURLs(gameOverview) as
		| string[]
		| undefined;

	return images?.find((url) => typeof url === "string" && url !== "")?.replace("undefined", "p");
}

/**
 * The cover Steam itself shows: custom artwork first (set in Steam or by plugins like Easy
 * SteamGrid, for any game), then the regular capsule.
 */
function getGameCoverImage(gameId: string): string | undefined {
	const gameOverview = appStore.GetAppOverviewByGameID(gameId);

	if (isNil(gameOverview)) {
		return undefined;
	}

	const custom = customCover(gameOverview);

	if (custom) {
		return gameOverview.app_type === APP_TYPE.THIRD_PARTY
			? custom.replace("jpg", "png")
			: custom;
	}

	return appStore.GetVerticalCapsuleURLForApp(gameOverview) ?? "";
}

const TWO_MINUTES = 2 * 60 * 1000;
export const getGameCoverImageMemo = memo(
	(gameId: string) => getGameCoverImage(gameId),
	{
		ttl: TWO_MINUTES,
	},
);
