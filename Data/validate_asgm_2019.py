import geopandas as gpd
import pandas as pd
import numpy as np
import re
import os

print("=== MEMULAI PROSES VALIDASI SPASIAL ASGM PER DESA - TAHUN 2019 ===")

# 1. LOAD DATA EXCEL
excel_path = "Data/DATA PETI.xlsx"
print(f"1. Membaca file Excel: {excel_path}")
df_excel = pd.read_excel(excel_path)

# Merapikan kolom KABUPATEN karena merge cell
df_excel['KABUPATEN'] = df_excel['KABUPATEN'].ffill()

# Fungsikan pembersihan string
def clean_string(val):
    if pd.isna(val):
        return ""
    val = str(val).upper().strip()
    val = re.sub(r'\bDUSUN\b', '', val)
    val = re.sub(r'\bKELURAHAN\b', '', val)
    val = re.sub(r'\bDESA\b', '', val)
    val = re.sub(r'\s+', ' ', val).strip()
    return val

df_excel['DESA_CLEAN'] = df_excel['DESA'].apply(clean_string)
df_excel['KECAMATAN_CLEAN'] = df_excel['KECAMATAN'].apply(clean_string)
df_excel['KABUPATEN_CLEAN'] = df_excel['KABUPATEN'].apply(clean_string)

# Dictionary koreksi manual untuk nama desa yang beda ejaan spesifik
manual_mapping = {
    "UNGAI ARO": "SUNGAI ARO",
    "BETUNG BEDARAH": "BETUNG BEDARAH BARAT",
    "SUNGAI BENGKAL": "KELURAHAN SUNGAI BENGKAL",
    "TELUK RENDAH": "TELUK RENDAH ILIR",
    "PULAU TEMIANG": "KELURAHAN PULAU TEMIANG",
    "TELUK KEMBANG JAMBI": "TELUK KEMBANG JHI",
    "BANGUN SERATEN": "BANGUN SERANTEN",
    "PUNTI KALO": "PENTI KALO",
    "TEBO PANDAK": "MUARA TEBO PANDAK",
    "SEKAR": "SEKAR MENGKUANG",
    "SUNGAI PINANG": "KELURAHAN SUNGAI PINANG",
    "SUNGAI KERJAN": "KELURAHAN SUNGAI KERJAN",
    "SIRIH SEKAPUR PENGEMBANGAN": "SIRIH SEKAPUR",
    "AUR GADING": "AUR GADING"
}

df_excel['DESA_MAPPED'] = df_excel['DESA_CLEAN'].replace(manual_mapping)

# 2. LOAD POLIGON BATAS DESA (GEOJSON)
geojson_path = "Data/Batas Wilayah/Batas_Desa_Tebo_Bungo.geojson"
print(f"2. Membaca poligon batas desa: {geojson_path}")
gdf_desa = gpd.read_file(geojson_path)
gdf_desa['adm4_clean'] = gdf_desa['adm4_name'].apply(clean_string)

# Samakan CRS ke EPSG:4326 (WGS84) jika belum
if gdf_desa.crs != "EPSG:4326":
    gdf_desa = gdf_desa.to_crs("EPSG:4326")

# 3. LOAD POLIGON PREDIKSI ASGM
asgm_shp_path = "Data/ASGM_Jambi_2019/ASGM_Jambi_2019_Clean_v2.shp"
print(f"3. Membaca poligon hasil prediksi ASGM: {asgm_shp_path}")
gdf_asgm = gpd.read_file(asgm_shp_path)

if gdf_asgm.crs != "EPSG:4326":
    gdf_asgm = gdf_asgm.to_crs("EPSG:4326")

print(f"   - Total poligon ASGM terdeteksi: {len(gdf_asgm)}")
print(f"   - Total desa di wilayah Tebo & Bungo: {len(gdf_desa)}")

# 4. SPATIAL JOIN / OVERLAY BETWEEN ASGM AND VILLAGES
print("4. Melakukan Tumpang Susun Spasial & Pemotongan Poligon (Intersection)...")

# Kita pastikan poligon ASGM punya ID unik
gdf_asgm_indexed = gdf_asgm.copy()
gdf_asgm_indexed['asgm_id'] = gdf_asgm_indexed.index

# Agar peringatan overlay tidak muncul untuk CRS geodetik yang belum sejajar, tidak masalah karena sama-sama 4326
# Melakukan overlay intersection (memotong kue tambang pakai cetakan batas desa)
intersected = gpd.overlay(gdf_asgm_indexed, gdf_desa, how="intersection")

# Hitung ulang luasan dari potongan-potongan tersebut!
# Untuk menghitung luas secara akurat dalam satuan meter persegi, kita proyeksikan ke CRS Equal-Area (Cylindrical Equal Area EPSG:6933)
intersected_eq = intersected.to_crs("EPSG:6933")
intersected['area_ha_clipped'] = intersected_eq.geometry.area / 10000.0 # meter persegi ke Hektar

print(f"   - Berhasil memotong dan memetakan {len(intersected)} fragmen lokasi tambang ke desa.")

# 5. AGREGASI DATA KLASTER & LUASAN PER DESA
print("5. Menghitung statistik luasan (potongan real) dan klaster per desa...")

