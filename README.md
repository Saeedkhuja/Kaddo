# BATKANJI — Tungi Kanji Akademiyasi (Kanji, Mini Hikoyalar & Gemini AI)

O‘zbek tilida so‘zlashuvchilar uchun **SM-2 takrorlash algoritmi**, **Kanji mnemonikasi**, **so‘zlar asosida 5–6 gapli mini hikoyalar/yangiliklar**, **Gemini AI** va **tabiiy erkak yapon ovozi** hamda **Google + Supabase** bulutli sinxronizatsiyasiga ega mobilga moslashgan veb-ilova.

## Asosiy imkoniyatlar
- **SM-2 Anki algoritmi:** Qayta (`< 1 daq`, shu sessiyada 2 ta kartadan keyin), Qiyin, Yaxshi, Oson.
- **Google orqali kirish + Supabase sinxronizatsiya:** Barcha kartalar, takrorlash tarixi, streak va Gemini API kalitingiz bulutda saqlanadi — istalgan telefon yoki kompyuterdan kirishingiz mumkin.
- **Tabiiy erkak yapon ovozi:** Gemini TTS (`Charon`, `Orus`, `Fenrir`) erkak ovozlari + IndexedDB audio keshlash + oflayn erkak ovozli Web Speech API zaxirasi.
- **Gemini AI karta yaratuvchi:** Ro‘yxatdan 5 tadan bo‘lib avtomatik yaratish yoki bitta so‘z uchun «AI to‘ldirsin».
- **Mobile-first & PWA:** Pastki navigatsiya, 3D karta aylanishi, swipe imo-ishoralari, Dark/Light rejim.

---

## Vercel + Supabase + Google OAuth sozlash qo‘llanmasi

### 1. Supabase loyihasini tayyorlash
1. [supabase.com](https://supabase.com) da yangi loyiha oching.
2. **SQL Editor** bo‘limiga kirib, [`supabase/schema.sql`](./supabase/schema.sql) faylidagi SQL kodni nusxalab **Run** qiling.
3. **Authentication → Providers → Google** bo‘limini yoqing (Google Cloud Console dan Client ID va Secret kiriting).
4. **Authentication → URL Configuration** da **Site URL** va **Redirect URLs** ga Vercel domeningizni (masalan `https://sizning-loyihangiz.vercel.app`) qo‘shing.

### 2. Git orqali Vercel’ga Deploy qilish
1. Loyihani GitHub / GitLab repozitoriyangizga push qiling.
2. [vercel.com](https://vercel.com) da **New Project** → repozitoriyani tanlang.
3. **Environment Variables** bo‘limiga quyidagilarni qo‘shing:
   - `VITE_SUPABASE_URL` — Supabase Project URL
   - `VITE_SUPABASE_ANON_KEY` — Supabase `anon` / `publishable` kaliti
4. **Deploy** tugmasini bosing — tayyor!
