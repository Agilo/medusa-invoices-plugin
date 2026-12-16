import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { InvoiceCreatedByEvent } from "../../../../../constants/invoice";
import {
  customInvoiceTemplateSettingsSchema,
  invoiceDocumentInputSchema,
} from "../../../../../lib/invoice-document-schema";
import { DEFAULT_INVOICE_LOCALE } from "../../../../../lib/invoice-i18n";
import { getOrderInvoiceKey } from "../../../../../lib/order-invoice-key";
import { INVOICE_MODULE } from "../../../../../modules/invoice";
import type InvoiceModuleService from "../../../../../modules/invoice/service";
import { generateCustomOrderInvoiceWorkflow } from "../../../../../workflows/generate-custom-order-invoice";
import createInvoiceWorkflow from "../../../../../workflows/generate-invoice";
import { authorizeOrderRead } from "../../../../authorize-order-read";
import type { GenerateInvoiceRequestBody } from "../../validators";

export async function POST(
  req: AuthenticatedMedusaRequest<GenerateInvoiceRequestBody>,
  res: MedusaResponse,
) {
  const { order_id } = req.params;
  const { template_id, created_by_event } = req.validatedBody ?? {};

  if (!template_id && (!created_by_event || created_by_event === InvoiceCreatedByEvent.MANUAL)) {
    const invoices = req.scope.resolve<InvoiceModuleService>(INVOICE_MODULE);
    const [[settings], [previous]] = await Promise.all([
      invoices.listInvoiceSettings({}, { take: 1 }),
      invoices.listInvoices({ document_key: getOrderInvoiceKey(order_id) }),
    ]);
    const selection = customInvoiceTemplateSettingsSchema
      .nullish()
      .parse(settings?.custom_template);
    if (selection || previous?.settings_snapshot.generated_from_order === true) {
      const checkOrderRead = authorizeOrderRead;
      if (checkOrderRead) {
        await new Promise<void>((resolve, reject) => {
          const authorization = checkOrderRead(req, res, (error) =>
            error ? reject(error) : resolve(),
          );
          void Promise.resolve(authorization).catch(reject);
        });
      }
      const template =
        selection &&
        invoices.getCustomDocumentTemplate(selection.template_id, selection.template_version);
      if (!previous && selection && template?.generate_order_invoice) {
        const result = await template.generate_order_invoice({
          container: req.scope,
          order_id,
          fields: selection.fields,
          get_saved_document: async (document_key) => {
            const [record] = await invoices.listInvoices({ document_key, order_id }, { take: 1 });
            if (!record) return;
            return invoiceDocumentInputSchema.parse({
              document_key,
              order_id,
              template_id: record.template_id,
              template_version: record.template_version,
              locale: record.settings_snapshot.document_locale ?? DEFAULT_INVOICE_LOCALE,
              snapshot: record.document_snapshot,
            });
          },
        });
        const invoice = await invoices.retrieveInvoice(result.id);
        if (invoice.order_id !== order_id || invoice.template_id !== template.id) {
          throw new MedusaError(
            MedusaError.Types.UNEXPECTED_STATE,
            "The order workflow returned a different invoice",
          );
        }
        res.json(invoice);
      } else {
        const { result } = await generateCustomOrderInvoiceWorkflow(req.scope).run({
          input: { order_id, settings: selection ?? undefined },
        });
        res.json(await invoices.retrieveInvoice(result.id));
      }
      return;
    }
  }

  const { result } = await createInvoiceWorkflow(req.scope).run({
    input: { order_id, ...(template_id && { template_id }), created_by_event },
  });

  res.json(result);
}
