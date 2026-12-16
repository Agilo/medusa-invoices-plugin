import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { INVOICE_MODULE } from "../../../modules/invoice";
import type InvoiceModuleService from "../../../modules/invoice/service";

export function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const invoices = req.scope.resolve<InvoiceModuleService>(INVOICE_MODULE);
  res.json({ templates: invoices.listDocumentTemplateCatalog() });
}
