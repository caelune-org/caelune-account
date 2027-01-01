import { Loader2 } from "lucide-react";
import { useRef, useState } from "react";
import { ImageEdit } from "../components/ImageEdit.tsx";
import { API, api, type ConsoleData, type UserProfile } from "../lib/api.ts";

const FIELDS: { key: keyof UserProfile; label: string; kind?: "textarea" | "date" | "url" | "email" }[] = [
	{ key: "name", label: "名称" },
	{ key: "familyName", label: "姓" },
	{ key: "givenName", label: "名" },
	{ key: "nickname", label: "昵称" },
	{ key: "bio", label: "简介", kind: "textarea" },
	{ key: "website", label: "网站", kind: "url" },
	{ key: "email", label: "邮箱", kind: "email" },
	{ key: "phone", label: "电话" },
	{ key: "location", label: "地区" },
	{ key: "organization", label: "组织" },
	{ key: "birthdate", label: "出生日期", kind: "date" },
	{ key: "locale", label: "语言" },
	{ key: "zoneinfo", label: "时区" },
];

const ACCEPT = "image/jpeg,image/png,image/webp,image/gif";

export function Profile({
	data,
	onChange,
}: {
	data: ConsoleData;
	onChange: (next: ConsoleData) => void;
}) {
	const [draft, setDraft] = useState<UserProfile>(data.user.profile);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [saved, setSaved] = useState(false);
	const pictureRef = useRef<HTMLInputElement>(null);
	const coverRef = useRef<HTMLInputElement>(null);
	const [edit, setEdit] = useState<{ kind: "picture" | "background"; file: File } | null>(null);

	const apply = (profile: UserProfile) => {
		onChange({ ...data, user: { ...data.user, profile } });
		setDraft(profile);
	};

	const save = async () => {
		setError("");
		setSaved(false);
		setBusy(true);
		try {
			const done = await api<{ profile: UserProfile }>(API.profile, {
				method: "PATCH",
				body: JSON.stringify(draft),
			});
			apply(done.profile);
			setSaved(true);
		} catch (err) {
			setError(err instanceof Error ? err.message : "保存失败");
		} finally {
			setBusy(false);
		}
	};

	const pick = (kind: "picture" | "background", file: File | undefined) => {
		if (!file) return;
		setError("");
		setSaved(false);
		setEdit({ kind, file });
	};

	const upload = async (kind: "picture" | "background", file: File) => {
		setBusy(true);
		try {
			const body = new FormData();
			body.append("file", file);
			const done = await api<{ profile: UserProfile }>(kind === "picture" ? API.picture : API.background, {
				method: "POST",
				body,
			});
			apply(done.profile);
			setEdit(null);
		} catch (err) {
			throw err instanceof Error ? err : new Error("保存失败");
		} finally {
			setBusy(false);
		}
	};

	const remove = async (kind: "picture" | "background") => {
		setError("");
		setSaved(false);
		setBusy(true);
		try {
			const done = await api<{ profile: UserProfile }>(kind === "picture" ? API.picture : API.background, {
				method: "DELETE",
			});
			apply(done.profile);
		} catch (err) {
			setError(err instanceof Error ? err.message : "保存失败");
		} finally {
			setBusy(false);
		}
	};

	const initial = (draft.name || data.user.username).slice(0, 1).toUpperCase();

	return (
		<div className="stack">
			<header className="hero compact">
				<h1>资料</h1>
			</header>
			{error ? <p className="err banner">{error}</p> : null}
			<section className="panel">
				<div
					className={draft.background ? "cover has-img" : "cover"}
					style={draft.background ? { backgroundImage: `url(${draft.background})` } : undefined}
				>
					<div className="cover-actions">
						<button type="button" className="ghost" disabled={busy} onClick={() => coverRef.current?.click()}>
							背景
						</button>
						{draft.background ? (
							<button type="button" className="ghost" disabled={busy} onClick={() => void remove("background")}>
								移除
							</button>
						) : null}
					</div>
					<input
						ref={coverRef}
						type="file"
						accept={ACCEPT}
						hidden
						onChange={(e) => {
							pick("background", e.target.files?.[0]);
							e.target.value = "";
						}}
					/>
				</div>
				<form
					className="pad stack-form"
					onSubmit={(e) => {
						e.preventDefault();
						void save();
					}}
				>
					<div className="portrait-row">
						<button
							type="button"
							className="portrait"
							disabled={busy}
							onClick={() => pictureRef.current?.click()}
							aria-label="头像"
						>
							{draft.picture ? <img src={draft.picture} alt="" /> : <span>{initial}</span>}
						</button>
						<div className="portrait-actions">
							<button type="button" className="ghost" disabled={busy} onClick={() => pictureRef.current?.click()}>
								头像
							</button>
							{draft.picture ? (
								<button type="button" className="ghost" disabled={busy} onClick={() => void remove("picture")}>
									移除
								</button>
							) : null}
							<p className="row-sub">裁剪后上传</p>
						</div>
						<input
							ref={pictureRef}
							type="file"
							accept={ACCEPT}
							hidden
							onChange={(e) => {
								pick("picture", e.target.files?.[0]);
								e.target.value = "";
							}}
						/>
					</div>
					{FIELDS.map((field) =>
						field.kind === "textarea" ? (
							<textarea
								key={field.key}
								className="uris"
								rows={4}
								placeholder={field.label}
								value={String(draft[field.key] ?? "")}
								onChange={(e) => setDraft({ ...draft, [field.key]: e.target.value })}
							/>
						) : (
							<input
								key={field.key}
								type={field.kind === "date" ? "date" : field.kind === "email" ? "email" : field.kind === "url" ? "url" : "text"}
								placeholder={field.label}
								value={String(draft[field.key] ?? "")}
								onChange={(e) => setDraft({ ...draft, [field.key]: e.target.value })}
							/>
						),
					)}
					<button type="submit" className="primary" disabled={busy}>
						{busy ? <Loader2 size={16} className="spin" /> : null}
						保存
					</button>
					{saved ? <p className="row-sub">已保存</p> : null}
				</form>
			</section>
			{edit ? (
				<ImageEdit
					kind={edit.kind}
					file={edit.file}
					onCancel={() => setEdit(null)}
					onDone={(file) => upload(edit.kind, file)}
				/>
			) : null}
		</div>
	);
}
