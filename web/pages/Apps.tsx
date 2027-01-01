import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { APP_META, api, type ConsoleData } from "../lib/api.ts";
import { relativeTime } from "../lib/time.ts";

export function Apps({
	data,
	onChange,
}: {
	data: ConsoleData;
	onChange: (next: ConsoleData) => void;
}) {
	const [error, setError] = useState("");
	const [pending, setPending] = useState<string | null>(null);

	const revoke = async (id: string) => {
		setError("");
		try {
			await api("/api/apps/" + encodeURIComponent(id), { method: "DELETE" });
			onChange({
				...data,
				apps: data.apps.map((a) =>
					a.id === id ? { ...a, connected: false, connectedAt: null, expiresAt: null } : a,
				),
			});
			setPending(null);
		} catch (err) {
			setError(err instanceof Error ? err.message : "撤销失败");
		}
	};

	return (
		<div className="stack">
			<header className="hero compact">
				<p className="kicker">访问</p>
				<h1>应用</h1>
				<p className="lede">授权过的应用可以用你的 Caelune 身份登录</p>
			</header>
			{error && <p className="err banner">{error}</p>}
			<div className="app-list">
				{data.apps.map((app) => {
					const meta = APP_META[app.id];
					return (
						<section key={app.id} className="panel app-card">
							<div className="app-tile">
								<div className="app-mark lg">{app.name.slice(0, 1)}</div>
								<div className="app-copy">
									<p className="app-name">{app.name}</p>
									<p className="app-blurb">{meta?.blurb ?? "Caelune 第一方应用"}</p>
									<p className="row-sub">
										{app.connected
											? `已授权${app.connectedAt ? ` · ${relativeTime(app.connectedAt)}` : ""}`
											: "尚未授权"}
									</p>
								</div>
								<span className={app.connected ? "pill on" : "pill"}>{app.connected ? "已接入" : "未授权"}</span>
							</div>
							<div className="app-actions">
								{meta?.href ? (
									<a className="ghost link" href={meta.href}>
										打开
										<ExternalLink size={14} />
									</a>
								) : null}
								{app.connected ? (
									<button type="button" className="ghost" onClick={() => setPending(app.id)}>
										撤销授权
									</button>
								) : null}
							</div>
							{pending === app.id && (
								<div className="confirm">
									<p>撤销后需要重新登录该应用</p>
									<div>
										<button type="button" className="danger-fill" onClick={() => void revoke(app.id)}>
											确认撤销
										</button>
										<button type="button" className="ghost" onClick={() => setPending(null)}>
											取消
										</button>
									</div>
								</div>
							)}
						</section>
					);
				})}
			</div>
		</div>
	);
}
