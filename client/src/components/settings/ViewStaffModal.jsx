import { useState } from 'react';
import { isStoreScopedRole, isWarehouseScopedRole } from '../../utils/permissions';

function Field({ label, value }) {
  return (
    <div className="settings-view-field">
      <div className="settings-view-label">{label}</div>
      <div className="settings-view-value">{value || '—'}</div>
    </div>
  );
}

function ResendResult({ result }) {
  const [copied, setCopied] = useState(false);
  if (!result) return null;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(result.inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* the link stays selectable */
    }
  };

  return (
    <div className="settings-invite-success" style={{ textAlign: 'left', marginTop: 16 }}>
      <p>
        {result.emailSent
          ? 'Invitation resent. They open the email, or use the link below if it does not arrive.'
          : 'The email could not be sent. Share this registration link with them.'}
      </p>
      <ol className="settings-invite-steps">
        <li>They open the link and enter their full name and a password. It expires in 7 days.</li>
        <li>
          They then sign in as <strong>{result.role}</strong>
          {result.placeLabel ? <> for <strong>{result.placeLabel}</strong></> : ''}.
        </li>
      </ol>
      {result.inviteUrl && (
        <div className="settings-invite-link-row">
          <input className="form-input" readOnly value={result.inviteUrl} onFocus={(e) => e.target.select()} />
          <button type="button" className="btn-secondary" onClick={copyLink}>
            {copied ? 'Copied!' : 'Copy'}
          </button>
        </div>
      )}
    </div>
  );
}

export default function ViewStaffModal({ open, record, type, onClose, onResend, resendResult, resending = false }) {
  if (!open || !record) return null;

  const isInvite = type === 'invitation';

  return (
    <div className="inv-modal-overlay open settings-staff-modal" onClick={onClose} role="presentation">
      <div className="inv-modal inv-modal-lg" onClick={(e) => e.stopPropagation()} role="dialog">
        <div className="inv-modal-header">
          <div>
            <div className="inv-modal-title">{isInvite ? 'Invitation details' : 'Team member'}</div>
            <div className="inv-modal-sub">
              {isInvite ? record.email || record.phone : record.name}
            </div>
          </div>
          <button type="button" className="inv-modal-close" onClick={onClose} aria-label="Close">
            <i className="fas fa-times" />
          </button>
        </div>
        <div className="inv-modal-body">
          <div className="settings-view-grid">
            {!isInvite && <Field label="Name" value={record.name} />}
            <Field label="Email" value={record.email} />
            <Field label="Phone" value={record.phone} />
            <Field label="Role" value={record.role} />
            {isStoreScopedRole(record.role) && (
              <Field
                label="Assigned store"
                value={record.assignedStoreName || record.assignedStoreId || '—'}
              />
            )}
            {isWarehouseScopedRole(record.role) && (
              <Field
                label="Assigned warehouses"
                value={record.assignedWarehousesLabel || record.assignedWarehouseNames?.join(', ') || '—'}
              />
            )}
            {!isInvite && (
              <Field label="Status" value={record.isActive === false ? 'Inactive' : 'Active'} />
            )}
            {isInvite && <Field label="Status" value={record.status} />}
            {!isInvite && (
              <Field
                label="Last login"
                value={record.lastLoginAt ? new Date(record.lastLoginAt).toLocaleString() : '—'}
              />
            )}
            {!isInvite && (
              <Field
                label="Joined"
                value={record.createdAt ? new Date(record.createdAt).toLocaleDateString() : '—'}
              />
            )}
            {isInvite && (
              <Field
                label="Expires"
                value={record.expiresAt ? new Date(record.expiresAt).toLocaleString() : '—'}
              />
            )}
            {isInvite && record.invitedBy?.name && (
              <Field label="Invited by" value={record.invitedBy.name} />
            )}
          </div>
          {isInvite && <ResendResult result={resendResult} />}
        </div>
        <div className="inv-modal-footer">
          {isInvite && record.status === 'pending' && onResend && (
            <button type="button" className="btn-secondary" onClick={() => onResend(record)} disabled={resending}>
              {resending ? (
                <><i className="fas fa-spinner fa-spin" /> Sending…</>
              ) : (
                <><i className="fas fa-paper-plane" /> Resend invitation</>
              )}
            </button>
          )}
          <button type="button" className="btn-ghost" onClick={onClose} style={{ marginLeft: 'auto' }}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
