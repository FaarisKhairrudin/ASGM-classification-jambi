import os, warnings
import geopandas as gpd
import matplotlib
matplotlib.use('Agg')   # Non-interactive backend
import matplotlib.pyplot as plt
import matplotlib.patches as mpatches

warnings.filterwarnings('ignore')

YEAR = 2019
ASGM_PATH    = 'Data/ASGM_Jambi_2019/ASGM_Jambi_2019_Clean_v2.shp'
GEOJSON_PATH = 'Data/Batas Wilayah/Batas_Desa_Hasil_Validasi_2019.geojson'
OUTPUT_DIR   = 'Data/Peta_Per_Desa_2019_White'
ASGM_COLOR   = '#FF6B00'

if __name__ == '__main__':
    print(f"=== GENERASI PETA (BACKGROUND PUTIH) {YEAR} ===")
    os.makedirs(OUTPUT_DIR, exist_ok=True)

    # 1. Load Data
    gdf_desa = gpd.read_file(GEOJSON_PATH)
    if gdf_desa.crs.to_epsg() != 4326:
        gdf_desa = gdf_desa.to_crs("EPSG:4326")

    gdf_asgm = gpd.read_file(ASGM_PATH)
    if gdf_asgm.crs.to_epsg() != 4326:
        gdf_asgm = gdf_asgm.to_crs("EPSG:4326")

    tp_rows = gdf_desa[gdf_desa['hasil_validasi'].str.startswith('TP', na=False)]
    fn_rows = gdf_desa[gdf_desa['hasil_validasi'].str.startswith('FN', na=False)]

    print(f"Total: {len(tp_rows)} TP, {len(fn_rows)} FN. Mulai menggambar...\n")

    def create_map(village_row, is_tp=True):
        kab  = str(village_row.get('adm2_name', '')).strip()
        kec  = str(village_row.get('adm3_name', '')).strip()
        desa = str(village_row.get('adm4_name', '')).strip()
        geom = village_row.geometry
        
        # Potong ASGM persis di dalam batas desa (intersection)
        asgm_clipped = gpd.clip(gdf_asgm, geom)
        
        # Penamaan dan folder
        safe_name = f"{kec}_{desa}".replace(" ", "_").replace("/", "_")
        if is_tp:
            out_path = os.path.join(OUTPUT_DIR, kab)
        else:
            out_path = os.path.join(OUTPUT_DIR, f"{kab}_Tidak_Terdeteksi")
            
        os.makedirs(out_path, exist_ok=True)
        save_path = os.path.join(out_path, f"{safe_name}.png")

        # Setup figure
        fig, ax = plt.subplots(figsize=(10, 10), dpi=150)
        ax.set_facecolor('white') # Background putih bersih
        
        # Buat dataframe sementara untuk desa ini
        v_gdf = gpd.GeoDataFrame({'geometry': [geom]}, crs="EPSG:4326")
        
        # Gambar batas desa (garis biru tegas)
        v_gdf.plot(ax=ax, facecolor='none', edgecolor='#003366', linewidth=2.5, linestyle='--')
        
        # Gambar tambang jika ada
        if not asgm_clipped.empty:
            asgm_clipped.plot(ax=ax, facecolor=ASGM_COLOR, edgecolor='black', linewidth=0.5, alpha=0.9)
            
        # Atur batas gambar agak renggang dari batas desa (margin 10%)
        minx, miny, maxx, maxy = geom.bounds
        dx = (maxx - minx) * 0.1
        dy = (maxy - miny) * 0.1
        ax.set_xlim(minx - dx, maxx + dx)
        ax.set_ylim(miny - dy, maxy + dy)
        ax.set_xticks([])
        ax.set_yticks([])

        # Header Title
        title_status = "[TIDAK TERDETEKSI]" if not is_tp else ""
        title = f"PETA DETEKSI PETI (ASGM) - DESA {desa.upper()} {title_status}\nKec. {kec} | Kab. {kab} | Prov. Jambi"
        ax.set_title(title, fontsize=12, fontweight='bold', color='black', pad=15)

        # Legend dan Info Box
        legend_elements = [
            mpatches.Patch(facecolor='none', edgecolor='#003366', linewidth=2.5, linestyle='--', label='Batas Desa (Target)')
        ]
        
        if is_tp:
            legend_elements.append(mpatches.Patch(facecolor=ASGM_COLOR, edgecolor='black', label=f'PETI Terdeteksi Model {YEAR}'))
            info_text = (
                f"Statistik Potongan Dalam Desa:\n"
                f"• Cluster : {int(village_row.get('total_klaster', 0))}\n"
                f"• Luas     : {float(village_row.get('total_luas_ha', 0)):.2f} Ha\n"
                f"• Evaluasi : True Positive (TP)"
            )
            ax.text(0.02, 0.02, info_text, transform=ax.transAxes, fontsize=10, 
                    bbox=dict(facecolor='white', edgecolor='#003366', boxstyle='round,pad=0.5'))
        else:
            info_text = (
                f"Status: Tercatat PETI (Survei)\n"
                f"Evaluasi: False Negative (FN)\n"
                f"Catatan: Model tidak mendeteksi tambang"
            )
            ax.text(0.02, 0.02, info_text, transform=ax.transAxes, fontsize=10, 
                    bbox=dict(facecolor='#FFF0F0', edgecolor='red', boxstyle='round,pad=0.5'))

        ax.legend(handles=legend_elements, loc='lower right', fontsize=10, facecolor='white', framealpha=1.0)
        
        plt.tight_layout()
        plt.savefig(save_path, bbox_inches='tight', dpi=150, facecolor='white')
        plt.close(fig)

    # Eksekusi Loop
    done = 0
    for idx, row in tp_rows.iterrows():
        create_map(row, is_tp=True)
        done += 1
        if done % 10 == 0:
            print(f"   [TP] Selesai {done} dari {len(tp_rows)}...")

    done_fn = 0
    for idx, row in fn_rows.iterrows():
        create_map(row, is_tp=False)
        done_fn += 1

    print("\n=== SELESAI ===")
    print(f"Tersimpan di: {OUTPUT_DIR}")
