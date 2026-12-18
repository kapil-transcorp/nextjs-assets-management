import { z } from "zod";

export const loginFormSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(1, "Password is required."),
  totpCode: z.string().optional(),
  rememberMe: z.boolean().optional(),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(16, "Invalid reset token."),
  password: z.string().min(10, "Password must be at least 10 characters."),
});

export const acceptInvitationSchema = z.object({
  token: z.string().min(16, "Invalid invitation token."),
  name: z.string().trim().min(2, "Full name is required.").max(120),
  password: z.string().min(10, "Password must be at least 10 characters."),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required."),
  newPassword: z.string().min(10, "New password must be at least 10 characters."),
  logoutAllDevices: z.boolean().optional(),
});

export const twoFactorVerifySchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter the 6-digit authenticator code."),
});
