import type { JSONContent } from "@tiptap/react";
import type { ReactNode } from "react";
import { renderTipTapNode } from "../templates/renderTipTapNode";
import defaultTipTapNodeStyles from "../templates/styles/defaultTipTapNodeStyles";

/** Render the contents of a Tiptap document inside a React PDF page. */
export async function renderInvoiceRichText(document: JSONContent): Promise<ReactNode> {
  const { Link, Text, View } = await import("@react-pdf/renderer");
  return renderTipTapNode({
    node: document,
    tipTapStyles: defaultTipTapNodeStyles,
    components: { Link, Text, View },
  });
}
