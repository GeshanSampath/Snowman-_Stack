import { useCallback, useEffect, useRef, useState } from "react";
import "@fontsource-variable/grandstander";
import "./AdminPage.css";
import { API_URL } from "../game/api";

const TOKEN_KEY = "snowman-admin-token";

const LOGIN_ERRORS = {
  401: "Wrong username or password.",
  429: "Too many attempts. Wait a minute, then try again.",
  503: "Admin login isn't set up. Set ADMIN_PASSWORD (at least 10 characters) in backend/.env and restart the backend.",
};
const CONNECTION_ERROR = "Can't reach the server. Check that the backend is running, then try again.";

const formatDate = (value) =>
  new Date(value).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

// Quotes a CSV cell. Player names are typed by strangers, so a leading = + - @ is
// neutralised to stop spreadsheets running it as a formula.
function csvCell(value) {
  const text = String(value);
  const safe = /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

// ="071..." makes spreadsheets keep the leading zero
const csvPhone = (phone) => (/^\+?\d+$/.test(phone) ? `"=""${phone}"""` : csvCell(phone));

function downloadCsv(players) {
  const rows = players.map((p) =>
    [csvCell(p.name), csvPhone(p.phone), p.score, p.timeTaken, csvCell(formatDate(p.updatedAt))].join(",")
  );
  const csv = ["Name,Phone,Score,Time (seconds),Last played", ...rows].join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "snowman-players.csv";
  link.click();
  URL.revokeObjectURL(url);
}

function Login({ onLogin, notice }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(notice);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`${API_URL}/admin/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      if (response.ok) {
        onLogin((await response.json()).token);
        return;
      }
      setError(LOGIN_ERRORS[response.status] ?? CONNECTION_ERROR);
    } catch {
      setError(CONNECTION_ERROR);
    }
    setBusy(false);
  };

  return (
    <main className="admin admin--login">
      <form className="admin__login" onSubmit={submit}>
        <h1>Snowman Builder admin</h1>
        <label htmlFor="admin-username">Username</label>
        <input
          id="admin-username"
          autoComplete="username"
          required
          value={username}
          onChange={(e) => setUsername(e.target.value)}
        />
        <label htmlFor="admin-password">Password</label>
        <input
          id="admin-password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {error && <p className="admin__error" role="alert">{error}</p>}
        <button className="admin__primary" type="submit" disabled={busy}>
          {busy ? "Logging in…" : "Log in"}
        </button>
      </form>
    </main>
  );
}

function formatDuration(seconds) {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return [minutes && `${minutes} min`, rest && `${rest} sec`].filter(Boolean).join(" ");
}

// Keep in step with MIN_GAME_SECONDS and MAX_GAME_SECONDS in the backend
const MIN_SECONDS = 30;
const MAX_SECONDS = 600;

function GameTime({ token, onLogout }) {
  const [saved, setSaved] = useState(null);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const request = useCallback(async (options) => {
    const response = await fetch(`${API_URL}/admin/settings`, {
      ...options,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    });
    if (response.status === 401) {
      onLogout("Your session has ended. Log in again.");
      return null;
    }
    if (!response.ok) throw new Error(`Settings request failed: ${response.status}`);
    return (await response.json()).gameSeconds;
  }, [token, onLogout]);

  useEffect(() => {
    request()
      .then((seconds) => {
        if (seconds === null) return;
        setSaved(seconds);
        setValue(String(seconds));
      })
      .catch((err) => {
        console.error(err);
        setError("Couldn't load the game time. Reload the page to try again.");
      });
  }, [request]);

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const seconds = await request({ method: "PUT", body: JSON.stringify({ gameSeconds: Number(value) }) });
      if (seconds === null) return;
      setSaved(seconds);
      setMessage(`Saved. New games last ${formatDuration(seconds)}.`);
    } catch (err) {
      console.error(err);
      setError("The game time wasn't saved. Try again.");
    }
    setBusy(false);
  };

  const seconds = Number(value);
  const valid = Number.isInteger(seconds) && seconds >= MIN_SECONDS && seconds <= MAX_SECONDS;

  return (
    <section className="admin__time">
      <h2>Game time</h2>
      <form onSubmit={save}>
        <label htmlFor="game-seconds">Seconds to build the snowman</label>
        <div>
          <input
            id="game-seconds"
            type="number"
            inputMode="numeric"
            required
            min={MIN_SECONDS}
            max={MAX_SECONDS}
            step={1}
            disabled={saved === null}
            aria-describedby="game-seconds-hint"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setMessage("");
            }}
          />
          <button className="admin__primary" type="submit" disabled={busy || saved === null || seconds === saved}>
            {busy ? "Saving…" : "Save time"}
          </button>
        </div>
        <p id="game-seconds-hint">
          {valid ? `${formatDuration(seconds)}. ` : ""}From {MIN_SECONDS} to {MAX_SECONDS} seconds.
        </p>
      </form>
      {message && <p className="admin__saved" role="status">{message}</p>}
      {error && <p className="admin__error" role="alert">{error}</p>}
    </section>
  );
}

function DeleteDialog({ player, token, onClose, onDeleted, onLogout }) {
  const dialogRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    dialogRef.current.showModal();
  }, []);

  const remove = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`${API_URL}/admin/players/${player.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.status === 401) {
        onLogout("Your session has ended. Log in again.");
        return;
      }
      // 404: already deleted, for example in another tab
      if (!response.ok && response.status !== 404) throw new Error(`Delete failed: ${response.status}`);
      onDeleted(player);
    } catch (err) {
      console.error(err);
      setError("The player wasn't deleted. Try again.");
      setBusy(false);
    }
  };

  return (
    <dialog ref={dialogRef} className="admin__dialog" aria-labelledby="delete-title" onClose={onClose}>
      <h2 id="delete-title">Delete {player.name}?</h2>
      <p>This removes the player with phone number {player.phone} and their score. You can't undo it.</p>
      {error && <p className="admin__error" role="alert">{error}</p>}
      <div>
        <button type="button" onClick={() => dialogRef.current.close()}>Cancel</button>
        <button type="button" className="admin__primary" disabled={busy} onClick={remove}>
          {busy ? "Deleting…" : "Delete player"}
        </button>
      </div>
    </dialog>
  );
}

