import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ApiError, DebtSuggestionView, GroupDetailResponse } from '../api/client';
import { Alert } from '../components/Alert';
import { useAuth } from '../context/AuthContext';
import { formatPaise, parseRupeesToPaise } from '../utils/currency';

export function GroupDetailPage() {
  const { id: groupId } = useParams<{ id: string }>();
  const { token, user, logout } = useAuth();

  const [data, setData] = useState<GroupDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Add Expense form state
  const [description, setDescription] = useState('');
  const [rupeeAmount, setRupeeAmount] = useState('');
  const [paidBy, setPaidBy] = useState('');
  const [addingExpense, setAddingExpense] = useState(false);

  // Settle Up form state (Bonus)
  const [fromUserId, setFromUserId] = useState('');
  const [toUserId, setToUserId] = useState('');
  const [settleRupees, setSettleRupees] = useState('');
  const [settleNote, setSettleNote] = useState('');
  const [settling, setSettling] = useState(false);

  const loadGroup = useCallback(async () => {
    if (!token || !groupId) return;
    setLoading(true);
    setError(null);

    try {
      const detail = await api.getGroupDetail(token, groupId);
      setData(detail);

      const members = detail.group.members;
      setPaidBy((prev) =>
        members.some((m) => m.id === prev) ? prev : (user?.id ?? members[0]?.id ?? '')
      );
      setFromUserId((prev) =>
        members.some((m) => m.id === prev) ? prev : (user?.id ?? members[0]?.id ?? '')
      );
      setToUserId((prev) => {
        if (members.some((m) => m.id === prev)) return prev;
        const other = members.find((m) => m.id !== (user?.id ?? members[0]?.id));
        return other?.id ?? members[0]?.id ?? '';
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        logout();
        return;
      }
      setError(err instanceof ApiError ? err.message : 'Failed to load group details.');
    } finally {
      setLoading(false);
    }
  }, [token, groupId, user?.id, logout]);

  useEffect(() => {
    void loadGroup();
  }, [loadGroup]);

  const handleAddExpense = async (e: FormEvent) => {
    e.preventDefault();
    if (!token || !groupId) return;
    setError(null);
    setSuccess(null);

    if (!description.trim()) {
      setError('Please enter an expense description.');
      return;
    }

    const amountPaise = parseRupeesToPaise(rupeeAmount);
    if (amountPaise === null || amountPaise < 100 || amountPaise > 10_000_000) {
      setError('Enter a valid amount between ₹1.00 and ₹1,00,000.00 (up to 2 decimals).');
      return;
    }

    setAddingExpense(true);
    try {
      await api.addExpense(token, groupId, {
        description: description.trim(),
        amount: amountPaise,
        paidBy,
      });
      setDescription('');
      setRupeeAmount('');
      setSuccess(`Added "${description.trim()}" for ${formatPaise(amountPaise)}.`);
      await loadGroup();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not add expense.');
    } finally {
      setAddingExpense(false);
    }
  };

  const handleSettleUp = async (e: FormEvent) => {
    e.preventDefault();
    if (!token || !groupId) return;
    setError(null);
    setSuccess(null);

    if (fromUserId === toUserId) {
      setError('Payer and receiver must be different group members.');
      return;
    }

    const amountPaise = parseRupeesToPaise(settleRupees);
    if (amountPaise === null || amountPaise < 1 || amountPaise > 10_000_000) {
      setError('Enter a valid settlement amount in rupees.');
      return;
    }

    setSettling(true);
    try {
      await api.addSettlement(token, groupId, {
        fromUserId,
        toUserId,
        amount: amountPaise,
        note: settleNote.trim(),
      });
      setSettleRupees('');
      setSettleNote('');
      setSuccess(`Recorded settlement of ${formatPaise(amountPaise)}.`);
      await loadGroup();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not record settlement.');
    } finally {
      setSettling(false);
    }
  };

  const prefillSettlement = (suggestion: DebtSuggestionView) => {
    setFromUserId(suggestion.fromUserId);
    setToUserId(suggestion.toUserId);
    setSettleRupees((suggestion.amount / 100).toFixed(2));
    setSettleNote('Settled balance');
  };

  if (loading && !data) {
    return (
      <div className="page-shell">
        <p className="muted">Loading group...</p>
      </div>
    );
  }

  return (
    <div className="page-shell">
      <header className="topbar">
        <div>
          <Link to="/groups" className="back-link">
            ← All Groups
          </Link>
          <h1 className="page-title">{data?.group.name ?? 'Group'}</h1>
          {data && (
            <div className="muted small">
              Members: {data.group.members.map((m) => m.name).join(' · ')}
            </div>
          )}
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

      {data && (
        <>
          <div className="two-col">
            <section className="card">
              <h2 className="section-title">Member Balances</h2>
              <p className="muted small">
                Positive means others owe them; negative means they owe the group.
              </p>
              <div className="stack">
                {data.balances.map((b) => (
                  <div key={b.userId} className="balance-row">
                    <div>
                      <strong>{b.name}</strong>
                      {b.userId === user?.id && <span className="tag">You</span>}
                    </div>
                    <span
                      className={`balance-pill ${
                        b.balance > 0 ? 'pos' : b.balance < 0 ? 'neg' : 'zero'
                      }`}
                    >
                      {b.balance > 0 ? `+${formatPaise(b.balance)}` : formatPaise(b.balance)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="divider" />
              <h3 className="subsection-title">Who Pays Whom</h3>
              {data.suggestions.length === 0 ? (
                <p className="muted small">All settled up! No payments needed.</p>
              ) : (
                <div className="stack">
                  {data.suggestions.map((s) => (
                    <div
                      key={`${s.fromUserId}-${s.toUserId}`}
                      className="suggestion-row"
                    >
                      <span>
                        <strong>{s.fromUserName}</strong> pays{' '}
                        <strong>{s.toUserName}</strong>{' '}
                        <span className="amount-em">{formatPaise(s.amount)}</span>
                      </span>
                      <button
                        type="button"
                        className="chip-btn"
                        onClick={() => prefillSettlement(s)}
                      >
                        Settle
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <div className="stack">
              <section className="card">
                <h2 className="section-title">Add Expense</h2>
                <p className="muted small">
                  Split equally across all {data.group.members.length} members (₹1 – ₹1,00,000).
                </p>

                <form onSubmit={handleAddExpense} className="stack">
                  <label className="field">
                    <span>Description</span>
                    <input
                      type="text"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="e.g. Dinner at Fisherman's Wharf"
                      maxLength={150}
                      disabled={addingExpense}
                    />
                  </label>

                  <div className="form-row">
                    <label className="field">
                      <span>Amount (₹)</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={rupeeAmount}
                        onChange={(e) => setRupeeAmount(e.target.value)}
                        placeholder="900.00"
                        disabled={addingExpense}
                      />
                    </label>

                    <label className="field">
                      <span>Paid By</span>
                      <select
                        value={paidBy}
                        onChange={(e) => setPaidBy(e.target.value)}
                        disabled={addingExpense}
                      >
                        {data.group.members.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={addingExpense}
                  >
                    {addingExpense ? 'Adding...' : 'Add Expense'}
                  </button>
                </form>
              </section>

              <section className="card">
                <h2 className="section-title">Settle Up</h2>
                <form onSubmit={handleSettleUp} className="stack">
                  <div className="form-row">
                    <label className="field">
                      <span>From (Payer)</span>
                      <select
                        value={fromUserId}
                        onChange={(e) => setFromUserId(e.target.value)}
                        disabled={settling}
                      >
                        {data.group.members.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="field">
                      <span>To (Receiver)</span>
                      <select
                        value={toUserId}
                        onChange={(e) => setToUserId(e.target.value)}
                        disabled={settling}
                      >
                        {data.group.members.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="form-row">
                    <label className="field">
                      <span>Amount (₹)</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={settleRupees}
                        onChange={(e) => setSettleRupees(e.target.value)}
                        placeholder="300.00"
                        disabled={settling}
                      />
                    </label>

                    <label className="field">
                      <span>Note (optional)</span>
                      <input
                        type="text"
                        value={settleNote}
                        onChange={(e) => setSettleNote(e.target.value)}
                        placeholder="UPI / Cash"
                        maxLength={150}
                        disabled={settling}
                      />
                    </label>
                  </div>

                  <button type="submit" className="btn btn-secondary" disabled={settling}>
                    {settling ? 'Recording...' : 'Record Settlement'}
                  </button>
                </form>
              </section>
            </div>
          </div>

          <div className="two-col">
            <section className="card">
              <h2 className="section-title">Expenses (Newest First)</h2>
              {data.expenses.length === 0 ? (
                <div className="empty-state">No expenses recorded yet.</div>
              ) : (
                <div className="stack">
                  {data.expenses.map((expense) => (
                    <div key={expense.id} className="expense-item">
                      <div className="expense-head">
                        <div>
                          <div className="expense-title">{expense.description}</div>
                          <div className="muted small">
                            Paid by <strong>{expense.paidByName}</strong> ·{' '}
                            {new Date(expense.createdAt).toLocaleString('en-IN')}
                          </div>
                        </div>
                        <div className="expense-amount">{formatPaise(expense.amount)}</div>
                      </div>
                      <div className="share-list">
                        {expense.shares.map((s) => (
                          <span key={s.userId} className="share-chip">
                            {s.userName}: {formatPaise(s.amount)}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="card">
              <h2 className="section-title">Settlement History</h2>
              {data.settlements.length === 0 ? (
                <div className="empty-state">No settlements recorded yet.</div>
              ) : (
                <div className="stack">
                  {data.settlements.map((s) => (
                    <div key={s.id} className="expense-item">
                      <div className="expense-head">
                        <div>
                          <div className="expense-title">
                            {s.fromUserName} → {s.toUserName}
                          </div>
                          <div className="muted small">
                            {s.note ? `${s.note} · ` : ''}
                            {new Date(s.createdAt).toLocaleString('en-IN')}
                          </div>
                        </div>
                        <div className="expense-amount settled-amt">
                          {formatPaise(s.amount)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
