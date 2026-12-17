import "server-only";
import path from "node:path";
import { Document, Font, Image, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { formatCents } from "@/lib/pricing/money";
import { LOGO_FILE } from "@/lib/email/constants";
import { CONTACT } from "@/shared/constants/contact";
import { LEGACY_STATUS_KEYS, type LegacyAddress, type LegacyOrderDetail } from "../legacyOrder.schema";

export type PdfLocale = "fr" | "en";

// Pas de césure automatique : elle coupait les adresses web et les courriels (« up-loads »)
Font.registerHyphenationCallback((word) => [word]);

const LABELS = {
  fr: {
    docTitle: "Historique de commandes",
    source: "Commandes de l'ancien site de Pancarte Express",
    order: (n: string) => `Commande n°${n}`,
    member: "Compte membre",
    guest: "Invité",
    account: "Compte",
    items: "Articles",
    noItems: "Aucun article",
    quantity: "Quantité",
    billing: "Adresse de facturation",
    shipping: "Adresse de livraison",
    amounts: "Montants",
    shippingCost: "Livraison",
    taxes: "Taxes",
    total: "Total",
    payment: "Paiement",
    note: "Note du client",
    page: (p: number, t: number) => `Page ${p} / ${t}`,
    statuses: { completed: "Terminée", cancelled: "Annulée", processing: "En traitement", onHold: "En attente" },
  },
  en: {
    docTitle: "Order history",
    source: "Orders from the former Pancarte Express website",
    order: (n: string) => `Order #${n}`,
    member: "Member account",
    guest: "Guest",
    account: "Account",
    items: "Items",
    noItems: "No items",
    quantity: "Quantity",
    billing: "Billing address",
    shipping: "Shipping address",
    amounts: "Amounts",
    shippingCost: "Shipping",
    taxes: "Taxes",
    total: "Total",
    payment: "Payment",
    note: "Customer note",
    page: (p: number, t: number) => `Page ${p} / ${t}`,
    statuses: { completed: "Completed", cancelled: "Cancelled", processing: "Processing", onHold: "On hold" },
  },
} satisfies Record<PdfLocale, unknown>;

/**
 * La police intégrée (Helvetica) ne connaît que les caractères Windows-1252 (accents français compris).
 * Les espaces spéciales (ex. l'espace fine des montants en fr-CA) deviennent des espaces ; le reste (emojis…) est retiré.
 */
const CP1252_EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");
function pdfText(value: string): string {
  return Array.from(value.replace(/[\u2000-\u200B\u202F\u205F\u3000]/g, " "), (ch) => {
    const code = ch.codePointAt(0)!;
    return code <= 0xff || CP1252_EXTRA.has(ch) ? ch : "";
  }).join("");
}

const DARK = "#092E5B";
const MUTED = "#5F7FA8";
const LINE = "#D8E8F8";

const styles = StyleSheet.create({
  page: { paddingTop: 36, paddingBottom: 48, paddingHorizontal: 40, fontFamily: "Helvetica", fontSize: 10, color: "#1A1A2E" },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 14 },
  logo: { width: 120 },
  headerText: { alignItems: "flex-end" },
  docTitle: { fontFamily: "Helvetica-Bold", fontSize: 11, color: DARK },
  source: { fontSize: 8, color: MUTED, marginTop: 2 },
  orderTitle: { fontFamily: "Helvetica-Bold", fontSize: 18, color: DARK },
  meta: { flexDirection: "row", flexWrap: "wrap", marginTop: 6, marginBottom: 4 },
  pill: { borderWidth: 1, borderColor: LINE, borderRadius: 8, paddingVertical: 2, paddingHorizontal: 6, marginRight: 6, marginBottom: 4, fontSize: 9, color: DARK },
  account: { fontSize: 9, color: MUTED, marginBottom: 6 },
  block: { borderWidth: 1, borderColor: LINE, borderRadius: 6, padding: 10, marginTop: 10 },
  blockTitle: { fontFamily: "Helvetica-Bold", fontSize: 9, color: DARK, textTransform: "uppercase", marginBottom: 6, letterSpacing: 0.5 },
  item: { paddingTop: 6, paddingBottom: 6 },
  itemBorder: { borderTopWidth: 1, borderTopColor: "#EEF4FB" },
  itemHead: { flexDirection: "row", justifyContent: "space-between", marginBottom: 4 },
  itemName: { fontFamily: "Helvetica-Bold", color: DARK, flex: 1, paddingRight: 8 },
  itemQty: { width: 80 },
  itemPrice: { width: 80, textAlign: "right" },
  detail: { flexDirection: "row", marginBottom: 2 },
  detailLabel: { width: "38%", fontFamily: "Helvetica-Bold", color: MUTED, paddingRight: 8 },
  detailValue: { width: "62%" },
  columns: { flexDirection: "row" },
  column: { flex: 1 },
  columnGap: { width: 10 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 2, width: 260 },
  grandTotal: { fontFamily: "Helvetica-Bold", color: DARK, borderTopWidth: 1, borderTopColor: LINE, paddingTop: 3, marginTop: 2 },
  footer: { position: "absolute", bottom: 20, left: 40, right: 40, flexDirection: "row", justifyContent: "space-between", fontSize: 8, color: MUTED },
});

