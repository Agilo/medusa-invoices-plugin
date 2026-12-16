import { BigNumberInput } from "@medusajs/framework/types";

/**
 * Formats a currency amount with proper locale and currency settings
 * @param value - The value to format (can be a number, string, or BigNumber)
 * @returns Formatted value string
 */

export function formatNumber(value: number | string | BigNumberInput, locale = "en-GB") {
  // Convert to number if it's a BigNumber or string
  if (typeof value === "number") {
    return new Intl.NumberFormat(locale, { maximumFractionDigits: 20 }).format(value);
  }

  // For string | IBigNumber | BigNumberRawValue
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 20 }).format(Number(value as any));
}

/**
 * Formats a currency amount with proper locale and currency settings
 * @param amount - The amount to format (can be a number, string, or BigNumber)
 * @param currencyCode - The ISO currency code (e.g., 'USD', 'EUR')
 * @param locale - Optional locale string (e.g., 'en-US', 'de-DE'). Defaults to user's locale
 * @returns Formatted currency string
 *
 * @example
 * formatCurrency(123456, 'USD') // "$1,234.56"
 * formatCurrency(123456, 'EUR', 'de-DE') // "1.234,56 €"
 */

export function formatCurrency(
  amount: number | string | BigNumberInput,
  currencyCode: string,
  locale = "en-GB",
): string {
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    style: "currency",
    currency: currencyCode,
  }).format(typeof amount === "number" ? amount : Number(amount as any));
}

/**
 * Gets the appropriate locale from various sources
 * Priority: store settings > region settings > browser default
 *
 * @param storeLocale - Locale from store settings
 * @param regionLocale - Locale from region/order settings
 * @returns The locale string to use
 */
export function getInvoiceLocale(storeLocale?: string, regionLocale?: string): string | undefined {
  return storeLocale || regionLocale || undefined;
}
