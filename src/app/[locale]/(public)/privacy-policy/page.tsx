// Emplacement : src/app/[locale]/(public)/privacy-policy/page.tsx
import type { Metadata } from 'next';
import { PrivacyPolicyView } from '@/features/legal/PrivacyPolicyView';
import { getPrivacyContent } from '@/features/legal/privacyPolicy.content';
 
interface Props {
  params: Promise<{ locale: string }>;
}
 
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const c = getPrivacyContent(locale);
  return {
    title: c.metaTitle,
    description: c.metaDescription,
  };
}
 
export default async function PrivacyPolicyPage({ params }: Props) {
  const { locale } = await params;
  return <PrivacyPolicyView locale={locale} />;
}
 