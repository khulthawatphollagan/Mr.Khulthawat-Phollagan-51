import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, Keyboard, ScanBarcode, X } from 'lucide-react';

export type ScanActionMode = 'lookup' | 'in' | 'out';

interface ScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (code: string, mode: ScanActionMode) => void;
}

export function ScannerModal({ open, onClose, onDetected }: ScannerModalProps) {
  const scannerElementId = useId().replace(/:/g, '_');
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const [mode, setMode] = useState<ScanActionMode>('lookup');
  const [manualCode, setManualCode] = useState('');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);

  const modeRef = useRef<ScanActionMode>(mode);
  modeRef.current = mode;

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setCameraError(null);
    setCameraActive(false);

    const startScanner = async () => {
      try {
        const instance = new Html5Qrcode(scannerElementId);
        scannerRef.current = instance;
        await instance.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 240, height: 140 } },
          (decodedText) => {
            const clean = decodedText.trim();
            if (!clean || cancelled) return;
            cancelled = true;
            void instance
              .stop()
              .catch(() => {})
              .finally(() => {
                onDetected(clean, modeRef.current);
              });
          },
          () => {
            // Ignore frame decode misses
          }
        );
        if (!cancelled) {
          setCameraActive(true);
        }
      } catch {
        if (!cancelled) {
          setCameraError(
            'ไม่สามารถเปิดกล้องได้ (อาจไม่ได้อนุญาตสิทธิ์กล้อง หรืออุปกรณ์ไม่มีกล้อง) สามารถพิมพ์หรือยิงรหัสผ่านเครื่องสแกน USB ด้านล่างแทนได้ครับ'
          );
        }
      }
    };

    const timer = window.setTimeout(() => {
      void startScanner();
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      const current = scannerRef.current;
      scannerRef.current = null;
      if (current) {
        void current
          .stop()
          .catch(() => {})
          .finally(() => {
            try {
              current.clear();
            } catch {
              // Ignore clear errors
            }
          });
      }
    };
  }, [open, scannerElementId, onDetected]);

  if (!open) return null;

  const handleManualSubmit = (e: FormEvent) => {
    e.preventDefault();
    const clean = manualCode.trim();
    if (!clean) return;
    setManualCode('');
    onDetected(clean, mode);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-lg p-6">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <ScanBarcode className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">สแกน Barcode / QR Code</h2>
              <p className="text-xs text-slate-500">เลือกการทำงานที่ต้องการหลังสแกนพบรหัส</p>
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

        <div className="mt-4 grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setMode('lookup')}
            className={`py-2 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              mode === 'lookup'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            ค้นหา / ดูสต็อก
          </button>
          <button
            type="button"
            onClick={() => setMode('in')}
            className={`py-2 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              mode === 'in'
                ? 'bg-white text-emerald-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            สแกนรับเข้า
          </button>
          <button
            type="button"
            onClick={() => setMode('out')}
            className={`py-2 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              mode === 'out'
                ? 'bg-white text-rose-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            สแกนเบิกออก
          </button>
        </div>

        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-950 overflow-hidden relative min-h-[220px] flex items-center justify-center">
          <div id={scannerElementId} className="w-full" />
          {!cameraActive && !cameraError && (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-300 text-xs gap-2 p-4 text-center">
              <Camera className="w-6 h-6 animate-pulse" />
              <span>กำลังเปิดกล้องเพื่อสแกน...</span>
            </div>
          )}
        </div>

        {cameraError && (
          <div className="mt-3 p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs leading-relaxed">
            {cameraError}
          </div>
        )}

        <form onSubmit={handleManualSubmit} className="mt-4 pt-4 border-t border-slate-100">
          <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600 mb-2">
            <Keyboard className="w-3.5 h-3.5" />
            หรือพิมพ์ / ยิงบาร์โค้ดด้วยเครื่องสแกน USB
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="กรอกรหัสบาร์โค้ดแล้วกด Enter"
              autoFocus
              className="flex-1 px-3.5 py-2 rounded-lg border border-slate-300 text-sm font-mono-code text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 cursor-pointer"
            >
              ตกลง
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
