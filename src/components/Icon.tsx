/**
 * The kit's icons: Lucide glyphs (the same icon family the web app uses), drawn with
 * `react-native-svg`. One name per meaning, so screens never pick a Lucide component themselves and
 * the set stays small. Each icon is `size` dp square in the colour token given (`brand` by default;
 * `contrast.test.ts` measures every token pair an icon is drawn in, 3:1).
 *
 * Icons are decoration: the button, row or tab that holds one carries the TalkBack label, so the
 * glyph itself is hidden from accessibility.
 */
import {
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
  Gift,
  Flashlight,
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
  type LucideIcon,
} from 'lucide-react-native';
// wave 7: cafe
import { Armchair, ChefHat, CircleDot, Ellipsis, Trash2, Utensils } from 'lucide-react-native';
import { SlidersHorizontal } from 'lucide-react-native';
// --- parity: staff ---
import {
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
} from 'lucide-react-native';
// --- end parity: staff ---
// --- parity: cafe ---
import { BellOff } from 'lucide-react-native';
// --- end parity: cafe ---
import { View } from 'react-native';

import { useTheme, type ColorToken } from '../theme';

const GLYPHS = {
  home: House,
  sell: ShoppingCart,
  products: Package,
  credit: Wallet,
  more: Menu,
  back: ArrowLeft,
  chevron: ChevronRight,
  /** A disclosure that is closed (opens downwards) and one that is open: `Collapsible`. */
  chevronDown: ChevronDown,
  chevronUp: ChevronUp,
  search: Search,
  scan: ScanBarcode,
  camera: Camera,
  flashlight: Flashlight,
  plus: Plus,
  minus: Minus,
  trash: Trash,
  close: X,
  check: Check,
  info: CircleExclamationPoint,
  warning: TriangleExclamationPoint,
  cross: CircleX,
  person: User,
  store: Store,
  share: Share2,
  logout: LogOut,
  theme: Palette,
  computer: Monitor,
  external: ExternalLink,
  refresh: RefreshCw,
  document: FileText,
  receipt: Receipt,
  lock: Lock,
  eye: Eye,
  eyeOff: EyeOff,
  bell: Bell,
  phone: Phone,
  trend: TrendingUp,
  offline: WifiOff,
  payment: HandCoins,
  barcode: Barcode,
  calendar: Calendar,
  monthBack: ChevronLeft,
  monthNext: ChevronRight,
  yearBack: ChevronsLeft,
  yearNext: ChevronsRight,
  approved: CircleCheck,
  count: ClipboardList,
  photos: Images,
  addStock: PackagePlus,
  edit: Pencil,
  vendor: Truck,
  // wave 6
  team: Users,
  invite: UserPlus,
  mail: Mail,
  plan: Crown,
  gift: Gift,
  // --- wave 2: sales ---
  history: History,
  returns: Undo2,
  price: Tag,
  /** The one "more actions" glyph of a top bar (vertical dots); use `moreAction()` from `TopBar`. */
  moreActions: EllipsisVertical,
  // wave 5: staff
  staff: Users,
  clock: Clock,
  inbox: Inbox,
  salary: IndianRupee,
  notice: Megaphone,
  settings: Settings,
  // --- wave 7: cafe ---
  dish: Utensils,
  table: Armchair,
  kitchen: ChefHat,
  ellipsis: Ellipsis,
  foodMark: CircleDot,
  waste: Trash2,
  // --- end wave 7 ---
  /** Opens a screen's Filters sheet. */
  filter: SlidersHorizontal,
  // --- parity: staff ---
  qr: QrCode,
  bank: Landmark,
  shield: ShieldCheck,
  location: MapPin,
  shift: CalendarClock,
  roles: UserCog,
  unlink: Unlink,
  copy: Copy,
  send: Send,
  download: Download,
  smartphone: Smartphone,
  sheet: FileSpreadsheet,
  verified: BadgeCheck,
  timer: Timer,
  // --- end parity: staff ---
  // --- parity: cafe ---
  /** The new-order sound is off. */
  bellOff: BellOff,
  // --- end parity: cafe ---
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof GLYPHS;

export const ICON_NAMES = Object.keys(GLYPHS) as readonly IconName[];

export interface IconProps {
  name: IconName;
  size: number;
  color?: ColorToken;
  testID?: string;
}

export function Icon({ name, size, color = 'brand', testID }: IconProps) {
  const { tokens } = useTheme();
  const Glyph = GLYPHS[name];
  return (
    <View
      testID={testID}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size }}
    >
      <Glyph size={size} color={tokens.color[color]} strokeWidth={2} />
    </View>
  );
}
