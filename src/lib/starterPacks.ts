import { Card } from '../types';
import { createUuid, encodeExamplesToStorage } from './storage';

export interface StarterPackItem {
  kanji: string;
  reading: string;
  meaning: string;
  mnemonic: string;
  note: string;
  exampleJa: string;
  exampleReading: string;
  exampleUz: string;
}

export interface StarterPack {
  id: string;
  title: string;
  deckName: string;
  subtitle: string;
  badgeKanji: string;
  items: StarterPackItem[];
}

export const STARTER_PACKS: StarterPack[] = [
  {
    id: 'n5-nature',
    title: 'Tabiat va Unsurlar (JLPT N5)',
    deckName: 'N5 Tabiat',
    subtitle: 'Eng muhim 8 ta boshlang‘ich kanji — tog‘, daryo, daraxt, olov, suv, oy, quyosh va inson.',
    badgeKanji: '山',
    items: [
      {
        kanji: '山',
        reading: 'やま',
        meaning: 'tog‘',
        mnemonic: 'O‘rtadagi baland chiziq asosiy cho‘qqini, yonidagi ikki chiziq esa kichik tepaliklarni bildiradi.',
        note: 'Ot. Joy nomlarida ko‘pincha さん (Fujisan) tarzida o‘qiladi.',
        exampleJa: '週末に友達と高い山に登りました。',
        exampleReading: 'しゅうまつにともだちとたかいやまにのぼりました。',
        exampleUz: 'Dam olish kuni do‘stim bilan baland tog‘ga chiqdim.',
      },
      {
        kanji: '川',
        reading: 'かわ',
        meaning: 'daryo',
        mnemonic: 'Oqayotgan uchta suv oqimi chizig‘i daryoni tasvirlaydi.',
        note: 'Ot. Murakkab so‘zlarda がわ (rendaku) bo‘lib o‘zgarishi mumkin.',
        exampleJa: '家の近くの川で子どもたちが遊んでいます。',
        exampleReading: 'いえのちかくのかわでこどもたちがあそんでいます。',
        exampleUz: 'Uy yaqinidagi daryo bo‘yida bolalar o‘ynashmoqda.',
      },
      {
        kanji: '木',
        reading: 'き',
        meaning: 'daraxt, yog‘och',
        mnemonic: 'Tana, ildizlar va shoxlarning sodda tasviri.',
        note: 'Ot. Hafta kunida 木曜日 (payshanba) shaklida ham ishlatiladi.',
        exampleJa: '公園の大きな木の下で少し休みましょう。',
        exampleReading: 'こうえんのおおきなきのしたですこしやすみましょう。',
        exampleUz: 'Bog‘dagi katta daraxt ostida biroz dam olaylik.',
      },
      {
        kanji: '火',
        reading: 'ひ',
        meaning: 'olov, alanga',
        mnemonic: 'O‘rtadagi alanga va uchib chiqayotgan uchqunlarni eslatadi.',
        note: 'Ot. 火曜日 (seshanba) va 花火 (mushakbozlik) so‘zlarida uchraydi.',
        exampleJa: '料理が終わったら必ず火を消してください。',
        exampleReading: 'りょうりがおわったらかならずひをけしてください。',
        exampleUz: 'Ovqat pishirib bo‘lgach, albatta olovni o‘chiring.',
      },
      {
        kanji: '水',
        reading: 'みず',
        meaning: 'suv',
        mnemonic: 'Markaziy oqim va unga qo‘shilayotgan suv tomchilarining shakli.',
        note: 'Ot. 水曜日 (chorshanba) va 水泳 (suzish) da すい o‘qilishiga ega.',
        exampleJa: '朝起きたらまずコップ一杯の水を飲みます。',
        exampleReading: 'あさおきたらまずこっぷいっぱいのみずをのみます。',
        exampleUz: 'Ertalab uyg‘ongach, avval bir stakan suv ichaman.',
      },
      {
        kanji: '月',
        reading: 'つき',
        meaning: 'oy, oy (vaqt)',
        mnemonic: 'Yarim oy (hilol) shaklining tik chizilgan ko‘rinishi.',
        note: 'Ot. Oylar nomida がつ (masalan 一月 — yanvar) bo‘lib o‘qiladi.',
        exampleJa: '今夜は空が晴れて月がとてもきれいです。',
        exampleReading: 'こんやはそらがはれてつきがとてもきれいです。',
        exampleUz: 'Bugun kechqurun osmon ochiq va oy juda chiroyli.',
      },
      {
        kanji: '日',
        reading: 'ひ',
        meaning: 'quyosh, kun',
        mnemonic: 'Quyosh diski va uning markazidagi yorug‘lik nuqtasidan kelib chiqqan.',
        note: 'Ot. 日本 (Yaponiya) va 今日 (bugun) kabi juda ko‘p so‘zlarda asosiy kanji.',
        exampleJa: '今日は天気が良くて気持ちがいい日ですね。',
        exampleReading: 'きょうはてんきがよくてきもちがいいひですね。',
        exampleUz: 'Bugun havo yaxshi, juda yoqimli kun ekansiz-a.',
      },
      {
        kanji: '人',
        reading: 'ひと',
        meaning: 'odam, inson',
        mnemonic: 'Ikki oyoqda yurib ketayotgan inson qiyofasi.',
        note: 'Ot. Millat nomlarida じん (日本人 — yaponiyalik) tarzida o‘qiladi.',
        exampleJa: 'あの親切な人は私の日本語の先生です。',
        exampleReading: 'あのしんせつなひとはわたしのにほんごのせんせいです。',
        exampleUz: 'Anavi mehribon inson mening yapon tili o‘qituvchim.',
      },
    ],
  },
  {
    id: 'n5-daily',
    title: 'Kundalik Hayot & Fe’llar',
    deckName: 'Kundalik Asoslar',
    subtitle: 'Kundalik suhbatda har kuni uchraydigan 8 ta jonli so‘z va fe’l.',
    badgeKanji: '日',
    items: [
      {
        kanji: '今日',
        reading: 'きょう',
        meaning: 'bugun',
        mnemonic: '今 (hozirgi) + 日 (kun) = hozirgi kun, ya’ni bugun.',
        note: 'Vaqt oti. Maxsus jukujikun o‘qilishga ega: きょう (❌ こんにち emas).',
        exampleJa: '今日は図書館で新しい本を読みます。',
        exampleReading: 'きょうはとしょかんであたらしいほんをよみます。',
        exampleUz: 'Bugun kutubxonada yangi kitob o‘qiyman.',
      },
      {
        kanji: '明日',
        reading: 'あした',
        meaning: 'ertaga',
        mnemonic: '明 (yorug‘) + 日 (kun) = ertangi yorug‘ kun.',
        note: 'Vaqt oti. Rasmiyroq suhbatda あす (asu) deb ham aytiladi.',
        exampleJa: '明日の朝七時に駅で会いましょう。',
        exampleReading: 'あしたのあさしちじにえきであいましょう。',
        exampleUz: 'Ertaga ertalab soat yettida bekatda ko‘rishaylik.',
      },
      {
        kanji: '友達',
        reading: 'ともだち',
        meaning: 'do‘st, o‘rtoq',
        mnemonic: '友 (do‘stlik qo‘llari) + 達 (ko‘plik/yetishish) = sodiq do‘st.',
        note: 'Ot. Kundalik muloqotda eng keng qo‘llaniladigan «do‘st» so‘zi.',
        exampleJa: '大学でたくさんの新しい友達ができました。',
        exampleReading: 'だいがくでたくさんのあたらしいともだちができました。',
        exampleUz: 'Universitetda ko‘plab yangi do‘stlar orttirdim.',
      },
      {
        kanji: '食べる',
        reading: 'たべる',
        meaning: 'yemoq, ovqatlanmoq',
        mnemonic: '食 (taom/yegulik) + べる = taom tanovul qilish.',
        note: 'Ichidan (2-guruh) fe’l. Xushmuomala shakli: 食べます.',
        exampleJa: '昼休みに食堂で温かいラーメンを食べました。',
        exampleReading: 'ひるやすみにしょくどうであたたかいらーめんをたべました。',
        exampleUz: 'Tushlik tanaffusida oshxonada issiq ramen yedim.',
      },
      {
        kanji: '飲む',
        reading: 'のむ',
        meaning: 'ichmoq',
        mnemonic: '食 (og‘iz/yegulik) yonida 欠 (og‘iz ochib yutish) — ichimlik ichish.',
        note: 'Godan (1-guruh) fe’l. Dori ichish (薬を飲む) da ham ishlatiladi.',
        exampleJa: '仕事の後で冷たいお茶を飲むのが好きです。',
        exampleReading: 'しごとのあとでつめたいおちゃをのむのがすきです。',
        exampleUz: 'Ishdan keyin salqin choy ichishni yoqtiraman.',
      },
      {
        kanji: '行く',
        reading: 'いく',
        meaning: 'bormoq, ketmoq',
        mnemonic: 'Chorrahada oldinga qadam tashlayotgan yo‘l belgisi.',
        note: 'Godan fe’l, lekin て-shakli istisno: 行って (itte).',
        exampleJa: '来年の春に京都へ旅行に行く予定です。',
        exampleReading: 'らいねんのはるにきょうとへりょこうにいくよていです。',
        exampleUz: 'Kelasi bahorda Kiotoga sayohatga borishni rejalashtiryapman.',
      },
      {
        kanji: '見る',
        reading: 'みる',
        meaning: 'ko‘rmoq, tomosha qilmoq',
        mnemonic: '目 (ko‘z) ostida ikki oyoq — diqqat bilan tikilib ko‘rish.',
        note: 'Ichidan (2-guruh) fe’l. Kino yoki manzara tomosha qilishda ishlatiladi.',
        exampleJa: '夜に家族と一緒に映画を見るのが楽しみです。',
        exampleReading: 'よるにかぞくといっしょにえいがをみるのがたのしみです。',
        exampleUz: 'Kechqurun oilam bilan kino tomosha qilishni intiqlik bilan kutaman.',
      },
      {
        kanji: '勉強',
        reading: 'べんきょう',
        meaning: 'o‘qish, dars qilish',
        mnemonic: '勉 (tirishqoqlik) + 強 (kuch) = kuch bilan tirishib ilm olish.',
        note: 'する-fe’l (勉強する = o‘rganmoq, dars qilmoq).',
        exampleJa: '毎日少しずつ日本語を勉強しています。',
        exampleReading: 'まいにちすこしずつにほんごをべんきょうしています。',
        exampleUz: 'Har kuni oz-ozdan yapon tilini o‘rganmoqdaman.',
      },
    ],
  },
];

export function instantiateStarterPack(pack: StarterPack): Card[] {
  const baseTime = Date.now();
  return pack.items.map((item, idx) => {
    // Stagger createdAt slightly by 1s so order is preserved chronologically
    const createdIso = new Date(baseTime + idx * 1000).toISOString();
    const examples = [
      {
        ja: item.exampleJa,
        reading: item.exampleReading,
        uz: item.exampleUz,
      },
    ];
    return {
      id: createUuid(),
      kanji: item.kanji,
      reading: item.reading,
      meaning: item.meaning,
      mnemonic: item.mnemonic,
      note: item.note,
      examples,
      compounds: encodeExamplesToStorage(examples),
      deck: pack.deckName,
      status: 'new',
      interval: 0,
      easeFactor: 2.5,
      repetitions: 0,
      lapses: 0,
      nextReview: createdIso,
      lastReviewed: null,
      createdAt: createdIso,
      updatedAt: createdIso,
    };
  });
}
