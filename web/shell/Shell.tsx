import { Code2, LayoutDashboard, LayoutGrid, LogOut, MonitorSmartphone, Shield, UserRound } from "lucide-react";
import type { ReactNode } from "react";
import { Crescent } from "../brand.tsx";
import type { ConsoleData } from "../lib/api.ts";
import type { Route } from "../lib/route.ts";

const NAV: { route: Exclude<Route, "login" | "consent" | "docs">; label: string; icon: typeof LayoutDashboard }[] = [
	{ route: "overview", label: "概览", icon: LayoutDashboard },
	{ route: "profile", label: "资料", icon: UserRound },
	{ route: "security", label: "安全", icon: Shield },
	{ route: "sessions", label: "会话", icon: MonitorSmartphone },
	{ route: "apps", label: "应用", icon: LayoutGrid },
	{ route: "developers", label: "开发者", icon: Code2 },
];

export function Shell({
	data,
	route,
	go,
	onSignOut,
	children,
}: {
	data: ConsoleData;
	route: Route;
	go: (route: Route) => void;
	onSignOut: () => void;
	children: ReactNode;
}) {
	return (
		<div className="console">
			<aside className="rail">
				<div className="rail-brand">
					<div className="mark sm">
						<Crescent size={16} />
					</div>
					<div>
						<p className="brand-name">Caelune</p>
						<p className="brand-sub">Account</p>
					</div>
				</div>
				<nav>
					{NAV.map((item) => {
						const Icon = item.icon;
						const active = route === item.route;
						return (
							<button
								key={item.route}
								type="button"
								className={active ? "nav-item on" : "nav-item"}
								onClick={() => go(item.route)}
							>
								<Icon size={16} />
								{item.label}
							</button>
						);
					})}
				</nav>
				<div className="rail-foot">
					<div className="who">
						<span className="avatar">
							{data.user.profile?.picture ? (
								<img src={data.user.profile.picture} alt="" />
							) : (
								(data.user.profile?.name || data.user.username).slice(0, 1).toUpperCase()
							)}
						</span>
						<div>
							<p className="who-name">{data.user.profile?.name || data.user.username}</p>
							<p className="who-sub">账号</p>
						</div>
					</div>
					<button type="button" className="nav-item" onClick={onSignOut}>
						<LogOut size={16} />
						注销
					</button>
				</div>
			</aside>
			<main className="main">
				<div className="mobile-bar">
					<div className="rail-brand">
						<div className="mark sm">
							<Crescent size={16} />
						</div>
						<p className="brand-name">Account</p>
					</div>
					<button type="button" className="icon-btn" onClick={onSignOut} aria-label="注销">
						<LogOut size={16} />
					</button>
				</div>
				<div className="tabs">
					{NAV.map((item) => (
						<button
							key={item.route}
							type="button"
							className={route === item.route ? "tab on" : "tab"}
							onClick={() => go(item.route)}
						>
							{item.label}
						</button>
					))}
				</div>
				{children}
			</main>
		</div>
	);
}
