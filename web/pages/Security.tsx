import { ExternalLink, KeyRound, Loader2 } from "lucide-react";
import { useState } from "react";
import { api, type ConsoleData } from "../lib/api.ts";
import { QrCode } from "../lib/qr.tsx";
import { Passkeys } from "./Passkeys.tsx";

type PendingTotp = { secret: string; otpauth: string; authUrl: string };

export function Security({
	data,
	onChange,
}: {
	data: ConsoleData;
	onChange: (next: ConsoleData) => void;
}) {
	const [pwCurrent, setPwCurrent] = useState("");
	const [pwNext, setPwNext] = useState("");
	const [pwBusy, setPwBusy] = useState(false);
	const [pwMsg, setPwMsg] = useState("");
	const [error, setError] = useState("");
	const [pending, setPending] = useState<PendingTotp | null>(null);
	const [code, setCode] = useState("");
	const [recovery, setRecovery] = useState<string[] | null>(null);
	const [disablePw, setDisablePw] = useState("");
	const [confirmDisable, setConfirmDisable] = useState(false);

	const setPassword = async () => {
		setError("");
		setPwMsg("");
		setPwBusy(true);
		try {
			await api("/api/password", {
				method: "POST",
				body: JSON.stringify({ current: pwCurrent, next: pwNext }),
			});
			onChange({ ...data, user: { ...data.user, hasPassword: true } });
			setPwCurrent("");
			setPwNext("");
			setPwMsg(data.user.hasPassword ? "密码已更改" : "密码已设置");
		} catch (err) {
			setError(err instanceof Error ? err.message : "操作失败");
		} finally {
			setPwBusy(false);
		}
	};

	const startTotp = async () => {
		setError("");
		try {
			const next = await api<PendingTotp>("/api/totp/begin", { method: "POST" });
			setPending(next);
			setRecovery(null);
			setCode("");
		} catch (err) {
			setError(err instanceof Error ? err.message : "操作失败");
		}
	};

	const confirmTotp = async () => {
		setError("");
		try {
			const done = await api<{ recoveryCodes: string[] }>("/api/totp/confirm", {
				method: "POST",
				body: JSON.stringify({ code }),
			});
			onChange({ ...data, user: { ...data.user, totpEnabled: true } });
			setPending(null);
			setCode("");
			setRecovery(done.recoveryCodes);
		} catch (err) {
			setError(err instanceof Error ? err.message : "验证失败");
		}
	};

	const disableTotp = async () => {
		setError("");
		try {
			await api("/api/totp/disable", {
				method: "POST",
				body: JSON.stringify({ password: disablePw }),
			});
			onChange({ ...data, user: { ...data.user, totpEnabled: false } });
			setConfirmDisable(false);
			setDisablePw("");
		} catch (err) {
			setError(err instanceof Error ? err.message : "操作失败");
		}
	};

	return (
		<div className="stack">
			<header className="hero compact">
				<h1>安全</h1>
			</header>
			{error && <p className="err banner">{error}</p>}
			{!data.user.hasPassword && <p className="err banner">未设置密码</p>}

			<section className="panel">
				<div className="panel-head">
					<h2>密码</h2>
				</div>
				<div className="pad">
					<form
						className="stack-form"
						onSubmit={(e) => {
							e.preventDefault();
							void setPassword();
						}}
					>
						{data.user.hasPassword && (
							<input
								type="password"
								value={pwCurrent}
								onChange={(e) => setPwCurrent(e.target.value)}
								placeholder="当前密码"
								autoComplete="current-password"
							/>
						)}
						<input
							type="password"
							value={pwNext}
							onChange={(e) => setPwNext(e.target.value)}
							placeholder={data.user.hasPassword ? "新密码" : "密码"}
							autoComplete="new-password"
							minLength={8}
						/>
						<button type="submit" className="primary" disabled={pwBusy || pwNext.length < 8}>
							{pwBusy ? <Loader2 size={16} className="spin" /> : null}
							{data.user.hasPassword ? "更改" : "设置"}
						</button>
						{pwMsg && <p className="hint">{pwMsg}</p>}
					</form>
				</div>
			</section>

			<section className="panel">
				<div className="panel-head">
					<h2>动态口令</h2>
					<span className={data.user.totpEnabled ? "pill on" : "pill"}>
						{data.user.totpEnabled ? "已启用" : "未启用"}
					</span>
				</div>
				<div className="pad">
					{recovery && (
						<div className="recovery">
							<p className="row-title">恢复码</p>
							<ul className="code-grid">
								{recovery.map((c) => (
									<li key={c}>{c}</li>
								))}
							</ul>
							<button type="button" className="ghost" onClick={() => setRecovery(null)}>
								确定
							</button>
						</div>
					)}
					{pending && (
						<div className="totp-setup">
							<div className="qr-wrap">
								<QrCode value={pending.otpauth} />
							</div>
							<p className="mono secret">{pending.secret}</p>
							<div className="app-actions">
								<a className="ghost link" href={pending.authUrl}>
									Caelune Auth
									<ExternalLink size={14} />
								</a>
								<button
									type="button"
									className="ghost"
									onClick={() => void navigator.clipboard.writeText(pending.otpauth)}
								>
									复制
								</button>
							</div>
							<form
								className="stack-form"
								onSubmit={(e) => {
									e.preventDefault();
									void confirmTotp();
								}}
							>
								<input
									value={code}
									onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
									placeholder="动态口令"
									inputMode="numeric"
									autoComplete="one-time-code"
								/>
								<button type="submit" className="primary" disabled={code.length !== 6}>
									启用
								</button>
							</form>
						</div>
					)}
					{!pending && !data.user.totpEnabled && (
						<button type="button" className="primary" onClick={() => void startTotp()}>
							<KeyRound size={16} />
							绑定
						</button>
					)}
					{data.user.totpEnabled && !pending && (
						<>
							{confirmDisable ? (
								<div className="confirm">
									<input
										type="password"
										value={disablePw}
										onChange={(e) => setDisablePw(e.target.value)}
										placeholder="当前密码"
									/>
									<div>
										<button type="button" className="danger-fill" onClick={() => void disableTotp()}>
											停用
										</button>
										<button type="button" className="ghost" onClick={() => setConfirmDisable(false)}>
											取消
										</button>
									</div>
								</div>
							) : (
								<button type="button" className="ghost" onClick={() => setConfirmDisable(true)}>
									停用
								</button>
							)}
						</>
					)}
				</div>
			</section>

			<section className="panel nested">
				<div className="panel-head">
					<h2>通行密钥</h2>
					<span className="pill">{data.passkeys.length || "无"}</span>
				</div>
				<Passkeys data={data} onChange={onChange} embedded />
			</section>
		</div>
	);
}
