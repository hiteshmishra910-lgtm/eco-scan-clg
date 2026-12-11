
const express = require("express");
const cors = require("cors");
const multer = require("multer");
require("dotenv").config();

const {
  initializeApp,
  cert,
  getApps
} = require("firebase-admin/app");

const {
  getFirestore,
  FieldValue
} = require("firebase-admin/firestore");

const { getAuth } = require("firebase-admin/auth");

const serviceAccount = require("./serviceAccountKey.json");

// ----------------------------------
// FIREBASE ADMIN
// ----------------------------------

if (getApps().length === 0) {
  initializeApp({
    credential: cert(serviceAccount)
  });
}

const adminDb = getFirestore();
const app = express();

app.use(cors({
  origin: "http://localhost:5173"
}));

app.use(express.json());

// ----------------------------------
// IMAGE UPLOAD
// ----------------------------------

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024
  },
  fileFilter: (req, file, cb) => {
    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp"
    ];

    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Only JPG, PNG and WEBP images are allowed."));
    }
  }
});

// ----------------------------------
// HELPERS
// ----------------------------------

function getCollectorUIDs() {
  return (
    process.env.COLLECTOR_UIDS ||
    process.env.COLLECTOR_UID ||
    ""
  )
    .split(",")
    .map(uid => uid.trim())
    .filter(Boolean);
}

function timestampToMillis(timestamp) {
  return timestamp &&
    typeof timestamp.toMillis === "function"
    ? timestamp.toMillis()
    : 0;
}

function formatTimestamp(timestamp) {
  return timestamp &&
    typeof timestamp.toDate === "function"
    ? timestamp.toDate().toISOString()
    : null;
}

async function getResidentDetails(uid) {
  const doc = await adminDb
    .collection("users")
    .doc(uid)
    .get();

  if (!doc.exists) {
    return {
      residentName: "Resident",
      address: "Address not available"
    };
  }

  const data = doc.data();

  return {
    residentName:
      data.name ||
      data.fullName ||
      data.displayName ||
      "Resident",

    address:
      data.address ||
      [
        data.houseNo || data.houseNumber,
        data.area,
        data.city,
        data.pincode || data.pinCode
      ]
        .filter(Boolean)
        .join(", ") ||
      "Address not available"
  };
}

// ----------------------------------
// AUTHENTICATION
// ----------------------------------

async function verifyCollector(req, res, next) {
  try {
    const header = req.headers.authorization || "";

    if (!header.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        message: "Authentication token required."
      });
    }

    const decoded = await getAuth().verifyIdToken(
      header.split(" ")[1]
    );

    if (!getCollectorUIDs().includes(decoded.uid)) {
      return res.status(403).json({
        success: false,
        message: "Unauthorized Collector."
      });
    }

    req.collectorUid = decoded.uid;
    next();

  } catch (error) {
    console.error("Collector auth:", error.message);

    res.status(401).json({
      success: false,
      message: "Authentication failed. Please login again."
    });
  }
}

async function verifyAdmin(req, res, next) {
  try {
    const header = req.headers.authorization || "";

    if (!header.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        message: "Authentication token required."
      });
    }

    const decoded = await getAuth().verifyIdToken(
      header.split(" ")[1]
    );

    if (
      !process.env.ADMIN_UID ||
      decoded.uid !== process.env.ADMIN_UID.trim()
    ) {
      return res.status(403).json({
        success: false,
        message: "Unauthorized Admin."
      });
    }

    req.adminUid = decoded.uid;
    next();

  } catch (error) {
    console.error("Admin auth:", error.message);

    res.status(401).json({
      success: false,
      message: "Admin authentication failed."
    });
  }
}

// ----------------------------------
// BASIC ROUTES
// ----------------------------------

app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "Welcome to EcoScan API"
  });
});

app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    project: "EcoScan",
    backend: "Connected",
    firebaseAdmin: "Initialized",
    status: "Healthy"
  });
});

