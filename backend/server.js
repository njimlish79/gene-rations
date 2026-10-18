"use strict";

/*
=========================================================
 GENE-RATIONS BACKEND
=========================================================
*/

const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const app = express();

const PORT = Number(process.env.PORT) || 3000;
const NODE_ENV = process.env.NODE_ENV || "development";

const SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000;
const VERIFICATION_DURATION_MS = 10 * 60 * 1000;
const DORMANT_ACCOUNT_MS = 183 * 24 * 60 * 60 * 1000;
const NAME_CHANGE_DELAY_MS = 24 * 60 * 60 * 1000;
const NAME_CHANGE_WINDOW_MS = 365 * 24 * 60 * 60 * 1000;

const MINIMUM_DOB = "1910-01-01";

const usersFile = path.join(__dirname, "users.json");
const postsFile = path.join(__dirname, "posts.json");
const sessionsFile = path.join(__dirname, "sessions.json");

/*
=========================================================
 MIDDLEWARE
=========================================================
*/

app.disable("x-powered-by");

app.use(cors({
    origin: process.env.CORS_ORIGIN
        ? process.env.CORS_ORIGIN.split(",").map(value => value.trim())
        : true,
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"]
}));

app.use(express.json({
    limit: "10mb"
}));

app.use(express.urlencoded({
    extended: true,
    limit: "1mb"
}));

/*
=========================================================
 INITIALIZE JSON STORAGE
=========================================================
*/

function initializeJsonFile(filePath, defaultValue) {
    if (!fs.existsSync(filePath)) {
        fs.writeFileSync(
            filePath,
            JSON.stringify(defaultValue, null, 2),
            "utf8"
        );
    }
}

initializeJsonFile(usersFile, []);
initializeJsonFile(postsFile, []);
initializeJsonFile(sessionsFile, []);

/*
=========================================================
 JSON FILE HELPERS
=========================================================
*/

function readJson(filePath, fallback = []) {
    try {
        if (!fs.existsSync(filePath)) {
            return fallback;
        }

        const content = fs.readFileSync(filePath, "utf8");

        if (!content.trim()) {
            return fallback;
        }

        return JSON.parse(content);
    } catch (error) {
        console.error(
            `Could not read ${path.basename(filePath)}:`,
            error.message
        );

        throw new Error(
            `The data file ${path.basename(filePath)} is invalid.`
        );
    }
}

function writeJson(filePath, data) {
    const temporaryFile = `${filePath}.tmp`;

    fs.writeFileSync(
        temporaryFile,
        JSON.stringify(data, null, 2),
        "utf8"
    );

    fs.renameSync(temporaryFile, filePath);
}

function loadUsers() {
    const data = readJson(usersFile, []);

    if (!Array.isArray(data)) {
        throw new Error("users.json must contain a JSON array.");
    }

    return data;
}

function saveUsers(users) {
    writeJson(usersFile, users);
}

function loadPosts() {
    const data = readJson(postsFile, []);

    if (!Array.isArray(data)) {
        throw new Error("posts.json must contain a JSON array.");
    }

    return data;
}

function savePosts(posts) {
    writeJson(postsFile, posts);
}

function loadSessions() {
    const data = readJson(sessionsFile, []);

    if (!Array.isArray(data)) {
        throw new Error("sessions.json must contain a JSON array.");
    }

    return data;
}

function saveSessions(sessions) {
    writeJson(sessionsFile, sessions);
}

/*
=========================================================
 GENERAL HELPERS
=========================================================
*/

function createId() {
    return crypto.randomUUID();
}

function nowIso() {
    return new Date().toISOString();
}

function normalizeEmail(email) {
    return String(email || "").trim().toLowerCase();
}

function normalizePhone(phone) {
    return String(phone || "").trim().replace(/[\s()-]/g, "");
}

function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function isValidPhone(phone) {
    return /^\+[1-9]\d{7,14}$/.test(phone);
}

function isValidPassword(password) {
    return (
        typeof password === "string" &&
        password.length >= 8 &&
        password.length <= 128
    );
}

function isNonEmptyString(value, maxLength = 200) {
    return (
        typeof value === "string" &&
        value.trim().length > 0 &&
        value.trim().length <= maxLength
    );
}

function safeString(value, maxLength = 5000) {
    if (typeof value !== "string") {
        return "";
    }

    return value.trim().slice(0, maxLength);
}

function isValidDateString(value) {
    if (typeof value !== "string") {
        return false;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
    }

    const date = new Date(`${value}T00:00:00.000Z`);

    return (
        !Number.isNaN(date.getTime()) &&
        date.toISOString().slice(0, 10) === value
    );
}

function isValidDateOfBirth(dob) {
    if (!isValidDateString(dob)) {
        return false;
    }

    const today = new Date().toISOString().slice(0, 10);

    return dob >= MINIMUM_DOB && dob <= today;
}

/*
=========================================================
 AGE AND GENERATION ENGINE
=========================================================
*/

function calculateAge(dateOfBirth) {
    if (!isValidDateString(dateOfBirth)) {
        return null;
    }

    const dob = new Date(`${dateOfBirth}T00:00:00.000Z`);
    const today = new Date();

    let age = today.getUTCFullYear() - dob.getUTCFullYear();

    const birthdayNotReached =
        today.getUTCMonth() < dob.getUTCMonth() ||
        (
            today.getUTCMonth() === dob.getUTCMonth() &&
            today.getUTCDate() < dob.getUTCDate()
        );

    if (birthdayNotReached) {
        age--;
    }

    return age;
}

function determineGeneration(age) {
    if (!Number.isInteger(age) || age < 0) {
        return null;
    }

    if (age >= 65) {
        return "Silent Generation";
    }

    if (age >= 45) {
        return "Generation X";
    }

    if (age >= 29) {
        return "Millennial";
    }

    if (age >= 13) {
        return "Generation Z";
    }

    return "Generation Alpha";
}

function determineGenerationBadge(generation) {
    const badges = {
        "Silent Generation": "🏅 Silent Generation",
        "Generation X": "❌ Generation X",
        "Millennial": "🌟 Millennial",
        "Generation Z": "⚡ Generation Z",
        "Generation Alpha": "🚀 Generation Alpha"
    };

    return badges[generation] || "";
}

function determineGenerationDescription(generation) {
    const descriptions = {
        "Silent Generation":
            "Welcome to the Silent Generation community.",

        "Generation X":
            "Welcome to Generation X. Connect, share experiences, and inspire others.",

        "Millennial":
            "Welcome to the Millennial community. Share ideas and build connections.",

        "Generation Z":
            "Welcome to Generation Z. Connect, create, learn, and share.",

        "Generation Alpha":
            "Welcome to Generation Alpha. Explore, learn, and connect safely."
    };

    return descriptions[generation] || "";
}

function getGenerationInformation(dateOfBirth) {
    const age = calculateAge(dateOfBirth);
    const generation = determineGeneration(age);

    return {
        age,
        generation,
        generationBadge: determineGenerationBadge(generation),
        generationDescription:
            determineGenerationDescription(generation)
    };
}

/*
=========================================================
 USER LOOKUP
=========================================================
*/

function findUserById(users, userId) {
    return users.find(user => user.id === userId);
}

function findUserByEmail(users, email) {
    const normalized = normalizeEmail(email);

    return users.find(
        user => normalizeEmail(user.email) === normalized
    );
}

function findUserByPhone(users, phone) {
    const normalized = normalizePhone(phone);

    return users.find(
        user => normalizePhone(user.phone) === normalized
    );
}

/*
=========================================================
 PUBLIC USER RESPONSE
=========================================================
*/

function publicUser(user) {
    if (!user) {
        return null;
    }

    const {
        password,
        passwordHash,
        verificationCode,
        verificationExpires,
        pendingNameChange,
        ...safeUser
    } = user;

    return safeUser;
}

/*
=========================================================
 SESSION HELPERS
=========================================================
*/

function createSession(userId) {
    const sessions = loadSessions();

    const token = crypto.randomBytes(32).toString("hex");
    const createdAt = Date.now();
    const expiresAt = createdAt + SESSION_DURATION_MS;

    const session = {
        id: createId(),
        userId,
        token,
        createdAt: new Date(createdAt).toISOString(),
        expiresAt: new Date(expiresAt).toISOString()
    };

    sessions.push(session);
    saveSessions(sessions);

    return {
        token,
        expiresAt: session.expiresAt
    };
}

