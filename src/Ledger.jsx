import React, { useState } from 'react';
import { Settings, CalendarDays, Store, BarChart3, Egg } from 'lucide-react';
import { supabase } from './supabase';
import { useLang } from './i18n/LanguageProvider';
import useStore, { useLoad, backupOf, restoreInto, flushPending } from './useStore';
import useGoals from './useGoals';
import useTasks from './useTasks';
import useHatchery from './useHatchery';
import StarFlights, { useStarFlights } from './StarFlights';
import Pixel from './Pixel';
import DayPage from './DayPage';
import HatcheryPanel from './HatcheryPanel';
import StorePanel from './StorePanel';
import ReportPanel from './ReportPanel';
import CalendarPicker from './CalendarPicker';
import ConfirmDialog from './ConfirmDialog';
import { ExportModal, ImportModal } from './BackupModals';
import TaskForm, { newTask, editTask } from './TaskForm';
import SettingsSheet from './SettingsSheet';
import { toDateStr } from './dates';
import { dayView } from './dayView';
import { NO_GOAL_COLOR } from './goals';
import { PIXEL_STAR_SMALL } from './pixels';

// The app once you are signed in: the header, the tab bar, and whichever page and sheets
// are open.
//
// What the app knows lives in three hooks, one per subject — useGoals, useTasks and
// useHatchery — over useStore, which owns the server. This file holds only what is
// about the screen: which tab, which day, which filter, which sheet. Each page and sheet
// takes what it needs from the hooks themselves.
export default function Ledger() {
  const { t, locale, weekdayLetters } = useLang();
  const todayStr = toDateStr(new Date());

  // Which tab is open. These were three booleans for three sheets pulled up over the day
  // page; they are screens now, so one piece of state says which one you are on and the
  // day is simply the tab the app opens at.
  const [tab, setTab] = useState('day');
  const [selectedDateStr, setSelectedDateStr] = useState(todayStr);
  const [goalFilter, setGoalFilter] = useState(null);
  const [showCalendar, setShowCalendar] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [taskDraft, setTaskDraft] = useState(null);
  const [backupSheet, setBackupSheet] = useState(null); // 'export' | 'import'
  // { message, confirmLabel?, onConfirm } — the hooks ask through this.
  const [confirmDialog, ask] = useState(null);

  const store = useStore();
  const goals = useGoals(store, {
    todayStr,
    ask,
    // The filter would otherwise point at nothing, leaving an empty day with no pill to
    // switch it off.
    onRemove: (id) => setGoalFilter((f) => (f === id ? null : f)),
  });
  const tasks = useTasks(store, { todayStr, goals, ask });
  const hatchery = useHatchery(store, { days: tasks.days, todayStr });
  // Every key on the server, in the order they are read and written to a backup.
  const stored = [...goals.stored, ...tasks.stored, ...hatchery.stored];
  useLoad(store, stored);
  const stars = useStarFlights();

  const openAddTask = (opts = {}) => setTaskDraft(newTask({ ...opts, dateStr: opts.dateStr || selectedDateStr, todayStr }));
  const openEditTask = (task, opts = {}) => setTaskDraft(editTask(task, { ...opts, dateStr: opts.dateStr || selectedDateStr }));

  // Only a completion that earns a star flies. Unticking is a correction, and animating
  // an undo would celebrate the wrong thing — the counter just drops; and once today's
  // limit is reached a tick earns nothing, so nothing flies to the counter.
  const tickFromDay = (dateStr, taskId, fromRect) => {
    const wasComplete = tasks.isDone(dateStr, taskId);
    const earns = !wasComplete && hatchery.today.ticked < hatchery.today.limit;
    tasks.toggleComplete(dateStr, taskId);
    if (earns) stars.launch(fromRect);
  };

  // The only way out, now that a device stays signed in indefinitely. Every batched write
  // goes out first, while the session can still make it: this used to flush only the
  // days, so feeding a pet and signing out inside the debounce lost the feed.
  const signOut = () => ask({
    message: t('account.signOutConfirm'),
    confirmLabel: t('account.signOut'),
    onConfirm: async () => {
      await flushPending(stored);
      await supabase.auth.signOut();
    },
  });

  const view = dayView({
    tasks: tasks.getTasksForDate(selectedDateStr),
    completed: tasks.getDay(selectedDateStr).completed,
    goals: goals.list,
    filter: goalFilter,
    t,
  });
  // Still drives the little bounce on the header sprite when the day is finished. The
  // sprite itself no longer changes expression — its growth stage says more about how
  // you are doing than a face could.
  const dayDone = view.tasks.length > 0 && view.done === view.tasks.length;

  if (store.loading) {
    return (
      <div className="dt-loading">
        <Pixel sprite={hatchery.bootSprite} size={56} label={t('game.faceAria')} />
        <div>{t('auth.loading')}</div>
      </div>
    );
  }

  return (
    <div className="dt-app">
      <div className="dt-container">
        {store.error && (
          <div className="dt-storage-warning">
            <strong>⚠ {t('error.notSaving')}</strong>
            <div style={{ marginTop: 4 }}>{store.error}</div>
            <div style={{ marginTop: 6, fontSize: 11, opacity: 0.85 }}>{t('error.exportFirst')}</div>
          </div>
        )}
        {/* Sticky, which is why it is a sibling of the day's header rather than inside
            it: an element sticks only within its own parent's box, and that header is as
            tall as the week strip and no taller — the brand would come unstuck the moment
            you scrolled past the dates. Here its parent is the whole page. */}
        <div className="dt-topbar">
          <div className="dt-brand">
            <div className={`dt-header-mascot ${dayDone ? 'cheer' : ''}`}>
              <Pixel sprite={hatchery.faceSprite} size={38} label={t('game.faceAria')} />
            </div>
            <div>
              <div className="dt-wordmark">{t('app.name')}</div>
              <div className="dt-tagline">{t('app.tagline')}</div>
            </div>
          </div>
          <div className="dt-topbar-actions">
            {/* In the header rather than on a page, so it is there on every tab and a
                flying star always has somewhere to land. Tapping it goes to the store,
                which is the only thing stars are for. */}
            <button
              ref={stars.counterRef}
              className={`dt-star-count ${stars.landed ? 'landed' : ''}`}
              title={t('tab.store')}
              onClick={() => setTab('store')}
            >
              {/* The same drawn star that flies here, so the thing that arrives and the
                  thing it lands in are made of the same pixels. */}
              <Pixel sprite={PIXEL_STAR_SMALL} size={14} />
              {/* Holds back the stars still in the air, so the number goes up as each one
                  lands rather than jumping before it arrives — the flight is the
                  delivery, not a decoration over an increment that already happened. It
                  self-corrects: a flight leaves the list when its animation ends, and the
                  clamp stops an untick mid-flight showing a negative. */}
              <span>{Math.max(0, hatchery.balance - stars.flights.length)}</span>
            </button>
            <button className="dt-settings-btn" title={t('manage.title')} onClick={() => setShowSettings(true)}>
              <Settings size={20} />
            </button>
          </div>
        </div>

        {/* One tab's page at a time. These were sheets pulled up over the day, which
            meant the day was always underneath and "Day" meant closing whatever was
            open. They are screens now: the header and the bar stay, the middle changes. */}
        {tab === 'day' && (
          <DayPage
            view={view}
            dateStr={selectedDateStr}
            onPickDate={setSelectedDateStr}
            filter={goalFilter}
            onFilter={setGoalFilter}
            onOpenCalendar={() => setShowCalendar(true)}
            tasks={tasks}
            goals={goals}
            faceSprite={hatchery.faceSprite}
            starsToday={hatchery.today}
            onTick={tickFromDay}
            onAddTask={openAddTask}
            onEditTask={openEditTask}
          />
        )}

        {tab === 'pet' && (
          <HatcheryPanel
            game={hatchery.game}
            total={hatchery.total}
            onOpen={hatchery.open}
            onSelect={hatchery.select}
            onFeed={hatchery.feed}
            /* Tapping the pinned picture again clears it — without that, pinning once
               would make the plain-egg icon unreachable. */
            onPin={hatchery.pin}
            onUnpin={hatchery.unpin}
          />
        )}

        {tab === 'store' && (
          <StorePanel
            game={hatchery.game}
            total={hatchery.total}
            onBuy={hatchery.buyEgg}
            onBuyItem={hatchery.buyItem}
          />
        )}

        {tab === 'progress' && (
          <ReportPanel
            /* getTasksForDate is the single source of "was this task live that day" —
               see report.js for why the report asks it rather than re-deriving schedules. */
            getTasks={tasks.getTasksForDate}
            isDone={tasks.isDone}
            goals={goals.list.map(goals.withColor)}
            presets={tasks.presets}
            todayStr={todayStr}
            locale={locale}
            noGoalColor={NO_GOAL_COLOR}
            streak={tasks.streak}
          />
        )}

        <StarFlights flights={stars.flights} onLand={stars.land} />

        {/* Four real tabs. Settings stays a sheet behind the header gear: it's the one
            you open least, and four wide tabs beat five narrow ones on a phone. */}
        <nav className="dt-tabbar">
          {[
            { id: 'day', Icon: CalendarDays, label: t('tab.day') },
            { id: 'pet', Icon: Egg, label: t('tab.pet') },
            { id: 'store', Icon: Store, label: t('tab.store') },
            { id: 'progress', Icon: BarChart3, label: t('tab.progress') },
          ].map(({ id, Icon, label }) => (
            <button
              key={id}
              data-tab={id}
              className={`dt-tab ${tab === id ? 'active' : ''}`}
              aria-current={tab === id ? 'page' : undefined}
              onClick={() => setTab(id)}
            >
              <span className="dt-tab-icon"><Icon size={20} /></span>
              <span className="dt-tab-label">{label}</span>
            </button>
          ))}
        </nav>
      </div>

      {showCalendar && (
        <CalendarPicker
          selectedDateStr={selectedDateStr}
          todayStr={todayStr}
          locale={locale}
          t={t}
          weekdayLetters={weekdayLetters}
          onSelect={(ds) => { setSelectedDateStr(ds); setShowCalendar(false); }}
          onClose={() => setShowCalendar(false)}
        />
      )}

      {/* The sheets below stack in this order, which is the order they can be opened
          over one another: a confirmation over a backup sheet or the task form, either
          of those over Settings. */}
      {confirmDialog && <ConfirmDialog dialog={confirmDialog} onClose={() => ask(null)} />}

      {backupSheet === 'export' && (
        <ExportModal
          // Stamped with when it was made, then every stored key under its backup name.
          makeBackup={() => ({ exportedAt: new Date().toISOString(), ...backupOf(stored) })}
          todayStr={todayStr}
          onClose={() => setBackupSheet(null)}
        />
      )}

      {backupSheet === 'import' && (
        <ImportModal
          ask={ask}
          restore={(backup) => restoreInto(stored, backup)}
          onClose={() => setBackupSheet(null)}
        />
      )}

      {taskDraft && (
        <TaskForm
          key={taskDraft.key}
          draft={taskDraft}
          goals={goals}
          presets={tasks.presets}
          onSave={(form) => { if (tasks.saveTask(taskDraft, form)) setTaskDraft(null); }}
          onClose={() => setTaskDraft(null)}
        />
      )}

      {showSettings && (
        <SettingsSheet
          goals={goals}
          tasks={tasks}
          onClose={() => setShowSettings(false)}
          onAddTask={openAddTask}
          onEditTask={openEditTask}
          onExport={() => setBackupSheet('export')}
          onImport={() => setBackupSheet('import')}
          onSignOut={signOut}
        />
      )}
    </div>
  );
}
