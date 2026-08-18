import pandas as pd
import geopandas as gpd
import re
import openpyxl
from openpyxl.styles import (
    Alignment, Font, PatternFill, Border, Side, numbers
)
from openpyxl.utils import get_column_letter

# ============================================================
# 1. BACA DATA ASLI & VALIDASI
# ============================================================
df_asli = pd.read_excel('Data/DATA PETI.xlsx')
df_asli['KABUPATEN'] = df_asli['KABUPATEN'].ffill()

df_validasi = pd.read_excel('Data/Hasil_Validasi_PETI_Per_Desa_2019.xlsx')

# ============================================================
# 2. BUAT LOOKUP: nama desa → jumlah klaster terdeteksi
# ============================================================
def clean_name(val):
    if pd.isna(val): return ""
    s = str(val).upper().strip()
    s = re.sub(r'\b(DUSUN|KELURAHAN|DESA)\b', '', s)
    s = re.sub(r'\s+', ' ', s).strip()
    return s

# Hanya ambil baris TP (terdeteksi)
df_tp = df_validasi[df_validasi['EVALUASI_VALIDASI'].str.startswith('TP', na=False)].copy()
df_tp['DESA_CLEAN'] = df_tp['DESA'].apply(clean_name)

# Buat dict {nama_desa_clean: jumlah_klaster} dan {nama_desa_clean: total_luas}
lookup_klaster = {}
lookup_luas = {}
for _, row in df_tp.iterrows():
    lookup_klaster[row['DESA_CLEAN']] = int(row['TOTAL_KLASTER_PREDIKSI'])
    lookup_luas[row['DESA_CLEAN']] = round(float(row['TOTAL_LUAS_PREDIKSI_HA']), 2)

# ============================================================
# 3. BUAT KOLOM JUMLAH CLUSTER TERDETEKSI
# ============================================================
def cari_klaster(desa_asli):
    key = clean_name(desa_asli)
    if key in lookup_klaster:
        return lookup_klaster[key]
    for k, v in lookup_klaster.items():
        if key in k or k in key:
            return v
    return None

def cari_luas(desa_asli):
    key = clean_name(desa_asli)
    if key in lookup_luas:
        return lookup_luas[key]
    for k, v in lookup_luas.items():
        if key in k or k in key:
            return v
    return None

df_asli['JUMLAH CLUSTER TERDETEKSI'] = df_asli['DESA'].apply(cari_klaster)
df_asli['TOTAL LUAS TERDETEKSI (Ha)'] = df_asli['DESA'].apply(cari_luas)

# ============================================================
# 4. BUAT EXCEL BARU DENGAN FORMAT ASLI + KOLOM BARU
# ============================================================
wb = openpyxl.Workbook()
ws = wb.active
ws.title = "DATA PETI + Prediksi ASGM"

# --- STYLE DEFINITIONS ---
# Warna header
DARK_BLUE = "1F4E79"
MEDIUM_BLUE = "2E75B6"
LIGHT_BLUE = "D6E4F7"
LIGHT_GREEN = "E2EFDA"
LIGHT_YELLOW = "FFF2CC"
LIGHT_RED = "FDECEA"

def make_border(style='thin'):
    s = Side(style=style)
    return Border(left=s, right=s, top=s, bottom=s)

def header_style(ws, cell, text, bg_color=DARK_BLUE, font_color="FFFFFF", bold=True, size=11, wrap=True):
    cell.value = text
    cell.font = Font(name='Calibri', bold=bold, color=font_color, size=size)
    cell.fill = PatternFill(fill_type='solid', fgColor=bg_color)
    cell.alignment = Alignment(horizontal='center', vertical='center', wrap_text=wrap)
    cell.border = make_border()

# ============================================================
# 5. TULIS HEADER
# ============================================================
# Row 1: Judul besar
ws.merge_cells('A1:J1')
title_cell = ws['A1']
title_cell.value = "DATA LOKASI PERTAMBANGAN EMAS TANPA IZIN (PETI) DI KABUPATEN TEBO DAN BUNGO"
title_cell.font = Font(name='Calibri', bold=True, size=13, color="FFFFFF")
title_cell.fill = PatternFill(fill_type='solid', fgColor=DARK_BLUE)
title_cell.alignment = Alignment(horizontal='center', vertical='center', wrap_text=True)
ws.row_dimensions[1].height = 28

