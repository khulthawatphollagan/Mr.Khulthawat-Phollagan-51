import { useEffect, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import { Check, Copy, Plus, RefreshCw, Store, Trash2, Users, X } from 'lucide-react';
import {
  createStoreWorkspace,
  joinStoreWorkspace,
  removeStoreMember,
  updateStoreSettings,
} from '../lib/inventoryService';
import type { MemberRole, StoreMember, StoreWorkspace } from '../types/inventory';

interface TeamModalProps {
  open: boolean;
  initialTab?: 'team' | 'join';
  user: User;
  store: StoreWorkspace | null;
  members: StoreMember[];
  currentRole: MemberRole;
  onClose: () => void;
  onStoreChanged: (newStoreId: string, notice: string) => void;
}

export function TeamModal({
  open,
  initialTab = 'team',
  user,
  store,
  members,
  currentRole,
  onClose,
  onStoreChanged,
}: TeamModalProps) {
  const [tab, setTab] = useState<'team' | 'join'>(initialTab);
  const [storeName, setStoreName] = useState('');
  const [joinStoreId, setJoinStoreId] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [newStoreName, setNewStoreName] = useState('');
  const [copiedField, setCopiedField] = useState<'id' | 'code' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setStoreName(store?.name || '');
    setError(null);
    setNotice(null);
  }, [open, initialTab, store?.name]);

  if (!open) return null;

  const isOwner = currentRole === 'owner' || store?.ownerId === user.uid;

  const handleCopy = async (value: string, field: 'id' | 'code') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleSaveStoreName = async (e: FormEvent) => {
    e.preventDefault();
    if (!store) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await updateStoreSettings(store.id, storeName, false);
      setNotice('บันทึกชื่อร้านค้าเรียบร้อยแล้ว');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกชื่อร้านค้าได้');
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerateCode = async () => {
    if (!store) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await updateStoreSettings(store.id, store.name, true);
      setNotice('สร้างรหัสเชิญพนักงานชุดใหม่แล้ว');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถเปลี่ยนรหัสเชิญได้');
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveMember = async (memberUid: string) => {
    if (!store) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await removeStoreMember(store.id, memberUid);
      setNotice('ลบสมาชิกออกจากคลังแล้ว');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถลบสมาชิกได้');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinStore = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const targetId = await joinStoreWorkspace(user, joinStoreId, joinCodeInput);
      onStoreChanged(targetId, 'เข้าร่วมคลังสินค้าร้านค้าเรียบร้อยแล้ว');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถเข้าร่วมคลังร้านค้าได้');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateNewStore = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const createdId = await createStoreWorkspace(user, newStoreName);
      onStoreChanged(createdId, `สร้างคลัง "${newStoreName.trim()}" เรียบร้อยแล้ว`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถสร้างคลังใหม่ได้');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-xl bg-white border border-slate-200 rounded-xl shadow-lg p-6 my-8">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-slate-900">จัดการร้านค้าและทีมพนักงาน</h2>
              <p className="text-xs text-slate-500">
                เชิญพนักงานเข้าคลังเดียวกันเพื่อเห็นยอดสต็อกแบบ Real-time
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

        <div className="mt-4 grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => {
              setTab('team');
              setError(null);
            }}
            className={`py-2 px-3 rounded-md text-sm font-medium transition-colors cursor-pointer ${
              tab === 'team' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            คลังปัจจุบันและสมาชิก ({members.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('join');
              setError(null);
            }}
            className={`py-2 px-3 rounded-md text-sm font-medium transition-colors cursor-pointer ${
              tab === 'join' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            เข้าร่วม / สร้างคลังใหม่
          </button>
        </div>

        {error && (
          <div className="mt-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-sm">
            {error}
          </div>
        )}
        {notice && (
          <div className="mt-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
            {notice}
          </div>
        )}

        {tab === 'team' && store && (
          <div className="mt-5 space-y-5">
            {isOwner && (
              <form onSubmit={handleSaveStoreName} className="space-y-2">
                <label className="block text-sm font-medium text-slate-700">ชื่อร้านค้า</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    maxLength={120}
                    required
                    className="flex-1 px-3.5 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                  >
                    บันทึกชื่อ
                  </button>
                </div>
              </form>
            )}

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs text-slate-500">รหัสร้านค้า (Store ID)</p>
                  <p className="text-sm font-mono-code font-medium text-slate-900 break-all">
                    {store.id}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopy(store.id, 'id')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 shrink-0 cursor-pointer"
                >
                  {copiedField === 'id' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedField === 'id' ? 'คัดลอกแล้ว' : 'คัดลอก'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70">
                <div>
                  <p className="text-xs text-slate-500">รหัสเชิญพนักงาน (Invite Code)</p>
                  <p className="text-base font-mono-code font-bold tracking-wider text-emerald-700">
                    {store.joinCode}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleCopy(store.joinCode, 'code')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    {copiedField === 'code' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedField === 'code' ? 'คัดลอกแล้ว' : 'คัดลอก'}
                  </button>
                  {isOwner && (
                    <button
                      type="button"
                      onClick={() => void handleRegenerateCode()}
                      disabled={busy}
                      title="สร้างรหัสเชิญใหม่"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      เปลี่ยนรหัส
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-900 mb-2">สมาชิกในคลังสินค้า</h3>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {members.map((member) => (
                  <div
                    key={member.uid}
                    className="px-4 py-3 flex items-center justify-between gap-3 bg-white"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">
                        {member.displayName}
                        {member.uid === user.uid ? ' (คุณ)' : ''}
                      </p>
                      <p className="text-xs text-slate-500">
                        {member.role === 'owner' ? 'เจ้าของร้าน' : 'พนักงานคลัง'}
                      </p>
                    </div>
                    {isOwner && member.uid !== store.ownerId && (
                      <button
                        type="button"
                        onClick={() => void handleRemoveMember(member.uid)}
                        disabled={busy}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        aria-label="ลบสมาชิก"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'join' && (
          <div className="mt-5 space-y-6">
            <form onSubmit={handleJoinStore} className="space-y-3 p-4 rounded-xl border border-slate-200">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Store className="w-4 h-4 text-emerald-700" />
                เข้าร่วมคลังร้านค้าที่มีอยู่แล้ว
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  รหัสร้านค้า (Store ID)
                </label>
                <input
                  type="text"
                  value={joinStoreId}
                  onChange={(e) => setJoinStoreId(e.target.value)}
                  placeholder="เช่น store_17967..."
                  required
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm font-mono-code text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  รหัสเชิญพนักงาน (6–12 หลัก)
                </label>
                <input
                  type="text"
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                  placeholder="เช่น ABC123"
                  required
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm font-mono-code uppercase text-slate-900"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2 px-4 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
              >
                เข้าร่วมคลังร้านค้า
              </button>
            </form>

            <form onSubmit={handleCreateNewStore} className="space-y-3 p-4 rounded-xl border border-slate-200">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Plus className="w-4 h-4 text-slate-700" />
                สร้างคลังร้านค้าใหม่
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">ชื่อคลังร้านค้าใหม่</label>
                <input
                  type="text"
                  value={newStoreName}
                  onChange={(e) => setNewStoreName(e.target.value)}
                  placeholder="เช่น สาขา 2 ตลาดนัด"
                  required
                  maxLength={120}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm text-slate-900"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2 px-4 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
              >
                สร้างคลังใหม่และสลับไปใช้งาน
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
