import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import { InvoiceStatus } from "../../../../constants/invoice";
import { INVOICE_MODULE } from "../../../../modules/invoice";
import type InvoiceModuleService from "../../../../modules/invoice/service";

export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const invoices = req.scope.resolve<InvoiceModuleService>(INVOICE_MODULE);
  const [invoice] = await invoices.listInvoices({
    id: req.params.invoice_id,
    document_key: { $ne: null },
    status: InvoiceStatus.COMPLETED,
  });
  if (!invoice?.pdf_file_id) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "No completed invoice PDF found");
  }

  const buffer = await req.scope.resolve(Modules.FILE).getAsBuffer(invoice.pdf_file_id);
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Content-Disposition", 'inline; filename="invoice.pdf"');
  res.type("application/pdf").send(buffer);
}
