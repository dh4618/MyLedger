import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { useLang } from './i18n/LanguageProvider';
import Pixel from './Pixel';
import { PIXEL_STAR, PIXEL_STAR_SMALL, PIXEL_CHEST, PIXEL_CHEST_OPEN, spriteFor } from './pixels';
import { QUEST, BONUS_STARS } from './game';

// The daily quest: tick tasks, reach a milestone, collect its stars. Three pieces:
//
//   QuestRing     today's progress, drawn round the star in the header's counter
//   QuestSheet    the quest itself, opened from that counter
//   RewardPopup   a reached milestone, which stays until you collect it
//
// The rules are in game.js (questDay, pendingRewards, claimReward); nothing here decides
// anything about stars.

const GOAL = QUEST[QUEST.length - 1].at;

// One segment per task up to the last milestone, with a gap where each milestone falls, so
// "3 of 5" reads as two milestones passed rather than as a fraction. Filled segments are
// tasks ticked today; the rest are faint. Drawn as arcs of one circle, from the top.
export function QuestRing({ quest, size = 28, children }) {
  const r = size / 2 - 1.5;
  const c = size / 2;
  const ticked = Math.min(quest ? quest.ticked : 0, GOAL);
  const gap = 0.16; // radians between segments
  const arc = (i) => {
    const span = (2 * Math.PI) / GOAL;
    const a0 = -Math.PI / 2 + i * span + gap / 2;
    const a1 = a0 + span - gap;
    const p = (a) => `${(c + r * Math.cos(a)).toFixed(2)} ${(c + r * Math.sin(a)).toFixed(2)}`;
    return `M ${p(a0)} A ${r} ${r} 0 0 1 ${p(a1)}`;
  };
  return (
    <span className="dt-quest-ring" style={{ width: size, height: size }} data-ticked={ticked}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        {Array.from({ length: GOAL }, (_, i) => (
          <path key={i} d={arc(i)} className={i < ticked ? 'on' : 'off'} />
        ))}
      </svg>
      <span className="dt-quest-ring-inner">{children}</span>
    </span>
  );
}

// The quest, opened from the header's counter: today's tasks against each milestone, which
// are collected, and how far the next one is.
export function QuestSheet({ quest, bonus, onClose, onCollect, onCollectBonus }) {
  const { t } = useLang();
  return (
    <div className="dt-modal-overlay" onClick={onClose}>
      <div className="dt-modal-sheet dt-quest-sheet" role="dialog" aria-modal="true" aria-label={t('quest.title')} onClick={(e) => e.stopPropagation()}>
        <div className="dt-modal-title">
          <span>{t('quest.title')}</span>
          <button className="dt-icon-btn" onClick={onClose} aria-label={t('common.close')}><X size={20} /></button>
        </div>
        <div className="dt-quest-summary">
          <QuestRing quest={quest} size={44}>
            <span className="dt-quest-count">{Math.min(quest.ticked, GOAL)}</span>
          </QuestRing>
          <div>
            <div className="dt-quest-ticked">{t(quest.ticked === 1 ? 'quest.tickedOne' : 'quest.ticked', { n: quest.ticked })}</div>
            <div className="dt-quest-collected">{t('quest.collected', { n: quest.collected, max: quest.max })}</div>
          </div>
        </div>
        <div className="dt-quest-list">
          {quest.milestones.map((m) => {
            const state = m.claimed ? 'claimed' : m.reached ? 'ready' : 'locked';
            return (
              <div key={m.at} className={`dt-quest-row ${state}`} data-milestone={m.at} data-state={state}>
                <div className="dt-quest-row-body">
                  <div className="dt-quest-row-name">{t(m.at === 1 ? 'quest.tickOne' : 'quest.tickN', { n: m.at })}</div>
                  <div className="dt-quest-row-reward">
                    {Array.from({ length: m.stars }, (_, i) => <Pixel key={i} sprite={PIXEL_STAR_SMALL} size={14} />)}
                    <span>+{m.stars}</span>
                  </div>
                </div>
                {m.claimed ? (
                  <div className="dt-quest-row-status">{t('quest.done')}</div>
                ) : m.reached ? (
                  <button className="dt-buy-btn" onClick={(e) => onCollect(quest.date, m.at, m.stars, e.currentTarget.getBoundingClientRect())}>
                    {t('quest.collect')}
                  </button>
                ) : (
                  <div className="dt-quest-row-status">{t('quest.toGo', { n: m.at - quest.ticked })}</div>
                )}
              </div>
            );
          })}
        </div>
        {/* The all-done bonus, beside the milestones: the same chest as on the Day page. */}
        <div className={`dt-quest-row ${bonus === 'claimed' ? 'claimed' : bonus}`} data-milestone="all" data-state={bonus}>
          <Pixel sprite={bonus === 'claimed' ? PIXEL_CHEST_OPEN : PIXEL_CHEST} size={24} className="dt-quest-chest" />
          <div className="dt-quest-row-body">
            <div className="dt-quest-row-name">{t('quest.bonus')}</div>
            <div className="dt-quest-row-reward">
              <Pixel sprite={PIXEL_STAR_SMALL} size={14} /><span>+{BONUS_STARS}</span>
            </div>
          </div>
          {bonus === 'claimed' ? (
            <div className="dt-quest-row-status">{t('quest.done')}</div>
          ) : bonus === 'ready' ? (
            <button className="dt-buy-btn" onClick={(e) => onCollectBonus(e.currentTarget.getBoundingClientRect())}>{t('quest.collect')}</button>
          ) : null}
        </div>
        <div className="dt-hint" style={{ marginTop: 14, marginBottom: 0 }}>{t('quest.hint')}</div>
      </div>
    </div>
  );
}

