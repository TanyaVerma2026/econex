// Add the official EcoNex profile URLs below when they are available.
// Empty URLs are intentionally not rendered; no fake profile links are created.
const ECONEX_SOCIAL_LINKS = {
    Instagram: "",
    Facebook: "",
    LinkedIn: "",
    YouTube: ""
};

document.querySelectorAll("[data-social-links]").forEach(container => {
    const active = Object.entries(ECONEX_SOCIAL_LINKS)
        .filter(([, url]) => /^https:\/\/(www\.)?(instagram\.com|facebook\.com|linkedin\.com|youtube\.com)\//i.test(url));
    if (!active.length) {
        const note = document.createElement("span");
        note.className = "social-links-pending";
        note.textContent = "EcoNex social profiles coming soon";
        container.appendChild(note);
        return;
    }
    const title = document.createElement("span");
    title.textContent = "Connect with EcoNex";
    container.appendChild(title);
    const icons = { Instagram: "◎", Facebook: "f", LinkedIn: "in", YouTube: "▶" };
    active.forEach(([name, url]) => {
        const link = document.createElement("a");
        link.href = url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = `${icons[name] || "•"} ${name}`;
        link.setAttribute("aria-label", `EcoNex on ${name}`);
        container.appendChild(link);
    });
});
