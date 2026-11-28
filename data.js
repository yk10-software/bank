/*
  ملف البيانات الوحيد الذي تحتاج الشركة إلى تعديله.
  - الأسعار: عدّل buy (شراء) و sell (مبيع) و updatedAt.
  - اجعل demo: false عند اعتماد أسعار حقيقية لإخفاء شارة "أسعار تجريبية".
  - أي حقل نصي فارغ "" لا يظهر في الموقع.
  المصدر: صفحة الشركة على linkfly.to/shsk-mony والموقع الحالي shakhashero.sy (تشرين الثاني 2026).
*/
window.SHK = {
  demo: true,
  updatedAt: "2026-11-28T14:09:02+03:00",

  // مصدر الأسعار الحية: دالة Netlify التي يحدّثها بوت تلغرام (انظر bot/README.md).
  // إذا كانت فارغة أو تعذّر الوصول إليها تُعرض الأسعار المكتوبة أدناه.
  ratesUrl: "/api/rates",
  base: {
    code: "SYP",
    name: "ليرة سورية",
    unitNote: "الأسعار بالليرة السورية الجديدة لكل وحدة، وفق نشرة مصرف سورية المركزي"
  },

  // أسعار احتياطية تظهر قبل أول تحديث من البوت أو إذا تعذّر الوصول إلى /api/rates (28 تشرين الثاني 2026).
  // change = نسبة التغير اليومية بالمئة
  rates: [
    { code: "USD", name: "دولار أمريكي", buy: 154.0, sell: 154.5, change: 0.65 },
    { code: "EUR", name: "يورو", buy: 167.5, sell: 169.4, change: 0.66 },
    { code: "TRY", name: "ليرة تركية", buy: 3.02, sell: 3.05, change: 0.67 },
    { code: "SAR", name: "ريال سعودي", buy: 40.63, sell: 41.17, change: 0.67 },
    { code: "AED", name: "درهم إماراتي", buy: 41.51, sell: 42.06, change: 0.65 },
    { code: "GBP", name: "جنيه إسترليني", buy: 199.91, sell: 202.59, change: 0.65 }
  ],

  legalName: "شركة شخاشيرو للصرافة والحوالات المالية المساهمة المغفلة",
  slogan: "ثقتكم تهمّنا",

  // علامات المجموعة كما في الشعار، من اليمين إلى اليسار
  brands: [
    { name: "شخاشيرو للحوالات", latin: "SHAKHASHERO TRANSFER", logo: "assets/img/mark-transfer.png",
      line: "وجود أقرب، خدمة أسرع.", whatsapp: "963951333311" },
    { name: "شخاشيرو للصرافة", latin: "SHAKHASHERO EXCHANGE", logo: "assets/img/mark-exchange.png",
      line: "صرافة العملات في فروعنا وفق نشرة مصرف سورية المركزي.", whatsapp: "963951333300" }
  ],

  regulators: [
    { name: "مصرف سورية المركزي", url: "https://cb.gov.sy" },
    { name: "هيئة مكافحة غسل الأموال وتمويل الإرهاب", url: "https://cmlc.gov.sy" }
  ],

  contact: {
    phone: "0951333300",
    phoneIntl: "+963951333300",
    whatsapp: "963951333300",              // الإدارة العامة / الصرافة
    transferWhatsapp: "963951333311",      // شخاشيرو للحوالات
    complaintsWhatsapp: "963951333300",    // يمكن تغييره لرقم خاص بالشكاوى
    email: "info@shakhashero.sy",
    jobsEmail: "info@shakhashero.sy",
    securityEmail: "it@shakhashero.sy",    // مسؤول أمن وحماية المعلومات (من سياسة الخصوصية)
    hours: "من 9:00 صباحاً حتى 6:00 مساءً في جميع الفروع داخل سوريا",
    license: "",
    social: {
      facebook: "https://www.facebook.com/share/12KQXK61a4C/",
      instagram: "https://www.instagram.com/shakhasheroexchanghe",
      telegram: "https://t.me/shakhasheroexchange",
      youtube: "https://youtube.com/@shakhasheroexchange111"
    }
  },

  // مراكز شخاشيرو للحوالات حسب المحافظة (روابط الخرائط من صفحة SHAKHASHERO TRANSFER)
  transferAreas: [
    { name: "الإدارة العامة", map: "https://maps.app.goo.gl/8tquv7pdjD37YgDq9" },
    { name: "ريف دمشق", map: "https://maps.app.goo.gl/shMfPSEXc1eomMcT6" },
    { name: "درعا", map: "https://maps.app.goo.gl/9HTTkpSyLSWL85xc6" },
    { name: "حلب", map: "https://maps.app.goo.gl/54qnzgjJU4CKHMpD6" },
    { name: "إدلب", map: "https://maps.app.goo.gl/U5hWpTGH2J1sbjqd7" },
    { name: "حمص", map: "https://maps.app.goo.gl/HVDwXgj2ixAeU76NA" },
    { name: "حماة", map: "https://maps.app.goo.gl/g6CzCuEAKdUSMREr9" },
    { name: "اللاذقية", map: "https://maps.app.goo.gl/qwHjZR3aqzR1xkYf7" },
    { name: "دير الزور", map: "https://maps.app.goo.gl/uPX4zcF3s1refuB47" },
    { name: "الرقة", map: "https://maps.app.goo.gl/pEgU2Wh42Vuoc8N97" },
    { name: "طرطوس", map: "https://maps.app.goo.gl/obtfF6RZeQ6kEotJ9" }
  ],

  // فروع شخاشيرو للصرافة (33 فرعاً)
  branches: [
    { city: "دمشق", name: "الإدارة العامة", address: "", phone: "0951333300", main: true, map: "https://maps.app.goo.gl/RvTpmBdAn5JMzdQ4A" },
    { city: "دمشق", name: "فرع فندق الشام", address: "دمشق، فندق الشام", map: "https://maps.app.goo.gl/LXvX7VvGPguHUFkm9" },
    { city: "ريف دمشق", name: "فرع مطار دمشق الدولي", address: "مطار دمشق الدولي", map: "https://maps.app.goo.gl/dWi6SZK52sCQa4gr7" },
    { city: "ريف دمشق", name: "فرع جرمانا", address: "ريف دمشق، جرمانا", map: "https://maps.app.goo.gl/6sgcFbJiAD1eM7LKA" },
    { city: "اللاذقية", name: "فرع اللاذقية", address: "محافظة اللاذقية", map: "https://maps.app.goo.gl/dzAfjpEi5q4Tm5fA6" },
    { city: "ريف دمشق", name: "فرع السيدة زينب", address: "ريف دمشق، السيدة زينب", map: "https://maps.app.goo.gl/Awp93bjRfr4Cu6wW9" },
    { city: "طرطوس", name: "فرع طرطوس", address: "طرطوس، شارع الثورة", map: "https://maps.app.goo.gl/zdJxwJgdu6tY7vd49" },
    { city: "دمشق", name: "فرع الحريقة", address: "دمشق، الحريقة، جانب جامع عبيدة بن الجراح", map: "https://maps.app.goo.gl/GZn1rM4e6vzv2TKC9" },
    { city: "حمص", name: "فرع حمص", address: "حمص، شارع الحمراء، بناء نادي الكرامة", map: "https://maps.app.goo.gl/MkQKQGCA1hh47ok96" },
    { city: "حماة", name: "فرع حماة", address: "حماة، ساحة العاصي، جانب بنك سورية الدولي الإسلامي", map: "https://maps.app.goo.gl/f42NVNt93Hk6mKN59" },
    { city: "ريف دمشق", name: "فرع الصبورة", address: "ريف دمشق، الصبورة، السوق التجاري", map: "https://maps.app.goo.gl/RYjDam5JmTgPX9179" },
    { city: "دمشق", name: "فرع الميدان", address: "دمشق، الميدان، مول ماسا بلازا", map: "https://maps.app.goo.gl/iamwCESqeY4CSd4XA" },
    { city: "ريف دمشق", name: "فرع جديدة عرطوز", address: "ريف دمشق، جديدة عرطوز، مدخل الجديدة، جانب القوص", map: "https://maps.app.goo.gl/qWu7NExYwnGyFqkG9" },
    { city: "دمشق", name: "فرع شارع خالد بن الوليد", address: "دمشق، شارع خالد بن الوليد، جانب بن الحسناء", map: "https://maps.app.goo.gl/7QBnwSjS3AfXzihV6" },
    { city: "دمشق", name: "فرع دمشق القديمة", address: "دمشق، العمارة، جانب المكتبة الظاهرية", map: "https://maps.app.goo.gl/4gFfrDFJe9tBNhG68" },
    { city: "دمشق", name: "فرع المرجة", address: "دمشق، سوق المرجة القديم، مقابل مجموعة شوكة", map: "https://maps.app.goo.gl/yBA88r3VJMYZz9VG7" },
    { city: "دمشق", name: "فرع قاسيون مول", address: "دمشق، مساكن برزة، حاميش، مجمع نيو قاسيون مول التجاري، طابق أرضي", map: "https://maps.app.goo.gl/qEC1Fd9zAk3YjuXy7" },
    { city: "دمشق", name: "فرع فندق البوابات السبع (الشيراتون سابقاً)", address: "دمشق، ساحة الأمويين، فندق البوابات السبع، المرآب، مقابل البوابة الرئيسية", map: "https://maps.app.goo.gl/nUD5q871CCRpRZPH9" },
    { city: "دمشق", name: "فرع مول المالكي", address: "دمشق، المالكي، أفنيو مول المالكي، طابق أول، جانب محل الماس طيبة", map: "https://maps.app.goo.gl/qZDGnJV4NLGijVys9" },
    // رابط خريطة باب توما في صفحة linkfly مكرر من فرع المالكي، لذلك يُستخدم البحث بالعنوان حتى يُصحَّح
    { city: "دمشق", name: "فرع باب توما", address: "دمشق، باب توما، ساحة برج الروس، جانب بنك سورية والمهجر", map: "" },
    { city: "دمشق", name: "فرع مول شام سيتي سنتر", address: "دمشق، كفرسوسة، مول شام سيتي سنتر، طابق أرضي", map: "https://maps.app.goo.gl/5HeEqkz5EkAtJnS7A" },
    { city: "ريف دمشق", name: "فرع زملكا", address: "ريف دمشق، زملكا، دوار زملكا، مقابل مجوهرات بكداش", map: "https://maps.app.goo.gl/iYFKS3zNyUMUYwx78" },
    { city: "ريف دمشق", name: "فرع ضاحية قدسيا", address: "ريف دمشق، ضاحية قدسيا، دوار تروي، مقابل بناء المهندسين، جانب بيت الخبز", map: "https://maps.app.goo.gl/Sp77bS4Z5XsgwnGT6" },
    { city: "ريف دمشق", name: "فرع مول التاون سنتر", address: "ريف دمشق، أوتستراد درعا، مول التاون سنتر، طابق أرضي، جانب البوابة الرئيسية", map: "https://maps.app.goo.gl/5BGbddRv5hveWum56" },
    { city: "ريف دمشق", name: "فرع معضمية الشام", address: "ريف دمشق، معضمية الشام، السوق التجاري، جانب البلدية", map: "https://maps.app.goo.gl/tAZTLNzzgzCijAb39" },
    { city: "ريف دمشق", name: "فرع يبرود", address: "ريف دمشق، يبرود، عرده، مقابل شعبة التجنيد القديمة، جانب محل الأرجوان", map: "https://maps.app.goo.gl/1uRvpC88uJsv3sx46" },
    { city: "ريف دمشق", name: "فرع النبك", address: "ريف دمشق، النبك، وسط طريق حمص", map: "https://maps.app.goo.gl/MdCcfocTHWUCwESe7" },
    { city: "دير الزور", name: "فرع دير الزور", address: "دير الزور، بعاجين، مقابل جريدة الفرات", map: "https://maps.app.goo.gl/xG5Z1XEa1GrYTyBy8" },
    { city: "إدلب", name: "فرع إدلب", address: "إدلب، ساحة غزة، جانب مشفى الحياة", map: "https://maps.app.goo.gl/wWDEYynuyZDPZvXS8" },
    { city: "ريف دمشق", name: "فرع داريا", address: "ريف دمشق، داريا، مقابل الإطفاء", map: "" },
    { city: "ريف دمشق", name: "فرع دوما", address: "ريف دمشق، دوما، أول طريق الشيفونية", map: "" },
    { city: "ريف دمشق", name: "فرع بلودان", address: "ريف دمشق، بلودان، ساحة عقل", map: "" },
    { city: "درعا", name: "فرع درعا", address: "درعا، مقابل البلدية، شارع شكري القوتلي", map: "https://maps.app.goo.gl/UsmSo2LHV971kY2k7" }
  ]
};
