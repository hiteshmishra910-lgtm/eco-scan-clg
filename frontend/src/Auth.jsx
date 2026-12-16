
import { useState } from "react";
import { auth, db } from "./firebase";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile
} from "firebase/auth";
import {
  doc,
  setDoc,
  serverTimestamp
} from "firebase/firestore";

function Auth({ onLogin }) {
  const [isSignup, setIsSignup] = useState(true);
  const [selectedRole, setSelectedRole] = useState("resident");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

const API = "https://eco-scan-clg.onrender.com";


  const roles = [
    {
      id: "resident",
      title: "Resident",
      icon: "🏠",
      desc: "Manage your waste"
    },
    {
      id: "collector",
      title: "Collector",
      icon: "🚛",
      desc: "Verify collections"
    },
    {
      id: "admin",
      title: "Admin",
      icon: "🛡️",
      desc: "Manage EcoScan"
    }
  ];

  const handleSubmit = async (e) => {
    e.preventDefault();

    setError("");
    setLoading(true);

    let authenticatedUser = null;

    try {
      if (isSignup) {
        // Only Residents can create public accounts
        if (selectedRole !== "resident") {
          throw new Error(
            "Only Resident accounts can sign up here."
          );
        }

        const userCredential =
          await createUserWithEmailAndPassword(
            auth,
            email.trim(),
            password
          );

        authenticatedUser = userCredential.user;

        await updateProfile(authenticatedUser, {
          displayName: name.trim()
        });

        await setDoc(
          doc(db, "users", authenticatedUser.uid),
          {
            name: name.trim(),
            email: email.trim(),
            role: "resident",
            createdAt: serverTimestamp()
          }
        );

        onLogin(authenticatedUser, "resident");
        return;
      }

      // Login with Firebase
      const userCredential =
        await signInWithEmailAndPassword(
          auth,
          email.trim(),
          password
        );

      authenticatedUser = userCredential.user;

      // Get Firebase ID token
      const token = await authenticatedUser.getIdToken(true);

      // Verify selected role through backend
      let endpoint = "";

      if (selectedRole === "collector") {
        endpoint = `${API}/api/collector/pending`;
      } else if (selectedRole === "admin") {
        endpoint = `${API}/api/admin/dashboard`;
      }

      if (endpoint) {
        const response = await fetch(endpoint, {
          method: "GET",
          headers: {
            Authorization: `Bearer ${token}`
          }
        });

        const result = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(
            result.message ||
            `This account is not authorized as ${selectedRole}.`
          );
        }
      }

      // Successful login
      onLogin(authenticatedUser, selectedRole);

    } catch (err) {
      console.error("Authentication error:", err);

      setError(
        err.message || "Login failed. Please try again."
      );

      // Sign out only if login was rejected
      if (authenticatedUser && auth.currentUser) {
        try {
          const { signOut } = await import("firebase/auth");
          await signOut(auth);
        } catch (signOutError) {
          console.error("Sign out error:", signOutError);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={styles.page}>
      <div style={styles.card}>

        <div style={styles.logo}>♻</div>

        <h1 style={styles.heading}>EcoScan</h1>

        <p style={styles.subtitle}>
          Smart Waste Management Platform
        </p>

        <h2 style={styles.title}>
          {isSignup ? "Create Your Account" : "Welcome Back"}
        </h2>

        <p style={styles.description}>
          {isSignup
            ? "Join us in building a cleaner and greener future."
            : "Select your role and sign in to continue."}
        </p>

        <form onSubmit={handleSubmit}>

          <label style={styles.label}>
            Select Your Role
          </label>

          <div style={styles.roles}>
            {roles.map((role) => {
              const selected = selectedRole === role.id;

              return (
                <button
                  key={role.id}
                  type="button"
                  onClick={() => {
                    setSelectedRole(role.id);
                    setError("");
                  }}
                  style={{
                    ...styles.roleCard,
                    borderColor: selected
                      ? "#16834a"
                      : "#e5e7eb",
                    background: selected
                      ? "#effaf3"
                      : "#ffffff"
                  }}
                >
                  <span style={styles.roleIcon}>
                    {role.icon}
                  </span>

                  <strong style={styles.roleTitle}>
                    {role.title}
                  </strong>

                  <small style={styles.roleDescription}>
                    {role.desc}
                  </small>

                  {selected && (
                    <span style={styles.check}>✓</span>
                  )}
                </button>
              );
            })}
          </div>

          {isSignup && selectedRole !== "resident" && (
            <p style={styles.info}>
              Collector and Admin accounts must be
              authorized by the EcoScan administrator.
            </p>
          )}

          {isSignup && (
            <input
              required
              placeholder="Full Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              style={styles.input}
            />
          )}

          <input
            required
            type="email"
            placeholder="Email Address"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            style={styles.input}
          />

          <input
            required
            type="password"
            minLength={6}
            placeholder="Password (minimum 6 characters)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            style={styles.input}
          />

          {error && (
            <div style={styles.error}>
              {error}
            </div>
          )}

          <button
            disabled={loading}
            type="submit"
            style={{
              ...styles.submit,
              opacity: loading ? 0.7 : 1,
              cursor: loading ? "not-allowed" : "pointer"
            }}
          >
            {loading
              ? "Please wait..."
              : isSignup
                ? "Create Resident Account"
                : `Login as ${
                    roles.find(
                      (r) => r.id === selectedRole
                    )?.title
                  }`}
          </button>

        </form>

        <p style={styles.switchText}>
          {isSignup
            ? "Already have an account?"
            : "New to EcoScan?"}

          <button
            type="button"
            onClick={() => {
              setIsSignup(!isSignup);
              setSelectedRole("resident");
              setError("");
            }}
            style={styles.switchButton}
          >
            {isSignup ? "Login" : "Sign Up"}
          </button>
        </p>

        <p style={styles.footer}>
          © 2026 EcoScan | Making Earth Greener 🌱
        </p>

      </div>
    </div>
  );
}

const styles = {
  page: {
    minHeight: "100vh",
    display: "grid",
    placeItems: "center",
    padding: "24px",
    boxSizing: "border-box",
    background: "linear-gradient(135deg, #eaf8ee, #f5fbf6)",
    fontFamily: "Arial, sans-serif"
  },

  card: {
    background: "#fff",
    padding: "35px",
    borderRadius: "22px",
    width: "min(100%, 440px)",
    boxSizing: "border-box",
    boxShadow: "0 15px 45px rgba(0,0,0,0.08)"
  },

  logo: {
    fontSize: "38px",
    textAlign: "center"
  },

  heading: {
    textAlign: "center",
    color: "#16834a",
    margin: "8px 0 4px"
  },

  subtitle: {
    textAlign: "center",
    color: "#7b8790",
    fontSize: "13px",
    marginBottom: "28px"
  },

  title: {
    color: "#202b25",
    marginBottom: "6px"
  },

  description: {
    color: "#7b8790",
    fontSize: "14px",
    marginBottom: "22px"
  },

  label: {
    display: "block",
    fontWeight: "bold",
    fontSize: "14px",
    marginBottom: "10px"
  },

  roles: {
    display: "grid",
    gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
    gap: "8px",
    marginBottom: "18px"
  },

  roleCard: {
    position: "relative",
    minWidth: 0,
    padding: "13px 5px",
    border: "1.5px solid",
    borderRadius: "12px",
    cursor: "pointer",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "6px",
    color: "#25352b"
  },

  roleIcon: {
    fontSize: "25px"
  },

  roleTitle: {
    fontSize: "13px"
  },

  roleDescription: {
    fontSize: "10px",
    color: "#7b8790",
    textAlign: "center"
  },

  check: {
    color: "#16834a",
    fontWeight: "bold"
  },

  info: {
    color: "#856404",
    background: "#fff8df",
    padding: "10px",
    borderRadius: "8px",
    fontSize: "12px"
  },

  input: {
    display: "block",
    width: "100%",
    padding: "14px",
    marginTop: "14px",
    border: "1px solid #e0e5e1",
    borderRadius: "9px",
    boxSizing: "border-box",
    outlineColor: "#16834a",
    fontSize: "14px"
  },

  error: {
    color: "#c62828",
    background: "#fff0f0",
    padding: "11px",
    borderRadius: "8px",
    fontSize: "13px",
    marginTop: "14px",
    overflowWrap: "anywhere"
  },

  submit: {
    display: "block",
    width: "100%",
    padding: "14px",
    marginTop: "20px",
    border: "none",
    borderRadius: "9px",
    background: "#16834a",
    color: "#fff",
    fontWeight: "bold",
    fontSize: "15px",
    cursor: "pointer"
  },

  switchText: {
    textAlign: "center",
    marginTop: "20px",
    fontSize: "13px",
    color: "#68746d"
  },

  switchButton: {
    border: "none",
    background: "none",
    color: "#16834a",
    fontWeight: "bold",
    cursor: "pointer",
    marginLeft: "5px"
  },

  footer: {
    textAlign: "center",
    fontSize: "11px",
    color: "#9aa49e",
    marginTop: "25px"
  }
};

export default Auth;
