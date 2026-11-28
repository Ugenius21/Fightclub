# Fightclub

Fightclub ist eine Fitness-App mit sachlichem, datenorientiertem Design. Damit verfolgst du deinen Fortschritt im Krafttraining, dein Körpergewicht und deine Ernährung.

**Design:** IBM Plex Sans für Text, IBM Plex Mono für Messwerte, schlichte Linien-Symbole statt Emojis, Diagramme mit Achsen, Einheiten, linearer Trendlinie und Bestimmtheitsmaß (R²). Das App-Icon (die Seife) bleibt unverändert. **Dunkelmodus:** über den Mond/Sonne-Knopf oben rechts im Profil oder unter *Profil → Darstellung* (Wie iPhone / Hell / Dunkel).

**Bedienung (ab Version 13):** Alles Antippbare ist mindestens 44 pt groß und reagiert sofort sichtbar. Kopfzeile und untere Leiste stehen fest, nur der Inhalt scrollt. Texte gibst du auf eigenen Eingabeseiten ein, bei denen das Feld über der Tastatur steht; Zahlen über das eigene Zahlenfeld. Ansichten, Dialoge und das Zahlenfeld gleiten weich ein und aus (bei „Bewegung reduzieren“ in den iPhone-Einstellungen ohne Animation).

## Funktionen

- **Trainingspläne** wie „Push“, „Pull“ oder „Beine“, jeder mit eigener Farbe. Mit „Starten“ geht das Training direkt los.
- **Übungen** fügst du mit einem Tipp hinzu, auch mehrere hintereinander. Die Reihenfolge änderst du über das Pfeil-Symbol **oben rechts** (im Plan und im laufenden Training) per Ziehen am Griff.
- **Training erfassen**: Satz · Gewicht (kg) · Wiederholungen. Eingegeben wird über ein eigenes großes Zahlenfeld: Gewicht und Wiederholungen des Satzes stehen als zwei Kästchen nebeneinander, dazu ±2,5-kg- und ±1-Wdh.-Tasten und „Weiter“ zum nächsten Feld. Die Tasten reagieren schon beim Antippen (auch bei schnellem Tippen mit zwei Daumen geht nichts verloren); ± und Löschen wiederholen sich, solange du sie gedrückt hältst. Die iOS-Tastatur erscheint dabei nicht. „+ Satz“ legt einen weiteren Satz an (die Werte des vorigen Satzes stehen grau als Vorschlag drin) und öffnet gleich das Zahlenfeld. Einen Erledigt-Haken gibt es nicht: Ein Satz gilt als eingetragen, sobald du einen Wert eintippst – die Satznummer wird dann grün. Beim Eintippen bleibt die Liste ruhig: Sie rückt nur dann (weich) nach, wenn das Feld sonst vom Zahlenfeld verdeckt würde. Eine Pausen-Anzeige zwischen den Sätzen gibt es seit Version 13 nicht mehr.
- **Trainings-Timer**: startet automatisch mit „Starten“. Er ist als große Stoppuhr oben immer sichtbar, lässt sich pausieren und läuft auch weiter, wenn du die App zwischendurch schließt. Die Trainingszeit (ohne Pausen) wird gespeichert und in der Trainingsübersicht, im Kalender und im Excel-Export angezeigt. Bei nachgetragenen Trainings startest du den Timer bei Bedarf selbst.
- **Werte vom letzten Training** sind grau vorausgefüllt – getrennt für Gewicht und Wiederholungen: Trägst du nur das Gewicht ein, bleiben die Wiederholungen vom letzten Mal grau stehen und werden so gespeichert. Hast du einen Satz genau wie beim letzten Mal geschafft, tippe auf die Satznummer → *Vorschlag übernehmen*. Sätze, in denen gar nichts eingetragen wurde, fragt die App beim Beenden nach (nur eingetragene speichern oder Vorschläge mitspeichern).
- **Maschine besetzt?** Über das Pfeil-Symbol oben rechts sortierst du das Training um, auf Wunsch auch dauerhaft im Plan.
- **Notizen pro Übung**: eine dauerhafte Notiz (z. B. Sitzposition, Einstellung) und eine Notiz für heute (z. B. Muskelgefühl). Die Notiz von heute siehst du beim nächsten Mal unter „Letztes Mal“.
- **Trainingsübersicht** nach dem Training mit Sätzen, Volumen, Dauer und **neuen Bestwerten** (inkl. Steigerung in %).
- **Fortschritt**: Diagramm pro Übung (max. Gewicht, geschätztes 1RM oder Volumen) mit Start, Aktuell, Bestwert und Steigerung, dazu Trendlinie (lineare Regression) mit Steigung pro Woche und R². Das 1RM wird nach der Trainingspedia mit der Epley-Formel aus Sätzen bis 10 Wiederholungen geschätzt.
- **Volumen pro Muskel** (*Fortschritt → Volumen*): Sätze pro Woche für 12 Muskelgruppen im Vergleich zu MV, MEV, MAV und MRV aus der Trainingspedia (siehe unten).
- **Aufwärmsätze** nach Trainingspedia Pro: im Training an der ersten Übung („Aufwärmsätze“) und im Übungsmenü jeder Übung.
- **Deload-Hinweis**: Trainierst du 6 Wochen oder länger ohne leichtere Woche, erinnert die Startseite an einen Deload (alle 4–8 Wochen laut Trainingspedia).
- **Kalender**: Trainingstage in der Farbe des Plans (z. B. Push = Rot, Beine = Blau). Hier kannst du auch Trainings nachtragen.
- **Körpergewicht** mit Diagramm (1M / 3M / 6M / 1J / Alle), unter *Fortschritt → Gewicht*, ebenfalls mit Trendlinie, dazu die **Wochenschnitte** mit Veränderung zur Vorwoche (so empfiehlt es die Ernährungspedia).
- **Ernährung** als eigener Bereich wie bei MyFitnessPal: Kalorien-Tagebuch mit Mahlzeiten, **Strichcode-Scanner**, **Lebensmittelsuche** (findet auch, was du noch nie eingetragen oder gescannt hast) und Tageszielen (siehe unten).
- **Ratgeber**: ein Chat für Fragen zu Training und Ernährung – per Text oder Mikrofon. Er **wertet dein Training aus** und gibt Empfehlungen auf Grundlage deiner drei Bücher *Ernährungspedia*, *Trainingspedia* und *Trainingspedia Pro*, mit Seitenangaben zum Nachlesen. Auf Wunsch antwortet Google Gemini frei formuliert (kostenloser Tarif, siehe unten).
- **Körperdaten & Richtwerte** (*Profil → Körperdaten*): Aus Ziel, Geschlecht, Alter, Größe, Gewicht und Körperfett rechnet die App Wasserbedarf, Verbrauch, Kalorienziel und Makros mit den Formeln der Ernährungspedia aus – auf Wunsch direkt als Tagesziele.
- **Wasser-Tracker** im Ernährungs-Tagebuch mit Ziel nach der Ernährungspedia (1 Liter pro 20 kg Körpergewicht).
- **Excel-Export** (.xlsx) aller Daten zur Auswertung.
- **Login per E-Mail**, damit dein Stand auf allen Geräten synchron ist (siehe unten).

