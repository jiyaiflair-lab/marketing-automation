export const OVERVIEW_CARDS = [
  {
    id: 'total-content',
    title: 'Total Content',
    value: '248',
    change: '+14% vs last month',
    tone: 'indigo',
  },
  {
    id: 'pending-approvals',
    title: 'Pending Approvals',
    value: '12',
    change: '4 due today',
    tone: 'amber',
  },
  {
    id: 'scheduled-posts',
    title: 'Scheduled Posts',
    value: '36',
    change: 'Next 14 days',
    tone: 'violet',
  },
  {
    id: 'published',
    title: 'Published',
    value: '184',
    change: '+22 this week',
    tone: 'emerald',
  },
]

export const RECENT_CONTENT = [
  {
    id: 'cnt-101',
    title: 'Q1 Product Launch Announcement Thread',
    campaign: 'Q1 Platform Release',
    platform: 'LinkedIn',
    date: 'Dec 18, 2026',
    status: 'Published',
  },
  {
    id: 'cnt-102',
    title: '5 Workflows Every Growth Team Automates',
    campaign: 'Winter Demand Gen',
    platform: 'Blog',
    date: 'Dec 19, 2026',
    status: 'Scheduled',
  },
  {
    id: 'cnt-103',
    title: 'Customer Spotlight: Acme Studio Case Study',
    campaign: 'Social Proof Series',
    platform: 'Instagram',
    date: 'Dec 20, 2026',
    status: 'Pending Approval',
  },
  {
    id: 'cnt-104',
    title: 'Year-End Marketing Benchmarks Digest',
    campaign: 'Newsletter Pulse',
    platform: 'Email',
    date: 'Dec 21, 2026',
    status: 'Scheduled',
  },
  {
    id: 'cnt-105',
    title: 'Behind the Scenes: Design System Refresh',
    campaign: 'Brand Refresh 2026',
    platform: 'X / Twitter',
    date: 'Dec 22, 2026',
    status: 'Pending Approval',
  },
  {
    id: 'cnt-106',
    title: '60-Second Feature Walkthrough Reel',
    campaign: 'Q1 Platform Release',
    platform: 'YouTube',
    date: 'Dec 24, 2026',
    status: 'Draft',
  },
]

export const MOCK_NOTIFICATIONS = [
  {
    id: 'notif-1',
    title: 'Approval requested',
    description: 'Customer Spotlight: Acme Studio Case Study is waiting for review.',
    time: '12m ago',
    unread: true,
  },
  {
    id: 'notif-2',
    title: 'Post published',
    description: 'Q1 Product Launch Announcement Thread went live on LinkedIn.',
    time: '2h ago',
    unread: true,
  },
  {
    id: 'notif-3',
    title: 'Schedule confirmed',
    description: 'Year-End Marketing Benchmarks Digest is queued for Dec 21.',
    time: 'Yesterday',
    unread: false,
  },
]

export const MOCK_USER = {
  name: 'Maya Lin',
  role: 'Content Lead',
  initials: 'ML',
  email: 'maya@marketflow.io',
}
