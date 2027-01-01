import {
	startAuthentication,
	startRegistration,
	browserSupportsWebAuthn,
} from "@simplewebauthn/browser";
import type {
	PublicKeyCredentialCreationOptionsJSON,
	PublicKeyCredentialRequestOptionsJSON,
} from "@simplewebauthn/browser";
import { Fingerprint, Loader2 } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

type BeginResult =
	| {
			flow: "register";
			challengeId: string;
			options: PublicKeyCredentialCreationOptionsJSON;
	  }
	| {
			flow: "login";
			challengeId: string;
			options: PublicKeyCredentialRequestOptionsJSON;
	  };

async function api<T>(path: string, init?: RequestInit): Promise<T> {
	const res = await fetch(path, {
		credentials: "include",
		headers: { "Content-Type": "application/json" },
		...init,
	});
	const data = (await res.json().catch(() => ({}))) as T & { error?: string };
	if (!res.ok) throw new Error(data.error || `请求失败 ${res.status}`);
	return data;
}

function Crescent({ size = 20 }: { size?: number }) {
	return (
		<svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
			<defs>
				<mask id="caelune-crescent">
					<rect width="24" height="24" fill="white" />
					<circle cx="15.6" cy="8.2" r="6.6" fill="black" />
				</mask>
			</defs>
			<circle cx="12" cy="12" r="9.2" mask="url(#caelune-crescent)" />
		</svg>
	);
}

export function App() {
	const params = new URLSearchParams(window.location.search);
	const next = params.get("next");
	const [username, setUsername] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const supported = browserSupportsWebAuthn();

	useEffect(() => {
		void api<{ user: { id: string; username: string } | null }>("/api/auth/me").then((s) => {
			if (s.user && next) window.location.replace(next);
		});
	}, [next]);

	const submit = async (e: FormEvent) => {
		e.preventDefault();
		setError("");
		setBusy(true);
		try {
			const begin = await api<BeginResult>("/api/auth/begin", {
				method: "POST",
				body: JSON.stringify({ username: username.trim() }),
			});
			const response =
				begin.flow === "register"
					? await startRegistration({ optionsJSON: begin.options })
					: await startAuthentication({ optionsJSON: begin.options });
			await api("/api/auth/finish", {
				method: "POST",
				body: JSON.stringify({ challengeId: begin.challengeId, response }),
			});
			window.location.replace(next || "/");
		} catch (err) {
			setError(err instanceof Error ? err.message : "登录失败");
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className="stage">
			<div className="card">
				<div className="mark">
					<Crescent />
				</div>
				<h1>Caelune Account</h1>
				<p className="sub">用通行密钥登录 Caelune 产品 一份账号走完全部应用</p>
				{!supported && <p className="err">当前浏览器不支持通行密钥</p>}
				<form onSubmit={(e) => void submit(e)}>
					<input
						value={username}
						onChange={(e) => setUsername(e.target.value)}
						placeholder="用户名"
						autoComplete="username webauthn"
						autoFocus
						minLength={3}
						maxLength={32}
						disabled={busy}
					/>
					<button type="submit" disabled={busy || !supported || username.trim().length < 3}>
						{busy ? <Loader2 size={16} className="spin" /> : <Fingerprint size={16} />}
						{busy ? "等待验证" : "继续"}
					</button>
				</form>
				{error && <p className="err">{error}</p>}
				<p className="hint">没有账号时会直接注册 已有账号则验证通行密钥</p>
			</div>
		</div>
	);
}
