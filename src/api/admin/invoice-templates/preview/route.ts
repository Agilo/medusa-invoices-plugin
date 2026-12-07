import type { z } from "@medusajs/framework/zod";
import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import {
  invoiceTemplatePreviewSchema,
  validateInvoiceTemplateFields,
} from "../../../../lib/invoice-document-schema";
import { getOrderInvoiceSnapshot } from "../../../../lib/order-invoice-snapshot";
import { renderInvoicePdf } from "../../../../lib/render-invoice-pdf";
import { createInvoiceTranslator, DEFAULT_INVOICE_LOCALE } from "../../../../lib/invoice-i18n";
import { INVOICE_MODULE } from "../../../../modules/invoice";
import type InvoiceModuleService from "../../../../modules/invoice/service";
import type { InvoiceDocumentSnapshot } from "../../../../types/invoice-document";

const sampleInvoice: InvoiceDocumentSnapshot = {
  schema_version: 1,
  invoice_number: "PREVIEW-001",
  issued_at: "2026-01-15T10:00:00Z",
  due_at: "2026-02-14T23:59:59Z",
  reference: "Customer reference 42",
  purchase_order_number: "PO-2026-42",
  payment_terms: "Due within 30 days",
  currency_code: "EUR",
  issuer: { name: "Sample merchant", address: "Example Street 1" },
  buyer: {
    name: "Sample customer",
    address: "Example Street 2, London SW1A 1AA, GB",
    email: "customer@example.invalid",
    phone: "+44 20 0000 0000",
    address_details: {
      line_1: "Example Street 2",
      city: "London",
      postal_code: "SW1A 1AA",
      country_code: "GB",
    },
  },
  ship_to: { name: "Sample recipient", address: "Warehouse Road 3, London, GB" },
  order: {
    id: "order_preview",
    number: "001",
    created_at: "2026-01-15T10:00:00Z",
    email: "customer@example.invalid",
    status: "completed",
  },
  lines: [
    {
      title: "Sample item",
      sku: "SAMPLE-1",
      quantity: "2",
      unit_price: "20.00",
      total: "40.00",
      tax: "10.00",
      product_id: "prod_sample",
      variant_id: "variant_sample",
      product_title: "Sample product",
      description: "A useful sample item",
      variant_title: "Large / Blue",
      barcode: "0123456789012",
      is_tax_inclusive: true,
      original_subtotal: "45.00",
      original_tax: "11.25",
      discount: "5.00",
      discount_tax: "1.25",
      total_including_tax: "50.00",
      tax_lines: [{ name: "VAT", code: "vat", rate: "25.00", amount: "10.00" }],
      adjustments: [{ description: "Summer promotion", code: "SUMMER", amount: "5.00" }],
    },
  ],
  totals: {
    subtotal: "40.00",
    tax: "10.00",
    total: "50.00",
    discount: "5.00",
    discount_tax: "1.25",
    item_subtotal: "40.00",
    item_tax: "10.00",
    item_total: "50.00",
    original_subtotal: "45.00",
    original_tax: "11.25",
    original_total: "56.25",
    shipping: "5.00",
    shipping_subtotal: "4.00",
    shipping_tax: "1.00",
    gift_card: "0.00",
    credit: "0.00",
    amount_paid: "50.00",
    amount_refunded: "0.00",
    tax_breakdown: [{ name: "VAT", rate: "25.00", taxable_amount: "40.00", amount: "10.00" }],
  },
  shipping_lines: [
    {
      name: "Standard delivery",
      amount: "5.00",
      subtotal: "4.00",
      tax: "1.00",
      total: "5.00",
      tax_lines: [{ name: "VAT", code: "vat", rate: "25.00", amount: "1.00" }],
    },
  ],
  payment: {
    method: "Card",
    reference: "PREVIEW-001",
    transactions: [
      {
        reference: "Payment capture",
        reference_id: "pay_preview",
        amount: "50.00",
        currency_code: "EUR",
        created_at: "2026-01-15T10:00:00Z",
      },
    ],
  },
  fiscalization: {
    jir: "SAMPLE-JIR",
    zki: "SAMPLE-ZKI",
    operator_label: "Sample operator",
    verification_url: "https://example.invalid/invoice-preview",
  },
};

export async function POST(
  req: AuthenticatedMedusaRequest<z.infer<typeof invoiceTemplatePreviewSchema>>,
  res: MedusaResponse,
) {
  const {
    template_id,
    template_version,
    fields,
    locale = DEFAULT_INVOICE_LOCALE,
    order_id,
  } = req.validatedBody;
  const invoices = req.scope.resolve<InvoiceModuleService>(INVOICE_MODULE);
  let template;
  try {
    template = invoices.getDocumentTemplate(template_id, template_version);
  } catch {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "Invoice template or version is unavailable",
    );
  }

  validateInvoiceTemplateFields(template, { fields }, { allowIncomplete: true });

  const snapshot = order_id
    ? await getOrderInvoiceSnapshot(req.scope, order_id)
    : structuredClone(sampleInvoice);

  const t = await createInvoiceTranslator(template.translations, locale);
  const element = await template.render({
    document_key: "invoice-preview",
    order_id: order_id ?? "order-preview",
    invoice_id: "invoice-preview",
    locale,
    t,
    snapshot: { ...snapshot, fields },
  });
  const buffer = await renderInvoicePdf(element);

  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Content-Disposition", 'inline; filename="invoice-preview.pdf"');
  res.type("application/pdf").send(buffer);
}
