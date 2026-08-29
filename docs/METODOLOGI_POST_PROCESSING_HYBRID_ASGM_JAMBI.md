# 📄 Laporan Metodologi & Rekayasa Sistem: Framework Post-Processing Multi-Sumber untuk Klasifikasi Tambang Emas Ilegal (ASGM) Provinsi Jambi (2019–2025)

---

## Executive Summary (Ringkasan Eksekutif)

Dokumen ini merangkum seluruh temuan teknis, eksperimen visual, pertimbangan efisiensi komputasi, serta formulasi arsitektur final dalam rangka pembersihan dan validasi spasial klasifikasi Tambang Emas Tanpa Izin (*Artisanal and Small-scale Gold Mining* / ASGM) di seluruh wilayah Provinsi Jambi untuk periode temporal **2019, 2022, 2023, 2024, dan 2025**.

Pendekatan ini menggabungkan:
1. **Model Klasifikasi Piksel Baseline (Random Forest 45-Fitur)** yang dilatih pada tahun 2022.
2. **Dual Water Masking 10m** (JRC Permanent Water + ESA WorldCover Water 80).
3. **Multi-Source Hybrid LULC Filtering** (Google Dynamic World Crops/Grass + ESA WorldCover Built-up).
4. **Presisi Jaringan Jalan Raya OpenStreetMap (OSM) Jambi 2024** berbasis metrik spasial *Road Overlap Fraction*.

---

## 1. Latar Belakang & Pergeseran Strategi Teknis

### 1.1 Rencana Awal vs Kendala Kebijakan Baru GEE (Berlaku per 27 April 2026)
Pada rancangan awal penelitian, direncanakan pelatihan ulang model Random Forest baru dengan penambahan **6 fitur augmentasi** (seperti `NDTI` air keruh, `NDVI stdDev` kestabilan temporal vegetasi, `Elevation`, `Dist to River`) menjadi total **51 fitur**.

Namun, terdapat kendala infrastruktur komputasi mendasar dari Google Earth Engine (GEE):
* **Kebijakan Pembatasan Kuota Komputasi Non-Komersial (Resmi Berlaku 27 April 2026)**:
  * **Sistem Lama**: Bersifat *unlimited* bulanan dengan alokasi server paralel penuh (*multi-worker dynamic clusters*), sehingga klasifikasi provinsi selesai dalam 1–3 jam.
  * **Sistem Baru (Mulai 27 April 2026)**: Google memberlakukan batas kuota *Community Tier* maksimal **150 EECU-hours/bulan** per proyek.
* **Dampak Masuk ke *"Restricted Mode"***:
  * Klasifikasi 51-fitur dengan tekstur GLCM 7x7 pada citra Sentinel-2 seluas Provinsi Jambi (5,3 juta Ha) membutuhkan komputasi masif yang langsung menghabiskan kuota 150 EECU dalam 1–2 kali proses.
  * Begitu kuota habis, proyek otomatis terkunci dalam **Restricted Mode**: alokasi server paralel dipangkas ke kapasitas minimal (*throttling*) dan antrean dialihkan ke prioritas terendah (*lowest priority*).
  * Akibatnya, waktu pengerjaan per tahun membengkak drastis dari beberapa jam menjadi **14 hingga lebih dari 20 jam**, serta sering mengalami kegagalan sistem (*Computation Timed Out*).

### 1.2 Keputusan Strategis: Rekayasa Post-Processing di Level Vektor Poligon
Untuk mengatasi pembatasan kuota dan efisiensi waktu tanpa mengorbankan akurasi hasil akhir, strategi dialihkan:
* Memanfaatkan hasil raster klasifikasi **Model 45-Fitur** yang sudah berhasil diekstraksi ke GEE Asset.
* Merancang **Framework Post-Processing Multi-Sumber Berbasis Poligon Vektor** yang sangat efisien (< 1 EECU / hitungan detik di level analisis spasial), deterministik, dan bebas dari risiko *Restricted Mode* GEE.

---

## 2. Temuan Visual & Karakteristik False Positive (Model 45-Fitur)

Model Random Forest baseline dilatih menggunakan sampel data tahun **2022**. Berdasarkan observasi dan evaluasi visual secara langsung terhadap hasil prediksi raster mentah pada citra satelit (khususnya periode 2023 hingga 2025), ditemukan beberapa pola utama *False Positive* (deteksi salah):

