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
import { useState, type FormEvent } from "react";
import { Crescent } from "../brand.tsx";
import { api } from "../lib/api.ts";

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

export function Login() {
	const params = new URLSearchParams(window.location.search);
	const next = params.get("next");
	const [username, setUsername] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const supported = browserSupportsWebAuthn();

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
			<div className="glow" />
			<div className="login-card">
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
