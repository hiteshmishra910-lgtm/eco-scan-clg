
import { signOut } from "firebase/auth";
import { useEffect, useState, useCallback } from "react";
import { auth } from "./firebase";
import "./CollectorDashboard.css";

const API = "http://localhost:5000";

function CollectorDashboard() {
  const [activeTab, setActiveTab] = useState("Dashboard");
  const [pending, setPending] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);

  const getToken = async () => {
    const user = auth.currentUser;
    if (!user) throw new Error("Please log in first.");
    return user.getIdToken();
  };

  const handleLogout = async () => {
    try {
      setLoggingOut(true);
      await signOut(auth);
    } catch (err) {
      setError("Logout failed. Please try again.");
      setLoggingOut(false);
    }
  };

  const loadCollections = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const token = await getToken();
      const headers = { Authorization: `Bearer ${token}` };

      const [pendingResponse, historyResponse] = await Promise.all([
        fetch(`${API}/api/collector/pending`, { headers }),
        fetch(`${API}/api/collector/history`, { headers })
      ]);

      const pendingData = await pendingResponse.json();
      const historyData = await historyResponse.json();

      if (!pendingResponse.ok) {
        throw new Error(pendingData.message || "Could not load pending requests.");
      }

      if (!historyResponse.ok) {
        throw new Error(historyData.message || "Could not load collection history.");
      }

      setPending(pendingData.requests || []);
      setHistory(historyData.collections || []);
    } catch (err) {
      setError(err.message || "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCollections();
  }, [loadCollections]);

  const verifyCollection = async (request) => {
    try {
      setBusyId(request.id);
      setError("");
      setNotice("");

      const token = await getToken();

      const response = await fetch(`${API}/api/collector/verify`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          residentUid: request.residentUid,
          scanId: request.id
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Verification failed.");
      }

      setNotice("Collection verified! 50 reward points awarded.");
      await loadCollections();
    } catch (err) {
      setError(err.message || "Verification failed.");
    } finally {
      setBusyId(null);
    }
  };

  const formatDate = (date) => {
    if (!date) return "Date unavailable";

    const value = date.seconds
      ? new Date(date.seconds * 1000)
      : new Date(date);

    return value.toLocaleString();
  };

  const navItems = [
    { name: "Dashboard", icon: "▦" },
    { name: "Pending Requests", icon: "◷" },
    { name: "Collection History", icon: "✓" }
  ];

  return (
    <div className="collector-page">
      <aside className="collector-sidebar">
        <div className="collector-brand">
          <span className="collector-brand-icon">♻</span>
          <div>
            <h2>EcoScan</h2>
            <p>Collector Portal</p>
          </div>
        </div>

        <div className="collector-nav">
          {navItems.map((item) => (
            <button
              key={item.name}
              type="button"
              className={
                activeTab === item.name
                  ? "collector-nav-item active"
                  : "collector-nav-item"
              }
              onClick={() => {
                setActiveTab(item.name);
                setError("");
                setNotice("");
              }}
            >
              <span>{item.icon}</span>
              {item.name}
            </button>
          ))}
        </div>

        <div className="collector-sidebar-bottom">
          <div className="collector-profile">
            <div className="collector-avatar">
              {(auth.currentUser?.email || "C")[0].toUpperCase()}
            </div>
            <div>
              <strong>Collector</strong>
              <small>{auth.currentUser?.email || "Collection Team"}</small>
            </div>
          </div>

          <button
            className="collector-logout-button"
            onClick={handleLogout}
            disabled={loggingOut}
          >
            ↪ {loggingOut ? "Logging out..." : "Logout"}
          </button>
        </div>
      </aside>

      <main className="collector-main">
        <header className="collector-header">
          <div>
            <p className="collector-eyebrow">COLLECTOR WORKSPACE</p>
            <h1>{activeTab}</h1>
            <p>Manage resident waste collection requests.</p>
          </div>

          <button
            className="collector-refresh"
            onClick={loadCollections}
            disabled={loading}
          >
            ↻ Refresh
          </button>
        </header>

        {activeTab === "Dashboard" && (
          <>
            <section className="collector-welcome">
              <div>
                <span>♻ EcoScan Collection Network</span>
                <h2>Make every collection count.</h2>
                <p>
                  Verify genuine collections and help residents earn rewards.
                </p>
              </div>
              <div className="collector-welcome-icon">♻</div>
            </section>

            <section className="collector-stats">
              <div className="collector-stat-card">
                <span>Pending Requests</span>
                <strong>{pending.length}</strong>
                <small>Awaiting verification</small>
              </div>

              <div className="collector-stat-card">
                <span>Verified Collections</span>
                <strong>{history.length}</strong>
                <small>Successfully verified</small>
              </div>

              <div className="collector-stat-card">
                <span>Points Awarded</span>
                <strong>
                  {history.reduce(
                    (total, item) => total + (Number(item.points) || 0),
                    0
                  )}
                </strong>
                <small>From verified collections</small>
              </div>
            </section>
          </>
        )}

        {notice && <div className="collector-success">{notice}</div>}
        {error && <div className="collector-error">{error}</div>}

        {(activeTab === "Dashboard" ||
          activeTab === "Pending Requests") && (
          <section className="collector-section">
            <div className="collector-section-heading">
              <div>
                <h2>Pending Collection Requests</h2>
                <p>Review requests before confirming collection.</p>
              </div>
              <span className="collector-count">
                {pending.length} Requests
              </span>
            </div>

            {loading ? (
              <div className="collector-empty">Loading requests...</div>
            ) : pending.length === 0 ? (
              <div className="collector-empty">
                <span>♻</span>
                <h3>No pending requests</h3>
                <p>New resident scan requests will appear here.</p>
              </div>
            ) : (
              <div className="collector-request-list">
                {pending.map((request) => (
                  <article className="collector-request-card" key={request.id}>
                    <div className="collector-request-top">
                      <span className="collector-category">
                        {request.category || "Waste"}
                      </span>
                      <span className="collector-pending-label">
                        Pending verification
                      </span>
                    </div>

                    <h3>{request.residentName || "Resident"}</h3>

                    <p className="collector-address">
                      {request.address || "Address not available"}
                    </p>

                    <p className="collector-description">
                      {request.description || "No description available."}
                    </p>

                    <small className="collector-date">
                      Submitted: {formatDate(request.createdAt)}
                    </small>

                    <button
                      className="collector-verify-button"
                      disabled={busyId === request.id}
                      onClick={() => verifyCollection(request)}
                    >
                      {busyId === request.id
                        ? "Verifying..."
                        : "Verify Collection · +50 Points"}
                    </button>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {(activeTab === "Dashboard" ||
          activeTab === "Collection History") && (
          <section className="collector-section">
            <div className="collector-section-heading">
              <div>
                <h2>Recent Verified Collections</h2>
                <p>Previously confirmed collection records.</p>
              </div>
            </div>

            {loading ? (
              <div className="collector-empty">Loading history...</div>
            ) : history.length === 0 ? (
              <div className="collector-empty">
                No verified collections yet.
              </div>
            ) : (
              <div className="collector-history-list">
                {history.map((item) => (
                  <div className="collector-history-item" key={item.id}>
                    <div>
                      <strong>{item.residentName || "Resident"}</strong>
                      <p>
                        {item.category || "Waste"} · {formatDate(item.verifiedAt)}
                      </p>
                    </div>
                    <span>+{item.points || 0} points</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}

export default CollectorDashboard;