// A milestone reached. It stays until you collect it: there is no backdrop to tap away and
// no close button, because the reward is the point — leaving it would only mean collecting
// it later. One at a time, oldest first; the next appears when this one is collected.
export function RewardPopup({ reward, today, onCollect }) {
  const { t, locale } = useLang();
  const button = useRef(null);
  useEffect(() => { if (button.current) button.current.focus(); }, [reward.date, reward.at]);
  const when = reward.date === today
    ? t(reward.at === 1 ? 'quest.reachedOne' : 'quest.reached', { n: reward.at })
    : t(reward.at === 1 ? 'quest.reachedOneOn' : 'quest.reachedOn', {
      n: reward.at,
      date: new Date(`${reward.date}T12:00:00`).toLocaleDateString(locale, { month: 'short', day: 'numeric' }),
    });
  return (
    <div className="dt-tada dt-reward" role="alertdialog" aria-modal="true" aria-label={t('quest.complete')}>
      <div className="dt-tada-card">
        <div className="dt-tada-burst" aria-hidden="true">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <span key={i} className="dt-tada-spark" style={{ '--angle': `${i * 45}deg` }} />
          ))}
          <div className="dt-reward-stars">
            {Array.from({ length: reward.stars }, (_, i) => <Pixel key={i} sprite={PIXEL_STAR} size={54} />)}
          </div>
        </div>
        <div className="dt-tada-word">{t('quest.complete')}</div>
        <div className="dt-tada-name">{when}</div>
        <div className="dt-reward-amount">{t(reward.stars === 1 ? 'quest.rewardOne' : 'quest.reward', { n: reward.stars })}</div>
        <button
          ref={button}
          className="dt-btn-primary dt-reward-collect"
          onClick={(e) => onCollect(reward.date, reward.at, reward.stars, e.currentTarget.getBoundingClientRect())}
        >
          {t('quest.collect')}
        </button>
      </div>
    </div>
  );
}

// The all-done bonus, beside today's progress bar. Shut and quiet until every task today
// is ticked; then it shakes, with a dot on it, until you tap it for the star; then open.
// Tapping it any other time opens the quest, which says what it is for.
export function BonusChest({ state, onCollect, onOpenQuest }) {
  const { t } = useLang();
  const ready = state === 'ready';
  return (
    <button
      className={`dt-bonus-chest ${state}`}
      data-state={state}
      title={t(ready ? 'quest.bonusReady' : state === 'claimed' ? 'quest.bonusClaimed' : 'quest.bonus')}
      aria-label={t(ready ? 'quest.bonusReady' : state === 'claimed' ? 'quest.bonusClaimed' : 'quest.bonus')}
      onClick={(e) => (ready ? onCollect(e.currentTarget.getBoundingClientRect()) : onOpenQuest())}
    >
      <Pixel sprite={state === 'claimed' ? PIXEL_CHEST_OPEN : PIXEL_CHEST} size={24} />
      {ready && <span className="dt-bonus-dot" aria-hidden="true" />}
    </button>
  );
}

// A hidden achievement's egg arriving. Like a reward, it stays until it is taken in; nothing
// says which achievement it was for — finding out is half of it — and the pet's name stays
// ??? until it hatches, as any pet's does.
export function GiftPopup({ gift, onAccept }) {
  const { t } = useLang();
  const button = useRef(null);
  useEffect(() => { if (button.current) button.current.focus(); }, [gift.id]);
  return (
    <div className="dt-tada dt-reward dt-gift" role="alertdialog" aria-modal="true" aria-label={t('gift.title')} data-gift={gift.id}>
      <div className="dt-tada-card">
        <div className="dt-tada-burst" aria-hidden="true">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <span key={i} className="dt-tada-spark" style={{ '--angle': `${i * 45}deg` }} />
          ))}
          <Pixel sprite={spriteFor(gift.species, 'egg')} size={96} />
        </div>
        <div className="dt-tada-word">{t('gift.title')}</div>
        <div className="dt-tada-name">{t('gift.body')}</div>
        <button ref={button} className="dt-btn-primary dt-reward-collect" onClick={onAccept}>{t('gift.accept')}</button>
      </div>
    </div>
  );
}
