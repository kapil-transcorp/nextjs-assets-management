import crypto from "node:crypto";
import bcrypt from "bcryptjs";

const BCRYPT_ROUNDS = 12;

function getEncryptionKey(): Buffer {
  const raw =
    process.env.SETTINGS_ENCRYPTION_KEY ||
    process.env.AUTH_SECRET ||
    "dev-only-fallback-encryption-key-change-me";
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, "hex");
  }
  return crypto.createHash("sha256").update(raw).digest();
}

export function encryptString(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString("base64")}:${authTag.toString("base64")}:${encrypted.toString("base64")}`;
}

export function decryptString(ciphertext: string): string {
  const parts = ciphertext.split(":");
  if (parts.length !== 3) {
    throw new Error("Invalid encrypted payload format");
  }
  const [ivB64, tagB64, dataB64] = parts;
  const key = getEncryptionKey();
  const iv = Buffer.from(ivB64, "base64");
  const authTag = Buffer.from(tagB64, "base64");
  const encrypted = Buffer.from(dataB64, "base64");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString(
    "utf8",
  );
}

export function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export function generateSecureToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("base64url");
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(
  password: string,
  hash: string,
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function validatePasswordStrength(
  password: string,
  options: { minLength?: number; requireComplexity?: boolean } = {},
): { valid: boolean; error?: string } {
  const minLength = options.minLength ?? 10;
  const requireComplexity = options.requireComplexity ?? true;
  if (password.length < minLength) {
    return {
      valid: false,
      error: `Password must be at least ${minLength} characters long.`,
    };
  }
  if (requireComplexity) {
    if (!/[A-Z]/.test(password)) {
      return { valid: false, error: "Password must include at least one uppercase letter." };
    }
    if (!/[a-z]/.test(password)) {
      return { valid: false, error: "Password must include at least one lowercase letter." };
    }
    if (!/[0-9]/.test(password)) {
      return { valid: false, error: "Password must include at least one number." };
    }
    if (!/[^A-Za-z0-9]/.test(password)) {
      return { valid: false, error: "Password must include at least one special character." };
    }
  }
  return { valid: true };
}
