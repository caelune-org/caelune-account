import { Check, Copy, Loader2, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { API, api } from "../lib/api.ts";

type Client = { id: string; name: string; redirectUris: string[]; createdAt: number };

function snippet(id: string, kind: "web" | "server") {
	if (kind === "server") {
		return `import { userinfo } from "https://account.caelune.org/sdk.js"

const user = await userinfo(request)`;
	}
	return `import { Caelune } from "https://account.caelune.org/sdk.js"

const account = new Caelune("${id}")
const user = await account.signIn()`;
}

export function Developers() {
	const [clients, setClients] = useState<Client[] | null>(null);
	const [name, setName] = useState("");
	const [redirect, setRedirect] = useState("");
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);
	const [copied, setCopied] = useState("");
	const [kind, setKind] = useState<"web" | "server">("web");
	const [open, setOpen] = useState<string | null>(null);
	const [pending, setPending] = useState<string | null>(null);
	const [edit, setEdit] = useState<Record<string, { name: string; redirectUris: string }>>({});

	const load = async () => {
		const data = await api<{ clients: Client[] }>(API.clients);
		setClients(data.clients);
		setEdit(
			Object.fromEntries(
				data.clients.map((c) => [c.id, { name: c.name, redirectUris: c.redirectUris.join("\n") }]),
			),
		);
	};

	useEffect(() => {
		void load().catch((err) => setError(err instanceof Error ? err.message : "加载失败"));
	}, []);

	const create = async () => {
		setError("");
		setBusy(true);
		try {
			const done = await api<{ client: Client }>(API.clients, {
				method: "POST",
				body: JSON.stringify({ name, redirectUris: [redirect] }),
			});
			setName("");
			setRedirect("");
			setOpen(done.client.id);
			await load();
		} catch (err) {
			setError(err instanceof Error ? err.message : "创建失败");
		} finally {
			setBusy(false);
		}
	};

	const save = async (id: string) => {
		const next = edit[id];
		if (!next) return;
		setError("");
		try {
			await api(API.client(id), {
				method: "PATCH",
				body: JSON.stringify({
					name: next.name,
					redirectUris: next.redirectUris.split("\n"),
				}),
			});
			await load();
		} catch (err) {
			setError(err instanceof Error ? err.message : "保存失败");
		}
	};

	const remove = async (id: string) => {
		setError("");
		try {
			await api(API.client(id), { method: "DELETE" });
			setPending(null);
			if (open === id) setOpen(null);
			await load();
		} catch (err) {
			setError(err instanceof Error ? err.message : "删除失败");
		}
	};

	const copy = async (key: string, text: string) => {
		await navigator.clipboard.writeText(text);
		setCopied(key);
		window.setTimeout(() => setCopied(""), 1200);
	};

	return (
		<div className="stack">
			<header className="hero compact hero-row">
				<h1>开发者</h1>
				<a className="text-btn" href="https://docs.caelune.org/account">
					文档
				</a>
			</header>
			{error ? <p className="err banner">{error}</p> : null}
			<section className="panel">
				<div className="panel-head">
					<h2>创建应用</h2>
				</div>
				<form
					className="pad stack-form"
					onSubmit={(e) => {
						e.preventDefault();
						void create();
					}}
				>
					<input
						placeholder="名称"
						value={name}
						onChange={(e) => setName(e.target.value)}
						maxLength={40}
						required
					/>
					<input
						placeholder="回调地址"
						value={redirect}
						onChange={(e) => setRedirect(e.target.value)}
						required
					/>
					<button type="submit" className="primary" disabled={busy}>
						{busy ? <Loader2 size={16} className="spin" /> : null}
						创建
					</button>
				</form>
			</section>
			{clients === null ? null : clients.length === 0 ? null : (
				<div className="app-list">
					{clients.map((c) => {
						const draft = edit[c.id] ?? { name: c.name, redirectUris: c.redirectUris.join("\n") };
						const shown = open === c.id;
						return (
							<section key={c.id} className="panel app-card">
								<div className="app-tile">
									<div className="app-mark lg">{c.name.slice(0, 1)}</div>
									<div className="app-copy">
										<p className="app-name">{c.name}</p>
										<p className="row-sub mono">{c.id}</p>
									</div>
									<button type="button" className="ghost" onClick={() => setOpen(shown ? null : c.id)}>
										{shown ? "收起" : "接入"}
									</button>
								</div>
								{shown ? (
									<div className="dev-body">
										<div className="mode-switch">
											<button
												type="button"
												className={kind === "web" ? "tab on" : "tab"}
												onClick={() => setKind("web")}
											>
												页面
											</button>
											<button
												type="button"
												className={kind === "server" ? "tab on" : "tab"}
												onClick={() => setKind("server")}
											>
												服务
											</button>
										</div>
										<div className="snippet-wrap">
											<pre className="snippet">{snippet(c.id, kind)}</pre>
											<button
												type="button"
												className="icon-btn"
												onClick={() => void copy(c.id, snippet(c.id, kind))}
												aria-label="复制"
											>
												{copied === c.id ? <Check size={16} /> : <Copy size={16} />}
											</button>
										</div>
										<input
											value={draft.name}
											onChange={(e) => setEdit({ ...edit, [c.id]: { ...draft, name: e.target.value } })}
										/>
										<textarea
											className="uris"
											rows={3}
											value={draft.redirectUris}
											onChange={(e) =>
												setEdit({ ...edit, [c.id]: { ...draft, redirectUris: e.target.value } })
											}
										/>
										<div className="app-actions">
											<button type="button" className="ghost" onClick={() => void save(c.id)}>
												保存
											</button>
											<button type="button" className="ghost" onClick={() => setPending(c.id)}>
												<Trash2 size={14} />
												删除
											</button>
										</div>
										{pending === c.id ? (
											<div className="confirm">
												<p>删除应用</p>
												<div>
													<button type="button" className="danger-fill" onClick={() => void remove(c.id)}>
														确定
													</button>
													<button type="button" className="ghost" onClick={() => setPending(null)}>
														取消
													</button>
												</div>
											</div>
										) : null}
									</div>
								) : null}
							</section>
						);
					})}
				</div>
			)}
		</div>
	);
}
