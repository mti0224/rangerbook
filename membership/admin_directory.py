"""Restricted directory metadata; never expose Google identities or credentials."""
from datetime import datetime, timezone


def latest(*values):
    return max(filter(None, values), key=lambda value: datetime.fromisoformat(value.replace('Z', '+00:00')), default=None)


def account_directory(host):
    with host.db() as con:
        rows = con.execute('SELECT * FROM users ORDER BY CASE role WHEN \'super_admin\' THEN 0 WHEN \'admin\' THEN 1 ELSE 2 END, account COLLATE NOCASE').fetchall()
        # Completed logins survive logout/password changes in the audit log.
        logins = {row['user_id']: row['last_login'] for row in con.execute(
            "SELECT user_id, MAX(created) AS last_login FROM member_audit WHERE event='login_completed' GROUP BY user_id")}
        # Fully authorized sessions carry the last request time and a login baseline for older accounts.
        sessions = {row['user_id']: row for row in con.execute('''
            SELECT s.user_id, MAX(s.created_at) AS last_login, MAX(s.last_seen_at) AS last_seen FROM sessions s JOIN users u ON u.id=s.user_id
            WHERE s.mfa_verified=1 OR (u.totp_secret IS NULL AND u.role<>'super_admin' AND u.must_change_password=0)
            GROUP BY s.user_id''')}
    items = []
    for row in rows:
        last, session = logins.get(row['id']), sessions.get(row['id'])
        login = latest(last is not None and datetime.fromtimestamp(last, timezone.utc).isoformat(), session and session['last_login'])
        items.append({**host.public_user(row), 'last_login_at': login,
                      'last_used_at': latest(login, session and session['last_seen']), 'google_linked': bool(row['google_sub'])})
    return {'items': items}