function Players({ token, onLogout }) {
  const [players, setPlayers] = useState(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [deleting, setDeleting] = useState(null); // the player to confirm
  const [deletedName, setDeletedName] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch(`${API_URL}/admin/players`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.status === 401) {
        onLogout("Your session has ended. Log in again.");
        return;
      }
      if (!response.ok) throw new Error(`Players request failed: ${response.status}`);
      const data = await response.json();
      setPlayers(data);
      setDeletedName("");
      setError("");
    } catch (err) {
      console.error(err);
      setError(CONNECTION_ERROR);
    }
  }, [token, onLogout]);

  useEffect(() => {
    load();
  }, [load]);

  const removeFromList = (player) => {
    setPlayers((list) => list.filter((p) => p.id !== player.id));
    setDeletedName(player.name);
    setDeleting(null);
  };

  const query = search.trim().toLowerCase();
  const shown = (players ?? []).filter(
    (p) => p.name.toLowerCase().includes(query) || p.phone.toLowerCase().includes(query)
  );

  return (
    <main className="admin">
      <header className="admin__header">
        <h1>Snowman Builder admin</h1>
        <button type="button" onClick={() => onLogout("")}>Log out</button>
      </header>

      <GameTime token={token} onLogout={onLogout} />

      <h2>Players</h2>
      <div className="admin__tools">
        <input
          type="search"
          aria-label="Search by name or phone"
          placeholder="Search by name or phone"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button type="button" onClick={load}>Refresh</button>
        <button
          className="admin__primary"
          type="button"
          disabled={shown.length === 0}
          onClick={() => downloadCsv(shown)}
        >
          Download CSV
        </button>
      </div>

      {error && <p className="admin__error" role="alert">{error}</p>}
      {deletedName && <p className="admin__saved" role="status">Deleted {deletedName}.</p>}
      {!players && !error && <p>Loading players…</p>}

      {players && (
        <>
          <p className="admin__count" role="status">
            {query ? `${shown.length} of ${players.length} players` : `${players.length} players, best score first`}
          </p>
          {shown.length === 0 ? (
            <p>{query ? "No player matches that search." : "Nobody has played yet."}</p>
          ) : (
            <div className="admin__table">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Name</th>
                    <th scope="col">Phone</th>
                    <th scope="col" className="is-number">Score</th>
                    <th scope="col" className="is-number">Time</th>
                    <th scope="col">Last played</th>
                    <th scope="col"><span className="sr-only">Delete</span></th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((p) => (
                    <tr key={p.id}>
                      <td>{p.name}</td>
                      <td>{p.phone}</td>
                      <td className="is-number">{p.score}</td>
                      <td className="is-number">{p.score > 0 ? `${p.timeTaken}s` : "Not finished"}</td>
                      <td>{formatDate(p.updatedAt)}</td>
                      <td className="admin__delete">
                        <button type="button" aria-label={`Delete ${p.name}`} onClick={() => setDeleting(p)}>
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {deleting && (
        <DeleteDialog
          player={deleting}
          token={token}
          onClose={() => setDeleting(null)}
          onDeleted={removeFromList}
          onLogout={onLogout}
        />
      )}
    </main>
  );
}

export default function AdminPage() {
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY));
  const [notice, setNotice] = useState("");

  const login = (newToken) => {
    sessionStorage.setItem(TOKEN_KEY, newToken);
    setToken(newToken);
  };

  const logout = useCallback((message) => {
    sessionStorage.removeItem(TOKEN_KEY);
    setNotice(message);
    setToken(null);
  }, []);

  return token ? <Players token={token} onLogout={logout} /> : <Login onLogin={login} notice={notice} />;
}