function removeExpiredSessions() {
    const sessions = loadSessions();
    const now = Date.now();

    const activeSessions = sessions.filter(session => {
        const expiry = Date.parse(session.expiresAt);

        return (
            Number.isFinite(expiry) &&
            expiry > now
        );
    });

    if (activeSessions.length !== sessions.length) {
        saveSessions(activeSessions);
    }

    return activeSessions;
}

/*
=========================================================
 AUTHENTICATION MIDDLEWARE
=========================================================
*/

function requireAuthentication(req, res, next) {
    const authorization = req.headers.authorization || "";

    if (!authorization.startsWith("Bearer ")) {
        return res.status(401).json({
            success: false,
            message: "Authentication required."
        });
    }

    const token = authorization.slice(7).trim();

    if (!token) {
        return res.status(401).json({
            success: false,
            message: "Session token is missing."
        });
    }

    try {
        const sessions = removeExpiredSessions();

        const session = sessions.find(
            item => item.token === token
        );

        if (!session) {
            return res.status(401).json({
                success: false,
                message: "Your session is invalid or has expired."
            });
        }

        const users = loadUsers();
        const user = findUserById(users, session.userId);

        if (!user) {
            return res.status(401).json({
                success: false,
                message: "The account associated with this session was not found."
            });
        }

        req.user = user;
        req.userId = user.id;
        req.sessionToken = token;

        next();
    } catch (error) {
        console.error("Authentication error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Could not verify your session."
        });
    }
}

/*
=========================================================
 ACCOUNT STATUS HELPERS
=========================================================
*/

function isDormantAccount(user) {
    if (!user || !user.verified) {
        return false;
    }

    const lastActive = Date.parse(
        user.lastActiveAt || user.updatedAt || user.createdAt
    );

    if (!Number.isFinite(lastActive)) {
        return false;
    }

    return Date.now() - lastActive > DORMANT_ACCOUNT_MS;
}

function updateLastActive(user) {
    user.lastActiveAt = nowIso();
}

/*
=========================================================
 ERROR HANDLER
=========================================================
*/

function sendServerError(res, error, publicMessage) {
    console.error(error);

    return res.status(500).json({
        success: false,
        message: publicMessage || "An unexpected server error occurred."
    });
}

/*
=========================================================
 API ROUTES — HEALTH CHECK
=========================================================
*/

app.get("/api/health", (req, res) => {
    return res.json({
        success: true,
        application: "Gene-rations",
        status: "running",
        environment: NODE_ENV,
        timestamp: nowIso()
    });
});

/*
=========================================================
 HOME / API INFORMATION
=========================================================
*/

app.get("/", (req, res) => {
    return res.json({
        success: true,
        application: "Gene-rations",
        message: "Welcome to the Gene-rations backend.",
        mainHub: "Generations Hub",
        endpoints: {
            health: "/api/health",
            signup: "/api/signup",
            verify: "/api/verify",
            login: "/api/login",
            me: "/api/me",
            posts: "/api/posts"
        }
    });
});

/*
=========================================================
 SIGNUP
=========================================================

Expected fields:
{
    "fullName": "Example User",
    "email": "user@example.com",
    "phone": "+254700000000",
    "dateOfBirth": "1995-06-15",
    "password": "your-password",
    "verificationMethod": "email"
}

The user chooses ONE verification method:
- email
- sms

This implementation creates the verification code.
It does not send email or SMS without a configured provider.
=========================================================
*/

app.post("/api/signup", async (req, res) => {
    try {
        const fullName = safeString(req.body.fullName, 100);
        const email = normalizeEmail(req.body.email);
        const phone = normalizePhone(req.body.phone);
        const dateOfBirth =
            req.body.dateOfBirth || req.body.dob;

        const password = req.body.password;

        const verificationMethod =
            String(req.body.verificationMethod || "email")
                .trim()
                .toLowerCase();

        if (!isNonEmptyString(fullName, 100)) {
            return res.status(400).json({
                success: false,
                message: "Please provide your full name."
            });
        }

        if (!isValidEmail(email)) {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid email address."
            });
        }

        if (!isValidPhone(phone)) {
            return res.status(400).json({
                success: false,
                message:
                    "Enter your phone number with its international country prefix, such as +254."
            });
        }

        if (!isValidDateOfBirth(dateOfBirth)) {
            return res.status(400).json({
                success: false,
                message:
                    "Date of birth must be valid and between 1 January 1910 and today."
            });
        }

        if (!isValidPassword(password)) {
            return res.status(400).json({
                success: false,
                message:
                    "Password must contain between 8 and 128 characters."
            });
        }

        if (
            !["email", "sms"].includes(verificationMethod)
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "Choose exactly one verification method: email or sms."
            });
        }

        if (
            verificationMethod === "email" &&
            !email
        ) {
            return res.status(400).json({
                success: false,
                message: "An email address is required."
            });
        }

        if (
            verificationMethod === "sms" &&
            !phone
        ) {
            return res.status(400).json({
                success: false,
                message: "A phone number is required."
            });
        }

        const users = loadUsers();

        if (findUserByEmail(users, email)) {
            return res.status(409).json({
                success: false,
                message:
                    "An account with this email address already exists."
            });
        }

        if (findUserByPhone(users, phone)) {
            return res.status(409).json({
                success: false,
                message:
                    "An account with this phone number already exists."
            });
        }

        const passwordHash = await bcrypt.hash(password, 12);

        // Six-digit code generated using a cryptographically
        // secure random number generator.
        const verificationCode = String(
            crypto.randomInt(100000, 1000000)
        );

        const createdAt = nowIso();

        const generationInfo =
            getGenerationInformation(dateOfBirth);

        const user = {
            id: createId(),

            fullName,
            email,
            phone,
            dateOfBirth,

            age: generationInfo.age,
            generation: generationInfo.generation,
            generationBadge: generationInfo.generationBadge,
            generationDescription:
                generationInfo.generationDescription,

            passwordHash,

            verified: false,
            verificationMethod,
            verificationCode,
            verificationExpires:
                new Date(
                    Date.now() + VERIFICATION_DURATION_MS
                ).toISOString(),

            profilePhoto: "",

            interests: [],
            hobbies: [],
            skills: [],

            followers: [],
            following: [],
            posts: [],
            communities: [],
            events: [],
            familyMembers: [],

            personalInfoVisibility: "public",
            accountVisibility: "public",

            nameChangeHistory: [],
            pendingNameChange: null,

            createdAt,
            updatedAt: createdAt,
            lastActiveAt: createdAt
        };

        users.push(user);
        saveUsers(users);

        /*
         * Development only:
         * Displaying codes in logs is not suitable for production.
         * Production must send codes through a configured email
         * or SMS provider.
         */
        if (NODE_ENV !== "production") {
            console.log(
                `[DEV VERIFICATION] ${verificationMethod.toUpperCase()} code for ${user.id}: ${verificationCode}`
            );
        }

        const response = {
            success: true,
            message:
                "Account created. Complete verification before logging in.",
            userId: user.id,
            verificationMethod,
            verificationExpires: user.verificationExpires,
            user: publicUser(user)
        };

        // Do not return the verification code in production.
        if (NODE_ENV !== "production") {
            response.developmentNotice =
                "No email/SMS provider is configured by this route. Check the backend terminal for the development code.";
        }

        return res.status(201).json(response);

    } catch (error) {
        return sendServerError(
            res,
            error,
            "Could not create your account."
        );
    }
});

/*
=========================================================
 VERIFY ACCOUNT
=========================================================

Expected fields:
{
    "userId": "account-id",
    "code": "123456"
}

Successful verification marks the account as verified.
=========================================================
*/

