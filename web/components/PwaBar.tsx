import { usePwa } from "../lib/pwa.ts";

export function PwaBar() {
	const { canInstall, installApp, offline, updateReady, applyUpdate } = usePwa();
	if (!canInstall && !offline && !updateReady) return null;
	return (
		<div className="pwa-bar">
			{offline ? <span>离线</span> : null}
			{updateReady ? (
				<button type="button" className="ghost" onClick={applyUpdate}>
					更新
				</button>
			) : null}
			{canInstall ? (
				<button type="button" className="ghost" onClick={() => void installApp()}>
					安装
				</button>
			) : null}
		</div>
	);
}
