# KotoZen (言禅) — Zen Skill-Path Yapon Tili & Kanji Akademiyasi

Sokin Zen Bog‘i estetikasida qurilgan, **Skill Path (bosqichma-bosqich darslar zanjiri)**, **XP va Kunlik Missiyalar**, **Combo va Yutuq nishonlari**, **2 tomonlama Test**, **SM-2 uzoq muddatli xotira**, **rasmiy `@google/genai` SDK** va **tezkor gibrid TTS** ga ega veb-ilova.

## Asosiy imkoniyatlar
- **Zen Skill Path:** Har bir bo‘lim (deck) 6 so‘zlik qulay bosqichlarga va sinov darvozalariga (Checkpoint) bo‘linadi. Tartibli yo‘l yoki Erkin kirish rejimini tanlash mumkin.
- **O‘yinlashtirilgan rivojlanish:** XP, 8 ta Zen daraja (*Shoshinsha* → *Sensei*), Combo seriyalar, 3 ta Kunlik missiya va 10 ta Yutuq nishoni.
- **O‘rganish va 2 tomonlama Sinov:**
  1. `Kanji → 4-variantli Viktorina / Ma’no` va `Ovozdan topish`
  2. `かな + Ma’no → Kanji yozish` (klaviatura va Zen Xattotlik chizish taxtasi)
- **Rasmiy Gemini AI (`@google/genai`):** `gemini-4-hydrogen` / `gemini-3.5-flash-lite` orqali tezkor JSON Schema lug‘at yaratish va mavjud kartalarni audit qilish.
- **Gibrid 0ms Yaponcha Ovoz:** Keshlangan Gemini 3.8 TTS (`gemini-3.8-flash-lite-tts` / `gemini-3.8-flash-tts`) + keshlanmagan bo‘lsa darhol qurilma ovozi bilan ijro va fonda oldindan yuklash.
- **100% Supabase Mosligi:** Mavjud `cards` va `user_settings` jadvallari bilan to‘liq bulutli sinxronizatsiya va Google hisobi.
