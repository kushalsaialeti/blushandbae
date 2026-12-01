/**
 * Admin panel response shapes (section 3, /admin; section 10). Money is integer paise.
 */
import type {
  CouponType,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Permission,
  ProductStatus,
  Role,
  UserStatus,
} from './domain';
import type { Paise } from './money';
import type { OrderView } from './checkout';
import type { PersonalisationConfig } from './catalog';

export interface AdminMe {
  id: string;
  email: string;
  name: string;
  role: Role;
  /** Effective permissions (the super admin has all of them). */
  permissions: Permission[];
}

export interface AdminOrderRow {
  id: string;
  number: string;
  createdAt: string;
  customerName: string;
  phone: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  total: Paise;
  itemCount: number;
}

export interface AdminDashboard {
  today: { orders: number; revenue: Paise };
  toPack: number;
  toShip: number;
  codToCollect: { orders: number; amount: Paise };
  lowStock: { productId: string; productName: string; variantName: string; stock: number }[];
  /** Latest orders with customer names and phones: null without the orders permission. */
  latest: AdminOrderRow[] | null;
}

export interface AdminOrderEvent {
  type: string;
  note: string | null;
  actor: string | null;
  at: string;
}

export interface AdminOrderDetail {
  id: string;
  view: OrderView;
  customer: { name: string; email: string; phone: string; userId: string | null };
  gatewayOrderId: string | null;
  gatewayPaymentId: string | null;
  events: AdminOrderEvent[];
  /** Statuses this order can move to now (section 11.3). */
  nextStatuses: OrderStatus[];
}

export interface AdminProductRow {
  id: string;
  name: string;
  slug: string;
  status: ProductStatus;
  categoryName: string;
  image: string | null;
  minPrice: Paise;
  stock: number;
  variantCount: number;
  lowStock: boolean;
}

export interface AdminVariant {
  id: string;
  name: string;
  sku: string;
  price: Paise;
  mrp: Paise;
  stock: number;
  swatchHex: string | null;
  imageIndex: number | null;
  isActive: boolean;
  sort: number;
}

export interface AdminProduct {
  id: string;
  name: string;
  slug: string;
  description: string;
  details: string;
  categoryId: string;
  tags: string[];
  images: string[];
  videos: string[];
  status: ProductStatus;
  isNew: boolean;
  isFeatured: boolean;
  isBoxEligible: boolean;
  giftItemCategory: string | null;
  personalisation: PersonalisationConfig | null;
  seoTitle: string | null;
  seoDescription: string | null;
  /** Ready-bundle details (Gifting Studio); null = not a bundle. */
  bundle: { occasions: string[]; inside: string } | null;
  variants: AdminVariant[];
}

export interface AdminCategory {
  id: string;
  name: string;
  slug: string;
  sort: number;
  isVisible: boolean;
  heroImage: string | null;
  productCount: number;
}

export interface AdminCollection {
  id: string;
  title: string;
  slug: string;
  story: string;
  heroImage: string | null;
  sort: number;
  isVisible: boolean;
  productIds: string[];
}

export interface AdminCoupon {
  id: string;
  code: string;
  type: CouponType;
  value: number;
  maxDiscount: Paise | null;
  minOrder: Paise;
  maxUses: number | null;
  usedCount: number;
  maxUsesPerCustomer: number | null;
  firstOrderOnly: boolean;
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
}

export interface AdminCustomer {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  createdAt: string;
  orders: number;
  rtoCount: number;
  amountPaid: Paise;
  codBlocked: boolean;
}

export interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: Role;
  status: UserStatus;
  permissions: Permission[];
  lastLoginAt: string | null;
  createdAt: string;
}

export interface TeamResponse {
  admins: TeamMember[];
  limit: number;
  active: number;
  slotsLeft: number;
}

export interface AuditEntry {
  id: string;
  actorEmail: string;
  action: string;
  entity: string;
  entityId: string | null;
  data: Record<string, unknown> | null;
  createdAt: string;
}

/** Everything the browser needs for a signed Cloudinary upload. */
export interface MediaSignature {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  /** Cloudinary's upload endpoint: image/upload or video/upload. */
  resourceType: 'image' | 'video';
  /** Comma-separated formats the signature allows ("jpg,png,webp,…"). */
  allowedFormats: string;
}
