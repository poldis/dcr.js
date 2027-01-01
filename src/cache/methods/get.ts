import { getOptions } from '../../client/structures/types/others';

export default async function (
	type: string,
	identifier: number | string,
	options: getOptions
): Promise<any> {
	// eslint-disable-line @typescript-eslint/no-explicit-any
	if (!options)
		options = {
			update: true,
			force: false,
			customKey: false,
			customWhere: false,
		};
	const {
		update = true,
		force = false,
		customKey = false,
		customWhere = false,
	} = options;
	let redisRes = null;
	if (!force) {
		try {
			const raw = await this.redis.get(`${type}_${identifier}`);
			redisRes = raw ? JSON.parse(raw) : null;
		} catch (err) {
			console.error('[dcr.js] Failed to read from redis cache:', err);
		}
	}
	if (redisRes) return redisRes;

	if (this.isDbCircuitOpen() || this.isExternalDbCircuitOpen()) return null;

	const query = this.getQuery(type, identifier, customKey, customWhere);
	if (!query || query.query.length <= 0)
		throw new Error('Invalid type passed to cache.get(): ' + type);

	let dbRes;
	try {
		dbRes = await this.pool.query(query.query);
		this.clearDbFailure();
	} catch (err) {
		if (this.isDbCircuitOpenError(err)) return null;
		if (this.isTransientDbError(err)) {
			this.markDbFailure(err);
			return null;
		}
		throw err;
	}
	if (!dbRes || dbRes.length <= 0) return null;

	if (update) {
		try {
			await this.redis.set(
				`${type}_${identifier}`,
				JSON.stringify(dbRes[0])
			);
		} catch (err) {
			console.error('[dcr.js] Failed to update redis cache:', err);
		}
	}
	return dbRes[0];
}
