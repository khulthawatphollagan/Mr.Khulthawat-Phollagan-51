import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { collection, doc, limit, onSnapshot, query } from 'firebase/firestore';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Barcode,
  CheckCircle2,
  ClipboardCheck,
  Download,
  History,
  LogOut,
  Menu,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  ScanBarcode,
  Search,
  ShoppingCart,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from './lib/firebase';
import {
  adjustProductStock,
  createProduct,
  createStoreWorkspace,
  deleteProduct,
  getOrCreateUserProfile,
  reconcileProductStock,
  seedSampleProducts,
  updateProduct,
} from './lib/inventoryService';
import type {
  MemberRole,
  Product,
  ProductFormValues,
  StockAdjustmentValues,
  StockCountValues,
  StockTransaction,
  StoreMember,
  StoreWorkspace,
} from './types/inventory';
import { AuthGate } from './components/AuthGate';
import { EmailVerificationGate } from './components/EmailVerificationGate';
import { ProductModal } from './components/ProductModal';
import { StockModal } from './components/StockModal';
import { StockCountModal } from './components/StockCountModal';
import { BarcodeLabelModal } from './components/BarcodeLabelModal';
import { ScannerModal, type ScanActionMode } from './components/ScannerModal';
import { TeamModal } from './components/TeamModal';
import { ConfirmModal } from './components/ConfirmModal';

type ActiveTab = 'inventory' | 'reorder' | 'history';
type InventoryFilter = 'ALL' | 'LOW';
type HistoryFilter = 'ALL' | 'IN' | 'OUT' | 'ADJUST';

