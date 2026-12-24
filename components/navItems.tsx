import {
  BarChart3,
  Bell,
  ClipboardList,
  FileUp,
  HardDriveDownload,
  KeyRound,
  LayoutDashboard,
  ShoppingBag,
  Store as StoreIcon,
  TrendingUp,
  Users,
} from 'lucide-react';
import type { View } from '@/components/RouterContext';
import type { Profile } from '@/lib/types';

export interface NavItem {
  key: string;
  label: string;
  icon: React.ReactNode;
  view: View;
}

/** شاشات الإدارة للمدير وحده: في الشريط الجانبي و«حسابي»، بترتيب الموبايل وأسمائه (manager_shortcuts.dart). */
export const managerItems: NavItem[] = [
  { key: 'merchants', label: 'التجار', icon: <StoreIcon className="w-4.5 h-4.5" />, view: { name: 'merchants' } },
  { key: 'store-product-stats', label: 'إحصائية المنتجات', icon: <ClipboardList className="w-4.5 h-4.5" />, view: { name: 'store-product-stats' } },
  { key: 'trendsy-export', label: 'تصدير إلى ترندسي', icon: <FileUp className="w-4.5 h-4.5" />, view: { name: 'trendsy-export' } },
  { key: 'employees', label: 'الموظفون', icon: <Users className="w-4.5 h-4.5" />, view: { name: 'employees' } },
  { key: 'accounts', label: 'إدارة الحسابات', icon: <KeyRound className="w-4.5 h-4.5" />, view: { name: 'accounts' } },
  { key: 'backup', label: 'النسخ الاحتياطي', icon: <HardDriveDownload className="w-4.5 h-4.5" />, view: { name: 'backup' } },
  { key: 'activities', label: 'النشاطات', icon: <BarChart3 className="w-4.5 h-4.5" />, view: { name: 'activities' } },
  { key: 'activity-trends', label: 'اتجاهات النشاط', icon: <TrendingUp className="w-4.5 h-4.5" />, view: { name: 'activity-trends' } },
  { key: 'alerts', label: 'التنبيهات', icon: <Bell className="w-4.5 h-4.5" />, view: { name: 'alerts' } },
];

export function navItems({ role }: Pick<Profile, 'role'>): NavItem[] {
  return [
    { key: 'home', label: 'الرئيسية', icon: <LayoutDashboard className="w-4.5 h-4.5" />, view: { name: 'home' } },
    { key: 'stores', label: role === 'merchant' ? 'متجري' : 'المتاجر', icon: <StoreIcon className="w-4.5 h-4.5" />, view: { name: 'stores-list' } },
    { key: 'products', label: role === 'merchant' ? 'منتجاتي' : 'المنتجات', icon: <ShoppingBag className="w-4.5 h-4.5" />, view: { name: 'products', scope: { type: 'all' } } },
    ...(role === 'manager' ? managerItems : []),
  ];
}
