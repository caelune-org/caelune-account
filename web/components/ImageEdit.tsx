import { Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import Cropper, { type Area } from "react-easy-crop";
import { cropToFile, fileToSrc } from "../lib/crop.ts";

type Kind = "picture" | "background";

const RATIOS: Record<Kind, { label: string; value: number }[]> = {
	picture: [
		{ label: "1∶1", value: 1 },
		{ label: "4∶5", value: 4 / 5 },
	],
	background: [
		{ label: "3∶1", value: 3 },
		{ label: "2∶1", value: 2 },
		{ label: "16∶9", value: 16 / 9 },
		{ label: "4∶3", value: 4 / 3 },
	],
};

const OUTPUT: Record<Kind, { maxEdge: number; maxBytes: number; name: string }> = {
	picture: { maxEdge: 1024, maxBytes: 900_000, name: "avatar" },
	background: { maxEdge: 1920, maxBytes: 1_800_000, name: "cover" },
};

export function ImageEdit({
	kind,
	file,
	onCancel,
	onDone,
}: {
	kind: Kind;
	file: File;
	onCancel: () => void;
	onDone: (file: File) => Promise<void>;
}) {
	const [src, setSrc] = useState("");
	const [crop, setCrop] = useState({ x: 0, y: 0 });
	const [zoom, setZoom] = useState(1);
	const [aspect, setAspect] = useState(RATIOS[kind][0]!.value);
	const [area, setArea] = useState<Area | null>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const onCancelRef = useRef(onCancel);
	onCancelRef.current = onCancel;

	useEffect(() => {
		let revoke = () => {};
		void fileToSrc(file)
			.then((next) => {
				revoke = next.revoke;
				setSrc(next.src);
			})
			.catch(() => setError("图像无效"));
		return () => revoke();
	}, [file]);

	useEffect(() => {
		const overflow = document.body.style.overflow;
		document.body.style.overflow = "hidden";
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") onCancelRef.current();
		};
		window.addEventListener("keydown", onKey);
		return () => {
			document.body.style.overflow = overflow;
			window.removeEventListener("keydown", onKey);
		};
	}, []);

	const apply = async () => {
		if (!src || !area) return;
		setBusy(true);
		setError("");
		try {
			const next = await cropToFile(src, area, OUTPUT[kind]);
			await onDone(next);
		} catch (err) {
			setError(err instanceof Error ? err.message : "操作失败");
			setBusy(false);
		}
	};

	return (
		<div className="crop-layer" role="dialog" aria-label={kind === "picture" ? "头像" : "背景"}>
			<div className="crop-stage">
				{src ? (
					<Cropper
						image={src}
						crop={crop}
						zoom={zoom}
						aspect={aspect}
						minZoom={1}
						maxZoom={4}
						showGrid={false}
						zoomWithScroll
						cropShape={kind === "picture" && aspect === 1 ? "round" : "rect"}
						roundCropAreaPixels
						onCropChange={setCrop}
						onZoomChange={setZoom}
						onCropComplete={(_, pixels) => setArea(pixels)}
						style={{
							cropAreaStyle: { borderRadius: kind === "picture" && aspect === 1 ? "50%" : "16px" },
						}}
						classes={{ containerClassName: "crop-canvas", cropAreaClassName: "crop-box" }}
					/>
				) : (
					<div className="boot">
						<div className="boot-orb" />
					</div>
				)}
			</div>
			<div className="crop-bar">
				<p className="crop-title">{kind === "picture" ? "头像" : "背景"}</p>
				{error ? <p className="err banner">{error}</p> : null}
				<div className="crop-chips">
					{RATIOS[kind].map((item) => (
						<button
							key={item.label}
							type="button"
							className={item.value === aspect ? "chip on" : "chip"}
							disabled={busy}
							onClick={() => {
								setAspect(item.value);
								setCrop({ x: 0, y: 0 });
							}}
						>
							{item.label}
						</button>
					))}
				</div>
				<label className="crop-zoom">
					缩放
					<input
						type="range"
						min={1}
						max={4}
						step={0.01}
						value={zoom}
						disabled={busy}
						onChange={(e) => setZoom(Number(e.target.value))}
					/>
				</label>
				<div className="crop-actions">
					<button type="button" className="ghost" disabled={busy} onClick={onCancel}>
						取消
					</button>
					<button type="button" className="primary" disabled={busy || !area} onClick={() => void apply()}>
						{busy ? <Loader2 size={16} className="spin" /> : null}
						确定
					</button>
				</div>
			</div>
		</div>
	);
}
