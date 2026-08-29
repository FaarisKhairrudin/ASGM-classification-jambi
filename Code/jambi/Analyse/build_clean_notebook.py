import json
import os
import pandas as pd
import numpy as np

nb_path = "/mnt/Data/02_Projek/Research_Dosen/illegal-mining-classification/ValidationProject/Code/jambi/Analyse/analyse_asgm_jambi_2022_2025.ipynb"

cells = [
    {
        "cell_type": "markdown",
        "metadata": {},
        "source": [
            "# Spatiotemporal Analysis of ASGM in Jambi Province (2022–2025)\n",
            "### Multi-Source Hybrid Post-Processing Evaluation & Size Distribution\n",
            "\n",
            "This notebook presents the statistical analysis and publication-ready visualizations for illegal gold mining (ASGM) footprint across Jambi Province from 2022 to 2025.\n",
            "\n",
            "**Key Metrics Overview:**\n",
            "- **2022**: 15,814.89 Ha (5,449 clusters)\n",
            "- **2023**: 22,444.04 Ha (6,573 clusters) — *+41.92% YoY Growth*\n",
            "- **2024**: 24,746.00 Ha (7,542 clusters) — *+10.26% YoY Growth (Peak)*\n",
            "- **2025**: 21,429.07 Ha (6,978 clusters) — *-13.40% YoY Reduction*\n",
            "- **Total Noise Removed (2022–2025)**: 13,477.55 Ha (Roads, Cropland, Hillslopes, Urban)"
        ]
    },
    {
        "cell_type": "code",
        "execution_count": None,
        "metadata": {},
        "source": [
            "# 1. Setup Environment & Load Data\n",
            "import pandas as pd\n",
            "import numpy as np\n",
            "import matplotlib.pyplot as plt\n",
            "import seaborn as sns\n",
            "import os\n",
            "\n",
            "# Clean, professional publication plot styling\n",
            "plt.style.use('seaborn-v0_8-whitegrid' if 'seaborn-v0_8-whitegrid' in plt.style.available else 'default')\n",
            "plt.rcParams['font.family'] = 'DejaVu Sans'\n",
            "plt.rcParams['figure.dpi'] = 300\n",
            "plt.rcParams['savefig.dpi'] = 300\n",
            "plt.rcParams['font.size'] = 11\n",
            "plt.rcParams['axes.titlesize'] = 13\n",
            "plt.rcParams['axes.labelsize'] = 11\n",
            "\n",
            "os.makedirs('figures', exist_ok=True)\n",
            "\n",
            "# Load CSV datasets\n",
            "df_stats = pd.read_csv('ASGM_Jambi_Clean_Mining_Stats_2022_2025.csv')\n",
            "df_fp = pd.read_csv('ASGM_Jambi_False_Positive_Breakdown_2022_2025.csv')\n",
            "\n",
            "print('✅ Data successfully loaded!')"
        ]
    },
    {
        "cell_type": "markdown",
        "metadata": {},
        "source": [
            "## 📋 Table 1. Annual Clean ASGM Area and Cluster Statistics (2022–2025)"
        ]
    },
    {
        "cell_type": "code",
        "execution_count": None,
        "metadata": {},
        "source": [
            "# Aggregate annual statistics\n",
            "df_annual_clean = df_stats.groupby('Year').agg(\n",
            "    Total_Clean_Area_Ha=('Clean_Area_Ha', 'sum'),\n",
            "    Total_Clean_Polygons=('Clean_Polygons', 'sum')\n",
            ").reset_index()\n",
            "\n",
            "df_annual_clean['Area_YoY_Growth_Pct'] = df_annual_clean['Total_Clean_Area_Ha'].pct_change() * 100\n",
            "df_annual_clean['Mean_Cluster_Size_Ha'] = df_annual_clean['Total_Clean_Area_Ha'] / df_annual_clean['Total_Clean_Polygons']\n",
            "\n",
            "small_area = df_stats[df_stats['Size_Category'].str.contains('Small')].set_index('Year')['Clean_Area_Ha']\n",
            "med_area   = df_stats[df_stats['Size_Category'].str.contains('Medium')].set_index('Year')['Clean_Area_Ha']\n",
            "large_area = df_stats[df_stats['Size_Category'].str.contains('Large')].set_index('Year')['Clean_Area_Ha']\n",
            "\n",
            "small_cnt = df_stats[df_stats['Size_Category'].str.contains('Small')].set_index('Year')['Clean_Polygons']\n",
            "med_cnt   = df_stats[df_stats['Size_Category'].str.contains('Medium')].set_index('Year')['Clean_Polygons']\n",
            "large_cnt = df_stats[df_stats['Size_Category'].str.contains('Large')].set_index('Year')['Clean_Polygons']\n",
            "\n",
            "table1 = pd.DataFrame({\n",
            "    'Year': df_annual_clean['Year'],\n",
            "    'Total Area (Ha)': df_annual_clean['Total_Clean_Area_Ha'].map('{:,.2f}'.format),\n",
            "    'Small (0.5-10 Ha)': small_area.values.round(2),\n",
            "    'Medium (10-55 Ha)': med_area.values.round(2),\n",
            "    'Large (>55 Ha)': large_area.values.round(2),\n",
            "    'Total Clusters': df_annual_clean['Total_Clean_Polygons'].map('{:,}'.format),\n",
            "    'Small Count': small_cnt.values,\n",
            "    'Med Count': med_cnt.values,\n",
            "    'Large Count': large_cnt.values,\n",
            "    'YoY Growth (%)': df_annual_clean['Area_YoY_Growth_Pct'].map(lambda x: f'{x:+.2f}%' if pd.notnull(x) else '-'),\n",
            "    'Avg Size (Ha)': df_annual_clean['Mean_Cluster_Size_Ha'].map('{:.2f}'.format)\n",
            "})\n",
            "\n",
            "display(table1)\n",
            "\n",
            "# Markdown format for copying into paper\n",
            "print('\\n📄 Markdown Code for Paper Insertion:')\n",
            "print(table1.to_markdown(index=False))"
        ]
    },
    {
        "cell_type": "markdown",
        "metadata": {},
        "source": [
            "## 📈 1. Total Clean ASGM Area Trajectory (2022–2025)"
        ]
    },
    {
        "cell_type": "code",
        "execution_count": None,
        "metadata": {},
        "source": [
            "# Plot 1: Total ASGM Area Trend\n",
            "years = df_annual_clean['Year']\n",
            "areas = df_annual_clean['Total_Clean_Area_Ha']\n",
            "\n",
            "plt.figure(figsize=(8, 5))\n",
            "plt.plot(years, areas, marker='o', color='#1f77b4', linewidth=2.5, markersize=8, label='Clean ASGM Extent')\n",
            "plt.fill_between(years, areas, color='#1f77b4', alpha=0.15)\n",
            "\n",
            "for x, y in zip(years, areas):\n",
            "    plt.text(x, y + 500, f'{y:,.0f} Ha', ha='center', fontweight='bold', fontsize=10, color='#1f77b4')\n",
            "\n",
            "plt.title('Total Clean ASGM Footprint in Jambi Province (2022–2025)', pad=15)\n",
            "plt.xlabel('Year')\n",
            "plt.ylabel('Total Area (Hectares)')\n",
            "plt.xticks(years)\n",
            "plt.ylim(12000, 27000)\n",
            "plt.grid(True, linestyle='--', alpha=0.6)\n",
            "plt.tight_layout()\n",
            "plt.savefig('figures/Plot1_ASGM_Total_Area_Trend.png', dpi=300)\n",
            "plt.show()"
        ]
    },
    {
        "cell_type": "markdown",
        "metadata": {},
        "source": [
            "## 📊 2. Active ASGM Cluster Count Trend (2022–2025)"
        ]
    },
    {
        "cell_type": "code",
        "execution_count": None,
        "metadata": {},
        "source": [
            "# Plot 2: Total Number of Clusters\n",
            "clusters = df_annual_clean['Total_Clean_Polygons']\n",
            "\n",
            "plt.figure(figsize=(8, 5))\n",
            "bars = plt.bar(years, clusters, width=0.5, color='#2ca02c', edgecolor='black', alpha=0.85)\n",
            "\n",
            "for bar in bars:\n",
            "    yval = bar.get_height()\n",
            "    plt.text(bar.get_x() + bar.get_width()/2.0, yval + 100, f'{yval:,}', ha='center', va='bottom', fontweight='bold', fontsize=10)\n",
            "\n",
            "plt.title('Total Active ASGM Mining Clusters (2022–2025)', pad=15)\n",
            "plt.xlabel('Year')\n",
            "plt.ylabel('Number of Active Clusters (Polygons)')\n",
            "plt.xticks(years)\n",
            "plt.ylim(0, 9000)\n",
            "plt.grid(True, linestyle='--', alpha=0.6, axis='y')\n",
            "plt.tight_layout()\n",
            "plt.savefig('figures/Plot2_ASGM_Cluster_Count_Trend.png', dpi=300)\n",
            "plt.show()"
        ]
    },
    {
        "cell_type": "markdown",
        "metadata": {},
        "source": [
            "## 🌾 3. Mining Area Distribution by Size Category (Small, Medium, Large)"
        ]
    },
    {
        "cell_type": "code",
        "execution_count": None,
        "metadata": {},
        "source": [
            "# Plot 3: Stacked Bar Chart of Area by Size Class\n",
            "plt.figure(figsize=(8, 5.5))\n",
            "\n",
            "bar_w = 0.5\n",
            "p1 = plt.bar(years, small_area.values, bar_w, label='Small (0.5–10 Ha)', color='#3a86ff')\n",
            "p2 = plt.bar(years, med_area.values, bar_w, bottom=small_area.values, label='Medium (10–55 Ha)', color='#ffbe0b')\n",
            "p3 = plt.bar(years, large_area.values, bar_w, bottom=small_area.values + med_area.values, label='Large (>55 Ha)', color='#fb5607')\n",
            "\n",
            "plt.title('ASGM Mining Footprint by Cluster Size Category (2022–2025)', pad=15)\n",
            "plt.xlabel('Year')\n",
            "plt.ylabel('Total Area (Hectares)')\n",
            "plt.xticks(years)\n",
            "plt.ylim(0, 30000)\n",
            "plt.legend(loc='upper left', frameon=True)\n",
            "plt.grid(True, linestyle='--', alpha=0.6, axis='y')\n",
            "plt.tight_layout()\n",
            "plt.savefig('figures/Plot3_ASGM_Area_by_Size_Category.png', dpi=300)\n",
            "plt.show()"
        ]
    },
    {
        "cell_type": "markdown",
        "metadata": {},
        "source": [
            "## 🔢 4. Number of Clusters by Size Category"
        ]
    },
    {
        "cell_type": "code",
        "execution_count": None,
        "metadata": {},
        "source": [
            "# Plot 4: Number of Clusters by Size Category\n",
            "plt.figure(figsize=(8, 5.5))\n",
            "\n",
            "w = 0.25\n",
            "plt.bar(years - w, small_cnt.values, width=w, label='Small (0.5–10 Ha)', color='#3a86ff')\n",
            "plt.bar(years, med_cnt.values, width=w, label='Medium (10–55 Ha)', color='#ffbe0b')\n",
            "plt.bar(years + w, large_cnt.values, width=w, label='Large (>55 Ha)', color='#fb5607')\n",
            "\n",
            "plt.title('Cluster Frequency by Size Category (2022–2025)', pad=15)\n",
            "plt.xlabel('Year')\n",
            "plt.ylabel('Number of Clusters')\n",
            "plt.xticks(years)\n",
            "plt.legend(loc='upper left', frameon=True)\n",
            "plt.grid(True, linestyle='--', alpha=0.6, axis='y')\n",
            "plt.tight_layout()\n",
            "plt.savefig('figures/Plot4_Cluster_Frequency_by_Size.png', dpi=300)\n",
            "plt.show()"
        ]
    },
    {
        "cell_type": "markdown",
        "metadata": {},
        "source": [
            "## 📋 Table 2. Multi-Source False Positive Elimination Summary (2022–2025)"
        ]
    },
    {
        "cell_type": "code",
        "execution_count": None,
        "metadata": {},
        "source": [
            "# False Positive Pivot Table\n",
            "fp_pivot_area = df_fp.pivot(index='Year', columns='Status_Flag', values='Total_Area_Ha')\n",
            "fp_pivot_area['Total_Noise_Ha'] = fp_pivot_area['PALSU_JALAN'] + fp_pivot_area['PALSU_BUKIT'] + fp_pivot_area['PALSU_SAWAH'] + fp_pivot_area['PALSU_KOTA']\n",
            "fp_pivot_area['Total_Raw_Area_Ha'] = fp_pivot_area['Total_Noise_Ha'] + fp_pivot_area['TAMBANG_ASLI']\n",
            "fp_pivot_area['Noise_Ratio_Pct'] = (fp_pivot_area['Total_Noise_Ha'] / fp_pivot_area['Total_Raw_Area_Ha']) * 100\n",
            "\n",
            "table2 = pd.DataFrame({\n",
            "    'Year': [2022, 2023, 2024, 2025],\n",
            "    'Raw Detected Area (Ha)': fp_pivot_area['Total_Raw_Area_Ha'].map('{:,.2f}'.format),\n",
            "    'Clean ASGM Area (Ha)': fp_pivot_area['TAMBANG_ASLI'].map('{:,.2f}'.format),\n",
            "    'Road Noise (Ha)': fp_pivot_area['PALSU_JALAN'].map('{:,.2f}'.format),\n",
            "    'Cropland Noise (Ha)': fp_pivot_area['PALSU_SAWAH'].map('{:,.2f}'.format),\n",
            "    'Hillslope Noise (Ha)': fp_pivot_area['PALSU_BUKIT'].map('{:,.2f}'.format),\n",
            "    'Urban Noise (Ha)': fp_pivot_area['PALSU_KOTA'].map('{:,.2f}'.format),\n",
            "    'Total Noise Removed (Ha)': fp_pivot_area['Total_Noise_Ha'].map('{:,.2f}'.format),\n",
            "    'Noise Ratio (%)': fp_pivot_area['Noise_Ratio_Pct'].map('{:.2f}%'.format)\n",
            "})\n",
            "\n",
            "display(table2)\n",
            "\n",
            "# Markdown format for copying into paper\n",
            "print('\\n📄 Markdown Code for Paper Insertion:')\n",
            "print(table2.to_markdown(index=False))"
        ]
    },
    {
        "cell_type": "markdown",
        "metadata": {},
        "source": [
            "## 🛡️ 5. Breakdown of Filtered False Positives by Category"
        ]
    },
    {
        "cell_type": "code",
        "execution_count": None,
        "metadata": {},
        "source": [
            "# Plot 5: False Positive Breakdown Stacked Bar\n",
            "plt.figure(figsize=(8, 5.5))\n",
            "\n",
            "b1 = plt.bar(years, fp_pivot_area['PALSU_JALAN'], label='Road Corridor (OSM 2024)', color='#8338ec', width=0.5)\n",
            "b2 = plt.bar(years, fp_pivot_area['PALSU_SAWAH'], bottom=fp_pivot_area['PALSU_JALAN'], label='Cropland / Sawah (Dynamic World)', color='#ff9f1c', width=0.5)\n",
            "b3 = plt.bar(years, fp_pivot_area['PALSU_BUKIT'], bottom=fp_pivot_area['PALSU_JALAN'] + fp_pivot_area['PALSU_SAWAH'], label='Hillside Slope (DEM > 12°)', color='#e71d36', width=0.5)\n",
            "b4 = plt.bar(years, fp_pivot_area['PALSU_KOTA'], bottom=fp_pivot_area['PALSU_JALAN'] + fp_pivot_area['PALSU_SAWAH'] + fp_pivot_area['PALSU_BUKIT'], label='Urban Built-up (ESA 2021)', color='#2ec4b6', width=0.5)\n",
            "\n",
            "for yr in years:\n",
            "    total_noise = fp_pivot_area.loc[yr, 'Total_Noise_Ha']\n",
            "    plt.text(yr, total_noise + 80, f'{total_noise:,.0f} Ha', ha='center', fontweight='bold', fontsize=9.5)\n",
            "\n",
            "plt.title('Eliminated False Positive Footprint by Filter Category (2022–2025)', pad=15)\n",
            "plt.xlabel('Year')\n",
            "plt.ylabel('Eliminated Noise (Hectares)')\n",
            "plt.xticks(years)\n",
            "plt.ylim(0, 5000)\n",
            "plt.legend(loc='upper right', frameon=True)\n",
            "plt.grid(True, linestyle='--', alpha=0.6, axis='y')\n",
            "plt.tight_layout()\n",
            "plt.savefig('figures/Plot5_False_Positive_Breakdown.png', dpi=300)\n",
            "plt.show()"
        ]
    },
    {
        "cell_type": "markdown",
        "metadata": {},
        "source": [
            "## ⚖️ 6. Raw Unfiltered vs. Post-Processed Clean ASGM Area Comparison"
        ]
    },
    {
        "cell_type": "code",
        "execution_count": None,
        "metadata": {},
        "source": [
            "# Plot 6: Raw vs Clean Comparison\n",
            "plt.figure(figsize=(8, 5.5))\n",
            "\n",
            "w = 0.35\n",
            "r1 = plt.bar(years - w/2, fp_pivot_area['Total_Raw_Area_Ha'], width=w, label='Raw ASGM (Unfiltered)', color='#9e9e9e', alpha=0.9)\n",
            "r2 = plt.bar(years + w/2, fp_pivot_area['TAMBANG_ASLI'], width=w, label='Clean ASGM (Post-Processed)', color='#2e7d32', alpha=0.9)\n",
            "\n",
            "for yr in years:\n",
            "    raw_val = fp_pivot_area.loc[yr, 'Total_Raw_Area_Ha']\n",
            "    clean_val = fp_pivot_area.loc[yr, 'TAMBANG_ASLI']\n",
            "    red_pct = fp_pivot_area.loc[yr, 'Noise_Ratio_Pct']\n",
            "    plt.text(yr - w/2, raw_val + 400, f'{raw_val:,.0f}', ha='center', fontsize=9, color='#616161')\n",
            "    plt.text(yr + w/2, clean_val + 400, f'{clean_val:,.0f}', ha='center', fontweight='bold', fontsize=9, color='#2e7d32')\n",
            "\n",
            "plt.title('Comparison of Raw Unfiltered vs. Clean ASGM Extent (2022–2025)', pad=15)\n",
            "plt.xlabel('Year')\n",
            "plt.ylabel('Spatial Extent (Hectares)')\n",
            "plt.xticks(years)\n",
            "plt.ylim(0, 33000)\n",
            "plt.legend(loc='upper left', frameon=True)\n",
            "plt.grid(True, linestyle='--', alpha=0.6, axis='y')\n",
            "plt.tight_layout()\n",
            "plt.savefig('figures/Plot6_Raw_vs_Clean_Comparison.png', dpi=300)\n",
            "plt.show()"
        ]
    }
]

notebook = {
    "cells": cells,
    "metadata": {
        "language_info": {
            "name": "python",
            "version": "3.12"
        },
        "kernelspec": {
            "display_name": "Python 3",
            "language": "python",
            "name": "python3"
        }
    },
    "nbformat": 4,
    "nbformat_minor": 5
}

with open(nb_path, "w", encoding="utf-8") as f:
    json.dump(notebook, f, indent=1)

print(f"✅ Clean notebook built at: {nb_path}")
