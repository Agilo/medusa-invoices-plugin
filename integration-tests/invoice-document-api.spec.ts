import { createElement } from "react";
import { Modules } from "@medusajs/framework/utils";
import { generateJwtTokenForAuthIdentity } from "@medusajs/medusa/api/auth/utils/generate-jwt-token";
import { createApiKeysWorkflow } from "@medusajs/medusa/core-flows";
import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import { INVOICE_MODULE } from "../src/modules/invoice";
import type InvoiceModuleService from "../src/modules/invoice/service";
import type {
  InvoiceDocumentSnapshot,
  InvoiceDocumentTemplate,
} from "../src/types/invoice-document";
import { invoiceTemplateTranslations } from "../src/templates/translations";
import { getOrderInvoiceSnapshot } from "../src/lib/order-invoice-snapshot";
import { generateInvoiceDocumentWorkflow, updateInvoiceSettingsWorkflow } from "../src/workflows";

const snapshot: InvoiceDocumentSnapshot = {
  schema_version: 1,
  invoice_number: "2026-42",
  issued_at: "2026-11-26T09:00:00Z",
  currency_code: "EUR",
  issuer: { name: "Test merchant" },
  lines: [{ title: "Test item", quantity: "1", unit_price: "10.00", total: "10.00" }],
  totals: { subtotal: "10.00", tax: "2.50", total: "12.50" },
  payment: { method: "card" },
};

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    it("serves a private issued PDF and renders unsaved custom previews", async () => {
      const container = getContainer();
      const users = container.resolve(Modules.USER);
      const customers = container.resolve(Modules.CUSTOMER);
      const auth = container.resolve(Modules.AUTH);
      const orders = container.resolve(Modules.ORDER);

      const admin = await users.createUsers({ email: "admin@example.invalid" });
      const buyer = await customers.createCustomers({ email: "buyer@example.invalid" });
      const other = await customers.createCustomers({ email: "other@example.invalid" });

      async function token(actorType: "user" | "customer", id: string, email: string) {
        const authIdentity = await auth.createAuthIdentities({
          provider_identities: [{ provider: "emailpass", entity_id: email }],
          app_metadata: { [`${actorType}_id`]: id },
        });
        return generateJwtTokenForAuthIdentity(
          { authIdentity, actorType, authProvider: "emailpass" },
          { secret: "supersecret", expiresIn: "1d" },
        );
      }

      const {
        result: [key],
      } = await createApiKeysWorkflow(container).run({
        input: { api_keys: [{ type: "publishable", title: "Invoice test", created_by: "" }] },
      });
      const adminHeaders = {
        Authorization: `Bearer ${await token("user", admin.id, admin.email)}`,
      };
      const storeHeaders = { "x-publishable-api-key": key.token };
      const buyerHeaders = {
        ...storeHeaders,
        Authorization: `Bearer ${await token("customer", buyer.id, buyer.email!)}`,
      };
      const otherHeaders = {
        ...storeHeaders,
        Authorization: `Bearer ${await token("customer", other.id, other.email!)}`,
      };

      const order = await orders.createOrders({
        currency_code: "eur",
        email: "invoice-buyer@example.invalid",
        customer_id: buyer.id,
        billing_address: {
          first_name: "Order",
          last_name: "Buyer",
          address_1: "Real Order Street",
          city: "Zagreb",
          postal_code: "10000",
          country_code: "hr",
          phone: "+3851000000",
        },
        shipping_address: {
          first_name: "Delivery",
          last_name: "Recipient",
          address_1: "Delivery Street 2",
          city: "Split",
          country_code: "hr",
        },
        items: [
          {
            title: "Selected order item",
            subtitle: "Blue, large",
            quantity: 2,
            unit_price: "12.50",
            is_tax_inclusive: true,
            tax_lines: [{ code: "vat", description: "VAT", rate: 25 }],
          },
        ],
        shipping_methods: [
          {
            name: "Standard delivery",
            amount: "5.00",
            tax_lines: [{ code: "shipping-vat", description: "Shipping VAT", rate: 25 }],
          },
        ],
        transactions: [
          {
            reference: "payment",
            reference_id: "pay_test_capture",
            amount: "31.25",
            currency_code: "eur",
          },
        ],
      });
      const input = { order_id: order.id, document_key: "issued:2026-42", snapshot };
      const workflow = generateInvoiceDocumentWorkflow(container);
      const { result } = await workflow.run({ input });
      expect(result).toMatchObject({ template_id: "clean", template_version: "1.0.0" });
      expect((await workflow.run({ input })).result).toEqual(result);
      const { errors } = await workflow.run({
        input: { ...input, snapshot: { ...snapshot, invoice_number: "changed" } },
        throwOnError: false,
      });
      expect(errors[0].error.message).toMatch(/different invoice input/);

      const storePath = `/store/invoices/${order.id}.pdf`;
      await expect(api.get(result.pdf_url)).rejects.toMatchObject({ response: { status: 401 } });
      await expect(api.get(storePath, { headers: storeHeaders })).rejects.toMatchObject({
        response: { status: 401 },
      });
      await expect(api.get(storePath, { headers: otherHeaders })).rejects.toMatchObject({
        response: { status: 401 },
      });
      const adminPdf = await api.get(result.pdf_url, {
        headers: adminHeaders,
        responseType: "arraybuffer",
      });
      const buyerPdf = await api.get(storePath, {
        headers: buyerHeaders,
        responseType: "arraybuffer",
      });
      expect(adminPdf.headers["cache-control"]).toBe("private, no-store");
      expect(buyerPdf.headers["cache-control"]).toBe("private, no-store");
      expect(adminPdf.data.subarray(0, 5).toString()).toBe("%PDF-");
      expect(buyerPdf.data).toEqual(adminPdf.data);

      const recent = await api.get(`/admin/invoices/${order.id}/recent`, { headers: adminHeaders });
      expect(recent.data.pdf_url).toBe(result.pdf_url);
      const history = await api.get(`/admin/invoices/${order.id}`, { headers: adminHeaders });
      expect(history.data.invoices.map(({ id }: { id: string }) => id)).toEqual([result.id]);

      const invoices = container.resolve<InvoiceModuleService>(INVOICE_MODULE);
      const render = jest.fn<
        ReturnType<InvoiceDocumentTemplate["render"]>,
        Parameters<InvoiceDocumentTemplate["render"]>
      >(() => createElement("mock-invoice-preview"));
      const template: InvoiceDocumentTemplate = {
        id: "preview-template",
        version: "2.0.0",
        translations: invoiceTemplateTranslations,
        fields: { reference: { type: "text", required: true }, note: { type: "rich_text" } },
        render,
      };
      const hostTemplate: InvoiceDocumentTemplate = {
        ...template,
        id: "host-finalized-template",
        version: "1.0.0",
        generate_order_invoice: jest.fn(async ({ order_id, fields, get_saved_document }) => {
          const document_key = `host-issued:${order_id}`;
          const saved = await get_saved_document(document_key);
          const { result } = await generateInvoiceDocumentWorkflow(container).run({
            input: saved ?? {
              document_key,
              order_id,
              template_id: "host-finalized-template",
              template_version: "1.0.0",
              snapshot: { ...snapshot, invoice_number: `HOST-${order_id}`, fields },
            },
          });
          return result;
        }),
      };
      const customTemplates = new Map([
        [template.id, template],
        [hostTemplate.id, hostTemplate],
      ]);
      const lookup = jest
        .spyOn(invoices, "getDocumentTemplate")
        .mockImplementation((id, version) => {
          const installed = customTemplates.get(id);
          if (installed?.version === version) {
            return installed as NonNullable<ReturnType<typeof invoices.getCustomDocumentTemplate>>;
          }
          throw new Error("Missing template");
        });
      const customTemplateLookup = jest
        .spyOn(invoices, "getCustomDocumentTemplate")
        .mockImplementation((id, version) =>
          customTemplates.get(id)?.version === version
            ? (customTemplates.get(id) as NonNullable<
                ReturnType<typeof invoices.getCustomDocumentTemplate>
              >)
            : undefined,
        );
      const catalog = jest.spyOn(invoices, "listCustomDocumentTemplates").mockReturnValue(
        Array.from(customTemplates.values(), (installed) => ({
          id: installed.id,
          version: installed.version,
          label: installed.id,
          fields: installed.fields!,
          locales: ["en-GB", "hr-HR"],
          translations: invoiceTemplateTranslations,
        })),
      );
      const path = "/admin/invoice-templates/preview";
      const draft = { template_id: template.id, template_version: template.version, fields: {} };
      const savedSettings = await invoices.listInvoiceSettings();
      try {
        await expect(api.post(path, draft)).rejects.toMatchObject({ response: { status: 401 } });
        await expect(
          api.post(path, { ...draft, template_version: "1.0.0" }, { headers: adminHeaders }),
        ).rejects.toMatchObject({ response: { status: 404 } });
        await expect(
          api.post(path, { ...draft, fields: { reference: false } }, { headers: adminHeaders }),
        ).rejects.toMatchObject({ response: { status: 400 } });

        const incomplete = await api.post(path, draft, {
          headers: adminHeaders,
          responseType: "arraybuffer",
        });
        expect(incomplete.status).toBe(200);

        const fields = {
          reference: "Unsaved reference",
          note: {
            type: "doc",
            content: [{ type: "paragraph", content: [{ type: "text", text: "Net 30" }] }],
          },
        };
        const preview = await api.post(
          path,
          { ...draft, fields },
          { headers: adminHeaders, responseType: "arraybuffer" },
        );
        expect(preview.headers["content-type"]).toBe("application/pdf");
        expect(preview.headers["cache-control"]).toBe("private, no-store");
        expect(preview.data.subarray(0, 5).toString()).toBe("%PDF-");
        expect(render).toHaveBeenLastCalledWith(
          expect.objectContaining({
            snapshot: expect.objectContaining({ invoice_number: "PREVIEW-001", fields }),
          }),
        );
        const visitedOrder = await api.post(
          path,
          { ...draft, fields, order_id: order.id },
          { headers: adminHeaders, responseType: "arraybuffer" },
        );
        expect(visitedOrder.data.subarray(0, 5).toString()).toBe("%PDF-");
        expect(render).toHaveBeenLastCalledWith(
          expect.objectContaining({
            order_id: order.id,
            snapshot: expect.objectContaining({
              invoice_number: `PREVIEW-${order.display_id}`,
              fields,
              buyer: expect.objectContaining({
                name: "Order Buyer",
                address: "Real Order Street, 10000 Zagreb, HR",
                email: "invoice-buyer@example.invalid",
                phone: "+3851000000",
                address_details: expect.objectContaining({
                  line_1: "Real Order Street",
                  city: "Zagreb",
                  postal_code: "10000",
                  country_code: "HR",
                }),
              }),
              ship_to: expect.objectContaining({
                name: "Delivery Recipient",
                address: "Delivery Street 2, Split, HR",
              }),
              order: expect.objectContaining({
                id: order.id,
                number: String(order.display_id),
                email: "invoice-buyer@example.invalid",
              }),
              shipping_lines: [
                expect.objectContaining({
                  name: "Standard delivery",
                  amount: "5",
                  subtotal: "5",
                  tax: "1.25",
                  total: "6.25",
                  tax_lines: [
                    expect.objectContaining({
                      name: "Shipping VAT",
                      code: "shipping-vat",
                      rate: "25",
                      amount: "1.25",
                    }),
                  ],
                }),
              ],
              lines: [
                expect.objectContaining({
                  title: "Selected order item",
                  description: "Blue, large",
                  quantity: "2",
                  unit_price: "10",
                  total: "20",
                  tax: "5",
                  is_tax_inclusive: true,
                  total_including_tax: "25",
                  tax_lines: [
                    expect.objectContaining({ name: "VAT", code: "vat", rate: "25", amount: "5" }),
                  ],
                }),
              ],
              totals: expect.objectContaining({
                tax: "6.25",
                total: "31.25",
                item_subtotal: "20",
                item_tax: "5",
                item_total: "25",
                shipping_subtotal: "5",
                shipping_tax: "1.25",
              }),
              payment: expect.objectContaining({
                transactions: [
                  expect.objectContaining({
                    reference: "payment",
                    reference_id: "pay_test_capture",
                    amount: "31.25",
                    currency_code: "EUR",
                  }),
                ],
              }),
            }),
          }),
        );
        expect(render.mock.lastCall?.[0].snapshot.fiscalization).toBeUndefined();
        await expect(
          api.post(path, { ...draft, order_id: "order_missing" }, { headers: adminHeaders }),
        ).rejects.toMatchObject({ response: { status: 404 } });
        expect((await invoices.listInvoices({})).map(({ id }) => id)).toEqual([result.id]);
        expect(await invoices.listInvoiceSettings()).toEqual(savedSettings);

        const orderSnapshot = await getOrderInvoiceSnapshot(
          container,
          order.id,
          "2026-12-07T10:00:00Z",
        );
        const snapshotInvoice = await generateInvoiceDocumentWorkflow(container).run({
          input: {
            document_key: "issued:order-snapshot",
            order_id: order.id,
            template_id: template.id,
            template_version: template.version,
            snapshot: {
              ...orderSnapshot,
              fields: { reference: "Snapshot field" },
              reference: "Reference 42",
              purchase_order_number: "PO-42",
              due_at: "2027-01-06T10:00:00Z",
              payment_terms: "Net 30",
            },
          },
        });
        expect(snapshotInvoice.result.id).toBeTruthy();
        expect(
          (await invoices.retrieveInvoice(snapshotInvoice.result.id)).document_snapshot,
        ).toMatchObject({
          reference: "Reference 42",
          purchase_order_number: "PO-42",
          due_at: "2027-01-06T10:00:00Z",
          payment_terms: "Net 30",
          shipping_lines: [expect.objectContaining({ name: "Standard delivery", tax: "1.25" })],
          payment: {
            transactions: [expect.objectContaining({ reference_id: "pay_test_capture" })],
          },
        });

        const generateOrder = await orders.createOrders({
          currency_code: "eur",
          customer_id: buyer.id,
          items: [{ title: "Order-page generation", quantity: 2, unit_price: "13.00" }],
        });
        const generatePath = `/admin/invoices/${generateOrder.id}/generate`;
        const payload = { created_by_event: "manual" };
        const configure = (reference: string) =>
          api.post(
            "/admin/invoice-settings",
            {
              custom_template: { ...draft, fields: { reference, note: fields.note } },
            },
            { headers: adminHeaders },
          );

        await configure("Saved original");
        const [first, duplicate] = await Promise.all([
          api.post(generatePath, payload, { headers: adminHeaders }),
          api.post(generatePath, payload, { headers: adminHeaders }),
        ]);
        expect(duplicate.data.id).toBe(first.data.id);
        expect(first.data).toMatchObject({
          template_id: template.id,
          template_version: template.version,
          status: "completed",
          pdf_url: `/admin/invoice-files/${first.data.id}`,
        });
        expect(first.data.document_snapshot).toMatchObject({
          invoice_number: String(generateOrder.display_id),
          fields: { reference: "Saved original", note: fields.note },
          lines: [
            {
              title: "Order-page generation",
              quantity: "2",
              unit_price: "13",
              total: "26",
              tax: "0",
            },
          ],
        });
        const recentOrderPage = await api.get(`/admin/invoices/${generateOrder.id}/recent`, {
          headers: adminHeaders,
        });
        expect(recentOrderPage.data.generated_from_order).toBe(true);
        expect(
          (await invoices.listInvoices({ order_id: generateOrder.id })).map(({ id }) => id),
        ).toEqual([first.data.id]);

        const retryOrder = await orders.createOrders({
          currency_code: "eur",
          items: [{ title: "Order-page retry", quantity: 1, unit_price: "5.00" }],
        });
        const retryPath = `/admin/invoices/${retryOrder.id}/generate`;
        render.mockImplementationOnce(() => {
          throw new Error("Simulated render failure");
        });
        await expect(api.post(retryPath, payload, { headers: adminHeaders })).rejects.toMatchObject(
          { response: { status: 500 } },
        );
        const [failed] = await invoices.listInvoices({ order_id: retryOrder.id });
        expect(failed.status).toBe("failed");
        await configure("Saved later");
        const retry = await api.post(retryPath, payload, { headers: adminHeaders });
        expect(retry.data.id).toBe(failed.id);
        expect(retry.data.document_snapshot.fields.reference).toBe("Saved original");

        const configureHostTemplate = (reference: string) =>
          api.post(
            "/admin/invoice-settings",
            {
              custom_template: {
                template_id: hostTemplate.id,
                template_version: hostTemplate.version,
                fields: { reference, note: fields.note },
              },
            },
            { headers: adminHeaders },
          );
        const hostOrder = await orders.createOrders({
          currency_code: "eur",
          customer_id: buyer.id,
          items: [{ title: "Host generated invoice", quantity: 1, unit_price: "8.00" }],
        });
        const hostGeneratePath = `/admin/invoices/${hostOrder.id}/generate`;
        await configureHostTemplate("Host original");
        const hostFirst = await api.post(hostGeneratePath, payload, { headers: adminHeaders });
        await configureHostTemplate("Changed setting after issue");
        const hostRetry = await api.post(hostGeneratePath, payload, { headers: adminHeaders });
        expect(hostTemplate.generate_order_invoice).toHaveBeenCalledTimes(2);
        expect(hostRetry.data.id).toBe(hostFirst.data.id);
        expect(hostRetry.data.document_snapshot.fields.reference).toBe("Host original");
      } finally {
        lookup.mockRestore();
        customTemplateLookup.mockRestore();
        catalog.mockRestore();
      }
    });

    it("validates and freezes the configured field values for a custom template", async () => {
      const container = getContainer();
      const invoices = container.resolve<InvoiceModuleService>(INVOICE_MODULE);
      const order = await container.resolve(Modules.ORDER).createOrders({ currency_code: "eur" });
      const render = jest.fn(() => createElement("mock-invoice-pdf"));
      const template: InvoiceDocumentTemplate = {
        id: "field-test",
        version: "1.0.0",
        translations: invoiceTemplateTranslations,
        render,
        fields: {
          reference: { type: "text", required: true },
          instructions: { type: "textarea" },
          terms: { type: "rich_text", required: true },
          delivery: { type: "select", options: [{ value: "email", label: "Email" }] },
          language: { type: "radio", options: [{ value: "en", label: "English" }] },
          include_copy: { type: "checkbox", required: true },
          copies: { type: "number" },
        },
      };
      const getTemplate = jest
        .spyOn(invoices, "getDocumentTemplate")
        .mockReturnValue(
          template as NonNullable<ReturnType<typeof invoices.getCustomDocumentTemplate>>,
        );
      const catalog = jest.spyOn(invoices, "listCustomDocumentTemplates").mockReturnValue([
        {
          id: template.id,
          version: template.version,
          label: "Field test",
          fields: template.fields ?? {},
          locales: ["en-GB", "hr-HR"],
          translations: invoiceTemplateTranslations,
        },
      ]);
      const fields = {
        reference: "PO-42",
        instructions: "First line\nSecond line",
        terms: {
          type: "doc",
          content: [
            {
              type: "paragraph",
              attrs: { textAlign: "left" },
              content: [{ type: "text", text: "Net 30", marks: [{ type: "bold" }] }],
            },
          ],
        },
        delivery: "email",
        language: "en",
        include_copy: false,
        copies: 0,
      };
      const input = {
        document_key: "issued:custom-fields",
        order_id: order.id,
        template_id: template.id,
        template_version: template.version,
        snapshot: { ...snapshot, fields },
      };
      const workflow = generateInvoiceDocumentWorkflow(container);

      try {
        for (const [name, invalid] of [
          ["reference", "PO-42\nsecond line"],
          ["reference", "   "],
          ["delivery", "post"],
          ["language", "hr"],
          ["include_copy", "false"],
          ["terms", { type: "doc", content: [{ type: "paragraph" }] }],
          ["terms", { type: "doc", content: [{ type: "paragraph", content: 1 }] }],
        ] as const) {
          const { errors } = await workflow.run({
            input: {
              ...input,
              snapshot: { ...snapshot, fields: { ...fields, [name]: invalid } },
            },
            throwOnError: false,
          });
          expect({
            name,
            invalid,
            messages: errors.map(({ error }) => error.message),
          }).toMatchObject({
            messages: [expect.stringContaining(name)],
          });
        }
        expect(await invoices.listInvoices({ document_key: input.document_key })).toEqual([]);

        const { result } = await workflow.run({ input });
        expect(render).toHaveBeenCalledWith(expect.objectContaining({ snapshot: input.snapshot }));
        expect((await invoices.retrieveInvoice(result.id)).document_snapshot).toEqual(
          input.snapshot,
        );
        const reordered = Object.fromEntries(Object.entries(fields).reverse());
        expect(
          (
            await workflow.run({
              input: { ...input, snapshot: { ...snapshot, fields: reordered } },
            })
          ).result,
        ).toEqual(result);
        const conflict = await workflow.run({
          input: {
            ...input,
            snapshot: { ...snapshot, fields: { ...fields, include_copy: true } },
          },
          throwOnError: false,
        });
        expect(conflict.errors[0].error.message).toMatch(/different invoice input/);
        expect(render).toHaveBeenCalledTimes(1);

        const storeService = container.resolve(Modules.STORE);
        let [store] = await storeService.listStores();

        if (!store) {
          [store] = await storeService.createStores([
            {
              name: "Test Store",
              supported_currencies: [{ currency_code: "eur", is_default: true }],
            },
          ]);
        }

        const update = updateInvoiceSettingsWorkflow(container);
        const settings = {
          template_id: template.id,
          template_version: template.version,
          fields,
        };
        const saved = await update.run({
          input: { store_id: store.id, custom_template: settings },
        });
        expect(saved.result.custom_template).toEqual(settings);
        expect(saved.result.template_id).toBe("clean");

        const configured = {
          document_key: "issued:configured-fields",
          order_id: order.id,
          snapshot: { ...snapshot, fields: { reference: "PO-override" } },
        };
        const { result: configuredInvoice } = await workflow.run({ input: configured });
        expect(configuredInvoice.template_id).toBe(template.id);
        expect((await invoices.retrieveInvoice(configuredInvoice.id)).document_snapshot).toEqual({
          ...snapshot,
          fields: { ...fields, reference: "PO-override" },
        });

        await update.run({
          input: {
            store_id: store.id,
            custom_template: { ...settings, fields: { ...fields, instructions: "Updated" } },
          },
        });
        expect((await workflow.run({ input: configured })).result).toEqual(configuredInvoice);
        expect(render).toHaveBeenCalledTimes(2);
      } finally {
        getTemplate.mockRestore();
        catalog.mockRestore();
      }
    });
  },
});

jest.setTimeout(60_000);
