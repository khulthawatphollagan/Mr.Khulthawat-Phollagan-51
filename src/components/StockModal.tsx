import { useEffect, useState, type FormEvent } from 'react';
import { ArrowDownLeft, ArrowUpRight, X } from 'lucide-react';
import { validateStockAdjustment } from '../lib/inventoryService';
import type { Product, StockAdjustmentValues } from '../types/inventory';

interface StockModalProps {
  open: boolean;
  product: Product | null;
  initialType: 'IN' | 'OUT';
  initialQty?: number;
  defaultStaffName: string;
  onClose: () => void;
  onSubmit: (productId: string, values: StockAdjustmentValues) => Promise<void>;
}

export function StockModal({
  open,
  product,
  initialType,
  initialQty = 1,
  defaultStaffName,
  onClose,
  onSubmit,
}: StockModalProps) {
  const [type, setType] = useState<'IN' | 'OUT'>('IN');
  const [quantity, setQuantity] = useState('1');
  const [staff, setStaff] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !product) return;
    setType(initialType);
    setQuantity(String(Math.max(1, initialQty)));
    setStaff(defaultStaffName || 'พนักงาน');
    setNote('');
    setError(null);
  }, [open, product, initialType, initialQty, defaultStaffName]);

  if (!open || !product) return null;

  const parsedQty = Math.max(0, Math.floor(Number(quantity) || 0));
  const previewStock =
    type === 'IN' ? product.stock + parsedQty : product.stock - parsedQty;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const values: StockAdjustmentValues = {
      type,
      quantity: Number(quantity),
      staff: staff.trim(),
      note: note.trim(),
    };

    const validationError = validateStockAdjustment(values);
    if (validationError) {
      setError(validationError);
      return;
    }

    if (type === 'OUT' && values.quantity > product.stock) {
      setError(`สินค้าคงเหลือไม่เพียงพอ (คงเหลือ ${product.stock.toLocaleString()} ${product.unit})`);
      return;
    }

    setSaving(true);
    try {
      await onSubmit(product.id, values);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกรายการได้');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-lg p-6">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-slate-900 truncate">{product.name}</h2>
            <p className="text-xs text-slate-500 mt-0.5 font-mono-code">
              {product.barcode} · คงเหลือ {product.stock.toLocaleString()} {product.unit}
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
          <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setType('IN')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-md text-sm font-medium transition-colors cursor-pointer ${
                type === 'IN'
                  ? 'bg-white text-emerald-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ArrowDownLeft className="w-4 h-4" />
              รับสินค้าเข้า
            </button>
            <button
              type="button"
              onClick={() => setType('OUT')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-md text-sm font-medium transition-colors cursor-pointer ${
                type === 'OUT'
                  ? 'bg-white text-rose-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ArrowUpRight className="w-4 h-4" />
              เบิก / ขายออก
            </button>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              จำนวน ({product.unit})
            </label>
            <input
              type="number"
              step="1"
              min="1"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              required
              autoFocus
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-base font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
            />
            <p className="text-xs text-slate-500 mt-1.5">
              ยอดคงเหลือหลังบันทึก:{' '}
              <span
                className={`font-semibold ${
                  previewStock < 0 ? 'text-rose-600' : 'text-slate-900'
                }`}
              >
                {previewStock.toLocaleString()} {product.unit}
              </span>
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">ผู้ทำรายการ</label>
            <input
              type="text"
              value={staff}
              onChange={(e) => setStaff(e.target.value)}
              required
              maxLength={80}
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              หมายเหตุ (ถ้ามี)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={type === 'IN' ? 'เช่น รับของจากซัพพลายเออร์รอบเช้า' : 'เช่น ขายหน้าร้าน / เบิกใช้'}
              maxLength={240}
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
            />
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
              disabled={saving || previewStock < 0}
              className={`px-5 py-2 rounded-lg text-white text-sm font-semibold disabled:opacity-60 cursor-pointer ${
                type === 'IN'
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-rose-600 hover:bg-rose-700'
              }`}
            >
              {saving ? 'กำลังบันทึก...' : type === 'IN' ? 'บันทึกรับเข้า' : 'บันทึกเบิกออก'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
