/**
 * SDH-PlayTime was written against `@decky/ui`. Millennium ships the same Steam UI building
 * blocks (it started from the same decky-frontend-lib code), so this module re-exports them under
 * the names the ported code already imports.
 */
export {
	EUIMode,
	ConfirmModal,
	Dropdown,
	Field,
	Menu,
	MenuGroup,
	MenuItem,
	ModalPosition,
	ModalRoot,
	Navigation,
	Router,
	PanelSection,
	PanelSectionRow,
	ScrollPanelGroup,
	SidebarNavigation,
	Tabs,
	TextField,
	afterPatch,
	definePlugin,
	findClass,
	findClassModule,
	findModuleExport,
	findSP,
	showContextMenu,
	showModal,
	staticClasses,
	useParams,
} from "millennium";

export { ButtonItem, DialogButton, Focusable } from "./clickable";

export type {
	DropdownOption,
	Patch,
	SidebarNavigationPage,
} from "millennium";

/** Only the member PlayTime checks, the full enum lives in Steam's own protobuf code. */
export const EResult = { OK: 1 } as const;
