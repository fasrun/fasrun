// Icon set: Lucide React icons + custom Lucide-spec NeedsHumanIcon (SF-7 T001, D-1, 1.6 编码阶段须知).
import type { SVGProps } from 'react';

export {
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
