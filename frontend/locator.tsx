import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { DEFAULTS, type PlayTimeSettings } from "./app/settings";
import type { Locator, LocatorDependencies } from "./app/system";
import type { JSX } from "react";
import { playTimeCss } from "./styles/css";
import { findClass } from "./shim/decky-ui";

/** Steam's own class names are hashed and change between updates, so look them up at runtime. */
function themedCss() {
	const sel = (name: string) => {
		const found = findClass(name);

		return found ? `.${found}` : ".pt-no-such-class";
	};

	return playTimeCss
		.split("__TITLE__").join(sel("PanelSectionTitle"))
		.split("__FIELD__").join(sel("Field"));
}

const LocatorContext = createContext<Locator | null>(null);

interface LocatorProviderProperties {
	children: JSX.Element;
}

export const LocatorProvider: React.FC<
	LocatorDependencies & LocatorProviderProperties
> = ({ children, ...deps }) => {
	const [isLoaded, setIsLoaded] = useState(false);
	const [currentSettings, setCurrentSettings] =
		useState<PlayTimeSettings>(DEFAULTS);

	useEffect(() => {
		setIsLoaded(false);

		deps.settings.get().then((it) => {
			setCurrentSettings(it);
			setIsLoaded(true);
		});
	}, []);

	const locator: Locator = useMemo(
		() => ({
			...deps,
			currentSettings: currentSettings,
			setCurrentSettings,
		}),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[
			currentSettings,
			setCurrentSettings,
			deps.reports,
			deps.settings,
			deps.sessionPlayTime,
			deps.timeManipulation,
			deps.trackingService,
			deps.associationService,
		],
	);

	if (!isLoaded) {
		return <div />;
	}

	return (
		<LocatorContext.Provider value={locator}>
			{/* Rendered with the page so the styles land in whichever Steam window shows it. */}
			<style id="playTimeStyle">{themedCss()}</style>
			{children}
		</LocatorContext.Provider>
	);
};

export const useLocator = () => {
	const locator = useContext(LocatorContext);

	if (!locator) {
		throw new Error("Locator not found");
	}

	return locator;
};