app.get("/api/firebase-admin-health", (req, res) => {
  res.json({
    success: true,
    message: "Firebase Admin SDK initialized successfully.",
    projectId: getApps()[0].options.projectId
  });
});

// ----------------------------------
// AI WASTE CLASSIFICATION
// ----------------------------------

app.post(
  "/api/classify-waste",
  upload.single("image"),
  async (req, res) => {
    const started = Date.now();

    try {
      if (!req.file) {
        return res.status(400).json({
          success: false,
          message: "Please upload a waste image."
        });
      }

      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({
          success: false,
          message: "Gemini API key is not configured."
        });
      }

      const { GoogleGenAI } = await import("@google/genai");

      const ai = new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY
      });

      const prompt = `
Analyze this image for household waste classification.

Choose exactly one category:
Wet Waste, Dry Waste, Plastic, Metal, Paper, Unclear.

Rules:
- Classify only visible waste.
- If no identifiable waste is visible, choose Unclear.
- Do not identify people, phones or other objects as waste.
- If multiple waste types are visible, choose the most prominent.
- Do not guess.

Return only JSON:
{
  "category": "Plastic",
  "description": "Short explanation"
}`;

      const models = [
        "gemini-3.8-flash",
        "gemini-3.5-flash-lite"
      ];

      let response = null;
      let lastError = null;
      let successfulModel = "";

      for (const model of models) {
        try {
          console.log("Trying waste classification model:", model);

          response = await ai.models.generateContent({
            model,
            contents: [
              {
                inlineData: {
                  mimeType: req.file.mimetype,
                  data: req.file.buffer.toString("base64")
                }
              },
              prompt
            ],
            config: {
              responseMimeType: "application/json",
              temperature: 0.1
            }
          });

          successfulModel = model;
          break;

        } catch (error) {
          lastError = error;

          const errorText = [
            error.message,
            error.status,
            error.code
          ].join(" ").toLowerCase();

          const temporaryError =
            errorText.includes("503") ||
            errorText.includes("429") ||
            errorText.includes("unavailable") ||
            errorText.includes("overloaded") ||
            errorText.includes("high demand");

          console.error(
            `Model ${model} failed:`,
            error.message
          );

          if (!temporaryError) {
            throw error;
          }

          console.log("Temporary model issue. Trying fallback...");
        }
      }

      if (!response) {
        throw lastError || new Error("All AI models are unavailable.");
      }

      if (!response.text) {
        throw new Error("AI returned an empty response.");
      }

      const result = JSON.parse(response.text);

      const allowed = [
        "Wet Waste",
        "Dry Waste",
        "Plastic",
        "Metal",
        "Paper",
        "Unclear"
      ];

      if (!allowed.includes(result.category)) {
        throw new Error("Invalid AI category.");
      }

      console.log("Waste classification successful:", successfulModel);

      return res.json({
        success: true,
        result: {
          category: result.category,
          description: result.description || "Waste image analyzed."
        },
        performance: {
          totalTimeMs: Date.now() - started,
          model: successfulModel
        }
      });

    } catch (error) {
      console.error("Classification error:", error.message);

      const errorText = String(error.message || "").toLowerCase();

      const unavailable =
        errorText.includes("503") ||
        errorText.includes("429") ||
        errorText.includes("unavailable") ||
        errorText.includes("high demand") ||
        errorText.includes("overloaded");

      return res.status(unavailable ? 503 : 500).json({
        success: false,
        message: unavailable
          ? "AI service is temporarily busy. Please try again shortly."
          : "Waste classification failed. Please try again."
      });
    }
  }
);

// ----------------------------------
// AI WASTE EDUCATION - ECOAI CHATBOT
// ----------------------------------

