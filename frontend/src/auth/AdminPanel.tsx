import { useEffect, useState } from 'react';
import { X, RefreshCw } from 'lucide-react';
import { adminListUsers, type AdminUserRow } from '../api';
import '../learn/learn.css';
import './auth.css';

interface AdminPanelProps {
  onClose: () => void;
}

function formatActiveTime(milliseconds: number): string {
  const minutes = Math.floor(milliseconds / 60000);
  if (minutes < 1) return milliseconds > 0 ? '< 1 min' : '0 min';
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

export function AdminPanel({ onClose }: AdminPanelProps) {
  const [rows, setRows] = useState<AdminUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const refresh = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      setRows(await adminListUsers());
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    adminListUsers()
      .then(setRows)
      .catch((err: unknown) => setLoadError(err instanceof Error ? err.message : String(err)))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="learn-overlay" onClick={onClose}>
      <div className="learn-modal" onClick={(e) => e.stopPropagation()} style={{ width: 960 }}>
        <div className="learn-modal__header">
          <div>
            <h2>Users</h2>
          </div>
          <button className="admin-user-row__button" onClick={() => void refresh()} disabled={loading} title="Refresh users" aria-label="Refresh users">
            <RefreshCw size={14} />
          </button>
          <button className="learn-modal__close" onClick={onClose} title="Close">
            <X size={16} />
          </button>
        </div>
        <div className="learn-modal__body">
          {loading && <p>Loading…</p>}
          {loadError && <p role="alert">{loadError}</p>}
          {!loading && !loadError && rows.length === 0 && <p>No users.</p>}
          {!loading && !loadError && rows.length > 0 && (
            <div className="admin-user-table-wrap">
              <table className="admin-user-table" aria-label="User activity">
                <thead>
                  <tr>
                    <th scope="col">Email</th>
                    <th scope="col">Role</th>
                    <th scope="col">Active time</th>
                    <th scope="col">Last seen</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((u) => (
                    <tr key={u.email}>
                      <th scope="row" className="admin-user-row__email">{u.email}</th>
                      <td className="admin-user-row__role">{u.role}</td>
                      <td className="admin-user-table__time">{formatActiveTime(u.activeMilliseconds)}</td>
                      <td>{u.lastActiveAt ? new Date(u.lastActiveAt).toLocaleString() : 'Never'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
