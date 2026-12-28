// src/components/WorkspaceEditor.jsx — create / edit a workspace.

import { useRef, useState } from 'react';
import NotebookPicker from './NotebookPicker';
import { useAuth } from '../hooks/useTasks';
import {
  addWorkspace,
  updateWorkspace,
  softDeleteWorkspace,
  uploadFile,
  deleteUpload,
} from '../services/firebase';
import { useToast } from './Toast';
import { useDialog } from './Dialog';
import { useModalDialog } from '../hooks/useModalDialog';
import { useWorkspaces } from '../hooks/useWorkspace';
import { archiveBlockedReason } from '../services/activeWorkspace';

const COLORS = ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6'];
const ICONS  = ['◆', '◉', '◈', '▲', '★', '☀', '✦', '✿', '⌘', '⚡', '☂', '✈'];

export default function WorkspaceEditor({ workspace, onClose }) {
  const modal = useModalDialog({ onClose });
  const toast = useToast();
  const ask = useDialog();
  const { userId } = useAuth();
  const isNew = !workspace;
  const [name, setName]           = useState(workspace?.name || '');
  const [description, setDescr]   = useState(workspace?.description || '');
  const [color, setColor]         = useState(workspace?.color || COLORS[0]);
  const [icon,  setIcon]          = useState(workspace?.icon  || ICONS[0]);
  const [logoUrl, setLogoUrl]     = useState(workspace?.logoUrl || '');
  const [logoPath, setLogoPath]   = useState(workspace?.logoPath || '');
  const [logoUrlInput, setLogoUrlInput] = useState(workspace?.logoUrl || '');
  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [logoError, setLogoError] = useState(null);
  const [logoPreviewError, setLogoPreviewError] = useState(false);
  const fileInputRef = useRef(null);
  const [knowledge, setKnowledge] = useState(workspace?.knowledge || null);
  const [archived, setArchived]   = useState(!!workspace?.archived);
  const [saving, setSaving]       = useState(false);
  const { workspaces } = useWorkspaces();
  const archiveBlocked = isNew ? '' : archiveBlockedReason(workspace, { uid: userId, workspaces });
  const others = Math.max(0, (workspace?.members?.length || 1) - 1);

  const pickLogo = () => fileInputRef.current?.click();

  const onLogoChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !userId) return;
    if (!workspace?.id) {
      // The logo lives in the workspace's own folder, and everybody in the
      // workspace may manage it — so the workspace has to exist first.
      setLogoError('Create the workspace first, then come back and add a logo. You can paste an image link now.');
      return;
    }
    if (!file.type.startsWith('image/')) {
      setLogoError('Logo must be an image file.');
      return;
    }
    setLogoError(null);
    setLogoPreviewError(false);
    setUploading(true);
    setUploadPct(0);
    try {
      const prevPath = logoPath;
      const att = await uploadFile({
        workspaceId: workspace.id,
        scope: 'logo',
        file,
        onProgress: setUploadPct,
      });
      setLogoUrl(att.url);
      setLogoUrlInput(att.url);
      setLogoPath(att.path);
      if (prevPath) deleteUpload(prevPath);
    } catch (err) {
      console.error(err);
      const code = err?.code || err?.name || '';
      const detail = err?.message || String(err);
      setLogoError(
        code
          ? `Upload failed (${code}): ${detail}. Try pasting a public image URL below instead.`
          : `Upload failed: ${detail}. Try pasting a public image URL below instead.`
      );
    } finally {
      setUploading(false);
    }
  };

  const applyUrl = () => {
    setLogoError(null);
    setLogoPreviewError(false);
    const url = logoUrlInput.trim();
    if (!url) {
      // Clear logo entirely
      const prevPath = logoPath;
      setLogoUrl('');
      setLogoPath('');
      if (prevPath) deleteUpload(prevPath);
      return;
    }
    if (!/^https?:\/\//i.test(url)) {
      setLogoError('Logo URL must start with http:// or https://');
      return;
    }
    // Linking an external URL means we no longer "own" a storage path —
    // if a previous upload existed, delete it from storage to free space.
    if (logoPath && url !== logoUrl) {
      deleteUpload(logoPath);
      setLogoPath('');
    }
    setLogoUrl(url);
  };

  const clearLogo = () => {
    const prevPath = logoPath;
    setLogoUrl('');
    setLogoUrlInput('');
    setLogoPath('');
    setLogoPreviewError(false);
    if (prevPath) deleteUpload(prevPath);
  };

  const save = async () => {
    if (!name.trim()) { toast.error('Workspace name is required.'); return; }
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        description: description.trim(),
        color,
        icon,
        logoUrl: logoUrl || '',
        logoPath: logoPath || '',
        // null = this workspace has no knowledge base; every project in it
        // then answers from general knowledge unless it names its own.
        knowledge: knowledge || null,
      };
      if (isNew) {
        const result = await addWorkspace(userId, payload);
        onClose(result.id);
      } else {
        // Sent only when it was changed here, so saving a new name never undoes
        // an archive somebody else made while this was open.
        const moved = !archiveBlocked && archived !== !!workspace.archived;
        await updateWorkspace(workspace.id, moved ? { ...payload, archived } : payload);
        if (moved) {
          toast.success(archived ? `“${payload.name}” archived.` : `“${payload.name}” is active again.`, {
            undo: () => updateWorkspace(workspace.id, { archived: !archived }),
          });
        }
        onClose();
      }
    } catch (err) {
      console.error(err);
      toast.error('Could not save workspace. ' + (err?.message || ''));
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!await ask.confirm({ title: `Delete workspace "${workspace.name}"? Projects and tasks inside it become inaccessible. This is a soft delete; an admin can recover via Firestore.`, confirmLabel: 'Delete', danger: true })) return;
    setSaving(true);
    try { await softDeleteWorkspace(workspace.id); onClose(); }
    catch (err) { console.error(err); toast.error('Could not delete workspace.'); setSaving(false); }
  };

  return (
    <div className="modal-backdrop" {...modal.backdropProps}>
      <div className="modal" style={{ maxWidth: 480 }} {...modal.dialogProps}>
        <h3 className="modal-title" id={modal.titleId}>{isNew ? 'Create workspace' : 'Edit workspace'}</h3>
        <p className="modal-sub">A workspace contains projects, tasks, activities, and templates. Members of the workspace can see and edit everything inside it.</p>

        <div className="field-row">
          <div className="field" style={{ flex: '0 0 64px' }}>
            <label className="label">Preview</label>
            <div className="ws-icon-preview" style={{ background: (logoUrl && !logoPreviewError) ? 'transparent' : color, overflow: 'hidden' }}>
              {logoUrl && !logoPreviewError
                ? <img
                    src={logoUrl}
                    alt=""
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    onError={() => setLogoPreviewError(true)}
                    onLoad={() => setLogoPreviewError(false)}
                  />
                : icon}
            </div>
          </div>
          <div className="field" style={{ flex: 1 }}>
            <label className="label">Name</label>
            <input
              autoFocus
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Personal, Bridged, Client Work"
            />
          </div>
        </div>

        <div className="field">
          <label className="label">Logo (optional)</label>
          <p className="muted small" style={{ marginTop: 0 }}>
            Use a logo image instead of the icon below. Either <strong>upload</strong> a file or <strong>paste a public image URL</strong>.
            {!workspace?.id && ' A new workspace has to be created before a file can be uploaded to it — paste a link for now.'}
          </p>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={onLogoChange}
          />
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
            <button
              type="button" className="btn btn-sm" onClick={pickLogo}
              disabled={uploading || !workspace?.id}
              title={workspace?.id ? undefined : 'Create the workspace first'}
            >
              {uploading ? `Uploading… ${Math.round(uploadPct * 100)}%` : (logoUrl && logoPath ? 'Replace uploaded logo' : '⬆ Upload image')}
            </button>
            {logoUrl && !uploading && (
              <button type="button" className="btn btn-sm btn-ghost link-danger" onClick={clearLogo}>
                Remove logo
              </button>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 6, alignItems: 'center' }}>
            <input
              className="input input-sm"
              type="url"
              value={logoUrlInput}
              onChange={(e) => setLogoUrlInput(e.target.value)}
              placeholder="https://example.com/logo.png"
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyUrl(); } }}
            />
            <button type="button" className="btn btn-sm" onClick={applyUrl} disabled={uploading}>
              Use URL
            </button>
          </div>
          <p className="muted small" style={{ marginTop: 4 }}>
            Tip: right-click any web image → "Copy image address", or use a hosted URL (Google Drive direct-link, Imgur, your CDN, etc.).
          </p>

          {logoPreviewError && logoUrl && (
            <p className="auth-error-msg" style={{ marginTop: 6 }}>
              That URL didn't load as an image. Check it's a direct link to a .png / .jpg / .svg file, not a webpage.
            </p>
          )}
          {logoError && <p className="auth-error-msg" style={{ marginTop: 6 }}>{logoError}</p>}
        </div>

        <div className="field">
          <label className="label">Description (optional)</label>
          <textarea className="textarea" rows={2} value={description} onChange={(e) => setDescr(e.target.value)} placeholder="What's this workspace for?" />
        </div>

        <div className="field">
          <label className="label">Color</label>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                title={c}
                style={{
                  width: 28, height: 28, borderRadius: '50%',
                  background: c, border: color === c ? '2px solid var(--c-text)' : '2px solid transparent',
                  cursor: 'pointer',
                }}
              />
            ))}
          </div>
        </div>

        <div className="field">
          <label className="label">Icon</label>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {ICONS.map((i) => (
              <button
                key={i}
                type="button"
                onClick={() => setIcon(i)}
                title={i}
                className={`icon-pick ${icon === i ? 'selected' : ''}`}
              >{i}</button>
            ))}
          </div>
        </div>

        <NotebookPicker
          value={knowledge?.notebookId || null}
          title={knowledge?.notebookTitle}
          onChange={(notebookId, notebookTitle) => setKnowledge(
            notebookId ? { notebookId, notebookTitle, setAt: new Date().toISOString() } : null,
          )}
          hint="Every project in this workspace uses this notebook unless it picks its own. AI answers can then be grounded in your own documents."
        />

        {!isNew && (
          <div className="field ws-archive">
            <label className="ws-archive-check">
              <input type="checkbox" checked={archived} disabled={saving || !!archiveBlocked}
                aria-describedby="ws-archive-note" onChange={(e) => setArchived(e.target.checked)} />
              <span>Archive this workspace</span>
            </label>
            <p className="muted small" id="ws-archive-note">
              {archiveBlocked || (archived
                ? `Hidden from the sidebar, the calendar and every list${others ? `, for you and ${others} other member${others === 1 ? '' : 's'}` : ''}. Nothing is deleted. Untick to make it active.`
                : 'Active. Tick to put it away without deleting anything.')}
            </p>
          </div>
        )}

        <div className="modal-actions">
          {!isNew && <button className="btn btn-danger" onClick={remove} disabled={saving}>Delete</button>}
          <div style={{ flex: 1 }} />
          <button className="btn" onClick={() => onClose()} disabled={saving}>Cancel</button>
          <button className="btn btn-primary" onClick={save} disabled={saving || !name.trim()}>
            {saving ? 'Saving…' : (isNew ? 'Create' : 'Save')}
          </button>
        </div>
      </div>
    </div>
  );
}
