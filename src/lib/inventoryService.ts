import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  BLUEPRINT_LIMITS,
  type ProductFormValues,
  type StockAdjustmentValues,
  type StockCountValues,
  type UserProfile,
} from '../types/inventory';

function generateJoinCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let result = '';
  for (let i = 0; i < 6; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

function generateStoreId(): string {
  const randomPart = Math.random().toString(36).slice(2, 8);
  return `store_${Date.now()}_${randomPart}`;
}

export class BusinessError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BusinessError';
  }
}

export function validateProductInput(values: ProductFormValues, isEdit: boolean): string | null {
  const barcode = values.barcode.trim();
  const name = values.name.trim();
  const category = values.category.trim();
  const unit = values.unit.trim();

  if (
    barcode.length < BLUEPRINT_LIMITS.BARCODE_MIN_LENGTH ||
    barcode.length > BLUEPRINT_LIMITS.BARCODE_MAX_LENGTH
  ) {
    return `รหัสบาร์โค้ดต้องมีความยาว 1–${BLUEPRINT_LIMITS.BARCODE_MAX_LENGTH} ตัวอักษร`;
  }
  if (!BLUEPRINT_LIMITS.BARCODE_PATTERN.test(barcode)) {
    return 'รหัสบาร์โค้ดใช้ได้เฉพาะตัวอักษรภาษาอังกฤษ ตัวเลข และเครื่องหมาย _ - . เท่านั้น';
  }
  if (
    name.length < BLUEPRINT_LIMITS.NAME_MIN_LENGTH ||
    name.length > BLUEPRINT_LIMITS.NAME_MAX_LENGTH
  ) {
    return `ชื่อสินค้าต้องมีความยาว 1–${BLUEPRINT_LIMITS.NAME_MAX_LENGTH} ตัวอักษร`;
  }
  if (category.length > BLUEPRINT_LIMITS.CATEGORY_MAX_LENGTH) {
    return `หมวดหมู่ต้องไม่เกิน ${BLUEPRINT_LIMITS.CATEGORY_MAX_LENGTH} ตัวอักษร`;
  }
  if (
    unit.length < BLUEPRINT_LIMITS.UNIT_MIN_LENGTH ||
    unit.length > BLUEPRINT_LIMITS.UNIT_MAX_LENGTH
  ) {
    return `กรุณาระบุหน่วยนับ (ไม่เกิน ${BLUEPRINT_LIMITS.UNIT_MAX_LENGTH} ตัวอักษร)`;
  }
  if (
    !Number.isFinite(values.costPrice) ||
    values.costPrice < 0 ||
    values.costPrice > BLUEPRINT_LIMITS.MAX_PRICE_OR_STOCK
  ) {
    return 'ราคาทุนต้องอยู่ระหว่าง 0 ถึง 10,000,000 บาท';
  }
  if (
    !Number.isFinite(values.price) ||
    values.price < 0 ||
    values.price > BLUEPRINT_LIMITS.MAX_PRICE_OR_STOCK
  ) {
    return 'ราคาขายต้องอยู่ระหว่าง 0 ถึง 10,000,000 บาท';
  }
  if (!isEdit) {
    if (
      !Number.isInteger(values.stock) ||
      values.stock < 0 ||
      values.stock > BLUEPRINT_LIMITS.MAX_PRICE_OR_STOCK
    ) {
      return 'จำนวนเริ่มต้นต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป';
    }
  }
  if (
    !Number.isInteger(values.minStock) ||
    values.minStock < 0 ||
    values.minStock > BLUEPRINT_LIMITS.MAX_PRICE_OR_STOCK
  ) {
    return 'จุดแจ้งเตือนใกล้หมดต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป';
  }
  if (
    !Number.isInteger(values.targetStock) ||
    values.targetStock < 0 ||
    values.targetStock > BLUEPRINT_LIMITS.MAX_PRICE_OR_STOCK
  ) {
    return 'เป้าหมายสต็อกสั่งซื้อต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป';
  }
  return null;
}

