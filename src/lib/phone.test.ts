import { describe, expect, it } from "vitest";
import {
  isPhoneCountryCode,
  normalizePhoneNumber,
  phoneCountryOptions
} from "./phone";

describe("phone number normalization", () => {
  it("normalizes Pakistani national numbers to E.164", () => {
    expect(normalizePhoneNumber("0300 1234567", "PK")).toEqual({
      e164: "+923001234567",
      countryCode: "PK"
    });
  });

  it("accepts international numbers independently of the selected country", () => {
    expect(normalizePhoneNumber("+1 415 555 2671", "PK")).toEqual({
      e164: "+14155552671",
      countryCode: "US"
    });
  });

  it("normalizes national numbers for other countries", () => {
    expect(normalizePhoneNumber("020 7031 3000", "GB")).toEqual({
      e164: "+442070313000",
      countryCode: "GB"
    });
  });

  it("rejects malformed or unsupported phone input", () => {
    expect(normalizePhoneNumber("123", "PK")).toBeNull();
    expect(normalizePhoneNumber("not a number", "US")).toBeNull();
    expect(normalizePhoneNumber("1234567890", "ZZ")).toBeNull();
    expect(isPhoneCountryCode("PK")).toBe(true);
    expect(isPhoneCountryCode("ZZ")).toBe(false);
  });

  it("offers Pakistan as the default country option", () => {
    expect(phoneCountryOptions.find((option) => option.countryCode === "PK")).toMatchObject({
      callingCode: "+92",
      name: "Pakistan",
      flag: "🇵🇰"
    });
  });

  it("sorts country options consistently without runtime locale collation", () => {
    const sorted = [...phoneCountryOptions].sort((first, second) => {
      if (first.name < second.name) return -1;
      if (first.name > second.name) return 1;
      if (first.countryCode < second.countryCode) return -1;
      if (first.countryCode > second.countryCode) return 1;
      return 0;
    });

    expect(phoneCountryOptions).toEqual(sorted);
  });

  it("uses stable labels for countries whose names vary between ICU versions", () => {
    expect(
      phoneCountryOptions
        .filter((option) => ["FK", "HK", "MO", "PS"].includes(option.countryCode))
        .map((option) => [option.countryCode, option.name])
    ).toEqual([
      ["FK", "Falkland Islands"],
      ["HK", "Hong Kong SAR China"],
      ["MO", "Macao SAR China"],
      ["PS", "Palestinian Territories"]
    ]);
  });
});
