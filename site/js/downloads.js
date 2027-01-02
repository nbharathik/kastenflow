// The downloads: each link leads straight to its file of the latest release. The files carry the version in their names, so GitHub is
// asked for it once the links come near. Until then, and wherever that fails, they lead to the page of the release.

/** The visitor's system, when it is one KastenFlow runs on. */
export function systemOf({ userAgent = "", userAgentData, platform = "" }) {
  const agent = userAgent.toLowerCase();
  const name = (userAgentData?.platform || platform).toLowerCase();
  if (/android|iphone|ipad|ipod|mobile/.test(agent)) return null;
  if (name.startsWith("win") || agent.includes("windows")) return "windows";
  if (name.startsWith("mac") || agent.includes("mac os")) return "mac";
  if (name.includes("linux") || agent.includes("linux")) return "linux";
  return null;
}

/** Puts the files of `release`, as GitHub describes it, behind the links that name how theirs ends. */
export function linkFiles(section, release) {
  const from = `https://github.com/${section.dataset.release}/releases/download/`;
  const files = (release.assets ?? []).filter((file) => file.browser_download_url?.startsWith(from));
  for (const link of section.querySelectorAll("[data-file]")) {
    const file = files.find(({ name }) => name.endsWith(link.dataset.file));
    if (file) link.href = file.browser_download_url;
  }
  const version = /^v(\d+\.\d+\.\d+)$/.exec(release.tag_name ?? "")?.[1];
  if (version) section.querySelector("[data-version]").textContent = `Version ${version}`;
}

export function setupDownloads(section = document.querySelector("[data-release]")) {
  const mine = section.querySelector(`[data-os="${systemOf(navigator)}"]`);
  mine?.classList.add("is-you");
  mine?.parentElement.classList.add("has-you");

  const ask = async () => {
    try {
      const answer = await fetch(`https://api.github.com/repos/${section.dataset.release}/releases/latest`);
      if (answer.ok) linkFiles(section, await answer.json());
    } catch {
      // The links lead to the release's page, as they did.
    }
  };
  if (!("IntersectionObserver" in window)) return ask();
  const near = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      near.disconnect();
      ask();
    },
    { rootMargin: "100% 0px" },
  );
  near.observe(section);
}
