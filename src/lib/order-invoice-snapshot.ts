import type { BigNumberInput, MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MathBN, Modules } from "@medusajs/framework/utils";
import type {
  InvoiceDocumentAdjustment,
  InvoiceDocumentParty,
  InvoiceDocumentShippingLine,
  InvoiceDocumentSnapshot,
  InvoiceDocumentTaxLine,
} from "../types/invoice-document";

const decimal = (value: BigNumberInput) => MathBN.convert(value).toFixed();
const present = (value: string | null | undefined) => value?.trim() || undefined;

function formatAddress(address: {
  address_1?: string | null;
  address_2?: string | null;
  city?: string | null;
  province?: string | null;
  postal_code?: string | null;
  country_code?: string | null;
}) {
  const locality = [present(address.postal_code), present(address.city)].filter(Boolean).join(" ");
  return [
    present(address.address_1),
    present(address.address_2),
    present(locality),
    present(address.province),
    present(address.country_code)?.toUpperCase(),
  ]
    .filter(Boolean)
    .join(", ");
}

function partyFromAddress(
  address:
    | {
        first_name?: string | null;
        last_name?: string | null;
        company?: string | null;
        phone?: string | null;
        address_1?: string | null;
        address_2?: string | null;
        city?: string | null;
        province?: string | null;
        postal_code?: string | null;
        country_code?: string | null;
      }
    | undefined,
  email?: string | null,
): InvoiceDocumentParty | undefined {
  if (!address) return undefined;
  const company = present(address.company);
  const personName = [present(address.first_name), present(address.last_name)]
    .filter(Boolean)
    .join(" ");
  const name = company || personName;
  if (!name) return undefined;
  const addressDetails = {
    line_1: present(address.address_1),
    line_2: present(address.address_2),
    city: present(address.city),
    province: present(address.province),
    postal_code: present(address.postal_code),
    country_code: present(address.country_code)?.toUpperCase(),
  };
  return {
    name,
    address: formatAddress(address) || undefined,
    email: present(email),
    phone: present(address.phone),
    company,
    address_details: Object.values(addressDetails).some(Boolean) ? addressDetails : undefined,
  };
}

function taxLinesFrom(
  lines:
    | readonly {
        description?: string | null;
        code?: string | null;
        rate?: number | null;
        raw_total?: BigNumberInput;
        total?: BigNumberInput;
      }[]
    | undefined,
): InvoiceDocumentTaxLine[] {
  return (lines ?? []).map((line) => ({
    name: present(line.description) || present(line.code) || "Tax",
    code: present(line.code),
    rate: line.rate == null ? undefined : decimal(line.rate),
    amount: decimal(line.raw_total ?? line.total ?? 0),
  }));
}

function adjustmentsFrom(
  adjustments:
    | readonly {
        description?: string | null;
        code?: string | null;
        raw_amount?: BigNumberInput;
        amount: BigNumberInput;
      }[]
    | undefined,
): InvoiceDocumentAdjustment[] {
  return (adjustments ?? []).map((adjustment) => ({
    description: present(adjustment.description),
    code: present(adjustment.code),
    amount: decimal(adjustment.raw_amount ?? adjustment.amount),
  }));
}

