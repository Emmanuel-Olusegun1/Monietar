
import type { LucideIcon } from 'lucide-react';

import {
  Home,
  Wallet,
  Landmark,
  ShoppingBag,
  FileText,
  Settings,
  CircleHelp,
  BarChart3,
  Globe2,
  BrainCircuit,
  Boxes,
  CreditCard,
  Users,
} from 'lucide-react';

export type Plan =
  | 'retail-starter'
  | 'growing-merchant'
  | 'borderless-pro';

export interface NavigationItem {
  name: string;
  href: string;
  icon: LucideIcon;
  plans: Plan[];
  badge?: string;
}

export interface NavigationGroup {
  title: string;
  items: NavigationItem[];
}

export const sidebarNavigation: NavigationGroup[] = [
  {
    title: 'MAIN',
    items: [
      {
        name: 'Overview',
        href: '/dashboard/overview',
        icon: Home,
        plans: [
          'retail-starter',
          'growing-merchant',
          'borderless-pro',
        ],
      },
    ],
  },

  {
    title: 'FINANCE',
    items: [
      {
        name: 'Transactions',
        href: '/dashboard/transactions',
        icon: Wallet,
        plans: [
          'retail-starter',
          'growing-merchant',
          'borderless-pro',
        ],
      },
      {
        name: 'Cash Vault',
        href: '/dashboard/cash-vault',
        icon: Landmark,
        plans: [
          'retail-starter',
          'growing-merchant',
          'borderless-pro',
        ],
      },
      {
        name: 'Reports',
        href: '/dashboard/reports',
        icon: FileText,
        plans: [
          'retail-starter',
          'growing-merchant',
          'borderless-pro',
        ],
      },
      {
        name: 'Dual Currency',
        href: '/dashboard/dual-currency',
        icon: Globe2,
        plans: ['borderless-pro'],
      },
    ],
  },

  {
    title: 'BUSINESS',
    items: [
      {
        name: 'Sales',
        href: '/dashboard/sales',
        icon: ShoppingBag,
        plans: [
          'retail-starter',
          'growing-merchant',
          'borderless-pro',
        ],
      },
      {
        name: 'Inventory',
        href: '/dashboard/inventory',
        icon: Boxes,
        plans: [
          'retail-starter',
          'growing-merchant',
          'borderless-pro',
        ],
      },
      {
        name: 'Team Management',
        href: '/dashboard/team',
        icon: Users,
        plans: [
          'growing-merchant',
          'borderless-pro',
        ],
      },
    ],
  },

  {
    title: 'INSIGHTS',
    items: [
      {
        name: 'Analytics',
        href: '/dashboard/analytics',
        icon: BarChart3,
        plans: [
          'growing-merchant',
          'borderless-pro',
        ],
      },
      {
        name: 'AI CFO',
        href: '/dashboard/ai',
        icon: BrainCircuit,
        plans: ['borderless-pro'],
      },
    ],
  },

  {
    title: 'ACCOUNT',
    items: [
      {
        name: 'Billing',
        href: '/dashboard/billing',
        icon: CreditCard,
        plans: [
          'retail-starter',
          'growing-merchant',
          'borderless-pro',
        ],
      },
      {
        name: 'Settings',
        href: '/dashboard/settings',
        icon: Settings,
        plans: [
          'retail-starter',
          'growing-merchant',
          'borderless-pro',
        ],
      },
      {
        name: 'Help',
        href: '/help',
        icon: CircleHelp,
        plans: [
          'retail-starter',
          'growing-merchant',
          'borderless-pro',
        ],
      },
    ],
  },
];