export function Crescent({ size = 20 }: { size?: number }) {
	return (
		<svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
			<defs>
				<mask id="caelune-crescent">
					<rect width="24" height="24" fill="white" />
					<circle cx="15.6" cy="8.2" r="6.6" fill="black" />
				</mask>
			</defs>
			<circle cx="12" cy="12" r="9.2" mask="url(#caelune-crescent)" />
		</svg>
	);
}
