// src/components/SettingsView.jsx — per-device preferences + data export.

import { useState, useEffect, useMemo, useRef } from 'react';
import { useSettings } from '../hooks/useSettings';
import {
  useProjects, useTasks, useAllActivities, useAuth, useWebhooks,
  useGoals, useMinutes, useTemplates,
} from '../hooks/useTasks';
import { setActiveWorkspaceId, useActiveWorkspaceId, useWorkspaces } from '../hooks/useWorkspace';
import {
  addWorkspaceMember,
  inviteToWorkspaceByEmail,
  revokeWorkspaceInvite,
  removeWorkspaceMember,
  updateWorkspaceMemberRole,
  backfillWorkspaceMemberProfiles,
  addCompany,
  updateCompany,
  migrateCompanyKeys,
  softDeleteCompany,
  setUserCompany,
  subscribeToCompany,
  updateWorkspace,
} from '../services/firebase';
import { useAllCompanies } from '../hooks/useCompany';
import WorkspaceEditor from './WorkspaceEditor';
import { WorkspaceIcon } from './WorkspaceSwitcher';
import {
  addWebhook,
  updateWebhook,
  softDeleteWebhook,
  subscribeToWebhookDeliveries,
} from '../services/firebase';
import {
  auth,
  signOutUser,
  subscribeToAllUsers,
  approveUser,
  rejectUser,
  setUserRole,
  SUPERADMIN_EMAILS,
} from '../services/firebase';
import { useUserProfile, isOperatorProfile } from '../hooks/useUserProfile';
import {
  useNotificationPermission,
  requestNotificationPermission,
} from '../hooks/useNotifications';
import {
  getApiKey as getAnthropicKey,
  setApiKey as setAnthropicKey,
  getModel as getAnthropicModel,
  setModel as setAnthropicModel,
} from '../services/anthropic';
import {
  setAiSettings, providerLabel, providerHeadline, fetchBridgeUsage, pushBridgeSettings,
} from '../services/ai';
import { useAiStatus } from '../hooks/useAiStatus';
import { DEFAULT_DUE_ALERT_SETTINGS, saveAlertState, setMutedOn } from '../services/dueAlerts';
import { DEFAULT_ASSISTANT } from '../services/assistant';
import KnowledgeSection from './KnowledgeSection';
import ClaudeConnectSection from './ClaudeConnectSection';
import AutomationsSection from './AutomationsSection';
import { sessionLine, SETTINGS_SUBTITLE } from '../services/approvalCopy';
import { memberLabel, memberSubLabel, validateInvite } from '../services/invites';
import { useModalDialog } from '../hooks/useModalDialog';
import { useToast } from './Toast';
import { useDialog } from './Dialog';
import { versionLine } from '../services/appVersion';
import { downloadFile } from '../services/download';
import { friendlyError } from '../services/access';
import { archivedWorkspaces, archiveBlockedReason, openWorkspaces } from '../services/activeWorkspace';
import {
  DEFAULT_DIGEST, digestErrorMessage, sendDigestNow, setDigestEnabled, subscribeToDigestPref,
} from '../services/dailyDigest';
import { PageActions, PageSubtitle } from './PageHeader';
import Avatar from './Avatar';
import { ROLES, accessTiles, lastLogged, roleCounts, roleOf, scopeOf } from '../services/accessControl';

/**
 * Settings is six pages over one component (T-0144, Settings Explorer).
 *
 * Each key is a route; each value is the blocks that route draws. The blocks
 * are only MOUNTED when their tab is open, rather than rendered and hidden:
 * several of them subscribe (webhooks, users) or probe the local bridge
 * (knowledge), and paying for all six every time somebody opens Preferences
 * is how a settings page comes to spam a CLI.
 */
const SETTINGS_SECTIONS = {
  preferences:   ['appearance', 'account', 'defaults'],
  notifications: ['notifications', 'assistant', 'daily-digest', 'due-alerts'],
  workspaces:    ['workspaces'],
  users:         ['companies', 'users'],
  'ai-data':     ['claude', 'knowledge', 'ai-brain', 'ai', 'ai-fallback', 'webhooks', 'data', 'about'],
  // `tutorial` moved to the Dashboard hub in T-0158 and became
  // components/TutorialView.jsx — a two-column page, not a band here.
};

// One picture per kind of notification, so each block on the tab is known
// before its title is read. Decorative: the heading beside it says the same.
const NOTIFICATION_ICONS = {
  notifications:  '/notifications/browser.webp',
  assistant:      '/notifications/assistant.webp',
  'daily-digest': '/notifications/email.webp',
  'due-alerts':   '/notifications/due.webp',
};

function NotificationHeading({ id, children }) {
  return (
    <h2 className="review-h2-accent has-icon">
      <img className="notif-icon" src={NOTIFICATION_ICONS[id]} alt="" width="48" height="48" />
      {children}
    </h2>
  );
}

