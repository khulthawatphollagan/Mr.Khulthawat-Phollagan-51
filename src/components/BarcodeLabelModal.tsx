import { useMemo, useState } from 'react';
import { Printer, X } from 'lucide-react';
import { buildCode128Bars } from '../lib/barcodeSvg';
import type { Product } from '../types/inventory';

interface BarcodeLabelModalProps {
  product: Product | null;
  storeName: string;
  onClose: () => void;
}

export function BarcodeLabelModal({ product, storeName, onClose }: BarcodeLabelModalProps) {
  const [copies, setCopies] = useState(4);

  const code128 = useMemo(() => {
    if (!product) return null;
    return buildCode128Bars(product.barcode);
  }, [product]);

  if (!product || !code128) return null;

  const safeCopies = Math.max(1, Math.min(24, copies));
  const labels = Array.from({ length: safeCopies }, (_, idx) => idx);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-lg p-6 my-8">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">พิมพ์ฉลากบาร์โค้ด Code128</h2>
            <p className="text-xs text-slate-500 mt-0.5">{product.name}</p>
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

        <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <label className="text-sm font-medium text-slate-700">จำนวนดวงที่พิมพ์</label>
            <input
              type="number"
              min={1}
              max={24}
              value={copies}
              onChange={(e) => setCopies(Number(e.target.value) || 1)}
              className="w-20 px-3 py-1.5 rounded-lg border border-slate-300 text-sm text-slate-900"
            />
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            พิมพ์ฉลาก
          </button>
        </div>

        <div className="barcode-print-area mt-5 grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-[55vh] overflow-y-auto p-1">
          {labels.map((idx) => (
            <div
              key={idx}
              className="border border-slate-300 rounded-lg p-3 bg-white text-center flex flex-col items-center justify-between"
            >
              <div className="w-full">
                <p className="text-[11px] text-slate-500 truncate">{storeName}</p>
                <p className="text-xs font-semibold text-slate-900 truncate mt-0.5">
                  {product.name}
                </p>
              </div>
              <svg
                viewBox={`0 0 ${code128.totalWidth} 52`}
                className="w-full h-12 my-1.5"
                role="img"
                aria-label={`บาร์โค้ด ${code128.safeValue}`}
              >
                <rect x="0" y="0" width={code128.totalWidth} height="52" fill="#ffffff" />
                {code128.bars.map((bar, barIdx) => (
                  <rect
                    key={barIdx}
                    x={bar.x}
                    y="4"
                    width={bar.width}
                    height="44"
                    fill="#0f172a"
                  />
                ))}
              </svg>
              <div className="w-full flex items-center justify-between text-[11px] text-slate-700 font-mono-code">
                <span className="truncate">{code128.safeValue}</span>
                <span className="font-semibold shrink-0 ml-1">
                  ฿{Number(product.price || 0).toLocaleString()}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
