import "server-only";
import { sendEmail, CUSTOMER_REPLY_TO } from "@/lib/email/sendEmail";
import { renderTextEmail } from "@/lib/email/renderTextEmail";
import { CONTACT } from "@/shared/constants/contact";
import type { LegacyOrderDetail } from "../legacyOrder.schema";
import { renderLegacyOrdersPdf, type PdfLocale } from "./legacyOrdersPdf";

const TEMPLATES = {
  fr: {
    subject: (count: number) => `Historique de ${count > 1 ? `${count} commandes` : "commande"} | Pancarte Express`,
    title: "Historique de commandes",
    greeting: "Bonjour,",
    intro: (count: number) =>
      count > 1
        ? `Vous trouverez ci-joint, en PDF, le détail de ${count} commandes passées sur l'ancien site de Pancarte Express.`
        : "Vous trouverez ci-joint, en PDF, le détail d'une commande passée sur l'ancien site de Pancarte Express.",
    message: "Message de notre équipe :",
    contact: `Pour toute question : ${CONTACT.mainPhone} · ${CONTACT.infoEmail}`,
    filename: "historique-commandes-pancarte-express.pdf",
  },
  en: {
    subject: (count: number) => `History of ${count > 1 ? `${count} orders` : "your order"} | Pancarte Express`,
    title: "Order history",
    greeting: "Hello,",
    intro: (count: number) =>
      count > 1
        ? `Please find attached, as a PDF, the details of ${count} orders placed on the former Pancarte Express website.`
        : "Please find attached, as a PDF, the details of an order placed on the former Pancarte Express website.",
    message: "Message from our team:",
    contact: `For any question: ${CONTACT.mainPhone} · ${CONTACT.infoEmail}`,
    filename: "order-history-pancarte-express.pdf",
  },
} satisfies Record<PdfLocale, unknown>;

/** Envoie le PDF des commandes archivées à l'adresse choisie par le superAdmin. Lève en cas d'échec. */
export async function sendLegacyOrdersEmail(params: {
  to: string;
  orders: LegacyOrderDetail[];
  locale: PdfLocale;
  message: string | null;
}): Promise<void> {
  const { to, orders, locale, message } = params;
  const t = TEMPLATES[locale];

  const pdf = await renderLegacyOrdersPdf(orders, locale);

  const sections: string[][] = [[t.greeting], [t.intro(orders.length)]];
  if (message) sections.push([t.message, ...message.split(/\r?\n/)]);
  sections.push([t.contact]);

  await sendEmail({
    to,
    replyTo: CUSTOMER_REPLY_TO,
    subject: t.subject(orders.length),
    text: [...sections, ["Pancarte Express"]].map((lines) => lines.join("\n")).join("\n\n"),
    html: await renderTextEmail({ title: t.title, sections, locale }),
    attachments: [{ filename: t.filename, content: pdf, contentType: "application/pdf" }],
  });
}
