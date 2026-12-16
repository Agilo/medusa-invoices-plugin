import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework";
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils";
import { InvoiceStatus } from "../../../../constants/invoice";
import { INVOICE_MODULE } from "../../../../modules/invoice";
import type InvoiceModuleService from "../../../../modules/invoice/service";

export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const { order_id } = req.params;
  const id = req.auth_context?.actor_id;

  if (!order_id) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Order ID is required.");
  }

  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY);

  const { data: orders } = await query.graph({
    entity: "order",
    fields: ["id", "display_id", "customer_id"],
    filters: { id: order_id },
  });

  const order = orders[0];

  if (!order) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, `Order with id ${order_id} not found`);
  }

  if (!id || order.customer_id !== id) {
    throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "You do not have access to this invoice");
  }

  const invoices = req.scope.resolve<InvoiceModuleService>(INVOICE_MODULE);
  const [document] = await invoices.listInvoices(
    { order_id, document_key: { $ne: null }, status: InvoiceStatus.COMPLETED },
    { take: 1, order: { created_at: "DESC", id: "DESC" } },
  );
  const invoice =
    document ??
    (
      await invoices.listInvoices(
        { order_id, document_key: null },
        { take: 1, order: { created_at: "DESC", id: "DESC" } },
      )
    )[0];
  if (!invoice || invoice.status !== InvoiceStatus.COMPLETED || !invoice.pdf_url) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "No completed invoice document for this order",
    );
  }
  let buffer: Buffer;
  if (invoice.pdf_file_id) {
    buffer = Buffer.from(await req.scope.resolve(Modules.FILE).getAsBuffer(invoice.pdf_file_id));
  } else if (!invoice.document_key) {
    // Older generated invoices stored only the File Module URL.
    const response = await fetch(invoice.pdf_url);
    if (!response.ok) {
      throw new MedusaError(MedusaError.Types.NOT_FOUND, "Failed to retrieve invoice PDF");
    }
    buffer = Buffer.from(await response.arrayBuffer());
  } else {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Invoice PDF is missing");
  }
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Content-Disposition", `attachment; filename="invoice-${order.display_id}.pdf"`);
  res.type("application/pdf").send(buffer);
}
