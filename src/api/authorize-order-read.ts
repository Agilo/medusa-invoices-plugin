import * as http from "@medusajs/framework/http";
import type { MedusaRequestHandler } from "@medusajs/framework/http";

// The order policy is available on Medusa versions that support Admin RBAC.
const authorize = (
  http as typeof http & {
    authorize?: (policy: { resource: "order"; operation: "read" }) => MedusaRequestHandler;
  }
).authorize;
export const authorizeOrderRead = authorize?.({ resource: "order", operation: "read" });