app.post("/api/verify", (req, res) => {
    try {
        const userId = safeString(req.body.userId, 100);
        const code = String(req.body.code || "").trim();

        if (!userId || !/^\d{6}$/.test(code)) {
            return res.status(400).json({
                success: false,
                message:
                    "Provide your account ID and six-digit verification code."
            });
        }

        const users = loadUsers();
        const user = findUserById(users, userId);

        if (!user) {
            return res.status(404).json({
                success: false,
                message:
                    "The account was not found. Please sign up again."
            });
        }

        if (user.verified) {
            return res.json({
                success: true,
                message: "Your account is already verified."
            });
        }

        const expiry = Date.parse(user.verificationExpires);

        if (
            !Number.isFinite(expiry) ||
            expiry <= Date.now()
        ) {
            return res.status(410).json({
                success: false,
                message:
                    "Your verification code has expired. Request a new code."
            });
        }

        if (String(user.verificationCode) !== code) {
            return res.status(400).json({
                success: false,
                message:
                    "Incorrect verification code. Please try again."
            });
        }

        user.verified = true;
        user.verifiedAt = nowIso();
        user.updatedAt = nowIso();
        user.lastActiveAt = nowIso();

        delete user.verificationCode;
        delete user.verificationExpires;

        saveUsers(users);

        return res.json({
            success: true,
            message:
                "Your account has been verified. You can now log in.",
            user: publicUser(user)
        });

    } catch (error) {
        return sendServerError(
            res,
            error,
            "Could not verify your account."
        );
    }
});

/*
=========================================================
 RESEND VERIFICATION CODE
=========================================================

Expected fields:
{
    "userId": "account-id"
}

A new code invalidates the previous code.
=========================================================
*/

app.post("/api/resend-verification", (req, res) => {
    try {
        const userId = safeString(req.body.userId, 100);

        if (!userId) {
            return res.status(400).json({
                success: false,
                message: "Account ID is required."
            });
        }

        const users = loadUsers();
        const user = findUserById(users, userId);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "Account not found."
            });
        }

        if (user.verified) {
            return res.status(400).json({
                success: false,
                message: "This account is already verified."
            });
        }

        const verificationCode = String(
            crypto.randomInt(100000, 1000000)
        );

        user.verificationCode = verificationCode;
        user.verificationExpires =
            new Date(
                Date.now() + VERIFICATION_DURATION_MS
            ).toISOString();

        user.updatedAt = nowIso();

        saveUsers(users);

        if (NODE_ENV !== "production") {
            console.log(
                `[DEV VERIFICATION] New code for ${user.id}: ${verificationCode}`
            );
        }

        const response = {
            success: true,
            message:
                "A new verification code has been generated.",
            verificationMethod: user.verificationMethod,
            verificationExpires: user.verificationExpires
        };

        if (NODE_ENV !== "production") {
            response.developmentNotice =
                "The code is available in the backend terminal until an email/SMS provider is configured.";
        }

        return res.json(response);

    } catch (error) {
        return sendServerError(
            res,
            error,
            "Could not generate a new verification code."
        );
    }
});

/*
=========================================================
 LOGIN
=========================================================

Expected fields:
{
    "email": "user@example.com",
    "password": "your-password"
}

Alternatively, login may use the registered phone number:
{
    "phone": "+254700000000",
    "password": "your-password"
}

Unverified accounts cannot log in.
=========================================================
*/

app.post("/api/login", async (req, res) => {
    try {
        const email = normalizeEmail(req.body.email);
        const phone = normalizePhone(req.body.phone);
        const password = req.body.password;

        if (
            !password ||
            typeof password !== "string" ||
            password.length > 128
        ) {
            return res.status(400).json({
                success: false,
                message: "Enter your password."
            });
        }

        if (!email && !phone) {
            return res.status(400).json({
                success: false,
                message:
                    "Enter your registered email address or phone number."
            });
        }

        const users = loadUsers();

        const user = email
            ? findUserByEmail(users, email)
            : findUserByPhone(users, phone);

        if (!user) {
            return res.status(401).json({
                success: false,
                message: "Invalid login credentials."
            });
        }

        const storedHash =
            user.passwordHash || user.password;

        if (
            typeof storedHash !== "string" ||
            !storedHash.startsWith("$2")
        ) {
            return res.status(500).json({
                success: false,
                message:
                    "This account's password storage requires administrator attention."
            });
        }

        const passwordMatches = await bcrypt.compare(
            password,
            storedHash
        );

        if (!passwordMatches) {
            return res.status(401).json({
                success: false,
                message: "Invalid login credentials."
            });
        }

        if (!user.verified) {
            return res.status(403).json({
                success: false,
                code: "ACCOUNT_NOT_VERIFIED",
                message:
                    "Please verify your account before logging in.",
                userId: user.id,
                verificationMethod: user.verificationMethod
            });
        }

        /*
         * Dormant accounts must complete a reactivation
         * verification flow before receiving a new session.
         */
        if (isDormantAccount(user)) {
            return res.status(403).json({
                success: false,
                code: "ACCOUNT_REACTIVATION_REQUIRED",
                message:
                    "Your account has been inactive for more than six months. Reactivate it before continuing.",
                userId: user.id
            });
        }

        updateLastActive(user);
        user.updatedAt = nowIso();

        saveUsers(users);

        const session = createSession(user.id);

        return res.json({
            success: true,
            message: "Login successful.",
            token: session.token,
            expiresAt: session.expiresAt,
            user: publicUser(user),
            redirect: "generations.html"
        });

    } catch (error) {
        return sendServerError(
            res,
            error,
            "Could not log in."
        );
    }
});

/*
=========================================================
 CURRENT USER / SESSION VALIDATION
=========================================================
*/

app.get("/api/me", requireAuthentication, (req, res) => {
    try {
        const users = loadUsers();
        const user = findUserById(users, req.userId);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "Account not found."
            });
        }

        return res.json({
            success: true,
            user: publicUser(user)
        });

    } catch (error) {
        return sendServerError(
            res,
            error,
            "Could not retrieve your account."
        );
    }
});

/*
=========================================================
 LOGOUT
=========================================================

Invalidates the current session token.
=========================================================
*/

app.post("/api/logout", requireAuthentication, (req, res) => {
    try {
        const sessions = loadSessions();

        const remainingSessions = sessions.filter(
            session => session.token !== req.sessionToken
        );

        saveSessions(remainingSessions);

        return res.json({
            success: true,
            message: "You have logged out successfully."
        });

    } catch (error) {
        return sendServerError(
            res,
            error,
            "Could not log out."
        );
    }
});

/*
=========================================================
 GENERATIONS HUB
=========================================================
*/

app.get("/api/generations-hub", requireAuthentication, (req, res) => {
    try {
        const users = loadUsers();
        const posts = loadPosts();

        const user = findUserById(users, req.userId);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "Account not found."
            });
        }

        if (!user.verified) {
            return res.status(403).json({
                success: false,
                message: "Please verify your account first."
            });
        }

        const generationInfo =
            getGenerationInformation(user.dateOfBirth || user.dob);

        const generation = generationInfo.generation;

        const generationMembers = users.filter(member =>
            member.verified &&
            member.generation === generation &&
            member.accountVisibility !== "private"
        ).length;

        const generationPosts = posts.filter(post =>
            post.generation === generation &&
            !post.deletedAt
        );

        return res.json({
            success: true,

            hub: {
                name: "Generations Hub",
                welcomeMessage:
                    `Welcome to your ${generation} community!`,

                user: {
                    id: user.id,
                    fullName: user.fullName,
                    profilePhoto: user.profilePhoto || "",

                    age: generationInfo.age,
                    generation,
                    generationBadge:
                        generationInfo.generationBadge,

                    generationDescription:
                        generationInfo.generationDescription
                },

                statistics: {
                    generationMembers,
                    generationPosts: generationPosts.length,
                    followers: Array.isArray(user.followers)
                        ? user.followers.length
                        : 0,

                    following: Array.isArray(user.following)
                        ? user.following.length
                        : 0
                }
            }
        });

    } catch (error) {
        return sendServerError(
            res,
            error,
            "Could not load the Generations Hub."
        );
    }
});

/*
=========================================================
 GET PROFILE
=========================================================
*/