* **Sawah Musiman**: Petak-petak persawahan yang sedang dalam masa bera (kering setelah panen) memiliki nilai vegetasi rendah sehingga kerap terdeteksi sebagai tambang.
* **Perkotaan / Pemukiman**: Terdapat sedikit kesalahan prediksi pada atap bangunan atau material area terbangun perkotaan.
* **Jalan Raya**: Ditemukan cukup banyak deteksi salah yang memanjang mengikuti jaringan jalan raya dan bahu jalan, terutama pada hasil prediksi tahun 2023 hingga 2025.
* **Alur Sungai & Badan Air**: Alur badan air sungai dan endapan pasir basah di tepi aliran sungai utama kerap ikut terklasifikasi sebagai area tambang.

---

## 3. Sumber Data Spasial & Formulasi Aturan Filter Multi-Sumber

Untuk menyaring noise di atas secara cerdas tanpa menghapus tambang asli, dilakukan evaluasi dan integrasi terhadap dataset multi-sumber:

### 3.1 Google Dynamic World (10m, Dinamis Per Tahun)
* **GEE Asset ID**: `GOOGLE/DYNAMICWORLD/V1` *(Resolusi 10m)*
* **Karakteristik**: Memetakan estimasi probabilitas tutupan lahan secara dinamis per tanggal/tahun berbasis model *deep learning* dari citra Sentinel-2.
* **⚠️ Catatan Disclaimer Metodologi**: Dataset Google Dynamic World merupakan hasil estimasi/prediksi algoritma tutupan lahan. Oleh karena itu, tingkat kebersihan penyaringan lahan sawah (`PALSU_SAWAH`) sangat bergantung pada performa dan akurasi prediksi model Google Dynamic World pada masing-masing tahun pengamatan.
* **✅ Kelas yang Digunakan:**
  * **Kelas 4 (Crops / Sawah - Oranye)**: Menyaring petak persawahan aktif yang kering pasca panen $\implies$ **`PALSU_SAWAH`**.
  * **Kelas 2 (Grass / Rumput - Hijau Muda)**: Menyaring semak belukar rendah dan padang rumput terbuka.
* **❌ Kelas yang Ditolak:**
  * **Kelas 7 (Bare Ground / Tanah - Krem)**: **Ditolak**. Tambang emas aluvial aslinya berupa pasir/tanah terbuka; jika difilter, tambang asli akan ikut terhapus.
  * **Kelas 6 (Built Area / Kota - Merah)**: **Ditolak**. Dynamic World kerap salah mendeteksi galian tambang berpasir kuarsa terang sebagai bangunan kota.

### 3.2 ESA WorldCover 2021 (10m, Statis)
* **GEE Asset ID**: `ESA/WorldCover/v200` *(Resolusi 10m)*
* **Karakteristik**: Berbasis fusi radar Sentinel-1 SAR dan optik Sentinel-2.
* **✅ Kelas yang Digunakan:**
  * **Kelas 50 (Built-up / Perkotaan)**: Sangat konservatif dan akurat memetakan area terbangun perkotaan tanpa salah membaca galian tambang di hutan $\implies$ **`PALSU_KOTA`**.
  * **Kelas 80 (Permanent Water Bodies)**: Batas perairan 10 meter yang tajam mengikuti tepi sungai.

### 3.3 JRC Global Surface Water (30m, Historis 1984–2021)
* **GEE Asset ID**: `JRC/GSW1_4/GlobalSurfaceWater` *(Resolusi 30m)*
* **Karakteristik**: Rekam jejak keberadaan air permukaan selama 38 tahun.
* **Integrasi Dual Water Mask (Tahap 03 Vektorisasi)**:
  $$\text{Mask Air Permanen} = (\text{JRC Occurrence} > 70\%) \lor (\text{ESA WorldCover} == 80)$$
  Kombinasi ini mengeliminasi alur badan air sungai dan endapan pasir basah secara permanen sebelum vektorisasi poligon.

