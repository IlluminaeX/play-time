import { Router, findClassModule } from "../shim/decky-ui";
import { openPlayTimeWindow } from "../popup/PlayTimeWindow";
import logger from "../utils/logger";
import type { Mountable } from "./system";

const BUTTON_ID = "playtime-nav-button";
const FALLBACK_ID = "playtime-nav-fallback";
const CHECK_INTERVAL_MS = 1500;
/** How long the top bar may stay unfindable (while logged in) before the fallback shows up. */
const GIVE_UP_AFTER_MS = 15_000;
/** The top bar sits at the very top of the window, nothing further down counts as it. */
const TOP_BAR_MAX_TOP_PX = 140;

/** The entries of Steam's top bar, and which of them the PlayTime entry copies and follows. */
interface NavParts {
	/** Which way of finding the bar worked, for the log. */
	strategy: "class-map" | "class-names" | "labels";
	/** Entry the new button is placed after (Community, so it lands before the account name). */
	anchor: HTMLElement;
	/** Entry the new button is copied from: one that isn't highlighted as the current page. */
	template: HTMLElement;
}

type ClassModule = Record<string, string>;

const unique = (values: Array<string | undefined>): string[] => [
	...new Set(values.filter((value): value is string => !!value)),
];

const normalize = (text: string | null | undefined) =>
	(text ?? "").trim().toLowerCase();

const asElements = (list: ArrayLike<Element>): HTMLElement[] =>
	Array.from(list) as HTMLElement[];

/**
 * Steam's class names are minified and change with updates (they used to be the plain words
 * "SuperNav" and "SuperNavMenu", now they are hashes). Millennium keeps a table of both, so ask it,
 * and keep the plain words as a second guess.
 */
function steamNavClasses(): { nav: string[]; entry: string[]; fromMap: boolean } {
	let module: ClassModule | undefined;

	try {
		module = (findClassModule((candidate: ClassModule) =>
			Boolean(candidate?.SuperNav && candidate?.SuperNavMenu),
		) || undefined) as ClassModule | undefined;
	} catch (error) {
		logger.debug("Steam's class table could not be read", error);
	}

	return {
		nav: unique([module?.SuperNav, "SuperNav"]),
		entry: unique([module?.SuperNavMenu, "SuperNavMenu"]),
		fromMap: !!module,
	};
}

/** "Store", "Library" and "Community" as Steam writes them in the user's language. */
function topBarLabels(): { store: string[]; library: string[]; community: string[] } {
	const localize = (token: string): string | undefined => {
		try {
			const manager = (window as unknown as {
				LocalizationManager?: { LocalizeString?: (token: string) => string | undefined };
			}).LocalizationManager;
			const text = manager?.LocalizeString?.(token);

			return text && text !== token ? text : undefined;
		} catch {
			return undefined;
		}
	};

	return {
		store: unique([normalize(localize("#Menu_Store")), "store"]),
		library: unique([normalize(localize("#Menu_Library")), "library"]),
		community: unique([normalize(localize("#Menu_Community")), "community"]),
	};
}

const escapeClass = (doc: Document, name: string) =>
	(doc.defaultView as (Window & { CSS?: { escape?: (value: string) => string } }) | null)
		?.CSS?.escape?.(name) ?? name;

/** The entry that looks like the plain ones (the highlighted "current page" entry has extra classes). */
function plainest(entries: HTMLElement[], preferred?: HTMLElement): HTMLElement {
	const fewest = Math.min(...entries.map((entry) => entry.classList.length));

	if (preferred && preferred.classList.length === fewest) {
		return preferred;
	}

	return entries.find((entry) => entry.classList.length === fewest) ?? entries[0];
}

/** Finds the bar through its class names (Steam's own table first, the old plain names second). */
function findByClasses(doc: Document): NavParts | undefined {
	const classes = steamNavClasses();

	for (const navClass of classes.nav) {
		const nav = doc.querySelector(`.${escapeClass(doc, navClass)}`);

		if (!nav) {
			continue;
		}

		for (const entryClass of classes.entry) {
			const entries = asElements(nav.querySelectorAll(`.${escapeClass(doc, entryClass)}`));

			if (entries.length < 2) {
				continue;
			}

			const labels = topBarLabels();
			const community = entries.find((entry) =>
				labels.community.includes(normalize(entry.textContent)),
			);
			// Without a recognisable Community entry the second to last one is the best guess,
			// the last one is the account name.
			const anchor = community ?? entries[entries.length - 2] ?? entries[0];

			return {
				strategy: classes.fromMap && navClass === classes.nav[0] ? "class-map" : "class-names",
				anchor,
				template: plainest(entries, anchor),
			};
		}
	}

	return undefined;
}

