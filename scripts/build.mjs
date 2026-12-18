// Builds PlayTime in the folder layout Millennium loads plugins from:
//   <plugin>/plugin.json, <plugin>/backend/*.lua, <plugin>/.millennium/Dist/index.js
// Usage: node scripts/build.mjs [--install [pluginsDir]]
import { build } from "esbuild";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";

const PLUGIN_NAME = "playtime";
const root = resolve(".");
const out = join(root, "dist", PLUGIN_NAME);
const { version } = JSON.parse(readFileSync("package.json", "utf8"));

execFileSync(process.execPath, [join("scripts", "build-css.mjs")], { stdio: "inherit" });

// Steam provides React and Millennium's UI API as globals, so those imports are rewritten to them.
const globals = {
	millennium: "window.MILLENNIUM_API",
	react: "window.SP_REACT",
	"react-dom": "window.SP_REACTDOM",
	"react-dom/client": "window.SP_REACTDOM",
};

// Libraries compiled with the automatic JSX runtime (react-icons, ...) need jsx()/jsxs() built on
// Steam's own createElement, bundling React's runtime would pull in a second copy of React.
const jsxRuntime = `(() => {
	const R = window.SP_REACT;
	const jsx = (type, { children, ...props }, key) =>
		R.createElement(type, key === undefined ? props : { ...props, key }, ...(children === undefined ? [] : Array.isArray(children) ? children : [children]));
	return { jsx, jsxs: jsx, jsxDEV: jsx, Fragment: R.Fragment };
})()`;

const steamGlobals = {
	name: "steam-globals",
	setup(b) {
		b.onResolve({ filter: /^(millennium|react|react-dom|react-dom\/client)$/ }, (args) => ({
			path: args.path,
			namespace: "steam-global",
		}));
		b.onLoad({ filter: /.*/, namespace: "steam-global" }, (args) => ({
			contents: `module.exports = ${args.path.startsWith("react/jsx") ? jsxRuntime : globals[args.path]};`,
			loader: "js",
		}));
	},
};

const bundle = await build({
	entryPoints: [join(root, "frontend", "index.tsx")],
	bundle: true,
	write: false,
	format: "iife",
	globalName: "__playtime",
	target: "es2020",
	jsx: "transform",
	jsxFactory: "window.SP_REACT.createElement",
	jsxFragment: "window.SP_REACT.Fragment",
	logLevel: "warning",
	plugins: [steamGlobals],
	tsconfigRaw: { compilerOptions: { jsx: "react", jsxFactory: "window.SP_REACT.createElement", jsxFragmentFactory: "window.SP_REACT.Fragment" } },
});

// The Lua RPCs take one JSON string (the call arguments) and answer with one.
const entry = `let PluginEntryPointMain = function() {
const backend = new Proxy({}, {
	get: (_, name) => async (...args) => {
		const answer = JSON.parse(await __call_server_method__(String(name), { payload: JSON.stringify(args) }));

		if (answer.error) {
			throw new Error(answer.error);
		}

		return answer.value;
	},
});
${bundle.outputFiles[0].text}
return { default: __playtime.default };
};`;

const template = readFileSync(join("scripts", "legacy-template.js"), "utf8");

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, ".millennium", "Dist"), { recursive: true });

writeFileSync(
	join(out, ".millennium", "Dist", "index.js"),
	template.replace("__PLUGIN_NAME__", PLUGIN_NAME).replace("/*__ENTRY__*/", () => entry),
);
cpSync(join(root, "backend"), join(out, "backend"), { recursive: true });
cpSync(join(root, "README.md"), join(out, "README.md"));
writeFileSync(
	join(out, "plugin.json"),
	`${JSON.stringify(
		{
			$schema:
				"https://raw.githubusercontent.com/SteamClientHomebrew/Millennium/main/src/sys/plugin-schema.json",
			name: PLUGIN_NAME,
			common_name: "PlayTime",
			description:
				"Track the time you spend gaming: daily, weekly, monthly and yearly stats, per-game history and a year in review.",
			author: "Ported from SDH-PlayTime (ma3a, Kernel Panic, ynhhoJ)",
			version,
			backendType: "lua",
		},
		null,
		2,
	)}\n`,
);

console.log(`Built ${out}`);

const install = process.argv.indexOf("--install");

if (install !== -1) {
	const plugins =
		process.argv[install + 1] ?? "C:/Program Files (x86)/Steam/millennium/plugins";

	if (!existsSync(plugins)) {
		throw new Error(`Plugins folder not found: ${plugins}`);
	}

	const target = join(plugins, PLUGIN_NAME);

	// Replaces what is inside, the folder itself can be in use (Windows refuses to delete it then).
	if (existsSync(target)) {
		for (const entry of readdirSync(target)) {
			rmSync(join(target, entry), { recursive: true, force: true });
		}
	}

	cpSync(out, target, { recursive: true });
	console.log(`Installed to ${target}. Restart Steam and enable PlayTime in Millennium's settings.`);
}