app.get("/api/profile/:userId", requireAuthentication, (req, res) => {
    try {
        const users = loadUsers();

        const targetUser = findUserById(
            users,
            req.params.userId
        );

        if (!targetUser) {
            return res.status(404).json({
                success: false,
                message: "Profile not found."
            });
        }

        if (!targetUser.verified) {
            return res.status(404).json({
                success: false,
                message: "Profile not found."
            });
        }

        const isOwner = targetUser.id === req.userId;

        if (
            !isOwner &&
            targetUser.accountVisibility === "private"
        ) {
            return res.status(403).json({
                success: false,
                message: "This account is private."
            });
        }

        const profile = {
            id: targetUser.id,
            fullName: targetUser.fullName,
            profilePhoto: targetUser.profilePhoto || "",

            generation: targetUser.generation,
            generationBadge: targetUser.generationBadge,
            generationDescription:
                targetUser.generationDescription,

            followers: Array.isArray(targetUser.followers)
                ? targetUser.followers.length
                : 0,

            following: Array.isArray(targetUser.following)
                ? targetUser.following.length
                : 0,

            posts: Array.isArray(targetUser.posts)
                ? targetUser.posts.length
                : 0,

            createdAt: targetUser.createdAt
        };

        if (isOwner) {
            Object.assign(profile, {
                email: targetUser.email,
                phone: targetUser.phone,

                dateOfBirth:
                    targetUser.dateOfBirth || targetUser.dob,

                age: calculateAge(
                    targetUser.dateOfBirth || targetUser.dob
                ),

                personalInfoVisibility:
                    targetUser.personalInfoVisibility,

                accountVisibility:
                    targetUser.accountVisibility,

                interests: targetUser.interests || [],
                hobbies: targetUser.hobbies || [],
                skills: targetUser.skills || []
            });
        } else if (
            targetUser.personalInfoVisibility === "public"
        ) {
            profile.interests = targetUser.interests || [];
            profile.hobbies = targetUser.hobbies || [];
            profile.skills = targetUser.skills || [];
        }

        return res.json({
            success: true,
            profile
        });

    } catch (error) {
        return sendServerError(
            res,
            error,
            "Could not load the profile."
        );
    }
});

/*
=========================================================
 EDIT PROFILE
=========================================================
*/

app.patch("/api/profile", requireAuthentication, (req, res) => {
    try {
        const users = loadUsers();

        const user = findUserById(users, req.userId);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "Account not found."
            });
        }

        const allowedFields = [
            "fullName",
            "interests",
            "hobbies",
            "skills"
        ];

        const submittedFields = Object.keys(req.body);

        const forbiddenFields = [
            "email",
            "phone",
            "dateOfBirth",
            "dob",
            "age",
            "generation",
            "generationBadge",
            "verified",
            "password",
            "passwordHash"
        ];

        if (
            submittedFields.some(field =>
                forbiddenFields.includes(field)
            )
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "Email, phone, date of birth, age, generation, verification, and password cannot be changed through profile editing."
            });
        }

        const unsupportedFields = submittedFields.filter(
            field => !allowedFields.includes(field)
        );

        if (unsupportedFields.length > 0) {
            return res.status(400).json({
                success: false,
                message:
                    `Unsupported profile fields: ${unsupportedFields.join(", ")}`
            });
        }

        if (Object.hasOwn(req.body, "fullName")) {
            const newName = safeString(
                req.body.fullName,
                100
            );

            if (!isNonEmptyString(newName, 100)) {
                return res.status(400).json({
                    success: false,
                    message: "Enter a valid full name."
                });
            }

            if (newName !== user.fullName) {
                const history = Array.isArray(
                    user.nameChangeHistory
                )
                    ? user.nameChangeHistory
                    : [];

                const oneYearAgo =
                    Date.now() - NAME_CHANGE_WINDOW_MS;

                const recentChanges = history.filter(change => {
                    const time = Date.parse(change.changedAt);

                    return (
                        Number.isFinite(time) &&
                        time >= oneYearAgo
                    );
                });

                if (recentChanges.length >= 2) {
                    return res.status(429).json({
                        success: false,
                        message:
                            "You may change your name only twice within a rolling 12-month period."
                    });
                }

                if (user.pendingNameChange) {
                    return res.status(409).json({
                        success: false,
                        message:
                            "You already have a pending name change."
                    });
                }

                user.pendingNameChange = {
                    newName,
                    requestedAt: nowIso(),

                    effectiveAt: new Date(
                        Date.now() + NAME_CHANGE_DELAY_MS
                    ).toISOString()
                };
            }
        }

        for (const field of ["interests", "hobbies", "skills"]) {
            if (!Object.hasOwn(req.body, field)) {
                continue;
            }

            if (
                !Array.isArray(req.body[field]) ||
                req.body[field].length > 50
            ) {
                return res.status(400).json({
                    success: false,
                    message:
                        `${field} must be an array containing no more than 50 entries.`
                });
            }

            const values = req.body[field];

            if (
                !values.every(value =>
                    typeof value === "string" &&
                    value.trim().length > 0 &&
                    value.trim().length <= 100
                )
            ) {
                return res.status(400).json({
                    success: false,
                    message:
                        `Every ${field} entry must be a non-empty string of at most 100 characters.`
                });
            }

            user[field] = [
                ...new Set(
                    values.map(value => value.trim())
                )
            ];
        }

        user.updatedAt = nowIso();

        saveUsers(users);

        return res.json({
            success: true,
            message: user.pendingNameChange
                ? "Profile updated. Your name change is pending for 24 hours."
                : "Profile updated successfully.",

            pendingNameChange: user.pendingNameChange,

            user: publicUser(user)
        });

    } catch (error) {
        return sendServerError(
            res,
            error,
            "Could not update your profile."
        );
    }
});

/*
=========================================================
 PRIVACY SETTINGS
=========================================================
*/

app.patch(
    "/api/settings/privacy",
    requireAuthentication,
    (req, res) => {
        try {
            const allowedFields = [
                "accountVisibility",
                "personalInfoVisibility"
            ];

            const fields = Object.keys(req.body);

            if (
                fields.length === 0 ||
                fields.some(field =>
                    !allowedFields.includes(field)
                )
            ) {
                return res.status(400).json({
                    success: false,
                    message:
                        "Only accountVisibility and personalInfoVisibility can be updated here."
                });
            }

            for (const field of allowedFields) {
                if (!Object.hasOwn(req.body, field)) {
                    continue;
                }

                const value = req.body[field];

                if (!["public", "private"].includes(value)) {
                    return res.status(400).json({
                        success: false,
                        message:
                            `${field} must be either public or private.`
                    });
                }
            }

            const users = loadUsers();

            const user = findUserById(
                users,
                req.userId
            );

            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: "Account not found."
                });
            }

            for (const field of allowedFields) {
                if (Object.hasOwn(req.body, field)) {
                    user[field] = req.body[field];
                }
            }

            user.updatedAt = nowIso();

            saveUsers(users);

            return res.json({
                success: true,
                message: "Privacy settings updated.",
                settings: {
                    accountVisibility:
                        user.accountVisibility,

                    personalInfoVisibility:
                        user.personalInfoVisibility
                }
            });

        } catch (error) {
            return sendServerError(
                res,
                error,
                "Could not update privacy settings."
            );
        }
    }
);

/*
=========================================================
 GET ACCOUNT SETTINGS
=========================================================
*/

app.get(
    "/api/settings",
    requireAuthentication,
    (req, res) => {
        try {
            const users = loadUsers();

            const user = findUserById(
                users,
                req.userId
            );

            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: "Account not found."
                });
            }

            return res.json({
                success: true,

                settings: {
                    accountVisibility:
                        user.accountVisibility || "public",

                    personalInfoVisibility:
                        user.personalInfoVisibility || "public",

                    verificationMethod:
                        user.verificationMethod || null,

                    verified: Boolean(user.verified),

                    generation: user.generation,

                    createdAt: user.createdAt
                }
            });

        } catch (error) {
            return sendServerError(
                res,
                error,
                "Could not load account settings."
            );
        }
    }
);

/*
=========================================================
 PROFILE PHOTO UPLOAD
=========================================================
*/

const uploadsDirectory = path.join(__dirname, "uploads");

if (!fs.existsSync(uploadsDirectory)) {
    fs.mkdirSync(uploadsDirectory, { recursive: true });
}

const MAX_PROFILE_PHOTO_SIZE = 5 * 1024 * 1024;

const ALLOWED_IMAGE_TYPES = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp"
};

