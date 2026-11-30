import { Fragment } from 'react';
import { Heading, Text } from '@react-email/components';
import { EmailLayout } from '../components/EmailLayout';

/**
 * Ligne d'une section : texte simple, ou ligne mise en forme (courriel de service par numéro PE).
 * indent : nombre de niveaux d'indentation (2 espaces chacun, conservés par pre-wrap).
 */
export type EmailLine =
  | string
  | { kind: 'heading'; level: 1 | 2 | 3; text: string; indent?: number }
  | { kind: 'pair'; label: string; value: string; indent?: number }
  /** Puce suivie d'un texte en gras (ex. nom d'un fichier) */
  | { kind: 'bullet'; text: string; indent?: number }
  /** Lien cliquable */
  | { kind: 'link'; href: string; indent?: number };

export interface TextEmailProps {
  title: string;
  /** Mêmes sections que la version texte : chaque section est un paragraphe, chaque ligne un retour à la ligne */
  sections: EmailLine[][];
  locale: 'fr' | 'en';
}

const pad = (indent = 0) => '  '.repeat(indent);

function renderLine(line: EmailLine) {
  if (typeof line === 'string') return line;
  if (line.kind === 'bullet') {
    return (
      <>
        {pad(line.indent)}
        {'• '}
        <strong>{line.text}</strong>
      </>
    );
  }
  if (line.kind === 'link') {
    return (
      <>
        {pad(line.indent)}
        <a href={line.href} target="_blank" rel="noopener noreferrer" style={link}>{line.href}</a>
      </>
    );
  }
  if (line.kind === 'pair') {
    return (
      <>
        {pad(line.indent)}
        <strong>{line.label}</strong>
        {line.value}
      </>
    );
  }
  return (
    <>
      {pad(line.indent)}
      <span style={headingStyles[line.level]}>{line.text}</span>
    </>
  );
}

// Gabarit générique pour les courriels faits de lignes de texte (reçus, notifications internes)
export default function TextEmail({ title, sections, locale }: TextEmailProps) {
  return (
    <EmailLayout preview={title} locale={locale}>
      <Heading as="h1" style={heading}>{title}</Heading>
      {sections.map((lines, i) => (
        <Text key={i} style={text}>
          {lines.map((line, j) => (
            <Fragment key={j}>
              {j > 0 && <br />}
              {renderLine(line)}
            </Fragment>
          ))}
        </Text>
      ))}
    </EmailLayout>
  );
}

// Données d'exemple pour `npm run email`
TextEmail.PreviewProps = {
  title: 'Commande n° 1042',
  sections: [
    ['Client : Ana Tremblay', 'Courriel : ana@example.com'],
    ['Produits :', '- Pancarte 24x36 ×2 : 90,00 $', '', 'Total : 103,48 $'],
  ],
  locale: 'fr',
} satisfies TextEmailProps;

const heading = { color: '#092E5B', fontSize: '20px', margin: '0 0 16px' };
// Liens longs (signés) : coupés n'importe où plutôt que de déborder
const link = { color: '#0E4D9A', wordBreak: 'break-all' as const };
// 1 : service (INSTALLATION) ; 2 : section (Pancartes (2)) ; 3 : élément (Pancarte 1)
const headingStyles = {
  1: { fontSize: '20px', fontWeight: 700, textDecoration: 'underline' },
  2: { fontSize: '16px', fontWeight: 700, textDecoration: 'underline' },
  3: { fontWeight: 700 },
} as const;
// pre-wrap conserve l'indentation des détails grand format
const text = { color: '#111827', fontSize: '14px', lineHeight: '22px', whiteSpace: 'pre-wrap' as const };
