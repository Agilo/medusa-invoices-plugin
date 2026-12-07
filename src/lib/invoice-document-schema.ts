import { MedusaError } from "@medusajs/framework/utils";
import type { JSONContent } from "@tiptap/react";
import type {
  InvoiceDocumentFieldValue,
  InvoiceDocumentSnapshot,
  InvoiceDocumentTemplate,
  InvoiceDocumentTemplateField,
} from "../types/invoice-document";
import { z } from "@medusajs/framework/zod";
import { defaultInvoiceTemplate } from "./default-invoice-template";

const identifier = z
  .string()
  .min(1)
  .max(255)
  .regex(/^\S(?:.*\S)?$/);
const fieldName = z.string().regex(/^[A-Za-z][A-Za-z0-9_]*$/);
const text = z.string().refine((value) => value.trim().length > 0);
const fieldMetadata = {
  label: text.optional(),
  description: text.optional(),
  required: z.boolean().optional(),
};
const fieldOptions = z
  .array(z.object({ value: identifier, label: text }).strict())
  .min(1)
  .refine((options) => new Set(options.map(({ value }) => value)).size === options.length);
export const invoiceTemplateFieldsSchema = z
  .record(
    fieldName,
    z.union([
      z
        .object({
          ...fieldMetadata,
          type: z.enum([
            "text",
            "textarea",
            "rich_text",
            "number",
            "checkbox",
            "string",
            "boolean",
          ]),
        })
        .strict(),
      z
        .object({ ...fieldMetadata, type: z.enum(["select", "radio"]), options: fieldOptions })
        .strict(),
    ]),
  )
  .optional();

type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
const json: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number().finite(),
    z.boolean(),
    z.null(),
    z.array(json),
    z.record(z.string(), json),
  ]),
);
const richTextAttributes = z.record(z.string(), json).optional();
const richTextNode: z.ZodType<JSONContent> = z.lazy(() =>
  z
    .object({
      type: identifier,
      text: z.string().optional(),
      attrs: richTextAttributes,
      content: z.array(richTextNode).optional(),
      marks: z.array(z.object({ type: identifier, attrs: richTextAttributes }).strict()).optional(),
    })
    .strict(),
);
const richText = z
  .object({
    type: z.literal("doc"),
    content: z.array(richTextNode).optional(),
    attrs: richTextAttributes,
  })
  .strict();
const fieldValue = z.union([z.string(), z.number().finite(), z.boolean(), richText]);
const fields = z.record(fieldName, fieldValue);
export const customInvoiceTemplateSettingsSchema = z
  .object({
    template_id: identifier,
    template_version: identifier,
    fields,
  })
  .strict();

export const invoiceTemplatePreviewSchema = z
  .object({
    template_id: identifier,
    template_version: identifier,
    fields: fields.optional(),
    locale: identifier.default("en-GB"),
    order_id: identifier.optional(),
  })
  .strict();

