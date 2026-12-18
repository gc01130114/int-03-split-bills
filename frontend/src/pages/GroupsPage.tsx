import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError, GroupSummary, User } from '../api/client';
import { Alert } from '../components/Alert';
import { useAuth } from '../context/AuthContext';
import { formatPaise } from '../utils/currency';

export function GroupsPage() {
  const { token, user, logout } = useAuth();

  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [groupName, setGroupName] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);

  const loadData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);

    try {
      const [groupsRes, usersRes] = await Promise.all([
        api.listGroups(token),
        api.listUsers(token),
      ]);
      setGroups(groupsRes.groups);
      setUsers(usersRes.users);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        logout();
        return;
      }
      setError(err instanceof ApiError ? err.message : 'Failed to load groups.');
    } finally {
      setLoading(false);
    }
  }, [token, logout]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const toggleMember = (memberId: string) => {
    setSelectedIds((prev) =>
      prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId]
    );
  };

  const handleCreateGroup = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setError(null);
    setSuccess(null);

    if (!groupName.trim()) {
      setError('Please enter a group name.');
      return;
    }
    if (selectedIds.length === 0) {
      setError('Select at least one other member to form a group of 2 or more.');
      return;
    }

    setCreating(true);
    try {
      const res = await api.createGroup(token, {
        name: groupName.trim(),
        memberIds: selectedIds,
      });
      setGroupName('');
      setSelectedIds([]);
      setSuccess(`Group "${res.group.name}" created.`);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create group.');
    } finally {
      setCreating(false);
    }
  };

  const otherUsers = users.filter((u) => u.id !== user?.id);

  return (
    <div className="page-shell">
      <header className="topbar">
        <div>
          <div className="brand-badge">INT-03 · Split Bills</div>
          <h1 className="page-title">My Groups</h1>
        </div>
        <div className="topbar-right">
          <span className="user-pill">{user?.name}</span>
          <button type="button" className="btn btn-secondary" onClick={logout}>
            Sign out
          </button>
        </div>
      </header>

      {error && <Alert kind="error" message={error} onDismiss={() => setError(null)} />}
      {success && (
        <Alert kind="success" message={success} onDismiss={() => setSuccess(null)} />
      )}

      <div className="two-col">
        <section className="card">
          <h2 className="section-title">Groups You Belong To</h2>
          {loading ? (
            <p className="muted">Loading groups...</p>
          ) : groups.length === 0 ? (
            <div className="empty-state">
              No groups yet. Create your first trip or dinner group on the right.
            </div>
          ) : (
            <div className="stack">
              {groups.map((g) => (
                <Link key={g.id} to={`/groups/${g.id}`} className="group-card">
                  <div className="group-card-head">
                    <div>
                      <div className="group-name">{g.name}</div>
                      <div className="muted small">
                        {g.members.map((m) => m.name).join(', ')}
                      </div>
                    </div>
                    <span
                      className={`balance-pill ${
                        g.myBalance > 0
                          ? 'pos'
                          : g.myBalance < 0
                            ? 'neg'
                            : 'zero'
                      }`}
                    >
                      {g.myBalance > 0
                        ? `Owed ${formatPaise(g.myBalance)}`
                        : g.myBalance < 0
                          ? `You owe ${formatPaise(Math.abs(g.myBalance))}`
                          : 'Settled'}
                    </span>
                  </div>
                  <div className="group-card-meta">
                    <span>{g.expenseCount} expense(s)</span>
                    <span>Total spent: {formatPaise(g.totalSpent)}</span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="card">
          <h2 className="section-title">Create Group</h2>
          <p className="muted small">
            You ({user?.name}) are included automatically. Pick at least one more member.
          </p>

          <form onSubmit={handleCreateGroup} className="stack">
            <label className="field">
              <span>Group Name</span>
              <input
                type="text"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="e.g. Goa Trip"
                maxLength={100}
                disabled={creating}
              />
            </label>

            <div className="field">
              <span>Members</span>
              <div className="member-checklist">
                <label className="check-item disabled">
                  <input type="checkbox" checked disabled />
                  <span>{user?.name} (You)</span>
                </label>
                {otherUsers.map((u) => (
                  <label key={u.id} className="check-item">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(u.id)}
                      onChange={() => toggleMember(u.id)}
                      disabled={creating}
                    />
                    <span>
                      {u.name} <span className="muted small">({u.email})</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>

            <button type="submit" className="btn btn-primary" disabled={creating}>
              {creating ? 'Creating...' : 'Create Group'}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
