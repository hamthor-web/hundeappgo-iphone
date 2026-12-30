# hundeappgo-iphone
Installierbare HundeAppGo-Webapp

## Offline-Start
Nach einem erfolgreichen Online-Start und abgeschlossener Service-Worker-Installation sind der Startbildschirm, die eingebetteten Bilder, die Systemschrift, die Navigation und die interaktiven Hilfekarten offline nutzbar. Die Merkliste und der Verlauf bleiben lokal; im Cache liegt auch das zuletzt validierte Linkverzeichnis, nicht die Original-Blogartikel. Beim nächsten Online-Start werden die Inhalte wieder dynamisch geholt. Externe HTTPS-Links benötigen eine Verbindung.

Die Android-Webansicht (`?android=1`) registriert denselben Worker. Ein erstmaliger Start ohne vorher gespeicherten App-Shell-Cache ist weiterhin nicht möglich; das gilt auch nach Löschung der WebView-/Browserdaten. Ein realer Android-Gerätetest ist zusätzlich zur Browserprüfung erforderlich.

Tests: `node tests/index.cjs`, `node tests/browser.cjs`, `node tests/offline.cjs` (Playwright/Chromium). Der letzte Test simuliert auch ein Update des vorherigen Workers und prüft Offline-Kaltstart, Bilder, Merkliste, Verbindungswechsel und die Android-Webansicht.
