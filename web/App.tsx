import { useCallback, useEffect, useState } from "react";
import { API, api, type ConsoleData } from "./lib/api.ts";
import { useRoute } from "./lib/route.ts";
import { PwaBar } from "./components/PwaBar.tsx";
import { Apps } from "./pages/Apps.tsx";
import { Consent } from "./pages/Consent.tsx";
import { Developers } from "./pages/Developers.tsx";
import { Docs } from "./pages/Docs.tsx";
import { Login } from "./pages/Login.tsx";
import { Overview } from "./pages/Overview.tsx";
import { Profile } from "./pages/Profile.tsx";
import { Security } from "./pages/Security.tsx";
import { Sessions } from "./pages/Sessions.tsx";
import { Shell } from "./shell/Shell.tsx";

export function App() {
	const [route, go] = useRoute();
	const [data, setData] = useState<ConsoleData | null>(null);
	const [ready, setReady] = useState(false);

	const load = useCallback(async () => {
		try {
			const next = await api<ConsoleData>(API.me);
			setData(next);
			return next;
		} catch {
			setData(null);
			return null;
		} finally {
			setReady(true);
		}
	}, []);

	useEffect(() => {
		void load().then((next) => {
			const params = new URLSearchParams(window.location.search);
			const redirect = params.get("next");
			if (next && redirect?.startsWith("/")) {
				window.location.replace(redirect);
				return;
			}
			if (next && window.location.pathname === "/login" && !redirect) {
				history.replaceState({}, "", "/");
				go("overview");
			}
			const path = window.location.pathname;
			if (!next && path !== "/login" && path !== "/docs" && path !== "/docs/") {
				const nextPath = `${path}${window.location.search}`;
				history.replaceState(
					{},
					"",
					`/login${nextPath && nextPath !== "/" ? `?next=${encodeURIComponent(nextPath)}` : ""}`,
				);
				go("login");
			}
		});
	}, []);

	const signOut = async () => {
		await api(API.logout, { method: "POST" }).catch(() => undefined);
		setData(null);
		history.replaceState({}, "", "/login");
		go("login");
	};

	let body;
	if (!ready) {
		body = (
			<div className="boot">
				<div className="boot-orb" />
			</div>
		);
	} else if (route === "docs") {
		body = <Docs />;
	} else if (route === "consent") {
		body = data ? <Consent /> : <Login />;
	} else if (!data || route === "login") {
		body = <Login />;
	} else {
		body = (
			<Shell data={data} route={route} go={go} onSignOut={() => void signOut()}>
				{route === "profile" ? (
					<Profile data={data} onChange={setData} />
				) : route === "security" ? (
					<Security data={data} onChange={setData} />
				) : route === "sessions" ? (
					<Sessions data={data} onChange={setData} onSignOut={() => void signOut()} />
				) : route === "apps" ? (
					<Apps data={data} onChange={setData} />
				) : route === "developers" ? (
					<Developers />
				) : (
					<Overview data={data} go={go} />
				)}
			</Shell>
		);
	}

	return (
		<>
			{body}
			<PwaBar />
		</>
	);
}
