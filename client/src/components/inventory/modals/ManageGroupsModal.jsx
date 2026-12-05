import { useEffect, useState } from 'react';
import { inventoryItemsApi } from '../../../api';
import { useToast } from '../../../context/ToastContext';
import { useT } from '../../../i18n/LanguageContext';
import ModalShell from './ModalShell';

export default function ManageGroupsModal({ open, groups = [], onClose, onChanged }) {
  const { showToast } = useToast();
  const t = useT();
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState('');
  const [list, setList] = useState(groups);
  const [editing, setEditing] = useState('');
  const [draft, setDraft] = useState('');
  const [renaming, setRenaming] = useState('');

  useEffect(() => {
    if (open) {
      setList(groups);
      setName('');
      setEditing('');
      setDraft('');
    }
  }, [open, groups]);

  const handleCreate = async (e) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      showToast(t('Enter a group name'));
      return;
    }
    setSaving(true);
    try {
      const res = await inventoryItemsApi.createGroup({ name: trimmed });
      const created = res.data?.data?.name || trimmed;
      showToast(t(res.data?.message || 'Group created'), 'success');
      setName('');
      setList((prev) =>
        [...new Set([...prev, created])].sort((a, b) => a.localeCompare(b))
      );
      await onChanged?.();
    } catch (err) {
      showToast(t(err.response?.data?.message || 'Could not create group'));
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (groupName) => {
    setEditing(groupName);
    setDraft(groupName);
  };

  const cancelEdit = () => {
    setEditing('');
    setDraft('');
  };

  const handleRename = async (e, previousName) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) {
      showToast(t('Enter a group name'));
      return;
    }
    if (trimmed === previousName) {
      cancelEdit();
      return;
    }
    const taken = list.some(
      (g) => g.toLowerCase() === trimmed.toLowerCase() && g.toLowerCase() !== previousName.toLowerCase()
    );
    if (taken) {
      showToast(t('A group with that name already exists'));
      return;
    }
    setRenaming(previousName);
    try {
      const res = await inventoryItemsApi.renameGroup(previousName, { name: trimmed });
      const nextName = res.data?.data?.name || trimmed;
      const updatedItems = Number(res.data?.data?.updatedItems) || 0;
      showToast(
        updatedItems > 0
          ? t('Group renamed. {count} item(s) now use this name.', { count: updatedItems })
          : t('Group renamed'),
        'success'
      );
      setList((prev) =>
        [...new Set(prev.map((g) => (g.toLowerCase() === previousName.toLowerCase() ? nextName : g)))].sort((a, b) =>
          a.localeCompare(b)
        )
      );
      cancelEdit();
      await onChanged?.({ previousName, name: nextName });
    } catch (err) {
      showToast(t(err.response?.data?.message || 'Could not rename group'));
    } finally {
      setRenaming('');
    }
  };

  const handleRemove = async (groupName) => {
    if (
      !window.confirm(
        t('Delete group “{name}”? Items in this group will be set to Ungrouped.', { name: groupName })
      )
    ) {
      return;
    }
    setRemoving(groupName);
    try {
      const res = await inventoryItemsApi.removeGroup(groupName);
      showToast(t(res.data?.message || 'Group deleted'), 'success');
      setList((prev) => prev.filter((g) => g.toLowerCase() !== groupName.toLowerCase()));
      if (editing.toLowerCase() === groupName.toLowerCase()) cancelEdit();
      await onChanged?.({ removed: groupName });
    } catch (err) {
      showToast(t(err.response?.data?.message || 'Could not remove group'));
    } finally {
      setRemoving('');
    }
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title={t('Manage Groups')}
      subtitle={t(
        'Create, rename, or delete groups. A new name replaces the previous name on every item in that group.'
      )}
      size="sm"
      footer={
        <button type="button" className="btn-secondary" onClick={onClose}>
          {t('Done')}
        </button>
      }
    >
      <form className="inv-manage-groups-form" onSubmit={handleCreate}>
        <label className="form-label" htmlFor="inv-new-group-name">
          {t('New group name')}
        </label>
        <div className="inv-manage-groups-add">
          <input
            id="inv-new-group-name"
            className="form-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Bale-001, Summer Clothes"
            maxLength={80}
            disabled={saving}
          />
          <button type="submit" className="btn-add" disabled={saving || !name.trim()}>
            <i className="fas fa-plus" /> {saving ? t('Adding…') : t('Add Group')}
          </button>
        </div>
      </form>

      <div className="inv-manage-groups-list-wrap">
        <div className="form-label">{t('Your groups ({count})', { count: list.length })}</div>
        {list.length ? (
          <ul className="inv-manage-groups-list">
            {list.map((g) => (
              <li key={g} className={editing === g ? 'is-editing' : undefined}>
                {editing === g ? (
                  <form className="inv-manage-groups-edit" onSubmit={(e) => handleRename(e, g)}>
                    <input
                      className="form-input"
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      maxLength={80}
                      disabled={renaming === g}
                      aria-label={t('Rename group')}
                      autoFocus
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.preventDefault();
                          cancelEdit();
                        }
                      }}
                    />
                    <button
                      type="submit"
                      className="btn-action-icon edit"
                      disabled={renaming === g || !draft.trim()}
                      aria-label={t('Save')}
                      title={t('Save')}
                    >
                      <i className={`fas ${renaming === g ? 'fa-spinner fa-spin' : 'fa-check'}`} />
                    </button>
                    <button
                      type="button"
                      className="btn-action-icon"
                      onClick={cancelEdit}
                      disabled={renaming === g}
                      aria-label={t('Cancel')}
                      title={t('Cancel')}
                    >
                      <i className="fas fa-times" />
                    </button>
                  </form>
                ) : (
                  <>
                    <span title={g}>{g}</span>
                    <div className="inv-manage-groups-actions">
                      <button
                        type="button"
                        className="btn-action-icon edit"
                        onClick={() => startEdit(g)}
                        disabled={!!removing || !!renaming}
                        aria-label={t('Edit {name}', { name: g })}
                        title={t('Rename group')}
                      >
                        <i className="fas fa-pen" />
                      </button>
                      <button
                        type="button"
                        className="btn-action-icon delete"
                        onClick={() => handleRemove(g)}
                        disabled={removing === g || !!renaming}
                        aria-label={t('Remove {name}', { name: g })}
                        title={t('Remove from list')}
                      >
                        <i className="fas fa-trash" />
                      </button>
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="inv-manage-groups-empty">{t('No groups yet. Add one above to get started.')}</p>
        )}
      </div>
    </ModalShell>
  );
}
