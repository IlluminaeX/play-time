import type { CSSProperties } from "react";
import { Router } from "../shim/decky-ui";

interface PageWrapperProperties {
	children: React.ReactNode;
	style?: CSSProperties;
}

export const PageWrapper: React.FC<PageWrapperProperties> = ({
	children,
	style,
}) => {
	return (
		<div
			className="pt-page"
			style={{
				// Big Picture draws its own header over the page, the desktop popout does not.
				marginTop: Router.WindowStore?.GamepadUIMainWindowInstance ? "40px" : "0px",
				height: "100%",
				// The desktop popout shows the Steam theme as it is, only Big Picture dims it.
				background: Router.WindowStore?.GamepadUIMainWindowInstance
					? "#0005"
					: undefined,
				...style,
			}}
		>
			{children}
		</div>
	);
};
