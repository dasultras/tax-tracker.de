import { requestValues, taskCard } from "@tax-tracker/shared/contracts/cards";
import { requestHelp, requestLabels } from "@tax-tracker/shared/year-help";
import {
  app,
  button,
  el,
  externalLink,
  icon,
  main,
  refreshFailed,
  refreshOnVisible,
  reportChange,
  row,
  success,
} from "./ui";

type Task = ReturnType<typeof taskCard.parse>;
type Requests = Extract<Task, { antraege: object }>;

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
  let dirty = false;
  await refreshOnVisible(signal, refresh);

  async function refresh(feedback = "") {
    if (busy || dirty) return;
    busy = true;
    const tools = app.getHostCapabilities()?.serverTools;
    const result = tools && (await app.callServerTool({ name, arguments: args }).catch(() => null));
    busy = false;
    if (signal.aborted || dirty) return;
    const fresh = taskCard.safeParse(result?.isError ? null : result?.structuredContent);
    if (fresh.success) current = fresh.data;
    const card = el("article");
    if ("antraege" in current) {
      requests(card, current, fresh.success && result?.["_meta"]?.canWrite === true, feedback);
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

  function requests(card: HTMLElement, data: Requests, editable: boolean, feedback = "") {
    const { jahr, kap, antraege } = data;
    const notice = el("p", "notice", feedback);
    notice.role = "status";
    const list = el("div", "steps");
    const save = button("Speichern", "primary", submit);
    save.disabled = true;
    const changes: Partial<typeof antraege & typeof kap> = {};
    for (const key of Object.keys(requestLabels) as (keyof typeof requestLabels)[]) {
      const label = el("label", "", requestLabels[key]);
      const input = el("input");
      input.id = key;
      label.htmlFor = key;
      input.type = "checkbox";
      input.role = "switch";
      input.disabled = !editable;
      const saved = key === "guenstiger" ? kap[key] : (antraege[key] ?? false);
      input.checked = saved;
      const help = el("small", "sub", requestHelp[key]);
      help.hidden = true;
      help.id = `${key}-help`;
      const hint = key === "spar_zulage" && data.sparzulageHinweis ? el("p", "sub", data.sparzulageHinweis) : null;
      function change() {
        if (hint) {
          hint.remove();
          input.setAttribute("aria-describedby", help.id);
        }
        if (!hint && input.checked === saved) delete changes[key];
        else changes[key] = input.checked;
        dirty = Object.keys(changes).length > 0;
        save.disabled = !dirty;
        notice.textContent = "";
      }
      input.addEventListener("change", change);
      if (hint) {
        hint.id = `${key}-hint`;
        if (editable)
          hint.append(
            button("Kein Antrag", "", () => {
              change();
              input.focus();
            }),
          );
      }
      input.setAttribute("aria-describedby", hint ? `${hint.id} ${help.id}` : help.id);
      const info = button(
        "",
        "sub",
        () => {
          help.hidden = !help.hidden;
          info.ariaExpanded = String(!help.hidden);
        },
        "info",
      );
      info.ariaLabel = `Hinweis zu „${requestLabels[key]}“`;
      info.ariaExpanded = "false";
      info.setAttribute("aria-controls", help.id);
      const request = el("div", "request", label, info, input, help);
      if (hint) request.append(hint);
      list.append(request);
    }
    card.replaceChildren(el("h2", "", `Anträge ${jahr}`), list);
    if (editable) card.append(el("div", "actions", save));
    if (editable || feedback) card.append(notice);

    async function submit() {
      const { guenstiger, ...rest } = changes;
      card.inert = true;
      notice.textContent = "Wird gespeichert …";
      const result = await app
        .callServerTool({
          name: "update_year_angaben",
          arguments: {
            jahr,
            ...(Object.keys(rest).length ? { antraege: rest } : {}),
            ...(guenstiger !== undefined ? { kap: { guenstiger } } : {}),
          },
        })
        .catch(() => null);
      if (signal.aborted) return;
      card.inert = false;
      const value = result?.structuredContent;
      if (
        result?.isError &&
        value &&
        typeof value === "object" &&
        "message" in value &&
        typeof value.message === "string"
      ) {
        notice.textContent = value.message;
        if ("status" in value && value.status === 409) {
          dirty = false;
          await refresh(value.message);
        }
        return;
      }
      const updated = requestValues.safeParse(
        value && typeof value === "object" && "angaben" in value ? value.angaben : null,
      );
      if (!updated.success || result?.isError) {
        notice.textContent = "Keine Bestätigung erhalten. Prüfe die Anträge im Chat.";
        return;
      }
      dirty = false;
      current = {
        jahr,
        ...updated.data,
        sparzulageHinweis: updated.data.antraege.spar_zulage === undefined ? data.sparzulageHinweis : undefined,
      };
      requests(card, current, true, "Anträge gespeichert.");
      const summary = Object.entries(changes).map(([field, checked]) => `${field} ${checked ? "an" : "aus"}`);
      reportChange(`Anträge für ${jahr} gespeichert (${summary.join(", ")}).`);
    }
  }
}
