import type { ReactNode, MouseEvent } from "react";
import { toast } from "@medusajs/ui";
import { sdk } from "../lib/sdk";

const protectedInvoiceFilePath = /^\/admin\/invoice-files\//;

async function openProtectedInvoicePdf(path: string) {
  const popup = window.open("about:blank", "_blank");
  if (popup) popup.opener = null;

  try {
    const response = await sdk.client.fetch<Response>(path, { method: "GET" });
    const objectUrl = URL.createObjectURL(await response.blob());

    if (popup) {
      popup.location.href = objectUrl;
    } else {
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = "invoice.pdf";
      link.click();
    }

    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
  } catch (error) {
    popup?.close();
    toast.error("Could not open invoice PDF", {
      description: error instanceof Error ? error.message : "Please try again.",
    });
  }
}

export default function InvoicePdfLink({ href, children }: { href: string; children: ReactNode }) {
  const isProtectedInvoiceFile = protectedInvoiceFilePath.test(href);

  return (
    <a
      href={href}
      target={isProtectedInvoiceFile ? "_blank" : undefined}
      rel={isProtectedInvoiceFile ? "noreferrer" : undefined}
      onClick={
        isProtectedInvoiceFile
          ? (event: MouseEvent<HTMLAnchorElement>) => {
              event.preventDefault();
              void openProtectedInvoicePdf(href);
            }
          : undefined
      }
    >
      {children}
    </a>
  );
}
