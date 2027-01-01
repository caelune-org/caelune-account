function escapeHtml(value: string): string {
	return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function inline(value: string): string {
	return escapeHtml(value)
		.replace(/`([^`]+)`/g, "<code>$1</code>")
		.replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" rel="noreferrer">$1</a>');
}

export function renderMarkdown(src: string): string {
	const lines = src.replace(/\r\n/g, "\n").split("\n");
	const out: string[] = [];
	let i = 0;
	while (i < lines.length) {
		const line = lines[i] ?? "";
		if (line.startsWith("```")) {
			const buf: string[] = [];
			i += 1;
			while (i < lines.length && !(lines[i] ?? "").startsWith("```")) {
				buf.push(lines[i] ?? "");
				i += 1;
			}
			i += 1;
			out.push(`<pre class="snippet"><code>${escapeHtml(buf.join("\n"))}</code></pre>`);
			continue;
		}
		if (line.startsWith("|")) {
			const rows: string[] = [];
			while (i < lines.length && (lines[i] ?? "").startsWith("|")) {
				rows.push(lines[i] ?? "");
				i += 1;
			}
			const body = rows.filter((row) => !/^\|\s*-/.test(row));
			const html = body.map((row, index) => {
				const cells = row
					.split("|")
					.slice(1, -1)
					.map((cell) => inline(cell.trim()));
				const tag = index === 0 ? "th" : "td";
				return `<tr>${cells.map((cell) => `<${tag}>${cell}</${tag}>`).join("")}</tr>`;
			});
			out.push(`<div class="docs-table"><table>${html.join("")}</table></div>`);
			continue;
		}
		if (line.startsWith("# ")) {
			out.push(`<h1>${inline(line.slice(2))}</h1>`);
			i += 1;
			continue;
		}
		if (line.startsWith("## ")) {
			out.push(`<h2 id="${slug(line.slice(3))}">${inline(line.slice(3))}</h2>`);
			i += 1;
			continue;
		}
		if (line.startsWith("### ")) {
			out.push(`<h3>${inline(line.slice(4))}</h3>`);
			i += 1;
			continue;
		}
		if (line.startsWith("- ")) {
			const items: string[] = [];
			while (i < lines.length && (lines[i] ?? "").startsWith("- ")) {
				items.push(`<li>${inline((lines[i] ?? "").slice(2))}</li>`);
				i += 1;
			}
			out.push(`<ul>${items.join("")}</ul>`);
			continue;
		}
		if (/^\d+\.\s/.test(line)) {
			const items: string[] = [];
			while (i < lines.length && /^\d+\.\s/.test(lines[i] ?? "")) {
				items.push(`<li>${inline((lines[i] ?? "").replace(/^\d+\.\s/, ""))}</li>`);
				i += 1;
			}
			out.push(`<ol>${items.join("")}</ol>`);
			continue;
		}
		if (!line.trim()) {
			i += 1;
			continue;
		}
		const para = [line];
		i += 1;
		while (i < lines.length) {
			const next = lines[i] ?? "";
			if (!next.trim() || /^(#{1,3}\s|```|\||- |\d+\.\s)/.test(next)) break;
			para.push(next);
			i += 1;
		}
		out.push(`<p>${inline(para.join(" "))}</p>`);
	}
	return out.join("\n");
}

function slug(title: string): string {
	return title
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
}
