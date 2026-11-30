import 'server-only';
import type { EmailLine } from '@/lib/email/templates/TextEmail';
import { attachmentLink } from './signedLink';

type AttachmentFile = { id: string; fileName: string };

/**
 * Section « Pièces jointes » des courriels internes, en texte brut et en HTML :
 * titre, ligne vide, puis pour chaque fichier « • nom : », le lien signé et une ligne vide.
 * groups : un groupe par numéro PE (heading) ; un seul groupe sans titre pour le courriel d'un numéro.
 */
export function attachmentEmailLines(
  title: string,
  titleLevel: 1 | 2,
  groups: { heading?: string; files: AttachmentFile[] }[],
): { text: string[]; html: EmailLine[] } {
  const text: string[] = [`${title} :`, ''];
  const html: EmailLine[] = [{ kind: 'heading', level: titleLevel, text: `${title} :` }, ''];

  for (const group of groups) {
    if (group.heading) {
      text.push(`${group.heading} :`, '');
      html.push({ kind: 'heading', level: 3, text: `${group.heading} :` }, '');
    }
    for (const f of group.files) {
      const href = attachmentLink(f.id);
      text.push(`• ${f.fileName} :`, href, '');
      html.push({ kind: 'bullet', text: `${f.fileName} :` }, { kind: 'link', href }, '');
    }
  }

  // Pas de ligne vide à la fin de la section
  text.pop();
  html.pop();
  return { text, html };
}
