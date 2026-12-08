import { useEffect, useState, type FormEvent } from 'react';
import { ClipboardCheck, X } from 'lucide-react';
import { validateStockCount } from '../lib/inventoryService';
import type { Product, StockCountValues } from '../types/inventory';

interface StockCountModalProps {
  open: boolean;
  product: Product | null;
  defaultStaffName: string;
  onClose: () => void;
  onSubmit: (productId: string, values: StockCountValues) => Promise<void>;
}

export function StockCountModal({
  open,
  product,
  defaultStaffName,
  onClose,
  onSubmit,
}: StockCountModalProps) {
  const [actualStock, setActualStock] = useState('0');
  const [staff, setStaff] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !product) return;
    setActualStock(String(product.stock));
    setStaff(defaultStaffName || 'พนักงานตรวจนับ');
    setNote('');
    setError(null);
  }, [open, product, defaultStaffName]);

  if (!open || !product) return null;

  const parsedActual = Math.max(0, Math.floor(Number(actualStock) || 0));
  const diff = parsedActual - product.stock;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const values: StockCountValues = {
      actualStock: Number(actualStock),
      staff: staff.trim(),
      note: note.trim(),
    };

    const validationError = validateStockCount(values);
    if (validationError) {
      setError(validationError);
      return;
    }

    setSaving(true);
    try {
      await onSubmit(product.id, values);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกยอดตรวจนับได้');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-lg p-6">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <ClipboardCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900">ตรวจนับและปรับยอดสต็อกจริง</h2>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                {product.name} · ยอดในระบบ {product.stock.toLocaleString()} {product.unit}
              </p>
            </div>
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
              จำนวนที่นับได้จริงบนชั้นวาง ({product.unit})
            </label>
            <input
              type="number"
              step="1"
              min="0"
              value={actualStock}
              onChange={(e) => setActualStock(e.target.value)}
              required
              autoFocus
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-base font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
            />
            <p className="text-xs text-slate-500 mt-1.5">
              ส่วนต่างเทียบยอดระบบ:{' '}
              <span
                className={`font-semibold ${
                  diff === 0 ? 'text-slate-700' : diff > 0 ? 'text-emerald-700' : 'text-rose-600'
                }`}
              >
                {diff > 0 ? `+${diff.toLocaleString()}` : diff.toLocaleString()} {product.unit}
              </span>
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">ผู้ตรวจนับ</label>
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
              สาเหตุ / หมายเหตุ
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="เช่น ตรวจนับประจำสัปดาห์ / สินค้าชำรุด"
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
              disabled={saving}
              className="px-5 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'กำลังปรับยอด...' : 'บันทึกยอดตรวจนับ'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