### 3.4 Jaringan Jalan Raya OpenStreetMap (OSM) 2024 (Presisi Tinggi)
* **Sumber Data Eksternal**: OpenStreetMap (OSM) Contributors via Overpass API (Ekstraksi 2024, 50.683 segmen jalan Jambi).
* **GEE Asset Ingested**: `projects/asgm-506619/assets/Jambi_OSM_Roads_2024`
* **Logika Filter (*Road Overlap Fraction*)**: Poligon di dalam koridor jalan 25m yang memenuhi:
  $$\text{Road Overlap} > 25\% \quad \text{DAN} \quad \text{Dist to River} > 80\text{m} \implies \text{🟣 } \mathbf{PALSU\_JALAN}$$
  *(Memastikan jalan raya tersaring bersih tanpa menghapus tambang sungai yang terpotong jembatan).*

### 3.5 Topografi & Kelerengan Lereng DEM SRTM (NASA 30m) — *[Status: Optional / Commented Out]*
* **GEE Asset ID**: `USGS/SRTMGL1_003` *(Shuttle Radar Topography Mission DEM 30m)*
* **Kriteria Filter (Bisa Diaktifkan / Default: Non-Aktif)**:
  $$\text{Mean Slope} > 12.0^\circ \implies \text{🔴 } \mathbf{PALSU\_BUKIT}$$
* **Catatan Penting (*Commented Out / Toggle* `ENABLE_SLOPE_FILTER = false`)**:  
  *Modul filter lereng ini di-nonaktifkan secara default di kode script (`ENABLE_SLOPE_FILTER = false`) untuk mencegah hilangnya potensi tambang emas primer / urat kuarsa perbukitan (*hard-rock mining / lubang jarum*) yang mungkin beroperasi di lereng bukit.*

---

## 4. Arsitektur Alur Kerja Lengkap (End-to-End Pipeline)

```
[ RASTER KLASIFIKASI 45-FITUR (2019, 2022-2025) ]
                       │
                       ▼
         [ DUAL PERMANENT WATER MASKING ]
    (JRC Occurrence > 70%  OR  ESA WorldCover == 80)
                       │
                       ▼
          [ 03_raster_to_vector.js ]
   (Konversi ke Poligon + Ekstraksi Metrik Spasial)
                       │
                       ▼
     [ ASSET VEKTOR GEE: ASGM_Jambi_{TAHUN}_Vectors_WaterMask ]
                       │
                       ▼
        ┌─────────────────────────────────────────────────────────┐
        │     SMART MULTI-SOURCE HYBRID POST-PROCESSING           │
        │     (08_visualize_vector_flags.js & 04_export_clean.js) │
        └─────────────────────────────────────────────────────────┘
                               │
        ┌──────────────────────┴──────────────────────┐
        ▼                                             ▼
 [ Cek Jalan OSM 2024 ]                      [ Cek LULC ESA / DW ]
 - Overlap > 25%                             - ESA == 50 (Built-up)
 - Dist River > 80m                          - DW == 4 (Crops)
        │                                             │
        ▼                                             ▼
  🟣 PALSU_JALAN                               🏛️ PALSU_KOTA
                                               🟠 PALSU_SAWAH
                                │
                                ▼
         🟢 TAMBANG EMAS TANPA IZIN TERVERIFIKASI (TAMBANG_ASLI)
         (Lembah Sungai Batanghari & Anak-Anak Sungai Pedalaman)
```

---

## 5. Hasil Pembersihan False Positive & Dinamika Spasio-Temporal (2022–2025)

### 5.1 Rincian Eliminasi False Positive (Tanpa Filter Slope)
Penerapan framework multi-sumber berhasil memisahkan total **11.819,53 Hektar noise spektral** (~12,5% dari total deteksi mentah) dari 4 tahun pengamatan:

| Kategori Noise / Flag | 2022 (Ha) | 2023 (Ha) | 2024 (Ha) | 2025 (Ha) | Total (Ha) | Kontribusi (%) | Catatan Objek |
|:---|---:|---:|---:|---:|---:|---:|:---|
| 🟣 **Jalan Raya (OSM 2024)** | 1.184,28 | 1.902,06 | 1.926,39 | 1.178,40 | **6.191,13** | 52,38% | Koridor jalan & bahu jalan memanjang |
| 🟠 **Sawah Kering (Dynamic World)** | 1.096,99 | 1.891,92 | 1.506,27 | 940,50 | **5.435,68** | 45,99% | Lahan sawah bera pasca-panen |
| 🏛️ **Perkotaan (ESA Built-up 50)** | 46,84 | 58,92 | 57,64 | 29,32 | **192,72** | 1,63% | Material atap & kawasan pemukiman |
| **Total Noise Tereliminasi** | **2.328,11** | **3.852,90** | **3.490,30** | **2.148,22** | **11.819,53** | **100,00%** | Filter jalan & sawah dominan (98,37%) |

