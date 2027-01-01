// Icon set: Lucide React icons + custom Lucide-spec NeedsHumanIcon (SF-7 T001, D-1, 1.6 编码阶段须知).
import { useId, type SVGProps } from 'react';

export {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  ChevronsDown,
  Info,
  CircleHelp,
  CircleAlert,
  Book,
  Zap,
  Keyboard,
  PanelLeft,
  RefreshCw,
  House,
  List,
  List as ListIcon,
  GitBranch,
  LayoutDashboard,
  ListChecks,
  ChartNoAxesCombined,
  Wallet,
  Users,
  Plug,
  Boxes,
  Network,
  ScrollText,
  Radio,
  Radio as RadioIcon,
  DatabaseBackup,
  Building2,
  CreditCard,
  ArrowDownUp,
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  Workflow,
  Shield,
  EllipsisVertical,
  ShieldAlert,
  ChartPie,
  Cloud,
  Package,
  History,
  Activity,
  AlertTriangle,
  Ban,
  Bell,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  FileText,
  FolderGit2,
  GitMerge,
  GitPullRequest,
  Inbox,
  KeyRound,
  Layers,
  Pencil,
  PenLine,
  Loader2,
  Menu,
  MessageCircleQuestion,
  MessageSquare,
  Calendar,
  MinusCircle,
  Moon,
  PauseCircle,
  Pause,
  Monitor,
  Hand,
  User,
  User as UserIcon,
  UserRoundCog,
  Play,
  Plus,
  Search,
  Send,
  Server,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Terminal,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';

export interface NeedsHumanIconProps extends SVGProps<SVGSVGElement> {
  readonly size?: number;
}

/**
 * Custom "需人处理" (needs_human) icon drawn to Lucide 24×24 2px stroke specification
 * (1.6 Figma prototype rule: hand + exclamation mark for exhausted automation requiring human decision).
 */
export function NeedsHumanIcon({ size = 16, ...rest }: NeedsHumanIconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-fasrun-icon="needs-human"
      {...rest}
    >
      <path d="M18 11V6a2 2 0 0 0-4 0" />
      <path d="M14 10V4a2 2 0 0 0-4 0v6" />
      <path d="M10 10.5V6a2 2 0 0 0-4 0v8" />
      <path d="M6 14a4 4 0 0 0 4 4h4a4 4 0 0 0 4-4v-3" />
      <line x1="20" y1="3" x2="20" y2="8" />
      <circle cx="20" cy="11" r="0.5" fill="currentColor" />
    </svg>
  );
}

export function FasrunBrandMark() {
  const id = useId();
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
      <defs>
        <linearGradient id={id} x2="0" y2="1">
          <stop stopColor="var(--fasrun-color-primary)" />
          <stop offset="1" stopColor="var(--fasrun-color-primary-hover)" />
        </linearGradient>
      </defs>
      <rect width="28" height="28" rx="7" fill={`url(#${id})`} />
      <rect
        x="0.5"
        y="0.5"
        width="27"
        height="27"
        rx="6.5"
        fill="none"
        stroke="var(--fasrun-color-accent-contrast)"
        strokeOpacity={0.22}
        strokeWidth="1"
      />
      <path
        fill="var(--fasrun-color-accent-contrast)"
        d="M9.8 6.5H21L19.9 10.6H13.2L12.6 13H16.3V11L20.8 14.9L16.3 18.8V16.8H11.6L10.2 21.7H5.9L9.8 6.5Z"
      />
    </svg>
  );
}

// App Shell paths shared by navigation, commands and status indicators.
const shellPaths = {
  listToggle: (
    <path
      d="m2 9 3.5-3.5L9 9M2 15l3.5 3.5L9 15M13 5h9m-9 7h9m-9 7h9"
      strokeWidth="2.8"
      strokeLinecap="butt"
      strokeLinejoin="miter"
    />
  ),
  home: (
    <>
      <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      <polyline points="9 22 9 12 15 12 15 22" />
    </>
  ),
  list: (
    <>
      <line x1="8" x2="21" y1="6" y2="6" />
      <line x1="8" x2="21" y1="12" y2="12" />
      <line x1="8" x2="21" y1="18" y2="18" />
      <line x1="3" x2="3.01" y1="6" y2="6" />
      <line x1="3" x2="3.01" y1="12" y2="12" />
      <line x1="3" x2="3.01" y1="18" y2="18" />
    </>
  ),
  inbox: (
    <>
      <polyline points="22 12 16 12 14 15 10 15 8 12 2 12" />
      <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
    </>
  ),
  fileText: (
    <>
      <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" x2="8" y1="13" y2="13" />
      <line x1="16" x2="8" y1="17" y2="17" />
    </>
  ),
  book: (
    <>
      <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
    </>
  ),
  gitBranch: (
    <>
      <line x1="6" x2="6" y1="3" y2="15" />
      <circle cx="18" cy="6" r="3" />
      <circle cx="6" cy="18" r="3" />
      <path d="M18 9a9 9 0 0 1-9 9" />
    </>
  ),
  server: (
    <>
      <rect width="20" height="8" x="2" y="2" rx="2" />
      <rect width="20" height="8" x="2" y="14" rx="2" />
      <line x1="6" x2="6.01" y1="6" y2="6" />
      <line x1="6" x2="6.01" y1="18" y2="18" />
    </>
  ),
  barChart: (
    <>
      <line x1="18" x2="18" y1="20" y2="10" />
      <line x1="12" x2="12" y1="20" y2="4" />
      <line x1="6" x2="6" y1="20" y2="14" />
    </>
  ),
  coin: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9h5M9.5 13h5M12 9v8" />
    </>
  ),
  activity: (
    <>
      <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
    </>
  ),
  grid: (
    <>
      <rect width="7" height="7" x="3" y="3" rx="1" />
      <rect width="7" height="7" x="14" y="3" rx="1" />
      <rect width="7" height="7" x="14" y="14" rx="1" />
      <rect width="7" height="7" x="3" y="14" rx="1" />
    </>
  ),
  traces: (
    <>
      <path d="M3 6h18" />
      <path d="M7 12h10" />
      <path d="M10 18h4" />
    </>
  ),
  users: (
    <>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </>
  ),
  box: (
    <>
      <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
      <path d="m3.3 7 8.7 5 8.7-5" />
      <path d="M12 22V12" />
    </>
  ),
  terminal: (
    <>
      <polyline points="4 17 10 11 4 5" />
      <line x1="12" x2="20" y1="19" y2="19" />
    </>
  ),
  shieldCheck: (
    <>
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  gitMerge: (
    <>
      <circle cx="18" cy="18" r="3" />
      <circle cx="6" cy="6" r="3" />
      <path d="M6 21V9a9 9 0 0 0 9 9" />
    </>
  ),
  sparkle: (
    <>
      <path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </>
  ),
  play: (
    <>
      <circle cx="12" cy="12" r="10" />
      <polygon points="10 8 16 12 10 16 10 8" />
    </>
  ),
  chat: (
    <>
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </>
  ),
  xCircle: (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="m15 9-6 6" />
      <path d="m9 9 6 6" />
    </>
  ),
  alertTriangle: (
    <>
      <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
      <path d="M12 9v4" />
      <path d="M12 17h.01" />
    </>
  ),
  refresh: (
    <>
      <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
      <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
      <path d="M16 16h5v5" />
    </>
  ),
};
export function ShellIcon({ name, size = 16, ...props }: NeedsHumanIconProps & { name: keyof typeof shellPaths }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {shellPaths[name]}
    </svg>
  );
}
