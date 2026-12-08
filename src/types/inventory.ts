import type { Timestamp } from 'firebase/firestore';

export type MemberRole = 'owner' | 'staff';
export type TransactionType = 'IN' | 'OUT' | 'ADJUST';

export interface UserProfile {
  uid: string;
  displayName: string;
  activeStoreId: string;
  createdAt?: Timestamp;
}

export interface StoreWorkspace {
  id: string;
  name: string;
  ownerId: string;
  joinCode: string;
  createdAt?: Timestamp;
}

export interface StoreMember {
  uid: string;
  displayName: string;
  role: MemberRole;
  inviteCode: string;
  joinedAt?: Timestamp;
}

export interface Product {
  id: string;
  storeId: string;
  barcode: string;
  name: string;
  category: string;
  unit: string;
  costPrice: number;
  price: number;
  stock: number;
  minStock: number;
  targetStock: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StockTransaction {
  id: string;
  storeId: string;
  productId: string;
  barcode: string;
  productName: string;
  type: TransactionType;
  quantity: number;
  previousStock: number;
  newStock: number;
  staff: string;
  performedByUid: string;
  note: string;
  timestamp?: Timestamp;
}

export interface ProductFormValues {
  barcode: string;
  name: string;
  category: string;
  unit: string;
  costPrice: number;
  price: number;
  stock: number;
  minStock: number;
  targetStock: number;
}

export interface StockAdjustmentValues {
  type: 'IN' | 'OUT';
  quantity: number;
  staff: string;
  note: string;
}

export interface StockCountValues {
  actualStock: number;
  staff: string;
  note: string;
}

export const BLUEPRINT_LIMITS = {
  UID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  STORE_NAME_MAX_LENGTH: 120,
  JOIN_CODE_MIN_LENGTH: 6,
  JOIN_CODE_MAX_LENGTH: 12,
  JOIN_CODE_PATTERN: /^[A-Z0-9]+$/,
  BARCODE_MIN_LENGTH: 1,
  BARCODE_MAX_LENGTH: 64,
  BARCODE_PATTERN: /^[a-zA-Z0-9_.-]+$/,
  NAME_MIN_LENGTH: 1,
  NAME_MAX_LENGTH: 160,
  CATEGORY_MAX_LENGTH: 80,
  UNIT_MIN_LENGTH: 1,
  UNIT_MAX_LENGTH: 32,
  STAFF_MIN_LENGTH: 1,
  STAFF_MAX_LENGTH: 80,
  NOTE_MAX_LENGTH: 240,
  MAX_PRICE_OR_STOCK: 10000000,
  MAX_TX_QUANTITY: 1000000,
} as const;
