import React from 'react';
import { useLang } from './i18n/LanguageProvider';
import Pixel from './Pixel';
import { PIXEL_SPARKLE } from './pixels';
import { TIERS } from './game';

// A pet's rarity: one sparkle for Common, two for Rare, three for Legendary. The word
// is the label, so a screen reader hears "Rare" rather than three pictures; `withName`
// writes it out as well, for the hatch card, where there is room to say it.
export default function TierBadge({ tier, size = 7, withName = false }) {
  const { t } = useLang();
  if (!tier) return null;
  const count = TIERS.indexOf(tier) + 1;
  const name = t(`tier.${tier}`);
  return (
    <span className={`dt-tier dt-tier-${tier}`} data-tier={tier} role="img" aria-label={name} title={name}>
      {Array.from({ length: count }, (_, i) => <Pixel key={i} sprite={PIXEL_SPARKLE} size={size} />)}
      {withName && <span className="dt-tier-name" aria-hidden="true">{name}</span>}
    </span>
  );
}