const decimal = z.string().regex(/^-?\d+(?:\.\d+)?$/);
const party = z
  .object({
    name: text,
    address: text.optional(),
    tax_id: text.optional(),
    email: text.optional(),
    phone: text.optional(),
    company: text.optional(),
    address_details: z
      .object({
        line_1: text.optional(),
        line_2: text.optional(),
        city: text.optional(),
        province: text.optional(),
        postal_code: text.optional(),
        country_code: text.optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
const taxLine = z
  .object({
    name: text,
    code: text.optional(),
    rate: decimal.optional(),
    amount: decimal,
  })
  .strict();
const adjustment = z
  .object({
    description: text.optional(),
    code: text.optional(),
    amount: decimal,
  })
  .strict();

export const invoiceDocumentInputSchema = z
  .object({
    document_key: identifier,
    order_id: identifier,
    template_id: identifier.optional(),
    template_version: identifier.optional(),
    locale: identifier.default("en-GB"),
    retain_template_version: z.boolean().optional(),
    snapshot: z
      .object({
        schema_version: z.literal(1),
        invoice_number: text,
        issued_at: z.string().datetime({ offset: true }),
        due_at: z.string().datetime({ offset: true }).optional(),
        reference: text.optional(),
        purchase_order_number: text.optional(),
        payment_terms: text.optional(),
        currency_code: z.string().regex(/^[a-zA-Z]{3}$/),
        issuer: party,
        buyer: party.optional(),
        ship_to: party.optional(),
        order: z
          .object({
            id: identifier,
            number: text.optional(),
            created_at: z.string().datetime({ offset: true }),
            email: text.optional(),
            locale: text.optional(),
            status: text.optional(),
            is_draft: z.boolean().optional(),
          })
          .strict()
          .optional(),
        lines: z
          .array(
            z
              .object({
                title: text,
                sku: text.optional(),
                quantity: decimal,
                unit_price: decimal,
                total: decimal,
                tax: decimal.optional(),
                product_id: identifier.optional(),
                variant_id: identifier.optional(),
                product_title: text.optional(),
                description: text.optional(),
                variant_title: text.optional(),
                barcode: text.optional(),
                option_values: z.record(z.string(), json).optional(),
                is_gift_card: z.boolean().optional(),
                is_tax_inclusive: z.boolean().optional(),
                original_subtotal: decimal.optional(),
                original_tax: decimal.optional(),
                discount: decimal.optional(),
                discount_tax: decimal.optional(),
                total_including_tax: decimal.optional(),
                tax_lines: z.array(taxLine).optional(),
                adjustments: z.array(adjustment).optional(),
              })
              .strict(),
          )
          .min(1),
        totals: z
          .object({
            subtotal: decimal,
            tax: decimal,
            total: decimal,
            discount: decimal.optional(),
            discount_tax: decimal.optional(),
            shipping: decimal.optional(),
            shipping_subtotal: decimal.optional(),
            shipping_tax: decimal.optional(),
            shipping_discount: decimal.optional(),
            item_subtotal: decimal.optional(),
            item_tax: decimal.optional(),
            item_total: decimal.optional(),
            original_subtotal: decimal.optional(),
            original_tax: decimal.optional(),
            original_total: decimal.optional(),
            gift_card: decimal.optional(),
            gift_card_tax: decimal.optional(),
            credit: decimal.optional(),
            amount_paid: decimal.optional(),
            amount_refunded: decimal.optional(),
            tax_breakdown: z
              .array(
                z
                  .object({
                    name: text,
                    rate: decimal.optional(),
                    taxable_amount: decimal,
                    amount: decimal,
                  })
                  .strict(),
              )
              .optional(),
          })
          .strict(),
        shipping_lines: z
          .array(
            z
              .object({
                name: text,
                description: text.optional(),
                amount: decimal,
                subtotal: decimal.optional(),
                tax: decimal.optional(),
                discount: decimal.optional(),
                total: decimal.optional(),
                tax_lines: z.array(taxLine).optional(),
                adjustments: z.array(adjustment).optional(),
              })
              .strict(),
          )
          .optional(),
        payment: z
          .object({
            method: text,
            instructions: text.optional(),
            reference: text.optional(),
            transactions: z
              .array(
                z
                  .object({
                    reference: text.optional(),
                    reference_id: text.optional(),
                    amount: decimal,
                    currency_code: z.string().regex(/^[a-zA-Z]{3}$/),
                    created_at: z.string().datetime({ offset: true }).optional(),
                  })
                  .strict(),
              )
              .optional(),
          })
          .strict(),
        fields: fields.optional(),
        fiscalization: z
          .object({
            operator_label: text.optional(),
            jir: text.optional(),
            zki: text.optional(),
            verification_url: z.string().url().optional(),
          })
          .strict()
          .optional(),
      })
      .strict(),
  })
  .strict()
  .refine(
    ({ template_id, template_version }) =>
      (template_id === undefined) === (template_version === undefined),
    {
      path: ["template_id", "template_version"],
    },
  )
  .transform(({ template_id, template_version, ...rest }) => ({
    ...rest,
    template_id: template_id ?? defaultInvoiceTemplate.id,
    template_version: template_version ?? defaultInvoiceTemplate.version,
  }));

export function isInvoiceTemplateIdentifier(value: unknown): value is string {
  return identifier.safeParse(value).success;
}

function hasRichText(node: JSONContent): boolean {
  return Boolean(node.text?.trim() || node.content?.some(hasRichText));
}

function matchesField(
  field: InvoiceDocumentTemplateField,
  value: InvoiceDocumentFieldValue,
  required: boolean,
): boolean {
  switch (field.type) {
    case "text":
      return (
        typeof value === "string" &&
        !/[\r\n\u2028\u2029]/.test(value) &&
        (!required || value.trim().length > 0)
      );
    case "textarea":
      return typeof value === "string" && (!required || value.trim().length > 0);
    case "rich_text": {
      const parsed = richText.safeParse(value);
      return parsed.success && (!required || hasRichText(parsed.data));
    }
    case "select":
    case "radio":
      return field.options.some(({ value: option }) => option === value);
    case "checkbox":
    case "boolean":
      return typeof value === "boolean";
    case "number":
      return typeof value === "number" && Number.isFinite(value);
    case "string":
      return typeof value === "string";
  }
}

export function validateInvoiceTemplateFields(
  template: InvoiceDocumentTemplate,
  snapshot: Pick<InvoiceDocumentSnapshot, "fields">,
  { allowIncomplete = false } = {},
) {
  const declarations = template.fields ?? {};
  const fields = snapshot.fields ?? {};

  for (const [key, value] of Object.entries(fields)) {
    if (
      !Object.prototype.hasOwnProperty.call(declarations, key) ||
      !matchesField(
        declarations[key],
        value,
        !allowIncomplete && declarations[key].required === true,
      )
    ) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Unsupported or invalid invoice template field: ${key}`,
      );
    }
  }
  if (allowIncomplete) return;

  for (const [key, declaration] of Object.entries(declarations)) {
    if (declaration.required && !Object.prototype.hasOwnProperty.call(fields, key)) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Missing required invoice template field: ${key}`,
      );
    }
  }
}
