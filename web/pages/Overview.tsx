import { Fingerprint, KeyRound, LayoutGrid, MonitorSmartphone } from "lucide-react";
import { APP_META, type ConsoleData } from "../lib/api.ts";
import type { Route } from "../lib/route.ts";
import { relativeTime } from "../lib/time.ts";

export function Overview({
	data,
	go,
}: {
	data: ConsoleData;
	go: (route: Route) => void;
}) {
	const connected = data.apps.filter((a) => a.connected);
	return (
		<div className="stack">
			<header className="hero">
				{data.user.profile?.picture ? (
					<img className="hero-photo" src={data.user.profile.picture} alt="" />
				) : null}
				<h1>{data.user.profile?.name || data.user.username}</h1>
			</header>
			<div className="metrics">
				<button className="metric" type="button" onClick={() => go("security")}>
					<span className="metric-icon">
						<KeyRound size={18} />
					</span>
					<strong>{data.user.totpEnabled || data.passkeys.length ? "已启用" : "未启用"}</strong>
					<span>两步验证</span>
				</button>
				<button className="metric" type="button" onClick={() => go("sessions")}>
					<span className="metric-icon">
						<MonitorSmartphone size={18} />
					</span>
					<strong>{data.sessions.length}</strong>
					<span>会话</span>
				</button>
				<button className="metric" type="button" onClick={() => go("apps")}>
					<span className="metric-icon">
						<LayoutGrid size={18} />
					</span>
					<strong>{connected.length}</strong>
					<span>应用</span>
				</button>
			</div>
			<section className="panel">
				<div className="panel-head">
					<h2>应用</h2>
					<button type="button" className="text-btn" onClick={() => go("apps")}>
						查看
					</button>
				</div>
				<div className="app-grid">
					{data.apps.map((app) => {
						const meta = APP_META[app.id];
						return (
							<div key={app.id} className="app-tile">
								<div className="app-mark">{app.name.slice(0, 1)}</div>
								<div className="app-copy">
									<p className="app-name">{app.name}</p>
									{meta?.blurb ? <p className="app-blurb">{meta.blurb}</p> : null}
								</div>
								<span className={app.connected ? "pill on" : "pill"}>{app.connected ? "已授权" : "未授权"}</span>
							</div>
						);
					})}
				</div>
			</section>
			<section className="panel">
				<div className="panel-head">
					<h2>会话</h2>
					<button type="button" className="text-btn" onClick={() => go("sessions")}>
						查看
					</button>
				</div>
				<ul className="rows">
					{data.sessions.slice(0, 3).map((s) => (
						<li key={s.id} className="row">
							<span className="row-icon">
								<Fingerprint size={16} />
							</span>
							<div>
								<p className="row-title">
									{s.device}
									{s.current ? <em>当前</em> : null}
								</p>
								<p className="row-sub">{relativeTime(s.createdAt)}</p>
							</div>
						</li>
					))}
				</ul>
			</section>
		</div>
	);
}