app.post(
    "/api/profile-photo",
    requireAuthentication,
    (req, res) => {
        try {
            const imageData = req.body.imageData;

            if (
                typeof imageData !== "string" ||
                imageData.length === 0
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Please provide a profile photo."
                });
            }

            const match = imageData.match(
                /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\r\n]+)$/
            );

            if (!match) {
                return res.status(400).json({
                    success: false,
                    message:
                        "Use a JPEG, PNG, or WebP image."
                });
            }

            const mimeType = match[1];
            const base64Content = match[2].replace(/\s/g, "");

            const imageBuffer = Buffer.from(
                base64Content,
                "base64"
            );

            if (imageBuffer.length === 0) {
                return res.status(400).json({
                    success: false,
                    message: "The uploaded image is empty."
                });
            }

            if (imageBuffer.length > MAX_PROFILE_PHOTO_SIZE) {
                return res.status(413).json({
                    success: false,
                    message:
                        "The profile photo must not exceed 5 MB."
                });
            }

            // Confirm the Base64 representation is valid.
            if (
                imageBuffer.toString("base64").replace(/=+$/, "") !==
                base64Content.replace(/=+$/, "")
            ) {
                return res.status(400).json({
                    success: false,
                    message: "The image data is invalid."
                });
            }

            /*
             * Check image signatures rather than trusting
             * the supplied MIME type alone.
             */
            const signatures = {
                "image/jpeg": buffer =>
                    buffer.length >= 3 &&
                    buffer[0] === 0xff &&
                    buffer[1] === 0xd8 &&
                    buffer[2] === 0xff,

                "image/png": buffer =>
                    buffer.length >= 8 &&
                    buffer.subarray(0, 8).equals(
                        Buffer.from([
                            0x89, 0x50, 0x4e, 0x47,
                            0x0d, 0x0a, 0x1a, 0x0a
                        ])
                    ),

                "image/webp": buffer =>
                    buffer.length >= 12 &&
                    buffer.toString("ascii", 0, 4) === "RIFF" &&
                    buffer.toString("ascii", 8, 12) === "WEBP"
            };

            if (!signatures[mimeType](imageBuffer)) {
                return res.status(400).json({
                    success: false,
                    message:
                        "The image content does not match its declared format."
                });
            }

            const extension = ALLOWED_IMAGE_TYPES[mimeType];

            const filename =
                `${req.userId}-${crypto.randomBytes(8).toString("hex")}.${extension}`;

            const filePath = path.join(
                uploadsDirectory,
                filename
            );

            /*
             * Read the latest user data before updating it.
             */
            const users = loadUsers();

            const user = findUserById(
                users,
                req.userId
            );

            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: "Account not found."
                });
            }

            fs.writeFileSync(filePath, imageBuffer, {
                flag: "wx"
            });

            const previousPhoto = user.profilePhoto;

            user.profilePhoto = `/uploads/${filename}`;
            user.updatedAt = nowIso();

            saveUsers(users);

            /*
             * Remove an older locally stored upload only
             * after the user record has been updated.
             */
            if (
                typeof previousPhoto === "string" &&
                previousPhoto.startsWith("/uploads/")
            ) {
                const oldFilename = path.basename(
                    previousPhoto
                );

                const oldPath = path.join(
                    uploadsDirectory,
                    oldFilename
                );

                if (
                    oldFilename !== filename &&
                    fs.existsSync(oldPath)
                ) {
                    try {
                        fs.unlinkSync(oldPath);
                    } catch (cleanupError) {
                        console.error(
                            "Could not remove old profile photo:",
                            cleanupError.message
                        );
                    }
                }
            }

            return res.json({
                success: true,
                message: "Profile photo updated.",
                profilePhoto: user.profilePhoto
            });

        } catch (error) {
            return sendServerError(
                res,
                error,
                "Could not upload your profile photo."
            );
        }
    }
);

/*
=========================================================
 SERVE UPLOADED PROFILE PHOTOS
=========================================================
*/

app.use(
    "/uploads",
    express.static(uploadsDirectory, {
        dotfiles: "deny",
        index: false,
        fallthrough: false,
        maxAge: "1d"
    })
);

/*
=========================================================
 FOLLOW MEMBER
=========================================================
*/

app.post(
    "/api/users/:userId/follow",
    requireAuthentication,
    (req, res) => {
        try {
            const targetId = req.params.userId;

            if (targetId === req.userId) {
                return res.status(400).json({
                    success: false,
                    message: "You cannot follow yourself."
                });
            }

            const users = loadUsers();

            const currentUser = findUserById(
                users,
                req.userId
            );

            const targetUser = findUserById(
                users,
                targetId
            );

            if (!currentUser || !targetUser) {
                return res.status(404).json({
                    success: false,
                    message: "Member not found."
                });
            }

            if (!currentUser.verified || !targetUser.verified) {
                return res.status(403).json({
                    success: false,
                    message:
                        "Only verified members can participate in following."
                });
            }

            if (targetUser.accountVisibility === "private") {
                return res.status(403).json({
                    success: false,
                    message:
                        "This account is private. A follow-request system is needed before you can follow it."
                });
            }

            if (!Array.isArray(currentUser.following)) {
                currentUser.following = [];
            }

            if (!Array.isArray(targetUser.followers)) {
                targetUser.followers = [];
            }

            if (
                currentUser.following.includes(targetId)
            ) {
                return res.json({
                    success: true,
                    message: "You already follow this member."
                });
            }

            currentUser.following.push(targetId);
            targetUser.followers.push(req.userId);

            currentUser.updatedAt = nowIso();
            targetUser.updatedAt = nowIso();

            saveUsers(users);

            return res.json({
                success: true,
                message: "You are now following this member.",
                followingCount: currentUser.following.length,
                followerCount: targetUser.followers.length
            });

        } catch (error) {
            return sendServerError(
                res,
                error,
                "Could not follow this member."
            );
        }
    }
);

/*
=========================================================
 UNFOLLOW MEMBER
=========================================================
*/

app.delete(
    "/api/users/:userId/follow",
    requireAuthentication,
    (req, res) => {
        try {
            const targetId = req.params.userId;

            const users = loadUsers();

            const currentUser = findUserById(
                users,
                req.userId
            );

            const targetUser = findUserById(
                users,
                targetId
            );

            if (!currentUser || !targetUser) {
                return res.status(404).json({
                    success: false,
                    message: "Member not found."
                });
            }

            currentUser.following = (
                Array.isArray(currentUser.following)
                    ? currentUser.following
                    : []
            ).filter(id => id !== targetId);

            targetUser.followers = (
                Array.isArray(targetUser.followers)
                    ? targetUser.followers
                    : []
            ).filter(id => id !== req.userId);

            currentUser.updatedAt = nowIso();
            targetUser.updatedAt = nowIso();

            saveUsers(users);

            return res.json({
                success: true,
                message: "You have unfollowed this member.",
                followingCount: currentUser.following.length,
                followerCount: targetUser.followers.length
            });

        } catch (error) {
            return sendServerError(
                res,
                error,
                "Could not unfollow this member."
            );
        }
    }
);

/*
=========================================================
 GET FOLLOWERS
=========================================================
*/

app.get(
    "/api/users/:userId/followers",
    requireAuthentication,
    (req, res) => {
        try {
            const users = loadUsers();

            const targetUser = findUserById(
                users,
                req.params.userId
            );

            if (!targetUser) {
                return res.status(404).json({
                    success: false,
                    message: "Member not found."
                });
            }

            if (
                targetUser.id !== req.userId &&
                targetUser.accountVisibility === "private"
            ) {
                return res.status(403).json({
                    success: false,
                    message: "This account is private."
                });
            }

            const followerIds = Array.isArray(
                targetUser.followers
            )
                ? targetUser.followers
                : [];

            const followers = followerIds
                .map(id => findUserById(users, id))
                .filter(user => user && user.verified)
                .map(user => ({
                    id: user.id,
                    fullName: user.fullName,
                    profilePhoto: user.profilePhoto || "",
                    generation: user.generation,
                    generationBadge: user.generationBadge
                }));

            return res.json({
                success: true,
                count: followers.length,
                followers
            });

        } catch (error) {
            return sendServerError(
                res,
                error,
                "Could not retrieve followers."
            );
        }
    }
);

/*
=========================================================
 GET FOLLOWING
=========================================================
*/

