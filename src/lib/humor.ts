const NIGHT_KNIGHT_QUOTES: { quote: string; tag: string }[] = [
  {
    quote: 'Kechasi sokinlikda mustahkamlangan xotira tongda aniq natija beradi.',
    tag: 'Night Knight • Fokus',
  },
  {
    quote: 'Avval ma’no va tabiiy gapda tushuning, so‘ng ikki tomonlama test bilan muhrlang.',
    tag: 'Uzoq muddatli xotira',
  },
  {
    quote: 'Intizom — har kuni bitta qadam oldinda bo‘lish san’ati.',
    tag: 'Night Knight',
  },
  {
    quote: 'Yapon tilini kontekst va tabiiy gaplar bilan yodlash xotirani 3 baravar kuchaytiradi.',
    tag: 'Amaliyot',
  },
];

const SESSION_COMPLETE_MESSAGES = [
  'Tanlangan bo‘limdagi barcha mashqlar muvaffaqiyatli yakunlandi.',
  'Bugungi sessiya tugadi — xotira uzoq muddatli saqlashga o‘tkazildi.',
  'Ajoyib intizom! Navbatdagi bosqichga o‘tishingiz mumkin.',
];

export function getNightKnightQuote(): { quote: string; tag: string } {
  const dayIndex = new Date().getDate() % NIGHT_KNIGHT_QUOTES.length;
  return NIGHT_KNIGHT_QUOTES[dayIndex];
}

export function getSessionCompleteMessage(): string {
  return SESSION_COMPLETE_MESSAGES[
    Math.floor(Math.random() * SESSION_COMPLETE_MESSAGES.length)
  ];
}

export function getTimeGreeting(): { title: string; subtitle: string } {
  const hour = new Date().getHours();
  if (hour >= 0 && hour < 5) {
    return {
      title: 'Tungi diqqat vaqti',
      subtitle: 'Sokin tunda yangi kanji va so‘zlarni xotiraga muhrlang.',
    };
  }
  if (hour < 12) {
    return {
      title: 'Xayrli tong — おはよう',
      subtitle: 'Kunning ilk daqiqalarida bir nechta so‘zni o‘rganib oling.',
    };
  }
  if (hour < 18) {
    return {
      title: 'Xayrli kun — こんにちは',
      subtitle: 'Qisqa tanaffusda o‘rganish yoki test bosqichini davom ettiring.',
    };
  }
  return {
    title: 'Xayrli kech — こんばんは',
    subtitle: 'Tungi mashg‘ulot bilan uzoq muddatli xotirangizni mustahkamlang.',
  };
}
