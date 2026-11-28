import React, { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { toDateStr, fromDateStr, addDays, startOfWeek, formatMonthYear } from './dates';

// The month grid behind the day's headline: tap a date to go to it. Six rows of seven
// always, so the sheet does not change height as you page through the months.

export default function CalendarPicker({ selectedDateStr, todayStr, locale, t, weekdayLetters, onSelect, onClose }) {
  const [viewMonth, setViewMonth] = useState(() => {
    const d = fromDateStr(selectedDateStr);
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });

  const gridStart = startOfWeek(viewMonth);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));

  const shiftMonth = (n) => setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() + n, 1));

  return (
    <div className="dt-calendar-overlay" onClick={onClose}>
      <div className="dt-calendar-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="dt-cal-header">
          <div className="dt-cal-month">{formatMonthYear(viewMonth, locale)}</div>
          <div className="dt-cal-nav">
            <button className="dt-cal-arrow" onClick={() => shiftMonth(-1)}><ChevronLeft size={20} /></button>
            <button className="dt-cal-arrow" onClick={() => shiftMonth(1)}><ChevronRight size={20} /></button>
            <button className="dt-cal-today-link" onClick={() => onSelect(todayStr)}>{t('common.today')}</button>
          </div>
        </div>
        <div className="dt-cal-weekdays">
          {weekdayLetters.map((l, i) => <div key={i} className="dt-cal-weekday">{l}</div>)}
        </div>
        <div className="dt-cal-grid">
          {cells.map((cell) => {
            const ds = toDateStr(cell);
            const outside = cell.getMonth() !== viewMonth.getMonth();
            const isToday = ds === todayStr;
            const isSelected = ds === selectedDateStr;
            return (
              <button
                key={ds}
                className={`dt-cal-cell ${outside ? 'outside' : ''} ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}`}
                onClick={() => onSelect(ds)}
              >
                {cell.getDate()}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