app.get(
    "/api/users/:userId/following",
    requireAuthentication,
    (req, res) => {
        try {
            const users = loadUsers();

            const targetUser = findUserById(
                users,
                req.params.userId
            );

            if (!targetUser) {
                return res.status(404).json({
                    success: false,
                    message: "Member not found."
                });
            }

            if (
                targetUser.id !== req.userId &&
                targetUser.accountVisibility === "private"
            ) {
                return res.status(403).json({
                    success: false,
                    message: "This account is private."
                });
            }

            const followingIds = Array.isArray(
                targetUser.following
            )
                ? targetUser.following
                : [];

            const following = followingIds
                .map(id => findUserById(users, id))
                .filter(user => user && user.verified)
                .map(user => ({
                    id: user.id,
                    fullName: user.fullName,
                    profilePhoto: user.profilePhoto || "",
                    generation: user.generation,
                    generationBadge: user.generationBadge
                }));

            return res.json({
                success: true,
                count: following.length,
                following
            });

        } catch (error) {
            return sendServerError(
                res,
                error,
                "Could not retrieve following members."
            );
        }
    }
);

/*
=========================================================
 POSTS API — CREATE POST
=========================================================
*/

app.post("/api/posts", requireAuthentication, (req, res) => {
    try {
        const content = safeString(req.body.content, 5000);
        const imageUrl = safeString(req.body.imageUrl, 2000);

        if (!content && !imageUrl) {
            return res.status(400).json({
                success: false,
                message: "A post must contain text or an image."
            });
        }

        if (
            imageUrl &&
            !/^https?:\/\/\S+$/i.test(imageUrl) &&
            !imageUrl.startsWith("/uploads/")
        ) {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid image URL."
            });
        }

        const users = loadUsers();
        const user = findUserById(users, req.userId);

        if (!user || !user.verified) {
            return res.status(403).json({
                success: false,
                message: "A verified account is required to post."
            });
        }

        const posts = loadPosts();
        const timestamp = nowIso();

        const post = {
            id: createId(),
            authorId: user.id,
            authorName: user.fullName,
            authorPhoto: user.profilePhoto || "",
            generation: user.generation,

            content,
            imageUrl,

            likes: [],
            comments: [],

            createdAt: timestamp,
            updatedAt: timestamp,
            deletedAt: null
        };

        posts.unshift(post);
        savePosts(posts);

        if (!Array.isArray(user.posts)) {
            user.posts = [];
        }

        user.posts.unshift(post.id);
        user.updatedAt = timestamp;

        saveUsers(users);

        return res.status(201).json({
            success: true,
            message: "Your post has been published.",
            post
        });

    } catch (error) {
        return sendServerError(
            res,
            error,
            "Could not create your post."
        );
    }
});

/*
=========================================================
 POSTS API — GET FEED
=========================================================
*/

app.get("/api/posts", requireAuthentication, (req, res) => {
    try {
        const users = loadUsers();
        const posts = loadPosts();

        const currentUser = findUserById(
            users,
            req.userId
        );

        if (!currentUser) {
            return res.status(404).json({
                success: false,
                message: "Account not found."
            });
        }

        const requestedGeneration =
            safeString(req.query.generation, 100);

        const authorId =
            safeString(req.query.authorId, 100);

        const limitValue = Number.parseInt(
            req.query.limit || "20",
            10
        );

        const offsetValue = Number.parseInt(
            req.query.offset || "0",
            10
        );

        const limit = Number.isFinite(limitValue)
            ? Math.min(Math.max(limitValue, 1), 50)
            : 20;

        const offset = Number.isFinite(offsetValue)
            ? Math.max(offsetValue, 0)
            : 0;

        let visiblePosts = posts.filter(post => {
            if (post.deletedAt) {
                return false;
            }

            const author = findUserById(
                users,
                post.authorId
            );

            if (!author || !author.verified) {
                return false;
            }

            // Authors can see their own posts.
            if (
                author.id !== currentUser.id &&
                author.accountVisibility === "private"
            ) {
                return false;
            }

            if (
                requestedGeneration &&
                post.generation !== requestedGeneration
            ) {
                return false;
            }

            if (
                authorId &&
                post.authorId !== authorId
            ) {
                return false;
            }

            return true;
        });

        visiblePosts.sort((a, b) =>
            Date.parse(b.createdAt) -
            Date.parse(a.createdAt)
        );

        const total = visiblePosts.length;

        const page = visiblePosts.slice(
            offset,
            offset + limit
        );

        const result = page.map(post => {
            const author = findUserById(
                users,
                post.authorId
            );

            const likes = Array.isArray(post.likes)
                ? post.likes
                : [];

            const comments = Array.isArray(post.comments)
                ? post.comments
                : [];

            return {
                ...post,

                authorName: author
                    ? author.fullName
                    : post.authorName,

                authorPhoto: author
                    ? author.profilePhoto || ""
                    : post.authorPhoto || "",

                likesCount: likes.length,

                likedByMe: likes.includes(req.userId),

                commentsCount: comments.length
            };
        });

        return res.json({
            success: true,
            total,
            limit,
            offset,
            posts: result
        });

    } catch (error) {
        return sendServerError(
            res,
            error,
            "Could not retrieve posts."
        );
    }
});

/*
=========================================================
 POSTS API — GET SINGLE POST
=========================================================
*/

app.get(
    "/api/posts/:postId",
    requireAuthentication,
    (req, res) => {
        try {
            const users = loadUsers();
            const posts = loadPosts();

            const post = posts.find(item =>
                item.id === req.params.postId &&
                !item.deletedAt
            );

            if (!post) {
                return res.status(404).json({
                    success: false,
                    message: "Post not found."
                });
            }

            const author = findUserById(
                users,
                post.authorId
            );

            if (!author || !author.verified) {
                return res.status(404).json({
                    success: false,
                    message: "Post not found."
                });
            }

            if (
                author.id !== req.userId &&
                author.accountVisibility === "private"
            ) {
                return res.status(403).json({
                    success: false,
                    message: "This post is not available to you."
                });
            }

            const likes = Array.isArray(post.likes)
                ? post.likes
                : [];

            const comments = Array.isArray(post.comments)
                ? post.comments
                : [];

            return res.json({
                success: true,

                post: {
                    ...post,

                    authorName: author.fullName,
                    authorPhoto: author.profilePhoto || "",

                    likesCount: likes.length,
                    likedByMe: likes.includes(req.userId),

                    commentsCount: comments.length
                }
            });

        } catch (error) {
            return sendServerError(
                res,
                error,
                "Could not retrieve the post."
            );
        }
    }
);

/*
=========================================================
 POSTS API — LIKE POST
=========================================================
*/

app.post(
    "/api/posts/:postId/like",
    requireAuthentication,
    (req, res) => {
        try {
            const posts = loadPosts();

            const post = posts.find(item =>
                item.id === req.params.postId &&
                !item.deletedAt
            );

            if (!post) {
                return res.status(404).json({
                    success: false,
                    message: "Post not found."
                });
            }

            const users = loadUsers();

            const author = findUserById(
                users,
                post.authorId
            );

            if (!author || !author.verified) {
                return res.status(404).json({
                    success: false,
                    message: "Post not found."
                });
            }

            if (
                author.id !== req.userId &&
                author.accountVisibility === "private"
            ) {
                return res.status(403).json({
                    success: false,
                    message: "This post is not available to you."
                });
            }

            if (!Array.isArray(post.likes)) {
                post.likes = [];
            }

            if (!post.likes.includes(req.userId)) {
                post.likes.push(req.userId);
            }

            post.updatedAt = nowIso();

            savePosts(posts);

            return res.json({
                success: true,
                message: "Post liked.",
                likesCount: post.likes.length,
                likedByMe: true
            });

        } catch (error) {
            return sendServerError(
                res,
                error,
                "Could not like this post."
            );
        }
    }
);

/*
=========================================================
 POSTS API — UNLIKE POST
=========================================================
*/

app.delete(
    "/api/posts/:postId/like",
    requireAuthentication,
    (req, res) => {
        try {
            const posts = loadPosts();

            const post = posts.find(item =>
                item.id === req.params.postId &&
                !item.deletedAt
            );

            if (!post) {
                return res.status(404).json({
                    success: false,
                    message: "Post not found."
                });
            }

            const users = loadUsers();

            const author = findUserById(
                users,
                post.authorId
            );

            if (!author || !author.verified) {
                return res.status(404).json({
                    success: false,
                    message: "Post not found."
                });
            }

            if (
                author.id !== req.userId &&
                author.accountVisibility === "private"
            ) {
                return res.status(403).json({
                    success: false,
                    message: "This post is not available to you."
                });
            }

            post.likes = (
                Array.isArray(post.likes)
                    ? post.likes
                    : []
            ).filter(id => id !== req.userId);

            post.updatedAt = nowIso();

            savePosts(posts);

            return res.json({
                success: true,
                message: "Post unliked.",
                likesCount: post.likes.length,
                likedByMe: false
            });

        } catch (error) {
            return sendServerError(
                res,
                error,
                "Could not unlike this post."
            );
        }
    }
);