interface ToastState {
  id: number;
  message: string;
  tone: 'success' | 'error';
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const csvLines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob(['\uFEFF' + csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function getSuggestedReorderQty(product: Product): number {
  const target =
    product.targetStock && product.targetStock > product.minStock
      ? product.targetStock
      : Math.max(product.minStock * 2, product.minStock + 5);
  return Math.max(0, target - Number(product.stock || 0));
}

function formatThaiTimestamp(ts?: { toDate?: () => Date } | null): string {
  if (!ts || typeof ts.toDate !== 'function') return 'กำลังบันทึก...';
  return ts.toDate().toLocaleString('th-TH', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isEmailVerified, setIsEmailVerified] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [activeStoreId, setActiveStoreId] = useState<string | null>(null);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  const [store, setStore] = useState<StoreWorkspace | null>(null);
  const [members, setMembers] = useState<StoreMember[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [transactions, setTransactions] = useState<StockTransaction[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [loadingTransactions, setLoadingTransactions] = useState(true);

  const [activeTab, setActiveTab] = useState<ActiveTab>('inventory');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [inventoryFilter, setInventoryFilter] = useState<InventoryFilter>('ALL');
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('ALL');
  const [historySearch, setHistorySearch] = useState('');

  // Modals
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [prefillBarcode, setPrefillBarcode] = useState('');

  const [stockModalOpen, setStockModalOpen] = useState(false);
  const [stockProduct, setStockProduct] = useState<Product | null>(null);
  const [stockInitialType, setStockInitialType] = useState<'IN' | 'OUT'>('IN');
  const [stockInitialQty, setStockInitialQty] = useState(1);

  const [countModalOpen, setCountModalOpen] = useState(false);
  const [countProduct, setCountProduct] = useState<Product | null>(null);

  const [labelProduct, setLabelProduct] = useState<Product | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [teamModalOpen, setTeamModalOpen] = useState(false);
  const [teamModalTab, setTeamModalTab] = useState<'team' | 'join'>('team');

  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [unknownBarcodePrompt, setUnknownBarcodePrompt] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((message: string, tone: 'success' | 'error' = 'success') => {
    const id = Date.now();
    setToast({ id, message, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3600);
  }, []);

  const loadVerifiedUserProfile = useCallback((verifiedUser: User) => {
    setProfileLoading(true);
    void getOrCreateUserProfile(verifiedUser)
      .then((profile) => {
        setActiveStoreId(profile.activeStoreId || '');
        setProfileLoading(false);
      })
      .catch((err) => {
        setProfileLoading(false);
        setFatalError(err instanceof Error ? err : new Error(String(err)));
      });
  }, []);

  // 1. Auth & User Profile subscription
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        const verified = Boolean(nextUser.emailVerified);
        setIsEmailVerified(verified);
        if (verified) {
          loadVerifiedUserProfile(nextUser);
        } else {
          setActiveStoreId(null);
          setProfileLoading(false);
        }
      } else {
        setIsEmailVerified(false);
        setActiveStoreId(null);
        setStore(null);
        setMembers([]);
        setProducts([]);
        setTransactions([]);
        setProfileLoading(false);
      }
    });
    return unsubscribe;
  }, [loadVerifiedUserProfile]);

  // 2. Real-time listeners for Store, Members, Products, Transactions
  const uid = user?.uid ?? null;
  useEffect(() => {
    if (!authReady || !uid || !isEmailVerified || !activeStoreId) return;

    setLoadingProducts(true);
    setLoadingTransactions(true);

    const storeRef = doc(db, 'stores', activeStoreId);
    const unsubStore = onSnapshot(
      storeRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setStore({
            id: snap.id,
            name: String(data.name || ''),
            ownerId: String(data.ownerId || ''),
            joinCode: String(data.joinCode || ''),
            createdAt: data.createdAt,
          });
        } else {
          setStore(null);
        }
      },
      (error) => {
        const msg = error.message.toLowerCase();
        if (msg.includes('permission') || msg.includes('insufficient')) {
          if (user) {
            void createStoreWorkspace(user, 'คลังสินค้าร้านค้า')
              .then((newId) => setActiveStoreId(newId))
              .catch((err) => setFatalError(err instanceof Error ? err : new Error(String(err))));
          }
          return;
        }
        try {
          handleFirestoreError(error, OperationType.GET, `stores/${activeStoreId}`);
        } catch (wrapped) {
          setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );

    const membersQuery = query(collection(db, 'stores', activeStoreId, 'members'), limit(50));
    const unsubMembers = onSnapshot(
      membersQuery,
      (snap) => {
        const list: StoreMember[] = snap.docs.map((d) => d.data() as StoreMember);
        list.sort((a, b) => (a.role === 'owner' ? -1 : b.role === 'owner' ? 1 : 0));
        setMembers(list);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, `stores/${activeStoreId}/members`);
        } catch (wrapped) {
          setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );

    const productsQuery = query(collection(db, 'stores', activeStoreId, 'products'), limit(500));
    const unsubProducts = onSnapshot(
      productsQuery,
      (snap) => {
        const list: Product[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Product, 'id'>),
        }));
        list.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'th'));
        setProducts(list);
        setLoadingProducts(false);
      },
      (error) => {
        setLoadingProducts(false);
        try {
          handleFirestoreError(error, OperationType.LIST, `stores/${activeStoreId}/products`);
        } catch (wrapped) {
          setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );

    const txQuery = query(collection(db, 'stores', activeStoreId, 'transactions'), limit(250));
    const unsubTransactions = onSnapshot(
      txQuery,
      (snap) => {
        const list: StockTransaction[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<StockTransaction, 'id'>),
        }));
        list.sort((a, b) => {
          const timeA = a.timestamp?.toMillis?.() ?? 0;
          const timeB = b.timestamp?.toMillis?.() ?? 0;
          return timeB - timeA;
        });
        setTransactions(list);
        setLoadingTransactions(false);
      },
      (error) => {
        setLoadingTransactions(false);
        try {
          handleFirestoreError(error, OperationType.LIST, `stores/${activeStoreId}/transactions`);
        } catch (wrapped) {
          setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );

    return () => {
      unsubStore();
      unsubMembers();
      unsubProducts();
      unsubTransactions();
    };
  }, [authReady, uid, isEmailVerified, activeStoreId, user]);

  // Derived values
  const currentRole: MemberRole = useMemo(() => {
    if (!user) return 'staff';
    if (store?.ownerId === user.uid) return 'owner';
    const member = members.find((m) => m.uid === user.uid);
    return member?.role || 'staff';
  }, [user, store, members]);

  const defaultStaffName = useMemo(() => {
    if (!user) return 'พนักงาน';
    const member = members.find((m) => m.uid === user.uid);
    return member?.displayName || user.displayName || user.email?.split('@')[0] || 'พนักงาน';
  }, [user, members]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return ['ALL', ...Array.from(set).sort((a, b) => a.localeCompare(b, 'th'))];
  }, [products]);

  const lowStockProducts = useMemo(
    () =>
      products
        .filter((p) => Number(p.stock) <= Number(p.minStock))
        .sort((a, b) => a.stock - b.stock),
    [products]
  );

  const stats = useMemo(() => {
    let totalUnits = 0;
    let totalCostValue = 0;
    let outOfStockCount = 0;
    for (const p of products) {
      const stock = Number(p.stock || 0);
      totalUnits += stock;
      totalCostValue += stock * Number(p.costPrice || 0);
      if (stock <= 0) outOfStockCount += 1;
    }
    return {
      totalSkus: products.length,
      totalUnits,
      lowStockCount: lowStockProducts.length,
      outOfStockCount,
      totalCostValue,
    };
  }, [products, lowStockProducts.length]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (inventoryFilter === 'LOW' && Number(p.stock) > Number(p.minStock)) {
        return false;
      }
      if (selectedCategory !== 'ALL' && p.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q)
      );
    });
  }, [products, searchQuery, selectedCategory, inventoryFilter]);

  const filteredTransactions = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (historyFilter !== 'ALL' && tx.type !== historyFilter) {
        return false;
      }
      if (!q) return true;
      return (
        tx.productName.toLowerCase().includes(q) ||
        tx.barcode.toLowerCase().includes(q) ||
        tx.staff.toLowerCase().includes(q) ||
        (tx.note || '').toLowerCase().includes(q)
      );
    });
  }, [transactions, historyFilter, historySearch]);

  const totalReorderEstimate = useMemo(() => {
    return lowStockProducts.reduce((sum, p) => {
      const qty = getSuggestedReorderQty(p);
      return sum + qty * Number(p.costPrice || 0);
    }, 0);
  }, [lowStockProducts]);

  // Handlers
  const openAddProduct = (barcode = '') => {
    setEditingProduct(null);
    setPrefillBarcode(barcode);
    setProductModalOpen(true);
  };

  const openEditProduct = (product: Product) => {
    setEditingProduct(product);
    setPrefillBarcode('');
    setProductModalOpen(true);
  };

  const openStockModal = (product: Product, type: 'IN' | 'OUT', initialQty = 1) => {
    setStockProduct(product);
    setStockInitialType(type);
    setStockInitialQty(initialQty);
    setStockModalOpen(true);
  };

  const openCountModal = (product: Product) => {
    setCountProduct(product);
    setCountModalOpen(true);
  };

  const handleSaveProduct = async (values: ProductFormValues) => {
    if (!activeStoreId) return;
    if (editingProduct) {
      await updateProduct(activeStoreId, editingProduct.id, values);
      showToast(`อัปเดตข้อมูล "${values.name}" เรียบร้อยแล้ว`);
    } else {
      await createProduct(activeStoreId, values);
      showToast(`เพิ่ม "${values.name}" เข้าคลังสินค้าแล้ว`);
    }
  };

  const handleStockAdjustment = async (productId: string, values: StockAdjustmentValues) => {
    if (!activeStoreId || !user) return;
    await adjustProductStock(activeStoreId, user.uid, productId, values);
    showToast(
      values.type === 'IN'
        ? `บันทึกรับเข้า +${values.quantity.toLocaleString()} เรียบร้อยแล้ว`
        : `บันทึกเบิกออก -${values.quantity.toLocaleString()} เรียบร้อยแล้ว`
    );
  };

  const handleStockCount = async (productId: string, values: StockCountValues) => {
    if (!activeStoreId || !user) return;
    await reconcileProductStock(activeStoreId, user.uid, productId, values);
    showToast(`ปรับยอดสต็อกจริงเป็น ${values.actualStock.toLocaleString()} เรียบร้อยแล้ว`);
  };

  const handleDeleteProduct = async () => {
    if (!activeStoreId || !deleteTarget) return;
    setDeleting(true);
    try {
      await deleteProduct(activeStoreId, deleteTarget.id);
      showToast(`ลบสินค้า "${deleteTarget.name}" แล้ว`);
      setDeleteTarget(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'ไม่สามารถลบสินค้าได้', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleScanDetected = useCallback(
    (code: string, mode: ScanActionMode) => {
      setScannerOpen(false);
      const clean = code.trim();
      const matched = products.find(
        (p) => p.barcode.toLowerCase() === clean.toLowerCase()
      );
      if (!matched) {
        setUnknownBarcodePrompt(clean);
        return;
      }

      if (mode === 'in') {
        openStockModal(matched, 'IN', 1);
      } else if (mode === 'out') {
        openStockModal(matched, 'OUT', 1);
      } else {
        setActiveTab('inventory');
        setInventoryFilter('ALL');
        setSelectedCategory('ALL');
        setSearchQuery(matched.barcode);
        showToast(`พบสินค้า "${matched.name}" (คงเหลือ ${matched.stock} ${matched.unit})`);
      }
    },
    [products, showToast]
  );

  const handleSeedSamples = async () => {
    if (!activeStoreId) return;
    setSeeding(true);
    try {
      await seedSampleProducts(activeStoreId);
      showToast('เพิ่มสินค้าตัวอย่าง 6 รายการเรียบร้อยแล้ว');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'ไม่สามารถเพิ่มสินค้าตัวอย่างได้', 'error');
    } finally {
      setSeeding(false);
    }
  };

  const handleExportInventoryCsv = () => {
    downloadCsv(
      `stockflow-inventory-${new Date().toISOString().slice(0, 10)}.csv`,
      ['บาร์โค้ด', 'ชื่อสินค้า', 'หมวดหมู่', 'คงเหลือ', 'หน่วย', 'จุดเตือนใกล้หมด', 'เป้าหมายสั่งซื้อ', 'ราคาทุน', 'ราคาขาย'],
      products.map((p) => [
        p.barcode,
        p.name,
        p.category || '-',
        p.stock,
        p.unit,
        p.minStock,
        p.targetStock,
        p.costPrice,
        p.price,
      ])
    );
  };

  const handleExportReorderCsv = () => {
    downloadCsv(
      `stockflow-reorder-${new Date().toISOString().slice(0, 10)}.csv`,
      ['บาร์โค้ด', 'ชื่อสินค้า', 'คงเหลือ', 'จุดเตือน', 'เป้าหมาย', 'จำนวนแนะนำสั่งเพิ่ม', 'หน่วย', 'ต้นทุนต่อหน่วย', 'งบประมาณโดยประมาณ'],
      lowStockProducts.map((p) => {
        const qty = getSuggestedReorderQty(p);
        return [
          p.barcode,
          p.name,
          p.stock,
          p.minStock,
          p.targetStock,
          qty,
          p.unit,
          p.costPrice,
          Math.round(qty * Number(p.costPrice || 0) * 100) / 100,
        ];
      })
    );
  };

  const handleExportHistoryCsv = () => {
    downloadCsv(
      `stockflow-history-${new Date().toISOString().slice(0, 10)}.csv`,
      ['วันเวลา', 'ประเภท', 'บาร์โค้ด', 'ชื่อสินค้า', 'จำนวน', 'ยอดก่อนหน้า', 'ยอดใหม่', 'พนักงาน', 'หมายเหตุ'],
      filteredTransactions.map((tx) => [
        formatThaiTimestamp(tx.timestamp),
        tx.type === 'IN' ? 'รับเข้า' : tx.type === 'OUT' ? 'เบิกออก' : 'ตรวจนับปรับยอด',
        tx.barcode,
        tx.productName,
        tx.quantity,
        tx.previousStock,
        tx.newStock,
        tx.staff,
        tx.note || '-',
      ])
    );
  };

  if (fatalError) {
    throw fatalError;
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex items-center gap-3 text-slate-600 text-sm">
          <RefreshCw className="w-5 h-5 animate-spin text-emerald-600" />
          <span>กำลังเตรียมระบบคลังสินค้า...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthGate />;
  }

  if (!isEmailVerified) {
    return (
      <EmailVerificationGate
        user={user}
        onVerified={(refreshedUser) => {
          setUser(refreshedUser);
          setIsEmailVerified(true);
          loadVerifiedUserProfile(refreshedUser);
        }}
      />
    );
  }

  if (profileLoading || !activeStoreId) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex items-center gap-3 text-slate-600 text-sm">
          <RefreshCw className="w-5 h-5 animate-spin text-emerald-600" />
          <span>กำลังเปิดคลังสินค้าร้านค้า...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Package className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-900 tracking-tight">StockFlow</span>
                <span className="text-slate-300" aria-hidden="true">
                  /
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setTeamModalTab('team');
                    setTeamModalOpen(true);
                  }}
                  className="text-sm font-medium text-slate-700 hover:text-emerald-700 truncate cursor-pointer"
                >
                  {store?.name || 'คลังสินค้าร้านค้า'}
                </button>
              </div>
              <p className="text-xs text-slate-500 truncate hidden sm:block">
                {defaultStaffName} · {currentRole === 'owner' ? 'เจ้าของร้าน' : 'พนักงานคลัง'} · สมาชิก {members.length || 1} คน
              </p>
            </div>
          </div>

          <div className="hidden md:flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              <ScanBarcode className="w-4 h-4 text-emerald-700" />
              สแกนบาร์โค้ด
            </button>

            <button
              type="button"
              onClick={() => openAddProduct()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              เพิ่มสินค้า
            </button>

            <button
              type="button"
              onClick={() => {
                setTeamModalTab('team');
                setTeamModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Users className="w-4 h-4" />
              ทีมร้านค้า
            </button>

            <button
              type="button"
              onClick={() => void signOut(auth)}
              aria-label="ออกจากระบบ"
              title="ออกจากระบบ"
              className="p-2 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>

          <div className="flex md:hidden items-center gap-2">
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              aria-label="สแกนบาร์โค้ด"
              className="p-2 rounded-lg border border-slate-300 bg-white text-emerald-700 cursor-pointer"
            >
              <ScanBarcode className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="เมนู"
              className="p-2 rounded-lg border border-slate-300 bg-white text-slate-700 cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t border-slate-100 bg-white px-4 py-3 space-y-2">
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                openAddProduct();
              }}
              className="w-full flex items-center gap-2 px-3.5 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              เพิ่มสินค้าใหม่
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setTeamModalTab('team');
                setTeamModalOpen(true);
              }}
              className="w-full flex items-center gap-2 px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 cursor-pointer"
            >
              <Users className="w-4 h-4" />
              จัดการทีมและรหัสเชิญร้านค้า
            </button>
            <button
              type="button"
              onClick={() => void signOut(auth)}
              className="w-full flex items-center gap-2 px-3.5 py-2.5 rounded-lg text-sm font-medium text-rose-600 hover:bg-rose-50 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              ออกจากระบบ
            </button>
          </div>
        )}
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* KPI Overview Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500">รายการสินค้าทั้งหมด</p>
            <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
              {stats.totalSkus.toLocaleString()}
            </p>
            <p className="text-xs text-slate-500 mt-1">SKU ในคลังร้าน</p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500">จำนวนคงเหลือรวม</p>
            <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
              {stats.totalUnits.toLocaleString()}
            </p>
            <p className="text-xs text-slate-500 mt-1">ชิ้น / หน่วยทั้งหมด</p>
          </div>

          <button
            type="button"
            onClick={() => {
              setActiveTab('reorder');
            }}
            className="text-left bg-white border border-slate-200 rounded-xl p-4 sm:p-5 hover:border-amber-300 transition-colors cursor-pointer"
          >
            <p className="text-xs font-medium text-slate-500">สินค้าใกล้หมด / หมดสต็อก</p>
            <p
              className={`text-2xl font-bold mt-1 tabular-nums ${
                stats.lowStockCount > 0 ? 'text-amber-600' : 'text-emerald-700'
              }`}
            >
              {stats.lowStockCount.toLocaleString()}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {stats.outOfStockCount > 0
                ? `หมดสต็อกแล้ว ${stats.outOfStockCount} รายการ`
                : 'คลิกเพื่อดูแผนสั่งซื้อ'}
            </p>
          </button>

          <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
            <p className="text-xs font-medium text-slate-500">มูลค่าสต็อก (ราคาทุน)</p>
            <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
              ฿{Math.round(stats.totalCostValue).toLocaleString()}
            </p>
            <p className="text-xs text-slate-500 mt-1">คำนวณจากยอดคงเหลือล่าสุด</p>
          </div>
        </section>

        {/* Low Stock Alert Strip */}
        {lowStockProducts.length > 0 && activeTab !== 'reorder' && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                มีสินค้า <span className="font-semibold">{lowStockProducts.length} รายการ</span>{' '}
                คงเหลือต่ำกว่าจุดแจ้งเตือน ({lowStockProducts.slice(0, 3).map((p) => p.name).join(', ')}
                {lowStockProducts.length > 3 ? ' ...' : ''})
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('reorder')}
              className="text-xs font-semibold text-amber-900 underline underline-offset-2 hover:text-amber-950 cursor-pointer"
            >
              เปิดแผนสั่งซื้อสินค้า
            </button>
          </div>
        )}

        {/* Section Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200">
          <nav className="flex items-center gap-6" aria-label="หมวดการทำงาน">
            <button
              type="button"
              onClick={() => setActiveTab('inventory')}
              className={`pb-3 text-sm font-semibold border-b-2 transition-colors inline-flex items-center gap-2 cursor-pointer ${
                activeTab === 'inventory'
                  ? 'border-emerald-600 text-emerald-700'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              <Package className="w-4 h-4" />
              คลังสินค้า ({products.length})
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('reorder')}
              className={`pb-3 text-sm font-semibold border-b-2 transition-colors inline-flex items-center gap-2 cursor-pointer ${
                activeTab === 'reorder'
                  ? 'border-emerald-600 text-emerald-700'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              <ShoppingCart className="w-4 h-4" />
              วางแผนสั่งซื้อ ({lowStockProducts.length})
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`pb-3 text-sm font-semibold border-b-2 transition-colors inline-flex items-center gap-2 cursor-pointer ${
                activeTab === 'history'
                  ? 'border-emerald-600 text-emerald-700'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              <History className="w-4 h-4" />
              ประวัติรับ-เบิก ({transactions.length})
            </button>
          </nav>

          {activeTab === 'inventory' && products.length > 0 && (
            <button
              type="button"
              onClick={handleExportInventoryCsv}
              className="mb-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              ส่งออก CSV
            </button>
          )}
          {activeTab === 'reorder' && lowStockProducts.length > 0 && (
            <button
              type="button"
              onClick={handleExportReorderCsv}
              className="mb-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              ส่งออกใบสั่งซื้อ CSV
            </button>
          )}
          {activeTab === 'history' && filteredTransactions.length > 0 && (
            <button
              type="button"
              onClick={handleExportHistoryCsv}
              className="mb-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              ส่งออกประวัติ CSV
            </button>
          )}
        </div>

        {/* TAB 1: INVENTORY */}
        {activeTab === 'inventory' && (
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ค้นหาชื่อสินค้า รหัสบาร์โค้ด หรือหมวดหมู่..."
                  className="w-full pl-10 pr-9 py-2.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="ล้างคำค้นหา"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                aria-label="กรองตามหมวดหมู่"
                className="px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              >
                <option value="ALL">ทุกหมวดหมู่</option>
                {categories
                  .filter((c) => c !== 'ALL')
                  .map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
              </select>

              <div className="inline-flex p-1 rounded-lg bg-slate-100 shrink-0">
                <button
                  type="button"
                  onClick={() => setInventoryFilter('ALL')}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                    inventoryFilter === 'ALL'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  ทั้งหมด
                </button>
                <button
                  type="button"
                  onClick={() => setInventoryFilter('LOW')}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                    inventoryFilter === 'LOW'
                      ? 'bg-white text-amber-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  ใกล้หมด ({lowStockProducts.length})
                </button>
              </div>
            </div>

            {loadingProducts ? (
              <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-sm text-slate-500">
                กำลังโหลดรายการสินค้า...
              </div>
            ) : products.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-xl mx-auto">
                <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto mb-4">
                  <Package className="w-6 h-6" />
                </div>
                <h2 className="text-base font-semibold text-slate-900">
                  ยังไม่มีสินค้าในคลังร้านค้านี้
                </h2>
                <p className="text-sm text-slate-500 mt-1.5">
                  เริ่มต้นเพิ่มสินค้าชิ้นแรกของคุณ หรือโหลดสินค้าตัวอย่าง 6 รายการเพื่อทดสอบระบบได้ทันที
                </p>
                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => openAddProduct()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    เพิ่มสินค้าใหม่
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSeedSamples()}
                    disabled={seeding}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4 text-amber-600" />
                    {seeding ? 'กำลังเพิ่มตัวอย่าง...' : 'เพิ่มสินค้าตัวอย่าง (6 รายการ)'}
                  </button>
                </div>
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
                ไม่พบสินค้าที่ตรงกับเงื่อนไขการค้นหา
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                        <th className="py-3 px-4">สินค้า / บาร์โค้ด</th>
                        <th className="py-3 px-4 hidden md:table-cell">หมวดหมู่</th>
                        <th className="py-3 px-4 text-right">ราคาขาย</th>
                        <th className="py-3 px-4 text-right">คงเหลือ</th>
                        <th className="py-3 px-4 text-right">จัดการสต็อก</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {filteredProducts.map((product) => {
                        const isOut = product.stock <= 0;
                        const isLow = product.stock <= product.minStock;
                        return (
                          <tr key={product.id} className="hover:bg-slate-50/70 transition-colors">
                            <td className="py-3.5 px-4">
                              <div className="font-medium text-slate-900">{product.name}</div>
                              <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                                <span className="font-mono-code">{product.barcode}</span>
                                <span className="md:hidden" aria-hidden="true">
                                  ·
                                </span>
                                <span className="md:hidden">{product.category || 'ทั่วไป'}</span>
                                {isOut ? (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-semibold text-rose-600">สินค้าหมด</span>
                                  </>
                                ) : isLow ? (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-semibold text-amber-600">ใกล้หมด</span>
                                  </>
                                ) : null}
                              </div>
                            </td>

                            <td className="py-3.5 px-4 text-slate-600 hidden md:table-cell">
                              {product.category || '-'}
                            </td>

                            <td className="py-3.5 px-4 text-right tabular-nums">
                              <div className="font-medium text-slate-900">
                                ฿{Number(product.price || 0).toLocaleString()}
                              </div>
                              <div className="text-xs text-slate-400">
                                ทุน ฿{Number(product.costPrice || 0).toLocaleString()}
                              </div>
                            </td>

                            <td className="py-3.5 px-4 text-right tabular-nums">
                              <span
                                className={`font-bold text-base ${
                                  isOut
                                    ? 'text-rose-600'
                                    : isLow
                                      ? 'text-amber-600'
                                      : 'text-slate-900'
                                }`}
                              >
                                {product.stock.toLocaleString()}
                              </span>{' '}
                              <span className="text-xs text-slate-500">{product.unit}</span>
                              <div className="text-xs text-slate-400">
                                จุดเตือน {product.minStock.toLocaleString()}
                              </div>
                            </td>

                            <td className="py-3.5 px-4">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openStockModal(product, 'IN')}
                                  title="รับสินค้าเข้า"
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-semibold cursor-pointer"
                                >
                                  <ArrowDownLeft className="w-3.5 h-3.5" />
                                  <span className="hidden sm:inline">รับเข้า</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => openStockModal(product, 'OUT')}
                                  disabled={product.stock <= 0}
                                  title="เบิก / ขายออก"
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 disabled:opacity-40 text-xs font-semibold cursor-pointer"
                                >
                                  <ArrowUpRight className="w-3.5 h-3.5" />
                                  <span className="hidden sm:inline">เบิกออก</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => openCountModal(product)}
                                  title="ตรวจนับสต็อกจริง"
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                                >
                                  <ClipboardCheck className="w-4 h-4" />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => setLabelProduct(product)}
                                  title="พิมพ์ฉลากบาร์โค้ด"
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                                >
                                  <Barcode className="w-4 h-4" />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => openEditProduct(product)}
                                  title="แก้ไขข้อมูลสินค้า"
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>

                                {currentRole === 'owner' && (
                                  <button
                                    type="button"
                                    onClick={() => setDeleteTarget(product)}
                                    title="ลบสินค้า"
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        )}

        {/* TAB 2: REORDER PLANNER */}
        {activeTab === 'reorder' && (
          <section className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  รายการสินค้าที่ถึงจุดสั่งซื้อเพิ่ม ({lowStockProducts.length} รายการ)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  คำนวณจำนวนที่ต้องสั่งเพิ่มให้ถึงระดับเป้าหมาย (Target Stock) พร้อมประมาณการต้นทุนสั่งซื้อ
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-slate-500">ประมาณการงบสั่งซื้อรวม</p>
                <p className="text-xl font-bold text-slate-900 tabular-nums">
                  ฿{Math.round(totalReorderEstimate).toLocaleString()}
                </p>
              </div>
            </div>

            {lowStockProducts.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
                <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto mb-3" />
                <p className="text-base font-semibold text-slate-900">
                  สต็อกสินค้าทุกรายการอยู่ในระดับปกติ
                </p>
                <p className="text-sm text-slate-500 mt-1">
                  ยังไม่มีสินค้าที่ต่ำกว่าจุดแจ้งเตือนในขณะนี้
                </p>
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                        <th className="py-3 px-4">สินค้า</th>
                        <th className="py-3 px-4 text-right">คงเหลือ / จุดเตือน</th>
                        <th className="py-3 px-4 text-right">เป้าหมาย</th>
                        <th className="py-3 px-4 text-right">แนะนำสั่งเพิ่ม</th>
                        <th className="py-3 px-4 text-right">งบประมาณ</th>
                        <th className="py-3 px-4 text-right">ดำเนินการ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {lowStockProducts.map((product) => {
                        const reorderQty = getSuggestedReorderQty(product);
                        const estCost = reorderQty * Number(product.costPrice || 0);
                        return (
                          <tr key={product.id} className="hover:bg-slate-50/70">
                            <td className="py-3.5 px-4">
                              <div className="font-medium text-slate-900">{product.name}</div>
                              <div className="text-xs text-slate-500 font-mono-code mt-0.5">
                                {product.barcode}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-right tabular-nums">
                              <span
                                className={`font-bold ${
                                  product.stock <= 0 ? 'text-rose-600' : 'text-amber-600'
                                }`}
                              >
                                {product.stock.toLocaleString()}
                              </span>{' '}
                              <span className="text-slate-400">/ {product.minStock.toLocaleString()}</span>
                            </td>
                            <td className="py-3.5 px-4 text-right tabular-nums text-slate-700">
                              {(product.targetStock || product.minStock * 2).toLocaleString()}{' '}
                              {product.unit}
                            </td>
                            <td className="py-3.5 px-4 text-right tabular-nums font-bold text-emerald-700">
                              +{reorderQty.toLocaleString()} {product.unit}
                            </td>
                            <td className="py-3.5 px-4 text-right tabular-nums text-slate-900">
                              ฿{Math.round(estCost).toLocaleString()}
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  openStockModal(product, 'IN', Math.max(1, reorderQty))
                                }
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer"
                              >
                                <ArrowDownLeft className="w-3.5 h-3.5" />
                                รับเข้าตามแผน
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        )}

        {/* TAB 3: TRANSACTION HISTORY */}
        {activeTab === 'history' && (
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="ค้นหาชื่อสินค้า บาร์โค้ด ชื่อพนักงาน หรือหมายเหตุ..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
              </div>

              <div className="inline-flex p-1 rounded-lg bg-slate-100 shrink-0">
                {(
                  [
                    { key: 'ALL', label: 'ทั้งหมด' },
                    { key: 'IN', label: 'รับเข้า' },
                    { key: 'OUT', label: 'เบิกออก' },
                    { key: 'ADJUST', label: 'ตรวจนับ' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setHistoryFilter(item.key)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                      historyFilter === item.key
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {loadingTransactions ? (
              <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-sm text-slate-500">
                กำลังโหลดประวัติความเคลื่อนไหว...
              </div>
            ) : filteredTransactions.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
                ยังไม่มีประวัติการรับเข้า เบิกจ่าย หรือตรวจนับสต็อก
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                        <th className="py-3 px-4">วันเวลา</th>
                        <th className="py-3 px-4">รายการสินค้า</th>
                        <th className="py-3 px-4">ประเภท</th>
                        <th className="py-3 px-4 text-right">ปรับเปลี่ยน</th>
                        <th className="py-3 px-4 text-right">ยอดก่อน → หลัง</th>
                        <th className="py-3 px-4">ผู้ทำรายการ / หมายเหตุ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {filteredTransactions.map((tx) => (
                        <tr key={tx.id} className="hover:bg-slate-50/70">
                          <td className="py-3.5 px-4 text-xs text-slate-500 whitespace-nowrap">
                            {formatThaiTimestamp(tx.timestamp)}
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="font-medium text-slate-900">{tx.productName}</div>
                            <div className="text-xs text-slate-400 font-mono-code">{tx.barcode}</div>
                          </td>
                          <td className="py-3.5 px-4 text-xs font-semibold whitespace-nowrap">
                            {tx.type === 'IN' ? (
                              <span className="text-emerald-700">รับสินค้าเข้า</span>
                            ) : tx.type === 'OUT' ? (
                              <span className="text-rose-600">เบิก / ขายออก</span>
                            ) : (
                              <span className="text-amber-700">ตรวจนับปรับยอด</span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-right tabular-nums font-semibold">
                            {tx.type === 'IN' ? (
                              <span className="text-emerald-700">+{tx.quantity.toLocaleString()}</span>
                            ) : tx.type === 'OUT' ? (
                              <span className="text-rose-600">-{tx.quantity.toLocaleString()}</span>
                            ) : (
                              <span className="text-slate-700">
                                {tx.newStock - tx.previousStock >= 0 ? '+' : ''}
                                {(tx.newStock - tx.previousStock).toLocaleString()}
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-right tabular-nums text-xs text-slate-600 whitespace-nowrap">
                            {tx.previousStock.toLocaleString()} →{' '}
                            <span className="font-semibold text-slate-900">
                              {tx.newStock.toLocaleString()}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-600">
                            <div className="font-medium text-slate-800">{tx.staff}</div>
                            {tx.note && <div className="text-slate-500 mt-0.5">{tx.note}</div>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        )}
      </main>

      {/* Modals */}
      <ProductModal
        open={productModalOpen}
        editingProduct={editingProduct}
        prefillBarcode={prefillBarcode}
        existingBarcodes={products.map((p) => p.barcode)}
        onClose={() => setProductModalOpen(false)}
        onSubmit={handleSaveProduct}
      />

      <StockModal
        open={stockModalOpen}
        product={stockProduct}
        initialType={stockInitialType}
        initialQty={stockInitialQty}
        defaultStaffName={defaultStaffName}
        onClose={() => setStockModalOpen(false)}
        onSubmit={handleStockAdjustment}
      />

      <StockCountModal
        open={countModalOpen}
        product={countProduct}
        defaultStaffName={defaultStaffName}
        onClose={() => setCountModalOpen(false)}
        onSubmit={handleStockCount}
      />

      <BarcodeLabelModal
        product={labelProduct}
        storeName={store?.name || 'StockFlow'}
        onClose={() => setLabelProduct(null)}
      />

      <ScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={handleScanDetected}
      />

      <TeamModal
        open={teamModalOpen}
        initialTab={teamModalTab}
        user={user}
        store={store}
        members={members}
        currentRole={currentRole}
        onClose={() => setTeamModalOpen(false)}
        onStoreChanged={(newId, msg) => {
          setActiveStoreId(newId);
          showToast(msg);
        }}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="ยืนยันการลบสินค้า"
        description={`ต้องการลบ "${deleteTarget?.name || ''}" ออกจากคลังสินค้าหรือไม่? การลบไม่สามารถกู้คืนได้`}
        confirmLabel="ลบสินค้า"
        tone="danger"
        loading={deleting}
        onConfirm={() => void handleDeleteProduct()}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmModal
        open={Boolean(unknownBarcodePrompt)}
        title="ไม่พบบาร์โค้ดนี้ในคลัง"
        description={`รหัส "${unknownBarcodePrompt || ''}" ยังไม่มีในคลังสินค้า ต้องการเพิ่มเป็นสินค้าใหม่พร้อมรหัสนี้เลยหรือไม่?`}
        confirmLabel="เพิ่มสินค้าใหม่"
        tone="primary"
        onConfirm={() => {
          const code = unknownBarcodePrompt || '';
          setUnknownBarcodePrompt(null);
          openAddProduct(code);
        }}
        onCancel={() => setUnknownBarcodePrompt(null)}
      />

      {/* Toast Banner */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-lg border text-sm font-medium flex items-center gap-2.5 ${
            toast.tone === 'error'
              ? 'bg-rose-600 border-rose-700 text-white'
              : 'bg-slate-900 border-slate-800 text-white'
          }`}
        >
          {toast.tone === 'error' ? (
            <AlertCircle className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