---

### 5.2 Dinamika Luas & Sebaran Klaster Tambang Bersih (2022–2025)

**Tabel 5.2.1. Distribusi Luas Tambang Bersih per Kategori Ukuran (Hektar)**
| Tahun | Small (0,5–10 Ha) | Medium (10–55 Ha) | Large (>55 Ha) | Total Luas Bersih (Ha) | Pertumbuhan YoY |
|:---:|---:|---:|---:|---:|:---:|
| **2022** | 8.130,14 | 3.265,18 | 4.419,57 | **15.814,89** | — |
| **2023** | 10.287,39 | 5.013,54 | 7.143,12 | **22.444,04** | +41,92% |
| **2024** | 11.751,33 | 5.516,30 | 7.478,37 | **24.746,00** | +10,26% (Puncak) |
| **2025** | 10.958,45 | 4.776,23 | 5.694,39 | **21.429,07** | -13,40% |

**Tabel 5.2.2. Distribusi Frekuensi Jumlah Klaster Tambang (Poligon)**
| Tahun | Small (0,5–10 Ha) | Medium (10–55 Ha) | Large (>55 Ha) | Total Klaster | Proporsi Small (%) |
|:---:|---:|---:|---:|---:|:---:|
| **2022** | 5.267 | 161 | 21 | **5.449** | 96,66% |
| **2023** | 6.296 | 248 | 29 | **6.573** | 95,79% |
| **2024** | 7.236 | 278 | 28 | **7.542** | 95,94% |
| **2025** | 6.712 | 237 | 29 | **6.978** | 96,19% |

*Catatan: Rata-rata ukuran klaster tambang berada pada rentang 2,90 hingga 3,41 Ha/klaster, menegaskan karakteristik spasial tambang rakyat yang terfragmentasi.*

### 5.3 Sintesis & Karakteristik Spasial Keseluruhan
1. **Trajektori Spasio-Temporal (2022–2025)**:
   * **Fase Ekspansi (2022–2024)**: Terjadi lonjakan luasan dari 15.814,89 Ha menjadi 24.746,00 Ha (+56,47% kumulatif). Kenaikan tertinggi tercatat pada 2022–2023 (+41,92%) seiring pembukaan koridor tambang baru di hulu DAS Batanghari (Sarolangun, Merangin, Bungo).
   * **Fase Kontraksi (2024–2025)**: Luas tambang aktif berkurang sebesar -13,40% (menjadi 21.429,07 Ha) dan jumlah klaster turun menjadi 6.978 unit, mengindikasikan adanya penertiban lapangan, kejenuhan deposit aluvial, serta suksesi vegetasi alami pada kolam tailing yang ditinggalkan.
2. **Struktur Ukuran Klaster (Dominasi Tambang Rakyat)**:
   * **Kategori Small (0,5–10 Ha)** secara konsisten menyumbang **>95% dari total jumlah klaster** (6.700–7.200 unit) dan merepresentasikan **~47–51% dari total luasan**, membuktikan bahwa mayoritas aktivitas PETI digerakkan oleh penambang rakyat yang bekerja secara sporadis menyusuri anak-anak sungai pedalaman (*tributaries*).
   * **Kategori Large (>55 Ha)** hanya berjumlah 21–29 klaster namun menyumbang **26–32% dari total luasan**, merepresentasikan klaster tambang masif yang terbentuk dari penggabungan puluhan lubang galian intensif yang saling menyambung.
3. **Catatan Kehati-hatian Metodologi (*Non-Overclaiming*)**:
   - **Karakteristik Estimasi Google Dynamic World**: Dataset tutupan lahan Google merupakan hasil pemodelan estimasi AI/Deep Learning secara probabilistik. Oleh sebab itu, efektivitas pembersihan sawah bera (`PALSU_SAWAH`) sangat bergantung pada performa algoritma prediksi Google di tiap tahun.
   - **Penyaringan Poligon Mikro**: Poligon $<0,5\text{ Ha}$ disaring untuk menekan noise piksel tunggal (*controlled omission error*).
   - **Validasi Definitif**: Klaim akurasi definitif akan divalidasi terhadap titik lapangan resmi pemerintah tahun 2019 (`Data/Validasi_Desa_2019_NEWEST.xlsx`).
