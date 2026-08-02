import type {
  CountryCode,
  CurrencyCode,
  DataRegion,
  RegionalSettings,
} from "./models";
import { parseCurrency } from "./money";

const countryConfiguration: Record<
  CountryCode,
  Pick<
    RegionalSettings,
    "locale" | "taxIdLabel" | "currency" | "dataRegion" | "taxProvider"
  >
> = {
  PE: {
    locale: "es-PE",
    taxIdLabel: "RUC",
    currency: "PEN",
    dataRegion: "south-america-west",
    taxProvider: "tax-pe-v1",
  },
  CO: {
    locale: "es-CO",
    taxIdLabel: "NIT",
    currency: "COP",
    dataRegion: "south-america-west",
    taxProvider: "tax-co-v1",
  },
  EC: {
    locale: "es-EC",
    taxIdLabel: "RUC",
    currency: "USD",
    dataRegion: "south-america-west",
    taxProvider: "tax-ec-v1",
  },
  CL: {
    locale: "es-CL",
    taxIdLabel: "RUT",
    currency: "CLP",
    dataRegion: "south-america-west",
    taxProvider: "tax-cl-v1",
  },
  MX: {
    locale: "es-MX",
    taxIdLabel: "RFC",
    currency: "MXN",
    dataRegion: "north-america",
    taxProvider: "tax-mx-v1",
  },
};

const dataRegions = [
  "south-america-west",
  "north-america",
] as const satisfies readonly DataRegion[];

export function parseCountryCode(value: unknown): CountryCode {
  if (
    typeof value !== "string" ||
    !(value in countryConfiguration)
  ) {
    throw new Error(`País no soportado: ${String(value)}.`);
  }
  return value as CountryCode;
}

export function parseDataRegion(value: unknown): DataRegion {
  if (
    typeof value !== "string" ||
    !dataRegions.includes(value as DataRegion)
  ) {
    throw new Error(`Región de datos no soportada: ${String(value)}.`);
  }
  return value as DataRegion;
}

export function assertTimeZone(timeZone: unknown): asserts timeZone is string {
  if (typeof timeZone !== "string" || !timeZone) {
    throw new Error("La zona horaria es obligatoria.");
  }
  try {
    new Intl.DateTimeFormat("en", { timeZone }).format(0);
  } catch {
    throw new Error(`Zona horaria no soportada: ${timeZone}.`);
  }
}

export function createRegionalSettings(input: {
  countryCode: unknown;
  currency: unknown;
  timezone: unknown;
  dataRegion: unknown;
  retentionDays: unknown;
  taxIdLabel?: unknown;
  locale?: unknown;
  taxProvider?: unknown;
}): RegionalSettings {
  const countryCode = parseCountryCode(input.countryCode);
  const currency = parseCurrency(input.currency);
  const dataRegion = parseDataRegion(input.dataRegion);
  if (currency !== countryConfiguration[countryCode].currency) {
    throw new Error("La moneda no corresponde al paquete regional.");
  }
  if (dataRegion !== countryConfiguration[countryCode].dataRegion) {
    throw new Error("La residencia de datos no corresponde al país.");
  }
  assertTimeZone(input.timezone);
  const retentionDays = Number(input.retentionDays);
  if (!Number.isInteger(retentionDays) || retentionDays < 365) {
    throw new Error("La retención regional debe ser de al menos 365 días.");
  }
  const locale =
    typeof input.locale === "string" && input.locale.trim()
      ? input.locale
      : countryConfiguration[countryCode].locale;
  if (!Intl.DateTimeFormat.supportedLocalesOf([locale]).length) {
    throw new Error(`Locale regional no soportado: ${locale}.`);
  }
  return {
    countryCode,
    currency,
    timezone: input.timezone,
    locale,
    taxIdLabel:
      typeof input.taxIdLabel === "string" && input.taxIdLabel.trim()
        ? input.taxIdLabel
        : countryConfiguration[countryCode].taxIdLabel,
    taxProvider:
      typeof input.taxProvider === "string" && input.taxProvider.trim()
        ? input.taxProvider
        : countryConfiguration[countryCode].taxProvider,
    dataRegion,
    retentionDays,
  };
}

export function todayInTimeZone(
  timeZone: string,
  instant: Date = new Date(),
) {
  assertTimeZone(timeZone);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value;
  return `${value("year")}-${value("month")}-${value("day")}`;
}

export function currencyForCountry(countryCode: CountryCode): CurrencyCode {
  return countryConfiguration[countryCode].currency;
}

export const defaultRegionalSettings = createRegionalSettings({
  countryCode: "PE",
  currency: "PEN",
  timezone: "America/Lima",
  dataRegion: "south-america-west",
  retentionDays: 2555,
});
