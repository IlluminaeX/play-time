// Parts of SteamClient that Decky's trimmed-down typings did not cover.
interface SteamClient {
	GameSessions: {
		RegisterForAppLifetimeNotifications(
			callback: (notification: {
				unAppID: number;
				nInstanceID: number;
				bRunning: boolean;
			}) => void,
		): Unregisterable;
	};

	System: {
		OpenFileDialog(prefs: {
			bChooseDirectory?: boolean;
			strInitialFile?: string;
			strTitle?: string;
		}): Promise<string | { result: number; message: string }>;
	};
}
