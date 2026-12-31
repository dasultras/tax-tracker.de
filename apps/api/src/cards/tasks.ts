import { taskCard } from "@tax-tracker/shared/contracts/cards";
import { annualForm } from "./annual";
import { app, el, externalLink, icon, main, refreshFailed, refreshOnVisible, row, success } from "./ui";

type Task = ReturnType<typeof taskCard.parse>;

function action(label: string, url: string) {
  if (!app.getHostCapabilities()?.serverTools) return el("p", "notice address", url);
  return el("div", "actions", externalLink(label, url, "primary"));
}

export async function showTask(initial: Task, signal: AbortSignal) {
  const name =
    "antraege" in initial ? "get_antraege" : "entries" in initial ? "get_bescheinigungen" : "get_profile_status";
  const args = "jahr" in initial ? { jahr: initial.jahr } : {};
  let current = initial;
  let busy = false;
  let dirty: (() => boolean) | undefined;
  await refreshOnVisible(signal, refresh);

  async function refresh(feedback = "") {
    if (busy || dirty?.()) return;
    busy = true;
    const tools = app.getHostCapabilities()?.serverTools;
    const result = tools && (await app.callServerTool({ name, arguments: args }).catch(() => null));
    busy = false;
    if (signal.aborted || dirty?.()) return;
    const fresh = taskCard.safeParse(result?.isError ? null : result?.structuredContent);
    if (fresh.success) current = fresh.data;
    const card = el("article");
    if ("antraege" in current) {
      const editable = fresh.success && result?.["_meta"]?.canWrite === true;
      dirty = annualForm(card, current, editable, signal, finish, feedback);
      function finish(text: string, saved?: Extract<Task, { antraege: object }>) {
        if (!saved) return refresh(text);
        current = saved;
        dirty = annualForm(card, saved, true, signal, finish, text);
      }
    } else if ("entries" in current) {
      const { entries, jahr, url, locked } = current;
      card.append(el("h2", "", `Bescheinigungen ${jahr}`));
      if (entries.length) {
        const rows = entries.slice(0, 5).map(({ titel, amountCent }) => row(titel, amountCent ?? "–"));
        card.append(el("p", "notice", success(`${entries.length} übernommen`)), el("dl", "line receipts", ...rows));
        if (entries.length > rows.length)
          card.append(el("p", "sub hint", `Und ${entries.length - rows.length} weitere`));
      }
      card.append(
        locked
          ? el("p", "notice", "Dieses Steuerjahr ist gesperrt.")
          : action(entries.length ? "Erneut abrufen" : "Bei ELSTER abrufen", url),
      );
    } else {
      const { profileComplete, hasCertificate, ericNoticeAcknowledged, setupUrl, profileUrl, certificateUrl } = current;
      const list = el("dl", "steps");
      for (const [label, done] of [
        ["Steuerprofil", profileComplete],
        ["ELSTER-Zertifikat", hasCertificate],
        ["Datenschutzhinweise", ericNoticeAcknowledged],
      ] as const) {
        const status = done ? success("Erledigt") : el("span", "inline sub", icon("open"), "Offen");
        list.append(el("div", "", el("dt", "", label), el("dd", "", status)));
      }
      card.append(el("h2", "", "Einrichtung"), list);
      if (setupUrl) card.append(action("Einrichtung fortsetzen", setupUrl));
      const links = el("div", "task-links");
      if (profileUrl) links.append(externalLink("Profil ändern", profileUrl));
      if (certificateUrl) links.append(externalLink("Zertifikate verwalten", certificateUrl));
      if (links.childElementCount) card.append(links);
    }
    if (tools && !fresh.success) card.append(el("p", "hint sub", refreshFailed));
    main.replaceChildren(card);
  }
}
