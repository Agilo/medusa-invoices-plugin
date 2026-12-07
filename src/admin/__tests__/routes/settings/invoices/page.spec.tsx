import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import Invoices from "../../../../routes/settings/invoices/page";
import type { InvoiceTemplateCatalogEntry } from "../../../../../types/invoice-settings";
import { sdk } from "../../../../lib/sdk";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import {
  useInvoiceSettings,
  useInvoiceTemplateCatalog,
  useUpsertInvoiceSettings,
} from "../../../../hooks/invoice-settings";
import { useOrder, useOrders } from "../../../../hooks/orders";
import { InvoiceSettingsHeaderLogoType, InvoiceTemplateId } from "../../../../../constants/invoice";

vi.mock("react-router-dom", () => ({
  useSearchParams: () => [new URLSearchParams(), vi.fn()],
  useNavigate: () => vi.fn(),
}));

vi.mock("../../../../hooks/invoice-settings", () => ({
  useInvoiceSettings: vi.fn(),
  useInvoiceTemplateCatalog: vi.fn(),
  useUpsertInvoiceSettings: vi.fn(),
}));

vi.mock("../../../../hooks/orders", () => ({
  useOrders: vi.fn(),
  useOrder: vi.fn(),
}));

vi.mock("../../../../components/PdfViewer", () => ({
  default: ({ selectedOrderId }: any) => (
    <div data-testid="pdf-viewer">PDF Viewer - Order: {selectedOrderId || "none"}</div>
  ),
}));

vi.mock("../../../../components/DummyPdfViewer", () => ({
  default: () => <div data-testid="dummy-pdf-viewer">Dummy PDF Viewer</div>,
}));

vi.mock("../../../../components/TiptapEditor", () => ({
  default: ({
    ariaLabelledBy,
    onChange,
  }: {
    ariaLabelledBy?: string;
    onChange: (content: object) => void;
  }) => (
    <textarea
      aria-labelledby={ariaLabelledBy}
      onChange={(event) =>
        onChange({
          type: "doc",
          content: [{ type: "paragraph", content: [{ type: "text", text: event.target.value }] }],
        })
      }
    />
  ),
}));