export function validateStockAdjustment(values: StockAdjustmentValues): string | null {
  const staff = values.staff.trim();
  const note = values.note.trim();

  if (
    !Number.isInteger(values.quantity) ||
    values.quantity < 1 ||
    values.quantity > BLUEPRINT_LIMITS.MAX_TX_QUANTITY
  ) {
    return 'จำนวนที่ปรับปรุงต้องเป็นจำนวนเต็มตั้งแต่ 1 ขึ้นไป';
  }
  if (
    staff.length < BLUEPRINT_LIMITS.STAFF_MIN_LENGTH ||
    staff.length > BLUEPRINT_LIMITS.STAFF_MAX_LENGTH
  ) {
    return `กรุณาระบุชื่อพนักงาน (ไม่เกิน ${BLUEPRINT_LIMITS.STAFF_MAX_LENGTH} ตัวอักษร)`;
  }
  if (note.length > BLUEPRINT_LIMITS.NOTE_MAX_LENGTH) {
    return `หมายเหตุต้องไม่เกิน ${BLUEPRINT_LIMITS.NOTE_MAX_LENGTH} ตัวอักษร`;
  }
  return null;
}

export function validateStockCount(values: StockCountValues): string | null {
  const staff = values.staff.trim();
  const note = values.note.trim();

  if (
    !Number.isInteger(values.actualStock) ||
    values.actualStock < 0 ||
    values.actualStock > BLUEPRINT_LIMITS.MAX_PRICE_OR_STOCK
  ) {
    return 'ยอดที่นับได้จริงต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป';
  }
  if (
    staff.length < BLUEPRINT_LIMITS.STAFF_MIN_LENGTH ||
    staff.length > BLUEPRINT_LIMITS.STAFF_MAX_LENGTH
  ) {
    return `กรุณาระบุชื่อผู้ตรวจนับ (ไม่เกิน ${BLUEPRINT_LIMITS.STAFF_MAX_LENGTH} ตัวอักษร)`;
  }
  if (note.length > BLUEPRINT_LIMITS.NOTE_MAX_LENGTH) {
    return `หมายเหตุต้องไม่เกิน ${BLUEPRINT_LIMITS.NOTE_MAX_LENGTH} ตัวอักษร`;
  }
  return null;
}

