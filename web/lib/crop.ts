import type { Area } from "react-easy-crop";

export async function fileToSrc(file: File): Promise<{ src: string; revoke: () => void }> {
	try {
		const bmp = await createImageBitmap(file);
		const canvas = document.createElement("canvas");
		canvas.width = bmp.width;
		canvas.height = bmp.height;
		const ctx = canvas.getContext("2d");
		if (!ctx) {
			bmp.close();
			throw new Error("图像无效");
		}
		ctx.drawImage(bmp, 0, 0);
		bmp.close();
		const blob = await canvasToBlob(canvas, "image/jpeg", 0.95);
		const src = URL.createObjectURL(blob);
		return { src, revoke: () => URL.revokeObjectURL(src) };
	} catch {
		const src = URL.createObjectURL(file);
		return { src, revoke: () => URL.revokeObjectURL(src) };
	}
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
	return new Promise((resolve, reject) => {
		canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("图像无效"))), type, quality);
	});
}

function loadImage(src: string): Promise<HTMLImageElement> {
	return new Promise((resolve, reject) => {
		const img = new Image();
		img.onload = () => resolve(img);
		img.onerror = () => reject(new Error("图像无效"));
		img.src = src;
	});
}

async function encode(canvas: HTMLCanvasElement, maxBytes: number, name: string): Promise<File> {
	const types: Array<{ mime: string; ext: string }> = [
		{ mime: "image/webp", ext: "webp" },
		{ mime: "image/jpeg", ext: "jpg" },
	];
	const qualities = [0.86, 0.78, 0.7, 0.6, 0.5, 0.4];
	let last: File | null = null;
	for (const type of types) {
		for (const quality of qualities) {
			try {
				const blob = await canvasToBlob(canvas, type.mime, quality);
				last = new File([blob], `${name}.${type.ext}`, { type: type.mime });
				if (blob.size <= maxBytes) return last;
			} catch {
				break;
			}
		}
	}
	if (last) return last;
	throw new Error("图像无效");
}

export async function cropToFile(
	src: string,
	area: Area,
	opts: { maxEdge: number; maxBytes: number; name: string },
): Promise<File> {
	const img = await loadImage(src);
	const sx = Math.min(Math.max(0, Math.round(area.x)), img.naturalWidth - 1);
	const sy = Math.min(Math.max(0, Math.round(area.y)), img.naturalHeight - 1);
	const sw = Math.min(Math.max(1, Math.round(area.width)), img.naturalWidth - sx);
	const sh = Math.min(Math.max(1, Math.round(area.height)), img.naturalHeight - sy);
	const scale = Math.min(1, opts.maxEdge / Math.max(sw, sh));
	let w = Math.max(32, Math.round(sw * scale));
	let h = Math.max(32, Math.round(sh * scale));
	const canvas = document.createElement("canvas");
	const ctx = canvas.getContext("2d");
	if (!ctx) throw new Error("图像无效");
	ctx.imageSmoothingEnabled = true;
	ctx.imageSmoothingQuality = "high";
	for (let i = 0; i < 4; i++) {
		canvas.width = w;
		canvas.height = h;
		ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
		const file = await encode(canvas, opts.maxBytes, opts.name);
		if (file.size <= opts.maxBytes) return file;
		w = Math.max(32, Math.round(w * 0.82));
		h = Math.max(32, Math.round(h * 0.82));
	}
	throw new Error("图像过大");
}
