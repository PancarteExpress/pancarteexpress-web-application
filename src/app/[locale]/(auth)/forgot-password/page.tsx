import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ForgotPasswordForm } from "@/features/auth/components/forgotPasswordForm/ForgotPasswordForm";

interface Props {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'login.forgotPassword' });
  return {
    title: t('metaTitle'),
    robots: { index: false, follow: true },
  };
}

export default async function ForgotPasswordPage({ params }: Props) {
  const { locale } = await params;
  return <ForgotPasswordForm locale={locale} />;
}