import { useState, useEffect, useRef } from "react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import {
  collection,
  addDoc,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp,
  doc,
  updateDoc,
  writeBatch
} from "firebase/firestore";

import { auth, db } from "./firebase";
import Auth from "./Auth";
import ResidentProfile from "./ResidentProfile";
import CollectorDashboard from "./CollectorDashboard";
import AdminDashboard from "./AdminDashboard";
import AIWasteEducation from "./AIWasteEducation";
import "./App.css";

function formatDate(timestamp) {
  if (!timestamp) return "Just now";

  const date = timestamp.toDate
    ? timestamp.toDate()
    : new Date(timestamp);

  if (Number.isNaN(date.getTime())) {
    return "Date unavailable";
  }

  return date.toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

function getScanDate(timestamp) {
  if (!timestamp) return null;

  const date = timestamp.toDate
    ? timestamp.toDate()
    : new Date(timestamp);

  return Number.isNaN(date.getTime()) ? null : date;
}

function ResidentNotifications({ currentUser }) {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (!currentUser?.uid) {
      setNotifications([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    const notificationsRef = collection(
      db,
      "users",
      currentUser.uid,
      "notifications"
    );

    const unsubscribe = onSnapshot(
      notificationsRef,
      (snapshot) => {
        const records = snapshot.docs.map((item) => ({
          id: item.id,
          ...item.data()
        }));

        records.sort((a, b) => {
          const dateA = a.createdAt?.toMillis?.() || 0;
          const dateB = b.createdAt?.toMillis?.() || 0;
          return dateB - dateA;
        });

        setNotifications(records);
        setLoading(false);
        setError("");
      },
      (err) => {
        console.error("Notification listener error:", err);
        setError(
          "Unable to load notifications. Please check your connection or Firestore rules."
        );
        setLoading(false);
      }
    );

    return unsubscribe;
  }, [currentUser?.uid]);

  const unreadCount = notifications.filter(
    (item) => item.read === false
  ).length;

  const markAsRead = async (notificationId) => {
    try {
      const notificationRef = doc(
        db,
        "users",
        currentUser.uid,
        "notifications",
        notificationId
      );

      await updateDoc(notificationRef, { read: true });
    } catch (err) {
      console.error("Mark notification read error:", err);
      setError("Unable to update notification. Please try again.");
    }
  };

  const markAllAsRead = async () => {
    const unreadNotifications = notifications.filter(
      (item) => item.read === false
    );

    if (unreadNotifications.length === 0) return;

    try {
      const batch = writeBatch(db);

      unreadNotifications.forEach((item) => {
        const notificationRef = doc(
          db,
          "users",
          currentUser.uid,
          "notifications",
          item.id
        );
        batch.update(notificationRef, { read: true });
      });

      await batch.commit();
    } catch (err) {
      console.error("Mark all notifications read error:", err);
      setError("Unable to mark notifications as read. Please try again.");
    }
  };

  return (
    <div className="notification-wrapper">
      <button
        type="button"
        className="notification-bell"
        onClick={() => setIsOpen((value) => !value)}
        aria-label={`Notifications, ${unreadCount} unread`}
        aria-expanded={isOpen}
      >
        🔔
        {unreadCount > 0 && (
          <span className="notification-count">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="notification-dropdown">
          <div className="notification-heading">
            <div>
              <h3>Notifications</h3>
              <small>{unreadCount} unread</small>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllAsRead}
                className="mark-all-btn"
              >
                Mark all read
              </button>
            )}
          </div>

          {error && (
            <p className="notification-error" role="alert">{error}</p>
          )}

          {loading ? (
            <div className="notification-empty">Loading notifications...</div>
          ) : notifications.length === 0 ? (
            <div className="notification-empty">
              <span>🌱</span>
              <h4>No notifications yet</h4>
              <p>Updates about your waste collections will appear here.</p>
            </div>
          ) : (
            <div className="notification-list">
              {notifications.map((item) => (
                <div
                  key={item.id}
                  className={item.read ? "notification-item" : "notification-item unread"}
                >
                  <div className="notification-item-icon">
                    {item.type === "collection_verified" ? "🚛" : "🔔"}
                  </div>

                  <div className="notification-item-content">
                    <strong>{item.title || "EcoScan Update"}</strong>
                    <p>{item.message || "You have a new notification."}</p>

                    {Number(item.points) > 0 && (
                      <small className="notification-points">
                        ⭐ +{item.points} Eco Points
                      </small>
                    )}

                    <small className="notification-date">
                      {formatDate(item.createdAt)}
                    </small>

                    {!item.read && (
                      <button
                        type="button"
                        className="mark-read-btn"
                        onClick={() => markAsRead(item.id)}
                      >
                        Mark as read
                      </button>
                    )}
                  </div>

                  {!item.read && <span className="notification-unread-dot" />}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function App() {
  const [active, setActive] = useState("Dashboard");
  const [currentUser, setCurrentUser] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);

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

  // Live camera states
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState("");

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const galleryInput = useRef(null);

  // History states
  const [scanHistory, setScanHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState("");

  // Leaderboard states
  const [leaderboard, setLeaderboard] = useState([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [leaderboardError, setLeaderboardError] = useState("");
  const [leaderboardRefresh, setLeaderboardRefresh] = useState(0);

  // Pickup Scheduling states
  const [pickupRequests, setPickupRequests] = useState([]);
  const [pickupLoading, setPickupLoading] = useState(false);
  const [pickupSubmitting, setPickupSubmitting] = useState(false);
  const [pickupError, setPickupError] = useState("");
  const [pickupNotice, setPickupNotice] = useState("");
  const [pickupRefresh, setPickupRefresh] = useState(0);

  const [pickupForm, setPickupForm] = useState({
    address: "",
    wasteType: "Mixed Waste",
    preferredDate: "",
    timeSlot: "Morning (8 AM - 12 PM)",
    notes: ""
  });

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

  // Stop live camera
  const stopLiveCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    setCameraOpen(false);
  };

  // Open live camera
  const openLiveCamera = async () => {
    setCameraError("");

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        "Camera is not supported here. Open EcoScan using localhost or HTTPS."
      );
      return;
    }

    try {
      stopLiveCamera();

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" }
        },
        audio: false
      });

      streamRef.current = stream;
      setCameraOpen(true);
    } catch (error) {
      console.error("Camera error:", error);

      if (
        error.name === "NotAllowedError" ||
        error.name === "PermissionDeniedError"
      ) {
        setCameraError(
          "Camera permission denied. Allow camera access in your browser settings."
        );
      } else if (error.name === "NotFoundError") {
        setCameraError("No camera was found on this device.");
      } else if (error.name === "NotReadableError") {
        setCameraError(
          "Camera is being used by another application. Close it and try again."
        );
      } else {
        setCameraError("Unable to open camera. Please try again.");
      }
    }
  };

  // Attach camera stream to video element
  useEffect(() => {
    if (!cameraOpen || !videoRef.current || !streamRef.current) return;

    videoRef.current.srcObject = streamRef.current;

    videoRef.current.play().catch((error) => {
      console.error("Camera preview error:", error);
      setCameraError("Unable to start camera preview.");
    });
  }, [cameraOpen]);

  // Capture image from live camera
  const captureCameraImage = () => {
    const video = videoRef.current;

    if (!video || !video.videoWidth || !video.videoHeight) {
      setCameraError("Camera is still starting. Please wait a moment.");
      return;
    }

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const context = canvas.getContext("2d");
    context.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setCameraError("Unable to capture image. Please try again.");
          return;
        }

        const file = new File(
          [blob],
          `ecoscan-${Date.now()}.jpg`,
          { type: "image/jpeg" }
        );

        handleImageSelect(file);
        stopLiveCamera();
        setCameraError("");
      },
      "image/jpeg",
      0.9
    );
  };

  // Stop camera when component is removed
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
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
          "https://eco-scan-clg.onrender.com/api/collector/pending",
          {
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
          "https://eco-scan-clg.onrender.com/api/admin/dashboard",
          {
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

  // Listen to Resident scan history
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

        setHistoryError(
          error.message || "Unable to load scan history."
        );

        setHistoryLoading(false);
      }
    );

    return unsubscribe;
  }, [currentUser?.uid, selectedRole, checkingRole]);

  // Fetch leaderboard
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
          "https://eco-scan-clg.onrender.com/api/leaderboard",
          {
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

  // Load resident pickup requests
  useEffect(() => {
    let cancelled = false;

    async function loadPickupRequests() {
      if (
        !currentUser ||
        selectedRole !== "resident" ||
        active !== "Pickup Scheduling"
      ) {
        return;
      }

      setPickupLoading(true);
      setPickupError("");

      try {
        const token = await currentUser.getIdToken();

        const response = await fetch(
          "https://eco-scan-clg.onrender.com/api/pickups/my",
          {
            headers: {
              Authorization: `Bearer ${token}`
            }
          }
        );

        const data = await response.json();

        if (!response.ok || !data.success) {
          throw new Error(
            data.message || "Unable to load pickup requests."
          );
        }

        if (!cancelled) {
          setPickupRequests(
            Array.isArray(data.requests) ? data.requests : []
          );
        }
      } catch (error) {
        if (!cancelled) {
          setPickupError(
            error.message || "Unable to load pickup requests."
          );
        }
      } finally {
        if (!cancelled) {
          setPickupLoading(false);
        }
      }
    }

    loadPickupRequests();

    return () => {
      cancelled = true;
    };
  }, [
    active,
    currentUser?.uid,
    selectedRole,
    pickupRefresh
  ]);

  // Revoke old preview URL
  useEffect(() => {
    return () => {
      if (preview) {
        URL.revokeObjectURL(preview);
      }
    };
  }, [preview]);

  // Verified scans and reward points
  const verifiedScans = scanHistory.filter(
    (scan) => scan.status === "verified"
  );

  const totalPoints = verifiedScans.reduce(
    (total, scan) => total + (Number(scan.points) || 0),
    0
  );

  // Monthly Eco Report
  const reportNow = new Date();

  const currentMonthStart = new Date(
    reportNow.getFullYear(),
    reportNow.getMonth(),
    1
  );

  const nextMonthStart = new Date(
    reportNow.getFullYear(),
    reportNow.getMonth() + 1,
    1
  );

  const previousMonthStart = new Date(
    reportNow.getFullYear(),
    reportNow.getMonth() - 1,
    1
  );

  const monthlyScans = scanHistory.filter((scan) => {
    const date = getScanDate(scan.createdAt);
    return date && date >= currentMonthStart && date < nextMonthStart;
  });

  const previousMonthScans = scanHistory.filter((scan) => {
    const date = getScanDate(scan.createdAt);
    return date && date >= previousMonthStart && date < currentMonthStart;
  });

  const monthlyVerified = monthlyScans.filter(
    (scan) => scan.status === "verified"
  );

  const monthlyPoints = monthlyVerified.reduce(
    (total, scan) => total + (Number(scan.points) || 0),
    0
  );

  const previousMonthVerified = previousMonthScans.filter(
    (scan) => scan.status === "verified"
  );

  const wasteCategories = [
    "Wet Waste",
    "Dry Waste",
    "Plastic",
    "Metal",
    "Paper",
    "Unclear"
  ];

  const categoryBreakdown = wasteCategories.map((category) => ({
    name: category,
    count: monthlyScans.filter(
      (scan) => scan.category === category
    ).length
  }));

  const maxCategoryCount = Math.max(
    1,
    ...categoryBreakdown.map((item) => item.count)
  );

  const reportMonthName = reportNow.toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric"
  });

  // Submit pickup request
  const handlePickupSubmit = async (e) => {
    e.preventDefault();

    setPickupSubmitting(true);
    setPickupError("");
    setPickupNotice("");

    try {
      const token = await currentUser.getIdToken();

      const response = await fetch(
        "https://eco-scan-clg.onrender.com/api/pickups",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify(pickupForm)
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || "Unable to submit pickup request."
        );
      }

      setPickupNotice("Pickup request submitted successfully!");

      setPickupForm({
        address: "",
        wasteType: "Mixed Waste",
        preferredDate: "",
        timeSlot: "Morning (8 AM - 12 PM)",
        notes: ""
      });

      setPickupRefresh((value) => value + 1);
    } catch (error) {
      setPickupError(
        error.message || "Unable to submit pickup request."
      );
    } finally {
      setPickupSubmitting(false);
    }
  };

  // Cancel pending pickup request
  const handleCancelPickup = async (requestId) => {
    setPickupError("");
    setPickupNotice("");

    try {
      const token = await currentUser.getIdToken();

      const response = await fetch(
        `https://eco-scan-clg.onrender.com/api/pickups/${requestId}/cancel`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || "Unable to cancel pickup request."
        );
      }

      setPickupNotice("Pickup request cancelled.");
      setPickupRefresh((value) => value + 1);
    } catch (error) {
      setPickupError(
        error.message || "Unable to cancel pickup request."
      );
    }
  };

  // Local date for date input
  const getTodayLocalDate = () => {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, "0");
    const day = String(today.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
  };

  // Logout
  const handleLogout = async () => {
    stopLiveCamera();

    try {
      await signOut(auth);

      setActive("Dashboard");
      setScanHistory([]);
      setLeaderboard([]);
      setPickupRequests([]);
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

  // Select image from camera or gallery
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

    setPreview((oldPreview) => {
      if (oldPreview) {
        URL.revokeObjectURL(oldPreview);
      }

      return URL.createObjectURL(file);
    });

    setSelectedImage(file);
    setScanResult(null);
    setScanError("");
    setScanSaveError("");
    setScanSaved(false);
  };

  // Remove selected image
  const handleRemoveImage = () => {
    if (preview) {
      URL.revokeObjectURL(preview);
    }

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
      setScanError(
        "Please capture or upload a waste image first."
      );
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
        "https://eco-scan-clg.onrender.com/api/classify-waste",
        {
          method: "POST",
          body: formData
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success || !data.result) {
        throw new Error(
          data.message || "Waste detection failed."
        );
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
    "AI Waste Education",
    "Pickup Scheduling",
    "My Collections",
    "Rewards",
    "Leaderboard",
    "Monthly Eco Report",
    "Profile"
  ];

  if (checkingAuth) {
    return (
      <div style={{ padding: 40 }}>
        Loading EcoScan...
      </div>
    );
  }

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

  if (selectedRole === "collector") {
    if (isCollector) {
      return <CollectorDashboard />;
    }

    return (
      <div style={accessStyle}>
        <div style={accessCardStyle}>
          <h2>Collector Access Denied</h2>
          <p>
            This account is not authorized for Collector access.
            Please contact the EcoScan administrator.
          </p>
          <button onClick={handleLogout} className="primary-btn">
            Back to Login
          </button>
        </div>
      </div>
    );
  }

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
      <div style={accessStyle}>
        <div style={accessCardStyle}>
          <h2>Admin Access Denied</h2>
          <p>
            This account is not authorized for EcoScan Admin access.
            Please contact the system administrator.
          </p>
          <button onClick={handleLogout} className="primary-btn">
            Back to Login
          </button>
        </div>
      </div>
    );
  }

  const topThree = leaderboard.slice(0, 3);

  return (
    <div className="app">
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
                    item === "AI Waste Education" ? "🌱" :
                      item === "Pickup Scheduling" ? "🚛" :
                        item === "My Collections" ? "♧" :
                          item === "Rewards" ? "★" :
                            item === "Leaderboard" ? "♛" :
                              item === "Monthly Eco Report" ? "📊" : "♙"}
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

      <main className="main">
        <header className="topbar">
          <div>
            <h2>{active}</h2>
            <p>Welcome to your EcoScan workspace.</p>
          </div>

          <div className="topbar-actions">
            <ResidentNotifications currentUser={currentUser} />

            <div className="user">
              <div className="avatar">
                {(currentUser.displayName || currentUser.email || "R")[0].toUpperCase()}
              </div>

              <div>
                <strong>
                  {currentUser.displayName || "Resident"}
                </strong>

                <small>{currentUser.email}</small>

                <button onClick={handleLogout}>
                  Logout
                </button>
              </div>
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
                  Manage your waste, track collections and contribute
                  towards a cleaner planet.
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
                    Scan or upload a waste image to identify its category using AI.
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

                {[
                  ["🥬 Wet Waste", "Organic"],
                  ["📄 Dry Waste", "Recyclable"],
                  ["🥤 Plastic", "Recyclable"],
                  ["🥫 Metal", "Recyclable"],
                  ["📦 Paper", "Recyclable"]
                ].map(([name, type]) => (
                  <div className="category" key={name}>
                    <span>{name}</span>
                    <b>{type}</b>
                  </div>
                ))}
              </div>
            </section>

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
                    Your waste scans and collection history will appear here
                    once you get started.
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

              {cameraOpen && (
                <div className="live-camera-container">
                  <video
                    ref={videoRef}
                    className="live-camera-preview"
                    autoPlay
                    playsInline
                    muted
                  />

                  <div className="live-camera-actions">
                    <button
                      type="button"
                      className="primary-btn"
                      onClick={captureCameraImage}
                    >
                      📸 Capture Photo
                    </button>

                    <button
                      type="button"
                      className="secondary-btn"
                      onClick={stopLiveCamera}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              <input
                ref={galleryInput}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  handleImageSelect(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />

              <div className="scanner-actions">
                <button
                  className="primary-btn"
                  type="button"
                  onClick={openLiveCamera}
                  disabled={cameraOpen || scanning}
                >
                  📷 Open Camera
                </button>

                <button
                  className="secondary-btn"
                  type="button"
                  onClick={() => galleryInput.current?.click()}
                  disabled={scanning}
                >
                  🖼 Upload Image
                </button>
              </div>

              {cameraError && (
                <p className="scanner-error" role="alert">
                  {cameraError}
                </p>
              )}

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
                disabled={!selectedImage || scanning || cameraOpen}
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

        {/* AI WASTE EDUCATION */}
        {active === "AI Waste Education" && (
          <AIWasteEducation currentUser={currentUser} />
        )}

        {/* PICKUP SCHEDULING */}
        {active === "Pickup Scheduling" && (
          <section className="panel page-panel pickup-page">
            <div className="pickup-heading">
              <div>
                <span className="tag">♻ RESIDENT SERVICES</span>
                <h2>Waste Pickup Scheduling</h2>
                <p>
                  Schedule a waste pickup from your home.
                  Admin will review your request and assign a Collector.
                </p>
              </div>
              <div className="pickup-heading-icon">🚛</div>
            </div>

            <div className="pickup-info-strip">
              <span>🌱</span>
              <p>
                Submit your pickup details. You can track the request
                and assigned Collector below.
              </p>
            </div>

            <div className="pickup-form-card">
              <h3>Schedule a New Pickup</h3>
              <p>Enter the details of your waste collection request.</p>

              <form onSubmit={handlePickupSubmit}>
                <div className="pickup-form-grid">
                  <div className="pickup-field pickup-full">
                    <label>Pickup Address *</label>
                    <input
                      type="text"
                      maxLength={300}
                      required
                      placeholder="Enter your complete pickup address"
                      value={pickupForm.address}
                      onChange={(e) =>
                        setPickupForm({
                          ...pickupForm,
                          address: e.target.value
                        })
                      }
                    />
                  </div>

                  <div className="pickup-field">
                    <label>Waste Type *</label>
                    <select
                      required
                      value={pickupForm.wasteType}
                      onChange={(e) =>
                        setPickupForm({
                          ...pickupForm,
                          wasteType: e.target.value
                        })
                      }
                    >
                      {[
                        "Wet Waste",
                        "Dry Waste",
                        "Plastic",
                        "Metal",
                        "Paper",
                        "Mixed Waste"
                      ].map((type) => (
                        <option key={type} value={type}>
                          {type}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="pickup-field">
                    <label>Preferred Date *</label>
                    <input
                      type="date"
                      required
                      min={getTodayLocalDate()}
                      value={pickupForm.preferredDate}
                      onChange={(e) =>
                        setPickupForm({
                          ...pickupForm,
                          preferredDate: e.target.value
                        })
                      }
                    />
                  </div>

                  <div className="pickup-field pickup-full">
                    <label>Preferred Time Slot *</label>
                    <select
                      required
                      value={pickupForm.timeSlot}
                      onChange={(e) =>
                        setPickupForm({
                          ...pickupForm,
                          timeSlot: e.target.value
                        })
                      }
                    >
                      <option>Morning (8 AM - 12 PM)</option>
                      <option>Afternoon (12 PM - 4 PM)</option>
                      <option>Evening (4 PM - 7 PM)</option>
                    </select>
                  </div>

                  <div className="pickup-field pickup-full">
                    <label>Additional Notes</label>
                    <textarea
                      maxLength={500}
                      rows={4}
                      placeholder="Any additional instructions (optional)"
                      value={pickupForm.notes}
                      onChange={(e) =>
                        setPickupForm({
                          ...pickupForm,
                          notes: e.target.value
                        })
                      }
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="primary-btn"
                  disabled={pickupSubmitting}
                >
                  {pickupSubmitting
                    ? "Submitting..."
                    : "🚛 Submit Pickup Request"}
                </button>
              </form>

              {pickupError && (
                <p className="pickup-error" role="alert">
                  {pickupError}
                </p>
              )}

              {pickupNotice && (
                <p className="pickup-success" role="status">
                  ✓ {pickupNotice}
                </p>
              )}
            </div>

            <div className="pickup-requests-section">
              <div className="pickup-requests-heading">
                <div>
                  <h3>My Pickup Requests</h3>
                  <p>Track your submitted requests and their status.</p>
                </div>

                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() =>
                    setPickupRefresh((value) => value + 1)
                  }
                  disabled={pickupLoading}
                >
                  ↻ Refresh
                </button>
              </div>

              {pickupLoading ? (
                <div className="empty-state">
                  <p>Loading pickup requests...</p>
                </div>
              ) : pickupRequests.length === 0 ? (
                <div className="empty-state">
                  <div>🚛</div>
                  <h3>No Pickup Requests Yet</h3>
                  <p>Your submitted pickup requests will appear here.</p>
                </div>
              ) : (
                <div className="pickup-request-list">
                  {pickupRequests.map((request) => (
                    <div
                      className="pickup-request-card"
                      key={request.id}
                    >
                      <div className="pickup-request-top">
                        <div>
                          <span className="pickup-request-type">
                            ♻ {request.wasteType}
                          </span>
                          <h3>{request.address}</h3>
                        </div>

                        <span
                          className={`pickup-status status-${request.status}`}
                        >
                          {request.status?.replace("_", " ") || "Pending"}
                        </span>
                      </div>

                      <div className="pickup-request-details">
                        <div>
                          <span>📅 Date</span>
                          <strong>{request.preferredDate || "Not set"}</strong>
                        </div>

                        <div>
                          <span>🕒 Time Slot</span>
                          <strong>{request.timeSlot || "Not set"}</strong>
                        </div>

                        <div>
                          <span>🚛 Assigned Collector</span>
                          <strong>
                            {request.collectorName || "Not assigned yet"}
                          </strong>
                        </div>
                      </div>

                      {request.notes && (
                        <p className="pickup-request-notes">
                          <strong>Notes:</strong> {request.notes}
                        </p>
                      )}

                      {request.status === "pending" && (
                        <button
                          type="button"
                          className="pickup-cancel-btn"
                          onClick={() => handleCancelPickup(request.id)}
                        >
                          Cancel Request
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* MY COLLECTIONS */}
        {active === "My Collections" && (
          <section className="panel page-panel collections-page">
            <div className="collection-page-heading">
              <div>
                <span className="collection-eyebrow">YOUR COLLECTION ACTIVITY</span>
                <h2>My Collections</h2>
                <p>Every collection confirmed by your EcoScan collector.</p>
              </div>
              <div className="collection-heading-icon">🚛</div>
            </div>

            <div className="collection-summary">
              <div className="collection-summary-icon">♻️</div>
              <div>
                <span>Verified collections</span>
                <strong>{verifiedScans.length}</strong>
              </div>
              <div className="collection-summary-note">
                <span>Reward points earned</span>
                <strong>⭐ {totalPoints}</strong>
              </div>
            </div>

            {historyLoading ? (
              <div className="empty-state">
                <p>Loading collections...</p>
              </div>
            ) : historyError ? (
              <div className="empty-state">
                <h3>Unable to Load Collections</h3>
                <p>{historyError}</p>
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
              <div className="collection-record-list">
                {verifiedScans.map((scan) => (
                  <div className="collection-record" key={scan.id}>
                    <div className="collection-record-symbol">
                      {scan.category === "Wet Waste" ? "🥬" :
                        scan.category === "Dry Waste" ? "📄" :
                          scan.category === "Plastic" ? "🥤" :
                            scan.category === "Metal" ? "🥫" :
                              scan.category === "Paper" ? "📦" : "♻️"}
                    </div>
                    <div className="collection-record-info">
                      <strong>{scan.category || "Waste collection"}</strong>
                      <span>{formatDate(scan.createdAt)}</span>
                    </div>
                    <div className="collection-record-right">
                      <span className="collection-verified">✓ Verified</span>
                      <strong>+{Number(scan.points) || 0} pts</strong>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* REWARDS */}
        {active === "Rewards" && (
          <section className="panel page-panel rewards-page">
            <div className="rewards-page-heading">
              <div>
                <span className="rewards-eyebrow">YOUR ECO IMPACT</span>
                <h2>My Rewards</h2>
                <p>Earn points every time a collector verifies your waste collection.</p>
              </div>
              <div className="rewards-heading-icon">🏆</div>
            </div>

            <div className="rewards-total-card">
              <div className="rewards-total-content">
                <span className="rewards-total-label">TOTAL VERIFIED REWARD POINTS</span>
                <strong>{totalPoints.toLocaleString("en-IN")}</strong>
                <span className="rewards-total-caption">
                  From {verifiedScans.length} verified {verifiedScans.length === 1 ? "collection" : "collections"}
                </span>
              </div>
              <div className="rewards-total-star">⭐</div>
              <div className="rewards-card-decoration rewards-card-decoration-one" />
              <div className="rewards-card-decoration rewards-card-decoration-two" />
            </div>

            <div className="rewards-info-strip">
              <span>🌱</span>
              <p>Points are added only after a collector verifies a collection. Pending scans do not earn points yet.</p>
            </div>

            <div className="rewards-history-heading">
              <div>
                <h3>Points History</h3>
                <p>Your reward points from verified collections</p>
              </div>
              <span>{verifiedScans.length} RECORDS</span>
            </div>

            {historyLoading ? (
              <div className="empty-state">
                <p>Loading rewards...</p>
              </div>
            ) : historyError ? (
              <div className="empty-state">
                <h3>Unable to Load Rewards</h3>
                <p>{historyError}</p>
              </div>
            ) : verifiedScans.length === 0 ? (
              <div className="empty-state">
                <div>⭐</div>
                <h3>No Rewards Yet</h3>
                <p>
                  Earn reward points through verified waste collection activities.
                </p>
              </div>
            ) : (
              <div className="rewards-history-list">
                {verifiedScans.map((scan) => (
                  <div className="rewards-history-item" key={scan.id}>
                    <div className="rewards-history-icon">🌿</div>
                    <div className="rewards-history-info">
                      <strong>{scan.category || "Waste collection"}</strong>
                      <span>{formatDate(scan.createdAt)}</span>
                    </div>
                    <div className="rewards-history-points">
                      +{Number(scan.points) || 0}
                      <small>POINTS</small>
                    </div>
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
                onClick={() =>
                  setLeaderboardRefresh((value) => value + 1)
                }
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
                  onClick={() =>
                    setLeaderboardRefresh((value) => value + 1)
                  }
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
                          total +
                          (Number(resident.verifiedCollections) || 0),
                        0
                      )}
                    </h2>
                  </div>
                </div>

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

                          <td>{resident.verifiedCollections}</td>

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
                  Points are counted only after a Collector verifies a waste
                  collection. Pending scans do not contribute to rankings.
                </p>
              </>
            )}
          </section>
        )}

        {/* MONTHLY ECO REPORT */}
        {active === "Monthly Eco Report" && (
          <section className="panel page-panel monthly-report">
            <div className="monthly-report-heading">
              <div>
                <span className="tag">♻ YOUR MONTHLY IMPACT</span>
                <h2>Monthly Eco Report</h2>
                <p>{reportMonthName}</p>
              </div>
              <div className="monthly-report-icon">📊</div>
            </div>

            {historyLoading ? (
              <div className="empty-state">
                <p>Preparing your monthly report...</p>
              </div>
            ) : historyError ? (
              <div className="empty-state">
                <h3>Unable to Load Report</h3>
                <p>{historyError}</p>
              </div>
            ) : (
              <>
                <div className="monthly-report-stats">
                  <div className="monthly-report-card">
                    <span>🔍</span>
                    <p>Scans This Month</p>
                    <h2>{monthlyScans.length}</h2>
                    <small>All submitted AI scans</small>
                  </div>

                  <div className="monthly-report-card">
                    <span>🚛</span>
                    <p>Verified Collections</p>
                    <h2>{monthlyVerified.length}</h2>
                    <small>Confirmed by a Collector</small>
                  </div>

                  <div className="monthly-report-card">
                    <span>⭐</span>
                    <p>Points Earned</p>
                    <h2>{monthlyPoints}</h2>
                    <small>From verified collections only</small>
                  </div>
                </div>

                <div className="monthly-report-comparison">
                  <h3>Compared with Previous Month</h3>
                  <div className="monthly-comparison-grid">
                    <div>
                      <span>This month</span>
                      <strong>{monthlyScans.length} scans</strong>
                    </div>
                    <div>
                      <span>Previous month</span>
                      <strong>{previousMonthScans.length} scans</strong>
                    </div>
                    <div>
                      <span>Verified last month</span>
                      <strong>{previousMonthVerified.length}</strong>
                    </div>
                  </div>
                </div>

                <div className="monthly-report-breakdown">
                  <div className="panel-heading">
                    <div>
                      <h3>Waste Category Breakdown</h3>
                      <p>Based on scans submitted this month</p>
                    </div>
                  </div>

                  {monthlyScans.length === 0 ? (
                    <div className="empty-state">
                      <div>🌱</div>
                      <h3>No Scans This Month</h3>
                      <p>Your category breakdown will appear after your first scan.</p>
                    </div>
                  ) : (
                    <div className="monthly-category-list">
                      {categoryBreakdown.map((item) => (
                        <div className="monthly-category-row" key={item.name}>
                          <div className="monthly-category-label">
                            <strong>{item.name}</strong>
                            <span>{item.count}</span>
                          </div>
                          <div className="monthly-progress-track">
                            <div
                              className="monthly-progress-fill"
                              style={{
                                width: `${(item.count / maxCategoryCount) * 100}%`
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="monthly-report-note">
                  <strong>🌍 Your contribution matters</strong>
                  <p>
                    AI scans are counted when submitted. Reward points and
                    verified collection totals are counted only after a
                    Collector confirms the collection.
                  </p>
                </div>
              </>
            )}
          </section>
        )}

        {/* PROFILE */}
        {active === "Profile" && (
          <ResidentProfile currentUser={currentUser} />
        )}

        <footer>
          © 2026 EcoScan | AI-Powered Smart Waste Management
        </footer>
      </main>

      <style>{`
        .live-camera-container {
          width: 100%;
          max-width: 620px;
          margin: 20px auto;
          padding: 14px;
          border: 1px solid #dce9df;
          border-radius: 16px;
          background: #f7faf7;
        }

        .live-camera-preview {
          display: block;
          width: 100%;
          max-height: 430px;
          object-fit: contain;
          background: #111;
          border-radius: 12px;
        }

        .live-camera-actions {
          display: flex;
          justify-content: center;
          flex-wrap: wrap;
          gap: 12px;
          margin-top: 14px;
        }

        .monthly-report-heading {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
          margin-bottom: 24px;
        }

        .monthly-report-heading h2 {
          margin: 12px 0 5px;
        }

        .monthly-report-heading p {
          color: #718096;
          margin: 0;
        }

        .monthly-report-icon {
          width: 64px;
          height: 64px;
          border-radius: 18px;
          display: grid;
          place-items: center;
          background: #e8f5eb;
          font-size: 32px;
          flex-shrink: 0;
        }

        .monthly-report-stats {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 16px;
          margin: 24px 0;
        }

        .monthly-report-card {
          padding: 20px;
          border: 1px solid #e3eee3;
          border-radius: 14px;
          background: #f8fbf8;
        }

        .monthly-report-card > span {
          font-size: 25px;
        }

        .monthly-report-card p {
          color: #718096;
          margin: 10px 0 5px;
        }

        .monthly-report-card h2 {
          color: #176b3a;
          margin: 0 0 5px;
        }

        .monthly-report-card small {
          color: #718096;
        }

        .monthly-report-comparison,
        .monthly-report-breakdown,
        .monthly-report-note {
          margin-top: 24px;
          padding: 20px;
          border: 1px solid #e5eee5;
          border-radius: 14px;
          background: #fff;
        }

        .monthly-report-comparison h3 {
          margin: 0 0 16px;
        }

        .monthly-comparison-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 14px;
        }

        .monthly-comparison-grid div {
          display: flex;
          flex-direction: column;
          gap: 7px;
        }

        .monthly-comparison-grid span {
          color: #718096;
          font-size: 13px;
        }

        .monthly-comparison-grid strong {
          color: #176b3a;
          font-size: 17px;
        }

        .monthly-category-list {
          display: grid;
          gap: 17px;
        }

        .monthly-category-label {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 7px;
        }

        .monthly-category-label span {
          color: #64748b;
          font-weight: 600;
        }

        .monthly-progress-track {
          height: 9px;
          width: 100%;
          overflow: hidden;
          border-radius: 20px;
          background: #e8efe9;
        }

        .monthly-progress-fill {
          height: 100%;
          border-radius: inherit;
          background: #23834a;
          transition: width 0.25s ease;
        }

        .monthly-report-note {
          background: #f3faf4;
          border-color: #dcecdf;
        }

        .monthly-report-note strong {
          color: #176b3a;
        }

        .monthly-report-note p {
          color: #64748b;
          line-height: 1.6;
          margin: 8px 0 0;
        }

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

        .topbar-actions {
          display: flex;
          align-items: center;
          gap: 22px;
          position: relative;
        }

        .notification-wrapper {
          position: relative;
        }

        .notification-bell {
          position: relative;
          width: 44px;
          height: 44px;
          border: 1px solid #dce9df;
          border-radius: 50%;
          background: #ffffff;
          font-size: 20px;
          cursor: pointer;
        }

        .notification-bell:hover {
          background: #eef8f0;
        }

        .notification-count {
          position: absolute;
          top: -5px;
          right: -5px;
          min-width: 19px;
          height: 19px;
          padding: 0 4px;
          border-radius: 20px;
          background: #e53935;
          color: white;
          font-size: 11px;
          font-weight: 700;
          display: grid;
          place-items: center;
        }

        .notification-dropdown {
          position: absolute;
          top: 55px;
          right: 0;
          width: 350px;
          max-width: calc(100vw - 30px);
          background: white;
          border: 1px solid #e2ebe3;
          border-radius: 15px;
          box-shadow: 0 12px 35px rgba(0, 0, 0, 0.13);
          z-index: 1000;
          overflow: hidden;
        }

        .notification-heading {
          padding: 17px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          border-bottom: 1px solid #edf1ed;
        }

        .notification-heading h3 {
          margin: 0 0 4px;
        }

        .notification-heading small,
        .notification-date {
          color: #718096;
          font-size: 12px;
        }

        .mark-all-btn,
        .mark-read-btn {
          border: none;
          background: transparent;
          color: #176b3a;
          cursor: pointer;
          font-size: 12px;
          font-weight: 700;
        }

        .notification-list {
          max-height: 380px;
          overflow-y: auto;
        }

        .notification-item {
          position: relative;
          display: flex;
          gap: 12px;
          padding: 15px;
          border-bottom: 1px solid #edf1ed;
        }

        .notification-item.unread {
          background: #f1faf3;
        }

        .notification-item-icon {
          width: 38px;
          height: 38px;
          flex-shrink: 0;
          display: grid;
          place-items: center;
          border-radius: 50%;
          background: #e5f4e8;
          font-size: 19px;
        }

        .notification-item-content {
          min-width: 0;
          flex: 1;
        }

        .notification-item-content strong {
          color: #1b3524;
          font-size: 14px;
        }

        .notification-item-content p {
          margin: 5px 0;
          color: #64748b;
          font-size: 13px;
          line-height: 1.5;
        }

        .notification-points {
          display: block;
          color: #176b3a;
          font-weight: 700;
          margin-bottom: 5px;
        }

        .notification-date {
          display: block;
        }

        .mark-read-btn {
          display: block;
          padding: 7px 0 0;
        }

        .notification-unread-dot {
          width: 8px;
          height: 8px;
          flex-shrink: 0;
          border-radius: 50%;
          background: #23834a;
          margin-top: 5px;
        }

        .notification-empty {
          padding: 30px 18px;
          text-align: center;
          color: #718096;
          font-size: 13px;
        }

        .notification-empty span {
          font-size: 30px;
        }

        .notification-empty h4 {
          color: #1b3524;
          margin: 10px 0 5px;
        }

        .notification-error {
          padding: 10px 15px;
          color: #c62828;
          font-size: 12px;
        }

        /* PICKUP SCHEDULING STYLES */
        .pickup-heading {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 16px;
          margin-bottom: 22px;
        }

        .pickup-heading h2 {
          margin: 12px 0 6px;
        }

        .pickup-heading p,
        .pickup-form-card > p,
        .pickup-requests-heading p {
          color: #718096;
          line-height: 1.6;
        }

        .pickup-heading-icon {
          width: 65px;
          height: 65px;
          flex-shrink: 0;
          display: grid;
          place-items: center;
          border-radius: 18px;
          background: #e8f5eb;
          font-size: 32px;
        }

        .pickup-info-strip {
          display: flex;
          gap: 12px;
          align-items: center;
          padding: 15px;
          margin-bottom: 24px;
          border-radius: 12px;
          background: #f0f8f1;
          color: #176b3a;
        }

        .pickup-info-strip p {
          margin: 0;
          line-height: 1.5;
        }

        .pickup-form-card {
          padding: 22px;
          border: 1px solid #e3eee3;
          border-radius: 15px;
          background: #fff;
        }

        .pickup-form-card h3 {
          margin: 0 0 5px;
        }

        .pickup-form-card > p {
          margin: 0 0 20px;
        }

        .pickup-form-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 17px;
          margin-bottom: 20px;
        }

        .pickup-field {
          display: flex;
          flex-direction: column;
          gap: 8px;
          min-width: 0;
        }

        .pickup-field label {
          font-size: 13px;
          font-weight: 700;
          color: #334b39;
        }

        .pickup-field input,
        .pickup-field select,
        .pickup-field textarea {
          width: 100%;
          box-sizing: border-box;
          padding: 12px 13px;
          border: 1px solid #dce8de;
          border-radius: 9px;
          outline: none;
          font: inherit;
          color: #263b2d;
          background: #fff;
        }

        .pickup-field input:focus,
        .pickup-field select:focus,
        .pickup-field textarea:focus {
          border-color: #23834a;
          box-shadow: 0 0 0 3px rgba(35, 131, 74, 0.1);
        }

        .pickup-field textarea {
          resize: vertical;
        }

        .pickup-full {
          grid-column: 1 / -1;
        }

        .pickup-error {
          color: #c62828;
          margin-top: 14px;
        }

        .pickup-success {
          color: #176b3a;
          margin-top: 14px;
          font-weight: 700;
        }

        .pickup-requests-section {
          margin-top: 32px;
        }

        .pickup-requests-heading {
          display: flex;
          justify-content: space-between;
          align-items: center;
          flex-wrap: wrap;
          gap: 12px;
          margin-bottom: 18px;
        }

        .pickup-requests-heading h3 {
          margin: 0 0 5px;
        }

        .pickup-requests-heading p {
          margin: 0;
        }

        .pickup-request-list {
          display: grid;
          gap: 15px;
        }

        .pickup-request-card {
          padding: 19px;
          border: 1px solid #e3eee3;
          border-radius: 14px;
          background: #fff;
        }

        .pickup-request-top {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 12px;
          flex-wrap: wrap;
        }

        .pickup-request-type {
          color: #23834a;
          font-size: 12px;
          font-weight: 700;
        }

        .pickup-request-top h3 {
          margin: 7px 0;
          font-size: 16px;
          overflow-wrap: anywhere;
        }

        .pickup-status {
          display: inline-block;
          padding: 7px 11px;
          border-radius: 20px;
          background: #fff4dc;
          color: #946200;
          font-size: 12px;
          font-weight: 700;
          text-transform: capitalize;
        }

        .status-assigned {
          background: #e8f1ff;
          color: #245ca6;
        }

        .status-in_progress {
          background: #f0eaff;
          color: #6842a6;
        }

        .status-completed {
          background: #e5f5e9;
          color: #176b3a;
        }

        .status-cancelled {
          background: #f1f1f1;
          color: #666;
        }

        .pickup-request-details {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 14px;
          padding: 16px 0;
          margin-top: 10px;
          border-top: 1px solid #edf1ed;
          border-bottom: 1px solid #edf1ed;
        }

        .pickup-request-details div {
          display: flex;
          flex-direction: column;
          gap: 6px;
          min-width: 0;
        }

        .pickup-request-details span {
          color: #718096;
          font-size: 12px;
        }

        .pickup-request-details strong {
          color: #263b2d;
          font-size: 13px;
          overflow-wrap: anywhere;
        }

        .pickup-request-notes {
          color: #64748b;
          font-size: 13px;
          line-height: 1.5;
        }

        .pickup-cancel-btn {
          border: 1px solid #efcaca;
          border-radius: 8px;
          padding: 9px 13px;
          background: #fff5f5;
          color: #b42318;
          cursor: pointer;
          font-weight: 700;
        }

        .pickup-cancel-btn:hover {
          background: #ffe9e9;
        }

        @media (max-width: 650px) {
          .topbar-actions {
            gap: 10px;
          }

          .notification-dropdown {
            right: -65px;
          }

          .leaderboard-summary {
            grid-template-columns: 1fr;
          }

          .leaderboard-podium {
            grid-template-columns: 1fr;
          }

          .leaderboard-header {
            align-items: flex-start;
          }

          .monthly-report-stats,
          .monthly-comparison-grid {
            grid-template-columns: 1fr;
          }

          .pickup-form-grid,
          .pickup-request-details {
            grid-template-columns: 1fr;
          }

          .pickup-heading {
            align-items: flex-start;
          }
        }
      `}</style>
    </div>
  );
}

const accessStyle = {
  minHeight: "100vh",
  display: "grid",
  placeItems: "center",
  padding: 25,
  fontFamily: "Arial"
};

const accessCardStyle = {
  background: "white",
  padding: 30,
  borderRadius: 15,
  maxWidth: 400,
  textAlign: "center"
};

export default App;