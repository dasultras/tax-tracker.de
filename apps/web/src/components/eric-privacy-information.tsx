export function EricPrivacyInformation() {
  return (
    <div className="space-y-3">
      <p>
        Lies das{" "}
        <a
          className="underline underline-offset-4"
          href="https://download.elster.de/download/dokumente/Informationen_zu_Artikel_12_bis_14_Datenschutz-Grundverordnung.pdf"
          target="_blank"
          rel="noreferrer"
        >
          Informationsschreiben der Steuerverwaltung (PDF)
        </a>
        . Es erklärt, wie die Steuerverwaltung personenbezogene Daten verarbeitet und welche Rechte du hast.
      </p>
      <p className="font-semibold">Datenschutzhinweis der Finanzverwaltung</p>
      <blockquote>
        Mit dieser Software werden personenbezogene Daten im Sinne des Art. 4 Nr. 1 Datenschutzgrundverordnung (DSGVO)
        und Art. 9 Abs. 1 DSGVO zum Zwecke der Verarbeitung erhoben. Neben den reinen Daten, die zur Steuerveranlagung
        benötigt werden, erhebt die Software Daten über die Art des Betriebssystems des Nutzers und übermittelt diese an
        die Finanzverwaltung. Diese Daten werden benötigt, um die ordnungsgemäße Verarbeitung der Daten sicherzustellen
        und Fehlern im Verarbeitungsprozess vorzubeugen. Die Nutzung der Daten erfolgt im Rahmen des Art. 6 Abs. 1 UAbs.
        1 Buchst. e i.V.m. Abs. 3 UAbs. 1 Buchst. b DSGVO i.V.m. bundes- bzw. landesgesetzlicher Steuergesetze durch die
        Finanzverwaltung und nur für den genannten Zweck.
      </blockquote>
      <p>
        ERiC erstellt technische Protokolldateien auf dem Server dieser Instanz. Sie können personenbezogene Angaben
        enthalten und werden nur vorübergehend gespeichert. Eine Weitergabe an die Finanzverwaltung im Supportfall setzt
        deine ausdrückliche Erlaubnis voraus.
      </p>
    </div>
  );
}
