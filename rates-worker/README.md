# بوت تلغرام لشاشة الأسعار

برنامج صغير على Cloudflare Workers (الخطة المجانية تكفي):

- موظفو الشركة يرسلون الأسعار إلى بوت تلغرام.
- الموقع يقرأ الأسعار من `GET /rates` ويحدّث الشاشة كل دقيقتين.
- كل تعديل يُحفظ في سجل مع اسم الموظف ووقته.

## أوامر البوت

| الرسالة | ماذا تفعل |
|---|---|
| `USD 154 154.5` | سعر الشراء ثم المبيع. تُقبل الليرة القديمة `15400 15450` والأرقام العربية |
| `USD 200 201 تأكيد` | مطلوبة فقط إذا تغيّر السعر أكثر من 25% عن الحالي (حماية من أخطاء الكتابة) |
| `الأسعار` | تعرض الشاشة الحالية والعملات التي لم تُسعَّر بعد |
| `السجل` | آخر 10 تعديلات ومن قام بها |
| `رقمي` | رقم حسابك على تلغرام (لإضافة موظف جديد) |

الحماية:
- البوت يرفض أي شخص ليس رقمه في `ALLOWED_IDS`.
- يرفض سعر شراء أعلى من المبيع.
- يقبل الطلبات من تلغرام فقط (كلمة `TELEGRAM_SECRET`).

نسبة التغير الظاهرة على الشاشة تُحسب من آخر سعر في اليوم السابق.

## النشر لأول مرة

يلزم: حساب Cloudflare مجاني، و Node.js على جهازك، وبوت جديد من @BotFather على تلغرام.

```bash
cd rates-worker
npx wrangler login
npx wrangler kv namespace create RATES
```

انسخ الـ `id` الذي يظهر إلى `wrangler.toml` مكان `REPLACE_WITH_KV_NAMESPACE_ID`، ثم أضف السرّين (يطلب كل أمر القيمة ولا تظهر على الشاشة):

```bash
npx wrangler secret put TELEGRAM_TOKEN
npx wrangler secret put TELEGRAM_SECRET
```

- `TELEGRAM_TOKEN`: توكن البوت من @BotFather.
- `TELEGRAM_SECRET`: كلمة عشوائية طويلة من اختيارك (حروف إنكليزية وأرقام فقط).

```bash
npx wrangler deploy
```

يطبع الأمر رابط الـ Worker، مثل `https://shakhashero-rates.<اسم-حسابك>.workers.dev`.

### ربط البوت

استبدل القيم ثم افتح الرابط مرة واحدة في المتصفح:

```
https://api.telegram.org/bot<TELEGRAM_TOKEN>/setWebhook?url=<رابط-الـWorker>/telegram&secret_token=<TELEGRAM_SECRET>
```

### إضافة الموظفين

كل موظف يرسل `رقمي` للبوت. ضع الأرقام في `ALLOWED_IDS` داخل `wrangler.toml` مفصولة بفواصل، ثم:

```bash
npx wrangler deploy
```

### ربط الموقع

في `data.js` بالموقع ضع رابط الـ Worker:

```js
ratesUrl: "https://shakhashero-rates.<اسم-حسابك>.workers.dev/rates",
```

واجعل `demo: false`. إذا كانت الشاشة فارغة أو تعذّر الوصول إلى الـ Worker، يعرض الموقع الأسعار المكتوبة في `data.js` مع وقتها.

## الاختبارات

```bash
npm test
```
