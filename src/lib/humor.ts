const ZEN_QUOTES: { quote: string; ja: string; tag: string }[] = [
  {
    quote: 'Bambuk ham bir kunda o‘smaydi — har kuni bitta qadam yetarli.',
    ja: '千里の道も一歩から',
    tag: 'Zen hikmati',
  },
  {
    quote: 'Shoshilmasdan, sokin diqqat bilan yodlangan kanji xotirada ildiz otadi.',
    ja: '急がば回れ',
    tag: 'Sokin bog‘',
  },
  {
    quote: 'Xato qilish — yodlashning tabiiy qismi. Muhimi ertaga yana qaytish.',
    ja: '七転び八起き',
    tag: 'Sabr va intizom',
  },
  {
    quote: 'So‘zni tabiiy gap va ovoz bilan eshitsangiz, xotira uch baravar mustahkam bo‘ladi.',
    ja: '継続は力なり',
    tag: 'Amaliyot',
  },
];

const SESSION_COMPLETE_MESSAGES = [
  'Ajoyib sokin diqqat! Ushbu bosqichdagi so‘zlar xotirangizga muhrlandi.',
  'Bog‘ingizda yana bir nihol ko‘kardi — navbatdagi bosqichga tayyorsiz.',
  'Sokin qadamlar katta natijaga olib boradi. Davom eting!',
];

export function getZenQuote(): { quote: string; ja: string; tag: string } {
  const dayIndex = new Date().getDate() % ZEN_QUOTES.length;
  return ZEN_QUOTES[dayIndex];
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
      title: 'Tungi sokin bog‘',
      subtitle: 'Sokin tunda bir necha daqiqa diqqat jamlab, yangi kanjilarni o‘rganing.',
    };
  }
  if (hour < 12) {
    return {
      title: 'Xayrli tong — おはよう',
      subtitle: 'Kunning ilk nafasida bog‘ingizdagi navbatdagi bosqichni yakunlang.',
    };
  }
  if (hour < 18) {
    return {
      title: 'Xayrli kun — こんにちは',
      subtitle: 'Qisqa tanaffusda 5 daqiqalik Zen mashg‘ulot bilan bilimingizni yangilang.',
    };
  }
  return {
    title: 'Xayrli kech — こんばんは',
    subtitle: 'Kechki xotirjamlikda bugungi so‘zlarni mustahkamlab qo‘ying.',
  };
}
