# Cloud-sync opzetten (Supabase)

Eén keer doen, duurt een kwartier. Daarna staat elke afgevinkte set ook in je eigen Supabase-project en
komt alles terug op een nieuwe telefoon. Er komt niets van dit alles in de code of in de repo: de URL en
de publieke sleutel vul je in de app in en die blijven op je telefoon.

## 1. Project aanmaken

1. Ga naar [supabase.com](https://supabase.com), log in en kies **New project**.
2. Naam `barbenja`, regio **West EU (Ireland)** of **Central EU (Frankfurt)**, een sterk database-wachtwoord
   (bewaar het in je wachtwoordmanager; de app heeft het niet nodig). Gratis plan is genoeg.
3. Wacht tot het project klaar is.

## 2. Tabel en beveiliging

1. Open links **SQL Editor** → **New query**.
2. Plak de inhoud van [schema.sql](schema.sql) en klik **Run**.

Dit maakt één tabel `records` met rijbeveiliging: alleen jij kunt je eigen rijen lezen en schrijven, en
niemand kan iets verwijderen (ook de app niet). Een oudere versie van een record kan een nieuwere nooit
overschrijven.

## 3. Jouw account

1. **Authentication** → **Users** → **Add user** → **Create new user**.
2. Vul je e-mail en een wachtwoord in, vink **Auto Confirm User** aan, klik **Create user**.
3. **Authentication** → **Sign In / Providers** → zet **Allow new users to sign up** uit. Zo kan niemand
   anders een account in jouw project maken.

## 4. In de app

1. **Project Settings** → **API keys**: kopieer de **Project URL** en de **publishable key** (of de oudere
   **anon public** key). Beide zijn bedoeld om in een app te zitten; de beveiliging zit in de regels uit
   stap 2.
2. Open BarBenja → **Instellingen** → **Cloud-sync**. Plak URL en sleutel, vul e-mail en wachtwoord in,
   tik **Inloggen en synchroniseren**.

Klaar. Op een tweede apparaat herhaal je alleen stap 4.

### Zonder typen: koppelcode (QR)

Zet de vier gegevens in een tekstbestand buiten de repo (regels `Project-URL:`, `Publieke sleutel:`,
`E-mail:`, `Wachtwoord app:`) en maak er een QR van:

```bash
python tools/koppelcode.py <gegevensbestand> koppelcode.png
```

Scan de QR met de camera van je telefoon: de app opent in Safari met de koppelcode. Tik **Kopieer
koppelcode**, zet de app op je beginscherm, open hem daar en tik bij Cloud-sync op **Plak koppelcode**.
De QR bevat je wachtwoord: gooi de afbeelding daarna weg.

## Hoe het werkt

- Na elke afgevinkte set wacht de app anderhalve seconde en stuurt dan alles wat gewijzigd is. Geen
  verbinding? Dan blijft het in de wachtrij en gaat het bij de volgende keer online of bij openen mee.
- Bij openen en bij terugkeer naar de app haalt hij op wat er op de server is bijgekomen.
- Samenvoegen gaat altijd met "nieuwste wint" per record; er wordt nooit iets gewist.
- In Instellingen zie je de laatste sync en hoeveel wijzigingen er nog wachten.
- Ben je ingelogd en is de sync de afgelopen week gelukt, dan toont de startpagina geen backup-herinnering
  meer. De JSON-backup blijft gewoon werken, voor als je ooit weg wilt bij Supabase.

## Als het misgaat

- **"Sessie verlopen"**: log opnieuw in via Instellingen; URL, sleutel en e-mail staan nog ingevuld.
- **"Invalid login credentials"**: wachtwoord resetten bij Authentication → Users → ⋯ → Send password
  recovery, of een nieuw wachtwoord zetten via ⋯ → Reset password.
- Kijken wat er in de cloud staat: **Table Editor** → `records`.
