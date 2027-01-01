import { getOptions, getQueryReturn } from '../client/structures/types/others';
import get from './methods/get';
import set from './methods/set';
import del from './methods/delete';
import type { Pool } from 'mysql';
import type Redis from 'ioredis';

type MysqlLikeError = {
	code?: string;
	fatal?: boolean;
	message?: string;
};

type DbPoolWithCircuit = Pool & {
	isCircuitOpen?: () => boolean;
};

export class DcrCache {
	constructor(redis: Redis, db: Pool) {
		if (!redis || !db)
			throw new Error(
				'Invalid parameters passed to DcrCache constructor'
			);
		this.redis = redis;
		this.pool = db as DbPoolWithCircuit;

		this.get = get.bind(this);
		this.set = set.bind(this);
		this.del = del.bind(this);

		const parsedCircuitMs = Number.parseInt(
			process.env.DCR_CACHE_DB_CIRCUIT_OPEN_MS || '',
			10
		);
		this.dbCircuitOpenMs =
			Number.isNaN(parsedCircuitMs) || parsedCircuitMs < 1000
				? 5000
				: parsedCircuitMs;

		const parsedCircuitLogMs = Number.parseInt(
			process.env.DCR_CACHE_DB_CIRCUIT_LOG_INTERVAL_MS || '',
			10
		);
		this.dbCircuitLogIntervalMs =
			Number.isNaN(parsedCircuitLogMs) || parsedCircuitLogMs < 5000
				? 30000
				: parsedCircuitLogMs;
	}

	public redis: Redis;
	public pool: DbPoolWithCircuit;
	public dbCircuitOpenUntil = 0;
	public dbCircuitOpenMs = 5000;
	public dbCircuitLogIntervalMs = 30000;
	public lastDbFailureLogAt = 0;
	public lastDbFailureReason = '';

	public get:
		| ((
				type: string,
				identifier: number | string,
				options?: getOptions
		  ) => Promise<any>) // eslint-disable-line @typescript-eslint/no-explicit-any
		| null;
	public set:
		| ((
				type: string,
				identifier: number | string,
				query: string,
				params?: Array<string>
		  ) => Promise<any>) // eslint-disable-line @typescript-eslint/no-explicit-any
		| null;
	public del:
		| ((
				type: string,
				identifier: number | string,
				options?: getOptions
		  ) => Promise<boolean>)
		| null;

	private getQuery(
		type: string,
		identifier: string,
		customKey: string | boolean,
		customWhere: string | boolean
	): getQueryReturn {
		let query: string = '';
		let db: string = '';
		let key: string = '';
		switch (type) {
			case 'revive':
				db = 'revives';
				key = 'channelId';
				break;
			case 'guild':
				db = 'server';
				key = 'guildId';
				break;
			case 'custom':
				db = 'custom';
				key = 'reviveId';
				break;
			case 'user':
				db = 'users';
				key = 'discordId';
				break;
			default:
				db = type;
				key = 'id';
				break;
		}
		if (customWhere) query = `SELECT * FROM ${db} ${customWhere}`;
		if (!customWhere && customKey)
			query = `SELECT * FROM ${db} WHERE ${customKey} = '${identifier}'`;
		if (!customWhere && !customKey)
			query = `SELECT * FROM ${db} WHERE ${key} = '${identifier}'`;
		return {
			query,
			db,
			key,
		};
	}

	public isDbCircuitOpen(): boolean {
		return Date.now() < this.dbCircuitOpenUntil;
	}

	public isExternalDbCircuitOpen(): boolean {
		return (
			typeof this.pool?.isCircuitOpen === 'function' &&
			this.pool.isCircuitOpen()
		);
	}

	public isDbCircuitOpenError(err?: MysqlLikeError): boolean {
		if (!err) return false;
		if (err.code === 'DB_CIRCUIT_OPEN') return true;
		const msg = (err.message || '').toLowerCase();
		return msg.includes('db circuit is open');
	}

	public markDbFailure(err?: MysqlLikeError): void {
		this.dbCircuitOpenUntil = Date.now() + this.dbCircuitOpenMs;
		const reason = err?.code || err?.message || 'unknown';
		const shouldLog =
			reason !== this.lastDbFailureReason ||
			Date.now() - this.lastDbFailureLogAt > this.dbCircuitLogIntervalMs;
		if (shouldLog) {
			this.lastDbFailureLogAt = Date.now();
			this.lastDbFailureReason = reason;
			console.error(
				`[dcr.js] DB circuit opened for ${this.dbCircuitOpenMs}ms (${reason})`
			);
		}
	}

	public clearDbFailure(): void {
		this.dbCircuitOpenUntil = 0;
		this.lastDbFailureReason = '';
	}

	public isTransientDbError(err: MysqlLikeError): boolean {
		const transientCodes = new Set([
			'ECONNREFUSED',
			'ETIMEDOUT',
			'POOL_ENQUEUELIMIT',
			'PROTOCOL_SEQUENCE_TIMEOUT',
			'PROTOCOL_PACKETS_OUT_OF_ORDER',
			'ER_CON_COUNT_ERROR',
			'PROTOCOL_CONNECTION_LOST',
			'POOL_CLOSED',
		]);
		if (err?.code && transientCodes.has(err.code)) return true;

		const msg = (err?.message || '').toLowerCase();
		if (!msg) return false;
		return (
			msg.includes('handshake inactivity timeout') ||
			msg.includes('packets out of order') ||
			msg.includes('connect econnrefused') ||
			msg.includes('connect etimedout') ||
			msg.includes('connect timeout') ||
			msg.includes('timed out') ||
			msg.includes('too many connections') ||
			msg.includes('queue limit reached') ||
			msg.includes('handshake timeout') ||
			msg.includes('pool is closed')
		);
	}
}
