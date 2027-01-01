import source from "../../README.md?raw";
import { Crescent } from "../brand.tsx";
import { renderMarkdown } from "../lib/markdown.ts";

const html = renderMarkdown(source);

export function Docs() {
	return (
		<div className="docs-page">
			<header className="docs-top">
				<a className="rail-brand" href="/">
					<span className="mark sm">
						<Crescent size={16} />
					</span>
					<span>
						<p className="brand-name">Caelune</p>
						<p className="brand-sub">Account</p>
					</span>
				</a>
				<a className="text-btn" href="/developers">
					Developers
				</a>
			</header>
			<article className="docs" dangerouslySetInnerHTML={{ __html: html }} />
		</div>
	);
}
