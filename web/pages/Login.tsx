import {
	startAuthentication,
	browserSupportsWebAuthn,
} from "@simplewebauthn/browser";
import type { PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/browser";
import { Fingerprint, KeyRound, Loader2, Shield } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Crescent } from "../brand.tsx";
import { ApiError, api } from "../lib/api.ts";

type LoginResult =
	| { user: { id: string; username: string }; mfa?: undefined }
	| { mfa: true; ticket: string; methods: string[] };

export function Login() {
	const params = new URLSearchParams(window.location.search);
	const next = params.get("next");
	const [mode, setMode] = useState<"login" | "register">("login");
	const [username, setUsername] = useState("");
	const [password, setPassword] = useState("");
	const [confirm, setConfirm] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [mfa, setMfa] = useState<{ ticket: string; methods: string[] } | null>(null);
	const [totp, setTotp] = useState("");
	const [recovery, setRecovery] = useState("");
	const [useRecovery, setUseRecovery] = useState(false);
	const [legacyPasskey, setLegacyPasskey] = useState(false);
	const supported = browserSupportsWebAuthn();

	const done = () => window.location.replace(next || "/");

	const submitPassword = async (e: FormEvent) => {
		e.preventDefault();
		setError("");
		if (mode === "register" && password !== confirm) {
			setError("密码不一致");
			return;
		}
		setBusy(true);
		try {
			const path = mode === "register" ? "/api/auth/register" : "/api/auth/login";
			const result = await api<LoginResult>(path, {
				method: "POST",
				body: JSON.stringify({ username: username.trim(), password }),
			});
			if ("mfa" in result && result.mfa) {
				setMfa({ ticket: result.ticket, methods: result.methods });
				return;
			}
			done();
		} catch (err) {
			if (err instanceof ApiError && err.message.includes("未设置密码")) {
				setLegacyPasskey(true);
			}
			setError(err instanceof Error ? err.message : "登录失败");
		} finally {
			setBusy(false);
		}
	};

	const submitTotp = async (e: FormEvent) => {
		e.preventDefault();
		if (!mfa) return;
		setError("");
		setBusy(true);
		try {
			if (useRecovery) {
				await api("/api/auth/mfa/recovery", {
					method: "POST",
					body: JSON.stringify({ ticket: mfa.ticket, code: recovery }),
				});
			} else {
				await api("/api/auth/mfa/totp", {
					method: "POST",
					body: JSON.stringify({ ticket: mfa.ticket, code: totp }),
				});
			}
			done();
		} catch (err) {
			setError(err instanceof Error ? err.message : "验证失败");
		} finally {
			setBusy(false);
		}
	};

	const submitPasskeyMfa = async () => {
		if (!mfa) return;
		setError("");
		setBusy(true);
		try {
			const begin = await api<{ challengeId: string; options: PublicKeyCredentialRequestOptionsJSON }>(
				"/api/auth/mfa/passkey/begin",
				{ method: "POST", body: JSON.stringify({ ticket: mfa.ticket }) },
			);
			const response = await startAuthentication({ optionsJSON: begin.options });
			await api("/api/auth/mfa/passkey/finish", {
				method: "POST",
				body: JSON.stringify({ ticket: mfa.ticket, challengeId: begin.challengeId, response }),
			});
			done();
		} catch (err) {
			setError(err instanceof Error ? err.message : "通行密钥验证失败");
		} finally {
			setBusy(false);
		}
	};

	const submitLegacyPasskey = async () => {
		setError("");
		setBusy(true);
		try {
			const begin = await api<{
				flow: "login";
				challengeId: string;
				options: PublicKeyCredentialRequestOptionsJSON;
			}>("/api/auth/begin", {
				method: "POST",
				body: JSON.stringify({ username: username.trim() }),
			});
			const response = await startAuthentication({ optionsJSON: begin.options });
			await api("/api/auth/finish", {
				method: "POST",
				body: JSON.stringify({ challengeId: begin.challengeId, response }),
			});
			done();
		} catch (err) {
			setError(err instanceof Error ? err.message : "通行密钥登录失败");
		} finally {
			setBusy(false);
		}
	};

	if (mfa) {
		const hasTotp = mfa.methods.includes("totp");
		const hasPasskey = mfa.methods.includes("passkey");
		return (
			<div className="stage">
				<div className="glow" />
				<div className="login-card">
					<div className="mark">
						<Shield size={18} />
					</div>
					<h1>两步验证</h1>
					{hasTotp && (
						<form onSubmit={(e) => void submitTotp(e)}>
							{useRecovery ? (
								<input
									value={recovery}
									onChange={(e) => setRecovery(e.target.value)}
									placeholder="恢复码"
									autoFocus
									disabled={busy}
								/>
							) : (
								<input
									value={totp}
									onChange={(e) => setTotp(e.target.value.replace(/\D/g, "").slice(0, 6))}
									placeholder="动态口令"
									inputMode="numeric"
									autoComplete="one-time-code"
									autoFocus
									disabled={busy}
								/>
							)}
							<button type="submit" disabled={busy || (useRecovery ? recovery.length < 8 : totp.length !== 6)}>
								{busy ? <Loader2 size={16} className="spin" /> : <KeyRound size={16} />}
								验证
							</button>
						</form>
					)}
					<div className="login-alts">
						{hasPasskey && supported && (
							<button type="button" className="ghost wide" disabled={busy} onClick={() => void submitPasskeyMfa()}>
								<Fingerprint size={16} />
								通行密钥
							</button>
						)}
						{hasTotp && (
							<button type="button" className="text-btn" onClick={() => setUseRecovery(!useRecovery)}>
								{useRecovery ? "动态口令" : "恢复码"}
							</button>
						)}
						<button
							type="button"
							className="text-btn"
							onClick={() => {
								setMfa(null);
								setTotp("");
								setRecovery("");
							}}
						>
							返回
						</button>
					</div>
					{error && <p className="err">{error}</p>}
				</div>
			</div>
		);
	}

	return (
		<div className="stage">
			<div className="glow" />
			<div className="login-card">
				<div className="mark">
					<Crescent />
				</div>
				<h1>Caelune Account</h1>
				<div className="mode-switch">
					<button type="button" className={mode === "login" ? "tab on" : "tab"} onClick={() => setMode("login")}>
						登录
					</button>
					<button
						type="button"
						className={mode === "register" ? "tab on" : "tab"}
						onClick={() => setMode("register")}
					>
						注册
					</button>
				</div>
				<form onSubmit={(e) => void submitPassword(e)}>
					<input
						value={username}
						onChange={(e) => setUsername(e.target.value)}
						placeholder="用户名"
						autoComplete="username"
						autoFocus
						minLength={3}
						maxLength={32}
						disabled={busy}
					/>
					<input
						type="password"
						value={password}
						onChange={(e) => setPassword(e.target.value)}
						placeholder="密码"
						autoComplete={mode === "register" ? "new-password" : "current-password"}
						minLength={8}
						disabled={busy}
					/>
					{mode === "register" && (
						<input
							type="password"
							value={confirm}
							onChange={(e) => setConfirm(e.target.value)}
							placeholder="确认密码"
							autoComplete="new-password"
							minLength={8}
							disabled={busy}
						/>
					)}
					<button type="submit" disabled={busy || username.trim().length < 3 || password.length < 8}>
						{busy ? <Loader2 size={16} className="spin" /> : null}
						{mode === "register" ? "注册" : "登录"}
					</button>
				</form>
				{legacyPasskey && supported && (
					<button type="button" className="ghost wide" disabled={busy} onClick={() => void submitLegacyPasskey()}>
						<Fingerprint size={16} />
						通行密钥登录
					</button>
				)}
				{error && <p className="err">{error}</p>}
			</div>
		</div>
	);
}
