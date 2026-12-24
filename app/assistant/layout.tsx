
import type { ReactNode } from 'react';
import { notFound, redirect } from 'next/navigation';

import { getAssistantAccess } from '@/lib/assistant/access';

import AssistantDashboardShell from '@/components/assistant/AssistantDashboardShell';

export const dynamic = 'force-dynamic';

export default async function AssistantLayout({
  children,
}: {
  children: ReactNode;
}) {
  const result = await getAssistantAccess();

  if (!result.success) {
    if (result.status === 401) {
      redirect('/auth/signin');
    }

    if (result.status === 500) {
      throw new Error(result.message);
    }

    notFound();
  }

  const canViewOverview = result.context.permissions.some(
    (permission) =>
      permission.module === 'overview' &&
      permission.can_view === true
  );

  if (!canViewOverview) {
    notFound();
  }

  return (
    <AssistantDashboardShell
      initialAccess={result.context}
    >
      {children}
    </AssistantDashboardShell>
  );
}