app.post("/api/ai-education", async (req, res) => {
  try {
    // Firebase authentication
    const header = req.headers.authorization || "";

    if (!header.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        message: "Please login to use EcoAI."
      });
    }

    await getAuth().verifyIdToken(header.split(" ")[1]);

    // Validate question
    const question = String(req.body.question || "").trim();

    if (!question) {
      return res.status(400).json({
        success: false,
        message: "Please enter a question."
      });
    }

    if (question.length > 1000) {
      return res.status(400).json({
        success: false,
        message: "Question is too long. Maximum 1000 characters."
      });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({
        success: false,
        message: "AI service is not configured."
      });
    }

    const { GoogleGenAI } = await import("@google/genai");

    const ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY
    });

    const prompt = `
You are EcoAI, the educational assistant of EcoScan.

Help users learn about:
- Wet and dry waste segregation
- Plastic, metal and paper recycling
- Composting
- Household waste management
- Environmental protection
- Sustainable daily habits

Instructions:
- Use simple, student-friendly English.
- Give practical and safe environmental advice.
- Keep answers clear and concise.
- Use bullet points when useful.
- If a question is unrelated to waste management or
  the environment, politely redirect the user.

User question: ${question}
`;

    // Primary and fallback models
    const models = [
      "gemini-3.8-flash",
      "gemini-3.5-flash-lite"
    ];

    let answer = "";
    let successfulModel = "";
    let lastError = null;

    for (const model of models) {
      try {
        console.log("EcoAI trying model:", model);

        const response = await ai.models.generateContent({
          model,
          contents: prompt
        });

        if (!response.text || !response.text.trim()) {
          throw new Error("Empty AI response.");
        }

        answer = response.text.trim();
        successfulModel = model;
        break;

      } catch (error) {
        lastError = error;

        const errorText = [
          error.message,
          error.status,
          error.code
        ].join(" ").toLowerCase();

        const temporaryError =
          errorText.includes("503") ||
          errorText.includes("429") ||
          errorText.includes("unavailable") ||
          errorText.includes("overloaded") ||
          errorText.includes("high demand") ||
          errorText.includes("404") ||
          errorText.includes("not found");

        console.error(
          `EcoAI model ${model} failed:`,
          error.message
        );

        if (!temporaryError) {
          throw error;
        }

        console.log("Trying EcoAI fallback model...");
      }
    }

    if (!answer) {
      console.error(
        "All EcoAI models failed:",
        lastError?.message
      );

      return res.status(503).json({
        success: false,
        message: "EcoAI is temporarily busy. Please try again shortly."
      });
    }

    console.log("EcoAI response successful:", successfulModel);

    return res.json({
      success: true,
      answer,
      model: successfulModel
    });

  } catch (error) {
    console.error("AI Education error:", error.message);

    const errorCode = String(error.code || "");
    const authError = errorCode.startsWith("auth/");

    return res.status(authError ? 401 : 500).json({
      success: false,
      message: authError
        ? "Session expired. Please login again."
        : "EcoAI encountered an error. Please try again."
    });
  }
});

// ----------------------------------
// COLLECTOR: PENDING REQUESTS
// ----------------------------------

app.get(
  "/api/collector/pending",
  verifyCollector,
  async (req, res) => {
    try {
      const snapshot = await adminDb
        .collectionGroup("scans")
        .get();

      const pending = snapshot.docs.filter(
        doc => doc.data().status === "pending_verification"
      );

      const requests = await Promise.all(
        pending.map(async doc => {
          const parent = doc.ref.parent.parent;

          if (!parent || parent.parent.id !== "users") {
            return null;
          }

          const uid = parent.id;
          const scan = doc.data();
          const resident = await getResidentDetails(uid);

          return {
            id: doc.id,
            residentUid: uid,
            residentName: resident.residentName,
            address: resident.address,
            category: scan.category || "Unclear",
            description: scan.description || "",
            createdAt: formatTimestamp(scan.createdAt)
          };
        })
      );

      const validRequests = requests.filter(Boolean);

      validRequests.sort(
        (a, b) =>
          new Date(b.createdAt || 0) -
          new Date(a.createdAt || 0)
      );

      res.json({
        success: true,
        requests: validRequests
      });

    } catch (error) {
      console.error("Pending requests:", error.message);

      res.status(500).json({
        success: false,
        message: "Could not load pending requests."
      });
    }
  }
);

