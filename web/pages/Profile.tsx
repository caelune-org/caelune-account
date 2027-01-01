import { Loader2 } from "lucide-react";
import { useState } from "react";
import { API, api, type ConsoleData, type UserProfile } from "../lib/api.ts";

const FIELDS: { key: keyof UserProfile; label: string; kind?: "textarea" | "date" | "url" | "email" }[] = [
	{ key: "name", label: "名称" },
	{ key: "familyName", label: "姓" },
	{ key: "givenName", label: "名" },
	{ key: "nickname", label: "昵称" },
	{ key: "bio", label: "简介", kind: "textarea" },
	{ key: "picture", label: "头像", kind: "url" },
	{ key: "website", label: "网站", kind: "url" },
	{ key: "email", label: "邮箱", kind: "email" },
	{ key: "phone", label: "电话" },
	{ key: "location", label: "地区" },
	{ key: "organization", label: "组织" },
	{ key: "birthdate", label: "出生日期", kind: "date" },
	{ key: "locale", label: "语言" },
	{ key: "zoneinfo", label: "时区" },
];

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

	const save = async () => {
		setError("");
		setSaved(false);
		setBusy(true);
		try {
			const done = await api<{ profile: UserProfile }>(API.profile, {
				method: "PATCH",
				body: JSON.stringify(draft),
			});
			onChange({ ...data, user: { ...data.user, profile: done.profile } });
			setDraft(done.profile);
			setSaved(true);
		} catch (err) {
			setError(err instanceof Error ? err.message : "保存失败");
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className="stack">
			<header className="hero compact">
				<h1>资料</h1>
			</header>
			{error ? <p className="err banner">{error}</p> : null}
			<section className="panel">
				<form
					className="pad stack-form"
					onSubmit={(e) => {
						e.preventDefault();
						void save();
					}}
				>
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
		</div>
	);
}
