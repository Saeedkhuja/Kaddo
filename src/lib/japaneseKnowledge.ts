export interface JapaneseProverb {
  kanji: string;
  reading: string;
  literalUz: string;
  meaningUz: string;
  uzbekEquivalent?: string;
}

export interface JapanUsefulFact {
  id: string;
  category: 'Til siri' | 'Madaniyat' | 'Kundalik hayot' | 'Kanji';
  titleUz: string;
  japaneseTerm?: string;
  bodyUz: string;
}

export const REAL_JAPANESE_PROVERBS: JapaneseProverb[] = [
  {
    kanji: '七転び八起き',
    reading: 'ななころびやおき',
    literalUz: 'Yetti marta yiqil, sakkiz marta tur',
    meaningUz:
      'Qancha mag‘lubiyat yoki qiyinchilikka uchramang, hech qachon taslim bo‘lmay yana o‘rningizdan turing.',
    uzbekEquivalent: 'Yiqilgan polvon kurashga to‘ymas',
  },
  {
    kanji: '継続は力なり',
    reading: 'けいぞくはちからなり',
    literalUz: 'Davomiylik — kuchdir',
    meaningUz:
      'Katta natijaga bir kunda emas, har kuni kichik bo‘lsa ham to‘xtamasdan davom etish orqali erishiladi.',
    uzbekEquivalent: 'Tomchi toshni teshar',
  },
  {
    kanji: '石の上にも三年',
    reading: 'いしのうえにもさんねん',
    literalUz: 'Tosh ustida ham uch yil',
    meaningUz:
      'Sovuq tosh ustida uch yil sabr bilan o‘tirsangiz, u ham isiydi — sabr va matonat oxir-oqibat meva beradi.',
    uzbekEquivalent: 'Sabr tagi — sariq oltin',
  },
  {
    kanji: '猿も木から落ちる',
    reading: 'さるもきからおちる',
    literalUz: 'Maymun ham daraxtdan tushadi',
    meaningUz:
      'Eng tajribali usta ham ba’zida xato qilishi mumkin — xato qilishdan qo‘rqmaslik kerak.',
    uzbekEquivalent: 'Ot ham to‘rt oyog‘i bilan qoqiladi',
  },
  {
    kanji: '一期一会',
    reading: 'いちごいちえ',
    literalUz: 'Bir umr, bir uchrashuv',
    meaningUz:
      'Hayotdagi har bir uchrashuv va lahza qaytarilmasdir — uni qadrlab, chin dildan munosabatda bo‘ling.',
  },
  {
    kanji: '百聞は一見に如かず',
    reading: 'ひゃくぶんはいっけんにしかず',
    literalUz: 'Yuz marta eshitgandan bir marta ko‘rgan afzal',
    meaningUz:
      'Birovning gapidan yuz marta eshitgandan ko‘ra, o‘z ko‘zingiz bilan bir marta ko‘rganingiz ishonchliroq.',
    uzbekEquivalent: 'Ming marta eshitgandan bir marta ko‘rgan yaxshi',
  },
  {
    kanji: '虎穴に入らずんば虎子を得ず',
    reading: 'こけつにいらずんばこじをえず',
    literalUz: 'Yo‘lbars iniga kirmasdan yo‘lbars bolasini ololmaysan',
    meaningUz:
      'Katta muvaffaqiyatga erishish uchun ma’lum tavakkal va qiyinchiliklarga kirishish kerak.',
    uzbekEquivalent: 'Mehnatsiz rohat bo‘lmas',
  },
  {
    kanji: '雨降って地固まる',
    reading: 'あめふってじかたまる',
    literalUz: 'Yomg‘ir yog‘ib yer qattiqlashadi',
    meaningUz:
      'Qiyinchilik yoki kelishmovchilikdan keyin munosabatlar va vaziyat avvalgidan ham mustahkamroq bo‘ladi.',
  },
  {
    kanji: '急がば回れ',
    reading: 'いそがばまわれ',
    literalUz: 'Shoshsang — aylanib o‘t',
    meaningUz:
      'Shoshilinchda xatarli qisqa yo‘lga kirgandan ko‘ra, biroz uzunroq bo‘lsa ham ishonchli yo‘ldan borgan tezroq natija beradi.',
    uzbekEquivalent: 'Shoshgan qiz erga yolchimas / Asta yurgan uzoqqa borar',
  },
  {
    kanji: '失敗は成功のもと',
    reading: 'しっぱいはせいこうのもと',
    literalUz: 'Xato — muvaffaqiyatning asosi',
    meaningUz:
      'Har bir xatodan xulosa chiqarsangiz, u sizni kelajakdagi muvaffaqiyatga yaqinlashtiradi.',
  },
  {
    kanji: '二兎を追う者は一兎をも得ず',
    reading: 'にとをおうものはいっとをもえず',
    literalUz: 'Ikki quyonni quvgan birortasini ham tutolmaydi',
    meaningUz:
      'Bir vaqtning o‘zida ikki xil ishga chalg‘isangiz, ikkalasida ham natija chiqmay qoladi.',
    uzbekEquivalent: 'Ikki kemaning boshini tutgan g‘arq bo‘lar',
  },
  {
    kanji: '塵も積もれば山となる',
    reading: 'ちりもつもればやまとなる',
    literalUz: 'Chang ham yig‘ilsa tog‘ bo‘ladi',
    meaningUz:
      'Arzimagan ko‘ringan kichik harakatlar (masalan, kuniga 5 ta so‘z) yig‘ilib katta bilimga aylanadi.',
    uzbekEquivalent: 'Toma-toma ko‘l bo‘lur',
  },
  {
    kanji: '井の中の蛙大海を知らず',
    reading: 'いのなかのかわずたいかいをしらず',
    literalUz: 'Quduq ichidagi qurbaqa katta dengizni bilmaydi',
    meaningUz:
      'Faqat o‘z kichik muhiti bilan cheklangan odam dunyo qanchalik kengligini tasavvur qila olmaydi.',
  },
  {
    kanji: '十人十色',
    reading: 'じゅうにんといろ',
    literalUz: 'O‘n kishi — o‘n xil rang',
    meaningUz:
      'Har bir insonning didi, fikri va dunyoqarashi o‘ziga xos turlicha bo‘ladi.',
    uzbekEquivalent: 'Besh barmoq barobar emas',
  },
  {
    kanji: '郷に入っては郷に従え',
    reading: 'ごうにいってはごうにしたがえ',
    literalUz: 'Qishloqqa kirsang — qishloqqa ergash',
    meaningUz:
      'Boshqa yurtga yoki yangi jamoaga borganingda ularning qoidalari va urf-odatlarini hurmat qil.',
  },
  {
    kanji: '笑う門には福来る',
    reading: 'わらうかどにはふくきたる',
    literalUz: 'Kulgan eshikka baxt keladi',
    meaningUz:
      'Ochiq chehra, tabassum va ijobiy muhit bor xonadonga doimo baraka va omad kiradi.',
  },
];