# Row 2: Sub-judul basemap info
ws.merge_cells('A2:J2')
sub_cell = ws['A2']
sub_cell.value = "Hasil Prediksi Model Random Forest (Citra Satelit 2019) | Validasi vs Survei Lapangan | *Total Luas = Luas Full Poligon (Bukan Hasil Clip per Desa)"
sub_cell.font = Font(name='Calibri', italic=True, size=10, color="FFFFFF")
sub_cell.fill = PatternFill(fill_type='solid', fgColor=MEDIUM_BLUE)
sub_cell.alignment = Alignment(horizontal='center', vertical='center')
ws.row_dimensions[2].height = 18

# Row 3: Header kolom
headers = [
    ("NO.", DARK_BLUE),
    ("KABUPATEN", DARK_BLUE),
    ("DESA/KELURAHAN", DARK_BLUE),
    ("KECAMATAN", DARK_BLUE),
    ("EMAS", MEDIUM_BLUE),
    ("BATUBARA", MEDIUM_BLUE),
    ("BATUAN", MEDIUM_BLUE),
    ("ALAT YANG DIGUNAKAN", DARK_BLUE),
    ("LAMA BEROPERASI", DARK_BLUE),
    ("JUMLAH CLUSTER\nTERDETEKSI (2019)", "1A5276"),
    ("TOTAL LUAS\nTERDETEKSI (Ha)", "1A5276"),
]

for col_i, (hdr_text, color) in enumerate(headers, start=1):
    cell = ws.cell(row=3, column=col_i)
    header_style(ws, cell, hdr_text, bg_color=color)

ws.row_dimensions[3].height = 36

# Merge judul untuk span 11 kolom
ws.merge_cells('A1:K1')
ws.merge_cells('A2:K2')

# ============================================================
# 6. TULIS DATA BARIS PER BARIS
# ============================================================
current_kab = None
row_num = 4

for _, row in df_asli.iterrows():
    kab   = str(row['KABUPATEN']).strip()
    desa  = row['DESA']
    kec   = row['KECAMATAN']
    emas  = row['EMAS ']
    batu  = row['BATUBARA']
    batuan= row['BATUAN']
    alat  = row['ALAT YANG DIGUNAKAN']
    lama  = row['LAMA BEROPERASI']
    no    = row['NO.']
    klaster = row['JUMLAH CLUSTER TERDETEKSI']

    # Deteksi pergantian kabupaten → sisipkan baris pemisah berwarna
    if kab != current_kab:
        current_kab = kab
        ws.merge_cells(start_row=row_num, start_column=1, end_row=row_num, end_column=11)
        kab_cell = ws.cell(row=row_num, column=1)
        kab_cell.value = f"KABUPATEN {kab.upper()}"
        kab_cell.font = Font(name='Calibri', bold=True, size=11, color="FFFFFF")
        kab_cell.fill = PatternFill(fill_type='solid', fgColor=MEDIUM_BLUE)
        kab_cell.alignment = Alignment(horizontal='left', vertical='center', indent=1)
        kab_cell.border = make_border()
        ws.row_dimensions[row_num].height = 20
        row_num += 1

    # Warna baris selang-seling
    bg = "FFFFFF" if row_num % 2 == 0 else "F0F7FF"
    fill = PatternFill(fill_type='solid', fgColor=bg)

    # Warna baris klaster: hijau muda jika terdeteksi, kuning muda jika tidak
    klaster_bg = LIGHT_GREEN if (klaster is not None and str(klaster) != 'nan') else LIGHT_YELLOW

    def write_cell(col, val, align='center', num_format=None, bold=False, bg_override=None):
        c = ws.cell(row=row_num, column=col)
        c.value = val
        c.font = Font(name='Calibri', size=10, bold=bold)
        c.alignment = Alignment(horizontal=align, vertical='center', wrap_text=True)
        c.fill = PatternFill(fill_type='solid', fgColor=bg_override if bg_override else bg)
        c.border = make_border('thin')
        if num_format:
            c.number_format = num_format
        return c

    luas = row['TOTAL LUAS TERDETEKSI (Ha)']

    write_cell(1, int(no) if not pd.isna(no) else '', align='center')
    write_cell(2, '' , align='center')  # Kabupaten dikosongkan kecuali baris pertama grup
    write_cell(3, str(desa).strip(), align='left')
    write_cell(4, str(kec).strip() if not pd.isna(kec) else '', align='center')
    write_cell(5, str(emas).strip(), align='center')
    write_cell(6, str(batu).strip(), align='center')
    write_cell(7, str(batuan).strip(), align='center')
    write_cell(8, str(alat).strip(), align='center')
    write_cell(9, str(lama).strip(), align='center')

    # Kolom klaster
    klaster_val = int(klaster) if (klaster is not None and str(klaster) not in ['nan', 'None']) else None
    c_klaster = write_cell(10, klaster_val, align='center', bold=(klaster_val is not None), bg_override=klaster_bg)
    if klaster_val:
        c_klaster.font = Font(name='Calibri', bold=True, size=10, color="1A5276")

    # Kolom total luas
    luas_val = float(luas) if (luas is not None and str(luas) not in ['nan', 'None']) else None
    c_luas = write_cell(11, luas_val, align='center', bold=(luas_val is not None), bg_override=klaster_bg)
    if luas_val:
        c_luas.value = round(luas_val, 2)
        c_luas.font = Font(name='Calibri', bold=True, size=10, color="1A5276")
        c_luas.number_format = '#,##0.00'

    ws.row_dimensions[row_num].height = 16
    row_num += 1

