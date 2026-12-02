import { ReviewRating } from '../types';

const RATING_QUIPS: Record<ReviewRating, string[]> = {
  1: [
    'Xavotir olmang, samuray ham birinchi kunda qilichini tushirib qo‘ygan 🥷',
    'Miyaga "Ctrl+Z" ketdi — 2 ta kartadan keyin qayta ushlaymiz!',
    'Bu Kanji biroz qaysar ekan, hozir yana yuzma-yuz kelamiz 👀',
    'Yiqilgan polvon kurashga to‘ymas — yana bir urinamiz! 💪',
  ],
  2: [
    'Qiyin bo‘lsa ham taslim bo‘lmadingiz — mana bu xarakter! 🔥',
    'Sal o‘ylantirdi-a? Ertagacha miya pishirib qo‘yadi 🧠',
    'Yaponlar bunga "Ganbatte!" deydi, biz "Bos!" deymiz ⚡',
    'Yarim yo‘l bosildi, keyingi safar suvdek ketadi 🌊',
  ],
  3: [
    'Chotki! Xotira chiroyli ishlayapti ✨',
    'Ajoyib temp! Tokioga chipta olishga yaqinlashyapmiz ✈️',
    'To‘ppa-to‘g‘ri! Miyada yangi neyron ko‘prigi ochildi 🌉',
    'Barakalla, sensay ko‘rsa choy quyib berardi 🍵',
  ],
  4: [
    'Vay-bo‘, yaponiyaliklar ham sizdan so‘rab o‘rganadi hozir! 🚀',
    'Kanjini ko‘z yumib ham o‘qib tashlayapsiz-ku! 😎',
    'Tezlik — shinkansen darajasida! 🚄',
    'Osonmi? Demak darajangiz N1 ga qarab ketmoqda 👑',
  ],
};

const AI_LOADING_QUIPS = [
  'Yapon o‘qituvchingiz choy damlab, kartalarni yozyapti... 🍵',
  'Radikallar bitta-bitta hikoyaga aylantirilmoqda... 🧠',
  'Kanjilarning sirlari o‘zbekchaga tarjima qilinyapti... ✨',
  'Shoshmang, eng zo‘r mnemonika o‘ylab topilyapti... 🎌',
];

const SESSION_COMPLETE_QUIPS = [
  'Bugungi reja bajarildi! Endi bir piyola choy ichsangiz ham yarashadi 🍵',
  'Barcha navbatdagi kartalar yakson qilindi! Haqiqiy Kanji ninzyasi 🥷',
  'Aql chiniqdi, xotira charxlandi. Ertaga yana uchrashamiz! 🌸',
];

function pickRandom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

export function getRatingQuip(rating: ReviewRating): string {
  return pickRandom(RATING_QUIPS[rating]);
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
      title: 'Tungi ninja rejimi 🥷',
      subtitle: 'Hamma uxlaganda Kanji yodlayotganlar ertaga hammani hayratda qoldiradi.',
    };
  }
  if (hour < 12) {
    return {
      title: 'Xayrli tong! おはよう ☀️',
      subtitle: 'Ertalabki toza miya bilan 10 ta Kanji — kunning eng zo‘r starti.',
    };
  }
  if (hour < 18) {
    return {
      title: 'Kuningiz xayrli o‘tsin! こんにちは ⚡',
      subtitle: 'Bir daqiqa tanaffus qilib, bir nechta so‘zni takrorlab oling.',
    };
  }
  return {
    title: 'Xayrli kech! こんばんは 🌙',
    subtitle: 'Uxlashdan oldin takrorlangan so‘zlar tushda ham esda qoladi.',
  };
}
