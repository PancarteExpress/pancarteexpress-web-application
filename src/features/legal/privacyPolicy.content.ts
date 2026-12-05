/**
 * Politique de confidentialité — contenu FR/EN.
 * Gardé ici plutôt que dans messages/ : texte juridique long, rarement modifié.
 * À chaque modification du contenu, mettre à jour EFFECTIVE_DATE.
 */
 
export const PRIVACY_EFFECTIVE_DATE = '2026-12-15'; // TODO : mettre la date réelle du lancement
 
export const PRIVACY_CONTACT = {
  email: 'info@pancarteexpress.com',
  phone: '514-825-2709',
} as const;
 
export interface PrivacySection {
  title: string;
  paragraphs?: string[];
  items?: string[];
  /** Paragraphes affichés après la liste */
  after?: string[];
}
 
export interface PrivacyContent {
  metaTitle: string;
  metaDescription: string;
  title: string;
  effectiveDateLabel: string;
  intro: string[];
  sections: PrivacySection[];
  contactTitle: string;
  contactIntro: string;
  contactRole: string;
}
 
const fr: PrivacyContent = {
  metaTitle: 'Politique de confidentialité',
  metaDescription:
    'Comment Pancarte Express recueille, utilise, conserve et protège vos renseignements personnels.',
  title: 'Politique de confidentialité',
  effectiveDateLabel: 'Date d’entrée en vigueur',
  intro: [
    'Votre vie privée est importante pour nous. Cette politique explique quels renseignements personnels Pancarte Express recueille, pourquoi, avec qui ils sont partagés, combien de temps ils sont conservés et quels sont vos droits, conformément à la Loi sur la protection des renseignements personnels dans le secteur privé du Québec.',
  ],
  sections: [
    {
      title: '1. Renseignements que nous recueillons',
      paragraphs: [
        'Nous recueillons les renseignements que vous nous fournissez lorsque vous créez un compte, passez une commande, faites une demande de service ou nous contactez :',
      ],
      items: [
        'Nom, prénom et nom de l’entreprise ou de l’agence',
        'Adresse courriel et numéro de téléphone',
        'Adresse de facturation et adresses d’installation ou de livraison',
        'Détails de vos commandes et demandes de service (produits, dates, notes, fichiers joints)',
        'Mot de passe, conservé uniquement sous forme chiffrée (nous n’y avons jamais accès)',
        'Si vous vous connectez avec Google : votre nom, votre adresse courriel et l’identifiant de votre compte Google',
      ],
      after: [
        'Nous enregistrons aussi la date de votre dernière connexion, afin d’appliquer la règle de conservation décrite à la section 5.',
      ],
    },
    {
      title: '2. Utilisation des renseignements',
      paragraphs: ['Nous utilisons vos renseignements uniquement pour :'],
      items: [
        'Créer et gérer votre compte',
        'Traiter vos commandes, planifier les installations et effectuer les livraisons',
        'Vous facturer et tenir nos registres comptables',
        'Vous envoyer les courriels liés à votre compte et à vos commandes (confirmations, réinitialisation du mot de passe, avis d’inactivité)',
        'Répondre à vos questions',
        'Respecter nos obligations légales',
      ],
      after: [
        'Nous ne vendons ni ne louons vos renseignements personnels, et nous ne les utilisons pas à des fins de publicité ciblée.',
      ],
    },
    {
      title: '3. Partage avec des tiers',
      paragraphs: [
        'Seuls les membres de notre équipe qui en ont besoin pour leur travail ont accès à vos renseignements. Nous faisons aussi appel aux prestataires suivants, qui ne peuvent les utiliser que pour nous fournir leur service :',
      ],
      items: [
        'Vercel — hébergement du site web',
        'Neon — hébergement de la base de données',
        'SMTP2GO — envoi des courriels',
        'OptimoRoute — planification des installations (adresse, coordonnées et détails de la demande)',
        'Google — connexion avec un compte Google, si vous choisissez cette option',
      ],
      after: [
        'Certains de ces prestataires conservent les données sur des serveurs situés à l’extérieur du Québec, notamment aux États-Unis. Avant de leur confier des renseignements, nous nous assurons qu’ils offrent une protection adéquate.',
        'Nous pouvons aussi communiquer des renseignements aux autorités lorsque la loi l’exige.',
      ],
    },
    {
      title: '4. Témoins (cookies) et stockage local',
      paragraphs: [
        'Le site utilise uniquement des témoins et un stockage local essentiels à son fonctionnement :',
      ],
      items: [
        'Témoin de session : vous garder connecté à votre compte',
        'Témoin de langue : retenir votre choix entre le français et l’anglais',
        'Stockage local du navigateur : conserver le contenu de votre panier',
      ],
      after: [
        'Nous n’utilisons aucun outil de statistiques ou de publicité qui suit votre navigation.',
      ],
    },
    {
      title: '5. Durée de conservation',
      items: [
        'Compte inactif : un compte sans connexion pendant un an est supprimé automatiquement, avec les renseignements qui y sont associés. Un courriel d’avertissement vous est envoyé au moins 30 jours avant la suppression ; il suffit de vous connecter pour conserver votre compte.',
        'Commandes et factures : conservées le temps exigé par les lois fiscales et comptables.',
        'Vous pouvez demander la suppression de votre compte en tout temps (voir section 6).',
      ],
    },
    {
      title: '6. Vos droits',
      paragraphs: ['Vous pouvez en tout temps :'],
      items: [
        'Accéder aux renseignements que nous détenons sur vous',
        'Faire corriger un renseignement inexact ou incomplet (la plupart peuvent être modifiés directement dans votre compte)',
        'Retirer votre consentement ou demander la suppression de vos renseignements, sous réserve de nos obligations légales',
        'Obtenir vos renseignements dans un format technologique structuré et couramment utilisé',
      ],
      after: [
        'Pour exercer ces droits, écrivez-nous à l’adresse indiquée à la section 9. Nous répondons dans un délai de 30 jours.',
        'Si vous n’êtes pas satisfait de notre réponse, vous pouvez déposer une plainte auprès de la Commission d’accès à l’information du Québec.',
      ],
    },
    {
      title: '7. Sécurité',
      paragraphs: [
        'Nous protégeons vos renseignements par des mesures raisonnables : connexion chiffrée (HTTPS), mots de passe chiffrés, accès limité aux personnes autorisées. Aucune méthode de transmission ou de stockage n’étant parfaitement sûre, nous ne pouvons toutefois garantir une sécurité absolue.',
        'En cas d’incident de confidentialité présentant un risque de préjudice sérieux, nous vous en aviserons, ainsi que la Commission d’accès à l’information, comme l’exige la loi.',
      ],
    },
    {
      title: '8. Modifications de cette politique',
      paragraphs: [
        'Nous pouvons mettre à jour cette politique pour refléter l’évolution de nos pratiques. La date d’entrée en vigueur en haut de la page indique la dernière version.',
      ],
    },
  ],
  contactTitle: '9. Nous joindre',
  contactIntro:
    'Pour toute question sur cette politique ou pour exercer vos droits, communiquez avec notre responsable :',
  contactRole: 'Responsable de la protection des renseignements personnels',
};
 
