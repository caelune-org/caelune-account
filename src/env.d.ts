interface Env {
	DB: D1Database;
	MEDIA: R2Bucket;
	JWT_PRIVATE_JWK: string;
	ASSETS: Fetcher;
}
