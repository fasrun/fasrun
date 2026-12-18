// Icon set: Lucide React icons + custom Lucide-spec NeedsHumanIcon (SF-7 T001, D-1, 1.6 编码阶段须知).
import { useId, type SVGProps } from 'react';

export {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  CircleHelp,
  Keyboard,
  PanelLeft,
  RefreshCw,
  House,
  List,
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
  DatabaseBackup,
  Building2,
  CreditCard,
  ArrowLeft,
  ArrowRight,
  Workflow,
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
  Loader2,
  Menu,
  MessageCircleQuestion,
  MinusCircle,
  Moon,
  PauseCircle,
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
          <stop stopColor="#2563eb" />
          <stop offset="1" stopColor="#1B56C6" />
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
        stroke="rgba(255,255,255,0.22)"
        strokeWidth="1"
      />
      <path
        fill="white"
        d="M9.8 6.5H21L19.9 10.6H13.2L12.6 13H16.3V11L20.8 14.9L16.3 18.8V16.8H11.6L10.2 21.7H5.9L9.8 6.5Z"
      />
    </svg>
  );
}
