import { templates } from "../templates/registry";
import type { InvoiceDocumentTemplate } from "../types/invoice-document";

export const defaultInvoiceTemplate = templates.clean;

export function listPredefinedDocumentTemplates(): InvoiceDocumentTemplate[] {
  return Object.values(templates).map(({ id, version }) => getPredefinedDocumentTemplate(id, version)!);
}

export function getPredefinedDocumentTemplate(
  id: string,
  version: string,
): InvoiceDocumentTemplate | undefined {
  const template = Object.values(templates).find(
    (entry) => entry.id === id && entry.version === version,
  );
  if (!template) return;

  return {
    id,
    version,
    translations: template.translations,
    render({ order_id, invoice_id, snapshot, locale, t }) {
      const { buyer, issuer, totals } = snapshot;

      return template.render({
        order: {
          id: order_id,
          display_id: snapshot.invoice_number,
          created_at: snapshot.issued_at,
          currency_code: snapshot.currency_code,
          total: totals.total,
          subtotal: totals.subtotal,
          tax_total: totals.tax,
          discount_total: totals.discount ?? "0",
          shipping_total: totals.shipping ?? "0",
          billing_address: buyer
            ? {
                first_name: buyer.name,
                last_name: "",
                address_1: buyer.address ?? "",
                city: "",
              }
            : null,
          items: snapshot.lines.map((line, index) => ({
            id: String(index),
            title: line.title,
            variant_sku: line.sku,
            unit_price: Number(line.unit_price),
            quantity: Number(line.quantity),
            total: line.total,
          })),
        },
        settings: {
          template_id: template.id,
          template_version: template.version,
          header_logo: { type: "none", text: null, url: null },
          header_content: null,
          footer_content: null,
          store_name: issuer.name,
          store_address: issuer.address ?? null,
          store_tax_id: issuer.tax_id ?? null,
          bank_account_iban: null,
          bank_account_swift: null,
        },
        invoice: { id: invoice_id, created_at: snapshot.issued_at },
        locale,
        t,
      });
    },
  };
}
