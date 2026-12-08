import { useState } from 'react';
import { sendEmailVerification, signOut, type User } from 'firebase/auth';
import { CheckCircle2, LogOut, MailCheck, RefreshCw } from 'lucide-react';
import { auth } from '../lib/firebase';

interface EmailVerificationGateProps {
  user: User;
  onVerified: (refreshedUser: User) => void;
}

export function EmailVerificationGate({ user, onVerified }: EmailVerificationGateProps) {
  const [checking, setChecking] = useState(false);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const handleCheckVerification = async () => {
    setChecking(true);
    setMessage(null);
    try {
      await user.reload();
      await user.getIdToken(true);
      const current = auth.currentUser;
      if (current && current.emailVerified) {
        onVerified(current);
      } else {
        setMessage('ยังไม่พบการยืนยันอีเมล กรุณาคลิกลิงก์ในกล่องจดหมายหรือโฟลเดอร์สแปมแล้วลองใหม่');
      }
    } catch {
      setMessage('ไม่สามารถตรวจสอบสถานะได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setChecking(false);
    }
  };

  const handleResend = async () => {
    setSending(true);
    setMessage(null);
    try {
      await sendEmailVerification(user);
      setMessage('ส่งอีเมลยืนยันซ้ำเรียบร้อยแล้ว กรุณาตรวจสอบกล่องจดหมายของคุณ');
    } catch {
      setMessage('เพิ่งส่งอีเมลยืนยันไปเมื่อสักครู่ กรุณารอสักครู่แล้วลองใหม่');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-sm">
        <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center mb-4">
          <MailCheck className="w-6 h-6" />
        </div>
        <h1 className="text-xl font-semibold text-slate-900">ยืนยันอีเมลก่อนเข้าใช้งาน</h1>
        <p className="text-sm text-slate-600 mt-2 leading-relaxed">
          เราได้ส่งลิงก์ยืนยันตัวตนไปยัง{' '}
          <span className="font-medium text-slate-900">{user.email}</span>{' '}
          กรุณากดยืนยันในอีเมลเพื่อเปิดสิทธิ์เข้าถึงคลังสินค้าแบบ Real-time
        </p>

        {message && (
          <div className="mt-4 p-3 rounded-lg bg-slate-100 text-slate-700 text-sm">
            {message}
          </div>
        )}

        <div className="mt-6 space-y-3">
          <button
            type="button"
            onClick={handleCheckVerification}
            disabled={checking}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-60 transition-colors cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            {checking ? 'กำลังตรวจสอบ...' : 'ยืนยันอีเมลแล้ว เข้าสู่คลังสินค้า'}
          </button>

          <button
            type="button"
            onClick={handleResend}
            disabled={sending}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 disabled:opacity-60 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            {sending ? 'กำลังส่งอีเมล...' : 'ส่งลิงก์ยืนยันอีกครั้ง'}
          </button>

          <button
            type="button"
            onClick={() => void signOut(auth)}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-slate-500 text-sm hover:text-slate-800 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            ออกจากระบบ / เปลี่ยนอีเมล
          </button>
        </div>
      </div>
    </div>
  );
}