/** The lowest element that contains both of the given ones. */
function commonAncestor(first: Element, second: Element): Element | undefined {
	for (let node: Element | null = first.parentElement; node; node = node.parentElement) {
		if (node.contains(second)) {
			return node;
		}
	}

	return undefined;
}

/**
 * Finds the bar without looking at a single class name: the words "Library" and "Community" sit
 * near the top of the window, and the entries are the children of the element that holds both.
 * This keeps working when Steam renames its classes again.
 */
function findByLabels(doc: Document): NavParts | undefined {
	const labels = topBarLabels();
	const leaves = asElements(doc.querySelectorAll("body *")).filter((element) => {
		if (element.childElementCount > 0) {
			return false;
		}

		const text = normalize(element.textContent);

		if (
			!labels.store.includes(text) &&
			!labels.library.includes(text) &&
			!labels.community.includes(text)
		) {
			return false;
		}

		const box = element.getBoundingClientRect();

		return box.width > 0 && box.height > 0 && box.top < TOP_BAR_MAX_TOP_PX;
	});

	const pick = (names: string[]) => leaves.find((leaf) => names.includes(normalize(leaf.textContent)));
	const library = pick(labels.library);
	const community = pick(labels.community);
	const store = pick(labels.store);
	const [first, second] = [library, community, store].filter(
		(leaf): leaf is HTMLElement => !!leaf,
	);

	if (!first || !second) {
		return undefined;
	}

	const row = commonAncestor(first, second);

	if (!row) {
		return undefined;
	}

	// The entry a label belongs to is the child of the row that contains it.
	const entryOf = (leaf: HTMLElement | undefined) =>
		leaf ? asElements(row.children).find((child) => child.contains(leaf)) : undefined;

	const matched = [store, library, community]
		.map(entryOf)
		.filter((entry): entry is HTMLElement => !!entry);

	if (matched.length < 2) {
		return undefined;
	}

	const anchor = entryOf(community) ?? matched[matched.length - 1];

	return { strategy: "labels", anchor, template: plainest(matched, anchor) };
}

function findNav(doc: Document): NavParts | undefined {
	for (const strategy of [findByClasses, findByLabels]) {
		try {
			const parts = strategy(doc);

			if (parts) {
				return parts;
			}
		} catch (error) {
			logger.debug("A way of finding Steam's top bar failed", error);
		}
	}

	return undefined;
}

/** Puts the new text in the first piece of text of the copied entry, whatever wraps it. */
function setLabel(button: HTMLElement, text: string) {
	const walker = button.ownerDocument.createTreeWalker(button, 4 /* NodeFilter.SHOW_TEXT */);
	let replaced = false;

	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		if (!node.nodeValue?.trim()) {
			continue;
		}

		node.nodeValue = replaced ? "" : text;
		replaced = true;
	}

	if (!replaced) {
		button.textContent = text;
	}
}

function makeButton(parts: NavParts): HTMLElement {
	const button = parts.template.cloneNode(true) as HTMLElement;

	button.id = BUTTON_ID;
	setLabel(button, "PlayTime");
	button.addEventListener("click", (event) => {
		event.stopPropagation();
		openPlayTimeWindow();
	});

	return button;
}

/** A plain pill at the top of the window, for when the top bar can not be found at all. */
function makeFallbackButton(doc: Document): HTMLElement {
	const button = doc.createElement("div");

	button.id = FALLBACK_ID;
	button.textContent = "PlayTime";
	button.title = "PlayTime (Steam's top bar changed, so this is shown instead)";
	button.style.cssText = [
		"position:fixed",
		"top:6px",
		"left:50%",
		"transform:translateX(-50%)",
		"z-index:2147483647",
		"padding:4px 14px",
		"border-radius:999px",
		"background:rgba(255,255,255,0.14)",
		"color:#fff",
		"font:600 13px sans-serif",
		"cursor:pointer",
		"-webkit-app-region:no-drag",
	].join(";");
	button.addEventListener("mouseenter", () => {
		button.style.background = "rgba(255,255,255,0.24)";
	});
	button.addEventListener("mouseleave", () => {
		button.style.background = "rgba(255,255,255,0.14)";
	});
	button.addEventListener("click", (event) => {
		event.stopPropagation();
		openPlayTimeWindow();
	});

	return button;
}

