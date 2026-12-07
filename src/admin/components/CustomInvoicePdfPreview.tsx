import { ArrowDownTray } from "@medusajs/icons";
import type { AdminOrder } from "@medusajs/framework/types";
import { Button, Container, Heading, Label, Select, Tabs, Text } from "@medusajs/ui";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { CustomInvoiceTemplateSettings } from "../../types/invoice-settings";
import { sdk } from "../lib/sdk";

type PreviewMode = "dummy-data" | "select-order";
type PreviewSource = { settings: CustomInvoiceTemplateSettings; orderId?: string; locale: string };
type PreviewResult = PreviewSource &
  ({ type: "pdf"; url: string } | { type: "error"; message: string });

export default function CustomInvoicePdfPreview({
  settings,
  mode,
  selectedOrderId,
  orders,
  locale,
  availableLocales,
  onModeChange,
  onOrderChange,
  onLocaleChange,
}: {
  settings: CustomInvoiceTemplateSettings;
  locale: string;
  availableLocales: readonly string[];
  mode: PreviewMode;
  selectedOrderId: string;
  orders: Pick<AdminOrder, "id" | "display_id" | "created_at">[];
  onModeChange: (mode: PreviewMode) => void;
  onOrderChange: (orderId: string) => void;
  onLocaleChange: (locale: string) => void;
}) {
  const { t } = useTranslation("invoices");
  const orderId = mode === "select-order" ? selectedOrderId || undefined : undefined;
  const canPreview = mode === "dummy-data" || Boolean(orderId);
  const [result, setResult] = useState<PreviewResult>();
  const objectUrl = useRef<string>();

  useEffect(() => {
    return () => {
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    };
  }, []);

  useEffect(() => {
    if (!canPreview) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await sdk.client.fetch<Response>("/admin/invoice-templates/preview", {
          method: "POST",
          body: { ...settings, locale, ...(orderId ? { order_id: orderId } : {}) },
          headers: { accept: "application/pdf" },
          signal: controller.signal,
        });
        const pdf = await response.blob();
        if (controller.signal.aborted) return;

        const url = URL.createObjectURL(pdf);
        if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
        objectUrl.current = url;
        setResult({ settings, orderId, locale, type: "pdf", url });
      } catch (error) {
        if (controller.signal.aborted) return;
        setResult({
          settings,
          orderId,
          locale,
          type: "error",
          message: error instanceof Error ? error.message : "Could not render the invoice preview",
        });
      }
    }, 400);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [canPreview, orderId, settings, locale]);

  const isSameSource = canPreview && result?.orderId === orderId && result?.locale === locale;
  const pending = canPreview && (!isSameSource || result?.settings !== settings);
  const url = isSameSource && result?.type === "pdf" ? result.url : undefined;

  return (
    <Container className="flex h-[calc(100vh-5.3rem)] min-w-0 flex-1 flex-col divide-y overflow-hidden p-0 xl:sticky xl:top-4">
      <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-4">
        <Heading level="h2">Live Preview</Heading>
        {!pending && url ? (
          <Button variant="secondary" asChild>
            <a href={url} download="invoice-preview.pdf">
              <ArrowDownTray />
              Download Preview
            </a>
          </Button>
        ) : (
          <Button variant="secondary" disabled>
            <ArrowDownTray />
            Download Preview
          </Button>
        )}
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 px-6 py-4">
        {availableLocales.length > 1 && (
          <div className="max-w-64">
            <Label htmlFor="custom-preview-locale">{t("previewLanguage")}</Label>
            <Select value={locale} onValueChange={onLocaleChange}>
              <Select.Trigger id="custom-preview-locale" className="mt-1">
                <Select.Value />
              </Select.Trigger>
              <Select.Content>
                {availableLocales.map((value) => (
                  <Select.Item key={value} value={value}>
                    {value === "hr-HR" ? t("locale.hr") : value === "en-GB" ? t("locale.enGB") : value}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select>
          </div>
        )}
        <Tabs
          value={mode}
          onValueChange={(value) => onModeChange(value === "select-order" ? value : "dummy-data")}
        >
          <Tabs.List className="mb-3 w-full rounded-full bg-ui-bg-base-hover p-1">
            <Tabs.Trigger value="dummy-data" className="flex-1">
              Sample Data
            </Tabs.Trigger>
            <Tabs.Trigger value="select-order" className="flex-1">
              Select Order
            </Tabs.Trigger>
          </Tabs.List>
          <Tabs.Content value="dummy-data">
            <Text className="text-ui-fg-subtle" size="small">
              Using sample invoice data and the values currently in Invoice Settings.
            </Text>
          </Tabs.Content>
          <Tabs.Content value="select-order">
            <div className="max-w-64">
              <Label htmlFor="custom-preview-order">Order</Label>
              <Select value={selectedOrderId} onValueChange={onOrderChange}>
                <Select.Trigger id="custom-preview-order" className="mt-1">
                  <Select.Value placeholder="Select an order" />
                </Select.Trigger>
                <Select.Content>
                  {orders.length ? (
                    orders.map((order) => (
                      <Select.Item key={order.id} value={order.id}>
                        {order.display_id} ({new Date(order.created_at).toLocaleDateString()})
                      </Select.Item>
                    ))
                  ) : (
                    <Select.Group>
                      <Select.Label>There are no orders</Select.Label>
                    </Select.Group>
                  )}
                </Select.Content>
              </Select>
            </div>
          </Tabs.Content>
        </Tabs>
        {pending && (
          <Text role="status" className="text-ui-fg-subtle" size="small">
            Updating preview…
          </Text>
        )}
        {isSameSource && !pending && result?.type === "error" && (
          <Text role="alert" className="text-ui-fg-error" size="small">
            {result.message}
          </Text>
        )}
        {url && (
          <iframe
            title="Custom invoice PDF preview"
            src={url}
            className="min-h-0 w-full flex-1 border-0"
          />
        )}
      </div>
    </Container>
  );
}
