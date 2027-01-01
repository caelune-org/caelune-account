import { Fingerprint, KeyRound, LayoutGrid, MonitorSmartphone } from "lucide-react";
import { APP_META, type ConsoleData } from "../lib/api.ts";
import type { Route } from "../lib/route.ts";
import { greeting, relativeTime } from "../lib/time.ts";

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
				<p className="kicker">控制台</p>
				<h1>
					{greeting()}
					<span className="hero-name"> {data.user.username}</span>
				</h1>
				<p className="lede">这是你的 Caelune 身份中心 管理密码 第二步验证 会话和已授权应用</p>
			</header>
			<div className="metrics">
				<button className="metric" type="button" onClick={() => go("security")}>
					<span className="metric-icon">
						<KeyRound size={18} />
					</span>
					<strong>{data.user.totpEnabled || data.passkeys.length ? "开" : "关"}</strong>
					<span>第二步验证</span>
				</button>
				<button className="metric" type="button" onClick={() => go("sessions")}>
					<span className="metric-icon">
						<MonitorSmartphone size={18} />
					</span>
					<strong>{data.sessions.length}</strong>
					<span>活跃会话</span>
				</button>
				<button className="metric" type="button" onClick={() => go("apps")}>
					<span className="metric-icon">
						<LayoutGrid size={18} />
					</span>
					<strong>{connected.length}</strong>
					<span>已授权应用</span>
				</button>
			</div>
			<section className="panel">
				<div className="panel-head">
					<h2>应用</h2>
					<button type="button" className="text-btn" onClick={() => go("apps")}>
						全部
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
									<p className="app-blurb">{meta?.blurb ?? "Caelune 第一方应用"}</p>
								</div>
								<span className={app.connected ? "pill on" : "pill"}>{app.connected ? "已接入" : "未授权"}</span>
							</div>
						);
					})}
				</div>
			</section>
			<section className="panel">
				<div className="panel-head">
					<h2>最近会话</h2>
					<button type="button" className="text-btn" onClick={() => go("sessions")}>
						管理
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
									{s.current ? <em>当前设备</em> : null}
								</p>
								<p className="row-sub">{relativeTime(s.createdAt)} 登录</p>
							</div>
						</li>
					))}
				</ul>
			</section>
		</div>
	);
}
