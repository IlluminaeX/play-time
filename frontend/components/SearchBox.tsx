import { FaSearch, FaTimes } from "react-icons/fa";

const STYLES = `
	.playtime-search { position: relative; flex: 0 0 240px; margin-left: auto; display: flex; align-items: center; }
	.playtime-search__icon { position: absolute; left: 12px; font-size: 13px; color: rgba(255, 255, 255, 0.55); pointer-events: none; }
	.playtime-search__input {
		width: 100%; height: 36px; box-sizing: border-box; padding: 0 34px;
		border: 1px solid rgba(255, 255, 255, 0.14); border-radius: 8px; outline: none;
		background: rgba(0, 0, 0, 0.28); color: #fff; font-family: inherit; font-size: 14px;
		transition: border-color 0.15s, background 0.15s;
	}
	.playtime-search__input::placeholder { color: rgba(255, 255, 255, 0.55); font-style: normal; }
	.playtime-search__input:hover { border-color: rgba(255, 255, 255, 0.28); }
	.playtime-search__input:focus { border-color: rgba(26, 159, 255, 0.85); background: rgba(0, 0, 0, 0.38); }
	.playtime-search__clear {
		position: absolute; right: 6px; width: 24px; height: 24px; padding: 0;
		display: flex; align-items: center; justify-content: center;
		border: none; border-radius: 6px; background: transparent; cursor: pointer;
		color: rgba(255, 255, 255, 0.6); font-size: 12px;
	}
	.playtime-search__clear:hover { background: rgba(255, 255, 255, 0.15); color: #fff; }
`;

interface SearchBoxProperties {
	value: string;
	onChange: (value: string) => void;
	placeholder?: string;
}

export const SearchBox = ({ value, onChange, placeholder }: SearchBoxProperties) => (
	<div className="playtime-search">
		<style>{STYLES}</style>
		<FaSearch className="playtime-search__icon" />
		<input
			className="playtime-search__input"
			type="text"
			value={value}
			placeholder={placeholder}
			onChange={(event) => onChange(event.target.value)}
		/>
		{value !== "" && (
			<button
				type="button"
				className="playtime-search__clear"
				aria-label="Clear search"
				onClick={() => onChange("")}
			>
				<FaTimes />
			</button>
		)}
	</div>
);
