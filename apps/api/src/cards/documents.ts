import { documentsCard, listedEntries, savedEntry } from "@tax-tracker/shared/contracts/cards";
import { DOCUMENT_MAX_BYTES, DOCUMENT_MIME_TYPES } from "@tax-tracker/shared/contracts/document";
import { entryUpdate } from "./changes";
import { app, button, el, icon, main, reportChange, success } from "./ui";

type Documents = ReturnType<typeof documentsCard.parse>;
type Failure = { name: string; reason: string };

function fileRow(name: string, state: Node) {
  return el("div", "", el("dt", "inline", icon("file"), name), el("dd", "", state));
}

export async function showDocuments(initial: Documents, signal: AbortSignal) {
  const { jahr, url } = initial["_meta"];
  const host = app.getHostCapabilities();
  const card = el("article", "documents");
  const heading = el("h2", "", `Belege ${jahr}`);
  const actions = el("div", "actions");
  const input = el("input");
  input.type = "file";
  input.accept = DOCUMENT_MIME_TYPES.join(",");
  input.multiple = true;
  input.hidden = true;
  const choose = button(
    "Dateien auswählen",
    "",
    () => {
      try {
        input.showPicker();
      } catch {
        if (reachedServer) return void refresh([], "Die Dateiauswahl konnte nicht geöffnet werden.");
        blocked = true;
        void refresh();
      }
    },
    "upload",
  );
  const assign = button("Beleg zuordnen", "primary", link);
  let current = initial;
  let reachedServer = false;
  let blocked = !host?.serverTools;
  input.addEventListener("change", () => {
    const files = Array.from(input.files ?? []);
    input.value = "";
    if (files.length) void upload(files);
  });
  renderList();
  await refresh();

  function fallback() {
    const address = el("p", "address", url);
    const open = button(
      "Belege in der Web-App öffnen",
      "primary",
      async () => {
        const result = await app.openLink({ url }).catch(() => null);
        if (!result || result.isError) open.replaceWith(address);
      },
      "external",
    );
    actions.replaceChildren(host?.openLinks ? open : address);
    card.append(el("p", "notice", "Der Upload ist in diesem Chat blockiert."), actions);
  }

  function visibleDocuments() {
    return current.structuredContent.documents
      .filter(
        (doc) =>
          doc.klasse === "C" &&
          !doc.linkedSubmission &&
          (!doc.linkedEntries.length || doc.linkedEntries.some((entry) => entry.jahr === jahr)),
      )
      .toSorted((a, b) => a.linkedEntries.length - b.linkedEntries.length);
  }

  function renderList(failures: Failure[] = [], feedback = "") {
    const docs = visibleDocuments();
    const list = el("dl", "steps");
    for (const { name, reason } of failures.slice(0, 5)) list.append(fileRow(name, el("span", "remove", reason)));
    for (const doc of docs.slice(0, 5 - list.childElementCount)) {
      const linked = doc.linkedEntries.find((entry) => entry.jahr === jahr);
      list.append(
        fileRow(
          doc.filename ?? "Beleg",
          linked ? success(`Zugeordnet: ${linked.titel}`) : el("span", "inline sub", icon("open"), "Offen"),
        ),
      );
    }
    card.inert = false;
    card.replaceChildren(heading, list);
    main.replaceChildren(card);
    if (!list.childElementCount) card.append(el("p", "sub", "Noch keine Belege."));
    const more = docs.length + failures.length - list.childElementCount;
    if (more) card.append(el("p", "hint sub", `Und ${more} weitere`));
    if (feedback) card.append(el("p", "notice", feedback));
    return docs;
  }

  async function refresh(failures: Failure[] = [], feedback = "") {
    const result =
      host?.serverTools &&
      (await app.callServerTool({ name: "list_documents", arguments: { jahr } }).catch(() => null));
    if (signal.aborted) return;
    const fresh = documentsCard.safeParse(result);
    if (fresh.success) current = fresh.data;
    const docs = renderList(failures, feedback);
    if (host?.serverTools && !fresh.success) {
      card.append(el("p", "hint sub", "Aktualisierung fehlgeschlagen. Du siehst den letzten Stand."));
      return;
    }
    if (!current["_meta"].canWrite) return;
    if (failures.length >= 5) {
      actions.replaceChildren(button("Weiter", "primary", () => refresh(failures.slice(5))));
    } else {
      if (blocked && !reachedServer) return fallback();
      actions.replaceChildren(choose);
      if (docs.some((doc) => !doc.linkedEntries.length)) actions.append(assign);
      card.append(
        input,
        el("p", "hint sub", "Lohnsteuerbescheinigungen und Bescheide bitte in der Web-App hochladen."),
      );
    }
    card.append(actions);
  }

  async function upload(files: File[]) {
    const failures: Failure[] = [];
    const list = el("dl", "steps");
    card.replaceChildren(heading, list);
    async function next(index: number): Promise<void> {
      const file = files[index];
      if (!file || signal.aborted) return;
      const state = el("span", "sub", "Wird hochgeladen …");
      if (list.childElementCount === 5) list.firstElementChild?.remove();
      list.append(fileRow(file.name, state));
      if (!file.size || file.size > DOCUMENT_MAX_BYTES) {
        const reason = "Wähle eine Datei mit Inhalt und höchstens 25 MiB.";
        failures.push({ name: file.name, reason });
        state.replaceChildren(reason);
        return next(index + 1);
      }
      let reason = "";
      try {
        const result = await app.callServerTool({ name: "create_document_upload", arguments: {} });
        if (signal.aborted) return;
        const address = result["_meta"]?.uploadUrl;
        if (result.isError) {
          if (!result.structuredContent) blocked = true;
          reason = result.content[0]?.type === "text" ? result.content[0].text : "Keine Upload-Adresse erhalten.";
        } else {
          if (typeof address !== "string") throw new Error();
          const target = new URL(address);
          if (target.origin !== new URL(url).origin || !target.hash) throw new Error();
          const authorization = `Bearer ${target.hash.slice(1)}`;
          target.hash = "";
          const body = new FormData();
          body.set("file", file);
          const response = await fetch(target, {
            method: "POST",
            body,
            headers: { authorization },
            credentials: "omit",
            redirect: "error",
            signal,
          });
          reachedServer = true;
          if (!response.ok) {
            const data: unknown = await response.json().catch(() => null);
            reason =
              data && typeof data === "object" && "message" in data && typeof data.message === "string"
                ? data.message
                : "Upload fehlgeschlagen.";
          }
        }
      } catch {
        blocked = true;
        reason = "Upload nicht bestätigt.";
      }
      if (reason) failures.push({ name: file.name, reason });
      state.replaceChildren(reason || success("Hochgeladen"));
      return next(index + 1);
    }
    await next(0);
    if (signal.aborted) return;
    if (failures.length < files.length) reportChange("Belege hochgeladen. Lies list_documents neu.");
    await refresh(failures);
  }

  async function link() {
    card.inert = true;
    const listed = await app.callServerTool({ name: "list_entries", arguments: { jahr } }).catch(() => null);
    if (signal.aborted) return;
    const parsed = listedEntries.safeParse(listed);
    if (!parsed.success) return refresh([], "Einträge konnten nicht geladen werden.");
    if (!parsed.data["_meta"].canWrite) return refresh([], "Dieses Steuerjahr ist gesperrt.");
    const entries = parsed.data.structuredContent.entries.filter(
      (entry) => !entry.documentId && entry.herkunft !== "edaten",
    );
    if (!entries.length) return refresh([], "Kein freier Eintrag für dieses Steuerjahr.");
    const file = el("select");
    for (const doc of visibleDocuments()) if (!doc.linkedEntries.length) file.add(new Option(doc.filename, doc.id));
    const entry = el("select");
    entry.add(new Option("Eintrag auswählen", ""));
    for (const item of entries) entry.add(new Option(item.titel, item.id));
    const save = button("Zuordnen", "primary", async () => {
      const selected = entries.find((item) => item.id === entry.value);
      if (!selected) return;
      card.inert = true;
      const args = entryUpdate(jahr, { ...selected, documentId: file.value }, {});
      const result = await app.callServerTool({ name: "update_entry", arguments: args }).catch(() => null);
      if (signal.aborted) return;
      const updated = savedEntry.safeParse(result?.structuredContent);
      if (result?.isError) return refresh([], "Zuordnung fehlgeschlagen. Prüfe den Eintrag und das Steuerjahr.");
      if (!updated.success || updated.data.id !== selected.id || updated.data.documentId !== file.value)
        return refresh([], "Keine Bestätigung erhalten. Prüfe die Zuordnung.");
      reportChange(`Beleg für ${jahr} zugeordnet. Lies list_documents und list_entries neu.`);
      await refresh();
    });
    save.disabled = true;
    entry.addEventListener("change", () => {
      save.disabled = !entry.value;
    });
    actions.replaceChildren(
      button("Abbrechen", "", () => refresh()),
      save,
    );
    card.inert = false;
    card.replaceChildren(heading, el("label", "notice", "Beleg", file), el("label", "", "Eintrag", entry), actions);
    entry.focus();
  }
}
