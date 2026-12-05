import { getPrivacyContent, PRIVACY_CONTACT, PRIVACY_EFFECTIVE_DATE } from './privacyPolicy.content';
import styles from './PrivacyPolicyView.module.css';
 
interface Props {
  locale: string;
}
 
function formatDate(isoDate: string, locale: string): string {
  // Midi UTC : évite que le fuseau horaire décale la date d'un jour
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-CA' : 'fr-CA', {
    dateStyle: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${isoDate}T12:00:00Z`));
}
 
export function PrivacyPolicyView({ locale }: Props) {
  const c = getPrivacyContent(locale);
 
  return (
    <main className={styles.page}>
      <article className={styles.container}>
        <h1 className={styles.title}>{c.title}</h1>
        <p className={styles.effectiveDate}>
          <strong>{c.effectiveDateLabel} :</strong> {formatDate(PRIVACY_EFFECTIVE_DATE, locale)}
        </p>
 
        {c.intro.map((p) => (
          <p key={p} className={styles.paragraph}>
            {p}
          </p>
        ))}
 
        {c.sections.map((section) => (
          <section key={section.title} className={styles.section}>
            <h2 className={styles.sectionTitle}>{section.title}</h2>
            {section.paragraphs?.map((p) => (
              <p key={p} className={styles.paragraph}>
                {p}
              </p>
            ))}
            {section.items && (
              <ul className={styles.list}>
                {section.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
            {section.after?.map((p) => (
              <p key={p} className={styles.paragraph}>
                {p}
              </p>
            ))}
          </section>
        ))}
 
        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>{c.contactTitle}</h2>
          <p className={styles.paragraph}>{c.contactIntro}</p>
          <address className={styles.contact}>
            <strong>{c.contactRole}</strong>
            <a href={`mailto:${PRIVACY_CONTACT.email}`}>{PRIVACY_CONTACT.email}</a>
            <a href={`tel:+1${PRIVACY_CONTACT.phone.replace(/\D/g, '')}`}>{PRIVACY_CONTACT.phone}</a>
          </address>
        </section>
      </article>
    </main>
  );
}
 