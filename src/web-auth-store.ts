import { createHash } from 'node:crypto';
import type { Pool } from 'pg';

export type AuthState = { expires: number };
export type AuthStore<T extends AuthState> = {
  get(id: string): Promise<T | undefined>;
  take(id: string): Promise<T | undefined>;
  delete(id: string): Promise<void>;
  put(id: string, state: T): Promise<boolean>;
};

export function memoryAuthStore<T extends AuthState>(): AuthStore<T> {
  const states = new Map<string, T>();
  return {
    async get(id) { return states.get(id); },
    async take(id) {
      const state = states.get(id);
      states.delete(id);
      return state;
    },
    async delete(id) { states.delete(id); },
    async put(id, state) {
      for (const [key, existing] of states) if (existing.expires <= Date.now()) states.delete(key);
      if (states.size >= 256) return false;
      states.set(id, state);
      return true;
    },
  };
}

export function postgresAuthStore<T extends AuthState>(pool: Pool, kind: 'attempt' | 'session'): AuthStore<T> {
  const hash = (id: string) => createHash('sha256').update(id).digest();
  return {
    async get(id) {
      const { rows } = await pool.query<{ payload: T }>(
        'SELECT payload FROM occupancy.web_auth_state WHERE kind = $1 AND id_hash = $2 AND expires_at > now()',
        [kind, hash(id)],
      );
      return rows[0]?.payload;
    },
    async take(id) {
      const { rows } = await pool.query<{ payload: T }>(
        'DELETE FROM occupancy.web_auth_state WHERE kind = $1 AND id_hash = $2 AND expires_at > now() RETURNING payload',
        [kind, hash(id)],
      );
      return rows[0]?.payload;
    },
    async delete(id) {
      await pool.query('DELETE FROM occupancy.web_auth_state WHERE kind = $1 AND id_hash = $2', [kind, hash(id)]);
    },
    async put(id, state) {
      await pool.query('DELETE FROM occupancy.web_auth_state WHERE expires_at <= now()');
      await pool.query('INSERT INTO occupancy.web_auth_state VALUES ($1, $2, $3, $4)',
        [kind, hash(id), state, new Date(state.expires)]);
      return true;
    },
  };
}
