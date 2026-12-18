import { describe, expect, it } from "vitest";
import {
  decryptString,
  encryptString,
  generateSecureToken,
  hashPassword,
  sha256Hex,
  validatePasswordStrength,
  verifyPassword,
} from "@/lib/security/crypto";
import { checkRateLimit } from "@/lib/security/rate-limit";
import {
  generateStorageKey,
  inspectFileSignature,
  sanitizeFilename,
} from "@/lib/storage/file-security";

describe("Crypto & Password Security", () => {
  it("encrypts and decrypts secrets symmetrically with AES-256-GCM", () => {
    const secret = "smtp-super-secret-password-!@#";
    const cipher = encryptString(secret);
    expect(cipher).not.toContain(secret);
    expect(cipher.split(":")).toHaveLength(3);
    expect(decryptString(cipher)).toBe(secret);
  });

  it("rejects tampered ciphertext payloads", () => {
    const cipher = encryptString("sensitive-token");
    const [iv, tag, data] = cipher.split(":");
    const tamperedData =
      data.slice(0, -2) + (data.endsWith("AA") ? "BB" : "AA");
    expect(() => decryptString(`${iv}:${tag}:${tamperedData}`)).toThrow();
  });

  it("hashes and verifies passwords with bcrypt", async () => {
    const hash = await hashPassword("EnterprisePass!2026");
    expect(hash).not.toBe("EnterprisePass!2026");
    expect(await verifyPassword("EnterprisePass!2026", hash)).toBe(true);
    expect(await verifyPassword("WrongPassword!2026", hash)).toBe(false);
  });

  it("enforces strong enterprise password complexity rules", () => {
    expect(validatePasswordStrength("short").valid).toBe(false);
    expect(validatePasswordStrength("alllowercase1!").valid).toBe(false);
    expect(validatePasswordStrength("ALLUPPERCASE1!").valid).toBe(false);
    expect(validatePasswordStrength("NoDigitsHere!!").valid).toBe(false);
    expect(validatePasswordStrength("NoSpecial12345").valid).toBe(false);
    expect(validatePasswordStrength("ValidPass!2026").valid).toBe(true);
  });

  it("generates unique tokens and deterministic SHA-256 digests", () => {
    const a = generateSecureToken();
    const b = generateSecureToken();
    expect(a).not.toBe(b);
    expect(sha256Hex("hello")).toHaveLength(64);
    expect(sha256Hex("hello")).toBe(sha256Hex("hello"));
  });
});

describe("Rate Limiting", () => {
  it("throttles repeated requests past configured ceiling", () => {
    const key = `test-rl-${Date.now()}`;
    expect(checkRateLimit(key, { maxAttempts: 2, windowMs: 60_000 }).allowed).toBe(
      true,
    );
    expect(checkRateLimit(key, { maxAttempts: 2, windowMs: 60_000 }).allowed).toBe(
      true,
    );
    const blocked = checkRateLimit(key, { maxAttempts: 2, windowMs: 60_000 });
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
  });
});

describe("Upload File Security & Path Traversal Defense", () => {
  it("sanitizes directory traversal and dangerous filename characters", () => {
    expect(sanitizeFilename("../../etc/passwd")).toBe("passwd");
    expect(sanitizeFilename("..\\..\\windows\\system32\\cmd.exe")).toBe("cmd.exe");
    expect(sanitizeFilename("Q4 <Financial>: Report?.pdf")).toBe(
      "Q4 _Financial__ Report_.pdf",
    );
  });

  it("builds isolated private storage keys per scope and version", () => {
    const key = generateStorageKey({
      departmentId: "dept-1",
      folderId: "folder-2",
      fileId: "file-3",
      versionNumber: 4,
      sanitizedName: "contract.pdf",
    });
    expect(key).toBe("dept-dept-1/folder-folder-2/file-3/v4-contract.pdf");
  });

  it("blocks disguised executable PE binaries with safe extensions", () => {
    const mzHeader = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03]);
    const res = inspectFileSignature(mzHeader, "pdf", "application/pdf");
    expect(res.valid).toBe(false);
    expect(res.reason).toContain("Executable");
  });

  it("verifies valid PDF and PNG magic headers and rejects spoofed PDF", () => {
    const validPdf = Buffer.from("%PDF-1.7\n%sample");
    expect(inspectFileSignature(validPdf, "pdf", "application/pdf").valid).toBe(
      true,
    );

    const fakePdf = Buffer.from("NOT A PDF");
    expect(inspectFileSignature(fakePdf, "pdf", "application/pdf").valid).toBe(
      false,
    );

    const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(inspectFileSignature(validPng, "png", "image/png").valid).toBe(true);
  });

  it("strips script tags and inline event handlers from SVG uploads", () => {
    const maliciousSvg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>fetch("https://evil.test")</script><circle cx="10" cy="10" r="5" onclick="xss()" /></svg>',
    );
    const res = inspectFileSignature(maliciousSvg, "svg", "image/svg+xml");
    expect(res.valid).toBe(true);
    const cleaned = res.sanitizedBuffer?.toString("utf8") ?? "";
    expect(cleaned).not.toContain("<script");
    expect(cleaned).not.toContain("onload");
    expect(cleaned).not.toContain("onclick");
  });
});