const en: PrivacyContent = {
  metaTitle: 'Privacy Policy',
  metaDescription:
    'How Pancarte Express collects, uses, retains and protects your personal information.',
  title: 'Privacy Policy',
  effectiveDateLabel: 'Effective date',
  intro: [
    'Your privacy matters to us. This policy explains what personal information Pancarte Express collects, why, who it is shared with, how long it is kept and what your rights are, in accordance with Quebec’s Act respecting the protection of personal information in the private sector.',
  ],
  sections: [
    {
      title: '1. Information we collect',
      paragraphs: [
        'We collect the information you provide when you create an account, place an order, submit a service request or contact us:',
      ],
      items: [
        'First and last name, and company or agency name',
        'Email address and phone number',
        'Billing address and installation or delivery addresses',
        'Details of your orders and service requests (products, dates, notes, attached files)',
        'Password, stored only in encrypted form (we never have access to it)',
        'If you sign in with Google: your name, email address and Google account identifier',
      ],
      after: [
        'We also record the date of your last sign-in, to apply the retention rule described in section 5.',
      ],
    },
    {
      title: '2. How we use your information',
      paragraphs: ['We use your information only to:'],
      items: [
        'Create and manage your account',
        'Process your orders, schedule installations and make deliveries',
        'Invoice you and keep our accounting records',
        'Send you emails about your account and orders (confirmations, password resets, inactivity notices)',
        'Answer your questions',
        'Meet our legal obligations',
      ],
      after: [
        'We do not sell or rent your personal information, and we do not use it for targeted advertising.',
      ],
    },
    {
      title: '3. Sharing with third parties',
      paragraphs: [
        'Only team members who need your information for their work have access to it. We also rely on the following service providers, who may use it only to provide their service to us:',
      ],
      items: [
        'Vercel — website hosting',
        'Neon — database hosting',
        'SMTP2GO — email delivery',
        'OptimoRoute — installation scheduling (address, contact details and request details)',
        'Google — sign-in with a Google account, if you choose this option',
      ],
      after: [
        'Some of these providers store data on servers located outside Quebec, including in the United States. Before entrusting them with any information, we make sure they offer adequate protection.',
        'We may also disclose information to authorities when required by law.',
      ],
    },
    {
      title: '4. Cookies and local storage',
      paragraphs: ['The site uses only cookies and local storage that are essential to its operation:'],
      items: [
        'Session cookie: keeps you signed in to your account',
        'Language cookie: remembers your choice of French or English',
        'Browser local storage: keeps the contents of your cart',
      ],
      after: ['We do not use any analytics or advertising tools that track your browsing.'],
    },
    {
      title: '5. Retention',
      items: [
        'Inactive accounts: an account with no sign-in for one year is automatically deleted, along with its associated information. A warning email is sent at least 30 days before deletion; simply sign in to keep your account.',
        'Orders and invoices: kept for the period required by tax and accounting laws.',
        'You may request the deletion of your account at any time (see section 6).',
      ],
    },
    {
      title: '6. Your rights',
      paragraphs: ['At any time, you may:'],
      items: [
        'Access the information we hold about you',
        'Have inaccurate or incomplete information corrected (most of it can be edited directly in your account)',
        'Withdraw your consent or request the deletion of your information, subject to our legal obligations',
        'Obtain your information in a structured, commonly used technological format',
      ],
      after: [
        'To exercise these rights, write to us at the address in section 9. We respond within 30 days.',
        'If you are not satisfied with our response, you may file a complaint with the Commission d’accès à l’information du Québec.',
      ],
    },
    {
      title: '7. Security',
      paragraphs: [
        'We protect your information with reasonable measures: encrypted connection (HTTPS), encrypted passwords and access limited to authorized people. However, no transmission or storage method is completely secure, so we cannot guarantee absolute security.',
        'In the event of a confidentiality incident presenting a risk of serious injury, we will notify you and the Commission d’accès à l’information, as required by law.',
      ],
    },
    {
      title: '8. Changes to this policy',
      paragraphs: [
        'We may update this policy to reflect changes in our practices. The effective date at the top of the page shows the latest version.',
      ],
    },
  ],
  contactTitle: '9. Contact us',
  contactIntro:
    'For any question about this policy or to exercise your rights, contact our person in charge:',
  contactRole: 'Person in charge of the protection of personal information',
};
 
export const PRIVACY_CONTENT = { fr, en } as const;
 
export function getPrivacyContent(locale: string): PrivacyContent {
  return locale === 'en' ? en : fr;
}
 