const dateFormatters = new Map<PdfLocale, Intl.DateTimeFormat>();
function formatDate(iso: string, locale: PdfLocale): string {
  let f = dateFormatters.get(locale);
  if (!f) {
    f = new Intl.DateTimeFormat(`${locale}-CA`, { dateStyle: "long", timeStyle: "short", timeZone: "America/Toronto" });
    dateFormatters.set(locale, f);
  }
  return f.format(new Date(iso));
}

/**
 * Pièces jointes : le PDF garde seulement le nom du fichier. Les adresses web de l'ancien site
 * ne s'ouvrent plus, et elles débordaient de la page.
 */
function detailText(value: string): string {
  return value
    .replace(/\s*\(https?:\/\/[^)\s]+\)/g, "")
    .replace(/https?:\/\/\S+/g, (url) => decodeURIComponent(url.split("/").pop() ?? url));
}

function addressLines(a: LegacyAddress): string[] {
  const name = [a.firstName, a.lastName].filter(Boolean).join(" ");
  const cityLine = [a.city, a.state, a.postcode].filter(Boolean).join(" ");
  return [a.company, name, a.address1, a.address2, cityLine, a.country !== "CA" ? a.country : null, a.phone, a.email]
    .filter((line): line is string => Boolean(line));
}

function OrderPages({ order, locale }: { order: LegacyOrderDetail; locale: PdfLocale }) {
  const L = LABELS[locale];
  const money = (cents: number | null) => (cents == null ? "-" : pdfText(formatCents(cents, locale)));
  const statusKey = (LEGACY_STATUS_KEYS as Record<string, keyof typeof L.statuses | undefined>)[order.status];
  const status = statusKey ? L.statuses[statusKey] : order.status;

  return (
    // Une <Page> par commande : chaque commande commence sur une nouvelle page, jamais deux sur la même
    <Page size="LETTER" style={styles.page} wrap>
      <View style={styles.header} fixed>
        {/* eslint-disable-next-line jsx-a11y/alt-text -- composant PDF, pas une image HTML */}
        <Image style={styles.logo} src={path.join(process.cwd(), LOGO_FILE)} />
        <View style={styles.headerText}>
          <Text style={styles.docTitle}>{pdfText(L.docTitle)}</Text>
          <Text style={styles.source}>{pdfText(L.source)}</Text>
        </View>
      </View>

      <Text style={styles.orderTitle}>{pdfText(L.order(order.orderNumber))}</Text>
      <View style={styles.meta}>
        <Text style={styles.pill}>{pdfText(formatDate(order.placedAt, locale))}</Text>
        <Text style={styles.pill}>{pdfText(status)}</Text>
        <Text style={styles.pill}>{pdfText(order.wasMember ? L.member : L.guest)}</Text>
      </View>
      {order.accountEmail && order.accountEmail !== order.billingEmail && (
        <Text style={styles.account}>{pdfText(`${L.account} : ${order.accountEmail}`)}</Text>
      )}

      <View style={styles.block}>
        <Text style={styles.blockTitle}>{pdfText(L.items)}</Text>
        {order.items.length === 0 && <Text>{pdfText(L.noItems)}</Text>}
        {order.items.map((item, i) => (
          <View key={i} style={i > 0 ? [styles.item, styles.itemBorder] : styles.item}>
            <View style={styles.itemHead} minPresenceAhead={40}>
              <Text style={styles.itemName}>{pdfText(item.name)}</Text>
              <Text style={styles.itemQty}>{pdfText(`${L.quantity} : ${item.quantity}`)}</Text>
              <Text style={styles.itemPrice}>{money(item.totalCents)}</Text>
            </View>
            {item.details.map((d, j) => (
              <View key={j} style={styles.detail} wrap={false}>
                <Text style={styles.detailLabel}>{pdfText(d.label)}</Text>
                <Text style={styles.detailValue}>{pdfText(detailText(d.value))}</Text>
              </View>
            ))}
          </View>
        ))}
      </View>

      {(order.billing || order.shipping) && (
        <View style={styles.columns} wrap={false}>
          {order.billing && (
            <View style={[styles.block, styles.column]}>
              <Text style={styles.blockTitle}>{pdfText(L.billing)}</Text>
              {addressLines(order.billing).map((line, i) => (
                <Text key={i}>{pdfText(line)}</Text>
              ))}
            </View>
          )}
          {order.billing && order.shipping && <View style={styles.columnGap} />}
          {order.shipping && (
            <View style={[styles.block, styles.column]}>
              <Text style={styles.blockTitle}>{pdfText(L.shipping)}</Text>
              {addressLines(order.shipping).map((line, i) => (
                <Text key={i}>{pdfText(line)}</Text>
              ))}
            </View>
          )}
        </View>
      )}

      <View style={styles.block} wrap={false}>
        <Text style={styles.blockTitle}>{pdfText(L.amounts)}</Text>
        {order.fees.map((fee, i) => (
          <View key={i} style={styles.totalRow}>
            <Text>{pdfText(fee.name)}</Text>
            <Text>{money(fee.totalCents)}</Text>
          </View>
        ))}
        {order.shippingCents != null && order.shippingCents !== 0 && (
          <View style={styles.totalRow}>
            <Text>{pdfText(L.shippingCost)}</Text>
            <Text>{money(order.shippingCents)}</Text>
          </View>
        )}
        <View style={styles.totalRow}>
          <Text>{pdfText(L.taxes)}</Text>
          <Text>{money(order.taxCents)}</Text>
        </View>
        <View style={[styles.totalRow, styles.grandTotal]}>
          <Text>{pdfText(L.total)}</Text>
          <Text>{money(order.totalCents)}</Text>
        </View>
        {order.paymentMethod && (
          <View style={styles.totalRow}>
            <Text>{pdfText(L.payment)}</Text>
            <Text>{pdfText(order.paymentMethod)}</Text>
          </View>
        )}
      </View>

      {order.customerNote && (
        <View style={styles.block}>
          <Text style={styles.blockTitle}>{pdfText(L.note)}</Text>
          <Text>{pdfText(order.customerNote)}</Text>
        </View>
      )}

      <View style={styles.footer} fixed>
        <Text>{pdfText(`Pancarte Express · ${CONTACT.mainPhone} · ${CONTACT.infoEmail}`)}</Text>
        <Text render={({ pageNumber, totalPages }) => L.page(pageNumber, totalPages)} />
      </View>
    </Page>
  );
}

/** PDF des commandes archivées : une commande par page (plusieurs pages si elle est longue). */
export function renderLegacyOrdersPdf(orders: LegacyOrderDetail[], locale: PdfLocale): Promise<Buffer> {
  return renderToBuffer(
    <Document title={LABELS[locale].docTitle} author="Pancarte Express" language={locale}>
      {orders.map((order) => (
        <OrderPages key={order.id} order={order} locale={locale} />
      ))}
    </Document>,
  );
}
