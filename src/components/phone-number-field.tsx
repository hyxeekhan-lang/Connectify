"use client";

import { phoneCountryOptions } from "@/lib/phone";

export function PhoneNumberField({
  phoneName = "phoneNumber",
  countryCodeName = "phoneCountryCode",
  defaultCountryCode = "PK",
  defaultPhoneNumber = "",
  required = true
}: {
  phoneName?: string;
  countryCodeName?: string;
  defaultCountryCode?: string;
  defaultPhoneNumber?: string;
  required?: boolean;
}) {
  return (
    <div className="phone-number-field">
      <select
        className="phone-country-select"
        name={countryCodeName}
        defaultValue={defaultCountryCode}
        aria-label="Country code"
        required={required}
      >
        {phoneCountryOptions.map((option) => (
          <option key={option.countryCode} value={option.countryCode}>
            {option.flag} {option.callingCode} {option.name}
          </option>
        ))}
      </select>
      <input
        className="phone-number-input"
        name={phoneName}
        type="tel"
        autoComplete="tel-national"
        defaultValue={defaultPhoneNumber}
        placeholder="Phone number"
        maxLength={64}
        required={required}
      />
    </div>
  );
}
