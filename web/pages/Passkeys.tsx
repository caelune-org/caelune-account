import { startRegistration } from "@simplewebauthn/browser";
import type { PublicKeyCredentialCreationOptionsJSON } from "@simplewebauthn/browser";
import { KeyRound, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { api, type ConsoleData, type Passkey } from "../lib/api.ts";
import { relativeTime } from "../lib/time.ts";

export function Passkeys({
	data,
	onChange,
	embedded = false,
}: {
	data: ConsoleData;
	onChange: (next: ConsoleData) => void;
	embedded?: boolean;
}) {
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [editing, setEditing] = useState<string | null>(null);
	const [name, setName] = useState("");
	const [pendingDelete, setPendingDelete] = useState<string | null>(null);

	const add = async () => {
		setError("");
		setBusy(true);
		try {
			const begin = await api<{ challengeId: string; options: PublicKeyCredentialCreationOptionsJSON }>(
				"/api/passkeys/begin",
				{ method: "POST" },
			);
			const response = await startRegistration({ optionsJSON: begin.options });
			const done = await api<{ passkey: Passkey }>("/api/passkeys/finish", {
				method: "POST",
				body: JSON.stringify({ challengeId: begin.challengeId, response }),
			});
			onChange({ ...data, passkeys: [done.passkey, ...data.passkeys] });
		} catch (err) {
			setError(err instanceof Error ? err.message : "添加失败");
		} finally {
			setBusy(false);
		}
	};

	const saveName = async (id: string) => {
		const next = name.trim();
		if (!next) return;
		setError("");
		try {
			await api("/api/passkeys/" + encodeURIComponent(id), {
				method: "PATCH",
				body: JSON.stringify({ name: next }),
			});
			onChange({
				...data,
				passkeys: data.passkeys.map((p) => (p.id === id ? { ...p, name: next } : p)),
			});
			setEditing(null);
		} catch (err) {
			setError(err instanceof Error ? err.message : "重命名失败");
		}
	};

	const remove = async (id: string) => {
		setError("");
		try {
			await api("/api/passkeys/" + encodeURIComponent(id), { method: "DELETE" });
			onChange({ ...data, passkeys: data.passkeys.filter((p) => p.id !== id) });
			setPendingDelete(null);
		} catch (err) {
			setError(err instanceof Error ? err.message : "删除失败");
		}
	};

	return (
		<div className={embedded ? "embed" : "stack"}>
			{embedded ? (
				<div className="pad-x pad-bottom">
					<button type="button" className="ghost" onClick={() => void add()} disabled={busy}>
						{busy ? <Loader2 size={16} className="spin" /> : <Plus size={16} />}
						添加通行密钥
					</button>
				</div>
			) : (
				<header className="hero compact">
					<div className="hero-row">
						<div>
							<p className="kicker">安全</p>
							<h1>通行密钥</h1>
							<p className="lede">登录时作为第二步验证</p>
						</div>
						<button type="button" className="primary" onClick={() => void add()} disabled={busy}>
							{busy ? <Loader2 size={16} className="spin" /> : <Plus size={16} />}
							添加
						</button>
					</div>
				</header>
			)}
			{error && <p className="err banner">{error}</p>}
			<section className={embedded ? "" : "panel"}>
				<ul className="rows">
					{data.passkeys.length === 0 && (
						<li className="row">
							<div>
								<p className="row-sub">还没有通行密钥 添加后会在输入密码后要求验证</p>
							</div>
						</li>
					)}
					{data.passkeys.map((p) => (
						<li key={p.id} className="row">
							<span className="row-icon">
								<KeyRound size={16} />
							</span>
							<div className="grow">
								{editing === p.id ? (
									<form
										className="inline-form"
										onSubmit={(e) => {
											e.preventDefault();
											void saveName(p.id);
										}}
									>
										<input
											value={name}
											onChange={(e) => setName(e.target.value)}
											maxLength={40}
											autoFocus
										/>
										<button type="submit" className="ghost">
											保存
										</button>
										<button
											type="button"
											className="ghost"
											onClick={() => setEditing(null)}
										>
											取消
										</button>
									</form>
								) : (
									<>
										<p className="row-title">
											{p.name}
											{p.backedUp ? <em>已备份</em> : null}
										</p>
										<p className="row-sub">
											{relativeTime(p.createdAt)} 添加
											{p.lastUsedAt ? ` · ${relativeTime(p.lastUsedAt)} 用过` : ""}
										</p>
									</>
								)}
							</div>
							{editing === p.id ? null : (
								<div className="row-actions">
									<button
										type="button"
										className="icon-btn"
										onClick={() => {
											setEditing(p.id);
											setName(p.name);
										}}
										aria-label="重命名"
									>
										<Pencil size={15} />
									</button>
									<button
										type="button"
										className="icon-btn danger"
										onClick={() => setPendingDelete(p.id)}
										aria-label="删除"
									>
										<Trash2 size={15} />
									</button>
								</div>
							)}
						</li>
					))}
				</ul>
				{pendingDelete && (
					<div className="confirm">
						<p>删除后登录时不能再用这把密钥做第二步验证</p>
						<div>
							<button type="button" className="danger-fill" onClick={() => void remove(pendingDelete)}>
								确认删除
							</button>
							<button type="button" className="ghost" onClick={() => setPendingDelete(null)}>
								取消
							</button>
						</div>
					</div>
				)}
			</section>
		</div>
	);
}
