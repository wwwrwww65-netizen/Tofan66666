# حزمة صفحات Hotspot لراوتر MikroTik (RouterOS v6)

هذه الحزمة مهيأة للرفع على مجلد `hotspot/` داخل راوتر **MikroTik RB1100AHx4 (RouterOS v6)** مع الحفاظ الكامل على متغيرات RouterOS الأصلية:

- `$(link-login-only)`
- `$(link-orig)`
- `$(username)`
- `$(error)`
- `$(chap-id)` و `$(chap-challenge)`
- `$(mac)` و `$(ip)`
- `$(uptime)` و `$(session-time-left)` و `$(bytes-in-nice)` و `$(bytes-out-nice)`

## الملفات المتضمنة
- `login.html` — واجهة الدخول الموحدة (دخول الإنترنت + روابط التسجيل والموزعين والإدارة)
- `index.html` — إعادة توجيه تلقائية إلى `login.html`
- `status.html` — صفحة حالة الاتصال والاستهلاك الحي
- `alogin.html` — صفحة تأكيد نجاح الدخول والتوجيه
- `logout.html` — صفحة تأكيد تسجيل الخروج وملخص الجلسة
- `error.html` — صفحة عرض أخطاء الراوتر
- `redirect.html` — التوجيه المباشر
- `flogin.html` — بوابة الدخول السريع

> تنبيه أمني: لا تضع أبداً بيانات الاتصال بـ RouterOS API أو قاعدة البيانات داخل مجلد Hotspot العام.
