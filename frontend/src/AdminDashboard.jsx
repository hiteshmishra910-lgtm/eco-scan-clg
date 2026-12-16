
import { useEffect, useState } from "react";
import { signOut } from "firebase/auth";
import { auth } from "./firebase";
import "./AdminDashboard.css";

const API = "https://eco-scan-clg.onrender.com";

function AdminDashboard({ currentUser, onLogout }) {
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState("Overview");

  const loadDashboard = async () => {
    try {
      setLoading(true);
      setError("");

      const user = auth.currentUser;

      if (!user) {
        throw new Error("Please login again.");
      }

      const token = await user.getIdToken();

      const response = await fetch(`${API}/api/admin/dashboard`, {
        headers: {
          Authorization: `Bearer ${token}`
        }
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Unable to load dashboard.");
      }

      setDashboard(data.dashboard);

    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  const handleLogout = async () => {
    try {
      await signOut(auth);
      if (onLogout) onLogout();
    } catch (err) {
      setError("Logout failed. Please try again.");
    }
  };

  const stats = dashboard
    ? [
        {
          label: "Total Residents",
          value: dashboard.totalResidents,
          icon: "👥"
        },
        {
          label: "Total Collectors",
          value: dashboard.totalCollectors,
          icon: "🚛"
        },
        {
          label: "Total Requests",
          value: dashboard.totalRequests,
          icon: "📋"
        },
        {
          label: "Pending Requests",
          value: dashboard.pendingRequests,
          icon: "⏳"
        },
        {
          label: "Verified Collections",
          value: dashboard.verifiedCollections,
          icon: "♻️"
        },
        {
          label: "Points Awarded",
          value: dashboard.totalPointsAwarded,
          icon: "🏆"
        }
      ]
    : [];

  if (loading) {
    return (
      <div className="admin-loading">
        <div className="admin-loader"></div>
        <p>Loading EcoScan Admin Dashboard...</p>
      </div>
    );
  }

  return (
    <div className="admin-layout">

      <aside className="admin-sidebar">
        <div className="admin-brand">
          <span className="admin-brand-icon">♻️</span>
          <div>
            <h2>EcoScan</h2>
            <p>ADMIN PANEL</p>
          </div>
        </div>

        <div className="admin-menu-label">MAIN MENU</div>

        {["Overview", "Waste Analytics", "Collection History"].map(tab => (
          <button
            key={tab}
            className={`admin-nav-item ${
              activeTab === tab ? "active" : ""
            }`}
            onClick={() => setActiveTab(tab)}
          >
            {tab === "Overview" && "▦"}
            {tab === "Waste Analytics" && "◉"}
            {tab === "Collection History" && "◷"}
            <span>{tab}</span>
          </button>
        ))}

        <div className="admin-sidebar-bottom">
          <div className="admin-user">
            <div className="admin-avatar">A</div>
            <div>
              <strong>Administrator</strong>
              <small>{currentUser?.email || "Admin Account"}</small>
            </div>
          </div>

          <button className="admin-logout" onClick={handleLogout}>
            ↪ Logout
          </button>
        </div>
      </aside>

      <main className="admin-main">

        <header className="admin-header">
          <div>
            <h1>
              {activeTab === "Overview"
                ? "Admin Dashboard"
                : activeTab}
            </h1>
            <p>Monitor and manage your EcoScan operations.</p>
          </div>

          <button
            className="admin-refresh"
            onClick={loadDashboard}
          >
            ↻ Refresh Data
          </button>
        </header>

        {error && (
          <div className="admin-error">
            {error}
          </div>
        )}

        {dashboard && (
          <>
            {activeTab === "Overview" && (
              <>
                <div className="admin-welcome">
                  <div>
                    <span>WELCOME BACK, ADMIN</span>
                    <h2>Making our environment cleaner 🌱</h2>
                    <p>
                      Here's what's happening across your EcoScan platform.
                    </p>
                  </div>
                  <div className="admin-welcome-icon">🌍</div>
                </div>

                <div className="admin-section-heading">
                  <h2>Platform Overview</h2>
                  <span>Live Firebase Records</span>
                </div>

                <div className="admin-stats-grid">
                  {stats.map((item) => (
                    <div className="admin-stat-card" key={item.label}>
                      <div className="admin-stat-top">
                        <span>{item.label}</span>
                        <div className="admin-stat-icon">
                          {item.icon}
                        </div>
                      </div>
                      <h2>{item.value ?? 0}</h2>
                    </div>
                  ))}
                </div>

                <div className="admin-bottom-grid">
                  <section className="admin-panel">
                    <h3>Waste Category Distribution</h3>
                    <p className="admin-panel-subtitle">
                      Classification records from all scans
                    </p>

                    {Object.entries(dashboard.categoryCounts || {}).map(
                      ([category, count]) => {
                        const total = dashboard.totalRequests || 0;
                        const percentage = total
                          ? Math.round((count / total) * 100)
                          : 0;

                        return (
                          <div className="admin-category" key={category}>
                            <div className="admin-category-info">
                              <span>{category}</span>
                              <strong>{count}</strong>
                            </div>
                            <div className="admin-progress">
                              <div
                                style={{ width: `${percentage}%` }}
                              ></div>
                            </div>
                          </div>
                        );
                      }
                    )}
                  </section>

                  <section className="admin-panel admin-quick-panel">
                    <h3>Platform Summary</h3>
                    <div className="admin-summary-row">
                      <span>Pending Requests</span>
                      <strong>{dashboard.pendingRequests}</strong>
                    </div>
                    <div className="admin-summary-row">
                      <span>Verified Collections</span>
                      <strong>{dashboard.verifiedCollections}</strong>
                    </div>
                    <div className="admin-summary-row">
                      <span>Total Points Awarded</span>
                      <strong>{dashboard.totalPointsAwarded}</strong>
                    </div>
                    <div className="admin-summary-note">
                      Data is fetched from your Firebase database.
                    </div>
                  </section>
                </div>
              </>
            )}

            {activeTab === "Waste Analytics" && (
              <section className="admin-panel admin-full-panel">
                <h3>Waste Analytics</h3>
                <p className="admin-panel-subtitle">
                  Breakdown of all recorded waste categories.
                </p>

                {Object.entries(dashboard.categoryCounts || {}).map(
                  ([category, count]) => (
                    <div className="admin-category" key={category}>
                      <div className="admin-category-info">
                        <span>{category}</span>
                        <strong>{count} scans</strong>
                      </div>
                      <div className="admin-progress">
                        <div
                          style={{
                            width: `${
                              dashboard.totalRequests
                                ? (count / dashboard.totalRequests) * 100
                                : 0
                            }%`
                          }}
                        ></div>
                      </div>
                    </div>
                  )
                )}
              </section>
            )}

            {activeTab === "Collection History" && (
              <section className="admin-panel admin-full-panel">
                <h3>Recent Verified Collections</h3>
                <p className="admin-panel-subtitle">
                  Latest collector-verified waste collection records.
                </p>

                {dashboard.recentCollections?.length ? (
                  <div className="admin-table-wrapper">
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>Resident</th>
                          <th>Waste Category</th>
                          <th>Points</th>
                          <th>Verified At</th>
                        </tr>
                      </thead>
                      <tbody>
                        {dashboard.recentCollections.map(item => (
                          <tr key={item.id}>
                            <td>{item.residentName}</td>
                            <td>{item.category}</td>
                            <td>{item.points}</td>
                            <td>
                              {item.verifiedAt
                                ? new Date(item.verifiedAt).toLocaleString()
                                : "N/A"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="admin-empty">
                    <span>♻️</span>
                    <p>No verified collections recorded yet.</p>
                  </div>
                )}
              </section>
            )}
          </>
        )}

      </main>
    </div>
  );
}

export default AdminDashboard;