stats_per_desa = intersected.groupby('adm4_pcode').agg(
    total_klaster=('asgm_id', 'nunique'),
    total_luas_ha=('area_ha_clipped', 'sum'),
    klaster_small=('size_class', lambda x: (x == 'Small').sum()),
    klaster_medium=('size_class', lambda x: (x == 'Medium').sum()),
    klaster_large=('size_class', lambda x: (x == 'Large').sum())
).reset_index()

# Merge kembali statistik dengan atribut desa
gdf_desa_result = gdf_desa.merge(stats_per_desa, on='adm4_pcode', how='left')

# Isi NaN dengan 0 untuk desa yang tidak terdeteksi ASGM
gdf_desa_result['total_klaster'] = gdf_desa_result['total_klaster'].fillna(0).astype(int)
gdf_desa_result['total_luas_ha'] = gdf_desa_result['total_luas_ha'].fillna(0.0)
gdf_desa_result['klaster_small'] = gdf_desa_result['klaster_small'].fillna(0).astype(int)
gdf_desa_result['klaster_medium'] = gdf_desa_result['klaster_medium'].fillna(0).astype(int)
gdf_desa_result['klaster_large'] = gdf_desa_result['klaster_large'].fillna(0).astype(int)

# 6. MENYANDINGKAN DENGAN CATATAN EXCEL (DESA TARGET PETI)
print("6. Menyandingkan hasil analisa dengan catatan survei Excel...")

# Menandai desa mana saja yang ada di daftar Excel PETI
excel_mapped_names = set(df_excel['DESA_MAPPED'].tolist()) | set(df_excel['DESA_CLEAN'].tolist())

def check_excel_status(row):
    desa_name = row['adm4_clean']
    if desa_name in excel_mapped_names:
        return "TERCATAT PETI (EXCEL)"
    return "TIDAK TERCATAT"

gdf_desa_result['status_excel'] = gdf_desa_result.apply(check_excel_status, axis=1)

# Status Evaluasi Validasi (Confusion Matrix logic per Desa)
def evaluate_validation(row):
    ada_di_excel = row['status_excel'] == "TERCATAT PETI (EXCEL)"
    terdeteksi_model = row['total_klaster'] > 0
    
    if ada_di_excel and terdeteksi_model:
        return "TP (True Positive - Terdeteksi & Sesuai Excel)"
    elif not ada_di_excel and terdeteksi_model:
        return "FP (False Positive - Terdeteksi tapi Tidak di Excel)"
    elif ada_di_excel and not terdeteksi_model:
        return "FN (False Negative - Ada di Excel tapi Lolos/Tidak Terdeteksi)"
    else:
        return "TN (True Negative - Tidak Ada PETI)"

gdf_desa_result['hasil_validasi'] = gdf_desa_result.apply(evaluate_validation, axis=1)

# 7. EKSPOR KE EXCEL & GEOJSON HASIL VALIDASI
output_excel = "Data/Hasil_Validasi_PETI_Per_Desa_2019.xlsx"
output_geojson = "Data/Batas Wilayah/Batas_Desa_Hasil_Validasi_2019.geojson"

print(f"7. Menyimpan hasil akhir ke Excel: {output_excel}")

export_cols = [
    'adm1_name', 'adm2_name', 'adm3_name', 'adm4_name',
    'status_excel', 'total_klaster', 'total_luas_ha',
    'klaster_small', 'klaster_medium', 'klaster_large',
    'hasil_validasi'
]

df_export = gdf_desa_result[export_cols].copy()
df_export.columns = [
    'PROVINSI', 'KABUPATEN', 'KECAMATAN', 'DESA',
    'STATUS_SURVEI_EXCEL', 'TOTAL_KLASTER_PREDIKSI', 'TOTAL_LUAS_PREDIKSI_HA',
    'KLASTER_SMALL', 'KLASTER_MEDIUM', 'KLASTER_LARGE',
    'EVALUASI_VALIDASI'
]

# Sort by Kabupaten, Kecamatan, Desa
df_export = df_export.sort_values(by=['KABUPATEN', 'KECAMATAN', 'DESA'])
df_export.to_excel(output_excel, index=False)

# Simpan GeoJSON ber-atribut hasil validasi
gdf_desa_result.to_file(output_geojson, driver="GeoJSON")

print("\n================ RINGKASAN VALIDASI ================")
summary = df_export['EVALUASI_VALIDASI'].value_counts()
print(summary.to_string())

total_excel = (df_export['STATUS_SURVEI_EXCEL'] == 'TERCATAT PETI (EXCEL)').sum()
tp_count = (df_export['EVALUASI_VALIDASI'].str.startswith('TP')).sum()
accuracy_pct = (tp_count / total_excel) * 100 if total_excel > 0 else 0

print(f"\nDari total {total_excel} Desa berlokasi PETI di Excel:")
print(f"- Berhasil Terdeteksi Model (TP): {tp_count} Desa ({accuracy_pct:.2f}%)")
print(f"- Lolos / Tidak Terdeteksi (FN): {total_excel - tp_count} Desa")
print("====================================================")
print("PROSES SELESAI DENGAN SUKSES!")
