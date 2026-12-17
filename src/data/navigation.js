import {
  LayoutDashboard,
  PenSquare,
  FolderKanban,
  CheckCircle2,
  CalendarDays,
  Settings,
} from 'lucide-react'

export const NAV_ITEMS = [
  {
    label: 'Overview',
    path: '/',
    icon: LayoutDashboard,
  },
  {
    label: 'Create Content',
    path: '/create',
    icon: PenSquare,
  },
  {
    label: 'Content Library',
    path: '/library',
    icon: FolderKanban,
  },
  {
    label: 'Approval Queue',
    path: '/approvals',
    icon: CheckCircle2,
  },
  {
    label: 'Content Calendar',
    path: '/calendar',
    icon: CalendarDays,
  },
  {
    label: 'Settings',
    path: '/settings',
    icon: Settings,
  },
]
