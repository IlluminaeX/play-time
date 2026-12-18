/**
 * RPC functions of the Lua backend (`backend/rpc_functions.lua`). The build injects a `backend`
 * object that forwards each call to Millennium (see `scripts/build.mjs`).
 */
declare const backend: {
	PlayTimeGetDataDir: () => Promise<string>;
	PlayTimeLoad: (name: string) => Promise<string>;
	PlayTimeSave: (name: string, content: string) => Promise<boolean>;
	PlayTimeExport: (name: string, content: string) => Promise<string>;
	PlayTimeReadImport: (name: string) => Promise<string>;
	PlayTimeListImports: () => Promise<string>;
	PlayTimeHashFile: (path: string) => Promise<string>;
	PlayTimeReadNonSteamPlaytimes: () => Promise<string>;
	PlayTimeOpenDataDir: () => Promise<boolean>;
};