export async function getOrCreateUserProfile(user: User): Promise<UserProfile> {
  const userPath = `users/${user.uid}`;
  try {
    const userRef = doc(db, 'users', user.uid);
    const snap = await getDoc(userRef);
    const displayName = (user.displayName || user.email?.split('@')[0] || 'เจ้าของร้าน')
      .trim()
      .slice(0, 100);

    if (snap.exists()) {
      const data = snap.data() as Partial<UserProfile>;
      if (data.activeStoreId) {
        return data as UserProfile;
      }
      const storeId = await createStoreWorkspace(user, 'คลังสินค้าร้านค้า', data.createdAt);
      return {
        uid: user.uid,
        displayName: data.displayName || displayName || 'เจ้าของร้าน',
        activeStoreId: storeId,
        createdAt: data.createdAt,
      };
    }

    const storeId = generateStoreId();
    const joinCode = generateJoinCode();
    const storeRef = doc(db, 'stores', storeId);
    const memberRef = doc(db, 'stores', storeId, 'members', user.uid);

    await setDoc(storeRef, {
      name: 'คลังสินค้าร้านค้า',
      ownerId: user.uid,
      joinCode,
      createdAt: serverTimestamp(),
    });
    await setDoc(memberRef, {
      uid: user.uid,
      displayName: displayName || 'เจ้าของร้าน',
      role: 'owner',
      inviteCode: '',
      joinedAt: serverTimestamp(),
    });
    await setDoc(userRef, {
      uid: user.uid,
      displayName: displayName || 'เจ้าของร้าน',
      activeStoreId: storeId,
      createdAt: serverTimestamp(),
    });

    return {
      uid: user.uid,
      displayName: displayName || 'เจ้าของร้าน',
      activeStoreId: storeId,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function createStoreWorkspace(
  user: User,
  storeName: string,
  existingCreatedAt?: UserProfile['createdAt']
): Promise<string> {
  const trimmedName = storeName.trim().slice(0, BLUEPRINT_LIMITS.STORE_NAME_MAX_LENGTH);
  if (!trimmedName) {
    throw new BusinessError('กรุณากรอกชื่อร้านค้า');
  }

  const storeId = generateStoreId();
  const joinCode = generateJoinCode();
  const displayName = (user.displayName || user.email?.split('@')[0] || 'เจ้าของร้าน')
    .trim()
    .slice(0, 100);

  try {
    const storeRef = doc(db, 'stores', storeId);
    const memberRef = doc(db, 'stores', storeId, 'members', user.uid);
    const userRef = doc(db, 'users', user.uid);

    await setDoc(storeRef, {
      name: trimmedName,
      ownerId: user.uid,
      joinCode,
      createdAt: serverTimestamp(),
    });
    await setDoc(memberRef, {
      uid: user.uid,
      displayName: displayName || 'เจ้าของร้าน',
      role: 'owner',
      inviteCode: '',
      joinedAt: serverTimestamp(),
    });

    let createdAtToKeep = existingCreatedAt;
    if (!createdAtToKeep) {
      const userSnap = await getDoc(userRef);
      if (userSnap.exists()) {
        createdAtToKeep = (userSnap.data() as Partial<UserProfile>).createdAt;
      }
    }

    await setDoc(userRef, {
      uid: user.uid,
      displayName: displayName || 'เจ้าของร้าน',
      activeStoreId: storeId,
      createdAt: createdAtToKeep || serverTimestamp(),
    });
    return storeId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `stores/${storeId}`);
  }
}

export async function joinStoreWorkspace(
  user: User,
  rawStoreId: string,
  rawInviteCode: string
): Promise<string> {
  const storeId = rawStoreId.trim();
  const inviteCode = rawInviteCode.trim().toUpperCase();

  if (!BLUEPRINT_LIMITS.UID_PATTERN.test(storeId)) {
    throw new BusinessError('รหัสร้านค้าไม่ถูกต้อง');
  }
  if (
    inviteCode.length < BLUEPRINT_LIMITS.JOIN_CODE_MIN_LENGTH ||
    inviteCode.length > BLUEPRINT_LIMITS.JOIN_CODE_MAX_LENGTH ||
    !BLUEPRINT_LIMITS.JOIN_CODE_PATTERN.test(inviteCode)
  ) {
    throw new BusinessError('รหัสเชิญพนักงานต้องเป็นตัวอักษรภาษาอังกฤษพิมพ์ใหญ่หรือตัวเลข 6–12 หลัก');
  }

  const displayName = (user.displayName || user.email?.split('@')[0] || 'พนักงานร้าน')
    .trim()
    .slice(0, 100);

  const memberRef = doc(db, 'stores', storeId, 'members', user.uid);
  const userRef = doc(db, 'users', user.uid);

  try {
    const existingMember = await getDoc(memberRef).catch(() => null);
    if (!existingMember || !existingMember.exists()) {
      await setDoc(memberRef, {
        uid: user.uid,
        displayName: displayName || 'พนักงานร้าน',
        role: 'staff',
        inviteCode,
        joinedAt: serverTimestamp(),
      });
    }
    await updateDoc(userRef, { activeStoreId: storeId });
    return storeId;
  } catch (error) {
    const msg = error instanceof Error ? error.message.toLowerCase() : '';
    if (msg.includes('permission') || msg.includes('insufficient')) {
      throw new BusinessError('ไม่พบร้านค้านี้ หรือรหัสเชิญพนักงานไม่ถูกต้อง');
    }
    handleFirestoreError(error, OperationType.WRITE, `stores/${storeId}/members/${user.uid}`);
  }
}

export async function switchActiveStore(userId: string, storeId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', userId), {
      activeStoreId: storeId,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${userId}`);
  }
}

export async function updateStoreSettings(
  storeId: string,
  name: string,
  regenerateJoinCode = false
): Promise<string | undefined> {
  const trimmedName = name.trim().slice(0, BLUEPRINT_LIMITS.STORE_NAME_MAX_LENGTH);
  if (!trimmedName) {
    throw new BusinessError('ชื่อร้านค้าต้องไม่ว่างเปล่า');
  }
  const updates: { name: string; joinCode?: string } = { name: trimmedName };
  if (regenerateJoinCode) {
    updates.joinCode = generateJoinCode();
  }
  try {
    await updateDoc(doc(db, 'stores', storeId), updates);
    return updates.joinCode;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `stores/${storeId}`);
  }
}

export async function removeStoreMember(storeId: string, memberUid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'stores', storeId, 'members', memberUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `stores/${storeId}/members/${memberUid}`);
  }
}

export async function createProduct(storeId: string, values: ProductFormValues): Promise<string> {
  const colRef = collection(db, 'stores', storeId, 'products');
  const newRef = doc(colRef);
  const payload = {
    storeId,
    barcode: values.barcode.trim().slice(0, BLUEPRINT_LIMITS.BARCODE_MAX_LENGTH),
    name: values.name.trim().slice(0, BLUEPRINT_LIMITS.NAME_MAX_LENGTH),
    category: values.category.trim().slice(0, BLUEPRINT_LIMITS.CATEGORY_MAX_LENGTH),
    unit: values.unit.trim().slice(0, BLUEPRINT_LIMITS.UNIT_MAX_LENGTH) || 'ชิ้น',
    costPrice: Math.round(Math.max(0, Number(values.costPrice)) * 100) / 100,
    price: Math.round(Math.max(0, Number(values.price)) * 100) / 100,
    stock: Math.max(0, Math.floor(Number(values.stock))),
    minStock: Math.max(0, Math.floor(Number(values.minStock))),
    targetStock: Math.max(0, Math.floor(Number(values.targetStock))),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(newRef, payload);
    return newRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `stores/${storeId}/products`);
  }
}

export async function updateProduct(
  storeId: string,
  productId: string,
  values: ProductFormValues
): Promise<void> {
  const path = `stores/${storeId}/products/${productId}`;
  const payload = {
    barcode: values.barcode.trim().slice(0, BLUEPRINT_LIMITS.BARCODE_MAX_LENGTH),
    name: values.name.trim().slice(0, BLUEPRINT_LIMITS.NAME_MAX_LENGTH),
    category: values.category.trim().slice(0, BLUEPRINT_LIMITS.CATEGORY_MAX_LENGTH),
    unit: values.unit.trim().slice(0, BLUEPRINT_LIMITS.UNIT_MAX_LENGTH) || 'ชิ้น',
    costPrice: Math.round(Math.max(0, Number(values.costPrice)) * 100) / 100,
    price: Math.round(Math.max(0, Number(values.price)) * 100) / 100,
    minStock: Math.max(0, Math.floor(Number(values.minStock))),
    targetStock: Math.max(0, Math.floor(Number(values.targetStock))),
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(doc(db, 'stores', storeId, 'products', productId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteProduct(storeId: string, productId: string): Promise<void> {
  const path = `stores/${storeId}/products/${productId}`;
  try {
    await deleteDoc(doc(db, 'stores', storeId, 'products', productId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function adjustProductStock(
  storeId: string,
  userId: string,
  productId: string,
  values: StockAdjustmentValues
): Promise<void> {
  const productRef = doc(db, 'stores', storeId, 'products', productId);
  const qty = Math.max(1, Math.floor(Number(values.quantity)));
  const staff = values.staff.trim().slice(0, BLUEPRINT_LIMITS.STAFF_MAX_LENGTH);
  const note = values.note.trim().slice(0, BLUEPRINT_LIMITS.NOTE_MAX_LENGTH);

  try {
    await runTransaction(db, async (transaction) => {
      const prodDoc = await transaction.get(productRef);
      if (!prodDoc.exists()) {
        throw new BusinessError('ไม่พบสินค้านี้ในระบบ');
      }

      const data = prodDoc.data();
      const previousStock = Number(data.stock || 0);
      const newStock = values.type === 'IN' ? previousStock + qty : previousStock - qty;

      if (newStock < 0) {
        throw new BusinessError(
          `สินค้าคงเหลือไม่เพียงพอ (เหลือเพียง ${previousStock.toLocaleString()} ${data.unit || 'ชิ้น'})`
        );
      }
      if (newStock > BLUEPRINT_LIMITS.MAX_PRICE_OR_STOCK) {
        throw new BusinessError('จำนวนสต็อกรวมเกินขีดจำกัดที่กำหนด');
      }

      transaction.update(productRef, {
        stock: newStock,
        updatedAt: serverTimestamp(),
      });

      const txRef = doc(collection(db, 'stores', storeId, 'transactions'));
      transaction.set(txRef, {
        storeId,
        productId,
        barcode: String(data.barcode || '').slice(0, BLUEPRINT_LIMITS.BARCODE_MAX_LENGTH),
        productName: String(data.name || '').slice(0, BLUEPRINT_LIMITS.NAME_MAX_LENGTH),
        type: values.type,
        quantity: qty,
        previousStock,
        newStock,
        staff,
        performedByUid: userId,
        note,
        timestamp: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof BusinessError) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `stores/${storeId}/products/${productId}`);
  }
}

export async function reconcileProductStock(
  storeId: string,
  userId: string,
  productId: string,
  values: StockCountValues
): Promise<void> {
  const productRef = doc(db, 'stores', storeId, 'products', productId);
  const actualStock = Math.max(0, Math.floor(Number(values.actualStock)));
  const staff = values.staff.trim().slice(0, BLUEPRINT_LIMITS.STAFF_MAX_LENGTH);
  const note = values.note.trim().slice(0, BLUEPRINT_LIMITS.NOTE_MAX_LENGTH);

  try {
    await runTransaction(db, async (transaction) => {
      const prodDoc = await transaction.get(productRef);
      if (!prodDoc.exists()) {
        throw new BusinessError('ไม่พบสินค้านี้ในระบบ');
      }

      const data = prodDoc.data();
      const previousStock = Number(data.stock || 0);
      const diff = Math.abs(actualStock - previousStock);

      transaction.update(productRef, {
        stock: actualStock,
        updatedAt: serverTimestamp(),
      });

      const txRef = doc(collection(db, 'stores', storeId, 'transactions'));
      transaction.set(txRef, {
        storeId,
        productId,
        barcode: String(data.barcode || '').slice(0, BLUEPRINT_LIMITS.BARCODE_MAX_LENGTH),
        productName: String(data.name || '').slice(0, BLUEPRINT_LIMITS.NAME_MAX_LENGTH),
        type: 'ADJUST',
        quantity: diff,
        previousStock,
        newStock: actualStock,
        staff,
        performedByUid: userId,
        note: note || `ตรวจนับสต็อกจริง (${previousStock} → ${actualStock})`,
        timestamp: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof BusinessError) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `stores/${storeId}/products/${productId}`);
  }
}

export async function seedSampleProducts(storeId: string): Promise<void> {
  const samples: ProductFormValues[] = [
    {
      barcode: '8850123456001',
      name: 'น้ำดื่มบริสุทธิ์ 600 มล.',
      category: 'เครื่องดื่ม',
      unit: 'ขวด',
      costPrice: 4.5,
      price: 7,
      stock: 48,
      minStock: 12,
      targetStock: 60,
    },
    {
      barcode: '8850123456002',
      name: 'กาแฟกระป๋องเอสเปรสโซ 180 มล.',
      category: 'เครื่องดื่ม',
      unit: 'กระป๋อง',
      costPrice: 11,
      price: 15,
      stock: 6,
      minStock: 10,
      targetStock: 36,
    },
    {
      barcode: '8850123456003',
      name: 'นมสดพาสเจอร์ไรส์ 830 มล.',
      category: 'ผลิตภัณฑ์นม',
      unit: 'ขวด',
      costPrice: 36,
      price: 48,
      stock: 14,
      minStock: 6,
      targetStock: 24,
    },
    {
      barcode: '8850123456004',
      name: 'บะหมี่กึ่งสำเร็จรูป รสต้มยำกุ้ง',
      category: 'อาหารแห้ง',
      unit: 'ซอง',
      costPrice: 5,
      price: 7,
      stock: 3,
      minStock: 15,
      targetStock: 60,
    },
    {
      barcode: '8850123456005',
      name: 'ขนมปังกรอบเนยสด 120 กรัม',
      category: 'ขนมขบเคี้ยว',
      unit: 'ห่อ',
      costPrice: 18,
      price: 25,
      stock: 22,
      minStock: 8,
      targetStock: 30,
    },
    {
      barcode: '8850123456006',
      name: 'น้ำยาล้างจานสูตรเข้มข้น 500 มล.',
      category: 'ของใช้ในบ้าน',
      unit: 'ขวด',
      costPrice: 28,
      price: 39,
      stock: 0,
      minStock: 5,
      targetStock: 18,
    },
  ];

  try {
    const batch = writeBatch(db);
    for (const item of samples) {
      const ref = doc(collection(db, 'stores', storeId, 'products'));
      batch.set(ref, {
        storeId,
        barcode: item.barcode,
        name: item.name,
        category: item.category,
        unit: item.unit,
        costPrice: item.costPrice,
        price: item.price,
        stock: item.stock,
        minStock: item.minStock,
        targetStock: item.targetStock,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `stores/${storeId}/products`);
  }
}
