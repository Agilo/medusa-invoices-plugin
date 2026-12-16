import type { JSONContent } from "@tiptap/react";
import type { MedusaContainer } from "@medusajs/framework/types";
import type { ReactElement } from "react";

export type InvoiceDocumentFieldValue = string | number | boolean | JSONContent;
export type InvoiceTranslationCatalog = Readonly<Record<string, string>>;
export type InvoiceTranslationResources = Readonly<Record<string, InvoiceTranslationCatalog>>;
export type InvoiceTranslationFunction = (key: string, values?: Record<string, unknown>) => string;

/** Amounts are decimal strings in major currency units. */
export type InvoiceDocumentSnapshot = {
  schema_version: 1;
  invoice_number: string;
  issued_at: string;
  due_at?: string;
  reference?: string;
  purchase_order_number?: string;
  payment_terms?: string;
  currency_code: string;
  issuer: InvoiceDocumentParty;
  buyer?: InvoiceDocumentParty;
  ship_to?: InvoiceDocumentParty;
  /** Source order context. Invoice issue dates and invoice numbers remain host controlled. */
  order?: {
    id: string;
    number?: string;
    created_at: string;
    email?: string;
    locale?: string;
    status?: string;
    is_draft?: boolean;
  };
  lines: readonly InvoiceDocumentLine[];
  shipping_lines?: readonly InvoiceDocumentShippingLine[];
  totals: {
    subtotal: string;
    tax: string;
    total: string;
    discount?: string;
    discount_tax?: string;
    shipping?: string;
    shipping_subtotal?: string;
    shipping_tax?: string;
    shipping_discount?: string;
    item_subtotal?: string;
    item_tax?: string;
    item_total?: string;
    original_subtotal?: string;
    original_tax?: string;
    original_total?: string;
    gift_card?: string;
    gift_card_tax?: string;
    credit?: string;
    amount_paid?: string;
    amount_refunded?: string;
    tax_breakdown?: readonly {
      name: string;
      rate?: string;
      taxable_amount: string;
      amount: string;
    }[];
  };
  payment: {
    method: string;
    instructions?: string;
    reference?: string;
    transactions?: readonly InvoiceDocumentPaymentTransaction[];
  };
  /** Merchant-specific values declared by the selected template. */
  fields?: Readonly<Record<string, InvoiceDocumentFieldValue>>;
  fiscalization?: {
    jir?: string;
    zki?: string;
    verification_url?: string;
    operator_label?: string;
  };
};

export type InvoiceDocumentParty = {
  name: string;
  address?: string;
  tax_id?: string;
  email?: string;
  phone?: string;
  company?: string;
  address_details?: InvoiceDocumentAddress;
};

export type InvoiceDocumentAddress = {
  line_1?: string;
  line_2?: string;
  city?: string;
  province?: string;
  postal_code?: string;
  country_code?: string;
};

export type InvoiceDocumentLine = {
  title: string;
  sku?: string;
  quantity: string;
  unit_price: string;
  total: string;
  tax?: string;
  product_id?: string;
  variant_id?: string;
  product_title?: string;
  description?: string;
  variant_title?: string;
  barcode?: string;
  option_values?: Readonly<Record<string, unknown>>;
  is_gift_card?: boolean;
  is_tax_inclusive?: boolean;
  original_subtotal?: string;
  original_tax?: string;
  discount?: string;
  discount_tax?: string;
  total_including_tax?: string;
  tax_lines?: readonly InvoiceDocumentTaxLine[];
  adjustments?: readonly InvoiceDocumentAdjustment[];
};

export type InvoiceDocumentTaxLine = {
  name: string;
  code?: string;
  rate?: string;
  amount: string;
};

export type InvoiceDocumentAdjustment = {
  description?: string;
  code?: string;
  amount: string;
};

export type InvoiceDocumentShippingLine = {
  name: string;
  description?: string;
  amount: string;
  subtotal?: string;
  tax?: string;
  discount?: string;
  total?: string;
  tax_lines?: readonly InvoiceDocumentTaxLine[];
  adjustments?: readonly InvoiceDocumentAdjustment[];
};

export type InvoiceDocumentPaymentTransaction = {
  reference?: string;
  reference_id?: string;
  amount: string;
  currency_code: string;
  created_at?: string;
};

export type InvoiceDocumentRenderInput = {
  invoice_id: string;
  order_id: string;
  document_key: string;
  locale: string;
  t: InvoiceTranslationFunction;
  snapshot: InvoiceDocumentSnapshot;
};

export type InvoiceDocumentTemplateFieldOption = {
  value: string;
  label: string;
};

export type InvoiceDocumentTemplateField = {
  label?: string;
  description?: string;
  required?: boolean;
} & (
  | { type: "text" | "textarea" | "rich_text" | "number" | "checkbox" | "string" | "boolean" }
  | { type: "select" | "radio"; options: readonly InvoiceDocumentTemplateFieldOption[] }
);

export type InvoiceOrderGenerationContext = {
  container: MedusaContainer;
  order_id: string;
  fields: Readonly<Record<string, InvoiceDocumentFieldValue>>;
  get_saved_document: (documentKey: string) => Promise<GenerateInvoiceDocumentInput | undefined>;
};

export type InvoiceDocumentTemplate = {
  id: string;
  version: string;
  label?: string;
  /** Generate through the host’s explicit invoice workflow when order data is insufficient. */
  requires_finalized_invoice?: boolean;
  /** Optional host workflow for issuing or rendering an order invoice with finalized facts. */
  generate_order_invoice?: (
    context: InvoiceOrderGenerationContext,
  ) => Promise<InvoiceDocumentResult>;
  fields?: Readonly<Record<string, InvoiceDocumentTemplateField>>;
  /** Complete message catalogs keyed by BCP 47 locale. English (en-GB) is the source catalog. */
  translations?: InvoiceTranslationResources;
  render: (input: InvoiceDocumentRenderInput) => ReactElement | Promise<ReactElement>;
};

export type InvoicePluginOptions = {
  templates?: readonly InvoiceDocumentTemplate[];
  /** Host-provided catalogs override or extend each template's own catalogs by template ID. */
  translations?: Readonly<Record<string, InvoiceTranslationResources>>;
};

export type GenerateInvoiceDocumentInput = {
  document_key: string;
  order_id: string;
  /** Language used for this immutable invoice PDF. Defaults to en-GB. */
  locale?: string;
  /** Reuse the version reserved for this document and template ID on retries. */
  retain_template_version?: boolean;
  snapshot: InvoiceDocumentSnapshot;
} & (
  | { template_id?: never; template_version?: never }
  | { template_id: string; template_version: string }
);

export type InvoiceDocumentResult = {
  id: string;
  document_key: string;
  order_id: string;
  template_id: string;
  template_version: string;
  pdf_url: string;
};

export { renderInvoiceRichText } from "../lib/render-invoice-rich-text";
export { formatInvoiceDecimal, formatInvoiceList } from "../lib/invoice-i18n";
