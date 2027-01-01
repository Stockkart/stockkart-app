/**
 * Test stand-in for `lucide-react-native` (which needs `react-native-svg`, a native module): every
 * named export is a component that renders an empty `<svg>` carrying the icon's name and colour,
 * so a test can assert which glyph was drawn and in which colour.
 */
import { forwardRef } from 'react';

interface FakeIconProps {
  size?: number | string;
  color?: string;
  strokeWidth?: number | string;
}

function fakeIcon(name: string) {
  const Fake = forwardRef<SVGSVGElement, FakeIconProps>(function FakeIcon(
    { size = 24, color, strokeWidth },
    ref,
  ) {
    return (
      <svg
        ref={ref}
        data-icon={name}
        data-color={color}
        data-stroke-width={strokeWidth}
        width={size}
        height={size}
      />
    );
  });
  return Fake;
}

const cache = new Map<string, ReturnType<typeof fakeIcon>>();

const handler: ProxyHandler<Record<string, unknown>> = {
  get(_target, prop) {
    if (typeof prop !== 'string' || prop === '__esModule' || prop === 'then') return undefined;
    let icon = cache.get(prop);
    if (!icon) {
      icon = fakeIcon(prop);
      cache.set(prop, icon);
    }
    return icon;
  },
};

// Vitest reads named imports off the module namespace; a Proxy answers every name.
const icons = new Proxy({}, handler) as Record<string, ReturnType<typeof fakeIcon>>;

export const {
  ArrowLeft,
  Barcode,
  Bell,
  Calendar,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronsLeft,
  ChevronsRight,
  CircleCheck,
  CircleExclamationPoint,
  CircleX,
  ClipboardList,
  Crown,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Flashlight,
  Gift,
  HandCoins,
  House,
  Images,
  Lock,
  LogOut,
  Mail,
  Menu,
  Minus,
  Monitor,
  Package,
  PackagePlus,
  Palette,
  Pencil,
  Phone,
  Plus,
  Receipt,
  RefreshCw,
  ScanBarcode,
  Search,
  Share2,
  ShoppingCart,
  Store,
  Trash,
  TrendingUp,
  TriangleExclamationPoint,
  Truck,
  User,
  UserPlus,
  Users,
  Wallet,
  WifiOff,
  X,
  // wave 2: sales
  EllipsisVertical,
  History,
  Tag,
  Undo2,
  // wave 5: staff
  Clock,
  Inbox,
  IndianRupee,
  Megaphone,
  Settings,
} = icons;

// wave 7: cafe
export const { Armchair, ChefHat, CircleDot, Ellipsis, Trash2, Utensils } = icons;
export const { SlidersHorizontal } = icons;
// --- parity: staff ---
export const {
  BadgeCheck,
  CalendarClock,
  Copy,
  Download,
  FileSpreadsheet,
  Landmark,
  MapPin,
  QrCode,
  Send,
  ShieldCheck,
  Smartphone,
  Timer,
  Unlink,
  UserCog,
} = icons;
// --- end parity: staff ---
// --- parity: cafe ---
export const { BellOff } = icons;
// --- end parity: cafe ---

export type LucideIcon = ReturnType<typeof fakeIcon>;
