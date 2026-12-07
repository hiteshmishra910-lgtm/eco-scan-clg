
import { useState, useEffect, useRef } from "react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import {
  collection,
  addDoc,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp
} from "firebase/firestore";

import { auth, db } from "./firebase";
import Auth from "./Auth";
import ResidentProfile from "./ResidentProfile";
import CollectorDashboard from "./CollectorDashboard";
import AdminDashboard from "./AdminDashboard";
import "./App.css";

function formatDate(timestamp) {
  if (!timestamp) return "Just now";

  const date = timestamp.toDate
    ? timestamp.toDate()
    : new Date(timestamp);

  if (Number.isNaN(date.getTime())) return "Date unavailable";

  return date.toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

function App() {
  const [active, setActive] = useState("Dashboard");
  const [currentUser, setCurrentUser] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);

  // Selected login role
  const [selectedRole, setSelectedRole] = useState("resident");
  const [isCollector, setIsCollector] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [checkingRole, setCheckingRole] = useState(false);

  // Scanner states
  const [selectedImage, setSelectedImage] = useState(null);
  const [preview, setPreview] = useState("");
  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState(null);
  const [scanError, setScanError] = useState("");
  const [scanSaveError, setScanSaveError] = useState("");
  const [scanSaved, setScanSaved] = useState(false);

  // Firestore history states
  const [scanHistory, setScanHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState("");

  // Leaderboard states
  const [leaderboard, setLeaderboard] = useState([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [leaderboardError, setLeaderboardError] = useState("");
  const [leaderboardRefresh, setLeaderboardRefresh] = useState(0);

  const cameraInput = useRef(null);
  const galleryInput = useRef(null);

  // Firebase authentication
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      setCheckingAuth(false);

      if (!user) {
        setSelectedRole("resident");
        setIsCollector(false);
        setIsAdmin(false);
      }
    });

    return unsubscribe;
  }, []);

  // Verify Collector access
  useEffect(() => {
    let cancelled = false;

    async function checkCollectorRole() {
      if (!currentUser || selectedRole !== "collector") {
        setIsCollector(false);

        if (selectedRole !== "admin") {
          setCheckingRole(false);
        }

        return;
      }

      setCheckingRole(true);

      try {
        const token = await currentUser.getIdToken();

        const response = await fetch(
          "http://localhost:5000/api/collector/pending",
          {
            method: "GET",
            headers: {
              Authorization: `Bearer ${token}`
            }
          }
        );

        if (!cancelled) {
          setIsCollector(response.ok);
        }
      } catch (error) {
        console.error("Collector authorization failed:", error);

        if (!cancelled) {
          setIsCollector(false);
        }
      } finally {
        if (!cancelled) {
          setCheckingRole(false);
        }
      }
    }

    checkCollectorRole();

    return () => {
      cancelled = true;
    };
  }, [currentUser, selectedRole]);

  // Verify Admin access
  useEffect(() => {
    let cancelled = false;

    async function checkAdminRole() {
      if (!currentUser || selectedRole !== "admin") {
        setIsAdmin(false);

        if (selectedRole !== "collector") {
          setCheckingRole(false);
        }

        return;
      }

      setCheckingRole(true);

      try {
        const token = await currentUser.getIdToken();

        const response = await fetch(
          "http://localhost:5000/api/admin/dashboard",
          {
            method: "GET",
            headers: {
              Authorization: `Bearer ${token}`
            }
          }
        );

        const data = await response.json();

        if (!response.ok || !data.success) {
          throw new Error(
            data.message || "Admin authorization failed."
          );
        }

        if (!cancelled) {
          setIsAdmin(true);
        }
      } catch (error) {
        console.error("Admin authorization failed:", error);

        if (!cancelled) {
          setIsAdmin(false);
        }
      } finally {
        if (!cancelled) {
          setCheckingRole(false);
        }
      }
    }

    checkAdminRole();

    return () => {
      cancelled = true;
    };
  }, [currentUser, selectedRole]);

  // Listen to Resident's Firestore scan history
  useEffect(() => {
    if (
      !currentUser?.uid ||
      selectedRole !== "resident" ||
      checkingRole
    ) {
      return;
    }

    setHistoryLoading(true);
    setHistoryError("");

    const scansRef = collection(
      db,
      "users",
      currentUser.uid,
      "scans"
    );

    const scansQuery = query(
      scansRef,
      orderBy("createdAt", "desc")
    );

    const unsubscribe = onSnapshot(
      scansQuery,
      (snapshot) => {
        const records = snapshot.docs.map((document) => ({
          id: document.id,
          ...document.data()
        }));

        setScanHistory(records);
        setHistoryLoading(false);
        setHistoryError("");
      },
      (error) => {
        console.error("Scan history error:", error);
        setHistoryError("Unable to load scan history.");
        setHistoryLoading(false);
      }
    );

    return unsubscribe;
  }, [currentUser?.uid, selectedRole, checkingRole]);

  // Fetch actual leaderboard from backend
  useEffect(() => {
    let cancelled = false;

    async function loadLeaderboard() {
      if (
        active !== "Leaderboard" ||
        !currentUser ||
        selectedRole !== "resident"
      ) {
        return;
      }

      setLeaderboardLoading(true);
      setLeaderboardError("");

      try {
        const token = await currentUser.getIdToken();

        const response = await fetch(
          "http://localhost:5000/api/leaderboard",
          {
            method: "GET",
            headers: {
              Authorization: `Bearer ${token}`
            }
          }
        );

        const data = await response.json();

        if (!response.ok || !data.success) {
          throw new Error(
            data.message || "Unable to load leaderboard."
          );
        }

        if (!cancelled) {
          setLeaderboard(
            Array.isArray(data.leaderboard)
              ? data.leaderboard
              : []
          );
        }
      } catch (error) {
        console.error("Leaderboard error:", error);

        if (!cancelled) {
          setLeaderboardError(
            error.message || "Unable to connect to leaderboard."
          );
        }
      } finally {
        if (!cancelled) {
          setLeaderboardLoading(false);
        }
      }
    }

    loadLeaderboard();

    return () => {
      cancelled = true;
    };
  }, [
    active,
    currentUser?.uid,
    selectedRole,
    leaderboardRefresh
  ]);

  // Revoke preview URL
  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  // Derived dashboard values
  const verifiedScans = scanHistory.filter(
    (scan) => scan.status === "verified"
  );

  const totalPoints = verifiedScans.reduce(
    (total, scan) => total + (Number(scan.points) || 0),
    0
  );

  // Logout
  const handleLogout = async () => {
    try {
      await signOut(auth);

      setActive("Dashboard");
      setScanHistory([]);
      setLeaderboard([]);
      setSelectedRole("resident");
      setIsCollector(false);
      setIsAdmin(false);
      setSelectedImage(null);
      setPreview("");
      setScanResult(null);
    } catch (error) {
      console.error("Logout error:", error);
    }
  };

  // Image selection
  const handleImageSelect = (file) => {
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setScanError("Please select a valid image.");
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setScanError("Image size must be less than 10 MB.");
      return;
    }

    setSelectedImage(file);
    setPreview(URL.createObjectURL(file));
    setScanResult(null);
    setScanError("");
    setScanSaveError("");
    setScanSaved(false);
  };

  // Remove selected image
  const handleRemoveImage = () => {
    setPreview("");
    setSelectedImage(null);
    setScanResult(null);
    setScanError("");
    setScanSaveError("");
    setScanSaved(false);
  };

  // AI detection and Firestore submission
  const handleScan = async () => {
    if (!selectedImage || !currentUser?.uid) {
      setScanError("Please capture or upload a waste image first.");
      return;
    }

    setScanning(true);
    setScanError("");
    setScanSaveError("");
    setScanResult(null);
    setScanSaved(false);

    try {
      const formData = new FormData();
      formData.append("image", selectedImage);

      const response = await fetch(
        "http://localhost:5000/api/classify-waste",
        {
          method: "POST",
          body: formData
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success || !data.result) {
        throw new Error(data.message || "Waste detection failed.");
      }

      const result = data.result;
      setScanResult(result);

      try {
        await addDoc(
          collection(db, "users", currentUser.uid, "scans"),
          {
            category: result.category,
            description: result.description || "",
            status: "pending_verification",
            points: 0,
            createdAt: serverTimestamp()
          }
        );

        setScanSaved(true);
      } catch (saveError) {
        console.error("Firestore save error:", saveError);

        setScanSaveError(
          "AI detected the waste, but the scan could not be saved."
        );
      }
    } catch (error) {
      console.error("Waste scanning error:", error);
      setScanError(
        error.message || "Unable to connect to AI service."
      );
    } finally {
      setScanning(false);
    }
  };

  const menu = [
    "Dashboard",
    "AI Waste Scanner",
    "My Collections",
    "Rewards",
    "Leaderboard",
    "Profile"
  ];

  if (checkingAuth) {
    return <div style={{ padding: 40 }}>Loading EcoScan...</div>;
  }

  // Login page with role selection
  if (!currentUser) {
    return (
      <Auth
        onLogin={(user, role) => {
          setCurrentUser(user);
          setSelectedRole(role);
          setIsCollector(false);
          setIsAdmin(false);
        }}
      />
    );
  }

  // Role authorization loading
  if (
    (selectedRole === "collector" || selectedRole === "admin") &&
    checkingRole
  ) {
    return (
      <div style={{ padding: 40 }}>
        Checking {selectedRole === "admin" ? "Admin" : "Collector"} authorization...
      </div>
    );
  }

  // Collector access
  if (selectedRole === "collector") {
    if (isCollector) {
      return <CollectorDashboard />;
    }

    return (
      <div style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        padding: 25,
        fontFamily: "Arial"
      }}>
        <div style={{
          background: "white",
          padding: 30,
          borderRadius: 15,
          maxWidth: 400,
          textAlign: "center"
        }}>
          <h2>Collector Access Denied</h2>
          <p>
            This account is not authorized for Collector access.
            Please contact the EcoScan administrator.
          </p>
          <button
            onClick={handleLogout}
            className="primary-btn"
          >
            Back to Login
          </button>
        </div>
      </div>
    );
  }

  // Admin access
  if (selectedRole === "admin") {
    if (isAdmin) {
      return (
        <AdminDashboard
          currentUser={currentUser}
          onLogout={handleLogout}
        />
      );
    }

    return (
      <div style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        padding: 25,
        fontFamily: "Arial"
      }}>
        <div style={{
          background: "white",
          padding: 30,
          borderRadius: 15,
          maxWidth: 400,
          textAlign: "center"
        }}>
          <h2>Admin Access Denied</h2>
          <p>
            This account is not authorized for EcoScan Admin access.
            Please contact the system administrator.
          </p>
          <button
            onClick={handleLogout}
            className="primary-btn"
          >
            Back to Login
          </button>
        </div>
      </div>
    );
  }

  // Top three residents
  const topThree = leaderboard.slice(0, 3);

  // Resident Dashboard
  return (
    <div className="app">

      {/* SIDEBAR */}
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-icon">♻</span>
          <div>
            <h2>EcoScan</h2>
            <small>SMART WASTE MANAGEMENT</small>
          </div>
        </div>

        <p className="menu-title">MAIN MENU</p>

        <nav>
          {menu.map((item) => (
            <button
              key={item}
              className={
                active === item
                  ? "nav-item selected"
                  : "nav-item"
              }
              onClick={() => setActive(item)}
            >
              <span>
                {item === "Dashboard" ? "▦" :
                 item === "AI Waste Scanner" ? "⌕" :
                 item === "My Collections" ? "♧" :
                 item === "Rewards" ? "★" :
                 item === "Leaderboard" ? "♛" : "♙"}
              </span>
              {item}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="eco-tip">
            <span>🌱</span>
            <h4>Go Green!</h4>
            <p>
              Small actions today create a cleaner tomorrow.
            </p>
          </div>

          <p className="version">EcoScan v1.0.0</p>
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <main className="main">

        {/* TOPBAR */}
        <header className="topbar">
          <div>
            <h2>{active}</h2>
            <p>Welcome to your EcoScan workspace.</p>
          </div>

          <div className="user">
            <div className="avatar">
              {(currentUser.displayName ||
                currentUser.email ||
                "R")[0].toUpperCase()}
            </div>

            <div>
              <strong>
                {currentUser.displayName || "Resident"}
              </strong>
              <small>{currentUser.email}</small>
              <button onClick={handleLogout}>Logout</button>
            </div>
          </div>
        </header>

        {/* DASHBOARD */}
        {active === "Dashboard" && (
          <>
            <section className="welcome">
              <div>
                <span className="tag">
                  ♻ ECO FRIENDLY LIVING
                </span>

                <h1>Make Every Waste Count.</h1>

                <p>
                  Manage your waste, track collections and
                  contribute towards a cleaner planet.
                </p>

                <button
                  className="primary-btn"
                  onClick={() => setActive("AI Waste Scanner")}
                >
                  Start AI Waste Scan →
                </button>
              </div>

              <div className="welcome-icon">🌍</div>
            </section>

            <section className="stats">
              <div className="stat-card">
                <span>🔍</span>
                <p>Total AI Scans</p>
                <h2>{scanHistory.length}</h2>
                <small>AI scan records submitted</small>
              </div>

              <div className="stat-card">
                <span>🚛</span>
                <p>Collections Completed</p>
                <h2>{verifiedScans.length}</h2>
                <small>Collector-verified records</small>
              </div>

              <div className="stat-card">
                <span>⭐</span>
                <p>Reward Points</p>
                <h2>{totalPoints}</h2>
                <small>Points from verified records</small>
              </div>

              <div className="stat-card">
                <span>🌱</span>
                <p>Eco Score</p>
                <h2>0</h2>
                <small>Eco score calculation not configured</small>
              </div>
            </section>

            <section className="content-grid">
              <div className="panel">
                <div className="panel-heading">
                  <div>
                    <h3>AI Waste Scanner</h3>
                    <p>Identify and classify your waste.</p>
                  </div>
                  <span className="ai-badge">AI POWERED</span>
                </div>

                <div className="scanner">
                  <div className="scan-icon">📷</div>
                  <h3>Smart Waste Detection</h3>
                  <p>
                    Scan or upload a waste image to identify
                    its category using AI.
                  </p>

                  <button
                    className="primary-btn"
                    onClick={() => setActive("AI Waste Scanner")}
                  >
                    Open Waste Scanner →
                  </button>
                </div>
              </div>

              <div className="panel">
                <div className="panel-heading">
                  <div>
                    <h3>Waste Categories</h3>
                    <p>Supported waste categories</p>
                  </div>
                </div>

                <div className="category">
                  <span>🥬 Wet Waste</span>
                  <b>Organic</b>
                </div>
                <div className="category">
                  <span>📄 Dry Waste</span>
                  <b>Recyclable</b>
                </div>
                <div className="category">
                  <span>🥤 Plastic</span>
                  <b>Recyclable</b>
                </div>
                <div className="category">
                  <span>🥫 Metal</span>
                  <b>Recyclable</b>
                </div>
                <div className="category">
                  <span>📦 Paper</span>
                  <b>Recyclable</b>
                </div>
              </div>
            </section>

            {/* RECENT ACTIVITY */}
            <section className="panel activity-panel">
              <div className="panel-heading">
                <div>
                  <h3>Recent Activity</h3>
                  <p>Your latest AI scan records</p>
                </div>
              </div>

              {historyLoading ? (
                <div className="empty-state">
                  <p>Loading your activity...</p>
                </div>
              ) : historyError ? (
                <div className="empty-state">
                  <p>{historyError}</p>
                </div>
              ) : scanHistory.length === 0 ? (
                <div className="empty-state">
                  <div>📋</div>
                  <h3>No Activity Yet</h3>
                  <p>
                    Your waste scans and collection history
                    will appear here once you get started.
                  </p>
                </div>
              ) : (
                <div className="scan-history-list">
                  {scanHistory.slice(0, 5).map((scan) => (
                    <div className="category" key={scan.id}>
                      <div>
                        <strong>{scan.category}</strong>
                        <small style={{ display: "block" }}>
                          {formatDate(scan.createdAt)}
                        </small>
                      </div>
                      <b>
                        {scan.status === "verified"
                          ? "Verified"
                          : "Pending verification"}
                      </b>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {/* AI WASTE SCANNER */}
        {active === "AI Waste Scanner" && (
          <section className="panel page-panel waste-scanner">
            <div className="panel-heading">
              <div>
                <h2>♻ Smart AI Waste Scanner</h2>
                <p>
                  Upload or capture a waste image for AI classification.
                </p>
              </div>
              <span className="ai-badge">GEMINI AI</span>
            </div>

            <div className="scanner-upload-area">
              {!preview ? (
                <div className="scanner-placeholder">
                  <div className="scan-icon">📷</div>
                  <h3>Upload Waste Image</h3>
                  <p>
                    Take a photo or select an image from your device.
                  </p>
                </div>
              ) : (
                <div className="scanner-preview">
                  <img src={preview} alt="Selected waste" />
                  <p>{selectedImage?.name}</p>
                </div>
              )}

              <input
                ref={cameraInput}
                type="file"
                accept="image/*"
                capture="environment"
                hidden
                onChange={(e) => {
                  handleImageSelect(e.target.files[0]);
                  e.target.value = "";
                }}
              />

              <input
                ref={galleryInput}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  handleImageSelect(e.target.files[0]);
                  e.target.value = "";
                }}
              />

              <div className="scanner-actions">
                <button
                  className="primary-btn"
                  type="button"
                  onClick={() => cameraInput.current?.click()}
                >
                  📷 Open Camera
                </button>

                <button
                  className="secondary-btn"
                  type="button"
                  onClick={() => galleryInput.current?.click()}
                >
                  🖼 Upload Image
                </button>
              </div>

              {preview && (
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={handleRemoveImage}
                  disabled={scanning}
                >
                  Remove Image
                </button>
              )}

              <button
                className="primary-btn scan-submit"
                type="button"
                onClick={handleScan}
                disabled={!selectedImage || scanning}
              >
                {scanning
                  ? "Analysing and saving..."
                  : "🔍 Detect Waste"}
              </button>

              {scanError && (
                <p className="scanner-error" role="alert">
                  {scanError}
                </p>
              )}

              {scanResult && (
                <div className="scan-result">
                  <h3>AI Detection Result</h3>
                  <h2>{scanResult.category}</h2>
                  <p>{scanResult.description}</p>

                  {scanSaved && (
                    <p style={{ color: "green", fontWeight: "bold" }}>
                      ✓ Scan submitted! Pending collector verification.
                    </p>
                  )}

                  {scanSaveError && (
                    <p className="scanner-error" role="alert">
                      {scanSaveError}
                    </p>
                  )}
                </div>
              )}
            </div>
          </section>
        )}

        {/* MY COLLECTIONS */}
        {active === "My Collections" && (
          <section className="panel page-panel">
            <h2>My Collections</h2>
            <p>
              Only collections verified by a collector are shown here.
            </p>

            {historyLoading ? (
              <div className="empty-state">
                <p>Loading collections...</p>
              </div>
            ) : verifiedScans.length === 0 ? (
              <div className="empty-state">
                <div>🚛</div>
                <h3>No Verified Collections Yet</h3>
                <p>
                  Your records will appear here after collector verification.
                </p>
              </div>
            ) : (
              <div className="scan-history-list">
                {verifiedScans.map((scan) => (
                  <div className="category" key={scan.id}>
                    <div>
                      <strong>{scan.category}</strong>
                      <small style={{ display: "block" }}>
                        {formatDate(scan.createdAt)}
                      </small>
                    </div>
                    <b>Verified</b>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* REWARDS */}
        {active === "Rewards" && (
          <section className="panel page-panel">
            <h2>My Rewards</h2>

            <div className="stat-card">
              <span>⭐</span>
              <p>Total Verified Reward Points</p>
              <h2>{totalPoints}</h2>
            </div>

            <p style={{ marginTop: 20 }}>
              Points are added only after a collector verifies a collection.
            </p>

            {historyLoading ? (
              <div className="empty-state">
                <p>Loading rewards...</p>
              </div>
            ) : verifiedScans.length === 0 ? (
              <div className="empty-state">
                <div>⭐</div>
                <h3>No Rewards Yet</h3>
                <p>
                  Earn reward points through verified waste collection
                  activities.
                </p>
              </div>
            ) : (
              <div className="scan-history-list">
                {verifiedScans.map((scan) => (
                  <div className="category" key={scan.id}>
                    <div>
                      <strong>{scan.category}</strong>
                      <small style={{ display: "block" }}>
                        {formatDate(scan.createdAt)}
                      </small>
                    </div>
                    <b>+{Number(scan.points) || 0} points</b>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* LEADERBOARD */}
        {active === "Leaderboard" && (
          <section className="panel page-panel leaderboard-page">

            <div className="leaderboard-header">
              <div>
                <h2>🏆 EcoScan Leaderboard</h2>
                <p>
                  Celebrating residents making a difference through
                  verified waste collections.
                </p>
              </div>

              <button
                className="primary-btn"
                onClick={() => setLeaderboardRefresh(value => value + 1)}
                disabled={leaderboardLoading}
              >
                {leaderboardLoading ? "Loading..." : "↻ Refresh"}
              </button>
            </div>

            {leaderboardLoading ? (
              <div className="empty-state">
                <div>⏳</div>
                <h3>Loading Rankings...</h3>
                <p>Fetching verified resident reward records.</p>
              </div>
            ) : leaderboardError ? (
              <div className="empty-state">
                <div>⚠️</div>
                <h3>Unable to Load Leaderboard</h3>
                <p>{leaderboardError}</p>
                <button
                  className="primary-btn"
                  onClick={() => setLeaderboardRefresh(value => value + 1)}
                >
                  Try Again
                </button>
              </div>
            ) : leaderboard.length === 0 ? (
              <div className="empty-state">
                <div>🏆</div>
                <h3>No Rankings Yet</h3>
                <p>
                  Rankings will appear after residents receive
                  collector-verified reward points.
                </p>
              </div>
            ) : (
              <>
                {/* LEADERBOARD SUMMARY */}
                <div className="leaderboard-summary">
                  <div className="leaderboard-summary-card">
                    <span>👥</span>
                    <p>Participants</p>
                    <h2>{leaderboard.length}</h2>
                  </div>

                  <div className="leaderboard-summary-card">
                    <span>⭐</span>
                    <p>Top Points</p>
                    <h2>{leaderboard[0]?.totalPoints || 0}</h2>
                  </div>

                  <div className="leaderboard-summary-card">
                    <span>🚛</span>
                    <p>Verified Collections</p>
                    <h2>
                      {leaderboard.reduce(
                        (total, resident) =>
                          total + resident.verifiedCollections,
                        0
                      )}
                    </h2>
                  </div>
                </div>

                {/* TOP THREE PODIUM */}
                <div className="leaderboard-section-title">
                  <h3>🌟 Top Eco Champions</h3>
                  <p>Our highest-scoring residents</p>
                </div>

                <div className="leaderboard-podium">
                  {topThree.map((resident) => (
                    <div
                      className={`podium-card podium-rank-${resident.rank}`}
                      key={resident.rank}
                    >
                      <div className="podium-medal">
                        {resident.rank === 1
                          ? "🥇"
                          : resident.rank === 2
                          ? "🥈"
                          : "🥉"}
                      </div>

                      <div className="podium-avatar">
                        {(resident.residentName || "R")
                          .charAt(0)
                          .toUpperCase()}
                      </div>

                      <h3>{resident.residentName}</h3>

                      <span className="podium-rank-label">
                        Rank #{resident.rank}
                      </span>

                      <h2>{resident.totalPoints} pts</h2>

                      <p>
                        {resident.verifiedCollections} verified
                        {resident.verifiedCollections === 1
                          ? " collection"
                          : " collections"}
                      </p>
                    </div>
                  ))}
                </div>

                {/* ALL RESIDENT RANKINGS */}
                <div className="leaderboard-section-title">
                  <h3>All Rankings</h3>
                  <p>Based on actual verified collection points</p>
                </div>

                <div className="leaderboard-table-wrap">
                  <table className="leaderboard-table">
                    <thead>
                      <tr>
                        <th>Rank</th>
                        <th>Resident</th>
                        <th>Collections</th>
                        <th>Total Points</th>
                      </tr>
                    </thead>

                    <tbody>
                      {leaderboard.map((resident) => (
                        <tr key={resident.rank}>
                          <td>
                            <strong>
                              {resident.rank <= 3
                                ? ["🥇", "🥈", "🥉"][resident.rank - 1]
                                : `#${resident.rank}`}
                            </strong>
                          </td>

                          <td>
                            <div className="leaderboard-resident">
                              <div className="leaderboard-small-avatar">
                                {(resident.residentName || "R")
                                  .charAt(0)
                                  .toUpperCase()}
                              </div>
                              <strong>{resident.residentName}</strong>
                            </div>
                          </td>

                          <td>
                            {resident.verifiedCollections}
                          </td>

                          <td>
                            <strong className="leaderboard-points">
                              ⭐ {resident.totalPoints}
                            </strong>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <p className="leaderboard-note">
                  Points are counted only after a Collector verifies
                  a waste collection. Pending scans do not contribute
                  to rankings.
                </p>
              </>
            )}
          </section>
        )}

        {/* RESIDENT PROFILE */}
        {active === "Profile" && (
          <ResidentProfile currentUser={currentUser} />
        )}

        <footer>
          © 2026 EcoScan | AI-Powered Smart Waste Management
        </footer>
      </main>

      {/* LEADERBOARD STYLES */}
      <style>{`
        .leaderboard-page {
          overflow: hidden;
        }

        .leaderboard-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
          flex-wrap: wrap;
          margin-bottom: 28px;
        }

        .leaderboard-header h2 {
          margin-bottom: 8px;
        }

        .leaderboard-header p,
        .leaderboard-section-title p {
          color: #718096;
          margin: 0;
        }

        .leaderboard-summary {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 16px;
          margin-bottom: 35px;
        }

        .leaderboard-summary-card {
          background: #f5faf5;
          border: 1px solid #e3eee3;
          border-radius: 14px;
          padding: 20px;
        }

        .leaderboard-summary-card span {
          font-size: 25px;
        }

        .leaderboard-summary-card p {
          color: #718096;
          margin: 10px 0 5px;
        }

        .leaderboard-summary-card h2 {
          color: #176b3a;
          margin: 0;
        }

        .leaderboard-section-title {
          margin: 28px 0 18px;
        }

        .leaderboard-section-title h3 {
          margin: 0 0 6px;
        }

        .leaderboard-podium {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 16px;
          align-items: stretch;
        }

        .podium-card {
          background: #f8faf8;
          border: 1px solid #e5eee5;
          border-radius: 16px;
          padding: 24px 12px;
          text-align: center;
          min-width: 0;
        }

        .podium-rank-1 {
          background: #fff9e8;
          border-color: #efd78c;
        }

        .podium-medal {
          font-size: 36px;
          margin-bottom: 10px;
        }

        .podium-avatar {
          width: 62px;
          height: 62px;
          border-radius: 50%;
          background: #dff2e4;
          color: #176b3a;
          display: grid;
          place-items: center;
          font-size: 25px;
          font-weight: 700;
          margin: 0 auto 12px;
        }

        .podium-card h3 {
          font-size: 17px;
          overflow-wrap: anywhere;
          margin: 8px 0;
        }

        .podium-rank-label {
          display: inline-block;
          color: #64748b;
          font-size: 13px;
          margin-bottom: 12px;
        }

        .podium-card h2 {
          color: #176b3a;
          font-size: 23px;
          margin: 5px 0;
        }

        .podium-card p {
          color: #718096;
          font-size: 13px;
          margin: 8px 0 0;
        }

        .leaderboard-table-wrap {
          width: 100%;
          overflow-x: auto;
        }

        .leaderboard-table {
          width: 100%;
          border-collapse: collapse;
          min-width: 520px;
        }

        .leaderboard-table th,
        .leaderboard-table td {
          padding: 15px 12px;
          text-align: left;
          border-bottom: 1px solid #e8eee8;
        }

        .leaderboard-table th {
          color: #718096;
          background: #f7faf7;
          font-size: 13px;
        }

        .leaderboard-resident {
          display: flex;
          align-items: center;
          gap: 10px;
        }

        .leaderboard-small-avatar {
          width: 35px;
          height: 35px;
          border-radius: 50%;
          background: #e1f1e5;
          color: #176b3a;
          display: grid;
          place-items: center;
          font-weight: 700;
          flex-shrink: 0;
        }

        .leaderboard-points {
          color: #176b3a;
        }

        .leaderboard-note {
          color: #718096;
          font-size: 13px;
          margin-top: 20px;
          line-height: 1.6;
        }

        @media (max-width: 650px) {
          .leaderboard-summary {
            grid-template-columns: 1fr;
          }

          .leaderboard-podium {
            grid-template-columns: 1fr;
          }

          .leaderboard-header {
            align-items: flex-start;
          }
        }
      `}</style>
    </div>
  );
}

export default App;
