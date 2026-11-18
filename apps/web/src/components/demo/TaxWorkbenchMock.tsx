"use client";

import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  FileText,
  KeyRound,
  Plus,
  Search,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";

type WorkbenchTab = "overview" | "receipts" | "eric";
type AnlageFilter = "Alle" | "N" | "KAP" | "SO";
type Provenance = "beleg_ref" | "user_stated" | "calculated";

interface ReceiptItem {
  id: string;
  year: 2024 | 2025;
  title: string;
  anlage: "N" | "KAP" | "SO";
  category: string;
  amountEur: number;
  ericField: string;
  filename: string;
  source: Provenance;
  verified: boolean;
}

const INITIAL_RECEIPTS: readonly ReceiptItem[] = [
  {
    id: "rec-1",
    year: 2025,
    title: "Homeoffice-Pauschale (142 Tage)",
    anlage: "N",
    category: "Werbungskosten",
    amountEur: 852.0,
    ericField: "E0102102",
    filename: "homeoffice_tagebuch_2025.json",
    source: "user_stated",
    verified: true,
  },
  {
    id: "rec-2",
    year: 2025,
    title: 'MacBook Pro 14" (berufl. Anteil 80 %)',
    anlage: "N",
    category: "Arbeitsmittel",
    amountEur: 1439.2,
    ericField: "E0103401",
    filename: "apple_store_rechnung_2025.pdf",
    source: "beleg_ref",
    verified: true,
  },
  {
    id: "rec-3",
    year: 2025,
    title: "Trade Republic Jahressteuerbescheinigung",
    anlage: "KAP",
    category: "Kapitalerträge",
    amountEur: 942.5,
    ericField: "E0201100",
    filename: "tr_steuerbescheinigung_2025.pdf",
    source: "beleg_ref",
    verified: true,
  },
  {
    id: "rec-4",
    year: 2025,
    title: "ETH-Veräußerung (> 1 Jahr Haltefrist)",
    anlage: "SO",
    category: "Private Veräußerungen (§ 23 EStG)",
    amountEur: 0.0,
    ericField: "E0300412",
    filename: "kraken_export_2025.csv",
    source: "calculated",
    verified: false,
  },
  {
    id: "rec-5",
    year: 2024,
    title: "Homeoffice-Pauschale (182 Tage)",
    anlage: "N",
    category: "Werbungskosten",
    amountEur: 1092.0,
    ericField: "E0102102",
    filename: "homeoffice_tagebuch_2024.json",
    source: "user_stated",
    verified: true,
  },
  {
    id: "rec-6",
    year: 2024,
    title: "Semesterbeitrag & Fachliteratur Master",
    anlage: "N",
    category: "Fortbildungskosten",
    amountEur: 640.0,
    ericField: "E0103510",
    filename: "uni_bescheinigung_2024.pdf",
    source: "beleg_ref",
    verified: true,
  },
];

function formatEur(value: number): string {
  return new Intl.NumberFormat("de-DE", {
    style: "currency",
    currency: "EUR",
  }).format(value);
}

