import { routerHook, toaster } from "millennium";
import { dispatch } from "../backend/api";

export { routerHook, toaster };

/** Receives the props of a route and returns them, possibly with changed children. */
// biome-ignore lint/suspicious/noExplicitAny: mirrors Millennium's route patch signature
export type RoutePatch = (route: any) => any;

/**
 * Decky's `call` forwarded to the Python backend; here it is answered by the TypeScript backend
 * in `frontend/backend` (which persists through the Lua backend).
 */
export function call<Args extends unknown[], Result = void>(
	name: string,
	...args: Args
): Promise<Result> {
	return dispatch(name, args) as Promise<Result>;
}

export enum FileSelectionType {
	FILE = 0,
	FOLDER = 1,
	PATH = 2,
}

/** Native Steam file dialog, shaped like Decky's `openFilePicker`. */
export async function openFilePicker(
	type: FileSelectionType,
	startPath: string,
	_includeFiles?: boolean,
	_includeFolders?: boolean,
	_filter?: unknown,
	_extensions?: string[],
	_showHiddenFiles?: boolean,
	_allowAllFiles?: boolean,
): Promise<{ path: string; realpath: string }> {
	const result = await (SteamClient as unknown as { System: { OpenFileDialog: (p: object) => Promise<string | { message?: string }> } }).System.OpenFileDialog({
		bChooseDirectory: type === FileSelectionType.FOLDER,
		strInitialFile: startPath,
		strTitle: "PlayTime",
	});

	if (typeof result !== "string") {
		throw new Error(result?.message ?? "No file selected");
	}

	return { path: result, realpath: result };
}
