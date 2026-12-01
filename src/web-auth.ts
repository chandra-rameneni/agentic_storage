import { createHash, randomBytes } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Pool } from 'pg';
import { memoryAuthStore, postgresAuthStore } from './web-auth-store.ts';
import { jwtVerify, type JWTVerifyGetKey } from 'jose';

type Identity = { operator: string; label: string };
type Attempt = { verifier: string; nonce: string; state: string; expires: number; inviteCode?: string };
type Session = { identity: Identity; expires: number };
type Options = {
  statePool?: Pool;
  issuer: URL;
  clientId: string;
  redirectUri: string;
  keys: JWTVerifyGetKey;
  identities: ReadonlyMap<string, Identity>;
  resolveIdentity?: (input: {
    subject: string; verifiedEmail?: string; inviteCode?: string; known?: Identity;
  }) => Promise<Identity | undefined>;
  fetchToken?: typeof fetch;
  sessionSeconds?: number;
};

const opaque = () => randomBytes(32).toString('base64url');
const readCookie = (request: IncomingMessage, name: string) =>
  request.headers.cookie?.split(/;\s*/).find(item => item.startsWith(name + '='))?.slice(name.length + 1);

export function createWebAuth(options: Options) {
  const attempts = options.statePool ? postgresAuthStore<Attempt>(options.statePool, 'attempt') : memoryAuthStore<Attempt>();
  const sessions = options.statePool ? postgresAuthStore<Session>(options.statePool, 'session') : memoryAuthStore<Session>();
  const origin = new URL(options.redirectUri).origin;
  const secure = origin.startsWith('https:');
  const cookie = (name: string, id = '', seconds = 0) =>
    `${name}=${id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${secure ? '; Secure' : ''}`;
  const sessionSeconds = options.sessionSeconds ?? 3600;
  const redirect = (response: ServerResponse, location: string, cookies: string[]) =>
    response.writeHead(303, { Location: location, 'Set-Cookie': cookies }).end();

  return {
    hasSessionCookie: (request: IncomingMessage) => Boolean(readCookie(request, 'storage_session')),
    async identity(request: IncomingMessage) {
      const id = readCookie(request, 'storage_session');
      const session = id ? await sessions.get(id) : undefined;
      return session && session.expires > Date.now() ? session.identity : undefined;
    },
    async handle(request: IncomingMessage, response: ServerResponse, url: URL) {
      const inviting = url.pathname === '/invite';
      if (request.method === 'GET' && (url.pathname === '/login' || inviting)) {
        const inviteCode = inviting ? url.searchParams.get('code') ?? '' : undefined;
        if (inviting && (!options.resolveIdentity || !inviteCode || !/^[A-Za-z0-9_-]{24,128}$/.test(inviteCode))) {
          redirect(response, '/?signin=failed', []);
          return true;
        }
        if (!inviting && request.headers['sec-fetch-site'] === 'cross-site') {
          response.writeHead(403).end();
          return true;
        }
        const previous = readCookie(request, 'storage_attempt');
        if (previous) await attempts.delete(previous);
        const id = opaque();
        const attempt = { verifier: opaque(), nonce: opaque(), state: opaque(), expires: Date.now() + 300000, inviteCode };
        if (!await attempts.put(id, attempt)) {
          response.writeHead(429).end('Too many sign-in attempts. Try again shortly.');
          return true;
        }
        const target = new URL('/authorize', options.issuer);
        target.search = new URLSearchParams({
          client_id: options.clientId, redirect_uri: options.redirectUri, response_type: 'code',
          scope: inviteCode ? 'openid email' : 'openid', state: attempt.state, nonce: attempt.nonce, prompt: 'login',
          code_challenge_method: 'S256',
          code_challenge: createHash('sha256').update(attempt.verifier).digest('base64url'),
        }).toString();
        redirect(response, target.href, [cookie('storage_attempt', id, 300)]);
        return true;
      }

      if (request.method === 'GET' && url.pathname === '/auth/callback') {
        const id = readCookie(request, 'storage_attempt');
        const attempt = id ? await attempts.take(id) : undefined;
        const code = url.searchParams.get('code');
        try {
          const issuer = url.searchParams.get('iss');
          if (!attempt || attempt.expires <= Date.now() || !code || url.searchParams.has('error')
            || url.searchParams.get('state') !== attempt.state || (issuer && issuer !== options.issuer.href)) {
            throw new Error('Invalid sign-in attempt');
          }
          const tokenResponse = await (options.fetchToken ?? fetch)(new URL('/oauth/token', options.issuer), {
            method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
            body: new URLSearchParams({
              grant_type: 'authorization_code', client_id: options.clientId, code,
              redirect_uri: options.redirectUri, code_verifier: attempt.verifier,
            }),
          });
          if (!tokenResponse.ok) throw new Error('Token exchange rejected');
          const { id_token } = await tokenResponse.json() as { id_token?: string };
          if (!id_token) throw new Error('Missing identity token');
          const { payload } = await jwtVerify(id_token, options.keys, {
            algorithms: ['RS256'], issuer: options.issuer.href, audience: options.clientId,
            requiredClaims: ['sub', 'exp', 'iat', 'nonce'],
          });
          if (payload.nonce !== attempt.nonce
            || ((Array.isArray(payload.aud) && payload.aud.length > 1) || payload.azp !== undefined)
              && payload.azp !== options.clientId) throw new Error('Invalid identity token');
          if (!payload.sub) throw new Error('Missing subject');
          const known = options.identities.get(payload.sub);
          const verifiedEmail = payload.email_verified === true && typeof payload.email === 'string' ? payload.email : undefined;
          const identity = options.resolveIdentity ? await options.resolveIdentity({
            subject: payload.sub, known, verifiedEmail, inviteCode: attempt.inviteCode,
          }) : known;
          if (!identity) throw new Error('Unlinked account');
          const old = readCookie(request, 'storage_session');
          if (old) await sessions.delete(old);
          const session = opaque();
          if (!await sessions.put(session, { identity, expires: Date.now() + sessionSeconds * 1000 })) {
            throw new Error('Session capacity reached');
          }
          redirect(response, '/', [cookie('storage_attempt'), cookie('storage_session', session, sessionSeconds + 300)]);
        } catch {
          redirect(response, '/?signin=failed', [cookie('storage_attempt')]);
        }
        return true;
      }

      if (request.method === 'POST' && url.pathname === '/logout') {
        if (request.headers['sec-fetch-site'] === 'cross-site'
          || request.headers.origin && request.headers.origin !== (secure ? origin : `http://${request.headers.host}`)) {
          response.writeHead(403).end();
          return true;
        }
        const id = readCookie(request, 'storage_session');
        if (id) await sessions.delete(id);
        redirect(response, '/', [cookie('storage_session')]);
        return true;
      }
      return false;
    },
  };
}
