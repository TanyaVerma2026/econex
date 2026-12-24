// =====================================
// ECONEX DEMO SOCIAL MEDIA ICONS
// =====================================

const ECONEX_SOCIAL_LINKS = {
    Instagram: "https://www.instagram.com/",
    Facebook: "https://www.facebook.com/",
    LinkedIn: "https://www.linkedin.com/",
    YouTube: "https://www.youtube.com/",
    X: "https://x.com/",
    WhatsApp: "https://www.whatsapp.com/"
};

const SOCIAL_ICONS = {
    Instagram: "◎",
    Facebook: "f",
    LinkedIn: "in",
    YouTube: "▶",
    X: "𝕏",
    WhatsApp: "◉"
};

document.querySelectorAll("[data-social-links]").forEach(container => {

    container.innerHTML = "";

    Object.entries(ECONEX_SOCIAL_LINKS).forEach(([name, url]) => {

        const link = document.createElement("a");

        link.href = url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";

        link.className = `social-icon social-${name.toLowerCase()}`;

        link.textContent = SOCIAL_ICONS[name];

        link.setAttribute("aria-label", `${name} website`);
        link.setAttribute("title", name);

        container.appendChild(link);

    });

});