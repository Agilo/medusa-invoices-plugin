import {
  AbstractEventBusModuleService,
  InjectTransactionManager,
  MedusaContext,
  MedusaError,
  MedusaService,
} from "@medusajs/framework/utils";
import type { EntityManager } from "@medusajs/framework/mikro-orm/postgresql";
import type { Context } from "@medusajs/framework/types";
import { getPredefinedDocumentTemplate, listPredefinedDocumentTemplates } from "../../lib/default-invoice-template";
import { getAvailableInvoiceLocales, mergeInvoiceTranslationResources } from "../../lib/invoice-i18n";
import {
  invoiceTemplateFieldsSchema,
  isInvoiceTemplateIdentifier,
} from "../../lib/invoice-document-schema";
import type { InvoiceDocumentTemplate, InvoicePluginOptions, InvoiceTranslationResources } from "../../types/invoice-document";
import type { InvoiceTemplateCatalogEntry } from "../../types/invoice-settings";
import { InvoiceStatus, InvoiceTemplateId } from "../../constants/invoice";
import Invoice from "./models/invoice";
import InvoiceSettings from "./models/invoice_settings";

type ResolvedInvoiceDocumentTemplate = InvoiceDocumentTemplate & { translations: InvoiceTranslationResources };

class InvoiceModuleService extends MedusaService({
  Invoice,
  InvoiceSettings,
}) {
  protected eventBusService_: AbstractEventBusModuleService;

  private readonly documentTemplates = new Map<string, ResolvedInvoiceDocumentTemplate>();
  private readonly hostTranslations: NonNullable<InvoicePluginOptions["translations"]>;

  constructor(
    container: { event_bus: AbstractEventBusModuleService },
    options: InvoicePluginOptions = {},
  ) {
    super(container, options);
    this.eventBusService_ = container.event_bus;
    this.hostTranslations = options.translations ?? {};

    const predefinedIds = new Set<string>(Object.values(InvoiceTemplateId));
    for (const template of options.templates ?? []) {
      if (
        !isInvoiceTemplateIdentifier(template?.id) ||
        !isInvoiceTemplateIdentifier(template.version) ||
        typeof template.render !== "function" ||
        (template.generate_order_invoice !== undefined &&
          typeof template.generate_order_invoice !== "function") ||
        (template.requires_finalized_invoice !== undefined &&
          typeof template.requires_finalized_invoice !== "boolean") ||
        (template.label !== undefined && !isInvoiceTemplateIdentifier(template.label)) ||
        !invoiceTemplateFieldsSchema.safeParse(template.fields).success
      ) {
        throw new MedusaError(MedusaError.Types.INVALID_DATA, "Invalid invoice document template");
      }
      const key = JSON.stringify([template.id, template.version]);
      if (predefinedIds.has(template.id) || this.documentTemplates.has(key)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Reserved or duplicate invoice template: ${template.id}@${template.version}`,
        );
      }
      const merged = this.withHostTranslations(template);
      if (!getAvailableInvoiceLocales(merged.translations).includes("en-GB")) {
        throw new MedusaError(MedusaError.Types.INVALID_DATA, `Invoice template ${template.id}@${template.version} requires a complete en-GB catalog`);
      }
      this.documentTemplates.set(key, { ...merged, fields: structuredClone(template.fields) });
    }
  }

  private withHostTranslations(template: InvoiceDocumentTemplate): ResolvedInvoiceDocumentTemplate {
    return {
      ...template,
      translations: mergeInvoiceTranslationResources(template, this.hostTranslations[template.id]),
    };
  }

  listCustomDocumentTemplates(): InvoiceTemplateCatalogEntry[] {
    return Array.from(this.documentTemplates.values(), ({ id, version, label, fields, translations }) => ({
      id,
      version,
      label: label ?? id,
      fields: fields ?? {},
      locales: getAvailableInvoiceLocales(translations),
      translations,
    }));
  }

  listDocumentTemplateCatalog() {
    const templates = [
      ...listPredefinedDocumentTemplates().map((template) => this.withHostTranslations(template)),
      ...Array.from(this.documentTemplates.values()),
    ];
    return templates.map(({ id, version, label, fields, translations }) => ({
      id,
      version,
      label: label ?? id,
      fields: fields ?? {},
      locales: getAvailableInvoiceLocales(translations),
      translations,
    }));
  }

  getCustomDocumentTemplate(id: string, version: string): ResolvedInvoiceDocumentTemplate | undefined {
    return this.documentTemplates.get(JSON.stringify([id, version]));
  }

  getDocumentTemplate(id: string, version: string): ResolvedInvoiceDocumentTemplate {
    const template =
      getPredefinedDocumentTemplate(id, version) ?? this.getCustomDocumentTemplate(id, version);
    if (!template) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Unknown invoice document template: ${id}@${version}`,
      );
    }
    return this.withHostTranslations(template);
  }

  @InjectTransactionManager()
  async withDocumentLock<T>(
    id: string,
    work: (context: Context<EntityManager>) => Promise<T>,
    @MedusaContext() context: Context<EntityManager> = {},
  ): Promise<T> {
    const manager = context.transactionManager;
    if (!manager) {
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        "Invoice transaction manager is unavailable",
      );
    }
    await manager.execute('select "id" from "invoice" where "id" = ? for update', [id]);
    return work(context);
  }

  async generationFailed(id: string, error_message: string, order_id: string) {
    const failedInvoice = await this.updateInvoices({
      id,
      status: InvoiceStatus.FAILED,
      error_message,
      completed_at: null,
    });

    if (
      !failedInvoice ||
      failedInvoice.status !== InvoiceStatus.FAILED ||
      failedInvoice.completed_at !== null
    ) {
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        `Failed to mark invoice ${id} as FAILED`,
      );
    }

    this.eventBusService_.emit(
      {
        name: "invoice.failed",
        data: {
          order_id,
          error_message,
        },
      },
      {},
    );
  }
}

export default InvoiceModuleService;
