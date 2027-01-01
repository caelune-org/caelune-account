import { useCallback, useEffect, useState } from "react";

export type Route = "overview" | "security" | "sessions" | "apps" | "login";

export function pathToRoute(path: string): Route {
	if (path === "/login") return "login";
	if (path === "/keys" || path === "/security") return "security";
	if (path === "/sessions") return "sessions";
	if (path === "/apps") return "apps";
	return "overview";
}

export function routeToPath(route: Route): string {
	if (route === "login") return "/login";
	if (route === "security") return "/security";
	if (route === "sessions") return "/sessions";
	if (route === "apps") return "/apps";
	return "/";
}

export function useRoute(): [Route, (route: Route) => void] {
	const [route, setRoute] = useState(() => pathToRoute(window.location.pathname));
	useEffect(() => {
		const onPop = () => setRoute(pathToRoute(window.location.pathname));
		window.addEventListener("popstate", onPop);
		return () => window.removeEventListener("popstate", onPop);
	}, []);
	const go = useCallback((next: Route) => {
		const path = routeToPath(next);
		if (path !== window.location.pathname) history.pushState({}, "", path);
		setRoute(next);
	}, []);
	return [route, go];
}
