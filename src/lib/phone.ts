import {
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
  type CountryCode
} from "libphonenumber-js";

const countryCodes = new Set<string>(getCountries());
const countryNames = new Intl.DisplayNames(["en"], { type: "region" });

export type PhoneCountryOption = {
  countryCode: CountryCode;
  callingCode: string;
  name: string;
  flag: string;
};

export type NormalizedPhoneNumber = {
  e164: string;
  countryCode: CountryCode;
};

export const phoneCountryOptions: PhoneCountryOption[] = getCountries()
  .map((countryCode) => ({
    countryCode,
    callingCode: `+${getCountryCallingCode(countryCode)}`,
    name: countryNames.of(countryCode) ?? countryCode,
    flag: String.fromCodePoint(...Array.from(countryCode, (letter) => 127397 + letter.charCodeAt(0)))
  }))
  .sort((first, second) => first.name.localeCompare(second.name));

export function isPhoneCountryCode(value: string): value is CountryCode {
  return countryCodes.has(value.toUpperCase());
}

export function normalizePhoneNumber(
  value: string,
  defaultCountry: string
): NormalizedPhoneNumber | null {
  const countryCode = defaultCountry.toUpperCase();
  if (!isPhoneCountryCode(countryCode)) return null;

  const parsed = parsePhoneNumberFromString(value.trim(), countryCode);
  if (!parsed?.isValid()) return null;

  return {
    e164: parsed.number,
    countryCode: parsed.country ?? countryCode
  };
}
