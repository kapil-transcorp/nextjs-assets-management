import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { verifySync } from "otplib";
import { z } from "zod";
import { prisma } from "@/lib/database/prisma";
import { decryptString, verifyPassword } from "@/lib/security/crypto";
import { checkRateLimit, resetRateLimit } from "@/lib/security/rate-limit";
import { extractRequestMeta, recordAuditLog } from "@/lib/audit/logger";

export class AuthCodeError extends CredentialsSignin {
  constructor(code: string) {
    super();
    this.code = code;
  }
}

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
  totpCode: z.string().optional(),
  rememberMe: z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((v) => v === true || v === "true" || v === "on"),
});

async function getSecurityPolicy() {
  try {
    const setting = await prisma.systemSetting.findUnique({
      where: { key: "security.policy" },
    });
    const val = (setting?.value as Record<string, unknown> | null) ?? {};
    return {
      maxLoginAttempts:
        typeof val.maxLoginAttempts === "number" ? val.maxLoginAttempts : 5,
      lockoutMinutes:
        typeof val.lockoutMinutes === "number" ? val.lockoutMinutes : 15,
      sessionMaxAgeSeconds:
        typeof val.sessionDurationSeconds === "number"
          ? val.sessionDurationSeconds
          : Number(process.env.SESSION_MAX_AGE_SECONDS || 28800),
    };
  } catch {
    return {
      maxLoginAttempts: 5,
      lockoutMinutes: 15,
      sessionMaxAgeSeconds: Number(process.env.SESSION_MAX_AGE_SECONDS || 28800),
    };
  }
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  session: {
    strategy: "jwt",
    maxAge: 30 * 24 * 60 * 60, // Upper bound for "Remember Me"; enforced precisely per token below
  },
  pages: {
    signIn: "/login",
    error: "/login",
  },
  providers: [
    Credentials({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        totpCode: { label: "Authenticator Code", type: "text" },
        rememberMe: { label: "Remember me", type: "checkbox" },
      },
      async authorize(credentials, request) {
        const parsed = loginSchema.safeParse(credentials);
        if (!parsed.success) {
          throw new AuthCodeError("INVALID_INPUT");
        }

        const email = parsed.data.email.toLowerCase();
        const { password, totpCode, rememberMe } = parsed.data;
        const meta = extractRequestMeta(request.headers);

        const rateKey = `login:${meta.ipAddress ?? "unknown"}:${email}`;
        const rl = checkRateLimit(rateKey, {
          maxAttempts: 12,
          windowMs: 15 * 60 * 1000,
        });
        if (!rl.allowed) {
          await recordAuditLog({
            action: "AUTH_LOGIN_RATE_LIMITED",
            resourceType: "USER",
            description: `Rate-limited login attempt for ${email}`,
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            status: "DENIED",
          });
          throw new AuthCodeError("RATE_LIMITED");
        }

        const policy = await getSecurityPolicy();

        const user = await prisma.user.findUnique({
          where: { email },
          select: {
            id: true,
            email: true,
            name: true,
            avatarUrl: true,
            passwordHash: true,
            isActive: true,
            deletedAt: true,
            twoFactorEnabled: true,
            twoFactorSecretEncrypted: true,
            failedLoginAttempts: true,
            lockedUntil: true,
            sessionVersion: true,
          },
        });

        if (!user || !user.passwordHash) {
          await recordAuditLog({
            action: "AUTH_LOGIN_FAILED",
            resourceType: "USER",
            description: `Failed login attempt for unknown or passwordless account (${email})`,
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            status: "FAILURE",
          });
          throw new AuthCodeError("INVALID_CREDENTIALS");
        }

        if (user.deletedAt || !user.isActive) {
          await recordAuditLog({
            actorId: user.id,
            action: "AUTH_LOGIN_DISABLED",
            resourceType: "USER",
            resourceId: user.id,
            description: `Login blocked for deactivated account (${email})`,
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            status: "DENIED",
          });
          throw new AuthCodeError("ACCOUNT_DISABLED");
        }

        if (user.lockedUntil && user.lockedUntil > new Date()) {
          await recordAuditLog({
            actorId: user.id,
            action: "AUTH_LOGIN_LOCKED",
            resourceType: "USER",
            resourceId: user.id,
            description: `Login blocked due to temporary account lockout (${email})`,
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            status: "DENIED",
          });
          throw new AuthCodeError("ACCOUNT_LOCKED");
        }

        const validPassword = await verifyPassword(password, user.passwordHash);
        if (!validPassword) {
          const nextAttempts = user.failedLoginAttempts + 1;
          const shouldLock = nextAttempts >= policy.maxLoginAttempts;
          await prisma.user.update({
            where: { id: user.id },
            data: {
              failedLoginAttempts: nextAttempts,
              lockedUntil: shouldLock
                ? new Date(Date.now() + policy.lockoutMinutes * 60 * 1000)
                : null,
            },
          });

          await recordAuditLog({
            actorId: user.id,
            action: "AUTH_LOGIN_FAILED",
            resourceType: "USER",
            resourceId: user.id,
            description: shouldLock
              ? `Account locked after ${nextAttempts} failed login attempts (${email})`
              : `Invalid password attempt (${nextAttempts}/${policy.maxLoginAttempts}) for ${email}`,
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            status: "FAILURE",
          });

          throw new AuthCodeError(
            shouldLock ? "ACCOUNT_LOCKED" : "INVALID_CREDENTIALS",
          );
        }

        if (user.twoFactorEnabled && user.twoFactorSecretEncrypted) {
          if (!totpCode || !totpCode.trim()) {
            throw new AuthCodeError("TWO_FACTOR_REQUIRED");
          }
          const secret = decryptString(user.twoFactorSecretEncrypted);
          const totpResult = verifySync({
            secret,
            token: totpCode.trim().replace(/\s+/g, ""),
            epochTolerance: 30,
          });
          if (!totpResult.valid) {
            await recordAuditLog({
              actorId: user.id,
              action: "AUTH_2FA_FAILED",
              resourceType: "USER",
              resourceId: user.id,
              description: `Invalid 2FA verification code for ${email}`,
              ipAddress: meta.ipAddress,
              userAgent: meta.userAgent,
              status: "FAILURE",
            });
            throw new AuthCodeError("INVALID_TWO_FACTOR");
          }
        }

        resetRateLimit(rateKey);

        await prisma.user.update({
          where: { id: user.id },
          data: {
            failedLoginAttempts: 0,
            lockedUntil: null,
            lastLoginAt: new Date(),
          },
        });

        await recordAuditLog({
          actorId: user.id,
          action: "AUTH_LOGIN_SUCCESS",
          resourceType: "USER",
          resourceId: user.id,
          description: `User signed in (${email})`,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          status: "SUCCESS",
        });

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          image: user.avatarUrl,
          sessionVersion: user.sessionVersion,
          rememberMe,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        const policy = await getSecurityPolicy();
        const rememberMe = Boolean(user.rememberMe);
        const ttlMs = rememberMe
          ? 30 * 24 * 60 * 60 * 1000
          : policy.sessionMaxAgeSeconds * 1000;
        token.id = user.id;
        token.sessionVersion = user.sessionVersion ?? 1;
        token.rememberMe = rememberMe;
        token.sessionExpiresAt = Date.now() + ttlMs;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user && token.id) {
        session.user.id = token.id as string;
        session.user.sessionVersion = (token.sessionVersion as number) ?? 1;
        session.user.rememberMe = Boolean(token.rememberMe);
        session.user.sessionExpiresAt =
          (token.sessionExpiresAt as number) ?? 0;
      }
      return session;
    },
  },
});