// ----------------------------------
// COLLECTOR: HISTORY
// ----------------------------------

app.get(
  "/api/collector/history",
  verifyCollector,
  async (req, res) => {
    try {
      const snapshot = await adminDb
        .collectionGroup("scans")
        .get();

      const verified = snapshot.docs.filter(
        doc => doc.data().status === "verified"
      );

      const collections = await Promise.all(
        verified.map(async doc => {
          const parent = doc.ref.parent.parent;

          if (!parent || parent.parent.id !== "users") {
            return null;
          }

          const scan = doc.data();
          const resident = await getResidentDetails(parent.id);

          return {
            id: doc.id,
            residentUid: parent.id,
            residentName: resident.residentName,
            category: scan.category || "Unclear",
            verifiedAt: formatTimestamp(scan.verifiedAt),
            points: Number(scan.points || 0)
          };
        })
      );

      const validCollections = collections.filter(Boolean);

      validCollections.sort(
        (a, b) =>
          new Date(b.verifiedAt || 0) -
          new Date(a.verifiedAt || 0)
      );

      res.json({
        success: true,
        collections: validCollections
      });

    } catch (error) {
      console.error("Collection history:", error.message);

      res.status(500).json({
        success: false,
        message: "Could not load collection history."
      });
    }
  }
);

// ----------------------------------
// COLLECTOR: VERIFY COLLECTION
// ----------------------------------

app.post(
  "/api/collector/verify",
  verifyCollector,
  async (req, res) => {
    try {
      const { residentUid, scanId } = req.body;

      if (
        typeof residentUid !== "string" ||
        typeof scanId !== "string" ||
        !residentUid.trim() ||
        !scanId.trim()
      ) {
        return res.status(400).json({
          success: false,
          message: "Resident UID and scan ID are required."
        });
      }

      const scanRef = adminDb
        .collection("users")
        .doc(residentUid)
        .collection("scans")
        .doc(scanId);

      const points = 50;

      const notificationRef = adminDb
        .collection("users")
        .doc(residentUid)
        .collection("notifications")
        .doc();

      const result = await adminDb.runTransaction(
        async transaction => {
          const scanDoc = await transaction.get(scanRef);

          if (!scanDoc.exists) {
            throw new Error("SCAN_NOT_FOUND");
          }

          if (scanDoc.data().status !== "pending_verification") {
            throw new Error("ALREADY_VERIFIED");
          }

          const scanData = scanDoc.data();

          transaction.update(scanRef, {
            status: "verified",
            points,
            verifiedAt: FieldValue.serverTimestamp(),
            verifiedBy: req.collectorUid
          });

          transaction.set(notificationRef, {
            title: "Collection Verified!",
            message: `Your ${scanData.category || "waste"} collection has been verified. ${points} Eco Points awarded!`,
            type: "collection_verified",
            points,
            scanId,
            read: false,
            createdAt: FieldValue.serverTimestamp()
          });

          return { points };
        }
      );

      res.json({
        success: true,
        message: "Collection verified successfully.",
        pointsAwarded: result.points
      });

    } catch (error) {
      console.error("Verification error:", error.message);

      if (error.message === "SCAN_NOT_FOUND") {
        return res.status(404).json({
          success: false,
          message: "Scan request not found."
        });
      }

      if (error.message === "ALREADY_VERIFIED") {
        return res.status(409).json({
          success: false,
          message: "This collection has already been verified."
        });
      }

      res.status(500).json({
        success: false,
        message: "Could not verify collection."
      });
    }
  }
);

// ----------------------------------
// LEADERBOARD DEBUG
// ----------------------------------

app.get("/api/leaderboard-debug", async (req, res) => {
  try {
    const snapshot = await adminDb
      .collectionGroup("scans")
      .get();

    const verified = snapshot.docs.filter(
      doc => doc.data().status === "verified"
    );

    const validPaths = verified.filter(doc => {
      const parent = doc.ref.parent.parent;
      return parent && parent.parent.id === "users";
    });

    res.json({
      success: true,
      totalScans: snapshot.size,
      verifiedScans: verified.length,
      validResidentScans: validPaths.length,
      firebaseProject: getApps()[0].options.projectId
    });

  } catch (error) {
    console.error("Leaderboard debug:", error.message);

    res.status(500).json({
      success: false,
      message: "Could not inspect leaderboard data."
    });
  }
});

