import styles from "./Footer.module.css";

import Image from "next/image";

import { useTranslations } from 'next-intl';
import { CONTACT, mailtoHref, telHref } from "@/shared/constants/contact";
import { LocalLink } from "@/shared/components/LocalLink";

export default function Footer() {

    const t = useTranslations('footer');

    return (
        <>
            <div className={styles.footer}>
                <div className={styles.whitespace}></div>

                <div className={styles.details}>
                    <Image src="/footer/Logo-footer.png" alt={t('logoAlt')} className={styles.logo} width={297} height={81} style={{ width: '100%', height: 'auto' }} />
                    <p>
                        {t('availability')}
                        <br />
                        <br />
                        <LocalLink href="/privacy-policy">{t('privacyPolicy')}</LocalLink>
                    </p>
                </div>

                <div className={styles.contacts}>
                    <h3>{t('contact')}</h3>
                    
                    <div className={styles.serviceResidentiel}>
                        <h5>{t('contactResidential')}</h5>
                        <a href={telHref(CONTACT.mainPhone)}>{CONTACT.mainPhone}</a>
                        <br />
                        <a href={mailtoHref(CONTACT.infoEmail)}>{CONTACT.infoEmail}</a>
                    </div>

                    <div className={styles.serviceCommercial}>
                        <h5>{t('contactCommercial')}</h5>
                        <a href={telHref(CONTACT.commercialPhone)}>{CONTACT.commercialPhone}</a>
                        <br />
                        <a href={mailtoHref(CONTACT.commercialEmail)}>{CONTACT.commercialEmail}</a>
                    </div>

                    <div className={styles.serviceFacturation}>
                        <h5>{t('contactAccounting')}</h5>
                        <a href={telHref(CONTACT.accountingPhone)}>{CONTACT.accountingPhone}</a>
                        <br />
                        <a href={mailtoHref(CONTACT.accountingEmail)}>{CONTACT.accountingEmail}</a>
                    </div>
                </div>

                <div className={styles.partners}>
                    <h3>{t('partners')}</h3>
                    <a href="https://superimpression.com/fr_CA/" target="_blank" rel="noopener noreferrer"><Image src="/footer/1-partenaire.png" alt='superimpression' className={styles.logo} width={229} height={65} /></a>
                    <a href="https://www.toutpourlecourtier.com/" target="_blank" rel="noopener noreferrer"><Image src="/footer/2-partenaire.png" alt='toutpourlecourtier' className={styles.logo} width={138} height={58} /></a>
                </div>
                
                <div className={styles.whitespace}></div>
            </div>

            <div className={styles.creditsContainer}>
                <p className={styles.credits}>
                    {t('credits')}{' '}
                    <br />
                    <a
                        href="https://www.linkedin.com/in/cristian-fermin-lopez"
                        target="_blank"
                        rel="noopener noreferrer"
                        className={styles.creditsLink}
                    >
                        Cristian Fermin Lopez
                    </a>
                </p>
            </div>
        </>
    );
}