import { useEffect, useState } from "react";
import { Crescent } from "../brand.tsx";
import { API, api } from "../lib/api.ts";

export function Consent() {
	const params = new URLSearchParams(window.location.search);
	const clientId = params.get("client_id") ?? "";
	const [name, setName] = useState("");
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		if (!clientId) {
			setError("请求无效");
			return;
		}
		void api<{ id: string; name: string }>(API.oauthClient(clientId))
			.then((c) => setName(c.name))
			.catch((err) => setError(err instanceof Error ? err.message : "请求无效"));
	}, [clientId]);

	const decide = async (allow: boolean) => {
		setBusy(true);
		setError("");
		try {
			const done = await api<{ redirect: string }>(API.consent, {
				method: "POST",
				body: JSON.stringify({
					allow,
					clientId,
					redirectUri: params.get("redirect_uri") ?? "",
					state: params.get("state") ?? "",
					codeChallenge: params.get("code_challenge") ?? "",
					scope: params.get("scope") ?? "",
					nonce: params.get("nonce"),
				}),
			});
			window.location.replace(done.redirect);
		} catch (err) {
			setError(err instanceof Error ? err.message : "操作失败");
			setBusy(false);
		}
	};

	return (
		<div className="stage">
			<div className="glow" />
			<div className="login-card">
				<div className="mark">
					<Crescent size={22} />
				</div>
				<h1>授权</h1>
				<p className="sub">{name ? `${name} 请求访问账号` : "正在确认应用"}</p>
				{error ? <p className="err banner">{error}</p> : null}
				<div className="consent-actions">
					<button type="button" className="primary" disabled={busy || !name} onClick={() => void decide(true)}>
						允许
					</button>
					<button type="button" className="ghost wide" disabled={busy} onClick={() => void decide(false)}>
						拒绝
					</button>
				</div>
			</div>
		</div>
	);
}
