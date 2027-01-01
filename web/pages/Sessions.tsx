import { MonitorSmartphone } from "lucide-react";
import { useState } from "react";
import { api, type ConsoleData } from "../lib/api.ts";
import { relativeTime } from "../lib/time.ts";

export function Sessions({
	data,
	onChange,
	onSignOut,
}: {
	data: ConsoleData;
	onChange: (next: ConsoleData) => void;
	onSignOut: () => void;
}) {
	const [error, setError] = useState("");
	const others = data.sessions.filter((s) => !s.current).length;

	const revoke = async (id: string, current: boolean) => {
		setError("");
		try {
			const res = await api<{ signedOut?: boolean }>("/api/sessions/" + encodeURIComponent(id), {
				method: "DELETE",
			});
			if (current || res.signedOut) {
				onSignOut();
				return;
			}
			onChange({ ...data, sessions: data.sessions.filter((s) => s.id !== id) });
		} catch (err) {
			setError(err instanceof Error ? err.message : "操作失败");
		}
	};

	const revokeOthers = async () => {
		setError("");
		try {
			await api("/api/sessions/revoke-others", { method: "POST" });
			onChange({ ...data, sessions: data.sessions.filter((s) => s.current) });
		} catch (err) {
			setError(err instanceof Error ? err.message : "操作失败");
		}
	};

	return (
		<div className="stack">
			<header className="hero compact">
				<div className="hero-row">
					<h1>会话</h1>
					<button type="button" className="ghost" disabled={others === 0} onClick={() => void revokeOthers()}>
						注销其他会话
					</button>
				</div>
			</header>
			{error && <p className="err banner">{error}</p>}
			<section className="panel">
				<ul className="rows">
					{data.sessions.map((s) => (
						<li key={s.id} className="row">
							<span className="row-icon">
								<MonitorSmartphone size={16} />
							</span>
							<div className="grow">
								<p className="row-title">
									{s.device}
									{s.current ? <em>当前</em> : null}
								</p>
								<p className="row-sub">{relativeTime(s.createdAt)}</p>
							</div>
							<button
								type="button"
								className="ghost"
								onClick={() => void revoke(s.id, s.current)}
							>
								{s.current ? "注销" : "终止"}
							</button>
						</li>
					))}
				</ul>
			</section>
		</div>
	);
}
