import * as React from "react";
import CleanTemplate from "./styles/CleanTemplate";
import ClassicTemplate from "./styles/ClassicTemplate";
import CompactTemplate from "./styles/CompactTemplate";
import { InvoiceTemplate } from "./types";
import { invoiceTemplateTranslations } from "./translations";

export const templates: Record<"clean" | "classic" | "compact", InvoiceTemplate> = {
  clean: {
    id: "clean",
    version: "1.0.0",
    translations: invoiceTemplateTranslations,
    render: async (props) => React.createElement(await CleanTemplate, props),
  },
  classic: {
    id: "classic",
    version: "1.0.0",
    translations: invoiceTemplateTranslations,
    render: async (props) => React.createElement(await ClassicTemplate, props),
  },
  compact: {
    id: "compact",
    version: "1.0.0",
    translations: invoiceTemplateTranslations,
    render: async (props) => React.createElement(await CompactTemplate, props),
  },
};

export function getTemplate(id: "clean" | "classic" | "compact"): InvoiceTemplate {
  const template = templates[id];

  if (!template) {
    console.log(`Template with id ${id} not found`);
  }

  return template;
}
