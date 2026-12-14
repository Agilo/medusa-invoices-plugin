import { createRequire } from "node:module";
import { z } from "zod";
import { InvoiceCreatedByEvent, InvoiceTemplateId } from "../../../constants/invoice";
import { createFindParams } from "@medusajs/medusa/api/utils/validators";

// Medusa 2.12+ exposes the Zod instance used by its validators. In older
// supported versions, Medusa and the plugin share the `zod` peer dependency.
// Keeping the extended schema on Medusa's instance avoids mixing Zod 3 and 4
// schemas when validating Admin queries.
const medusaZod = (() => {
  try {
    const loadModule = createRequire(__filename);
    return loadModule("@medusajs/framework/zod").z as typeof z;
  } catch {
    return z;
  }
})();

const invoiceTemplateIdSchema = z.nativeEnum(InvoiceTemplateId);
const InvoiceCreatedByEventSchema = z.nativeEnum(InvoiceCreatedByEvent);

export const generateInvoiceSchema = z.object({
  template_id: invoiceTemplateIdSchema.optional(),
  created_by_event: InvoiceCreatedByEventSchema.optional(),
});

export type GenerateInvoiceRequestBody = z.infer<typeof generateInvoiceSchema>;

export const adminGetInvoicesParams = createFindParams().extend({
  status: medusaZod.array(medusaZod.string()).optional(),
  created_by_event: medusaZod.array(medusaZod.string()).optional(),
  template_version: medusaZod.array(medusaZod.string()).optional(),
});
