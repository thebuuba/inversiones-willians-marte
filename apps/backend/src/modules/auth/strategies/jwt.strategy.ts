import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { prisma } from '@inversiones/database';
import { getJwtSecret } from '../../../config/jwt-secret';

interface JwtPayload {
  sub: string;
  username: string;
  email: string;
  role: string;
}

async function loadUser(id: string) {
  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      username: true,
      email: true,
      role: true,
      active: true,
      portfolioAssignments: { select: { portfolioId: true } },
    },
  });
  if (!user) return null;
  const { portfolioAssignments, ...identity } = user;
  return {
    ...identity,
    ...(portfolioAssignments
      ? { portfolioIds: portfolioAssignments.map((assignment) => assignment.portfolioId) }
      : {}),
  };
}

type User = NonNullable<Awaited<ReturnType<typeof loadUser>>>;
const users = new Map<string, { user: User; expiresAt: number }>();
const inFlight = new Map<string, { promise: Promise<User>; version: number }>();
let generation = 0;

export function invalidateJwtUserCache(userId?: string) {
  // Prevent reads started before invalidation from restoring stale permissions.
  generation++;
  if (userId === undefined) {
    users.clear();
    inFlight.clear();
  } else {
    users.delete(userId);
    inFlight.delete(userId);
  }
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(config: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: getJwtSecret(config),
      algorithms: ['HS256'],
    });
  }

  async validate(payload: JwtPayload) {
    const id = payload.sub;
    const cached = users.get(id);
    if (cached && cached.expiresAt > Date.now()) return { ...cached.user };
    users.delete(id);

    const existing = inFlight.get(id);
    if (existing && existing.version === generation) {
      return { ...(await existing.promise) };
    }

    const version = generation;
    const promise = loadUser(id)
      .then((user) => {
        if (!user || !user.active) throw new UnauthorizedException();
        if (version === generation) {
          users.delete(id);
          if (users.size >= 500) {
            const oldest = users.keys().next();
            if (!oldest.done) users.delete(oldest.value);
          }
          users.set(id, { user: { ...user }, expiresAt: Date.now() + 60_000 });
        }
        return user;
      })
      .finally(() => {
        if (inFlight.get(id)?.promise === promise) inFlight.delete(id);
      });

    inFlight.set(id, { promise, version });
    return { ...(await promise) };
  }
}
