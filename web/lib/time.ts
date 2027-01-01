export function relativeTime(ms: number): string {
	const delta = Date.now() - ms;
	const min = Math.round(delta / 60_000);
	if (min < 1) return "刚刚";
	if (min < 60) return `${min} 分钟前`;
	const hour = Math.round(min / 60);
	if (hour < 24) return `${hour} 小时前`;
	const day = Math.round(hour / 24);
	if (day < 30) return `${day} 天前`;
	return new Date(ms).toLocaleDateString("zh-CN", { year: "numeric", month: "short", day: "numeric" });
}

export function greeting(): string {
	const h = new Date().getHours();
	if (h < 5) return "夜深了";
	if (h < 11) return "早上好";
	if (h < 14) return "中午好";
	if (h < 18) return "下午好";
	return "晚上好";
}