export function TaxWorkbenchMock() {
  const [year, setYear] = useState<2024 | 2025>(2025);
  const [activeTab, setActiveTab] = useState<WorkbenchTab>("overview");
  const [receipts, setReceipts] = useState<ReceiptItem[]>([...INITIAL_RECEIPTS]);
  const [anlageFilter, setAnlageFilter] = useState<AnlageFilter>("Alle");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string>("rec-1");

  // Modal state for "+ Beleg erfassen" with full validation & error recovery
  const [modalOpen, setModalOpen] = useState(false);
  const [formTitle, setFormTitle] = useState("");
  const [formAmount, setFormAmount] = useState("");
  const [formAnlage, setFormAnlage] = useState<"N" | "KAP" | "SO">("N");
  const [formErrors, setFormErrors] = useState<{ title?: string; amount?: string }>({});

  // ERiC simulation state
  const [ericState, setEricState] = useState<"idle" | "running" | "done">("idle");
  const [certUploaded, setCertUploaded] = useState(false);

  const yearReceipts = receipts.filter((item) => item.year === year);
  const filteredReceipts = yearReceipts.filter((item) => {
    const matchesAnlage = anlageFilter === "Alle" || item.anlage === anlageFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery =
      !q ||
      item.title.toLowerCase().includes(q) ||
      item.ericField.toLowerCase().includes(q) ||
      item.filename.toLowerCase().includes(q);
    return matchesAnlage && matchesQuery;
  });

  const selectedReceipt =
    filteredReceipts.find((item) => item.id === selectedId) ?? filteredReceipts[0] ?? yearReceipts[0] ?? null;

  const totalAnlageN = yearReceipts.filter((r) => r.anlage === "N").reduce((sum, r) => sum + r.amountEur, 0);
  const totalAnlageKap = yearReceipts.filter((r) => r.anlage === "KAP").reduce((sum, r) => sum + r.amountEur, 0);
  const homeofficeEur = yearReceipts.filter((r) => r.ericField === "E0102102").reduce((sum, r) => sum + r.amountEur, 0);
  const homeofficePct = Math.min(100, Math.round((homeofficeEur / 1260) * 100));

  const toggleVerified = (id: string) => {
    setReceipts((prev) => prev.map((item) => (item.id === id ? { ...item, verified: !item.verified } : item)));
  };

  const resetModal = () => {
    setFormTitle("");
    setFormAmount("");
    setFormAnlage("N");
    setFormErrors({});
    setModalOpen(false);
  };

  const handleSubmitReceipt = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors: { title?: string; amount?: string } = {};
    const parsedAmount = Number(formAmount.replace(",", "."));

    if (formTitle.trim().length < 3) {
      nextErrors.title = "Bitte gib eine kurze Bezeichnung mit mindestens 3 Zeichen ein.";
    }
    if (!formAmount.trim() || Number.isNaN(parsedAmount) || parsedAmount < 0) {
      nextErrors.amount = "Bitte gib einen gültigen Euro-Betrag (z. B. 89,90) ein.";
    }

    if (nextErrors.title || nextErrors.amount) {
      setFormErrors(nextErrors);
      return;
    }

    const newItem: ReceiptItem = {
      id: `rec-${Date.now()}`,
      year,
      title: formTitle.trim(),
      anlage: formAnlage,
      category: formAnlage === "N" ? "Werbungskosten" : formAnlage === "KAP" ? "Kapitalerträge" : "Sonstige Einkünfte",
      amountEur: parsedAmount,
      ericField: formAnlage === "N" ? "E0103401" : formAnlage === "KAP" ? "E0201100" : "E0300412",
      filename: "manuell_erfasst_mock.pdf",
      source: "user_stated",
      verified: false,
    };

    setReceipts((prev) => [newItem, ...prev]);
    setSelectedId(newItem.id);
    setActiveTab("receipts");
    resetModal();
  };

  const runEricCheck = () => {
    setEricState("running");
    window.setTimeout(() => {
      setEricState("done");
    }, 650);
  };

  return (
    <div className="min-h-svh bg-[#FAF8FB] text-[#220B1E]">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#EBDBE5] bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#EBDBE5] bg-white px-3 py-1.5 text-xs font-semibold text-[#220B1E] transition-colors hover:bg-[#FAF8FB] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B143C]"
            >
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Landing Page</span>
            </Link>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold tracking-[-0.02em] text-[#220B1E]">Tax-Tracker Kontroll-App</span>
              <span className="rounded-full bg-[#F7E8EF] px-2.5 py-0.5 text-[11px] font-semibold text-[#6B143C]">
                Frontend-Mock · Beispieldaten
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div
              role="group"
              aria-label="Veranlagungszeitraum"
              className="inline-flex rounded-full border border-[#EBDBE5] bg-[#FAF8FB] p-0.5"
            >
              {([2024, 2025] as const).map((y) => (
                <button
                  key={y}
                  type="button"
                  onClick={() => setYear(y)}
                  className={`tabular-nums-mono rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                    year === y ? "bg-[#220B1E] text-white" : "text-[#70536A] hover:text-[#220B1E]"
                  }`}
                >
                  VZ {y}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#6B143C] px-4 py-1.5 text-xs font-semibold text-white transition-transform duration-150 hover:bg-[#571031] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B143C] active:scale-[0.97]"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2} />
              <span>Beleg erfassen</span>
            </button>
          </div>
        </div>

        {/* Sub-nav Tabs (DESIGN.md tab-item-active / tab-item-inactive) */}
        <div className="mx-auto flex max-w-6xl gap-6 px-4 sm:px-6">
          {(
            [
              { id: "overview", label: "Übersicht & Anlagen" },
              { id: "receipts", label: `Belege (${yearReceipts.length})` },
              { id: "eric", label: "ERiC & Zertifikat" },
            ] as const
          ).map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`border-b-2 py-2.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B143C] ${
                  isActive
                    ? "border-[#6B143C] text-[#6B143C]"
                    : "border-transparent text-[#70536A] hover:text-[#220B1E]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {activeTab === "overview" ? (
          <div className="animate-stage-enter space-y-6">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="rounded-[12px] border border-[#EBDBE5] bg-white p-5 shadow-[var(--shadow-card)]">
                <span className="text-[11px] font-semibold text-[#70536A]">Anlage N · Werbungskosten</span>
                <p className="tabular-nums-mono mt-2 text-2xl font-bold tracking-[-0.02em] text-[#220B1E]">
                  {formatEur(totalAnlageN)}
                </p>
                <p className="mt-1 text-xs text-[#70536A]">Arbeitnehmer-Pauschbetrag (1.230 €) berücksichtigt</p>
              </div>

              <div className="rounded-[12px] border border-[#EBDBE5] bg-white p-5 shadow-[var(--shadow-card)]">
                <span className="text-[11px] font-semibold text-[#70536A]">Anlage KAP · Kapitalerträge</span>
                <p className="tabular-nums-mono mt-2 text-2xl font-bold tracking-[-0.02em] text-[#220B1E]">
                  {formatEur(totalAnlageKap)}
                </p>
                <p className="mt-1 text-xs text-[#70536A]">Sparer-Pauschbetrag 1.000,00 € (Ledig)</p>
              </div>

              <div className="rounded-[12px] border border-[#EBDBE5] bg-white p-5 shadow-[var(--shadow-card)]">
                <span className="text-[11px] font-semibold text-[#70536A]">ERiC-Status · VZ {year}</span>
                <div className="mt-2 flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EAF6EE] px-3 py-1 text-xs font-semibold text-[#166534]">
                    <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2} />
                    <span>
                      {yearReceipts.filter((r) => r.verified).length} von {yearReceipts.length} geprüft
                    </span>
                  </span>
                </div>
                <p className="mt-2 text-xs text-[#70536A]">Keine Übermittlung im Demo-Modus</p>
              </div>
            </div>

            {/* Pauschale Progress Card */}
            <div className="rounded-[12px] border border-[#EBDBE5] bg-white p-6 shadow-[var(--shadow-card)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold tracking-[-0.02em] text-[#220B1E]">
                    Homeoffice-Pauschale · Feld E0102102
                  </h2>
                  <p className="mt-0.5 text-xs text-[#70536A]">
                    Deterministisch berechnet mit 6,00 € je Tag (Höchstbetrag 1.260,00 € / 210 Tage)
                  </p>
                </div>
                <span className="tabular-nums-mono text-sm font-semibold text-[#6B143C]">
                  {formatEur(homeofficeEur)} / 1.260,00 €
                </span>
              </div>
              <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-[#F7E8EF]">
                <div
                  className="h-full rounded-full bg-[#6B143C] transition-all duration-300"
                  style={{ width: `${homeofficePct}%` }}
                />
              </div>
            </div>
          </div>
        ) : null}

        {activeTab === "receipts" ? (
          <div className="animate-stage-enter grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* List Column */}
            <div className="space-y-4 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#70536A]"
                    strokeWidth={1.75}
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Beleg oder ERiC-Feld suchen..."
                    aria-label="Belege filtern"
                    className="w-full min-w-[220px] rounded-[8px] border border-[#EBDBE5] bg-white py-2 pr-3 pl-9 text-sm text-[#220B1E] placeholder:text-[#70536A] focus:border-[#6B143C] focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {(["Alle", "N", "KAP", "SO"] as const).map((filter) => (
                    <button
                      key={filter}
                      type="button"
                      onClick={() => setAnlageFilter(filter)}
                      className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                        anlageFilter === filter
                          ? "bg-[#220B1E] text-white"
                          : "border border-[#EBDBE5] bg-white text-[#70536A] hover:text-[#220B1E]"
                      }`}
                    >
                      {filter === "Alle" ? "Alle" : `Anlage ${filter}`}
                    </button>
                  ))}
                </div>
              </div>

              {filteredReceipts.length === 0 ? (
                <div className="rounded-[12px] border border-[#EBDBE5] bg-white p-8 text-center">
                  <p className="text-sm font-semibold text-[#220B1E]">Keine passenden Belege für VZ {year}</p>
                  <p className="mt-1 text-xs text-[#70536A]">
                    Passe den Suchfilter an oder erfasse einen neuen Beispiel-Beleg.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setAnlageFilter("Alle");
                    }}
                    className="mt-4 rounded-full border border-[#EBDBE5] bg-white px-4 py-1.5 text-xs font-semibold text-[#220B1E] hover:bg-[#FAF8FB]"
                  >
                    Filter zurücksetzen
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-[#EBDBE5] overflow-hidden rounded-[12px] border border-[#EBDBE5] bg-white shadow-[var(--shadow-card)]">
                  {filteredReceipts.map((item) => {
                    const isSelected = selectedReceipt?.id === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedId(item.id)}
                        className={`flex w-full items-center justify-between gap-4 px-4 py-3.5 text-left transition-colors ${
                          isSelected ? "bg-[#F7E8EF]/55" : "hover:bg-[#FAF8FB]"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="rounded-full bg-[#FAF8FB] px-2 py-0.5 text-[11px] font-semibold text-[#6B143C] ring-1 ring-[#EBDBE5]">
                              Anlage {item.anlage}
                            </span>
                            <span className="truncate text-sm font-semibold text-[#220B1E]">{item.title}</span>
                          </div>
                          <p className="tabular-nums-mono mt-1 truncate text-xs text-[#70536A]">
                            {item.ericField} · {item.filename}
                          </p>
                        </div>

                        <div className="shrink-0 text-right">
                          <p className="tabular-nums-mono text-sm font-semibold text-[#220B1E]">
                            {formatEur(item.amountEur)}
                          </p>
                          <p
                            className={`mt-0.5 text-[11px] font-medium ${item.verified ? "text-[#166534]" : "text-[#70536A]"}`}
                          >
                            {item.verified ? "Geprüft" : "Offen"}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Inspector Column */}
            <div className="lg:col-span-5">
              {selectedReceipt ? (
                <div className="rounded-[12px] border border-[#EBDBE5] bg-white p-5 shadow-[var(--shadow-card)]">
                  <div className="flex items-start justify-between gap-3 border-b border-[#EBDBE5] pb-4">
                    <div>
                      <span className="text-[11px] font-semibold text-[#6B143C]">
                        Anlage {selectedReceipt.anlage} · {selectedReceipt.category}
                      </span>
                      <h3 className="mt-1 text-base font-bold text-[#220B1E]">{selectedReceipt.title}</h3>
                    </div>
                    <FileText className="h-5 w-5 shrink-0 text-[#70536A]" strokeWidth={1.75} />
                  </div>

                  <dl className="mt-4 space-y-3 text-sm">
                    <div className="flex items-center justify-between">
                      <dt className="text-[#70536A]">Betrag</dt>
                      <dd className="tabular-nums-mono font-semibold text-[#220B1E]">
                        {formatEur(selectedReceipt.amountEur)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt className="text-[#70536A]">ERiC-Feldkennung</dt>
                      <dd className="tabular-nums-mono rounded-[8px] bg-[#FAF8FB] px-2.5 py-0.5 text-xs font-medium text-[#220B1E] ring-1 ring-[#EBDBE5]">
                        {selectedReceipt.ericField}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt className="text-[#70536A]">Herkunft</dt>
                      <dd className="tabular-nums-mono rounded-[8px] bg-[#F7E8EF] px-2.5 py-0.5 text-xs font-medium text-[#6B143C]">
                        {selectedReceipt.source}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt className="text-[#70536A]">Datei</dt>
                      <dd className="tabular-nums-mono truncate text-xs text-[#220B1E]">{selectedReceipt.filename}</dd>
                    </div>
                  </dl>

                  <div className="mt-6 border-t border-[#EBDBE5] pt-4">
                    <button
                      type="button"
                      onClick={() => toggleVerified(selectedReceipt.id)}
                      className={`w-full rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
                        selectedReceipt.verified
                          ? "border border-[#EBDBE5] bg-[#FAF8FB] text-[#220B1E] hover:bg-white"
                          : "bg-[#220B1E] text-white hover:bg-[#34142E]"
                      }`}
                    >
                      {selectedReceipt.verified ? "Status auf Offen setzen" : "Als geprüft markieren"}
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        {activeTab === "eric" ? (
          <div className="animate-stage-enter grid grid-cols-1 gap-6 md:grid-cols-2">
            {/* ERiC Plausibility Card */}
            <div className="rounded-[12px] border border-[#EBDBE5] bg-white p-6 shadow-[var(--shadow-card)]">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-[8px] bg-[#F7E8EF] text-[#6B143C]">
                  <ShieldCheck className="h-5 w-5" strokeWidth={1.75} />
                </div>
                <div>
                  <h2 className="text-base font-bold text-[#220B1E]">ERiC-Plausibilitätsprüfung (Mock)</h2>
                  <p className="text-xs text-[#70536A]">Simuliert die feldgenaue Prüfung durch apps/eric</p>
                </div>
              </div>

              <p className="mt-4 text-sm leading-relaxed text-[#70536A]">
                Vor jeder ELSTER-Übermittlung prüft der isolierte ERiC-Prozess alle Datensätze gegen amtliche
                Regelwerke. Im Mock wird keine echte Verbindung zu ELSTER aufgebaut.
              </p>

              <button
                type="button"
                disabled={ericState === "running"}
                onClick={runEricCheck}
                className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#6B143C] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#571031] disabled:opacity-60"
              >
                {ericState === "running" ? "Prüfung läuft..." : "ERiC-Prüfung simulieren"}
              </button>

              {ericState === "done" ? (
                <div className="animate-stage-enter mt-5 space-y-2 rounded-[10px] border border-[#EBDBE5] bg-[#FAF8FB] p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#166534]">
                    <CheckCircle2 className="h-4 w-4" strokeWidth={2} />
                    <span>Validierung erfolgreich (Beispieldaten VZ {year})</span>
                  </div>
                  <div className="tabular-nums-mono space-y-1 text-xs text-[#220B1E]">
                    <p>✓ E0102102 · Homeoffice-Pauschale plausibel</p>
                    <p>✓ E0103401 · Arbeitsmittel Sofortabzug / AfA konsistent</p>
                    <p>✓ E0201100 · Anlage KAP Summe abgeglichen</p>
                  </div>
                </div>
              ) : null}
            </div>

            {/* ELSTER Certificate Separation Card */}
            <div className="rounded-[12px] border border-[#EBDBE5] bg-white p-6 shadow-[var(--shadow-card)]">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-[8px] bg-[#F7E8EF] text-[#6B143C]">
                  <KeyRound className="h-5 w-5" strokeWidth={1.75} />
                </div>
                <div>
                  <h2 className="text-base font-bold text-[#220B1E]">ELSTER-Zertifikat (.pfx)</h2>
                  <p className="text-xs text-[#70536A]">Niemals über Claude oder ChatGPT übermittelbar</p>
                </div>
              </div>

              <p className="mt-4 text-sm leading-relaxed text-[#70536A]">
                Zertifikatsdateien und PINs bleiben strikt innerhalb dieser Web-Oberfläche und werden erst bei
                expliziter Freigabe im ERiC-Container verwendet.
              </p>

              <div className="mt-5 rounded-[10px] border border-dashed border-[#EBDBE5] bg-[#FAF8FB] p-5 text-center">
                {certUploaded ? (
                  <div className="space-y-2">
                    <p className="tabular-nums-mono text-xs font-semibold text-[#166534]">
                      elster_test_2025.pfx (Mock hinterlegt)
                    </p>
                    <button
                      type="button"
                      onClick={() => setCertUploaded(false)}
                      className="rounded-full border border-[#EBDBE5] bg-white px-3.5 py-1 text-xs font-semibold text-[#220B1E] hover:bg-[#FAF8FB]"
                    >
                      Mock-Zertifikat entfernen
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setCertUploaded(true)}
                    className="inline-flex items-center gap-2 rounded-full border border-[#EBDBE5] bg-white px-4 py-2 text-xs font-semibold text-[#220B1E] transition-colors hover:bg-[#F7E8EF] hover:text-[#6B143C]"
                  >
                    <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>Mock-.pfx hinterlegen</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : null}
      </main>

      {/* Modal: + Beleg erfassen */}
      {modalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-receipt-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#220B1E]/35 p-4 backdrop-blur-xs"
        >
          <div className="animate-stage-enter w-full max-w-md rounded-[12px] border border-[#EBDBE5] bg-white p-6 shadow-[var(--shadow-stage)]">
            <div className="flex items-center justify-between">
              <h2 id="add-receipt-title" className="text-base font-bold text-[#220B1E]">
                Beleg erfassen (Mock · VZ {year})
              </h2>
              <button
                type="button"
                aria-label="Dialog schließen"
                onClick={resetModal}
                className="rounded-full p-1 text-[#70536A] hover:bg-[#FAF8FB] hover:text-[#220B1E]"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>

            <form onSubmit={handleSubmitReceipt} noValidate className="mt-5 space-y-4">
              <div>
                <label htmlFor="receipt-title" className="block text-xs font-semibold text-[#220B1E]">
                  Bezeichnung
                </label>
                <input
                  id="receipt-title"
                  type="text"
                  value={formTitle}
                  aria-invalid={Boolean(formErrors.title)}
                  onChange={(e) => {
                    setFormTitle(e.target.value);
                    if (formErrors.title) setFormErrors((prev) => ({ ...prev, title: undefined }));
                  }}
                  placeholder="z. B. Ergonomischer Bürostuhl"
                  className={`mt-1.5 w-full rounded-[8px] border px-3 py-2 text-sm text-[#220B1E] focus:outline-none ${
                    formErrors.title ? "border-[#D64545]" : "border-[#EBDBE5] focus:border-[#6B143C]"
                  }`}
                />
                {formErrors.title ? (
                  <p className="mt-1.5 flex items-start gap-1.5 text-xs font-medium text-[#D64545]">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                    <span>{formErrors.title}</span>
                  </p>
                ) : null}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="receipt-amount" className="block text-xs font-semibold text-[#220B1E]">
                    Betrag (EUR)
                  </label>
                  <input
                    id="receipt-amount"
                    type="text"
                    inputMode="decimal"
                    value={formAmount}
                    aria-invalid={Boolean(formErrors.amount)}
                    onChange={(e) => {
                      setFormAmount(e.target.value);
                      if (formErrors.amount) setFormErrors((prev) => ({ ...prev, amount: undefined }));
                    }}
                    placeholder="249,00"
                    className={`tabular-nums-mono mt-1.5 w-full rounded-[8px] border px-3 py-2 text-sm text-[#220B1E] focus:outline-none ${
                      formErrors.amount ? "border-[#D64545]" : "border-[#EBDBE5] focus:border-[#6B143C]"
                    }`}
                  />
                  {formErrors.amount ? (
                    <p className="mt-1.5 flex items-start gap-1.5 text-xs font-medium text-[#D64545]">
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                      <span>{formErrors.amount}</span>
                    </p>
                  ) : null}
                </div>

                <div>
                  <label htmlFor="receipt-anlage" className="block text-xs font-semibold text-[#220B1E]">
                    Anlage
                  </label>
                  <select
                    id="receipt-anlage"
                    value={formAnlage}
                    onChange={(e) => setFormAnlage(e.target.value as "N" | "KAP" | "SO")}
                    className="mt-1.5 w-full rounded-[8px] border border-[#EBDBE5] bg-white px-3 py-2 text-sm text-[#220B1E] focus:border-[#6B143C] focus:outline-none"
                  >
                    <option value="N">Anlage N</option>
                    <option value="KAP">Anlage KAP</option>
                    <option value="SO">Anlage SO</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={resetModal}
                  className="rounded-full border border-[#EBDBE5] bg-white px-4 py-2 text-xs font-semibold text-[#220B1E] hover:bg-[#FAF8FB]"
                >
                  Abbrechen
                </button>
                <button
                  type="submit"
                  className="rounded-full bg-[#6B143C] px-5 py-2 text-xs font-semibold text-white hover:bg-[#571031]"
                >
                  Speichern
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