describe("Preview Type Changes", () => {
  const mockInvoiceSettings = {
    settings: {
      template_id: InvoiceTemplateId.CLEAN,
      template_version: "1.0.0",
      header_logo_type: InvoiceSettingsHeaderLogoType.NONE,
      header_logo_text: null,
      header_logo_url: null,
      header_content: null,
      footer_content: null,
      store_name: "Test Store",
      store_address: "123 Test St",
      store_tax_id: "TAX123",
      bank_account_iban: "IBAN123",
      bank_account_swift: "SWIFT123",
      auto_generate_on: [],
    },
  };

  const mockOrders = {
    orders: [
      { id: "order_1", display_id: "1001", created_at: "2024-01-01" },
      { id: "order_2", display_id: "1002", created_at: "2024-01-02" },
    ],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useInvoiceTemplateCatalog).mockReturnValue({
      data: { templates: [] },
    } as unknown as ReturnType<typeof useInvoiceTemplateCatalog>);

    vi.mocked(useInvoiceSettings).mockReturnValue({
      data: mockInvoiceSettings,
      isLoading: false,
      isError: false,
    } as any);

    vi.mocked(useOrders).mockReturnValue({
      data: mockOrders,
      isLoading: false,
      isError: false,
    } as any);

    vi.mocked(useOrder).mockReturnValue({
      data: null,
      isLoading: false,
      isError: false,
    } as any);

    vi.mocked(useUpsertInvoiceSettings).mockReturnValue({
      mutateAsync: vi.fn().mockResolvedValue({}),
      isPending: false,
    } as any);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("edits and saves only the fields declared by the selected custom template", async () => {
    const user = userEvent.setup();
    const template: InvoiceTemplateCatalogEntry = {
      id: "merchant",
      label: "Merchant invoice",
      version: "1.2.0",
      locales: ["en-GB", "hr-HR"],
      translations: {
        "en-GB": { "invoice.title": "Invoice" },
        "hr-HR": { "invoice.title": "Račun" },
      },
      fields: {
        reference: { type: "text", label: "Reference" },
        delivery_notes: { type: "textarea", label: "Delivery notes" },
        terms: { type: "rich_text", label: "Terms" },
        delivery: {
          type: "select",
          label: "Delivery",
          options: [{ value: "email", label: "Email" }],
        },
        language: {
          type: "radio",
          label: "Language",
          options: [{ value: "en", label: "English" }],
        },
        include_copy: { type: "checkbox", label: "Include copy", required: true },
        copies: { type: "number", label: "Copies" },
      },
    };
    vi.mocked(useInvoiceTemplateCatalog).mockReturnValue({
      data: { templates: [template] },
    } as unknown as ReturnType<typeof useInvoiceTemplateCatalog>);
    const save = vi.mocked(useUpsertInvoiceSettings)().mutateAsync;
    const requestPreview = vi
      .spyOn(sdk.client, "fetch")
      .mockImplementation(
        async () => new Response(new Blob(["%PDF-"], { type: "application/pdf" })),
      );
    const createObjectURL = vi
      .fn()
      .mockReturnValueOnce("blob:initial")
      .mockReturnValueOnce("blob:edited")
      .mockReturnValueOnce("blob:order")
      .mockReturnValueOnce("blob:sample-again")
      .mockReturnValue("blob:croatian");
    const revokeObjectURL = vi.fn();
    vi.stubGlobal(
      "URL",
      class extends URL {
        static createObjectURL = createObjectURL;
        static revokeObjectURL = revokeObjectURL;
      },
    );

    render(<Invoices />);

    expect(screen.getByDisplayValue("Test Store")).toBeVisible();
    await user.click(screen.getByRole("radio", { name: /merchant invoice/i }));

    expect(screen.queryByDisplayValue("Test Store")).toBeNull();
    expect(screen.queryByTestId("dummy-pdf-viewer")).toBeNull();
    const previewTitle = "Custom invoice PDF preview";
    expect(await screen.findByTitle(previewTitle)).toHaveAttribute("src", "blob:initial");
    await user.type(screen.getByRole("textbox", { name: "Reference" }), "PO-42");
    await user.type(
      screen.getByRole("textbox", { name: "Delivery notes" }),
      "Line one{enter}Line two",
    );
    fireEvent.change(screen.getByRole("textbox", { name: "Terms" }), {
      target: { value: "Net 30" },
    });
    expect(screen.getByRole("combobox", { name: "Delivery" })).toBeVisible();
    await user.click(screen.getByRole("radio", { name: "English" }));
    expect(screen.getByRole("checkbox", { name: "Include copy" })).not.toBeChecked();
    await user.type(screen.getByRole("spinbutton", { name: "Copies" }), "-1.5");
    await waitFor(() =>
      expect(screen.getByTitle(previewTitle)).toHaveAttribute("src", "blob:edited"),
    );
    expect(requestPreview).toHaveBeenLastCalledWith(
      "/admin/invoice-templates/preview",
      expect.objectContaining({
        method: "POST",
        body: expect.objectContaining({
          template_id: "merchant",
          template_version: "1.2.0",
          fields: expect.objectContaining({ reference: "PO-42", language: "en", copies: -1.5 }),
        }),
      }),
    );
    expect(save).not.toHaveBeenCalled();
    expect(screen.getByRole("link", { name: "Download Preview" })).toHaveAttribute(
      "href",
      "blob:edited",
    );
    await user.click(screen.getByRole("tab", { name: "Select Order" }));
    expect(screen.queryByTitle(previewTitle)).toBeNull();
    HTMLElement.prototype.scrollIntoView ??= vi.fn();
    const orderPicker = screen.getByRole("combobox", { name: "Order" });
    fireEvent.keyDown(orderPicker, { key: "ArrowDown" });
    await screen.findByRole("option", { name: /1001/ });
    await user.keyboard("{Enter}");
    expect(await screen.findByTitle(previewTitle)).toHaveAttribute("src", "blob:order");
    expect(requestPreview).toHaveBeenLastCalledWith(
      "/admin/invoice-templates/preview",
      expect.objectContaining({
        body: expect.objectContaining({
          order_id: "order_1",
          fields: expect.objectContaining({ reference: "PO-42" }),
        }),
      }),
    );
    await user.click(screen.getByRole("tab", { name: "Sample Data" }));
    expect(await screen.findByTitle(previewTitle)).toHaveAttribute("src", "blob:sample-again");
    expect(requestPreview.mock.lastCall?.[1]?.body).not.toHaveProperty("order_id");
    expect(requestPreview.mock.lastCall?.[1]?.body).toMatchObject({
      fields: { reference: "PO-42" },
    });
    const localePicker = screen.getByRole("combobox", { name: "previewLanguage" });
    fireEvent.keyDown(localePicker, { key: "ArrowDown" });
    fireEvent.click(await screen.findByRole("option", { name: "locale.hr" }));
    await waitFor(() =>
      expect(screen.getByTitle(previewTitle)).toHaveAttribute("src", "blob:croatian"),
    );
    expect(requestPreview.mock.lastCall?.[1]?.body).toMatchObject({ locale: "hr-HR" });
    await user.click(screen.getByRole("button", { name: "Save Settings" }));

    expect(save).toHaveBeenCalledWith({
      custom_template: {
        template_id: "merchant",
        template_version: "1.2.0",
        fields: {
          reference: "PO-42",
          delivery_notes: "Line one\nLine two",
          terms: {
            type: "doc",
            content: [{ type: "paragraph", content: [{ type: "text", text: "Net 30" }] }],
          },
          language: "en",
          include_copy: false,
          copies: -1.5,
        },
      },
    });
    await user.click(screen.getByRole("radio", { name: /clean/i }));
    expect(screen.getByDisplayValue("Test Store")).toBeVisible();
    expect(screen.getByTestId("dummy-pdf-viewer")).toBeInTheDocument();
    expect(revokeObjectURL.mock.calls).toEqual([
      ["blob:initial"],
      ["blob:edited"],
      ["blob:order"],
      ["blob:sample-again"],
      ["blob:croatian"],
    ]);
  });
});
