import os
import io
import requests
import numpy as np
import geopandas as gpd
import pandas as pd
import matplotlib.pyplot as plt
import matplotlib.patches as mpatches
from PIL import Image
import warnings

warnings.filterwarnings('ignore')

print("=== MEMULAI GENERASI PETA SATELIT PETI PER DESA ===")

# 1. PATH DATA
geojson_path = "Data/Batas Wilayah/Batas_Desa_Hasil_Validasi.geojson"
asgm_path = "Data/ASGM_JAMBI_2022_V2/ASGM_Jambi_2022_Clean_V2.shp"
output_base_dir = "Data/Peta_Per_Desa"

os.makedirs(output_base_dir, exist_ok=True)

# 2. LOAD DATA
print(f"1. Membaca data poligon desa: {geojson_path}")
gdf_desa = gpd.read_file(geojson_path)

print(f"2. Membaca poligon ASGM terdeteksi: {asgm_path}")
gdf_asgm = gpd.read_file(asgm_path)

# Ensure CRS 4326
if gdf_desa.crs != "EPSG:4326":
    gdf_desa = gdf_desa.to_crs("EPSG:4326")
if gdf_asgm.crs != "EPSG:4326":
    gdf_asgm = gdf_asgm.to_crs("EPSG:4326")

# Filter hanya desa True Positive (TP)
target_desas = gdf_desa[gdf_desa['hasil_validasi'].str.startswith('TP', na=False)].copy()
print(f"   -> Ditemukan {len(target_desas)} desa True Positive (TP) untuk dibuatkan gambarnya.")

# Color Mapping per Size Class
color_map = {
    'Small': '#FFEB3B',   # Kuning cerah
    'Medium': '#FF9800',  # Oranye
    'Large': '#F44336'    # Merah cerah
}

# 3. LOOPER GENERASI PETA
print("3. Proses membuat peta satelit per desa...")

success_count = 0

for idx, village in target_desas.iterrows():
    kab = str(village.get('adm2_name', 'KABUPATEN')).strip()
    kec = str(village.get('adm3_name', 'KECAMATAN')).strip()
    desa = str(village.get('adm4_name', 'DESA')).strip()
    
    total_klaster = village.get('total_klaster', 0)
    total_luas = village.get('total_luas_ha', 0.0)
    
    # Folder per Kabupaten
    kab_dir = os.path.join(output_base_dir, kab)
    os.makedirs(kab_dir, exist_ok=True)
    
    clean_filename = f"{kec}_{desa}".replace(" ", "_").replace("/", "_")
    save_path = os.path.join(kab_dir, f"{clean_filename}.png")
    
    # Bounds desa (minx, miny, maxx, maxy)
    bounds = village.geometry.bounds
    minx, miny, maxx, maxy = bounds
    
    # 15% Buffer
    dx = (maxx - minx) * 0.15 if (maxx - minx) > 0 else 0.01
    dy = (maxy - miny) * 0.15 if (maxy - miny) > 0 else 0.01
    
    xmin, xmax = minx - dx, maxx + dx
    ymin, ymax = miny - dy, maxy + dy
    
    # Fetch Satellite Image from Esri World Imagery REST API
    esri_url = f"https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?bbox={xmin},{ymin},{xmax},{ymax}&bboxSR=4326&imageSR=4326&size=1200,1200&format=jpg&f=image"
    
    try:
        r = requests.get(esri_url, timeout=15)
        if r.status_code != 200:
            print(f"   [Skip] Gagal unduh basemap untuk {desa}: HTTP {r.status_code}")
            continue
        
        sat_img = Image.open(io.BytesIO(r.content))
    except Exception as e:
        print(f"   [Skip] Error unduh satelit {desa}: {e}")
        continue

    # Spatial Indexing ASGM polygons inside village BBOX
    possible_asgm = gdf_asgm.cx[xmin:xmax, ymin:ymax]

    # PLOTTING WITH MATPLOTLIB
    fig, ax = plt.subplots(figsize=(10, 10), dpi=150)
    
    # Render Satelit Image
    ax.imshow(sat_img, extent=[xmin, xmax, ymin, ymax], aspect='equal')
    
    # Plot Poligon Desa (Batas Desa)
    village_gdf = gpd.GeoDataFrame([village], crs="EPSG:4326")
    village_gdf.plot(ax=ax, facecolor='none', edgecolor='#00FFFF', linewidth=2.5, linestyle='--', label='Batas Desa')
    
    # Plot Poligon PETI (ASGM) per Size Class
    if len(possible_asgm) > 0:
        for size_cls, group in possible_asgm.groupby('size_class'):
            color = color_map.get(size_cls, '#FFD700')
            group.plot(ax=ax, facecolor=color, edgecolor='black', linewidth=0.5, alpha=0.8)

    # Styling Limits
    ax.set_xlim(xmin, xmax)
    ax.set_ylim(ymin, ymax)
    ax.axis('off')
    
    # Header Info Title Card (Banner Atas)
    title_text = f"PETA DETEKSI PETI (ASGM) - DESA {desa.upper()}\nKec. {kec} | Kab. {kab} | Prov. Jambi"
    fig.suptitle(title_text, fontsize=14, fontweight='bold', color='white', y=0.96,
                 bbox=dict(boxstyle='round,pad=0.5', facecolor='#1B2A4A', edgecolor='none', alpha=0.9))
    
    # Statistics Box (Panel Bawah Kiri)
    stats_text = (
        f"📊 STATISTIK DETEKSI 2022:\n"
        f"• Total Klaster  : {total_klaster} Klaster\n"
        f"• Total Luas     : {total_luas:.2f} Hektar\n"
        f"• Status Survei : TERCATAT PETI (EXCEL)\n"
        f"• Evaluasi       : True Positive (TP)"
    )
    ax.text(0.03, 0.03, stats_text, transform=ax.transAxes, fontsize=10,
            verticalalignment='bottom', horizontalalignment='left', color='white',
            bbox=dict(boxstyle='round,pad=0.5', facecolor='black', edgecolor='#00FFFF', alpha=0.85))

    # Custom Legend (Panel Bawah Kanan)
    legend_patches = [
        mpatches.Patch(facecolor='none', edgecolor='#00FFFF', linewidth=2, linestyle='--', label='Batas Desa'),
        mpatches.Patch(color='#FFEB3B', label='PETI Small (2.5-10 Ha)'),
        mpatches.Patch(color='#FF9800', label='PETI Medium (10-55 Ha)'),
        mpatches.Patch(color='#F44336', label='PETI Large (>55 Ha)')
    ]
    ax.legend(handles=legend_patches, loc='lower right', fontsize=9, framealpha=0.85, facecolor='black', labelcolor='white')

    # Save
    plt.tight_layout()
    plt.savefig(save_path, bbox_inches='tight', dpi=150)
    plt.close(fig)
    
    success_count += 1
    if success_count % 10 == 0 or success_count == len(target_desas):
        print(f"   - Berhasil membuat {success_count} / {len(target_desas)} peta desa...")

print(f"\n================ SELESAI ================")
print(f"Total {success_count} gambar peta desa berhasil disimpan di: {output_base_dir}")
print("=========================================")
