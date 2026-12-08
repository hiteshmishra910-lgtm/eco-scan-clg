
import { useEffect, useState } from "react";
import {
  doc,
  getDoc,
  setDoc,
  serverTimestamp
} from "firebase/firestore";
import { updateProfile } from "firebase/auth";
import { QRCodeSVG } from "qrcode.react";
import { db } from "./firebase";
import "./ResidentProfile.css";

function ResidentProfile({ currentUser }) {
  const [formData, setFormData] = useState({
    name: "",
    phone: "",
    houseNo: "",
    area: "",
    city: "",
    pincode: ""
  });

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState("");

  useEffect(() => {
    const loadProfile = async () => {
      try {
        const userRef = doc(db, "users", currentUser.uid);
        const userSnap = await getDoc(userRef);

        if (userSnap.exists()) {
          const data = userSnap.data();

          setFormData({
            name: data.name || currentUser.displayName || "",
            phone: data.phone || "",
            houseNo: data.houseNo || "",
            area: data.area || "",
            city: data.city || "",
            pincode: data.pincode || ""
          });
        } else {
          setFormData(prev => ({
            ...prev,
            name: currentUser.displayName || ""
          }));
        }
      } catch (error) {
        console.error("Profile loading error:", error);
        setMessage("Unable to load profile: " + error.message);
        setMessageType("error");
      } finally {
        setLoading(false);
      }
    };

    if (currentUser?.uid) {
      loadProfile();
    }
  }, [currentUser]);

  const handleChange = (e) => {
    const { name, value } = e.target;

    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const handleSave = async (e) => {
    e.preventDefault();

    if (!currentUser?.uid) {
      setMessage("Please login again.");
      setMessageType("error");
      return;
    }

    setSaving(true);
    setMessage("");

    try {
      const userRef = doc(db, "users", currentUser.uid);

      const updatedData = {
        name: formData.name.trim(),
        email: currentUser.email || "",
        role: "resident",
        phone: formData.phone.trim(),
        houseNo: formData.houseNo.trim(),
        area: formData.area.trim(),
        city: formData.city.trim(),
        pincode: formData.pincode.trim(),
        updatedAt: serverTimestamp()
      };

      await setDoc(userRef, updatedData, { merge: true });

      if (formData.name.trim() !== (currentUser.displayName || "")) {
        await updateProfile(currentUser, {
          displayName: formData.name.trim()
        });
      }

      setMessage("Profile updated successfully!");
      setMessageType("success");

    } catch (error) {
      console.error("Profile save error:", error);
      setMessage("Save failed: " + error.code + " - " + error.message);
      setMessageType("error");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="profile-loading">Loading profile...</div>;
  }

  return (
    <section className="resident-profile">

      <div className="edit-profile-banner">
        <div>
          <span>♻ ECOSCAN RESIDENT</span>
          <h1>My Profile</h1>
          <p>Keep your personal information up to date.</p>
        </div>
        <div className="edit-profile-icon">🌿</div>
      </div>

      {/* Resident QR Code */}
      <div
        style={{
          background: "#ffffff",
          borderRadius: "18px",
          padding: "25px",
          margin: "22px 0",
          boxShadow: "0 4px 18px rgba(0,0,0,0.07)",
          textAlign: "center"
        }}
      >
        <h2 style={{ color: "#176b45", marginBottom: "8px" }}>
          My Resident QR Code
        </h2>

        <p style={{ color: "#666", marginBottom: "20px" }}>
          Show this QR code to the EcoScan Collector for resident identification.
        </p>

        <div
          style={{
            display: "inline-block",
            padding: "16px",
            background: "#ffffff",
            border: "1px solid #e5e5e5",
            borderRadius: "12px"
          }}
        >
          <QRCodeSVG
            value={currentUser.uid}
            size={190}
            level="H"
            includeMargin={true}
          />
        </div>

        <p style={{ marginTop: "18px", fontWeight: "600", color: "#176b45" }}>
          {formData.name || currentUser.displayName || "Resident"}
        </p>

        <p
          style={{
            color: "#777",
            fontSize: "12px",
            overflowWrap: "anywhere"
          }}
        >
          Resident ID: {currentUser.uid}
        </p>

        <p style={{ color: "#888", fontSize: "12px", marginTop: "12px" }}>
          Keep your QR code accessible during waste collection.
        </p>
      </div>

      <form className="edit-profile-card" onSubmit={handleSave}>

        <div className="edit-profile-heading">
          <div>
            <h2>Personal Details</h2>
            <p>Update your resident information below.</p>
          </div>
          <span className="profile-edit-icon">👤</span>
        </div>

        <div className="profile-form-grid">

          <div className="profile-field">
            <label>Full Name</label>
            <input
              name="name"
              value={formData.name}
              onChange={handleChange}
              placeholder="Enter your full name"
              required
            />
          </div>

          <div className="profile-field">
            <label>Email Address</label>
            <input
              value={currentUser.email || ""}
              readOnly
              className="readonly-input"
            />
          </div>

          <div className="profile-field">
            <label>Phone Number</label>
            <input
              name="phone"
              type="tel"
              value={formData.phone}
              onChange={handleChange}
              placeholder="Enter phone number"
              maxLength={15}
            />
          </div>

        </div>

        <div className="profile-form-divider"></div>

        <div className="edit-profile-heading">
          <div>
            <h2>Address Details</h2>
            <p>Enter your residential address.</p>
          </div>
          <span className="profile-edit-icon">📍</span>
        </div>

        <div className="profile-form-grid">

          <div className="profile-field">
            <label>House / Flat Number</label>
            <input
              name="houseNo"
              value={formData.houseNo}
              onChange={handleChange}
              placeholder="House or flat number"
            />
          </div>

          <div className="profile-field">
            <label>Area / Locality</label>
            <input
              name="area"
              value={formData.area}
              onChange={handleChange}
              placeholder="Enter area or locality"
            />
          </div>

          <div className="profile-field">
            <label>City</label>
            <input
              name="city"
              value={formData.city}
              onChange={handleChange}
              placeholder="Enter city"
            />
          </div>

          <div className="profile-field">
            <label>PIN Code</label>
            <input
              name="pincode"
              value={formData.pincode}
              onChange={handleChange}
              placeholder="Enter PIN code"
              maxLength={6}
              inputMode="numeric"
            />
          </div>

        </div>

        {message && (
          <p
            className="profile-save-message"
            role="status"
            style={{
              color: messageType === "error" ? "#c62828" : "#087b49",
              background: messageType === "error" ? "#ffebee" : "#eaf8ef"
            }}
          >
            {message}
          </p>
        )}

        <div className="profile-save-area">
          <button type="submit" disabled={saving}>
            {saving ? "Saving..." : "Save Changes →"}
          </button>
        </div>

      </form>
    </section>
  );
}

export default ResidentProfile;
