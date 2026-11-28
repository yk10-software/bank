/*
  ملف البيانات الوحيد الذي تحتاج الشركة إلى تعديله.
  - الأسعار: عدّل buy (شراء) و sell (مبيع) و updatedAt.
  - اجعل demo: false عند اعتماد أسعار حقيقية لإخفاء شارة "أسعار تجريبية".
  - أي حقل نصي فارغ "" لا يظهر في الموقع.
*/
window.SHK = {
  demo: true,
  updatedAt: "2026-11-28T10:30:00+03:00",
  base: { code: "SYP", name: "ليرة سورية", unitNote: "الأسعار بالليرة السورية الجديدة لكل وحدة" },

  rates: [
    { code: "USD", name: "دولار أمريكي", buy: 118.0, sell: 119.0, change: 0.5 },
    { code: "EUR", name: "يورو", buy: 134.8, sell: 136.2, change: -0.4 },
    { code: "TRY", name: "ليرة تركية", buy: 2.7, sell: 2.78, change: 0 },
    { code: "SAR", name: "ريال سعودي", buy: 31.4, sell: 31.8, change: 0.1 },
    { code: "AED", name: "درهم إماراتي", buy: 32.1, sell: 32.5, change: 0.12 },
    { code: "GBP", name: "جنيه إسترليني", buy: 153.5, sell: 155.4, change: -0.8 }
  ],

  contact: {
    phone: "+963 11 000 0000",
    whatsapp: "963900000000",
    email: "info@shakhashero.sy",
    hours: "السبت إلى الخميس، 9:00 صباحاً حتى 5:00 مساءً",
    license: "",
    social: {
      facebook: "",
      instagram: "",
      telegram: ""
    }
  },

  branches: [
    { city: "دمشق", name: "الإدارة العامة", address: "عنوان الفرع التفصيلي", phone: "+963 11 000 0000", hours: "9:00 – 17:00", main: true },
    { city: "دمشق", name: "فرع دمشق الثاني", address: "عنوان الفرع التفصيلي", phone: "+963 11 000 0001", hours: "9:00 – 17:00" },
    { city: "حلب", name: "فرع حلب", address: "عنوان الفرع التفصيلي", phone: "+963 21 000 0000", hours: "9:00 – 17:00" },
    { city: "حمص", name: "فرع حمص", address: "عنوان الفرع التفصيلي", phone: "+963 31 000 0000", hours: "9:00 – 17:00" },
    { city: "حماة", name: "فرع حماة", address: "عنوان الفرع التفصيلي", phone: "+963 33 000 0000", hours: "9:00 – 17:00" },
    { city: "اللاذقية", name: "فرع اللاذقية", address: "عنوان الفرع التفصيلي", phone: "+963 41 000 0000", hours: "9:00 – 17:00" },
    { city: "طرطوس", name: "فرع طرطوس", address: "عنوان الفرع التفصيلي", phone: "+963 43 000 0000", hours: "9:00 – 17:00" }
  ]
};
