"""Restricted directory metadata; never expose Google identities or credentials."""
from datetime import datetime, timezone


def latest(*values):
    return max(filter(None, values), key=lambda value: datetime.fromisoformat(value.replace('Z', '+00:00')), default=None)


def account_directory(host):
    with host.db() as con:
        rows = con.execute('SELECT * FROM users ORDER BY CASE role WHEN \'super_admin\' THEN 0 WHEN \'admin\' THEN 1 ELSE 2 END, account COLLATE NOCASE').fetchall()
        # Logins and the last use survive logout/password changes in the audit log.
        audit = {(row['user_id'], row['event']): datetime.fromtimestamp(row['last'], timezone.utc).isoformat() for row in con.execute(
            "SELECT user_id, event, MAX(created) AS last FROM member_audit WHERE event IN ('login_completed','last_used') GROUP BY user_id, event")}
        # Fully authorized sessions carry the last request time and a login baseline for older accounts.
        sessions = {row['user_id']: row for row in con.execute('''
            SELECT s.user_id, MAX(s.created_at) AS last_login, MAX(s.last_seen_at) AS last_seen FROM sessions s JOIN users u ON u.id=s.user_id
            WHERE s.mfa_verified=1 OR (u.totp_secret IS NULL AND u.role<>'super_admin' AND u.must_change_password=0)
            GROUP BY s.user_id''')}
    items = []
    for row in rows:
        session = sessions.get(row['id'])
        login = latest(audit.get((row['id'], 'login_completed')), session and session['last_login'])
        items.append({**host.public_user(row), 'last_login_at': login,
                      'last_used_at': latest(login, audit.get((row['id'], 'last_used')), session and session['last_seen']), 'google_linked': bool(row['google_sub'])})
    return {'items': items}
