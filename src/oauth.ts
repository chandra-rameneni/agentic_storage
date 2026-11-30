import { createHash } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';

export const occupancyScope = 'occupancy:read';

export function staffOperatorId(issuer: URL, subject: string) {
  const hash = createHash('sha256').update(issuer.href + '\n' + subject).digest('hex');
  return 'staff-' + hash;
}

export function createOAuthIdentity({
  issuer, resource, keys, operatorsBySubject, resolveStaff,
}: {
  issuer: string;
  resource: string;
  keys: ReturnType<typeof createRemoteJWKSet> | import('jose').JWTVerifyGetKey;
  operatorsBySubject: ReadonlyMap<string, string>;
  resolveStaff?: (operator: string) => Promise<boolean>;
}) {
  return {
    protectedResource: {
      resource,
      authorization_servers: [issuer],
      scopes_supported: [occupancyScope],
    },
    async authenticate(token: string) {
      try {
        const { payload } = await jwtVerify(token, keys, {
          issuer,
          audience: resource,
          algorithms: ['RS256'],
          requiredClaims: ['sub', 'exp'],
        });
        if (!payload.sub || typeof payload.scope !== 'string'
          || !payload.scope.split(' ').includes(occupancyScope)) return undefined;
        const known = operatorsBySubject.get(payload.sub);
        if (known || !resolveStaff) return known;
        const operator = staffOperatorId(new URL(issuer), payload.sub);
        return await resolveStaff(operator) ? operator : undefined;
      } catch {
        return undefined;
      }
    },
  };
}
