// src/components/ClaudeConnectSection.jsx — Settings → AI: connect this Mac's
// Claude to Task Monitor with one paste.
//
// Connect makes a one-time pairing (services/claudeConnector.js) and shows the
// line to paste into Terminal. The installer it runs (public/connect.sh) puts
// a small connector in the home folder that drafts an activity entry from
// every Claude Code session and gives Claude the Task Monitor tools. Drafts
// wait on the Dashboard; nothing is logged until somebody accepts it.
//
// Operator-only for now ("just me first"), and it is a shell command, which
// this app only ever shows an operator.
import { useEffect, useState } from 'react';
import { useAuth } from '../hooks/useTasks';
import { useConnectorDevices } from '../hooks/useClaudeConnector';
import { createConnectorPairing, disconnectConnectorDevice } from '../services/firebase';
import {
  CONNECTOR_OPERATOR_HINT, PAIRING_TTL_MIN, UNINSTALL_COMMAND, connectCommand, connectorError, seenAgo,
} from '../services/claudeConnector';
import { isPermissionDenied } from '../services/access';
import { useToast } from './Toast';
import { useDialog } from './Dialog';
import InfoTip from './InfoTip';

export default function ClaudeConnectSection() {
  const { userId } = useAuth();
  const devices = useConnectorDevices();
  const toast = useToast();
  const ask = useDialog();
  const [pairing, setPairing] = useState(null); // { command, expiresAt, devicesBefore }
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // The countdown, and the moment the Mac shows up: the command goes away.
  useEffect(() => {
    if (!pairing) return undefined;
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, [pairing]);
  // Derived, not stored: the moment a new Mac shows up, the line is done with.
  const connectedNow = !!pairing && !!devices && devices.length > pairing.devicesBefore;
  const expired = pairing && now > pairing.expiresAt;

  const connect = async () => {
    setBusy(true);
    try {
      const origin = window.location.origin;
      const { code, expiresAt } = await createConnectorPairing(userId, origin);
      setPairing({ command: connectCommand(origin, code), expiresAt, devicesBefore: devices?.length || 0 });
      setNow(Date.now());
    } catch (err) {
      if (isPermissionDenied(err)) console.error(CONNECTOR_OPERATOR_HINT, err);
      toast.error(connectorError(err, 'Could not make a connection code. Try again.'));
    } finally { setBusy(false); }
  };

  const copy = async (text, what) => {
    try { await navigator.clipboard.writeText(text); toast.success(`${what} copied. Paste it into Terminal.`); }
    catch { toast.error('Could not copy. Select the line and copy it yourself.'); }
  };

  const disconnect = async (d) => {
    const ok = await ask.confirm({
      title: `Disconnect ${d.name || 'this Mac'}?`,
      message: 'Its Claude sessions stop becoming drafts within ten minutes. To remove the connector from the Mac itself, run the uninstall line there.',
      confirmLabel: 'Disconnect', danger: true,
    });
    if (!ok) return;
    try { await disconnectConnectorDevice(d.id); toast.success(`${d.name || 'That Mac'} disconnected.`); }
    catch (err) { toast.error(connectorError(err, 'Could not disconnect it.')); }
  };

  return (
    <section id="settings-claude" className="review-section htu-section cc-section">
      <h2 className="review-h2-accent cc-title">
        Claude on this Mac
        <InfoTip label="What connecting does">
          <p>One line, pasted into Terminal once. It installs a small connector in your home folder and signs it in as you.</p>
          <p>After that, every Claude Code session (in Terminal or the desktop app) becomes a <strong>draft</strong> activity entry on your Dashboard, with the time it really took and what was done. Nothing is logged until you press Accept.</p>
          <p>Claude also gets Task Monitor tools: ask it &ldquo;what are my tasks today?&rdquo; or &ldquo;log this to the SBLAF task&rdquo;.</p>
          <p>To remove it from a Mac: <span className="mono">{UNINSTALL_COMMAND}</span></p>
        </InfoTip>
      </h2>

      {devices && devices.length > 0 ? (
        <ul className="cc-devices">
          {devices.map((d) => (
            <li key={d.id} className="cc-device">
              <span className="cc-dot" aria-hidden="true" />
              <span className="cc-device-name">{d.name || 'Mac'}</span>
              <span className="cc-device-seen">Connected · last seen {seenAgo(d.lastSeenAt)}</span>
              <button type="button" className="btn btn-sm btn-danger" onClick={() => disconnect(d)}
                aria-label={`Disconnect ${d.name || 'this Mac'}`} title={`Disconnect ${d.name || 'this Mac'}`}>Disconnect</button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="cc-none">{devices ? 'No Mac connected yet.' : 'Checking…'}</p>
      )}

      {connectedNow && (
        <p className="cc-done" role="status">Connected. Claude sessions on that Mac now become drafts on your Dashboard.</p>
      )}
      {!pairing || connectedNow ? (
        <button type="button" className="btn" onClick={connect} disabled={busy || !userId}
          aria-label="Connect a Mac's Claude to Task Monitor" title="Connect a Mac's Claude to Task Monitor">
          {busy ? 'Working…' : devices?.length ? 'Connect another' : 'Connect'}
        </button>
      ) : expired ? (
        <div className="cc-pair">
          <p className="cc-step">That line has expired. Make a new one.</p>
          <button type="button" className="btn" onClick={connect} disabled={busy}>Connect</button>
        </div>
      ) : (
        <div className="cc-pair">
          <p className="cc-step">Paste this into Terminal on the Mac where you use Claude:</p>
          <div className="cc-cmd-row">
            <code className="cc-cmd mono">{pairing.command}</code>
            <button type="button" className="btn btn-sm" onClick={() => copy(pairing.command, 'The line')}
              aria-label="Copy the line to paste into Terminal" title="Copy the line to paste into Terminal">Copy</button>
          </div>
          <p className="cc-note">
            Works once, for {PAIRING_TTL_MIN} minutes ({Math.max(1, Math.ceil((pairing.expiresAt - now) / 60000))} left). This page turns green when the Mac is connected.
          </p>
        </div>
      )}
    </section>
  );
}
