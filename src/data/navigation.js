import {
  LayoutDashboard,
  PenSquare,
  FolderKanban,
  CheckCircle2,
  CalendarDays,
  History,
  Lightbulb,
  Settings,
  Users,
} from 'lucide-react'

export const NAV_ITEMS = [
  {
    label: 'Overview',
    path: '/',
    icon: LayoutDashboard,
  },
  {
    label: 'Ideation Bot',
    path: '/ideation',
    icon: Lightbulb,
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
    label: 'Contacts',
    path: '/contacts',
    icon: Users,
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
    label: 'Audit Log',
    path: '/audit-log',
    icon: History,
  },
  {
    label: 'Settings',
    path: '/settings',
    icon: Settings,
  },
]