export const REAL_JAPAN_FACTS: JapanUsefulFact[] = [
  {
    id: 'pitch-accent',
    category: 'Til siri',
    titleUz: 'Yapon tilida urg‘u emas, ohang balandligi (Pitch Accent) hal qiladi',
    japaneseTerm: '橋 (はし ↓) vs 箸 (は↓し)',
    bodyUz:
      'Yapon tilida so‘zlar bir xil o‘qilsa ham, ovozning ko‘tarilib-tushishiga qarab ma’no o‘zgaradi: pastdan-yuqoriga «hashi» — ko‘prik (橋), yuqoridan-pastga «hashi» — ovqatlanish tayoqchasi (箸), «ame» esa yomg‘ir (雨) yoki konfet (飴) bo‘ladi.',
  },
  {
    id: 'onyomi-kunyomi',
    category: 'Kanji',
    titleUz: 'On’yomi va Kun’yomi o‘qilishini qanday ajratish mumkin?',
    japaneseTerm: '音読み vs 訓読み',
    bodyUz:
      'Odatda 2 yoki undan ortiq Kanji yonma-yon kelsa (masalan: 大学 だいがく, 会社 かいしゃ) — xitoycha kelib chiqishli On’yomi ishlatiladi. Bitta Kanji yolg‘iz tursa yoki oxirida hiragana (okurigana) kelsa (masalan: 山 やま, 食べる たべる) — asl yaponcha Kun’yomi o‘qiladi.',
  },
  {
    id: 'radicals-secret',
    category: 'Kanji',
    titleUz: 'Kanji chap tomonidagi «radikal» (Bushu) so‘z ma’nosini aytib turadi',
    japaneseTerm: '氵(suv) • 亻(odam) • 訁(so‘z) • 忄(yurak)',
    bodyUz:
      'Masalan, chap tomonida 3 tomchi suv (氵 — sanzui) bo‘lgan Kanjilarning deyarli barchasi suyuqlikka bog‘liq: 海 (dengiz), 池 (hovuz), 泳ぐ (suzmoq), 洗う (yuvmoq), 酒 (ichimlik). Radikallarni tanish notanish Kanjini ham taxmin qilishga yordam beradi.',
  },
  {
    id: 'trains-etiquette',
    category: 'Kundalik hayot',
    titleUz: 'Yaponiya poyezdlarida telefonda gaplashish odobdan emas',
    japaneseTerm: 'マナーモード (Manā mōdo)',
    bodyUz:
      'Tokio va boshqa shahar metro/poyezdlarida odamlar telefonini ovozsiz «Manner Mode» ga qo‘yadi va qo‘ng‘iroqlarga javob bermaydi. Shuningdek, poyezdga chiqishdan oldin eshikning ikki chetida navbatda turib, ichkaridagilar tushib olishini kutish qat’iy qoida.',
  },
  {
    id: 'no-tipping',
    category: 'Madaniyat',
    titleUz: 'Yaponiyada choy puli (Tip) berilmaydi',
    japaneseTerm: 'おもてなし (Omotenashi)',
    bodyUz:
      'Restoran, taksi yoki mehmonxonada choy puli qoldirsangiz, ofitsiant orqangizdan yugurib chiqib pulni «unutib qoldirdingiz» deb qaytarib berishi mumkin. Yapon mehmondo‘stligi (Omotenashi) bo‘yicha a’lo xizmat qo‘shimcha haqsiz ko‘rsatilishi shart.',
  },
  {
    id: 'aizuchi',
    category: 'Til siri',
    titleUz: 'Suhbatda «Aizuchi» ishlatish yaponchalik tabiiylik beradi',
    japaneseTerm: 'そうですね • なるほど • へえ',
    bodyUz:
      'Yaponlar suhbatdoshi gapirayotganda jim turmaydi — diqqat bilan tinglayotganini bildirish uchun «Sō desu ne» (ha, shunday), «Naruhodo» (tushunarli) yoki «Hontō desu ka?» (rostanmi?) kabi qisqa tasdiqlar (Aizuchi) qo‘shib turadi.',
  },
  {
    id: 'wasei-eigo',
    category: 'Til siri',
    titleUz: 'Katakana so‘zlarining hammasi ham ingliz tilidagi ma’noni bermaydi',
    japaneseTerm: 'アルバイト • マンション • パソコン',
    bodyUz:
      'Yaponiyada «Wasei-eigo» (yaponlashtirilgan chet so‘zlari) juda ko‘p: «Arubaito» (nemischa Arbeit) — talabalar/yarim kunlik ish; «Manshon» (Mansion) — ko‘p qavatli oddiy kvartira; «Konsento» (Consent) — elektr rozetkasi!',
  },
  {
    id: 'konbini',
    category: 'Kundalik hayot',
    titleUz: 'Konbini (24/7 do‘konlar) — Yaponiya hayotining yuragi',
    japaneseTerm: 'コンビニ (7-Eleven, Lawson, FamilyMart)',
    bodyUz:
      'Yaponiyada 55 mingdan ortiq konbini bor. U yerda nafaqat yangi onigiri, bento va issiq qahva olish, balki kommunal to‘lovlarni to‘lash, hujjat chop etish, pochta jo‘natish va bankomatdan pul yechish mumkin.',
  },
  {
    id: 'ic-cards',
    category: 'Kundalik hayot',
    titleUz: 'Suica / PASMO kartalari faqat metro uchun emas',
    japaneseTerm: '交通系ICカード',
    bodyUz:
      'Tokiodagi Suica yoki PASMO transport kartalarini telefoningizga (Apple/Google Wallet) ham qo‘shish mumkin. Ular bilan metro va avtobusdan tashqari do‘konlarda, vending avtomatlarida va kafelar kassasida soniyada to‘lov qilinadi.',
  },
  {
    id: 'shoes-genkan',
    category: 'Madaniyat',
    titleUz: 'Genkan — uy ostonasida oyoq kiyim yechish qoidasi',
    japaneseTerm: '玄関 (げんかん)',
    bodyUz:
      'Yapon uylari, an’anaviy mehmonxonalar (ryokan), maktablar va ba’zi klinikalarda kirish qismi (Genkan) pol sathidan pastroq bo‘ladi. Oyoq kiyim aynan o‘sha yerda yechilib, uchlari eshikka qaratib tartib bilan qo‘yiladi va shippak kiyiladi.',
  },
  {
    id: 'meal-phrases',
    category: 'Madaniyat',
    titleUz: 'Ovqatdan oldin va keyin aytiladigan ikkita muhim ibora',
    japaneseTerm: 'いただきます • ごちそうさまでした',
    bodyUz:
      'Ovqatlanishdan oldin qo‘llarni birlashtirib «Itadakimasu» (kamtarlik bilan qabul qilaman — taom va uni tayyorlaganlarga minnatdorlik), tugatgandan keyin esa «Gochisōsama deshita» (mazali ziyofat uchun rahmat) deyiladi.',
  },
  {
    id: 'omikuji',
    category: 'Madaniyat',
    titleUz: 'Ibadatxonalardagi Omikuji — omad qog‘ozi an’anasi',
    japaneseTerm: 'おみくじ (大吉 • 吉 • 凶)',
    bodyUz:
      'Yapon ibodatxonalarida (Jinja/Otera) kichik pul tashlab, kelajak omadini ko‘rsatuvchi qog‘ozcha — Omikuji tortiladi. Agar «Daikichi» (katta omad) chiqsa o‘zingizda saqlaysiz; agar «Kyō» (omadsiz) chiqsa, yomonlik u yerda qolishi uchun maxsus ipga bog‘lab ketiladi.',
  },
];
