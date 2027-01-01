import { encode } from "uqr";

export function QrCode({ value, size = 180 }: { value: string; size?: number }) {
	const qr = encode(value, { ecc: "M", border: 2 });
	const cells = qr.data;
	const n = qr.size;
	const paths: string[] = [];
	for (let y = 0; y < n; y++) {
		for (let x = 0; x < n; x++) {
			if (cells[y]?.[x]) paths.push(`M${x} ${y}h1v1h-1z`);
		}
	}
	return (
		<svg
			width={size}
			height={size}
			viewBox={`0 0 ${n} ${n}`}
			shapeRendering="crispEdges"
			aria-label="动态口令二维码"
		>
			<rect width={n} height={n} fill="#fffcf6" />
			<path d={paths.join("")} fill="#1a1915" />
		</svg>
	);
}