export async function getOrderInvoiceSnapshot(
  container: MedusaContainer,
  orderId: string,
  issuedAt?: string,
): Promise<InvoiceDocumentSnapshot> {
  const [
    order,
    {
      data: [store],
    },
  ] = await Promise.all([
    container.resolve(Modules.ORDER).retrieveOrder(orderId, {
      select: [
        "id",
        "display_id",
        "custom_display_id",
        "created_at",
        "currency_code",
        "email",
        "locale",
        "status",
        "is_draft_order",
        "total",
        "subtotal",
        "tax_total",
        "discount_total",
        "discount_tax_total",
        "item_total",
        "item_subtotal",
        "item_tax_total",
        "original_total",
        "original_subtotal",
        "original_tax_total",
        "gift_card_total",
        "gift_card_tax_total",
        "credit_line_total",
        "shipping_total",
        "shipping_subtotal",
        "shipping_tax_total",
        "shipping_discount_total",
        "summary.*",
        "transactions.*",
      ],
      relations: [
        "billing_address",
        "shipping_address",
        "items",
        "items.tax_lines",
        "items.adjustments",
        "shipping_methods",
        "shipping_methods.tax_lines",
        "shipping_methods.adjustments",
        "transactions",
      ],
    }),
    container.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "store",
      fields: [
        "name",
        "invoice_settings.store_name",
        "invoice_settings.store_address",
        "invoice_settings.store_tax_id",
      ],
      pagination: { take: 1 },
    }),
  ]);

  const settings = store?.invoice_settings;
  const buyerAddress = order.billing_address ?? order.shipping_address;
  const buyer = partyFromAddress(buyerAddress, order.email);
  const shipTo = partyFromAddress(order.shipping_address, order.email);
  const lines = (order.items ?? []).map((item) => {
    const taxRate = MathBN.sum(...(item.tax_lines ?? []).map(({ rate }) => rate));
    const unitPrice = item.raw_unit_price ?? item.unit_price;
    return {
      title: item.title,
      sku: present(item.variant_sku),
      quantity: decimal(item.raw_quantity ?? item.quantity),
      unit_price: decimal(
        item.is_tax_inclusive
          ? MathBN.div(unitPrice, MathBN.add(1, MathBN.div(taxRate, 100)))
          : unitPrice,
      ),
      total: decimal(
        MathBN.sub(item.raw_total ?? item.total, item.raw_tax_total ?? item.tax_total),
      ),
      tax: decimal(item.raw_tax_total ?? item.tax_total),
      product_id: present(item.product_id),
      variant_id: present(item.variant_id),
      product_title: present(item.product_title),
      description: present(item.product_description) || present(item.subtitle),
      variant_title: present(item.variant_title),
      barcode: present(item.variant_barcode),
      option_values: item.variant_option_values ?? undefined,
      is_gift_card: item.is_giftcard,
      is_tax_inclusive: item.is_tax_inclusive,
      original_subtotal: decimal(item.raw_original_subtotal ?? item.original_subtotal),
      original_tax: decimal(item.raw_original_tax_total ?? item.original_tax_total),
      discount: decimal(item.raw_discount_total ?? item.discount_total),
      discount_tax: decimal(item.raw_discount_tax_total ?? item.discount_tax_total),
      total_including_tax: decimal(item.raw_total ?? item.total),
      tax_lines: taxLinesFrom(item.tax_lines),
      adjustments: adjustmentsFrom(item.adjustments),
    };
  });
  const shippingLines: InvoiceDocumentShippingLine[] = (order.shipping_methods ?? []).map(
    (method) => ({
      name: method.name,
      description: present(method.description),
      amount: decimal(method.raw_amount ?? method.amount),
      subtotal: decimal(method.raw_subtotal ?? method.subtotal),
      tax: decimal(method.raw_tax_total ?? method.tax_total),
      discount: decimal(method.raw_discount_total ?? method.discount_total),
      total: decimal(method.raw_total ?? method.total),
      tax_lines: taxLinesFrom(method.tax_lines),
      adjustments: adjustmentsFrom(method.adjustments),
    }),
  );
  const transactions = (order.transactions ?? []).map((transaction) => ({
    reference: present(transaction.reference),
    reference_id: present(transaction.reference_id),
    amount: decimal(transaction.raw_amount ?? transaction.amount),
    currency_code: transaction.currency_code.toUpperCase(),
    created_at: new Date(transaction.created_at).toISOString(),
  }));

  return {
    schema_version: 1,
    invoice_number: `${issuedAt ? "" : "PREVIEW-"}${order.custom_display_id ?? order.display_id}`,
    issued_at: issuedAt ?? new Date(order.created_at).toISOString(),
    currency_code: order.currency_code.toUpperCase(),
    issuer: {
      name: settings?.store_name || store?.name || "Store",
      address: settings?.store_address || undefined,
      tax_id: settings?.store_tax_id || undefined,
    },
    buyer,
    ship_to: shipTo,
    order: {
      id: order.id,
      number: order.custom_display_id ?? String(order.display_id),
      created_at: new Date(order.created_at).toISOString(),
      email: present(order.email),
      locale: present(order.locale),
      status: order.status,
      is_draft: order.is_draft_order,
    },
    lines,
    shipping_lines: shippingLines,
    totals: {
      subtotal: decimal(order.raw_subtotal ?? order.subtotal),
      tax: decimal(order.raw_tax_total ?? order.tax_total),
      total: decimal(order.raw_total ?? order.total),
      discount: decimal(order.raw_discount_total ?? order.discount_total),
      discount_tax: decimal(order.raw_discount_tax_total ?? order.discount_tax_total),
      shipping: decimal(order.raw_shipping_total ?? order.shipping_total),
      shipping_subtotal: decimal(order.raw_shipping_subtotal ?? order.shipping_subtotal),
      shipping_tax: decimal(order.raw_shipping_tax_total ?? order.shipping_tax_total),
      shipping_discount: decimal(order.shipping_discount_total),
      item_subtotal: decimal(order.raw_item_subtotal ?? order.item_subtotal),
      item_tax: decimal(order.raw_item_tax_total ?? order.item_tax_total),
      item_total: decimal(order.raw_item_total ?? order.item_total),
      original_subtotal: decimal(order.raw_original_subtotal ?? order.original_subtotal),
      original_tax: decimal(order.raw_original_tax_total ?? order.original_tax_total),
      original_total: decimal(order.raw_original_total ?? order.original_total),
      gift_card: decimal(order.raw_gift_card_total ?? order.gift_card_total),
      gift_card_tax: decimal(order.raw_gift_card_tax_total ?? order.gift_card_tax_total),
      credit: decimal(order.raw_credit_line_total ?? order.credit_line_total),
      amount_paid: order.summary
        ? decimal(order.summary.raw_paid_total ?? order.summary.paid_total)
        : undefined,
      amount_refunded: order.summary
        ? decimal(order.summary.raw_refunded_total ?? order.summary.refunded_total)
        : undefined,
    },
    payment: { method: "Payment method unavailable", transactions },
  };
}
