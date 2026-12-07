import { z } from "@medusajs/framework/zod";
import { customInvoiceTemplateSettingsSchema } from "../../../lib/invoice-document-schema";
import {
  InvoiceSettingsAutoGenerateTrigger,
  InvoiceSettingsHeaderLogoType,
  InvoiceTemplateId,
} from "../../../constants/invoice";

const invoiceTemplateIdSchema = z.nativeEnum(InvoiceTemplateId);
const invoiceSettingsHeaderLogoTypeSchema = z.nativeEnum(InvoiceSettingsHeaderLogoType);
const invoiceAutoGenerateTriggerSchema = z.nativeEnum(InvoiceSettingsAutoGenerateTrigger);

const predefinedInvoiceSettingsSchema = z.object({
  template_id: invoiceTemplateIdSchema,
  template_version: z.string(),
  header_logo_type: invoiceSettingsHeaderLogoTypeSchema,
  header_logo_url: z.string().nullable(),
  header_logo_text: z.string().nullable(),
  header_content: z.record(z.string(), z.any()).nullable(),
  footer_content: z.record(z.string(), z.any()).nullable(),
  store_name: z.string().nullable(),
  store_address: z.string().nullable(),
  store_tax_id: z.string().nullable(),
  bank_account_iban: z.string().nullable(),
  bank_account_swift: z.string().nullable(),
  auto_generate_on: z.array(invoiceAutoGenerateTriggerSchema).default([]),
});

const customSettings = z.object({ custom_template: customInvoiceTemplateSettingsSchema }).strict();

export const createInvoiceSettingsSchema = z
  .object({})
  .passthrough()
  .transform((value, context) => {
    const schema = "custom_template" in value ? customSettings : predefinedInvoiceSettingsSchema;
    const result = schema.safeParse(value);
    if (!result.success) {
      result.error.issues.forEach((issue) => context.addIssue(issue));
      return z.NEVER;
    }
    return result.data;
  });

export type CreateInvoiceInvoiceSettingsRequestBody = z.infer<typeof createInvoiceSettingsSchema>;
