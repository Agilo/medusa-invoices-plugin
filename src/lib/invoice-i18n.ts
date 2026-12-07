import i18next from "i18next";
import type {
  InvoiceDocumentTemplate,
  InvoiceTranslationFunction,
  InvoiceTranslationResources,
} from "../types/invoice-document";
import { invoiceTemplateTranslations } from "../templates/translations";

export const DEFAULT_INVOICE_LOCALE = "en-GB";

export function formatInvoiceDecimal(value: string | number, locale: string, minimumDecimals = 0): string {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(String(value));
  if (!match) throw new Error("Expected a decimal invoice value");
  const [, sign, whole, rawFraction = ""] = match;
  const fraction = rawFraction.replace(/0+$/, "").padEnd(minimumDecimals, "0");
  const groupedWhole = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(BigInt(`${sign}${whole}`));
  if (!fraction) return groupedWhole;
  const decimalMark = new Intl.NumberFormat(locale).formatToParts(1.1).find(({ type }) => type === "decimal")?.value ?? ".";
  return `${groupedWhole}${decimalMark}${fraction}`;
}

export function formatInvoiceList(values: readonly string[], locale: string): string {
  return new Intl.ListFormat(locale, { style: "long", type: "conjunction" }).format(values);
}

export function mergeInvoiceTranslationResources(
  template: InvoiceDocumentTemplate,
  hostResources?: InvoiceTranslationResources,
): InvoiceTranslationResources {
  const merged: Record<string, Record<string, string>> = {};
  const templateResources = template.translations ?? { "en-GB": invoiceTemplateTranslations["en-GB"] };
  for (const [locale, catalog] of Object.entries(templateResources)) {
    merged[locale] = { ...catalog };
  }
  for (const [locale, catalog] of Object.entries(hostResources ?? {})) {
    merged[locale] = { ...merged[locale], ...catalog };
  }
  return merged;
}

/** Only expose locales with every source-catalog key, so previews never offer fallback-only languages. */
export function getAvailableInvoiceLocales(resources: InvoiceTranslationResources): string[] {
  const source = resources[DEFAULT_INVOICE_LOCALE];
  if (!source || !Object.keys(source).length) return [];
  const keys = Object.keys(source);
  return Object.entries(resources)
    .filter(([, catalog]) => keys.every((key) => typeof catalog[key] === "string" && catalog[key].trim()))
    .map(([locale]) => locale)
    .sort((a, b) => a === DEFAULT_INVOICE_LOCALE ? -1 : b === DEFAULT_INVOICE_LOCALE ? 1 : a.localeCompare(b));
}

export async function createInvoiceTranslator(
  resources: InvoiceTranslationResources,
  locale: string,
): Promise<InvoiceTranslationFunction> {
  const availableLocales = getAvailableInvoiceLocales(resources);
  if (!availableLocales.includes(locale)) {
    throw new Error(`Invoice template does not provide a complete ${locale} translation`);
  }
  const instance = i18next.createInstance();
  await instance.init({
    lng: locale,
    fallbackLng: DEFAULT_INVOICE_LOCALE,
    defaultNS: "translation",
    resources: Object.fromEntries(
      Object.entries(resources).map(([language, catalog]) => [language, { translation: catalog }]),
    ),
    interpolation: { escapeValue: false },
    returnNull: false,
    initImmediate: false,
  });
  return instance.getFixedT(locale, "translation") as InvoiceTranslationFunction;
}