const isBigPicture = () => !!Router.WindowStore?.GamepadUIMainWindowInstance;
const isLoggedIn = () =>
	!!(window as unknown as { App?: { m_CurrentUser?: { strSteamID?: string } | null } }).App
		?.m_CurrentUser?.strSteamID;

/**
 * Adds a PlayTime entry next to Store / Library / Community in the desktop client's top bar.
 * Steam re-renders that bar whenever the user navigates, so it is put back when it disappears.
 *
 * Steam renames its internals now and then, so the bar is found in more than one way, and if none
 * works the plugin says so in the console and shows a small floating button instead of silently
 * having no way in.
 */
export class DesktopNavButton implements Mountable {
	private timer: ReturnType<typeof setInterval> | undefined;
	/** Since when the bar could not be found, per window. */
	private missingSince = new WeakMap<Document, number>();
	private reported = new WeakSet<Document>();
	private lastStrategy: string | undefined;

	public mount() {
		this.timer = setInterval(() => this.ensureButtons(), CHECK_INTERVAL_MS);
		this.ensureButtons();
	}

	private windows(): Array<{ BrowserWindow?: Window }> {
		return this.windowStore()?.SteamUIWindows ?? [];
	}

	/**
	 * Only the main client window has the top bar. Steam's other windows never do, so looking there
	 * would end with the floating fallback button sitting on top of them.
	 */
	private mainWindow(): { BrowserWindow?: Window } | undefined {
		return this.windowStore()?.MainWindowInstance ?? this.windows()[0];
	}

	private windowStore() {
		return (Router as unknown as {
			WindowStore?: {
				MainWindowInstance?: { BrowserWindow?: Window };
				SteamUIWindows?: Array<{ BrowserWindow?: Window }>;
			};
		}).WindowStore;
	}

	private ensureButtons() {
		// Big Picture has no top bar, it gets the quick access tab instead.
		if (isBigPicture()) {
			return;
		}

		try {
			const doc = this.mainWindow()?.BrowserWindow?.document;

			if (!doc?.body) {
				return;
			}

			if (doc.getElementById(BUTTON_ID)) {
				this.missingSince.delete(doc);
				doc.getElementById(FALLBACK_ID)?.remove();

				return;
			}

			const parts = findNav(doc);

			if (!parts) {
				this.handleMissingNav(doc);

				return;
			}

			parts.anchor.after(makeButton(parts));
			this.missingSince.delete(doc);
			doc.getElementById(FALLBACK_ID)?.remove();

			if (this.lastStrategy !== parts.strategy) {
				this.lastStrategy = parts.strategy;
				logger.info(`Top bar button added (found the bar by ${parts.strategy})`);
			}
		} catch (error) {
			logger.debug("Unable to add the PlayTime nav button", error);
		}
	}

	private handleMissingNav(doc: Document) {
		// Nothing to find on the login screen.
		if (!isLoggedIn()) {
			this.missingSince.delete(doc);

			return;
		}

		const now = Date.now();
		const since = this.missingSince.get(doc) ?? now;

		this.missingSince.set(doc, since);

		if (now - since < GIVE_UP_AFTER_MS) {
			return;
		}

		if (!this.reported.has(doc)) {
			this.reported.add(doc);
			logger.error(
				"Steam's top bar was not found (Steam probably changed it). " +
					"Showing a floating PlayTime button instead; PlayTime also opens from its Millennium settings.",
			);
		}

		if (!doc.getElementById(FALLBACK_ID)) {
			doc.body.appendChild(makeFallbackButton(doc));
		}
	}

	public unMount() {
		if (this.timer !== undefined) {
			clearInterval(this.timer);
			this.timer = undefined;
		}

		for (const window of this.windows()) {
			try {
				const doc = window.BrowserWindow?.document;

				doc?.getElementById(BUTTON_ID)?.remove();
				doc?.getElementById(FALLBACK_ID)?.remove();
			} catch (error) {
				logger.debug("Unable to remove the PlayTime nav button", error);
			}
		}
	}
}
