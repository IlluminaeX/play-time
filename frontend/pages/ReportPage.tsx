import { SearchBox } from "../components/SearchBox";
import { SimpleTabs } from "../components/SimpleTabs";
import { useState } from "react";
import { PageWrapper } from "../components/PageWrapper";
import { Tab } from "../components/Tab";
import { ReportMonthly } from "../containers/ReportMonthly";
import { ReportOverall } from "../containers/ReportOverall";
import { ReportPie } from "../containers/ReportPie";
import { ReportWeekly } from "../containers/ReportWeekly";
import { $lastOpenedPage } from "../stores/ui";

export const DetailedPage = () => {
	const [currentTabRoute, setCurrentTabRoute] = useState<ReportPage>(
		$lastOpenedPage.get(),
	);

	const [query, setQuery] = useState("");
	const searching = query.trim() !== "";

	return (
		<PageWrapper>
			<SimpleTabs
				trailing={
					<SearchBox
						value={query}
						placeholder="Search games"
						onChange={setQuery}
					/>
				}
				contentOverride={
					searching ? (
						<Tab>
							<ReportOverall filter={query.trim()} />
						</Tab>
					) : undefined
				}
				activeTab={currentTabRoute}
				onShowTab={(tab: string) => {
					const tabId = tab as ReportPage;

					$lastOpenedPage.set(tabId);

					setCurrentTabRoute(tabId);
				}}
				tabs={[
					{
						title: "All Time",
						content: (
							<Tab>
								<ReportOverall />
							</Tab>
						),
						id: "all-time",
					},
					{
						title: "By Month",
						content: (
							<Tab>
								<ReportMonthly />
							</Tab>
						),
						id: "by-month",
					},
					{
						title: "By Week",
						content: (
							<Tab>
								<ReportWeekly />
							</Tab>
						),
						id: "by-week",
					},
					{
						title: "Pie Chart",
						content: (
							<Tab>
								<ReportPie />
							</Tab>
						),
						id: "pie-chart",
					},
				]}
			/>
		</PageWrapper>
	);
};
