import { moduleIntegrationTestRunner } from "@medusajs/test-utils";
import { INVOICE_MODULE } from "..";
import InvoiceModuleService from "../service";
import InvoiceSettings from "../models/invoice_settings";
import Invoice from "../models/invoice";
import {
  createInvoiceTranslator,
  formatInvoiceDecimal,
  formatInvoiceList,
  getAvailableInvoiceLocales,
  mergeInvoiceTranslationResources,
} from "../../../lib/invoice-i18n";
import {
  invoiceTemplateFieldsSchema,
  validateInvoiceTemplateFields,
} from "../../../lib/invoice-document-schema";
import type { InvoiceDocumentSnapshot } from "../../../types/invoice-document";
import {
  InvoiceStatus,
  InvoiceCreatedByEvent,
  InvoiceSettingsHeaderLogoType,
  InvoiceTemplateId,
} from "../../../constants/invoice";

moduleIntegrationTestRunner<InvoiceModuleService>({
  moduleName: INVOICE_MODULE,
  moduleModels: [InvoiceSettings, Invoice],
  resolve: "./src/modules/invoice",
  moduleOptions: {
    templates: [
      {
        id: "merchant-invoice",
        version: "1",
        fields: { purchase_order: { type: "string", required: true } },
        render: jest.fn(),
      },
      { id: "merchant-invoice", version: "1.1", render: jest.fn() },
    ],
  },
  testSuite: ({ service }) => {
    describe("InvoiceModuleService", () => {
      it("resolves an installed document template by its exact ID and version", () => {
        expect(service.getDocumentTemplate("merchant-invoice", "1").id).toBe("merchant-invoice");
        expect(service.getDocumentTemplate("merchant-invoice", "1.1").version).toBe("1.1");
        expect(() => service.getDocumentTemplate("merchant-invoice", "2")).toThrow(
          "Unknown invoice document template",
        );
        for (const id of ["clean", "classic", "compact"]) {
          expect(service.getDocumentTemplate(id, "1.0.0").id).toBe(id);
        }
        expect(() => service.getDocumentTemplate("clean", "2")).toThrow(
          "Unknown invoice document template",
        );
      });

      it("uses host translations and exposes only complete invoice locales", async () => {
        const template = service.getDocumentTemplate("clean", "1.0.0");
        const resources = mergeInvoiceTranslationResources(template, {
          "en-GB": { "invoice.title": "Tax invoice" },
          "fr-FR": { "invoice.title": "Facture" },
        });

        expect(getAvailableInvoiceLocales(resources)).toContain("en-GB");
        expect(getAvailableInvoiceLocales(resources)).toContain("hr-HR");
        expect(getAvailableInvoiceLocales(resources)).not.toContain("fr-FR");
        await expect(createInvoiceTranslator(resources, "fr-FR")).rejects.toThrow(
          "does not provide a complete fr-FR translation",
        );

        const translate = await createInvoiceTranslator(resources, "en-GB");
        expect(translate("invoice.title")).toBe("Tax invoice");
        expect(formatInvoiceDecimal("1234.50", "hr-HR", 2)).toBe("1.234,50");
        expect(formatInvoiceList(["A", "B"], "en-GB")).toBe("A and B");
      });

      it("validates custom fields against the selected template version", () => {
        const snapshot: InvoiceDocumentSnapshot = {
          schema_version: 1,
          invoice_number: "TEST-1",
          issued_at: "2026-11-26T09:00:00Z",
          currency_code: "EUR",
          issuer: { name: "Test merchant" },
          lines: [{ title: "Item", quantity: "1", unit_price: "10.00", total: "10.00" }],
          totals: { subtotal: "10.00", tax: "0.00", total: "10.00" },
          payment: { method: "card" },
        };
        const template = service.getDocumentTemplate("merchant-invoice", "1");
        expect(() => validateInvoiceTemplateFields(template, snapshot)).toThrow("Missing required");
        expect(() =>
          validateInvoiceTemplateFields(template, { ...snapshot, fields: { purchase_order: 42 } }),
        ).toThrow("Unsupported or invalid");
        const extended = { ...snapshot, fields: { purchase_order: "PO-42" } };
        expect(() => validateInvoiceTemplateFields(template, extended)).not.toThrow();
        expect(() =>
          validateInvoiceTemplateFields(
            service.getDocumentTemplate("merchant-invoice", "1.1"),
            extended,
          ),
        ).toThrow("Unsupported or invalid");
      });

      it("requires nonempty, unique choices for select and radio fields", () => {
        const option = { value: "email", label: "Email" };
        expect(
          invoiceTemplateFieldsSchema.safeParse({
            delivery: { type: "select", options: [option] },
          }).success,
        ).toBe(true);
        expect(
          invoiceTemplateFieldsSchema.safeParse({
            delivery: { type: "select", options: [] },
          }).success,
        ).toBe(false);
        expect(
          invoiceTemplateFieldsSchema.safeParse({
            delivery: { type: "radio", options: [option, { ...option, label: "Email copy" }] },
          }).success,
        ).toBe(false);
      });

      it("serializes document work and makes the committed update visible to the next attempt", async () => {
        const invoice = await service.createInvoices({
          order_id: "order_for_document",
          order_display_id: 42,
          status: InvoiceStatus.QUEUED,
          template_id: "merchant-invoice",
          template_version: "1",
          document_key: "merchant-document-key",
          document_snapshot: { invoice_number: "42/WEB/1" },
          settings_snapshot: {},
          created_by_event: InvoiceCreatedByEvent.MANUAL,
        });
        let signalLocked!: () => void;
        let releaseFirst!: () => void;
        const locked = new Promise<void>((resolve) => {
          signalLocked = resolve;
        });
        const release = new Promise<void>((resolve) => {
          releaseFirst = resolve;
        });

        const first = service.withDocumentLock(invoice.id, async (context) => {
          signalLocked();
          await release;
          await service.updateInvoices(
            { id: invoice.id, status: InvoiceStatus.COMPLETED },
            context,
          );
        });
        // Surface failures to take the lock without waiting for the Jest test timeout.
        await Promise.race([locked, first]);
        const second = service.withDocumentLock(invoice.id, async (context) => {
          const current = await service.retrieveInvoice(invoice.id, undefined, context);
          return current.status;
        });
        releaseFirst();
        const [, nextStatus] = await Promise.all([first, second]);
        expect(nextStatus).toBe(InvoiceStatus.COMPLETED);
      });

      it("updates invoice as FAILED and emits event", async () => {
        const invoice = await service.createInvoices({
          template_id: InvoiceTemplateId.CLEAN,
          template_version: "1.0.0",
          order_id: "order_123",
          order_display_id: 52,
          status: InvoiceStatus.GENERATING,
          pdf_url: "http://example.png",
          created_by_event: InvoiceCreatedByEvent.MANUAL,
          settings_snapshot: {
            template_id: InvoiceTemplateId.CLEAN,
            template_version: "1.0.0",
            header_logo: {
              type: InvoiceSettingsHeaderLogoType.NONE,
              text: null,
              url: null,
            },
            header_content: null,
            footer_content: null,
            store_name: null,
            store_address: null,
            store_tax_id: null,
            bank_account_iban: null,
            bank_account_swift: null,
          },
          error_message: null,
          completed_at: new Date(),
        });

        await service.generationFailed(invoice.id, "Some error", "order_123");

        const updated = await service.retrieveInvoice(invoice.id);

        expect(updated.status).toEqual(InvoiceStatus.FAILED);
        expect(updated.error_message).toEqual("Some error");
        expect(updated.completed_at).toBeNull();
      });
    });
  },
});

jest.setTimeout(60 * 1000);
