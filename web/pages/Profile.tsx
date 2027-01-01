import { ImagePlus, Loader2 } from "lucide-react";
import { useRef, useState } from "react";
import { ImageEdit } from "../components/ImageEdit.tsx";
import { API, api, type ConsoleData, type UserProfile } from "../lib/api.ts";

const ACCEPT = "image/jpeg,image/png,image/webp,image/gif";

function Field({
	label,
	value,
	onChange,
	kind,
}: {
	label: string;
	value: string;
	onChange: (value: string) => void;
	kind?: "textarea" | "date" | "url" | "email";
}) {
	if (kind === "textarea") {
		return (
			<label className="field wide">
				<span>{label}</span>
				<textarea className="uris" rows={4} value={value} onChange={(e) => onChange(e.target.value)} />
			</label>
		);
	}
	return (
		<label className="field">
			<span>{label}</span>
			<input
				type={kind === "date" ? "date" : kind === "email" ? "email" : kind === "url" ? "url" : "text"}
				value={value}
				onChange={(e) => onChange(e.target.value)}
			/>
		</label>
	);
}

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

	const set = (key: keyof UserProfile, value: string) => setDraft({ ...draft, [key]: value });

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
			<section className="panel profile-card">
				<div
					className={draft.background ? "cover has-img" : "cover"}
					style={draft.background ? { backgroundImage: `url(${draft.background})` } : undefined}
					role="button"
					tabIndex={0}
					onClick={() => coverRef.current?.click()}
					onKeyDown={(e) => {
						if (e.key === "Enter" || e.key === " ") {
							e.preventDefault();
							coverRef.current?.click();
						}
					}}
				>
					{draft.background ? null : <span className="cover-hint">背景</span>}
					<div className="cover-actions">
						{draft.background ? (
							<button
								type="button"
								className="ghost soft"
								disabled={busy}
								onClick={(e) => {
									e.stopPropagation();
									void remove("background");
								}}
							>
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
					<div className="identity">
						<button
							type="button"
							className="portrait"
							disabled={busy}
							onClick={() => pictureRef.current?.click()}
							aria-label="头像"
						>
							{draft.picture ? <img src={draft.picture} alt="" /> : <span>{initial}</span>}
							<span className="portrait-mask">
								<ImagePlus size={18} />
							</span>
						</button>
						<div className="identity-fields">
							<Field label="名称" value={draft.name} onChange={(v) => set("name", v)} />
							<Field label="昵称" value={draft.nickname} onChange={(v) => set("nickname", v)} />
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
					{draft.picture ? (
						<button type="button" className="text-btn portrait-remove" disabled={busy} onClick={() => void remove("picture")}>
							移除头像
						</button>
					) : null}
					<div className="field-grid">
						<Field label="姓" value={draft.familyName} onChange={(v) => set("familyName", v)} />
						<Field label="名" value={draft.givenName} onChange={(v) => set("givenName", v)} />
					</div>
					<Field label="简介" value={draft.bio} onChange={(v) => set("bio", v)} kind="textarea" />
					<div className="field-grid">
						<Field label="邮箱" value={draft.email} onChange={(v) => set("email", v)} kind="email" />
						<Field label="电话" value={draft.phone} onChange={(v) => set("phone", v)} />
					</div>
					<Field label="网站" value={draft.website} onChange={(v) => set("website", v)} kind="url" />
					<div className="field-grid">
						<Field label="地区" value={draft.location} onChange={(v) => set("location", v)} />
						<Field label="组织" value={draft.organization} onChange={(v) => set("organization", v)} />
					</div>
					<div className="field-grid three">
						<Field label="出生日期" value={draft.birthdate} onChange={(v) => set("birthdate", v)} kind="date" />
						<Field label="语言" value={draft.locale} onChange={(v) => set("locale", v)} />
						<Field label="时区" value={draft.zoneinfo} onChange={(v) => set("zoneinfo", v)} />
					</div>
					<div className="form-foot">
						<button type="submit" className="primary" disabled={busy}>
							{busy ? <Loader2 size={16} className="spin" /> : null}
							保存
						</button>
						{saved ? <p className="row-sub">已保存</p> : null}
					</div>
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
