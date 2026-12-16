import { model } from "@medusajs/framework/utils";
import { InvoiceCreatedByEvent, InvoiceStatus } from "../../../constants/invoice";

const Invoice = model
  .define("invoice", {
    id: model.id({ prefix: "inv" }).primaryKey(),
    order_id: model.text(),
    order_display_id: model.number(),
    status: model.enum(InvoiceStatus),
    completed_at: model.dateTime().nullable(),
    pdf_url: model.text().nullable(),
    template_id: model.text(),
    template_version: model.text(),
    settings_snapshot: model.json(),
    document_key: model.text().nullable(),
    document_snapshot: model.json().nullable(),
    pdf_file_id: model.text().nullable(),
    error_message: model.text().nullable(),
    created_by_event: model.enum(InvoiceCreatedByEvent),
  })
  .indexes([
    { on: ["order_id"] },
    {
      on: ["document_key"],
      unique: true,
      // Override Medusa's default active-row scope so a deleted invoice still reserves its key.
      where: "document_key IS NOT NULL AND (deleted_at IS NULL OR deleted_at IS NOT NULL)",
    },
  ]);

export default Invoice;
