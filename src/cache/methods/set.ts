import type { MysqlError } from 'mysql';

export default async function (
	type: string,
	identifier: number | string,
	query: string,
	params: Array<string> = []
): Promise<any> {
	// eslint-disable-line @typescript-eslint/no-explicit-any
	if (this.isDbCircuitOpen() || this.isExternalDbCircuitOpen())
		return await this.get(type, identifier, { update: true, force: false });

	try {
		await this.pool.query(query, params);
		this.clearDbFailure();
	} catch (err) {
		const mysqlErr = err as MysqlError;
		if (this.isDbCircuitOpenError(mysqlErr))
			return await this.get(type, identifier, {
				update: false,
				force: false,
			});
		if (this.isTransientDbError(mysqlErr)) {
			this.markDbFailure(mysqlErr);
			return await this.get(type, identifier, {
				update: false,
				force: false,
			});
		}
		throw mysqlErr;
	}

	return await this.get(type, identifier, { update: true, force: true });
}
