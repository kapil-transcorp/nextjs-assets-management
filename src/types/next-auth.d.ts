import "next-auth";
import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface User {
    sessionVersion?: number;
    rememberMe?: boolean;
  }

  interface Session {
    user: {
      id: string;
      sessionVersion: number;
      rememberMe: boolean;
      sessionExpiresAt: number;
    } & DefaultSession["user"];
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id?: string;
    sessionVersion?: number;
    rememberMe?: boolean;
    sessionExpiresAt?: number;
  }
}
