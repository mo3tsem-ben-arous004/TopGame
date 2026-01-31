# QR Ordering System - Local Network

نظام طلبات محلي باستخدام QR Code للمقاهي وصالات الألعاب

## المميزات

✅ **محلي 100%** - يعمل بدون إنترنت  
✅ **سهل الاستخدام** - مسح QR وطلب مباشر  
✅ **تحديثات فورية** - WebSocket للإشعارات الحية  
✅ **واجهة عربية** - دعم كامل للغة العربية مع RTL  
✅ **تصميم عصري** - واجهة مستوحاة من صالات الألعاب

## المتطلبات

- Python 3.8+
- شبكة Wi-Fi محلية
- جهاز لتشغيل السيرفر

## التثبيت

### 1. تثبيت المكتبات

```bash
cd backend
pip install -r requirements.txt
```

### 2. تهيئة قاعدة البيانات

```bash
python database.py
```

### 3. توليد QR Codes

```bash
# توليد 20 QR code للطاولات
python utils/qr_generator.py --tables 20 --ip 192.168.1.10

# أو توليد QR واحد لطاولة محددة
python utils/qr_generator.py --single 5 --ip 192.168.1.10
```

**ملاحظة:** استبدل `192.168.1.10` بعنوان IP الفعلي لجهازك

### 4. تشغيل السيرفر

```bash
python app.py
```

## الاستخدام

### للزبائن

1. امسح QR Code الموجود على الطاولة
2. تصفح القائمة واختر ما تريد
3. أضف للسلة وأكد الطلب
4. تابع حالة طلبك مباشرة

### للموظفين

1. افتح لوحة التحكم: `http://192.168.1.10:5000/staff/dashboard`
2. شاهد الطلبات الجديدة
3. حدث حالة الطلب (جديد → قيد التحضير → جاهز)
4. الزبون يستلم إشعار فوري

## البنية

```
Top game/
├── backend/
│   ├── app.py              # تطبيق Flask الرئيسي
│   ├── database.py         # نماذج قاعدة البيانات
│   ├── requirements.txt    # المكتبات المطلوبة
│   └── utils/
│       └── qr_generator.py # مولد QR Codes
├── frontend/
│   ├── customer/           # واجهة الزبائن
│   │   ├── index.html
│   │   ├── styles.css
│   │   └── app.js
│   └── staff/              # لوحة تحكم الموظفين
│       ├── dashboard.html
│       ├── styles.css
│       └── app.js
├── database/
│   └── orders.db           # قاعدة البيانات (تُنشأ تلقائياً)
└── qr_codes/               # QR Codes المولدة
```

## API Endpoints

### القائمة

- `GET /api/menu` - جلب جميع العناصر
- `GET /api/menu/category/<category>` - جلب حسب الفئة

### الطلبات

- `POST /api/orders` - إنشاء طلب جديد
- `GET /api/orders` - جلب جميع الطلبات
- `GET /api/orders/<id>` - جلب طلب محدد
- `PUT /api/orders/<id>/status` - تحديث حالة الطلب

## التخصيص

### إضافة عناصر للقائمة

عدل ملف `database.py` في قسم `sample_items`

### تغيير الألوان

عدل متغيرات CSS في `styles.css`:

```css
:root {
  --primary: #6366f1;
  --success: #10b981;
  --warning: #f59e0b;
  --danger: #ef4444;
}
```

## الدعم الفني

للمشاكل والاستفسارات، راجع ملف `implementation_plan.md`

## الترخيص

مفتوح المصدر - استخدم بحرية