// ----------------------------------
// LEADERBOARD
// ----------------------------------

app.get("/api/leaderboard", async (req, res) => {
  try {
    const header = req.headers.authorization || "";

    if (!header.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        message: "Authentication token required."
      });
    }

    const decoded = await getAuth().verifyIdToken(
      header.split(" ")[1]
    );

    console.log("Leaderboard requested by authenticated user.");

    const snapshot = await adminDb
      .collectionGroup("scans")
      .get();

    const collectorUIDs = getCollectorUIDs();
    const adminUID = (process.env.ADMIN_UID || "").trim();

    const residentMap = new Map();

    let verifiedCount = 0;
    let validPathCount = 0;
    let excludedAdminCount = 0;
    let excludedCollectorCount = 0;
    let invalidPathCount = 0;

    for (const doc of snapshot.docs) {
      const scan = doc.data();

      if (scan.status !== "verified") {
        continue;
      }

      verifiedCount++;

      const residentRef = doc.ref.parent.parent;

      if (
        !residentRef ||
        !residentRef.parent ||
        residentRef.parent.id !== "users"
      ) {
        invalidPathCount++;
        console.log("INVALID SCAN PATH:", doc.ref.path);
        continue;
      }

      validPathCount++;

      const uid = residentRef.id;

      const isAdmin = uid === adminUID;
      const isCollector = collectorUIDs.includes(uid);

      console.log("LEADERBOARD SCAN CHECK:", {
        scanPath: doc.ref.path,
        isAdmin,
        isCollector,
        hasPoints: Number(scan.points) > 0
      });

      if (isAdmin) {
        excludedAdminCount++;
        continue;
      }

      if (isCollector) {
        excludedCollectorCount++;
        continue;
      }

      if (!residentMap.has(uid)) {
        residentMap.set(uid, {
          totalPoints: 0,
          verifiedCollections: 0
        });
      }

      const stats = residentMap.get(uid);
      const points = Number(scan.points);

      if (Number.isFinite(points) && points > 0) {
        stats.totalPoints += points;
      }

      stats.verifiedCollections += 1;
    }

    console.log("LEADERBOARD DEBUG:", {
      totalScans: snapshot.size,
      verifiedScans: verifiedCount,
      validResidentScans: validPathCount,
      excludedAdminScans: excludedAdminCount,
      excludedCollectorScans: excludedCollectorCount,
      invalidPathScans: invalidPathCount,
      residentMapCount: residentMap.size,
      adminCollectorSame:
        adminUID !== "" && collectorUIDs.includes(adminUID)
    });

    const residents = await Promise.all(
      Array.from(residentMap.entries()).map(
        async ([uid, stats]) => {
          const userDoc = await adminDb
            .collection("users")
            .doc(uid)
            .get();

          const data = userDoc.exists
            ? userDoc.data()
            : {};

          const role = String(
            data.role || "resident"
          ).toLowerCase();

          if (
            role === "admin" ||
            role === "collector"
          ) {
            return null;
          }

          return {
            residentName:
              data.name ||
              data.fullName ||
              data.displayName ||
              "Resident",
            totalPoints: stats.totalPoints,
            verifiedCollections: stats.verifiedCollections
          };
        }
      )
    );

    const leaderboard = residents
      .filter(Boolean)
      .sort((a, b) => {
        if (b.totalPoints !== a.totalPoints) {
          return b.totalPoints - a.totalPoints;
        }

        if (b.verifiedCollections !== a.verifiedCollections) {
          return b.verifiedCollections - a.verifiedCollections;
        }

        return a.residentName.localeCompare(b.residentName);
      })
      .map((resident, index) => ({
        rank: index + 1,
        ...resident
      }));

    console.log("Verified resident count:", residentMap.size);
    console.log("FINAL LEADERBOARD COUNT:", leaderboard.length);
    console.log("FINAL LEADERBOARD DATA:", leaderboard);

    return res.json({
      success: true,
      leaderboard,
      totalParticipants: leaderboard.length,
      requestedBy: decoded.uid
    });

  } catch (error) {
    console.error("Leaderboard error:", error.message);

    const authError = String(error.code || "").startsWith("auth/");

    res.status(authError ? 401 : 500).json({
      success: false,
      message: authError
        ? "Session expired. Please login again."
        : "Could not load leaderboard."
    });
  }
});

