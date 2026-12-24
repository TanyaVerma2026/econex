
import { auth } from "./firebase-config.js";

import {
    sendPasswordResetEmail
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";


const forgotPasswordForm = document.getElementById(
    "forgotPasswordForm"
);

const resetEmail = document.getElementById("resetEmail");
const resetButton = document.getElementById("resetButton");
const resetMessage = document.getElementById("resetMessage");


forgotPasswordForm.addEventListener("submit", async (event) => {

    event.preventDefault();

    const email = resetEmail.value.trim();

    if (!email) {
        resetMessage.textContent = "Please enter your email address.";
        resetMessage.style.color = "#dc3545";
        return;
    }

    resetButton.disabled = true;
    resetButton.textContent = "Sending...";

    resetMessage.textContent = "";

    try {

        await sendPasswordResetEmail(auth, email);

        resetMessage.textContent =
            "If an account exists for this email, a password reset link has been sent. Please check your inbox and spam folder.";

        resetMessage.style.color = "#18864b";

        forgotPasswordForm.reset();

    } catch (error) {

        console.error("Password reset error:", error);

        if (
            error.code === "auth/invalid-email"
        ) {
            resetMessage.textContent =
                "Please enter a valid email address.";

        } else if (
            error.code === "auth/too-many-requests"
        ) {
            resetMessage.textContent =
                "Too many attempts. Please try again later.";

        } else {
            resetMessage.textContent =
                "Unable to send reset email. Please try again.";
        }

        resetMessage.style.color = "#dc3545";

    } finally {

        resetButton.disabled = false;
        resetButton.textContent = "Send Reset Link";

    }

});