export default function SettingsView({ section = 'preferences' }) {
  const toast = useToast();
  const ask = useDialog();
  const { settings, update, reset } = useSettings();
  const { projects } = useProjects();
  const { tasks } = useTasks();
  const { activities } = useAllActivities();
  const { goals } = useGoals();
  const { minutes } = useMinutes();
  const { templates } = useTemplates();
  const { workspaces } = useWorkspaces();
  const { userId } = useAuth();
  const { profile } = useUserProfile(userId);
  // Kept fresh by the Permissions API and a window focus re-read, not by a
  // 1.5-second interval that re-rendered this whole page for as long as it was
  // open (BUG-027). `refreshNotifPerm` is for after we ask for it ourselves.
  const { permission: notifPerm, refresh: refreshNotifPerm } = useNotificationPermission();
  const [anthroKey, setAnthroKey]     = useState(getAnthropicKey());
  const [anthroModel, setAnthroModel] = useState(getAnthropicModel());
  const [aiKeyVisible, setAiKeyVisible] = useState(false);
  const currentUser = auth.currentUser;
  const displayName = currentUser?.displayName || currentUser?.email || 'Signed out';
  const photoURL = currentUser?.photoURL;
  const isSuperadmin = isOperatorProfile(profile);
  // Automations act on everybody's work in the workspace, so authoring one is
  // an admin's job.
  const settingsWorkspaceId = useActiveWorkspaceId();
  const activeWorkspace = workspaces.find((w) => w.id === settingsWorkspaceId);
  const myWorkspaceRole = activeWorkspace?.acl?.[userId];
  const isWorkspaceOwnerOrAdmin = myWorkspaceRole === 'owner' || myWorkspaceRole === 'admin';
  // Which blocks this route draws. An unknown section falls back to
  // Preferences rather than rendering an empty page.
  const wanted = SETTINGS_SECTIONS[section] || SETTINGS_SECTIONS.preferences;
  const show = (id) => wanted.includes(id);


  const handleSignOut = async () => {
    if (!await ask.confirm({ title: 'Sign out of Task Monitor?', confirmLabel: 'Yes' })) return;
    await signOutUser();
  };

  // Send a test notification. Every failure mode is diagnosed explicitly,
  // because the OS often suppresses the banner without surfacing an error and
  // the user thinks the button did nothing.
  //
  // Two audiences, two channels (BUG-019): `log` is the developer's trail and
  // goes to console.debug; the user gets one plain sentence — green when it
  // was sent, red only when something actually went wrong. Before this, every
  // outcome including success came out as a red role="alert" toast with
  // service-worker internals stapled to it.
  const handleTestNotification = async () => {
    const log = [];
    const trail = () => { if (log.length) console.debug('[notifications] test trail:', log.join(' · ')); };
    const failed = (msg) => { trail(); toast.error(msg); };

    if (typeof Notification === 'undefined') {
      failed('This browser cannot show notifications.');
      return;
    }
    log.push(`Initial permission: ${Notification.permission}`);

    // Step 1: ensure permission
    let perm = Notification.permission;
    if (perm === 'default') {
      try {
        perm = await Notification.requestPermission();
        log.push(`After requestPermission: ${perm}`);
      } catch (e) {
        log.push(`requestPermission threw: ${e.message || e}`);
      }
    }
    refreshNotifPerm();

    if (perm === 'denied') {
      failed('Notifications are blocked for this site. Click the lock icon next to the address bar, then allow notifications, and try again.');
      return;
    }
    if (perm !== 'granted') {
      failed('Notifications were not allowed, so nothing can be sent yet.');
      return;
    }

    // Step 2: ensure a service worker is registered. Try .ready, then
    // fall back to .getRegistration(), then to a fresh registration call.
    let reg = null;
    if ('serviceWorker' in navigator) {
      try {
        reg = await Promise.race([
          navigator.serviceWorker.ready,
          new Promise((_, rej) => setTimeout(() => rej(new Error('SW ready timed out')), 2500)),
        ]);
        log.push(`SW ready: scope=${reg?.scope || '?'}`);
      } catch (e) {
        log.push(`SW ready failed: ${e.message}`);
        try {
          reg = await navigator.serviceWorker.getRegistration();
          log.push(`getRegistration: ${reg ? 'found' : 'null'}`);
        } catch (e2) {
          log.push(`getRegistration threw: ${e2.message}`);
        }
        if (!reg) {
          try {
            const swUrl   = `${import.meta.env.BASE_URL}sw.js`;
            const swScope = import.meta.env.BASE_URL;
            reg = await navigator.serviceWorker.register(swUrl, { scope: swScope });
            log.push(`Registered SW on demand at ${reg.scope}`);
          } catch (e3) {
            log.push(`On-demand register failed: ${e3.message}`);
          }
        }
      }
    } else {
      log.push('Service workers unavailable in this browser.');
    }

    // Step 3: dispatch
    const title   = '✓ Task Monitor — test notification';
    const options = {
      body: 'If you see this banner, notifications are working.',
      tag: `test-${Date.now()}`,        // unique tag avoids being coalesced
      icon: `${import.meta.env.BASE_URL}blueinnov_logo.webp`,
      requireInteraction: false,
      silent: false,
    };

    let sent = false;
    if (reg && typeof reg.showNotification === 'function') {
      try {
        await reg.showNotification(title, options);
        log.push('reg.showNotification() resolved');
        sent = true;
      } catch (e) {
        log.push(`reg.showNotification threw: ${e.message}`);
      }
    }
    if (!sent) {
      try {
        const n = new Notification(title, options);
        n.onerror = (ev) => log.push(`Notification onerror: ${ev?.message || ''}`);
        log.push('new Notification() constructed');
        sent = true;
      } catch (e) {
        log.push(`new Notification threw: ${e.message}`);
      }
    }

    trail();
    if (sent) {
      // Green, and one sentence. The "why can't I see it" advice lives under
      // the permission badge, where it can be read at leisure — not stapled to
      // a toast that disappears.
      toast.success('Test notification sent. If you did not see it, check your notification settings for this browser.');
    } else {
      toast.error('Could not send the test notification. Try again in a moment.');
    }
  };

  return (
    <>
      {/* The "On this page" rail is gone: the hub's tab strip names the very
          same sections, and a rail of six under a strip of six is the same
          list twice. */}
      <PageSubtitle>{SETTINGS_SUBTITLE}</PageSubtitle>

      <div className="settings-page">

      {show('workspaces') && <WorkspacesSection currentUser={currentUser} isSuperadmin={isSuperadmin} />}

      {/* The Members TAB was removed: it rendered `WorkspaceMembers`, which the
          Workspaces tab already opens in a modal from each workspace card. Two
          doors to one room, and the tab's version could only ever show the
          ACTIVE workspace. The component itself is untouched — `#/members` now
          forwards to Workspaces (services/views.js → MOVED_VIEWS). */}

      {show('appearance') && (
      <section id="settings-appearance" className="settings-hero htu-section">
        <div className="settings-hero-head">
          <div>
            <h2 className="review-h2-accent settings-hero-title">Appearance</h2>
            <p className="settings-hero-sub">Choose how Task Monitor looks on this device.</p>
          </div>
          <span className="settings-hero-badge">{cap(settings.theme)} selected</span>
        </div>
        <div className="settings-theme-grid">
          {['system', 'light', 'dark'].map((t) => (
            <ThemeTile
              key={t}
              value={t}
              label={cap(t)}
              active={settings.theme === t}
              onClick={() => update({ theme: t })}
            />
          ))}
        </div>
        <p className="settings-hero-note">
          {/* Plain language: `prefers-color-scheme` is a CSS property name, and
              this note is read by everybody — more so now that System is the
              default (T-0126). */}
          <strong>System</strong> follows whatever your device is set to, and changes
          with it. It is the default.
        </p>
      </section>
      )}

      <div className="review-2col">
{show('account') && (
        <section id="settings-account" className="review-section htu-section">
          <h2 className="review-h2-accent">Account</h2>
          <div className="account-row">
            {photoURL ? (
              <img src={photoURL} alt="" className="account-avatar" />
            ) : (
              <div className="account-avatar fallback">
                {(displayName[0] || '?').toUpperCase()}
              </div>
            )}
            <div className="account-info">
              <div className="account-name">
                {displayName}
                {profile?.role === 'superadmin' && (
                  <span className="badge badge-soft-info" style={{ marginLeft: 8 }}>superadmin</span>
                )}
              </div>
              <div className="muted small">{currentUser?.email || 'Signed in.'}</div>
            </div>
            <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
              <button className="btn" onClick={handleSignOut}>Sign out</button>
            </div>
          </div>

          {/* How somebody actually joins a workspace: by email. The only control
              that consumes a raw account id is superadmin-only and behind an
              Advanced toggle, so telling everyone to share theirs sent them down
              a path that does not exist (BUG-021). */}
          <p className="muted small" style={{ marginTop: 12 }}>
            To be added to a workspace, ask an owner to invite{' '}
            <strong>{profile?.email || 'your email address'}</strong>. The invitation is
            waiting for you the next time you sign in — nothing to copy or send.
          </p>

          {/* The id itself is still here for whoever is debugging with support,
              behind a disclosure and with no instruction attached. */}
          {userId && isSuperadmin && (
            <details style={{ marginTop: 12 }}>
              <summary className="muted small" style={{ cursor: 'pointer' }}>Technical details</summary>
              <div className="field" style={{ marginTop: 8 }}>
                <label className="label">Account ID</label>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <input
                    className="input input-sm mono"
                    value={userId}
                    readOnly
                    aria-label="Account ID"
                    onFocus={(e) => e.target.select()}
                    style={{ flex: 1 }}
                  />
                  <CopyButton value={userId} />
                </div>
              </div>
            </details>
          )}

          <p className="muted small" style={{ marginTop: 8 }}>
            Your data syncs across any device where you sign in with this Google account.
          </p>
        </section>
        )}

{show('notifications') && (
        <section id="settings-notifications" className="review-section htu-section">
          <NotificationHeading id="notifications">Notifications</NotificationHeading>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span className={`badge badge-soft-${notifPerm === 'granted' ? 'success' : notifPerm === 'denied' ? 'danger' : 'muted'}`}>
              {notifPerm === 'granted' ? 'enabled' : notifPerm === 'denied' ? 'blocked' : notifPerm === 'unsupported' ? 'unsupported' : 'not set'}
            </span>
            {notifPerm !== 'granted' && notifPerm !== 'unsupported' && (
              <button className="btn" onClick={handleTestNotification}>Enable notifications</button>
            )}
            {notifPerm === 'granted' && (
              <button className="btn" onClick={handleTestNotification}>Send test notification</button>
            )}
          </div>
          <p className="muted small" style={{ marginTop: 8 }}>
            You’ll be pinged when a task with a plan-end date is due today or overdue (same rules as the
            in-app alert below, including snooze). Scanned on app load and every 5 min.
          </p>
          <p className="muted small" style={{ marginTop: 8 }}>
            These follow the due-task alert switch in the top bar: with it off, nothing is sent here
            or in the app.
          </p>
          {notifPerm === 'granted' && (
            <p className="muted small" style={{ marginTop: 8 }}>
              Not seeing them? Your computer can hide notifications even when this site is allowed to
              send them — check that notifications are turned on for your browser in your system
              settings, and that Focus or Do Not Disturb is off. Some browsers only show them while
              you are looking at another window.
            </p>
          )}
        </section>
        )}

{show('assistant') && isSuperadmin && (
        <section id="settings-assistant" className="review-section htu-section">
          <NotificationHeading id="assistant">Assistant</NotificationHeading>
          <p className="muted small" style={{ marginTop: 0 }}>
            The bell lists your unfinished tasks: due today, then left from yesterday, then due tomorrow.
            Click one and it reads everything on the task, then prepares the next step: an email, a prompt
            for Claude, a report or new dates. You approve, change or decline it. Once a day it prepares all of them.
          </p>
          <AssistantSettings settings={settings} update={update} />
        </section>
        )}

{show('daily-digest') && (
        <section id="settings-daily-digest" className="review-section htu-section">
          <NotificationHeading id="daily-digest">Daily reminder email</NotificationHeading>
          <p className="muted small" style={{ marginTop: 0 }}>
            One message a morning: everything due that day, what is due the next day, and the
            five oldest things still open from the past week. It is sent once a day and never
            more, whatever happens.
          </p>
          <DailyDigestSettings />
        </section>
        )}

{show('due-alerts') && (
        <section id="settings-due-alerts" className="review-section htu-section">
          <NotificationHeading id="due-alerts">Due-task alerts</NotificationHeading>
          <p className="muted small" style={{ marginTop: 0 }}>
            An in-app alert opens for one due task at a time with a ready-to-run GenAI prompt.
            Snooze and skip are remembered on this device only.
          </p>
          <DueAlertSettings settings={settings} update={update} />
        </section>
        )}

        {/* The Settings Explorer's group card: a name and a one-line hint on
            the left, the control on the right, one setting per row. It replaced
            a two-column grid of bare <select>s where the label said what the
            field was and nothing said what it did. */}
{show('defaults') && (
        <section id="settings-defaults" className="sgroup htu-section">
          <div className="sgroup-head">
            <span className="sgroup-icon" aria-hidden="true">◧</span>
            <h2 className="sgroup-title">Defaults</h2>
            <span className="sgroup-count">2 settings</span>
          </div>

          <div className="srow">
            <div className="srow-text">
              <div className="srow-name">Default project for quick-add</div>
              <div className="srow-hint">Where a task goes when you do not pick one</div>
            </div>
            <select
              className="select srow-select"
              aria-label="Default project for quick-add"
              value={settings.defaultProject || ''}
              onChange={(e) => update({ defaultProject: e.target.value || null })}
            >
              <option value="">— First available —</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>

          <div className="srow">
            <div className="srow-text">
              <div className="srow-name">Week starts on</div>
              <div className="srow-hint">Affects My Week, Timesheet and every calendar</div>
            </div>
            {/* Two choices, both visible: a dropdown to pick between Monday and
                Sunday hides one of two options behind a click. */}
            <div className="sseg" role="group" aria-label="Week starts on">
              {[[1, 'Mon'], [0, 'Sun']].map(([value, label]) => (
                <button
                  key={label}
                  className={`sseg-opt${settings.weekStart === value ? ' active' : ''}`}
                  aria-pressed={settings.weekStart === value}
                  onClick={() => update({ weekStart: value })}
                >{label}</button>
              ))}
            </div>
          </div>
        </section>
        )}

{show('data') && (
        <section id="settings-data" className="review-section htu-section">
          <h2 className="review-h2-accent">Your data on this device</h2>
          <p className="muted small">
            {sessionLine(profile, auth.currentUser)} {projects.length} projects,
            {' '}{tasks.length} active tasks, {activities.length} activity entries.
          </p>
          <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
            <button
              className="btn"
              onClick={() => exportData({
                workspaces, projects, tasks, activities, goals, minutes, templates,
              }, userId)}
              title="Everything in this workspace, as one file you can keep"
            >Backup everything (.json)</button>
            <button
              className="btn"
              onClick={async () => {
                if (await ask.confirm({ title: 'Reset all settings to defaults?', message: 'Your projects, tasks and activity are not touched — only the preferences on this device.', confirmLabel: 'Reset' })) reset();
              }}
            >Reset settings</button>
          </div>
        </section>
        )}
      </div>

      {show('companies') && isSuperadmin && <CompaniesManagementSection currentUid={userId} />}
      {show('users') && isSuperadmin && <UserManagementSection currentUid={userId} />}
      {show('users') && !isSuperadmin && (
        <div className="empty-state">
          <div className="empty-state-icon">◔</div>
          <p>Nothing here for your role.</p>
          <p className="small">Approving accounts and managing companies is a superadmin job. Your own workspace&rsquo;s people are behind the Members button on its card, on the Workspaces tab.</p>
        </div>
      )}

      {/* Claude on this Mac: the one-paste connector. Operator-only while it
          is "just me first", and because it shows a shell command. */}
      {show('claude') && isSuperadmin && <ClaudeConnectSection />}

      {show('knowledge') && <KnowledgeSection isOperator={isSuperadmin} />}

      {show('ai-brain') && isSuperadmin && <AiBrainSection />}

      {show('ai') && !isSuperadmin && <MyCompanyAiStatus profile={profile} />}

      {/* Gated, like every other band on this page. Without a show() this pair
          rendered on EVERY settings tab — Preferences, Notifications,
          Workspaces — because the ternary sat outside the section map. Both ids
          live only in `ai-data`, so one gate covers the fallback and the
          webhooks alike. */}
      {show('webhooks') && (isSuperadmin ? (
        <div className="review-2col">
          <CollapsibleSection id="settings-ai-fallback" title="AI — superadmin fallback">
            <p className="muted small" style={{ marginTop: 0 }}>
              Personal, browser-only key used <strong>only when no company key is
              available</strong> (e.g. you haven't assigned yourself to a company yet).
              All other users' AI calls are billed to their assigned company's key.
              Need a key? Contact <a className="table-link" href="mailto:hello@blueinnovation.ph">hello@blueinnovation.ph</a>.
            </p>
            <div className="field">
              <label className="label">AI API key</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  type={aiKeyVisible ? 'text' : 'password'}
                  className="input"
                  value={anthroKey}
                  onChange={(e) => setAnthroKey(e.target.value)}
                  placeholder="Paste API key…"
                  autoComplete="off"
                />
                <button type="button" className="btn btn-sm" onClick={() => setAiKeyVisible(!aiKeyVisible)}>
                  {aiKeyVisible ? 'Hide' : 'Show'}
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    setAnthropicKey(anthroKey.trim());
                    setAnthropicModel(anthroModel.trim() || 'claude-sonnet-4-5-20250929');
                    toast.success(anthroKey.trim() ? 'API key saved.' : 'API key cleared.');
                  }}
                >Save</button>
              </div>
            </div>
            <div className="field">
              <label className="label">Model</label>
              <input
                type="text"
                className="input"
                value={anthroModel}
                onChange={(e) => setAnthroModel(e.target.value)}
                placeholder="Leave blank for default"
              />
              <p className="muted small" style={{ marginTop: 4 }}>
                Leave blank to use the default model. Override only if instructed.
              </p>
            </div>
          </CollapsibleSection>

          <WebhooksSection userId={userId} />
        </div>
      ) : (
        <WebhooksSection userId={userId} />
      ))}

      {/* Automations left Settings for a page of their own (Dashboard →
          Automations). They are the one thing here that changes your data
          while you are not looking, which is a poor fit for the bottom of
          a preferences scroll. */}

      {show('about') && (
      <section id="settings-about" className="review-section review-section-plain htu-section">
        <h2 className="review-h2">About</h2>
        <p className="muted small">
          <strong>Task Monitor {versionLine()}</strong>
        </p>
        <p className="muted small">
          Your work is stored in Firebase Firestore and synced to your Google
          account, so it appears on every device you sign in from.
        </p>
        <p className="muted small">
          Reporting a problem? Include the version above — it tells us exactly
          which build you are on.
        </p>
      </section>
      )}
      </div>
    </>
  );
}