/*
=========================================================
 POSTS API — ADD COMMENT
=========================================================
*/

app.post(
    "/api/posts/:postId/comments",
    requireAuthentication,
    (req, res) => {
        try {
            const content = safeString(
                req.body.content,
                2000
            );

            if (!content) {
                return res.status(400).json({
                    success: false,
                    message: "Write a comment first."
                });
            }

            const posts = loadPosts();

            const post = posts.find(item =>
                item.id === req.params.postId &&
                !item.deletedAt
            );

            if (!post) {
                return res.status(404).json({
                    success: false,
                    message: "Post not found."
                });
            }

            const users = loadUsers();

            const currentUser = findUserById(
                users,
                req.userId
            );

            const author = findUserById(
                users,
                post.authorId
            );

            if (
                !currentUser ||
                !currentUser.verified ||
                !author ||
                !author.verified
            ) {
                return res.status(404).json({
                    success: false,
                    message: "Post not found."
                });
            }

            if (
                author.id !== req.userId &&
                author.accountVisibility === "private"
            ) {
                return res.status(403).json({
                    success: false,
                    message: "This post is not available to you."
                });
            }

            if (!Array.isArray(post.comments)) {
                post.comments = [];
            }

            const comment = {
                id: createId(),

                postId: post.id,
                authorId: currentUser.id,
                authorName: currentUser.fullName,
                authorPhoto: currentUser.profilePhoto || "",

                content,

                createdAt: nowIso()
            };

            post.comments.push(comment);
            post.updatedAt = nowIso();

            savePosts(posts);

            return res.status(201).json({
                success: true,
                message: "Comment added.",
                comment,
                commentsCount: post.comments.length
            });

        } catch (error) {
            return sendServerError(
                res,
                error,
                "Could not add your comment."
            );
        }
    }
);

/*
=========================================================
 POSTS API — DELETE COMMENT
=========================================================
*/

app.delete(
    "/api/posts/:postId/comments/:commentId",
    requireAuthentication,
    (req, res) => {
        try {
            const posts = loadPosts();

            const post = posts.find(item =>
                item.id === req.params.postId &&
                !item.deletedAt
            );

            if (!post) {
                return res.status(404).json({
                    success: false,
                    message: "Post not found."
                });
            }

            const comments = Array.isArray(post.comments)
                ? post.comments
                : [];

            const comment = comments.find(item =>
                item.id === req.params.commentId
            );

            if (!comment) {
                return res.status(404).json({
                    success: false,
                    message: "Comment not found."
                });
            }

            if (
                comment.authorId !== req.userId &&
                post.authorId !== req.userId
            ) {
                return res.status(403).json({
                    success: false,
                    message:
                        "You may delete only your own comments or comments on your own posts."
                });
            }

            post.comments = comments.filter(
                item => item.id !== req.params.commentId
            );

            post.updatedAt = nowIso();

            savePosts(posts);

            return res.json({
                success: true,
                message: "Comment deleted.",
                commentsCount: post.comments.length
            });

        } catch (error) {
            return sendServerError(
                res,
                error,
                "Could not delete the comment."
            );
        }
    }
);

/*
=========================================================
 POSTS API — DELETE POST
=========================================================
*/

app.delete(
    "/api/posts/:postId",
    requireAuthentication,
    (req, res) => {
        try {
            const posts = loadPosts();

            const postIndex = posts.findIndex(item =>
                item.id === req.params.postId &&
                !item.deletedAt
            );

            if (postIndex === -1) {
                return res.status(404).json({
                    success: false,
                    message: "Post not found."
                });
            }

            const post = posts[postIndex];

            if (post.authorId !== req.userId) {
                return res.status(403).json({
                    success: false,
                    message:
                        "You can delete only your own posts."
                });
            }

            /*
             * Soft deletion preserves the record instead
             * of immediately destroying it.
             */
            post.deletedAt = nowIso();
            post.updatedAt = nowIso();

            savePosts(posts);

            const users = loadUsers();

            const author = findUserById(
                users,
                req.userId
            );

            if (author && Array.isArray(author.posts)) {
                author.posts = author.posts.filter(
                    id => id !== post.id
                );

                author.updatedAt = nowIso();

                saveUsers(users);
            }

            return res.json({
                success: true,
                message: "Your post has been deleted."
            });

        } catch (error) {
            return sendServerError(
                res,
                error,
                "Could not delete your post."
            );
        }
    }
);

/* =====================================================
   1. AUTOMATICALLY APPLY PENDING NAME CHANGES
========================================================
*/

function applyPendingNameChangeIfDue(user, users) {
    if (!user || !user.pendingNameChange) {
        return false;
    }

    const pending = user.pendingNameChange;

    const effectiveTime = new Date(pending.effectiveAt).getTime();

    if (!Number.isFinite(effectiveTime)) {
        return false;
    }

    if (Date.now() < effectiveTime) {
        return false;
    }

    const newName = safeString(pending.newName, 100).trim();

    if (!newName) {
        user.pendingNameChange = null;
        saveUsers(users);
        return false;
    }

    const history = Array.isArray(user.nameChangeHistory)
        ? user.nameChangeHistory
        : [];

    const currentYearAgo = Date.now() - NAME_CHANGE_WINDOW_MS;

    const recentChanges = history.filter((entry) => {
        const changeTime = new Date(entry.changedAt).getTime();

        return (
            Number.isFinite(changeTime) &&
            changeTime >= currentYearAgo
        );
    });

    /*
       Check the name-change limit again when the change
       becomes effective.
    */

    if (recentChanges.length >= 2) {
        user.pendingNameChange = null;
        user.nameChangeHistory = recentChanges;

        saveUsers(users);

        return false;
    }

    const oldName = user.fullName;

    user.fullName = newName;

    recentChanges.push({
        oldName: oldName,
        newName: newName,
        changedAt: nowIso()
    });

    user.nameChangeHistory = recentChanges;
    user.pendingNameChange = null;
    user.updatedAt = nowIso();

    saveUsers(users);

    return true;
}


/* =====================================================
   2. CHECK AND APPLY A USER'S PENDING NAME CHANGE
===================================================== */

app.post(
    "/api/account/apply-pending-name-change",
    requireAuthentication,
    (req, res) => {
        try {
            const users = loadUsers();

            const user = findUserById(users, req.userId);

            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: "Account not found."
                });
            }

            const changed = applyPendingNameChangeIfDue(
                user,
                users
            );

            const refreshedUsers = loadUsers();

            const refreshedUser = findUserById(
                refreshedUsers,
                req.userId
            );

            return res.json({
                success: true,
                changed: changed,
                message: changed
                    ? "Your scheduled name change has been applied."
                    : "No name change is currently due.",
                user: publicUser(refreshedUser || user)
            });
        } catch (error) {
            return sendServerError(
                res,
                error,
                "Unable to apply the pending name change."
            );
        }
    }
);


/* =====================================================
   3. REQUEST DORMANT-ACCOUNT REACTIVATION CODE
===================================================== */

app.post("/api/reactivate/request", (req, res) => {
    try {
        const userId = safeString(req.body.userId, 100).trim();

        if (!userId) {
            return res.status(400).json({
                success: false,
                message: "User ID is required."
            });
        }

        const users = loadUsers();

        const user = findUserById(users, userId);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "Account not found."
            });
        }

        if (!user.verified) {
            return res.status(403).json({
                success: false,
                message: "Complete your original account verification first."
            });
        }

        /*
           Use the verification method already chosen
           by the user during registration.
        */

        const method = user.verificationMethod === "sms"
            ? "sms"
            : "email";

        const verificationCode = String(
            crypto.randomInt(100000, 1000000)
        );

        user.reactivationCode = verificationCode;

        user.reactivationCodeExpires = new Date(
            Date.now() + VERIFICATION_DURATION_MS
        ).toISOString();

        user.reactivationRequestedAt = nowIso();

        saveUsers(users);

        /*
           Development mode only:
           No real SMS or email is sent unless a delivery
           provider is configured separately.
        */

        if (NODE_ENV !== "production") {
            console.log(
                `[REACTIVATION CODE] User ${user.id}: ${verificationCode}`
            );
        }

        return res.json({
            success: true,
            message: NODE_ENV === "production"
                ? "If account details match, a reactivation code will be sent using your registered verification method."
                : "Development reactivation code generated. Check the backend terminal.",
            userId: user.id,
            verificationMethod: method,
            expiresInSeconds: VERIFICATION_DURATION_MS / 1000
        });
    } catch (error) {
        return sendServerError(
            res,
            error,
            "Unable to request account reactivation."
        );
    }
});


