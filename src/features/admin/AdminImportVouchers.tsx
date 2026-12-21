import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Plus, Trash2, Upload } from 'lucide-react';
import {
  useAdminBatches,
  useAdminProfileMappings,
  useAdminVouchers,
} from '../../hooks/useFirestoreData';
import {
  addProfileMapping,
  deleteProfileMapping,
  importVouchersBatch,
  type ParsedVoucherCandidate,
} from '../../services/domainService';
import { useAppStore } from '../../store/useAppStore';
import { VOUCHER_CATEGORIES, type VoucherCategory } from '../../types/models';
import { exportRowsToCSV, formatDateTime, formatNumber } from '../../utils/format';

interface ParsedRow {
  idx: number;
  username: string;
  password: string;
  profile: string;
  rawPrice: string;
  resolvedCategory: VoucherCategory | null;
  issue: 'NONE' | 'DUPLICATE_DB' | 'DUPLICATE_FILE' | 'INVALID' | 'UNCLASSIFIED';
}

const VALID_CATEGORIES = new Set<number>([100, 200, 300, 500, 1000]);

export default function AdminImportVouchers() {
  const { currentUser, addToast } = useAppStore();
  const mappings = useAdminProfileMappings();
  const batches = useAdminBatches();
  const { vouchers: existingVouchers } = useAdminVouchers();

  const [fileName, setFileName] = useState('');
  const [fileSize, setFileSize] = useState(0);
  const [rawObjects, setRawObjects] = useState<Record<string, string>[]>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [colUser, setColUser] = useState('');
  const [colPass, setColPass] = useState('');
  const [colProfile, setColProfile] = useState('');
  const [colPrice, setColPrice] = useState('');
  const [manualCategories, setManualCategories] = useState<Record<number, VoucherCategory>>({});
  const [importing, setImporting] = useState(false);

  const [newMapProfile, setNewMapProfile] = useState('');
  const [newMapCat, setNewMapCat] = useState<VoucherCategory>(100);

  const existingSet = useMemo(
    () => new Set(existingVouchers.map((v) => v.username.toLowerCase())),
    [existingVouchers],
  );

  const mappingLookup = useMemo(() => {
    const map = new Map<string, VoucherCategory>();
    for (const m of mappings) {
      map.set(m.profileName.trim().toLowerCase(), m.category);
    }
    return map;
  }, [mappings]);

  const handleFile = async (file: File) => {
    setFileName(file.name);
    setFileSize(file.size);
    setManualCategories({});

    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    let rows: Record<string, string>[] = [];

    if (ext === 'xlsx' || ext === 'xls') {
      const XLSX = await import('xlsx');
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });
      rows = json.map((r) => {
        const clean: Record<string, string> = {};
        for (const [k, v] of Object.entries(r)) clean[String(k).trim()] = String(v ?? '').trim();
        return clean;
      });
    } else {
      const Papa = (await import('papaparse')).default;
      const text = await file.text();
      const parsed = Papa.parse<Record<string, string>>(text, {
        header: true,
        skipEmptyLines: true,
      });
      rows = parsed.data.map((r) => {
        const clean: Record<string, string> = {};
        for (const [k, v] of Object.entries(r)) clean[String(k).trim()] = String(v ?? '').trim();
        return clean;
      });
    }

    if (rows.length === 0) {
      addToast({ type: 'error', title: 'الملف فارغ أو لا يحتوي على صفوف صالحة' });
      return;
    }

    const cols = Object.keys(rows[0]);
    setHeaders(cols);
    setRawObjects(rows);

    const findCol = (candidates: string[]) =>
      cols.find((c) => candidates.some((k) => c.toLowerCase().includes(k))) ?? '';

    setColUser(findCol(['username', 'user', 'code', 'اسم المستخدم', 'الكرت']) || cols[0] || '');
    setColPass(findCol(['password', 'pass', 'كلمة المرور']) || cols[1] || '');
    setColProfile(findCol(['profile', 'plan', 'باقة', 'فئة']) || cols[2] || '');
    setColPrice(findCol(['price', 'amount', 'السعر']) || cols[3] || '');
  };

  const evaluatedRows = useMemo<ParsedRow[]>(() => {
    const seenInFile = new Set<string>();
    return rawObjects.map((obj, idx) => {
      const username = (colUser ? obj[colUser] : '').trim();
      const password = (colPass ? obj[colPass] : '').trim();
      const profile = (colProfile ? obj[colProfile] : '').trim();
      const rawPrice = (colPrice ? obj[colPrice] : '').trim();

      let resolvedCategory: VoucherCategory | null = manualCategories[idx] ?? null;
      if (!resolvedCategory && profile) {
        resolvedCategory = mappingLookup.get(profile.toLowerCase()) ?? null;
      }
      if (!resolvedCategory && rawPrice) {
        const num = Number(rawPrice.replace(/[^0-9]/g, ''));
        if (VALID_CATEGORIES.has(num)) resolvedCategory = num as VoucherCategory;
      }

      let issue: ParsedRow['issue'] = 'NONE';
      if (!username) {
        issue = 'INVALID';
      } else if (existingSet.has(username.toLowerCase())) {
        issue = 'DUPLICATE_DB';
      } else if (seenInFile.has(username.toLowerCase())) {
        issue = 'DUPLICATE_FILE';
      } else if (!resolvedCategory) {
        issue = 'UNCLASSIFIED';
      }

      if (username) seenInFile.add(username.toLowerCase());

      return { idx, username, password, profile, rawPrice, resolvedCategory, issue };
    });
  }, [rawObjects, colUser, colPass, colProfile, colPrice, mappingLookup, existingSet, manualCategories]);

  const counts = useMemo(() => {
    let valid = 0;
    let duplicates = 0;
    let invalid = 0;
    let unclassified = 0;
    for (const r of evaluatedRows) {
      if (r.issue === 'NONE') valid++;
      else if (r.issue === 'DUPLICATE_DB' || r.issue === 'DUPLICATE_FILE') duplicates++;
      else if (r.issue === 'INVALID') invalid++;
      else if (r.issue === 'UNCLASSIFIED') unclassified++;
    }
    return { total: evaluatedRows.length, valid, duplicates, invalid, unclassified };
  }, [evaluatedRows]);

  const handleImportConfirm = async () => {
    if (!currentUser || importing) return;
    if (counts.unclassified > 0) {
      addToast({
        type: 'warning',
        title: 'توجد سجلات غير مصنفة',
        message: 'يرجى تصنيف السجلات غير المصنفة يدوياً أو إضافة ربط Profile قبل تنفيذ الاستيراد.',
      });
      return;
    }

    const candidates: ParsedVoucherCandidate[] = evaluatedRows.map((r) => ({
      username: r.username,
      password: r.password,
      profile: r.profile || (r.resolvedCategory ? `CARD${r.resolvedCategory}` : ''),
      category: r.resolvedCategory,
      status:
        r.issue === 'NONE'
          ? 'VALID'
          : r.issue === 'DUPLICATE_DB' || r.issue === 'DUPLICATE_FILE'
            ? 'DUPLICATE'
            : r.issue === 'INVALID'
              ? 'INVALID'
              : 'UNCLASSIFIED',
    }));

    if (counts.valid === 0) {
      addToast({ type: 'error', title: 'لا توجد سجلات جديدة صالحة للاستيراد' });
      return;
    }

    setImporting(true);
    try {
      const res = await importVouchersBatch({
        admin: currentUser,
        fileName,
        rows: candidates,
      });
      if (!res.ok) {
        addToast({ type: 'error', title: res.error || 'فشل الاستيراد' });
        return;
      }
      addToast({
        type: 'success',
        title: `تم استيراد ${res.batch?.importedRecords ?? counts.valid} كرت إلى السحابة بنجاح`,
        message: res.batch ? `رقم الدفعة: ${res.batch.id}` : undefined,
      });
      setRawObjects([]);
      setFileName('');
    } catch (err) {
      addToast({ type: 'error', title: err instanceof Error ? err.message : 'فشل الاستيراد' });
    } finally {
      setImporting(false);
    }
  };

  const handleDownloadTemplate = () => {
    const suffix = Date.now().toString().slice(-4);
    exportRowsToCSV('tufan-vouchers-sample.csv', [
      { Username: `780100${suffix}01`, Password: '', Profile: 'CARD100', Price: 100 },
      { Username: `780200${suffix}02`, Password: '', Profile: 'CARD200', Price: 200 },
      { Username: `780300${suffix}03`, Password: '', Profile: 'CARD300', Price: 300 },
      { Username: `780500${suffix}04`, Password: '', Profile: 'CARD500', Price: 500 },
      { Username: `781000${suffix}05`, Password: '', Profile: 'CARD1000', Price: 1000 },
    ]);
  };

  const handleAddMapping = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMapProfile.trim()) return;
    try {
      await addProfileMapping(newMapProfile.trim(), newMapCat);
      setNewMapProfile('');
      addToast({ type: 'success', title: 'تمت إضافة ربط الباقة بنجاح' });
    } catch {
      addToast({ type: 'error', title: 'تعذر حفظ ربط الباقة' });
    }
  };

  const handleDeleteMapping = async (id: string) => {
    try {
      await deleteProfileMapping(id);
      addToast({ type: 'info', title: 'تم حذف ربط الباقة' });
    } catch {
      addToast({ type: 'error', title: 'تعذر حذف ربط الباقة' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
            رفع واستيراد كروت الإنترنت
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            يدعم ملفات CSV و XLSX و TXT من MikroTik User Manager مع فحص التكرار والحفظ المباشر في السحابة
          </p>
        </div>
        <button
          type="button"
          onClick={handleDownloadTemplate}
          className="min-h-[42px] inline-flex items-center gap-2 px-4 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1624] hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
        >
          <Download className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <span>تحميل ملف CSV تجريبي</span>
        </button>
      </div>

      {/* Drop Zone */}
      <label
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const f = e.dataTransfer.files?.[0];
          if (f) handleFile(f);
        }}
        className="block rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F1624] p-7 sm:p-10 text-center hover:border-blue-500 hover:bg-blue-50/30 dark:hover:bg-blue-950/10 transition-all cursor-pointer space-y-2.5"
      >
        <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto">
          <Upload className="w-6 h-6" />
        </div>
        <div className="font-display text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
          اسحب ملف الكروت إلى هنا أو اضغط لاختيار ملف
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400">
          الصيغ المدعومة: CSV, XLSX, TXT
        </div>
        <input
          type="file"
          accept=".csv,.xlsx,.xls,.txt"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFile(f);
          }}
        />
      </label>

      {/* Mapping & Preview when file loaded */}
      {rawObjects.length > 0 && (
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] p-4 sm:p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs">
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              <strong className="font-mono">{fileName}</strong>
              <span className="text-slate-400">({(fileSize / 1024).toFixed(1)} KB)</span>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums">
              <span>الإجمالي: <strong>{counts.total}</strong></span>
              <span className="text-emerald-600">صالح: <strong>{counts.valid}</strong></span>
              <span className="text-amber-600">مكرر: <strong>{counts.duplicates}</strong></span>
              <span className="text-red-600">غير مكتمل: <strong>{counts.invalid}</strong></span>
              <span className="text-blue-600">غير مصنف: <strong>{counts.unclassified}</strong></span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            {[
              { label: 'عمود رقم الكرت / المستخدم', val: colUser, set: setColUser },
              { label: 'عمود كلمة المرور (اختياري)', val: colPass, set: setColPass },
              { label: 'عمود Profile / الباقة', val: colProfile, set: setColProfile },
              { label: 'عمود السعر', val: colPrice, set: setColPrice },
            ].map((c) => (
              <div key={c.label}>
                <label className="block font-bold mb-1.5 text-slate-600 dark:text-slate-300">{c.label}</label>
                <select
                  value={c.val}
                  onChange={(e) => c.set(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="">— غير محدد —</option>
                  {headers.map((h) => (
                    <option key={h} value={h}>{h}</option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl max-h-80">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/80 sticky top-0 text-slate-500">
                <tr>
                  <th className="py-2.5 px-3">#</th>
                  <th className="py-2.5 px-3">رقم الكرت</th>
                  <th className="py-2.5 px-3">كلمة المرور</th>
                  <th className="py-2.5 px-3">Profile</th>
                  <th className="py-2.5 px-3">الفئة المصنفة</th>
                  <th className="py-2.5 px-3">حالة الفحص</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {evaluatedRows.slice(0, 100).map((r) => (
                  <tr key={r.idx}>
                    <td className="py-2.5 px-3 font-mono text-slate-400">{r.idx + 1}</td>
                    <td className="py-2.5 px-3 font-mono font-bold" dir="ltr">{r.username || '—'}</td>
                    <td className="py-2.5 px-3 font-mono" dir="ltr">{r.password || 'بدون'}</td>
                    <td className="py-2.5 px-3 font-mono">{r.profile || '—'}</td>
                    <td className="py-2.5 px-3">
                      {r.issue === 'UNCLASSIFIED' ? (
                        <select
                          value={manualCategories[r.idx] ?? ''}
                          onChange={(e) =>
                            setManualCategories((m) => ({
                              ...m,
                              [r.idx]: Number(e.target.value) as VoucherCategory,
                            }))
                          }
                          className="px-2 py-1 rounded-lg border border-amber-400 bg-amber-50 dark:bg-amber-950 text-xs"
                        >
                          <option value="">اختر الفئة...</option>
                          {VOUCHER_CATEGORIES.map((c) => (
                            <option key={c.category} value={c.category}>{c.category} ريال</option>
                          ))}
                        </select>
                      ) : r.resolvedCategory ? (
                        <span className="font-mono font-bold">{r.resolvedCategory} ريال</span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-semibold">
                      {r.issue === 'NONE' && <span className="text-emerald-600">صالح للاستيراد</span>}
                      {r.issue === 'DUPLICATE_DB' && <span className="text-amber-600">مكرر في المخزون</span>}
                      {r.issue === 'DUPLICATE_FILE' && <span className="text-amber-600">مكرر داخل الملف</span>}
                      {r.issue === 'INVALID' && <span className="text-red-600">بيانات ناقصة</span>}
                      {r.issue === 'UNCLASSIFIED' && <span className="text-blue-600">يحتاج تصنيف يدوي</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => {
                setRawObjects([]);
                setFileName('');
              }}
              className="min-h-[44px] px-4 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="button"
              disabled={importing || counts.valid === 0 || counts.unclassified > 0}
              onClick={handleImportConfirm}
              className="min-h-[44px] px-5 text-xs font-bold rounded-xl bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-50 cursor-pointer"
            >
              {importing ? 'جاري الرفع للسحابة...' : `تأكيد استيراد ${counts.valid} كرت`}
            </button>
          </div>
        </div>
      )}

      {/* Profile Mapping & Batches History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] p-4 sm:p-5 space-y-4">
          <h2 className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
            ربط أسماء الباقات (User Manager Profile)
          </h2>
          <form onSubmit={handleAddMapping} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              dir="ltr"
              value={newMapProfile}
              onChange={(e) => setNewMapProfile(e.target.value)}
              placeholder="مثال: Profile_500YER"
              className="flex-1 min-h-[42px] px-3 text-xs font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <select
              value={newMapCat}
              onChange={(e) => setNewMapCat(Number(e.target.value) as VoucherCategory)}
              className="min-h-[42px] px-3 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {VOUCHER_CATEGORIES.map((c) => (
                <option key={c.category} value={c.category}>فئة {c.category} ريال</option>
              ))}
            </select>
            <button
              type="submit"
              className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 text-xs font-bold rounded-xl bg-slate-900 dark:bg-blue-600 text-white cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة</span>
            </button>
          </form>

          <div className="divide-y divide-slate-100 dark:divide-slate-800/80 border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-hidden">
            {mappings.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-slate-400">
                لا توجد روابط باقات بعد. يمكنك إضافة ربط يدوي أو تهيئة الروابط الافتراضية من الإعدادات.
              </div>
            ) : (
              mappings.map((m) => (
                <div key={m.id} className="px-3.5 py-2.5 flex items-center justify-between text-xs">
                  <span className="font-mono font-bold" dir="ltr">{m.profileName}</span>
                  <div className="flex items-center gap-3">
                    <span className="font-mono font-bold text-blue-600 dark:text-blue-400">فئة {m.category} ريال</span>
                    <button
                      type="button"
                      onClick={() => handleDeleteMapping(m.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0F1624] p-4 sm:p-5 space-y-4">
          <h2 className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
            سجل دفعات الاستيراد
          </h2>
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {batches.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                لم يتم استيراد أي دفعات كروت حتى الآن.
              </div>
            ) : (
              batches.map((b) => (
                <div key={b.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-mono font-bold text-slate-900 dark:text-white" dir="ltr">{b.fileName}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {b.id} · {formatDateTime(b.importedAt)} · بواسطة {b.importedBy}
                    </div>
                  </div>
                  <div className="font-mono tabular-nums text-[11px] text-left">
                    <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                      {formatNumber(b.importedRecords)} مستورد
                    </span>
                    {b.duplicateRecords > 0 && (
                      <span className="text-amber-600 mr-2">{b.duplicateRecords} مكرر</span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
