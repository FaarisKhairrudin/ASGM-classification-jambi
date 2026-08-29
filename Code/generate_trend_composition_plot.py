#!/usr/bin/env python3
"""
=============================================================================
generate_trend_composition_plot.py
Modular Visualizer for Spatiotemporal ASGM Dynamics (Jambi & Kalimantan Tengah)
Generates:
1. Publication-ready High-Res PNG (Matplotlib, 300 DPI)
2. Interactive HTML (Plotly)
=============================================================================
"""

import os
import argparse
import pandas as pd
import numpy as np
import matplotlib.pyplot as plt
import plotly.graph_objects as go
from plotly.subplots import make_subplots
import plotly.io as pio

def generate_plots(csv_path, province_name="Jambi", output_dir=None):
    if output_dir is None:
        output_dir = os.path.join(os.path.dirname(csv_path), "figures")
    os.makedirs(output_dir, exist_ok=True)
    
    print(f"📂 Loading dataset from: {csv_path}")
    df = pd.read_csv(csv_path)
    
    # Standardize size category column names
    area_pivot = df.pivot(index='Year', columns='Size_Category', values='Clean_Area_Ha')
    poly_pivot = df.pivot(index='Year', columns='Size_Category', values='Clean_Polygons')
    
    years = area_pivot.index.tolist()
    
    # Identify small, medium, large columns dynamically
    small_col = [c for c in area_pivot.columns if 'Small' in c or '0.5' in c][0]
    med_col   = [c for c in area_pivot.columns if 'Medium' in c or '10' in c][0]
    large_col = [c for c in area_pivot.columns if 'Large' in c or '55' in c][0]
    
    small_area = area_pivot[small_col].values
    med_area   = area_pivot[med_col].values
    large_area = area_pivot[large_col].values
    total_area = small_area + med_area + large_area
    
    small_poly = poly_pivot[small_col].values
    med_poly   = poly_pivot[med_col].values
    large_poly = poly_pivot[large_col].values
    total_poly = small_poly + med_poly + large_poly
    
    # Colors matching the publication palette
    c_small = '#83a8be'   # Slate Soft Blue (Bottom)
    c_med   = '#b8c9d3'   # Light Slate (Middle)
    c_large = '#dfe8ee'   # Very Pale Slate (Top)
    c_line  = '#1f77b4'   # Solid Navy Line
    
    # -------------------------------------------------------------------------
    # 1. GENERATE MATPLOTLIB FIGURE (300 DPI)
    # -------------------------------------------------------------------------
    plt.style.use('default')
    plt.rcParams['font.family'] = 'DejaVu Sans'
    
    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(12.8, 4.8), dpi=300)
    
    # Subplot 1: Area Trends
    ax1.fill_between(years, 0, small_area, color=c_small, label='Small area', alpha=0.95)
    ax1.fill_between(years, small_area, small_area + med_area, color=c_med, label='Medium area', alpha=0.95)
    ax1.fill_between(years, small_area + med_area, total_area, color=c_large, label='Large area', alpha=0.95)
    ax1.plot(years, total_area, color=c_line, marker='o', linewidth=1.8, markersize=5.5, 
             markerfacecolor='white', markeredgecolor=c_line, markeredgewidth=1.6, label='Total area')
    
    max_area_val = max(total_area) * 1.15
    ax1.set_title(f'ASGM Area Trends in {province_name} ({min(years)}–{max(years)})', fontsize=12, pad=12, color='#2c3e50')
    ax1.set_xlabel('Year', fontsize=10.5, labelpad=8, color='#4a5568')
    ax1.set_ylabel('Area (ha)', fontsize=10.5, labelpad=8, color='#4a5568')
    ax1.set_xticks(years)
    ax1.set_ylim(0, max_area_val)
    ax1.yaxis.set_major_formatter('{x:,.0f}')
    ax1.grid(True, linestyle='-', alpha=0.35, color='#e2e8f0')
    ax1.set_axisbelow(True)
    for spine in ['top', 'right', 'left', 'bottom']:
        ax1.spines[spine].set_color('#e2e8f0')
        
    # Subplot 2: Cluster Composition
    ax2.fill_between(years, 0, small_poly, color=c_small, label='Small clusters', alpha=0.95)
    ax2.fill_between(years, small_poly, small_poly + med_poly, color=c_med, label='Medium clusters', alpha=0.95)
    ax2.fill_between(years, small_poly + med_poly, total_poly, color=c_large, label='Large clusters', alpha=0.95)
    ax2.plot(years, total_poly, color=c_line, marker='o', linewidth=1.8, markersize=5.5, 
             markerfacecolor='white', markeredgecolor=c_line, markeredgewidth=1.6, label='Total clusters')
    
    max_poly_val = max(total_poly) * 1.15
    ax2.set_title('Cluster Composition by Size', fontsize=12, pad=12, color='#2c3e50')
    ax2.set_xlabel('Year', fontsize=10.5, labelpad=8, color='#4a5568')
    ax2.set_ylabel('Clusters', fontsize=10.5, labelpad=8, color='#4a5568')
    ax2.set_xticks(years)
    ax2.set_ylim(0, max_poly_val)
    ax2.yaxis.set_major_formatter('{x:,.0f}')
    ax2.grid(True, linestyle='-', alpha=0.35, color='#e2e8f0')
    ax2.set_axisbelow(True)
    for spine in ['top', 'right', 'left', 'bottom']:
        ax2.spines[spine].set_color('#e2e8f0')
        
    # Bottom Horizontal Legends
    h1, l1 = ax1.get_legend_handles_labels()
    order = [3, 2, 1, 0]  # Total, Large, Medium, Small
    ax1.legend([h1[i] for i in order], [l1[i] for i in order],
               loc='upper center', bbox_to_anchor=(0.5, -0.16), ncol=4, frameon=False, fontsize=8.5)
    
    h2, l2 = ax2.get_legend_handles_labels()
    ax2.legend([h2[i] for i in order], [l2[i] for i in order],
               loc='upper center', bbox_to_anchor=(0.5, -0.16), ncol=4, frameon=False, fontsize=8.5)
    
    plt.subplots_adjust(bottom=0.22, wspace=0.25)
    
    clean_prov_name = province_name.replace(' ', '_')
    png_path = os.path.join(output_dir, f"ASGM_{clean_prov_name}_Trends_and_Composition.png")
    plt.savefig(png_path, dpi=300, bbox_inches='tight')
    plt.close()
    print(f"📊 [Matplotlib PNG Saved] -> {png_path}")
    
    # -------------------------------------------------------------------------
    # 2. GENERATE PLOTLY FIGURE (INTERACTIVE HTML)
    # -------------------------------------------------------------------------
    pio.templates.default = "plotly_white"
    c_s_plotly = 'rgb(132, 169, 192)'
    c_m_plotly = 'rgb(180, 197, 209)'
    c_l_plotly = 'rgb(223, 231, 237)'
    
    fig_plotly = make_subplots(
        rows=1, cols=2, 
        subplot_titles=(f'ASGM Area Trends in {province_name} ({min(years)}–{max(years)})', 'Cluster Composition by Size'),
        horizontal_spacing=0.12
    )
    
    # Subplot 1
    fig_plotly.add_trace(go.Scatter(x=years, y=small_area.tolist(), name='Small area', stackgroup='area', fillcolor=c_s_plotly, line=dict(color=c_s_plotly, width=0.5)), row=1, col=1)
    fig_plotly.add_trace(go.Scatter(x=years, y=med_area.tolist(), name='Medium area', stackgroup='area', fillcolor=c_m_plotly, line=dict(color=c_m_plotly, width=0.5)), row=1, col=1)
    fig_plotly.add_trace(go.Scatter(x=years, y=large_area.tolist(), name='Large area', stackgroup='area', fillcolor=c_l_plotly, line=dict(color=c_l_plotly, width=0.5)), row=1, col=1)
    fig_plotly.add_trace(go.Scatter(x=years, y=total_area.tolist(), name='Total area', mode='lines+markers', line=dict(color=c_line, width=2), marker=dict(color='white', size=6, line=dict(color=c_line, width=1.5))), row=1, col=1)
    
    # Subplot 2
    fig_plotly.add_trace(go.Scatter(x=years, y=small_poly.tolist(), name='Small clusters', stackgroup='poly', fillcolor=c_s_plotly, line=dict(color=c_s_plotly, width=0.5)), row=1, col=2)
    fig_plotly.add_trace(go.Scatter(x=years, y=med_poly.tolist(), name='Medium clusters', stackgroup='poly', fillcolor=c_m_plotly, line=dict(color=c_m_plotly, width=0.5)), row=1, col=2)
    fig_plotly.add_trace(go.Scatter(x=years, y=large_poly.tolist(), name='Large clusters', stackgroup='poly', fillcolor=c_l_plotly, line=dict(color=c_l_plotly, width=0.5)), row=1, col=2)
    fig_plotly.add_trace(go.Scatter(x=years, y=total_poly.tolist(), name='Total clusters', mode='lines+markers', line=dict(color=c_line, width=2), marker=dict(color='white', size=6, line=dict(color=c_line, width=1.5))), row=1, col=2)
    
    fig_plotly.update_layout(
        template='plotly_white',
        height=430,
        width=950,
        margin=dict(l=60, r=40, t=60, b=80),
        legend=dict(orientation='h', yanchor='top', y=-0.20, xanchor='center', x=0.5, font=dict(size=10.5)),
        font=dict(family='DejaVu Sans, Arial, sans-serif', size=11, color='#2c3e50')
    )
    
    fig_plotly.update_xaxes(title_text='Year', tickmode='array', tickvals=years, showgrid=True, gridcolor='#f0f0f0')
    fig_plotly.update_yaxes(title_text='Area (ha)', row=1, col=1, range=[0, max_area_val], showgrid=True, gridcolor='#f0f0f0')
    fig_plotly.update_yaxes(title_text='Clusters', row=1, col=2, range=[0, max_poly_val], showgrid=True, gridcolor='#f0f0f0')
    
    html_path = os.path.join(output_dir, f"ASGM_{clean_prov_name}_Trends_Interactive.html")
    fig_plotly.write_html(html_path)
    print(f"🌐 [Plotly HTML Saved]    -> {html_path}")
    
    return png_path, html_path

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Generate ASGM Spatiotemporal Trend & Composition Plots")
    parser.add_argument("--csv", type=str, default="/mnt/Data/02_Projek/Research_Dosen/illegal-mining-classification/ValidationProject/Code/jambi/Analyse/ASGM_Jambi_Clean_Mining_Stats_2022_2025.csv", help="Path to Clean Mining Stats CSV")
    parser.add_argument("--province", type=str, default="Jambi", help="Province name (e.g. Jambi or Central Kalimantan)")
    parser.add_argument("--outdir", type=str, default=None, help="Output directory for figures")
    args = parser.parse_args()
    
    generate_plots(args.csv, args.province, args.outdir)