// ----------------------------------
// ADMIN DASHBOARD
// ----------------------------------

app.get(
  "/api/admin/dashboard",
  verifyAdmin,
  async (req, res) => {
    try {
      const usersSnapshot = await adminDb
        .collection("users")
        .get();

      const scansSnapshot = await adminDb
        .collectionGroup("scans")
        .get();

      const collectorUIDs = getCollectorUIDs();
      const adminUID = (process.env.ADMIN_UID || "").trim();

      const residents = usersSnapshot.docs.filter(doc => {
        const role = String(
          doc.data().role || "resident"
        ).toLowerCase();

        return (
          doc.id !== adminUID &&
          !collectorUIDs.includes(doc.id) &&
          role !== "admin" &&
          role !== "collector"
        );
      });

      const pending = scansSnapshot.docs.filter(
        doc => doc.data().status === "pending_verification"
      );

      const verified = scansSnapshot.docs.filter(
        doc => doc.data().status === "verified"
      );

      const categoryCounts = {
        "Wet Waste": 0,
        "Dry Waste": 0,
        "Plastic": 0,
        "Metal": 0,
        "Paper": 0,
        "Unclear": 0
      };

      scansSnapshot.docs.forEach(doc => {
        const category = doc.data().category;

        if (Object.prototype.hasOwnProperty.call(categoryCounts, category)) {
          categoryCounts[category]++;
        }
      });

      const recentCollections = await Promise.all(
        [...verified]
          .sort(
            (a, b) =>
              timestampToMillis(b.data().verifiedAt) -
              timestampToMillis(a.data().verifiedAt)
          )
          .slice(0, 5)
          .map(async doc => {
            const parent = doc.ref.parent.parent;

            if (!parent || parent.parent.id !== "users") {
              return null;
            }

            const resident = await getResidentDetails(parent.id);
            const scan = doc.data();

            return {
              id: doc.id,
              residentName: resident.residentName,
              category: scan.category || "Unclear",
              points: Number(scan.points || 0),
              verifiedAt: formatTimestamp(scan.verifiedAt)
            };
          })
      );

      return res.json({
        success: true,
        dashboard: {
          totalResidents: residents.length,
          totalCollectors: collectorUIDs.length,
          totalRequests: scansSnapshot.size,
          pendingRequests: pending.length,
          verifiedCollections: verified.length,
          totalPointsAwarded: verified.reduce(
            (sum, doc) =>
              sum + (Number(doc.data().points) || 0),
            0
          ),
          categoryCounts,
          recentCollections: recentCollections.filter(Boolean)
        }
      });

    } catch (error) {
      console.error("Admin dashboard:", error.message);

      res.status(500).json({
        success: false,
        message: "Could not load Admin Dashboard."
      });
    }
  }
);

// ----------------------------------
// ERROR HANDLER
// ----------------------------------

app.use((error, req, res, next) => {
  if (multer.MulterError && error instanceof multer.MulterError) {
    return res.status(400).json({
      success: false,
      message: "Image is too large. Maximum size is 10 MB."
    });
  }

  if (error) {
    return res.status(400).json({
      success: false,
      message: error.message || "Something went wrong."
    });
  }

  next();
});

// ----------------------------------
// START SERVER
// ----------------------------------

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`EcoScan Backend running on port ${PORT}`);
});
