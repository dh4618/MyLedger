import React from 'react';
import { useLang } from './i18n/LanguageProvider';
import Pixel from './Pixel';
import { MYSTERY_EGG, PIXEL_STAR, PIXEL_STAR_SMALL } from './pixels';
import { FOR_SALE } from './items';
import { thumbOf } from './room';
import { useTheme } from './ThemeProvider';
import { stars, isOwned, eggsLeft, eggBlock, EGG_PRICE, MAX_EGGS } from './game';

// The art on a shop row, at the largest whole scale that fits the box.
//
// Whole numbers because everything else in here is: pixel art at 3.1x has soft
// edges, and the one thing this app will not do is blur its own pixels. Anything
// taller than the box is cropped to its middle rather than squashed — a wallpaper
// swatch is a window onto the paper, not the whole roll shrunk to a thumbnail.
const THUMB = 56;
function ItemArt({ thumb, label }) {
  const scale = Math.max(1, Math.floor(THUMB / Math.max(thumb.w, thumb.h)));
  return (
    <div className="dt-shop-art" role="img" aria-label={label}>
      <div
        className="dt-shop-art-inner"
        style={{ width: thumb.w * scale, height: thumb.h * scale, backgroundImage: `url(${thumb.art})` }}
      />
    </div>
  );
}

// What stars are for. It was a section at the bottom of the Pet tab, below the room,
// the slot and the collection — which put the one thing you spend stars on furthest
// from the counter that shows them. It is its own tab now, and tapping that counter
// is how you get here.
//
// The balance is shown large at the top rather than only in the header: this is the
// page where the number is the point, and the header's copy is a glance.
//
// Furniture rows come from the catalogue in src/items.js, not from this file. A new
// wallpaper or a second nest appears here, priced and named, without this component
// being touched — which is the point of the catalogue.
export default function StorePanel({ game, total, onBuy, onBuyItem }) {
  const { t } = useLang();
  const { themeId } = useTheme();
  const { balance } = stars(game, total);
  const spaces = eggsLeft(game);
  // An egg is only sold while there is a new pet for it to hold.
  const block = eggBlock(game);
  const canBuy = !block && spaces > 0 && balance >= EGG_PRICE;

  return (
    <div className="dt-page">
      <div className="dt-stars">
        <Pixel sprite={PIXEL_STAR} size={18} />
        <span className="dt-stars-count">{balance}</span>
        <span className="dt-stars-label">{t('game.starsLabel')}</span>
      </div>
      <div className="dt-hint" style={{ marginTop: 0 }}>{t('game.starsHint')}</div>

      <div className="dt-field-label" style={{ marginTop: 20 }}>{t('game.store')}</div>
      {/* What a row sells, named in the markup: there is more than one row now, and
          "the second button on the page" is a brittle way for anything — a test, a
          screen reader's rotor, a person in a debugger — to say "the egg". */}
      <div className="dt-shop-card" data-buy="egg">
        <Pixel sprite={MYSTERY_EGG} size={56} label={t('game.mysteryEgg')} className="dt-mystery" />
        <div className="dt-shop-body">
          <div className="dt-raise-name">{t('game.mysteryEgg')}</div>
          {/* The cap, in the open. A limit you only meet when the button stops
              working is a limit that feels like a fault. */}
          <div className="dt-shop-meta">{t('game.eggSpaces', { n: spaces, max: MAX_EGGS })}</div>
        </div>
        <button className="dt-buy-btn" disabled={!canBuy} onClick={onBuy}>
          <Pixel sprite={PIXEL_STAR_SMALL} size={14} /> {EGG_PRICE}
        </button>
      </div>
      {/* Three reasons the button can be off, and they want different words: there is
          no new pet for an egg to hold, the shelf is full, or you are short. In that
          order — neither stars nor room will help the first, and stars won't help the
          second. The first says what to do to find more. */}
      {block ? (
        <div className="dt-hint" style={{ marginTop: 6 }} data-egg-block={block.reason}>
          {block.reason === 'rare'
            ? t(block.need === 1 ? 'game.eggRareOne' : 'game.eggRare', { n: block.need })
            : t(`game.egg${block.reason[0].toUpperCase()}${block.reason.slice(1)}`)}
        </div>
      ) : spaces === 0 ? (
        <div className="dt-hint" style={{ marginTop: 6 }}>{t('game.eggsFull', { max: MAX_EGGS })}</div>
      ) : balance < EGG_PRICE ? (
        <div className="dt-hint" style={{ marginTop: 6 }}>
          {t('game.needMore', { n: EGG_PRICE - balance })}
        </div>
      ) : null}
      {/* Where a bought egg goes, since it does not appear on this page. */}
      <div className="dt-hint" style={{ marginTop: 14 }}>{t('game.storeHint')}</div>

      {/* ---- the room ----
          Everything in the catalogue with a price, in catalogue order. */}
      {FOR_SALE.length > 0 && (
        <>
          <div className="dt-field-label" style={{ marginTop: 20 }}>{t('game.furniture')}</div>
          <div className="dt-hint" style={{ marginTop: 0, marginBottom: 10 }}>{t('game.furnitureHint')}</div>
          {FOR_SALE.map((item) => {
            const owned = isOwned(game, item.id);
            const thumb = thumbOf(item.id, themeId);
            const name = t(`item.${item.id}`);
            return (
              <div key={item.id} className="dt-shop-card" data-buy={item.id}>
                {thumb && <ItemArt thumb={thumb} label={name} />}
                <div className="dt-shop-body">
                  <div className="dt-raise-name">{name}</div>
                  <div className="dt-shop-meta">{t(`slot.${item.slot}`)}</div>
                </div>
                {/* Bought once. There is no selling it back and no second copy to
                    own, so an owned row is a label rather than a dead button. */}
                {owned ? (
                  <div className="dt-shop-owned">{t('game.owned')}</div>
                ) : (
                  <button
                    className="dt-buy-btn"
                    disabled={balance < item.price}
                    onClick={() => onBuyItem(item.id)}
                  >
                    <Pixel sprite={PIXEL_STAR_SMALL} size={14} /> {item.price}
                  </button>
                )}
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}
