import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SuperAdminDashboard } from "@/features/superAdmin/components/superAdminDashboard/SuperAdminDashboard";
import { requireRolePage } from "@/lib/auth/guard";
import { listGroupsForAdmin } from "@/lib/groups/server/groups.service";
import { listServicesForAdmin } from "@/lib/services/server/services.service";
import { listUsersForAdmin } from "@/lib/users/server/user.service";
import { getSiteSettings } from "@/lib/siteSettings/server/siteSettings.service";

interface SuperAdminPageProps {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: SuperAdminPageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "superAdmin" });

  return { title: t("metaTitle") };
}

export default async function SuperAdminPage({ params }: SuperAdminPageProps) {
  const { locale } = await params;
  await requireRolePage(["superAdmin"], locale);

  const [users, groups, services, siteSettings] = await Promise.all([
    listUsersForAdmin(),
    listGroupsForAdmin(),
    listServicesForAdmin(),
    getSiteSettings(),
  ]);

  return <SuperAdminDashboard users={users} groups={groups} services={services} siteSettings={siteSettings} />;
}