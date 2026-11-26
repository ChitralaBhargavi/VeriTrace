import { Component, Input } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { InteractiveChartModel } from '../models/analytics.model';

@Component({
  selector: 'app-interactive-chart',
  styleUrl: './interactive-chart.component.scss',
  imports: [DecimalPipe],
  standalone: true,
  template: `
    @if (chart.labels.length && chart.series.length) {
      <div class="interactive-chart" (pointerleave)="hideTooltip()">
        <div class="chart-svg-wrap">
          <svg class="chart-svg" viewBox="0 0 800 330" role="img" [attr.aria-label]="ariaLabel">
            @if (chart.kind === 'bar') {
              <line x1="42" y1="268" x2="786" y2="268" class="chart-axis"></line>
              @for (label of chart.labels; track $index; let i = $index) {
                @for (series of chart.series; track series.name; let s = $index) {
                  <rect
                    [attr.x]="barX(i, s)"
                    [attr.y]="barY(series.values[i])"
                    [attr.width]="barWidth"
                    [attr.height]="barHeight(series.values[i])"
                    [attr.fill]="series.color"
                    rx="5"
                    tabindex="0"
                    [attr.aria-label]="tooltipText(i, s)"
                    (pointerenter)="showTooltip($event, i, s)"
                    (focus)="showFocusTooltip(i, s)"
                    (blur)="hideTooltip()"
                  ></rect>
                }
                <text [attr.x]="labelX(i)" y="294" text-anchor="middle" class="chart-label">{{ shortLabel(label) }}</text>
              }
            } @else if (chart.kind === 'line') {
              <line x1="42" y1="268" x2="786" y2="268" class="chart-axis"></line>
              @for (series of chart.series; track series.name; let s = $index) {
                <polyline [attr.points]="linePoints(series.values)" fill="none" [attr.stroke]="series.color" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"></polyline>
                @for (label of chart.labels; track $index; let i = $index) {
                  <circle
                    [attr.cx]="labelX(i)"
                    [attr.cy]="barY(series.values[i])"
                    r="7"
                    [attr.fill]="series.color"
                    class="chart-point"
                    tabindex="0"
                    [attr.aria-label]="tooltipText(i, s)"
                    (pointerenter)="showTooltip($event, i, s)"
                    (focus)="showFocusTooltip(i, s)"
                    (blur)="hideTooltip()"
                  ></circle>
                }
              }
              @for (label of chart.labels; track $index; let i = $index) {
                <text [attr.x]="labelX(i)" y="294" text-anchor="middle" class="chart-label">{{ shortLabel(label) }}</text>
              }
            } @else {
              @for (label of chart.labels; track $index; let i = $index) {
                <path
                  [attr.d]="donutPath(i)"
                  [attr.fill]="segmentColor(i)"
                  class="chart-donut-segment"
                  tabindex="0"
                  [attr.aria-label]="donutTooltip(i)"
                  (pointerenter)="showDonutTooltip($event, i)"
                  (focus)="showDonutFocusTooltip(i)"
                  (blur)="hideTooltip()"
                ></path>
              }
              <text x="400" y="156" text-anchor="middle" class="donut-total">{{ total | number:'1.0-1' }}</text>
              <text x="400" y="181" text-anchor="middle" class="donut-caption">{{ chart.unit || 'products' }}</text>
            }
          </svg>
        </div>
        <div class="chart-legend">
          @if (chart.kind === 'doughnut') {
            @for (label of chart.labels; track label; let i = $index) {
              <span><i [style.backgroundColor]="segmentColor(i)"></i>{{ label }} ({{ chart.series[0].values[i] }})</span>
            }
          } @else {
            @for (series of chart.series; track series.name) { <span><i [style.backgroundColor]="series.color"></i>{{ series.name }}</span> }
          }
        </div>
        @if (tooltip) {
          <div class="chart-tooltip" role="status" [style.left.px]="tooltipX" [style.top.px]="tooltipY">{{ tooltip }}</div>
        }
      </div>
    } @else {
      <div class="chart-empty">No records match the selected filters.</div>
    }
  `,
})
export class InteractiveChartComponent {
  @Input({ required: true }) chart!: InteractiveChartModel;
  @Input() ariaLabel = 'Interactive data chart';

  protected tooltip = '';
  protected tooltipX = 0;
  protected tooltipY = 0;
  protected readonly barWidth = 28;
  protected readonly colors = ['#19764f', '#63a77b', '#d2a23b', '#bd6252', '#6682a0', '#8e75a6', '#53a8a0'];

  protected get total(): number {
    return this.chart.series[0]?.values.reduce((sum, value) => sum + value, 0) ?? 0;
  }

  protected get maxValue(): number {
    const max = Math.max(...this.chart.series.flatMap((series) => series.values), 0);
    return max > 0 ? max * 1.15 : 1;
  }

