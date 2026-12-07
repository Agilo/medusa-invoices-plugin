import type { IFileModuleService } from "@medusajs/framework/types";
import type { ReactElement } from "react";

export async function renderInvoicePdf(element: ReactElement) {
  const { renderToBuffer } = await import("@react-pdf/renderer");
  return renderToBuffer(element);
}

export async function uploadInvoicePdf(
  element: ReactElement,
  fileService: IFileModuleService,
  filename: string,
) {
  const buffer = await renderInvoicePdf(element);

  return fileService.createFiles({
    filename,
    access: "private",
    mimeType: "application/pdf",
    content: buffer.toString("base64"),
  });
}
