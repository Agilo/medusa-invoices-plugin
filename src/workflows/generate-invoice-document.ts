import { isDeepStrictEqual } from "node:util";
import type { z } from "@medusajs/framework/zod";
import type { FileTypes, MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils";
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import { InvoiceCreatedByEvent, InvoiceStatus } from "../constants/invoice";
import {
  customInvoiceTemplateSettingsSchema,
  invoiceDocumentInputSchema,
  validateInvoiceTemplateFields,
} from "../lib/invoice-document-schema";
import { uploadInvoicePdf } from "../lib/render-invoice-pdf";
import { createInvoiceTranslator, DEFAULT_INVOICE_LOCALE, getAvailableInvoiceLocales } from "../lib/invoice-i18n";
import { INVOICE_MODULE } from "../modules/invoice";
import type InvoiceModuleService from "../modules/invoice/service";
import type {
  GenerateInvoiceDocumentInput,
  InvoiceDocumentResult,
} from "../types/invoice-document";

type DocumentInput = Omit<z.output<typeof invoiceDocumentInputSchema>, "retain_template_version">;
type CustomSettings = z.output<typeof customInvoiceTemplateSettingsSchema>;

function applyTemplateSettings(
  input: DocumentInput,
  configured: CustomSettings | undefined,
  useConfiguredTemplate: boolean,
) {
  if (!configured) return input;
  const selection = useConfiguredTemplate
    ? { template_id: configured.template_id, template_version: configured.template_version }
    : { template_id: input.template_id, template_version: input.template_version };
  if (
    selection.template_id !== configured.template_id ||
    selection.template_version !== configured.template_version
  ) {
    return input;
  }
  return {
    ...input,
    ...selection,
    snapshot: { ...input.snapshot, fields: { ...configured.fields, ...input.snapshot.fields } },
  };
}

async function reserveDocument(
  input: DocumentInput,
  useConfiguredTemplate: boolean,
  generatedFromOrder: boolean,
  invoices: InvoiceModuleService,
  container: MedusaContainer,
) {
  const filter = { document_key: input.document_key };
  const find = async () => {
    const [invoice] = await invoices.listInvoices(filter, { withDeleted: true });
    if (invoice?.deleted_at) {
      throw new MedusaError(
        MedusaError.Types.CONFLICT,
        "Document key belongs to a deleted invoice",
      );
    }
    return invoice;
  };
  const existing = await find();
  if (existing) {
    return existing;
  }

  const settings = generatedFromOrder
    ? undefined
    : (await invoices.listInvoiceSettings({}, { take: 1 }))[0];
  const configured = customInvoiceTemplateSettingsSchema.nullish().parse(settings?.custom_template);
  const effective = applyTemplateSettings(input, configured ?? undefined, useConfiguredTemplate);
  const template = invoices.getDocumentTemplate(effective.template_id, effective.template_version);
  if (!getAvailableInvoiceLocales(template.translations ?? {}).includes(effective.locale ?? DEFAULT_INVOICE_LOCALE)) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, `Invoice template does not support locale ${effective.locale}`);
  }
  validateInvoiceTemplateFields(template, effective.snapshot);
  const order = await container
    .resolve(Modules.ORDER)
    .retrieveOrder(input.order_id, { select: ["id", "display_id"] });
  try {
    return await invoices.createInvoices({
      ...filter,
      order_id: order.id,
      order_display_id: order.display_id,
      status: InvoiceStatus.QUEUED,
      template_id: effective.template_id,
      template_version: effective.template_version,
      document_snapshot: effective.snapshot,
      settings_snapshot: generatedFromOrder
        ? { generated_from_order: true, document_locale: effective.locale }
        : configured && effective !== input
          ? { custom_template: configured, used_configured_template: useConfiguredTemplate, document_locale: effective.locale }
          : { document_locale: effective.locale },
      created_by_event: InvoiceCreatedByEvent.MANUAL,
    });
  } catch (error) {
    const raced = await find();
    if (raced) {
      return raced;
    }
    throw error;
  }
}

