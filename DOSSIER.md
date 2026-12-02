# DOSSIER v3 — Token Launch Radar (re-test Hermes gagal, build dari bukti)

Ditulis: 2026-12-02. Status: **BUILD SELESAI — terverifikasi, menunggu submit sebagai versi baru atas v2.**

v2 (`01a2301b`, repo `go1933/token-radar-01-entry-v2`) rank #917 / prize #905 (judge 94,1967%). v3 ini dibangun dari pengujian langsung 6 repo top + konsultasi Hermes GPT Sol + uji ulang offline semua rekomendasi Hermes — yang model dan Watch-nya GAGAL diuji ulang, jadi model dan verdict v2 dipertahankan. Yang berubah: presentasi bukti di cover, detail ekonomi, dan planner minimal.

## Angka utama (terverifikasi)

- Board: **192 baris** (40 watchlist + 134 early + 18 shared), **192/192 identik dengan v2**, total implied **$723.051.683**, total launch **$1.638.999.263**.
- Value model: OLS [size, chains], train n=85 traded tokens. LOO **×2,84**, walk-forward **×2,03** (WF-B ×3,90).
- Token odds: ridge λ=10, n=376 dated peers. Brier **0,2082** (10-fold), walk 0,2242, called-right **69%**.
- Verdict (T-bill dihitung): **6 FARM / 5 THIN / 181 SKIP**. FARM: Boros 37,8/h, Katana DEX 35,4/h, Vesu 27,4/h, Temple 26,4/h, GoonFi 26,1/h, Nucleus 26,1/h.
- Ledger: 192 ranked + 128 token trades + 288 token on record + 43 bridge + 43 liquid staking + 42 exchange custody + 11 versioned listing + 5 wrapped or staked + 6 kin of a token = **758**. Tidak ada protokol yang hilang.
- Ukuran: dashboard text **58.946 B** (cap 65.536), dossier **869.961 B** (cap 1,5 MiB). Screenshot 4 (board, detail, filtered, planner), masing-masing ≤ 512 KiB.

## Yang berubah vs v2

1. **Cover evidence.** Ladder value + odds (5 baris) di cover sebagai proof strip, dengan caption satu baris. Di v2 ladder ada di bawah board; screenshot 1 hanya menampilkan kartu KPI.
2. **Empat lanes + ledger 758 di cover.** Watchlist 40 / Early 134 / Shared 18 / Set aside 150, masing-masing dengan baris teratasnya; ledger lengkap + self-check hijau di bawahnya.
3. **Detail ekonomi, urutan tegas.** "How the figure is made" (faktor demi faktor, dihitung live dari fit yang sama), net waterfall (slice − tiap biaya − T-bill forgone = net), matriks sensitivitas "Net by drop share × deposit" (3 share × 7 tiket, dari costPlan yang sama dengan board), benchmarks (T-bill, drop if launches, biaya tertutup, exit rule, horizon).
4. **Planner minimal (terisolasi).** Modal + jam/minggu masuk, rencana minggu demi minggu keluar — baris FARM terbaik net/jam dulu, satu per stem. Default $100.000 / 5 jam per minggu menempatkan 4 baris FARM dalam 2 minggu ($100k deployed, net $309 untuk 9,8 jam). Planner membaca board; tidak pernah mengubah verdict atau angka.
5. **Panel "What changed vs v2"** di bawah board.

## Yang TIDAK berubah (carry-forward)

- Model nilai, model odds, verdict, dan semua 192 angka board identik dengan v2. Uji ulang offline (test/HERMES-RETTEST-REPORT.md) membuktikan setiap alternatif lebih buruk atau tidak berubah: n=128 gagal (LOO 1,18×, WF-A 1,43×), growth-rank tidak berubah, Theil-Sen/ensemble gagal, efek kategori gagal, Watch opsi B 0 Watch, opsi C menyesatkan.
- Aturan farm: FARM di $25/jam, THIN bila net > 0 di $10.000, sisanya SKIP. Ticket ladder [250, 500, 1000, 2500, 5000, 10000, 25000], cap 1% TVL.

## Verifikasi

- `node main.ts` membangun out1 tanpa error; implied alarm cocok dengan v2 di ketiga angka.
- `work/validate.mjs`: ALL CHECKS PASSED. `work/refit.mjs`: ALL PASSED — self-check 192/192, proof strip 5 baris, 4 lanes, ledger 758, panel what-changed, farm-now 6 baris FARM, detail lengkap, planner menempatkan baris, 0 console errors.
- Screenshot diperiksa MATA (keempatnya): tidak ada teks terpotong, tidak ada tumpang tindih, angka konsisten.
- Determinisme: dua run penuh byte-identik (`diff -r` bersih).
