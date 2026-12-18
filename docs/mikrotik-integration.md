# توثيق الربط المستقبلي مع MikroTik RB1100AHx4 (RouterOS v6)

## 1. القيود المعمارية لإصدار RouterOS v6
إصدار **RouterOS v6** لا يدعم Linux Containers ولا يدعم REST API المدمج في v7. لذلك:
1. لا يُشغّل خادم Node.js أو قاعدة البيانات داخل الراوتر مباشرة.
2. يُشغّل **Backend محلي موثوق** (جهاز Mini PC أو خادم محلي داخل شبكة العميل على Linux + PostgreSQL/SQLite) يتصل بالراوتر عبر **MikroTik API التقليدي (المنفذ 8728 / API-SSL 8729)**.
3. تُفصل واجهة المستخدم (React SPA) عن Backend، ولا تُخزّن كلمات مرور الراوتر في أي ملفات Frontend أو متغيرات `VITE_`.

## 2. طبقة المحولات البرمجية (Adapters)
يستخدم المشروع واجهتين موحدتين في `src/services/mikrotik/adapters.ts`:
- `MikroTikAdapter`: اختبار الاتصال، جلب معلومات الراوتر، التحقق من الكروت، إنشاء وتعطيل المستخدمين.
- `VoucherSourceAdapter`: استعراض المخزون المتاح، الحجز الذري، وإتمام البيع.

في الوضع الحالي (**DEMO MODE**) يعمل `MockUserManagerAdapter` على IndexedDB.
عند الانتقال إلى (**PRODUCTION MODE**) يُستبدل بـ `BackendMikroTikAdapter` يتواصل عبر HTTPS مع الخادم المحلي باستخدام الجلسات الآمنة (`HttpOnly`, `Secure`, `SameSite`) و`Idempotency-Key` للعمليات المالية.