## Aufs iPhone (Web-App)

Im Ordner `docs/` liegt Fightclub als **Web-App**. Du öffnest sie einmal in Safari und legst sie auf den Home-Bildschirm. Danach startet sie wie eine normale App: Vollbild, eigenes Icon, funktioniert auch offline. Du brauchst keinen Mac, kein Kabel und keine Apple-ID.

**Einmalig online stellen (GitHub Pages):**

1. Auf GitHub im Repository → *Settings* → *General* → ganz unten *Change visibility* → **Public**.
   (GitHub Pages ist für private Repos nur mit GitHub Pro kostenlos. Deine Trainingsdaten landen **nicht** im Repo.)
2. *Settings* → *Pages* → bei *Build and deployment* „Deploy from a branch“ wählen → Branch mit dem `docs`-Ordner auswählen (z. B. `claude/compassionate-fermat-4ojspf` oder nach dem Mergen den Hauptbranch) → Ordner **/docs** → *Save*.
3. Nach ca. 1 Minute steht oben die Adresse, z. B. `https://ugenius21.github.io/Fightclub/`.

*Alternative, falls das Repo privat bleiben soll:* den Ordner `docs` auf [app.netlify.com/drop](https://app.netlify.com/drop) ziehen. Du bekommst sofort eine Adresse.

**Auf dem iPhone 15 Pro installieren:**

1. Die Adresse in **Safari** öffnen.
2. Unten auf **Teilen** (Quadrat mit Pfeil) → **Zum Home-Bildschirm** → *Hinzufügen*.
3. Fightclub über das neue Icon starten. Fertig.

**Start und Updates:** Die App liegt vollständig im Speicher des iPhones und startet von dort – sofort und auch ohne Empfang (z. B. im Studio-Keller). Eine neue Version lädt sie im Hintergrund; sie ist beim nächsten Öffnen aktiv (oder sofort, solange du noch nichts angetippt hast). Unter **Profil → Nach Update suchen** kannst du das auch von Hand anstoßen; die Versionsnummer steht darunter. Falls einmal etwas nicht stimmt, lädt *Nach Update suchen → App neu laden* alle Dateien frisch vom Server – deine Daten bleiben erhalten.

*Untere Leiste nicht ganz unten?* iOS 26 macht Home-Bildschirm-Apps um die Höhe der Statusleiste zu kurz; Fightclub gleicht das aus (ab Version 12). Ganz unten im Profil stehen die Anzeige-Maße – auf einem iPhone 15 Pro sollte dort „Anzeige 393 × 852 · Bildschirm 393 × 852 · Home-Bildschirm-App“ stehen.

## Login per E-Mail & Synchronisierung (einmalig einrichten)

Ohne Einrichtung funktioniert die App normal, die Daten liegen dann nur auf dem jeweiligen Gerät. Für Login und Sync dient ein kostenloses [Supabase](https://supabase.com)-Projekt als Online-Speicher. Die Einrichtung dauert einmalig etwa 10 Minuten und geht am bequemsten am PC.

**Teil A – Supabase einrichten**

1. Auf [supabase.com](https://supabase.com) → **Start your project** → kostenlos registrieren (z. B. mit deinem GitHub-Konto).
2. **New project**: Name z. B. `fightclub`, ein Datenbank-Passwort vergeben (brauchst du später nicht), Region **Frankfurt (eu-central-1)** → **Create new project**. Ca. 1–2 Minuten warten.
3. Links **SQL Editor** → **New query** → den kompletten Inhalt von [`supabase/setup.sql`](supabase/setup.sql) hineinkopieren → **Run**. Es sollte „Success“ erscheinen. Damit ist die Tabelle für deine Daten angelegt, und jeder Benutzer sieht nur seine eigenen Daten.
4. Links **Authentication → Sign In / Providers → Email**: **„Confirm email“ ausschalten** → *Save*. *(Empfohlen: Dann brauchst du keine Bestätigungs-Mail und bist nach dem Registrieren sofort angemeldet.)*
5. **Authentication → URL Configuration** → bei **Site URL** die Adresse deiner App eintragen, z. B. `https://ugenius21.github.io/Fightclub/` → *Save*. Dorthin führt der Link aus der „Passwort vergessen“-Mail.
6. Zahnrad **Project Settings → API Keys** (bzw. *Data API*): zwei Werte kopieren:
   - **Project URL**, z. B. `https://abcdefgh.supabase.co`
   - **anon public key** (beginnt mit `eyJ…`) bzw. **publishable key** (beginnt mit `sb_publishable_…`)
   
   **Achtung:** Niemals den **service_role**- bzw. **secret**-Key verwenden.

**Teil B – Werte in die App eintragen**

7. Auf GitHub die Datei [`docs/config.js`](docs/config.js) öffnen → Stift-Symbol (*Edit*) → die beiden Werte zwischen die Anführungszeichen setzen → **Commit changes**:
   ```js
   window.FIGHTCLUB_CONFIG = {
     supabaseUrl: 'https://abcdefgh.supabase.co',
     supabaseKey: 'eyJhbGciOi…',
   };
   ```
   Der anon-/publishable-Key darf öffentlich im Repo stehen. Er erlaubt nur das, was die Regeln aus `setup.sql` zulassen.
8. Nach ca. 1 Minute ist GitHub Pages aktualisiert. Fightclub auf dem iPhone **komplett schließen** (vom unteren Rand nach oben wischen und die App wegschieben) und neu öffnen. Die App bemerkt die geänderte Datei beim Start und übernimmt sie von selbst. Steht im Profil danach noch kein Anmeldeformular: *Profil → Nach Update suchen → App neu laden*.

**Teil C – Anmelden**

9. In der App **Profil** → E-Mail-Adresse und ein Passwort (mind. 6 Zeichen) eintippen → **Neues Konto erstellen**. Fertig: oben steht deine E-Mail mit grünem Punkt „Synchronisiert“.
10. Auf jedem weiteren Gerät (iPad, zweites Handy, PC-Browser): App öffnen → **Profil** → dieselbe E-Mail und dasselbe Passwort → **Anmelden**. Deine Daten erscheinen automatisch.

Mit **Profil → Verbindung prüfen** zeigt die App Schritt für Schritt, ob alles stimmt (Key, Tabelle, Anmeldung) und was ggf. fehlt.

Die App synchronisiert automatisch nach jeder Änderung und beim Öffnen. Offline wird lokal gespeichert und später abgeglichen. Bearbeitest du auf zwei Geräten verschiedene Einträge, bleiben beide erhalten. Beim gleichen Eintrag gewinnt die neuere Änderung. Bereits vorhandene Daten auf dem iPhone werden bei der ersten Anmeldung mit hochgeladen.

*Hinweise:* Lässt du „Confirm email“ eingeschaltet, kommt nach dem Registrieren eine Mail. Den Link darin antippen, danach in der App mit E-Mail und Passwort **Anmelden**. Kostenlose Supabase-Projekte werden nach ca. einer Woche **ohne jede Nutzung** pausiert und lassen sich im Dashboard mit einem Klick wieder starten. Wer regelmäßig trainiert, merkt davon nichts.

## Ernährung

Ein eigener Bereich (Tab **Ernährung**, Kopfzeile mit petrolfarbener Linie) zum Kalorienzählen wie bei MyFitnessPal:

- **Tagebuch** mit Frühstück, Mittagessen, Abendessen und Snacks, oben die Bilanz **Ziel − Essen = Übrig** sowie Balken für Eiweiß, Kohlenhydrate und Fett. Mit ‹ › oder durch Tippen aufs Datum wechselst du den Tag.
- **Strichcode scannen:** Die Kamera erkennt den Strichcode auf der Verpackung. Die Nährwerte kommen aus [Open Food Facts](https://world.openfoodfacts.org), einer freien Datenbank mit sehr vielen deutschen Produkten. Danach nur noch die Menge wählen (Portion, 50 g, 100 g … oder eintippen) und **Hinzufügen**. Klappt die Live-Kamera nicht, geht es auch per **Foto** oder durch **Eintippen** der Ziffern.
- **Unbekanntes Produkt?** Einmal selbst anlegen – in zwei Schritten: erst Name und Marke, dann Eiweiß, Kohlenhydrate und Fett pro 100 g von der Verpackung. Die Kalorien rechnet die App aus – mit der Energiedichte aus der Ernährungspedia: Eiweiß und Kohlenhydrate × 4,1, Fett × 9,3 kcal/g. Beim nächsten Scan wird es sofort erkannt, auch offline und auf allen Geräten.
- **Suche:** Das Suchfeld steht oben im Tagebuch (und hinter jedem „Hinzufügen“). Schon beim Tippen erscheinen Treffer aus drei Quellen:
  1. **deine** Rezepte, eigenen und zuletzt gegessenen Lebensmittel,
  2. eine **eingebaute Liste mit rund 400 Grundnahrungsmitteln und Gerichten** (Obst, Gemüse, Fleisch, Milchprodukte, Brot, Getränke, Fast Food …) – sofort und offline, auch wenn du das Lebensmittel noch nie eingetragen hast. Die Werte sind übliche Richtwerte pro 100 g, dazu passende Portionen („1 Stück“, „1 Scheibe“, „1 Glas“). Groß-/Kleinschreibung und Umlaute spielen keine Rolle („Hähnchen“ = „Haehnchen“),
  3. **Marken-Produkte aus Open Food Facts** – sie werden kurz nach dem Tippen online gesucht. Ist die Online-Suche einmal nicht erreichbar, steht das dabei, und die übrigen Treffer funktionieren weiter.
  
  Ein online gefundenes Produkt wird beim ersten Eintragen gemerkt und ist danach sofort und offline da.
- **Zuletzt gegessen** mit einem Tipp erneut eintragen, **„Wie gestern übernehmen“** für eine ganze Mahlzeit, **Schnell-Eintrag**: nur die Makros eintippen, die Kalorien werden berechnet.
- **Rezepte** für Gerichte, die du oft isst: Name, Anzahl Portionen und Zutaten. Zutaten findest du über dieselbe Suche (eigene, eingebaute Liste, Open Food Facts). Kalorien und Makros werden für das ganze Gericht und pro Portion berechnet (optional mit dem Gewicht nach dem Kochen). **Per Scan:** Zutat scannen, Menge wählen, und der Scanner öffnet sich sofort für die nächste Zutat, bis du auf *Fertig* tippst. Ein angefangenes Rezept bleibt als „Rezept in Arbeit“ erhalten. Im Tagebuch erscheinen Rezepte in der Suche ganz oben und lassen sich mit *½ / 1 / 1½ / 2 Portionen* eintragen.
- **Wasser:** Unter der Bilanz steht der Wasser-Tracker mit *+250 ml* und *+500 ml*. Das Ziel rechnet die App aus deinem Gewicht aus (1 l pro 20 kg). Getränke, die du im Tagebuch in ml einträgst (z. B. Cola Zero), zählen automatisch mit – alkoholische nicht. Antippen von „Wasser“ zeigt die Hinweise aus dem Buch und erlaubt, die Menge direkt einzutragen.
- **Ziele:** Auf die Bilanz tippen und die Makroziele eintragen, das Kalorienziel ergibt sich daraus. Mit **„Nach Ernährungspedia berechnen“** übernimmst du die aus deinen Körperdaten berechneten Werte.
- **Statistik:** oben **Verbrauch & Tempo**: Sobald du zwei Wochen regelmäßig wiegst (mind. 3× pro Woche) und an mindestens 10 von 14 Tagen vollständig trackst, berechnet die App deinen echten Verbrauch nach der Methode der Ernährungspedia, vergleicht dein Tempo mit deinem Ziel und sagt, um wie viele Kalorien du anpassen solltest. Darunter das 14-Tage-Diagramm, Durchschnittswerte und die Verteilung von Eiweiß, Kohlenhydraten und Fett.
- **Produkte:** Deine eigenen und gescannten Lebensmittel verwalten.

Die Kamera fragt beim ersten Scan nach Erlaubnis. Wurde sie abgelehnt: *iPhone-Einstellungen → Safari → Kamera → Fragen/Erlauben*. Die Strichcode-Erkennung läuft komplett auf dem iPhone. Nur das Nachschlagen eines neuen Produkts und die Online-Suche brauchen Internet.

## Ratgeber

Der Reiter **Ratgeber** ist ein Chat für deine Fragen zu Training, Ernährung und Regeneration – zum Beispiel „Werte mein Training aus“, „Wie steigere ich mein Bankdrücken?“, „Wie viel Protein brauche ich in der Diät?“ oder „Wie wärme ich mich für 100 kg Kniebeugen auf?“.

- **Fragen per Text:** Tippe unten auf *Deine Frage …* – oben öffnet sich ein Eingabefeld, das über der Tastatur steht. So siehst du beim Tippen immer, was du schreibst. Mit *Fragen* (oder *Senden* auf der Tastatur) geht die Frage ab. Schließt du die Seite vorher, bleibt der angefangene Text erhalten.
- **Fragen per Mikrofon:** Tippe aufs Mikrofon und sprich – die Frage wird nach dem Sprechen automatisch gesendet. Wo die Spracherkennung nicht verfügbar ist, öffnet sich das Eingabefeld, und du diktierst mit dem Mikrofon der iPhone-Tastatur. (Vorgelesen wird seit Version 16 nichts mehr.)
- **Trainingsauswertung:** Der Ratgeber wertet die letzten 8 Wochen aus: Einheiten pro Woche, Sätze und Häufigkeit pro Muskel im Vergleich zu MEV/MAV/MRV, Verlauf jeder Übung (geschätztes 1RM: steigt, hält, stagniert oder sinkt), Wochen ohne Deload und Wiederholungsbereiche. Daraus leitet er Empfehlungen nach den Büchern ab – z. B. bei Stagnation „unterfordert → +1 Satz pro Übung und Einheit, überfordert → weniger Volumen“ (Trainingspedia Pro S. 12–13, 21), als Anfänger 10 % weniger Gewicht (Trainingspedia S. 57), jeden Muskel 2–3-mal pro Woche (Trainingspedia S. 94), rechtzeitig ein Deload. Fragst du nach einer Übung („Ich komme beim Kniebeugen nicht weiter“), geht es genau um diese.
- **Fundament sind deine drei Bücher.** Jede Aussage aus einem Buch hat eine Quellenangabe wie *Ernährungspedia · S. 66* – antippen öffnet die Buchseite. Ergänzendes Wissen, das nicht aus den Büchern stammt, ist als „Ergänzend“ gekennzeichnet.
- **Buchseiten wie im PDF:** Die Seiten erscheinen so, wie sie im Buch aussehen (als Bild). Mit ＋ vergrößerst du die Seite (dann lässt sie sich verschieben), durch Wischen oder mit ‹ › blätterst du, und das Text-Symbol zeigt die Seite zusätzlich als Text. Unter *Ratgeber → Bücher* kannst du jedes Buch von vorn lesen und mit *Alle Seiten offline speichern* (ca. 31 MB) alle Seiten für unterwegs aufs Gerät laden – angesehene Seiten werden ohnehin aufgehoben, auch über App-Updates hinweg.
- **Persönlich:** Der Ratgeber rechnet mit deinen Daten aus der App (Gewicht, Tagebuch, Training, Körperdaten) und den Formeln der Bücher.

**Zwei Arten zu antworten:**

1. **Ohne KI (kostenlos, offline):** Der Ratgeber rechnet mit den Formeln der Bücher (Wasser, Verbrauch, Kalorien, Makros, Protein, 1RM, Aufwärmen, Volumen, Deload, Satzpausen, Planwahl, Supplemente), wertet dein Training aus, nennt die passenden Kernaussagen der Bücher und zeigt die Sätze der Buchseite, in denen es steht. Folgefragen wie „Und im Aufbau?“ versteht er.
2. **Mit KI (Google Gemini 3.8 Flash, kostenloser Tarif):** Frei formulierte Antworten und Auswertungen. Gemini bekommt mit jeder Frage deine Daten, die Trainingsauswertung der App, das Rechenergebnis nach den Formeln der Bücher und die passendsten Buchseiten – so reicht meist eine einzige Anfrage. Bei Bedarf schlägt Gemini selbst weiter in den Büchern nach oder liest den kompletten Verlauf einer Übung. Einschalten unter *Ratgeber → Einstellungen* (Schieberegler oben rechts) → **KI-Antworten: An** – vorher einmal den Server einrichten (nächster Abschnitt). Ohne Internet, ohne Anmeldung oder wenn das Tageskontingent aufgebraucht ist, antwortet der Ratgeber automatisch aus den Büchern und sagt dazu, warum.

### Ratgeber mit KI einrichten (Google Gemini, kostenlos)

Der Gemini-Schlüssel liegt **nicht in der App**, sondern nur auf deinem Supabase-Server: Die App schickt die Frage an die Supabase-Funktion `ratgeber` (Datei [`supabase/functions/ratgeber/index.ts`](supabase/functions/ratgeber/index.ts)), und erst diese fragt Gemini. Voraussetzung ist die Einrichtung von Login & Sync (oben). Dauer: etwa 10 Minuten, am bequemsten am PC.

**Teil A – Gemini-Schlüssel holen**

1. [aistudio.google.com/apikey](https://aistudio.google.com/apikey) öffnen, mit einem Google-Konto anmelden → **API-Schlüssel erstellen** (*Create API key*) → Schlüssel kopieren (beginnt meist mit `AIza…`). Für den kostenlosen Tarif **kein Zahlungskonto (Billing)** hinterlegen – dann kann nichts kosten.

**Teil B – Funktion in Supabase anlegen (im Browser)**

2. In deinem Supabase-Projekt links **Edge Functions** → **Deploy a new function** → **Via Editor**.
3. Als Namen genau **`ratgeber`** eintragen, den Beispielcode im Editor vollständig löschen und den kompletten Inhalt von [`supabase/functions/ratgeber/index.ts`](supabase/functions/ratgeber/index.ts) einfügen (auf GitHub: Datei öffnen → *Copy raw file*) → **Deploy function**.
4. In der Funktion die Einstellung **Verify JWT** (je nach Ansicht „Enforce JWT verification“ bzw. „Verify JWT with legacy secret“) **ausschalten** und speichern. Die Funktion prüft die Anmeldung selbst – das ist nötig, weil neue Supabase-Schlüssel (`sb_publishable_…`) keine JWTs mehr sind.
5. Unter **Edge Functions → Secrets** zwei Einträge anlegen (*Add new secret*) und speichern:
   - **`GEMINI_API_KEY`** = der Schlüssel aus Schritt 1
   - **`ALLOWED_EMAILS`** = die E-Mail-Adresse, mit der du dich in der App anmeldest (mehrere mit Komma getrennt). Ohne diesen Eintrag antwortet die Funktion niemandem. Trag nur Adressen ein, für die schon ein Konto in der App besteht – sonst könnte sich jemand anderes mit dieser Adresse registrieren, solange „Confirm email“ ausgeschaltet ist.

**Teil C – In der App einschalten**

6. In der App angemeldet sein (*Profil*). Dann *Ratgeber → Einstellungen* → **KI-Antworten: An**. Die App prüft sofort die Verbindung (Anmeldung, Server, Schlüssel, Modell) – ohne dabei Kontingent zu verbrauchen – und meldet „Verbindung steht: Gemini 3.8 Flash ist bereit“ oder, was noch fehlt. Mit *Verbindung testen* geht das jederzeit.

*Mit der Supabase-Kommandozeile geht Teil B auch so:* `supabase functions deploy ratgeber --no-verify-jwt` und `supabase secrets set GEMINI_API_KEY=… ALLOWED_EMAILS=…`. Optional lassen sich `ALLOWED_ORIGINS` (erlaubte Web-Adressen der App, Standard `https://ugenius21.github.io`) und `GEMINI_MODEL` (Standard `gemini-3.8-flash`) setzen.

**So ist der Endpunkt abgesichert:** Der Schlüssel steht nur in den Supabase-Secrets – nicht im Repo, nicht in der App, nicht im Browser. Jede Anfrage braucht ein gültiges Login-Token deiner App, das die Funktion bei Supabase prüft, und nur Konten aus `ALLOWED_EMAILS` werden bedient. Anfragen von fremden Web-Adressen werden abgewiesen. Das Modell ist auf dem Server festgelegt. Weitergegeben werden nur Text und die Werkzeuge der App – keine Dateien, keine Google-Suche, keine Code-Ausführung –, mit Größen- und Längengrenzen und einer Bremse von 20 Anfragen pro Minute. Fragen, Antworten und Tokens werden nicht protokolliert.

**Kostenloser Tarif – gut zu wissen:**

- Google begrenzt die kostenlosen Anfragen pro Minute und pro Tag. Für Gemini 3.8 Flash sind es derzeit etwa **20 Anfragen am Tag** (Stand November 2026; die aktuellen Werte stehen in AI Studio unter *Rate limits*). Eine Frage braucht meist **eine** Anfrage, mit Nachschlagen zwei bis drei. Das Tageskontingent setzt Google um Mitternacht pazifischer Zeit zurück – bei uns meist um 9 Uhr morgens.
- Im kostenlosen Tarif darf Google die Anfragen und Antworten zur Verbesserung seiner Dienste verwenden (auch Menschen können sie dafür lesen). Gesendet werden deine Frage, Buchauszüge sowie deine Trainings-, Ernährungs- und Körperdaten aus der App. Wenn dir das nicht recht ist, lass die KI aus – der Ratgeber funktioniert auch ohne. Mit einem Zahlungskonto bei Google entfällt diese Nutzung, dann kostet jede Anfrage aber etwas.

**Deine Bücher freischalten:** Die drei Bücher sind gekaufte, persönliche E-Books. Damit sie im öffentlichen GitHub-Repo nicht lesbar sind, liegen ihre Texte nur **verschlüsselt** in `docs/wissen/buecher.bin` (AES-256-GCM, Schlüssel aus einem Freischalt-Code abgeleitet). Den Code gibst du einmal unter *Ratgeber → Bücher freischalten* ein; danach sind die Bücher auf dem Gerät – und über die Synchronisierung auf deinen anderen Geräten – freigeschaltet, auch offline. Der Code steht bewusst nirgends im Repo. Auch die Seitenbilder (`docs/wissen/seiten/`) liegen nur verschlüsselt vor – mit demselben Schlüssel und ohne den persönlichen Kaufvermerk. Für die Suche wurden die Texte automatisch aus den Buchseiten erkannt; die wichtigsten Tabellen und Formeln sind zusätzlich als Kernwissen hinterlegt.

## Werte aus deinen Büchern

Diese Formeln und Richtwerte aus den Büchern rechnet die App selbst – im Ratgeber und in den übrigen Bereichen:

| Was | Regel | Quelle | In der App |
|---|---|---|---|
| Wasser | 1 Liter pro 20 kg Körpergewicht, danach nach Urin (ca. 5× täglich, hell) anpassen | Ernährungspedia S. 66–67 | Tagebuch (Wasser), Profil, Ratgeber |
| Kalorien aus Makros | 4,1 × (Eiweiß + Kohlenhydrate) + 9,3 × Fett | Ernährungspedia S. 19–21 | überall, wo Kalorien aus Makros berechnet werden |
| Verbrauch | Ø Zufuhr − Gewichtsänderung (kg/Woche) × 1000 kcal, aus 2–3 Wochen Wochenschnitten | Ernährungspedia S. 13–14 | Statistik, Profil, Ratgeber |
| Diät-Tempo | höchstens 0,5–1,5 % des Körpergewichts pro Woche je nach Körperfett; Defizit = kg × 7000 kcal ÷ 7 | Ernährungspedia S. 17 | Profil, Statistik, Ratgeber |
| Aufbau-Tempo | Anfänger 1–1,5 %, Fortgeschrittene 0,5–1 %, Profis 0,5 % pro Monat; Überschuss = kg × 2800 kcal ÷ 30 + 50–100 kcal | Ernährungspedia S. 15, 58 | Profil, Statistik, Ratgeber |
| Protein | 1,6 g/kg, je Faktor (ab 30, KFA ≤ 12 %, Defizit, pflanzlich, Ausdauer) eine Stufe bis 3,2 g/kg | Ernährungspedia S. 30 | Profil, Tagesziele, Ratgeber |
| Fett, Kohlenhydrate, Ballaststoffe | Diät 0,5–0,7 g/kg Fett, Aufbau 0,7–1,2 g/kg (mind. 20 % der Kalorien); Rest Kohlenhydrate; 10–20 g Ballaststoffe je 1000 kcal | Ernährungspedia S. 25, 59 | Profil, Tagesziele, Ratgeber |
| Kalorien anpassen | fehlendes Tempo (kg/Woche) × 1000 kcal, erst wenn auch die nächste Woche und der Trend nicht passen | Ernährungspedia S. 55–59 | Statistik, Ratgeber |
| Wiegen | täglich unter gleichen Bedingungen, ganze Wochen vergleichen | Ernährungspedia S. 47–54 | Gewicht (Wochenschnitt) |
| Volumen | Sätze pro Muskel und Woche: MV / MEV / MAV / MRV nach Dr. Mike Israetel | Trainingspedia S. 33–37 | Fortschritt → Volumen, Ratgeber |
| 1RM | Epley, Brzycki, Lander – aus Sätzen bis 10 Wiederholungen | Trainingspedia S. 74–75 | Fortschritt, Ratgeber |
| Deload | alle 4–8 Wochen, ca. 7 Tage mit etwa halbem Volumen | Trainingspedia S. 56–67 | Training (Hinweis), Ratgeber |
| Trainingsauswertung | Fortschritt passend zum Trainingsniveau (Anfänger von Einheit zu Einheit, Fortgeschrittene von Woche zu Woche); Stagnation: unterfordert → +1 Satz pro Übung und Einheit, überfordert → weniger Volumen, Anfänger −10 % Gewicht; jeden Muskel 2–3× pro Woche; bei einmal pro Woche Änderungen × 2–3 | Trainingspedia S. 14, 48, 57, 94; Trainingspedia Pro S. 7, 12–13, 21–22, 46 | Ratgeber |
| Aufwärmen | 10 × 20 % → 8 × 40 % → 6 × 60 % → 4 × 80 % → 1 × 90 % (bei 4–8 Wdh.), 10 × 30 % → 7 × 60 % → 3 × 90 % (ab 10 Wdh.) | Trainingspedia Pro S. 26 | Training, Ratgeber |
| Satzpausen, Planwahl | 1–5 Wdh. 4–6 min, 6–20 Wdh. 3–5 min; bis 3 Einheiten Ganzkörper, 4–5 Push/Pull oder OK/UK | Trainingspedia Pro S. 8, 27 | Ratgeber |
| Supplemente | z. B. Kreatin 0,05–0,1 g/kg, Vitamin D3 20–80 IE/kg, Koffein 1–6 mg/kg | Ernährungspedia S. 96–97 | Ratgeber |

Ohne eigene Daten schätzt die App den Verbrauch zunächst mit der Formel von Mifflin-St Jeor × Aktivitätsfaktor (die Bücher empfehlen dafür einen Verbrauchsrechner) und ersetzt den Wert durch den echten Verbrauch, sobald zwei Wochen Gewicht und Tagebuch vorliegen. Die Übungen werden ihrem Hauptmuskel automatisch zugeordnet; unter *Fortschritt → Volumen → Übungen den Muskeln zuordnen* lässt sich das ändern.

## Excel

**Profil → Excel-Export (.xlsx)** erstellt eine Excel-Datei. Am iPhone kannst du sie direkt in Excel öffnen, in der Dateien-App speichern oder per Mail verschicken. Enthalten sind folgende Tabellenblätter:

| Blatt | Inhalt |
|---|---|
| Sätze | Jeder einzelne Satz: Datum, Plan, Übung, Satz, Gewicht, Wiederholungen, Volumen, geschätztes 1RM, Notiz |
| Übungen | Pro Training und Übung: Sätze, max. Gewicht, Wdh. gesamt, Volumen, bestes 1RM |
| Trainings | Pro Training: Plan, Anzahl Übungen/Sätze, Volumen, Dauer |
| Körpergewicht | Datum, Gewicht |
| Ernährung | Pro Tag: Kalorien, Eiweiß, Kohlenhydrate, Fett |
| Mahlzeiten | Jeder Eintrag: Datum, Mahlzeit, Lebensmittel, Marke, Menge, Kalorien, Makros |
| Rezepte | Jede Zutat jedes Rezepts mit Menge, Kalorien und Makros |
| Notizen | Dauerhafte Notizen pro Übung |

Datumswerte sind echte Excel-Daten. Filter und fixierte Kopfzeile sind schon gesetzt, sodass du direkt Pivot-Tabellen oder Diagramme bauen kannst.

## Sicherung

Unter **Profil → Sicherung exportieren** speicherst du alle Daten als JSON-Datei (z. B. in iCloud Drive). Beim Import wird die Sicherung mit den vorhandenen Daten zusammengeführt. Ohne Login gilt: Wenn du das Icon vom Home-Bildschirm löschst, sind die Daten auf dem iPhone weg. Mach dann ab und zu eine Sicherung.

## Native iOS-App (optional, aufwendiger)

Zusätzlich gibt es Fightclub als native SwiftUI-App mit dem ursprünglichen Funktionsumfang (Pläne, Training, Kalender, Fortschritt, Körpergewicht). Die neuen Funktionen der Web-App (neues Design, Login & Sync, Ernährung mit Scanner, Excel) gibt es nur in der Web-App. Die Installation ist deutlich umständlicher.

Voraussetzungen: Xcode 16 oder neuer, iOS 17 oder neuer.

### Installation ohne Mac (Windows-PC)

GitHub baut die App bei jedem Push automatisch auf einem Mac in der Cloud und stellt eine `.ipa`-Datei bereit. Diese installierst du mit **Sideloadly** und deiner normalen (kostenlosen) Apple-ID auf dem iPhone.

1. **IPA herunterladen:** Im Repository auf GitHub → *Actions* → den neuesten grünen „Build“-Lauf öffnen → unten bei *Artifacts* auf **Fightclub-ipa** klicken. Die ZIP-Datei entpacken; darin liegt `Fightclub.ipa`.
2. **Vorbereitung am PC:** iTunes und iCloud für Windows installieren – und zwar die Versionen **direkt von apple.com**, nicht aus dem Microsoft Store. Danach [Sideloadly](https://sideloadly.io) installieren.
3. **iPhone per Kabel verbinden** und am iPhone „Diesem Computer vertrauen“ bestätigen.
4. **Sideloadly öffnen:** `Fightclub.ipa` hineinziehen, deine Apple-ID eintragen und auf *Start* klicken.
5. **Am iPhone freigeben:**
   - *Einstellungen → Datenschutz & Sicherheit → Entwicklermodus* einschalten (iPhone startet neu).
   - *Einstellungen → Allgemein → VPN & Geräteverwaltung* → deine Apple-ID → **Vertrauen**.
6. Fightclub auf dem Home-Bildschirm öffnen.

**Wichtig bei einer kostenlosen Apple-ID:** Die App läuft **7 Tage** und muss danach über Sideloadly erneut installiert werden. Deine Daten bleiben dabei erhalten, solange du die App nicht vorher löschst. In Sideloadly kannst du unter *Advanced Options* die automatische Verlängerung per WLAN aktivieren, solange der PC läuft.

Mit einem kostenpflichtigen Apple-Developer-Account (99 €/Jahr) läuft die App ein Jahr lang und kann über TestFlight installiert werden. Das lässt sich später ebenfalls komplett über GitHub Actions einrichten.

### Starten mit Xcode (Mac)

1. `Fightclub.xcodeproj` in Xcode öffnen.
2. Unter *Signing & Capabilities* dein Team auswählen (für ein echtes iPhone), ggf. den Bundle Identifier `com.fightclub.app` anpassen.
3. Einen Simulator oder dein iPhone auswählen und mit ⌘R starten.

Beim ersten Start kannst du über „Beispielpläne anlegen“ direkt Push, Pull und Beine mit typischen Übungen erstellen.

## Projektstruktur

```
docs/                           Web-App
├── index.html, style.css, app.js  Oberfläche (Design, Ansichten, Zahlenfeld, Diagramme)
├── js/icons.js                   Linien-Symbole (SVG) statt Emojis
├── config.js                     Supabase-Zugangsdaten für Login & Sync
├── js/data.js                    Datenmodell & Zusammenführen für den Sync
├── js/sync.js                    Login per E-Mail + Synchronisierung (Supabase REST)
├── js/xlsx.js                    Excel-Export ohne externe Bibliothek
├── js/food.js                    Ernährung: Tagebuch, Suche, Open Food Facts
├── js/fooddb.js                  Eingebaute Lebensmittel-Liste (Richtwerte pro 100 g) für die Suche
├── js/recipes.js                 Rezepte (Zutaten scannen/suchen, Portionen)
├── js/scanner.js                 Strichcode-Scanner (Kamera/Foto)
├── js/wissen.js                  Bücher: entschlüsseln (WebCrypto) und durchsuchen (BM25)
├── js/rechner.js                 Formeln der Bücher: Wasser, Verbrauch, Makros, Volumen, 1RM, Aufwärmen, Deload, Trainingsauswertung
├── js/ratgeber.js                Ratgeber: Chat, Spracheingabe, Antworten aus den Büchern, Gemini über die eigene Supabase-Funktion
├── wissen/buecher.bin            Buchtexte, verschlüsselt (AES-256-GCM)
├── wissen/seiten/                Buchseiten als Bilder (WebP), verschlüsselt – werden erst beim Ansehen geladen
├── sw.js                         Offline-Speicher: Start ohne Netz, Updates im Hintergrund
├── vendor/                       Strichcode-Erkennung (barcode-detector + ZXing-C++ WebAssembly, MIT/Apache-2.0)
└── fonts/                        IBM Plex Sans & Mono (App), Bangers (nur Icon-Vorlage), SIL Open Font License
design/icon.svg                 Vorlage für das App-Icon (Seife im Comic-Look)
supabase/setup.sql              Tabelle + Zugriffsregeln für den Sync
supabase/functions/ratgeber/    Server-Funktion für den Ratgeber: prüft Login & Freigabe, hält den Gemini-Schlüssel, leitet an Gemini weiter
Fightclub/
├── FightclubApp.swift          App-Einstieg und SwiftData-Container
├── Models/Models.swift         Datenmodelle (Plan, Übung, Training, Satz, Körpergewicht)
├── Utilities/                  Farben, Formatierung, Trainingslogik, Beispieldaten
└── Views/
    ├── Plans/                  Trainingspläne und Übungen
    ├── Workout/                Training erfassen (Sätze, kg, Wiederholungen)
    ├── Calendar/               Kalender mit Planfarben
    ├── Progress/               Fortschrittsdiagramme pro Übung
    ├── BodyWeight/             Körpergewicht mit Diagramm
    └── Components/             Wiederverwendbare Bausteine
```
