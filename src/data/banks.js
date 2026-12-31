// Banques proposées. Les logos sont dans public/logos/ ; pour ajouter une banque, déposez son logo
// dans ce dossier puis ajoutez une ligne ci-dessous.
const bank = (id, name, file) => ({ id, name, logo: file ? `/logos/${file}.png` : '' });

export const BANK_GROUPS = [
  {
    label: 'France',
    currency: 'EUR',
    banks: [
      bank('fr-banque-populaire', 'Banque Populaire', 'banque-populaire'),
      bank('fr-bnp', 'BNP Paribas', 'bnp'),
      bank('fr-boursobank', 'BoursoBank', 'boursobank'),
      bank('fr-caisse-epargne', 'Caisse d’Épargne', 'caisse-epargne'),
      bank('fr-hello-bank', 'Hello bank!', 'hello-bank'),
      bank('fr-lcl', 'LCL', 'lcl'),
      bank('fr-n26', 'N26', 'n26'),
      bank('fr-nickel', 'Nickel', 'nickel'),
      bank('fr-revolut', 'Revolut', 'revolut'),
      bank('fr-societe-generale', 'Société Générale', 'societe-generale'),
      bank('fr-sumeria', 'Sumeria', 'sumeria'),
    ],
  },
  {
    label: 'Togo',
    currency: 'XOF',
    banks: [
      bank('tg-banque-atlantique', 'Banque Atlantique Togo', 'banque-atlantique'),
      bank('tg-ecobank', 'Ecobank Togo', 'ecobank'),
      bank('tg-orabank', 'Orabank Togo', 'orabank'),
      bank('tg-societe-generale', 'Société Générale Togo', 'societe-generale'),
    ],
  },
  {
    label: 'Bénin',
    currency: 'XOF',
    banks: [
      bank('bj-banque-atlantique', 'Banque Atlantique Bénin', 'banque-atlantique'),
      bank('bj-ecobank', 'Ecobank Bénin', 'ecobank'),
      bank('bj-orabank', 'Orabank Bénin', 'orabank'),
      bank('bj-societe-generale', 'Société Générale Bénin', 'societe-generale'),
    ],
  },
  {
    label: 'Mobile money',
    currency: 'XOF',
    kind: 'mobile',
    banks: [
      bank('tg-mixx', 'Mixx by Yas', 'mixx'),
      bank('tg-flooz', 'Moov Money (Flooz)', 'moov-money'),
      bank('bj-celtiis', 'Celtiis Cash', 'celtiis'),
    ],
  },
  {
    label: 'Paiement en ligne',
    currency: 'EUR',
    banks: [bank('paypal', 'PayPal', 'paypal')],
  },
  {
    // Sans logo : pour les espèces et les banques absentes de la liste.
    label: 'Sans banque',
    banks: [bank('especes', 'Espèces'), bank('autre', 'Autre')],
  },
];

export const BANKS = Object.fromEntries(
  BANK_GROUPS.flatMap((g) => g.banks.map((b) => [b.id, { ...b, currency: g.currency, kind: b.id === 'especes' ? 'cash' : g.kind }])),
);
