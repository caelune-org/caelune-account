import { json } from "./util.ts";

export const ERRORS = {
	invalid_request: { status: 400, message: "请求无效" },
	rate_limited: { status: 429, message: "操作过于频繁" },
	unauthenticated: { status: 401, message: "未登录" },
	username_invalid: { status: 400, message: "用户名格式无效" },
	username_taken: { status: 409, message: "用户名已占用" },
	password_too_short: { status: 400, message: "密码长度不足" },
	password_too_long: { status: 400, message: "密码过长" },
	invalid_credentials: { status: 401, message: "用户名或密码错误" },
	password_not_set: { status: 401, message: "未设置密码" },
	password_required: { status: 400, message: "请使用密码登录" },
	password_incorrect: { status: 401, message: "当前密码错误" },
	mfa_expired: { status: 400, message: "登录已过期" },
	totp_not_enabled: { status: 400, message: "未启用动态口令" },
	totp_already_enabled: { status: 409, message: "已启用动态口令" },
	totp_not_pending: { status: 400, message: "请先绑定动态口令" },
	totp_invalid: { status: 401, message: "动态口令错误" },
	recovery_invalid: { status: 401, message: "恢复码错误" },
	passkey_missing: { status: 409, message: "未设置通行密钥" },
	passkey_invalid: { status: 400, message: "通行密钥无效" },
	passkey_exists: { status: 409, message: "通行密钥已登记" },
	challenge_incomplete: { status: 400, message: "验证信息不完整" },
	challenge_expired: { status: 400, message: "登录已过期" },
	account_not_found: { status: 404, message: "账号不存在" },
	session_not_found: { status: 404, message: "会话不存在" },
	name_invalid: { status: 400, message: "名称无效" },
	profile_invalid: { status: 400, message: "资料无效" },
	media_invalid: { status: 400, message: "图像无效" },
	media_too_large: { status: 413, message: "图像过大" },
	redirect_invalid: { status: 400, message: "回调地址无效" },
	client_limit: { status: 400, message: "应用数量已达上限" },
	client_not_found: { status: 404, message: "应用不存在" },
	verification_required: { status: 401, message: "请验证身份" },
	not_found: { status: 404, message: "资源不存在" },
	failed: { status: 400, message: "操作失败" },
} as const;

export type ErrorCode = keyof typeof ERRORS;

export function fail(code: ErrorCode, headers?: HeadersInit): Response {
	const { status, message } = ERRORS[code];
	return json({ error: { code, message } }, status, headers);
}

export function ok(data: unknown, status = 200, headers?: HeadersInit): Response {
	return json(data, status, headers);
}

export async function readJson<T>(req: Request): Promise<T | undefined> {
	try {
		return (await req.json()) as T;
	} catch {
		return undefined;
	}
}
