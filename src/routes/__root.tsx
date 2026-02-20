import { createRootRoute, Outlet } from "@tanstack/react-router";
import { lazy, Suspense } from "react";

import "../styles.css";

export const Route = createRootRoute({
	component: RootComponent,
});

const TanStackDevtools = lazy(() =>
	import("@tanstack/react-devtools").then((mod) => ({
		default: mod.TanStackDevtools,
	})),
);

const TanStackRouterDevtoolsPanel = lazy(() =>
	import("@tanstack/react-router-devtools").then((mod) => ({
		default: mod.TanStackRouterDevtoolsPanel,
	})),
);

function RootComponent() {
	return (
		<>
			<Outlet />
			{import.meta.env.DEV ? (
				<Suspense fallback={null}>
					<TanStackDevtools
						config={{
							position: "bottom-right",
						}}
						plugins={[
							{
								name: "TanStack Router",
								render: <TanStackRouterDevtoolsPanel />,
							},
						]}
					/>
				</Suspense>
			) : null}
		</>
	);
}
