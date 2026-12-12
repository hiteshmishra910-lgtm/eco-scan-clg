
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

const serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON
  ? JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON)
  : require("./serviceAccountKey.json");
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

const allowedOrigins = [
  "http://localhost:5173",
  "https://eco-scan-clgg.vercel.app"
];

app.use(cors({
  origin: function (origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }

    return callback(new Error("Origin not allowed by CORS"));
  },
  methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  credentials: false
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

    return res.status(401).json({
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

    return res.status(401).json({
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
    const header = req.headers.authorization || "";

    if (!header.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        message: "Please login to use EcoAI."
      });
    }

    await getAuth().verifyIdToken(header.split(" ")[1]);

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

      return res.json({
        success: true,
        requests: validRequests
      });

    } catch (error) {
      console.error("Pending requests:", error.message);

      return res.status(500).json({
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

      return res.json({
        success: true,
        collections: validCollections
      });

    } catch (error) {
      console.error("Collection history:", error.message);

      return res.status(500).json({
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

      return res.json({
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

      return res.status(500).json({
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

    return res.json({
      success: true,
      totalScans: snapshot.size,
      verifiedScans: verified.length,
      validResidentScans: validPaths.length,
      firebaseProject: getApps()[0].options.projectId
    });

  } catch (error) {
    console.error("Leaderboard debug:", error.message);

    return res.status(500).json({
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

    return res.status(authError ? 401 : 500).json({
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

      return res.status(500).json({
        success: false,
        message: "Could not load Admin Dashboard."
      });
    }
  }
);

/* ----------------------------------
   WASTE PICKUP SCHEDULING
---------------------------------- */

// ----------------------------------
// VERIFY AUTHENTICATED RESIDENT
// ----------------------------------

async function verifyResident(req, res, next) {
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

    const userDoc = await adminDb
      .collection("users")
      .doc(decoded.uid)
      .get();

    const role = String(
      userDoc.data()?.role || "resident"
    ).toLowerCase();

    if (
      role !== "resident" ||
      getCollectorUIDs().includes(decoded.uid) ||
      decoded.uid === (process.env.ADMIN_UID || "").trim()
    ) {
      return res.status(403).json({
        success: false,
        message: "Only residents can perform this action."
      });
    }

    req.residentUid = decoded.uid;
    return next();

  } catch (error) {
    console.error("Resident auth:", error.message);

    return res.status(401).json({
      success: false,
      message: "Authentication failed."
    });
  }
}

// ----------------------------------
// FORMAT PICKUP DOCUMENT
// ----------------------------------

function formatPickup(doc) {
  const data = doc.data();

  return {
    id: doc.id,
    ...data,
    createdAt: formatTimestamp(data.createdAt),
    updatedAt: formatTimestamp(data.updatedAt),
    assignedAt: formatTimestamp(data.assignedAt),
    completedAt: formatTimestamp(data.completedAt)
  };
}

// ----------------------------------
// 1. RESIDENT: CREATE PICKUP REQUEST
// ----------------------------------

app.post(
  "/api/pickups",
  verifyResident,
  async (req, res) => {
    try {
      const {
        address,
        wasteType,
        preferredDate,
        timeSlot,
        notes
      } = req.body;

      if (
        typeof address !== "string" ||
        !address.trim() ||
        address.trim().length > 300
      ) {
        return res.status(400).json({
          success: false,
          message: "Please enter a valid pickup address."
        });
      }

      const allowedWasteTypes = [
        "Wet Waste",
        "Dry Waste",
        "Plastic",
        "Metal",
        "Paper",
        "Mixed Waste"
      ];

      if (!allowedWasteTypes.includes(wasteType)) {
        return res.status(400).json({
          success: false,
          message: "Please select a valid waste category."
        });
      }

      // DATE VALIDATION

      if (
        typeof preferredDate !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(preferredDate)
      ) {
        return res.status(400).json({
          success: false,
          message: "Please select a valid pickup date."
        });
      }

      const [year, month, day] = preferredDate
        .split("-")
        .map(Number);

      const date = new Date(
        Date.UTC(year, month - 1, day)
      );

      const isValidDate =
        date.getUTCFullYear() === year &&
        date.getUTCMonth() === month - 1 &&
        date.getUTCDate() === day;

      const todayIST = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
      }).format(new Date());

      if (!isValidDate || preferredDate < todayIST) {
        return res.status(400).json({
          success: false,
          message: "Pickup date cannot be in the past."
        });
      }

      const allowedSlots = [
        "Morning (8 AM - 12 PM)",
        "Afternoon (12 PM - 4 PM)",
        "Evening (4 PM - 7 PM)"
      ];

      if (!allowedSlots.includes(timeSlot)) {
        return res.status(400).json({
          success: false,
          message: "Please select a valid time slot."
        });
      }

      const cleanNotes = String(notes || "").trim();

      if (cleanNotes.length > 500) {
        return res.status(400).json({
          success: false,
          message: "Notes cannot exceed 500 characters."
        });
      }

      const resident = await getResidentDetails(req.residentUid);

      const pickupRef = adminDb
        .collection("pickupRequests")
        .doc();

      await pickupRef.set({
        residentUid: req.residentUid,
        residentName: resident.residentName,
        address: address.trim(),
        wasteType,
        preferredDate,
        timeSlot,
        notes: cleanNotes,
        status: "pending",
        collectorUid: null,
        collectorName: null,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      });

      return res.status(201).json({
        success: true,
        message: "Pickup request created successfully.",
        requestId: pickupRef.id
      });

    } catch (error) {
      console.error("Create pickup:", error.message);

      return res.status(500).json({
        success: false,
        message: "Could not create pickup request."
      });
    }
  }
);

// ----------------------------------
// 2. RESIDENT: VIEW OWN PICKUP REQUESTS
// ----------------------------------

app.get(
  "/api/pickups/my",
  verifyResident,
  async (req, res) => {
    try {
      const snapshot = await adminDb
        .collection("pickupRequests")
        .where("residentUid", "==", req.residentUid)
        .get();

      const requests = snapshot.docs
        .map(formatPickup)
        .sort((a, b) =>
          String(b.createdAt || "").localeCompare(
            String(a.createdAt || "")
          )
        );

      return res.json({
        success: true,
        requests
      });

    } catch (error) {
      console.error("Resident pickups:", error.message);

      return res.status(500).json({
        success: false,
        message: "Could not load your pickup requests."
      });
    }
  }
);

// ----------------------------------
// 3. RESIDENT: CANCEL OWN PENDING REQUEST
// ----------------------------------

app.patch(
  "/api/pickups/:id/cancel",
  verifyResident,
  async (req, res) => {
    try {
      const pickupRef = adminDb
        .collection("pickupRequests")
        .doc(req.params.id);

      await adminDb.runTransaction(async transaction => {
        const snapshot = await transaction.get(pickupRef);

        if (!snapshot.exists) {
          throw new Error("PICKUP_NOT_FOUND");
        }

        const data = snapshot.data();

        if (data.residentUid !== req.residentUid) {
          throw new Error("NOT_OWNER");
        }

        if (data.status !== "pending") {
          throw new Error("CANNOT_CANCEL");
        }

        transaction.update(pickupRef, {
          status: "cancelled",
          updatedAt: FieldValue.serverTimestamp()
        });
      });

      return res.json({
        success: true,
        message: "Pickup request cancelled."
      });

    } catch (error) {
      const messages = {
        PICKUP_NOT_FOUND: [404, "Pickup request not found."],
        NOT_OWNER: [403, "You cannot cancel this request."],
        CANNOT_CANCEL: [409, "Only pending requests can be cancelled."]
      };

      const result = messages[error.message];

      return res.status(result?.[0] || 500).json({
        success: false,
        message: result?.[1] || "Could not cancel pickup request."
      });
    }
  }
);

// ----------------------------------
// 4. ADMIN: VIEW ALL PICKUP REQUESTS
// ----------------------------------

app.get(
  "/api/admin/pickups",
  verifyAdmin,
  async (req, res) => {
    try {
      const snapshot = await adminDb
        .collection("pickupRequests")
        .get();

      const requests = snapshot.docs
        .map(formatPickup)
        .sort((a, b) =>
          String(b.createdAt || "").localeCompare(
            String(a.createdAt || "")
          )
        );

      return res.json({
        success: true,
        requests
      });

    } catch (error) {
      console.error("Admin pickups:", error.message);

      return res.status(500).json({
        success: false,
        message: "Could not load pickup requests."
      });
    }
  }
);

// ----------------------------------
// 5. ADMIN: GET AVAILABLE COLLECTORS
// ----------------------------------

app.get(
  "/api/admin/collectors",
  verifyAdmin,
  async (req, res) => {
    try {
      const collectors = await Promise.all(
        getCollectorUIDs().map(async uid => {
          try {
            const [userDoc, authUser] = await Promise.all([
              adminDb.collection("users").doc(uid).get(),
              getAuth().getUser(uid)
            ]);

            const data = userDoc.exists ? userDoc.data() : {};

            return {
              uid,
              name:
                data.name ||
                data.fullName ||
                data.displayName ||
                authUser.displayName ||
                "Collector",
              email: authUser.email || ""
            };

          } catch (error) {
            console.error("Collector lookup:", error.message);
            return null;
          }
        })
      );

      return res.json({
        success: true,
        collectors: collectors.filter(Boolean)
      });

    } catch (error) {
      console.error("Load collectors:", error.message);

      return res.status(500).json({
        success: false,
        message: "Could not load collectors."
      });
    }
  }
);

// ----------------------------------
// 6. ADMIN: ASSIGN COLLECTOR
// ----------------------------------

app.patch(
  "/api/admin/pickups/:id/assign",
  verifyAdmin,
  async (req, res) => {
    try {
      const collectorUid = String(
        req.body.collectorUid || ""
      ).trim();

      if (!getCollectorUIDs().includes(collectorUid)) {
        return res.status(400).json({
          success: false,
          message: "Please select a registered EcoScan collector."
        });
      }

      const collectorDoc = await adminDb
        .collection("users")
        .doc(collectorUid)
        .get();

      const collectorAuth = await getAuth().getUser(collectorUid);

      const collectorData = collectorDoc.exists
        ? collectorDoc.data()
        : {};

      const collectorName =
        collectorData.name ||
        collectorData.fullName ||
        collectorData.displayName ||
        collectorAuth.displayName ||
        "Collector";

      const pickupRef = adminDb
        .collection("pickupRequests")
        .doc(req.params.id);

      await adminDb.runTransaction(async transaction => {
        const snapshot = await transaction.get(pickupRef);

        if (!snapshot.exists) {
          throw new Error("PICKUP_NOT_FOUND");
        }

        if (snapshot.data().status !== "pending") {
          throw new Error("NOT_PENDING");
        }

        transaction.update(pickupRef, {
          collectorUid,
          collectorName,
          status: "assigned",
          assignedAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp()
        });
      });

      return res.json({
        success: true,
        message: "Collector assigned successfully."
      });

    } catch (error) {
      if (error.message === "PICKUP_NOT_FOUND") {
        return res.status(404).json({
          success: false,
          message: "Pickup request not found."
        });
      }

      if (error.message === "NOT_PENDING") {
        return res.status(409).json({
          success: false,
          message: "This pickup request is no longer pending."
        });
      }

      console.error("Assign collector:", error.message);

      return res.status(500).json({
        success: false,
        message: "Could not assign collector."
      });
    }
  }
);

// ----------------------------------
// 7. COLLECTOR: VIEW ASSIGNED PICKUPS
// ----------------------------------

app.get(
  "/api/collector/pickups",
  verifyCollector,
  async (req, res) => {
    try {
      const snapshot = await adminDb
        .collection("pickupRequests")
        .where("collectorUid", "==", req.collectorUid)
        .get();

      const requests = snapshot.docs
        .map(formatPickup)
        .sort((a, b) =>
          String(b.createdAt || "").localeCompare(
            String(a.createdAt || "")
          )
        );

      return res.json({
        success: true,
        requests
      });

    } catch (error) {
      console.error("Collector pickups:", error.message);

      return res.status(500).json({
        success: false,
        message: "Could not load assigned pickups."
      });
    }
  }
);

// ----------------------------------
// 8. COLLECTOR: UPDATE PICKUP STATUS
// ----------------------------------

app.patch(
  "/api/collector/pickups/:id/status",
  verifyCollector,
  async (req, res) => {
    try {
      const nextStatus = String(req.body.status || "");

      const allowedTransitions = {
        assigned: ["in_progress"],
        in_progress: ["completed"]
      };

      const pickupRef = adminDb
        .collection("pickupRequests")
        .doc(req.params.id);

      await adminDb.runTransaction(async transaction => {
        const snapshot = await transaction.get(pickupRef);

        if (!snapshot.exists) {
          throw new Error("PICKUP_NOT_FOUND");
        }

        const data = snapshot.data();

        if (data.collectorUid !== req.collectorUid) {
          throw new Error("NOT_ASSIGNED");
        }

        const allowed = allowedTransitions[data.status] || [];

        if (!allowed.includes(nextStatus)) {
          throw new Error("INVALID_STATUS");
        }

        const updates = {
          status: nextStatus,
          updatedAt: FieldValue.serverTimestamp()
        };

        if (nextStatus === "completed") {
          updates.completedAt = FieldValue.serverTimestamp();
        }

        transaction.update(pickupRef, updates);
      });

      return res.json({
        success: true,
        message: "Pickup status updated successfully."
      });

    } catch (error) {
      const errors = {
        PICKUP_NOT_FOUND: [404, "Pickup request not found."],
        NOT_ASSIGNED: [403, "This pickup is not assigned to you."],
        INVALID_STATUS: [409, "This status change is not allowed."]
      };

      const result = errors[error.message];

      return res.status(result?.[0] || 500).json({
        success: false,
        message: result?.[1] || "Could not update pickup status."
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
    console.error("Backend error:", error.message);

    return res.status(400).json({
      success: false,
      message: error.message || "Something went wrong."
    });
  }

  return next();
});

// ----------------------------------
// SERVER START
// ----------------------------------

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`EcoScan backend running on port ${PORT}`);
});
