import { auth, db } from "./firebase-config.js";
import {
    createUserWithEmailAndPassword, signInWithEmailAndPassword,
    updateProfile, signOut, sendEmailVerification,
    GoogleAuthProvider, signInWithPopup
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import {
    doc, setDoc, getDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

const ADMIN_UID = "Wxv6OwW2YpNMlgEAkSq4cI9kDEn1";
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

const disposableDomains = new Set([
    "mailinator.com", "yopmail.com", "guerrillamail.com",
    "10minutemail.com", "tempmail.com", "temp-mail.org",
    "throwawaymail.com", "getnada.com", "sharklasers.com",
    "maildrop.cc", "dispostable.com", "fakeinbox.com"
]);

function isDisposableEmail(email) {
    const domain = (email.split("@")[1] || "").toLowerCase();
    return disposableDomains.has(domain);
}

function getFriendlyError(code) {
    const errors = {
        "auth/email-already-in-use": "This email is already registered.",
        "auth/invalid-email": "Please enter a valid email address.",
        "auth/weak-password": "Please choose a stronger password.",
        "auth/invalid-credential": "Incorrect email or password.",
        "auth/user-not-found": "No account found with this email.",
        "auth/wrong-password": "Incorrect password.",
        "auth/too-many-requests": "Too many attempts. Please try again later.",
        "auth/network-request-failed": "Network error. Check your internet connection.",
        "auth/operation-not-allowed": "Enable this sign-in method in Firebase Authentication.",
        "auth/popup-closed-by-user": "Google sign-in was cancelled.",
        "auth/popup-blocked": "Allow pop-ups for this website and try again."
    };
    return errors[code] || "Something went wrong. Please try again.";
}

async function ensureResidentProfile(user, preferredName = "") {
    const userRef = doc(db, "users", user.uid);
    const existing = await getDoc(userRef);
    if (existing.exists()) return existing.data();

    const name = preferredName || user.displayName || (user.email || "Resident").split("@")[0];
    await setDoc(userRef, {
        uid: user.uid,
        name,
        email: user.email || "",
        role: "resident",
        createdAt: serverTimestamp()
    });
    return { uid: user.uid, name, email: user.email || "", role: "resident" };
}

async function routeUser(user, message) {
    if (user.uid === ADMIN_UID) {
        message.textContent = "Admin login successful!";
        window.location.href = "admin.html";
        return;
    }
    if (!user.emailVerified) {
        try { await sendEmailVerification(user); } catch (error) { console.warn(error); }
        await signOut(auth);
        message.textContent = "Please verify your email using the link sent to your inbox, then log in again.";
        return;
    }
    const profileSnapshot = await getDoc(doc(db, "users", user.uid));
    if (!profileSnapshot.exists()) {
        await signOut(auth);
        message.textContent = "User profile not found. Contact the administrator.";
        return;
    }
    const profile = profileSnapshot.data();
    if (profile.role === "collector") {
        if (profile.active === false) {
            await signOut(auth);
            message.textContent = "Your collector account is inactive. Contact the administrator.";
            return;
        }
        window.location.href = "collector.html";
    } else if (profile.role === "resident") {
        window.location.href = "dashboard.html";
    } else {
        await signOut(auth);
        message.textContent = "Access denied. Your account role is not recognized.";
    }
}

// Email/password registration
const registerForm = document.getElementById("registerForm");
if (registerForm) {
    registerForm.addEventListener("submit", async event => {
        event.preventDefault();
        const name = document.getElementById("name").value.trim();
        const email = document.getElementById("registerEmail").value.trim().toLowerCase();
        const password = document.getElementById("registerPassword").value;
        const confirmPassword = document.getElementById("confirmPassword").value;
        const message = document.getElementById("registerMessage");
        const button = registerForm.querySelector('button[type="submit"]');

        if (!name || !email || !password || !confirmPassword) {
            message.textContent = "Please fill in all required fields."; return;
        }
        if (isDisposableEmail(email)) {
            message.textContent = "Disposable email providers are not accepted. Please use an email you control."; return;
        }
        if (password !== confirmPassword) {
            message.textContent = "Passwords do not match."; return;
        }
        if (password.length < 8) {
            message.textContent = "Use a password with at least 8 characters."; return;
        }

        button.disabled = true;
        try {
            message.textContent = "Creating your account...";
            const credential = await createUserWithEmailAndPassword(auth, email, password);
            await updateProfile(credential.user, { displayName: name });
            await setDoc(doc(db, "users", credential.user.uid), {
                uid: credential.user.uid, name, email, role: "resident",
                createdAt: serverTimestamp()
            });
            await sendEmailVerification(credential.user);
            await signOut(auth);
            message.textContent = "Account created. Check your inbox (and spam folder), verify your email, then log in.";
        } catch (error) {
            console.error("Registration error:", error);
            message.textContent = getFriendlyError(error.code);
        } finally {
            button.disabled = false;
        }
    });
}

// Email/password login
const loginForm = document.getElementById("loginForm");
if (loginForm) {
    loginForm.addEventListener("submit", async event => {
        event.preventDefault();
        const email = document.getElementById("loginEmail").value.trim().toLowerCase();
        const password = document.getElementById("loginPassword").value;
        const message = document.getElementById("loginMessage");
        const button = loginForm.querySelector('button[type="submit"]');
        button.disabled = true;
        try {
            message.textContent = "Logging in...";
            const credential = await signInWithEmailAndPassword(auth, email, password);
            await credential.user.reload();
            await routeUser(auth.currentUser, message);
        } catch (error) {
            console.error("Login error:", error);
            message.textContent = getFriendlyError(error.code);
        } finally {
            button.disabled = false;
        }
    });
}

// Google sign-in buttons on both login and registration pages
document.querySelectorAll("[data-google-signin]").forEach(button => {
    button.addEventListener("click", async () => {
        const message = document.getElementById(
            document.getElementById("loginMessage") ? "loginMessage" : "registerMessage"
        );
        button.disabled = true;
        try {
            if (message) message.textContent = "Connecting to Google...";
            const credential = await signInWithPopup(auth, googleProvider);
            if (credential.user.uid !== ADMIN_UID) {
                await ensureResidentProfile(credential.user);
            }
            await routeUser(credential.user, message || { set textContent(v) {} });
        } catch (error) {
            console.error("Google sign-in error:", error);
            if (message) message.textContent = getFriendlyError(error.code);
        } finally {
            button.disabled = false;
        }
    });
});
