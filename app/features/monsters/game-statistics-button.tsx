import type { MouseEvent } from 'react';
import { Button, InlineButton } from '../../ui/button';
import type { ButtonSize } from '../../ui/button';
import { StatisticsIcon } from '../../ui/statistics-icon';

/** Opens the game's statistics for one monster over the page, returning focus to `opener` on close. */
export type OpenMonsterStatistics = (masterId: string, opener: HTMLElement) => void;

/**
 * The one way into a monster's game statistics, so the profile and Rune
 * Optimization offer it in the same words and open it the same way.
 */
export function GameStatisticsButton({ masterId, name, size = 'regular', inline = false, className, onOpen }: {
  /** Undefined while no monster is chosen: the button stays, unavailable, so nothing beside it moves. */
  masterId: string | undefined;
  name: string;
  size?: ButtonSize;
  /** The small boxed word that sits beside a name, where a full button would crowd it. */
  inline?: boolean;
  className?: string;
  onOpen: OpenMonsterStatistics;
}) {
  const props = {
    className: ['game-statistics-button', className].filter(Boolean).join(' '),
    disabled: masterId === undefined,
    'aria-haspopup': 'dialog' as const,
    'aria-label': name === '' ? 'Statistics' : `Statistics for ${name}`,
    onClick: (event: MouseEvent<HTMLButtonElement>) => { if (masterId !== undefined) onOpen(masterId, event.currentTarget); },
  };
  const face = <span className="game-statistics-button-face"><StatisticsIcon /><span>Statistics</span></span>;
  return inline ? <InlineButton {...props}>{face}</InlineButton> : <Button size={size} {...props}>{face}</Button>;
}
