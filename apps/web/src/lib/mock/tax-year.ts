export const STEUERJAHR = 2025;

export const FORM_ROWS = [
  {
    nr: 6,
    fields: [
      ["Identifikationsnummer", "•• ••• ••• 417"],
      ["Geburtsdatum", "••.••.1993"],
    ],
  },
  { nr: 7, fields: [["Name", "L•••••"]] },
  { nr: 8, fields: [["Vorname", "M•••"]] },
  { nr: 9, fields: [["Straße (derzeitige Adresse)", "Beispielstraße ••"]] },
  {
    nr: 10,
    fields: [
      ["Postleitzahl", "•••••"],
      ["Wohnort", "Beispielstadt"],
    ],
  },
] as const;