/* =====================================================
   4. VERIFY REACTIVATION CODE
===================================================== */

app.post("/api/reactivate/verify", (req, res) => {
    try {
        const userId = safeString(req.body.userId, 100).trim();

        const code = safeString(
            req.body.code || req.body.verificationCode,
            20
        ).trim();

        if (!userId || !/^\d{6}$/.test(code)) {
            return res.status(400).json({
                success: false,
                message: "A valid user ID and six-digit code are required."
            });
        }

        const users = loadUsers();

        const user = findUserById(users, userId);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "Account not found."
            });
        }

        if (!user.verified) {
            return res.status(403).json({
                success: false,
                message: "This account has not completed registration verification."
            });
        }

        if (!user.reactivationCode || !user.reactivationCodeExpires) {
            return res.status(400).json({
                success: false,
                message: "Request a new reactivation code first."
            });
        }

        const expiresAt = new Date(
            user.reactivationCodeExpires
        ).getTime();

        if (
            !Number.isFinite(expiresAt) ||
            Date.now() > expiresAt
        ) {
            delete user.reactivationCode;
            delete user.reactivationCodeExpires;

            saveUsers(users);

            return res.status(400).json({
                success: false,
                message: "The reactivation code has expired. Request another code."
            });
        }

        if (user.reactivationCode !== code) {
            return res.status(400).json({
                success: false,
                message: "Incorrect reactivation code."
            });
        }

        /*
           Successful verification:
           - Clear the one-time code.
           - Reactivate the verified account.
           - Record activity.
           - Create a fresh authenticated session.
        */

        delete user.reactivationCode;
        delete user.reactivationCodeExpires;
        delete user.reactivationRequestedAt;

        user.lastActiveAt = nowIso();
        user.updatedAt = nowIso();

        const session = createSession(user);

        saveUsers(users);

        return res.json({
            success: true,
            message: "Your account has been reactivated successfully.",
            token: session.token,
            expiresAt: session.expiresAt,
            user: publicUser(user),
            redirect: "generations.html"
        });
    } catch (error) {
        return sendServerError(
            res,
            error,
            "Unable to verify account reactivation."
        );
    }
});


/* =====================================================
   5. CHANGE PASSWORD
===================================================== */

app.patch(
    "/api/account/password",
    requireAuthentication,
    async (req, res) => {
        try {
            const currentPassword = safeString(
                req.body.currentPassword,
                200
            );

            const newPassword = safeString(
                req.body.newPassword,
                200
            );

            if (!currentPassword || !newPassword) {
                return res.status(400).json({
                    success: false,
                    message: "Current password and new password are required."
                });
            }

            if (!isValidPassword(newPassword)) {
                return res.status(400).json({
                    success: false,
                    message: "The new password does not meet the password requirements."
                });
            }

            if (currentPassword === newPassword) {
                return res.status(400).json({
                    success: false,
                    message: "Your new password must be different from your current password."
                });
            }

            const users = loadUsers();

            const user = findUserById(users, req.userId);

            if (!user) {
                return res.status(404).json({
                    success: false,
                    message: "Account not found."
                });
            }

            const storedHash = user.passwordHash || user.password;

            if (!storedHash) {
                return res.status(400).json({
                    success: false,
                    message: "This account's password cannot be verified."
                });
            }

            const passwordMatches = await bcrypt.compare(
                currentPassword,
                storedHash
            );

            if (!passwordMatches) {
                return res.status(401).json({
                    success: false,
                    message: "Your current password is incorrect."
                });
            }

            user.passwordHash = await bcrypt.hash(
                newPassword,
                12
            );

            delete user.password;

            user.passwordChangedAt = nowIso();
            user.updatedAt = nowIso();

            saveUsers(users);

            /*
               Revoke every session after a password change.
               The user must log in again using the new password.
            */

            const sessions = loadSessions().filter(
                (session) => session.userId !== user.id
            );

            saveSessions(sessions);

            return res.json({
                success: true,
                message: "Password changed successfully. Please log in again using your new password.",
                requireLogin: true
            });
        } catch (error) {
            return sendServerError(
                res,
                error,
                "Unable to change your password."
            );
        }
    }
);


/* =====================================================
   6. VIEW ACTIVE SESSION INFORMATION
===================================================== */

app.get(
    "/api/security/sessions",
    requireAuthentication,
    (req, res) => {
        try {
            const sessions = loadSessions();

            const userSessions = sessions
                .filter((session) => {
                    return (
                        session.userId === req.userId &&
                        new Date(session.expiresAt).getTime() > Date.now()
                    );
                })
                .map((session) => ({
                    current: session.token === req.sessionToken,
                    createdAt: session.createdAt || null,
                    expiresAt: session.expiresAt
                }));

            return res.json({
                success: true,
                sessions: userSessions
            });
        } catch (error) {
            return sendServerError(
                res,
                error,
                "Unable to load session information."
            );
        }
    }
);


/* =====================================================
   7. LOG OUT OF ALL DEVICES
===================================================== */

app.post(
    "/api/security/logout-all",
    requireAuthentication,
    (req, res) => {
        try {
            const sessions = loadSessions();

            const remainingSessions = sessions.filter(
                (session) => session.userId !== req.userId
            );

            saveSessions(remainingSessions);

            return res.json({
                success: true,
                message: "You have been logged out of all devices. Please log in again.",
                requireLogin: true
            });
        } catch (error) {
            return sendServerError(
                res,
                error,
                "Unable to log out of all devices."
            );
        }
    }
);

/* =====================================================
   1. HANDLE UNKNOWN API ROUTES
===================================================== */

app.use((req, res) => {
    return res.status(404).json({
        success: false,
        message: "The requested endpoint was not found.",
        path: req.originalUrl,
        method: req.method
    });
});


/* =====================================================
   2. CENTRALIZED ERROR HANDLER
===================================================== */

app.use((error, req, res, next) => {
    if (res.headersSent) {
        return next(error);
    }

    console.error(
        "[SERVER ERROR]",
        req.method,
        req.originalUrl,
        error && error.stack
            ? error.stack
            : error
    );

    /*
       Handle malformed JSON requests.
    */

    if (
        error instanceof SyntaxError &&
        error.status === 400 &&
        Object.prototype.hasOwnProperty.call(error, "body")
    ) {
        return res.status(400).json({
            success: false,
            message: "Invalid JSON. Check the request body and try again."
        });
    }

    /*
       Handle oversized request bodies.
    */

    if (error.status === 413) {
        return res.status(413).json({
            success: false,
            message: "The uploaded content is too large."
        });
    }

    /*
       Do not expose internal error details to clients.
    */

    return res.status(500).json({
        success: false,
        message: "An unexpected server error occurred."
    });
});


/* =====================================================
   3. START THE GENE-RATIONS BACKEND
===================================================== */

const server = app.listen(PORT, "0.0.0.0", () => {
    console.log("");
    console.log("==========================================");
    console.log("       GENE-RATIONS BACKEND");
    console.log("==========================================");
    console.log("Status: Running");
    console.log("Port:", PORT);
    console.log("Local URL: http://localhost:" + PORT);
    console.log("Health check: http://localhost:" + PORT + "/api/health");
    console.log("Posts API: http://localhost:" + PORT + "/api/posts");
    console.log("==========================================");
    console.log("");
});


/* =====================================================
   4. HANDLE SERVER STARTUP ERRORS
===================================================== */

server.on("error", (error) => {
    if (error.code === "EADDRINUSE") {
        console.error(
            "ERROR: Port " + PORT + " is already in use."
        );

        console.error(
            "Stop the other server before starting Gene-rations again."
        );
    } else if (error.code === "EACCES") {
        console.error(
            "ERROR: Permission denied when opening port " + PORT + "."
        );
    } else {
        console.error(
            "SERVER STARTUP ERROR:",
            error.message
        );
    }

    process.exitCode = 1;
});