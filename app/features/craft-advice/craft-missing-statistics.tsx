import type { ReactNode } from 'react';
import { Overlay } from '../../ui/overlay';
import { StatisticsIcon } from '../../ui/statistics-icon';
import type { WantedCraftItem } from '../../domain/runes/craft-advice/rune-craft-recommendations';

/** One line of the filter panel as it stood when the overlay opened: `Grade` · `Any`. */
export type CraftStatisticsCriterion = { label: string; value: string };

/**
 * What's missing, counted per item, over its own overlay.
 *
 * **A button and an overlay, not a box beside the filters.** The box took a third
 * column of the panel and squeezed the filters into two narrow tracks, so this
 * view alone did not look like its siblings; and ten fixed rows cut the list
 * short. Here the whole list is read at once, and the filters it was counted
 * under head it, because a tally means nothing without the rows it was taken
 * from. The figures are the page's own: the same filtered rows the rankings
 * show (`wantedCraftItems`), never a second reading.
 */
export function CraftMissingStatistics({ criteria, wanted, item, format, score, onClose }: {
  criteria: readonly CraftStatisticsCriterion[];
  /** Every absent item some shown rune names, in the order `wantedCraftItems` gives. */
  wanted: readonly WantedCraftItem[];
  /** Names one item as the rankings' cards do. */
  item: (entry: WantedCraftItem) => ReactNode;
  format: (value: number) => string;
  score: (value: number) => string;
  onClose: () => void;
}) {
  const runes = wanted.reduce((total, entry) => total + entry.runes, 0);
  return <Overlay labelledBy="craft-statistics-title" className="craft-statistics-overlay" onClose={onClose}>
    <header className="overlay-head game-statistics-head craft-statistics-head">
      <div className="overlay-identity">
        <p className="game-statistics-eyebrow"><StatisticsIcon />What&apos;s missing</p>
        <h2 id="craft-statistics-title" className="overlay-hero-name">Most wanted</h2>
      </div>
      <dl className="overlay-facts">
        <div><dt>Items lacking</dt><dd>{format(wanted.length)}</dd></div>
        <div><dt>Runes lifted</dt><dd>{format(runes)}</dd></div>
      </dl>
    </header>

    <div className="overlay-body game-statistics-body">
      <section className="overlay-block" aria-labelledby="craft-statistics-filters">
        <header className="overlay-block-head"><h3 id="craft-statistics-filters" className="overlay-block-title">Filters</h3></header>
        <dl className="game-statistics-card craft-statistics-criteria">
          {criteria.map((criterion) => <div key={criterion.label}>
            <dt>{criterion.label}</dt>
            <dd title={criterion.value}>{criterion.value}</dd>
          </div>)}
        </dl>
      </section>

      <section className="overlay-block" aria-labelledby="craft-statistics-wanted">
        <header className="overlay-block-head"><h3 id="craft-statistics-wanted" className="overlay-block-title">Items your box lacks</h3></header>
        <div className="game-statistics-card">
          {wanted.length ? <table className="craft-statistics-table">
            <thead><tr>
              <th scope="col">Item</th>
              <th scope="col" title="Runes for which this is the best item you lack">Runes</th>
              <th scope="col" title="Its largest gain on one of those runes, beyond your box's best">Best gain</th>
            </tr></thead>
            <tbody>{wanted.map((entry, at) => <tr key={entry.item.id} data-lead={at === 0 || undefined}>
              <td>{item(entry)}</td>
              <td>{format(entry.runes)}</td>
              <td>+{score(entry.topGain)}</td>
            </tr>)}</tbody>
          </table> : <p className="overlay-empty">Your box already holds the best item for every rune these filters show.</p>}
        </div>
      </section>
    </div>
  </Overlay>;
}
