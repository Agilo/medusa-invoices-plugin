import * as React from "react";
import { TemplateSettings } from "../routes/settings/invoices/page";
import { invoiceDummyData, orderDummyData } from "./templateDummyData";
import { TemplateProps } from "../templates/types";
import type { InvoiceTranslationFunction } from "../../types/invoice-document";
import PdfPreview from "./PdfPreview";

type DummyPdfViewerProps = {
  templateSettings: Omit<TemplateSettings, "auto_generate_on">;
  locale: string;
  t: InvoiceTranslationFunction;
  translationKey: string;
};

const DummyPdfViewer: React.FC<DummyPdfViewerProps> = ({
  templateSettings,
  locale,
  t,
  translationKey,
}) => {
  const templateProps: TemplateProps = {
    order: orderDummyData,
    settings: templateSettings,
    locale,
    t,
    invoice: invoiceDummyData,
  };

  return (
    <PdfPreview
      templateId={templateSettings.template_id}
      templateProps={templateProps}
      translationKey={translationKey}
    />
  );
};

export default DummyPdfViewer;
