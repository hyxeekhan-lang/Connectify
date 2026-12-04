import { z } from "zod";
import { isPhoneCountryCode } from "../phone";

export const registrationSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  username: z.string().trim().regex(/^[a-zA-Z0-9_]{3,32}$/),
  email: z.string().trim().email().max(320),
  phoneNumber: z.string().trim().min(1).max(64).optional(),
  phoneCountryCode: z.string().trim().length(2).refine(isPhoneCountryCode).optional(),
  phoneOtpCode: z.string().trim().regex(/^\d{4,10}$/).optional(),
  password: z
    .string()
    .min(10)
    .max(72)
    .refine((value) => new TextEncoder().encode(value).length <= 72, "Password is too long.")
}).superRefine((registration, context) => {
  const hasPhoneNumber = Boolean(registration.phoneNumber);
  const hasCountryCode = Boolean(registration.phoneCountryCode);
  if (hasPhoneNumber !== hasCountryCode) {
    context.addIssue({
      code: "custom",
      path: [hasPhoneNumber ? "phoneCountryCode" : "phoneNumber"],
      message: "Provide both the phone number and country code."
    });
  }
  if (registration.phoneOtpCode && !hasPhoneNumber) {
    context.addIssue({
      code: "custom",
      path: ["phoneOtpCode"],
      message: "Add a phone number before verifying it."
    });
  }
});
