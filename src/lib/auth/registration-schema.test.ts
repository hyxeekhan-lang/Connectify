import { describe, expect, it } from "vitest";
import { registrationSchema } from "./registration-schema";

const emailRegistration = {
  fullName: "Example User",
  username: "example_user",
  email: "example@example.com",
  password: "correct horse battery"
};

describe("registrationSchema", () => {
  it("accepts registration with email and no phone number", () => {
    expect(registrationSchema.safeParse(emailRegistration).success).toBe(true);
  });

  it("continues accepting paired phone details for existing clients", () => {
    expect(registrationSchema.safeParse({
      ...emailRegistration,
      phoneNumber: "03001234567",
      phoneCountryCode: "PK"
    }).success).toBe(true);
  });

  it("rejects incomplete phone details or an OTP without a phone number", () => {
    expect(registrationSchema.safeParse({
      ...emailRegistration,
      phoneNumber: "03001234567"
    }).success).toBe(false);
    expect(registrationSchema.safeParse({
      ...emailRegistration,
      phoneOtpCode: "123456"
    }).success).toBe(false);
  });
});