function cap(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// One tile in the Appearance hero's System/Light/Dark picker — a small
// static preview of each theme plus a radio-style selection state.
function ThemeTile({ value, label, active, onClick }) {
  return (
    <button
      type="button"
      className={`settings-theme-tile ${active ? 'active' : ''}`}
      onClick={onClick}
    >
      {active && (
        <span className="settings-theme-check">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="20 6 9 17 4 12" />
          </svg>
        </span>
      )}
      <div className={`theme-preview theme-preview-${value}`}>
        <div className="theme-preview-card" />
        <div className="theme-preview-bar" />
      </div>
      <div className="settings-theme-label">
        <span className="settings-theme-radio" />
        {label}
      </div>
    </button>
  );
}

// Models the bridge will accept. Kept in step with ALLOWED_CLI_MODELS in
// bridge/ai.mjs — that list is the guard, this one is the wording. The model
// name is passed to the CLI as argv, which is why it is a fixed list and not
// a text box.
const CLI_MODEL_CHOICES = [
  { value: '',       label: 'Default — whatever Claude Code is set to' },
  { value: 'sonnet', label: 'Sonnet — balanced speed and quality' },
  { value: 'opus',   label: 'Opus — deepest thinking, slowest' },
  { value: 'haiku',  label: 'Haiku — fastest and cheapest' },
];

// ─── AI brain ────────────────────────────────────────────────────────────
// Which provider is answering right now, and how to change it. The default
// is the Claude Code CLI running on this machine via the local bridge —
// billed to the operator's Claude subscription, no API key, no per-token cost.
function AiBrainSection() {
  const { provider, known, bridge, hasApiKey, settings, recheck } = useAiStatus();
  const [form, setForm] = useState(settings);
  const [busy, setBusy] = useState(false);
  const [usage, setUsage] = useState(null);
  const [note, setNote] = useState('');

  // Adjust during render rather than in an effect: `settings` only changes
  // identity when someone saves, so this resets the form exactly then.
  const [seenSettings, setSeenSettings] = useState(settings);
  if (seenSettings !== settings) { setSeenSettings(settings); setForm(settings); }

  const tone = provider === 'claude-code' ? 'success'
             : provider === 'bridge-api'  ? 'success'
             : provider === 'api'         ? 'success'
             : provider === 'none'        ? 'danger'
             : !known                     ? 'muted' : 'warn';

  // One source of truth for the wording — services/ai.js. The panel used to
  // write its own, which is how a bridge billing API tokens ended up
  // advertising "no API billing".
  const headline = providerHeadline(provider, known);

  const doRecheck = async () => {
    setBusy(true); setNote('');
    try {
      const next = await recheck();
      setNote(`Re-checked — now using: ${providerLabel(next.provider)}.`);
    } catch (err) {
      setNote(err?.message || 'Re-check failed.');
    } finally { setBusy(false); }
  };

  const save = async () => {
    setBusy(true); setNote('');
    try {
      setAiSettings(form);
      // Keep the bridge's own model/provider config in step when it's reachable.
      // Changing the bridge's configuration needs the admin code; if it is
      // missing or wrong, say so in plain language instead of failing silently.
      let bridgeNote = '';
      if (bridge.ok) {
        try {
          await pushBridgeSettings({ cliModel: form.cliModel, provider: form.provider });
        } catch (err) {
          bridgeNote = /admin code/i.test(err?.message || '')
            ? ' Your preferences are saved on this device, but the bridge kept its own '
              + 'settings — paste the bridge admin code above to change those too.'
            : ' Your preferences are saved on this device; the bridge did not accept the change.';
        }
      }
      const next = await recheck();
      setNote(`Saved — now using: ${providerLabel(next.provider)}.${bridgeNote}`);
    } catch (err) {
      setNote(err?.message || 'Could not save.');
    } finally { setBusy(false); }
  };

  const loadUsage = async () => {
    setBusy(true); setNote('');
    try { setUsage(await fetchBridgeUsage()); }
    catch (err) { setNote(`Could not read usage: ${err?.message || err}`); }
    finally { setBusy(false); }
  };

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <section id="settings-ai-brain" className="review-section htu-section">
      <h2 className="review-h2-accent">AI brain</h2>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
        <span className={`badge badge-soft-${tone}`}>
          {known ? providerLabel(provider) : 'Checking…'}
        </span>
        <button type="button" className="btn btn-sm" onClick={doRecheck} disabled={busy}>
          {busy ? 'Working…' : 'Re-check AI'}
        </button>
      </div>
      <p className="muted small" style={{ marginTop: 0 }}>{headline}</p>

      <p className="muted small">
        Bridge <span className="mono">{bridge.url}</span> ·{' '}
        {!bridge.enabled ? 'not probed on this origin (set Bridge to "Always" to force it)'
          : bridge.ok ? `reachable${bridge.cli?.version ? ` · CLI ${bridge.cli.version}` : ''}`
          : `unreachable — ${bridge.error || 'no response'}`}
        {'. '}
        API key {hasApiKey ? 'available as fallback.' : 'not set.'}
      </p>

      {!bridge.ok && (
        <p className="muted small">
          To run on your Claude subscription instead of an API key:{' '}
          <span className="mono">npm i -g @anthropic-ai/claude-code</span>, run{' '}
          <span className="mono">claude</span> once to log in, then start the bridge with{' '}
          <span className="mono">npm run bridge</span> and press Re-check.
        </p>
      )}

      <div className="review-2col" style={{ marginTop: 12 }}>
        <div className="field">
          <label className="label">Provider</label>
          <select className="select" value={form.provider} onChange={set('provider')}>
            <option value="auto">Auto — Claude Code CLI, then API key</option>
            <option value="claude-code">Claude Code CLI only</option>
            <option value="api">Anthropic API only</option>
            <option value="mock">Mock (offline placeholder text)</option>
          </select>
        </div>
        <div className="field">
          <label className="label">Bridge</label>
          <select className="select" value={form.bridge} onChange={set('bridge')}>
            <option value="auto">Auto — probe on localhost only</option>
            <option value="on">Always probe</option>
            <option value="off">Never probe</option>
          </select>
        </div>
        <div className="field">
          <label className="label">Bridge URL</label>
          <input className="input" value={form.bridgeUrl} onChange={set('bridgeUrl')} placeholder="http://127.0.0.1:4319" />
        </div>
        <div className="field">
          <label className="label">Which Claude model</label>
          <select className="select" value={form.cliModel} onChange={set('cliModel')}>
            {CLI_MODEL_CHOICES.map((m) => (
              <option key={m.value} value={m.value}>{m.label}</option>
            ))}
          </select>
          <p className="muted small" style={{ marginTop: 4 }}>
            Bigger models think harder and cost more. Leave on the default unless
            you have a reason to change it.
          </p>
        </div>
        <div className="field">
          <label className="label">Bridge admin code</label>
          <input
            className="input"
            type="password"
            autoComplete="off"
            value={form.bridgeToken}
            onChange={set('bridgeToken')}
            placeholder="Paste the code shown when the bridge starts"
          />
          <p className="muted small" style={{ marginTop: 4 }}>
            Only needed to change the settings on this page. Asking questions never
            needs it. Start the bridge with <span className="mono">npm run bridge</span>{' '}
            and copy the code it prints.
          </p>
        </div>
      </div>

      <label className="field" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <input
          type="checkbox"
          checked={!!form.allowMock}
          onChange={(e) => setForm((f) => ({ ...f, allowMock: e.target.checked }))}
        />
        <span className="muted small">
          Allow mock answers when no brain is available (clearly labelled as placeholder text)
        </span>
      </label>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
        <button type="button" className="btn btn-primary btn-sm" onClick={save} disabled={busy}>Save</button>
        <button type="button" className="btn btn-sm" onClick={loadUsage} disabled={busy || !bridge.ok}>
          Load usage
        </button>
      </div>
      {note && <p className="muted small" style={{ marginTop: 8 }}>{note}</p>}

      {usage && (
        <p className="muted small" style={{ marginTop: 8 }}>
          {usage.totals.calls} calls · {usage.totals.inputTokens.toLocaleString()} in /{' '}
          {usage.totals.outputTokens.toLocaleString()} out tokens ·{' '}
          {Math.round(usage.totals.ms / Math.max(1, usage.totals.calls))} ms average ·{' '}
          would have cost ${usage.totals.apiEquivalentUsd.toFixed(2)} on the API.
        </p>
      )}
    </section>
  );
}

