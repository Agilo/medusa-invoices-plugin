import { MedusaError } from "@medusajs/framework/utils";
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import { getOrderInvoiceKey } from "../lib/order-invoice-key";
import { getOrderInvoiceSnapshot } from "../lib/order-invoice-snapshot";
import { invoiceDocumentInputSchema } from "../lib/invoice-document-schema";
import { INVOICE_MODULE } from "../modules/invoice";
import type InvoiceModuleService from "../modules/invoice/service";
import type { GenerateInvoiceDocumentInput } from "../types/invoice-document";
import type { CustomInvoiceTemplateSettings } from "../types/invoice-settings";
import { generateInvoiceDocumentStep } from "./generate-invoice-document";

type CustomOrderInvoiceInput = {
  order_id: string;
  settings?: CustomInvoiceTemplateSettings;
};

type OrderInvoiceDocument = Extract<GenerateInvoiceDocumentInput, { template_id: string }>;

const prepareCustomOrderInvoice = createStep(
  "prepare-custom-order-invoice",
  async ({ order_id, settings }: CustomOrderInvoiceInput, { container }) => {
    const invoices = container.resolve<InvoiceModuleService>(INVOICE_MODULE);
    const document_key = getOrderInvoiceKey(order_id);
    const [previous] = await invoices.listInvoices({ document_key });
    if (previous) {
      return new StepResponse<OrderInvoiceDocument>(
        invoiceDocumentInputSchema.parse({
          document_key,
          order_id,
          template_id: previous.template_id,
          template_version: previous.template_version,
          snapshot: previous.document_snapshot,
        }),
      );
    }
    const [issued] = await invoices.listInvoices(
      { order_id, document_key: { $ne: null } },
      { take: 1 },
    );
    if (issued) {
      throw new MedusaError(
        MedusaError.Types.CONFLICT,
        "Order already has an explicit invoice document",
      );
    }

    const template =
      settings &&
      invoices.getCustomDocumentTemplate(settings.template_id, settings.template_version);
    if (!settings || !template) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "The selected custom invoice template is unavailable",
      );
    }
    if (template.requires_finalized_invoice) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "The selected template requires finalized invoice data from its document workflow",
      );
    }

    const snapshot = await getOrderInvoiceSnapshot(container, order_id, new Date().toISOString());
    return new StepResponse<OrderInvoiceDocument>({
      document_key,
      order_id,
      template_id: settings.template_id,
      template_version: settings.template_version,
      snapshot: { ...snapshot, fields: settings.fields },
    });
  },
);

export const generateCustomOrderInvoiceWorkflow = createWorkflow(
  "generate-custom-order-invoice-workflow",
  function (input: CustomOrderInvoiceInput) {
    const document = prepareCustomOrderInvoice(input);
    return new WorkflowResponse(
      generateInvoiceDocumentStep({ input: document, generatedFromOrder: true }),
    );
  },
);