export const generateInvoiceDocumentStep = createStep(
  "generate-invoice-document",
  async (
    {
      input: rawInput,
      generatedFromOrder = false,
    }: { input: GenerateInvoiceDocumentInput; generatedFromOrder?: boolean },
    { container },
  ) => {
    const parsed = invoiceDocumentInputSchema.safeParse(rawInput);
    if (!parsed.success) {
      const fields = parsed.error.issues.map(({ path }) => path.join(".")).filter(Boolean);
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        fields.length
          ? `Invalid invoice document fields: ${fields.join(", ")}`
          : "Invalid invoice document input",
      );
    }

    const { retain_template_version, ...input } = parsed.data;
    const invoices = container.resolve<InvoiceModuleService>(INVOICE_MODULE);
    const useConfiguredTemplate = rawInput.template_id === undefined;
    const reserved = await reserveDocument(
      input,
      useConfiguredTemplate,
      generatedFromOrder,
      invoices,
      container,
    );
    const stored = invoiceDocumentInputSchema.parse({
      document_key: reserved.document_key,
      order_id: reserved.order_id,
      template_id: reserved.template_id,
      template_version: reserved.template_version,
      locale: reserved.settings_snapshot.document_locale ?? DEFAULT_INVOICE_LOCALE,
      snapshot: reserved.document_snapshot,
    });
    const pinned =
      retain_template_version && stored.template_id === input.template_id
        ? { ...input, template_version: stored.template_version }
        : input;
    const configured = customInvoiceTemplateSettingsSchema
      .optional()
      .parse(reserved.settings_snapshot.custom_template);
    const requested = applyTemplateSettings(
      pinned,
      configured,
      useConfiguredTemplate && reserved.settings_snapshot.used_configured_template === true,
    );
    // JSONB can reorder keys and drop undefined optional properties.
    const matches = generatedFromOrder
      ? reserved.settings_snapshot.generated_from_order === true &&
        stored.order_id === input.order_id
      : isDeepStrictEqual(
          JSON.parse(JSON.stringify(stored)),
          JSON.parse(JSON.stringify(requested)),
        );
    if (!matches) {
      throw new MedusaError(
        MedusaError.Types.CONFLICT,
        "Document key already belongs to a different invoice input",
      );
    }

    if (reserved.status !== InvoiceStatus.COMPLETED) {
      await container.resolve(ContainerRegistrationKeys.LINK).create({
        [Modules.ORDER]: { order_id: stored.order_id },
        [INVOICE_MODULE]: { invoice_id: reserved.id },
      });
    }

    const files = container.resolve(Modules.FILE);
    const logger = container.resolve(ContainerRegistrationKeys.LOGGER);
    const upload: { file?: FileTypes.FileDTO } = {};
    const errorMessage = "Invoice document PDF generation failed";
    const { invoice, event } = await invoices
      .withDocumentLock(reserved.id, async (context) => {
        const current = await invoices.retrieveInvoice(reserved.id, undefined, context);
        if (current.status === InvoiceStatus.COMPLETED) {
          return { invoice: current };
        }

        const template = invoices.getDocumentTemplate(stored.template_id, stored.template_version);
        validateInvoiceTemplateFields(template, stored.snapshot);
        try {
          const t = await createInvoiceTranslator(template.translations, stored.locale ?? DEFAULT_INVOICE_LOCALE);
          const element = await template.render({
            invoice_id: current.id,
            order_id: stored.order_id,
            document_key: stored.document_key,
            locale: stored.locale ?? DEFAULT_INVOICE_LOCALE,
            t,
            snapshot: stored.snapshot,
          });
          upload.file = await uploadInvoicePdf(element, files, `invoice-${current.id}.pdf`);
        } catch {
          const invoice = await invoices.updateInvoices(
            {
              id: current.id,
              status: InvoiceStatus.FAILED,
              error_message: errorMessage,
            },
            context,
          );
          return { invoice, event: "invoice.failed" as const };
        }

        const invoice = await invoices.updateInvoices(
          {
            id: current.id,
            pdf_url: `/admin/invoice-files/${current.id}`,
            pdf_file_id: upload.file.id,
            status: InvoiceStatus.COMPLETED,
            completed_at: new Date(),
            error_message: null,
          },
          context,
        );
        return { invoice, event: "invoice.generated" as const };
      })
      .catch(async (error: unknown) => {
        const uploaded = upload.file;
        if (uploaded) {
          try {
            // A commit can succeed even if its acknowledgement is lost.
            // Check the saved reference under the same lock before deleting the upload.
            await invoices.withDocumentLock(reserved.id, async (context) => {
              const current = await invoices.retrieveInvoice(reserved.id, undefined, context);
              if (current.pdf_file_id !== uploaded.id) {
                await files.deleteFiles(uploaded.id);
              }
            });
          } catch {
            logger.error(
              `Failed to reconcile uploaded PDF for invoice ${reserved.id} (file ${uploaded.id})`,
            );
          }
        }
        throw error;
      });

    if (event) {
      const data =
        event === "invoice.generated"
          ? {
              invoice_id: invoice.id,
              order_id: invoice.order_id,
              order_display_id: invoice.order_display_id,
              pdf_url: invoice.pdf_url,
              template_id: invoice.template_id,
              template_version: invoice.template_version,
              completed_at: invoice.completed_at,
            }
          : { order_id: invoice.order_id, error_message: errorMessage };
      try {
        await container.resolve(Modules.EVENT_BUS).emit({ name: event, data });
      } catch {
        logger.error(`Failed to emit ${event} for invoice ${invoice.id}`);
      }
    }

    if (invoice.status !== InvoiceStatus.COMPLETED || !invoice.pdf_url) {
      throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, errorMessage);
    }

    const result: InvoiceDocumentResult = {
      id: invoice.id,
      document_key: stored.document_key,
      order_id: stored.order_id,
      template_id: stored.template_id,
      template_version: stored.template_version,
      pdf_url: invoice.pdf_url,
    };
    return new StepResponse(result);
  },
);

/** Run only after the host has authorized the order and committed issuance facts. */
export const generateInvoiceDocumentWorkflow = createWorkflow(
  "generate-invoice-document-workflow",
  function (input: GenerateInvoiceDocumentInput) {
    return new WorkflowResponse(generateInvoiceDocumentStep({ input }));
  },
);