// Settings → Notifications → Daily reminder email.
//
// The switch is on the ACCOUNT (`users/{uid}.dailyDigest`), not in
// `useSettings` — that hook is per-device localStorage and the thing that
// sends the email is a Cloud Function, which has no device to read. See
// services/dailyDigest.js.
//
// "Send me today's" is here because otherwise the first proof that the whole
// chain works — credential, query, template, delivery — is an email that
// either does or does not turn up tomorrow morning.
function DailyDigestSettings() {
  const toast = useToast();
  const { userId } = useAuth();
  const [pref, setPref] = useState(DEFAULT_DIGEST);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const address = auth.currentUser?.email || '';

  useEffect(() => {
    if (!userId) return undefined;
    return subscribeToDigestPref(userId, (next) => { setPref(next); setLoaded(true); });
  }, [userId]);

  const toggle = async (enabled) => {
    setBusy(true);
    try {
      await setDigestEnabled(userId, enabled);
      toast.success(enabled
        ? `Daily reminders are on. The first one arrives at 7:00 AM.`
        : 'Daily reminders are off.');
    } catch (err) {
      console.error('[digest] could not save the preference:', err);
      toast.error(friendlyError(err, 'Could not save that. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const sendNow = async () => {
    setSending(true);
    try {
      const res = await sendDigestNow();
      if (res?.sent) toast.success(`Sent to ${res.to}. Check your inbox.`);
      // Nothing due is not a failure — say which it was rather than claiming
      // a send that never happened.
      else toast.info(res?.reason || 'There was nothing to send today.');
    } catch (err) {
      console.error('[digest] test send failed:', err);
      toast.error(digestErrorMessage(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <div className="field-row">
        <div className="field">
          <label className="label">Daily reminders</label>
          <select
            className="select"
            value={pref.enabled ? 'on' : 'off'}
            disabled={!loaded || busy || !userId}
            onChange={(e) => toggle(e.target.value === 'on')}
          >
            <option value="on">Enabled</option>
            <option value="off">Off</option>
          </select>
        </div>
        <div className="field">
          <label className="label">Goes to</label>
          <div className="pe-fld" style={{ minHeight: 34, display: 'flex', alignItems: 'center' }}>
            {address || <span className="muted">your account address</span>}
          </div>
        </div>
      </div>
      <p className="muted small" style={{ marginTop: 2 }}>
        Sent at <strong>7:00 AM</strong> Manila time, covering tasks assigned to you
        <em>and</em> anything you created that has not been handed to anyone, across every
        workspace you belong to. A morning with nothing due is skipped rather than sent empty.
        Off for everyone until each person switches it on here.
      </p>
      <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
        <button className="btn btn-sm" onClick={sendNow} disabled={sending || !userId}>
          {sending ? 'Sending…' : "Send me today's"}
        </button>
        <span className="muted small" style={{ alignSelf: 'center' }}>
          A test send goes only to you, and does not use up the day's one.
        </span>
      </div>
    </>
  );
}

// Settings → Notifications → Assistant. Per device, like the alerts below: the
// AI it uses is this computer's.
function AssistantSettings({ settings, update }) {
  const prefs = { ...DEFAULT_ASSISTANT, ...(settings.assistant || {}) };
  const set = (patch) => update({ assistant: { ...prefs, ...patch } });
  return (
    <>
      <div className="field-row">
        <div className="field">
          <label className="label" htmlFor="assistant-on">Daily plan</label>
          <select id="assistant-on" className="select" value={prefs.enabled ? 'on' : 'off'} onChange={(e) => set({ enabled: e.target.value === 'on' })}>
            <option value="on">Enabled</option>
            <option value="off">Off</option>
          </select>
        </div>
        <div className="field">
          <label className="label" htmlFor="assistant-time">Plan at</label>
          <input id="assistant-time" className="input" type="time" value={prefs.planTime} disabled={!prefs.enabled}
            onChange={(e) => { if (e.target.value) set({ planTime: e.target.value }); }} />
        </div>
      </div>
      <p className="muted small" style={{ marginTop: 2 }}>
        It plans the first time Task Monitor is open at or after this time, and reminds you only while
        it is open. The quiet hours below apply here too.
      </p>
    </>
  );
}

// Collapsed-by-default section — native <details> so no extra state is
// needed. Header keeps the same accent-dot title look as the other cards.
function DueAlertSettings({ settings, update }) {
  const prefs = { ...DEFAULT_DUE_ALERT_SETTINGS, ...(settings.dueAlerts || {}) };
  const set = (patch) => update({ dueAlerts: { ...prefs, ...patch } });
  const [pinged, setPinged] = useState(false);
  const showNow = () => {
    // Clear this device's snooze/skip state so the next eligible task shows
    // on the next queue tick — the storage write also wakes other tabs.
    const uid = auth.currentUser?.uid;
    if (uid) { saveAlertState(uid, { snoozes: {}, skips: [] }); setMutedOn(uid, null); }
    window.dispatchEvent(new CustomEvent('task-monitor:due-alerts-refresh'));
    setPinged(true);
    setTimeout(() => setPinged(false), 1500);
  };
  return (
    <>
      <div className="field-row">
        <div className="field">
          <label className="label">In-app alerts</label>
          <select
            className="select"
            value={prefs.enabled ? 'on' : 'off'}
            onChange={(e) => set({ enabled: e.target.value === 'on' })}
          >
            <option value="on">Enabled</option>
            <option value="off">Off</option>
          </select>
        </div>
        <div className="field">
          <label className="label">Alert how early</label>
          <select
            className="select"
            value={prefs.leadDays}
            onChange={(e) => set({ leadDays: Number(e.target.value) })}
            disabled={!prefs.enabled}
          >
            <option value={0}>On the due date (and overdue)</option>
            <option value={1}>1 day before</option>
            <option value={2}>2 days before</option>
            <option value={3}>3 days before</option>
            <option value={7}>1 week before</option>
          </select>
        </div>
      </div>
      <div className="field-row">
        <div className="field">
          <label className="label">Default snooze</label>
          <select
            className="select"
            value={prefs.defaultSnoozeMin}
            onChange={(e) => set({ defaultSnoozeMin: Number(e.target.value) })}
            disabled={!prefs.enabled}
          >
            <option value={5}>5 minutes</option>
            <option value={15}>15 minutes</option>
            <option value={30}>30 minutes</option>
            <option value={60}>1 hour</option>
          </select>
        </div>
        <div className="field">
          <label className="label">Quiet hours (no alerts between)</label>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input
              className="input" type="time" value={prefs.quietFrom}
              onChange={(e) => set({ quietFrom: e.target.value })} disabled={!prefs.enabled}
              aria-label="Quiet hours start"
            />
            <span className="muted small">to</span>
            <input
              className="input" type="time" value={prefs.quietTo}
              onChange={(e) => set({ quietTo: e.target.value })} disabled={!prefs.enabled}
              aria-label="Quiet hours end"
            />
            {(prefs.quietFrom || prefs.quietTo) && (
              <button className="btn btn-sm btn-ghost" onClick={() => set({ quietFrom: '', quietTo: '' })}>Clear</button>
            )}
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8, flexWrap: 'wrap' }}>
        <button className="btn" onClick={showNow} disabled={!prefs.enabled}>
          {pinged ? '✓ Snoozes cleared' : 'Show next due task now'}
        </button>
        <span className="muted small">Clears snoozed, skipped and closed alerts on this device; the next due task appears within a moment.</span>
      </div>
    </>
  );
}

function CollapsibleSection({ id, title, children }) {
  return (
    <details id={id} className="review-section settings-collapsible htu-section">
      <summary className="settings-collapsible-summary">
        <span className="settings-collapsible-title">{title}</span>
        <svg className="settings-collapsible-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </summary>
      <div className="settings-collapsible-body">{children}</div>
    </details>
  );
}

// Small copy-to-clipboard button with transient "Copied" feedback.
function CopyButton({ value, label = '⎘ Copy' }) {
  const [ok, setOk] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setOk(true);
      setTimeout(() => setOk(false), 1500);
    } catch (err) {
      console.error('clipboard copy failed', err);
    }
  };
  return (
    <button type="button" className="btn btn-sm" onClick={copy} style={{ whiteSpace: 'nowrap' }}>
      {ok ? '✓ Copied' : label}
    </button>
  );
}

function exportData(data, userId) {
  // Everything, not just the three collections the first version covered —
  // a backup that silently omits your goals and minutes is not a backup.
  const payload = {
    exportedAt: new Date().toISOString(),
    exportedBy: userId,
    version: 2,
    counts: Object.fromEntries(
      Object.entries(data).map(([k, v]) => [k, Array.isArray(v) ? v.length : 0]),
    ),
    ...data,
  };
  // Strip Firestore Timestamp internals to readable ISO strings
  const replacer = (k, v) => {
    if (v && typeof v.toDate === 'function') return v.toDate().toISOString();
    return v;
  };
  return downloadFile('task-monitor-export', 'json', JSON.stringify(payload, replacer, 2));
}

const EVENT_OPTIONS = [
  { value: 'task.created',   label: 'Task created' },
  { value: 'task.updated',   label: 'Task updated' },
  { value: 'task.completed', label: 'Task completed' },
  { value: 'task.deleted',   label: 'Task deleted' },
  { value: 'activity.logged',label: 'Activity logged' },
];

function WebhooksSection({ userId }) {
  const ask = useDialog();
  const { hooks } = useWebhooks();
  const workspaceId = useActiveWorkspaceId();
  const [editing, setEditing] = useState(null);
  const [deliveries, setDeliveries] = useState([]);
  const [showLog, setShowLog] = useState(false);

  useEffect(() => {
    if (!showLog || !workspaceId) return undefined;
    return subscribeToWebhookDeliveries(workspaceId, setDeliveries);
  }, [showLog, workspaceId]);

  // The most recent attempt per webhook, so each row can say how it is doing.
  const lastByHook = useMemo(() => {
    const map = new Map();
    for (const d of deliveries) if (!map.has(d.webhookId)) map.set(d.webhookId, d);
    return map;
  }, [deliveries]);

  return (
    <section id="settings-webhooks" className="review-section htu-section">
      <h2 className="review-h2">Webhooks</h2>
      <p className="muted small" style={{ marginTop: 0 }}>
        Send an automatic message to another tool — Slack, Make, Zapier — when
        something changes here. Each message is signed with your secret so the
        other tool can check it really came from you.
      </p>
      <p className="muted small">
        To make this app do something itself — tell a person, assign a task, open
        a follow-up — use <strong>Automations</strong>, below.
      </p>

      {hooks.length === 0 ? (
        <p className="muted small">No webhooks configured.</p>
      ) : (
        <ul className="dep-list">
          {hooks.map((h) => (
            <li key={h.id} className="dep-item" style={{ gridTemplateColumns: 'auto 1fr auto auto auto' }}>
              <span className={`badge badge-soft-${h.enabled ? 'success' : 'muted'}`}>
                {h.enabled ? 'on' : 'off'}
              </span>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                <strong>{h.name || '(unnamed)'}</strong>
                <span className="muted small" style={{ marginLeft: 8 }}>{h.url}</span>
              </span>
              <span className="muted small">
                {(h.events || []).length} event{(h.events || []).length === 1 ? '' : 's'}
                {lastByHook.get(h.id) && (
                  <>
                    {' · '}
                    <span className={lastByHook.get(h.id).ok ? 'ok-text' : 'link-danger'}>
                      {lastByHook.get(h.id).ok ? 'last one delivered' : 'last one failed'}
                    </span>
                  </>
                )}
              </span>
              <button className="btn btn-sm btn-ghost" onClick={() => setEditing(h)}>Edit</button>
              <button className="btn btn-sm btn-ghost link-danger" onClick={async () => {
                if (await ask.confirm({ title: 'Delete this webhook?', confirmLabel: 'Delete', danger: true })) softDeleteWebhook(h.id);
              }}>✕</button>
            </li>
          ))}
        </ul>
      )}

      <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
        <button className="btn btn-sm" onClick={() => setEditing('new')}>
          + New webhook
        </button>
        {hooks.length > 0 && (
          <button className="btn btn-sm btn-ghost" onClick={() => setShowLog((v) => !v)}>
            {showLog ? 'Hide delivery history' : 'Delivery history'}
          </button>
        )}
      </div>

      {showLog && (
        <div style={{ marginTop: 12 }}>
          <p className="muted small" style={{ marginTop: 0 }}>
            The last 50 attempts, newest first. Kept for 30 days.
          </p>
          {deliveries.length === 0 ? (
            <p className="muted small">
              Nothing sent yet. A message goes out the next time one of the events
              you picked happens.
            </p>
          ) : (
            <ul className="dep-list">
              {deliveries.map((d) => (
                <li key={d.id} className="dep-item" style={{ gridTemplateColumns: 'auto auto 1fr auto' }}>
                  <span className={`badge badge-soft-${d.ok ? 'success' : 'danger'}`}>
                    {d.ok ? 'sent' : 'failed'}
                  </span>
                  <span className="muted small">{d.event}</span>
                  <span className="small" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    <strong>{d.webhookName || d.url}</strong>
                    <span className="muted" style={{ marginLeft: 8 }}>{d.message}</span>
                  </span>
                  <span className="muted small">
                    {d.at?.toDate ? d.at.toDate().toLocaleString() : ''}
                    {d.attempts > 1 && ` · ${d.attempts} tries`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {editing && (
        <WebhookEditor
          hook={editing === 'new' ? null : editing}
          userId={userId}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}

function WebhookEditor({ hook, userId, onClose }) {
  const modal = useModalDialog({ onClose });
  const toast = useToast();
  const workspaceId = useActiveWorkspaceId();
  const isNew = !hook;
  const [name, setName]   = useState(hook?.name || '');
  const [url, setUrl]     = useState(hook?.url || '');
  const [secret, setSecret] = useState(hook?.secret || '');
  const [events, setEvents] = useState(hook?.events || ['task.created', 'task.completed']);
  const [enabled, setEnabled] = useState(hook?.enabled !== false);
  const [busy, setBusy] = useState(false);

  const toggleEvent = (ev) => {
    setEvents(events.includes(ev) ? events.filter((e) => e !== ev) : [...events, ev]);
  };

  const save = async () => {
    if (!url.trim()) { toast.error('URL is required.'); return; }
    setBusy(true);
    try {
      if (isNew) await addWebhook(userId, { workspaceId, name, url, secret, events, enabled });
      else       await updateWebhook(hook.id, { name, url, secret, events, enabled });
      onClose();
    } catch (err) {
      console.error(err);
      toast.error(friendlyError(err, 'Could not save webhook. Please try again.'));
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" {...modal.backdropProps}>
      <div className="modal" style={{ maxWidth: 540 }} {...modal.dialogProps}>
        <h3 className="modal-title" id={modal.titleId}>{isNew ? 'New webhook' : 'Edit webhook'}</h3>
        <div className="field">
          <label className="label">Name</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Slack #project-updates" />
        </div>
        <div className="field">
          <label className="label">URL</label>
          <input className="input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://hooks.slack.com/services/…" />
        </div>
        <div className="field">
          <label className="label">Secret (optional)</label>
          <input className="input" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder="HMAC signing secret" />
        </div>
        <div className="field">
          <label className="label">Events</label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {EVENT_OPTIONS.map((o) => (
              <button
                key={o.value}
                type="button"
                className={`chip ${events.includes(o.value) ? 'active' : ''}`}
                onClick={() => toggleEvent(o.value)}
              >{o.label}</button>
            ))}
          </div>
        </div>
        <div className="field">
          <label className="label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} style={{ accentColor: 'var(--c-accent)' }} />
            <span>Enabled</span>
          </label>
        </div>
        <div className="modal-actions">
          <div style={{ flex: 1 }} />
          <button className="btn" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="btn btn-primary" onClick={save} disabled={busy || !url.trim()}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Workspaces section ─────────────────────────────────────────────────────

function WorkspacesSection({ currentUser, isSuperadmin = false }) {
  const { workspaces } = useWorkspaces();
  const toast = useToast();
  const open = openWorkspaces(workspaces);
  const archived = archivedWorkspaces(workspaces);
  const [tab, setTab] = useState('active');       // 'active' | 'archived'
  const shown = tab === 'archived' ? archived : open;
  const activeId = useActiveWorkspaceId();
  const active = workspaces.find((w) => w.id === activeId);
  const [editing, setEditing] = useState(null);   // workspace or 'new'
  const [showMembers, setShowMembers] = useState(false);

  const makeActive = async (w) => {
    try {
      await updateWorkspace(w.id, { archived: false });
      toast.success(`“${w.name}” is active again.`, { undo: () => updateWorkspace(w.id, { archived: true }) });
    } catch (err) {
      console.error(err);
      toast.error(friendlyError(err, 'Could not make that workspace active.'));
    }
  };

  return (
    <section id="settings-workspaces" className="review-section htu-section">
      <h2 className="review-h2">Workspaces</h2>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
        <div style={{ flex: 1, minWidth: 240 }}>
          <p className="muted small" style={{ margin: 0 }}>
            {active && <>You are in <strong>{active.name}</strong>.</>}
          </p>
        </div>
        <span className="seg ws-seg" role="group" aria-label="Which workspaces to show">
          {[['active', 'Active', open.length], ['archived', 'Archived', archived.length]].map(([id, label, n]) => (
            <button key={id} type="button" className={`seg-btn${tab === id ? ' is-on' : ''}`}
              aria-pressed={tab === id} onClick={() => setTab(id)}>{label} ({n})</button>
          ))}
        </span>
        <button className="btn btn-primary" onClick={() => setEditing('new')}>+ New workspace</button>
      </div>

      {tab === 'archived' && archived.length === 0 && (
        <p className="muted small">No archived workspaces. To put one away, press Edit on it and tick “Archive this workspace”.</p>
      )}

      {shown.length > 0 && (
        <div className="ws-list">
          {shown.map((w) => {
            const isActive = w.id === activeId;
            const blocked = w.archived ? archiveBlockedReason(w, { uid: currentUser?.uid, workspaces }) : '';
            const myRole = w.acl?.[currentUser?.uid] || 'member';
            return (
              <div key={w.id} className={`ws-list-item ${isActive ? 'active' : ''}`}>
                <WorkspaceIcon workspace={w} size="sm" />
                <div className="ws-list-info">
                  <div className="ws-list-name">{w.name}</div>
                  <div className="muted small">
                    {w.members?.length || 0} member{w.members?.length === 1 ? '' : 's'} · your role: <strong>{myRole}</strong>
                  </div>
                  {w.description && <div className="muted small" style={{ marginTop: 2 }}>{w.description}</div>}
                </div>
                <div className="ws-list-actions">
                  {w.archived && (
                    <button className="btn btn-sm" disabled={!!blocked} title={blocked || undefined}
                      aria-label={`Make ${w.name} active`} onClick={() => makeActive(w)}>Make active</button>
                  )}
                  {!isActive && !w.archived && (
                    <button className="btn btn-sm" onClick={() => setActiveWorkspaceId(w.id)}>Switch to</button>
                  )}
                  <button className="btn btn-sm" onClick={() => setEditing(w)}>Edit</button>
                  <button className="btn btn-sm" onClick={() => setShowMembers(w)}>Members</button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {editing && (
        <WorkspaceEditor
          workspace={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}

      {showMembers && (
        <WorkspaceMembersModal
          workspace={showMembers}
          currentUid={currentUser?.uid}
          isAdmin={showMembers.acl?.[currentUser?.uid] === 'owner' || showMembers.acl?.[currentUser?.uid] === 'admin'}
          isSuperadmin={isSuperadmin}
          onClose={() => setShowMembers(false)}
        />
      )}
    </section>
  );
}

/**
 * The members modal is now a wrapper. Everything inside it — the list, the
 * roles, the invite form, the pending invites — is `WorkspaceMembers`, which
 * the Settings → Members PAGE renders too (T-0144). One implementation, so
 * inviting somebody from the page and from the modal cannot drift apart, and
 * `inviteFields()`'s three-fields-in-one-write rule is only written once.
 */
function WorkspaceMembersModal({ workspace, currentUid, isAdmin, isSuperadmin = false, onClose }) {
  const modal2 = useModalDialog({ onClose });
  return (
    <div className="modal-backdrop" {...modal2.backdropProps}>
      {/* Twice the standard modal, because what is inside it is the
          Access-control card: a five-column table whose name/email column is
          the only one that flexes, beside the role definitions. At 540 the
          names ellipsised and the two panels fought over the width. `.modal`
          is `width: 100%`, so a narrow screen still clamps this to the
          viewport rather than overflowing it. */}
      <div className="modal" style={{ maxWidth: 1080 }} {...modal2.dialogProps}>
        <h3 className="modal-title" id={modal2.titleId}>{workspace.name} — members</h3>
        <WorkspaceMembers
          workspace={workspace}
          currentUid={currentUid}
          isAdmin={isAdmin}
          isSuperadmin={isSuperadmin}
        />
        <div className="modal-actions">
          <div style={{ flex: 1 }} />
          <button className="btn" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

const ROLE_TITLE = { owner: 'Owner', admin: 'Admin', editor: 'Editor', viewer: 'Viewer' };

/**
 * Settings → Members, rebuilt to the Dashboard Explorer's Access-control card
 * (T-0155). Four tiles, a Role-assignments table, what each role can do, and
 * the invitations nobody has claimed.
 *
 * The two mockups disagree about where this belongs — Dashboard Explorer draws
 * it as "Access control", Settings Explorer as "Members". It stayed in
 * Settings: one surface, at the address the team already knows. What changed
 * is only how it looks.
 *
 * `projects` and `activities` are passed in because the Settings page already
 * subscribes to both; they make Scope and Last logged real rather than
 * decorative. Neither is required — the table degrades to "Workspace" and a
 * dash, which is the truth when nothing is known.
 */
export function WorkspaceMembers({
  workspace, currentUid, isAdmin, isSuperadmin = false, projects = [], activities = [],
}) {
  const toast = useToast();
  const ask = useDialog();
  const [newEmail, setNewEmail] = useState('');
  const [newUid, setNewUid] = useState('');
  const [newRole, setNewRole] = useState('editor');
  const [inviteError, setInviteError] = useState(null);
  const [invited, setInvited] = useState(null);
  const [busy, setBusy] = useState(false);
  // Resolve names for members whose profile isn't denormalized yet (added
  // before profile-snapshotting). Best-effort; persists what it can.
  const [resolved, setResolved] = useState({});
  useEffect(() => {
    let alive = true;
    backfillWorkspaceMemberProfiles(workspace).then((map) => { if (alive) setResolved(map); }).catch(() => {});
    return () => { alive = false; };
  }, [workspace.id, (workspace.members || []).join(',')]);
  const profOf = (uid) => workspace.memberProfiles?.[uid] || resolved[uid] || null;
  const pendingInvites = (workspace.pendingInvites || [])
    .filter((i) => i?.email)
    .sort((a, b) => String(a.email).localeCompare(String(b.email)));

  // The normal way in: type an email. Nobody has to find a Firebase UID, and
  // the person joins themselves next time they open the app.
  const invite = async () => {
    setInviteError(null); setInvited(null);
    const check = validateInvite(newEmail, newRole, workspace);
    if (!check.ok) { setInviteError(check.error); return; }
    setBusy(true);
    try {
      await inviteToWorkspaceByEmail(workspace, check.email, check.role, currentUid);
      setInvited(check.email);
      setNewEmail('');
    } catch (err) {
      console.error(err);
      setInviteError(friendlyError(err, 'Could not send that invitation. Try again.'));
    } finally { setBusy(false); }
  };

  const withdraw = async (email) => {
    setBusy(true);
    try { await revokeWorkspaceInvite(workspace, email); }
    catch (err) { console.error(err); setInviteError(friendlyError(err, 'Could not withdraw that invitation.')); }
    finally { setBusy(false); }
  };

  // Escape hatch for a superadmin who already has an Account ID in hand.
  const add = async () => {
    if (!newUid.trim()) return;
    setBusy(true);
    try { await addWorkspaceMember(workspace, newUid.trim(), newRole); setNewUid(''); }
    catch (err) { console.error(err); toast.error(friendlyError(err, 'Could not add that member.')); }
    finally { setBusy(false); }
  };
  const remove = async (uid) => {
    const prof = profOf(uid);
    const who = prof?.displayName || prof?.email || uid;
    if (!await ask.confirm({ title: `Remove member ${who}?`, confirmLabel: 'Remove', danger: true })) return;
    setBusy(true);
    try { await removeWorkspaceMember(workspace, uid); }
    catch (err) { console.error(err); toast.error('Could not remove member: ' + (err.message || '')); }
    finally { setBusy(false); }
  };
  const changeRole = async (uid, role) => {
    setBusy(true);
    try { await updateWorkspaceMemberRole(workspace, uid, role); }
    catch (err) { console.error(err); toast.error('Could not change role: ' + (err.message || '')); }
    finally { setBusy(false); }
  };

  const tiles = accessTiles(workspace, pendingInvites);
  const counts = roleCounts(workspace);

  return (
    <>
      {/* ── the four tiles ── */}
      <div className="ac-tiles">
        {tiles.map((t) => (
          <div key={t.id} className={`ac-tile tone-${t.tone}`}>
            <div className="ac-tile-label">{t.label}</div>
            <div className="ac-tile-value">{t.value}</div>
            <div className="ac-tile-sub">{t.sub}</div>
          </div>
        ))}
      </div>

      <div className="ac-split">
        {/* ── Role assignments ── */}
        <section className="ac-panel">
          <div className="ac-panel-head">
            <span className="bx-h">Role assignments</span>
            {isAdmin && (
              <button
                type="button"
                className="ac-invite-btn"
                onClick={() => document.getElementById('ac-invite-email')?.focus()}
              >+ Invite member</button>
            )}
          </div>

          <div className="ac-thead">
            <span>Member</span><span>Role</span><span>Scope</span><span>Last logged</span>
          </div>

          {(workspace.members || []).map((uid, i) => {
            const role = roleOf(workspace, uid);
            const isMe = uid === currentUid;
            const prof = profOf(uid);
            const primary = memberLabel(uid, workspace.memberProfiles || {}, { selfUid: currentUid })
              || memberLabel(uid, { [uid]: prof || {} }, { selfUid: currentUid });
            const secondary = memberSubLabel(uid, { [uid]: prof || {} });
            const scope = scopeOf(uid, projects);
            const seen = lastLogged(uid, activities);
            return (
              <div key={uid} className={`ac-row${i % 2 ? ' alt' : ''}`}>
                <span className="ac-who">
                  <Avatar id={uid} name={primary} photo={prof?.photoURL} size={30} />
                  <span className="ac-who-text">
                    <span className="ac-name">
                      {primary}{isMe && <span className="ac-you"> (you)</span>}
                    </span>
                    <span className="ac-email">
                      {secondary || (isSuperadmin ? uid : '—')}
                    </span>
                  </span>
                </span>

                <span className="ac-cell">
                  {isAdmin && role !== 'owner' ? (
                    <select
                      className="ac-role-select"
                      value={role}
                      onChange={(e) => changeRole(uid, e.target.value)}
                      disabled={busy}
                      aria-label={`Role for ${primary}`}
                    >
                      <option value="admin">Admin</option>
                      <option value="editor">Editor</option>
                      <option value="viewer">Viewer</option>
                    </select>
                  ) : (
                    <span className={`ac-role role-${role}`}>{ROLE_TITLE[role] || role}</span>
                  )}
                </span>

                <span className="ac-cell ac-scope" title={scope.count
                  ? `Named directly on ${scope.label}`
                  : 'Access comes from the workspace, not from a single project'}>{scope.label}</span>

                <span className="ac-cell ac-seen" title={seen
                  ? 'Newest activity of theirs in the entries loaded'
                  : 'Nothing of theirs in the entries loaded — not necessarily never'}>
                  {seen || '—'}
                </span>

                {isAdmin && role !== 'owner' && (
                  <button
                    className="ac-remove"
                    onClick={() => remove(uid)}
                    disabled={busy}
                    title={`Remove ${primary}`}
                    aria-label={`Remove ${primary}`}
                  >✕</button>
                )}
              </div>
            );
          })}

          <p className="ac-foot">
            Last logged is read from the activity entries currently loaded, so a
            dash means nothing of theirs is in that window — not that they have
            never been here.
          </p>
        </section>

        <div className="ac-side">
          {/* ── Role definitions ── */}
          <section className="ac-card">
            <div className="bx-h-sm">Role definitions</div>
            <p className="ac-card-sub">What each role can do in this workspace.</p>
            <div className="ac-roles">
              {ROLES.map((r) => (
                <div key={r.id} className="ac-roledef">
                  <div className="ac-roledef-top">
                    <span className={`ac-role role-${r.id}`}>{r.label}</span>
                    <span className="ac-roledef-count">
                      {counts[r.id]} member{counts[r.id] === 1 ? '' : 's'}
                    </span>
                  </div>
                  <p className="ac-roledef-perms">{r.perms}</p>
                </div>
              ))}
            </div>
          </section>

          {/* ── Pending invites ── */}
          <section className="ac-card">
            <div className="bx-h-sm">Pending invites</div>
            {pendingInvites.length === 0 ? (
              <p className="ac-card-sub" style={{ margin: 0 }}>Nobody is waiting to join.</p>
            ) : (
              <div className="ac-invites">
                {pendingInvites.map((inv) => (
                  <div key={inv.email} className="ac-invite">
                    <div className="ac-invite-text">
                      <div className="ac-invite-email">{inv.email}</div>
                      {/* No email is sent and an invitation carries no expiry —
                          neither is claimed here. */}
                      <div className="ac-invite-meta">
                        Joins as {ROLE_TITLE[inv.role] || inv.role} when they next sign in
                      </div>
                    </div>
                    {isAdmin && (
                      <button
                        className="ac-withdraw"
                        onClick={() => withdraw(inv.email)}
                        disabled={busy}
                        title={`Withdraw the invitation to ${inv.email}`}
                        aria-label={`Withdraw the invitation to ${inv.email}`}
                      >Withdraw</button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

        {isAdmin && (
          <div className="field" style={{ marginTop: 12 }}>
            <label className="label">Invite someone by email</label>
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                className="input input-sm"
                id="ac-invite-email"
                type="email"
                value={newEmail}
                onChange={(e) => { setNewEmail(e.target.value); setInviteError(null); }}
                onKeyDown={(e) => { if (e.key === 'Enter') invite(); }}
                placeholder="name@company.com"
                autoComplete="off"
                style={{ flex: 1 }}
              />
              <select className="select select-sm" value={newRole} onChange={(e) => setNewRole(e.target.value)} style={{ width: 110 }}>
                <option value="admin">admin</option>
                <option value="editor">editor</option>
                <option value="viewer">viewer</option>
              </select>
              <button className="btn btn-sm btn-primary" onClick={invite} disabled={busy || !newEmail.trim()}>
                Invite
              </button>
            </div>
            {inviteError && <p className="auth-error-msg" style={{ marginTop: 6 }}>{inviteError}</p>}
            {invited && (
              <p className="muted small" style={{ marginTop: 6 }}>
                <span className="badge badge-soft-success">Invited</span>{' '}
                {invited} joins this workspace the next time they sign in. No email is
                sent — tell them it is waiting.
              </p>
            )}
            <p className="muted small" style={{ marginTop: 6 }}>
              They can already have an account or not — either way, the invitation is
              waiting for them when they sign in with that address.
            </p>

            {isSuperadmin && (
              <details style={{ marginTop: 10 }}>
                <summary className="muted small" style={{ cursor: 'pointer' }}>
                  Add by Account ID (advanced)
                </summary>
                <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                  <input
                    className="input input-sm mono"
                    value={newUid}
                    onChange={(e) => setNewUid(e.target.value)}
                    placeholder="Account ID"
                    style={{ flex: 1 }}
                  />
                  <button className="btn btn-sm" onClick={add} disabled={busy || !newUid.trim()}>Add</button>
                </div>
                <p className="muted small" style={{ marginTop: 6 }}>
                  Adds someone immediately, without waiting for them to sign in. Account
                  IDs are listed in <em>Settings → User Management</em>.
                </p>
              </details>
            )}
          </div>
        )}

    </>
  );
}

// ─── User Management (superadmin only) ──────────────────────────────────────

function UserManagementSection({ currentUid }) {
  const toast = useToast();
  const ask = useDialog();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('pending');  // 'pending' | 'approved' | 'rejected' | 'all'
  const [busyUid, setBusyUid] = useState(null);
  // Companies are needed for the per-user "Company" dropdown. Superadmin
  // only — and this section already only renders for superadmins.
  const { companies } = useAllCompanies(true);

  const handleAssignCompany = async (uid, companyId) => {
    setBusyUid(uid);
    try { await setUserCompany(uid, companyId || null); }
    catch (err) { toast.error(friendlyError(err, 'Failed to assign company.')); }
    finally { setBusyUid(null); }
  };

  useEffect(() => {
    setLoading(true);
    const unsub = subscribeToAllUsers((list) => {
      setUsers(list);
      setLoading(false);
    });
    return () => unsub();
  }, []);

  const filtered = users.filter((u) => filter === 'all' ? true : u.status === filter);
  const counts = {
    pending:  users.filter((u) => u.status === 'pending').length,
    approved: users.filter((u) => u.status === 'approved').length,
    rejected: users.filter((u) => u.status === 'rejected').length,
  };

  const handleApprove = async (uid) => {
    setBusyUid(uid);
    try { await approveUser(uid, currentUid); }
    catch (err) { toast.error(friendlyError(err, 'Failed to approve.')); }
    finally { setBusyUid(null); }
  };
  const handleReject = async (uid) => {
    if (!await ask.confirm({ title: 'Reject this user?', message: 'They will be blocked from accessing the app.', confirmLabel: 'Yes' })) return;
    setBusyUid(uid);
    try { await rejectUser(uid, currentUid); }
    catch (err) { toast.error(friendlyError(err, 'Failed to reject.')); }
    finally { setBusyUid(null); }
  };
  const handleToggleRole = async (uid, currentRole) => {
    const nextRole = currentRole === 'superadmin' ? 'user' : 'superadmin';
    if (!await ask.confirm({ title: `Change role to "${nextRole}"?`, confirmLabel: 'Yes' })) return;
    setBusyUid(uid);
    try { await setUserRole(uid, nextRole); }
    catch (err) { toast.error(friendlyError(err, 'Failed to change role.')); }
    finally { setBusyUid(null); }
  };

  return (
    <section id="settings-users" className="review-section htu-section">
      <h2 className="review-h2">User Management</h2>
      <p className="muted small" style={{ marginTop: 0 }}>
        Approve or reject sign-in requests. Superadmin emails
        ({SUPERADMIN_EMAILS.join(', ')}) are auto-approved on first sign-in.
      </p>

      <div className="field" style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
        {[
          { id: 'pending',  label: `Pending (${counts.pending})` },
          { id: 'approved', label: `Approved (${counts.approved})` },
          { id: 'rejected', label: `Rejected (${counts.rejected})` },
          { id: 'all',      label: `All (${users.length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`btn btn-sm ${filter === tab.id ? 'btn-primary' : ''}`}
            onClick={() => setFilter(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="muted small">Loading users…</p>
      ) : filtered.length === 0 ? (
        <p className="muted small">
          {filter === 'pending' ? 'No pending requests.' : `No ${filter} users.`}
        </p>
      ) : (
        <div className="user-mgmt-list">
          {filtered.map((u) => (
            <div key={u.id} className="user-mgmt-row">
              {u.photoURL ? (
                <img src={u.photoURL} alt="" className="um-avatar" />
              ) : (
                <div className="um-avatar fallback">
                  {(u.displayName || u.email || '?')[0].toUpperCase()}
                </div>
              )}
              <div className="um-info">
                <div className="um-name">
                  {u.displayName || '(no name)'}
                  {u.role === 'superadmin' && (
                    <span className="badge badge-soft-info" style={{ marginLeft: 6 }}>superadmin</span>
                  )}
                </div>
                <div className="um-email">{u.email}</div>
                <div className="um-id">
                  <span className="um-id-label">Account ID</span>
                  <code className="um-id-value" title={u.id}>{u.id}</code>
                  <CopyButton value={u.id} label="⎘ Copy ID" />
                </div>
                {u.status === 'approved' && (() => {
                  const assignedCompany = companies.find((c) => c.id === u.companyId);
                  const companyHasKey = assignedCompany?.hasApiKey ?? !!String(assignedCompany?.anthropicApiKey || '').trim();
                  const aiBlocked = !u.companyId || !companyHasKey;
                  const aiBlockedReason = !u.companyId
                    ? 'Unassigned — AI disabled for this user.'
                    : `Company "${assignedCompany?.name}" has no AI key — AI disabled for this user.`;
                  return (
                    <div className="um-company-row">
                      <label className="small muted" style={{ marginRight: 6 }}>Company:</label>
                      <select
                        className="select select-sm"
                        value={u.companyId || ''}
                        disabled={busyUid === u.id}
                        onChange={(e) => handleAssignCompany(u.id, e.target.value)}
                        title="Assign this user to a company (their AI calls bill to that company's API key)"
                      >
                        <option value="">— Unassigned —</option>
                        {companies.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}{(c.hasApiKey ?? !!c.anthropicApiKey) ? '' : ' (no key)'}
                          </option>
                        ))}
                      </select>
                      {u.role !== 'superadmin' && aiBlocked && (
                        <span className="badge badge-soft-warn" title={aiBlockedReason}>
                          AI off
                        </span>
                      )}
                    </div>
                  );
                })()}
              </div>
              <span
                className={`badge badge-soft-${
                  u.status === 'approved' ? 'success'
                    : u.status === 'rejected' ? 'danger'
                    : 'warn'
                }`}
              >
                {u.status}
              </span>
              <div className="um-actions">
                {u.status === 'pending' && (
                  <>
                    <button
                      className="btn btn-sm btn-primary"
                      onClick={() => handleApprove(u.id)}
                      disabled={busyUid === u.id}
                    >
                      Approve
                    </button>
                    <button
                      className="btn btn-sm btn-ghost link-danger"
                      onClick={() => handleReject(u.id)}
                      disabled={busyUid === u.id}
                    >
                      Reject
                    </button>
                  </>
                )}
                {u.status === 'approved' && u.id !== currentUid && (
                  <>
                    <button
                      className="btn btn-sm"
                      onClick={() => handleToggleRole(u.id, u.role)}
                      disabled={busyUid === u.id}
                      title={u.role === 'superadmin' ? 'Demote to user' : 'Promote to superadmin'}
                    >
                      {u.role === 'superadmin' ? '↓ Demote' : '↑ Make admin'}
                    </button>
                    <button
                      className="btn btn-sm btn-ghost link-danger"
                      onClick={() => handleReject(u.id)}
                      disabled={busyUid === u.id}
                    >
                      Revoke
                    </button>
                  </>
                )}
                {u.status === 'rejected' && (
                  <button
                    className="btn btn-sm btn-primary"
                    onClick={() => handleApprove(u.id)}
                    disabled={busyUid === u.id}
                  >
                    Restore
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

// ─── Companies management (superadmin only) ─────────────────────────────────
// One row per company. Inline-editable name + Anthropic API key + model.
// Save commits to Firestore. Soft-delete (archives) on Delete.

function CompaniesManagementSection() {
  const toast = useToast();
  const { companies, loading } = useAllCompanies(true);
  const { userId } = useAuth();
  const [creatingName, setCreatingName] = useState('');
  const [busy, setBusy] = useState(false);
  const [migrated, setMigrated] = useState(null);

  // One-off: a key still sitting on a company document is readable by every
  // member of that company. Move it into the secret and delete it from the
  // document the moment a superadmin opens this page. Idempotent.
  const migrationRun = useRef(false);
  useEffect(() => {
    if (loading || migrationRun.current) return;
    const legacy = companies.filter((c) => String(c.anthropicApiKey || '').trim());
    if (legacy.length === 0) { migrationRun.current = true; return; }
    migrationRun.current = true;
    migrateCompanyKeys(legacy)
      .then((res) => { if (res.moved) setMigrated(res.moved); })
      .catch((err) => console.error('[company-key-migration] failed:', err));
  }, [companies, loading]);

  const handleCreate = async () => {
    const name = creatingName.trim();
    if (!name) return;
    setBusy(true);
    try {
      await addCompany(userId, { name });
      setCreatingName('');
    } catch (err) {
      toast.error(friendlyError(err, 'Failed to create company.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <CollapsibleSection id="settings-companies" title="Companies">
      <p className="muted small" style={{ marginTop: 0 }}>
        Each company has its own AI API key. Users you assign to a company use
        that company's key for all AI features, so you can budget AI spend per
        company. The key is held on the server — members' AI requests go through
        it and never receive the key itself. <strong>Enable AI</strong> on a row
        grants that company access; members never see these settings. Need a key?
        Contact{' '}
        <a className="table-link" href="mailto:hello@blueinnovation.ph">hello@blueinnovation.ph</a>.
      </p>

      {migrated > 0 && (
        <p className="muted small">
          <span className="badge badge-soft-success">Secured</span>{' '}
          Moved {migrated} API key{migrated === 1 ? '' : 's'} out of the company
          record and into server-only storage. Members can no longer read them.
        </p>
      )}

      <div className="company-create-row">
        <input
          type="text"
          className="input"
          value={creatingName}
          onChange={(e) => setCreatingName(e.target.value)}
          placeholder="New company name…"
          onKeyDown={(e) => { if (e.key === 'Enter') handleCreate(); }}
        />
        <button
          type="button"
          className="btn btn-primary"
          onClick={handleCreate}
          disabled={busy || !creatingName.trim()}
        >
          + Create company
        </button>
      </div>

      {loading ? (
        <p className="muted small" style={{ marginTop: 12 }}>Loading companies…</p>
      ) : companies.length === 0 ? (
        <p className="muted small" style={{ marginTop: 12 }}>
          No companies yet. Create one above, then assign users to it from User Management.
        </p>
      ) : (
        <div className="company-list">
          {companies.map((c) => <CompanyRow key={c.id} company={c} />)}
        </div>
      )}
    </CollapsibleSection>
  );
}

// Models a company can be billed for, in plain words. A free-text box here
// meant a typo silently broke every AI feature for that company.
const COMPANY_MODEL_CHOICES = [
  { value: 'claude-sonnet-4-5-20250929', label: 'Sonnet — balanced speed and quality (default)' },
  { value: 'claude-opus-4-5-20251101',   label: 'Opus — deepest thinking, most expensive' },
  { value: 'claude-haiku-4-5-20251001',  label: 'Haiku — fastest and cheapest' },
];

function CompanyRow({ company }) {
  const toast = useToast();
  const ask = useDialog();
  const [name, setName]     = useState(company.name || '');
  // The key is NOT on the company document any more — it lives in a secret
  // only a superadmin can read. This box starts blank and means "replace the
  // key with this"; leaving it blank changes nothing.
  const [apiKey, setApiKey] = useState('');
  const [model, setModel]   = useState(company.anthropicModel  || 'claude-sonnet-4-5-20250929');
  // Legacy companies predate the switch, so a missing field means "allowed".
  const [aiEnabled, setAiEnabled] = useState(company.aiEnabled !== false);
  const [showKey, setShowKey] = useState(false);
  const [busy, setBusy] = useState(false);
  const [savedAt, setSavedAt] = useState(null);

  // Resync local editable state with the prop when Firestore pushes an
  // external change to this company doc. This is the controlled-input sync
  // pattern — necessary because the same admin's *other* device could edit
  // the same row concurrently. Linter flags setState-in-effect but it's
  // intentional and self-contained here.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setName(company.name || ''); }, [company.name]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setModel(company.anthropicModel || 'claude-sonnet-4-5-20250929'); }, [company.anthropicModel]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setAiEnabled(company.aiEnabled !== false); }, [company.aiEnabled]);

  const hasKey = company.hasApiKey ?? !!String(company.anthropicApiKey || '').trim();

  const dirty =
    name.trim() !== (company.name || '') ||
    apiKey.trim() !== '' ||
    model.trim() !== (company.anthropicModel || 'claude-sonnet-4-5-20250929') ||
    aiEnabled !== (company.aiEnabled !== false);

  const save = async () => {
    if (!name.trim()) { toast.error('Company name cannot be empty.'); return; }
    setBusy(true);
    try {
      await updateCompany(company.id, {
        name: name.trim(),
        // Only send a key when one was typed — an empty box means "leave it".
        ...(apiKey.trim() ? { anthropicApiKey: apiKey.trim() } : {}),
        anthropicModel:  model || 'claude-sonnet-4-5-20250929',
        aiEnabled,
      });
      setApiKey('');
      setSavedAt(Date.now());
      setTimeout(() => setSavedAt(null), 2500);
    } catch (err) {
      toast.error(friendlyError(err, 'Failed to save.'));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!await ask.confirm({ title: `Delete company "${company.name}"? Users assigned to it will fall back to unassigned. This is a soft delete.`, confirmLabel: 'Delete', danger: true })) return;
    setBusy(true);
    try { await softDeleteCompany(company.id); }
    catch (err) { toast.error(friendlyError(err, 'Failed to delete.')); }
    finally { setBusy(false); }
  };

  // Flipping AI access is a one-click decision, so it commits on its own
  // rather than waiting for Save — the row's other fields are text you edit
  // then confirm, this is a switch you throw.
  const toggleAi = async () => {
    const next = !aiEnabled;
    if (!next && !await ask.confirm({ title: `Turn AI off for "${company.name}"? Its members lose every AI feature until you turn it back on.`, confirmLabel: 'Yes' })) return;
    setAiEnabled(next);
    setBusy(true);
    try {
      await updateCompany(company.id, { aiEnabled: next });
      setSavedAt(Date.now());
      setTimeout(() => setSavedAt(null), 2500);
    } catch (err) {
      setAiEnabled(!next);   // roll back the optimistic flip
      toast.error(friendlyError(err, 'Failed to change AI access.'));
    } finally {
      setBusy(false);
    }
  };

  const keyStatus = hasKey
    ? <span className="badge badge-soft-success">key set</span>
    : <span className="badge badge-soft-warn">no key</span>;

  return (
    <div className="company-row">
      <div className="company-row-head">
        <input
          type="text"
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Company name"
        />
        {keyStatus}
        {aiEnabled
          ? <span className="badge badge-soft-success">AI brain: on</span>
          : <span className="badge badge-soft-warn">AI brain: off</span>}
        <div style={{ flex: 1 }} />
        {savedAt && <span className="badge badge-soft-success">✓ Saved</span>}
        <button
          type="button"
          className={`btn btn-sm ${aiEnabled ? 'btn-ghost link-danger' : 'btn-primary'}`}
          onClick={toggleAi}
          disabled={busy}
          title={aiEnabled
            ? 'Revoke this company\u2019s access to the AI brain'
            : 'Allow this company to use the AI brain'}
        >
          {aiEnabled ? 'Disable AI' : 'Enable AI'}
        </button>
        <button className="btn btn-sm" onClick={save} disabled={busy || !dirty}>
          {busy ? 'Saving…' : 'Save'}
        </button>
        <button className="btn btn-sm btn-ghost link-danger" onClick={remove} disabled={busy}>
          Delete
        </button>
      </div>

      <div className="company-row-fields">
        <div className="field">
          <label className="label">AI API key</label>
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              type={showKey ? 'text' : 'password'}
              className="input"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={hasKey ? 'A key is set — paste a new one to replace it' : 'Paste API key…'}
              autoComplete="off"
              spellCheck={false}
            />
            <button type="button" className="btn btn-sm" onClick={() => setShowKey(!showKey)}>
              {showKey ? 'Hide' : 'Show'}
            </button>
          </div>
          <p className="muted small" style={{ marginTop: 4 }}>
            {hasKey
              ? 'The key is stored where only superadmins and the server can read it, so it is never shown again — even here. Paste a new one to replace it; leave this blank to keep it.'
              : 'The key is stored where only superadmins and the server can read it. Members never receive it: their AI requests go through the server, which adds the key.'}
          </p>
        </div>

        <div className="field">
          <label className="label">Model <span className="muted small">(optional)</span></label>
          <select
            className="select"
            value={model}
            onChange={(e) => setModel(e.target.value)}
          >
            {COMPANY_MODEL_CHOICES.map((m) => (
              <option key={m.value} value={m.value}>{m.label}</option>
            ))}
          </select>
          <p className="muted small" style={{ marginTop: 4 }}>
            Which model this company's AI answers with. The default suits almost everyone.
          </p>
        </div>
      </div>
    </div>
  );
}

// ─── Non-admin AI status card ───────────────────────────────────────────────
// Replaces the AI section for regular users. Tells them, plainly, whose
// budget they're using and what to do if AI features fail.

function MyCompanyAiStatus({ profile }) {
  // Whether AI works is a question about the live brain, not about paperwork.
  // A user with no company still has AI when the local bridge is running, so
  // gating this card on companyId told those users "not available" while every
  // ✨ button on the site worked. Ask the provider layer instead.
  const { provider, known, available } = useAiStatus();
  const companyId = profile?.companyId || null;
  // Read from the companies list to show the name. Non-superadmin can read
  // exactly their own company via the security rule (isMyCompany). We use
  // the single-doc subscription via subscribeToCompany.
  const [rawCompany, setCompany] = useState(null);
  // Derive: if no companyId, force null so stale data never leaks through
  // (avoids a synchronous setState in the effect body).
  const company = companyId ? rawCompany : null;

  useEffect(() => {
    if (!companyId) return;
    const unsub = subscribeToCompany(companyId, setCompany);
    return () => unsub();
  }, [companyId]);

  // Who is paying, when there is a company behind it.
  const companyName = company?.name || null;
  const companyPays = !!companyId
    && (company?.hasApiKey ?? !!String(company?.anthropicApiKey || '').trim())
    // A superadmin can revoke AI for a whole company without removing its key,
    // so a key on its own is not proof of access.
    && company?.aiEnabled !== false;

  if (!known) {
    return (
      <section id="settings-ai" className="review-section htu-section">
        <h2 className="review-h2">AI access</h2>
        <p className="muted small" style={{ marginTop: 0 }}>Checking whether AI is available…</p>
      </section>
    );
  }

  return (
    <section id="settings-ai" className="review-section htu-section">
      <h2 className="review-h2">AI access</h2>
      {available ? (
        <>
          <p className="muted small" style={{ marginTop: 0 }}>
            {companyPays
              ? <>AI features are on. Your usage is provided by <strong>{companyName}</strong>.</>
              : provider === 'mock'
                ? <>AI features are on, but they are answering with placeholder text
                    rather than a real AI. Ask your admin to connect an AI brain.</>
                : <>AI features are on for you.</>}
          </p>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span className={`badge badge-soft-${provider === 'mock' ? 'warn' : 'success'}`}>
              {provider === 'mock' ? 'Placeholder answers only' : 'AI enabled'}
            </span>
          </div>
        </>
      ) : (
        <>
          <p className="muted small" style={{ marginTop: 0 }}>
            AI features are not available on your account yet. Contact your company
            admin or reach out to{' '}
            <a className="table-link" href="mailto:hello@blueinnovation.ph">hello@blueinnovation.ph</a>.
          </p>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span className="badge badge-soft-warn">AI not available</span>
          </div>
        </>
      )}
    </section>
  );
}
