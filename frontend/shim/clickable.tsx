import type { ComponentType, MouseEvent } from "react";
import {
	ButtonItem as SteamButtonItem,
	DialogButton as SteamDialogButton,
	Focusable as SteamFocusable,
	Router,
} from "millennium";

type AnyProps = Record<string, any>;

/**
 * Steam's buttons only react to the mouse through Steam's own focus system, which the desktop
 * popout window is not part of. There the wrapper below catches the click and calls the handler;
 * a click that Steam handles itself as well is only counted once.
 */
const isDesktop = () => !Router.WindowStore?.GamepadUIMainWindowInstance;

const withMouseSupport = <T extends ComponentType<any>>(
	Component: T,
	handlerOf: (props: AnyProps) => ((event: unknown) => void) | undefined,
): T => {
	const Wrapped = (props: AnyProps) => {
		const handler = handlerOf(props);

		if (!handler || props.disabled || !isDesktop()) {
			return <Component {...(props as any)} />;
		}

		let lastHandled = 0;
		const once = (event: unknown) => {
			const now = Date.now();

			if (now - lastHandled > 150) {
				lastHandled = now;
				handler(event);
			}
		};

		const inner: AnyProps = { ...props };

		if (props.onClick) {
			inner.onClick = once;
		}

		if (props.onActivate) {
			inner.onActivate = once;
		}

		return (
			<span
				style={{ display: "contents" }}
				onClick={(event: MouseEvent) => {
					if (!(event.target as HTMLElement).closest("[data-playtime-skip]")) {
						once(event);
					}
				}}
			>
				<Component {...(inner as any)} />
			</span>
		);
	};

	return Wrapped as unknown as T;
};

export const DialogButton = withMouseSupport(SteamDialogButton, (p) => p.onClick);
export const ButtonItem = withMouseSupport(SteamButtonItem, (p) => p.onClick);
export const Focusable = withMouseSupport(SteamFocusable, (p) => p.onActivate ?? p.onClick);