# ============================================================
# 7. ATUR LEBAR KOLOM
# ============================================================
col_widths = [6, 14, 28, 22, 9, 10, 9, 22, 30, 18, 18]
for i, w in enumerate(col_widths, start=1):
    ws.column_dimensions[get_column_letter(i)].width = w

# ============================================================
# 8. FREEZE PANES & FILTER
# ============================================================
ws.freeze_panes = 'A4'

# ============================================================
# 9. TAMBAH SHEET LEGENDA SINGKAT
# ============================================================
ws_leg = wb.create_sheet("Legenda")
legends = [
    ("KODE / NILAI", "PENJELASAN", DARK_BLUE),
    ("√", "Ada aktivitas PETI (tanda centang - data survei Tebo)", None),
    ("[Angka]", "Jumlah mesin/alat yang digunakan (data survei Bungo)", None),
    ("-", "Tidak ada komoditas tersebut di lokasi ini", None),
    ("[Angka di kolom CLUSTER]", "Jumlah cluster/polygon PETI yang terdeteksi oleh model satelit 2022", None),
    ("[Kosong di kolom CLUSTER]", "Tidak terdeteksi oleh model (mungkin terlalu kecil atau tertutup awan)", None),
    ("Warna HIJAU MUDA", "Desa terdeteksi oleh model (True Positive)", None),
    ("Warna KUNING MUDA", "Desa tidak terdeteksi oleh model (False Negative)", None),
]
for r_i, (k, v, color) in enumerate(legends, start=1):
    c1 = ws_leg.cell(row=r_i, column=1, value=k)
    c2 = ws_leg.cell(row=r_i, column=2, value=v)
    if r_i == 1:
        for c in [c1, c2]:
            c.font = Font(bold=True, color="FFFFFF")
            c.fill = PatternFill(fill_type='solid', fgColor=DARK_BLUE)
            c.alignment = Alignment(horizontal='center')
    c1.border = make_border()
    c2.border = make_border()
ws_leg.column_dimensions['A'].width = 36
ws_leg.column_dimensions['B'].width = 60

# ============================================================
# 10. SIMPAN
# ============================================================
output_path = 'Data/DATA_PETI_Prediksi_2019_v2_dengan_luas.xlsx'
wb.save(output_path)
print(f"Berhasil disimpan ke: {output_path}")
