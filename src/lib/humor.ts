import { ReviewRating } from '../types';

const RATING_QUIPS: Record<ReviewRating, string[]> = {
  1: [
    '«Nega yiqilamiz, Bryus? Qayta turishni o‘rganish uchun!» — 2 kartadan keyin yana keladi 🦇',
    'Batkompyuter bu Kanjini xotiraga qayta yukladi — hozir ushlab olamiz 🖥️',
    'Hatto Tungi Ritsar ham birinchi kechada yiqilgan. Qayta urinamiz! ⚡',
    'Bu Kanji Jokerdek ayyor ekan — 2 ta kartadan keyin yuzma-yuz kelamiz 🃏',
  ],
  2: [
    'Batarang sal chetga ketdi, lekin nishon yaqin — ertaga aniq tegadi 🎯',
    'Qiyinmi? Gotham ham bir kunda qutqarilmagan. Davom etamiz! 🌙',
    'Alfred choy uzatdi: «Yaxshi harakat, janob!» ☕🦇',
    'Yarim yo‘l bosildi — keyingi safar soyadek yengil o‘tadi ⚡',
  ],
  3: [
    'Batkompyuter tasdiqladi: xotira a’lo darajada ishlayapti! 🖥️✨',
    'Gotham xavfsiz, Kanji esa miyada muhrlandi 🦇',
    'Alfred qarsak chalmoqda! Ajoyib temp 👏',
    'To‘ppa-to‘g‘ri! Tokiogacha bitta Batarang masofada qoldi 🚀',
  ],
  4: [
    'Bu tezlik bilan ertalabgacha Tokioni ham qutqarib yuborasiz! 🦇⚡',
    'Vay-bo‘, Batmobil tezligida yodlayapsiz-ku! 🏎️💨',
    'Qorong‘uda ham ko‘z yumib o‘qib tashlayapsiz — N1 darajasi yaqin 👑',
    'Joker buni ko‘rsa o‘zi taslim bo‘lardi 😎🃏',
  ],
};

const BATMAN_DAILY_QUOTES: { quote: string; tag: string }[] = [
  {
    quote: 'Qahramon bo‘lish shart emas — har kuni 15 daqiqa Kanji takrorlash ham haqiqiy kuch.',
    tag: 'Tungi Akademiya',
  },
  {
    quote: 'Bryus Ueyn kunduzi oddiy odam, kechasi esa 50 ta Kanji yodlaydi.',
    tag: 'Gotham × Tokyo',
  },
  {
    quote: 'Qorong‘ulikdan qo‘rqma — eng yaxshi xotira sokin tunda charxlanadi.',
    tag: 'Batkompyuter',
  },
  {
    quote: 'Alfred eslatmoqda: «Choy sovimasidan 10 ta so‘zni takrorlab oling, janob.»',
    tag: 'Wayne Manor',
  },
  {
    quote: 'Superkuching yo‘qmi? Sening superkuching — intizom va SM-2 algoritmi.',
    tag: 'Tungi Ritsar',
  },
];

const AI_LOADING_QUIPS = [
  'Batkompyuter ma’lumotlarni tahlil qilmoqda... 🖥️🦇',
  'Alfred har bir Kanji uchun hikoya tayyorlamoqda... ☕',
  'Tungi patrul: radikallar bitta-bitta yig‘ilmoqda... 🌙',
  'Tokio arxividan eng foydali qo‘shma so‘zlar qidirilmoqda... ⚡',
];

const SESSION_COMPLETE_QUIPS = [
  'Bugungi patrul muvaffaqiyatli yakunlandi! Alfred choy damlab qo‘ydi 🦇☕',
  'Navbatdagi barcha Kanjilar bo‘ysundirildi. Gotham tinch uxlashi mumkin 🌙✨',
  'Ajoyib intizom! Ertaga Bat-signal yana yonganda ko‘rishamiz ⚡',
];

function pickRandom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

export function getRatingQuip(rating: ReviewRating): string {
  return pickRandom(RATING_QUIPS[rating]);
}

export function getBatmanQuote(): { quote: string; tag: string } {
  const dayIndex = new Date().getDate() % BATMAN_DAILY_QUOTES.length;
  return BATMAN_DAILY_QUOTES[dayIndex];
}

export function getAiLoadingQuip(): string {
  return pickRandom(AI_LOADING_QUIPS);
}

export function getSessionCompleteQuip(): string {
  return pickRandom(SESSION_COMPLETE_QUIPS);
}

export function getTimeGreeting(): { title: string; subtitle: string } {
  const hour = new Date().getHours();
  if (hour >= 0 && hour < 5) {
    return {
      title: 'Tungi patrul rejimi 🦇',
      subtitle: 'Hamma uxlaganda Kanji yodlayotganlar haqiqiy natijaga erishadi.',
    };
  }
  if (hour < 12) {
    return {
      title: 'Xayrli tong, Ritsar! おはよう ☀️',
      subtitle: 'Ertalabki sokinlikda bir nechta Kanji — kunning eng kuchli starti.',
    };
  }
  if (hour < 18) {
    return {
      title: 'Kuningiz samarali o‘tsin! こんにちは ⚡',
      subtitle: 'Qisqa tanaffus qilib, bugungi bo‘limlaringizni tekshirib oling.',
    };
  }
  return {
    title: 'Xayrli kech! こんばんは 🌙',
    subtitle: 'Bat-signal yondi — kechki mashq bilan xotirani mustahkamlang.',
  };
}
