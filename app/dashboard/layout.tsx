import DashboardShell from '@/components/dashboard/layout/DashboardShell';
import { SidebarProvider } from '@/context/SidebarContext';
import { PlanAccessProvider } from '@/lib/use-plan-access';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <PlanAccessProvider>
      <SidebarProvider>
        <DashboardShell>
          {children}
        </DashboardShell>
      </SidebarProvider>
    </PlanAccessProvider>
  );
}