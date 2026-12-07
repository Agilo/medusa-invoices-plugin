import renderTipTapNode from "../renderTipTapNode";
import defaultTipTapNodeStyles from "./defaultTipTapNodeStyles";
import { TemplateProps } from "../types";
import { formatCurrency, formatNumber } from "../helpers/number-format";
import { breakLongString } from "../helpers/text-wrapping";

const ClassicTemplate = (async () => {
  const { Document, Image, Page, StyleSheet, Text, View, Link } =
    await import("@react-pdf/renderer");

  const styles = StyleSheet.create({
    page: {
      backgroundColor: "#fff",
      padding: "24px",
      color: "#52525b",
      fontSize: "12px",
    },
    header: {
      padding: "12px",
      border: "1px solid #eee",
      marginBottom: "24px",
      maxWidth: "200px",
      gap: "10px",
    },
    heading: {
      fontSize: "36px",
      fontWeight: "bold",
      color: "#18181b",
      textAlign: "center",
    },
    label: {
      fontWeight: "bold",
      textTransform: "uppercase" as const,
      fontSize: "12px",
      letterSpacing: "1px",
      color: "#18181b",
    },
    itemRow: {
      display: "flex" as const,
      flexDirection: "row" as const,
      gap: "10px",
      paddingBottom: "6px",
      marginBottom: "6px",
      borderBottom: "1px solid #eee",
    },
    totals: {
      flexDirection: "row" as const,
      gap: "40px",
      justifyContent: "space-between" as const,
      padding: "8px",
      border: "1px solid #eee",
      backgroundColor: "#f9f9f9",
    },
    grandTotal: {
      fontSize: "18px",
      marginTop: "3px",
      color: "#18181b",
    },
    footer: {
      marginTop: "24px",
    },
  });

  const tipTapNodeStyles = StyleSheet.create(defaultTipTapNodeStyles);

  return ({ order, settings, locale = "en-GB", t = (key) => key }: TemplateProps) => {
    return (
      <Document language={locale}>
        <Page size="A4" style={styles.page}>
          {settings.header_logo.type !== "none" && (
            <View style={styles.header}>
              {settings.header_logo.type === "text" && settings.header_logo.text && (
                <Text style={styles.heading}>{settings.header_logo.text}</Text>
              )}

              {settings.header_logo.type === "image" && settings.header_logo.url && (
                <Image
                  src={settings.header_logo.url}
                  style={{
                    width: "auto",
                    height: "40px",
                    objectFit: "contain",
                  }}
                />
              )}

              {settings.header_content && settings.header_content.content && (
                <View>
                  {renderTipTapNode({
                    node: settings.header_content,
                    components: { View, Text, Link },
                    tipTapStyles: tipTapNodeStyles,
                  })}
                </View>
              )}
            </View>
          )}

          <View style={{ marginBottom: "36px" }}>
            <Text
              style={{
                marginBottom: "24px",
                fontSize: "36px",
                fontWeight: "bold",
                color: "#18181b",
              }}
            >
              {t("invoice.title")}
            </Text>

            <View>
              <Text style={{ marginBottom: "5px" }}>
                <Text style={styles.label}>{t("invoice.number")}:</Text> {order.display_id}
              </Text>

              <Text style={{ marginBottom: "5px" }}>
                <Text style={styles.label}>{t("invoice.date")}:</Text>{" "}
                {new Intl.DateTimeFormat(locale).format(new Date(order.created_at))}
              </Text>

              <Text>
                <Text style={styles.label}>{t("order.id")}:</Text> {order.id}
              </Text>
            </View>
          </View>

          <View
            style={{
              display: "flex",
              flexDirection: "row",
              justifyContent: "space-between",
              gap: "10px",
              marginBottom: "36px",
            }}
          >
            <View
              style={{
                flex: 1,
              }}
            >
              <Text style={[styles.label, { marginBottom: "7px" }]}>{t("address.bill_to")}:</Text>
              {order.billing_address && (
                <View>
                  <Text style={{ marginBottom: "5px" }}>
                    {`${order.billing_address.first_name} ${order.billing_address.last_name}`}
                  </Text>

                  <Text style={{ marginBottom: "5px" }}>
                    {`${order.billing_address.address_1}, ${order.billing_address.city}`}
                  </Text>

                  <Text>{order.billing_address.phone}</Text>
                </View>
              )}
            </View>

            <View
              style={{
                flex: 1,
              }}
            >
              <Text style={[styles.label, { marginBottom: "7px" }]}>{t("address.ship_to")}:</Text>

              {order.shipping_address && (
                <View>
                  <Text style={{ marginBottom: "5px" }}>
                    {`${order.shipping_address.first_name} ${order.shipping_address.last_name}`}
                  </Text>

                  <Text style={{ marginBottom: "5px" }}>
                    {`${order.shipping_address.address_1}, ${order.shipping_address.city}`}
                  </Text>

                  <Text>{order.shipping_address.phone}</Text>
                </View>
              )}
            </View>
          </View>

          <View
            style={{
              marginBottom: "18px",
            }}
          >
            <View style={[styles.itemRow]}>
              <Text style={[styles.label, { width: "30%" }]}>{t("item.title")}</Text>

              <Text style={[styles.label, { width: "20%" }]}>{t("item.sku")}</Text>

              <Text style={[styles.label, { width: "10%" }]}>{t("item.quantity")}</Text>

              <Text style={[styles.label, { width: "20%" }]}>{t("item.unit_price")}</Text>

              <Text style={[styles.label, { width: "20%" }]}>{t("item.line_total")}</Text>
            </View>

            {order.items &&
              order.items.map((i) => (
                <View key={i.id} style={styles.itemRow}>
                  <Text style={{ width: "30%" }}>{i.title}</Text>

                  <Text style={{ width: "20%" }}>
                    {i.variant_sku ? breakLongString(i.variant_sku, 12) : "-"}
                  </Text>

                  <Text style={{ width: "10%" }}>{formatNumber(i.quantity, locale)}</Text>

                  <Text style={{ width: "20%" }}>
                    {formatCurrency(i.unit_price, order.currency_code, locale)}
                  </Text>

                  <Text style={{ width: "20%" }}>
                    {formatCurrency(i.total, order.currency_code, locale)}
                  </Text>
                </View>
              ))}
          </View>

          <View style={styles.totals} wrap={false}>
            <View style={{ gap: "5px" }}>
              <Text>{t("total.subtotal")}:</Text>
              <Text>{t("total.discount")}:</Text>
              <Text>{t("total.shipping")}:</Text>
              <Text>{t("total.tax")}:</Text>
              <Text style={styles.grandTotal}>{t("total.grand")}:</Text>
            </View>

            <View style={{ gap: "5px" }}>
              <Text>{formatCurrency(order.subtotal, order.currency_code, locale)}</Text>
              <Text>{formatCurrency(order.discount_total, order.currency_code, locale)}</Text>
              <Text>{formatCurrency(order.shipping_total, order.currency_code, locale)}</Text>
              <Text>{formatCurrency(order.tax_total, order.currency_code, locale)}</Text>
              <Text style={styles.grandTotal}>
                {formatCurrency(order.total, order.currency_code, locale)}
              </Text>
            </View>
          </View>

          {(settings.store_name ||
            settings.store_address ||
            settings.store_tax_id ||
            settings.bank_account_iban ||
            settings.bank_account_swift) && (
            <View style={{ marginTop: "24px" }} wrap={false}>
              {settings.store_name && (
                <Text style={{ marginBottom: "5px" }}>{settings.store_name}</Text>
              )}
              {settings.store_address && (
                <Text style={{ marginBottom: "5px" }}>{settings.store_address}</Text>
              )}
              {settings.store_tax_id && (
                <Text style={{ marginBottom: "5px" }}>
                  TAX ID:{"  "}
                  {settings.store_tax_id}
                </Text>
              )}
              {settings.bank_account_iban && (
                <Text style={{ marginBottom: "5px" }}>
                  IBAN:{"  "}
                  {settings.bank_account_iban}
                </Text>
              )}
              {settings.bank_account_swift && (
                <Text>
                  SWIFT:{"  "}
                  {settings.bank_account_swift}
                </Text>
              )}
            </View>
          )}

          {settings.footer_content && settings.footer_content.content && (
            <View wrap={false} style={styles.footer}>
              {renderTipTapNode({
                node: settings.footer_content,
                components: { View, Text, Link },
                tipTapStyles: tipTapNodeStyles,
              })}
            </View>
          )}
        </Page>
      </Document>
    );
  };
})();

export default ClassicTemplate;
