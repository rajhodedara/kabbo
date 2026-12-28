import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

export const DEFAULT_WCAG_TAGS = [
  'wcag2a',
  'wcag2aa',
  'wcag21a',
  'wcag21aa',
  'wcag22a',
  'wcag22aa',
] as const;

export type AxeResults = Awaited<ReturnType<AxeBuilder['analyze']>>;
export type AxeResultItem = AxeResults['violations'][number];

export interface A11yScanOptions {
  tags?: readonly string[];
  include?: readonly string[];
  exclude?: readonly string[];
  disableRules?: readonly string[];
}

export async function runA11yScan(
  page: Page,
  options: A11yScanOptions = {},
): Promise<AxeResults> {
  const tags = [...(options.tags ?? DEFAULT_WCAG_TAGS)];
  let builder = new AxeBuilder({ page }).withTags(tags);

  for (const selector of options.include ?? []) {
    builder = builder.include(selector);
  }
  for (const selector of options.exclude ?? []) {
    builder = builder.exclude(selector);
  }
  if (options.disableRules && options.disableRules.length > 0) {
    builder = builder.disableRules([...options.disableRules]);
  }

  return builder.analyze();
}

export function formatAxeItems(
  label: string,
  items: readonly AxeResultItem[],
): string {
  if (items.length === 0) {
    return `${label}: 0`;
  }

  const lines: string[] = [`${label}: ${items.length}`];
  for (const item of items) {
    const wcagTags = item.tags.filter((t) => t.startsWith('wcag')).join(', ');
    lines.push(
      `  - [${item.impact ?? 'unknown'}] ${item.id} (${wcagTags || 'no-wcag-tag'}): ${item.help}`,
    );
    lines.push(`    Help: ${item.helpUrl}`);
    for (const node of item.nodes) {
      const target = node.target.map((t) => String(t)).join(' > ');
      lines.push(`    Target: ${target}`);
      if (node.failureSummary) {
        const summary = node.failureSummary.replace(/\s+/g, ' ').trim();
        lines.push(`    Summary: ${summary}`);
      }
    }
  }
  return lines.join('\n');
}

export function formatAxeReport(surface: string, results: AxeResults): string {
  return [
    `=== Accessibility Scan: ${surface} ===`,
    `URL: ${results.url}`,
    `Engine: ${results.testEngine.name} ${results.testEngine.version}`,
    `Passes: ${results.passes.length}, Inapplicable: ${results.inapplicable.length}`,
    formatAxeItems('Violations', results.violations),
    formatAxeItems('Incomplete (needs manual review)', results.incomplete),
  ].join('\n');
}
