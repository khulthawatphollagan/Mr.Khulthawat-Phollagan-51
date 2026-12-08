import { useEffect, useState, type FormEvent } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { validateProductInput } from '../lib/inventoryService';
import type { Product, ProductFormValues } from '../types/inventory';

interface ProductModalProps {
  open: boolean;
  editingProduct: Product | null;
  prefillBarcode?: string;
  existingBarcodes: string[];
  onClose: () => void;
  onSubmit: (values: ProductFormValues) => Promise<void>;
}

const DEFAULT_CATEGORIES = [
  'เครื่องดื่ม',
  'อาหารแห้ง',
  'ขนมขบเคี้ยว',
  'ผลิตภัณฑ์นม',
  'ของใช้ในบ้าน',
  'เครื่องเขียนและสำนักงาน',
  'สินค้าทั่วไป',
];

function generateInternalBarcode(): string {
  const timestampPart = String(Date.now()).slice(-7);
  const randomPart = String(Math.floor(100 + Math.random() * 900));
  return `885${timestampPart}${randomPart}`;
}

export function ProductModal({
  open,
  editingProduct,
  prefillBarcode = '',
  existingBarcodes,
  onClose,
  onSubmit,
}: ProductModalProps) {
  const [barcode, setBarcode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('สินค้าทั่วไป');
  const [unit, setUnit] = useState('ชิ้น');
  const [costPrice, setCostPrice] = useState('0');
  const [price, setPrice] = useState('0');
  const [stock, setStock] = useState('0');
  const [minStock, setMinStock] = useState('5');
  const [targetStock, setTargetStock] = useState('20');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingProduct) {
      setBarcode(editingProduct.barcode);
      setName(editingProduct.name);
      setCategory(editingProduct.category || 'สินค้าทั่วไป');
      setUnit(editingProduct.unit || 'ชิ้น');
      setCostPrice(String(editingProduct.costPrice ?? 0));
      setPrice(String(editingProduct.price ?? 0));
      setStock(String(editingProduct.stock ?? 0));
      setMinStock(String(editingProduct.minStock ?? 5));
      setTargetStock(String(editingProduct.targetStock ?? 20));
    } else {
      setBarcode(prefillBarcode || '');
      setName('');
      setCategory('สินค้าทั่วไป');
      setUnit('ชิ้น');
      setCostPrice('0');
      setPrice('0');
      setStock('0');
      setMinStock('5');
      setTargetStock('20');
    }
  }, [open, editingProduct, prefillBarcode]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const values: ProductFormValues = {
      barcode: barcode.trim(),
      name: name.trim(),
      category: category.trim(),
      unit: unit.trim(),
      costPrice: Number(costPrice),
      price: Number(price),
      stock: Number(stock),
      minStock: Number(minStock),
      targetStock: Number(targetStock),
    };

    const validationError = validateProductInput(values, Boolean(editingProduct));
    if (validationError) {
      setError(validationError);
      return;
    }

    const isDuplicateBarcode = existingBarcodes.some(
      (code) =>
        code.toLowerCase() === values.barcode.toLowerCase() &&
        (!editingProduct || editingProduct.barcode.toLowerCase() !== values.barcode.toLowerCase())
    );
    if (isDuplicateBarcode) {
      setError('รหัสบาร์โค้ดนี้มีอยู่ในคลังแล้ว กรุณาใช้รหัสอื่น');
      return;
    }

    setSaving(true);
    try {
      await onSubmit(values);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกข้อมูลสินค้าได้');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-xl bg-white border border-slate-200 rounded-xl shadow-lg p-6 my-8">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {editingProduct ? 'แก้ไขข้อมูลสินค้า' : 'เพิ่มสินค้าใหม่เข้าคลัง'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              ข้อมูลจะซิงค์ไปยังเครื่องพนักงานทุกคนทันทีแบบ Real-time
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="mt-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-sm">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              รหัสบาร์โค้ด / SKU
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                placeholder="เช่น 8850123456001 หรือ SKU-001"
                required
                maxLength={64}
                className="flex-1 px-3.5 py-2 rounded-lg border border-slate-300 text-sm font-mono-code text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
              <button
                type="button"
                onClick={() => setBarcode(generateInternalBarcode())}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                สุ่มรหัส
              </button>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">ชื่อสินค้า</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="เช่น น้ำดื่มบริสุทธิ์ 600 มล."
              required
              maxLength={160}
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">หมวดหมู่</label>
              <input
                type="text"
                list="stockflow-categories"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                maxLength={80}
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
              <datalist id="stockflow-categories">
                {DEFAULT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">หน่วยนับ</label>
              <input
                type="text"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="ชิ้น, ขวด, กล่อง"
                required
                maxLength={32}
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                ราคาทุน (บาท)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                required
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                ราคาขาย (บาท)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                required
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
            </div>

            {!editingProduct && (
              <div className="col-span-2 sm:col-span-1">
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  สต็อกเริ่มต้น
                </label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={stock}
                  onChange={(e) => setStock(e.target.value)}
                  required
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                จุดแจ้งเตือนใกล้หมด (Min Stock)
              </label>
              <input
                type="number"
                step="1"
                min="0"
                value={minStock}
                onChange={(e) => setMinStock(e.target.value)}
                required
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                เป้าหมายสต็อกสั่งซื้อ (Target Stock)
              </label>
              <input
                type="number"
                step="1"
                min="0"
                value={targetStock}
                onChange={(e) => setTargetStock(e.target.value)}
                required
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'กำลังบันทึก...' : editingProduct ? 'บันทึกการแก้ไข' : 'เพิ่มสินค้า'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