  protected labelX(index: number): number {
    return 56 + (index + 0.5) * (730 / Math.max(this.chart.labels.length, 1));
  }

  protected barX(index: number, seriesIndex: number): number {
    const groupWidth = Math.min(92, (730 / Math.max(this.chart.labels.length, 1)) * 0.75);
    const seriesCount = this.chart.series.length;
    return this.labelX(index) - groupWidth / 2 + seriesIndex * (groupWidth / seriesCount) + 3;
  }

  protected barY(value: number): number {
    return 250 - (value / this.maxValue) * 205;
  }

  protected barHeight(value: number): number {
    return Math.max(0, 250 - this.barY(value));
  }

  protected linePoints(values: number[]): string {
    return values.map((value, index) => `${this.labelX(index)},${this.barY(value)}`).join(' ');
  }

  protected shortLabel(label: string): string {
    return label.length > 15 ? `${label.slice(0, 13)}…` : label;
  }

  protected segmentColor(index: number): string {
    return this.colors[index % this.colors.length];
  }

  protected donutPath(index: number): string {
    const values = this.chart.series[0]?.values ?? [];
    const sum = this.total;
    if (sum <= 0) return '';
    const start = values.slice(0, index).reduce((total, value) => total + value, 0) / sum * Math.PI * 2 - Math.PI / 2;
    const end = start + (values[index] / sum) * Math.PI * 2;
    const x1 = 400 + 95 * Math.cos(start);
    const y1 = 145 + 95 * Math.sin(start);
    const x2 = 400 + 95 * Math.cos(end);
    const y2 = 145 + 95 * Math.sin(end);
    const ix1 = 400 + 55 * Math.cos(end);
    const iy1 = 145 + 55 * Math.sin(end);
    const ix2 = 400 + 55 * Math.cos(start);
    const iy2 = 145 + 55 * Math.sin(start);
    const largeArc = end - start > Math.PI ? 1 : 0;
    return `M ${x1} ${y1} A 95 95 0 ${largeArc} 1 ${x2} ${y2} L ${ix1} ${iy1} A 55 55 0 ${largeArc} 0 ${ix2} ${iy2} Z`;
  }

  protected tooltipText(pointIndex: number, seriesIndex: number): string {
    const series = this.chart.series[seriesIndex];
    const label = this.chart.labels[pointIndex];
    const value = series?.values[pointIndex] ?? 0;
    const details = this.chart.details?.[pointIndex];
    return [
      label,
      `${series?.name ?? 'Value'}: ${value.toFixed(1)}${this.chart.unit ? ` ${this.chart.unit}` : ''}`,
      ...(this.chart.series.length > 1
        ? [`Comparison: ${this.chart.series.map((item) => `${item.name}: ${(item.values[pointIndex] ?? 0).toFixed(1)}${this.chart.unit ? ` ${this.chart.unit}` : ''}`).join(' · ')}`]
        : []),
      ...(details ? [details] : []),
    ].join('\n');
  }

  protected donutTooltip(index: number): string {
    const value = this.chart.series[0]?.values[index] ?? 0;
    const percentage = this.total > 0 ? (value / this.total) * 100 : 0;
    const unit = this.chart.unit ?? 'products';
    const label = this.chart.labels[index];
    const details = this.chart.details?.[index];
    return [
      `${label}`,
      `${unit === 'products' ? 'Products' : 'Value'}: ${value.toFixed(unit === 'products' ? 0 : 1)} ${unit}`,
      `Percentage: ${percentage.toFixed(1)}%`,
      ...(details ? [details] : []),
    ].join('\n');
  }

  protected showTooltip(event: PointerEvent, index: number, seriesIndex: number): void {
    this.positionTooltip(event);
    this.tooltip = this.tooltipText(index, seriesIndex);
  }

  protected showDonutTooltip(event: PointerEvent, index: number): void {
    this.positionTooltip(event);
    this.tooltip = this.donutTooltip(index);
  }

  protected showFocusTooltip(index: number, seriesIndex: number): void {
    this.tooltipX = 12;
    this.tooltipY = 12;
    this.tooltip = this.tooltipText(index, seriesIndex);
  }

  protected showDonutFocusTooltip(index: number): void {
    this.tooltipX = 12;
    this.tooltipY = 12;
    this.tooltip = this.donutTooltip(index);
  }

  protected hideTooltip(): void {
    this.tooltip = '';
  }

  private positionTooltip(event: PointerEvent): void {
    const rect = (event.currentTarget as SVGElement).ownerSVGElement?.getBoundingClientRect();
    if (!rect) return;
    this.tooltipX = Math.min(Math.max(event.clientX - rect.left + 12, 8), Math.max(8, rect.width - 288));
    this.tooltipY = Math.min(Math.max(event.clientY - rect.top + 10, 8), Math.max(8, rect.height - 185));
  }
}
