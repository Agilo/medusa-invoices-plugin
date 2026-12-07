# Invoice document workflow

Use this workflow when your Medusa app has already authorized the order and finalized the invoice facts. It reserves a stable document key, saves the snapshot and template version, and uploads a private PDF. The order-based workflow, automatic events, and Admin invoice settings described in the main README are also available.

```ts
import { generateInvoiceDocumentWorkflow } from "@agilo/medusa-invoices-plugin/workflows";

const { result } = await generateInvoiceDocumentWorkflow(container).run({
  input: {
    document_key: "issued-invoice:2026-42",
    order_id: orderId,
    snapshot: {
      schema_version: 1,
      invoice_number: "2026-42",
      issued_at: "2026-11-26T09:00:00Z",
      currency_code: "EUR",
      issuer: { name: "Example Merchant" },
      lines: [{ title: "Example item", quantity: "1", unit_price: "10.00", total: "10.00" }],
      totals: { subtotal: "10.00", tax: "2.50", total: "12.50" },
      payment: { method: "card" },
    },
  },
});
```

When no custom template is selected in Invoice Settings, omitting the template ID and version uses `clean@1.0.0`. You can pass the corresponding pair for `classic` or `compact`. These use the existing predefined layouts. Choose a custom template to display additional document fields such as fiscalization details.

Retry with the same document key and snapshot to reuse the issued PDF. To retry an unfinished document after installing a newer template version with the same ID, keep the original version installed and pass `retain_template_version: true`.

## Snapshot fields

All amounts are decimal strings in the invoice currency's major units. The original required fields remain supported. Optional invoice-level fields include a due date, external reference, purchase order number, and payment terms. Other fields let templates include order reference and date, customer contact and structured address, a separate ship-to party, product and variant identifiers, tax lines, discounts and adjustments, shipping methods, and payment transaction references. `totals` also accepts item, shipping, original, gift-card, credit, paid, and refunded amounts. Optional fields should be omitted when the source system does not have a reliable value; the plugin does not infer payment methods or aggregate tax breakdowns it cannot calculate from source data. Item and shipping tax lines retain Medusa's source tax details.

`total` on an item remains the item's subtotal excluding tax (after discounts), while `total_including_tax` carries the tax-inclusive line amount. Snapshot data created from an order is useful for preview and rendering. For legally finalized invoice numbers, fiscalization, due dates, or issuer/buyer tax details that Medusa does not hold, supply the finalized snapshot through the host's invoice workflow.

Use private File Module storage. With the local provider, configure `private_upload_dir` outside the public `static` directory. The authenticated Admin download path is returned in `result.pdf_url`. A signed-in customer can download their order's invoice at `GET /store/invoices/:order_id.pdf`. The document workflow emits `invoice.generated` for a new completed PDF and `invoice.failed` when rendering or upload fails.

## Custom template fields

Declare merchant-specific fields on the template and provide their values in `snapshot.fields`. Each field can declare a display label, description, and whether an invoice must supply a value. The workflow validates the values against the selected template version and saves them with the invoice snapshot.

| Type        | Snapshot value                                                         |
| ----------- | ---------------------------------------------------------------------- |
| `text`      | Single-line string                                                     |
| `textarea`  | String with line breaks preserved                                      |
| `rich_text` | Tiptap JSON document, as returned by the existing editor's `getJSON()` |
| `select`    | One value from the field's `options`                                   |
| `radio`     | One value from the field's `options`                                   |
| `checkbox`  | `true` or `false`                                                      |
| `number`    | Finite number                                                          |

Each option has a stable `value` and a display `label`. Pass the value in the snapshot. Required text and rich text must contain non-whitespace text. An unchecked required checkbox supplies the valid value `false`. Keep an existing version's field definitions stable and register a new version when changing them.

Put the template in `src/invoices/merchant-invoice.tsx`. The example uses React and `@react-pdf/renderer`.

```tsx
import {
  renderInvoiceRichText,
  type InvoiceDocumentTemplate,
} from "@agilo/medusa-invoices-plugin/invoice-document";

export const merchantInvoiceTemplate: InvoiceDocumentTemplate = {
  id: "merchant-invoice",
  version: "1.0.0",
  fields: {
    purchase_order: { type: "text", label: "Purchase order", required: true },
    invoice_note: { type: "rich_text", label: "Invoice note" },
    delivery: {
      type: "select",
      label: "Delivery",
      options: [
        { value: "email", label: "Email" },
        { value: "post", label: "Post" },
      ],
    },
    include_copy: { type: "checkbox", label: "Include a copy" },
  },
  async render({ snapshot }) {
    const { Document, Page, Text } = await import("@react-pdf/renderer");
    const purchaseOrder = snapshot.fields?.purchase_order;
    const note = snapshot.fields?.invoice_note;
    const formattedNote = typeof note === "object" ? await renderInvoiceRichText(note) : null;
    return (
      <Document>
        <Page>
          <Text>Invoice {snapshot.invoice_number}</Text>
          {typeof purchaseOrder === "string" && <Text>Purchase order {purchaseOrder}</Text>}
          {formattedNote}
        </Page>
      </Document>
    );
  },
};
```

Import it in `medusa-config.ts`.

```ts
import { defineConfig } from "@medusajs/framework/utils";
import { merchantInvoiceTemplate } from "./src/invoices/merchant-invoice";

export default defineConfig({
  plugins: [
    {
      resolve: "@agilo/medusa-invoices-plugin",
      options: { templates: [merchantInvoiceTemplate] },
    },
  ],
});
```

Call the workflow with `template_id: "merchant-invoice"`, `template_version: "1.0.0"`, and `snapshot.fields: { purchase_order: "PO-42", delivery: "email", include_copy: false }`. To include a formatted note, add `invoice_note: editor.getJSON()` to the same fields object and render it with `renderInvoiceRichText` as shown above.

## Select a custom template in Admin

Open **Settings → Invoices**. Registered custom templates appear alongside Clean, Classic, and Compact. Choose a custom template and version, fill in the fields it declares, and save. Use the optional `label` in your template descriptor to give the selector a display name.

The document workflow uses the saved custom selection when the request omits the template ID and version. Matching saved field values provide defaults, and values supplied by the host take precedence. Issued documents and retries use the original saved values. Custom templates have a live PDF preview in Settings. The **Sample Data** and **Select Order** tabs both render the current draft fields. Select Order uses the order’s current lines, totals, currency, and billing address when available. These previews use preview numbers and do not attach fiscalization evidence to selected orders. Template renderers can receive incomplete draft fields during preview, so use a fallback for any required field that is still empty. Actual invoices use the document workflow with finalized invoice data. Predefined templates keep their existing preview and order-event generation.

## Generate an invoice from the order page

Save an order-based custom template in Invoice Settings, then use **Generate invoice** in the order’s **Latest invoice** panel. The plugin freezes the saved template version, custom fields, and order data together. Repeated requests and retries use that same invoice and its protected PDF.

Set `requires_finalized_invoice: true` on templates that need facts supplied by a host issuance workflow, such as confirmed fiscalization. Those templates are still available for settings and previews. After the host finalizes the facts, it can render the invoice through its explicit document workflow.

A template can supply `generate_order_invoice` for a host-owned finalized invoice flow. The action passes the authorized order ID and saved custom fields. The callback may use `get_saved_document` with its stable document key to recover the frozen input for that order. Return the result of the host’s document workflow.
