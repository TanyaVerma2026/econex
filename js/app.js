
import { db } from "./firebase-config.js";

import {
    collection,
    addDoc,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

console.log("EcoNex website loaded successfully!");

document.addEventListener("DOMContentLoaded", () => {

    console.log("Welcome to EcoNex!");

    const feedbackForm = document.getElementById("landingFeedbackForm");
    const feedbackStatus = document.getElementById("landingFeedbackStatus");
    const feedbackButton = feedbackForm?.querySelector('button[type="submit"]');

    if (!feedbackForm) return;

    feedbackForm.addEventListener("submit", async (event) => {

        event.preventDefault();

        const name = document.getElementById("feedbackName").value.trim();
        const email = document.getElementById("feedbackEmail").value.trim();
        const message = document.getElementById("feedbackMessage").value.trim();

        if (!name || !email || !message) {
            feedbackStatus.textContent = "Please fill in all fields.";
            return;
        }

        if (message.length < 5 || message.length > 1000) {
            feedbackStatus.textContent = "Feedback must be between 5 and 1000 characters.";
            return;
        }

        try {

            feedbackButton.disabled = true;
            feedbackButton.textContent = "Submitting...";

            await addDoc(collection(db, "feedback"), {
                name: name,
                email: email,
                message: message,
                status: "new",
                createdAt: serverTimestamp()
            });

            feedbackStatus.textContent =
                "Thank you! Your feedback has been submitted successfully.";

            feedbackStatus.style.color = "#315c40";

            feedbackForm.reset();

        } catch (error) {

            console.error("Feedback submission error:", error);

            feedbackStatus.textContent =
                "Unable to submit feedback. Please try again.";

            feedbackStatus.style.color = "#b42318";

        } finally {

            feedbackButton.disabled = false;
            feedbackButton.textContent = "Submit Feedback →";

        }

    });

});
