import { Focusable, Router, findClass, findSP } from "../shim/decky-ui";
import { isNil } from "es-toolkit";
import { useEffect } from "react";
import { ControllerInputGamepadButton } from "../constants";

async function focusOnCurrentActiveTab(): Promise<boolean> {
	return new Promise((resolve) => {
		const selectedClass = findClass("Selected");
		const selectedTab = (
			findSP()?.document ?? document
		).querySelector(selectedClass ? `.${selectedClass}` : "[class*=\"_Selected_\"]");

		if (isNil(selectedTab)) {
			resolve(false);

			return;
		}

		(selectedTab as HTMLElement).focus();

		queueMicrotask(() => {
			resolve(true);
		});
	});
}

export const Pager: React.FC<{
	currentText: string;
	onNext: () => void;
	onPrev: () => void;
	hasNext: boolean;
	hasPrev: boolean;
	prevKey?: "l2";
	nextKey?: "r2";
	isEnabledChangePagesWithTriggers?: boolean;
}> = ({
	currentText,
	prevKey = "l2",
	hasNext,
	hasPrev,
	onNext,
	onPrev,
	nextKey = "r2",
	isEnabledChangePagesWithTriggers = false,
}) => {
	useEffect(() => {
		if (!isEnabledChangePagesWithTriggers) {
			return;
		}

		const unregisterRegisterForInputEvent =
			SteamClient.Input.RegisterForControllerInputMessages(
				async (_controllerIndex, gamepadButton, isPressed) => {
					if (!isPressed) {
						return;
					}

					// NOTE(ynhhoJ): Aproximative value
					const isLeftTriggerPressed =
						ControllerInputGamepadButton.GAMEPAD_BUTTON_LTRIGGER ===
						gamepadButton;

					if (isLeftTriggerPressed && hasPrev) {
						await focusOnCurrentActiveTab();

						onPrev();
					}

					const isRightTriggerPressed =
						ControllerInputGamepadButton.GAMEPAD_BUTTON_RTRIGGER ===
						gamepadButton;

					if (isRightTriggerPressed && hasNext) {
						await focusOnCurrentActiveTab();

						onNext();
					}
				},
			);

		return () => {
			unregisterRegisterForInputEvent?.unregister();
		};
	}, [isEnabledChangePagesWithTriggers, hasNext, hasPrev, onNext, onPrev]);

	// Controller button glyphs only make sense in Big Picture.
	const showGlyphs =
		isEnabledChangePagesWithTriggers &&
		!!Router.WindowStore?.GamepadUIMainWindowInstance;

	return (
		<Focusable
			className="pt-pager"
			flow-children="horizontal"
		>
			{prevKey && showGlyphs && (
				<img
					src={`/steaminputglyphs/sd_${prevKey}.svg`}
					alt={prevKey}
					style={{
						opacity: hasPrev ? 1 : 0.5,
						width: "32px",
						height: "32px",
						position: "absolute",
						left: "2.8vw",
					}}
				/>
			)}

			<button type="button" className="pt-pager__btn" disabled={!hasPrev} onClick={onPrev}>
				‹
			</button>

			<div className="pt-pager__title">{currentText}</div>

			<button type="button" className="pt-pager__btn" disabled={!hasNext} onClick={onNext}>
				›
			</button>

			{nextKey && showGlyphs && (
				<img
					src={`/steaminputglyphs/sd_${nextKey}.svg`}
					alt={nextKey}
					style={{
						opacity: hasNext ? 1 : 0.5,
						width: "32px",
						height: "32px",
						position: "absolute",
						right: "2.8vw",
					}}
				/>
			)}
		</Focusable>
	);
};
